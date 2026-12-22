import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isOwnOrigin, listenHost, refuseForeignHost } from "./loopback-host.ts";
import { MONITOR_ROOT, SECURITY_HEADERS, STATIC_FILES } from "./monitor-files.ts";
import { servedPage, tasteAnswer } from "./page-language.ts";
import { llmActivitySettings } from "./service-settings.ts";
import { sayStoredDataErrors } from "./stored-file.ts";

/**
 * v0.8.19.167 (AI Model Activity's screen in a tab of its own stays when everything is shut down, and its POWER icon, unlit,
 * starts everything again): when the Launcher stops everything (stop-all, or "Shut down everything" of a screen), AI Model
 * Activity leaves this small server on its own address. It has no timer and does nothing until it is asked:
 * - GET /api/state: 503 { standby: true } (the screen shows the POWER icon unlit and asks this server to start),
 * - the screen's own files (a reloaded tab still shows the screen),
 * - POST /api/power/start: it closes its port and starts everything as start-all does, with AI Model Activity and Settings
 *   (Heaven's Door) too, and no new tab (the screen asking is open); the Launcher starts no BANned Character,
 * - POST /yaori-standby/quit: it ends (AI Model Activity starting, server.ts endStandby),
 * - GET /yaori-standby: { standby: true } (Akane Chat: AI Model Activity is not running).
 * Only this computer is served (loopback names; a request from a page of another address is refused).
 * v0.8.19.191 (the screen said Disconnected while the rest was still stopping; a start asked then ran start-all in the middle
 * of stop-all): the Launcher stops AI Model Activity before the local servers, so the standby begins while stop-all is still
 * running. Until the Launcher has written that it finished (data/stop-all-finished.txt, after the local servers, newer than
 * this standby), /api/state says { standby: true, stopping: true } (the screen shows "Stopping") and POST /api/power/start is
 * answered 409. A stop-all that never writes it (it ended abnormally) is taken as finished after STOPPING_LIMIT_MS. Both are
 * looked at when asked (no timer).
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..", "..");
export const STANDBY_PATH = "/yaori-standby";
const LISTEN_TRIES = 60;
const LISTEN_RETRY_MS = 250;
/** v0.8.19.191: the longest a stop-all is waited for (its stages' time-outs and the local servers stay well within it). */
export const STOPPING_LIMIT_MS = 10 * 60_000;
/** v0.8.19.191: written by the Launcher at the very end of stop-all (launcher.js markStopAllFinished). */
export const STOP_ALL_FINISHED_FILE = path.resolve(HERE, "..", "data", "stop-all-finished.txt");
/** When stop-all last finished (the file's time), or 0. */
export function stopAllFinishedAt(file = STOP_ALL_FINISHED_FILE): number {
    try { return statSync(file).mtimeMs; } catch { return 0; }
}

/** What starts everything: start-all, then AI Model Activity and Heaven's Door (a script of each, Windows or Linux). */
export function startScripts(root: string, platform: NodeJS.Platform = process.platform): Array<{ dir: string; script: string }> {
    const windows = platform === "win32";
    return [
        { dir: root, script: windows ? "start-all.cmd" : "start-all.sh" },
        { dir: path.join(root, "servers", "llm-activity"), script: windows ? "start.cmd" : "start.sh" },
        { dir: path.join(root, "servers", "heavens-door"), script: windows ? "start.cmd" : "start.sh" },
    ];
}

/** One start step (a script started); the promise is settled once the standby may end without ending the step with it. */
export type StartStep = (dir: string, script: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform) => Promise<void> | void;
/**
 * Windows: the script in a hidden console (as Akane Chat starts a screen); Linux: under /bin/sh in its own session.
 * T221 (the POWER icon started nothing after everything had stopped): on Windows Node.js ends a child that is not detached
 * together with its parent, and the standby ends at once after its start (main): the short PowerShell step that starts the
 * script is waited for until it has ended (or could not be started), as the Launcher waits for its own (launchHiddenOnWindows);
 * the script it started runs on. Linux: the script runs on in its own session (detached): nothing to wait for.
 */
