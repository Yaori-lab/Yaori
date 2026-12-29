import { createHash } from "node:crypto";
import { StoredDataError, sayUnlessSaid, storedJson, storedObject, storedPartProblem } from "./stored-file.ts";
import { STORED_ATTACHMENT_REF } from "./attachments.ts";
import { replaceFileDurableSync } from "./durable-file.ts";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { charactersDir } from "./install-layout.ts";
import { withoutCredentials } from "./credential-text.ts";
import { errorIdentity } from "./console-log-format.ts";
import { ERRORS_PER_SYSTEM, characterFolderNames, newestErrors, readArchives, recentErrors, shownArchive, type ArchiveProblem, type ErrorArchive, type LogCharacter, type RecentError, type SystemErrors } from "./recent-errors.ts";
import { wallTimeInstant, zonedDateString, zonedParts } from "./time-zone.ts";
import type { AttachmentRef } from "./types.ts";

/**
 * v0.8.22.2 (the Concierge or the Butler, whichever the user mainly talks with, tells the user of Yaori's errors): the new
 * [ERROR] entries of every program's and every Character's log ("Recent errors", recent-errors.ts) are made known to that
 * Character with what Akane Chat already has: the calendar's reminder to a Character (the event schedule.reminder; nothing is
 * put into a calendar) and an attachment of its individual chat that holds the entries (the event carries it: no message of the
 * chat refers to it, so the Character could not ask for it; the Character keeps it as an attachment it read and opens it when
 * it chooses to). Whether and what it says is the Character's (R09).
 * - The teller: of the Concierges and Butlers that have an individual chat, the one whose chat file is the largest.
 * - Once: an error is told once for its program and its message (`data/error-notices.json`, told: a key of 64 characters for
 *   each; the keys are kept, since an error that has left the newest entries of a log may come again and is still the same).
 *   A notice is made only when there is an error not told yet.
 * - v0.8.22.49 (a Concierge said one Character more than there were, one kind of error of two, and a repeated error once):
 *   what a notice holds is what Settings > Recent errors shows at that moment, the same reading of the logs (recentErrors:
 *   the newest 20 error entries of each program and each Character), put together so that nothing of it is lost: each
 *   different error (a program's or a Character's, by its message) once, with how many times it is among those entries and
 *   when it was first and last; the errors not told yet apart from the ones told before that are still there; and, at the
 *   top, how many Characters and how many programs have errors, by name. Until then a notice held the new errors alone,
 *   each once without its count, a program and a Character alike in its summary, and said "the same list is in Settings".
 * - v0.8.22.97 (T79): the logs are read in errors.txt (each different error once, with how many times it came and when first
 *   and last, in which versions), so an error is counted over all its times, not only among a log's newest entries.
 * - A notice that could not be delivered waits in the record (pending: the same attachment is sent again), and nothing is
 *   marked told until the Character has taken the event. While the teller is not connected nothing is made: the errors that
 *   came while Yaori was stopped are told when it is connected again.
 * - T294: the errors the user put in an archive from Settings are not among the recent errors (recent-errors.ts): they are not
 *   told as new; one that comes again is told with its times after the archives. Audit A74-01: such an error is told again
 *   even when it was told before the archive (it is told for its program, its message and how many times the archives hold:
 *   toldKey), and a notice that waits is sent only while every error it tells is still told the same way now (else it is
 *   made again from now: the archive took its errors away, or one came again). And the Concierge or the Butler reads the
 *   whole record whenever it replies in its individual chat, not only with a notice (tellerRecord): the errors of now, all of
 *   them with their details, and every archive.
 */
export const ERROR_NOTICE_FILE = "yaori-errors.txt";
/** A reminder's summary is at most this long (the Character's schedule.reminder). */
const SUMMARY_CHARS = 500;

