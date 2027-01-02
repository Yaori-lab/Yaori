import { storedText } from "./stored-file.ts";
import path from "node:path";
import type { ApiKeyProvider } from "./model.ts";
import { usableApiKeyValue, writeOwnEnvValues } from "./own-env.ts";
import { routerKeyEnv, routerSlotOfEnv } from "./router-slots.ts";

export const GLOBAL_API_KEY_ENVS: Record<ApiKeyProvider, string> = {
    sakana: "SAKANA_API_KEY",
    openai: "OPENAI_API_KEY",
    anthropic: "ANTHROPIC_API_KEY",
    google: "GEMINI_API_KEY",
    meta: "META_API_KEY",
    xai: "XAI_API_KEY",
    mistral: "MISTRAL_API_KEY", // T171: Mistral AI
    deepseek: "DEEPSEEK_API_KEY", // T172: DeepSeek
    moonshot: "MOONSHOT_API_KEY", // T173: Moonshot AI (Kimi)
    // v0.8.15.152: a local LLM's key is optional (a server that asks for one); it has no slot of the API key screen.
    local: "LOCAL_LLM_API_KEY",
    // v0.8.19.219: an OpenAI-compatible router's key (the row "OpenAI-compatible router" of the API key screen).
    router: "ROUTER_API_KEY",
};

export type ApiKeySlot = "anthropic" | "brave_search" | "deepseek" | "google" | "meta" | "mistral" | "moonshot" | "openai" | "router" | "sakana_payg" | "sakana_subscription" | "xai";

export const API_KEY_SLOT_ENVS: Record<ApiKeySlot, string> = {
    anthropic: "ANTHROPIC_API_KEY",
    deepseek: "DEEPSEEK_API_KEY", // T172: DeepSeek
    google: "GEMINI_API_KEY",
    meta: "META_API_KEY",
    mistral: "MISTRAL_API_KEY", // T171: Mistral AI
    moonshot: "MOONSHOT_API_KEY", // T173: Moonshot AI (Kimi)
    openai: "OPENAI_API_KEY",
    sakana_payg: "NAMAZU_API_KEY",
    sakana_subscription: "SAKANA_API_KEY",
    // v0.8.19.53 (the key is the same one; one key per maker on the screen): the subscription credits' slots of
    // OpenAI and Anthropic (v0.8.19.50 to 52) are gone; Sakana keeps its two (two contracts with two keys).
    xai: "XAI_API_KEY",
    // v0.8.15.163: the key of the Brave Search API, a local LLM's Web search without SearXNG.
    brave_search: "BRAVE_SEARCH_API_KEY",
    router: "ROUTER_API_KEY", // v0.8.19.219
};

const API_KEY_SLOTS = new Set<string>(Object.keys(API_KEY_SLOT_ENVS));
/**
 * v0.8.22.61 (several OpenAI-compatible routers): the name of a slot's key: a slot of API_KEY_SLOT_ENVS, or a router's
 * ("router_2": ROUTER_2_API_KEY, router-slots.ts); null for a slot there is none of.
 */
export function apiKeySlotEnv(slot: string): string | null {
    return API_KEY_SLOTS.has(slot) ? API_KEY_SLOT_ENVS[slot as ApiKeySlot] : routerKeyEnv(slot);
}

const ENV_PATH = path.resolve(".env");

const usable = usableApiKeyValue; // v0.8.15.19 (B12): the one check, in own-env.ts

export class ApiKeyNotConfiguredError extends Error {
    readonly provider: ApiKeyProvider;
    readonly envNames: readonly string[];

    constructor(provider: ApiKeyProvider, envNames: readonly string[], label = "API") {
        super(`${label}: ${provider} API key is not configured. Checked ${envNames.join(", ")}.`);
        this.name = "ApiKeyNotConfiguredError";
        this.provider = provider;
        this.envNames = [...envNames];
    }
}

export function isApiKeyNotConfiguredError(error: unknown): error is ApiKeyNotConfiguredError {
    return error instanceof ApiKeyNotConfiguredError ||
        (error instanceof Error && error.name === "ApiKeyNotConfiguredError");
}

function isApiKeyConfigured(provider: ApiKeyProvider): boolean {
    return usable(process.env[GLOBAL_API_KEY_ENVS[provider]]);
}

export function apiKeyStatus(): Record<ApiKeyProvider, boolean> {
    return {
        sakana: isApiKeyConfigured("sakana"),
        openai: isApiKeyConfigured("openai"),
        anthropic: isApiKeyConfigured("anthropic"),
        google: isApiKeyConfigured("google"),
        meta: isApiKeyConfigured("meta"),
        xai: isApiKeyConfigured("xai"),
        mistral: isApiKeyConfigured("mistral"), // T171
        deepseek: isApiKeyConfigured("deepseek"), // T172
        moonshot: isApiKeyConfigured("moonshot"), // T173
        local: isApiKeyConfigured("local"),
        router: isApiKeyConfigured("router"), // v0.8.19.219
    };
}

