/**
 * v0.8.18.11 (an AI model saved in [Detailed settings] under another name is a custom AI model beside the one it was made
 * from; a Character already made gets it too; [Remove] removes it): the files of a custom AI model — IC-Source's
 * config/models.json (what new Characters start with; written at once, IC-Source runs nothing) and, for every Character,
 * the request character-pending-custom-models.json it applies itself (custom-models.ts). Akane Chat (the settings'
 * [Detailed settings]), Heaven's Door (the editor's) and Gold Experience (the creation form's) ship this file byte for byte.
 * A Character whose models.json cannot take it (it lacks a model or a server the custom one names) gets no request and is
 * named in the answer. [Remove] refuses one in use: the default AI model of the settings, another AI model's Aux,
 * deliberation model or fallback, the AI model of a Character as the screen's server knows it (`model`; a Character it does
 * not know keeps one it uses: its own start never removes its AI model), or the model IC-Source or such a Character chose for a
 * refused remark. Nothing here reads a Character's card.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { replaceFileDurableSync } from "./durable-file.ts";
import { requiredStoredJson, storedJson, storedObject, storedStringAt } from "./stored-file.ts";
import { PENDING_CUSTOM_MODELS_FILE, customLabelOf, customModelOf, customModelReferences, mergedCustomModels, newCustomModelId, parsePendingCustomModels, pendingCustomModelsText, withCustomModels, type CustomModelsChange, type EmbeddingModelsChange, type RetiredModel } from "./custom-models.ts";
import { ModelDetailsError, detailsOf, type ModelDetails, type RawModels } from "./model-entry.ts";
import { storedModelsFile } from "./stored-models.ts";
import { storedFeatures } from "./features-file.ts"; // v0.8.23.21 (T130)

/**
 * A Character as the screen's server knows it: its name (shown only), its folder, its AI model (undefined: not known here) and
 * (A541-01) its instanceId, which tells two Characters of one name apart and stays when the name changes.
 */
export type CustomModelCharacter = { name: string; dir: string; model?: string; instanceId?: string };
/** A541-01: what tells a Character apart: its instanceId (its folder where the caller has none). */
export const characterKey = (character: CustomModelCharacter): string => character.instanceId ?? character.dir;
/** `skipped` carries the Character's key (characterKey); `had` (A541-01, [Hand again] only): those that had the AI models already, left as they were. */
export type CustomModelHandOver = { handed: string[]; skipped: Array<{ name: string; key: string; reason: string }>; had?: string[] };
/** A Character's models.json and the request waiting for it, read once (no models.json there: an error). */
type CharacterModels = { own: RawModels; waiting: CustomModelsChange | null };
function characterModels(dir: string): CharacterModels {
    const own = path.join(dir, "config", "models.json");
    if (!existsSync(own)) throw new Error("its config/models.json was not found");
    return { own: readRaw(own), waiting: storedJson(path.join(dir, PENDING_CUSTOM_MODELS_FILE), parsePendingCustomModels) }; // v0.8.22.18 (R10): the waiting request through the entry; null only when none waits
}
/** The request `change` makes for a Character, after what waits for it, once its own models.json takes the whole of it (else the reason is thrown). */
function requestFor(character: CustomModelCharacter, read: CharacterModels, change: CustomModelsChange): CustomModelsChange {
    const next = mergedCustomModels(read.waiting, change);
    const removals = change.remove.filter((id) => character.model === id);
    if (removals.length) throw new Error(`its AI model is ${removals.join(", ")}`);
    withCustomModels(read.own, next); // its own models.json must take the whole request
    return next;
}
/** A541-01: the added AI models of `change` a Character has not got (in its models.json or waiting for it). */
const notHad = (read: CharacterModels, add: CustomModelsChange["add"]): CustomModelsChange["add"] =>
    add.filter((entry) => !models(read.own).some((item) => item.id === entry.id) && !read.waiting?.add.some((item) => item.id === entry.id));

/**
 * v0.8.22.18 (R10): a models.json as it is stored (it is written back), through the one entry and the whole of the file's own
 * check (stored-models.ts storedModelsFile: models-file.ts validateModels, the same file as the Character's): one that is not a models.json is an error naming the
 * file (the read was by hand, and a file without `models` went on as an empty list). No such file is an error too.
 */
function readRaw(file: string): RawModels { return requiredStoredJson(file, storedModelsFile).file as RawModels; }
const sourceModelsPath = (sourceDir: string): string => path.join(sourceDir, "config", "models.json");

