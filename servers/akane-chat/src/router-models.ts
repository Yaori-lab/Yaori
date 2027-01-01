/**
 * v0.8.19.219 (the row "OpenAI-compatible router" of [API keys / local LLM settings]: a router's URL and API key; its list of models
 * received, the ones to use checked in that list, and those become AI models of the pull-downs [Default AI model] and [AI model]): an
 * OpenAI-compatible router (OpenRouter, OrcaRouter, Vercel AI Gateway, LiteLLM …) answers GET {URL}/models with its models. Each
 * model checked is a custom AI model of its own (custom-model-files.ts: IC-Source's models.json and a request to every Character),
 * provider "router", called at the router's URL with the router's key (ROUTER_API_KEY). What a router's list says of a model is
 * used where it says it: its name, its price per token (shown per 1M tokens in the pull-downs), its context length, the largest
 * answer it gives, whether it takes pictures; what it does not say is not assumed (no price shown, no pictures given).
 * [Update list] receives the list again: a model checked before that the router no longer lists stays, marked as not offered.
 * v0.8.22.45: the Embedding models of the list are offered too (routerEmbeddingsOf); one checked is an entry of embeddingModels,
 * provider "router", asked at the router's URL with the router's key, and chosen in an AI model's [Detailed settings] like any other.
 * v0.8.22.48: and the image models of the list (routerImagesOf); one checked is an entry of imageModels, provider "router", asked
 * as OpenAI's image models are (POST {URL}/images/generations) at the router's URL with the router's key, and chosen like any
 * other image model (an AI model's [Detailed settings], an image partner).
 * v0.8.22.61 (several routers): a change is of one router (`RouterAt`: its URL and the slot of its key, router-slots.ts). Its
 * entries are the router's entries whose apiKeyEnv is that router's key (ROUTER_API_KEY, ROUTER_2_API_KEY …); a new entry
 * gets that key and the router's mark in its name ("(router)", "(router 2)" …); the entries of the other routers are not touched.
 * Nothing here reads or writes a file or the network.
 */
import { ModelDetailsError } from "./model-entry.ts";
import { maxTokensWithin, urlHasQueryOrFragment } from "./models-file.ts"; // v0.8.22.63: the one rule of "?" and "#"; v0.8.22.94: of the answer's limit
import { routerKeyEnv, routerKeyOfModel, routerMark } from "./router-slots.ts";
import { ROUTER_EMBEDDING_PROVIDER, ROUTER_IMAGE_PROVIDER } from "./custom-models.ts"; // v0.8.22.45, v0.8.22.48

export const ROUTER_PROVIDER = "router";
/** The longest answer a router's model is asked for when its list names none (the shipped AI models' common value). */
const DEFAULT_MAX_TOKENS = 8192;
/** What a router lists that is not a model to talk with (Vercel's `type`, and the like). */
const NOT_CHAT_TYPES = new Set(["embedding", "image", "video", "audio", "speech", "transcription", "rerank", "moderation"]);

/** v0.8.22.61: the router a change is of: its URL and the slot of its key ("router", "router_2" …). */
export type RouterAt = { url: string; slot: string };
/** v0.8.22.61: the name of the key of the router of `at` (its entries' apiKeyEnv). */
export function routerEnvOf(at: Pick<RouterAt, "slot">): string {
    const env = routerKeyEnv(at.slot);
    if (!env) throw new ModelDetailsError(400, `${at.slot} is no router's slot.`);
    return env;
}
/** v0.8.22.61: whether an entry of models.json is of the router whose key is `env` (its provider, and its apiKeyEnv: none, the first router's). */
export const ofRouter = (entry: Record<string, unknown>, provider: string, env: string): boolean => entry.provider === provider && routerKeyOfModel(entry.apiKeyEnv) === env;

export type RouterModelInfo = { id: string; name: string; input?: number; output?: number; contextWindowTokens?: number; maxOutputTokens?: number; images: boolean };
type Entry = Record<string, unknown>;
type Listed = { id?: unknown; name?: unknown; display_name?: unknown; type?: unknown; pricing?: Record<string, unknown>; context_length?: unknown; context_window?: unknown; max_tokens?: unknown;
    top_provider?: { context_length?: unknown; max_completion_tokens?: unknown }; architecture?: { input_modalities?: unknown; output_modalities?: unknown } };

