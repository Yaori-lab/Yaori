import { existsSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ImageCallRecorder } from "./image-generation.ts";
import path from "node:path";
import { createCharacter, CreationError, loadedCardInfo, sourceProblems, ID_PATTERN, removeUnfinishedCreations, type CreationDeps } from "./creation.ts";
import { newCharacterOptions } from "./new-character-settings.ts";
import { creationBaseModels, creationEntries, creationModelDetails, ModelDetailsError } from "./creation-model-details.ts";
import { createCustomModel, deleteCustomModel, type CustomModelCharacter } from "./custom-model-files.ts"; // v0.8.18.11
import { withPendingEntries } from "./model-entry.ts";
import { StoredDataError } from "./stored-file.ts";
import { budgetValues, cardBudget } from "./card-budget.ts";
import { creationEmbedding } from "./creation-embedding.ts";
import { checkImageServer, creationImageModel, creationImageModelTest, creationImageServers, creationImageServersView } from "./creation-image.ts"; // v0.8.15.176
import { venueSettingsOffline } from "./venues/venue-values.ts"; // v0.8.18.10
import { CharacterApiError, CREATION_LEVELS, creationRefusal, levelOf } from "./character-api.ts"; // v0.8.19.2
import { readBody } from "./request-body.ts"; // v0.8.23.3.1 (T102): the one reader of Heaven's Door

/**
 * v0.8.19.1 (the reorganization of 2026-11-10: the settings, the adding of Characters and Heaven's Door become one system; the adding is a page of its own and the API keeps its names): the adding of new Characters, which was the program Gold Experience
 * (:8045, v0.8.10.17 to v0.8.19.0), is a part of Heaven's Door: one process, one port. Its screen is the page /create/
 * (public/create) and its API keeps the names it had, served here on Heaven's Door's port:
 *
 *   GET  /api/info                               the version, the language, Akane Chat's address and whether it answers
 *   GET  /api/new-character-options              the AI models and settings a new Character can start with
 *   GET  /api/new-character/venues               the places a new Character can join
 *   GET  /api/new-character/default-card.png     the default picture
 *   POST /api/card-budget, /api/model-details, /api/embedding, /api/embedding/check, /api/image-model,
 *        /api/image-model/test, /api/image-servers, /api/image-servers/check       the form's [Detailed settings] (nothing is written)
 *   POST / DELETE /api/custom-models             a custom AI model
 *   POST /api/characters?level=simple|full       creates the Character (Akane Chat registers and starts it); v0.8.19.2: `level`
 *   GET  /api/characters/<id>/status             whether Akane Chat sees the new Character connected
 *
 * It creates the new Character's folder from IC-Source and asks Akane Chat to register and start it; Akane Chat keeps the
 * registration itself. Akane Chat ("+ Add", the Concierge and the Butler) and D4C (the migrated Characters) call
 * POST /api/characters from their own processes (no Origin): those requests pass the migration guard, a screen's do not.
 */
export type CreationRouteContext = {
    version: string;
    /** Heaven's Door's own port (a new Character does not get it). */
    port: number;
    /** <root>/independent-characters, <root>/independent-character-source and Akane Chat's folder. */
    independentCharacters: string;
    independentCharacterSource: string;
    chatDir: string;
    /** The other servers' ports a new Character must not take; an unreadable setting is an error that names the file. */
    reservedPorts(): number[];
    chatUrl(): string;
    uiLocale(): Promise<string>;
    /** T330: the zone of all chats, asked from Akane Chat (time-zone.ts). */
    timeZone(): Promise<string>;
    isPortOpen(port: number): Promise<boolean>;
    json(res: ServerResponse, status: number, body: unknown): void;
    mutationAllowed(req: IncomingMessage, res: ServerResponse): boolean;
    /** T189: the recorder of a test picture (Heaven's Door's calls in AI Model Activity). */
    pictureCalls(): ImageCallRecorder;
};

// A creation request carries a Character Card PNG, a chosen picture, the form (with the card texts) and RAG documents. v0.8.22.109
// (T87; CLAUDE.md "no limit on sizes"): it is read whatever its size; until then it was at most the sum of the parts' limits (a
// card of 20 MB, a picture of 5 MB, 4 MiB for the form, the RAG documents), so card texts over about 4 MiB were refused.

