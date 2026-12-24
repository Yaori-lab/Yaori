import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { semanticKnowledgeDbPath } from "./semantic-knowledge-db.ts";
import { requiredColumn } from "./stored-column.ts";
import { lexicalOverlapScore, recallTrigrams } from "./long-term-memory-per-character-db.ts";
import type { EmbeddedMemoryCandidate, MemoryEmbeddingSlot } from "./long-term-memory-db.ts";
import type { CharacterId, ChatId } from "./types.ts";

export type RecentEpisodeSummary = {
    summary: string;
    sourceMessageIds: string[];
    importance: number;
};

export type RecentEpisodeBatch = {
    key: string;
    characterId: CharacterId;
    chatId: ChatId;
    chatTitle: string;
    chatKind: "individual" | "group";
    occurredAtStart: string;
    occurredAtEnd: string;
    sourceMessageIds: string[];
    episodes: RecentEpisodeSummary[];
    extractionModel: string | null;
    createdAt: string;
    /** T132: the persona whose separate memory these episodes are (absent: the card's own; persona.ts memoryOf resolves it when read). */
    personaId?: string;
};

/**
 * v0.8.15.139 (RecentEpisodic keeps its in-memory data in a file or DB and reads it back at start instead of calling the LLM): where the summaries are kept between starts. Before, they were in memory only, and after
 * every start the conversation of the last 36 hours was summarized again by the Character's auxiliary model.
 * v0.8.22.73 (Q14-A, T33): the one place of the episodic memory; an episode is made once and kept for good (it was removed
 * 36 hours after it began). What is read for the conversation is still the window.
 */
export interface RecentEpisodePersistence {
    /**
     * v0.8.15.140: only the ones in the window are read. v0.8.22.92 (T66, Q35-A: a batch is as long as its episodes need, no longer
     * at most 8 messages 90 minutes apart): those ending at or after `cutoffIso` (until 0.8.22.91, those begun at or after it, the
     * window less one batch's longest span).
     */
    load(characterId: CharacterId, cutoffIso: string): RecentEpisodeBatch[];
    save(batch: RecentEpisodeBatch): void;
    forgetChat(characterId: CharacterId, chatId: ChatId): void;
}

const TABLE = "episodes"; // v0.8.22.73: recent_episodes before (a table of that name is not read)
/**
 * v0.8.22.98 (T57, Q34-A: an episode older than the window is found by its topic, as a long-term memory is): the word index of
 * every episode (trigram, as the long-term memories': one row for each episode of a batch), and the Embedding models' vectors of
 * each episode (made at night). Both are made again from the episodes when they are not there (a copy made from them).
 */
const WORDS = "episodes_fts";
const VECTORS = "episode_embeddings";
/** One episode as the long-term memory's search sees one memory: its id is the batch's key and its place in the batch. */
export type EpisodeHit = Omit<EmbeddedMemoryCandidate, "embeddingModel" | "embeddingDimensions" | "embedding">;
/** v0.8.22.98 (T57): the id of an episode of a batch (`<key>#<index>`), and the batch's key of such an id. */
export const episodeId = (key: string, index: number): string => `${key}#${index}`;
export const batchKeyOf = (id: string): string => id.slice(0, id.lastIndexOf("#"));
function episodeHit(batch: RecentEpisodeBatch, index: number): EpisodeHit {
    const episode = batch.episodes[index]!;
    return {
        id: episodeId(batch.key, index), characterId: batch.characterId, memoryText: episode.summary, occurredAt: batch.occurredAtEnd,
        sourceChatId: batch.chatId, sourceMessageStartId: episode.sourceMessageIds[0] ?? null, sourceMessageEndId: episode.sourceMessageIds.at(-1) ?? null,
        importance: episode.importance, confidence: null, hasUnresolvedConflict: false,
    };
}
const strings = (list: unknown): boolean => Array.isArray(list) && list.every((item) => typeof item === "string");
/** The chat a kept batch is of, as save writes it. */
function validBatchChat(b: RecentEpisodeBatch, characterId: CharacterId): boolean {
    return typeof b.key === "string" && b.key.length > 0 && b.characterId === characterId
        && typeof b.chatId === "string" && typeof b.chatTitle === "string" && (b.chatKind === "individual" || b.chatKind === "group");
}
/** The episodes of a kept batch, and the messages they are of. */
function validBatchEpisodes(b: RecentEpisodeBatch): boolean {
    return strings(b.sourceMessageIds) && Array.isArray(b.episodes) && b.episodes.every((episode) => Boolean(episode)
        && typeof episode.summary === "string" && strings(episode.sourceMessageIds) && Number.isFinite(episode.importance));
}
/** When a kept batch happened and was made, by which model, and (T132) the persona whose separate memory it is (absent: the card's). */
function validBatchMaking(b: RecentEpisodeBatch): boolean {
    return Number.isFinite(Date.parse(b.occurredAtStart)) && Number.isFinite(Date.parse(b.occurredAtEnd))
        && (b.extractionModel === null || typeof b.extractionModel === "string") && Number.isFinite(Date.parse(b.createdAt))
        && (b.personaId === undefined || (typeof b.personaId === "string" && b.personaId.length > 0));
}
function validBatch(value: unknown, characterId: CharacterId): value is RecentEpisodeBatch {
    const b = value as RecentEpisodeBatch | undefined;
    return Boolean(b) && validBatchChat(b!, characterId) && validBatchEpisodes(b!) && validBatchMaking(b!);
}

