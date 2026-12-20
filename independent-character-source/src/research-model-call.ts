import { performance } from "node:perf_hooks";
import { getModelConfig, isProviderDisabled } from "./config.ts";
import { type StreamTextOptions } from "./model.ts";
import { streamConfiguredModel, ProviderDisabledError, isPolicyError, modelHttpStatus, isTransientModelFailure, type ConfiguredModelResult } from "./model-router.ts";
import { SemanticResearchCadencePauseError, type SemanticResearchCallBudget } from "./semantic-knowledge-research-budget.ts";
import { createLlmTelemetryRequestId, type LlmCallPurpose } from "./llm-call-telemetry.ts";
import { llmLanguageContextForChat } from "./llm-language.ts";

// The capability belongs to an admitted research run, not the shared router; non-research calls stay unchanged.
// Research is internal cognition that never becomes speech, so HTTP451 and every other provider policy refusal
// (refusal stop reasons, content filters, guardrails) advance along the character route. Providers surface
// response-level refusals as thrown ProviderPolicyError, so no successful response carries a refusal.
/**
 * v0.8.22.88 (R13, R24: the one rule of a research call's routes): what a failed call leads to: the "next" model, or the same one
 * "again" (an answer that could not be read: a SyntaxError, or an error whose message begins with one of `unreadable`); a cadence
 * pause, anything once it is to stop, and any other failure are thrown.
 */
export function afterResearchCallFailure(error: unknown, budget: SemanticResearchCallBudget | undefined, stage: string, modelId: string,
    stopping: boolean, unreadable: readonly string[]): "next" | "again" {
    if (error instanceof SemanticResearchCadencePauseError || stopping) throw error;
    if (advanceAfterResearchRefusal(error, budget, stage, modelId)) return "next";
    if (isTransientModelFailure(error)) return "next";
    if (error instanceof SyntaxError || (error instanceof Error && unreadable.some((start) => error.message.startsWith(start)))) return "again";
    throw error;
}

export function advanceAfterResearchRefusal(error: unknown, budget: SemanticResearchCallBudget | undefined,
    stage: string, modelId: string): boolean {
    if (!isPolicyError(error)) return false; // v0.8.23.20 (T130): one judgment; every kind of refusal is the same reason
    const reason = "policy-refusal";
    budget?.recordFallback({ stage, fromModelId: modelId, reason });
    try {
        console.log(`[ResearchFallback] ${JSON.stringify({ stage, fromModelId: modelId,
            reason, action: "advance-character-route", logicalCallsUsed: budget?.used ?? null,
            logicalCallLimit: budget?.limit ?? null })}`);
    } catch { /* Observability never changes route decisions. */ }
    return true;
}

/** One operation owns the entire finite retry/fallback route. No fallback adds a charge. */
export function createResearchModelCall(
    budget: SemanticResearchCallBudget | undefined,
    stage: string,
    telemetry?: { characterId: string; purpose: LlmCallPurpose },
) {
    let charged = false;
    const requestId = createLlmTelemetryRequestId();
    const fallbackIndexes = new Map<string, number>();
    return async (modelId: string, options: StreamTextOptions,
        maxTokens: number | undefined): Promise<ConfiguredModelResult> => {
        const config = getModelConfig(modelId);
        if (!config) throw new Error(`Research model ${modelId} is not configured.`);
        // A candidate that will not be called must not spend the operation's budget.
        if (isProviderDisabled(config.provider)) throw new ProviderDisabledError(config);
        options.signal?.throwIfAborted();
        if (!charged) {
            budget?.consume(stage);
            charged = true;
        }
        const fallbackIndex = fallbackIndexes.get(modelId) ?? fallbackIndexes.size;
        fallbackIndexes.set(modelId, fallbackIndex);
        const started = performance.now();
        let failure: unknown;
        let completed = false;
        try {
            const result = await streamConfiguredModel(modelId, {
                ...options,
                languageContext: options.languageContext ?? llmLanguageContextForChat(),
                ...(telemetry ? { telemetry: { characterId: telemetry.characterId, purpose: telemetry.purpose, requestId, fallbackIndex } } : {}),
            }, maxTokens);
            completed = true;
            return result;
        } catch (error) {
            failure = error;
            throw error;
        } finally {
            budget?.recordCall(researchCallRecord({ stage, modelId, provider: config.provider }, started, completed ? null : { error: failure }));
        }
    };
}

/** v0.8.23.20 (R24, out of createResearchModelCall's call by role): the record of one research call (a failure with its status and kind). */
function researchCallRecord(call: { stage: string; modelId: string; provider: string }, started: number, failed: { error: unknown } | null): Parameters<SemanticResearchCallBudget["recordCall"]>[0] {
    return { ...call, status: failed ? "failed" : "completed", elapsedMs: Math.round((performance.now() - started) * 1000) / 1000,
        httpStatus: failed ? modelHttpStatus(failed.error) : null,
        errorType: !failed ? null : failed.error instanceof Error ? failed.error.name : "unknown" };
}

