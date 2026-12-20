/**
 * v0.8.15.174 (a local image server set up and checked in Yaori's AI model details, as the other local LLMs
 * are): the local image servers (models.json imageModels with provider "local"; LocalServers' image server, 14.8) as the
 * AI model's [Detailed settings] shows and saves them — in the Character's own models.json (the character editors) and in IC-Source's
 * (Akane Chat's settings; the template new Characters get). No I/O. The Independent Character, Akane Chat and Heaven's
 * Door ship the same file (a test checks it), so every screen writes the same thing.
 *
 * A change replaces the whole set of local entries (`local`: id, label, model, baseUrl, size, timeoutSeconds, apiKeyEnv);
 * the cloud entries stay as they are. Saved for a Character, it is a request applied on its next start
 * (PENDING_IMAGE_MODELS_FILE, schema 1; config.ts applyPendingImageModels): the Character is the one writer of its
 * models.json. The check (checkImageServer) asks the server's GET /health and GET /v1/models; nothing is written.
 * v0.8.19.14 (an image model's size and reference strength are set in its [Detailed settings]): a local server has its
 * `referenceStrength` too, and a change may carry `cloud`, the sizes of cloud entries ([{ id, size }]; an id the models.json does
 * not have is refused from the screen and passed over in a Character's request, whose models.json may be older).
 * imageEntriesWithChange is the one place a change meets the entries (models.json, IC-Source's raw file, Heaven's Door's books).
 * v0.8.22.64 (a Character chooses among its image models by what the USER wrote of each): every image model, local or cloud, may
 * have a `comment`; a change carries each one's (a cloud item without one clears it, as a local server without one has none).
 */
import { ModelDetailsError } from "./model-entry.ts";
import { DEFAULT_IMAGE_SIZE /* v0.8.22.64: the one default size */, DEFAULT_LOCAL_IMAGE_TIMEOUT_SECONDS /* T143 */, imageDrawingSettingsOf, imageModelCommentOf /* v0.8.22.64 */, promptStyleField /* v0.8.19.116 */, validateModels, type ImageDrawingSettings, type ImageModelEntry, type ModelsFile } from "./models-file.ts"; // v0.8.19.70: drawing

export const PENDING_IMAGE_MODELS_FILE = "character-pending-image-models.json";
export const PENDING_IMAGE_MODELS_SCHEMA = 1;
export const DEFAULT_LOCAL_IMAGE_SERVER_URL = "http://127.0.0.1:8070/v1";

/** v0.8.19.70: `drawing`, how the server is asked to draw (steps, cfgScale, seed, negativePrompt; models-file.ts ImageDrawingSettings). */
/** v0.8.19.77: `bestSize`, the size its model is best at (from the image server; models-file.ts). v0.8.19.116: `promptStyle`, how it reads a prompt (the same). */
export type LocalImageModel = { id: string; label: string; model: string; baseUrl: string; size: string; bestSize?: string; timeoutSeconds: number; apiKeyEnv?: string; referenceStrength?: number; drawing?: ImageDrawingSettings; promptStyle?: string; comment?: string };
/** v0.8.19.14: the size of a cloud image model, as the screen sets it. v0.8.22.64: and its comment (none: it has none). */
export type CloudImageSize = { id: string; size: string; comment?: string };
export type ImageModelsView = {
    /** The local image servers (provider "local"), as the screen edits them. */
    local: LocalImageModel[];
    /** The other entries (the cloud models), shown as they are. */
    others: Array<{ id: string; label: string; provider: string; model: string; size: string; comment?: string }>;
};
export type ImageModelsChange = { local: LocalImageModel[]; cloud?: CloudImageSize[] };

const clone = <T>(value: T): T => structuredClone(value);
/** v0.8.22.64: `{ comment }` of an image model, a local server or a cloud item that has one, else nothing. */
const commentField = (item: { comment?: string }): { comment?: string } => (item.comment ? { comment: item.comment } : {});
/** v0.8.22.64: the comment of an item of the screen or of a request, checked as models.json checks it (models-file.ts imageModelCommentOf). */
function commentOf(item: unknown, where: string): { comment?: string } {
    try { return imageModelCommentOf((item as { comment?: unknown } | null)?.comment, where); }
    catch (error) { throw new ModelDetailsError(400, error instanceof Error ? error.message : String(error)); }
}
const isLocal = (entry: ImageModelEntry): boolean => entry.provider === "local";

