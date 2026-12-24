/**
 * T35 (correction and forgetting): the one place of the rule of a correction of a long-term memory: on what grounds a memory
 * corrects another, which memory it corrects, and which of them the Character uses from then on.
 *
 * Grounds (0.9.12): the night's consolidation reads the conversation record and gives each memory its relation to one existing
 * memory it was shown (memoryRelationRules: new, duplicate, update, correction, contradiction); memoryRelationOf reads the
 * relation and its target from the model's answer (a target it was not shown is no target).
 * Which memory, and which is used (0.9.12, correctionStep; long-term-memory-per-character-db.ts insertBatchMemory records it):
 * an update or a correction is to the current view of the memory it names (when that memory was replaced the same night, the
 * memory that replaced it). The current view is the one whose evidence happened later: the newer memory replaces the older
 * (status 'superseded', with the newer one's id and the kind of the change), never deleted (R27). An update about something that
 * happened before its target does not replace the target: it is kept as the target's earlier view. A correction about something
 * that happened before its target, like a contradiction (the record does not say which is right), supersedes nothing: both stay
 * current, marked unresolved.
 * Use (T205, 0.9.2): when the current memory is recalled, what the Character had understood before it (its earlier views, the
 * newest first) is given with it, marked as earlier. The earlier views are never recalled alone, so recall uses the newer
 * understanding, and the Character can still tell what it had thought before and when that changed.
 * Verifying what was expected on it (T35 part 3, joined to T27): under each earlier view come the expectations the Character said
 * in the replies that view took part in (its recall_firings, in the recalling Character's own store: gestalt_expectations), as its
 * night looked at them: each that went otherwise, with what happened instead, the newest first, and how many held. So after a
 * correction the Character can still see what it expected while it held the earlier view and how that turned out, beside what it
 * understands now. Nothing is changed or removed by it (R27); one not looked at yet, or not clear yet, is not given.
 */
import type { Expectation } from "./gestalt-db.ts";
import type { MemoryReconciliationType } from "./long-term-memory-db.ts";
import type { LongTermMemorySearchResult } from "./long-term-memory-vector-search.ts";
import { promptRecord, type PromptRecord } from "./prompt-trust.ts";
import { formatPromptTimestampLocal } from "./storage.ts";
import { StoredDataError, storedTime } from "./stored-file.ts";
import { storedTimeColumn } from "./stored-column.ts";

/** How a memory was replaced: as the extractor's relation (the only two values its writer stores in superseded_reason). */
export const EARLIER_VIEW_KINDS = ["update", "correction"] as const;
export type EarlierViewKind = typeof EARLIER_VIEW_KINDS[number];

/** The relations a memory the night's model gives can have to an existing memory. */
const MEMORY_RELATIONS: readonly MemoryReconciliationType[] = ["new", "duplicate", "update", "correction", "contradiction"];

/** What each relation means: the grounds on which a memory corrects another, as the night's model is told (facts, not orders: R09). */
export function memoryRelationRules(): string {
    return `If existing ACTIVE memory candidates are supplied, classify each memory's relation as one of ${MEMORY_RELATIONS.join(" / ")}.\n` +
        `duplicate means the same durable fact or same event is already adequately expressed by an existing memory and there is essentially no new information. Mere topical similarity is not duplicate.\n` +
        `update means an existing memory describes a continuing state, plan, preference, judgment, or similar current value and the new record clearly changes that current value. Do not treat a past event itself as an update merely because a later state changed.\n` +
        `correction means the new record clearly corrects an existing memory as mistaken, misunderstood, or misidentified.\n` +
        `contradiction means the new record conflicts with an existing memory but the record does not establish which is correct or which supersedes the other. Do not erase an old memory merely because of conflict.\n` +
        `An update or correction replaces the existing memory as the current understanding; the replaced memory is kept and recalled only together with the one that replaced it. Of two memories, the one whose record happened later is the current understanding.\n` +
        `For duplicate/update/correction/contradiction, targetMemoryId must be exactly one id from the supplied existing ACTIVE memory candidates. Never invent an id. If uncertain, use new.\n`;
}

/** The relation of a memory the model gave and the memory it is to: "new" unless it names one of the candidates it was shown. */
export function memoryRelationOf(item: Record<string, unknown>, candidateIds: ReadonlySet<string>): { reconciliationType: MemoryReconciliationType; targetMemoryId: string | null } {
    const rawRelation = typeof item.relation === "string" ? item.relation.trim().toLowerCase() : "new";
    const relation = MEMORY_RELATIONS.find((one) => one === rawRelation) ?? "new";
    const requestedTarget = typeof item.targetMemoryId === "string" ? item.targetMemoryId.trim() : "";
    const targetMemoryId = requestedTarget && candidateIds.has(requestedTarget) ? requestedTarget : null;
    if (relation === "new" || !targetMemoryId) return { reconciliationType: "new", targetMemoryId: null };
    return { reconciliationType: relation, targetMemoryId };
}

