/**
 * T191 (new AI models without a release of their own): the model catalog Yaori Lab publishes beside the releases (the public
 * repository's branch model-catalog), read when Akane Chat starts and every day at 5:00, as the update check is (update.ts).
 * The AI models it has and IC-Source's models.json has not are offered in the update window; [Add] adds one to IC-Source's
 * models.json and hands it to every Character, as an AI model the user added (custom-model-files.ts addCustomModels). Nothing
 * here changes a default or a fallback: an added model has no fallback, and no default mark (defaultCharacterModel) is kept.
 * An AI model the user's models.json cannot take as it is (its Aux model is missing there, a capability this version does not
 * know) is listed apart with the reason, never dropped without a word. A catalog that cannot be read keeps the last list
 * and says why.
 */
import { createHash } from "node:crypto";
import { storedModelsOf } from "./stored-object.ts";
import { withCustomModels } from "./custom-models.ts";
import { characterKey, charactersWithout, type CustomModelCharacter, type CustomModelHandOver } from "./custom-model-files.ts";
import type { RawModels } from "./model-entry.ts";
import { PUBLIC_REPOSITORY, dailyCheck } from "./update.ts";

export const CATALOG_URL = `https://raw.githubusercontent.com/${PUBLIC_REPOSITORY}/model-catalog/models-catalog.json`;
/** The fields an offered AI model takes from the catalog (dev/tools/model-catalog.py CATALOG_FIELDS: what follows the makers). */
export const CATALOG_FIELDS = ["id", "label", "provider", "apiModel", "auxModel", "apiKeyEnv", "selectable", "maxTokens", "contextWindowTokens",
    "pricing", "capabilities", "vision", "visionLimits"] as const;

export class ModelCatalogError extends Error {
    readonly status: number;
    constructor(status: number, message: string) { super(message); this.name = "ModelCatalogError"; this.status = status; }
}

type CatalogEntry = Record<string, unknown>;
/** An offered AI model as the window shows it. */
/** An offered AI model as the window shows it; `digest`: of the entry [Add] writes (A51-02: [Add] of what the window showed, or nothing). */
export type OfferedModel = { id: string; label: string; provider: string; apiKeyEnv?: string; pricing?: unknown; digest: string };
export type RefusedModel = { id: string; label: string; reason: string };
/** A51-01: an AI model added from the catalog that Characters have not got yet (their names), for [Hand again]. */
/**
 * A Character that has not got an added AI model: `key` tells it apart (A541-01: its instanceId; the name is only shown), `reason`
 * why it cannot take it, when that is known (its files cannot be read, or its models.json refuses it as it is now: A541-02).
 */
export type WaitingCharacter = { key: string; name: string; reason?: string };
export type UnhandedModel = { id: string; label: string; characters: WaitingCharacter[] };
export type ModelCatalogState = { checkedAt: string | null; error: string | null; offered: OfferedModel[]; refused: RefusedModel[]; unhanded: UnhandedModel[] };

/** The catalog's AI models (an error for a file that is not one: no `models` list, an entry without a string id). */
export function catalogModels(value: unknown): CatalogEntry[] {
    const list = (value as { models?: unknown } | null)?.models;
    if (!Array.isArray(list)) throw new ModelCatalogError(502, "The model catalog has no models list.");
    for (const item of list) {
        if (!item || typeof item !== "object" || typeof (item as CatalogEntry).id !== "string") throw new ModelCatalogError(502, "The model catalog has an AI model without an id.");
    }
    return list as CatalogEntry[];
}

/** The entry of models.json an offered AI model becomes: the catalog's fields and no fallback (addCustomModels makes it the user's). */
export function entryOf(model: CatalogEntry): CatalogEntry {
    const entry: CatalogEntry = {};
    for (const field of CATALOG_FIELDS) if (model[field] !== undefined) entry[field] = structuredClone(model[field]);
    return { ...entry, fallback: [] };
}

/** A51-02: the digest of the entry [Add] writes for a catalog's AI model (what the window showed is what is written). */
export function entryDigest(model: CatalogEntry): string {
    return createHash("sha256").update(JSON.stringify(entryOf(model))).digest("hex");
}

