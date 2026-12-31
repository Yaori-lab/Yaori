import { startScriptDetached, startScriptShown } from "./console-windows.ts";
import { StoppingAllError } from "./instance-lock.ts";
import { installRootFrom, serverDir, type ServerName } from "./install-layout.ts"; // v0.8.16.0
import { existsSync } from "node:fs";
import { isOwnOrigin, isThisComputerName, LAN_HOSTS_ENV, servedLanHosts } from "./loopback-host.ts"; // T192
import path from "node:path";

/**
 * v0.8.10.3: the Launcher starts only Akane Chat and the Characters. LLM Activity, Heaven's Door, Crazy Diamond and
 * (v0.8.10.17) Gold Experience are started when the user opens them from Akane Chat's menu (Gold Experience also from
 * the "Add" button of the Characters section). Each still runs as its own independent process
 * (its own start.cmd and window); Akane Chat only starts it and tells the page where it is.
 */
// v0.8.18.0: Crazy Diamond is gone (taken into Akane Chat; a BAN is undone by the settings' revival, character-lifecycle.ts).
// v0.8.19.1: Gold Experience is gone too: the adding of Characters is Heaven's Door's page /create/
// and its creation API, on Heaven's Door's port.
export type ServiceId = "llmActivity" | "heavensDoor" | "d4c";
// v0.8.15.19: no default ports. A screen's port comes only from its own config/settings.json (ServiceDeps.portOf).
// T192: lan: the screen is also served on the LAN while Akane Chat is ([Use from other devices on the LAN]): the chat page's own
// screens (AI Model Activity in its pane, Heaven's Door's editor and Settings over it); D4C stays on this PC.
export const ON_DEMAND_SERVICES: ReadonlyArray<{ id: ServiceId; name: string; dir: ServerName; lan: boolean }> = [ // dir: the folder under servers/ (v0.8.16.0, install-layout.ts)
    { id: "llmActivity", name: "AI Model Activity", dir: "llm-activity", lan: true }, // v0.8.19.157: the name shown
    { id: "heavensDoor", name: "Heaven's Door", dir: "heavens-door", lan: true },
    // D4C: the migration from SillyTavern (usable before any API key is set).
    { id: "d4c", name: "Migrate from SillyTavern", dir: "d4c", lan: false },
];
/*
 * No maintenance while D4C writes migrated data (v0.8.18.0: the revival in Akane Chat is refused by its migration guard).
 * v0.8.19.1 (Heaven's Door may start during a migration; only its maintenance is refused): Heaven's Door now creates the Characters, also the migrated ones, so it
 * starts during a migration too; what its screens would change is refused by its own migration guard. No screen is held back here
 * any more (until v0.8.19.0: Heaven's Door). v0.8.19.106: the empty set of such screens and its check, which never held one back, are gone.
 */

export type ServiceDeps = {
    installRoot: string;
    /** The screen's port from its config/settings.json; throws (naming the file) when it is missing or unreadable. */
    portOf(dir: ServerName, key: string): number;
    isPortOpen(port: number): Promise<boolean>;
    startProcess(directory: string): void;
    /** Whether D4C is writing migrated data now (false when it cannot be asked or does not run). */
    migrationWriting?(): Promise<boolean>;
    /** v0.8.19.148: whether LLM Activity on this port has the Characters' names (false when it cannot be asked). */
    namesSettled?(port: number): Promise<boolean>;
    /** v0.8.19.167: whether what answers on this port is AI Model Activity's standby (it does not run then). */
    onStandby?(port: number): Promise<boolean>;
    /** T192: the host name the page reached Akane Chat by (loopback-host.ts browserHostName): a screen served on the LAN is given at it. */
    browserHost?: string;
};
// v0.8.10.3.2: one start per screen at a time. A second request (another tab, a double click) that arrives
// while the first start is still coming up joins it instead of starting a second process.
export const START_GRACE_MS = 60_000;
const startingUntil = new Map<string, number>();

// v0.8.19.148: ready (LLM Activity only): it runs and has the Characters' names (the lamp green; red while it runs without them)
// T333: startScript (an installed screen): its start script on this device, told when it does not come up (console-windows.ts startScriptShown)
export type ServiceStatus = { id: ServiceId; name: string; url: string; installed: boolean; running: boolean; ready?: boolean; startScript?: string };

/** v0.8.19.148: LLM Activity's `ready`, asked of it when it runs (another screen has none). */
async function readinessOf(id: ServiceId, running: boolean, port: number, deps: ServiceDeps): Promise<{ ready?: boolean }> {
    if (id !== "llmActivity") return {};
    return { ready: running && deps.namesSettled ? await deps.namesSettled(port) : false };
}

/** v0.8.19.167: a screen runs when its port answers, AI Model Activity unless what answers is its standby. */
async function runningOn(id: ServiceId, port: number, deps: ServiceDeps): Promise<boolean> {
    if (!(await deps.isPortOpen(port))) return false;
    return id !== "llmActivity" || !deps.onStandby || !(await deps.onStandby(port));
}

export async function serviceStatuses(deps: ServiceDeps): Promise<ServiceStatus[]> {
    return Promise.all(ON_DEMAND_SERVICES.map(async (service) => {
        const directory = serverDir(deps.installRoot, service.dir); // v0.8.16.0: servers/<dir>
        const installed = existsSync(path.join(directory, "start.cmd"));
        // A screen that is not installed has no settings and no address.
        if (!installed) return { id: service.id, name: service.name, url: "", installed, running: false };
        const port = deps.portOf(service.dir, service.id);
        const running = await runningOn(service.id, port, deps);
        // v0.8.13.15: once it is seen running, its start has come up; opening it again after it was quit starts it anew.
        if (running) startingUntil.delete(service.id);
        const host = service.lan ? deps.browserHost ?? "127.0.0.1" : "127.0.0.1";
        return { id: service.id, name: service.name, url: `http://${host}:${port}/`, installed, running, startScript: startScriptShown(deps.installRoot, directory), ...(await readinessOf(service.id, running, port, deps)) };
    }));
}

