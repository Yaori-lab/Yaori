import type { IncomingMessage, ServerResponse } from "node:http";
import { cardEditorFields, cardFieldsUpdateOf, type CardFieldsUpdate } from "./card-fields.ts"; // T280
import { deliberationOf } from "./deliberation.ts"; // v0.8.19.115
import {
    authenticateIndependentCharacterRequest,
    independentCharacterErrorBody,
    independentCharacterJson,
    readRequestBody,
    resolveIndependentCharacterHandshakeConfig,
} from "./independent-character-handshake.ts";
import type { CharacterConfig } from "./config.ts";
import type { EmbeddingSummary } from "./embedding-summary.ts";
import { apiKeySlotEnv } from "./api-keys.ts";
import { ModelDetailsError } from "./model-entry.ts";
import { VenueSettingsError } from "./venues/venue-settings.ts";
import { TrialReplyError } from "./trial-reply.ts";
import { stopWaitingIn } from "./free-limit.ts"; // T346

/**
 * Character management for Akane Chat's admin screen (v0.8.9.3.0).
 *
 * Akane Chat asks this Independent Character to change its own Character Card; the Character writes its own
 * files and applies the change in-process. Akane Chat never writes Character files. Only the Character this
 * process runs as (YAORI_CHARACTER_ID) can be managed, and every request needs the same bearer token as the
 * rest of the yaori-independent-character/1 interface.
 *
 *   GET  /api/independent-character/v1/manage/character            settings, card text, features, model options
 *   GET  /api/independent-character/v1/manage/models?preferredProvider=
 *   PUT  /api/independent-character/v1/manage/character            settings (same shape as Heaven's Door)
 *   PUT  /api/independent-character/v1/manage/character/description { description, personality?, firstMes?, scenario?, systemPrompt?,
 *                                                                    postHistoryInstructions?, mesExample?, nickname?, alternateGreetings?,
 *                                                                    groupOnlyGreetings?, expectedCardFile? }
 *   PUT  /api/independent-character/v1/manage/character/image      image/png body
 *   GET  /api/independent-character/v1/manage/character/card.png   the card PNG as stored (export, v0.8.10.15; T280: modification_date the export's time)
 *   GET  /api/independent-character/v1/manage/api-keys             { apiKeyStatus: { <slot>: boolean } } (v0.8.10.0)
 *   PUT  /api/independent-character/v1/manage/api-key              { slot, key } — key "" clears (v0.8.10.0)
 *   POST /api/independent-character/v1/manage/shutdown             graceful stop (v0.8.9.3.1, before archive-delete)
 *   POST /api/independent-character/v1/manage/speech/stop-wait      { chatId }: a reply waiting for a limit of the AI service ends unsaid (T346)
 *   POST /api/independent-character/v1/manage/trial-reply          one reply with another AI model, nothing kept (v0.8.19.107, trial-reply.ts)
 *   GET  /api/independent-character/v1/manage/cognition            read-only Active Context / research status (v0.8.10.9)
 *   GET  /api/independent-character/v1/manage/model-details?model=  the settings of a model entry of its own models.json (v0.8.15.77)
 *   PUT  /api/independent-character/v1/manage/model-details?model=  { fields } — saved into the request taken at the next start
 *   GET  /api/independent-character/v1/manage/embedding?model=  the Embedding models of an AI model: in models.json, saved for the next
 *                                                               start (v0.8.15.125; v0.8.15.139: per AI model, embedding-choice.ts)
 *   PUT  /api/independent-character/v1/manage/embedding        { model, embedding: [IDs] | "default", localModels? } — for the next start
 *   POST /api/independent-character/v1/manage/embedding/check  one Embedding model ({ provider, model, baseUrl?, … }), tried once now
 *   GET  /api/independent-character/v1/manage/image-models     the local image servers of models.json, and the ones saved for the next start (v0.8.15.174)
 *   PUT  /api/independent-character/v1/manage/image-models     { local: [{ id?, label, model, baseUrl, size, timeoutSeconds, apiKeyEnv? }] } — for the next start
 *   POST /api/independent-character/v1/manage/image-models/check  { baseUrl, apiKeyEnv? }: GET /health and /v1/models of that server now (nothing written)
 */
