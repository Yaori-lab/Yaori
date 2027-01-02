/**
 * v0.8.16.3 (the local LLM's installation is inside the local LLM's Details of the AI model's Details):
 * "Install on this PC" from inside [Detailed settings]. The screen asks this server (the one serving the page: Akane Chat, Heaven's
 * Door or Gold Experience; the same file in the three) to run the setups of servers/local on this PC — the ones the setup
 * window runs (servers/local/setup/ui-backend.js: `detect` says what this PC has, `run` runs the setups chosen with --yes
 * and writes the log) — and shows their log as it grows. Nothing of the setups is done here: ui-backend.js is started as a
 * child process with Node, so every setup runs the same steps.
 *
 *   GET  <route>/detect            → what ui-backend.js detect writes (the GPUs, Ollama, Docker, the LAN addresses, ...); v0.8.19.199:
 *                                    the kept diagnosis of this PC, ?refresh=1 a new one
 *   POST <route>/run { choices, agreed } → { id, logFile } (409 while one runs; the choices are the window's, ui-backend.js planSteps;
 *                                    T195: 400 unless agreed, the terms asked first; T104: agreed is the `plan` of their answer, and
 *                                    ui-backend.js run sets up nothing unless it is the plan of these choices)
 *   GET  <route>/status?id=&from=  → { id, running, lines, from, progress, result } (the log from `from`; result once it ended)
 *   GET  <route>/strings           → the setup window's words in the UI language (servers/local/setup/i18n, English filling in;
 *                                    v0.8.18.5: Akane Chat's "Local LLM" screen is the window's layout and words)
 *   POST <route>/cancel { id }     → { cancelled } (v0.8.18.5: the window's [Stop]: the run and every process it started; the run ends once an
 *                                    update's files are put back)
 *   POST <route>/open-logs         → { opened, folder } (v0.8.18.5: the window's [Open the log folder], on this PC; 500 with the folder when it cannot be opened)
 *   POST <route>/devices { program } → { ok, program, devices, text } (v0.8.19.4: the window's [Find GPUs]: the GPUs the stable-diffusion.cpp
 *                                    program sees, ui-backend.js devices; "" = the image server's own program; nothing is changed)
 *   POST <route>/image-server { action, value } → { ok, action, lines } (v0.8.19.207: this PC's image server: action "remove" takes the
 *                                    model `value` out of it (with its files no other model uses; the server starts again), "try" draws a small test picture on its
 *                                    GPU `value` ("vulkan1"); ui-backend.js image-server; 409 while a setup runs)
 *
 * The log and the choices go where the window puts them (servers/local/logs/setup-<time>.log, the choices beside it). One
 * run at a time per server. English console text only.
 */
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serverDir, SERVER_DIRS } from "./install-layout.ts";
import { storedJson, storedObject } from "./stored-file.ts";
import { productLanguageOf } from "./product-languages.ts";

