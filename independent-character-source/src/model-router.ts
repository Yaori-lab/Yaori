import { timerSeconds } from "./models-file.ts"; // v0.8.19.64
import {
    getDetailedLogsEnabled,
    getModelConfig,
    isProviderDisabled,
    ownCharacterId,
    type ModelConfig,
} from "./config.ts";
import {
    AnthropicModel,
    CHAT_SERVICES,
    ChatServiceModel,
    GeminiHttpError,
    GeminiModel,
    IncompleteResponseError,
    IncompleteStreamError,
    isRetryableIncompleteResponse,
    LLMModel,
    LocalModel,
    RouterModel,
    MetaModel,
    getApiCallDiagnostic,
    type ApiCallDiagnostic,
    OpenAIModel,
    ProviderPolicyError,
    SakanaFuguModel,
    XAIModel,
    type ApiKeyProvider,
    type StreamTextOptions,
    type StreamTokenUsage,
} from "./model.ts";
import {
    beginLlmCallTelemetry,
    createLlmTelemetryRequestId,
    finishLlmCallTelemetry,
    llmCallPriority,
    type LlmCallPurpose,
} from "./llm-call-telemetry.ts";
import { ApiKeyNotConfiguredError, isApiKeyNotConfiguredError, webSearchApiKey } from "./api-keys.ts";
import { takeKeyOutOfError } from "./error-without-key.ts"; // T338
import { clientErrorLine, connectionCause, keyTakenOut } from "./service-said.ts"; // v0.8.22.41 (v0.8.22.50: the line itself is made there; v0.8.22.91: the cause)
import { setTimeout as delay } from "node:timers/promises";
import { ModelCallsStoppedError, modelCallsStopping } from "./model-calls-stop.ts"; // T297
export { ModelCallsStoppedError, stopModelCalls } from "./model-calls-stop.ts";
import { localModelRegistered } from "./models-file.ts";
import { imagesForModel } from "./vision-image.ts"; // v0.8.19.52
import { validateModelGenerationParameters } from "./model-parameters.ts";
import { serverTurn } from "./serial-server-gate.ts";
import { timedStep } from "./reply-timing.ts";
import { callProgress, promptText } from "./call-progress.ts"; // T288
import { isPolicyError, modelHttpStatus } from "./policy-refusal.ts"; // v0.8.23.20 (T130): one place
export { isPolicyError, modelHttpStatus };
import { ofAnotherCulturalSphere } from "./cultural-sphere.ts";
import { hasNoFreeUse, noteAnswer, noteRefusal, triedOrder, type KeyOf } from "./free-use.ts"; // T347
import { withoutAccountId } from "./openrouter-companies.ts"; // T346
import { noteRefusedSize } from "./request-size.ts"; // T346

const INCOMPLETE_ATTEMPTS = 3;

/**
 * Build the configured fallback route without recursive expansion.
 * Only the primary model and the model IDs written directly in that primary
 * model's fallback block are eligible. A fallback model's own fallback block
 * is never followed implicitly.
 */
export function expandConfiguredFallbackRoute(primaryModelId: string): ModelConfig[] {
    const primary = getModelConfig(primaryModelId);
    if (!primary) throw new Error(`Model ${primaryModelId} does not exist in models.json.`);

    const route: ModelConfig[] = [primary];
    for (const fallbackId of primary.fallback) {
        const fallback = getModelConfig(fallbackId);
        if (!fallback) throw new Error(`Fallback ${fallbackId} of model ${primaryModelId} was not found.`);
        route.push(fallback);
    }
    return route;
}

/**
 * Internal cognition uses the same finite one-level route configured for the Character.
 * Disabled providers are skipped before any request, exactly like ordinary speech.
 */
// v0.8.20.6 (the look's decision sometimes failed with the Aux model): "deliberate_look" is asked of the speaking model, not here
export const AUX_MODEL_PURPOSES = [
    "speech_intent",
    "deliberate_recall", // v0.8.19.7
    "deliberate_open", // v0.8.19.109
    "inner_talk_translation", // v0.8.19.135
    "recent_episodic",
    "active_context",
    "long_memory_extract",
    "recall_firing", // v0.8.19.230
    "semantic_revalidation",
    "semantic_extract",
    "research_interest",
    // v0.8.13.50: web-search source discovery reads only search results; the auxModel does it.
    "research_discovery",
] as const satisfies readonly LlmCallPurpose[];

const AUX_MODEL_PURPOSE_SET = new Set<LlmCallPurpose>(AUX_MODEL_PURPOSES);

export function purposeUsesAuxModel(purpose: LlmCallPurpose): boolean {
    return AUX_MODEL_PURPOSE_SET.has(purpose);
}

/** Resolve exactly one auxModel reference. auxModel chains are intentionally not followed. */
export function resolveAuxModelId(primaryModelId: string): string {
    const primary = getModelConfig(primaryModelId);
    if (!primary) throw new Error(`Model ${primaryModelId} does not exist in models.json.`);
    const aux = getModelConfig(primary.auxModel);
    if (!aux) throw new Error(`auxModel ${primary.auxModel} of model ${primary.id} was not found.`);
    if (aux.provider !== primary.provider) {
        throw new Error(`auxModel ${aux.id} of model ${primary.id} does not use the same provider.`);
    }
    return aux.id;
}

/**
 * T131 (Q55-A): the model that writes a reply after the Character talked it over in its own mind: the model's deliberationModel
 * (one level, the same provider: models-file.ts checks it), else the model itself.
 */
export function resolveDeliberationModelId(primaryModelId: string): string {
    const primary = getModelConfig(primaryModelId);
    if (!primary) throw new Error(`Model ${primaryModelId} does not exist in models.json.`);
    if (primary.deliberationModel === undefined) return primary.id;
    const chosen = getModelConfig(primary.deliberationModel);
    if (!chosen) throw new Error(`deliberationModel ${primary.deliberationModel} of model ${primary.id} was not found.`);
    return chosen.id;
}

export function characterInternalModelRouteForPurpose(primaryModelId: string, purpose: LlmCallPurpose): ModelConfig[] {
    const routePrimary = purposeUsesAuxModel(purpose) ? resolveAuxModelId(primaryModelId) : primaryModelId;
    return characterInternalModelRoute(routePrimary);
}

function characterInternalModelRoute(primaryModelId: string): ModelConfig[] {
    const rawRoute = expandConfiguredFallbackRoute(primaryModelId);
    const route = rawRoute.filter((item) => !isProviderDisabled(item.provider));
    if (route.length === 0) {
        throw new Error(`The character route of model ${primaryModelId} has no available provider. Check disabledProviders.`);
    }
    if (getDetailedLogsEnabled()) {
        for (const skipped of rawRoute.filter((item) => isProviderDisabled(item.provider))) {
            console.log(`[ProviderFailover] ${skipped.label}: provider ${skipped.provider} disabled; skipping internal cognition without API wait.`);
        }
    }
    return route;
}

/**
 * v0.8.19.219 (a router's models beside the local LLMs; a table, so that providerModel stays as simple): the models called at their
 * entry's URL. A local LLM's Web search: its SearXNG (searchUrl) or the Brave Search key; its counts calibrate its size estimate.
 * A router's model: the Brave Search key only (it has no SearXNG of its own); its counts calibrate too (T346: a request limit is counted through them).
 * T210 (R15): each gets the entry's contextWindowTokens, which its searches' results are fitted to.
 */
