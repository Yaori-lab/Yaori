/**
 * v0.8.15.135 (the AI model's details have the same layout in the settings screen and in each Character's screen, and the Embedding model is in both): the Embedding models chosen in [Detailed settings], as written into a models.json — the Character's own (config.ts,
 * the character editor) and IC-Source's (Akane Chat's settings; the template new Characters get). No I/O. The Independent
 * Character, Akane Chat, Heaven's Door and Gold Experience ship the same file (a test checks it), so every screen writes
 * the same thing.
 *
 * v0.8.15.139 (DEVELOPMENT-HANDOVER "Embedding model"): the Embedding models are an attribute of
 * the AI model, like its auxModel. [Detailed settings] of an AI model checks the ones it uses (its `embedding`: IDs of the list
 * models.json embeddingModels; none checked: none; "default": the attribute is removed) and registers local LLMs (the
 * list's local models: their server's URL, model and key variable; any number). A change is one EmbeddingChange.
 * Saved for a Character, it is a request applied on its next start (PENDING_EMBEDDING_FILE, schema 3).
 *
 * v0.8.15.142 (a floor per Embedding model, written in models.json per model and changeable on the screen next to the dimensions): a change also carries the recall floor of each model of the list (`recallFloors`, by ID), which
 * the request keeps too (schema 3; a request of schema 2 is not one of this version).
 */
import { defaultEmbeddingIds, embeddingDimensionsOf, embeddingIdsOf, embeddingSummaryOf, serverEmbedding, serverEmbeddingRegistered, type EmbeddingSummary } from "./embedding-summary.ts";
import { ModelDetailsError } from "./model-entry.ts";
import { validateModels, type EmbeddingModelEntry, type LongMemoryEmbeddingConfig, type ModelsFile } from "./models-file.ts";

/** The request a Character applies on its next start (config.ts applyPendingEmbedding). */
export const PENDING_EMBEDDING_FILE = "character-pending-embedding.json";
export const PENDING_EMBEDDING_SCHEMA = 3;
/** Whether an Embedding model of the list can be used now (OpenAI / Google Gemini: its key; a local one: registered). */
export type EmbeddingUsable = (entry: EmbeddingModelEntry) => boolean;

const clone = <T>(value: T): T => structuredClone(value);

/** v0.8.22.45: how each kind of Embedding model of the list is asked: a router's model as any OpenAI-style server is. */
const ASKED_AS = { openai: "openai", google: "google", "openai-compatible": "openai-compatible", sparse: "sparse", router: "openai-compatible" } as const satisfies Record<EmbeddingModelEntry["provider"], LongMemoryEmbeddingConfig["provider"]>;
/** How the Character asks an Embedding model of the list (embedding-client.ts). */
export function embeddingConfigOf(entry: EmbeddingModelEntry): LongMemoryEmbeddingConfig {
    return { enabled: true, provider: ASKED_AS[entry.provider], model: entry.model, ...(entry.apiKeyEnv ? { apiKeyEnv: entry.apiKeyEnv } : {}),
        ...(entry.baseUrl ? { baseUrl: entry.baseUrl } : {}), ...(entry.dimensions === undefined ? {} : { dimensions: entry.dimensions }),
        ...(entry.recallFloor === undefined ? {} : { recallFloor: entry.recallFloor }),
        ...(entry.timeoutSeconds === undefined ? {} : { timeoutSeconds: entry.timeoutSeconds }), // v0.8.19.74
        ...pictureConfigOf(entry), ...sparseDenseConfigOf(entry) };
}
/** T160: a model that embeds pictures, with its largest picture; T162: the form its input is written in. */
function pictureConfigOf(entry: EmbeddingModelEntry): Pick<LongMemoryEmbeddingConfig, "vision" | "visionLimits" | "inputFormat"> {
    return { ...(entry.vision === true ? { vision: true, ...(entry.visionLimits ? { visionLimits: entry.visionLimits } : {}) } : {}),
        ...(entry.inputFormat ? { inputFormat: entry.inputFormat } : {}) };
}
/** v0.8.19.191: a sparse model's dense vector (asked for when `dense` is true) and that vector's floor, for the Character. */
function sparseDenseConfigOf(entry: EmbeddingModelEntry): Pick<LongMemoryEmbeddingConfig, "dense" | "denseRecallFloor"> {
    return { ...(entry.dense === true ? { dense: true } : {}), ...(entry.denseRecallFloor === undefined ? {} : { denseRecallFloor: entry.denseRecallFloor }) };
}
/**
 * v0.8.19.191: a sparse model's `dense` and `denseRecallFloor` as sent from [Detailed settings], else as they were (a new one without
 * them: neither). Checked with the rest of models.json (validateModels).
 */
