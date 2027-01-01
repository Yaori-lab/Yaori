import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
    llmCallTelemetryDailyTokens,
    recountLlmCallDailyTokens,
    llmCallTelemetryLastActivity,
    llmCallTelemetrySnapshot,
    type LlmCallPurpose,
    type LlmCallRecord,
} from "./llm-call-telemetry.ts";
import { ingestCallProgress, ingestExternalTelemetry, ingestIndependentCharacterHeartbeat, independentCharacterHeartbeatSnapshot } from "./external-telemetry.ts";
import { callBreathSnapshot } from "./call-breath.ts"; // T290
import { callHistorySnapshot } from "./call-history.ts"; // T288
import { appendLlmActivityDebugLog } from "./debug-log.ts";

import { llmActivitySettings, monitorOrigin } from "./service-settings.ts";
import { callLogMonth, isCallLogMonth, type CallLog } from "./call-log.ts";
import { CHAT_TIME_ZONE_ASK_MS, askChatTimeZone } from "./chat-clock.ts"; // T330
import { loadPriceBook, type PriceBook } from "./model-prices.ts";
import { servedPage, tasteAnswer, keptTasteAnswer, akaneChatUrl } from "./page-language.ts"; // v0.8.19.153: <html lang> in the UI language; T135: and the taste
import { browserHostName, isOwnOrigin, listenHost, refuseForeignHost } from "./loopback-host.ts";
import { MONITOR_ROOT, SECURITY_HEADERS, STATIC_FILES } from "./monitor-files.ts"; // v0.8.19.167: shared with standby.ts
import { createScreenPresence } from "./screen-presence.ts"; // v0.8.19.158
import { DEFAULT_MODEL_COLORS_FILE, ModelColors } from "./model-colors.ts"; // v0.8.19.59
import { sayStoredDataErrors } from "./stored-file.ts";
import { ingestReplyTiming, replyTimingsSnapshot } from "./reply-timings.ts";
import { storedRegistryOf } from "./registration-shape.ts"; // T185

/** Listen address from config/settings.json (validated strictly; loopback only). */
function monitorHost(): string { return llmActivitySettings().llmActivity.host; }
function monitorPort(): number { return llmActivitySettings().ports.llmActivity; }

export type LlmMonitorAxis = {
    id: string;
    label: string;
    purposes: readonly LlmCallPurpose[];
    /**
     * v0.8.19.228 (an axis whose calls use both the Character's main model and its auxModel: its meter in two, Main and Aux):
     * those of `purposes` the auxModel makes (the Character's AUX_MODEL_PURPOSES, model-router.ts); the others are the main
     * model's. Only on such axes.
     */
    auxPurposes?: readonly LlmCallPurpose[];
};

export const LLM_MONITOR_AXES: readonly LlmMonitorAxis[] = [
    { id: "conversation", label: "Conversation", purposes: ["speech", "speech_intent", "deliberate_recall", "deliberate_look", "deliberate_open", "guide_sections", "deliberation_voice", "inner_talk_translation", "ui_translation"],
        auxPurposes: ["speech_intent", "deliberate_recall", "deliberate_open", "guide_sections", "inner_talk_translation"] }, // T188: ui_translation (Akane Chat's, by the default AI model) // v0.8.20.6: deliberate_look is the speaking model's (Main) // v0.8.19.228 // v0.8.19.135: inner_talk_translation // v0.8.19.7 deliberate_recall, v0.8.19.61 deliberate_look, v0.8.19.109 deliberate_open
    { id: "interest", label: "Active Context", purposes: ["active_context"] },
    { id: "medium", label: "Recent Episodic", purposes: ["recent_episodic"] },
    { id: "long", label: "Long-Term Memory", purposes: ["long_memory_extract", "recall_firing"] }, // v0.8.19.230: recall_firing
    {
        id: "research",
        label: "Autonomous Research",
        purposes: [
            "semantic_revalidation",
            "semantic_interpretation",
            "autonomous_research",
            "research_discovery",
            "semantic_extract",
            "research_interest",
        ],
        auxPurposes: ["semantic_revalidation", "research_discovery", "semantic_extract", "research_interest"], // v0.8.19.228
    },
    {
        id: "vector",
        label: "Memory Embedding",
        purposes: [
            "long_memory_document_embedding",
            "long_memory_query_embedding",
            "long_memory_recall_query_embedding",
            "semantic_knowledge_document_embedding",
            "semantic_recall_query_embedding",
            "semantic_knowledge_recall_query_embedding",
            "rag_document_embedding",
            "rag_query_embedding",
            "picture_document_embedding", // T160
            "picture_query_embedding", // T161
            "embedding_check", // T188
        ],
    },
    // v0.8.15.175: the image model's calls (image-generation.ts), as their own column.
    { id: "image", label: "Image Generation", purposes: ["image_generation"] },
] as const;

