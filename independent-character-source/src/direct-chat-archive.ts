import { ACTED_RECORD, UNSPOKEN_RECORD, restraintEntriesFromLines } from "./speech-restraint.ts";
import { messageSpeakerType } from "./recent-episodic-memory.ts"; // v0.8.22.80 (R13)
import { chatRecordPath, compactSearchText, countTermMatches, indexedLineCount, indexedLinesBetween, indexedLinesByRowid, indexedNeighbours, indexedTail, readIndexedLines, searchableTextStats, termLineCounts, type IndexedLine } from "./chat-index.ts";
import { CHATS } from "./chats.ts";
import { wholeRecordLine } from "./record-line.ts";
import { CHARACTERS, recordMemories } from "./character.ts"; // T132: recordMemories
import {
    characterHasGroupHistory,
    characterWasGroupMemberAt,
    charactersSharePreForkIdentityAt,
    getGroupHistoryTitle,
    lineageCharacterIds,
    sharedPreForkCutoff,
} from "./config.ts";
import { estimateInputTokens } from "./cognition-context.ts";
import {
    chatRecordDir,
    isUserMessage,
    listStoredChatIds,
    storedMessageContentForModel,
    storedSpeakerName,
    storedUserIdentityLabel,
    formatPromptTimestampLocal,
} from "./storage.ts";
import type { CharacterId, ChatId, StoredMessage } from "./types.ts";
import { promptField, promptRecord, recordsBlock } from "./prompt-trust.ts";

const MAX_QUERY_CHARS = 6000;
const MAX_QUERY_TERMS = 64;
const DEFAULT_MAX_RELEVANCE_EXCERPTS = 6;
const DEFAULT_CONTEXT_RADIUS = 2;
const DEFAULT_CURRENT_TAIL_MESSAGES = 6;
const MAX_MESSAGE_EXCERPT_CHARS = 6000;

export type DirectArchiveSource = {
    chatId: ChatId;
    title: string;
    kind: "individual" | "group";
};

export type DirectArchiveExcerpt = {
    source: DirectArchiveSource;
    score: number;
    /** v0.8.15.35: "long-memory" = the whole original range of a recalled long-term memory. v0.8.19.33: "recall-cue" = where
     *  the words the Character itself wrote to remember were said (found in Complete Memory directly; given first). */
    reason: "current-tail" | "relevance" | "long-memory" | "recall-cue";
    hitMessageId: string | null;
    messages: StoredMessage[];
};

export type DirectArchiveSearchResult = {
    content: string | null;
    excerptCount: number;
    messageCount: number;
    searchedChatCount: number;
    matchedChatCount: number;
    estimatedTokens: number;
    excerpts: DirectArchiveExcerpt[];
};

function timestampMillis(value: string): number {
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
}

// v0.8.15.48: compactSearchText lives in chat-index.ts (the index holds the same compacted text the score reads).

function searchTerms(value: string): string[] {
    const compact = compactSearchText(value.slice(-MAX_QUERY_CHARS));
    const chars = Array.from(compact);
    if (chars.length === 0) return [];
    if (chars.length < 3) return [compact];
    const all: string[] = [];
    const seen = new Set<string>();
    for (let index = 0; index <= chars.length - 3; index += 1) {
        const term = chars.slice(index, index + 3).join("");
        if (seen.has(term)) continue;
        seen.add(term);
        all.push(term);
    }
    if (all.length <= MAX_QUERY_TERMS) return all;
    const sampled: string[] = [];
    for (let index = 0; index < MAX_QUERY_TERMS; index += 1) {
        sampled.push(all[Math.floor((index * (all.length - 1)) / Math.max(1, MAX_QUERY_TERMS - 1))]!);
    }
    return [...new Set(sampled)];
}

/**
 * v0.8.19.1 Keyword Recall (a conversation is recalled when its keyword is typed, however short the keyword and however
 * old the conversation): the rare words of the message being answered. Every trigram of that one message (searchTerms samples 64 of the last
 * eight messages, so a short keyword could fall between the samples); a word counts when 1 to keywordLineLimit(lines) of
 * all the lines hold it (a grammatical trigram is in many lines and is not a keyword).
 */
export const KEYWORD_MAX_CHARS = 400;
export const KEYWORD_MAX_EXCERPTS = 3;
export function keywordLineLimit(lines: number): number { return Math.max(3, Math.ceil(lines * 0.005)); }
/**
 * v0.8.19.33 (when looking into the past, what was just said is not put beside it): the lines of the current
 * conversation (`recent`, the messages shown to the Character now) do not count against a word's rareness: a word repeated now
 * while trying to remember it stays a keyword.
 */
export function keywordTerms(value: string, recent: readonly string[] = []): string[] {
    const chars = Array.from(compactSearchText(value)).slice(-KEYWORD_MAX_CHARS);
    const all = new Set<string>();
    for (let index = 0; index <= chars.length - 3; index += 1) all.add(chars.slice(index, index + 3).join(""));
    if (all.size === 0) return [];
    const { lines } = searchableTextStats(chatRecordDir());
    const counts = termLineCounts(chatRecordDir(), [...all]);
    const recentTexts = recent.map((text) => compactSearchText(text));
    for (const term of all) { const now = recentTexts.filter((text) => text.includes(term)).length; if (now) counts.set(term, Math.max(0, (counts.get(term) ?? 0) - now)); }
    const limit = keywordLineLimit(Math.max(0, lines - recentTexts.length));
    // The message being answered may be among the lines already: a word only it holds finds no other line and does no harm.
    return [...all].filter((term) => { const n = counts.get(term) ?? 0; return n >= 1 && n <= limit; });
}

/**
 * v0.8.15.51 (B): BM25 (k1 = 1.2, b = 0.75) over the trigrams of the query, with the weights of
 * every chat together: N = the searchable lines of all the chats, avgdl = their mean text length (chat-index.ts
 * searchableTextStats), n(t) = the lines of all the chats that hold the term (termLineCounts). idf(t) =
 * ln(1 + (N − n + 0.5) / (n + 0.5)). A term held by more than half of all lines (a grammatical trigram such as a Japanese verb ending, or "the")
 * is left out: its weight is near nothing and enumerating its lines would touch most of the memory at every utterance.
 * Until v0.8.15.50 the score was 1 − exp(−m/4) for m matching terms (every term the same weight; A).
 * v0.8.15.60: the Character has one index for every chat (chat-index.ts), so N, avgdl and n(t)
 * come from that one index (its counters and its one vocabulary; until v0.8.15.59 they were summed over the chats'
 * indexes). They count every chat the Character has a record of, not only the ones it may search now.
 */
export const BM25_K1 = 1.2;
export const BM25_B = 0.75;
export type Bm25Weights = { terms: string[]; idf: Map<string, number>; avgdl: number };
export function bm25Weights(terms: readonly string[]): Bm25Weights {
    const { lines, chars } = searchableTextStats(chatRecordDir());
    const counts = termLineCounts(chatRecordDir(), terms);
    const idf = new Map<string, number>();
    const kept: string[] = [];
    for (const term of terms) {
        const n = counts.get(term) ?? 0;
        if (n === 0 || n * 2 > lines) continue;
        kept.push(term);
        idf.set(term, Math.log(1 + (lines - n + 0.5) / (n + 0.5)));
    }
    return { terms: kept, idf, avgdl: lines > 0 ? chars / lines : 0 };
}
/** The BM25 score of a text for the query's terms (0 when it holds none). */
export function bm25Score(weights: Bm25Weights, value: string): number {
    const compact = compactSearchText(value);
    if (!compact || !weights.terms.length) return 0;
    const dl = Array.from(compact).length;
    const norm = BM25_K1 * (1 - BM25_B + BM25_B * (weights.avgdl > 0 ? dl / weights.avgdl : 1));
    let score = 0;
    for (const term of weights.terms) {
        let tf = 0;
        for (let at = compact.indexOf(term); at >= 0; at = compact.indexOf(term, at + 1)) tf += 1;
        if (tf === 0) continue;
        score += weights.idf.get(term)! * (tf * (BM25_K1 + 1)) / (tf + norm);
    }
    return score;
}

