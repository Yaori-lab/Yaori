/** Owner-local current attention. No model, research Worker or browser is involved.
 * The single row is in the existing per-character SQLite DB, separate from Claims.
 * A whole-DB Fork therefore copies it with the same point-in-time boundary.
 */
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { semanticKnowledgeDbPath } from "./semantic-knowledge-db.ts";
import { storedColumn, storedValueColumn } from "./stored-column.ts";
import { resolveCognitionProfile, resolveResearchThreshold, type CognitionSource } from "./cognition.ts";
import { persistenceFromTrace, validTrace, type ActiveContextActivationStoreLike, type ActiveContextActivationTrace } from "./active-context-state.ts";
import { interestProfileContext, interestProfileHash, validStoredResearchInterest, withResearchInterestContext } from "./research-interest-state.ts";
import { researchProfileKey, researchTopicText } from "./research-active-context.ts";
import type { ActiveContextResult } from "./long-term-memory-recall.ts";
import { hasTable, storedNamingsIn, TOPIC_TABLE, topicName, type TopicNaming } from "./interest-topic-names.ts";
import { MAX_STORED_QUERY_VECTORS, validStoredQueryVector, type StoredQueryVector } from "./query-embedding-cache.ts";
import { ACQUIRED_IDENTITY_CONTEXT_LIMIT, type IdentityView } from "./acquired-identity.ts";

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
    /** 0.9.56 (T47, the gestalt switch): the view (gestalt_views id) these interests are of; absent while it is not known. */
    view?: string;
    /**
     * 0.9.56 (T47): the contextual Acquired Identity the Character had in front in that view (the ids a reply it used last in that
     * view gave, in their order; acquired-identity.ts IdentityView). Put away and taken out with the set; absent when none (or no view).
     */
    identities?: string[];
    /**
     * 0.9.56 (T47, R26): the view is one the Character came into for the first time and its interests in it are not made yet (from
     * the turn until an Active Context made again is kept: madeInView). While it is, the long-term memories on the points of the view
     * are candidates each time its Active Context is made (also after one made was let go, or after a restart). Absent otherwise.
     */
    newView?: true;
};
const TABLE = "active_context_latest";
/**
 * 0.9.56 (T47, the gestalt switch): the sets of interests the Character put away, one for each view it left (the row of its
 * Active Context as it was, with `view` that view and `savedAt` the time it was put away), in the same database. A row is
 * written when the Character leaves that view (again: replaced) and deleted when it comes back to it (its set is its Active
 * Context again), with the Active Context, in the same transaction. Its name is written here once
 * (exported for the edit of the memories that clears it: long-term-memory-per-character-db.ts).
 */
export const VIEW_SETS = "interest_view_sets";
const VIEW_SETS_SQL = `CREATE TABLE IF NOT EXISTS ${VIEW_SETS} (view_id TEXT PRIMARY KEY, payload TEXT NOT NULL);`;
/**
 * T47: the topic names the Character gave its interests, in the same database: one row each time an interest is given a name
 * it did not have (the first one, or another one). A row is never changed or deleted, so a name stays after its interest has
 * left the Active Context, and the interest is under that name again when it comes back. An interest's topic is the name of
 * its last row; the interests whose topics have the same key (interest-topic-names.ts topicKey) are one topic. The rows are
 * read in interest-topic-names.ts (the same file in Heaven's Door).
 */
const TOPIC_TABLE_SQL = `CREATE TABLE IF NOT EXISTS interest_topic_names (
    seq INTEGER PRIMARY KEY, item_key TEXT NOT NULL, topic TEXT NOT NULL, named_at TEXT NOT NULL);`;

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
        && Number.isSafeInteger(v.revision) && v.revision >= 0 && Number.isFinite(Date.parse(v.savedAt))
        && validViewOf(v);
}

/** 0.9.56 (T47): the view the interests are of (absent while not known), the identities kept with it and whether it is new (only with a view). */
function validViewOf(v: StoredActiveContext): boolean {
    if (v.view === undefined) return v.identities === undefined && v.newView === undefined;
    return typeof v.view === "string" && v.view !== "" && (v.identities === undefined || validIdentityIds(v.identities))
        && (v.newView === undefined || v.newView === true);
}

