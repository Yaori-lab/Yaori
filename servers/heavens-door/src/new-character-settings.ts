import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { valuesField } from "./character-card.ts"; // v0.8.19.227
import { chooseDefaultCharacterModelId } from "./character-model-default.ts";
import { newCharacterCognitionDefaults, normalizeCognitionOverrides, webSearchLimitOffer, type CognitionOverrides } from "./cognition.ts";
import { serverEmbedding, serverEmbeddingRegistered, type EmbeddingSummary } from "./embedding-summary.ts";
import { embeddingSummaryFor, type EmbeddingUsable } from "./embedding-choice.ts";
import { settingsDefaultModel } from "./custom-model-files.ts";
import { storedFeatures } from "./features-file.ts";
import { requiredStoredJson, storedJson, storedText } from "./stored-file.ts";
import { storedModelsFile } from "./stored-models.ts";
import { routerSlotOfEnv } from "./router-slots.ts"; // T231
import { LOCAL_LLM_API_KEY_ENV, ROUTER_API_KEY_ENV, inPullDownOrder, routerKeyOfEntry, localModelRegistered, localModelLabel, shownModelLabel, validateImageModels, validateModels, type ModelsFile, type ModelPricing } from "./models-file.ts";

/**
 * v0.8.10.18: the settings a new Character starts with, chosen in Gold Experience (the same ones Heaven's Door edits
 * later): AI model, cognition / memory, Web Search, body / reproductive settings and the card options.
 *
 * Gold Experience knows the installation's models from IC-Source's config/models.json (the new Character gets a copy)
 * and the API keys from IC-Source's .env and the existing Characters' .env files (the new Character gets the same keys, see creation.ts),
 * so it needs nobody else to tell which models a new Character can use. cognition.ts and character-model-default.ts
 * are copies of IC-Source's files (kept identical; a test checks this).
 */
export class SettingsError extends Error {
    readonly code: string;
    readonly params: Record<string, string>;
    constructor(code: string, message: string, params: Record<string, string> = {}) { super(message); this.code = code; this.params = params; }
}
export type SettingsPaths = { independentCharacters: string; independentCharacterSource: string };

