/** Owner-local current attention. No model, research Worker or browser is involved.
 * The single row is in the existing per-character SQLite DB, separate from Claims.
 * A whole-DB Fork therefore copies it with the same point-in-time boundary.
 */
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { semanticKnowledgeDbPath } from "./semantic-knowledge-db.ts";
import { storedColumn } from "./stored-column.ts";
import { resolveCognitionProfile, resolveResearchThreshold, type CognitionSource } from "./cognition.ts";
import { persistenceFromTrace, validTrace, type ActiveContextActivationStoreLike, type ActiveContextActivationTrace } from "./active-context-state.ts";
import { interestProfileContext, interestProfileHash, validStoredResearchInterest, withResearchInterestContext } from "./research-interest-state.ts";
import { researchProfileKey, researchTopicText } from "./research-active-context.ts";
import type { ActiveContextResult } from "./long-term-memory-recall.ts";
import { topicName } from "./perception.ts";
import { StoredDataError } from "./stored-file.ts";
import { MAX_STORED_QUERY_VECTORS, validStoredQueryVector, type StoredQueryVector } from "./query-embedding-cache.ts";

export type PersistentAttentionCharacter = {
    id: string; config: CognitionSource & { lineage?: { forkedFrom: string } | null };
    semanticInterpretationContext?: string; interestProfileContext?: string;
};
export type StoredActiveContext = {
    version: 1; characterId: string; profileKey: string; identityKey: string;
    revision: number; savedAt: string; chatId: string; result: ActiveContextResult;
    /**
     * v0.8.15.139: the query vectors of its topics (research references), kept so a start does not ask the
     * Embedding model for them again. Only the vectors of the topics it holds are kept. Absent in a record saved before.
     */
    queryVectors?: StoredQueryVector[];
};
const TABLE = "active_context_latest";
/**
 * T47: the topic names the Character gave its interests, in the same database: one row each time an interest is given a name
 * it did not have (the first one, or another one). A row is never changed or deleted, so a name stays after its interest has
 * left the Active Context, and the interest is under that name again when it comes back. An interest's topic is the name of
 * its last row; the interests whose topics have the same key (perception.ts topicKey) are one topic.
 */
const TOPIC_TABLE = "interest_topic_names";
const TOPIC_TABLE_SQL = `CREATE TABLE IF NOT EXISTS interest_topic_names (
    seq INTEGER PRIMARY KEY, item_key TEXT NOT NULL, topic TEXT NOT NULL, named_at TEXT NOT NULL);`;
/** T47: a name the Character gave one of its interests, and when. */
export type TopicNaming = { itemKey: string; topic: string; namedAt: string };

/** Recalculate visible scores from original clocks, never from a prior rounded score. */
export function projectPersistedAttention(result: ActiveContextResult, config: CognitionSource, now = new Date()): ActiveContextResult {
    const projected = structuredClone(result);
    const threshold = resolveResearchThreshold(config);
    const byKey = new Map((projected.researchSnapshot?.items ?? []).map(item => [item.key,
        persistenceFromTrace(item.trace, item.layer, now.getTime(), item.recentAlreadyConsolidated, threshold)]));
    projected.selections = projected.selections.map(selection => {
        const score = byKey.get(selection.key);
        return score === undefined ? selection : { ...selection, activation: score, persistence: score, reactivated: false };
    }).sort((a, b) => b.activation - a.activation || a.key.localeCompare(b.key));
    projected.content = withResearchInterestContext(projected.interestBaseContent ?? projected.content, projected.researchSnapshot?.items ?? []);
    return projected;
}

/** Binding a floor is not activation. A weak/research-satisfied topic is not raised. */
export function preparePersistedAttention(characterId: string, result: ActiveContextResult, config: CognitionSource, now = new Date()): ActiveContextResult {
    const prepared = structuredClone(result);
    const threshold = resolveResearchThreshold(config);
    if (!prepared.researchSnapshot) {
        if (prepared.selections.length) throw new Error("Active Context snapshot missing for nonempty selection.");
        prepared.researchSnapshot = { characterId, evaluatedAt: now.toISOString(), items: [] };
    }
    if (prepared.researchSnapshot.characterId !== characterId) throw new Error("Active Context owner mismatch.");
    delete prepared.researchSnapshot.causality; // live coordinator assigns its own new process session
    for (const item of prepared.researchSnapshot.items) {
        const current = persistenceFromTrace(item.trace, item.layer, now.getTime(), item.recentAlreadyConsolidated, threshold);
        if (current >= threshold) item.trace.retentionFloor = threshold;
        else if (Number.isFinite(item.trace.retentionFloor)) {
            // Raising the setting cannot resurrect previously weak attention.
            item.trace.retentionFloor = Math.min(item.trace.retentionFloor!, threshold, current);
        }
    }
    if (!validState({ version: 1, characterId, profileKey: researchProfileKey(config),
        identityKey: interestProfileHash(""), revision: 0, savedAt: now.toISOString(), chatId: "", result: prepared })) {
        throw new Error("Cannot adopt malformed Active Context.");
    }
    return projectPersistedAttention(prepared, config, now);
}

