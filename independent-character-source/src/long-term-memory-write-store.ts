import type { StoredMessage } from "./types.ts";
import type {
    ActiveMemoryLookup,
    AcquiredIdentityChange,
    AcquiredIdentityRecord,
    CharacterConsolidationState,
    ConsolidationRun,
    EmbeddedMemoryCandidate,
    LexicalMemoryCandidate,
    LongTermMemoryHistoryEntry,
    LongTermMemoryInsert,
    LongTermMemoryRelation,
    MemoryEmbeddingSlot,
    MemoryEmbeddingTarget,
    RawEpisodeInterpretationStatus,
    RawMemoryEpisodeInsert,
    RecentLongTermMemory,
} from "./long-term-memory-db.ts";

export interface LongTermMemoryWriteStore {
    readonly dbPath: string;
    schemaVersion(): number;
    latestRun(): ConsolidationRun | null;
    latestHandledScheduleDate(): string | null;
    latestSnapshotCutoff(): string | null;
    recordRun(input: {
        scheduleDateJst: string;
        windowStartedAt: string | null;
        snapshotCutoffAt: string | null;
        lastActivityAt: string | null;
        preparedAt: string;
        status: "prepared" | "empty";
    }): ConsolidationRun;
    runMessageScope(runId: string): Map<string, Set<string>>;
    runById(id: string): ConsolidationRun | null;
    /** v0.8.22.77: no run is asked for while long-term memory is off (v0.8.13.8.2 to 0.8.22.76: deferMemoryEdits left out memory-edit re-extractions). */
    nextPendingRun(): ConsolidationRun | null;
    recoverInterruptedRuns(): number;
    markRunProcessing(id: string): void;
    markRunPrepared(id: string, note?: string | null): void;
    markRunCompleted(id: string, completedAt: string): void;
    markRunFailed(id: string, error: string): void;
    characterState(characterId: string): CharacterConsolidationState | null;
    markCharacterConsolidated(characterId: string, cutoffAt: string, runId: string, updatedAt: string): void;
    ensureRawEpisode(input: RawMemoryEpisodeInsert): string;
    markRawEpisodeInterpretation(input: {
        runId: string;
        characterId: string;
        batchKey: string;
        status: RawEpisodeInterpretationStatus;
        model?: string | null;
        errorSummary?: string | null;
        updatedAt: string;
    }): void;
    rawEpisodeCount(characterId?: string): number;
    /** v0.8.22.92 (T76): the batches refused (to be tried again) and those that failed. */
    rawEpisodeCounts(): { refused: number; failed: number };
    /** v0.8.22.92 (T76): the messages of the run's completed batches (a run going on from where it stopped leaves them out). */
    completedMessageIds(runId: string, characterId: string): Set<string>;
    /** v0.8.22.90 (T65, Q33-A): the batches every model refused (their records), oldest first, to be tried again (v0.8.22.92: of completed runs). */
    blockedBatches(characterId: string): Array<{ runId: string; batchKey: string; chatId: string; messages: StoredMessage[]; memory?: string }>;
    /** v0.8.22.90 (T65): a batch tried again kept refused when the try did not complete it. */
    keepBlockedIfNotDone(characterId: string, runId: string, batchKey: string, at: string): void;
    /** v0.8.22.90 (T65, R15): a refused batch too large for the model now, cut in one step into refused parts. */
    splitBlockedBatch(characterId: string, runId: string, batchKey: string, parts: ReadonlyArray<{ batchKey: string; messages: readonly StoredMessage[]; transcriptJson: string }>, at: string): void;
    activeMemoriesByIds(characterId: string, memoryIds: readonly string[]): ActiveMemoryLookup[];
    commitBatch(input: {
        runId: string;
        characterId: string;
        batchKey: string;
        chatId: string;
        sourceMessageStartId: string;
        sourceMessageEndId: string;
        completedAt: string;
        memories: LongTermMemoryInsert[];
        acquiredIdentityChanges?: AcquiredIdentityChange[];
        batchStatus?: "interpreted" | "policy_blocked";
        errorSummary?: string | null;
        interpretationModel?: string | null;
    }): number;
    acquiredIdentities(characterId: string, includeInactive?: boolean): AcquiredIdentityRecord[];
    memoryCount(characterId?: string): number;
    /** `held` (T132): only the memories of the memory read (readingMemory, else the persona unit in front); without it every active memory. */
    recentMemories(characterId?: string, limit?: number, held?: boolean): RecentLongTermMemory[];
    /** T132 (0.9.16.2): `read` done reading the Character's long-term memories of `memory` (optional for a store without memories of persona units). */
    readingMemory?<T>(characterId: string, memory: string | undefined, read: () => T): T;
    memoryHistory(characterId?: string, limit?: number): LongTermMemoryHistoryEntry[];
    memoryRelations(memoryIds?: string | readonly string[]): LongTermMemoryRelation[];
    lexicalMemoryCandidates(characterId: string, queryText: string, limit?: number): LexicalMemoryCandidate[];
    /** v0.8.19.1 Keyword Recall: the memories that hold a rare word of the message being answered (optional for a store without it). */
    keywordMemoryCandidates?(characterId: string, queryText: string, limit?: number): LexicalMemoryCandidate[];
    /** v0.8.19.42: the memories holding any of the words, the oldest ("first") or the newest ("last") first (optional). */
    orderedMemoryCandidates?(characterId: string, words: readonly string[], which: "first" | "last", limit?: number): LexicalMemoryCandidate[];
    // v0.8.15.40: a vector is the one of its kind of embedding (MemoryEmbeddingSlot); a memory keeps one of each kind.
    memoriesNeedingEmbedding(slot: MemoryEmbeddingSlot, limit?: number): MemoryEmbeddingTarget[];
    storeEmbeddingBatch(input: Array<{
        id: string;
        provider: MemoryEmbeddingSlot["provider"];
        model: string;
        /** v0.8.15.138: the dimensions asked for (0, or absent: the model's own). */
        requestedDimensions?: number;
        dimensions: number;
        embedding: Uint8Array;
        updatedAt: string;
    }>): number;
    embeddingCount(slot: MemoryEmbeddingSlot, characterId?: string): number;
    pendingEmbeddingCount(slot: MemoryEmbeddingSlot): number;
    embeddedMemories(characterId: string, slot: MemoryEmbeddingSlot): EmbeddedMemoryCandidate[];
    preparedRunCount(): number;
    pendingRunCount(): number;
    close(): void;
}