export type ErrorNotice = { instanceId: string; chatId: string; keys: string[]; reminder: NoticeReminder; attachment: AttachmentRef };
export type NoticeReminder = { entryId: string; date: string; time: string; timeZone: string; scheduledAt: string; summary: string };
export type ErrorNoticeState = { version: 1; told: string[]; pending?: ErrorNotice };
export type ErrorNoticeDeps = {
    stateFile: string;
    installRoot: string;
    characters: () => ReadonlyArray<LogCharacter>;
    /** The Concierges and Butlers that have an individual chat, each with the size of its chat file. */
    tellers: () => ReadonlyArray<{ instanceId: string; chatBytes: number }>;
    connected: (instanceId: string) => boolean;
    timeZone: (chatId: string) => string;
    storeAttachment: (fileName: string, mimeType: string, buffer: Buffer, chatId: string) => Promise<AttachmentRef>;
    /** The text of a notice's attachment as it was stored (a notice that waits is sent again with it). */
    attachmentText: (attachment: AttachmentRef) => Promise<string>;
    send: (notice: ErrorNotice, text: string) => Promise<boolean>;
    now?: () => Date;
};
/**
 * One different error of a program or a Character (v0.8.22.97: an entry of its errors.txt, with its count and its first and
 * last times and versions): its key, the key it is told by (`told`, toldKey), the error, and whether it has not been told yet (`fresh`).
 */
export type ErrorGroup = { key: string; told: string; system: SystemErrors; error: RecentError; fresh: boolean };

const HASH = /^[a-f0-9]{64}$/u;
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
/**
 * An error's key: its program (or Character) and its message. The time and the details are not part of it, nor (T294) what a
 * service makes anew for each call (errorIdentity: a request's ID), so the same error has the same key at every call.
 */
export function errorKey(systemId: string, message: string): string { return createHash("sha256").update(`${systemId}\n${errorIdentity(message)}`).digest("hex"); }

/**
 * T294 (audit A74-01): the key an error is told by: its key, and when the archives hold some of its times, with how many (an
 * error that comes again after an archive is told again, once; after another archive, again).
 */
export function toldKey(systemId: string, error: Pick<RecentError, "message" | "archived">): string {
    return error.archived ? errorKey(systemId, `${error.message}\narchived ${error.archived}`) : errorKey(systemId, error.message);
}

/** The record as its stored shape (for the entry: the reason is thrown). */
function stateOf(value: unknown): ErrorNoticeState {
    const raw = storedObject(value);
    if (raw.version !== 1 || !Array.isArray(raw.told) || !raw.told.every((key) => typeof key === "string" && HASH.test(key))) throw new Error("not a version 1 record of the errors told");
    return raw.pending === undefined ? { version: 1, told: [...raw.told] as string[] } : { version: 1, told: [...raw.told] as string[], pending: pendingOf(raw.pending) };
}
function pendingOf(value: unknown): ErrorNotice {
    const raw = storedObject(value);
    if (!isText(raw.instanceId) || !isText(raw.chatId) || !Array.isArray(raw.keys) || !raw.keys.length || !raw.keys.every((key) => typeof key === "string" && HASH.test(key))) throw new Error("pending is not a notice (instanceId, chatId, keys)");
    return { instanceId: raw.instanceId, chatId: raw.chatId, keys: [...raw.keys] as string[], reminder: reminderOf(raw.reminder), attachment: attachmentOf(raw.attachment) };
}
function reminderOf(value: unknown): NoticeReminder {
    const raw = storedObject(value);
    const fields = ["entryId", "date", "time", "timeZone", "scheduledAt", "summary"] as const;
    if (!fields.every((field) => isText(raw[field]))) throw new Error("pending.reminder is not a reminder");
    return Object.fromEntries(fields.map((field) => [field, raw[field]])) as NoticeReminder;
}
function attachmentOf(value: unknown): AttachmentRef {
    const problem = storedPartProblem(value, STORED_ATTACHMENT_REF, "pending.attachment"); // v0.8.22.13: the one description of what names an attachment (attachments.ts)
    if (problem) throw new Error(problem);
    const raw = value as AttachmentRef;
    return { id: raw.id, name: raw.name, mimeType: raw.mimeType, size: raw.size };
}
/** No file: nothing told yet. A file that cannot be read or has another shape is an error naming it (nothing is told, nothing written over it). */
export function readErrorNoticeState(file: string): ErrorNoticeState { return storedJson(file, stateOf) ?? { version: 1, told: [] }; }
function writeState(file: string, state: ErrorNoticeState): void { replaceFileDurableSync(file, JSON.stringify(state, null, 2) + "\n"); }

