import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { markStarting } from "./instance-lock.ts";
import { storedJson, storedObject, storedObjectAt, storedStringAt, storedText } from "./stored-file.ts";

/**
 * v0.8.10.5: whether the console windows of started processes are shown. One setting for the whole installation,
 * in the Launcher's config/settings.json: `consoleWindows.characters` (the Characters) and `consoleWindows.screens`
 * (Akane Chat, LLM Activity, Heaven's Door, Crazy Diamond), each "hidden" (default) or "visible".
 * Every part that starts a process (Launcher, Akane Chat, Heaven's Door, Crazy Diamond) follows it.
 * This file is identical in Akane Chat, Heaven's Door and Crazy Diamond.
 */
export type ConsoleKind = "characters" | "screens";
type SpawnFn = typeof spawn;

/**
 * v0.8.20.12: without the Launcher's settings file, hidden. A settings file that cannot be read, or whose consoleWindows item of
 * this kind is not "hidden" or "visible" (what the Launcher itself requires of its settings), is an error; it was "hidden" too.
 */
export function consoleHidden(installRoot: string, kind: ConsoleKind): boolean {
    return storedJson(path.join(installRoot, "launcher", "config", "settings.json"), (settings) => consoleWindowOf(settings, kind)) !== "visible";
}
function consoleWindowOf(settings: unknown, kind: ConsoleKind): "hidden" | "visible" {
    const windows = storedObjectAt(storedObject(settings), "consoleWindows");
    const value = windows && storedStringAt(windows, kind);
    if (value !== "hidden" && value !== "visible") throw new Error(`"consoleWindows.${kind}" is not "hidden" or "visible"`);
    return value;
}

/**
 * v0.8.10.5.1: a hidden console. A detached cmd.exe has no console at all, so Windows gives the node.exe started by
 * start.cmd a new, visible console of its own (windowsHide cannot reach it). Instead, PowerShell's
 * Start-Process -WindowStyle Hidden creates cmd.exe with its own hidden console, which node.exe then shares. The
 * PowerShell step itself runs without a window (no flash). The started cmd.exe is not tied to the starter, so it
 * keeps running after the starter exits. With `wait`, PowerShell waits and exits with the script's exit code.
 * T275: -Wait waits for every program the script started too; "script": only for the script itself (the update's starts Yaori
 * again, and PowerShell would stay as long as that runs).
 */
type Wait = boolean | "script";
const WAIT_ENDS = { true: "exit $p.ExitCode", script: "$p.WaitForExit(); exit 0", false: "exit 0" };
export function hiddenCmdPowerShell(directory: string, script: string, wait: Wait = false): string[] {
    const quote = (value: string) => `'${value.replace(/'/gu, "''")}'`;
    const command = [
        "$ErrorActionPreference = 'Stop'",
        `$p = Start-Process -FilePath $env:ComSpec -ArgumentList '/d','/s','/c',${quote(script)} -WorkingDirectory ${quote(directory)} -WindowStyle Hidden -PassThru${wait === true ? " -Wait" : ""}`,
        WAIT_ENDS[`${wait}`],
    ].join("; ");
    return ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(command, "utf16le").toString("base64")];
}

export function runHiddenCmd(directory: string, script: string, env: NodeJS.ProcessEnv, options: { wait?: Wait; onExit?: (code: number | null) => void; spawnFn?: SpawnFn } = {}): void {
    const spawnFn = options.spawnFn ?? spawn;
    const child = spawnFn("powershell.exe", hiddenCmdPowerShell(directory, script, options.wait), { cwd: directory, stdio: "ignore", windowsHide: true, env });
    // v0.8.10.5.2: a PowerShell that cannot be started is logged instead of ending this process.
    child.once("error", (error) => { console.error(`[Start] ${path.join(directory, script)} could not be started: ${error.message}`); });
    if (options.onExit) {
        let reported = false;
        const report = (code: number | null) => { if (!reported) { reported = true; options.onExit!(code); } };
        child.once("error", () => report(null));
        child.once("exit", (code) => report(code));
    }
    // v0.8.13.63: never kept waiting for. Akane Chat's whole shutdown runs stop-all.cmd this way, and stop-all.cmd waits
    // for Akane Chat itself to end: waiting for it kept Akane Chat alive (its lock held) after "Quit everything", so the
    // next start-all.cmd took it for running and did not start it. Its exit is still reported while the starter runs.
    child.unref?.();
}

/**
 * Names defined in the starter's own .env (in its working directory; Heaven's Door loads it with --env-file).
 * Comments and blank lines are skipped. No file: no names.
 */
export function starterOwnEnvNames(starterDirectory: string = process.cwd()): Set<string> {
    const file = path.join(starterDirectory, ".env");
    const names = new Set<string>();
    const text = storedText(file); // v0.8.20.12: no .env: no names; one that cannot be read is an error (it was "no names")
    if (text === null) return names;
    for (const line of text.split(/\r?\n/u)) {
        const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/u.exec(line);
        if (match) names.add(match[1]!);
    }
    return names;
}

/**
 * The environment a started process receives: the starter's environment without every variable its own .env
 * defines (so e.g. an API-key line there never reaches a Character), plus `extraEnv`. OS variables (PATH,
 * SystemRoot, ComSpec, TEMP, ...) stay unless that .env defines them. Names compare case-insensitively on Windows.
 */