/** v0.8.15.8: the names shown in the startup log, one per slot (the type makes a new slot need its name here). */
const API_KEY_SLOT_LABELS: Record<ApiKeySlot, string> = {
    anthropic: "Anthropic",
    deepseek: "DeepSeek",
    google: "Google Gemini",
    meta: "Meta Model API",
    mistral: "Mistral AI",
    moonshot: "Moonshot AI",
    openai: "OpenAI",
    sakana_payg: "Sakana.AI Pay-as-you-go",
    sakana_subscription: "Sakana.AI Subscription",
    xai: "SpaceXAI",
    brave_search: "Brave Search",
    router: "OpenAI-compatible router", // v0.8.19.219
};

/** The startup log line: every slot, configured or not (no key value, not even its last characters). */
export function apiKeyStatusLine(status: Record<ApiKeySlot, boolean> = apiKeySlotStatus()): string {
    return "[API Key] " + (Object.keys(API_KEY_SLOT_ENVS) as ApiKeySlot[])
        .map((slot) => `${API_KEY_SLOT_LABELS[slot]}: ${status[slot] ? "configured" : "not configured"}`).join(" / ");
}

/** Whether there is a key for each slot, and for each router there is a key's name of ("router_2" …: Akane Chat shows which Characters lack it). */
export function apiKeySlotStatus(): Record<ApiKeySlot, boolean> {
    const routers = Object.keys(process.env).flatMap((name) => { const slot = routerSlotOfEnv(name); return slot ? [[slot, name]] : []; });
    return Object.fromEntries(
        [...Object.entries(API_KEY_SLOT_ENVS), ...routers].map(([slot, envName]) => [slot, usable(process.env[envName!])]),
    ) as Record<ApiKeySlot, boolean>;
}

export function resolveProviderApiKey(
    provider: ApiKeyProvider,
    preferredEnvNames: Array<string | undefined> = [],
    label = "API",
    includeProviderDefault = true,
): string {
    const candidates = [...new Set([
        ...preferredEnvNames.map((name) => name?.trim()).filter((name): name is string => Boolean(name)),
        ...(includeProviderDefault ? [GLOBAL_API_KEY_ENVS[provider]] : []),
    ])];
    for (const envName of candidates) {
        const value = process.env[envName];
        if (usable(value)) return value!.trim();
    }
    throw new ApiKeyNotConfiguredError(provider, candidates, label);
}


/**
 * v0.8.15.19 (no silent guess): the <ID>_ prefix of a Character's API keys. A Character ID is 1-64 letters, digits, '_'
 * or '-' and not the reserved word user (as config.ts checks it); anything else is an error naming the ID, never a
 * lookup without the prefix.
 */
function normalizedCharacterApiKeyPrefix(characterId: string): string {
    if (!/^[A-Za-z0-9_-]{1,64}$/u.test(characterId) || characterId === "user") {
        throw new Error(`Invalid Character ID for API key lookup: ${JSON.stringify(characterId)} (a Character ID is 1-64 letters, digits, '_' or '-', and not the reserved word user).`);
    }
    return characterId.toUpperCase().replaceAll("-", "_");
}

/** v0.8.19.101: characterApiKeyEnvName (the per-provider name; only tests used it) is gone: characterApiKeyCandidates names the keys. */
export function characterModelApiKeyEnvName(characterId: string, configuredEnvName: string): string {
    const envName = configuredEnvName.trim();
    if (!/^[A-Z][A-Z0-9_]{1,79}$/u.test(envName)) {
        throw new Error(`Invalid model API key environment variable name: ${configuredEnvName}`);
    }
    return `${normalizedCharacterApiKeyPrefix(characterId)}_${envName}`;
}

export function resolveCharacterApiKey(
    characterId: string,
    provider: ApiKeyProvider,
    label = "Character",
    configuredEnvName?: string,
): string {
    return resolveProviderApiKey(provider, characterApiKeyCandidates(characterId, provider, configuredEnvName), label, false);
}

/**
 * v0.8.15.19 (B7: <ID>_ENV first, then ENV, then the <ID> default, then the default; the only rule): the only
 * order a Character's API key is looked up in — 1. <ID>_ENV, 2. ENV, 3. <ID>_DEF, 4. DEF (duplicates dropped). ENV is the
 * model's apiKeyEnv, DEF the default name of that key's slot. Sakana's slot follows apiKeyEnv: pay-as-you-go
 * (NAMAZU_API_KEY) and subscription (SAKANA_API_KEY) are separate contracts, so a pay-as-you-go model never falls to
 * the subscription key. Without a Character ID (no prefix) only ENV and DEF. Heaven's Door checks keys in this order too.
 * v0.8.19.53: OpenAI's and Anthropic's subscription credits had slots of their own in 0.8.19.50 to 52; the key is the same one.
 * v0.8.15.19: provider null is a key with no slot (an "openai-compatible" Embedding model): only <ID>_ENV and ENV.
 */
export function characterApiKeyCandidates(characterId: string | null, provider: ApiKeyProvider | null, configuredEnvName?: string): string[] {
    const modelEnv = configuredEnvName?.trim();
    const slotDefault = provider === null ? undefined : providerSlotDefault(provider, modelEnv);
    const env = modelEnv || slotDefault;
    const prefixed = (name: string | undefined) => characterId === null || !name ? null : characterModelApiKeyEnvName(characterId, name);
    return [...new Set([prefixed(env), env, prefixed(slotDefault), slotDefault].filter((name): name is string => Boolean(name)))];
}

