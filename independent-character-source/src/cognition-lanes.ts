import { recallWordingForChat } from "./recall-language.ts";
import type { ActionCompletion } from "./action-completion.ts";
import { randomUUID } from "node:crypto";
import { SqliteActiveContextStore, noInterests, preparePersistedAttention, projectPersistedAttention } from "./active-context-persistence.ts";
import { persistenceFromTrace } from "./active-context-state.ts";
import { interestProfileContext, interestProfileHash, interestProposalTrace, sameActivationTrace, validStoredResearchInterest, withResearchInterestContext, type ResearchInterestProposal, type ResearchInterestApplication } from "./research-interest-state.ts";
import { RecentResearchMemory, planRecentResearchReferences, composeRecentResearchMemory, semanticCandidatesForUnifiedRecall, type RecentResearchRequest } from "./recent-research-context.ts";
import { cognitionInputBudget } from "./cognition-context.ts";
import type { AsyncSemanticRecall } from "./semantic-knowledge-workers.ts";
import type { SemanticKnowledgeRecallClaim, SemanticKnowledgeRecallResult, SemanticRecallDiagnostics } from "./semantic-knowledge-recall.ts";
import { semanticRecallCue } from "./semantic-knowledge-context.ts";
import { rankUnifiedRecall, type UnifiedRecallResult } from "./unified-recall.ts";
import type { LongTermMemorySearchResult } from "./long-term-memory-vector-search.ts";
import type { DeliberateRecallCueResult } from "./deliberate-recall.ts";
import type { SituationKind } from "./gestalt-db.ts";
import type { ModelImageInput } from "./model.ts";
import { characterCognitionCapabilities, CHARACTERS, frontMemoryOf, frontTurnOf, recordMemories, semanticMemoryOf, type CharacterCognitionCapabilities, type CharacterDefinition } from "./character.ts"; // T132 (A48-01): frontMemoryOf
import { resolveCognitionProfile, resolveResearchThreshold, semanticKnowledgeEnabled } from "./cognition.ts";
import { researchProfileKey, researchTopicText, type ResearchActiveContextSnapshot } from "./research-active-context.ts";
import {
    type ActiveContextResult,
    type LongTermMemoryRecall,
    type PreparedRecallQuery,
    type RetrievedLongMemory,
    boundRecallQueryText,
    byTime,
    prepareRecallQueryText,
} from "./long-term-memory-recall.ts";
import {
    loadRecentEpisodicMemoryContext,
    loadRecentEpisodicMemoryForActiveContext,
    scheduleRecentEpisodicMemoryConsolidation,
    type RecentActiveContextCandidate,
    type RecentActiveContextSource,
    type RecentEpisodicMemoryContext,
} from "./recent-episodic-memory.ts";
import { isSelfSpeech } from "./speech-traffic.ts";
import { isUserMessage, recentConversationMessages, storedMessageContentForModel } from "./storage.ts";
import { sinceSleep } from "./sleep-boundary.ts"; // v0.8.22.81 (T32)
import { CHATS } from "./chats.ts";
import { liveConversationActiveContext } from "./live-active-context.ts";
import { clearlyWonView, perceptionOf } from "./perception.ts";
import { gestaltStores, viewPoints } from "./gestalt.ts"; // 0.9.56 (T47)
import { memoriesOnPoints } from "./concept-map.ts"; // 0.9.56 (T47)
import type { IdentityView } from "./acquired-identity.ts"; // 0.9.56 (T47)
import { detailedDiagnosticsEnabled } from "./detailed-diagnostics.ts";
import type { CharacterConfig } from "./config.ts";
import type { CharacterId, ChatId, StoredMessage } from "./types.ts";
import { timeWake, wokenBy } from "./reply-timing.ts";
import { inSpeechTurn, SpeechTurn } from "./speech-turn.ts";
import { characterTimeZone, chatTimeZoneOf, inChatClock, onCharacterClock } from "./time-zone.ts";

const SNAPSHOT_CHAT_LIMIT = 32;

type CognitionStimulus = {
    sequence: number;
    chatId: ChatId;
    history: StoredMessage[];
    recallPurpose: string | null;
    externalAttentionContext: string | null;
    speechWakeReason?: "late-recall" | "action-complete" | null;
    actionCompletion?: ActionCompletion | null;
    /** Speech Intent lane only: when this chat began waiting (kept when a newer word in the same chat is coalesced). */
    queuedAtMs?: number;
};

type RecentSnapshot = {
    sequence: number;
    chatId: ChatId;
    /** T132 (the 0.9.48 audit's A48-01): the memory it was read from (character.ts frontMemoryOf; undefined: the card's own). */
    memory: string | undefined;
    completedAtMs: number;
    activeSource: RecentActiveContextSource | null;
    context: RecentEpisodicMemoryContext | null;
};

type LongSnapshot = {
    sequence: number;
    chatId: ChatId;
    /** T132 (the 0.9.60 audit's A60-01): the memory it was read from (character.ts frontMemoryOf when the reading began). */
    memory: string | undefined;
    completedAtMs: number;
    preparedQuery: PreparedRecallQuery | null;
    retrieved: RetrievedLongMemory;
    result: ActiveContextResult | null;
};

type SemanticSnapshot = {
    sequence: number;
    completedAtMs: number;
    /** T132 (the 0.9.60 audit's A60-01): the memory whose research results it was searched in (frontMemoryOf when the search began). */
    memory: string | undefined;
    epoch: number;
    profileKey: string;
    queryText: string | null;
    result: SemanticKnowledgeRecallResult;
};

type ActiveSnapshot = {
    researchProfileKey?: string;
    identityKey?: string;
    restored?: boolean;
    /** T132 (A48-01): the memory its sources were read from, kept in memory only (a restored one: the card's own, as after a start). */
    memory?: string;
    sequence: number;
    chatId: ChatId;
    completedAtMs: number;
    result: ActiveContextResult | null;
};

type LateRecallCue = {
    sequence: number;
    chatId: ChatId;
    completedAtMs: number;
    result: ActiveContextResult;
};

/**
 * T125: what a Character tried to remember (deliberate recall) and chose to look at (deliberate look) while it wrote a reply,
 * which came back after the reply was written: kept in memory for the chat until a reply of that chat takes it.
 */
export type NoticedWhileSpeaking = {
    /** What came to mind, as Speech Intent's cognition context reads it. */
    note: string;
    recalled: { results: DeliberateRecallCueResult[]; memories: LongTermMemorySearchResult[]; claims: SemanticKnowledgeRecallClaim[]; situationNow: SituationKind | null; topicNow?: string | null; expectNow?: string | null } | null;
    /** What it chose to look at: its section of the attachments, its pictures, and their names. */
    looked: { section: string | null; images: ModelImageInput[]; names: string[] } | null;
};

type GenerationCutoff = {
    sequence: number;
    atMs: number;
};

type LaneQueue = {
    running: boolean;
    pending: Map<ChatId, CognitionStimulus>;
    /** v0.8.15.159: the chat whose stimulus the lane is working on (none between two). */
    current?: ChatId;
};

type CharacterLaneState = {
    nextSequence: number;
    /** T349: the newest message the Active Context is to be made for (its own utterance is not one: weighsFor): one made for an older message is outdated. */
    activeSequence: number;
    interestEpoch: number;
    latestByChat: Map<ChatId, CognitionStimulus>;
    recentLane: LaneQueue;
    longLane: LaneQueue;
    activeLane: LaneQueue;
    semanticLane: LaneQueue;
    speechIntentLane: LaneQueue;
    /** T126: its wakes that let the turn go once the reply was written, still typing or publishing it. */
    speechLetGo: number;
    semanticEpoch: number;
    semanticSnapshots: Map<ChatId, SemanticSnapshot>;
    lateSemanticByChat: Map<ChatId, SemanticSnapshot>;
    recentSnapshots: Map<ChatId, RecentSnapshot>;
    longSnapshots: Map<ChatId, LongSnapshot>;
    activeSnapshot: ActiveSnapshot | null;
    lateRecallByChat: Map<ChatId, LateRecallCue>;
    /** T125: what came to mind while it wrote a reply, until a reply takes it (holdNoticedWhileSpeaking). */
    noticedByChat: Map<ChatId, NoticedWhileSpeaking>;
    generationCutoffByChat: Map<ChatId, GenerationCutoff>;
    /** v0.8.15.159: chats whose Active Context waits for their memory lanes (Recent, Long, Semantic) to finish. */
    activeDeferred: Set<ChatId>;
};

export type CognitionPromptSnapshot = {
    sequence: number;
    activeContext: string | null;
    /** v0.8.15.36: the long-term memories shown in activeContext; the utterance leaves them out of Unified Recall. */
    activeLongMemoryIds: string[];
    /** v0.8.19.71: their texts by id (how each is written in activeContext), to tell which survived the input budget's fit. */
    activeLongMemoryTexts?: Record<string, string>;
    recentEpisodicMemory: string | null;
    /** v0.8.19.37: the messages that recentEpisodicMemory holds, which a cue by words does not look at (recent-episodic-memory.ts heldForRecallByWords). */
    recentEpisodicHeldIds?: string[];
    /** Speech Intent's decision reads it (speech-intent.ts); the utterance itself uses unifiedRecall. */
    longMemory: string | null;
    /** Legacy diagnostic projection. Generation uses unifiedRecall. */
    semanticKnowledge: SemanticKnowledgeRecallResult | null;
    semanticSequence: number;
    unifiedRecall: UnifiedRecallResult | null;
    unifiedSequence: number;
    recentResearchKnowledge?: SemanticKnowledgeRecallResult | null;
    /** T125: what came to mind while it wrote its last reply in this chat and is not said yet (none: null). */
    noticedWhileSpeaking?: string | null;
};

/** The prompt snapshot of a Character the lanes have no state for. */
/** T132: the Character as its Semantic Knowledge recall reads it: with the memory of the persona unit in front (none: the card's own). */
function semanticCharacterOf(characterId: string, sex: string | undefined): { id: string; sex?: string; memory?: string; reads?: string[]; live?: string[] } {
    return { id: characterId, sex, ...semanticMemoryOf(characterId) };
}

function emptyPromptSnapshot(): CognitionPromptSnapshot {
    return { sequence: 0, activeContext: null, activeLongMemoryIds: [], recentEpisodicMemory: null, longMemory: null,
        semanticKnowledge: null, semanticSequence: 0, unifiedRecall: null, unifiedSequence: 0 };
}

/**
 * The Unified Recall of a prompt snapshot: the newer of the long-term recall and the Semantic Knowledge search of this chat
 * gives the sequence and the query; Semantic Knowledge joins only when its search is of that sequence and query.
 * v0.8.19.1 (memories are not recalled): the long-term memories recalled last for this chat are given even when
 * the Semantic Knowledge search has completed for a newer message already (until v0.8.19.0 they were left out until the
 * long-term recall of that message had completed too, so a memory already found disappeared for a while, also with Autonomous research
 * results on and nothing in it). They are of this chat's conversation a message earlier at most; the words of the newest
 * message are covered by Keyword Recall.
 */
function snapshotUnifiedRecall(characterId: CharacterId, long: LongSnapshot | undefined, semantic: SemanticSnapshot | null,
    research: SemanticKnowledgeRecallResult | null): { semanticSequence: number; unifiedRecall: UnifiedRecallResult | null; unifiedSequence: number } {
    const { semanticSequence, unifiedSequence, semanticQuery, queryText } = snapshotRecallQuery(long, semantic);
    const unifiedLong = long ? long.retrieved.memories : [];
    const unifiedSemantic = semantic && semanticSequence === unifiedSequence && semanticQuery === queryText
        ? semanticCandidatesForUnifiedRecall(research, semantic.result) : null;
    const unifiedRecall = unifiedSequence > 0 ? rankUnifiedRecall({
        characterId,
        queryText,
        longMemories: unifiedLong,
        semanticKnowledge: unifiedSemantic,
    }) : null;
    return { semanticSequence, unifiedRecall, unifiedSequence };
}

