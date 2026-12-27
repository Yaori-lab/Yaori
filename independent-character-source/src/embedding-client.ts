import { unlimitedFetch } from "./image-generation.ts"; // v0.8.19.180: an embedding may wait 300 s (EMBEDDING_TIMEOUT_MS), Node's fetch would end it first
import { clientErrorLine, keyTakenOut, sparseServerLoading } from "./service-said.ts"; // v0.8.22.50, v0.8.22.53
import { getLongMemoryEmbeddingConfig, getSemanticKnowledgeEmbeddingConfig, ownCharacterId } from "./config.ts";
import { embeddingApiKey } from "./api-keys.ts";
import { isPolicyError } from "./policy-refusal.ts"; // v0.8.23.20 (T130): the one judgment of a refusal
import type { EmbeddingInputFormat, VisionLimits } from "./models-file.ts";
import { fitPngForModel, limitsFor } from "./vision-image.ts"; // T160: a picture as the model takes it
import { ModelCallsStoppedError, modelCallsStopping } from "./model-calls-stop.ts"; // T297: an Embedding is given up at the stop
import {
    beginLlmCallTelemetry,
    finishLlmCallTelemetry,
    type LlmCallTelemetryContext,
    type LlmCallStatus,
} from "./llm-call-telemetry.ts";

export type EmbeddingProviderId = "openai" | "openai-compatible" | "google" | "sparse";

/**
 * v0.8.15.143: a text's sparse weights (BGE-M3 lexical weights; docs SPARSE-EMBEDDING-API): token IDs in ascending order
 * and their weights (each > 0). Compared by Σ q(t) × d(t) over the shared tokens (sparse-embedding.ts sparseScore).
 */
export type SparseWeights = { ids: Uint32Array; weights: Float32Array };
export type EmbeddingPurpose = "document" | "query";

export type EmbeddingBatchResult = {
    provider: EmbeddingProviderId;
    model: string;
    vectors: number[][];
    usageTokens: number;
    /**
     * v0.8.15.143: a sparse model's weights, one per input (`vectors` is then empty; v0.8.19.191: a sparse model with its dense
     * vector gives it in `vectors`, one per input, from the same answer).
     */
    sparse?: SparseWeights[];
};

export type EmbeddingClient = {
    readonly provider: EmbeddingProviderId | "none";
    readonly model: string;
    /**
     * v0.8.15.138 (listed among the Embedding models, with the vectors kept per model and dimensions): the dimensions asked
     * for (models.json `dimensions`), 0 when the model's own are used. With the kind and the model it names the vectors a
     * memory or a piece of knowledge keeps, so another number of dimensions keeps its own vectors.
     */
    readonly requestedDimensions: number;
    /**
     * v0.8.15.142 (a floor per Embedding model): the similarity floor of this model's recall list
     * (models.json embeddingModels recallFloor); absent: the specification's (recall-floor.ts RECALL_SIMILARITY_FLOOR).
     */
    readonly recallFloor?: number;
    /** v0.8.19.191: a sparse model's dense vector's floor (models.json denseRecallFloor; recall-floor.ts denseRecallFloorOf). */
    readonly denseRecallFloor?: number;
    enabled(): boolean;
    embed(inputs: string[], signal?: AbortSignal, purpose?: EmbeddingPurpose, telemetry?: LlmCallTelemetryContext): Promise<EmbeddingBatchResult>;
    /**
     * T160 (the chat's pictures recalled by what they show): there only for a model that puts a picture into the same space as
     * a text (models.json `vision`): one vector per picture (PNG bytes), compared with the vector `embed` makes of a query.
     */
    readonly embedPictures?: EmbedPictures;
};
/** T160: the pictures (PNG bytes) embedded as documents, one vector each. */
export type EmbedPictures = (pictures: readonly Buffer[], signal?: AbortSignal, telemetry?: LlmCallTelemetryContext) => Promise<EmbeddingBatchResult>;

export type EmbeddingClientConfig = {
    provider: EmbeddingProviderId | "auto";
    /** v0.8.13.63: which models.json section an "auto" embedding follows. */
    section?: "longMemory" | "semanticKnowledge";
    model: string;
    apiKeyEnv?: string;
    baseUrl?: string;
    dimensions?: number;
    /** v0.8.15.142: the model's recall floor (EmbeddingClient.recallFloor). */
    recallFloor?: number;
    /** v0.8.19.74: the model's time-out in seconds (models.json embeddingModels timeoutSeconds; absent: EMBEDDING_TIMEOUT_MS). */
    timeoutSeconds?: number;
    /** v0.8.19.191: a sparse model also gives its dense vector in the same answer (models.json dense). */
    dense?: boolean;
    /** v0.8.19.191: that dense vector's recall floor (models.json denseRecallFloor). */
    denseRecallFloor?: number;
    /** T160: the model embeds pictures too (models.json `vision`; EmbeddingClient.embedPictures). */
    vision?: boolean;
    /** T160: the largest picture it is given (models.json `visionLimits`; vision-image.ts fitPngForModel). */
    visionLimits?: VisionLimits;
    /** T162: how a text and a picture are written for the model (models.json `inputFormat`). */
    inputFormat?: EmbeddingInputFormat;
};

