// v0.8.15.75: the provider type from model-capabilities.ts (the same union as model.ts), so this file, model-parameters.ts
// and model-capabilities.ts are copied byte for byte into the components that edit models.json. v0.8.22.72: it reads the one
// check of a stored object's fields from stored-file.ts (the same in every component).
import { assertKnownFields } from "./stored-file.ts"; // v0.8.22.72: the one check of a stored object's fields
import { CAPABILITY_EFFORTS, CAPABILITY_VERBOSITIES, DECLARABLE_SETTINGS, type ApiKeyProvider, type CapabilityEffort, type CapabilityVerbosity, type DeclaredCapabilities } from "./model-capabilities.ts";
import { validateModelGenerationParameters } from "./model-parameters.ts";

/**
 * config/models.json schema and strict validation. Side-effect free (no file access, no configuration load).
 */

const ENV_NAME_PATTERN = /^[A-Z][A-Z0-9_]{1,79}$/u;

/**
 * v0.8.19.50 (the price in the cloud AI model pull-downs, for pay-as-you-go its price, for a flat
 * rate its limit): usdPer1MTokens, pay-as-you-go US dollars per 1M tokens in periods (each until `until`, an ISO time; the
 * last without one; a period without input and output: no fixed price then); subscriptionUsdPerMonth, a subscription's
 * monthly credits [least, most] by plan. Only shown (public/model-price.js); nothing is billed or counted with it.
 * v0.8.19.133 (the image models' prices too): usdPerImage, an image model priced per picture, [least, most] US dollars
 * (by quality; xAI's Grok Imagine).
 * T342: cacheRead and cacheWrite, of a period with input and output, the price of the input tokens the AI service reads back
 * from what it kept (its prompt cache) and of those it keeps for later calls (Claude: the 5-minute kind, the one the requests ask
 * for); absent: AI Model Activity counts that part at the input price. longPrompt, of such a period, the prices of a request whose
 * whole input (what the service reads back and keeps of it too) is over `overTokens` tokens, for a model priced by the length of
 * the prompt: all of that request's tokens are counted at them.
 */
export type LongPromptPrices = { overTokens: number; input: number; output: number; cacheRead?: number; cacheWrite?: number };
export type ModelPricePeriod = { input?: number; output?: number; cacheRead?: number; cacheWrite?: number; longPrompt?: LongPromptPrices; until?: string };
export type ModelPricing = { usdPer1MTokens?: ModelPricePeriod[]; subscriptionUsdPerMonth?: [number, number]; usdPerImage?: [number, number] };
const MODEL_PRICING_FIELDS = { usdPer1MTokens: true, subscriptionUsdPerMonth: true, usdPerImage: true } satisfies Record<keyof ModelPricing, true>;
/** v0.8.19.133: a [least, most] of US dollars (subscriptionUsdPerMonth, usdPerImage). */
function usdRange(value: unknown, what: string, id: string, money: (value: unknown, what: string) => number): [number, number] {
    if (!Array.isArray(value) || value.length !== 2) throw new Error(`Model ${id}: pricing ${what} must be [least, most].`);
    const least = money(value[0], what), most = money(value[1], what);
    if (least > most) throw new Error(`Model ${id}: pricing ${what} must be [least, most].`);
    return [least, most];
}
const MODEL_PRICE_PERIOD_FIELDS = { input: true, output: true, cacheRead: true, cacheWrite: true, longPrompt: true, until: true } satisfies Record<keyof ModelPricePeriod, true>;
const LONG_PROMPT_FIELDS = { overTokens: true, input: true, output: true, cacheRead: true, cacheWrite: true } satisfies Record<keyof LongPromptPrices, true>;
/** T342: the prices of a period's parts of the input that the file gives (only a period with an input price has them). */
function cachePrices(period: { input?: unknown; cacheRead?: unknown; cacheWrite?: unknown }, where: string, money: (value: unknown, what: string) => number): Pick<ModelPricePeriod, "cacheRead" | "cacheWrite"> {
    const given = (["cacheRead", "cacheWrite"] as const).filter((name) => period[name] !== undefined);
    if (given.length && period.input === undefined) throw new Error(`${where} has ${given.join(" and ")} without input and output.`);
    return Object.fromEntries(given.map((name) => [name, money(period[name], name)]));
}
/** T342: a period's prices of a long prompt, when the file gives them (only a period with an input price has them). */
function longPromptPrices(period: { input?: unknown; longPrompt?: unknown }, where: string, money: (value: unknown, what: string) => number): Pick<ModelPricePeriod, "longPrompt"> {
    const long = period.longPrompt;
    if (long === undefined) return {};
    if (period.input === undefined) throw new Error(`${where} has longPrompt without input and output.`);
    assertKnownFields(long, LONG_PROMPT_FIELDS, `config/models.json: ${where} longPrompt`);
    if (!Number.isSafeInteger(long.overTokens) || Number(long.overTokens) < 1) throw new Error(`${where} longPrompt overTokens must be a count of tokens (a whole number from 1).`);
    return { longPrompt: { overTokens: Number(long.overTokens), input: money(long.input, "longPrompt input"), output: money(long.output, "longPrompt output"), ...cachePrices(long, `${where} longPrompt`, money) } };
}
function validatePricing(raw: unknown, id: string): ModelPricing {
    assertKnownFields(raw, MODEL_PRICING_FIELDS, `config/models.json: model ${id} pricing`);
    const money = (value: unknown, what: string): number => {
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100000) throw new Error(`Model ${id}: pricing ${what} must be US dollars (a number from 0).`);
        return value;
    };
    const pricing: ModelPricing = {};
    if (raw.usdPer1MTokens !== undefined) {
        const periods = raw.usdPer1MTokens;
        if (!Array.isArray(periods) || periods.length < 1 || periods.length > 8) throw new Error(`Model ${id}: pricing usdPer1MTokens must be a list of 1 to 8 periods.`);
        pricing.usdPer1MTokens = periods.map((period: unknown, index: number) => {
            assertKnownFields(period, MODEL_PRICE_PERIOD_FIELDS, `config/models.json: model ${id} pricing usdPer1MTokens #${index + 1}`);
            if ((period.input === undefined) !== (period.output === undefined)) throw new Error(`Model ${id}: pricing usdPer1MTokens #${index + 1} needs both input and output, or neither.`);
            const until = period.until === undefined ? undefined : String(period.until);
            if (until !== undefined && !Number.isFinite(Date.parse(until))) throw new Error(`Model ${id}: pricing usdPer1MTokens #${index + 1} until is not a time.`);
            if (until === undefined && index !== periods.length - 1) throw new Error(`Model ${id}: pricing usdPer1MTokens: only the last period has no until.`);
            return { ...(period.input === undefined ? {} : { input: money(period.input, "input"), output: money(period.output, "output") }),
                ...cachePrices(period, `Model ${id}: pricing usdPer1MTokens #${index + 1}`, money),
                ...longPromptPrices(period, `Model ${id}: pricing usdPer1MTokens #${index + 1}`, money), ...(until === undefined ? {} : { until }) };
        });
    }
    if (raw.subscriptionUsdPerMonth !== undefined) pricing.subscriptionUsdPerMonth = usdRange(raw.subscriptionUsdPerMonth, "subscriptionUsdPerMonth", id, money);
    if (raw.usdPerImage !== undefined) pricing.usdPerImage = usdRange(raw.usdPerImage, "usdPerImage", id, money); // v0.8.19.133
    return pricing;
}
/**
 * v0.8.19.52 (cut an image at the largest size each AI model can take): the largest image the model is given,
 * from its maker's documentation (vision-image.ts scales a larger one down whole). maxSide: the longest side in pixels;
 * patchSide and maxPatches: at most maxPatches squares of patchSide pixels cover it; maxBytes: the PNG file's bytes.
 */
export type VisionLimits = { maxSide?: number; patchSide?: number; maxPatches?: number; maxBytes?: number };
const VISION_LIMIT_FIELDS = { maxSide: true, patchSide: true, maxPatches: true, maxBytes: true } satisfies Record<keyof VisionLimits, true>;
function validateVisionLimits(raw: unknown, id: string): VisionLimits {
    assertKnownFields(raw, VISION_LIMIT_FIELDS, `config/models.json: model ${id} visionLimits`);
    const whole = (value: unknown, what: string, min: number, max: number): number => {
        if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) throw new Error(`Model ${id}: visionLimits ${what} must be an integer from ${min} to ${max}.`);
        return value as number;
    };
    const limits: VisionLimits = {};
    if (raw.maxSide !== undefined) limits.maxSide = whole(raw.maxSide, "maxSide", 64, 65535);
    if ((raw.patchSide === undefined) !== (raw.maxPatches === undefined)) throw new Error(`Model ${id}: visionLimits needs both patchSide and maxPatches, or neither.`);
    if (raw.patchSide !== undefined) { limits.patchSide = whole(raw.patchSide, "patchSide", 1, 1024); limits.maxPatches = whole(raw.maxPatches, "maxPatches", 1, 10000000); }
    if (raw.maxBytes !== undefined) limits.maxBytes = whole(raw.maxBytes, "maxBytes", 65536, 1000000000);
    if (!Object.keys(limits).length) throw new Error(`Model ${id}: visionLimits is empty.`);
    return limits;
}

function assertVersionOne(value: unknown, location: string): void {
    if (value !== 1) throw new Error(`${location}: version must be 1.`);
}

export type ReasoningEffort = CapabilityEffort; // T191 (R13): the one list of values, model-capabilities.ts
export type ModelVerbosity = CapabilityVerbosity; // T191 (R13)
export type ModelReasoningConfig = {
    /** Provider/model-specific reasoning switch. Omit when the model does not expose a true on/off control. */
    enabled?: boolean;
    /** Provider/model-specific effort value. The common superset is narrowed locally for models with explicit compatibility rules. */
    effort?: ReasoningEffort;
};


