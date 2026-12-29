import { existsSync, readdirSync } from "node:fs";
import { SERVER_DIRS, characterDirOf, launcherDir, serverDir } from "./install-layout.ts"; // v0.8.16.0
import path from "node:path";
import { ERROR_RECORD_FILE, errorIdentity, errorRecordOf, wallTime, type ErrorRecordEntry } from "./console-log-format.ts";
import { storedCount, storedJson, storedOneOf, storedShape, storedTextAs } from "./stored-file.ts";

/**
 * v0.8.13.29: the recent errors of every Yaori system, for "Recent errors" at the bottom of Settings.
 * v0.8.22.1: the same file in Akane Chat and in Heaven's Door. The Settings page asks Heaven's Door, which reads the logs itself
 * (it asked Akane Chat through Heaven's Door: with Akane Chat not running, no error could be looked at).
 * Each system writes data/log/console.txt with the shared console-log.ts. This only READS what it writes beside it,
 * data/log/errors.txt (v0.8.22.97, T79: every different [ERROR] once, with its times; until then the last 512 KiB of each
 * console<N>.txt were read, and an error before them was not seen); it never writes or removes any of them, and never reads a
 * Character's card, memories or chats. An errors.txt that cannot be read is an error naming it (R10).
 * T294 ([Archive and clear]): the errors shown are put in an archive (errorArchiveDir: one file for each time, kept), and
 * from then on only what came after is shown. errors.txt is not changed: a program that runs holds its record and writes it
 * whole at its next error, so the record of another program cannot be emptied from here. What an error's entry has more than
 * the archives hold for it (its program and message) is what came after.
 */
export type LogSystem = { id: string; name: string; kind: "service" | "character"; dir: string };
/** A Character whose log is read: its folder is `dir`, or the installation's folder of that ID when none is given. */
export type LogCharacter = { instanceId: string; characterName?: string; dir?: string };
/** An error as shown: its entry, and when it is also in the archives, how many times it is there (`count` is then the times after them). */
export type RecentError = ErrorRecordEntry & { archived?: number };
/** A system's errors: `log` its errors.txt (from the installation), `found` whether it has a log, `more` whether it has more different errors than `errors`. */
export type SystemErrors = { id: string; name: string; kind: LogSystem["kind"]; log: string; found: boolean; errors: RecentError[]; more: boolean };

// v0.8.16.0: the folders as install-layout.ts places them (the servers under servers/, the Launcher at the top).
export const SERVICES: ReadonlyArray<{ id: string; name: string; dirOf: (installRoot: string) => string }> = [
    { id: "akane-chat", name: "Akane Chat", dirOf: (root) => serverDir(root, SERVER_DIRS.akaneChat) },
    { id: "heavens-door", name: "Heaven's Door", dirOf: (root) => serverDir(root, SERVER_DIRS.heavensDoor) },
    { id: "d4c", name: "D4C", dirOf: (root) => serverDir(root, SERVER_DIRS.d4c) },
    { id: "llm-activity", name: "AI Model Activity", dirOf: (root) => serverDir(root, SERVER_DIRS.llmActivity) },
    { id: "launcher", name: "Launcher", dirOf: (root) => launcherDir(root) },
];
const MESSAGE_CHARS = 2000;
const DETAIL_CHARS = 8000;
export const ERRORS_PER_SYSTEM = 20;
/**
 * The names of the Characters' folders in `root` (the Characters' folder, which is there). v0.8.9.3.1: .deleted (Characters
 * deleted from Akane Chat) and .creating-* (being added) are not Characters. v0.8.22.49: here, the one rule of both readers
 * of the recent errors (the Settings page of Heaven's Door, and Akane Chat's notice of errors).
 */
export function characterFolderNames(root: string): string[] {
    return readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en"))
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).map((entry) => entry.name);
}

/** The systems of an installation: the services, then the registered Characters (their own folders). */
export function installationSystems(installRoot: string, characters: ReadonlyArray<LogCharacter>): LogSystem[] {
    return [
        ...SERVICES.map((service) => ({ id: service.id, name: service.name, kind: "service" as const, dir: service.dirOf(installRoot) })),
        ...characters.filter((item) => /^[A-Za-z0-9_-]{1,64}$/u.test(item.instanceId)).map((item) => ({
            id: item.instanceId, name: item.characterName || item.instanceId, kind: "character" as const,
            dir: characterLogDir(installRoot, item),
        })),
    ];
}

/** The folder of a Character's log: the one given, else the installation's folder of its ID. */
function characterLogDir(installRoot: string, item: LogCharacter): string { return item.dir ?? characterDirOf(installRoot, item.instanceId); }

