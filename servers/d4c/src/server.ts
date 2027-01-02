import { createReadStream, existsSync } from "node:fs";
import { openStartPage } from "./open-start-page.ts"; // v0.8.19.168
import { pipeline } from "node:stream";
import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Yaori, YaoriError, NeighbourSettingsError, d4cTimeZone } from "./yaori.ts";
import { checkPreconditions, JobError, loadJob, newJob, releaseGoldExperience, runMigration, saveJob, type Job, type JobContext } from "./job.ts";
import { Ledger } from "./ledger.ts";
import { buildPlan, resolveSelections, type YaoriState, type PlanPublic, type Selections } from "./plan.ts";
import { probeSakanaKey } from "./sakana-probe.ts";
import { D4C_INSTALL_ROOT, serviceSettings, setServiceUiLocale, supportedUiLocales } from "./service-settings.ts";
import { uiLanguageAnswer } from "./ui-languages.ts";
import { saveSharedAutoUiLocale, sharedUiLocale, sharedUiLocaleState, sharedUiTheme } from "./shared-ui-locale.ts";
import { changedFiles, SourceError, sillyTavernSource } from "./sillytavern.ts";
import { risuAiSource } from "./risuai.ts";
import type { MigrationSource, SourceSnapshot } from "./source.ts";
import { removeLeftoverTempFiles } from "./durable-file.ts";
import { refuseForeignHost } from "./loopback-host.ts";
import { createScreenPresence } from "./screen-presence.ts"; // v0.8.19.158
import { FolderDialogError, pickFolder } from "./folder-dialog.ts";
import { holdInstanceLockOrEnd } from "./instance-lock.ts";
import { sayStoredDataErrors, sayUnlessSaid } from "./stored-file.ts";
// v0.8.15.175 (a report: a download over IPv6 ran at a fraction of IPv4's speed, and Node takes IPv6 first when a
// name has both): every program of Yaori connects over IPv4 first (the cloud APIs, Hugging Face, Misskey ...); IPv6
// is still used when a name has no IPv4 address. Set before the first request; the same line is in each server.ts.
import { setDefaultResultOrder } from "node:dns";
setDefaultResultOrder("ipv4first");

// v0.8.13.34: one running copy (instance-lock.ts); a second start ends here, before anything is opened.
await holdInstanceLockOrEnd("D4C");
/** This screen's own language for one request: the UI languages (with the ones the user added) read once for it, also by a save (T164, R16). */
function ownLocale(): { read(): string; save(locale: string): string; codes(): string[] } {
    let codes: string[] | null = null;
    const list = (): string[] => (codes ??= supportedUiLocales());
    return { read: () => serviceSettings().ui.locale, save: (locale) => setServiceUiLocale(locale, list()), codes: list };
}

/**
 * D4C :8013 — migration from SillyTavern to Yaori (an independent subsystem started on demand from Akane Chat's menu,
 * like Heaven's Door, Crazy Diamond and Gold Experience). It only READS the SillyTavern folder and writes to Yaori only
 * through Yaori's own paths: Gold Experience creates the Characters; Akane Chat's admin API takes the USERs, groups,
 * API keys and the imported chat history. Each Character then takes the imported history into its complete memory
 * (direct chat archive) through its normal chat sync. Its own data: data/ (ledger, plan, job).
 */
const VERSION = "0.9.104.8";
const thisDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(thisDir, "../public");
const dataDir = path.resolve("data");
const settings = serviceSettings();
const PORT = settings.ports.d4c;
const yaori = new Yaori(Object.fromEntries(Object.entries(settings.paths).map(([key, value]) => [key, path.resolve(value)])) as Yaori["paths"]);
// v0.8.15.19 (B37): the siblings' settings D4C reads must be there and readable (no default ports or folders).
// v0.8.20.15 (R10): the list of UI languages is read here, once; one that cannot be read is a start error (no page meets it later).
try { supportedUiLocales(); } catch (error) { console.error(`[Startup] ${error instanceof Error ? error.message : String(error)}`); process.exit(1); }
try { yaori.checkNeighbourSettings(); } catch (error) { console.error(`[Startup] ${error instanceof Error ? error.message : String(error)}`); process.exit(1); }
// v0.8.15.133: RisuAI too (alpha; risuai.ts).
const sources: Record<string, MigrationSource> = { sillytavern: sillyTavernSource, risuai: risuAiSource };
let ledger: Ledger;
try { ledger = new Ledger(dataDir); } catch (error) { console.error(`[D4C] ${error instanceof Error ? error.message : String(error)}`); process.exit(1); }

