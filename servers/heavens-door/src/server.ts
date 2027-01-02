import "./fetch-limits.ts"; // v0.8.19.64: Node's fetch no longer gives up after 300 s by itself (a test picture through Akane Chat waits as long as it)
import { openStartPage } from "./open-start-page.ts"; // v0.8.19.168
import { unlimitedFetch, stopDrawing, type ImageCallRecorder } from "./image-generation.ts"; // T200: stopDrawing; // v0.8.19.180: what is relayed to Akane Chat may take longer than Node's fetch waits
import { imageChatRecorder, llmActivityPost } from "./image-chat-activity.ts"; // T189: the same file as Akane Chat's
import { createReadStream, existsSync, mkdirSync } from "node:fs";
import { storedRegistryOf } from "./registration-shape.ts"; // v0.8.22.18
import { sayStoredDataErrors, StoredDataError } from "./stored-file.ts";
import { VenueSettingsError, connectCharacterVenue, readCharacterVenues, saveCharacterVenue } from "./character-venues.ts"; // v0.8.18.10
import { pipeline } from "node:stream";
import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
    adminModelCatalog,
    assertCharacterEditSession,
    beginCharacterEdit,
    endCharacterEdit,
    characterModelOptions,
    characterCardPng,
    characterCardImageFile,
    getCharacterCard,
    listCharacters,
    readCharacterConfig,
    releaseAllCharacterEdits,
    replaceCharacterCardImage,
    serviceUiSettings,
    updateCharacter,
    updateJurisdiction,
    updateCharacterCardDescription,
    characterPersonas, updateCharacterPersonas, // T132
    CharacterOwnershipConflictError,
    characterBeingEdited,
    processTargetFor, processTargets,
    type CharacterConfig, characterNameFor, characterSexFor } from "./character-store.ts";
import { serviceSettings, setServiceUiLocale, supportedUiLocales } from "./service-settings.ts";
import { uiLanguageAnswer } from "./ui-languages.ts";
import { saveSharedAutoUiLocale, saveSharedUiHints, saveSharedUiLocale, saveSharedUiTheme, sharedUiHints, sharedUiLocale, sharedUiLocaleState, sharedUiTheme } from "./shared-ui-locale.ts";
import { chatTimeZone, heavensDoorTimeZone } from "./time-zone.ts"; // T330: the zone of all chats
import { characterProcessAlive } from "./character-ownership.ts";
import { bookCharacter, characterState, characterWaking, CharacterProcessError, isLoopbackPortOpen, readStopStyles, requestCharacterShutdown, startCharacterProcess, stopStyleFor, wakeCharacter, writeStopStyle, type ProcessDeps } from "./character-process.ts";
import { detailedDiagnostic, setDetailedDiagnosticsEnabled } from "./detailed-diagnostics.ts";
import { attachmentContentDisposition, cardDownloadFileName } from "./card-download.ts";
import { readBody } from "./request-body.ts"; // v0.8.23.3.1 (T102): the one reader of a request's body
import { createCreationRoutes } from "./creation-routes.ts"; // v0.8.19.1: the adding of Characters (Gold Experience until v0.8.19.0)
import { forkCharacter, ForkError, forkInfo, removeUnfinishedForks, type ChatForkInfo, type ForkDeps } from "./fork.ts";
import { addCompleteMemory, CompleteMemoryError, deleteCompleteMemory, editCompleteMemory, listCompleteMemory, rebuildCompleteMemoryIndex } from "./complete-memory.ts";
import { ChatIndexError } from "./chat-index.ts";
import { editIdentity, editKnowledge, listIdentities, listKnowledge, listLongMemories, MemoryRecordsError, addKnowledge, addIdentity } from "./memory-records.ts";
import { conceptDetail, conceptMapView, storedAnswer } from "./concept-map-view.ts"; // v0.8.19.235, v0.8.21.1
import { gestaltView, viewExpectations, viewGrounds } from "./gestalt-view.ts"; // v0.8.21.1, 0.9.55.6 (T27)
import { interestTopicsView } from "./interest-topics-view.ts"; // 0.9.45 (T47)
import { characterLogFolders, characterRagSetting, forkSource, independentCharactersRoot } from "./character-store.ts";
import { createMemorySettle, MemorySettleError } from "./memory-settle.ts"; // T169
import { archiveByName, archiveSummary, errorArchiveDir, newArchive, recentErrors } from "./recent-errors.ts"; // v0.8.22.1, T294
import { addRagDocument, listRag, RagError, readRag, removeRag, setRagMode } from "./rag-store.ts";
import { neighbourPort } from "./neighbour-settings.ts";
import { SERVER_DIRS, characterSourceDir, installRootFrom, serverDir, type ServerName } from "./install-layout.ts"; // v0.8.16.0
import { createLocalSetupRunner, handleLocalSetupRoute } from "./local-setup.ts"; // v0.8.16.3: "Install on this PC" from inside [Detailed settings]
import { removeLeftoverTempFiles, replaceFileDurableSync } from "./durable-file.ts";
import { ModelDetailsError, characterModelsView, readCharacterModelDetails, saveCharacterModelDetails } from "./character-model-details.ts";
import { createCustomModel, deleteCustomModel, type CustomModelCharacter } from "./custom-model-files.ts"; // v0.8.18.11
import { budgetValues, cardBudget } from "./card-budget.ts";
import { readCharacterEmbedding, saveCharacterEmbedding } from "./character-embedding.ts";
import { readCharacterImageModels, saveCharacterImageModels } from "./character-image-models.ts"; // v0.8.15.174
import { readCharacterImageModel, testCharacterImageModel } from "./character-image-model.ts"; // v0.8.15.176
import { checkImageServer } from "./image-server-choice.ts"; // v0.8.15.174
import { browserHostName, isOwnOrigin, lanSources, listenHost, refuseForeignHost, serveLanHostsOfEnv } from "./loopback-host.ts";
import { createScreenPresence } from "./screen-presence.ts"; // v0.8.19.158
import { holdInstanceLockOrEnd } from "./instance-lock.ts";
import { createMigrationGuard, MIGRATION_ALLOWED_PATHS } from "./migration-guard.ts";
import { CharacterApiError, LEVEL_HEADER, levelOf, readCharacter, saveCharacter, SIDE_ROUTES, sideLevelOf, sideRoadOf, type CharacterApiDeps } from "./character-api.ts"; // v0.8.19.2; v0.8.19.3: the requests beside them
import { chatSettingsTarget, chatTimeoutMs, localChangeRefused } from "./chat-settings-proxy.ts"; // v0.8.19.6: the Settings page
// v0.8.15.175 (a report: a download over IPv6 ran at a fraction of IPv4's speed, and Node takes IPv6 first when a
// name has both): every program of Yaori connects over IPv4 first (the cloud APIs, Hugging Face, Misskey ...); IPv6
// is still used when a name has no IPv4 address. Set before the first request; the same line is in each server.ts.
import { setDefaultResultOrder } from "node:dns";
setDefaultResultOrder("ipv4first");

// v0.8.13.32: one running copy (instance-lock.ts); a second start ends here, before anything is opened.
await holdInstanceLockOrEnd("Heaven's Door");

const VERSION = "0.9.104.9";
/** T189 (audit 0.8.23.52 MA-03): a test picture drawn here, recorded in AI Model Activity as `who`'s call (AI Model Activity's port as it is now). */
const pictureCalls = (who: { id: string; name: string }): ImageCallRecorder => imageChatRecorder(llmActivityPost(siblingPort("llm-activity", "llmActivity")), VERSION, Date.now, who);
// v0.8.16.0: the root of the deployment (install-layout.ts: this program runs in servers/heavens-door, two levels below it).
// Declared here because the security headers below ask Akane Chat's port through it when this module loads.
const INSTALL_ROOT = installRootFrom();
// v0.8.16.3: the setups of servers/local run from the AI model's [Detailed settings] (local-setup.ts; the same routes as Akane Chat's).
// v0.8.19.53 (with [UI language] Auto (Japanese) the Local LLM window was in English): the language the page is in,
// resolved as the pages resolve it (sharedUiLocaleState with the request's Accept-Language) for each request of the window;
// ui.locale itself is "auto" then, which no word file has.
let localSetupLanguage = "en";
const localSetup = createLocalSetupRunner({ installRoot: INSTALL_ROOT, language: () => localSetupLanguage });
// v0.8.13.43: wait up to 29 minutes for work in progress (an AI may think for a long time); the launcher waits 30.
const SHUTDOWN_DRAIN_TIMEOUT_MS = 1_740_000;
const thisDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(thisDir, "../public");

// config/settings.json is read and strictly validated once here; any error stops startup.
const PORT = serviceSettings().ports.heavensDoor;
// T192 ([Use from other devices on the LAN]): the LAN addresses Akane Chat serves, when it started this screen (none: this PC only)
serveLanHostsOfEnv();
setDetailedDiagnosticsEnabled(serviceSettings().detailedLogs);
supportedUiLocales(); // v0.8.22.18 (R10): the list of the UI languages is read at the start: one that cannot be read ends the start, and no page meets it later

const LOG_SCOPE = "Heaven's Door";

function requestPath(req: IncomingMessage): string {
    return (req.url ?? "").split("?", 1)[0] ?? "";
}

const CONTENT_TYPES: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
};

const SECURITY_HEADERS: Record<string, string> = {
    "x-content-type-options": "nosniff",
    // v0.8.19.128: no x-frame-options (it cannot name Akane Chat); the CSP's frame-ancestors says who may frame these pages
    "referrer-policy": "no-referrer",
    "cross-origin-resource-policy": "same-origin",
    "content-security-policy": `default-src 'self'; base-uri 'none'; frame-ancestors 'self' ${chatOrigin()} ${chatOrigin().replace("127.0.0.1", "localhost")}${lanSources(chatPort())}; frame-src 'self' http://127.0.0.1:* http://localhost:*${lanSources()}; form-action 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self' ${chatOrigin()}${lanSources(chatPort())}`,
};
/** v0.8.19.157: frame-src: D4C and Akane Chat's [Compare AI models] are drawn over these pages (pages of this computer only).
 *  v0.8.13.51: the page may ask Akane Chat to start Heaven's Door again when this server went down (only that request).
 *  v0.8.19.128: and Akane Chat's chat page may frame Heaven's Door's pages (the burger menu's [Edit] and [+ Add], popup-frame.js);
 *  v0.8.19.127: its own Settings page frames the editor of a Character and /create/. */
function chatOrigin(): string { return `http://127.0.0.1:${chatPort()}`; }
/** T192: also Akane Chat at this PC's LAN addresses while they are served (lanSources). */
function chatPort(): number { return siblingPort("akane-chat", "akaneChat"); }

function json(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, {
        ...SECURITY_HEADERS,
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
    });
    res.end(JSON.stringify(body));
}

function isAllowedBrowserOrigin(req: IncomingMessage): boolean { return isOwnOrigin(req.headers.origin, PORT); } // T192: this PC's LAN addresses too, while served

function mutationAllowed(req: IncomingMessage, res: ServerResponse): boolean {
    if (shutdownInProgress) {
        json(res, 503, { error: "Heaven's Door is shutting down; new mutations are not accepted." });
        return false;
    }
    if (!isAllowedBrowserOrigin(req)) {
        json(res, 403, { error: "Cross-origin request denied" });
        return false;
    }
    return true;
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
    return JSON.parse((await readBody(req)).toString("utf8") || "{}");
}


function validPngImage(buffer: Buffer): boolean {
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    return buffer.length >= signature.length && buffer.subarray(0, signature.length).equals(signature);
}