function handOver(characters: readonly CustomModelCharacter[], change: CustomModelsChange): CustomModelHandOver {
    return handOverEach(characters, () => change);
}
/** The hand-over to each Character of the request `changeOf` gives for it (null: it has them all already, and nothing is written). */
function handOverEach(characters: readonly CustomModelCharacter[], changeOf: (read: CharacterModels) => CustomModelsChange | null): CustomModelHandOver {
    const result: CustomModelHandOver = { handed: [], skipped: [] }, had: string[] = [];
    for (const character of characters) {
        try {
            const read = characterModels(character.dir);
            const change = changeOf(read);
            if (!change) { had.push(character.name); continue; }
            replaceFileDurableSync(path.join(character.dir, PENDING_CUSTOM_MODELS_FILE), pendingCustomModelsText(requestFor(character, read, change)), "utf8");
            result.handed.push(character.name);
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            console.error(`[ERROR] [Model] the custom AI models could not be handed to ${character.name}: ${reason}`);
            result.skipped.push({ name: character.name, key: characterKey(character), reason });
        }
    }
    return had.length ? { ...result, had } : result;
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
export function addCustomModels(options: { sourceDir: string; characters: readonly CustomModelCharacter[]; entries: ReadonlyArray<Record<string, unknown>>; refuse?: (source: RawModels) => void }): CustomModelHandOver & { models: string[] } {
    const file = sourceModelsPath(options.sourceDir);
    if (!existsSync(file)) throw new ModelDetailsError(500, "IC-Source's config/models.json was not found.");
    const add: Array<Record<string, unknown>> = options.entries.map((entry) => ({ ...structuredClone(entry), custom: true }));
    if (!add.length) return { models: [], handed: [], skipped: [] };
    const source = readRaw(file);
    options.refuse?.(source); // A51-02: the caller's check of the file as it is now, just before the write (it throws to refuse)
    const next = withCustomModels(source, { add, remove: [] });
    replaceFileDurableSync(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    const ids = add.map((entry) => String(entry.id));
    console.log(`[Model] the AI models ${ids.join(", ")} were written to IC-Source's models.json.`);
    return { models: ids, ...handOver(options.characters, { add, remove: [] }) };
}

/**
 * A51-01 (the audit of 0.9.51: an AI model added from the model catalog that some Characters could not take was never handed to
 * them again): IC-Source's custom AI models `ids`, as its models.json has them now, handed again to `characters` (IC-Source's file
 * is not written). The answer is the hand-over's, as for [Save] under another name.
 */
export function handCustomModels(options: { sourceDir: string; characters: readonly CustomModelCharacter[]; ids: readonly string[] }): CustomModelHandOver {
    const file = sourceModelsPath(options.sourceDir);
    if (!existsSync(file)) throw new ModelDetailsError(500, "IC-Source's config/models.json was not found.");
    const list = models(readRaw(file));
    const add = options.ids.map((id) => {
        const entry = list.find((item) => item.id === id);
        if (!entry || entry.custom !== true) throw new ModelDetailsError(404, `IC-Source's models.json has no AI model ${id} that the user added.`);
        return structuredClone(entry);
    });
    // A541-01: read just before the write; what a Character has already (its own settings of it included) is not written over
    return handOverEach(options.characters, (read) => {
        const fresh = notHad(read, add);
        return fresh.length ? { add: fresh, remove: [] } : null;
    });
}

/**
 * T191: the AI models the user added from a service's list or the catalog, brought to the values `valuesOf` gives (null: nothing to
 * change): those of IC-Source's models.json, `source` as the caller has read it, and each Character's own entry, whether or not
 * IC-Source's changes now (one that could not take it before takes it at the next call). A Character's own settings of it stay:
 * `valuesOf` is given the Character's entry, with what waits for it, and its file. The answer is IC-Source's file as it is then.
 */
export function followCustomModels(options: { sourceDir: string; source: RawModels; characters: readonly CustomModelCharacter[]; valuesOf: (file: RawModels, entry: Record<string, unknown>) => Record<string, unknown> | null }): RawModels {
    const changedOf = (raw: RawModels): Record<string, unknown>[] => models(raw).map((entry) => options.valuesOf(raw, entry)).filter((entry) => entry !== null);
    const changed = changedOf(options.source), next = changed.length ? withCustomModels(options.source, { add: changed, remove: [] }) : options.source;
    if (changed.length) {
        replaceFileDurableSync(sourceModelsPath(options.sourceDir), `${JSON.stringify(next, null, 2)}\n`, "utf8");
        console.log(`[Model] ${changed.map((entry) => String(entry.id)).join(", ")} took the model catalog's values in IC-Source's models.json.`);
    }
    handOverEach(options.characters, (read) => {
        const add = changedOf(read.waiting ? withCustomModels(read.own, read.waiting) : read.own);
        return add.length ? { add, remove: [] } : null;
    });
    return next;
}

/** A51-01: a Character that has not got an AI model; `reason`, when it could not take it as its files are now (A541-02). */
export type CharacterWithout = { character: CustomModelCharacter; reason?: string };
/**
 * A51-01: for each AI model of `entries` (IC-Source's), the `characters` whose models.json has not it and whose waiting request
 * does not bring it, each with the reason its files as they are now refuse it, when they do (A541-02: the hand-over's own check,
 * nothing written); one whose files cannot be read is named for every entry with the reason (R10: said, not taken as anything).
 * Each Character's files are read once for all the entries (R16).
 */
export function charactersWithout(characters: readonly CustomModelCharacter[], entries: ReadonlyArray<Record<string, unknown>>): Map<string, CharacterWithout[]> {
    const without = new Map(entries.map((entry) => [String(entry.id), [] as CharacterWithout[]]));
    for (const character of characters) {
        let missing: (entry: Record<string, unknown>) => CharacterWithout | null;
        try {
            const read = characterModels(character.dir);
            missing = (entry) => (notHad(read, [entry]).length ? { character, ...refusal(() => requestFor(character, read, { add: [entry], remove: [] })) } : null);
        } catch (error) { // its files cannot be read: logged, and named with the reason in the answer (nothing is written here)
            const reason = error instanceof Error ? error.message : String(error);
            console.error(`[ERROR] [Model] the AI models of ${character.name} could not be read: ${reason}`);
            missing = () => ({ character, reason });
        }
        for (const entry of entries) { const item = missing(entry); if (item) without.get(String(entry.id))!.push(item); }
    }
    return without;
}
/** A541-02: the reason `check` throws, or nothing when it passes. */
function refusal(check: () => unknown): { reason?: string } {
    try { check(); return {}; } catch (error) { return { reason: error instanceof Error ? error.message : String(error) }; }
}
/** The AI models of a models.json readRaw read (its check requires the list). */
const models = (raw: RawModels): Array<Record<string, unknown>> => raw.models as Array<Record<string, unknown>>;

/**
 * v0.8.19.219 (the router's models checked in its window): custom AI models added (or replaced, by id) and removed at once, in
 * IC-Source's models.json (which must take the change) and by one request to every Character, as [Save] under another name and
 * [Remove] do. The caller leaves out an AI model in use (deleteCustomModel's reasons).
 */
export function changeCustomModels(options: { sourceDir: string; characters: readonly CustomModelCharacter[]; add: ReadonlyArray<Record<string, unknown>>; remove: readonly string[]; embedding?: EmbeddingModelsChange; image?: EmbeddingModelsChange; retire?: readonly RetiredModel[]; source?: RawModels }): CustomModelHandOver {
    const file = sourceModelsPath(options.sourceDir);
    if (!existsSync(file)) throw new ModelDetailsError(500, "IC-Source's config/models.json was not found.");
    // v0.8.22.45: with the router's Embedding models checked in the same window (`embedding`; left out when none changes)
    const change: CustomModelsChange = { add: options.add.map((entry) => ({ ...structuredClone(entry), custom: true })), remove: [...options.remove], ...changedPart("embedding", options.embedding), ...changedPart("image", options.image) /* v0.8.22.48: the router's image models */, ...(options.retire?.length ? { retire: options.retire.map((item) => ({ ...item })) } : {}) /* T191 */ };
    if (changesNothing(change)) return { handed: [], skipped: [] };
    const next = withCustomModels(options.source ?? readRaw(file), change); // `source`: the file as the caller has just read it (T191)
    replaceFileDurableSync(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    console.log(`[Model] IC-Source's models.json: ${change.add.length} AI models written, ${change.remove.length} removed${change.retire ? `, ${change.retire.length} retired` : ""}.`);
    return handOver(options.characters, change);
}

const changesNothing = (change: CustomModelsChange): boolean => !change.add.length && !change.remove.length && !hasRouterPart(change) && !change.retire;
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
    if (references) throw new ModelDetailsError(409, `${label} is used as the Aux model, the deliberation model or a fallback of ${references}.`);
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
