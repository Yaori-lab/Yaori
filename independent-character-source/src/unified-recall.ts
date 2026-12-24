import { CHARACTERS } from "./character.ts";
import { CHATS } from "./chats.ts"; // v0.8.22.98 (T34)
import { estimateInputTokens } from "./cognition-context.ts";
import type { LongTermMemorySearchResult } from "./long-term-memory-vector-search.ts";
import {
    emptySemanticRecallResult,
    formatSemanticRecallClaim,
} from "./semantic-knowledge-context.ts";
import type {
    SemanticKnowledgeRecallClaim,
    SemanticKnowledgeRecallResult,
} from "./semantic-knowledge-recall.ts";
import { formatPromptTimestampLocal } from "./storage.ts";
import type { CharacterId } from "./types.ts";
import { promptRecord, recordsBlock, type PromptRecord } from "./prompt-trust.ts";
import { memoryRecallWeights } from "./recall-firing.ts";
import { withEarlierViews, withEarlierViewsBelow } from "./memory-correction.ts"; // T35

export const UNIFIED_RECALL_MAX_ITEMS = 16;

export type UnifiedRecallSource = "long-memory" | "semantic-knowledge";

export type UnifiedRecallLongCandidate = {
    key: string;
    source: "long-memory";
    rankScore: number;
    text: string;
    memory: LongTermMemorySearchResult;
    /** v0.8.19.1 Keyword Recall: holds a rare word of the message being answered; given before every other candidate. */
    pinned?: true;
    /** 0.9.55.7 (A556-02): its original conversation is given in Complete Memory: its record says so in place of its text, above its earlier views (withOriginalsGiven). */
    originalGiven?: true;
};

export type UnifiedRecallSemanticCandidate = {
    key: string;
    source: "semantic-knowledge";
    rankScore: number;
    text: string;
    claim: SemanticKnowledgeRecallClaim;
    /** 0.9.18 (T217): a Claim its own research just added, or one it wanted to remember (Deliberate Recall); given before every other candidate. */
    pinned?: true;
};

export type UnifiedRecallCandidate = UnifiedRecallLongCandidate | UnifiedRecallSemanticCandidate;

export type UnifiedRecallResult = {
    characterId: CharacterId;
    queryText: string | null;
    /** Candidate count before cross-store deduplication. */
    candidateCount: number;
    /** Candidate count after exact normalized-text deduplication. */
    deduplicatedCandidateCount: number;
    selectedCandidateCount: number;
    estimatedTokens: number;
    content: string | null;
    /** Final source-neutral order. For an unfitted result this contains every deduplicated candidate. */
    candidates: UnifiedRecallCandidate[];
    /** Selected LongMemory projection, in final Unified Recall order relative to other LongMemory items. */
    longMemories: LongTermMemorySearchResult[];
    /** Selected Semantic Knowledge projection for archive footer/provenance consumers. */
    semanticKnowledge: SemanticKnowledgeRecallResult;
};

function clamp01(value: number | null | undefined, fallback = 0): number {
    if (value == null || !Number.isFinite(value)) return fallback;
    return Math.max(0, Math.min(1, value));
}

function longMemoryRankScore(memory: LongTermMemorySearchResult): number {
    return clamp01(memory.similarity) * 0.80
        + clamp01(memory.importance, 0.5) * 0.20;
}