/** The recent errors, each with its key: in the order of the systems and, within a system, the one that came last first. */
export function groupedErrors(systems: readonly SystemErrors[], told: ReadonlySet<string>): ErrorGroup[] {
    return systems.flatMap((system) => system.errors.map((error) => {
        const key = errorKey(system.id, error.message), toldBy = toldKey(system.id, error);
        return { key, told: toldBy, system, error, fresh: !told.has(toldBy) };
    }));
}
/** Of the Concierges and Butlers, the one the user mainly talks with: the largest chat file (the first by ID among equals); null when there is none. */
export function mainTeller(tellers: ReadonlyArray<{ instanceId: string; chatBytes: number }>): string | null {
    const sorted = [...tellers].sort((a, b) => b.chatBytes - a.chatBytes || a.instanceId.localeCompare(b.instanceId, "en"));
    return sorted[0]?.instanceId ?? null;
}
const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;
/** Whose error: a Character by its name, a program by its own. */
const whoseOf = (system: SystemErrors): string => (system.kind === "character" ? `Character ${system.name}` : system.name);
/** How often an error came, and when (the first and the last time, each with the program's version then). */
function occurrences({ error: { count, first, last, archived } }: ErrorGroup): string {
    if (archived) return `${count === 1 ? "once" : `${count} times`} since the errors were put in an archive, last at [${last.at}] (v${last.version}); ${plural(archived, "time")} before that, in the archives`;
    return count === 1 ? `once, at [${last.at}] (v${last.version})` : `${count} times, first at [${first.at}] (v${first.version}), last at [${last.at}] (v${last.version})`;
}
/** 0.9.7 (T212): an error's key as a report of it carries it (the first KEY_CHARS of errorKey: issue-report.js finds an Issue by it). */
export const KEY_CHARS = 12;
/**
 * An error without its details (one told before); and with its newest details (0.9.7, T212: and the source lines its stack names).
 * 0.9.7.3 (T218, the audit's A97-02): the notice goes to the model of the Concierge or the Butler, which may be another AI
 * service than the one a key in a log is for: an error's text and details are written without keys and secrets (credential-text.ts,
 * the one rule); the source lines are Yaori's own installed files, as they are.
 */
const briefText = (group: ErrorGroup): string => [`## ${whoseOf(group.system)} (${group.system.log})`, `Report ID: ${group.key.slice(0, KEY_CHARS)}`, occurrences(group), withoutCredentials(group.error.message)].join("\n");
function entryText(group: ErrorGroup, installRoot: string): string {
    const source = sourceNear(group.error.detail, installRoot);
    return `${briefText(group)}${group.error.detail ? `\n${withoutCredentials(group.error.detail)}` : ""}${source ? `\n${source}` : ""}`;
}
/** How many places of a stack are shown with their source, and how many lines before and after each. */
export const SOURCE_PLACES = 3;
export const SOURCE_AROUND = 5;

/** A stack's file URL path as a file path; a path that is not a valid URL path (a "%" in a folder's name) stays as it is. */
function decodedPath(text: string): string {
    try { return decodeURI(text); } catch { return text; }
}

/**
 * 0.9.7 (T212: the Concierge or the Butler says what it thinks the cause is): the source lines of the first SOURCE_PLACES places
 * of Yaori's own files that an error's stack names (a path under the installation, `file.ts:line`), each as its path in the
 * installation and its lines, numbered; a place outside the installation, or a file that cannot be read, is left out.
 */
