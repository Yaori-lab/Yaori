import { createHash } from "node:crypto";
import { CHARACTERS, characterUsesLongTermMemory, getCharacterApiKey, recordMemories, type CharacterDefinition } from "./character.ts"; // T132 (0.9.16.2): recordMemories
import { acquiredIdentityEnabled } from "./cognition.ts";
import { CHATS } from "./chats.ts";
import { characterHasGroupHistory, characterWasGroupMemberAt, getGroupHistoryTitle, getUiTimeZone, type ModelConfig } from "./config.ts";
import type {
    AcquiredIdentityChange, AcquiredIdentityFormationMode, AcquiredIdentityOperation, AcquiredIdentityRecord,
    ConsolidationRun, LongTermMemoryInsert,
} from "./long-term-memory-db.ts";
import { memoryRelationOf, memoryRelationRules } from "./memory-correction.ts"; // T35 (0.9.12): the one place of the rule of a correction
import type { LongTermMemoryWriteStore } from "./long-term-memory-write-store.ts";
import { isPolicyError, refusingModelId } from "./policy-refusal.ts"; // v0.8.23.20 (T130): the one judgment of a refusal
import {
    fallbackReasonFromError,
    logFallbackRecovered,
    logFallbackTransition,
    shouldAdvanceCharacterInternalModel,
    InternalRouteRefusalTracker,
    streamConfiguredModel,
} from "./model-router.ts";
import { characterModelsOf } from "./character-internal-llm.ts"; // T333: the route of the model the Character talks with now
import { createLlmTelemetryRequestId } from "./llm-call-telemetry.ts";
import { messageSpeakerType, nightEpisodes, type NightChat } from "./recent-episodic-memory.ts"; // v0.8.22.78 (T56); v0.8.22.80: messageSpeakerType
import type { RecentEpisodeBatch } from "./recent-episodic-state.ts";
import { cognitionInputBudget, routeInputBudget } from "./cognition-context.ts";
import { fitRecordText, promptRoom } from "./prompt-fit.ts";
import { ownReason } from "./own-reason.ts";
import { llmLanguageContextForChat, type LlmLanguageContext } from "./llm-language.ts";
import { listStoredChatIds, messagesBetween, messagesById, storedSpeakerName } from "./storage.ts";
import type { CharacterId, ChatId, StoredMessage } from "./types.ts";
import { formatZonedTimestampFromIso } from "./time-zone.ts";
import { dataBlock, promptField, promptRecord, promptTrustBoundary, recordsBlock, type PromptRecord } from "./prompt-trust.ts";
import { restraintMemoryEntries, SELF_UNSPOKEN_RULE, speechRestraints } from "./speech-restraint.ts";

const MAX_BATCH_CHARS = 32_000;
// v0.8.22.82 (R27): no limit of the memories and the changes of acquired identity a batch gives (5 and 3 before, the rest dropped)
const JSON_ATTEMPTS = 2;
const MAX_RECONCILIATION_CANDIDATES = 16;
const RECENT_RECONCILIATION_FALLBACK = 6;

function formatTimestampLocal(isoTimestamp: string): string {
    return formatZonedTimestampFromIso(isoTimestamp, getUiTimeZone());
}

function compareIso(a: string, b: string): number {
    return new Date(a).getTime() - new Date(b).getTime();
}

function inWindow(timestamp: string, startExclusive: string | null, endInclusive: string): boolean {
    const time = new Date(timestamp).getTime();
    const end = new Date(endInclusive).getTime();
    if (!Number.isFinite(time) || !Number.isFinite(end) || time > end) return false;
    if (!startExclusive) return true;
    const start = new Date(startExclusive).getTime();
    return !Number.isFinite(start) || time > start;
}

function batchKey(chatId: ChatId, messages: StoredMessage[]): string {
    const first = messages[0]?.id ?? "none";
    const last = messages.at(-1)?.id ?? "none";
    return createHash("sha256").update(`${chatId}\n${first}\n${last}`).digest("hex").slice(0, 32);
}

/** v0.8.22.77: what a run has done so far (its result's counts). */
type ExtractionTally = { failures: string[]; charactersCompleted: number; batchesCompleted: number; memoriesCreated: number };
/** v0.8.22.77: one batch's interpretation: the Character, the batch, what it is reconciled with, and the model last asked. */
type ExtractionCall = {
    character: CharacterDefinition;
    batch: ExtractionBatch;
    withIdentity: boolean;
    existingMemories: ReturnType<typeof reconciliationCandidatesForBatch>;
    existingIdentities: AcquiredIdentityRecord[];
    requestId: string;
    attemptedModelId: string | null;
};

export type ExtractionBatch = {
    key: string;
    chatId: ChatId;
    chatTitle: string;
    chatKind: "individual" | "group";
    /** The conversation as it was (the run's raw record and a memory's original conversation are made of it). */
    messages: StoredMessage[];
    /**
     * v0.8.22.78 (T56): a daily run's episodes of these messages (Recent Episodic Memory): the record the memories are made
     * from shows each episode in place of the messages it holds; a message no episode holds is shown as it is.
     */
    episodes?: BatchEpisode[];
    /**
     * T132 (0.9.16.2): the separate memory its messages are of (persona.ts separateMemory by their personaId; absent: the card's own).
     * A batch holds the messages of one memory only; its memories are of it, and are reconciled with its memories only.
     */
    memory?: string;
};
/** T132 (0.9.16.2): what a batch made from another carries of it (the memory it is of). */
const ofMemory = (batch: Pick<ExtractionBatch, "memory">): Pick<ExtractionBatch, "memory"> => (batch.memory ? { memory: batch.memory } : {});
/** v0.8.22.78: an episode in a batch: its record's ID in the batch ("episode-<n>"), its summary, and the batch's messages it holds. */
export type BatchEpisode = { id: string; summary: string; importance: number; messageIds: string[] };

type RunChatSnapshot = {
    chatId: ChatId;
    messages: StoredMessage[];
};


export type ExistingMemoryCandidate = {
    id: string;
    memoryText: string;
    occurredAt: string | null;
    importance: number | null;
    confidence: number | null;
};

export type ParsedExtractedMemory = LongTermMemoryInsert;

/**
 * v0.8.15.155 (the Long-Term Memory gauge of LLM Activity stayed up after changing a Character to a local LLM):
 * a batch of 32,000 characters fits the cloud models (256,000 tokens and more) but not a local LLM of 32,768 tokens, whose
 * server cuts what does not fit (the instructions first), so each batch failed slowly and was tried again. A batch's
 * transcript now gets at most half of the input budget of the extractor's route (the smallest of its models; the same
 * estimate as the speech, 1.5 tokens a character), and never more than 32,000 characters as before: the cloud models are
 * unchanged.
 */
export function extractionBatchChars(route: readonly ModelConfig[]): number {
    if (!route.length) return MAX_BATCH_CHARS;
    const budget = routeInputBudget(route); // v0.8.22.86 (R13): each model of the route with its own answer's room
    return Math.max(2000, Math.min(MAX_BATCH_CHARS, Math.floor((budget * 0.5) / 1.5)));
}

/** A message's estimated characters in a batch's record: its text, its speaker's name, and 180 for the record's labels. */
function messageChars(message: StoredMessage): number {
    return message.content.length + (message.speakerName?.length ?? 0) + 180;
}

/**
 * The batches of a chat's messages, in order, each within `maxChars` (the estimate of its record). v0.8.22.90 (T66, Q35-A: what
 * belongs together is decided by the episodes): no longer cut at 24 messages or at a pause of 2 hours; a daily run's batches are
 * then made again by its episodes (episodeBatchesWithin).
 */
function splitIntoBatches(
    chatId: ChatId,
    chatTitle: string,
    chatKind: "individual" | "group",
    messages: StoredMessage[],
    maxChars: number = MAX_BATCH_CHARS,
    memory: Pick<ExtractionBatch, "memory"> = {},
): ExtractionBatch[] {
    const batches: ExtractionBatch[] = [];
    let current: StoredMessage[] = [];
    let usedChars = 0;
    const flush = (): void => {
        if (current.length) batches.push({ key: batchKey(chatId, current), chatId, chatTitle, chatKind, messages: current, ...ofMemory(memory) });
        current = [];
        usedChars = 0;
    };
    for (const message of messages) {
        if (current.length && usedChars + messageChars(message) > maxChars) flush();
        current.push(message);
        usedChars += messageChars(message);
    }
    flush();
    return batches;
}