/**
 * T162: one input of an OpenAI-compatible Embeddings API: a text, or (a picture) an object with a `content` list of the parts of
 * Chat Completions, which llama.cpp's llama-server takes for a model loaded with its vision part (--mmproj) and answers with one
 * vector per object (the shape providers of picture Embedding models use; not part of OpenAI's own API).
 */
type OpenAIEmbeddingInput = string | { content: Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }> };
/**
 * T162: Qwen3-VL-Embedding's own form (its model card: each input is a conversation of the instruction as the system's words and
 * the input as the user's, written with the chat template and the assistant's turn opened; the vector is the last token's).
 * llama-server puts an input into the model as it is, so the form is written here: the same for a text and a picture, so both
 * land in one space. The words are the model card's default instruction.
 */
const QWEN_VL_EMBEDDING_BEFORE = "<|im_start|>system\nRepresent the user's input.<|im_end|>\n<|im_start|>user\n";
const QWEN_VL_EMBEDDING_AFTER = "<|im_end|>\n<|im_start|>assistant\n";
/** T162: a text in the form `format` names (absent: as it is). */
export function embeddingTextInput(text: string, format?: EmbeddingInputFormat): string {
    return format === "qwen3-vl-embedding" ? QWEN_VL_EMBEDDING_BEFORE + text + QWEN_VL_EMBEDDING_AFTER : text;
}
/** T162: a picture (PNG bytes) as one input object, in the form `format` names (absent: the picture alone). */
export function embeddingPictureInput(png: Buffer, format?: EmbeddingInputFormat): OpenAIEmbeddingInput {
    const picture = { type: "image_url" as const, image_url: { url: `data:image/png;base64,${png.toString("base64")}` } };
    if (format !== "qwen3-vl-embedding") return { content: [picture] };
    return { content: [{ type: "text", text: QWEN_VL_EMBEDDING_BEFORE }, picture, { type: "text", text: QWEN_VL_EMBEDDING_AFTER }] };
}

type OpenAIEmbeddingResponse = {
    model?: string;
    data?: Array<{ index?: number; embedding?: number[] }>;
    usage?: { total_tokens?: number; prompt_tokens?: number };
};

/** One part of a content sent to Gemini's Embedding model: a text, or (T160) a picture's bytes. */
type GeminiPart = { text: string } | { inline_data: { mime_type: "image/png"; data: string } };

type GeminiEmbeddingResponse = {
    embeddings?: Array<{ values?: number[] }>;
    usageMetadata?: { promptTokenCount?: number };
};

/**
 * v0.8.15.19 (B7): the Embedding model's key is looked up like every other key of the Character (api-keys.ts
 * characterApiKeyCandidates: <ID>_ENV, ENV, <ID>_DEF, DEF), with this Character's own ID. Before, only ENV was read.
 */
function configuredKey(provider: string, envName?: string): { envName: string; key: string } | null {
    return embeddingApiKey(ownCharacterId(), provider, envName);
}


/**
 * v0.8.15.129 (5 minutes): every embedding of the memories and of a recall query (long-term memory and
 * Research results) is given up after 5 minutes. Before, an Embedding model that never answered held that recall (or that
 * round of vectors) for good; with several models, it also held back the others' results. A model given up is a failed
 * model: the others are used, and the vectors are tried again later. ([Check connection] has its own 30 seconds.)
 */
export const EMBEDDING_TIMEOUT_MS = 5 * 60_000;
/**
 * v0.8.22.83 (memory text is kept whole): the most characters of one text sent to an Embedding model, within the input limit
 * of the models: a recall query and a RAG query are their last this many characters, a memory its first.
 */
export const EMBEDDING_INPUT_MAX_CHARS = 6000;
/**
 * v0.8.19.74 (a time-out in the Embedding model's detailed settings): a client asked without a signal waits its model's
 * own time-out (models.json timeoutSeconds), else EMBEDDING_TIMEOUT_MS. A timer runs at most 2^31 - 1 ms (about 24.8 days).
 */
function modelLimitMs(timeoutSeconds: number | undefined): number {
    return timeoutSeconds === undefined ? EMBEDDING_TIMEOUT_MS : Math.min(timeoutSeconds * 1000, 2_147_483_647);
}
/** Each limit signal with its time, so a time-out says the time it had ([Check connection] gives its own 30 seconds). */
const signalLimits = new WeakMap<AbortSignal, number>();
export function embeddingTimeoutSignal(ms = EMBEDDING_TIMEOUT_MS): AbortSignal {
    const signal = AbortSignal.timeout(ms);
    signalLimits.set(signal, ms);
    return signal;
}
const limitText = (ms: number): string => ms % 1000 === 0 ? `${ms / 1000} s` : `${ms} ms`;
/**
 * T297: the signal of a call, ended by the program's stop too (model-calls-stop.ts), so a stop does not wait for an Embedding
 * that does not answer (memories being organized: up to its model's time-out, 5 minutes when none). Refused once stopping.
 */
function untilStopped(signal: AbortSignal): AbortSignal {
    const stopping = modelCallsStopping();
    if (stopping.aborted) throw new ModelCallsStoppedError();
    const either = AbortSignal.any([signal, stopping]);
    const limit = signalLimits.get(signal);
    if (limit !== undefined) signalLimits.set(either, limit);
    return either;
}