export type ModelConfig = {
    id: string;
    label: string;
    provider: ApiKeyProvider;
    apiModel: string;
    /** One-level auxiliary model reference for internal low-cost cognition. */
    auxModel: string;
    /**
     * T131 (Q55-A): the same provider's model that writes a reply after the Character talked it over in its own mind (the
     * deliberate weight of a reply), one level like auxModel. Absent: the model itself writes it.
     */
    deliberationModel?: string;
    /** Preferred Character Model for new Characters within this provider. First available match wins. */
    defaultCharacterModel?: boolean;
    /** Optional documented context limit; absent uses a conservative local budget, not a provider claim. */
    contextWindowTokens?: number;
    /**
     * v0.8.15.170: the model sees images: a PNG attached to the USER's newest message is given to
     * it (model.ts `images`). Absent: it is not (the Character knows the image by name and size). Only for the providers
     * whose request carries images here (VISION_PROVIDERS); stated per model, never assumed.
     */
    vision?: boolean;
    /** v0.8.19.52: the largest image the model is given (VisionLimits); kept while vision is off. */
    visionLimits?: VisionLimits;
    apiKeyEnv?: string;
    /** v0.8.19.50: the price the AI model pull-downs show (ModelPricing); absent: none shown. */
    pricing?: ModelPricing;
    fallback: string[];
    selectable?: boolean;
    maxTokens?: number;
    /** Optional sampling control. Only providers/models that officially support custom temperature should define it in models.json. */
    temperature?: number;
    /** Common reasoning control translated to each provider's official request shape. */
    reasoning?: ModelReasoningConfig;
    /** Optional GPT 6 Sol response detail; absent preserves the provider default. */
    verbosity?: ModelVerbosity;
    /**
     * T191: the model's own capabilities (DeclaredCapabilities), for a model brought without a release of its own: the screens
     * offer them and the check holds to them, in place of this release's tables. Absent: this release's tables.
     */
    capabilities?: DeclaredCapabilities;
    /** Maximum time with no HTTP/SSE data; reset whenever data arrives. */
    idleTimeoutSeconds?: number;
    /**
     * v0.8.15.139 (DEVELOPMENT-HANDOVER "Embedding model"): the Embedding models this model uses (IDs
     * of embeddingModels), like its auxModel. While it is the Character's AI model, every one of them makes and searches
     * its own vectors; a fallback model never changes them. Absent: the default (embedding-choice.ts); []: none.
     */
    embedding?: string[];
    /**
     * v0.8.15.152 (the speech model on a local LLM too): a local LLM's (provider "local") server, the /v1 URL of an
     * OpenAI-compatible Chat Completions server (Ollama: http://<PC>:11434/v1). A local model without it is not registered
     * (not usable), as a local Embedding model. Only a local model has it.
     * v0.8.19.219 (an OpenAI-compatible router, set with its URL and key in [API keys / local LLM settings]): and a router's
     * model (provider "router"), the router's /v1 URL (https://openrouter.ai/api/v1); without it the model is not registered.
     */
    baseUrl?: string;
    /**
     * v0.8.15.152 (Web search with a local LLM too; SearXNG): the URL of the SearXNG
     * a local LLM searches the Web with (http://<PC>:8888). Without it the local model does not search. Only a local
     * model has it.
     */
    searchUrl?: string;
    /**
     * v0.8.18.11 (the AI model is the whole set: speech, Aux, Embedding and image; with OpenAI the Embedding and the image are OpenAI's, with Gemini Gemini's, with a local LLM local ones): the image model of this AI model (an ID of
     * imageModels; until 0.8.18.10 the card's). Absent: the first image model of the same provider (imageModelOf). There is
     * no "none".
     */
    imageModel?: string;
    /**
     * v0.8.18.12 (image models fall back as speech models do; the order is the default image model, the local image model, then the newest of GPT, Gemini, xAI and Meta; the order is changed with the same UI as the speech models'): the image models
     * tried in turn when the image model fails (IDs of imageModels, each once). Absent: the default order
     * (defaultImageFallback: the local image servers, then the first OpenAI, Google, xAI and Meta image models).
     */
    imageFallback?: string[];
    /**
     * v0.8.18.11 (saved under a new name, a custom model beside the default): an AI model saved under a name of the
     * user's in [Detailed settings] (custom-models.ts); it can be deleted. Its label is unique.
     */
    custom?: true;
};

/** v0.8.15.152: the default name of a local LLM's optional API key (a server that asks for one). */
export const LOCAL_LLM_API_KEY_ENV = "LOCAL_LLM_API_KEY";

/** v0.8.19.219: the providers whose models are called at a URL of their entry (baseUrl): a local LLM and a router's model. */
export const SERVER_URL_PROVIDERS: readonly string[] = ["local", "router"];
/** v0.8.19.219: the environment name of the router's API key (the row "OpenAI-compatible router" of the API keys). */
export const ROUTER_API_KEY_ENV = "ROUTER_API_KEY";

/** v0.8.15.152: whether a model can be called as far as its own entry goes: a local LLM (v0.8.19.219: and a router's model) needs its server URL (baseUrl). */
export function localModelRegistered(model: { provider: string; baseUrl?: unknown }): boolean {
    return !SERVER_URL_PROVIDERS.includes(model.provider) || (typeof model.baseUrl === "string" && model.baseUrl.trim() !== "");
}

/**
 * v0.8.19.31 (the local models' names were "(local)", "(an address)" or nothing (Embedding); one form for every local model,
 * LLM, Embedding or image): "<name> (local:<the address of its URL>)", "(local:n/a)" without a URL, and ", aux" kept for an Aux model
 * ("(local:127.0.0.1, aux)"). The same letters in every language. A name's own last "(local…)" or "(<address>)" is replaced; any other
 * bracket ("(quality)") stays. Only for the screens: models.json keeps its names. The same rule in public/local-label.js.
 */
export function localModelLabel(label: string, baseUrl: unknown): string {
    const url = typeof baseUrl === "string" ? baseUrl.trim() : "";
    let host = "";
    if (url) { try { host = new URL(url).hostname.replace(/^\[|\]$/gu, ""); } catch { host = ""; } }
    const place = host || "n/a";
    let name = String(label ?? "").trim();
    let aux = false;
    const tail = /\s*\(([^()]*)\)\s*$/u.exec(name);
    if (tail) {
        const parts = tail[1]!.split(",").map((part) => part.trim());
        const placeLike = (part: string) => /^local(?::.*)?$/iu.test(part) || part === host || part === "n/a" || /^(?:\d{1,3}\.){3}\d{1,3}$/u.test(part) || /^localhost$/iu.test(part);
        if (parts.length > 0 && placeLike(parts[0]!) && parts.slice(1).every((part) => /^aux$/iu.test(part))) { aux = parts.length > 1; name = name.slice(0, tail.index).trim(); }
    }
    return `${name || label} (local:${place}${aux ? ", aux" : ""})`;
}
/** v0.8.19.31: the name a model is shown by: a local LLM's as localModelLabel, any other as it is. */
export function shownModelLabel(model: { label?: unknown; id?: unknown; provider?: unknown; baseUrl?: unknown }): string {
    const label = typeof model.label === "string" && model.label ? model.label : String(model.id ?? "");
    return model.provider === "local" ? localModelLabel(label, model.baseUrl) : label;
}

/**
 * The kind of an Embedding model. "auto" (v0.8.13.63) is only what the Character uses while the default of its AI model
 * cannot be known yet (no key registered); models.json does not have it any more (v0.8.15.139).
 */
export type LongMemoryEmbeddingProvider = "openai" | "openai-compatible" | "google" | "sparse" | "auto";

export type LongMemoryEmbeddingConfig = {
    /** When false, only Vector Recall / the embedding index stop; local FTS5/trigram Recall continues. */
    enabled: boolean;
    /** Embedding-only backend, independent of the conversation model providers; never falls back automatically. */
    provider: LongMemoryEmbeddingProvider;
    model: string;
    /** Credential for a hosted provider or an authenticated local endpoint; optional for local endpoints. */
    apiKeyEnv?: string;
    /** /v1 base URL for openai / openai-compatible; may point at a local OpenAI-compatible endpoint. */
    baseUrl?: string;
    /** Set only when the provider supports choosing the output dimensions. */
    dimensions?: number;
    /** v0.8.15.142: the similarity floor of this model's recall list (EmbeddingModelEntry.recallFloor). */
    recallFloor?: number;
    /** v0.8.19.74: how long an embedding of this model is waited for, in seconds (EmbeddingModelEntry.timeoutSeconds). */
    timeoutSeconds?: number;
    /** v0.8.19.191: a sparse model also gives its dense vector (EmbeddingModelEntry.dense). */
    dense?: boolean;
    /** v0.8.19.191: that dense vector's recall floor (EmbeddingModelEntry.denseRecallFloor). */
    denseRecallFloor?: number;
    /** T160: the model embeds pictures too (EmbeddingModelEntry.vision). */
    vision?: boolean;
    /** T160: the largest picture the model is given (EmbeddingModelEntry.visionLimits). */
    visionLimits?: VisionLimits;
    /** T162: how a text and a picture are written for the model (EmbeddingModelEntry.inputFormat). */
    inputFormat?: EmbeddingInputFormat;
};

export type SemanticKnowledgeEmbeddingConfig = LongMemoryEmbeddingConfig;

/**
 * v0.8.15.139 (DEVELOPMENT-HANDOVER "Embedding model"): one Embedding model of the list. Its vectors
 * are kept by kind, model and dimensions asked for (v0.8.15.138), so several of one kind can be used together.
 * - size: the number of dimensions of its vectors as the model makes them (shown on the screens);
 * - dimensions: the number asked for (Google Gemini: always; OpenAI and a local server: only when written; a local
 *   model's is changed only by writing models.json, to compare models with the same number);
 * - baseUrl: a local OpenAI-compatible server's /v1 URL; a local model without it is not registered (not usable).
 * - recallFloor (v0.8.15.142, a floor per Embedding model): the similarity a memory or a piece
 *   of knowledge needs to be in this model's recall list (0 to 1; half of it when none reaches it). Absent: 0.22, the
 *   value of the specification (the shipped list writes it for every model). Changed on the screen beside the dimensions.
 */
export type EmbeddingModelEntry = {
    id: string;
    label: string;
    /**
     * v0.8.15.143: "sparse" is a sparse model's server (docs SPARSE-EMBEDDING-API; BGE-M3 sparse). v0.8.22.45: "router" is a
     * model of the OpenAI-style router (its `baseUrl` the router's URL, its `apiKeyEnv` the router's key): asked as an
     * "openai-compatible" one is (embedding-choice.ts embeddingConfigOf), and not a server the user runs.
     */
    provider: "openai" | "google" | "openai-compatible" | "sparse" | "router";
    model: string;
    size?: number;
    dimensions?: number;
    baseUrl?: string;
    apiKeyEnv?: string;
    recallFloor?: number;
    /** v0.8.19.53: US dollars per 1M tokens (input; output 0), for LLM Activity's usage CSV (ModelPricing; absent: none). */
    pricing?: ModelPricing;
    /**
     * v0.8.19.74 (the Embedding model's detailed settings had no time-out): how long one embedding of this model is
     * waited for, a whole number of seconds of 1 or more (absent: EMBEDDING_TIMEOUT_SECONDS, the 5 minutes of v0.8.15.129).
     */
    timeoutSeconds?: number;
    /**
     * v0.8.19.191 (BGE-M3 makes its dense vector in the same computation as its weights): a sparse model whose server also
     * gives its dense vector; both are kept in one row and recalled as two lists (sparse-embedding.ts). Written true or
     * false (an update adds a key the release ships only when it is absent, so a choice of false is kept).
     */
    dense?: boolean;
    /** v0.8.19.191: the recall floor of that dense vector's list (0 to 1; absent: 0.22, as an Embedding model's). */
    denseRecallFloor?: number;
    /**
     * T160 (the chat's pictures recalled by what they show): the model puts a picture (PNG) into the same space as a text, so the
     * pictures the Character remembers are given vectors of it (picture-vectors.ts). Written true by the shipped list for a model
     * whose provider says it takes images (as `vision` of an AI model); absent: text only.
     */
    vision?: boolean;
    /**
     * T160: the largest picture the model is given, as an AI model's `visionLimits` (vision-image.ts; a Google model is held to
     * maxBytes only, past which the request itself fails: limitsFor). Only with `vision` true.
     */
    visionLimits?: VisionLimits;
    /**
     * T162 (the chat's pictures recalled with a local model too): how a text and a picture are written for an `openai-compatible`
     * model that needs its own form. "qwen3-vl-embedding": Qwen3-VL-Embedding run by llama.cpp's llama-server, which puts what it is
     * given into the model as it is; each text and each picture is written in the model's chat form with its instruction
     * (embedding-client.ts qwenVlEmbeddingInput). Absent: a text is sent as it is.
     */
    inputFormat?: EmbeddingInputFormat;
};
/** T162: the forms an Embedding model's input can be written in (EmbeddingModelEntry.inputFormat). */
export const EMBEDDING_INPUT_FORMATS = ["qwen3-vl-embedding"] as const;
export type EmbeddingInputFormat = typeof EMBEDDING_INPUT_FORMATS[number];
/** v0.8.19.74: an Embedding model's time-out when its entry has none (embedding-client.ts EMBEDDING_TIMEOUT_MS). */
export const EMBEDDING_TIMEOUT_SECONDS = 300;

