/**
 * T191 (a new AI model usable from the day its service lists it): the AI models each AI service lists for the user's own key that
 * Yaori does not have. They are offered in the update window's [New AI models] beside the model catalog's (model-catalog.ts), and
 * [Add] adds one after it answered a small message (api-key-check.ts serviceModelRefusal). A service's list says the names, and
 * only some of the lists say more (the context, the pictures, the reasoning efforts, the price); what a list does not say is not
 * assumed: no price is shown, no effort is offered and none is sent (the service's own default), no pictures are given.
 * What is not offered: what Yaori has; what Yaori Lab has looked at and not taken (the model catalog's `listed`: the ids it has
 * seen, the day it looked, the words that name models not to talk with); where a list does not say which models talk, a name of
 * no family Yaori talks with (a video or picture model); a name that only points at another (-latest, a dated twin); a model its
 * service is retiring. Without the catalog's `listed` nothing is offered: the lists hold dozens of those.
 * Nothing here reads or writes a file.
 */
import { isObject } from "./api-key-check.ts";
import { withCustomModels } from "./custom-models.ts";
import { COMPANIES } from "../public/key-company.js"; // T350: the address each company's key is sent to
import { CAPABILITY_EFFORTS, type CapabilityEffort } from "./model-capabilities.ts";
import type { RawModels } from "./model-entry.ts";
import { maxTokensWithin } from "./models-file.ts";

type Row = Record<string, unknown>;
/** What a service's list says of one of its AI models. */
type Listed = { apiModel: string; name: string; released?: number; contextWindowTokens?: number; maxOutputTokens?: number; images?: boolean; efforts: CapabilityEffort[]; aliases: string[]; pricing?: { usdPer1MTokens: Array<{ input: number; output: number }> } };
/** What a list may not say, and the user can set in [Detailed settings]. */
type Unsaid = "contextWindowTokens" | "vision";
/** A service's list: whose key (the slot), the provider of its AI models, the address, and how a row reads (null: none to talk with, or one being retired). */
export type ServiceList = { slot: string; provider: string; url: string; read: (row: Row) => Listed | null; /** what its list never says of a model (model-catalog.ts unsaidValues) */ unsaid: readonly Unsaid[]; /** its list says the price, and as a name only the id */ priced?: true; /** its list holds other kinds of models too and does not say which ones talk */ mixed?: true };
/** What Yaori Lab has looked at of the services' lists (the model catalog's `listed`). */
export type LookedAt = { notChat: string[]; services: Record<string, { reviewedAt: string; seen: string[] }> };

const rowOf = (value: unknown): Row => (isObject(value) ? value : {});
const textOf = (value: unknown): string => (typeof value === "string" ? value.trim().replace(/\s+/gu, " ") : "");
const textsOf = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item) => typeof item === "string") : []);
const countOf = (value: unknown): number | undefined => (typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined);
/** A day a list gives (a date, or seconds since 1970), in milliseconds; undefined when it gives none (0 is none). */
function dayOf(value: unknown): number | undefined {
    const time = typeof value === "number" ? value * 1000 : Date.parse(textOf(value));
    return Number.isFinite(time) && time > 0 ? time : undefined;
}
const effortsOf = (names: readonly string[]): CapabilityEffort[] => CAPABILITY_EFFORTS.filter((effort) => names.includes(effort));
const supported = (value: unknown): boolean => rowOf(value).supported === true;
/** A model of that name, with no efforts and no other names until its row says some. */
const named = (id: unknown, name?: unknown): Listed => ({ apiModel: textOf(id), name: textOf(name) || textOf(id), efforts: [], aliases: [] });

