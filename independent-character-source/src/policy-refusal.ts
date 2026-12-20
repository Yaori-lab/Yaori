import { getApiCallDiagnostic, ProviderPolicyError } from "./model.ts";
import { isPolicyStatus } from "./service-said.ts"; // v0.8.23.21: the status alone, where a call that is no AI model's (Brave Search) reads it too

/**
 * v0.8.23.20 (T130: the checks that treat a call like HTTP 451 were written apart in several places, each its own
 * if or assignment; they are one now): the one place that says whether an AI service refused a call for its content. Every
 * caller asks here (the speech, the memory, research, embeddings, the telemetry); what each does with a refusal stays its own.
 */

/**
 * The HTTP status of a failed call: the transport's record first, else the status the error carries (an image call's
 * ImageGenerationError), else the status an adapter put at the start of its message.
 */
export function modelHttpStatus(error: unknown): number | null {
    if (!(error instanceof Error)) return null;
    const status = getApiCallDiagnostic(error)?.responseStatus ?? (error as Error & { status?: unknown }).status;
    if (typeof status === "number" && status >= 100 && status <= 599) return status;
    const match = error.message.match(/^(?:Sakana [^\r\n]+? API|OpenAI API|SpaceXAI API|Anthropic API|Meta API|Meta Model API [^\s]+|Gemini API|\S+ Embeddings API|sparse embedding server) (\d{3})(?=[:\s(]|$)/u);
    return match ? Number(match[1]) : null;
}

/** Any refusal for the content: HTTP 451, a ProviderPolicyError (refusal stop reasons), content filters, guardrails, blocked prompts. */
export function isPolicyError(error: unknown): boolean {
    if (error instanceof ProviderPolicyError || isPolicyStatus(modelHttpStatus(error))) return true;
    const message = error instanceof Error ? error.message : String(error);
    return /PROHIBITED_CONTENT|content[_ -]?filter|content policy|safety policy|guardrail|prompt blocked with blockReason/i.test(message);
}

/** The model that refused, when the error says it (a ProviderPolicyError, else the transport's record); null when it does not. */
export function refusingModelId(error: unknown): string | null {
    if (error instanceof ProviderPolicyError) return error.modelId;
    return getApiCallDiagnostic(error)?.modelId ?? null;
}