export function sourceNear(detail: string, installRoot: string): string {
    const root = path.resolve(installRoot);
    const places = new Map<string, number>();
    for (const found of detail.matchAll(/(?:file:\/\/\/?)?((?:[A-Za-z]:)?[\\/][^\s():]+?\.(?:ts|js|cjs|mjs)):(\d+)(?::\d+)?/gu)) {
        const file = path.resolve(decodedPath(found[1]!));
        const relative = path.relative(root, file);
        if (relative.startsWith("..") || path.isAbsolute(relative) || places.has(`${relative}:${found[2]}`)) continue;
        places.set(`${relative}:${found[2]}`, Number(found[2]));
        if (places.size >= SOURCE_PLACES) break;
    }
    const shown: string[] = [];
    for (const [place, line] of places) { const lines = sourceLines(root, place.slice(0, place.lastIndexOf(":")), line); if (lines) shown.push(lines); }
    return shown.length ? `Source near the error (Yaori's installed files):\n${shown.join("\n")}` : "";
}
function sourceLines(root: string, relative: string, line: number): string {
    let lines: string[];
    try { lines = readFileSync(path.join(root, relative), "utf8").split("\n"); } catch { return ""; }
    const from = Math.max(1, line - SOURCE_AROUND), to = Math.min(lines.length, line + SOURCE_AROUND);
    const numbered = lines.slice(from - 1, to).map((text, index) => `${String(from + index).padStart(5)}${from + index === line ? ">" : " "} ${text}`);
    return `--- ${relative.split(path.sep).join("/")}:${line}\n${numbered.join("\n")}`;
}
/**
 * What a notice and the record say of their errors, the same in both (T294: a Concierge told the user an error's "key", read as
 * an API key, and the errors may be an AI service's own answers): what was taken out, what the Report ID is and whom it is for,
 * and that an AI service's answer is not a fault in Yaori. Facts, no command (R09).
 */
const ABOUT_ERRORS = "API keys, passwords, tokens and the secret parts of web addresses in the errors' text were taken out. "
    + "Each error's Report ID is Yaori's own number for that error (made from its program and its text; it is no API key, password or request ID): "
    + "it is for a report of the error to Yaori's developers only, where it finds the same error; it means nothing to the USER. "
    + "An error that is an AI service's answer to a request (its safety system refused the request, a limit or a quota of the account, a key the service did not accept) "
    + "is that service's decision or the state of the account, not a fault in Yaori.";
const HEADER = "Errors recorded in the logs of Yaori's programs and Characters (collected by Akane Chat; each entry is a program's own log text, not a person's words).\n"
    + `This is what Settings > Recent errors shows now (the ${ERRORS_PER_SYSTEM} different errors that came last in each program's and each Character's log): `
    + "each different error of a program or a Character is here once, with how many times it came and when the first and the last were. "
    + "The errors the user put in an archive from Settings ([Archive and clear]) are not counted here. "
    + ABOUT_ERRORS;
/**
 * v0.8.22.49: the Characters whose logs are read: every folder of the Characters' folder, as the Settings page reads them
 * (a Character that is BANned or not registered has a log too), each by the name Akane Chat knows it by (`known`), or else by
 * its folder's name. No Characters' folder: no Characters.
 */
export function charactersWithLogs(installRoot: string, known: ReadonlyArray<LogCharacter>): LogCharacter[] {
    const root = charactersDir(installRoot);
    if (!existsSync(root)) return [];
    const names = new Map(known.map((item) => [item.instanceId, item.characterName]));
    const byName = (instanceId: string): LogCharacter => (names.get(instanceId) ? { instanceId, characterName: names.get(instanceId) } : { instanceId });
    return characterFolderNames(root).map(byName);
}
/** The names of the Characters, or of the programs, that have errors: one for each of them (by its ID; two may have one name). */
const namesOf = (groups: readonly ErrorGroup[], kind: SystemErrors["kind"]): string[] => [...new Map(groups.filter((group) => group.system.kind === kind).map((group) => [group.system.id, group.system.name])).values()];
/** Names in brackets, in at most `room` characters: the names are cut (with …), or left out when there is no room for any. */
function listed(names: readonly string[], room: number): string {
    const all = names.join(", ");
    if (!names.length || all.length + 3 <= room) return names.length ? ` (${all})` : "";
    return room >= 5 ? ` (${all.slice(0, room - 4)}…)` : "";
}
/**
 * Who has errors: the Characters and the programs apart, each with their number and names. In `room` characters the
 * names are cut, the Characters' and the programs' each (the programs keep half of the room when the Characters' are long);
 * the two numbers are always there.
 */
