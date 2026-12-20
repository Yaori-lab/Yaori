import { existsSync, readdirSync } from "node:fs";
import { SERVER_DIRS, characterDirOf, launcherDir, serverDir } from "./install-layout.ts"; // v0.8.16.0
import path from "node:path";
import { ERROR_RECORD_FILE, errorRecordOf, type ErrorRecordEntry } from "./console-log-format.ts";
import { storedTextAs } from "./stored-file.ts";

/**
 * v0.8.13.29: the recent errors of every Yaori system, for "Recent errors" at the bottom of Settings.
 * v0.8.22.1: the same file in Akane Chat and in Heaven's Door. The Settings page asks Heaven's Door, which reads the logs itself
 * (it asked Akane Chat through Heaven's Door: with Akane Chat not running, no error could be looked at).
 * Each system writes data/log/console.txt with the shared console-log.ts. This only READS what it writes beside it,
 * data/log/errors.txt (v0.8.22.97, T79: every different [ERROR] once, with its times; until then the last 512 KiB of each
 * console<N>.txt were read, and an error before them was not seen); it never writes or removes anything, and never reads a
 * Character's card, memories or chats. An errors.txt that cannot be read is an error naming it (R10).
 */
export type LogSystem = { id: string; name: string; kind: "service" | "character"; dir: string };
/** A Character whose log is read: its folder is `dir`, or the installation's folder of that ID when none is given. */
export type LogCharacter = { instanceId: string; characterName?: string; dir?: string };
export type RecentError = ErrorRecordEntry;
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

/** A system's different errors, the one that came last first (at most `limit`). */
export function systemErrors(system: LogSystem, installRoot: string, limit = ERRORS_PER_SYSTEM): SystemErrors {
    const logDir = path.join(system.dir, "data", "log"), file = path.join(logDir, ERROR_RECORD_FILE);
    const entries = storedTextAs(file, errorRecordOf) ?? [];
    const errors = entries.slice(0, limit).map((entry) => ({ ...entry, message: clip(entry.message, MESSAGE_CHARS), detail: clip(entry.detail, DETAIL_CHARS) }));
    const found = entries.length > 0 || existsSync(path.join(logDir, "console.txt"));
    return { id: system.id, name: system.name, kind: system.kind, log: path.relative(installRoot, file), found, errors, more: entries.length > limit };
}

export function recentErrors(installRoot: string, characters: ReadonlyArray<LogCharacter>): { systems: SystemErrors[] } {
    return { systems: installationSystems(installRoot, characters).map((system) => systemErrors(system, installRoot)) };
}