/**
 * The router's /v1 URL: http or https, no user, query or fragment, no slash at the end. v0.8.22.62: in the URL's standard form
 * (the scheme and the host in small letters, no default port), so that one address is one text: the URL saved, the one asked for
 * its list, and another router's URL (one address is one router: a host differing in capitals only is the same router).
 */
export function routerUrlOf(value: unknown): string {
    const text = typeof value === "string" ? value.trim().replace(/\/+$/u, "") : "";
    let parsed: URL;
    try { parsed = new URL(text); } catch { throw new ModelDetailsError(400, "Enter the router's URL (for example https://openrouter.ai/api/v1)."); }
    // v0.8.22.63: a "?" or "#" with nothing after it is a query or a fragment too (models-file.ts urlHasQueryOrFragment)
    if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.username || parsed.password || urlHasQueryOrFragment(text)) {
        throw new ModelDetailsError(400, "The router's URL must be an http or https URL without a user, a query or a fragment.");
    }
    return parsed.href.replace(/\/+$/u, "");
}

/** A whole positive number of a list, or undefined. */
const count = (...values: unknown[]): number | undefined => values.map(Number).find((value) => Number.isInteger(value) && value > 0);
/** A price of a list (a text or a number of US dollars), or undefined when it is not one. */
function priceOf(value: unknown): number | undefined {
    const number = typeof value === "string" && value.trim() ? Number(value) : typeof value === "number" ? value : NaN;
    return Number.isFinite(number) && number >= 0 ? number : undefined;
}
/** v0.8.19.221: the largest price per 1M tokens models.json takes (models-file.ts); a price above it is not one (left out). */
const MOST_PRICE = 100000;
/**
 * v0.8.19.221 (Together AI: its list gives its prices per 1M tokens, 0.3, where OpenRouter's and Vercel's give them per token,
 * 0.0000003; read as per token, they were a million times too dear and models.json refused the save): what a list's prices are
 * multiplied by to be per 1M tokens. No model costs 0.001 dollars a token ($1,000 per 1M tokens), so a list with a price above
 * it gives its prices per 1M tokens (1); else per token (1e6). One list has one unit.
 */
function priceScale(items: readonly Listed[]): number {
    for (const { pricing } of items) {
        const most = Math.max(priceOf(pricing?.prompt ?? pricing?.input) ?? 0, priceOf(pricing?.completion ?? pricing?.output) ?? 0);
        if (most > 0.001) return 1;
    }
    return 1e6;
}
/** A price of a list as US dollars per 1M tokens (v0.8.19.221: in the list's unit, `scale`), or undefined when it is not a price. */
function perMillion(value: unknown, scale: number): number | undefined {
    const price = priceOf(value);
    const million = price === undefined ? undefined : Math.round(price * scale * 1e6) / 1e6;
    return million !== undefined && million <= MOST_PRICE ? million : undefined;
}
/** v0.8.19.221: a listed model's name (OpenRouter's and Vercel's `name`, Together AI's `display_name`), else its id. */
function nameOf(item: Listed, id: string): string {
    const name = [item.name, item.display_name].find((value) => typeof value === "string" && value.trim());
    return typeof name === "string" ? name.trim().replace(/\s+/gu, " ") : id;
}
const textsOf = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

/** Whether a listed model answers in text (not an Embedding, image, video or speech model by its type or its outputs). */
function talks(item: Listed): boolean {
    if (typeof item.type === "string" && NOT_CHAT_TYPES.has(item.type)) return false;
    const outputs = textsOf(item.architecture?.output_modalities);
    return !outputs.length || outputs.includes("text");
}
/** The price per 1M tokens a list gives (OpenRouter's prompt and completion, or input and output), both or none. */
function listedPrice(pricing: Record<string, unknown> | undefined, scale: number): { input?: number; output?: number } {
    const input = perMillion(pricing?.prompt ?? pricing?.input, scale), output = perMillion(pricing?.completion ?? pricing?.output, scale);
    return input !== undefined && output !== undefined ? { input, output } : {};
}
/**
 * A router's name of a model that models.json takes as `apiModel` (not empty, one line, 160 characters at most). v0.8.22.43: one
 * rule for a model of a router's list and for one typed by name in the router's window.
 */
