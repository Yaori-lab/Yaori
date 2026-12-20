import { createHash } from "node:crypto";
import { StoredDataError, sayUnlessSaid, storedJson, storedObject, storedPartProblem } from "./stored-file.ts";
import { STORED_ATTACHMENT_REF } from "./attachments.ts";
import { replaceFileDurableSync } from "./durable-file.ts";
import { existsSync } from "node:fs";
import { charactersDir } from "./install-layout.ts";
import { ERRORS_PER_SYSTEM, characterFolderNames, recentErrors, type LogCharacter, type RecentError, type SystemErrors } from "./recent-errors.ts";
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
 * last times and versions): its key, the error, and whether it has not been told yet (`fresh`).
 */
export type ErrorGroup = { key: string; system: SystemErrors; error: RecentError; fresh: boolean };

const HASH = /^[a-f0-9]{64}$/u;
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
/** An error's key: its program (or Character) and its message. The time and the details are not part of it. */
export function errorKey(systemId: string, message: string): string { return createHash("sha256").update(`${systemId}\n${message}`).digest("hex"); }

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
        const key = errorKey(system.id, error.message);
        return { key, system, error, fresh: !told.has(key) };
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
function occurrences({ error: { count, first, last } }: ErrorGroup): string {
    return count === 1 ? `once, at [${last.at}] (v${last.version})` : `${count} times, first at [${first.at}] (v${first.version}), last at [${last.at}] (v${last.version})`;
}
/** An error without its details (one told before); and with its newest details. */
const briefText = (group: ErrorGroup): string => [`## ${whoseOf(group.system)} (${group.system.log})`, occurrences(group), group.error.message].join("\n");
const entryText = (group: ErrorGroup): string => (group.error.detail ? `${briefText(group)}\n${group.error.detail}` : briefText(group));
const HEADER = "Errors recorded in the logs of Yaori's programs and Characters (collected by Akane Chat; each entry is a program's own log text, not a person's words).\n"
    + `This is what Settings > Recent errors shows now (the ${ERRORS_PER_SYSTEM} different errors that came last in each program's and each Character's log): `
    + "each different error of a program or a Character is here once, with how many times it came and when the first and the last were.";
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
export function noticeText(groups: readonly ErrorGroup[]): { text: string; held: ErrorGroup[] } {
    const fresh = groups.filter((group) => group.fresh), before = groups.filter((group) => !group.fresh);
    const body = (list: readonly ErrorGroup[], render: (group: ErrorGroup) => string): string => list.map((group) => `\n\n${render(group)}`).join("");
    const parts = [`${HEADER}\n${whoLine(groups)}`, `# Not told to the user yet: ${plural(fresh.length, "different error")}${body(fresh, entryText)}`];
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

/** A notice that waits is sent again; delivered, its errors are told. True when nothing waits any more. */
async function deliverPending(deps: ErrorNoticeDeps, state: ErrorNoticeState, tellers: ReadonlyArray<{ instanceId: string }>): Promise<boolean> {
    const pending = state.pending;
    if (!pending) return true;
    if (!tellers.some((teller) => teller.instanceId === pending.instanceId)) {
        // its Character is no longer a Concierge or a Butler with a chat: the errors are told anew, to whoever is the teller now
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
/**
 * One look at the logs: what waits is delivered first; then the errors not told yet are written into an attachment of the
 * teller's individual chat and made known to it. Returns the notice it delivered, or null.
 */
export async function tellNewErrors(deps: ErrorNoticeDeps): Promise<ErrorNotice | null> {
    const state = readErrorNoticeState(deps.stateFile);
    const tellers = deps.tellers(); // asked once in a look
    if (!await deliverPending(deps, state, tellers)) return null;
    const instanceId = mainTeller(tellers);
    if (instanceId === null || !deps.connected(instanceId)) return null;
    const told = state.told;
    const groups = groupedErrors(recentErrors(deps.installRoot, charactersWithLogs(deps.installRoot, deps.characters())).systems, new Set(told));
    if (!groups.some((group) => group.fresh)) return null;
    const { text, held } = noticeText(groups);
    const keys = held.map((item) => item.key);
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