let monitorServer: Server | null = null;

export type LlmMonitorShutdownSource = "HTTP API" | "no screen"; // v0.8.19.158: no page for ten minutes (screen-presence.ts)
export type LlmMonitorServerOptions = {
    // v0.8.19.167: standby: the Launcher's stop of everything (?standby=1) leaves standby.ts on this port
    onShutdownRequest?: (source: LlmMonitorShutdownSource, standby?: boolean) => void;
    /** v0.8.15.123: the call log (call-log.ts) behind the monthly usage; without it, those endpoints answer 404. */
    callLog?: CallLog;
    /** v0.8.19.53: the prices of the usage CSV's paygCostUsd, read for each download (default: IC-Source's models.json). */
    prices?: () => PriceBook;
    /** v0.8.19.59: where the chosen model colors are kept (default: data/model-colors.json). */
    modelColorsFile?: string;
    /** T185: Akane Chat's registration of the Characters (default: akane-chat/config/independent-characters.json beside this server). */
    characterRegistryFile?: string;
    /** T275: asks what may be on this server's address (its own standby) to leave it, while the address is in use at the start. */
    freeAddress?: () => Promise<unknown>;
    /** T275: how long an address in use is tried again (default: ADDRESS_WAIT_MS). */
    addressWaitMs?: number;
};
/**
 * T275 (after an update AI Model Activity ended with EADDRINUSE): its standby may take the address, or answer, only after it was
 * asked to end (a PC busy with an update): the address is asked for again this long before it counts as another program's.
 */
const ADDRESS_WAIT_MS = 30_000;
const ADDRESS_RETRY_MS = 250;

/** v0.8.15.123: the screen's axis of a purpose ("Other" when it is on none), for the monthly usage CSV. */
export function axisOfPurpose(purpose: string): string {
    return LLM_MONITOR_AXES.find((axis) => (axis.purposes as readonly string[]).includes(purpose))?.label ?? "Other";
}

function json(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, {
        ...SECURITY_HEADERS,
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
    });
    res.end(JSON.stringify(body));
}

function parseRecentLimit(req: IncomingMessage): number {
    try {
        const url = new URL(req.url ?? "/api/state", monitorOrigin());
        const value = Number(url.searchParams.get("recent") ?? "500");
        if (!Number.isFinite(value)) return 500;
        return Math.max(0, Math.min(1000, Math.trunc(value)));
    } catch {
        return 500;
    }
}

function isAllowedBrowserOrigin(req: IncomingMessage): boolean { return isOwnOrigin(req.headers.origin, monitorPort()); } // T192: this PC's LAN addresses too, while served

function mutationAllowed(req: IncomingMessage, res: ServerResponse): boolean {
    if (!isAllowedBrowserOrigin(req)) {
        json(res, 403, { error: "Cross-origin request denied" });
        return false;
    }
    return true;
}

function recordsForMetadata(records: { active: LlmCallRecord[]; recent: LlmCallRecord[] }): LlmCallRecord[] {
    return [...records.active, ...records.recent];
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
    const contentType = String(req.headers["content-type"] ?? "").toLowerCase();
    if (!contentType.startsWith("application/json")) {
        const error = new Error("Content-Type must be application/json");
        (error as Error & { statusCode?: number }).statusCode = 415;
        throw error;
    }
    // v0.8.23.3 (T102; CLAUDE.md "no limit on sizes"): whatever its size (it was refused past 64 KiB)
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    try {
        return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
        const error = new Error("Invalid JSON");
        (error as Error & { statusCode?: number }).statusCode = 400;
        throw error;
    }
}

/** The snapshot without the running calls of the given Characters (they are not dropped from the record). */
function withoutCallsOf<T extends { active: LlmCallRecord[] }>(snapshot: T, characterIds: ReadonlySet<string>): T {
    if (!characterIds.size) return snapshot;
    return { ...snapshot, active: snapshot.active.filter((record) => !record.characterId || !characterIds.has(record.characterId)) };
}

