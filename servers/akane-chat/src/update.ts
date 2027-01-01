import { getConfiguredTimeZone, wallTimeInstant, zonedDateString, zonedParts } from "./time-zone.ts";
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { platformScript, runHiddenCmd, runShDetached, startedProcessEnv } from "./console-windows.ts";
import { storedJson, storedObject, storedOneOf, storedShape, storedStringAt, storedTime } from "./stored-file.ts";
import { PUBLIC_REPOSITORY } from "./yaori-github.ts";

/**
 * v0.8.19.225 (in place of update.cmd / update.sh, an update icon right of Settings in the menu and [Update Yaori] on
 * the first-run Settings page of a new version unzipped). Akane Chat:
 *   - asks GitHub for the latest release when it starts, and every day at 5:00 while it runs; a newer one marks the update icon
 *     (the red "!" of the chat list);
 *   - starts the Launcher's update (launcher/update.js, in a process of its own with a screen of its own, as the backup):
 *     the update icon downloads the latest release and updates this installation; [Update Yaori] updates the folder chosen (the
 *     one used until now) from this one;
 *   - lists the folders beside this one that hold an installation (the choices of [Update Yaori]).
 * v0.8.19.226: when GitHub cannot be reached, the newest Yaori-v<version>.zip of the user's Downloads folder is the update (the
 * check marks the icon for it, and the Launcher's update unpacks it from there).
 */
/** Yaori's public repository on GitHub (its releases; 0.9.7, T212: its Issues; T53: the only repository a Character writes on): yaori-github.ts. */
export { PUBLIC_REPOSITORY };
export const RELEASES_API = `https://api.github.com/repos/${PUBLIC_REPOSITORY}/releases/latest`;
/** T323: the public pages of Yaori's release notes: a version's (its Release, tag v<version>) and all versions' (the list). */
export const RELEASES_PAGE = `https://github.com/${PUBLIC_REPOSITORY}/releases`;
/** T323: the release notes of a newer version, for the update window (null: none newer). */
function releaseNotesOf(state: Pick<UpdateCheckState, "available" | "latest">): { latest: string; all: string } | null {
    return state.available && state.latest ? { latest: `${RELEASES_PAGE}/tag/v${state.latest}`, all: RELEASES_PAGE } : null;
}
const ASSET_RE = /^Yaori-v(\d+(?:\.\d+)+)\.zip$/u; // the product's ZIP (not the development package's)
const CHECK_HOUR = 5; // every day at 5:00 while it runs
const RUNNING_FOR_AT_MOST_MS = 2 * 60 * 60 * 1000; // a "running" record older than this is one cut by a power cut
const SCREEN_WAITED_MS = 20_000; // how long the answer to [Update] waits for the update's screen; the page goes on asking after it (updateRun)

export class UpdateError extends Error {
    readonly status: number;
    readonly code: string | undefined; // what the page says in its own words (the message stays English, for the log)
    readonly log: string | undefined; // the log those words name
    constructor(status: number, message: string, code?: string, log?: string) { super(message); this.status = status; this.code = code; this.log = log; }
}

