import { Worker } from "node:worker_threads";
import type { LongTermMemoryWriteStore } from "./long-term-memory-write-store.ts";
import type { MemoryEmbeddingSlot } from "./long-term-memory-db.ts";
import { createLongMemoryEmbeddingClient, decodeEmbedding, embeddingSlot, unitVector, type EmbeddingClient } from "./long-term-memory-embedding.ts";
import { embedQueryTexts } from "./query-embedding-cache.ts";
import { SearchResultCache, storeRevision, vectorKey } from "./search-result-cache.ts";
import { reciprocalRankFusion } from "./rank-fusion.ts";
import { recallFloorOf } from "./recall-floor.ts";
import type { EarlierView } from "./memory-correction.ts";

/**
 * v0.8.15.40: the query vector with its kind of embedding and model (memories are searched by the vector of that kind).
 * v0.8.15.142: with the model's recall floor (models.json recallFloor; absent: the specification's).
 */
export type LongTermMemoryEmbeddedQuery = MemoryEmbeddingSlot & {
    vector: Float32Array;
    recallFloor?: number;
    /** v0.8.15.127: the same query made by the other Embedding models in use; each searches its own vectors. */
    alternates?: Array<MemoryEmbeddingSlot & { vector: Float32Array; recallFloor?: number }>;
};

/** v0.8.15.142: one Embedding model's results for a query, with that model's recall floor. */
export type LongTermMemoryModelResults = { provider: string; model: string; requestedDimensions: number; recallFloor: number; results: LongTermMemorySearchResult[] };

export type LongTermMemoryQueryVector = Float32Array | LongTermMemoryEmbeddedQuery;

