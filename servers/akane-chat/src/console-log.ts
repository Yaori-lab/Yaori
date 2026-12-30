/**
 * v0.8.13.29: one console log for every Yaori system. The same file is in each component's src/ (Akane Chat, the
 * Characters, Heaven's Door, Gold Experience, Crazy Diamond, D4C, LLM Activity, the launcher) and start.cmd loads it
 * first (node --import ./src/console-log.ts ...), so it also records an exception thrown while the program is still
 * loading (a missing file, a syntax error), which used to close the window before it could be read.
 *
 * - data/log/console.txt (under the working folder, which start.cmd sets to the component's folder): every console
 *   call, with a timestamp, errors tagged [ERROR] and warnings [WARN] (console-log-format.ts). The previous runs are
 *   kept as console<N>.txt (the latest three).
 * - The screen shows what it showed before: everything (with the timestamp), or only errors for Akane Chat and the
 *   Characters (their consoles stay quiet; consoleVisible() writes a line to both).
 * - An uncaught exception or unhandled rejection is written as "[Fatal] ..." and the process ends with exit code 1.
 * - Only in the main thread (a worker never rotates or writes the log).
 * - Written synchronously: a program that ends abruptly (above all while it is still starting) leaves nothing unwritten.
 * - v0.8.15.165 (SA164-04 of the static analysis of v0.8.15.164: about 250 MB, then the same as at a start):
 *   while the program runs, a console.txt that reaches MAX_LOG_BYTES is closed and archived the same way as at a start
 *   (console<N>.txt, the latest three kept), and a new console.txt starts with a line naming the version. The limit is
 *   YAORI_CONSOLE_LOG_MAX_BYTES (digits, bytes) when set; a value that is not a positive integer stops the program.
 * - v0.8.22.97 (T79): data/log/errors.txt beside it: every different [ERROR] of the program once, with when it came first and
 *   last, in which versions, and how many times (console-log-format.ts). Updated at each [ERROR] (replaced whole), never rotated.
 */
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, writeSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatWithOptions } from "node:util";
import { isMainThread } from "node:worker_threads";
import { deviceTimeZone, ERROR_RECORD_FILE, errorRecordOf, errorRecordText, formatConsoleEntry, formatLogTimestamp, levelTag, withError, type ConsoleLevel, type ErrorRecordEntry } from "./console-log-format.ts";
import { replaceFileDurableSync } from "./durable-file.ts";
import { storedJson, storedObject, storedObjectAt, storedStringAt, storedTextAs } from "./stored-file.ts";

const DISPLAY_NAMES: Record<string, string> = {
    "akane-chat": "Akane Chat", "yaori-independent-character": "Akane Chat Character", "yaori-heavens-door": "Heaven's Door",
    "yaori-gold-experience": "Gold Experience", "yaori-crazy-diamond": "Crazy Diamond", "yaori-d4c": "D4C",
    "yaori-llm-activity": "AI Model Activity", "yaori-launcher": "Launcher",
};
const ERRORS_ONLY_ON_SCREEN = new Set(["akane-chat", "yaori-independent-character"]);
const METHODS: ConsoleLevel[] = ["log", "info", "warn", "error", "debug"];
const MAX_ARCHIVED = 3;
const DEFAULT_MAX_LOG_BYTES = 250 * 1024 * 1024;
const NODE_WARNING = /^\(node:\d+\) (?:\[[A-Z0-9_]+\] )?[A-Za-z]*Warning: /u;

/** v0.8.15.165: the size at which the running console.txt is archived and a new one started. */
function maxLogBytes(): number {
    const given = process.env.YAORI_CONSOLE_LOG_MAX_BYTES;
    if (given === undefined || given === "") return DEFAULT_MAX_LOG_BYTES;
    if (!/^[1-9]\d*$/u.test(given) || !Number.isSafeInteger(Number(given))) {
        throw new Error(`YAORI_CONSOLE_LOG_MAX_BYTES must be a positive integer of bytes; it is ${JSON.stringify(given)}.`);
    }
    return Number(given);
}
export const MAX_LOG_BYTES = maxLogBytes();
/**
 * v0.8.16.6: how long after a failed archiving (a locked file, say) the next try waits; a minute, or YAORI_CONSOLE_LOG_ROLL_RETRY_MS
 * (a positive integer of milliseconds; the tests make it short). Not a positive integer: the program stops (no silent default).
 */