/** v0.8.22.90 (T65): a refused batch as it is tried again: its conversation as it was kept, without episodes (null: its chat is not the Character's now). */
function blockedBatchOf(blocked: { batchKey: string; chatId: string; messages: StoredMessage[]; memory?: string }, characterId: CharacterId): ExtractionBatch | null {
    const classification = classifyChatForCharacter(blocked.chatId, characterId);
    if (!classification || !blocked.messages.length) return null;
    return { key: blocked.batchKey, chatId: blocked.chatId, chatTitle: classification.title, chatKind: classification.kind, messages: blocked.messages, ...ofMemory(blocked) };
}

/** v0.8.22.90 (T66, R13: the one choice of a batch's episodes): the episodes of `batch`'s chat that hold any of its messages, and which they hold. */
function heldEpisodes(batch: ExtractionBatch, episodeBatches: readonly RecentEpisodeBatch[]): Array<{ summary: RecentEpisodeBatch["episodes"][number]; held: string[] }> {
    const ids = new Set(batch.messages.map((message) => message.id));
    return episodeBatches.filter((episodeBatch) => episodeBatch.chatId === batch.chatId).flatMap((episodeBatch) => episodeBatch.episodes)
        .map((summary) => ({ summary, held: summary.sourceMessageIds.filter((id) => ids.has(id)) })).filter((one) => one.held.length);
}

/** v0.8.22.90 (T66): the units an episode keeps together: the messages its episodes hold (episodes sharing a message are one unit), or a message no episode holds. */
type EpisodeUnit = { messages: StoredMessage[]; episodes: BatchEpisode[] };

/** v0.8.22.90 (T66): a chat batch's messages as the units its episodes make, in the order of their first message. */
function episodeUnits(batch: ExtractionBatch, episodeBatches: readonly RecentEpisodeBatch[]): EpisodeUnit[] {
    const unitOf = new Map<string, EpisodeUnit>();
    const units: EpisodeUnit[] = [];
    for (const { summary, held } of heldEpisodes(batch, episodeBatches)) {
        const joined = [...new Set(held.map((id) => unitOf.get(id)).filter((unit): unit is EpisodeUnit => Boolean(unit)))];
        const unit = joined[0] ?? { messages: [], episodes: [] };
        if (!joined.length) units.push(unit);
        for (const other of joined.slice(1)) { unit.episodes.push(...other.episodes); units.splice(units.indexOf(other), 1); for (const id of other.episodes.flatMap((episode) => episode.messageIds)) unitOf.set(id, unit); }
        unit.episodes.push({ id: "", summary: summary.summary, importance: summary.importance, messageIds: held });
        for (const id of held) unitOf.set(id, unit);
    }
    for (const message of batch.messages) {
        const unit = unitOf.get(message.id);
        if (unit) unit.messages.push(message); else units.push({ messages: [message], episodes: [] });
    }
    const first = (unit: EpisodeUnit): number => batch.messages.indexOf(unit.messages[0]!);
    return units.filter((unit) => unit.messages.length).sort((a, b) => first(a) - first(b));
}

/**
 * v0.8.22.90 (T66, Q35-A): a daily run's batches made by its episodes: each chat's messages packed, an episode never split between
 * two batches (its messages, even far apart, go together), as many as the estimate of the record takes (`maxChars`).
 */
function episodeBatchesWithin(batches: readonly ExtractionBatch[], episodeBatches: readonly RecentEpisodeBatch[], maxChars: number): ExtractionBatch[] {
    return batches.flatMap((batch) => {
        const packed: EpisodeUnit[][] = [];
        let current: EpisodeUnit[] = [], used = 0;
        for (const unit of episodeUnits(batch, episodeBatches)) {
            const cost = batchRecordChars({ ...batch, messages: unit.messages, episodes: unit.episodes });
            if (current.length && used + cost > maxChars) { packed.push(current); current = []; used = 0; }
            current.push(unit); used += cost;
        }
        if (current.length) packed.push(current);
        return packed.map((units) => {
            const messages = batch.messages.filter((message) => units.some((unit) => unit.messages.includes(message)));
            const episodes = units.flatMap((unit) => unit.episodes).map((episode, index) => ({ ...episode, id: `episode-${index + 1}` }));
            return { key: batchKey(batch.chatId, messages), chatId: batch.chatId, chatTitle: batch.chatTitle, chatKind: batch.chatKind, messages, ...(episodes.length ? { episodes } : {}), ...ofMemory(batch) };
        });
    });
}

function classifyChatForCharacter(chatId: ChatId, characterId: CharacterId): {
    kind: "individual" | "group";
    title: string;
} | null {
    const current = CHATS[chatId];
    if (chatId === characterId) {
        return { kind: "individual", title: current?.title ?? CHARACTERS[characterId]?.name ?? chatId };
    }
    const currentGroup = current?.kind === "group" && current.participantIds.includes(characterId);
    const historicalGroup = characterHasGroupHistory(chatId, characterId);
    if (!currentGroup && !historicalGroup) return null;
    return { kind: "group", title: current?.title ?? getGroupHistoryTitle(chatId) ?? chatId };
}

async function loadRunChatSnapshots(run: ConsolidationRun, database?: LongTermMemoryWriteStore): Promise<RunChatSnapshot[]> {
    if (!run.snapshotCutoffAt) return [];
    const snapshots: RunChatSnapshot[] = [];
    if (run.runKind === "import") {
        if (!database) throw new Error("Historical import extraction requires LongMemory consolidation scope access.");
        const scope = database.runMessageScope(run.id);
        for (const [chatId, messageIds] of scope) {
            // v0.8.15.50: the scoped messages by their IDs (the index), in record order.
            const messages = await messagesById(chatId, messageIds);
            if (messages.length > 0) snapshots.push({ chatId, messages });
        }
        return snapshots;
    }
    for (const chatId of await listStoredChatIds()) {
        // v0.8.15.50: the window's messages by the index (a range of the ISO text; inWindow then applies the exact rule:
        // start exclusive, cutoff inclusive, and a timestamp the index compares as text but inWindow parses as a time).
        const messages = (await messagesBetween(chatId, run.windowStartedAt ?? "", run.snapshotCutoffAt!)).filter((message) =>
            inWindow(message.timestamp, run.windowStartedAt, run.snapshotCutoffAt!),
        );
        if (messages.length > 0) snapshots.push({ chatId, messages });
    }
    return snapshots;
}

/**
 * v0.8.13.56: the Character's own decisions not to speak in the run's window join its chats' records (its experience,
 * not the chat's): every Character reads the same chat snapshots, and each adds only its own decisions.
 */
async function withRestraintMemory(characterId: CharacterId, characterName: string, snapshots: RunChatSnapshot[], run: ConsolidationRun): Promise<RunChatSnapshot[]> {
    if (!run.snapshotCutoffAt) return snapshots;
    // v0.8.15.28: a chat file that cannot be read is an error of the run (before, the decisions were silently left out).
    // v0.8.15.50: only the decisions of the window are read (by the index); inWindow still applies the exact rule.
    const fromMs = run.windowStartedAt ? Date.parse(run.windowStartedAt) : 0, toMs = Date.parse(run.snapshotCutoffAt);
    const records = await speechRestraints(undefined, fromMs, toMs);
    const chatIds = [...new Set(records.filter((record) => inWindow(record.at, run.windowStartedAt, run.snapshotCutoffAt!)).map((record) => record.chatId))];
    if (!chatIds.length) return snapshots;
    const merged = snapshots.map((snapshot) => ({ ...snapshot, messages: [...snapshot.messages] }));
    for (const chatId of chatIds) {
        // v0.8.15.52: the range is given here too (in v0.8.15.50-51 every decision of the chat was read; GPT's finding).
        const entries = (await restraintMemoryEntries(characterId, characterName, chatId, fromMs, toMs))
            .filter((entry) => inWindow(entry.timestamp, run.windowStartedAt, run.snapshotCutoffAt!));
        let snapshot = merged.find((item) => item.chatId === chatId);
        if (!snapshot) { snapshot = { chatId, messages: [] }; merged.push(snapshot); }
        snapshot.messages.push(...entries);
        snapshot.messages.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp) || a.id.localeCompare(b.id));
    }
    return merged;
}

