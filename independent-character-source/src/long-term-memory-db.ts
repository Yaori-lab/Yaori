export type ConsolidationRunStatus = "prepared" | "empty" | "processing" | "completed" | "failed" | "cancelled";
export type ConsolidationRunKind = "daily" | "import";

export type ConsolidationRun = {
    id: string;
    runKind: ConsolidationRunKind;
    importLabel: string | null;
    scheduleDateJst: string;
    windowStartedAt: string | null;
    snapshotCutoffAt: string | null;
    lastActivityAt: string | null;
    preparedAt: string;
    status: ConsolidationRunStatus;
    completedAt: string | null;
    error: string | null;
};

export type CharacterConsolidationState = {
    characterId: string;
    lastConsolidatedAt: string | null;
    lastRunId: string | null;
    updatedAt: string;
};

export type RawEpisodeInterpretationStatus = "pending" | "interpreted" | "policy_blocked" | "error";

export type RawMemoryEpisodeInsert = {
    runId: string;
    characterId: string;
    batchKey: string;
    chatId: string;
    sourceMessageStartId: string;
    sourceMessageEndId: string;
    occurredAtStart: string | null;
    occurredAtEnd: string | null;
    messageCount: number;
    transcriptJson: string;
    createdAt: string;
};

export type MemoryReconciliationType = "new" | "duplicate" | "update" | "correction" | "contradiction";

export type AcquiredIdentityFormationMode = "gradual" | "transformative" | "self_reflection";
export type AcquiredIdentityStatus = "candidate" | "active" | "challenged" | "retired" | "superseded";
export type AcquiredIdentityOperation = "new" | "reinforce" | "revise" | "challenge" | "retire";

export type AcquiredIdentityChange = {
    statement: string;
    formationMode: AcquiredIdentityFormationMode;
    operation: AcquiredIdentityOperation;
    targetIdentityId?: string | null;
    confidence: number;
    centrality: number;
    stability: number;
    sourceMessageIds: string[];
    reason?: string | null;
};

export type AcquiredIdentityRecord = {
    id: string;
    characterId: string;
    statement: string;
    formationMode: AcquiredIdentityFormationMode;
    confidence: number;
    centrality: number;
    stability: number;
    evidenceCount: number;
    status: AcquiredIdentityStatus;
    createdAt: string;
    updatedAt: string;
    lastConfirmedAt: string | null;
    supersededById: string | null;
    retiredReason: string | null;
};

export type LongTermMemoryInsert = {
    memoryText: string;
    occurredAt: string;
    sourceChatId: string;
    sourceMessageStartId: string;
    sourceMessageEndId: string;
    /** v0.8.22.84 (Q39-A): every message the memory cites as its evidence, in conversation order (start and end: the first and last of them). */
    sourceMessageIds: string[];
    importance: number;
    confidence: number;
    extractionModel: string | null;
    reconciliationType?: MemoryReconciliationType;
    targetMemoryId?: string | null;
};

/**
 * v0.8.15.40: which vector of a memory: the kind of embedding ("openai", "google" = Gemini,
 * "openai-compatible" = a local LLM) and its model.
 */
export type MemoryEmbeddingSlot = {
    /** v0.8.15.143: "sparse" is a sparse model's weights (kept in their own table). */
    provider: "openai" | "google" | "openai-compatible" | "sparse";
    model: string;
    /** v0.8.15.138: the dimensions asked for (0: the model's own); another number keeps its own vectors. */
    requestedDimensions: number;
};

export type MemoryEmbeddingTarget = {
    id: string;
    characterId: string;
    memoryText: string;
};

export type EmbeddedMemoryCandidate = {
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
    embeddingModel: string;
    embeddingDimensions: number;
    embedding: Uint8Array;
};

export type LexicalMemoryCandidate = {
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
    lexicalScore: number;
};

export type ActiveMemoryLookup = Omit<LexicalMemoryCandidate, "lexicalScore">;

export type RecentLongTermMemory = ActiveMemoryLookup & {
    extractionModel: string | null;
    createdAt: string;
};

export type LongTermMemoryHistoryEntry = {
    id: string;
    characterId: string;
    memoryText: string;
    occurredAt: string | null;
    importance: number | null;
    confidence: number | null;
    status: string;
    supersededById: string | null;
    supersededReason: string | null;
    extractionModel: string | null;
    createdAt: string;
    updatedAt: string;
};

export type LongTermMemoryRelation = {
    sourceMemoryId: string;
    targetMemoryId: string;
    relationType: string;
    sourceRunId: string | null;
    createdAt: string;
};