/**
 * v0.8.19.1 (memories are not recalled): the long-term memories put together by rank (RRF: every one has its
 * rrfScore) keep that order here. Their `similarity` is the highest value of any list, and the lists do not share a scale
 * (a cosine of one Embedding model, of another, a sparse product, the share of matching trigrams of BM25: about 0.22 for one
 * matching trigram however rare), so ranking by it again undid the fusion: a memory only the keyword search found fell
 * behind every memory an Embedding model found. The place in the fused order is the relevance (1 for the first, falling to
 * 1/n), with the importance as before.
 * v0.8.19.230 (stage 3a: S2A): the fused order is that of each memory's fused score × (1 + its strength):
 * a memory that has taken part in the Character's replies more, and more spaced out, comes earlier (recall-firing-db.ts).
 * v0.8.19.231 (stage 3b): and × (1 − how much harder an inconvenient memory is to recall) (recall-firing.ts memoryRecallWeights).
 * T35 (0.9.55.6): and × how much of its place is left with time (a Human's and a Prosthetic's: × 0.99 a day since it was last renewed).
 * Only this order fades: the memories pinned first (what the Character tried to remember, the keyword recall) keep their places.
 */
function fusedRankScores(memories: readonly LongTermMemorySearchResult[], weights: ReadonlyMap<string, number>): Map<string, number> | null {
    if (memories.length === 0 || memories.some((memory) => memory.rrfScore == null)) return null;
    const ordered = memories.map((memory, index) => ({ memory, index }))
        .sort((a, b) => (weighted(b.memory, weights) - weighted(a.memory, weights)) || a.index - b.index);
    return new Map(ordered.map(({ memory }, place) => [memory.id,
        (1 - place / ordered.length) * 0.80 + clamp01(memory.importance, 0.5) * 0.20] as const));
}

/** v0.8.19.231: a memory's fused score × how readily the Character recalls it (1 when it has never fired and is not rated). */
function weighted(memory: LongTermMemorySearchResult, weights: ReadonlyMap<string, number>): number {
    return memory.rrfScore! * (weights.get(memory.id) ?? 1);
}

function pinnedFirst(a: UnifiedRecallCandidate, b: UnifiedRecallCandidate): number {
    return Number(b.pinned === true) - Number(a.pinned === true);
}

function normalizedRecallText(value: string): string {
    return Array.from(value.normalize("NFKC").toLowerCase())
        .filter((char) => /[\p{L}\p{N}]/u.test(char))
        .join("");
}

function betterDuplicate(a: UnifiedRecallCandidate, b: UnifiedRecallCandidate): UnifiedRecallCandidate {
    if (b.rankScore > a.rankScore) return b;
    if (b.rankScore < a.rankScore) return a;
    return b.key.localeCompare(a.key) < 0 ? b : a;
}

function rankOrder(a: UnifiedRecallCandidate, b: UnifiedRecallCandidate): number {
    return pinnedFirst(a, b) || b.rankScore - a.rankScore || a.key.localeCompare(b.key);
}

function unifiedHeader(): string {
    return [
        "# Unified Recall",
        // v0.8.15.37: how the stream is made is not told to the speaking model.
        "- EPISODIC items are stored conversation-derived memory records. Preserve speaker identity, time, pre-fork origin, and unresolved conflicts.",
        "- SEMANTIC items are learned reference Claims, not dialogue history or personal experience. Respect each Claim status, verification state, interpretation, and provenance.",
    ].join("\n");
}

function formatLongCandidate(candidate: UnifiedRecallLongCandidate, targetCharacterId: CharacterId): PromptRecord {
    const memory = candidate.memory;
    const occurred = memory.occurredAt ? formatPromptTimestampLocal(memory.occurredAt) : "unknown time";
    const inherited = memory.characterId !== targetCharacterId;
    const sourceName = inherited ? (CHARACTERS[memory.characterId]?.name ?? memory.characterId) : "";
    // v0.8.15.36: the rank score is not given to the speaking model; the order already shows it.
    const record = promptRecord([
        "EPISODIC", `confidence=${memory.confidence == null ? "unknown" : clamp01(memory.confidence).toFixed(2)}`, occurred,
        ...(inherited ? [`pre-fork-origin=${sourceName}`] : []), ...(memory.hasUnresolvedConflict ? ["unresolved-conflict"] : []),
        // v0.8.22.98 (T34, Q41-A): a memory the association brought, with the chat where its link was made (where it was heard of together)
        ...(memory.linkedIn ? [`linked-in=${CHATS[memory.linkedIn.chatId]?.title ?? memory.linkedIn.chatId} ${formatPromptTimestampLocal(memory.linkedIn.at)}`] : []),
        // 0.9.55.7 (A556-02): the original conversation stands for its text (a fact of where it is: R09)
        ...(candidate.originalGiven ? ["original-conversation-in-complete-memory"] : []),
    ], candidate.originalGiven ? "" : memory.memoryText);
    // T35: what it had understood before this memory replaced it, right under it (memory-correction.ts)
    return withEarlierViewsBelow(record, memory.earlierViews);
}

