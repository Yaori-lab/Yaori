import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { markStarting } from "./instance-lock.ts";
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

/** T228: how long a start step is waited for before it counts as not started (its script may still come up; the step is left). */
export const START_STEP_LIMIT_MS = 60_000;
/** T228: a start step's result: null, it was started; else why it was not (logged, and the standby takes its address again). */
export type StepResult = string | null;
/** One start step (a script started); the promise is settled with its result once the standby may end without ending the step with it. */
export type StartStep = (dir: string, script: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform) => Promise<StepResult>;
/**
 * Windows: the script in a hidden console (as Akane Chat starts a screen); Linux: under /bin/sh in its own session.
 * T221 (the POWER icon started nothing after everything had stopped): on Windows Node.js ends a child that is not detached
 * together with its parent, and the standby ends at once after its start (main): the short PowerShell step that starts the
 * script is waited for until it has ended (or could not be started), as the Launcher waits for its own (launchHiddenOnWindows);
 * the script it started runs on. Linux: the script runs on in its own session (detached): it is waited for until it was started.
 * T228 (a start that failed could not be asked again from the same screen): the result says whether it was started: on Windows,
 * the PowerShell step ended with 0; on Linux, the process was spawned. Not started: it could not be started, it ended with
 * another code or a signal, or it did not answer within START_STEP_LIMIT_MS.
 */