function decodeRouteId(url: string | undefined, suffix = ""): string | null {
    if (!url) return null;
    const escapedSuffix = suffix.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    const match = new RegExp(`^/api/admin/characters/([^/?]+)${escapedSuffix}$`, "u").exec(url.split("?", 1)[0] ?? "");
    if (!match) return null;
    try { return decodeURIComponent(match[1] ?? ""); }
    catch { throw new Error("Invalid URL encoding."); }
}

// T169: the memory settling of a Character that is a book (memory-settle.ts); it holds the folder like the editor does
const memorySettle = createMemorySettle({ held: characterBeingEdited });
const processDeps: ProcessDeps = {
    isPortOpen: isLoopbackPortOpen,
    requestShutdown: requestCharacterShutdown,
    startProcess: startCharacterProcess,
    editing: (characterId) => characterBeingEdited(characterId) || memorySettle.status(characterId).state === "running",
    processAlive: characterProcessAlive,
    banned: bannedInChat,
};
/**
 * v0.8.18.0 (a BANned Character is not started): whether Akane Chat's registry has the Character in its
 * `banned` (read only, as Gold Experience reads it). v0.8.22.18 (R10): through the registration's one description
 * (registration-shape.ts, the same file as Akane Chat's): a registry that cannot be read is an error naming the file (it BANned
 * nobody, so a BANned Character could be started from here while the registry was broken).
 */
function bannedInChat(instanceId: string): boolean {
    const registry = storedRegistryOf(path.join(serverDir(INSTALL_ROOT, SERVER_DIRS.akaneChat), "config", "independent-characters.json"));
    return (registry.banned ?? []).some((entry) => entry.instanceId === instanceId); // not stored: no `banned` when no Character is BANned
}

const STOP_STYLES_FILE = path.resolve("data", "stop-styles.json");

