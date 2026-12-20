/**
 * v0.8.15.130 (E129-02 and E129-03 of the efficiency review of v0.8.15.129: fixed together with the attached investigation): the vector of a recall query is made once per Embedding model and text, and used again. A turn evaluated
 * again with the same history (a nudge), a stimulus repeated, or research topics read again while only one of them
 * changed asked the Embedding model for the same vector each time. Now, for each client:
 * - a text already made is not sent again (the last QUERY_EMBEDDING_CACHE_SIZE texts are kept, least recently used
 *   first out);
 * - a text being made is waited for, not sent a second time;
 * - the same text twice in one request is sent once.
 * Only query vectors are kept (a document's vector is stored with the document). The search itself is not cached, so
 * new knowledge or memories are found at once. The one place for Long-term Memory and Research results.
 */
import { type EmbeddingClient, type SparseWeights } from "./embedding-client.ts";
import type { LlmCallTelemetryContext } from "./llm-call-telemetry.ts";
import { decodeSparseOfRow, denseOfSparse, encodeSparse, encodeSparseRow, SPARSE_WITH_DENSE } from "./sparse-embedding.ts";

export const QUERY_EMBEDDING_CACHE_SIZE = 256;
/**
 * v0.8.15.144 (E1431-01): a sparse model's query is kept here too, as its weights (`vector` is then empty; v0.8.19.191: a
 * sparse model with its dense vector keeps that vector in `vector`).
 */
export type QueryVector = { model: string; vector: number[]; sparse?: SparseWeights };
type ClientCache = { made: Map<string, QueryVector>; making: Map<string, Promise<QueryVector | null>> };
const caches = new WeakMap<EmbeddingClient, ClientCache>();

function cacheOf(client: EmbeddingClient): ClientCache {
    let cache = caches.get(client);
    if (!cache) { cache = { made: new Map(), making: new Map() }; caches.set(client, cache); }
    return cache;
}
function remember(cache: ClientCache, text: string, made: QueryVector): void {
    cache.made.delete(text);
    cache.made.set(text, made);
    while (cache.made.size > QUERY_EMBEDDING_CACHE_SIZE) cache.made.delete(cache.made.keys().next().value!);
}

/**
 * v0.8.15.139 (put them in the saved Active Context record): a query vector kept on disk with the
 * Active Context it was made for (active-context-persistence.ts), so a start does not ask the Embedding model again for
 * the vectors of the topics it already had. Keyed by kind, model and dimensions asked for; the vector is little-endian
 * float32 in base64.
 */
export type StoredQueryVector = { text: string; provider: string; model: string; requestedDimensions: number; vector: string };
export const MAX_STORED_QUERY_VECTORS = 32;
type Slot = { provider: string; model: string; requestedDimensions?: number };
const sameSlot = (a: Slot, b: Slot): boolean => a.provider === b.provider && a.model === b.model && (a.requestedDimensions ?? 0) === (b.requestedDimensions ?? 0);

export function storedQueryVector(text: string, slot: Slot, vector: ArrayLike<number>): StoredQueryVector {
    return storedQueryBytes(text, slot, new Uint8Array(new Float32Array(Array.from(vector)).buffer));
}
/** v0.8.15.144 (E1431-01): a sparse model's query weights kept the same way (encodeSparse's bytes in base64; provider "sparse"). */
export function storedSparseQuery(text: string, slot: Slot, weights: SparseWeights): StoredQueryVector {
    return storedQueryBytes(text, { provider: "sparse", model: slot.model, requestedDimensions: 0 }, encodeSparse(weights));
}
/**
 * v0.8.19.191: a sparse model's query as recall made it: storedSparseQuery; a model with its dense vector (slot dimension
 * SPARSE_WITH_DENSE) keeps the token count first (uint32, little-endian), then the weights and the dense vector as a row
 * stores them (sparse-embedding.ts encodeSparseRow).
 */