/** v0.8.19.148: when this LLM Activity started (namesSettled). */
const MONITOR_STARTED_AT = Date.now();
/** T185: Akane Chat's registration beside this server (servers/akane-chat, install-layout), as page-language.ts finds its settings. */
const AKANE_CHAT_REGISTRY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "akane-chat", "config", "independent-characters.json");
let startedCharacters: ReadonlySet<string> | null = null;
/**
 * T185 (with a BANned Character recorded today the lamp stayed red for the whole time-out, every time): the Characters that are
 * started, Akane Chat's registration (`instances`; a BANned one is set aside in `banned` and not started, launcher.js). Read once,
 * when this server is made: a registration that cannot be read stops the start, with the file's name (R10).
 */
export function readStartedCharacters(file: string = AKANE_CHAT_REGISTRY): ReadonlySet<string> {
    startedCharacters = new Set(storedRegistryOf(file).instances.map((entry) => entry.instanceId));
    return startedCharacters;
}
/**
 * v0.8.19.148 (the lamp red right after it is on, green once the Characters' names are all there): whether the names
 * are all there, or a heartbeat's time-out has passed since LLM Activity started. T185: the names waited for are those of the
 * started Characters (each from its own heartbeat), not those of every ID shown: another ID (a BANned Character, the pictures of
 * Akane Chat or of an image partner, which beat only while they draw) sends no name until it runs. No started Character: none waited for.
 */
export function namesSettled(named: ReadonlySet<string>, started: ReadonlySet<string>, upMs: number, waitMs: number): boolean {
    return upMs >= waitMs || [...started].every((id) => named.has(id));
}
function namesSettledNow(independentCharacters: ReadonlyArray<{ characterId: string; characterName: string | null }>): boolean {
    const named = new Set(independentCharacters.filter((character) => character.characterName !== null).map((character) => character.characterId));
    return namesSettled(named, startedCharacters ?? readStartedCharacters(), Date.now() - MONITOR_STARTED_AT, llmActivitySettings().llmActivity.heartbeatTimeoutMs);
}

type DayCell = { purpose: string; modelId: string; inputTokens: number; outputTokens: number; calls?: number };
type PurposesDay = { total: number; calls: number; models: Array<{ modelId: string; tokens: number; calls: number }> };
/**
 * v0.8.15.125 / v0.8.19.15: today's tokens and calls of some purposes of a Character, by model (a model with calls and no tokens
 * is listed: the screen draws it by its calls). v0.8.19.228: a function of its own (was inline), for an axis and its halves.
 */
function purposesDay(cells: readonly DayCell[], purposes: readonly string[]): PurposesDay {
    const models = new Map<string, { tokens: number; calls: number }>();
    for (const cell of cells) {
        if (!purposes.includes(cell.purpose)) continue;
        const current = models.get(cell.modelId) ?? { tokens: 0, calls: 0 };
        current.tokens += cell.inputTokens + cell.outputTokens; current.calls += cell.calls ?? 0;
        models.set(cell.modelId, current);
    }
    const list = [...models.entries()].map(([modelId, value]) => ({ modelId, tokens: value.tokens, calls: value.calls })).filter((item) => item.tokens > 0 || item.calls > 0).sort((a, b) => b.tokens - a.tokens || b.calls - a.calls || a.modelId.localeCompare(b.modelId));
    return { total: list.reduce((sum, item) => sum + item.tokens, 0), calls: list.reduce((sum, item) => sum + item.calls, 0), models: list };
}
/** An axis's day; v0.8.19.228: with its Main and Aux halves when its calls use both the main model and the auxModel. */
export function axisDay(cells: readonly DayCell[], axis: LlmMonitorAxis): PurposesDay & { main?: PurposesDay; aux?: PurposesDay } {
    const day = purposesDay(cells, axis.purposes);
    if (!axis.auxPurposes) return day;
    const aux = axis.auxPurposes;
    return { ...day, main: purposesDay(cells, axis.purposes.filter((purpose) => !aux.includes(purpose))), aux: purposesDay(cells, aux) };
}