// v0.8.13.6: the fork asks Akane Chat (next to Heaven's Door in the installation folder) whose the fork will be,
// for the producer's consent, and to register it.
// v0.8.15.19 (as Gold Experience and D4C, B37): the neighbours' ports come from their settings; missing or unreadable
// is an error that names the file (no default ports).
function siblingPort(name: ServerName, key: string): number { return neighbourPort(serverDir(INSTALL_ROOT, name), key); }
// v0.8.15.47: while D4C migrates, nothing is changed from a screen (migration-guard.ts).
const migrationGuard = createMigrationGuard(() => existsSync(path.join(serverDir(INSTALL_ROOT, SERVER_DIRS.d4c), "start.cmd")) ? `http://127.0.0.1:${siblingPort("d4c", "d4c")}/api/status` : null, MIGRATION_ALLOWED_PATHS);
const chatUrl = () => `http://127.0.0.1:${siblingPort("akane-chat", "akaneChat")}`;
// v0.8.19.6: D4C's address for the Settings page's migration, or null when D4C is not there
// v0.8.22.18 (R10): D4C's settings that cannot be read are an error of the request (they were "D4C is not there", and the Settings page hid D4C's entrance)
const d4cUrl = (): string | null => (existsSync(path.join(serverDir(INSTALL_ROOT, SERVER_DIRS.d4c), "start.cmd")) ? `http://127.0.0.1:${siblingPort("d4c", "d4c")}` : null);
/** This screen's own language for one request: the UI languages (with the ones the user added) read once for it, also by a save (T164, R16). */
function ownLocale(): { read(): string; save(locale: string): string; codes(): string[] } {
    let codes: string[] | null = null;
    const list = (): string[] => (codes ??= supportedUiLocales());
    return { read: () => serviceSettings().ui.locale, save: (locale) => setServiceUiLocale(locale, list()), codes: list };
}
async function chatPost<T>(pathname: string, body: unknown, timeoutMs = 10_000): Promise<{ status: number; payload: T & { error?: string; code?: string } }> {
    const response = await fetch(`${chatUrl()}${pathname}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
    return { status: response.status, payload: await response.json().catch(() => ({})) as T & { error?: string; code?: string } };
}
// v0.8.19.1: the adding of Characters. IC-Source and Akane Chat are where the layout has them (install-layout.ts).
const creationRoutes = createCreationRoutes({
    version: VERSION, port: PORT,
    independentCharacters: path.resolve(serviceSettings().paths.independentCharacters),
    independentCharacterSource: characterSourceDir(INSTALL_ROOT),
    chatDir: serverDir(INSTALL_ROOT, SERVER_DIRS.akaneChat),
    reservedPorts: () => [siblingPort("akane-chat", "akaneChat"), siblingPort("llm-activity", "llmActivity"), PORT, siblingPort("d4c", "d4c")],
    chatUrl, uiLocale: () => sharedUiLocale(chatUrl(), ownLocale()), timeZone: () => chatTimeZone(chatUrl()),
    isPortOpen: isLoopbackPortOpen, json, mutationAllowed,
    pictureCalls: () => pictureCalls({ id: "heavens-door", name: "Heaven's Door" }), // T189: no Character is there yet
});
/**
 * v0.8.19.2: one request to a running Character's own management API. Akane Chat forwards it (it keeps the registry and the
 * Character's token): GET / PUT /api/admin/characters/<instanceId>/<subpath>. Akane Chat not answering is 502.
 */
async function chatManage(instanceId: string, method: "GET" | "PUT", subpath: string, body?: unknown): Promise<{ status: number; payload: Record<string, unknown> }> {
    let response: Response;
    try {
        response = await fetch(`${chatUrl()}/api/admin/characters/${encodeURIComponent(instanceId)}/${subpath}`, {
            method, headers: { accept: "application/json", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
            ...(body !== undefined ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(130_000),
        });
    } catch (error) {
        throw new CharacterApiError(502, "chat_unreachable", `Akane Chat did not answer: ${error instanceof Error ? error.message : String(error)}`);
    }
    return { status: response.status, payload: await response.json().catch(() => ({})) as Record<string, unknown> };
}
const characterApiDeps: CharacterApiDeps = {
    target: (characterId) => { const { characterId: id, instanceId } = processTargetFor(characterId); return { characterId: id, instanceId }; },
    state: async (characterId, sessionId) => {
        if (sessionId) assertCharacterEditSession(characterId, sessionId);
        return { running: characterWaking(characterId) || await isLoopbackPortOpen(processTargetFor(characterId).port), editing: characterBeingEdited(characterId), session: sessionId !== "" };
    },
    readSettings: (characterId) => readCharacterConfig(characterId) as unknown as Record<string, unknown>,
    readCard: (characterId) => getCharacterCard(characterId),
    writeSettings: (characterId, input) => updateCharacter(characterId, input as Partial<CharacterConfig>) as unknown as Record<string, unknown>,
    writeCard: (characterId, texts, expectedCardFile) => updateCharacterCardDescription(characterId, texts, expectedCardFile),
    hold: (characterId, work) => {
        const session = beginCharacterEdit(characterId);
        try { return work(); } finally { endCharacterEdit(characterId, session.sessionId); }
    },
    manage: chatManage,
};
/**
 * v0.8.19.3 (one editor): a request beside the settings, passed as it came (its query, body and type) to the running
 * Character's own management API through Akane Chat, and its answer passed back as it is.
 */
/** T311: the list an update's run brings, as the window is shown it: Akane Chat names who uses each item (POST /api/admin/local-installed/shown; nothing measured again). */
async function shownByChat(list: Record<string, unknown>): Promise<Record<string, unknown>> {
    const response = await unlimitedFetch(`${chatUrl()}/api/admin/local-installed/shown`, { method: "POST", headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify({ list }), signal: AbortSignal.timeout(chatTimeoutMs("/api/admin/local-installed/shown")) });
    const answer = await response.json() as Record<string, unknown>;
    if (!response.ok) throw new Error(String(answer.error ?? `Akane Chat answered ${response.status}`));
    return answer;
}
/** v0.8.19.6: a request of the Settings page to Akane Chat (chat-settings-proxy.ts), its answer as it is. */
async function forwardToChat(req: IncomingMessage, res: ServerResponse, target: string): Promise<void> {
    const query = new URL(req.url ?? "/", "http://127.0.0.1").search;
    const body = req.method !== "GET" && req.method !== "HEAD" ? await readBody(req) : undefined;
    const contentType = String(req.headers["content-type"] ?? "").trim();
    let response: Response;
    try {
        response = await unlimitedFetch(`${chatUrl()}${target}${query}`, {
            method: req.method ?? "GET", headers: { accept: "application/json", ...(body ? { "content-type": contentType || "application/json" } : {}) },
            ...(body ? { body } : {}), signal: AbortSignal.timeout(chatTimeoutMs(target)),
        });
    } catch (error) {
        json(res, 502, { error: `Akane Chat did not answer: ${error instanceof Error ? error.message : String(error)}`, code: "chat_unreachable" });
        return;
    }
    await passAnswer(res, response);
}
/** An answer of Akane Chat passed back as it is (its status, type and body), on both relays. */
async function passAnswer(res: ServerResponse, response: Response): Promise<void> {
    const answer = Buffer.from(await response.arrayBuffer());
    res.writeHead(response.status, { ...SECURITY_HEADERS, "content-type": response.headers.get("content-type") ?? "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(answer);
}
/** The body of a request to a running Character, whatever its size (v0.8.23.3, T102); none for GET and HEAD. */
async function characterRequestBody(req: IncomingMessage): Promise<Buffer | undefined> {
    if (req.method === "GET" || req.method === "HEAD") return undefined;
    return readBody(req);
}
async function forwardToCharacter(req: IncomingMessage, res: ServerResponse, instanceId: string, subpath: string): Promise<void> {
    const query = new URL(req.url ?? "/", "http://127.0.0.1").searchParams.toString();
    const body = await characterRequestBody(req);
    const contentType = String(req.headers["content-type"] ?? "").trim();
    let response: Response;
    try {
        response = await unlimitedFetch(`${chatUrl()}/api/admin/characters/${encodeURIComponent(instanceId)}/${subpath}${query ? `?${query}` : ""}`, {
            method: req.method ?? "GET", headers: { accept: "application/json", ...(body ? { "content-type": contentType || "application/json" } : {}) },
            ...(body ? { body } : {}), signal: AbortSignal.timeout(subpath === "image-model/test" ? 1_900_000 : 130_000), // a test picture may take as long as Akane Chat waits for it
        });
    } catch (error) {
        throw new CharacterApiError(502, "chat_unreachable", `Akane Chat did not answer: ${error instanceof Error ? error.message : String(error)}`);
    }
    await passAnswer(res, response);
}
/**
 * v0.8.19.3: a request beside the settings (`name`, a key of SIDE_ROUTES; `write`: it changes something). The road is chosen
 * by character-api.ts (sideRoadOf): the running Character itself, or `files` — this program's own handling, which writes a
 * Character that does not run, under the request's edit session (full) or with its folder held for that one request.
 */
async function sideRequest(req: IncomingMessage, res: ServerResponse, characterId: string, name: string, write: boolean, files: () => Promise<void> | void, kind = ""): Promise<void> {
    const route = SIDE_ROUTES[name]!;
    let target: { characterId: string; instanceId: string };
    try { target = characterApiDeps.target(characterId); }
    catch { await files(); return; } // a Character that cannot be found does not run; the handling here names the error as before
    try {
        const level = sideLevelOf(req.headers[LEVEL_HEADER]);
        const state = await characterApiDeps.state(target.characterId, editSessionId(req));
        const road = sideRoadOf(route, name, level, write, state);
        if (road === "character") { await forwardToCharacter(req, res, target.instanceId, route.character!.replace("<kind>", kind)); return; }
        if (!write || level === "full" || state.session || state.running) { await files(); return; }
        const session = beginCharacterEdit(target.characterId);
        try { await files(); } finally { endCharacterEdit(target.characterId, session.sessionId); }
    } catch (error) {
        if (!(error instanceof CharacterApiError)) throw error;
        if (error.status >= 500) console.error(`[Characters] ${req.method} ${requestPath(req)} failed: ${error.message}`);
        json(res, error.status, error.answer());
    }
}
const forkDeps = (): ForkDeps => ({
    root: independentCharactersRoot(),
    reservedPorts: [siblingPort("akane-chat", "akaneChat"), siblingPort("llm-activity", "llmActivity"), PORT,
        siblingPort("d4c", "d4c")], // v0.8.18.0: Crazy Diamond gone; v0.8.19.1: Gold Experience is this program
    isPortOpen: isLoopbackPortOpen,
    chat: {
        async prepare(characterId) {
            let result;
            try { result = await chatPost<ChatForkInfo>("/api/admin/fork/prepare", { characterId }); } catch { return null; }
            if (result.status === 404) throw new ForkError(409, "notRegistered", `${characterId} is not registered in Akane Chat.`);
            if (result.status !== 200) throw new ForkError(502, "chatRefused", result.payload.error ?? `HTTP ${result.status}`);
            return result.payload;
        },
        async requestConsent(characterId) {
            const result = await chatPost<ChatForkInfo>("/api/admin/fork/consent", { characterId });
            if (result.status !== 200) throw new ForkError(result.status === 404 ? 409 : 502, "chatRefused", result.payload.error ?? `HTTP ${result.status}`);
            return result.payload;
        },
        async register(instanceId, forkOf) {
            const result = await chatPost<{ started?: boolean; startError?: string }>("/api/admin/characters/register-new", { instanceId, forkOf }, 30_000);
            if (result.status === 409 && result.payload.code === "fork_consent_required") throw new ForkError(409, "consentRequired", result.payload.error ?? "The producer has not agreed.");
            if (result.status >= 400 && result.status < 500) throw new ForkError(409, "chatRefused", `Akane Chat could not register the fork: ${result.payload.error ?? `HTTP ${result.status}`}`);
            if (result.status !== 201) throw new Error(result.payload.error ?? `HTTP ${result.status}`);
            return { started: result.payload.started === true, ...(result.payload.startError ? { startError: result.payload.startError } : {}) };
        },
        async registered(instanceId) {
            try {
                const result = await chatPost<{ complete?: unknown }>("/api/admin/characters/restore/status", { instanceId }, 5000);
                return result.status === 200 ? result.payload.complete === true : null;
            } catch { return null; }
        },
    },
});

/**
 * Each Character's process state for the list (running / stopped / waking / stopping) and how it is stopped.
 * v0.8.16.7 (an outside review): the Characters' folders are read once for the whole list (processTargets), not once per
 * Character; a Character without a target (its folder could not be read) is "stopped", as before.
 */
async function withCharacterStates<T extends { characters: Array<{ id: string; sex?: string }> }>(info: T): Promise<T> {
    const chosen = readStopStyles(STOP_STYLES_FILE);
    const targets = processTargets();
    const characters = await Promise.all(info.characters.map(async (character) => {
        const stopStyle = stopStyleFor(character.sex, chosen[character.id]);
        const target = targets.get(character.id);
        if (!target) return { ...character, stopStyle, processState: "stopped" as const };
        try { return { ...character, stopStyle, processState: await characterState(target, processDeps) }; }
        catch { return { ...character, stopStyle, processState: "stopped" as const }; }
    }));
    return { ...info, characters };
}

function adminInfo() {
    const discovered = listCharacters();
    for (const runtimeError of discovered.runtimeErrors) {
        detailedDiagnostic(LOG_SCOPE, `discovery: ${runtimeError}`);
    }
    const catalog = adminModelCatalog(); // v0.8.22.20: with the Characters whose models.json could not be read
    const ui = serviceUiSettings();
    const firstFeatures = discovered.characters[0]?.features ?? { version: 1, reproductiveLifecycle: false };
    return {
        version: VERSION,
        characters: discovered.characters,
        runtimeErrors: [...discovered.runtimeErrors, ...catalog.errors],
        independentCharacterRoot: discovered.independentCharacterRoot,
        akaneChatUrl: chatUrl(),
        d4cUrl: d4cUrl(), // v0.8.19.6: the Settings page's migration (null when D4C is not installed)
        features: firstFeatures,
        models: catalog.models,
        uiLocale: ui.locale,
        capabilities: {
            createCharacter: false,
            deleteCharacter: false,
            fork: true,
            cyberizationSurgery: true,
            editExistingCharacter: true,
        },
    };
}

async function serveStatic(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method !== "GET" && req.method !== "HEAD") {
        json(res, 405, { error: "Method not allowed" });
        return;
    }
    const route = staticRoute(req.url);
    if ("redirect" in route) { res.writeHead(308, { ...SECURITY_HEADERS, location: route.redirect }); res.end(); return; }
    const target = publicTarget(route.path);
    if ("error" in target) { json(res, target.status, { error: target.error }); return; }
    const own = uiLanguageAnswer(INSTALL_ROOT, publicDir, target.normalized); // T164: the languages the user added
    if (own && "registry" in own) { json(res, 200, own.registry); return; }
    try {
        await sendPublicFile(req, res, own?.file ?? target.filePath, target.normalized);
    } catch (error) {
        // T164 (R10): a UI language the user added that cannot be read (the page's language) is said, not "Not found"
        if (error instanceof StoredDataError) { json(res, 500, { error: error.message }); return; }
        json(res, 404, { error: "Not found" });
    }
}

/** The page a request's path names: a path of public/, or where a page's address without its last "/" goes. */
function staticRoute(url: string | undefined): { redirect: string } | { path: string } {
    let rawPath = (url ?? "/index.html").split("?", 1)[0] || "/index.html";
    if (rawPath === "/") rawPath = "/index.html"; // v0.8.19.3: also with a query (/?character=<id>&level=, Akane Chat's "Edit")
    // v0.8.19.1: the page that adds Characters (public/create; Gold Experience's screen until v0.8.19.0)
    if (rawPath === "/create") return { redirect: "/create/" };
    if (rawPath === "/create/") rawPath = "/create/index.html";
    // v0.8.19.6: the Settings page (public/settings; Akane Chat's settings shown here, chat-settings-proxy.ts)
    if (rawPath === "/settings") return { redirect: "/settings/" };
    if (rawPath === "/settings/") rawPath = "/settings/index.html";
    return { path: rawPath };
}

/** The file of public/ a path names, or why it is refused (a path that cannot be decoded, a path out of public/). */
function publicTarget(rawPath: string): { filePath: string; normalized: string } | { status: number; error: string } {
    let decoded: string;
    try { decoded = decodeURIComponent(rawPath); }
    catch { return { status: 400, error: "Bad path" }; }
    const normalized = path.posix.normalize(decoded).replace(/^\/+/, "");
    const filePath = path.resolve(publicDir, normalized);
    if (filePath !== publicDir && !filePath.startsWith(publicDir + path.sep)) return { status: 403, error: "Forbidden" };
    return { filePath, normalized };
}

/**
 * v0.8.19.44 (the UI language and the HTML's language did not match): a page of this screen with the language of the UI (the Settings
 * page too; the browser's Accept-Language for "Auto", as GET /api/ui/locale), or null for another file. T164: made before the answer's
 * head is sent, so a UI language the user added that cannot be read is the answer's error.
 */
async function pageInUiLanguage(req: IncomingMessage, filePath: string, normalized: string): Promise<string | null> {
    if (normalized === "index.html" || normalized === "create/index.html" || normalized === "settings/index.html") {
        if (normalized !== "settings/index.html") screenUsed = true;
        const html = await readFile(filePath, "utf8");
        const locale = (await sharedUiLocaleState(chatUrl(), ownLocale(), String(req.headers["accept-language"] ?? "*"))).resolved;
        const lang = /^[A-Za-z0-9_-]{2,20}$/u.test(locale) ? locale : "en";
        return html.replace(/<html lang="[^"]*">/u, `<html lang="${lang}">`);
    }
    return null;
}

/** Sends a file of public/ (throws when it is not a file); a page in the language of the UI. */
async function sendPublicFile(req: IncomingMessage, res: ServerResponse, filePath: string, normalized: string): Promise<void> {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("Not a file");
    const extension = path.extname(filePath).toLowerCase();
    const page = req.method === "HEAD" ? null : await pageInUiLanguage(req, filePath, normalized);
    res.writeHead(200, {
        ...SECURITY_HEADERS,
        "content-type": CONTENT_TYPES[extension] ?? "application/octet-stream",
        "cache-control": extension === ".png" ? "private, max-age=300" : "no-store",
    });
    if (req.method === "HEAD") { res.end(); return; }
    if (page !== null) { res.end(page); return; }
    // v0.8.15.120 (RL118-01 of the memory review of v0.8.15.118): pipeline closes the file when the response
    // ends early (the browser went away) and ends the response when the file fails; pipe() left the file open.
    pipeline(createReadStream(filePath), res, () => undefined);
}

/** v0.8.19.1: whether a page of this program was opened since it started (a background start for a creation is then not stopped). */
let screenUsed = false;

function editSessionId(req: IncomingMessage): string {
    const raw = req.headers["x-heavens-door-edit-session"];
    const value = Array.isArray(raw) ? raw[0] : raw;
    return typeof value === "string" ? value.trim() : "";
}

function requireEditSession(req: IncomingMessage, characterId: string): void {
    const sessionId = editSessionId(req);
    if (!sessionId) throw new Error("X-Heavens-Door-Edit-Session is required.");
    assertCharacterEditSession(characterId, sessionId);
}

let shutdownInProgress = false;
let activeRequestCount = 0;
let serverClosePromise: Promise<void> | null = null;
let shutdownPromise: Promise<void> | null = null;
const drainWaiters = new Set<() => void>();

function requestStarted(): void {
    activeRequestCount += 1;
}

function requestFinished(): void {
    activeRequestCount = Math.max(0, activeRequestCount - 1);
    if (activeRequestCount !== 0) return;
    for (const resolve of drainWaiters) resolve();
    drainWaiters.clear();
}

function waitForRequestDrain(): Promise<void> {
    if (activeRequestCount === 0) return Promise.resolve();
    return new Promise((resolve) => drainWaiters.add(resolve));
}

/**
 * v0.8.19.81 (the complexity report's top ten to a complexity of 20 or less; the request handler
 * was 265 until 0.8.19.80): each request of the API is a route of its own. A route answers and gives true, or gives false
 * and the next is tried; HD_ROUTES lists them in the order the handler tried them before. What each answers is as before.
 */
type HdRoute = (req: IncomingMessage, res: ServerResponse) => boolean | Promise<boolean>;
const messageText = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const searchParamsOf = (req: IncomingMessage, base = `http://127.0.0.1:${PORT}`): URLSearchParams => new URL(req.url ?? "/", base).searchParams;

function routeHealth(req: IncomingMessage, res: ServerResponse): boolean {
    if (!(req.method === "GET" && req.url === "/api/health")) return false;
    json(res, 200, { ok: true, service: "heavens-door", version: VERSION, port: PORT });
    return true;
}
async function routeConfig(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (!(req.method === "GET" && req.url === "/api/admin/config")) return false;
    // T192: Akane Chat's address for the page at the host the page reached this server by (another device of the LAN: this PC's LAN address)
    json(res, 200, { ...await withCharacterStates(adminInfo()), akaneChatUrl: `http://${browserHostName(req)}:${chatPort()}`, uiLocale: await sharedUiLocale(chatUrl(), ownLocale()), timeZone: await chatTimeZone(chatUrl()) }); // T330: the zone of all chats
    return true;
}
// v0.8.10.5: Turn into a book (stop the Character so it can be read and edited) / Wake up (start it again).
// v0.8.10.5: a prosthetic body is turned into a book or goes into maintenance; chosen per Character here.
async function routeStopStyle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const styleId = decodeRouteId(req.url, "/stop-style");
    if (!(styleId && req.method === "PUT")) return false;
    if (!mutationAllowed(req, res)) return true;
    const body = await readJsonBody(req) as { style?: unknown };
    const target = processTargetFor(styleId);
    // v0.8.15.21: the type comes from the card; a card that cannot be read is its error (409), never a guess.
    let sex: string;
    try { sex = characterSexFor(styleId); }
    catch (error) { json(res, 409, { error: messageText(error) }); return true; }
    if (sex !== "prosthetic") { json(res, 400, { error: "Only a prosthetic body has a choice of how it is stopped." }); return true; }
    try { writeStopStyle(STOP_STYLES_FILE, target.characterId, body.style as "book" | "maintenance"); }
    catch (error) { if (error instanceof CharacterProcessError) { json(res, error.status, { error: error.message }); return true; } throw error; }
    json(res, 200, { characterId: target.characterId, stopStyle: stopStyleFor(sex, body.style as "book" | "maintenance") });
    return true;
}
/** v0.8.23.21 (T130): jurisdictionSwitch and its model, from the AI model's [Detailed settings] (applied at the Character's next start). */
async function routeJurisdiction(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const characterId = decodeRouteId(req.url, "/jurisdiction");
    if (!(characterId && req.method === "PUT")) return false;
    if (!mutationAllowed(req, res)) return true;
    const body = await readJsonBody(req) as { jurisdictionSwitch?: unknown; jurisdictionModel?: unknown };
    // the level (detailed or more), the folder held for the write as the other saves beside the settings (sideRequest)
    await sideRequest(req, res, characterId, "jurisdiction", true, () => {
        try { json(res, 200, { features: updateJurisdiction(characterId, body) }); }
        catch (error) { json(res, 400, { error: messageText(error) }); }
    });
    return true;
}
// T132: GET / PUT /api/admin/characters/<id>/personas: the personas of its card, edited in Heaven's Door's editor (a book only).
async function routePersonas(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const characterId = decodeRouteId(req.url, "/personas");
    if (!(characterId && (req.method === "GET" || req.method === "PUT"))) return false;
    if (req.method === "PUT" && !mutationAllowed(req, res)) return true;
    const body = req.method === "PUT" ? await readJsonBody(req) as { personas?: unknown } : null;
    await sideRequest(req, res, characterId, "personas", body !== null, () => {
        try { json(res, 200, body ? updateCharacterPersonas(characterId, body.personas) : characterPersonas(characterId)); }
        catch (error) { json(res, 400, { error: messageText(error) }); }
    });
    return true;
}
async function routeBookWake(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const bookId = decodeRouteId(req.url, "/book");
    const wakeId = decodeRouteId(req.url, "/wake");
    if (!((bookId || wakeId) && req.method === "POST")) return false;
    if (!mutationAllowed(req, res)) return true;
    try {
        const target = processTargetFor((bookId ?? wakeId)!);
        // v0.8.15.21: how it is stopped depends on its type from the card; an unreadable card is its error (409).
        let sex = "";
        if (bookId) {
            try { sex = characterSexFor(bookId); }
            catch (error) { json(res, 409, { error: messageText(error) }); return true; }
        }
        const result = bookId ? await bookCharacter(target, processDeps, stopStyleFor(sex, readStopStyles(STOP_STYLES_FILE)[target.characterId])) : await wakeCharacter(target, processDeps);
        detailedDiagnostic(LOG_SCOPE, `${bookId ? "book" : "wake"}: character=${target.characterId} -> ${result.state}`);
        json(res, 200, result);
    } catch (error) {
        if (error instanceof CharacterProcessError) { json(res, error.status, { error: error.message, ...(error.code ? { code: error.code } : {}) }); return true; }
        throw error;
    }
    return true;
}
/**
 * v0.8.19.0 (waking a BANned Character asks whether to revive it, with YES / NO, the same role as the "+ Revive" Akane Chat's settings had): YES asks Akane Chat for the revival (its /api/admin/banned-characters/<id>/revive: the
 * registration is put back and the Character is started by Akane Chat). Heaven's Door writes nothing itself.
 */
async function routeRevive(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const reviveId = decodeRouteId(req.url, "/revive");
    if (!(reviveId && req.method === "POST")) return false;
    if (!mutationAllowed(req, res)) return true;
    const target = processTargetFor(reviveId);
    if (!bannedInChat(target.instanceId)) { json(res, 409, { error: `${target.characterId} is not BANned.`, code: "character_not_banned" }); return true; }
    let answer;
    try { answer = await chatPost<{ started?: boolean; startError?: string; name?: string; formerGroups?: Array<{ title?: string }> }>(`/api/admin/banned-characters/${encodeURIComponent(target.instanceId)}/revive`, {}, 30_000); }
    catch (error) {
        console.error(`[Characters] the revival of ${target.characterId} could not be asked of Akane Chat: ${messageText(error)}`);
        json(res, 502, { error: `Akane Chat did not answer: ${messageText(error)}`, code: "chat_unreachable" }); return true;
    }
    if (answer.status >= 400) { json(res, answer.status, { error: answer.payload.error ?? `Akane Chat answered HTTP ${answer.status}.`, ...(answer.payload.code ? { code: answer.payload.code } : {}) }); return true; }
    console.log(`[Characters] ${target.characterId} was brought back by Akane Chat (${answer.payload.started ? "started" : `not started: ${answer.payload.startError ?? ""}`}).`);
    json(res, 200, { characterId: target.characterId, started: answer.payload.started === true, ...(answer.payload.startError ? { startError: answer.payload.startError } : {}), formerGroups: (answer.payload.formerGroups ?? []).map((group) => String(group?.title ?? "")).filter(Boolean) });
    return true;
}
/** The id and the part after it of a matched path (decoded), or null after answering 400 for an invalid encoding. */
function decodedParts(res: ServerResponse, rawId: string, rawPart: string | undefined): { id: string; part: string | undefined } | null {
    try { return { id: decodeURIComponent(rawId), part: rawPart === undefined ? undefined : decodeURIComponent(rawPart) }; }
    catch { json(res, 400, { error: "Invalid URL encoding." }); return null; }
}
// v0.8.13.7: the Complete Memory (Complete memory) of the Character's 1:1 chat: read, rewrite, delete — while it is a book
// in this edit session (its folder is held). Akane Chat's record of the chat does not change.
async function routeCompleteMemory(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const memoryMatch = /^\/api\/admin\/characters\/([^/?]+)\/complete-memory(?:\/([^/?]+))?$/u.exec(requestPath(req));
    if (!memoryMatch) return false;
    const parts = decodedParts(res, memoryMatch[1]!, memoryMatch[2]);
    if (!parts) return true;
    const { id, part: messageId } = parts;
    try {
        if (req.method !== "GET" && !mutationAllowed(req, res)) return true;
        requireEditSession(req, id);
        await completeMemoryRequest(req, res, id, messageId, processTargetFor(id).directory);
    } catch (error) {
        if (error instanceof CompleteMemoryError) { json(res, error.status, { error: error.message, code: error.code }); return true; }
        if (refusedForItsIndex(res, id, error)) return true;
        throw error;
    }
    return true;
}
/** v0.8.15.48: a record without a usable index (not migrated, or rewritten behind the index) is reported (an error in the log, 409), not served; 0.9.55.6: a view's grounds read the records too. */
function refusedForItsIndex(res: ServerResponse, id: string, error: unknown): boolean {
    if (!(error instanceof ChatIndexError)) return false;
    console.error(`[ERROR] [CompleteMemory] character=${id}: ${error.message}`);
    json(res, 409, { error: error.message, code: error.code });
    return true;
}
async function completeMemoryRequest(req: IncomingMessage, res: ServerResponse, id: string, messageId: string | undefined, directory: string): Promise<void> {
    if (completeMemoryReadRequest(req, res, id, messageId, directory) || await completeMemoryChangeRequest(req, res, id, messageId, directory)) return;
    json(res, 405, { error: "Method not allowed" });
}
/** The remembered chat listed (GET), or its index made again (POST rebuild-index). False: not one of these. */
function completeMemoryReadRequest(req: IncomingMessage, res: ServerResponse, id: string, messageId: string | undefined, directory: string): boolean {
    if (req.method === "GET" && messageId === undefined) {
        const url = new URL(req.url ?? "", `http://127.0.0.1:${PORT}`);
        json(res, 200, listCompleteMemory(directory, id, { page: Number(url.searchParams.get("page") ?? 0) || 0, query: url.searchParams.get("q") ?? "", characterName: characterNameFor(id) }));
        return true;
    }
    // v0.8.15.60: the "rebuild the index" button: the Character's one chat index is made
    // again from every record of its data/chats, while it is a book.
    if (req.method === "POST" && messageId === "rebuild-index") {
        const result = rebuildCompleteMemoryIndex(directory);
        json(res, 200, result);
        detailedDiagnostic(LOG_SCOPE, `complete memory index rebuilt: character=${id} chats=${result.chats.length}`);
        return true;
    }
    return false;
}
/** A message of the remembered chat added (POST), rewritten (PUT) or deleted (DELETE). False: not one of these. */
async function completeMemoryChangeRequest(req: IncomingMessage, res: ServerResponse, id: string, messageId: string | undefined, directory: string): Promise<boolean> {
    // v0.8.13.10: a message added to the remembered chat, after another.
    if (req.method === "POST" && messageId === undefined) {
        const body = await readJsonBody(req) as { afterId?: unknown; speaker?: unknown; content?: unknown };
        json(res, 200, addCompleteMemory(directory, id, body, characterNameFor(id)));
        detailedDiagnostic(LOG_SCOPE, `complete memory message added: character=${id}`);
        return true;
    }
    if (req.method === "PUT" && messageId !== undefined) {
        const body = await readJsonBody(req) as { content?: unknown };
        json(res, 200, editCompleteMemory(directory, id, messageId, body.content));
        detailedDiagnostic(LOG_SCOPE, `complete memory edited: character=${id}`);
        return true;
    }
    if (req.method === "DELETE" && messageId !== undefined) {
        json(res, 200, deleteCompleteMemory(directory, id, messageId));
        detailedDiagnostic(LOG_SCOPE, `complete memory message deleted: character=${id}`);
        return true;
    }
    return false;
}
// v0.8.13.8: viewing long-term memory, and viewing / directly editing Semantic Knowledge and Acquired Identity, while
// the Character is a book in this edit session. Edits wait in data/memory-edits.json until the Character applies them.
async function routeMemoryRecords(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const recordsMatch = /^\/api\/admin\/characters\/([^/?]+)\/memory\/(long|knowledge|identity)(?:\/([^/?]+))?$/u.exec(requestPath(req));
    if (!recordsMatch) return false;
    const parts = decodedParts(res, recordsMatch[1]!, recordsMatch[3]);
    if (!parts) return true;
    const { id, part: recordId } = parts;
    const kind = recordsMatch[2] as "long" | "knowledge" | "identity";
    try {
        if (req.method !== "GET" && !mutationAllowed(req, res)) return true;
        requireEditSession(req, id);
        await memoryRecordsRequest(req, res, id, kind, recordId, processTargetFor(id).directory);
    } catch (error) {
        if (error instanceof MemoryRecordsError) { json(res, error.status, { error: error.message, code: error.code }); return true; }
        throw error;
    }
    return true;
}
// T169: the memory settling (memory-settle.ts) of the Character that is a book in this edit session: POST starts it, GET is how far it is.
async function routeMemorySettle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const match = /^\/api\/admin\/characters\/([^/?]+)\/memory\/settle$/u.exec(requestPath(req));
    if (!match) return false;
    const parts = decodedParts(res, match[1]!, undefined);
    if (!parts) return true;
    if (req.method !== "GET" && req.method !== "POST") { json(res, 405, { error: "Method not allowed" }); return true; }
    if (req.method === "POST" && !mutationAllowed(req, res)) return true;
    requireEditSession(req, parts.id);
    try { json(res, 200, req.method === "POST" ? memorySettle.start(parts.id, processTargetFor(parts.id)) : memorySettle.status(parts.id)); }
    catch (error) {
        if (!(error instanceof MemorySettleError)) throw error;
        json(res, error.status, { error: error.message, code: error.code });
    }
    return true;
}
// v0.8.19.235 (stage 4 of the redesign: 17A): the Character's map of concepts, only to look at, while it is a book in this edit session.
/**
 * 0.9.45 (R13: the one way of routeConceptMap, routeGestalt and routeInterestTopics): a window's look at what a Character's memory
 * database holds: only by GET, while it is a book in this edit session; a stored row of another shape is an error in the log too
 * (storedAnswer, v0.8.21.1).
 */