/** The sequence and query of a prompt snapshot's Unified Recall: those of the newer of the long-term recall and the Semantic Knowledge search. */
function snapshotRecallQuery(long: LongSnapshot | undefined, semantic: SemanticSnapshot | null):
    { semanticSequence: number; unifiedSequence: number; semanticQuery: string | null; queryText: string | null } {
    const longSequence = long?.sequence ?? 0;
    const semanticSequence = semantic?.sequence ?? 0;
    const unifiedSequence = Math.max(longSequence, semanticSequence);
    const longQuery = long?.preparedQuery?.text ?? null;
    const semanticQuery = semantic?.queryText ?? null;
    const queryText = longSequence === unifiedSequence ? longQuery
        : semanticSequence === unifiedSequence ? semanticQuery : null;
    return { semanticSequence, unifiedSequence, semanticQuery, queryText };
}

/** The recent episodic memory of a prompt snapshot and, with it, the messages it holds (v0.8.19.37). */
function recentEpisodicFields(composed: { content: string | null }, recent: RecentSnapshot | undefined):
    Pick<CognitionPromptSnapshot, "recentEpisodicMemory" | "recentEpisodicHeldIds"> {
    return {
        recentEpisodicMemory: composed.content,
        recentEpisodicHeldIds: composed.content ? [...(recent?.context?.heldMessageIds ?? [])] : [], // v0.8.19.37
    };
}

/** v0.8.15.36 / v0.8.19.71: the long-term memories shown in the Active Context, their ids and their texts by id (none without it). */
/**
 * T330: the Active Context is one for all the Character's chats, the dates and times of its records on the zone for all chats. Read
 * for a chat with a time zone of its own (whose prompt names that zone for its dates and times), it says which zone its own are in:
 * a fact, in a line after its heading.
 */
function activeContextFor(content: string | null, chatId: ChatId): string | null {
    const own = characterTimeZone();
    if (!content || chatTimeZoneOf(chatId) === own) return content;
    const head = content.indexOf("\n") + 1;
    return head ? `${content.slice(0, head)}- The dates and times on the records of this section are in the time zone ${own}.\n${content.slice(head)}` : content;
}

function activeLongMemories(activeContext: string | null, active: ActiveContextResult | null):
    Pick<CognitionPromptSnapshot, "activeLongMemoryIds" | "activeLongMemoryTexts"> {
    if (!activeContext || !active) return { activeLongMemoryIds: [], activeLongMemoryTexts: {} };
    const selections = active.selections;
    return {
        activeLongMemoryIds: selections.filter((selection) => selection.layer === "long")
            .map((selection) => {
                if (!selection.key.startsWith("long:")) throw new Error(`Active Context long-term memory key without its id: ${selection.key}`);
                return selection.key.slice("long:".length);
            }),
        activeLongMemoryTexts: Object.fromEntries(selections.filter((selection) => selection.layer === "long" && selection.key.startsWith("long:"))
            .map((selection) => [selection.key.slice("long:".length), selection.text])),
    };
}

function emptyLane(): LaneQueue {
    return { running: false, pending: new Map() };
}

function emptyState(): CharacterLaneState {
    return {
        nextSequence: 0,
        activeSequence: 0,
        interestEpoch: 0,
        latestByChat: new Map(),
        recentLane: emptyLane(),
        longLane: emptyLane(),
        activeLane: emptyLane(),
        semanticLane: emptyLane(),
        speechIntentLane: emptyLane(),
        speechLetGo: 0,
        semanticEpoch: 0,
        semanticSnapshots: new Map(),
        lateSemanticByChat: new Map(),
        recentSnapshots: new Map(),
        longSnapshots: new Map(),
        activeSnapshot: null,
        lateRecallByChat: new Map(),
        noticedByChat: new Map(),
        generationCutoffByChat: new Map(),
        activeDeferred: new Set(),
    };
}

function enqueueLatest(lane: LaneQueue, stimulus: CognitionStimulus): void {
    // Coalesce repeated events from the same chat while preserving other simultaneous chats.
    lane.pending.delete(stimulus.chatId);
    lane.pending.set(stimulus.chatId, stimulus);
}

/** v0.8.13.55: no chat waits for a Speech Intent decision longer than this before it is taken ahead of any priority. */
export const SPEECH_INTENT_MAX_WAIT_MS = 60_000;
/**
 * v0.8.13.55: which chat the (single, per Character) Speech Intent lane considers next. Decisions stay one at a time;
 * only the order changes: a chat waiting past SPEECH_INTENT_MAX_WAIT_MS first (longest first); then a chat whose last
 * word is from a USER or names the Character; then the rest. Ties go to the chat that has waited longest.
 */
export function nextSpeechIntentChat(pending: ReadonlyMap<ChatId, Pick<CognitionStimulus, "history" | "queuedAtMs">>,
    characterName: string | undefined, nowMs = Date.now()): ChatId | null {
    let best: { chatId: ChatId; rank: number; queuedAtMs: number } | null = null;
    for (const [chatId, stimulus] of pending) {
        const { rank, queuedAtMs } = speechIntentRank(stimulus, characterName, nowMs);
        if (!best || rank > best.rank || (rank === best.rank && queuedAtMs < best.queuedAtMs)) best = { chatId, rank, queuedAtMs };
    }
    return best?.chatId ?? null;
}

/** v0.8.13.55 (R24: from nextSpeechIntentChat): a waiting chat's place: 2 waiting too long, 1 its last word from a USER or naming the Character, else 0; and since when it waits. */
function speechIntentRank(stimulus: Pick<CognitionStimulus, "history" | "queuedAtMs">, characterName: string | undefined, nowMs: number): { rank: number; queuedAtMs: number } {
    const queuedAtMs = stimulus.queuedAtMs ?? nowMs;
    const last = stimulus.history.at(-1);
    const addressed = Boolean(last && (last.userId || (characterName && last.speakerId !== undefined
        && last.content?.includes(characterName))));
    return { rank: nowMs - queuedAtMs >= SPEECH_INTENT_MAX_WAIT_MS ? 2 : addressed ? 1 : 0, queuedAtMs };
}

/** 0.9.18 (from searchSemanticRecall, R13): what a search of its research memory may take of its input budget. */
function semanticRecallTokens(character: CharacterDefinition): number {
    return Math.max(0, Math.min(16000, Math.floor(cognitionInputBudget(character.model) * 0.20)));
}

/** 0.9.18 (from searchSemanticRecall, R13): the identity its interpretations are matched with in a chat (that chat's when it takes part). */
function semanticContextIn(character: CharacterDefinition, characterId: CharacterId, chatId: ChatId): string | undefined {
    return CHATS[chatId]?.participantIds.includes(characterId) && typeof character.semanticInterpretationContextForChat === "function"
        ? character.semanticInterpretationContextForChat(CHATS[chatId]!)
        : character.semanticInterpretationContext;
}

function takePending(lane: LaneQueue): CognitionStimulus | null {
    const first = lane.pending.entries().next();
    if (first.done) { lane.current = undefined; return null; }
    const [chatId, stimulus] = first.value;
    lane.pending.delete(chatId);
    lane.current = chatId;
    return stimulus;
}

/** T125: what came to mind before (not taken yet) and what came now, one after the other (each memory and attachment once). */
export function mergedNoticed(before: NoticedWhileSpeaking, now: NoticedWhileSpeaking): NoticedWhileSpeaking {
    return { note: [before.note, now.note].filter(Boolean).join("\n\n"), recalled: mergedRecalled(before.recalled, now.recalled), looked: mergedLooked(before.looked, now.looked) };
}
function mergedRecalled(before: NoticedWhileSpeaking["recalled"], now: NoticedWhileSpeaking["recalled"]): NoticedWhileSpeaking["recalled"] {
    if (!before || !now) return now ?? before;
    const kept = new Set(before.memories.map((memory) => memory.id)), keptClaims = new Set(before.claims.map((claim) => claim.claimId));
    return { results: [...before.results, ...now.results], memories: [...before.memories, ...now.memories.filter((memory) => !kept.has(memory.id))],
        claims: [...before.claims, ...now.claims.filter((claim) => !keptClaims.has(claim.claimId))], // 0.9.18 (T217, G3)
        situationNow: now.situationNow ?? before.situationNow, topicNow: now.topicNow ?? before.topicNow, expectNow: now.expectNow ?? before.expectNow };
}
function mergedLooked(before: NoticedWhileSpeaking["looked"], now: NoticedWhileSpeaking["looked"]): NoticedWhileSpeaking["looked"] {
    if (!before || !now) return now ?? before;
    const seen = new Set(before.names), added = now.names.filter((name) => !seen.has(name));
    if (!added.length) return before;
    return { section: [before.section, now.section].filter(Boolean).join("\n\n") || null,
        images: [...before.images, ...now.images.filter((image) => !seen.has(image.filename))], names: [...before.names, ...added] };
}

/**
 * Whether an Active Context made from what was read at `interestEpoch` from `memory` is of what is no longer the Character's: its
 * interests were changed meanwhile, or (T132, A48-01) another persona unit's memory is in front now. It is made again then.
 */
function madeFromBefore(state: CharacterLaneState, characterId: CharacterId, interestEpoch: number, read: FrontRead): boolean {
    return interestEpoch !== state.interestEpoch || !stillInFront(characterId, read);
}

/** T132 (A60-01-R): the memory in front when a reading began, and how many times it had changed then (character.ts frontTurnOf). */
type FrontRead = { memory: string | undefined; turn: number };
function frontReadOf(characterId: CharacterId): FrontRead {
    return { memory: frontMemoryOf(characterId), turn: frontTurnOf(characterId) };
}
/** T132 (A48-01, A60-01, A60-01-R): whether the memory in front is the one a reading began with and has not changed in between. */
function stillInFront(characterId: CharacterId, read: FrontRead): boolean {
    return read.memory === frontMemoryOf(characterId) && read.turn === frontTurnOf(characterId);
}

/**
 * 0.9.56 (R13: one place for its shape): the lane's Active Context of a result it did not make by the recall (no interests, or the
 * set of the view the Character turned to), of the Character's profile now.
 */
function heldSnapshot(character: CharacterDefinition, sequence: number, chatId: ChatId, completedAtMs: number, result: ActiveContextResult): ActiveSnapshot {
    return { researchProfileKey: researchProfileKey(character.config), identityKey: interestProfileHash(interestProfileContext(character)),
        sequence, chatId, completedAtMs, result };
}

/** 0.9.56 (T47): the request with the memories of a view the Character has come into for the first time (none: as it was). */
function withViewMemories<Request extends object>(request: Request, viewMemoryIds: readonly string[]): Request & { viewMemoryIds?: readonly string[] } {
    return viewMemoryIds.length ? { ...request, viewMemoryIds } : request;
}

/**
 * T132 (A48-01; the 0.9.51.2 audit's A512-01): the memory a reading is for: a reply's, the one of the persona unit that began it
 * (chat.ts ReplyRun.memory), though another is in front now; else the memory in front now.
 */
export type MemoryRead = { memory: string | undefined };
/** T132 (A48-01): the chat's Recent Episodic snapshot when it was read from the memory in front now (else none: not given, still to read). */
function recentOfFront(state: CharacterLaneState, characterId: CharacterId, chatId: ChatId): RecentSnapshot | undefined {
    return recentOfMemory(state, chatId, { memory: frontMemoryOf(characterId) });
}
/** T132 (A512-01): the chat's Recent Episodic snapshot when it was read from `read`'s memory (else none: not given). */
function recentOfMemory(state: CharacterLaneState, chatId: ChatId, read: MemoryRead): RecentSnapshot | undefined {
    return ofMemory(state.recentSnapshots.get(chatId), read);
}
/**
 * T132 (A48-01, A60-01): a snapshot when it was read from `read`'s memory (else none: one read for another persona unit is not given to
 * this one; the reading of this one's comes in its place).
 */
