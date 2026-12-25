import { createHash } from "node:crypto";
import { estimateInputTokens } from "./cognition-context.ts";
import { resolveCognitionProfile, type CognitionSource } from "./cognition.ts";
import { rankResearchActiveTopics, RESEARCH_ACTIVE_CONTEXT_TOP, type ResearchActiveContextSnapshot } from "./research-active-context.ts";
import { emptySemanticRecallResult, fitSemanticRecallResult } from "./semantic-knowledge-context.ts";
import type { SemanticKnowledgeRecallResult } from "./semantic-knowledge-recall.ts";
import type { AsyncSemanticRecall } from "./semantic-knowledge-workers.ts";
import type { StoredQueryVector } from "./query-embedding-cache.ts";

/** A derived reference view, NOT an episode, experience, activation or research task. */
export type RecentResearchRequest = {
    key: string;
    character: { id: string; sex?: string; memory?: string; reads?: string[]; live?: string[] };
    characterContext: string;
    topics: { key: string; text: string }[];
    maxTokens: number;
    retryRevision: number;
    /** v0.8.15.139: the topics' query vectors kept with the Active Context (not part of the key: the same request). */
    knownQueryVectors?: StoredQueryVector[];
};

export function planRecentResearchReferences(input: {
    character: CognitionSource & { id: string; memory?: string; reads?: string[]; live?: string[] };
    characterContext: string;
    attention: ResearchActiveContextSnapshot | null | undefined;
    knowledgeEpoch: number;
    maxTokens: number;
    retryRevision?: number;
    now?: Date;
    knownQueryVectors?: readonly StoredQueryVector[];
}): RecentResearchRequest | null {
    const profile = resolveCognitionProfile(input.character);
    // v0.8.15.18: Research results OFF (always for an AI) = nothing recalled, no Embedding-model call.
    if (!profile.semanticKnowledge || profile.activeChunks === 0
        || !Number.isFinite(input.maxTokens) || input.maxTokens <= 0) return null;
    // Retrieval of already acquired knowledge is NOT gated by the threshold for NEW study.
    const topics = rankResearchActiveTopics(input.character, input.attention, input.now ?? new Date())
        .filter((item) => item.activation > 0).slice(0, RESEARCH_ACTIVE_CONTEXT_TOP)
        .map(({ key, text }) => ({ key, text }));
    if (!topics.length) return null;
    const maxTokens = Math.min(6000, Math.floor(input.maxTokens));
    const character = { id: input.character.id, sex: input.character.sex, ...(input.character.memory ? { memory: input.character.memory } : {}),
        ...(input.character.reads ? { reads: input.character.reads } : {}), ...(input.character.live ? { live: input.character.live } : {}) }; // T132
    // Do not key on activation magnitude, wall clock or conversation sequence: sampling and
    // ordinary decay must not continually reread the DB or re-summarize conversations.
    const key = createHash("sha256").update(JSON.stringify([character, input.characterContext,
        profile.activeChunks, profile.episodicMemory, profile.longTermMemory,
        input.knowledgeEpoch, maxTokens, topics])).digest("hex");
    const texts = new Set(topics.map((topic) => topic.text.trim()));
    const known = (input.knownQueryVectors ?? []).filter((item) => texts.has(item.text.trim()));
    return { key, character, characterContext: input.characterContext, topics, maxTokens,
        retryRevision: input.retryRevision ?? 0, ...(known.length ? { knownQueryVectors: structuredClone(known) } : {}) };
}

const REFERENCE_NOTE = "# Active Context: attention-linked research references\n" +
    "- Acquired knowledge selected by this character's current attention; not a past conversation or autobiographical episode.\n";

/** Retain whole Claim/status/provenance blocks and count the reference boundary in the budget. */
export function fitRecentResearchReferences(result: SemanticKnowledgeRecallResult, maxTokens: number): SemanticKnowledgeRecallResult {
    const fitted = fitSemanticRecallResult(result, maxTokens - estimateInputTokens(REFERENCE_NOTE) - 8);
    if (!fitted.content) return fitted;
    const content = REFERENCE_NOTE + fitted.content;
    return { ...fitted, content, estimatedTokens: estimateInputTokens(content) };
}

/** Candidate-only Semantic projection for Unified Recall.
 * RecentResearch may remove duplicate Claim IDs, but it must never spend the query-specific
 * Semantic Recall token allowance or reduce its candidate pool before Unified Recall fitting.
 */
export function semanticCandidatesForUnifiedRecall(
    research: SemanticKnowledgeRecallResult | null | undefined,
    semantic: SemanticKnowledgeRecallResult | null | undefined,
): SemanticKnowledgeRecallResult | null {
    if (!semantic) return null;
    const researchIds = new Set((research?.claims ?? []).map((item) => item.claimId));
    const claims = semantic.claims.filter((item) => !researchIds.has(item.claimId));
    return { ...semantic, content: null, claims, recalledClaimCount: claims.length, estimatedTokens: 0 };
}

