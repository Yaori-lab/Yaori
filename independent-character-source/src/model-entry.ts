/**
 * v0.8.15.77 (asked for in v0.8.15.75: models.json edited on a screen): the settings of one model entry of
 * a models.json (model-capabilities.ts EDITABLE_MODEL_FIELDS) — read with what may be offered for it, replaced and
 * checked whole by the Characters' own startup check (models-file.ts validateModels) — and the request file a Character
 * applies itself on its next start (character-pending-model-entry.json). No file is read or written here.
 * Akane Chat holds a byte-identical copy (its model-details-v0.8.15.75 test compares them), as it does of
 * model-capabilities.ts, model-parameters.ts and models-file.ts.
 */
import { EDITABLE_MODEL_FIELDS, MODEL_FIELD_LIMITS, modelParameterCapabilities, type ApiKeyProvider, type EditableModelField, type ModelParameterCapabilities } from "./model-capabilities.ts";
import { declaredCapabilitiesOf, defaultImageFallback, inPullDownOrder, validateModels, VISION_PROVIDERS, type ModelsFile } from "./models-file.ts";

export const PENDING_MODEL_ENTRY_FILE = "character-pending-model-entry.json";
/**
 * v0.8.15.77: version 2 holds the settings of several models (the character editor can save more than one model before
 * the next start). Version 1 (v0.8.15.75 and 76: one model) is not read (no migration in the product: an [ERROR]).
 */
export const PENDING_MODEL_ENTRY_SCHEMA = 2;

/** v0.8.22.75: what an error says, by name (`code`) and values, for a page to word it in its reader's language (R17). */
export type SaidByName = { code: string; params?: Record<string, unknown> };
export class ModelDetailsError extends Error {
    readonly status: number;
    readonly said: SaidByName | undefined;
    constructor(status: number, message: string, said?: SaidByName) { super(message); this.name = "ModelDetailsError"; this.status = status; this.said = said; }
}

export type RawModels = { models?: Array<Record<string, unknown>> } & Record<string, unknown>;
export type EntryFields = Partial<Record<EditableModelField, unknown>>;
export type PendingModelEntry = { model: string; fields: Record<string, unknown> };

export type ModelDetails = {
    model: string;
    label: string;
    provider: ApiKeyProvider;
    apiModel: string;
    /** The editable fields as models.json has them now (a field left out is absent). */
    fields: EntryFields;
    capabilities: ModelParameterCapabilities;
    limits: typeof MODEL_FIELD_LIMITS;
    /** The models auxModel may name (the same provider, also ones not selectable), and fallback may name (every model). */
    auxChoices: Array<{ id: string; label: string }>;
    fallbackChoices: Array<{ id: string; label: string }>;
    /** v0.8.18.11: a custom AI model (saved under a name of the user's; it can be deleted). */
    custom: boolean;
    /** v0.8.18.11: the image model used when `fields.imageModel` is absent (the same provider's first; null: none). */
    imageDefault: { id: string; label: string } | null;
    /** v0.8.18.12: the image fallback used when `fields.imageFallback` is absent (models-file.ts defaultImageFallback). */
    imageFallbackDefault: string[];
    /** v0.8.18.12: every image model of the file by its name (the fallback list shows names; one without its key is still listed). */
    imageLabels: Array<{ id: string; label: string; provider: string }>;
    /** v0.8.19.52: whether the Details offer the "sees images" switch (the provider's requests carry images: VISION_PROVIDERS). */
    visionOffered: boolean;
};

function entryOf(raw: RawModels, modelId: string): Record<string, unknown> {
    const entry = (raw.models ?? []).find((item) => item && item.id === modelId);
    if (!entry) throw new ModelDetailsError(404, `The AI model ${modelId} is not in models.json.`);
    return entry;
}

