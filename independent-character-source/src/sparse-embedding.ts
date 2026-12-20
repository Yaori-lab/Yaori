/**
 * v0.8.15.143 (the keyword key of recall is BGE-M3 sparse; DEVELOPMENT-HANDOVER "Recall keys and summaries";
 * BGE-M3 returns several results at once, but only sparse is used and the rest discarded): the sparse models' side of recall, for Long-term Memory and
 * Research results. The server's API is docs SPARSE-EMBEDDING-API (embedding-client.ts SparseEmbeddingClient).
 * - Every memory and claim is given the weights of each sparse model in use, by the same indexers as the vectors
 *   (stored in their own tables: episodic_memory_sparse, knowledge_claim_sparse; encodeSparse).
 * - Recall makes the query's weights by each model (at once), scores every memory or claim with stored weights by
 *   Σ q(t) × d(t) (sparseScore; FlagEmbedding's compute_lexical_matching_score), and each model's list goes into the
 *   rank fusion beside the Embedding models' and BM25's (rank-fusion.ts), cut by the model's floor (default 0).
 * v0.8.19.191 (BGE-M3 makes its dense vector in the same computation as its weights; two keys from one model): a sparse
 * model of the list with `dense: true` (models.json) is asked for its dense vector in the same request, and the vector is
 * stored after the weights in the same row (one key: one computation, one row, one model of the list). Its slot is
 * (sparse, model, 1) instead of (sparse, model, 0), so its rows are made again once. Recall makes two lists from those rows
 * — the weights' (Σ q × d, its floor recallFloor) and the dense vector's (cosine, its floor denseRecallFloor) — and puts
 * them into the rank fusion like any other lists: by rank, so no weight between the two scores is needed.
 */
import { getSparseEmbeddingConfigs } from "./config.ts";
import { createEmbeddingClient, SPARSE_WITH_DENSE, type EmbeddingClient, type SparseWeights } from "./embedding-client.ts";
import type { LlmCallTelemetryContext } from "./llm-call-telemetry.ts";
import { denseRecallFloorOf, recallFloorOf } from "./recall-floor.ts";
import { embedQueryTexts } from "./query-embedding-cache.ts";
import { createHash } from "node:crypto";
import { SEARCH_RESULT_CACHE_SIZE, storeRevision } from "./search-result-cache.ts";

export type { SparseWeights } from "./embedding-client.ts";
export { SPARSE_WITH_DENSE } from "./embedding-client.ts";

/** The clients of the sparse models the Character's AI model uses (checked; never a default). */
export function createSparseEmbeddingClients(): EmbeddingClient[] {
    return getSparseEmbeddingConfigs().map((config) => createEmbeddingClient(config));
}
export function isSparseClient(client: Pick<EmbeddingClient, "provider">): boolean {
    return client.provider === "sparse";
}

/**
 * Stored as (uint32 token id, float32 weight) pairs, little-endian, in ascending id order; the row's dimensions is the count.
 * v0.8.19.191: a model with its dense vector stores the vector after the pairs (float32, little-endian, unit length).
 */
