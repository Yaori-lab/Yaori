/**
 * v0.8.15.18: the Embedding model is always shown in the character editors, below the AI model's
 * and the Aux model's fallback orders. This is the one rule that says which Embedding models a Character uses; the
 * Independent Character, Akane Chat, Heaven's Door and Gold Experience have the same file (a test checks it).
 * No I/O: the caller reads models.json and says which Embedding models can be used now (`usable`).
 *
 * v0.8.15.139 (DEVELOPMENT-HANDOVER "Embedding model"): the Embedding models are a list
 * (models.json embeddingModels), and each AI model names the ones it uses (its `embedding`), like its auxModel. The
 * Character uses those of its own AI model, also while a fallback model answers. A model that names none uses the default:
 * 1. the model of the same company with 1536 dimensions (OpenAI, Google Gemini; v0.8.22.45: for an AI model of the router,
 *    an Embedding model of the router known to have 1536 dimensions);
 * 2. else a registered local LLM (a local model with its server's URL), the first of the list;
 * 3. else the one with 1536 dimensions of a company whose API key is registered (OpenAI before Google Gemini).
 */

/** One Embedding model of the list (models.json embeddingModels; models-file.ts EmbeddingModelEntry). */
import { localModelLabel } from "./models-file.ts"; // v0.8.19.31
export type EmbeddingEntryLike = { id: string; label: string; provider: string; model: string; size?: number; dimensions?: number; baseUrl?: string; apiKeyEnv?: string };
/** The number of dimensions of the default (the same company's 1536-dimension model). */
export const DEFAULT_EMBEDDING_DIMENSIONS = 1536;
/** The companies with an Embedding model, in the order of step 3 of the default. */
export const EMBEDDING_KEY_PROVIDERS = ["openai", "google"] as const;

/** The number of dimensions of its vectors (asked for, else as the model makes them; undefined when not known). */
export function embeddingDimensionsOf(entry: Pick<EmbeddingEntryLike, "size" | "dimensions">): number | undefined {
    return entry.dimensions ?? entry.size;
}
/** A local model is registered (can be used) once its server's URL is written. */
export function localEmbeddingRegistered(entry: EmbeddingEntryLike): boolean {
    return entry.provider === "openai-compatible" && Boolean(entry.baseUrl);
}
/**
 * v0.8.15.143: a model of a server the user runs — a local LLM (OpenAI-compatible) or a sparse one (BGE-M3 sparse,
 * docs SPARSE-EMBEDDING-API). It is registered (usable) once its server's URL is written; it needs no company's key.
 */
export function serverEmbedding(entry: Pick<EmbeddingEntryLike, "provider">): boolean {
    return entry.provider === "openai-compatible" || entry.provider === "sparse";
}
export function serverEmbeddingRegistered(entry: EmbeddingEntryLike): boolean {
    return serverEmbedding(entry) && Boolean(entry.baseUrl);
}
const isDefaultOf = (entry: EmbeddingEntryLike, provider: string) => entry.provider === provider && embeddingDimensionsOf(entry) === DEFAULT_EMBEDDING_DIMENSIONS;

/** The default of an AI model of `modelProvider` (the steps above); [] when there is none now. */
export function defaultEmbeddingIds(entries: readonly EmbeddingEntryLike[], modelProvider: string, usable: (entry: EmbeddingEntryLike) => boolean): string[] {
    const own = entries.find((entry) => isDefaultOf(entry, modelProvider));
    if (own) return [own.id];
    const local = entries.find(localEmbeddingRegistered);
    if (local) return [local.id];
    for (const provider of EMBEDDING_KEY_PROVIDERS) {
        const keyed = entries.find((entry) => isDefaultOf(entry, provider) && usable(entry));
        if (keyed) return [keyed.id];
    }
    return [];
}

type ModelsLike = { embeddingModels: readonly EmbeddingEntryLike[]; models: ReadonlyArray<{ id: string; provider: string; embedding?: readonly string[] }> };
/** The Embedding models an AI model uses (its own, or the default when it names none). An unknown model uses none. */
export function embeddingIdsOf(models: ModelsLike, modelId: string, usable: (entry: EmbeddingEntryLike) => boolean): { ids: string[]; defaulted: boolean } {
    const model = models.models.find((item) => item.id === modelId);
    if (!model) return { ids: [], defaulted: false };
    if (model.embedding) return { ids: [...model.embedding], defaulted: false };
    return { ids: defaultEmbeddingIds(models.embeddingModels, model.provider, usable), defaulted: true };
}

/**
 * What the editors show for the Embedding models of an AI model:
 * - fixed: one it names; default: the default it uses now; none: it names none and there is no default yet (no key, no
 *   local LLM); off: it names none on purpose (an empty list).
 */
export type EmbeddingSummary = { state: "fixed" | "default" | "none" | "off"; model?: string; dimensions?: number };
export function embeddingSummaryOf(models: ModelsLike, modelId: string, usable: (entry: EmbeddingEntryLike) => boolean): EmbeddingSummary[] {
    const { ids, defaulted } = embeddingIdsOf(models, modelId, usable);
    if (ids.length === 0) return [{ state: defaulted ? "none" : "off" }];
    return ids.flatMap((id) => {
        const entry = models.embeddingModels.find((item) => item.id === id);
        if (!entry) return [];
        const dimensions = embeddingDimensionsOf(entry);
        // v0.8.19.31 (an Embedding model gave no sign of being local): a local one (openai-compatible, sparse) as "(local:<address>)"
        const shown = entry.provider === "openai-compatible" || entry.provider === "sparse" ? localModelLabel(entry.label, entry.baseUrl) : entry.label;
        return [{ state: defaulted ? "default" as const : "fixed" as const, model: shown, ...(dimensions ? { dimensions } : {}) }];
    });
}