/** v0.8.22.20 (R10): the values of an .env through the one entry; none only when there is no such file (one that cannot be read was "no keys"). */
function storedEnvValues(file: string): Map<string, string> {
    const text = storedText(file);
    return text === null ? new Map<string, string>() : envValues(text);
}
export function envValues(text: string): Map<string, string> {
    const values = new Map<string, string>();
    for (const line of text.split(/\r?\n/u)) {
        const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/u.exec(line);
        if (match && !line.trimStart().startsWith("#")) values.set(match[1]!, match[2]!.replace(/^(['"])(.*)\1$/u, "$2"));
    }
    return values;
}
// v0.8.15.19 (B12): only empty and PASTE_KEY_HERE count as no key (the check of the old Japanese placeholder text is removed).
export const isUsableKey = (value: string | undefined) => Boolean(value?.trim() && value.trim() !== "PASTE_KEY_HERE");

/**
 * T231 (the audit's A203-01): the key of the second router and the next ones (ROUTER_2_API_KEY …; router-slots.ts, the same file
 * as Akane Chat's and the Character's). .env.example names only the first (ROUTER_API_KEY); a later router's key is in the .env
 * that Akane Chat's menu saved it to.
 */
const laterRouterKey = (name: string) => routerSlotOfEnv(name) !== null && name !== ROUTER_API_KEY_ENV;
/**
 * The API keys a new Character gets, for each *_API_KEY in IC-Source's .env.example, and the later routers' keys (T231). Placeholders and empty values
 * never count; only key values are taken, never the whole file.
 * v0.8.10.25.1: when IC-Source's own .env exists (Akane Chat's menu saves and deletes keys there), it is the only
 * source — a key deleted there never comes back from a stopped Character's older .env. Only an installation without
 * that file takes the first real key from an existing Character's .env (folders in name order), as before.
 */
export function newCharacterApiKeys(paths: SettingsPaths): Map<string, string> {
    const keys = new Map<string, string>();
    const root = paths.independentCharacters;
    const names = [...storedEnvValues(path.join(paths.independentCharacterSource, ".env.example")).keys()].filter((name) => /_API_KEY$/u.test(name));
    const sourceEnv = path.join(paths.independentCharacterSource, ".env");
    const donors = existsSync(sourceEnv) ? [] : existsSync(root) ? readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".")).map((d) => path.join(root, d.name)).sort() : [];
    const envFiles = [paths.independentCharacterSource, ...donors].map((dir) => storedEnvValues(path.join(dir, ".env")));
    for (const name of envFiles.flatMap((env) => [...env.keys()])) if (laterRouterKey(name) && !names.includes(name)) names.push(name);
    for (const name of names) {
        const value = envFiles.map((env) => env.get(name)).find((candidate) => isUsableKey(candidate));
        if (value !== undefined) keys.set(name, value.trim());
    }
    return keys;
}

/** v0.8.15.19 (B7): the default env name of each API key slot (the same as IC-Source's api-keys.ts API_KEY_SLOT_ENVS). */
const API_KEY_SLOT_ENVS = {
    anthropic: "ANTHROPIC_API_KEY", deepseek: "DEEPSEEK_API_KEY" /* T172 */, google: "GEMINI_API_KEY", meta: "META_API_KEY", mistral: "MISTRAL_API_KEY" /* T171 */, moonshot: "MOONSHOT_API_KEY" /* T173 */, openai: "OPENAI_API_KEY",
    sakana_payg: "NAMAZU_API_KEY", sakana_subscription: "SAKANA_API_KEY", xai: "XAI_API_KEY",
    router: "ROUTER_API_KEY", // v0.8.19.219: an OpenAI-compatible router
} as const;
const ENV_NAME_PATTERN = /^[A-Z][A-Z0-9_]{1,79}$/u;
/**
 * v0.8.15.19 (B8): a model's API key name is its apiKeyEnv. Only sakana may leave it out (SAKANA_API_KEY, as IC-Source's
 * models-file.ts allows); any other model without a valid apiKeyEnv is an error (no inference from the provider).
 */
export function modelApiKeyEnv(model: { id: string; provider: string; apiKeyEnv?: unknown }): string {
    const configured = typeof model.apiKeyEnv === "string" ? model.apiKeyEnv.trim() : "";
    if (configured && ENV_NAME_PATTERN.test(configured)) return configured;
    if (!configured && model.provider === "sakana") return API_KEY_SLOT_ENVS.sakana_subscription;
    if (!configured && model.provider === "local") return LOCAL_LLM_API_KEY_ENV; // v0.8.15.152: a local LLM's key is optional
    throw new Error(`config/models.json model ${model.id} has no valid apiKeyEnv.`);
}
/**
 * v0.8.15.19 (B7): DEF, the default env name of the model's key slot (sakana: NAMAZU_API_KEY is pay-as-you-go, anything
 * else the subscription). A new Character has no ID-prefixed keys yet, so of the order <ID>_ENV, ENV, <ID>_DEF, DEF the
 * names that can hold its key are ENV, then DEF.
 */
export function apiKeySlotDefaultEnv(provider: string, apiKeyEnv: string): string {
    if (provider === "local") return LOCAL_LLM_API_KEY_ENV; // v0.8.15.152: no slot of the API key screen
    const own = slotOfOwnKey(provider, apiKeyEnv);
    if (own) return own;
    // v0.8.19.53: one key per maker (the subscription credits' keys of v0.8.19.50 to 52 are gone)
    const slot = (API_KEY_SLOT_ENVS as Record<string, string>)[provider];
    if (!slot) throw new Error(`Provider ${provider} has no API key slot.`);
    return slot;
}
/**
 * The slots that follow the model's own key name: Sakana's two contracts (NAMAZU_API_KEY is pay-as-you-go, anything else the
 * subscription), and (v0.8.22.61, several routers) a router's model, whose key is its own router's (never the first router's).
 */
function slotOfOwnKey(provider: string, apiKeyEnv: string): string | null {
    if (provider === "sakana") return apiKeyEnv === API_KEY_SLOT_ENVS.sakana_payg ? API_KEY_SLOT_ENVS.sakana_payg : API_KEY_SLOT_ENVS.sakana_subscription;
    return provider === "router" && apiKeyEnv ? apiKeyEnv : null;
}
type ModelEntry = { id: string; label?: string; provider: string; apiKeyEnv?: string; selectable?: boolean; defaultCharacterModel?: boolean; fallback?: string[]; auxModel?: string; contextWindowTokens?: number; baseUrl?: string; pricing?: ModelPricing };
/**
 * ragLimitTokens (v0.8.15.13): the limit of the RAG documents put in every time — 30% of the model's own context window
 * (65536 when not given; v0.8.20.9: not of the smallest among its fallbacks), the same rule as Heaven's Door (rag-store.ts ragLimitTokens).
 */
export type ModelOption = { id: string; label: string; provider: string; apiKeyEnv: string; defaultCharacterModel: boolean; route: string[]; auxModel?: string; auxRoute: string[]; ragLimitTokens: number;
    /** v0.8.19.50: the price the pull-down shows (models.json). */
    pricing?: ModelPricing;
    /** v0.8.15.175: a local LLM only: false while IC-Source's entry has no server URL (the form offers it as "(URL not set)"; the URL typed in its [Detailed settings] goes with the creation). */
    registered?: boolean;
    /** T210: the default and the range of the searches of one utterance, for a model that takes the card's number (cognition.ts webSearchLimitOffer). */
    webSearchLimitDefault?: number; webSearchLimitMin?: number; webSearchLimitMax?: number };
export const RAG_SHARE = 0.3;
export type NewCharacterOptions = {
    models: ModelOption[];
    /** v0.8.15.171: the image-generation models of IC-Source's models.json (imageModels); the form offers them with "none". */
    imageModels: Array<{ id: string; label: string; provider: string; model: string; size: string; pricing?: ModelPricing }>; // v0.8.19.133: pricing
    defaultModelId: string | null;
    // v0.8.18.11: defaultImageModelId and settingsImageModel are gone — the image model is the AI model's field (models-file.ts imageModelOf).
    routeModels: Array<{ id: string; label: string; provider: string; apiKeyEnv: string }>;
    /** v0.8.15.18: the Embedding model (embedding-summary.ts), always shown under the fallback orders. */
    embedding: EmbeddingSummary[];
    /**
     * The initial state of the per-Character body / reproductive settings switch (v0.8.13.27; before: whether the settings
     * existed at all) — reproductiveLifecycleEnabled: an existing Character's or IC-Source's config/features.json.
     */
    reproductiveLifecycle: boolean;
};

/** Whether a key of `name` (or its slot's default name) is usable for a new Character: the keys its .env will get, or the environment. */
function newCharacterKeyUsable(paths: SettingsPaths, env: Readonly<Record<string, string | undefined>>): (provider: string, name: string) => boolean {
    const keys = newCharacterApiKeys(paths);
    return (provider, name) => [...new Set([name, apiKeySlotDefaultEnv(provider, name)])].some((candidate) => isUsableKey(keys.get(candidate)) || isUsableKey(env[candidate]));
}
/**
 * v0.8.15.137 (the AI model details of HD and GE get the Embedding model too): for the form's Embedding models — whether an
 * Embedding model of the list can be used by the new Character (OpenAI / Google Gemini: an API key, the provider not off
 * in IC-Source's models.json; v0.8.15.139: a local LLM once registered).
 */
export function newCharacterEmbeddingUsable(paths: SettingsPaths, disabledProviders: readonly string[], env: Readonly<Record<string, string | undefined>> = process.env): EmbeddingUsable {
    const keyUsable = newCharacterKeyUsable(paths, env);
    return (entry) => serverEmbedding(entry) ? serverEmbeddingRegistered(entry) // v0.8.15.143: a local LLM or a sparse server
        : !disabledProviders.includes(entry.provider) && keyUsable(entry.provider, entry.apiKeyEnv ?? (entry.provider === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY"));
}

/**
 * The AI models a new Character can use now (same rule as Heaven's Door: provider not disabled and an API key
 * configured), each with its usable fallback order and AuxModel order, and the default: the default model of the
 * first provider (models.json order) that has a key. The keys are the ones the new Character's .env will get, or
 * the environment the Character inherits.
 */
/** v0.8.19.133 (the image models' prices in the Details): an entry's price, when it has one. */
function pricedOf(entry: { pricing?: ModelPricing }): { pricing?: ModelPricing } { return entry.pricing ? { pricing: entry.pricing } : {}; }

export function newCharacterOptions(paths: SettingsPaths, env: Readonly<Record<string, string | undefined>> = process.env): NewCharacterOptions {
    const template = paths.independentCharacterSource;
    // v0.8.22.20 (R10): whole through the check of the program whose file it is (stored-models.ts); it was anything that is JSON
    const file = requiredStoredJson(path.join(template, "config", "models.json"), storedModelsFile).file as { disabledProviders?: unknown; models?: ModelEntry[] };
    const all = (file.models ?? []).filter((model) => typeof model?.id === "string" && typeof model.provider === "string");
    const disabled = new Set(Array.isArray(file.disabledProviders) ? file.disabledProviders.map(String) : []);
    const keyEnvs = new Map(all.map((model) => [model.id, modelApiKeyEnv(model)])); // B8: an error for a model without apiKeyEnv
    const keyEnv = (model: ModelEntry) => keyEnvs.get(model.id)!;
    const keyUsable = newCharacterKeyUsable(paths, env);
    // v0.8.15.152: a local LLM needs no key, only its server URL (models-file.ts usableModelRoutes). v0.8.15.175 (on a new
    // install the first creation could not choose a local LLM — its URL had to be entered in Akane Chat's settings first):
    // every local LLM is offered, `registered` false while IC-Source's entry has no URL; the URL typed in the form's [Detailed settings]
    // (baseUrl, kept in the creation's model entries) makes it usable, and the creation checks that it is there.
    const hasKey = (model: ModelEntry) => model.provider === "local" ? true : keyUsable(model.provider, keyEnv(model));
    const usable = new Set(all.filter((model) => !disabled.has(model.provider) && hasKey(model)).map((model) => model.id));
    const byId = new Map(all.map((model) => [model.id, model]));
    const route = (modelId: string | undefined) => {
        const model = modelId ? byId.get(modelId) : undefined;
        const fallback = Array.isArray(model?.fallback) ? model.fallback.map(String) : [];
        return model ? [model.id, ...fallback].filter((id) => usable.has(id)) : []; // v0.8.15.12: repeats kept, as the router tries them
    };
    // v0.8.18.5 (only the AI models set up in Akane Chat's [API keys / local LLM settings] in the AI model lists): a local
    // LLM is offered once IC-Source's entry has its server URL (v0.8.15.175 offered every local LLM, its URL typed in the form).
    // v0.8.18.13: in the order of models.json, a custom AI model after its base (models-file.ts inPullDownOrder)
    const models = inPullDownOrder(all).filter((model) => model.selectable !== false && usable.has(model.id) && (model.provider !== "local" || localModelRegistered(model))).map((model) => ({
        id: model.id, label: shownModelLabel(model) /* v0.8.19.31 */, provider: model.provider, apiKeyEnv: keyEnv(model),
        ...(model.pricing ? { pricing: model.pricing } : {}), // v0.8.19.50
        defaultCharacterModel: model.defaultCharacterModel === true, route: route(model.id),
        ...(model.provider === "local" ? { registered: localModelRegistered(model) } : {}),
        ...(model.auxModel ? { auxModel: model.auxModel } : {}), auxRoute: route(model.auxModel),
        ragLimitTokens: Math.floor(RAG_SHARE * (typeof model.contextWindowTokens === "number" ? model.contextWindowTokens : 65536)),
        ...webSearchLimitOffer(model.provider), // T210: the form offers the searches of one utterance for it
    }));
    const reproductiveLifecycle = reproductiveLifecycleEnabled(paths);
    // v0.8.13.27: the default AI model chosen in Akane Chat's settings (written into IC-Source's config/settings.json)
    // when it can be used now; otherwise the first provider's default as before.
    // v0.8.22.20 (R10): the one reader of that field (custom-model-files.ts): "" when there are no settings; settings that
    // cannot be read are an error (they were "no default chosen")
    const chosenDefault = settingsDefaultModel(template).trim();
    // v0.8.15.175: a local LLM without its URL is never the default (it cannot talk yet)
    const defaultable = models.filter((model) => model.registered !== false);
    const defaultModelId = chooseDefaultCharacterModelId(defaultable, "", chosenDefault); // T339: the one rule (character-model-default.ts), as the editor's
    // v0.8.15.18: the Embedding models the new Character will use; v0.8.15.139: those of its default AI model (its attribute).
    // v0.8.20.1: a models.json that does not pass the startup check is an error here too, not "no Embedding models".
    const embedding = embeddingSummaryFor(validateModels(structuredClone(file) as ModelsFile), defaultModelId, newCharacterEmbeddingUsable(paths, [...disabled], env));
    // v0.8.15.171: the image models as models-file.ts validates them (a models.json without the field: none to offer; a
    // mistake in the field is an error here as it is for a Character, never a silent "none").
    // v0.8.15.174 (as the other AI models, one whose API key is not set is left out): a cloud image model only
    // with its provider not off and a usable key (the new Character's .env or the environment); a local one once it has its URL.
    const imageModels: NewCharacterOptions["imageModels"] = (file as { imageModels?: unknown }).imageModels === undefined ? []
        : validateImageModels((file as { imageModels?: unknown }).imageModels)
            .filter((entry) => entry.provider === "local" ? typeof entry.baseUrl === "string" && entry.baseUrl.trim() !== "" : !disabled.has(entry.provider) && keyUsable(entry.provider, entry.apiKeyEnv ?? ""))
            .map((entry) => ({ id: entry.id, label: entry.provider === "local" ? localModelLabel(entry.label, entry.baseUrl) : entry.label /* v0.8.19.31 */, provider: entry.provider, model: entry.model, size: entry.size ?? "", ...pricedOf(entry), ...routerKeyOfEntry(entry) /* v0.8.22.61: its router's picture */ }));
    return {
        models, defaultModelId, imageModels,
        routeModels: all.map((model) => ({ id: model.id, label: shownModelLabel(model) /* v0.8.19.31 */, provider: model.provider, apiKeyEnv: keyEnv(model) })),
        embedding,
        reproductiveLifecycle,
    };
}


/**
 * v0.8.10.20: whether body / reproductive settings exist, by the rule Heaven's Door uses: a Character's own
 * config/features.json (Heaven's Door shows them for a Character whose file enables them). A new Character has no file
 * yet, so they exist when an existing Character's config/features.json enables them, or IC-Source's own file does
 * (deploy replaces IC-Source's files, so a user who enabled it as the docs / Heaven's Door describe did so in a Character).
 * The new Character's config/features.json then gets the same setting (creation.ts).
 */
/** v0.8.13.27: whether a birth date (YYYY-MM-DD) is 18 or more years before a local date (29 February: 1 March). */
export function isAdultOn(birthDate: string, localDate: string): boolean {
    if (!validDate(birthDate)) return false;
    const year = Number(birthDate.slice(0, 4)) + 18;
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const birthday = birthDate.slice(5) === "02-29" && !leap ? `${String(year).padStart(4, "0")}-03-01` : `${String(year).padStart(4, "0")}${birthDate.slice(4)}`;
    return birthday <= localDate;
}

export function reproductiveLifecycleEnabled(paths: SettingsPaths): boolean {
    // v0.8.22.20 (R10): through the one entry and the file's one shape (features-file.ts): off only when a folder has no such
    // file; one that cannot be read is an error naming the file (it was "off")
    const enabled = (dir: string) => storedJson(path.join(dir, "config", "features.json"), storedFeatures)?.reproductiveLifecycle === true;
    if (enabled(paths.independentCharacterSource)) return true;
    const root = paths.independentCharacters;
    if (!existsSync(root)) return false;
    return readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".")).some((d) => enabled(path.join(root, d.name)));
}

type Reproductive = {
    stage?: string; femaleStage?: string; maleStage?: string; adultPreMenarcheConfirmed?: boolean;
    menstrualCycle?: { enabled: boolean; baselineDay1: string; cycleDays: number };
    pregnancy?: { active: boolean; startedOn: string; durationDays: number };
    menopause?: { enabled: boolean; startedOn: string; endsOn: string };
};
export type CreationSettings = {
    model?: string;
    /** v0.8.13.27: the new Character's config/features.json reproductiveLifecycle (only for a Character aged 18 or over). */
    reproductiveLifecycle?: true;
    cognition?: CognitionOverrides;
    webSearch: boolean;
    reproductive?: Reproductive;
    cardSystemPrompt?: true;
    cardPostHistoryInstructions?: true;
    /** v0.8.11.3: Akane Chat may show the Active Context hover on the avatar (off when absent). */
    activeContextHover?: true;
    /** T339: a new chat starts with the choice of a greeting (the editor's switch; the first greeting when absent). */
    cardGreetingChoice?: true;
    /** T339: the AI model follows the default AI model of the settings ([Auto] of Cognition / Memory checked; off when absent). */
    modelFollowsDefault?: true;
    /** v0.8.11.3: Human types' typing speed, seconds per character (0..1, step 0.05); absent = 0.1 (v0.8.19.48; 0.2 before). */
    typingSecondsPerCharacter?: number;
    /** v0.8.19.227: the values written in the card: its core (what it holds important and good), one a line. */
    values?: string[];
};

/** v0.8.11.3: same rule as the Characters and Heaven's Door (character-card.ts normalizeTypingSecondsPerCharacter). */
// v0.8.19.48: 0.1 s (0.2 until 0.8.19.47); a Character without its own speed types at the new default
export const DEFAULT_TYPING_SECONDS_PER_CHARACTER = 0.1;
export function normalizeTypingSecondsPerCharacter(value: unknown): number | undefined {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("typingSecondsPerCharacter must be a number from 0 to 1.");
    const clamped = Math.min(1, Math.max(0, value));
    return Number((Math.round(clamped / 0.05) * 0.05).toFixed(2));
}

function validDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
    const [y, m, d] = value.split("-").map(Number);
    const date = new Date(Date.UTC(y!, m! - 1, d!));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m! - 1 && date.getUTCDate() === d;
}
const FEMALE_STAGES = ["pre_menarche", "reproductive", "post_menopause"];
const MALE_STAGES = ["pre_spermarche", "post_spermarche"];
/** A menstrual cycle's settings: its first day and length (15-90 days); throws on invalid input. */
function cycleOf(value: any): NonNullable<Reproductive["menstrualCycle"]> {
    const baselineDay1 = String(value.baselineDay1 ?? "").trim(), cycleDays = Number(value.cycleDays);
    if (!validDate(baselineDay1)) throw new Error("Cycle baseline date is invalid.");
    if (!Number.isInteger(cycleDays) || cycleDays < 15 || cycleDays > 90) throw new Error("Cycle days must be 15 to 90.");
    return { enabled: value.enabled !== false, baselineDay1, cycleDays };
}

/** v0.8.22.91 (R24, T54: normalizeReproductive, 57, by its parts): an artificial body's settings: a cycle only. */
function artificialReproductive(input: Record<string, any>): Reproductive | undefined {
    if (input.pregnancy || input.menopause || input.stage || input.femaleStage || input.maleStage || input.adultPreMenarcheConfirmed !== undefined) throw new Error("Artificial bodies support cycle settings only.");
    return input.menstrualCycle ? { menstrualCycle: cycleOf(input.menstrualCycle) } : undefined;
}

/** A male body's settings: its stage only. */
function maleReproductive(input: Record<string, any>): Reproductive | undefined {
    if (input.stage !== undefined && !MALE_STAGES.includes(input.stage)) throw new Error("Male reproductive stage is invalid.");
    if (input.menstrualCycle || input.pregnancy || input.menopause || input.femaleStage || input.maleStage || input.adultPreMenarcheConfirmed !== undefined) throw new Error("Female reproductive state cannot be configured for a male Character.");
    return input.stage ? { stage: input.stage } : undefined;
}

/** A female or diverse body's stages (a female's is its stage; a diverse body has both), each checked. */
function bodyStages(sex: string, input: Record<string, any>): { femaleStage: any; maleStage: any } {
    const femaleStage = sex === "female" ? input.stage : input.femaleStage;
    const maleStage = sex === "diverse" ? input.maleStage : undefined;
    if (femaleStage !== undefined && !FEMALE_STAGES.includes(femaleStage)) throw new Error("Female reproductive stage is invalid.");
    if (maleStage !== undefined && !MALE_STAGES.includes(maleStage)) throw new Error("Male reproductive stage is invalid.");
    return { femaleStage, maleStage };
}

/** The stages as they are kept, and an adult before menarche confirmed. */
function stageSettings(sex: string, stages: { femaleStage: any; maleStage: any }, input: Record<string, any>): Reproductive {
    const result: Reproductive = {};
    if (sex === "female" && stages.femaleStage) result.stage = stages.femaleStage;
    if (sex === "diverse" && stages.femaleStage) result.femaleStage = stages.femaleStage;
    if (sex === "diverse" && stages.maleStage) result.maleStage = stages.maleStage;
    if (stages.femaleStage === "pre_menarche" && input.adultPreMenarcheConfirmed === true) result.adultPreMenarcheConfirmed = true;
    return result;
}

/** A pregnancy's settings: its start and length (1-500 days, 280 when not given). */
function pregnancyOf(value: any): NonNullable<Reproductive["pregnancy"]> {
    const startedOn = String(value.startedOn ?? "").trim();
    const durationDays = value.durationDays === undefined ? 280 : Number(value.durationDays);
    if (!validDate(startedOn)) throw new Error("Pregnancy start date is invalid.");
    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 500) throw new Error("Pregnancy duration must be 1 to 500 days.");
    return { active: value.active === true, startedOn, durationDays };
}