/**
 * v0.8.15.139: the summaries are rows of the Character's own database (data/memory/<ID>.sqlite, beside its long-term
 * memory and Active Context), one per batch. The table is made when first written (like Active Context's). Nothing is
 * created when the database does not exist yet (the summaries then stay in memory, as before). v0.8.22.73: no row is removed
 * by age (only the rows of a chat whose record was edited: forgetChat).
 */
export class SqliteRecentEpisodes implements RecentEpisodePersistence {
    private readonly rootDir?: string;
    constructor(rootDir?: string) { this.rootDir = rootDir; }

    private open<T>(characterId: CharacterId, readOnly: boolean, work: (db: DatabaseSync) => T): T | null {
        const filename = semanticKnowledgeDbPath(characterId, this.rootDir);
        if (!existsSync(filename)) return null;
        const db = new DatabaseSync(filename, readOnly ? { readOnly: true } : {});
        try {
            db.exec("PRAGMA busy_timeout=1000;");
            // v0.8.22.92 (T66): the rows are found by their end (occurred_at_end, indexed)
            if (!readOnly) db.exec(`CREATE TABLE IF NOT EXISTS ${TABLE} (key TEXT PRIMARY KEY, chat_id TEXT NOT NULL,
                occurred_at_start TEXT NOT NULL, occurred_at_end TEXT NOT NULL, payload TEXT NOT NULL);
                CREATE INDEX IF NOT EXISTS ${TABLE}_end ON ${TABLE}(occurred_at_end);
                CREATE VIRTUAL TABLE IF NOT EXISTS ${WORDS} USING fts5(key UNINDEXED, idx UNINDEXED, summary, tokenize='trigram');
                CREATE TABLE IF NOT EXISTS ${VECTORS} (key TEXT NOT NULL, idx INTEGER NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL,
                    requested_dimensions INTEGER NOT NULL, dimensions INTEGER NOT NULL, embedding BLOB NOT NULL,
                    PRIMARY KEY (key, idx, provider, model, requested_dimensions));`);
            else if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(TABLE)) return null;
            return work(db);
        } finally { db.close(); }
    }
    load(characterId: CharacterId, cutoffIso: string): RecentEpisodeBatch[] {
        // v0.8.15.140 (the memory review of v0.8.15.139): the rows out of the window are not read (they were read and dropped).
        const rows = this.open(characterId, true, (db) => db.prepare(`SELECT key, payload FROM ${TABLE} WHERE occurred_at_end >= ? ORDER BY occurred_at_start, key`).all(cutoffIso) as Array<{ key: string; payload: string }>) ?? [];
        // v0.8.22.34 (R10): a row as it is written (save); one that cannot be read, or is not a batch of this Character, is an
        // error naming it (it was left out without a word, and the Character went on without those recent episodes).
        return rows.map((row) => batchOfRow(row, characterId));
    }
    save(batch: RecentEpisodeBatch): void {
        this.open(batch.characterId, false, (db) => inTransaction(db, () => {
            const added = db.prepare(`INSERT INTO ${TABLE}(key,chat_id,occurred_at_start,occurred_at_end,payload) VALUES(?,?,?,?,?) ON CONFLICT(key) DO NOTHING`)
                .run(batch.key, batch.chatId, batch.occurredAtStart, batch.occurredAtEnd, JSON.stringify(batch));
            if (Number(added.changes) > 0) indexWords(db, batch); // v0.8.22.98 (T57)
        }));
    }
    forgetChat(characterId: CharacterId, chatId: ChatId): void {
        this.open(characterId, false, (db) => inTransaction(db, () => {
            // v0.8.22.98 (T57): its episodes' words and vectors with it
            for (const table of [WORDS, VECTORS]) db.prepare(`DELETE FROM ${table} WHERE key IN (SELECT key FROM ${TABLE} WHERE chat_id = ?)`).run(chatId);
            db.prepare(`DELETE FROM ${TABLE} WHERE chat_id = ?`).run(chatId);
        }));
    }
    /**
     * v0.8.22.98 (T57): the batches without their words in the index (kept before the index was there) put into it; how many. The
     * index is a copy of the episodes (R10: made again from them).
     */
    indexMissingWords(characterId: CharacterId): number {
        return this.open(characterId, false, (db) => inTransaction(db, () => {
            const rows = db.prepare(`SELECT key, payload FROM ${TABLE} WHERE key NOT IN (SELECT DISTINCT key FROM ${WORDS})`).all() as Array<{ key: string; payload: string }>;
            for (const row of rows) indexWords(db, batchOfRow(row, characterId));
            return rows.length;
        })) ?? 0;
    }
    /** v0.8.22.98 (T57): the episodes that hold words of `queryText` (as the long-term memories' word search: trigrams, the overlap score), the best first. */
    episodesWithWords(characterId: CharacterId, queryText: string, limit: number): Array<EpisodeHit & { similarity: number }> {
        const terms = recallTrigrams(queryText);
        if (!terms.length) return [];
        const match = terms.map((term) => `"${term.replaceAll('"', '""')}"`).join(" OR ");
        const found = this.open(characterId, false, (db) => db.prepare(`SELECT e.key, e.payload, w.idx FROM ${WORDS} w JOIN ${TABLE} e ON e.key = w.key
            WHERE ${WORDS} MATCH ? ORDER BY bm25(${WORDS}) LIMIT ?`).all(match, Math.max(1, limit) * 4) as Array<{ key: string; payload: string; idx: number }>) ?? [];
        const batches = new Map<string, RecentEpisodeBatch>();
        return found.flatMap((row) => {
            const batch = batches.get(row.key) ?? batchOfRow(row, characterId);
            batches.set(row.key, batch);
            const index = Number(row.idx);
            if (!batch.episodes[index]) return [];
            return [{ ...episodeHit(batch, index), similarity: lexicalOverlapScore(terms, batch.episodes[index]!.summary) }];
        }).filter((hit) => hit.similarity > 0).sort((a, b) => b.similarity - a.similarity).slice(0, limit);
    }
    /** v0.8.22.98 (T57): the episodes of a model that have no vector of it yet, at most `limit` (the batches' oldest first). */
    episodesNeedingVectors(characterId: CharacterId, slot: MemoryEmbeddingSlot, limit: number): EpisodeHit[] {
        const rows = this.open(characterId, false, (db) => db.prepare(`SELECT key, payload FROM ${TABLE} e
            WHERE (SELECT COUNT(*) FROM ${VECTORS} v WHERE v.key = e.key AND v.provider = ? AND v.model = ? AND v.requested_dimensions = ?) < json_array_length(e.payload, '$.episodes')
            ORDER BY occurred_at_end, key LIMIT ?`).all(slot.provider, slot.model, slot.requestedDimensions, Math.max(1, limit)) as Array<{ key: string; payload: string }>) ?? [];
        const have = this.vectorIndexes(characterId, slot, rows.map((row) => row.key));
        return rows.flatMap((row) => {
            const batch = batchOfRow(row, characterId);
            return batch.episodes.flatMap((_, index) => (have.has(episodeId(batch.key, index)) ? [] : [episodeHit(batch, index)]));
        }).slice(0, limit);
    }
    /** v0.8.22.98 (T57): how many episodes have no vector of the model yet. */
    episodesWithoutVectors(characterId: CharacterId, slot: MemoryEmbeddingSlot): number {
        return Number(this.open(characterId, false, (db) => (db.prepare(`SELECT COALESCE(SUM(json_array_length(e.payload, '$.episodes')
            - (SELECT COUNT(*) FROM ${VECTORS} v WHERE v.key = e.key AND v.provider = ? AND v.model = ? AND v.requested_dimensions = ?)), 0) AS n FROM ${TABLE} e`)
            .get(slot.provider, slot.model, slot.requestedDimensions) as { n: number }).n) ?? 0);
    }
    private vectorIndexes(characterId: CharacterId, slot: MemoryEmbeddingSlot, keys: readonly string[]): Set<string> {
        if (!keys.length) return new Set();
        const rows = this.open(characterId, true, (db) => db.prepare(`SELECT key, idx FROM ${VECTORS} WHERE provider = ? AND model = ? AND requested_dimensions = ?
            AND key IN (${keys.map(() => "?").join(",")})`).all(slot.provider, slot.model, slot.requestedDimensions, ...keys) as Array<{ key: string; idx: number }>) ?? [];
        return new Set(rows.map((row) => episodeId(row.key, Number(row.idx))));
    }
    /** v0.8.22.98 (T57): the vectors made of episodes (their ids as episodeId); how many were stored. */
    storeVectors(characterId: CharacterId, slot: MemoryEmbeddingSlot, vectors: ReadonlyArray<{ id: string; dimensions: number; embedding: Uint8Array }>): number {
        return this.open(characterId, false, (db) => inTransaction(db, () => {
            const put = db.prepare(`INSERT OR REPLACE INTO ${VECTORS}(key, idx, provider, model, requested_dimensions, dimensions, embedding) VALUES(?,?,?,?,?,?,?)`);
            for (const vector of vectors) put.run(batchKeyOf(vector.id), Number(vector.id.slice(vector.id.lastIndexOf("#") + 1)), slot.provider, slot.model, slot.requestedDimensions, vector.dimensions, vector.embedding);
            return vectors.length;
        })) ?? 0;
    }
    /** v0.8.22.98 (T57): every episode with a vector of the model, as the long-term memory's vector search reads memories. */
    episodesWithVectors(characterId: CharacterId, slot: MemoryEmbeddingSlot): EmbeddedMemoryCandidate[] {
        const rows = this.open(characterId, false, (db) => db.prepare(`SELECT e.key, e.payload, v.idx, v.dimensions, v.embedding FROM ${VECTORS} v JOIN ${TABLE} e ON e.key = v.key
            WHERE v.provider = ? AND v.model = ? AND v.requested_dimensions = ?`).all(slot.provider, slot.model, slot.requestedDimensions) as Array<{ key: string; payload: string; idx: number; dimensions: number; embedding: Uint8Array }>) ?? [];
        const batches = new Map<string, RecentEpisodeBatch>();
        return rows.flatMap((row) => {
            const batch = batches.get(row.key) ?? batchOfRow(row, characterId);
            batches.set(row.key, batch);
            const index = Number(row.idx);
            if (!batch.episodes[index]) return [];
            return [{ ...episodeHit(batch, index), embeddingModel: slot.model, embeddingDimensions: Number(row.dimensions), embedding: row.embedding }];
        });
    }
    /** v0.8.22.98 (T57): whether any episode of the Character has a vector (of any model). */
    hasVectors(characterId: CharacterId): boolean {
        return this.open(characterId, false, (db) => Boolean(db.prepare(`SELECT 1 FROM ${VECTORS} LIMIT 1`).get())) === true;
    }
    /** v0.8.22.98 (T57): the batches of these keys, in the order of the keys (a key not kept is left out). */
    batchesOf(characterId: CharacterId, keys: readonly string[]): RecentEpisodeBatch[] {
        if (!keys.length) return [];
        const rows = this.open(characterId, true, (db) => db.prepare(`SELECT key, payload FROM ${TABLE} WHERE key IN (${keys.map(() => "?").join(",")})`).all(...keys) as Array<{ key: string; payload: string }>) ?? [];
        const byKey = new Map(rows.map((row) => [row.key, batchOfRow(row, characterId)]));
        return keys.flatMap((key) => byKey.get(key) ?? []);
    }
    /** v0.8.22.98 (T57): the file the batches are in (the vector search tells from it whether anything changed). */
    storePath(characterId: CharacterId): string { return semanticKnowledgeDbPath(characterId, this.rootDir); }
}

