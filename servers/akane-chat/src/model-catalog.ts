/**
 * T191 (new AI models without a release of their own): the model catalog Yaori Lab publishes beside the releases (the public
 * repository's branch model-catalog), read when Akane Chat starts and every day at 5:00, as the update check is (update.ts).
 * The AI models it has and IC-Source's models.json has not are offered in the update window; [Add] adds one to IC-Source's
 * models.json and hands it to every Character, as an AI model the user added (custom-model-files.ts addCustomModels). Nothing
 * here changes a default or a fallback: an added model has no fallback, and no default mark (defaultCharacterModel) is kept.
 * An AI model the user's models.json cannot take as it is (its Aux model is missing there, a capability this version does not
 * know) is listed apart with the reason, never dropped without a word. A catalog that cannot be read keeps the last list
 * and says why. An AI model the catalog marks retired (its service no longer serves it: `retired`, with its successor) is no
 * longer chosen in IC-Source's models.json and every Character's, and its successor takes its place in the fallbacks
 * (custom-models.ts withRetired); the entry stays, and a Character's own AI model is never changed: the window names the
 * Characters that use it, for the user to choose another.
 * The AI models the services themselves list for the user's keys (service-models.ts) are offered in the same list: [Add] asks one
 * of those for a small message first. When the catalog has such a model later, its entries take the catalog's name, price and
 * capabilities, and what the service's list did not say (withCatalogValues).
 */
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { storedModelsOf } from "./stored-object.ts";
import { retiredModelsOf, withCustomModels, type RetiredModel } from "./custom-models.ts";
import { charactersWithout, characterKey, type CustomModelCharacter, type CustomModelHandOver } from "./custom-model-files.ts";
import type { RawModels } from "./model-entry.ts";
import { SERVICE_LISTS, listedEntry, lookedAtOf, newModelsOf, type LookedAt, type ServiceList } from "./service-models.ts";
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
/** An offered AI model as the window shows it; `digest`: of the entry [Add] writes (A51-02: [Add] of what the window showed, or nothing). */
export type OfferedModel = { id: string; label: string; provider: string; apiKeyEnv?: string; pricing?: unknown; digest: string; /** one a service lists (service-models.ts): asked for a small message by [Add]; whether its entry offers efforts */ listed?: { efforts: boolean } };
export type RefusedModel = { id: string; label: string; reason: string };
/** A51-01: an AI model added from the catalog that Characters have not got yet (their names), for [Hand again]. */
/**
 * A Character that has not got an added AI model: `key` tells it apart (A541-01: its instanceId; the name is only shown), `reason`
 * why it cannot take it, when that is known (its files cannot be read, or its models.json refuses it as it is now: A541-02).
 */
export type WaitingCharacter = { key: string; name: string; reason?: string };
export type UnhandedModel = { id: string; label: string; characters: WaitingCharacter[] };
/** A retired AI model IC-Source has that Characters still use, as the window names it. */
export type RetiredNote = { id: string; label: string; successor?: string; successorLabel?: string; characters: string[] };
export type ModelCatalogState = { checkedAt: string | null; error: string | null; offered: OfferedModel[]; refused: RefusedModel[]; retired: RetiredNote[]; unhanded: UnhandedModel[] };
type Catalog = { models: CatalogEntry[]; retired: RetiredModel[]; looked: LookedAt | null };
/** An AI model a service lists: its entry of models.json, and the slot of the key it was listed for. */
type ListedEntry = { slot: string; entry: CatalogEntry };

/** The catalog's AI models (an error for a file that is not one: no `models` list, an entry without a string id). */
export function catalogModels(value: unknown): CatalogEntry[] {
    const list = (value as { models?: unknown } | null)?.models;
    if (!Array.isArray(list)) throw new ModelCatalogError(502, "The model catalog has no models list.");
    for (const item of list) {
        if (!item || typeof item !== "object" || typeof (item as CatalogEntry).id !== "string") throw new ModelCatalogError(502, "The model catalog has an AI model without an id.");
    }
    return list as CatalogEntry[];
}

/** The catalog's retired AI models (none when it has no `retired` list; an error for an item without a string id or with a successor that is no id). */
export function catalogRetired(value: unknown): RetiredModel[] {
    const list = (value as { retired?: unknown } | null)?.retired;
    if (list === undefined) return [];
    const retired = retiredModelsOf(list); // the same check as the request the Characters read (custom-models.ts)
    if (!retired) throw new ModelCatalogError(502, "The model catalog's retired list is not a list of AI models (id, successor).");
    return retired;
}

