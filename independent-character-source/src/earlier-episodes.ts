/**
 * v0.8.22.98 (T57, Q14-A and Q34-A: an episode is kept for good and is recalled by the same way as a long-term memory): the
 * episodes older than the window of the recent episodic memory (36 hours, and the ones not yet taken into Long-term Memory) are
 * found by the topic of the conversation, as the long-term memories are: each Embedding model's list (its own recall floor) and
 * the word index's list, put together by rank (long-term-memory-recall.ts modelRecallList, lexicalRecallList; fuseMemoryLists).
 * The query's vector is the one the long-term memory's recall made for the same text (query-embedding-cache.ts: no second call).
 * The episodes' vectors are made at night by the long-term memory's embedding (long-term-memory-embedding.ts), after the night's
 * consolidation; without an Embedding model, or while no episode has a vector (none made at night yet: Long-term Memory off, or
 * not yet), they are found by their words alone (the query is not embedded).
 */
import { CHARACTERS } from "./character.ts";
import type { EmbeddedMemoryCandidate, MemoryEmbeddingSlot, MemoryEmbeddingTarget } from "./long-term-memory-db.ts";
import type { LongTermMemoryWriteStore } from "./long-term-memory-write-store.ts";
import { LongTermMemoryEmbeddingIndexer, type EmbeddingClient } from "./long-term-memory-embedding.ts";
import { boundRecallQueryText, lexicalRecallList, modelRecallList } from "./long-term-memory-recall.ts";
import { LongTermMemoryVectorSearch, fuseMemoryLists, type LongTermMemorySearchResult } from "./long-term-memory-vector-search.ts";
import { batchKeyOf, type RecentEpisodeBatch, type SqliteRecentEpisodes } from "./recent-episodic-state.ts";
import type { CharacterId } from "./types.ts";

/** How many episodes each list gives (as the long-term memory's recall at its least: RECALL_CANDIDATE_MINIMUM). */
const EARLIER_EPISODE_CANDIDATES = 12;

/**
 * The episodes as the long-term memory's embedding and vector search see memories: their vectors are kept beside the episodes
 * (recent-episodic-state.ts). A sparse model's weights are not made for them (their search is the long-term memories' alone).
 */
export class EpisodeVectors {
    private readonly owners = new Map<string, CharacterId>();
    private readonly episodes: SqliteRecentEpisodes;
    /** The Characters whose episodes are given vectors (embedEarlierEpisodes names them). */
    characters: readonly CharacterId[] = [];
    constructor(episodes: SqliteRecentEpisodes) { this.episodes = episodes; }

    memoriesNeedingEmbedding(slot: MemoryEmbeddingSlot, limit = 64): MemoryEmbeddingTarget[] {
        if (slot.provider === "sparse") return [];
        for (const characterId of this.characters) {
            const found = this.episodes.episodesNeedingVectors(characterId, slot, limit);
            if (!found.length) continue;
            for (const hit of found) this.owners.set(hit.id, characterId);
            return found.map((hit) => ({ id: hit.id, characterId, memoryText: hit.memoryText }));
        }
        return [];
    }
    storeEmbeddingBatch(input: Parameters<LongTermMemoryWriteStore["storeEmbeddingBatch"]>[0]): number {
        let stored = 0;
        for (const characterId of new Set(input.map((row) => this.ownerOf(row.id)))) {
            const rows = input.filter((row) => this.ownerOf(row.id) === characterId);
            const slot: MemoryEmbeddingSlot = { provider: rows[0]!.provider, model: rows[0]!.model, requestedDimensions: rows[0]!.requestedDimensions ?? 0 };
            stored += this.episodes.storeVectors(characterId, slot, rows);
        }
        for (const row of input) this.owners.delete(row.id);
        return stored;
    }
    pendingEmbeddingCount(slot: MemoryEmbeddingSlot): number {
        return slot.provider === "sparse" ? 0 : this.characters.reduce((sum, characterId) => sum + this.episodes.episodesWithoutVectors(characterId, slot), 0);
    }
    embeddedMemories(characterId: string, slot: MemoryEmbeddingSlot): EmbeddedMemoryCandidate[] { return this.episodes.episodesWithVectors(characterId as CharacterId, slot); }
    storePath(characterId: string): string { return this.episodes.storePath(characterId as CharacterId); }
    private ownerOf(id: string): CharacterId {
        const owner = this.owners.get(id);
        if (!owner) throw new Error(`the vector of episode ${id} is not of an episode asked for`);
        return owner;
    }
}

