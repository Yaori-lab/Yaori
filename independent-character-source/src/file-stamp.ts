/**
 * T187 (the review of 0.8.23.61, R13): the one way a Character tells that a file it read is as it was: its stamp (the size and
 * time of the file). The documents of RAG and their vectors, the months of the calls kept for AI Model Activity, and the records
 * and vectors of the pictures it remembers are read once and read again only when their stamp changes.
 */
import { statSync } from "node:fs";

/** The stamp of a file as it is now: its size and time; null when there is no such file (another failure is thrown). */
export function fileStamp(file: string): string | null {
    const stat = statSync(file, { throwIfNoEntry: false });
    return stat ? `${stat.size}|${stat.mtimeMs}` : null;
}

/** What was read from files, each kept with the stamp its file had: read again only when the stamp changed. */
export class ReadWhileSame<T> {
    private readonly kept = new Map<string, { stamp: string; value: T }>();
    /**
     * The reading of `file`: the one kept while its stamp is the same, else `read()` (kept unless it throws). Null when there is
     * no file (and nothing of it is kept).
     */
    get(file: string, read: () => T): T | null {
        const stamp = fileStamp(file);
        if (stamp === null) { this.kept.delete(file); return null; }
        const kept = this.kept.get(file);
        if (kept?.stamp === stamp) return kept.value;
        this.kept.delete(file);
        const value = read();
        this.kept.set(file, { stamp, value });
        return value;
    }
    /** How many files' readings are kept. */
    get size(): number {
        return this.kept.size;
    }
    /** The reading of one file let go. */
    forget(file: string): void {
        this.kept.delete(file);
    }
    /** Every reading let go. */
    clear(): void {
        this.kept.clear();
    }
    /** The readings of the files `keep` does not want are let go. */
    keepOnly(keep: (file: string) => boolean): void {
        for (const file of this.kept.keys()) if (!keep(file)) this.kept.delete(file);
    }
}
