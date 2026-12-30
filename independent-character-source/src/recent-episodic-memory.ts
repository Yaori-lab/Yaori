import { resolveCognitionProfile } from "./cognition.ts";
import { createHash } from "node:crypto";
import { liveConversation } from "./sleep-boundary.ts"; // v0.8.22.81 (T32)
import { RECENT_UNEXTRACTED_MAX_MS, RecentEpisodeMemoryStore, SqliteRecentEpisodes, type RecentEpisodeBatch } from "./recent-episodic-state.ts";
import { earlierEpisodeBatches } from "./earlier-episodes.ts"; // v0.8.22.98 (T57)
import { promptField, promptRecord, promptTrustBoundary, recordsBlock, type PromptRecord } from "./prompt-trust.ts";
export type { RecentEpisodeBatch, RecentEpisodeSummary } from "./recent-episodic-state.ts";
import type { RecentEpisodeSummary } from "./recent-episodic-state.ts";
import { resolveCharacterApiKey } from "./api-keys.ts";
import { CHATS } from "./chats.ts";
import { CHARACTERS, loadedCharacterConfig, recordMemories } from "./character.ts"; // T132: recordMemories
import {
    characterHasGroupHistory,
    characterWasGroupMemberAt,
    charactersSharePreForkIdentityAt,
    getGroupHistoryTitle,
    getUiTimeZone,
    groupHistoryIdsFor,
    lineageCharacterIds,
    sharedPreForkCutoff,
} from "./config.ts";
import { type ApiKeyProvider } from "./model.ts";
import { formatPromptTimestamp, formatZonedTimestampFromIso } from "./time-zone.ts";
import {
    fallbackReasonFromError,
    logFallbackRecovered,
    logFallbackTransition,
    isPolicyError,
    shouldAdvanceCharacterInternalModel,
    InternalRouteRefusalTracker,
    streamConfiguredModel,
} from "./model-router.ts";
import { characterModelsOf } from "./character-internal-llm.ts"; // T333: the route of the model the Character talks with now
import { createLlmTelemetryRequestId } from "./llm-call-telemetry.ts";
import { routeInputBudget } from "./cognition-context.ts";
import { itemsForCall } from "./prompt-fit.ts";
import { llmLanguageContextForChat, type LlmLanguageContext } from "./llm-language.ts";
import { isChatFileRecord, isUserMessage, linesSinceUnkept, recentLines, recentMessages, storedSpeakerName } from "./storage.ts";
import { isRestraintRecord, restraintEntriesFromLines, SELF_UNSPOKEN_RULE } from "./speech-restraint.ts";
import { detailedDiagnosticsEnabled } from "./detailed-diagnostics.ts";
import type { CharacterId, ChatId, StoredMessage } from "./types.ts";

export const RECENT_EPISODIC_MEMORY_HOURS = 36;
export const RECENT_EPISODE_MIN_MESSAGES = 4;
const RECENT_EPISODE_QUIET_MS = 30 * 60 * 1000;
const RECENT_PENDING_MAX_CHARS = 24_000;
const RECENT_PENDING_RECENT_CHARS = 8_000;
const RECENT_CONTEXT_MAX_CHARS = 24_000;
const RECENT_CONTEXT_RECENT_CHARS = 8_000;
const RECENT_RELEVANCE_QUERY_MESSAGES = 4;
const JSON_ATTEMPTS = 2;
/**
 * v0.8.19.39 (no gap between the layers, a little overlap): Long-term Memory takes the conversation in once a day (after
 * 03:00 and an idle hour); on a day it is late (the PC off, no idle hour), what is older than this layer's 36 hours and not yet taken
 * in was in no layer but Complete Memory. With Long-term Memory on, this layer keeps those episodes until they are taken in
 * (recent-episodic-state.ts RECENT_UNEXTRACTED_MAX_MS at most). server.ts sets where it reads how far they are (null: as before).
 */
export type LongMemoryExtractedThrough = (characterId: CharacterId) => string | null;
let longMemoryExtractedThrough: LongMemoryExtractedThrough | null = null;
export function setLongMemoryExtractedThrough(source: LongMemoryExtractedThrough | null): void { longMemoryExtractedThrough = source; }
/** v0.8.19.39: from when episodes are kept past the window: Long-term Memory on and late; never extracted: from the bound. null: not. */
export function unextractedFrom(longTermOn: boolean, extractedThroughIso: string | null | undefined, nowMs: number): number | null {
    if (!longTermOn) return null;
    const through = extractedThroughIso ? Date.parse(extractedThroughIso) : Number.NEGATIVE_INFINITY;
    if (Number.isNaN(through)) return null;
    const windowFrom = nowMs - RECENT_EPISODIC_MEMORY_HOURS * 60 * 60 * 1000;
    return through < windowFrom ? Math.max(through, nowMs - RECENT_UNEXTRACTED_MAX_MS) : null;
}
function characterUnextractedFrom(characterId: CharacterId, nowMs: number): number | null {
    if (!longMemoryExtractedThrough) return null;
    if (!CHARACTERS[characterId]) return null; // (loadedCharacterConfig throws for a Character not loaded)
    return unextractedFrom(resolveCognitionProfile(loadedCharacterConfig(characterId)).longTermMemory, longMemoryExtractedThrough(characterId), nowMs);
}
// v0.8.15.139: kept between starts in the Character's own database (recent-episodic-state.ts).
// v0.8.22.92 (T66): a batch is as long as its episodes need; the store reads the kept ones by their end (recent-episodic-state.ts)
const recentEpisodeStore = new RecentEpisodeMemoryStore(RECENT_EPISODIC_MEMORY_HOURS * 60 * 60 * 1000, new SqliteRecentEpisodes(), characterUnextractedFrom);

/** v0.8.15.139: the USER edited this chat's record (Complete Memory): its kept summaries are made again from it. */
export function forgetRecentEpisodesOfChat(characterId: CharacterId, chatId: ChatId): void {
    recentEpisodeStore.forgetChat(characterId, chatId);
}

function formatTimestampLocal(isoTimestamp: string): string {
    return formatZonedTimestampFromIso(isoTimestamp, getUiTimeZone());
}

function timestampMillis(timestamp: string): number {
    const value = new Date(timestamp).getTime();
    return Number.isFinite(value) ? value : 0;
}

function normalizedImportance(value: unknown, fallback = 0.5): number {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.max(0, Math.min(1, number));
}

export type RecentMemoryEntry = StoredMessage & {
    sourceChatId: ChatId;
    sourceChatTitle: string;
    sourceChatKind: "individual" | "group";
    /** T132: the separate memory the message is of (character.ts recordMemories; absent: the card's own). */
    memory?: string;
};

export type RecentEpisodicMemoryContext = {
    content: string;
    sourceMessageIds: Set<string>;
    /** v0.8.19.37: the messages this context holds for a cue by words not to look at (heldForRecallByWords). */
    heldMessageIds: Set<string>;
    episodeCount: number;
    pendingMessageCount: number;
};

function participatingChats(characterId: CharacterId): Array<{ id: ChatId; title: string; kind: "individual" | "group" }> {
    const lineageIds = lineageCharacterIds(characterId);
    return Object.values(CHATS)
        .filter((chat) => {
            if (chat.kind === "individual") {
                const peerId = chat.participantIds[0];
                return peerId === characterId || Boolean(peerId && sharedPreForkCutoff(characterId, peerId));
            }
            return lineageIds.some((id) => chat.participantIds.includes(id) || characterHasGroupHistory(chat.id, id));
        })
        .map((chat) => ({ id: chat.id, title: chat.title, kind: chat.kind }) as { id: ChatId; title: string; kind: "individual" | "group" })
        // v0.8.10.3.6: a group that no longer exists (deleted in Akane Chat, or this Character was removed) is
        // still part of what the Character recently experienced.
        // v0.8.15.90 (inefficiency finding 5 of the review of v0.8.15.74): duplicates removed by a Set (before,
        // indexOf from the start for each: quadratic in the number of past groups).
        .concat([...new Set(lineageIds.flatMap((id) => groupHistoryIdsFor(id)))]
            .filter((groupId) => !Object.hasOwn(CHATS, groupId))
            .map((groupId) => ({ id: groupId, title: getGroupHistoryTitle(groupId) ?? groupId, kind: "group" as const })));
}