/** 0.9.56 (T47): the contextual identities of a view as they are kept: 1 to 3 different ids (as many as a reply gives). */
function validIdentityIds(ids: unknown): boolean {
    return Array.isArray(ids) && ids.length > 0 && ids.length <= ACQUIRED_IDENTITY_CONTEXT_LIMIT
        && ids.every((id) => typeof id === "string" && id !== "") && new Set(ids).size === ids.length;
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
    if (!hasTable(db, TABLE)) return null;
    const row = db.prepare(`SELECT payload FROM ${TABLE} WHERE singleton=1`).get() as { payload?: unknown } | undefined;
    return storedColumn(row?.payload, `${TABLE}.payload of ${characterId}`, storedActiveContext);
}

/**
 * 0.9.56 (T47): the set of interests the Character put away on the side of `view`, as it is stored; none when there is no table or
 * no row. A payload that is not JSON, not an Active Context as it is kept, or the set of another view is an error of stored data
 * that says the table and the view (R10).
 */
function storedSetIn(db: DatabaseSync, characterId: string, view: string): StoredActiveContext | null {
    if (!hasTable(db, VIEW_SETS)) return null;
    const row = db.prepare(`SELECT payload FROM ${VIEW_SETS} WHERE view_id=?`).get(view) as { payload?: unknown } | undefined;
    return storedColumn(row?.payload, `${VIEW_SETS}.payload of ${characterId} (${view})`, (value) => {
        const set = storedActiveContext(value);
        if (set.view !== view) throw new Error("the set of another view");
        return set;
    });
}

/**
 * The 0.9.56 audit's A56-02: every set put away in the Character's database, by its view (each row read as storedSetIn reads it:
 * one that cannot be read is the error of stored data that says the table and the view).
 */
function storedSetsIn(db: DatabaseSync, characterId: string, file: string): Array<[string, StoredActiveContext]> {
    if (!hasTable(db, VIEW_SETS)) return [];
    const rows = db.prepare(`SELECT view_id FROM ${VIEW_SETS} ORDER BY view_id`).all() as Array<{ view_id?: unknown }>;
    return rows.map((row) => {
        const view = storedValueColumn<string>(row.view_id, "string", file, `${VIEW_SETS}.view_id of ${characterId}`);
        return [view, storedSetIn(db, characterId, view)!];
    });
}

/**
 * 0.9.56 (T47): what a record saved again keeps of the one before: its view, the identities it had in front in it, and whether the
 * view is new (its interests there not made yet: only madeInView ends it, not a save of the same interests again).
 */
function viewOfRecord(prior: StoredActiveContext | undefined): Pick<StoredActiveContext, "view" | "identities" | "newView"> {
    if (!prior?.view) return {};
    return { view: prior.view, ...(prior.identities ? { identities: prior.identities } : {}), ...(prior.newView ? { newView: true as const } : {}) };
}

/** 0.9.56 (T47): a set put away, with its clocks moved on by the time it was away (its activation is what it was when it was put away). */
function backFromAway(set: StoredActiveContext, now: Date): StoredActiveContext {
    const back = structuredClone(set);
    const away = Math.max(0, now.getTime() - Date.parse(set.savedAt));
    for (const item of back.result.researchSnapshot!.items) { // a kept state always has its snapshot (validResult)
        item.trace.lastActivatedAt = new Date(Date.parse(item.trace.lastActivatedAt) + away).toISOString();
    }
    return back;
}

/** The Active Context of a Character with no interests (its interests emptied, or, 0.9.56 T47, a view it comes into for the first time). */
export function noInterests(character: PersistentAttentionCharacter, now: Date): ActiveContextResult {
    return { content: null, activeChunks: resolveCognitionProfile(character.config).activeChunks, focusChunks: 0, episodicChunks: 0,
        recentChunks: 0, longChunks: 0, candidateCount: 0, recallSource: "none", selections: [],
        researchSnapshot: { characterId: character.id, evaluatedAt: now.toISOString(), items: [] } };
}

/** T47: the names added, one row each, in the order they were given. */
function addNamings(db: DatabaseSync, namings: readonly TopicNaming[]): void {
    const add = db.prepare(`INSERT INTO ${TOPIC_TABLE}(item_key,topic,named_at) VALUES(?,?,?)`);
    for (const naming of namings) add.run(naming.itemKey, naming.topic, naming.namedAt);
}

