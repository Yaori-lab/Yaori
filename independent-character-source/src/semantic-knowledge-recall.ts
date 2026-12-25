import { withinRecallFloor } from "./recall-floor.ts";
import { fusedShare, reciprocalRankFusion } from "./rank-fusion.ts";
import { cachedSparseRanking, createSparseEmbeddingClients, decodeSparseOfRow, embedSparseQueries, rankStoredByKey, sparseKeyFloor, sparseKeyScope, sparseKeysOf, sparseRankingKey, sparseSlot, type SparseQuery } from "./sparse-embedding.ts";
import { existsSync } from "node:fs";
import { storedWebArchiveUrls } from "./semantic-knowledge-evidence.ts";
import { emptySemanticRecallResult as emptyResult, fitSemanticRecallResultWithTrace, type SemanticRecallFitDecision, type SemanticRecallFitOutcome } from "./semantic-knowledge-context.ts";
import {
    DEFAULT_SEMANTIC_KNOWLEDGE_DIR,
    SemanticKnowledgeDatabase,
    semanticKnowledgeEligible,
    semanticKnowledgeDbPath,
    type ClaimVerificationSummary,
    type KnowledgeClaimRecord,
    type KnowledgeClaimRevisionRecord,
    type KnowledgeClaimStatus,
    type KnowledgeInterpretationRevisionRecord,
    type KnowledgeSourceRecord,
    type SemanticEmbeddedClaim,
    type SemanticKnowledgeCharacter,
} from "./semantic-knowledge-db.ts";
import { createSemanticKnowledgeAdditionalEmbeddingClients, createSemanticKnowledgeEmbeddingClient, semanticEmbeddingSlot, type EmbeddingClient } from "./semantic-knowledge-embedding.ts";
import { SemanticKnowledgeVectorSearch, type SemanticKnowledgeEmbeddedQuery } from "./semantic-knowledge-vector-search.ts";
import { seedQueryVectors, storedQueryVector, storedSparseQueryOf, type StoredQueryVector } from "./query-embedding-cache.ts";
import { storedMessageContentForModel } from "./storage.ts";
import { semanticInterpretationProfileHash } from "./semantic-knowledge-interpretation.ts";
import type { StoredMessage } from "./types.ts";

const MAX_QUERY_CHARS = 6000;
const MAX_QUERY_TERMS = 64;
const MAX_FTS_RECALL_CANDIDATES = 512;
const MAX_VECTOR_RECALL_CANDIDATES = 512;
const MAX_FALLBACK_RECALL_CANDIDATES = 5000;
const DEFAULT_MAX_RECALL_CLAIMS = 8;
const MAX_PROVENANCE_SOURCES = 6;
// v0.8.15.142: a claim is in BM25's list when it shares a word (3 characters) or more with the
// query (a score above 0; one word already gives 0.22, the floor of before); each Embedding model's list is cut by that
// model's floor (recall-floor.ts); the lists are put together by rank (rank-fusion.ts).
const MAX_DIAGNOSTIC_CANDIDATES = 64;

export type SemanticRecallMatchBasis = "current" | "context";

export type SemanticKnowledgeRecallClaim = {
    claimId: string;
    status: Exclude<KnowledgeClaimStatus, "retracted" | "superseded">;
    claimText: string;
    /** Relevance within the query source that admitted this Claim. */
    score: number;
    /** Primary-current-question relevance before priority tiering. */
    currentQueryScore?: number;
    /** Background-context relevance before priority tiering. */
    contextQueryScore?: number;
    /** Effective priority score used by Unified Recall. */
    rankScore?: number;
    /** Which query source admitted this Claim. */
    matchBasis?: SemanticRecallMatchBasis;
    verification: ClaimVerificationSummary;
    interpretation: KnowledgeInterpretationRevisionRecord | null;
    sources: KnowledgeSourceRecord[];
};

export type SemanticRecallCandidateDiagnostic = {
    rank: number;
    claimId: string;
    claimText: string;
    currentQueryScore: number;
    contextQueryScore: number;
    score: number;
    rankScore: number;
    matchBasis: SemanticRecallMatchBasis;
    outcome: SemanticRecallFitOutcome;
};