/**
 * v0.8.15.171: an image-generation model a Character may draw with (v0.8.18.11: its AI model's `imageModel`;
 * image-edit.ts `[[image name.png generate]]`). Apart from the conversation models: no fallback, no aux.
 * - provider: "openai" (POST {baseUrl}/v1/images/generations; the default base URL is OpenAI's), "xai" (the same shape at
 *   x.ai), "google" (Gemini generateContent with an image response), "local" (an OpenAI-compatible
 *   /v1/images/generations on the user's own server: baseUrl required; LocalServers' image server), "router" (v0.8.22.48:
 *   an image model of the OpenAI-style router, asked as OpenAI's are at the router's URL, baseUrl, with the router's key),
 *   "meta" (T152: Muse Image 2, asked as OpenAI's are at Meta's api.meta.ai with META_API_KEY);
 * - size: "WxH" asked for (the default 1024x1024; each side 64 to 2048; v0.8.19.77: within bestSize when it is set);
 * - bestSize: v0.8.19.77 (the largest a model draws is the size it is best at), a local server only: "WxH", the
 *   size its model is best at, as the image server says it (servers/local model-catalog.js, from each model's official
 *   documentation); `size` is at most its area (each side 64 to MAX_BEST_IMAGE_SIDE). Absent: each side 64 to 2048.
 * - timeoutSeconds: how long one image may take (v0.8.19.64: the default 1800; a local server 7200; 1 or more, no upper bound;
 *   a longer wait than a timer's TIMER_MAX_SECONDS is kept as set and waited for that long);
 * - referenceStrength: v0.8.19.14 (the reference image's strength set in the image model's Details), a local server only:
 *   how much of the first reference image is drawn again when the model draws over it (img2img; above 0, at most 1; absent: the
 *   image server's own, 0.7). The cloud APIs and the models stable-diffusion.cpp edits from reference images take no strength.
 * - promptStyle: v0.8.19.116, how the model reads the prompt (IMAGE_PROMPT_STYLES: "danbooru-tags", English Danbooru tags;
 *   "tags-and-text", tags and plain sentences), as servers/local's image server says it for a catalogue model; the Character
 *   is told it with its image model (image-edit.ts). Absent: plain sentences, as before.
 * - moderation: T155, how strictly the service filters the prompt and the picture, for the services whose Images API
 *   documents it (IMAGE_MODERATION_PROVIDERS: OpenAI's GPT Image models take "auto", the standard filtering, or "low", less
 *   restrictive filtering; Meta's take it on the models it enables it for). Sent as it is; absent: not sent (the service's own, "auto").
 */
export type ImageModelEntry = {
    id: string;
    label: string;
    provider: "openai" | "google" | "xai" | "meta" | "local" | "router";
    model: string;
    apiKeyEnv?: string;
    baseUrl?: string;
    size?: string;
    /** v0.8.19.77: the size a local server's model is best at ("WxH"; size within its area). */
    bestSize?: string;
    timeoutSeconds?: number;
    referenceStrength?: number;
    /** v0.8.19.70: how a local image server is asked to draw (ImageDrawingSettings; absent: the image server's own). */
    drawing?: ImageDrawingSettings;
    /** v0.8.19.53: US dollars per 1M tokens (text in, picture out), for LLM Activity's usage CSV (ModelPricing; absent: none). */
    pricing?: ModelPricing;
    /** v0.8.19.116: how the model reads the prompt (IMAGE_PROMPT_STYLES; absent: plain sentences). */
    promptStyle?: ImagePromptStyle;
    /**
     * v0.8.22.64: what the USER wrote of when to use it ("for anime-style pictures", "for photographs"); a Character chooses
     * among its image models by it (by the name when there is none). One line, at most IMAGE_MODEL_COMMENT_MAX characters.
     */
    comment?: string;
    /** T155: the service's filtering asked for ("auto" or "low"; absent: not sent). */
    moderation?: ImageModeration;
};
/** T155: the filtering an Images API takes (`moderation`), and the services whose documentation gives it. */
export const IMAGE_MODERATIONS = ["auto", "low"] as const;
export type ImageModeration = typeof IMAGE_MODERATIONS[number];
const IMAGE_MODERATION_PROVIDERS: ReadonlyArray<ImageModelEntry["provider"]> = ["openai", "meta"];
export const IMAGE_MODEL_PROVIDERS = ["openai", "google", "xai", "meta", "local", "router"] as const; // v0.8.22.48: a router's image model; T152: Meta's
/** v0.8.19.116: the prompt styles an image model may read (servers/local model-catalog.js PROMPT_STYLES). */
export const IMAGE_PROMPT_STYLES = ["danbooru-tags", "tags-and-text"] as const;
export type ImagePromptStyle = typeof IMAGE_PROMPT_STYLES[number];
/** v0.8.19.116: `{ promptStyle }` for a known prompt style, else nothing (an image server's answer, the screen's entry). */
export function promptStyleField(value: unknown): { promptStyle?: ImagePromptStyle } {
    return typeof value === "string" && (IMAGE_PROMPT_STYLES as readonly string[]).includes(value) ? { promptStyle: value as ImagePromptStyle } : {};
}
/**
 * v0.8.22.64: the longest comment of an image model: it is in the prompt of every utterance of a Character that draws (R15),
 * once for each of its image models.
 */
export const IMAGE_MODEL_COMMENT_MAX = 200;
/** v0.8.22.64: `{ comment }` of a text as written (trimmed; "" is none), or why it is not one: one line, at most IMAGE_MODEL_COMMENT_MAX characters. */
export function imageModelCommentOf(value: unknown, location: string): { comment?: string } {
    if (value === undefined) return {};
    if (typeof value !== "string" || /[\r\n]/u.test(value) || [...value.trim()].length > IMAGE_MODEL_COMMENT_MAX) throw new Error(`${location}: comment must be one line of at most ${IMAGE_MODEL_COMMENT_MAX} characters.`);
    const comment = value.trim();
    return comment ? { comment } : {};
}
/** v0.8.19.116: models.json's promptStyle: absent, or a known prompt style. */
function checkedPromptStyle(value: unknown, location: string): { promptStyle?: ImagePromptStyle } {
    if (value === undefined) return {};
    const field = promptStyleField(value);
    if (!field.promptStyle) throw new Error(`${location}: promptStyle must be one of ${IMAGE_PROMPT_STYLES.join(", ")}.`);
    return field;
}
/** T155: models.json's moderation: absent, or one the Images API takes, for a service whose documentation gives it. */
function checkedModeration(value: unknown, provider: ImageModelEntry["provider"], location: string): { moderation?: ImageModeration } {
    if (value === undefined) return {};
    if (!(IMAGE_MODERATIONS as readonly unknown[]).includes(value)) throw new Error(`${location}: moderation must be one of ${IMAGE_MODERATIONS.join(", ")}.`);
    if (!IMAGE_MODERATION_PROVIDERS.includes(provider)) throw new Error(`${location}: moderation is taken only by ${IMAGE_MODERATION_PROVIDERS.join(", ")} image models.`);
    return { moderation: value as ImageModeration };
}
/** v0.8.19.77: the longest side a model's best size allows (FLUX 3 Image Klein's native 4K; servers/local image-server.js MAX_BEST_SIDE). */
export const MAX_BEST_IMAGE_SIDE = 4096;
/**
 * v0.8.19.77: whether a picture of width × height may be asked of an image model: within `bestSize` (its area; each side 64 to
 * MAX_BEST_IMAGE_SIDE) when the model's best size is known, else each side 64 to 2048.
 */
export function imageSizeFits(width: number, height: number, bestSize?: string): boolean {
    const best = bestSize ? /^(\d{2,4})x(\d{2,4})$/u.exec(bestSize) : null;
    const sides = (max: number) => [width, height].every((side) => Number.isInteger(side) && side >= 64 && side <= max);
    return best ? sides(MAX_BEST_IMAGE_SIDE) && width * height <= Number(best[1]) * Number(best[2]) : sides(2048);
}
/**
 * v0.8.19.70 (a Character's drawing is set in the AI model's [Detailed settings]): how a local image server is asked to draw, each field optional
 * (absent: the image server's own): steps (1 to MAX_IMAGE_STEPS), cfgScale (0 to MAX_CFG_SCALE), seed (a whole number, 0 or more; absent:
 * a new one each time) and negativePrompt (what not to draw; v0.8.23.4: of any length, was at most 4000 characters).
 */
export type ImageDrawingSettings = { steps?: number; cfgScale?: number; seed?: number; negativePrompt?: string };
export const MAX_IMAGE_STEPS = 150;
export const MAX_CFG_SCALE = 30;
/**
 * v0.8.23.4 (out of imageDrawingSettingsOf, by field): each field's value checked, in this order (a mistake throws an Error naming it);
 * undefined: nothing kept. The negative prompt is of any length (v0.8.23.4, T87; was at most 4000 characters).
 */
