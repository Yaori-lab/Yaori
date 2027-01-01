// v0.8.19.64 (answers cut by a time-out arrived seconds later): Node's fetch no longer gives up after 300 s by itself
import "./fetch-limits.ts";
import { unlimitedFetch } from "./image-generation.ts"; // v0.8.19.179; v0.8.19.180: every AI model, not the local ones only
import { watchedLocalFetch } from "./local-server-watch.ts"; // v0.8.19.209
import { characterSlot, forgetSlots, knownSlots, noteServerAnswer } from "./local-slots.ts"; // T73
import { openAIRequestControls, validateModelGenerationParameters } from "./model-parameters.ts";
import type { ModelMessage } from "./types.ts";
import type { PromptSource } from "./prompt-sources.ts"; // T290
import type { ModelReasoningConfig, ModelVerbosity } from "./config.ts";
import type { DeclaredCapabilities } from "./model-capabilities.ts"; // T191
import { getConfiguredTimeZone } from "./time-zone.ts";
import { llmCallPriority, tokenCountOrNull, type LlmCallTelemetryContext } from "./llm-call-telemetry.ts";
import type { LlmLanguageContext } from "./llm-language.ts";
import { webSearchLimitOrDefault } from "./cognition.ts"; // T210
import { askedAwayFrom, OPENROUTER_FREE, withoutAccountId } from "./openrouter-companies.ts"; // T346
import { keyTakenOut, refusalSaid, saysNoFreeUse } from "./service-said.ts"; // T341
import { LOCAL_WEB_SEARCH_RESULTS, LOCAL_WEB_SEARCH_TOOL, searchBrave, searchQueryOf, searchSearxng, searchToolContent, searchToolResults, type LocalSearchResult } from "./local-web-search.ts";
import { contextInputRoom, estimateInputTokens, recordTokenUsage } from "./token-calibration.ts";
import { beginningOf, itemsForCall, promptRoom, type CallOfItems } from "./prompt-fit.ts"; // T210 (R15): a search's results fitted to the context
import { SharedBeginnings } from "./prompt-prefix.ts"; // T342: where a prompt stops being the same as the one before it

export type ApiKeyProvider = "anthropic" | "google" | "sakana" | "openai" | "meta" | "xai" | "mistral" | "deepseek" | "moonshot" | "local" | "router"; // v0.8.15.152: "local", a local LLM; v0.8.19.219: "router", an OpenAI-compatible router; T171: "mistral", T172: "deepseek", T173: "moonshot", AI services of CHAT_SERVICES

/**
 * `inputTokens`: the whole input of the call, whatever the service read again or kept of it (T342: Claude's usage tells the three
 * apart, and only their sum is the input).
 * T73: `reusedInputTokens`, of the input, the tokens the server did not read again (the same beginning as a prompt it had read:
 * llama-server's prompt cache, a local LLM's usage prompt_tokens_details.cached_tokens; T342: an AI service's prompt cache, Claude's
 * cache_read_input_tokens, OpenAI's and Sakana's cached_tokens, Gemini's cachedContentTokenCount); absent: not told.
 * T342: `cacheWriteTokens`, of the input, the tokens the service kept for later calls at its price of keeping (Claude's
 * cache_creation_input_tokens, OpenAI's cache_write_tokens); absent: not told (a service that keeps at no price of its own tells none).
 */
export type StreamTokenUsage = { inputTokens: number | null; outputTokens: number | null; reusedInputTokens?: number | null; cacheWriteTokens?: number | null };

export type ModelDocumentInput = {
    mimeType: "application/pdf";
    dataBase64: string;
    filename: string;
};

/** v0.8.15.170: a PNG the speaking model sees (attachments.ts LoadedImage): given with the LAST user message. */
// v0.8.19.52: with the PNG as it was sent (`original`), which vision-image.ts scales to each model's limits (`width`, `height`: as given)
export type ModelImageInput = { mimeType: "image/png"; dataBase64: string; filename: string; original?: Buffer; width?: number; height?: number };
/** The index of the message the images go with (the last user message), or -1. */
function lastUserIndex(messages: readonly ModelMessage[]): number {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i]!.role === "user") return i;
    return -1;
}

export function providerSupportsPdfInput(provider: ApiKeyProvider): boolean {
    return provider === "openai" || provider === "anthropic" || provider === "google";
}

export function providerPdfMaxBytes(provider: ApiKeyProvider): number {
    if (provider === "google") return 50 * 1024 * 1024;
    if (provider === "openai") return 50 * 1024 * 1024;
    // Anthropic documents the whole request at 32 MB. Base64 expansion makes
    // 20 MiB a deliberately conservative raw-PDF ceiling.
    if (provider === "anthropic") return 20 * 1024 * 1024;
    return 0;
}

export type StreamTextOptions = {
    getApiKey: (provider: ApiKeyProvider, configuredEnvName?: string) => string;
    system: string;
    /**
     * v0.8.20.9: the system prompt for one model of a route, when it is not `system` (undefined: `system`). A fallback with
     * a smaller context gets the reply's input made for it (chat.ts replySystemFor: its RAG documents judged again).
     */
    systemFor?: (model: { id: string; contextWindowTokens?: number }) => Promise<string | undefined>;
    /**
     * v0.8.22.99 (T31): how many of the first `images` one model of a route does not get (undefined: none): the input made for a
     * model with a smaller context leaves out the pictures of the newest USER message when its Live Conversation left it out.
     */
    imagesLeftOutFor?: (model: { id: string; contextWindowTokens?: number }) => Promise<number | undefined>;
    messages: ModelMessage[];
    /** Direct document inputs used by bounded research only. Ordinary chat leaves this empty. */
    documents?: readonly ModelDocumentInput[];
    /** v0.8.15.170: images the model sees with the last user message (only a model with `vision` gets them; model-router.ts). */
    images?: readonly ModelImageInput[];
    signal?: AbortSignal;
    logLabel?: string;
    onText: (text: string) => void;
    /** When false, local data processing such as memory consolidation does not pass the Web Search tool to the provider. */
    allowWebSearch?: boolean;
    /**
     * T210: how many times this answer may search the Web (the Character's card, cognition.ts resolveWebSearchLimit; absent: 4).
     * Taken by the models whose searches Yaori can bound (cognition.ts webSearchLimitOffer): Claude's max_uses, and the searches
     * LocalModel makes itself.
     */
    webSearchLimit?: number;
    /** Called whenever network/SSE data arrives; refreshes the per-model idle timeout. */
    onActivity?: () => void;
    /** Final normalized token usage for this provider/model invocation when the provider reports it. */
    onUsage?: (usage: StreamTokenUsage) => void;
    /**
     * 0.9.24.2 (T230): the id of the model that answered (a route's: the one of its models that answered, model-router.ts), told
     * inside the call, before its text is returned: a caller records it with the text, not later from a model's shared state.
     */
    onModel?: (modelId: string) => void;
    /** Prompt/output language routing metadata. Providers never serialize this field automatically. */
    languageContext?: LlmLanguageContext;
    /** In-memory observability metadata. It never changes generation behavior. */
    telemetry?: LlmCallTelemetryContext;
    /**
     * T290: the parts of this call's prompt by where they come from (prompt-sources.ts), asked once when the call tells AI Model
     * Activity of its input (call-progress.ts); their texts never leave the process. Absent: the whole prompt is Other.
     * A69-02: for one model of a route, as `systemFor`: the parts of the input made for that model (the view it was made in), so that
     * what is told is what that model is sent (a fallback's own documents and layers, the attachments as fitted to it).
     */
    promptSourcesFor?: (model: { id: string; contextWindowTokens?: number }) => Promise<() => readonly PromptSource[]>;
    /**
     * T290: a Web search's results came in while the call runs, for AI Model Activity only (call-progress.ts): the text of the results
     * as given to the model when Yaori made the search (a local model's), else nothing (a provider's own search: only that it searched).
     * A69-04: told only when results came: not for a search that failed, found none or had no room in the context (nor a provider's
     * search result that is an error). It never changes generation behavior.
     */
    onWebSearch?: (results?: string) => void;
    /**
     * T341: given by a caller that takes an answer made without Web search when the AI service refuses the search alone (speech).
     * A service that refuses the call with its search tool for the key's quota (HTTP 429) and answers the same call without the tool
     * (Gemini: a key of the free tier) is then asked once more without it, the model is told the fact (WEB_SEARCH_REFUSED_FACT), and
     * this is called with the model's id at the service, the status and what the service said (service-said.ts refusalSaid: without
     * the key), when the answer made so is complete, before its text is returned (an answer cut and made again is not told). Absent (a call that is itself a search): the refusal is thrown.
     */
    onWebSearchRefused?: (refused: { modelId: string; status: number; said: string }) => void;
    /**
     * v0.8.15.46: the chat this speech belongs to. A provider whose official guidance is to carry the previous response's
     * output into the next request (Sakana Namazu: its `output` with `namazu_encrypted_content`) keeps that output per
     * key, in memory only, and replays it on the next call with the same key and model. Absent: nothing is replayed.
     */
    conversationKey?: string;
    /**
     * v0.8.19.122 (the reasoning a model's API gives back is shown with the inner talk, for such models only): the
     * readable reasoning of a finished answer, when the provider's API returns it as text (Anthropic's thinking blocks; a local
     * LLM's <think> block or reasoning_content). Not called for a provider that returns none or only an encrypted one.
     * v0.8.19.123 (with the inner talk shown, the reasoning is asked for too; not shown, not asked): given, OpenAI is
     * asked for its reasoning summary (reasoning.summary "auto") and Gemini for its thought summaries (includeThoughts). Not
     * given, the requests are as before.
     */
    onReasoning?: (text: string) => void;
    onRetry?: (info: {
        modelId: string;
        attempt: number;
        maxAttempts: number;
        nextModelId?: string;
    }) => void;
};

function reportTokenUsage(options: StreamTextOptions, inputTokens: number | undefined, outputTokens: number | undefined, reusedInputTokens?: number, cacheWriteTokens?: number): void {
    if (!options.onUsage) return;
    try {
        options.onUsage({
            inputTokens: tokenCountOrNull(inputTokens),
            outputTokens: tokenCountOrNull(outputTokens),
            ...(reusedInputTokens === undefined ? {} : { reusedInputTokens: tokenCountOrNull(reusedInputTokens) }),
            ...(cacheWriteTokens === undefined ? {} : { cacheWriteTokens: tokenCountOrNull(cacheWriteTokens) }),
        });
    } catch {
        // Observability callbacks must never change provider success/failure behavior.
    }
}

/**
 * v0.8.19.222: a stream is cancelled before it is let go. A local server's answer given up in the middle (an error event, an
 * exception while reading) otherwise kept its liveness watch asking the server every 15 seconds after the call had ended.
 */
