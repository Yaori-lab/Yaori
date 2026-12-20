import { Worker } from "node:worker_threads";
import type { SemanticKnowledgeDatabase, KnowledgeClaimStatus } from "./semantic-knowledge-db.ts";
import {
    createSemanticKnowledgeEmbeddingClient,
    decodeUnitSemanticEmbedding,
    semanticEmbeddingSlot,
    type EmbeddingClient,
} from "./semantic-knowledge-embedding.ts";
import type { SemanticEmbeddingSlot } from "./semantic-knowledge-db.ts";
import { embedQueryTexts } from "./query-embedding-cache.ts";
import { unitVector } from "./long-term-memory-embedding.ts";
import { SearchResultCache, storeRevision, vectorKey } from "./search-result-cache.ts";
import { reciprocalRankFusion } from "./rank-fusion.ts";
import { recallFloorOf } from "./recall-floor.ts";

/** v0.8.15.131: kept across searches (a recall makes a new search each time; search-result-cache.ts). */
const semanticResults = new SearchResultCache<SemanticKnowledgeVectorResult>();

/**
 * A query vector with the kind and model it is searched with. v0.8.15.131: with several models, `alternates` are the
 * same query made by the others; a claim found by any of them is a candidate. v0.8.15.142: each with its model's recall
 * floor, and the lists put together by rank (rank-fusion.ts).
 */
export type SemanticKnowledgeEmbeddedQuery = SemanticEmbeddingSlot & {
    vector: Float32Array;
    recallFloor?: number;
    alternates?: Array<SemanticEmbeddingSlot & { vector: Float32Array; recallFloor?: number }>;
};

/** v0.8.15.142: one Embedding model's results for a query, with that model's recall floor (not applied here). */
export type SemanticKnowledgeModelResults = { provider: string; model: string; requestedDimensions: number; recallFloor: number; results: SemanticKnowledgeVectorResult[] };

export type SemanticKnowledgeVectorResult = {
    claimId: string;
    revisionId: string;
    claimText: string;
    status: KnowledgeClaimStatus;
    similarity: number;
};

type WorkerResult = {
    ok?: boolean;
    results?: Array<{ id: string; similarity: number }>;
    error?: string;
};

async function rankInWorker(
    query: Float32Array,
    candidates: Array<{ id: string; embedding: Float32Array }>,
    limit: number,
): Promise<Array<{ id: string; similarity: number }>> {
    const worker = new Worker(new URL("./long-term-memory-vector-worker.js", import.meta.url), { execArgv: [] });
    try {
        return await new Promise((resolve, reject) => {
            let settled = false;
            const fail = (error: Error): void => {
                if (settled) return;
                settled = true;
                reject(error);
            };
            worker.once("error", fail);
            worker.once("exit", (code) => {
                if (!settled && code !== 0) fail(new Error(`Vector worker exited with code ${code}`));
            });
            worker.once("message", (message: WorkerResult) => {
                if (settled) return;
                if (!message.ok) {
                    fail(new Error(message.error ?? "Vector worker failed"));
                    return;
                }
                settled = true;
                resolve(message.results ?? []);
            });
            worker.postMessage({ query, candidates, limit });
        });
    } finally {
        await worker.terminate();
    }
}

type SearchDatabase = Pick<SemanticKnowledgeDatabase, "characterId" | "pendingClaimEmbeddingCount" | "embeddedRecallableClaims"> & Partial<Pick<SemanticKnowledgeDatabase, "claimEmbeddingCount" | "dbPath">>;

export class SemanticKnowledgeVectorSearch {
    readonly client: EmbeddingClient;
    /** v0.8.15.131: the models used beside `client` (semanticKnowledge.additionalEmbeddings). */
    readonly additionalClients: readonly EmbeddingClient[];
    private readonly database: SearchDatabase;

    constructor(database: SearchDatabase, client: EmbeddingClient = createSemanticKnowledgeEmbeddingClient(), additionalClients: readonly EmbeddingClient[] = []) {
        this.database = database;
        this.client = client;
        this.additionalClients = additionalClients;
    }

    /**
     * The models that can search now: on, every live claim has their vector (as before: no vector search while one
     * is waiting), and (v0.8.15.130, E129-01) at least one claim has one.
     */
    searchingClients(): EmbeddingClient[] {
        return [this.client, ...this.additionalClients].filter((client) => {
            if (!client.enabled()) return false;
            const slot = semanticEmbeddingSlot(client);
            return this.database.pendingClaimEmbeddingCount(slot) === 0 && (this.database.claimEmbeddingCount?.(slot) ?? 1) > 0;
        });
    }

    enabled(): boolean {
        return this.searchingClients().length > 0;
    }