const DRAWING_FIELDS: Readonly<Record<keyof ImageDrawingSettings, (value: unknown, location: string) => number | string | undefined>> = {
    steps: (value, location) => {
        const steps = Number(value);
        if (!(Number.isInteger(steps) && steps >= 1 && steps <= MAX_IMAGE_STEPS)) throw new Error(`${location}: drawing.steps must be a whole number from 1 to ${MAX_IMAGE_STEPS}.`);
        return steps;
    },
    cfgScale: (value, location) => {
        const scale = Number(value);
        if (!(Number.isFinite(scale) && scale >= 0 && scale <= MAX_CFG_SCALE)) throw new Error(`${location}: drawing.cfgScale must be a number from 0 to ${MAX_CFG_SCALE}.`);
        return scale;
    },
    seed: (value, location) => {
        const seed = Number(value);
        if (!(Number.isSafeInteger(seed) && seed >= 0)) throw new Error(`${location}: drawing.seed must be a whole number, 0 or more (empty: a new one each time).`);
        return seed;
    },
    negativePrompt: (value, location) => {
        if (typeof value !== "string") throw new Error(`${location}: drawing.negativePrompt must be text.`);
        return value.trim() || undefined;
    },
};
/** v0.8.19.70: the settings checked (an empty string or null is "not set"); undefined when none is set; a mistake throws an Error naming it. */
export function imageDrawingSettingsOf(raw: unknown, location: string): ImageDrawingSettings | undefined {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== "object" || Array.isArray(raw)) throw new Error(`${location}: drawing must be an object.`);
    const value = raw as Record<string, unknown>;
    for (const key of Object.keys(value)) if (!Object.hasOwn(DRAWING_FIELDS, key)) throw new Error(`${location}: drawing has an unknown field '${key}'.`);
    const out: Record<string, number | string> = {};
    for (const [key, check] of Object.entries(DRAWING_FIELDS)) {
        if (value[key] === undefined || value[key] === null || value[key] === "") continue;
        const checked = check(value[key], location);
        if (checked !== undefined) out[key] = checked;
    }
    return Object.keys(out).length ? out as ImageDrawingSettings : undefined;
}
export const DEFAULT_IMAGE_SIZE = "1024x1024";
// v0.8.19.64 (pictures finished right after the time-out were lost; 1800 s is not enough): 1800 s and 7200 s (were 300 and 600)
export const DEFAULT_IMAGE_TIMEOUT_SECONDS = 1800;
export const DEFAULT_LOCAL_IMAGE_TIMEOUT_SECONDS = 7200;
/** v0.8.19.63 (no 30-minute limit): the longest a timer can wait (2^31 - 1 ms, about 24.8 days); a longer one fires at once. */
export const MAX_IMAGE_TIMEOUT_SECONDS = 2147483;
/** v0.8.19.64: the longest a timer waits (2^31-1 ms); a longer time-out is kept as set and waited for this long. */
export const TIMER_MAX_SECONDS = 2147483;
export function timerSeconds(seconds: number): number { return Math.min(Math.max(seconds, 1), TIMER_MAX_SECONDS); }

/** config/models.json: every LLM / embedding setting. */
export type ModelsFile = {
    version: 1;
    /** Providers explicitly bypassed without waiting for network timeout. */
    disabledProviders?: ApiKeyProvider[];
    /** v0.8.15.139: the Embedding models (each AI model names the ones it uses: ModelConfig.embedding). */
    embeddingModels: EmbeddingModelEntry[];
    /** v0.8.15.171: the image-generation models (absent: none; v0.8.18.11: an AI model names one by `imageModel`). */
    imageModels?: ImageModelEntry[];
    models: ModelConfig[];
};

const IMAGE_MODEL_FIELDS = { id: true, label: true, provider: true, model: true, apiKeyEnv: true, baseUrl: true, size: true, bestSize: true /* v0.8.19.77 */, timeoutSeconds: true, referenceStrength: true, pricing: true /* v0.8.19.53 */, drawing: true /* v0.8.19.70 */, promptStyle: true /* v0.8.19.116 */, comment: true /* v0.8.22.64 */, moderation: true /* T155 */ } satisfies Record<keyof ImageModelEntry, true>;
const MODELS_FILE_FIELDS = {
    version: true, disabledProviders: true, embeddingModels: true, imageModels: true, models: true, // imageModels: v0.8.15.171
} satisfies Record<keyof ModelsFile, true>;
export const MODEL_FIELDS = {
    id: true, label: true, provider: true, apiModel: true, auxModel: true, deliberationModel: true /* T131 */, defaultCharacterModel: true,
    contextWindowTokens: true, vision: true, apiKeyEnv: true, fallback: true, selectable: true, maxTokens: true,
    temperature: true, reasoning: true, verbosity: true, idleTimeoutSeconds: true, embedding: true, baseUrl: true, searchUrl: true,
    imageModel: true, custom: true, // v0.8.18.11
    imageFallback: true, // v0.8.18.12
    pricing: true, // v0.8.19.50
    visionLimits: true, // v0.8.19.52
    capabilities: true, // T191
} satisfies Record<keyof ModelConfig, true>;
/** v0.8.15.170: the providers whose requests carry images (model.ts). v0.8.22.79: Sakana and Meta too (every provider now). */
export const VISION_PROVIDERS: readonly ApiKeyProvider[] = ["anthropic", "openai", "google", "xai", "sakana", "meta", "mistral", "deepseek", "moonshot", "local", "router"]; // v0.8.19.219: router; T171: Mistral (Chat Completions image_url)
const MODEL_REASONING_FIELDS = { enabled: true, effort: true } satisfies Record<keyof ModelReasoningConfig, true>;
const EMBEDDING_MODEL_FIELDS = { id: true, label: true, provider: true, model: true, size: true, dimensions: true, baseUrl: true, apiKeyEnv: true, recallFloor: true, pricing: true /* v0.8.19.53 */, timeoutSeconds: true /* v0.8.19.74 */, dense: true, denseRecallFloor: true /* v0.8.19.191 */, vision: true /* T160 */, visionLimits: true /* T160 */, inputFormat: true /* T162 */ } satisfies Record<keyof EmbeddingModelEntry, true>;
const EMBEDDING_ENTRY_PROVIDERS = ["openai", "google", "openai-compatible", "sparse", "router"] as const; // v0.8.22.45: router

function validateModelId(id: string): void {
    if (!/^[A-Za-z0-9._-]{1,80}$/u.test(id)) {
        throw new Error("Model IDs must be 1-80 characters of letters, digits, '.', '_' or '-'.");
    }
}


/**
 * v0.8.19.166 (the complexity review: one function a version; the second): one AI model of config/models.json, checked in the
 * order of its parts as before — who it is (ID, name, provider, API model, key), its local server's URLs, its fallback, its limits
 * (tokens, temperature, reasoning, idle time, context), what it sees (vision) and costs, its Embedding and its image models —
 * then the model's entry in the order it is written.
 */
type RawModel = ModelsFile["models"][number];
type ModelCheck = { ids: Set<string>; embeddingIds: Set<string>; imageModels: ReturnType<typeof validateImageModels> | undefined };
const MODEL_PROVIDERS = ["anthropic", "google", "sakana", "openai", "meta", "xai", "mistral", "deepseek", "moonshot", "local", "router"] as const; // v0.8.19.219: router; T171: Mistral
const API_KEY_ENV = /^[A-Z][A-Z0-9_]{1,79}$/u;

/**
 * The model's ID (once in the file), name, provider, API model, its aux model's ID, and the environment name of its key (modelKeyEnv).
 * T191 (R24: 16, by its parts): the ID, then what names the model (modelNaming), in the order checked before.
 */