async function releaseStream(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<void> {
    try { await reader.cancel(); } catch { /* ended already; the call's own error is kept */ }
    reader.releaseLock();
}

/** v0.8.19.122: hands the readable reasoning of a finished answer on (nothing when there is none). */
function reportReasoning(options: StreamTextOptions, text: string): void {
    if (!options.onReasoning || !text.trim()) return;
    try { options.onReasoning(text.trim()); } catch { /* showing it must never change the answer */ }
}
/** v0.8.19.122: the text of Anthropic's thinking blocks (summarized thinking as the API returns it; redacted ones have none). */
export function anthropicThinking(earlier: readonly AnthropicBlock[], round: ReadonlyArray<{ value: AnthropicBlock }> = []): string {
    return [...earlier, ...round.map((item) => item.value)].filter((block) => block.type === 'thinking' && typeof block.thinking === 'string').map((block) => block.thinking!.trim()).filter(Boolean).join('\n\n');
}
/**
 * v0.8.19.123: OpenAI's request controls with its reasoning summary asked for (`ask`: the inner talk is shown and OpenAI has not
 * refused it for this model). Not for a call without reasoning (effort none).
 */
export function withOpenAIReasoningSummary<T extends { reasoning?: { effort: string } }>(controls: T, ask: boolean): T | (T & { reasoning: { effort?: string; summary: "auto" } }) {
    if (!ask || controls.reasoning?.effort === "none") return controls;
    return { ...controls, reasoning: { ...(controls.reasoning ?? {}), summary: "auto" } };
}
/** v0.8.19.123: OpenAI refused the summary (an organization not verified for it, a model without it): asked again without. */
export function openAIRefusedSummary(status: number, body: string): boolean {
    return status === 400 && /summary|verif/iu.test(body);
}
/** v0.8.19.123: the text of OpenAI's reasoning summary in a stream's events (response.reasoning_summary_text.done). */
function openAIReasoningSummaryOf(rawEvent: string): string {
    const texts: string[] = [];
    for (const payload of parseSsePayloads(rawEvent)) {
        const event = payload as { type?: unknown; text?: unknown };
        if (event?.type === "response.reasoning_summary_text.done" && typeof event.text === "string" && event.text.trim()) texts.push(event.text.trim());
    }
    return texts.join("\n\n");
}
/** v0.8.19.123: Gemini's thinking settings, with its thought summaries asked for while the inner talk is shown. */
export function geminiThinkingConfig(level: string | undefined, ask: boolean): { thinkingConfig?: { thinkingLevel?: string; includeThoughts?: true } } {
    const config = { ...(level === undefined ? {} : { thinkingLevel: level }), ...(ask ? { includeThoughts: true as const } : {}) };
    return Object.keys(config).length ? { thinkingConfig: config } : {};
}
/** v0.8.19.123: the text of Gemini's thought summaries in a stream's events (parts marked thought; never the answer). */
function geminiThoughtsOf(rawEvent: string): string {
    const texts: string[] = [];
    for (const payload of parseSsePayloads(rawEvent)) {
        const parts = (payload as GeminiStreamEvent)?.candidates?.[0]?.content?.parts ?? [];
        for (const part of parts) if (part.thought && typeof part.text === "string") texts.push(part.text);
    }
    return texts.join("");
}

/** v0.8.19.122: a local LLM's thinking: its <think> blocks left in the text. */
export function localThinkingText(text: string): string {
    return [...text.matchAll(/<think>([\s\S]*?)<\/think>/gu)].map((match) => match[1]!.trim()).filter(Boolean).join('\n\n');
}
/** v0.8.19.122: the reasoning a local server streams apart from the text (reasoning_content, or reasoning). */
function localReasoningDelta(choice: { delta?: { reasoning_content?: unknown; reasoning?: unknown } } | undefined): string {
    const value = choice?.delta?.reasoning_content ?? choice?.delta?.reasoning;
    return typeof value === "string" ? value : "";
}
/**
 * T312: Mistral's reasoning models stream delta.content as a list of chunks while they think (docs.mistral.ai, Reasoning): a
 * "thinking" chunk, and, where the thinking ends, the closing "thinking" chunk with the answer's first "text" chunk in the same
 * list; then plain strings. The answer is a string as it is, or the text of a list's "text" chunks. The "thinking" chunks are left
 * out: they are not sent back (Mistral is not told reasoning_content) and not kept (R07).
 */
type ChatContentChunk = { type?: unknown; text?: unknown };
function contentText(content: unknown): string {
    if (typeof content === "string") return content;
    if (!Array.isArray(content)) return "";
    return content.map((chunk: ChatContentChunk | null) => (chunk?.type === "text" && typeof chunk.text === "string" ? chunk.text : "")).join("");
}

export abstract class LLMModel {
    readonly provider: ApiKeyProvider;
    readonly id: string;
    readonly maxTokens: number;

    constructor(provider: ApiKeyProvider, id: string, maxTokens: number) {
        this.provider = provider;
        this.id = id;
        this.maxTokens = maxTokens;
    }

    abstract streamText(options: StreamTextOptions): Promise<string>;
}


export class ProviderPolicyError extends Error {
    readonly provider: ApiKeyProvider;
    readonly modelId: string;

    constructor(provider: ApiKeyProvider, modelId: string, message: string) {
        super(message);
        this.name = "ProviderPolicyError";
        this.provider = provider;
        this.modelId = modelId;
    }
}

export class IncompleteStreamError extends Error {
    readonly provider: ApiKeyProvider;
    readonly modelId: string;
    readonly receivedCharacters: number;

    constructor(provider: ApiKeyProvider, modelId: string, receivedCharacters: number) {
        super(`The ${provider}/${modelId} response stream was disconnected before it finished normally.`);
        this.name = "IncompleteStreamError";
        this.provider = provider;
        this.modelId = modelId;
        this.receivedCharacters = receivedCharacters;
    }
}

export class IncompleteResponseError extends Error {
    readonly provider: ApiKeyProvider;
    readonly modelId: string;
    readonly receivedCharacters: number;
    readonly reason: string;

    constructor(provider: ApiKeyProvider, modelId: string, receivedCharacters: number, reason: string) {
        super(`The ${provider}/${modelId} response reported completion, but the text may end mid-sentence (${reason}).`);
        this.name = "IncompleteResponseError";
        this.provider = provider;
        this.modelId = modelId;
        this.receivedCharacters = receivedCharacters;
        this.reason = reason;
    }
}

export type ApiCallDiagnostic = {
    provider: ApiKeyProvider;
    modelId: string;
    endpoint: string;
    method: string;
    requestHeaders: Record<string, string>;
    requestBody: string;
    responseStatus?: number;
    responseStatusText?: string;
    responseHeaders?: Record<string, string>;
    rawResponse: string;
    failureKind: "response.failed" | "response.incomplete" | "incomplete_stream" | "http_error" | "exception";
};

type ErrorWithApiCallDiagnostic = Error & { apiCallDiagnostic?: ApiCallDiagnostic };

function attachApiCallDiagnostic(error: unknown, diagnostic: ApiCallDiagnostic): Error {
    const target = error instanceof Error ? error as ErrorWithApiCallDiagnostic : new Error(String(error)) as ErrorWithApiCallDiagnostic;
    target.apiCallDiagnostic = diagnostic;
    return target;
}

export function getApiCallDiagnostic(error: unknown): ApiCallDiagnostic | undefined {
    return error instanceof Error ? (error as ErrorWithApiCallDiagnostic).apiCallDiagnostic : undefined;
}

function classifyApiFailure(error: unknown, rawResponse: string, responseStatus?: number): ApiCallDiagnostic["failureKind"] {
    if (error instanceof IncompleteResponseError) return "response.incomplete";
    if (error instanceof IncompleteStreamError) return "incomplete_stream";
    if (rawResponse.includes('"response.failed"') || rawResponse.includes('"type":"response.failed"')) return "response.failed";
    if (responseStatus !== undefined && (responseStatus < 200 || responseStatus >= 300)) return "http_error";
    return "exception";
}

function looksLikeTruncatedProse(text: string): boolean {
    const trimmed = text.trim();
    if (trimmed.length < 80) return false;

    // Strip only trailing Markdown closing marks and look at the real end of the text.
    const tail = trimmed.replace(/(?:\*\*|__|`{1,3})+$/u, "").trimEnd();
    if (!tail) return false;

    // In Character chat, a long text that ends without punctuation, a closing bracket or a symbol
    // most likely "finished naturally but is incomplete as prose".
    return !/[。．.!！?？…‥」』）】〉》〕〗〙〛”’"'\)\]\}＞>♪♡♥☆★〜～]$/u.test(tail);
}


export const SSE_DONE = Symbol("sse-done");
type ParsedSsePayload = unknown | typeof SSE_DONE;

export function parseJsonSequence(text: string): unknown[] {
    const values: unknown[] = [];
    let index = 0;

    while (index < text.length) {
        while (index < text.length && /\s/u.test(text[index]!)) index++;
        if (index >= text.length) break;

        const start = index;
        const first = text[index];
        if (first !== "{" && first !== "[") {
            throw new SyntaxError(`Unexpected SSE JSON payload prefix at position ${index}`);
        }
        index = jsonValueEnd(text, start);
        values.push(JSON.parse(text.slice(start, index)) as unknown);
    }

    return values;
}

/**
 * Role: where the JSON object or array that starts at `start` ends (the index after its closing bracket), strings and their
 * escapes skipped; an unbalanced or unfinished value is an error. v0.8.23.49 (T54): from parseJsonSequence (22).
 */
function jsonValueEnd(text: string, start: number): number {
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let index = start; index < text.length; index++) {
        const ch = text[index]!;
        if (inString) {
            if (escaped) escaped = false;
            else if (ch === "\\") escaped = true;
            else if (ch === '"') inString = false;
            continue;
        }
        if (ch === '"') {
            inString = true;
            continue;
        }
        if (ch === "{" || ch === "[") depth++;
        else if (ch === "}" || ch === "]") {
            depth--;
            if (depth === 0) return index + 1;
            if (depth < 0) throw new SyntaxError("Unexpected closing bracket in SSE JSON payload");
        }
    }
    throw new SyntaxError("Incomplete SSE JSON payload");
}

/** The data lines of one SSE event read each as its own record ([DONE] or JSON); undefined when one is neither, or none is there. */
function separateSsePayloads(dataLines: readonly string[]): ParsedSsePayload[] | undefined {
    const separate: ParsedSsePayload[] = [];
    for (const line of dataLines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (trimmed === "[DONE]") {
            separate.push(SSE_DONE);
            continue;
        }
        try {
            separate.push(JSON.parse(trimmed) as unknown);
        } catch {
            return undefined;
        }
    }
    return separate.length > 0 ? separate : undefined;
}

export function parseSsePayloads(rawEvent: string): ParsedSsePayload[] {
    const dataLines = rawEvent
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart());

    if (dataLines.length === 0) return [];

    const data = dataLines.join("\n").trim();
    if (!data) return [];
    if (data === "[DONE]") return [SSE_DONE];

    try {
        return [JSON.parse(data) as unknown];
    } catch (joinedError) {
        // A provider/proxy may coalesce multiple complete data records into one SSE event.
        // Keep valid multi-line JSON behavior first, then recover separate/concatenated JSON.
        const separate = dataLines.length > 1 ? separateSsePayloads(dataLines) : undefined;
        if (separate) return separate;

        try {
            const sequence = parseJsonSequence(data);
            if (sequence.length > 1) return sequence;
        } catch {
            // Re-throw the original JSON.parse error below for useful diagnostics.
        }
        throw joinedError;
    }
}

async function readStreamChunk(
    reader: ReadableStreamDefaultReader<Uint8Array>,
    provider: ApiKeyProvider,
    modelId: string,
    receivedCharacters: () => number,
    onActivity?: () => void,
): Promise<ReadableStreamReadResult<Uint8Array>> {
    try {
        const result = await reader.read();
        onActivity?.();
        return result;
    } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw error;
        throw new IncompleteStreamError(provider, modelId, receivedCharacters());
    }
}

/** v0.8.22.79: an image as a data URL, as the Responses API and the chat completions carry it. */
function imageDataUrl(image: ModelImageInput): string {
    return `data:${image.mimeType};base64,${image.dataBase64}`;
}

/** v0.8.22.79: the images as parts of a Responses API message (OpenAI, xAI, Sakana, Meta): made here only. */
function responsesImageParts(images: readonly ModelImageInput[] = []): Array<{ type: "input_image"; image_url: string }> {
    return images.map((image) => ({ type: "input_image", image_url: imageDataUrl(image) }));
}

/** v0.8.22.79: the images as parts of a chat completions message (local, a router, Meta): made here only. */
function chatImageParts(images: readonly ModelImageInput[] = []): Array<{ type: "image_url"; image_url: { url: string } }> {
    return images.map((image) => ({ type: "image_url", image_url: { url: imageDataUrl(image) } }));
}

/** v0.8.22.79: the messages of a Responses API input (xAI, Sakana): the pictures go before the text of the last user message (v0.8.15.170). */
function responsesMessages(options: StreamTextOptions): Array<{ role: ModelMessage["role"]; content: string | unknown[] }> {
    const imagesAt = options.images?.length ? lastUserIndex(options.messages) : -1;
    return options.messages.map((message, index) => ({
        role: message.role,
        content: index === imagesAt ? [...responsesImageParts(options.images), { type: "input_text", text: message.content }] : message.content,
    }));
}

/** v0.8.22.79: the messages of a chat completions request (local, a router, Meta): the pictures go after the text of the last user message (v0.8.15.170). */
function chatMessages(options: StreamTextOptions): Array<{ role: ModelMessage["role"]; content: string | unknown[] }> {
    const imagesAt = options.images?.length ? lastUserIndex(options.messages) : -1;
    return options.messages.map((message, index) => ({
        role: message.role,
        content: index === imagesAt ? [{ type: "text", text: message.content }, ...chatImageParts(options.images)] : message.content,
    }));
}

/**
 * v0.8.22.79: the events of a server-sent stream, split at a blank line (CRLF read as LF, also across two chunks), each given to
 * onEvent, then what is left at the end; each decoded piece to onRaw (kept for the call's diagnostic). The one reader of the
 * calls of Sakana, OpenAI, xAI and Meta.
 */
async function readSseEvents(reader: ReadableStreamDefaultReader<Uint8Array>,
    call: { provider: ApiKeyProvider; modelId: string; received: () => number; onActivity?: () => void },
    onEvent: (event: string) => void, onRaw: (text: string) => void): Promise<void> {
    const decoder = new TextDecoder();
    let buffer = "";
    const take = (text: string): void => {
        onRaw(text);
        buffer = (buffer + text).replaceAll("\r\n", "\n");
    };
    while (true) {
        const { value, done } = await readStreamChunk(reader, call.provider, call.modelId, call.received, call.onActivity);
        if (done) break;
        take(decoder.decode(value, { stream: true }));
        for (let separator = buffer.indexOf("\n\n"); separator >= 0; separator = buffer.indexOf("\n\n")) {
            onEvent(buffer.slice(0, separator));
            buffer = buffer.slice(separator + 2);
        }
    }
    take(decoder.decode());
    if (buffer.trim()) onEvent(buffer);
}

/** v0.8.22.79: the two log lines of a Web search in a streamed answer, each said once (Sakana, OpenAI, xAI). */
function webSearchLog(options: StreamTextOptions, who: string, maker: string): { requested: () => void; completed: () => void } {
    const said = new Set<string>();
    const say = (what: string) => (): void => {
        if (said.has(what)) return;
        said.add(what);
        console.log(`[WebSearch] ${options.logLabel ?? who}: search ${what} (${maker})`);
        if (what === "completed") options.onWebSearch?.(); // T290
    };
    return { requested: say("requested"), completed: say("completed") };
}

/** v0.8.22.79 (from OpenAIModel's request): one input message: the documents with the first user message (input_file), the pictures with the last (input_image; v0.8.15.170), then its text. */
function openAIInputMessage(message: ModelMessage, index: number, options: StreamTextOptions): { role: ModelMessage["role"]; content: string | unknown[] } {
    const documentsHere = Boolean(options.documents?.length) && message.role === "user" && index === options.messages.findIndex((item) => item.role === "user");
    const imagesHere = Boolean(options.images?.length) && index === lastUserIndex(options.messages);
    if (!documentsHere && !imagesHere) return { role: message.role, content: message.content };
    return {
        role: message.role,
        content: [
            ...(documentsHere ? (options.documents ?? []).map((document) => ({ type: "input_file", filename: document.filename, file_data: document.dataBase64 })) : []),
            ...(imagesHere ? responsesImageParts(options.images) : []),
            { type: "input_text", text: message.content },
        ],
    };
}

type AnthropicUsage = {
    input_tokens?: number;
    output_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
    server_tool_use?: { web_search_requests?: number };
};

type AnthropicBlock = {
    type: string;
    name?: string;
    text?: string;
    thinking?: string;
    signature?: string;
    input?: unknown;
    citations?: unknown[];
    [key: string]: unknown;
};

type AnthropicStreamEvent = {
    type?: string;
    index?: number;
    message?: { usage?: AnthropicUsage; content?: AnthropicBlock[] };
    usage?: AnthropicUsage;
    content_block?: AnthropicBlock;
    delta?: {
        type?: string;
        text?: string;
        thinking?: string;
        signature?: string;
        partial_json?: string;
        citation?: unknown;
        stop_reason?: string | null;
        stop_details?: unknown;
    };
    error?: { type?: string; message?: string };
};

type AnthropicRound = {
    started: boolean;
    completed: boolean;
    stopReason?: string;
    finalOutputUsage: boolean;
    usage: AnthropicUsage;
    blocks: Array<{ value: AnthropicBlock; json: string; stopped: boolean }>;
    replayable: boolean;
};

/** Limits apply to one generation, including its server-tool continuations. */
export const ANTHROPIC_MAX_CONTINUATIONS = 2;
export const ANTHROPIC_CONTINUATION_TIMEOUT_MS = 900_000;
const ANTHROPIC_REPLAY_BYTE_LIMIT = 8 * 1024 * 1024;

/** What one event of the stream is read with: the round's state, the error of a malformed stream, and what is told of the text and the Web search. */
type AnthropicEventContext = {
    state: AnthropicRound;
    invalid: (detail: string) => never;
    onText: (text: string) => void;
    onWebSearchRequested: () => void;
    onWebSearchCompleted: () => void;
};
type AnthropicBlockEntry = AnthropicRound['blocks'][number];
type AnthropicDelta = NonNullable<AnthropicStreamEvent['delta']>;

/** message_start: once, and with no content yet. */
function anthropicMessageStart(event: AnthropicStreamEvent, { state, invalid }: AnthropicEventContext): void {
    if (state.started) invalid('duplicate_message_start');
    state.started = true;
    if (event.message?.content?.length) invalid('nonempty_initial_content');
}
/** content_block_start: the next block in order; its first text is passed on, a Web search's request and result are told. */
function anthropicBlockStart(event: AnthropicStreamEvent, { state, invalid, onText, onWebSearchRequested, onWebSearchCompleted }: AnthropicEventContext): void {
    if (!state.started || event.index !== state.blocks.length || !event.content_block?.type) invalid('block_start');
    const value = structuredClone(event.content_block!);
    state.blocks.push({ value, json: '', stopped: false });
    if (value.type === 'text' && value.text) onText(value.text);
    if (value.type === 'server_tool_use' && value.name === 'web_search') onWebSearchRequested();
    if (value.type === 'web_search_tool_result' && Array.isArray(value.content) && value.content.length) onWebSearchCompleted(); // A69-04: not its error (content web_search_tool_result_error), nor a search that found nothing
}
/** The deltas of a block, each added to what the block holds; one of another kind than its block is a malformed stream. */
const ANTHROPIC_DELTAS = new Map<string, (entry: AnthropicBlockEntry, delta: AnthropicDelta, context: AnthropicEventContext) => void>([
    ['text_delta', (entry, delta, { invalid, onText }) => {
        if (entry.value.type !== 'text' || typeof delta.text !== 'string') invalid('text_delta');
        entry.value.text = (entry.value.text ?? '') + delta.text!;
        if (delta.text) onText(delta.text);
    }],
    ['thinking_delta', (entry, delta, { invalid }) => {
        if (entry.value.type !== 'thinking' || typeof delta.thinking !== 'string') invalid('thinking_delta');
        entry.value.thinking = (entry.value.thinking ?? '') + delta.thinking!;
    }],
    ['signature_delta', (entry, delta, { invalid }) => {
        if (entry.value.type !== 'thinking' || typeof delta.signature !== 'string') invalid('signature_delta');
        entry.value.signature = (entry.value.signature ?? '') + delta.signature!;
    }],
    ['input_json_delta', (entry, delta, { invalid }) => {
        if (!['tool_use', 'server_tool_use'].includes(entry.value.type) || typeof delta.partial_json !== 'string') invalid('input_json_delta');
        entry.json += delta.partial_json!;
    }],
    ['citations_delta', (entry, delta, { invalid }) => {
        if (entry.value.type !== 'text' || delta.citation === undefined) invalid('citations_delta');
        entry.value.citations = [...(entry.value.citations ?? []), structuredClone(delta.citation)];
    }],
]);
/** content_block_delta and content_block_stop: of an open block; the stop reads the tool input gathered from its deltas. */
function anthropicBlockEvent(event: AnthropicStreamEvent, context: AnthropicEventContext): void {
    const { state, invalid } = context;
    const item = Number.isInteger(event.index) ? state.blocks[event.index!] : undefined;
    if (!item || item.stopped) invalid('missing_or_closed_block');
    const entry = item!;
    if (event.type === 'content_block_stop') {
        if (entry.json) entry.value.input = JSON.parse(entry.json) as unknown;
        entry.stopped = true;
        return;
    }
    const add = ANTHROPIC_DELTAS.get(event.delta?.type ?? '');
    if (add) add(entry, event.delta!, context);
    else state.replayable = false; // Future deltas may be ignored for display, but must never be replayed as if preserved.
}
/** message_delta: the stop reason (one for the message) and whether the final output usage came. */
function anthropicMessageDelta(event: AnthropicStreamEvent, { state, invalid }: AnthropicEventContext): void {
    if (typeof event.delta?.stop_reason === 'string') {
        if (state.stopReason && state.stopReason !== event.delta.stop_reason) invalid('conflicting_stop_reason');
        state.stopReason = event.delta.stop_reason;
    }
    if (event.usage?.output_tokens !== undefined) state.finalOutputUsage = true;
}
/** message_stop: every block was closed. */
function anthropicMessageStop(_event: AnthropicStreamEvent, { state, invalid }: AnthropicEventContext): void {
    if (!state.started || state.blocks.some((entry) => !entry.stopped)) invalid('unfinished_message');
    state.completed = true;
}
/** What each kind of event does to the round (an event of another kind changes nothing). */
const ANTHROPIC_EVENTS = new Map<string, (event: AnthropicStreamEvent, context: AnthropicEventContext) => void>([
    ['message_start', anthropicMessageStart], ['content_block_start', anthropicBlockStart], ['content_block_delta', anthropicBlockEvent],
    ['content_block_stop', anthropicBlockEvent], ['message_delta', anthropicMessageDelta], ['message_stop', anthropicMessageStop],
]);

/** v0.8.19.204: one SSE frame of the Messages API read into the round; each kind of event and of delta is a function of its own. */
function parseAnthropicSseEvent(
    rawEvent: string,
    state: AnthropicRound,
    modelId: string,
    receivedCharacters: () => number,
    onText: (text: string) => void,
    onWebSearchRequested: () => void,
    onWebSearchCompleted: () => void,
): void {
    const invalid = (detail: string): never => {
        throw new IncompleteResponseError('anthropic', modelId, receivedCharacters(), `malformed_stream:${detail}`);
    };
    const context: AnthropicEventContext = { state, invalid, onText, onWebSearchRequested, onWebSearchCompleted };
    for (const payload of parseSsePayloads(rawEvent)) {
        // [DONE] is not the Messages API's message_stop + stop_reason contract.
        if (payload === SSE_DONE) continue;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) invalid('event');
        applyAnthropicEvent(payload as AnthropicStreamEvent, context);
    }
}

/** T54 (from parseAnthropicSseEvent, 18): one event of the Messages API: an error ends the call, a ping is nothing, the rest go into the round. */
function applyAnthropicEvent(event: AnthropicStreamEvent, context: AnthropicEventContext): void {
    const { state, invalid } = context;
    if (event.type === 'error') {
        throw new Error(`Anthropic API stream error (${event.error?.type ?? 'unknown'}): ${event.error?.message ?? 'unknown error'}`);
    }
    if (event.type === 'ping') return;
    if (state.completed) invalid('event_after_message_stop');
    const usage = event.message?.usage ?? event.usage;
    if (usage) state.usage = { ...state.usage, ...usage };
    ANTHROPIC_EVENTS.get(event.type ?? '')?.(event, context);
}

/** Hard limits must not restart an identical expensive server-tool loop. */
export function isRetryableIncompleteResponse(error: unknown): boolean {
    if (!(error instanceof IncompleteStreamError || error instanceof IncompleteResponseError)) return false;
    return !(error instanceof IncompleteResponseError && error.provider === 'anthropic' &&
        /^(?:max_tokens|model_context_window_exceeded|pause_turn|unsupported_stop_reason)/u.test(error.reason));
}

const ANTHROPIC_MESSAGES_ENDPOINT = 'https://api.anthropic.com/v1/messages';

/** A token count the API reported: a whole number, not negative. */
function isTokenCount(value: number | undefined): value is number {
    return Number.isInteger(value) && value! >= 0;
}

/** One message of the request: the documents go with the first user message, the images with the last (v0.8.15.170). */
function anthropicMessage(message: StreamTextOptions['messages'][number], index: number, firstUserIndex: number, imagesAt: number,
    options: StreamTextOptions): { role: string; content: unknown } {
    const withDocuments = Boolean(options.documents?.length) && message.role === "user" && index === firstUserIndex;
    if (!withDocuments && index !== imagesAt) return { role: message.role, content: message.content };
    return {
        role: message.role,
        content: [
            ...(index === firstUserIndex ? (options.documents ?? []).map((document) => ({
                type: "document",
                source: { type: "base64", media_type: document.mimeType, data: document.dataBase64 },
                title: document.filename,
            })) : []),
            ...(index === imagesAt ? (options.images ?? []).map((image) => ({ type: "image", source: { type: "base64", media_type: image.mimeType, data: image.dataBase64 } })) : []),
            { type: "text", text: message.content },
        ],
    };
}

/** The Messages API's messages of the conversation. */
function anthropicMessages(options: StreamTextOptions): { role: string; content: unknown }[] {
    const firstUserIndex = options.messages.findIndex((item) => item.role === "user");
    const imagesAt = options.images?.length ? lastUserIndex(options.messages) : -1;
    return options.messages.map((message, index) => anthropicMessage(message, index, firstUserIndex, imagesAt, options));
}

/** T342: the system prompts sent to Claude, by kind of request (prompt-prefix.ts). */
const anthropicBeginnings = new SharedBeginnings();

/**
 * T342: the system prompt as the Messages API's text blocks, cut where it stops being the same as the system prompt of the call
 * before it; Claude is asked to keep it up to there (5 minutes, renewed by each call that reads it), so that the next call reads
 * that beginning back. The blocks put together are the prompt. A prompt that begins like none before it is one block Claude is
 * not asked to keep. Until 0.9.97.1 the request asked Claude to keep it whole (a top-level cache_control): what was kept ended
 * with what each call changes, no later request began with it, and every call paid for keeping and none read.
 */
function anthropicSystem(asked: Record<string, unknown>, system: string): unknown[] {
    return anthropicBeginnings.parts(JSON.stringify(asked), system)
        .map((part) => ({ type: 'text', text: part.text, ...(part.kept ? { cache_control: { type: 'ephemeral' } } : {}) }));
}

/** What every request of a turn asks the same: the model, the system prompt, thinking, effort and web search. */
function anthropicBaseBody(id: string, reasoning: ModelReasoningConfig | undefined, options: StreamTextOptions): Record<string, unknown> {
    const asked = anthropicAsked(id, reasoning, options);
    return { model: id, ...(options.system ? { system: anthropicSystem({ model: id, ...asked }, options.system) } : {}), ...asked, stream: true };
}

/** What a request asks beside its prompt: thinking, effort and web search. */
function anthropicAsked(id: string, reasoning: ModelReasoningConfig | undefined, options: StreamTextOptions): Record<string, unknown> {
    return {
        ...(reasoning?.enabled === undefined ? {} : {
            thinking: {
                type: reasoning.enabled
                    ? 'adaptive'
                    : (id === 'claude-sonnet-5-5' ? 'between_tools' : 'disabled'),
            },
        }),
        ...(reasoning?.effort === undefined ? {} : { output_config: { effort: reasoning.effort } }),
        ...(options.allowWebSearch === false ? {} : {
            tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: webSearchLimitOf(options),
                allowed_callers: ['direct'], user_location: { type: 'approximate', timezone: getConfiguredTimeZone() } }], // T330: no country (none is set anywhere; it is not guessed from the language or the zone)
        }),
    };
}

/** The prompt cache and the web searches of one round, as the log shows them. */
function logAnthropicUsage(label: string, usage: AnthropicUsage): void {
    console.log(`[Claude cache] input=${usage.input_tokens ?? 0} created=${usage.cache_creation_input_tokens ?? 0} read=${usage.cache_read_input_tokens ?? 0}`);
    if ((usage.server_tool_use?.web_search_requests ?? 0) > 0) {
        console.log(`[WebSearch] ${label}: completed requests=${usage.server_tool_use!.web_search_requests} (Claude)`);
    }
}

/** A paused round is replayed only with its own blocks, none of them a client tool call. */
function anthropicPauseReplayable(state: AnthropicRound): boolean {
    return state.replayable && state.blocks.length > 0 && !state.blocks.some((item) => item.value.type === 'tool_use');
}

/**
 * One Claude turn (one streamText call): the text so far, the tokens used, and what a paused turn replays.
 * This state belongs ONLY to this invocation; never to history or a fallback model.
 */
class AnthropicTurn {
    readonly model: LLMModel;
    text = '';
    inputTokens?: number;
    outputTokens?: number;
    /** T342: of the input, what Claude read back from what it had kept, and what it kept. */
    reusedInputTokens?: number;
    cacheWriteTokens?: number;
    deadline?: number;
    readonly replay: AnthropicBlock[] = [];

    constructor(model: LLMModel) {
        this.model = model;
    }

    incomplete(reason: string): IncompleteResponseError {
        return new IncompleteResponseError(this.model.provider, this.model.id, this.text.length, reason);
    }

    remainingTokens(): number {
        return this.model.maxTokens - (this.outputTokens ?? 0);
    }

    /** The next request's messages: the conversation, then a paused turn's blocks as one assistant message. */
    messages(conversation: unknown[]): unknown[] {
        return this.replay.length ? [...conversation, { role: 'assistant', content: this.replay }] : conversation;
    }

    /** A continued round runs within the paused turn's deadline. */
    deadlineSignal(): AbortSignal | undefined {
        if (this.deadline === undefined) return undefined;
        const ms = this.deadline - Date.now();
        if (ms <= 0) throw this.incomplete('pause_turn_time_limit');
        return AbortSignal.timeout(ms);
    }

    /**
     * T342: a round's input is the sum of the three counts of its usage (input_tokens: only what Claude neither read back nor
     * kept; cache_read_input_tokens; cache_creation_input_tokens). Until 0.9.97.1 only input_tokens was counted: a few tokens a call.
     */
    countInput(usage: AnthropicUsage): void {
        if (!isTokenCount(usage.input_tokens)) return;
        const read = usage.cache_read_input_tokens, kept = usage.cache_creation_input_tokens;
        if (isTokenCount(read)) this.reusedInputTokens = (this.reusedInputTokens ?? 0) + read;
        if (isTokenCount(kept)) this.cacheWriteTokens = (this.cacheWriteTokens ?? 0) + kept;
        this.inputTokens = (this.inputTokens ?? 0) + usage.input_tokens + (isTokenCount(read) ? read : 0) + (isTokenCount(kept) ? kept : 0);
    }

    countOutput(tokens: number): void {
        this.outputTokens = (this.outputTokens ?? 0) + tokens;
    }

    /** The turn ended: its usage and reasoning are reported, and its text is the answer. */
    answer(options: StreamTextOptions, state: AnthropicRound): string {
        if (!this.text.trim()) throw this.incomplete('empty response');
        if (isTokenCount(state.usage.output_tokens)) this.countOutput(state.usage.output_tokens);
        reportTokenUsage(options, this.inputTokens, this.outputTokens, this.reusedInputTokens, this.cacheWriteTokens);
        reportReasoning(options, anthropicThinking(this.replay, state.blocks)); // v0.8.19.122
        return this.text;
    }

    /** The turn paused (a server tool is still running): the round's blocks are kept for the next request, within the limits. */
    pause(options: StreamTextOptions, state: AnthropicRound, round: number): void {
        if (options.allowWebSearch === false) throw this.incomplete('pause_turn_search_disabled');
        if (round >= ANTHROPIC_MAX_CONTINUATIONS) throw this.incomplete('pause_turn_continuation_limit');
        if (!anthropicPauseReplayable(state)) throw this.incomplete('pause_turn_unreplayable_content');
        const outputTokens = state.usage.output_tokens;
        if (!state.finalOutputUsage || !isTokenCount(outputTokens)) throw this.incomplete('pause_turn_missing_output_usage');
        this.countOutput(outputTokens);
        if (this.remainingTokens() <= 0) throw this.incomplete('max_tokens');
        this.replay.push(...state.blocks.map((item) => item.value));
        if (Buffer.byteLength(JSON.stringify(this.replay)) > ANTHROPIC_REPLAY_BYTE_LIMIT) throw this.incomplete('pause_turn_replay_byte_limit');
        // Preserve one assistant message, block order, signatures, system and tool definitions.
        this.deadline ??= Date.now() + ANTHROPIC_CONTINUATION_TIMEOUT_MS;
        console.log(`[WebSearch] ${options.logLabel ?? 'Claude'}: continuing paused turn (${round + 1}/${ANTHROPIC_MAX_CONTINUATIONS}), remainingOutputTokens=${this.remainingTokens()} (Claude)`);
    }
}

/** One request of a turn and what came back, kept for the diagnostic of a failure. */
class AnthropicExchange {
    readonly requestBody: string;
    rawResponse = '';
    status?: number;
    statusText?: string;
    headers?: Record<string, string>;
    /** The paused turn's deadline, for a continued round. */
    deadline?: AbortSignal;
    reader?: ReadableStreamDefaultReader<Uint8Array>;

    constructor(requestBody: string) {
        this.requestBody = requestBody;
    }

    /** Sends the request (cancelled by the caller or by the deadline) and keeps its stream when it was accepted. */
    async open(options: StreamTextOptions, model: LLMModel): Promise<void> {
        const signal = this.deadline && options.signal ? AbortSignal.any([options.signal, this.deadline]) : (this.deadline ?? options.signal);
        const response = await unlimitedFetch(ANTHROPIC_MESSAGES_ENDPOINT, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-api-key': options.getApiKey('anthropic'), 'anthropic-version': '2023-06-01' },
            body: this.requestBody, signal,
        });
        options.onActivity?.();
        this.status = response.status;
        this.statusText = response.statusText;
        this.headers = Object.fromEntries(response.headers.entries());
        if (!response.ok) {
            this.rawResponse = await response.text();
            if (response.status === 451) throw new ProviderPolicyError(model.provider, model.id, `Anthropic API 451: ${this.rawResponse}`);
            throw new Error(`Anthropic API ${response.status}: ${this.rawResponse}`);
        }
        if (!response.body) throw new Error('Anthropic API returned no response stream.');
        this.reader = response.body.getReader();
    }

    /** Reads the stream's events into the round until message_stop or the stream's end; the text goes to the turn. */
    async read(options: StreamTextOptions, model: LLMModel, state: AnthropicRound, turn: AnthropicTurn): Promise<void> {
        const reader = this.reader!;
        const decoder = new TextDecoder();
        let buffer = '';
        const accept = (rawEvent: string): void => parseAnthropicSseEvent(rawEvent, state, model.id,
            () => turn.text.length,
            (text) => { turn.text += text; options.onText(text); },
            () => console.log(`[WebSearch] ${options.logLabel ?? 'Claude'}: search requested (Claude)`),
            () => { console.log(`[WebSearch] ${options.logLabel ?? 'Claude'}: search results received (Claude)`); options.onWebSearch?.(); });
        while (true) {
            const { value, done } = await readStreamChunk(reader, model.provider, model.id, () => turn.text.length, options.onActivity);
            const decoded = done ? decoder.decode() : decoder.decode(value, { stream: true });
            this.rawResponse += decoded;
            buffer = (buffer + decoded).replaceAll('\r\n', '\n');
            let separator: number;
            while ((separator = buffer.indexOf('\n\n')) >= 0) {
                const event = buffer.slice(0, separator);
                buffer = buffer.slice(separator + 2);
                accept(event);
            }
            if (done) {
                if (buffer.trim()) accept(buffer);
                break;
            }
            if (state.completed) break;
        }
    }

    /** The stop_reason of a round read to its end; an error when the round did not finish. */
    stopReason(options: StreamTextOptions, model: LLMModel, state: AnthropicRound, turn: AnthropicTurn): string {
        options.signal?.throwIfAborted();
        if (this.deadline?.aborted) throw turn.incomplete('pause_turn_time_limit');
        if (!state.completed) throw new IncompleteStreamError(model.provider, model.id, turn.text.length);
        if (!state.stopReason) throw turn.incomplete('missing_stop_reason');
        return state.stopReason;
    }

    /** The failure, with this request and its response attached. */
    failed(failure: unknown, model: LLMModel): Error {
        return attachApiCallDiagnostic(failure, {
            provider: model.provider, modelId: model.id, endpoint: ANTHROPIC_MESSAGES_ENDPOINT, method: 'POST',
            requestHeaders: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01' },
            requestBody: this.requestBody, responseStatus: this.status, responseStatusText: this.statusText,
            responseHeaders: this.headers, rawResponse: this.rawResponse,
            failureKind: classifyApiFailure(failure, this.rawResponse, this.status),
        });
    }

    async close(): Promise<void> {
        if (this.reader) await releaseStream(this.reader);
    }
}

export class AnthropicModel extends LLMModel {
    readonly reasoning?: ModelReasoningConfig;
    /** T191: the capabilities the model's entry states (model-parameters.ts holds the reasoning to them). */
    readonly capabilities?: DeclaredCapabilities;

    constructor(id: string, maxTokens: number, reasoning?: ModelReasoningConfig, capabilities?: DeclaredCapabilities) {
        super('anthropic', id, maxTokens);
        validateModelGenerationParameters({ provider: 'anthropic', apiModel: id, reasoning, capabilities });
        this.reasoning = reasoning;
        this.capabilities = capabilities;
    }

    /** One turn: a request, and another while the turn is paused (a server tool still running), up to the limit. */
    override async streamText(options: StreamTextOptions): Promise<string> {
        validateModelGenerationParameters({ provider: 'anthropic', apiModel: this.id, reasoning: this.reasoning, capabilities: this.capabilities });
        const conversation = anthropicMessages(options);
        const baseBody = anthropicBaseBody(this.id, this.reasoning, options);
        const turn = new AnthropicTurn(this);
        for (let round = 0; round <= ANTHROPIC_MAX_CONTINUATIONS; round++) {
            const body = { ...baseBody, max_tokens: turn.remainingTokens(), messages: turn.messages(conversation) };
            const answer = await this.streamRound(options, new AnthropicExchange(JSON.stringify(body)), turn, round);
            if (answer !== undefined) return answer;
        }
        throw turn.incomplete('pause_turn_continuation_limit');
    }

    /** One request of the turn: the answer when the turn ends, undefined when it paused. */
    private async streamRound(options: StreamTextOptions, exchange: AnthropicExchange, turn: AnthropicTurn, round: number): Promise<string | undefined> {
        const state: AnthropicRound = { started: false, completed: false, finalOutputUsage: false, usage: {}, blocks: [], replayable: true };
        try {
            options.signal?.throwIfAborted();
            if (turn.remainingTokens() <= 0) throw turn.incomplete('max_tokens');
            exchange.deadline = turn.deadlineSignal();
            await exchange.open(options, this);
            await exchange.read(options, this, state, turn);
            return this.roundResult(options, exchange.stopReason(options, this, state, turn), state, turn, round);
        } catch (error) {
            const failure = options.signal?.aborted ? options.signal.reason
                : exchange.deadline?.aborted ? turn.incomplete('pause_turn_time_limit') : error;
            throw exchange.failed(failure, this);
        } finally {
            await exchange.close();
        }
    }

    /** What the round's stop_reason means for the turn: the answer, a pause (undefined), or an error. */
    private roundResult(options: StreamTextOptions, reason: string, state: AnthropicRound, turn: AnthropicTurn, round: number): string | undefined {
        turn.countInput(state.usage);
        logAnthropicUsage(options.logLabel ?? 'Claude', state.usage);
        if (reason === 'refusal') throw new ProviderPolicyError(this.provider, this.id, 'Anthropic stop_reason=refusal');
        if (reason === 'max_tokens' || reason === 'model_context_window_exceeded') throw turn.incomplete(reason);
        if (reason === 'end_turn' || reason === 'stop_sequence') return turn.answer(options, state);
        if (reason !== 'pause_turn') throw turn.incomplete(`unsupported_stop_reason:${reason}`);
        turn.pause(options, state, round);
        return undefined;
    }
}


type SakanaResponsesUsage = {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
    input_tokens_details?: {
        cached_tokens?: number;
        orchestration_input_tokens?: number;
        orchestration_input_cached_tokens?: number;
    };
    output_tokens_details?: {
        orchestration_output_tokens?: number;
    };
};

export function sakanaUsageForTelemetry(usage?: SakanaResponsesUsage): { inputTokens?: number; outputTokens?: number; cachedTokens: number } {
    const inputTokens = sakanaInputTokens(usage);
    const outputTokens = sakanaOutputTokens(usage);
    return {
        ...(inputTokens === undefined ? {} : { inputTokens }),
        ...(outputTokens === undefined ? {} : { outputTokens }),
        cachedTokens: sakanaCachedTokens(usage),
    };
}

// The tokens read: the model's own input plus the orchestration's input; undefined when the answer gave no input count.
function sakanaInputTokens(usage?: SakanaResponsesUsage): number | undefined {
    const input = usage?.input_tokens;
    if (input === undefined) return undefined;
    return input + (usage?.input_tokens_details?.orchestration_input_tokens ?? 0);
}

// The tokens written: the model's own output plus the orchestration's output; undefined when the answer gave no output count.
function sakanaOutputTokens(usage?: SakanaResponsesUsage): number | undefined {
    const output = usage?.output_tokens;
    if (output === undefined) return undefined;
    return output + (usage?.output_tokens_details?.orchestration_output_tokens ?? 0);
}

// The input tokens read from the cache, the model's and the orchestration's together.
function sakanaCachedTokens(usage?: SakanaResponsesUsage): number {
    return (usage?.input_tokens_details?.cached_tokens ?? 0)
        + (usage?.input_tokens_details?.orchestration_input_cached_tokens ?? 0);
}

type SakanaResponsesStreamEvent = {
    type?: string;
    delta?: string;
    item?: {
        type?: string;
    };
    response?: {
        status?: string;
        usage?: SakanaResponsesUsage;
        /** v0.8.15.46: the completed response's output items, replayed on the next request (Sakana Namazu). */
        output?: unknown[];
        error?: {
            message?: string;
        };
        incomplete_details?: {
            reason?: string;
        };
    };
    error?: {
        message?: string;
    };
};

/** Throws for a stream event that reports an error, a failed response, or an incomplete response. */
function throwOnSakanaFailure(event: SakanaResponsesStreamEvent, modelId: string): void {
    if (event.error?.message) throw new Error(event.error.message);
    if (event.type === "response.failed") {
        throw new Error(event.response?.error?.message ?? "Sakana Responses API failed.");
    }
    if (event.type === "response.incomplete") {
        throw new IncompleteResponseError(
            "sakana",
            modelId,
            0,
            event.response?.incomplete_details?.reason ?? "response.incomplete",
        );
    }
}

/** Says whether a Responses API stream event (Sakana, SpaceXAI) starts or finishes a web search call. */
function responsesWebSearchSignal(event: Pick<SakanaResponsesStreamEvent, "type" | "item">): "requested" | "completed" | undefined {
    const webSearchItem = event.item?.type === "web_search_call";
    if (
        event.type === "response.web_search_call.in_progress" ||
        event.type === "response.web_search_call.searching" ||
        (event.type === "response.output_item.added" && webSearchItem)
    ) return "requested";
    if (
        event.type === "response.web_search_call.completed" ||
        (event.type === "response.output_item.done" && webSearchItem)
    ) return "completed";
    return undefined;
}

/** The completed response's output items, when the event carries them. */
function sakanaCompletedOutput(event: SakanaResponsesStreamEvent): unknown[] | undefined {
    return Array.isArray(event.response?.output) ? event.response.output : undefined;
}

function parseSakanaResponsesSseEvent(
    rawEvent: string,
    modelId: string,
    onText: (text: string) => void,
    onComplete: (usage?: SakanaResponsesUsage, output?: unknown[]) => void,
    onWebSearchRequested: () => void,
    onWebSearchCompleted: () => void,
): void {
    for (const payload of parseSsePayloads(rawEvent)) {
        if (payload === SSE_DONE) {
            onComplete();
            continue;
        }
        const event = payload as SakanaResponsesStreamEvent;
        throwOnSakanaFailure(event, modelId);
        if (event.type === "response.output_text.delta" && event.delta) {
            onText(event.delta);
            continue;
        }
        const webSearch = responsesWebSearchSignal(event);
        if (webSearch === "requested") onWebSearchRequested();
        else if (webSearch === "completed") onWebSearchCompleted();
        else if (event.type === "response.completed") onComplete(event.response?.usage, sakanaCompletedOutput(event));
    }
}

/**
 * v0.8.15.46 (Sakana Namazu's continued conversations were breaking down): console.sakana.ai says
 * the API is stateless and the previous response's `output` is to be appended unchanged to the next request; an executed
 * web search carries `namazu_encrypted_content`, and dropping it loses the search result bodies. Akane Chat rebuilds the
 * prompt every turn, so the Character keeps the last completed output per chat (StreamTextOptions.conversationKey) in
 * memory and puts it in front of the next request's input. A failed request drops the entry (the next call starts clean).
 */
const SAKANA_RESPONSE_REPLAY = new Map<string, { apiModel: string; output: unknown[] }>();
const SAKANA_REPLAY_BYTE_LIMIT = 2 * 1024 * 1024;
const SAKANA_REPLAY_MAX_ENTRIES = 64;
const isSakanaNamazu = (apiModel: string): boolean => /^sakana-namazu(?:-v[0-9.]+)?$/u.test(apiModel);
function sakanaReplayedOutput(conversationKey: string | undefined, apiModel: string): unknown[] {
    if (!conversationKey || !isSakanaNamazu(apiModel)) return [];
    const entry = SAKANA_RESPONSE_REPLAY.get(conversationKey);
    return entry && entry.apiModel === apiModel ? entry.output : [];
}
function rememberSakanaOutput(conversationKey: string | undefined, apiModel: string, output: unknown[] | undefined): void {
    if (!conversationKey || !isSakanaNamazu(apiModel)) return;
    SAKANA_RESPONSE_REPLAY.delete(conversationKey);
    if (!output?.length) return;
    if (Buffer.byteLength(JSON.stringify(output)) > SAKANA_REPLAY_BYTE_LIMIT) {
        console.warn(`[Namazu] previous output for ${conversationKey} exceeds ${SAKANA_REPLAY_BYTE_LIMIT} bytes; not replayed.`);
        return;
    }
    while (SAKANA_RESPONSE_REPLAY.size >= SAKANA_REPLAY_MAX_ENTRIES) {
        const oldest = SAKANA_RESPONSE_REPLAY.keys().next().value;
        if (oldest === undefined) break;
        SAKANA_RESPONSE_REPLAY.delete(oldest);
    }
    SAKANA_RESPONSE_REPLAY.set(conversationKey, { apiModel, output });
}
export function forgetSakanaOutput(conversationKey: string | undefined): void {
    if (conversationKey) SAKANA_RESPONSE_REPLAY.delete(conversationKey);
}

export class SakanaFuguModel extends LLMModel {
    readonly reasoning?: ModelReasoningConfig;

    constructor(id: string, maxTokens: number, reasoning?: ModelReasoningConfig, capabilities?: DeclaredCapabilities) {
        super("sakana", id, maxTokens);
        validateModelGenerationParameters({ provider: "sakana", apiModel: id, reasoning, capabilities }); // T191
        this.reasoning = reasoning;
    }

    override async streamText(options: StreamTextOptions): Promise<string> {
        const endpoint = "https://api.sakana.ai/v1/responses";
        const requestBodyText = JSON.stringify(this.requestBody(options));
        let rawResponse = "";
        let responseStatus: number | undefined;
        let responseStatusText: string | undefined;
        let responseHeaders: Record<string, string> | undefined;

        try {
            const response = await unlimitedFetch(endpoint, {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    authorization: `Bearer ${options.getApiKey("sakana")}`,
                },
                body: requestBodyText,
                signal: options.signal,
            });
            options.onActivity?.();
            responseStatus = response.status;
            responseStatusText = response.statusText;
            responseHeaders = Object.fromEntries(response.headers.entries());

            if (!response.ok) {
                rawResponse = await response.text();
                throw new Error(`Sakana ${this.id} API ${response.status}: ${rawResponse}`);
            }

            if (!response.body) {
                throw new Error(`Could not obtain a stream from the Sakana ${this.id} API.`);
            }

            const answer = await this.readAnswer(response.body.getReader(), options, (text) => { rawResponse += text; });
            const normalizedUsage = sakanaUsageForTelemetry(answer.usage);
            console.log(
                `[Fugu] ${options.logLabel ?? "request"}: model=${this.id} completed chars=${answer.text.length}` +
                (answer.usage ? ` input=${normalizedUsage.inputTokens ?? 0} cached=${normalizedUsage.cachedTokens} output=${normalizedUsage.outputTokens ?? 0}` : ""),
            );
            reportTokenUsage(options, normalizedUsage.inputTokens, normalizedUsage.outputTokens, answer.usage ? normalizedUsage.cachedTokens : undefined); // T342: and what it read back
            rememberSakanaOutput(options.conversationKey, this.id, answer.output);
            return answer.text;
        } catch (error) {
            forgetSakanaOutput(options.conversationKey);
            throw attachApiCallDiagnostic(error, {
                provider: this.provider,
                modelId: this.id,
                endpoint,
                method: "POST",
                requestHeaders: { "content-type": "application/json" },
                requestBody: requestBodyText,
                responseStatus,
                responseStatusText,
                responseHeaders,
                rawResponse,
                failureKind: classifyApiFailure(error, rawResponse, responseStatus),
            });
        }
    }

    /**
     * v0.8.22.79 (from streamText): the request: the output of the previous response replayed (Namazu), then the messages, the
     * pictures with the last user message (the Responses API's input_image: before, Sakana's request carried no image).
     */
    private requestBody(options: StreamTextOptions): Record<string, unknown> {
        const replayed = sakanaReplayedOutput(options.conversationKey, this.id);
        if (replayed.length) console.log(`[Namazu] ${options.logLabel ?? "request"}: replaying ${replayed.length} output item(s) of the previous response`);
        return {
            model: this.id,
            instructions: options.system,
            input: [...replayed, ...responsesMessages(options)],
            ...(options.allowWebSearch === false ? {} : {
                tools: [{ type: "web_search" }],
                tool_choice: "auto",
            }),
            stream: true,
            max_output_tokens: this.maxTokens,
            ...(this.reasoning?.effort === undefined ? {} : { reasoning: { effort: this.reasoning.effort } }),
            // v0.8.15.45: Sakana Namazu switches thinking with chat_template_kwargs.thinking (on by default; model-parameters.ts
            // keeps reasoning.effort away from Namazu). max_output_tokens includes the thinking tokens.
            ...(this.reasoning?.enabled === undefined ? {} : { chat_template_kwargs: { thinking: this.reasoning.enabled } }),
        };
    }

    /** v0.8.22.79 (from streamText): the answer read from the stream: its text, usage and output (a stream that did not complete is an error). */
    private async readAnswer(reader: ReadableStreamDefaultReader<Uint8Array>, options: StreamTextOptions, onRaw: (text: string) => void):
        Promise<{ text: string; usage?: SakanaResponsesUsage; output?: unknown[] }> {
        let fullText = "";
        let completed = false;
        let usage: SakanaResponsesUsage | undefined;
        let completedOutput: unknown[] | undefined;
        const search = webSearchLog(options, "Fugu", "Fugu");

        const emitText = (text: string): void => {
            fullText += text;
            options.onText(text);
        };

        const markComplete = (value?: SakanaResponsesUsage, output?: unknown[]): void => {
            completed = true;
            if (value) usage = value;
            if (output) completedOutput = output;
        };

        await readSseEvents(reader, { provider: this.provider, modelId: this.id, received: () => fullText.length, onActivity: options.onActivity },
            (event) => parseSakanaResponsesSseEvent(event, this.id, emitText, markComplete, search.requested, search.completed), onRaw);
        if (!completed) {
            throw new IncompleteStreamError(this.provider, this.id, fullText.length);
        }
        return { text: fullText, usage, output: completedOutput };
    }
}


type OpenAIResponsesUsage = {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
    /** Of input_tokens: cached_tokens, what the service read back; T342: cache_write_tokens, what it kept at its price of keeping (a model that has such a price). */
    input_tokens_details?: {
        cached_tokens?: number;
        cache_write_tokens?: number;
    };
};

type OpenAIResponsesStreamEvent = {
    type?: string;
    delta?: string;
    item?: {
        type?: string;
    };
    response?: {
        status?: string;
        usage?: OpenAIResponsesUsage;
        error?: {
            message?: string;
        };
        incomplete_details?: {
            reason?: string;
        };
    };
    error?: {
        message?: string;
    };
};

/** Reads one SSE event of the OpenAI Responses API and hands each of its payloads to the event handler. */
function parseOpenAIResponsesSseEvent(
    rawEvent: string,
    modelId: string,
    onText: (text: string) => void,
    onComplete: (usage?: OpenAIResponsesUsage) => void,
    onWebSearchRequested: () => void,
    onWebSearchCompleted: () => void,
): void {
    for (const payload of parseSsePayloads(rawEvent)) {
        if (payload === SSE_DONE) continue;
        handleOpenAIResponsesEvent(
            payload as OpenAIResponsesStreamEvent,
            modelId,
            onText,
            onComplete,
            onWebSearchRequested,
            onWebSearchCompleted,
        );
    }
}

/** Acts on one Responses API stream event: an error, a text delta, a web search step, an end without completion, or the completion. */
function handleOpenAIResponsesEvent(
    event: OpenAIResponsesStreamEvent,
    modelId: string,
    onText: (text: string) => void,
    onComplete: (usage?: OpenAIResponsesUsage) => void,
    onWebSearchRequested: () => void,
    onWebSearchCompleted: () => void,
): void {
    if (event.error?.message) throw new Error(event.error.message);

    if (event.type === "response.output_text.delta" && event.delta) {
        onText(event.delta);
        return;
    }

    if (isOpenAIWebSearchRequestedEvent(event)) {
        onWebSearchRequested();
        return;
    }

    if (isOpenAIWebSearchCompletedEvent(event)) {
        onWebSearchCompleted();
        return;
    }

    throwIfOpenAIResponseEndedUncompleted(event, modelId);

    if (event.type === "response.completed") onComplete(event.response?.usage);
}

/** Whether the event says that a web search call started or is searching. */
function isOpenAIWebSearchRequestedEvent(event: OpenAIResponsesStreamEvent): boolean {
    return (
        event.type === "response.web_search_call.in_progress" ||
        event.type === "response.web_search_call.searching" ||
        (event.type === "response.output_item.added" && event.item?.type === "web_search_call")
    );
}

/** Whether the event says that a web search call finished. */
function isOpenAIWebSearchCompletedEvent(event: OpenAIResponsesStreamEvent): boolean {
    return (
        event.type === "response.web_search_call.completed" ||
        (event.type === "response.output_item.done" && event.item?.type === "web_search_call")
    );
}

/** Throws the error of a response that ended without completing (failed or incomplete). */
function throwIfOpenAIResponseEndedUncompleted(event: OpenAIResponsesStreamEvent, modelId: string): void {
    if (event.type === "response.failed") {
        throw new Error(event.response?.error?.message ?? `OpenAI ${modelId} response failed.`);
    }

    if (event.type === "response.incomplete") {
        throw new IncompleteResponseError(
            "openai",
            modelId,
            0,
            event.response?.incomplete_details?.reason ?? "response.incomplete",
        );
    }
}

/** v0.8.22.79 (from OpenAIModel and XAIModel): the log line of an answer of the Responses API, and its tokens counted. */
function reportResponsesAnswer(options: StreamTextOptions, maker: string, modelId: string, answer: { text: string; usage?: OpenAIResponsesUsage }): void {
    const usage = answer.usage, parts = usage?.input_tokens_details;
    console.log(
        `[${maker}] ${options.logLabel ?? "request"}: model=${modelId} completed chars=${answer.text.length}` +
        (usage ? ` input=${usage.input_tokens ?? 0} cached=${parts?.cached_tokens ?? 0} output=${usage.output_tokens ?? 0}` : ""),
    );
    reportTokenUsage(options, usage?.input_tokens, usage?.output_tokens, parts?.cached_tokens, parts?.cache_write_tokens); // T342: and, of the input, what it read back and what it kept
}

export class OpenAIModel extends LLMModel {
    readonly reasoning?: ModelReasoningConfig;
    readonly temperature?: number;
    readonly verbosity?: ModelVerbosity;
    /** T191: the capabilities the model's entry states (model-parameters.ts holds each request to them). */
    readonly capabilities?: DeclaredCapabilities;

    constructor(id: string, maxTokens: number, reasoning?: ModelReasoningConfig, temperature?: number, verbosity?: ModelVerbosity, capabilities?: DeclaredCapabilities) {
        super("openai", id, maxTokens);
        validateModelGenerationParameters({ provider: "openai", apiModel: id, reasoning, temperature, verbosity, capabilities });
        this.reasoning = reasoning;
        this.temperature = temperature;
        this.verbosity = verbosity;
        this.capabilities = capabilities;
    }

    /** v0.8.19.123: OpenAI refused the reasoning summary for this model; it is not asked again. */
    private summaryRefused = false;
    /**
     * v0.8.19.123: with the inner talk shown (options.onReasoning) the reasoning summary is asked for; when OpenAI
     * refuses it (400), the call is made again without it, and it is not asked again for this model.
     */
    override async streamText(options: StreamTextOptions): Promise<string> {
        const ask = Boolean(options.onReasoning) && !this.summaryRefused;
        try { return await this.streamResponse(options, ask); }
        catch (error) {
            if (!ask || !openAIRefusedSummary(Number((error as { status?: unknown }).status), String((error as Error).message))) throw error;
            this.summaryRefused = true;
            console.warn(`[OpenAI] ${this.id}: the reasoning summary was refused; asked again without it`);
            return await this.streamResponse(options, false);
        }
    }

    private async streamResponse(options: StreamTextOptions, askSummary: boolean): Promise<string> {
        const endpoint = "https://api.openai.com/v1/responses";
        const requestBodyText = JSON.stringify(this.requestBody(options, askSummary));
        let rawResponse = "";
        let responseStatus: number | undefined;
        let responseStatusText: string | undefined;
        let responseHeaders: Record<string, string> | undefined;

        try {
            const response = await unlimitedFetch(endpoint, {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    authorization: `Bearer ${options.getApiKey("openai")}`,
                },
                body: requestBodyText,
                signal: options.signal,
            });
            options.onActivity?.();
            responseStatus = response.status;
            responseStatusText = response.statusText;
            responseHeaders = Object.fromEntries(response.headers.entries());

            if (!response.ok) {
                rawResponse = await response.text();
                throw Object.assign(new Error(`OpenAI API ${response.status}: ${rawResponse}`), { status: response.status });
            }
            if (!response.body) throw new Error("Could not obtain a stream from the OpenAI API.");

            const answer = await this.readAnswer(response.body.getReader(), options, (text) => { rawResponse += text; });
            reportResponsesAnswer(options, "OpenAI", this.id, answer);
            reportReasoning(options, answer.summaries.filter(Boolean).join("\n\n")); // v0.8.19.123
            return answer.text;
        } catch (error) {
            throw attachApiCallDiagnostic(error, {
                provider: this.provider,
                modelId: this.id,
                endpoint,
                method: "POST",
                requestHeaders: { "content-type": "application/json" },
                requestBody: requestBodyText,
                responseStatus,
                responseStatusText,
                responseHeaders,
                rawResponse,
                failureKind: classifyApiFailure(error, rawResponse, responseStatus),
            });
        }
    }

    /** v0.8.22.79 (from streamResponse): the request: the documents with the first user message, the pictures with the last. */
    private requestBody(options: StreamTextOptions, askSummary: boolean): Record<string, unknown> {
        return {
            model: this.id,
            instructions: options.system,
            input: options.messages.map((message, index) => openAIInputMessage(message, index, options)),
            ...(options.allowWebSearch === false ? {} : {
                tools: [{ type: "web_search" }],
                tool_choice: "auto",
            }),
            stream: true,
            store: false,
            max_output_tokens: this.maxTokens,
            ...withOpenAIReasoningSummary(openAIRequestControls({ apiModel: this.id, reasoning: this.reasoning, temperature: this.temperature, verbosity: this.verbosity, capabilities: this.capabilities }), askSummary),
        };
    }

    /** v0.8.22.79 (from streamResponse): the answer read from the stream: its text, usage and reasoning summaries (a stream that did not complete is an error). */
    private async readAnswer(reader: ReadableStreamDefaultReader<Uint8Array>, options: StreamTextOptions, onRaw: (text: string) => void):
        Promise<{ text: string; usage?: OpenAIResponsesUsage; summaries: string[] }> {
        const summaries: string[] = []; // v0.8.19.123: the reasoning summary, when asked for
        let fullText = "";
        let completed = false;
        let usage: OpenAIResponsesUsage | undefined;
        const search = webSearchLog(options, "GPT", "OpenAI");

        const emitText = (text: string): void => {
            fullText += text;
            options.onText(text);
        };
        const markComplete = (value?: OpenAIResponsesUsage): void => {
            completed = true;
            if (value) usage = value;
        };
        await readSseEvents(reader, { provider: this.provider, modelId: this.id, received: () => fullText.length, onActivity: options.onActivity }, (event) => {
            parseOpenAIResponsesSseEvent(event, this.id, emitText, markComplete, search.requested, search.completed);
            summaries.push(openAIReasoningSummaryOf(event));
        }, onRaw);
        if (!completed) throw new IncompleteStreamError(this.provider, this.id, fullText.length);
        return { text: fullText, usage, summaries };
    }
}


type XAIResponsesStreamEvent = OpenAIResponsesStreamEvent;

/** Throws for a SpaceXAI stream event that reports an error, a failed response, or an incomplete response. */
function throwOnXAIFailure(event: XAIResponsesStreamEvent, modelId: string): void {
    if (event.error?.message) throw new Error(event.error.message);
    if (event.type === "response.failed") {
        throw new Error(event.response?.error?.message ?? `SpaceXAI ${modelId} response failed.`);
    }
    if (event.type === "response.incomplete") {
        throw new IncompleteResponseError(
            "xai",
            modelId,
            0,
            event.response?.incomplete_details?.reason ?? "response.incomplete",
        );
    }
}

/** The answer text a SpaceXAI stream event carries (it sends both response.output_text.delta and response.text.delta). */
function xaiTextDelta(event: XAIResponsesStreamEvent): string | undefined {
    const isText = event.type === "response.output_text.delta" || event.type === "response.text.delta";
    return isText && event.delta ? event.delta : undefined;
}

function parseXAIResponsesSseEvent(
    rawEvent: string,
    modelId: string,
    onText: (text: string) => void,
    onComplete: (usage?: OpenAIResponsesUsage) => void,
    onWebSearchRequested: () => void,
    onWebSearchCompleted: () => void,
): void {
    for (const payload of parseSsePayloads(rawEvent)) {
        if (payload === SSE_DONE) continue;
        const event = payload as XAIResponsesStreamEvent;
        throwOnXAIFailure(event, modelId);
        const text = xaiTextDelta(event);
        if (text) {
            onText(text);
            continue;
        }
        const webSearch = responsesWebSearchSignal(event);
        if (webSearch === "requested") onWebSearchRequested();
        else if (webSearch === "completed") onWebSearchCompleted();
        else if (event.type === "response.completed") onComplete(event.response?.usage);
    }
}

/** SpaceXAI/xAI Responses API with native Web Search. */
export class XAIModel extends LLMModel {
    readonly reasoning?: ModelReasoningConfig;

    constructor(id: string, maxTokens: number, reasoning?: ModelReasoningConfig, capabilities?: DeclaredCapabilities) {
        super("xai", id, maxTokens);
        validateModelGenerationParameters({ provider: "xai", apiModel: id, reasoning, capabilities }); // T191
        this.reasoning = reasoning;
    }

    override async streamText(options: StreamTextOptions): Promise<string> {
        const endpoint = "https://api.x.ai/v1/responses";
        const requestBodyText = JSON.stringify(this.requestBody(options));
        let rawResponse = "";
        let responseStatus: number | undefined;
        let responseStatusText: string | undefined;
        let responseHeaders: Record<string, string> | undefined;

        try {
            const response = await unlimitedFetch(endpoint, {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    authorization: `Bearer ${options.getApiKey("xai")}`,
                },
                body: requestBodyText,
                signal: options.signal,
            });
            options.onActivity?.();
            responseStatus = response.status;
            responseStatusText = response.statusText;
            responseHeaders = Object.fromEntries(response.headers.entries());

            if (!response.ok) {
                rawResponse = await response.text();
                throw new Error(`SpaceXAI API ${response.status}: ${rawResponse}`);
            }
            if (!response.body) throw new Error("Could not obtain a stream from the SpaceXAI API.");

            const answer = await this.readAnswer(response.body.getReader(), options, (text) => { rawResponse += text; });
            reportResponsesAnswer(options, "SpaceXAI", this.id, answer);
            return answer.text;
        } catch (error) {
            throw attachApiCallDiagnostic(error, {
                provider: this.provider,
                modelId: this.id,
                endpoint,
                method: "POST",
                requestHeaders: { "content-type": "application/json" },
                requestBody: requestBodyText,
                responseStatus,
                responseStatusText,
                responseHeaders,
                rawResponse,
                failureKind: classifyApiFailure(error, rawResponse, responseStatus),
            });
        }
    }

    /** v0.8.22.79 (from streamText): the request: the system text, then the messages (the pictures with the last user message; v0.8.15.170). */
    private requestBody(options: StreamTextOptions): Record<string, unknown> {
        return {
            model: this.id,
            input: [{ role: "system", content: options.system }, ...responsesMessages(options)],
            ...(options.allowWebSearch === false ? {} : {
                tools: [{ type: "web_search" }],
                tool_choice: "auto",
            }),
            stream: true,
            store: false,
            max_output_tokens: this.maxTokens,
            ...(this.reasoning?.effort === undefined ? {} : { reasoning: { effort: this.reasoning.effort } }),
        };
    }

    /** v0.8.22.79 (from streamText): the answer read from the stream: its text and usage (a stream that did not complete is an error). */
    private async readAnswer(reader: ReadableStreamDefaultReader<Uint8Array>, options: StreamTextOptions, onRaw: (text: string) => void):
        Promise<{ text: string; usage?: OpenAIResponsesUsage }> {
        let fullText = "";
        let completed = false;
        let usage: OpenAIResponsesUsage | undefined;
        const search = webSearchLog(options, "Grok", "SpaceXAI");
        const emitText = (text: string): void => {
            fullText += text;
            options.onText(text);
        };
        const markComplete = (value?: OpenAIResponsesUsage): void => {
            completed = true;
            if (value) usage = value;
        };
        await readSseEvents(reader, { provider: this.provider, modelId: this.id, received: () => fullText.length, onActivity: options.onActivity },
            (event) => parseXAIResponsesSseEvent(event, this.id, emitText, markComplete, search.requested, search.completed), onRaw);
        if (!completed) throw new IncompleteStreamError(this.provider, this.id, fullText.length);
        return { text: fullText, usage };
    }
}

type MetaUsage = {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    completion_tokens_details?: {
        reasoning_tokens?: number;
    };
};

type MetaStreamChunk = {
    choices?: Array<{
        delta?: { content?: string };
        finish_reason?: string | null;
    }>;
    usage?: MetaUsage;
    error?: { message?: string };
};

function parseMetaSseEvent(
    rawEvent: string,
    onText: (text: string) => void,
    onFinish: (reason: string) => void,
    onUsage: (usage: MetaUsage) => void,
    onDone: () => void,
): void {
    for (const payload of parseSsePayloads(rawEvent)) {
        if (payload === SSE_DONE) {
            onDone();
            continue;
        }
        const chunk = payload as MetaStreamChunk;
        if (chunk.error?.message) throw new Error(chunk.error.message);
        if (chunk.usage) onUsage(chunk.usage);
        const choice = chunk.choices?.[0];
        if (choice?.delta?.content) onText(choice.delta.content);
        if (choice?.finish_reason) onFinish(choice.finish_reason);
    }
}

type MetaResponsesUsage = {
    input_tokens?: number;
    output_tokens?: number;
    output_tokens_details?: { reasoning_tokens?: number };
};

type MetaResponseAnnotation = {
    type?: string;
    url?: string;
    title?: string;
};

type MetaResponsePart = {
    type?: string;
    text?: string;
    refusal?: string;
    annotations?: MetaResponseAnnotation[];
};

type MetaResponseItem = {
    id?: string;
    type?: string;
    role?: string;
    phase?: string;
    status?: string;
    content?: MetaResponsePart[];
};

type MetaResponseError = { code?: string; message?: string };
type MetaResponsesEvent = {
    type?: string;
    delta?: string;
    text?: string;
    message?: string;
    code?: string;
    item_id?: string;
    output_index?: number;
    content_index?: number;
    item?: MetaResponseItem;
    part?: MetaResponsePart;
    annotation?: MetaResponseAnnotation;
    error?: MetaResponseError;
    response?: {
        status?: string;
        output?: MetaResponseItem[];
        usage?: MetaResponsesUsage;
        error?: MetaResponseError;
        incomplete_details?: { reason?: string };
    };
};

type MetaResponseMessageState = {
    type: string;
    role: string;
    phase?: string;
    parts: Map<number, string>;
};

function metaResponseFailure(modelId: string, error?: MetaResponseError): Error {
    const message = error?.message ?? 'Meta Responses API failed.';
    const code = error?.code ?? '';
    if (/content[_ -]?filter|policy|safety|refusal|prohibited/i.test(`${code} ${message}`)) {
        return new ProviderPolicyError('meta', modelId, message);
    }
    return new Error(`Meta Responses API ${modelId}: ${code ? `${code}: ` : ''}${message}`);
}

/**
 * Request-local Responses state. Never replay remote response IDs or reasoning.
 * The existing onText/string contract is retained, including a plain-text source
 * footer (the lightweight chat renderer does not implement Markdown links).
 */
/** 0.9.21 (T54, R24: cite of 14 split by its roles): a cited address as a Web page, or undefined. Credentials, control characters
 * and non-Web protocols are refused; an invalid address cannot turn a valid answer into a failed generation. */
function citableUrl(raw: string): URL | undefined {
    if (raw.length > 4096 || /[\u0000-\u0020\u007f<>]/u.test(raw)) return undefined;
    try {
        const url = new URL(raw);
        return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url : undefined;
    } catch {
        return undefined;
    }
}

/** The title a cited page shows in the footer: the provider's, or the host, on one line without markup characters. */
function citationTitle(title: unknown, url: URL): string {
    const shown = (typeof title === 'string' ? title : url.hostname)
        .replace(/[\u0000-\u001f\u007f<>`*|]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 240);
    return shown || url.hostname;
}

/** T54 (out of the messages' state): what an event's item says of its message (its type, role and phase), over what was known. */
function itemInto(state: MetaResponseMessageState, item: NonNullable<MetaResponsesEvent["item"]>): void {
    if (item.type !== undefined) state.type = item.type;
    if (item.role !== undefined) state.role = item.role;
    if (item.phase !== undefined) state.phase = item.phase;
}

export class MetaResponsesText { // exported for its test (T54: state split)
    readonly modelId: string;
    readonly options: StreamTextOptions;
    text = '';
    completed = false;
    usage?: MetaResponsesUsage;
    searchRequested = false;
    searchCompleted = false;
    readonly byId = new Map<string, MetaResponseMessageState>();
    readonly byIndex = new Map<number, MetaResponseMessageState>();
    readonly sources = new Map<string, string>();

    constructor(modelId: string, options: StreamTextOptions) {
        this.modelId = modelId;
        this.options = options;
    }

    state(event: MetaResponsesEvent): MetaResponseMessageState {
        const id = event.item_id ?? event.item?.id;
        const index = event.output_index;
        const state = this.known(id, index) ?? { type: 'message', role: 'assistant', parts: new Map() };
        this.remember(state, id, index);
        if (event.item) itemInto(state, event.item);
        return state;
    }

    /** T54 (out of state): the message an event's item id or output index names; with neither, the one at index 0. */
    private known(id: string | undefined, index: number | undefined): MetaResponseMessageState | undefined {
        if (id && this.byId.has(id)) return this.byId.get(id);
        if (index !== undefined) return this.byIndex.get(index);
        return id ? undefined : this.byIndex.get(0);
    }

    /** T54 (out of state): the message kept under its item id and output index (with neither, at index 0). */
    private remember(state: MetaResponseMessageState, id: string | undefined, index: number | undefined): void {
        if (id) this.byId.set(id, state);
        if (index !== undefined) this.byIndex.set(index, state);
        else if (!id) this.byIndex.set(0, state);
    }

    visible(state: MetaResponseMessageState): boolean {
        return state.type === 'message' && state.role === 'assistant' && state.phase !== 'commentary';
    }

    emit(text: string): void {
        if (!text) return;
        this.text += text;
        this.options.onText(text);
    }

    private addText(state: MetaResponseMessageState, index: number, text: string, snapshot = false): void {
        if (!this.visible(state) || !text) return;
        const previous = state.parts.get(index) ?? '';
        if (snapshot) {
            if (previous.startsWith(text)) return; // repeated/shorter final snapshot
            if (!text.startsWith(previous)) {
                throw new IncompleteResponseError('meta', this.modelId, this.text.length, 'inconsistent output snapshot');
            }
            state.parts.set(index, text);
            this.emit(text.slice(previous.length));
        } else {
            state.parts.set(index, previous + text);
            this.emit(text);
        }
    }

    cite(annotation?: MetaResponseAnnotation): void {
        if (annotation?.type !== 'url_citation' || typeof annotation.url !== 'string') return;
        // Cite only provider annotations, never fetch arbitrary URLs or execute tools locally; cap footer size.
        const url = citableUrl(annotation.url);
        if (!url || this.sources.has(url.href) || this.sources.size >= 32) return;
        this.sources.set(url.href, citationTitle(annotation.title, url));
    }

    part(state: MetaResponseMessageState, part?: MetaResponsePart, index = 0): void {
        if (part?.type === 'refusal') {
            throw new ProviderPolicyError('meta', this.modelId, part.refusal ?? 'Meta refused the response.');
        }
        if (part?.type !== 'output_text' || !this.visible(state)) return;
        if (typeof part.text === 'string') this.addText(state, index, part.text, true);
        for (const annotation of part.annotations ?? []) this.cite(annotation);
    }

    search(done = false): void {
        if (!this.searchRequested) {
            this.searchRequested = true;
            console.log(`[WebSearch] ${this.options.logLabel ?? 'Muse'}: search requested (Meta ${this.modelId})`);
        }
        if (done && !this.searchCompleted) {
            this.searchCompleted = true;
            console.log(`[WebSearch] ${this.options.logLabel ?? 'Muse'}: search completed (Meta ${this.modelId})`);
            this.options.onWebSearch?.(); // T290
        }
    }

    item(event: MetaResponsesEvent): void {
        const item = event.item;
        if (!item) return;
        if (item.type === 'web_search_call') {
            this.search(item.status === 'completed');
            if (item.status === 'failed') console.warn(`[WebSearch] ${this.options.logLabel ?? 'Muse'}: search failed (Meta ${this.modelId})`);
            return;
        }
        const state = this.state(event);
        for (const [index, part] of (item.content ?? []).entries()) this.part(state, part, index);
    }

    /** v0.8.22.95 (T54, R24: consume, 47, by its parts): each event of the chunk: a failure thrown, then what it adds. */
    consume(rawEvent: string): void {
        for (const payload of parseSsePayloads(rawEvent)) {
            if (payload === SSE_DONE) continue; // [DONE] alone is not a successful response.
            if (!payload || typeof payload !== 'object') throw new Error('Invalid Meta Responses event.');
            const event = payload as MetaResponsesEvent;
            this.failure(event);
            if (!this.content(event)) this.progress(event);
            // Reasoning, summaries, encrypted_content and tool arguments are not speech.
        }
    }

    /** v0.8.22.95 (T54): an event that says the response failed, was cut, or was refused, thrown as such. */
    failure(event: MetaResponsesEvent): void {
        if (event.error || event.type === 'error') throw metaResponseFailure(this.modelId, event.error ?? event);
        if (event.type === 'response.failed' || event.type === 'response.cancelled') {
            throw metaResponseFailure(this.modelId, event.response?.error ?? { message: event.type });
        }
        if (event.type === 'response.incomplete') this.incomplete(event);
        if (event.type === 'response.refusal.delta' || event.type === 'response.refusal.done') {
            throw new ProviderPolicyError('meta', this.modelId, 'Meta refused the response.');
        }
    }

    /** v0.8.22.95 (T54): an incomplete response: a filter's or policy's as a refusal, else cut short. */
    incomplete(event: MetaResponsesEvent): never {
        const reason = event.response?.incomplete_details?.reason ?? 'response.incomplete';
        if (/content[_ -]?filter|policy|safety/iu.test(reason)) throw metaResponseFailure(this.modelId, { code: reason });
        throw new IncompleteResponseError('meta', this.modelId, this.text.length, reason);
    }

    /** v0.8.22.95 (T54): the answer's items, text, parts and citations (false: the event is none of them). */
    content(event: MetaResponsesEvent): boolean {
        if (event.type === 'response.output_item.added' || event.type === 'response.output_item.done') {
            this.item(event);
        } else if (!this.textOf(event)) return this.partOf(event);
        return true;
    }

    /** v0.8.22.95 (T54): the answer's text, added (false: the event is not of its text). */
    textOf(event: MetaResponsesEvent): boolean {
        if (event.type === 'response.output_text.delta') {
            if (typeof event.delta === 'string') this.addText(this.state(event), event.content_index ?? 0, event.delta);
        } else if (event.type === 'response.output_text.done') {
            if (typeof event.text === 'string') this.addText(this.state(event), event.content_index ?? 0, event.text, true);
        } else return false;
        return true;
    }

    /** v0.8.22.95 (T54): a part of the answer, or a citation (false: the event is neither). */
    private partOf(event: MetaResponsesEvent): boolean {
        if (event.type === 'response.content_part.added' || event.type === 'response.content_part.done') {
            this.part(this.state(event), event.part, event.content_index ?? 0);
        } else if (event.type === 'response.output_text.annotation.added') {
            if (this.visible(this.state(event))) this.cite(event.annotation);
        } else return false;
        return true;
    }

    /** v0.8.22.95 (T54): the web search's progress, and the completed response (its error, its status, its items and usage). */
    progress(event: MetaResponsesEvent): void {
        if (event.type === 'response.web_search_call.in_progress' || event.type === 'response.web_search_call.searching') {
            this.search();
        } else if (event.type === 'response.web_search_call.completed') {
            this.search(true);
        } else if (event.type === 'response.completed') {
            this.complete(event.response);
        }
    }

    /** v0.8.22.95 (T54): the completed response: its error or a status not completed thrown, else its items and usage kept. */
    complete(response: MetaResponsesEvent['response']): void {
        if (response?.error) throw metaResponseFailure(this.modelId, response.error);
        if (response?.status && response.status !== 'completed') {
            throw new IncompleteResponseError('meta', this.modelId, this.text.length,
                response.incomplete_details?.reason ?? response.status);
        }
        for (const [index, item] of (response?.output ?? []).entries()) this.item({ item, output_index: index });
        this.usage = response?.usage;
        this.completed = true;
    }

    finish(): string {
        if (!this.completed) throw new IncompleteStreamError('meta', this.modelId, this.text.length);
        if (!this.text.trim()) throw new IncompleteResponseError('meta', this.modelId, 0, 'empty final answer');
        if (looksLikeTruncatedProse(this.text)) {
            throw new IncompleteResponseError('meta', this.modelId, this.text.length, 'completed with an incomplete-looking prose tail');
        }
        // Add sources only after successful completion; never let a footer mask truncation.
        if (this.sources.size) {
            const lines = [...this.sources].map(([url, title], index) => `[${index + 1}] ${title}\n${url}`);
            this.emit(`\n\nSources:\n${lines.join('\n')}`);
        }
        console.log(`[Meta] ${this.options.logLabel ?? 'request'}: model=${this.modelId} endpoint=responses completed chars=${this.text.length}` +
            ` search=${this.searchCompleted ? 'completed' : this.searchRequested ? 'requested' : 'not-used'} sources=${this.sources.size}` +
            (this.usage ? ` input=${this.usage.input_tokens ?? 0} output=${this.usage.output_tokens ?? 0} reasoning=${this.usage.output_tokens_details?.reasoning_tokens ?? 0}` : ''));
        reportTokenUsage(this.options, this.usage?.input_tokens, this.usage?.output_tokens);
        return this.text;
    }
}

/** Meta Model API: explicit search permission uses Responses; otherwise retain Chat Completions. */
export class MetaModel extends LLMModel {
    readonly temperature?: number;
    readonly reasoning?: ModelReasoningConfig;
    /** T191: the capabilities the model's entry states (they decide which reasoning.effort a web search request may send). */
    readonly capabilities?: DeclaredCapabilities;

    constructor(id: string, maxTokens: number, temperature?: number, reasoning?: ModelReasoningConfig, capabilities?: DeclaredCapabilities) {
        super("meta", id, maxTokens);
        this.temperature = temperature;
        this.reasoning = reasoning;
        this.capabilities = capabilities;
    }

    override async streamText(options: StreamTextOptions): Promise<string> {
        // Character external-memory ON is passed explicitly by chat.ts. Local memory
        // processing passes false; omitted permission also preserves the legacy path.
        if (options.allowWebSearch === true) return this.streamResponses(options);
        const endpoint = "https://api.meta.ai/v1/chat/completions";
        const requestBodyText = JSON.stringify(this.chatBody(options));
        let rawResponse = "";
        let responseStatus: number | undefined;
        let responseStatusText: string | undefined;
        let responseHeaders: Record<string, string> | undefined;

        try {
            const response = await unlimitedFetch(endpoint, {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    authorization: `Bearer ${options.getApiKey("meta")}`,
                },
                body: requestBodyText,
                signal: options.signal,
            });
            options.onActivity?.();
            responseStatus = response.status;
            responseStatusText = response.statusText;
            responseHeaders = Object.fromEntries(response.headers.entries());

            if (!response.ok) {
                rawResponse = await response.text();
                throw new Error(`Meta Model API ${this.id} ${response.status}: ${rawResponse}`);
            }
            if (!response.body) throw new Error(`Could not obtain a stream from the Meta Model API ${this.id}.`);

            const answer = await this.readChatAnswer(response.body.getReader(), options, (text) => { rawResponse += text; });
            this.reportChatAnswer(options, answer);
            return answer.text;
        } catch (error) {
            throw attachApiCallDiagnostic(error, {
                provider: this.provider,
                modelId: this.id,
                endpoint,
                method: "POST",
                requestHeaders: { "content-type": "application/json" },
                requestBody: requestBodyText,
                responseStatus,
                responseStatusText,
                responseHeaders,
                rawResponse,
                failureKind: classifyApiFailure(error, rawResponse, responseStatus),
            });
        }
    }

    /** v0.8.22.79 (from streamText): the chat completions request: the system text, then the messages (the pictures with the last user message: before, Meta's request carried no image). */
    private chatBody(options: StreamTextOptions): Record<string, unknown> {
        return {
            model: this.id,
            messages: [
                { role: "developer", content: options.system },
                ...chatMessages(options),
            ],
            max_completion_tokens: this.maxTokens,
            stream: true,
            ...(this.temperature === undefined ? {} : { temperature: this.temperature }),
            ...(this.reasoning?.effort === undefined ? {} : { reasoning_effort: this.reasoning.effort }),
        };
    }

    /**
     * v0.8.22.79 (from streamText): the chat completions answer read from the stream, its text and usage. A stream that did not
     * end, an end other than stop (length: cut off), or prose that looks cut off is an error.
     */
    private async readChatAnswer(reader: ReadableStreamDefaultReader<Uint8Array>, options: StreamTextOptions, onRaw: (text: string) => void):
        Promise<{ text: string; usage?: MetaUsage }> {
        let fullText = "";
        let finishReason: string | undefined;
        let streamDone = false;
        let usage: MetaUsage | undefined;

        const emitText = (text: string): void => {
            fullText += text;
            options.onText(text);
        };
        const captureFinish = (reason: string): void => { finishReason = reason; };
        const captureUsage = (value: MetaUsage): void => { usage = value; };
        const markDone = (): void => { streamDone = true; };

        await readSseEvents(reader, { provider: this.provider, modelId: this.id, received: () => fullText.length, onActivity: options.onActivity },
            (event) => parseMetaSseEvent(event, emitText, captureFinish, captureUsage, markDone), onRaw);
        if (!streamDone) throw new IncompleteStreamError(this.provider, this.id, fullText.length);
        if (finishReason && finishReason !== "stop" && finishReason !== "eos") {
            if (finishReason === "length") {
                throw new IncompleteResponseError(this.provider, this.id, fullText.length, `finish_reason=${finishReason}`);
            }
            throw new Error(`Meta Model API ${this.id} ended with finish_reason=${finishReason}`);
        }
        if (looksLikeTruncatedProse(fullText)) {
            throw new IncompleteResponseError(this.provider, this.id, fullText.length, "stop with an incomplete-looking prose tail");
        }
        return { text: fullText, usage };
    }

    /** v0.8.22.79 (from streamText): the log line of a chat completions answer and its tokens. */
    private reportChatAnswer(options: StreamTextOptions, answer: { text: string; usage?: MetaUsage }): void {
        const usage = answer.usage;
        const reasoning = usage?.completion_tokens_details?.reasoning_tokens ?? 0;
        console.log(
            `[Meta] ${options.logLabel ?? "request"}: model=${this.id} completed chars=${answer.text.length}` +
            (usage ? ` input=${usage.prompt_tokens ?? 0} output=${usage.completion_tokens ?? 0} reasoning=${reasoning}` : ""),
        );
        reportTokenUsage(options, usage?.prompt_tokens, usage?.completion_tokens);
    }

    private async streamResponses(options: StreamTextOptions): Promise<string> {
        const endpoint = 'https://api.meta.ai/v1/responses';
        const requestBodyText = JSON.stringify(this.responsesBody(options));
        let rawResponse = '';
        let responseStatus: number | undefined;
        let responseStatusText: string | undefined;
        let responseHeaders: Record<string, string> | undefined;
        let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
        const state = new MetaResponsesText(this.id, options);
        try {
            this.checkResponsesEffort();
            const response = await unlimitedFetch(endpoint, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    accept: 'text/event-stream',
                    authorization: `Bearer ${options.getApiKey('meta')}`,
                },
                body: requestBodyText,
                signal: options.signal,
            });
            options.onActivity?.();
            responseStatus = response.status;
            responseStatusText = response.statusText;
            responseHeaders = Object.fromEntries(response.headers.entries());
            if (!response.ok) {
                rawResponse = await response.text();
                if (response.status === 451) throw new ProviderPolicyError('meta', this.id, `Meta API 451: ${rawResponse}`);
                // Keep API <status> together for existing operational retry classification.
                throw new Error(`Meta API ${response.status} (${this.id}): ${rawResponse}`);
            }
            if (!response.body) throw new Error(`Meta Responses API ${this.id}: missing response stream.`);
            reader = response.body.getReader();
            await readSseEvents(reader, { provider: this.provider, modelId: this.id, received: () => state.text.length, onActivity: options.onActivity },
                (event) => state.consume(event), (text) => { rawResponse += text; });
            return state.finish();
        } catch (error) {
            // Cancel only this request's stream; never affect another Character/session.
            try { await reader?.cancel(); } catch { /* preserve the original error */ }
            throw attachApiCallDiagnostic(error, {
                provider: this.provider, modelId: this.id, endpoint, method: 'POST',
                requestHeaders: { 'content-type': 'application/json', accept: 'text/event-stream' },
                requestBody: requestBodyText, responseStatus, responseStatusText, responseHeaders,
                rawResponse, failureKind: classifyApiFailure(error, rawResponse, responseStatus),
            });
        } finally {
            reader?.releaseLock();
        }
    }

    /** v0.8.22.79 (from streamResponses): the Responses API request: the messages as parts, the pictures before the text of the last user message (input_image). */
    private responsesBody(options: StreamTextOptions): Record<string, unknown> {
        const imagesAt = options.images?.length ? lastUserIndex(options.messages) : -1;
        return {
            model: this.id,
            instructions: options.system,
            input: options.messages.map((message, index) => ({
                role: message.role,
                content: [
                    ...(index === imagesAt ? responsesImageParts(options.images) : []),
                    { type: message.role === 'assistant' ? 'output_text' : 'input_text', text: message.content },
                ],
            })),
            tools: [{ type: 'web_search' }],
            tool_choice: 'auto',
            stream: true,
            store: false,
            max_output_tokens: this.maxTokens,
            ...(this.temperature === undefined ? {} : { temperature: this.temperature }),
            ...(this.reasoning?.effort === undefined ? {} : { reasoning: { effort: this.reasoning.effort } }),
        };
    }

    /** v0.8.22.79 (from streamResponses): the Responses API takes reasoning.effort max only for 1.3, Wonder and Ember (v0.8.19.40), and none for none. */
    private checkResponsesEffort(): void {
        // Do not copy 1.3-only effort values into 1.2 or Contributor requests.
        // Existing Chat Completions behavior and stored model settings are untouched.
        if (this.reasoning?.effort === 'none' ||
            (this.reasoning?.effort === 'max' && (this.capabilities ? !this.capabilities.efforts.includes('max') // T191: the entry's capabilities decide
                : this.id !== 'muse-spark-1.3' && this.id !== 'muse-wonder-1.0' && this.id !== 'muse-ember-1.0'))) { // v0.8.19.40: Ember takes max
            throw new Error(`Meta ${this.id}: unsupported reasoning.effort=${this.reasoning.effort}; max requires muse-spark-1.3, muse-wonder-1.0 or muse-ember-1.0 and none is unsupported.`);
        }
    }

}