    /**
     * The queries' vectors, by every model that can search, at once (v0.8.15.130: a query already made is used again,
     * query-embedding-cache.ts). One model failing is left out (and said); when all fail, the first failure is thrown.
     */
    async embedQueries(queryTexts: readonly string[]): Promise<Array<SemanticKnowledgeEmbeddedQuery | null>> {
        const queries = queryTexts.map((value) => value.trim());
        const clients = this.searchingClients();
        if (clients.length === 0 || !queries.some(Boolean)) return queries.map(() => null);
        const settled = await Promise.allSettled(clients.map((client) => embedQueryTexts(client, queries, {
            characterId: this.database.characterId,
            purpose: "semantic_recall_query_embedding",
            fallbackIndex: 0,
        })));
        const made = settled.flatMap((outcome, index) => outcome.status === "fulfilled"
            ? [{ slot: { ...semanticEmbeddingSlot(clients[index]!), recallFloor: recallFloorOf(clients[index]!) }, vectors: outcome.value }] : []);
        const failed = settled.flatMap((outcome, index) => outcome.status === "rejected" ? [{ client: clients[index]!, reason: outcome.reason as unknown }] : []);
        if (made.length === 0) throw failed[0]!.reason;
        for (const { client, reason } of failed) {
            console.warn(`[SemanticKnowledge] query embedding of ${client.provider}/${client.model} unavailable; searching with the other Embedding models: ${reason instanceof Error ? reason.message : String(reason)}`);
        }
        return queries.map((_, index) => {
            const each = made.flatMap(({ slot, vectors }) => vectors[index] ? [{ ...slot, vector: unitVector(vectors[index]!.vector) }] : []);
            if (each.length === 0) return null;
            const [first, ...alternates] = each;
            return alternates.length ? { ...first!, alternates } : first!;
        });
    }

    async embedQuery(queryText: string): Promise<SemanticKnowledgeEmbeddedQuery | null> {
        return (await this.embedQueries([queryText]))[0] ?? null;
    }

    async search(queryText: string, limit = 64): Promise<SemanticKnowledgeVectorResult[]> {
        const query = await this.embedQuery(queryText);
        return query ? this.searchWithVector(query, limit) : [];
    }

    /** v0.8.15.142: each model searches its own vectors (at once); its results, the most similar first, with its floor. */
    async searchEachModel(query: SemanticKnowledgeEmbeddedQuery, limit = 64): Promise<SemanticKnowledgeModelResults[]> {
        const { alternates, ...first } = query;
        return await Promise.all([first, ...(alternates ?? [])].map(async (one) => ({
            provider: one.provider, model: one.model, requestedDimensions: one.requestedDimensions ?? 0,
            recallFloor: recallFloorOf(one), results: await this.searchOne(one, limit),
        })));
    }

    /**
     * A claim found by any model, kept once: the lists put together by rank (v0.8.15.142; until v0.8.15.141 the highest
     * similarity decided), each claim with the highest similarity it got. One model: its own order.
     */
    async searchWithVector(query: SemanticKnowledgeEmbeddedQuery, limit = 64): Promise<SemanticKnowledgeVectorResult[]> {
        const lists = (await this.searchEachModel(query, limit)).map((one) => one.results);
        if (lists.length === 1) return lists[0]!;
        const best = new Map<string, number>();
        for (const list of lists) for (const item of list) best.set(item.claimId, Math.max(best.get(item.claimId) ?? Number.NEGATIVE_INFINITY, item.similarity));
        return reciprocalRankFusion(lists, (item) => item.claimId).map(({ key, item }) => ({ ...item, similarity: best.get(key) ?? item.similarity }));
    }

    private async searchOne(query: SemanticEmbeddingSlot & { vector: Float32Array }, limit: number): Promise<SemanticKnowledgeVectorResult[]> {
        const slot = { provider: query.provider, model: query.model, requestedDimensions: query.requestedDimensions ?? 0 };
        const safeLimit = Math.max(1, Math.min(512, Math.trunc(limit)));
        const revision = this.database.dbPath ? storeRevision(this.database.dbPath) : null;
        const key = revision === null ? null : JSON.stringify([this.database.dbPath, slot.provider, slot.model, slot.requestedDimensions, safeLimit, vectorKey(query.vector), revision]);
        return await semanticResults.get(key, () => this.rank(slot, query.vector, safeLimit));
    }

    private async rank(slot: SemanticEmbeddingSlot, queryVector: Float32Array, safeLimit: number): Promise<SemanticKnowledgeVectorResult[]> {
        if (this.database.pendingClaimEmbeddingCount(slot) !== 0) return [];
        const candidates = this.database.embeddedRecallableClaims(slot);
        if (candidates.length === 0) return [];
        // v0.8.15.131: compared with length 1 (vectors stored before were not made so). v0.8.19.98 (E190-05): read and made
        // length 1 in one pass (decodeUnitSemanticEmbedding; the same numbers as unitVector of the stored float32 values).
        const valid = candidates
            .filter((candidate) => candidate.embeddingDimensions === queryVector.length)
            .map((candidate) => ({
                id: candidate.claimId,
                embedding: decodeUnitSemanticEmbedding(candidate.embedding, candidate.embeddingDimensions),
            }));
        if (valid.length === 0) return [];
        const ranked = await rankInWorker(unitVector(queryVector), valid, safeLimit);
        const byId = new Map(candidates.map((candidate) => [candidate.claimId, candidate]));
        return ranked.flatMap((item) => {
            const candidate = byId.get(item.id);
            if (!candidate) return [];
            return [{
                claimId: candidate.claimId,
                revisionId: candidate.revisionId,
                claimText: candidate.claimText,
                status: candidate.status,
                similarity: item.similarity,
            }];
        });
    }
}