function formatSemanticCandidate(candidate: UnifiedRecallSemanticCandidate): PromptRecord {
    return promptRecord(["SEMANTIC"], formatSemanticRecallClaim(candidate.claim));
}

function formatCandidate(candidate: UnifiedRecallCandidate, targetCharacterId: CharacterId): PromptRecord {
    return candidate.source === "long-memory"
        ? formatLongCandidate(candidate, targetCharacterId)
        : formatSemanticCandidate(candidate);
}

/** What an item's block costs of the budget (its record as given). */
const costOf = (candidate: UnifiedRecallCandidate, characterId: CharacterId): number => estimateInputTokens(formatCandidate(candidate, characterId));

function emptyUnified(input: {
    characterId: CharacterId;
    queryText?: string | null;
    candidateCount?: number;
    deduplicatedCandidateCount?: number;
    candidates?: UnifiedRecallCandidate[];
}): UnifiedRecallResult {
    return {
        characterId: input.characterId,
        queryText: input.queryText?.trim() || null,
        candidateCount: input.candidateCount ?? 0,
        deduplicatedCandidateCount: input.deduplicatedCandidateCount ?? 0,
        selectedCandidateCount: 0,
        estimatedTokens: 0,
        content: null,
        candidates: input.candidates ?? [],
        longMemories: [],
        semanticKnowledge: emptySemanticRecallResult(input.candidateCount ?? 0),
    };
}

/**
 * Build the source-neutral final candidate order. Source adapters have already bounded their
 * search space; this is the only generation-facing cross-source ranking stage.
 */
export function rankUnifiedRecall(input: {
    characterId: CharacterId;
    queryText?: string | null;
    longMemories?: readonly LongTermMemorySearchResult[];
    semanticKnowledge?: SemanticKnowledgeRecallResult | null;
    /** T35: the time the memories' fading is reckoned at (now when not given). */
    now?: Date;
}): UnifiedRecallResult {
    const raw = unifiedCandidates(input);
    const candidates = deduplicatedCandidates(raw);
    return {
        ...emptyUnified({
            characterId: input.characterId,
            queryText: input.queryText,
            candidateCount: raw.length,
            deduplicatedCandidateCount: candidates.length,
            candidates,
        }),
        candidates,
        semanticKnowledge: input.semanticKnowledge
            ? { ...input.semanticKnowledge, content: null }
            : emptySemanticRecallResult(),
    };
}

/**
 * Both stores' candidates with their rank scores (v0.8.19.230: from rankUnifiedRecall; the long-term memories' fused order with the
 * Character's strengths of them).
 */
function unifiedCandidates(input: {
    characterId: CharacterId;
    longMemories?: readonly LongTermMemorySearchResult[];
    semanticKnowledge?: SemanticKnowledgeRecallResult | null;
    now?: Date;
}): UnifiedRecallCandidate[] {
    const raw: UnifiedRecallCandidate[] = [];
    const longMemories = input.longMemories ?? [];
    const fused = fusedRankScores(longMemories, memoryRecallWeights(input.characterId, longMemories, (input.now ?? new Date()).getTime()));
    for (const memory of longMemories) {
        raw.push({
            key: `long:${memory.id}`,
            source: "long-memory",
            rankScore: fused?.get(memory.id) ?? longMemoryRankScore(memory),
            text: memory.memoryText,
            memory,
        });
    }
    for (const claim of input.semanticKnowledge?.claims ?? []) {
        raw.push({
            key: `semantic:${claim.claimId}`,
            source: "semantic-knowledge",
            rankScore: clamp01(claim.rankScore ?? claim.score),
            text: claim.claimText,
            claim,
        });
    }
    return raw;
}