/** Menopausal symptoms' settings: their start and end (not before the start). */
function menopauseOf(value: any): NonNullable<Reproductive["menopause"]> {
    const startedOn = String(value.startedOn ?? "").trim();
    const endsOn = String(value.endsOn ?? "").trim();
    if (!validDate(startedOn)) throw new Error("Menopause start date is invalid.");
    if (!validDate(endsOn)) throw new Error("Menopause end date is invalid.");
    if (endsOn < startedOn) throw new Error("Menopause end date must not be before its start date.");
    return { enabled: value.enabled !== false, startedOn, endsOn };
}

/** A female or diverse body's settings: its stages, then the cycle, a pregnancy and menopausal symptoms its stage allows. */
function bodyReproductive(sex: string, input: Record<string, any>): Reproductive | undefined {
    const stages = bodyStages(sex, input);
    const result = stageSettings(sex, stages, input);
    if (input.menstrualCycle) {
        if (stages.femaleStage !== "reproductive") throw new Error("Menstrual cycle requires reproductive stage.");
        result.menstrualCycle = cycleOf(input.menstrualCycle);
    }
    if (input.pregnancy) {
        if (stages.femaleStage !== "reproductive") throw new Error("Pregnancy requires reproductive stage.");
        result.pregnancy = pregnancyOf(input.pregnancy);
    }
    if (input.menopause) {
        if (stages.femaleStage !== "reproductive" && stages.femaleStage !== "post_menopause") throw new Error("Menopausal symptoms require the reproductive or post-menopause stage.");
        result.menopause = menopauseOf(input.menopause);
    }
    return Object.keys(result).length ? result : undefined;
}

