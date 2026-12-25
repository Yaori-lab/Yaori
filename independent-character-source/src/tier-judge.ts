/**
 * T131 (0.9.10.3: a decision model as the judge of a reply's weight: the decision model of the Character's AI model's provider;
 * a provider without one leaves the choice to the Aux model).
 * Before the Aux model reads the reply's prompt with the choices of weight (reply-tier.ts tierChoiceSection), a decision model of
 * the same provider reads the conversation and gives, in one call that writes nothing, the probability of each choice:
 * - OpenAI: the Decisions API (POST /v1/decisions, gpt-6-luna; the choices as an array of { value, description });
 * - Google: the Decisions API of the Gemini API (POST /v1beta/decisions, gemini-decision-2; the questions as a map, each
 *   choice's description under criteria);
 * - a local LLM: NVIDIA Nemotron 3.5 Decision on llama.cpp's llama-server (POST /v1/systemone, the questions as Google's, no key),
 *   at the host of the AI model's URL and LOCAL_JUDGE_PORT, where Yaori's setup starts it (servers/local/setup/setup-decision-judge.js,
 *   offered when the GPU holds it beside the speech model). Where it does not answer (not set up there), the Aux model chooses, and
 *   it is not asked again for QUIET_MS (a reply does not wait for a server that is not there, nor is each one counted).
 * A call is given JUDGE_DEADLINE_MS for its whole answer (headers and body; the 0.9.60 audit's A60-02: a server that took the call and
 * did not answer made the reply wait for ever). A decision model that does not answer in it, local or not, is not asked again for
 * QUIET_MS either (every reply would wait that long for it); a cancel by the user stays a cancel (the reply stops).
 * All are told the same choices with the scenes they fit (reply-tier.ts tierCriteria, R13).
 * Its answer is taken only when it chose everyday talk, care or thinking it over with at least JUDGED_SHARE of the probability.
 * Saying nothing, a lower share (it is unsure), an answer that cannot be read and a call that fails leave the choice to the Aux
 * model as before (a silence is the Character's own with its reason: R04; the Aux model then pays for the call it would have made).
 * The call is counted in AI Model Activity as the reply's Speech Intent (purpose speech_intent).
 */
import { getModelConfig } from "./config.ts";
import { unlimitedFetch } from "./image-generation.ts";
import { beginLlmCallTelemetry, finishLlmCallTelemetry } from "./llm-call-telemetry.ts";
import type { ApiKeyProvider } from "./model.ts";
import { promptField } from "./prompt-trust.ts";
import { fittedByLength, promptRoom, wholeItemsThatFit } from "./prompt-fit.ts";
import { tierCriteria, type IntentTier } from "./reply-tier.ts";
import type { StoredMessage } from "./types.ts";

/** The decision model of each provider that has one (the Decisions APIs; a provider not here has none: the Aux model chooses). */
export const DECISION_MODELS: Partial<Record<ApiKeyProvider, string>> = { openai: "gpt-6-luna", google: "gemini-decision-2" };
const ENDPOINTS: Record<string, string> = { openai: "https://api.openai.com/v1/decisions", google: "https://generativelanguage.googleapis.com/v1beta/decisions" };
/** The local decision model's port and name (servers/local/setup/setup-decision-judge.js DEFAULT_PORT and MODEL.id say the same; a test compares them). */
export const LOCAL_JUDGE_PORT = 8097;
export const LOCAL_JUDGE_MODEL = "nemotron-3.5-decision";
/** How long a decision model that did not answer (a local one that is not there, or any that did not answer in time) is not asked again. */
export const QUIET_MS = 10 * 60_000;
const quietUntil = new Map<string, number>();
/**
 * How long a reply waits for the decision model's whole answer. It writes no text: one call is a reading of at most JUDGED_TOKENS,
 * well under a second for the APIs and a GPU, and 6-7 s for the local model on a CPU of 4 threads; over it, the
 * Aux model choosing is the quicker way to the reply.
 */
export const JUDGE_DEADLINE_MS = 10_000;
/** The share of the probability a choice needs to be taken without the Aux model (below it, the decision model is unsure). */
export const JUDGED_SHARE = 0.6;
/** The newest lines of the chat it reads (the conversation, not the whole prompt: a decision model is told the state only). */
const JUDGED_LINES = 12;
/**
 * R15: what it reads is kept within JUDGED_TOKENS (measured as every input is, with its margin: prompt-fit.ts promptRoom), its newest
 * lines kept whole as many as fit (wholeItemsThatFit), the oldest left out first; far below the context of either decision model (gpt-6-luna's in models.json: 1,050,000 tokens; the
 * Gemini API's decision models read whole documents).
 */