function sparseDenseChange(value: Record<string, unknown>, provider: string, known: EmbeddingModelEntry | undefined): Pick<EmbeddingModelEntry, "dense" | "denseRecallFloor"> {
    if (provider !== "sparse") return {};
    const dense = value.dense === undefined ? known?.dense : value.dense;
    const denseRecallFloor = value.denseRecallFloor === undefined ? known?.denseRecallFloor : Number(value.denseRecallFloor);
    return { ...(dense === undefined ? {} : { dense: dense as boolean }), ...(denseRecallFloor === undefined ? {} : { denseRecallFloor }) };
}
/** The settings of the Embedding models `modelId` uses, in its order (the first is the main one). */
export function embeddingConfigsOf(models: ModelsFile, modelId: string, usable: EmbeddingUsable): { configs: LongMemoryEmbeddingConfig[]; defaulted: boolean } {
    const { ids, defaulted } = embeddingIdsOf(models, modelId, (entry) => usable(entry as EmbeddingModelEntry));
    const configs = ids.flatMap((id) => { const entry = models.embeddingModels.find((item) => item.id === id); return entry ? [embeddingConfigOf(entry)] : []; });
    return { configs, defaulted };
}
export function embeddingSummaryFor(models: ModelsFile, modelId: string, usable: EmbeddingUsable): EmbeddingSummary[] {
    return embeddingSummaryOf(models, modelId, (entry) => usable(entry as EmbeddingModelEntry));
}

/** What [Detailed settings] shows for an AI model: the list (with what can be used now) and the ones it uses. */
export type EmbeddingView = {
    model: string;
    /** The AI model's company: the list shows its own models first and the others under [Show all]. */
    provider: string;
    /** The ones it names, or the default it uses now (`defaulted`). */
    ids: string[];
    defaulted: boolean;
    /** v0.8.15.140 (SA139-03): the default it would use now, also when it names its own ([Use the default] shows and checks it). */
    defaultIds: string[];
    entries: Array<EmbeddingModelEntry & { available: boolean; own: boolean; shownDimensions?: number }>;
    summary: EmbeddingSummary[];
};
export function embeddingView(models: ModelsFile, modelId: string, usable: EmbeddingUsable): EmbeddingView {
    const model = models.models.find((item) => item.id === modelId);
    if (!model) throw new ModelDetailsError(404, `Model ${modelId} does not exist in models.json.`);
    const { ids, defaulted } = embeddingIdsOf(models, modelId, (entry) => usable(entry as EmbeddingModelEntry));
    return {
        model: model.id, provider: model.provider, ids, defaulted,
        defaultIds: defaultEmbeddingIds(models.embeddingModels, model.provider, (entry) => usable(entry as EmbeddingModelEntry)),
        entries: models.embeddingModels.map((entry) => {
            const shownDimensions = embeddingDimensionsOf(entry);
            return { ...clone(entry), available: usable(entry), own: entry.provider === model.provider, ...(shownDimensions ? { shownDimensions } : {}) };
        }),
        summary: embeddingSummaryFor(models, modelId, usable),
    };
}

/**
 * One change from [Detailed settings]: the AI model's Embedding models (null: the default), the local models of the list and
 * (v0.8.15.142) the recall floors of the models of the list, by ID (the ones not named keep theirs).
 */
export type EmbeddingChange = { model: string; embedding: string[] | null; localModels: EmbeddingModelEntry[]; recallFloors: Record<string, number>;
    /** v0.8.19.74: the time-outs (seconds) of the models of the list, by ID (the ones not named keep theirs). */
    timeouts?: Record<string, number> };

