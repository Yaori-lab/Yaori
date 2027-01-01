import { RECALL_SIMILARITY_FLOOR, withinRecallFloor } from "./recall-floor.ts";
import { cachedSparseRanking, embedSparseQueries, rankStoredByKey, sparseKeyFloor, sparseKeyScope, sparseKeysOf, sparseRankingKey, sparseSlot, type SparseKey, type SparseQuery } from "./sparse-embedding.ts";
import { EMBEDDING_INPUT_MAX_CHARS, type EmbeddingClient } from "./embedding-client.ts";
import { researchCoversStimulus, interestProposalTrace, validStoredResearchInterest, withResearchInterestContext, type ResearchCausality, type ResearchInterestProposal } from "./research-interest-state.ts";
import { activeContextLlmEnabled, resolveCognitionProfile, resolveResearchThreshold, type EffectiveCognition } from "./cognition.ts";
import {
    type ActiveContextDomainWeighterLike,
    type ActiveContextDomainWeighting,
} from "./active-context-domain.ts";
import { CHARACTERS, loadedCharacterConfig } from "./character.ts";
import { lineageCharacterIds, lineagePeerName, sharedPreForkCutoff } from "./config.ts";
import { ACTIVE_CONTEXT_HALF_LIFE_MS, ACTIVE_CONTEXT_NORMAL_DECAY_MS, ACTIVE_CONTEXT_RECENT_FLOOR,
    clamp01, persistenceFromTrace, type ActiveContextActivationStoreLike, type ActiveContextActivationTrace, type ActiveContextLayer } from "./active-context-state.ts";
import type { ResearchActiveContextSnapshot } from "./research-active-context.ts";
import type { LongTermMemoryWriteStore } from "./long-term-memory-write-store.ts";
import { createLlmTelemetryRequestId } from "./llm-call-telemetry.ts";
import type { LongTermMemoryFallbackSearch, RecallFallbackMode } from "./long-term-memory-fallback-search.ts";
import { LongTermMemoryVectorSearch, fuseMemoryLists, type LongTermMemoryQueryVector, type LongTermMemorySearchResult } from "./long-term-memory-vector-search.ts";
import type { RecentActiveContextCandidate } from "./recent-episodic-memory.ts";
import { formatPromptTimestampLocal, storedSpeakerName } from "./storage.ts";
import type { CharacterId, ChatId, StoredMessage } from "./types.ts";
import { recallWordingForChat, type RecallWording } from "./recall-language.ts";
import { associatedMemoryIds, associationSteps } from "./concept-map.ts"; // v0.8.19.233
import { memoryFadings } from "./recall-firing.ts"; // T35
import { promptRecord, promptRecordHeader, recordsBlock, type PromptRecord } from "./prompt-trust.ts";
import { earlierViewKey, earlierViewsFor, withEarlierViewsBelow } from "./memory-correction.ts"; // T35
import { topicBlocks, topicKey } from "./perception.ts";
import { guidesUsers } from "./rag-guide.ts"; // T348

const RECALL_QUERY_MESSAGES = 6;
export const RECALL_QUERY_MAX_CHARS = EMBEDDING_INPUT_MAX_CHARS; // v0.8.22.83 (R13): the one length
export const RECALL_QUERY_RETRY_CHARS = 3000;
export { ACTIVE_CONTEXT_HALF_LIFE_MS, ACTIVE_CONTEXT_NORMAL_DECAY_MS, ACTIVE_CONTEXT_RECENT_FLOOR,
    persistenceFromTrace } from "./active-context-state.ts";
export const MIN_ACTIVE_ACTIVATION = ACTIVE_CONTEXT_RECENT_FLOOR;

const RECALL_CANDIDATE_MULTIPLIER = 4;
const RECALL_CANDIDATE_MINIMUM = 12;
const RELEVANCE_WEIGHT = 0.80;
const IMPORTANCE_WEIGHT = 0.20;
const REACTIVATION_EPSILON = 1e-6;

export type PreparedRecallQuery = {
    text: string;
    vector: LongTermMemoryQueryVector | null;
    /** v0.8.15.143: the query's weights by each sparse model in use (none: no sparse model, or each failed). */
    sparse?: SparseQuery[];
};

/** v0.8.15.142: "vector+lexical" when both the Embedding models and BM25 gave memories (put together by rank). */
export type RecallSource = "none" | "vector" | RecallFallbackMode | "vector+lexical";

export type ActiveContextSelection = {
    key: string;
    layer: ActiveContextLayer;
    relevance: number;
    importance: number;
    persistence: number;
    stimulus: number;
    activation: number;
    reactivated: boolean;
    /** Human-readable memory/topic text for diagnostics and Speaker Selector preview. */
    text: string;
    /** v0.5.7 human-attention share after source-aware LLM balancing. */
    attentionWeight?: number;
    /** T47: the short name of the topic the Character puts this interest under (none named yet: left out). */
    topic?: string;
};

export type ActiveContextResult = {
    /** Base formatting retained for replacing only the generated interest annotation. */
    interestBaseContent?: string | null;
    /** Read-only research projection; never a stimulus or a second persisted attention store. */
    researchSnapshot?: ResearchActiveContextSnapshot;
    content: string | null;
    activeChunks: number;
    focusChunks: number;
    episodicChunks: number;
    recentChunks: number;
    longChunks: number;
    candidateCount: number;
    recallSource: RecallSource;
    selections: ActiveContextSelection[];
};

/** v0.8.19.233 (from retrieveLongMemoryCandidates, rule B): what one long-term recall searches with and within. */
type RecallScope = {
    preparedQuery: PreparedRecallQuery;
    excludeIds: ReadonlySet<string>;
    candidateLimit: number;
    searchCharacterIds: readonly CharacterId[];
    shared: (memory: LongTermMemorySearchResult) => boolean;
};

/** v0.8.19.233 (from retrieveLongMemoryCandidates, rule B): which kinds of search gave the memories. */
function recallSourceOf(vectorLists: number, lexicalFound: number, lexicalRan: boolean): RecallSource {
    if (vectorLists > 0 && lexicalFound > 0) return "vector+lexical";
    if (vectorLists > 0) return "vector";
    return lexicalRan ? "lexical" : "none";
}

export type RetrievedLongMemory = {
    memories: LongTermMemorySearchResult[];
    recallSource: RecallSource;
};

type VectorSearchLike = Pick<LongTermMemoryVectorSearch, "enabled" | "embedQuery" | "searchWithVector"> & Partial<Pick<LongTermMemoryVectorSearch, "searchEachModel">>;
type FallbackSearchLike = Pick<LongTermMemoryFallbackSearch, "enabled" | "preferredMode" | "search"> & {
    searchLexical?: (characterId: string, queryText: string, limit?: number) => LongTermMemorySearchResult[] | Promise<LongTermMemorySearchResult[]>;
};

type LongCandidate = {
    key: string;
    layer: "long";
    id: string;
    ownerCharacterId: string;
    text: string;
    occurredAt: string | null;
    importance: number;
    relevance: number;
    hasUnresolvedConflict: boolean;
    sourceMessageStartId: string | null;
    sourceMessageEndId: string | null;
};

type RecentCandidate = {
    key: string;
    layer: "recent";
    id: string;
    text: string;
    occurredAt: string;
    chatTitle: string;
    importance: number;
    relevance: number;
    sourceMessageIds: string[];
    origin: "recent-episodic" | "live-conversation";
    carriedActivation?: number;
    carriedActivatedAt?: string;
};

type ActiveCandidate = LongCandidate | RecentCandidate;

/** T35 (0.9.55.6): `fading`, how much of its place in the order a long-term memory keeps with time (left out when it keeps the whole; not kept with the selection). */
type ScoredCandidate = ActiveCandidate & ActiveContextSelection & { fading?: number };

function queryTranscript(history: readonly StoredMessage[]): string {
    return history
        .slice(-RECALL_QUERY_MESSAGES)
        .map((message) => {
            const speakerLabel = storedSpeakerName(message);
            return promptRecord([speakerLabel], message.content);
        })
        .join("\n\n");
}

function characterCount(text: string): number {
    return Array.from(text).length;
}