function whoLine(groups: readonly ErrorGroup[], room = Number.MAX_SAFE_INTEGER): string {
    const characters = namesOf(groups, "character"), programs = namesOf(groups, "service");
    const line = (ofCharacters: string, ofPrograms: string): string => `With errors now: ${plural(characters.length, "Character")}${ofCharacters}; ${plural(programs.length, "program")}${ofPrograms}.`;
    const spare = room - line("", "").length;
    const ofPrograms = listed(programs, Math.max(Math.floor(spare / 2), spare - listed(characters, spare).length));
    return line(listed(characters, spare - ofPrograms.length), ofPrograms);
}
/**
 * The attachment's text (the notice's, read by the Character), and the errors not told yet that it holds (`held`: told with this
 * notice). After the top (what this is, who has errors): every error not told yet, each with its details; then every one told
 * before that is still among the recent errors, without details. v0.8.22.108 (T87): the whole of them, of any size; until then
 * the text was at most 200,000 bytes (so that one event fitted the Character's inbox of 512 KiB, which has no limit now): the
 * errors that did not fit came with the next notice, the ones told before were left out, and one longer entry was cut.
 */
export function noticeText(groups: readonly ErrorGroup[], installRoot: string): { text: string; held: ErrorGroup[] } {
    const fresh = groups.filter((group) => group.fresh), before = groups.filter((group) => !group.fresh);
    const body = (list: readonly ErrorGroup[], render: (group: ErrorGroup) => string): string => list.map((group) => `\n\n${render(group)}`).join("");
    const parts = [`${HEADER}\n${whoLine(groups)}`, `# Not told to the user yet: ${plural(fresh.length, "different error")}${body(fresh, (group) => entryText(group, installRoot))}`];
    if (before.length) parts.push(`# Told before, and still among the recent errors: ${plural(before.length, "different error")}${body(before, briefText)}`);
    return { text: `${parts.join("\n\n")}\n`, held: fresh };
}
/**
 * The reminder's summary (at most SUMMARY_CHARS): how many errors are new (all of them, all in the file) and how many told
 * before are still there, how many Characters and how many programs have errors, by name (the names are cut, never the numbers or the file's name), and the file.
 */