function rollRetryMs(): number {
    const given = process.env.YAORI_CONSOLE_LOG_ROLL_RETRY_MS;
    if (given === undefined || given === "") return 60_000;
    if (!/^[1-9]\d*$/u.test(given) || !Number.isSafeInteger(Number(given))) {
        throw new Error(`YAORI_CONSOLE_LOG_ROLL_RETRY_MS must be a positive integer of milliseconds; it is ${JSON.stringify(given)}.`);
    }
    return Number(given);
}
export const ROLL_RETRY_MS = rollRetryMs();

const componentRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/**
 * v0.8.15.26: the log's first line names the version, so an old log is not read as a new
 * one. Without a readable version in package.json the program does not start (before, it was written as "unknown").
 */
const packageFile = path.join(componentRoot, "package.json");
const VERSION_PATTERN = /^\d+(?:\.\d+)+$/u;
// v0.8.22.18 (R10): through the one entry (its error names the file and the reason); no such file is an error too
const packageJson: { name?: unknown; version?: unknown } | null = storedJson(packageFile, storedObject);
if (packageJson === null) throw new Error(`${packageFile} could not be read; the version is needed for the log: no such file`);
if (typeof packageJson.version !== "string" || !VERSION_PATTERN.test(packageJson.version)) {
    throw new Error(`${packageFile} has no valid version (digits separated by dots); it is needed for the log.`);
}
// v0.8.15.26: the program's name comes from package.json too; without it the program does not start (before, the
// folder's name was used silently).
if (typeof packageJson.name !== "string" || !packageJson.name.trim()) {
    throw new Error(`${packageFile} has no name; it is needed for the log.`);
}
const packageName = packageJson.name, packageVersion = packageJson.version;

export const COMPONENT_NAME = DISPLAY_NAMES[packageName] ?? packageName;
export const COMPONENT_VERSION = packageVersion;
export const CONSOLE_LOG_PATH = path.resolve(process.cwd(), "data", "log", "console.txt");
/** v0.8.22.97 (T79): every different [ERROR] of the program once (console-log-format.ts). */
export const ERROR_RECORD_PATH = path.join(path.dirname(CONSOLE_LOG_PATH), ERROR_RECORD_FILE);

/**
 * The time zone of the timestamps: config/settings.json ui.timeZone where the program's settings have one, until the program names
 * its own source (setConsoleTimeZoneSource). T330: the device's zone without that key, without a settings file, and for a value
 * that is no zone (Akane Chat's "local").
 * v0.8.20.12: a settings file that cannot be read stops the start (it was the default).
 */
let timeZoneSource: () => string = (() => {
    const set = storedJson(path.resolve(process.cwd(), "config", "settings.json"), (value) => { const ui = storedObjectAt(storedObject(value), "ui"); return ui && storedStringAt(ui, "timeZone"); });
    const zone = set?.trim() || deviceTimeZone();
    return () => zone;
})();
export function setConsoleTimeZoneSource(source: () => string): void { timeZoneSource = source; }
export function formatConsoleTimestamp(now = new Date(), timeZone = timeZoneSource()): string { return formatLogTimestamp(now, timeZone); }

type Logger = { write(line: string): void; close(): Promise<void>; failed(): boolean };
const STATE = Symbol.for("yaori.consoleLog");
const globalState = globalThis as typeof globalThis & { [STATE]?: { logger: Logger; screen: Map<ConsoleLevel, (...args: unknown[]) => void> } };

function rotate(currentPath: string): boolean {
    const directory = path.dirname(currentPath);
    const archived = readdirSync(directory, { withFileTypes: true })
        .flatMap((entry) => { const match = entry.isFile() ? /^console(\d+)\.txt$/u.exec(entry.name) : null; return match ? [{ index: Number(match[1]), file: path.join(directory, entry.name) }] : []; })
        .filter((item) => Number.isSafeInteger(item.index) && item.index > 0)
        .sort((a, b) => a.index - b.index);
    if (existsSync(currentPath)) {
        const index = (archived.at(-1)?.index ?? 0) + 1;
        const file = path.join(directory, `console${index}.txt`);
        renameSync(currentPath, file);
        archived.push({ index, file });
    }
    while (archived.length > MAX_ARCHIVED) unlinkSync(archived.shift()!.file);
    return true;
}

