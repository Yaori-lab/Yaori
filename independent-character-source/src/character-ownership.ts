import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export type CharacterOwnershipRole = "runtime" | "heavens-door";

export type CharacterOwnershipHandle = {
    directory: string;
    filePath: string;
    pid: number;
    ownershipId: string;
    role: CharacterOwnershipRole;
    /** v0.8.13.8.3: the operating-system lock on ownership/lock.sqlite, held until release or process end. */
    lock: DatabaseSync | null;
};

/**
 * v0.8.13.8.3: who holds a Character's folder is decided by an operating-system file lock on ownership/lock.sqlite
 * (SQLite's own lock), held for as long as the holder runs. The operating system keeps such a lock only in memory and
 * drops it the moment the process ends — normally, killed, crashed, the PC shut down or restarted, or the power cut — so
 * nothing left on disk can make the folder look held: no clock, no process number, nothing written while it is held.
 * ownership/<PID> only says who holds it (for the message when another start is refused); one left by a process that
 * ended without removing it is removed by the next holder.
 */
export const OWNERSHIP_LOCK_FILE = "lock.sqlite";
const STARTING_FILE = path.join("data", "starting.json");
/** How long a start waits for a brief check by another process (Heaven's Door looking whether it runs) to pass. */
const ACQUIRE_WAIT_MS = 1_000;

export class CharacterOwnershipConflictError extends Error {
    readonly entries: string[];
    constructor(entries: string[]) {
        super(`Character ownership is already held or contested: ${entries.join(", ") || "unknown entry"}`);
        this.name = "CharacterOwnershipConflictError";
        this.entries = [...entries];
    }
}

const PID_NAME = /^[1-9][0-9]*$/u;
const SQLITE_BUSY = 5;
const SQLITE_LOCKED = 6;
const SQLITE_CORRUPT = 11;
const SQLITE_NOTADB = 26;

function errcode(error: unknown): number { return Number((error as { errcode?: unknown }).errcode) & 0xff; }

/** Takes the folder's lock, or null while another process holds it. */
function tryOwnershipLock(directory: string, waitMs = 0): DatabaseSync | null {
    const file = path.join(directory, OWNERSHIP_LOCK_FILE);
    for (let attempt = 0; ; attempt += 1) {
        const db = new DatabaseSync(file);
        try {
            db.exec(`PRAGMA busy_timeout=${Math.max(0, Math.floor(waitMs))};`);
            db.exec("PRAGMA journal_mode=MEMORY;"); // nothing is written, so no journal file is needed (OFF is refused by the newer Node.js)
            db.exec("BEGIN EXCLUSIVE;");
            return db;
        } catch (error) {
            try { db.close(); } catch { /* closing a connection that holds nothing */ }
            const code = errcode(error);
            if ([SQLITE_BUSY, SQLITE_LOCKED].includes(code)) return null;
            // v0.8.13.8.4: only a lock file SQLite reports as damaged is made again (once). Nothing is ever written to it,
            // and no one holds a damaged file (that would have answered busy). Any other failure (no access, a disk error)
            // is reported as it is.
            if (attempt > 0 || ![SQLITE_CORRUPT, SQLITE_NOTADB].includes(code)) throw error;
            for (const suffix of ["", "-journal"]) rmSync(`${file}${suffix}`, { force: true });
        }
    }
}

function releaseOwnershipLock(db: DatabaseSync | null): void {
    if (!db) return;
    try { db.exec("ROLLBACK;"); } catch { /* nothing was written */ }
    try { db.close(); } catch { /* the process is ending anyway */ }
}

function sameOwnership(filePath: string, ownershipId: string): boolean {
    try {
        const raw = JSON.parse(readFileSync(filePath, "utf8")) as { ownershipId?: unknown };
        return raw.ownershipId === ownershipId;
    } catch {
        return false;
    }
}

function ownershipDirectory(characterRoot: string): string {
    const directory = path.join(path.resolve(characterRoot), "ownership");
    mkdirSync(directory, { recursive: true });
    const directoryStat = lstatSync(directory);
    if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink()) {
        throw new Error(`Character ownership path is not a real directory: ${directory}`);
    }
    return directory;
}

export function acquireCharacterOwnership(characterRoot: string, metadata: {
    role: CharacterOwnershipRole;
    instanceId?: string;
    characterId?: string;
}): CharacterOwnershipHandle {
    const directory = ownershipDirectory(characterRoot);
    const lock = tryOwnershipLock(directory, ACQUIRE_WAIT_MS);
    if (!lock) {
        const holders = readdirSync(directory).filter((entry) => PID_NAME.test(entry)).sort((a, b) => a.localeCompare(b, "en"));
        throw new CharacterOwnershipConflictError(holders.length ? holders.map((entry) => describeHolder(directory, entry)) : ["another process"]);
    }

    try {
        // T296: the folder is held, so its start is no longer on its way (the starter's data/starting.json; the Launcher's stop waits for the lock while it is there)
        rmSync(path.join(characterRoot, STARTING_FILE), { force: true });
        // The lock is ours, so every marker here was left by a holder that has ended.
        for (const entry of readdirSync(directory)) {
            if (PID_NAME.test(entry)) rmSync(path.join(directory, entry), { force: true });
        }
        const pid = process.pid;
        const filePath = path.join(directory, String(pid));
        const ownershipId = randomUUID();
        const now = Date.now();
        writeFileSync(filePath, JSON.stringify({
            schemaVersion: 1,
            pid,
            role: metadata.role,
            ownershipId,
            processStartedAt: new Date(now - Math.max(0, process.uptime() * 1000)).toISOString(),
            acquiredAt: new Date(now).toISOString(),
            ...(metadata.instanceId ? { instanceId: metadata.instanceId } : {}),
            ...(metadata.characterId ? { characterId: metadata.characterId } : {}),
        }, null, 2) + "\n", "utf8");
        return { directory, filePath, pid, ownershipId, role: metadata.role, lock };
    } catch (error) {
        releaseOwnershipLock(lock);
        throw error;
    }
}

/** "PID (role since time)" for the error message: who holds the folder. */
function describeHolder(directory: string, entry: string): string {
    try {
        const raw = JSON.parse(readFileSync(path.join(directory, entry), "utf8")) as { role?: unknown; acquiredAt?: unknown };
        return `${entry} (${typeof raw.role === "string" ? raw.role : "unknown"}${typeof raw.acquiredAt === "string" ? ` since ${raw.acquiredAt}` : ""})`;
    } catch { return entry; }
}

export function updateCharacterOwnershipMetadata(handle: CharacterOwnershipHandle, metadata: { instanceId?: string; characterId?: string }): void {
    if (!existsSync(handle.filePath) || !sameOwnership(handle.filePath, handle.ownershipId)) {
        throw new Error("Character ownership marker is no longer owned by this process instance.");
    }
    const raw = JSON.parse(readFileSync(handle.filePath, "utf8")) as Record<string, unknown>;
    writeFileSync(handle.filePath, JSON.stringify({
        ...raw,
        ...(metadata.instanceId ? { instanceId: metadata.instanceId } : {}),
        ...(metadata.characterId ? { characterId: metadata.characterId } : {}),
    }, null, 2) + "\n", "utf8");
}

export function releaseCharacterOwnership(handle: CharacterOwnershipHandle): void {
    if (existsSync(handle.filePath) && sameOwnership(handle.filePath, handle.ownershipId)) {
        try { unlinkSync(handle.filePath); } catch { /* the next holder removes it */ }
    }
    releaseOwnershipLock(handle.lock);
    handle.lock = null;
}