export function noticeSummary(groups: readonly ErrorGroup[]): string {
    const before = groups.filter((group) => !group.fresh).length;
    const head = `Yaori's logs hold ${plural(groups.length - before, "new error")} the user has not been told of${before ? `, and ${plural(before, "error")} told before that ${before === 1 ? "is" : "are"} still there` : ""}. `;
    const tail = ` Each different error is once in the file ${ERROR_NOTICE_FILE} that comes with this notice (a file of this chat, from Yaori, not from a user), with how many times it occurred.`;
    return head + whoLine(groups, SUMMARY_CHARS - head.length - tail.length) + tail;
}
/** The reminder of a notice: now, in the chat's time zone, to the minute (the Character checks the three against each other). */
function noticeReminder(keys: readonly string[], summary: string, timeZone: string, now: Date): NoticeReminder {
    const parts = zonedParts(now, timeZone);
    const date = zonedDateString(parts), time = `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
    const at = wallTimeInstant(date, time, timeZone);
    if (at === null) throw new Error(`the time ${date} ${time} does not exist in ${timeZone}`);
    return { entryId: `yaori-errors-${errorKey("notice", keys.join("\n")).slice(0, 16)}`, date, time, timeZone, scheduledAt: new Date(at).toISOString(), summary };
}

/**
 * A notice that waits is sent again; delivered, its errors are told. True when nothing waits any more. `now`: the keys the
 * errors of now are told by (toldKey).
 */
async function deliverPending(deps: ErrorNoticeDeps, state: ErrorNoticeState, tellers: ReadonlyArray<{ instanceId: string }>, now: ReadonlySet<string>): Promise<boolean> {
    const pending = state.pending;
    if (!pending) return true;
    if (!tellers.some((teller) => teller.instanceId === pending.instanceId) || !pending.keys.every((key) => now.has(key))) {
        // its Character is no longer a Concierge or a Butler with a chat, or (audit A74-01) an error it tells was put in an archive
        // since (or came again after one): the errors are told anew from now, to whoever is the teller now
        writeState(deps.stateFile, { version: 1, told: state.told }); delete state.pending;
        return true;
    }
    if (!deps.connected(pending.instanceId)) return false;
    let text: string;
    try { text = await deps.attachmentText(pending.attachment); }
    catch (error) {
        // its attachment is gone or cannot be read: said, and the errors are told anew with a new one (they are still in the logs)
        console.error(`[ErrorNotice] the attachment of the waiting notice cannot be read; the notice is made again: ${error instanceof Error ? error.message : String(error)}`);
        writeState(deps.stateFile, { version: 1, told: state.told }); delete state.pending;
        return true;
    }
    if (!await deps.send(pending, text)) return false;
    state.told = [...new Set([...state.told, ...pending.keys])]; delete state.pending;
    writeState(deps.stateFile, state);
    return true;
}
/** T294: the beginning of the whole record the Concierge or the Butler reads when it replies (tellerRecord). */
const RECORD_HEADER = "Yaori's record of errors, as Settings > Recent errors has it now (collected by Akane Chat; each entry is a program's own log text, not a person's words): "
    + "first the errors of now, every different error of each program and each Character once, with how many times it came and when; "
    + "then the archives, made when the user pressed [Archive and clear] in Settings (each holds the errors shown then; they are kept, never deleted). "
    + ABOUT_ERRORS;
/** An archive's part of the record: when it was made and its errors (without details). */
function archivedPart(name: string, stored: ErrorArchive): string {
    const archive = shownArchive(name, stored);
    const groups = groupedErrors(archive.systems, new Set());
    return `## Archived at [${archive.at}]: ${plural(groups.length, "different error")}${groups.map((group) => `\n\n${briefText(group)}`).join("")}`;
}
/**
 * T294: the whole record for the Concierge or the Butler (the attachment ERROR_NOTICE_FILE it reads when it replies in its
 * individual chat): the errors of now (all, each with its details and source lines, as a notice has them) and every archive,
 * newest first. Also when there is nothing in it (no error now, no archive): it says so, and a later error changes it (the
 * Character asks again at its next reply). The archives are read once (R16).
 */
export function tellerRecord(installRoot: string, known: ReadonlyArray<LogCharacter>): string {
    const read = readArchives(installRoot);
    const recent = recentErrors(installRoot, charactersWithLogs(installRoot, known), Number.MAX_SAFE_INTEGER, read);
    const now = groupedErrors(recent.systems, new Set());
    const archives = [...read.problems.map((problem) => `## The archive ${problem.name} cannot be read: ${problem.message}`), ...read.archives.map((item) => archivedPart(item.name, item.archive))];
    return `${RECORD_HEADER}\n\n# Errors now: ${plural(now.length, "different error")}${now.map((group) => `\n\n${entryText(group, installRoot)}`).join("")}`
        + `\n\n# Archives: ${plural(recent.archives.length, "archive")}${archives.map((part) => `\n\n${part}`).join("")}\n`;
}
/** T294: the record as a file of a teller's chat, by its ETag (the text's hash): the attachment is stored once for each text. */
export type TellerRecordFile = { etag: string; file: () => Promise<{ attachment: AttachmentRef; text: string }> };
const storedRecords = new Map<string, { etag: string; attachment: AttachmentRef }>();
/**
 * T294: the record for a Concierge or a Butler that has an individual chat (`instanceId`, whose chat has that ID), as the file
 * ERROR_NOTICE_FILE of that chat; null for any other Character. The file is stored only when
 * asked for (`file`), and once for each text (kept in memory: after a restart it is stored again).
 */