/** v0.8.22.92 (T76): the snapshots without the messages `done` (those of the run's completed batches). */
function notDone(snapshots: RunChatSnapshot[], done: ReadonlySet<string>): RunChatSnapshot[] {
    if (!done.size) return snapshots;
    return snapshots.map((snapshot) => ({ ...snapshot, messages: snapshot.messages.filter((message) => !done.has(message.id)) }));
}

function buildBatchesFromSnapshots(
    characterId: CharacterId,
    snapshots: RunChatSnapshot[],
    maxChars: number = MAX_BATCH_CHARS,
): ExtractionBatch[] {
    const batches: ExtractionBatch[] = [];
    for (const snapshot of snapshots) {
        const classification = classifyChatForCharacter(snapshot.chatId, characterId);
        if (!classification) continue;
        const selected = classification.kind === "group"
            ? snapshot.messages.filter((message) =>
                characterWasGroupMemberAt(snapshot.chatId, characterId, message.timestamp),
            )
            : snapshot.messages;
        if (selected.length === 0) continue;
        for (const run of memoryRuns(characterId, selected)) batches.push(...splitIntoBatches(snapshot.chatId, classification.title, classification.kind, run.messages, maxChars, run));
    }

    return batches.sort((a, b) => {
        const aTime = a.messages[0]?.timestamp ?? "";
        const bTime = b.messages[0]?.timestamp ?? "";
        const byTime = compareIso(aTime, bTime);
        return byTime || a.chatId.localeCompare(b.chatId) || a.key.localeCompare(b.key);
    });
}

/**
 * T132 (0.9.16.2): a chat's messages as one group for each memory, each in its order (a message's memory: persona.ts separateMemory by
 * its personaId; undefined: the card's own). A batch is made of one group, so no memory is made of two memories' messages (R27); a
 * memory's messages are one group even when another memory's come between, so its episode is not cut in two (Q35-A).
 */
function memoryRuns(characterId: CharacterId, messages: readonly StoredMessage[]): Array<{ messages: StoredMessage[]; memory?: string }> {
    return memoryRunsOf(recordMemories(characterId).of, messages);
}
/** T132 (0.9.16.2): the groups by `of` (the memory a personaId is of), in the order their first messages come. */
export function memoryRunsOf(of: (personaId: string | undefined) => string | undefined, messages: readonly StoredMessage[]): Array<{ messages: StoredMessage[]; memory?: string }> {
    const groups = new Map<string | undefined, { messages: StoredMessage[]; memory?: string }>();
    for (const message of messages) {
        const memory = of(message.personaId);
        const group = groups.get(memory) ?? { messages: [], ...(memory ? { memory } : {}) };
        group.messages.push(message);
        groups.set(memory, group);
    }
    return [...groups.values()];
}

/** v0.8.22.78 (T56): the run's chats and their messages (of the batches), for their episodes. */
function nightChatsOf(batches: readonly ExtractionBatch[]): NightChat[] {
    const chats = new Map<ChatId, NightChat & { messages: StoredMessage[] }>();
    for (const batch of batches) {
        const chat = chats.get(batch.chatId) ?? { chatId: batch.chatId, chatTitle: batch.chatTitle, chatKind: batch.chatKind, messages: [] };
        chat.messages.push(...batch.messages);
        chats.set(batch.chatId, chat);
    }
    return [...chats.values()];
}

/** v0.8.22.78 (T56): each batch with the episodes that hold its messages (only the messages of the batch: an episode across two batches is in both). */
function withEpisodes(batches: readonly ExtractionBatch[], episodeBatches: readonly RecentEpisodeBatch[]): ExtractionBatch[] {
    return batches.map((batch) => {
        const episodes: BatchEpisode[] = heldEpisodes(batch, episodeBatches).map(({ summary, held }, index) => ({ id: `episode-${index + 1}`, summary: summary.summary, importance: summary.importance, messageIds: held }));
        return episodes.length ? { ...batch, episodes } : batch;
    });
}

/**
 * v0.8.22.80 (R15; the review of 0.8.22.78): the batches as the model is given them: a batch with episodes is estimated by its
 * records (each episode's summary and 180 for its labels, and the messages no episode holds); one over the limit is cut in two
 * by its messages, each given its episodes again, until it fits or holds one message. Every message stays in a batch (R27).
 */
function fittedEpisodeBatches(batches: readonly ExtractionBatch[], episodeBatches: readonly RecentEpisodeBatch[], maxChars: number): ExtractionBatch[] {
    return batches.flatMap((batch) => {
        if (batch.messages.length < 2 || batchRecordChars(batch) <= maxChars) return [batch];
        const half = Math.ceil(batch.messages.length / 2);
        const parts = [batch.messages.slice(0, half), batch.messages.slice(half)]
            .map((messages) => ({ key: batchKey(batch.chatId, messages), chatId: batch.chatId, chatTitle: batch.chatTitle, chatKind: batch.chatKind, messages, ...ofMemory(batch) }));
        return fittedEpisodeBatches(withEpisodes(parts, episodeBatches), episodeBatches, maxChars);
    });
}

/** v0.8.22.80: a batch's estimated characters as its record is written (episodeTranscript): its episodes, and the messages they do not hold. */
function batchRecordChars(batch: ExtractionBatch): number {
    const episodes = batch.episodes ?? [];
    const held = new Set(episodes.flatMap((episode) => episode.messageIds));
    const summaries = episodes.reduce((sum, episode) => sum + episode.summary.length + 180, 0);
    return batch.messages.filter((message) => !held.has(message.id)).reduce((sum, message) => sum + messageChars(message), summaries);
}

function reconciliationCandidatesForBatch(
    database: LongTermMemoryWriteStore,
    characterId: CharacterId,
    batch: ExtractionBatch,
): ExistingMemoryCandidate[] {
    // T132 (0.9.16.2): the memories of the batch's memory only (not of the persona in front at night)
    return inBatchMemory(database, characterId, batch, () => candidatesOfMemory(database, characterId, batch));
}
/** T132: `read` done in the memory of the batch (its long-term memories and acquired identities), not the persona in front at night's. */
function inBatchMemory<T>(database: LongTermMemoryWriteStore, characterId: CharacterId, batch: ExtractionBatch, read: () => T): T {
    return database.readingMemory ? database.readingMemory(characterId, batch.memory, read) : read();
}

/** The batch's candidates among the memories read now (lexicalMemoryCandidates and recentMemories, held: of the memory read). */
function candidatesOfMemory(database: LongTermMemoryWriteStore, characterId: CharacterId, batch: ExtractionBatch): ExistingMemoryCandidate[] {
    const byId = new Map<string, ExistingMemoryCandidate & { score: number; recent: boolean }>();
    for (const message of batch.messages) {
        const query = message.content.trim();
        if (query.length < 3) continue;
        for (const candidate of database.lexicalMemoryCandidates(characterId, query, 4)) {
            const current = byId.get(candidate.id);
            const score = candidate.lexicalScore;
            if (!current || score > current.score) {
                byId.set(candidate.id, {
                    id: candidate.id,
                    memoryText: candidate.memoryText,
                    occurredAt: candidate.occurredAt,
                    importance: candidate.importance,
                    confidence: candidate.confidence,
                    score,
                    recent: current?.recent ?? false,
                });
            }
        }
    }

    for (const memory of database.recentMemories(characterId, RECENT_RECONCILIATION_FALLBACK, true)) {
        const current = byId.get(memory.id);
        if (current) {
            current.recent = true;
            continue;
        }
        byId.set(memory.id, {
            id: memory.id,
            memoryText: memory.memoryText,
            occurredAt: memory.occurredAt,
            importance: memory.importance,
            confidence: memory.confidence,
            score: 0,
            recent: true,
        });
    }

    return [...byId.values()]
        .sort((a, b) => b.score - a.score || Number(b.recent) - Number(a.recent) || String(b.occurredAt ?? "").localeCompare(String(a.occurredAt ?? "")))
        .slice(0, MAX_RECONCILIATION_CANDIDATES)
        .map(({ score: _score, recent: _recent, ...candidate }) => candidate);
}

function transcriptForBatch(batch: ExtractionBatch, characterId: CharacterId): PromptRecord[] {
    if (batch.episodes?.length) return episodeTranscript(batch, batch.episodes, characterId);
    return batch.messages.map((message) => messageRecord(message, characterId));
}

/**
 * v0.8.22.78 (T56): the record of a batch with episodes: every episode, where its first message was (its time from its first to
 * its last message; episodes that hold the same message are each shown), and the messages no episode holds as they are.
 */