/** A stored batch (R10: one that cannot be read, or is not this Character's, is an error naming it). */
function batchOfRow(row: { key: string; payload: string }, characterId: CharacterId): RecentEpisodeBatch {
    return requiredColumn(row.payload, `${TABLE}.payload of ${row.key}`, (value: unknown): RecentEpisodeBatch => {
        if (!validBatch(value, characterId)) throw new Error("not a batch of this Character's recent episodes");
        return value;
    });
}
/** v0.8.22.98 (T57): a batch's episodes as rows of the word index (any it had are replaced). */
function indexWords(db: DatabaseSync, batch: RecentEpisodeBatch): void {
    db.prepare(`DELETE FROM ${WORDS} WHERE key = ?`).run(batch.key);
    const put = db.prepare(`INSERT INTO ${WORDS}(key, idx, summary) VALUES(?,?,?)`);
    batch.episodes.forEach((episode, index) => put.run(batch.key, index, episode.summary));
}
function inTransaction<T>(db: DatabaseSync, work: () => T): T {
    db.exec("BEGIN IMMEDIATE");
    try { const value = work(); db.exec("COMMIT"); return value; }
    catch (error) { db.exec("ROLLBACK"); throw error; }
}

/** Derived from the conversation JSONL (the source of truth); v0.8.15.139: kept between starts by `persistence`. */
/**
 * v0.8.19.39: from when a Character's batches not yet taken into Long-term Memory are kept past the window (null: not kept past
 * it). recent-episodic-memory.ts unextractedFrom gives it; the window's own rule is unchanged.
 */
