/**
 * v0.8.15.75 (editing models.json by hand can stop a Character from starting): the
 * [Detailed settings] of the default AI model in Akane Chat's settings. It edits the settings of one model entry
 * (model-capabilities.ts EDITABLE_MODEL_FIELDS) of IC-Source's config/models.json — the template new Characters get —
 * offering only what the model allows (model-capabilities.ts) and writing only a file that passes the Characters' own
 * startup check (models-file.ts validateModels). "Set for all Characters" hands those settings to every Character
 * (writePendingEntry): each applies them itself on its next start.
 * v0.8.15.77: the logic without files is model-entry.ts, a byte-identical copy of the Character's (as are
 * model-capabilities.ts, model-parameters.ts and models-file.ts); the request holds the settings of several models.
 * The character editor's [Detailed settings] does not use this file: the Character reads and saves its own (management
 * model-details, forwarded).
 */
import { existsSync } from "node:fs";
import { OPENAI_IMAGE_SIZES } from "../public/image-size.js"; // v0.8.22.76 (R13): the sizes an OpenAI image model takes, the screens' one list
import path from "node:path";
import { replaceFileDurableSync } from "./durable-file.ts";
import { storedJson, storedObject, storedText } from "./stored-file.ts";
import { requiredStoredObject, storedModelsIfThere } from "./stored-object.ts";
import { PENDING_CUSTOM_MODELS_FILE, parsePendingCustomModels, withCustomModels } from "./custom-models.ts"; // v0.8.19.161
import { ModelDetailsError, PENDING_MODEL_ENTRY_FILE, detailsOf, parsePendingEntries, pendingAfterSave, pendingEntriesText, requestFieldsOf, withEntryFields, type ModelDetails, type RawModels } from "./model-entry.ts";
import { IMAGE_KEY_ENVS, imageDrawingSettingsOf, routerKeyOfEntry, localModelLabel, validateModels, type ImageDrawingSettings, type ImageModelEntry, type ModelPricing, type ModelsFile, imageSizeFits } from "./models-file.ts"; // v0.8.19.70: drawing
import { serverEmbedding, serverEmbeddingRegistered } from "./embedding-summary.ts";
import { PENDING_EMBEDDING_FILE, embeddingChangeOf, embeddingView, mergedPendingEmbedding, parsePendingEmbedding, pendingEmbeddingText, withEmbeddingChange, withPendingEmbedding,
    type EmbeddingChange, type EmbeddingUsable, type EmbeddingView, type PendingEmbedding } from "./embedding-choice.ts";
import { apiKeySlotEnv, envValues, isUsableKey } from "./source-api-keys.ts";
import { routerKeyOfModel } from "./router-slots.ts"; // v0.8.22.61: a router's Embedding model by its own router's key
import { checkImageServer, cloudItemsOf /* v0.8.22.64 */, mergeServedImageModels, imageEntriesWithChange } from "./image-server-choice.ts"; // v0.8.19.9; v0.8.19.14 imageEntriesWithChange
import { imageServersMoved } from "./image-entrance.ts"; // v0.8.19.205
import { drawImage, testImageModel, referenceImage, ImageGenerationError, MAX_REFERENCE_IMAGES, MAX_REFERENCE_BYTES, type ImageCallRecorder, type ImageDrawing, type ImageModelTest, type ReferenceImage } from "./image-generation.ts"; // v0.8.15.176; v0.8.19.8 drawImage; v0.8.19.12 reference images
import { PENDING_IMAGE_MODELS_FILE, imageModelsChangeOf, imageModelsView, parsePendingImageModels, pendingImageModelsText, withImageModelsChange, withoutGoneImageFallbacks, type ImageModelsChange, type ImageModelsView } from "./image-server-choice.ts"; // v0.8.15.174 (withImageModelsChange: the request's check)

export { ModelDetailsError, PENDING_MODEL_ENTRY_FILE };

/** A models.json, or a request file, as stored (v0.8.20.13, R10: through the one entry, stored-object.ts). */
const readRaw = (file: string): RawModels => requiredStoredObject<RawModels>(file);
/**
 * v0.8.20.13 (R10): a request that waits for a Character (a file in its folder it applies at its next start), as `parse` reads
 * it; null only when no such request waits. One that is there and cannot be read, or is not such a request, is an error naming
 * it, and nothing is written over it (until 0.8.20.12 four of the six readers took it for "none" and saved a new one in its place).
 */
function waitingRequest<T>(characterDir: string, name: string, parse: (raw: RawModels) => T): T | null {
    try { return storedJson(path.join(characterDir, name), (value) => parse(storedObject(value) as RawModels)); }
    catch (error) { throw new ModelDetailsError(500, `${name} cannot be read (${error instanceof Error ? error.message : String(error)}).`); }
}