export type SemanticRecallDiagnostics = {
    mode: "legacy" | "split";
    currentQueryText: string;
    contextQueryText: string;
    eligibleCount: number;
    shownCount: number;
    omittedCount: number;
    candidates: SemanticRecallCandidateDiagnostic[];
};

export type SemanticKnowledgeRecallResult = {
    content: string | null;
    candidateCount: number;
    recalledClaimCount: number;
    estimatedTokens: number;
    claims: SemanticKnowledgeRecallClaim[];
    diagnostics?: SemanticRecallDiagnostics;
    /** v0.8.15.139: the query's vectors (asked for with `returnQueryVectors`), kept with the Active Context. */
    queryVectors?: StoredQueryVector[];
};

/** v0.8.15.149 (E148-04): the lexical scores it kept until 148.1 were never read since the lists are fused by rank (142). */
type RecallCandidate = {
    claim: KnowledgeClaimRecord;
    currentRevision: KnowledgeClaimRevisionRecord;
};

/** v0.8.15.142: one list of a query (BM25's or an Embedding model's), best first, each with its own score. */
type ClaimList = Array<{ claimId: string; score: number }>;

function compactSearchText(value: string): string {
    return Array.from(value.normalize("NFKC").toLowerCase())
        .filter((char) => /[\p{L}\p{N}]/u.test(char))
        .join("");
}

function boundedQueryText(value: string | null | undefined): string {
    const trimmed = value?.trim() ?? "";
    if (!trimmed) return "";
    const chars = Array.from(trimmed);
    return chars.length <= MAX_QUERY_CHARS ? trimmed : chars.slice(-MAX_QUERY_CHARS).join("");
}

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

function lexicalScore(terms: readonly string[], value: string): number {
    if (terms.length === 0) return 0;
    const compact = compactSearchText(value);
    if (!compact) return 0;
    let matches = 0;
    for (const term of terms) if (compact.includes(term)) matches += 1;
    if (matches === 0) return 0;
    return 1 - Math.exp(-matches / 4);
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

function boundedSimilarity(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(1, value));
}

function emptyCandidate(claim: KnowledgeClaimRecord, currentRevision: KnowledgeClaimRevisionRecord): RecallCandidate {
    return { claim, currentRevision };
}

/** v0.8.15.142: a query's lists put together: each claim's fused share (0 to 1) and the highest score it got in them. */
function fuseClaimLists(lists: readonly ClaimList[]): Map<string, { share: number; score: number }> {
    const used = lists.filter((list) => list.length > 0);
    const best = new Map<string, number>();
    for (const list of used) for (const item of list) best.set(item.claimId, Math.max(best.get(item.claimId) ?? 0, item.score));
    return new Map(reciprocalRankFusion(used, (item) => item.claimId)
        .map(({ key, score }) => [key, { share: fusedShare(score, used.length), score: best.get(key) ?? 0 }]));
}

/** T132: the recalled Claims known in the memories the persona unit in front reads (SemanticKnowledgeCharacter reads, else memory), in their order. */
function ofMemory<T extends { claimId: string }>(db: SemanticKnowledgeDatabase, claims: T[], character: SemanticKnowledgeCharacter): T[] {
    const kept = db.claimIdsOfMemory(claims.map((claim) => claim.claimId), character.reads ?? character.memory, character.live);
    return claims.filter((claim) => kept.has(claim.claimId));
}

export type SemanticRecallSearchInput = {
    character: SemanticKnowledgeCharacter;
    history: readonly StoredMessage[];
    /** Legacy one-piece query. Callers that do not opt into split retrieval retain prior behavior. */
    queryText?: string;
    /** Current USER question/utterance. When supplied with contextQueryText it receives strict first-tier priority. */
    currentQueryText?: string | null;
    /** Recent conversation and recall-purpose background used only to backfill Primary misses/shortfall. */
    contextQueryText?: string | null;
    maxClaims?: number;
    maxTokens: number;
    characterContext?: string;
    /** v0.8.15.139: query vectors kept from before (used, not asked for again), and whether to return the ones used. */
    knownQueryVectors?: readonly StoredQueryVector[];
    returnQueryVectors?: boolean;
    /**
     * 0.9.18 (T217, G1): the Claims asked for by their IDs (those its own research just added), in that order, instead of a search
     * (no query, no Embedding call). Each is given as a recalled Claim is (status, basis, sources, interpretation); one withdrawn or
     * gone is not. They are fitted into maxTokens as whole Claims; their number is not limited.
     */
    claimIds?: readonly string[];
};

