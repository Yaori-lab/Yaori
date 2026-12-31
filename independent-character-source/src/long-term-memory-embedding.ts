import { getLongMemoryAdditionalEmbeddingConfigs, getLongMemoryEmbeddingConfig } from "./config.ts";
import type { MemoryEmbeddingSlot } from "./long-term-memory-db.ts";
import type { LongTermMemoryWriteStore } from "./long-term-memory-write-store.ts";
import {
    DisabledEmbeddingClient,
    GeminiEmbeddingClient,
    OpenAICompatibleEmbeddingClient,
    OpenAIEmbeddingClient,
    createEmbeddingClient,
    embeddingTimeoutSignal,
    type EmbeddingBatchResult,
    type EmbeddingClient,
    type EmbeddingPurpose,
    EMBEDDING_INPUT_MAX_CHARS,
} from "./embedding-client.ts";

import { encodeSparseRow } from "./sparse-embedding.ts";

export const LONG_MEMORY_EMBEDDING_BATCH_SIZE = 64;
/** v0.8.22.98 (T57): what the embedding gives vectors to: the long-term memories, or the episodes kept (earlier-episodes.ts). */
export type EmbeddingTargets = Pick<LongTermMemoryWriteStore, "memoriesNeedingEmbedding" | "storeEmbeddingBatch" | "pendingEmbeddingCount">;
/** v0.8.22.83 (memory text is kept whole): what of a memory is sent to an Embedding model, its first EMBEDDING_INPUT_MAX_CHARS characters. */
export function embeddingInputOf(memoryText: string): string {
    return Array.from(memoryText).slice(0, EMBEDDING_INPUT_MAX_CHARS).join("");
}

export {
    DisabledEmbeddingClient,
    GeminiEmbeddingClient,
    OpenAICompatibleEmbeddingClient,
    OpenAIEmbeddingClient,
    createEmbeddingClient,
    embeddingTimeoutSignal,
    type EmbeddingBatchResult,
    type EmbeddingClient,
    type EmbeddingPurpose,
};

export function createLongMemoryEmbeddingClient(): EmbeddingClient {
    const config = getLongMemoryEmbeddingConfig();
    if (!config.enabled) return new DisabledEmbeddingClient();
    return createEmbeddingClient(config);
}
/** v0.8.15.127: the clients of the Embedding models used beside the first (models.json longMemory.additionalEmbeddings). */
export function createLongMemoryAdditionalEmbeddingClients(): EmbeddingClient[] {
    return getLongMemoryAdditionalEmbeddingConfigs().map((config) => createEmbeddingClient(config));
}

/** v0.8.15.40: the vector of a memory the client makes and searches (its kind and model); a disabled client is an error. */
export function embeddingSlot(client: Pick<EmbeddingClient, "provider" | "model"> & Partial<Pick<EmbeddingClient, "requestedDimensions">>): MemoryEmbeddingSlot {
    if (client.provider === "none") throw new Error("No embedding is in use for long-term memory");
    // v0.8.15.138: and the dimensions asked for (0: the model's own).
    return { provider: client.provider, model: client.model, requestedDimensions: client.requestedDimensions ?? 0 };
}

/**
 * v0.8.15.32: every vector is made length 1 before it is stored or searched with, so the search
 * compares by the dot product alone (long-term-memory-vector-math.js). OpenAI returns length-1 vectors; Gemini does not
 * when fewer than 3072 dimensions are asked for. A vector of length 0 or with a non-finite value is an error.
 */
export function unitVector(vector: ArrayLike<number>): Float32Array {
    let sum = 0;
    for (let i = 0; i < vector.length; i++) sum += vector[i]! * vector[i]!;
    const length = Math.sqrt(sum);
    if (!Number.isFinite(length) || length === 0) throw new Error("An embedding vector must have a finite, non-zero length");
    const values = new Float32Array(vector.length);
    for (let i = 0; i < vector.length; i++) values[i] = vector[i]! / length;
    return values;
}

export function encodeEmbedding(vector: readonly number[]): Buffer {
    const values = unitVector(vector);
    return Buffer.from(values.buffer.slice(values.byteOffset, values.byteOffset + values.byteLength));
}

export function decodeEmbedding(blob: Uint8Array, dimensions: number): Float32Array {
    if (!Number.isInteger(dimensions) || dimensions <= 0) throw new Error("Invalid embedding dimensions");
    if (blob.byteLength !== dimensions * Float32Array.BYTES_PER_ELEMENT) {
        throw new Error(`Embedding byte length mismatch: ${blob.byteLength} != ${dimensions * 4}`);
    }
    const copy = Uint8Array.from(blob);
    return new Float32Array(copy.buffer);
}

export type EmbeddingIndexResult = {
    enabled: boolean;
    paused: boolean;
    embedded: number;
    batches: number;
    usageTokens: number;
};

export class LongTermMemoryEmbeddingIndexer {
    readonly client: EmbeddingClient;
    /**
     * v0.8.15.127 (every checked model makes and keeps its vectors each time): the Embedding models used beside `client`; every
     * memory is given a vector of each (one per kind), the first model's first. A failing one does not stop the others.
     */
    readonly additionalClients: readonly EmbeddingClient[];
    private readonly database: EmbeddingTargets;
    /** v0.8.22.98 (T57): what is given vectors, as the log says it ("memories"; the earlier episodes' "episodes"). */
    private readonly what: string;

