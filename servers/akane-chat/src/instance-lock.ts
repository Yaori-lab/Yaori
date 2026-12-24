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
import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync, writeSync } from "node:fs";
import path from "node:path";

export const INSTANCE_DIRECTORY = path.join("data", "instance");
export const INSTANCE_LOCK_FILE = "lock.sqlite";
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
        renameSync(temporary, record);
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
            db.exec("PRAGMA journal_mode=OFF;"); // nothing is written
            db.exec("BEGIN EXCLUSIVE;");
            held = db;
            writeHolder(directory, app);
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