function answerBookView(req: IncomingMessage, res: ServerResponse, id: string, read: (directory: string) => unknown): void {
    if (req.method !== "GET") { json(res, 405, { error: "Method not allowed" }); return; }
    requireEditSession(req, id);
    const answer = storedAnswer(id, () => read(processTargetFor(id).directory));
    if (answer.body === null) json(res, 404, { error: "There is no such view." }); // 0.9.55.6: null, no such view (gestalt-view.ts)
    else json(res, answer.status, answer.body);
}
async function routeConceptMap(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const match = /^\/api\/admin\/characters\/([^/?]+)\/concept-map(?:\/([^/?]+))?$/u.exec(requestPath(req));
    if (!match) return false;
    const parts = decodedParts(res, match[1]!, match[2]);
    if (parts) answerBookView(req, res, parts.id, (directory) => parts.part === undefined ? conceptMapView(directory, parts.id) : conceptDetail(directory, parts.id, parts.part!));
    return true;
}
// v0.8.21.1 (stage 5 of the redesign: 17A): the Character's views and the mixes of its replies, only to look at, while it is a book in this edit session.
// 0.9.55.6 (T27): /gestalt/<view>/grounds and /gestalt/<view>/expectations (?page=, 0 the newest): the replies that made one view and the expectations brought back to it.
const GESTALT_LISTS = { grounds: viewGrounds, expectations: viewExpectations } as const;
async function routeGestalt(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const match = /^\/api\/admin\/characters\/([^/?]+)\/gestalt(?:\/([^/?]+)\/(grounds|expectations))?$/u.exec(requestPath(req));
    if (!match) return false;
    const parts = decodedParts(res, match[1]!, match[2]);
    if (!parts) return true;
    const page = Number(searchParamsOf(req).get("page"));
    try {
        answerBookView(req, res, parts.id, (directory) => parts.part === undefined ? gestaltView(directory, parts.id) : GESTALT_LISTS[match[3] as keyof typeof GESTALT_LISTS](directory, parts.id, parts.part, page));
    } catch (error) { if (!refusedForItsIndex(res, parts.id, error)) throw error; } // a view's grounds read the chats' records through their index
    return true;
}
// 0.9.45 (T47): the topics the Character gave its interests, only to look at, while it is a book in this edit session.
async function routeInterestTopics(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const match = /^\/api\/admin\/characters\/([^/?]+)\/interest-topics$/u.exec(requestPath(req));
    if (!match) return false;
    const parts = decodedParts(res, match[1]!, undefined);
    if (parts) answerBookView(req, res, parts.id, (directory) => interestTopicsView(directory, parts.id));
    return true;
}
async function memoryRecordsRequest(req: IncomingMessage, res: ServerResponse, id: string, kind: "long" | "knowledge" | "identity", recordId: string | undefined, directory: string): Promise<void> {
    if (req.method === "GET" && recordId === undefined) {
        const url = new URL(req.url ?? "", `http://127.0.0.1:${PORT}`);
        const options = { page: url.searchParams.get("page") ?? 0, query: url.searchParams.get("q") ?? "" };
        json(res, 200, kind === "long" ? listLongMemories(directory, id, options) : kind === "knowledge" ? listKnowledge(directory, id, options) : listIdentities(directory, id, options));
        return;
    }
    // v0.8.13.10: the USER adds a claim or an acquired identity (waits until the Character adds it).
    if (req.method === "POST" && recordId === undefined && kind !== "long") {
        const body = await readJsonBody(req) as Record<string, unknown>;
        json(res, 200, kind === "knowledge" ? addKnowledge(directory, body) : addIdentity(directory, body));
        detailedDiagnostic(LOG_SCOPE, `memory addition recorded: character=${id} kind=${kind}`);
        return;
    }
    if (req.method === "PUT" && recordId !== undefined && kind !== "long") {
        const body = await readJsonBody(req) as Record<string, unknown>;
        json(res, 200, kind === "knowledge" ? editKnowledge(directory, id, recordId, body) : editIdentity(directory, id, recordId, body));
        detailedDiagnostic(LOG_SCOPE, `memory edit recorded: character=${id} kind=${kind}`);
        return;
    }
    json(res, 405, { error: "Method not allowed" });
}
// v0.8.15.0: RAG documents: listed, read, added, switched and removed. The Character reads them when it speaks.
// v0.8.19.216: Heaven's Door's own editor (full) does so for a Character of any type, while it is a book in this edit session
// (its folder is held); the editor of a level below (the menu's [Edit character], detailed) for an AI or a Synthetic, also
// while the Character runs (the documents are files it reads again at each reply; a PDF is read when it next starts).
async function routeRag(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const ragMatch = /^\/api\/admin\/characters\/([^/?]+)\/rag(?:\/([^/?]+))?$/u.exec(requestPath(req));
    if (!ragMatch) return false;
    const parts = decodedParts(res, ragMatch[1]!, ragMatch[2]);
    if (!parts) return true;
    const { id, part: documentId } = parts;
    if (req.method !== "GET" && !mutationAllowed(req, res)) return true;
    await sideRequest(req, res, id, "rag", req.method !== "GET", () => ragOfLevel(req, res, id, documentId));
    return true;
}
/** The RAG request of the editor's level (the header; none: full): full under its edit session, below full an AI or a Synthetic. */
async function ragOfLevel(req: IncomingMessage, res: ServerResponse, id: string, documentId: string | undefined): Promise<void> {
    try {
        const full = sideLevelOf(req.headers[LEVEL_HEADER]) === "full";
        if (full) requireEditSession(req, id);
        const directory = processTargetFor(id).directory;
        const setting = characterRagSetting(id);
        if (!full && !setting.available) { json(res, 409, { error: "Below Heaven's Door's own editor, RAG is only for AI and Synthetic Characters.", code: "ragNotAvailable" }); return; }
        await ragRequest(req, res, id, documentId, directory, setting.limitTokens);
    } catch (error) {
        if (!(error instanceof RagError)) throw error;
        json(res, error.status, { error: error.message, code: error.code });
    }
}
async function ragRequest(req: IncomingMessage, res: ServerResponse, id: string, documentId: string | undefined, directory: string, limitTokens: number): Promise<void> {
    if (req.method === "GET" && documentId === undefined) { json(res, 200, listRag(directory, limitTokens)); return; }
    if (req.method === "GET") { json(res, 200, readRag(directory, documentId!)); return; }
    if (req.method === "POST" && documentId === undefined) {
        json(res, 200, addRagDocument(directory, await readJsonBody(req) as Record<string, unknown>, limitTokens)); // v0.8.19.238: a lorebook too
        detailedDiagnostic(LOG_SCOPE, `RAG document added: character=${id}`);
        return;
    }
    if (req.method === "PUT" && documentId !== undefined) {
        const body = await readJsonBody(req) as { mode?: unknown };
        json(res, 200, setRagMode(directory, documentId, body.mode, limitTokens)); return;
    }
    if (req.method === "DELETE" && documentId !== undefined) { json(res, 200, removeRag(directory, documentId, limitTokens)); return; }
    json(res, 405, { error: "Method not allowed" });
}
// v0.8.13.6: Fork. Shown and done while the Character is a book in this edit session (its folder is held).
async function routeFork(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const forkInfoId = decodeRouteId(req.url, "/fork");
    const forkConsentId = decodeRouteId(req.url, "/fork/consent");
    if (!((forkInfoId && (req.method === "GET" || req.method === "POST")) || (forkConsentId && req.method === "POST"))) return false;
    const id = (forkInfoId ?? forkConsentId)!;
    try {
        if (req.method === "GET") { json(res, 200, await forkInfo(forkSource(id), forkDeps())); return true; }
        if (!mutationAllowed(req, res)) return true;
        requireEditSession(req, id);
        if (forkConsentId) {
            const source = forkSource(id), deps = forkDeps();
            await deps.chat.requestConsent(id);
            json(res, 200, await forkInfo(source, deps)); return true;
        }
        const body = await readJsonBody(req) as { name?: unknown };
        const forked = await forkCharacter(forkSource(id), body.name, forkDeps());
        detailedDiagnostic(LOG_SCOPE, `fork: character=${id} -> ${forked.id} port=${forked.port} started=${forked.started}`);
        json(res, 201, forked);
    } catch (error) {
        if (error instanceof ForkError) { json(res, error.status, { error: error.message, code: error.code }); return true; }
        throw error;
    }
    return true;
}
// v0.8.19.2: one pair of requests for a Character, GET / PUT /api/characters/<id>?level=simple|detailed|full
// (character-api.ts, where the road — the running Character itself or its files — is chosen). They replace
// PUT /api/admin/characters/<id> and GET / PUT /api/admin/characters/<id>/card.
async function routeCharacter(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const characterMatch = /^\/api\/characters\/([^/?]+)$/u.exec(requestPath(req));
    if (!(characterMatch && (req.method === "GET" || req.method === "PUT"))) return false;
    if (req.method === "PUT" && !mutationAllowed(req, res)) return true;
    try {
        let id: string;
        try { id = decodeURIComponent(characterMatch[1]!); } catch { throw new CharacterApiError(400, "invalid_id", "Invalid URL encoding."); }
        const level = levelOf(new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`).searchParams);
        if (req.method === "GET") { json(res, 200, await readCharacter(id, level, editSessionId(req), characterApiDeps)); return true; }
        await putCharacter(req, res, id, level);
    } catch (error) {
        if (!(error instanceof CharacterApiError)) throw error;
        if (error.status >= 500) console.error(`[Characters] ${req.method} ${requestPath(req)} failed: ${error.message}`);
        json(res, error.status, error.answer());
    }
    return true;
}
/** v0.8.22.109 (R24): PUT /api/characters/<id>: the Character saved from the JSON object of the request (of any size: the card's texts). */
async function putCharacter(req: IncomingMessage, res: ServerResponse, id: string, level: ReturnType<typeof levelOf>): Promise<void> {
    const body = await readJsonBody(req) as Record<string, unknown>;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new CharacterApiError(400, "invalid_json", "Request body must be a JSON object.");
    // T330: a save of settings counts its dates (the day the Character comes of age, the first day of a cycle) in the zone of all
    // chats: Akane Chat is asked once here, and the save reads the answer (time-zone.ts heavensDoorTimeZone)
    if (body.character) await chatTimeZone(chatUrl());
    const saved = await saveCharacter(id, level, editSessionId(req), body, characterApiDeps);
    detailedDiagnostic(LOG_SCOPE, `character saved: character=${saved.characterId} level=${level} road=${saved.road} settings=${body.character ? Object.keys(body.character as object).sort().join(",") : "-"} card=${body.card ? "yes" : "no"}`);
    json(res, 200, saved);
}
/**
 * v0.8.22.1: "Recent errors" of the Settings page, read here (recent-errors.ts, the same file as Akane Chat's): every program's
 * and every Character's data/log/errors.txt (v0.8.22.97; the console files until then). It was forwarded to Akane Chat, so nothing could be looked at while Akane Chat
 * did not run, which is when it is needed most. T294: and its archives (POST .../archive makes one, GET .../archives/<name> reads one).
 */
async function routeRecentErrors(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const pathname = requestPath(req), archive = /^\/api\/admin\/recent-errors\/archives\/([^/]+)$/u.exec(pathname);
    if (req.method === "GET" && pathname === "/api/admin/recent-errors") json(res, 200, { generatedAt: new Date().toISOString(), ...recentErrors(INSTALL_ROOT, characterLogFolders()) });
    else if (req.method === "POST" && pathname === "/api/admin/recent-errors/archive") await archiveErrors(req, res);
    else if (req.method === "GET" && archive) answerArchive(res, archive[1]!); // a name of letters, digits and "-" only (else 404): nothing to decode
    else return false;
    return true;
}
/** T294: [Archive and clear]: the errors shown now into a new archive (recent-errors.ts); `archive` null when there was none. */
async function archiveErrors(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!mutationAllowed(req, res)) return;
    const { formatConsoleTimestamp } = await import("./console-log.ts");
    try { json(res, 200, { archive: writeArchive(newArchive(INSTALL_ROOT, characterLogFolders(), formatConsoleTimestamp().slice(1, -1))) }); }
    catch (error) { console.error(`[RecentErrors] the errors could not be archived: ${messageText(error)}`); json(res, 500, { error: messageText(error) }); }
}
/** T294: a new archive into its folder (a new file, named by the time, written whole; none is removed); its summary, or null for none. */
function writeArchive(made: ReturnType<typeof newArchive>): ReturnType<typeof archiveSummary> | null {
    if (!made) return null;
    const dir = errorArchiveDir(INSTALL_ROOT);
    mkdirSync(dir, { recursive: true });
    replaceFileDurableSync(path.join(dir, made.name), `${JSON.stringify(made.archive, null, 2)}\n`);
    return archiveSummary(made);
}
/** T294: one archive, as the list shows errors (404: no archive of that name; 500 naming it: one that cannot be read). */
function answerArchive(res: ServerResponse, name: string): void {
    try {
        const found = archiveByName(INSTALL_ROOT, name);
        json(res, found ? 200 : 404, found ?? { error: "No such archive." });
    } catch (error) { console.error(`[RecentErrors] the archive ${name} cannot be read: ${messageText(error)}`); json(res, 500, { error: messageText(error) }); }
}
// v0.8.19.6: the Settings page reaches Akane Chat's settings (chat-settings-proxy.ts: those APIs only)
async function routeChatProxy(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (!/^\/api\/chat\/.+$/u.test(requestPath(req))) return false; // CHAT_PROXY_PREFIX
    const target = chatSettingsTarget(req.method ?? "GET", requestPath(req));
    if (!target) { json(res, 404, { error: "Not found" }); return true; }
    if (req.method !== "GET" && !mutationAllowed(req, res)) return true;
    const refused = localChangeRefused(target, localSetup); // T311: not while this window's own setup runs
    if (refused) { json(res, refused.status, { error: refused.error }); return true; }
    await forwardToChat(req, res, target);
    return true;
}
/**
 * T330: the time zone of every screen's times is the zone of all chats (the globe of the chat window; Akane Chat keeps it), the
 * device's while Akane Chat does not answer (time-zone.ts). The pages ask here (screen-clock.js), as Akane Chat's pages ask it.
 */
async function routeUiTimeZone(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (!(req.method === "GET" && req.url === "/api/ui/time-zone")) return false;
    json(res, 200, { resolved: await chatTimeZone(chatUrl()) });
    return true;
}
/** T330: the log's times in the zone of all chats, when the start script loaded the log before the server (--import ./src/console-log.ts). */
async function logInChatTimeZone(): Promise<void> {
    if (!process.execArgv.some((argument) => argument.endsWith("console-log.ts"))) return;
    (await import("./console-log.ts")).setConsoleTimeZoneSource(heavensDoorTimeZone);
    await chatTimeZone(chatUrl());
}
// T241: light, dark or the system's (the default), kept by Akane Chat for every screen; chosen in Settings.
async function routeUiTheme(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (req.method === "GET" && req.url === "/api/ui/theme") { json(res, 200, { theme: await sharedUiTheme(chatUrl()) }); return true; }
    if (!(req.method === "PUT" && req.url === "/api/ui/theme")) return false;
    if (!mutationAllowed(req, res)) return true;
    const body = await readJsonBody(req) as { theme?: unknown };
    try { json(res, 200, { theme: await saveSharedUiTheme(chatUrl(), body.theme) }); }
    catch (error) { json(res, 400, { error: messageText(error) }); }
    return true;
}
// v0.8.13.24: "Show descriptions", kept by Akane Chat for all the Character settings screens.
async function routeUiHints(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (req.method === "GET" && req.url === "/api/ui/hints") { json(res, 200, { show: await sharedUiHints(chatUrl()) }); return true; }
    if (!(req.method === "PUT" && req.url === "/api/ui/hints")) return false;
    if (!mutationAllowed(req, res)) return true;
    const body = await readJsonBody(req) as { show?: unknown };
    try { json(res, 200, { show: await saveSharedUiHints(chatUrl(), body.show) }); }
    catch (error) { json(res, 400, { error: messageText(error) }); }
    return true;
}
// v0.8.19.15: { locale, resolved } ("Auto": Akane Chat reads the page's Accept-Language, passed on).
async function routeUiLocaleAuto(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (req.method === "GET" && req.url === "/api/ui/locale") { json(res, 200, await sharedUiLocaleState(chatUrl(), ownLocale(), String(req.headers["accept-language"] ?? ""))); return true; }
    if (!(req.method === "PUT" && req.url === "/api/ui/locale/auto")) return false;
    if (!mutationAllowed(req, res)) return true;
    const body = await readJsonBody(req) as { locale?: unknown };
    try { json(res, 200, await saveSharedAutoUiLocale(chatUrl(), String(body.locale ?? ""))); }
    catch (error) { json(res, 400, { error: messageText(error) }); }
    return true;
}
// v0.8.16.3: "Install on this PC" (local-setup.ts). v0.8.19.53: in the language the page is in
async function routeLocalSetup(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (req.url?.startsWith("/api/admin/local-setup/")) localSetupLanguage = (await sharedUiLocaleState(chatUrl(), ownLocale(), String(req.headers["accept-language"] ?? "*"))).resolved;
    return handleLocalSetupRoute(req, res, new URL(req.url ?? "/", "http://127.0.0.1").pathname, localSetup, { mutationAllowed: mutationAllowed as never, readJsonBody: readJsonBody as never, json: json as never, shownList: shownByChat });
}
async function routeUiLocale(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (!(req.method === "PUT" && req.url === "/api/ui/locale")) return false;
    if (!mutationAllowed(req, res)) return true;
    const body = await readJsonBody(req) as { locale?: unknown };
    const own = ownLocale(); // T164 (R16): one list of the UI languages for the save and the answer
    try { await saveSharedUiLocale(chatUrl(), String(body.locale ?? ""), own); json(res, 200, await sharedUiLocaleState(chatUrl(), own, String(req.headers["accept-language"] ?? ""))); }
    catch (error) { json(res, 400, { error: messageText(error) }); }
    return true;
}
async function routeShutdown(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (!(req.method === "POST" && req.url === "/api/admin/shutdown")) return false;
    if (!isAllowedBrowserOrigin(req)) {
        json(res, 403, { error: "Cross-origin request denied" });
        return true;
    }
    // v0.8.13.34: the Launcher names the process it means to stop (from its lock); any other process on this port refuses.
    if (req.headers["x-yaori-target-pid"] !== undefined && req.headers["x-yaori-target-pid"] !== String(process.pid)) { json(res, 409, { error: "This is not the process the shutdown was meant for.", code: "not_target" }); return true; }
    // v0.8.19.1: Akane Chat starts this program in the background to create a Character and stops it again afterwards
    // ({ unlessUsed: true }): not when a screen of it was opened meanwhile or another request is still at work.
    const stopRequest = await readJsonBody(req).catch(() => ({})) as { unlessUsed?: unknown };
    if (stopRequest?.unlessUsed === true && (screenUsed || activeRequestCount > 1)) { json(res, 200, { accepted: false, shuttingDown: false, inUse: true }); return true; }
    const accepted = beginShutdown("API");
    json(res, 202, { accepted, shuttingDown: true });
    return true;
}
function routeCharacterModels(req: IncomingMessage, res: ServerResponse): boolean {
    if (!(req.method === "GET" && req.url?.startsWith("/api/admin/character-models"))) return false;
    const requestUrl = new URL(req.url, `http://127.0.0.1:${PORT}`);
    if (requestUrl.pathname !== "/api/admin/character-models") {
        json(res, 404, { error: "Not found" });
        return true;
    }
    const characterId = requestUrl.searchParams.get("characterId")?.trim() ?? "";
    if (!characterId) throw new Error("characterId is required.");
    const preferredProvider = requestUrl.searchParams.get("preferredProvider")?.trim() ?? "";
    json(res, 200, characterModelOptions(characterId, preferredProvider));
    return true;
}
function routeCreateRefused(req: IncomingMessage, res: ServerResponse): boolean {
    if (!(req.url === "/api/admin/characters" && req.method === "POST")) return false;
    json(res, 405, { error: "Character creation is not handled by Heaven's Door. Deploy a separate Character first." });
    return true;
}
/** /api/admin/characters/{id}/edit-session: POST begins the session, PUT keeps it (v0.8.19.202), DELETE ends it. */
async function routeEditSession(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const editSessionCharacterId = decodeRouteId(req.url, "/edit-session");
    const step = editSessionCharacterId ? EDIT_SESSION_STEPS[req.method ?? ""] : undefined;
    if (!editSessionCharacterId || !step) return false;
    if (mutationAllowed(req, res)) await step(req, res, editSessionCharacterId);
    return true;
}
const EDIT_SESSION_STEPS: Record<string, (req: IncomingMessage, res: ServerResponse, characterId: string) => Promise<void> | void> = { POST: beginEditSession, PUT: keepEditSession, DELETE: endEditSession };
async function beginEditSession(_req: IncomingMessage, res: ServerResponse, characterId: string): Promise<void> {
    // v0.8.10.5: a running Character is turned into a book first (Turn into a book).
    // v0.8.10.5.3: also not while it is being woken (it has not taken its folder yet).
    if (characterWaking(characterId) || await isLoopbackPortOpen(processTargetFor(characterId).port)) {
        json(res, 409, { error: `${characterId} is running. Turn it into a book first.`, code: "running" });
        return;
    }
    await memorySettle.stop(characterId); // T169: a memory settling left by a session that fell silent ends before the folder is taken again
    const session = beginCharacterEdit(characterId);
    detailedDiagnostic(LOG_SCOPE, `edit session started: character=${session.characterId} session=${session.sessionId}`);
    json(res, 200, session);
}
/** v0.8.19.202: the open editor's "still here", once a minute (character-store.ts EDIT_SESSION_SILENT_MS). */
function keepEditSession(req: IncomingMessage, res: ServerResponse, characterId: string): void {
    assertCharacterEditSession(characterId, editSessionId(req));
    json(res, 200, { ok: true });
}
async function endEditSession(req: IncomingMessage, res: ServerResponse, characterId: string): Promise<void> {
    const sessionId = editSessionId(req);
    if (!sessionId) throw new Error("X-Heavens-Door-Edit-Session is required.");
    assertCharacterEditSession(characterId, sessionId);
    await memorySettle.stop(characterId); // T169: a memory settling under way stops first (the folder is let go after it)
    const ended = endCharacterEdit(characterId, sessionId);
    detailedDiagnostic(LOG_SCOPE, `edit session ended: character=${characterId} session=${sessionId}`);
    json(res, 200, ended);
}
// v0.8.19.3: every request beside the settings takes its road in sideRequest (a running Character replaces its own picture).
async function routeImage(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const imageId = decodeRouteId(req.url, "/image");
    if (!(imageId && req.method === "PUT")) return false;
    if (!mutationAllowed(req, res)) return true;
    await sideRequest(req, res, imageId, "image", true, async () => {
        const contentType = String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase();
        if (contentType !== "image/png") throw new Error("Replacement image must be image/png.");
        const image = await readBody(req);
        if (!validPngImage(image)) throw new Error("Replacement image is not a valid PNG file.");
        const replaced = replaceCharacterCardImage(imageId, image);
        detailedDiagnostic(LOG_SCOPE, `card image replaced: character=${imageId} bytes=${image.length}`);
        json(res, 200, replaced);
    });
    return true;
}
// v0.8.15.118: the Character's icon in the list — its card PNG, shown as an image (no
// download name). Revalidated with an ETag of the file's size and time, so the list's redraws get 304 while the
// card is unchanged and the new picture once it is replaced (by Heaven's Door, Akane Chat or the Character).
function routeIcon(req: IncomingMessage, res: ServerResponse): boolean {
    const iconId = decodeRouteId(req.url, "/icon.png");
    if (!iconId) return false;
    if (req.method !== "GET" && req.method !== "HEAD") { json(res, 405, { error: "Method not allowed" }); return true; }
    const { filePath, size, mtimeMs } = characterCardImageFile(iconId);
    const etag = `"${size.toString(16)}-${Math.trunc(mtimeMs).toString(16)}"`;
    const headers = { ...SECURITY_HEADERS, "cache-control": "no-cache", etag };
    if (req.headers["if-none-match"] === etag) { res.writeHead(304, headers); res.end(); return true; }
    res.writeHead(200, { ...headers, "content-type": "image/png", "content-length": size });
    if (req.method === "HEAD") { res.end(); return true; }
    // v0.8.15.120 (RL118-01): pipeline, so a request given up halfway (a list redrawn, the page closed) does not
    // leave the card file open (20 given-up requests left 20 open files).
    pipeline(createReadStream(filePath), res, () => undefined);
    return true;
}
// v0.8.10.15: export the card PNG as stored (SillyTavern-compatible). Reading needs no edit session.
function routeCardExport(req: IncomingMessage, res: ServerResponse): boolean {
    const exportId = decodeRouteId(req.url, "/card.png");
    if (!exportId) return false;
    if (req.method !== "GET") { json(res, 405, { error: "Method not allowed" }); return true; }
    const { png, name } = characterCardPng(exportId);
    res.writeHead(200, {
        ...SECURITY_HEADERS,
        "content-type": "image/png",
        "content-length": png.length,
        "cache-control": "no-store",
        "content-disposition": attachmentContentDisposition(cardDownloadFileName(name, exportId)),
    });
    res.end(png);
    return true;
}
/** A ModelDetailsError answered with its status (logged as an [ERROR] when it is the server's: `what` says what failed); another error thrown. */
function answerModelDetailsError(res: ServerResponse, error: unknown, what: string | null): void {
    if (!(error instanceof ModelDetailsError)) throw error;
    if (what !== null && error.status >= 500) console.error(`[ERROR] [ModelDetails] ${what}: ${error.message}`);
    json(res, error.status, { error: error.message });
}
// v0.8.15.156 (a card that does not fit the selected AI model is warned of when it is edited): the card's
// size against an AI model of the Character's own models.json (card-budget.ts). Nothing is written.
async function routeCardBudget(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const budgetId = decodeRouteId(req.url, "/card-budget");
    if (!(budgetId && req.method === "POST")) return false;
    if (!mutationAllowed(req, res)) return true;
    await sideRequest(req, res, budgetId, "card-budget", false, async () => {
        const body = await readJsonBody(req) as { model?: unknown; personality?: unknown; description?: unknown; values?: unknown; scenario?: unknown };
        const modelId = typeof body.model === "string" ? body.model.trim() : "";
        if (!modelId) { json(res, 400, { error: "model is required." }); return; }
        try {
            const details = readCharacterModelDetails(budgetId, modelId);
            json(res, 200, cardBudget({ personality: typeof body.personality === "string" ? body.personality : "", description: typeof body.description === "string" ? body.description : "", values: budgetValues(body.values), scenario: typeof body.scenario === "string" ? body.scenario : "" }, // T280
                { id: details.model, label: details.label, contextWindowTokens: details.fields.contextWindowTokens as number | undefined, maxTokens: details.fields.maxTokens as number | undefined }));
        } catch (error) { answerModelDetailsError(res, error, null); }
    });
    return true;
}
// v0.8.15.79: [Detailed settings] of the AI model (and of its Aux model): the settings of a model
// entry of the Character's own models.json, saved into the request it applies on its next start.
async function routeModelDetails(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const detailsId = decodeRouteId(req.url, "/model-details");
    if (!(detailsId && (req.method === "GET" || req.method === "PUT"))) return false;
    const modelId = searchParamsOf(req).get("model")?.trim() ?? "";
    if (!modelId) { json(res, 400, { error: "model is required." }); return true; }
    if (req.method === "PUT" && !mutationAllowed(req, res)) return true;
    await sideRequest(req, res, detailsId, "model-details", req.method === "PUT", async () => {
        try {
            if (req.method === "GET") { json(res, 200, readCharacterModelDetails(detailsId, modelId)); return; }
            const body = await readJsonBody(req) as { fields?: unknown };
            const saved = saveCharacterModelDetails(detailsId, modelId, body.fields as Record<string, unknown>);
            console.log(`[ModelDetails] the settings of ${modelId} were saved for ${detailsId}; the Character applies them to its models.json on its next start.`);
            json(res, 200, saved);
        } catch (error) { answerModelDetailsError(res, error, `the settings of ${modelId} of ${detailsId} could not be ${req.method === "GET" ? "read" : "saved"}`); }
    });
    return true;
}
// v0.8.18.11 (saved under a new name, a custom model beside the default; given to every Character; [Remove]): [Detailed settings]
// saved under another name makes a custom AI model from this Character's entry (as at its next start) — into IC-Source's
// models.json and, by request, to every Character (custom-model-files.ts); DELETE ?model= deletes one not in use.
async function routeCustomModels(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const customId = decodeRouteId(req.url, "/custom-models");
    if (!(customId && (req.method === "POST" || req.method === "DELETE"))) return false;
    if (!mutationAllowed(req, res)) return true;
    // v0.8.19.3: IC-Source and every Character's request, never this Character's own files: answered here, running or not.
    await sideRequest(req, res, customId, "custom-models", true, async () => {
        const characters: CustomModelCharacter[] = [];
        for (const character of listCharacters().characters) { try { characters.push({ name: character.name, dir: processTargetFor(character.id).directory, model: character.model }); } catch { /* not a folder of its own */ } }
        const sourceDir = characterSourceDir(INSTALL_ROOT);
        try {
            if (req.method === "DELETE") {
                const modelId = searchParamsOf(req).get("model")?.trim() ?? "";
                if (!modelId) { json(res, 400, { error: "model is required." }); return; }
                json(res, 200, deleteCustomModel({ sourceDir, characters, id: modelId })); return;
            }
            const body = await readJsonBody(req) as { base?: unknown; label?: unknown; fields?: unknown; embedding?: unknown };
            json(res, 200, createCustomModel({ sourceDir, characters, baseRaw: characterModelsView(customId), baseId: typeof body.base === "string" ? body.base.trim() : "", label: body.label, fields: body.fields, embedding: body.embedding }));
        } catch (error) { answerModelDetailsError(res, error, `the custom AI model could not be ${req.method === "DELETE" ? "deleted" : "made"}`); }
    });
    return true;
}
// v0.8.15.137 (the AI model details of HD and GE get the Embedding model too): the Embedding model of
// [Detailed settings] (character-embedding.ts; saved into the request the Character applies on its next start). [Check connection]
// is made through Akane Chat (its settings' check, through a running Character; nothing is written).
async function routeEmbedding(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const embeddingId = decodeRouteId(req.url, "/embedding");
    if (!(embeddingId && (req.method === "GET" || req.method === "PUT"))) return false;
    if (req.method === "PUT" && !mutationAllowed(req, res)) return true;
    await sideRequest(req, res, embeddingId, "embedding", req.method === "PUT", async () => {
        try {
            if (req.method === "GET") {
                // v0.8.15.139: of an AI model (?model=); the Embedding models are its attribute.
                const modelId = searchParamsOf(req, "http://127.0.0.1").get("model")?.trim() ?? "";
                if (!modelId) { json(res, 400, { error: "model is required." }); return; }
                json(res, 200, readCharacterEmbedding(embeddingId, modelId)); return;
            }
            const saved = saveCharacterEmbedding(embeddingId, await readJsonBody(req) as Record<string, unknown>);
            console.log(`[ModelDetails] the Embedding model was saved for ${embeddingId}; the Character applies it to its models.json on its next start.`);
            json(res, 200, saved);
        } catch (error) { answerModelDetailsError(res, error, `the Embedding model of ${embeddingId} could not be ${req.method === "GET" ? "read" : "saved"}`); }
    });
    return true;
}
async function routeEmbeddingCheck(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const embeddingCheckId = decodeRouteId(req.url, "/embedding/check");
    if (!(embeddingCheckId && req.method === "POST")) return false;
    if (!mutationAllowed(req, res)) return true;
    await sideRequest(req, res, embeddingCheckId, "embedding/check", false, async () => {
        const body = await readJsonBody(req) as Record<string, unknown>;
        try {
            // v0.8.15.138 (SA137-02): the Character being edited checks it when it runs (Akane Chat says through which one).
            const answer = await chatPost<Record<string, unknown>>("/api/admin/default-model/embedding/check", { ...body, prefer: processTargetFor(embeddingCheckId).instanceId }, 45_000);
            json(res, answer.status, answer.payload);
        } catch (error) {
            console.error(`[ModelDetails] the Embedding model could not be checked through Akane Chat: ${messageText(error)}`);
            json(res, 502, { error: `Akane Chat could not be reached: ${messageText(error)}` });
        }
    });
    return true;
}
// v0.8.15.174 (a local image server set up and checked in the AI model's details, as the other local LLMs
// are): the local image servers of [Detailed settings] (character-image-models.ts; saved into the request the Character applies
// on its next start). The check asks the server itself from here (image-server-choice.ts; nothing is written).
// v0.8.18.10: [Social networks and boards] (character-venues.ts): read, and set as the request the Character applies on
// its next start (an edit session). [Check connection] is not offered here (it needs the Character running).
// 0.9.55.6 (T54, R24: routeVenues was 17): the road read (venueRoad) and the request answered here (venueAnswer), as before.
type VenueRoad = { characterId: string; name: "venues" | "venues/kind" | "venues/kind/connect" | "venues/kind/check"; kind: string };
/** The venue road of a request: the list (GET .../venues), a venue's settings (PUT .../venues/<kind>), its connection or its try (POST .../connect, .../check); null: none of them. */
function venueRoad(req: IncomingMessage): VenueRoad | null {
    const venuesId = decodeRouteId(req.url, "/venues");
    if (venuesId && req.method === "GET") return { characterId: venuesId, name: "venues", kind: "" };
    // v0.8.19.3: a running Character keeps its venues itself (and is the only one that can try them: /check).
    const venueMatch = /^\/api\/admin\/characters\/([^/?]+)\/venues\/([a-z]+)(\/connect|\/check)?$/u.exec((req.url ?? "").split("?", 1)[0] ?? "");
    if (!venueMatch || req.method !== (venueMatch[3] ? "POST" : "PUT")) return null;
    const name = venueMatch[3] === "/connect" ? "venues/kind/connect" : venueMatch[3] === "/check" ? "venues/kind/check" : "venues/kind";
    return { characterId: decodeURIComponent(venueMatch[1]!), name, kind: venueMatch[2]! };
}
/** What Heaven's Door answers on a venue road while the Character is not running (sideRequest): the list, a save, or that only the Character tries a venue. */
async function venueAnswer(req: IncomingMessage, res: ServerResponse, { characterId, name, kind }: VenueRoad): Promise<void> {
    try {
        if (name === "venues") { json(res, 200, readCharacterVenues(characterId)); return; }
        if (name === "venues/kind/check") { json(res, 409, { error: "The settings of a venue are tried by the Character; start it first.", code: "not_running" }); return; }
        const body = await readJsonBody(req) as Record<string, unknown>;
        const saved = name === "venues/kind/connect" ? connectCharacterVenue(characterId, kind, body.connect) : saveCharacterVenue(characterId, kind, body);
        console.log(`[Venues] the venue settings of ${characterId} were saved; the Character applies them to its .env on its next start.`);
        json(res, 200, saved);
    } catch (error) {
        if (!(error instanceof VenueSettingsError)) throw error;
        json(res, error.status, { error: error.message, code: error.code });
    }
}
async function routeVenues(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const road = venueRoad(req);
    if (!road) return false;
    if (road.name !== "venues" && !mutationAllowed(req, res)) return true;
    await sideRequest(req, res, road.characterId, road.name, road.name !== "venues" && road.name !== "venues/kind/check", () => venueAnswer(req, res, road), road.kind);
    return true;
}
async function routeImageModels(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const imageModelsId = decodeRouteId(req.url, "/image-models");
    if (!(imageModelsId && (req.method === "GET" || req.method === "PUT"))) return false;
    if (req.method === "PUT" && !mutationAllowed(req, res)) return true;
    await sideRequest(req, res, imageModelsId, "image-models", req.method === "PUT", async () => {
        try {
            if (req.method === "GET") { json(res, 200, readCharacterImageModels(imageModelsId)); return; }
            const saved = saveCharacterImageModels(imageModelsId, await readJsonBody(req) as Record<string, unknown>);
            console.log(`[ModelDetails] the local image servers were saved for ${imageModelsId}; the Character applies them to its models.json on its next start.`);
            json(res, 200, saved);
        } catch (error) { answerModelDetailsError(res, error, `the local image servers of ${imageModelsId} could not be ${req.method === "GET" ? "read" : "saved"}`); }
    });
    return true;
}
// v0.8.15.176: the image models of [Detailed settings] (character-image-model.ts) and [Draw a test picture] — one picture with the
// Character's keys, without the LLM (nothing written). v0.8.18.11: the choice is the AI model's field (model-details); no PUT.
async function routeImageModel(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const imageModelId = decodeRouteId(req.url, "/image-model");
    if (!(imageModelId && req.method === "GET")) return false;
    await sideRequest(req, res, imageModelId, "image-model", false, () => {
        try { json(res, 200, readCharacterImageModel(imageModelId)); }
        catch (error) { answerModelDetailsError(res, error, `the image models of ${imageModelId} could not be read`); }
    });
    return true;
}
async function routeImageTest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const imageTestId = decodeRouteId(req.url, "/image-model/test");
    if (!(imageTestId && req.method === "POST")) return false;
    if (!mutationAllowed(req, res)) return true;
    await sideRequest(req, res, imageTestId, "image-model/test", false, async () => {
        try {
            const test = await testCharacterImageModel(imageTestId, await readJsonBody(req) as Record<string, unknown>, fetch, pictureCalls); // T189: a stopped Character's (a running one draws it itself)
            console.log(`[ModelDetails] a test picture by ${test.model} (${test.provider}) for ${imageTestId}: ${test.ok ? `${test.width}x${test.height} in ${test.seconds} s` : `failed: ${test.message}`}`);
            json(res, 200, { test });
        } catch (error) { answerModelDetailsError(res, error, null); }
    });
    return true;
}
async function routeImageCheck(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const imageCheckId = decodeRouteId(req.url, "/image-models/check");
    if (!(imageCheckId && req.method === "POST")) return false;
    if (!mutationAllowed(req, res)) return true;
    await sideRequest(req, res, imageCheckId, "image-models/check", false, async () => {
        const body = await readJsonBody(req) as Record<string, unknown>;
        json(res, 200, { check: await checkImageServer(String(body.baseUrl ?? "")) });
    });
    return true;
}
function routeDeleteRefused(req: IncomingMessage, res: ServerResponse): boolean {
    const characterId = decodeRouteId(req.url);
    if (!(characterId && req.method === "DELETE")) return false;
    json(res, 405, { error: "Character deletion is not handled by Heaven's Door. Character lifecycle changes belong to deployment tooling." });
    return true;
}
function routeApiNotFound(req: IncomingMessage, res: ServerResponse): boolean {
    if (!(req.url ?? "").startsWith("/api/")) return false;
    json(res, 404, { error: "Not found" });
    return true;
}

/** v0.8.19.81: the routes in the order they are tried (a page of the screens is served when none answers). */
const HD_ROUTES: readonly HdRoute[] = [
    routeHealth,
    (req, res) => migrationGuard.refuse(req, res), // v0.8.15.47: no change from a screen while D4C migrates
    routeUiTimeZone, // T330
    routeConfig, routeStopStyle, routeJurisdiction, routePersonas, routeBookWake, routeRevive, routeCompleteMemory, routeMemoryRecords, routeMemorySettle, routeConceptMap, routeGestalt, routeInterestTopics, routeRag, routeFork, routeCharacter,
    (req, res) => creationRoutes.handle(req, res, requestPath(req)), // v0.8.19.1: the adding of Characters (creation-routes.ts; the page /create/). "+ Create" opens that page.
    routeRecentErrors, routeChatProxy, routeUiHints, routeUiTheme, routeUiLocaleAuto, routeLocalSetup, routeUiLocale, routeShutdown, routeCharacterModels, routeCreateRefused,
    routeEditSession, routeImage, routeIcon, routeCardExport, routeCardBudget, routeModelDetails, routeCustomModels, routeEmbedding,
    routeEmbeddingCheck, routeVenues, routeImageModels, routeImageModel, routeImageTest, routeImageCheck, routeDeleteRefused, routeApiNotFound,
];

/**
 * v0.8.19.158 (a server without a screen ends after a while): ten minutes after the last page of Heaven's Door (its
 * Settings page, its editors, its page of the Characters) beat, it ends, unless a request is at work (a creation).
 */
const screens = createScreenPresence({ onScreenless: () => { console.log(`[${LOG_SCOPE}] no page for ten minutes: stopping.`); beginShutdown("no screen"); }, busy: () => activeRequestCount > 0 });
function refusedOrScreen(req: IncomingMessage, res: ServerResponse): boolean { return refuseForeignHost(req, res) || screens.answer(req, res); }
const server = createServer(async (req, res) => {
    if (refusedOrScreen(req, res)) return;
    // During shutdown no connection is kept alive, so a page that polls (to close itself) cannot hold the
    // process open; its next request finds the server gone.
    if (shutdownInProgress) res.setHeader("Connection", "close");
    requestStarted();
    const startedAt = Date.now();
    res.once("finish", () => {
        if (!requestPath(req).startsWith("/api/")) return;
        detailedDiagnostic(LOG_SCOPE, `${req.method ?? "?"} ${requestPath(req)} -> ${res.statusCode} (${Date.now() - startedAt}ms)`);
    });
    try {
        for (const route of HD_ROUTES) if (await route(req, res)) return;
        await serveStatic(req, res);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        detailedDiagnostic(LOG_SCOPE, `request failed: ${req.method ?? "?"} ${requestPath(req)}`, error);
        json(res, error instanceof CharacterOwnershipConflictError ? 409 : 400, { error: message });
    } finally {
        requestFinished();
    }
});

server.listen(PORT, listenHost(), () => {
    console.log(`[Heaven's Door] v${VERSION} listening on http://127.0.0.1:${PORT}`);
    // v0.8.22.18 (R10): from here a stored file that cannot be read is an error in the log when the error is made, whoever catches it
    // (stored-file.ts; a request that failed was answered 400 with the error, and said in the log only with the detailed logs on)
    sayStoredDataErrors((message) => console.error(`[Heaven's Door] ${message}`));
    // v0.8.13.8.4: temporary files left by writes cut off by a power cut or a forced end.
    for (const file of removeLeftoverTempFiles([path.resolve(thisDir, "..")])) console.log(`[Startup] removed a leftover temporary file: ${file}`);
    for (const name of removeUnfinishedForks(serviceSettings().paths.independentCharacters)) console.log(`[Startup] removed an unfinished fork: ${name}`);
    for (const name of creationRoutes.removeUnfinished()) console.log(`[Startup] removed an unfinished Character creation: ${name}`);
    detailedDiagnostic(LOG_SCOPE, `detailed logs enabled; Independent Character root: ${serviceSettings().paths.independentCharacters}`);
    openStartPage(); // v0.8.19.168: the start script's page, now that it has started
    void logInChatTimeZone(); // T330
});

function closeHttpServer(): Promise<void> {
    if (serverClosePromise) return serverClosePromise;
    serverClosePromise = new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
    });
    return serverClosePromise;
}