function groupExperienceBelongsToCharacter(chatId: ChatId, characterId: CharacterId, timestamp: string): boolean {
    if (characterWasGroupMemberAt(chatId, characterId, timestamp)) return true;
    for (const peerId of lineageCharacterIds(characterId)) {
        if (peerId === characterId) continue;
        if (!charactersSharePreForkIdentityAt(characterId, peerId, timestamp)) continue;
        if (characterWasGroupMemberAt(chatId, peerId, timestamp)) return true;
    }
    return false;
}

type ExperiencedChat = ReturnType<typeof participatingChats>[number];

/**
 * A chat's messages and the Character's own decisions not to speak there (v0.8.13.56: they are part of what it recently
 * experienced), from the recent window of the chat's memory (v0.8.15.50: it holds at least RECENT_EPISODIC_MEMORY_HOURS;
 * storage.ts RECENT_HOURS). v0.8.15.84 (SA-02): a chat that is no longer one of the Character's is read for the window only, not kept.
 */
async function recentChatMessages(chat: ExperiencedChat, characterId: CharacterId, cutoff: number): Promise<StoredMessage[]> {
    const lines = Object.hasOwn(CHATS, chat.id) ? await recentLines(chat.id) : await linesSinceUnkept(chat.id, new Date(cutoff).toISOString());
    const restraints = restraintEntriesFromLines(lines, characterId, CHARACTERS[characterId]?.name ?? characterId, chat.id, cutoff);
    return [...lines.filter((line): line is StoredMessage => !isChatFileRecord(line)), ...restraints];
}

/** The current chat's live window, which the episodes leave to the live conversation: its messages, and (v0.8.13.61) the decisions not to speak from its first message on. */
type LiveWindow = { chatId: ChatId; messageIds: ReadonlySet<string>; from: number };
function liveWindowOf(chat: ExperiencedChat, messages: readonly StoredMessage[], currentChatId: ChatId, liveMessageIds: ReadonlySet<string>): LiveWindow {
    const from = chat.id === currentChatId
        ? Math.min(...messages.filter((message) => liveMessageIds.has(message.id)).map((message) => timestampMillis(message.timestamp) || Infinity))
        : Infinity;
    return { chatId: currentChatId, messageIds: liveMessageIds, from };
}
function inLiveWindow(chat: ExperiencedChat, message: StoredMessage, time: number, live: LiveWindow): boolean {
    if (chat.id !== live.chatId) return false;
    return live.messageIds.has(message.id) || (isRestraintRecord(message) && time >= live.from);
}

/** The message is part of this Character's own experience: with the peer of a direct chat who is not a pre-fork self of it, or in a group it (or a pre-fork self) was a member of then. */
function experiencedByCharacter(chat: ExperiencedChat, characterId: CharacterId, message: StoredMessage): boolean {
    if (chat.kind !== "individual") return groupExperienceBelongsToCharacter(chat.id, characterId, message.timestamp);
    const peerId = CHATS[chat.id]?.participantIds[0];
    return !peerId || peerId === characterId || charactersSharePreForkIdentityAt(characterId, peerId, message.timestamp);
}

/**
 * T132 (memory shared or separate): every entry says the memory it is of (`memory`), so each memory's messages are summarized by
 * themselves (planRecentEpisodeBatch) and the unit in front reads its own memory's alone (recentEpisodicInputs). None is left out.
 */
async function loadEligibleEntries(
    characterId: CharacterId,
    currentChatId: ChatId,
    liveMessageIds: ReadonlySet<string>,
    nowMs = Date.now(),
): Promise<RecentMemoryEntry[]> {
    const cutoff = nowMs - RECENT_EPISODIC_MEMORY_HOURS * 60 * 60 * 1000;
    const entries: RecentMemoryEntry[] = [];
    const memories = recordMemories(characterId);

    for (const chat of participatingChats(characterId)) {
        const messages = await recentChatMessages(chat, characterId, cutoff);
        const live = liveWindowOf(chat, messages, currentChatId, liveMessageIds);
        for (const message of messages) {
            const time = timestampMillis(message.timestamp);
            if (!time || time < cutoff || inLiveWindow(chat, message, time, live)) continue;
            if (!experiencedByCharacter(chat, characterId, message)) continue;
            entries.push(entryOf(message, chat.id, chat.title, chat.kind, memories.of));
        }
    }

    return entries.sort((a, b) => timestampMillis(a.timestamp) - timestampMillis(b.timestamp) || a.id.localeCompare(b.id));
}

/** A chat's message as a forming-memory entry, with the memory it is of (T132: `of`, character.ts recordMemories). */
function entryOf(message: StoredMessage, chatId: ChatId, chatTitle: string, chatKind: "individual" | "group", of: (personaId: string | undefined) => string | undefined): RecentMemoryEntry {
    const memory = of(message.personaId);
    return { ...message, sourceChatId: chatId, sourceChatTitle: chatTitle, sourceChatKind: chatKind, ...(memory ? { memory } : {}) };
}

function activeBatchesForCharacter(
    characterId: CharacterId,
    nowMs = Date.now(),
): RecentEpisodeBatch[] {
    const windowFrom = nowMs - RECENT_EPISODIC_MEMORY_HOURS * 60 * 60 * 1000;
    const cutoff = Math.min(windowFrom, characterUnextractedFrom(characterId, nowMs) ?? windowFrom); // v0.8.19.39: and what is not yet in Long-term Memory
    const chatIds = new Set(participatingChats(characterId).map((chat) => chat.id));
    return recentEpisodeStore.snapshot(characterId, nowMs).filter((batch) =>
        batch.characterId === characterId && chatIds.has(batch.chatId) && timestampMillis(batch.occurredAtEnd) >= cutoff,
    );
}

/**
 * T132 (memory shared or separate): whether a batch of episodes is of the memory `front` (character.ts recordMemories: the unit in
 * front's), by the persona it names. Every batch the unit in front reads, in the window, beyond it or older (earlier-episodes.ts), is
 * one of its own memory: an episode cites the messages of one memory alone (planRecentEpisodeBatch, nightEpisodes).
 */
export function batchOfMemory(of: (personaId: string | undefined) => string | undefined, reads: string | undefined | ReadonlyArray<string | undefined>): (batch: RecentEpisodeBatch) => boolean {
    const memories = Array.isArray(reads) ? reads : [reads]; // T132 (one way, outside memory): the memories the unit in front reads
    return (batch) => memories.includes(of(batch.personaId));
}

function coveredMessageIds(batches: readonly RecentEpisodeBatch[]): Set<string> {
    const ids = new Set<string>();
    // batch.sourceMessageIds lists every planned source message, also those the model
    // omitted from the generated episode summaries. Treat only message IDs explicitly
    // grounded by an episode as consolidated, so omitted lines stay available as RAW.
    for (const batch of batches) {
        for (const episode of batch.episodes) {
            for (const id of episode.sourceMessageIds) ids.add(id);
        }
    }
    return ids;
}

/**
 * Who a stored message is to the Character's memory: SELF_UNSPOKEN (its own decision not to speak), SELF (its own words, or of
 * the Character it was forked from, before the fork), PARTICIPANT (anyone else). v0.8.22.80 (R13): the one place (Long-term
 * Memory's extraction and the individual chat's archive had their own copies).
 */