export const JUDGED_TOKENS = 4000;
const QUESTION = "How should the character answer the newest line?";

export type DecisionModel = { provider: ApiKeyProvider; model: string; apiKeyEnv: string | undefined; url: string };
/**
 * The decision model of a Character's AI model: its provider's, with the key the AI model uses; a local LLM's, at its server's host
 * (null: its provider has none, or it did not answer and QUIET_MS has not passed).
 */
export function decisionModelOf(modelId: string, now = Date.now()): DecisionModel | null {
    const config = getModelConfig(modelId);
    if (!config) return null;
    const judge = config.provider === "local" ? localDecisionModel(config.baseUrl) : apiDecisionModel(config.provider, config.apiKeyEnv);
    return judge && (quietUntil.get(judge.url) ?? 0) <= now ? judge : null;
}
/** The local decision model at the host of a local LLM's URL (null: no URL that can be read). */
function localDecisionModel(baseUrl: string | undefined): DecisionModel | null {
    const url = baseUrl ? localJudgeUrl(baseUrl) : null;
    return url ? { provider: "local", model: LOCAL_JUDGE_MODEL, apiKeyEnv: undefined, url } : null;
}
/** The decision model of an API's provider, with the key its AI model uses (null: the provider has none). */
function apiDecisionModel(provider: ApiKeyProvider, apiKeyEnv: string | undefined): DecisionModel | null {
    const model = DECISION_MODELS[provider], url = ENDPOINTS[provider];
    return model && url ? { provider, model, apiKeyEnv, url } : null;
}
/** The local decision model's /v1/systemone at the host of a local LLM's URL (null: a URL that cannot be read). */
export function localJudgeUrl(baseUrl: string): string | null {
    try {
        const url = new URL(baseUrl);
        return `${url.protocol}//${url.hostname}:${LOCAL_JUDGE_PORT}/v1/systemone`; // an IPv6 host keeps its brackets
    } catch { return null; }
}

/**
 * The conversation as the decision model reads it: its newest lines, each "name: text" whole, the character named; as many of the
 * newest as fit its budget (R15). When not even the newest fits whole, its text is cut to the most characters that fit (fittedByLength).
 */
export function judgedState(name: string, characterId: string, history: readonly StoredMessage[]): string {
    const lineOf = (message: StoredMessage, chars = Number.POSITIVE_INFINITY): string => {
        const speaker = message.speakerId === characterId ? name : (message.speakerName ?? "someone");
        return `${promptField(speaker, Number.POSITIVE_INFINITY)}: ${promptField(message.content, chars)}`;
    };
    const head = `A chat with the character ${promptField(name, Number.POSITIVE_INFINITY)} (the last line is the newest):`;
    const fits = (text: string): boolean => promptRoom(JUDGED_TOKENS, head, text) >= 0;
    const newest = history.slice(-JUDGED_LINES).reverse();
    const kept = wholeItemsThatFit(newest, (taken) => fits(taken.map((message) => lineOf(message)).join("\n"))).reverse().map((message) => lineOf(message));
    if (!kept.length && newest[0]) kept.push(fittedByLength((chars) => lineOf(newest[0]!, chars), fits) ?? "");
    return [head, ...kept].join("\n");
}

/** The request of each Decisions API: the same question, the choices with the scenes they fit (deliberate only when it is offered). */
export function decisionRequest(provider: ApiKeyProvider, model: string, state: string, canDeliberate: boolean): Record<string, unknown> {
    const criteria = tierCriteria(canDeliberate);
    if (provider === "openai") {
        return { model, input: state, questions: [{ type: "choice", name: "tier", instructions: QUESTION, choices: Object.entries(criteria).map(([value, description]) => ({ value, description })) }] };
    }
    const questions = { tier: { type: "choice", instructions: QUESTION, criteria } };
    return provider === "local" ? { state, questions } : { model, input: state, questions }; // llama-server's /v1/systemone: its one model, the state
}

export type Judged = { choice: string; share: number; inputTokens: number | null };