export function launch(dir: string, script: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform, spawnFn: typeof spawn = spawn): Promise<void> {
    const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;
    const command = `Start-Process -FilePath $env:ComSpec -ArgumentList '/d','/s','/c',${quote(script)} -WorkingDirectory ${quote(dir)} -WindowStyle Hidden`;
    const child = platform === "win32"
        ? spawnFn("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(command, "utf16le").toString("base64")], { cwd: dir, stdio: "ignore", windowsHide: true, env })
        : spawnFn("/bin/sh", [script], { cwd: dir, stdio: "ignore", detached: true, env });
    const done = new Promise<void>((resolve) => {
        child.once("error", (error) => { console.error(`[AI Model Activity standby] ${path.join(dir, script)} could not be started: ${error.message}`); resolve(); });
        child.once("exit", () => resolve());
    });
    if (platform === "win32") return done;
    child.unref();
    return Promise.resolve();
}

/**
 * v0.8.19.191 (the chat screen did not open after the POWER icon started everything): start-all opens its screen as a start
 * of its own does (the chat, or Settings at the first run; on Windows the starting window until it is up); AI Model
 * Activity (its screen is the one asking) and Heaven's Door open no new tab.
 */
export async function startEverything(root = ROOT, platform: NodeJS.Platform = process.platform, run: StartStep = launch): Promise<number> {
    const scripts = startScripts(root, platform).filter((item) => existsSync(path.join(item.dir, item.script)));
    await Promise.all(scripts.map((item) => run(item.dir, item.script, startEnv(item.dir === root), platform))); // T221: every step done
    return scripts.length;
}
/** v0.8.19.191: a script's environment: a hidden console; a new tab only for start-all (`opens`). */
function startEnv(opens: boolean): NodeJS.ProcessEnv {
    const { YAORI_NO_BROWSER: _quiet, ...opening } = { ...process.env, YAORI_HIDDEN_CONSOLE: "1" };
    return opens ? opening : { ...opening, YAORI_NO_BROWSER: "1" };
}

function answer(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { ...SECURITY_HEADERS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
}

/** A POST from a page of another address (its Origin) is refused; a request without one (not a browser) is not. */
function ownOrigin(req: IncomingMessage, port: number): boolean {
    return isOwnOrigin(req.headers.origin, port); // T192: this PC's LAN addresses too, while served
}

async function serveFile(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
    const entry = STATIC_FILES.get(pathname);
    if (!entry) { answer(res, 404, { error: "Not found" }); return; }
    const body = await readFile(path.join(MONITOR_ROOT, entry.file));
    const shown = entry.file === "index.html" ? await servedPage(body, String(req.headers["accept-language"] ?? "*")) : body;
    res.writeHead(200, { ...SECURITY_HEADERS, "content-type": entry.contentType, "cache-control": "no-store" });
    res.end(shown);
}

export type StandbyActions = { start(): void; quit(): void };
/**
 * v0.8.19.191: whether the stop-all that left this standby (at `since`, ms; standby-handoff.ts --since) is still stopping the
 * rest: until it has finished after that moment (finishedAt, the Launcher's file), at most STOPPING_LIMIT_MS. null (not
 * left by stop-all): never.
 */
export type StandbyStopping = { stopping(): boolean };
export function standbyStopping(since: number | null, now: () => number = Date.now, finishedAt: () => number = stopAllFinishedAt): StandbyStopping {
    return { stopping: () => since !== null && now() - since < STOPPING_LIMIT_MS && finishedAt() < since };
}
/** v0.8.19.191: the moment the standby was left (--since <ms>), else now. */
export function leftSince(argv: readonly string[], now = Date.now()): number {
    const at = argv.indexOf("--since");
    const since = at >= 0 ? Number(argv[at + 1]) : Number.NaN;
    return Number.isFinite(since) && since <= now ? since : now;
}
/** v0.8.19.191: a start asked while stop-all still runs is refused (409); the screen shows "Stopping" meanwhile. */
function stoppingAnswered(req: IncomingMessage, res: ServerResponse, pathname: string, stopping: StandbyStopping | undefined): boolean {
    if (req.method !== "POST" || pathname !== "/api/power/start" || stopping?.stopping() !== true) return false;
    answer(res, 409, { stopping: true, error: "Everything is still shutting down; once that is done, the POWER icon starts it again." });
    return true;
}
/** The GET answers: the standby's state (v0.8.19.191: with whether stop-all is still running), its own address, the screen's files. */
function answerGet(req: IncomingMessage, res: ServerResponse, pathname: string, stopping: StandbyStopping | undefined): void {
    if (req.method !== "GET") { answer(res, 405, { error: "Method not allowed" }); return; }
    if (pathname === "/api/state") { answer(res, 503, { standby: true, stopping: stopping?.stopping() === true, error: "AI Model Activity is on standby: its POWER icon starts everything." }); return; }
    if (pathname === STANDBY_PATH) { answer(res, 200, { standby: true, pid: process.pid }); return; }
    if (pathname === "/api/taste") { void tasteAnswer().then(([status, body]) => answer(res, status, body)); return; } // T135
    serveFile(req, res, pathname).catch((error) => answer(res, 500, { error: error instanceof Error ? error.message : String(error) }));
}

/**
 * The standby's answers (port: its own, for the Origin check; actions: what start and quit do; v0.8.19.191 stopping: whether
 * stop-all still runs — the standby AI Model Activity leaves at stop-all begins so; none: it never does).
 */
export function createStandbyServer(port: number, actions: StandbyActions, stopping?: StandbyStopping): Server {
    const posts = new Map<string, () => void>([["/api/power/start", actions.start], [`${STANDBY_PATH}/quit`, actions.quit]]);
    return createServer((req, res) => {
        if (refuseForeignHost(req, res)) return;
        const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
        if (stoppingAnswered(req, res, pathname, stopping)) return; // v0.8.19.191
        const action = posts.get(pathname);
        if (req.method === "POST" && action) {
            if (!ownOrigin(req, port)) { answer(res, 403, { error: "Cross-origin request denied" }); return; }
            res.once("finish", action); // after the answer has gone
            answer(res, 202, { ok: true });
            return;
        }
        answerGet(req, res, pathname, stopping);
    });
}

/** Listens on AI Model Activity's address; while AI Model Activity is still closing its port, tried again for up to 15 seconds. */
function listen(server: Server, host: string, port: number, tries = LISTEN_TRIES): void {
    server.once("error", (error: NodeJS.ErrnoException) => {
        if (error.code === "EADDRINUSE" && tries > 1) { setTimeout(() => listen(server, host, port, tries - 1), LISTEN_RETRY_MS); return; }
        console.error(`[AI Model Activity standby] ${host}:${port} could not be listened on: ${error.message}`);
        process.exit(1);
    });
    server.listen(port, host);
}

/** The standby's server as its start and quit use it (standbyActions). */
export type Closable = Pick<Server, "close" | "closeAllConnections">;
/**
 * What the standby's start and quit do: its port is freed at once (the screen's polling keeps its connection open, so those are
 * closed too), then it ends; T221: a start ends it only once everything was started (startEverything: its steps done).
 */
export function standbyActions(server: () => Closable, exit: (code: number) => void, start: () => Promise<unknown> = startEverything): StandbyActions {
    const end = (then: () => void) => { server().close(() => then()); server().closeAllConnections(); };
    return {
        start: () => end(() => { void start().then(() => exit(0), () => exit(1)); }),
        quit: () => end(() => exit(0)),
    };
}

function main(): void {
    const { llmActivity, ports } = llmActivitySettings();
    const server: Server = createStandbyServer(ports.llmActivity, standbyActions(() => server, (code) => process.exit(code)),
        standbyStopping(leftSince(process.argv))); // v0.8.19.191: left by stop-all, which goes on with the local servers
    // v0.8.22.17 (R10): started. Akane Chat's settings, read for each page, are said in the log when they cannot be read (stored-file.ts)
    sayStoredDataErrors((message) => console.error(`[AI Model Activity standby] ${message}`));
    listen(server, listenHost(llmActivity.host), ports.llmActivity); // T192: every address while the LAN addresses are served (monitor-files.ts)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
