/**
 * v0.8.15.142 (the results are put together by rank (RRF), the dense lists of several Embedding models too): the one way lists of recall candidates are put together — Reciprocal Rank Fusion. Each list is in its own
 * order (an Embedding model's by similarity, BM25's by its match), already cut by its own floor; an item's fused score
 * is the sum over the lists it is in of 1 / (RRF_K + its rank there), rank 1 the first. Scores of different searches
 * (cosine similarities of different models, a BM25 match) are never compared with each other, only their ranks.
 * Used by Long-term Memory (long-term-memory-recall.ts, long-term-memory-vector-search.ts) and Research results
 * (semantic-knowledge-recall.ts, semantic-knowledge-vector-search.ts).
 */
export const RRF_K = 60;

export type FusedItem<T> = {
    key: string;
    /** The item as the list that ranks it highest has it. */
    item: T;
    /** Σ 1 / (RRF_K + rank). */
    score: number;
    /** Its rank in each list (1 the first; null when not in that list), in the order of the lists. */
    ranks: Array<number | null>;
};

/**
 * The lists put together: one entry per key, the highest fused score first; a tie goes to the better best rank, then
 * to the earlier list, then to the key (so the order never depends on the order IDs happen to come in).
 */
export function reciprocalRankFusion<T>(lists: ReadonlyArray<readonly T[]>, keyOf: (item: T) => string): FusedItem<T>[] {
    const fused = new Map<string, FusedItem<T> & { best: number; firstList: number }>();
    lists.forEach((list, listIndex) => {
        const seen = new Set<string>();
        let rank = 0;
        for (const item of list) {
            const key = keyOf(item);
            if (seen.has(key)) continue; // an item counts once per list, at its best place
            seen.add(key);
            rank += 1;
            let entry = fused.get(key);
            if (!entry) {
                entry = { key, item, score: 0, ranks: lists.map(() => null), best: rank, firstList: listIndex };
                fused.set(key, entry);
            } else if (rank < entry.best) {
                entry.item = item;
                entry.best = rank;
            }
            entry.score += 1 / (RRF_K + rank);
            entry.ranks[listIndex] = rank;
        }
    });
    return [...fused.values()]
        .sort((a, b) => b.score - a.score || a.best - b.best || a.firstList - b.firstList || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
        .map(({ key, item, score, ranks }) => ({ key, item, score, ranks }));
}

/**
 * The fused score as a share of the highest one `listCount` lists can give (every list ranking it first): 0 to 1. Used
 * where a fused order has to sit in a range of scores (Research results's tiers of the current question and the context).
 */
export function fusedShare(score: number, listCount: number): number {
    if (listCount <= 0 || !Number.isFinite(score) || score <= 0) return 0;
    return Math.min(1, score / (listCount / (RRF_K + 1)));
}