/** Shared bounded query builder used by every source adapter feeding Unified Recall. */
export function prepareRecallQueryText(
    history: readonly StoredMessage[], additionalQuery?: string | null, logClipping = true,
): string | null {
    const transcript = queryTranscript(history).trim();
    const extra = additionalQuery?.trim();
    const wording = recallWordingForChat(history.at(-1)?.chatId);
    const rawText = [transcript, extra ? promptRecord([wording.additionalPurpose], extra) : ""].filter(Boolean).join("\n\n").trim();
    if (!rawText) return null;
    const text = boundRecallQueryText(rawText, RECALL_QUERY_MAX_CHARS, wording);
    const rawChars = characterCount(rawText);
    const boundedChars = characterCount(text);
    if (logClipping && boundedChars < rawChars) {
        console.log(`[Recall] retrieval query clipped: ${rawChars} -> ${boundedChars} chars`);
    }
    return text;
}

export function boundRecallQueryText(text: string, maxChars = RECALL_QUERY_MAX_CHARS, wording: RecallWording = recallWordingForChat(null)): string {
    const trimmed = text.trim();
    if (!trimmed) return "";
    const chars = Array.from(trimmed);
    if (chars.length <= maxChars) return trimmed;

    const marker = `\n\n${promptRecordHeader([wording.omitted])}\n\n`;
    const markerChars = Array.from(marker);
    const available = Math.max(2, maxChars - markerChars.length);
    const headChars = Math.max(1, Math.min(1500, Math.floor(available * 0.25)));
    const tailChars = Math.max(1, available - headChars);
    return chars.slice(0, headChars).join("") + marker + chars.slice(-tailChars).join("");
}

function embeddingInputTooLong(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    return /maximum input length|input.{0,32}too long|too many tokens|8192 tokens/iu.test(message);
}

function outsideExcluded(candidate: LongTermMemorySearchResult, excludeIds: ReadonlySet<string>): boolean {
    const start = candidate.sourceMessageStartId;
    const end = candidate.sourceMessageEndId;
    return !(start && excludeIds.has(start)) && !(end && excludeIds.has(end));
}

/**
 * v0.8.15.142: one Embedding model's recall list — its memories outside `excludeIds` from its floor (half of it when
 * none reaches it; recall-floor.ts, v0.8.15.130), at most `limit`, the most similar first. Importance does not lift a
 * weaker match (v0.8.15.130); it is weighed later, in Active Context.
 */
/** v0.8.15.156: the fields of a stored memory a sparse ranking keeps (not its stored weights). */
function recalledMemoryFields(item: Omit<LongTermMemorySearchResult, "similarity">): Omit<LongTermMemorySearchResult, "similarity"> {
    return {
        id: item.id, characterId: item.characterId, memoryText: item.memoryText, occurredAt: item.occurredAt, sourceChatId: item.sourceChatId,
        sourceMessageStartId: item.sourceMessageStartId, sourceMessageEndId: item.sourceMessageEndId, importance: item.importance,
        confidence: item.confidence, hasUnresolvedConflict: item.hasUnresolvedConflict,
    };
}

export function modelRecallList(candidates: readonly LongTermMemorySearchResult[], excludeIds: ReadonlySet<string>, floor: number, limit: number): LongTermMemorySearchResult[] {
    return withinRecallFloor(candidates.filter((candidate) => outsideExcluded(candidate, excludeIds)), floor, limit);
}

/**
 * v0.8.15.142 (BM25 is a candidate with one matching word or more): BM25's recall list — its memories
 * outside `excludeIds` that match at least one word (a score above 0; no similarity floor), at most `limit`, the best
 * match first.
 */
export function lexicalRecallList(candidates: readonly LongTermMemorySearchResult[], excludeIds: ReadonlySet<string>, limit: number): LongTermMemorySearchResult[] {
    return candidates.map((candidate, index) => ({ candidate, index }))
        .filter(({ candidate }) => candidate.similarity > 0 && outsideExcluded(candidate, excludeIds))
        .sort((a, b) => b.candidate.similarity - a.candidate.similarity || a.index - b.index)
        .slice(0, Math.max(0, limit))
        .map(({ candidate }) => candidate);
}

function memoryWithinSharedPreForkHistory(targetCharacterId: CharacterId, memory: LongTermMemorySearchResult): boolean {
    if (memory.characterId === targetCharacterId) return true;
    const cutoff = sharedPreForkCutoff(targetCharacterId, memory.characterId);
    if (!cutoff || !memory.occurredAt) return false;
    const occurredAt = new Date(memory.occurredAt).getTime();
    return Number.isFinite(occurredAt) && occurredAt <= new Date(cutoff).getTime();
}

function longMemorySearchCharacterIds(characterId: CharacterId): CharacterId[] {
    return lineageCharacterIds(characterId) as CharacterId[];
}

function stimulus(relevance: number, importance: number): number {
    return clamp01(relevance) * RELEVANCE_WEIGHT + clamp01(importance, 0.5) * IMPORTANCE_WEIGHT;
}

function elapsedMs(since: string, nowMs: number): number {
    const time = new Date(since).getTime();
    if (!Number.isFinite(time)) return Number.POSITIVE_INFINITY;
    return Math.max(0, nowMs - time);
}


function seededRecentPersistence(
    candidate: RecentCandidate,
    nowMs: number,
    recentAlreadyConsolidated: boolean,
): number {
    const elapsed = elapsedMs(candidate.occurredAt, nowMs);
    if (!Number.isFinite(elapsed)) return 0;
    // The source conversation itself is the initial genuine firing. Importance controls
    // how strongly that just-experienced topic remains mentally active after it leaves Live.
    if (elapsed <= ACTIVE_CONTEXT_NORMAL_DECAY_MS) {
        return candidate.importance * Math.pow(0.5, elapsed / ACTIVE_CONTEXT_HALF_LIFE_MS);
    }
    return recentAlreadyConsolidated ? 0 : candidate.importance * ACTIVE_CONTEXT_RECENT_FLOOR;
}

function sourceOverlapsRecent(memory: LongCandidate, recentSourceIds: ReadonlySet<string>): boolean {
    return Boolean(
        (memory.sourceMessageStartId && recentSourceIds.has(memory.sourceMessageStartId)) ||
        (memory.sourceMessageEndId && recentSourceIds.has(memory.sourceMessageEndId))
    );
}

/** v0.8.19.42: memories in order of time (the oldest first for "first", the newest for "last"); without a time, last. Stable. */
export function byTime<T extends { occurredAt: string | null }>(memories: readonly T[], which: "first" | "last"): T[] {
    const at = (memory: T): number => { const value = memory.occurredAt ? Date.parse(memory.occurredAt) : Number.NaN; return Number.isFinite(value) ? value : Number.NaN; };
    return memories.map((memory, index) => ({ memory, index, time: at(memory) }))
        .sort((a, b) => (Number.isNaN(a.time) ? 1 : 0) - (Number.isNaN(b.time) ? 1 : 0)
            || (Number.isNaN(a.time) || Number.isNaN(b.time) ? 0 : which === "last" ? b.time - a.time : a.time - b.time) || a.index - b.index)
        .map(({ memory }) => memory);
}

type StoredSparseRows = ReturnType<LongTermMemoryWriteStore["embeddedMemories"]>;
/** v0.8.19.203: `read` asked once for each store and query; asked again with the same two, it gives what it gave. */
function fetchedOnce<R>(read: (searchCharacterId: CharacterId, query: SparseQuery) => R): (searchCharacterId: CharacterId, query: SparseQuery) => R {
    const kept = new Map<SparseQuery, Map<CharacterId, R>>();
    return (searchCharacterId, query) => {
        const ofQuery = kept.get(query) ?? new Map<CharacterId, R>();
        kept.set(query, ofQuery);
        if (!ofQuery.has(searchCharacterId)) ofQuery.set(searchCharacterId, read(searchCharacterId, query));
        return ofQuery.get(searchCharacterId)!;
    };
}