/** T73: prompt_tokens_details.cached_tokens, of the prompt, the tokens llama-server did not read again (its prompt cache). */
type LocalUsage = { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
type LocalToolCallDelta = { index?: number; id?: string; type?: string; function?: { name?: string; arguments?: string } };
type LocalStreamChunk = {
    choices?: Array<{
        delta?: { content?: string | null | ChatContentChunk[]; tool_calls?: LocalToolCallDelta[]; reasoning_content?: unknown; reasoning?: unknown }; // v0.8.19.122: reasoning; T312: content as chunks
        finish_reason?: string | null;
    }>;
    usage?: LocalUsage;
    error?: { message?: string } | string;
    model?: unknown; // T346: a router says which model it chose
};
type LocalToolCall = { id: string; name: string; arguments: string };
type LocalChatMessage =
    | { role: "system" | "user" | "assistant"; content: string }
    /** v0.8.15.170: a user message with images (the OpenAI chat completions shape a local server accepts for a model that sees images). */
    | { role: "user"; content: Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }> }
    | { role: "assistant"; content: string; tool_calls: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>; reasoning_content?: string } // T172: the round's reasoning, for a service that wants it back
    | { role: "tool"; tool_call_id: string; content: string };

/**
 * v0.8.15.152: the visible answer of a local LLM: a thinking block a server leaves in the text (<think>…</think>, or only
 * its closing tag when the template opened it) is not speech. An unclosed one is thinking cut off.
 */