/** The choice of its answer and its share of the probability, as either API writes it (null: no readable choice). */
export function judgedAnswer(payload: unknown): Judged | null {
    const record = payload as { answers?: unknown; usage?: { input_tokens?: unknown; inputTokens?: unknown } } | null;
    const answer = tierAnswerOf(record?.answers);
    if (!answer || typeof answer.choice !== "string") return null;
    const share = shareOf(answer.probabilities, answer.choice);
    if (share === null) return null;
    const tokens = Number(record?.usage?.input_tokens ?? record?.usage?.inputTokens);
    return { choice: answer.choice, share, inputTokens: Number.isFinite(tokens) ? tokens : null };
}
/** The answer to the question of weight: in an array by its name (OpenAI), or under its key (Google). */
function tierAnswerOf(answers: unknown): { choice?: unknown; probabilities?: unknown } | undefined {
    if (Array.isArray(answers)) return answers.find((entry) => (entry as { name?: unknown })?.name === "tier") ?? answers[0];
    return (answers as Record<string, { choice?: unknown; probabilities?: unknown }> | undefined)?.tier;
}
/** The probability of a choice: a map { choice: p } (Google) or an array [{ value, probability }] (OpenAI). */
function shareOf(probabilities: unknown, choice: string): number | null {
    const entry = Array.isArray(probabilities)
        ? (probabilities.find((item) => (item as { value?: unknown })?.value === choice) as { probability?: unknown } | undefined)?.probability
        : (probabilities as Record<string, unknown> | undefined)?.[choice];
    return typeof entry === "number" && entry >= 0 && entry <= 1 ? entry : null; // a probability (A60-02: not any number)
}

/** The weight the decision model's answer gives (null: the Aux model chooses: silence, unsure, a choice not offered). */
export function judgedTier(judged: Judged | null, canDeliberate: boolean): IntentTier | null {
    if (!judged || judged.share < JUDGED_SHARE) return null;
    if (judged.choice === "chat" || judged.choice === "serious") return judged.choice;
    return judged.choice === "deliberate" && canDeliberate ? "deliberate" : null;
}

/**
 * One call of the decision model, counted in AI Model Activity; its answer read (null when it failed: the Aux model chooses).
 * `deadlineMs`: the time its whole answer is given (JUDGE_DEADLINE_MS; a test gives less). Only the user's cancel (`signal`) is thrown.
 */
export async function askDecisionModel(input: {
    judge: DecisionModel; apiKey: string; state: string; canDeliberate: boolean; characterId: string; signal?: AbortSignal; deadlineMs?: number;
}, fetchImpl: typeof fetch = unlimitedFetch): Promise<Judged | null> {
    const { judge } = input;
    const deadline = AbortSignal.timeout(input.deadlineMs ?? JUDGE_DEADLINE_MS);
    const signal = input.signal ? AbortSignal.any([input.signal, deadline]) : deadline;
    const callId = beginLlmCallTelemetry({ characterId: input.characterId, purpose: "speech_intent" }, judge.provider, judge.model);
    try {
        const response = await fetchImpl(judge.url, {
            method: "POST", headers: { "content-type": "application/json", ...keyHeaders(judge.provider, input.apiKey) },
            body: JSON.stringify(decisionRequest(judge.provider, judge.model, input.state, input.canDeliberate)), signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
        const payload = await response.json();
        const judged = judgedAnswer(payload);
        if (!judged) return unreadable(judge, callId);
        finishLlmCallTelemetry(callId, "completed", { inputTokens: judged.inputTokens, outputTokens: 0 });
        return judged;
    } catch (error) {
        const cancelled = input.signal?.aborted === true;
        finishLlmCallTelemetry(callId, cancelled ? "aborted" : "failed", { inputTokens: null, outputTokens: null });
        if (cancelled) throw error;
        return unanswered(judge, deadline.aborted ? new Error(`no answer in ${input.deadlineMs ?? JUDGE_DEADLINE_MS} ms`) : error, deadline.aborted);
    }
}
/**
 * An answer with no readable choice (A60-02): logged and counted as failed. A local server that answers so is not the decision model
 * (another program at its port, or an older llama-server) and would answer the same to every reply: not asked again for QUIET_MS.
 * An API's is taken as one wrong answer (the next reply asks again).
 */
function unreadable(judge: DecisionModel, callId: string | null): null {
    finishLlmCallTelemetry(callId, "failed", { inputTokens: null, outputTokens: null });
    if (judge.provider === "local") quietUntil.set(judge.url, Date.now() + QUIET_MS);
    console.warn(`[ReplyTier] the decision model ${judge.model} gave no readable choice; the Aux model chooses`);
    return null;
}
/** The key of each API (a local decision model takes none). */
function keyHeaders(provider: ApiKeyProvider, apiKey: string): Record<string, string> {
    if (provider === "local") return {};
    return provider === "openai" ? { authorization: `Bearer ${apiKey}` } : { "x-goog-api-key": apiKey };
}
/** A decision model that did not answer: logged (a local one, and any that did not answer in time, not asked again for QUIET_MS); the Aux model chooses. */
function unanswered(judge: DecisionModel, error: unknown, late: boolean): null {
    if (judge.provider === "local" || late) quietUntil.set(judge.url, Date.now() + QUIET_MS);
    console.warn(`[ReplyTier] the decision model ${judge.model} did not answer (${error instanceof Error ? error.message : String(error)}); the Aux model chooses`);
    return null;
}