/** The two queries of a search: split (current question and background) or legacy (one query, as the current one). */
type RecallQueries = {
    splitMode: boolean;
    /** The text the current query's vectors are kept under (the legacy query unbounded, as before). */
    keptQueryText: string;
    currentQueryText: string;
    contextQueryText: string;
};

/** Each query's dense embedding (null when none) and its sparse models' weights. */
type EmbeddedRecallQueries = {
    current: SemanticKnowledgeEmbeddedQuery | null;
    context: SemanticKnowledgeEmbeddedQuery | null;
    currentSparse: SparseQuery[];
    contextSparse: SparseQuery[];
};

type FusedClaims = Map<string, { share: number; score: number }>;

type DecodedClaim = { row: SemanticEmbeddedClaim; weights: ReturnType<typeof decodeSparseOfRow> };

function recallQueries(input: SemanticRecallSearchInput): RecallQueries | null {
    const splitMode = input.currentQueryText !== undefined || input.contextQueryText !== undefined;
    const legacyQuery = input.queryText !== undefined ? input.queryText.trim() : queryFromHistory(input.history);
    const currentQueryText = boundedQueryText(splitMode ? input.currentQueryText : legacyQuery);
    const contextQueryText = boundedQueryText(splitMode ? input.contextQueryText : "");
    if (!currentQueryText && !contextQueryText) return null;
    return { splitMode, keptQueryText: splitMode ? currentQueryText : legacyQuery, currentQueryText, contextQueryText };
}

/** The profile an interpretation must have been made of to be shown (none given: any). */
function expectedInterpretationProfileHash(characterContext: string | undefined): string | null {
    return characterContext?.trim() ? semanticInterpretationProfileHash(characterContext) : null;
}

/** How many claims a search may recall (1 to 16). */
function recallClaimLimit(maxClaims: number | undefined): number {
    return Math.max(1, Math.min(16, Math.trunc(maxClaims ?? DEFAULT_MAX_RECALL_CLAIMS)));
}

/** Query vectors kept from before are given to every model in use, so they are used and not asked for again. */
function seedKnownQueryVectors(knownQueryVectors: readonly StoredQueryVector[], vectorSearch: SemanticKnowledgeVectorSearch, sparseClients: readonly EmbeddingClient[]): void {
    const known = knownQueryVectors.map((item) => ({ ...item, text: boundedQueryText(item.text) }));
    for (const client of [vectorSearch.client, ...vectorSearch.additionalClients]) {
        // Kept under the topic's own text; the query sent is that text bounded (boundedQueryText).
        if (client.enabled()) seedQueryVectors(client, semanticEmbeddingSlot(client), known);
    }
    // v0.8.15.144 (E1431-01): the sparse models' query weights are kept with the Active Context too.
    for (const client of sparseClients) if (client.enabled()) seedQueryVectors(client, sparseSlot(client), known);
}

/** Both queries' dense embeddings; a failure leaves recall to the lexical and sparse lists. */
async function denseRecallQueries(vectorSearch: SemanticKnowledgeVectorSearch, texts: readonly string[]): Promise<Array<SemanticKnowledgeEmbeddedQuery | null>> {
    try {
        return await vectorSearch.embedQueries(texts);
    } catch (error) {
        console.warn(`[SemanticKnowledge] query embedding failed; using FTS recall: ${error instanceof Error ? error.message : String(error)}`);
        return [null, null];
    }
}