type ErrorRecord = { note(stamp: string, logged: string): void; problem: string | null };
/**
 * v0.8.22.97 (T79): errors.txt as it is when the program starts, and what updates it at each [ERROR] (`logged`: the entry as
 * console.txt has it after its timestamp). One that cannot be read is never written over (R10): it is kept under another name
 * (`problem` says so, for console.txt once the console is ready) and a new one is started; when it cannot be moved either,
 * nothing is recorded in this run. A write that fails is said on the screen and in console.txt once, until one succeeds.
 */
function openErrorRecord(logger: Logger, sayError: (text: string) => void): ErrorRecord {
    for (const name of readdirSync(path.dirname(ERROR_RECORD_PATH))) if (name.startsWith(`${ERROR_RECORD_FILE}.`) && name.endsWith(".tmp")) rmSync(path.join(path.dirname(ERROR_RECORD_PATH), name), { force: true });
    let entries: ErrorRecordEntry[] | null = [], problem: string | null = null, failing = false;
    try { entries = storedTextAs(ERROR_RECORD_PATH, errorRecordOf) ?? []; }
    catch (error) {
        const kept = path.join(path.dirname(ERROR_RECORD_PATH), `errors-unreadable-${Date.now()}.txt`), reason = error instanceof Error ? error.message : String(error);
        try { renameSync(ERROR_RECORD_PATH, kept); problem = `[ErrorLog] ${reason}; it is kept as ${path.basename(kept)} and a new ${ERROR_RECORD_FILE} is started.`; }
        catch (moved) { entries = null; problem = `[ErrorLog] ${reason}; it could not be kept under another name either (${moved instanceof Error ? moved.message : String(moved)}), so no error is recorded in ${ERROR_RECORD_FILE} in this run.`; }
    }
    const note = (stamp: string, logged: string) => {
        if (entries === null) return;
        entries = withError(entries, logged, { at: stamp.slice(1, -1), version: COMPONENT_VERSION });
        try { replaceFileDurableSync(ERROR_RECORD_PATH, errorRecordText(entries)); failing = false; }
        catch (error) {
            if (failing) return;
            failing = true;
            const text = `[ErrorLog] ${ERROR_RECORD_PATH} could not be written: ${error instanceof Error ? error.message : String(error)}`;
            logger.write(`${formatConsoleEntry(formatConsoleTimestamp(), levelTag("error"), text)}\n`); // not through console.error: it would be noted again
            sayError(text);
        }
    };
    return { note, problem };
}