let current: { plan: PlanPublic; snapshot: SourceSnapshot } | null = null;
let job: Job | null = null;
try { job = loadJob(dataDir); } catch (error) { console.error(`[Startup] ${error instanceof Error ? error.message : String(error)}`); process.exit(1); }
let running: Promise<Job> | null = null;
let planning = false;
let stopRequested = false;
// A job that was running when D4C stopped unexpectedly can be resumed.
if (job?.state === "running") { job.state = "interrupted"; saveJob(dataDir, job); }

const CONTENT_TYPES: Record<string, string> = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png",
};
const SECURITY_HEADERS: Record<string, string> = {
    "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cross-origin-resource-policy": "same-origin",
    // v0.8.19.157 (D4C over the Settings page): no x-frame-options; pages of this computer may frame D4C (frame-ancestors)
    // v0.8.13.52: the page may ask Akane Chat to start this screen again when its server went down (only that request).
    // B37: when Akane Chat's settings became unreadable after startup, the page may only reach D4C (the API answers name the error).
    get "content-security-policy"() {
        let chat = "";
        try { chat = ` ${yaori.chatUrl()}`; } catch { /* reported by the request that needs Akane Chat */ }
        return `default-src 'self'; base-uri 'none'; frame-ancestors http://127.0.0.1:* http://localhost:*; form-action 'self'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'${chat}`;
    },
};
function json(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { ...SECURITY_HEADERS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
}
function isAllowedBrowserOrigin(req: IncomingMessage): boolean {
    const origin = req.headers.origin;
    if (!origin) return true;
    try { const url = new URL(origin); return ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) && url.port === String(PORT) && ["http:", "https:"].includes(url.protocol); }
    catch { return false; }
}
let shutdownInProgress = false;
function mutationAllowed(req: IncomingMessage, res: ServerResponse): boolean {
    if (shutdownInProgress) { json(res, 503, { error: "D4C is shutting down." }); return false; }
    if (!isAllowedBrowserOrigin(req)) { json(res, 403, { error: "Cross-origin request denied" }); return false; }
    return true;
}
/** A request's JSON body, whatever its size (v0.8.23.3, T102; CLAUDE.md "no limit on sizes": it was refused past 2 MiB). */
async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/**
 * T330: the log's times in the zone of all chats, when the start script loaded the log before the server (--import
 * ./src/console-log.ts). Akane Chat is asked once now; later the zone follows what it tells with every state D4C reads (chatInfo).
 * While Akane Chat does not answer, the device's zone.
 */
async function logInChatTimeZone(): Promise<void> {
    if (!process.execArgv.some((argument) => argument.endsWith("console-log.ts"))) return;
    (await import("./console-log.ts")).setConsoleTimeZoneSource(d4cTimeZone);
    try { await yaori.chatInfo(); } catch { /* Akane Chat does not run: the device's zone until it tells one */ }
}

async function yaoriState(): Promise<YaoriState> {
    const [info, config, apiKeyStatus] = await Promise.all([yaori.chatInfo(), yaori.chatConfig(), yaori.apiKeyStatus()]);
    return { characters: config.characters, users: config.users, groups: config.groups, folders: yaori.characterFolders(), apiKeyStatus, timeZone: info.timeZone };
}
function context(snapshot: SourceSnapshot): JobContext {
    return { yaori, ledger, source: sources[snapshot.source]!, snapshot, dataDir, stopRequested: () => stopRequested };
}
/** The job without what only the server needs (the page gets progress, the report and the error). */
function publicJob(value: Job | null) {
    if (!value) return null;
    const { selections: _selections, resolved: _resolved, fingerprints: _fingerprints, plan, ...rest } = value;
    // v0.8.15.135 (SA1341-02): and the plan's source, from which the page shows the job's source again after a restart.
    return { ...rest, plan: { planId: plan.planId, source: plan.source, sourceRoot: plan.sourceRoot } };
}
function errorBody(error: unknown): { status: number; body: Record<string, unknown> } {
    if (error instanceof SourceError) return { status: 400, body: { error: error.message, problems: [error.problem] } };
    if (error instanceof JobError) return { status: 409, body: { error: error.message, problems: [error.problem] } };
    if (error instanceof NeighbourSettingsError) return { status: 500, body: { error: error.message, problems: [error.problem] } };
    if (error instanceof YaoriError) return { status: error.status === 503 ? 503 : 409, body: { error: error.message, problems: [{ code: error.status === 503 ? "chatNotRunning" : "yaoriRefused", params: { message: error.message } }] } };
    const message = error instanceof Error ? error.message : String(error);
    // v0.8.20.15 (R10): an error that is no answer of the work is in the log too. v0.8.22.17: a stored file that cannot be read is said by
    // the entry when the error is made (stored-file.ts), and not a second time here
    sayUnlessSaid(error, (text) => console.error(`[D4C] ${text}`));
    return { status: 500, body: { error: message } };
}
function start(value: Job, ctx: JobContext): void {
    stopRequested = false;
    job = value;
    // "writing" stays true until Gold Experience (if D4C started it) has been shut down again.
    running = runMigration(ctx, value).then((done) => { console.log(`[D4C] migration ${done.state}${done.error ? `: ${done.error.message}` : ""}`); return done; })
        .finally(() => { running = null; });
}