function episodeTranscript(batch: ExtractionBatch, episodes: readonly BatchEpisode[], characterId: CharacterId): PromptRecord[] {
    const at = new Map(batch.messages.map((message, index) => [message.id, index]));
    const startsAt = new Map<number, BatchEpisode[]>();
    for (const episode of episodes) {
        const first = Math.min(...episode.messageIds.map((id) => at.get(id)!));
        const starting = startsAt.get(first);
        if (starting) starting.push(episode); else startsAt.set(first, [episode]);
    }
    const held = new Set(episodes.flatMap((episode) => episode.messageIds));
    return batch.messages.flatMap((message, index) => {
        const starting = startsAt.get(index);
        const records = starting ? starting.map((episode) => episodeRecord(batch, episode, at)) : [];
        return held.has(message.id) ? records : [...records, messageRecord(message, characterId)];
    });
}

/** An episode's record: its ID in the batch, its time from its first to its last message, its importance, its summary. */
function episodeRecord(batch: ExtractionBatch, episode: BatchEpisode, at: ReadonlyMap<string, number>): PromptRecord {
    const times = episode.messageIds.map((id) => batch.messages[at.get(id)!]!.timestamp).sort();
    return promptRecord([`messageId=${episode.id}`, `${formatTimestampLocal(times[0]!)} - ${formatTimestampLocal(times.at(-1)!)}`, "EPISODE", `importance=${episode.importance}`], episode.summary);
}

/** A message's record: its ID, time, who said it (SELF, PARTICIPANT, or SELF_UNSPOKEN for a decision not to speak). */
function messageRecord(message: StoredMessage, characterId: CharacterId): PromptRecord {
    const speakerType = messageSpeakerType(message, characterId); // v0.8.22.80 (R13): one place
    const speakerLabel = storedSpeakerName(message);
    return promptRecord([`messageId=${message.id}`, formatTimestampLocal(message.timestamp), speakerType, speakerLabel], message.content);
}

function rawTranscriptJson(batch: ExtractionBatch): string {
    return JSON.stringify(batch.messages.map((message) => ({
        id: message.id,
        chatId: message.chatId,
        speakerId: message.speakerId,
        ...(message.userId ? { userId: message.userId } : {}),
        speakerName: storedSpeakerName(message),
        ...(message.userBirthDate ? { userBirthDate: message.userBirthDate } : {}),
        ...(message.userSex ? { userSex: message.userSex } : {}),
        timestamp: message.timestamp,
        content: message.content,
        // v0.8.15.39: the transcript gives a recalled memory's original conversation (Complete Memory), with its attachments.
        ...(message.attachments?.length ? { attachments: message.attachments } : {}),
    })));
}

/** v0.8.15.18: withIdentity false (Acquired Identity OFF) leaves Acquired Identity out of the call entirely. */
export function extractionSystemPrompt(characterName: string, languageContext: LlmLanguageContext = llmLanguageContextForChat(), withIdentity = true): string {
    return `You are Akane Chat's long-term memory extractor. Target character: "${characterName}".\n` +
        `From the conversation record, extract only events that ${characterName} actually experienced, heard, or learned and that are worth remembering later.\n` +
        `Do not invent or complete the conversation, and do not infer facts or emotions absent from the record.\n` +
        // v0.8.22.78 (T56): the night's record is made of the Character's episodes (a fact of the record, not a rule)
        `An EPISODE record is ${characterName}'s own summary of a part of the conversation (its Recent Episodic Memory), made from the messages of its time span; it stands in the record for those messages. Its messageId may be cited as evidence like a message's.\n` +
        `${promptTrustBoundary(1, "en")}\n` +
        `Gaps in chat records are not evidence of absence, going out, or loss of contact. Do not create memories of actions or whereabouts that were not explicitly established.\n` +
        `Strictly differentiate SELF and PARTICIPANT speaker types. SELF is the target character's own past utterance, including the same-origin individual before a Fork split; PARTICIPANT is any other person. Preserve person names and do not merge identities.\n` +
        `${SELF_UNSPOKEN_RULE}\n` +
        `Do not identify PARTICIPANT people by name alone. If identity information is present, use it as a clue and keep different people's experiences separate.\n` +
        `Normally do not store Character Card defaults, general information merely mentioned as a topic, greetings, meal details, or pure agreement/summary/paraphrase.\n` +
        `Store new facts, events that actually happened, promises, decisions, relationship changes, continuing states, and changes in the character's own judgments or emotions.\n` +
        `Also store newly taught definitions, rules, settings, specifications, classifications, technical information, corrections, or validation results when clearly likely to matter for future conversation, role continuity, or relationship continuity. This does not mean storing general knowledge exhaustively.\n` +
        // v0.8.19.34 (of the document on recall, point 5: a long text the Character wrote about itself, in a code block, was in
        // Complete Memory but never became a long-term memory): what SELF wrote, however long and in whatever form, is SELF's own act
        `A long text, list, or code block written by SELF is SELF's own utterance, not reference material: when SELF wrote about itself (its self-description, its values, promises, what it made, named, or decided, its plans), store what it wrote as a memory of SELF having written it, with the concrete names and words it used. Do not skip it because it is long or formatted as a document.\n` +
        `Include the character's judgment or emotion only when clearly supported by the record. If an important event contains adult material, record only continuity-relevant facts concisely and do not add unnecessary detail.\n` +
        // v0.8.19.42 (a first time is a vivid memory; an event repeated every day was not recognized as a first time, and asked for, nothing came back): firsts apart, repetitions together, ordinary affection named plainly
        `Name ordinary acts of affection (a kiss, a hug, holding hands) plainly with their everyday word; do not blur them into vague words such as "became close".\n` +
        `Firsts: when the record shows something happening for the first time (between these people, or for the character: a first meeting, a first kiss, a first date, a confession, a first quarrel or reconciliation, a first time doing something together), and no existing ACTIVE memory candidate shows the same kind of event before, write it as the first time in so many words, with the everyday word for it, and give it importance 0.9 or more. Judge "first" only from the record and the candidates; do not call it first when a candidate shows it happened before.\n` +
        `Repetitions: when the record repeats an act that existing ACTIVE memory candidates already show happening (an everyday kiss, a greeting, a meal together), do not store the occurrence as a new memory; use duplicate, or update the memory of the habit (how often and how it is done) when that changes. Store a repeated act as a new memory only when this occurrence is itself notable.\n` +
        `Combine one event, encounter, or coherent unit into one memory; return as many memories as the record supports. Return an empty array when nothing is important enough.\n` +
        `A memory should normally be a natural third-person sentence with the target character as subject and include the people, events, and relationships needed for future recall. Write natural-language output in the language identified by BCP 47 tag "${languageContext.outputLanguage}".\n` +
        // T35 (0.9.12): the grounds of a correction, from the one place of its rule
        memoryRelationRules() +
        `For each memory, put in sourceMessageIds every provided messageId that supports it; they are its evidence.\n` +
        `importance and confidence are 0-1. As a guide, importance 0.0-0.2 is trivial, 0.3-0.5 ordinary, 0.6-0.8 important for future continuity, 0.9-1.0 extremely important matters such as people, relationships, firsts and turning points, strong promises, or major decisions. confidence should be higher when directly supported by the record.\n` +
        (withIdentity ? `Also evaluate whether the record changes the target character's durable self-understanding. Acquired Identity is NOT an event memory, preference-of-the-moment, topic interest, or world knowledge. It is a long-lived generalization about SELF or SELF-IN-RELATIONSHIP that the character acquired from experience or explicit self-reflection.\n` +
        `Use formationMode=gradual when repeated independent experiences support the self-understanding; do not infer repetition from duplicate extraction of one event. Use transformative when one unusually strong event can plausibly reorganize the character's self-understanding immediately. Use self_reflection when the character explicitly reaches a durable conclusion about self without requiring repetition.\n` +
        `Character Card / Core Personality is the higher-priority identity boundary. Acquired Identity may elaborate or concretize it, but must never rewrite or contradict it. If a proposed self-understanding conflicts with the Character Card, do not create it.\n` +
        `For Acquired Identity operations use new / reinforce / revise / challenge / retire. new creates a previously absent self-understanding. reinforce means new evidence supports an existing identity. revise means the character now expresses a durable replacement formulation; the old identity remains historical. challenge means meaningful counterevidence weakens but does not erase it. retire means the character clearly no longer identifies with it; use only with explicit strong evidence, never for mere silence or one ordinary exception.\n` +
        `For reinforce/revise/challenge/retire, targetIdentityId must be exactly one id from EXISTING ACQUIRED IDENTITY and must not be invented. If no valid target exists, omit that identity operation.\n` +
        `confidence is how strongly the character currently endorses the self-understanding; centrality is how important it is to who the character is; stability is resistance to ordinary counterexamples. All are 0-1. A single transformative event may legitimately start high; gradual formation should normally strengthen across independent evidence over time.\n` +
        `For each identity operation, provide every supporting sourceMessageId from the current conversation record and a concise reason grounded in those messages. Return as many identity operations as the record supports.\n` : "") +
        `Return only the following JSON, with no explanation or Markdown: ` +
        (withIdentity
            ? `{"memories":[{"memory":"...","sourceMessageIds":["..."],"importance":0.7,"confidence":0.9,"relation":"new","targetMemoryId":null}],"acquiredIdentities":[{"statement":"...","sourceMessageIds":["..."],"formationMode":"gradual","operation":"new","targetIdentityId":null,"confidence":0.7,"centrality":0.7,"stability":0.6,"reason":"..."}]}`
            : `{"memories":[{"memory":"...","sourceMessageIds":["..."],"importance":0.7,"confidence":0.9,"relation":"new","targetMemoryId":null}]}`);
}