export const LOCAL_SETUP_ROUTE = "/api/admin/local-setup";
const LOCAL_SETUP_DETECT = "/api/admin/local-setup/detect";
/** v0.8.19.199: ui-backend.js detect's arguments: "refresh" for a new diagnosis. */
function detectArgs(refresh?: boolean): string[] { return refresh === true ? ["refresh"] : []; }
/** v0.8.19.199: whether the window asked for a new diagnosis (GET <route>/detect?refresh=1). */
function refreshAsked(url: string | undefined): boolean { return new URL(url ?? "/", "http://localhost").searchParams.get("refresh") === "1"; }
const LOCAL_SETUP_RUN = "/api/admin/local-setup/run";
const LOCAL_SETUP_STATUS = "/api/admin/local-setup/status";
const LOCAL_SETUP_STRINGS = "/api/admin/local-setup/strings";
const LOCAL_SETUP_CANCEL = "/api/admin/local-setup/cancel";
const LOCAL_SETUP_OPEN_LOGS = "/api/admin/local-setup/open-logs";
const LOCAL_SETUP_DEVICES = "/api/admin/local-setup/devices"; // v0.8.19.4
const LOCAL_SETUP_IMAGE_SERVER = "/api/admin/local-setup/image-server"; // v0.8.19.207
const LOCAL_SETUP_TERMS = "/api/admin/local-setup/terms"; // v0.8.22.96 (T77)
const LOCAL_SETUP_ROUTES = [LOCAL_SETUP_DETECT, LOCAL_SETUP_RUN, LOCAL_SETUP_STATUS, LOCAL_SETUP_STRINGS, LOCAL_SETUP_CANCEL, LOCAL_SETUP_OPEN_LOGS, LOCAL_SETUP_DEVICES, LOCAL_SETUP_IMAGE_SERVER, LOCAL_SETUP_TERMS];
export const LOCAL_SETUP_DETECT_TIMEOUT_MS = 600_000; // v0.8.19.199: a diagnosis may take minutes (until 0.8.19.198 two)
/** The lines sent per status answer at most (the screen asks again with `from`). */
const MAX_LINES_PER_STATUS = 400;

/**
 * v0.8.22.18 (R10): the words of the setup's window in one language, through the entry; null only when there is no such language.
 * A file that cannot be read is the request's error, which says what could not be done (the entry says which file, in the log).
 */
function wordsOf(file: string): Record<string, string> | null {
    try { return storedJson(file, storedObject) as Record<string, string> | null; }
    catch (error) { throw new LocalSetupError(500, `The words of the local servers' setup cannot be read: ${(error as Error).message}`); }
}
/** The ids of the items to remove as sent (a list of their ids), or a refusal (400): the one check of a removal's request. */
export function removalIdsOf(value: unknown): string[] {
    if (!Array.isArray(value) || !value.length || !value.every((id) => typeof id === "string" && id.trim())) throw new LocalSetupError(400, "ids must be a list of the items to remove.");
    return value as string[];
}
export class LocalSetupError extends Error {
    status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
}

export type LocalSetupRun = { id: string; logFile: string; resultFile: string; choicesFile: string; startedAt: string; child: ChildProcess | null; exitCode: number | null; error: string | null; cancelled?: boolean };
export type LocalSetupStatus = { id: string; running: boolean; lines: string[]; from: number; next: number; progress: string | null; result: Record<string, unknown> | null; exitCode: number | null; error: string | null; cancelled: boolean };

