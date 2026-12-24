/**
 * v0.8.19.233 (stage 4a of the Semantic Knowledge and research redesign: 4B, 3A, 5A): the Character's map of concepts, in its own
 * memory database.
 * - concepts: the points. Only concepts: a thing or an idea ("thing"), a person ("person"), a value ("value"). Made, and named, only
 *   by the Character's own reflection at 3:00 (recall-firing.ts).
 * - concept_items: what hangs on a point: long-term memories ("episodic"), Claims ("semantic"), acquired identities ("identity").
 * - concept_lines: how strongly two points go together (0-1). They thicken when memories hanging on them take part in the same reply
 *   (as a memory's strength: (1 − weight) × 0.2 × spacing), and thin every night (× 0.99).
 * - v0.8.19.234 (stage 4b: 9B, 3A): concept_core (the card's values, the Character's core: kept as they are written on the card),
 *   concept_origins (a value the Character noticed in a conversation: the message and the words), concept_line_meanings (what a thick
 *   line means to the Character, written only by its reflection: believe, doubt, like, dislike).
 */
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { DEFAULT_SEMANTIC_KNOWLEDGE_DIR, SemanticKnowledgeDatabase, semanticKnowledgeDbPath } from "./semantic-knowledge-db.ts";
import { SETTLING_PER_NIGHT, strengthGain } from "./recall-firing-db.ts";
import { nightsBetween } from "./days.ts";

export const CONCEPT_KINDS = ["thing", "person", "value"] as const;
export type ConceptKind = typeof CONCEPT_KINDS[number];
export const CONCEPT_ITEM_KINDS = ["episodic", "semantic", "identity"] as const;
export type ConceptItemKind = typeof CONCEPT_ITEM_KINDS[number];
export type Concept = { id: string; kind: ConceptKind; name: string; personId: string | null };
export type ConceptLine = { a: string; b: string; weight: number; lastFiredAt: string; firedCount: number };

/** v0.8.21.2: two things that come to the Character's mind together, and why it doubts that they belong together (its own words, from its reflection). */
export type MapDoubt = { together: [string, string]; reason: string };

/**
 * v0.8.21.2 (stage 2 of the redesign, carried over until the map was there): what the Character doubts on its map of concepts: the
 * lines its reflection wrote "doubt" on (they are made of what it recalled together in its conversations), the `limit` thickest first.
 * Read from the Character's memory database under `rootDir`, opened for this and closed: a research time runs in a thread of its
 * own, which has none of the maps the conversation keeps open. None before the Character has a memory database. A map that cannot
 * be read is not "no doubts" (R10): an error in the log, and thrown.
 */
export function mapDoubts(characterId: string, rootDir: string, limit: number): MapDoubt[] {
    if (!existsSync(semanticKnowledgeDbPath(characterId, rootDir))) return [];
    try {
        const map = new ConceptMapDatabase(characterId, rootDir);
        try { return map.doubtedLines(limit).map((line) => ({ together: [line.aName, line.bName], reason: line.reason })); }
        finally { map.close(); }
    } catch (error) {
        console.error(`[ConceptMap] ${characterId}: the doubts of its map cannot be read: ${error instanceof Error ? error.message : String(error)}`);
        throw error;
    }
}

/** Each Character's map, opened once. */
export class ConceptMapStores {
    private readonly opened = new Map<string, ConceptMapDatabase>();
    private readonly rootDir: string;
    constructor(rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR) { this.rootDir = rootDir; }
    map(characterId: string): ConceptMapDatabase {
        let map = this.opened.get(characterId);
        if (!map) { map = new ConceptMapDatabase(characterId, this.rootDir); this.opened.set(characterId, map); }
        return map;
    }
    closeAll(): void { for (const map of this.opened.values()) map.close(); this.opened.clear(); }
}

/** A name compared: the same characters, any case, spaces folded. */
export function conceptKey(name: string): string { return name.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim(); }

/** The two ends of a line in one order. */
const ends = (a: string, b: string): [string, string] => a < b ? [a, b] : [b, a];

export class ConceptMapDatabase {
    private readonly db: DatabaseSync;