/**
 * `models` with the local models of the list replaced and the Embedding models of the AI models set (null: the default),
 * checked with the startup check (a ModelDetailsError with its reason when refused). What is returned is `models` as it
 * was given (a file as written stays as written) with only those changes.
 */
function withEmbeddings(models: ModelsFile, localModels: readonly EmbeddingModelEntry[], settings: Readonly<Record<string, string[] | null>>,
    recallFloors: Readonly<Record<string, number>> = {}, timeouts: Readonly<Record<string, number>> = {}): ModelsFile {
    for (const id of Object.keys(settings)) if (!models.models.some((item) => item.id === id)) throw new ModelDetailsError(404, `Model ${id} does not exist in models.json.`);
    // The local models are replaced as a whole; OpenAI's and Google Gemini's stay as they are.
    // v0.8.15.143: so are the sparse ones (a server the user runs, like a local LLM).
    const embeddingModels = [...models.embeddingModels.filter((entry) => !serverEmbedding(entry)).map(clone), ...clone(localModels)];
    for (const id of [...Object.keys(recallFloors), ...Object.keys(timeouts)]) if (!embeddingModels.some((entry) => entry.id === id)) throw new ModelDetailsError(400, `Embedding model ${id} is not in the list.`);
    const next: ModelsFile = {
        ...clone(models),
        // v0.8.15.142: a floor named is written into its model (checked with the rest below).
        embeddingModels: embeddingModels.map((entry) => (Object.hasOwn(recallFloors, entry.id) ? { ...entry, recallFloor: recallFloors[entry.id]! } : entry))
            .map((entry) => (Object.hasOwn(timeouts, entry.id) ? { ...entry, timeoutSeconds: timeouts[entry.id]! } : entry)), // v0.8.19.74
        models: models.models.map((item) => {
            if (!Object.hasOwn(settings, item.id)) return clone(item);
            const { embedding: _old, ...rest } = clone(item);
            const ids = settings[item.id];
            return ids === null || ids === undefined ? rest : { ...rest, embedding: [...ids] };
        }),
    };
    try { validateModels(clone(next)); }
    catch (error) { throw new ModelDetailsError(400, error instanceof Error ? error.message : String(error)); }
    return next;
}
/** `models` with the change made (checked; a ModelDetailsError 400 with its reason when refused). */
export function withEmbeddingChange(models: ModelsFile, change: EmbeddingChange): ModelsFile {
    return withEmbeddings(models, change.localModels, { [change.model]: change.embedding }, change.recallFloors, change.timeouts ?? {});
}

/** The change a body from the screen stands for, checked against `models` (the models.json it goes into). */
export function embeddingChangeOf(models: ModelsFile, input: Record<string, unknown>): EmbeddingChange {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new ModelDetailsError(400, "The setting must be an object.");
    const model = typeof input.model === "string" ? input.model.trim() : "";
    if (!model) throw new ModelDetailsError(400, "model (the AI model) is required.");
    const embedding = embeddingIdsChange(input.embedding);
    const current = models.embeddingModels.filter(serverEmbedding);
    const localModels = input.localModels === undefined ? clone(current) : localModelsChange(input.localModels, current);
    const recallFloors = recallFloorsChange(input.recallFloors);
    const timeouts = timeoutsChange(input.timeouts);
    const change = { model, embedding, localModels, recallFloors, ...(Object.keys(timeouts).length ? { timeouts } : {}) };
    withEmbeddingChange(models, change); // refused here with its reason
    return change;
}
/** The AI model's Embedding models as sent: a list of IDs, or null for the default (null or "default"). */
function embeddingIdsChange(sent: unknown): string[] | null {
    if (sent === null || sent === "default") return null;
    if (Array.isArray(sent) && sent.every((id) => typeof id === "string")) return (sent as string[]).map((id) => id.trim());
    throw new ModelDetailsError(400, "embedding must be a list of IDs of the Embedding models, or \"default\".");
}
/** The local models of the list as sent (`current`: the ones of the list now, by which a sent one keeps what it does not send). */
function localModelsChange(sent: unknown, current: readonly EmbeddingModelEntry[]): EmbeddingModelEntry[] {
    if (!Array.isArray(sent)) throw new ModelDetailsError(400, "localModels must be a list.");
    return sent.map((raw) => localModelChange(raw, current));
}
/** One local model as sent, checked (a local LLM or a sparse model only). */
function localModelChange(raw: unknown, current: readonly EmbeddingModelEntry[]): EmbeddingModelEntry {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ModelDetailsError(400, "Each local model must be an object.");
    const value = raw as Record<string, unknown>;
    if (value.provider !== undefined && !serverEmbedding({ provider: String(value.provider) })) throw new ModelDetailsError(400, "localModels takes local models only.");
    const id = typeof value.id === "string" ? value.id.trim() : "";
    const known = current.find((entry) => entry.id === id);
    const provider = localModelKind(value, known);
    return { id, label: sentText(value, "label") ?? known?.label ?? sentText(value, "model") ?? "", provider, model: sentText(value, "model") ?? "",
        ...localModelSizes(value, provider, known), ...localModelServer(value), ...localModelLimits(value, known),
        ...sparseDenseChange(value, provider, known), ...localModelPictures(known) }; // v0.8.19.191; T162
}
/**
 * T162: what the list says of a local model's pictures (`vision`, `visionLimits`) and of the form of its input (`inputFormat`) stays as
 * the list has it: the screen sends its server and numbers only, and a model registered there would else take texts only.
 */