/** -1, 0 or 1: version a before, as or after b (dotted numbers). */
export function compareVersions(a: string, b: string): number {
    const x = a.split(".").map(Number), y = b.split(".").map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
        const d = (x[i] || 0) - (y[i] || 0);
        if (d) return d < 0 ? -1 : 1;
    }
    return 0;
}
/** The version of the latest release's product ZIP; an Error when GitHub cannot say. */
export async function latestVersion(fetchImpl: typeof fetch = fetch): Promise<string> {
    const res = await fetchImpl(RELEASES_API, { headers: { Accept: "application/vnd.github+json", "User-Agent": "Yaori-update" }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const body = await res.json() as { tag_name?: unknown; assets?: Array<{ name?: unknown }> };
    const asset = (Array.isArray(body.assets) ? body.assets : []).find((item) => ASSET_RE.test(String(item.name)));
    if (!asset) throw new Error(`The latest release (${String(body.tag_name ?? "?")}) has no Yaori-v<version>.zip.`);
    return ASSET_RE.exec(String(asset.name))![1]!;
}

/**
 * v0.8.19.226 (when GitHub cannot be reached, the newest Yaori ZIP in the user's Downloads folder; the same lookup as the Launcher's
 * update.js): the user's default Downloads folder. Windows: the shell's own place for it (it may have been moved; PowerShell's
 * shell:Downloads, in UTF-8), else Downloads in the user's folder; Linux: XDG_DOWNLOAD_DIR of ~/.config/user-dirs.dirs, else ~/Downloads.
 */
const SHELL_DOWNLOADS = "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; [Console]::Out.Write((New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path)";
export async function downloadsFolder(platform: NodeJS.Platform = process.platform, home: string = os.homedir()): Promise<string> {
    if (platform === "win32") {
        const folder = await new Promise<string>((resolve) => {
            execFile("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", SHELL_DOWNLOADS], { encoding: "utf8", windowsHide: true, timeout: 30_000 }, (_error, stdout) => resolve(String(stdout ?? "").trim()));
        });
        return folder && path.win32.isAbsolute(folder) ? folder : path.win32.join(home, "Downloads");
    }
    try {
        const line = /^XDG_DOWNLOAD_DIR="([^"]+)"/mu.exec(readFileSync(path.join(home, ".config", "user-dirs.dirs"), "utf8"));
        if (line) return line[1]!.replace(/^\$HOME(?=\/|$)/u, home);
    } catch { /* no such file: the usual name */ }
    return path.join(home, "Downloads");
}
const DOWNLOADED_RE = /^Yaori-v(\d+(?:\.\d+)+)(?: \(\d+\))?\.zip$/u; // a browser names a second copy "... (1).zip"
/** The newest Yaori-v<version>.zip in a folder, or null. */
export function newestZipIn(folder: string): { version: string; file: string } | null {
    let names: string[] = [];
    try { names = readdirSync(folder); } catch { return null; }
    return names.flatMap((name) => { const match = DOWNLOADED_RE.exec(name); return match ? [{ version: match[1]!, file: path.join(folder, name) }] : []; })
        .sort((a, b) => compareVersions(b.version, a.version))[0] ?? null;
}

/** `from`: where the newer version is (GitHub's Releases, or a ZIP of the Downloads folder: `file`, v0.8.19.226). */
export type UpdateCheckState = { current: string; latest: string | null; available: boolean; checkedAt: string | null; error: string | null; from: "github" | "downloads" | null; file: string | null };
/** What the update window is answered: the state, and (T323) the release notes of the newer version. */
export type UpdateCheckAnswer = UpdateCheckState & { notes: { latest: string; all: string } | null };
/** The last 5:00 at or before `now`, in the time zone for all chats (T330; a day whose 5:00 does not exist takes the day before's). */
export function lastCheckHour(now: Date, timeZone = getConfiguredTimeZone()): Date {
    const hourOf = (daysBack: number) => wallTimeInstant(zonedDateString(zonedParts(new Date(now.getTime() - daysBack * 86_400_000), timeZone)), `${String(CHECK_HOUR).padStart(2, "0")}:00`, timeZone);
    const last = [0, 1, 2].map(hourOf).find((at) => at !== null && at <= now.getTime());
    return new Date(last ?? now.getTime());
}
/** Whether a check is due: none yet, or none since the last 5:00. */
export function checkDue(checkedAt: string | null, now: Date): boolean {
    return !checkedAt || Date.parse(checkedAt) < lastCheckHour(now).getTime();
}
type UpdateCheckDeps = { current: string; fetchImpl?: typeof fetch; now?: () => Date; downloaded?: () => Promise<{ version: string; file: string } | null> };
/** The newest ZIP of the user's Downloads folder (v0.8.19.226). */
async function downloadedZip(): Promise<{ version: string; file: string } | null> { return newestZipIn(await downloadsFolder()); }
/** The check of the latest release: its state, a check now, and the schedule (at the start, then each day at 5:00). */
export function createUpdateCheck(deps: UpdateCheckDeps): { state: () => UpdateCheckAnswer; check: () => Promise<UpdateCheckAnswer>; schedule: (everyMs?: number) => void } {
    const now = deps.now ?? (() => new Date());
    const state: UpdateCheckState = { current: deps.current, latest: null, available: false, checkedAt: null, error: null, from: null, file: null };
    /** GitHub could not say: a newer ZIP of the Downloads folder is the update (the error is kept: it says why). */
    const fromDownloads = async (): Promise<void> => {
        const zip = await (deps.downloaded ?? downloadedZip)().catch(() => null);
        const newer = Boolean(zip && compareVersions(zip.version, state.current) > 0);
        Object.assign(state, { available: newer, latest: newer ? zip!.version : null, from: newer ? "downloads" : null, file: newer ? zip!.file : null });
    };
    const run = async (): Promise<UpdateCheckAnswer> => {
        try {
            state.latest = await latestVersion(deps.fetchImpl);
            Object.assign(state, { available: compareVersions(state.latest, state.current) > 0, error: null, from: "github", file: null });
        } catch (error) {
            state.error = error instanceof Error ? error.message : String(error);
            await fromDownloads();
        }
        state.checkedAt = now().toISOString();
        return answer();
    };
    const answer = (): UpdateCheckAnswer => ({ ...state, notes: releaseNotesOf(state) });
    // check() keeps its error in the state: nothing of the schedule throws out of it
    const { check, schedule } = dailyCheck(run, () => state.checkedAt, now, () => {});
    return { state: answer, check, schedule };
}
/**
 * T191 (the model catalog is checked at the same times: model-catalog.ts): a check run one at a time, and its schedule (at the
 * start, then each day at 5:00, looked at every `everyMs`). A timer's error ends the program (console-log.ts): a failed check
 * of the schedule goes to `failed`, never out of the timer.
 */