/** The memory a relation is to, as the store has it: its id, when what it says happened, and whether it is still current. */
export type CorrectionTarget = { id: string; occurredAt: string | null; current: boolean };

/** Which of the two memories a step names: the memory being recorded, or the one it is related to. */
export type CorrectionRole = "new" | "target";

/** What recording a memory does (insertBatchMemory): whether it is recorded, which memory the other replaces, which relation is kept. */
export type CorrectionStep = {
    recorded: boolean;
    replaced: { memory: CorrectionRole; by: CorrectionRole; kind: EarlierViewKind } | null;
    relation: { source: CorrectionRole; target: CorrectionRole; type: "updates" | "corrects" | "contradicts" } | null;
};

const RECORDED_ALONE: CorrectionStep = { recorded: true, replaced: null, relation: null };
const CONTRADICTS: CorrectionStep = { recorded: true, replaced: null, relation: { source: "new", target: "target", type: "contradicts" } };

/** R10: a stored time compared; null is an unknown time (no order), anything else unreadable is an error of stored data. */
function timeOf(value: string | null, where: string): number | null {
    if (value === null) return null;
    const problem = storedTime(value, `occurred_at ${JSON.stringify(value)}`); // 0.9.55.6 (R13): the one rule of a time as it is written
    if (problem) throw new StoredDataError(where, problem);
    return Date.parse(value);
}

/** Whether what the new memory says happened before what the target says (false when either time is unknown). */
function happenedBefore(occurredAt: string | null, target: CorrectionTarget, file: string): boolean {
    const newer = timeOf(occurredAt, `${file} (a memory being recorded)`);
    const older = timeOf(target.occurredAt, `${file} episodic_memories ${target.id}`);
    return newer !== null && older !== null && newer < older;
}

/** An update or a correction to its target's current view: the later of the two is the current understanding. */
function replacementStep(kind: EarlierViewKind, occurredAt: string | null, target: CorrectionTarget, file: string): CorrectionStep {
    const type = kind === "update" ? "updates" : "corrects";
    if (!happenedBefore(occurredAt, target, file)) return { recorded: true, replaced: { memory: "target", by: "new", kind }, relation: { source: "new", target: "target", type } };
    // what it says happened before its target: an earlier state is the target's earlier view; an earlier correction is a contradiction
    return kind === "update" ? { recorded: true, replaced: { memory: "new", by: "target", kind }, relation: { source: "target", target: "new", type } } : CONTRADICTS;
}

/**
 * The step of recording a memory with the relation the night's model gave it (`target`: the current view of the memory it named,
 * null when it names none or that memory is no longer in the store; `file`: the database, for an error).
 * A duplicate or a contradiction is of what the target said: when the target was replaced since, it is recorded as a memory of its own.
 */
export function correctionStep(relation: MemoryReconciliationType, target: CorrectionTarget | null, occurredAt: string | null, file: string): CorrectionStep {
    if (!target || relation === "new") return RECORDED_ALONE;
    if (relation === "update" || relation === "correction") return replacementStep(relation, occurredAt, target, file);
    if (!target.current) return RECORDED_ALONE;
    return relation === "duplicate" ? { recorded: false, replaced: null, relation: null } : CONTRADICTS;
}

/** One earlier view of a current memory: the superseded memory, how it was replaced and when the replacing memory happened. */
export type EarlierView = {
    id: string;
    memoryText: string;
    /** When what it says happened (as the superseded memory recorded it). */
    occurredAt: string | null;
    kind: EarlierViewKind;
    /** When the memory that replaced it happened (the newer understanding came then). */
    until: string | null;
    /** T35 part 3: what came of what was expected in the replies it took part in (only when something was looked at). */
    expected?: ExpectedOnView;
};