/** Heaven's Door's rules for body / reproductive settings (character-store.ts normalizeReproductive); throws on invalid input. */
function normalizeReproductive(sex: string, raw: unknown): Reproductive | undefined {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== "object" || Array.isArray(raw)) throw new Error("reproductive must be an object.");
    const input = raw as Record<string, any>;
    if (sex === "prosthetic" || sex === "synthetic") return artificialReproductive(input);
    if (sex === "male") return maleReproductive(input);
    return bodyReproductive(sex, input);
}

/**
 * The settings from the creation form, checked on the server with the same rules as the Characters and Heaven's Door:
 * - model: must be one of the usable models now; anything else is refused (modelUnavailable), so the user sees it
 *   instead of getting another model silently. Empty / absent: the new-Character default.
 * - cognition: normalized for the type like a stored card (out-of-range numbers are clamped to the type's range,
 *   invalid values fall back to the default, settings the type does not have are dropped). Absent: the new-Character defaults.
 * - reproductiveLifecycle (v0.8.13.27): the per-Character switch (config/features.json). Absent: the initial state
 *   (options.reproductiveLifecycle) when the Character may have it. It needs a type with a body, a birth date and an
 *   age of 18 or over; asking for it otherwise is refused (invalidSettings), the initial state is just not applied.
 * - reproductive: only with the switch on (the type has a body, a birth date); otherwise ignored.
 *   Invalid values are refused (invalidSettings).
 * - webSearch defaults to ON; the card options and the Active Context hover are ON only when true.
 * - typingSecondsPerCharacter: clamped to 0..1 in 0.05 steps (a non-number is refused); 0.1 / absent = the default (v0.8.19.48).
 */
