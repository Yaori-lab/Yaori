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
import { embeddingIdsOf } from "./embedding-summary.ts";
import { isLoopbackName } from "./loopback-host.ts";
import type { ModelsFile } from "./models-file.ts";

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

/**
 * What uses a local AI model of this PC (the list "On this PC" of the window, servers/local/setup/installed.js): an item names its
 * uses ({ kind, key }: "llm" by its tag, the models.json apiModel; "embedding" by the model an Embedding server answers with;
 * "image" by the image server's model; "sparse" for BGE-M3 sparse). The entries of models.json those name, and who uses them: each
 * Character (by the AI model it reported, its own models.json for that model's Aux, image model and Embedding models) and the
 * settings' default AI model (IC-Source's entry). A Character whose AI model this server has not heard of is not named.
 */
export type LocalUse = { kind: string; key: string };
export type LocalUser = { kind: "character" | "setting"; name: string; instanceId?: string; model: string; use: string /* how it uses it (useAs): llm, aux, image, embedding, sparse */ };
export type LocalCharacter = { instanceId: string; name: string; dir: string; model: string | null; connected: boolean };
type UseFile = Pick<ModelsFile, "models" | "embeddingModels" | "imageModels">;

/**
 * T311 (A83-03): whether an entry's server URL is this PC's: a loopback name, or one of this PC's addresses (`here`, as the LAN
 * gives them). Another PC's server of the same model is not this PC's item (nor is an entry without a URL: it uses no server).
 */
export function servedHere(url: unknown, here: readonly string[]): boolean {
    const host = hostOfUrl(url).toLowerCase();
    return host !== "" && (isLoopbackName(host) || isLoopbackName(`[${host}]`) || here.some((address) => address.toLowerCase().replace(/^\[|\]$/gu, "") === host));
}
/** The ids of a models.json's entries a use names, served by this PC (`here`: this PC's addresses; servedHere). */
export function entriesOfUse(file: UseFile, use: LocalUse, here: readonly string[]): string[] {
    const ours = (entry: { baseUrl?: string }) => servedHere(entry.baseUrl, here);
    if (use.kind === "llm") return file.models.filter((model) => model.provider === "local" && model.apiModel === use.key && ours(model)).map((model) => model.id);
    if (use.kind === "image") return (file.imageModels ?? []).filter((entry) => entry.provider === "local" && entry.model === use.key && ours(entry)).map((entry) => entry.id);
    const embedding = (entry: { provider: string; model: string }) => (use.kind === "sparse" ? entry.provider === "sparse" : entry.provider === "openai-compatible" && entry.model === use.key);
    return file.embeddingModels.filter((entry) => embedding(entry) && ours(entry)).map((entry) => entry.id);
}
/**
 * How the AI model `modelId` of a models.json uses one of the entries `ids` of the use's kind: "llm" (the model itself), "aux" (only
 * as its Aux), "image" (its image model), the kind (its Embedding models, its own or the default), or null (not at all).
 */
export function useAs(file: UseFile, modelId: string, kind: string, ids: readonly string[]): string | null {
    const model = file.models.find((item) => item.id === modelId);
    if (!model || !ids.length) return null;
    if (kind === "llm") return ids.includes(model.id) ? "llm" : ids.includes(model.auxModel) ? "aux" : null;
    if (kind === "image") return model.imageModel !== undefined && ids.includes(model.imageModel) ? "image" : null;
    return embeddingIdsOf(file, modelId, () => false).ids.some((id) => ids.includes(id)) ? kind : null; // a key's default is not this PC's
}
/** Whether the AI model `modelId` of a models.json uses one of the entries `ids` of the use's kind (useAs: the model or its Aux; its image model; its Embedding models). */
export function modelUses(file: UseFile, modelId: string, kind: string, ids: readonly string[]): boolean {
    return useAs(file, modelId, kind, ids) !== null;
}
/** Who uses one of `uses` on this PC (`here`: its addresses; entriesOfUse): the Characters and the default AI model of the settings (`source`: IC-Source's models.json). */
export function usersOf(uses: readonly LocalUse[], source: UseFile, characters: readonly LocalCharacter[], defaultModel: string, ownOf: (character: LocalCharacter) => UseFile | null, here: readonly string[]): LocalUser[] {
    const users: LocalUser[] = [];
    for (const use of uses) {
        const settingUse = defaultModel ? useAs(source, defaultModel, use.kind, entriesOfUse(source, use, here)) : null;
        if (settingUse) users.push({ kind: "setting", name: "defaultModel", model: defaultModel, use: settingUse });
        for (const character of characters) {
            const own = character.model ? ownOf(character) : null;
            const as = own ? useAs(own, character.model!, use.kind, entriesOfUse(own, use, here)) : null;
            if (as) users.push({ kind: "character", name: character.name, instanceId: character.instanceId, model: character.model!, use: as });
        }
    }
    return users.filter((user, index) => users.findIndex((other) => other.kind === user.kind && other.instanceId === user.instanceId && other.use === user.use) === index);
}