export function isRouterModelId(id: string): boolean {
    return id !== "" && id.length <= 160 && !/[\r\n]/u.test(id);
}
/** One model of a router's list, or null when it is not one to talk with (no id, too long an id, a model that does not answer in text). */
function listedModel(item: Listed, scale: number): RouterModelInfo | null {
    const id = typeof item.id === "string" ? item.id.trim() : "";
    if (!isRouterModelId(id) || !talks(item)) return null;
    const name = nameOf(item, id);
    const context = count(item.context_length, item.context_window, item.top_provider?.context_length);
    const most = count(item.top_provider?.max_completion_tokens, item.max_tokens);
    return {
        id, name, ...listedPrice(item.pricing, scale),
        ...(context ? { contextWindowTokens: context } : {}), ...(most ? { maxOutputTokens: most } : {}),
        images: textsOf(item.architecture?.input_modalities).includes("image"),
    };
}

/** v0.8.22.45: an Embedding model of a router: its name at the router, its name, its price per 1M tokens and its number of dimensions where they are known. */
export type RouterEmbeddingInfo = { id: string; name: string; input?: number; size?: number };
/** What a list says of an item that is an Embedding model (Vercel's and Together AI's `type`; OpenRouter's output). */
function isEmbeddingModel(item: unknown): item is Listed {
    if (!item || typeof item !== "object") return false;
    const listed = item as Listed;
    return listed.type === "embedding" || textsOf(listed.architecture?.output_modalities).some(isEmbeddingOutput);
}
const isEmbeddingOutput = (output: string): boolean => output === "embeddings" || output === "embedding";
/**
 * v0.8.22.45: the Embedding models of a router's list (the items of GET /models, every page), by name; each id once. The unit of
 * their prices is read from them alone.
 */
export function routerEmbeddingsOf(items: readonly unknown[]): RouterEmbeddingInfo[] {
    const listed = items.filter(isEmbeddingModel), scale = priceScale(listed), seen = new Set<string>();
    const models: RouterEmbeddingInfo[] = [];
    for (const item of listed) {
        const model = listedEmbedding(item, scale);
        if (!model || seen.has(model.id)) continue;
        seen.add(model.id);
        models.push(model);
    }
    return models.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true }));
}
/** One Embedding model of a router's list, or null when its id is none models.json takes. */
function listedEmbedding(item: Listed, scale: number): RouterEmbeddingInfo | null {
    const id = typeof item.id === "string" ? item.id.trim() : "";
    if (!isRouterModelId(id)) return null;
    const input = perMillion(item.pricing?.prompt ?? item.pricing?.input, scale);
    return { id, name: nameOf(item, id), ...(input === undefined ? {} : { input }) };
}
/** A new entry of embeddingModels for a router's Embedding model: asked at the router's URL with the router's key. */
function routerEmbeddingEntryOf(info: RouterEmbeddingInfo, at: RouterAt, id: string): Entry {
    return {
        id, label: routerModelLabel(info.name, at.slot), provider: ROUTER_EMBEDDING_PROVIDER, model: info.id, baseUrl: at.url, apiKeyEnv: routerEnvOf(at),
        ...(info.size ? { size: info.size } : {}),
        ...(info.input === undefined ? {} : { pricing: { usdPer1MTokens: [{ input: info.input, output: 0 }] } }),
    };
}
/** v0.8.22.48: an image model of a router: its name at the router, and its name. */
export type RouterImageInfo = { id: string; name: string };
/**
 * What a list says of an item that is an image model: its `type` (Vercel's, Together AI's), or that it gives pictures and no
 * text (OpenRouter's outputs; a model that gives both is one to talk with).
 */
function isImageModel(item: unknown): item is Listed {
    if (!item || typeof item !== "object") return false;
    const listed = item as Listed, outputs = textsOf(listed.architecture?.output_modalities);
    return listed.type === "image" || (outputs.includes("image") && !outputs.includes("text"));
}
/** v0.8.22.48: the image models of a router's list (the items of GET /models, every page), by name; each id once. */
export function routerImagesOf(items: readonly unknown[]): RouterImageInfo[] {
    const seen = new Set<string>(), models: RouterImageInfo[] = [];
    for (const item of items.filter(isImageModel)) {
        const id = typeof item.id === "string" ? item.id.trim() : "";
        if (!isRouterModelId(id) || seen.has(id)) continue;
        seen.add(id);
        models.push({ id, name: nameOf(item, id) });
    }
    return models.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true }));
}
/** A new entry of imageModels for a router's image model: asked at the router's URL with the router's key (the size and the wait: models.json's own). */
function routerImageEntryOf(info: RouterImageInfo, at: RouterAt, id: string): Entry {
    return { id, label: routerModelLabel(info.name, at.slot), provider: ROUTER_IMAGE_PROVIDER, model: info.id, baseUrl: at.url, apiKeyEnv: routerEnvOf(at) };
}
/** An item of a router's list that is a model to talk with. */
function isTalkingModel(item: unknown): item is Listed {
    return Boolean(item) && typeof item === "object" && talks(item as Listed);
}