/** What buildActiveContext is asked with. */
type ActiveContextInput = {
    causality?: ResearchCausality;
    characterId: CharacterId;
    chatId?: ChatId;
    history: readonly StoredMessage[];
    preparedQuery: PreparedRecallQuery | null;
    recentCandidates?: readonly RecentActiveContextCandidate[];
    excludeMessageIds?: ReadonlySet<string>;
    includeLongTermMemory?: boolean;
    now?: Date;
    /** Preview mode for Speaker Selector: compute selections without refreshing activation clocks. */
    persistActivation?: boolean;
    /** Retrieval without active attention, used when memory is enabled but attention is OFF. */
    memoryOnly?: boolean;
    /**
     * T47 (0.9.56, the gestalt switch): the long-term memories on the points of the map that make the view the Character has just
     * come into for the first time (cognition-lanes.ts turnToPerceivedView): taken back and weighed as those of the topic in front.
     */
    viewMemoryIds?: readonly string[];
    /** Suppress per-character ActiveContext diagnostic logging for internal previews. */
    logSelection?: boolean;
    /** Selector preview explicitly uses the same local lexical fallback when vector search is unavailable. */
    preferLocalFallback?: boolean;
    /** Disable v0.5.7 source-aware human domain weighting for previews/internal callers. */
    domainWeighting?: boolean;
    /** External reference material can modulate attention, but does not itself consume an Active Context slot. */
    externalAttentionContext?: string | null;
    /** Completed learned knowledge, separate from autobiographical evidence and attachments. */
    semanticKnowledgeContext?: string | null;
    /** Character Card identity already expanded for the concrete chat, when one exists. */
    characterContext?: string | null;
    /** Precomputed LongMemory lane result. When supplied, Active Context never performs retrieval itself. */
    retrievedLongMemory?: RetrievedLongMemory;
    /** v0.7.2.4: accepted carry-over topics that must keep an attention slot while their normal decay remains eligible. */
    pinnedCandidateKeys?: ReadonlySet<string>;
    /** T47: the topic names the Character gave its interests before, by key (kept while it gives no other). */
    knownTopics?: ReadonlyMap<string, string>;
    /** T47: the topic the Character last said is in front of its mind in this chat: its interests' block comes first. */
    frontTopic?: string | null;
};

// v0.8.19.205: buildActiveContext in its steps (the candidates, their scores, the choice, the weighing, what is written of it).
type ActivationTraces = Map<string, ActiveContextActivationTrace>;
type DomainWeightedItem = ActiveContextDomainWeighting["items"][number];
type ScoringContext = { input: ActiveContextInput; traces: ActivationTraces; nowMs: number; consolidatedThroughMs: number; fadings: ReadonlyMap<string, number> };
type ChosenActiveContext = {
    input: ActiveContextInput; activeChunks: number; selected: ScoredCandidate[]; domainWeighting: ActiveContextDomainWeighting | null;
    now: Date; traces: ActivationTraces; consolidatedThroughMs: number; candidateCount: number; recallSource: RecallSource;
};

/** An Active Context with nothing selected. */
function emptyActiveContext(activeChunks: number, candidateCount = 0, recallSource: RecallSource = "none"): ActiveContextResult {
    return {
        content: null,
        activeChunks,
        focusChunks: 0,
        episodicChunks: 0,
        recentChunks: 0,
        longChunks: 0,
        candidateCount,
        recallSource,
        selections: [],
    };
}

/** A Recent Episode (or a live-derived topic) as a candidate for attention. */
function recentCandidateOf(candidate: RecentActiveContextCandidate): RecentCandidate {
    return {
        key: `recent:${candidate.id}`,
        layer: "recent",
        id: candidate.id,
        text: candidate.summary,
        occurredAt: candidate.occurredAt,
        chatTitle: candidate.chatTitle,
        importance: clamp01(candidate.importance, 0.5),
        relevance: clamp01(candidate.relevance),
        sourceMessageIds: [...candidate.sourceMessageIds],
        origin: candidate.origin ?? "recent-episodic",
        ...(candidate.carriedActivation !== undefined && Number.isFinite(candidate.carriedActivation)
            ? { carriedActivation: clamp01(candidate.carriedActivation) } : {}),
        ...(candidate.carriedActivatedAt && Number.isFinite(Date.parse(candidate.carriedActivatedAt))
            ? { carriedActivatedAt: candidate.carriedActivatedAt } : {}),
    };
}

/** The LongMemory items as candidates: one for each memory (its most relevant finding), without those a Recent Episode covers. */
function longCandidatesOf(longMemories: readonly LongTermMemorySearchResult[], recentSourceIds: ReadonlySet<string>): LongCandidate[] {
    const longById = new Map<string, LongCandidate>();
    for (const memory of longMemories) {
        const candidate: LongCandidate = {
            key: `long:${memory.id}`,
            layer: "long",
            id: memory.id,
            ownerCharacterId: memory.characterId,
            text: memory.memoryText,
            occurredAt: memory.occurredAt,
            importance: clamp01(memory.importance, 0.5),
            relevance: clamp01(memory.similarity),
            hasUnresolvedConflict: memory.hasUnresolvedConflict,
            sourceMessageStartId: memory.sourceMessageStartId,
            sourceMessageEndId: memory.sourceMessageEndId,
        };
        // When a still-live Recent Episode obviously covers the same source range,
        // keep the Recent representation in the competition instead of showing both.
        if (sourceOverlapsRecent(candidate, recentSourceIds)) continue;
        const prior = longById.get(candidate.id);
        if (!prior || candidate.relevance > prior.relevance) longById.set(candidate.id, candidate);
    }
    return [...longById.values()];
}

const isLiveDerived = (candidate: ActiveCandidate): boolean => candidate.layer === "recent" && candidate.origin === "live-conversation";

/** Whether a Recent Episode (not a live-derived topic) is from before the last consolidation. */
function recentAlreadyConsolidated(candidate: ActiveCandidate, consolidatedThroughMs: number): boolean {
    return candidate.layer === "recent" && candidate.origin !== "live-conversation" &&
        Number.isFinite(consolidatedThroughMs) && new Date(candidate.occurredAt).getTime() <= consolidatedThroughMs;
}

/** The activation a live-derived topic carried over from the turn before, or undefined. */
function carriedTraceOf(candidate: ActiveCandidate): ActiveContextActivationTrace | undefined {
    return candidate.layer === "recent" && isLiveDerived(candidate)
        && candidate.carriedActivation !== undefined && Number.isFinite(candidate.carriedActivation) && candidate.carriedActivatedAt
        && Number.isFinite(Date.parse(candidate.carriedActivatedAt))
        ? { activation: clamp01(candidate.carriedActivation), lastActivatedAt: candidate.carriedActivatedAt, layer: "recent" }
        : undefined;
}

/** How much of an earlier activation is left now (0 for retrieval without attention). */
function persistenceOf(candidate: ActiveCandidate, effectiveTrace: ActiveContextActivationTrace | undefined, context: ScoringContext): number {
    if (context.input.memoryOnly) return 0;
    const consolidated = recentAlreadyConsolidated(candidate, context.consolidatedThroughMs);
    if (effectiveTrace) return persistenceFromTrace(effectiveTrace, candidate.layer, context.nowMs, consolidated, resolveResearchThreshold(CHARACTERS[context.input.characterId]?.config));
    return candidate.layer === "recent" ? seededRecentPersistence(candidate, context.nowMs, consolidated) : 0;
}

/** A candidate with its persistence, its stimulus now and the activation it competes with. */
function scoredCandidate(candidate: ActiveCandidate, context: ScoringContext): ScoredCandidate {
    const trace = context.traces.get(candidate.key);
    const effectiveTrace = trace ?? carriedTraceOf(candidate);
    const persistence = persistenceOf(candidate, effectiveTrace, context);
    // A Live message is a genuine stimulus only on first exposure. Re-reading the same
    // Live buffer or carrying a scoped-out top topic must not refresh its attention clock.
    const currentStimulus = isLiveDerived(candidate) && effectiveTrace
        ? 0
        : researchCoversStimulus(trace, context.input.causality, context.input.history)
            ? 0 : stimulus(candidate.relevance, candidate.importance);
    const activation = Math.max(currentStimulus, persistence);
    const fading = candidate.layer === "long" ? context.fadings.get(candidate.id) : undefined; // T35
    return {
        ...candidate,
        ...(fading === undefined ? {} : { fading }),
        relevance: candidate.relevance,
        importance: candidate.importance,
        persistence,
        stimulus: currentStimulus,
        activation,
        reactivated: currentStimulus > persistence + REACTIVATION_EPSILON,
    };
}

/** T35 (0.9.55.6): a candidate's place in the order: its activation, faded with time for a long-term memory. */
function placed(candidate: ScoredCandidate): number {
    return candidate.activation * (candidate.fading ?? 1);
}

/**
 * The order of candidates by activation: the most active first (then the stronger stimulus, the newer, the key). T35 (0.9.55.6): a
 * long-term memory's place in that order fades with time (activation × fading); whether it is active enough is told by its
 * activation as it is (only the order fades: R27).
 */