async function embedRecallQueries(db: SemanticKnowledgeDatabase, vectorSearch: SemanticKnowledgeVectorSearch, sparseClients: readonly EmbeddingClient[],
    characterId: string, queries: RecallQueries): Promise<EmbeddedRecallQueries> {
    const texts = [queries.currentQueryText, queries.contextQueryText];
    // v0.8.15.143: the sparse models make each query's weights at the same time (a failure leaves only that model out).
    // v0.8.15.144 (E1431-01 / E1431-02): both queries in one call (the same text once; query-embedding-cache.ts), and not
    // a model no claim has the weights of yet.
    const sparsePurpose = { characterId, purpose: "semantic_recall_query_embedding" as const };
    const sparseQueries = embedSparseQueries(sparseClients, texts, sparsePurpose, (client) => db.claimEmbeddingCount(sparseSlot(client)) > 0);
    const [current, context] = await denseRecallQueries(vectorSearch, texts);
    const [currentSparse, contextSparse] = await sparseQueries;
    return { current, context, currentSparse, contextSparse };
}

/** The current query's vectors to keep with the Active Context: the dense ones (with alternates), then the sparse ones. */
function keptQueryVectors(text: string, embedded: EmbeddedRecallQueries): StoredQueryVector[] {
    const dense = embedded.current
        ? [embedded.current, ...(embedded.current.alternates ?? [])].map((query) => storedQueryVector(text, query, query.vector))
        : [];
    return [...dense, ...embedded.currentSparse.map((query) => storedSparseQueryOf(text, query))]; // v0.8.15.144; v0.8.19.191: with its dense vector
}

/** The claims a search may recall, gathered from each list (BM25's, each Embedding model's, each sparse model's). */
class RecallCandidatePool {
    readonly candidates = new Map<string, RecallCandidate>();
    private readonly db: SemanticKnowledgeDatabase;
    private readonly vectorSearch: SemanticKnowledgeVectorSearch;
    /** v0.8.15.149 (E148-02): a model's stored weights are read and decoded once for both queries of this search. */
    private readonly decodedClaims = new Map<string, DecodedClaim[]>();

    constructor(db: SemanticKnowledgeDatabase, vectorSearch: SemanticKnowledgeVectorSearch) {
        this.db = db;
        this.vectorSearch = vectorSearch;
    }

    /**
     * BM25's list of a query (v0.8.15.144, SA1431-02 of the static analysis of v0.8.15.143.1): in the order the
     * index gives (bm25 of FTS5), the claims sharing a word or more. Until 143.1 the list was sorted again by the
     * count of matching trigrams, which put a claim matching many common trigrams over the index's best match.
     * The count (lexicalScore) stays as the claim's relevance number and, without FTS, as the order of the scan.
     */
    lexicalList(terms: readonly string[]): ClaimList {
        if (terms.length === 0) return [];
        const indexedCandidates = this.db.recallableClaimCandidatesByTerms(terms, MAX_FTS_RECALL_CANDIDATES);
        const lexicalCandidates = indexedCandidates ?? this.db.listRecallableClaims(MAX_FALLBACK_RECALL_CANDIDATES);
        const scored: Array<{ claimId: string; score: number; index: number }> = [];
        lexicalCandidates.forEach((entry, index) => {
            const candidate = this.candidates.get(entry.claim.id) ?? emptyCandidate(entry.claim, entry.currentRevision);
            const score = lexicalScore(terms, entry.currentRevision.claimText);
            this.candidates.set(entry.claim.id, candidate);
            if (score > 0) scored.push({ claimId: entry.claim.id, score, index });
        });
        // Without FTS the scan has no order of its own: the count of matching trigrams orders it.
        if (!indexedCandidates) scored.sort((a, b) => b.score - a.score || a.index - b.index);
        return scored.map(({ claimId, score }) => ({ claimId, score }));
    }

    /** Each Embedding model's list of a query, cut by that model's floor (half of it when none reaches it). */
    async vectorLists(embeddedQuery: SemanticKnowledgeEmbeddedQuery | null): Promise<ClaimList[]> {
        if (!embeddedQuery) return [];
        const lists: ClaimList[] = [];
        for (const one of await this.vectorSearch.searchEachModel(embeddedQuery, MAX_VECTOR_RECALL_CANDIDATES)) {
            const hits = one.results.map((vector) => ({ ...vector, similarity: boundedSimilarity(vector.similarity) }));
            lists.push(this.admittedList(withinRecallFloor(hits, one.recallFloor, MAX_VECTOR_RECALL_CANDIDATES)));
        }
        return lists;
    }