export type UnextractedFrom = (characterId: CharacterId, nowMs: number) => number | null;
/** v0.8.19.39: the furthest back a batch is kept for Long-term Memory (a late extraction; a bound, not a window). */
export const RECENT_UNEXTRACTED_MAX_MS = 7 * 24 * 3600_000;

export class RecentEpisodeMemoryStore {
    private readonly owners = new Map<CharacterId, Map<string, RecentEpisodeBatch>>();
    private readonly windowMs: number;
    private readonly persistence: RecentEpisodePersistence | null;
    private readonly loaded = new Set<CharacterId>();
    private readonly unextractedFrom: UnextractedFrom | null;
    constructor(windowMs: number, persistence: RecentEpisodePersistence | null = null, unextractedFrom: UnextractedFrom | null = null) {
        if (!Number.isFinite(windowMs) || windowMs <= 0) throw new Error("Invalid recent memory window.");
        this.windowMs = windowMs;
        this.persistence = persistence;
        this.unextractedFrom = unextractedFrom;
    }

    /** v0.8.19.39: the oldest end a kept batch may have: the window, or (Long-term Memory late) the bound (v0.8.22.92: by the end; it was the start). */
    private oldestEnd(characterId: CharacterId, nowMs: number): number {
        return this.unextractedFrom?.(characterId, nowMs) == null ? nowMs - this.windowMs : Math.min(nowMs - this.windowMs, nowMs - RECENT_UNEXTRACTED_MAX_MS);
    }