function modelIdentity(raw: RawModel, index: number, ids: Set<string>) {
    const id = String(raw?.id ?? "").trim();
    assertKnownFields(raw, MODEL_FIELDS, `config/models.json: model ${id || `#${index + 1}`}`);
    const label = String(raw.label ?? "").trim();
    const provider = raw.provider;
    const apiModel = String(raw.apiModel ?? "").trim();
    const auxModel = String(raw.auxModel ?? "").trim();
    const defaultCharacterModel = raw.defaultCharacterModel;
    validateModelId(id);
    if (ids.has(id)) throw new Error(`models.json contains a duplicate ID: ${id}`);
    ids.add(id);
    modelNaming(id, label, provider, apiModel, auxModel, defaultCharacterModel);
    return { id, label, provider, apiModel, auxModel, defaultCharacterModel, apiKeyEnv: modelKeyEnv(raw, id) };
}
/** T191 (R24): the model's name, provider, API model, aux model's ID and defaultCharacterModel as written; a mistake throws. */
function modelNaming(id: string, label: string, provider: RawModel["provider"], apiModel: string, auxModel: string, defaultCharacterModel: unknown): void {
    if (!label || label.length > 120) throw new Error(`Model ${id}: label is invalid.`);
    if (!MODEL_PROVIDERS.includes(provider)) throw new Error(`Model ${id}: provider is invalid.`);
    if (!apiModel || apiModel.length > 160) throw new Error(`Model ${id}: apiModel is invalid.`);
    if (!auxModel) throw new Error(`Model ${id}: auxModel is invalid.`);
    validateModelId(auxModel);
    if (defaultCharacterModel !== undefined && typeof defaultCharacterModel !== "boolean") {
        throw new Error(`Model ${id}: defaultCharacterModel is invalid.`);
    }
}

/** The environment name of the model's API key; v0.8.15.152: optional for a local LLM too (LOCAL_LLM_API_KEY when left out). */
function modelKeyEnv(raw: RawModel, id: string): string {
    const apiKeyEnv = String(raw.apiKeyEnv ?? "").trim();
    const keyOptional = raw.provider === "sakana" || raw.provider === "local";
    if ((!keyOptional || apiKeyEnv) && !API_KEY_ENV.test(apiKeyEnv)) throw new Error(`Model ${id}: apiKeyEnv is invalid.`);
    return apiKeyEnv;
}

/** v0.8.19.219: the providers that may have each server URL (a router's model: its baseUrl only; it searches as the router's model does). */
const URL_FIELD_PROVIDERS: Record<"baseUrl" | "searchUrl", readonly string[]> = { baseUrl: SERVER_URL_PROVIDERS, searchUrl: ["local"] };
/**
 * v0.8.22.63: whether the text of a URL has a query or a fragment: any "?" or "#" (one with nothing after it too: the URL keeps the
 * mark, while URL's search and hash are ""). Every URL that may have neither is looked at with this (a model's server URL, a
 * router's URL, a Misskey server, a Character's address).
 */
export function urlHasQueryOrFragment(text: string): boolean { return /[?#]/u.test(text); }
/** A local LLM's server URL (baseUrl or searchUrl): http or https, no user, query or fragment; only for provider local (v0.8.19.219: baseUrl for router too). */
function modelServerUrl(raw: RawModel, id: string, name: "baseUrl" | "searchUrl"): string | undefined {
    const value = raw[name] === undefined ? "" : String(raw[name]).trim().replace(/\/+$/u, "");
    if (!value) return undefined;
    if (!URL_FIELD_PROVIDERS[name].includes(raw.provider)) throw new Error(`Model ${id}: ${name} is not for provider ${raw.provider} (${URL_FIELD_PROVIDERS[name].join(", ")}).`);
    let parsed: URL;
    try { parsed = new URL(value); } catch { throw new Error(`Model ${id}: ${name} is not a URL.`); }
    if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.username || parsed.password || urlHasQueryOrFragment(value)) {
        throw new Error(`Model ${id}: ${name} must be an http or https URL without a user, a query or a fragment.`);
    }
    return value;
}

/**
 * The fallback: an explicit one-level ordered list; a listed fallback model's own fallback block is not expanded recursively.
 * v0.8.15.12: kept as written, repeats included. A model written again is tried again (Gemini can fail three times and answer on
 * the fourth or fifth try).
 */
function modelFallback(raw: RawModel, id: string): string[] {
    if (!Array.isArray(raw.fallback)) throw new Error(`Model ${id}: fallback must be an array.`);
    return raw.fallback.map((value) => String(value).trim()).filter(Boolean);
}

const DECLARED_CAPABILITY_FIELDS = { reasoningEnabled: true, efforts: true, effortsWhenDisabled: true, effortsWhenEnabled: true, temperature: true, verbosity: true } satisfies Record<keyof DeclaredCapabilities, true>;
/** T191: a list of the entry's capabilities: an array of different values, each one of `allowed`. */
function capabilityList<T>(value: unknown, allowed: readonly T[], where: string): T[] {
    if (!Array.isArray(value) || value.some((item) => !allowed.includes(item as T)) || new Set(value).size !== value.length) {
        throw new Error(`${where} must be an array of different values of: ${allowed.join(", ")}.`);
    }
    return value as T[];
}
/** T191: efforts allowed only with reasoning.enabled false or true (absent: the same as efforts), some of efforts. */
function effortsWhen(value: unknown, efforts: readonly CapabilityEffort[], where: string): CapabilityEffort[] | undefined {
    return value === undefined ? undefined : capabilityList(value, efforts, where);
}
/**
 * T191: the model's own capabilities (ModelConfig.capabilities) as written: every field but effortsWhen… is written; a setting the
 * provider's request does not send (DECLARABLE_SETTINGS) is refused, and so is any for a local LLM or a router's model. A mistake throws.
 */
export function declaredCapabilitiesOf(raw: unknown, id: string, provider: ApiKeyProvider): DeclaredCapabilities | undefined {
    if (raw === undefined) return undefined;
    const where = `Model ${id}: capabilities`;
    const sends = DECLARABLE_SETTINGS[provider];
    if (!sends) throw new Error(`${where} are not for provider ${provider} (its rules are this release's own).`);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`${where} must be an object.`);
    assertKnownFields(raw, DECLARED_CAPABILITY_FIELDS, `config/models.json: model ${id} capabilities`);
    const value = raw as Record<string, unknown>;
    const efforts = capabilityList(value.efforts, CAPABILITY_EFFORTS, `${where}.efforts`);
    return {
        reasoningEnabled: capabilityList(value.reasoningEnabled, sends.reasoningEnabled ? [true, false] : [], `${where}.reasoningEnabled`),
        efforts,
        ...optionalEfforts(value, efforts, where),
        temperature: capabilityFlag(value.temperature, sends.temperature, `${where}.temperature`),
        verbosity: capabilityList(value.verbosity, sends.verbosity ? CAPABILITY_VERBOSITIES : [], `${where}.verbosity`),
    };
}
/** T191: effortsWhenDisabled and effortsWhenEnabled, those written. */
function optionalEfforts(value: Record<string, unknown>, efforts: readonly CapabilityEffort[], where: string): Pick<DeclaredCapabilities, "effortsWhenDisabled" | "effortsWhenEnabled"> {
    const disabled = effortsWhen(value.effortsWhenDisabled, efforts, `${where}.effortsWhenDisabled`);
    const enabled = effortsWhen(value.effortsWhenEnabled, efforts, `${where}.effortsWhenEnabled`);
    return { ...(disabled ? { effortsWhenDisabled: disabled } : {}), ...(enabled ? { effortsWhenEnabled: enabled } : {}) };
}
/** T191: temperature, true or false; true only for a provider whose request sends it. */
function capabilityFlag(value: unknown, sent: boolean, where: string): boolean {
    if (typeof value !== "boolean") throw new Error(`${where} must be true or false.`);
    if (value && !sent) throw new Error(`${where} cannot be true: this provider's request does not send temperature.`);
    return value;
}

/** The reasoning: enabled and effort, each optional (neither given: no reasoning block). */
function modelReasoning(raw: RawModel, id: string): ModelReasoningConfig | undefined {
    const reasoningRaw = raw.reasoning;
    if (reasoningRaw === undefined) return undefined;
    assertKnownFields(reasoningRaw, MODEL_REASONING_FIELDS, `config/models.json: model ${id} reasoning`);
    const enabled = reasoningRaw.enabled;
    if (enabled !== undefined && typeof enabled !== "boolean") throw new Error(`Model ${id}: reasoning.enabled is invalid.`);
    const effort = reasoningRaw.effort;
    if (effort !== undefined && !CAPABILITY_EFFORTS.includes(effort)) throw new Error(`Model ${id}: reasoning.effort is invalid.`);
    const reasoning = { ...(enabled === undefined ? {} : { enabled }), ...(effort === undefined ? {} : { effort }) };
    return Object.keys(reasoning).length === 0 ? undefined : reasoning;
}

/** The limits of a call: tokens to write, temperature, reasoning (checked with the provider and model), idle time, context. */
/**
 * v0.8.22.94 (T80, R13: the one margin): what a model's context keeps beside its answer for the prompt's own margin
 * (independent-character-source cognition-context.ts cognitionInputBudget). A model whose answer and this fill its context has no
 * room left for the input.
 */
export const INPUT_MARGIN_TOKENS = 1024;
/**
 * v0.8.22.94 (T80, R14: what writes models.json writes what it reads): the answer's limit of a model written with a context that
 * `wanted` would fill: a quarter of the context (512 at least); `wanted` when it leaves room for the input or no context is stated.
 */
export function maxTokensWithin(wanted: number, contextWindowTokens: number | undefined): number {
    if (contextWindowTokens === undefined || wanted + INPUT_MARGIN_TOKENS < contextWindowTokens) return wanted;
    return Math.max(512, Math.floor(contextWindowTokens / 4));
}
function modelLimits(raw: RawModel, id: string, provider: RawModel["provider"], apiModel: string) {
    const maxTokens = raw.maxTokens === undefined ? 8192 : Number(raw.maxTokens);
    if (!Number.isInteger(maxTokens) || maxTokens < 512 || maxTokens > 131072) {
        throw new Error(`Model ${id}: maxTokens is invalid.`);
    }
    const temperature = raw.temperature === undefined ? undefined : Number(raw.temperature);
    if (temperature !== undefined && (!Number.isFinite(temperature) || temperature < 0 || temperature > 2)) {
        throw new Error(`Model ${id}: temperature must be between 0 and 2.`);
    }
    const reasoning = modelReasoning(raw, id);
    const verbosity = raw.verbosity;
    const capabilities = declaredCapabilitiesOf(raw.capabilities, id, provider); // T191
    validateModelGenerationParameters({ provider, apiModel, reasoning, temperature, verbosity, capabilities });
    // v0.8.19.64: not set 900 s (was 180), up to the timers' 2147483 s (was 1800)
    const idleTimeoutSeconds = raw.idleTimeoutSeconds === undefined ? 900 : Number(raw.idleTimeoutSeconds);
    if (!Number.isSafeInteger(idleTimeoutSeconds) || idleTimeoutSeconds < 1) {
        throw new Error(`Model ${id}: idleTimeoutSeconds must be a whole number of seconds, 1 or more.`);
    }
    return { maxTokens, temperature, reasoning, verbosity, capabilities, idleTimeoutSeconds, contextWindowTokens: contextWindowOf(raw, id, maxTokens) };
}
/**
 * v0.8.22.94 (R24: modelLimits, 19, by its parts): the model's context, when it states one; one its answer fills (with
 * INPUT_MARGIN_TOKENS) is refused (T80: a fallback of a 32,768-token context with an answer of 32,768 had no input budget, and
 * the Character spoke from its latest message only).
 */
function contextWindowOf(raw: RawModel, id: string, maxTokens: number): number | undefined {
    const contextWindowTokens = raw.contextWindowTokens;
    if (contextWindowTokens === undefined) return undefined;
    if (!Number.isInteger(contextWindowTokens) || contextWindowTokens < 2048 || contextWindowTokens > 2000000) throw new Error("contextWindowTokens is invalid.");
    if (maxTokens + INPUT_MARGIN_TOKENS >= contextWindowTokens) {
        throw new Error(`Model ${id}: maxTokens (${maxTokens}) and ${INPUT_MARGIN_TOKENS} more fill contextWindowTokens (${contextWindowTokens}): no room is left for the input. Lower maxTokens.`);
    }
    return contextWindowTokens;
}

/** v0.8.15.170: vision is true or absent, only where the request can carry an image; its limits (v0.8.19.52); the prices (v0.8.19.50). */
function modelVisionAndPricing(raw: RawModel, id: string, provider: RawModel["provider"]) {
    if (raw.vision !== undefined && raw.vision !== true) throw new Error(`Model ${id}: vision must be true or absent.`);
    if (raw.vision === true && !VISION_PROVIDERS.includes(provider)) throw new Error(`Model ${id}: vision is not available for provider ${provider} (${VISION_PROVIDERS.join(", ")}).`);
    const visionLimits = raw.visionLimits === undefined ? undefined : validateVisionLimits(raw.visionLimits, id);
    const pricing = raw.pricing === undefined ? undefined : validatePricing(raw.pricing, id);
    return { vision: raw.vision === true, visionLimits, pricing };
}

/** A list of IDs, each known and named once (embedding: of embeddingModels; imageFallback: of imageModels). */
function knownIdList(value: unknown, id: string, name: string, list: string, known: (entry: string) => boolean): string[] | undefined {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) throw new Error(`Model ${id}: ${name} must be an array of IDs of ${list}.`);
    const entries = value.map((item) => String(item).trim());
    for (const [at, entry] of entries.entries()) {
        if (!known(entry)) throw new Error(`Model ${id}: ${name} ${entry || "(empty)"} is not in ${list}.`);
        if (entries.indexOf(entry) !== at) throw new Error(`Model ${id}: ${name} names ${entry} more than once.`);
    }
    return entries;
}

/** v0.8.18.11: the image model of the set, a custom AI model; v0.8.18.12: the image models tried after it, each once. */
function modelImages(raw: RawModel, id: string, imageModels: ModelCheck["imageModels"]) {
    const isImageModel = (entry: string) => (imageModels ?? []).some((model) => model.id === entry);
    const imageModel = raw.imageModel === undefined ? undefined : String(raw.imageModel).trim();
    if (imageModel !== undefined && !isImageModel(imageModel)) throw new Error(`Model ${id}: imageModel ${imageModel || "(empty)"} is not in imageModels.`);
    if (raw.custom !== undefined && raw.custom !== true) throw new Error(`Model ${id}: custom must be true or absent.`);
    const imageFallback = knownIdList(raw.imageFallback, id, "imageFallback", "imageModels", isImageModel);
    return { imageModel, imageFallback };
}

type ModelParts = ReturnType<typeof modelIdentity> & ReturnType<typeof modelLimits> & ReturnType<typeof modelVisionAndPricing>
    & ReturnType<typeof modelImages> & { fallback: string[]; embedding: string[] | undefined; baseUrl: string | undefined; searchUrl: string | undefined; deliberationModel: string | undefined };

/** T131: the ID of the model's deliberation model as written (undefined: none written; the model itself writes it). */
function modelDeliberation(raw: RawModel, id: string): string | undefined {
    if (raw.deliberationModel === undefined) return undefined;
    const deliberationModel = String(raw.deliberationModel).trim();
    if (!deliberationModel) throw new Error(`Model ${id}: deliberationModel is invalid.`);
    validateModelId(deliberationModel);
    return deliberationModel;
}