function localOf(entry: ImageModelEntry): LocalImageModel {
    return { id: entry.id, label: entry.label, model: entry.model, baseUrl: entry.baseUrl ?? "", size: entry.size ?? DEFAULT_IMAGE_SIZE, ...(entry.bestSize ? { bestSize: entry.bestSize } : {}), timeoutSeconds: entry.timeoutSeconds ?? DEFAULT_LOCAL_IMAGE_TIMEOUT_SECONDS /* v0.8.19.64 (was 600) */, ...(entry.apiKeyEnv ? { apiKeyEnv: entry.apiKeyEnv } : {}), ...(entry.referenceStrength !== undefined ? { referenceStrength: entry.referenceStrength } : {}), ...(entry.drawing ? { drawing: clone(entry.drawing) } : {}), ...promptStyleField(entry.promptStyle), ...commentField(entry) /* v0.8.22.64 */ };
}
/** A local server of a change as a models.json entry. */
export function localImageEntry(item: LocalImageModel): ImageModelEntry {
    return { id: item.id, label: item.label, provider: "local", model: item.model, baseUrl: item.baseUrl, size: item.size, ...(item.bestSize ? { bestSize: item.bestSize } : {}), timeoutSeconds: item.timeoutSeconds, ...(item.apiKeyEnv ? { apiKeyEnv: item.apiKeyEnv } : {}), ...(item.referenceStrength !== undefined ? { referenceStrength: item.referenceStrength } : {}), ...(item.drawing ? { drawing: clone(item.drawing) } : {}), ...promptStyleField(item.promptStyle), ...commentField(item) /* v0.8.22.64 */ };
}
/**
 * v0.8.19.14: the image model entries with a change: the cloud ones first, as they are but the sizes the change gives (an id
 * not there passed over), then the change's local ones (they replace the local ones). For checked and raw entries alike.
 */
export function imageEntriesWithChange<T extends { id?: unknown; provider?: unknown }>(entries: readonly T[], change: ImageModelsChange): Array<T | ImageModelEntry> {
    const cloud = new Map((change.cloud ?? []).map((item) => [item.id, item]));
    const others = entries.filter((entry) => entry.provider !== "local").map((entry) => {
        const item = cloud.get(String(entry.id));
        return item ? withCloudItem(entry, item) : clone(entry);
    });
    return [...others, ...change.local.map(localImageEntry)];
}
/** v0.8.19.14: a cloud entry with the size its item gives; v0.8.22.64: and the item's comment (an item without one clears it). */
function withCloudItem<T>(entry: T, item: CloudImageSize): T {
    const { comment: _cleared, ...rest } = clone(entry) as T & { comment?: unknown };
    return { ...rest, size: item.size, ...commentField(item) } as T;
}

/** What the screen shows: the local servers and the cloud models of a models.json. */
export function imageModelsView(models: ModelsFile): ImageModelsView {
    const entries = models.imageModels ?? [];
    return {
        local: entries.filter(isLocal).map(localOf),
        others: entries.filter((entry) => !isLocal(entry)).map((entry) => ({ id: entry.id, label: entry.label, provider: entry.provider, model: entry.model, size: entry.size ?? DEFAULT_IMAGE_SIZE, ...commentField(entry) /* v0.8.22.64 */ })),
    };
}

/** v0.8.22.64: a view's cloud models as the items of a change: their sizes and comments as they are ("Set for all Characters"). */
export function cloudItemsOf(view: ImageModelsView): CloudImageSize[] {
    return view.others.map((item) => ({ id: item.id, size: item.size, ...commentField(item) }));
}
/** The file with the local entries replaced by the change's (the cloud entries first, as they are), checked whole. */
export function withImageModelsChange(models: ModelsFile, change: ImageModelsChange): ModelsFile {
    const imageModels = imageEntriesWithChange(models.imageModels ?? [], change) as ImageModelEntry[]; // v0.8.19.14: with the cloud sizes
    const models_ = withoutGoneImageFallbacks(clone(models).models, new Set(imageModels.map((entry) => entry.id)));
    return validateModels({ ...clone(models), models: models_, ...(imageModels.length ? { imageModels } : { imageModels: undefined }) } as ModelsFile);
}