    constructor(characterId: string, rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR) {
        new SemanticKnowledgeDatabase(characterId, rootDir).close();
        this.db = new DatabaseSync(semanticKnowledgeDbPath(characterId, rootDir));
        this.db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS concepts (
                id TEXT PRIMARY KEY,
                kind TEXT NOT NULL,
                name TEXT NOT NULL,
                name_key TEXT NOT NULL,
                person_id TEXT,
                created_at TEXT NOT NULL
            );
            CREATE UNIQUE INDEX IF NOT EXISTS idx_concepts_key ON concepts(kind, name_key);
            CREATE TABLE IF NOT EXISTS concept_items (
                concept_id TEXT NOT NULL,
                item_kind TEXT NOT NULL,
                item_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY (concept_id, item_kind, item_id)
            );
            CREATE INDEX IF NOT EXISTS idx_concept_items_item ON concept_items(item_kind, item_id);
            CREATE TABLE IF NOT EXISTS concept_lines (
                a TEXT NOT NULL,
                b TEXT NOT NULL,
                weight REAL NOT NULL,
                last_fired_at TEXT NOT NULL,
                fired_count INTEGER NOT NULL,
                PRIMARY KEY (a, b)
            );
            CREATE INDEX IF NOT EXISTS idx_concept_lines_b ON concept_lines(b);
            CREATE TABLE IF NOT EXISTS concept_core (
                concept_id TEXT PRIMARY KEY,
                source TEXT NOT NULL,
                at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS concept_origins (
                id TEXT PRIMARY KEY,
                concept_id TEXT NOT NULL,
                chat_id TEXT NOT NULL,
                message_id TEXT NOT NULL,
                words TEXT NOT NULL,
                at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS concept_line_sources (
                a TEXT NOT NULL,
                b TEXT NOT NULL,
                chat_id TEXT NOT NULL,
                message_id TEXT NOT NULL,
                at TEXT NOT NULL,
                PRIMARY KEY (a, b, chat_id, message_id)
            );
            CREATE TABLE IF NOT EXISTS concept_line_meanings (
                a TEXT NOT NULL,
                b TEXT NOT NULL,
                meaning TEXT NOT NULL,
                reason TEXT NOT NULL,
                at TEXT NOT NULL,
                PRIMARY KEY (a, b)
            );
            CREATE TABLE IF NOT EXISTS concept_meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
        `);
    }

    /** The point of this kind and name, made when there is none (a person: with the speaker's id when known). */
    concept(kind: ConceptKind, name: string, at: string, personId: string | null = null): Concept {
        const key = conceptKey(name);
        const found = this.db.prepare("SELECT id, kind, name, person_id FROM concepts WHERE kind = ? AND name_key = ?").get(kind, key) as { id: string; kind: ConceptKind; name: string; person_id: string | null } | undefined;
        if (found && personId && !found.person_id) this.db.prepare("UPDATE concepts SET person_id = ? WHERE id = ?").run(personId, found.id); // the speaker it is
        if (found) return { id: found.id, kind: found.kind, name: found.name, personId: found.person_id ?? personId };
        const id = randomUUID();
        this.db.prepare("INSERT INTO concepts (id, kind, name, name_key, person_id, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, kind, name.trim(), key, personId, at);
        return { id, kind, name: name.trim(), personId };
    }

    /** The person point of a speaker (by its id), if the Character has made one. */
    personConcept(personId: string): Concept | null {
        const row = this.db.prepare("SELECT id, kind, name, person_id FROM concepts WHERE kind = 'person' AND person_id = ?").get(personId) as { id: string; kind: ConceptKind; name: string; person_id: string } | undefined;
        return row ? { id: row.id, kind: row.kind, name: row.name, personId: row.person_id } : null;
    }

    /** The names of the points, the most connected first (what the reflection is shown to reuse). */
    conceptNames(limit: number): Array<{ kind: ConceptKind; name: string }> {
        return this.db.prepare(`SELECT c.kind, c.name, (SELECT COUNT(*) FROM concept_items i WHERE i.concept_id = c.id) AS items FROM concepts c
            ORDER BY items DESC, c.created_at, c.id LIMIT ?`).all(limit) as Array<{ kind: ConceptKind; name: string }>;
    }

    hang(conceptId: string, itemKind: ConceptItemKind, itemId: string, at: string): void {
        this.db.prepare("INSERT OR IGNORE INTO concept_items (concept_id, item_kind, item_id, created_at) VALUES (?, ?, ?, ?)").run(conceptId, itemKind, itemId, at);
    }

    /** The points an item hangs on. */
    conceptsOf(itemKind: ConceptItemKind, itemId: string): string[] {
        return (this.db.prepare("SELECT concept_id FROM concept_items WHERE item_kind = ? AND item_id = ?").all(itemKind, itemId) as Array<{ concept_id: string }>).map((row) => row.concept_id);
    }

    /** Whether an item hangs on any point yet. */
    hanging(itemKind: ConceptItemKind, itemId: string): boolean {
        return Boolean(this.db.prepare("SELECT 1 FROM concept_items WHERE item_kind = ? AND item_id = ? LIMIT 1").get(itemKind, itemId));
    }

    /** The items of a kind hanging on these points, with the point each came from. */
    itemsOn(conceptIds: readonly string[], itemKind: ConceptItemKind): Array<{ conceptId: string; itemId: string }> {
        const read = this.db.prepare("SELECT item_id FROM concept_items WHERE concept_id = ? AND item_kind = ?");
        return conceptIds.flatMap((conceptId) => (read.all(conceptId, itemKind) as Array<{ item_id: string }>).map((row) => ({ conceptId, itemId: row.item_id })));
    }

    /**
     * A line thickened by one firing together. v0.8.22.98 (T34, Q41-A): with where it was (`source`: the chat and the reply in which
     * its memories took part together), kept beside the line (concept_line_sources).
     */
    fireLine(a: string, b: string, firedAt: string, source: { chatId: string; messageId: string } | null = null): void {
        if (a === b) return;
        const [x, y] = ends(a, b);
        if (source) this.db.prepare("INSERT OR IGNORE INTO concept_line_sources (a, b, chat_id, message_id, at) VALUES (?, ?, ?, ?, ?)").run(x, y, source.chatId, source.messageId, firedAt);
        const row = this.db.prepare("SELECT weight, last_fired_at FROM concept_lines WHERE a = ? AND b = ?").get(x, y) as { weight: number; last_fired_at: string } | undefined;
        const weight = row ? row.weight : 0;
        const next = Math.min(1, weight + strengthGain(weight, row ? row.last_fired_at : null, firedAt));
        const last = row && row.last_fired_at > firedAt ? row.last_fired_at : firedAt;
        this.db.prepare(`INSERT INTO concept_lines (a, b, weight, last_fired_at, fired_count) VALUES (?, ?, ?, ?, 1)
            ON CONFLICT(a, b) DO UPDATE SET weight = excluded.weight, last_fired_at = excluded.last_fired_at, fired_count = fired_count + 1`).run(x, y, next, last);
    }

    /** The lines of a point, the thickest first. */
    linesOf(conceptId: string, limit = 32): Array<{ other: string; weight: number }> {
        return this.db.prepare(`SELECT CASE WHEN a = ? THEN b ELSE a END AS other, weight FROM concept_lines WHERE a = ? OR b = ? ORDER BY weight DESC LIMIT ?`)
            .all(conceptId, conceptId, conceptId, limit) as Array<{ other: string; weight: number }>;
    }

    /** v0.8.22.98 (T34): where a line was thickened, the latest first (none: it was thickened before its sources were kept). */
    lineSources(a: string, b: string, limit = 4): Array<{ chatId: string; messageId: string; at: string }> {
        const [x, y] = ends(a, b);
        return (this.db.prepare("SELECT chat_id, message_id, at FROM concept_line_sources WHERE a = ? AND b = ? ORDER BY at DESC, message_id LIMIT ?").all(x, y, limit) as Array<{ chat_id: string; message_id: string; at: string }>)
            .map((row) => ({ chatId: row.chat_id, messageId: row.message_id, at: row.at }));
    }

    line(a: string, b: string): ConceptLine | null {
        const [x, y] = ends(a, b);
        const row = this.db.prepare("SELECT * FROM concept_lines WHERE a = ? AND b = ?").get(x, y) as { a: string; b: string; weight: number; last_fired_at: string; fired_count: number } | undefined;
        return row ? { a: row.a, b: row.b, weight: row.weight, lastFiredAt: row.last_fired_at, firedCount: row.fired_count } : null;
    }

    /** The night's settling of the lines: × SETTLING_PER_NIGHT (0.99: recall-firing-db.ts) for each night since the last settled (once a night). How many nights it settled. */
    settleNight(night: string): number {
        const last = this.meta("settled_night");
        const nights = last ? nightsBetween(last, night) : 1;
        if (nights > 0) this.db.prepare("UPDATE concept_lines SET weight = weight * ?").run(SETTLING_PER_NIGHT ** nights);
        if (!last || nights > 0) this.setMeta("settled_night", night);
        return nights;
    }

    private hasTable(name: string): boolean {
        return Boolean(this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
    }

    /**
     * What does not hang on any point yet: the active acquired identities, the Claims that have taken part in a reply, then the
     * active long-term memories, the newest first.
     */
    unhungItems(limit: number): Array<{ kind: ConceptItemKind; id: string; text: string }> {
        const parts: Array<[string, string]> = [
            ["acquired_identities", `SELECT 'identity' AS kind, id, statement AS text FROM acquired_identities WHERE status = 'active'
                AND id NOT IN (SELECT item_id FROM concept_items WHERE item_kind = 'identity') ORDER BY centrality DESC, id`],
            ["recall_firings", `SELECT DISTINCT 'semantic' AS kind, c.id, r.claim_text AS text FROM recall_firings f JOIN knowledge_claims c ON c.id = f.memory_id
                JOIN knowledge_claim_revisions r ON r.id = c.current_revision_id WHERE f.memory_kind = 'semantic' AND c.status NOT IN ('retracted', 'superseded')
                AND c.id NOT IN (SELECT item_id FROM concept_items WHERE item_kind = 'semantic') ORDER BY c.id`],
            ["episodic_memories", `SELECT 'episodic' AS kind, id, memory_text AS text FROM episodic_memories WHERE status = 'active'
                AND id NOT IN (SELECT item_id FROM concept_items WHERE item_kind = 'episodic') ORDER BY created_at DESC, id`],
        ];
        const items: Array<{ kind: ConceptItemKind; id: string; text: string }> = [];
        for (const [table, sql] of parts) {
            if (items.length >= limit || !this.hasTable(table)) continue;
            items.push(...(this.db.prepare(`${sql} LIMIT ?`).all(limit - items.length) as Array<{ kind: ConceptItemKind; id: string; text: string }>));
        }
        return items;
    }

    /** The firings judged after `after` (an ISO time; "" for all), each reply's together, in the order they were judged. */
    firingsJudgedAfter(after: string): Array<{ replyId: string; chatId: string; judgedAt: string; firedAt: string; memories: Array<{ id: string; kind: string }>; partnerId: string | null; partnerName: string | null; partnerFired: string[] }> {
        if (!this.hasTable("recall_firings")) return [];
        const rows = this.db.prepare("SELECT reply_id, chat_id, judged_at, fired_at, memory_id, memory_kind, how, partner_id, partner_name FROM recall_firings WHERE judged_at > ? ORDER BY judged_at, reply_id")
            .all(after) as Array<{ reply_id: string; chat_id: string; judged_at: string; fired_at: string; memory_id: string; memory_kind: string; how: string; partner_id: string | null; partner_name: string | null }>;
        const replies = new Map<string, { replyId: string; chatId: string; judgedAt: string; firedAt: string; memories: Array<{ id: string; kind: string }>; partnerId: string | null; partnerName: string | null; partnerFired: string[] }>();
        for (const row of rows) {
            const reply = replies.get(row.reply_id) ?? { replyId: row.reply_id, chatId: row.chat_id, judgedAt: row.judged_at, firedAt: row.fired_at, memories: [], partnerId: row.partner_id, partnerName: row.partner_name, partnerFired: [] };
            reply.memories.push({ id: row.memory_id, kind: row.memory_kind });
            if (row.how === "partner") reply.partnerFired.push(row.memory_id);
            replies.set(row.reply_id, reply);
        }
        return [...replies.values()];
    }

    /** v0.8.19.234: the card's values are the core (those no longer on the card are not). */
    setCore(conceptIds: readonly string[], at: string): void {
        this.db.prepare("DELETE FROM concept_core WHERE source = 'card'").run();
        for (const id of conceptIds) this.db.prepare("INSERT OR REPLACE INTO concept_core (concept_id, source, at) VALUES (?, 'card', ?)").run(id, at);
    }

    coreIds(): string[] {
        return (this.db.prepare("SELECT concept_id FROM concept_core ORDER BY concept_id").all() as Array<{ concept_id: string }>).map((row) => row.concept_id);
    }

    /** v0.8.19.234: where a point was noticed in a conversation. */
    addOrigin(conceptId: string, origin: { chatId: string; messageId: string; words: string }, at: string): void {
        this.db.prepare("INSERT INTO concept_origins (id, concept_id, chat_id, message_id, words, at) VALUES (?, ?, ?, ?, ?, ?)").run(randomUUID(), conceptId, origin.chatId, origin.messageId, origin.words, at);
    }

    origins(conceptId: string): Array<{ chatId: string; messageId: string; words: string; at: string }> {
        return (this.db.prepare("SELECT chat_id, message_id, words, at FROM concept_origins WHERE concept_id = ? ORDER BY at").all(conceptId) as Array<{ chat_id: string; message_id: string; words: string; at: string }>)
            .map((row) => ({ chatId: row.chat_id, messageId: row.message_id, words: row.words, at: row.at }));
    }

    /** v0.8.19.234: the thick lines whose meaning has not been written, the thickest first, with their points' names. */
    unexplainedLines(minWeight: number, limit: number): Array<{ a: string; b: string; aName: string; bName: string }> {
        return this.db.prepare(`SELECT l.a, l.b, ca.name AS aName, cb.name AS bName FROM concept_lines l JOIN concepts ca ON ca.id = l.a JOIN concepts cb ON cb.id = l.b
            WHERE l.weight >= ? AND NOT EXISTS (SELECT 1 FROM concept_line_meanings m WHERE m.a = l.a AND m.b = l.b) ORDER BY l.weight DESC LIMIT ?`).all(minWeight, limit) as Array<{ a: string; b: string; aName: string; bName: string }>;
    }

    /** v0.8.21.2: the lines the Character's reflection wrote "doubt" on, the thickest first: the two points' names and its reason. */
    doubtedLines(limit: number): Array<{ aName: string; bName: string; reason: string }> {
        return this.db.prepare(`SELECT ca.name AS aName, cb.name AS bName, m.reason AS reason FROM concept_line_meanings m JOIN concept_lines l ON l.a = m.a AND l.b = m.b
            JOIN concepts ca ON ca.id = m.a JOIN concepts cb ON cb.id = m.b WHERE m.meaning = 'doubt' ORDER BY l.weight DESC, m.at DESC, m.a, m.b LIMIT ?`).all(limit) as Array<{ aName: string; bName: string; reason: string }>;
    }

    setMeaning(a: string, b: string, meaning: string, reason: string, at: string): void {
        const [x, y] = ends(a, b);
        this.db.prepare("INSERT OR REPLACE INTO concept_line_meanings (a, b, meaning, reason, at) VALUES (?, ?, ?, ?, ?)").run(x, y, meaning, reason, at);
    }

    meaningOf(a: string, b: string): { meaning: string; reason: string } | null {
        const [x, y] = ends(a, b);
        const row = this.db.prepare("SELECT meaning, reason FROM concept_line_meanings WHERE a = ? AND b = ?").get(x, y) as { meaning: string; reason: string } | undefined;
        return row ? { meaning: row.meaning, reason: row.reason } : null;
    }

    meta(key: string): string | null {
        return (this.db.prepare("SELECT value FROM concept_meta WHERE key = ?").get(key) as { value?: string } | undefined)?.value ?? null;
    }

    setMeta(key: string, value: string): void {
        this.db.prepare("INSERT OR REPLACE INTO concept_meta (key, value) VALUES (?, ?)").run(key, value);
    }

    transaction(work: () => void): void {
        this.db.exec("BEGIN IMMEDIATE");
        try { work(); this.db.exec("COMMIT"); } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    }

    close(): void { this.db.close(); }
}