type DailyTokens = ReturnType<typeof llmCallTelemetryDailyTokens>;
type Heartbeats = ReturnType<typeof independentCharacterHeartbeatSnapshot>;
/** v0.8.19.228 (the state's Character row split by its roles, its axes' days now in two halves): a Character's tokens and calls of today. */
function characterDayTotals(id: string, dailyTokens: DailyTokens) {
    const input = dailyTokens.characters[id]?.inputTokens ?? 0, output = dailyTokens.characters[id]?.outputTokens ?? 0;
    return {
        inputTokensDay: input,
        outputTokensDay: output,
        totalTokensDay: input + output,
        // v0.8.19.69 (a drawing model's Character showed 0): today's calls of every purpose, also those without tokens
        callsDay: (dailyTokens.cells[id] ?? []).reduce((total, cell) => total + (cell.calls ?? 0), 0),
    };
}
/** v0.8.19.228: a Character's row of the state (was inline in llmMonitorStatePayload). */
function characterRow(id: string, dailyTokens: DailyTokens, independentCharacters: Heartbeats, lastActivity: Record<string, number>) {
    const heartbeat = independentCharacters.find((character) => character.characterId === id);
    return {
        id,
        // Display name comes from the Character's own heartbeat (characterName); the ID is the fallback.
        name: heartbeat?.characterName ?? id,
        ...characterDayTotals(id, dailyTokens),
        // v0.8.15.125 (Tokens today shows today's totals as an equalizer; Most recent stays as it is): today's
        // tokens of each axis, by model, for the equalizer of the "Tokens today" order.
        // v0.8.19.15 (Embedding and Image Generation were not shown in Tokens today, but in Most recent): the calls too,
        // since those calls often report no tokens; a model with calls and no tokens is listed (the screen draws it by its calls).
        // v0.8.19.228: an axis in two has its Main and Aux halves too (axisDay)
        axesDay: Object.fromEntries(LLM_MONITOR_AXES.map((axis) => [axis.id, axisDay(dailyTokens.cells[id] ?? [], axis)])),
        // v0.8.11.3: latest LLM call start/finish (epoch ms) for the "most recent" row order; null when none seen.
        lastActivityAt: lastActivity[id] ?? null,
        independentCharacter: heartbeat ?? null,
    };
}

export function llmMonitorStatePayload(recentLimit: number): unknown {
    const dailyTokens = llmCallTelemetryDailyTokens();
    const independentCharacters = independentCharacterHeartbeatSnapshot();
    // v0.8.15.8: a Character whose heartbeat stopped (its process is gone, e.g. stopped during a call) is not shown as
    // running any call. Its calls stay recorded, so an end that still arrives (a late heartbeat) is counted as before.
    const offline = new Set(independentCharacters.filter((character) => !character.online).map((character) => character.characterId));
    const telemetry = withoutCallsOf(llmCallTelemetrySnapshot(recentLimit), offline);
    const records = recordsForMetadata(telemetry);
    const lastActivity = llmCallTelemetryLastActivity();

    const characterIds = [...new Set([
        ...Object.keys(dailyTokens.characters),
        ...records.map((record) => record.characterId).filter((id): id is string => typeof id === "string" && id.length > 0),
        ...independentCharacters.map((character) => character.characterId),
    ])];
    const modelMap = new Map<string, { id: string; label: string; provider: string }>();
    for (const record of records) {
        if (!modelMap.has(record.modelId)) {
            modelMap.set(record.modelId, { id: record.modelId, label: record.modelId, provider: record.provider });
        }
    }

    return {
        generatedAt: Date.now(),
        monitor: {
            host: monitorHost(),
            port: monitorPort(),
            axes: LLM_MONITOR_AXES.map((axis) => ({
                ...axis,
                tokensDay: axis.purposes.reduce((total, purpose) => {
                    const usage = dailyTokens.purposes[purpose];
                    return total + usage.inputTokens + usage.outputTokens;
                }, 0),
                // v0.8.19.28 (the header's Token/day was 0 except Conversation though much was used): today's calls of the
                // axis, shown when no tokens were reported (a local server often reports none)
                callsDay: axis.purposes.reduce((total, purpose) => total + (dailyTokens.purposeCalls?.[purpose] ?? 0), 0),
            })),
            dailyTokenWindow: {
                operationalDate: dailyTokens.operationalDate,
                timeZone: dailyTokens.timeZone,
                boundaryHour: dailyTokens.boundaryHour,
                startedAt: dailyTokens.startedAt,
                endsAt: dailyTokens.endsAt,
            },
        },
        characters: characterIds.map((id) => characterRow(id, dailyTokens, independentCharacters, lastActivity)).sort((a, b) => b.totalTokensDay - a.totalTokensDay || a.id.localeCompare(b.id)),
        independentCharacters,
        namesSettled: namesSettledNow(independentCharacters), // v0.8.19.148: the lamp's green
        models: [...modelMap.values()],
        telemetry,
        replyTimings: replyTimingsSnapshot(), // T122
        // T288: the tokens per second of the last minute and per minute of the last hour, by Character, axis, half and model
        history: callHistorySnapshot(LLM_MONITOR_AXES, new Set(telemetry.active.map((record) => record.callId))),
        // T290: the 2030s taste's breath of the calls shown (call-breath.ts): the input by where its prompt's parts come from, its first output, its Web searches
        breath: callBreathSnapshot([...telemetry.active, ...telemetry.recent].map((record) => record.callId)),
    };
}