/** One AI model of the file, checked part by part (see above). */
function validateModelEntry(raw: RawModel, index: number, check: ModelCheck): ModelConfig {
    const who = modelIdentity(raw, index, check.ids);
    const baseUrl = modelServerUrl(raw, who.id, "baseUrl"), searchUrl = modelServerUrl(raw, who.id, "searchUrl");
    const fallback = modelFallback(raw, who.id);
    const limits = modelLimits(raw, who.id, who.provider, who.apiModel);
    const sees = modelVisionAndPricing(raw, who.id, who.provider);
    const embedding = knownIdList(raw.embedding, who.id, "embedding", "embeddingModels", (entry) => check.embeddingIds.has(entry));
    const images = modelImages(raw, who.id, check.imageModels);
    const deliberationModel = modelDeliberation(raw, who.id); // T131
    return modelEntry(raw, { ...who, ...limits, ...sees, ...images, fallback, embedding, baseUrl, searchUrl, deliberationModel });
}

/** The model's entry, its fields in the order they are written (the fields not given are left out). */
// T131 (R24: 17 with deliberationModel): what it sees and costs, and its own settings, each a part of their own, in the same order.
function modelEntry(raw: RawModel, m: ModelParts): ModelConfig {
    return {
        id: m.id,
        label: m.label,
        provider: m.provider,
        ...modelSightAndPrice(m),
        apiModel: m.apiModel,
        auxModel: m.auxModel,
        ...(m.deliberationModel === undefined ? {} : { deliberationModel: m.deliberationModel }), // T131
        ...(m.defaultCharacterModel === undefined ? {} : { defaultCharacterModel: m.defaultCharacterModel }),
        ...(m.apiKeyEnv ? { apiKeyEnv: m.apiKeyEnv } : {}),
        fallback: m.fallback,
        selectable: raw.selectable !== false,
        maxTokens: m.maxTokens,
        idleTimeoutSeconds: m.idleTimeoutSeconds,
        ...modelOwnSettings(raw, m),
    } satisfies ModelConfig;
}
/** The entry's context window, vision and price (those given). */
function modelSightAndPrice(m: ModelParts): Pick<ModelConfig, "contextWindowTokens" | "vision" | "visionLimits" | "pricing"> {
    return {
        ...(m.contextWindowTokens === undefined ? {} : { contextWindowTokens: m.contextWindowTokens }),
        ...(m.vision ? { vision: true } : {}),
        ...(m.visionLimits ? { visionLimits: m.visionLimits } : {}), // v0.8.19.52
        ...(m.pricing ? { pricing: m.pricing } : {}), // v0.8.19.50
    };
}
/** The entry's own settings after its limits: sampling, reasoning, its Embedding, its servers, its image models, custom (those given). */
function modelOwnSettings(raw: RawModel, m: ModelParts): Partial<ModelConfig> {
    return {
        ...(m.temperature === undefined ? {} : { temperature: m.temperature }),
        ...(m.reasoning ? { reasoning: m.reasoning } : {}),
        ...(m.verbosity === undefined ? {} : { verbosity: m.verbosity }),
        ...(m.capabilities === undefined ? {} : { capabilities: m.capabilities }), // T191
        ...(m.embedding === undefined ? {} : { embedding: m.embedding }),
        ...(m.baseUrl === undefined ? {} : { baseUrl: m.baseUrl }),
        ...(m.searchUrl === undefined ? {} : { searchUrl: m.searchUrl }),
        ...(m.imageModel === undefined ? {} : { imageModel: m.imageModel }),
        ...(m.imageFallback === undefined ? {} : { imageFallback: m.imageFallback }),
        ...(raw.custom === true ? { custom: true as const } : {}),
    };
}

export function validateModels(file: ModelsFile): ModelsFile {
    // v0.8.15.139: the sections of an earlier version are not read (the data migration tool converts them).
    for (const old of ["longMemory", "semanticKnowledge"]) {
        if (file && typeof file === "object" && Object.hasOwn(file, old)) {
            throw new Error(`config/models.json has ${old}, which this version does not use (the Embedding models are embeddingModels and each model's embedding). Run the data migration tool of this version first.`);
        }
    }
    assertKnownFields(file, MODELS_FILE_FIELDS, "config/models.json");
    assertVersionOne(file.version, "config/models.json");
    if (!Array.isArray(file.models)) throw new Error("config/models.json: models must be an array.");
    const disabledProviders = validateDisabledProviders(file);
    const embeddingModels = validateEmbeddingModels(file.embeddingModels);
    const embeddingIds = new Set(embeddingModels.map((entry) => entry.id));
    const imageModels = file.imageModels === undefined ? undefined : validateImageModels(file.imageModels); // v0.8.15.171
    const ids = new Set<string>();
    const models = file.models.map((raw, index) => validateModelEntry(raw, index, { ids, embeddingIds, imageModels }));
    assertModelLinks(models);
    return {
        version: 1,
        disabledProviders,
        embeddingModels,
        ...(imageModels ? { imageModels } : {}),
        models,
    };
}

/** The providers turned off in models.json: each one a provider this version has, each once. */
function validateDisabledProviders(file: ModelsFile): ApiKeyProvider[] {
    const providerSet = new Set<ApiKeyProvider>(MODEL_PROVIDERS);
    if (file.disabledProviders !== undefined && !Array.isArray(file.disabledProviders)) {
        throw new Error("config/models.json: disabledProviders must be an array.");
    }
    const disabledProviders = [...new Set((file.disabledProviders ?? [])
        .map((value) => String(value).trim())
        .filter(Boolean))] as ApiKeyProvider[];
    for (const provider of disabledProviders) {
        if (!providerSet.has(provider)) throw new Error(`models.json disabledProviders contains an unsupported provider: ${provider}`);
    }
    return disabledProviders;
}

/** What the models say of each other: a custom model's own name, an auxModel (T131: and a deliberationModel) of the same provider, fallbacks that exist. */
function assertModelLinks(models: readonly ModelConfig[]): void {
    // v0.8.18.11: a custom AI model's name is its own (the pull-downs show names).
    for (const model of models) {
        if (model.custom && models.some((other) => other !== model && other.label.toLowerCase() === model.label.toLowerCase())) throw new Error(`Model ${model.id}: the name ${model.label} is used by another AI model.`);
    }
    const byId = new Map(models.map((model) => [model.id, model]));
    for (const model of models) {
        assertSameProviderLink(model, "auxModel", model.auxModel, byId);
        if (model.deliberationModel !== undefined) assertSameProviderLink(model, "deliberationModel", model.deliberationModel, byId); // T131
        for (const fallbackId of model.fallback) {
            if (!byId.has(fallbackId)) throw new Error(`Model ${model.id}: fallback ${fallbackId} does not exist.`);
        }
    }
}

/** A model another model names for a part of its work (auxModel, T131 deliberationModel): one that exists, of the same provider. */
function assertSameProviderLink(model: ModelConfig, field: string, linked: string, byId: ReadonlyMap<string, ModelConfig>): void {
    const other = byId.get(linked);
    if (!other) throw new Error(`Model ${model.id}: ${field} ${linked} does not exist.`);
    if (other.provider !== model.provider) throw new Error(`Model ${model.id}: ${field} ${linked} must use the same provider.`);
}

/**
 * v0.8.18.11: the image model of an AI model's set — its own `imageModel`, else the first image
 * model of the same provider (a local LLM: the first local image server); a provider without image models has none.
 */
export function imageModelOf(file: Pick<ModelsFile, "imageModels" | "models">, modelId: string): ImageModelEntry | undefined {
    const model = file.models.find((entry) => entry.id === modelId);
    if (!model) return undefined;
    const images = file.imageModels ?? [];
    if (model.imageModel) return images.find((entry) => entry.id === model.imageModel);
    return images.find((entry) => entry.provider === model.provider);
}

/**
 * v0.8.18.13 (the AI model pull-down is a list by maker, newest and highest first, not alphabetical; a custom AI model comes right after the model it was made from): the AI models in the order of the pull-downs — the order of
 * models.json (the shipped file is in an update keeps the release's order), a custom AI model right after
 * the AI model it was made from (the first one not custom with its provider, apiModel and key variable; else its provider and
 * apiModel), the custom ones of one base in the order they were made. One whose base is gone comes last.
 */
export function inPullDownOrder<T>(models: readonly T[]): T[] {
    type Item = { id?: unknown; provider?: unknown; apiModel?: unknown; apiKeyEnv?: unknown; custom?: unknown };
    const item = (model: T) => model as unknown as Item;
    const bases = models.filter((model) => item(model).custom !== true);
    const baseOf = (model: T): T | undefined => {
        const own = item(model);
        const same = (other: T, withKey: boolean) => item(other).provider === own.provider && item(other).apiModel === own.apiModel && (!withKey || item(other).apiKeyEnv === own.apiKeyEnv);
        return bases.find((other) => same(other, true)) ?? bases.find((other) => same(other, false));
    };
    const result: T[] = [...bases];
    const orphans: T[] = [];
    for (const model of models) {
        if (item(model).custom !== true) continue;
        const base = baseOf(model);
        if (base === undefined) { orphans.push(model); continue; }
        let at = result.indexOf(base);
        while (at + 1 < result.length && item(result[at + 1]!).custom === true && baseOf(result[at + 1]!) === base) at++;
        result.splice(at + 1, 0, model);
    }
    return [...result, ...orphans];
}

/** v0.8.18.12: the image models tried after the image model when an AI model names none of its own — every local image server, then the first (newest) image model of OpenAI, Google, xAI and Meta (T152). */
export function defaultImageFallback(file: Pick<ModelsFile, "imageModels">): string[] {
    const images = file.imageModels ?? [];
    const firstOf = (provider: string) => images.find((entry) => entry.provider === provider)?.id;
    const ids = [...images.filter((entry) => entry.provider === "local").map((entry) => entry.id), firstOf("openai"), firstOf("google"), firstOf("xai"), firstOf("meta")];
    return [...new Set(ids.filter((id): id is string => Boolean(id)))];
}

/** v0.8.18.12: the image models of an AI model in the order they are tried: its image model, then its imageFallback (or the default order); each once. */
export function imageChainOf(file: Pick<ModelsFile, "imageModels" | "models">, modelId: string): ImageModelEntry[] {
    const model = file.models.find((entry) => entry.id === modelId);
    if (!model) return [];
    const images = file.imageModels ?? [];
    const first = imageModelOf(file, modelId);
    const rest = (model.imageFallback ?? defaultImageFallback(file)).map((id) => images.find((entry) => entry.id === id)).filter((entry): entry is ImageModelEntry => Boolean(entry));
    return [...new Map([...(first ? [first] : []), ...rest].map((entry) => [entry.id, entry])).values()];
}

/** v0.8.15.171: the list of image-generation models (each ID once; see ImageModelEntry). */
export function validateImageModels(input: unknown): ImageModelEntry[] {
    if (!Array.isArray(input)) throw new Error("config/models.json: imageModels must be an array (or absent).");
    const ids = new Set<string>();
    return input.map((raw, index) => imageEntry(raw, index, ids));
}
type RawImageModel = Record<string, unknown>;
/**
 * One entry of imageModels, checked (v0.8.22.48: by its parts, each a function of its own; the checks and their order are
 * as they were): what it is, where its server is, the size it draws, how long it may take and how it draws.
 */
