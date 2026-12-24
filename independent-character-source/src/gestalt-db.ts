/**
 * v0.8.19.239 (stage 5b of the Semantic Knowledge and research redesign: 12): the Character's views (gestalts), in its own memory
 * database. A view belongs to one kind of situation (what is going on, its own role, the partner's standing, as its 3:00 judgement
 * saw them: recall_situations) and holds the points of its map that keep taking part in replies in that situation together.
 * - gestalt_views: the situation, the points (each with how many of those replies it took part in), how many replies, how settled
 *   the view is (strength: each reply in that situation adds (1 − s) × 0.2 × spacing; × 0.99 a night), and the name and description
 *   the Character gave it (with the points it named it by).
 * - gestalt_mixes (v0.8.20.3, stage 5c: 14B): for a reply, the situation the Character saw when it replied and the views that
 *   were mixed into it, each with its share.
 * v0.8.21.1 (13A: the partner's standing, by person and by situation): what a person has been to the Character in each situation
 * is not kept a second time; it is counted from the situations its nights judged (recall_situations, each with whom it answered;
 * partner-standings.ts).
 * T27 (0.9.2, part 1 of the gestalt's expectations): gestalt_expectations: what the Character expected to come next when it replied
 * (said with the situation it saw, before anyone reacted), and, once its night has looked at what came after, whether it held, went
 * otherwise (with what happened) or is not clear yet, and when a way of seeing was looked at again with it. Never removed.
 * T27 (0.9.11): one that held strengthens the views it was in (expectation.ts strengthenHeld); `revisited` says when it was brought
 * back to its views and which (held: they were strengthened; otherwise: they were looked at again with it).
 * 0.9.55.7 (the audit of 0.9.55.6, A556-01): a view's signature is the kind of its situation, and, when the situation tells the
 * partner's standing, the one the replies answered (partner-standings.ts viewSignatureOf): how it sees its relation with one person
 * is counted from the replies to that person only.
 */
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { DEFAULT_SEMANTIC_KNOWLEDGE_DIR, SemanticKnowledgeDatabase, semanticKnowledgeDbPath } from "./semantic-knowledge-db.ts";
import { SETTLING_PER_NIGHT, storedSituation, strengthGain, type RecallSituation } from "./recall-firing-db.ts";
import { nightsBetween } from "./days.ts";
import { requiredColumn, storedValueColumn } from "./stored-column.ts";
import { storedOneOf, storedOrNull, storedShape } from "./stored-file.ts";
import { EXPECTATION_ROW, SITUATION_KIND } from "./gestalt-rows.ts";
import { countedKeyOf, partnerStandings, signatureOf, situationKey, viewSignatureOf, type PartnerStanding } from "./partner-standings.ts";

/** A view's point: its id, its name, in how many of the situation's replies it took part. */
export type ViewPoint = { id: string; name: string; replies: number };
/** v0.8.20.3: the kind of a situation: what is going on, the Character's own role, the partner's standing (a part not told is left out). */
export type SituationKind = Pick<RecallSituation, "activity" | "role" | "partner">;
/** v0.8.20.3: the words the Character's views already use for each part of a situation (so that the same situation is told in the same words). */
export type KnownSituations = { activity: string[]; role: string[]; partner: string[] };
/** v0.8.20.3: a view in a reply's mix, with its share (the shares of a mix add up to 1). */
export type MixedView = { id: string; name: string; description: string; share: number };
/** v0.8.20.3: the views mixed into a reply. `from`: the situation as the Character saw it then ("now"), or the last one judged in that chat ("before"). */
export type ViewMix = { situation: SituationKind; from: "now" | "before"; views: MixedView[] };

export type GestaltView = {
    id: string; signature: string; activity: string; role: string; partner: string;
    points: ViewPoint[]; replies: number; strength: number; lastReplyAt: string;
    name: string | null; description: string | null; namedPoints: string[];
};

/**
 * v0.8.22.36 (R10): the shapes of what this database keeps as JSON, for the one entry of a column (stored-column.ts): a
 * view as save writes it and a reply's mix as addMix writes it, each part looked at. A column that is not JSON or of another
 * shape is an error of stored data that says the table, the column and the row (it was a parse error that named none, and
 * a value of another shape was used as it was).
 */
