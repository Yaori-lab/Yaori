/**
 * v0.8.15.79 (asked for in v0.8.15.75): [Detailed settings] on the right of the AI model in Heaven's Door's editor.
 * The settings of one model entry of a Character's own config/models.json (with what already waits for its next start)
 * and saving them into the request the Character applies itself on its next start (character-pending-model-entry.json;
 * model-entry.ts, version 2) — the same request as Akane Chat's editor and "Set for all Characters". Heaven's Door does
 * not write the Character's models.json: the Character checks the whole file with its own startup check and writes it
 * (one writer of models.json). model-entry.ts, model-capabilities.ts, model-parameters.ts and models-file.ts are
 * byte-identical copies of the Character's.
 */
import { existsSync } from "node:fs";
import { requiredStoredJson, storedJson } from "./stored-file.ts";
import { storedModelsFile } from "./stored-models.ts";
import path from "node:path";
import { processTargetFor } from "./character-store.ts";
import { replaceFileDurableSync } from "./durable-file.ts";
import { ModelDetailsError, PENDING_MODEL_ENTRY_FILE, detailsOf, parsePendingEntries, pendingEntriesText, savePending, withPendingEntries, type ModelDetails, type PendingModelEntry, type RawModels } from "./model-entry.ts";
import { PENDING_CUSTOM_MODELS_FILE, parsePendingCustomModels, withCustomModels } from "./custom-models.ts";
import { PENDING_EMBEDDING_FILE, parsePendingEmbedding, withPendingEmbedding } from "./embedding-choice.ts";
import { PENDING_IMAGE_MODELS_FILE, parsePendingImageModels, withImageModelsChange } from "./image-server-choice.ts";
import type { ModelsFile } from "./models-file.ts";

export { ModelDetailsError };


function filesOf(characterId: string): { models: string; request: string } {
    const { directory } = processTargetFor(characterId);
    const models = path.join(directory, "config", "models.json");
    if (!existsSync(models)) throw new ModelDetailsError(500, `Character ${characterId} has no config/models.json.`);
    return { models, request: path.join(directory, PENDING_MODEL_ENTRY_FILE) };
}

/**
 * v0.8.18.11 (the AI model is the whole set, its image model a field of the entry; custom AI models given to every
 * Character): the Character's models.json as it will be at its next start before the entries' settings — its waiting local
 * image servers, Embedding models and custom AI models applied in the order the Character applies them (config.ts) — so that
 * the settings saved here name what it will have.
 * v0.8.22.19 (R10): the models.json goes whole through the check of the program whose file it is (stored-models.ts), and each
 * waiting request through the one entry: one that is there and cannot be read, or is no request of this version, is an error
 * naming the file (it was left out, "the Character drops it too"). A request that can be read and does not apply to this
 * models.json (the result does not pass the Character's check) is left out as before: that is no failure of a reading.
 */
export function nextStartModels(directory: string): RawModels {
    let raw = requiredStoredJson(path.join(directory, "config", "models.json"), storedModelsFile).file as RawModels;
    const step = <T>(file: string, parse: (value: unknown) => T, apply: (request: T) => RawModels) => {
        const request = storedJson(path.join(directory, file), parse);
        if (request === null) return;
        try { raw = apply(request); } catch { /* not applicable: the Character drops it at its start */ }
    };
    step(PENDING_IMAGE_MODELS_FILE, parsePendingImageModels, (request) => withImageModelsChange(raw as unknown as ModelsFile, request) as unknown as RawModels);
    step(PENDING_EMBEDDING_FILE, parsePendingEmbedding, (request) => withPendingEmbedding(raw as unknown as ModelsFile, request) as unknown as RawModels);
    step(PENDING_CUSTOM_MODELS_FILE, parsePendingCustomModels, (request) => withCustomModels(raw, request));
    return raw;
}

function waiting(request: string): PendingModelEntry[] {
    try { return storedJson(request, parsePendingEntries) ?? []; } // v0.8.22.19 (R10): through the entry; none only when there is no such file
    catch (error) { throw new ModelDetailsError(500, `${PENDING_MODEL_ENTRY_FILE} cannot be read (${error instanceof Error ? error.message : String(error)}).`); }
}

/** The settings of the entry as the Character will have them at its next start, and whether they wait in the request. */
export function readCharacterModelDetails(characterId: string, modelId: string): ModelDetails & { pending: boolean } {
    const { request } = filesOf(characterId);
    const raw = nextStartModels(path.dirname(request)); // v0.8.18.11
    const entries = waiting(request);
    return { ...detailsOf(entries.length ? withPendingEntries(raw, entries) : raw, modelId), pending: entries.some((entry) => entry.model === modelId) };
}

/** v0.8.18.11: the Character's models.json as at its next start, its waiting settings included (what a custom AI model is made from). */
export function characterModelsView(characterId: string): RawModels {
    const { request } = filesOf(characterId);
    const raw = nextStartModels(path.dirname(request));
    const entries = waiting(request);
    return entries.length ? withPendingEntries(raw, entries) : raw;
}

/** Saves the settings into the request (checked together with what already waits, against models.json as it is). */
export function saveCharacterModelDetails(characterId: string, modelId: string, fields: Record<string, unknown>): ModelDetails & { pending: boolean } {
    if (!fields || typeof fields !== "object" || Array.isArray(fields)) throw new ModelDetailsError(400, "The settings must be an object.");
    const { request } = filesOf(characterId);
    const raw = nextStartModels(path.dirname(request)); // v0.8.18.11
    const { entries, applied } = savePending(raw, waiting(request), modelId, fields); // v0.8.15.105: built and checked once
    replaceFileDurableSync(request, pendingEntriesText(entries), "utf8");
    return { ...detailsOf(applied, modelId), pending: true };
}
