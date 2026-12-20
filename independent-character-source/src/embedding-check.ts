/**
 * v0.8.15.125 (for a local LLM): [Check connection] of the Embedding model in the character editor's
 * [Detailed settings] (management embedding/check). The choice as typed (not saved) is tried once with a short text, as the
 * Character would use it; the answer says whether it works and how long its vectors are, or why it did not work.
 * Nothing is written. v0.8.15.139: one Embedding model of the list as typed (embedding-choice.ts).
 */
import { embeddingSettingOf } from "./config.ts";
import { createEmbeddingClient, embeddingTimeoutSignal, SparseServerStarting, type EmbeddingBatchResult, type EmbeddingClient } from "./embedding-client.ts";
import { connectionCause } from "./service-said.ts";

export const EMBEDDING_CHECK_TIMEOUT_MS = 30_000;
/**
 * v0.8.15.143: a sparse model answers `tokens` (how many tokens of the text it weighted) instead of `dimensions`.
 * v0.8.19.191: a sparse model with its dense vector answers both (`dimensions`: its dense vector's).
 */
export type EmbeddingCheck = { ok: true; provider: string; model: string; dimensions: number; tokens?: number; ms: number } | { ok: false; provider: string; model: string; message: string; starting?: true };

/** v0.8.15.143 / v0.8.19.191: the answer of a sparse model's check (its weighted tokens, and its dense vector's dimensions). */
function sparseCheckOf(setting: { provider: string; model: string }, result: EmbeddingBatchResult, started: number): EmbeddingCheck {
    return { ok: true, provider: setting.provider, model: setting.model, dimensions: result.vectors[0]?.length ?? 0, tokens: result.sparse?.[0]?.ids.length ?? 0, ms: Date.now() - started };
}

/** T188 (audit 0.8.23.52 MA-02): the one text sent is the Character's call (`characterId`), purpose embedding_check, in AI Model Activity. */
export async function checkEmbedding(input: Record<string, unknown>, characterId: string, make: (config: Parameters<typeof createEmbeddingClient>[0]) => EmbeddingClient = createEmbeddingClient): Promise<EmbeddingCheck> {
    const setting = embeddingSettingOf(input);
    const client = make(setting);
    const started = Date.now();
    try {
        // v0.8.15.129: through embeddingTimeoutSignal, so a time-out names its 30 seconds (as the 5 minutes elsewhere).
        const result = await client.embed(["Akane Chat embedding check"], embeddingTimeoutSignal(EMBEDDING_CHECK_TIMEOUT_MS), "query", { characterId, purpose: "embedding_check", fallbackIndex: 0 });
        if (setting.provider === "sparse") return sparseCheckOf(setting, result, started);
        return { ok: true, provider: setting.provider, model: setting.model, dimensions: result.vectors[0]?.length ?? 0, ms: Date.now() - started };
    } catch (error) {
        const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
        const cause = connectionCause(error); // v0.8.22.91 (R13)
        const detail = timedOut ? `no answer within ${EMBEDDING_CHECK_TIMEOUT_MS / 1000} s`
            : `${error instanceof Error ? error.message : String(error)}${cause ? ` (${cause})` : ""}`;
        // v0.8.22.95 (T81): a sparse server loading its model is starting (the screen says so), not failing
        return { ok: false, provider: setting.provider, model: setting.model, message: detail, ...(error instanceof SparseServerStarting ? { starting: true as const } : {}) };
    }
}
