import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { serverDir, SERVER_DIRS } from "./install-layout.ts";
import { serveLanHosts } from "./loopback-host.ts";

/**
 * T192 (0.9.2: Yaori used from a phone or a tablet of the home LAN): [Use from other devices on the LAN] in Settings
 * (config/settings.json lanAccess, kept by Akane Chat). Read when Akane Chat starts: on, Akane Chat listens on every address and
 * serves this PC's private IPv4 addresses on the LAN as names (loopback-host.ts), and the screens it starts (Heaven's Door, AI Model
 * Activity) do the same (LAN_HOSTS_ENV). A change is used from the next start of Yaori. Turned on, on Windows, the firewall is opened
 * to the local subnet only for the ports of those three (Windows asks for an administrator). The LAN is trusted: no key is asked.
 * This PC's LAN addresses and the firewall's steps are those of the local servers' --lan (servers/local/setup/local-server-setup.js).
 */
type LanEntry = { address: string; network: string };
type FirewallStep = { text: string; command: string; args: string[]; verify?: { command: string; args: string[] }; failure?: string };
type FirewallPlan = { steps: FirewallStep[]; notes: string[] };
type LocalServerSetup = {
    lanAddresses(interfaces?: unknown): LanEntry[];
    firewallPlan(options: { platform: NodeJS.Platform; port: number; networks: string[]; ruleName: string; programs: string[] }): FirewallPlan;
};
/** Runs a command; true when it ended with 0. */
export type CommandRunner = (command: string, args: string[]) => Promise<boolean>;
export type FirewallResult = { opened: boolean; failures: string[]; ports: number[] };

function localServerSetup(installRoot: string): LocalServerSetup {
    return createRequire(import.meta.url)(path.join(serverDir(installRoot, SERVER_DIRS.local), "setup", "local-server-setup.js")) as LocalServerSetup;
}
/** This PC's private IPv4 addresses on the LAN (192.168.x first), as the local servers' --lan finds them. */
export function lanAddressesOfThisPc(installRoot: string, interfaces?: unknown): string[] {
    return localServerSetup(installRoot).lanAddresses(interfaces).map((entry) => entry.address);
}

/**
 * At the start: with the setting on, this PC's LAN addresses are served (and listened on: listenHost) and answered; none (no LAN
 * address, or the setting off) leaves Akane Chat on this PC only. A PC on no LAN is said in the log.
 */
export function startLanAccess(on: boolean, addresses: () => string[], log: (line: string) => void): string[] {
    if (!on) return [];
    const found = addresses();
    if (!found.length) { log("[LAN] Use from other devices on the LAN is on, but this PC has no private IPv4 address on a LAN (10.x, 172.16-31.x, 192.168.x): Akane Chat is used on this PC only."); return []; }
    serveLanHosts(found);
    log(`[LAN] Akane Chat is also served on the LAN: ${found.map((address) => `http://${address}`).join(", ")}`);
    return found;
}

/** The name of the Windows firewall rule of a port. */
export const firewallRuleName = (port: number): string => `Yaori-LAN-TCP-${port}`;
/** Runs a command without a window (an administrator's approval is asked by the command itself); true when it ended with 0. */
export const runCommand: CommandRunner = (command, args) => new Promise((resolve) => {
    const child = spawn(command, args, { stdio: "ignore", windowsHide: true });
    child.once("error", () => resolve(false));
    child.once("exit", (code) => resolve(code === 0));
});
/** One step of the firewall: run, and checked by its verify when it has one. */
async function firewallStepDone(step: FirewallStep, run: CommandRunner): Promise<boolean> {
    const done = await run(step.command, step.args);
    return step.verify ? run(step.verify.command, step.verify.args) : done;
}
/**
 * Turned on: on Windows the firewall is opened to the local subnet only for TCP `ports` (the rule of each port unless it is there,
 * and the rules Windows made against this Node when its question was cancelled, as the local servers' --lan). Other systems: nothing
 * is run (opened false; the screen says to allow the ports from the LAN in a firewall there may be).
 */
export async function openLanFirewall(installRoot: string, ports: readonly number[], run: CommandRunner = runCommand, platform: NodeJS.Platform = process.platform): Promise<FirewallResult> {
    if (platform !== "win32") return { opened: false, failures: [], ports: [...ports] };
    const setup = localServerSetup(installRoot);
    const failures: string[] = [];
    for (const port of ports) {
        const plan = setup.firewallPlan({ platform, port, networks: [], ruleName: firewallRuleName(port), programs: [process.execPath] });
        for (const step of plan.steps) if (!(await firewallStepDone(step, run))) failures.push(step.failure ?? `Could not ${step.text}.`);
    }
    return { opened: failures.length === 0, failures, ports: [...ports] };
}
