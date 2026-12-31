/**
 * v0.8.18.11 (the AI model's pull-down name can be changed in the details; saved under a new name it is a custom model beside the default, saved under the same name it changes the default; a Character already made gets it too; a custom one has a [Remove]): an AI model saved in [Detailed settings]
 * under a name of the user's is a custom AI model, a new entry of models.json beside the one it was made from (which
 * does not change). It is the whole set (speech, Aux, Embedding, image) of that entry with the settings of the dialog.
 * It goes into IC-Source's models.json (what new Characters start with) and, as a request, to every Character, which
 * adds it to its own models.json (at its start, or at once when it runs: adoptPendingCustomModels). [Remove] removes one
 * that no Character uses, from IC-Source and from every Character, the same way.
 * No file is read or written here. Akane Chat, Heaven's Door and Gold Experience ship this file byte for byte.
 */
import { EDITABLE_MODEL_FIELDS } from "./model-capabilities.ts";
import { ModelDetailsError, type RawModels } from "./model-entry.ts";
import { validateModels, type ModelsFile } from "./models-file.ts";

export const PENDING_CUSTOM_MODELS_FILE = "character-pending-custom-models.json";
export const PENDING_CUSTOM_MODELS_SCHEMA = 1;
/**
 * What a Character applies: the custom AI models to add (or replace, by id) and the ids to remove. v0.8.22.45: with it, when
 * there is one, the change of the router's Embedding models (`embedding`: the entries of embeddingModels to add or replace,
 * by id, and the ids to remove). v0.8.22.48: and, the same way, of the router's image models (`image`: of imageModels).
 */
export type RouterEntriesChange = { add: Array<Record<string, unknown>>; remove: string[] };
export type EmbeddingModelsChange = RouterEntriesChange;
/** T191: an AI model its service no longer serves (the model catalog's mark) and the one that takes its place in the fallbacks, if any. */
export type RetiredModel = { id: string; successor?: string };
export type CustomModelsChange = { add: Array<Record<string, unknown>>; remove: string[]; embedding?: RouterEntriesChange; image?: RouterEntriesChange; retire?: RetiredModel[] };
/** The provider of the router's Embedding models, the ones this request may add and remove (models-file.ts EmbeddingModelEntry). */
export const ROUTER_EMBEDDING_PROVIDER = "router";
/** v0.8.22.48: the provider of the router's image models (models-file.ts ImageModelEntry). */
export const ROUTER_IMAGE_PROVIDER = "router";
/**
 * v0.8.22.48: the lists of models.json a request may change for the router, beside the AI models: the request's part, the
 * list's field, the provider of the router's entries in it, what its models are called in an error, and whether the file
 * has to have the list (embeddingModels) or may be without one (imageModels).
 */
type RouterList = { part: "embedding" | "image"; field: "embeddingModels" | "imageModels"; provider: string; what: string; required: boolean };
const ROUTER_LISTS: readonly RouterList[] = [
    { part: "embedding", field: "embeddingModels", provider: ROUTER_EMBEDDING_PROVIDER, what: "Embedding", required: true },
    { part: "image", field: "imageModels", provider: ROUTER_IMAGE_PROVIDER, what: "image", required: false },
];

type Entry = Record<string, unknown>;
const models = (raw: RawModels): Entry[] => (Array.isArray(raw.models) ? raw.models : []);

function checked(next: RawModels): RawModels {
    try { validateModels(structuredClone(next) as unknown as ModelsFile); }
    catch (error) { throw new ModelDetailsError(400, error instanceof Error ? error.message : String(error)); }
    return next;
}

/** A name for the pull-downs: one line, 1 to 120 characters, not the name of another AI model of the file (v0.8.19.53: the subscription credits' twins of v0.8.19.51 are gone). */
export function customLabelOf(raw: RawModels, label: unknown, except?: string): string {
    const text = typeof label === "string" ? label.trim() : "";
    if (!text || text.length > 120 || /[\r\n]/u.test(text)) throw new ModelDetailsError(400, "The name must be one line of 1 to 120 characters.");
    if (models(raw).some((entry) => entry.id !== except && typeof entry.label === "string" && entry.label.toLowerCase() === text.toLowerCase())) {
        throw new ModelDetailsError(409, `The name ${text} is used by another AI model.`);
    }
    return text;
}