    /**
     * v0.8.15.143: each sparse model's list of a query (Σ q × d of the stored weights; cut by its floor, default 0).
     * v0.8.19.191: a model with its dense vector gives a second list of each query from the same rows (sparseKeysOf).
     */
    sparseLists(queries: readonly SparseQuery[]): ClaimList[] {
        return queries.flatMap((query) => sparseKeysOf(query).map((key) => this.sparseList(query, key)));
    }

    private sparseList(query: SparseQuery, key: ReturnType<typeof sparseKeysOf>[number]): ClaimList {
        // v0.8.15.150 (E149-01): the ranking is kept while the store is unchanged (cachedSparseRanking).
        // v0.8.15.156 (E151-01 / ML151-01 of the reviews of v0.8.15.151): what is kept is each claim's IDs and
        // score only; until 151 the kept ranking held every scored row with its stored and decoded weights
        // (the text and two copies of the weights of every matching claim, for up to 64 rankings).
        const ranked = cachedSparseRanking(sparseRankingKey(this.db.dbPath, sparseKeyScope("knowledge", key), query, query.weights), () => {
            const rows = this.decodedFor(query);
            return rankStoredByKey(query, key, rows, (entry) => entry.row, (entry) => entry.weights)
                .map(({ item, similarity }) => ({ item: { claimId: item.row.claimId, revisionId: item.row.revisionId }, similarity }));
        });
        const hits = ranked.map(({ item, similarity }) => ({ ...item, similarity }));
        return this.admittedList(withinRecallFloor(hits, sparseKeyFloor(query, key), MAX_VECTOR_RECALL_CANDIDATES));
    }

    private decodedFor(query: SparseQuery): DecodedClaim[] {
        const key = `${query.provider}\u0000${query.model}\u0000${query.requestedDimensions}`;
        let decoded = this.decodedClaims.get(key);
        if (!decoded) {
            decoded = this.db.embeddedRecallableClaims(query).map((row) => ({ row, weights: decodeSparseOfRow(row.embedding, row.embeddingDimensions) })); // v0.8.19.191: a row may hold a dense vector after its weights
            this.decodedClaims.set(key, decoded);
        }
        return decoded;
    }

    /** A model's hits as its list: a claim not gathered yet is taken only while the hit is of its current revision. */
    private admittedList(hits: Iterable<{ claimId: string; revisionId: string; similarity: number }>): ClaimList {
        const list: ClaimList = [];
        for (const hit of hits) {
            if (!this.candidates.has(hit.claimId)) {
                const claim = this.db.claim(hit.claimId);
                const currentRevision = this.db.currentRevision(hit.claimId);
                if (!claim || !currentRevision || currentRevision.id !== hit.revisionId) continue;
                this.candidates.set(hit.claimId, emptyCandidate(claim, currentRevision));
            }
            list.push({ claimId: hit.claimId, score: hit.similarity });
        }
        return list;
    }
}

/** Each query's lists put together (BM25's of both queries first, so both gather their claims before the models'). */
async function fusedRecallLists(pool: RecallCandidatePool, queries: RecallQueries, embedded: EmbeddedRecallQueries): Promise<{ current: FusedClaims; context: FusedClaims }> {
    const currentLexical = pool.lexicalList(searchTerms(queries.currentQueryText));
    const contextLexical = pool.lexicalList(searchTerms(queries.contextQueryText));
    const current = fuseClaimLists(queries.currentQueryText ? [currentLexical, ...await pool.vectorLists(embedded.current), ...pool.sparseLists(embedded.currentSparse)] : []);
    const context = fuseClaimLists(queries.contextQueryText ? [contextLexical, ...await pool.vectorLists(embedded.context), ...pool.sparseLists(embedded.contextSparse)] : []);
    return { current, context };
}