function beginShutdown(source: string): boolean {
    if (shutdownInProgress) return false;

    // Ordering is deliberate: block all future mutations before stopping HTTP acceptance.
    shutdownInProgress = true;
    stopDrawing(); // T200 (Q71-A): a test picture a local image server is drawing is given up
    console.log(`[Heaven's Door] ${source}; shutting down after ${activeRequestCount} active request(s) drain.`);

    const closePromise = closeHttpServer();
    const forceExitTimer = setTimeout(() => {
        console.error(`[Heaven's Door] shutdown drain timed out with ${activeRequestCount} active request(s); ownership is retained until process exit.`);
        process.exit(1);
    }, SHUTDOWN_DRAIN_TIMEOUT_MS);
    forceExitTimer.unref();

    shutdownPromise = (async () => {
        try {
            // Existing requests may finish Character Card writes while ownership is still held.
            await waitForRequestDrain();
            await memorySettle.stopAll(); // T169
            releaseAllCharacterEdits();
            server.closeAllConnections();
            await closePromise;
            clearTimeout(forceExitTimer);
            process.exit(0);
        } catch (error) {
            clearTimeout(forceExitTimer);
            console.error(`[Heaven's Door] shutdown failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
            process.exit(1);
        }
    })();
    void shutdownPromise;
    return true;
}

process.once("SIGINT", () => { beginShutdown("SIGINT"); });
process.once("SIGTERM", () => { beginShutdown("SIGTERM"); });