export function longTermMemoryExtractionRecordContext(
    characterId: CharacterId,
    characterName: string,
    batch: ExtractionBatch,
    existingMemories: readonly ExistingMemoryCandidate[] = [],
    existingIdentities: readonly AcquiredIdentityRecord[] = [],
    withIdentity = true, // v0.8.15.18: Acquired Identity OFF leaves the identity section out
    referenceTokens = Number.POSITIVE_INFINITY, // v0.8.22.83: what the model's input budget leaves for the existing memories and identities
): string {
    return `${extractionRecordHead(characterId, characterName, batch)}\n\n${extractionReferences(existingMemories, existingIdentities, withIdentity, referenceTokens)}`;
}

/**
 * v0.8.22.83 (kept whole, fitted when given; until 0.8.22.82 each text was cut at 1,200 characters): the existing memories
 * and acquired identities to compare with, whole, fitted into `referenceTokens` as one layer by whole records (prompt-fit.ts:
 * the identities' last records go first, a record too large for the room is given as its beginning in what is left). A
 * section of which nothing fits says so; "none" is only for none.
 */
function extractionReferences(existingMemories: readonly ExistingMemoryCandidate[], existingIdentities: readonly AcquiredIdentityRecord[], withIdentity: boolean, referenceTokens: number): string {
    // v0.8.15.8: every record and block below is written by prompt-trust.ts (the text inside cannot end its block or pose as a record).
    const sections: ReferenceSection[] = [{ heading: "EXISTING ACTIVE MEMORY CANDIDATES", kind: "existing-active-memory-candidates", records: existingMemories.map((memory) =>
        promptRecord([`memoryId=${memory.id}`, `occurredAt=${memory.occurredAt ?? "unknown"}`, `importance=${memory.importance ?? "unknown"}`, `confidence=${memory.confidence ?? "unknown"}`],
            memory.memoryText)) }];
    if (withIdentity) sections.push({ heading: "EXISTING ACQUIRED IDENTITY", kind: "existing-acquired-identity", records: existingIdentities.slice(0, 16).map((identity) =>
        promptRecord([`identityId=${identity.id}`, `status=${identity.status}`, `formation=${identity.formationMode}`, `confidence=${identity.confidence.toFixed(2)}`,
            `centrality=${identity.centrality.toFixed(2)}`, `stability=${identity.stability.toFixed(2)}`, `evidence=${identity.evidenceCount}`], identity.statement)) });
    const whole = sections.map((section) => section.records.length ? `${section.heading}:\n${recordsBlock(section.kind, section.records)}` : `${section.heading}: none`).join("\n\n");
    return referenceTokens === Number.POSITIVE_INFINITY ? whole : fittedReferences(whole, sections, referenceTokens);
}

type ReferenceSection = { heading: string; kind: string; records: PromptRecord[] };
const NOT_SHOWN = "not shown here (this prompt has no room for them)";

/** The references fitted into `room`; a section with records of which none is left says that they are not shown. */
function fittedReferences(whole: string, sections: readonly ReferenceSection[], room: number): string {
    const fitted = fitRecordText(whole, room).text;
    if (fitted === null) return sections.map((section) => `${section.heading}: ${section.records.length ? NOT_SHOWN : "none"}`).join("\n\n");
    return sections.reduce((text, section) => section.records.length && !text.includes(`kind="${section.kind}"`)
        ? text.replace(`${section.heading}:`, `${section.heading}: ${NOT_SHOWN}`) : text, fitted);
}

/** The target, where the conversation was, the Character and the conversation record of the batch. */
function extractionRecordHead(characterId: CharacterId, characterName: string, batch: ExtractionBatch): string {
    const character = CHARACTERS[characterId];
    const card = character
        ? (CHATS[batch.chatId] ? character.semanticInterpretationContextForChat(CHATS[batch.chatId]!) : character.semanticInterpretationContext)
        : `Name: ${characterName}`;
    return `Target: ${characterName}\n` +
        `Conversation location: ${promptField(batch.chatTitle)} (${batch.chatKind === "group" ? "group" : "individual"})\n` +
        `Use only the conversation record below as evidence for new facts or new identity formation. Existing ACTIVE memory candidates and Acquired Identity are comparison/history material, not evidence that a new event occurred.\n\n` +
        `CHARACTER CARD / CORE PERSONALITY:\n${dataBlock("character-card-core-personality", card)}\n\n` +
        `CONVERSATION RECORD:\n${recordsBlock("conversation-record", transcriptForBatch(batch, characterId))}`;
}

export const LONG_TERM_MEMORY_EXTRACTION_TRIGGER =
    `[Akane Chat internal long-term memory extraction trigger / not a participant utterance]\n` +
    `Using only the conversation-record data above as evidence, extract long-term memory candidates for the specified target character in the required JSON format.`;

function stripJsonWrapper(raw: string): string {
    const trimmed = raw.trim();
    if (trimmed === "NO_NEW_MEMORIES") return '{"memories":[]}';
    const withoutFence = trimmed
        .replace(/^```(?:json)?\s*/iu, "")
        .replace(/\s*```$/u, "")
        .trim();
    const start = withoutFence.indexOf("{");
    const end = withoutFence.lastIndexOf("}");
    if (start < 0 || end < start) throw new Error("memory extractor did not return a JSON object");
    return withoutFence.slice(start, end + 1);
}

function number01(value: unknown, fallback: number): number {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.max(0, Math.min(1, number));
}

export type ParsedExtractionEnvelope = {
    memories: ParsedExtractedMemory[];
    acquiredIdentities: AcquiredIdentityChange[];
};

/** v0.8.22.78 (T56): what a record cited as evidence stands for: a message itself, or an episode's first to last message. */
/** v0.8.22.84 (Q39-A): `ids`: every message the evidence stands for (a message: itself; an episode: all its messages, in order). */
type Evidence = { message: StoredMessage; index: number; end: StoredMessage; endIndex: number; ids: string[] };
function evidenceOf(batch: ExtractionBatch): Map<string, Evidence> {
    const index = new Map(batch.messages.map((message, at) => [message.id, at]));
    const byId = new Map<string, Evidence>(batch.messages.map((message, at) => [message.id, { message, index: at, end: message, endIndex: at, ids: [message.id] }]));
    for (const episode of batch.episodes ?? []) {
        const held = episode.messageIds.map((id) => index.get(id)).filter((at): at is number => at !== undefined).sort((a, b) => a - b);
        if (!held.length) continue;
        byId.set(episode.id, { message: batch.messages[held[0]!]!, index: held[0]!, end: batch.messages[held.at(-1)!]!, endIndex: held.at(-1)!, ids: held.map((at) => batch.messages[at]!.id) });
    }
    return byId;
}