/** One candidate for each text (the better of those with the same), in rank order (v0.8.19.230: from rankUnifiedRecall). */
function deduplicatedCandidates(raw: readonly UnifiedRecallCandidate[]): UnifiedRecallCandidate[] {
    const byText = new Map<string, UnifiedRecallCandidate>();
    const noTextKey = new Map<string, UnifiedRecallCandidate>();
    for (const candidate of raw) {
        const normalized = normalizedRecallText(candidate.text);
        if (!normalized) {
            const prior = noTextKey.get(candidate.key);
            noTextKey.set(candidate.key, prior ? betterDuplicate(prior, candidate) : candidate);
            continue;
        }
        const prior = byText.get(normalized);
        byText.set(normalized, prior ? betterDuplicate(prior, candidate) : candidate);
    }
    return [...byText.values(), ...noTextKey.values()].sort(rankOrder);
}

/**
 * v0.8.19.1 Keyword Recall (a memory is recalled when its keyword is typed, however short the keyword and however old the memory):
 * the long-term memories that hold a rare word of the message being answered (cognition-lanes.ts keywordMemories) are put
 * into the candidates as pinned: they come first, are selected before the balance between the two stores, and are shown
 * first. A memory already among the candidates becomes the pinned one (never twice). `result` null: no recall has completed
 * yet for this chat; the pinned memories are then the whole result.
 */
export function withPinnedLongMemories(result: UnifiedRecallResult | null, characterId: CharacterId, memories: readonly LongTermMemorySearchResult[]): UnifiedRecallResult | null {
    if (memories.length === 0) return result;
    const base = result ?? rankUnifiedRecall({ characterId });
    const pinned: UnifiedRecallLongCandidate[] = [];
    const keys = new Set<string>(), texts = new Set<string>();
    for (const [index, memory] of memories.entries()) {
        const key = `long:${memory.id}`, text = normalizedRecallText(memory.memoryText);
        if (keys.has(key) || (text && texts.has(text))) continue;
        keys.add(key); if (text) texts.add(text);
        // in the order given (the best first); the score only keeps that order among the pinned
        pinned.push({ key, source: "long-memory", rankScore: 1 - index / (memories.length * 1000), text: memory.memoryText, memory, pinned: true });
    }
    const others = base.candidates.filter((candidate) => !keys.has(candidate.key) && !(texts.has(normalizedRecallText(candidate.text))));
    const candidates = [...pinned, ...others].sort(rankOrder);
    return { ...base, candidateCount: base.candidateCount + pinned.length, deduplicatedCandidateCount: candidates.length, candidates };
}

/**
 * 0.9.18 (T217, G1 and G3): the Claims of its research memory that are put first, in the order given, before the pinned memories: those
 * its own research just added when it speaks of its own accord after it (with their status, basis, sources and its interpretation, as
 * any recalled Claim), and those it wanted to remember (Deliberate Recall). A Claim already among the candidates becomes the pinned one
 * (never twice). They are fitted into the budget as whole items like every other (R15): one that does not fit is left out, never cut.
 */