function localModelPictures(known: EmbeddingModelEntry | undefined): Pick<EmbeddingModelEntry, "vision" | "visionLimits" | "inputFormat"> {
    if (!known) return {};
    return { ...(known.vision === undefined ? {} : { vision: known.vision }), ...(known.visionLimits ? { visionLimits: known.visionLimits } : {}),
        ...(known.inputFormat ? { inputFormat: known.inputFormat } : {}) };
}
/** v0.8.15.143: a sparse model of the list keeps its kind (a new one is a local LLM, as before). */
function localModelKind(value: Record<string, unknown>, known: EmbeddingModelEntry | undefined): "sparse" | "openai-compatible" {
    return known?.provider === "sparse" || value.provider === "sparse" ? "sparse" as const : "openai-compatible" as const;
}
/** A text field of a local model as sent, trimmed (absent or blank: undefined). */
function sentText(value: Record<string, unknown>, key: string): string | undefined {
    return typeof value[key] === "string" && (value[key] as string).trim() ? (value[key] as string).trim() : undefined;
}
/** A number field of a local model as sent (absent, null or "": undefined). */
function sentCount(value: Record<string, unknown>, key: string): number | undefined {
    return value[key] === undefined || value[key] === null || value[key] === "" ? undefined : Number(value[key]);
}
/**
 * v0.8.15.141 (being able to enter the dimensions is handier): the number of dimensions asked for is the one sent, for a
 * local model of the list too (absent: the model's own). Before, it changed only by writing models.json. A sparse model has neither.
 */