export type LongTermMemorySearchResult = {
    id: string;
    characterId: string;
    memoryText: string;
    occurredAt: string | null;
    sourceChatId: string | null;
    sourceMessageStartId: string | null;
    sourceMessageEndId: string | null;
    importance: number | null;
    confidence: number | null;
    hasUnresolvedConflict: boolean;
    /**
     * The closeness to the query: a cosine similarity (an Embedding model's) or the match of the words (BM25's list).
     * v0.8.15.142: after the lists are put together by rank, the highest the memory got in any of them (used as its
     * relevance in Active Context); the lists are put together by rank only (rrfScore).
     */
    similarity: number;
    /** v0.8.15.142: its fused score, Σ 1 / (60 + rank) over the lists it is in (rank-fusion.ts). */
    rrfScore?: number;
    /**
     * v0.8.22.98 (T34, Q41-A): found by the association path alone: where the link it came by was last made (the chat and the
     * reply in which the memories at its two ends took part together; concept-map.ts).
     */
    linkedIn?: { chatId: string; at: string };
    /** T35: what the Character had understood before this memory replaced it (updated or corrected), the newest first (memory-correction.ts). */
    earlierViews?: EarlierView[];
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
    const worker = new Worker(new URL("./long-term-memory-vector-worker.js", import.meta.url), {
        // Worker threads inherit the parent's Node.js execArgv by default. Akane Chat
        // starts with --import ./src/console-timestamp.ts, whose process-wide startup
        // side effects must run only in the server thread (banner, log rotation, hooks).
        // This worker is plain JavaScript and requires no inherited Node.js flags.
        execArgv: [],
    });
    try {
        return await new Promise((resolve, reject) => {
            let settled = false;
            const fail = (error: Error): void => {
                if (settled) return;
                settled = true;
                reject(error);
            };
            worker.once("error", fail);
            // Any exit before a result (code 0 included) is an error: the search must never stay pending.
            worker.once("exit", (code) => fail(new Error(`Vector worker exited with code ${code} before posting a result`)));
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

/**
 * v0.8.15.127 (several keys searched together, not as fallbacks, for a better hit rate): with several
 * Embedding models, the query is made by each (at once) and each searches the memories' vectors of its own kind. A memory
 * found by any of them is a candidate. Recall runs in its own lane beside speech (3.4.30), so a slow model only makes a
 * memory surface later.
 *
 * v0.8.15.142 (the results are put together by rank (RRF), the dense lists of several Embedding models too): the lists are put together by rank (rank-fusion.ts), each already cut by its own model's floor; similarities of
 * different models are not compared. A memory keeps the highest similarity it got (its relevance later) and its fused score.
 * Until v0.8.15.141 the highest similarity decided, because the floor was one for all models.
 */
export function fuseMemoryLists(lists: ReadonlyArray<readonly LongTermMemorySearchResult[]>): LongTermMemorySearchResult[] {
    const best = new Map<string, number>();
    for (const list of lists) for (const result of list) best.set(result.id, Math.max(best.get(result.id) ?? Number.NEGATIVE_INFINITY, result.similarity));
    return reciprocalRankFusion(lists, (result) => result.id)
        .map(({ key, item, score }) => ({ ...item, similarity: best.get(key) ?? item.similarity, rrfScore: score }));
}

export class LongTermMemoryVectorSearch {
    readonly client: EmbeddingClient;
    /** v0.8.15.127: the Embedding models used beside `client` (models.json longMemory.additionalEmbeddings). */
    readonly additionalClients: readonly EmbeddingClient[];
    private readonly database: Pick<LongTermMemoryWriteStore, "embeddedMemories"> & Partial<Pick<LongTermMemoryWriteStore, "pendingEmbeddingCount">> & { storePath?(characterId: string): string | null };
    /** v0.8.15.131: a search whose vector, store and limit are the same and whose store did not change is not run again. */
    private readonly results = new SearchResultCache<LongTermMemorySearchResult>();

    constructor(
        database: Pick<LongTermMemoryWriteStore, "embeddedMemories"> & Partial<Pick<LongTermMemoryWriteStore, "pendingEmbeddingCount">> & { storePath?(characterId: string): string | null },
        client: EmbeddingClient = createLongMemoryEmbeddingClient(),
        additionalClients: readonly EmbeddingClient[] = [],
    ) {
        this.database = database;
        this.client = client;
        this.additionalClients = additionalClients;
    }

    /** The clients that search now, the first model's first. */
    private activeClients(): EmbeddingClient[] {
        return [this.client, ...this.additionalClients].filter((client) => client.enabled());
    }

    /**
     * v0.8.15.47: the vector search works whenever an embedding client is configured. Memories
     * whose embedding is still pending are simply not among the candidates (the text search covers them); until
     * v0.8.15.46 one pending embedding switched the whole vector search off.
     */
    enabled(): boolean {
        return this.activeClients().length > 0;
    }
    /** Whether every memory has its vector of each model in use (status only; it does not gate the search). */
    complete(): boolean {
        return this.activeClients().every((client) => (this.database.pendingEmbeddingCount?.(embeddingSlot(client)) ?? 0) === 0);
    }

    private async embedWith(client: EmbeddingClient, query: string, characterId?: string, requestId?: string): Promise<(MemoryEmbeddingSlot & { vector: Float32Array; recallFloor: number }) | null> {
        // v0.8.15.130 (E129-02): a query already made by this model is used again (query-embedding-cache.ts; 5 minutes each).
        const [made] = await embedQueryTexts(client, [query], {
            characterId: characterId?.trim() || null,
            purpose: "long_memory_query_embedding",
            requestId,
            fallbackIndex: 0,
        });
        const vector = made?.vector;
        // v0.8.15.41: the memories' vectors are found by the configured key (as they are stored), not the API's model name.
        // v0.8.15.142: with the model's recall floor.
        return vector ? { ...embeddingSlot(client), vector: unitVector(vector), recallFloor: recallFloorOf(client) } : null;
    }

    /**
     * The query vector. v0.8.15.127: with several models, each makes it at once; one that fails is left out (and said),
     * and only when every model fails is the first failure thrown (the recall then retries or uses the text search).
     */
    async embedQuery(queryText: string, characterId?: string, requestId?: string): Promise<LongTermMemoryEmbeddedQuery | null> {
        const query = queryText.trim();
        const clients = this.activeClients();
        if (!query || clients.length === 0) return null;
        if (clients.length === 1) return await this.embedWith(clients[0]!, query, characterId, requestId);
        const settled = await Promise.allSettled(clients.map((client) => this.embedWith(client, query, characterId, requestId)));
        const made = settled.flatMap((outcome) => outcome.status === "fulfilled" && outcome.value ? [outcome.value] : []);
        const failed = settled.flatMap((outcome, index) => outcome.status === "rejected" ? [{ client: clients[index]!, reason: outcome.reason as unknown }] : []);
        if (made.length === 0) {
            if (failed.length) throw failed[0]!.reason;
            return null;
        }
        for (const { client, reason } of failed) {
            console.warn(`[Recall] query embedding of ${client.provider}/${client.model} unavailable; searching with the other Embedding models: ${reason instanceof Error ? reason.message : String(reason)}`);
        }
        const [first, ...alternates] = made;
        return alternates.length ? { ...first!, alternates } : first!;
    }

    /**
     * v0.8.15.142: each Embedding model's results for the query (at once), the most similar first, with the model's recall
     * floor (not applied here: the recall applies it to the list it makes of each model, over the lineage too).
     */
    async searchEachModel(characterId: string, queryVector: LongTermMemoryQueryVector, limit = 10): Promise<LongTermMemoryModelResults[]> {
        const queries = queryVector instanceof Float32Array
            ? [{ ...embeddingSlot(this.client), vector: queryVector, recallFloor: recallFloorOf(this.client) }]
            : (() => { const { alternates, ...first } = queryVector; return [first, ...(alternates ?? [])]; })();
        return await Promise.all(queries.map(async (query) => ({
            provider: query.provider, model: query.model, requestedDimensions: query.requestedDimensions ?? 0,
            recallFloor: recallFloorOf(query),
            results: await this.searchOne(characterId, query, limit),
        })));
    }

    /** The memories found by any model, put together by rank (fuseMemoryLists); one model: its own order. */
    async searchWithVector(characterId: string, queryVector: LongTermMemoryQueryVector, limit = 10): Promise<LongTermMemorySearchResult[]> {
        const lists = await this.searchEachModel(characterId, queryVector, limit);
        return lists.length === 1 ? lists[0]!.results : fuseMemoryLists(lists.map((list) => list.results));
    }

    private async searchOne(characterId: string, queryVector: LongTermMemoryQueryVector, limit: number): Promise<LongTermMemorySearchResult[]> {
        const safeLimit = Math.max(1, Math.min(50, Math.trunc(limit)));
        const vector = queryVector instanceof Float32Array ? queryVector : queryVector.vector;
        const slot = queryVector instanceof Float32Array ? embeddingSlot(this.client) : { provider: queryVector.provider, model: queryVector.model, requestedDimensions: queryVector.requestedDimensions ?? 0 };
        const file = this.database.storePath?.(characterId) ?? null;
        const revision = file ? storeRevision(file) : null;
        const key = revision === null ? null : JSON.stringify([characterId, slot.provider, slot.model, slot.requestedDimensions, safeLimit, vectorKey(vector), revision]);
        return await this.results.get(key, () => this.rank(characterId, slot, vector, safeLimit));
    }

    private async rank(characterId: string, slot: MemoryEmbeddingSlot, vector: Float32Array, safeLimit: number): Promise<LongTermMemorySearchResult[]> {
        const candidates = this.database.embeddedMemories(characterId, slot);
        if (candidates.length === 0) return [];

        const validCandidates = candidates
            .filter((candidate) => candidate.embeddingDimensions === vector.length)
            .map((candidate) => ({
                id: candidate.id,
                embedding: decodeEmbedding(candidate.embedding, candidate.embeddingDimensions),
            }));
        if (validCandidates.length === 0) return [];

        const ranked = await rankInWorker(vector, validCandidates, safeLimit);
        const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
        return ranked.flatMap((rank) => {
            const candidate = byId.get(rank.id);
            if (!candidate) return [];
            return [{
                id: candidate.id,
                characterId: candidate.characterId,
                memoryText: candidate.memoryText,
                occurredAt: candidate.occurredAt,
                sourceChatId: candidate.sourceChatId,
                sourceMessageStartId: candidate.sourceMessageStartId,
                sourceMessageEndId: candidate.sourceMessageEndId,
                importance: candidate.importance,
                confidence: candidate.confidence,
                hasUnresolvedConflict: candidate.hasUnresolvedConflict,
                similarity: rank.similarity,
            }];
        });
    }

    async search(characterId: string, queryText: string, limit = 10): Promise<LongTermMemorySearchResult[]> {
        const queryVector = await this.embedQuery(queryText, characterId);
        if (!queryVector) return [];
        return this.searchWithVector(characterId, queryVector, limit);
    }
}