export function encodeSparse(weights: SparseWeights): Uint8Array {
    const bytes = new Uint8Array(weights.ids.length * 8);
    const view = new DataView(bytes.buffer);
    for (let index = 0; index < weights.ids.length; index++) {
        view.setUint32(index * 8, weights.ids[index]!, true);
        view.setFloat32(index * 8 + 4, weights.weights[index]!, true);
    }
    return bytes;
}
/** v0.8.19.191: a stored row: the weights (encodeSparse), then the model's dense vector of unit length when it gives one. */
export function encodeSparseRow(weights: SparseWeights, dense: ArrayLike<number> | undefined): Uint8Array {
    const pairs = encodeSparse(weights);
    const unit = unitDense(dense ?? []);
    const bytes = new Uint8Array(pairs.byteLength + unit.length * 4);
    bytes.set(pairs);
    const view = new DataView(bytes.buffer);
    unit.forEach((value, index) => view.setFloat32(pairs.byteLength + index * 4, value, true));
    return bytes;
}
/** v0.8.19.191: the bytes after a row's `count` pairs (its dense vector), as float32 values: none, or a whole number of them. */
function denseByteCount(blob: Uint8Array, count: number): number {
    const rest = Number.isInteger(count) && count >= 0 ? blob.byteLength - count * 8 : -1;
    if (rest < 0 || rest % 4 !== 0) throw new Error(`Sparse weights of ${count} tokens must be ${count * 8} bytes, then whole float32 values (got ${blob.byteLength})`);
    return rest;
}
export function decodeSparse(blob: Uint8Array, count: number): SparseWeights {
    if (!Number.isInteger(count) || count < 0 || blob.byteLength !== count * 8) throw new Error(`Sparse weights of ${count} tokens must be ${count * 8} bytes (got ${blob.byteLength})`);
    const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
    const ids = new Uint32Array(count);
    const weights = new Float32Array(count);
    for (let index = 0; index < count; index++) {
        ids[index] = view.getUint32(index * 8, true);
        weights[index] = view.getFloat32(index * 8 + 4, true);
    }
    return { ids, weights };
}
/** v0.8.19.191: the weights of a stored row, which may hold the model's dense vector after them (denseOfSparse reads it). */
export function decodeSparseOfRow(blob: Uint8Array, count: number): SparseWeights {
    denseByteCount(blob, count);
    return decodeSparse(blob.subarray(0, count * 8), count);
}
/** v0.8.19.191: the dense vector stored after a row's `count` pairs; null when the row has none. */
export function denseOfSparse(blob: Uint8Array, count: number): Float32Array | null {
    const bytes = denseByteCount(blob, count);
    if (bytes === 0) return null;
    return new Float32Array(blob.slice(count * 8, count * 8 + bytes).buffer); // a copy: the stored bytes may have any offset
}
/** v0.8.19.191: a vector of unit length (as the Embedding models' vectors are kept), so a dot product is the cosine. */
export function unitDense(vector: ArrayLike<number>): Float32Array {
    let sum = 0;
    for (let index = 0; index < vector.length; index++) sum += vector[index]! * vector[index]!;
    const length = Math.sqrt(sum);
    return Float32Array.from(vector, (value) => (length > 0 ? value / length : 0));
}
/** Σ q(t) × d(t) over the tokens both have (both in ascending id order). */
export function sparseScore(query: SparseWeights, document: SparseWeights): number {
    let score = 0;
    let q = 0;
    let d = 0;
    while (q < query.ids.length && d < document.ids.length) {
        const a = query.ids[q]!;
        const b = document.ids[d]!;
        if (a === b) { score += query.weights[q]! * document.weights[d]!; q++; d++; }
        else if (a < b) q++;
        else d++;
    }
    return score;
}

/**
 * One sparse model's query: the model (its slot) and floor, and the query's weights; v0.8.19.191: with the model's dense
 * vector of the query and that vector's floor, when the model gives one.
 */
export type SparseQuery = { provider: "sparse"; model: string; requestedDimensions: number; recallFloor: number; weights: SparseWeights; dense?: Float32Array; denseRecallFloor?: number };

/**
 * The slot of a sparse client (its weights' key: kind "sparse", model, and 0; v0.8.19.191: 1 for a model whose rows hold its
 * dense vector too, SPARSE_WITH_DENSE, so they are not mixed with rows of the weights only).
 */
export function sparseSlot(client: Pick<EmbeddingClient, "model" | "requestedDimensions">): { provider: "sparse"; model: string; requestedDimensions: number } {
    return { provider: "sparse", model: client.model, requestedDimensions: client.requestedDimensions };
}
/** v0.8.19.191: one sparse model's query as recall uses it, from what the model made for one text (null: nothing made). */
export function sparseQueryOf(client: EmbeddingClient, made: { vector: number[]; sparse?: SparseWeights } | null | undefined): SparseQuery | null {
    if (!made?.sparse) return null;
    const query: SparseQuery = { ...sparseSlot(client), recallFloor: recallFloorOf(client), weights: made.sparse };
    if (client.requestedDimensions !== SPARSE_WITH_DENSE || made.vector.length === 0) return query;
    return { ...query, dense: unitDense(made.vector), denseRecallFloor: denseRecallFloorOf(client) };
}

