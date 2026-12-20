/**
 * T35 (correction and forgetting, part 1: correction): the one place of what a correction of a long-term memory means when the
 * Character remembers.
 *
 * A newer memory that updates or corrects an older one (the night's consolidation decides it from the conversation: the
 * extractor's relation "update" or "correction", long-term-memory-per-character-db.ts insertBatchMemory) becomes the current
 * memory; the older one is kept as it was (status 'superseded', with the newer one's id and the kind of the change), never
 * deleted (R27). What this module adds: when the current memory is recalled, what the Character had understood before it
 * (its earlier views, the newest first) is given with it, marked as earlier. The earlier views are never recalled alone, so
 * recall uses the newer understanding, and the Character can still tell what it had thought before and when that changed.
 * A contradiction (the record does not say which is right) supersedes nothing: both stay current, marked unresolved.
 */
import type { LongTermMemorySearchResult } from "./long-term-memory-vector-search.ts";
import { promptRecord, type PromptRecord } from "./prompt-trust.ts";
import { formatPromptTimestampLocal } from "./storage.ts";
import { StoredDataError } from "./stored-file.ts";

/** How a memory was replaced: as the extractor's relation (the only two values its writer stores in superseded_reason). */
export const EARLIER_VIEW_KINDS = ["update", "correction"] as const;
export type EarlierViewKind = typeof EARLIER_VIEW_KINDS[number];

/** One earlier view of a current memory: the superseded memory, how it was replaced and when the replacing memory happened. */
export type EarlierView = {
    id: string;
    memoryText: string;
    /** When what it says happened (as the superseded memory recorded it). */
    occurredAt: string | null;
    kind: EarlierViewKind;
    /** When the memory that replaced it happened (the newer understanding came then). */
    until: string | null;
};

/** A row of the chain query (CharacterEpisodicMemoryDatabase.earlierViews). */
export type EarlierViewRow = Record<string, unknown>;

/** The SQL of the chains: every superseded memory reached back from each current id, with how and by what it was replaced. */
export function earlierViewChainSql(count: number): string {
    const placeholders = Array.from({ length: count }, () => "?").join(",");
    return `WITH RECURSIVE chain(current_id, id, depth) AS (
            SELECT m.superseded_by_id, m.id, 1 FROM episodic_memories m WHERE m.status='superseded' AND m.superseded_by_id IN (${placeholders})
            UNION ALL
            SELECT chain.current_id, m.id, chain.depth + 1 FROM episodic_memories m JOIN chain ON m.superseded_by_id = chain.id WHERE m.status='superseded'
        )
        SELECT chain.current_id, chain.depth, m.id, m.memory_text, m.occurred_at, m.superseded_reason, newer.occurred_at AS until
        FROM chain JOIN episodic_memories m ON m.id = chain.id JOIN episodic_memories newer ON newer.id = m.superseded_by_id
        ORDER BY chain.current_id, chain.depth, m.occurred_at DESC, m.id`;
}

/** R10: the stored kind of a replacement; any other value is an error of stored data, never a guess. */
function storedKind(held: unknown, where: string): EarlierViewKind {
    const kind = EARLIER_VIEW_KINDS.find((one) => one === held);
    if (!kind) throw new StoredDataError(where, `superseded_reason ${JSON.stringify(held)} is not one of ${EARLIER_VIEW_KINDS.join(", ")}`);
    return kind;
}

/** The rows of earlierViewChainSql as each current id's earlier views, the newest first (`file`: the database, for the error). */
export function earlierViewsOfRows(rows: readonly EarlierViewRow[], file: string): Map<string, EarlierView[]> {
    const views = new Map<string, EarlierView[]>();
    for (const row of rows) {
        const id = String(row.id);
        const view: EarlierView = {
            id, memoryText: String(row.memory_text),
            occurredAt: row.occurred_at == null ? null : String(row.occurred_at),
            kind: storedKind(row.superseded_reason, `${file} episodic_memories ${id}`),
            until: row.until == null ? null : String(row.until),
        };
        const currentId = String(row.current_id);
        const list = views.get(currentId);
        if (list) list.push(view); else views.set(currentId, [view]);
    }
    return views;
}

/** Reads the earlier views of the Character's memories (null: that Character's long-term memory is not here). */
export type EarlierViewReader = (characterId: string, memoryIds: readonly string[]) => Map<string, EarlierView[]> | null;
let reader: EarlierViewReader | null = null;

/** Set once at start (server.ts initializeLongTermMemory), as the other readers of the store. */
export function setEarlierViewReader(read: EarlierViewReader | null): void { reader = read; }

/** The key of a memory among those of several Characters (a memory of the lineage before a Fork is in its own Character's store). */
export const earlierViewKey = (characterId: string, memoryId: string): string => `${characterId}\n${memoryId}`;

/** The earlier views of the memories (each: whose memory and its id), by earlierViewKey; looked up once per Character. */
export function earlierViewsFor(memories: ReadonlyArray<{ characterId: string; id: string }>): Map<string, EarlierView[]> {
    const found = new Map<string, EarlierView[]>();
    if (!reader || memories.length === 0) return found;
    const byCharacter = new Map<string, string[]>();
    for (const memory of memories) {
        const ids = byCharacter.get(memory.characterId);
        if (ids) ids.push(memory.id); else byCharacter.set(memory.characterId, [memory.id]);
    }
    for (const [characterId, ids] of byCharacter) {
        const views = reader(characterId, ids);
        if (views) for (const [id, list] of views) found.set(earlierViewKey(characterId, id), list);
    }
    return found;
}

/** The recalled memories, each with its earlier views when it has any. */
export function withEarlierViews<T extends LongTermMemorySearchResult>(memories: readonly T[]): T[] {
    const found = earlierViewsFor(memories);
    return memories.map((memory) => {
        const views = found.get(earlierViewKey(memory.characterId, memory.id));
        return views?.length ? { ...memory, earlierViews: views } : memory;
    });
}

/** A memory's record with the records of its earlier views right under it, the newest first (the record alone when it has none). */
export function withEarlierViewsBelow(record: PromptRecord, earlierViews: readonly EarlierView[] | undefined): PromptRecord {
    if (!earlierViews?.length) return record;
    return [record, ...earlierViews.map(earlierViewRecord)].join("\n") as PromptRecord;
}

/** The record of one earlier view. */
function earlierViewRecord(view: EarlierView): PromptRecord {
    return promptRecord([
        // a fact, not an order (R09): what this record is, and how the newer understanding came
        "EARLIER-VIEW", "your understanding before the EPISODIC item above replaced it", view.kind === "correction" ? "corrected: it had been mistaken or misunderstood" : "updated: things changed",
        `held=${view.occurredAt ? formatPromptTimestampLocal(view.occurredAt) : "unknown time"}`,
        `until=${view.until ? formatPromptTimestampLocal(view.until) : "unknown time"}`,
    ], view.memoryText);
}