export const MANAGEMENT_PREFIX = "/api/independent-character/v1/manage/";

export type ModelOptions = {
    /** v0.8.10.15: route / auxRoute are the usable fallback orders of the model and of its auxModel. */
    models: Array<{ id: string; label?: string; provider: string; apiKeyEnv?: string; defaultCharacterModel?: boolean; route?: string[]; auxModel?: string; auxRoute?: string[] }>;
    defaultModelId: string | null;
    /** v0.8.10.15: labels of every model a route can name (also ones that cannot be selected). */
    routeModels?: Array<{ id: string; label: string; provider: string; apiKeyEnv?: string }>;
    /** v0.8.19.153: the image models it can call now ([Compare AI models]'s image model pull-downs). */
    imageModels?: Array<{ id: string; label: string; provider: string; pricing?: unknown }>;
    /** v0.8.15.18: the Embedding model (embedding-summary.ts), always shown in the editors. */
    embedding?: EmbeddingSummary[];
};
export type CardText = { cardFile: string; keyword: string; description: string; personality: string; firstMes: string; assets?: unknown[] } & Partial<ReturnType<typeof cardEditorFields>>; // T279: assets, its card's pictures and files; T280: the other fields the editor shows (card-fields.ts; GET only)
/**
 * v0.8.10.13: personality and first_mes are optional and may be empty; description stays required.
 * v0.8.13.4: scenario, system_prompt, post_history_instructions and mes_example likewise (D4C's card replacement).
 */
export type CardTextUpdate = { description: string; personality?: string; firstMes?: string; scenario?: string; systemPrompt?: string; postHistoryInstructions?: string; mesExample?: string } & CardFieldsUpdate; // T280: nickname, greetings