/** answers GET /api/health. */
function getHealth(_req: IncomingMessage, res: ServerResponse): void { json(res, 200, { ok: true, version: VERSION }); }

/** answers GET /api/status: Akane Chat asks this before starting Heaven's Door / Crazy Diamond: no maintenance while D4C writes. */
function getStatus(_req: IncomingMessage, res: ServerResponse): void { json(res, 200, { version: VERSION, writing: Boolean(running), state: job?.state ?? null }); }

/** answers GET /api/info. */
async function getInfo(_req: IncomingMessage, res: ServerResponse): Promise<void> {
    try { json(res, 200, { version: VERSION, uiLocale: await sharedUiLocale(yaori.chatUrl(), ownLocale()), chatRunning: await yaori.chatRunning(), chatUrl: yaori.chatUrl(), sources: Object.keys(sources) }); }
    catch (error) { const { status, body: payload } = errorBody(error); json(res, status, payload); }
}

/** answers POST /api/pick-folder. v0.8.13.27: Windows' folder dialog for the SillyTavern folder (folder-dialog.ts). */
async function postPickFolder(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!mutationAllowed(req, res)) return;
    const body = await readJsonBody(req) as { title?: unknown; initial?: unknown };
    try { json(res, 200, { path: await pickFolder({ title: typeof body.title === "string" ? body.title : "SillyTavern", initial: typeof body.initial === "string" ? body.initial : "" }) }); }
    catch (error) { json(res, error instanceof FolderDialogError ? error.status : 500, { error: error instanceof Error ? error.message : String(error) }); }
}

/** answers GET /api/plan: the preview of the last scan. */
function getPlan(_req: IncomingMessage, res: ServerResponse): void { json(res, 200, { plan: current?.plan ?? null }); }

/** answers POST /api/plan: scans the source and makes the preview (not while a migration or another scan runs). */
async function postPlan(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!mutationAllowed(req, res)) return;
    if (running) { json(res, 409, { error: "A migration is running.", problems: [{ code: "busy" }] }); return; }
    if (planning) { json(res, 409, { error: "A scan is already running.", problems: [{ code: "busy" }] }); return; }
    const body = await readJsonBody(req);
    const source = sources[String(body.source ?? "sillytavern")];
    if (!source) { json(res, 400, { error: "Unknown source." }); return; }
    planning = true;
    try {
        if (!(await yaori.chatRunning())) throw new JobError("chatNotRunning", "Akane Chat is not running.");
        const state = await yaoriState();
        const snapshot = await source.scan(String(body.sourceRoot ?? ""), { timeZone: state.timeZone });
        const plan = await buildPlan(source, snapshot, state, ledger, async (secretId) => {
            const value = await source.secretValue(snapshot, secretId);
            return value ? probeSakanaKey(value, { baseUrl: process.env.D4C_SAKANA_API_BASE ?? "https://api.sakana.ai/v1" }) : "unknown";
        });
        current = { plan, snapshot };
        json(res, 200, { plan });
    } catch (error) { const { status, body: payload } = errorBody(error); json(res, status, payload); }
    finally { planning = false; }
}

/**
 * answers POST /api/card-budget. v0.8.15.156 (a Character Card that alone does not fit the LLM gets a warning
 * with the recommended size when D4C migrates it): a scanned character's card against the AI model it will be used with
 * (target "new", or "st:<id>" replacing that Character's texts; "yaori:<id>" keeps the Yaori card: nothing to tell).
 * Nothing is written.
 */