export function dailyCheck<T>(run: () => Promise<T>, checkedAt: () => string | null, now: () => Date, failed: (error: unknown) => void): { check: () => Promise<T>; schedule: (everyMs?: number) => void } {
    let running: Promise<T> | null = null;
    const check = (): Promise<T> => (running ??= run().finally(() => { running = null; }));
    const tick = () => { if (checkDue(checkedAt(), now())) check().catch(failed); };
    const schedule = (everyMs = 60_000) => {
        const timer = setInterval(tick, everyMs);
        (timer as { unref?: () => void }).unref?.();
        tick();
    };
    return { check, schedule };
}

/** Whether a folder holds an installation (its Launcher and its Characters' folder). */
function holdsInstallation(folder: string): boolean {
    return existsSync(path.join(folder, "launcher", "launcher.js")) && existsSync(path.join(folder, "independent-characters"));
}
function versionOf(folder: string): string | null {
    // v0.8.20.13 (R10): through the one entry; null when that Launcher has no package.json or it names no version, an error when it cannot be read
    return storedJson(path.join(folder, "launcher", "package.json"), (value) => storedStringAt(storedObject(value), "version") ?? null);
}
function charactersIn(folder: string): number {
    try { return readdirSync(path.join(folder, "independent-characters"), { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).length; } catch { return 0; }
}
export type UpdateCandidate = { folder: string; version: string | null; characters: number };
/** The installations beside this one (in the same parent folder), the one with the most Characters first. */
export function updateCandidates(installRoot: string): UpdateCandidate[] {
    const own = path.resolve(installRoot), parent = path.dirname(own);
    let names: string[] = [];
    try { names = readdirSync(parent, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name); } catch { return []; }
    return names.map((name) => path.join(parent, name)).filter((folder) => folder !== own && holdsInstallation(folder))
        .map((folder) => ({ folder, version: versionOf(folder), characters: charactersIn(folder) }))
        .sort((a, b) => b.characters - a.characters || a.folder.localeCompare(b.folder));
}
/** Why a folder cannot be updated from this one: an UpdateError (400, with the code the page words), or null when it can. */
export function updateTargetProblem(installRoot: string, folder: unknown): UpdateError | null {
    if (typeof folder !== "string" || !folder.trim()) return new UpdateError(400, "Choose the folder of the Yaori you have been using.", "noFolder");
    if (!path.isAbsolute(folder.trim())) return new UpdateError(400, `The folder must be a full path: ${folder}`, "relative");
    const target = path.resolve(folder.trim());
    if (target === path.resolve(installRoot)) return new UpdateError(400, "This folder is the new version itself. Choose the folder of the Yaori you have been using.", "self");
    if (!holdsInstallation(target)) return new UpdateError(400, `This folder does not hold Yaori (launcher and independent-characters were not found): ${target}`, "notInstalled");
    return null;
}

type UpdateRecord = { state: "running" | "done" | "failed"; startedAt: string; url?: string; stopped?: boolean; logFile?: string };
/**
 * v0.8.22.6 (R10): the Launcher's record as Akane Chat reads it: its state, when it began (a time) and its page's address when there is one.
 * T275: whether it has stopped the installation, and its log, for a phone or a tablet that cannot open the update's screen (updateRun).
 */
const storedUpdateRecord = storedShape<UpdateRecord>({ state: storedOneOf("running", "done", "failed"), startedAt: storedTime, "url?": "string", "stopped?": "boolean", "logFile?": "string" });
/** The record of the Launcher's last update (null: none yet). v0.8.20.8: one that cannot be read is an error (it was "none yet", and an update could start beside a running one). */
function readRecord(installRoot: string): UpdateRecord | null {
    try { return storedJson(path.join(installRoot, "launcher", "data", "update-latest.json"), storedUpdateRecord); }
    catch (error) { throw new UpdateError(500, (error as Error).message); } // the entry throws its own error, which names the file
}
/**
 * T275 (an update whose program took more than 20 seconds to begin was told as "did not start", while it went on and stopped this
 * program): the update this program started last, by installation: when, and whether its program has ended. How long it takes to
 * begin is the PC's matter (PowerShell, Node.js, an antivirus): only its end without a record of its own means that it did not start.
 */
type StartedUpdate = { since: number; ended: boolean; told?: number };
const NOT_STARTED_SAID_MS = 60_000;
const startedUpdates = new Map<string, StartedUpdate>();
/** The record of the update started last (`started`; none started here: the record there is), or null while it has none yet. */
function ownRecord(installRoot: string, started: StartedUpdate | undefined): UpdateRecord | null {
    const record = readRecord(installRoot);
    return record && started && Date.parse(record.startedAt) < started.since - 1000 ? null : record;
}
/** What a page that follows the last update is answered (updateRun). */
export type UpdateRun = { state: UpdateRecord["state"]; startedAt: string; stopped: boolean; logFile: string | null; url: string | null };
/**
 * T275: the last update as the page that started it follows it: its state, when it began, whether it has stopped the installation,
 * its log and its screen's address (the Launcher's, opened on this PC only). null: none yet, also while the one started here has not
 * written its record (never the record of the one before it). Its program ended without one: it did not start, an UpdateError, said
 * to every page that asks for NOT_STARTED_SAID_MS (another page's question does not take it from the one that pressed [Update]);
 * after it the record is the one before, as when nothing was started.
 */
export function updateRun(installRoot: string, now = Date.now()): UpdateRun | null {
    const started = startedUpdates.get(installRoot), ended = started?.ended; // asked before the record is read: it is written before the program ends
    const record = ownRecord(installRoot, started);
    if (record) return { state: record.state, startedAt: record.startedAt, stopped: record.stopped === true, logFile: record.logFile ?? null, url: record.url ?? null };
    if (!ended) return null;
    started!.told ??= now;
    if (now - started!.told >= NOT_STARTED_SAID_MS) { startedUpdates.delete(installRoot); return updateRun(installRoot, now); }
    const log = path.join(installRoot, "launcher", "data", "log", "update-latest.log");
    throw new UpdateError(500, `The update did not start (its log: ${log}).`, "not_started", log);
}
/** T275: when the update that runs began (null: none runs), for the pages of a chat it stops (they come back when it is done). */
export function updateRunningSince(installRoot: string): string | null {
    const record = ownRecord(installRoot, startedUpdates.get(installRoot));
    return record?.state === "running" && Date.now() - Date.parse(record.startedAt) < RUNNING_FOR_AT_MOST_MS ? record.startedAt : null;
}
/** Runs the Launcher's update.cmd (Windows: hidden) / update.sh in a process of its own: it stops this program. `onEnd`: it has ended (while this program runs). */
function runLauncherUpdate(launcherDir: string, env: Record<string, string>, onEnd: () => void, platform: NodeJS.Platform = process.platform): void {
    const started = startedProcessEnv({ YAORI_NO_BROWSER: "1", ...env });
    if (platform === "win32") { runHiddenCmd(launcherDir, "update.cmd", started, { wait: "script", onExit: onEnd }); return; }
    runShDetached(launcherDir, platformScript("update.cmd", platform), started, { onExit: onEnd });
}
type StartDeps = { run?: (launcherDir: string, env: Record<string, string>, onEnd: () => void) => void; now?: () => number; waitMs?: number };
/** An update that runs (its record "running" and not hours old), or one started here that has not written its record yet, refuses another. */
function refuseWhileRunning(installRoot: string, now: number): void {
    const started = startedUpdates.get(installRoot), before = ownRecord(installRoot, started);
    const since = before ? (before.state === "running" ? Date.parse(before.startedAt) : null) : started && !started.ended ? started.since : null;
    if (since !== null && now - since < RUNNING_FOR_AT_MOST_MS) throw new UpdateError(409, "An update is already running.", "running");
}
/** T266: what the update window takes from the Launcher's node-runtime.js; null when this installation's Launcher has none. */
type NodeRuntime = {
    nodeState: (root: string) => Omit<NodeRuntimeState, "lts" | "notLts" | "skip">;
    nodeSkipped: (root: string) => boolean;
    keepNodeChoice: (root: string, skip: boolean) => void;
};
function launcherNodeRuntime(installRoot: string): NodeRuntime | null {
    const file = path.join(installRoot, "launcher", "node-runtime.js");
    return existsSync(file) ? createRequire(import.meta.url)(file) as NodeRuntime : null;
}
/** T323: what the Launcher does with [Do not update Node.js] (node-runtime.js keeps it); one it cannot read or write is an UpdateError that names the file, said in the log too (R10). */
function nodeChoice<T>(asked: () => T): T {
    try { return asked(); } catch (error) {
        console.error(`[ERROR] [Update] [Do not update Node.js]: ${(error as Error).message}`);
        throw new UpdateError(500, (error as Error).message);
    }
}
/** T323: keeps [Do not update Node.js] of the update window as checked or not, for the next updates and starts. */
export function keepNodeChoice(installRoot: string, skip: unknown): void {
    if (typeof skip !== "boolean") throw new UpdateError(400, "skip must be true or false.");
    nodeChoice(() => launcherNodeRuntime(installRoot)?.keepNodeChoice(installRoot, skip));
}
/** What the update does, for update.cmd / update.sh: that folder from this one, or the latest release downloaded into this one. */
function updateEnv(installRoot: string, how: UpdateHow): Record<string, string> {
    if (how.target) return { YAORI_UPDATE_TARGET: how.target, YAORI_UPDATE_BACK: how.back };
    const skipped = nodeChoice(() => launcherNodeRuntime(installRoot)?.nodeSkipped(installRoot)) === true; // T323: [Do not update Node.js], as it is kept now
    // T323: checked on another device since this window read it: the window says so and shows it
    if (how.node && skipped) throw new UpdateError(409, "[Do not update Node.js] is checked.", "node_skipped");
    // T266: the Node.js running (A58-01: and its program, to start Yaori on again when the new one fails)
    if (how.node) return { YAORI_UPDATE_NODE: process.versions.node, YAORI_UPDATE_NODE_FROM: process.execPath, YAORI_UPDATE_BACK: how.back };
    // T323: the latest release with the Node.js running, which the update follows with the new release's, unless [Do not update Node.js] is checked
    const skip: Record<string, string> = skipped ? { YAORI_UPDATE_NODE_SKIP: "1" } : {};
    return { YAORI_UPDATE_DOWNLOAD: "1", YAORI_UPDATE_NODE_FROM: process.execPath, ...skip, YAORI_UPDATE_BACK: how.back };
}
/** What the update does: the latest release (nothing given), this release into the folder `target`, or (T266) the Node.js. */
type UpdateHow = { target?: string; node?: boolean; back: string };
/** The address of the screen of the update just started, once its record has one; null when it is still on its way after the wait (the page goes on asking: updateRun); an UpdateError when it did not start. */
async function screenOf(installRoot: string, since: number, deps: StartDeps): Promise<string | null> {
    const now = deps.now ?? Date.now;
    for (const until = since + (deps.waitMs ?? SCREEN_WAITED_MS); now() < until;) {
        const run = updateRun(installRoot);
        if (run?.url) return run.url;
        await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return null;
}
/**
 * Starts the Launcher's update (`target`: that folder from this one; none: the latest release downloaded into this one) and
 * waits for its screen; its address (null: it is still on its way, screenOf). Refused while one runs.
 */
export async function startUpdate(installRoot: string, how: UpdateHow, deps: StartDeps = {}): Promise<string | null> {
    const since = (deps.now ?? Date.now)();
    refuseWhileRunning(installRoot, since);
    const launcherDir = path.join(installRoot, "launcher");
    if (!existsSync(path.join(launcherDir, "update.js"))) throw new UpdateError(409, `The Launcher's update was not found: ${launcherDir}`);
    const started: StartedUpdate = { since, ended: false }, env = updateEnv(installRoot, how);
    (deps.run ?? runLauncherUpdate)(launcherDir, env, () => { started.ended = true; });
    startedUpdates.set(installRoot, started);
    return screenOf(installRoot, since, deps);
}

/** T323: nodejs.org's list of every Node.js release: its version, its date and its LTS name (false: not an LTS release). */
const NODE_RELEASES = "https://nodejs.org/dist/index.json";
type NodeRelease = { version: string; date: string; lts: string | false };
function isNodeRelease(value: unknown): value is NodeRelease {
    if (typeof value !== "object" || value === null) return false;
    const { version, date, lts } = value as Partial<Record<keyof NodeRelease, unknown>>;
    return typeof version === "string" && /^v\d+\.\d+\.\d+/u.test(version) && typeof date === "string" && (lts === false || typeof lts === "string");
}
/** A release's three numbers, for compareVersions ("v27.0.0-alpha.0.6.0": 27.0.0). */
const numbersOf = (release: NodeRelease): string => /\d+\.\d+\.\d+/u.exec(release.version)![0];
/** The newest first: by the numbers, then by the date (the alphas of one version). */
const newestFirst = (a: NodeRelease, b: NodeRelease): number => compareVersions(numbersOf(b), numbersOf(a)) || b.date.localeCompare(a.date);
/** The newest release after the newest LTS one (an alpha, or a release before it becomes LTS); null when there is none. An Error for a list of another form. */
function newerThanLts(list: unknown): string | null {
    if (!Array.isArray(list) || !list.every(isNodeRelease)) throw new Error("the list has another form");
    const newest = [...list].sort(newestFirst), lts = newest.find((release) => release.lts !== false);
    if (!lts) throw new Error("the list has no LTS release");
    return newest.find((release) => release.lts === false && compareVersions(numbersOf(release), numbersOf(lts)) > 0)?.version.slice(1) ?? null;
}
/**
 * T323: the number of the newest Node.js that is not LTS yet, for the update window's sentence on why Yaori does not use it. Asked of
 * nodejs.org at the start and each day at 5:00 (dailyCheck), and by askIfUnknown (the window's check) while the last question failed.
 * Nothing waits for it: without an answer `newer` is null and the sentence has no number (a device without the internet too).
 */
export function createNodeReleaseCheck(deps: { fetchImpl?: typeof fetch; now?: () => Date } = {}): { newer: () => string | null; askIfUnknown: () => void; schedule: (everyMs?: number) => void } {
    const now = deps.now ?? (() => new Date());
    const state: { newer: string | null; known: boolean; checkedAt: string | null } = { newer: null, known: false, checkedAt: null };
    const run = async (): Promise<void> => {
        try {
            const res = await (deps.fetchImpl ?? fetch)(NODE_RELEASES, { headers: { Accept: "application/json", "User-Agent": "Yaori-update" }, signal: AbortSignal.timeout(30_000) });
            if (!res.ok) throw new Error(`nodejs.org answered ${res.status}`);
            Object.assign(state, { newer: newerThanLts(await res.json()), known: true });
        } catch (error) {
            Object.assign(state, { newer: null, known: false });
            console.log(`[Update] the list of Node.js releases was not read (the update window names no number): ${error instanceof Error ? error.message : String(error)}`);
        }
        state.checkedAt = now().toISOString();
    };
    const { check, schedule } = dailyCheck(run, () => state.checkedAt, now, () => {}); // run() keeps its error: nothing is thrown out of it
    return { newer: () => state.newer, askIfUnknown: () => { if (!state.known) void check(); }, schedule };
}

/**
 * T266: the update window's Node.js (launcher/node-runtime.js): the one running and the one node-runtime.txt names. T323: `lts`,
 * whether the one running is an LTS release (Node.js says it of itself), `notLts`, the newest one that is not LTS yet (null: not known, or none), and `skip`, whether [Do not update Node.js] is checked.
 */
export type NodeRuntimeState = { running: string; inside: boolean; version: string; installed: boolean; current: boolean; older: boolean; download: { url: string } | null; license: string; lts: boolean; notLts: string | null; skip: boolean };
/** T266: the Node.js of the update window; null when this installation's Launcher has no node-runtime.js (nothing shown then). */
export function nodeRuntimeState(installRoot: string, notLts: string | null = null): NodeRuntimeState | null {
    const runtime = launcherNodeRuntime(installRoot);
    if (!runtime) return null;
    const { running, inside, version, installed, current, older, download, license } = runtime.nodeState(installRoot);
    return { running, inside, version, installed, current, older, download: download && { url: download.url }, license, lts: Boolean(process.release.lts), notLts, skip: nodeChoice(() => runtime.nodeSkipped(installRoot)) };
}
