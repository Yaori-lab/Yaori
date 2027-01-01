import { serviceSaid } from "./service-said.ts";
import { estimateInputTokens, noteRequestLimit, recordTokenUsage } from "./token-calibration.ts";

/**
 * T346: an AI service refuses a request that alone is larger than the tokens the key may send in a minute ("Request too large ... Limit N,
 * Requested M": HTTP 413, or 429 at some). No waiting helps: only a smaller request is answered. The limit is learned from the refusal,
 * by the AI model and not by the service's name (token-calibration.ts noteRequestLimit), and with the size the service counted, the size
 * estimate is made to fit that model. The reply refused first is made again at once within the limit (chat.ts answerWithinLimit).
 */
function sizesSaid(raw: string): { limit: number; requested: number } | null {
    const said = /\bLimit:?\s*(\d+),\s*Requested:?\s*(\d+)/iu.exec(serviceSaid(raw));
    const limit = Number(said?.[1]), requested = Number(said?.[2]);
    return limit > 0 && requested > limit ? { limit, requested } : null; // "Limit N, Used U, Requested R" is a minute used up, which comes back
}

/** Whether a service refused a request for its size. */
export function refusedForSize(status: number | null, raw: string): boolean {
    return status === 413 || (status === 429 && sizesSaid(raw) !== null);
}

/** A call of the AI model `modelId` was refused: `sent` is the text of the request. */
export function noteRefusedSize(modelId: string, status: number | null, raw: string, sent: string): void {
    const sizes = refusedForSize(status, raw) ? sizesSaid(raw) : null;
    if (!sizes) return;
    noteRequestLimit(modelId, sizes.limit);
    recordTokenUsage(modelId, estimateInputTokens(sent), sizes.requested);
    console.warn(`[RequestSize] ${modelId}: a request of ${sizes.requested} tokens was refused; the AI service takes ${sizes.limit}. Requests are kept within it.`);
}
