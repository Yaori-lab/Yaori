/**
 * v0.8.19.53 (a column of the pay-as-you-go cost in LLM Activity's Download CSV; the image generation models' answers have token counts, used too): the pay-as-you-go cost of a call in the month's usage CSV (call-log.ts
 * usageCsv, the column paygCostUsd), from the prices of IC-Source's config/models.json (models-file.ts ModelPricing: US
 * dollars per 1M tokens in periods, each until its `until`):
 * - an AI model (models[], by its ID), an image model (imageModels[], by its ID) or an Embedding model (embeddingModels[], by
 *   its ID or its API model, which an Embedding call is recorded by);
 * - the price of the period the call finished in, so a promotion counts as it was;
 * - a model of a flat rate (subscriptionUsdPerMonth, Sakana's) is priced as its pay-as-you-go twin (the same maker and name),
 *   since the column assumes pay-as-you-go;
 * - tokens unknown (of a side priced above 0: A60-08), a model or a price unknown (a local model, an image model priced per picture): empty.
 * The file is read when a CSV is asked for (a price changed by an update counts at once); no file gives no prices, and a file
 * that cannot be read is that request's error (v0.8.20.17, R10; it gave no prices). IC-Source is where the layout has it (install-layout: a server's folder is servers/<name>, two levels below the
 * root; IC-Source is <root>/independent-character-source). Only read; nothing here is billed.
 */
import { storedJson, storedShape, storedTime, type StoredPart } from "./stored-file.ts";
import path from "node:path";
import { fileURLToPath } from "node:url";

type Prices = { input?: number; output?: number; cacheRead?: number; cacheWrite?: number };
type Period = Prices & { longPrompt?: Prices & { overTokens: number }; until?: string };
type Entry = { id: string; label?: string; provider?: string; model?: string; pricing?: { usdPer1MTokens?: Period[] } };
/** What of a models.json the prices are read from. */
export type PricedModels = { models: Entry[]; imageModels?: Entry[]; embeddingModels: Entry[] };
/**
 * v0.8.22.3 (R10): the parts of IC-Source's models.json this reads, each looked at (a list that was not a list read as no models, an
 * entry that was not an object was passed over, a price that was not a number or an end that was not a time read as "no price").
 * A period may have no price (the underlying model's rate); the list of the image models may be absent, as IC-Source (whose file it is) reads the file; that of the Embedding models may not.
 */
const PRICED = { id: "string", "pricing?": { "usdPer1MTokens?": [{ "input?": "number", "output?": "number", "cacheRead?": "number", "cacheWrite?": "number",
    "longPrompt?": { overTokens: "number", input: "number", output: "number", "cacheRead?": "number", "cacheWrite?": "number" }, "until?": storedTime }] } } as const;
const PRICED_MODELS: StoredPart = { models: [{ ...PRICED, label: "string", provider: "string" }], "imageModels?": [PRICED], embeddingModels: [{ ...PRICED, model: "string" }] };

/** IC-Source's config/models.json, from this file (servers/llm-activity/src). */
export const DEFAULT_MODELS_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "independent-character-source", "config", "models.json");

/**
 * T342: of a call's input tokens, those the AI service read back from what it had kept (`reused`) and those it kept for later
 * calls (`kept`); null: the service told none.
 */
export type InputParts = { reused: number | null; kept: number | null };
/**
 * The price book: the cost in US dollars of a call (null: not known). T342: the parts of the input the service read back or
 * kept are counted at the period's prices of that (cacheRead, cacheWrite), the rest of the input at its input price; a period
 * without such a price counts that part at its input price (the cost as it would be with nothing kept). A period with prices of
 * a long prompt (longPrompt, a model priced by the length of the prompt) counts a call whose input, its parts read back and kept
 * too, is over that many tokens at those prices, all of its tokens. The record has one count for a call: a call the Character
 * made as several requests (a web search's rounds) is judged by their sum.
 */
