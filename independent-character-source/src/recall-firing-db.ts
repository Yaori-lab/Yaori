/**
 * v0.8.19.230 (stage 3a of the Semantic Knowledge and research redesign: what a Character recalls, and that recalling strengthens
 * it): three tables in the Character's own memory database (the file of its Long-term Memory and Semantic Knowledge).
 * - recall_traces: what was in front of the Character when it replied (the memories given to it, what it tried to remember itself),
 *   with the reply and the message it answered; read at 3:00 and removed once judged (recall-firing.ts).
 * - recall_firings: each memory that took part in a reply: when, how ("used" in the reply, brought to mind by the "partner"'s
 *   words, or found by the Character's own "deliberate" recall), in which chat, after which message and from whom, the words that
 *   did it, and the memories that took part with it. Never removed.
 * - memory_strength: how settled each memory is (0 to 1), when it last took part and how often. Each firing adds
 *   (1 − strength) × 0.2 × spacing (1 when a day or more has passed since the last, else the hours ÷ 24); every night the whole
 *   is × 0.99 (once a night). No memory is ever removed for being weak.
 * - memory_inconvenience (v0.8.19.231, stage 3b): how far each long-term memory goes against how the Character sees itself, its values,
 *   what it believes, and how painful and embarrassing it is (each 0-1, with a reason), given at 3:00 once for each memory.
 */
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_SEMANTIC_KNOWLEDGE_DIR, SemanticKnowledgeDatabase, semanticKnowledgeDbPath } from "./semantic-knowledge-db.ts";
import { requiredColumn, storedStrings, storedValueColumn } from "./stored-column.ts";
import { storedOneOf, storedOrNull, storedShape, storedTime } from "./stored-file.ts";
import { SITUATION_ROW } from "./gestalt-rows.ts";
import { nightsBetween } from "./days.ts";

export type RecalledMemoryKind = "episodic" | "semantic";
export type RecallHow = "used" | "partner" | "deliberate";

/** A memory in front of the Character when it replied, with the text it was given as. */
export type TracedMemory = { id: string; kind: RecalledMemoryKind; text: string };

/** What the Character had in front of it when it replied. */
export type RecallTrace = {
    replyId: string;
    chatId: string;
    utteredAt: string;
    reply: string;
    /** The message the reply answered: who said it and what. */
    answered: { id: string; speakerId: string; speakerName: string; text: string } | null;
    memories: TracedMemory[];
    /** What the Character tried to remember itself (its cue) and the long-term memories that found. */
    deliberate: Array<{ cue: string; memoryIds: string[] }>;
    /** v0.8.19.236: who spoke in the conversation just before (their names, the Character's own left out). */
    present: string[];
};

/** v0.8.19.236 (stage 5a: 13A): the situation of a judged reply, as the Character saw it (each part a few words, those it could tell). */
export type RecallSituation = {
    replyId: string; chatId: string; utteredAt: string; partnerId: string | null; present: string[];
    activity?: string; role?: string; partner?: string; place?: string; topic?: string; inner?: string; judgedAt: string;
};

/**
 * v0.8.22.36 (R10): the shapes of what this database keeps as JSON, for the one entry of a column (stored-column.ts): a
 * trace as addTrace writes it and a situation as addSituations writes it, each part looked at. A column that is not JSON or
 * of another shape is an error of stored data that says the table, the column and the reply (it was a parse error that
 * named none, and a value of another shape was used as it was).
 */
const STORED_TRACE = storedShape<RecallTrace>({
    replyId: "string", chatId: "string", utteredAt: "string", reply: "string",
    answered: storedOrNull({ id: "string", speakerId: "string", speakerName: "string", text: "string" }),
    memories: [{ id: "string", kind: storedOneOf("episodic", "semantic"), text: "string" }],
    deliberate: [{ cue: "string", memoryIds: ["string"] }], present: ["string"],
});
const STORED_SITUATION = storedShape<RecallSituation>(SITUATION_ROW); // 0.9.55.6 (R13): the one shape, the same file as Heaven's Door's (gestalt-rows.ts)
/** A situation read from its row (recall_situations.data_json). */
export function storedSituation(row: { reply_id: string; data_json: unknown }): RecallSituation {
    return requiredColumn(row.data_json, `recall_situations.data_json of ${row.reply_id}`, STORED_SITUATION);
}