/**
 * @param modelEntries v0.8.15.175: the model entries saved in the form's [Detailed settings] (creation-model-details.ts); a local LLM
 * whose IC-Source entry has no server URL needs one typed there (its entry's baseUrl), else it is not available.
 */
export function normalizeCreationSettings(raw: unknown, sex: string, options: NewCharacterOptions, hasBirthDate = true, adult = hasBirthDate, modelEntries: ReadonlyArray<{ model: string; fields: Record<string, unknown> }> = []): CreationSettings {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new SettingsError("invalidSettings", "settings must be an object.", { message: "settings must be an object." });
    const input = raw as Record<string, unknown>;
    const model = creationModel(input.model, options, modelEntries);
    // v0.8.18.11 (the AI model is the whole set): no image model here — it is the AI model's field (models.json),
    // given with the entry's settings of [Detailed settings] (modelDetails), else the same provider's first.
    const cognition = creationCognition(input.cognition, sex);
    const typing = creationTyping(input.typingSecondsPerCharacter);
    const switches = creationSwitches(input);
    const { lifecycle, reproductive } = creationLifecycle(input, sex, options, hasBirthDate && adult);
    return {
        ...(model ? { model } : {}), ...(cognition ? { cognition } : {}), webSearch: input.webSearch !== false,
        ...(lifecycle ? { reproductiveLifecycle: true as const } : {}),
        ...(reproductive ? { reproductive } : {}),
        ...switches, ...typing,
    };
}