/**
 * v0.8.18.12: an image server removed leaves every AI model's imageFallback (one in the list is only one of those tried; the
 * image model itself is not dropped: removing a server an AI model names as its image model stays refused). Raw entries too.
 */
export function withoutGoneImageFallbacks<T extends { imageFallback?: unknown }>(models: T[], kept: ReadonlySet<string>): T[] {
    return models.map((model) => (Array.isArray(model.imageFallback) ? { ...model, imageFallback: model.imageFallback.filter((id) => kept.has(String(id))) } : model));
}

/**
 * The screen's input ({ local: [{ id?, label, model, baseUrl, size?, timeoutSeconds?, apiKeyEnv?, referenceStrength?, comment? }], cloud?: [{ id, size, comment? }] })
 * (v0.8.19.14: referenceStrength, cloud; v0.8.22.64: comment) as a change, checked
 * against the models.json it is for (models-file.ts validateImageModels, through validateModels); a mistake is a
 * ModelDetailsError 400 that names it. An item without an id gets one from its model name (unique among the entries).
 */
export function imageModelsChangeOf(models: ModelsFile, input: Record<string, unknown>): ImageModelsChange {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new ModelDetailsError(400, "The change must be an object.");
    const items = (input as { local?: unknown }).local;
    if (!Array.isArray(items)) throw new ModelDetailsError(400, "local must be an array of image servers.");
    // v0.8.19.176: no limit on the entries (an image server holds any number of models since 0.8.19.166, each an entry of its own)
    const taken = new Set((models.imageModels ?? []).filter((entry) => !isLocal(entry)).map((entry) => entry.id));
    const local: LocalImageModel[] = items.map((raw, index) => screenLocalServer(raw, index, taken));
    // v0.8.19.14: the sizes of cloud image models
    const cloudRaw = (input as { cloud?: unknown }).cloud;
    if (cloudRaw !== undefined && !Array.isArray(cloudRaw)) throw new ModelDetailsError(400, "cloud must be an array of { id, size }.");
    const cloudIds = new Set((models.imageModels ?? []).filter((entry) => !isLocal(entry)).map((entry) => entry.id));
    const cloud: CloudImageSize[] = (cloudRaw ?? []).map((raw, index) => {
        const item = raw as Record<string, unknown> | null;
        const id = item && typeof item.id === "string" ? item.id.trim() : "";
        const size = item && typeof item.size === "string" ? item.size.trim() : "";
        if (!cloudIds.has(id)) throw new ModelDetailsError(400, `Cloud image model ${index + 1}: ${id || "(no id)"} is not a cloud image model of this models.json.`);
        if (!size) throw new ModelDetailsError(400, `Cloud image model ${id}: the size is required (WIDTHxHEIGHT).`);
        return { id, size, ...commentOf(item, `Cloud image model ${id}`) /* v0.8.22.64 */ };
    });
    // v0.8.22.64: each local server's comment (beside the reading of its other fields)
    const commented = local.map((item, index) => ({ ...item, ...commentOf(items[index], `Image server ${index + 1}`) }));
    const change: ImageModelsChange = { local: commented, ...(cloud.length ? { cloud } : {}) };
    try { withImageModelsChange(models, change); }
    catch (error) { throw new ModelDetailsError(400, error instanceof Error ? error.message : String(error)); }
    return change;
}