/** What Yaori Lab has looked at of the services' lists (null when the catalog does not say; an error when it is not in that form). */
function catalogLookedAt(value: unknown): LookedAt | null {
    const listed = (value as { listed?: unknown } | null)?.listed;
    if (listed === undefined) return null;
    const looked = lookedAtOf(listed);
    if (!looked) throw new ModelCatalogError(502, "The model catalog's listed is not what Yaori Lab has looked at (notChat, services).");
    return looked;
}

/** The retired AI models `source` has that are still chosen or still in a fallback: the change still to make. */
export function retiringModels(source: RawModels, retired: readonly RetiredModel[]): RetiredModel[] {
    const list = modelList(source);
    return retired.filter((item) => list.some((entry) => (entry.id === item.id && entry.selectable !== false)
        || (Array.isArray(entry.fallback) && entry.fallback.includes(item.id))));
}

/** A retired AI model IC-Source has, as the window names it (its successor only when IC-Source has it). */
export type RetiredHere = Omit<RetiredNote, "characters">;
/** The retired AI models `source` has, with their labels. */
function retiredHere(source: RawModels, retired: readonly RetiredModel[]): RetiredHere[] {
    const list = modelList(source);
    const labelOf = (id: string): string | undefined => { const label = list.find((entry) => entry.id === id)?.label; return typeof label === "string" ? label : undefined; };
    return retired.flatMap((item) => {
        if (!list.some((entry) => entry.id === item.id)) return [];
        const successorLabel = item.successor === undefined ? undefined : labelOf(item.successor);
        return [{ id: item.id, label: labelOf(item.id) ?? item.id, ...(successorLabel === undefined ? {} : { successor: item.successor, successorLabel }) }];
    });
}
/** Of `here`, the ones a Character uses (its `model`, as the screen's server knows it now), with the Characters' names. */
function retiredUsers(here: readonly RetiredHere[], characters: readonly CustomModelCharacter[]): RetiredNote[] {
    return here.flatMap((item) => {
        const users = characters.filter((character) => character.model === item.id).map((character) => character.name);
        return users.length ? [{ ...item, characters: users }] : [];
    });
}

/** The entry of models.json an offered AI model becomes: the catalog's fields and no fallback (addCustomModels makes it the user's). */
export function entryOf(model: CatalogEntry): CatalogEntry {
    const entry: CatalogEntry = {};
    for (const field of CATALOG_FIELDS) if (model[field] !== undefined) entry[field] = structuredClone(model[field]);
    return { ...entry, fallback: [] };
}

/** An AI model a service lists, as the window offers it. */
function listedOffer(entry: CatalogEntry): OfferedModel {
    const efforts = (entry.capabilities as { efforts: unknown[] }).efforts.length > 0;
    return { id: String(entry.id), label: String(entry.label), provider: String(entry.provider), apiKeyEnv: String(entry.apiKeyEnv), ...(entry.pricing === undefined ? {} : { pricing: structuredClone(entry.pricing) }), digest: entryDigest(entry), listed: { efforts } };
}