const SERVED_MODELS: Partial<Record<ModelConfig["provider"], (config: ModelConfig, maxTokens: number) => LLMModel>> = {
    local: (config, maxTokens) => new LocalModel(config.apiModel, maxTokens, config.baseUrl ?? "", { searchUrl: config.searchUrl, searchKey: () => webSearchApiKey(ownCharacterId()), temperature: config.temperature, reasoning: config.reasoning, calibrationId: config.id, contextWindowTokens: config.contextWindowTokens }),
    router: (config, maxTokens) => new RouterModel(config.apiModel, maxTokens, config.baseUrl ?? "", { searchKey: () => webSearchApiKey(ownCharacterId()), temperature: config.temperature, calibrationId: config.id, contextWindowTokens: config.contextWindowTokens }),
};
function providerModel(config: ModelConfig, maxTokensOverride?: number): LLMModel {
    const maxTokens = maxTokensOverride ?? config.maxTokens ?? 8192;
    // T191: a model whose entry states its capabilities is held to them (model-parameters.ts)
    if (config.provider === "anthropic") return new AnthropicModel(config.apiModel, maxTokens, config.reasoning, config.capabilities);
    if (config.provider === "openai") return new OpenAIModel(config.apiModel, maxTokens, config.reasoning, config.temperature, config.verbosity, config.capabilities);
    if (config.provider === "xai") return new XAIModel(config.apiModel, maxTokens, config.reasoning, config.capabilities);
    if (config.provider === "meta") return new MetaModel(config.apiModel, maxTokens, config.temperature, config.reasoning, config.capabilities);
    if (config.provider === "sakana") return new SakanaFuguModel(config.apiModel, maxTokens, config.reasoning, config.capabilities);
    const served = SERVED_MODELS[config.provider]; // v0.8.19.219: a local LLM or a router's model
    if (served) return served(config, maxTokens);
    if (CHAT_SERVICES[config.provider]) return new ChatServiceModel(config.provider, config.apiModel, maxTokens, { searchKey: () => webSearchApiKey(ownCharacterId()), reasoning: config.reasoning, capabilities: config.capabilities, contextWindowTokens: config.contextWindowTokens }); // T171; T210: the context a search's results are fitted to
    // v0.8.15.45: the level is validated per model (model-parameters.ts); no level means the API's default, not "medium".
    validateModelGenerationParameters({ provider: "google", apiModel: config.apiModel, reasoning: config.reasoning, temperature: config.temperature, capabilities: config.capabilities });
    const geminiEffort = config.reasoning?.effort as "minimal" | "low" | "medium" | "high" | "xhigh" | undefined; // v0.8.19.40: xhigh (Hydrogen)
    return new GeminiModel(config.apiModel, maxTokens, geminiEffort, [], undefined);
}

/**
 * v0.8.15.152: a local LLM whose server URL (baseUrl) is not written cannot be called: like a model without its API key,
 * it is skipped at once (isApiKeyNotConfiguredError), and the route goes on.
 */
export class LocalModelNotRegisteredError extends ApiKeyNotConfiguredError {
    constructor(config: ModelConfig) {
        super("local", [], config.label);
        this.message = `${config.label}: the local LLM has no server URL (baseUrl); enter it in the Advanced settings of the AI model.`;
    }
}

/**
 * The key a model is called with: its API key; a local LLM's is optional ("" without one), and a local LLM without its
 * server URL is not registered (LocalModelNotRegisteredError).
 */
function modelApiKey(config: ModelConfig, options: StreamTextOptions): string {
    if (config.provider !== "local") return options.getApiKey(config.provider, config.apiKeyEnv);
    if (!localModelRegistered(config)) throw new LocalModelNotRegisteredError(config);
    try { return options.getApiKey(config.provider, config.apiKeyEnv); }
    catch (error) { if (isApiKeyNotConfiguredError(error)) return ""; throw error; }
}

function isAbortError(error: unknown): boolean {
    return error instanceof Error && error.name === "AbortError";
}

function errorText(error: unknown): string {
    const raw = error instanceof Error ? error.message : String(error);
    const cause = connectionCause(error); // v0.8.22.91 (T75): why "fetch failed" (ECONNRESET, ENOTFOUND ...), not thrown away
    return `${raw}${cause && !raw.includes(cause) ? ` (${cause})` : ""}`.replaceAll(/\s+/gu, " ").slice(0, 700);
}

/**
 * Memory generation (RecentMemory episode compression, LongMemory extraction with its same-call Acquired Identity
 * proposals) is internal thinking that never becomes speech: HTTP451 and every other provider policy refusal advance
 * to the next model of the Character route, like ordinary transient failures. Speech never uses this rule, and
 * embeddings never switch models (mixing models would mix vector spaces).
 */
export function shouldAdvanceCharacterInternalModel(error: unknown): boolean {
    return isPolicyError(error) || isTransientModelFailure(error);
}

/**
 * Outcome of one memory-generation route. The route counts as refused when it ended with refusals and every other
 * model could not be started at all (missing credential, disabled provider); any other failure keeps its own error.
 */
export class InternalRouteRefusalTracker {
    private policyError: unknown = null;
    private otherFailure = false;

    note(error: unknown): void {
        if (isPolicyError(error)) this.policyError = error;
        else if (!isApiKeyNotConfiguredError(error) && !(error instanceof ProviderDisabledError)) this.otherFailure = true;
    }

    exhausted(lastError: unknown): unknown {
        return this.policyError && !this.otherFailure ? this.policyError : lastError;
    }
}

/**
 * v0.8.22.97 (T75): what a request held, without its text: a string by its length, an array and an object by their parts (the
 * request itself carried the memories, the whole conversation and the pictures' base64 into console.txt at every failure).
 */