/** The models of a router's answer to GET /models ({ data: [...] }, or the list itself), by name; each id once. */
export function routerModelsOf(body: unknown): RouterModelInfo[] {
    const list = Array.isArray(body) ? body : Array.isArray((body as { data?: unknown } | null)?.data) ? (body as { data: unknown[] }).data : null;
    if (!list) throw new ModelDetailsError(502, "The router's answer to GET /models has no list of models (data).");
    // v0.8.19.222 (test review of 0.8.19.221, U2): the unit is read from the models to talk with only (an image model's price, in
    // a unit of its own, no longer changes the others')
    const seen = new Set<string>(), scale = priceScale(list.filter(isTalkingModel));
    const models = list.flatMap((item) => {
        const model = item && typeof item === "object" ? listedModel(item as Listed, scale) : null;
        if (!model || seen.has(model.id)) return [];
        seen.add(model.id);
        return [model];
    });
    return models.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true }));
}

/** An id of models.json for a router's model ("router-" and its id, letters, digits, '.', '_', '-'; 80 at most) that `taken` lacks. */
export function routerModelId(apiModel: string, taken: ReadonlySet<string>): string {
    const base = `router-${apiModel.replace(/[^A-Za-z0-9._-]+/gu, "-").replace(/^-+|-+$/gu, "")}`.slice(0, 76);
    for (let n = 1; ; n++) {
        const id = n === 1 ? base : `${base}-${n}`;
        if (!taken.has(id)) return id;
    }
}

/** The name of a router's model in the pull-downs: its name and "(router)" (v0.8.22.61: "(router 2)" … of the other routers), 120 characters at most. */
function routerModelLabel(name: string, slot: string): string {
    const mark = routerMark(slot);
    return `${name.slice(0, 118 - mark.length)} ${mark}`; // the first router's: 110 characters of the name, as before
}

/** What a router's list says of a model, written into its entry (a value it does not say is left as the entry has it). */
function listedFields(info: RouterModelInfo, url: string): Entry {
    return {
        baseUrl: url,
        ...(info.contextWindowTokens ? { contextWindowTokens: info.contextWindowTokens } : {}),
        ...(info.images ? { vision: true } : {}),
        ...(info.input !== undefined && info.output !== undefined ? { pricing: { usdPer1MTokens: [{ input: info.input, output: info.output }] } } : {}),
    };
}

/** A new AI model of a router's model: its own Aux model, no fallback, the default Embedding. */
export function routerEntryOf(info: RouterModelInfo, at: RouterAt, id: string): Entry {
    return {
        id, label: routerModelLabel(info.name, at.slot), provider: ROUTER_PROVIDER, apiModel: info.id, apiKeyEnv: routerEnvOf(at), auxModel: id, fallback: [],
        selectable: true, maxTokens: maxTokensWithin(Math.min(info.maxOutputTokens ?? DEFAULT_MAX_TOKENS, DEFAULT_MAX_TOKENS), info.contextWindowTokens), // v0.8.22.94 (T80, R14)
        ...listedFields(info, at.url), custom: true,
    };
}

/**
 * v0.8.22.75 (R17): what a model of the router is used as, by name, and by whom (`names`): a page words it in its reader's
 * language; `modelUseText` is the English sentence (the log, the error of a refused removal).
 */
export type ModelUse = { use: "default" | "character" | "auxOrFallback" | "embedding" | "imageOf" | "imagePartner"; names: string[] };
const USE_TEXTS: Readonly<Record<ModelUse["use"], (names: string) => string>> = {
    default: () => "the default AI model",
    character: (names) => `the AI model of ${names}`,
    auxOrFallback: (names) => `the Aux model, the deliberation model or a fallback of ${names}`,
    embedding: (names) => `the Embedding model of ${names}`,
    imageOf: (names) => `an image model of ${names}`,
    imagePartner: (names) => `the image model of ${names}`,
};
const modelUseText = (used: ModelUse): string => USE_TEXTS[used.use](used.names.join(", "));
export type KeptModel = { label: string; reason: string } & ModelUse;
export type RouterChange = { add: Entry[]; remove: string[]; kept: KeptModel[]; skipped: string[]; unlisted: string[] };
/**
 * v0.8.22.45: what the router's entries of one list of models.json are (the AI models; the Embedding models): their provider,
 * the field that holds a model's name at the router, how a new entry is made of what is known of a model, and what an entry
 * there becomes with what is known now.
 */
