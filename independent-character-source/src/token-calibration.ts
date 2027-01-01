/**
 * v0.8.15.156 (the budget was being exceeded wastefully; the aim is a conversation that keeps working for a long time): the
 * size estimate (cognition-context.ts estimateInputTokens: an ASCII character 1/3 token, any other 1.5) is made to fit the
 * model actually used. A local LLM's answer says how many tokens its input really was (usage.prompt_tokens); the ratio of
 * that to the estimate of the same input is kept per model, and the input budget is counted in estimated tokens through
 * it (with a margin), so a model that reads Japanese at about one token for 1.5 characters gets twice the room. Until a
 * local LLM has answered once, and for the cloud models (whose reported input may leave cached parts out), the estimate
 * stays as it is (conservative); T346: but for one that refused a request for its size, and said both sizes (request-size.ts). Kept in memory only: a new start begins conservative again.
 */
import { INPUT_MARGIN_TOKENS } from "./models-file.ts"; // T210: models-file.ts imports nothing that imports a model (no cycle with model.ts)

/** The size estimate of a text: an ASCII character 1/3 token, any other 1.5 (until v0.8.15.155 in cognition-context.ts). */
export function estimateInputTokens(text: string): number {
    let ascii = 0, other = 0;
    for (const c of text) { if (c.codePointAt(0)! < 128) ascii++; else other++; }
    return Math.ceil(ascii / 3 + other * 1.5);
}
const ratios = new Map<string, number>();
const MIN_RATIO = 0.25;
const MAX_RATIO = 1.5;
/** Inputs this small say little about the ratio (the fixed parts of a request weigh too much). */
const MIN_ESTIMATE = 500;
/** The share of the room a calibrated budget keeps back (the estimate of a new text may differ from the ratio). */
export const CALIBRATED_MARGIN = 0.9;

/** One answer of a local LLM: the estimated tokens of what was sent, and what the server counted. */
export function recordTokenUsage(modelId: string, estimatedTokens: number, actualTokens: number | null | undefined): void {
    if (!(estimatedTokens >= MIN_ESTIMATE) || !(typeof actualTokens === "number" && actualTokens > 0)) return;
    const ratio = Math.min(MAX_RATIO, Math.max(MIN_RATIO, actualTokens / estimatedTokens));
    const previous = ratios.get(modelId);
    // The highest of recent answers counts most: a budget that is too large cuts, one that is too small only wastes room.
    ratios.set(modelId, previous === undefined ? ratio : Math.max(ratio, previous * 0.8 + ratio * 0.2));
}

/** The real tokens per estimated token of a model, or null before it has answered (then the estimate is used as it is). */
export function tokenRatio(modelId: string): number | null {
    return ratios.get(modelId) ?? null;
}

/** A budget in the model's real tokens, as estimated tokens (the estimate unchanged until the model is calibrated). */
export function estimatedBudget(modelId: string, realTokens: number): number {
    const ratio = tokenRatio(modelId);
    return ratio === null ? realTokens : Math.floor((realTokens * CALIBRATED_MARGIN) / ratio);
}

/** T346: how long a limit counts once it was said (a plan may change: the next request is then sized as before, and a refusal says it anew). */
const REQUEST_LIMIT_MS = 60 * 60 * 1000;
/** T346: the largest request the AI service of a model takes, as its last refusal said it, and when. In memory only. */
const requestLimits = new Map<string, { tokens: number; at: number }>();
export function noteRequestLimit(modelId: string, tokens: number): void {
    requestLimits.set(modelId, { tokens, at: Date.now() });
}
/** T346: the tokens the AI service of a model takes in one request; null when it has refused none for its size. */
export function requestLimit(modelId: string): number | null {
    const said = requestLimits.get(modelId);
    return said && Date.now() - said.at < REQUEST_LIMIT_MS ? said.tokens : null;
}

/**
 * T288: the size estimate of a text in the model's real tokens (estimateInputTokens, through the model's ratio once it has answered;
 * as it is before): what AI Model Activity's graph shows of a running call. Never a count of the calls (those are the model's own).
 */
export function estimatedRealTokens(modelId: string, text: string): number {
    const estimate = estimateInputTokens(text), ratio = tokenRatio(modelId);
    return ratio === null ? estimate : Math.round(estimate * ratio);
}

/** The context of a model whose entry states none (contextWindowTokens), as every input budget counts it. */
export const UNSTATED_CONTEXT_TOKENS = 65536;
/**
 * T210 (R13, R15: the one rule, from cognition-context.ts budgetOfModel, so that model.ts can use it too): what a model's context
 * leaves for its input beside an answer of `answerTokens` and INPUT_MARGIN_TOKENS, and at most `share` of the context, in estimated
 * tokens (a local LLM through its ratio, estimatedBudget). A model that states no context has UNSTATED_CONTEXT_TOKENS.
 * T346: and at most `share` of the request its service takes (requestLimit: the answer is not counted in it), through the model's ratio too.
 */
export function contextInputRoom(model: { id: string; provider?: string; contextWindowTokens?: number }, answerTokens: number, share = 1): number {
    const limit = model.contextWindowTokens ?? UNSTATED_CONTEXT_TOKENS;
    const taken = requestLimit(model.id);
    const real = Math.floor(Math.min(limit * share, limit - answerTokens - INPUT_MARGIN_TOKENS, (taken ?? Infinity) * share));
    return model.provider === "local" || taken !== null ? estimatedBudget(model.id, real) : real;
}