/** The settings of one model entry of a models.json, with what may be offered for it. */
export function readModelDetails(modelsPath: string, modelId: string): ModelDetails {
    if (!existsSync(modelsPath)) throw new ModelDetailsError(500, `${modelsPath} was not found.`);
    return detailsOf(readRaw(modelsPath), modelId);
}

/** Saves the settings of IC-Source's entry (checked whole first) and returns them as saved. */
export function saveModelDetails(modelsPath: string, modelId: string, fields: Record<string, unknown>): ModelDetails {
    if (!fields || typeof fields !== "object" || Array.isArray(fields)) throw new ModelDetailsError(400, "The settings must be an object.");
    const next = withEntryFields(readRaw(modelsPath), modelId, fields, true);
    replaceFileDurableSync(modelsPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    return detailsOf(next, modelId);
}

/**
 * "Set for all Characters": the request a Character applies itself on its next start (its config.ts
 * applyPendingModelEntry) — every editable field of IC-Source's entry, a field IC-Source leaves out as null (removed),
 * added to what the request already holds (v0.8.15.77: the character editor may have saved other models). Checked first
 * against the Character's own models.json (it may lack the model, or a model the settings name): such a Character gets
 * no request and is reported.
 */
export function writePendingEntry(characterDir: string, sourceModelsPath: string, modelId: string): void {
    const fields = requestFieldsOf(readRaw(sourceModelsPath), modelId);
    const own = path.join(characterDir, "config", "models.json");
    if (!existsSync(own)) throw new ModelDetailsError(500, "The Character's config/models.json was not found.");
    const file = path.join(characterDir, PENDING_MODEL_ENTRY_FILE);
    const waiting = waitingRequest(characterDir, PENDING_MODEL_ENTRY_FILE, parsePendingEntries) ?? [];
    const entries = pendingAfterSave(withWaitingImageModels(characterDir, readRaw(own)), waiting, modelId, fields); // throws with the reason when its own file cannot take them
    replaceFileDurableSync(file, pendingEntriesText(entries), "utf8");
}

/**
 * v0.8.19.84 ("Set for all Characters" refused a Character because an image fallback of the AI model was
 * not in its imageModels, though that image server was set): the Character's models.json as it will be when its entry request is
 * applied. At its start the Character applies a waiting image models request first, then the entry request (config.ts
 * applyPendingImageModels, then applyPendingModelEntry), so an entry naming an image server that the waiting request
 * brings is checked with it. A request its models.json cannot take is not counted (the Character drops it at its start too).
 * v0.8.20.13 (R10): one that cannot be read is an error (waitingRequest); it was "not counted" too.
 */
function withWaitingImageModels(characterDir: string, raw: RawModels): RawModels {
    const change = waitingRequest(characterDir, PENDING_IMAGE_MODELS_FILE, parsePendingImageModels);
    let next = raw;
    if (change) { try { next = rawWithImageModelsChange(raw, change); } catch { next = raw; } }
    return withWaitingCustomModels(characterDir, next);
}
/**
 * v0.8.19.161 (a local LLM candidate made an AI model is handed over as a custom AI model, then given its server URL): the custom AI
 * models waiting for the Character come before its entry request too (config.ts applyPendingCustomModels, then applyPendingModelEntry).
 */
function withWaitingCustomModels(characterDir: string, raw: RawModels): RawModels {
    const change = waitingRequest(characterDir, PENDING_CUSTOM_MODELS_FILE, parsePendingCustomModels);
    if (!change) return raw;
    try { return withCustomModels(raw, change); }
    catch { return raw; }
}

/**
 * v0.8.19.64 (the time-outs of [API keys / local LLM settings]): a request with only `fields` of one model, added to what the request
 * already holds; the Character's own other settings of that model stay as they are (writePendingEntry hands every field).
 */
export function writePendingFields(characterDir: string, modelId: string, fields: Record<string, unknown>): void {
    const own = path.join(characterDir, "config", "models.json");
    if (!existsSync(own)) throw new ModelDetailsError(500, "The Character's config/models.json was not found.");
    const file = path.join(characterDir, PENDING_MODEL_ENTRY_FILE);
    const waiting = waitingRequest(characterDir, PENDING_MODEL_ENTRY_FILE, parsePendingEntries) ?? [];
    replaceFileDurableSync(file, pendingEntriesText(pendingAfterSave(readRaw(own), waiting, modelId, fields, false)), "utf8");
}

/**
 * v0.8.15.135 (the AI model's details have the same layout in the settings screen and in each Character's screen, and the Embedding model is in both): the Embedding models of the settings' [Detailed settings] — IC-Source's config/models.json (what new
 * Characters start with), read and written with embedding-choice.ts, the Characters' own code. Written at once (IC-Source
 * runs nothing), only when the whole file passes the startup check. Answered in the shape the character editor gets from a
 * Character (embedding-editor.js reads both); `pending` is always null here.
 * v0.8.15.139 (DEVELOPMENT-HANDOVER "Embedding model"): per AI model (its `embedding`), with the
 * list of Embedding models and its local LLMs.
 */
export type SourceEmbedding = { current: EmbeddingView; pending: null };
export const sourceModelsPathOf = (sourceDir: string): string => path.join(sourceDir, "config", "models.json");
function validated(raw: RawModels, where: string): ModelsFile {
    try { return validateModels(structuredClone(raw) as unknown as ModelsFile); }
    catch (error) { throw new ModelDetailsError(500, `${where} does not pass the startup check (${error instanceof Error ? error.message : String(error)}).`); }
}
/**
 * IC-Source's keys decide which of OpenAI's and Google Gemini's (v0.8.22.45: and a router's) can be used; a local LLM once
 * registered. v0.8.22.61 (several routers): a router's by the key of its own router (its apiKeyEnv; another router's key is
 * another address's, and the Character looks for its key by that name only).
 */
function sourceUsable(sourceDir: string, models: ModelsFile): EmbeddingUsable {
    const values = sourceEnvValues(sourceDir);
    const disabled = new Set(models.disabledProviders ?? []);
    return (entry) => serverEmbedding(entry) ? serverEmbeddingRegistered(entry) : isUsableKey(values.get(embeddingKeyName(entry))) && !disabled.has(entry.provider as "openai" | "google");
}
/** v0.8.22.61: the name of the key an Embedding model of a service is called with: a router's, its own router's; another, its maker's slot's. */
function embeddingKeyName(entry: { provider: string; apiKeyEnv?: string }): string {
    return entry.provider === "router" ? routerKeyOfModel(entry.apiKeyEnv) : apiKeySlotEnv(entry.provider) ?? "";
}
export function readSourceEmbedding(sourceDir: string, modelId: string): SourceEmbedding {
    const modelsPath = sourceModelsPathOf(sourceDir);
    if (!existsSync(modelsPath)) throw new ModelDetailsError(500, `${modelsPath} was not found.`);
    const models = validated(readRaw(modelsPath), "IC-Source's config/models.json");
    return { current: embeddingView(models, modelId, sourceUsable(sourceDir, models)), pending: null };
}
/** Saves a change of the screen into IC-Source's models.json (the file as written, with only that change). */
export function saveSourceEmbedding(sourceDir: string, input: Record<string, unknown>): SourceEmbedding {
    const modelsPath = sourceModelsPathOf(sourceDir);
    if (!existsSync(modelsPath)) throw new ModelDetailsError(500, `${modelsPath} was not found.`);
    const raw = readRaw(modelsPath) as unknown as ModelsFile;
    const change = embeddingChangeOf(validated(raw as unknown as RawModels, "IC-Source's config/models.json"), input); // checked whole (400 with the reason)
    replaceFileDurableSync(modelsPath, `${JSON.stringify(withEmbeddingChange(raw, change), null, 2)}\n`, "utf8");
    return readSourceEmbedding(sourceDir, change.model);
}
/**
 * "Set for all Characters": IC-Source's Embedding models of the AI model set for all, and its local LLMs, read and checked
 * once for all the Characters (v0.8.15.136, E135-01 of the efficiency review of v0.8.15.135).
 */
export function sourceEmbeddingChange(sourceModelsPath: string, modelId: string): EmbeddingChange {
    const models = validated(readRaw(sourceModelsPath), "IC-Source's config/models.json");
    const model = models.models.find((item) => item.id === modelId);
    if (!model) throw new ModelDetailsError(404, `Model ${modelId} does not exist in IC-Source's config/models.json.`);
    // v0.8.15.142: and the recall floors of its list, so each Character gets the template's floors too.
    const recallFloors = Object.fromEntries(models.embeddingModels.flatMap((entry) => (entry.recallFloor === undefined ? [] : [[entry.id, entry.recallFloor]])));
    const timeouts = Object.fromEntries(models.embeddingModels.flatMap((entry) => (entry.timeoutSeconds === undefined ? [] : [[entry.id, entry.timeoutSeconds]]))); // v0.8.19.74
    return { model: modelId, embedding: model.embedding ? [...model.embedding] : null, localModels: models.embeddingModels.filter(serverEmbedding), recallFloors, ...(Object.keys(timeouts).length ? { timeouts } : {}) }; // v0.8.15.143: with the sparse ones
}
/**
 * The change as a request the Character applies itself on its next start (its config.ts applyPendingEmbedding), checked
 * first against its own models.json. "unchanged" (nothing written) when its models.json already has it and nothing else
 * waits.
 */
/**
 * v0.8.15.174 (a local image server set up and checked in the AI model's details, as the other local LLMs are):
 * the local image servers of IC-Source's models.json (the template new Characters get), read and written with
 * image-server-choice.ts, the Characters' own code; written at once, only when the whole file passes the startup check.
 */
export type SourceImageModels = { current: ImageModelsView; pending: null };
export function readSourceImageModels(sourceDir: string): SourceImageModels {
    const modelsPath = sourceModelsPathOf(sourceDir);
    if (!existsSync(modelsPath)) throw new ModelDetailsError(500, `${modelsPath} was not found.`);
    return { current: imageModelsView(validated(readRaw(modelsPath), "IC-Source's config/models.json")), pending: null };
}
export function saveSourceImageModels(sourceDir: string, input: Record<string, unknown>): SourceImageModels {
    const modelsPath = sourceModelsPathOf(sourceDir);
    if (!existsSync(modelsPath)) throw new ModelDetailsError(500, `${modelsPath} was not found.`);
    const raw = readRaw(modelsPath);
    const change = imageModelsChangeOf(validated(raw, "IC-Source's config/models.json"), input);
    replaceFileDurableSync(modelsPath, `${JSON.stringify(rawWithImageModelsChange(raw, change), null, 2)}\n`, "utf8");
    return readSourceImageModels(sourceDir);
}
/**
 * A models.json as written (no defaults added) with an image models change: the cloud entries as they are, then the local ones.
 * v0.8.19.14: the cloud entries with the sizes the change gives, the local ones with their reference strength (imageEntriesWithChange).
 * v0.8.18.12: a removed server leaves the AI models' image fallbacks.
 * v0.8.19.84: also what a Character's models.json becomes once a waiting image models request is applied (withWaitingImageModels).
 */
function rawWithImageModelsChange(raw: RawModels, change: ImageModelsChange): RawModels {
    const rawEntries = Array.isArray((raw as unknown as { imageModels?: unknown }).imageModels) ? ((raw as unknown as { imageModels: Array<Record<string, unknown>> }).imageModels) : [];
    const entries = imageEntriesWithChange(rawEntries, change) as Array<Record<string, unknown>>;
    const kept = entries.filter((entry) => entry.provider !== "local");
    const local = entries.filter((entry) => entry.provider === "local");
    const next = { ...(raw as unknown as Record<string, unknown>) };
    if (kept.length + local.length) next.imageModels = [...kept, ...local]; else delete next.imageModels;
    if (Array.isArray(next.models)) next.models = withoutGoneImageFallbacks(next.models as Array<{ imageFallback?: unknown }>, new Set([...kept, ...local].map((entry) => String(entry.id))));
    return next as unknown as RawModels;
}
/** "Set for all Characters": IC-Source's local image servers, read and checked once for all the Characters. */
export function sourceImageModelsChange(sourceModelsPath: string): ImageModelsChange {
    // v0.8.19.14: with the cloud image models' sizes (a Character without one of them passes it over)
    const view = imageModelsView(validated(readRaw(sourceModelsPath), "IC-Source's config/models.json"));
    return { local: view.local, ...(view.others.length ? { cloud: cloudItemsOf(view) /* v0.8.22.64: with their comments */ } : {}) };
}
/** The change as a request the Character applies on its next start (its config.ts applyPendingImageModels); "unchanged" when its models.json already has it. */
export function writePendingImageModels(characterDir: string, change: ImageModelsChange): "pending" | "unchanged" { // v0.8.19.64: `change` may be widened with the waiting time-outs
    const ownPath = path.join(characterDir, "config", "models.json");
    if (!existsSync(ownPath)) throw new ModelDetailsError(500, "The Character's config/models.json was not found.");
    const own = validated(readRaw(ownPath), "The Character's config/models.json");
    const file = path.join(characterDir, PENDING_IMAGE_MODELS_FILE);
    const changed = withImageModelsChange(own, change);
    if (!existsSync(file) && JSON.stringify(validateModels(changed)) === JSON.stringify(own)) return "unchanged";
    replaceFileDurableSync(file, pendingImageModelsText(change), "utf8");
    return "pending";
}

/**
 * v0.8.19.177 (a local image model added to a server afterwards could be chosen in Akane Chat's own lists, but no Character
 * had it): the local image models of IC-Source (`source`) that a Character does not have, handed to it as a request that adds
 * them: its own local image servers stay as they are (with what already waits for it), and one whose id or whose server and
 * model it already has is passed over. "unchanged" when it lacks none.
 */
export function handNewImageModels(characterDir: string, source: ImageModelsChange): "pending" | "unchanged" {
    const ownPath = path.join(characterDir, "config", "models.json");
    if (!existsSync(ownPath)) throw new ModelDetailsError(500, "The Character's config/models.json was not found.");
    const own = imageModelsView(validated(readRaw(ownPath), "The Character's config/models.json")).local;
    const waiting: ImageModelsChange = waitingRequest(characterDir, PENDING_IMAGE_MODELS_FILE, parsePendingImageModels) ?? { local: own };
    const key = (item: { baseUrl: string; model: string }): string => `${item.baseUrl.trim().replace(/\/+$/u, "")} ${item.model}`;
    const ids = new Set(waiting.local.map((item) => item.id)), known = new Set(waiting.local.map(key));
    const fresh = source.local.filter((item) => !ids.has(item.id) && !known.has(key(item)));
    if (!fresh.length) return "unchanged";
    return writePendingImageModels(characterDir, { ...waiting, local: [...waiting.local, ...fresh] });
}

/**
 * v0.8.19.205 (the image models behind the load balancer): a Character's local image servers at `from` asked at `to` instead (the
 * same PC's image models: its balancer's image entrance and the image server's own port), with what already waits for it, as a
 * request applied on its next start. "unchanged" when it has none at `from`.
 */
export function moveImageServerUrl(characterDir: string, from: string, to: string): "pending" | "unchanged" {
    const ownPath = path.join(characterDir, "config", "models.json");
    if (!existsSync(ownPath)) throw new ModelDetailsError(500, "The Character's config/models.json was not found.");
    const own = imageModelsView(validated(readRaw(ownPath), "The Character's config/models.json")).local;
    const waiting: ImageModelsChange = waitingRequest(characterDir, PENDING_IMAGE_MODELS_FILE, parsePendingImageModels) ?? { local: own };
    const moved = imageServersMoved(waiting.local, from, to);
    return moved === waiting.local ? "unchanged" : writePendingImageModels(characterDir, { ...waiting, local: moved });
}

/**
 * T311 (A831-02): a stopped Character's Embedding as at its next start: its models.json as read (`own`), the request waiting for its
 * next start (`waiting`; null: none, or one that does not apply to it, which the Character drops at its start), and the two applied
 * (`models`): what a change made before it starts again (a removal, a server's URL) is kept by the next one. One that cannot be read
 * is an error (waitingRequest, R10).
 */
export type WaitingEmbedding = { own: ModelsFile; waiting: PendingEmbedding | null; models: ModelsFile };
export function waitingEmbeddingOf(characterDir: string, own: ModelsFile): WaitingEmbedding {
    const waiting = waitingRequest(characterDir, PENDING_EMBEDDING_FILE, parsePendingEmbedding);
    if (!waiting) return { own, waiting: null, models: own };
    try { return { own, waiting, models: validateModels(withPendingEmbedding(own, waiting)) }; }
    catch (error) {
        console.error(`[ERROR] [Embedding] ${path.join(characterDir, PENDING_EMBEDDING_FILE)} does not apply to the Character's models.json (${error instanceof Error ? error.message : String(error)}): the Character drops it at its start; a new change is not added to it.`);
        return { own, waiting: null, models: own };
    }
}
/**
 * A change saved for a stopped Character's next start, added to the request waiting there. `known` (T311, R16): its models.json and
 * the request as read already in the same operation (waitingEmbeddingOf; a request that does not apply is replaced, not added to).
 */
export function writePendingEmbedding(characterDir: string, change: EmbeddingChange, known: Pick<WaitingEmbedding, "own" | "waiting"> | null = null): "pending" | "unchanged" {
    const own = known ? known.own : ownModelsOf(characterDir);
    const file = path.join(characterDir, PENDING_EMBEDDING_FILE);
    const changed = withEmbeddingChange(own, change); // refused with its reason when its own file cannot take it
    if (!existsSync(file) && JSON.stringify(validateModels(changed)) === JSON.stringify(own)) return "unchanged";
    const previous: PendingEmbedding | null = known ? known.waiting : waitingRequest(characterDir, PENDING_EMBEDDING_FILE, parsePendingEmbedding);
    replaceFileDurableSync(file, pendingEmbeddingText(mergedPendingEmbedding(previous, change)), "utf8");
    return "pending";
}
/** A Character's config/models.json as checked (an error when it is not there). */
function ownModelsOf(characterDir: string): ModelsFile {
    const ownPath = path.join(characterDir, "config", "models.json");
    if (!existsSync(ownPath)) throw new ModelDetailsError(500, "The Character's config/models.json was not found.");
    return validated(readRaw(ownPath), "The Character's config/models.json");
}

/**
 * v0.8.15.176 (the image model, cloud or local, chosen from every place that has the AI model's Details; and a
 * test picture): the image models of the settings' [Detailed settings] — IC-Source's image models that can be used now: a cloud one
 * whose key is in IC-Source's .env (or the environment), its provider not off; a local one with its URL — and the test with
 * IC-Source's keys. The answer's shape is the Character's management API `image-model`, so the shared screen file serves both.
 * v0.8.18.11 (the AI model is the whole set): which one an AI model uses is its entry's field imageModel, saved
 * with the entry ([Detailed settings]); IC-Source's settings.json defaultImageModel (v0.8.15.176 to 0.8.18.10) is gone.
 */
export type SourceImageModel = { options: Array<{ id: string; label: string; provider: string; model: string; size: string; timeoutSeconds?: number; referenceStrength?: number | null; drawing?: ImageDrawingSettings; pricing?: ModelPricing; apiKeyEnv?: string }> }; // v0.8.19.133: pricing; v0.8.22.61: a router's key's name (which router's picture it shows)
/** v0.8.19.133 (the image models' prices in the Details): an entry's price, when it has one. */
function pricedOf(entry: { pricing?: ModelPricing }): { pricing?: ModelPricing } { return entry.pricing ? { pricing: entry.pricing } : {}; }

/** IC-Source's .env (no .env: no keys; v0.8.22.61: also the routers' keys, server.ts). */
export function sourceEnvValues(sourceDir: string): Map<string, string> {
    return envValues(storedText(path.join(sourceDir, ".env")) ?? ""); // v0.8.20.12: no .env: no keys; one that cannot be read is an error
}
/** The key an image model would use from IC-Source: its apiKeyEnv (or the provider's default) in IC-Source's .env, else the environment; undefined when none. */
export function sourceImageModelApiKey(sourceDir: string, provider: string, apiKeyEnv: string): string | undefined {
    const values = sourceEnvValues(sourceDir);
    const names = imageKeyNames(provider, apiKeyEnv);
    for (const name of names) { const value = values.get(name) ?? process.env[name]; if (isUsableKey(value)) return value!.trim(); }
    return undefined;
}
/**
 * The names an image model's key is looked up by: a local server's and (v0.8.22.61, several routers) a router's own only (a
 * router's model never takes the first router's key: another address's); another model's own, then its maker's default name.
 */
function imageKeyNames(provider: string, apiKeyEnv: string): string[] {
    if (provider === "local" || provider === "router") return [apiKeyEnv];
    return [...new Set([apiKeyEnv, IMAGE_KEY_ENVS[provider] ?? ""].filter(Boolean))];
}
function sourceImageModelOptions(sourceDir: string, models: ModelsFile): SourceImageModel["options"] {
    const disabled = new Set(models.disabledProviders ?? []);
    return (models.imageModels ?? [])
        .filter((entry) => entry.provider === "local" ? typeof entry.baseUrl === "string" && entry.baseUrl.trim() !== "" : !disabled.has(entry.provider) && sourceImageModelApiKey(sourceDir, entry.provider, entry.apiKeyEnv ?? "") !== undefined)
        .map((entry) => ({ id: entry.id, label: entry.provider === "local" ? localModelLabel(entry.label, entry.baseUrl) : entry.label /* v0.8.19.31 */, provider: entry.provider, model: entry.model, size: entry.size ?? "1024x1024", ...(entry.bestSize ? { bestSize: entry.bestSize } : {}) /* v0.8.19.77 */,
            // v0.8.19.63: its own timeout and (an image server's) reference strength, shown in an image partner's dialog
            ...(entry.timeoutSeconds !== undefined ? { timeoutSeconds: entry.timeoutSeconds } : {}), ...(entry.provider === "local" ? { referenceStrength: entry.referenceStrength ?? null } : {}),
            ...(entry.provider === "local" && entry.drawing ? { drawing: entry.drawing } : {}) /* v0.8.19.70: the 🎨 dialog's placeholders */, ...pricedOf(entry), ...routerKeyOfEntry(entry) /* v0.8.22.61 */ }));
}
export function readSourceImageModel(sourceDir: string): SourceImageModel {
    const modelsPath = sourceModelsPathOf(sourceDir);
    if (!existsSync(modelsPath)) throw new ModelDetailsError(500, `${modelsPath} was not found.`);
    return { options: sourceImageModelOptions(sourceDir, validated(readRaw(modelsPath), "IC-Source's config/models.json")) };
}
/** v0.8.20.13 (R10): the same, or null while IC-Source has no models.json yet (read once; one that cannot be read is an error). */
export function sourceImageModelIfThere(sourceDir: string): SourceImageModel | null {
    const stored = storedModelsIfThere(sourceDir);
    return stored === null ? null : { options: sourceImageModelOptions(sourceDir, stored.checked) }; // v0.8.22.14: checked once, at the entry
}
/**
 * v0.8.19.9 (in Talking with the image model only two of four installed image models could be chosen; the ones added
 * afterwards could not): each local image server of IC-Source's image models is asked what it holds now, and a model it holds that
 * is not listed is added (mergeServedImageModels, as registering the server does). A server that does not answer is left as it
 * is. Resolves to the models added.
 */
export async function refreshServedImageModels(sourceDir: string, { fetchImpl = fetch }: { fetchImpl?: typeof fetch } = {}): Promise<string[]> {
    const key = (item: { baseUrl: string; model: string }) => `${item.baseUrl.trim().replace(/\/+$/u, "")} ${item.model}`;
    const urls = [...new Set(readSourceImageModels(sourceDir).current.local.map((item) => item.baseUrl.trim().replace(/\/+$/u, "")).filter(Boolean))];
    const added: string[] = [];
    for (const baseUrl of urls) {
        const check = await checkImageServer(baseUrl, { fetchImpl, timeoutMs: 5000 });
        if (!check.ok || !check.model) continue;
        const current = readSourceImageModels(sourceDir).current.local;
        const merged = mergeServedImageModels(current, baseUrl, new URL(baseUrl).hostname, check);
        const known = new Set(current.map(key));
        const fresh = merged.filter((item) => !known.has(key(item)));
        if (!fresh.length) continue;
        saveSourceImageModels(sourceDir, { local: merged });
        added.push(...fresh.map((item) => item.model));
    }
    return added;
}
/**
 * v0.8.19.8 Talking with the image model: one picture by the chosen image model (one of readSourceImageModel's options: the image
 * models of IC-Source, the ones the Characters get) with the USER's prompt and IC-Source's keys. Nothing is saved; the picture is recorded with `record` (v0.8.19.11).
 */
export function referenceImagesOf(value: unknown): ReferenceImage[] {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) throw new ModelDetailsError(400, "references must be a list of pictures.");
    if (value.length > MAX_REFERENCE_IMAGES) throw new ModelDetailsError(400, `At most ${MAX_REFERENCE_IMAGES} reference images can be given.`);
    return value.map((item, index) => {
        const what = `Reference image ${index + 1}`;
        if (typeof item !== "string" || !item) throw new ModelDetailsError(400, `${what} is not a picture (base64).`);
        const base64 = item.startsWith("data:") ? item.slice(item.indexOf(",") + 1) : item;
        if (base64.length > Math.ceil(MAX_REFERENCE_BYTES / 3) * 4 + 4) throw new ModelDetailsError(400, `${what} is larger than ${MAX_REFERENCE_BYTES} bytes.`);
        try { return referenceImage(Buffer.from(base64, "base64"), what); }
        catch (error) { throw new ModelDetailsError(400, error instanceof ImageGenerationError ? error.message : String(error)); }
    });
}
/** v0.8.22.76 (R24: drawWithSourceImageModel, 35, by its parts): the image model asked for and the prompt, both given. */
function drawRequestOf(input: Record<string, unknown>): { id: string; prompt: string } {
    const id = typeof input.imageModel === "string" ? input.imageModel.trim() : "";
    if (!id) throw new ModelDetailsError(400, "Choose an image model first.");
    const prompt = typeof input.prompt === "string" ? input.prompt : "";
    if (!prompt.trim()) throw new ModelDetailsError(400, "Write the prompt first.");
    return { id, prompt };
}
/** The image model in IC-Source's models.json, when it can draw now (an API key or a server). */
function drawableImageEntry(sourceDir: string, id: string): ImageModelEntry {
    const models = validated(readRaw(sourceModelsPathOf(sourceDir)), "IC-Source's config/models.json");
    const entry = (models.imageModels ?? []).find((item) => item.id === id);
    if (!entry || !sourceImageModelOptions(sourceDir, models).some((option) => option.id === id)) throw new ModelDetailsError(400, `Image model ${id} cannot be used (it is not in IC-Source's models.json imageModels, or it has no API key or server).`);
    return entry;
}
/** v0.8.19.26: `size` "WxH" (an image partner's own size) instead of the entry's; each side 64 to 2048. v0.8.19.77: within the model's best size when it is known. */
function sizedImageEntry(entry: ImageModelEntry, size: unknown): ImageModelEntry & { sized: boolean } {
    const sized = typeof size === "string" ? /^(\d{2,4})x(\d{2,4})$/u.exec(size.trim()) : null;
    if (size !== undefined && (!sized || !imageSizeFits(Number(sized[1]), Number(sized[2]), entry.bestSize))) throw new ModelDetailsError(400, entry.bestSize ? `This image model is best at up to ${entry.bestSize}: the size must be WIDTHxHEIGHT of at most that many pixels.` : "The size must be WIDTHxHEIGHT, each 64 to 2048.");
    return sized ? { ...entry, size: `${Number(sized[1])}x${Number(sized[2])}`, sized: true } : { ...entry, sized: false };
}
/** v0.8.19.63: an image partner's own timeout (1 s or more; v0.8.19.64) and reference strength (above 0, at most 1; an image server's model). */
function partnerOwnSettings(entry: ImageModelEntry, input: Record<string, unknown>): { timeoutSeconds?: number; referenceStrength?: number } {
    const timeout = input.timeoutSeconds === undefined ? undefined : Number(input.timeoutSeconds);
    if (timeout !== undefined && !(Number.isSafeInteger(timeout) && timeout >= 1)) throw new ModelDetailsError(400, "The timeout must be a whole number of seconds, 1 or more."); // v0.8.19.64: no bounds but 1
    const strength = input.referenceStrength === undefined ? undefined : Number(input.referenceStrength);
    if (strength !== undefined && !(Number.isFinite(strength) && strength > 0 && strength <= 1)) throw new ModelDetailsError(400, "The reference image strength must be above 0 and at most 1.");
    return { ...(timeout !== undefined ? { timeoutSeconds: timeout } : {}), ...(strength !== undefined && entry.provider === "local" ? { referenceStrength: strength } : {}) };
}
/** v0.8.19.70 (set in the 🎨 dialog): this picture's steps, CFG scale, seed, negative prompt (an image server's model), over its [Detailed settings]. */
function pictureDrawingOf(entry: ImageModelEntry, value: unknown): ImageDrawingSettings | undefined {
    let drawing: ImageDrawingSettings | undefined;
    try { drawing = imageDrawingSettingsOf(value, "The drawing"); }
    catch (error) { throw new ModelDetailsError(400, error instanceof Error ? error.message : String(error)); }
    if (drawing && entry.provider !== "local") throw new ModelDetailsError(400, "Steps, CFG scale, seed and the negative prompt are only for an image server's model.");
    return drawing;
}
export async function drawWithSourceImageModel(sourceDir: string, input: Record<string, unknown>, fetchImpl: typeof fetch = fetch, record?: ImageCallRecorder): Promise<ImageDrawing> {
    const { id, prompt } = drawRequestOf(input);
    const references = referenceImagesOf(input.references); // v0.8.19.12
    const entry = drawableImageEntry(sourceDir, id);
    const { sized, ...sizedEntry } = sizedImageEntry(entry, input.size);
    const drawn = { ...sizedEntry, ...partnerOwnSettings(entry, input) };
    const drawing = pictureDrawingOf(entry, input.drawing);
    if (sized && entry.provider === "openai" && !OPENAI_IMAGE_SIZES.includes(sizedEntry.size!)) throw new ModelDetailsError(400, `This image model takes only ${OPENAI_IMAGE_SIZES.join(", ")}.`); // v0.8.22.76: the screens' one list
    return drawImage(drawn, prompt, { fetchImpl, apiKey: (envName) => sourceImageModelApiKey(sourceDir, entry.provider, envName), record }, references, drawing ? { drawing } : {}); // v0.8.19.11: recorded in LLM Activity; v0.8.19.12: the reference images
}
/** [Draw a test picture]: one picture by the given image model with IC-Source's keys (image-generation.ts testImageModel). T189: each picture drawn recorded with `record` (Akane Chat's calls). */
export async function testSourceImageModel(sourceDir: string, input: Record<string, unknown>, fetchImpl: typeof fetch = fetch, record?: ImageCallRecorder): Promise<ImageModelTest> {
    const id = typeof input.imageModel === "string" ? input.imageModel.trim() : "";
    if (!id) throw new ModelDetailsError(400, "Choose an image model first.");
    const models = validated(readRaw(sourceModelsPathOf(sourceDir)), "IC-Source's config/models.json");
    const entry = (models.imageModels ?? []).find((item) => item.id === id);
    if (!entry) throw new ModelDetailsError(400, `Image model ${id} does not exist in IC-Source's models.json imageModels.`);
    return testImageModel(entry, { fetchImpl, apiKey: (envName) => sourceImageModelApiKey(sourceDir, entry.provider, envName), ...(record ? { record } : {}) });
}

/**
 * v0.9.62 T54 (R24, from server.ts requestsForAdminDefaultModelDetails): which model the default AI model's [Detailed settings]
 * may edit — the default AI model itself, or its Aux model (`auxModelOf` is asked only for another model); null: neither.
 */
export function editableDefaultModel(defaultModel: string, requested: string, auxModelOf: () => unknown): string | null {
    if (requested === defaultModel) return defaultModel;
    return requested === auxModelOf() ? requested : null;
}

/** v0.9.62 T54 (R24): the answer to a failed read (GET) or save of `model`'s settings: status, JSON body and, for 5xx only, the log line. */
export function defaultModelDetailsFailure(error: unknown, model: string, method: string | undefined): { status: number; body: { error: string }; log: string | null } {
    const status = error instanceof ModelDetailsError ? error.status : 500;
    const detail = error instanceof Error ? error.message : String(error);
    const log = status >= 500 ? `[ERROR] [DefaultModel] the settings of ${model} could not be ${method === "GET" ? "read" : "saved"}: ${detail}` : null;
    return { status, body: { error: detail }, log };
}
