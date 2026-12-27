/**
 * v0.8.19.161 (the local LLM candidates of each language, installed from the window, up to three at once):
 * the candidates Ollama has become AI models. servers/local's list (setup/llm-catalog.json) names each candidate's file
 * (hf.co/<repo>:<quantization>, or an Ollama library name); a server that answers [Check connection] (this PC after a setup, or a server
 * PC) is asked for its models, and each candidate it has that IC-Source does not have yet is made an AI model of its own: a
 * custom AI model (custom-model-files.ts: IC-Source's models.json and a request to every Character; [Remove] removes it) with the
 * settings of the local LLMs of models.json (its fallback, time-out, tokens) and the candidate's context length when the list
 * gives one. Nothing here writes a file; it reads the list and IC-Source's models.json.
 * The answer of [Key set] also names the languages the window recommends for: the UI language and the chats' languages.
 */
import path from "node:path";
import { StoredDataError, storedJson, storedObject } from "./stored-file.ts";
import { storedModelsOf } from "./stored-object.ts";
import { maxTokensWithin } from "./models-file.ts"; // v0.8.22.94 (T80, R14)
import { productLanguageOf } from "./product-languages.ts";

export const LLM_CATALOG_FILE = path.join("setup", "llm-catalog.json");
/** The settings of a candidate's AI model when models.json has no local LLM to copy them from. */
const DEFAULTS = Object.freeze({ maxTokens: 8192, contextWindowTokens: 32768, idleTimeoutSeconds: 900 });

export type LlmCandidate = { id: string; name: string; install: { repo?: string; quant?: string; ollama?: string; split?: boolean; reason?: string; builtin?: string; tag?: string }; contextWindowTokens?: number };
type Entry = Record<string, unknown>;

/** The candidates Ollama can install (servers/local/setup/llm-catalog.json); [] when the list is not there. */
export function readLlmCandidates(localDir: string): LlmCandidate[] {
    return storedCatalogModels(path.join(localDir, LLM_CATALOG_FILE)).filter((entry) => typeof entry?.id === "string" && Boolean(entry.install?.repo || entry.install?.ollama));
}

/**
 * v0.8.20.13 (R10): the list's models through the one entry, as the list's owner reads it (servers/local/setup/llm-catalog.js
 * readCatalog): version 1 with its models; [] only when there is no list. A list of another shape is an error (it was "no candidates").
 */
function storedCatalogModels(file: string): LlmCandidate[] {
    const data = storedJson(file, storedObject) as { version?: unknown; models?: LlmCandidate[] } | null;
    if (data === null) return [];
    if (data.version !== 1 || !Array.isArray(data.models)) throw new StoredDataError(file, "not a catalogue of version 1");
    return data.models;
}

/**
 * Whether a model id a server gives is the candidate's file ("hf.co/<repo>:<anything>", or "<library name>[:tag]"; v0.8.19.162: a
 * candidate joined from its parts "akanechat/<id>[:tag]", servers/local's setup-catalog-llm.js); case is not compared.
 */
export function servesCandidate(id: string, candidate: LlmCandidate): boolean {
    const served = id.toLowerCase();
    const prefix = pulledPrefixOf(candidate);
    if (prefix) return served.startsWith(prefix);
    const name = ollamaNameOf(candidate);
    return served === name || served === `${name}:latest` || (name.includes(":") === false && served.startsWith(`${name}:`));
}

/** v0.8.19.162: the start of the id of a candidate Ollama pulled from Hugging Face ("" for one joined from its parts or of Ollama's library). */
function pulledPrefixOf(candidate: LlmCandidate): string { return candidate.install.repo && !candidate.install.split ? `hf.co/${candidate.install.repo.toLowerCase()}:` : ""; }
/** v0.8.19.162: the Ollama name of a candidate joined from its parts ("akanechat/<id>") or of Ollama's library. */
function ollamaNameOf(candidate: LlmCandidate): string { return (candidate.install.split ? `akanechat/${candidate.id}` : String(candidate.install.ollama ?? "")).toLowerCase(); }

/** The candidates a server has, each with the id it gives (the first that matches). */
export function servedCandidates(candidates: readonly LlmCandidate[], servedIds: readonly string[]): Array<{ candidate: LlmCandidate; apiModel: string }> {
    return candidates.flatMap((candidate) => {
        const apiModel = servedIds.find((id) => servesCandidate(id, candidate));
        return apiModel ? [{ candidate, apiModel }] : [];
    });
}

/** The id of a candidate's AI model in models.json ("local-<id>"). */
function candidateModelId(candidate: LlmCandidate): string { return `local-${candidate.id}`; }
/** T305: every candidate of servers/local's list (`localDir`), those shipped with Yaori too ([] when no folder is given or there is no list). */
export function allCandidates(localDir: string): LlmCandidate[] {
    return localDir ? storedCatalogModels(path.join(localDir, LLM_CATALOG_FILE)) : [];
}
/**
 * T305 (the 0.9.73 audit's A73-01: [Auto setup] weighs the speech AI set now): the id of the candidate (of `candidates`,
 * allCandidates) an AI model of models.json is (its own AI model "local-<id>", one Ollama serves as the candidate's file, or a
 * model shipped with Yaori whose apiModel is its Ollama tag), or null.
 */