function localModelSizes(value: Record<string, unknown>, provider: string, known: EmbeddingModelEntry | undefined): Pick<EmbeddingModelEntry, "size" | "dimensions"> {
    const dimensions = provider === "sparse" ? undefined : sentCount(value, "dimensions");
    const size = provider === "sparse" ? undefined : known ? known.size : sentCount(value, "size") ?? dimensions;
    return { ...(size === undefined ? {} : { size }), ...(dimensions === undefined ? {} : { dimensions }) };
}
/** The server of a local model as sent: its URL and the variable of its key (each only when sent). */
function localModelServer(value: Record<string, unknown>): Pick<EmbeddingModelEntry, "baseUrl" | "apiKeyEnv"> {
    return { ...(sentText(value, "baseUrl") ? { baseUrl: sentText(value, "baseUrl") } : {}), ...(sentText(value, "apiKeyEnv") ? { apiKeyEnv: sentText(value, "apiKeyEnv") } : {}) };
}
/** v0.8.15.142: its recall floor as sent, else as it was (a new one without it: the specification's); v0.8.19.74: its time-out the same way. */
function localModelLimits(value: Record<string, unknown>, known: EmbeddingModelEntry | undefined): Pick<EmbeddingModelEntry, "recallFloor" | "timeoutSeconds"> {
    const recallFloor = value.recallFloor === undefined ? known?.recallFloor : Number(value.recallFloor);
    const timeoutSeconds = value.timeoutSeconds === undefined ? known?.timeoutSeconds : Number(value.timeoutSeconds);
    return { ...(recallFloor === undefined ? {} : { recallFloor }), ...(timeoutSeconds === undefined ? {} : { timeoutSeconds }) };
}
/** A number typed on the screen: a number, or a string that is not blank (anything else: NaN). */
function typedNumber(raw: unknown): number {
    return typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : Number.NaN;
}
/** v0.8.15.142: the recall floors typed beside the dimensions, by the ID of the model of the list (checked by withEmbeddingChange). */
function recallFloorsChange(sent: unknown): Record<string, number> {
    const recallFloors: Record<string, number> = {};
    if (sent === undefined) return recallFloors;
    if (!sent || typeof sent !== "object" || Array.isArray(sent)) throw new ModelDetailsError(400, "recallFloors must be an object of IDs and numbers.");
    for (const [id, raw] of Object.entries(sent as Record<string, unknown>)) {
        const floor = typedNumber(raw);
        if (!Number.isFinite(floor) || floor < 0 || floor > 1) throw new ModelDetailsError(400, `The recall floor of ${id} must be a number from 0 to 1.`);
        recallFloors[id.trim()] = floor;
    }
    return recallFloors;
}
/** v0.8.19.74: the time-outs typed in each model's [Detailed settings], by ID (whole seconds of 1 or more). */
function timeoutsChange(sent: unknown): Record<string, number> {
    const timeouts: Record<string, number> = {};
    if (sent === undefined) return timeouts;
    if (!sent || typeof sent !== "object" || Array.isArray(sent)) throw new ModelDetailsError(400, "timeouts must be an object of IDs and numbers.");
    for (const [id, raw] of Object.entries(sent as Record<string, unknown>)) {
        const seconds = typedNumber(raw);
        if (!Number.isSafeInteger(seconds) || seconds < 1) throw new ModelDetailsError(400, `The time-out of ${id} must be a whole number of seconds, 1 or more.`);
        timeouts[id.trim()] = seconds;
    }
    return timeouts;
}
export function changeLabel(change: EmbeddingChange): string {
    const registered = change.localModels.filter(serverEmbeddingRegistered).map((entry) => entry.id);
    const floors = Object.entries(change.recallFloors).map(([id, floor]) => `${id} ${floor}`);
    const timeouts = Object.entries(change.timeouts ?? {}).map(([id, seconds]) => `${id} ${seconds} s`); // v0.8.19.74
    return `${change.model}: ${change.embedding === null ? "default" : change.embedding.length ? change.embedding.join(" + ") : "none"}${registered.length ? `; local LLMs ${registered.join(", ")}` : ""}${floors.length ? `; recall floors ${floors.join(", ")}` : ""}${timeouts.length ? `; time-outs ${timeouts.join(", ")}` : ""}`;
}

/**
 * The request saved for a Character's next start: the local models of the list and, for each AI model changed, its
 * Embedding models (null: the default). Saving again adds to it (the latest list of local models).
 */
export type PendingEmbedding = { localModels: EmbeddingModelEntry[]; models: Record<string, string[] | null>; recallFloors: Record<string, number>;
    /** v0.8.19.74: the time-outs by ID (absent when none is set: pendingEmbeddingText). */
    timeouts?: Record<string, number> };