/** v0.8.23.6 (R24, T54: imageModelsChangeOf's item, 29, by its parts): a text field of a screen's item, trimmed (none: ""). */
function screenText(item: Record<string, unknown>, key: string): string {
    return typeof item[key] === "string" ? (item[key] as string).trim() : "";
}
/** v0.8.23.6 (R24): the item's ID: the one it has, or one from its model name, unique among `taken` (which then holds it). */
function screenServerId(item: Record<string, unknown>, model: string, taken: Set<string>, index: number): string {
    let id = screenText(item, "id");
    if (!id) {
        const base = `local-${model.toLowerCase().replace(/[^a-z0-9._-]+/gu, "-").replace(/^-+|-+$/gu, "") || "image"}`;
        id = base;
        for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    }
    if (taken.has(id)) throw new ModelDetailsError(400, `Image server ${index + 1}: the ID ${id} is used twice.`);
    taken.add(id);
    return id;
}
/** v0.8.23.6 (R24): the item's timeout in seconds (empty: 7200; v0.8.19.64, was 600). */
function screenTimeout(item: Record<string, unknown>, index: number): number {
    const timeoutRaw = item.timeoutSeconds === undefined || item.timeoutSeconds === "" ? DEFAULT_LOCAL_IMAGE_TIMEOUT_SECONDS : Number(item.timeoutSeconds);
    // v0.8.19.65: 1 s or more, no upper bound (0.8.19.64; this message still said 30 and 0 or less passed here)
    if (!Number.isSafeInteger(timeoutRaw) || timeoutRaw < 1) throw new ModelDetailsError(400, `Image server ${index + 1}: the timeout must be a whole number of seconds, 1 or more.`);
    return timeoutRaw;
}
/** v0.8.23.6 (R24; v0.8.19.14): the reference image's strength (empty: undefined, the image server's own). */
function screenStrength(item: Record<string, unknown>, index: number): number | undefined {
    const strengthRaw = item.referenceStrength === undefined || item.referenceStrength === "" || item.referenceStrength === null ? undefined : Number(item.referenceStrength);
    if (strengthRaw !== undefined && !(Number.isFinite(strengthRaw) && strengthRaw > 0 && strengthRaw <= 1)) throw new ModelDetailsError(400, `Image server ${index + 1}: the reference image's strength must be a number above 0, at most 1 (empty: the image server's own, 0.7).`);
    return strengthRaw;
}
/** v0.8.23.6 (R24): one local image server of the screen's input, checked (its comment is read beside it: imageModelsChangeOf). */
function screenLocalServer(raw: unknown, index: number, taken: Set<string>): LocalImageModel {
    const item = raw as Record<string, unknown> | null;
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new ModelDetailsError(400, `Image server ${index + 1} must be an object.`);
    const model = screenText(item, "model");
    if (!model) throw new ModelDetailsError(400, `Image server ${index + 1}: the model name is required (what the server's GET /v1/models lists; the check fills it in).`);
    const baseUrl = screenText(item, "baseUrl").replace(/\/+$/u, "");
    if (!baseUrl) throw new ModelDetailsError(400, `Image server ${index + 1}: the server's URL is required (${DEFAULT_LOCAL_IMAGE_SERVER_URL} on this PC).`);
    const id = screenServerId(item, model, taken, index);
    const label = screenText(item, "label") || `${model} (local)`;
    const size = screenText(item, "size") || "1024x1024";
    const bestSize = screenText(item, "bestSize"); // v0.8.19.77 (validateModels checks it)
    const timeoutSeconds = screenTimeout(item, index);
    const apiKeyEnv = screenText(item, "apiKeyEnv");
    const strength = screenStrength(item, index);
    // v0.8.19.70 (a Character's drawing set in the AI model's [Detailed settings]): steps, CFG scale, seed, negative prompt (empty: the server's own)
    const drawing = writtenDrawing(item.drawing, `Image server ${index + 1}`);
    return { id, label, model, baseUrl, size, ...(bestSize ? { bestSize } : {}), timeoutSeconds, ...(apiKeyEnv ? { apiKeyEnv } : {}), ...(strength !== undefined ? { referenceStrength: strength } : {}), ...(drawing ? { drawing } : {}), ...promptStyleField(item.promptStyle) /* v0.8.19.116 */ };
}