/** The paths the creation API answers (the status of one Character is matched apart). */
export const CREATION_PATHS: readonly string[] = [
    "/api/info", "/api/new-character-options", "/api/new-character/venues", "/api/new-character/default-card.png", "/api/new-character/card-info", "/api/card-budget",
    "/api/model-details", "/api/custom-models", "/api/embedding", "/api/embedding/check", "/api/image-model", "/api/image-model/test",
    "/api/image-servers", "/api/image-servers/check", "/api/characters",
];
const STATUS_PATH = /^\/api\/characters\/([^/]+)\/status$/u;

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
    const value = JSON.parse((await readBody(req)).toString("utf8") || "{}") as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export type CreationRoutes = {
    /** Answers the request when it is one of the creation API's; returns whether it did. */
    handle(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean>;
    /** At startup: the folders of creations that were cut off (nothing is being created then). */
    removeUnfinished(): string[];
};

export function createCreationRoutes(context: CreationRouteContext): CreationRoutes {
    const { json, mutationAllowed, chatUrl } = context;
    const deps: CreationDeps = {
        paths: {
            independentCharacters: context.independentCharacters,
            independentCharacterSource: context.independentCharacterSource,
            chatRegistryFile: path.join(context.chatDir, "config", "independent-characters.json"),
            // asked for when a Character is created (as the fork does): a neighbour's unreadable setting is that request's error
            get reservedPorts() { return context.reservedPorts(); },
        },
        version: context.version,
        isPortOpen: context.isPortOpen,
        async chatRunning() {
            const url = chatUrl(); // an unreadable Akane Chat setting is an error, not "not running"
            try { return (await fetch(`${url}/api/info`, { signal: AbortSignal.timeout(3000) })).ok; } catch { return false; }
        },
        chatBaseUrl: () => chatUrl(),
        async chatUsers() {
            const response = await fetch(`${chatUrl()}/api/info`, { signal: AbortSignal.timeout(5000) });
            if (!response.ok) throw new Error(`Akane Chat info HTTP ${response.status}`);
            const info = await response.json() as { activeUserId?: unknown; users?: Array<{ id?: unknown; name?: unknown }> };
            const users = (Array.isArray(info.users) ? info.users : []).filter((user) => typeof user?.id === "string" && typeof user.name === "string").map((user) => ({ id: user.id as string, name: user.name as string }));
            if (typeof info.activeUserId !== "string") throw new Error("Akane Chat did not say which USER is active.");
            return { activeUserId: info.activeUserId, users };
        },
        async registerWithChat(instanceId) {
            const response = await fetch(`${chatUrl()}/api/admin/characters/register-new`, {
                method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instanceId }), signal: AbortSignal.timeout(30_000),
            });
            const payload = await response.json().catch(() => ({})) as { error?: string };
            if (!response.ok) {
                const message = payload.error ?? `HTTP ${response.status}`;
                throw new CreationError(response.status >= 400 && response.status < 500 ? 409 : 502, `Akane Chat could not register the Character: ${message}`, [{ code: "chatRefused", params: { message } }]);
            }
            return payload as Awaited<ReturnType<CreationDeps["registerWithChat"]>>;
        },
        async chatRegistration(instanceId) {
            const url = chatUrl();
            try {
                const response = await fetch(`${url}/api/admin/characters/restore/status`, {
                    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instanceId }), signal: AbortSignal.timeout(5000),
                });
                if (!response.ok) return null;
                return ((await response.json()) as { complete?: unknown }).complete === true;
            } catch { return null; }
        },
    };

    /** Whether Akane Chat sees the new Character connected (the page waits for this after a creation). */
    async function characterConnected(instanceId: string): Promise<boolean | null> {
        const url = chatUrl();
        try {
            const response = await fetch(`${url}/api/admin/config`, { signal: AbortSignal.timeout(5000) });
            if (!response.ok) return null;
            const config = await response.json() as { independentCharacters?: { instances?: Array<{ instanceId?: string; connected?: boolean }> } };
            return config.independentCharacters?.instances?.some((entry) => entry.instanceId === instanceId && entry.connected === true) ?? false;
        } catch { return null; }
    }

    /** The request's JSON body, or undefined when it was refused (the answer is sent). */
    async function bodyOf(req: IncomingMessage, res: ServerResponse): Promise<Record<string, unknown> | undefined> {
        try { return await readJsonBody(req); }
        catch (error) { json(res, 400, { error: error instanceof Error ? error.message : String(error) }); return undefined; }
    }
    /** Runs one answer; what the form's [Detailed settings] refuses is answered with its own status, and a stored file that cannot be read (IC-Source's, or a Character's) with 409, as the creation does (T336). */
    async function modelDetails(res: ServerResponse, answer: () => unknown | Promise<unknown>, status = 200): Promise<void> {
        try { json(res, status, await answer()); }
        catch (error) {
            if (error instanceof ModelDetailsError) { json(res, error.status, { error: error.message }); return; }
            if (error instanceof StoredDataError) { json(res, 409, { error: error.message }); return; }
            throw error;
        }
    }

    type Route = (req: IncomingMessage, res: ServerResponse, pathname: string) => void | Promise<void>;
    /** v0.8.19.207: a request that changes or checks something with a JSON body: this PC's page only, then its body (each refusal is answered). */
    const posted = (answer: (body: Record<string, unknown>, res: ServerResponse, pathname: string) => void | Promise<void>): Route => async (req, res, pathname) => {
        if (!mutationAllowed(req, res)) return;
        const body = await bodyOf(req, res); if (!body) return;
        await answer(body, res, pathname);
    };

    async function infoRoute(_req: IncomingMessage, res: ServerResponse): Promise<void> {
        json(res, 200, { version: context.version, uiLocale: await context.uiLocale(), timeZone: await context.timeZone(), chatRunning: await deps.chatRunning(), chatUrl: chatUrl() });
    }
    /** v0.8.18.10: the default picture, for [Export] of the form. */
    async function defaultCardRoute(_req: IncomingMessage, res: ServerResponse): Promise<void> {
        try {
            const png = await readFile(path.join(deps.paths.independentCharacterSource, "assets", "default-character.png"));
            res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store", "content-length": png.length }); res.end(png);
        } catch (error) { json(res, 500, { error: `IC-Source's default picture could not be read: ${error instanceof Error ? error.message : String(error)}` }); }
    }
    /** v0.8.10.18: the AI models a new Character can use now (and the default), for the creation form. */
    function optionsRoute(_req: IncomingMessage, res: ServerResponse): void {
        try { json(res, 200, newCharacterOptions(deps.paths)); }
        catch (error) { json(res, 409, { error: `IC-Source's config could not be read: ${error instanceof Error ? error.message : String(error)}`, problems: sourceProblems(error) }); }
    }
    /**
     * v0.8.15.156 (a card that does not fit the selected AI model is warned of when it is written): the card's
     * size against the chosen AI model of IC-Source's models.json, with the form's saved [Detailed settings] (card-budget.ts).
     */
    const cardBudgetRoute = posted((body, res) => modelDetails(res, () => {
        const { details } = creationModelDetails(deps.paths.independentCharacterSource, { model: body.model, entries: body.entries });
        const text = (value: unknown) => (typeof value === "string" ? value : "");
        return cardBudget({ personality: text(body.personality), description: text(body.description), values: budgetValues(body.values), scenario: text(body.scenario) }, // T339: the scenario counts, as in the editor
            { id: details.model, label: details.label, contextWindowTokens: details.fields.contextWindowTokens as number | undefined, maxTokens: details.fields.maxTokens as number | undefined });
    }));
    /** The Characters there are (their folders), for a custom AI model given to every Character. */
    function customModelCharacters(): CustomModelCharacter[] {
        const root = deps.paths.independentCharacters;
        return existsSync(root) ? readdirSync(root, { withFileTypes: true })
            .filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && existsSync(path.join(root, entry.name, "character-local.json")))
            .map((entry) => ({ name: entry.name, dir: path.join(root, entry.name) })) : [];
    }
    /**
     * v0.8.18.11 (saved under a new name, a custom model beside the default; given to every Character; [Remove]): the form's
     * [Detailed settings] saved under another name makes a custom AI model from IC-Source's entry with what the form keeps (`entries`,
     * `servers`) — into IC-Source's models.json (then offered to the form) and, by request, to every Character
     * (custom-model-files.ts); DELETE ?model= deletes one not in use.
     */
    async function customModelsRoute(req: IncomingMessage, res: ServerResponse): Promise<void> {
        if (!mutationAllowed(req, res)) return;
        const characters = customModelCharacters();
        if (req.method === "DELETE") {
            const model = new URL(req.url ?? "/", "http://127.0.0.1").searchParams.get("model")?.trim() ?? "";
            if (!model) { json(res, 400, { error: "model is required." }); return; }
            await modelDetails(res, () => deleteCustomModel({ sourceDir: deps.paths.independentCharacterSource, characters, id: model }));
            return;
        }
        const body = await bodyOf(req, res); if (!body) return;
        await modelDetails(res, () => {
            const entries = creationEntries(body.entries);
            const base = creationBaseModels(deps.paths.independentCharacterSource, creationImageServers(deps.paths, body.servers));
            return createCustomModel({ sourceDir: deps.paths.independentCharacterSource, characters, baseRaw: entries.length ? withPendingEntries(base, entries) : base,
                baseId: typeof body.base === "string" ? body.base.trim() : "", label: body.label, fields: body.fields, embedding: body.embedding });
        });
    }
    /** [Check connection] of the form's Embedding model, made through Akane Chat (its settings' check, through a running Character; nothing is written). */
    const embeddingCheckRoute = posted(async (body, res) => {
        try {
            const response = await fetch(`${deps.chatBaseUrl()}/api/admin/default-model/embedding/check`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(45_000) });
            json(res, response.status, await response.json().catch(() => ({ error: `HTTP ${response.status}` })));
        } catch (error) {
            console.error(`[Embedding] the Embedding model could not be checked through Akane Chat: ${error instanceof Error ? error.message : String(error)}`);
            json(res, 502, { error: `Akane Chat could not be reached: ${error instanceof Error ? error.message : String(error)}` });
        }
    });
    /** [Draw a test picture] with IC-Source's keys. */
    const imageModelTestRoute = posted((body, res) => modelDetails(res, async () => {
        const test = await creationImageModelTest(deps.paths, body, process.env, fetch, context.pictureCalls());
        console.log(`[ImageModel] a test picture by ${test.model} (${test.provider}): ${test.ok ? `${test.width}x${test.height} in ${test.seconds} s` : `failed: ${test.message}`}`);
        return { test };
    }));
    /** A new Character. */
    async function charactersRoute(req: IncomingMessage, res: ServerResponse): Promise<void> {
        if (!mutationAllowed(req, res)) return;
        // v0.8.19.2: ?level=simple|full says which form asks. The simple form names the Character, its type, its card and
        // its AI model; anything else in it is refused, not ignored.
        let level;
        try { level = levelOf(new URL(req.url ?? "/", "http://127.0.0.1").searchParams, CREATION_LEVELS); }
        catch (error) { if (error instanceof CharacterApiError) { json(res, error.status, error.answer()); return; } throw error; }
        const body = await bodyOf(req, res); if (!body) return;
        const refusal = creationRefusal(level, body);
        if (refusal) { json(res, refusal.status, refusal.answer()); return; }
        // T330: the day the new Character comes of age is counted in the zone of all chats, asked for this creation
        try { json(res, 201, await createCharacter(body, { ...deps, timeZone: await context.timeZone() }).then(({ directory: _directory, ...result }) => result)); }
        catch (error) {
            if (error instanceof CreationError) { json(res, error.status, { error: error.message, problems: error.problems }); return; }
            throw error;
        }
    }
    /** Whether Akane Chat sees a new Character connected (GET /api/characters/<ID>/status); false: the request is not that. */
    async function statusRoute(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
        const statusMatch = STATUS_PATH.exec(pathname);
        if (!statusMatch || req.method !== "GET") return false;
        let instanceId = "";
        try { instanceId = decodeURIComponent(statusMatch[1]!); } catch { /* invalid below */ }
        if (!ID_PATTERN.test(instanceId)) { json(res, 400, { error: "Invalid Character ID." }); return true; }
        json(res, 200, { instanceId, connected: await characterConnected(instanceId) });
        return true;
    }

    /**
     * v0.8.19.207 (the complexity, one of the top three; this was one function of 71): the creation API's requests, each by
     * its method and path. A request of these paths with another method is not one of them (the server answers it as any other).
     */
    const ROUTES = new Map<string, Route>([
        ["GET /api/info", infoRoute],
        // v0.8.18.10: [Social networks and boards] of the form: the places a new Character can join (none set yet); what is
        // typed goes with the creation (creation.ts venueEnvValues). And the default picture, for [Export] of the form.
        ["GET /api/new-character/venues", (_req, res) => json(res, 200, { venues: venueSettingsOffline({}, undefined) })],
        ["GET /api/new-character/default-card.png", defaultCardRoute],
        ["GET /api/new-character-options", optionsRoute],
        // v0.8.15.80: the form's [Detailed settings] — an entry of IC-Source's models.json with the settings the
        // form keeps, and a save checked against it. Nothing is written (the settings go with the creation).
        ["POST /api/card-budget", cardBudgetRoute],
        // T339: Card information of a card loaded into the form (the author's notes, the sources, the dates), read as the editor reads them; nothing is written.
        ["POST /api/new-character/card-info", posted((body, res) => {
            try { json(res, 200, { card: loadedCardInfo(body.card) }); }
            catch (error) { if (!(error instanceof CreationError)) throw error; json(res, error.status, { error: error.message }); }
        })],
        ["POST /api/model-details", posted((body, res) => modelDetails(res, () => creationModelDetails(deps.paths.independentCharacterSource, body, creationImageServers(deps.paths, body.servers))))], // v0.8.18.11: an entry may name a typed image server
        ["POST /api/custom-models", customModelsRoute],
        ["DELETE /api/custom-models", customModelsRoute],
        // v0.8.15.137 (the AI model details get the Embedding model too): the form's Embedding model
        // (creation-embedding.ts; nothing is written, the choice goes with the creation).
        ["POST /api/embedding", posted((body, res) => modelDetails(res, () => creationEmbedding(deps.paths, body)))],
        ["POST /api/embedding/check", embeddingCheckRoute],
        // v0.8.15.176: the image model and the local image servers of the form's [Detailed settings] (creation-image.ts; the form keeps
        // them and sends them with the creation; nothing is written here), and [Draw a test picture] with IC-Source's keys.
        ["POST /api/image-model", posted((body, res) => modelDetails(res, () => creationImageModel(deps.paths, body)))],
        ["POST /api/image-servers", posted((body, res) => modelDetails(res, () => creationImageServersView(deps.paths, body)))],
        ["POST /api/image-model/test", imageModelTestRoute],
        ["POST /api/image-servers/check", posted(async (body, res) => json(res, 200, { check: await checkImageServer(String(body.baseUrl ?? "")) }))],
        ["POST /api/characters", charactersRoute],
    ]);
    async function route(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
        const answer = ROUTES.get(`${req.method} ${pathname}`);
        if (!answer) return statusRoute(req, res, pathname);
        await answer(req, res, pathname);
        return true;
    }

    return {
        async handle(req, res, pathname) {
            if (!CREATION_PATHS.includes(pathname) && !STATUS_PATH.test(pathname)) return false;
            // What a step did not expect is this program's failure (500), as it was in Gold Experience; the reason is logged.
            try { return await route(req, res, pathname); }
            catch (error) {
                console.error(`[Creation] ${req.method} ${pathname}: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
                if (!res.headersSent) json(res, 500, { error: error instanceof Error ? error.message : String(error) }); else if (!res.writableEnded) res.end();
                return true;
            }
        },
        removeUnfinished: () => removeUnfinishedCreations(deps.paths.independentCharacters),
    };
}