export function candidateIdOf(candidates: readonly LlmCandidate[], model: { id: string; apiModel?: unknown }): string | null {
    const apiModel = typeof model.apiModel === "string" ? model.apiModel : "";
    const found = candidates.find((candidate) => model.id === candidateModelId(candidate)
        || (candidate.install.builtin ? apiModel.toLowerCase() === String(candidate.install.tag ?? "").toLowerCase() : Boolean(apiModel) && servesCandidate(apiModel, candidate)));
    return found?.id ?? null;
}

/** The AI model of a candidate: "local-<id>", its own Aux model, the local LLMs' fallback and settings (`like`: one of them, or none). */
export function candidateModelEntry(candidate: LlmCandidate, apiModel: string, like: Entry | null): Entry {
    const id = candidateModelId(candidate);
    const context = Number.isInteger(candidate.contextWindowTokens) ? candidate.contextWindowTokens : (like?.contextWindowTokens ?? DEFAULTS.contextWindowTokens);
    return {
        id, label: `${candidate.name} (local)`, provider: "local", apiModel, auxModel: id,
        ...(Array.isArray(like?.fallback) ? { fallback: structuredClone(like.fallback) } : {}),
        selectable: true,
        maxTokens: maxTokensWithin(Number(like?.maxTokens ?? DEFAULTS.maxTokens), Number(context)), // v0.8.22.94 (T80, R14): one that fills the context is refused
        contextWindowTokens: context,
        idleTimeoutSeconds: like?.idleTimeoutSeconds ?? DEFAULTS.idleTimeoutSeconds,
        reasoning: { enabled: false },
        custom: true,
    };
}

/**
 * The entries to add for a server's models: the candidates it has whose AI model IC-Source does not have (by id, or another
 * entry with the same file), named after the candidate (a name another AI model has: left out, said in `skipped`).
 */
export function newCandidateEntries(models: readonly Entry[], candidates: readonly LlmCandidate[], servedIds: readonly string[]): { add: Entry[]; skipped: string[] } {
    const like = models.find((entry) => entry.provider === "local" && entry.selectable === true && entry.custom !== true) ?? null;
    const labels = new Set(models.map((entry) => String(entry.label ?? "").toLowerCase()));
    const add: Entry[] = [], skipped: string[] = [];
    for (const { candidate, apiModel } of servedCandidates(candidates, servedIds)) {
        const entry = candidateModelEntry(candidate, apiModel, like);
        if (models.some((item) => item.id === entry.id || (item.provider === "local" && String(item.apiModel ?? "").toLowerCase() === apiModel.toLowerCase()))) continue;
        if (labels.has(String(entry.label).toLowerCase())) { skipped.push(String(entry.label)); continue; }
        labels.add(String(entry.label).toLowerCase());
        add.push(entry);
    }
    return { add, skipped };
}

/** newCandidateEntries for IC-Source's models.json (`sourceDir`) and servers/local's list (`localDir`). */
export function newCandidatesOf(sourceDir: string, localDir: string, servedIds: readonly string[]): { add: Entry[]; skipped: string[] } {
    const candidates = readLlmCandidates(localDir);
    if (!candidates.length) return { add: [], skipped: [] };
    return newCandidateEntries(storedModelsOf(sourceDir).models, candidates, servedIds); // v0.8.20.13 (R10): the one entry
}

/**
 * v0.8.19.177 (the local LLMs installed from the window were not offered by a Character): the custom AI models among `ids` as
 * IC-Source's models.json has them now (with the server URL once it is saved), to be handed to the Characters again.
 */
export function customEntriesOf(sourceDir: string, ids: readonly string[]): Entry[] {
    return storedModelsOf(sourceDir).models.filter((entry) => entry.custom === true && ids.includes(String(entry.id)));
}

/**
 * The candidates' language of a conversation or UI language (BCP 47): the list's keys are the product's languages (T291: Arabic,
 * Urdu, Persian and Hebrew have none of their own yet; the multilingual candidates, always offered first, are theirs); a dialect or a
 * variety is its language's ("ja-x-kyoto" → ja, "en-GB" → en), the Chinese ones by their script (Hong Kong and Cantonese:
 * zh-TW; Wu and plain zh: zh-Hans); any other language "multi" (the multilingual candidates).
 */
export function candidateLanguageOf(tag: unknown): string {
    return productLanguageOf(tag) ?? "multi"; // v0.8.22.102 (T84, R13): the language as everywhere (product-languages.ts)
}
/** The window's languages: the UI language first, then the chats' (each once). */
export function candidateLanguages(uiLocale: unknown, chatLanguages: readonly unknown[]): { ui: string; chats: string[] } {
    const ui = candidateLanguageOf(uiLocale);
    const chats = [...new Set(chatLanguages.map(candidateLanguageOf))];
    return { ui, chats };
}
