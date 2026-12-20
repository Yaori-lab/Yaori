/**
 * v0.8.15.131 (a search whose vectors have not changed gives the same result every time, so running it again is waste):
 * a vector search is not run again when nothing it depends on changed — the same query vector (kind, model, values), the
 * same store, the same limit, and the store's file unchanged since. What changes a result is a write to the store (new
 * memories or knowledge, vectors filled in, edits from Heaven's Door); every write changes the SQLite file or its WAL,
 * so their modification times and sizes (storeRevision) tell it, whoever wrote. Anything not known (no file) is not
 * kept. The one place for Long-term Memory and Research results.
 */
import { createHash } from "node:crypto";
import { statSync } from "node:fs";

export const SEARCH_RESULT_CACHE_SIZE = 64;

/** The store's file and its WAL, as they are now (null when the file cannot be looked at: nothing is kept then). */
export function storeRevision(dbPath: string): string | null {
    try {
        const main = statSync(dbPath, { bigint: true });
        let wal = "-";
        try { const stat = statSync(`${dbPath}-wal`, { bigint: true }); wal = `${stat.mtimeNs}:${stat.size}`; } catch { /* no WAL */ }
        return `${main.mtimeNs}:${main.size}|${wal}`;
    } catch { return null; }
}

/** A short key for a vector's values. */
export function vectorKey(vector: Float32Array): string {
    return createHash("sha1").update(Buffer.from(vector.buffer, vector.byteOffset, vector.byteLength)).digest("base64");
}

/** The last SEARCH_RESULT_CACHE_SIZE results, least recently used first out. A copy of the list is given back. */
export class SearchResultCache<T> {
    private readonly results = new Map<string, readonly T[]>();
    private readonly size: number;
    constructor(size = SEARCH_RESULT_CACHE_SIZE) { this.size = size; }

    /** The result for `key` (a null key, a store that cannot be looked at, is never kept), made by `search` if not kept. */
    async get(key: string | null, search: () => Promise<T[]>): Promise<T[]> {
        if (key === null) return await search();
        const kept = this.results.get(key);
        if (kept) { this.results.delete(key); this.results.set(key, kept); return [...kept]; }
        const found = await search();
        this.results.set(key, [...found]);
        while (this.results.size > this.size) this.results.delete(this.results.keys().next().value!);
        return found;
    }
}