/** A new id ("custom-" and 8 hex digits) that the file does not have yet. */
export function newCustomModelId(raw: RawModels, randomHex: () => string): string {
    for (let attempt = 0; attempt < 20; attempt++) {
        const id = `custom-${randomHex().toLowerCase().replace(/[^0-9a-f]/gu, "").slice(0, 8).padEnd(8, "0")}`;
        if (!models(raw).some((entry) => entry.id === id)) return id;
    }
    throw new ModelDetailsError(500, "No new id could be made for the AI model.");
}

/**
 * The custom AI model made from `baseId` of `raw`: its entry, with `fields` (the editable settings of the dialog, as a
 * whole: a field left out or null is removed) and `embedding` ("default", or the ids of embeddingModels), named `label`,
 * under `id`; never the default AI model, always selectable. Checked with the file it joins.
 */
export function customModelOf(raw: RawModels, baseId: string, id: string, label: string, fields: Record<string, unknown>, embedding: unknown): Entry {
    const base = models(raw).find((entry) => entry.id === baseId);
    if (!base) throw new ModelDetailsError(404, `The AI model ${baseId} is not in models.json.`);
    if (!fields || typeof fields !== "object" || Array.isArray(fields)) throw new ModelDetailsError(400, "The settings must be an object.");
    const unknown = Object.keys(fields).filter((key) => !(EDITABLE_MODEL_FIELDS as readonly string[]).includes(key));
    if (unknown.length) throw new ModelDetailsError(400, `These settings cannot be edited here: ${unknown.join(", ")}.`);
    const entry: Entry = structuredClone(base);
    delete entry.defaultCharacterModel;
    for (const key of EDITABLE_MODEL_FIELDS) {
        const value = fields[key];
        if (value === undefined || value === null) delete entry[key]; else entry[key] = structuredClone(value);
    }
    if (embedding === "default") delete entry.embedding;
    else if (Array.isArray(embedding)) entry.embedding = embedding.map((value) => String(value));
    else if (embedding !== undefined) throw new ModelDetailsError(400, "embedding must be \"default\" or a list of Embedding model ids.");
    Object.assign(entry, { id, label: customLabelOf(raw, label), selectable: true, custom: true });
    checked({ ...raw, models: [...models(raw), entry] });
    return entry;
}

/** The file with `change` applied (an added one replaces the entry of its id), checked whole. Only a custom AI model is removed. */
export function withCustomModels(raw: RawModels, change: CustomModelsChange): RawModels {
    let list = models(raw);
    for (const id of change.remove) {
        const entry = list.find((item) => item.id === id);
        if (!entry) continue; // already gone
        if (entry.custom !== true) throw new ModelDetailsError(400, `The AI model ${id} is not a custom one; only those can be deleted.`);
        list = list.filter((item) => item.id !== id);
    }
    for (const entry of change.add) list = withEntry(list, entry);
    list = withRetiredModels(list, change.retire);
    return checked({ ...raw, models: list, ...Object.assign({}, ...ROUTER_LISTS.map((of) => routerListWith(raw, of, change[of.part]))) });
}
/** T191: `list` with each retired AI model of `retire` applied (withRetired); the list as it is when there is none (Heaven's Door shows a stopped Character's waiting request so too). */
export function withRetiredModels(list: readonly Entry[], retire: readonly RetiredModel[] | undefined): Entry[] {
    if (!retire) return [...list];
    let next = [...list];
    for (const retired of retire) next = withRetired(next, retired);
    return next;
}
/**
 * T191: `list` with a retired AI model no longer chosen (selectable false; the entry stays: a Character that uses it keeps it, and
 * its records name it) and, in every fallback, its successor in its place (left out where the successor is not in the list, is
 * the entry itself or is in that fallback already). A model the list has not is nothing to change.
 */