export function localVisibleText(text: string): { text: string; unclosedThinking: boolean } {
    let rest = text.replace(/<think>[\s\S]*?<\/think>/gu, "");
    const close = rest.indexOf("</think>");
    if (close >= 0 && !rest.slice(0, close).includes("<think>")) rest = rest.slice(close + "</think>".length);
    const open = rest.indexOf("<think>");
    if (open >= 0) return { text: rest.slice(0, open).trim(), unclosedThinking: true };
    return { text: rest.trim(), unclosedThinking: false };
}

/** T210 (from LocalModel.answerToolCalls, R24): a search's results kept as the answer's sources (each URL once, 32 at most). */
function keepSources(sources: Map<string, string>, results: readonly { url: string; title: string }[]): void {
    for (const result of results) if (!sources.has(result.url) && sources.size < 32) sources.set(result.url, result.title);
}
/** T216 (from LocalModel.fullAfterFitting, R13: keepSources): the sources kept again from the results the conversation still gives, in their order. */
function keepSourcesGiven(sources: Map<string, string>, messages: readonly LocalChatMessage[]): void {
    sources.clear();
    for (const message of messages) if (message.role === "tool") keepSources(sources, searchToolResults(message.content));
}
/** T210: the searches one answer may make (the caller's webSearchLimit, else 4): the one reading of it for every model. */
function webSearchLimitOf(options: StreamTextOptions): number {
    return webSearchLimitOrDefault(options.webSearchLimit);
}
/** T210 (R15; R09: a fact, not an order): the tool's answer when the next search's results do not fit in the model's context. */
const LOCAL_CONTEXT_FULL = "the context of this model is full: no more search results fit in it, so the answer is made from what has been found so far";
/** A95-01 (R09: a fact, not an order; what to answer is the model's): the tool's answer once LOCAL_FAILED_SEARCHES searches of this answer brought nothing. */
const LOCAL_SEARCHES_FAILING = "the searches of this answer kept failing: no results came, and no more searches are made in this answer";
/** R09 (a fact, not an order): the tool's answer once the answer's searches reached its limit. */
const LOCAL_SEARCH_LIMIT = "the search limit of this answer was reached: no more searches are made in this answer";
/**
 * v0.8.15.158 (T210: from LocalModel.calibrateRound, R13): the conversation as its size is estimated: each message's text and its tool
 * calls. T216 (A95-03): and the reasoning a round goes back with (reasoning_content), which the next request carries too.
 */