/**
 * The query that admits a claim and its place. The order within each query is its fused rank (its share of the highest
 * fused score); the current question's claims keep the upper half when a context query is also there (as before v0.8.15.142).
 */
function recallPriority(current: { share: number; score: number } | undefined, context: { share: number; score: number } | undefined,
    queries: RecallQueries): { matchBasis: SemanticRecallMatchBasis; relevance: number; rankScore: number } | null {
    if (queries.currentQueryText && current) {
        return { matchBasis: "current", relevance: current.score, rankScore: queries.contextQueryText ? 0.5 + current.share * 0.5 : current.share };
    }
    if (queries.contextQueryText && context) {
        // Background may backfill, but can never outrank an eligible current-question Claim.
        return { matchBasis: "context", relevance: context.score, rankScore: queries.currentQueryText ? context.share * 0.5 : context.share };
    }
    return null;
}

/** A claim's sources (its revision's, then its verification's), the first few, each with its archived pages. */
function claimSources(db: SemanticKnowledgeDatabase, entry: RecallCandidate, verification: ClaimVerificationSummary, archiveCache: Map<string, string[]>): KnowledgeSourceRecord[] {
    const sourceIds = new Set<string>();
    for (const evidence of db.revisionSources(entry.currentRevision.id)) sourceIds.add(evidence.sourceId);
    for (const id of [
        ...verification.supportingSources,
        ...verification.contradictingSources,
        ...verification.mentionSources,
    ]) sourceIds.add(id);
    return [...sourceIds]
        .map((id) => db.source(id))
        .filter((source): source is KnowledgeSourceRecord => Boolean(source))
        .slice(0, MAX_PROVENANCE_SOURCES)
        .map((source) => {
            if (!archiveCache.has(source.id)) archiveCache.set(source.id,
                [...new Set(db.evidenceReferencesForSource(source.id).flatMap(storedWebArchiveUrls))].slice(0, 3));
            const archivedUrls = archiveCache.get(source.id)!;
            return archivedUrls.length ? { ...source, archivedUrls } : source;
        });
}

/** The claim's interpretation, when it was made of its current revision (and of this profile, when one is given). */
function matchingInterpretation(db: SemanticKnowledgeDatabase, entry: RecallCandidate, expectedProfileHash: string | null): KnowledgeInterpretationRevisionRecord | null {
    const storedInterpretation = db.currentInterpretationRevision(entry.claim.id);
    return storedInterpretation
        && storedInterpretation.basedOnClaimRevisionId === entry.currentRevision.id
        && (!expectedProfileHash || storedInterpretation.characterProfileHash === expectedProfileHash)
        ? storedInterpretation
        : null;
}

/** A candidate as a recalled claim, or null when it is withdrawn, matched by neither query, or not eligible. */
function recalledClaim(db: SemanticKnowledgeDatabase, entry: RecallCandidate, fused: { current: FusedClaims; context: FusedClaims }, queries: RecallQueries,
    expectedProfileHash: string | null, archiveCache: Map<string, string[]>): SemanticKnowledgeRecallClaim | null {
    const current = fused.current.get(entry.claim.id);
    const context = fused.context.get(entry.claim.id);
    const priority = recallPriority(current, context, queries);
    return priority ? recallableClaim(db, entry, expectedProfileHash, archiveCache, { score: priority.relevance, currentQueryScore: current?.score ?? 0,
        contextQueryScore: context?.score ?? 0, rankScore: priority.rankScore, matchBasis: priority.matchBasis }) : null;
}

/** How a recalled Claim was matched (asked for by its ID: a score of 1 and nothing else). */
type ClaimRanking = Pick<SemanticKnowledgeRecallClaim, "score" | "currentQueryScore" | "contextQueryScore" | "rankScore" | "matchBasis">;

/**
 * 0.9.18.1 (T217, R13: the review of 0.9.18, from recalledClaim and askedClaims, which wrote it twice): the one rule of which Claims
 * may be recalled (none retracted or superseded, and only one its verification makes eligible: verificationSummary) and the one shape
 * of a recalled Claim (its text and status, `ranking`, its verification, the Character's interpretation and its sources). Null: not
 * recallable.
 */