export function withPinnedClaims(result: UnifiedRecallResult | null, characterId: CharacterId, claims: readonly SemanticKnowledgeRecallClaim[]): UnifiedRecallResult | null {
    const unique = [...new Map(claims.map((claim) => [claim.claimId, claim])).values()];
    if (unique.length === 0) return result;
    const base = result ?? rankUnifiedRecall({ characterId });
    // the score only keeps the given order, above the pinned memories (1 and below)
    const pinned: UnifiedRecallSemanticCandidate[] = unique.map((claim, index) => ({ key: `semantic:${claim.claimId}`, source: "semantic-knowledge",
        rankScore: 2 - index / unique.length, text: claim.claimText, claim, pinned: true }));
    const keys = new Set(pinned.map((candidate) => candidate.key));
    const candidates = [...pinned, ...base.candidates.filter((candidate) => !keys.has(candidate.key))].sort(rankOrder);
    return { ...base, candidateCount: base.candidateCount + pinned.length, deduplicatedCandidateCount: candidates.length, candidates };
}

/**
 * T35: the long-term memories among the candidates, each with its earlier views (what the Character had understood before it
 * replaced them), before the budget is fitted, so each item's cost holds them.
 */
export function withCorrectionHistory(result: UnifiedRecallResult): UnifiedRecallResult {
    const longs = result.candidates.flatMap((candidate) => candidate.source === "long-memory" ? [candidate.memory] : []);
    if (longs.length === 0) return result;
    const withViews = new Map(withEarlierViews(longs, result.characterId).map((memory) => [`${memory.characterId}\n${memory.id}`, memory] as const));
    const candidates = result.candidates.map((candidate) => candidate.source === "long-memory"
        ? { ...candidate, memory: withViews.get(`${candidate.memory.characterId}\n${candidate.memory.id}`) ?? candidate.memory }
        : candidate);
    return { ...result, candidates };
}

/** T54 (from fitUnifiedRecallResult): the result that recalls nothing (no budget, no candidate, or no candidate fits). */
function unfittedResult(result: UnifiedRecallResult): UnifiedRecallResult {
    return emptyUnified({
        characterId: result.characterId,
        queryText: result.queryText,
        candidateCount: result.candidateCount,
        deduplicatedCandidateCount: result.deduplicatedCandidateCount,
        candidates: result.candidates,
    });
}

/** T54 (from fitUnifiedRecallResult): the items chosen so far, within the item limit and the token budget. */
interface RecallSelection {
    readonly selected: UnifiedRecallCandidate[];
    readonly attemptedKeys: Set<string>;
    readonly selectedBySource: Record<UnifiedRecallSource, number>;
    readonly itemLimit: number;
    /** Tries a candidate once: chosen when the item limit has room and its whole block fits the budget left. */
    trySelect(candidate: UnifiedRecallCandidate): boolean;
}

/** T54 (from fitUnifiedRecallResult): an empty selection whose budget already holds the header. */
function recallSelection(characterId: CharacterId, header: string, maxTokens: number, itemLimit: number): RecallSelection {
    let used = estimateInputTokens(header) + 8;
    const selected: UnifiedRecallCandidate[] = [];
    const attemptedKeys = new Set<string>();
    const selectedBySource: Record<UnifiedRecallSource, number> = {
        "long-memory": 0,
        "semantic-knowledge": 0,
    };
    const trySelect = (candidate: UnifiedRecallCandidate): boolean => {
        if (selected.length >= itemLimit || attemptedKeys.has(candidate.key)) return false;
        attemptedKeys.add(candidate.key);
        const cost = costOf(candidate, characterId) + 4;
        if (used + cost > maxTokens) return false;
        selected.push(candidate);
        selectedBySource[candidate.source] += 1;
        used += cost;
        return true;
    };
    return { selected, attemptedKeys, selectedBySource, itemLimit, trySelect };
}

