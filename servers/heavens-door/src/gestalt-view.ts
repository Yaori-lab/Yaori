/**
 * v0.8.21.1 (stage 5 of the Semantic Knowledge and research redesign: 17A, only to look at): a Character's views of each kind of
 * situation and the mixes of its replies, as its own memory database holds them (the Character's gestalt-db.ts), read only, while
 * the Character is a book in an edit session.
 * - views: the most settled first (at most 100: the situation, the name and description the Character gave it, or none yet, how
 *   settled it is, in how many replies, and the points of its map that took part in the most of them).
 * - mixes: the newest replies first (at most 100: when, the situation the Character saw, whether it said it then or it was the one
 *   last judged in that chat, and the views mixed into the reply with their shares).
 * A row that is not what the Character stores there is an error that names the database (never an empty list).
 * 0.9.55.6 (T27, the part "trace each view's grounds"): for one view, the replies that made it (the judged situations of its kind
 * that its nights counted, with what each answered and what the Character said) and the expectations brought back to it (held:
 * they strengthened it; otherwise: it was looked at again with them), each the newest first, a page at a time (pages.ts), all of them in turn.
 * The rows are read with the Character's own shapes of them (gestalt-rows.ts, the same file as the Character's: R13).
 */
import type { DatabaseSync } from "node:sqlite";
import { messagesWithTheOneBefore, type RecordedWords } from "./complete-memory.ts";
import { hasTable, memoryFile, openMap } from "./concept-map-view.ts";
import { countedInto, toldKind } from "./partner-standings.ts";
import { StoredDataError, storedJsonOf, storedObject, storedShape, storedStringAt } from "./stored-file.ts";
import { EXPECTATION_ROW, SITUATION_ROW } from "./gestalt-rows.ts";
import { pageOf, type Page } from "./pages.ts";

/** What the window lists: as many rows as a person reads through in one look; the views beyond are the least settled, the mixes the oldest. */
const MAX_VIEWS = 100;
const MAX_MIXES = 100;
/** A view's points shown in its row (those in the most replies first); how many more there are is told. */
const SHOWN_POINTS = 8;

export type ShownSituation = { activity: string; role: string; partner: string };
export type ShownView = ShownSituation & { id: string; name: string | null; description: string | null; strength: number; replies: number;
    points: Array<{ name: string; replies: number }>; morePoints: number };
export type ShownMix = { replyId: string; chatId: string; utteredAt: string; situation: ShownSituation; from: "now" | "before"; views: Array<{ id: string; name: string; share: number }> };

const numberAt = (object: Record<string, unknown>, key: string): number => {
    if (typeof object[key] !== "number" || !Number.isFinite(object[key])) throw new Error(`"${key}" is not a number`);
    return object[key];
};
const listAt = (object: Record<string, unknown>, key: string): Array<Record<string, unknown>> => {
    if (!Array.isArray(object[key])) throw new Error(`"${key}" is not a list`);
    return (object[key] as unknown[]).map(storedObject);
};
const textAt = (object: Record<string, unknown>, key: string): string => {
    const text = storedStringAt(object, key);
    if (text === undefined) throw new Error(`"${key}" is missing`);
    return text;
};
/** A text the Character stores as null until it has given it (a view's name and description): the key is always there. */
const textOrNoneAt = (object: Record<string, unknown>, key: string): string | null => object[key] === null ? null : textAt(object, key);

/** A stored view (gestalt_views.data_json) as the window shows it. */
function shownView(value: unknown): ShownView {
    const view = storedObject(value);
    const points = listAt(view, "points").map((point) => ({ name: textAt(point, "name"), replies: numberAt(point, "replies") }));
    return { activity: textAt(view, "activity"), role: textAt(view, "role"), partner: textAt(view, "partner"), id: textAt(view, "id"), name: textOrNoneAt(view, "name"), description: textOrNoneAt(view, "description"),
        strength: numberAt(view, "strength"), replies: numberAt(view, "replies"), points: points.slice(0, SHOWN_POINTS), morePoints: Math.max(0, points.length - SHOWN_POINTS) };
}

/** A stored mix (gestalt_mixes.data_json) as the window shows it. */
function shownMix(row: { reply_id: string; chat_id: string; uttered_at: string }, value: unknown): ShownMix {
    const mix = storedObject(value);
    if (mix.from !== "now" && mix.from !== "before") throw new Error('"from" is neither "now" nor "before"');
    return { replyId: row.reply_id, chatId: row.chat_id, utteredAt: row.uttered_at, situation: toldKind(mix.situation), from: mix.from,
        views: listAt(mix, "views").map((view) => ({ id: textAt(view, "id"), name: textAt(view, "name"), share: numberAt(view, "share") })) };
}

