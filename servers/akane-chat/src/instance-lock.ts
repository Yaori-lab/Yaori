/**
 * v0.8.13.32: one running copy per screen (Akane Chat, Heaven's Door, Crazy Diamond, LLM Activity; v0.8.13.34 also Gold
 * Experience and D4C). The same file is in each of their src/ folders. It works like a Character's ownership/lock.sqlite: an operating-system file lock on
 * data/instance/lock.sqlite (SQLite's own lock), taken first thing at startup and held for as long as the program runs.
 * The operating system drops it the moment the process ends (normally, killed, crashed, the PC shut down), so nothing
 * left on disk can make the screen look running. The Launcher asks the same lock whether a screen already runs: it is
 * the program itself that answers, not whichever program happens to use the port, and it is held from before the port
 * is opened.
 *
 * A second start of a screen that runs ends quietly with a warning (exit code 0); the running one is not affected.
 *
 * v0.8.13.34: holder.json records the holder's process number and app name. The Launcher stops a screen only when its
 * lock is held, the record names the expected app, and the process on the port confirms that process number (the
 * shutdown request carries it; any other process refuses), so it never asks another application to stop.
 */
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, rmSync, writeSync } from "node:fs";
import path from "node:path";
import { placeWrittenSync, replaceFileDurableSync } from "./durable-file.ts";
import { storedCount, storedJson, storedShape, storedTime } from "./stored-file.ts";

export const INSTANCE_DIRECTORY = path.join("data", "instance");
export const INSTANCE_LOCK_FILE = "lock.sqlite";
/**
 * T296 (a stop right after a start found nothing to stop, and what had been started came up after it): a start takes this lock some
 * time after it was asked (the start script, Node.js, the first lines), and the Launcher's stop knows a running program by its lock
 * alone. Whoever starts a program writes when into its folder first (markStarting: { since }; the Launcher writes the same file for
 * what it starts), and the program removes the file once it holds its lock: while it is there and young, the start is on its way,
 * and a stop waits for the lock (launcher.js startsOnTheirWay).
 */
export const STARTING_FILE = path.join("data", "starting.json");
/** A start refused because everything is being stopped (markStarting). */
export class StoppingAllError extends Error {
    constructor() { super("Everything is being stopped; nothing is started meanwhile."); }
}
const storedRunning = storedShape<{ pid: number; since: string }>({ pid: storedCount, since: storedTime });
function processRuns(pid: number): boolean {
    try { process.kill(pid, 0); return true; }
    catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; } // it runs, as another user
}
/**
 * Whether a stop of everything runs in the installation `installRoot`: the Launcher's stop has its file while it runs
 * (launcher/data/stop-all-running.json, { pid, since }: launcher.js markRunning) and its process runs. A file left by a stop
 * that was ended by force names a process that no longer runs and means nothing. A file that cannot be read is an error naming it (R10).
 */
export function stopAllMarked(installRoot: string, runs: (pid: number) => boolean = processRuns): boolean {
    return launcherMarked(installRoot, "stop-all-running.json", runs);
}
/** Whether the Launcher's file `name` names a process that runs. */
function launcherMarked(installRoot: string, name: string, runs: (pid: number) => boolean): boolean {
    const marked = storedJson(path.join(installRoot, "launcher", "data", name), storedRunning);
    return marked !== null && runs(marked.pid);
}
/**
 * Writes that the program in `programRoot` is being started now; answers what takes it back (for a start that could not be made).
 * A folder that is not there gets none; a file that cannot be written is said, and the start goes on.
 * The one place every start of a program passes right before it is made: once the file is written, a stop of everything that
 * runs (stopAllMarked) refuses the start here (StoppingAllError, the file taken back). In this order a stop that begins meanwhile
 * either finds the file and waits for the program, or has its own file written before this looks: whatever was checked earlier
 * and waited after, nothing is started behind a stop. So does a backup or an update that holds the installation (launcher.js
 * holdInstallation: a screen's page that found its server stopped by a backup had it started again in the middle of the copy).
 */