export function mergedPendingEmbedding(previous: PendingEmbedding | null, change: EmbeddingChange): PendingEmbedding {
    return { localModels: clone(change.localModels), models: { ...(previous ? clone(previous.models) : {}), [change.model]: change.embedding === null ? null : [...change.embedding] },
        recallFloors: { ...(previous ? clone(previous.recallFloors) : {}), ...clone(change.recallFloors) },
        timeouts: { ...(previous?.timeouts ? clone(previous.timeouts) : {}), ...clone(change.timeouts ?? {}) } };
}
/** `models` with a request applied (checked; an Error with the reason when it cannot be). */
export function withPendingEmbedding(models: ModelsFile, pending: PendingEmbedding): ModelsFile {
    // A floor of a local model that is no longer in the request's list is not applied (that model is gone).
    const ids = new Set([...models.embeddingModels.filter((entry) => !serverEmbedding(entry)).map((entry) => entry.id), ...pending.localModels.map((entry) => entry.id)]);
    const recallFloors = Object.fromEntries(Object.entries(pending.recallFloors).filter(([id]) => ids.has(id)));
    const timeouts = Object.fromEntries(Object.entries(pending.timeouts ?? {}).filter(([id]) => ids.has(id)));
    return withEmbeddings(models, pending.localModels, pending.models, recallFloors, timeouts);
}
/** The models of the current file a request changes, in the request's own view (for the screens). */
export function pendingView(models: ModelsFile, pending: PendingEmbedding, modelId: string, usable: EmbeddingUsable): EmbeddingView | null {
    try { return embeddingView(validateModels(withPendingEmbedding(models, pending)), modelId, usable); } catch { return null; }
}
/** An object that is not a list. */
const isMap = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
function checkPendingFloors(floors: Record<string, unknown>): void {
    for (const floor of Object.values(floors)) {
        if (typeof floor !== "number" || !Number.isFinite(floor) || floor < 0 || floor > 1) throw new Error(`${PENDING_EMBEDDING_FILE}: each recall floor must be a number from 0 to 1`);
    }
}
function checkPendingTimeouts(timeouts: unknown): void {
    if (timeouts !== undefined && (!isMap(timeouts) || Object.values(timeouts).some((seconds) => !Number.isSafeInteger(seconds) || (seconds as number) < 1))) {
        throw new Error(`${PENDING_EMBEDDING_FILE}: each time-out must be a whole number of seconds, 1 or more`);
    }
}
function checkPendingModelLists(models: Record<string, unknown>): void {
    for (const ids of Object.values(models)) {
        if (ids !== null && !(Array.isArray(ids) && ids.every((id) => typeof id === "string"))) throw new Error(`${PENDING_EMBEDDING_FILE}: each model's Embedding models must be a list of IDs or null`);
    }
}
/** v0.8.22.30: each local model is an entry with its ID (what an entry holds is checked with the whole file when the request is applied, validateModels). */
function checkPendingLocalModels(list: readonly unknown[]): void {
    for (const [index, entry] of list.entries()) {
        if (!isMap(entry) || typeof entry.id !== "string" || !entry.id) throw new Error(`${PENDING_EMBEDDING_FILE}: local model ${index + 1} is not an entry with an ID`);
    }
}
/**
 * A request file's content (its JSON); an Error with the reason when it is not a request of this version.
 * v0.8.22.30 (R24): its checks are functions of their own (the floors, the time-outs, the lists of the models, the local models).
 */
export function parsePendingEmbedding(raw: unknown): PendingEmbedding {
    const value = raw as { schemaVersion?: unknown; localModels?: unknown; models?: unknown; recallFloors?: unknown; timeouts?: unknown } | null;
    if (!isMap(value) || value.schemaVersion !== PENDING_EMBEDDING_SCHEMA || !Array.isArray(value.localModels) || !isMap(value.models) || !isMap(value.recallFloors)) {
        throw new Error(`${PENDING_EMBEDDING_FILE} is not a request of version ${PENDING_EMBEDDING_SCHEMA}`);
    }
    checkPendingFloors(value.recallFloors);
    checkPendingTimeouts(value.timeouts);
    checkPendingModelLists(value.models);
    checkPendingLocalModels(value.localModels);
    return { localModels: value.localModels as EmbeddingModelEntry[], models: value.models as Record<string, string[] | null>, recallFloors: value.recallFloors as Record<string, number>,
        ...(value.timeouts === undefined ? {} : { timeouts: value.timeouts as Record<string, number> }) };
}
/** The text of a request file for the next start. */
export function pendingEmbeddingText(pending: PendingEmbedding): string {
    return `${JSON.stringify({ schemaVersion: PENDING_EMBEDDING_SCHEMA, localModels: pending.localModels, models: pending.models, recallFloors: pending.recallFloors,
        ...(pending.timeouts && Object.keys(pending.timeouts).length ? { timeouts: pending.timeouts } : {}) }, null, 2)}\n`;
}