/** For the entry: an Active Context as it is kept (validState); the reason is thrown. */
function storedActiveContext(value: unknown): StoredActiveContext {
    if (!validState(value)) throw new Error("not an Active Context as it is kept");
    return value;
}

/** v0.8.22.87 (R24: validState, 54, by its parts): an Active Context as it is kept: what it is of, its result, its topics and selections. */
function validState(value: unknown): value is StoredActiveContext {
    const v = value as StoredActiveContext | undefined;
    if (!v || !validHeader(v) || !validResult(v)) return false;
    const keys = validItems(v.result.researchSnapshot!.items);
    if (!keys) return false;
    if (v.queryVectors !== undefined && (!Array.isArray(v.queryVectors) || v.queryVectors.length > MAX_STORED_QUERY_VECTORS
        || !v.queryVectors.every(validStoredQueryVector))) return false;
    return validSelections(v.result.selections, keys);
}

/** Whose Active Context it is, of which profile and chat, and when it was kept. */
function validHeader(v: StoredActiveContext): boolean {
    return v.version === 1 && typeof v.characterId === "string" && typeof v.profileKey === "string"
        && /^[a-f0-9]{64}$/u.test(v.identityKey ?? "") && typeof v.chatId === "string"
        && Number.isSafeInteger(v.revision) && v.revision >= 0 && Number.isFinite(Date.parse(v.savedAt));
}

/** Its result: the content, as many selections as topics (64 at most), and the counts. */
function validResult(v: StoredActiveContext): boolean {
    const r = v.result, s = r?.researchSnapshot;
    if (!r || (r.content !== null && typeof r.content !== "string") || !Array.isArray(r.selections)
        || r.selections.length > 64 || !s || s.characterId !== v.characterId || !Number.isFinite(Date.parse(s.evaluatedAt))
        || !Array.isArray(s.items) || s.items.length > 64 || s.items.length !== r.selections.length) return false;
    return (["activeChunks", "focusChunks", "episodicChunks", "recentChunks", "longChunks", "candidateCount"] as const).every((name) => Number.isFinite(r[name]) && r[name] >= 0);
}

/** Its topics, each once with its text (any length: v0.8.22.87, T70; until then 100,000 characters) and trace; their keys, or null. */
function validItems(items: NonNullable<StoredActiveContext["result"]["researchSnapshot"]>["items"]): Set<string> | null {
    const keys = new Set<string>();
    for (const item of items) {
        if (!item || typeof item.key !== "string" || !item.key || keys.has(item.key)
            || typeof item.text !== "string" || !item.text.trim() || !validItemTrace(item)) return null;
        keys.add(item.key);
    }
    return keys;
}

/** A topic's trace: its layer, the research interest it holds, and the floor it is kept at. */
function validItemTrace(item: NonNullable<StoredActiveContext["result"]["researchSnapshot"]>["items"][number]): boolean {
    const floor = item.trace?.retentionFloor;
    return validTrace(item.trace) && item.layer === item.trace.layer
        && (item.trace.research === undefined || validStoredResearchInterest(item.trace.research))
        && (floor === undefined || (Number.isFinite(floor) && floor >= 0 && floor <= 1));
}

/** The selections: each of a topic, once, with its activation (0-1). */
function validSelections(selections: StoredActiveContext["result"]["selections"], keys: ReadonlySet<string>): boolean {
    const seen = new Set<string>();
    for (const item of selections) {
        if (!item || !keys.has(item.key) || seen.has(item.key) || typeof item.text !== "string"
            || !Number.isFinite(item.activation) || item.activation < 0 || item.activation > 1
            || (item.topic !== undefined && topicName(item.topic) !== item.topic)) return false; // T47: a topic is a name as the Character gave it
        seen.add(item.key);
    }
    return true;
}