function recallableClaim(db: SemanticKnowledgeDatabase, entry: RecallCandidate, expectedProfileHash: string | null, archiveCache: Map<string, string[]>,
    ranking: ClaimRanking): SemanticKnowledgeRecallClaim | null {
    const status = entry.claim.status;
    if (status === "retracted" || status === "superseded") return null;
    const verification = db.verificationSummary(entry.claim.id);
    if (!verification.recallEligible) return null;
    return { claimId: entry.claim.id, status, claimText: entry.currentRevision.claimText, ...ranking, verification,
        interpretation: matchingInterpretation(db, entry, expectedProfileHash), sources: claimSources(db, entry, verification, archiveCache) };
}

/** 0.9.18 (T217, G1): the Claims asked for by their IDs, in that order, as recalled Claims (one withdrawn, gone or not eligible is left out: recallableClaim). */
function askedClaims(db: SemanticKnowledgeDatabase, claimIds: readonly string[], expectedProfileHash: string | null): SemanticKnowledgeRecallClaim[] {
    const archiveCache = new Map<string, string[]>();
    const asked: SemanticKnowledgeRecallClaim[] = [];
    for (const claimId of new Set(claimIds)) {
        const claim = db.claim(claimId);
        const currentRevision = db.currentRevision(claimId);
        const recalled = claim && currentRevision ? recallableClaim(db, emptyCandidate(claim, currentRevision), expectedProfileHash, archiveCache, { score: 1 }) : null;
        if (recalled) asked.push(recalled);
    }
    return asked;
}

/** The recalled claims, best first. */
function rankedRecallClaims(db: SemanticKnowledgeDatabase, candidates: Map<string, RecallCandidate>, fused: { current: FusedClaims; context: FusedClaims },
    queries: RecallQueries, expectedProfileHash: string | null): SemanticKnowledgeRecallClaim[] {
    const ranked: SemanticKnowledgeRecallClaim[] = [];
    const archiveCache = new Map<string, string[]>();
    for (const entry of candidates.values()) {
        const claim = recalledClaim(db, entry, fused, queries, expectedProfileHash, archiveCache);
        if (claim) ranked.push(claim);
    }
    return ranked.sort((a, b) => (b.rankScore ?? b.score) - (a.rankScore ?? a.score)
        || b.score - a.score || a.claimId.localeCompare(b.claimId));
}

/** What the search considered: the first claims of the ranking, each with what became of it in the fit. */
function recallDiagnostics(ranked: readonly SemanticKnowledgeRecallClaim[], decisions: readonly SemanticRecallFitDecision[], queries: RecallQueries): SemanticRecallDiagnostics {
    const outcomes = new Map(decisions.map((decision) => [decision.claimId, decision.outcome]));
    const shown = ranked.slice(0, MAX_DIAGNOSTIC_CANDIDATES);
    return {
        mode: queries.splitMode ? "split" : "legacy",
        currentQueryText: queries.currentQueryText,
        contextQueryText: queries.contextQueryText,
        eligibleCount: ranked.length,
        shownCount: shown.length,
        omittedCount: Math.max(0, ranked.length - shown.length),
        candidates: shown.map((claim, index) => ({
            rank: index + 1,
            claimId: claim.claimId,
            claimText: claim.claimText,
            currentQueryScore: claim.currentQueryScore ?? 0,
            contextQueryScore: claim.contextQueryScore ?? 0,
            score: claim.score,
            rankScore: claim.rankScore ?? claim.score,
            matchBasis: claim.matchBasis ?? "current",
            outcome: outcomes.get(claim.claimId) ?? "max-claims",
        })),
    };
}

export class SemanticKnowledgeRecall {
    private readonly rootDir: string;
    /** v0.8.15.130: made once and kept, so its query vectors are used again (query-embedding-cache.ts). */
    private embeddingClient?: EmbeddingClient;
    /** v0.8.15.131: the models used beside it (semanticKnowledge.additionalEmbeddings), made once and kept too. */
    private additionalEmbeddingClients?: readonly EmbeddingClient[];
    /** v0.8.15.143: the sparse models in use (sparse-embedding.ts), made once and kept too. */
    private sparseClients?: readonly EmbeddingClient[];