const clip = (text: string, max: number) => text.length > max ? `${text.slice(0, max)}…` : text;

/** An entry as it is shown (its texts cut to their lengths). */
const shownEntry = <T extends ErrorRecordEntry>(entry: T): T => ({ ...entry, message: clip(entry.message, MESSAGE_CHARS), detail: clip(entry.detail, DETAIL_CHARS) });

/** A system's errors.txt (its path in the installation), whether it has a log, and every different error not archived (whole). */
function unarchivedErrors(system: LogSystem, installRoot: string, archived: ArchivedTimes): { log: string; found: boolean; errors: RecentError[] } {
    const logDir = path.join(system.dir, "data", "log"), file = path.join(logDir, ERROR_RECORD_FILE);
    const entries = storedTextAs(file, errorRecordOf) ?? [];
    const errors = entries.flatMap((entry) => afterArchives(entry, archived.get(archiveKey(system.id, entry.message))));
    return { log: path.relative(installRoot, file), found: entries.length > 0 || existsSync(path.join(logDir, "console.txt")), errors };
}
/** A system's different errors not archived, the one that came last first (at most `limit`). */
export function systemErrors(system: LogSystem, installRoot: string, limit = ERRORS_PER_SYSTEM, archived: ArchivedTimes = new Map()): SystemErrors {
    const { log, found, errors } = unarchivedErrors(system, installRoot, archived);
    return newestErrors({ id: system.id, name: system.name, kind: system.kind, log, found, errors: errors.map(shownEntry), more: false }, limit);
}
/** A system's errors as Settings shows them: the newest `limit` (the one place of that rule; error-notices.ts takes them from all). */
export function newestErrors(system: SystemErrors, limit = ERRORS_PER_SYSTEM): SystemErrors {
    return { ...system, errors: system.errors.slice(0, limit), more: system.more || system.errors.length > limit };
}

/** The recent errors (those after the archives), and the archives, newest first (one that cannot be read is in `archiveProblems`); `read`: the archives when the caller has read them already (read once in a request, R16). */
export function recentErrors(installRoot: string, characters: ReadonlyArray<LogCharacter>, limit = ERRORS_PER_SYSTEM, read = readArchives(installRoot)): RecentErrors {
    const { archives, problems } = read, times = archivedTimes(archives.map((item) => item.archive));
    return {
        systems: installationSystems(installRoot, characters).map((system) => systemErrors(system, installRoot, limit, times)),
        archives: archives.map(archiveSummary), archiveProblems: problems,
    };
}
export type RecentErrors = { systems: SystemErrors[]; archives: ArchiveSummary[]; archiveProblems: ArchiveProblem[] };

// ---- T294: the archives ----
/** The archives' folder: Heaven's Door's, whose Settings page makes them (Akane Chat reads them for the Concierge's and Butler's notice). */
export function errorArchiveDir(installRoot: string): string { return path.join(serverDir(installRoot, SERVER_DIRS.heavensDoor), "data", "error-archive"); }
/** One archive (`<time>.json`): when the list was cleared (`at`, as the logs write a time), and each system's errors then. */
export type ErrorArchive = { version: 1; at: string; systems: ArchivedSystem[] };
type ArchivedSystem = { id: string; name: string; kind: LogSystem["kind"]; log: string; errors: ErrorRecordEntry[] };
export type ArchiveSummary = { name: string; at: string; total: number; systems: Array<{ id: string; name: string; kind: LogSystem["kind"]; count: number }> };
export type ArchiveProblem = { name: string; message: string };
const MOMENT = { at: "string", version: "string" } as const;
const ENTRY = { message: "string", detail: "string", first: MOMENT, last: MOMENT, count: storedCount } as const;
const archiveShape = storedShape<ErrorArchive>({
    version: storedOneOf(1), at: "string",
    systems: [{ id: "string", name: "string", kind: storedOneOf("service", "character"), log: "string", errors: [ENTRY] }],
});
/** An archive's name: the time it was made (sorted as text, the newest last). */
const ARCHIVE_NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.json$/u;
const archiveNameOf = (now: Date): string => `${now.toISOString().replace(/[:.]/gu, "-")}.json`;