export function messageSpeakerType(message: StoredMessage, characterId: CharacterId): "SELF" | "SELF_UNSPOKEN" | "PARTICIPANT" {
    if (isRestraintRecord(message)) return "SELF_UNSPOKEN";
    if (!isUserMessage(message) && (message.speakerId === characterId || charactersSharePreForkIdentityAt(characterId, message.speakerId, message.timestamp))) return "SELF";
    return "PARTICIPANT";
}

function renderPendingEntry(entry: RecentMemoryEntry, characterId: CharacterId): PromptRecord {
    const type = messageSpeakerType(entry, characterId);
    const label = storedSpeakerName(entry);
    return promptRecord([formatPromptTimestamp(entry.timestamp, getUiTimeZone()), entry.sourceChatTitle, type, label], entry.content);
}

function recentRecallQuery(history: readonly StoredMessage[]): string {
    return history
        .slice(-RECENT_RELEVANCE_QUERY_MESSAGES)
        .map((message) => {
            const content = message.content.trim();
            if (!content) return "";
            const label = storedSpeakerName(message);
            return promptRecord([label], content);
        })
        .filter(Boolean)
        .join("\n")
        .slice(-6000);
}

function normalizedForRecentSearch(text: string): string {
    // T330: the case mapping of no language (Unicode's own): the grams are compared in memory only, never stored
    return text.toLowerCase().replace(/\s+/gu, " ").trim();
}

function recentSearchGrams(text: string): Set<string> {
    const normalized = normalizedForRecentSearch(text);
    const grams = new Set<string>();
    const chars = [...normalized];
    for (const size of [2, 3]) {
        for (let index = 0; index <= chars.length - size; index++) {
            const gram = chars.slice(index, index + size).join("");
            if (gram.trim().length >= size) grams.add(gram);
        }
    }
    // Preserve hintWords one-character symbols such as 🌈 as exact recall keys.
    for (const char of chars) {
        if (/\p{Extended_Pictographic}/u.test(char)) grams.add(`symbol:${char}`);
    }
    return grams;
}

function recentTextRelevance(queryGrams: ReadonlySet<string>, text: string): number {
    if (queryGrams.size === 0) return 0;
    const candidate = recentSearchGrams(text);
    if (candidate.size === 0) return 0;
    let matchedWeight = 0;
    let queryWeight = 0;
    for (const gram of queryGrams) {
        const weight = gram.startsWith("symbol:") ? 20 : /^[a-z0-9_+.-]{2,3}$/u.test(gram) ? 4 : 1;
        queryWeight += weight;
        if (candidate.has(gram)) matchedWeight += weight;
    }
    return queryWeight > 0 ? matchedWeight / queryWeight : 0;
}

export function trimPendingEntries(entries: RecentMemoryEntry[], queryText = ""): RecentMemoryEntry[] {
    const queryGrams = recentSearchGrams(queryText);
    const selectedIds = new Set<string>();
    let usedChars = 0;

    const estimatedChars = (entry: RecentMemoryEntry): number => entry.content.length + entry.sourceChatTitle.length + 120;
    const addEntry = (entry: RecentMemoryEntry, maxChars = RECENT_PENDING_MAX_CHARS): boolean => {
        if (selectedIds.has(entry.id)) return false;
        const estimated = estimatedChars(entry);
        if (selectedIds.size > 0 && usedChars + estimated > maxChars) return false;
        selectedIds.add(entry.id);
        usedChars += estimated;
        return true;
    };

    // Reserve part of the prompt budget for the newest forming RAW lines so the
    // immediate conversational thread remains natural regardless of message rate.
    for (let index = entries.length - 1; index >= 0 && usedChars < RECENT_PENDING_RECENT_CHARS; index--) {
        addEntry(entries[index]!, RECENT_PENDING_RECENT_CHARS);
    }

    // Search the complete 36-hour forming-memory pool, not merely a fixed number
    // of recent messages. High-volume days therefore increase the candidate pool
    // without making old-but-relevant same-day facts unreachable.
    if (queryGrams.size > 0 && usedChars < RECENT_PENDING_MAX_CHARS) {
        const relevant = entries
            .filter((entry) => !selectedIds.has(entry.id))
            .map((entry) => ({
                entry,
                score: recentTextRelevance(
                    queryGrams,
                    `${entry.sourceChatTitle}\n${storedSpeakerName(entry)}\n${entry.content}`,
                ),
            }))
            .filter((item) => item.score > 0)
            .sort((a, b) => b.score - a.score || timestampMillis(b.entry.timestamp) - timestampMillis(a.entry.timestamp));
        for (const item of relevant) addEntry(item.entry);
    }

    // Spend any remaining character budget on the newest unselected RAW lines.
    for (let index = entries.length - 1; index >= 0 && usedChars < RECENT_PENDING_MAX_CHARS; index--) {
        addEntry(entries[index]!);
    }

    return entries.filter((entry) => selectedIds.has(entry.id));
}

export function selectEpisodeBatchesForContext(
    batches: readonly RecentEpisodeBatch[],
    queryText = "",
    earlier: readonly RecentEpisodeBatch[] = [],
): RecentEpisodeBatch[] {
    const ordered = [...batches].sort((a, b) =>
        timestampMillis(b.occurredAtEnd) - timestampMillis(a.occurredAtEnd) || b.key.localeCompare(a.key),
    );
    const selected: RecentEpisodeBatch[] = [];
    const selectedKeys = new Set<string>();
    let usedChars = 0;

    const batchChars = (batch: RecentEpisodeBatch): number =>
        batch.episodes.reduce((sum, episode) => sum + episode.summary.length + 120, 0);
    const addBatch = (batch: RecentEpisodeBatch, maxChars = RECENT_CONTEXT_MAX_CHARS): boolean => {
        if (selectedKeys.has(batch.key)) return false;
        const estimated = batchChars(batch);
        if (selected.length > 0 && usedChars + estimated > maxChars) return false;
        selected.push(batch);
        selectedKeys.add(batch.key);
        usedChars += estimated;
        return true;
    };

    // Keep a recent-context reserve by character budget rather than episode count.
    // A busy day may generate far more episodes than a quiet day; count-based caps
    // made recall quality depend on how talkative the user happened to be.
    for (const batch of ordered) {
        if (usedChars >= RECENT_CONTEXT_RECENT_CHARS) break;
        addBatch(batch, RECENT_CONTEXT_RECENT_CHARS);
    }

    // Search every active 36-hour episode that was not already selected. This is a
    // local API-free pass, so the candidate pool can grow with conversation volume
    // while the injected prompt remains bounded by RECENT_CONTEXT_MAX_CHARS.
    const queryGrams = recentSearchGrams(queryText);
    if (queryGrams.size > 0 && usedChars < RECENT_CONTEXT_MAX_CHARS) {
        const relevant = ordered
            .filter((batch) => !selectedKeys.has(batch.key))
            .map((batch) => ({
                batch,
                score: recentTextRelevance(queryGrams, `${batch.chatTitle}\n${batch.episodes.map((episode) => episode.summary).join("\n")}`),
            }))
            .filter((item) => item.score > 0)
            .sort((a, b) => b.score - a.score || timestampMillis(b.batch.occurredAtEnd) - timestampMillis(a.batch.occurredAtEnd));
        for (const item of relevant) addBatch(item.batch);
    }

    // v0.8.22.98 (T57): then the episodes older than the window that the topic found (earlier-episodes.ts, the best first), in the same budget
    for (const batch of earlier) {
        if (usedChars >= RECENT_CONTEXT_MAX_CHARS) break;
        addBatch(batch);
    }

    // Backfill the remaining character budget with additional recent context.
    for (const batch of ordered) {
        if (usedChars >= RECENT_CONTEXT_MAX_CHARS) break;
        addBatch(batch);
    }

    return selected.sort((a, b) => timestampMillis(a.occurredAtStart) - timestampMillis(b.occurredAtStart));
}

