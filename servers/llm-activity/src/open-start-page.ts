import { spawn } from "node:child_process";

/**
 * v0.8.19.168: the page the start script asks for (YAORI_OPEN_URL, Windows), opened once this server has started. Until 0.8.19.167
 * the script opened it before the server started, and the browser showed an error page that looked stuck. Taken from the
 * environment when this file is loaded, so no program this server starts inherits it. Only a page of this computer is opened.
 */
const START_PAGE = process.env.YAORI_OPEN_URL ?? "";
// start-all's starting window (launcher/starting-window.js): closed once the page is opened
const STARTING_WINDOW = Number(process.env.YAORI_STARTING_WINDOW_PID) || 0;
delete process.env.YAORI_OPEN_URL;
delete process.env.YAORI_STARTING_WINDOW_PID;

export function startPageOf(url: string): string | null {
    return /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}(?:\/[^\s"&|<>^]*)?$/u.test(url) ? url : null;
}

/** Opens the start page once (Windows: as the script did, cmd's start) and closes start-all's starting window; false when there is none. */
export function openStartPage(url: string = START_PAGE, run: typeof spawn = spawn, windowPid: number = STARTING_WINDOW): boolean {
    const page = startPageOf(url);
    if (!page || process.platform !== "win32") return false;
    const child = run("cmd.exe", ["/d", "/c", "start", "\"\"", page], { stdio: "ignore", windowsHide: true, detached: true, windowsVerbatimArguments: true });
    child.once("error", (error) => console.error(`[Startup] the page ${page} could not be opened: ${error.message}`));
    child.unref();
    closeStartingWindow(windowPid);
    return true;
}

/** start-all's starting window ended (it may have closed itself already). */
function closeStartingWindow(pid: number): void {
    if (!pid) return;
    try { process.kill(pid); } catch { /* already closed */ }
}