const STORED_VIEW = storedShape<GestaltView>({
    id: "string", signature: "string", activity: "string", role: "string", partner: "string",
    points: [{ id: "string", name: "string", replies: "number" }], replies: "number", strength: "number", lastReplyAt: "string",
    name: storedOrNull("string"), description: storedOrNull("string"), namedPoints: ["string"],
});
const STORED_MIX = storedShape<ViewMix>({
    situation: SITUATION_KIND, from: storedOneOf("now", "before"),
    views: [{ id: "string", name: "string", description: "string", share: "number" }],
});
/** T27: an expectation as addExpectation and saveExpectation write it. */
const STORED_EXPECTATION = storedShape<Expectation>(EXPECTATION_ROW); // 0.9.55.6 (R13): the one shape, the same file as Heaven's Door's (gestalt-rows.ts)
const storedView = (row: { id: string; data_json: unknown }): GestaltView => requiredColumn(row.data_json, `gestalt_views.data_json of ${row.id}`, STORED_VIEW);

/** T27: how what came after a reply stood to what the Character expected: as expected, otherwise (what happened instead), or not clear yet. */
export type ExpectationOutcome = { verdict: "held" | "otherwise" | "unclear"; happened: string; followed: number; checkedAt: string };
/** T27: what the Character expected to come next when it replied, with the situation it saw then, what came of it, and when it was brought back to its views (those it was looked at again with, or, held, those it strengthened). */
export type Expectation = {
    replyId: string; chatId: string; utteredAt: string; expect: string; situation: SituationKind | null;
    outcome: ExpectationOutcome | null; revisited: { at: string; views: string[] } | null;
};
/** T27: where an expectation stands: to be looked at against what came after, to strengthen its views (it held, 0.9.11), to be looked at again with a view (it went otherwise), or done. */
export type ExpectationState = "to-check" | "to-strengthen" | "to-revisit" | "done";

/** v0.8.21.1: the one about to be answered, with what they have been to the Character before. */
export type KnownPartner = { name: string; standings: PartnerStanding[] };

// v0.8.21.1: how a situation is compared and how a person's standings are counted are in partner-standings.ts (the same file in Heaven's Door).
export { countedKeyOf, signatureOf, situationKey, viewSignatureOf };
export type { PartnerStanding };

export class GestaltDatabase {
    private readonly db: DatabaseSync;

    /** v0.8.21.1: the database's file (named by an error of what is stored in it). */
    private readonly file: string;