    /** The returned batch, episode and source-ID arrays never alias cached state. */
    snapshot(characterId: CharacterId, nowMs = Date.now()): RecentEpisodeBatch[] {
        this.load(characterId, nowMs);
        this.prune(nowMs);
        return [...(this.owners.get(characterId)?.values() ?? [])].map((batch) => structuredClone(batch));
    }

    /**
     * v0.8.15.139 (after Complete Memory is edited, only the saved summaries of the edited chat are removed): the summaries of a chat whose
     * record the USER edited are let go (they are made again from the edited record); the other chats' are kept.
     */
    forgetChat(characterId: CharacterId, chatId: ChatId): void {
        this.persistence?.forgetChat(characterId, chatId);
        const batches = this.owners.get(characterId);
        if (!batches) return;
        for (const [key, batch] of batches) if (batch.chatId === chatId) batches.delete(key);
    }

    /** The kept summaries of the Character, read once (v0.8.22.74: the ones ending before the window are left out). */
    private load(characterId: CharacterId, nowMs: number): void {
        if (!this.persistence || this.loaded.has(characterId)) return;
        // v0.8.22.34 (R10): kept summaries that cannot be read are the error of whoever asks for the recent memory, each time
        // until they can be read (they were taken for none with a warning, once, and the summaries were made again by the
        // Aux model at every start, the row that could not be read staying in the table).
        // v0.8.19.39; v0.8.22.92 (T66): those ending in the window (one across its edge is in it, however long it is)
        const kept = this.persistence.load(characterId, new Date(this.oldestEnd(characterId, nowMs)).toISOString());
        this.loaded.add(characterId);
        const batches = this.owners.get(characterId) ?? new Map<string, RecentEpisodeBatch>();
        for (const batch of kept) if (this.inWindow(batch, nowMs) && !batches.has(batch.key)) batches.set(batch.key, batch);
        if (batches.size) this.owners.set(characterId, batches);
    }