/** The archives, the newest first; one that cannot be read is said with its name (R10: it is not taken as none). */
export function readArchives(installRoot: string): { archives: Array<{ name: string; archive: ErrorArchive }>; problems: ArchiveProblem[] } {
    const dir = errorArchiveDir(installRoot), archives: Array<{ name: string; archive: ErrorArchive }> = [], problems: ArchiveProblem[] = [];
    if (!existsSync(dir)) return { archives, problems };
    for (const name of readdirSync(dir).filter((item) => ARCHIVE_NAME.test(item)).sort().reverse()) {
        try { archives.push({ name, archive: storedJson(path.join(dir, name), archiveShape)! }); }
        catch (error) { problems.push({ name: path.relative(installRoot, path.join(dir, name)), message: error instanceof Error ? error.message : String(error) }); }
    }
    return { archives, problems };
}
/** One archive by its name, its errors as the list shows them; null when there is none of that name. */
export function archiveByName(installRoot: string, name: string): { name: string; at: string; systems: SystemErrors[] } | null {
    const file = path.join(errorArchiveDir(installRoot), name);
    if (!ARCHIVE_NAME.test(name) || !existsSync(file)) return null;
    return shownArchive(name, storedJson(file, archiveShape)!);
}
/** An archive already read, its errors as the list shows them. */
export function shownArchive(name: string, archive: ErrorArchive): { name: string; at: string; systems: SystemErrors[] } {
    return { name, at: archive.at, systems: archive.systems.map((item) => ({ ...item, found: true, errors: item.errors.map(shownEntry), more: false })) };
}
export const archiveSummary = ({ name, archive }: { name: string; archive: ErrorArchive }): ArchiveSummary => {
    const systems = archive.systems.map((item) => ({ id: item.id, name: item.name, kind: item.kind, count: item.errors.length }));
    return { name, at: archive.at, total: systems.reduce((sum, item) => sum + item.count, 0), systems };
};

/**
 * For each program's (or Character's) error: how many times the archives hold, and how many of them each record of it holds
 * (by the record's first time: a record started anew has another one).
 */
type Archived = { count: number; byRecord: ReadonlyMap<string, number> };
export type ArchivedTimes = ReadonlyMap<string, Archived>;
const archiveKey = (systemId: string, message: string): string => `${systemId}\n${errorIdentity(message)}`; // T294: the same error at every call
function archivedTimes(archives: readonly ErrorArchive[]): ArchivedTimes {
    const times = new Map<string, { count: number; byRecord: Map<string, number> }>();
    for (const archive of archives) for (const system of archive.systems) for (const entry of system.errors) {
        const key = archiveKey(system.id, entry.message), item = times.get(key) ?? { count: 0, byRecord: new Map<string, number>() };
        item.count += entry.count; item.byRecord.set(entry.first.at, (item.byRecord.get(entry.first.at) ?? 0) + entry.count);
        times.set(key, item);
    }
    return times;
}
/**
 * An entry after the archives: as it is when they do not hold it; else the times of its record (errors.txt) the archives do
 * not hold, with how many times they hold in all; nothing when there are none. A record started anew (an errors.txt that could
 * not be read is kept under another name) has a first time later than the archived ones: none of its times are archived yet.
 */
function afterArchives(entry: ErrorRecordEntry, archived: Archived | undefined): RecentError[] {
    if (!archived) return [entry];
    // the archived times of its record: of the records begun when it was or later (T294: entries of the same error written apart
    // before, one a request's ID, become one entry of the earliest first time; a record started anew begins after all archived)
    const since = wallTime(entry.first.at);
    const held = [...archived.byRecord].reduce((sum, [first, count]) => wallTime(first) >= since ? sum + count : sum, 0);
    return entry.count > held ? [{ ...entry, count: entry.count - held, archived: archived.count }] : [];
}

/**
 * [Archive and clear]: the archive of every error shown now (each system's all, not only the newest ERRORS_PER_SYSTEM), of `at`
 * (the time as the logs write it), with the file's name; null when there is none. The caller writes it into errorArchiveDir
 * (Heaven's Door, whose page asks: this file only reads). While an archive cannot be read none is made: what it holds is not
 * known, so its errors would be archived twice (R10); the error names it.
 */
export function newArchive(installRoot: string, characters: ReadonlyArray<LogCharacter>, at: string, now = new Date()): { name: string; archive: ErrorArchive } | null {
    const { archives, problems } = readArchives(installRoot), times = archivedTimes(archives.map((item) => item.archive));
    if (problems.length) throw new Error(`the archive ${problems[0]!.name} cannot be read (${problems[0]!.message}), so nothing is archived`);
    const systems = installationSystems(installRoot, characters).map((system) => ({ system, ...unarchivedErrors(system, installRoot, times) }))
        .filter((item) => item.errors.length).map(({ system, log, errors }) => ({ id: system.id, name: system.name, kind: system.kind, log, errors: errors.map(archivedEntry) }));
    return systems.length ? { name: archiveNameOf(now), archive: { version: 1, at, systems } } : null;
}
/** An error as an archive holds it: its times after the archives before (not how many those hold). */
const archivedEntry = ({ message, detail, first, last, count }: RecentError): ErrorRecordEntry => ({ message, detail, first, last, count });