type RouterListing<Info> = { provider: string; nameField: "apiModel" | "model"; made: (info: Info, at: RouterAt, id: string) => Entry; refreshed: (entry: Entry, info: Info | undefined, url: string) => Entry };
const AI_MODELS: RouterListing<RouterModelInfo> = { provider: ROUTER_PROVIDER, nameField: "apiModel", made: routerEntryOf, refreshed: refreshedEntry };
/** An Embedding model there (and a custom AI model made from a router's) follows the router's URL and keeps everything else (its floor, its time-out, its price). */
const atUrl = (entry: Entry, _info: unknown, url: string): Entry => ({ ...structuredClone(entry), baseUrl: url });
const EMBEDDING_MODELS: RouterListing<RouterEmbeddingInfo> = { provider: ROUTER_EMBEDDING_PROVIDER, nameField: "model", made: routerEmbeddingEntryOf, refreshed: atUrl };
/** v0.8.22.48: an image model there follows the router's URL and keeps everything else (its size, its wait). */
const IMAGE_MODELS: RouterListing<RouterImageInfo> = { provider: ROUTER_IMAGE_PROVIDER, nameField: "model", made: routerImageEntryOf, refreshed: atUrl };

/**
 * The change of models.json (`models`: IC-Source's AI models) for the router's models checked (`chosen`: their ids at the router)
 * with the router's list (`listed`) at its URL (`at`; v0.8.22.61: and of its key: the other routers' entries are not its own). A model checked for the first time becomes an AI model (a name another AI model has:
 * left out, in `skipped`); one already there keeps its own settings and gets what the list says now (and the URL); one the router no
 * longer lists keeps its entry (in `unlisted`, its URL followed); the custom AI models made from one (the same name at the router)
 * get the URL and keep everything else, so that the router's key goes to no former address; one no longer checked is removed, unless `inUse` says why it is
 * kept (in `kept`). Only entries that change are in `add`.
 */
export function routerChange(models: readonly Entry[], listed: readonly RouterModelInfo[], chosen: readonly string[], at: RouterAt, inUse: (id: string) => ModelUse | null): RouterChange {
    return listingChange(AI_MODELS, models, listed, chosen, at, inUse);
}
/**
 * v0.8.22.45: the same change of embeddingModels (`entries`: IC-Source's) for the router's Embedding models checked, with what is
 * known of them (`known`: the router's list, and the ones typed by name that answered).
 */
export function routerEmbeddingChange(entries: readonly Entry[], known: readonly RouterEmbeddingInfo[], chosen: readonly string[], at: RouterAt, inUse: (id: string) => ModelUse | null): RouterChange {
    return listingChange(EMBEDDING_MODELS, entries, known, chosen, at, inUse);
}
function listingChange<Info extends { id: string; name: string }>(listing: RouterListing<Info>, entries: readonly Entry[], known: readonly Info[], chosen: readonly string[], at: RouterAt, inUse: (id: string) => ModelUse | null): RouterChange {
    const env = routerEnvOf(at), own = entries.filter((entry) => ofRouter(entry, listing.provider, env)); // v0.8.22.61: this router's entries only
    const change: RouterChange = { add: [], remove: [], kept: [], skipped: [], unlisted: [] };
    settleUnchecked(change, own, chosen, inUse, listing.nameField);
    // v0.8.19.222 (test review of 0.8.19.221, U1): a name is taken only by an AI model that stays (one this save removes gives its
    // name to the model that replaces it; before, the new one was left out and the old one removed, so neither was there). Its id
    // stays taken, so that a Character's request never adds and removes one id at once.
    const leaving = new Set(change.remove);
    const ids = new Set(entries.map((entry) => String(entry.id)));
    const labels = new Set(entries.filter((entry) => !leaving.has(String(entry.id))).map((entry) => String(entry.label ?? "").toLowerCase()));
    for (const name of new Set(chosen)) {
        const info = known.find((item) => item.id === name);
        const [entry, ...copies] = own.filter((item) => item[listing.nameField] === name);
        if (entry) {
            keepEntry(change, entry, info === undefined, listing.refreshed(entry, info, at.url));
            for (const copy of copies) keepEntry(change, copy, false, atUrl(copy, info, at.url)); // the custom AI models made from it: at the router's URL too
            continue;
        }
        if (!info) continue; // neither known nor kept: nothing to make
        const label = routerModelLabel(info.name, at.slot);
        if (labels.has(label.toLowerCase())) { change.skipped.push(label); continue; }
        const id = routerModelId(name, ids);
        ids.add(id); labels.add(label.toLowerCase());
        change.add.push(listing.made(info, at, id));
    }
    return change;
}