export type RecentActiveContextCandidate = {
    id: string;
    summary: string;
    occurredAt: string;
    chatTitle: string;
    sourceMessageIds: string[];
    importance: number;
    relevance: number;
    /** v0.7.2.4: local Live Conversation attention; never implies a Recent Episodic record exists. */
    origin?: "recent-episodic" | "live-conversation";
    /** Carry an already-fired Live topic after it leaves the Live window without refreshing its clock. */
    carriedActivation?: number;
    carriedActivatedAt?: string;
};

export type RecentActiveContextSource = {
    candidates: RecentActiveContextCandidate[];
    formingSourceMessageIds: Set<string>;
};

function recentEpisodeCandidateId(batch: RecentEpisodeBatch, episode: RecentEpisodeSummary): string {
    const suffix = createHash("sha256")
        .update(`${episode.summary}\n${episode.sourceMessageIds.join("\n")}`)
        .digest("hex")
        .slice(0, 16);
    return `${batch.key}:${suffix}`;
}

/**
 * What both readers of Recent Episodic Memory start from (none while the Character's episodic memory is off): its episodes
 * still within the window, the words they are looked for by (the live conversation and the Semantic Knowledge cue) and the
 * forming messages (not yet summarized, outside the live conversation), trimmed by those words.
 */
async function recentEpisodicInputs(
    characterId: CharacterId,
    currentChatId: ChatId,
    currentLiveHistory?: readonly StoredMessage[],
    semanticKnowledgeCue?: string | null,
): Promise<{ activeBatches: RecentEpisodeBatch[]; ofFront: (batch: RecentEpisodeBatch) => boolean; queryText: string; pending: RecentMemoryEntry[] } | null> {
    const profile = resolveCognitionProfile(loadedCharacterConfig(characterId));
    if (!profile.episodicMemory) return null;
    const liveHistory = currentLiveHistory ?? liveConversation(characterId, profile, await recentMessages(currentChatId));
    const liveMessageIds = new Set(liveHistory.map((message) => message.id));
    const memories = recordMemories(characterId);
    const ofFront = batchOfMemory(memories.of, memories.reads); // T132: the memories the unit in front reads
    const entries = (await loadEligibleEntries(characterId, currentChatId, liveMessageIds)).filter((entry) => memories.reads.includes(entry.memory));
    const activeBatches = activeBatchesForCharacter(characterId).filter(ofFront);
    const covered = coveredMessageIds(activeBatches);
    const queryText = [recentRecallQuery(liveHistory), semanticKnowledgeCue?.slice(0, 1200)].filter(Boolean).join("\n");
    return { activeBatches, ofFront, queryText, pending: trimPendingEntries(entries.filter((entry) => !covered.has(entry.id)), queryText) };
}

/**
 * v0.5.4.8 Active Context source.
 *
 * Consolidated Recent Episodes are no longer bulk-injected here. They are exposed as
 * scored candidates so Recent and LongMemory compete for the same per-character
 * Active Context budget. Unconsolidated RAW lines remain a short-lived safety bridge
 * outside that budget until the existing Recent Episode compressor has grounded them.
 */
export async function loadRecentEpisodicMemoryForActiveContext(
    characterId: CharacterId,
    currentChatId: ChatId,
    currentLiveHistory?: readonly StoredMessage[],
    semanticKnowledgeCue?: string | null,
): Promise<RecentActiveContextSource | null> {
    const inputs = await recentEpisodicInputs(characterId, currentChatId, currentLiveHistory, semanticKnowledgeCue);
    if (!inputs) return null;
    const { activeBatches, queryText, pending } = inputs;
    const queryGrams = recentSearchGrams(queryText);

    const candidates = activeBatches.flatMap((batch) => batch.episodes.map((episode) => ({
        id: recentEpisodeCandidateId(batch, episode),
        summary: episode.summary,
        occurredAt: batch.occurredAtEnd,
        chatTitle: batch.chatTitle,
        sourceMessageIds: [...episode.sourceMessageIds],
        importance: normalizedImportance(episode.importance),
        relevance: recentTextRelevance(queryGrams, `${batch.chatTitle}\n${episode.summary}`),
    })));

    // v0.8.15.37: the forming records' own text was built here but never reached a prompt; only
    // their message ids are used (cognition-lanes.ts keeps them out of the long-term memory search).
    const formingSourceMessageIds = new Set(pending.map((entry) => entry.id));

    if (candidates.length === 0 && pending.length === 0) return null;

    return { candidates, formingSourceMessageIds };
}

/**
 * v0.8.19.37 (no gap between the layers, a little overlap, not too much): the messages Recent Episodic Memory gives
 * this time, which a cue by words (direct-chat-archive.ts recallCueHits) does not look at again: every selected batch's episodes'
 * messages and the forming lines, except the oldest selected batch (4 to 8 messages; a summary keeps no words, so its words stay
 * findable: the overlap at the edge). What it did not give (a busy day's older batches) is looked at: no gap.
 */
export function heldForRecallByWords(selectedBatches: readonly Pick<RecentEpisodeBatch, "occurredAtStart" | "episodes">[], pendingIds: Iterable<string>): Set<string> {
    const held = new Set<string>(pendingIds);
    const ordered = [...selectedBatches].sort((a, b) => timestampMillis(a.occurredAtStart) - timestampMillis(b.occurredAtStart));
    for (const batch of ordered.slice(1)) for (const episode of batch.episodes) for (const id of episode.sourceMessageIds) held.add(id);
    return held;
}

/** The episodes and forming messages given to the speech, as prompt records, and the messages they stand for. */
function recentEpisodicRecords(selectedBatches: readonly RecentEpisodeBatch[], pending: readonly RecentMemoryEntry[], characterId: CharacterId, earlierKeys: ReadonlySet<string> = new Set()) {
    const sourceMessageIds = new Set<string>();
    const episodeBlocks: PromptRecord[] = [];
    let episodeCount = 0;
    for (const batch of selectedBatches) {
        for (const episode of batch.episodes) {
            for (const id of episode.sourceMessageIds) sourceMessageIds.add(id);
            episodeCount++;
            // v0.8.22.98 (T57): one older than the window, found by the topic, is said to be so
            episodeBlocks.push(promptRecord([earlierKeys.has(batch.key) ? "EARLIER EPISODE" : "RECENT EPISODE", formatPromptTimestamp(batch.occurredAtEnd, getUiTimeZone()), batch.chatTitle], episode.summary));
        }
    }

    const pendingBlocks: PromptRecord[] = [];
    for (const entry of pending) {
        sourceMessageIds.add(entry.id);
        pendingBlocks.push(renderPendingEntry(entry, characterId));
    }
    return { sourceMessageIds, episodeBlocks, pendingBlocks, episodeCount };
}