function byActivation(a: ScoredCandidate, b: ScoredCandidate): number {
    return placed(b) - placed(a) ||
        b.stimulus - a.stimulus ||
        new Date(b.occurredAt ?? 0).getTime() - new Date(a.occurredAt ?? 0).getTime() ||
        a.key.localeCompare(b.key);
}

/** The candidates active enough, the most active first. */
function eligibleByActivation(scored: readonly ScoredCandidate[]): ScoredCandidate[] {
    return scored.filter((candidate) => candidate.activation >= MIN_ACTIVE_ACTIVATION).sort(byActivation);
}

/** T47: whether the Character put an interest (by its key) under the topic in front of it in this chat (never without one). */
function inFrontTopic(input: ActiveContextInput, key: string): boolean {
    const front = topicKey(input.frontTopic);
    return Boolean(front) && topicKey(input.knownTopics?.get(key)) === front;
}

/** T47: whether a candidate is of what is in front of the Character: the topic in front, or (0.9.56) the view it has just come into for the first time. */
function inFront(input: ActiveContextInput, key: string): boolean {
    return inFrontTopic(input, key) || (key.startsWith("long:") && Boolean(input.viewMemoryIds?.includes(key.slice("long:".length))));
}

/**
 * T47: the LongMemory items the Character put under the topic in front of it in this chat (also those that left its Active
 * Context), and (0.9.56) those on the points of the view it has just come into for the first time, by their ids: they are taken
 * back as candidates even when the search did not find them (none to retrieval without attention).
 */
function frontTopicLongIds(input: ActiveContextInput): string[] {
    if (input.memoryOnly) return [];
    const ofTopic = input.knownTopics ? [...input.knownTopics.keys()].filter((key) => key.startsWith("long:") && inFrontTopic(input, key)).map((key) => key.slice("long:".length)) : [];
    return input.viewMemoryIds ? [...ofTopic, ...input.viewMemoryIds] : ofTopic;
}

/**
 * T47: the candidates the Character's model weighs, `size` of them at most: the `activeChunks` most active first, then the
 * candidates of the topic in front of it and (0.9.56) of the view it has just come into for the first time (also those below
 * the activation floor), the most active first, in every place the most active left (the GPT audit of 0.9.45, A45-02: they had
 * `size` - `activeChunks` places at most, none with 18 slots even when one candidate was active enough), then the other active
 * ones. When the most active fill the `activeChunks`, what is in front has `size` - `activeChunks` places.
 */
function shortlistWithFrontTopic(input: ActiveContextInput, scored: readonly ScoredCandidate[], eligible: readonly ScoredCandidate[], activeChunks: number, size: number): ScoredCandidate[] {
    const first = eligible.slice(0, activeChunks), taken = new Set(first.map((candidate) => candidate.key));
    const front = [...scored].sort(byActivation).filter((candidate) => !taken.has(candidate.key) && inFront(input, candidate.key)).slice(0, Math.max(0, size - first.length));
    for (const candidate of front) taken.add(candidate.key);
    return [...first, ...front, ...eligible.filter((candidate) => !taken.has(candidate.key))].slice(0, size);
}

/** The slots by activation, the pinned carry-over topics (three at most) first. */
function pinnedFirst(eligible: readonly ScoredCandidate[], pinnedKeys: ReadonlySet<string> | undefined, activeChunks: number): ScoredCandidate[] {
    const pinned = pinnedKeys?.size
        ? eligible.filter((candidate) => pinnedKeys.has(candidate.key)).slice(0, Math.min(3, activeChunks))
        : [];
    const taken = new Set(pinned.map((candidate) => candidate.key));
    return [...pinned, ...eligible.filter((candidate) => !taken.has(candidate.key))
        .slice(0, Math.max(0, activeChunks - pinned.length))];
}

/**
 * T47: how many of the shortlist the Character's model selects: as many as there are slots (`activeChunks`), those active enough
 * at least and every candidate at most. The candidates of the topic in front below the activation floor are its to take or to
 * leave (R09): before T47 every candidate was active enough, and the two are the same.
 */
function selectionCounts(shortlist: readonly ScoredCandidate[], activeChunks: number): { fewest: number; most: number } {
    const activeEnough = shortlist.filter((candidate) => candidate.activation >= MIN_ACTIVE_ACTIVATION).length;
    return { fewest: Math.min(activeChunks, activeEnough), most: Math.min(activeChunks, shortlist.length) };
}

/** The model's weights met with the candidates they name, the heaviest first. */
function weightedCandidates(domainWeighting: ActiveContextDomainWeighting, shortlist: readonly ScoredCandidate[]): ScoredCandidate[] {
    const byKey = new Map(shortlist.map((candidate) => [candidate.key, candidate]));
    return domainWeighting.items
        .map((item) => ({ item, candidate: byKey.get(item.key) }))
        .filter((entry): entry is { item: DomainWeightedItem; candidate: ScoredCandidate } => Boolean(entry.candidate))
        .sort((a, b) => b.item.attentionWeight - a.item.attentionWeight || b.candidate.activation - a.candidate.activation)
        .map((entry) => entry.candidate);
}

/** The traces of the selected candidates whose stimulus now exceeds what was left (none in a preview or for retrieval without attention). */
function reactivatedTraces(input: ActiveContextInput, selected: readonly ScoredCandidate[], now: Date): ActivationTraces {
    const updates: ActivationTraces = new Map();
    if (input.memoryOnly || input.persistActivation === false) return updates;
    for (const candidate of selected) {
        if (!candidate.reactivated) continue;
        updates.set(candidate.key, {
            activation: clamp01(candidate.stimulus),
            lastActivatedAt: now.toISOString(),
            layer: candidate.layer,
        });
    }
    return updates;
}

/** One selected candidate as a record of the prompt. */
function activeContextRecord(candidate: ScoredCandidate, characterId: CharacterId, weighted: DomainWeightedItem | undefined): PromptRecord {
    const cognitiveFields = weighted ? [`attention=${weighted.attentionWeight.toFixed(3)}`] : [];
    const occurred = candidate.occurredAt ? formatPromptTimestampLocal(candidate.occurredAt) : "time unknown";
    if (candidate.layer === "recent") {
        const label = candidate.origin === "live-conversation" ? "LIVE-DERIVED ATTENTION" : "RECENT EPISODIC";
        return promptRecord([label, occurred, candidate.chatTitle, ...cognitiveFields], candidate.text);
    }
    const inherited = candidate.ownerCharacterId !== characterId;
    const sourceName = inherited ? lineagePeerName(candidate.ownerCharacterId) : "";
    const label = candidate.hasUnresolvedConflict
        ? (inherited ? "EPISODIC-PREFORK-SHARED-CONFLICT" : "EPISODIC-CONFLICT")
        : (inherited ? "EPISODIC-PREFORK-SHARED" : "EPISODIC");
    return promptRecord([label, occurred, ...(inherited ? [`shared-origin=${sourceName}`] : []), ...cognitiveFields], candidate.text);
}

/** The Active Context as the speaking model reads it (T47: its records by topic, the topic in front first). */
function attentionContentOf(chosen: ChosenActiveContext, characterName: string, chunks: ReadonlyArray<{ topic?: string; record: PromptRecord }>): string {
    const { domainWeighting, activeChunks, selected } = chosen;
    const externalCognitiveLine = domainWeighting?.external
        ? `- Treat the current attachment/reopened source as an external stimulus that does not consume one of the ${activeChunks} interest slots. attention=${domainWeighting.external.attentionWeight.toFixed(3)}. Together with selected interests, attention sums to 1.\n`
        : "";
    // T349: what a label of activeContextRecord means is said when a record here has it
    const inherited = selected.some((candidate) => candidate.layer === "long" && candidate.ownerCharacterId !== chosen.input.characterId);
    const conflicting = selected.some((candidate) => candidate.layer === "long" && candidate.hasUnresolvedConflict);
    const hasLiveDerived = selected.some((candidate) => candidate.layer === "recent" && candidate.origin === "live-conversation");
    // v0.8.15.36: how attention is selected and how it decays is not told to the speaking model;
    // who the current person is, the time zone and the trust rules are said once elsewhere in the prompt.
    // v0.8.15.37: no account of how the slots are filled or what happens to a memory left out;
    // "prefer the current/newer" is said once in # Conversation. The attention lines stay while that score is on hold.
    return `# Active Context: information ${characterName} is strongly attending to this turn\n` +
        (hasLiveDerived
            ? `- LIVE-DERIVED ATTENTION is current attention derived from conversation records and does not imply that Recent Episodic Memory exists.\n`
            : "") +
        (domainWeighting ? `- When the cognition profile enables LLM evaluation of Active Context, the Character LLM re-evaluates interests with source provenance. attention represents current psychological occupancy.\n` : "") +
        externalCognitiveLine +
        (inherited ? `- EPISODIC-PREFORK-SHARED is self-history inherited from the same origin before a Fork split. Even if a source-branch person name remains, treat the pre-fork experience as your own past while preserving the recorded historical name and acting/speaking agent.\n` : "") +
        (conflicting ? `- EPISODIC-CONFLICT / EPISODIC-PREFORK-SHARED-CONFLICT indicates an unresolved contradiction with another ACTIVE memory. Do not state it alone as settled fact; treat it as uncertain until current conversation or an explicit correction resolves it.\n` : "") +
        (chunks.some((chunk) => chunk.topic) ? `- The records are grouped by the topics you gave them (each block's label); the topic in front of your mind now comes first.\n` : "") +
        topicBlocks("active-context", chunks, chosen.input.frontTopic);
}