/** T54 (from fitUnifiedRecallResult): up to balancedTarget items of each store, so neither store takes every slot. */
function selectBalanced(selection: RecallSelection, candidates: readonly UnifiedRecallCandidate[], balancedTarget: number): void {
    const longCandidates = candidates.filter((candidate) => candidate.source === "long-memory");
    const semanticCandidates = candidates.filter((candidate) => candidate.source === "semantic-knowledge");

    // Give both stores equal access to the token budget instead of allowing the globally
    // higher-scoring store to consume every slot before the other store is considered.
    for (let i = 0; i < balancedTarget && selection.selected.length < selection.itemLimit; i += 1) {
        const pair = [longCandidates[i], semanticCandidates[i]]
            .filter((candidate): candidate is UnifiedRecallCandidate => candidate != null)
            .sort(rankOrder);
        for (const candidate of pair) selection.trySelect(candidate);
    }

    // If a large primary item did not fit, try lower-ranked items from the same source so
    // the 50:50 target can still be met when smaller candidates fit the remaining budget.
    for (const candidate of candidates) {
        if (selection.selected.length >= selection.itemLimit) break;
        if (selection.attemptedKeys.has(candidate.key)) continue;
        if (selection.selectedBySource[candidate.source] >= balancedTarget) continue;
        selection.trySelect(candidate);
    }
}

/** T54 (from fitUnifiedRecallResult): the slots still free, filled by the shared rank. */
function selectBackfill(selection: RecallSelection, candidates: readonly UnifiedRecallCandidate[]): void {
    // A missing/short source, an odd maxItems value, or token-fit rejection must not waste
    // otherwise usable Recall capacity. Backfill the remaining slots by the shared rank.
    for (const candidate of candidates) {
        if (selection.selected.length >= selection.itemLimit) break;
        if (selection.attemptedKeys.has(candidate.key)) continue;
        selection.trySelect(candidate);
    }
}

/** T54 (from fitUnifiedRecallResult): the fitted result of the chosen items, rendered in shared rank order. */
function fittedResult(result: UnifiedRecallResult, header: string, chosen: readonly UnifiedRecallCandidate[]): UnifiedRecallResult {
    const selected = [...chosen].sort(rankOrder);
    const blocks = selected.map((candidate) => formatCandidate(candidate, result.characterId));
    const longMemories = selected.flatMap((candidate) => candidate.source === "long-memory" ? [candidate.memory] : []);
    const semanticClaims = selected.flatMap((candidate) => candidate.source === "semantic-knowledge" ? [candidate.claim] : []);
    const content = `${header}\n\n${recordsBlock("unified-recall", blocks)}`;
    const semanticKnowledge: SemanticKnowledgeRecallResult = {
        content: null,
        candidateCount: result.semanticKnowledge.candidateCount || semanticClaims.length,
        recalledClaimCount: semanticClaims.length,
        estimatedTokens: 0,
        claims: semanticClaims,
    };
    return {
        ...result,
        content,
        candidates: result.candidates,
        selectedCandidateCount: selected.length,
        estimatedTokens: estimateInputTokens(content),
        longMemories,
        semanticKnowledge,
    };
}

/** Select a source-balanced subset, fit whole items to the token budget, then render in shared rank order. */
export function fitUnifiedRecallResult(
    result: UnifiedRecallResult,
    maxTokens: number,
    maxItems = UNIFIED_RECALL_MAX_ITEMS,
): UnifiedRecallResult {
    if (!Number.isFinite(maxTokens) || maxTokens <= 0 || result.candidates.length === 0) return unfittedResult(result);
    const header = unifiedHeader();
    const itemLimit = Math.max(1, Math.trunc(maxItems));
    const balancedTarget = Math.floor(itemLimit / 2);
    const selection = recallSelection(result.characterId, header, maxTokens, itemLimit);

    // v0.8.19.1 Keyword Recall: the pinned memories first (they hold a word of the message being answered). 0.9.18 (T217): and the pinned Claims.
    for (const candidate of result.candidates) if (candidate.pinned) selection.trySelect(candidate);

    if (balancedTarget > 0) selectBalanced(selection, result.candidates, balancedTarget);

    selectBackfill(selection, result.candidates);

    if (selection.selected.length === 0) return unfittedResult(result);
    return fittedResult(result, header, selection.selected);
}