function queryFromHistory(history: readonly StoredMessage[]): string {
    const parts: string[] = [];
    let chars = 0;
    for (let index = history.length - 1; index >= 0 && parts.length < 8; index -= 1) {
        const content = storedMessageContentForModel(history[index]!).trim();
        if (!content) continue;
        parts.push(content);
        chars += content.length;
        if (chars >= MAX_QUERY_CHARS) break;
    }
    return parts.reverse().join("\n").slice(-MAX_QUERY_CHARS);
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

function sourceForChat(chatId: ChatId, characterId: CharacterId): DirectArchiveSource | null {
    const live = CHATS[chatId];
    if (live?.kind === "individual") {
        const peerId = live.participantIds[0] ?? chatId;
        if (peerId === characterId || Boolean(sharedPreForkCutoff(characterId, peerId))) {
            return { chatId, title: live.title, kind: "individual" };
        }
        return null;
    }
    if (live?.kind === "group") {
        const lineageIds = lineageCharacterIds(characterId);
        if (lineageIds.some((id) => live.participantIds.includes(id) || characterHasGroupHistory(chatId, id))) {
            return { chatId, title: live.title, kind: "group" };
        }
        return null;
    }

    const historicalGroupTitle = getGroupHistoryTitle(chatId);
    if (historicalGroupTitle) {
        if (lineageCharacterIds(characterId).some((id) => characterHasGroupHistory(chatId, id))) {
            return { chatId, title: historicalGroupTitle, kind: "group" };
        }
        return null;
    }

    if (chatId === characterId || (lineageCharacterIds(characterId).includes(chatId) && Boolean(sharedPreForkCutoff(characterId, chatId)))) {
        return { chatId, title: CHARACTERS[chatId]?.name ?? chatId, kind: "individual" };
    }
    return null;
}

function messageEligible(source: DirectArchiveSource, characterId: CharacterId, message: StoredMessage): boolean {
    if (source.kind === "group") return groupExperienceBelongsToCharacter(source.chatId, characterId, message.timestamp);
    if (source.chatId === characterId) return true;
    return charactersSharePreForkIdentityAt(characterId, source.chatId, message.timestamp);
}

function archiveSpeakerLabel(message: StoredMessage): string {
    return isUserMessage(message) ? storedUserIdentityLabel(message) : storedSpeakerName(message);
}

/** v0.8.19.33: a message cut to `max` characters around the first of the terms it holds (whole when short enough). */
export const RECALL_HIT_CHARS = 1600;
export const RECALL_NEIGHBOUR_CHARS = 400;
/**
 * v0.8.19.35 (0.8.19.34 failed: under a tight budget a long hit cut to 1,600 characters still did not fit and was left out whole;
 * point 2: "a long message is not left out whole, it is cut around the words that were hit"): when the hit alone does
 * not fit, it is cut shorter, by half each time, down to RECALL_HIT_MIN_CHARS; only then is it left out.
 */
export const RECALL_HIT_MIN_CHARS = 200;
export function recallHitLengths(): number[] {
    const lengths: number[] = [];
    for (let chars = RECALL_HIT_CHARS; chars >= RECALL_HIT_MIN_CHARS; chars = Math.floor(chars / 2)) lengths.push(chars);
    return lengths;
}
function focusExcerpt(content: string, terms: readonly string[], max: number): string {
    if (content.length <= max) return content;
    const normalized = content.normalize("NFKC").toLowerCase();
    let at = -1;
    for (const term of terms) { const index = normalized.indexOf(term); if (index >= 0 && (at < 0 || index < at)) at = index; }
    if (at < 0) at = 0;
    const start = Math.max(0, Math.min(content.length - max, at - Math.floor(max / 3)));
    const end = Math.min(content.length, start + max);
    return `${start > 0 ? "...\n" : ""}${content.slice(start, end)}${end < content.length ? "\n..." : ""}`;
}

/**
 * v0.8.19.33 (recall is the product's core; a Character that wanted to find a message by its words got the messages next to it, never the message): a recall cue the Character wrote "in words" is looked for in Complete Memory directly,
 * every message of every chat it may remember, not through Long-term Memory's ranges.
 * - cueWordTerms: the cue's trigrams with no rareness limit (it is the Character's own choice of words); at most 40 characters.
 * - recallWhenWindow: "YYYY-MM-DD" (that day, half a day around it) or "YYYY-MM-DD HH:MM" (three hours around it), in the
 *   time the records are written in (UTC, as the Character reads them); anything else: no window.
 */
export const RECALL_CUE_MAX_CHARS = 40;
export const RECALL_HITS_PER_CUE = 2;
/*
 * v0.8.19.45 (an event repeated every day was looked for by its first time and found the first time it was talked about, not the first time it happened): the talk
 * said the word many times, so both hits of the oldest came from it. A cue that asks for the first or the last time gives one hit
 * per occasion (one conversation: the lines of one chat with no pause longer than RECALL_OCCASION_GAP_MS; v0.8.22.92: its own
 * pause, Recent Episodic Memory no longer cutting its sessions at 90 minutes), at most RECALL_OCCASIONS_PER_ORDERED_CUE.
 */
export const RECALL_OCCASIONS_PER_ORDERED_CUE = 3;
export const RECALL_OCCASION_GAP_MS = 90 * 60 * 1000;
/*
 * v0.8.19.33: a cue did not look at the current conversation (three days; v0.8.19.35: 36 hours from now).
 * v0.8.19.37 (a time boundary leaves a gap or overlaps too much; no gap, a little overlap): no time limit. A cue does not
 * look at what is in the prompt now: the messages shown (from the first of them on, in the current chat) and the messages
 * Recent Episodic Memory gives (heldMessageIds; its oldest batch is not among them). Everything else, in every chat, is looked at.
 */
export function cueWordTerms(text: string): string[] {
    const chars = Array.from(compactSearchText(text)).slice(0, RECALL_CUE_MAX_CHARS);
    if (chars.length === 0) return [];
    if (chars.length < 3) return [chars.join("")];
    const all = new Set<string>();
    for (let index = 0; index <= chars.length - 3; index += 1) all.add(chars.slice(index, index + 3).join(""));
    return [...all];
}
export function recallWhenWindow(when: string | undefined): { from: number; to: number } | null {
    const match = /(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/u.exec(String(when ?? ""));
    if (!match) return null;
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (match[4] !== undefined) {
        const at = Date.UTC(year, month - 1, day, Number(match[4]), Number(match[5]));
        return Number.isFinite(at) ? { from: at - 3 * 3600_000, to: at + 3 * 3600_000 } : null;
    }
    const start = Date.UTC(year, month - 1, day);
    return Number.isFinite(start) ? { from: start - 12 * 3600_000, to: start + 36 * 3600_000 } : null;
}
/** v0.8.19.33: the texts of the current conversation (the messages shown now: the ones the archive leaves out). */
function liveTexts(history: readonly StoredMessage[], excluded: ReadonlySet<string>): string[] { return history.filter((message) => excluded.has(message.id)).map((message) => storedMessageContentForModel(message)); }
export type RecallCueHit = { cue: string; messageId: string; chatId: string; rowid: number; timestamp: string; rank: number; exact: boolean };

/** Where a recall by words looks: the remembered chats, without what the prompt shows now (v0.8.19.37). */
type CueScope = {
    characterId: CharacterId;
    currentChatId: ChatId;
    excluded: ReadonlySet<string>;
    liveFrom: number;
    inPrompt: ReadonlySet<string>;
    sources: Map<ChatId, { chatId: ChatId; source: DirectArchiveSource }>;
};
type CueWords = { terms: string[]; whole: string; window: { from: number; to: number } | null };
type CueMatch = { chatId: ChatId; rowid: number; message: StoredMessage; exact: boolean; held: number };

/** How a message holds the cue's words (the words as they are, and how many of its terms), or null: not in the scope, out of its time, or less than half of the terms. */
function cueMessageMatch(message: StoredMessage, chatId: ChatId, source: DirectArchiveSource, scope: CueScope, words: CueWords): { exact: boolean; held: number } | null {
    if (scope.excluded.has(message.id) || scope.inPrompt.has(message.id) || !messageEligible(source, scope.characterId, message)) return null; // v0.8.19.37: in the prompt
    const at = timestampMillis(message.timestamp);
    if (chatId === scope.currentChatId && at >= scope.liveFrom) return null; // v0.8.19.37: what is shown now (no time limit)
    if (words.window && (at < words.window.from || at > words.window.to)) return null;
    const text = compactSearchText(storedMessageContentForModel(message));
    const held = words.terms.filter((term) => text.includes(term)).length;
    const exact = text.includes(words.whole);
    if (!exact && held * 2 < words.terms.length) return null;
    return { exact, held };
}

/** v0.8.19.42: the first or the last time: the words as they are, then by time only (the oldest, or the newest, first); otherwise the words as they are, then the most of them, then the older. */
function sortCueMatches(found: CueMatch[], which: "first" | "last" | undefined): void {
    if (which) found.sort((a, b) => Number(b.exact) - Number(a.exact) || (which === "last" ? -1 : 1) * (timestampMillis(a.message.timestamp) - timestampMillis(b.message.timestamp)) || a.message.id.localeCompare(b.message.id));
    else found.sort((a, b) => Number(b.exact) - Number(a.exact) || b.held - a.held || timestampMillis(a.message.timestamp) - timestampMillis(b.message.timestamp) || a.message.id.localeCompare(b.message.id));
}

function messageExcerpt(content: string, terms: readonly string[]): string {
    if (content.length <= MAX_MESSAGE_EXCERPT_CHARS) return content;
    const normalized = content.normalize("NFKC").toLowerCase();
    let matchIndex = -1;
    for (const term of terms) {
        const index = normalized.indexOf(term);
        if (index >= 0 && (matchIndex < 0 || index < matchIndex)) matchIndex = index;
    }
    if (matchIndex < 0) matchIndex = content.length - Math.floor(MAX_MESSAGE_EXCERPT_CHARS / 2);
    const half = Math.floor(MAX_MESSAGE_EXCERPT_CHARS / 2);
    const start = Math.max(0, Math.min(content.length - MAX_MESSAGE_EXCERPT_CHARS, matchIndex - half));
    const end = Math.min(content.length, start + MAX_MESSAGE_EXCERPT_CHARS);
    return `${start > 0 ? "...\n" : ""}${content.slice(start, end)}${end < content.length ? "\n..." : ""}`;
}

function formatExcerpt(excerpt: DirectArchiveExcerpt, characterId: CharacterId, terms: readonly string[], hitChars: number = RECALL_HIT_CHARS): string {
    const kind = excerpt.source.kind === "group" ? "group" : "individual";
    const reason = excerpt.reason === "current-tail" ? "current chat tail"
        : excerpt.reason === "recall-cue" ? "where the words you tried to remember were said" // v0.8.19.33
        : excerpt.reason === "long-memory" ? "original conversation of a recalled long-term memory"
            : `relevance ${excerpt.score.toFixed(2)}`; // v0.8.15.51: a BM25 score (not bounded by 1)
    const blocks = excerpt.messages.map((message) => {
        const role = messageSpeakerType(message, characterId); // v0.8.22.80 (R13): one place
        const speaker = archiveSpeakerLabel(message);
        // v0.8.15.35: a long-term memory's original range is given in full (each message whole).
        const content = storedMessageContentForModel(message);
        // v0.8.19.33: a recall cue's message around its words (a long one is cut there, never left out); its neighbours shorter
        const body = excerpt.reason === "long-memory" ? content
            : excerpt.reason === "recall-cue" ? focusExcerpt(content, terms, message.id === excerpt.hitMessageId ? hitChars : RECALL_NEIGHBOUR_CHARS) // v0.8.19.35: hitChars
            : messageExcerpt(content, terms);
        return promptRecord([formatPromptTimestampLocal(message.timestamp), role, speaker], body);
    });
    // v0.8.15.8: one block per excerpt, written by prompt-trust.ts (its source chat is the block's label).
    return recordsBlock("complete-memory-excerpt", blocks, `Archive source: ${promptField(excerpt.source.title)} (${kind}, ${reason})`);
}

/**
 * v0.8.19.35: a recall cue's excerpt fitted into `room` tokens: the neighbours go first (the one farther from the hit's side first,
 * as in 0.8.19.33), then the hit is cut shorter around its words (recallHitLengths). null when even the shortest does not fit.
 */
function fitCueExcerpt(excerpt: DirectArchiveExcerpt, characterId: CharacterId, terms: readonly string[], room: number): { block: string; cost: number; messages: StoredMessage[] } | null {
    let messages = excerpt.messages;
    let block = formatExcerpt(excerpt, characterId, terms);
    while (estimateInputTokens(block) + 4 > room && messages.length > 1) {
        messages = messages.filter((message, index) => message.id === excerpt.hitMessageId || index !== (messages[0]!.id === excerpt.hitMessageId ? messages.length - 1 : 0));
        block = formatExcerpt({ ...excerpt, messages }, characterId, terms);
    }
    for (const hitChars of recallHitLengths()) {
        block = formatExcerpt({ ...excerpt, messages }, characterId, terms, hitChars);
        const cost = estimateInputTokens(block) + 4;
        if (cost <= room) return { block, cost, messages };
    }
    return null;
}

function archiveHeader(): string {
    return [
        "# Complete Memory (Direct Chat Archive)",
        "- Retrieved excerpts from preserved chat history relevant to the current conversation.",
        "- The archive is searched across chats that this character actually participated in; other characters' private individual chats are not accessible.",
        // v0.8.15.36-37: the trust rules, the SELF_UNSPOKEN rule and the speaker labels are said once
        // in the prompt (# Data trust, # Conversation); not mixing up people is in the current person frame.
    ].join("\n");
}

/**
 * v0.8.15.39: where a recalled long-term memory's original conversation comes from — the transcript
 * it was made from, in the Character's long-term memory store (long-term-memory-per-character-db.ts memoryOriginal). Set
 * by server.ts while the store is open; without it every memory is "not found" and keeps its Long-term Memory text.
 */
export type LongMemoryOriginals = (characterId: string, memoryId: string) => StoredMessage[] | null;
let longMemoryOriginals: LongMemoryOriginals | null = null;
export function setLongMemoryOriginals(source: LongMemoryOriginals | null): void { longMemoryOriginals = source; }

/**
 * v0.8.22.84 (Q39-A: in everyday life a person follows about three): how many of the messages a long-term memory
 * cites are shown as its original when it came to mind by itself (all of them when the Character tried to remember it).
 */
export const ORIGINAL_EVIDENCE_SHOWN = 3;

type SearchableSources = ReadonlyMap<ChatId, { chatId: ChatId; source: DirectArchiveSource }>;
type RecalledMemory = { id: string; characterId: string; sourceChatId: string | null; sourceMessageStartId: string | null; sourceMessageEndId: string | null };
export type LongMemorySourcesInput = {
    characterId: CharacterId;
    currentChatId: ChatId;
    currentHistory: readonly StoredMessage[];
    memories: readonly RecalledMemory[];
    /** v0.8.22.84 (Q39-A): the memories the Character tried to remember: every message they cite is shown. */
    deliberateMemoryIds?: ReadonlySet<string>;
    queryText?: string;
    /** v0.8.19.1 Keyword Recall: the message being answered; the lines holding its rare words are given first. */
    keywordText?: string;
    excludeMessageIds?: ReadonlySet<string>;
    currentTailMessages?: number;
    maxRelevanceExcerpts?: number;
    contextRadius?: number;
    /** v0.8.19.33: where the Character's own words were said (recallCueHits); given first, before any memory's original. */
    cueHits?: readonly RecallCueHit[];
    maxTokens: number;
};
export type LongMemorySourcesResult = DirectArchiveSearchResult & { given: string[]; notFound: string[]; notFitted: string[]; relevanceCount: number; keywordCount: number; cueCount: number;
    /** v0.8.19.106 (S104-01): each given memory's original messages that are not in the live conversation (they are in Complete Memory). */
    originalIds: Record<string, string[]> };

/** v0.8.22.84 (R24: longMemorySources, 34, by its parts): Complete Memory's text as it is filled, within its budget. */
class ArchiveFill {
    readonly usedMessageIds = new Set<string>();
    private readonly header = archiveHeader();
    private used: number;
    private readonly rendered: string[] = [];
    private readonly included: DirectArchiveExcerpt[] = [];
    private readonly characterId: CharacterId;
    private readonly maxTokens: number;
    constructor(characterId: CharacterId, maxTokens: number) { this.characterId = characterId; this.maxTokens = maxTokens; this.used = estimateInputTokens(this.header) + 8; }
    room(): number { return this.maxTokens - this.used; }
    left(): boolean { return this.used < this.maxTokens; }
    /** An excerpt already written (`block`, costing `cost`). */
    put(block: string, excerpt: DirectArchiveExcerpt, cost: number): void { this.rendered.push(block); this.included.push(excerpt); this.used += cost; }
    /** An excerpt when it fits whole (true), its messages then given; it is never cut. */
    add(excerpt: DirectArchiveExcerpt, terms: readonly string[]): boolean {
        const block = formatExcerpt(excerpt, this.characterId, terms);
        const cost = estimateInputTokens(block) + 4;
        if (this.used + cost > this.maxTokens) return false;
        for (const message of excerpt.messages) this.usedMessageIds.add(message.id);
        this.put(block, excerpt, cost);
        return true;
    }
    result(searchedChatCount: number): DirectArchiveSearchResult {
        const content = this.rendered.length ? `${this.header}\n\n${this.rendered.join("\n\n")}` : null;
        return {
            content,
            excerptCount: this.included.length,
            messageCount: this.included.reduce((sum, excerpt) => sum + excerpt.messages.length, 0),
            searchedChatCount,
            matchedChatCount: new Set(this.included.map((excerpt) => excerpt.source.chatId)).size,
            estimatedTokens: content ? estimateInputTokens(content) : 0,
            excerpts: [...this.included],
        };
    }
}

/** The Keyword Recall lines not already given as a memory's original (how many there are, given or there already). */
function giveKeywordHits(fill: ArchiveFill, keywordHits: readonly DirectArchiveExcerpt[], keywords: readonly string[]): number {
    let count = 0;
    for (const hit of keywordHits) {
        if (!hit.hitMessageId || fill.usedMessageIds.has(hit.hitMessageId)) { if (hit.hitMessageId) count += 1; continue; } // given in a memory's original
        if (fill.add({ ...hit, messages: hit.messages.filter((message) => !fill.usedMessageIds.has(message.id)) }, keywords)) count += 1;
    }
    return count;
}

/** v0.8.22.84 (Q39-A): the recalled memories' originals: what each shows of its evidence, and what was given of them. */
class MemoryOriginals {
    private readonly shown = new Map<string, { source: DirectArchiveSource | null; messages: StoredMessage[] | null }>();
    readonly given: string[] = [];
    readonly notFound: string[] = [];
    readonly notFitted: string[] = [];
    readonly originalIds: Record<string, string[]> = {};
    private weights: Bm25Weights | null = null; // the query's, made once when a memory that came to mind by itself has more evidence than is shown
    private readonly input: LongMemorySourcesInput;
    private readonly excluded: ReadonlySet<string>;
    private readonly fill: ArchiveFill;
    private readonly queryText: string;
    constructor(input: LongMemorySourcesInput, excluded: ReadonlySet<string>, fill: ArchiveFill, queryText: string) {
        this.input = input; this.excluded = excluded; this.fill = fill; this.queryText = queryText;
        for (const memory of input.memories) this.shown.set(memory.id, this.originalOf(memory));
    }
    /** A memory's chat (it must still be one this Character may remember; its label is that chat's) and what is shown of its evidence. */
    private originalOf(memory: RecalledMemory): { source: DirectArchiveSource | null; messages: StoredMessage[] | null } {
        const source = memory.sourceChatId ? sourceForChat(memory.sourceChatId as ChatId, this.input.characterId) : null;
        const evidence = source && longMemoryOriginals ? longMemoryOriginals(memory.characterId, memory.id) : null;
        if (!evidence || this.input.deliberateMemoryIds?.has(memory.id) || evidence.length <= ORIGINAL_EVIDENCE_SHOWN) return { source, messages: evidence };
        this.weights ??= bm25Weights(searchTerms(this.queryText));
        return { source, messages: nearestEvidence(evidence, this.weights) };
    }
    /** Whether a memory's original holds a Keyword Recall line. */
    covers(memoryId: string, hitIds: ReadonlySet<string>): boolean { return Boolean(this.shown.get(memoryId)!.messages?.some((message) => hitIds.has(message.id))); }
    give(memory: RecalledMemory): void {
        const { source, messages: original } = this.shown.get(memory.id)!;
        if (!source || !original) { this.notFound.push(memory.id); return; }
        const excluded = this.excluded;
        this.originalIds[memory.id] = original.filter((message) => !excluded.has(message.id)).map((message) => message.id);
        const range = original.filter((message) => !excluded.has(message.id) && !this.fill.usedMessageIds.has(message.id));
        if (range.length === 0) { this.given.push(memory.id); return; } // already given (live conversation or another memory's original)
        if (this.fill.add({ source, score: 1, reason: "long-memory", hitMessageId: memory.id, messages: range }, [])) this.given.push(memory.id);
        else this.notFitted.push(memory.id);
    }
    outcome(): { given: string[]; notFound: string[]; notFitted: string[]; originalIds: Record<string, string[]> } {
        return { given: this.given, notFound: this.notFound, notFitted: this.notFitted, originalIds: this.originalIds };
    }
}

/** v0.8.22.84 (Q39-A): the ORIGINAL_EVIDENCE_SHOWN messages of a memory's evidence nearest to the query (BM25; the later first on a tie), in their order. */
function nearestEvidence(evidence: readonly StoredMessage[], weights: Bm25Weights): StoredMessage[] {
    const ranked = evidence.map((message, index) => ({ index, score: bm25Score(weights, storedMessageContentForModel(message)) }))
        .sort((a, b) => b.score - a.score || b.index - a.index).slice(0, ORIGINAL_EVIDENCE_SHOWN);
    return ranked.map((item) => item.index).sort((a, b) => a - b).map((index) => evidence[index]!);
}

/** The kinds of lines Complete Memory reads: messages, and the Character's own decisions not to speak (and what a reply did). */
const MEMORY_LINE_KINDS = ["message", UNSPOKEN_RECORD, ACTED_RECORD] as const;
/** How many indexed neighbours are read on each side to find `radius` eligible ones (an ineligible line is rare: a pre-fork message). */
const NEIGHBOUR_READ_FACTOR = 4;

/** A message that holds a term of the query, with its BM25 score (a candidate for a relevance excerpt). */
type RelevanceCandidate = { source: DirectArchiveSource; rowid: number; message: StoredMessage; score: number };

/** v0.8.23.37 (T54, R24: relevanceExcerpts, 23, by its parts): the lines of memory kinds, by chat, of the chats in `sources` only. */
function memoryLinesByChat(sources: SearchableSources, lines: readonly IndexedLine[]): Map<ChatId, IndexedLine[]> {
    const byChat = new Map<ChatId, IndexedLine[]>();
    for (const line of lines) {
        if (!(MEMORY_LINE_KINDS as readonly string[]).includes(line.kind) || !sources.has(line.chatId as ChatId)) continue;
        const list = byChat.get(line.chatId as ChatId); if (list) list.push(line); else byChat.set(line.chatId as ChatId, [line]);
    }
    return byChat;
}

/**
 * v0.8.23.37 (T54, R24): out of relevanceExcerpts. Keyword Recall: of the candidates (in score order) that hold a term the best
 * match holds, the oldest is moved to the front.
 */
function oldestHolderFirst(candidates: RelevanceCandidate[], terms: readonly string[]): void {
    if (candidates.length <= 1) return;
    const texts = new Map(candidates.map((candidate) => [candidate, compactSearchText(storedMessageContentForModel(candidate.message))] as const));
    const bestTerms = terms.filter((term) => texts.get(candidates[0]!)!.includes(term));
    const holding = candidates.filter((candidate) => bestTerms.some((term) => texts.get(candidate)!.includes(term)));
    const oldest = holding.sort((a, b) => timestampMillis(a.message.timestamp) - timestampMillis(b.message.timestamp) || a.message.id.localeCompare(b.message.id))[0];
    if (oldest) { candidates.splice(candidates.indexOf(oldest), 1); candidates.unshift(oldest); }
}

/**
 * v0.8.19.100 (E1968-09 of the efficiency review): one chat's hit times, in order of time, and which neighbouring hits are
 * known to be of one occasion. `joined(from, to)` answers as `times.filter(at in [from, to]).every(no pause from one to the
 * next)` did: the hits are found by halves, the pairs already known to be joined are skipped (each pair's `paused` is asked
 * at most once, in the order the old scan asked it), and a pause known or found answers false.
 */
class OccasionRuns {
    private readonly times: readonly number[];
    private readonly paused: (from: number, to: number) => boolean;
    /** next[k]: the first pair at k or after (the pair k is times[k] to times[k + 1]) not known to be joined */
    private readonly next: number[];
    private readonly pausedPairs = new Set<number>();
    constructor(times: readonly number[], paused: (from: number, to: number) => boolean) {
        this.times = times; this.paused = paused;
        this.next = times.map((_, index) => index);
    }
    joined(from: number, to: number): boolean {
        const first = this.firstAtOrAfter(from), last = this.firstAfter(to) - 1;
        for (let pair = this.unjoined(first); pair < last; pair = this.unjoined(pair + 1)) {
            if (this.pausedPairs.has(pair) || this.paused(this.times[pair]!, this.times[pair + 1]!)) { this.pausedPairs.add(pair); return false; }
            this.next[pair] = pair + 1;
        }
        return true;
    }
    private unjoined(pair: number): number {
        let at = pair;
        while (at < this.next.length && this.next[at] !== at) at = this.next[at]!;
        for (let step = pair; step < this.next.length && this.next[step] !== step; ) { const after = this.next[step]!; this.next[step] = at; step = after; }
        return at;
    }
    private firstAtOrAfter(value: number): number {
        let low = 0, high = this.times.length;
        while (low < high) { const middle = (low + high) >> 1; if (this.times[middle]! < value) low = middle + 1; else high = middle; }
        return low;
    }
    private firstAfter(value: number): number {
        let low = 0, high = this.times.length;
        while (low < high) { const middle = (low + high) >> 1; if (this.times[middle]! <= value) low = middle + 1; else high = middle; }
        return low;
    }
}

export class DirectChatArchiveRetriever {
    private chatIdsPromise: Promise<ChatId[]> | null = null;

    private chatIds(): Promise<ChatId[]> {
        this.chatIdsPromise ??= listStoredChatIds();
        return this.chatIdsPromise;
    }

    /**
     * v0.8.15.48: the memory entries at indexed lines of a chat record, read at their places (chat-index.ts): a message as
     * stored; an unspoken or acted record as the Character remembers it (speech-restraint.ts); other records nothing.
     * T132 (memory shared or separate): only the entries of the memory of the persona unit in front (character.ts recordMemories,
     * by each entry's personaId: the rule of every memory layer, recent-episodic-memory.ts entryOf), so Complete Memory, too, is
     * the memory of the unit in front; nothing is removed from the record (R27).
     */
    private entriesAt(chatId: ChatId, characterId: CharacterId, lines: readonly IndexedLine[]): Map<number, StoredMessage> {
        const entries = new Map<number, StoredMessage>();
        if (!lines.length) return entries;
        const characterName = CHARACTERS[characterId]?.name ?? characterId;
        const memories = recordMemories(characterId);
        const keep = (rowid: number, entry: StoredMessage | undefined): void => { if (entry && memories.reads.includes(memories.of(entry.personaId))) entries.set(rowid, entry); };
        const texts = readIndexedLines(chatRecordDir(), chatId, lines);
        lines.forEach((line, position) => {
            const value = wholeRecordLine<StoredMessage>(texts[position]!, `${chatRecordPath(chatRecordDir(), chatId)}@${line.offset}`); // v0.8.22.32: the one parse of a record's line
            keep(line.rowid, line.kind === "message" ? value : restraintEntriesFromLines([value], characterId, characterName, chatId)[0]);
        });
        return entries;
    }

    async search(input: {
        characterId: CharacterId;
        currentChatId: ChatId;
        currentHistory: readonly StoredMessage[];
        queryText?: string;
        /** v0.8.19.1 Keyword Recall: the message being answered; the lines holding its rare words are given first. */
        keywordText?: string;
        excludeMessageIds?: ReadonlySet<string>;
        currentTailMessages?: number;
        maxRelevanceExcerpts?: number;
        contextRadius?: number;
        /** v0.8.19.33: where the Character's own words were said (recallCueHits); given first. */
        cueHits?: readonly RecallCueHit[];
        maxTokens: number;
    }): Promise<DirectArchiveSearchResult> {
        const maxTokens = Math.max(0, Math.trunc(input.maxTokens));
        if (maxTokens <= 0) return { content: null, excerptCount: 0, messageCount: 0, searchedChatCount: 0, matchedChatCount: 0, estimatedTokens: 0, excerpts: [] };

        const queryText = input.queryText?.trim() || queryFromHistory(input.currentHistory);
        const terms = searchTerms(queryText);
        const excluded = input.excludeMessageIds ?? new Set<string>();
        const maxRelevanceExcerpts = Math.max(0, Math.min(12, Math.trunc(input.maxRelevanceExcerpts ?? DEFAULT_MAX_RELEVANCE_EXCERPTS)));
        const radius = Math.max(0, Math.min(4, Math.trunc(input.contextRadius ?? DEFAULT_CONTEXT_RADIUS)));
        const currentTailMessages = Math.max(0, Math.min(16, Math.trunc(input.currentTailMessages ?? 0)));
        const excerpts: DirectArchiveExcerpt[] = [];
        const usedMessageIds = new Set<string>();
        const sources = await this.searchableSources(input.characterId);
        const cueTerms = [...new Set((input.cueHits ?? []).flatMap((hit) => cueWordTerms(hit.cue)))];
        excerpts.push(...this.cueExcerpts(input.characterId, sources, input.cueHits ?? [], excluded, usedMessageIds, radius)); // v0.8.19.33: first
        this.addCurrentTail(excerpts, usedMessageIds, sources, input.characterId, input.currentChatId, input.currentHistory, excluded, currentTailMessages);
        const keywords = keywordTerms(input.keywordText ?? "", liveTexts(input.currentHistory, excluded));
        if (keywords.length) excerpts.push(...this.relevanceExcerpts(input.characterId, sources, keywords, excluded, usedMessageIds, KEYWORD_MAX_EXCERPTS, radius, true));
        excerpts.push(...this.relevanceExcerpts(input.characterId, sources, terms, excluded, usedMessageIds, maxRelevanceExcerpts, radius));
        return this.render(excerpts, sources, input, [...new Set([...cueTerms, ...keywords, ...terms])], maxTokens);
    }

    /**
     * v0.8.19.33: the messages that hold the words of the Character's recall cues ("in words"), in every chat it may remember,
     * at most RECALL_HITS_PER_CUE per cue: a message holding the cue's words as they are first, then the one holding most of
     * them, then the older. The current conversation is not searched (the messages shown now, and the current chat's messages
     * from the first of them on). A cue with `when` only within its time.
     * v0.8.19.45: a cue with `which` gives one hit per occasion (oneHitPerOccasion), at most RECALL_OCCASIONS_PER_ORDERED_CUE.
     */
    async recallCueHits(input: {
        characterId: CharacterId;
        currentChatId: ChatId;
        currentHistory: readonly StoredMessage[];
        cues: ReadonlyArray<{ text: string; when?: string; which?: "first" | "last" }>; // v0.8.19.42: which
        excludeMessageIds?: ReadonlySet<string>;
        /** v0.8.19.37: the messages Recent Episodic Memory gives this time (recent-episodic-memory.ts heldForRecallByWords), in any chat. */
        heldMessageIds?: ReadonlySet<string>;
    }): Promise<RecallCueHit[]> {
        const excluded = input.excludeMessageIds ?? new Set<string>();
        const live = input.currentHistory.filter((message) => excluded.has(message.id));
        const scope: CueScope = {
            characterId: input.characterId,
            currentChatId: input.currentChatId,
            excluded,
            liveFrom: live.length ? Math.min(...live.map((message) => timestampMillis(message.timestamp))) : Number.POSITIVE_INFINITY,
            inPrompt: input.heldMessageIds ?? new Set<string>(), // v0.8.19.38: not `held` (the loop's own count of the words held)
            sources: await this.searchableSources(input.characterId),
        };
        const hits: RecallCueHit[] = [];
        for (const cue of input.cues) {
            const found = this.cueMatches(cue, scope);
            sortCueMatches(found, cue.which);
            const picked = cue.which ? this.oneHitPerOccasion(found) : found.slice(0, RECALL_HITS_PER_CUE); // v0.8.19.45: one per occasion
            picked.forEach((item, index) => hits.push({ cue: cue.text, messageId: item.message.id, chatId: item.chatId, rowid: item.rowid, timestamp: item.message.timestamp, rank: index + 1, exact: item.exact }));
        }
        return hits;
    }

    /** The messages of the remembered chats that hold the cue's words (the indexed lines of its terms, by chat), each with how it holds them. */
    private cueMatches(cue: { text: string; when?: string }, scope: CueScope): CueMatch[] {
        const terms = cueWordTerms(cue.text);
        if (!terms.length) return [];
        const words: CueWords = {
            terms,
            whole: Array.from(compactSearchText(cue.text)).slice(0, RECALL_CUE_MAX_CHARS).join(""),
            window: recallWhenWindow(cue.when),
        };
        const counts = countTermMatches(chatRecordDir(), null, terms);
        const byChat = new Map<ChatId, IndexedLine[]>();
        for (const line of indexedLinesByRowid(chatRecordDir(), null, counts.keys())) {
            if (!(MEMORY_LINE_KINDS as readonly string[]).includes(line.kind) || !scope.sources.has(line.chatId as ChatId)) continue;
            const list = byChat.get(line.chatId as ChatId); if (list) list.push(line); else byChat.set(line.chatId as ChatId, [line]);
        }
        const found: CueMatch[] = [];
        for (const [chatId, lines] of byChat) {
            const source = scope.sources.get(chatId)!.source;
            for (const [rowid, message] of this.entriesAt(chatId, scope.characterId, lines)) {
                const match = cueMessageMatch(message, chatId, source, scope, words);
                if (match) found.push({ chatId, rowid, message, ...match });
            }
        }
        return found;
    }

    /**
     * v0.8.19.45: the hits in their order, one per occasion, at most RECALL_OCCASIONS_PER_ORDERED_CUE. Two hits of one chat are of
     * one occasion when, from one to the other, no pause between the chat's lines (their times in the index) is longer than
     * RECALL_OCCASION_GAP_MS. A hit whose time cannot be read is an occasion of its own.
     */
    private oneHitPerOccasion<T extends { chatId: ChatId; message: StoredMessage }>(found: readonly T[]): T[] {
        const timesOf = new Map<ChatId, number[]>(); // each chat's hit times, in order of time
        for (const item of found) {
            const at = timestampMillis(item.message.timestamp);
            if (!Number.isFinite(at)) continue;
            const list = timesOf.get(item.chatId); if (list) list.push(at); else timesOf.set(item.chatId, [at]);
        }
        for (const list of timesOf.values()) list.sort((a, b) => a - b);
        const pauses = new Map<string, boolean>();
        const pausedBetween = (chatId: ChatId, from: number, to: number): boolean => {
            if (to - from <= RECALL_OCCASION_GAP_MS) return false;
            const key = `${chatId}\u0000${from}\u0000${to}`;
            const known = pauses.get(key);
            if (known !== undefined) return known;
            const times = [from, ...indexedLinesBetween(chatRecordDir(), chatId, new Date(from).toISOString(), new Date(to).toISOString(), MEMORY_LINE_KINDS)
                .map((line) => (line.timestamp === null ? Number.NaN : Date.parse(line.timestamp))).filter((at) => Number.isFinite(at)), to].sort((a, b) => a - b);
            const paused = times.some((at, index) => index > 0 && at - times[index - 1]! > RECALL_OCCASION_GAP_MS);
            pauses.set(key, paused);
            return paused;
        };
        // v0.8.19.100 (E1968-09): each chat's neighbouring hits known to be of one occasion (OccasionRuns)
        const runs = new Map([...timesOf].map(([chatId, times]) => [chatId, new OccasionRuns(times, (from, to) => pausedBetween(chatId, from, to))]));
        const oneOccasion = (chatId: ChatId, a: number, b: number): boolean => {
            if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
            return runs.get(chatId)!.joined(Math.min(a, b), Math.max(a, b)); // both times are hits of that chat: it has its runs
        };
        const picked: T[] = [];
        for (const item of found) {
            const at = timestampMillis(item.message.timestamp);
            if (picked.some((other) => other.chatId === item.chatId && oneOccasion(item.chatId, timestampMillis(other.message.timestamp), at))) continue;
            picked.push(item);
            if (picked.length >= RECALL_OCCASIONS_PER_ORDERED_CUE) break;
        }
        return picked;
    }

    /** v0.8.19.33: each cue hit as an excerpt with the hit in the middle (`radius` on each side), its words where it is cut. */
    private cueExcerpts(
        characterId: CharacterId,
        sources: ReadonlyMap<ChatId, { chatId: ChatId; source: DirectArchiveSource }>,
        hits: readonly RecallCueHit[],
        excluded: ReadonlySet<string>,
        usedMessageIds: Set<string>,
        radius: number,
    ): DirectArchiveExcerpt[] {
        const excerpts: DirectArchiveExcerpt[] = [];
        for (const hit of hits) {
            if (usedMessageIds.has(hit.messageId)) continue;
            const source = sources.get(hit.chatId as ChatId)?.source;
            if (!source) continue;
            const self = this.entriesAt(hit.chatId as ChatId, characterId, indexedLinesByRowid(chatRecordDir(), hit.chatId, [hit.rowid])).get(hit.rowid);
            if (!self) continue;
            const around = radius > 0 ? indexedNeighbours(chatRecordDir(), hit.chatId, hit.rowid, radius * NEIGHBOUR_READ_FACTOR, MEMORY_LINE_KINDS) : { before: [], after: [] };
            const neighbours = this.entriesAt(hit.chatId as ChatId, characterId, [...around.before, ...around.after]);
            const eligibleOf = (lines: readonly IndexedLine[]): StoredMessage[] => lines.map((line) => neighbours.get(line.rowid))
                .filter((message): message is StoredMessage => Boolean(message)).filter((message) => messageEligible(source, characterId, message));
            const window = [...eligibleOf(around.before).slice(-radius), self, ...eligibleOf(around.after).slice(0, radius)]
                .filter((message) => !excluded.has(message.id) && !usedMessageIds.has(message.id));
            if (!window.some((message) => message.id === hit.messageId)) continue;
            for (const message of window) usedMessageIds.add(message.id);
            excerpts.push({ source, score: 1, reason: "recall-cue", hitMessageId: hit.messageId, messages: window });
        }
        return excerpts;
    }

    /**
     * The relevance excerpts: the messages of the given chats that hold a term of the query, ranked by BM25, each with its
     * context, in score order; at most maxRelevanceExcerpts, none holding a message in `excluded` or `usedMessageIds`
     * (the messages given are added to usedMessageIds). v0.8.15.55: shared by search() and longMemorySources().
     *
     * v0.8.15.48: the candidates come from each chat's index (chat-index.ts): the lines whose text holds a term of the
     * query (no line is read that holds no term, and a line that holds one is read once).
     * v0.8.15.51 (B): the candidates are ranked by BM25 with weights shared by every chat (the
     * term's line counts and the text counters summed over the chats the Character may remember), so a rare trigram
     * weighs more than a grammatical one, and a score of one chat compares with a score of another.
     */
    private relevanceExcerpts(
        characterId: CharacterId,
        sources: ReadonlyMap<ChatId, { chatId: ChatId; source: DirectArchiveSource }>,
        terms: readonly string[],
        excluded: ReadonlySet<string>,
        usedMessageIds: Set<string>,
        maxRelevanceExcerpts: number,
        radius: number,
        /** v0.8.19.1 Keyword Recall: the oldest line that holds a term of the best match comes first (where the keyword was first said). */
        oldestFirst = false,
    ): DirectArchiveExcerpt[] {
        const candidates: RelevanceCandidate[] = [];
        if (terms.length > 0 && maxRelevanceExcerpts > 0) {
            // v0.8.15.60: one query over the one index finds the lines of every chat; a line of a chat the Character may
            // not search now (not in `sources`) is dropped.
            const weights = bm25Weights(terms);
            const counts = countTermMatches(chatRecordDir(), null, weights.terms);
            const byChat = memoryLinesByChat(sources, indexedLinesByRowid(chatRecordDir(), null, counts.keys()));
            for (const [chatId, lines] of byChat) candidates.push(...this.relevanceCandidates(characterId, chatId, sources.get(chatId)!.source, lines, weights, excluded, usedMessageIds));
            candidates.sort((a, b) => b.score - a.score || timestampMillis(b.message.timestamp) - timestampMillis(a.message.timestamp) || a.message.id.localeCompare(b.message.id));
            if (oldestFirst) oldestHolderFirst(candidates, weights.terms);
        }

        const excerpts: DirectArchiveExcerpt[] = [];
        for (const candidate of candidates) {
            if (excerpts.length >= maxRelevanceExcerpts) break;
            if (usedMessageIds.has(candidate.message.id)) continue;
            const window = this.relevanceWindow(characterId, candidate, excluded, usedMessageIds, radius);
            if (window.length === 0) continue;
            for (const message of window) usedMessageIds.add(message.id);
            excerpts.push({
                source: candidate.source,
                score: candidate.score,
                reason: "relevance",
                hitMessageId: candidate.message.id,
                messages: window,
            });
        }
        return excerpts;
    }

    /** v0.8.23.37 (T54, R24): out of relevanceExcerpts. The messages of one chat's lines that may be given and hold a term of the query, with their scores. */
    private relevanceCandidates(
        characterId: CharacterId,
        chatId: ChatId,
        source: DirectArchiveSource,
        lines: readonly IndexedLine[],
        weights: Bm25Weights,
        excluded: ReadonlySet<string>,
        usedMessageIds: ReadonlySet<string>,
    ): RelevanceCandidate[] {
        const candidates: RelevanceCandidate[] = [];
        for (const [rowid, message] of this.entriesAt(chatId, characterId, lines)) {
            if (excluded.has(message.id) || usedMessageIds.has(message.id)) continue;
            if (!messageEligible(source, characterId, message)) continue;
            const score = bm25Score(weights, storedMessageContentForModel(message));
            if (score <= 0) continue;
            candidates.push({ source, rowid, message, score });
        }
        return candidates;
    }

    /** v0.8.23.37 (T54, R24): out of relevanceExcerpts. A candidate with its context: the nearest `radius` eligible entries on each side, in record order (read from the index), less those in `excluded` or `usedMessageIds`. */
    private relevanceWindow(
        characterId: CharacterId,
        candidate: RelevanceCandidate,
        excluded: ReadonlySet<string>,
        usedMessageIds: ReadonlySet<string>,
        radius: number,
    ): StoredMessage[] {
        const around = radius > 0
            ? indexedNeighbours(chatRecordDir(), candidate.source.chatId, candidate.rowid, radius * NEIGHBOUR_READ_FACTOR, MEMORY_LINE_KINDS)
            : { before: [], after: [] };
        const neighbours = this.entriesAt(candidate.source.chatId, characterId, [...around.before, ...around.after]);
        const eligibleOf = (lines: readonly IndexedLine[]): StoredMessage[] => lines
            .map((line) => neighbours.get(line.rowid)).filter((message): message is StoredMessage => Boolean(message))
            .filter((message) => messageEligible(candidate.source, characterId, message));
        return [...eligibleOf(around.before).slice(-radius), candidate.message, ...eligibleOf(around.after).slice(0, radius)]
            .filter((message) => !excluded.has(message.id) && !usedMessageIds.has(message.id));
    }

    /**
     * The chats this Character took part in and that hold something (a source for Complete Memory), by their indexes;
     * no record is read here. v0.8.15.39: onlyChatIds looks at just those chats.
     */
    private async searchableSources(characterId: CharacterId, onlyChatIds?: ReadonlySet<ChatId>): Promise<Map<ChatId, { chatId: ChatId; source: DirectArchiveSource }>> {
        const sources = new Map<ChatId, { chatId: ChatId; source: DirectArchiveSource }>();
        const chatIds = onlyChatIds ? (await this.chatIds()).filter((chatId) => onlyChatIds.has(chatId)) : await this.chatIds();
        for (const chatId of chatIds) {
            const source = sourceForChat(chatId, characterId);
            if (!source) continue;
            if (indexedLineCount(chatRecordDir(), chatId) > 0) sources.set(chatId, { chatId, source });
        }
        return sources;
    }

    /**
     * The current chat's tail: the last messages of the given history that the Character may remember, with its own
     * decisions not to speak there in time order (v0.8.13.56; read from the chat's index), as before.
     */
    private addCurrentTail(
        excerpts: DirectArchiveExcerpt[],
        usedMessageIds: Set<string>,
        sources: ReadonlyMap<ChatId, { chatId: ChatId; source: DirectArchiveSource }>,
        characterId: CharacterId,
        currentChatId: ChatId,
        currentHistory: readonly StoredMessage[],
        excluded: ReadonlySet<string>,
        currentTailMessages: number,
    ): void {
        if (currentTailMessages <= 0) return;
        const current = sources.get(currentChatId);
        if (!current) return;
        // The last decisions only (as many as the tail could hold, with room for ineligible ones): the tail is the last
        // entries of the union, so an older decision is never in it.
        const restraintLines = indexedTail(chatRecordDir(), currentChatId, currentTailMessages * NEIGHBOUR_READ_FACTOR, [UNSPOKEN_RECORD, ACTED_RECORD]);
        const restraints = [...this.entriesAt(currentChatId, characterId, restraintLines).values()];
        const all = restraints.length ? [...currentHistory, ...restraints].sort((a, b) => timestampMillis(a.timestamp) - timestampMillis(b.timestamp)) : [...currentHistory];
        const tail = all.filter((message) => messageEligible(current.source, characterId, message) && !excluded.has(message.id)).slice(-currentTailMessages);
        if (tail.length === 0) return;
        for (const message of tail) usedMessageIds.add(message.id);
        excerpts.push({ source: current.source, score: 1, reason: "current-tail", hitMessageId: tail.at(-1)?.id ?? null, messages: tail });
    }

    /**
     * v0.8.15.35: when Long-term Memory and Complete Memory are both on, Complete Memory carries the
     * original conversation of the recalled long-term memories, in the given order. A memory whose original messages are not
     * found (no source chat, a message missing, or not one this Character may remember) is returned in notFound, and the
     * caller gives it as before (its Long-term Memory text). An original that does not fit the budget whole is returned in
     * notFitted (it is not cut). The current chat tail (no live conversation) comes first, as in search().
     * v0.8.22.84 (Q39-A): a memory's original is the messages it cites as its evidence (until 0.8.22.83 everything from its
     * first to its last source message): all of them for a memory the Character tried to remember (`deliberateMemoryIds`), and
     * for one that came to mind by itself the ORIGINAL_EVIDENCE_SHOWN of them nearest to the conversation now (BM25 of the
     * query), in the conversation's order.
     *
     * v0.8.15.55: after the ranges, Complete Memory searches by itself as well, as in search()
     * (the query from the current conversation, BM25 over every chat this Character may remember), and the excerpts that
     * fit the remaining budget follow the ranges under the same header; a message already given (the live conversation,
     * the tail, a range) is not given again. So a conversation Long-term Memory did not extract (or recalled nothing of)
     * can still be found by its words. An excerpt that does not fit whole is left out (not cut), like a range.
     */
    async longMemorySources(input: LongMemorySourcesInput): Promise<LongMemorySourcesResult> {
        const excluded = input.excludeMessageIds ?? new Set<string>();
        // v0.8.15.39: no chat is read for the memories (their originals come from the transcripts).
        // v0.8.15.55: the chats are those of the search (their indexes), as in search().
        const sourceMessages = await this.searchableSources(input.characterId);
        const fill = new ArchiveFill(input.characterId, Math.max(0, Math.trunc(input.maxTokens)));
        const radius = Math.max(0, Math.min(4, Math.trunc(input.contextRadius ?? DEFAULT_CONTEXT_RADIUS)));
        const cueCount = this.giveCues(fill, input, sourceMessages, excluded, radius);
        const queryText = input.queryText?.trim() || queryFromHistory(input.currentHistory);
        // v0.8.19.1 Keyword Recall: the lines that hold a rare word of the message being answered get the budget first —
        //   1. as the original conversation of a recalled memory when one covers the line (its whole original, as before);
        //   2. else as the line with the messages around it;
        // then the other memories' originals, then the search of the conversation.
        const keywords = keywordTerms(input.keywordText ?? "", liveTexts(input.currentHistory, excluded)); // v0.8.19.33: the live lines out
        const keywordHits = keywords.length
            ? this.relevanceExcerpts(input.characterId, sourceMessages, keywords, excluded, new Set(fill.usedMessageIds), KEYWORD_MAX_EXCERPTS, radius, true)
            : [];
        const originals = new MemoryOriginals(input, excluded, fill, queryText);
        const hitIds = new Set(keywordHits.map((excerpt) => excerpt.hitMessageId).filter((id): id is string => Boolean(id)));
        for (const memory of input.memories) if (originals.covers(memory.id, hitIds)) originals.give(memory);
        const keywordCount = giveKeywordHits(fill, keywordHits, keywords);
        for (const memory of input.memories) if (!originals.covers(memory.id, hitIds)) originals.give(memory);
        // v0.8.15.55: the Character's own search, within what is left of the budget (the ranges and the tail are never
        // given again: their messages are in usedMessageIds).
        const relevanceCount = fill.left() ? this.giveRelevance(fill, input, sourceMessages, excluded, radius, queryText) : 0;
        return { ...fill.result(sourceMessages.size), ...originals.outcome(), relevanceCount, keywordCount, cueCount };
    }

    /** Where the Character's own words were said (v0.8.19.33: first), then the current chat tail (no live conversation). */
    private giveCues(fill: ArchiveFill, input: LongMemorySourcesInput, sourceMessages: SearchableSources, excluded: ReadonlySet<string>, radius: number): number {
        const tailMessages = Math.max(0, Math.min(16, Math.trunc(input.currentTailMessages ?? 0)));
        // v0.8.19.33 (why look through Long-term Memory and not in Complete Memory itself?): where the Character's own
        // words were said comes first, before the current tail and before any recalled memory's original
        const cueTerms = [...new Set((input.cueHits ?? []).flatMap((hit) => cueWordTerms(hit.cue)))];
        const cueExcerpts = this.cueExcerpts(input.characterId, sourceMessages, input.cueHits ?? [], excluded, fill.usedMessageIds, radius);
        const tail: DirectArchiveExcerpt[] = [];
        this.addCurrentTail(tail, fill.usedMessageIds, sourceMessages, input.characterId, input.currentChatId, input.currentHistory, excluded, tailMessages);
        let cueCount = 0;
        for (const excerpt of cueExcerpts) {
            // a tight budget keeps the hit itself (its neighbours go first; v0.8.19.35: then the hit is cut shorter around its words)
            const fitted = fitCueExcerpt(excerpt, input.characterId, cueTerms, fill.room());
            if (!fitted) continue;
            fill.put(fitted.block, { ...excerpt, messages: fitted.messages }, fitted.cost); cueCount += 1;
        }
        for (const excerpt of tail) fill.add(excerpt, []);
        return cueCount;
    }

    /** v0.8.15.55: the Character's own search of every chat it may remember, in the budget left. */
    private giveRelevance(fill: ArchiveFill, input: LongMemorySourcesInput, sourceMessages: SearchableSources, excluded: ReadonlySet<string>, radius: number, queryText: string): number {
        const maxRelevanceExcerpts = Math.max(0, Math.min(12, Math.trunc(input.maxRelevanceExcerpts ?? DEFAULT_MAX_RELEVANCE_EXCERPTS)));
        const terms = searchTerms(queryText);
        let count = 0;
        for (const excerpt of this.relevanceExcerpts(input.characterId, sourceMessages, terms, excluded, fill.usedMessageIds, maxRelevanceExcerpts, radius)) {
            if (fill.add(excerpt, terms)) count += 1;
        }
        return count;
    }

    /** search(): fit the excerpts to the budget (the first one trimmed from its oldest messages if it alone is too large). */
    private render(excerpts: DirectArchiveExcerpt[], sourceMessages: { readonly size: number }, input: { readonly characterId: CharacterId }, terms: readonly string[], maxTokens: number): DirectArchiveSearchResult {
        if (excerpts.length === 0) {
            return {
                content: null,
                excerptCount: 0,
                messageCount: 0,
                searchedChatCount: sourceMessages.size,
                matchedChatCount: 0,
                estimatedTokens: 0,
                excerpts: [],
            };
        }

        const header = archiveHeader();
        let usedTokens = estimateInputTokens(header) + 8;
        const rendered: string[] = [];
        const included: DirectArchiveExcerpt[] = [];
        for (const excerpt of excerpts) {
            if (excerpt.reason === "recall-cue") { // v0.8.19.35: every cue's hit is fitted (cut shorter), as in longMemorySources()
                const fitted = fitCueExcerpt(excerpt, input.characterId, terms, maxTokens - usedTokens);
                if (fitted) { rendered.push(fitted.block); included.push({ ...excerpt, messages: fitted.messages }); usedTokens += fitted.cost; }
                continue;
            }
            const block = formatExcerpt(excerpt, input.characterId, terms);
            const cost = estimateInputTokens(block) + 4;
            if (usedTokens + cost > maxTokens) {
                if (rendered.length > 0) continue;
                // Keep the highest-priority excerpt, trimming it from oldest messages first.
                const messages = [...excerpt.messages];
                while (messages.length > 1) {
                    messages.shift(); // v0.8.19.35: a recall cue's excerpt is fitted above (fitCueExcerpt)
                    const smaller = formatExcerpt({ ...excerpt, messages }, input.characterId, terms);
                    const smallerCost = estimateInputTokens(smaller) + 4;
                    if (usedTokens + smallerCost <= maxTokens) {
                        rendered.push(smaller);
                        included.push({ ...excerpt, messages });
                        usedTokens += smallerCost;
                        break;
                    }
                }
                continue;
            }
            rendered.push(block);
            included.push(excerpt);
            usedTokens += cost;
        }

        if (rendered.length === 0) {
            return {
                content: null,
                excerptCount: 0,
                messageCount: 0,
                searchedChatCount: sourceMessages.size,
                matchedChatCount: 0,
                estimatedTokens: 0,
                excerpts: [],
            };
        }
        const content = `${header}\n\n${rendered.join("\n\n")}`;
        return {
            content,
            excerptCount: included.length,
            messageCount: included.reduce((sum, excerpt) => sum + excerpt.messages.length, 0),
            searchedChatCount: sourceMessages.size,
            matchedChatCount: new Set(included.map((excerpt) => excerpt.source.chatId)).size,
            estimatedTokens: estimateInputTokens(content),
            excerpts: included,
        };
    }
}

export const DIRECT_ARCHIVE_DEFAULT_CURRENT_TAIL_MESSAGES = DEFAULT_CURRENT_TAIL_MESSAGES;
