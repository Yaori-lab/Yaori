/**
 * v0.8.21.1 (stage 5 of the Semantic Knowledge and research redesign: 17A, only to look at): a Character's views of each kind of
 * situation and the mixes of its replies, as its own memory database holds them (the Character's gestalt-db.ts), read only, while
 * the Character is a book in an edit session.
 * - views: the most settled first (at most 100: the situation, the name and description the Character gave it, or none yet, how
 *   settled it is, in how many replies, and the points of its map that took part in the most of them).
 * - mixes: the newest replies first (at most 100: when, the situation the Character saw, whether it said it then or it was the one
 *   last judged in that chat, and the views mixed into the reply with their shares).
 * A row that is not what the Character stores there is an error that names the database (never an empty list).
 */
import type { DatabaseSync } from "node:sqlite";
import { hasTable, memoryFile, openMap } from "./concept-map-view.ts";
import { toldKind } from "./partner-standings.ts";
import { storedJsonOf, storedObject, storedStringAt } from "./stored-file.ts";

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