/** IC-Source's AI models (an error for a file without a models list). */
function modelList(source: RawModels): CatalogEntry[] {
    const list = source.models;
    if (!Array.isArray(list)) throw new ModelCatalogError(500, "IC-Source's models.json has no models list.");
    return list;
}
/** Whether IC-Source's models.json has the AI model already: its id, or the same service's same apiModel (the one test of both the list and [Add]). */
function hasModel(source: RawModels, model: CatalogEntry): boolean {
    return modelList(source).some((item) => item.id === model.id || (item.provider === model.provider && item.apiModel === model.apiModel));
}

/** The catalog's AI models that `source` has not: those it can take as they are, and the others with the reason. */
export function offeredModels(source: RawModels, catalog: readonly CatalogEntry[]): { offered: OfferedModel[]; refused: RefusedModel[] } {
    const offered: OfferedModel[] = [], refused: RefusedModel[] = [];
    for (const model of catalog) {
        if (hasModel(source, model)) continue;
        const id = String(model.id), label = typeof model.label === "string" ? model.label : id;
        try {
            withCustomModels(source, { add: [entryOf(model)], remove: [] });
            offered.push({ id, label, provider: String(model.provider), ...(typeof model.apiKeyEnv === "string" ? { apiKeyEnv: model.apiKeyEnv } : {}), ...(model.pricing === undefined ? {} : { pricing: structuredClone(model.pricing) }), digest: entryDigest(model) });
        } catch (error) {
            refused.push({ id, label, reason: error instanceof Error ? error.message : String(error) });
        }
    }
    return { offered, refused };
}

/** A51-01: the catalog's AI models IC-Source has as added by the user that Characters have not got (neither in their models.json nor waiting for them). */
export function unhandedModels(source: RawModels, catalog: readonly CatalogEntry[], characters: readonly CustomModelCharacter[]): UnhandedModel[] {
    const ids = new Set(catalog.map((model) => model.id));
    const added = modelList(source).filter((entry) => entry.custom === true && ids.has(entry.id));
    if (!added.length) return [];
    const without = charactersWithout(characters, added);
    return added.flatMap((entry) => {
        const items = without.get(String(entry.id))!; // every id of `added` is a key
        const waiting = items.map(({ character, reason }) => ({ key: characterKey(character), name: character.name, ...(reason === undefined ? {} : { reason }) }));
        return waiting.length ? [{ id: String(entry.id), label: String(entry.label ?? entry.id), characters: waiting }] : [];
    });
}

/**
 * A541-01: the Characters here now that wait for an added AI model, found by their key (characterKey: a Character renamed since is
 * found, and of two of one name only the one waiting), and the names of those no longer here.
 */
export function waitingHere(model: UnhandedModel, here: readonly CustomModelCharacter[]): { found: CustomModelCharacter[]; gone: string[] } {
    const keys = new Set(here.map(characterKey));
    return { found: here.filter((character) => model.characters.some((item) => item.key === characterKey(character))), gone: model.characters.filter((item) => !keys.has(item.key)).map((item) => item.name) };
}

/** IC-Source's models.json as it is stored (stored-object.ts storedModelsOf: its own check, models-file.ts validateModels). */
export function sourceModels(sourceDir: string): RawModels {
    return storedModelsOf(sourceDir).file as RawModels;
}

