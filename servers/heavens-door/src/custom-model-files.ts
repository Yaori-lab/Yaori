/**
 * v0.8.18.11 (an AI model saved in [Detailed settings] under another name is a custom AI model beside the one it was made
 * from; a Character already made gets it too; [Remove] removes it): the files of a custom AI model — IC-Source's
 * config/models.json (what new Characters start with; written at once, IC-Source runs nothing) and, for every Character,
 * the request character-pending-custom-models.json it applies itself (custom-models.ts). Akane Chat (the settings'
 * [Detailed settings]), Heaven's Door (the editor's) and Gold Experience (the creation form's) ship this file byte for byte.
 * A Character whose models.json cannot take it (it lacks a model or a server the custom one names) gets no request and is
 * named in the answer. [Remove] refuses one in use: the default AI model of the settings, another AI model's Aux or
 * fallback, or the AI model of a Character as the screen's server knows it (`model`; a Character it does not know keeps
 * one it uses: its own start never removes its AI model). Nothing here reads a Character's card.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { replaceFileDurableSync } from "./durable-file.ts";
import { requiredStoredJson, storedJson, storedObject, storedStringAt } from "./stored-file.ts";
import { PENDING_CUSTOM_MODELS_FILE, customLabelOf, customModelOf, customModelReferences, mergedCustomModels, newCustomModelId, parsePendingCustomModels, pendingCustomModelsText, withCustomModels, type CustomModelsChange, type EmbeddingModelsChange } from "./custom-models.ts";
import { ModelDetailsError, detailsOf, type ModelDetails, type RawModels } from "./model-entry.ts";
import { storedModelsFile } from "./stored-models.ts";
import { storedFeatures } from "./features-file.ts"; // v0.8.23.21 (T130)

/** A Character as the screen's server knows it: its name, its folder and its AI model (undefined: not known here). */
export type CustomModelCharacter = { name: string; dir: string; model?: string };
export type CustomModelHandOver = { handed: string[]; skipped: Array<{ name: string; reason: string }> };

/**
 * v0.8.22.18 (R10): a models.json as it is stored (it is written back), through the one entry and the whole of the file's own
 * check (stored-models.ts storedModelsFile: models-file.ts validateModels, the same file as the Character's): one that is not a models.json is an error naming the
 * file (the read was by hand, and a file without `models` went on as an empty list). No such file is an error too.
 */
function readRaw(file: string): RawModels { return requiredStoredJson(file, storedModelsFile).file as RawModels; }
const sourceModelsPath = (sourceDir: string): string => path.join(sourceDir, "config", "models.json");

function handOver(characters: readonly CustomModelCharacter[], change: CustomModelsChange): CustomModelHandOver {
    const result: CustomModelHandOver = { handed: [], skipped: [] };
    for (const { name, dir, model } of characters) {
        try {
            const own = path.join(dir, "config", "models.json");
            if (!existsSync(own)) throw new Error("its config/models.json was not found");
            const file = path.join(dir, PENDING_CUSTOM_MODELS_FILE);
            const waiting = storedJson(file, parsePendingCustomModels); // v0.8.22.18 (R10): the waiting request through the entry; null only when none waits
            const next = mergedCustomModels(waiting, change);
            const removals = change.remove.filter((id) => model === id);
            if (removals.length) throw new Error(`its AI model is ${removals.join(", ")}`);
            withCustomModels(readRaw(own), next); // its own models.json must take the whole request
            replaceFileDurableSync(file, pendingCustomModelsText(next), "utf8");
            result.handed.push(name);
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            console.error(`[ERROR] [Model] the custom AI models could not be handed to ${name}: ${reason}`);
            result.skipped.push({ name, reason });
        }
    }
    return result;
}

/**
 * [Save] under another name: the custom AI model made from `baseId` of `baseRaw` (the models.json the dialog showed: IC-Source's,
 * or a Character's with what waits for it), with the dialog's fields and Embedding choice, named `label`. Written into
 * IC-Source's models.json (which must take it) and handed to every Character.
 */