/** The signal ended by its time limit (AbortSignal.timeout), not by someone stopping it. */
function timedOut(signal?: AbortSignal): boolean {
    return Boolean(signal?.aborted && (signal.reason as { name?: string } | undefined)?.name === "TimeoutError");
}
/** A time-out says so (fetch's own text is "The operation was aborted due to timeout"). */
function embeddingError(error: unknown, signal: AbortSignal | undefined, provider: string, model: string): unknown {
    if (!timedOut(signal)) return error;
    const limit = signal ? signalLimits.get(signal) : undefined;
    return new Error(`${provider}/${model} embedding timed out: no answer within ${limit === undefined ? "the time limit" : limitText(limit)}`, { cause: error });
}

function embeddingTelemetryStatus(error: unknown, signal?: AbortSignal): Exclude<LlmCallStatus, "active"> {
    if (timedOut(signal)) return "timeout";
    if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) return "aborted";
    const message = error instanceof Error ? error.message : String(error);
    if (isPolicyError(error)) return "policy_blocked";
    if (/timeout|timed out|ETIMEDOUT/iu.test(message)) return "timeout";
    return "failed";
}

/**
 * v0.8.13.63: when an API key is set and the embedding still fails (a rejected key, a quota, the
 * service down...), it is an error ([ERROR]), not a warning: memory search silently falls back to full-text search until
 * it is fixed. Without a key nothing is reported here. The same failure is reported at most once an hour.
 */
const reportedEmbeddingFailures = new Map<string, number>();
const EMBEDDING_FAILURE_REPORT_INTERVAL_MS = 60 * 60 * 1000;
export function reportEmbeddingFailure(provider: string, model: string, apiKeyEnv: string | undefined, error: unknown, signal?: AbortSignal, now = Date.now()): boolean {
    // v0.8.15.129: a time-out is a failure to report; only a stop asked for is not.
    if (!timedOut(signal) && (signal?.aborted || (error instanceof Error && error.name === "AbortError"))) return false;
    const found = configuredKey(provider, apiKeyEnv);
    if (!found) return false;
    const { key } = found;
    const message = (error instanceof Error ? error.message : String(error)).replace(/\s+/gu, " ").trim();
    const status = /\b(\d{3})\b/u.exec(message)?.[1] ?? "error";
    const id = `${provider}|${found.envName}|${key.slice(-4)}|${status}`;
    const last = reportedEmbeddingFailures.get(id);
    if (last !== undefined && now - last < EMBEDDING_FAILURE_REPORT_INTERVAL_MS) return false;
    reportedEmbeddingFailures.set(id, now);
    console.error(`${failureLine(provider, model, found, error, message)} ${UNTIL_FIXED}`);
    return true;
}
/** What the three embed() throw when the service's answer is no success: "<service> Embeddings API <status>: <answer>", "sparse embedding server <status>: <answer>". */
const REFUSED_EMBEDDING = /(?:Embeddings API|sparse embedding server) (\d{3}): ([\s\S]*)$/u;
const UNTIL_FIXED = "Memory search uses full-text search until this is fixed (replace the key, or check the service).";
/**
 * v0.8.22.50: a service that answered 4xx to the call (what embed() throws for it: REFUSED_EMBEDDING) is
 * said as every refused call of an AI service is (service-said.ts clientErrorLine: the provider, the model, the status, what
 * the service answered, never the key), with which of the Character's keys it was. Any other failure (no answer, 5xx, an answer without vectors) as it was.
 * v0.8.23.20.1 (T130): a refusal for the content (isPolicyError, a 451 too) is no fault of the key: it is the [Embedding] line, as in the route of an AI model.
 */
function failureLine(provider: string, model: string, found: { envName: string; key: string }, error: unknown, message: string): string {
    const refused = REFUSED_EMBEDDING.exec(error instanceof Error ? error.message : "");
    const line = refused && !isPolicyError(error) ? clientErrorLine(provider, model, Number(refused[1]), refused[2]!, () => found.key) : null;
    return line ? `${line} (the API key in ${found.envName})` : `[Embedding] ${provider}/${model} failed with the API key in ${found.envName} (ending ${found.key.slice(-4)}): ${keyTakenOut(message, found.key).slice(0, 400)}`; // v0.8.22.53: an answer that repeats the key does not put it into the line
}

function validateVectors(vectors: number[][], expectedCount: number, source: string): void {
    if (vectors.length !== expectedCount) {
        throw new Error(`${source} returned ${vectors.length} vectors for ${expectedCount} inputs`);
    }
    const dimensions = vectors[0]?.length ?? 0;
    if (!dimensions || vectors.some((vector) => vector.length !== dimensions)) {
        throw new Error(`${source} returned inconsistent vector dimensions`);
    }
    if (vectors.some((vector) => vector.some((value) => !Number.isFinite(value)))) {
        throw new Error(`${source} returned a non-finite vector value`);
    }
}

export class DisabledEmbeddingClient implements EmbeddingClient {
    readonly provider = "none" as const;
    readonly model = "disabled";
    readonly requestedDimensions = 0;
    enabled(): boolean { return false; }
    async embed(): Promise<EmbeddingBatchResult> {
        throw new Error("Embedding is disabled");
    }
}