/** v0.8.19.153: the page in the UI language (<html lang>; its words stay English), T135: in its taste; the other files as they are. */
async function staticBody(file: string, acceptLanguage: string): Promise<Buffer> {
    const body = await readFile(path.join(MONITOR_ROOT, file));
    return file === "index.html" ? servedPage(body, acceptLanguage) : body;
}

/** v0.8.19.153: the request's Accept-Language ("*" when it has none). */
function acceptLanguageOf(req: IncomingMessage): string { return String(req.headers["accept-language"] ?? "*"); }

async function serveStatic(pathname: string, res: ServerResponse, acceptLanguage: string): Promise<void> {
    const entry = STATIC_FILES.get(pathname);
    if (!entry) {
        json(res, 404, { error: "Not found" });
        return;
    }
    try {
        const body = await staticBody(entry.file, acceptLanguage);
        res.writeHead(200, {
            ...SECURITY_HEADERS,
            "content-type": entry.contentType,
            "cache-control": "no-store",
        });
        res.end(body);
    } catch (error) {
        json(res, 500, { error: error instanceof Error ? error.message : String(error) });
    }
}

/** v0.8.20.17 (the request handler, 31, in units of meaning): what the Characters send (POST /api/telemetry, /api/heartbeat). True when the path was one of them. */
async function answerIngest(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    if (url.pathname === "/api/telemetry") {
        if (req.method !== "POST") {
            json(res, 405, { error: "Method not allowed" });
            return true;
        }
        const result = ingestExternalTelemetry(await readJsonBody(req));
        await appendLlmActivityDebugLog("telemetry", result.payload, { duplicate: result.duplicate });
        json(res, 202, { ok: true, duplicate: result.duplicate });
        return true;
    }
    if (url.pathname === "/api/call-progress") { // T288: a running call's estimate, for the graph of the last minute only
        if (req.method !== "POST") {
            json(res, 405, { error: "Method not allowed" });
            return true;
        }
        json(res, 202, { ok: true, taken: ingestCallProgress(await readJsonBody(req)) });
        return true;
    }
    if (url.pathname === "/api/reply-timing") { // T122: a wake's timing (reply-timings.ts)
        if (req.method !== "POST") {
            json(res, 405, { error: "Method not allowed" });
            return true;
        }
        ingestReplyTiming(await readJsonBody(req));
        json(res, 202, { ok: true });
        return true;
    }
    if (url.pathname === "/api/heartbeat") {
        if (req.method !== "POST") {
            json(res, 405, { error: "Method not allowed" });
            return true;
        }
        const payload = ingestIndependentCharacterHeartbeat(await readJsonBody(req));
        await appendLlmActivityDebugLog("heartbeat", payload);
        json(res, 202, { ok: true });
        return true;
    }
    return false;
}
/** POST /api/admin/shutdown (the Launcher's stop, the POWER icon). True when the path was it. */
function answerShutdown(req: IncomingMessage, res: ServerResponse, url: URL, options: LlmMonitorServerOptions): boolean {
    if (url.pathname === "/api/admin/shutdown") {
        if (req.method !== "POST") {
            json(res, 405, { error: "Method not allowed" });
            return true;
        }
        if (!mutationAllowed(req, res)) return true;
        // v0.8.13.34: the Launcher names the process it means to stop (from its lock); any other process on this port refuses.
        if (req.headers["x-yaori-target-pid"] !== undefined && req.headers["x-yaori-target-pid"] !== String(process.pid)) { json(res, 409, { error: "This is not the process the shutdown was meant for.", code: "not_target" }); return true; }
        if (!options.onShutdownRequest) {
            json(res, 503, { error: "Shutdown control is unavailable" });
            return true;
        }
        json(res, 202, { ok: true });
        setImmediate(() => options.onShutdownRequest?.("HTTP API", url.searchParams.get("standby") === "1"));
        return true;
    }
    return false;
}
/** PUT /api/model-colors. True when the path was it. */
async function answerModelColors(req: IncomingMessage, res: ServerResponse, url: URL, modelColors: ModelColors): Promise<boolean> {
    // v0.8.19.59 (two models had the same color): a model's color, chosen on the screen ([Model colors]).
    if (url.pathname === "/api/model-colors") {
        if (req.method !== "PUT") { json(res, 405, { error: "Method not allowed" }); return true; }
        if (!mutationAllowed(req, res)) return true;
        try { json(res, 200, { modelColors: modelColors.set(await readJsonBody(req)) }); }
        catch (error) { json(res, 400, { error: error instanceof Error ? error.message : String(error) }); }
        return true;
    }
    return false;
}
/** T319: PUT /api/taste (the page's pull-down): kept by Akane Chat, as Settings keeps it (this page's own address only: a phone on the LAN too, T192). True when it was it. */
async function answerTasteChosen(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    if (url.pathname !== "/api/taste" || req.method !== "PUT") return false;
    if (mutationAllowed(req, res)) json(res, ...(await keptTasteAnswer(await readJsonBody(req))));
    return true;
}
/** GET /api/usage/months and /api/usage.csv. True when the path was one of them. */
function answerUsage(res: ServerResponse, url: URL, options: LlmMonitorServerOptions): boolean {
    // v0.8.15.123 (totals per month, downloadable as a CSV file): the months logged, and a
    // month's usage as a CSV file.
    if (url.pathname === "/api/usage/months" || url.pathname === "/api/usage.csv") {
        const callLog = options.callLog;
        if (!callLog) { json(res, 404, { error: "Not found" }); return true; }
        if (url.pathname === "/api/usage/months") { json(res, 200, { current: callLogMonth(Date.now()), months: callLog.months() }); return true; }
        const month = url.searchParams.get("month") ?? "";
        if (!isCallLogMonth(month)) { json(res, 400, { error: "month must be YYYY-MM" }); return true; }
        // v0.8.20.17: the file's text first, the headers after: what cannot be read (the prices, a file of the log) is this request's error
        const body = callLog.usageCsv(month, axisOfPurpose, (options.prices ?? loadPriceBook)()); // v0.8.19.53: and the cost as pay-as-you-go
        res.writeHead(200, {
            ...SECURITY_HEADERS,
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": `attachment; filename="llm-activity-usage-${month}.csv"`,
            "cache-control": "no-store",
        });
        res.end(body);
        return true;
    }
    return false;
}
/**
 * T330: the time zone follows the chat window's globe while a page is shown: Akane Chat is asked again when the state is asked
 * for and the last asking is CHAT_TIME_ZONE_ASK_MS old (R16: not for every state, never for a call); the state does not wait for
 * the answer. When the time zone changed, today's totals are counted again from the call log, as at start. Never throws.
 */