/** v0.8.22.96 (T54): the typing speed asked for; the default is left absent, so the Character follows the default. */
function creationTyping(asked: unknown): Pick<CreationSettings, "typingSecondsPerCharacter"> {
    const typingSecondsPerCharacter = asInvalidSettings(() => normalizeTypingSecondsPerCharacter(asked));
    return typingSecondsPerCharacter !== undefined && typingSecondsPerCharacter !== DEFAULT_TYPING_SECONDS_PER_CHARACTER ? { typingSecondsPerCharacter } : {};
}

/**
 * v0.8.22.96 (T54, R24: normalizeCreationSettings, 46, by its parts): the AI model asked for, when it is one usable now (a local LLM
 * with its server URL typed in [Detailed settings] when its IC-Source entry has none); none asked: the new-Character default.
 */
function creationModel(asked: unknown, options: NewCharacterOptions, modelEntries: ReadonlyArray<{ model: string; fields: Record<string, unknown> }>): string | undefined {
    if (asked === undefined || asked === null || asked === "") return options.defaultModelId ?? undefined;
    const chosen = typeof asked === "string" ? options.models.find((item) => item.id === asked) : undefined;
    if (!chosen) {
        throw new SettingsError("modelUnavailable", `AI model ${String(asked)} is not available for a new Character (no API key, disabled provider or unknown).`, { model: String(asked) });
    }
    if (chosen.registered === false) {
        const typed = modelEntries.find((entry) => entry.model === chosen.id)?.fields.baseUrl;
        if (typeof typed !== "string" || !typed.trim()) throw new SettingsError("localModelUrl", `Local LLM ${chosen.id} has no server URL: enter it in the AI model's Details (baseUrl) before creating.`, { model: chosen.id });
    }
    return chosen.id;
}