export async function loadRecentEpisodicMemoryContext(
    characterId: CharacterId,
    currentChatId: ChatId,
    currentLiveHistory?: readonly StoredMessage[],
    semanticKnowledgeCue?: string | null,
): Promise<RecentEpisodicMemoryContext | null> {
    const inputs = await recentEpisodicInputs(characterId, currentChatId, currentLiveHistory, semanticKnowledgeCue);
    if (!inputs) return null;
    const { pending } = inputs;
    // v0.8.22.98 (T57): the episodes older than the window, by the topic (as the long-term memories: earlier-episodes.ts)
    const earlier = (await earlierEpisodeBatches(characterId, inputs.queryText, new Set(inputs.activeBatches.map((batch) => batch.key)))).filter(inputs.ofFront); // T132
    const selectedBatches = selectEpisodeBatchesForContext(inputs.activeBatches, inputs.queryText, earlier);

    if (selectedBatches.length === 0 && pending.length === 0) return null;

    const earlierKeys = new Set(earlier.map((batch) => batch.key));
    const { sourceMessageIds, episodeBlocks, pendingBlocks, episodeCount } = recentEpisodicRecords(selectedBatches, pending, characterId, earlierKeys);

    const currentChat = CHATS[currentChatId];
    if (!currentChat) return null;

    const sections = [
        episodeBlocks.length > 0 ? recordsBlock("completed-recent-episodes", episodeBlocks) : "",
        pendingBlocks.length > 0 ? recordsBlock("forming-recent-episodes-not-yet-summarized", pendingBlocks) : "",
    ].filter(Boolean);

    const content = `# Recent Episodic Memory: recent experiences\n` +
        `- This layer retains episodic memory of recent experiences pushed out of the current raw conversation history and events you recently experienced in other chats.\n` +
        `- A RECENT EPISODE compresses recent conversation into event-level units. Forming records are merely awaiting summarization and are not forgotten.\n` +
        // v0.8.22.98 (T57): a fact, not an instruction (R09)
        (earlierKeys.size ? `- An EARLIER EPISODE is an older episode of yours that the current topic brought back.\n` : "") +
        // v0.8.15.36-37: the trust rules, the SELF_UNSPOKEN rule, the current chat and person, how
        // this layer keeps its memories, the speaker labels, other chats' scenes and "prefer the newer" are said once
        // elsewhere in the prompt (# Current chat, # Conversation, # Data trust), or not at all.
        sections.join("\n\n");

    console.log(
        `[RecentMemory] ${CHARACTERS[characterId]?.name ?? characterId}: ` +
        `${episodeCount} episodes + ${pending.length} forming messages from ` +
        `${new Set([...selectedBatches.map((batch) => batch.chatId), ...pending.map((entry) => entry.sourceChatId)]).size} chats`,
    );

    const heldMessageIds = heldForRecallByWords(selectedBatches, pending.map((entry) => entry.id)); // v0.8.19.37
    return { content, sourceMessageIds, heldMessageIds, episodeCount, pendingMessageCount: pending.length };
}

function batchKey(characterId: CharacterId, chatId: ChatId, messages: readonly RecentMemoryEntry[]): string {
    return createHash("sha256")
        .update(`${characterId}\n${chatId}\n${messages.map((message) => message.id).join("\n")}`)
        .digest("hex")
        .slice(0, 32);
}

export type PlannedRecentEpisodeBatch = {
    key: string;
    chatId: ChatId;
    chatTitle: string;
    chatKind: "individual" | "group";
    messages: RecentMemoryEntry[];
    /** T132: the separate memory of all its messages (absent: the card's own). */
    personaId?: string;
};

/**
 * v0.8.22.92 (T66, R15): how one summarizing of the Character's episodes is measured: its route's input budget (the smallest of its
 * models; null: none named) and its prompt as sent, made for a chat (R16: the chat's language read once, not for every measuring).
 */
export type EpisodeCall = { budget: number | null; promptFor: (chatId: ChatId) => (batch: PlannedRecentEpisodeBatch) => string };

/** v0.8.22.92 (T66): the Character's EpisodeCall (the prompt every model of its route is given: recentEpisodePrompt). */
function episodeCallOf(characterId: CharacterId): EpisodeCall {
    const character = CHARACTERS[characterId];
    if (!character) throw new Error(`RecentMemory: character ${characterId} is not configured.`);
    const route = characterModelsOf(character.config, "recent_episodic");
    return {
        budget: route.length ? routeInputBudget(route) : null,
        promptFor: (chatId) => { const language = llmLanguageContextForChat(chatId); return (batch) => recentEpisodePrompt(characterId, character.name, batch, language); },
    };
}

type EpisodeChat = Pick<PlannedRecentEpisodeBatch, "chatId" | "chatTitle" | "chatKind" | "personaId">;

/**
 * v0.8.22.92 (T66, Q35-A: what belongs together is decided by the episodes; R15): the next part of a chat's waiting messages (in
 * order) one summarizing takes: as many from the first as its prompt fits in `call`'s budget (no longer cut at 8 messages or a
 * pause of 90 minutes: itemsForCall). A message whose prompt does not fit even alone is not summarized, and is never cut (R27: an
 * episode of its beginning would stand for all of it in Long-term Memory): it stays forming memory, and Long-term Memory takes it
 * as it is. A part every model refused (`suppressed`) is tried by its first half, down to one message; a message refused alone is
 * left out the same way. Null: nothing of the chat can be given.
 */
function nextChatBatch(characterId: CharacterId, chat: EpisodeChat, waiting: readonly RecentMemoryEntry[], suppressed: ReadonlySet<string>, call: EpisodeCall): PlannedRecentEpisodeBatch | null {
    const batchOf = (messages: RecentMemoryEntry[]): PlannedRecentEpisodeBatch => ({ key: batchKey(characterId, chat.chatId, messages), ...chat, messages });
    const prompt = call.promptFor(chat.chatId);
    const fitted = (messages: readonly RecentMemoryEntry[]) => itemsForCall(messages, { budget: call.budget, system: RECENT_EPISODE_EXTRACTION_TRIGGER,
        input: (some) => prompt(batchOf([...some])), most: messages.length, beginning: (message) => message /* never cut: one that does not fit alone gives null */ });
    const open = waiting.filter((message) => !suppressed.has(batchOf([message]).key) && fitted([message]) !== null);
    let taken = fitted(open);
    if (!taken?.length) return null;
    while (suppressed.has(batchOf([...taken]).key)) taken = taken.slice(0, Math.ceil(taken.length / 2));
    return batchOf([...taken]);
}

/** T132: the chat and memory of an entry, as its episodes say them. */
function episodeChatOf(entry: RecentMemoryEntry): EpisodeChat {
    return { chatId: entry.sourceChatId, chatTitle: entry.sourceChatTitle, chatKind: entry.sourceChatKind, ...(entry.memory ? { personaId: entry.memory } : {}) };
}

/** T132: the entries of each chat and memory (`memory`), in their order. */
function byChatAndMemory(entries: readonly RecentMemoryEntry[]): Map<string, RecentMemoryEntry[]> {
    const groups = new Map<string, RecentMemoryEntry[]>();
    for (const entry of entries) {
        const key = `${entry.sourceChatId}\n${entry.memory ?? ""}`;
        const group = groups.get(key);
        if (group) group.push(entry); else groups.set(key, [entry]);
    }
    return groups;
}

/**
 * The next batch to summarize: of the chat whose waiting messages call for it (RECENT_EPISODE_MIN_MESSAGES, or two after a quiet
 * while), the current chat first, then the oldest. v0.8.22.92 (T66): all of a chat's waiting messages that fit (nextChatBatch).
 */
export function planRecentEpisodeBatch(
    characterId: CharacterId,
    currentChatId: ChatId,
    pendingEntries: readonly RecentMemoryEntry[],
    suppressedKeys: ReadonlySet<string>,
    nowMs: number,
    call: EpisodeCall,
): PlannedRecentEpisodeBatch | null {
    const candidates: PlannedRecentEpisodeBatch[] = [];
    for (const entries of byChatAndMemory(pendingEntries).values()) { // T132: a chat's messages of each memory by themselves (R27: every memory's)
        const sorted = [...entries].sort((a, b) => timestampMillis(a.timestamp) - timestampMillis(b.timestamp) || a.id.localeCompare(b.id));
        const quiet = nowMs - timestampMillis(sorted.at(-1)!.timestamp) >= RECENT_EPISODE_QUIET_MS;
        if (sorted.length < RECENT_EPISODE_MIN_MESSAGES && !(quiet && sorted.length >= 2)) continue;
        const batch = nextChatBatch(characterId, episodeChatOf(sorted[0]!), sorted, suppressedKeys, call);
        if (batch) candidates.push(batch);
    }

    candidates.sort((a, b) => {
        const aCurrent = a.chatId === currentChatId ? 0 : 1;
        const bCurrent = b.chatId === currentChatId ? 0 : 1;
        if (aCurrent !== bCurrent) return aCurrent - bCurrent;
        const aTime = timestampMillis(a.messages[0]!.timestamp);
        const bTime = timestampMillis(b.messages[0]!.timestamp);
        return aTime - bTime || a.chatId.localeCompare(b.chatId) || a.key.localeCompare(b.key);
    });
    return candidates[0] ?? null;
}