export function markStarting(programRoot: string, installRoot: string): () => void {
    const file = path.join(programRoot, STARTING_FILE);
    const back = (): void => rmSync(file, { force: true });
    if (!existsSync(programRoot)) return () => {};
    try {
        mkdirSync(path.dirname(file), { recursive: true });
        replaceFileDurableSync(file, `${JSON.stringify({ since: new Date().toISOString() })}\n`, "utf8");
    } catch (error) { console.warn(`[Start] ${file} could not be written: ${error instanceof Error ? error.message : String(error)}`); }
    try {
        if (stopAllMarked(installRoot)) throw new StoppingAllError();
        if (launcherMarked(installRoot, "installation-held.json", processRuns)) throw new Error("A backup or an update is running; nothing is started until it has ended.");
    } catch (error) { back(); throw error; }
    return back;
}
/** This program holds its lock: its start is no longer on its way. A file that cannot be removed is said (a stop then takes the lock's word while this program runs). */
function startArrived(root: string): void {
    try { rmSync(path.resolve(root, STARTING_FILE), { force: true }); }
    catch (error) { console.warn(`[Startup] ${path.resolve(root, STARTING_FILE)} could not be removed: ${error instanceof Error ? error.message : String(error)}`); }
}
/** How long a start waits for a brief check by the Launcher to pass. */
const ACQUIRE_WAIT_MS = 1_000;
const SQLITE_BUSY = 5, SQLITE_LOCKED = 6, SQLITE_CORRUPT = 11, SQLITE_NOTADB = 26;

type Lock = { exec(sql: string): void; close(): void };
/** Held until the process ends (a module-level reference, so it is never collected). */
let held: Lock | null = null;

function errcode(error: unknown): number { return Number((error as { errcode?: unknown }).errcode) & 0xff; }

async function openDatabase(file: string): Promise<Lock> {
    // SQLite still prints an "experimental" notice in Node.js 22; it says nothing about this program.
    const emit = process.emitWarning;
    process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
        if (/SQLite is an experimental feature/u.test(String((warning as Error)?.message ?? warning))) return;
        (emit as (...args: unknown[]) => void).call(process, warning, ...rest);
    }) as typeof process.emitWarning;
    try {
        const { DatabaseSync } = await import("node:sqlite");
        return new DatabaseSync(file) as unknown as Lock;
    } finally { process.emitWarning = emit; }
}

/**
 * Who holds the lock (v0.8.13.34: the Launcher reads it to know which process to ask to stop), written as a whole (T54: out of
 * tryInstanceLock). A record that cannot be written is said, and the lock is held all the same.
 */
function writeHolder(directory: string, app: string): void {
    try {
        const record = path.join(directory, "holder.json"), temporary = `${record}.${process.pid}.tmp`;
        // On the disk before it takes the record's name (fsync), so a power cut never leaves an empty record.
        const fd = openSync(temporary, "w");
        try { writeSync(fd, `${JSON.stringify({ pid: process.pid, app, since: new Date().toISOString() })}\n`, null, "utf8"); fsyncSync(fd); } finally { closeSync(fd); }
        placeWrittenSync(temporary, record);
    } catch (error) { console.warn(`[Startup] ${path.join(directory, "holder.json")} could not be written: ${error instanceof Error ? error.message : String(error)}`); }
}

/**
 * T54 (out of tryInstanceLock): after the lock could not be taken: false while another process holds it; true when the lock file
 * SQLite reports as damaged was removed to be made again (once; nothing is ever written to it); any other error is thrown.
 */
function madeAgain(error: unknown, attempt: number, file: string): boolean {
    const code = errcode(error);
    if (code === SQLITE_BUSY || code === SQLITE_LOCKED) return false;
    if (attempt > 0 || (code !== SQLITE_CORRUPT && code !== SQLITE_NOTADB)) throw error;
    for (const suffix of ["", "-journal"]) rmSync(`${file}${suffix}`, { force: true });
    return true;
}

/** Takes the lock, or returns false while another process holds it. */
export async function tryInstanceLock(root = process.cwd(), waitMs = ACQUIRE_WAIT_MS, app = ""): Promise<boolean> {
    if (held) return true;
    const directory = path.resolve(root, INSTANCE_DIRECTORY);
    mkdirSync(directory, { recursive: true });
    const file = path.join(directory, INSTANCE_LOCK_FILE);
    for (let attempt = 0; ; attempt += 1) {
        const db = await openDatabase(file);
        try {
            db.exec(`PRAGMA busy_timeout=${Math.max(0, Math.floor(waitMs))};`);
            db.exec("PRAGMA journal_mode=MEMORY;"); // nothing is written, and no journal file is made (OFF is refused by the newer Node.js)
            db.exec("BEGIN EXCLUSIVE;");
            held = db;
            writeHolder(directory, app);
            startArrived(root); // T296
            return true;
        } catch (error) {
            try { db.close(); } catch { /* holds nothing */ }
            if (!madeAgain(error, attempt, file)) return false;
        }
    }
}

/** Startup: takes the lock, or ends this second start with a warning. */
export async function holdInstanceLockOrEnd(name: string, root = process.cwd()): Promise<void> {
    if (await tryInstanceLock(root, ACQUIRE_WAIT_MS, name)) return;
    console.warn(`[Startup] ${name} is already running. This second start ends; the running one is not affected.`);
    const { closeConsoleLog } = await import("./console-log.ts");
    await closeConsoleLog();
    process.exit(0);
}