function views(db: DatabaseSync, file: string): ShownView[] {
    if (!hasTable(db, "gestalt_views")) return [];
    return (db.prepare("SELECT data_json FROM gestalt_views").all() as Array<{ data_json: string }>)
        .map((row) => storedJsonOf(row.data_json, `${file} (gestalt_views)`, shownView))
        .sort((a, b) => b.strength - a.strength || b.replies - a.replies || a.id.localeCompare(b.id)).slice(0, MAX_VIEWS);
}

function mixes(db: DatabaseSync, file: string): ShownMix[] {
    if (!hasTable(db, "gestalt_mixes")) return [];
    return (db.prepare("SELECT reply_id, chat_id, uttered_at, data_json FROM gestalt_mixes ORDER BY uttered_at DESC, reply_id DESC LIMIT ?").all(MAX_MIXES) as Array<{ reply_id: string; chat_id: string; uttered_at: string; data_json: string }>)
        .map((row) => storedJsonOf(row.data_json, `${file} (gestalt_mixes ${row.reply_id})`, (value) => shownMix(row, value)));
}

/** The views and the mixes to show (both empty before the Character's first night with views). */
export function gestaltView(directory: string, characterId: string): { views: ShownView[]; mixes: ShownMix[] } {
    const db = openMap(directory, characterId);
    try {
        if (!db) return { views: [], mixes: [] };
        const file = memoryFile(directory, characterId);
        return { views: views(db, file), mixes: mixes(db, file) };
    } finally { db?.close(); }
}

/** 0.9.55.6: a reply that made a view: when, where it was, the topic, what was within (each as the Character told it, or ""), the message just before it in its chat (what it answered; none: it was the first) and its words (null: not in the record, as when deleted in Heaven's Door). */
export type ShownGround = { replyId: string; chatId: string; utteredAt: string; place: string; topic: string; inner: string;
    before: RecordedWords | null; reply: RecordedWords | null };
/** 0.9.55.6: an expectation brought back to a view: what was expected, how it went (held: it strengthened the view; otherwise: what happened, and the view was looked at again with it), when it was looked at and when brought back. */
export type ShownExpectation = { replyId: string; chatId: string; utteredAt: string; expect: string; verdict: "held" | "otherwise"; happened: string; checkedAt: string; broughtAt: string };

/** A judged situation as the Character's night writes it (the parts read here; its shape: gestalt-rows.ts SITUATION_ROW). */
type StoredSituation = { replyId: string; chatId: string; utteredAt: string; partnerId: string | null; activity?: string; role?: string; partner?: string; place?: string; topic?: string; inner?: string; judgedAt: string };
const STORED_SITUATION = storedShape<StoredSituation>(SITUATION_ROW);
/** An expectation as the Character keeps it (the parts read here; its shape: gestalt-rows.ts EXPECTATION_ROW). */
type StoredExpectation = { replyId: string; chatId: string; utteredAt: string; expect: string;
    outcome: { verdict: "held" | "otherwise" | "unclear"; happened: string; checkedAt: string } | null; revisited: { at: string; views: string[] } | null };
const STORED_EXPECTATION = storedShape<StoredExpectation>(EXPECTATION_ROW);

/** The view with this id: its key, as the Character keeps it with the view (partner-standings.ts viewSignatureOf; null: there is no such view; one that is no text is an error naming the database and the view). */
function viewSignature(db: DatabaseSync, file: string, viewId: string): string | null {
    if (!hasTable(db, "gestalt_views")) return null;
    const row = db.prepare("SELECT signature FROM gestalt_views WHERE id = ?").get(viewId) as { signature: unknown } | undefined;
    return row ? columnText(row.signature, `${file} (gestalt_views ${viewId})`, "signature") : null;
}

/** The keys of every view kept (partner-standings.ts countedKeyOf: a view set apart by the update holds the replies judged up to its bound; each no text: an error naming the database and the view). */
function viewKeys(db: DatabaseSync, file: string): string[] {
    return (db.prepare("SELECT id, signature FROM gestalt_views").all() as Array<{ id: string; signature: unknown }>)
        .map((row) => columnText(row.signature, `${file} (gestalt_views ${row.id})`, "signature"));
}

/** A column of a row of the Character's database that it keeps as a text; anything else (a BLOB, a number) is an error naming the database and the row (R10). */
function columnText(value: unknown, where: string, column: string): string {
    if (typeof value !== "string") throw new StoredDataError(where, `"${column}" is not a text`);
    return value;
}

/**
 * How far the view's nights have counted (gestalt_meta views_through: the last judged_at countReplies took; undefined: no night has
 * counted yet). The Character makes gestalt_meta with gestalt_views, so a database without it, or a value that is no text, is an
 * error naming the database and the row (R10), never a comparison that takes every situation for counted.
 */
function viewsThrough(db: DatabaseSync, file: string): string | undefined {
    const where = `${file} (gestalt_meta views_through)`;
    if (!hasTable(db, "gestalt_meta")) throw new StoredDataError(where, "there is no gestalt_meta");
    const row = db.prepare("SELECT value FROM gestalt_meta WHERE key = 'views_through'").get() as { value: unknown } | undefined;
    return row ? columnText(row.value, where, "value") : undefined;
}