export class OpenAICompatibleEmbeddingClient implements EmbeddingClient {
    readonly provider: "openai" | "openai-compatible";
    readonly model: string;
    private readonly baseUrl: string;
    private readonly apiKeyEnv?: string;
    private readonly dimensions?: number;
    get requestedDimensions(): number { return this.dimensions ?? 0; }
    /** v0.8.15.142: set by createEmbeddingClient from the model's entry. */
    recallFloor?: number;
    /** v0.8.19.74: set by createEmbeddingClient from the model's entry (seconds). */
    timeoutSeconds?: number;
    /** T162: there when the model's entry says it embeds pictures (models.json `vision`; a local llama-server with its vision part). */
    readonly embedPictures?: EmbedPictures;
    /** T162: the largest picture it is given (models.json `visionLimits`; vision-image.ts fitPngForModel). */
    private readonly pictureLimits: VisionLimits;
    /** T162: how a text and a picture are written for the model (models.json `inputFormat`). */
    private readonly inputFormat?: EmbeddingInputFormat;

    constructor(
        model: string,
        baseUrl: string,
        apiKeyEnv?: string,
        dimensions?: number,
        provider: "openai" | "openai-compatible" = "openai-compatible",
        pictures: Pick<EmbeddingClientConfig, "vision" | "visionLimits" | "inputFormat"> = {},
    ) {
        this.provider = provider;
        this.model = model;
        this.baseUrl = baseUrl.replace(/\/+$/u, "");
        this.apiKeyEnv = apiKeyEnv;
        this.dimensions = dimensions;
        this.pictureLimits = limitsFor(pictures.visionLimits, provider);
        this.inputFormat = pictures.inputFormat;
        if (pictures.vision === true) this.embedPictures = this.picturesOf;
    }

    enabled(): boolean {
        if (this.provider === "openai") return Boolean(configuredKey(this.provider, this.apiKeyEnv));
        return !this.apiKeyEnv || Boolean(configuredKey(this.provider, this.apiKeyEnv));
    }

    async embed(inputs: string[], signal?: AbortSignal, _purpose: EmbeddingPurpose = "document", telemetry?: LlmCallTelemetryContext): Promise<EmbeddingBatchResult> {
        if (inputs.length === 0) return { provider: this.provider, model: this.model, vectors: [], usageTokens: 0 };
        this.assertCanEmbed(inputs);
        return await this.request(inputs.map((text) => embeddingTextInput(text, this.inputFormat)), signal, telemetry); // T162: in the model's form
    }

    /**
     * T162: one object per picture (one vector each), its PNG bytes as a data URL, in the model's form; a picture larger than the
     * model takes is scaled down whole first (as for an AI model: vision-image.ts).
     */
    private readonly picturesOf: EmbedPictures = async (pictures, signal, telemetry) => {
        if (pictures.length === 0) return { provider: this.provider, model: this.model, vectors: [], usageTokens: 0 };
        if (pictures.some((png) => png.length === 0)) throw new Error("Embedding input cannot be empty");
        this.assertCanEmbed([]);
        const fitted = Object.keys(this.pictureLimits).length ? pictures.map((png) => fitPngForModel(png, this.pictureLimits).png) : pictures;
        return await this.request(fitted.map((png) => embeddingPictureInput(png, this.inputFormat)), signal, telemetry);
    };

    /** T162 (out of embed, for the pictures too): one request of the inputs, with its telemetry, its time-out and its failure said. */
    private async request(inputs: OpenAIEmbeddingInput[], signal: AbortSignal | undefined, telemetry: LlmCallTelemetryContext | undefined): Promise<EmbeddingBatchResult> {
        signal = untilStopped(signal ?? embeddingTimeoutSignal(modelLimitMs(this.timeoutSeconds))); // v0.8.19.74: its model's own time-out; T297: or the stop
        const headers = this.requestHeaders();

        const telemetryCallId = telemetry ? beginLlmCallTelemetry(telemetry, this.provider, this.model) : null;
        let usageTokens = 0;
        try {
            const payload = await this.requestEmbeddings(inputs, headers, signal);
            const vectors = this.vectorsOf(payload, inputs.length);
            usageTokens = openAIUsageTokens(payload);
            finishLlmCallTelemetry(telemetryCallId, "completed", {
                inputTokens: usageTokens > 0 ? usageTokens : null,
                outputTokens: 0,
            });
            return {
                provider: this.provider,
                model: typeof payload.model === "string" && payload.model ? payload.model : this.model,
                vectors,
                usageTokens,
            };
        } catch (error) {
            finishLlmCallTelemetry(telemetryCallId, embeddingTelemetryStatus(error, signal), {
                inputTokens: usageTokens > 0 ? usageTokens : null,
                outputTokens: null,
            });
            const failure = embeddingError(error, signal, this.provider, this.model);
            reportEmbeddingFailure(this.provider, this.model, this.apiKeyEnv, failure, signal);
            throw failure;
        }
    }

    /** v0.8.23.53 (R24, T54: embed, 22, by its parts): refuses a call without the credential it needs, or with an empty input. */
    private assertCanEmbed(inputs: string[]): void {
        if (!this.enabled()) {
            throw new Error(`${this.provider} embedding credential is not configured${this.apiKeyEnv ? `: ${this.apiKeyEnv}` : ""}`);
        }
        if (inputs.some((text) => !text.trim())) throw new Error("Embedding input cannot be empty");
    }

