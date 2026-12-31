import { getSemanticKnowledgeAdditionalEmbeddingConfigs, getSemanticKnowledgeEmbeddingConfig } from "./config.ts";
import { unitVector } from "./long-term-memory-embedding.ts";
import {
    DisabledEmbeddingClient,
    createEmbeddingClient,
    type EmbeddingBatchResult,
    type EmbeddingClient,
    type EmbeddingPurpose,
} from "./embedding-client.ts";
import type { SemanticEmbeddingSlot, SemanticKnowledgeDatabase } from "./semantic-knowledge-db.ts";

import { createSparseEmbeddingClients, encodeSparseRow } from "./sparse-embedding.ts";

export const SEMANTIC_KNOWLEDGE_EMBEDDING_BATCH_SIZE = 64;

export {
    DisabledEmbeddingClient,
    createEmbeddingClient,
    type EmbeddingBatchResult,
    type EmbeddingClient,
    type EmbeddingPurpose,
};

export function createSemanticKnowledgeEmbeddingClient(): EmbeddingClient {
    const config = getSemanticKnowledgeEmbeddingConfig();
    if (!config.enabled) return new DisabledEmbeddingClient();
    return createEmbeddingClient(config);
}
/** v0.8.15.131: the clients of the Embedding models used beside the first (semanticKnowledge.additionalEmbeddings). */
export function createSemanticKnowledgeAdditionalEmbeddingClients(): EmbeddingClient[] {
    return getSemanticKnowledgeAdditionalEmbeddingConfigs().map((config) => createEmbeddingClient(config));
}
/** v0.8.15.131: the kind and model a client's vectors are stored and looked for under (its setting, as Long-term Memory's). */
export function semanticEmbeddingSlot(client: Pick<EmbeddingClient, "provider" | "model"> & Partial<Pick<EmbeddingClient, "requestedDimensions">>): SemanticEmbeddingSlot {
    if (client.provider === "none") throw new Error("No embedding is in use for Semantic Knowledge");
    // v0.8.15.138: and the dimensions asked for (0: the model's own).
    return { provider: client.provider, model: client.model, requestedDimensions: client.requestedDimensions ?? 0 };
}

/** v0.8.15.131: stored with length 1 (as Long-term Memory's since v0.8.15.32), so the similarities of several models compare. */
export function encodeSemanticEmbedding(vector: readonly number[]): Buffer {
    const values = unitVector(vector);
    return Buffer.from(values.buffer.slice(values.byteOffset, values.byteOffset + values.byteLength));
}

/**
 * v0.8.19.98 (E190-05 of the efficiency review, measured in 0.8.19.97: every new query read every stored vector again; 56 ms
 * with 5,000 claims, on the main thread): a stored vector read and made length 1 in one array. The same numbers, bit for bit,
 * and the same errors in the same order as unitVector of the float32 values the bytes hold: its bytes are copied as
 * they are, and the length and the division are those of unitVector.
 */
export function decodeUnitSemanticEmbedding(blob: Uint8Array, dimensions: number): Float32Array {
    if (!Number.isInteger(dimensions) || dimensions <= 0) throw new Error("Invalid embedding dimensions");
    if (blob.byteLength !== dimensions * Float32Array.BYTES_PER_ELEMENT) {
        throw new Error(`Embedding byte length mismatch: ${blob.byteLength} != ${dimensions * 4}`);
    }
    const values = new Float32Array(dimensions);
    new Uint8Array(values.buffer).set(blob);
    let sum = 0;
    for (let i = 0; i < dimensions; i++) sum += values[i]! * values[i]!;
    const length = Math.sqrt(sum);
    if (!Number.isFinite(length) || length === 0) throw new Error("An embedding vector must have a finite, non-zero length");
    for (let i = 0; i < dimensions; i++) values[i] = values[i]! / length;
    return values;
}

export type SemanticEmbeddingIndexResult = {
    enabled: boolean;
    paused: boolean;
    embedded: number;
    batches: number;
    usageTokens: number;
};

export class SemanticKnowledgeEmbeddingIndexer {
    readonly client: EmbeddingClient;
    /** v0.8.15.131: the models used beside `client`; every claim is given a vector of each (one per kind). */
    readonly additionalClients: readonly EmbeddingClient[];
    private readonly database: Pick<SemanticKnowledgeDatabase,
        "characterId" | "claimRevisionsNeedingEmbedding" | "storeClaimEmbeddingBatch"> & Partial<Pick<SemanticKnowledgeDatabase, "pendingClaimEmbeddingCount">>;

