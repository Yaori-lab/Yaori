import type { LexicalMemoryCandidate } from "./long-term-memory-db.ts";
import type { LongTermMemoryWriteStore } from "./long-term-memory-write-store.ts";
import type { LongTermMemorySearchResult } from "./long-term-memory-vector-search.ts";

export type RecallFallbackMode = "lexical";

function toSearchResult(candidate: LexicalMemoryCandidate): LongTermMemorySearchResult {
    return {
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
        similarity: candidate.lexicalScore,
    };
}

/**
 * Local LongMemory fallback retrieval.
 *
 * v0.8.2.16.x removes the historical model-assisted reranker entirely. When the embedding
 * lane is unavailable or produces no candidates, Recall falls back to SQLite FTS5/trigram
 * matching only; no conversation model, API key, network request, or LLM budget is involved.
 */
export class LongTermMemoryFallbackSearch {
    private readonly database: Pick<LongTermMemoryWriteStore, "lexicalMemoryCandidates">;

    constructor(database: Pick<LongTermMemoryWriteStore, "lexicalMemoryCandidates">) {
        this.database = database;
    }

    enabled(): boolean {
        return true;
    }

    preferredMode(): RecallFallbackMode {
        return "lexical";
    }

    searchLexical(characterId: string, queryText: string, limit = 10): LongTermMemorySearchResult[] {
        return this.database.lexicalMemoryCandidates(characterId, queryText, limit)
            .map((candidate) => toSearchResult(candidate));
    }

    async search(characterId: string, queryText: string, limit = 10): Promise<LongTermMemorySearchResult[]> {
        return this.searchLexical(characterId, queryText, limit);
    }
}