function ofMemory<T extends { memory?: string }>(snapshot: T | undefined, read: MemoryRead): T | undefined {
    return snapshot && snapshot.memory === read.memory ? snapshot : undefined;
}

function rememberSnapshot<T>(map: Map<ChatId, T>, chatId: ChatId, value: T): void {
    map.delete(chatId);
    map.set(chatId, value);
    while (map.size > SNAPSHOT_CHAT_LIMIT) {
        const oldest = map.keys().next();
        if (oldest.done) break;
        map.delete(oldest.value);
    }
}

/** Whether a state kept in memory was made under another research profile, or by another identity, than the Character has now. */
function isOfAnotherConfiguration(snapshot: Pick<ActiveSnapshot, "researchProfileKey" | "identityKey">, character: (typeof CHARACTERS)[string]): boolean {
    if (snapshot.researchProfileKey !== researchProfileKey(character.config)) return true;
    return Boolean(snapshot.identityKey) && snapshot.identityKey !== interestProfileHash(interestProfileContext(character));
}

/** What one message's Active Context is made from (CognitionLaneCoordinator.activeContextSources). */
type ActiveContextSources = {
    cognition: CharacterCognitionCapabilities;
    live: StoredMessage[];
    liveOnly: { candidates: RecentActiveContextCandidate[]; pinnedKeys: Set<string> } | null;
    recentCandidates: readonly RecentActiveContextCandidate[];
    excludeMessageIds: Set<string>;
    preparedQuery: PreparedRecallQuery | null;
    retrievedLongMemory: RetrievedLongMemory;
};

/** v0.8.22.85 (R24: from applyResearchInterest's isCurrent): the Character, its profile and this session's sequence are those the proposal was made for. */
function researchOwnerUnchanged(proposal: ResearchInterestProposal, character: CharacterDefinition, sessionId: string, state: CharacterLaneState): boolean {
    return validStoredResearchInterest(proposal) && character.config.sex !== "ai"
        && resolveCognitionProfile(character.config).activeChunks !== 0
        && interestProfileHash(interestProfileContext(character)) === proposal.profileHash
        && proposal.causality.sessionId === sessionId && proposal.causality.sequence === state.nextSequence
        && state.activeSnapshot?.researchProfileKey === researchProfileKey(character.config);
}

/** v0.8.22.85 (R24: from applyResearchInterest): the research's result on the topic's trace, its selection and Active Context's text. */
function applyInterestToSnapshot(proposal: ResearchInterestProposal, result: NonNullable<NonNullable<CharacterLaneState["activeSnapshot"]>["result"]>): void {
    const item = result.researchSnapshot!.items.find((entry) => entry.key === proposal.topicKey)!;
    item.trace = interestProposalTrace(proposal);
    const current = persistenceFromTrace(item.trace, item.layer, Date.now(), item.recentAlreadyConsolidated, resolveResearchThreshold(CHARACTERS[proposal.characterId]?.config));
    result.selections = result.selections.map((entry) => entry.key === item.key
        ? { ...entry, activation: current, persistence: current, reactivated: false } : entry)
        .sort((a, b) => b.activation - a.activation);
    result.interestBaseContent ??= result.content;
    result.content = withResearchInterestContext(result.interestBaseContent, result.researchSnapshot!.items);
}

/** v0.8.23.23.1 (R24: from startSemanticLane): the detailed log lines of one Semantic Recall read (its queries and ranked candidates). */
function logSemanticRecallDiagnostics(characterName: string, diagnostic: SemanticRecallDiagnostics): void {
    const oneLine = (value: string, max = 180): string => {
        const compact = value.replaceAll(/\s+/gu, " ").trim();
        return compact.length <= max ? compact : `${compact.slice(0, max - 3)}...`;
    };
    console.log(`[SemanticRecallQuery] ${characterName}: mode=${diagnostic.mode} currentChars=${Array.from(diagnostic.currentQueryText).length} ` +
        `contextChars=${Array.from(diagnostic.contextQueryText).length} current="${oneLine(diagnostic.currentQueryText)}" ` +
        `context="${oneLine(diagnostic.contextQueryText)}"`);
    const ranked = diagnostic.candidates.map((candidate) =>
        `${candidate.rank}:${candidate.outcome}:${candidate.matchBasis}:` +
        `cur=${candidate.currentQueryScore.toFixed(3)},ctx=${candidate.contextQueryScore.toFixed(3)},rank=${candidate.rankScore.toFixed(3)}:` +
        `${candidate.claimId}:"${oneLine(candidate.claimText, 96)}"`).join(" | ");
    console.log(`[SemanticRecallRank] ${characterName}: eligible=${diagnostic.eligibleCount} shown=${diagnostic.shownCount} omitted=${diagnostic.omittedCount}` +
        (ranked ? ` | ${ranked}` : ""));
}

/**
 * v0.6.9 cognition scheduler.
 *
 * Each Character owns five independent asynchronous lanes:
 *   - Active Context
 *   - Recent Episodic Memory
 *   - LongMemory recall
 *   - Semantic Recall (reader Worker)
 *   - Speech Intent (owner-only speaking decision)
 *
 * A lane serializes its own work, but never awaits any other lane and never
 * blocks character generation. Generation reads only completed snapshots. Same-chat bursts
 * are coalesced; different simultaneous chats remain queued so multi-browser use is preserved.
 */
export class CognitionLaneCoordinator {
    private readonly sessionId = randomUUID();
    private readonly states = new Map<CharacterId, CharacterLaneState>();
    private readonly recall?: LongTermMemoryRecall;
    private readonly semanticRecall?: AsyncSemanticRecall;
    private readonly recentResearch?: RecentResearchMemory;
    private speechIntentHandler?: (input: { characterId: CharacterId; sequence: number; chatId: ChatId; history: readonly StoredMessage[]; speechWakeReason?: "late-recall" | "action-complete" | null; actionCompletion?: ActionCompletion | null }) => Promise<void>;
    private readonly persistence?: SqliteActiveContextStore;
    private readonly restoredIds = new Set<string>();
    private shuttingDown = false;
    private readonly idleWaiters = new Set<() => void>();

    constructor(recall?: LongTermMemoryRecall, semanticRecall?: AsyncSemanticRecall, persistence?: SqliteActiveContextStore) {
        this.recall = recall;
        this.semanticRecall = semanticRecall;
        // v0.8.15.139: the topics' query vectors are kept with the Active Context (a start does not make them again).
        if (semanticRecall) this.recentResearch = new RecentResearchMemory(semanticRecall, () => this.notifyIdleWaiters(),
            (characterId, vectors) => this.persistence?.keepQueryVectors(characterId, vectors));
        this.persistence = persistence;
    }

    /**
     * Startup/new owner only, after card and DB initialization, before dispatchers start.
     * v0.8.22.40 (R10): a kept Active Context that is there and cannot be read is an error that goes to the caller (the start
     * fails with it). It was said in the log, the Character went on without it, and the next save wrote over it.
     */
    restoreActiveContexts(now = new Date()): void {
        const persistence = this.persistence;
        if (!persistence || this.shuttingDown) return;
        for (const [id, state] of this.states) this.recheckKept(persistence, id, state, now);
        for (const character of Object.values(CHARACTERS)) this.restoreSaved(persistence, character, now);
        for (const [id, state] of this.states) this.refreshRecentResearch(id, state);
    }

    /** v0.8.22.40 (out of restoreActiveContexts, by role): the state kept in memory of a Character that is gone, or whose configuration no longer is the state's, is let go; a changed floor is saved. */
    private recheckKept(persistence: SqliteActiveContextStore, id: CharacterId, state: CharacterLaneState, now: Date): void {
        const character = CHARACTERS[id];
        if (!character) { this.states.delete(id); this.restoredIds.delete(id); persistence.forget(id); this.recentResearch?.clear(id); return; }
        if (state.activeSnapshot && isOfAnotherConfiguration(state.activeSnapshot, character)) {
            // Explicit configuration invalidation is not an incomplete computation.
            state.activeSnapshot = null;
            if (character.config.sex !== "ai") this.persistEmptyContext(id, state, now);
            else persistence.forget(id);
        }
        if (state.activeSnapshot?.result && character.config.sex !== "ai") {
            const result = state.activeSnapshot.result;
            const rebound = preparePersistedAttention(id, result, character.config, now);
            if ((result.researchSnapshot?.items ?? []).some((item, index) =>
                item.trace.retentionFloor !== rebound.researchSnapshot!.items[index]?.trace.retentionFloor)) {
                this.persistActiveContext(id, state, now);
            }
        }
    }

    /** v0.8.22.40 (out of restoreActiveContexts, by role): the Active Context kept for a Character that has none in memory is taken up, once. */
    private restoreSaved(persistence: SqliteActiveContextStore, character: (typeof CHARACTERS)[string], now: Date): void {
        if (this.restoredIds.has(character.id) || this.states.get(character.id)?.activeSnapshot) return;
        const saved = persistence.loadSnapshot(character, now); // what cannot be read throws: it is not "restored" (nothing is saved over it)
        this.restoredIds.add(character.id);
        if (!saved) return;
        const state = this.state(character.id);
        state.activeSnapshot = { researchProfileKey: saved.profileKey, identityKey: saved.identityKey,
            sequence: 0, chatId: saved.chatId, completedAtMs: Date.parse(saved.savedAt), restored: true,
            result: saved.result };
        console.log(`[ActiveContextRestore] ${character.id}: items=${saved.result.selections.length} / threshold=${resolveResearchThreshold(character.config)} / revision=${saved.revision}`);
    }

    private recentResearchRequest(characterId: string, state: CharacterLaneState): RecentResearchRequest | null {
        const character = CHARACTERS[characterId];
        if (!character || !this.semanticRecall) return null;
        // T132: its research results are of the memories the persona unit in front reads
        return planRecentResearchReferences({ character: { ...character.config, id: characterId, ...semanticMemoryOf(characterId) },
            characterContext: character.semanticInterpretationContext ?? "",
            attention: this.researchSnapshot(characterId), knowledgeEpoch: state.semanticEpoch,
            maxTokens: Math.max(0, Math.min(6000, Math.floor(cognitionInputBudget(character.model) * 0.12))),
            retryRevision: state.nextSequence, knownQueryVectors: this.persistence?.queryVectors(characterId) ?? [] });
    }

    private refreshRecentResearch(characterId: string, state: CharacterLaneState): void {
        if (this.shuttingDown || !this.recentResearch) return;
        const request = this.recentResearchRequest(characterId, state);
        if (request) this.recentResearch.update(request);
        else this.recentResearch.clear(characterId);
    }

    private persistEmptyContext(characterId: string, state: CharacterLaneState, now = new Date()): void {
        const character = CHARACTERS[characterId];
        if (!character || character.config.sex === "ai" || !this.persistence) return;
        // 0.9.56 (R13): the one empty Active Context of the store, held as the lane holds one it did not make (heldSnapshot). Its
        // empty research snapshot is the one the save gave it before (preparePersistedAttention sets snapshot.result): nothing changes.
        state.activeSnapshot = heldSnapshot(character, state.nextSequence, "", now.getTime(), noInterests(character, now));
        this.persistActiveContext(characterId, state, now);
    }