/**
 * DEF of characterApiKeyCandidates: the default name of the key's slot. Sakana's follows apiKeyEnv (pay-as-you-go or the
 * subscription). v0.8.22.61 (several OpenAI-compatible routers): a router's model's is its apiKeyEnv itself, the key of its
 * own router (ROUTER_2_API_KEY); it never falls to the first router's key, which would be sent to another router's address.
 */
function providerSlotDefault(provider: ApiKeyProvider, modelEnv: string | undefined): string {
    if (provider === "sakana" && modelEnv === API_KEY_SLOT_ENVS.sakana_payg) return API_KEY_SLOT_ENVS.sakana_payg;
    if (provider === "router" && modelEnv) return modelEnv;
    return GLOBAL_API_KEY_ENVS[provider];
}

/**
 * v0.8.15.19 (B7): the Embedding model's API key, looked up in the same four steps as every other key of the Character
 * (characterApiKeyCandidates; ENV is the embedding's apiKeyEnv, DEF the default name of the openai / google slot).
 * characterId is this Character's own ID (config.ts ownCharacterId). Returns the variable that holds the key, or null.
 */
export function embeddingApiKey(characterId: string | null, provider: string, apiKeyEnv: string | undefined): { envName: string; key: string } | null {
    const keyProvider = provider === "openai" || provider === "google" ? provider : null;
    for (const envName of characterApiKeyCandidates(characterId, keyProvider, apiKeyEnv)) {
        const value = process.env[envName];
        if (usable(value)) return { envName, key: value!.trim() };
    }
    return null;
}

/**
 * Whether this Character has an API key for the model, looked up in characterApiKeyCandidates' order. An invalid
 * Character ID is an error (v0.8.15.19: it was silently looked up without the <ID>_ prefix); null (tools and tests
 * only) means no prefix.
 */
export function isCharacterModelApiKeyConfigured(
    characterId: string | null,
    provider: ApiKeyProvider,
    configuredEnvName?: string,
): boolean {
    const candidates = characterApiKeyCandidates(characterId, provider, configuredEnvName);
    try {
        resolveProviderApiKey(provider, candidates, "Character model availability", false);
        return true;
    } catch (error) {
        if (isApiKeyNotConfiguredError(error)) return false;
        throw error;
    }
}

/**
 * v0.8.15.163 (a Web search that needs nothing installed): the Brave Search API key of this
 * Character for a local LLM's Web search, looked up as <ID>_BRAVE_SEARCH_API_KEY, then BRAVE_SEARCH_API_KEY; or null.
 */
export function webSearchApiKey(characterId: string | null): string | null {
    const envName = API_KEY_SLOT_ENVS.brave_search;
    const names = characterId === null ? [envName] : [characterModelApiKeyEnvName(characterId, envName), envName];
    for (const name of names) if (usable(process.env[name])) return process.env[name]!.trim();
    return null;
}

/**
 * v0.8.19.153 ([Remove] of Akane Chat's [API keys / local LLM settings] left the Characters' keys): an empty key removes the
 * slot's name and every Character's own form of it (<ID>_<name>: characterApiKeyCandidates reads it first), in this .env and
 * in this process; the other slots' names are left. A key is saved under the slot's name, as before.
 */
function slotKeyValues(envName: string, key: string): Record<string, string> {
    if (key.trim()) return { [envName]: key };
    const own = new RegExp(`^[A-Z][A-Z0-9_]*_${envName}$`, "u"), slots = new Set(Object.values(API_KEY_SLOT_ENVS));
    const names = [...Object.keys(process.env), ...ownEnvNames()].filter((name) => own.test(name) && !slots.has(name));
    return Object.fromEntries([envName, ...names].map((name) => [name, ""]));
}
/** v0.8.19.153: the names this .env has (none: no .env). */
function ownEnvNames(): string[] {
    const text = storedText(ENV_PATH); // v0.8.22.23 (R10): through the one entry (an .env that could not be read was "no names")
    return text === null ? [] : [...text.matchAll(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/gmu)].map((match) => match[1]!);
}

function setApiKeyEnv(envName: string, key: string): boolean {
    if (key.includes("\n") || key.includes("\r")) throw new Error("API key must be a single line.");
    if (key.length > 4096) throw new Error("API key is too long.");
    writeOwnEnvValues(slotKeyValues(envName, key), ENV_PATH); // v0.8.15.121: the one .env writer (own-env.ts); v0.8.19.153: slotKeyValues
    return Boolean(key.trim());
}

export function setApiKeySlot(slot: string, key: string): { slot: string; configured: boolean; envName: string } {
    const envName = apiKeySlotEnv(slot); // v0.8.22.61: a router's slot too (router_2 …)
    if (!envName) throw new Error(`Unsupported API key slot: ${slot}`);
    return { slot, configured: setApiKeyEnv(envName, key), envName };
}