    constructor(characterId: string, rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR) {
        new SemanticKnowledgeDatabase(characterId, rootDir).close();
        this.file = semanticKnowledgeDbPath(characterId, rootDir);
        this.db = new DatabaseSync(this.file);
        this.db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS gestalt_views (
                id TEXT PRIMARY KEY,
                signature TEXT NOT NULL UNIQUE,
                data_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS gestalt_meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS gestalt_mixes (
                reply_id TEXT PRIMARY KEY,
                chat_id TEXT NOT NULL,
                uttered_at TEXT NOT NULL,
                data_json TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_gestalt_mixes_time ON gestalt_mixes(uttered_at);
            CREATE TABLE IF NOT EXISTS gestalt_expectations (
                reply_id TEXT PRIMARY KEY,
                chat_id TEXT NOT NULL,
                uttered_at TEXT NOT NULL,
                state TEXT NOT NULL,
                data_json TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_gestalt_expectations_state ON gestalt_expectations(state, uttered_at);
        `);
    }

    private hasTable(name: string): boolean {
        return Boolean(this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
    }

    /** The situations of the replies judged since `after` (an ISO time of judging; "" for all), the oldest first. */
    situationsJudgedAfter(after: string): RecallSituation[] {
        if (!this.hasTable("recall_situations")) return [];
        return (this.db.prepare("SELECT reply_id, data_json FROM recall_situations WHERE judged_at > ? ORDER BY uttered_at, reply_id").all(after) as Array<{ reply_id: string; data_json: string }>)
            .map(storedSituation);
    }

    /** v0.8.20.3: the situation last judged in a chat (the newest reply of it that a night has judged), if any. */
    lastSituationOf(chatId: string): RecallSituation | null {
        if (!this.hasTable("recall_situations")) return null;
        const row = this.db.prepare("SELECT reply_id, data_json FROM recall_situations WHERE chat_id = ? ORDER BY uttered_at DESC, reply_id DESC LIMIT 1").get(chatId) as { reply_id: string; data_json: string } | undefined;
        return row ? storedSituation(row) : null;
    }

    /** v0.8.21.1: what the person with this id was to the Character in the situations judged so far (partner-standings.ts); none before a night has judged one. */
    standingsOf(partnerId: string): PartnerStanding[] {
        return this.hasTable("recall_situations") ? partnerStandings(this.db, this.file, partnerId) : [];
    }

    /** v0.8.20.3: the views mixed into a reply, kept with it. */
    addMix(reply: { replyId: string; chatId: string; utteredAt: string }, mix: ViewMix): void {
        this.db.prepare("INSERT OR REPLACE INTO gestalt_mixes (reply_id, chat_id, uttered_at, data_json) VALUES (?, ?, ?, ?)").run(reply.replyId, reply.chatId, reply.utteredAt, JSON.stringify(mix));
    }

    mixOf(replyId: string): ViewMix | null {
        const row = this.db.prepare("SELECT data_json FROM gestalt_mixes WHERE reply_id = ?").get(replyId) as { data_json: string } | undefined;
        return row ? requiredColumn(row.data_json, `gestalt_mixes.data_json of ${replyId}`, STORED_MIX) : null;
    }

    /** T27: the situation a night judged for a reply, if it has judged it. */
    situationOfReply(replyId: string): RecallSituation | null {
        if (!this.hasTable("recall_situations")) return null;
        const row = this.db.prepare("SELECT reply_id, data_json FROM recall_situations WHERE reply_id = ?").get(replyId) as { reply_id: string; data_json: string } | undefined;
        return row ? storedSituation(row) : null;
    }

    /** T27: an expectation kept, where it stands now (a reply's one expectation: kept again, it is replaced). */
    saveExpectation(expectation: Expectation, state: ExpectationState): void {
        this.db.prepare(`INSERT INTO gestalt_expectations (reply_id, chat_id, uttered_at, state, data_json) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(reply_id) DO UPDATE SET state = excluded.state, data_json = excluded.data_json`)
            .run(expectation.replyId, expectation.chatId, expectation.utteredAt, state, JSON.stringify(expectation));
    }

    /** T27: the expectations that stand so, the oldest first. */
    expectations(state: ExpectationState): Expectation[] {
        return (this.db.prepare("SELECT reply_id, data_json FROM gestalt_expectations WHERE state = ? ORDER BY uttered_at, reply_id").all(state) as Array<{ reply_id: string; data_json: string }>)
            .map((row) => requiredColumn(row.data_json, `gestalt_expectations.data_json of ${row.reply_id}`, STORED_EXPECTATION));
    }

    /** T27: a reply's expectation, if the Character said one. */
    expectationOf(replyId: string): Expectation | null {
        const row = this.db.prepare("SELECT data_json FROM gestalt_expectations WHERE reply_id = ?").get(replyId) as { data_json: string } | undefined;
        return row ? requiredColumn(row.data_json, `gestalt_expectations.data_json of ${replyId}`, STORED_EXPECTATION) : null;
    }

    /**
     * T35 part 3 (memory-correction.ts withExpectedOnViews): the expectations said in the replies each of these long-term memories
     * took part in (recall_firings: the replies whose recall it was in, as its night judged them), by memory id; a memory without
     * one is not in it. Each read at the entry of the column (R10: one of another shape is an error that names the row).
     */
    expectationsOfMemories(memoryIds: readonly string[]): Map<string, Expectation[]> {
        const found = new Map<string, Expectation[]>();
        if (memoryIds.length === 0 || !this.hasTable("recall_firings")) return found;
        const rows = this.db.prepare(`SELECT DISTINCT f.memory_id, e.reply_id, e.data_json FROM recall_firings f JOIN gestalt_expectations e ON e.reply_id = f.reply_id
            WHERE f.memory_kind = 'episodic' AND f.memory_id IN (${memoryIds.map(() => "?").join(",")}) ORDER BY e.uttered_at, e.reply_id`).all(...memoryIds) as Array<{ memory_id: string; reply_id: string; data_json: string }>;
        for (const row of rows) {
            const expectation = requiredColumn(row.data_json, `${this.file} gestalt_expectations.data_json of ${row.reply_id}`, STORED_EXPECTATION);
            const list = found.get(row.memory_id);
            if (list) list.push(expectation); else found.set(row.memory_id, [expectation]);
        }
        return found;
    }

    /** The points of the map that what took part in a reply hangs on, with their names. */
    pointsOfReply(replyId: string): Array<{ id: string; name: string }> {
        if (!this.hasTable("recall_firings") || !this.hasTable("concept_items")) return [];
        return this.db.prepare(`SELECT DISTINCT c.id, c.name FROM recall_firings f JOIN concept_items i ON i.item_id = f.memory_id
            AND i.item_kind = CASE WHEN f.memory_kind = 'semantic' THEN 'semantic' ELSE 'episodic' END JOIN concepts c ON c.id = i.concept_id
            WHERE f.reply_id = ? ORDER BY c.name`).all(replyId) as Array<{ id: string; name: string }>;
    }

    views(): GestaltView[] {
        return (this.db.prepare("SELECT id, data_json FROM gestalt_views ORDER BY updated_at DESC, id").all() as Array<{ id: string; data_json: string }>).map(storedView);
    }

    /**
     * The keys of every view kept (partner-standings.ts countedKeyOf), read once for a night's look at its expectations (R16).
     * Each is read through the one entry for a stored column (R10): one that is no text is the error naming the database and the view.
     */
    keys(): string[] {
        return (this.db.prepare("SELECT id, signature FROM gestalt_views").all() as Array<{ id: unknown; signature: unknown }>)
            .map((row) => storedValueColumn<string>(row.signature, "string", this.file, `gestalt_views.signature of ${String(row.id)}`));
    }

    view(signature: string): GestaltView | null {
        const row = this.db.prepare("SELECT id, data_json FROM gestalt_views WHERE signature = ?").get(signature) as { id: string; data_json: string } | undefined;
        return row ? storedView(row) : null;
    }

    /**
     * The view of a situation after one more reply in it: its points counted, its strength gained (made when there is none).
     * 0.9.55.7 (A556-01): a situation that tells the partner's standing is counted into the view of the one it answered (viewSignatureOf).
     * This is the key countedKeyOf gives it because the nights count only the situations judged after views_through (gestalt.ts
     * countReplies), and the update sets a view apart with the views_through of that time (" | *<views_through>"): no situation
     * counted here was judged up to a bound of a view set apart, and none is counted into such a view (it takes no more replies).
     */
    addReply(situation: RecallSituation, points: ReadonlyArray<{ id: string; name: string }>, at: string): GestaltView {
        const signature = viewSignatureOf(situation);
        const before = this.view(signature) ?? { id: randomUUID(), signature, activity: situation.activity ?? "", role: situation.role ?? "", partner: situation.partner ?? "",
            points: [], replies: 0, strength: 0, lastReplyAt: "", name: null, description: null, namedPoints: [] };
        const counted = new Map(before.points.map((point) => [point.id, { ...point }] as const));
        for (const point of points) counted.set(point.id, { id: point.id, name: point.name, replies: (counted.get(point.id)?.replies ?? 0) + 1 });
        const strength = Math.min(1, before.strength + strengthGain(before.strength, before.lastReplyAt || null, situation.utteredAt));
        const view: GestaltView = { ...before, points: [...counted.values()].sort((a, b) => b.replies - a.replies || a.name.localeCompare(b.name)),
            replies: before.replies + 1, strength, lastReplyAt: before.lastReplyAt > situation.utteredAt ? before.lastReplyAt : situation.utteredAt };
        this.save(view, at);
        return view;
    }

    save(view: GestaltView, at: string): void {
        this.db.prepare(`INSERT INTO gestalt_views (id, signature, data_json, updated_at) VALUES (?, ?, ?, ?)
            ON CONFLICT(signature) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`).run(view.id, view.signature, JSON.stringify(view), at);
    }

    /** A value kept under `key` (null: none kept); one that is no text is the error naming the database and the key (R10). */
    meta(key: string): string | null {
        const row = this.db.prepare("SELECT value FROM gestalt_meta WHERE key = ?").get(key) as { value: unknown } | undefined;
        return row ? storedValueColumn<string>(row.value, "string", this.file, `gestalt_meta.value of ${key}`) : null;
    }

    setMeta(key: string, value: string): void {
        this.db.prepare("INSERT OR REPLACE INTO gestalt_meta (key, value) VALUES (?, ?)").run(key, value);
    }

    /** The night's settling of the views: × SETTLING_PER_NIGHT (0.99: recall-firing-db.ts) for each night since the last settled (once a night). */
    settleNight(night: string, at: string): number {
        const last = this.meta("settled_night");
        const nights = last ? nightsBetween(last, night) : 1;
        if (nights > 0) for (const view of this.views()) this.save({ ...view, strength: view.strength * SETTLING_PER_NIGHT ** nights }, at);
        if (!last || nights > 0) this.setMeta("settled_night", night);
        return nights;
    }

    transaction(work: () => void): void {
        this.db.exec("BEGIN IMMEDIATE");
        try { work(); this.db.exec("COMMIT"); } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    }

    close(): void { this.db.close(); }
}

/** Each Character's views, opened once. */
export class GestaltStores {
    private readonly opened = new Map<string, GestaltDatabase>();
    private readonly rootDir: string;
    constructor(rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR) { this.rootDir = rootDir; }
    views(characterId: string): GestaltDatabase {
        let views = this.opened.get(characterId);
        if (!views) { views = new GestaltDatabase(characterId, this.rootDir); this.opened.set(characterId, views); }
        return views;
    }
    closeAll(): void { for (const views of this.opened.values()) views.close(); this.opened.clear(); }
}