function imageEntry(raw: RawImageModel, index: number, ids: Set<string>): ImageModelEntry {
    const id = String((raw as { id?: unknown } | null)?.id ?? "").trim();
    const location = `config/models.json imageModels ${id || `#${index + 1}`}`;
    assertKnownFields(raw, IMAGE_MODEL_FIELDS, location);
    const identity = imageIdentity(raw, id, location, ids), { provider } = identity;
    const server = imageServer(raw, provider, location);
    const sizes = imageSizes(raw, provider, location);
    const use = imageUse(raw, provider, id, location);
    return { ...identity, ...server, ...sizes, ...use, ...checkedPromptStyle(raw.promptStyle, location) /* v0.8.19.116 */, ...imageModelCommentOf(raw.comment, location) /* v0.8.22.64 */, ...checkedModeration(raw.moderation, provider, location) /* T155 */ };
}
/** Its id (once in the list), its name, its provider and its model. */
function imageIdentity(raw: RawImageModel, id: string, location: string, ids: Set<string>): Pick<ImageModelEntry, "id" | "label" | "provider" | "model"> {
    validateModelId(id);
    if (ids.has(id)) throw new Error(`config/models.json imageModels contains a duplicate ID: ${id}`);
    ids.add(id);
    const label = String(raw.label ?? "").trim();
    if (!label || label.length > 120) throw new Error(`${location}: label is invalid.`);
    const provider = String(raw.provider ?? "").trim() as ImageModelEntry["provider"];
    if (!(IMAGE_MODEL_PROVIDERS as readonly string[]).includes(provider)) throw new Error(`${location}: provider is invalid: ${provider || "(empty)"} (${IMAGE_MODEL_PROVIDERS.join(", ")})`);
    const model = String(raw.model ?? "").trim();
    if (!model || model.length > 160) throw new Error(`${location}: model is invalid.`);
    return { id, label, provider, model };
}
/**
 * v0.8.22.61 (several routers): what an image model's option for a pull-down says of its key: a router's model, its key's name
 * (which router it is of: the pages show that router's picture); another model, nothing.
 */
export function routerKeyOfEntry(entry: { provider: string; apiKeyEnv?: string }): { apiKeyEnv?: string } { return entry.provider === "router" && entry.apiKeyEnv ? { apiKeyEnv: entry.apiKeyEnv } : {}; }
/** The key variable an image model's provider has when its entry names none (a local server takes none; v0.8.22.48: a router's is the router's). */
export const IMAGE_KEY_ENVS: Readonly<Record<string, string>> = { openai: "OPENAI_API_KEY", google: "GEMINI_API_KEY", xai: "XAI_API_KEY", meta: "META_API_KEY", router: ROUTER_API_KEY_ENV };
/** The URL of a provider's own service (the others have none of their own: a local server's and a router's is written in the entry). */
export const IMAGE_BASE_URLS: Readonly<Record<string, string>> = { openai: "https://api.openai.com/v1", xai: "https://api.x.ai/v1", meta: "https://api.meta.ai/v1" };
/** The key variable and the server's URL: the provider's own when the entry names none. */
function imageServer(raw: RawImageModel, provider: ImageModelEntry["provider"], location: string): Pick<ImageModelEntry, "apiKeyEnv" | "baseUrl"> {
    const apiKeyEnv = String(raw.apiKeyEnv ?? "").trim() || (IMAGE_KEY_ENVS[provider] ?? "");
    if (apiKeyEnv && !ENV_NAME_PATTERN.test(apiKeyEnv)) throw new Error(`${location}: API key environment variable name ${apiKeyEnv} is invalid.`);
    const baseUrl = imageBaseUrl(raw, provider, location);
    return { ...(apiKeyEnv ? { apiKeyEnv } : {}), ...(baseUrl ? { baseUrl } : {}) };
}
/** The providers whose entry has to say where its server is, and what the check says of one that does not. */
const IMAGE_URL_NEEDED: Readonly<Record<string, string>> = { local: "a local image model needs baseUrl (the server's /v1 URL).", router: "a router's image model needs baseUrl (the router's URL)." };
/** The server's URL of an entry (http or https): none for Google, required for a local server and (v0.8.22.48) for a router. */
function imageBaseUrl(raw: RawImageModel, provider: ImageModelEntry["provider"], location: string): string {
    const baseUrl = String(raw.baseUrl ?? "").trim().replace(/\/+$/u, "") || (IMAGE_BASE_URLS[provider] ?? "");
    if (provider === "google" && baseUrl) throw new Error(`${location}: a Google Gemini model has no baseUrl.`);
    const needed = IMAGE_URL_NEEDED[provider];
    if (needed && !baseUrl) throw new Error(`${location}: ${needed}`);
    if (!baseUrl) return "";
    let parsed: URL;
    try { parsed = new URL(baseUrl); } catch { throw new Error(`${location}: baseUrl is invalid.`); }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error(`${location}: baseUrl must use http or https.`);
    return baseUrl;
}
const IMAGE_SIZE_PATTERN = /^(\d{2,4})x(\d{2,4})$/u;
/** v0.8.19.77: a local server's best size ("WxH", each side 64 to MAX_BEST_IMAGE_SIDE), when the entry has one. */
function imageBestSize(raw: RawImageModel, provider: ImageModelEntry["provider"], location: string): string | undefined {
    const bestSize = raw.bestSize === undefined ? undefined : String(raw.bestSize).trim();
    if (bestSize === undefined) return undefined;
    if (provider !== "local") throw new Error(`${location}: bestSize is only for a local image server (its image server says it).`);
    const bestSized = IMAGE_SIZE_PATTERN.exec(bestSize);
    if (!(bestSized && imageSizeFits(Number(bestSized[1]), Number(bestSized[2]), `${MAX_BEST_IMAGE_SIDE}x${MAX_BEST_IMAGE_SIDE}`))) throw new Error(`${location}: bestSize must be WIDTHxHEIGHT, each 64 to ${MAX_BEST_IMAGE_SIDE}.`);
    return bestSize;
}
/** The size asked for (the default when the entry has none), within the model's best size when that is known. */
function imageSizes(raw: RawImageModel, provider: ImageModelEntry["provider"], location: string): Pick<ImageModelEntry, "size" | "bestSize"> {
    const bestSize = imageBestSize(raw, provider, location);
    const size = raw.size === undefined ? DEFAULT_IMAGE_SIZE : String(raw.size).trim();
    const sized = IMAGE_SIZE_PATTERN.exec(size);
    if (!sized || !imageSizeFits(Number(sized[1]), Number(sized[2]), bestSize)) throw new Error(bestSize ? `${location}: size must be WIDTHxHEIGHT within the model's best size ${bestSize} (at most its pixels; each side 64 to ${MAX_BEST_IMAGE_SIDE}).` : `${location}: size must be WIDTHxHEIGHT, each 64 to 2048.`);
    return { size, ...(bestSize !== undefined ? { bestSize } : {}) };
}
/** v0.8.19.14: the reference image's strength, a local server's only (above 0, at most 1). */
function imageReferenceStrength(raw: RawImageModel, provider: ImageModelEntry["provider"], location: string): number | undefined {
    const referenceStrength = raw.referenceStrength === undefined ? undefined : Number(raw.referenceStrength);
    if (referenceStrength === undefined) return undefined;
    if (provider !== "local") throw new Error(`${location}: referenceStrength is only for a local image server (the cloud APIs take no strength).`);
    if (!(Number.isFinite(referenceStrength) && referenceStrength > 0 && referenceStrength <= 1)) throw new Error(`${location}: referenceStrength must be a number above 0, at most 1.`);
    return referenceStrength;
}
/** T143 (v0.8.23.27.1): how long one image of a provider is waited for when its entry does not say (one place for the defaults). */
export function defaultImageTimeoutSeconds(provider: ImageModelEntry["provider"]): number {
    return provider === "local" ? DEFAULT_LOCAL_IMAGE_TIMEOUT_SECONDS : DEFAULT_IMAGE_TIMEOUT_SECONDS;
}
/** How long one image may take, the reference image's strength, the price, and how a local image server draws. */
function imageUse(raw: RawImageModel, provider: ImageModelEntry["provider"], id: string, location: string): Pick<ImageModelEntry, "timeoutSeconds" | "referenceStrength" | "pricing" | "drawing"> {
    const timeoutSeconds = raw.timeoutSeconds === undefined ? defaultImageTimeoutSeconds(provider) : Number(raw.timeoutSeconds);
    if (!Number.isSafeInteger(timeoutSeconds) || timeoutSeconds < 1) throw new Error(`${location}: timeoutSeconds must be a whole number of seconds, 1 or more.`); // v0.8.19.64: no upper bound
    const referenceStrength = imageReferenceStrength(raw, provider, location);
    const pricing = raw.pricing === undefined ? undefined : validatePricing(raw.pricing as ModelPricing, id); // v0.8.19.53
    // v0.8.19.70: how a local image server draws (its [Detailed settings])
    const drawing = imageDrawingSettingsOf(raw.drawing, location);
    if (drawing && provider !== "local") throw new Error(`${location}: drawing is only for a local image server (the cloud APIs take none of its fields).`);
    return { timeoutSeconds, ...(referenceStrength !== undefined ? { referenceStrength } : {}), ...(pricing ? { pricing } : {}), ...(drawing ? { drawing } : {}) };
}

/**
 * v0.8.10.15: what the character editors show under the AI model. A model is usable now when its provider is not in
 * disabledProviders and an API key is configured for it (keyConfigured, the same rule used to offer it for selection).
 * route(id) is that model followed by its own fallback list (one level, as the router uses it), usable ones only.
 * v0.8.15.12: repeats are kept, as the router tries them. v0.8.15.152: a local LLM needs no key, only its server URL.
 */
export function usableModelRoutes(
    file: { disabledProviders?: readonly ApiKeyProvider[]; models: readonly ModelConfig[] },
    keyConfigured: (model: ModelConfig) => boolean,
): { usable: ReadonlySet<string>; route(modelId: string): string[]; whyNot(modelId: string): string | null } {
    const disabled = new Set(file.disabledProviders ?? []);
    const byId = new Map(file.models.map((model) => [model.id, model]));
    // v0.8.15.152: a local LLM is usable once its server URL is written (keyConfigured is asked only for its optional key).
    const reasonOf = (model: ModelConfig): string | null => {
        if (disabled.has(model.provider)) return `its provider ${model.provider} is disabled`;
        if (!localModelRegistered(model)) return "the URL of its server is not set";
        return model.provider === "local" || keyConfigured(model) ? null : "no API key for it";
    };
    const usable = new Set(file.models.filter((model) => reasonOf(model) === null).map((model) => model.id));
    const route = (modelId: string) => {
        const model = byId.get(modelId);
        return model ? [model.id, ...(model.fallback ?? [])].filter((id) => usable.has(id)) : [];
    };
    /** Why a model cannot be used now (for the log); null: it can. */
    const whyNot = (modelId: string) => {
        const model = byId.get(modelId);
        return model ? reasonOf(model) : "it is not in config/models.json";
    };
    return { usable, route, whyNot };
}