/** v0.8.22.96 (T54): the cognition asked for, normalized for the type; none asked: the new-Character defaults; not an object: none. */
function creationCognition(asked: unknown, sex: string): CognitionOverrides | undefined {
    if (asked === undefined || asked === null) return newCharacterCognitionDefaults(sex).cognition;
    return typeof asked === "object" && !Array.isArray(asked) ? normalizeCognitionOverrides(sex, asked as CognitionOverrides, false) : undefined;
}

/** v0.8.22.96 (T54): what `normalize` gives, its error refused as invalidSettings with its message. */
function asInvalidSettings<T>(normalize: () => T): T {
    try { return normalize(); }
    catch (error) { const message = error instanceof Error ? error.message : String(error); throw new SettingsError("invalidSettings", message, { message }); }
}

/**
 * v0.8.22.96 (T54): the per-Character reproductive switch and its settings. It needs a type with a body, a birth date and an age of
 * 18 or over (`bodied`); asking for it otherwise is refused; the settings only with the switch on (v0.8.13.22).
 */
function creationLifecycle(input: Record<string, unknown>, sex: string, options: NewCharacterOptions, bodied: boolean): { lifecycle: boolean; reproductive?: Reproductive } {
    if (input.reproductiveLifecycle !== undefined && typeof input.reproductiveLifecycle !== "boolean") {
        throw new SettingsError("invalidSettings", "reproductiveLifecycle must be boolean.", { message: "reproductiveLifecycle must be boolean." });
    }
    const canHaveLifecycle = sex !== "ai" && sex !== "unspecified" && bodied;
    if (input.reproductiveLifecycle === true && !canHaveLifecycle) {
        const message = "Body / reproductive settings can be turned on only for a Character aged 18 or over whose type has a body.";
        throw new SettingsError("invalidSettings", message, { message });
    }
    const lifecycle = canHaveLifecycle && (input.reproductiveLifecycle === undefined ? options.reproductiveLifecycle : input.reproductiveLifecycle === true);
    // v0.8.13.22: none while the type is not set or without a birth date (ignored, as when the feature is off).
    return lifecycle ? { lifecycle, reproductive: asInvalidSettings(() => normalizeReproductive(sex, input.reproductive)) } : { lifecycle };
}