export function launch(dir: string, script: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform, spawnFn: typeof spawn = spawn, limitMs = START_STEP_LIMIT_MS): Promise<StepResult> {
    const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;
    const command = `Start-Process -FilePath $env:ComSpec -ArgumentList '/d','/s','/c',${quote(script)} -WorkingDirectory ${quote(dir)} -WindowStyle Hidden`;
    const windows = platform === "win32";
    const child = windows
        ? spawnFn("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(command, "utf16le").toString("base64")], { cwd: dir, stdio: "ignore", windowsHide: true, env })
        : spawnFn("/bin/sh", [script], { cwd: dir, stdio: "ignore", detached: true, env });
    return new Promise<StepResult>((resolve) => {
        const timer = setTimeout(() => settle(`it did not answer within ${limitMs / 1000} seconds`), limitMs);
        const settle = (result: StepResult) => { clearTimeout(timer); resolve(result); };
        child.once("error", (error) => settle(`it could not be started: ${error.message}`));
        if (windows) child.once("exit", (code, signal) => settle(stepEnd(code, signal)));
        else child.once("spawn", () => { child.unref(); settle(null); });
    });
}
/** T228: a Windows start step's end: 0 is started; another code or a signal is not. */
function stepEnd(code: number | null, signal: NodeJS.Signals | null): StepResult {
    if (code === 0) return null;
    return signal ? `it was ended by ${signal}` : `it ended with ${code}`;
}

/**
 * T228: what a start did: the scripts started, those not started with why (a script that is not there among them), and whether
 * AI Model Activity's own start was started (it takes this address over; when it was not, the standby takes it again).
 */
export type StartResult = { started: string[]; failed: Array<{ script: string; reason: string }>; screen: boolean };
/**
 * v0.8.19.191 (the chat screen did not open after the POWER icon started everything): start-all opens its screen as a start
 * of its own does (the chat, or Settings at the first run; on Windows the starting window until it is up); AI Model
 * Activity (its screen is the one asking) and Heaven's Door open no new tab. T228: each step's result, logged when not started.
 */
export async function startEverything(root = ROOT, platform: NodeJS.Platform = process.platform, run: StartStep = launch): Promise<StartResult> {
    const steps = startScripts(root, platform).map((item) => ({ ...item, file: path.join(item.dir, item.script) }));
    // T296: a program's own start is written into its folder first (a stop right after it waits for the program's lock) and taken
    // back when the step was not started; start-all writes for what it starts
    const step = async (item: { dir: string; script: string }): Promise<StepResult> => {
        let notStarted = (): void => {};
        // a stop of everything that still runs refuses the program's start here (start-all waits for that stop itself: launcher.js startLock)
        try { if (item.dir !== root) notStarted = markStarting(item.dir, root); }
        catch (error) { return error instanceof Error ? error.message : String(error); }
        const reason = await run(item.dir, item.script, startEnv(item.dir === root), platform);
        if (reason !== null) notStarted();
        return reason;
    };
    const results = await Promise.all(steps.map((item) => (existsSync(item.file) ? step(item) : "the script is not there"))); // T221: every step done
    const result: StartResult = { started: [], failed: [], screen: false };
    steps.forEach((item, index) => {
        const reason = results[index];
        if (typeof reason !== "string") { result.started.push(item.file); return; }
        console.error(`[AI Model Activity standby] ${item.file} was not started: ${reason}`);
        result.failed.push({ script: item.file, reason });
    });
    result.screen = result.started.includes(steps[1]!.file); // startScripts: the second is AI Model Activity's own
    return result;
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
 * T228: when AI Model Activity's own start was not started (or the start failed), the standby takes its address again (reopen),
 * so that the screen still answers and its POWER icon can ask again.
 * T243 (0.9.24.2's audit, A242-01: a script started that ended before AI Model Activity listened left nothing to ask again): its own
 * start started is not enough; the standby ends only once AI Model Activity answers at its address (`ready`: screenAnswers), else it
 * takes the address again the same way.
 */
export function standbyActions(server: () => Closable, exit: (code: number) => void, start: () => Promise<StartResult> = startEverything, reopen: () => void = () => exit(1), ready: () => Promise<boolean> = async () => true): StandbyActions {
    const end = (then: () => void) => { server().close(() => then()); server().closeAllConnections(); };
    const again = (why: string) => { console.error(`[AI Model Activity standby] ${why}: the standby takes its address again (the POWER icon can ask once more).`); reopen(); };
    return {
        start: () => end(() => {
            void start().then(async (result) => {
                if (!result.screen) { again("AI Model Activity was not started"); return; }
                if (await ready()) exit(0); else again(`AI Model Activity did not answer at its address within ${READY_LIMIT_MS / 1000} seconds of its start`);
            }, (error: unknown) => again(`the start failed (${error instanceof Error ? error.message : String(error)})`));
        }),
        quit: () => end(() => exit(0)),
    };
}

/** T243 (A242-01): how long AI Model Activity is waited for at its address after its start was started (as the screen waits: T185). */
export const READY_LIMIT_MS = 90_000;
/**
 * T243 (A242-01): whether AI Model Activity itself answers its state at `port` within `limitMs` (asked every `everyMs`; the standby
 * no longer listens there): a 200 of /api/state is its own (the standby answers 503).
 */
export async function screenAnswers(port: number, limitMs = READY_LIMIT_MS, everyMs = 500, fetchFn: typeof fetch = fetch, now: () => number = Date.now): Promise<boolean> {
    const until = now() + limitMs;
    for (;;) {
        const status = await fetchFn(`http://127.0.0.1:${port}/api/state`, { cache: "no-store", signal: AbortSignal.timeout(everyMs * 4) }).then((res) => { void res.body?.cancel(); return res.status; }, () => 0);
        if (status === 200) return true;
        if (now() >= until) return false;
        await new Promise((resolve) => setTimeout(resolve, everyMs));
    }
}

function main(): void {
    const { llmActivity, ports } = llmActivitySettings();
    const host = listenHost(llmActivity.host); // T192: every address while the LAN addresses are served (monitor-files.ts)
    const server: Server = createStandbyServer(ports.llmActivity, standbyActions(() => server, (code) => process.exit(code), startEverything, () => listen(server, host, ports.llmActivity), () => screenAnswers(ports.llmActivity)),
        standbyStopping(leftSince(process.argv))); // v0.8.19.191: left by stop-all, which goes on with the local servers
    // v0.8.22.17 (R10): started. Akane Chat's settings, read for each page, are said in the log when they cannot be read (stored-file.ts)
    sayStoredDataErrors((message) => console.error(`[AI Model Activity standby] ${message}`));
    listen(server, host, ports.llmActivity);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