function withRetired(list: readonly Entry[], retired: RetiredModel): Entry[] {
    if (!list.some((item) => item.id === retired.id)) return [...list];
    const successor = retired.successor !== undefined && list.some((item) => item.id === retired.successor) ? retired.successor : undefined;
    return list.map((item) => {
        const next = item.id === retired.id ? { ...structuredClone(item), selectable: false } : structuredClone(item);
        if (!Array.isArray(next.fallback) || !next.fallback.includes(retired.id)) return next;
        const keep = successor !== undefined && successor !== next.id && !next.fallback.includes(successor);
        next.fallback = next.fallback.flatMap((id: unknown) => (id !== retired.id ? [id] : keep ? [successor] : []));
        return next;
    });
}
/** One list with `entry` in the place of the entry of its id, or after the others. */
function withEntry(list: readonly Entry[], entry: Entry): Entry[] {
    const at = list.findIndex((item) => item.id === entry.id);
    return at < 0 ? [...list, structuredClone(entry)] : list.map((item, index) => (index === at ? structuredClone(entry) : item));
}
const isEntryObject = (item: unknown): boolean => Boolean(item) && typeof item === "object" && !Array.isArray(item);
/**
 * v0.8.22.45: `embeddingModels` of the file with the router's Embedding models changed (nothing when the request has no such
 * change). Only a router's Embedding model is removed; one that is not there is already gone. v0.8.22.48: the same of
 * `imageModels` with the router's image models (`of`: which list).
 */
function routerListWith(raw: RawModels, of: RouterList, change: RouterEntriesChange | undefined): Record<string, Entry[]> {
    if (!change) return {};
    let list = routerListOf(raw, of);
    for (const id of change.remove) {
        if (list.some((item) => item.id === id && item.provider !== of.provider)) throw new ModelDetailsError(400, `The ${of.what} model ${id} is not a router's; only those can be removed.`);
        list = list.filter((item) => item.id !== id);
    }
    for (const entry of change.add) list = withEntry(list, entry);
    return { [of.field]: list };
}
/**
 * The list of the file a change is applied to. One that is no list of entries is not written over with the request's
 * entries (it is the file's error); a list the file may be without (imageModels) is none when it is not there.
 */
function routerListOf(raw: RawModels, of: RouterList): Entry[] {
    const stored = (raw as Record<string, unknown>)[of.field];
    if (stored === undefined && !of.required) return [];
    if (!Array.isArray(stored) || !stored.every(isEntryObject)) throw new ModelDetailsError(400, `config/models.json: ${of.field} must be an array of entries; the router's ${of.what} models are not applied to it.`);
    return stored as Entry[];
}
/** Why a custom AI model cannot be deleted from this file (another AI model names it as its Aux, deliberation model or fallback), or null. */
export function customModelReferences(raw: RawModels, id: string): string | null {
    const users = customModelUsers(raw, id);
    return users.length ? users.join(", ") : null;
}
/** v0.8.22.75: the names of the AI models that have this one as their Aux model or a fallback (T131: or deliberation model) (each its own: a page words them). */
export function customModelUsers(raw: RawModels, id: string): string[] {
    return models(raw).filter((entry) => entry.id !== id && (entry.auxModel === id || entry.deliberationModel === id || (Array.isArray(entry.fallback) && entry.fallback.includes(id)))).map((entry) => String(entry.label ?? entry.id));
}

/** The request file read (version 1), or a ModelDetailsError that says what is wrong. */
export function parsePendingCustomModels(value: unknown): CustomModelsChange {
    const request = value as { schemaVersion?: unknown; add?: unknown; remove?: unknown } | null;
    if (!request || typeof request !== "object" || request.schemaVersion !== PENDING_CUSTOM_MODELS_SCHEMA || !Array.isArray(request.add) || !Array.isArray(request.remove)) {
        throw new ModelDetailsError(400, `${PENDING_CUSTOM_MODELS_FILE} is not a request of version ${PENDING_CUSTOM_MODELS_SCHEMA} with add and remove.`);
    }
    const add = request.add.map((item, index) => {
        if (!item || typeof item !== "object" || Array.isArray(item) || (item as Entry).custom !== true || typeof (item as Entry).id !== "string") {
            throw new ModelDetailsError(400, `${PENDING_CUSTOM_MODELS_FILE}: add ${index + 1} is not a custom AI model.`);
        }
        return structuredClone(item) as Entry;
    });
    const remove = request.remove.map((id) => { if (typeof id !== "string" || !id) throw new ModelDetailsError(400, `${PENDING_CUSTOM_MODELS_FILE}: remove holds a value that is not an id.`); return id; });
    return { add, remove, ...Object.assign({}, ...ROUTER_LISTS.map((of) => routerPartOfRequest(request as Record<string, unknown>, of))), ...retiredOfRequest((request as Record<string, unknown>).retire) };
}
/** T191: the retired AI models a request carries (none when it has no such part). */
function retiredOfRequest(value: unknown): { retire?: RetiredModel[] } {
    if (value === undefined) return {};
    const retire = retiredModelsOf(value);
    if (!retire) throw new ModelDetailsError(400, `${PENDING_CUSTOM_MODELS_FILE}: retire is not a list of retired AI models (id, successor).`);
    return { retire };
}
/**
 * T191: a list of retired AI models (`[{ id, successor? }]`, each a name that is not empty) as the model catalog and a request carry
 * it, with only those fields; null when it is not one (the one check of both: model-catalog.ts catalogRetired, the request).
 */