function transcriptForBatch(batch: PlannedRecentEpisodeBatch, characterId: CharacterId): PromptRecord[] {
    return batch.messages.map((message) => {
        const type = messageSpeakerType(message, characterId);
        const label = storedSpeakerName(message);
        return promptRecord([`messageId=${message.id}`, formatTimestampLocal(message.timestamp), type, label], message.content);
    });
}

function recentEpisodePrompt(characterId: CharacterId, characterName: string, batch: PlannedRecentEpisodeBatch, languageContext: LlmLanguageContext): string {
    return `You are Akane Chat's Recent Episodic Memory organizer. Target character: "${characterName}".\n` +
        `This is not a long-term-memory admission filter. Compress recent experience into episode-level units so events, flow, and unfinished matters remain naturally available after the raw conversation buffer advances.\n` +
        `Assign importance from 0 to 1 to each episode. This is not for deleting low-importance episodes; it is a shared importance signal that prevents important topics from sinking unnaturally in Active Context before LongMemory consolidation. As a guide: 0.0-0.2 trivial, 0.3-0.5 ordinary, 0.6-0.8 important for future continuity, 0.9-1.0 extremely important matters such as people, relationships, strong promises, or major decisions.\n` +
        `Do not invent facts, actions, or emotions that are not present in the record.\n` +
        `${promptTrustBoundary(1, "en")}\n` +
        `Strictly differentiate SELF and PARTICIPANT speaker types. SELF is the target character's own experience, including the same-origin individual before a Fork split; PARTICIPANT is any other person's utterance. Preserve person names and do not merge identities.\n` +
        `${SELF_UNSPOKEN_RULE}\n` +
        `Do not identify PARTICIPANT people by name alone. When identity information is shown, use it as a clue. Do not mix experiences of different people; if names alone are insufficient, retain necessary identity information in the summary.\n` +
        `Even for ordinary conversation with little long-term value, preserve decisions, promises, current location, movement, work, emotional changes, topic flow, and unfinished matters needed for immediate continuity.\n` +
        `Do not prioritize only physical events. Definitions, rules, settings, specifications, classifications, technical information, corrections, validation results, preferences, reasons, and other newly shared knowledge explained by PARTICIPANT are also recent experience.\n` +
        `Merge verbatim restatements and duplicates. Organize these ${batch.messages.length} messages into as many semantically coherent recent episodes as their topics make; messages far apart may belong to one episode.\n` +
        `Each summary should normally be a natural third-person sentence with the target character as subject and include the people, events, decisions, shared knowledge, and continuing state needed later. Write natural-language output in the language identified by BCP 47 tag "${languageContext.outputLanguage}". Do not turn a secret or scene from another chat into permission to reveal it.\n` +
        `sourceMessageIds are not merely processed markers. Attach only messageIds whose substance is actually preserved by that summary. Every input messageId must appear in at least one episode's sourceMessageIds.\n` +
        `Return JSON only, with no explanation or Markdown: {"episodes":[{"summary":"...","sourceMessageIds":["..."],"importance":0.7}]}\n\n` +
        `Conversation location: ${promptField(batch.chatTitle)} (${batch.chatKind === "group" ? "group" : "individual"})\n` +
        `CONVERSATION RECORD:\n${recordsBlock("conversation-record", transcriptForBatch(batch, characterId))}`;
}

export const RECENT_EPISODE_EXTRACTION_TRIGGER =
    `[Akane Chat internal Recent Episodic Memory organization trigger / not a participant utterance]\n` +
    `Using only the conversation-record data above as evidence, organize the target character's recent experiences into the specified JSON format.`;

function stripJsonWrapper(raw: string): string {
    const trimmed = raw.trim()
        .replace(/^```(?:json)?\s*/iu, "")
        .replace(/\s*```$/u, "")
        .trim();
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start < 0 || end < start) throw new Error("recent episode extractor did not return a JSON object");
    return trimmed.slice(start, end + 1);
}

export function parseRecentEpisodeResponse(raw: string, batch: PlannedRecentEpisodeBatch): RecentEpisodeSummary[] {
    const parsed = JSON.parse(stripJsonWrapper(raw)) as { episodes?: unknown };
    if (!Array.isArray(parsed.episodes)) throw new Error("recent episode extractor JSON has no episodes array");
    const allowed = new Set(batch.messages.map((message) => message.id));
    const result: RecentEpisodeSummary[] = [];
    const seen = new Set<string>();

    for (const rawEpisode of parsed.episodes) {
        if (!rawEpisode || typeof rawEpisode !== "object") continue;
        const item = rawEpisode as Record<string, unknown>;
        const summary = typeof item.summary === "string" ? item.summary.trim() : ""; // v0.8.22.83: whole (until then 2,000 characters)
        if (!summary || seen.has(summary)) continue;
        const ids = Array.isArray(item.sourceMessageIds)
            ? [...new Set(item.sourceMessageIds.map((id) => String(id)).filter((id) => allowed.has(id)))]
            : [];
        const rawImportance = Number(item.importance);
        if (ids.length === 0 || !Number.isFinite(rawImportance)) continue;
        seen.add(summary);
        result.push({
            summary,
            sourceMessageIds: ids,
            importance: normalizedImportance(rawImportance),
        });
    }

    if (result.length === 0) throw new Error("recent episode extractor returned no usable episodes");

    const covered = new Set(result.flatMap((episode) => episode.sourceMessageIds));
    const missing = batch.messages.map((message) => message.id).filter((id) => !covered.has(id));
    if (missing.length > 0) {
        throw new Error(`recent episode extractor omitted source messages: ${missing.join(", ")}`);
    }
    return result;
}

function recentMemoryApiKey(characterId: CharacterId, provider: ApiKeyProvider, configuredEnvName?: string): string {
    return resolveCharacterApiKey(
        characterId,
        provider,
        `RecentMemory/${CHARACTERS[characterId]?.name ?? characterId}`,
        configuredEnvName,
    );
}

/** One summarizing of a planned batch: the Character's internal route for it, and what went wrong so far. */
type RecentSummaryRun = {
    characterId: CharacterId;
    name: string;
    batch: PlannedRecentEpisodeBatch;
    route: ReturnType<typeof characterModelsOf>;
    requestId: string;
    routeOutcome: InternalRouteRefusalTracker;
    lastError: unknown;
};

async function streamRecentEpisodes(run: RecentSummaryRun, routeIndex: number) {
    const languageContext = llmLanguageContextForChat(run.batch.chatId);
    return streamConfiguredModel(run.route[routeIndex]!.id, {
        getApiKey: (provider, configuredEnvName) => recentMemoryApiKey(run.characterId, provider, configuredEnvName),
        system: recentEpisodePrompt(run.characterId, run.name, run.batch, languageContext),
        messages: [{ role: "user", content: RECENT_EPISODE_EXTRACTION_TRIGGER }],
        allowWebSearch: false,
        logLabel: `RecentMemory/${run.name}`,
        languageContext,
        telemetry: { characterId: run.characterId, purpose: "recent_episodic", requestId: run.requestId, fallbackIndex: routeIndex },
        onText() { /* internal memory maintenance */ },
    });
}