function install(): { logger: Logger; screen: Map<ConsoleLevel, (...args: unknown[]) => void> } {
    const screen = new Map(METHODS.map((method) => [method, console[method].bind(console)] as const));
    const print = screen.get("log")!;
    // The header comes first, so it is on the screen even when the log cannot be opened.
    print(`Starting ${COMPONENT_NAME} Version ${COMPONENT_VERSION} ...`);
    print(`Node.js ${process.version}`);
    print(`Log: ${CONSOLE_LOG_PATH}`);
    let failed = false, rotated = false;
    try { mkdirSync(path.dirname(CONSOLE_LOG_PATH), { recursive: true }); rotated = rotate(CONSOLE_LOG_PATH); }
    catch (error) { screen.get("error")!(`[ConsoleLog] rotation failed: ${error instanceof Error ? error.message : String(error)}`); }
    // When the rotation failed, an existing console.txt is kept (appended to) rather than emptied.
    const fail = (error: unknown) => {
        if (failed) return;
        failed = true;
        screen.get("error")!(`[ConsoleLog] ${CONSOLE_LOG_PATH} could not be written: ${error instanceof Error ? error.message : String(error)}`);
    };
    // v0.8.16.6 (an outside review): a failed archiving is tried again after ROLL_RETRY_MS (before, never again in that process).
    let fd: number | null = null, written = 0, rollRetryAt = 0;
    const open = (mode: "a" | "w") => { fd = openSync(CONSOLE_LOG_PATH, mode); written = mode === "a" ? statSync(CONSOLE_LOG_PATH).size : 0; };
    try { open(!rotated && existsSync(CONSOLE_LOG_PATH) ? "a" : "w"); } catch (error) { fail(error); }
    const put = (line: string) => {
        if (failed || fd === null) return;
        try { writeSync(fd, line, null, "utf8"); written += Buffer.byteLength(line, "utf8"); } catch (error) { fail(error); }
    };
    /**
     * v0.8.15.165 (SA164-04): console.txt reached MAX_LOG_BYTES: it is closed and archived as at a start (console<N>.txt,
     * the latest three kept), and a new console.txt starts with the version line. When the archiving fails, the file is
     * kept and appended to (said once on the screen), as at a start.
     */
    const roll = () => {
        if (fd === null) return;
        try { closeSync(fd); } catch { /* already closed */ }
        fd = null;
        let rolled = true;
        try { rotate(CONSOLE_LOG_PATH); open("w"); }
        catch (error) {
            rolled = false;
            rollRetryAt = Date.now() + ROLL_RETRY_MS;
            screen.get("error")!(`[ConsoleLog] rotation failed: ${error instanceof Error ? error.message : String(error)} (tried again in ${ROLL_RETRY_MS / 1000} s)`);
            try { open("a"); } catch (again) { fail(again); return; }
        }
        if (rolled) rollRetryAt = 0;
        put(rolled
            ? `${formatConsoleTimestamp()} Logging continued. v${COMPONENT_VERSION} (the previous console.txt reached ${MAX_LOG_BYTES} bytes and was archived)\n`
            : `${formatConsoleTimestamp()} Logging continued in the same file. v${COMPONENT_VERSION} (console.txt reached ${MAX_LOG_BYTES} bytes but could not be archived; tried again later)\n`);
    };
    const logger: Logger = {
        write: (line) => {
            if (failed || fd === null) return;
            if (written > 0 && written + Buffer.byteLength(line, "utf8") > MAX_LOG_BYTES && (rollRetryAt === 0 || Date.now() >= rollRetryAt)) roll();
            put(line);
        },
        close: async () => {
            if (fd === null) return;
            try { closeSync(fd); } catch { /* already closed */ }
            fd = null;
        },
        failed: () => failed || fd === null,
    };
    const started = `${formatConsoleTimestamp()} Logging started. v${COMPONENT_VERSION}`;
    logger.write(`${started}\n`);
    print(started);

    let errors: ErrorRecord | null = null;
    try { errors = openErrorRecord(logger, screen.get("error")!); }
    catch (error) { screen.get("error")!(`[ErrorLog] ${ERROR_RECORD_PATH} could not be opened: ${error instanceof Error ? error.message : String(error)}`); }
    const errorsOnly = ERRORS_ONLY_ON_SCREEN.has(packageName);
    for (const method of METHODS) {
        const original = screen.get(method)!;
        console[method] = ((...args: unknown[]) => {
            const stamp = formatConsoleTimestamp(), text = formatWithOptions({ colors: false }, ...args);
            // Node.js prints its own warnings ("(node:123) ExperimentalWarning: ...") through console.error: they are warnings.
            const level = method === "error" && NODE_WARNING.test(text) ? "warn" : method;
            const logged = formatConsoleEntry(stamp, levelTag(level), text);
            logger.write(`${logged}\n`);
            if (level === "error") errors?.note(stamp, logged.slice(stamp.length + 1)); // v0.8.22.97 (T79)
            if (!errorsOnly || method === "error" || logger.failed()) original(...stamped(stamp, args));
        }) as typeof console[typeof method];
    }

    if (errors?.problem) console.error(errors.problem);
    let fatal = false;
    const onFatal = async (kind: string, error: unknown) => {
        if (fatal) return;
        fatal = true;
        console.error(`[Fatal] ${kind}: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
        try { await logger.close(); } catch { /* best effort */ }
        process.exit(1);
    };
    process.once("uncaughtException", (error) => { void onFatal("uncaughtException", error); });
    process.once("unhandledRejection", (reason) => { void onFatal("unhandledRejection", reason); });
    return { logger, screen };
}

function stamped(stamp: string, args: unknown[]): unknown[] {
    return typeof args[0] === "string" ? [`${stamp} ${args[0]}`, ...args.slice(1)] : [stamp, ...args];
}

const state = isMainThread ? (globalState[STATE] ??= install()) : null;

/** A line written to console.txt and always shown on the screen (also where the screen shows only errors). */
export function consoleVisible(...args: unknown[]): void {
    const stamp = formatConsoleTimestamp();
    state?.logger.write(`${formatConsoleEntry(stamp, "", formatWithOptions({ colors: false }, ...args))}\n`);
    (state?.screen.get("log") ?? console.log)(...stamped(stamp, args));
}

/** Flushes and closes console.txt (before the process exits). */
export function closeConsoleLog(): Promise<void> {
    return state ? state.logger.close() : Promise.resolve();
}