    private persistActiveContext(characterId: string, state: CharacterLaneState, now = new Date()): boolean {
        const character = CHARACTERS[characterId], snapshot = state.activeSnapshot;
        if (!this.persistence || !character || character.config.sex === "ai" || !snapshot?.result) return true;
        // T132 (A48-01): one made from a separate persona's memory stays in memory only; the saved one, restored at a start (the card in
        // front), is the card's own
        if (snapshot.memory !== undefined) return true;
        try {
            snapshot.result = preparePersistedAttention(characterId, snapshot.result, character.config, now);
            this.persistence.saveSnapshot(character, snapshot.result, snapshot.chatId, now);
            return true;
        } catch (error) {
            console.error(`[ActiveContextSave] ${characterId}: ${error instanceof Error ? error.message : String(error)}`);
            return false;
        }
    }

    /**
     * 0.9.56 (T47): the view the Character's interests now are of, with the contextual identities it had in front in it (persistence
     * identityView). None for a reading of a separate persona's memory (the 0.9.56 audit's A56-01: the view and its identities are
     * the card's own, as its saved interests are: T132, A48-01).
     */
    identityView(characterId: string, read: MemoryRead = { memory: frontMemoryOf(characterId as CharacterId) }): IdentityView | null {
        return read.memory === undefined ? this.persistence?.identityView(characterId) ?? null : null;
    }

    /**
     * 0.9.56 (T47): the contextual identities a reply the Character used gave in `view` are those it had in front there (persistence
     * linkIdentities). Not those of a reply begun with a separate persona's memory (A56-01: the card's store is not changed by it).
     */
    linkIdentities(characterId: string, view: string, ids: readonly string[], read: MemoryRead): void {
        if (read.memory === undefined) this.persistence?.linkIdentities(characterId, view, ids);
    }

    /** T47: the Character's interests now (its Active Context: none when it has none yet), each with the topic it put it under. */
    activeInterests(characterId: string): Array<{ key: string; text: string; topic?: string }> {
        const active = this.currentActiveResult(characterId);
        return active ? active.selections.map(({ key, text, topic }) => ({ key, text, ...(topic ? { topic } : {}) })) : [];
    }

    /**
     * T47: the topic each of the Character's interests is under: the names kept in its database (also of the interests that
     * left its Active Context), and over them the ones of its Active Context now.
     */
    private knownTopicsOf(characterId: string): Map<string, string> {
        const topics = this.persistence ? this.persistence.knownTopics(characterId) : new Map<string, string>();
        for (const item of this.activeInterests(characterId)) if (item.topic) topics.set(item.key, item.topic);
        return topics;
    }

    /** Pure projection shared with speech; no I/O, activation or work scheduling. */
    private currentActiveResult(characterId: string, read: MemoryRead = { memory: frontMemoryOf(characterId as CharacterId) }): ActiveContextResult | null {
        const snapshot = this.states.get(characterId)?.activeSnapshot, character = CHARACTERS[characterId];
        if (!snapshot?.result || !character || character.config.sex === "ai"
            || resolveCognitionProfile(character.config).activeChunks === 0) return null;
        if (snapshot.memory !== read.memory) return null; // T132 (A48-01, A512-01): made from another memory than the one read for
        if (this.persistence && (snapshot.researchProfileKey !== researchProfileKey(character.config)
            || snapshot.identityKey !== interestProfileHash(interestProfileContext(character)))) return null;
        return this.persistence ? projectPersistedAttention(snapshot.result, character.config) : snapshot.result;
    }

    flushActiveContexts(): void { this.persistence?.flush(); }

    setSpeechIntentHandler(handler: ((input: { characterId: CharacterId; sequence: number; chatId: ChatId; history: readonly StoredMessage[]; speechWakeReason?: "late-recall" | "action-complete" | null; actionCompletion?: ActionCompletion | null }) => Promise<void>) | undefined): void {
        this.speechIntentHandler = handler;
    }

    wakeSpeechIntent(input: { characterId: CharacterId; chatId: ChatId; history: readonly StoredMessage[]; speechWakeReason?: "late-recall" | "action-complete" | null; actionCompletion?: ActionCompletion | null }): void {
        if (this.shuttingDown || !this.speechIntentHandler || !CHARACTERS[input.characterId]) return;
        const state = this.state(input.characterId);
        // Coalesced in place: a newer word in a waiting chat replaces its stimulus without sending it to the back.
        const waitingSince = state.speechIntentLane.pending.get(input.chatId)?.queuedAtMs;
        state.speechIntentLane.pending.set(input.chatId, { sequence: state.nextSequence, chatId: input.chatId,
            history: input.history.map((message) => ({ ...message })), recallPurpose: null, externalAttentionContext: null,
            speechWakeReason: input.speechWakeReason ?? null, actionCompletion: input.actionCompletion ? structuredClone(input.actionCompletion) : null,
            queuedAtMs: waitingSince ?? Date.now() });
        this.startSpeechIntentLane(input.characterId, state);
    }

    private startSpeechIntentLane(characterId: CharacterId, state: CharacterLaneState): void {
        if (state.speechIntentLane.running || !this.speechIntentHandler || this.shuttingDown) return;
        state.speechIntentLane.running = true;
        void (async () => {
            try {
                while (!this.shuttingDown) {
                    const nextChatId = nextSpeechIntentChat(state.speechIntentLane.pending, CHARACTERS[characterId]?.name);
                    const stimulus = nextChatId === null ? null : state.speechIntentLane.pending.get(nextChatId) ?? null;
                    if (!stimulus) break;
                    state.speechIntentLane.pending.delete(nextChatId!);
                    await this.runSpeechWake(characterId, state, stimulus);
                }
            } finally {
                state.speechIntentLane.running = false;
                if (!this.shuttingDown && state.speechIntentLane.pending.size) this.startSpeechIntentLane(characterId, state);
                this.notifyIdleWaiters();
            }
        })();
    }

    /**
     * One wake of the Character's Speech Intent, until it ends or (T126) lets the turn go once its reply is written: the rest
     * (typing, publishing, what follows the reply) goes on, and the lane is not idle until it ends.
     */
    private async runSpeechWake(characterId: CharacterId, state: CharacterLaneState, stimulus: CognitionStimulus): Promise<void> {
        const turn = new SpeechTurn();
        let ended = false;
        // T122: the wake timed from the message that woke it (reply-timing.ts)
        // T330: what the wake reads, writes and searches is on the clock of its chat (the chat's own time zone when it has one)
        const wake = inSpeechTurn(turn, () => inChatClock(stimulus.chatId, () => timeWake({ characterId, chatId: stimulus.chatId, queuedAtMs: stimulus.queuedAtMs ?? Date.now(), message: wokenBy(stimulus.history, characterId), reason: stimulus.speechWakeReason ?? null },
            async () => this.speechIntentHandler?.({ characterId, sequence: stimulus.sequence,
                chatId: stimulus.chatId, history: stimulus.history, speechWakeReason: stimulus.speechWakeReason ?? null, actionCompletion: stimulus.actionCompletion ?? null }))))
            .catch((error: unknown) => {
                if (!(error instanceof Error && error.name === "AbortError")) console.error(`[SpeechIntent] ${characterId}: ${String(error)}`);
            })
            .finally(() => { ended = true; });
        await Promise.race([wake, turn.released]);
        if (ended) return;
        state.speechLetGo += 1;
        void wake.finally(() => { state.speechLetGo -= 1; this.notifyIdleWaiters(); });
    }

    schedule(input: {
        characterId: CharacterId;
        chatId: ChatId;
        history: readonly StoredMessage[];
        recallPurpose?: string | null;
        externalAttentionContext?: string | null;
    }): number {
        if (this.shuttingDown) return 0;
        const character = CHARACTERS[input.characterId];
        if (!character) return 0;
        const state = this.state(input.characterId);
        const sequence = ++state.nextSequence;
        const profile = resolveCognitionProfile(character.config);
        // v0.8.22.81 (T32): what the lanes take of the conversation is after the Character's boundary after sleep, and the
        // files of the latest message only when that message is after it
        const awake = sinceSleep(input.characterId, profile, input.history);
        const latestAwake = awake.length > 0 && awake.at(-1) === input.history.at(-1);
        const stimulus: CognitionStimulus = {
            sequence,
            chatId: input.chatId,
            history: awake.map((message) => ({ ...message })),
            recallPurpose: input.recallPurpose?.trim() || null,
            externalAttentionContext: latestAwake ? input.externalAttentionContext?.trim() || null : null,
        };
        state.latestByChat.set(input.chatId, stimulus);

        this.queueMemoryLanes(input.characterId, state, stimulus, character.config);

        // v0.8.15.159: after the memory lanes this message starts (below, after the Semantic lane is queued too; deferActive).
        const activeWanted = profile.activeChunks > 0 && Boolean(this.recall);
        if (profile.activeChunks === 0) this.dropActiveContext(input.characterId, state);

        this.queueSemanticLane(input.characterId, state, stimulus, profile);
        if (activeWanted && this.weighsFor(input.characterId, state, character, stimulus)) {
            state.activeSequence = sequence;
            this.deferActive(input.characterId, state, input.chatId);
        }
        this.refreshRecentResearch(input.characterId, state);
        this.wakeSpeechIntent(input);
        return sequence;
    }

    /** The episodic and long-term memory lanes take the message, each while it is on; one that is off forgets what it had of the chat. */
    private queueMemoryLanes(characterId: CharacterId, state: CharacterLaneState, stimulus: CognitionStimulus, config: CharacterConfig): void {
        const cognition = characterCognitionCapabilities(config);
        if (cognition.episodicMemory) {
            enqueueLatest(state.recentLane, stimulus);
            this.startRecentLane(characterId, state);
        } else {
            state.recentSnapshots.delete(stimulus.chatId);
        }

        if (cognition.longTermMemory && this.recall?.enabled()) {
            enqueueLatest(state.longLane, stimulus);
            this.startLongLane(characterId, state);
        } else {
            state.longSnapshots.delete(stimulus.chatId);
            state.lateRecallByChat.delete(stimulus.chatId);
        }
    }

    /** Current Focus of 0: no Active Context (kept as an empty one where it is persisted). */
    private dropActiveContext(characterId: CharacterId, state: CharacterLaneState): void {
        if (state.activeSnapshot && this.persistence) this.persistEmptyContext(characterId, state);
        else state.activeSnapshot = null;
    }

    /** v0.8.15.18: Research results OFF = no recall and no Embedding-model call for it (profile.semanticKnowledge is false for an AI). */
    private queueSemanticLane(characterId: CharacterId, state: CharacterLaneState, stimulus: CognitionStimulus, profile: { semanticKnowledge: boolean }): void {
        if (profile.semanticKnowledge && this.semanticRecall) {
            enqueueLatest(state.semanticLane, stimulus);
            this.startSemanticLane(characterId, state);
        } else {
            state.semanticSnapshots.delete(stimulus.chatId);
            state.lateSemanticByChat.delete(stimulus.chatId);
        }
    }

    /** Committed knowledge changed: discard old knowledge snapshots, not episodic memory. */
    invalidateSemantic(characterId: CharacterId): void {
        const state = this.states.get(characterId);
        if (!state) return;
        state.semanticEpoch++;
        state.semanticSnapshots.clear(); state.lateSemanticByChat.clear();
        this.refreshRecentResearch(characterId, state);
        const config = CHARACTERS[characterId]?.config;
        if (this.shuttingDown || !this.semanticRecall || !config || !semanticKnowledgeEnabled(config)) return; // v0.8.15.18
        for (const stimulus of state.latestByChat.values()) enqueueLatest(state.semanticLane, stimulus);
        this.startSemanticLane(characterId, state);
    }