/** The model's answer as the batch's episodes, each grounded in its messages (throws when the answer is not usable). */
function groundedRecentBatch(run: RecentSummaryRun, routeIndex: number, result: { text: string; modelId: string }): RecentEpisodeBatch {
    const { batch, characterId } = run;
    const episodes = parseRecentEpisodeResponse(result.text, batch);
    const groundedIds = [...new Set(episodes.flatMap((episode) => episode.sourceMessageIds))];
    const groundedMessages = batch.messages.filter((message) => groundedIds.includes(message.id));
    if (routeIndex > 0) {
        logFallbackRecovered({
            label: `RecentMemory/${run.name}`,
            purpose: "recent_episodic",
            requestId: run.requestId,
            modelId: run.route[routeIndex]!.id,
            fallbackIndex: routeIndex,
        });
    }
    return {
        key: batch.key,
        characterId,
        chatId: batch.chatId,
        chatTitle: batch.chatTitle,
        chatKind: batch.chatKind,
        occurredAtStart: groundedMessages[0]?.timestamp ?? batch.messages[0]!.timestamp,
        occurredAtEnd: groundedMessages.at(-1)?.timestamp ?? batch.messages.at(-1)!.timestamp,
        sourceMessageIds: groundedIds,
        episodes,
        extractionModel: result.modelId,
        createdAt: new Date().toISOString(),
        ...(batch.personaId ? { personaId: batch.personaId } : {}), // T132
    };
}

/** An answer that left messages out of every episode: which ones (the conversation text, and the answer, only with detailed logs: v0.8.15.8). */
function logOmittedMessages(run: RecentSummaryRun, routeIndex: number, attempt: number, error: unknown, answer: string): void {
    const detail = error instanceof Error ? error.message : String(error);
    const omittedPrefix = "recent episode extractor omitted source messages: ";
    if (!detail.startsWith(omittedPrefix)) return;
    const omittedIds = new Set(
        detail
            .slice(omittedPrefix.length)
            .split(",")
            .map((id) => id.trim())
            .filter(Boolean),
    );
    const omittedMessages = run.batch.messages
        .filter((message) => omittedIds.has(message.id))
        .map((message) => ({
            id: message.id,
            timestamp: message.timestamp,
            speakerId: message.speakerId,
            userId: message.userId ?? null,
            speakerName: storedSpeakerName(message),
            modelId: message.modelId ?? null,
            content: message.content,
            attachments: message.attachments ?? [],
        }));
    console.log(`[RecentMemoryValidation] ${JSON.stringify({
        characterId: run.characterId,
        characterName: run.name,
        modelId: run.route[routeIndex]!.id,
        fallbackIndex: routeIndex,
        attempt,
        chatId: run.batch.chatId,
        chatTitle: run.batch.chatTitle,
        ...(detailedDiagnosticsEnabled()
            ? { rawResponse: answer, omittedMessages }
            : { rawResponseChars: answer.length, omittedMessageIds: omittedMessages.map((message) => message.id) }),
    })}`);
}

/** The move from this model to the next of the route, said in the log. */
function logRecentFallback(run: RecentSummaryRun, routeIndex: number, why: Pick<Parameters<typeof logFallbackTransition>[0], "callStatus" | "taskStatus" | "reason" | "detail">): void {
    logFallbackTransition({
        label: `RecentMemory/${run.name}`,
        purpose: "recent_episodic",
        requestId: run.requestId,
        fromModelId: run.route[routeIndex]!.id,
        fromFallbackIndex: routeIndex,
        toModelId: run.route[routeIndex + 1]!.id,
        toFallbackIndex: routeIndex + 1,
        ...why,
    });
}

/**
 * The tries with one model of the route: a usable answer gives the batch; an unusable one is asked again (JSON_ATTEMPTS),
 * then the next model; a failure the route moves on from goes to the next model; any other failure ends the summarizing.
 */
async function summarizeWithModel(run: RecentSummaryRun, routeIndex: number): Promise<{ batch?: RecentEpisodeBatch; next?: true }> {
    const hasNext = routeIndex + 1 < run.route.length;
    for (let attempt = 1; attempt <= JSON_ATTEMPTS; attempt++) {
        let result: Awaited<ReturnType<typeof streamRecentEpisodes>>;
        try {
            result = await streamRecentEpisodes(run, routeIndex);
        } catch (error) {
            run.lastError = error;
            run.routeOutcome.note(error);
            if (!hasNext || !shouldAdvanceCharacterInternalModel(error)) throw run.routeOutcome.exhausted(error);
            const reason = fallbackReasonFromError(error);
            logRecentFallback(run, routeIndex, { callStatus: reason.callStatus, taskStatus: "not_evaluated", reason: reason.reason, detail: reason.detail });
            return { next: true };
        }
        try {
            return { batch: groundedRecentBatch(run, routeIndex, result) };
        } catch (error) {
            run.lastError = error;
            run.routeOutcome.note(error);
            logOmittedMessages(run, routeIndex, attempt, error, result.text);
            if (attempt < JSON_ATTEMPTS || !hasNext) continue;
            logRecentFallback(run, routeIndex, { callStatus: "completed", taskStatus: "validation_failed", reason: "validation_failed", detail: error instanceof Error ? error.message : String(error) });
            return { next: true };
        }
    }
    return {};
}

async function summarizeBatch(characterId: CharacterId, batch: PlannedRecentEpisodeBatch): Promise<RecentEpisodeBatch> {
    const character = CHARACTERS[characterId];
    if (!character) throw new Error(`RecentMemory: character ${characterId} is not configured.`);
    const run: RecentSummaryRun = {
        characterId,
        name: character.name,
        batch,
        route: characterModelsOf(character.config, "recent_episodic"),
        requestId: createLlmTelemetryRequestId(),
        routeOutcome: new InternalRouteRefusalTracker(),
        lastError: null,
    };
    for (let routeIndex = 0; routeIndex < run.route.length; routeIndex++) {
        const outcome = await summarizeWithModel(run, routeIndex);
        if (outcome.batch) return outcome.batch;
        if (!outcome.next) break;
    }

    const exhausted = run.routeOutcome.exhausted(run.lastError);
    throw exhausted instanceof Error ? exhausted : new Error("RecentMemory episode extraction failed.");
}

const inFlightCharacters = new Set<CharacterId>();
const inFlightConsolidations = new Map<CharacterId, Promise<void>>();
let acceptingRecentConsolidation = true;
const policySuppressedBatchKeys = new Set<string>();
/**
 * v0.8.15.87 (item 4 of the review of v0.8.15.74): a batch a provider's policy refused is remembered (so it is
 * not tried again) only while its messages can still be planned: RECENT_EPISODIC_MEMORY_HOURS from the refusal at most
 * (all its messages are older than the window by then), and never more than POLICY_SUPPRESSED_MAX (the oldest go).
 * Before, the keys were only ever added.
 */
const policySuppressedAt = new Map<string, number>();
const POLICY_SUPPRESSED_MAX = 256;
export function forgetOldPolicySuppressions(nowMs = Date.now()): number {
    const cutoff = nowMs - RECENT_EPISODIC_MEMORY_HOURS * 60 * 60 * 1000;
    let forgotten = 0;
    for (const [key, at] of policySuppressedAt) {
        if (at >= cutoff && policySuppressedAt.size <= POLICY_SUPPRESSED_MAX) break;
        policySuppressedAt.delete(key); policySuppressedBatchKeys.delete(key); forgotten += 1;
    }
    return forgotten;
}
export function rememberPolicySuppression(key: string, nowMs = Date.now()): void {
    policySuppressedAt.delete(key);
    policySuppressedAt.set(key, nowMs);
    policySuppressedBatchKeys.add(key);
    forgetOldPolicySuppressions(nowMs);
}