/** One memory taking part in one reply. */
export type RecallFiring = {
    memoryId: string;
    kind: RecalledMemoryKind;
    firedAt: string;
    how: RecallHow;
    chatId: string;
    replyId: string;
    triggerMessageId: string | null;
    partnerId: string | null;
    partnerName: string | null;
    /** The words of the answered message that brought it to mind ("partner"), or the Character's own cue ("deliberate"). */
    cue: string | null;
    /** The other memories that took part in the same reply. */
    together: string[];
};

/** v0.8.19.231: the five degrees of a memory's inconvenience (each 0-1). */
export const INCONVENIENCE_KINDS = ["selfImage", "values", "beliefs", "pain", "shame"] as const;
export type InconvenienceKind = typeof INCONVENIENCE_KINDS[number];
export type MemoryInconvenience = Record<InconvenienceKind, number> & { memoryId: string; reason: string; ratedAt: string };

export type MemoryStrength = { memoryId: string; kind: RecalledMemoryKind; strength: number; lastFiredAt: string; firedCount: number };

/** What a firing adds: (1 − strength) × 0.2 × spacing (the hours since the last firing ÷ 24, at most 1; the first: 1). */
export function strengthGain(strength: number, lastFiredAt: string | null, firedAt: string): number {
    const hours = lastFiredAt ? (Date.parse(firedAt) - Date.parse(lastFiredAt)) / 3_600_000 : 24;
    const spacing = Math.min(1, Math.max(0, hours / 24));
    return (1 - strength) * 0.2 * spacing;
}

/**
 * 0.9.55.6 (R13): how much of its strength what strengthens with use keeps each night (settleNight here, the lines of the concept
 * map and the views of gestalt), and how much of its place in the automatic recall a memory keeps each day (T35: recall-firing.ts).
 */
export const SETTLING_PER_NIGHT = 0.99;

export class RecallFiringDatabase {
    private readonly db: DatabaseSync;
    private readonly dbPath: string;