    /** v0.8.23.53 (R24, T54: embed, 22, by its parts): the request's headers, with the bearer key when one is configured. */
    private requestHeaders(): Record<string, string> {
        const key = configuredKey(this.provider, this.apiKeyEnv)?.key;
        const headers: Record<string, string> = { "content-type": "application/json" };
        if (key) headers.authorization = `Bearer ${key}`;
        return headers;
    }

    /** v0.8.23.53 (R24, T54: embed, 22, by its parts): sends the inputs to the Embeddings API and returns its answer; a refused call throws with the start of its body. */
    private async requestEmbeddings(inputs: OpenAIEmbeddingInput[], headers: Record<string, string>, signal: AbortSignal): Promise<OpenAIEmbeddingResponse> {
        const response = await unlimitedFetch(`${this.baseUrl}/embeddings`, {
            method: "POST",
            headers,
            body: JSON.stringify({
                model: this.model,
                input: inputs,
                encoding_format: "float",
                ...(this.dimensions === undefined ? {} : { dimensions: this.dimensions }),
            }),
            signal,
        });
        if (!response.ok) {
            const detail = (await response.text()).slice(0, 1200);
            throw new Error(`${this.provider} Embeddings API ${response.status}: ${detail}`);
        }
        return await response.json() as OpenAIEmbeddingResponse;
    }

    /** v0.8.23.53 (R24, T54: embed, 22, by its parts): the answer's vectors in the inputs' order, each checked (an empty one throws). */
    private vectorsOf(payload: OpenAIEmbeddingResponse, inputCount: number): number[][] {
        const rows = Array.isArray(payload.data) ? [...payload.data] : [];
        rows.sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0));
        const vectors = rows.map((row) => {
            if (!Array.isArray(row.embedding) || row.embedding.length === 0) {
                throw new Error(`${this.provider} Embeddings API returned an empty vector`);
            }
            return row.embedding;
        });
        validateVectors(vectors, inputCount, `${this.provider} Embeddings API`);
        return vectors;
    }
}

/** v0.8.23.53 (R24, T54: embed, 22, by its parts): the tokens an Embeddings API answer says it used. */
function openAIUsageTokens(payload: OpenAIEmbeddingResponse): number {
    return Number(payload.usage?.total_tokens ?? payload.usage?.prompt_tokens ?? 0);
}

export class OpenAIEmbeddingClient extends OpenAICompatibleEmbeddingClient {
    constructor(
        model = "text-embedding-3-small",
        apiKeyEnv = "OPENAI_API_KEY",
        dimensions?: number,
        baseUrl = "https://api.openai.com/v1",
    ) {
        super(model, baseUrl, apiKeyEnv, dimensions, "openai");
    }
}

function geminiInput(text: string, purpose: EmbeddingPurpose): string {
    return purpose === "query"
        ? `task: search result | query: ${text}`
        : `title: none | text: ${text}`;
}

export class GeminiEmbeddingClient implements EmbeddingClient {
    readonly provider = "google" as const;
    readonly model: string;
    private readonly apiKeyEnv: string;
    private readonly dimensions: number;
    get requestedDimensions(): number { return this.dimensions; }
    /** v0.8.15.142: set by createEmbeddingClient from the model's entry. */
    recallFloor?: number;
    /** v0.8.19.74: set by createEmbeddingClient from the model's entry (seconds). */
    timeoutSeconds?: number;
    /** T160: there when the model's entry says it embeds pictures (models.json `vision`). */
    readonly embedPictures?: EmbedPictures;

    /** T160: the largest picture it is given (Google's: the bytes past which the request fails; vision-image.ts limitsFor). */
    private readonly pictureLimits: VisionLimits;

    constructor(model = "gemini-embedding-2", dimensions = 1536, apiKeyEnv = "GEMINI_API_KEY", vision = false, visionLimits?: VisionLimits) {
        this.model = model;
        this.dimensions = dimensions;
        this.apiKeyEnv = apiKeyEnv;
        this.pictureLimits = limitsFor(visionLimits, "google");
        if (vision) this.embedPictures = this.picturesOf;
    }

    enabled(): boolean {
        return Boolean(configuredKey(this.provider, this.apiKeyEnv));
    }

    async embed(inputs: string[], signal?: AbortSignal, purpose: EmbeddingPurpose = "document", telemetry?: LlmCallTelemetryContext): Promise<EmbeddingBatchResult> {
        if (inputs.some((text) => !text.trim())) throw new Error("Embedding input cannot be empty");
        return await this.request(inputs.map((text) => ({ text: geminiInput(text, purpose) })), signal, telemetry);
    }

    /**
     * T160: a picture is one content of its own (one vector each; several parts in one content would give one vector of them
     * all), as its PNG bytes; a picture is a document, with no words before it (the words are a text's task, geminiInput).
     */
    private readonly picturesOf: EmbedPictures = async (pictures, signal, telemetry) => {
        if (pictures.some((png) => png.length === 0)) throw new Error("Embedding input cannot be empty");
        // a picture larger than the model takes is scaled down whole first (as for an AI model: vision-image.ts)
        const fitted = Object.keys(this.pictureLimits).length ? pictures.map((png) => fitPngForModel(png, this.pictureLimits).png) : pictures;
        return await this.request(fitted.map((png) => ({ inline_data: { mime_type: "image/png", data: png.toString("base64") } })), signal, telemetry);
    };