/** A51-02: the digest of the entry [Add] writes for a catalog's AI model (what the window showed is what is written). */
function entryDigest(model: CatalogEntry): string {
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

/** The fields of an added AI model that follow the catalog (no screen edits them). */
const FOLLOWING = ["pricing", "capabilities"] as const;
/**
 * The catalog's context and pictures for an added entry, where its service's list never says them (SERVICE_LISTS `unsaid`) and the
 * entry has none: once, while it has no price yet (where the list says the price: when its name, still the id the list gave,
 * becomes the catalog's). One that is not there otherwise is the user's choice in [Detailed settings].
 */
function unsaidValues(entry: CatalogEntry, model: CatalogEntry, named: boolean): Partial<CatalogEntry> {
    const service = SERVICE_LISTS.find((item) => item.provider === entry.provider);
    const first = service?.priced ? named && entry.label === entry.apiModel : entry.pricing === undefined;
    if (!service || !first) return {};
    const fields = service.unsaid.filter((field) => entry[field] === undefined).flatMap((field) => (field === "vision" ? [field, "visionLimits"] : [field]));
    return Object.fromEntries(fields.filter((field) => model[field] !== undefined).map((field) => [field, structuredClone(model[field])]));
}
/** The AI model of the catalog an added one is: the same service's same apiModel, or its id, under the same key (the same name under another contract's key has another price). */
const inCatalog = (entry: CatalogEntry, catalog: readonly CatalogEntry[]): CatalogEntry | undefined => {
    const sameKey = catalog.filter((model) => model.provider === entry.provider && model.apiKeyEnv === entry.apiKeyEnv);
    return sameKey.find((model) => model.apiModel === entry.apiModel) ?? sameKey.find((model) => model.id === entry.id);
};
/** Whether an entry is an AI model [Add] brought (the user's, of a service with a list; not one saved under another name, custom-models.ts newCustomModelId). */
const isAdded = (entry: CatalogEntry): boolean => entry.custom === true && !String(entry.id).startsWith("custom-") && SERVICE_LISTS.some((service) => service.provider === entry.provider);
/**
 * An added AI model with the catalog's values (name, price, capabilities; unsaidValues), or null when there is nothing to change or
 * `file` cannot take it. What the user may have set (the answer's limit, the effort, the context, the pictures, the Aux model, the
 * fallbacks) stays. The name stays where another AI model of the file has the catalog's.
 */
function withCatalogValues(file: RawModels, entry: CatalogEntry, catalog: readonly CatalogEntry[]): CatalogEntry | null {
    const model = isAdded(entry) ? inCatalog(entry, catalog) : undefined;
    if (!model) return null;
    const next = structuredClone(entry), label = String(model.label);
    if (!modelList(file).some((item) => item.id !== entry.id && String(item.label).toLowerCase() === label.toLowerCase())) next.label = label;
    for (const field of FOLLOWING) if (model[field] !== undefined) next[field] = structuredClone(model[field]);
    Object.assign(next, unsaidValues(entry, model, next.label !== entry.label));
    if (isDeepStrictEqual(next, entry)) return null;
    try { withCustomModels(file, { add: [next], remove: [] }); return next; }
    catch (error) { console.warn(`[Model] ${String(entry.label)} keeps its values: the model catalog's do not fit (${error instanceof Error ? error.message : String(error)}).`); return null; }
}

/** A51-01: the catalog's AI models IC-Source has as added by the user that Characters have not got (neither in their models.json nor waiting for them). */
function unhandedModels(source: RawModels, catalog: readonly CatalogEntry[], characters: readonly CustomModelCharacter[]): UnhandedModel[] {
    const ids = new Set(catalog.map((model) => model.id));
    const added = modelList(source).filter((entry) => entry.custom === true && (ids.has(entry.id) || isAdded(entry)));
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
function sourceModels(sourceDir: string): RawModels {
    return storedModelsOf(sourceDir).file as RawModels;
}

/** The catalog read from Yaori Lab (an error with the reason when it cannot be). */
export async function fetchCatalog(fetchImpl: typeof fetch = fetch): Promise<Catalog> {
    const res = await fetchImpl(CATALOG_URL, { headers: { Accept: "application/json", "User-Agent": "Yaori-model-catalog" }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new ModelCatalogError(502, `The model catalog could not be read (HTTP ${res.status}).`);
    const value: unknown = await res.json();
    return { models: catalogModels(value), retired: catalogRetired(value), looked: catalogLookedAt(value) };
}

/** The services as the user's keys reach them: the keys (by slot), a service's list, and an AI model asked for a small message (null: it answered; else why not). */
export type ServiceAccess = { keys: () => ReadonlyMap<string, { key: string; env: string }>; list: (slot: string, key: string, url: string) => Promise<unknown>; refusal: (slot: string, key: string, apiModel: string) => Promise<string | null> };
/** The entries of the AI models the services list that `source` has not; an entry the file cannot take is said in the log and left out. */
function listedEntries(source: RawModels, answers: ReadonlyArray<{ service: ServiceList; env: string; answer: unknown }>, catalog: Catalog): Map<string, ListedEntry> {
    const found = new Map<string, ListedEntry>();
    for (const { service, env, answer } of answers) {
        if (!catalog.looked || isOff(source, service.provider)) continue;
        const known = [...modelList(source), ...catalog.models, ...[...found.values()].map((item) => item.entry)].filter((entry) => entry.provider === service.provider).map((entry) => String(entry.apiModel));
        const leftOut = (what: string, error: unknown): void => { console.warn(`[Model] ${what} of ${service.provider}'s list: not offered (${error instanceof Error ? error.message : String(error)})`); };
        try {
            for (const item of newModelsOf(service, answer, catalog.looked, known)) {
                try { const entry = listedEntry(source, service, env, item, (id) => found.has(id)); found.set(String(entry.id), { slot: service.slot, entry }); }
                catch (error) { leftOut(item.apiModel, error); }
            }
        } catch (error) { leftOut("the AI models", error); }
    }
    return found;
}
/** Whether models.json has the provider off (disabledProviders). */
const isOff = (source: RawModels, provider: string): boolean => (source as { disabledProviders?: unknown[] }).disabledProviders?.includes(provider) === true;
/** `characters`: the Characters as the screen's server knows them (A51-01: who has an added AI model); `retire`: the change of retired AI models written (custom-model-files.ts changeCustomModels). */
type CatalogCheckDeps = { sourceDir: () => string | null; characters?: () => CustomModelCharacter[]; retire?: (retire: RetiredModel[], source: RawModels) => void; follow?: (source: RawModels, valuesOf: (file: RawModels, entry: CatalogEntry) => CatalogEntry | null) => RawModels; services?: ServiceAccess; fetchImpl?: typeof fetch; now?: () => Date };
/**
 * The catalog's check: its state, a check now, the schedule (at the start, then each day at 5:00: update.ts dailyCheck), and
 * [Add]. A catalog that cannot be fetched is the state's error (the last lists stay); IC-Source's models.json that cannot be
 * read is an error of the check itself (the route answers it; the schedule logs it), never kept as the catalog's.
 */
export function createModelCatalogCheck(deps: CatalogCheckDeps) {
    const now = deps.now ?? (() => new Date());
    const state: ModelCatalogState = { checkedAt: null, error: null, offered: [], refused: [], retired: [], unhanded: [] };
    let catalog: Catalog = { models: [], retired: [], looked: null };
    /** What the services answered at the last check, and the AI models of it that IC-Source has not (the last comparison). */
    let answers: Array<{ service: ServiceList; env: string; answer: unknown }> = [], listed = new Map<string, ListedEntry>();
    /** Every service with a key asked for its list at once; one that does not give it is said in the log and offers nothing. */
    const askServices = async (): Promise<void> => {
        const access = deps.services, keys = access && catalog.looked ? access.keys() : new Map<string, { key: string; env: string }>();
        const asked = await Promise.all(SERVICE_LISTS.map(async (service) => {
            const held = keys.get(service.slot);
            if (!access || !held) return [];
            try { return [{ service, env: held.env, answer: await access.list(service.slot, held.key, service.url) }]; }
            catch (error) { console.warn(`[Model] a service's list of AI models could not be read: ${error instanceof Error ? error.message : String(error)}`); return []; }
        }));
        answers = asked.flat();
    };
    /** The retired AI models IC-Source has (the last comparison): who uses one is read anew for each answer (a Character connected since is named). */
    let here: RetiredHere[] = [];
    const characters = (): CustomModelCharacter[] => (deps.characters ? deps.characters() : []);
    /** The lists against IC-Source's models.json as it is now (read once: the change of the retired AI models is written from it), and the retired AI models it still offers no longer offered. */
    const compare = (): void => {
        const dir = deps.sourceDir();
        if (dir === null) { Object.assign(state, { offered: [], refused: [], unhanded: [] }); here = []; listed = new Map(); return; }
        const read = sourceModels(dir), follows = modelList(read).some((entry) => isAdded(entry) && inCatalog(entry, catalog.models));
        // the added ones that the catalog has take its values first: the lists below are of the file as it is then
        const source = (follows && deps.follow?.(read, (file, entry) => withCatalogValues(file, entry, catalog.models))) || read;
        here = retiredHere(source, catalog.retired);
        Object.assign(state, offeredModels(source, catalog.models), { unhanded: unhandedModels(source, catalog.models, characters()) });
        listed = listedEntries(source, answers, catalog);
        state.offered.push(...[...listed.values()].map(({ entry }) => listedOffer(entry)));
        const retiring = retiringModels(source, catalog.retired);
        if (retiring.length && deps.retire) deps.retire(retiring, source); // IC-Source's models.json as read here (R16: not read again)
    };
    const snapshot = (): ModelCatalogState => structuredClone({ ...state, retired: retiredUsers(here, characters()) });
    const run = async (): Promise<ModelCatalogState> => {
        try {
            catalog = await fetchCatalog(deps.fetchImpl);
            state.error = null;
        } catch (error) {
            state.error = error instanceof Error ? error.message : String(error); // the last catalog and lists stay
        }
        try { await askServices(); }
        finally { state.checkedAt = now().toISOString(); } // keys that cannot be read: thrown, and not asked again each minute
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
        const model = catalog.models.find((item) => item.id === id) ?? listed.get(String(id))?.entry;
        if (!model) throw new ModelCatalogError(404, `The model catalog has no AI model ${String(id)}.`);
        if (!state.offered.some((item) => item.id === id)) throw new ModelCatalogError(409, `IC-Source's models.json has ${String(model.label ?? id)} already.`);
        if (entryDigest(model) !== digest) throw new ModelCatalogError(409, `${String(model.label ?? id)} changed in the model catalog since it was shown; look at it again before adding it.`);
        return entryOf(model);
    };
    /** Why an AI model a service lists is not added: its service's answer to a small message; null when it answered one, and for the catalog's (not asked). */
    const refusalOf = async (entry: CatalogEntry): Promise<string | null> => {
        const item = listed.get(String(entry.id)), held = item && deps.services?.keys().get(item.slot);
        if (!item) return null;
        return held ? deps.services!.refusal(item.slot, held.key, String(entry.apiModel)) : `no API key of ${String(entry.provider)}`;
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
    return { state: snapshot, check, schedule, entryToAdd, refusalOf, refuseIfThere, handed, unhandedOf };
}
