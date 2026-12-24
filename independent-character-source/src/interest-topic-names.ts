/**
 * T47: the topic names a Character gives its interests, as its memory database keeps them. The same file in the Character
 * (perception.ts, active-context-persistence.ts: what it names, keeps and is given back) and in Heaven's Door (the window of its
 * interests' topics, read only), so that both read a name and a row in one way (integration-tests: shared-files-v0.8.16.1).
 * - a topic name: a label of a few words, on one line, trimmed, 60 characters at most (longer is cut when it is given);
 * - two names are the same topic when their keys are (the same words, ignoring case, width and spacing);
 * - interest_topic_names: one row each time an interest is given a name it did not have (never changed or deleted); an
 *   interest's topic is the name of its last row. A row that is not as the Character writes it is an error that names the row
 *   (R10: never left out, never read as something else).
 */
import type { DatabaseSync } from "node:sqlite";
import { situationKey } from "./partner-standings.ts";
import { StoredDataError, storedTime } from "./stored-file.ts";

/** A topic name is a label of a few words (as a view's name): longer is cut. */
export const TOPIC_NAME_CHARS = 60;

/** How two topic names are compared (the same words, ignoring case, width and spacing). */
export function topicKey(topic: string | null | undefined): string {
    return situationKey(topic ?? "");
}

/** A topic name as the Character gave it: trimmed, on one line, a few words; null when there is none. */
export function topicName(value: unknown): string | null {
    if (typeof value !== "string") return null;
    const name = value.replace(/\s+/gu, " ").trim();
    return name ? Array.from(name).slice(0, TOPIC_NAME_CHARS).join("") : null;
}

/** The table of the names, in the Character's memory database. */
export const TOPIC_TABLE = "interest_topic_names";

/** A name the Character gave one of its interests, and when. */
export type TopicNaming = { itemKey: string; topic: string; namedAt: string };

/** A row of the names as it is kept (the reason is thrown: an error of stored data that names the row). */
function keptTopicNaming(row: Record<string, unknown>, characterId: string): TopicNaming {
    const where = `${TOPIC_TABLE} row ${String(row.seq)} of ${characterId}`;
    if (!Number.isSafeInteger(row.seq)) throw new StoredDataError(where, "no row number");
    if (typeof row.item_key !== "string" || !row.item_key) throw new StoredDataError(where, "no interest key");
    if (typeof row.topic !== "string" || topicName(row.topic) !== row.topic) throw new StoredDataError(where, "not a topic name");
    const notTime = storedTime(row.named_at, ""); // 0.9.55.6 (R13): a time as it is written, by the one rule
    if (notTime) throw new StoredDataError(where, notTime);
    return { itemKey: row.item_key, topic: row.topic, namedAt: row.named_at as string };
}

/** Whether a Character's database has the table (the one check of the Character's and Heaven's Door's readers of its tables, R13: this file is in both). */
export function hasTable(db: DatabaseSync, table: string): boolean {
    return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table));
}

/** The names kept in the Character's database, in the order they were given (none when there is no table); a row of another shape is an error. */
export function storedNamingsIn(db: DatabaseSync, characterId: string): TopicNaming[] {
    if (!hasTable(db, TOPIC_TABLE)) return [];
    const rows = db.prepare(`SELECT seq,item_key,topic,named_at FROM ${TOPIC_TABLE} ORDER BY seq`).all() as Array<Record<string, unknown>>;
    return rows.map((row) => keptTopicNaming(row, characterId));
}