export function parseExtractionEnvelope(
    raw: string,
    batch: ExtractionBatch,
    extractionModel: string | null,
    existingMemories: readonly ExistingMemoryCandidate[] = [],
    existingIdentities: readonly AcquiredIdentityRecord[] = [],
): ParsedExtractionEnvelope {
    const parsed = JSON.parse(stripJsonWrapper(raw)) as { memories?: unknown; acquiredIdentities?: unknown };
    if (!Array.isArray(parsed.memories)) throw new Error("memory extractor JSON has no memories array");
    const byId = evidenceOf(batch);
    const existingIds = new Set(existingMemories.map((memory) => memory.id));
    const result: ParsedExtractedMemory[] = [];
    const seenTexts = new Set<string>();
    for (const rawMemory of parsed.memories) {
        const memory = extractedMemoryOf(rawMemory, batch, byId, existingIds, extractionModel);
        if (!memory || seenTexts.has(memory.memoryText)) continue;
        seenTexts.add(memory.memoryText);
        result.push(memory);
    }
    const existingIdentityIds = new Set(existingIdentities.map((identity) => identity.id));
    const rawIdentities = Array.isArray(parsed.acquiredIdentities) ? parsed.acquiredIdentities : [];
    const identities = rawIdentities
        .map((rawIdentity) => identityChangeOf(rawIdentity, byId, existingIdentityIds, batch))
        .filter((identity): identity is AcquiredIdentityChange => identity !== null);
    return { memories: result, acquiredIdentities: identities };
}

/** v0.8.22.78 (R24: parseExtractionEnvelope, 40, by its parts): one memory the model gave (null: none, or without evidence in the batch). */
function extractedMemoryOf(rawMemory: unknown, batch: ExtractionBatch, byId: ReadonlyMap<string, Evidence>, existingIds: ReadonlySet<string>, extractionModel: string | null): ParsedExtractedMemory | null {
    if (!rawMemory || typeof rawMemory !== "object") return null;
    const item = rawMemory as Record<string, unknown>;
    const memoryText = typeof item.memory === "string" ? item.memory.trim() : ""; // v0.8.22.83: whole (until then 2,000 characters)
    if (!memoryText) return null;
    const rawIds = Array.isArray(item.sourceMessageIds) ? item.sourceMessageIds : [];
    const sources = rawIds
        .map((value) => byId.get(String(value)))
        .filter((value): value is Evidence => Boolean(value))
        .sort((a, b) => a.index - b.index); // v0.8.22.84 (Q39-A): every one it cites (until 0.8.22.83 the first 5)
    if (sources.length === 0) return null;
    const first = sources[0]!;
    const last = sources.reduce((latest, source) => (source.endIndex > latest.endIndex ? source : latest));
    const { reconciliationType, targetMemoryId } = memoryRelationOf(item, existingIds);
    return {
        memoryText,
        occurredAt: last.end.timestamp,
        sourceChatId: batch.chatId,
        sourceMessageStartId: first.message.id,
        sourceMessageEndId: last.end.id,
        sourceMessageIds: citedMessageIds(sources, batch),
        importance: number01(item.importance, 0.6),
        confidence: number01(item.confidence, 0.8),
        extractionModel,
        reconciliationType,
        targetMemoryId,
    };
}

/** What a change of acquired identity says, and how (null: no statement, or an operation or formation not known). */
function identityFormOf(item: Record<string, unknown>): { statement: string; operation: AcquiredIdentityOperation; formationMode: AcquiredIdentityFormationMode } | null {
    const allowedFormation = new Set<AcquiredIdentityFormationMode>(["gradual", "transformative", "self_reflection"]);
    const allowedOperations = new Set<AcquiredIdentityOperation>(["new", "reinforce", "revise", "challenge", "retire"]);
    const statement = typeof item.statement === "string" ? item.statement.trim() : ""; // v0.8.22.83: whole (until then 1,200 characters)
    const operation = (typeof item.operation === "string" ? item.operation.trim().toLowerCase() : "new") as AcquiredIdentityOperation;
    const formationMode = (typeof item.formationMode === "string" ? item.formationMode.trim().toLowerCase() : "gradual") as AcquiredIdentityFormationMode;
    if (!statement || !allowedOperations.has(operation) || !allowedFormation.has(formationMode)) return null;
    return { statement, operation, formationMode };
}

/**
 * The messages a change of acquired identity cites. v0.8.22.84 (Q39-A): every one, an episode as all its messages, in the
 * batch's order (until 0.8.22.83 at most 5, an episode as its first and last message).
 */
function identityEvidenceOf(item: Record<string, unknown>, byId: ReadonlyMap<string, Evidence>, batch: ExtractionBatch): string[] {
    return citedMessageIds((Array.isArray(item.sourceMessageIds) ? item.sourceMessageIds : [])
        .map((value) => byId.get(String(value))).filter((value): value is Evidence => Boolean(value)), batch);
}

/** v0.8.22.84 (Q39-A): the messages the evidence stands for, each once, in the batch's order. */
function citedMessageIds(sources: readonly Evidence[], batch: ExtractionBatch): string[] {
    const cited = new Set(sources.flatMap((source) => source.ids));
    return batch.messages.map((message) => message.id).filter((id) => cited.has(id));
}

/** One change of acquired identity the model gave (null: not well formed, or without evidence in the batch). */
function identityChangeOf(rawIdentity: unknown, byId: ReadonlyMap<string, Evidence>, existingIdentityIds: ReadonlySet<string>, batch: ExtractionBatch): AcquiredIdentityChange | null {
    if (!rawIdentity || typeof rawIdentity !== "object") return null;
    const item = rawIdentity as Record<string, unknown>;
    const form = identityFormOf(item);
    if (!form) return null;
    const { statement, operation, formationMode } = form;
    const sourceIds = identityEvidenceOf(item, byId, batch);
    if (sourceIds.length === 0) return null;
    const requestedTarget = typeof item.targetIdentityId === "string" ? item.targetIdentityId.trim() : "";
    const targetIdentityId = requestedTarget && existingIdentityIds.has(requestedTarget) ? requestedTarget : null;
    if (operation !== "new" && !targetIdentityId) return null;
    return {
        statement,
        formationMode,
        operation,
        targetIdentityId: operation === "new" ? null : targetIdentityId,
        confidence: number01(item.confidence, operation === "challenge" ? 0.5 : 0.75),
        centrality: number01(item.centrality, 0.6),
        stability: number01(item.stability, 0.6),
        sourceMessageIds: sourceIds,
        reason: ownReason(item.reason), // v0.8.22.83 (R13): its own reason, whole (until then 1,000 characters)
    };
}

export type LongTermMemoryExtractionResult = {
    paused: boolean;
    /** v0.8.13.8.2: a memory-edit re-extraction waits while long-term memory is off (not a pause for conversation). */
    deferred?: boolean;
    failures: string[];
    charactersCompleted: number;
    batchesCompleted: number;
    memoriesCreated: number;
};

/** v0.8.13.7: the import runs made by a Complete Memory edit (long-term-memory-per-character-db.ts invalidateEditedMessages). */
export const MEMORY_EDIT_IMPORT_LABEL = "memory-edit";

export class LongTermMemoryExtractor {
    private readonly database: LongTermMemoryWriteStore;

    constructor(database: LongTermMemoryWriteStore) {
        this.database = database;
    }

    async extractRun(run: ConsolidationRun, shouldPause: () => boolean): Promise<LongTermMemoryExtractionResult> {
        const tally: ExtractionTally = { failures: [], charactersCompleted: 0, batchesCompleted: 0, memoriesCreated: 0 };
        if (!run.snapshotCutoffAt) return { paused: false, ...tally };
        // Read each JSONL source once per run, then send the fixed snapshot to characters.
        const snapshots = await loadRunChatSnapshots(run, this.database);
        for (const character of Object.values(CHARACTERS)) {
            const outcome = await this.extractCharacter(run, character, snapshots, shouldPause, tally);
            if (outcome === "deferred") return { paused: true, deferred: true, ...tally };
            if (outcome === "paused") return { paused: true, ...tally };
        }
        return { paused: false, ...tally };
    }