    /**
     * v0.8.15.73 (review finding): a chat that is no longer one of the Character's (a venue's thread past its 36 hours)
     * is forgotten here too — its latest stimulus (a copy of its history) and anything still queued for it in a lane.
     */
    forgetChat(chatId: ChatId): void {
        for (const state of this.states.values()) {
            state.latestByChat.delete(chatId);
            for (const lane of [state.recentLane, state.longLane, state.activeLane, state.semanticLane, state.speechIntentLane]) lane.pending.delete(chatId);
            state.activeDeferred.delete(chatId); // v0.8.15.159
            // v0.8.15.74 (review finding): every other per-chat map of the state as well — the generation cutoff, the late
            // recall and the late semantic cues, the snapshots.
            for (const map of [state.generationCutoffByChat, state.lateRecallByChat, state.noticedByChat, state.lateSemanticByChat, state.semanticSnapshots, state.recentSnapshots, state.longSnapshots]) map.delete(chatId);
        }
    }

    /**
     * v0.8.19.1 Keyword Recall: the long-term memories that hold a rare word of the message being answered (long-term-memory-
     * recall.ts keywordMemories). Asked by the speech itself when it builds its prompt: not a lane, nothing is awaited.
     */
    keywordMemories(characterId: CharacterId, text: string, limit?: number): LongTermMemorySearchResult[] {
        try { return this.recall?.keywordMemories(characterId, text, limit) ?? []; }
        catch (error) {
            console.warn(`[KeywordRecall] ${characterId}: the search failed; the speech goes on without it: ${error instanceof Error ? error.message : String(error)}`);
            return [];
        }
    }

    /**
     * v0.8.19.7 Deliberate Recall: the long-term memories for one thing the Character wants to remember (deliberate-recall.ts), the
     * best first: the recall lane's search (the Embedding models, the sparse models and BM25, put together by rank) with the cue
     * as its text, then the memories holding a rare word of the cue (Keyword Recall). Asked by the speech: not a lane. A failure
     * gives nothing (the speech goes on with what it has).
     */
    async deliberateMemories(characterId: CharacterId, chatId: ChatId, cue: string, excludeMessageIds: ReadonlySet<string>, limit = 4): Promise<LongTermMemorySearchResult[]> {
        if (!this.recall?.enabled() || !cue.trim()) return [];
        try {
            const prepared = await this.recall.prepareCue(cue, characterId, chatId);
            const retrieved = prepared ? await this.recall.retrieveLongMemoryCandidates({ characterId, preparedQuery: prepared, excludeMessageIds, memoryOnly: true, deliberate: true }) : { memories: [] }; // v0.8.19.233: deliberate
            const keyword = this.recall.keywordMemories(characterId, cue, limit);
            const out: LongTermMemorySearchResult[] = [], seen = new Set<string>();
            for (const memory of [...retrieved.memories.slice(0, limit), ...keyword]) {
                if (seen.has(memory.id)) continue;
                seen.add(memory.id); out.push(memory);
            }
            return out.slice(0, limit + 2);
        } catch (error) {
            console.warn(`[DeliberateRecall] ${characterId}: the search failed; the speech goes on without it: ${error instanceof Error ? error.message : String(error)}`);
            return [];
        }
    }

    /**
     * v0.8.19.42: a deliberate recall of the first or the last time of something: the memories holding its words in order of
     * time, then those deliberateMemories finds, the whole put in order of time (the oldest first for "first").
     */
    async orderedDeliberateMemories(characterId: CharacterId, chatId: ChatId, cue: string, excludeMessageIds: ReadonlySet<string>, order: { which: "first" | "last"; words: readonly string[] }, limit = 4): Promise<LongTermMemorySearchResult[]> {
        let ordered: LongTermMemorySearchResult[] = [];
        try { ordered = this.recall?.orderedMemories(characterId, order.words, order.which, limit) ?? []; }
        catch (error) { console.warn(`[DeliberateRecall] ${characterId}: the search in order of time failed: ${error instanceof Error ? error.message : String(error)}`); }
        const near = await this.deliberateMemories(characterId, chatId, cue, excludeMessageIds, limit);
        const out: LongTermMemorySearchResult[] = [], seen = new Set<string>();
        for (const memory of [...ordered, ...near]) if (!seen.has(memory.id)) { seen.add(memory.id); out.push(memory); }
        return byTime(out, order.which).slice(0, limit + 2);
    }

    /**
     * 0.9.18 (T217): Claims of its research memory for the speech, read through the reader Worker (asked by the speech: not a lane):
     * those its own research just added, by their IDs (G1: it speaks of its own accord after that research), or those a cue of its
     * Deliberate Recall finds (G3: the same search as the Semantic lane's, with the cue as its text; the best 4). Research results off
     * (always for an AI): none. A failure is logged as an error and gives none (the speech goes on with what it has, as the lanes do).
     */
    async speechClaims(characterId: CharacterId, chatId: ChatId, ask: { claimIds: readonly string[] } | { cue: string }): Promise<SemanticKnowledgeRecallClaim[]> {
        const character = CHARACTERS[characterId];
        if (!character || !this.semanticRecall || !semanticKnowledgeEnabled(character.config)) return [];
        try {
            const result = await this.semanticRecall.search({ character: semanticCharacterOf(characterId, character.config.sex), history: [],
                ...("cue" in ask ? { queryText: ask.cue, maxClaims: 4 } : { claimIds: ask.claimIds }),
                maxTokens: semanticRecallTokens(character), characterContext: semanticContextIn(character, characterId, chatId) });
            return result.claims;
        } catch (error) {
            console.error(`[SemanticRecall] ${characterId}: research memory could not be read for the speech; it goes on without it: ${error instanceof Error ? error.message : String(error)}`);
            return [];
        }
    }

    /** `read` (T132, A512-01): the memory it is for (a reply: the one of the persona that began it); not given, the memory in front now. */
    promptSnapshot(characterId: CharacterId, chatId: ChatId, read: MemoryRead = { memory: frontMemoryOf(characterId) }): CognitionPromptSnapshot {
        const state = this.states.get(characterId);
        if (!state) return emptyPromptSnapshot();
        const recent = recentOfMemory(state, chatId, read); // T132 (A48-01, A512-01)
        const long = ofMemory(state.longSnapshots.get(chatId), read); // T132 (A60-01)
        const semantic = this.semanticSnapshot(characterId, state, chatId, read);
        const composed = this.composedRecentResearch(characterId, state, recent, semantic, read);
        const unified = snapshotUnifiedRecall(characterId, long, semantic, composed.research);
        const active = this.currentActiveResult(characterId, read);
        const activeContext = activeContextFor(active?.content ?? null, chatId);
        return {
            sequence: state.latestByChat.get(chatId)?.sequence ?? 0,
            activeContext,
            ...activeLongMemories(activeContext, active),
            ...recentEpisodicFields(composed, recent),
            longMemory: long?.result?.content ?? null,
            semanticKnowledge: composed.semantic,
            semanticSequence: unified.semanticSequence,
            unifiedRecall: unified.unifiedRecall,
            unifiedSequence: unified.unifiedSequence,
            ...(composed.research ? { recentResearchKnowledge: composed.research } : {}),
            noticedWhileSpeaking: state.noticedByChat.get(chatId)?.note ?? null,
        };
    }

    /** The recent episodic memory of the prompt snapshot with the recent research references it has room for. */
    private composedRecentResearch(characterId: CharacterId, state: CharacterLaneState, recent: RecentSnapshot | undefined,
        semantic: SemanticSnapshot | null, read: MemoryRead): ReturnType<typeof composeRecentResearchMemory> {
        const request = this.recentResearchRequest(characterId, state);
        // T132 (A60-01): the research references are read for the persona unit in front; a reply begun by another takes none of them
        const research = read.memory === frontMemoryOf(characterId) ? this.recentResearch?.peek(request) ?? null : null;
        return composeRecentResearchMemory(recent?.context?.content ?? null, research, semantic?.result ?? null, request?.maxTokens ?? 0);
    }

    /** Only the owner's completed Active Context, not late recall or Semantic Recall. */
    researchSnapshot(characterId: CharacterId): ResearchActiveContextSnapshot | null {
        const character = CHARACTERS[characterId];
        if (!character || character.config.sex === "ai" || resolveCognitionProfile(character.config).activeChunks === 0) return null;
        const snapshot = this.states.get(characterId)?.activeSnapshot;
        if (!snapshot || snapshot.researchProfileKey !== researchProfileKey(character.config)) return null;
        const result = this.currentActiveResult(characterId)?.researchSnapshot;
        return result?.characterId === characterId ? { ...structuredClone(result), causality: {
            sessionId: this.sessionId, sequence: this.states.get(characterId)!.nextSequence,
        } } : null;
    }

    /**
     * v0.8.22.85 (R24: applyResearchInterest, 16, and its isCurrent, 15, by their parts): the proposal is still about this
     * Character as it is now (its profile, this session's sequence) and the same topic, as research keeps its text, with the same trace.
     */
    private researchInterestCurrent(proposal: ResearchInterestProposal, state: CharacterLaneState): boolean {
        const character = CHARACTERS[proposal.characterId];
        if (!character || !researchOwnerUnchanged(proposal, character, this.sessionId, state)) return false;
        const item = state.activeSnapshot?.result?.researchSnapshot?.items.find((entry) => entry.key === proposal.topicKey);
        return !!item && researchTopicText(item.text) === proposal.topicText // v0.8.22.85 (R13): the one rule
            && sameActivationTrace(item.trace, proposal.expectedTrace);
    }

    /** Apply only to the original owner/context; never let a late research result overwrite newer conversation. */
    async applyResearchInterest(proposal: ResearchInterestProposal): Promise<ResearchInterestApplication> {
        const receipt = (status: ResearchInterestApplication["status"], reason: string): ResearchInterestApplication => ({ status, reason, at: new Date().toISOString() });
        const state = this.states.get(proposal.characterId);
        if (!state || (!this.persistence && !this.recall?.applyResearchInterest)) return receipt("unavailable", "no-attention-store");
        const isCurrent = (): boolean => this.researchInterestCurrent(proposal, state);
        if (!isCurrent()) return receipt("stale", "owner-topic-profile-or-stimulus-changed");
        // In-flight old attention computations are not allowed to publish over this update.
        state.interestEpoch++;
        try {
            if (!this.persistence && !await this.recall!.applyResearchInterest(proposal, isCurrent)) return receipt("stale", "activation-trace-changed");
            if (!isCurrent()) return receipt("stale", "new-stimulus-during-save");
            applyInterestToSnapshot(proposal, state.activeSnapshot!.result!);
            if (!this.persistActiveContext(proposal.characterId, state)) return receipt("failed", "attention-save-failed");
            console.log(`[ResearchInterest] ${proposal.characterId}: ${proposal.topicKey} ${proposal.before.toFixed(3)} -> ${proposal.after.toFixed(3)} (${proposal.reason})`);
            return receipt("applied", proposal.delta === 0 ? "unchanged-without-clock-refresh" : "research-result-applied");
        } catch (error) {
            console.error(`[ResearchInterest] ${proposal.characterId}: failed to save attention: ${String(error)}`);
            return receipt("failed", String(error)); // v0.8.23.4.2 (T87, R27): whole (until then 1,000 characters)
        } finally {
            this.afterResearchInterest(proposal.characterId, state);
        }
    }

    /** v0.8.22.85 (R24: from applyResearchInterest): after an application, the attention computed again from the latest stimuli. */
    private afterResearchInterest(characterId: CharacterId, state: CharacterLaneState): void {
        state.interestEpoch++;
        this.refreshRecentResearch(characterId, state);
        if (this.shuttingDown) return;
        for (const stimulus of state.latestByChat.values()) enqueueLatest(state.activeLane, stimulus);
        this.startActiveLane(characterId, state);
    }