/** The next batch of forming messages to summarize (outside the live conversation; none while episodic memory is off). */
async function nextRecentEpisodeBatch(characterId: CharacterId, currentChatId: ChatId): Promise<PlannedRecentEpisodeBatch | null> {
    const profile = resolveCognitionProfile(loadedCharacterConfig(characterId));
    if (!profile.episodicMemory) return null;
    forgetOldPolicySuppressions(); // v0.8.15.87
    const currentHistory = await recentMessages(currentChatId);
    const live = liveConversation(characterId, profile, currentHistory, profile.liveMessages);
    const liveIds = new Set(live.map((message) => message.id));
    const active = activeBatchesForCharacter(characterId);
    const covered = coveredMessageIds(active);
    const entries = await loadEligibleEntries(characterId, currentChatId, liveIds); // T132: of every memory, each by itself
    const pending = entries.filter((entry) => !covered.has(entry.id));
    return planRecentEpisodeBatch(characterId, currentChatId, pending, policySuppressedBatchKeys, Date.now(), episodeCallOf(characterId));
}

async function consolidateOneRecentEpisode(characterId: CharacterId, currentChatId: ChatId): Promise<void> {
    const plan = await nextRecentEpisodeBatch(characterId, currentChatId);
    if (!plan) return;

    let batch: RecentEpisodeBatch;
    try {
        batch = await summarizeBatch(characterId, plan);
    } catch (error) {
        keepFormingAfterFailure(characterId, plan, error);
        return;
    }
    if (!resolveCognitionProfile(loadedCharacterConfig(characterId)).episodicMemory) return;
    // v0.8.22.78 (R10): an episode store that cannot be read is the job's error, logged as one (it was taken for a summary that
    // failed, and the summary was given up with a warning)
    if (!recentEpisodeStore.put(batch)) return;
    console.log(
        `[RecentMemory] ${CHARACTERS[characterId]?.name ?? characterId}: consolidated ` +
        `${batch.sourceMessageIds.length} messages into ${batch.episodes.length} episode(s) from ${batch.chatTitle}`,
    );
}

/** A batch that could not be summarized stays forming memory; one every model refused by policy is not planned again while it can be (v0.8.15.87). */
function keepFormingAfterFailure(characterId: CharacterId, plan: PlannedRecentEpisodeBatch, error: unknown): void {
    if (isPolicyError(error)) { // v0.8.23.20 (T130): the one judgment of a refusal
        rememberPolicySuppression(plan.key); // v0.8.15.87: kept only while it can still be planned
        console.warn(
            `[RecentMemory] ${CHARACTERS[characterId]?.name ?? characterId}: provider policy blocked recent episode compression; ` +
            `keeping ${plan.messages.length} messages as forming memory after every model of the character route refused.`,
        );
        return;
    }
    console.warn(
        `[RecentMemory] ${CHARACTERS[characterId]?.name ?? characterId}: episode compression failed; ` +
        `raw forming memory is retained (${error instanceof Error ? error.message : String(error)}).`,
    );
}

/** v0.8.22.78 (T56): a chat of the night's Long-term Memory run and its messages (and decisions not to speak) of the run's window. */
export type NightChat = { chatId: ChatId; chatTitle: string; chatKind: "individual" | "group"; messages: readonly StoredMessage[] };

/**
 * v0.8.22.78 (T56): the night's Long-term Memory is consolidated from the episodes. The episodes that hold the messages of the
 * run's window (those ending after `fromIso`), after the messages no episode holds yet are made episodes (of any chat, however
 * old: episodes are formed after a reply, in its chat and recent window only). A part every model refused, or one message alone,
 * stays without an episode: the run takes those messages as they are (nothing is left out). v0.8.22.92 (T66, Q35-A): a chat's
 * waiting messages are taken as many at a time as fit (nextChatBatch: a refused part is tried again by its first half), no longer
 * 8 at a time within 90 minutes.
 */
export async function nightEpisodes(characterId: CharacterId, chats: readonly NightChat[], fromIso: string | null, shouldStop: () => boolean): Promise<RecentEpisodeBatch[]> {
    const from = fromIso ?? new Date(0).toISOString();
    const kept = recentEpisodeStore.keptSince(characterId, from).filter((batch) => batch.characterId === characterId);
    const covered = coveredMessageIds(kept);
    const call = episodeCallOf(characterId);
    const memories = recordMemories(characterId); // T132: a chat's messages of each memory are made episodes by themselves (R27: every memory's)
    for (const chat of chats) {
        const waiting = chat.messages.filter((message) => !covered.has(message.id))
            .map((message) => entryOf(message, chat.chatId, chat.chatTitle, chat.chatKind, memories.of));
        for (const ofMemory of byChatAndMemory(waiting).values()) {
            if (!await formNightEpisodesOf(characterId, episodeChatOf(ofMemory[0]!), ofMemory, call, kept, shouldStop)) return kept;
        }
    }
    return kept;
}

/** The night's episodes of one chat's waiting messages of one memory, put in `kept`; false: the run is to stop. */
async function formNightEpisodesOf(characterId: CharacterId, chat: EpisodeChat, messages: readonly RecentMemoryEntry[], call: EpisodeCall, kept: RecentEpisodeBatch[], shouldStop: () => boolean): Promise<boolean> {
    let waiting = [...messages];
    while (waiting.length) {
        if (shouldStop()) return false;
        const plan = nextChatBatch(characterId, chat, waiting, policySuppressedBatchKeys, call);
        if (!plan) break;
        const formed = await formNightEpisode(characterId, plan);
        if (formed) kept.push(formed);
        // a refused part is tried again by its half (nextChatBatch); a formed one, one message, or one failing otherwise is done with
        if (formed || !policySuppressedBatchKeys.has(plan.key)) { const done = new Set(plan.messages.map((message) => message.id)); waiting = waiting.filter((message) => !done.has(message.id)); }
    }
    return true;
}

/** One part of a chat made an episode for the night (kept for good); null when it is one message, refused, or failed. */
async function formNightEpisode(characterId: CharacterId, plan: PlannedRecentEpisodeBatch): Promise<RecentEpisodeBatch | null> {
    if (plan.messages.length < 2) return null;
    let batch: RecentEpisodeBatch;
    try {
        batch = await summarizeBatch(characterId, plan);
    } catch (error) {
        keepFormingAfterFailure(characterId, plan, error);
        return null;
    }
    recentEpisodeStore.keepFormed(batch); // R10: an episode store that cannot be read is the run's error (not a summary that failed)
    return batch;
}

/**
 * Start one best-effort Recent Episodic Memory consolidation job after a successful character reply.
 * The chat response is not delayed. Until consolidation succeeds, the same source messages remain
 * visible to the character as "forming" recent memory, so there is no gap behind the raw conversation buffer.
 */
export function scheduleRecentEpisodicMemoryConsolidation(characterId: CharacterId, currentChatId: ChatId): void {
    if (!acceptingRecentConsolidation || !resolveCognitionProfile(loadedCharacterConfig(characterId)).episodicMemory || inFlightCharacters.has(characterId)) return;
    inFlightCharacters.add(characterId);
    const job = consolidateOneRecentEpisode(characterId, currentChatId)
        .catch((error) => {
            console.error(`[RecentMemory] background consolidation failed: ${error instanceof Error ? error.message : String(error)}`); // v0.8.22.78 (R10): an error
        })
        .finally(() => {
            inFlightCharacters.delete(characterId);
            inFlightConsolidations.delete(characterId);
        });
    inFlightConsolidations.set(characterId, job);
}

export function beginRecentEpisodicMemoryShutdown(): void {
    acceptingRecentConsolidation = false;
}

export async function waitForRecentEpisodicMemoryIdle(): Promise<void> {
    await Promise.allSettled([...inFlightConsolidations.values()]);
}