/** One selected candidate as the result tells it (diagnostics, the Speaker Selector's preview). */
function selectionOf(candidate: ScoredCandidate, weighted: DomainWeightedItem | undefined, topic: string | undefined): ActiveContextSelection {
    return {
        key: candidate.key,
        layer: candidate.layer,
        relevance: candidate.relevance,
        importance: candidate.importance,
        persistence: candidate.persistence,
        stimulus: candidate.stimulus,
        activation: candidate.activation,
        reactivated: candidate.reactivated,
        text: candidate.text,
        ...(weighted ? {
            attentionWeight: weighted.attentionWeight,
        } : {}),
        ...(topic ? { topic } : {}),
    };
}

/** T47: the topic of a selected interest: the one the Character named now, else the one it gave before. */
function topicOf(input: ActiveContextInput, key: string, weighted: DomainWeightedItem | undefined): string | undefined {
    return weighted?.topic ?? input.knownTopics?.get(key);
}

/** The trace a selected candidate has for the research projection: the new one, the stored one, the carried one, or its own beginning. */
function snapshotTraceOf(candidate: ScoredCandidate, now: Date, traces: ActivationTraces): ActiveContextActivationTrace {
    if (candidate.reactivated) return { activation: candidate.activation, lastActivatedAt: now.toISOString(), layer: candidate.layer };
    return traces.get(candidate.key)
        ?? carriedTraceOf(candidate)
        ?? { activation: candidate.layer === "recent" ? candidate.importance : candidate.activation,
            lastActivatedAt: candidate.occurredAt ?? now.toISOString(), layer: candidate.layer };
}

/** The read-only research projection of what was selected. */
function researchSnapshotOf(chosen: ChosenActiveContext): ResearchActiveContextSnapshot {
    const { input, selected, now, traces, consolidatedThroughMs } = chosen;
    return {
        characterId: input.characterId,
        evaluatedAt: now.toISOString(),
        items: selected.map((candidate) => ({
            key: candidate.key, text: candidate.text, layer: candidate.layer,
            trace: snapshotTraceOf(candidate, now, traces),
            recentAlreadyConsolidated: recentAlreadyConsolidated(candidate, consolidatedThroughMs),
        })),
    };
}

/** The diagnostic line of one selection (T35: with how much of its place it keeps, when it has faded). */
function selectionLogText(item: ActiveContextSelection, fading: number | undefined): string {
    return `${item.layer}:${item.key.slice(item.layer.length + 1, item.layer.length + 13)} ` +
        `rel=${item.relevance.toFixed(2)} imp=${item.importance.toFixed(2)} ` +
        `persist=${item.persistence.toFixed(2)} act=${item.activation.toFixed(2)}${item.reactivated ? "*" : ""}` +
        (item.attentionWeight !== undefined ? ` share=${item.attentionWeight.toFixed(2)}` : "") +
        (item.topic ? ` topic=${JSON.stringify(item.topic)}` : "") + // T47
        (fading !== undefined ? ` fade=${fading.toFixed(2)}` : ""); // T35
}

/** The diagnostic line of what was selected (T47: from selectedActiveContext, by its parts). */
function logSelections(chosen: ChosenActiveContext, characterName: string, selections: readonly ActiveContextSelection[]): void {
    const { selected, activeChunks, domainWeighting } = chosen;
    console.log(
        `[ActiveContext] ${characterName}: ${selected.length}/${activeChunks} selected; ` +
        selections.map((item, index) => selectionLogText(item, selected[index]?.fading)).join(" | ") +
        (domainWeighting?.external ? ` | external share=${domainWeighting.external.attentionWeight.toFixed(2)}` : ""),
    );
}

/** What was selected, as the result: the prompt's text, the selections, the research projection, the counts. */
function selectedActiveContext(chosen: ChosenActiveContext): ActiveContextResult {
    const { input, activeChunks, selected, domainWeighting } = chosen;
    const characterName = CHARACTERS[input.characterId]?.name ?? input.characterId;
    const weightedByKey = new Map(domainWeighting?.items.map((item) => [item.key, item]) ?? []);
    // T35: the selected long-term memories' earlier views, read once (memory-correction.ts)
    const earlier = earlierViewsFor(selected.flatMap((candidate) => candidate.layer === "long" ? [{ characterId: candidate.ownerCharacterId, id: candidate.id }] : []), input.characterId);
    const chunks = selected.map((candidate) => ({ topic: topicOf(input, candidate.key, weightedByKey.get(candidate.key)),
        record: withEarlierViewsBelow(activeContextRecord(candidate, input.characterId, weightedByKey.get(candidate.key)),
            candidate.layer === "long" ? earlier.get(earlierViewKey(candidate.ownerCharacterId, candidate.id)) : undefined) }));
    let content = input.memoryOnly
        ? `# Retrieved episodic memory\n- These are retrieved records, not current attention. Preserve speaker identity and source conflicts.\n${recordsBlock("retrieved-episodic-memory", chunks.map((chunk) => chunk.record))}`
        : attentionContentOf(chosen, characterName, chunks);
    const selections = selected.map((candidate, index) => selectionOf(candidate, weightedByKey.get(candidate.key), chunks[index]!.topic));
    const researchSnapshot = input.memoryOnly ? undefined : researchSnapshotOf(chosen);
    const interestBaseContent = content;
    if (!input.memoryOnly) content = withResearchInterestContext(content, researchSnapshot?.items ?? [])!;
    const recentChunks = selected.filter((candidate) => candidate.layer === "recent").length;
    if (input.logSelection !== false) logSelections(chosen, characterName, selections);
    return {
        ...(researchSnapshot ? { researchSnapshot } : {}),
        content, interestBaseContent,
        activeChunks,
        focusChunks: 0,
        episodicChunks: selected.length,
        recentChunks,
        longChunks: selected.length - recentChunks,
        candidateCount: chosen.candidateCount,
        recallSource: chosen.recallSource,
        selections,
    };
}

export class LongTermMemoryRecall {
    private readonly vectorSearch: VectorSearchLike;
    private readonly fallbackSearch?: FallbackSearchLike;
    private readonly database?: Pick<LongTermMemoryWriteStore, "activeMemoriesByIds" | "characterState"> & Partial<Pick<LongTermMemoryWriteStore, "embeddedMemories" | "embeddingCount" | "keywordMemoryCandidates" | "orderedMemoryCandidates">> & { storePath?(characterId: string): string | null };
    private readonly activationStore?: ActiveContextActivationStoreLike;
    private readonly domainWeighter?: ActiveContextDomainWeighterLike;
    /** v0.8.15.143: the sparse models in use (sparse-embedding.ts); their weights are read from `database`. */
    private readonly sparseClients: readonly EmbeddingClient[];

    constructor(
        vectorSearch: VectorSearchLike,
        fallbackSearch?: FallbackSearchLike,
        options: {
            database?: Pick<LongTermMemoryWriteStore, "activeMemoriesByIds" | "characterState"> & Partial<Pick<LongTermMemoryWriteStore, "embeddedMemories" | "embeddingCount" | "keywordMemoryCandidates" | "orderedMemoryCandidates">> & { storePath?(characterId: string): string | null };
            activationStore?: ActiveContextActivationStoreLike;
            domainWeighter?: ActiveContextDomainWeighterLike;
            sparseClients?: readonly EmbeddingClient[];
        } = {},
    ) {
        this.vectorSearch = vectorSearch;
        this.fallbackSearch = fallbackSearch;
        this.sparseClients = options.sparseClients ?? [];
        this.database = options.database;
        this.activationStore = options.activationStore;
        this.domainWeighter = options.domainWeighter;
    }