/** T339: the card's switches that, when given, must be a boolean (the two card instruction switches are on only when true, whatever else is given). */
const CHECKED_SWITCHES = ["activeContextHover", "cardGreetingChoice", "modelFollowsDefault"] as const;
const CREATION_SWITCHES = ["cardSystemPrompt", "cardPostHistoryInstructions", ...CHECKED_SWITCHES] as const;
/** v0.8.22.96 (T54): the card's switches that are on only when true (T339: how a new chat starts and the AI model following the default, as activeContextHover: when given, a boolean). */
function creationSwitches(input: Record<string, unknown>): Pick<CreationSettings, typeof CREATION_SWITCHES[number]> {
    for (const key of CHECKED_SWITCHES) {
        if (input[key] !== undefined && typeof input[key] !== "boolean") throw new SettingsError("invalidSettings", `${key} must be boolean.`, { message: `${key} must be boolean.` });
    }
    return Object.fromEntries(CREATION_SWITCHES.filter((key) => input[key] === true).map((key) => [key, true as const]));
}

/** v0.8.19.227: the values typed in the form (settings.values: the card's core), as the Character stores them; anything else is refused. */
export function creationValues(settings: unknown): { values?: string[] } {
    return asInvalidSettings(() => valuesField((settings as { values?: unknown } | null)?.values)); // v0.8.22.96 (R13)
}