/** T47: a row of the topic names as it is kept (the reason is thrown: an error of stored data that names the row). */
function keptTopicNaming(row: Record<string, unknown>, characterId: string): TopicNaming {
    const where = `${TOPIC_TABLE} row ${String(row.seq)} of ${characterId}`;
    if (!Number.isSafeInteger(row.seq)) throw new StoredDataError(where, "no row number");
    if (typeof row.item_key !== "string" || !row.item_key) throw new StoredDataError(where, "no interest key");
    if (typeof row.topic !== "string" || topicName(row.topic) !== row.topic) throw new StoredDataError(where, "not a topic name");
    if (typeof row.named_at !== "string" || !Number.isFinite(Date.parse(row.named_at))) throw new StoredDataError(where, "not a time");
    return { itemKey: row.item_key, topic: row.topic, namedAt: row.named_at };
}

/** T47: the topic of each interest the Character named (the name of its last row), by its key. */
function topicsByKey(namings: readonly TopicNaming[]): Map<string, string> {
    return new Map(namings.map((naming) => [naming.itemKey, naming.topic]));
}

/** T47: the names of selections that are not their interests' topics yet (the rows to add: none for a name that did not change). */
function newNamings(selections: StoredActiveContext["result"]["selections"], topics: ReadonlyMap<string, string>, namedAt: string): TopicNaming[] {
    return selections.flatMap((item) => item.topic && topics.get(item.key) !== item.topic ? [{ itemKey: item.key, topic: item.topic, namedAt }] : []);
}

/** The vectors of the topics `result` holds (the latest ones first out when there are too many). */
function vectorsOfTopics(vectors: readonly StoredQueryVector[] | undefined, result: ActiveContextResult): StoredQueryVector[] {
    const texts = new Set((result.researchSnapshot?.items ?? []).map((item) => researchTopicText(item.text)));
    return (vectors ?? []).filter((item) => texts.has(item.text)).slice(-MAX_STORED_QUERY_VECTORS);
}

/**
 * The Active Context kept in the Character's database, as it is stored: none when there is no table or no row. v0.8.22.36
 * (R10): the column through the one entry (stored-column.ts); a payload that is not JSON, not a state as it is kept, or larger
 * than one is kept is an error of stored data that says the table and the column; nothing is written over it.
 */
function storedStateIn(db: DatabaseSync, characterId: string): StoredActiveContext | null {
    if (!tableIn(db, TABLE)) return null;
    const row = db.prepare(`SELECT payload FROM ${TABLE} WHERE singleton=1`).get() as { payload?: unknown } | undefined;
    return storedColumn(row?.payload, `${TABLE}.payload of ${characterId}`, storedActiveContext);
}

/** T47: the topic names kept in the Character's database, in the order they were given (none when there is no table); a row of another shape is an error. */
function storedNamingsIn(db: DatabaseSync, characterId: string): TopicNaming[] {
    if (!tableIn(db, TOPIC_TABLE)) return [];
    const rows = db.prepare(`SELECT seq,item_key,topic,named_at FROM ${TOPIC_TABLE} ORDER BY seq`).all() as Array<Record<string, unknown>>;
    return rows.map((row) => keptTopicNaming(row, characterId));
}

/** Whether the database has the table. */
function tableIn(db: DatabaseSync, table: string): boolean {
    return Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table));
}

/** T47: the names added, one row each, in the order they were given. */
function addNamings(db: DatabaseSync, namings: readonly TopicNaming[]): void {
    const add = db.prepare(`INSERT INTO ${TOPIC_TABLE}(item_key,topic,named_at) VALUES(?,?,?)`);
    for (const naming of namings) add.run(naming.itemKey, naming.topic, naming.namedAt);
}

export class SqliteActiveContextStore implements ActiveContextActivationStoreLike {
    private readonly rootDir?: string;
    private readonly cache = new Map<string, StoredActiveContext>();
    private readonly dirty = new Set<string>();
    /** T47: the topic of each interest the Character named, by its key (its database's rows, read once, and the names since). */
    private readonly topics = new Map<string, Map<string, string>>();
    /** T47: the names not written yet (written with the next write of the Active Context, in the same transaction). */
    private readonly pendingNamings = new Map<string, TopicNaming[]>();
    constructor(rootDir?: string) { this.rootDir = rootDir; }