export type CharacterManagementHooks = {
    character(characterId: string): CharacterConfig | undefined;
    card(characterId: string): CardText;
    features(): unknown;
    timeZone(): string;
    apiKeyConvention(): Record<string, string>;
    modelOptions(characterId: string, preferredProvider: string): ModelOptions;
    /** Persist settings through the Character's own config path and apply them in-process. */
    updateSettings(characterId: string, input: CharacterConfig): Promise<CharacterConfig>;
    updateDescription(characterId: string, update: CardTextUpdate): Promise<CardText>;
    replaceImage(characterId: string, png: Buffer): Promise<{ cardFile: string }>;
    /** v0.8.10.15: the card PNG file as stored, for export. Read only. */
    cardPng?(characterId: string): Buffer;
    /** v0.8.10.0: which API key slots this Character has (never the values). */
    apiKeyStatus(): Record<string, boolean>;
    /** v0.8.10.0: the Character writes the key into its own .env and uses it immediately. Empty clears it. */
    setApiKey(slot: string, key: string): Record<string, boolean>;
    /** Stop this process gracefully (used by Akane Chat before archiving a deleted Character). */
    shutdown(): void;
    /**
     * v0.8.10.5: before stopping for maintenance (Heaven's Door), the Character leaves one sentence in its own words
     * in a chat it chooses. Never throws; the result says whether it was posted.
     */
    announceMaintenance?(): Promise<MaintenanceAnnouncement>;
    /** v0.8.10.9: read-only Active Context / research status for Akane Chat's avatar hover. Must not change anything. */
    cognitionStatus?(character: CharacterConfig): unknown;
    /**
     * v0.8.15.77 (asked for in v0.8.15.75): the character editor's [Detailed settings]. The settings of one model entry
     * of its own models.json (with what is waiting for the next start), and saving them into the request it applies on
     * its next start (config.ts ownModelDetails / saveOwnModelDetails). Errors are model-entry.ts ModelDetailsError.
     */
    modelDetails?(modelId: string): unknown;
    /** v0.8.15.156: how large its card may be for an AI model (card-budget.ts); missing card texts are its card's. */
    cardBudget?(characterId: string, body: { model?: unknown; personality?: unknown; description?: unknown; scenario?: unknown }): unknown; // T280: scenario
    /** v0.8.19.107: one reply of the comparison of AI models (trial-reply.ts, chat.ts trialCharacterReply); nothing is kept. */
    trialReply?(characterId: string, body: Record<string, unknown>): Promise<unknown>;
    saveModelDetails?(modelId: string, fields: Record<string, unknown>): unknown;
    /** v0.8.15.125: the Embedding models (config.ts ownEmbedding, embedding-check.ts); v0.8.15.139: of an AI model. */
    embedding?(modelId: string): unknown;
    /** v0.8.15.174: the local image servers (config.ts ownImageModels; image-server-choice.ts checkImageServer). */
    imageModels?(): unknown;
    saveImageModels?(body: Record<string, unknown>): unknown;
    checkImageServer?(body: Record<string, unknown>): Promise<unknown>;
    /**
     * v0.8.15.176: the image models offered in the AI model's Details (config.ts ownImageModel). v0.8.18.11: the
     * choice is the AI model's field imageModel (saved with model-details); the card's PUT is gone.
     */
    imageModel?(): unknown;
    /** POST image-model/test { imageModel? }: one picture by that image model (the AI model's when absent), without the LLM (image-generation.ts testImageModel). */
    testImageModel?(body: Record<string, unknown>): Promise<unknown>;
    saveEmbedding?(body: Record<string, unknown>): unknown;
    checkEmbedding?(characterId: string, body: Record<string, unknown>): Promise<unknown>; // T188: the Character whose call it is
    /** v0.8.22.51: PUT default-model { model }: the default AI model of Akane Chat's settings, written by the Character into its own settings (config.ts saveOwnDefaultModel). */
    saveDefaultModel?(body: Record<string, unknown>): unknown;
    /**
     * v0.8.15.121: the editor's [Social networks and boards] — the places outside Akane Chat (Misskey), their
     * settings (never the token: its last four characters) and whether they are connected. Errors are
     * venue-settings.ts VenueSettingsError.
     */
    venues?(): unknown;
    saveVenue?(kind: string, body: Record<string, unknown>): unknown;
    connectVenue?(kind: string, connect: unknown): unknown;
    /** v0.8.15.121: [Check connection] — the settings as typed, tried against the server; nothing is written. */
    checkVenue?(kind: string, body: Record<string, unknown>): Promise<unknown>;
};

export type MaintenanceAnnouncement = { posted: boolean; chatId?: string; chatTitle?: string; reason?: string };

export class ManagementError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

/** A management request's JSON object, whatever its size (v0.8.23.3, T102: readRequestBody; it was 512 KiB but for a card's texts). */
async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
    const contentType = String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase();
    if (contentType !== "application/json") throw new ManagementError(415, "unsupported_media_type", "Content-Type must be application/json.");
    const text = (await readRequestBody(req)).toString("utf8");
    let value: unknown;
    try { value = JSON.parse(text); }
    catch { throw new ManagementError(400, "invalid_json", "Request body is not valid JSON."); }
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new ManagementError(400, "invalid_json", "Request body must be a JSON object.");
    return value as Record<string, unknown>;
}