function localMessagesText(messages: readonly LocalChatMessage[]): string {
    return messages.map((message) => (typeof message.content === "string" ? message.content : message.content.map((part) => part.type === "text" ? part.text : "").join("")) + ("tool_calls" in message ? JSON.stringify(message.tool_calls) + (message.reasoning_content ?? "") : "")).join("\n\n");
}
/** T216 (from LocalModel.searchResultsCall and fullAfterFitting, R13): a request as its size is estimated: the conversation, and the search tool when it is offered. */
function localRequestText(messages: readonly LocalChatMessage[], tool: boolean): string {
    return tool ? `${localMessagesText(messages)}\n\n${JSON.stringify(LOCAL_WEB_SEARCH_TOOL)}` : localMessagesText(messages);
}
/** v0.8.19.209 (T210: a type of its own): what a round that called the tool goes on with (full: no more results fit in the model's context). */
type LocalToolTurn = { messages: LocalChatMessage[]; sources: Map<string, string>; round: number; roundText: string; roundReasoning: string; searches: number; attempts: number; limit: number; full: boolean; searchName: string; braveKey: string | null };
/**
 * v0.8.15.156: the rounds a local LLM's answer may offer the search tool in (its searches and room for two more), and the wrong
 * calls it may make. T210: the searches are the answer's webSearchLimit.
 */