    constructor(
        database: Pick<SemanticKnowledgeDatabase, "characterId" | "claimRevisionsNeedingEmbedding" | "storeClaimEmbeddingBatch"> & Partial<Pick<SemanticKnowledgeDatabase, "pendingClaimEmbeddingCount">>,
        client: EmbeddingClient = createSemanticKnowledgeEmbeddingClient(),
        // v0.8.15.143: and the sparse models (their weights are made by the same loop; sparse-embedding.ts).
        additionalClients: readonly EmbeddingClient[] = [...createSemanticKnowledgeAdditionalEmbeddingClients(), ...createSparseEmbeddingClients()],
    ) {
        this.database = database;
        this.client = client;
        this.additionalClients = additionalClients;
    }

    private activeClients(): EmbeddingClient[] {
        return [this.client, ...this.additionalClients].filter((client) => client.enabled());
    }

    enabled(): boolean {
        return this.activeClients().length > 0;
    }

    /** Claims still without a vector of one of the active models (each model counted). */
    pendingCount(): number {
        return this.activeClients().reduce((sum, client) => sum + (this.database.pendingClaimEmbeddingCount?.(semanticEmbeddingSlot(client)) ?? 0), 0);
    }

    /** Each active model in turn, at most `maxBatches` batches each; one failing does not stop the others. */
    async indexPending(
        shouldPause: () => boolean = () => false,
        maxBatches = Number.POSITIVE_INFINITY,
    ): Promise<SemanticEmbeddingIndexResult> {
        const clients = this.activeClients();
        if (clients.length === 0) {
            return { enabled: false, paused: false, embedded: 0, batches: 0, usageTokens: 0 };
        }
        const total = { enabled: true, paused: false, embedded: 0, batches: 0, usageTokens: 0 };
        const failures: string[] = [];
        for (const client of clients) {
            let result: SemanticEmbeddingIndexResult;
            try {
                result = await this.indexWith(client, shouldPause, maxBatches);
            } catch (error) {
                if (clients.length === 1) throw error;
                failures.push(`${client.provider}/${client.model}: ${error instanceof Error ? error.message : String(error)}`);
                continue;
            }
            total.embedded += result.embedded; total.batches += result.batches; total.usageTokens += result.usageTokens;
            if (result.paused) return { ...total, paused: true };
        }
        if (failures.length) throw new Error(`Embedding failed for ${failures.length} of ${clients.length} models (${total.embedded} claims embedded): ${failures.join(" | ")}`);
        return total;
    }

    private async indexWith(client: EmbeddingClient, shouldPause: () => boolean, maxBatches: number): Promise<SemanticEmbeddingIndexResult> {
        let embedded = 0;
        let batches = 0;
        let usageTokens = 0;
        const safeMaxBatches = Number.isFinite(maxBatches) ? Math.max(1, Math.trunc(maxBatches)) : Number.POSITIVE_INFINITY;
        const slot = semanticEmbeddingSlot(client);
        while (batches < safeMaxBatches) {
            if (shouldPause()) return { enabled: true, paused: true, embedded, batches, usageTokens };
            const targets = this.database.claimRevisionsNeedingEmbedding(slot, SEMANTIC_KNOWLEDGE_EMBEDDING_BATCH_SIZE);
            if (targets.length === 0) break;

            const result = await client.embed(targets.map((target) => target.claimText), undefined, "document", { // v0.8.19.74: its model's time-out (5 minutes when none)
                characterId: this.database.characterId,
                purpose: "semantic_knowledge_document_embedding",
                fallbackIndex: 0,
            });
            const dimensions = result.vectors[0]?.length ?? 0;
            const updatedAt = new Date().toISOString();
            // v0.8.15.143: a sparse model's weights (sparse-embedding.ts), one per claim; the row's dimensions is its token count.
            const sparse = slot.provider === "sparse" ? result.sparse : undefined;
            if (slot.provider === "sparse" && sparse?.length !== targets.length) throw new Error(`sparse ${slot.model}: ${sparse?.length ?? 0} weights for ${targets.length} claims`);
            // v0.8.15.131: stored under the configured kind and model (as they are looked for), not the API's answer.
            const changed = this.database.storeClaimEmbeddingBatch(targets.map((target, index) => ({
                revisionId: target.revisionId,
                provider: slot.provider,
                model: slot.model,
                requestedDimensions: slot.requestedDimensions,
                dimensions: sparse ? sparse[index]!.ids.length : dimensions,
                embedding: sparse ? encodeSparseRow(sparse[index]!, result.vectors[index]) : encodeSemanticEmbedding(result.vectors[index]!), // v0.8.19.191: with its dense vector, when the model gives one
                updatedAt,
            })));
            embedded += changed;
            batches++;
            usageTokens += result.usageTokens;
            console.log(
                `[SemanticKnowledge] embedding: ${changed} claims / provider=${result.provider} / model=${result.model} / ` +
                `dimensions=${dimensions} / usage=${result.usageTokens}`,
            );
        }
        return { enabled: true, paused: false, embedded, batches, usageTokens };
    }
}