/**
 * v0.8.15.36: a fitted result without the long-term memories that Active Context shows. The remaining items keep their order;
 * nothing new is selected. From v0.8.15.35 to 0.9.55.6 it also took out whole the memories whose original conversation Complete
 * Memory gives (direct-chat-archive.ts longMemorySources), their earlier views with them; from 0.9.55.7 those go through
 * withOriginalsGiven (below).
 */
export function withoutLongMemories(fitted: UnifiedRecallResult, removedIds: ReadonlySet<string>): UnifiedRecallResult {
    if (removedIds.size === 0 || !fitted.content) return fitted;
    return reRendered(fitted, (candidate) => (candidate.source === "long-memory" && removedIds.has(candidate.memory.id) ? null : candidate));
}

/**
 * 0.9.55.7 (the audit of 0.9.55.6, A556-02: a memory given as its original conversation left Unified Recall whole, and what the
 * Character had understood before it, with what came of what it expected then, reached the model nowhere): of the long-term memories
 * whose original conversation Complete Memory gives, only the text of the summary is replaced. One with earlier views stays, its
 * record saying that its original conversation is in Complete Memory in place of its text, with its earlier views and what was
 * expected on them below it as before; one without leaves. A summary shorter than that mark stays as it is (the result never grows
 * past the budget it was fitted to).
 */
export function withOriginalsGiven(fitted: UnifiedRecallResult, givenIds: ReadonlySet<string>): UnifiedRecallResult {
    if (givenIds.size === 0 || !fitted.content) return fitted;
    return reRendered(fitted, (candidate) => {
        if (candidate.source !== "long-memory" || !givenIds.has(candidate.memory.id)) return candidate;
        if (!candidate.memory.earlierViews?.length) return null;
        const marked: UnifiedRecallLongCandidate = { ...candidate, originalGiven: true };
        return costOf(marked, fitted.characterId) <= costOf(candidate, fitted.characterId) ? marked : candidate;
    });
}

/**
 * The items of a fitted result, each kept as it is, given as `kept` answers, or left out (null); in their order, nothing new selected.
 * The audit of 0.9.55.7 (A557-02: withoutLongMemories after withOriginalsGiven drew the items again from the candidates as they were
 * fitted, and the summary whose original conversation Complete Memory gives came back without its mark): an item `kept` gives
 * otherwise stays so in the result's candidates, so that what is done after it (another memory left out) starts from it.
 */
function reRendered(fitted: UnifiedRecallResult, kept: (candidate: UnifiedRecallCandidate) => UnifiedRecallCandidate | null): UnifiedRecallResult {
    const chosen = new Set([
        ...fitted.longMemories.map((memory) => `long:${memory.id}`),
        ...fitted.semanticKnowledge.claims.map((claim) => `semantic:${claim.claimId}`),
    ]);
    const given = new Map(fitted.candidates.filter((candidate) => chosen.has(candidate.key)).map((candidate) => [candidate.key, kept(candidate)] as const));
    const candidates = fitted.candidates.map((candidate) => given.get(candidate.key) ?? candidate);
    const selected = [...given.values()].flatMap((one) => one ? [one] : []).sort(rankOrder);
    const left = new Set(selected.map((candidate) => candidate.key));
    const longMemories = fitted.longMemories.filter((memory) => left.has(`long:${memory.id}`));
    if (selected.length === 0) return { ...fitted, content: null, selectedCandidateCount: 0, estimatedTokens: 0, candidates, longMemories };
    const content = `${unifiedHeader()}\n\n${recordsBlock("unified-recall", selected.map((candidate) => formatCandidate(candidate, fitted.characterId)))}`;
    return { ...fitted, content, selectedCandidateCount: selected.length, estimatedTokens: estimateInputTokens(content), candidates, longMemories };
}