export function localToolRounds(searches: number): number {
    return searches + 2;
}
export const LOCAL_INVALID_TOOL_CALLS = 2;
/**
 * A95-01 (the card's number is the searches of one utterance that completed successfully): the searches of one
 * answer that may bring no results (failed, found none, no room for them) before no more are made. They are the "two more" rounds
 * of localToolRounds, as the wrong calls are; the searches sent to the search service are at most the limit and these.
 */
export const LOCAL_FAILED_SEARCHES = 2;
/** A95-01: whether one answer's searches that brought no results reached LOCAL_FAILED_SEARCHES (attempts: every search sent to the search service; searches: those whose results were given). */
function searchesKeptFailing(attempts: number, searches: number): boolean {
    return attempts - searches >= LOCAL_FAILED_SEARCHES;
}

/**
 * v0.8.15.152 (the speech model and the Web search on a local LLM too): a local LLM server
 * answering as OpenAI's Chat Completions ({baseUrl}/chat/completions, streamed): Ollama, llama.cpp's server, vLLM and the
 * like. Thinking off (reasoning.enabled false) is asked as reasoning_effort "none" (Ollama) and chat_template_kwargs
 * enable_thinking false (llama.cpp, vLLM); a thinking block left in the text is removed. Web search (allowWebSearch and
 * the entry's searchUrl): the model is given the tool web_search, and each call is answered from SearXNG
 * (local-web-search.ts), at most the answer's webSearchLimit (T210; 4 when not given); the sources are added under the answer as the
 * providers' searches add them. The text of a round is handed on (onText) when the round ends, as a round that turns out
 * to call the tool is not speech.
 * v0.8.15.163: without the entry's searchUrl, the Brave Search API answers the calls when this
 * Character has its key ("Brave Search" in the API keys; `searchKey`); with neither there is no Web search.
 */
export class LocalModel extends LLMModel {
    /** v0.8.19.219: the provider of the models this class calls (RouterModel: "router"), and its name in errors and the log. */
    static readonly SERVED_PROVIDER: ApiKeyProvider = "local";
    protected readonly serverName: string = "Local LLM";
    /** T172: whether a round that called the tool goes back with its reasoning (reasoning_content): DeepSeek and Kimi answer 400 without it while thinking. */
    protected readonly passesReasoningBack: boolean = false;
    readonly baseUrl: string;
    readonly searchUrl?: string;
    /** v0.8.15.163: the Brave Search API key of this Character (read at each answer: a key saved meanwhile is used), or null. */
    readonly searchKey?: () => string | null;
    readonly temperature?: number;
    readonly reasoning?: ModelReasoningConfig;
    readonly fetchImpl: typeof fetch;
    /** v0.8.15.158: the models.json id whose size estimate this model's counts calibrate (token-calibration.ts). */
    readonly calibrationId?: string;
    /** T210 (R15): the entry's contextWindowTokens (none: counted as every input budget counts it), which a search's results are fitted to. */
    readonly contextWindowTokens?: number;

    constructor(id: string, maxTokens: number, baseUrl: string, options: { searchUrl?: string; searchKey?: () => string | null; temperature?: number; reasoning?: ModelReasoningConfig; fetchImpl?: typeof fetch; calibrationId?: string; provider?: ApiKeyProvider; contextWindowTokens?: number; capabilities?: DeclaredCapabilities } = {}) {
        const provider = options.provider ?? (new.target as typeof LocalModel).SERVED_PROVIDER; // v0.8.19.219; T171: an AI service of CHAT_SERVICES says its own
        super(provider, id, maxTokens);
        this.calibrationId = options.calibrationId;
        this.contextWindowTokens = options.contextWindowTokens; // T210
        validateModelGenerationParameters({ provider, apiModel: id, reasoning: options.reasoning, temperature: options.temperature, capabilities: options.capabilities }); // T191
        this.baseUrl = baseUrl.replace(/\/+$/u, "");
        this.searchUrl = options.searchUrl;
        this.searchKey = options.searchKey;
        this.temperature = options.temperature;
        this.reasoning = options.reasoning;
        this.fetchImpl = options.fetchImpl ?? unlimitedFetch; // v0.8.19.179: not Node's fetch (its own 300 s)
    }