    /**
     * v0.8.22.78 (T56): the Character's episodes that end after `fromIso`, as kept (the night's Long-term Memory works from them,
     * as far back as its window goes; the cache holds only the recent window).
     */
    keptSince(characterId: CharacterId, fromIso: string, nowMs = Date.now()): RecentEpisodeBatch[] {
        if (this.persistence) return this.persistence.load(characterId, fromIso).filter((batch) => batch.occurredAtEnd > fromIso);
        return this.snapshot(characterId, nowMs).filter((batch) => batch.occurredAtEnd > fromIso);
    }

    /** v0.8.22.78 (T56): an episode made for the night's run: kept for good, and in the cache when it is in the recent window. */
    keepFormed(batch: RecentEpisodeBatch, nowMs = Date.now()): void {
        if (this.put(batch, nowMs)) return;
        if (this.inWindow(batch, nowMs)) return; // already there
        this.persistence?.save(structuredClone(batch));
    }

    /** A synchronous whole-batch commit cannot interleave another owner's update. */
    put(batch: RecentEpisodeBatch, nowMs = Date.now()): boolean {
        this.load(batch.characterId, nowMs);
        this.prune(nowMs);
        if (!this.inWindow(batch, nowMs)) return false;
        const batches = this.owners.get(batch.characterId) ?? new Map<string, RecentEpisodeBatch>();
        if (batches.has(batch.key)) return false;
        // Clone before publishing so a failed clone leaves the old cache intact.
        const copy = structuredClone(batch);
        batches.set(copy.key, copy);
        this.owners.set(copy.characterId, batches);
        try { this.persistence?.save(copy); } // v0.8.22.73: kept for good
        catch (error) { console.warn(`[RecentMemory] ${copy.characterId}: the summary could not be kept for the next start: ${String(error)}`); }
        return true;
    }

    private inWindow(batch: RecentEpisodeBatch, nowMs: number): boolean {
        const start = Date.parse(batch.occurredAtStart), end = Date.parse(batch.occurredAtEnd);
        // v0.8.22.74: the window is cut by a batch's end; one across the rolling cutoff stays in it (a little overlap). It
        // was evicted as a whole and its messages still in the window were summarized again: with the episodes kept for good
        // (v0.8.22.73), the same messages gathered in several episodes.
        if (!(Number.isFinite(nowMs) && Number.isFinite(start) && Number.isFinite(end) && start <= end)) return false;
        if (end >= nowMs - this.windowMs) return true;
        // v0.8.19.39: past the window, a batch whose end is not yet taken into Long-term Memory (the one across that point too: the
        // overlap) is kept, within the bound
        const from = this.unextractedFrom?.(batch.characterId, nowMs) ?? null;
        return from !== null && end >= from && start >= nowMs - RECENT_UNEXTRACTED_MAX_MS;
    }

    private prune(nowMs: number): void {
        for (const [owner, batches] of this.owners) {
            for (const [key, batch] of batches) if (!this.inWindow(batch, nowMs)) batches.delete(key);
            if (!batches.size) this.owners.delete(owner);
        }
    }
}