async function postCardBudget(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!mutationAllowed(req, res)) return;
    const body = await readJsonBody(req);
    const character = current?.snapshot.characters.find((item) => item.key === String(body.key ?? ""));
    const target = String(body.target ?? "new");
    if (!character || target.startsWith("yaori:")) { json(res, 200, { budget: null }); return; }
    json(res, 200, { budget: await yaori.cardBudget({ personality: character.card.personality, description: character.card.description }, target.startsWith("st:") ? target.slice(3) : null) });
}

/** answers POST /api/commit: starts the migration of the preview with the choices made (the source unchanged since the scan). */
async function postCommit(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!mutationAllowed(req, res)) return;
    if (running) { json(res, 409, { error: "A migration is running.", problems: [{ code: "busy" }] }); return; }
    const body = await readJsonBody(req);
    // v0.8.15.135 (SA1341-01): the source the page shows must be the preview's (a page that sends none is not asked).
    if (!current || body.planId !== current.plan.planId || (body.source !== undefined && body.source !== current.plan.source)) { json(res, 409, { error: "The preview is out of date. Scan again.", problems: [{ code: "planExpired" }] }); return; }
    try {
        const state = await yaoriState();
        const selections = (body.selections ?? {}) as Selections;
        const { resolved, problems } = resolveSelections(current!.plan, selections, state);
        if (problems.length) { json(res, 400, { error: "Some choices are missing or invalid.", problems }); return; }
        const ctx = context(current!.snapshot);
        try {
            await checkPreconditions(ctx, { startGe: true });
            const changed = await changedFiles(current!.snapshot.fingerprints);
            if (changed.length) throw new JobError("sourceChanged", `SillyTavern's files changed after the scan: ${changed[0]}. Scan again.`, { file: changed[0]! });
        } catch (error) { await releaseGoldExperience(ctx); throw error; }
        const value = newJob(randomUUID(), current!.plan, selections, resolved, current!.snapshot.fingerprints);
        saveJob(dataDir, value);
        start(value, ctx);
        json(res, 202, { job: publicJob(value) });
    } catch (error) { const { status, body: payload } = errorBody(error); json(res, status, payload); }
}

/** answers GET /api/job. */
function getJob(_req: IncomingMessage, res: ServerResponse): void { json(res, 200, { job: publicJob(job), writing: Boolean(running) }); }

/** answers POST /api/job/resume: resumes a stopped, failed or interrupted job: the same choices; the SillyTavern files must be unchanged. */
async function postJobResume(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!mutationAllowed(req, res)) return;
    if (running) { json(res, 409, { error: "A migration is running.", problems: [{ code: "busy" }] }); return; }
    if (!job || job.state === "done") { json(res, 409, { error: "There is no migration to resume.", problems: [{ code: "nothingToResume" }] }); return; }
    // (`current` and `job` read again after each wait, as in handle before: `!`, they were checked above)
    try {
        const source = sources[job.source];
        if (!source) throw new Error("Unknown source.");
        let snapshot = current && current.plan.planId === job.planId ? current.snapshot : null;
        if (!snapshot) snapshot = await source.scan(job.sourceRoot, { timeZone: job.timeZone });
        const changed = await changedFiles(job!.fingerprints);
        if (changed.length) throw new JobError("sourceChanged", `SillyTavern's files changed after the scan: ${changed[0]}. Scan again.`, { file: changed[0]! });
        const ctx = context(snapshot);
        try { await checkPreconditions(ctx, { startGe: true }); } catch (error) { await releaseGoldExperience(ctx); throw error; }
        delete job!.report.goldExperienceStopped;
        start(job!, ctx);
        json(res, 202, { job: publicJob(job) });
    } catch (error) { const { status, body: payload } = errorBody(error); json(res, status, payload); }
}

/** answers GET /api/ui/locale. v0.8.19.15: { locale, resolved } ("Auto": Akane Chat reads the page's Accept-Language, passed on). */
async function getUiLocale(req: IncomingMessage, res: ServerResponse): Promise<void> {
    json(res, 200, await sharedUiLocaleState(yaori.chatUrl(), ownLocale(), String(req.headers["accept-language"] ?? "")));
}

/** answers GET /api/ui/theme. T241: light, dark or the system's (the default), as Akane Chat keeps it for every screen. */
async function getUiTheme(_req: IncomingMessage, res: ServerResponse): Promise<void> {
    json(res, 200, { theme: await sharedUiTheme(yaori.chatUrl()) });
}