    /**
     * T125: what it tried to remember or chose to look at while writing a reply came back after the reply was written: kept for
     * the chat (with what was kept and not taken yet) and Speech Intent woken as by a late recall; it decides whether to say more.
     */
    holdNoticedWhileSpeaking(characterId: CharacterId, chatId: ChatId, history: readonly StoredMessage[], noticed: NoticedWhileSpeaking): void {
        const state = this.state(characterId);
        const kept = state.noticedByChat.get(chatId);
        state.noticedByChat.set(chatId, kept ? mergedNoticed(kept, noticed) : noticed); // R27: no bound (kept until taken, or the chat is forgotten)
        console.log(`[CognitionLane] ${CHARACTERS[characterId]?.name ?? characterId}: what it tried to remember or chose to look at came after its reply was written; waking Speech Intent.`);
        this.wakeSpeechIntent({ characterId, chatId, history, speechWakeReason: "late-recall" });
    }

    /** T125: what came to mind while it wrote a reply in the chat, taken by the reply that says it (none: null). */
    takeNoticedWhileSpeaking(characterId: CharacterId, chatId: ChatId): NoticedWhileSpeaking | null {
        const state = this.states.get(characterId);
        const noticed = state?.noticedByChat.get(chatId) ?? null;
        state?.noticedByChat.delete(chatId);
        return noticed;
    }

    markGenerationCutoff(characterId: CharacterId, chatId: ChatId, sequence: number): void {
        const state = this.state(characterId);
        rememberSnapshot(state.generationCutoffByChat, chatId, { sequence, atMs: Date.now() }); // v0.8.15.74: bounded like the snapshots
        const late = state.lateRecallByChat.get(chatId);
        if (late && late.sequence <= sequence) state.lateRecallByChat.delete(chatId);
        const semantic = state.lateSemanticByChat.get(chatId);
        if (semantic && semantic.sequence <= sequence) state.lateSemanticByChat.delete(chatId);
    }

    beginShutdown(): void {
        if (this.shuttingDown) return;
        this.shuttingDown = true;
        this.recentResearch?.stop();
        for (const state of this.states.values()) {
            state.recentLane.pending.clear();
            state.longLane.pending.clear();
            state.activeLane.pending.clear();
            state.semanticLane.pending.clear();
            state.speechIntentLane.pending.clear();
            state.activeDeferred.clear(); // v0.8.15.159
        }
        this.notifyIdleWaiters();
    }

    waitForIdle(): Promise<void> {
        if (this.isIdle()) return Promise.resolve();
        return new Promise<void>((resolve) => {
            this.idleWaiters.add(resolve);
        });
    }

    private isIdle(): boolean {
        if (this.recentResearch && !this.recentResearch.isIdle()) return false;
        for (const state of this.states.values()) {
            for (const lane of [state.recentLane, state.longLane, state.activeLane, state.semanticLane, state.speechIntentLane]) {
                if (lane.running || lane.pending.size > 0) return false;
            }
            if (state.speechLetGo > 0) return false; // T126
        }
        return true;
    }

    private notifyIdleWaiters(): void {
        if (!this.isIdle()) return;
        for (const resolve of this.idleWaiters) resolve();
        this.idleWaiters.clear();
    }

    private state(characterId: CharacterId): CharacterLaneState {
        let state = this.states.get(characterId);
        if (!state) {
            state = emptyState();
            this.states.set(characterId, state);
        }
        return state;
    }

    /**
     * T132 (the 0.9.48 audit's A48-01): keeps a Recent Episodic reading as the chat's snapshot, unless another persona's memory came to
     * the front while it was read: then it is not kept over that one's and the chat is read again (false).
     */
    private keptRecent(characterId: CharacterId, state: CharacterLaneState, stimulus: CognitionStimulus, snapshot: RecentSnapshot, turn: number): boolean {
        if (this.overtakenByFront(characterId, state, state.recentLane, stimulus, { memory: snapshot.memory, turn })) return false;
        rememberSnapshot(state.recentSnapshots, stimulus.chatId, snapshot);
        return true;
    }

    /**
     * T132 (A48-01, A60-01): whether a reading of the memory `memory` completed after another persona's memory came to the front: it is
     * then neither kept nor a late recall (it would be given to the other one), and the lane reads the chat again for the one in front.
     */
    private overtakenByFront(characterId: CharacterId, state: CharacterLaneState, lane: LaneQueue, stimulus: CognitionStimulus, read: FrontRead): boolean {
        if (stillInFront(characterId, read)) return false;
        if (!this.shuttingDown) enqueueLatest(lane, state.latestByChat.get(stimulus.chatId) ?? stimulus);
        return true;
    }

    private startRecentLane(characterId: CharacterId, state: CharacterLaneState): void {
        if (state.recentLane.running) return;
        state.recentLane.running = true;
        void (async () => {
            try {
                while (true) {
                    const stimulus = this.takeSource(characterId, state, state.recentLane);
                    if (!stimulus) break;
                    // v0.8.15.26: as in the other lanes, a Character that is not loaded is skipped (before, its profile
                    // was the Human defaults).
                    const character = CHARACTERS[characterId];
                    if (!character) continue;
                    const profile = resolveCognitionProfile(character.config);
                    if (!profile.episodicMemory) continue;
                    const live = recentConversationMessages(stimulus.history, profile.liveMessages);
                    const knowledgeCue = semanticRecallCue(this.semanticSnapshot(characterId, state, stimulus.chatId)?.result);
                    const { memory, turn } = frontReadOf(characterId); // T132 (A48-01, A60-01-R): the memory this reading is of
                    try {
                        // T330: what is remembered for a chat's message carries dates and times on that chat's clock (as its prompt says)
                        const [activeSource, context] = await inChatClock(stimulus.chatId, () => Promise.all([
                            loadRecentEpisodicMemoryForActiveContext(characterId, stimulus.chatId, live, knowledgeCue),
                            loadRecentEpisodicMemoryContext(characterId, stimulus.chatId, live, knowledgeCue),
                        ]));
                        if (!this.keptRecent(characterId, state, stimulus, { sequence: stimulus.sequence, chatId: stimulus.chatId, memory, completedAtMs: Date.now(), activeSource, context }, turn)) continue;
                        // Compression itself already runs in the background. The lane merely kicks it
                        // after its read snapshot so generation is never made to wait for summarization.
                        scheduleRecentEpisodicMemoryConsolidation(characterId, stimulus.chatId);
                        this.reweigh(characterId, state, character, stimulus);
                    } catch (error) {
                        console.warn(`[CognitionLane] ${CHARACTERS[characterId]?.name ?? characterId} Recent Episodic failed; keeping previous snapshot: ${error instanceof Error ? error.message : String(error)}`);
                    }
                }
            } finally {
                state.recentLane.running = false;
                state.recentLane.current = undefined;
                if (!this.shuttingDown && state.recentLane.pending.size > 0) this.startRecentLane(characterId, state);
                this.flushActive(characterId, state);
                this.notifyIdleWaiters();
            }
        })();
    }

    /**
     * One reading of the long-term memory for a chat's stimulus (the long lane; R24, from startLongLane): its candidates and the
     * memory-only Active Context of them, kept for the chat; one completed after the reply's cutoff is kept as a late recall and
     * wakes Speech Intent. A failure goes to the lane (the previous snapshot stays).
     */
    private async recallLongMemory(characterId: CharacterId, state: CharacterLaneState, stimulus: CognitionStimulus, character: CharacterDefinition, live: StoredMessage[]): Promise<void> {
        const recall = this.recall!;
        const read = frontReadOf(characterId), memory = read.memory; // T132 (A60-01, A60-01-R): the memory this reading is of
        const excludeMessageIds = new Set(live.map((message) => message.id));
        const preparedQuery = await recall.prepareTurn(stimulus.history, stimulus.recallPurpose, characterId);
        const retrieved = await recall.retrieveLongMemoryCandidates({
            characterId,
            preparedQuery,
            excludeMessageIds,
            includeLongTermMemory: true,
            memoryOnly: true,
        });
        const result = await recall.buildActiveContext({
            characterId,
            chatId: stimulus.chatId,
            history: live,
            preparedQuery,
            recentCandidates: [],
            excludeMessageIds,
            includeLongTermMemory: true,
            memoryOnly: true,
            persistActivation: false,
            logSelection: false,
            domainWeighting: false,
            retrievedLongMemory: retrieved,
        });
        if (this.overtakenByFront(characterId, state, state.longLane, stimulus, read)) return;
        const completedAtMs = Date.now();
        rememberSnapshot(state.longSnapshots, stimulus.chatId, {
            sequence: stimulus.sequence,
            chatId: stimulus.chatId,
            memory,
            completedAtMs,
            preparedQuery,
            retrieved,
            result,
        });
        const cutoff = state.generationCutoffByChat.get(stimulus.chatId);
        if (result.content && cutoff && cutoff.sequence >= stimulus.sequence && completedAtMs > cutoff.atMs) {
            rememberSnapshot(state.lateRecallByChat, stimulus.chatId, { // v0.8.15.74: bounded like the snapshots
                sequence: stimulus.sequence,
                chatId: stimulus.chatId,
                completedAtMs,
                result,
            });
            console.log(`[CognitionLane] ${character.name}: LongMemory completed after speech cutoff; retained as follow-up motive; waking Speech Intent.`);
            this.wakeSpeechIntent({ characterId, chatId: stimulus.chatId, history: stimulus.history, speechWakeReason: "late-recall" });
        }
        this.reweigh(characterId, state, character, stimulus);
    }

    private startLongLane(characterId: CharacterId, state: CharacterLaneState): void {
        if (state.longLane.running || !this.recall) return;
        state.longLane.running = true;
        void (async () => {
            try {
                while (true) {
                    const stimulus = this.takeSource(characterId, state, state.longLane);
                    if (!stimulus) break;
                    const character = CHARACTERS[characterId];
                    if (!character || !characterCognitionCapabilities(character.config).longTermMemory || !this.recall?.enabled()) continue;
                    const profile = resolveCognitionProfile(character.config);
                    const live = recentConversationMessages(stimulus.history, profile.liveMessages);
                    try {
                        await inChatClock(stimulus.chatId, () => this.recallLongMemory(characterId, state, stimulus, character, live)); // T330
                    } catch (error) {
                        console.warn(`[CognitionLane] ${character.name} LongMemory failed; keeping previous snapshot: ${error instanceof Error ? error.message : String(error)}`);
                    }
                }
            } finally {
                state.longLane.running = false;
                state.longLane.current = undefined;
                if (!this.shuttingDown && state.longLane.pending.size > 0) this.startLongLane(characterId, state);
                this.flushActive(characterId, state);
                this.notifyIdleWaiters();
            }
        })();
    }

    private startActiveLane(characterId: CharacterId, state: CharacterLaneState): void {
        if (state.activeLane.running || !this.recall) return;
        state.activeLane.running = true;
        void (async () => {
            try {
                while (true) {
                    const stimulus = takePending(state.activeLane);
                    if (!stimulus) break;
                    await onCharacterClock(() => this.runActiveContext(characterId, state, stimulus)); // T330: one for all its chats, on the zone for all chats (activeContextFor)
                }
            } finally {
                state.activeLane.running = false;
                if (!this.shuttingDown && state.activeLane.pending.size > 0) this.startActiveLane(characterId, state);
                this.notifyIdleWaiters();
            }
        })();
    }