    constructor(database: EmbeddingTargets, client: EmbeddingClient = createLongMemoryEmbeddingClient(), additionalClients: readonly EmbeddingClient[] = [], what = "memories") {
        this.database = database;
        this.client = client;
        this.additionalClients = additionalClients;
        this.what = what;
    }

    /** The clients that make vectors now, the first model's first. */
    private activeClients(): EmbeddingClient[] {
        return [this.client, ...this.additionalClients].filter((client) => client.enabled());
    }

    enabled(): boolean {
        return this.activeClients().length > 0;
    }

    /** Memories still without a vector of one of the active models (each model counted). */
    pendingCount(): number {
        return this.activeClients().reduce((sum, client) => sum + this.database.pendingEmbeddingCount(embeddingSlot(client)), 0);
    }

    /** T169: `onStored` is told the count of each batch stored (the memory settling's progress, memory-settle.ts). */
    async indexPending(shouldPause: () => boolean = () => false, onStored: (count: number) => void = () => {}): Promise<EmbeddingIndexResult> {
        const clients = this.activeClients();
        if (clients.length === 0) {
            return { enabled: false, paused: false, embedded: 0, batches: 0, usageTokens: 0 };
        }
        const total = { enabled: true, paused: false, embedded: 0, batches: 0, usageTokens: 0 };
        const failures: string[] = [];
        for (const client of clients) {
            let result: EmbeddingIndexResult;
            try {
                result = await this.indexWith(client, shouldPause, onStored);
            } catch (error) {
                // v0.8.15.127: the next model is still given its vectors; the failure is reported after them.
                if (clients.length === 1) throw error;
                failures.push(`${client.provider}/${client.model}: ${error instanceof Error ? error.message : String(error)}`);
                continue;
            }
            total.embedded += result.embedded; total.batches += result.batches; total.usageTokens += result.usageTokens;
            if (result.paused) return { ...total, paused: true };
        }
        if (failures.length) throw new Error(`Embedding failed for ${failures.length} of ${clients.length} models (${total.embedded} memories embedded): ${failures.join(" | ")}`);
        return total;
    }

    private async indexWith(client: EmbeddingClient, shouldPause: () => boolean, onStored: (count: number) => void): Promise<EmbeddingIndexResult> {
        let embedded = 0;
        let batches = 0;
        let usageTokens = 0;
        while (true) {
            if (shouldPause()) return { enabled: true, paused: true, embedded, batches, usageTokens };
            // v0.8.15.41: the vectors are stored under the same key they are looked for with (the
            // configured provider and model), not the model name the API answers with (which may be another name).
            const slot = embeddingSlot(client);
            const targets = this.database.memoriesNeedingEmbedding(slot, LONG_MEMORY_EMBEDDING_BATCH_SIZE);
            if (targets.length === 0) break;

            const { changed, usage } = await this.embedBatch(client, slot, targets);
            embedded += changed;
            onStored(changed);
            batches++;
            usageTokens += usage;

            if (shouldPause()) return { enabled: true, paused: true, embedded, batches, usageTokens };
        }
        return { enabled: true, paused: false, embedded, batches, usageTokens };
    }

    /** v0.8.22.83 (R24: indexWith, 15, by its parts): one batch of memories embedded by one model and stored; the memories changed and the tokens used. */
    private async embedBatch(client: EmbeddingClient, slot: MemoryEmbeddingSlot, targets: ReturnType<EmbeddingTargets["memoriesNeedingEmbedding"]>): Promise<{ changed: number; usage: number }> {
        const characterIds = [...new Set(targets.map((target) => target.characterId))];
        const result = await client.embed(targets.map((target) => embeddingInputOf(target.memoryText)), undefined, "document", { // v0.8.19.74: its model's time-out (5 minutes when none)
            characterId: characterIds.length === 1 ? characterIds[0]! : null,
            ...(characterIds.length > 1 ? { characterIds } : {}),
            purpose: "long_memory_document_embedding",
            fallbackIndex: 0,
        });
        const dimensions = result.vectors[0]?.length ?? 0;
        const updatedAt = new Date().toISOString();
        // v0.8.15.143: a sparse model's weights (sparse-embedding.ts), one per memory; the row's dimensions is its token count.
        const sparse = slot.provider === "sparse" ? result.sparse : undefined;
        if (slot.provider === "sparse" && sparse?.length !== targets.length) throw new Error(`sparse ${slot.model}: ${sparse?.length ?? 0} weights for ${targets.length} memories`);
        const changed = this.database.storeEmbeddingBatch(targets.map((target, index) => ({
            id: target.id,
            provider: slot.provider,
            model: slot.model,
            requestedDimensions: slot.requestedDimensions,
            dimensions: sparse ? sparse[index]!.ids.length : dimensions,
            embedding: sparse ? encodeSparseRow(sparse[index]!, result.vectors[index]) : encodeEmbedding(result.vectors[index]!), // v0.8.19.191: with its dense vector, when the model gives one
            updatedAt,
        })));
        console.log(
            `[LongMemory] embedding: ${changed} ${this.what} / provider=${result.provider} / model=${result.model} / ` +
            `dimensions=${dimensions} / usage=${result.usageTokens}`,
        );
        return { changed, usage: result.usageTokens };
    }
}
