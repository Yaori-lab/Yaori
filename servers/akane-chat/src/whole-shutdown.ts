import { platformScript, runHiddenCmd, runShDetached, startedProcessEnv } from "./console-windows.ts";
import { existsSync } from "node:fs";
import path from "node:path";

/**
 * v0.8.10.3.6: "Shut down everything" from Akane Chat's power button.
 * Akane Chat never stops a Character itself: it only runs the Launcher's own stop procedure (the same as
 * stop-all.cmd), and the Launcher stops everything it started (v0.8.13.43-44: screens and Characters at once, then Akane Chat, then LLM Activity). Later, that procedure is where each Character will be asked whether it
 * may stop (for example while it is connected to a body).
 */
export type WholeShutdownDeps = {
    installRoot: string;
    /** Runs the Launcher's stop procedure in `launcherDir` and reports its exit code. */
    runLauncherStop(launcherDir: string, onExit: (code: number | null) => void): void;
    onFailed(logPath: string): void;
};

export class WholeShutdownError extends Error {
    readonly status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
}

let running = false;

export function launcherDirectory(installRoot: string): string { return path.join(installRoot, "launcher"); }
export function launcherLogPath(installRoot: string): string { return path.join(launcherDirectory(installRoot), "data", "log", "launcher-latest.log"); }

/** Starts the Launcher's stop procedure once; a second request while it runs joins it. */
export function requestWholeShutdown(deps: WholeShutdownDeps): { accepted: boolean } {
    const dir = launcherDirectory(deps.installRoot);
    if (!existsSync(path.join(dir, "launcher.js")) || !existsSync(path.join(dir, platformScript("stop-all.cmd")))) {
        throw new WholeShutdownError(409, `The Launcher was not found: ${dir}`);
    }
    if (running) return { accepted: false };
    running = true;
    try {
        deps.runLauncherStop(dir, (code) => {
            running = false;
            // Success ends with Akane Chat itself being stopped by the Launcher. If the Launcher ends without
            // that (a Character did not stop, a settings error, ...), the page is told where the record is.
            if (code !== 0) deps.onFailed(launcherLogPath(deps.installRoot));
        });
    } catch (error) {
        running = false;
        throw new WholeShutdownError(501, error instanceof Error ? error.message : String(error));
    }
    return { accepted: true };
}

/**
 * Windows: the Launcher's stop-all.cmd in its own hidden console (v0.8.10.5.1: no window). v0.8.13.61 Linux: its
 * stop-all.sh under /bin/sh in its own session. Either way it is not tied to Akane Chat, so it keeps running when the
 * Launcher stops Akane Chat; until then its exit code reaches Akane Chat.
 */
// v0.8.19.158: `extraEnv`: YAORI_STOP_SCREENLESS=1 when no screen has been open for ten minutes (the Characters set always on stay)
export function runLauncherStopProcess(launcherDir: string, onExit: (code: number | null) => void, platform: NodeJS.Platform = process.platform, extraEnv?: Record<string, string>): void {
    // v0.8.15.8: the Launcher gets the same environment as every started process (no Character's token, no own .env value).
    const env = { ...startedProcessEnv(), ...extraEnv };
    if (platform === "win32") { runHiddenCmd(launcherDir, "stop-all.cmd", env, { wait: true, onExit }); return; }
    runShDetached(launcherDir, platformScript("stop-all.cmd", platform), env, { onExit });
}