export function startedProcessEnv(extraEnv: Record<string, string> = {}, starterDirectory: string = process.cwd(), baseEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
    const own = starterOwnEnvNames(starterDirectory);
    const fold = (name: string) => process.platform === "win32" ? name.toUpperCase() : name;
    const removed = new Set([...own].map(fold));
    const env: NodeJS.ProcessEnv = {};
    for (const [name, value] of Object.entries(baseEnv)) if (!removed.has(fold(name)) && !CHARACTER_TOKEN_ENV.test(name)) env[name] = value;
    return { ...env, ...extraEnv };
}

/**
 * v0.8.15.8: the tokens Akane Chat keeps for every Character (YAORI_CHARACTER_<ID>_TOKEN, from
 * config/independent-character-secrets.cmd) never reach a started process. Before, every Character and screen Akane
 * Chat started received all of them, so one Character could have spoken to Akane Chat as another. A Character's own
 * token is YAORI_CHARACTER_TOKEN in its own .env.
 */
const CHARACTER_TOKEN_ENV = /^YAORI_CHARACTER_.+_TOKEN$/iu;

/**
 * Windows: runs the folder's own start.cmd, its console shown or hidden per the setting. With a hidden console,
 * YAORI_HIDDEN_CONSOLE=1 tells start.cmd not to wait for a key press on errors (nobody could press it); the reason
 * is in the process's log instead. The started process does not receive the starter's own .env values
 * (startedProcessEnv).
 */
export function startCmdDetached(directory: string, installRoot: string, kind: ConsoleKind, extraEnv: Record<string, string> = {}, spawnFn: SpawnFn = spawn): void {
    const hidden = consoleHidden(installRoot, kind);
    const env: NodeJS.ProcessEnv = startedProcessEnv(extraEnv);
    if (hidden) {
        env.YAORI_HIDDEN_CONSOLE = "1";
        runHiddenCmd(directory, "start.cmd", env, { spawnFn });
        return;
    }
    delete env.YAORI_HIDDEN_CONSOLE;
    const child = spawnFn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "start.cmd"], { cwd: directory, detached: true, stdio: "ignore", windowsHide: false, env });
    child.unref();
}

/**
 * v0.8.13.61: Linux is supported. Each component ships start.sh next to start.cmd (and the Launcher stop-all.sh next to
 * stop-all.cmd); on Linux the .sh one runs. There are no console windows: it runs under /bin/sh (a lost executable bit
 * does not matter) in its own session (detached), with no output here (each program writes its own data/log/console.txt),
 * the same way the Launcher starts it. A missing script is an error here, not a silent failure of /bin/sh.
 */
export function platformScript(windowsScript: string, platform: NodeJS.Platform = process.platform): string {
    return platform === "win32" ? windowsScript : windowsScript.replace(/\.cmd$/iu, ".sh");
}

/**
 * T333: a folder's start script as it is told to a person (a start that failed, a screen that did not come up): its path from the
 * installation folder, with this platform's script and separators (Windows servers\\d4c\\start.cmd, otherwise servers/d4c/start.sh).
 */
export function startScriptShown(installRoot: string, directory: string, platform: NodeJS.Platform = process.platform): string {
    const form = platform === "win32" ? path.win32 : path.posix;
    return form.join(...path.relative(installRoot, directory).split(path.sep), platformScript("start.cmd", platform));
}

export function runShDetached(directory: string, script: string, env: NodeJS.ProcessEnv, options: { onExit?: (code: number | null) => void; spawnFn?: SpawnFn } = {}): void {
    if (!existsSync(path.join(directory, script))) throw new Error(`${path.join(directory, script)} was not found.`);
    const spawnFn = options.spawnFn ?? spawn;
    const child = spawnFn("/bin/sh", [script], { cwd: directory, detached: true, stdio: "ignore", env });
    child.once("error", (error) => { console.error(`[Start] ${path.join(directory, script)} could not be started: ${error.message}`); });
    if (options.onExit) {
        let reported = false;
        const report = (code: number | null) => { if (!reported) { reported = true; options.onExit!(code); } };
        child.once("error", () => report(null));
        child.once("exit", (code) => report(code));
    }
    // Never kept waiting for: the whole shutdown's stop-all.sh waits for this very process (Akane Chat) to end, so a
    // starter that waited for it would never end. Its exit is still reported while the starter runs.
    child.unref();
}

/**
 * Starts a folder's own start script on this platform: Windows start.cmd (startCmdDetached, unchanged), Linux start.sh.
 * "hidden" still sets YAORI_HIDDEN_CONSOLE=1 on Linux (the script never waits for a key either way).
 */
export function startScriptDetached(directory: string, installRoot: string, kind: ConsoleKind, extraEnv: Record<string, string> = {}, spawnFn: SpawnFn = spawn, platform: NodeJS.Platform = process.platform): void {
    const notStarted = markStarting(directory, installRoot); // T296: before the start, so that a stop right after it waits for the program's lock; refused while everything is being stopped
    try { startScriptOf(directory, installRoot, kind, extraEnv, spawnFn, platform); }
    catch (error) { notStarted(); throw error; }
}
function startScriptOf(directory: string, installRoot: string, kind: ConsoleKind, extraEnv: Record<string, string>, spawnFn: SpawnFn, platform: NodeJS.Platform): void {
    if (platform === "win32") { startCmdDetached(directory, installRoot, kind, extraEnv, spawnFn); return; }
    const env: NodeJS.ProcessEnv = startedProcessEnv(extraEnv);
    if (consoleHidden(installRoot, kind)) env.YAORI_HIDDEN_CONSOLE = "1";
    else delete env.YAORI_HIDDEN_CONSOLE;
    runShDetached(directory, platformScript("start.cmd", platform), env, { spawnFn });
}