export function storedSparseQueryOf(text: string, query: Slot & { weights: SparseWeights; dense?: Float32Array }): StoredQueryVector {
    if (query.requestedDimensions !== SPARSE_WITH_DENSE) return storedSparseQuery(text, query, query.weights);
    const weights = query.weights;
    const row = encodeSparseRow(weights, query.dense);
    const bytes = new Uint8Array(4 + row.byteLength);
    new DataView(bytes.buffer).setUint32(0, weights.ids.length, true);
    bytes.set(row, 4);
    return storedQueryBytes(text, { provider: "sparse", model: query.model, requestedDimensions: SPARSE_WITH_DENSE }, bytes);
}
/** v0.8.19.191: a sparse model's stored query read back (storedSparseQuery's bytes); null when they are not of that form. */
function seededSparseQuery(bytes: Uint8Array, model: string, slot: Slot): QueryVector | null {
    const withDense = slot.requestedDimensions === SPARSE_WITH_DENSE;
    const count = withDense ? (bytes.byteLength >= 4 ? new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) : -1) : bytes.byteLength / 8;
    const row = withDense ? bytes.subarray(4) : bytes;
    let sparse: SparseWeights;
    let dense: Float32Array | null;
    try { sparse = decodeSparseOfRow(row, count); dense = denseOfSparse(row, count); } catch { return null; }
    if (!Array.from(sparse.weights).every((weight) => Number.isFinite(weight) && weight > 0)) return null;
    if (withDense !== Boolean(dense)) return null; // a model with its dense vector needs it; one without has none
    return { model, vector: dense ? Array.from(dense) : [], sparse };
}
/** v0.8.19.191: what one text's answer made (a vector, a sparse model's weights, or both); null when nothing. */
function madeQueryOf(result: { model: string; vectors: number[][]; sparse?: SparseWeights[] }, index: number): QueryVector | null {
    const vector = result.vectors[index];
    const sparse = result.sparse?.[index]; // v0.8.15.144: a sparse model answers weights, not a vector
    if (sparse) return { model: result.model, vector: vector ?? [], sparse }; // v0.8.19.191: and its dense vector, when it gives one
    return vector ? { model: result.model, vector } : null;
}
function storedQueryBytes(text: string, slot: Slot, bytes: Uint8Array): StoredQueryVector {
    const encoded = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { text, provider: slot.provider, model: slot.model, requestedDimensions: slot.requestedDimensions ?? 0, vector: encoded.toString("base64") };
}
export function validStoredQueryVector(value: unknown): value is StoredQueryVector {
    const v = value as StoredQueryVector | undefined;
    return Boolean(v) && typeof v!.text === "string" && v!.text.trim().length > 0 && v!.text.length <= 100_000
        && typeof v!.provider === "string" && typeof v!.model === "string" && Number.isSafeInteger(v!.requestedDimensions)
        && v!.requestedDimensions >= 0 && typeof v!.vector === "string" && (v!.vector.length > 0 || v!.provider === "sparse") && v!.vector.length <= 65_536;
}
/** The stored vectors of `client`'s kind, model and dimensions are used as made (nothing is sent for them). */
export function seedQueryVectors(client: EmbeddingClient, slot: Slot, stored: readonly StoredQueryVector[]): void {
    const cache = cacheOf(client);
    for (const item of stored) {
        if (!sameSlot(item, slot) || cache.made.has(item.text.trim())) continue;
        const bytes = Buffer.from(item.vector, "base64");
        if (slot.provider === "sparse") {
            // v0.8.15.144: the weights as encodeSparse wrote them (8 bytes a token; none is allowed). v0.8.19.191: seededSparseQuery.
            const made = seededSparseQuery(new Uint8Array(bytes), client.model, slot);
            if (made) remember(cache, item.text.trim(), made);
            continue;
        }
        const vector = seededDenseVector(bytes, slot);
        if (vector) remember(cache, item.text.trim(), { model: client.model, vector });
    }
}
/**
 * A stored dense vector as it was made, or null when its record is damaged: whole float32 values, every one finite, and
 * (v0.8.19.202) as many as the dimensions it says it was asked with. A vector of another length used to be taken as it was,
 * and every memory was then left out of that topic's search; it is made again instead.
 */
function seededDenseVector(bytes: Buffer, slot: Slot): number[] | null {
    if (bytes.byteLength === 0 || bytes.byteLength % 4 !== 0) return null;
    const vector = Array.from(new Float32Array(new Uint8Array(bytes).buffer)); // a copy: base64 decoding gives any byte offset
    if (!vector.every(Number.isFinite)) return null;
    const asked = slot.requestedDimensions ?? 0;
    return asked > 0 && vector.length !== asked ? null : vector;
}

/**
 * The query vectors of `texts` (trimmed; an empty text gives null), by `client`, each made at most once. A failure is
 * thrown to every caller waiting for it, and nothing is kept, so the next call tries again.
 */
export async function embedQueryTexts(client: EmbeddingClient, texts: readonly string[], telemetry: LlmCallTelemetryContext): Promise<Array<QueryVector | null>> {
    const cache = cacheOf(client);
    const wanted = texts.map((text) => text.trim());
    const toMake = [...new Set(wanted.filter((text) => text && !cache.made.has(text) && !cache.making.has(text)))];
    if (toMake.length) {
        const request = client.embed(toMake, undefined, "query", telemetry); // v0.8.19.74: its model's time-out (5 minutes when none)
        toMake.forEach((text, index) => {
            const one = request.then((result) => {
                const made = madeQueryOf(result, index); // v0.8.19.191
                if (made) remember(cache, text, made);
                return made;
            }).finally(() => { cache.making.delete(text); });
            one.catch(() => undefined); // awaited below by every caller; this only keeps an unwaited copy quiet
            cache.making.set(text, one);
        });
    }
    return await Promise.all(wanted.map(async (text) => {
        if (!text) return null;
        const made = cache.made.get(text);
        if (made) { remember(cache, text, made); return made; }
        return await (cache.making.get(text) ?? Promise.resolve(null));
    }));
}