export function retiredModelsOf(value: unknown): RetiredModel[] | null {
    const named = (text: unknown): boolean => typeof text === "string" && text !== "";
    const isRetired = (item: unknown): boolean => isEntryObject(item) && named((item as Entry).id) && ((item as Entry).successor === undefined || named((item as Entry).successor));
    if (!Array.isArray(value) || !value.every(isRetired)) return null;
    return value.map((item: RetiredModel) => (item.successor === undefined ? { id: item.id } : { id: item.id, successor: item.successor }));
}
/** v0.8.22.45, v0.8.22.48: the change of one of the router's lists a request carries (none when it has no such part). */
function routerPartOfRequest(request: Record<string, unknown>, of: RouterList): Partial<Record<RouterList["part"], RouterEntriesChange>> {
    if (request[of.part] === undefined) return {};
    const part = request[of.part] as { add?: unknown; remove?: unknown } | null;
    const isEntry = (item: unknown): boolean => isEntryObject(item) && typeof (item as Entry).id === "string" && (item as Entry).provider === of.provider;
    if (!part || !Array.isArray(part.add) || !Array.isArray(part.remove) || !part.add.every(isEntry) || !part.remove.every((id) => typeof id === "string" && id !== "")) {
        throw new ModelDetailsError(400, `${PENDING_CUSTOM_MODELS_FILE}: ${of.part} is not a change of the router's ${of.what} models (add, remove).`);
    }
    return { [of.part]: { add: structuredClone(part.add) as Entry[], remove: [...part.remove as string[]] } };
}

/** A request with `next` after `waiting`: an id added and then removed (or the other way round) keeps the later one only. */
export function mergedCustomModels(waiting: CustomModelsChange | null, next: CustomModelsChange): CustomModelsChange {
    return { ...laterOnes(waiting, next), ...Object.assign({}, ...ROUTER_LISTS.map((of) => mergedRouterPart(waiting, next, of.part))), ...mergedRetired(waiting?.retire, next.retire) };
}
/** T191: the retired AI models of both requests; of an id in both, the later one's successor. */
function mergedRetired(before: readonly RetiredModel[] | undefined, after: readonly RetiredModel[] | undefined): { retire?: RetiredModel[] } {
    if (!after) return before ? { retire: before.map((item) => ({ ...item })) } : {};
    const later = new Set(after.map((item) => item.id));
    const kept = before ? before.filter((item) => !later.has(item.id)) : [];
    return { retire: [...kept, ...after].map((item) => ({ ...item })) };
}
/** One list of entries to add and of ids to remove, `after` following `before`: of an id in both, the later one. */
function laterOnes(before: RouterEntriesChange | null | undefined, after: RouterEntriesChange): RouterEntriesChange {
    const ids = new Set([...after.add.map((entry) => entry.id as string), ...after.remove]);
    const waiting = before ?? { add: [], remove: [] };
    return {
        add: [...waiting.add.filter((entry) => !ids.has(entry.id as string)), ...after.add.map((entry) => structuredClone(entry))],
        remove: [...waiting.remove.filter((id) => !ids.has(id)), ...after.remove],
    };
}
/** v0.8.22.45, v0.8.22.48: the same for a part of the router's lists; no part when neither request has one. */
function mergedRouterPart(waiting: CustomModelsChange | null, next: CustomModelsChange, part: RouterList["part"]): Partial<Record<RouterList["part"], RouterEntriesChange>> {
    const before = waiting?.[part], after = next[part];
    if (!before && !after) return {};
    return { [part]: laterOnes(before, after ?? { add: [], remove: [] }) };
}

export function pendingCustomModelsText(change: CustomModelsChange): string {
    return `${JSON.stringify({ schemaVersion: PENDING_CUSTOM_MODELS_SCHEMA, add: change.add, remove: change.remove, embedding: change.embedding, image: change.image, retire: change.retire }, null, 2)}\n`; // v0.8.22.45: embedding; v0.8.22.48: image; T191: retire (each left out when there is none)
}