/** A reply's words and the message before them, as the record has them (not there: neither). */
const recordedOf = (found: { before: RecordedWords | null; message: RecordedWords } | undefined): Pick<ShownGround, "before" | "reply"> => (found ? { before: found.before, reply: found.message } : { before: null, reply: null });

/** The words of the replies of a page and of the message before each, from their chats' records (one opening of the index for each chat). */
function wordsOf(directory: string, situations: readonly StoredSituation[]): Map<string, { before: RecordedWords | null; message: RecordedWords }> {
    const byChat = new Map<string, string[]>();
    for (const one of situations) {
        const ids = byChat.get(one.chatId);
        if (ids) ids.push(one.replyId); else byChat.set(one.chatId, [one.replyId]);
    }
    const words = new Map<string, { before: RecordedWords | null; message: RecordedWords }>();
    for (const [chatId, ids] of byChat) for (const [id, found] of messagesWithTheOneBefore(directory, chatId, ids)) words.set(id, found);
    return words;
}

/** Opens the Character's database for one view; `read` is given it, its file and the view's kind (no database or no such view: null). */
function forView<T>(directory: string, characterId: string, viewId: string, read: (db: DatabaseSync, file: string, signature: string) => T): T | null {
    const db = openMap(directory, characterId);
    try {
        const file = memoryFile(directory, characterId);
        const signature = db ? viewSignature(db, file, viewId) : null;
        return db && signature !== null ? read(db, file, signature) : null;
    } finally { db?.close(); }
}

/**
 * 0.9.55.6: the replies that made a view, the newest first: the situations judged of its kind (0.9.55.7, A556-01: those counted into
 * its key, as the Character counts them: partner-standings.ts countedInto; a view of a standing, the replies to its person only;
 * the audit of 0.9.55.7, A557-01: not those judged up to the bound of a view of its kind the update set apart, which hold them)
 * that its nights have counted (judged up to gestalt_meta views_through), each with its words and the message before them in its
 * chat's record (the reply's trace is gone once its night judged it). Null: no such view.
 */
export function viewGrounds(directory: string, characterId: string, viewId: string, page: unknown): Page<ShownGround> | null {
    return forView(directory, characterId, viewId, (db, file, signature) => {
        const through = viewsThrough(db, file);
        if (through === undefined || !hasTable(db, "recall_situations")) return pageOf([], page);
        const rows = db.prepare("SELECT reply_id, data_json FROM recall_situations WHERE judged_at <= ? ORDER BY uttered_at DESC, reply_id DESC").all(through) as Array<{ reply_id: string; data_json: string }>;
        const keys = viewKeys(db, file);
        const made = rows.map((row) => storedJsonOf(row.data_json, `${file} (recall_situations ${row.reply_id})`, STORED_SITUATION)).filter((situation) => countedInto(signature, situation, keys));
        const shown = pageOf(made, page), words = wordsOf(directory, shown.items);
        return { ...shown, items: shown.items.map((one) => ({ replyId: one.replyId, chatId: one.chatId, utteredAt: one.utteredAt,
            place: one.place ?? "", topic: one.topic ?? "", inner: one.inner ?? "", ...recordedOf(words.get(one.replyId)) })) };
    });
}

/** An expectation brought back to a view as the window shows it; one brought back without holding or going otherwise is not what the Character keeps. */
function shownExpectation(expectation: StoredExpectation, revisited: { at: string }): ShownExpectation {
    const outcome = expectation.outcome;
    if (!outcome || outcome.verdict === "unclear") throw new Error('"revisited" is there without "held" or "otherwise"');
    return { replyId: expectation.replyId, chatId: expectation.chatId, utteredAt: expectation.utteredAt, expect: expectation.expect,
        verdict: outcome.verdict, happened: outcome.happened, checkedAt: outcome.checkedAt, broughtAt: revisited.at };
}

/** 0.9.55.6: the expectations brought back to a view (held: they bore it out, a view strengthened by them once a night; otherwise: it was looked at again with them), the newest first. Null: no such view. */
export function viewExpectations(directory: string, characterId: string, viewId: string, page: unknown): Page<ShownExpectation> | null {
    return forView(directory, characterId, viewId, (db, file) => {
        if (!hasTable(db, "gestalt_expectations")) return pageOf([], page);
        const rows = db.prepare("SELECT reply_id, data_json FROM gestalt_expectations ORDER BY uttered_at DESC, reply_id DESC").all() as Array<{ reply_id: string; data_json: string }>;
        const brought = rows.flatMap((row) => storedJsonOf(row.data_json, `${file} (gestalt_expectations ${row.reply_id})`, (value) => {
            const expectation = STORED_EXPECTATION(value);
            return expectation.revisited?.views.includes(viewId) ? [shownExpectation(expectation, expectation.revisited)] : [];
        }));
        return pageOf(brought, page);
    });
}
