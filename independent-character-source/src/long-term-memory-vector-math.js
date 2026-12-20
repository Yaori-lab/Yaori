/**
 * v0.8.15.32: the stored vectors and the query vector are length 1 (long-term-memory-embedding.ts
 * unitVector), so their cosine is the dot product; the lengths are not computed again for every comparison.
 */
export function cosineSimilarity(a, b) {
    if (!a || !b || a.length !== b.length || a.length === 0) return -1;
    let dot = 0;
    for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
    return Math.max(-1, Math.min(1, dot));
}

export function rankByCosineSimilarity(query, candidates, limit) {
    const safeLimit = Math.max(1, Math.trunc(limit || 1));
    return candidates
        .map((candidate) => ({
            id: candidate.id,
            similarity: cosineSimilarity(query, candidate.embedding),
        }))
        .filter((item) => Number.isFinite(item.similarity) && item.similarity >= -1 && item.similarity <= 1)
        .sort((a, b) => b.similarity - a.similarity || String(a.id).localeCompare(String(b.id)))
        .slice(0, safeLimit);
}
