/**
 * 0.9.45 (T47, the second part): the topics a Character gave its interests (Active Context), as its own memory database holds
 * them, read only, while the Character is a book in an edit session. Nothing here is kept a second time (R07): the names are the
 * rows of interest_topic_names (interest-topic-names.ts, the same file in the Character), the interests now are the selections of
 * the Active Context it last saved (active_context_latest), the texts of the others are those of their long-term memories.
 * - topics: one for each topic (names with the same key are one), those with interests now first, then the one named last first:
 *   its name (as it was last given), how many of its interests are in the Active Context now and how many it put under it, and
 *   the texts of its interests (those now first, then the one named last first); an interest whose text cannot be read now (a
 *   topic of a conversation that is no longer in the Active Context, a memory no longer active) is only counted.
 * - unnamed: the texts of the interests now that have no topic.
 * A row that is not what the Character stores there is an error that names the database and the row (never an empty list).
 */
import type { DatabaseSync } from "node:sqlite";
import { hasTable, memoryFile, openMap } from "./concept-map-view.ts";
import { storedNamingsIn, topicKey, topicName, type TopicNaming } from "./interest-topic-names.ts";
import { StoredDataError, storedJsonOf, storedProblem, storedShape } from "./stored-file.ts";
import { ACTIVE_CONTEXT_TABLE } from "./active-context-owner.ts"; // the table's name, written once

export type ShownTopic = { topic: string; now: number; items: number; texts: Array<{ text: string; now: boolean }>; unread: number; namedAt: string };
type Selection = { key: string; text: string; topic?: string };

/** A topic as the Character keeps it on a selection: a name as it gives one (interest-topic-names.ts). */
const keptTopic = (value: unknown, where: string): string | null => (topicName(value) === value ? null : storedProblem(where, "not a topic name"));
const nonEmpty = (value: unknown, where: string): string | null => (typeof value === "string" && value ? null : storedProblem(where, "not a key"));
/** The parts of a saved Active Context the window shows: its selections' keys, texts and topics. */
const savedSelections = storedShape<{ result: { selections: Selection[] } }>({ result: { selections: [{ key: nonEmpty, text: "string", "topic?": keptTopic }] } });

/** The interests of the Active Context the Character last saved (none when it saved none). */
function selectionsNow(db: DatabaseSync, file: string): Selection[] {
    if (!hasTable(db, ACTIVE_CONTEXT_TABLE)) return [];
    const row = db.prepare(`SELECT payload FROM ${ACTIVE_CONTEXT_TABLE} WHERE singleton = 1`).get() as { payload: unknown } | undefined;
    if (!row) return [];
    if (typeof row.payload !== "string") throw new StoredDataError(`${file} (${ACTIVE_CONTEXT_TABLE})`, "the payload is not a text");
    return storedJsonOf(row.payload, `${file} (${ACTIVE_CONTEXT_TABLE})`, savedSelections).result.selections;
}

/** The texts of the Character's active long-term memories among these interests' keys ("long:<id>"), by key (one no longer there or no longer active has none; a text that is no text is an error naming the row). */
function longTexts(db: DatabaseSync, file: string, keys: readonly string[]): Map<string, string> {
    const ids = keys.filter((key) => key.startsWith("long:")).map((key) => key.slice("long:".length));
    if (!ids.length || !hasTable(db, "episodic_memories")) return new Map();
    const read = db.prepare("SELECT memory_text AS text FROM episodic_memories WHERE id = ? AND status = 'active'");
    const texts = new Map<string, string>();
    for (const id of ids) {
        const found = read.get(id) as { text: unknown } | undefined;
        if (!found) continue;
        if (typeof found.text !== "string") throw new StoredDataError(`${file} (episodic_memories ${id})`, "the memory_text is not a text");
        texts.set(`long:${id}`, found.text);
    }
    return texts;
}

/** Each interest's last naming (its topic now), the one named last first. */
function lastNamings(namings: readonly TopicNaming[]): TopicNaming[] {
    const last = new Map<string, TopicNaming>();
    for (const naming of namings) { last.delete(naming.itemKey); last.set(naming.itemKey, naming); }
    return [...last.values()].reverse();
}

/**
 * A topic of the window from its interests (the topic now of each: a selection's, else its last naming), those now first, then
 * the one named last first; its name is the one given last (of its interests, the one named last; the first of those now when
 * two were named at once).
 */
function shownTopic(items: ReadonlyArray<{ key: string; topic: string; namedAt: string; now: boolean }>, texts: ReadonlyMap<string, string>): ShownTopic {
    const ordered = [...items].sort((a, b) => Number(b.now) - Number(a.now) || b.namedAt.localeCompare(a.namedAt));
    const named = ordered.reduce((last, item) => item.namedAt > last.namedAt ? item : last);
    const shown = ordered.flatMap((item) => texts.has(item.key) ? [{ text: texts.get(item.key)!, now: item.now }] : []);
    return { topic: named.topic, now: items.filter((item) => item.now).length, items: items.length, texts: shown, unread: items.length - shown.length, namedAt: named.namedAt };
}

/** When an interest now with a topic was named: its row of the names (the Character writes both in one transaction); none is an error naming the row. */
function namedAtOf(savedAt: ReadonlyMap<string, string>, key: string, file: string): string {
    const namedAt = savedAt.get(key);
    if (namedAt === undefined) throw new StoredDataError(`${file} (${ACTIVE_CONTEXT_TABLE} ${key})`, "a topic with no row of interest_topic_names");
    return namedAt;
}

/** The topics and the unnamed interests now, read from the database (see the head of the file). */
function topicsIn(db: DatabaseSync, file: string, characterId: string): { topics: ShownTopic[]; unnamed: string[] } {
    const selections = selectionsNow(db, file), named = lastNamings(storedNamingsIn(db, characterId));
    const now = new Map(selections.map((item) => [item.key, item]));
    const texts = new Map([...longTexts(db, file, named.map((naming) => naming.itemKey)), ...selections.map((item) => [item.key, item.text] as const)]);
    const byTopic = new Map<string, Array<{ key: string; topic: string; namedAt: string; now: boolean }>>();
    const savedAt = new Map(named.map((naming) => [naming.itemKey, naming.namedAt]));
    const items = [...selections.filter((item) => item.topic).map((item) => ({ key: item.key, topic: item.topic!, namedAt: namedAtOf(savedAt, item.key, file), now: true })),
        ...named.filter((naming) => !now.has(naming.itemKey)).map((naming) => ({ key: naming.itemKey, topic: naming.topic, namedAt: naming.namedAt, now: false }))];
    for (const item of items) {
        const key = topicKey(item.topic);
        if (!byTopic.has(key)) byTopic.set(key, []);
        byTopic.get(key)!.push(item);
    }
    const topics = [...byTopic.values()].map((group) => shownTopic(group, texts))
        .sort((a, b) => Number(b.now > 0) - Number(a.now > 0) || b.namedAt.localeCompare(a.namedAt));
    return { topics, unnamed: selections.filter((item) => !item.topic).map((item) => item.text) };
}

/** The window's answer (both empty before the Character named any topic or saved any interest). */
export function interestTopicsView(directory: string, characterId: string): { topics: ShownTopic[]; unnamed: string[] } {
    const db = openMap(directory, characterId);
    try { return db ? topicsIn(db, memoryFile(directory, characterId), characterId) : { topics: [], unnamed: [] }; }
    finally { db?.close(); }
}