/** answers PUT /api/ui/locale/auto. */
async function putUiLocaleAuto(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!mutationAllowed(req, res)) return;
    const body = await readJsonBody(req);
    try { json(res, 200, await saveSharedAutoUiLocale(yaori.chatUrl(), String(body.locale ?? ""))); }
    catch (error) { json(res, 400, { error: error instanceof Error ? error.message : String(error) }); }
}

/** answers POST /api/admin/shutdown. v0.8.13.34: the Launcher names the process it means to stop (from its lock); any other process on this port refuses. */
function postAdminShutdown(req: IncomingMessage, res: ServerResponse): void {
    if (!isAllowedBrowserOrigin(req)) { json(res, 403, { error: "Cross-origin request denied" }); return; }
    if (req.headers["x-yaori-target-pid"] !== undefined && req.headers["x-yaori-target-pid"] !== String(process.pid)) { json(res, 409, { error: "This is not the process the shutdown was meant for.", code: "not_target" }); return; }
    const accepted = !shutdownInProgress;
    shutdownInProgress = true;
    res.once("finish", () => beginShutdown("API"));
    json(res, 202, { accepted, shuttingDown: true, migrationStops: Boolean(running) });
}

/**
 * v0.8.19.90 (the next ten most complex functions to 20 or less, by meaning; handle was 103): D4C's API, the
 * method and path each function answers, in handle's old order, under the areas' headings. Another /api/ path: 404.
 */
const D4C_ROUTES: ReadonlyArray<{ method: string; path: string; answer: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void }> = [
    // this program
    { method: "GET", path: "/api/health", answer: getHealth },
    { method: "GET", path: "/api/status", answer: getStatus },
    { method: "GET", path: "/api/info", answer: getInfo },
    // the scan, the preview and the migration
    { method: "POST", path: "/api/pick-folder", answer: postPickFolder },
    { method: "GET", path: "/api/plan", answer: getPlan },
    { method: "POST", path: "/api/plan", answer: postPlan },
    { method: "POST", path: "/api/card-budget", answer: postCardBudget },
    { method: "POST", path: "/api/commit", answer: postCommit },
    { method: "GET", path: "/api/job", answer: getJob },
    { method: "POST", path: "/api/job/resume", answer: postJobResume },
    // the screen's language, and the end
    { method: "GET", path: "/api/ui/locale", answer: getUiLocale },
    { method: "GET", path: "/api/ui/theme", answer: getUiTheme },
    { method: "PUT", path: "/api/ui/locale/auto", answer: putUiLocaleAuto },
    { method: "POST", path: "/api/admin/shutdown", answer: postAdminShutdown },
];

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    const route = D4C_ROUTES.find((item) => item.path === pathname && item.method === req.method);
    if (route) { await route.answer(req, res); return; }
    if (pathname.startsWith("/api/")) { json(res, 404, { error: "Not found" }); return; }
    await serveStatic(req, res, pathname);
}