    enabled(): boolean {
        return this.vectorSearch.enabled() || Boolean(this.fallbackSearch?.enabled());
    }

    /**
     * v0.8.15.143: each sparse model's list (its weights scored by Σ q × d; cut by its floor, default 0), beside the Embedding
     * models' (BGE-M3 sparse is the keyword key), over the lineage. v0.8.19.191: a model with its dense vector gives a second
     * list from the same rows (the cosine of the dense vectors, cut by its own floor), put into the rank fusion as the others.
     */
    private sparseRecallLists(queries: readonly SparseQuery[], searchCharacterIds: readonly CharacterId[], shared: (memory: LongTermMemorySearchResult) => boolean,
        excludeIds: ReadonlySet<string>, candidateLimit: number): LongTermMemorySearchResult[][] {
        const lists: LongTermMemorySearchResult[][] = [];
        if (!this.database?.embeddedMemories) return lists;
        // v0.8.19.203: a store's rows are read once for a query; the sparse and the dense key of one model rank the same rows
        // (each key's ranking read them again when neither was kept yet: twice the rows for BGE-M3's two keys).
        const rowsOf = fetchedOnce((searchCharacterId: CharacterId, query: SparseQuery) => this.database!.embeddedMemories!(searchCharacterId, query));
        for (const query of queries) {
            for (const key of sparseKeysOf(query)) {
                const found = searchCharacterIds.flatMap((searchCharacterId) => this.sparseRanked(searchCharacterId, query, key, rowsOf).filter(shared));
                const list = modelRecallList(found, excludeIds, sparseKeyFloor(query, key), candidateLimit);
                if (list.length > 0) lists.push(list);
            }
        }
        return lists;
    }
    /**
     * One store's ranking by one key of a sparse model. v0.8.15.150 (E149-01): kept while the store is unchanged
     * (sparse-embedding.ts cachedSparseRanking). v0.8.15.156 (E151-01 / ML151-01 of the reviews of v0.8.15.151): the kept
     * ranking holds the result's fields only, not the rows with their stored weights.
     */
    private sparseRanked(searchCharacterId: CharacterId, query: SparseQuery, key: SparseKey, rowsOf: (searchCharacterId: CharacterId, query: SparseQuery) => StoredSparseRows): LongTermMemorySearchResult[] {
        const database = this.database!;
        const file = database.storePath?.(searchCharacterId) ?? null;
        const ranked = cachedSparseRanking(sparseRankingKey(file, sparseKeyScope(`memory:${searchCharacterId}`, key), query, query.weights), () => {
            const rows = rowsOf(searchCharacterId, query);
            return rankStoredByKey(query, key, rows, (row) => row).map(({ item, similarity }) => ({ item: recalledMemoryFields(item), similarity }));
        });
        return ranked.map(({ item, similarity }) => ({ ...item, similarity }));
    }

    preferredSource(): RecallSource {
        if (this.vectorSearch.enabled()) return "vector";
        if (this.fallbackSearch?.enabled()) return this.fallbackSearch.preferredMode();
        return "none";
    }

    prepareTurnText(history: readonly StoredMessage[], additionalQuery?: string | null, logClipping = true): string | null {
        return prepareRecallQueryText(history, additionalQuery, logClipping);
    }

    async prepareTurn(history: readonly StoredMessage[], additionalQuery?: string | null, characterId?: CharacterId): Promise<PreparedRecallQuery | null> {
        if (!this.enabled()) return null;
        const text = this.prepareTurnText(history, additionalQuery);
        if (!text) return null;
        return this.prepareQuery(text, characterId, history.at(-1)?.chatId);
    }

    /**
     * v0.8.19.7 Deliberate Recall: one search text as it is (what the Character wants to remember, in its own words), made into
     * a query the same way as a turn's (the Embedding models, the sparse models; BM25 reads the text).
     */
    async prepareCue(text: string, characterId: CharacterId, chatId?: ChatId | null): Promise<PreparedRecallQuery | null> {
        if (!this.enabled() || !text.trim()) return null;
        return this.prepareQuery(text.trim(), characterId, chatId);
    }

    private async prepareQuery(text: string, characterId: CharacterId | undefined, wordingChatId: ChatId | null | undefined): Promise<PreparedRecallQuery> {
        let vector: LongTermMemoryQueryVector | null = null;
        // v0.8.15.143: the sparse models make the query's weights at the same time (a failure leaves only that model out).
        // v0.8.15.144 (E1431-02): not a model no memory has the weights of yet (query-embedding-cache.ts keeps the made ones).
        const sparse = this.sparseClients.some((client) => client.enabled())
            ? embedSparseQueries(this.sparseClients, [text], { characterId: characterId ?? null, purpose: "long_memory_query_embedding" },
                (client) => (this.database?.embeddingCount ? this.database.embeddingCount(sparseSlot(client)) > 0 : true)).then((lists) => lists[0] ?? [])
            : Promise.resolve([] as SparseQuery[]);
        if (this.vectorSearch.enabled()) {
            const embeddingRequestId = createLlmTelemetryRequestId();
            try {
                vector = await this.vectorSearch.embedQuery(text, characterId, embeddingRequestId);
            } catch (error) {
                if (embeddingInputTooLong(error) && characterCount(text) > RECALL_QUERY_RETRY_CHARS) {
                    const retryText = boundRecallQueryText(text, RECALL_QUERY_RETRY_CHARS, recallWordingForChat(wordingChatId));
                    console.warn(
                        `[Recall] embedding query exceeded provider limit; retrying with ${characterCount(retryText)} chars`,
                    );
                    try {
                        vector = await this.vectorSearch.embedQuery(retryText, characterId, embeddingRequestId);
                    } catch (retryError) {
                        console.warn(
                            `[Recall] query embedding unavailable after bounded retry; using local FTS5/trigram fallback: ${retryError instanceof Error ? retryError.message : String(retryError)}`,
                        );
                    }
                } else {
                    console.warn(
                        `[Recall] query embedding unavailable; using local FTS5/trigram fallback: ${error instanceof Error ? error.message : String(error)}`,
                    );
                }
            }
        }
        const sparseQueries = await sparse;
        return { text, vector, ...(sparseQueries.length ? { sparse: sparseQueries } : {}) };
    }

    async retrieveLongMemoryCandidates(input: {
        characterId: CharacterId;
        preparedQuery: PreparedRecallQuery | null;
        excludeMessageIds?: ReadonlySet<string>;
        includeLongTermMemory?: boolean;
        memoryOnly?: boolean;
        preferLocalFallback?: boolean;
        /** v0.8.19.233: the Character tries to remember (its cue): the association path goes further (concept-map.ts associationSteps). */
        deliberate?: boolean;
    }): Promise<RetrievedLongMemory> {
        const profile = resolveCognitionProfile(loadedCharacterConfig(input.characterId));
        const activeChunks = input.memoryOnly && profile.family !== "ai" ? 12 : profile.activeChunks;
        const includeLong = input.includeLongTermMemory !== false && profile.longTermMemory;
        if (activeChunks === 0 || !includeLong || !input.preparedQuery) {
            return { memories: [], recallSource: "none" };
        }

        const scope: RecallScope = {
            preparedQuery: input.preparedQuery,
            excludeIds: input.excludeMessageIds ?? new Set<string>(),
            candidateLimit: Math.min(50, Math.max(RECALL_CANDIDATE_MINIMUM, activeChunks * RECALL_CANDIDATE_MULTIPLIER)),
            searchCharacterIds: longMemorySearchCharacterIds(input.characterId),
            shared: (memory: LongTermMemorySearchResult): boolean => memoryWithinSharedPreForkHistory(input.characterId, memory),
        };

        // v0.8.15.142: each Embedding model makes its own list (its floor, over the lineage), BM25
        // makes one (a word or more in common), and the lists are put together by rank (RRF, rank-fusion.ts).
        // v0.8.19.0 (BM25 is always used beside the Embedding models, and alone when there is none): BM25 runs
        // every time (until 0.8.18.13 cognition.longTermMemoryBm25 "fallback" kept it for when the models found nothing).
        const vectorLists = await this.embeddingRecallLists(scope);
        // v0.8.15.143: each sparse model's list, beside the Embedding models' (v0.8.19.191: and its dense vector's; sparseRecallLists).
        vectorLists.push(...this.sparseRecallLists(input.preparedQuery.sparse ?? [], scope.searchCharacterIds, scope.shared, scope.excludeIds, scope.candidateLimit));
        const lexical = await this.lexicalRecall(scope, input.preferLocalFallback === true);
        const lists = lexical.list.length > 0 ? [...vectorLists, lexical.list] : vectorLists;
        const memories = this.withAssociation(input.characterId, lists, scope, input.deliberate === true);
        return { memories, recallSource: recallSourceOf(vectorLists.length, lexical.list.length, lexical.ran) };
    }