    /** RAM read only. This path is shared with the normal attention builder. */
    async loadCharacter(characterId: string): Promise<Map<string, ActiveContextActivationTrace>> {
        const items = this.cache.get(characterId)?.result.researchSnapshot?.items ?? [];
        return new Map(items.map(item => [item.key, structuredClone(item.trace)]));
    }
    /** Speculative builders cannot commit numeric-only intermediate states. */
    async updateCharacter(): Promise<void> { /* commit happens in the coordinator's accepted-snapshot path */ }

    loadSnapshot(character: PersistentAttentionCharacter, now = new Date()): StoredActiveContext | null {
        if (character.config.sex === "ai" || resolveCognitionProfile(character.config).activeChunks === 0) return null;
        // Repeated card reload never replaces the current in-memory state with older disk state.
        const cached = this.cache.get(character.id);
        if (cached) return structuredClone(cached);
        const { state, namings } = this.readStored(character.id, (db) => ({ state: storedStateIn(db, character.id), namings: storedNamingsIn(db, character.id) }),
            { state: null, namings: [] });
        if (!this.topics.has(character.id)) this.topics.set(character.id, topicsByKey(namings));
        if (!state) return null;
        // 0.9.9.1.3 (T220, R11): reading at the start writes nothing
        return this.adopt(state, character, now);
    }

    /** What `read` reads from the Character's database (opened to be read only); `none` when there is no database. */
    private readStored<T>(characterId: string, read: (db: DatabaseSync) => T, none: T): T {
        const filename = semanticKnowledgeDbPath(characterId, this.rootDir);
        if (!existsSync(filename)) return none;
        const db = new DatabaseSync(filename, { readOnly: true });
        try {
            db.exec("PRAGMA query_only=ON; PRAGMA busy_timeout=50;");
            return read(db);
        } finally { db.close(); }
    }

    /** T47: the topic of each interest the Character named, by its key (its database is read the first time). */
    private keptTopics(characterId: string): Map<string, string> {
        let topics = this.topics.get(characterId);
        if (!topics) {
            topics = topicsByKey(this.readStored(characterId, (db) => storedNamingsIn(db, characterId), []));
            this.topics.set(characterId, topics);
        }
        return topics;
    }

    /** T47: the names of `selections` that are not their interests' topics yet become their topics (written with the next write). */
    private noteNamings(characterId: string, selections: StoredActiveContext["result"]["selections"], namedAt: string): void {
        const topics = this.keptTopics(characterId);
        const added = newNamings(selections, topics, namedAt);
        if (!added.length) return;
        for (const naming of added) topics.set(naming.itemKey, naming.topic);
        const pending = this.pendingNamings.get(characterId);
        if (pending) pending.push(...added);
        else this.pendingNamings.set(characterId, added);
    }

    /**
     * T47: the topic each interest the Character named is under now, by its key, also of the interests that are not in its
     * Active Context now (its database is read once: when its Active Context is loaded, first saved, or here).
     */
    knownTopics(characterId: string): Map<string, string> {
        return new Map(this.keptTopics(characterId));
    }

    /** A kept Active Context taken up by the Character it is of (or by the one forked from it); none when its profile or identity is no longer the Character's. */
    private adopt(parsed: StoredActiveContext, character: PersistentAttentionCharacter, now: Date): StoredActiveContext | null {
        const inherited = parsed.characterId !== character.id;
        if (inherited && character.config.lineage?.forkedFrom !== parsed.characterId) throw new Error("Persisted Active Context owner mismatch.");
        if (parsed.profileKey !== researchProfileKey(character.config)) return null;
        if (!inherited && parsed.identityKey !== interestProfileHash(interestProfileContext(character))) return null;
        const adopted = structuredClone(parsed);
        adopted.characterId = character.id;
        adopted.identityKey = interestProfileHash(interestProfileContext(character));
        adopted.result.researchSnapshot!.characterId = character.id;
        adopted.result = preparePersistedAttention(character.id, adopted.result, character.config, now);
        // Restore does NOT refresh savedAt/lastActivatedAt or write merely because of a read.
        this.cache.set(character.id, adopted);
        // A forked row is adopted by the child once; subsequent forks must see the
        // immediate owner's ID rather than an ancestral ID. No activation clock changes.
        const reboundFloor = parsed.result.researchSnapshot!.items.some((item, index) =>
            item.trace.retentionFloor !== adopted.result.researchSnapshot!.items[index]?.trace.retentionFloor);
        // A changed configured floor is an accepted state update, not a read-time
        // activation. Persist it so later settings/restarts cannot revive an old floor.
        if (inherited || reboundFloor) { this.dirty.add(character.id); this.write(character.id); }
        return structuredClone(adopted);
    }