    /** One request of contents of one part each (a text or a picture), one vector per content. */
    private async request(parts: readonly GeminiPart[], signal: AbortSignal | undefined, telemetry: LlmCallTelemetryContext | undefined): Promise<EmbeddingBatchResult> {
        signal = untilStopped(signal ?? embeddingTimeoutSignal(modelLimitMs(this.timeoutSeconds))); // v0.8.19.74: its model's own time-out; T297: or the stop
        if (parts.length === 0) return { provider: this.provider, model: this.model, vectors: [], usageTokens: 0 };
        const key = configuredKey(this.provider, this.apiKeyEnv)?.key;
        if (!key) throw new Error(`Google embedding API key is not configured: ${this.apiKeyEnv}`);

        const resourceModel = `models/${this.model}`;
        const telemetryCallId = telemetry ? beginLlmCallTelemetry(telemetry, this.provider, this.model) : null;
        let usageTokens = 0;
        try {
            const response = await unlimitedFetch(
                `https://generativelanguage.googleapis.com/v1beta/${resourceModel}:batchEmbedContents`,
                {
                    method: "POST",
                    headers: {
                        "content-type": "application/json",
                        "x-goog-api-key": key,
                    },
                    body: JSON.stringify({
                        requests: parts.map((part) => ({
                            model: resourceModel,
                            content: { parts: [part] },
                            output_dimensionality: this.dimensions,
                        })),
                    }),
                    signal,
                },
            );
            if (!response.ok) {
                const detail = (await response.text()).slice(0, 1200);
                throw new Error(`Gemini Embeddings API ${response.status}: ${detail}`);
            }

            const payload = await response.json() as GeminiEmbeddingResponse;
            const rows = Array.isArray(payload.embeddings) ? payload.embeddings : [];
            const vectors = rows.map((row) => {
                if (!Array.isArray(row.values) || row.values.length === 0) {
                    throw new Error("Gemini Embeddings API returned an empty vector");
                }
                return row.values;
            });
            validateVectors(vectors, parts.length, "Gemini Embeddings API");
            usageTokens = Number(payload.usageMetadata?.promptTokenCount ?? 0);
            finishLlmCallTelemetry(telemetryCallId, "completed", {
                inputTokens: usageTokens > 0 ? usageTokens : null,
                outputTokens: 0,
            });
            return {
                provider: this.provider,
                model: this.model,
                vectors,
                usageTokens,
            };
        } catch (error) {
            finishLlmCallTelemetry(telemetryCallId, embeddingTelemetryStatus(error, signal), {
                inputTokens: usageTokens > 0 ? usageTokens : null,
                outputTokens: null,
            });
            const failure = embeddingError(error, signal, this.provider, this.model);
            reportEmbeddingFailure(this.provider, this.model, this.apiKeyEnv, failure, signal);
            throw failure;
        }
    }
}

/**
 * v0.8.13.63: an embedding not known yet. It follows the setting each time it is used; v0.8.15.139: the default Embedding
 * model of the Character's AI model while none can be used (no key, no local LLM; config.ts embeddingsInUse), so a key
 * saved later is used without a restart. Until then it is not enabled (memory search uses full-text search).
 */
export class AutoEmbeddingClient implements EmbeddingClient {
    private readonly section: "longMemory" | "semanticKnowledge";
    private current: { signature: string; client: EmbeddingClient } | null = null;
    constructor(section: "longMemory" | "semanticKnowledge") { this.section = section; }
    private resolve(): EmbeddingClient | null {
        const config = this.section === "longMemory" ? getLongMemoryEmbeddingConfig() : getSemanticKnowledgeEmbeddingConfig();
        if (!config.enabled || config.provider === "auto") return null;
        const signature = JSON.stringify(config);
        if (this.current?.signature !== signature) this.current = { signature, client: createEmbeddingClient(config) };
        return this.current.client;
    }
    get provider(): EmbeddingProviderId | "none" { return this.resolve()?.provider ?? "none"; }
    get model(): string { return this.resolve()?.model ?? "auto"; }
    get requestedDimensions(): number { return this.resolve()?.requestedDimensions ?? 0; }
    get recallFloor(): number | undefined { return this.resolve()?.recallFloor; }
    /** T160: the pictures of the model it follows now, when that model embeds them. */
    get embedPictures(): EmbedPictures | undefined { return this.resolve()?.embedPictures; }
    enabled(): boolean { return this.resolve()?.enabled() ?? false; }
    async embed(inputs: string[], signal?: AbortSignal, purpose?: EmbeddingPurpose, telemetry?: LlmCallTelemetryContext): Promise<EmbeddingBatchResult> {
        const client = this.resolve();
        if (!client) throw new Error("No embedding yet: no API key of an AI service with an embedding is registered");
        return await client.embed(inputs, signal, purpose, telemetry);
    }
}

/**
 * v0.8.19.191: the slot dimension of a sparse model whose rows hold its dense vector after its weights (sparse-embedding.ts
 * sparseSlot); a model of the weights only keeps 0.
 */
export const SPARSE_WITH_DENSE = 1;