/** The settings of one model entry, with what may be offered for it. */
export function detailsOf(raw: RawModels, modelId: string): ModelDetails {
    const entry = entryOf(raw, modelId);
    const provider = entry.provider as ApiKeyProvider;
    const apiModel = String(entry.apiModel ?? "");
    const fields: EntryFields = {};
    for (const key of EDITABLE_MODEL_FIELDS) if (entry[key] !== undefined) fields[key] = structuredClone(entry[key]);
    // v0.8.18.13: the Aux and fallback choices in the order of the pull-downs (models-file.ts inPullDownOrder)
    // v0.8.19.51: with the key (contract) and the price, so the dialog names a choice as the pull-downs do (public/model-price.js;
    // a model and its subscription credits' twin share a label)
    const list = inPullDownOrder(raw.models ?? []).filter((item) => typeof item.id === "string").map((item) => ({ id: item.id as string, label: typeof item.label === "string" ? item.label : item.id as string, provider: item.provider, apiKeyEnv: item.apiKeyEnv, ...(item.pricing ? { pricing: item.pricing } : {}) }));
    return {
        model: modelId, label: typeof entry.label === "string" ? entry.label : modelId, provider, apiModel, fields,
        capabilities: modelParameterCapabilities(provider, apiModel, declaredCapabilitiesOf(entry.capabilities, modelId, provider)), limits: MODEL_FIELD_LIMITS, // T191
        auxChoices: list.filter((item) => item.provider === provider),
        fallbackChoices: list,
        custom: entry.custom === true,
        imageDefault: imageDefaultOf(raw, provider),
        imageFallbackDefault: defaultImageFallback(raw as unknown as Pick<ModelsFile, "imageModels">),
        imageLabels: (Array.isArray(raw.imageModels) ? raw.imageModels as Array<Record<string, unknown>> : []).filter((item) => item && typeof item.id === "string")
            .map((item) => ({ id: item.id as string, label: typeof item.label === "string" ? item.label : item.id as string, provider: String(item.provider ?? "") })),
        visionOffered: VISION_PROVIDERS.includes(provider),
    };
}
/** v0.8.18.11: the same provider's first image model (models-file.ts imageModelOf without the entry's own choice). */
function imageDefaultOf(raw: RawModels, provider: unknown): { id: string; label: string } | null {
    const images = Array.isArray(raw.imageModels) ? raw.imageModels as Array<Record<string, unknown>> : [];
    const found = images.find((item) => item && item.provider === provider && typeof item.id === "string");
    return found ? { id: found.id as string, label: typeof found.label === "string" ? found.label : found.id as string } : null;
}

function checkFieldNames(fields: Record<string, unknown>): void {
    const unknown = Object.keys(fields).filter((key) => !(EDITABLE_MODEL_FIELDS as readonly string[]).includes(key));
    if (unknown.length) throw new ModelDetailsError(400, `These settings cannot be edited here: ${unknown.join(", ")}.`);
}

/**
 * An entry with its editable settings replaced (a field given as null, or left out of `fields` when `whole` is true, is removed):
 * the one rule of a save, of a waiting request and of a custom AI model made from another (custom-models.ts). A router's model
 * keeps its `baseUrl` whatever the fields say: that is its router's URL, which only the router's window sets and [Detailed settings]
 * does not show. A null only says that the screen did not show it (without it the model cannot be called, and the default AI model
 * speaks instead), and a URL is the one read then: a request that waited would undo the router's window's change since.
 */
export function entryWithFields(stored: Record<string, unknown>, fields: Record<string, unknown>, whole: boolean): Record<string, unknown> {
    checkFieldNames(fields);
    const entry = { ...stored };
    for (const key of EDITABLE_MODEL_FIELDS) {
        if (key === "baseUrl" && stored.provider === "router") continue;
        const value = Object.hasOwn(fields, key) ? fields[key] : whole ? null : undefined;
        if (value === undefined) continue;
        if (value === null) delete entry[key]; else entry[key] = structuredClone(value);
    }
    return entry;
}
function replaced(raw: RawModels, modelId: string, fields: Record<string, unknown>, whole: boolean): RawModels {
    const entry = entryWithFields(entryOf(raw, modelId), fields, whole);
    return { ...raw, models: (raw.models ?? []).map((item) => item && item.id === modelId ? entry : item) };
}

function checked(next: RawModels): RawModels {
    try { validateModels(structuredClone(next) as unknown as ModelsFile); }
    catch (error) { throw new ModelDetailsError(400, error instanceof Error ? error.message : String(error)); }
    return next;
}