/** 0.9.56 (T47): the sets put away (a row each, replacing the one of the same view) and taken out (their rows deleted). */
function writeSets(db: DatabaseSync, sets: ReadonlyMap<string, StoredActiveContext | null>): void {
    const put = db.prepare(`INSERT INTO ${VIEW_SETS}(view_id,payload) VALUES(?,?) ON CONFLICT(view_id) DO UPDATE SET payload=excluded.payload`);
    const take = db.prepare(`DELETE FROM ${VIEW_SETS} WHERE view_id=?`);
    for (const [view, set] of sets) {
        if (set) put.run(view, JSON.stringify(set)); else take.run(view);
    }
}

/**
 * A kept Active Context (or a set put away) as the Character's own: whose it is (its ID, the identity it is of, its research
 * snapshot's owner); nothing else changes (its activation, clocks, items, identities and view stay).
 */
function ownedBy(parsed: StoredActiveContext, character: PersistentAttentionCharacter): StoredActiveContext {
    const owned = structuredClone(parsed);
    owned.characterId = character.id;
    owned.identityKey = interestProfileHash(interestProfileContext(character));
    owned.result.researchSnapshot!.characterId = character.id;
    return owned;
}

export class SqliteActiveContextStore implements ActiveContextActivationStoreLike {
    private readonly rootDir?: string;
    private readonly cache = new Map<string, StoredActiveContext>();
    private readonly dirty = new Set<string>();
    /** T47: the topic of each interest the Character named, by its key (its database's rows, read once, and the names since). */
    private readonly topics = new Map<string, Map<string, string>>();
    /** T47: the names not written yet (written with the next write of the Active Context, in the same transaction). */
    private readonly pendingNamings = new Map<string, TopicNaming[]>();
    /** 0.9.56 (T47): the sets put away (by view) and taken out (null) not written yet, by Character (written with the next write). */
    private readonly pendingSets = new Map<string, Map<string, StoredActiveContext | null>>();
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
        const forkedFrom = character.config.lineage?.forkedFrom;
        const { state, namings, inherited } = this.readStored(character.id, (db) => ({ state: storedStateIn(db, character.id), namings: storedNamingsIn(db, character.id),
            inherited: forkedFrom ? storedSetsIn(db, character.id, semanticKnowledgeDbPath(character.id, this.rootDir)).filter(([, set]) => set.characterId === forkedFrom) : [] }), { state: null, namings: [], inherited: [] });
        if (!this.topics.has(character.id)) this.topics.set(character.id, topicsByKey(namings));
        if (!state) return null;
        // 0.9.9.1.3 (T220, R11): reading at the start writes nothing
        return this.adopt(state, character, now, inherited);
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

    /**
     * A kept Active Context (or, 0.9.56, a set put away) as the Character it is of (or the one forked from it) takes it up; none
     * when its profile or identity is no longer the Character's.
     */
    private takenUp(parsed: StoredActiveContext, character: PersistentAttentionCharacter, now: Date): StoredActiveContext | null {
        const inherited = parsed.characterId !== character.id;
        if (inherited && character.config.lineage?.forkedFrom !== parsed.characterId) throw new Error("Persisted Active Context owner mismatch.");
        if (parsed.profileKey !== researchProfileKey(character.config)) return null;
        if (!inherited && parsed.identityKey !== interestProfileHash(interestProfileContext(character))) return null;
        const adopted = ownedBy(parsed, character);
        adopted.result = preparePersistedAttention(character.id, adopted.result, character.config, now);
        return adopted;
    }

    /**
     * A kept Active Context taken up by the Character it is of (or by the one forked from it); none when its profile or identity is no
     * longer the Character's. The 0.9.56 audit's A56-02: the sets put away that are still those of the one it was forked from
     * (`inherited`, read with it) become its own too, as they are (only whose they are), written with it: a fork of it finds them
     * its parent's, and turns back to a view its parent never came back to. They are taken up only after the row now is (an owner
     * mismatch of it stops the start before any of them waits to be written).
     */
    private adopt(parsed: StoredActiveContext, character: PersistentAttentionCharacter, now: Date, inherited: ReadonlyArray<[string, StoredActiveContext]>): StoredActiveContext | null {
        const adopted = this.takenUp(parsed, character, now);
        if (inherited.length) {
            const sets = this.pendingSets.get(character.id) ?? new Map<string, StoredActiveContext | null>();
            for (const [view, set] of inherited) if (!sets.has(view)) sets.set(view, ownedBy(set, character));
            this.pendingSets.set(character.id, sets);
        }
        if (!adopted) { if (inherited.length) this.write(character.id); return null; }
        const forked = parsed.characterId !== character.id;
        // Restore does NOT refresh savedAt/lastActivatedAt or write merely because of a read.
        this.cache.set(character.id, adopted);
        // A forked row is adopted by the child once; subsequent forks must see the
        // immediate owner's ID rather than an ancestral ID. No activation clock changes.
        const reboundFloor = parsed.result.researchSnapshot!.items.some((item, index) =>
            item.trace.retentionFloor !== adopted.result.researchSnapshot!.items[index]?.trace.retentionFloor);
        // A changed configured floor is an accepted state update, not a read-time
        // activation. Persist it so later settings/restarts cannot revive an old floor.
        if (forked || reboundFloor) this.dirty.add(character.id);
        if (forked || reboundFloor || inherited.length) this.write(character.id);
        return structuredClone(adopted);
    }