/**
 * v0.8.15.143 (the keyword key is BGE-M3 sparse): a sparse model's server, as docs SPARSE-EMBEDDING-API fixes it: POST {baseUrl}/embed_sparse with
 * {model, input}, answered by {data: [{index, weights: {"<token id>": weight}}]}. A ColBERT result in the answer is ignored.
 * An answer not of that shape is a failure as a whole (nothing is mended).
 * v0.8.19.191 (two keys from one computation): a model with `dense` asks {model, input, dense: true} and reads each row's
 * `dense` (its dense vector) too, from the same answer; its slot is (sparse, model, SPARSE_WITH_DENSE).
 */
export class SparseEmbeddingClient implements EmbeddingClient {
    readonly provider = "sparse" as const;
    readonly model: string;
    requestedDimensions = 0;
    recallFloor?: number;
    denseRecallFloor?: number; // v0.8.19.191
    timeoutSeconds?: number; // v0.8.19.74
    private readonly baseUrl: string;
    private readonly apiKeyEnv?: string;

    constructor(model: string, baseUrl: string, apiKeyEnv?: string) {
        this.model = model;
        this.baseUrl = baseUrl.replace(/\/+$/u, "");
        this.apiKeyEnv = apiKeyEnv;
    }

    enabled(): boolean {
        return Boolean(this.baseUrl) && (!this.apiKeyEnv || Boolean(configuredKey(this.provider, this.apiKeyEnv)));
    }

    async embed(inputs: string[], signal?: AbortSignal, _purpose: EmbeddingPurpose = "document", telemetry?: LlmCallTelemetryContext): Promise<EmbeddingBatchResult> {
        signal = untilStopped(signal ?? embeddingTimeoutSignal(modelLimitMs(this.timeoutSeconds))); // v0.8.19.74: its model's own time-out; T297: or the stop
        if (inputs.length === 0) return { provider: this.provider, model: this.model, vectors: [], sparse: [], usageTokens: 0 };
        if (!this.baseUrl) throw new Error("sparse embedding server URL is not registered");
        if (!this.enabled()) throw new Error(`sparse embedding credential is not configured: ${this.apiKeyEnv}`);
        if (inputs.some((text) => !text.trim())) throw new Error("Embedding input cannot be empty");
        const key = configuredKey(this.provider, this.apiKeyEnv)?.key;
        const headers: Record<string, string> = { "content-type": "application/json" };
        if (key) headers.authorization = `Bearer ${key}`;
        const telemetryCallId = telemetry ? beginLlmCallTelemetry(telemetry, this.provider, this.model) : null;
        try {
            const response = await unlimitedFetch(`${this.baseUrl}/embed_sparse`, {
                method: "POST", headers, body: sparseRequestBody(this.model, inputs, this.requestedDimensions), signal,
            });
            if (!response.ok) throw await sparseRefusal(response, this.baseUrl);
            const payload = await response.json() as unknown;
            const sparse = parseSparseAnswer(payload, inputs.length);
            const vectors = parseDenseAnswer(payload, inputs.length, this.requestedDimensions === SPARSE_WITH_DENSE); // v0.8.19.191
            finishLlmCallTelemetry(telemetryCallId, "completed", { inputTokens: null, outputTokens: 0 });
            return { provider: this.provider, model: this.model, vectors, sparse, usageTokens: 0 };
        } catch (error) {
            finishLlmCallTelemetry(telemetryCallId, embeddingTelemetryStatus(error, signal), { inputTokens: null, outputTokens: null });
            const failure = embeddingError(error, signal, this.provider, this.model);
            reportEmbeddingFailure(this.provider, this.model, this.apiKeyEnv, failure, signal);
            throw failure;
        }
    }
}

/**
 * v0.8.22.95 (T81: while the BGE-M3 sparse server loaded its model, a check from the LAN timed out as if it had not started): the
 * server answers 503 with `loading` until its model is loaded; it is starting, not failing.
 */
export class SparseServerStarting extends Error {
    constructor(baseUrl: string) { super(`the sparse embedding server ${baseUrl} is starting: its model is loading; try again in a while`); this.name = "SparseServerStarting"; }
}
/** A sparse server's answer that is not 2xx, as the error to throw (v0.8.22.95, T81: one loading its model, SparseServerStarting). */
async function sparseRefusal(response: Response, baseUrl: string): Promise<Error> {
    const detail = (await response.text()).slice(0, 300);
    return sparseServerLoading(response.status, detail) ? new SparseServerStarting(baseUrl) : new Error(`sparse embedding server ${response.status}: ${detail}`);
}
/** v0.8.19.191: the request of docs SPARSE-EMBEDDING-API; a model with its dense vector asks for it (`dense: true`). */
function sparseRequestBody(model: string, inputs: readonly string[], requestedDimensions: number): string {
    return JSON.stringify(requestedDimensions === SPARSE_WITH_DENSE ? { model, input: inputs, dense: true } : { model, input: inputs });
}
/**
 * v0.8.19.191: the dense vectors of a sparse server's answer, one per input in their order, all of one length ([] when not
 * asked for). An answer without them is an error: the server runs a program older than this version.
 */