function anthropicRow(row: Row): Listed | null {
    if (row.lifecycle !== undefined && row.lifecycle !== "active") return null;
    const can = rowOf(row.capabilities), effort = rowOf(can.effort);
    return { ...named(row.id, row.display_name), released: dayOf(row.created_at), contextWindowTokens: countOf(row.max_input_tokens), maxOutputTokens: countOf(row.max_tokens),
        images: supported(can.image_input), efforts: effortsOf(Object.keys(effort).filter((level) => supported(effort[level]))) };
}
function googleRow(row: Row): Listed | null {
    if (!textsOf(row.supportedGenerationMethods).includes("generateContent")) return null;
    return { ...named(textOf(row.name).replace(/^models\//u, ""), row.displayName), contextWindowTokens: countOf(row.inputTokenLimit), maxOutputTokens: countOf(row.outputTokenLimit) };
}
function deepseekRow(row: Row): Listed | null {
    const outputs = textsOf(row.output_modalities);
    if (outputs.length && !outputs.includes("text")) return null;
    return { ...named(row.id, row.name), contextWindowTokens: countOf(row.context_window), maxOutputTokens: countOf(row.max_output_tokens),
        images: textsOf(row.input_modalities).includes("image"), efforts: effortsOf(textsOf(rowOf(row.effort).supported_levels)) };
}
function mistralRow(row: Row): Listed | null {
    const can = rowOf(row.capabilities);
    if (can.completion_chat !== true || row.deprecation) return null;
    return { ...named(row.id), released: dayOf(row.released_at), contextWindowTokens: countOf(row.max_context_length),
        images: can.vision === true, efforts: effortsOf(textsOf(row.reasoning_efforts)), aliases: textsOf(row.aliases) };
}
const moonshotRow = (row: Row): Listed => ({ ...named(row.id), released: dayOf(row.created), contextWindowTokens: countOf(row.context_length), images: row.supports_image_in === true });
/** xAI gives its prices in US cents per 100 million tokens: a ten-thousandth is US dollars per 1M tokens. */
function xaiRow(row: Row): Listed | null {
    const outputs = textsOf(row.output_modalities), input = countOf(row.prompt_text_token_price), output = countOf(row.completion_text_token_price);
    if (outputs.length && !outputs.includes("text")) return null;
    return { ...named(row.id), released: dayOf(row.created), images: textsOf(row.input_modalities).includes("image"), aliases: textsOf(row.aliases),
        ...(input && output ? { pricing: { usdPer1MTokens: [{ input: input / 10_000, output: output / 10_000 }] } } : {}) };
}
/** OpenAI, Meta and Sakana: the name, and the day it was made; OpenAI's shutdown_date is one being retired. */
const namesRow = (row: Row): Listed | null => (row.shutdown_date ? null : { ...named(row.id), released: dayOf(row.created) });

const NAMES_ONLY = ["contextWindowTokens", "vision"] as const;
export const SERVICE_LISTS: readonly ServiceList[] = [
    { slot: "anthropic", provider: "anthropic", url: `${COMPANIES.anthropic.base}/models?limit=1000`, read: anthropicRow, unsaid: [] },
    { slot: "deepseek", provider: "deepseek", url: `${COMPANIES.deepseek.base}/models`, read: deepseekRow, unsaid: [] },
    { slot: "google", provider: "google", url: `${COMPANIES.google.base}/models?pageSize=1000`, read: googleRow, unsaid: ["vision"], mixed: true },
    { slot: "meta", provider: "meta", url: `${COMPANIES.meta.base}/models`, read: namesRow, unsaid: NAMES_ONLY, mixed: true },
    { slot: "mistral", provider: "mistral", url: `${COMPANIES.mistral.base}/models`, read: mistralRow, unsaid: [] },
    { slot: "moonshot", provider: "moonshot", url: `${COMPANIES.moonshot.base}/models`, read: moonshotRow, unsaid: [], mixed: true },
    { slot: "openai", provider: "openai", url: `${COMPANIES.openai.base}/models`, read: namesRow, unsaid: NAMES_ONLY, mixed: true },
    { slot: "sakana_subscription", provider: "sakana", url: `${COMPANIES.sakana.base}/models`, read: namesRow, unsaid: NAMES_ONLY, mixed: true },
    { slot: "sakana_payg", provider: "sakana", url: `${COMPANIES.sakana.base}/models`, read: namesRow, unsaid: NAMES_ONLY, mixed: true },
    { slot: "xai", provider: "xai", url: `${COMPANIES.xai.base}/language-models`, read: xaiRow, unsaid: ["contextWindowTokens"], priced: true },
];

const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string" && item !== "");
const isReview = (value: unknown): boolean => isObject(value) && dayOf(value.reviewedAt) !== undefined && isTexts(value.seen);
/** The model catalog's `listed`, or null when it is not one. */
export function lookedAtOf(value: unknown): LookedAt | null {
    if (!isObject(value) || !isTexts(value.notChat) || !isObject(value.services) || !Object.values(value.services).every(isReview)) return null;
    return value as LookedAt;
}

/** The name a dated twin or a -latest name points at (the name, a hyphen and a day in four or eight digits, with or without hyphens), or null. */
const pointsAt = (id: string): string | null => /^(.+)-(?:latest|\d{4}-\d{2}-\d{2}|\d{8}|\d{4})$/u.exec(id)?.[1] ?? null;
/** The family of a name: its words before the first with a digit ("gpt-6.3-astra": "gpt"; "muse-ember-1.1": "muse-ember"); "" when it begins with one. */
const familyOf = (id: string): string => { const words = id.toLowerCase().split("-"), at = words.findIndex((word) => /\d/u.test(word)); return (at < 0 ? words : words.slice(0, at)).join("-"); };
/** Whether a name is of a family of the `known` ones, or of a branch of it ("fugu-mini" of "fugu"). */
function isKin(id: string, known: readonly string[]): boolean {
    const family = familyOf(id);
    return known.map(familyOf).some((of) => of !== "" && (family === of || family.startsWith(`${of}-`)));
}
/** The AI models of a service's answer that are new to Yaori: `known` are the names of the service's AI models it has to talk with. */
export function newModelsOf(service: ServiceList, answer: unknown, looked: LookedAt, known: readonly string[]): Listed[] {
    const has = (id: string): boolean => known.includes(id);
    const review = looked.services[service.provider], body = rowOf(answer), rows = body.data ?? body.models;
    if (!Array.isArray(rows)) throw new Error("the answer has no list of models");
    if (!review) return [];
    const listed = rows.filter(isObject).map(service.read).filter((item): item is Listed => item !== null && item.apiModel !== "");
    const ids = new Set(listed.map((item) => item.apiModel)), seen = new Set(review.seen), since = dayOf(review.reviewedAt)!;
    const isNew = (item: Listed): boolean => ![item.apiModel, ...item.aliases].some((id) => has(id) || seen.has(id)) && !(item.released !== undefined && item.released <= since);
    const isChat = (id: string): boolean => (!service.mixed || isKin(id, known)) && !looked.notChat.some((word) => id.toLowerCase().includes(word.toLowerCase()));
    const isTwin = (id: string): boolean => { const of = pointsAt(id); return of !== null && (id.endsWith("-latest") || ids.has(of) || has(of)); };
    return listed.filter((item, index) => isNew(item) && isChat(item.apiModel) && !isTwin(item.apiModel) && listed.findIndex((other) => other.apiModel === item.apiModel) === index);
}

/** The longest answer asked of a listed AI model whose list allows more (the shipped AI models' common value, room for the reasoning). */
const MAX_TOKENS = 16384;
/**
 * The entry of models.json a listed AI model becomes: its own Aux model, no fallback, no effort chosen. Its id is its name at the
 * service, as the shipped AI models' is (a release that ships it later takes the entry's place); a name or a label another AI
 * model has (`offered`: one of another service offered beside it) is told apart. An error when the file cannot take it.
 */
export function listedEntry(source: RawModels, service: ServiceList, apiKeyEnv: string, item: Listed, offered: (id: string) => boolean): Row {
    const models = source.models as Row[], sibling = models.find((entry) => entry.provider === service.provider && isObject(entry.visionLimits));
    const id = offered(item.apiModel) || models.some((entry) => entry.id === item.apiModel) ? `${service.provider}-${item.apiModel}` : item.apiModel;
    const taken = models.some((entry) => textOf(entry.label).toLowerCase() === item.name.toLowerCase());
    const wanted = Math.min(MAX_TOKENS, item.maxOutputTokens ?? MAX_TOKENS);
    const entry: Row = {
        id, label: taken ? `${item.name} (${item.apiModel})` : item.name, provider: service.provider, apiModel: item.apiModel, auxModel: id, apiKeyEnv, selectable: true,
        maxTokens: maxTokensWithin(wanted, item.contextWindowTokens),
        ...(item.contextWindowTokens ? { contextWindowTokens: Math.min(item.contextWindowTokens, 2_000_000) } : {}),
        capabilities: { reasoningEnabled: [], efforts: item.efforts, temperature: false, verbosity: [] },
        ...(item.pricing ? { pricing: item.pricing } : {}),
        ...(item.images ? { vision: true, ...(sibling ? { visionLimits: structuredClone(sibling.visionLimits) } : {}) } : {}),
        fallback: [],
    };
    withCustomModels(source, { add: [entry], remove: [] });
    return entry;
}