    saveSnapshot(character: PersistentAttentionCharacter, result: ActiveContextResult, chatId: string, now = new Date()): ActiveContextResult {
        const prepared = preparePersistedAttention(character.id, result, character.config, now);
        const prior = this.cache.get(character.id);
        const kept = vectorsOfTopics(prior?.queryVectors, prepared);
        const record: StoredActiveContext = { version: 1, characterId: character.id,
            profileKey: researchProfileKey(character.config), identityKey: interestProfileHash(interestProfileContext(character)),
            revision: (prior?.revision ?? 0) + 1, savedAt: now.toISOString(), chatId, result: prepared,
            ...(kept.length ? { queryVectors: kept } : {}), ...viewOfRecord(prior) };
        if (!validState(record)) throw new Error("Cannot save malformed Active Context.");
        this.noteNamings(character.id, prepared.selections, record.savedAt);
        // Keep the accepted state even if disk is temporarily unavailable; retry on the next update/shutdown.
        this.cache.set(character.id, record); this.dirty.add(character.id);
        this.write(character.id);
        return prepared;
    }

    /** 0.9.56 (T47): the view the Character's interests now are of (RAM read only); null while it is not known. */
    viewOf(characterId: string): string | null {
        return this.cache.get(characterId)?.view ?? null;
    }

    /**
     * 0.9.56 (T47): the view the Character's interests now are of, with the contextual identities it had in front in it (none yet in
     * a view it is in for the first time); null while the view is not known. RAM read only.
     */
    identityView(characterId: string): IdentityView | null {
        const current = this.cache.get(characterId);
        return current?.view ? { view: current.view, ids: [...(current.identities ?? [])] } : null;
    }

    /**
     * 0.9.56 (T47): the contextual identities a reply the Character used gave in `view` (by id, in their order) are those it had in
     * front in that view; they are put away and taken out with its set of interests (turnTo). Nothing when its interests are no longer
     * of that view (it turned while the reply was made) or they are the ones kept. Only the ids: the identities' records (confidence,
     * centrality, evidence) are not touched. Written with the next write of the Active Context (the one made again after the reply).
     */
    linkIdentities(characterId: string, view: string, ids: readonly string[]): void {
        const current = this.cache.get(characterId);
        if (!current || current.view !== view || (current.identities ?? []).join("\n") === ids.join("\n")) return;
        const record: StoredActiveContext = { ...current };
        if (ids.length) record.identities = [...ids]; else delete record.identities;
        if (!validState(record)) throw new Error("Cannot keep malformed identities of a view.");
        this.cache.set(characterId, record); this.dirty.add(characterId);
    }