/** The catalog read from Yaori Lab (an error with the reason when it cannot be). */
export async function fetchCatalog(fetchImpl: typeof fetch = fetch): Promise<CatalogEntry[]> {
    const res = await fetchImpl(CATALOG_URL, { headers: { Accept: "application/json", "User-Agent": "Yaori-model-catalog" }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new ModelCatalogError(502, `The model catalog could not be read (HTTP ${res.status}).`);
    return catalogModels(await res.json());
}

/** `characters`: the Characters as the screen's server knows them (A51-01: who has an added AI model). */
type CatalogCheckDeps = { sourceDir: () => string | null; characters?: () => CustomModelCharacter[]; fetchImpl?: typeof fetch; now?: () => Date };
/**
 * The catalog's check: its state, a check now, the schedule (at the start, then each day at 5:00: update.ts dailyCheck), and
 * [Add]. A catalog that cannot be fetched is the state's error (the last lists stay); IC-Source's models.json that cannot be
 * read is an error of the check itself (the route answers it; the schedule logs it), never kept as the catalog's.
 */
export function createModelCatalogCheck(deps: CatalogCheckDeps) {
    const now = deps.now ?? (() => new Date());
    const state: ModelCatalogState = { checkedAt: null, error: null, offered: [], refused: [], unhanded: [] };
    let catalog: CatalogEntry[] = [];
    /** The lists against IC-Source's models.json as it is now. */
    const compare = (): void => {
        const dir = deps.sourceDir();
        if (dir === null) { Object.assign(state, { offered: [], refused: [], unhanded: [] }); return; }
        const source = sourceModels(dir);
        Object.assign(state, offeredModels(source, catalog), { unhanded: unhandedModels(source, catalog, deps.characters ? deps.characters() : []) });
    };
    const snapshot = (): ModelCatalogState => structuredClone(state);
    const run = async (): Promise<ModelCatalogState> => {
        try {
            catalog = await fetchCatalog(deps.fetchImpl);
            state.error = null;
        } catch (error) {
            state.error = error instanceof Error ? error.message : String(error); // the last catalog and lists stay
        }
        state.checkedAt = now().toISOString();
        compare(); // IC-Source's models.json that cannot be read: thrown
        return snapshot();
    };
    const failed = (error: unknown) => console.error(`[ERROR] [Model] the model catalog could not be compared with IC-Source's models.json: ${error instanceof Error ? error.message : String(error)}`);
    const { check, schedule } = dailyCheck(run, () => state.checkedAt, now, failed);
    /**
     * The entry of an offered AI model, for [Add] (an error for one the catalog has not, or that the last comparison did not offer:
     * IC-Source has it). IC-Source's models.json is not read here: addCustomModels reads it once, and the window's opening and
     * [Check again] compare again first.
     */
    const entryToAdd = (id: unknown, digest: unknown): CatalogEntry => {
        if (deps.sourceDir() === null) throw new ModelCatalogError(500, "This installation has no IC-Source.");
        const model = catalog.find((item) => item.id === id);
        if (!model) throw new ModelCatalogError(404, `The model catalog has no AI model ${String(id)}.`);
        if (!state.offered.some((item) => item.id === id)) throw new ModelCatalogError(409, `IC-Source's models.json has ${String(model.label ?? id)} already.`);
        if (entryDigest(model) !== digest) throw new ModelCatalogError(409, `${String(model.label ?? id)} changed in the model catalog since it was shown; look at it again before adding it.`);
        return entryOf(model);
    };
    /** A51-02: the check of IC-Source's models.json as [Add] reads it, just before the write: the AI model there already (by id or service and apiModel) is not written over. */
    const refuseIfThere = (entry: CatalogEntry) => (source: RawModels): void => {
        if (hasModel(source, entry)) throw new ModelCatalogError(409, `IC-Source's models.json has ${String(entry.label ?? entry.id)} already (added since the list was made); it was not changed.`);
    };
    /** After [Add] (A51-01: and [Hand again]): no longer offered, and the Characters it was not handed to (IC-Source's models.json is not read again). */
    const handed = (entry: CatalogEntry, result: CustomModelHandOver): void => {
        const id = String(entry.id), label = String(entry.label ?? id);
        state.offered = state.offered.filter((item) => item.id !== id);
        const waiting = result.skipped.map(({ key, name, reason }) => ({ key, name, reason }));
        state.unhanded = [...state.unhanded.filter((item) => item.id !== id), ...(waiting.length ? [{ id, label, characters: waiting }] : [])];
    };
    /** A51-01: the Characters that have not got the added AI model `id` yet, as the last comparison or hand-over left them (none: an error). */
    const unhandedOf = (id: unknown): UnhandedModel => {
        const model = state.unhanded.find((item) => item.id === id);
        if (!model) throw new ModelCatalogError(404, `No Character waits for the AI model ${String(id)}.`);
        return structuredClone(model);
    };
    return { state: snapshot, check, schedule, entryToAdd, refuseIfThere, handed, unhandedOf };
}