    /** v0.8.19.233 (from retrieveLongMemoryCandidates, complexity rule B): each Embedding model's list over the lineage, cut by its floor. */
    private async embeddingRecallLists(scope: RecallScope): Promise<LongTermMemorySearchResult[][]> {
        const vectorLists: LongTermMemorySearchResult[][] = [];
        if (!scope.preparedQuery.vector) return vectorLists;
        const byModel = new Map<string, { floor: number; found: LongTermMemorySearchResult[] }>();
        for (const searchCharacterId of scope.searchCharacterIds) {
            const models = this.vectorSearch.searchEachModel
                ? await this.vectorSearch.searchEachModel(searchCharacterId, scope.preparedQuery.vector, scope.candidateLimit)
                : [{ provider: "", model: "", requestedDimensions: 0, recallFloor: RECALL_SIMILARITY_FLOOR,
                    results: await this.vectorSearch.searchWithVector(searchCharacterId, scope.preparedQuery.vector, scope.candidateLimit) }];
            for (const one of models) {
                const key = JSON.stringify([one.provider, one.model, one.requestedDimensions]);
                const entry = byModel.get(key) ?? { floor: one.recallFloor, found: [] };
                entry.found.push(...one.results.filter(scope.shared));
                byModel.set(key, entry);
            }
        }
        for (const { floor, found } of byModel.values()) {
            const list = modelRecallList(found, scope.excludeIds, floor, scope.candidateLimit);
            if (list.length > 0) vectorLists.push(list);
        }
        return vectorLists;
    }

    /** v0.8.19.233 (from retrieveLongMemoryCandidates, rule B): BM25's list over the lineage (v0.8.19.0: always, beside the Embedding models). */
    private async lexicalRecall(scope: RecallScope, preferLocal: boolean): Promise<{ list: LongTermMemorySearchResult[]; ran: boolean }> {
        if (!this.fallbackSearch?.enabled()) return { list: [], ran: false };
        const found: LongTermMemorySearchResult[] = [];
        const localOnly = preferLocal && typeof this.fallbackSearch.searchLexical === "function";
        for (const searchCharacterId of scope.searchCharacterIds) {
            const each = localOnly
                ? await this.fallbackSearch.searchLexical!(searchCharacterId, scope.preparedQuery.text, scope.candidateLimit)
                : await this.fallbackSearch.search(searchCharacterId, scope.preparedQuery.text, scope.candidateLimit);
            found.push(...each.filter(scope.shared));
        }
        return { list: lexicalRecallList(found, scope.excludeIds, scope.candidateLimit), ran: true };
    }

    /**
     * v0.8.19.233 (stage 4a of the redesign: 5A): the lists put together by rank, then once more with the association path: the memories
     * hanging on the points reached from the best ones' points along the Character's map (concept-map.ts), as one more list.
     */
    private withAssociation(characterId: CharacterId, lists: LongTermMemorySearchResult[][], scope: RecallScope, deliberate: boolean): LongTermMemorySearchResult[] {
        const fused = fuseMemoryLists(lists).slice(0, scope.candidateLimit);
        const reached = associatedMemoryIds(characterId, fused.map((memory) => memory.id), associationSteps(characterId, deliberate));
        if (!reached.length || !this.database) return fused;
        const byId = new Map(reached.map((one) => [one.id, one] as const));
        const foundOtherwise = new Set(lists.flatMap((list) => list.map((memory) => memory.id))); // v0.8.22.98 (T34): found by a search, not by the association alone
        const found = scope.searchCharacterIds.flatMap((searchCharacterId) => this.database!.activeMemoriesByIds(searchCharacterId, reached.map((one) => one.id).slice(0, 64)))
            .map((memory): LongTermMemorySearchResult => {
                const one = byId.get(memory.id);
                // v0.8.22.98 (T34): where the link it came by was made, when that is known and only the association brought it
                const linked = one?.heardIn && !foundOtherwise.has(memory.id) ? { linkedIn: { chatId: one.heardIn.chatId, at: one.heardIn.at } } : {};
                return { ...memory, similarity: one?.level ?? 0, ...linked };
            })
            .filter(scope.shared);
        const association = lexicalRecallList(found, scope.excludeIds, scope.candidateLimit);
        return association.length ? fuseMemoryLists([...lists, association]).slice(0, scope.candidateLimit) : fused;
    }

    /**
     * v0.8.19.1 Keyword Recall (a memory is not recalled even when its keyword is typed): the long-term memories that
     * hold a rare word of `text` (the message being answered), of this Character and of its lineage before the fork, the best
     * first (their similarity: the score relative to the best). Local, immediate and independent of the recall lane: it does
     * not wait for an Embedding model, for the Semantic Knowledge search or for a recall still running, and its result is put
     * into Unified Recall before every other candidate (unified-recall.ts withPinnedLongMemories). Nothing when Long-term
     * Memory is off for the Character.
     */
    keywordMemories(characterId: CharacterId, text: string, limit = 4): LongTermMemorySearchResult[] {
        if (!this.database?.keywordMemoryCandidates || !text.trim()) return [];
        if (!resolveCognitionProfile(loadedCharacterConfig(characterId)).longTermMemory) return [];
        const found: LongTermMemorySearchResult[] = [];
        for (const searchCharacterId of longMemorySearchCharacterIds(characterId)) {
            for (const candidate of this.database.keywordMemoryCandidates(searchCharacterId, text, limit)) {
                const { lexicalScore, ...memory } = candidate;
                const result: LongTermMemorySearchResult = { ...memory, similarity: lexicalScore };
                if (memoryWithinSharedPreForkHistory(characterId, result)) found.push(result);
            }
        }
        return found.map((memory, index) => ({ memory, index }))
            .sort((a, b) => b.memory.similarity - a.memory.similarity || a.index - b.index)
            .slice(0, Math.max(0, limit)).map(({ memory }) => memory);
    }

    /**
     * v0.8.19.42: the memories holding any of `words`, in order of time (the oldest first for "first"), of the Character and of
     * its shared history before a Fork, as keywordMemories. Local and immediate (SQLite only).
     */
    orderedMemories(characterId: CharacterId, words: readonly string[], which: "first" | "last", limit = 4): LongTermMemorySearchResult[] {
        if (!this.database?.orderedMemoryCandidates || !words.some((word) => word.trim())) return [];
        if (!resolveCognitionProfile(loadedCharacterConfig(characterId)).longTermMemory) return [];
        const found: LongTermMemorySearchResult[] = [];
        for (const searchCharacterId of longMemorySearchCharacterIds(characterId)) {
            for (const candidate of this.database.orderedMemoryCandidates(searchCharacterId, words, which, limit)) {
                const { lexicalScore, ...memory } = candidate;
                const result: LongTermMemorySearchResult = { ...memory, similarity: lexicalScore };
                if (memoryWithinSharedPreForkHistory(characterId, result)) found.push(result);
            }
        }
        return byTime(found, which).slice(0, Math.max(0, limit));
    }

    async applyResearchInterest(proposal: ResearchInterestProposal, isCurrent: () => boolean): Promise<boolean> {
        if (!validStoredResearchInterest(proposal) || !this.activationStore?.applyResearchFeedback) return false;
        return this.activationStore.applyResearchFeedback(proposal.characterId, proposal.topicKey,
            proposal.expectedTrace, interestProposalTrace(proposal), isCurrent);
    }