function stamp(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

/** T338: SIGTERM to every process of the group `pid` leads (a step that writes nothing ran on when only its parent was ended); whether there was such a group. */
function endGroup(pid: number | undefined): boolean {
    if (!pid) return false;
    try { process.kill(-pid, "SIGTERM"); return true; } catch { return false; }
}

/**
 * The runner of one server: `installRoot` is the deployment (install-layout), `language` the UI language (or a function reading it now) given to
 * ui-backend.js (the words of its summary and result), `node` the Node that runs the setups (this server's by default).
 */
export function createLocalSetupRunner({ installRoot, language = "en", node = process.execPath, spawnImpl = spawn, now = () => new Date() }: { installRoot: string; language?: string | (() => string); node?: string; spawnImpl?: typeof spawn; now?: () => Date }) {
    const languageNow = () => String((typeof language === "function" ? language() : language) || "en");
    const localDir = serverDir(installRoot, SERVER_DIRS.local);
    const backend = path.join(localDir, "setup", "ui-backend.js");
    const logsDir = path.join(localDir, "logs");
    let current: LocalSetupRun | null = null;

    function requireBackend(): void {
        if (!fs.existsSync(backend)) throw new LocalSetupError(503, `The setups of the local servers are not here (${backend}): this deployment has no servers/local.`);
    }

    /** ui-backend.js detect: what this PC has, as the setup window reads it; v0.8.19.199: the kept diagnosis, or (refresh, [Diagnose this PC again]) a new one. */
    async function detect(refresh?: boolean): Promise<Record<string, unknown>> { return ask("detect", detectArgs(refresh)); }
    /** v0.8.19.4: ui-backend.js devices: the GPUs the stable-diffusion.cpp program sees (the window's [Find GPUs]); "" = the image server's program. */
    async function devices(program: unknown): Promise<Record<string, unknown>> {
        if (program !== undefined && program !== null && typeof program !== "string") throw new LocalSetupError(400, "program must be a path (or empty: the image server's own).");
        return ask("devices", [String(program ?? "").trim()]);
    }
    /**
     * v0.8.19.207 (what only the commands of servers/local/command-line did): ui-backend.js image-server: a model out of this PC's
     * image server ("remove"), or a small test picture on one of its GPUs ("try"). Not while a setup runs (it may be setting the server up).
     */
    async function imageServer(action: unknown, value: unknown): Promise<Record<string, unknown>> {
        if ((action !== "remove" && action !== "try") || typeof value !== "string" || !value.trim()) throw new LocalSetupError(400, 'action must be "remove" (value: a model of the image server) or "try" (value: one of its GPUs).');
        notWhileRunning();
        return ask("image-server", [action, value.trim()]);
    }
    /**
     * v0.8.22.96 (T77: the terms of what a setup installs, shown and agreed to before it starts, were lost with the old windows in
     * 0.8.19.204): ui-backend.js terms: the lines naming what the choices install, each under its license or terms and where to
     * read them, and (T195) the question asked over them ({ question, lines }), in the window's language.
     */
    async function terms(choices: unknown, room = false, reached = false): Promise<Record<string, unknown>> { // T329: `reached`, the places were asked a moment ago for the same press (a lighter choice of [Auto setup])
        setupChoicesOf(choices); // v0.8.22.96 (R13)
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), "akanechat-local-terms-"));
        try {
            const file = path.join(folder, "choices.json");
            fs.writeFileSync(file, JSON.stringify(room ? { ...(choices as object), room: true, ...(reached ? { reached: true } : {}) } : choices)); // T305: room: the disks' room too ([Auto setup])
            const answer = await ask("terms", [file]);
            // T104: choices that cannot be set up are not asked: why, in the window's words (ui-backend.js termsAnswer)
            // T329: a place the plan takes from is not reached now: [Auto setup] (room) is given the places with the reason, to show them; any other screen the reason
            // a refusal of the choices after their places were asked (`reached`) is answered to [Auto setup] too, which then asks its lighter choices without asking the places again
            if (typeof answer.error === "string" && !(room && (Array.isArray(answer.reach) || answer.reached === true))) throw new LocalSetupError(400, answer.error);
            return answer;
        } finally { fs.rmSync(folder, { recursive: true, force: true }); }
    }
    /** What the setups put on this PC (ui-backend.js installed: installed.js installedList): its items, the disks' room. */
    async function installed(): Promise<Record<string, unknown>> { return ask("installed", []); }
    /**
     * Those items (their ids) off the disk and out of their servers (ui-backend.js remove: installed.js removeItems): { ok, removed,
     * failed, lines, list }. Not while a setup runs (it may be putting them there).
     */
    async function remove(ids: unknown, list: Record<string, unknown> | null = null): Promise<Record<string, unknown>> {
        const chosen = removalIdsOf(ids);
        notWhileRunning();
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), "akanechat-local-remove-"));
        try {
            const file = path.join(folder, "ids.json");
            fs.writeFileSync(file, JSON.stringify({ ids: chosen, list })); // `list`: the one just made (installed), not made again
            return await ask("remove", [file]);
        } finally { fs.rmSync(folder, { recursive: true, force: true }); }
    }
    /** T311 [Check for updates]: each thing's version now and the latest (ui-backend.js updates: updates.js checkUpdates; nothing is changed). */
    async function updates(): Promise<Record<string, unknown>> { return ask("updates", []); }
    /** T311 [Go back to the previous version]: a program's servers switched back to its folder kept (ui-backend.js rollback). Not while a setup runs. */
    async function rollBack(id: unknown): Promise<Record<string, unknown>> {
        if (typeof id !== "string" || !id.trim()) throw new LocalSetupError(400, "id must be the item of the previous version.");
        notWhileRunning();
        return ask("rollback", [id]);
    }
    /** The changes of this PC's servers wait while a setup runs (it may be setting them up): 409. Akane Chat asks it before a removal switches who uses the items. */
    function notWhileRunning(): void {
        if (current && current.exitCode === null && !current.error) throw new LocalSetupError(409, `A setup is running (started ${current.startedAt}); wait until it ends.`);
    }
    /** ui-backend.js <mode> <args...> <result.json> <language>, the result file read; its folder is removed however it ended. */
    async function ask(mode: string, args: string[]): Promise<Record<string, unknown>> {
        requireBackend();
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), "akanechat-local-setup-")), file = path.join(folder, `${mode}.json`);
        try {
            const ended = await endOf([backend, mode, ...args, file, languageNow()]).catch((error: Error) => { throw new LocalSetupError(500, `ui-backend.js ${mode} could not be started: ${error.message}`); });
            if (!fs.existsSync(file)) throw new LocalSetupError(500, `ui-backend.js ${mode} failed: ${ended}`);
            try { return JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>; }
            catch (error) { throw new LocalSetupError(500, `ui-backend.js ${mode} failed: ${(error as Error).message}`); }
        } finally { try { fs.rmSync(folder, { recursive: true, force: true }); } catch { /* temp */ } }
    }
    /** The program run to its end (ended itself after LOCAL_SETUP_DETECT_TIMEOUT_MS): its exit code and the last line it wrote to stderr. One that does not start is an error. */
    function endOf(args: string[]): Promise<string> {
        return new Promise((resolve, reject) => {
            const child = spawnImpl(node, args, { cwd: path.dirname(backend), stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
            let stderr = "";
            child.stderr?.on("data", (chunk) => { stderr = (stderr + String(chunk)).slice(-2000); });
            const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } }, LOCAL_SETUP_DETECT_TIMEOUT_MS);
            child.on("error", (error) => { clearTimeout(timer); reject(error); });
            child.on("close", (code) => { clearTimeout(timer); resolve(`exit code ${code}${stderr.trim() ? `: ${stderr.trim().split(/\r?\n/u).at(-1)}` : ""}`); });
        });
    }

    /**
     * Starts ui-backend.js run with the choices; refused (409) while one runs on this server. T104: with `plan`, the id of the plan
     * agreed to (the terms' answer); the run sets up nothing when it is not the plan of these choices.
     */
    function start(choices: unknown, plan: string): { id: string; logFile: string } {
        requireBackend();
        setupChoicesOf(choices); // v0.8.22.96 (R13)
        notWhileRunning();
        fs.mkdirSync(logsDir, { recursive: true });
        const started = now();
        // a second run within the same second (the tests, a quick retry) keeps its own log: a suffix when the stamp repeats
        let name = `setup-${stamp(started)}`;
        for (let n = 2; fs.existsSync(path.join(logsDir, `${name}.log`)) || fs.existsSync(path.join(logsDir, `${name}.choices.json`)); n += 1) name = `setup-${stamp(started)}-${n}`;
        const base = path.join(logsDir, name);
        const run: LocalSetupRun = { id: `${name.slice("setup-".length)}-${process.pid}`, logFile: `${base}.log`, resultFile: `${base}.result.json`, choicesFile: `${base}.choices.json`, startedAt: started.toISOString(), child: null, exitCode: null, error: null };
        fs.writeFileSync(run.choicesFile, JSON.stringify(choices, null, 2), "utf8");
        fs.rmSync(run.resultFile, { force: true });
        try {
            const child = spawnImpl(node, [backend, "run", run.choicesFile, run.logFile, run.resultFile, languageNow(), plan], { cwd: path.dirname(backend), stdio: ["ignore", "ignore", "pipe"], windowsHide: true, detached: process.platform !== "win32" });
            run.child = child; // T338: detached: a process group of its own, which cancel ends whole (Linux, macOS)
            let stderr = "";
            // v0.8.19.202: only the end of what it wrote is kept (the last line is what is shown). The slice used to be taken
            // of each piece, so all of a long setup's output stayed in memory until the next setup.
            child.stderr?.on("data", (chunk) => { stderr = (stderr + String(chunk)).slice(-2000); });
            child.on("error", (error) => { run.error = `ui-backend.js run could not be started: ${error.message}`; run.exitCode = 1; });
            child.on("close", (code) => {
                const ended = () => {
                    run.exitCode = code === null ? 1 : code;
                    if (code !== 0 && code !== 1 && stderr.trim()) run.error = stderr.trim().split(/\r?\n/u).at(-1) ?? null;
                };
                // T311: an update stopped in the middle leaves its model files kept beside. The run goes on until they are put back: an update, a removal
                // or a setup begun meanwhile would change the same files (notWhileRunning). The program is gone: nothing is left to end (cancel)
                run.child = null;
                if (run.cancelled) void recoverAfterStop().then(ended); else ended();
            });
        } catch (error) {
            run.error = `ui-backend.js run could not be started: ${error instanceof Error ? error.message : String(error)}`;
            run.exitCode = 1;
        }
        current = run;
        console.log(`[LocalSetup] a setup of the local servers started on this PC (log ${run.logFile}).`);
        return { id: run.id, logFile: run.logFile };
    }

    /** The log from line `from` (at most MAX_LINES_PER_STATUS), the download line being rewritten, and the result once it ended. */
    function status(id: string, from = 0): LocalSetupStatus {
        if (!current || current.id !== id) throw new LocalSetupError(404, "No such setup run (this server was started again, or the id is wrong).");
        const run = current;
        let lines: string[] = [];
        try { lines = fs.readFileSync(run.logFile, "utf8").split("\n"); if (lines.at(-1) === "") lines.pop(); } catch { lines = []; }
        const start = Math.max(0, Math.min(from, lines.length));
        const slice = lines.slice(start, start + MAX_LINES_PER_STATUS);
        let progress: string | null = null;
        try { progress = fs.readFileSync(`${run.logFile}.progress`, "utf8").trim() || null; } catch { progress = null; }
        let result: Record<string, unknown> | null = null;
        const running = run.exitCode === null && !run.error;
        if (!running) { try { result = JSON.parse(fs.readFileSync(run.resultFile, "utf8")) as Record<string, unknown>; } catch { result = null; } }
        return { id: run.id, running, lines: slice, from: start, next: start + slice.length, progress: running && !run.cancelled ? progress : null, result, exitCode: run.exitCode, error: run.error, cancelled: run.cancelled === true };
    }

    /**
     * v0.8.18.5: the window's words in the UI language (ui-backend.js loadStrings: the language's file over English; zh by its
     * script; an unknown language is English).
     */
    function strings(): Record<string, string> {
        const dir = path.join(localDir, "setup", "i18n");
        const read = (code: string): Record<string, string> | null => {
            const file = path.join(dir, `${code}.json`);
            return wordsOf(file);
        };
        const english = read("en");
        if (!english) throw new LocalSetupError(503, `The words of the local servers' setup are not here (${dir}): this deployment has no servers/local.`);
        // v0.8.22.102 (T84, R13): the language as everywhere (product-languages.ts); none of them, or none written: English
        const code = productLanguageOf(languageNow());
        const bundle = code && code !== "en" ? read(code) : null;
        return bundle ? { ...english, ...bundle } : english;
    }

    /** T311: after a run stopped from the window, the model files an update kept beside put back and their servers started (ui-backend.js recover). */
    function recoverAfterStop(): Promise<void> {
        return ask("recover", []).then((said) => { if ((said.restored as string[] | undefined)?.length) console.log(`[LocalSetup] the update was stopped: put back the files before it (${(said.restored as string[]).join(", ")}).`); },
            (error: Error) => console.error(`[LocalSetup] the files before the stopped update could not be put back: ${error.message}`));
    }
    /** v0.8.18.5: the window's [Stop]: the run and every process it started (taskkill /T on Windows, else its process group); a .part stays for the next run. */
    function cancel(id: string): { cancelled: boolean } {
        if (!current || current.id !== id) throw new LocalSetupError(404, "No such setup run (this server was started again, or the id is wrong).");
        const run = current;
        if (run.exitCode !== null || run.error) return { cancelled: false };
        run.cancelled = true;
        if (run.child) endProgram(run.child);
        console.log(`[LocalSetup] the setup of the local servers was stopped from the screen (log ${run.logFile}).`);
        return { cancelled: true };
    }
    /** The run's program and every process it started ended. */
    function endProgram(child: ChildProcess): void {
        const pid = child.pid;
        const endIt = () => { try { child.kill("SIGTERM"); } catch { /* gone */ } };
        if (process.platform === "win32" && pid) {
            try { spawnImpl("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }).on("error", endIt); } catch { endIt(); } // a program that is not there is told later, as an event
        } else if (!endGroup(pid)) endIt();
    }

    /** v0.8.18.5: the window's [Open the log folder]: the logs folder in this PC's file manager; when that cannot be started, the error says where the folder is. */
    async function openLogs(): Promise<{ opened: boolean; folder: string }> {
        fs.mkdirSync(logsDir, { recursive: true });
        const opener = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
        try {
            await new Promise<void>((resolve, reject) => {
                const child = spawnImpl(opener, [logsDir], { stdio: "ignore", detached: true, windowsHide: false });
                child.once("spawn", () => resolve()); child.on("error", reject); child.unref();
            });
        } catch (error) { throw new LocalSetupError(500, `The log folder could not be opened (${(error as Error).message}): ${logsDir}`); }
        return { opened: true, folder: logsDir };
    }

    return { detect, devices, imageServer, installed, remove, notWhileRunning, updates, rollBack, terms, start, status, strings, cancel, openLogs, localDir, backend };
}

export type LocalSetupRunner = ReturnType<typeof createLocalSetupRunner>;
/** T104: the id of a plan (ui-backend.js setupPlan: a SHA-256 in hexadecimal). */
const PLAN_ID = /^[0-9a-f]{64}$/u;
/** v0.8.22.96 (R13: of the run and of its terms): the setup window's choices, an object, or a refusal (400). */
function setupChoicesOf(choices: unknown): Record<string, unknown> {
    if (!choices || typeof choices !== "object" || Array.isArray(choices)) throw new LocalSetupError(400, "choices must be an object (the setup window's choices).");
    return choices as Record<string, unknown>;
}
/** v0.8.19.207: the routes whose POST asks ui-backend.js one thing of this PC and answers what it said (this PC's browser only). */
const LOCAL_SETUP_ASKED: Record<string, (runner: LocalSetupRunner, body: Record<string, unknown>) => Promise<Record<string, unknown>>> = {
    [LOCAL_SETUP_DEVICES]: (runner, body) => runner.devices(body.program), // v0.8.19.4: the GPUs the program sees
    [LOCAL_SETUP_IMAGE_SERVER]: (runner, body) => runner.imageServer(body.action, body.value),
    [LOCAL_SETUP_TERMS]: (runner, body) => runner.terms(body.choices, body.room === true, body.reached === true), // v0.8.22.96 (T77): what [Set up] is about to install, under its terms
};

/** The tools of the setups' routes: the server's own loopback check for writes, its JSON body reader and its JSON writer. */
type LocalSetupTools = {
    mutationAllowed: (req: never, res: never) => boolean;
    readJsonBody: (req: never) => Promise<Record<string, unknown>>;
    json: (res: never, status: number, body: unknown) => void;
    /** T311: the list an update's run brings, as the window is shown it (Akane Chat's server.ts shownList; Heaven's Door asks Akane Chat for it). */
    shownList?: (list: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>;
};
type LocalSetupJson = (res: unknown, status: number, body: unknown) => void;

/** v0.8.23.1 (T54): whether this request may use a route of this PC (the server's loopback check; it answers the refusal itself). */
function localSetupAllowed(req: unknown, res: unknown, tools: LocalSetupTools): boolean {
    return (tools.mutationAllowed as (a: unknown, b: unknown) => boolean)(req, res);
}
/** v0.8.23.1 (T54): the request's JSON body, through the server's reader. */
async function localSetupBody(req: unknown, tools: LocalSetupTools): Promise<Record<string, unknown>> {
    return await (tools.readJsonBody as (r: unknown) => Promise<Record<string, unknown>>)(req);
}
/** v0.8.23.1 (T54): answers a route's error: a LocalSetupError's status (else 500, written to the console) and its message. */
function answerLocalSetupError(res: unknown, json: LocalSetupJson, error: unknown): void {
    const status = error instanceof LocalSetupError ? error.status : 500;
    const message = error instanceof Error ? error.message : String(error);
    if (status >= 500) console.error(`[ERROR] [LocalSetup] ${message}`);
    json(res, status, { error: message });
}
/** v0.8.23.1 (T54): runs a route's answer; what it throws is answered as the route's error (answerLocalSetupError). */
async function answerOrFail(res: unknown, json: LocalSetupJson, answer: () => unknown): Promise<void> {
    try { await answer(); } catch (error) { answerLocalSetupError(res, json, error); }
}

/**
 * T311: the result of an update's run with the list after it, as the window is shown it (tools.shownList: Akane Chat's own, or
 * Heaven's Door's asking Akane Chat). When it cannot be shown, without it: the window reads the list then.
 */
async function shownResult(result: Record<string, unknown>, tools: LocalSetupTools): Promise<Record<string, unknown>> {
    const { list, ...rest } = result;
    try { return tools.shownList ? { ...rest, list: await tools.shownList(list as Record<string, unknown>) } : rest; }
    catch (error) { console.error(`[LocalSetup] the list after the update could not be shown (the window reads it): ${error instanceof Error ? error.message : String(error)}`); return rest; }
}
/** v0.8.23.1 (T54): GET detect, POST run and GET status: the diagnosis of this PC and the setup's run (this PC's browser only). */
async function handleSetupRunRoute(req: { method?: string; url?: string }, res: unknown, route: string, runner: LocalSetupRunner, tools: LocalSetupTools): Promise<boolean> {
    const json = tools.json as LocalSetupJson;
    if (route === LOCAL_SETUP_DETECT && req.method === "GET") {
        if (!localSetupAllowed(req, res, tools)) return true; // this PC's browser only: it tells what this PC has
        await answerOrFail(res, json, async () => json(res, 200, await runner.detect(refreshAsked(req.url)))); // v0.8.19.199: ?refresh=1
        return true;
    }
    if (route === LOCAL_SETUP_RUN && req.method === "POST") {
        if (!localSetupAllowed(req, res, tools)) return true;
        await answerOrFail(res, json, async () => {
            const body = await localSetupBody(req, tools);
            // T195: a setup installs things under their licenses and terms; it starts only when the screen asked them and was
            // answered yes, from every screen alike. T104: agreed is the plan asked (image-server-editor.js agreedToTerms sends the
            // `plan` of POST .../terms), which ui-backend.js run compares with the plan of the choices it is given
            if (typeof body.agreed !== "string" || !PLAN_ID.test(body.agreed)) throw new LocalSetupError(400, "The licenses and terms of what the setup installs were not agreed to (agreed: the plan of POST .../terms); nothing was started.");
            json(res, 200, runner.start(body.choices, body.agreed));
        });
        return true;
    }
    if (route === LOCAL_SETUP_STATUS && req.method === "GET") {
        if (!localSetupAllowed(req, res, tools)) return true;
        await answerOrFail(res, json, async () => {
            const query = new URL(req.url ?? "/", "http://127.0.0.1").searchParams;
            const from = Number(query.get("from") ?? "0");
            const said = runner.status(String(query.get("id") ?? ""), Number.isInteger(from) && from >= 0 ? from : 0);
            json(res, 200, said.result?.list ? { ...said, result: await shownResult(said.result, tools) } : said);
        });
        return true;
    }
    return false;
}

/** v0.8.23.1 (T54): POST of the routes that ask ui-backend.js one thing of this PC (LOCAL_SETUP_ASKED; this PC's browser only). */
async function handleAskedRoute(req: { method?: string }, res: unknown, route: string, runner: LocalSetupRunner, tools: LocalSetupTools): Promise<boolean> {
    // v0.8.19.4: the window's [Find GPUs]; v0.8.19.207: this PC's image server (this PC's browser only: they tell and change what this PC has)
    const asked = LOCAL_SETUP_ASKED[route];
    if (!asked || req.method !== "POST") return false;
    const json = tools.json as LocalSetupJson;
    if (!localSetupAllowed(req, res, tools)) return true;
    await answerOrFail(res, json, async () => {
        const body = await localSetupBody(req, tools);
        json(res, 200, await asked(runner, body));
    });
    return true;
}

/** v0.8.23.1 (T54): the window's GET strings, POST cancel and POST open-logs (v0.8.18.5: its words, its [Stop] and its [Open the log folder]). */
async function handleWindowRoute(req: { method?: string }, res: unknown, route: string, runner: LocalSetupRunner, tools: LocalSetupTools): Promise<boolean> {
    const json = tools.json as LocalSetupJson;
    if (route === LOCAL_SETUP_STRINGS && req.method === "GET") {
        await answerOrFail(res, json, () => json(res, 200, runner.strings()));
        return true;
    }
    if ((route === LOCAL_SETUP_CANCEL || route === LOCAL_SETUP_OPEN_LOGS) && req.method === "POST") {
        if (!localSetupAllowed(req, res, tools)) return true;
        await answerOrFail(res, json, async () => {
            if (route === LOCAL_SETUP_OPEN_LOGS) { json(res, 200, await runner.openLogs()); return; }
            const body = await localSetupBody(req, tools);
            json(res, 200, runner.cancel(String(body.id ?? "")));
        });
        return true;
    }
    return false;
}

/**
 * The three routes, the same in every server: `tools` are the server's own loopback check for writes (`mutationAllowed`),
 * its JSON body reader and its JSON writer. Returns true when the request was one of these routes.
 * v0.8.23.1 (CLAUDE.md R24, T54): split by role: the run's routes, the asked routes and the window's routes, in that order; then 405 or 404.
 */
export async function handleLocalSetupRoute(req: { method?: string; url?: string }, res: unknown, pathname: string, runner: LocalSetupRunner, tools: LocalSetupTools): Promise<boolean> {
    if (!pathname.startsWith(`${LOCAL_SETUP_ROUTE}/`)) return false;
    const route = pathname.split("?")[0];
    if (await handleSetupRunRoute(req, res, route, runner, tools)) return true;
    if (await handleAskedRoute(req, res, route, runner, tools)) return true;
    if (await handleWindowRoute(req, res, route, runner, tools)) return true;
    const json = tools.json as LocalSetupJson;
    json(res, LOCAL_SETUP_ROUTES.includes(route) ? 405 : 404, { error: LOCAL_SETUP_ROUTES.includes(route) ? "Method not allowed" : "Not found" });
    return true;
}