/** A request's local image server as it is written: complete, its reference strength a number. */
function writtenLocalServer(item: unknown, where: string): Record<string, unknown> {
    const entry = item as Record<string, unknown> | null;
    const has = (key: string): boolean => typeof entry?.[key] === "string" && entry[key] !== "";
    if (!entry || !has("id") || !has("model") || !has("baseUrl") || !has("label") || !has("size") || !Number.isInteger(entry.timeoutSeconds)) throw new ModelDetailsError(400, `${where} is incomplete.`);
    if (entry.referenceStrength !== undefined && typeof entry.referenceStrength !== "number") throw new ModelDetailsError(400, `${where}'s referenceStrength is not a number.`);
    return entry;
}
/** v0.8.19.70: its drawing settings; a mistake in them is told as the request's (or the screen's item's). */
function writtenDrawing(raw: unknown, where: string): ImageDrawingSettings | undefined {
    try { return imageDrawingSettingsOf(raw, where); }
    catch (error) { throw new ModelDetailsError(400, error instanceof Error ? error.message : String(error)); }
}
/** One local image server of a request, checked. */
function pendingLocalServer(item: unknown, index: number): LocalImageModel {
    const where = `${PENDING_IMAGE_MODELS_FILE}: image server ${index + 1}`;
    const entry = writtenLocalServer(item, where);
    const s = (key: string): string => (typeof entry[key] === "string" ? (entry[key] as string) : "");
    const drawing = writtenDrawing(entry.drawing, where);
    return { id: s("id"), label: s("label"), model: s("model"), baseUrl: s("baseUrl"), size: s("size"), ...(s("bestSize") ? { bestSize: s("bestSize") } : {}), timeoutSeconds: entry.timeoutSeconds as number, ...(s("apiKeyEnv") ? { apiKeyEnv: s("apiKeyEnv") } : {}), ...(typeof entry.referenceStrength === "number" ? { referenceStrength: entry.referenceStrength } : {}), ...(drawing ? { drawing } : {}), ...promptStyleField(entry.promptStyle) /* v0.8.19.116 */, ...commentOf(entry, where) /* v0.8.22.64 */ };
}

/** The request a Character applies on its next start: the whole set of local image servers. */
export type PendingImageModels = ImageModelsChange;
export function parsePendingImageModels(raw: unknown): PendingImageModels {
    const value = raw as { schemaVersion?: unknown; local?: unknown } | null;
    if (!value || typeof value !== "object" || value.schemaVersion !== PENDING_IMAGE_MODELS_SCHEMA || !Array.isArray(value.local)) {
        throw new ModelDetailsError(400, `${PENDING_IMAGE_MODELS_FILE} is not a request of version ${PENDING_IMAGE_MODELS_SCHEMA} with local image servers.`);
    }
    const cloudRaw = (value as { cloud?: unknown }).cloud; // v0.8.19.14
    if (cloudRaw !== undefined && !Array.isArray(cloudRaw)) throw new ModelDetailsError(400, `${PENDING_IMAGE_MODELS_FILE}: cloud must be an array.`);
    const cloud = (cloudRaw ?? []).map((item, index) => {
        const entry = item as Record<string, unknown> | null;
        if (!entry || typeof entry.id !== "string" || !entry.id || typeof entry.size !== "string" || !entry.size) throw new ModelDetailsError(400, `${PENDING_IMAGE_MODELS_FILE}: cloud image model ${index + 1} is incomplete.`);
        return { id: entry.id, size: entry.size, ...commentOf(entry, `${PENDING_IMAGE_MODELS_FILE}: cloud image model ${index + 1}`) /* v0.8.22.64 */ };
    });
    // v0.8.20.1: a request holds its version, the local image servers and the cloud image models' sizes; anything else is not one of this version.
    const other = Object.keys(value).find((key) => key !== "schemaVersion" && key !== "local" && key !== "cloud");
    if (other !== undefined) throw new ModelDetailsError(400, `${PENDING_IMAGE_MODELS_FILE}: ${other} is not a field of a request of version ${PENDING_IMAGE_MODELS_SCHEMA}.`);
    return { local: value.local.map(pendingLocalServer), ...(cloud.length ? { cloud } : {}) };
}
export function pendingImageModelsText(pending: PendingImageModels): string {
    return `${JSON.stringify({ schemaVersion: PENDING_IMAGE_MODELS_SCHEMA, local: pending.local, ...(pending.cloud?.length ? { cloud: pending.cloud } : {}) }, null, 2)}\n`;
}

/** The answer of a check of one server. v0.8.19.4: `defaultsByModel`, each model's own size and steps (an image server of servers/local holds several). */
export type ImageServerCheck = { ok: boolean; baseUrl: string; models: string[]; model: string | null; device: string | null; defaults: { size: string; steps: number } | null; message: string; defaultsByModel?: Record<string, { size: string; steps: number; bestSize?: string; promptStyle?: string }> }; // v0.8.19.77: bestSize; v0.8.19.116: promptStyle