export function createCustomModel(options: { sourceDir: string; characters: readonly CustomModelCharacter[]; baseRaw: RawModels; baseId: string; label: unknown; fields: unknown; embedding?: unknown }): CustomModelHandOver & { model: string; details: ModelDetails } {
    const file = sourceModelsPath(options.sourceDir);
    if (!existsSync(file)) throw new ModelDetailsError(500, "IC-Source's config/models.json was not found.");
    const source = readRaw(file);
    const label = customLabelOf(source, options.label);
    const taken: RawModels = { models: [...(source.models ?? []), ...(options.baseRaw.models ?? [])] };
    const id = newCustomModelId(taken, () => randomBytes(4).toString("hex"));
    const entry = customModelOf(options.baseRaw, options.baseId, id, label, options.fields as Record<string, unknown>, options.embedding);
    let next: RawModels;
    try { next = withCustomModels(source, { add: [entry], remove: [] }); }
    catch (error) { throw new ModelDetailsError(400, `IC-Source's models.json cannot take ${label} (${error instanceof Error ? error.message : String(error)}).`); }
    replaceFileDurableSync(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    console.log(`[Model] the custom AI model ${label} (${id}) was made from ${options.baseId} and written to IC-Source's models.json.`);
    return { model: id, details: detailsOf(next, id), ...handOver(options.characters, { add: [entry], remove: [] }) };
}

/**
 * v0.8.19.161 (the local LLM candidates a server has, local-llm-catalog.ts): custom AI models made whole (not from another entry),
 * written into IC-Source's models.json (which must take them) and handed to every Character, as [Save] under another name does.
 */
export function addCustomModels(options: { sourceDir: string; characters: readonly CustomModelCharacter[]; entries: ReadonlyArray<Record<string, unknown>> }): CustomModelHandOver & { models: string[] } {
    const file = sourceModelsPath(options.sourceDir);
    if (!existsSync(file)) throw new ModelDetailsError(500, "IC-Source's config/models.json was not found.");
    const add: Array<Record<string, unknown>> = options.entries.map((entry) => ({ ...structuredClone(entry), custom: true }));
    if (!add.length) return { models: [], handed: [], skipped: [] };
    const next = withCustomModels(readRaw(file), { add, remove: [] });
    replaceFileDurableSync(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    const ids = add.map((entry) => String(entry.id));
    console.log(`[Model] the AI models ${ids.join(", ")} were written to IC-Source's models.json.`);
    return { models: ids, ...handOver(options.characters, { add, remove: [] }) };
}

/**
 * v0.8.19.219 (the router's models checked in its window): custom AI models added (or replaced, by id) and removed at once, in
 * IC-Source's models.json (which must take the change) and by one request to every Character, as [Save] under another name and
 * [Remove] do. The caller leaves out an AI model in use (deleteCustomModel's reasons).
 */
export function changeCustomModels(options: { sourceDir: string; characters: readonly CustomModelCharacter[]; add: ReadonlyArray<Record<string, unknown>>; remove: readonly string[]; embedding?: EmbeddingModelsChange; image?: EmbeddingModelsChange }): CustomModelHandOver {
    const file = sourceModelsPath(options.sourceDir);
    if (!existsSync(file)) throw new ModelDetailsError(500, "IC-Source's config/models.json was not found.");
    // v0.8.22.45: with the router's Embedding models checked in the same window (`embedding`; left out when none changes)
    const change: CustomModelsChange = { add: options.add.map((entry) => ({ ...structuredClone(entry), custom: true })), remove: [...options.remove], ...changedPart("embedding", options.embedding), ...changedPart("image", options.image) /* v0.8.22.48: the router's image models */ };
    if (changesNothing(change)) return { handed: [], skipped: [] };
    const next = withCustomModels(readRaw(file), change);
    replaceFileDurableSync(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    console.log(`[Model] IC-Source's models.json: ${change.add.length} AI models written, ${change.remove.length} removed.`);
    return handOver(options.characters, change);
}

const changesNothing = (change: CustomModelsChange): boolean => !change.add.length && !change.remove.length && !hasRouterPart(change);
const hasRouterPart = (change: CustomModelsChange): boolean => Boolean(change.embedding || change.image);
/** v0.8.22.45, v0.8.22.48: a change of one of the router's lists (its Embedding models, its image models) as a part of a request; no part when it changes nothing. */
function changedPart(part: "embedding" | "image", change: EmbeddingModelsChange | undefined): Partial<Record<"embedding" | "image", EmbeddingModelsChange>> {
    return change && (change.add.length > 0 || change.remove.length > 0) ? { [part]: { add: change.add.map((entry) => structuredClone(entry)), remove: [...change.remove] } } : {};
}

/** [Remove] of a custom AI model: refused while it is in use; removed from IC-Source's models.json and, by request, from every Character. */
export function deleteCustomModel(options: { sourceDir: string; characters: readonly CustomModelCharacter[]; id: string }): CustomModelHandOver {
    const file = sourceModelsPath(options.sourceDir);
    if (!existsSync(file)) throw new ModelDetailsError(500, "IC-Source's config/models.json was not found.");
    const source = readRaw(file);
    const entry = (source.models ?? []).find((item) => item.id === options.id);
    if (!entry) throw new ModelDetailsError(404, `The AI model ${options.id} is not in IC-Source's models.json.`);
    if (entry.custom !== true) throw new ModelDetailsError(400, `${String(entry.label ?? options.id)} is not a custom AI model; only those can be deleted.`);
    const label = String(entry.label ?? options.id);
    const references = customModelReferences(source, options.id);
    if (references) throw new ModelDetailsError(409, `${label} is used as the Aux model or a fallback of ${references}.`);
    if (settingsDefaultModel(options.sourceDir) === options.id) throw new ModelDetailsError(409, `${label} is the default AI model of the settings.`);
    const users = options.characters.filter((character) => character.model === options.id).map((character) => character.name);
    if (users.length) throw new ModelDetailsError(409, `${label} is the AI model of ${users.join(", ")}.`);
    const chosen = jurisdictionUsers(options.sourceDir, options.characters, options.id);
    if (chosen.length) throw new ModelDetailsError(409, `${label} is the model chosen to make a refused remark once more by ${chosen.join(", ")}.`);
    const next = withCustomModels(source, { add: [], remove: [options.id] });
    replaceFileDurableSync(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    console.log(`[Model] the custom AI model ${label} (${options.id}) was deleted from IC-Source's models.json.`);
    return handOver(options.characters, { add: [], remove: [options.id] });
}

/**
 * v0.8.23.21 (T130): who has `id` as features.json jurisdictionModel (IC-Source, then the Characters): such a model is in use, like
 * the AI model (deleted, the Character would not start: its own check refuses a jurisdictionModel that is not in models.json).
 */
function jurisdictionUsers(sourceDir: string, characters: readonly CustomModelCharacter[], id: string): string[] {
    const chooses = (dir: string) => storedJson(path.join(dir, "config", "features.json"), storedFeatures)?.jurisdictionModel === id;
    return [...(chooses(sourceDir) ? ["IC-Source"] : []), ...characters.filter((character) => chooses(character.dir)).map((character) => character.name)];
}

/** v0.8.20.12: IC-Source's settings that cannot be read are an error (they were "no default model"). */
export function settingsDefaultModel(sourceDir: string): string {
    return storedJson(path.join(sourceDir, "config", "settings.json"), (settings) => storedStringAt(storedObject(settings), "defaultModel")) ?? "";
}