/** T35 part 3 (T27): what came of the expectations said in the replies an earlier view took part in, as the night looked at them. */
export type ExpectedOnView = {
    /** Those that went otherwise, the newest first: when the reply was, what was expected, what happened instead. */
    otherwise: Array<{ at: string; expected: string; happened: string }>;
    /** How many went as expected. */
    held: number;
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
            occurredAt: storedTimeColumn(row.occurred_at, file, `episodic_memories.occurred_at of ${id}`), // 0.9.55.6 (R10, R13)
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

/**
 * T35 part 3: reads the expectations said in the recalling Character's replies that each memory took part in, by memory id (its own
 * store: the replies are its own; null when it keeps no views). Set once at start (server.ts), as the reader of the earlier views.
 */
export type ExpectationsOfMemoriesReader = (characterId: string, memoryIds: readonly string[]) => Map<string, Expectation[]> | null;
let expectationsReader: ExpectationsOfMemoriesReader | null = null;
export function setExpectationsOfMemoriesReader(read: ExpectationsOfMemoriesReader | null): void { expectationsReader = read; }

/** What is given of an earlier view's expectations: those that went otherwise (the newest first) and how many held; null when neither. */
export function expectedOnView(expectations: readonly Expectation[]): ExpectedOnView | null {
    const otherwise = expectations.filter((one) => one.outcome?.verdict === "otherwise")
        .sort((a, b) => b.utteredAt.localeCompare(a.utteredAt) || a.replyId.localeCompare(b.replyId))
        .map((one) => ({ at: one.utteredAt, expected: one.expect, happened: one.outcome!.happened }));
    const held = expectations.filter((one) => one.outcome?.verdict === "held").length;
    return otherwise.length || held ? { otherwise, held } : null;
}

/** The earlier views found, each with what came of what the recalling Character expected on it (read once for all of them). */
function withExpectedOnViews(found: Map<string, EarlierView[]>, recallingId: string): Map<string, EarlierView[]> {
    const ids = [...new Set([...found.values()].flat().map((view) => view.id))];
    const expectations = expectationsReader && ids.length ? expectationsReader(recallingId, ids) : null;
    if (!expectations?.size) return found;
    const given = new Map<string, EarlierView[]>();
    for (const [key, views] of found) given.set(key, views.map((view) => {
        const expected = expectedOnView(expectations.get(view.id) ?? []);
        return expected ? { ...view, expected } : view;
    }));
    return given;
}

/** The key of a memory among those of several Characters (a memory of the lineage before a Fork is in its own Character's store). */
export const earlierViewKey = (characterId: string, memoryId: string): string => `${characterId}\n${memoryId}`;

/**
 * The earlier views of the memories (each: whose memory and its id), by earlierViewKey; looked up once per Character. Each comes
 * with what the recalling Character (`recallingId`) expected on it (T35 part 3), from its own store, also for a memory of its lineage.
 */
export function earlierViewsFor(memories: ReadonlyArray<{ characterId: string; id: string }>, recallingId: string): Map<string, EarlierView[]> {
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
    return withExpectedOnViews(found, recallingId);
}

/** The recalled memories, each with its earlier views when it has any (`recallingId`: the Character recalling them). */
export function withEarlierViews<T extends LongTermMemorySearchResult>(memories: readonly T[], recallingId: string): T[] {
    const found = earlierViewsFor(memories, recallingId);
    return memories.map((memory) => {
        const views = found.get(earlierViewKey(memory.characterId, memory.id));
        return views?.length ? { ...memory, earlierViews: views } : memory;
    });
}

/**
 * A memory's record with the records of its earlier views right under it, the newest first, each followed by what went otherwise of
 * what was expected on it (the record alone when it has none).
 */
export function withEarlierViewsBelow(record: PromptRecord, earlierViews: readonly EarlierView[] | undefined): PromptRecord {
    if (!earlierViews?.length) return record;
    return [record, ...earlierViews.flatMap((view) => [earlierViewRecord(view), ...(view.expected?.otherwise ?? []).map(otherwiseRecord)])].join("\n") as PromptRecord;
}

/** The record of one earlier view. */
function earlierViewRecord(view: EarlierView): PromptRecord {
    return promptRecord([
        // a fact, not an order (R09): what this record is, and how the newer understanding came
        "EARLIER-VIEW", "your understanding before the EPISODIC item above replaced it", view.kind === "correction" ? "corrected: it had been mistaken or misunderstood" : "updated: things changed",
        `held=${view.occurredAt ? formatPromptTimestampLocal(view.occurredAt) : "unknown time"}`,
        `until=${view.until ? formatPromptTimestampLocal(view.until) : "unknown time"}`,
        // T35 part 3: how many of the expectations said on it went as expected (a fact: R09)
        ...(view.expected?.held ? [`expectations-that-held=${view.expected.held}`] : []),
    ], view.memoryText);
}

/** T35 part 3: one expectation said on the earlier view above that went otherwise, with what happened instead. */
function otherwiseRecord(one: ExpectedOnView["otherwise"][number]): PromptRecord {
    return promptRecord([
        "EXPECTED-ON-EARLIER-VIEW", "what you expected in a reply the EARLIER-VIEW above took part in", "it went otherwise",
        `at=${formatPromptTimestampLocal(one.at)}`,
    ], `expected: ${one.expected}\nhappened instead: ${one.happened}`);
}