/**
 * Asks a local image server (LocalServers' image-server.js, or any OpenAI-compatible one) what it runs: GET {baseUrl}/health
 * (ours: model, device, defaults) and GET {baseUrl}/v1/models (the model ids). Nothing is written; the answer says what
 * was found or why not. `baseUrl` ends in /v1 (as models.json has it); a trailing slash is dropped.
 */
export async function checkImageServer(baseUrlInput: string, { fetchImpl = fetch, apiKey = null as string | null, timeoutMs = 10000 } = {}): Promise<ImageServerCheck> {
    const baseUrl = String(baseUrlInput || "").trim().replace(/\/+$/u, "");
    const result: ImageServerCheck = { ok: false, baseUrl, models: [], model: null, device: null, defaults: null, message: "" };
    if (!httpUrl(baseUrl)) { result.message = `The URL must be http(s), e.g. ${DEFAULT_LOCAL_IMAGE_SERVER_URL}.`; return result; }
    const ask = (url: string) => fetchImpl(url, { headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {}, signal: AbortSignal.timeout(timeoutMs) });
    await readHealth(result, ask, baseUrl.replace(/\/v1$/u, ""));
    const failed = await listModels(result, ask);
    if (failed) { result.message = failed; return result; }
    if (!result.models.length) { result.message = `${baseUrl}/models lists no model.`; return result; }
    if (!result.model) result.model = result.models[0]!;
    result.ok = true;
    result.message = foundMessage(result);
    return result;
}
/** v0.8.22.98 (R24, T54: checkImageServer, 43, by its parts): whether the URL is an http(s) one. */
function httpUrl(baseUrl: string): boolean {
    try { return /^https?:$/u.test(new URL(baseUrl).protocol); } catch { return false; }
}
type HealthModel = { name?: unknown; defaults?: { size?: unknown; steps?: unknown } | null; bestSize?: unknown; promptStyle?: unknown };
type HealthBody = { model?: unknown; device?: { backend?: string; index?: number; mode?: string } | null; defaults?: { size?: unknown; steps?: unknown } | null; models?: HealthModel[] } | null;
/** v0.8.22.98 (R24): a size and steps as a server's /health gives them, or null. */
function defaultsOf(defaults: { size?: unknown; steps?: unknown } | null | undefined): { size: string; steps: number } | null {
    return defaults && typeof defaults.size === "string" && Number.isInteger(defaults.steps) ? { size: defaults.size, steps: defaults.steps as number } : null;
}
/** v0.8.22.98 (R24): the answer of GET {root}/health, or null (not our server, or down: /v1/models decides). */
async function healthOf(ask: (url: string) => Promise<Response>, root: string): Promise<HealthBody> {
    try {
        const health = await ask(`${root}/health`);
        return health.ok ? await health.json().catch(() => null) as HealthBody : null;
    } catch { return null; /* not our server, or down: /v1/models decides */ }
}
/** v0.8.22.98 (R24; v0.8.19.4): each model the image server of servers/local holds, with its own defaults (none: undefined). */
function modelDefaultsOf(models: unknown): ImageServerCheck["defaultsByModel"] {
    let byModel: ImageServerCheck["defaultsByModel"];
    for (const item of Array.isArray(models) ? models as HealthModel[] : []) {
        const defaults = item && typeof item.name === "string" ? defaultsOf(item.defaults) : null;
        if (defaults) (byModel ??= {})[item.name as string] = { ...defaults, ...(typeof item.bestSize === "string" ? { bestSize: item.bestSize } : {}), ...promptStyleField(item.promptStyle) }; // v0.8.19.77: bestSize; v0.8.19.116: promptStyle
    }
    return byModel;
}
/** v0.8.22.98 (R24): what our image server says of itself at GET {root}/health: its model, its device, its defaults, and every model it holds. */
async function readHealth(result: ImageServerCheck, ask: (url: string) => Promise<Response>, root: string): Promise<void> {
    const body = await healthOf(ask, root);
    if (!body) return;
    const byModel = modelDefaultsOf(body.models);
    if (byModel) result.defaultsByModel = byModel;
    if (typeof body.model === "string") result.model = body.model;
    if (body.device && typeof body.device.backend === "string") result.device = body.device.backend === "cpu" ? "cpu" : `${body.device.backend}${body.device.index ?? ""}`;
    const defaults = defaultsOf(body.defaults);
    if (defaults) result.defaults = defaults;
}
/** v0.8.22.98 (R24): the model ids at GET {baseUrl}/models into `result`; why not, when the server does not list them. */
async function listModels(result: ImageServerCheck, ask: (url: string) => Promise<Response>): Promise<string | null> {
    const { baseUrl } = result;
    try {
        const response = await ask(`${baseUrl}/models`);
        if (response.status === 401) return "The server wants an API key (401).";
        if (!response.ok) return `${baseUrl}/models answered HTTP ${response.status}.`;
        const body = await response.json().catch(() => null) as { data?: Array<{ id?: unknown }> } | null;
        result.models = Array.isArray(body?.data) ? body!.data.flatMap((item) => (item && typeof item.id === "string" ? [item.id] : [])) : [];
        return null;
    } catch (error) {
        return `${baseUrl} does not answer (${error instanceof Error ? error.message : String(error)}). Is the image server running, opened to the LAN, and its port allowed?`;
    }
}
/** v0.8.22.98 (R24): what was found: the model, its device and defaults, and (v0.8.19.4) the server's other models. */
function foundMessage(result: ImageServerCheck): string {
    const others = result.models.filter((id) => id !== result.model).map((id) => `"${id}"`);
    return `Found: model "${result.model}"${result.device ? ` on ${result.device}` : ""}${result.defaults ? `; default ${result.defaults.size}, ${result.defaults.steps} steps` : ""}${result.models.length > 1 ? ` (and ${others.join(", ")})` : ""}.`;
}