function normalizedLineage(value: unknown): string {
    return value === undefined || value === null ? "null" : JSON.stringify(value);
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * v0.8.19.86 (the next ten most complex functions to 20 or less, by meaning; route was 130): one management
 * request: what each answering function needs. `current` is the Character's settings (it is loaded: route checks).
 */
type ManagementRequest = {
    req: IncomingMessage; res: ServerResponse; characterId: string; hooks: CharacterManagementHooks;
    current: CharacterConfig; url: URL; subpath: string; method: string;
};
const notFound = (): ManagementError => new ManagementError(404, "not_found", "Unknown management endpoint.");

/** v0.8.19.86: an error of the settings files (models.json) as the management API's error, with its status and the code given. */
async function withModelDetailsErrors(code: string, answer: () => Promise<void> | void): Promise<void> {
    try { await answer(); }
    catch (error) {
        if (error instanceof ModelDetailsError) throw new ManagementError(error.status, code, error.message);
        throw error;
    }
}

/** answers GET character: the settings, the card's text, the features, the time zone, the key convention and the AI models. */
function getCharacter({ res, characterId, hooks, current }: ManagementRequest): void {
    independentCharacterJson(res, 200, {
        character: current,
        card: hooks.card(characterId),
        features: hooks.features(),
        timeZone: hooks.timeZone(),
        apiKeyConvention: hooks.apiKeyConvention(),
        models: hooks.modelOptions(characterId, ""),
    });
}

/** answers GET models (?preferredProvider=). */
function getModels({ res, characterId, hooks, url }: ManagementRequest): void {
    independentCharacterJson(res, 200, hooks.modelOptions(characterId, url.searchParams.get("preferredProvider")?.trim() ?? ""));
}

/** answers PUT character: the Character's own settings (not its id, PNG card file name or lineage). */
async function putCharacter({ req, res, characterId, hooks, current }: ManagementRequest): Promise<void> {
    const body = await readJson(req);
    if (body.id !== undefined && body.id !== characterId) throw new ManagementError(400, "character_id_mismatch", "A Character can only change its own settings.");
    if (body.cardFile !== undefined && body.cardFile !== current.cardFile) {
        throw new ManagementError(400, "card_file_fixed", "The PNG card file name cannot be changed.");
    }
    if (body.lineage !== undefined && normalizedLineage(body.lineage) !== normalizedLineage(current.lineage)) {
        throw new ManagementError(400, "lineage_not_editable", "Fork / lineage editing is not implemented.");
    }
    const { lineage: _lineage, ...rest } = body;
    const input = { ...rest, id: characterId, cardFile: current.cardFile } as unknown as CharacterConfig;
    const updated = await hooks.updateSettings(characterId, input);
    independentCharacterJson(res, 200, { ok: true, character: updated });
}

/** v0.8.19.86: the card's texts of a PUT character/description: the description and the other texts given (each a string, of any length: v0.8.22.109). */
function cardTextUpdateOf(body: Record<string, unknown>): CardTextUpdate {
    if (typeof body.description !== "string") throw new ManagementError(400, "description_required", "description is required.");
    const update: CardTextUpdate = { description: body.description };
    for (const key of ["personality", "firstMes", "scenario", "systemPrompt", "postHistoryInstructions", "mesExample"] as const) {
        if (body[key] === undefined) continue;
        const value = body[key];
        if (typeof value !== "string") throw new ManagementError(400, `invalid_${key}`, `${key} must be a string.`);
        update[key] = value;
    }
    // T280: the nickname and the greetings (card-fields.ts)
    try { return { ...update, ...cardFieldsUpdateOf(body) }; }
    catch (error) { throw new ManagementError(400, "invalid_card_fields", error instanceof Error ? error.message : String(error)); }
}

/** answers PUT character/description: the card's texts (refused when the PNG card changed meanwhile). */
async function putCardText({ req, res, characterId, hooks, current }: ManagementRequest): Promise<void> {
    const body = await readJson(req);
    const update = cardTextUpdateOf(body);
    if (typeof body.expectedCardFile === "string" && body.expectedCardFile !== current.cardFile) {
        throw new ManagementError(409, "card_file_changed", `The PNG card changed from ${body.expectedCardFile} to ${current.cardFile}. Reload the card.`);
    }
    const card = await hooks.updateDescription(characterId, update);
    independentCharacterJson(res, 200, { ok: true, card });
}

/** answers PUT character/image: a new picture for the PNG card (image/png). */
async function putCardImage({ req, res, characterId, hooks }: ManagementRequest): Promise<void> {
    const contentType = String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase();
    if (contentType !== "image/png") throw new ManagementError(415, "unsupported_media_type", "Replacement image must be image/png.");
    const png = await readRequestBody(req); // v0.8.22.110.1 (T87): it was 20 MiB; the Character's picture is fitted afterwards (character-picture.ts)
    if (png.length < PNG_SIGNATURE.length || !png.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
        throw new ManagementError(400, "invalid_png", "Replacement image is not a PNG file.");
    }
    const result = await hooks.replaceImage(characterId, png);
    independentCharacterJson(res, 200, { ok: true, cardFile: result.cardFile });
}

/** answers GET character/card.png: the PNG card itself (other methods: 405). */
function getCardPng({ res, characterId, hooks, method }: ManagementRequest): void {
    if (method !== "GET") throw new ManagementError(405, "method_not_allowed", "The card can only be read here.");
    if (!hooks.cardPng) throw notFound();
    const png = hooks.cardPng(characterId);
    res.writeHead(200, { "content-type": "image/png", "content-length": png.length, "cache-control": "no-store", "x-content-type-options": "nosniff" });
    res.end(png);
}

/** answers GET api-keys: which API keys are set. */
function getApiKeys({ res, hooks }: ManagementRequest): void {
    independentCharacterJson(res, 200, { apiKeyStatus: hooks.apiKeyStatus() });
}

/** answers PUT api-key: one key of a slot of api-keys.ts (empty clears it). */
async function putApiKey({ req, res, hooks }: ManagementRequest): Promise<void> {
    const body = await readJson(req);
    const slot = typeof body.slot === "string" ? body.slot.trim() : "";
    if (!apiKeySlotEnv(slot)) throw new ManagementError(400, "unsupported_api_key_slot", "Unsupported API key slot."); // v0.8.15.8: the one list of slots (api-keys.ts); v0.8.22.61: and the routers' (router_2 …)
    if (typeof body.key !== "string") throw new ManagementError(400, "api_key_required", "key must be a string (empty clears the key).");
    if (/[\r\n]/u.test(body.key) || body.key.length > 4096) throw new ManagementError(400, "invalid_api_key", "API key must be a single line of at most 4096 characters.");
    independentCharacterJson(res, 200, { ok: true, apiKeyStatus: hooks.setApiKey(slot, body.key) });
}

/** answers GET cognition: the cognition status (read-only: other methods 405). */
function getCognition({ res, hooks, current, method }: ManagementRequest): void {
    if (method !== "GET") throw new ManagementError(405, "method_not_allowed", "The cognition status is read-only.");
    if (!hooks.cognitionStatus) throw notFound();
    independentCharacterJson(res, 200, hooks.cognitionStatus(current));
}

/**
 * answers POST card-budget. v0.8.15.156 (a card that does not fit the selected AI model is warned of when it is
 * edited): the card's size against the AI model's limit and recommendation (nothing is written).
 */
async function postCardBudget({ req, res, hooks, current }: ManagementRequest): Promise<void> {
    if (!hooks.cardBudget) throw notFound();
    independentCharacterJson(res, 200, hooks.cardBudget(current.id, await readJson(req)));
}

/** answers v0.8.19.115 GET deliberation?chatId=&generationId=: the inner talk of one of its replies ({ deliberation: null }: none). */
async function getDeliberation({ res, url }: ManagementRequest): Promise<void> {
    const chatId = url.searchParams.get("chatId") ?? "", generationId = url.searchParams.get("generationId") ?? "";
    if (!/^[A-Za-z0-9_-]{1,128}$/u.test(chatId) || !/^[A-Za-z0-9_-]{1,128}$/u.test(generationId)) throw new ManagementError(400, "invalid_request", "chatId and generationId are required.");
    independentCharacterJson(res, 200, { deliberation: await deliberationOf(chatId, generationId) });
}
/** answers v0.8.19.107 POST trial-reply: one reply with another AI model ({ text, model }); a request not as asked is 400. */
async function postTrialReply({ req, res, hooks, current }: ManagementRequest): Promise<void> {
    if (!hooks.trialReply) throw notFound();
    const body = await readJson(req);
    try { independentCharacterJson(res, 200, await hooks.trialReply(current.id, body)); }
    catch (error) { throw error instanceof TrialReplyError ? new ManagementError(400, error.code, error.message) : error; }
}

/** answers T346 POST speech/stop-wait { chatId }: its replies that wait there for a limit of the AI service end unsaid ({ stopped }: whether there was one). */
async function postStopWait({ req, res }: ManagementRequest): Promise<void> {
    const { chatId } = await readJson(req);
    independentCharacterJson(res, 200, { stopped: stopWaitingIn(String(chatId ?? "")) });
}

/** answers GET and PUT model-details (?model=): the settings of one AI model of the Character's own models.json. */
async function requestsForModelDetails({ req, res, hooks, url, method }: ManagementRequest): Promise<void> {
    if (!hooks.modelDetails || !hooks.saveModelDetails) throw notFound();
    const modelId = url.searchParams.get("model")?.trim() ?? "";
    if (!modelId) throw new ManagementError(400, "model_required", "model is required.");
    const body = method === "PUT" ? await readJson(req) : null;
    // the hooks are called on `hooks` (as before: a hook may be a method); `!`: checked above
    await withModelDetailsErrors("model_details", () => {
        independentCharacterJson(res, 200, body ? hooks.saveModelDetails!(modelId, body.fields as Record<string, unknown>) : hooks.modelDetails!(modelId));
    });
}

/** answers PUT default-model { model } (v0.8.22.51; { model }: what the Character wrote into its own settings). */
async function putDefaultModel({ req, res, hooks }: ManagementRequest): Promise<void> {
    if (!hooks.saveDefaultModel) throw notFound();
    const body = await readJson(req);
    await withModelDetailsErrors("default_model", () => { independentCharacterJson(res, 200, hooks.saveDefaultModel!(body)); });
}
/** answers v0.8.15.125: GET and PUT embedding, POST embedding/check (the result as { check }). */
async function requestsForEmbedding({ req, res, hooks, current, url, subpath, method }: ManagementRequest): Promise<void> {
    if (!hooks.embedding || !hooks.saveEmbedding || !hooks.checkEmbedding) throw notFound();
    const request = `${method} ${subpath}`;
    await withModelDetailsErrors("embedding", async () => {
        if (request === "GET embedding") {
            const modelId = url.searchParams.get("model")?.trim() ?? "";
            if (!modelId) throw new ManagementError(400, "model_required", "model is required.");
            independentCharacterJson(res, 200, hooks.embedding!(modelId));
        } else if (request === "PUT embedding") independentCharacterJson(res, 200, hooks.saveEmbedding!(await readJson(req)));
        else if (request === "POST embedding/check") independentCharacterJson(res, 200, { check: await hooks.checkEmbedding!(current.id, await readJson(req)) });
        else throw new ManagementError(405, "method_not_allowed", "Method not allowed for the embedding endpoint.");
    });
}

/** answers v0.8.15.174: GET and PUT image-models (the local image servers), POST image-models/check (the result as { check }). */
async function requestsForImageModels({ req, res, hooks, subpath, method }: ManagementRequest): Promise<void> {
    if (!hooks.imageModels || !hooks.saveImageModels || !hooks.checkImageServer) throw notFound();
    const request = `${method} ${subpath}`;
    await withModelDetailsErrors("image_models", async () => {
        if (request === "GET image-models") independentCharacterJson(res, 200, hooks.imageModels!());
        else if (request === "PUT image-models") independentCharacterJson(res, 200, hooks.saveImageModels!(await readJson(req)));
        else if (request === "POST image-models/check") independentCharacterJson(res, 200, { check: await hooks.checkImageServer!(await readJson(req)) });
        else throw new ManagementError(405, "method_not_allowed", "Method not allowed for the image-models endpoint.");
    });
}

/** answers v0.8.15.176: GET image-model ({ options }; v0.8.18.11: no PUT, the choice is the AI model's field imageModel), POST image-model/test. */
async function requestsForImageModel({ req, res, hooks, subpath, method }: ManagementRequest): Promise<void> {
    if (!hooks.imageModel || !hooks.testImageModel) throw notFound();
    const request = `${method} ${subpath}`;
    await withModelDetailsErrors("image_model", async () => {
        if (request === "GET image-model") independentCharacterJson(res, 200, hooks.imageModel!());
        else if (request === "POST image-model/test") independentCharacterJson(res, 200, { test: await hooks.testImageModel!(await readJson(req)) });
        else throw new ManagementError(405, "method_not_allowed", "Method not allowed for the image-model endpoint.");
    });
}

/** 0.9.10.3 (T54, R24: requestsForVenues was 15): the answer to one venue request (405 for a method it does not take). */
async function venueAnswer(request: string, kind: string, req: ManagementRequest["req"], hooks: ManagementRequest["hooks"]): Promise<Record<string, unknown>> {
    if (request === "GET venues") return { venues: hooks.venues!() };
    if (request === "PUT venue") return { venues: hooks.saveVenue!(kind, await readJson(req)) };
    if (request === "POST venue/connect") return { venues: hooks.connectVenue!(kind, (await readJson(req)).connect) };
    if (request === "POST venue/check") return { check: await hooks.checkVenue!(kind, await readJson(req)) };
    throw new ManagementError(405, "method_not_allowed", "Method not allowed for this venue endpoint.");
}

/**
 * answers v0.8.15.121: GET venues, PUT venues/<kind> ({ url, token } or { clear: true }), POST venues/<kind>/connect
 * ({ connect }), POST venues/<kind>/check ({ url, token }; the result as { check }).
 */
async function requestsForVenues({ req, res, hooks, subpath, method }: ManagementRequest): Promise<void> {
    if (!hooks.venues || !hooks.saveVenue || !hooks.connectVenue || !hooks.checkVenue) throw notFound();
    const [, kind = "", action = ""] = VENUE_PATH.exec(subpath)!;
    const request = `${method} ${kind ? "venue" : "venues"}${action ? `/${action}` : ""}`;
    try { independentCharacterJson(res, 200, await venueAnswer(request, kind, req, hooks)); }
    catch (error) {
        if (error instanceof VenueSettingsError) throw new ManagementError(error.status, error.code, error.message);
        throw error;
    }
}

/**
 * v0.8.10.5: the announcement a POST shutdown asks for: { "announce": "maintenance" } leaves a sentence first (Heaven's
 * Door's maintenance); an empty body (Akane Chat's ban, Heaven's Door's Turn into a book) stops without a word.
 */
async function announcementAsked(req: IncomingMessage): Promise<"maintenance" | undefined> {
    const raw = (await readRequestBody(req)).toString("utf8").trim();
    let announce: unknown;
    if (raw) {
        try { announce = (JSON.parse(raw) as { announce?: unknown })?.announce; }
        catch { throw new ManagementError(400, "invalid_json", "Request body is not valid JSON."); }
    }
    if (announce !== undefined && announce !== "maintenance") throw new ManagementError(400, "unsupported_announcement", "announce must be \"maintenance\".");
    return announce;
}

/** answers POST shutdown: stops the Character (after the maintenance sentence, when asked). */
async function postShutdown({ req, res, hooks }: ManagementRequest): Promise<void> {
    const announce = await announcementAsked(req);
    let announcement: MaintenanceAnnouncement | undefined;
    if (announce === "maintenance") {
        announcement = hooks.announceMaintenance ? await hooks.announceMaintenance() : { posted: false, reason: "This Character cannot announce maintenance." };
    }
    independentCharacterJson(res, 202, { ok: true, status: "shutting-down", ...(announcement ? { announcement } : {}) });
    setImmediate(() => hooks.shutdown());
}

const VENUE_PATH = /^venues(?:\/([a-z]+)(?:\/(connect|check))?)?$/u;
/**
 * v0.8.19.86: the management API: the path (after MANAGEMENT_PREFIX) and the methods each function answers (all methods:
 * the function answers the others itself, 405). Tried in order; nothing answering: 404 (as route's ifs did, in their order).
 */
const MANAGEMENT_ROUTES: ReadonlyArray<{ path: string | RegExp; methods?: readonly string[]; answer: (request: ManagementRequest) => Promise<void> | void }> = [
    // the Character and its card
    { path: "character", methods: ["GET"], answer: getCharacter },
    { path: "models", methods: ["GET"], answer: getModels },
    { path: "character", methods: ["PUT"], answer: putCharacter },
    { path: "character/description", methods: ["PUT"], answer: putCardText },
    { path: "character/image", methods: ["PUT"], answer: putCardImage },
    { path: "character/card.png", answer: getCardPng },
    // API keys, cognition, the card's budget
    { path: "api-keys", methods: ["GET"], answer: getApiKeys },
    { path: "api-key", methods: ["PUT"], answer: putApiKey },
    { path: "cognition", answer: getCognition },
    { path: "card-budget", methods: ["POST"], answer: postCardBudget },
    { path: "trial-reply", methods: ["POST"], answer: postTrialReply }, // v0.8.19.107
    { path: "deliberation", methods: ["GET"], answer: getDeliberation }, // v0.8.19.115
    { path: "speech/stop-wait", methods: ["POST"], answer: postStopWait }, // T346
    // its models.json: an AI model's settings, the Embedding model, the image servers and models
    { path: "model-details", methods: ["GET", "PUT"], answer: requestsForModelDetails },
    { path: /^embedding(?:\/check)?$/u, answer: requestsForEmbedding },
    { path: "default-model", methods: ["PUT"], answer: putDefaultModel }, // v0.8.22.51
    { path: /^image-models(?:\/check)?$/u, answer: requestsForImageModels },
    { path: /^image-model(?:\/test)?$/u, answer: requestsForImageModel },
    // where it posts, and its end
    { path: VENUE_PATH, answer: requestsForVenues },
    { path: "shutdown", methods: ["POST"], answer: postShutdown },
];

async function route(req: IncomingMessage, res: ServerResponse, characterId: string, hooks: CharacterManagementHooks): Promise<void> {
    const url = new URL(req.url ?? "/", "http://localhost");
    const subpath = url.pathname.slice(MANAGEMENT_PREFIX.length);
    const current = hooks.character(characterId);
    if (!current) throw new ManagementError(404, "independent_character_not_found", `Character ${characterId} is not loaded.`);
    const method = req.method ?? "";
    const found = MANAGEMENT_ROUTES.find((item) => (typeof item.path === "string" ? item.path === subpath : item.path.test(subpath))
        && (!item.methods || item.methods.includes(method)));
    if (!found) throw notFound();
    await found.answer({ req, res, characterId, hooks, current, url, subpath, method });
}

export async function handleIndependentCharacterManagementRequest(
    req: IncomingMessage,
    res: ServerResponse,
    hooks: CharacterManagementHooks,
    resolution: ReturnType<typeof resolveIndependentCharacterHandshakeConfig> | null = null,
): Promise<boolean> {
    if (!(req.url ?? "").startsWith(MANAGEMENT_PREFIX)) return false;
    const config = authenticateIndependentCharacterRequest(req, res, resolution ?? resolveIndependentCharacterHandshakeConfig());
    if (!config) return true;
    try {
        await route(req, res, config.characterId, hooks);
    } catch (error) {
        if (res.headersSent) { res.destroy(); return true; }
        const status = error instanceof ManagementError ? error.status : 400;
        const code = error instanceof ManagementError ? error.code : "management_failed";
        independentCharacterJson(res, status, independentCharacterErrorBody<string>(code, error instanceof Error ? error.message : String(error), false));
    }
    return true;
}