    constructor(options: { rootDir?: string; embeddingClient?: EmbeddingClient; additionalEmbeddingClients?: readonly EmbeddingClient[]; sparseClients?: readonly EmbeddingClient[] } = {}) {
        this.rootDir = options.rootDir ?? DEFAULT_SEMANTIC_KNOWLEDGE_DIR;
        this.embeddingClient = options.embeddingClient;
        this.sparseClients = options.sparseClients ?? (options.embeddingClient ? [] : undefined);
        // A client given (tests) comes without the configured ones beside it unless they are given too.
        this.additionalEmbeddingClients = options.additionalEmbeddingClients ?? (options.embeddingClient ? [] : undefined);
    }

    async search(input: SemanticRecallSearchInput): Promise<SemanticKnowledgeRecallResult> {
        const maxTokens = Math.max(0, Math.trunc(input.maxTokens));
        if (maxTokens <= 0 || !semanticKnowledgeEligible(input.character)) return emptyResult();
        if (input.claimIds) return this.claimsById(input, input.claimIds, maxTokens);
        const queries = recallQueries(input);
        if (!queries) return emptyResult();
        const expectedProfileHash = expectedInterpretationProfileHash(input.characterContext);
        const maxClaims = recallClaimLimit(input.maxClaims);

        if (!existsSync(semanticKnowledgeDbPath(input.character.id, this.rootDir))) return emptyResult();
        const db = new SemanticKnowledgeDatabase(input.character.id, this.rootDir, { readOnly: true });
        const vectorSearch = new SemanticKnowledgeVectorSearch(
            db,
            this.embeddingClient ??= createSemanticKnowledgeEmbeddingClient(),
            this.additionalEmbeddingClients ??= createSemanticKnowledgeAdditionalEmbeddingClients(),
        );
        const sparseClients = this.sparseClients ??= createSparseEmbeddingClients();
        if (input.knownQueryVectors?.length) seedKnownQueryVectors(input.knownQueryVectors, vectorSearch, sparseClients);
        const embedded = await embedRecallQueries(db, vectorSearch, sparseClients, input.character.id, queries);
        const queryVectors = input.returnQueryVectors ? keptQueryVectors(queries.keptQueryText, embedded) : [];
        try {
            return await db.readSnapshotAsync(async () => {
                const pool = new RecallCandidatePool(db, vectorSearch);
                const fused = await fusedRecallLists(pool, queries, embedded);
                const ranked = ofMemory(db, rankedRecallClaims(db, pool.candidates, fused, queries, expectedProfileHash), input.character);
                const fitted = fitSemanticRecallResultWithTrace({
                    content: null, claims: ranked, candidateCount: pool.candidates.size,
                    recalledClaimCount: 0, estimatedTokens: 0,
                }, maxTokens, maxClaims);
                const diagnostics = recallDiagnostics(ranked, fitted.decisions, queries);
                return { ...fitted.result, diagnostics, ...(queryVectors.length ? { queryVectors } : {}) };
            });
        } finally {
            db.close();
        }
    }

    /** 0.9.18 (T217, G1): the Claims asked for by their IDs (askedClaims), fitted into maxTokens as whole Claims (no limit on their number). */
    private async claimsById(input: SemanticRecallSearchInput, claimIds: readonly string[], maxTokens: number): Promise<SemanticKnowledgeRecallResult> {
        if (!claimIds.length || !existsSync(semanticKnowledgeDbPath(input.character.id, this.rootDir))) return emptyResult();
        const db = new SemanticKnowledgeDatabase(input.character.id, this.rootDir, { readOnly: true });
        try {
            return await db.readSnapshotAsync(async () => {
                const claims = ofMemory(db, askedClaims(db, claimIds, expectedInterpretationProfileHash(input.characterContext)), input.character);
                return fitSemanticRecallResultWithTrace({ content: null, claims, candidateCount: claims.length, recalledClaimCount: 0, estimatedTokens: 0 },
                    maxTokens, Math.max(1, claims.length)).result;
            });
        } finally {
            db.close();
        }
    }
}