    saveSnapshot(character: PersistentAttentionCharacter, result: ActiveContextResult, chatId: string, now = new Date()): ActiveContextResult {
        const prepared = preparePersistedAttention(character.id, result, character.config, now);
        const prior = this.cache.get(character.id);
        const kept = vectorsOfTopics(prior?.queryVectors, prepared);
        const record: StoredActiveContext = { version: 1, characterId: character.id,
            profileKey: researchProfileKey(character.config), identityKey: interestProfileHash(interestProfileContext(character)),
            revision: (prior?.revision ?? 0) + 1, savedAt: now.toISOString(), chatId, result: prepared,
            ...(kept.length ? { queryVectors: kept } : {}) };
        if (!validState(record)) throw new Error("Cannot save malformed Active Context.");
        this.noteNamings(character.id, prepared.selections, record.savedAt);
        // Keep the accepted state even if disk is temporarily unavailable; retry on the next update/shutdown.
        this.cache.set(character.id, record); this.dirty.add(character.id);
        this.write(character.id);
        return prepared;
    }

    /** v0.8.15.139: the query vectors kept with the Character's Active Context (RAM read only). */
    queryVectors(characterId: string): StoredQueryVector[] {
        return structuredClone(this.cache.get(characterId)?.queryVectors ?? []);
    }
    /**
     * v0.8.15.139: keeps the query vectors just used for its topics (with the ones it had for other models), only for the
     * topics it holds; written only when they changed. Not an attention update: the revision and time stay.
     */
    keepQueryVectors(characterId: string, vectors: readonly StoredQueryVector[]): void {
        const record = this.cache.get(characterId);
        if (!record) return;
        const key = (item: StoredQueryVector) => JSON.stringify([item.text.trim(), item.provider, item.model, item.requestedDimensions]);
        const merged = new Map((record.queryVectors ?? []).map((item) => [key(item), item]));
        for (const item of vectors) if (validStoredQueryVector(item)) merged.set(key(item), structuredClone(item));
        const kept = vectorsOfTopics([...merged.values()], record.result);
        if (JSON.stringify(kept) === JSON.stringify(record.queryVectors ?? [])) return;
        const next: StoredActiveContext = { ...record, ...(kept.length ? { queryVectors: kept } : {}) };
        if (!kept.length) delete next.queryVectors;
        if (!validState(next)) throw new Error("Cannot keep malformed query vectors.");
        this.cache.set(characterId, next); this.dirty.add(characterId);
        this.write(characterId);
    }

    /** The Active Context (when it changed) and the topic names not written yet (T47), in one transaction. */
    private write(characterId: string): void {
        const record = this.dirty.has(characterId) ? this.cache.get(characterId) : undefined;
        const namings = this.pendingNamings.get(characterId);
        if (!record && !namings) return;
        const filename = semanticKnowledgeDbPath(characterId, this.rootDir);
        // Foundation/Fork must be initialized first. Never accidentally create a partial knowledge DB.
        if (!existsSync(filename)) throw new Error("Active Context character DB is not initialized.");
        const db = new DatabaseSync(filename);
        try {
            db.exec(`PRAGMA busy_timeout=50; CREATE TABLE IF NOT EXISTS ${TABLE} (
                singleton INTEGER PRIMARY KEY CHECK(singleton=1), payload TEXT NOT NULL); ${TOPIC_TABLE_SQL}`);
            db.exec("BEGIN IMMEDIATE");
            try {
                if (record) db.prepare(`INSERT INTO ${TABLE}(singleton,payload) VALUES(1,?) ON CONFLICT(singleton) DO UPDATE SET payload=excluded.payload`).run(JSON.stringify(record));
                if (namings) addNamings(db, namings);
                db.exec("COMMIT");
            } catch (error) { db.exec("ROLLBACK"); throw error; }
            this.dirty.delete(characterId); this.pendingNamings.delete(characterId);
        } finally { db.close(); }
    }
    /** No retained handle, and no long network task can hold an attention transaction. */
    flush(): void { for (const id of new Set([...this.dirty, ...this.pendingNamings.keys()])) this.write(id); }
    forget(characterId: string): void { this.cache.delete(characterId); this.dirty.delete(characterId); }
}