    /** v0.8.19.209 (from streamText): the server's key when the Character has one (a server that asks for none: ""). */
    protected localKey(options: StreamTextOptions): string {
        try { return options.getApiKey("local"); } catch { return ""; }
    }
    /**
     * v0.8.15.160 (medium unless said, high for the speech's calls only; a session ID reuses OpenAI's own parameter when there is one; the load balancer works as an OpenAI-compatible server): what a balancer in front of the servers needs (Yaori-LocalServers
     * llm-balancer.js), in OpenAI's own parameters of Chat Completions; a server without a balancer ignores them. The speech's
     * calls say service_tier "priority" (high); the others say nothing (medium). prompt_cache_key (OpenAI: requests with the
     * same key go where their prompt is cached) is this Character's: its calls, and the rounds of one answer, are kept on
     * the GPU that holds its prompt. v0.8.19.219: from streamText (a router is sent neither).
     */
    protected routingFields(options: StreamTextOptions): Record<string, string> {
        return {
            ...(llmCallPriority(options.telemetry?.purpose) === "high" ? { service_tier: "priority" } : {}),
            ...(options.telemetry?.characterId ? { prompt_cache_key: `akane-chat-${options.telemetry.characterId}` } : {}),
        };
    }
    /**
     * T73 part 1 (from streamText; a router is sent neither): what keeps the prompt's read beginning on the server. cache_prompt
     * (llama-server: read only what follows the part that is the same as last time; its default, said so that it holds); a
     * Character's speech also names its own slot (id_slot, local-slots.ts) when the server's slots are known. The other calls
     * name none: their prompts would take the place of the speech's in its slot.
     */
    protected cacheFields(options: StreamTextOptions): Record<string, unknown> {
        const characterId = options.telemetry?.characterId;
        const slots = knownSlots(this.baseUrl);
        if (options.telemetry?.purpose !== "speech" || !characterId || slots === null) return { cache_prompt: true };
        return { cache_prompt: true, id_slot: characterSlot(characterId, slots) };
    }
    /** T73 (from openStream; a router learns nothing): what the server's answer says of it (llama.cpp: its slots are asked for, local-slots.ts). */
    protected noteAnswer(response: Response, key: string): void {
        noteServerAnswer(this.fetchImpl, this.baseUrl, key, response.headers);
    }
    /**
     * v0.8.19.183: the time-out counts from the request's start, not the wait in the load balancer's queue: it sends
     * "102 Processing" while the request waits (x-yaori-queue-notice), each taken for activity (the idle timer starts again).
     * v0.8.19.209: the call is watched (local-server-watch.ts): the server's states are asked for (a wait in the queue
     * is the only one that starts the idle timer again), and a server that stops answering the status check ends the call.
     * v0.8.19.219: from streamText (a router is called as an AI service of the cloud is: not watched).
     */
    protected sendRequest(endpoint: string, init: RequestInit, key: string, options: StreamTextOptions): Promise<Response> {
        return watchedLocalFetch(this.fetchImpl, endpoint, init, { liveUrl: `${this.baseUrl}/models`, key, onWaiting: options.onActivity });
    }
    /** v0.8.19.209 (from streamText): the Brave Search API key for this call's Web search (none: SearXNG is set, no search is allowed, or there is no key). */
    private braveKeyFor(options: StreamTextOptions): string | null {
        if (options.allowWebSearch !== true || this.searchUrl) return null;
        try { return this.searchKey?.() ?? null; } catch { return null; }
    }
    /** v0.8.19.209 (from streamText): the conversation as the server takes it: the system text, then the messages (the pictures with the last user message; v0.8.15.170). */
    private requestMessages(options: StreamTextOptions): LocalChatMessage[] {
        return [{ role: "system", content: options.system }, ...chatMessages(options) as LocalChatMessage[]]; // v0.8.22.79: the parts made in one place
    }
    /**
     * v0.8.19.209 (from streamText): a round that called the tool. The round's text and its calls go into the conversation, and
     * each call is answered there: a search's results (its sources kept), or why there are none (no query, an unknown tool, the
     * limit of this answer, a context with no room for more results (T210), a search that failed). Returns the searches made so
     * far, the wrong calls of this round, and whether the context is full.
     * A95-01: a search counts toward the limit only when it succeeded: its results were given to the model, the same as what is told
     * as results that came (onWebSearch, A69-04: one place). The searches sent to the search service (attempts) are kept apart, and
     * once LOCAL_FAILED_SEARCHES of them brought nothing, no more are made; the results already given stay in the conversation.
     * T216 (A95-03): the round's reasoning goes with its message before the calls are answered, so that the results are fitted beside it.
     */
    private async answerToolCalls(toolCalls: LocalToolCall[], turn: LocalToolTurn, options: StreamTextOptions): Promise<{ searches: number; attempts: number; invalid: number; full: boolean }> {
        const { messages } = turn;
        let searches = turn.searches, attempts = turn.attempts, invalidCalls = 0, full = turn.full;
        messages.push({ role: "assistant", content: turn.roundText, tool_calls: toolCalls.map((call, index) => ({ id: call.id || `call_${turn.round}_${index}`, type: "function" as const, function: { name: call.name, arguments: call.arguments || "{}" } })) });
        this.keepRoundReasoning(messages, turn.roundReasoning); // T172; T216: before the results are fitted
        for (const [index, call] of toolCalls.entries()) {
            const id = call.id || `call_${turn.round}_${index}`;
            const query = call.name === "web_search" ? searchQueryOf(call.arguments) : null;
            let content: string;
            if (!query) { invalidCalls++; content = searchToolContent("", { error: call.name === "web_search" ? "no query was given" : `there is no tool ${call.name}` }); }
            else if (searches >= turn.limit) content = searchToolContent(query, { error: LOCAL_SEARCH_LIMIT });
            else if (searchesKeptFailing(attempts, searches)) content = searchToolContent(query, { error: LOCAL_SEARCHES_FAILING }); // A95-01
            else if (full) content = searchToolContent(query, { error: LOCAL_CONTEXT_FULL }); // T210
            else {
                const found = await this.fittedSearch(query, turn, options);
                attempts += found.searched ? 1 : 0;
                if (found.given) { searches++; options.onWebSearch?.(found.content); } // A95-01, A69-04: the one place of a search that succeeded
                full = found.full; content = found.content;
            }
            messages.push({ role: "tool", tool_call_id: id, content });
        }
        return { searches, attempts, invalid: invalidCalls, full };
    }
    /** T210 (R15): what this model's context leaves for a request beside its answer (token-calibration.ts contextInputRoom, as the input budgets count it). */
    private contextRoom(): number {
        return contextInputRoom({ id: this.calibrationId ?? this.id, provider: this.provider, contextWindowTokens: this.contextWindowTokens }, this.maxTokens);
    }
    /**
     * T210 (R15): how one search's results are fitted (prompt-fit.ts itemsForCall): beside the conversation so far and the tool, in
     * what the context leaves; measured with the note that the context is full, so that a cut answer fits too.
     */
    private searchResultsCall(messages: readonly LocalChatMessage[], query: string): CallOfItems<LocalSearchResult> & { budget: number } {
        return {
            budget: this.contextRoom(),
            system: localRequestText(messages, true),
            input: (taken) => searchToolContent(query, { results: taken, note: LOCAL_CONTEXT_FULL }),
            most: LOCAL_WEB_SEARCH_RESULTS,
            beginning: (item, chars) => ({ ...item, snippet: beginningOf(item.snippet, chars) }),
        };
    }
    /**
     * T210 (R15: a request never grows past the model's context, and the conversation goes on): one search of the answer. It is not
     * made when not even an answer without results fits beside the conversation so far; else as many of its results as fit are
     * given (their sources kept). When some or all do not fit, the tool's answer says that the context is full, and no more
     * searches are offered in this answer: the model answers with what it has.
     * T216 (A95-03): a single result given with its text cut is told so too (itemsForCall gives it as a new item: beginning).
     */
    private async fittedSearch(query: string, turn: LocalToolTurn, options: StreamTextOptions): Promise<{ content: string; searched: boolean; given: boolean; full: boolean }> {
        const call = this.searchResultsCall(turn.messages, query);
        const contextFull = { content: searchToolContent(query, { error: LOCAL_CONTEXT_FULL }), given: false, full: true };
        if (promptRoom(call.budget, call.system, call.input([])) < 0) return { ...contextFull, searched: false };
        const found = await this.searchedResults(query, turn, options);
        if (typeof found === "string") return { content: found, searched: true, given: false, full: false }; // a search that failed: no results came (A69-04)
        const kept = itemsForCall(found, call);
        if (kept === null) return { ...contextFull, searched: true };
        keepSources(turn.sources, kept);
        const full = kept.length < found.length || kept[0] !== found[0];
        const content = searchToolContent(query, { results: kept, ...(full ? { note: LOCAL_CONTEXT_FULL } : {}) });
        // T290: the results as the model gets them (given). A69-04, A95-01: only results that came and are given make a search that
        // succeeded; a failed search, one that found none and one whose results the context had no room for are answered to the
        // model but are neither told as results that came nor counted toward the limit (answerToolCalls)
        return { content, searched: true, given: kept.length > 0, full };
    }
    /**
     * T210 (from answerToolCalls, R24: it was 20; then from searchedContent, so that its results are fitted): one search of the
     * answer: its results, or the tool's answer saying why there are none (a search that failed). A call given up is not answered
     * as a failed search.
     */
    private async searchedResults(query: string, turn: LocalToolTurn, options: StreamTextOptions): Promise<LocalSearchResult[] | string> {
        console.log(`[WebSearch] ${options.logLabel ?? "Local"}: search requested (local ${this.id}, ${turn.searchName})`);
        try {
            // T330: the search is told the language of the call (the conversation language of its chat); nothing is told of a place
            const language = options.languageContext?.conversationLanguage;
            const results = this.searchUrl ? await searchSearxng(this.searchUrl, query, { signal: options.signal, language })
                : await searchBrave(turn.braveKey!, query, { signal: options.signal, language, fetchImpl: this.fetchImpl });
            options.onActivity?.();
            console.log(`[WebSearch] ${options.logLabel ?? "Local"}: search completed (local ${this.id}, ${results.length} results)`);
            return results;
        } catch (error) {
            if (isAbort(error) && options.signal?.aborted) throw error;
            const reason = error instanceof Error ? error.message : String(error);
            console.warn(`[WebSearch] ${options.logLabel ?? "Local"}: search failed (local ${this.id}): ${reason}`);
            return searchToolContent(query, { error: `the search failed: ${reason}` });
        }
    }
    /**
     * T216 (A95-03, R15: the request sent never grows past the model's context, and the conversation goes on): before each request,
     * the conversation is measured in what the context leaves (contextRoom). Every round's request was measured before it was sent,
     * so only the last round that called the tool can be too large (its reasoning and its calls, with the answers given without
     * results: when the context had no room for them); it is taken out whole (a service that wants a round's reasoning back refuses
     * the round without it), with the sources of its results (only what is given is listed under the answer), and no more searches
     * are offered. Nor when the tool does not fit beside the conversation. Returns whether no more search results fit (full).
     */
    private fullAfterFitting(messages: LocalChatMessage[], sources: Map<string, string>, searching: boolean, full: boolean): boolean {
        const room = this.contextRoom();
        const lastRound = messages.map((message) => "tool_calls" in message).lastIndexOf(true);
        if (lastRound >= 0 && promptRoom(room, localRequestText(messages, false)) < 0) { messages.splice(lastRound); keepSourcesGiven(sources, messages); return true; }
        return full || (searching && promptRoom(room, localRequestText(messages, true)) < 0);
    }
    /** T172 (from streamText; T216: from answerToolCalls, before the results are fitted): the reasoning of a round that called the tool goes with that round's message, for a service that wants it back. */
    private keepRoundReasoning(messages: LocalChatMessage[], reasoning: string): void {
        if (!this.passesReasoningBack || !reasoning) return;
        const turn = [...messages].reverse().find((message) => message.role === "assistant" && "tool_calls" in message);
        if (turn && "tool_calls" in turn) turn.reasoning_content = reasoning;
    }
    /**
     * v0.8.19.209 (from streamText): the answer of the round that ends the call: an unfinished one is refused (cut by the length,
     * another finish reason, thinking that did not end, nothing left, a prose tail that looks cut off); the sources of its searches
     * are listed under a complete answer.
     */
    private finalText(roundText: string, finishReason: string | undefined, sources: Map<string, string>): string {
        if (finishReason === "length") throw new IncompleteResponseError(this.provider, this.id, roundText.length, "finish_reason=length");
        if (finishReason && !["stop", "eos", "tool_calls"].includes(finishReason)) throw new Error(`${this.serverName} ${this.id} ended with finish_reason=${finishReason}`);
        const visible = localVisibleText(roundText);
        if (visible.unclosedThinking) throw new IncompleteResponseError(this.provider, this.id, roundText.length, "thinking that did not end");
        if (!visible.text) throw new IncompleteResponseError(this.provider, this.id, 0, "empty final answer");
        if (looksLikeTruncatedProse(visible.text)) throw new IncompleteResponseError(this.provider, this.id, visible.text.length, "stop with an incomplete-looking prose tail");
        let text = visible.text;
        // Sources only after a complete answer (as the providers' searches), never hiding a cut-off text.
        if (sources.size) text += `\n\nSources:\n${[...sources].map(([url, title], index) => `[${index + 1}] ${title}\n${url}`).join("\n")}`;
        return text;
    }
    /**
     * Role: one answer of the server, round after round: a round that calls the Web search tool is answered and the model goes
     * on; the round that ends the call gives the answer. A failure carries the call's diagnostic.
     * v0.8.23.4.3 (T54): its parts with a role of their own are split out (31; its inner reader of the events 28).
     */
    override async streamText(options: StreamTextOptions): Promise<string> {
        const endpoint = `${this.baseUrl}/chat/completions`;
        const key = this.localKey(options); // the key is optional (a server that asks for one)
        // v0.8.15.163: SearXNG (the entry's searchUrl) first, else the Brave Search API with this Character's key.
        const braveKey = this.braveKeyFor(options);
        const searching = options.allowWebSearch === true && (Boolean(this.searchUrl) || Boolean(braveKey));
        const searchName = this.searchUrl ? "SearXNG" : "Brave Search";
        const limit = webSearchLimitOf(options); // T210
        const messages = this.requestMessages(options);
        const sources = new Map<string, string>();
        let searches = 0; // A95-01: the searches whose results were given (the limit counts these)
        let attempts = 0; // A95-01: every search sent to the search service, failed or not
        let invalidCalls = 0;
        let full = false; // T210 (R15): no more search results fit in the model's context
        const usage: LocalUsageTotals = { seen: false, input: 0, output: 0, reused: null, reusedUnsaid: false, partial: false };
        const routing = { ...this.routingFields(options), ...this.cacheFields(options) }; // v0.8.15.160; v0.8.19.219: routingFields; T73: cacheFields
        const diagnostic: LocalCallDiagnostic = { requestBody: "", rawResponse: "" };
        try {
            for (let round = 0; ; round++) {
                // v0.8.15.156 (SA155-01 / ML155-02 of the reviews of v0.8.15.155): the tool is offered for a bounded number of
                // rounds, not only of searches: a model that keeps calling it wrongly (no query, an unknown tool) never
                // searched, so it was offered the tool again and again. After localToolRounds(limit) rounds, or two wrong calls,
                // the next round has no tool and the model answers with what it has. T210: nor once the context is full.
                // A95-01: nor once LOCAL_FAILED_SEARCHES searches brought nothing.
                full = this.fullAfterFitting(messages, sources, searching, full); // T216 (R15)
                const offerTool = searching && !full && searches < limit && !searchesKeptFailing(attempts, searches) && round < localToolRounds(limit) && invalidCalls < LOCAL_INVALID_TOOL_CALLS;
                diagnostic.requestBody = JSON.stringify(this.requestBody(messages, offerTool, routing));
                const reader = await this.openStream(endpoint, key, diagnostic, options);
                const { text: roundText, reasoning: roundReasoning, finishReason, input: roundInput, calls, model } = await this.readRound(reader, diagnostic, usage, options);
                this.calibrateRound(messages, roundInput);
                const toolCalls = [...calls.values()].filter((call) => call.name);
                if (toolCalls.length && offerTool) {
                    // A round that calls the tool: its text is not speech; each call is answered and the model goes on.
                    const answered = await this.answerToolCalls(toolCalls, { messages, sources, round, roundText, roundReasoning, searches, attempts, limit, full, searchName, braveKey }, options);
                    searches = answered.searches;
                    attempts = answered.attempts;
                    full = answered.full;
                    invalidCalls += answered.invalid;
                    continue;
                }
                const text = this.finalText(roundText, finishReason, sources);
                options.onText(text);
                this.reportAnswer(text, { searches, attempts, sources: sources.size, usage, model }, options);
                reportReasoning(options, [roundReasoning.trim(), localThinkingText(roundText)].filter(Boolean).join("\n\n")); // v0.8.19.122
                return text;
            }
        } catch (error) {
            forgetSlots(this.baseUrl); // T73: the server may have been started again with other settings
            throw attachApiCallDiagnostic(error, {
                provider: this.provider, modelId: this.id, endpoint, method: "POST",
                requestHeaders: { "content-type": "application/json", accept: "text/event-stream" },
                requestBody: diagnostic.requestBody, responseStatus: diagnostic.status, responseStatusText: diagnostic.statusText, responseHeaders: diagnostic.headers,
                rawResponse: diagnostic.rawResponse, failureKind: classifyApiFailure(error, diagnostic.rawResponse, diagnostic.status),
            });
        }
    }
    /**
     * Role: the body of one round's request: the conversation, streamed with its usage, the thinking switched off when the entry
     * says so, the Web search tool when this round offers it, and the balancer's fields.
     * v0.8.23.4.3 (T54): from streamText.
     */
    private requestBody(messages: LocalChatMessage[], offerTool: boolean, routing: Record<string, unknown>): Record<string, unknown> {
        return {
            model: this.id,
            messages,
            stream: true,
            stream_options: { include_usage: true },
            max_tokens: this.maxTokens,
            ...(this.temperature === undefined ? {} : { temperature: this.temperature }),
            ...(this.reasoning?.enabled === false ? { reasoning_effort: "none", chat_template_kwargs: { enable_thinking: false } } : {}),
            ...(this.reasoning?.effort ? { reasoning_effort: this.reasoning.effort } : {}), // T171: an AI service of CHAT_SERVICES (a local LLM offers no effort)
            ...(offerTool ? { tools: [LOCAL_WEB_SEARCH_TOOL] } : {}),
            ...routing,
        };
    }
    /**
     * Role: send one round's request and hand back the reader of its stream; the answer's status and headers (and the body of a
     * refused request) go into the call's diagnostic.
     * v0.8.23.4.3 (T54): from streamText.
     */
    private async openStream(endpoint: string, key: string, diagnostic: LocalCallDiagnostic, options: StreamTextOptions): Promise<ReadableStreamDefaultReader<Uint8Array>> {
        diagnostic.rawResponse = "";
        // v0.8.19.183, v0.8.19.209: sendRequest (a local server's call is watched)
        const response = await this.sendRequest(endpoint, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "text/event-stream", "x-yaori-queue-notice": "1", ...(key ? { authorization: `Bearer ${key}` } : {}) },
            body: diagnostic.requestBody,
            signal: options.signal,
        }, key, options);
        options.onActivity?.();
        diagnostic.status = response.status;
        diagnostic.statusText = response.statusText;
        diagnostic.headers = Object.fromEntries(response.headers.entries());
        if (!response.ok) {
            diagnostic.rawResponse = withoutAccountId(await response.text());
            throw new Error(`${this.serverName} API ${response.status} (${this.id} at ${this.baseUrl}): ${diagnostic.rawResponse.slice(0, 2000)}`);
        }
        this.noteAnswer(response, key);
        if (!response.body) throw new Error(`Could not obtain a stream from the ${this.serverName} ${this.id} at ${this.baseUrl}.`);
        return response.body.getReader();
    }
    /**
     * Role: read one round's stream to its end (the events by readSseEvents, the one reader of the server-sent streams; each piece
     * kept for the diagnostic) and refuse a stream that ended before the end of the answer.
     * v0.8.23.4.3 (T54): from streamText.
     */
    private async readRound(reader: ReadableStreamDefaultReader<Uint8Array>, diagnostic: LocalCallDiagnostic, usage: LocalUsageTotals, options: StreamTextOptions): Promise<LocalRound> {
        const round: LocalRound = { text: "", reasoning: "", done: false, input: null, counted: false, calls: new Map() }; // v0.8.19.122: reasoning
        const label = `${this.serverName} ${this.id}`;
        try {
            await readSseEvents(reader, { provider: this.provider, modelId: this.id, received: () => round.text.length, onActivity: options.onActivity },
                (event) => consumeLocalEvent(event, round, usage, label), (text) => { diagnostic.rawResponse += text; });
        } finally {
            await releaseStream(reader);
        }
        if (!round.counted) usage.partial = true; // audit A553-01: a round without its counts leaves the answer's totals unknown
        // Some servers end the stream without [DONE]; a finish reason is the end of the answer too.
        if (!round.done && !round.finishReason) throw new IncompleteStreamError(this.provider, this.id, round.text.length);
        return round;
    }
    /**
     * Role: calibrate this model's size estimate with one round's own count of its input.
     * v0.8.15.158 (SA156-01 / E156-01 of the reviews of v0.8.15.156): the size estimate is calibrated with each round's
     * own count and what that round sent. Until 157 the sum of every round's count (a search makes two or more) was
     * set against the first round's input, so a search made the model look twice as costly and the budget halved.
     * v0.8.23.4.3 (T54): from streamText.
     */
    private calibrateRound(messages: LocalChatMessage[], roundInput: number | null): void {
        if (this.calibrationId && roundInput !== null) {
            recordTokenUsage(this.calibrationId, estimateInputTokens(localMessagesText(messages)), roundInput);
        }
    }
    /**
     * Role: log the finished answer (its size, searches and sources, and the tokens of all its rounds) and report its tokens.
     * v0.8.23.4.3 (T54): from streamText.
     */
    private reportAnswer(text: string, answer: { searches: number; attempts: number; sources: number; usage: LocalUsageTotals; model?: string }, options: StreamTextOptions): void {
        const { usage } = answer;
        const known = usage.seen && !usage.partial; // audit A553-01: the totals only when every round told its counts
        console.log(`[${this.serverName}] ${options.logLabel ?? "request"}: model=${this.id}${this.provider === "router" && answer.model && answer.model !== this.id ? ` (${answer.model})` : ""} completed chars=${text.length} searches=${answer.searches} attempts=${answer.attempts} sources=${answer.sources}` +
            (known ? ` input=${usage.input}${reusedTotal(usage) === null ? "" : ` reused=${reusedTotal(usage)}`} output=${usage.output}` : ""));
        // T73: what the server did not read again is told for a local LLM only (llama-server; a router or an AI service of the
        // same API that says it is not read: this measures the local speech)
        reportTokenUsage(options, known ? usage.input : undefined, known ? usage.output : undefined, this.provider === "local" ? reusedTotal(usage) ?? undefined : undefined);
    }
}

/** v0.8.23.4.3 (T54): what one round of a local stream delivered (from streamText). */
/** audit A553-01: `counted`, the round's usage told both its input and its output tokens. */
type LocalRound = { text: string; reasoning: string; finishReason?: string; done: boolean; input: number | null; counted: boolean; calls: Map<number, LocalToolCall>; model?: string };
/** v0.8.23.4.3 (T54): the token counts of all the rounds of one answer (from streamText). */
/**
 * T73: `reused`, the rounds' tokens the server did not read again (null while no round said it); `reusedUnsaid`, a round's usage
 * did not say it, or said a number that is not 0..its input, or said no input (audit A55-01: such a round counted as 0 made the sum look complete);
 * `partial`, a round told no usage, or not both its input and output tokens (audit A553-01: the other rounds' sums looked like the whole).
 */
type LocalUsageTotals = { seen: boolean; input: number; output: number; reused: number | null; reusedUnsaid: boolean; partial: boolean };

/** The reused tokens of the whole answer: only when every round told its counts and a usable number (else null: not reported). */
function reusedTotal(usage: LocalUsageTotals): number | null {
    return usage.reusedUnsaid || usage.partial ? null : usage.reused;
}
/** v0.8.23.4.3 (T54): what a failed local call reports: the last request's body, and the answer's status, headers and raw text. */
type LocalCallDiagnostic = { requestBody: string; rawResponse: string; status?: number; statusText?: string; headers?: Record<string, string> };

/**
 * Role: apply one server-sent event of a local stream to the round: [DONE] ends the stream, each chunk adds to it.
 * v0.8.23.4.3 (T54): from streamText's consume (28).
 */
function consumeLocalEvent(rawEvent: string, round: LocalRound, usage: LocalUsageTotals, label: string): void {
    for (const payload of parseSsePayloads(rawEvent)) {
        if (payload === SSE_DONE) { round.done = true; continue; }
        applyLocalChunk(payload as LocalStreamChunk, round, usage, label);
    }
}

/**
 * Role: one chunk of a local stream: an error ends the call; its usage and its first choice go into the round.
 * v0.8.23.4.3 (T54): from streamText's consume (28).
 */
function applyLocalChunk(chunk: LocalStreamChunk, round: LocalRound, usage: LocalUsageTotals, label: string): void {
    if (chunk.error) throw new Error(`${label}: ${typeof chunk.error === "string" ? chunk.error : chunk.error.message ?? "error"}`);
    if (typeof chunk.model === "string") round.model = chunk.model;
    if (chunk.usage) addLocalUsage(chunk.usage, round, usage);
    applyLocalChoice(chunk.choices?.[0], round);
}

/**
 * Role: a chunk's choice: its text, reasoning, tool calls and finish reason go into the round.
 * v0.8.23.4.3 (T54): from streamText's consume (28).
 */
function applyLocalChoice(choice: NonNullable<LocalStreamChunk["choices"]>[number] | undefined, round: LocalRound): void {
    round.text += contentText(choice?.delta?.content); // T312: also a list of chunks
    round.reasoning += localReasoningDelta(choice);
    addLocalToolCallDeltas(round.calls, choice?.delta?.tool_calls);
    if (choice?.finish_reason) round.finishReason = choice.finish_reason;
}

/**
 * Role: count a chunk's tokens: into the answer's totals, and its input into the round's own count (for the calibration).
 * v0.8.23.4.3 (T54): from streamText's consume (28).
 */
function addLocalUsage(chunkUsage: LocalUsage, round: LocalRound, usage: LocalUsageTotals): void {
    usage.seen = true;
    usage.input += chunkUsage.prompt_tokens ?? 0;
    if (typeof chunkUsage.prompt_tokens === "number") round.input = (round.input ?? 0) + chunkUsage.prompt_tokens;
    usage.output += chunkUsage.completion_tokens ?? 0;
    if (isTokenCount(chunkUsage.prompt_tokens) && isTokenCount(chunkUsage.completion_tokens)) round.counted = true;
    else usage.partial = true;
    const reused = chunkUsage.prompt_tokens_details?.cached_tokens;
    const input = chunkUsage.prompt_tokens;
    if (isTokenCount(reused) && typeof input === "number" && reused <= input) usage.reused = (usage.reused ?? 0) + reused;
    else usage.reusedUnsaid = true;
}

/**
 * Role: put the pieces of the tool calls of a chunk together, call by call (by its index; one without an index is a new call).
 * v0.8.23.4.3 (T54): from streamText's consume (28).
 */
function addLocalToolCallDeltas(calls: Map<number, LocalToolCall>, deltas: LocalToolCallDelta[] | undefined): void {
    if (!deltas) return; // a chunk without tool calls
    for (const delta of deltas) {
        const index = delta.index ?? calls.size;
        const call = calls.get(index) ?? { id: "", name: "", arguments: "" };
        if (delta.id) call.id = delta.id;
        if (delta.function?.name) call.name += delta.function.name;
        if (delta.function?.arguments) call.arguments += delta.function.arguments;
        calls.set(index, call);
    }
}

/**
 * v0.8.19.219 (an OpenAI-compatible router, set in [API keys / local LLM settings] with its URL and key; the models chosen from
 * its list): a router's model, called as a local LLM is (Chat Completions at {baseUrl}/chat/completions, streamed, the Web
 * search with the Brave Search API key), with the router's API key (ROUTER_API_KEY; none: the call is not made). It is an AI
 * service of the cloud: not watched as a local server, and sent neither the balancer's fields nor a thinking switch.
 */