/** The router's entries no longer checked: removed, unless `inUse` says why one is kept (in `kept`). */
function settleUnchecked(change: RouterChange, own: readonly Entry[], chosen: readonly string[], inUse: (id: string) => ModelUse | null, nameField: "apiModel" | "model"): void {
    for (const entry of own) {
        if (chosen.includes(String(entry[nameField]))) continue;
        const used = inUse(String(entry.id));
        if (used) change.kept.push({ label: String(entry.label ?? entry.id), reason: modelUseText(used), ...used }); else change.remove.push(String(entry.id));
    }
}

/**
 * v0.8.19.222 (static analysis of 0.8.19.221, 06): the router's AI models checked that this save leaves as they are. They are handed
 * to every Character again with the change, so that one whose folder could not take them at an earlier save gets them now (before,
 * the same save again changed nothing and handed nothing).
 */
export function routerEntriesUnchanged(models: readonly Entry[], chosen: readonly string[], change: RouterChange, at: RouterAt): Entry[] {
    return entriesUnchanged(AI_MODELS, models, chosen, change, at);
}
/** v0.8.22.48: the same change of imageModels (`entries`: IC-Source's) for the router's image models checked. */
export function routerImageChange(entries: readonly Entry[], known: readonly RouterImageInfo[], chosen: readonly string[], at: RouterAt, inUse: (id: string) => ModelUse | null): RouterChange {
    return listingChange(IMAGE_MODELS, entries, known, chosen, at, inUse);
}
/** v0.8.22.48: the router's image models checked that a save leaves as they are (handed to the Characters again). */
export function routerImagesUnchanged(entries: readonly Entry[], chosen: readonly string[], change: RouterChange, at: RouterAt): Entry[] {
    return entriesUnchanged(IMAGE_MODELS, entries, chosen, change, at);
}
/** v0.8.22.45: the same for the router's Embedding models checked. */
export function routerEmbeddingsUnchanged(entries: readonly Entry[], chosen: readonly string[], change: RouterChange, at: RouterAt): Entry[] {
    return entriesUnchanged(EMBEDDING_MODELS, entries, chosen, change, at);
}
/** v0.8.22.61: of the router of `at` only (another router's entry of a model of the same name is not this one's). */
function entriesUnchanged<Info>(listing: RouterListing<Info>, entries: readonly Entry[], chosen: readonly string[], change: RouterChange, at: RouterAt): Entry[] {
    const changed = new Set(change.add.map((entry) => String(entry.id))), env = routerEnvOf(at);
    const leftAsItIs = (entry: Entry): boolean => ofRouter(entry, listing.provider, env) && chosen.includes(String(entry[listing.nameField])) && !changed.has(String(entry.id));
    return entries.filter(leftAsItIs);
}

/** An entry of the router already there, with what is known of it now; not known (`unlisted`): said so; in `add` when it changes. */
function keepEntry(change: RouterChange, entry: Entry, unlisted: boolean, next: Entry): void {
    if (unlisted) change.unlisted.push(String(entry.label ?? entry.id));
    if (JSON.stringify(next) !== JSON.stringify(entry)) change.add.push(next);
}
/**
 * An entry with what the list says now. v0.8.19.222 (static analysis of 0.8.19.221, 08): a model the list says takes no pictures
 * any more loses `vision` (before, it kept it, and a Character sent it pictures the router refused).
 */
function refreshedEntry(entry: Entry, info: RouterModelInfo | undefined, url: string): Entry {
    const next: Entry = { ...structuredClone(entry), ...(info ? listedFields(info, url) : { baseUrl: url }) };
    if (info && !info.images) delete next.vision;
    // v0.8.22.94 (T80, R14): a context the list now says smaller than the answer's limit (8192 when none is written) leaves room for the input
    const most = typeof next.maxTokens === "number" ? next.maxTokens : DEFAULT_MAX_TOKENS, fitting = maxTokensWithin(most, next.contextWindowTokens as number | undefined);
    if (fitting !== most) next.maxTokens = fitting;
    return next;
}