/**
 * The queries' weights by each sparse model, at once. A model that fails is left out (and said); the others are used.
 * Nothing is thrown: the Embedding models and BM25 still recall.
 * v0.8.15.144 (E1431-01 / E1431-02 of the efficiency review of v0.8.15.143.1): made through query-embedding-cache.ts like
 * the vectors (a text already made is used again, one being made is waited for, the same text twice in one call is sent
 * once); `hasWeights(client)` says whether any memory or claim has that model's weights yet — without any, nothing could
 * be found, so the query is not made.
 */
export async function embedSparseQueries(clients: readonly EmbeddingClient[], texts: readonly string[], context: { characterId: string | null; purpose: LlmCallTelemetryContext["purpose"]; requestId?: string },
    hasWeights: (client: EmbeddingClient) => boolean = () => true): Promise<SparseQuery[][]> {
    const queries = texts.map((text) => text.trim());
    const active = clients.filter((client) => isSparseClient(client) && client.enabled() && hasWeights(client));
    if (!queries.some(Boolean) || active.length === 0) return queries.map(() => []);
    const settled = await Promise.allSettled(active.map((client) => embedQueryTexts(client, queries, {
        characterId: context.characterId, purpose: context.purpose, requestId: context.requestId, fallbackIndex: 0,
    })));
    settled.forEach((outcome, index) => {
        if (outcome.status === "rejected") {
            const client = active[index]!;
            console.warn(`[Recall] sparse query of ${client.provider}/${client.model} unavailable; recalling without it: ${outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason)}`);
        }
    });
    return queries.map((query, textIndex) => {
        if (!query) return [];
        const made: SparseQuery[] = [];
        settled.forEach((outcome, index) => {
            const one = outcome.status === "fulfilled" ? sparseQueryOf(active[index]!, outcome.value[textIndex]) : null; // v0.8.19.191
            if (one) made.push(one);
        });
        return made;
    });
}

/**
 * The items scoring above 0 against the query (a token or more in common), the best first (ties by the given order), at
 * most `limit`; each with its score as `similarity`.
 */
/** v0.8.15.150: a short key for a sparse query's weights (its token IDs and weights, as bytes). */
export function sparseWeightsKey(weights: SparseWeights): string {
    return createHash("sha1").update(Buffer.from(weights.ids.buffer, weights.ids.byteOffset, weights.ids.byteLength))
        .update(Buffer.from(weights.weights.buffer, weights.weights.byteOffset, weights.weights.byteLength)).digest("base64");
}

/**
 * v0.8.15.150 (E149-01 of the efficiency review of v0.8.15.149.1): a sparse ranking is not made again while nothing it
 * depends on changed, as the vector searches' results (search-result-cache.ts, v0.8.15.131): the same store file, unchanged
 * since (storeRevision: any write changes the file or its WAL), the same scope and model, the same query weights. Until
 * 149.1 every recall read, decoded and scored all the stored weights again. The last SEARCH_RESULT_CACHE_SIZE are kept.
 * v0.8.15.156 (E151-01 / ML151-01 of the reviews of v0.8.15.151): what `rank` gives back is what is kept, so `rank` gives
 * each item's IDs (and the fields the result needs), not the rows with their stored or decoded weights.
 */