    constructor(characterId: string, rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR) {
        new SemanticKnowledgeDatabase(characterId, rootDir).close(); // the Character's memory database, made when it is not there yet
        this.dbPath = semanticKnowledgeDbPath(characterId, rootDir);
        this.db = new DatabaseSync(this.dbPath);
        this.db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS recall_traces (
                reply_id TEXT PRIMARY KEY,
                chat_id TEXT NOT NULL,
                uttered_at TEXT NOT NULL,
                data_json TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS recall_firings (
                id TEXT PRIMARY KEY,
                memory_id TEXT NOT NULL,
                memory_kind TEXT NOT NULL,
                fired_at TEXT NOT NULL,
                how TEXT NOT NULL,
                chat_id TEXT NOT NULL,
                reply_id TEXT NOT NULL,
                trigger_message_id TEXT,
                partner_id TEXT,
                partner_name TEXT,
                cue TEXT,
                together_json TEXT NOT NULL,
                judged_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_recall_firings_memory ON recall_firings(memory_id, fired_at);
            CREATE TABLE IF NOT EXISTS memory_strength (
                memory_id TEXT PRIMARY KEY,
                memory_kind TEXT NOT NULL,
                strength REAL NOT NULL,
                last_fired_at TEXT NOT NULL,
                fired_count INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS memory_inconvenience (
                memory_id TEXT PRIMARY KEY,
                self_image REAL NOT NULL,
                against_values REAL NOT NULL,
                against_beliefs REAL NOT NULL,
                pain REAL NOT NULL,
                shame REAL NOT NULL,
                reason TEXT NOT NULL,
                rated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS recall_situations (
                reply_id TEXT PRIMARY KEY,
                chat_id TEXT NOT NULL,
                uttered_at TEXT NOT NULL,
                partner_id TEXT,
                data_json TEXT NOT NULL,
                judged_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_recall_situations_partner ON recall_situations(partner_id);
            CREATE TABLE IF NOT EXISTS recall_meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
        `);
    }

    addTrace(trace: RecallTrace): void {
        this.db.prepare("INSERT OR REPLACE INTO recall_traces (reply_id, chat_id, uttered_at, data_json) VALUES (?, ?, ?, ?)")
            .run(trace.replyId, trace.chatId, trace.utteredAt, JSON.stringify(trace));
    }

    /** The traces not judged yet, the oldest first. */
    pendingTraces(): RecallTrace[] {
        const rows = this.db.prepare("SELECT reply_id, data_json FROM recall_traces ORDER BY uttered_at, reply_id").all() as Array<{ reply_id: string; data_json: string }>;
        return rows.map((row) => requiredColumn(row.data_json, `recall_traces.data_json of ${row.reply_id}`, STORED_TRACE));
    }

    /** The firings of judged replies kept, each memory strengthened in the order of time, and those replies' traces removed (at once). */
    applyFirings(firings: readonly RecallFiring[], judgedReplyIds: readonly string[], judgedAt: string): void {
        this.db.exec("BEGIN IMMEDIATE");
        try {
            for (const firing of [...firings].sort((a, b) => a.firedAt.localeCompare(b.firedAt))) this.fire(firing, judgedAt);
            const drop = this.db.prepare("DELETE FROM recall_traces WHERE reply_id = ?");
            for (const replyId of judgedReplyIds) drop.run(replyId);
            this.db.exec("COMMIT");
        } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    }

    private fire(firing: RecallFiring, judgedAt: string): void {
        this.db.prepare(`INSERT INTO recall_firings (id, memory_id, memory_kind, fired_at, how, chat_id, reply_id, trigger_message_id,
            partner_id, partner_name, cue, together_json, judged_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(randomUUID(), firing.memoryId, firing.kind, firing.firedAt, firing.how, firing.chatId, firing.replyId, firing.triggerMessageId,
                firing.partnerId, firing.partnerName, firing.cue, JSON.stringify(firing.together), judgedAt);
        const before = this.strengthOf(firing.memoryId);
        const strength = before ? before.strength : 0;
        const next = Math.min(1, strength + strengthGain(strength, before ? before.lastFiredAt : null, firing.firedAt));
        const last = before && before.lastFiredAt > firing.firedAt ? before.lastFiredAt : firing.firedAt;
        this.db.prepare(`INSERT INTO memory_strength (memory_id, memory_kind, strength, last_fired_at, fired_count) VALUES (?, ?, ?, ?, 1)
            ON CONFLICT(memory_id) DO UPDATE SET strength = excluded.strength, last_fired_at = excluded.last_fired_at, fired_count = fired_count + 1`)
            .run(firing.memoryId, firing.kind, next, last);
    }

    /** v0.8.19.236: the situations of judged replies (a reply judged again is replaced). */
    addSituations(situations: readonly RecallSituation[]): void {
        const write = this.db.prepare("INSERT OR REPLACE INTO recall_situations (reply_id, chat_id, uttered_at, partner_id, data_json, judged_at) VALUES (?, ?, ?, ?, ?, ?)");
        for (const one of situations) write.run(one.replyId, one.chatId, one.utteredAt, one.partnerId, JSON.stringify(one), one.judgedAt);
    }

    situationOf(replyId: string): RecallSituation | null {
        const row = this.db.prepare("SELECT reply_id, data_json FROM recall_situations WHERE reply_id = ?").get(replyId) as { reply_id: string; data_json: string } | undefined;
        return row ? storedSituation(row) : null;
    }

    strengthOf(memoryId: string): MemoryStrength | null {
        const row = this.db.prepare("SELECT memory_id, memory_kind, strength, last_fired_at, fired_count FROM memory_strength WHERE memory_id = ?")
            .get(memoryId) as { memory_id: string; memory_kind: RecalledMemoryKind; strength: number; last_fired_at: string; fired_count: number } | undefined;
        return row ? { memoryId: row.memory_id, kind: row.memory_kind, strength: row.strength, lastFiredAt: row.last_fired_at, firedCount: row.fired_count } : null;
    }

    /**
     * The strengths of these memories and when each last took part (T35: its fading; recall-firing.ts). Those never fired are not in
     * the map. A row whose strength is not a number or whose last_fired_at is not a time is an error that names the database and the row (R10).
     */
    strengths(memoryIds: readonly string[]): Map<string, { strength: number; lastFiredAt: string }> {
        const found = new Map<string, { strength: number; lastFiredAt: string }>();
        const read = this.db.prepare("SELECT strength, last_fired_at FROM memory_strength WHERE memory_id = ?");
        for (const id of new Set(memoryIds)) {
            const row = read.get(id) as { strength: unknown; last_fired_at: unknown } | undefined;
            if (!row) continue;
            found.set(id, {
                strength: storedValueColumn<number>(row.strength, "number", this.dbPath, `memory_strength.strength of ${id}`),
                lastFiredAt: storedValueColumn<string>(row.last_fired_at, storedTime, this.dbPath, `memory_strength.last_fired_at of ${id}`),
            });
        }
        return found;
    }

    /** Every firing of a memory, the oldest first. */
    firingsOf(memoryId: string): RecallFiring[] {
        const rows = this.db.prepare("SELECT * FROM recall_firings WHERE memory_id = ? ORDER BY fired_at").all(memoryId) as Array<Record<string, string | null>>;
        return rows.map((row) => ({
            memoryId: row.memory_id!, kind: row.memory_kind as RecalledMemoryKind, firedAt: row.fired_at!, how: row.how as RecallHow,
            chatId: row.chat_id!, replyId: row.reply_id!, triggerMessageId: row.trigger_message_id, partnerId: row.partner_id,
            partnerName: row.partner_name, cue: row.cue, together: requiredColumn(row.together_json, `recall_firings.together_json of ${row.id}`, storedStrings),
        }));
    }

    /** The night's settling: every strength × SETTLING_PER_NIGHT (0.99) for each night since the last settled (once a night). How many nights it settled. */
    settleNight(night: string): number {
        const last = (this.db.prepare("SELECT value FROM recall_meta WHERE key = 'settled_night'").get() as { value?: string } | undefined)?.value;
        const nights = last ? nightsBetween(last, night) : 1;
        if (nights > 0) this.db.prepare("UPDATE memory_strength SET strength = strength * ?").run(SETTLING_PER_NIGHT ** nights);
        if (!last || nights > 0) this.db.prepare("INSERT OR REPLACE INTO recall_meta (key, value) VALUES ('settled_night', ?)").run(night);
        return nights;
    }

    private hasTable(name: string): boolean {
        return Boolean(this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
    }

    /** v0.8.19.231: active long-term memories whose inconvenience has not been given yet, the newest first. */
    unratedMemories(limit: number): Array<{ id: string; text: string }> {
        if (!this.hasTable("episodic_memories")) return [];
        const rows = this.db.prepare(`SELECT id, memory_text FROM episodic_memories WHERE status = 'active'
            AND id NOT IN (SELECT memory_id FROM memory_inconvenience) ORDER BY created_at DESC, id LIMIT ?`).all(limit) as Array<{ id: string; memory_text: string }>;
        return rows.map((row) => ({ id: row.id, text: row.memory_text }));
    }

    /** v0.8.19.231: what the Character holds as itself (its active acquired identities, the most central first). */
    identityStatements(limit: number): string[] {
        if (!this.hasTable("acquired_identities")) return [];
        const rows = this.db.prepare("SELECT statement FROM acquired_identities WHERE status = 'active' ORDER BY centrality DESC, id LIMIT ?").all(limit) as Array<{ statement: string }>;
        return rows.map((row) => row.statement);
    }

    /** v0.8.19.231: the degrees given (a memory given again is replaced). */
    rateMemories(ratings: readonly MemoryInconvenience[]): void {
        const write = this.db.prepare(`INSERT OR REPLACE INTO memory_inconvenience (memory_id, self_image, against_values, against_beliefs, pain, shame, reason, rated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
        this.db.exec("BEGIN IMMEDIATE");
        try {
            for (const one of ratings) write.run(one.memoryId, one.selfImage, one.values, one.beliefs, one.pain, one.shame, one.reason, one.ratedAt);
            this.db.exec("COMMIT");
        } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    }

    /** v0.8.19.231: the degrees of these memories (those not given yet are not in the map). */
    inconvenience(memoryIds: readonly string[]): Map<string, MemoryInconvenience> {
        const found = new Map<string, MemoryInconvenience>();
        const read = this.db.prepare("SELECT * FROM memory_inconvenience WHERE memory_id = ?");
        for (const id of new Set(memoryIds)) {
            const row = read.get(id) as Record<string, number | string> | undefined;
            if (row) found.set(id, { memoryId: id, selfImage: Number(row.self_image), values: Number(row.against_values), beliefs: Number(row.against_beliefs),
                pain: Number(row.pain), shame: Number(row.shame), reason: String(row.reason), ratedAt: String(row.rated_at) });
        }
        return found;
    }

    close(): void { this.db.close(); }
}

/** Each Character's database, opened once. */
export class RecallFiringStores {
    private readonly opened = new Map<string, RecallFiringDatabase>();
    private readonly rootDir: string;
    constructor(rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR) { this.rootDir = rootDir; }

    store(characterId: string): RecallFiringDatabase {
        let store = this.opened.get(characterId);
        if (!store) { store = new RecallFiringDatabase(characterId, this.rootDir); this.opened.set(characterId, store); }
        return store;
    }

    closeAll(): void {
        for (const store of this.opened.values()) store.close();
        this.opened.clear();
    }
}