/**
 * The file with the entry's editable fields replaced (a field given as null, or left out of `fields` when `whole` is
 * true, is removed). Unknown or not editable field names are an error; so is a result the startup check refuses.
 */
export function withEntryFields(raw: RawModels, modelId: string, fields: Record<string, unknown>, whole = false): RawModels {
    return checked(replaced(raw, modelId, fields, whole));
}

/** Every editable field of an entry, the absent ones as null (a request replaces the entry's settings whole). */
export function requestFieldsOf(raw: RawModels, modelId: string): Record<string, unknown> {
    const entry = entryOf(raw, modelId);
    const fields: Record<string, unknown> = {};
    for (const key of EDITABLE_MODEL_FIELDS) fields[key] = entry[key] === undefined ? null : structuredClone(entry[key]);
    return fields;
}

/** The entries of a request file (version 2). Anything else is an error with the reason. */
export function parsePendingEntries(value: unknown): PendingModelEntry[] {
    const request = value as { schemaVersion?: unknown; entries?: unknown } | null;
    if (!request || typeof request !== "object" || request.schemaVersion !== PENDING_MODEL_ENTRY_SCHEMA || !Array.isArray(request.entries)) {
        throw new ModelDetailsError(400, `not a request of version ${PENDING_MODEL_ENTRY_SCHEMA} with entries`);
    }
    const seen = new Set<string>();
    return request.entries.map((item, index) => {
        const entry = item as { model?: unknown; fields?: unknown } | null;
        const model = entry && typeof entry.model === "string" ? entry.model.trim() : "";
        const fields = entry?.fields;
        if (!model || !fields || typeof fields !== "object" || Array.isArray(fields)) throw new ModelDetailsError(400, `entry ${index + 1} has no model or no fields`);
        if (seen.has(model)) throw new ModelDetailsError(400, `model ${model} is written twice`);
        seen.add(model);
        checkFieldNames(fields as Record<string, unknown>);
        return { model, fields: structuredClone(fields) as Record<string, unknown> };
    });
}

/** The request entries with one model's settings replaced (or added at the end). */
function mergePendingEntry(entries: PendingModelEntry[], model: string, fields: Record<string, unknown>): PendingModelEntry[] {
    const next = entries.filter((item) => item.model !== model);
    next.push({ model, fields: structuredClone(fields) });
    return next;
}

/** The file with every request entry applied, checked whole once (all or nothing). */
export function withPendingEntries(raw: RawModels, entries: PendingModelEntry[]): RawModels {
    let next = raw;
    for (const { model, fields } of entries) next = replaced(next, model, fields, false);
    return checked(next);
}

/**
 * The request entries after saving one model's settings from a screen: `fields` replace the entry as the request
 * already has it (or as models.json has it) — a field left out is removed when `whole` — and every entry together must
 * pass the startup check against models.json as it is.
 */
export function pendingAfterSave(raw: RawModels, entries: PendingModelEntry[], modelId: string, fields: Record<string, unknown>, whole = true): PendingModelEntry[] {
    return savePending(raw, entries, modelId, fields, whole).entries;
}

/**
 * v0.8.15.105 (inefficiency 2 of the review of v0.8.15.95): the same, with the file as checked — a caller that
 * answers with the details uses it instead of building and checking the same file again (structuredClone included).
 */
export function savePending(raw: RawModels, entries: PendingModelEntry[], modelId: string, fields: Record<string, unknown>, whole = true): { entries: PendingModelEntry[]; applied: RawModels } {
    const view = entries.length ? withPendingEntries(raw, entries) : raw;
    const merged = mergePendingEntry(entries, modelId, requestFieldsOf(replaced(view, modelId, fields, whole), modelId));
    return { entries: merged, applied: withPendingEntries(raw, merged) };
}

/** The request file's text. */
export function pendingEntriesText(entries: PendingModelEntry[]): string {
    return `${JSON.stringify({ schemaVersion: PENDING_MODEL_ENTRY_SCHEMA, entries }, null, 2)}\n`;
}