/** v0.8.15.139: the list of Embedding models (each ID once; see EmbeddingModelEntry). */
function validateEmbeddingModels(input: EmbeddingModelEntry[] | undefined): EmbeddingModelEntry[] {
    if (!Array.isArray(input)) throw new Error("config/models.json: embeddingModels must be an array.");
    const ids = new Set<string>();
    return input.map((raw, index) => embeddingEntry(raw, index, ids));
}
/**
 * v0.8.22.45 (out of validateEmbeddingModels, by role: what it is, its numbers, where it is asked, how it is used): one entry
 * of embeddingModels, checked.
 */
function embeddingEntry(raw: EmbeddingModelEntry, index: number, ids: Set<string>): EmbeddingModelEntry {
    const { id, label, provider, model, location } = embeddingIdentity(raw, index, ids);
    const { size, dimensions } = embeddingNumbers(raw, provider, location);
    const { apiKeyEnv, baseUrl } = embeddingServer(raw, provider, location);
    const { recallFloor, timeoutSeconds } = embeddingUse(raw, location);
    return { id, label, provider, model, ...(size === undefined ? {} : { size }), ...(dimensions === undefined ? {} : { dimensions }),
        ...(baseUrl ? { baseUrl } : {}), ...(apiKeyEnv ? { apiKeyEnv } : {}), ...(recallFloor === undefined ? {} : { recallFloor }),
        ...(timeoutSeconds === undefined ? {} : { timeoutSeconds }), ...sparseDenseOf(raw, provider, location), // v0.8.19.191
        ...embeddingVisionOf(raw, provider, location), ...embeddingInputFormatOf(raw, provider, location), // T160, T162
        ...(raw.pricing === undefined ? {} : { pricing: validatePricing(raw.pricing, id) }) }; // v0.8.19.53
}
/** What an Embedding model of the list is: its id (once), its name, its kind and its model's name. */
function embeddingIdentity(raw: EmbeddingModelEntry, index: number, ids: Set<string>): Pick<EmbeddingModelEntry, "id" | "label" | "provider" | "model"> & { location: string } {
    const { id, location } = embeddingId(raw, index, ids);
    const label = String(raw.label ?? "").trim();
    if (!label || label.length > 120) throw new Error(`${location}: label is invalid.`);
    const provider = String(raw.provider ?? "").trim() as EmbeddingModelEntry["provider"];
    if (!(EMBEDDING_ENTRY_PROVIDERS as readonly string[]).includes(provider)) throw new Error(`${location}: provider is invalid: ${provider || "(empty)"}`);
    const model = String(raw.model ?? "").trim();
    if (!model || model.length > 160) throw new Error(`${location}: model is invalid.`);
    return { id, label, provider, model, location };
}
/** An entry's id (one the list has once; the entry holds only the fields there are), and how an error names the entry. */
function embeddingId(raw: EmbeddingModelEntry, index: number, ids: Set<string>): { id: string; location: string } {
    const id = String(raw?.id ?? "").trim();
    const location = `config/models.json embeddingModels ${id || `#${index + 1}`}`;
    assertKnownFields(raw, EMBEDDING_MODEL_FIELDS, location);
    validateModelId(id);
    if (ids.has(id)) throw new Error(`config/models.json embeddingModels contains a duplicate ID: ${id}`);
    ids.add(id);
    return { id, location };
}
/** An Embedding model's numbers of dimensions (as it makes them, and as asked for). */
function embeddingNumbers(raw: EmbeddingModelEntry, provider: EmbeddingModelEntry["provider"], location: string): Pick<EmbeddingModelEntry, "size" | "dimensions"> {
    const count = (name: "size" | "dimensions") => {
        const value = raw[name] === undefined ? undefined : Number(raw[name]);
        if (value !== undefined && (!Number.isInteger(value) || value < 1 || value > 65536)) throw new Error(`${location}: ${name} is invalid.`);
        return value;
    };
    const size = count("size"), dimensions = count("dimensions");
    if (provider === "google" && dimensions === undefined) throw new Error(`${location}: a Google Gemini model needs dimensions (the number asked for).`);
    // v0.8.15.143: a sparse model has weights per token, no number of dimensions.
    if (provider === "sparse" && (size !== undefined || dimensions !== undefined)) throw new Error(`${location}: a sparse model has no size or dimensions.`);
    return { size, dimensions };
}
/** The key variable an Embedding model's company has when its entry names none (a server of the user's: none). */
const EMBEDDING_KEY_ENVS: Readonly<Record<EmbeddingModelEntry["provider"], string>> = { openai: "OPENAI_API_KEY", google: "GEMINI_API_KEY", "openai-compatible": "", sparse: "", router: ROUTER_API_KEY_ENV };
/**
 * Where an Embedding model is asked: its key variable and its URL. v0.8.22.45: a router's model is asked at the router, so
 * its entry has the router's URL (its key variable is the router's when it names none).
 */
function embeddingServer(raw: EmbeddingModelEntry, provider: EmbeddingModelEntry["provider"], location: string): { apiKeyEnv: string; baseUrl: string } {
    const apiKeyEnv = String(raw.apiKeyEnv ?? "").trim() || EMBEDDING_KEY_ENVS[provider];
    if (apiKeyEnv && !ENV_NAME_PATTERN.test(apiKeyEnv)) throw new Error(`${location}: API key environment variable name ${apiKeyEnv} is invalid.`);
    return { apiKeyEnv, baseUrl: embeddingUrl(raw, provider, location) };
}
/** An Embedding model's URL (OpenAI's own when its entry names none; none for Google Gemini; the router's for a router's model). */
function embeddingUrl(raw: EmbeddingModelEntry, provider: EmbeddingModelEntry["provider"], location: string): string {
    const baseUrl = String(raw.baseUrl ?? "").trim().replace(/\/+$/u, "") || (provider === "openai" ? "https://api.openai.com/v1" : "");
    if (baseUrl && provider === "google") throw new Error(`${location}: a Google Gemini model has no baseUrl.`);
    if (!baseUrl && provider === "router") throw new Error(`${location}: a router's model needs baseUrl (the router's URL).`);
    if (baseUrl) {
        let parsed: URL;
        try { parsed = new URL(baseUrl); } catch { throw new Error(`${location}: baseUrl is invalid.`); }
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error(`${location}: baseUrl must use http or https.`);
    }
    return baseUrl;
}
/** How an Embedding model is used: its recall floor and its time-out. */
function embeddingUse(raw: EmbeddingModelEntry, location: string): Pick<EmbeddingModelEntry, "recallFloor" | "timeoutSeconds"> {
    // v0.8.15.142: the recall floor, a number from 0 to 1 (absent: the specification's 0.22 is used).
    const recallFloor = raw.recallFloor === undefined ? undefined : raw.recallFloor;
    if (recallFloor !== undefined && !(typeof recallFloor === "number" && Number.isFinite(recallFloor) && recallFloor >= 0 && recallFloor <= 1)) {
        throw new Error(`${location}: recallFloor must be a number from 0 to 1.`);
    }
    // v0.8.19.74: the time-out, a whole number of seconds of 1 or more (absent: EMBEDDING_TIMEOUT_SECONDS).
    const timeoutSeconds = raw.timeoutSeconds === undefined ? undefined : raw.timeoutSeconds;
    if (timeoutSeconds !== undefined && !(typeof timeoutSeconds === "number" && Number.isSafeInteger(timeoutSeconds) && timeoutSeconds >= 1)) {
        throw new Error(`${location}: timeoutSeconds must be a whole number of seconds, 1 or more.`);
    }
    return { recallFloor, timeoutSeconds };
}
/** T160, T162: the kinds of Embedding model that are asked with pictures (embedding-client.ts: Gemini's, and an OpenAI-compatible server's). */
const PICTURE_EMBEDDING_PROVIDERS: readonly EmbeddingModelEntry["provider"][] = ["google", "openai-compatible"];
/**
 * T160: whether the model embeds pictures (`vision`, true or false, as written). Gemini's Embedding model (embedding-client.ts
 * GeminiEmbeddingClient) and, T162, a local OpenAI-compatible server's (llama.cpp's llama-server with Qwen3-VL-Embedding:
 * OpenAICompatibleEmbeddingClient) are asked with pictures; another kind is not. Its `visionLimits`, as an AI model's
 * (validateVisionLimits), only with vision true.
 */
function embeddingVisionOf(raw: EmbeddingModelEntry, provider: EmbeddingModelEntry["provider"], location: string): Pick<EmbeddingModelEntry, "vision" | "visionLimits"> {
    if (raw.vision !== undefined && typeof raw.vision !== "boolean") throw new Error(`${location}: vision must be true or false.`);
    if (raw.visionLimits !== undefined && raw.vision !== true) throw new Error(`${location}: visionLimits needs vision true.`);
    if (raw.vision === undefined) return {};
    if (raw.vision && !PICTURE_EMBEDDING_PROVIDERS.includes(provider)) throw new Error(`${location}: only a Google or an openai-compatible model embeds pictures (vision).`);
    return { vision: raw.vision, ...(raw.visionLimits === undefined ? {} : { visionLimits: validateVisionLimits(raw.visionLimits, raw.id) }) };
}
/** T162: the form of a model's input (one of EMBEDDING_INPUT_FORMATS), an `openai-compatible` model's only. */
function embeddingInputFormatOf(raw: EmbeddingModelEntry, provider: EmbeddingModelEntry["provider"], location: string): Pick<EmbeddingModelEntry, "inputFormat"> {
    if (raw.inputFormat === undefined) return {};
    if (provider !== "openai-compatible") throw new Error(`${location}: only an openai-compatible model has inputFormat.`);
    if (!(EMBEDDING_INPUT_FORMATS as readonly string[]).includes(raw.inputFormat)) throw new Error(`${location}: inputFormat must be ${EMBEDDING_INPUT_FORMATS.join(" or ")}.`);
    return { inputFormat: raw.inputFormat };
}
/**
 * v0.8.19.191: a sparse model's `dense` (true or false, as written) and `denseRecallFloor` (0 to 1); another kind of model
 * has neither.
 */
function sparseDenseOf(raw: EmbeddingModelEntry, provider: EmbeddingModelEntry["provider"], location: string): Pick<EmbeddingModelEntry, "dense" | "denseRecallFloor"> {
    const { dense, denseRecallFloor } = raw;
    if (dense === undefined && denseRecallFloor === undefined) return {};
    if (provider !== "sparse") throw new Error(`${location}: only a sparse model has dense and denseRecallFloor.`);
    if (dense !== undefined && typeof dense !== "boolean") throw new Error(`${location}: dense must be true or false.`);
    if (denseRecallFloor !== undefined && !(typeof denseRecallFloor === "number" && Number.isFinite(denseRecallFloor) && denseRecallFloor >= 0 && denseRecallFloor <= 1)) {
        throw new Error(`${location}: denseRecallFloor must be a number from 0 to 1.`);
    }
    return { ...(dense === undefined ? {} : { dense }), ...(denseRecallFloor === undefined ? {} : { denseRecallFloor }) };
}