export async function readRecentResearchReferences(
    reader: AsyncSemanticRecall, request: RecentResearchRequest, current: () => boolean = () => true,
    /** v0.8.15.139: receives the topics' query vectors that were used (to be kept with the Active Context). */
    madeVectors: StoredQueryVector[] = [],
): Promise<SemanticKnowledgeRecallResult | null> {
    const claims: SemanticKnowledgeRecallResult["claims"] = [];
    const ids = new Set<string>();
    let candidateCount = 0;
    for (const topic of request.topics) {
        if (!current()) return null;
        const found = await reader.search({ character: request.character, history: [], queryText: topic.text,
            maxClaims: 8, maxTokens: request.maxTokens, characterContext: request.characterContext,
            ...(request.knownQueryVectors?.length ? { knownQueryVectors: request.knownQueryVectors } : {}), returnQueryVectors: true });
        if (!current()) return null;
        madeVectors.push(...(found.queryVectors ?? []));
        candidateCount = Math.max(candidateCount, found.candidateCount);
        for (const claim of found.claims) {
            if (ids.has(claim.claimId)) continue;
            ids.add(claim.claimId); claims.push(structuredClone(claim));
        }
    }
    // Priority is the actual attention rank; there is no domain-diversity quota.
    return fitRecentResearchReferences({ ...emptySemanticRecallResult(candidateCount), claims }, request.maxTokens);
}

type Entry = {
    ticket: number; wanted: string | null; pending: RecentResearchRequest | null;
    running: boolean; attempted: string | null;
    completed: { key: string; result: SemanticKnowledgeRecallResult } | null;
};

/** Owner-local RAM cache, sharing the existing read worker. No timer, writer, Web or LLM. */
export class RecentResearchMemory {
    private readonly owners = new Map<string, Entry>();
    private busy = 0;
    private stopped = false;
    private readonly reader: AsyncSemanticRecall;
    private readonly settled: () => void;
    /** v0.8.15.139: the query vectors of a completed read, to be kept with the Active Context. */
    private readonly keepVectors: (characterId: string, vectors: StoredQueryVector[]) => void;
    constructor(reader: AsyncSemanticRecall, settled: () => void = () => {}, keepVectors: (characterId: string, vectors: StoredQueryVector[]) => void = () => {}) {
        this.reader = reader; this.settled = settled; this.keepVectors = keepVectors;
    }

    update(request: RecentResearchRequest): void {
        if (this.stopped) return;
        let entry = this.owners.get(request.character.id);
        if (!entry) {
            entry = { ticket: 0, wanted: null, pending: null, running: false, attempted: null, completed: null };
            this.owners.set(request.character.id, entry);
        }
        const attempt = `${request.key}:${request.retryRevision}`;
        if (entry.wanted === request.key && (entry.running || entry.pending || entry.completed || entry.attempted === attempt)) return;
        entry.ticket++; entry.wanted = request.key; entry.completed = null;
        entry.pending = structuredClone(request);
        if (entry.running) return;
        entry.running = true; this.busy++;
        void this.run(entry);
    }

    clear(characterId: string): void {
        const entry = this.owners.get(characterId);
        if (!entry) return;
        entry.ticket++; entry.wanted = null; entry.pending = null; entry.completed = null; entry.attempted = null;
    }

    peek(request: RecentResearchRequest | null): SemanticKnowledgeRecallResult | null {
        if (!request) return null;
        const saved = this.owners.get(request.character.id)?.completed;
        return saved?.key === request.key ? structuredClone(saved.result) : null;
    }

    isIdle(): boolean { return this.busy === 0; }
    stop(): void {
        this.stopped = true;
        for (const id of this.owners.keys()) this.clear(id);
    }

    private async run(entry: Entry): Promise<void> {
        try {
            while (!this.stopped && entry.pending) {
                const request = entry.pending, ticket = entry.ticket;
                entry.pending = null;
                entry.attempted = `${request.key}:${request.retryRevision}`;
                const current = () => !this.stopped && entry.ticket === ticket && entry.wanted === request.key;
                try {
                    const made: StoredQueryVector[] = [];
                    const result = await readRecentResearchReferences(this.reader, request, current, made);
                    if (result && current()) {
                        entry.completed = { key: request.key, result };
                        if (made.length) {
                            try { this.keepVectors(request.character.id, made); }
                            catch (error) { console.warn(`[RecentResearch] ${request.character.id}: the query vectors could not be kept: ${String(error)}`); }
                        }
                        console.log(`[RecentResearch] ${request.character.id}: topics=${request.topics.length} recalled=${result.recalledClaimCount} tokens~${result.estimatedTokens}`);
                    }
                } catch (error) {
                    if (current()) console.warn(`[RecentResearch] ${request.character.id}: reference read failed; conversation memory retained: ${String(error)}`);
                }
            }
        } finally {
            entry.running = false; this.busy--; this.settled();
        }
    }
}

/** Pure projection. The existing semantic input allowance is shared, not doubled.
 * Research references never acquire sourceMessageIds, episode counts or attention keys.
 */
export function composeRecentResearchMemory(
    conversation: string | null, research: SemanticKnowledgeRecallResult | null,
    semantic: SemanticKnowledgeRecallResult | null, maxTokens: number,
): { content: string | null; research: SemanticKnowledgeRecallResult | null; semantic: SemanticKnowledgeRecallResult | null } {
    if (!research?.content) return { content: conversation, research: null, semantic };
    const fitted = fitRecentResearchReferences(research, maxTokens);
    if (!fitted.content) return { content: conversation, research: null, semantic };
    const ids = new Set(fitted.claims.map((item) => item.claimId));
    const remaining = semantic ? fitSemanticRecallResult({ ...semantic,
        claims: semantic.claims.filter((item) => !ids.has(item.claimId)) }, Math.max(0, maxTokens - fitted.estimatedTokens)) : null;
    return { content: [conversation, fitted.content].filter(Boolean).join("\n\n"), research: fitted, semantic: remaining };
}
