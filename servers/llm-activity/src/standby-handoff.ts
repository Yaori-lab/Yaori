import { spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STANDBY_PATH } from "./standby.ts";

/**
 * v0.8.19.167: AI Model Activity hands its address to its standby (standby.ts) when the Launcher stops everything, and takes
 * it back when it starts. The standby runs on its own (not tied to this process or its console) in the temporary folder, so
 * no folder of Yaori is held while it waits (an update may replace them).
 */
const STANDBY_SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "standby.ts");
const QUIT_WAIT_MS = 5000;
/**
 * T228: the standby's output (its console: what its start steps could not start, and why) is added to this file, beside AI Model
 * Activity's own console log (data/log of its folder; an update keeps data/). The standby still runs in the temporary folder.
 */
export const STANDBY_LOG = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "log", "standby.txt");

/**
 * v0.8.19.191: the standby is told when it was left (--since, ms), so it says "stopping" until stop-all has finished after
 * that moment (standby.ts standbyStopping), however long the standby itself takes to start.
 */
export function leaveStandby(spawnFn: typeof spawn = spawn, logFile = STANDBY_LOG): void {
    mkdirSync(path.dirname(logFile), { recursive: true });
    const log = openSync(logFile, "a"); // T228: what its start steps could not start, and why (standby.ts startEverything)
    try {
        const child = spawnFn(process.execPath, [STANDBY_SCRIPT, "--since", String(Date.now())], { cwd: os.tmpdir(), detached: true, stdio: ["ignore", log, log], windowsHide: true });
        child.once("error", (error) => console.error(`[AI Model Activity] the standby could not be started: ${error.message}`));
        child.unref();
    } finally { closeSync(log); }
}

/** A standby on this port is asked to end, and waited for (up to 5 seconds) until the port answers no more. Nothing there: at once. */
export async function endStandby(port: number, fetchImpl: typeof fetch = fetch): Promise<boolean> {
    const base = `http://127.0.0.1:${port}${STANDBY_PATH}`;
    const standby = await fetchImpl(base, { signal: AbortSignal.timeout(1000) }).then((response) => response.ok, () => false);
    if (!standby) return false;
    await fetchImpl(`${base}/quit`, { method: "POST", signal: AbortSignal.timeout(1000) }).catch(() => undefined);
    for (const until = Date.now() + QUIT_WAIT_MS; Date.now() < until;) {
        if (!(await fetchImpl(base, { signal: AbortSignal.timeout(500) }).then(() => true, () => false))) {
            console.log("[AI Model Activity] its standby ended; this server takes the address back.");
            break;
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return true;
}