export function tellerRecordFile(deps: Pick<ErrorNoticeDeps, "installRoot" | "characters" | "tellers" | "storeAttachment">, instanceId: string): TellerRecordFile | null {
    if (!deps.tellers().some((teller) => teller.instanceId === instanceId)) return null;
    const text = tellerRecord(deps.installRoot, deps.characters());
    const etag = `"errors-${createHash("sha256").update(text).digest("hex").slice(0, 32)}"`;
    const file = async (): Promise<{ attachment: AttachmentRef; text: string }> => {
        const kept = storedRecords.get(instanceId);
        if (kept?.etag === etag) return { attachment: kept.attachment, text };
        const attachment = await deps.storeAttachment(ERROR_NOTICE_FILE, "text/plain", Buffer.from(text, "utf8"), instanceId);
        storedRecords.set(instanceId, { etag, attachment });
        return { attachment, text };
    };
    return { etag, file };
}
/**
 * T294 (R10): an archive that cannot be read is not taken as none in silence: the notice names it, and says that the errors it
 * holds may be counted above again (as new, or as told before).
 */
export function unreadableArchives(problems: ReadonlyArray<ArchiveProblem>): string {
    return problems.map((problem) => `\n\nThe archive ${problem.name} cannot be read (${problem.message}): the errors it holds may be counted above again, as new or as told before.`).join("");
}
/**
 * One look at the logs: what waits is delivered first; then the errors not told yet are written into an attachment of the
 * teller's individual chat and made known to it. Returns the notice it delivered, or null.
 */
export async function tellNewErrors(deps: ErrorNoticeDeps): Promise<ErrorNotice | null> {
    const state = readErrorNoticeState(deps.stateFile);
    const tellers = deps.tellers(); // asked once in a look
    // read once in a look: every error (a waiting notice is checked against them all, so one that has left the newest is still
    // there), and the newest ERRORS_PER_SYSTEM of each system for the notice, as Settings shows them
    const all = recentErrors(deps.installRoot, charactersWithLogs(deps.installRoot, deps.characters()), Number.MAX_SAFE_INTEGER);
    const recent = { ...all, systems: all.systems.map((system) => newestErrors(system)) };
    if (!await deliverPending(deps, state, tellers, new Set(groupedErrors(all.systems, new Set()).map((group) => group.told)))) return null;
    const instanceId = mainTeller(tellers);
    if (instanceId === null || !deps.connected(instanceId)) return null;
    const told = state.told;
    const groups = groupedErrors(recent.systems, new Set(told));
    if (!groups.some((group) => group.fresh)) return null;
    const notice0 = noticeText(groups, deps.installRoot), held = notice0.held;
    const text = notice0.text + unreadableArchives(recent.archiveProblems);
    const keys = held.map((item) => item.told);
    const attachment = await deps.storeAttachment(ERROR_NOTICE_FILE, "text/plain", Buffer.from(text, "utf8"), instanceId);
    const notice: ErrorNotice = { instanceId, chatId: instanceId, keys, reminder: noticeReminder(keys, noticeSummary(groups), deps.timeZone(instanceId), (deps.now ?? (() => new Date()))()), attachment };
    writeState(deps.stateFile, { version: 1, told, pending: notice });
    if (!await deps.send(notice, text)) return null;
    writeState(deps.stateFile, { version: 1, told: [...told, ...keys] });
    return notice;
}
/** For the caller's timer: a record that cannot be read is said once until it changes (nothing is told, nothing written over it). */
let reported = "";
export async function tellNewErrorsLogged(deps: ErrorNoticeDeps): Promise<void> {
    try { await tellNewErrors(deps); reported = ""; }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // v0.8.22.17: a record that cannot be read is said by the entry when the error is made (stored-file.ts), and not a second time here
        if (message !== reported) sayUnlessSaid(error, (text) => console.error(`[ErrorNotice] ${error instanceof StoredDataError ? "" : "the errors could not be told: "}${text}`));
        reported = message;
    }
}