    /**
     * v0.8.22.77 (R24: extractRun, 44, by its parts): one Character's part of the run: its batches in turn (those done before
     * left out), then it is consolidated through the run's cutoff (a daily run) unless a batch failed.
     */
    private async extractCharacter(run: ConsolidationRun, character: CharacterDefinition, snapshots: Awaited<ReturnType<typeof loadRunChatSnapshots>>, shouldPause: () => boolean, tally: ExtractionTally): Promise<"next" | "paused" | "deferred"> {
        // v0.8.22.77 (Q24-A, R27): a run is kept until long-term memory is on again (v0.8.13.8.2: the re-extraction after a
        // Complete Memory edit was); none is completed without being done (until 0.8.22.76 a daily run was marked
        // consolidated, and an import completed, for a Character whose long-term memory was off).
        if (!characterUsesLongTermMemory(character.id)) return "deferred";
        const batches = await this.characterBatches(run, character, snapshots, shouldPause);
        if (!batches) return "next";
        if (shouldPause()) return "paused";
        for (const batch of batches) {
            if (shouldPause()) return "paused";
            if (!(await this.extractBatch(run, character, batch, tally))) return "next"; // a failed batch: the Character is not consolidated
        }
        if (run.runKind !== "import") this.database.markCharacterConsolidated(character.id, run.snapshotCutoffAt!, run.id, new Date().toISOString());
        tally.charactersCompleted++;
        if (run.runKind !== "import") await this.retryBlockedBatches(run, character, shouldPause, tally); // v0.8.22.90 (T65)

        return "next";
    }

    /**
     * v0.8.22.90 (T65, Q33-A; R27): the batches every model refused on earlier nights, tried again once each night after the
     * night's own (under their own run and key, so that their memories are of that conversation, from the conversation as it was
     * kept, without episodes). One over what the model takes now is first cut, in one step, into refused parts that fit (R15).
     * Refused again, or failing otherwise, it stays refused for the next night (keepBlockedIfNotDone, also when the try stops); a
     * failure of a try again is reported, not counted as the night's (its run is not failed by it); what is thrown goes on up (R10).
     * Until 0.8.22.89 a refused batch was done with no memory and never tried again.
     */
    /** T333: the run a refused batch is tried again under: its own (its ID and what it is: a Complete Memory edit's forms no Acquired Identity), in the night's run. */
    private runOfBlocked(night: ConsolidationRun, runId: string): ConsolidationRun {
        const own = this.database.runById(runId);
        if (!own) throw new Error(`LongMemory: the run ${runId} of a refused batch is not recorded.`);
        return { ...night, id: runId, importLabel: own.importLabel };
    }

    private async retryBlockedBatches(run: ConsolidationRun, character: CharacterDefinition, shouldPause: () => boolean, tally: ExtractionTally): Promise<void> {
        const batchChars = extractionBatchChars(characterModelsOf(character.config, "long_memory_extract"));
        for (const blocked of this.fittedBlockedBatches(character, batchChars)) {
            if (shouldPause()) return;
            const own: ExtractionTally = { failures: [], charactersCompleted: 0, batchesCompleted: 0, memoriesCreated: 0 };
            try { await this.extractBatch(this.runOfBlocked(run, blocked.runId), character, blocked.batch, own); }
            finally { this.database.keepBlockedIfNotDone(character.id, blocked.runId, blocked.batch.key, new Date().toISOString()); }
            tally.batchesCompleted += own.batchesCompleted; tally.memoriesCreated += own.memoriesCreated;
            for (const failure of own.failures) console.warn(`[LongMemory] ${character.name}: refused batch ${blocked.batch.key.slice(0, 8)} was not done on its try again; it stays refused: ${failure}`);
        }
    }

    /**
     * v0.8.22.90 (T65, R15): the Character's refused batches as they are tried again, one over `batchChars` cut first into refused
     * parts that fit. v0.8.22.92 (T76): of completed runs only (blockedBatches; the night's own run is not completed yet).
     */
    private fittedBlockedBatches(character: CharacterDefinition, batchChars: number): Array<{ runId: string; batch: ExtractionBatch }> {
        return this.database.blockedBatches(character.id).flatMap((blocked) => {
            const batch = blockedBatchOf(blocked, character.id);
            if (!batch) return [];
            const parts = batchRecordChars(batch) <= batchChars ? [] : splitIntoBatches(batch.chatId, batch.chatTitle, batch.chatKind, batch.messages, batchChars, batch);
            if (parts.length < 2) return [{ runId: blocked.runId, batch }]; // it fits, or it is one message: tried as the night's own would be
            this.database.splitBlockedBatch(character.id, blocked.runId, blocked.batchKey, parts.map((part) => ({ batchKey: part.key, messages: part.messages, transcriptJson: rawTranscriptJson(part) })), new Date().toISOString());
            return parts.map((part) => ({ runId: blocked.runId, batch: part }));
        });
    }

    /** v0.8.22.90 (T65): on a night with no new conversation, the refused batches are tried again all the same (each Character whose long-term memory is on). */
    async retryBlocked(run: ConsolidationRun, shouldPause: () => boolean): Promise<void> {
        const tally: ExtractionTally = { failures: [], charactersCompleted: 0, batchesCompleted: 0, memoriesCreated: 0 };
        for (const character of Object.values(CHARACTERS)) {
            if (shouldPause()) return;
            if (characterUsesLongTermMemory(character.id)) await this.retryBlockedBatches(run, character, shouldPause, tally);
        }
    }

    /** The Character's batches of the run's snapshot (null: nothing of it to do: an import without its conversation, or a daily run it was consolidated through). */
    private async characterBatches(run: ConsolidationRun, character: CharacterDefinition, snapshots: Awaited<ReturnType<typeof loadRunChatSnapshots>>, shouldPause: () => boolean): Promise<ExtractionBatch[] | null> {
        const importRun = run.runKind === "import";
        const batchChars = extractionBatchChars(characterModelsOf(character.config, "long_memory_extract"));
        // v0.8.22.90 (T66): a daily run takes each chat whole first; its episodes then make the batches
        // v0.8.22.92 (T76; R16, R27): a run going on from where it stopped leaves out the messages of its completed batches
        const done = this.database.completedMessageIds(run.id, character.id);
        const source = notDone(importRun ? snapshots : await withRestraintMemory(character.id, character.name, snapshots, run), done);
        const batches = buildBatchesFromSnapshots(character.id, source, importRun ? batchChars : Number.POSITIVE_INFINITY);
        if (importRun && batches.length === 0 && done.size === 0) return null;
        const state = this.database.characterState(character.id);
        if (!importRun && state?.lastConsolidatedAt && compareIso(state.lastConsolidatedAt, run.snapshotCutoffAt!) >= 0) return null;
        // v0.8.22.78 (T56): a daily run consolidates the episodes (an import, and the re-extraction after a Complete Memory
        // edit, have none: they take the conversation as it is)
        if (importRun) return batches;
        const episodes = await nightEpisodes(character.id, nightChatsOf(batches), run.windowStartedAt, shouldPause);
        return fittedEpisodeBatches(episodeBatchesWithin(batches, episodes, batchChars), episodes, batchChars); // v0.8.22.80: within the estimate with the summaries (v0.8.22.90: an episode kept together)
    }

    /** One batch: its raw episode kept, then interpreted into memories (false: it failed, and the Character's part stops). */
    private async extractBatch(run: ConsolidationRun, character: CharacterDefinition, batch: ExtractionBatch, tally: ExtractionTally): Promise<boolean> {
        const first = batch.messages[0]!;
        const last = batch.messages.at(-1)!;
        this.database.ensureRawEpisode({
            runId: run.id,
            characterId: character.id,
            batchKey: batch.key,
            chatId: batch.chatId,
            sourceMessageStartId: first.id,
            sourceMessageEndId: last.id,
            occurredAtStart: first.timestamp ?? null,
            occurredAtEnd: last.timestamp ?? null,
            messageCount: batch.messages.length,
            transcriptJson: rawTranscriptJson(batch),
            createdAt: new Date().toISOString(),
            ...ofMemory(batch), // T132 (0.9.16.2)
        });
        // v0.8.15.18: Acquired Identity OFF = not formed (the same call, without the identity part); what exists is kept.
        // T333: nor in the taking in again after a Complete Memory edit (Heaven's Door tells the person it stays as it is).
        const withIdentity = acquiredIdentityEnabled(character.config) && run.importLabel !== MEMORY_EDIT_IMPORT_LABEL;
        const call: ExtractionCall = {
            character, batch, withIdentity,
            existingMemories: reconciliationCandidatesForBatch(this.database, character.id, batch), // T132 (0.9.16.2): of its memory
            existingIdentities: withIdentity ? inBatchMemory(this.database, character.id, batch, () => this.database.acquiredIdentities(character.id)) : [], // T132: of its memory
            requestId: createLlmTelemetryRequestId(),
            attemptedModelId: null,
        };
        try {
            const { parsed, usedModelId } = await this.interpretBatch(call);
            this.commitInterpreted(run, call, parsed, usedModelId, tally);
            return true;
        } catch (error) {
            return this.batchFailed(run, call, error, tally);
        }
    }