async function followChatTimeZone(callLog: CallLog | undefined): Promise<void> {
    try {
        if (await askChatTimeZone(CHAT_TIME_ZONE_ASK_MS) && callLog) recountLlmCallDailyTokens(callLog.rowsAroundToday());
    } catch (error) {
        console.error(`[ERROR] [AI Model Activity] today's totals could not be counted again in the new time zone: ${error instanceof Error ? error.message : String(error)}`);
    }
}
/** The GET requests: the state, the usage, the page's files. */
async function answerGet(req: IncomingMessage, res: ServerResponse, url: URL, options: LlmMonitorServerOptions, modelColors: ModelColors): Promise<void> {
    if (url.pathname === "/api/state") {
        void followChatTimeZone(options.callLog); // T330
        // v0.8.19.59: and the chosen colors; v0.8.19.160: and Akane Chat's address (the POWER icon asks it, also while this server is down)
        json(res, 200, { ...(llmMonitorStatePayload(parseRecentLimit(req)) as Record<string, unknown>), modelColors: modelColors.all(), akaneChatUrl: akaneChatUrl().replace("//127.0.0.1:", `//${browserHostName(req)}:`) }); // T192: at the host the page reached this server by
        return;
    }
    if (answerUsage(res, url, options)) return;
    if (url.pathname === "/api/taste") { json(res, ...(await tasteAnswer())); return; } // T135: the page asks again when it comes back to the front
    if (url.pathname === "/favicon.ico") {
        res.writeHead(204, { ...SECURITY_HEADERS, "cache-control": "no-store" });
        res.end();
        return;
    }
    await serveStatic(url.pathname, res, acceptLanguageOf(req)); // v0.8.19.153: the page's language
}
export function createLlmMonitorServer(options: LlmMonitorServerOptions = {}): Server {
    const modelColors = new ModelColors(options.modelColorsFile ?? DEFAULT_MODEL_COLORS_FILE); // v0.8.19.59
    // v0.8.20.17 (R10): what every answer of /api/state reads is read here first: a file of colors or settings of Akane Chat that
    // cannot be read stop the start, with the file's name (the page would only have stood still).
    modelColors.all();
    akaneChatUrl();
    readStartedCharacters(options.characterRegistryFile); // T185
    // v0.8.19.158 (a server without a screen ends after a while): ten minutes after the last page, it asks to end
    const screens = createScreenPresence({ onScreenless: () => { console.log("[AI Model Activity] no page for ten minutes."); options.onShutdownRequest?.("no screen"); } });
    const refusedOrScreen = (req: IncomingMessage, res: ServerResponse) => refuseForeignHost(req, res) || screens.answer(req, res);
    const server = createServer(async (req, res) => {
        if (refusedOrScreen(req, res)) return;
        try {
            const url = new URL(req.url ?? "/", monitorOrigin());
            if (await answerIngest(req, res, url) || answerShutdown(req, res, url, options) || await answerModelColors(req, res, url, modelColors) || await answerTasteChosen(req, res, url)) return;
            if (req.method !== "GET") {
                json(res, 405, { error: "Method not allowed" });
                return;
            }
            await answerGet(req, res, url, options, modelColors);
        } catch (error) {
            const statusCode = (error as Error & { statusCode?: number }).statusCode;
            json(res, statusCode ?? 400, { error: error instanceof Error ? error.message : String(error) });
        }
    });
    server.once("close", () => screens.close());
    return server;
}

