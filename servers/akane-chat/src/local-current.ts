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
import { allCandidates, candidateIdOf } from "./local-llm-catalog.ts";

export type LocalCurrentPart<T> = { host: string; servers: T[] } | null;
export type LocalCurrent = {
    // T305 (A73-01): `candidate`, the list's candidate the server's model is (local-llm-catalog.ts candidateIdOf), or null
    llm: { host: string; servers: Array<{ id: string; label: string; baseUrl: string; searchUrl: string; candidate: string | null }>; searchUrl: string } | null;
    embedding: LocalCurrentPart<{ label: string; model: string; baseUrl: string; role: "text" | "vision" | "sparse" }>; // T305: `role`, the window's part it is
    image: LocalCurrentPart<{ id: string; label: string; model: string; baseUrl: string }>;
    /**
     * T305 (the 0.9.73 audit's A73-01): each role set now, by models.json: the speech AI (a local LLM with a server URL), the
     * Embedding of words (a local one that reads no pictures), of pictures (`vision`) and the sparse one. [Auto setup] sets up
     * only the roles that are not set (the judge's is launch.json's: the diagnosis' llama.roles). T305: and the image server and
     * the speech AI's Web search, for the window's list of what is usable.
     */
    roles: { llm: boolean; text: boolean; vision: boolean; sparse: boolean; image: boolean; search: boolean };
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

/** T305: the window's part a local Embedding entry is: the sparse one, of pictures (`vision`) or of words. */
function embeddingRole(entry: Record<string, unknown>): "text" | "vision" | "sparse" {
    if (entry.provider === "sparse") return "sparse";
    return entry.vision === true ? "vision" : "text";
}

export function localCurrent(sourceDir: string, defaultModel = "", localDir = ""): LocalCurrent {
    const { models } = storedModelsOf(sourceDir).checked; // v0.8.20.13 (R10): the one entry; v0.8.22.14: the file as its check returns it
    const candidates = allCandidates(localDir); // read once (T305)
    const llms = models.filter((model) => model.provider === "local" && text(model.baseUrl))
        .map((model) => ({ id: model.id, label: localModelLabel(model.label, model.baseUrl), baseUrl: text(model.baseUrl), searchUrl: text(model.searchUrl), candidate: candidateIdOf(candidates, model) }));
    const llmPart = partOf(llms);
    const llm = llmPart ? { ...llmPart, searchUrl: llms.find((model) => model.searchUrl)?.searchUrl ?? "" } : null;
    // the Embedding models' list is kept with an AI model (the default one, else the first), as /api/admin/local-remote does
    let embedding: LocalCurrent["embedding"] = null;
    let local: Array<Record<string, unknown>> = [];
    const choiceModel = defaultModel || models[0]?.id;
    if (choiceModel) {
        try {
            const entries = (readSourceEmbedding(sourceDir, choiceModel).current as { entries?: Array<Record<string, unknown>> }).entries ?? [];
            local = entries.filter((entry) => (entry.provider === "openai-compatible" || entry.provider === "sparse") && text(entry.baseUrl));
            embedding = partOf(local
                .map((entry) => ({ label: localModelLabel(String(entry.label ?? entry.model ?? ""), entry.baseUrl), model: text(entry.model), baseUrl: text(entry.baseUrl), role: embeddingRole(entry) })));
        } catch (error) {
            // v0.8.20.13 (R10): "none" is only that models.json has no such AI model (the default one is gone); a models.json that
            // cannot be read or does not pass its check is an error (it was shown as "no Embedding server", and the image servers too).
            if (!(error instanceof ModelDetailsError) || error.status !== 404) throw error;
            embedding = null;
        }
    }
    const image: LocalCurrent["image"] = partOf(readSourceImageModels(sourceDir).current.local.filter((entry) => text(entry.baseUrl))
        .map((entry) => ({ id: entry.id, label: localModelLabel(entry.label, entry.baseUrl), model: entry.model, baseUrl: text(entry.baseUrl) })));
    return { llm, embedding, image, roles: rolesOf(llm, local, image) };
}
/** Each role set or not (A73-01): the speech AI, each Embedding by its role, and (T305) the image server and the web search. */
function rolesOf(llm: LocalCurrent["llm"], local: Array<Record<string, unknown>>, image: LocalCurrent["image"]): LocalCurrent["roles"] {
    const has = (role: string) => local.some((entry) => embeddingRole(entry) === role);
    return { llm: llm !== null, text: has("text"), vision: has("vision"), sparse: has("sparse"), image: image !== null, search: Boolean(llm?.searchUrl) };
}
