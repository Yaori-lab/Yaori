/**
 * T290 (AI Model Activity's 2030s draws a call's input drawn in from where each part of its prompt comes from): the kinds of the
 * parts of a prompt, and what a call tells of them: for each part found in the prompt as sent, its kind, its estimated tokens (the
 * one estimate of call-progress.ts, through the model's ratio), how long ago it was (minutes; minus: how long until, an entry of
 * the schedule) and how relevant it was found (0 to 1), where the part has those. Never its text, a name or an ID: the texts stay
 * here, only to find them in the prompt and to estimate them. The rest of the prompt (the fixed rules, the image and link rules,
 * Speech Intent, the reply choices, the gestalt, the parts of a fit) is Other: the whole estimate less the kinds', so that they
 * always add up to it.
 */
import { clamp01 } from "./active-context-state.ts"; // R13: the one clamp of 0 to 1
import { recordsIn } from "./prompt-fit.ts";
import { wallTimeInstant } from "./time-zone.ts";
import { RECORD_CLOSE, RECORD_OPEN } from "./prompt-trust.ts";

/** The 14 kinds, as AI Model Activity's 2030s places them round the clock (its directions; AI Model Activity call-breath.ts BREATH_SOURCE_KINDS is the same list: R13, integration test r13-prompt-source-kinds). */
export const PROMPT_SOURCE_KINDS = [
    "Deliberation", "CharaCard", "Identity", "ActiveContext",
    "Conversation", "RecentEpisodic", "LongTerm", "DirectChatArchive",
    "SemanticK", "RAG", "Lorebook", "Attachment", "WebSearch",
    "Schedule",
] as const;
export type PromptSourceKind = typeof PROMPT_SOURCE_KINDS[number];

/** A detail of a part: its share of the part (weight), its time (epoch ms) and relevance, where it has them. */
export type PromptSourceItem = { weight: number; at?: number | null; relevance?: number | null };
/** A part of a prompt as it was made (in memory only): its text, and its items when it holds several (the entries of the schedule). */
export type PromptSource = { kind: PromptSourceKind; text: string; at?: number | null; relevance?: number | null; items?: readonly PromptSourceItem[] };
/** What is told of a part: nothing of its text. */
export type SourceShare = { kind: PromptSourceKind; estimatedTokens: number; minutes?: number; relevance?: number };
export type PromptShares = { sources: SourceShare[]; otherTokens: number };


/**
 * The shares of `total` (the estimate of the whole prompt) of the parts found in `prompt`: a part not in it (left out by a fit, or
 * made for another model of the route) is not counted. Their estimates are scaled down when they come to more than `total`, and
 * what is left is Other: the shares and Other always add up to `total`. The same kind, time and relevance are told once.
 */
export function promptShares(prompt: string, total: number, sources: readonly PromptSource[], tokensOf: (text: string) => number, now: number): PromptShares {
    const whole = Math.max(0, Math.trunc(total));
    const shares = mergedShares(partsFound(prompt, sources, tokensOf, now), whole);
    return { sources: shares, otherTokens: whole - shares.reduce((sum, share) => sum + share.estimatedTokens, 0) };
}

type RawShare = { kind: PromptSourceKind; tokens: number; minutes?: number; relevance?: number };
/**
 * The parts found in the prompt, each item with its share of its part's estimate. A69-02: each place of the prompt is counted
 * once: a part is found where the prompt holds its text and no part found before took that place (the longer parts first), so
 * that a text given by two parts (the same passage of two layers) or found inside a longer part is not counted twice; a text
 * the prompt holds twice is found twice.
 */
function partsFound(prompt: string, sources: readonly PromptSource[], tokensOf: (text: string) => number, now: number): RawShare[] {
    const raw: RawShare[] = [], taken: Array<[number, number]> = [];
    for (const source of [...sources].sort((a, b) => b.text.length - a.text.length)) {
        if (!source.text || !takePlace(prompt, source.text, taken)) continue;
        const tokens = tokensOf(source.text), items = source.items?.length ? source.items : [{ weight: 1, at: source.at, relevance: source.relevance }];
        const weights = items.reduce((sum, item) => sum + Math.max(0, item.weight), 0);
        for (const item of items) raw.push({ kind: source.kind, tokens: weights > 0 ? (tokens * Math.max(0, item.weight)) / weights : tokens / items.length, ...detailOf(item, now) });
    }
    return raw;
}
/** Where in `prompt` the text `text` is, at a place no part took (`taken`, the places taken: the one found is added); false: none. */
function takePlace(prompt: string, text: string, taken: Array<[number, number]>): boolean {
    for (let at = prompt.indexOf(text); at >= 0; at = prompt.indexOf(text, at + 1)) {
        const end = at + text.length;
        if (taken.some(([from, to]) => at < to && from < end)) continue;
        taken.push([at, end]);
        return true;
    }
    return false;
}
/** The shares as told: scaled down to `whole` when they come to more, the same kind, time and relevance once, whole tokens. */
function mergedShares(raw: readonly RawShare[], whole: number): SourceShare[] {
    const counted = raw.reduce((sum, item) => sum + item.tokens, 0), scale = counted > whole ? whole / counted : 1, merged = new Map<string, SourceShare>();
    for (const item of raw) {
        const key = [item.kind, item.minutes ?? "", item.relevance ?? ""].join("|"), share = merged.get(key);
        if (share) share.estimatedTokens += item.tokens * scale;
        else merged.set(key, { kind: item.kind, estimatedTokens: item.tokens * scale, ...(item.minutes !== undefined ? { minutes: item.minutes } : {}), ...(item.relevance !== undefined ? { relevance: item.relevance } : {}) });
    }
    return [...merged.values()].map((share) => ({ ...share, estimatedTokens: Math.floor(share.estimatedTokens) })).filter((share) => share.estimatedTokens > 0);
}

function detailOf(item: PromptSourceItem, now: number): { minutes?: number; relevance?: number } {
    return {
        ...(Number.isFinite(item.at) ? { minutes: Math.round((now - item.at!) / 60_000) } : {}),
        ...(Number.isFinite(item.relevance) ? { relevance: Math.round(clamp01(item.relevance!) * 100) / 100 } : {}),
    };
}

/** The time a record's header says (its first "YYYY/MM/DD HH:mm", prompt-trust.ts promptRecord, in the screen's zone); null: none. */
export function recordTime(record: string, timeZone: string): number | null {
    const header = record.startsWith(RECORD_OPEN) ? record.slice(0, record.indexOf(RECORD_CLOSE) + 1) : "";
    const found = header ? /(\d{4})\/(\d{2})\/(\d{2}) (\d{2}:\d{2})/u.exec(header) : null;
    return found ? wallTimeInstant(`${found[1]}-${found[2]}-${found[3]}`, found[4]!, timeZone) : null;
}

/** One part per record of a layer (its DATA blocks), each with its header's time and the relevance `relevanceOf` finds for it. */
export function recordSources(kind: PromptSourceKind, text: string | null | undefined, timeZone: string,
    detailOf: (record: string) => { kind?: PromptSourceKind; at?: number | null; relevance?: number | null } = () => ({})): PromptSource[] {
    return recordsIn(text).map((record) => {
        const detail = detailOf(record);
        return { kind: detail.kind ?? kind, text: record, at: detail.at ?? recordTime(record, timeZone), relevance: detail.relevance ?? null };
    });
}

/** A whole layer as one part (null or empty: none). */
export function wholeSource(kind: PromptSourceKind, text: string | null | undefined, at: number | null = null): PromptSource[] {
    return text ? [{ kind, text, at }] : [];
}