export function startLlmMonitorServer(options: LlmMonitorServerOptions = {}): Promise<boolean> {
    if (monitorServer?.listening) return Promise.resolve(true);
    const server = createLlmMonitorServer(options);
    monitorServer = server;
    return new Promise<boolean>((resolve) => {
        let startupSettled = false;
        const until = Date.now() + (options.addressWaitMs ?? ADDRESS_WAIT_MS);
        const listen = () => { server.listen(monitorPort(), listenHost(monitorHost())); }; // T192: every address while the LAN addresses are served
        server.on("error", (error) => {
            const code = (error as NodeJS.ErrnoException).code;
            if (!startupSettled && code === "EADDRINUSE" && options.freeAddress && Date.now() < until) {
                setTimeout(() => { void options.freeAddress!().catch(() => undefined).then(listen); }, ADDRESS_RETRY_MS);
                return;
            }
            if (!startupSettled) {
                startupSettled = true;
                monitorServer = null;
                console.error(`[AI Model Activity] startup failed on ${monitorOrigin()}/ (${code ?? "ERROR"}): ${error.message}`);
                resolve(false);
                return;
            }
            console.error(`[AI Model Activity] server error (${code ?? "ERROR"}): ${error.message}`);
        });
        server.once("listening", () => {
            startupSettled = true;
            console.log(`[AI Model Activity] URL: ${monitorOrigin()}/`);
            // v0.8.22.17 (R10): from here a stored file that cannot be read is said in the log when the error is made (stored-file.ts; until then each reader said it through readOrLog)
            sayStoredDataErrors((message) => console.error(`[AI Model Activity] ${message}`));
            resolve(true);
        });
        listen();
    });
}

export function closeLlmMonitorServer(): Promise<void> {
    const server = monitorServer;
    monitorServer = null;
    if (!server?.listening) return Promise.resolve();
    return new Promise<void>((resolve) => {
        // T275: a connection that comes free after the close (an answer on its way) is ended too, not kept by a page that asks again on it
        const freed = setInterval(() => server.closeIdleConnections(), 100);
        server.close(() => { clearInterval(freed); resolve(); });
    });
}
