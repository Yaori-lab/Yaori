/**
 * v0.8.19.64 ([Key set] of "Local LLM" opened the window as if nothing were set up; the values set are to be shown, to be changed while seen): what IC-Source's config/models.json has for the local servers now. The speech AI
 * (the local LLMs with a server URL, and its Web search), the Embedding servers (the local Embedding models with a URL) and the
 * image servers (the local image models). Each part names the address of its server (the host of the first URL), which the
 * window puts in its address field. Nothing secret is in it (a local server's key is never read here).
 */
import { ModelDetailsError } from "./model-entry.ts";
import { storedModelsOf } from "./stored-object.ts";
import { localModelLabel } from "./models-file.ts";
import { readSourceEmbedding, readSourceImageModels } from "./model-details.ts";

export type LocalCurrentPart<T> = { host: string; servers: T[] } | null;
export type LocalCurrent = {
    llm: { host: string; servers: Array<{ id: string; label: string; baseUrl: string; searchUrl: string }>; searchUrl: string } | null;
    embedding: LocalCurrentPart<{ label: string; model: string; baseUrl: string }>;
    image: LocalCurrentPart<{ id: string; label: string; model: string; baseUrl: string }>;
};

/** The host of a URL ("192.168.0.2", "127.0.0.1"), or "" when it is none. */
export function hostOfUrl(url: unknown): string {
    if (typeof url !== "string" || !url.trim()) return "";
    try { return new URL(url.trim()).hostname.replace(/^\[|\]$/gu, ""); } catch { return ""; }
}
// v0.8.19.104: isThisPc is gone (only a test used it); the window's "This PC" is told by the page (local-servers.js).
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const partOf = <T extends { baseUrl: string }>(servers: T[]): { host: string; servers: T[] } | null => {
    if (!servers.length) return null;
    return { host: hostOfUrl(servers[0]!.baseUrl), servers };
};

export function localCurrent(sourceDir: string, defaultModel = ""): LocalCurrent {
    const { models } = storedModelsOf(sourceDir).checked; // v0.8.20.13 (R10): the one entry; v0.8.22.14: the file as its check returns it
    const llms = models.filter((model) => model.provider === "local" && text(model.baseUrl))
        .map((model) => ({ id: model.id, label: localModelLabel(model.label, model.baseUrl), baseUrl: text(model.baseUrl), searchUrl: text(model.searchUrl) }));
    const llmPart = partOf(llms);
    const llm = llmPart ? { ...llmPart, searchUrl: llms.find((model) => model.searchUrl)?.searchUrl ?? "" } : null;
    // the Embedding models' list is kept with an AI model (the default one, else the first), as /api/admin/local-remote does
    let embedding: LocalCurrent["embedding"] = null;
    const choiceModel = defaultModel || models[0]?.id;
    if (choiceModel) {
        try {
            const entries = (readSourceEmbedding(sourceDir, choiceModel).current as { entries?: Array<Record<string, unknown>> }).entries ?? [];
            embedding = partOf(entries.filter((entry) => (entry.provider === "openai-compatible" || entry.provider === "sparse") && text(entry.baseUrl))
                .map((entry) => ({ label: localModelLabel(String(entry.label ?? entry.model ?? ""), entry.baseUrl), model: text(entry.model), baseUrl: text(entry.baseUrl) })));
        } catch (error) {
            // v0.8.20.13 (R10): "none" is only that models.json has no such AI model (the default one is gone); a models.json that
            // cannot be read or does not pass its check is an error (it was shown as "no Embedding server", and the image servers too).
            if (!(error instanceof ModelDetailsError) || error.status !== 404) throw error;
            embedding = null;
        }
    }
    const image: LocalCurrent["image"] = partOf(readSourceImageModels(sourceDir).current.local.filter((entry) => text(entry.baseUrl))
        .map((entry) => ({ id: entry.id, label: localModelLabel(entry.label, entry.baseUrl), model: entry.model, baseUrl: text(entry.baseUrl) })));
    return { llm, embedding, image };
}
