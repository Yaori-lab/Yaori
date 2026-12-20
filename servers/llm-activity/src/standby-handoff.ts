import { spawn } from "node:child_process";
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
 * v0.8.19.191: the standby is told when it was left (--since, ms), so it says "stopping" until stop-all has finished after
 * that moment (standby.ts standbyStopping), however long the standby itself takes to start.
 */
export function leaveStandby(spawnFn: typeof spawn = spawn): void {
    const child = spawnFn(process.execPath, [STANDBY_SCRIPT, "--since", String(Date.now())], { cwd: os.tmpdir(), detached: true, stdio: "ignore", windowsHide: true });
    child.once("error", (error) => console.error(`[AI Model Activity] the standby could not be started: ${error.message}`));
    child.unref();
}

/** A standby on this port is asked to end, and waited for (up to 5 seconds) until the port answers no more. Nothing there: at once. */
export async function endStandby(port: number, fetchImpl: typeof fetch = fetch): Promise<boolean> {
    const base = `http://127.0.0.1:${port}${STANDBY_PATH}`;
    const standby = await fetchImpl(base, { signal: AbortSignal.timeout(1000) }).then((response) => response.ok, () => false);
    if (!standby) return false;
    await fetchImpl(`${base}/quit`, { method: "POST", signal: AbortSignal.timeout(1000) }).catch(() => undefined);
    for (const until = Date.now() + QUIT_WAIT_MS; Date.now() < until;) {
        if (!(await fetchImpl(base, { signal: AbortSignal.timeout(500) }).then(() => true, () => false))) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    console.log("[AI Model Activity] its standby ended; this server takes the address back.");
    return true;
}
