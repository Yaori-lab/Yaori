import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";

/**
 * T346 (right after an update every Character starts at once, and Akane Chat, which they all need, got no CPU for seconds at a time:
 * the chat page could not be used): a Character that starts gives way to the other programs (priority "below normal") until it is connected to Akane
 * Chat, or until OVER_AFTER_MS has passed, connected or not; then it has the priority it was started with. One that ends before
 * leaves nothing behind: the priority is the process's own (Linux: its session's, which the Launcher starts for it alone).
 * Only where it can be put back without an administrator's rights: on Windows the process's priority; on Linux, where nobody else
 * may raise a process's nice value again, the one of its autogroup. Elsewhere (macOS, a Linux without autogroups, a Character started
 * by hand in a terminal, whose session is the terminal's) the priority is left as it is.
 */
const LOWER = os.constants.priority.PRIORITY_BELOW_NORMAL;
const OVER_AFTER_MS = 120_000;
/** Linux lets one autogroup of the whole system be changed per 0.1 s (EAGAIN to the others). */
const AGAIN_MS = 150;
const AUTOGROUP = "/proc/self/autogroup";

type Priority = { now: () => number; set: (value: number) => void };
const PROCESS: Priority = { now: () => os.getPriority(), set: (value) => os.setPriority(value) };
const SESSION: Priority = {
    now: () => Number(/ nice (-?\d+)/u.exec(readFileSync(AUTOGROUP, "utf8"))?.[1]),
    set: (value) => writeFileSync(AUTOGROUP, String(value)),
};
/** Whether this process began its session (/proc/self/stat: after the name in brackets, the state, the parent, the group, the session). */
function ownSession(): boolean {
    const stat = readFileSync("/proc/self/stat", "utf8");
    return Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[3]) === process.pid;
}
/** The priority that can be lowered and put back here, or null. */
function priorityHere(): Priority | null {
    if (process.platform === "win32") return PROCESS;
    return process.platform === "linux" && existsSync(AUTOGROUP) && ownSession() ? SESSION : null;
}

let again: NodeJS.Timeout | null = null;
/** Sets it, later when the system says "again"; only the last value asked for is set. */
function setPriority(priority: Priority, value: number): void {
    if (again) clearTimeout(again);
    again = null;
    try { priority.set(value); }
    catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EAGAIN") throw error;
        again = setTimeout(() => { attempt(() => setPriority(priority, value)); }, AGAIN_MS + Math.random() * AGAIN_MS);
        again.unref();
    }
}
/** A priority that cannot be read or set never stops the Character: it is said in the log. */
function attempt(change: () => void): void {
    try { change(); }
    catch (error) { console.warn(`[Startup] the priority of this process could not be changed: ${error instanceof Error ? error.message : String(error)}`); }
}

let putBack = (): void => {};
/** The Character starts: lowers the priority until startIsOver(). One started lower already (by its user) stays as it is. */
export function giveWayWhileStarting(): void {
    attempt(() => {
        const priority = priorityHere(), before = priority?.now() ?? LOWER;
        if (!priority || !(before < LOWER)) return;
        const limit: NodeJS.Timeout = setTimeout(startIsOver, OVER_AFTER_MS);
        limit.unref();
        putBack = () => { clearTimeout(limit); attempt(() => setPriority(priority, before)); };
        setPriority(priority, LOWER);
    });
}
/** The start is over: the priority of before, once (each later connection finds nothing to put back). */
export function startIsOver(): void {
    const back = putBack;
    putBack = () => {};
    back();
}