export type PriceBook = (modelId: string, completedAt: number, inputTokens: number | null, outputTokens: number | null, parts?: InputParts) => number | null;

const periodsOf = (entry: Entry | undefined): Period[] => entry?.pricing?.usdPer1MTokens ?? []; // not stored: an entry without prices has no periods

type Price = { input: number; output: number; cacheRead: number; cacheWrite: number };
/** The price (USD per 1M tokens) of the period `at` falls in, for a call of `inputTokens` of input, or null. */
function priceAt(periods: readonly Period[], at: number, inputTokens: number): Price | null {
    const period = periods.find((item) => item.until === undefined || Date.parse(item.until) > at);
    const prices = period?.longPrompt && inputTokens > period.longPrompt.overTokens ? period.longPrompt : period;
    const input = prices?.input, output = prices?.output;
    return input === undefined || output === undefined ? null : { input, output, cacheRead: prices?.cacheRead ?? input, cacheWrite: prices?.cacheWrite ?? input }; // not stored: a period without the price of a part
}

/** T342: what the input costs (USD per 1M tokens times tokens): its parts read back and kept at their prices, the rest at the input price. */
function inputCost(inputTokens: number, parts: InputParts | undefined, price: Price): number {
    const reused = Math.min(parts?.reused ?? 0, inputTokens), kept = Math.min(parts?.kept ?? 0, inputTokens - reused);
    return (inputTokens - reused - kept) * price.input + reused * price.cacheRead + kept * price.cacheWrite;
}

/** The price book of a models.json's content. */
export function priceBookOf(file: PricedModels): PriceBook {
    const models = file.models, images = file.imageModels ?? [], embeddings = file.embeddingModels; // no list of image models: IC-Source reads such a file too
    const byId = new Map<string, Period[]>();
    const put = (key: string | undefined, periods: Period[]) => { if (key && periods.length && !byId.has(key)) byId.set(key, periods); };
    for (const entry of models) {
        let periods = periodsOf(entry);
        // a flat rate's model: its pay-as-you-go twin's prices (the same maker and name)
        if (!periods.length) periods = periodsOf(models.find((other) => other !== entry && other.provider === entry.provider && other.label === entry.label && periodsOf(other).length));
        put(entry.id, periods);
    }
    for (const entry of images) put(entry.id, periodsOf(entry));
    for (const entry of embeddings) { put(entry.id, periodsOf(entry)); put(entry.model, periodsOf(entry)); }
    return (modelId, completedAt, inputTokens, outputTokens, parts) => {
        if (inputTokens === null && outputTokens === null) return null;
        const price = priceAt(byId.get(modelId) ?? [], completedAt, inputTokens ?? 0);
        if (!price || unknownPaid(inputTokens, price.input) || unknownPaid(outputTokens, price.output)) return null;
        const cost = (inputCost(inputTokens ?? 0, parts, price) + (outputTokens ?? 0) * price.output) / 1_000_000;
        return Math.round(cost * 1e8) / 1e8;
    };
}

/**
 * The 0.9.60 audit's A60-08: tokens not known of a side that is paid for (its price above 0): the cost is not known (empty), not that
 * side counted as 0 (a decision model that gave no usage was shown as costing nothing). A side not known that costs nothing (a
 * decision call's output, priced or not) leaves the cost of the other.
 */
function unknownPaid(tokens: number | null, price: number): boolean {
    return tokens === null && price > 0;
}

/** The price book of IC-Source's models.json now (none when there is no such file). */
export function loadPriceBook(file = DEFAULT_MODELS_FILE): PriceBook {
    // v0.8.20.17 (R10): through the one entry; no price only when IC-Source has no models.json. One that cannot be read is an error (it was "no price")
    return storedJson(file, (value) => priceBookOf(storedShape<PricedModels>(PRICED_MODELS)(value))) ?? (() => null);
}