/** What a screen's start asked while everything is being stopped is answered (503, code "stopping_all"). */
export const STOPPING_ALL_MESSAGE = "Everything is being stopped; no screen is started meanwhile.";
export class ServiceStartError extends Error {
    readonly status: number;
    /** T296: "stopping_all" when the start was refused because everything is being stopped (the page then stops asking). */
    readonly code: string | undefined;
    constructor(status: number, message: string, code?: string) { super(message); this.status = status; this.code = code; }
}


/** Start one on-demand screen unless it already runs or is already starting. */
export async function startService(id: string, deps: ServiceDeps & { now?: () => number }): Promise<ServiceStatus & { started: boolean; alreadyStarting?: boolean }> {
    const now = deps.now ?? Date.now;
    const status = (await serviceStatuses(deps)).find((item) => item.id === id);
    if (!status) throw new ServiceStartError(404, "Unknown service.");
    if (!status.installed) throw new ServiceStartError(409, `${status.name} is not installed.`);
    if (status.running) return { ...status, started: false };
    // Check and mark with no await in between, so concurrent requests cannot both pass.
    if ((startingUntil.get(id) ?? 0) > now()) return { ...status, started: false, alreadyStarting: true };
    startingUntil.set(id, now() + START_GRACE_MS);
    const service = ON_DEMAND_SERVICES.find((item) => item.id === id)!;
    try { deps.startProcess(serverDir(deps.installRoot, service.dir)); }
    catch (error) {
        startingUntil.delete(id);
        // T296: a stop of everything that began while the screens were asked (above) refuses the start where it is made (markStarting)
        if (error instanceof StoppingAllError) throw new ServiceStartError(503, STOPPING_ALL_MESSAGE, "stopping_all");
        throw new ServiceStartError(501, error instanceof Error ? error.message : String(error));
    }
    return { ...status, started: true };
}

/**
 * v0.8.13.51: a screen whose server went down while its page stayed open (a deploy stops it, the page does not close)
 * asks Akane Chat to start that same screen again. Only this one request is accepted from another origin, and only
 * from the screen's own address (loopback, its own port): a page can restart its own screen, nothing else.
 * T192: its own address on the LAN too while it is served there (loopback-host.ts isOwnOrigin).
 */
export function selfRestartAllowed(id: string, origin: string | undefined, portOf: ServiceDeps["portOf"]): boolean {
    const service = ON_DEMAND_SERVICES.find((item) => item.id === id);
    if (!service || !origin || !origin.startsWith("http:")) return false;
    let value: URL;
    try { value = new URL(origin); } catch { return false; }
    // The name first: another page's request does not read the screen's port (it may not be installed).
    return isThisComputerName(value.hostname) && isOwnOrigin(origin, portOf(service.dir, service.id));
}

/**
 * v0.8.19.160 (AI Model Activity's POWER icon, unlit, starts AI Model Activity, the chat and Settings): a screen's own
 * page may ask for its own start (selfRestartAllowed), and AI Model Activity's for Heaven's Door's (Settings) too.
 */
export function startAllowed(id: string, origin: string | undefined, portOf: ServiceDeps["portOf"]): boolean {
    return selfRestartAllowed(id, origin, portOf) || (id === "heavensDoor" && selfRestartAllowed("llmActivity", origin, portOf));
}

/** D4C answers GET /api/status with { writing } while a migration job writes to Yaori. */
/** v0.8.19.148: LLM Activity's namesSettled (its /api/state, without the recent calls); false when it cannot be asked. */
export async function llmActivityNamesSettled(port: number): Promise<boolean> {
    try {
        const response = await fetch(`http://127.0.0.1:${port}/api/state?recent=0`, { signal: AbortSignal.timeout(2000) });
        if (!response.ok) return false;
        return ((await response.json()) as { namesSettled?: unknown }).namesSettled === true;
    } catch { return false; }
}

/** v0.8.19.167: AI Model Activity's standby answers GET /yaori-standby (llm-activity standby.ts); false when nothing does. */
export async function llmActivityOnStandby(port: number): Promise<boolean> {
    try {
        const response = await fetch(`http://127.0.0.1:${port}/yaori-standby`, { signal: AbortSignal.timeout(2000) });
        return response.ok && ((await response.json()) as { standby?: unknown }).standby === true;
    } catch { return false; }
}

export async function migrationWriting(port: number): Promise<boolean> {
    try {
        const response = await fetch(`http://127.0.0.1:${port}/api/status`, { signal: AbortSignal.timeout(2000) });
        if (!response.ok) return false;
        return ((await response.json()) as { writing?: unknown }).writing === true;
    } catch { return false; }
}

/**
 * Windows: a separate console window running the service's own start.cmd; v0.8.13.61 Linux: its start.sh in the
 * background. The page opens the browser tab itself.
 */
export function startServiceProcess(directory: string): void {
    // v0.8.10.5: console shown or hidden per the Launcher setting (consoleWindows.screens).
    // T192: the LAN addresses Akane Chat serves (none: this PC only), which the screen serves too
    startScriptDetached(directory, installRootFrom(directory), "screens", { YAORI_NO_BROWSER: "1", [LAN_HOSTS_ENV]: servedLanHosts().join(",") }); // v0.8.16.0: a screen is two levels below the root
}
