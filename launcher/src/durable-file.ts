import { randomUUID } from "node:crypto";
import { closeSync, existsSync, fstatSync, fsyncSync, lstatSync, openSync, readSync, readdirSync, renameSync, rmSync, writeSync } from "node:fs";
import { open, rename, rm } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

/**
 * v0.8.13.8.4: writes that survive a power cut. Windows keeps what is written in memory for a while before it reaches the
 * disk; a power cut in that time can leave a file empty or filled with zeros even though it was renamed into place. These
 * write the data to the disk (fsync) before the file is closed, so a file renamed into place afterwards is whole: after a
 * power cut it is either the old one or the new one.
 */
type WriteOptions = BufferEncoding | { encoding?: BufferEncoding; mode?: number; flag?: string };
const optionsOf = (options?: WriteOptions) => typeof options === "string" ? { encoding: options } : options ?? {};
const bytesOf = (data: string | Uint8Array, encoding: BufferEncoding = "utf8") => typeof data === "string" ? Buffer.from(data, encoding) : data;

/** writeFileSync, with the data on the disk before it returns. */
export function writeFileDurableSync(file: string, data: string | Uint8Array, options?: WriteOptions): void {
    const { encoding, mode, flag } = optionsOf(options);
    const bytes = bytesOf(data, encoding);
    const fd = openSync(file, flag ?? "w", mode ?? 0o666);
    try {
        for (let offset = 0; offset < bytes.length;) offset += writeSync(fd, bytes, offset, bytes.length - offset);
        fsyncSync(fd);
    } finally { closeSync(fd); }
}

/** writeFile, with the data on the disk before it resolves. */
export async function writeFileDurable(file: string, data: string | Uint8Array, options?: WriteOptions): Promise<void> {
    const { encoding, mode, flag } = optionsOf(options);
    const handle = await open(file, flag ?? "w", mode ?? 0o666);
    try {
        await handle.writeFile(bytesOf(data, encoding));
        await handle.sync();
    } finally { await handle.close(); }
}

/**
 * T212: what was written beside a place (a temporary file, a folder) gets its name there. On Windows another program that holds
 * the file for a moment (an antivirus, a backup, a reader) makes the system refuse the rename with one of HELD_CODES; it is
 * tried again after each of HELD_WAITS_MS. Still held then, or any other error: the error, and what was in the place stays.
 */
const HELD_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);
const HELD_WAITS_MS = [10, 30, 60, 100, 200, 400];
/** How long to wait before the rename is tried again after this refusal (the `attempt`-th); the error itself when it is not to be tried again. */
function waitWhileHeld(error: unknown, attempt: number): number {
    const wait = HELD_CODES.has((error as NodeJS.ErrnoException).code ?? "") ? HELD_WAITS_MS[attempt] : undefined;
    if (wait === undefined) throw error;
    return wait;
}
export function placeWrittenSync(written: string, place: string): void {
    for (let attempt = 0; ; attempt++) {
        try { return renameSync(written, place); }
        catch (error) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, waitWhileHeld(error, attempt)); }
    }
}
export async function placeWritten(written: string, place: string): Promise<void> {
    for (let attempt = 0; ; attempt++) {
        try { return await rename(written, place); }
        catch (error) { await delay(waitWhileHeld(error, attempt)); }
    }
}

/** Replaces a file whole: a temporary file is written to the disk, then renamed over it. */
export function replaceFileDurableSync(file: string, data: string | Uint8Array, options?: WriteOptions): void {
    const temp = `${file}.${process.pid}.${Date.now().toString(36)}.tmp`;
    try {
        writeFileDurableSync(temp, data, options);
        placeWrittenSync(temp, file);
    } catch (error) {
        rmSync(temp, { force: true });
        throw error;
    }
}
/** replaceFileDurableSync without stopping the program while it writes (each call its own temporary file). */
export async function replaceFileDurable(file: string, data: string | Uint8Array, options?: WriteOptions): Promise<void> {
    const temp = `${file}.${randomUUID()}.tmp`;
    try {
        await writeFileDurable(temp, data, options);
        await placeWritten(temp, file);
    } catch (error) {
        await rm(temp, { force: true });
        throw error;
    }
}

/** Puts every file under a folder on the disk (a copied folder before it is renamed into place). */
export function syncTreeSync(directory: string): void {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const full = path.join(directory, entry.name);
        if (entry.isDirectory()) syncTreeSync(full);
        else if (entry.isFile()) {
            const fd = openSync(full, "r+");
            try { fsyncSync(fd); } finally { closeSync(fd); }
        }
    }
}

/**
 * Removes temporary files (*.tmp) a process left when it was ended in the middle of a write. Only ones older than
 * olderThanMs, so one being written now is never touched. node_modules and .deleted (archives) are not looked into.
 */
export function removeLeftoverTempFiles(directories: string[], olderThanMs = 10 * 60_000, nowMs = Date.now()): string[] {
    const removed: string[] = [];
    const visit = (directory: string, depth: number) => {
        let entries;
        try { entries = readdirSync(directory, { withFileTypes: true }); } catch { return; }
        for (const entry of entries) {
            const full = path.join(directory, entry.name);
            if (entry.isDirectory()) {
                if (depth < 8 && !["node_modules", ".deleted", ".git"].includes(entry.name)) visit(full, depth + 1);
            } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".tmp")) {
                try {
                    if (nowMs - lstatSync(full).mtimeMs < olderThanMs) continue;
                    rmSync(full, { force: true });
                    removed.push(full);
                } catch { /* in use or already gone */ }
            }
        }
    };
    for (const directory of directories) visit(directory, 0);
    return removed;
}

/**
 * Whether a line of a .jsonl file that cannot be read is what a power cut or a forced end leaves: zeros, or a record cut
 * off before its end. Such a line is skipped; any other unreadable line is still an error.
 */
export function isTornJsonlLine(line: string): boolean {
    const text = line.trim();
    return text.includes("\u0000") || !text.endsWith("}");
}

/**
 * v0.8.22.33: whether a .jsonl file ends in a line that was cut off (a record cut off by a forced end, zeros left by a
 * power cut): it holds something and does not end with a line break. The one place that says so; whoever adds a record to
 * such a file writes a line break first, so that the new record starts its own line.
 */
export function endsInCutOffLine(file: string): boolean {
    if (!existsSync(file)) return false;
    const fd = openSync(file, "r");
    try {
        const { size } = fstatSync(fd);
        const last = Buffer.alloc(1);
        return size > 0 && readSync(fd, last, 0, 1, size - 1) === 1 && last[0] !== 0x0a;
    } finally { closeSync(fd); }
}

/**
 * Appends text to a .jsonl file with the data on the disk before it resolves. When the file ends in a line that was cut
 * off (endsInCutOffLine), a line break is added first so the new record starts its own line. Returns whether that repair
 * was needed.
 */
export async function appendJsonlDurable(file: string, text: string): Promise<boolean> {
    const repaired = endsInCutOffLine(file);
    const handle = await open(file, "a+", 0o666);
    try {
        if (repaired) await handle.write("\n", null, "utf8");
        await handle.write(text, null, "utf8");
        await handle.sync();
    } finally { await handle.close(); }
    return repaired;
}