/** What finds the earlier episodes: the episodes, and the vector search over their vectors (absent: by their words alone). */
export type EarlierEpisodeSearch = { episodes: SqliteRecentEpisodes; vectors: LongTermMemoryVectorSearch | null };
let search: EarlierEpisodeSearch | null = null;
let indexer: { vectors: EpisodeVectors; embedding: LongTermMemoryEmbeddingIndexer } | null = null;
const indexed = new Set<string>();

/**
 * Set where the Character's process starts (server.ts): the Embedding models of the long-term memory (the first and those
 * beside it; none: by the words alone).
 */
export function setEarlierEpisodeSearch(episodes: SqliteRecentEpisodes | null, client: EmbeddingClient | null = null, additionalClients: readonly EmbeddingClient[] = []): void {
    indexed.clear();
    if (!episodes) { search = null; indexer = null; return; }
    const vectors = new EpisodeVectors(episodes);
    const enabled = client !== null && [client, ...additionalClients].some((one) => one.enabled());
    search = { episodes, vectors: enabled ? new LongTermMemoryVectorSearch(vectors, client!, additionalClients) : null };
    indexer = enabled ? { vectors, embedding: new LongTermMemoryEmbeddingIndexer(vectors, client!, additionalClients, "episodes") } : null;
}

/**
 * T169: what gives the Characters' episodes their vectors (the word index made whole first); null without an Embedding model.
 * The night's embedding (embedEarlierEpisodes) and the memory settling (memory-settle.ts) both use it.
 */
export function earlierEpisodeIndexer(characterIds: readonly string[]): LongTermMemoryEmbeddingIndexer | null {
    if (!search) return null;
    for (const characterId of characterIds) wordsMadeWhole(characterId as CharacterId);
    if (!indexer) return null;
    indexer.vectors.characters = characterIds as CharacterId[];
    return indexer.embedding;
}

/** At night, after the consolidation: every episode without a vector of a model is given one (and the word index made whole). */
export async function embedEarlierEpisodes(characterIds: readonly string[]): Promise<void> {
    const embedding = earlierEpisodeIndexer(characterIds);
    if (!embedding) return;
    try { await embedding.indexPending(); }
    catch (error) { console.warn(`[RecentMemory] the episodes' vectors were not all made (tried again the next night): ${error instanceof Error ? error.message : String(error)}`); }
}

/** The word index made whole once in a process (the batches kept before it was there; a copy of the episodes). */
function wordsMadeWhole(characterId: CharacterId): void {
    if (!search || indexed.has(characterId)) return;
    const added = search.episodes.indexMissingWords(characterId);
    indexed.add(characterId);
    if (added) console.log(`[RecentMemory] ${CHARACTERS[characterId]?.name ?? characterId}: ${added} batches of episodes put into the word index`);
}

/** Each Embedding model's list of episodes for the query (its recall floor), or none when the query cannot be embedded now. */
async function vectorLists(characterId: CharacterId, queryText: string): Promise<LongTermMemorySearchResult[][]> {
    const vectors = search?.vectors;
    // no episode of the Character has a vector yet (none made at night: long-term memory off, or not yet): the query is not embedded
    if (!vectors?.enabled() || !search!.episodes.hasVectors(characterId)) return [];
    let query: Awaited<ReturnType<LongTermMemoryVectorSearch["embedQuery"]>>;
    try { query = await vectors.embedQuery(queryText, characterId); }
    catch (error) {
        console.warn(`[RecentMemory] the earlier episodes are looked for by their words alone (the query was not embedded): ${error instanceof Error ? error.message : String(error)}`);
        return [];
    }
    if (!query) return [];
    const models = await vectors.searchEachModel(characterId, query, EARLIER_EPISODE_CANDIDATES);
    return models.map((one) => modelRecallList(one.results, new Set(), one.recallFloor, EARLIER_EPISODE_CANDIDATES)).filter((list) => list.length > 0);
}

/**
 * The batches of the episodes older than the window (`inWindow`: the keys of the batches already in it) whose topic is the
 * query's, the best first: the Embedding models' lists and the words' list put together by rank, as the long-term memories'.
 */
export async function earlierEpisodeBatches(characterId: CharacterId, queryText: string, inWindow: ReadonlySet<string>): Promise<RecentEpisodeBatch[]> {
    const text = boundRecallQueryText(queryText);
    if (!search || !text.trim()) return [];
    wordsMadeWhole(characterId);
    const words = lexicalRecallList(search.episodes.episodesWithWords(characterId, text, EARLIER_EPISODE_CANDIDATES), new Set(), EARLIER_EPISODE_CANDIDATES);
    const lists = [...await vectorLists(characterId, text), ...(words.length ? [words] : [])];
    const keys = [...new Set(fuseMemoryLists(lists).map((hit) => batchKeyOf(hit.id)))].filter((key) => !inWindow.has(key));
    return search.episodes.batchesOf(characterId, keys);
}