function shapeOf(value: unknown): unknown {
    if (typeof value === "string") return `<${value.length} chars>`;
    if (Array.isArray(value)) return value.map(shapeOf);
    if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, shapeOf(part)]));
    return value;
}
/** v0.8.22.97 (T75): a request's size and, when it is JSON (every adapter's is), its shape. */
function requestSizeAndShape(body: string): { bytes: number; shape?: unknown } {
    const bytes = Buffer.byteLength(body, "utf8");
    if (!/^\s*[[{]/u.test(body)) return { bytes };
    try { return { bytes, shape: shapeOf(JSON.parse(body)) }; } catch { return { bytes }; }
}

function writeApiFailureDiagnostics(
    logLabel: string,
    reason: string,
    diagnostics: readonly ApiCallDiagnostic[],
): void {
    if (diagnostics.length === 0) return;
    const attempts = diagnostics.map(({ requestBody, responseHeaders = {}, ...rest }) => ({ ...rest, rawResponse: withoutAccountId(rest.rawResponse),
        responseHeaders: Object.fromEntries(Object.entries(responseHeaders).filter(([name]) => name.toLowerCase() !== "set-cookie")), // T346: the log may be handed to others
        request: requestSizeAndShape(requestBody) }));
    console.log(
        `[ApiFailureDetail] ${logLabel}: ${reason}\n` +
        JSON.stringify({ attempts }, null, 2),
    );
}

export class ProviderDisabledError extends Error {
    readonly provider: ApiKeyProvider;
    readonly modelId: string;

    constructor(config: ModelConfig) {
        super(`${config.label} skipped because provider ${config.provider} is disabled in config/models.json`);
        this.name = "ProviderDisabledError";
        this.provider = config.provider;
        this.modelId = config.id;
    }
}

export class ModelIdleTimeoutError extends Error {
    readonly modelId: string;
    readonly idleTimeoutSeconds: number;

    constructor(label: string, modelId: string, idleTimeoutSeconds: number) {
        super(`${label} timed out after ${idleTimeoutSeconds}s with no API/stream activity`);
        this.name = "ModelIdleTimeoutError";
        this.modelId = modelId;
        this.idleTimeoutSeconds = idleTimeoutSeconds;
    }
}

/** v0.8.20.9: the system prompt this model of the route gets (its own when the caller makes one for it). */
async function systemOfModel(options: StreamTextOptions, config: ModelConfig): Promise<string> {
    return (await options.systemFor?.(config)) ?? options.system;
}

/** The idle timer of one call: armed again at each sign of activity; when it runs out, the call is aborted. */
function idleTimer(seconds: number, controller: AbortController): { arm(): void; clear(): void; timedOut(): boolean } {
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = (): void => {
        if (timer) clearTimeout(timer);
        timer = undefined;
    };
    const arm = (): void => {
        clear();
        timer = setTimeout(() => {
            timedOut = true;
            controller.abort();
        }, timerSeconds(seconds) * 1000); // v0.8.19.64: a longer time-out waits as long as a timer can
    };
    return { arm, clear, timedOut: () => timedOut };
}
/** How a call that failed (not by its idle time-out) ended, for its telemetry. */
function failedCallStatus(error: unknown, options: StreamTextOptions): "aborted" | "policy_blocked" | "failed" {
    if (isAbortError(error) || options.signal?.aborted) return "aborted";
    return isPolicyError(error) ? "policy_blocked" : "failed";
}
/** The telemetry of a call that begins (none: no telemetry asked, or the caller has already given up). */
function beginCallTelemetry(options: StreamTextOptions, config: ModelConfig): ReturnType<typeof beginLlmCallTelemetry> | null {
    return options.telemetry && !options.signal?.aborted ? beginLlmCallTelemetry(options.telemetry, config.provider, config.id) : null;
}

/** v0.8.22.91 (T75): the wait before a model is tried again on a new connection, after its connection failed before any answer. */
const CONNECTION_RETRY_MS = 1_500;

/**
 * v0.8.22.91 (T75): one call of a model; when its connection fails before any answer came (a connection the service had
 * forgotten after a sleep or a change of line, a name not yet resolvable on waking: ECONNRESET, ENOTFOUND, EAI_AGAIN ...), the
 * same model once more on a new connection after a moment, before the route moves on (until then all of the route's models were
 * tried within a second and failed alike). A failure after the answer began, or with the service's answer, is as before.
 */
async function streamWithIdleTimeout(model: LLMModel, config: ModelConfig, options: StreamTextOptions): Promise<string> {
    let answered = false;
    try {
        return await streamOnceWithIdleTimeout(model, config, { ...options, onActivity: () => { answered = true; options.onActivity?.(); } });
    } catch (error) {
        const cause = connectionCause(error);
        if (answered || !cause || getApiCallDiagnostic(error)?.responseStatus !== undefined || options.signal?.aborted) throw error;
        console.warn(`[Retry] ${options.logLabel ?? "character"}: ${config.label}: the connection failed before any answer (${cause}); trying again on a new connection.`);
        await delay(CONNECTION_RETRY_MS, undefined, options.signal ? { signal: options.signal } : undefined);
        return await streamOnceWithIdleTimeout(model, config, options);
    }
}

/** One call of one model of a route: given up when nothing comes for the model's idle time; its telemetry begun and finished. */
async function streamOnceWithIdleTimeout(
    model: LLMModel,
    config: ModelConfig,
    options: StreamTextOptions,
): Promise<string> {
    const idleTimeoutSeconds = config.idleTimeoutSeconds ?? 900; // v0.8.19.64: as models-file.ts (was 180)
    const controller = new AbortController();
    const idle = idleTimer(idleTimeoutSeconds, controller);
    let usage: StreamTokenUsage = { inputTokens: null, outputTokens: null };
    const telemetryCallId = beginCallTelemetry(options, config);
    const abortFromCaller = (): void => controller.abort();
    let sent = "";

    if (options.signal?.aborted) abortFromCaller();
    else options.signal?.addEventListener("abort", abortFromCaller, { once: true });

    idle.arm();
    try {
        const system = await systemOfModel(options, config);
        const progress = callProgress(telemetryCallId, config.id); // T288: AI Model Activity's graph of a running call
        // T290: and by where its parts come from (A69-02: of the input made for this model; a call that tells none goes on at once;
        // R16: asked only while AI Model Activity hears the call)
        const sources = options.promptSourcesFor && progress.heard() ? await options.promptSourcesFor(config) : undefined;
        sent = promptText(system, options.messages);
        progress.input(sent, sources);
        const text = await model.streamText({
            ...options,
            system,
            signal: controller.signal,
            onText: (value) => {
                progress.output(value);
                options.onText(value);
            },
            onWebSearch: (results) => { // T290
                progress.search(results);
                options.onWebSearch?.(results);
            },
            onUsage: (value) => {
                usage = value;
                try { options.onUsage?.(value); } catch { /* Observability never changes generation. */ }
            },
            onActivity: () => {
                idle.arm();
                options.onActivity?.();
            },
        });
        finishLlmCallTelemetry(telemetryCallId, "completed", usage);
        noteAnswer(config, keysOf(options.getApiKey)); // T347
        // v0.8.15.156: a local LLM's own count of the input calibrates the size estimate (token-calibration.ts); v0.8.15.158:
        // round by round, in LocalModel (calibrationId), as the sum of a searching answer's rounds is no count of one input.
        return text;
    } catch (error) {
        if (idle.timedOut()) {
            finishLlmCallTelemetry(telemetryCallId, "timeout", usage);
            throw new ModelIdleTimeoutError(config.label, config.id, idleTimeoutSeconds);
        }
        finishLlmCallTelemetry(telemetryCallId, failedCallStatus(error, options), usage);
        const key = keysOf(options.getApiKey)(config);
        takeKeyOut(error, key); // T338: before anything reads what the service answered
        noteRefusal(config, keysOf(options.getApiKey), modelHttpStatus(error), refusedBody(error)); // T347
        noteRefusedSize(config.id, modelHttpStatus(error), refusedBody(error), sent); // T346
        sayClientError(error, config, key); // v0.8.22.41: an AI service's 4xx is an error in the log (the one place every call of an AI model passes)
        throw error;
    } finally {
        idle.clear();
        options.signal?.removeEventListener("abort", abortFromCaller);
    }
}


export function isTransientModelFailure(error: unknown): boolean {
    // Missing credentials are not transient in the literal sense, but they are an
    // immediate model-availability failure: never call the network or wait; advance
    // to the next configured model exactly like other recoverable availability failures.
    if (isApiKeyNotConfiguredError(error)) return true;
    if (isPolicyError(error)) return false; // v0.8.23.20 (T130): every kind of refusal
    if (error instanceof ProviderDisabledError || error instanceof ModelIdleTimeoutError || error instanceof IncompleteStreamError || error instanceof IncompleteResponseError) return true;
    if (error instanceof TypeError) return true; // fetch/network failures
    return transientByMessage(errorText(error));
}

/** v0.8.23.20 (R24): a failure whose message says the network dropped, or an HTTP status that another model or a later call may pass. */
function transientByMessage(message: string): boolean {
    if (/\b(?:ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENETUNREACH|fetch failed|network error|socket hang up)\b/i.test(message)) return true;
    const status = message.match(/\bAPI\s+(\d{3})\b/i)?.[1];
    if (status) {
        const code = Number(status);
        return code === 401 || code === 402 || code === 403 || code === 408 || code === 409 || code === 425 || code === 429 || code >= 500;
    }
    return false;
}


export type FallbackTransitionStatus = "not_started" | "completed" | "failed" | "timeout" | "aborted" | "policy_blocked";
export type FallbackTaskStatus = "not_evaluated" | "accepted" | "validation_failed";

function fallbackModelInfo(modelId: string, fallbackIndex: number): { provider: string; modelId: string; label: string; fallbackIndex: number } {
    const config = getModelConfig(modelId);
    return {
        provider: config?.provider ?? "unknown",
        modelId,
        label: config?.label ?? modelId,
        fallbackIndex,
    };
}

export function fallbackReasonFromError(error: unknown): {
    reason: string;
    callStatus: FallbackTransitionStatus;
    detail: string;
} {
    const detail = errorText(error);
    if (isApiKeyNotConfiguredError(error)) return { reason: "credential_unavailable", callStatus: "not_started", detail };
    if (error instanceof ProviderDisabledError) return { reason: "provider_disabled", callStatus: "not_started", detail };
    if (error instanceof ModelIdleTimeoutError) return { reason: "timeout", callStatus: "timeout", detail };
    if (isAbortError(error)) return { reason: "aborted", callStatus: "aborted", detail };
    // v0.8.23.20 (T130): one judgment of a refusal, and one reason for every kind of it (v0.8.23.20.2)
    if (isPolicyError(error)) return { reason: "policy_blocked", callStatus: "policy_blocked", detail }; // v0.8.23.20.1 (T130): every kind of refusal is the same reason
    const httpStatus = modelHttpStatus(error);
    if (error instanceof IncompleteResponseError) {
        return {
            reason: /empty response/iu.test(detail) ? "empty_response" : "incomplete_response",
            callStatus: "failed",
            detail,
        };
    }
    if (error instanceof IncompleteStreamError) return { reason: "incomplete_stream", callStatus: "failed", detail };
    if (error instanceof TypeError || /\b(?:ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENETUNREACH|fetch failed|network error|socket hang up)\b/iu.test(detail)) {
        return { reason: "network_error", callStatus: "failed", detail };
    }
    if (httpStatus !== null) return { reason: `http_${httpStatus}`, callStatus: "failed", detail };
    return { reason: "model_error", callStatus: "failed", detail };
}

export function logFallbackTransition(input: {
    label: string;
    purpose?: string;
    requestId?: string;
    fromModelId: string;
    fromFallbackIndex: number;
    toModelId: string;
    toFallbackIndex: number;
    callStatus: FallbackTransitionStatus;
    taskStatus: FallbackTaskStatus;
    reason: string;
    detail?: string;
}): void {
    const payload = {
        label: input.label,
        purpose: input.purpose ?? null,
        requestId: input.requestId ?? null,
        from: fallbackModelInfo(input.fromModelId, input.fromFallbackIndex),
        callStatus: input.callStatus,
        taskStatus: input.taskStatus,
        reason: input.reason,
        detail: input.detail?.replaceAll(/\s+/gu, " ").slice(0, 700) ?? null,
        to: fallbackModelInfo(input.toModelId, input.toFallbackIndex),
    };
    console.warn(`[Fallback] ${JSON.stringify(payload)}`);
}

export function logFallbackRecovered(input: {
    label: string;
    purpose?: string;
    requestId?: string;
    modelId: string;
    fallbackIndex: number;
}): void {
    console.log(`[FallbackRecovered] ${JSON.stringify({
        label: input.label,
        purpose: input.purpose ?? null,
        requestId: input.requestId ?? null,
        selected: fallbackModelInfo(input.modelId, input.fallbackIndex),
    })}`);
}

export type ConfiguredModelResult = {
    text: string;
    modelId: string;
    label: string;
};

/**
 * Run exactly one models.json entry; no cross-model fallback.
 * For paths such as LongMemory where the caller controls fallback conditions strictly.
 */
/** v0.8.15.159: the server of a model that answers one request at a time (a local LLM's URL), or null (the cloud: many at once). */
export function serialServerOf(config: ModelConfig): string | null {
    return config.provider === "local" && config.baseUrl ? `local ${config.baseUrl.replace(/\/+$/u, "")}` : null;
}
/** Every call of an AI model passes here: given up once the program is stopping (T297), then in its turn of the server. */
export async function inServerTurn(config: ModelConfig, options: StreamTextOptions, run: (signal: AbortSignal | undefined) => Promise<string>): Promise<string> {
    const stopping = modelCallsStopping();
    if (stopping.aborted) throw new ModelCallsStoppedError();
    const signal = options.signal ? AbortSignal.any([options.signal, stopping]) : stopping;
    try {
        return await inSerialServerTurn(config, { ...options, signal }, run);
    } catch (error) {
        if (stopping.aborted && !options.signal?.aborted) throw new ModelCallsStoppedError();
        throw error;
    }
}


/**
 * One call in its turn of the server (serialServerOf), the speech's first: a background call stopped for the speech is
 * run again from the start once the speech's calls are done (a local LLM gives its text only when complete, so nothing
 * of the stopped call was passed on). Other servers: as it is.
 */
async function inSerialServerTurn(config: ModelConfig, options: StreamTextOptions, run: (signal: AbortSignal | undefined) => Promise<string>): Promise<string> {
    const server = serialServerOf(config);
    if (!server) return run(options.signal);
    // v0.8.15.160: by the call's priority (high, medium, low; llm-call-telemetry.ts llmCallPriority).
    const priority = llmCallPriority(options.telemetry?.purpose);
    for (;;) {
        const turn = await timedStep(`Waiting for ${config.label}`, () => serverTurn(server, priority, options.signal)); // T122: the local server's turn
        try {
            return await run(options.signal ? AbortSignal.any([options.signal, turn.signal]) : turn.signal);
        } catch (error) {
            if (turn.preempted() && !options.signal?.aborted) {
                console.log(`[Local] ${options.logLabel ?? "request"}: stopped for the speech on ${config.label}; it is run again after it`);
                continue;
            }
            throw error;
        } finally {
            turn.release();
        }
    }
}

/**
 * v0.8.22.41: an AI service that answers 4xx to a call (a key it does not take, no credit, a model the key may not use) is an
 * error in the log: the provider, the AI model, the HTTP status and what the service answered. The key's value is never
 * written (an answer that repeats it has it taken out). The call's failure goes on as before (the next model is tried).
 * Said where every call of an AI model passes (streamOnceWithIdleTimeout): the one model's call and the route's.
 */
function sayClientError(error: unknown, config: ModelConfig, key: string | null): void {
    // 451 and the other policy blocks are said as one ([PolicyBlock]), where the route decides what follows
    if (isPolicyError(error)) return;
    // v0.8.22.50: the line is made in one place (service-said.ts clientErrorLine); the key the call was made with is kept out of it
    const line = clientErrorLine(config.provider, config.label, modelHttpStatus(error), refusedBody(error) || errorText(error), () => key);
    if (line) console.error(line);
}
/**
 * T338: the key the call was made with taken out of all that its failure carries (its words, its stack, the service's answer): a
 * service or a relay may repeat the key, and every line of the log about the failure ([ApiFailureDetail], [Fallback],
 * [PolicyBlock], [ModelRoute]) is written from these. A failure of a call without a key is as it was.
 */
function takeKeyOut(error: unknown, key: string | null): void {
    if (!key || !(error instanceof Error)) return;
    takeKeyOutOfError(error, key);
    if (error instanceof GeminiHttpError) error.detail = keyTakenOut(error.detail, key);
    const diagnostic = getApiCallDiagnostic(error);
    if (diagnostic) takeKeyOutOfAnswer(diagnostic, key);
}
/** T338: and out of the answer as the record of the call keeps it: its body, its status text and its headers. */
function takeKeyOutOfAnswer(diagnostic: ApiCallDiagnostic, key: string): void {
    diagnostic.rawResponse = keyTakenOut(diagnostic.rawResponse, key);
    if (diagnostic.responseStatusText) diagnostic.responseStatusText = keyTakenOut(diagnostic.responseStatusText, key);
    if (diagnostic.responseHeaders) diagnostic.responseHeaders = Object.fromEntries(Object.entries(diagnostic.responseHeaders).map(([name, value]) => [name, keyTakenOut(value, key)]));
}
/** What the service answered to a call it refused, whole ("" when the error carries no answer). */
function refusedBody(error: unknown): string {
    return getApiCallDiagnostic(error)?.rawResponse || (error instanceof GeminiHttpError ? error.detail : "");
}
type FailedAttempt = { config: ModelConfig; options: StreamTextOptions; attempt: number; attempts: number; attemptDiagnostics: ApiCallDiagnostic[] };
/**
 * v0.8.22.41 (out of streamConfiguredModel, by role): what a failed attempt leads to. It returns when the same model is tried
 * again (an incomplete answer, while attempts are left); anything else is thrown: an abort as it is, a provider's policy
 * block as a ProviderPolicyError, any other failure with its record written.
 */
function retryOrThrow(error: unknown, attempted: FailedAttempt): void {
    const { config, options, attempt, attempts, attemptDiagnostics } = attempted;
    const diagnostic = getApiCallDiagnostic(error);
    if (diagnostic) attemptDiagnostics.push(diagnostic);
    throwAbortOrPolicyBlock(error, config, options);
    const incomplete = error instanceof IncompleteStreamError || error instanceof IncompleteResponseError;
    if (incomplete && retriesSameModel(error, attempted)) return;
    if (diagnostic) {
        writeApiFailureDiagnostics(
            options.logLabel ?? "request",
            incomplete
                ? `${config.label} remained incomplete after ${attempt}/${attempts}`
                : `${config.label} failed (${diagnostic.failureKind})`,
            incomplete ? attemptDiagnostics : [diagnostic],
        );
    }
    throw error;
}
/** An abort is thrown as it is; a provider's policy block is said in the log and thrown as a ProviderPolicyError. */
function throwAbortOrPolicyBlock(error: unknown, config: ModelConfig, options: StreamTextOptions): void {
    if (isAbortError(error) || options.signal?.aborted) throw error;
    if (!isPolicyError(error)) return;
    console.error(
        `[PolicyBlock] ${options.logLabel ?? "request"}: ${config.label} was blocked by provider policy (${errorText(error)}).`,
    );
    throw error instanceof ProviderPolicyError
        ? error
        : new ProviderPolicyError(config.provider, config.id, errorText(error));
}
/** Whether an incomplete answer is asked for again from the same model (while attempts are left); said in the log and told to the caller. */
function retriesSameModel(error: unknown, { config, options, attempt, attempts }: FailedAttempt): boolean {
    if (!isRetryableIncompleteResponse(error) || attempt >= attempts) return false;
    console.warn(
        `[Retry] ${options.logLabel ?? "request"}: ${config.label} incomplete; retrying same model (${attempt + 1}/${attempts}).`,
    );
    options.onRetry?.({ modelId: config.id, attempt: attempt + 1, maxAttempts: attempts });
    return true;
}

export async function streamConfiguredModel(
    modelId: string,
    options: StreamTextOptions,
    maxTokensOverride?: number,
): Promise<ConfiguredModelResult> {
    const config = getModelConfig(modelId);
    if (!config) throw new Error(`Model ${modelId} does not exist in models.json.`);
    if (isProviderDisabled(config.provider)) throw new ProviderDisabledError(config);
    // Resolve credentials before starting telemetry/timers or touching the network.
    // A missing key is a zero-wait availability failure for the caller's fallback loop.
    const resolvedApiKey = modelApiKey(config, options);
    const model = providerModel(config, maxTokensOverride);
    const attempts = config.provider === "google" ? 1 : INCOMPLETE_ATTEMPTS;
    let lastError: unknown;
    const attemptDiagnostics: ApiCallDiagnostic[] = [];

    for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
            const text = await inServerTurn(config, options, (signal) => streamWithIdleTimeout(model, config, {
                ...options,
                signal,
                // v0.8.15.170: a model without `vision` gets no image (nothing is assumed about what it accepts).
                // v0.8.19.52: one with it gets them scaled to its own limits (models.json visionLimits; vision-image.ts).
                // v0.8.19.77: Anthropic and Google as sent (they scale by themselves; vision-image.ts limitsFor).
                ...(options.images?.length ? { images: config.vision === true ? imagesForModel(options.images, config.visionLimits, config.provider) : [] } : {}),
                getApiKey: (provider: ApiKeyProvider) =>
                    provider === config.provider ? resolvedApiKey : options.getApiKey(provider, config.apiKeyEnv),
            }));
            if (!text.trim()) throw new IncompleteResponseError(config.provider, config.apiModel, 0, "empty response");
            return { text, modelId: config.id, label: config.label };
        } catch (error) {
            lastError = error;
            retryOrThrow(error, { config, options, attempt, attempts, attemptDiagnostics });
        }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
/** v0.8.22.92 (R24, T54: ConfiguredFallbackModel.streamText, 52, by its parts): one call along the route: what the caller gave, and what has failed so far. */
type RouteCall = {
    options: StreamTextOptions;
    telemetryRequestId: string | undefined;
    lastError: unknown;
    /** v0.8.22.97 (T75): every model called that failed, in the route's order (for the one line when none answered). */
    failed: Array<{ label: string; error: unknown }>;
    noKey: string[];
    /** T347: the places of the route tried so far, and those it leaves out (imageLeftOut). */
    tried: Set<number>;
    /** T347: the places of the route in the order this call tries them (free-use.ts triedOrder), as read last. */
    order: readonly number[];
    leftOut: (at: number) => boolean;
};
/** T347: what a call has tried of the route, and in which order it tries it. */
type RouteTried = Pick<RouteCall, "tried" | "order">;
/** T347: the places after `place` in a call's order that it has not tried (a model refused for having no free use moves to the end, tried already). */
function placesAfter(call: RouteTried, place: number): number[] {
    const at = call.order.indexOf(place);
    return at < 0 ? [] : call.order.slice(at + 1).filter((next) => !call.tried.has(next));
}
/** One position of the route as it is tried: its model, where it stands, and the place the route goes on to (T347: known once the model has failed). */
type RoutePlace = { config: ModelConfig; index: number };
type RouteStep = RoutePlace & { next: () => RoutePlace | undefined };
/** A failed attempt of a model: the error, which attempt it was, how many there may be, and their API diagnostics so far. */
type RouteAttempt = { error: unknown; attempt: number; attempts: number; attemptDiagnostics: ApiCallDiagnostic[] };

/** T346: no model of a route answered: with each called model's own error, for what the failure comes from (free-limit.ts). */
export class RouteFailedError extends Error {
    readonly failures: readonly unknown[];
    constructor(message: string, failures: readonly unknown[]) { super(message); this.failures = failures; }
}

/** v0.8.22.92 (R24): the move to the next model of the route (none after the last): logged as a fallback transition and told to the caller. */
function advanceTo(call: RouteCall, step: RouteStep, error: unknown, maxAttempts: number): void {
    const next = step.next();
    if (!next) return;
    const reason = fallbackReasonFromError(error);
    logFallbackTransition({
        label: call.options.logLabel ?? "character",
        purpose: call.options.telemetry?.purpose,
        requestId: call.telemetryRequestId,
        fromModelId: step.config.id,
        fromFallbackIndex: step.index,
        toModelId: next.config.id,
        toFallbackIndex: next.index,
        callStatus: reason.callStatus,
        taskStatus: "not_evaluated",
        reason: reason.reason,
        detail: reason.detail,
    });
    call.options.onRetry?.({ modelId: next.config.id, attempt: 1, maxAttempts, nextModelId: next.config.id });
}

/**
 * v0.8.22.92 (R24): which of the route's models a call leaves out: v0.8.19.59 (a fallback that does not see images is no
 * fallback when images are given): with images, the models that do not see images (models.json vision); said once in the log.
 * v0.8.19.60 (a speaking model without vision falls back at once): the first model too, when one that sees images can be called.
 */
function imageLeftOut(route: readonly ModelConfig[], options: StreamTextOptions, withImages: boolean): (at: number) => boolean {
    const leftOut = (at: number): boolean => withImages && route[at]!.vision !== true;
    const blind = route.filter((_, at) => leftOut(at));
    if (blind.length) console.log(`[Image] ${options.logLabel ?? "character"}: images are given, so the models that do not see images are left out of the route: ${blind.map((config) => config.label).join(", ")}`);
    return leftOut;
}

/** v0.8.19.60: whether a model can be called (its API key is there; a local model registered). */
function callable(config: ModelConfig, getApiKey: StreamTextOptions["getApiKey"]): boolean {
    return keysOf(getApiKey)(config) !== null;
}
/** T347: the key each model is called with (modelApiKey); null for a model that cannot be called. */
function keysOf(getApiKey: StreamTextOptions["getApiKey"]): KeyOf {
    return (config) => { try { return modelApiKey(config, { getApiKey } as StreamTextOptions); } catch { return null; } };
}

/** v0.8.22.92 (R24): the model's API key; null when none is configured (the route goes on without calling it; it is listed as skipped). */
function stepKey(call: RouteCall, step: RouteStep): string | null {
    const { config } = step;
    const { options } = call;
    let resolvedApiKey: string;
    try {
        resolvedApiKey = modelApiKey(config, options);
    } catch (error) {
        call.lastError = error;
        if (!isApiKeyNotConfiguredError(error)) throw error;
        call.noKey.push(config.label);
        advanceTo(call, step, error, 1);
        return null;
    }
    return resolvedApiKey;
}

/** v0.8.22.92 (R24): one model's answer (an empty one is incomplete), its recovery logged when it is a fallback. */
async function answerOf(call: RouteCall, step: RouteStep, model: LLMModel, resolvedApiKey: string): Promise<string> {
    const { config, index } = step;
    const { options } = call;
    const pictures = options.images?.slice((await options.imagesLeftOutFor?.(config)) ?? 0); // v0.8.22.99 (T31): less those its own input left out
    const text = await inServerTurn(config, options, (signal) => streamWithIdleTimeout(model, config, {
        ...options,
        signal,
        // v0.8.15.170: the images go only to a model that sees them (models.json vision); a fallback without it gets the text alone.
        // v0.8.19.52: each scaled to that model's own limits (a fallback of another maker gets its own size).
        ...(pictures?.length || options.images?.length ? { images: config.vision === true && pictures?.length ? imagesForModel(pictures, config.visionLimits, config.provider) : [] } : {}),
        ...(options.telemetry ? { telemetry: { ...options.telemetry, requestId: call.telemetryRequestId, fallbackIndex: index } } : {}),
        getApiKey: (provider: ApiKeyProvider) =>
            provider === config.provider ? resolvedApiKey : options.getApiKey(provider, config.apiKeyEnv),
    }));
    if (!text.trim()) throw new IncompleteResponseError(config.provider, config.apiModel, 0, "empty response");
    if (index > 0) {
        logFallbackRecovered({
            label: options.logLabel ?? "character",
            purpose: options.telemetry?.purpose,
            requestId: call.telemetryRequestId,
            modelId: config.id,
            fallbackIndex: index,
        });
    }
    return text;
}

/**
 * v0.8.22.92 (R24): what a failed attempt leads to: "again" (an incomplete answer, the same model once more) or "next" (the
 * route goes on); an abort, and a policy refusal that stops the route, are thrown.
 */
function afterAttemptFailure(call: RouteCall, step: RouteStep, failed: RouteAttempt, advanceOnPolicyRefusal: boolean): "again" | "next" {
    const { error, attempt, attempts, attemptDiagnostics } = failed;
    call.lastError = error;
    const diagnostic = getApiCallDiagnostic(error);
    if (diagnostic) attemptDiagnostics.push(diagnostic);
    if (isAbortError(error) || call.options.signal?.aborted) throw error;
    if (isPolicyError(error)) return policyRefusal(call, step, error, attempts, advanceOnPolicyRefusal);
    const incomplete = error instanceof IncompleteStreamError || error instanceof IncompleteResponseError;
    if (incomplete && isRetryableIncompleteResponse(error) && attempt < attempts) {
        console.warn(
            `[Retry] ${call.options.logLabel ?? "character"}: ${step.config.label} incomplete; retrying same model (${attempt + 1}/${attempts}).`,
        );
        call.options.onRetry?.({
            modelId: step.config.id,
            attempt: attempt + 1,
            maxAttempts: attempts,
        });
        return "again";
    }
    if (diagnostic) reportAttemptFailure(call, step, failed, incomplete, diagnostic);
    advanceTo(call, step, error, attempts);
    return "next";
}

/** v0.8.22.92 (R24): a model's failure written with its API diagnostics (an incomplete answer with every attempt's). */
function reportAttemptFailure(call: RouteCall, step: RouteStep, failed: RouteAttempt, incomplete: boolean, diagnostic: ApiCallDiagnostic): void {
    writeApiFailureDiagnostics(
        call.options.logLabel ?? "character",
        incomplete
            ? `${step.config.label} remained incomplete after ${failed.attempt}/${failed.attempts}`
            : `${step.config.label} failed (${diagnostic.failureKind})`,
        incomplete ? failed.attemptDiagnostics : [diagnostic],
    );
}

/**
 * v0.8.22.92 (R24): a provider's policy refusal: internal cognition that opted in (advanceOnPolicyRefusal) moves on to the next
 * model; anything else stops the route there.
 */
function policyRefusal(call: RouteCall, step: RouteStep, error: unknown, attempts: number, advanceOnPolicyRefusal: boolean): "next" {
    const policyError = error instanceof ProviderPolicyError
        ? error
        : new ProviderPolicyError(step.config.provider, step.config.id, errorText(error));
    if (advanceOnPolicyRefusal && step.next()) {
        advanceTo(call, step, error, attempts);
        return "next";
    }
    console.error(
        `[PolicyBlock] ${call.options.logLabel ?? "character"}: ${step.config.label} was blocked by provider policy ` +
        `(${errorText(error)}); fallback stopped.`,
    );
    throw policyError;
}

/** v0.8.23.21 (out of the constructor, R24): the route as given (each ID a model of models.json), else the primary's own fallback route. */
function configuredRoute(primary: ModelConfig, routeOverride: readonly string[] | undefined): ModelConfig[] {
    if (!routeOverride?.length) return expandConfiguredFallbackRoute(primary.id);
    return routeOverride.map((id) => {
        const item = getModelConfig(id);
        if (!item) throw new Error(`Route ${id} of model ${primary.id} was not found.`);
        return item;
    });
}

/** v0.8.23.21 (T130): the model chosen by features.json jurisdictionModel (its ID was checked at startup against models.json). */
function chosenModel(id: string | null): ModelConfig | null {
    if (id === null) return null;
    const config = getModelConfig(id);
    if (!config) throw new Error(`jurisdictionModel ${id} does not exist in models.json.`);
    return config;
}

/** v0.8.23.21.3 (T130, R15): the route and, after it, the model chosen to make a refused answer once more (one the route lacks, of a provider not disabled). */
function sizedRoute(route: readonly ModelConfig[], chosen: ModelConfig | null): readonly ModelConfig[] {
    if (!chosen || isProviderDisabled(chosen.provider) || route.some((config) => config.id === chosen.id)) return route;
    return [...route, chosen];
}

/**
 * Fall back in the order written in models.json; only a model the key has no free use of goes last (T347: free-use.ts triedOrder).
 * Availability, authentication, billing, rate limit, HTTP failure and incomplete streams advance to the next model.
 * A provider safety / content-policy refusal stops the route, unless the caller is internal cognition that never
 * becomes speech and opts in with advanceOnPolicyRefusal; then any policy refusal advances to the next model.
 */
export class ConfiguredFallbackModel extends LLMModel {
    readonly label: string;
    readonly route: readonly ModelConfig[];
    readonly maxTokensOverride?: number;
    readonly advanceOnPolicyRefusal: boolean;
    /** v0.8.23.18 (T130): config/features.json jurisdictionSwitch (the Character's speaking model only). */
    readonly switchJurisdictionOnPolicyRefusal: boolean;
    /** v0.8.23.21 (T130): features.json jurisdictionModel, the model chosen to make it once more (null: chosen from the route). */
    readonly jurisdictionModel: ModelConfig | null;
    /**
     * v0.8.23.21.3 (T130, R15): the models its input is made for: the route, then the chosen jurisdictionModel when the switch
     * is on and it is not in the route (it is given the same input when it makes a refused answer once more).
     */
    readonly sizedRoute: readonly ModelConfig[];
    lastUsedModelId: string | null = null;
    /** The route entry of the latest attempt (the model that answered, refused or failed last). */
    lastAttemptedModelId: string | null = null;
    /** v0.8.15.12: the position in `route` of that attempt (a route may list the same model more than once). */
    lastAttemptedRouteIndex = -1;
    /** T347: the latest call: the order it tried the route in, and what it tried. */
    private lastCall: RouteTried | null = null;

    constructor(
        primaryModelId: string,
        maxTokensOverride?: number,
        routeOverride?: readonly string[],
        options?: { advanceOnPolicyRefusal?: boolean; switchJurisdictionOnPolicyRefusal?: boolean; jurisdictionModelId?: string | null },
    ) {
        const primary = getModelConfig(primaryModelId);
        if (!primary) throw new Error(`Model ${primaryModelId} does not exist in models.json.`);
        const rawRoute = configuredRoute(primary, routeOverride);
        const route = rawRoute.filter((item) => !isProviderDisabled(item.provider));
        if (route.length === 0) {
            throw new Error(`The route of model ${primary.id} has no available provider. Check disabledProviders.`);
        }
        const effectivePrimary = route[0]!;
        super(effectivePrimary.provider, effectivePrimary.id, maxTokensOverride ?? effectivePrimary.maxTokens ?? primary.maxTokens ?? 8192);
        this.label = effectivePrimary.label;
        this.maxTokensOverride = maxTokensOverride;
        this.route = route;
        this.advanceOnPolicyRefusal = options?.advanceOnPolicyRefusal === true;
        this.switchJurisdictionOnPolicyRefusal = options?.switchJurisdictionOnPolicyRefusal === true;
        this.jurisdictionModel = chosenModel(options?.jurisdictionModelId ?? null);
        this.sizedRoute = sizedRoute(route, this.switchJurisdictionOnPolicyRefusal ? this.jurisdictionModel : null);
        if (getDetailedLogsEnabled()) {
            for (const skipped of rawRoute.filter((item) => isProviderDisabled(item.provider))) {
                console.log(`[ProviderFailover] ${skipped.label}: provider ${skipped.provider} disabled; skipping without API wait.`);
            }
        }
    }

    /**
     * v0.8.19.60: whether a model of the route sees images (models.json vision) and can be called (its API key is there;
     * a local model registered). chat.ts gives the turn's images when one can; the route then starts from the first such model.
     */
    seesImages(getApiKey: StreamTextOptions["getApiKey"]): boolean {
        return this.route.some((config) => config.vision === true && callable(config, getApiKey));
    }

    /** T347: the models the route still had after the latest attempt, in the order they would have been tried, none that call has tried (none before the first attempt). */
    routeAfterLastAttempt(): ModelConfig[] {
        return this.lastCall ? placesAfter(this.lastCall, this.lastAttemptedRouteIndex).map((place) => this.route[place]!) : [];
    }

    /**
     * T347: when the service gives the key no free use of the route's first model (the one chosen for the Character): the model that
     * answers in its place, which is the one that answered last, else the first that can be called in the order tried; null otherwise.
     */
    answersInstead(getApiKey: StreamTextOptions["getApiKey"]): ModelConfig | null {
        const keyOf = keysOf(getApiKey), chosen = this.route[0]!;
        if (!hasNoFreeUse(chosen, keyOf)) return null;
        const others = triedOrder(this.route, keyOf, Infinity).map((at) => this.route[at]!).filter((config) => config.id !== chosen.id);
        return others.find((config) => config.id === this.lastUsedModelId) ?? others.find((config) => keyOf(config) !== null && !hasNoFreeUse(config, keyOf)) ?? null;
    }

    override async streamText(options: StreamTextOptions): Promise<string> {
        // v0.8.15.0: the failure of the last model actually called is what is reported (a model without an API key is
        // only listed as skipped); before, "no API key" of the route's last model hid why the models with a key failed.
        const call: RouteCall = {
            options, lastError: undefined, failed: [], noKey: [], tried: new Set(), order: [],
            leftOut: imageLeftOut(this.route, options, Boolean(options.images?.length) && this.seesImages(options.getApiKey)),
            telemetryRequestId: options.telemetry ? (options.telemetry.requestId?.trim() || createLlmTelemetryRequestId()) : undefined,
        };
        this.lastUsedModelId = null;
        this.lastAttemptedModelId = null;
        this.lastAttemptedRouteIndex = -1;
        this.lastCall = call;
        for (let place = this.nextPlace(call); place; place = this.nextPlace(call)) {
            const step: RouteStep = { ...place, next: () => this.nextPlace(call) };
            call.tried.add(step.index);
            this.lastAttemptedModelId = step.config.id;
            this.lastAttemptedRouteIndex = step.index;
            const answer = await this.answerOrOtherSphere(call, step);
            if (answer !== null) {
                this.lastUsedModelId = answer.modelId;
                options.onModel?.(answer.modelId); // T230: this call's own (lastUsedModelId is the last call's of any chat)
                return answer.text;
            }
        }
        // v0.8.22.97 (T75): said as an [ERROR] here, where every call of a route ends when no model answered: its purpose and each model's reason
        const failure = this.allFailed(call);
        console.error(`[ModelRoute] ${options.logLabel ?? "character"}: ${failure.message}`);
        throw failure;
    }

    /** v0.8.22.92 (R24, T54: streamText, 52, by its parts): the place of the route tried next: one not tried yet and not left out (T347: in triedOrder, read anew each time: a refusal of this call counts). */
    private nextPlace(call: RouteCall): RoutePlace | undefined {
        call.order = triedOrder(this.route, keysOf(call.options.getApiKey));
        const index = call.order.find((at) => !call.tried.has(at) && !call.leftOut(at));
        return index === undefined ? undefined : { config: this.route[index]!, index };
    }

    /**
     * v0.8.23.18 (T130): a model's answer (null when the route goes on). When the provider refused it for its content and the
     * Character has jurisdictionSwitch, the answer is made once more by the model chosen for it (v0.8.23.21: features.json
     * jurisdictionModel), else by the first model after it in the route whose provider is of another cultural sphere
     * (cultural-sphere.ts), whose laws and policy differ; when that one does not answer either (or has no API key), the refusal
     * stands as it was (the route stops there, as without the switch).
     */
    private async answerOrOtherSphere(call: RouteCall, step: RouteStep): Promise<{ text: string; modelId: string } | null> {
        try {
            const text = await this.tryStep(call, step);
            return text === null ? null : { text, modelId: step.config.id };
        } catch (refusal) {
            const other = this.switchJurisdictionOnPolicyRefusal && isPolicyError(refusal) ? this.otherJurisdiction(call, step) : null;
            if (!other) throw refusal;
            console.warn(`[PolicyBlock] ${call.options.logLabel ?? "character"}: made once more with ${other.config.label}, of another cultural sphere than ${step.config.label}.`);
            this.lastAttemptedModelId = other.config.id;
            // a chosen model is no place of the route (-1): the position stays the refused one, so what reads it (Speech Intent's consultation) goes on after it
            this.lastAttemptedRouteIndex = other.index < 0 ? step.index : other.index;
            const text = await this.tryStep(call, other).catch((error: unknown) => {
                if (isAbortError(error) || call.options.signal?.aborted) throw error;
                return null; // its own failure is in the log (afterAttemptFailure); what the caller gets is the first refusal
            });
            if (text === null) throw refusal;
            return { text, modelId: other.config.id };
        }
    }

    /**
     * v0.8.23.21 (T130): the model that makes a refused answer once more: the chosen one (index -1: not a place of the route) when
     * it can be called and its provider is not disabled (v0.8.23.21.3), else none; without a choice, the first model after `step` in the route of another cultural sphere.
     */
    private otherJurisdiction(call: RouteCall, step: RouteStep): RouteStep | null {
        const chosen = this.jurisdictionModel;
        if (!chosen) return this.otherSphereAfter(call, step);
        return callable(chosen, call.options.getApiKey) && !isProviderDisabled(chosen.provider) ? { config: chosen, index: -1, next: () => undefined } : null;
    }

    /** v0.8.23.18 (T130): the first model after `step` in the order tried (T347: placesAfter; not left out, callable) of another cultural sphere; null when none. */
    private otherSphereAfter(call: RouteCall, step: RouteStep): RouteStep | null {
        const at = placesAfter(call, step.index).find((index) => !call.leftOut(index) && callable(this.route[index]!, call.options.getApiKey) && ofAnotherCulturalSphere(step.config, this.route[index]!));
        return at === undefined ? null : { config: this.route[at]!, index: at, next: () => undefined };
    }

    /**
     * v0.8.22.92 (R24): one model of the route: its answer, or null when the route goes on (no API key, a failure, a refusal
     * internal cognition may move past). GeminiModel itself retries an incomplete stream of the same model three times.
     */
    private async tryStep(call: RouteCall, step: RouteStep): Promise<string | null> {
        const resolvedApiKey = stepKey(call, step);
        if (resolvedApiKey === null) return null;
        const model = providerModel(step.config, this.maxTokensOverride);
        const attempts = step.config.provider === "google" ? 1 : INCOMPLETE_ATTEMPTS;
        const attemptDiagnostics: ApiCallDiagnostic[] = [];
        for (let attempt = 1; attempt <= attempts; attempt++) {
            try {
                return await answerOf(call, step, model, resolvedApiKey);
            } catch (error) {
                if (afterAttemptFailure(call, step, { error, attempt, attempts, attemptDiagnostics }, this.advanceOnPolicyRefusal) === "next") {
                    call.failed.push({ label: step.config.label, error });
                    return null;
                }
            }
        }
        return null;
    }

    /**
     * v0.8.22.92 (R24): the error when no model of the route answered: v0.8.22.97 (T75) every model actually called and why
     * (until then the last one alone), and those skipped without a key.
     */
    private allFailed(call: RouteCall): Error {
        const skipped = call.noKey.length ? ` Skipped without an API key: ${[...new Set(call.noKey)].join(", ")}.` : "";
        const reasons = call.failed.map((item) => `${item.label}: ${errorText(item.error)}`).join("; ");
        return new RouteFailedError(
            `All models failed to respond (${this.route.map((item) => item.label).join(" -> ")}): `
            + (reasons ? `${reasons}.${skipped}` : `${errorText(call.lastError)}`),
            call.failed.map((item) => item.error),
        );
    }
}