/**
 * v0.8.19.4 (the report on the image server of v0.8.19.1, item 1: an image server holds several models, each to be
 * chosen): the local image servers with the models `check` found at `baseUrl` (a server PC, or this PC as 127.0.0.1): each
 * model an entry of its own; an entry of that URL and model takes the server's size; a model not registered is added (label
 * "<model> (<host>)"). An entry of that URL whose model the server no longer has stays — except that the one entry of
 * 0.8.19.3 and before follows a server of one model (that server was set up again with another model), as it did then.
 */
export function mergeServedImageModels(current: LocalImageModel[], baseUrl: string, host: string, check: ImageServerCheck): Array<Omit<LocalImageModel, "id"> & { id?: string }> {
    const same = (url: string) => url.trim().replace(/\/+$/u, "") === baseUrl.replace(/\/+$/u, "");
    const served = check.model ? [check.model, ...check.models.filter((id) => id !== check.model)] : [...check.models];
    const sizeOf = (id: string): string | undefined => check.defaultsByModel?.[id]?.size ?? (id === check.model ? check.defaults?.size : undefined);
    // v0.8.19.77: with the model's best size, as the server says it
    const bestOf = (id: string): string | undefined => check.defaultsByModel?.[id]?.bestSize;
    // v0.8.19.116: and its prompt style
    const styleOf = (id: string): { promptStyle?: string } => promptStyleField(check.defaultsByModel?.[id]?.promptStyle);
    const withSize = <T extends { model: string; size: string; bestSize?: string }>(item: T, id: string): T => { const size = sizeOf(id), bestSize = bestOf(id); return size ? { ...item, size, ...(bestSize ? { bestSize } : {}), ...styleOf(id) } : item; };
    let local: Array<Omit<LocalImageModel, "id"> & { id?: string }> = current.map((item) => (same(item.baseUrl) && served.includes(item.model) ? withSize(item, item.model) : item));
    const old = current.findIndex((item) => same(item.baseUrl) && !served.includes(item.model));
    for (const id of served) {
        if (local.some((item) => same(item.baseUrl) && item.model === id)) continue;
        if (served.length === 1 && old >= 0) { local = local.map((item, at) => (at === old ? withSize({ ...item, model: id }, id) : item)); continue; }
        local.push({ label: `${id} (${host})`, model: id, baseUrl, size: sizeOf(id) ?? "1024x1024", ...(bestOf(id) ? { bestSize: bestOf(id) } : {}), ...styleOf(id), timeoutSeconds: DEFAULT_LOCAL_IMAGE_TIMEOUT_SECONDS }); // v0.8.19.64 (was 600)
    }
    return local;
}