/** index.html with the screen's language as its <html lang> (v0.8.19.44: the browser's Accept-Language for "Auto"). */
async function indexInUiLanguage(req: IncomingMessage, filePath: string): Promise<string> {
    const locale = (await sharedUiLocaleState(yaori.chatUrl(), ownLocale(), String(req.headers["accept-language"] ?? "*"))).resolved;
    return (await readFile(filePath, "utf8")).replace(/<html lang="[^"]*">/u, `<html lang="${/^[A-Za-z0-9_-]{2,20}$/u.test(locale) ? locale : "en"}">`);
}
/** T164: the file to send for a file of public/: the user's own for a bundle of a UI language the user added; null when the list of the UI languages (with the user's) was answered here. */
function staticFileOf(res: ServerResponse, productFile: string): string | null {
    const own = uiLanguageAnswer(D4C_INSTALL_ROOT, publicDir, path.relative(publicDir, productFile).split(path.sep).join("/"));
    if (own === null) return productFile;
    if ("file" in own) return own.file;
    json(res, 200, own.registry);
    return null;
}
/** T164: index.html in the screen's language, made before the answer's head (a UI language the user added that cannot be read is the answer's error); null for another file and for HEAD. */
async function pageInUiLanguage(req: IncomingMessage, relative: string, filePath: string): Promise<string | null> {
    return relative === "index.html" && req.method !== "HEAD" ? await indexInUiLanguage(req, filePath) : null;
}
/** v0.8.19.90 (from handle): the page's files (GET and HEAD); index.html with the screen's language. */
async function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
    if (req.method !== "GET" && req.method !== "HEAD") { json(res, 405, { error: "Method not allowed" }); return; }
    let relative: string;
    try { relative = pathname === "/" ? "index.html" : decodeURIComponent(pathname.slice(1)); } catch { json(res, 400, { error: "Bad request" }); return; }
    const productFile = path.resolve(publicDir, relative);
    if (!productFile.startsWith(publicDir + path.sep)) { json(res, 404, { error: "Not found" }); return; }
    const filePath = staticFileOf(res, productFile);
    if (filePath === null) return;
    if (!existsSync(filePath) || !(await stat(filePath)).isFile()) { json(res, 404, { error: "Not found" }); return; }
    const page = await pageInUiLanguage(req, relative, filePath);
    res.writeHead(200, { ...SECURITY_HEADERS, "content-type": CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store" });
    if (req.method === "HEAD") { res.end(); return; }
    if (page !== null) { res.end(page); return; }
    // v0.8.15.120 (as RL118-01 of Heaven's Door): pipeline closes the file when the response ends early.
    pipeline(createReadStream(filePath), res, () => undefined);
}

// v0.8.15.122 (CD's stop test once did not end in 10 s in a full regression of v0.8.15.121.1, and the log could
// not say where it waited): the requests in progress, by method and path, so a stop that waits names what it waits for.
const activeRequests = new Set<{ name: string }>();
/** v0.8.19.158 (a server without a screen ends after a while): ten minutes after D4C's last page, not while it migrates. */
const screens = createScreenPresence({ onScreenless: () => { console.log("[D4C] no page for ten minutes: stopping."); beginShutdown("no screen"); }, busy: () => running !== null });
function refusedOrScreen(req: IncomingMessage, res: ServerResponse): boolean { return refuseForeignHost(req, res) || screens.answer(req, res); }
const server = createServer((req, res) => {
    if (refusedOrScreen(req, res)) return;
    if (shutdownInProgress) res.setHeader("Connection", "close");
    const active = { name: `${req.method} ${(req.url ?? "").split("?", 1)[0]}` };
    activeRequests.add(active);
    res.once("close", () => { activeRequests.delete(active); });
    handle(req, res).catch((error) => {
        console.error(`[D4C] ${req.method} ${req.url}: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
        if (!res.headersSent) json(res, 500, { error: error instanceof Error ? error.message : String(error) }); else if (!res.writableEnded) res.end();
    });
});

let stopping = false;
function beginShutdown(source: string): void {
    if (stopping) return;
    stopping = true; shutdownInProgress = true; stopRequested = true;
    console.log(`[D4C] ${source}; shutting down${running ? " (the migration stops after the item it is writing)" : ""}.`);
    // v0.8.13.43: wait up to 29 minutes for work in progress (an AI may think for a long time); the launcher waits 30.
    const force = setTimeout(() => process.exit(1), 1_740_000); force.unref();
    void (async () => {
        await running?.catch(() => undefined);
        await new Promise((r) => setImmediate(r));
        const waitStart = Date.now();
        let noteAt = 1000;
        while (activeRequests.size > 0) {
            if (Date.now() - waitStart >= noteAt) { console.log(`[D4C] stopping: waiting for ${activeRequests.size} request(s) in progress: ${[...activeRequests].slice(0, 10).map((item) => item.name).join(", ")}`); noteAt += 5000; }
            await new Promise((r) => setTimeout(r, 100));
        }
        setTimeout(() => console.log("[D4C] stopping: the connections have not closed after 1 s"), 1000).unref();
        server.close(() => { clearTimeout(force); process.exit(0); });
        server.closeAllConnections();
    })();
}
process.once("SIGINT", () => beginShutdown("SIGINT"));
process.once("SIGTERM", () => beginShutdown("SIGTERM"));

server.listen(PORT, "127.0.0.1", () => {
    console.log(`[D4C] v${VERSION} listening on http://127.0.0.1:${PORT}`);
    sayStoredDataErrors((message) => console.error(`[D4C] ${message}`)); // v0.8.22.17 (R10): from here, said in the log when the error is made, whoever catches it
    // v0.8.13.8.4: temporary files left by writes cut off by a power cut or a forced end.
    for (const file of removeLeftoverTempFiles([path.resolve(thisDir, "..")])) console.log(`[Startup] removed a leftover temporary file: ${file}`);
    openStartPage(); // v0.8.19.168: the start script's page, now that it has started
    void logInChatTimeZone(); // T330
});