    /**
     * 0.9.56 (T47, the gestalt switch): the Character's way of seeing is now `view`. When its interests now are of another view, they
     * are put away on the side of that view as they are, and the set it put away on the side of `view` (when it has one, as active as
     * it was when it was put away) is its Active Context; else (a view it is in for the first time) it has no interests yet (newView). When the
     * view of its interests is not known yet, they become of `view` (nothing is put away). Null when nothing is turned (no Active
     * Context, the same view, or only the view made known); else the Active Context now and whether it came back. Nothing is written
     * here: the turn is done in memory at once and written with the next write of the Active Context (the one made again for this
     * message, in the same transaction), and when that cannot be written it stays in memory for the write after (as saveSnapshot's).
     */
    turnTo(character: PersistentAttentionCharacter, view: string, now = new Date()): { result: ActiveContextResult; from: string; back: boolean } | null {
        const current = this.cache.get(character.id);
        if (!current || current.view === view) return null;
        if (!current.view) {
            this.cache.set(character.id, { ...current, view }); this.dirty.add(character.id);
            return null;
        }
        const kept = this.keptSet(character.id, view);
        const back = kept ? this.takenUp(backFromAway(kept, now), character, now) : null;
        const record: StoredActiveContext = back
            ? { ...back, view, revision: current.revision + 1, savedAt: now.toISOString() }
            : { version: 1, characterId: character.id, profileKey: current.profileKey, identityKey: current.identityKey,
                revision: current.revision + 1, savedAt: now.toISOString(), chatId: current.chatId, result: noInterests(character, now), view, newView: true };
        if (!validState(record)) throw new Error("Cannot turn to a malformed Active Context.");
        const sets = this.pendingSets.get(character.id) ?? new Map<string, StoredActiveContext | null>();
        sets.set(current.view, { ...structuredClone(current), savedAt: now.toISOString() });
        if (back) sets.set(view, null); // a set no longer the Character's (another profile) stays until it leaves that view again
        this.pendingSets.set(character.id, sets);
        this.cache.set(character.id, record); this.dirty.add(character.id);
        return { result: structuredClone(record.result), from: current.view, back: Boolean(back) };
    }

    /**
     * 0.9.56 (T47, R26): the view the Character is in for the first time while its interests in it are not made yet (newView: its
     * long-term memories on the view's points are candidates each time they are made); null otherwise. RAM read only.
     */
    newViewOf(characterId: string): string | null {
        const current = this.cache.get(characterId);
        return current?.newView && current.view ? current.view : null;
    }

    /**
     * 0.9.56 (T47, R26): an Active Context made again in the Character's view is kept: the view is no longer new (its memories are
     * no longer given as candidates). Written with that Active Context (saveSnapshot, the same write).
     */
    madeInView(characterId: string): void {
        const current = this.cache.get(characterId);
        if (!current?.newView) return;
        const record: StoredActiveContext = { ...current };
        delete record.newView;
        this.cache.set(characterId, record); this.dirty.add(characterId);
    }

    /** 0.9.56 (T47): the set the Character put away on the side of `view` (one not written yet first); none when it has none. */
    private keptSet(characterId: string, view: string): StoredActiveContext | null {
        const pending = this.pendingSets.get(characterId);
        if (pending?.has(view)) return pending.get(view) ?? null;
        return this.readStored(characterId, (db) => storedSetIn(db, characterId, view), null);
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

    /** The Active Context (when it changed), the topic names not written yet (T47) and the sets put away and taken out (0.9.56), in one transaction. */
    private write(characterId: string): void {
        const record = this.dirty.has(characterId) ? this.cache.get(characterId) : undefined;
        const namings = this.pendingNamings.get(characterId), sets = this.pendingSets.get(characterId);
        if (!record && !namings && !sets) return;
        const filename = semanticKnowledgeDbPath(characterId, this.rootDir);
        // Foundation/Fork must be initialized first. Never accidentally create a partial knowledge DB.
        if (!existsSync(filename)) throw new Error("Active Context character DB is not initialized.");
        const db = new DatabaseSync(filename);
        try {
            db.exec(`PRAGMA busy_timeout=50; CREATE TABLE IF NOT EXISTS ${TABLE} (
                singleton INTEGER PRIMARY KEY CHECK(singleton=1), payload TEXT NOT NULL); ${TOPIC_TABLE_SQL} ${VIEW_SETS_SQL}`);
            db.exec("BEGIN IMMEDIATE");
            try {
                if (record) db.prepare(`INSERT INTO ${TABLE}(singleton,payload) VALUES(1,?) ON CONFLICT(singleton) DO UPDATE SET payload=excluded.payload`).run(JSON.stringify(record));
                if (namings) addNamings(db, namings);
                if (sets) writeSets(db, sets);
                db.exec("COMMIT");
            } catch (error) { db.exec("ROLLBACK"); throw error; }
            this.dirty.delete(characterId); this.pendingNamings.delete(characterId); this.pendingSets.delete(characterId);
        } finally { db.close(); }
    }
    /** No retained handle, and no long network task can hold an attention transaction. */
    flush(): void { for (const id of new Set([...this.dirty, ...this.pendingNamings.keys(), ...this.pendingSets.keys()])) this.write(id); }
    forget(characterId: string): void { this.cache.delete(characterId); this.dirty.delete(characterId); this.pendingSets.delete(characterId); }
}