    /** The batch's memories (and acquired identities) committed, and counted. */
    private commitInterpreted(run: ConsolidationRun, call: ExtractionCall, parsed: ParsedExtractionEnvelope, usedModelId: string, tally: ExtractionTally): void {
        const { character, batch } = call;
        const reconciliationSummary = parsed.memories.reduce<Record<string, number>>((counts, memory) => {
            const key = memory.reconciliationType ?? "new";
            counts[key] = (counts[key] ?? 0) + 1;
            return counts;
        }, {});
        const created = this.database.commitBatch({
            runId: run.id,
            characterId: character.id,
            batchKey: batch.key,
            chatId: batch.chatId,
            sourceMessageStartId: batch.messages[0]!.id,
            sourceMessageEndId: batch.messages.at(-1)!.id,
            completedAt: new Date().toISOString(),
            memories: parsed.memories,
            acquiredIdentityChanges: call.withIdentity ? parsed.acquiredIdentities : [],
            batchStatus: "interpreted",
            interpretationModel: usedModelId,
        });
        tally.batchesCompleted++;
        tally.memoriesCreated += created;
        console.log(
            `[LongMemory] ${character.name}: ${batch.chatTitle} batch ${batch.key.slice(0, 8)} ` +
            `-> ${created} active memories (${batch.messages.length} messages; ` +
            `reconcile=${JSON.stringify(reconciliationSummary)}; acquiredIdentity=${parsed.acquiredIdentities.length})`,
        );
    }

    /**
     * A batch no model could interpret. Refused by a provider's policy: kept as policy-blocked (its raw episode stays) and the
     * Character's part goes on (true). Otherwise its raw episode is marked as an error, and the Character's part stops (false).
     */
    private batchFailed(run: ConsolidationRun, call: ExtractionCall, error: unknown, tally: ExtractionTally): boolean {
        const { character, batch } = call;
        const message = error instanceof Error ? error.message : String(error);
        const summary = `${character.name}: ${batch.chatTitle}: ${message}`.replaceAll(/\s+/gu, " "); // v0.8.23.4.2 (T87, R27): whole (until then cut at 1,000 characters)
        if (isPolicyError(error)) { // v0.8.23.20 (T130): every kind of refusal
            this.database.commitBatch({
                runId: run.id,
                characterId: character.id,
                batchKey: batch.key,
                chatId: batch.chatId,
                sourceMessageStartId: batch.messages[0]!.id,
                sourceMessageEndId: batch.messages.at(-1)!.id,
                completedAt: new Date().toISOString(),
                memories: [],
                batchStatus: "policy_blocked",
                errorSummary: summary,
                interpretationModel: refusingModelId(error),
            });
            tally.batchesCompleted++;
            console.warn(
                `[LongMemory] ${character.name}: ${batch.chatTitle} batch ${batch.key.slice(0, 8)} ` +
                `policy-blocked; raw episode preserved locally (${batch.messages.length} messages), tried again the next night; continuing.`,
            );
            return true;
        }
        this.database.markRawEpisodeInterpretation({
            runId: run.id,
            characterId: character.id,
            batchKey: batch.key,
            status: "error",
            model: call.attemptedModelId,
            errorSummary: summary,
            updatedAt: new Date().toISOString(),
        });
        tally.failures.push(summary);
        console.warn(`[LongMemory] ${summary}`);
        return false;
    }

    /** The batch interpreted by the Character's extraction route: each model in turn until one answers valid JSON. */
    private async interpretBatch(call: ExtractionCall): Promise<{ parsed: ParsedExtractionEnvelope; usedModelId: string }> {
        const route = characterModelsOf(call.character.config, "long_memory_extract").map((model) => model.id);
        const routeOutcome = new InternalRouteRefusalTracker();
        let lastError: unknown = null;
        for (let routeIndex = 0; routeIndex < route.length; routeIndex++) {
            call.attemptedModelId = route[routeIndex]!;
            const tried = await this.tryExtractionModel(call, route, routeIndex, routeOutcome);
            if ("parsed" in tried) return tried;
            lastError = tried.error;
        }
        const exhausted = routeOutcome.exhausted(lastError);
        throw exhausted instanceof Error ? exhausted : new Error("memory extractor JSON parse failed");
    }

    /**
     * One model of the route: asked up to JSON_ATTEMPTS times while it answers invalid JSON. An error that moves on to the next
     * model (or the last invalid answer) is returned; an error that does not is thrown, as the route's.
     */
    private async tryExtractionModel(call: ExtractionCall, route: readonly string[], routeIndex: number, routeOutcome: InternalRouteRefusalTracker): Promise<{ parsed: ParsedExtractionEnvelope; usedModelId: string } | { error: unknown }> {
        const { character, batch } = call;
        const modelId = route[routeIndex]!;
        const nextModelId = route[routeIndex + 1];
        const transition = { label: `LongMemory/${character.name}`, purpose: "long_memory_extract" as const, requestId: call.requestId, fromModelId: modelId, fromFallbackIndex: routeIndex, toModelId: nextModelId!, toFallbackIndex: routeIndex + 1 };
        let lastError: unknown = null;
        for (let attempt = 1; attempt <= JSON_ATTEMPTS; attempt++) {
            let result: Awaited<ReturnType<typeof streamConfiguredModel>>;
            try {
                result = await this.askExtractionModel(call, modelId, routeIndex);
            } catch (error) {
                routeOutcome.note(error);
                if (nextModelId && shouldAdvanceCharacterInternalModel(error)) {
                    const reason = fallbackReasonFromError(error);
                    logFallbackTransition({ ...transition, callStatus: reason.callStatus, taskStatus: "not_evaluated", reason: reason.reason, detail: reason.detail });
                    return { error };
                }
                throw routeOutcome.exhausted(error);
            }
            try {
                const parsed = parseExtractionEnvelope(result.text, batch, result.modelId, call.existingMemories, call.existingIdentities);
                if (routeIndex > 0) logFallbackRecovered({ label: transition.label, purpose: "long_memory_extract", requestId: call.requestId, modelId, fallbackIndex: routeIndex });
                return { parsed, usedModelId: result.modelId };
            } catch (error) {
                lastError = error;
                routeOutcome.note(error);
                if (attempt < JSON_ATTEMPTS) {
                    console.warn(`[LongMemory] ${character.name}: ${modelId} returned invalid extraction JSON; retrying same model (${attempt + 1}/${JSON_ATTEMPTS}).`);
                    continue;
                }
                if (nextModelId) logFallbackTransition({ ...transition, callStatus: "completed", taskStatus: "validation_failed", reason: "validation_failed", detail: error instanceof Error ? error.message : String(error) });
            }
        }
        return { error: lastError };
    }

    /** The extraction asked of one model, with the batch's record and the existing memories and identities. */
    private askExtractionModel(call: ExtractionCall, modelId: string, routeIndex: number): ReturnType<typeof streamConfiguredModel> {
        const { character, batch } = call;
        const languageContext = llmLanguageContextForChat(batch.chatId);
        // v0.8.22.83: the existing memories and identities, whole, fitted into what this model's input budget leaves.
        const head = `${extractionSystemPrompt(character.name, languageContext, call.withIdentity)}\n\n${extractionRecordHead(character.id, character.name, batch)}`;
        const room = promptRoom(cognitionInputBudget({ id: modelId, maxTokens: 0 }), head, LONG_TERM_MEMORY_EXTRACTION_TRIGGER); // v0.8.22.86 (R13: the one margin)
        return streamConfiguredModel(modelId, {
            getApiKey: (provider, configuredEnvName) => getCharacterApiKey(character, provider, configuredEnvName),
            system: `${head}\n\n${extractionReferences(call.existingMemories, call.existingIdentities, call.withIdentity, room)}`,
            messages: [{ role: "user", content: LONG_TERM_MEMORY_EXTRACTION_TRIGGER }],
            allowWebSearch: false,
            logLabel: `LongMemory/${character.name}`,
            languageContext,
            telemetry: { characterId: character.id, purpose: "long_memory_extract", requestId: call.requestId, fallbackIndex: routeIndex },
            onText() { /* extraction is not streamed to UI */ },
        });
    }
}
