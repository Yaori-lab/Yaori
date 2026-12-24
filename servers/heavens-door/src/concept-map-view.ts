/**
 * v0.8.19.235 (stage 4 of the Semantic Knowledge and research redesign: 17A, at first only to look at): a Character's map of concepts
 * as its own memory database holds it (the Character's concept-map-db.ts), read only, while the Character is a book in an edit session.
 * - conceptMapView: the points with the most hanging on them (at most 120: kind, name, how many items, whether the card's core) and
 *   the thickest lines among them (at most 160: weight, and what the line means to the Character when its reflection wrote it).
 * - conceptDetail: what hangs on one point (its long-term memories, Claims and acquired identities, as text) and where it was noticed.
 *   v0.8.21.1 (13A): for a person's point, also what that person has been to the Character in each situation: counted from the
 *   situations its nights judged (recall_situations, each with whom it answered), the most replies first.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { partnerStandings, type PartnerStanding } from "./partner-standings.ts";
import { hasTable } from "./interest-topic-names.ts";
import { StoredDataError } from "./stored-file.ts";

const MAX_POINTS = 120;
const MAX_LINES = 160;
const MAX_ITEMS = 40;

export type ConceptPoint = { id: string; kind: string; name: string; items: number; core: boolean };
export type ConceptMapLine = { a: string; b: string; weight: number; meaning: string | null; reason: string | null };

/**
 * v0.8.21.1 (R10): what a window is answered when it asks to see what a Character's memory database holds: what `read` gives, or,
 * when a stored row is not what the Character stores there, an error in the log and the same error to the window (never an empty view).
 */
export function storedAnswer<T>(characterId: string, read: () => T): { status: 200; body: T } | { status: 500; body: { error: string } } {
    try { return { status: 200, body: read() }; }
    catch (error) {
        if (!(error instanceof StoredDataError)) throw error;
        console.error(`[ERROR] [Memory] character=${characterId}: ${error.message}`);
        return { status: 500, body: { error: error.message } };
    }
}

/** The file of the Character's memory database. Also gestalt-view.ts. */
export const memoryFile = (directory: string, characterId: string): string => path.join(directory, "data", "memory", `${characterId}.sqlite`);
/** The Character's memory database, read only (null: there is none yet). Also gestalt-view.ts. */
export function openMap(directory: string, characterId: string): DatabaseSync | null {
    const file = memoryFile(directory, characterId);
    if (!existsSync(file)) return null;
    const db = new DatabaseSync(file, { readOnly: true });
    db.exec("PRAGMA busy_timeout=2000;");
    return db;
}
/** Whether the database has the table: the one check, in the file the Character shares (interest-topic-names.ts, R13). */
export { hasTable };
/** The map's tables are there (made by the Character's first night with a map). */
const hasMap = (db: DatabaseSync | null): db is DatabaseSync => Boolean(db && hasTable(db, "concepts") && hasTable(db, "concept_lines") && hasTable(db, "concept_items"));

function points(db: DatabaseSync): ConceptPoint[] {
    const core = hasTable(db, "concept_core") ? new Set((db.prepare("SELECT concept_id FROM concept_core").all() as Array<{ concept_id: string }>).map((row) => row.concept_id)) : new Set<string>();
    const rows = db.prepare(`SELECT c.id, c.kind, c.name, (SELECT COUNT(*) FROM concept_items i WHERE i.concept_id = c.id) AS items FROM concepts c
        ORDER BY items DESC, c.created_at, c.id LIMIT ?`).all(MAX_POINTS) as Array<{ id: string; kind: string; name: string; items: number }>;
    return rows.map((row) => ({ id: row.id, kind: row.kind, name: row.name, items: Number(row.items), core: core.has(row.id) }));
}

function lines(db: DatabaseSync, shown: ReadonlySet<string>): ConceptMapLine[] {
    const meanings = hasTable(db, "concept_line_meanings");
    const rows = db.prepare(`SELECT l.a, l.b, l.weight${meanings ? ", m.meaning, m.reason" : ""} FROM concept_lines l
        ${meanings ? "LEFT JOIN concept_line_meanings m ON m.a = l.a AND m.b = l.b" : ""} ORDER BY l.weight DESC`).all() as Array<{ a: string; b: string; weight: number; meaning?: string | null; reason?: string | null }>;
    return rows.filter((row) => shown.has(row.a) && shown.has(row.b)).slice(0, MAX_LINES)
        .map((row) => ({ a: row.a, b: row.b, weight: Number(row.weight), meaning: row.meaning ?? null, reason: row.reason ?? null }));
}

/** The map to draw (empty before the Character's first night with a map). */
export function conceptMapView(directory: string, characterId: string): { points: ConceptPoint[]; lines: ConceptMapLine[] } {
    const db = openMap(directory, characterId);
    try {
        if (!hasMap(db)) return { points: [], lines: [] };
        const shown = points(db);
        return { points: shown, lines: lines(db, new Set(shown.map((point) => point.id))) };
    } finally { db?.close(); }
}

const ITEM_TEXT: Record<string, [string, string]> = {
    episodic: ["episodic_memories", "SELECT memory_text AS text FROM episodic_memories WHERE id = ? AND status = 'active'"],
    semantic: ["knowledge_claims", "SELECT r.claim_text AS text FROM knowledge_claims c JOIN knowledge_claim_revisions r ON r.id = c.current_revision_id WHERE c.id = ?"],
    identity: ["acquired_identities", "SELECT statement AS text FROM acquired_identities WHERE id = ?"],
};

/** v0.8.21.1: a person's standings by situation, counted as the Character counts them (partner-standings.ts, the same file there). Nothing for a point that is no person, or before a night has judged a situation. */
function standingsOf(db: DatabaseSync, file: string, conceptId: string): PartnerStanding[] {
    if (!hasTable(db, "recall_situations")) return [];
    const person = db.prepare("SELECT person_id FROM concepts WHERE id = ? AND kind = 'person'").get(conceptId) as { person_id: string | null } | undefined;
    return person?.person_id ? partnerStandings(db, file, person.person_id) : [];
}

/** What hangs on one point (as text; one no longer there is left out), where it was noticed in a conversation, and a person's standings. */
export function conceptDetail(directory: string, characterId: string, conceptId: string): { items: Array<{ kind: string; text: string }>; origins: Array<{ chatId: string; words: string; at: string }>; standings: PartnerStanding[] } {
    const db = openMap(directory, characterId);
    try {
        if (!hasMap(db)) return { items: [], origins: [], standings: [] };
        const hanging = db.prepare("SELECT item_kind, item_id FROM concept_items WHERE concept_id = ? ORDER BY created_at DESC LIMIT ?").all(conceptId, MAX_ITEMS) as Array<{ item_kind: string; item_id: string }>;
        const items = hanging.flatMap((row) => {
            const [table, sql] = ITEM_TEXT[row.item_kind] ?? ["", ""];
            const found = table && hasTable(db, table) ? db.prepare(sql).get(row.item_id) as { text?: string } | undefined : undefined;
            return found?.text ? [{ kind: row.item_kind, text: String(found.text) }] : [];
        });
        const origins = hasTable(db, "concept_origins")
            ? (db.prepare("SELECT chat_id, words, at FROM concept_origins WHERE concept_id = ? ORDER BY at DESC LIMIT 10").all(conceptId) as Array<{ chat_id: string; words: string; at: string }>).map((row) => ({ chatId: row.chat_id, words: row.words, at: row.at }))
            : [];
        return { items, origins, standings: standingsOf(db, memoryFile(directory, characterId), conceptId) };
    } finally { db?.close(); }
}
