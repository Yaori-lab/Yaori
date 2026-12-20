/**
 * v0.8.15.130 (the floor follows how many hit: only the top by similarity with many hits, even 0.11 as a candidate with none): the similarity a recalled item needs, by how many reach it. The one rule for
 * Long-term Memory (long-term-memory-recall.ts) and Research results (semantic-knowledge-recall.ts).
 * - Usually the floor (0.22 before v0.8.15.142, now each Embedding model's own: models.json embeddingModels recallFloor).
 * - When nothing reaches it, half of it (0.11 for 0.22): a weaker match is still a candidate.
 * - When more reach it than can be used, only the most similar ones go on (withinRecallFloor).
 *
 * v0.8.15.142 (a floor per Embedding model): the floor is each Embedding model's, applied to
 * that model's own list before the lists are put together by rank (rank-fusion.ts). A model without one written uses
 * RECALL_SIMILARITY_FLOOR (the value of the specification; models.json ships it written for every model).
 */
export const RECALL_SIMILARITY_FLOOR = 0.22;
export const RECALL_SIMILARITY_FLOOR_WHEN_NONE = 0.11;

/** The floor for these similarities: `floor`, or half of it when none reaches `floor`. */
export function recallSimilarityFloor(similarities: Iterable<number>, floor = RECALL_SIMILARITY_FLOOR): number {
    for (const similarity of similarities) if (similarity >= floor) return floor;
    return floor === RECALL_SIMILARITY_FLOOR ? RECALL_SIMILARITY_FLOOR_WHEN_NONE : floor / 2;
}

/**
 * v0.8.15.142: one Embedding model's list as it goes into the rank fusion: the hits from its floor (or half of it when
 * none reaches it), at most `limit`, the most similar first (ties in the given order).
 */
export function withinRecallFloor<T extends { similarity: number }>(hits: readonly T[], floor: number, limit: number): T[] {
    const kept = recallSimilarityFloor(hits.map((hit) => hit.similarity), floor);
    // v0.8.15.149 (E148-02 of the efficiency review of v0.8.15.148): a list already best first (rankBySparse's, the vector
    // search's) is not sorted again; the result is the same (the order of ties is kept either way).
    if (hits.every((hit, index) => index === 0 || hits[index - 1]!.similarity >= hit.similarity)) {
        return hits.filter((hit) => hit.similarity >= kept).slice(0, Math.max(0, limit));
    }
    return hits.map((hit, index) => ({ hit, index }))
        .filter(({ hit }) => hit.similarity >= kept)
        .sort((a, b) => b.hit.similarity - a.hit.similarity || a.index - b.index)
        .slice(0, Math.max(0, limit))
        .map(({ hit }) => hit);
}

/** v0.8.15.142: a floor written in models.json (0 to 1); anything else is not one. */
export function validRecallFloor(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

/**
 * v0.8.15.142: the floor of an Embedding model (its models.json recallFloor), or the specification's when it has none.
 * v0.8.15.143: a sparse model's own default is 0 (a token or more in common, as BM25's list; its scores are not cosines).
 */
export const SPARSE_RECALL_FLOOR = 0;
export function recallFloorOf(client: { recallFloor?: number; provider?: string }): number {
    if (validRecallFloor(client.recallFloor)) return client.recallFloor;
    return client.provider === "sparse" ? SPARSE_RECALL_FLOOR : RECALL_SIMILARITY_FLOOR;
}
/**
 * v0.8.19.191: the floor of a sparse model's dense vector (its models.json denseRecallFloor), or the specification's for
 * vectors (RECALL_SIMILARITY_FLOOR): the dense vector's scores are cosines, as an Embedding model's.
 */
export function denseRecallFloorOf(client: { denseRecallFloor?: number }): number {
    return validRecallFloor(client.denseRecallFloor) ? client.denseRecallFloor : RECALL_SIMILARITY_FLOOR;
}