export class RouterModel extends LocalModel {
    static override readonly SERVED_PROVIDER: ApiKeyProvider = "router";
    protected override readonly serverName: string = "Router";
    protected override localKey(options: StreamTextOptions): string { return options.getApiKey("router"); }
    protected override routingFields(): Record<string, string> { return {}; }
    protected override cacheFields(): Record<string, unknown> { return {}; } // T73: a local server's fields only
    protected override noteAnswer(): void {}
    protected override sendRequest(endpoint: string, init: RequestInit): Promise<Response> {
        const send = (body: RequestInit["body"]) => this.fetchImpl(endpoint, { ...init, body });
        return this.id === OPENROUTER_FREE && typeof init.body === "string" ? askedAwayFrom(send, init.body) : send(init.body); // T346
    }
}

/**
 * T171 (the AI services that answer as OpenAI's Chat Completions at a URL of their own): each one's
 * URL and its name in errors and the log. A model of one of them is called as a router's model is (ChatServiceModel), with the
 * key of its own provider. Another such service is one more row here (and its key, capabilities and parameters where every
 * provider has them).
 */
export const CHAT_SERVICES: Readonly<Partial<Record<ApiKeyProvider, { readonly baseUrl: string; readonly name: string }>>> = {
    mistral: { baseUrl: "https://api.mistral.ai/v1", name: "Mistral" },
    deepseek: { baseUrl: "https://api.deepseek.com", name: "DeepSeek" }, // T172
    moonshot: { baseUrl: "https://api.moonshot.ai/v1", name: "Moonshot" }, // T173: Kimi
};

/** T171: a model of an AI service of CHAT_SERVICES: a router's model at the service's URL, with the service's own key. */
export class ChatServiceModel extends RouterModel {
    protected override readonly serverName: string;
    protected override readonly passesReasoningBack = true; // T172

    constructor(provider: ApiKeyProvider, id: string, maxTokens: number, options: { searchKey?: () => string | null; reasoning?: ModelReasoningConfig; fetchImpl?: typeof fetch; contextWindowTokens?: number; capabilities?: DeclaredCapabilities } = {}) {
        const service = CHAT_SERVICES[provider];
        if (!service) throw new Error(`Provider ${provider} is not an AI service answering as Chat Completions.`);
        super(id, maxTokens, service.baseUrl, { ...options, provider });
        this.serverName = service.name;
    }

    protected override localKey(options: StreamTextOptions): string { return options.getApiKey(this.provider); }
}

function isAbort(error: unknown): boolean {
    return error instanceof Error && error.name === "AbortError";
}

type GeminiPart = {
    text?: string;
    thought?: boolean;
};

type GeminiUsageMetadata = {
    promptTokenCount?: number;
    cachedContentTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    totalTokenCount?: number;
};

type GeminiPromptFeedback = {
    blockReason?: string;
    blockReasonMessage?: string;
    safetyRatings?: Array<{
        category?: string;
        probability?: string;
        blocked?: boolean;
    }>;
};

type GeminiGroundingMetadata = {
    webSearchQueries?: string[];
    groundingChunks?: Array<unknown>;
};

type GeminiStreamEvent = {
    candidates?: Array<{
        content?: {
            parts?: GeminiPart[];
        };
        finishReason?: string;
        finishMessage?: string;
        groundingMetadata?: GeminiGroundingMetadata;
    }>;
    usageMetadata?: GeminiUsageMetadata;
    promptFeedback?: GeminiPromptFeedback;
    error?: {
        message?: string;
    };
};

function parseGeminiSseEvent(
    rawEvent: string,
    onText: (text: string) => void,
    onUsage: (usage: GeminiUsageMetadata) => void,
    onFinish: (reason: string, message?: string) => void,
    onPromptFeedback: (feedback: GeminiPromptFeedback) => void,
    onGrounding: (metadata: GeminiGroundingMetadata) => void,
): void {
    for (const payload of parseSsePayloads(rawEvent)) {
        if (payload === SSE_DONE) continue;
        const event = payload as GeminiStreamEvent;

        if (event.error?.message) throw new Error(event.error.message);
        if (event.usageMetadata) onUsage(event.usageMetadata);
        if (event.promptFeedback) onPromptFeedback(event.promptFeedback);

        applyGeminiCandidate(event.candidates?.[0], onText, onFinish, onGrounding);
    }
}

/**
 * Role: the first candidate of a Gemini stream event: its finish, its grounding, then the text of its parts that are not thoughts.
 * T73 (0.9.55.3, T54: R24's split of each version): from parseGeminiSseEvent (18).
 */
function applyGeminiCandidate(
    candidate: NonNullable<GeminiStreamEvent["candidates"]>[number] | undefined,
    onText: (text: string) => void,
    onFinish: (reason: string, message?: string) => void,
    onGrounding: (metadata: GeminiGroundingMetadata) => void,
): void {
    if (candidate?.finishReason) onFinish(candidate.finishReason, candidate.finishMessage);
    if (candidate?.groundingMetadata) onGrounding(candidate.groundingMetadata);
    const parts = candidate?.content?.parts ?? [];
    for (const part of parts) {
        if (part.thought) continue;
        if (part.text) onText(part.text);
    }
}

/**
 * T341 (R09: a fact, no order): added to the system text of the one call made again without the search tool, whose rules still
 * say Web Search is available (character.ts commonRules).
 */
export const WEB_SEARCH_REFUSED_FACT = "# Web search in this answer\n- The AI service refused Web Search for this answer. Nothing was searched, and no search results were given.";

export class GeminiHttpError extends Error {
    readonly status: number;
    /** T341: the body of the answer, as the service sent it. */
    detail: string;

    constructor(status: number, detail: string) {
        super(`Gemini API ${status}: ${detail}`);
        this.name = "GeminiHttpError";
        this.status = status;
        this.detail = detail;
    }
}

export class GeminiModel extends LLMModel {
    /** v0.8.15.45: undefined leaves thinkingConfig out of the request (the model's own default level), never a silent "medium". */
    readonly thinkingLevel: "minimal" | "low" | "medium" | "high" | "xhigh" | undefined; // v0.8.19.40: xhigh (Gemini 4 Hydrogen)
    readonly retryModelIds: readonly string[];
    readonly finalFallback?: LLMModel;

    constructor(
        id: string,
        maxTokens: number,
        thinkingLevel: "minimal" | "low" | "medium" | "high" | "xhigh" | undefined,
        retryModelIds: readonly string[] = [],
        finalFallback?: LLMModel,
    ) {
        super("google", id, maxTokens);
        this.thinkingLevel = thinkingLevel;
        this.retryModelIds = retryModelIds;
        this.finalFallback = finalFallback;
    }

    override async streamText(options: StreamTextOptions): Promise<string> {
        const modelIds = [this.id, ...this.retryModelIds];
        const streamAttempts = 3;
        let lastError: unknown;

        for (let index = 0; index < modelIds.length; index++) {
            const modelId = modelIds[index];
            const nextModelId = modelIds[index + 1];

            for (let attempt = 1; attempt <= streamAttempts; attempt++) {
                try {
                    return await this.streamTextWithModel(modelId, options);
                } catch (error) {
                    lastError = error;

                    // A temporary Gemini high-demand response (HTTP 503) falls back to the next Gemini
                    // immediately instead of waiting on the same model.
                    if (error instanceof GeminiHttpError && error.status === 503) {
                        if (nextModelId) {
                            console.warn(`[Gemini] ${modelId} returned 503. Retrying immediately with ${nextModelId}.`);
                        }
                        break;
                    }

                    const incomplete =
                        error instanceof IncompleteStreamError ||
                        error instanceof IncompleteResponseError;

                    // 429/400/401/403, SAFETY / PROHIBITED_CONTENT and the like
                    // are returned immediately instead of being hidden by a fallback.
                    if (!incomplete) throw error;

                    if (attempt < streamAttempts) {
                        const reason = error instanceof IncompleteStreamError
                            ? "stream ended before a completion marker"
                            : `response looked incomplete (${error.reason})`;
                        console.warn(
                            `[Gemini] ${modelId} ${reason} after ${error.receivedCharacters} chars. ` +
                            `Regenerating same model immediately (${attempt + 1}/${streamAttempts}).`,
                        );
                        options.onRetry?.({
                            modelId,
                            attempt: attempt + 1,
                            maxAttempts: streamAttempts,
                        });
                        continue;
                    }

                    if (nextModelId) {
                        console.warn(
                            `[Gemini] ${modelId} failed to complete after ${streamAttempts} attempts. ` +
                            `Switching immediately to ${nextModelId}.`,
                        );
                        options.onRetry?.({
                            modelId: nextModelId,
                            attempt: 1,
                            maxAttempts: streamAttempts,
                            nextModelId,
                        });
                    }
                    break;
                }
            }
        }

        if (this.finalFallback) {
            console.warn(
                `[Gemini] All Gemini fallback models were unavailable or failed to complete. ` +
                `Switching immediately to ${this.finalFallback.id} (${this.finalFallback.provider}).`,
            );
            options.onRetry?.({
                modelId: this.finalFallback.id,
                attempt: 1,
                maxAttempts: streamAttempts,
                nextModelId: this.finalFallback.id,
            });
            return await this.finalFallback.streamText(options);
        }

        throw lastError instanceof Error ? lastError : new Error(String(lastError));
    }

    private async streamTextWithModel(modelId: string, options: StreamTextOptions): Promise<string> {
        const { reader, searchRefused } = await this.openGeminiStream(modelId, options);
        const result = await this.readGeminiStream(reader, modelId, options);
        logGeminiStreamSummary(modelId, options, result);
        takeKeyOutOfGeminiReasons(result, options.getApiKey("google"));
        this.assertGeminiStreamComplete(modelId, result);
        if (searchRefused && result.fullText.trim()) options.onWebSearchRefused?.({ modelId, status: searchRefused.status, said: refusalSaid(searchRefused.detail, options.getApiKey("google")) }); // T341

        const usage = result.usage;
        reportTokenUsage(options, usage?.promptTokenCount, usage?.candidatesTokenCount, usage?.cachedContentTokenCount); // T342: and, of the prompt, what it read back
        reportReasoning(options, result.thoughts); // v0.8.19.123
        return result.fullText;
    }

    /**
     * Role: send the streamGenerateContent request and hand back the reader of its SSE body.
     * v0.8.23.4.1 (T54): split from streamTextWithModel (33).
     */
    private async openGeminiStream(modelId: string, options: StreamTextOptions): Promise<{ reader: ReadableStreamDefaultReader<Uint8Array>; searchRefused: GeminiHttpError | null }> {
        let searchRefused: GeminiHttpError | null = null;
        const searching = options.allowWebSearch !== false;
        let response = await this.sendGeminiStream(modelId, options, searching, options.system);
        if (response.status === 429 && searching && options.onWebSearchRefused) {
            // T341: a 429 does not say which quota it is (a free key's search, or the calls a minute): the same call without the
            // search tool tells them apart. Refused again with 429: that is the limit of calls, and the answer: the refusal of
            // the search may name no quota, the one without it says which, until when (T346) and whether the key has no free use at all (T347).
            searchRefused = new GeminiHttpError(response.status, await response.text());
            response = await this.sendGeminiStream(modelId, options, false, `${options.system}\n\n${WEB_SEARCH_REFUSED_FACT}`);
        }

        if (!response.ok) {
            const detail = await response.text();
            throw new GeminiHttpError(response.status, detail);
        }

        if (!response.body) {
            throw new Error("Could not obtain a stream from the Gemini API.");
        }

        return { reader: response.body.getReader(), searchRefused };
    }

    /** T341 (from openGeminiStream): one streamGenerateContent request, with the search tool or without it, under the given system text. */
    private async sendGeminiStream(modelId: string, options: StreamTextOptions, searching: boolean, system: string): Promise<Response> {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse`;
        const response = await unlimitedFetch(endpoint, {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "x-goog-api-key": options.getApiKey("google"),
            },
            body: JSON.stringify({
                systemInstruction: {
                    parts: [{ text: system }],
                },
                contents: geminiStreamContents(options),
                ...(searching ? { tools: [{ google_search: {} }] } : {}),
                generationConfig: {
                    maxOutputTokens: this.maxTokens,
                    ...geminiThinkingConfig(this.thinkingLevel, Boolean(options.onReasoning)), // v0.8.19.123: and the thought summaries while the inner talk is shown
                },
            }),
            signal: options.signal,
        });
        options.onActivity?.();
        return response;
    }

    /**
     * Role: read the SSE stream to its end, splitting it into events and collecting text, usage, finish, feedback, grounding and thoughts.
     * v0.8.23.4.1 (T54): split from streamTextWithModel (33).
     */
    private async readGeminiStream(
        reader: ReadableStreamDefaultReader<Uint8Array>,
        modelId: string,
        options: StreamTextOptions,
    ): Promise<GeminiStreamResult> {
        const decoder = new TextDecoder();
        let buffer = "";
        const result: GeminiStreamResult = { fullText: "", webSearchQueries: new Set<string>(), groundingSources: 0, thoughts: "" };
        const consumeEvent = geminiStreamEventConsumer(result, options);

        while (true) {
            const { value, done } = await readStreamChunk(
                reader,
                this.provider,
                modelId,
                () => result.fullText.length,
                options.onActivity,
            );
            if (done) break;

            buffer += decoder.decode(value, { stream: true }).replaceAll("\r\n", "\n");

            while (true) {
                const separator = buffer.indexOf("\n\n");
                if (separator < 0) break;

                const rawEvent = buffer.slice(0, separator);
                buffer = buffer.slice(separator + 2);
                consumeEvent(rawEvent);
            }
        }

        buffer += decoder.decode();
        if (buffer.trim()) consumeEvent(buffer);
        return result;
    }

    /**
     * Role: decide whether the collected stream is a complete answer, and throw the matching error when it is not.
     * v0.8.23.4.1 (T54): split from streamTextWithModel (33).
     */
    private assertGeminiStreamComplete(modelId: string, result: GeminiStreamResult): void {
        throwIfGeminiPromptBlocked(modelId, result.promptFeedback);

        if (!result.finishReason) {
            throw new IncompleteStreamError(this.provider, modelId, result.fullText.length);
        }

        if (result.finishReason !== "STOP") {
            console.warn(
                `[Gemini] ${modelId} finishReason=${result.finishReason}` +
                (result.finishMessage ? ` message=${result.finishMessage}` : ""),
            );
            throw new Error(
                `Gemini ${modelId} ended with finishReason=${result.finishReason}` +
                (result.finishMessage ? `: ${result.finishMessage}` : ""),
            );
        }

        if (looksLikeTruncatedProse(result.fullText)) {
            const tail = result.fullText.trim().slice(-24).replaceAll("\n", " ");
            console.warn(`[Gemini] ${modelId} returned STOP but the prose tail looks incomplete: "${tail}"`);
            throw new IncompleteResponseError(
                this.provider,
                modelId,
                result.fullText.length,
                "STOP with an incomplete-looking prose tail",
            );
        }
    }
}

/**
 * What one Gemini SSE stream delivered.
 * v0.8.23.4.1 (T54): split from streamTextWithModel (33).
 */
type GeminiStreamResult = {
    fullText: string;
    usage?: GeminiUsageMetadata;
    finishReason?: string;
    finishMessage?: string;
    promptFeedback?: GeminiPromptFeedback;
    webSearchQueries: Set<string>;
    groundingSources: number;
    thoughts: string; // v0.8.19.123: Gemini's thought summaries, when asked for
};

/**
 * Role: turn the conversation into Gemini contents (documents on the first user turn, images on the last user turn).
 * v0.8.23.4.1 (T54): split from streamTextWithModel (33).
 */
function geminiStreamContents(options: StreamTextOptions) {
    const firstUserIndex = options.messages.findIndex((item) => item.role === "user");
    const imagesAt = options.images?.length ? lastUserIndex(options.messages) : -1; // v0.8.15.170
    return options.messages.map((message, index) => ({
        role: message.role === "assistant" ? "model" : "user",
        parts: [
            ...(options.documents?.length && message.role === "user" && index === firstUserIndex ? options.documents.map((document) => ({
                inlineData: { mimeType: document.mimeType, data: document.dataBase64 },
            })) : []),
            ...(index === imagesAt ? (options.images ?? []).map((image) => ({ inlineData: { mimeType: image.mimeType, data: image.dataBase64 } })) : []),
            { text: message.content },
        ],
    }));
}

/**
 * Role: apply one raw SSE event to the stream result (text goes out through onText as it arrives).
 * v0.8.23.4.1 (T54): split from streamTextWithModel (33).
 */
function geminiStreamEventConsumer(result: GeminiStreamResult, options: StreamTextOptions): (rawEvent: string) => void {
    const emitText = (text: string): void => {
        result.fullText += text;
        options.onText(text);
    };

    const captureUsage = (value: GeminiUsageMetadata): void => {
        result.usage = value;
    };

    const captureFinish = (reason: string, message?: string): void => {
        result.finishReason = reason;
        result.finishMessage = message;
    };

    const capturePromptFeedback = (feedback: GeminiPromptFeedback): void => {
        result.promptFeedback = feedback;
    };

    const webSearchQueries = result.webSearchQueries;
    const captureGrounding = (metadata: GeminiGroundingMetadata): void => {
        for (const query of metadata.webSearchQueries ?? []) webSearchQueries.add(query);
        result.groundingSources = Math.max(result.groundingSources, metadata.groundingChunks?.length ?? 0);
    };

    return (rawEvent: string): void => {
        parseGeminiSseEvent(rawEvent, emitText, captureUsage, captureFinish, capturePromptFeedback, captureGrounding);
        result.thoughts += geminiThoughtsOf(rawEvent);
    };
}

/**
 * Role: log the cache usage and the web search of a finished Gemini stream.
 * v0.8.23.4.1 (T54): split from streamTextWithModel (33).
 */
function logGeminiStreamSummary(modelId: string, options: StreamTextOptions, result: GeminiStreamResult): void {
    const usage = result.usage;
    if (usage) {
        console.log(
            `[Gemini cache] model=${modelId} prompt=${usage.promptTokenCount ?? 0} cached=${usage.cachedContentTokenCount ?? 0} ` +
            `output=${usage.candidatesTokenCount ?? 0} thinking=${usage.thoughtsTokenCount ?? 0}`,
        );
    }
    if (result.webSearchQueries.size > 0 || result.groundingSources > 0) {
        console.log(
            `[WebSearch] ${options.logLabel ?? "Gemini"}: completed queries=${result.webSearchQueries.size} sources=${result.groundingSources} (Gemini)`,
        );
        for (let i = 0; i < result.webSearchQueries.size; i++) options.onWebSearch?.(); // T290: Gemini tells its searches at the end
    }
}

/** T338: the API key taken out of what Gemini says of an answer it stopped or refused, before the lines and the errors made from it. */
function takeKeyOutOfGeminiReasons(result: GeminiStreamResult, key: string): void {
    if (result.finishMessage) result.finishMessage = keyTakenOut(result.finishMessage, key);
    const feedback = result.promptFeedback;
    if (feedback?.blockReasonMessage) feedback.blockReasonMessage = keyTakenOut(feedback.blockReasonMessage, key);
}

/**
 * Role: throw ProviderPolicyError when Gemini blocked the prompt, after logging the reason and the blocking ratings.
 * v0.8.23.4.1 (T54): split from streamTextWithModel (33).
 */
function throwIfGeminiPromptBlocked(modelId: string, promptFeedback: GeminiPromptFeedback | undefined): void {
    if (!promptFeedback?.blockReason) return;
    const blockedRatings = (promptFeedback.safetyRatings ?? [])
        .filter((rating) => rating.blocked)
        .map((rating) => `${rating.category ?? "UNKNOWN"}:${rating.probability ?? "UNKNOWN"}`)
        .join(", ");
    console.warn(
        `[Gemini] ${modelId} promptFeedback.blockReason=${promptFeedback.blockReason}` +
        (promptFeedback.blockReasonMessage ? ` message=${promptFeedback.blockReasonMessage}` : "") +
        (blockedRatings ? ` ratings=${blockedRatings}` : ""),
    );
    throw new ProviderPolicyError(
        "google",
        modelId,
        `Gemini ${modelId} prompt blocked with blockReason=${promptFeedback.blockReason}` +
            (promptFeedback.blockReasonMessage ? `: ${promptFeedback.blockReasonMessage}` : ""),
    );
}