    /** One message's Active Context: what it is made from, the recall, and the result kept (a failure keeps the previous one). */
    private async runActiveContext(characterId: CharacterId, state: CharacterLaneState, stimulus: CognitionStimulus): Promise<void> {
        const character = CHARACTERS[characterId];
        if (!character) return;
        if (resolveCognitionProfile(character.config).activeChunks === 0) return;
        const viewMemoryIds = this.viewTurnedOrNone(characterId, state, stimulus, character);
        if (!viewMemoryIds) return;
        const sources = this.activeContextSources(characterId, state, stimulus, character);
        if (!sources) return;
        const interestEpoch = state.interestEpoch, read = frontReadOf(characterId); // T132 (A48-01, A60-01-R): the memory its sources are of
        try {
            const result = await this.recall!.buildActiveContext(withViewMemories(this.activeContextRequest(characterId, state, stimulus, character, sources), viewMemoryIds));
            if (madeFromBefore(state, characterId, interestEpoch, read)) {
                if (!this.shuttingDown) enqueueLatest(state.activeLane, state.latestByChat.get(stimulus.chatId) ?? stimulus);
                return;
            }
            if (this.persistence && this.activeResultOutdated(characterId, state, stimulus, character)) return;
            this.keepActiveResult(characterId, state, stimulus, character, result, sources.cognition.episodicMemory, read.memory);
        } catch (error) {
            console.warn(`[CognitionLane] ${character.name} Active Context failed; keeping previous snapshot: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    /**
     * 0.9.56 (T47): the view turned to before the Active Context is made (readPerceivedView, then turnToPerceivedView), and the
     * long-term memories to be candidates while the Character's view is new (memoriesOfNewView: each time until one made is kept, so
     * one made and let go does not lose them, R26); null when what it reads cannot be read (R10: an error in the log, and no Active
     * Context is made for this message; the one before stays, nothing is turned). Nothing is written here (the turn is written with
     * the Active Context made again: turnTo). The 0.9.56 audit's A56-01: nothing is read or turned while a separate persona's memory
     * is in front (the view, the sets and the memories of a new view are the card's own, as its saved interests are: T132, A48-01).
     */
    private viewTurnedOrNone(characterId: CharacterId, state: CharacterLaneState, stimulus: CognitionStimulus, character: CharacterDefinition): string[] | null {
        if (frontMemoryOf(characterId) !== undefined) return [];
        try {
            const won = this.readPerceivedView(characterId, stimulus, character);
            if (won) this.turnToPerceivedView(characterId, state, stimulus, character, won);
            return this.memoriesOfNewView(characterId);
        } catch (error) {
            console.error(`[GestaltSwitch] ${character.name}: its view or its sets of interests by view cannot be read; its Active Context is not made for this message: ${error instanceof Error ? error.message : String(error)}`);
            return null;
        }
    }

    /**
     * 0.9.56 (T47, Q23-A: the gestalt switch). The view the Character was in when it last spoke in this chat (the mix kept with that
     * utterance: gestalt.ts recordViewMix), when one view clearly has it (perception.ts clearlyWonView) and its interests now are of
     * another view. Only read; null when nothing is to be turned: it keeps no Active Context or no views, is an AI, has not spoken in
     * the chat with a mix, or no view clearly has it, or the one that has it is the view of its interests now. What it said with a
     * separate persona's memory (its record's personaId) does not count (A56-01: it does not turn the card's interests).
     */
    private readPerceivedView(characterId: CharacterId, stimulus: CognitionStimulus, character: CharacterDefinition): string | null {
        const views = gestaltStores(), persistence = this.persistence;
        if (!views || !persistence || character.config.sex === "ai") return null;
        const memories = recordMemories(characterId);
        const spoken = [...stimulus.history].reverse().find((message) => message.speakerId === characterId && memories.of(message.personaId) === undefined);
        const won = spoken ? clearlyWonView(views.views(characterId).mixOf(spoken.id)) : null;
        return won && won !== persistence.viewOf(characterId) ? won : null;
    }

    /**
     * 0.9.56 (T47, R26): the long-term memories on the points of its map that make the view the Character is in for the first time,
     * while its interests there are not made yet (active-context-persistence.ts newViewOf); none otherwise (a view it has been in, or
     * no views kept).
     */
    private memoriesOfNewView(characterId: CharacterId): string[] {
        const view = this.persistence?.newViewOf(characterId), views = gestaltStores();
        const found = view && views ? views.views(characterId).views().find((one) => one.id === view) : undefined;
        return found ? memoriesOnPoints(characterId, viewPoints(found).map((point) => point.id)) : [];
    }

    /**
     * 0.9.56 (T47): turns the Character's interests to the view read (readPerceivedView): they are put away on the side of the view
     * before as they are, and the set of the new view comes to the front at once, in the store and in the lane together (the one it
     * put away there, as active as it was then; active-context-persistence.ts turnTo). The carry-over of the scene before goes with
     * the set put away (the live attention carries from the Active Context now). No model is called.
     */
    private turnToPerceivedView(characterId: CharacterId, state: CharacterLaneState, stimulus: CognitionStimulus, character: CharacterDefinition, won: string): void {
        const turned = this.persistence?.turnTo(character, won);
        if (!turned) return;
        state.activeSnapshot = heldSnapshot(character, stimulus.sequence, stimulus.chatId, Date.now(), turned.result);
        this.refreshRecentResearch(characterId, state);
        console.log(`[GestaltSwitch] ${character.name}: from view ${turned.from} to ${won} (${turned.back ? `${turned.result.selections.length} interests of it are back` : "a view it is in for the first time"})`);
    }

    /**
     * What the Active Context is made from: the live conversation, the episodic memory's candidates (when it is off, the live
     * conversation's own: Live attention), the long-term memory found for the chat, and the recall query. None while a restored
     * Active Context waits for the memory lanes to complete once (no blank or cold result may erase durable passion).
     */
    private activeContextSources(characterId: CharacterId, state: CharacterLaneState, stimulus: CognitionStimulus, character: CharacterDefinition): ActiveContextSources | null {
        const profile = resolveCognitionProfile(character.config);
        const cognition = characterCognitionCapabilities(character.config);
        const live = recentConversationMessages(stimulus.history, profile.liveMessages);
        const recent = recentOfFront(state, characterId, stimulus.chatId)?.activeSource ?? null; // T132 (A48-01)
        const long = ofMemory(state.longSnapshots.get(stimulus.chatId), { memory: frontMemoryOf(characterId) }); // T132 (A60-01)
        const liveOnly = cognition.episodicMemory ? null : this.liveAttention(characterId, stimulus, live);
        const excludeMessageIds = new Set(live.map((message) => message.id));
        for (const id of recent?.formingSourceMessageIds ?? []) excludeMessageIds.add(id);
        const preparedQuery = this.activeRecallQuery(stimulus);
        const retrievedLongMemory: RetrievedLongMemory = cognition.longTermMemory && long
            ? long.retrieved
            : { memories: [], recallSource: "none" };
        if (this.restoredWaitsForLanes(characterId, state, stimulus.chatId, cognition, Boolean(long))) return null;
        const recentCandidates = liveOnly ? liveOnly.candidates : (recent?.candidates ?? []);
        return { cognition, live, liveOnly, recentCandidates, excludeMessageIds, preparedQuery, retrievedLongMemory };
    }

    /** With episodic memory off, the Active Context's candidates are the live conversation's own (Live attention). */
    private liveAttention(characterId: CharacterId, stimulus: CognitionStimulus, live: readonly StoredMessage[]) {
        return liveConversationActiveContext({ chatId: stimulus.chatId, chatTitle: CHATS[stimulus.chatId]?.title ?? stimulus.chatId,
            liveHistory: live, previous: this.currentActiveResult(characterId) });
    }

    private activeRecallQuery(stimulus: CognitionStimulus): PreparedRecallQuery | null {
        const queryText = this.recall!.prepareTurnText(stimulus.history, stimulus.recallPurpose, false);
        return queryText ? { text: queryText, vector: null } : null;
    }

    /** Keep restored topics until the ordinary source lanes have completed once. No blank/cold intermediate result is allowed to erase durable passion. */
    private restoredWaitsForLanes(characterId: CharacterId, state: CharacterLaneState, chatId: ChatId, cognition: CharacterCognitionCapabilities, longCompleted: boolean): boolean {
        if (!state.activeSnapshot?.restored) return false;
        if (cognition.episodicMemory && !recentOfFront(state, characterId, chatId)) return true; // T132 (A48-01): the memory in front read once
        return cognition.longTermMemory && Boolean(this.recall?.enabled()) && !longCompleted;
    }

    private activeContextRequest(
        characterId: CharacterId,
        state: CharacterLaneState,
        stimulus: CognitionStimulus,
        character: CharacterDefinition,
        sources: ActiveContextSources,
    ) {
        return {
            causality: { sessionId: this.sessionId, sequence: stimulus.sequence },
            persistActivation: this.persistence ? false : undefined,
            characterId,
            chatId: stimulus.chatId,
            history: sources.live,
            preparedQuery: sources.preparedQuery,
            recentCandidates: sources.recentCandidates,
            excludeMessageIds: sources.excludeMessageIds,
            includeLongTermMemory: sources.cognition.longTermMemory,
            pinnedCandidateKeys: sources.liveOnly?.pinnedKeys,
            // Recent-OFF Live attention is intentionally local-only: do not revive
            // the ActiveContext Domain model call that this low-cost mode is avoiding.
            domainWeighting: sources.cognition.episodicMemory ? undefined : false,
            externalAttentionContext: stimulus.externalAttentionContext,
            semanticKnowledgeContext: this.semanticSnapshot(characterId, state, stimulus.chatId)?.result.content,
            characterContext: CHATS[stimulus.chatId]?.participantIds.includes(characterId)
                && typeof character.semanticInterpretationContextForChat === "function"
                ? character.semanticInterpretationContextForChat(CHATS[stimulus.chatId]!)
                : character.semanticInterpretationContext,
            retrievedLongMemory: sources.retrievedLongMemory,
            // T47: the topics it named its interests by, and the one it last said is in front of it in this chat
            knownTopics: this.knownTopicsOf(characterId),
            frontTopic: perceptionOf(characterId, stimulus.chatId)?.topic ?? null,
        } satisfies Parameters<LongTermMemoryRecall["buildActiveContext"]>[0];
    }

    /** A result the persisted Active Context must not take: a newer message came, or the Character or its interest profile changed meanwhile. */
    private activeResultOutdated(characterId: CharacterId, state: CharacterLaneState, stimulus: CognitionStimulus, character: CharacterDefinition): boolean {
        const currentCharacter = CHARACTERS[characterId];
        return stimulus.sequence < state.activeSequence || !currentCharacter
            || researchProfileKey(currentCharacter.config) !== researchProfileKey(character.config)
            || interestProfileHash(interestProfileContext(currentCharacter))
                !== interestProfileHash(interestProfileContext(character));
    }

    private keepActiveResult(
        characterId: CharacterId,
        state: CharacterLaneState,
        stimulus: CognitionStimulus,
        character: CharacterDefinition,
        result: Awaited<ReturnType<LongTermMemoryRecall["buildActiveContext"]>>,
        episodicMemory: boolean,
        memory: string | undefined,
    ): void {
        // Validation happens before replacing a completed state.
        if (this.persistence) preparePersistedAttention(characterId, result, character.config);
        if (memory === undefined) this.persistence?.madeInView(characterId); // 0.9.56 (R26): made in its view (saved with it below)
        state.activeSnapshot = {
            identityKey: interestProfileHash(interestProfileContext(character)),
            researchProfileKey: researchProfileKey(character.config),
            sequence: stimulus.sequence,
            chatId: stimulus.chatId,
            ...(memory === undefined ? {} : { memory }), // T132 (A48-01)
            completedAtMs: Date.now(),
            result,
        };
        this.persistActiveContext(characterId, state);
        this.refreshRecentResearch(characterId, state);
        console.log(
            `[Recall] ${character.name}: active=${result.episodicChunks}/${result.activeChunks} ` +
            `recent=${result.recentChunks} long=${result.longChunks} candidates=${result.candidateCount} ` +
            `source=${result.recallSource}${episodicMemory ? "" : " live-only"} async`,
        );
    }

    private semanticProfileKey(characterId: CharacterId): string {
        const character = CHARACTERS[characterId];
        // v0.8.15.42: {{date}} / {{time}} are left as written here, so the passing of time alone keeps the snapshot.
        return character ? `${character.config.sex ?? ""}\n${character.semanticProfileKeyContext}` : "";
    }

    /** `read` (T132, A60-01): the memory it is for (not given: the memory in front now). */
    private semanticSnapshot(characterId: CharacterId, state: CharacterLaneState, chatId: ChatId,
        read: MemoryRead = { memory: frontMemoryOf(characterId) }): SemanticSnapshot | null {
        const character = CHARACTERS[characterId];
        if (!character || character.config.sex === "ai") return null;
        const snapshot = ofMemory(state.semanticSnapshots.get(chatId), read);
        return snapshot && snapshot.epoch === state.semanticEpoch
            && snapshot.profileKey === this.semanticProfileKey(characterId) ? snapshot : null;
    }

    private unifiedQueryText(stimulus: CognitionStimulus): string | null {
        return prepareRecallQueryText(stimulus.history, stimulus.recallPurpose, false);
    }

    private semanticQueryParts(stimulus: CognitionStimulus): { currentQueryText: string | null; contextQueryText: string | null } {
        const currentUserMessage = [...stimulus.history].reverse().find((message) => isUserMessage(message));
        const currentRaw = currentUserMessage ? storedMessageContentForModel(currentUserMessage).trim() : "";
        const currentQueryText = currentRaw ? boundRecallQueryText(currentRaw, undefined, recallWordingForChat(currentUserMessage?.chatId)) : null;
        const contextHistory = currentUserMessage
            ? stimulus.history.filter((message) => message.id !== currentUserMessage.id)
            : stimulus.history;
        const contextQueryText = prepareRecallQueryText(contextHistory, stimulus.recallPurpose, false);
        return { currentQueryText, contextQueryText };
    }

    private startSemanticLane(characterId: CharacterId, state: CharacterLaneState): void {
        if (state.semanticLane.running || !this.semanticRecall) return;
        state.semanticLane.running = true;
        void (async () => {
            try {
                while (true) {
                    const stimulus = this.takeSource(characterId, state, state.semanticLane);
                    if (!stimulus) break;
                    await inChatClock(stimulus.chatId, () => this.recallSemanticStimulus(characterId, state, stimulus)); // T330
                }
            } finally {
                state.semanticLane.running = false;
                state.semanticLane.current = undefined;
                if (!this.shuttingDown && state.semanticLane.pending.size > 0) this.startSemanticLane(characterId, state);
                this.flushActive(characterId, state);
                this.notifyIdleWaiters();
            }
        })();
    }

    // One Semantic Recall read for one stimulus. A failed read keeps the previous snapshot.
    private async recallSemanticStimulus(characterId: CharacterId, state: CharacterLaneState, stimulus: CognitionStimulus): Promise<void> {
        const character = CHARACTERS[characterId];
        if (!character || character.config.sex === "ai") return;
        const epoch = state.semanticEpoch;
        const profileKey = this.semanticProfileKey(characterId);
        const read = frontReadOf(characterId), memory = read.memory; // T132 (A60-01, A60-01-R): the memory whose research results this search reads
        const queryText = this.unifiedQueryText(stimulus);
        const { currentQueryText, contextQueryText } = this.semanticQueryParts(stimulus);
        try {
            const result = await this.searchSemanticRecall(characterId, character, stimulus, queryText, currentQueryText, contextQueryText);
            // A commit, type switch or profile change during the read invalidates this completion.
            if (epoch !== state.semanticEpoch || profileKey !== this.semanticProfileKey(characterId)) return;
            if (this.overtakenByFront(characterId, state, state.semanticLane, stimulus, read)) return;
            const previous = state.semanticSnapshots.get(stimulus.chatId);
            const snapshot: SemanticSnapshot = {
                sequence: stimulus.sequence, completedAtMs: Date.now(), memory, epoch, profileKey, queryText, result,
            };
            rememberSnapshot(state.semanticSnapshots, stimulus.chatId, snapshot);
            this.wakeOnLateSemanticRecall(characterId, state, character, stimulus, snapshot);
            console.log(`[SemanticRecall] ${character.name}: candidates=${result.candidateCount} recalled=${result.recalledClaimCount} tokens~${result.estimatedTokens} async-worker sequence=${stimulus.sequence}`);
            // v0.8.15.8: the query texts and recalled claims are conversation content: only with detailed logs.
            if (result.diagnostics && detailedDiagnosticsEnabled()) logSemanticRecallDiagnostics(character.name, result.diagnostics);
            if ((previous?.result.content ?? null) !== result.content) {
                // T349: with no reading kept before (the first, or its knowledge changed: invalidateSemantic) also for its own utterance
                this.rescheduleKnowledgeDependents(characterId, state, stimulus, !previous);
            }
        } catch (error) {
            console.warn(`[CognitionLane] ${character.name} Semantic Recall failed; keeping previous snapshot: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    private searchSemanticRecall(
        characterId: CharacterId, character: CharacterDefinition, stimulus: CognitionStimulus,
        queryText: string | null, currentQueryText: string | null, contextQueryText: string | null,
    ): Promise<SemanticKnowledgeRecallResult> {
        return this.semanticRecall!.search({
            character: semanticCharacterOf(characterId, character.config.sex),
            history: stimulus.history.slice(-8).map((message) => ({ ...message, content: message.content.slice(-6000) })),
            queryText: queryText ?? "",
            currentQueryText,
            contextQueryText,
            maxClaims: 16,
            maxTokens: semanticRecallTokens(character),
            characterContext: semanticContextIn(character, characterId, stimulus.chatId),
        });
    }

    // A recall that finished with content after the speech cutoff becomes a follow-up motive for Speech Intent.
    private wakeOnLateSemanticRecall(
        characterId: CharacterId, state: CharacterLaneState, character: CharacterDefinition,
        stimulus: CognitionStimulus, snapshot: SemanticSnapshot,
    ): void {
        const cutoff = state.generationCutoffByChat.get(stimulus.chatId);
        if (snapshot.result.content && cutoff && cutoff.sequence >= stimulus.sequence && snapshot.completedAtMs > cutoff.atMs) {
            rememberSnapshot(state.lateSemanticByChat, stimulus.chatId, snapshot);
            console.log(`[CognitionLane] ${character.name}: Semantic Recall completed after speech cutoff; waking Speech Intent as a follow-up motive.`);
            this.wakeSpeechIntent({ characterId, chatId: stimulus.chatId, history: stimulus.history, speechWakeReason: "late-recall" });
        }
    }

    private rescheduleKnowledgeDependents(characterId: CharacterId, state: CharacterLaneState, stimulus: CognitionStimulus, firstReading: boolean): void {
        if (this.shuttingDown) return;
        const latest = state.latestByChat.get(stimulus.chatId);
        const character = CHARACTERS[characterId];
        if (!latest || !character) return;
        const cognition = characterCognitionCapabilities(character.config);
        if (cognition.episodicMemory) {
            enqueueLatest(state.recentLane, latest); this.startRecentLane(characterId, state);
        }
        if (firstReading || this.weighsFor(characterId, state, character, stimulus)) this.rescheduleActiveFromLatest(characterId, state, stimulus.chatId);
        // LongMemory and Semantic Knowledge use the same stimulus query. Knowledge completion must
        // never mutate or requeue LongMemory retrieval, otherwise Unified Recall would form a feedback loop.
    }

    /**
     * T349: whether a message has the Active Context made again. The Character's own utterance does not when its model weighs its
     * interests (with episodic memory; activeContextRequest) and they are made already: what it said is read with the next message, so
     * they are weighed once for a message and its reply, not twice. An utterance that turned its view does (T47: the interests of the
     * view it is in now come to the front at once, before the next message).
     */
    private weighsFor(characterId: CharacterId, state: CharacterLaneState, character: CharacterDefinition, stimulus: CognitionStimulus): boolean {
        const latest = stimulus.history.at(-1);
        // of the memory in front (T132): those made from another persona's memory are not its interests now (currentActiveResult)
        const made = ofMemory(state.activeSnapshot ?? undefined, { memory: frontMemoryOf(characterId) });
        return !latest || !isSelfSpeech(latest, characterId) || !made || Boolean(made.restored)
            || !characterCognitionCapabilities(character.config).episodicMemory || this.viewToTurn(characterId, stimulus, character);
    }

    /** T349: whether there is a view to turn to; also when that cannot be read (the Active Context's own reading says the error: viewTurnedOrNone). */
    private viewToTurn(characterId: CharacterId, stimulus: CognitionStimulus, character: CharacterDefinition): boolean {
        if (frontMemoryOf(characterId) !== undefined) return false;
        try { return this.readPerceivedView(characterId, stimulus, character) !== null; } catch { return true; }
    }

    /** T349: the Active Context again after a memory lane read for this message, when the message has it made (weighsFor). */
    private reweigh(characterId: CharacterId, state: CharacterLaneState, character: CharacterDefinition, stimulus: CognitionStimulus): void {
        if (this.weighsFor(characterId, state, character, stimulus)) this.rescheduleActiveFromLatest(characterId, state, stimulus.chatId);
    }

    private rescheduleActiveFromLatest(characterId: CharacterId, state: CharacterLaneState, chatId: ChatId): void {
        if (this.shuttingDown) return;
        const latest = state.latestByChat.get(chatId);
        if (!latest || !this.recall) return;
        // v0.8.15.26: as in the Active lane, a Character that is not loaded is skipped (before: the Human defaults).
        const character = CHARACTERS[characterId];
        if (!character || resolveCognitionProfile(character.config).activeChunks === 0) return;
        this.deferActive(characterId, state, chatId);
    }

    /**
     * v0.8.15.159 (for every AI model): the Active Context of a chat is made once for a message,
     * after the memory lanes it waits for (Recent Episodic Memory, Long-term Memory, Semantic Knowledge) have finished
     * with that chat. Until 158 it was made when the message came and again when each of those lanes finished: up to four
     * calls of the ActiveContext Domain model for one message (with a local LLM about 40 seconds each, in front of Speech
     * Intent). It is not lost: the request waits here and is taken as soon as no lane works on, or waits for, that chat.
     */
    private deferActive(characterId: CharacterId, state: CharacterLaneState, chatId: ChatId): void {
        if (this.shuttingDown) return;
        state.activeDeferred.add(chatId);
        this.flushActive(characterId, state);
    }
    private sourceBusy(state: CharacterLaneState, chatId: ChatId): boolean {
        return [state.recentLane, state.longLane, state.semanticLane].some((lane) => lane.pending.has(chatId) || lane.current === chatId);
    }
    private flushActive(characterId: CharacterId, state: CharacterLaneState): void {
        if (this.shuttingDown || !this.recall) { state.activeDeferred.clear(); return; }
        let started = false;
        for (const chatId of [...state.activeDeferred]) {
            if (this.sourceBusy(state, chatId)) continue;
            state.activeDeferred.delete(chatId);
            const latest = state.latestByChat.get(chatId);
            if (!latest) continue;
            enqueueLatest(state.activeLane, latest);
            started = true;
        }
        if (started) this.startActiveLane(characterId, state);
    }
    /** A memory lane's next stimulus; the chat it finished with may now have its Active Context made. */
    private takeSource(characterId: CharacterId, state: CharacterLaneState, lane: LaneQueue): CognitionStimulus | null {
        const stimulus = takePending(lane);
        this.flushActive(characterId, state);
        return stimulus;
    }
}