const sparseRankings = new Map<string, ReadonlyArray<{ item: unknown; similarity: number }>>();
export function sparseRankingKey(file: string | null, scope: string, slot: { provider: string; model: string; requestedDimensions: number }, weights: SparseWeights): string | null {
    const revision = file ? storeRevision(file) : null;
    return revision === null ? null : JSON.stringify([file, revision, scope, slot.provider, slot.model, slot.requestedDimensions, sparseWeightsKey(weights)]);
}
export function cachedSparseRanking<T>(key: string | null, rank: () => Array<{ item: T; similarity: number }>): Array<{ item: T; similarity: number }> {
    if (key === null) return rank();
    const kept = sparseRankings.get(key);
    if (kept) { sparseRankings.delete(key); sparseRankings.set(key, kept); return [...kept] as Array<{ item: T; similarity: number }>; }
    const ranked = rank();
    sparseRankings.set(key, [...ranked]);
    while (sparseRankings.size > SEARCH_RESULT_CACHE_SIZE) sparseRankings.delete(sparseRankings.keys().next().value!);
    return ranked;
}

/**
 * v0.8.19.191: the keys a sparse model's query is searched with: its weights, and its dense vector when the model gives one.
 * Each key makes its own list (its own floor) for the rank fusion.
 */
export type SparseKey = "weights" | "dense";
export function sparseKeysOf(query: Pick<SparseQuery, "dense">): SparseKey[] {
    return query.dense ? ["weights", "dense"] : ["weights"];
}
/** v0.8.19.191: the floor of one key's list (the weights': the model's recallFloor; the dense vector's: its denseRecallFloor). */
export function sparseKeyFloor(query: SparseQuery, key: SparseKey): number {
    return key === "dense" ? query.denseRecallFloor ?? denseRecallFloorOf({}) : query.recallFloor;
}
/** v0.8.19.191: the scope a key's ranking is kept under (cachedSparseRanking): the dense vector's apart from the weights'. */
export function sparseKeyScope(scope: string, key: SparseKey): string {
    return key === "dense" ? `${scope}\u0000dense` : scope;
}
/**
 * v0.8.19.191: one key's ranking of stored rows: the weights' (rankBySparse) or the dense vector's (rankByDense). `stored`
 * gives a row's bytes and token count; `weightsOf` may give weights already decoded.
 */
export function rankStoredByKey<T>(query: SparseQuery, key: SparseKey, items: readonly T[], stored: (item: T) => { embedding: Uint8Array; embeddingDimensions: number },
    weightsOf: (item: T) => SparseWeights = (item) => decodeSparseOfRow(stored(item).embedding, stored(item).embeddingDimensions)): Array<{ item: T; similarity: number }> {
    if (key === "weights") return rankBySparse(query.weights, items, weightsOf, items.length);
    return rankByDense(query.dense ?? new Float32Array(), items, (item) => denseOfSparse(stored(item).embedding, stored(item).embeddingDimensions), items.length);
}
/**
 * v0.8.19.191: the items with a dense vector, by cosine with the query's (both of unit length), the best first (ties by the
 * given order), at most `limit`; the floor is applied by the caller (withinRecallFloor), as for the Embedding models.
 */
export function rankByDense<T>(query: Float32Array, items: readonly T[], denseOf: (item: T) => Float32Array | null, limit: number): Array<{ item: T; similarity: number }> {
    const scored: Array<{ item: T; index: number; similarity: number }> = [];
    items.forEach((item, index) => {
        const dense = denseOf(item);
        if (dense && dense.length === query.length) scored.push({ item, index, similarity: denseDot(query, dense) });
    });
    return scored.sort((a, b) => b.similarity - a.similarity || a.index - b.index)
        .slice(0, Math.max(0, limit))
        .map(({ item, similarity }) => ({ item, similarity }));
}
function denseDot(a: Float32Array, b: Float32Array): number {
    let sum = 0;
    for (let index = 0; index < a.length; index++) sum += a[index]! * b[index]!;
    return sum;
}

export function rankBySparse<T>(query: SparseWeights, items: readonly T[], weightsOf: (item: T) => SparseWeights, limit: number): Array<{ item: T; similarity: number }> {
    return items.map((item, index) => ({ item, index, similarity: sparseScore(query, weightsOf(item)) }))
        .filter((hit) => hit.similarity > 0)
        .sort((a, b) => b.similarity - a.similarity || a.index - b.index)
        .slice(0, Math.max(0, limit))
        .map(({ item, similarity }) => ({ item, similarity }));
}