export function parseDenseAnswer(payload: unknown, count: number, wanted: boolean): number[][] {
    if (!wanted) return [];
    const data = (payload as { data?: unknown } | null)?.data as Array<{ index?: unknown; dense?: unknown }>;
    const vectors: number[][] = new Array(count);
    for (const row of data) {
        const dense = row.dense;
        if (!Array.isArray(dense) || dense.length === 0 || !dense.every((value) => typeof value === "number" && Number.isFinite(value))) {
            throw new Error(`sparse embedding server answered no dense vector for input ${String(row.index)} (restart the sparse server so it runs the program of this version)`);
        }
        vectors[row.index as number] = dense as number[];
    }
    if (vectors.some((vector) => vector.length !== vectors[0]!.length)) throw new Error("sparse embedding server answered dense vectors of different lengths");
    return vectors;
}

/** v0.8.19.191: a sparse model's client from its setting (its dense vector asked for when `dense`). */
function sparseClientOf(config: EmbeddingClientConfig): SparseEmbeddingClient {
    const client = new SparseEmbeddingClient(config.model, config.baseUrl ?? "", config.apiKeyEnv);
    if (config.dense === true) client.requestedDimensions = SPARSE_WITH_DENSE;
    if (config.denseRecallFloor !== undefined) client.denseRecallFloor = config.denseRecallFloor;
    return client;
}

const MAX_TOKEN_ID = 0xFFFFFFFF;
/**
 * v0.8.15.144 (SA1431-03 / OBS1431-01 of the reviews of v0.8.15.143.1): a weight is kept as float32, so it must still be a
 * finite positive number as float32 (1e39 would become Infinity, 1e-50 would become 0; checked with Math.fround); and
 * a token id is one decimal integer without leading zeros ("01" and "1" would be the same token twice).
 */
/** One answered weight: a finite positive number, still finite and positive as float32. */
function sparseWeightValid(weight: unknown): weight is number {
    return typeof weight === "number" && Number.isFinite(weight) && weight > 0 && Math.fround(weight) > 0 && Number.isFinite(Math.fround(weight));
}
/** The weights of one answered input, by token id in order; a token id or weight of another shape is an error. */
function sparseRowWeights(weights: Record<string, unknown>): SparseWeights {
    const pairs: Array<[number, number]> = [];
    for (const [token, weight] of Object.entries(weights)) {
        const id = /^(?:0|[1-9]\d{0,9})$/u.test(token) ? Number(token) : Number.NaN;
        if (!Number.isInteger(id) || id > MAX_TOKEN_ID) throw new Error(`sparse embedding server answered an invalid token id: ${token.slice(0, 40)}`);
        if (!sparseWeightValid(weight)) throw new Error(`sparse embedding server answered an invalid weight for token ${token}`);
        pairs.push([id, weight]);
    }
    pairs.sort((a, b) => a[0] - b[0]);
    return { ids: Uint32Array.from(pairs.map(([id]) => id)), weights: Float32Array.from(pairs.map(([, weight]) => weight)) };
}
/** The input an answered row is for: an index of the inputs not answered yet; another is an error. */
function sparseRowIndex(index: unknown, result: Array<SparseWeights | undefined>): number {
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= result.length || result[index]) throw new Error(`sparse embedding server answered an invalid index: ${String(index)}`);
    return index;
}
/** v0.8.15.143: the weights of a sparse server's answer, one per input in their order; an answer of another shape is an error. */
export function parseSparseAnswer(payload: unknown, count: number): SparseWeights[] {
    const data = (payload as { data?: unknown } | null)?.data;
    if (!Array.isArray(data) || data.length !== count) throw new Error(`sparse embedding server answered ${Array.isArray(data) ? data.length : "no"} results for ${count} inputs`);
    const result: Array<SparseWeights | undefined> = new Array(count).fill(undefined);
    for (const row of data as Array<{ index?: unknown; weights?: unknown }>) {
        const index = sparseRowIndex(row?.index, result);
        const weights = row.weights;
        if (!weights || typeof weights !== "object" || Array.isArray(weights)) throw new Error(`sparse embedding server answered no weights for input ${index}`);
        result[index] = sparseRowWeights(weights as Record<string, unknown>);
    }
    return result as SparseWeights[];
}

export function createEmbeddingClient(config: EmbeddingClientConfig): EmbeddingClient {
    if (config.provider === "auto") return new AutoEmbeddingClient(config.section ?? "longMemory");
    let client: OpenAICompatibleEmbeddingClient | GeminiEmbeddingClient | SparseEmbeddingClient;
    if (config.provider === "openai") {
        client = new OpenAIEmbeddingClient(
            config.model,
            config.apiKeyEnv ?? "OPENAI_API_KEY",
            config.dimensions,
            config.baseUrl ?? "https://api.openai.com/v1",
        );
    } else if (config.provider === "sparse") {
        client = sparseClientOf(config); // v0.8.19.191
    } else if (config.provider === "openai-compatible") {
        client = new OpenAICompatibleEmbeddingClient(
            config.model,
            config.baseUrl ?? "",
            config.apiKeyEnv,
            config.dimensions,
            "openai-compatible",
            { vision: config.vision, visionLimits: config.visionLimits, inputFormat: config.inputFormat }, // T162
        );
    } else {
        client = new GeminiEmbeddingClient(config.model, config.dimensions ?? 1536, config.apiKeyEnv ?? "GEMINI_API_KEY", config.vision === true, config.visionLimits);
    }
    if (config.recallFloor !== undefined) client.recallFloor = config.recallFloor;
    if (config.timeoutSeconds !== undefined) client.timeoutSeconds = config.timeoutSeconds; // v0.8.19.74
    return client;
}
