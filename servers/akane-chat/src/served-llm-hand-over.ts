/**
 * v0.8.19.178 (the local LLMs added from the window looked usable after [Check connection] and were not: a Character's own
 * models.json had not got them; the models.json a Character has been set up with is to stay as it is, and only the local AI
 * models that were added are to be added to it): the local LLMs of a server handed to the Characters, each request made for
 * the Character it goes to. Until 0.8.19.177 the entry was handed as IC-Source has it, and a Character whose models.json
 * could not take that entry whole got nothing: IC-Source's entry names IC-Source's models (its fallback order), and a
 * Character set up earlier, or edited since, does not have them all.
 * - An AI model the Character lacks is added, naming only what the Character has: its fallback order without the models the
 *   Character does not have, the Aux model itself when the Character lacks the one named, no image model or Embedding model
 *   the Character lacks.
 * - An AI model the Character has stays as the Character has it. Only a server URL it lacks is given (the entries handed
 *   before 0.8.19.177 came without one, and a local LLM without a URL is not offered).
 * - Nothing else of the Character's models.json is touched, and nothing is removed.
 * The request is the custom AI models' (custom-models.ts): a Character that runs takes it when a screen asks, one that is
 * stopped at its start. Akane Chat only; the files of [Save] under another name and [Remove] are custom-model-files.ts.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { requiredStoredObject } from "./stored-object.ts";
import { replaceFileDurableSync } from "./durable-file.ts";
import { PENDING_CUSTOM_MODELS_FILE, mergedCustomModels, parsePendingCustomModels, pendingCustomModelsText, withCustomModels } from "./custom-models.ts";
import type { RawModels } from "./model-entry.ts";
import { characterKey, type CustomModelCharacter, type CustomModelHandOver } from "./custom-model-files.ts"; // A541-01: characterKey

type Entry = Record<string, unknown>;
const readRaw = (file: string): RawModels => requiredStoredObject<RawModels>(file); // v0.8.20.13 (R10): the one entry
const listOf = (value: unknown): Entry[] => (Array.isArray(value) ? value as Entry[] : []);
const idsOf = (value: unknown): Set<string> => new Set(listOf(value).map((item) => String(item.id)));
const keptOf = (value: unknown, known: ReadonlySet<string>): string[] => (Array.isArray(value) ? value.map(String).filter((id) => known.has(id)) : []);

/** An entry of IC-Source as a Character that lacks it can take it (`view`: its models.json; `coming`: the ids handed with it). */
export function fittedEntry(entry: Entry, view: RawModels, coming: ReadonlySet<string>): Entry {
    const file = view as Record<string, unknown>;
    const models = new Set([...idsOf(file.models), ...coming]), images = idsOf(file.imageModels), embeddings = idsOf(file.embeddingModels);
    const next = structuredClone(entry);
    if (Array.isArray(next.fallback)) next.fallback = keptOf(next.fallback, models);
    if (typeof next.auxModel === "string" && !models.has(next.auxModel)) next.auxModel = next.id;
    if (typeof next.deliberationModel === "string" && !models.has(next.deliberationModel)) delete next.deliberationModel; // T131: the model itself writes it then
    if (Array.isArray(next.imageFallback)) next.imageFallback = keptOf(next.imageFallback, images);
    if (typeof next.imageModel === "string" && !images.has(next.imageModel)) delete next.imageModel;
    if (Array.isArray(next.embedding)) next.embedding = keptOf(next.embedding, embeddings);
    if (Array.isArray(next.embedding) && !next.embedding.length) delete next.embedding;
    return next;
}

/** Its own entry with the server URL it lacks ([] when it has one, or there is none to give): nothing else of it changes. */
function withMissingUrl(own: Entry, entry: Entry): Entry[] {
    if (own.custom !== true || own.baseUrl || !entry.baseUrl) return [];
    return [{ ...structuredClone(own), baseUrl: entry.baseUrl, ...(entry.searchUrl && !own.searchUrl ? { searchUrl: entry.searchUrl } : {}) }];
}

/** What a Character with the models.json `view` is to be given of `entries` (IC-Source's custom AI models of a server). */
export function entriesFor(view: RawModels, entries: readonly Entry[]): Entry[] {
    const have = new Map(listOf((view as Record<string, unknown>).models).map((item) => [String(item.id), item]));
    const coming = new Set(entries.map((entry) => String(entry.id)));
    return entries.flatMap((entry) => {
        const own = have.get(String(entry.id));
        return own ? withMissingUrl(own, entry) : [fittedEntry(entry, view, coming)];
    });
}

/** The request written for each Character that lacks something of `entries`; a Character that could not be given it is named. */
export function handServedLlms(characters: readonly CustomModelCharacter[], entries: readonly Entry[]): CustomModelHandOver {
    const result: CustomModelHandOver = { handed: [], skipped: [] };
    for (const character of characters) {
        const { name, dir } = character;
        try {
            const ownPath = path.join(dir, "config", "models.json");
            if (!existsSync(ownPath)) throw new Error("its config/models.json was not found");
            const own = readRaw(ownPath);
            const file = path.join(dir, PENDING_CUSTOM_MODELS_FILE);
            const waiting = existsSync(file) ? parsePendingCustomModels(readRaw(file)) : null;
            const add = entriesFor(waiting ? withCustomModels(own, waiting) : own, entries); // with what already waits for it
            if (!add.length) continue; // it has them all
            const next = mergedCustomModels(waiting, { add, remove: [] });
            withCustomModels(own, next); // its own models.json must take the whole request
            replaceFileDurableSync(file, pendingCustomModelsText(next), "utf8");
            console.log(`[LocalLLM] ${name}: ${add.map((entry) => String(entry.id)).join(", ")} handed to be added to its models.json.`);
            result.handed.push(name);
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            console.error(`[ERROR] [LocalLLM] the local LLMs could not be handed to ${name}: ${reason}`);
            result.skipped.push({ name, key: characterKey(character), reason }); // A541-01: with the Character's key
        }
    }
    return result;
}