    /**
     * A LongMemory item that was genuinely active in the previous turn remains eligible
     * for up to three hours even if the new query is unrelated. This is what makes
     * persistence different from simply rerunning semantic search every turn.
     * T47: so are the ones the Character put under the topic in front of it (`frontTopicIds`).
     */
    private withTracedLongMemories(characterId: CharacterId, longMemories: LongTermMemorySearchResult[], traces: ActivationTraces, excludeIds: ReadonlySet<string>, frontTopicIds: readonly string[]): LongTermMemorySearchResult[] {
        const takenBackIds = new Set([...[...traces.keys()].filter((key) => key.startsWith("long:")).map((key) => key.slice("long:".length)), ...frontTopicIds]);
        if (!this.database || takenBackIds.size === 0) return longMemories;
        const already = new Set(longMemories.map((memory) => memory.id));
        const missing = [...takenBackIds].filter((id) => !already.has(id));
        if (missing.length === 0) return longMemories;
        for (const searchCharacterId of longMemorySearchCharacterIds(characterId)) {
            for (const memory of this.database.activeMemoriesByIds(searchCharacterId, missing)) {
                if (!memoryWithinSharedPreForkHistory(characterId, { ...memory, similarity: 0 })) continue;
                if ((memory.sourceMessageStartId && excludeIds.has(memory.sourceMessageStartId)) ||
                    (memory.sourceMessageEndId && excludeIds.has(memory.sourceMessageEndId))) continue;
                longMemories.push({ ...memory, similarity: 0 });
            }
        }
        return longMemories;
    }

    /**
     * v0.8.15.16: an Active Context of 1-18 is weighed by the Character's model, 19-64 keeps the
     * deterministic ranking (CPU), and 0 calls no model (activeContextLlmEnabled), whatever the type.
     * The candidates the model is given (18 at most, the largest Active Context it weighs), or null when it is not asked.
     * T47: with the candidates of the topic in front of the Character after the most active ones (shortlistWithFrontTopic).
     */
    // T348: a Concierge's or a Butler's Active Context always keeps the deterministic ranking (the fewest AI calls).
    private weighingShortlist(input: ActiveContextInput, characterConfig: Parameters<typeof activeContextLlmEnabled>[0], scored: readonly ScoredCandidate[], eligible: readonly ScoredCandidate[], activeChunks: number): ScoredCandidate[] | null {
        if (input.memoryOnly || input.domainWeighting === false || !activeContextLlmEnabled(characterConfig) || !this.domainWeighter || guidesUsers()) return null;
        const shortlist = shortlistWithFrontTopic(input, scored, eligible, activeChunks, Math.min(18, Math.max(activeChunks, activeChunks * 2)));
        return shortlist.length > 0 || Boolean(input.externalAttentionContext?.trim()) ? shortlist : null;
    }

    /** The selection as the Character's model weighs it; the activation ranking (`ranked`) when it does not answer as many as it was asked (selectionCounts). */
    private async weighedSelection(input: ActiveContextInput, shortlist: readonly ScoredCandidate[], ranked: ScoredCandidate[], activeChunks: number): Promise<{ selected: ScoredCandidate[]; domainWeighting: ActiveContextDomainWeighting | null }> {
        const { fewest, most } = selectionCounts(shortlist, activeChunks);
        try {
            const domainWeighting = await this.domainWeighter!.weigh({
                characterId: input.characterId,
                chatId: input.chatId,
                currentContext: input.preparedQuery?.text ?? queryTranscript(input.history),
                candidates: shortlist.map((candidate) => ({
                    key: candidate.key,
                    source: candidate.layer === "recent" ? "recent_episodic_memory" : "long_term_memory",
                    text: candidate.text,
                    activation: candidate.activation,
                    relevance: candidate.relevance,
                    importance: candidate.importance,
                    persistence: candidate.persistence,
                    ...(input.knownTopics?.get(candidate.key) ? { topic: input.knownTopics.get(candidate.key) } : {}),
                })),
                frontTopic: input.frontTopic,
                targetCount: most,
                fewestCount: fewest,
                externalAttentionContext: input.externalAttentionContext,
                semanticKnowledgeContext: input.semanticKnowledgeContext,
                characterContext: input.characterContext,
            });
            if (!domainWeighting) return { selected: ranked, domainWeighting: null };
            const weighted = weightedCandidates(domainWeighting, shortlist);
            if (weighted.length < fewest || weighted.length > most) return { selected: ranked, domainWeighting: null };
            return { selected: weighted, domainWeighting };
        } catch (error) {
            console.warn(`[ActiveContext] domain weighting failed for ${CHARACTERS[input.characterId]?.name ?? input.characterId}; using activation ranking: ${error instanceof Error ? error.message : String(error)}`);
            return { selected: ranked, domainWeighting: null };
        }
    }

    /** The time the Character's memories are consolidated through, in milliseconds (before every time when they never were). */
    private consolidatedThroughMs(characterId: CharacterId): number {
        const consolidatedThrough = this.database?.characterState(characterId)?.lastConsolidatedAt ?? null;
        return consolidatedThrough ? new Date(consolidatedThrough).getTime() : Number.NEGATIVE_INFINITY;
    }

    async buildActiveContext(input: ActiveContextInput): Promise<ActiveContextResult> {
        const characterConfig = loadedCharacterConfig(input.characterId);
        const profile = resolveCognitionProfile(characterConfig);
        const activeChunks = input.memoryOnly && profile.family !== "ai" ? 12 : profile.activeChunks;
        if (activeChunks === 0) return emptyActiveContext(activeChunks);

        const now = input.now ?? new Date();
        const { traces, scored, recallSource, consolidatedThroughMs } = await this.scoredCandidates(input, profile, now);
        const eligible = eligibleByActivation(scored);
        const ranked = pinnedFirst(eligible, input.pinnedCandidateKeys, activeChunks);

        const shortlist = this.weighingShortlist(input, characterConfig, scored, eligible, activeChunks);
        const { selected, domainWeighting } = shortlist ? await this.weighedSelection(input, shortlist, ranked, activeChunks) : { selected: ranked, domainWeighting: null };

        const updates = reactivatedTraces(input, selected, now);
        if (this.activationStore && updates.size > 0) await this.activationStore.updateCharacter(input.characterId, updates, now, traces);

        if (selected.length === 0 && !domainWeighting?.external) return emptyActiveContext(activeChunks, scored.length, recallSource);
        return selectedActiveContext({ input, activeChunks, selected, domainWeighting, now, traces, consolidatedThroughMs, candidateCount: scored.length, recallSource });
    }

    /**
     * The candidates for attention (from buildActiveContext, by its parts): the Recent Episodes and live-derived topics given, and
     * the LongMemory items (retrieved here unless given; with the ones active before), each scored with its activation traces.
     */
    private async scoredCandidates(input: ActiveContextInput, profile: Pick<EffectiveCognition, "longTermMemory" | "family">, now: Date): Promise<{
        traces: ActivationTraces; scored: ScoredCandidate[]; recallSource: RecallSource; consolidatedThroughMs: number;
    }> {
        const excludeIds = input.excludeMessageIds ?? new Set<string>();
        const includeLong = input.includeLongTermMemory !== false && profile.longTermMemory;
        const traces: ActivationTraces = this.activationStore && !input.memoryOnly
            ? await this.activationStore.loadCharacter(input.characterId)
            : new Map<string, ActiveContextActivationTrace>();

        const retrievedLongMemory = input.retrievedLongMemory ?? await this.retrieveLongMemoryCandidates({
            characterId: input.characterId,
            preparedQuery: input.preparedQuery,
            excludeMessageIds: excludeIds,
            includeLongTermMemory: includeLong,
            memoryOnly: input.memoryOnly,
            preferLocalFallback: input.preferLocalFallback,
        });
        const recallSource: RecallSource = includeLong ? retrievedLongMemory.recallSource : "none";
        const longMemories = includeLong ? this.withTracedLongMemories(input.characterId, [...retrievedLongMemory.memories], traces, excludeIds, frontTopicLongIds(input)) : [];

        const recent = (input.recentCandidates ?? []).map((candidate) => recentCandidateOf(candidate));
        const long = longCandidatesOf(longMemories, new Set(recent.flatMap((candidate) => candidate.sourceMessageIds)));
        const consolidatedThroughMs = this.consolidatedThroughMs(input.characterId);
        const fadings = memoryFadings(input.characterId, profile.family, long, now.getTime()); // T35: the order fades with time (the kind: this profile's)
        const scoring: ScoringContext = { input, traces, nowMs: now.getTime(), consolidatedThroughMs, fadings };
        const scored = [...recent, ...long].map((candidate) => scoredCandidate(candidate, scoring));
        return { traces, scored, recallSource, consolidatedThroughMs };
    }
}
