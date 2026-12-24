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
    firewallPlan(options: { platform: NodeJS.Platform; port: number; networks: string[]; ruleName: string; programs: string[]; ifRuleMissing?: boolean; run?: QuietRunner; capture?: QuietCapture }): FirewallPlan;
    blockedProgramsScript(programs: string[], mode: "list", port: number): string;
    publicNetworksScript(addresses: readonly string[]): string;
    encodedPowerShell(script: string): string[];
};
/** The local servers' setup's way to run a command and wait for it (local-server-setup.js runQuiet). */
export type QuietRunner = (command: string, args: string[]) => { ok: boolean };
/** The local servers' setup's way to run a command and read what it printed (local-server-setup.js runCapture): null when it failed. */
export type QuietCapture = (command: string, args: string[]) => string | null;
/** Runs a command and reads what it printed; null when it failed. */
export type CommandCapture = (command: string, args: string[]) => Promise<string | null>;
/** Runs a command; true when it ended with 0. */
export type CommandRunner = (command: string, args: string[]) => Promise<boolean>;
export type FirewallResult = { opened: boolean; failures: string[]; ports: number[] };
/**
 * T263: what stops the other devices on this PC's side: the adapters on a network Windows calls "Public", the ports Windows' block
 * rules stop, and the firewall's last steps when they failed (an administrator's approval refused).
 */
export type LanNetworkCheck = { publicNetworks: string[]; blocked: number[]; unchecked?: true; firewall?: FirewallResult };
/** T263: the firewall's last steps (of this start, or of turning the setting on) when they failed, until steps run again and open it. */
let lastFailed: FirewallResult | null = null;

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
/** Runs a command without a window and reads what it printed; null when it did not end with 0 (or within 30 s, as runCapture). */
export const captureCommand: CommandCapture = (command, args) => new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "ignore"], windowsHide: true, timeout: 30000 });
    let printed = "";
    child.stdout.setEncoding("utf8").on("data", (part: string) => { printed += part; });
    child.once("error", () => resolve(null));
    child.once("exit", (code) => resolve(code === 0 ? printed : null));
});
/** The lines a command printed, without empty ones. */
const printedLines = (printed: string | null): string[] => printed === null ? [] : printed.split(/\r?\n/u).map((line) => line.trim()).filter((line) => line !== "");
/** One step of the firewall: run, and checked by its verify when it has one. */
async function firewallStepDone(step: FirewallStep, run: CommandRunner): Promise<boolean> {
    const done = await run(step.command, step.args);
    return step.verify ? run(step.verify.command, step.verify.args) : done;
}
/** Each port's firewall steps run (`ifRuleMissing`: only for a port without its allow rule); the ports that had steps, and the failures. */
async function runFirewallPlans(installRoot: string, ports: readonly number[], run: CommandRunner, ifRuleMissing: boolean, quiet?: QuietRunner, capture?: QuietCapture): Promise<{ planned: number[]; failures: string[] }> {
    const setup = localServerSetup(installRoot);
    const planned: number[] = [], failures: string[] = [];
    for (const port of ports) {
        const plan = setup.firewallPlan({ platform: "win32", port, networks: [], ruleName: firewallRuleName(port), programs: [process.execPath], ifRuleMissing, run: quiet, capture });
        if (plan.steps.length) planned.push(port);
        for (const step of plan.steps) if (!(await firewallStepDone(step, run))) failures.push(step.failure ?? `Could not ${step.text}.`);
    }
    return { planned, failures };
}
/**
 * Turned on: on Windows the firewall is opened to the local subnet only for TCP `ports` (the rule of each port unless it is there,
 * and the rules Windows made against this Node when its question was cancelled, as the local servers' --lan). Other systems: nothing
 * is run (opened false; the screen says to allow the ports from the LAN in a firewall there may be).
 */
export async function openLanFirewall(installRoot: string, ports: readonly number[], run: CommandRunner = runCommand, platform: NodeJS.Platform = process.platform): Promise<FirewallResult> {
    if (platform !== "win32") return { opened: false, failures: [], ports: [...ports] };
    const { failures } = await runFirewallPlans(installRoot, ports, run, false);
    const result = { opened: failures.length === 0, failures, ports: [...ports] };
    lastFailed = failures.length ? result : null;
    return result;
}
/**
 * T256 (0.9.49): at a start with the setting on (and this PC on a LAN), on Windows: the ports whose allow rule is not there (a port
 * that changed, as the update moved Heaven's Door and AI Model Activity to 8012 and 8011) get the steps of turning it on; a port
 * with its rule gets nothing (its rule looked for once, nothing asked). Other systems, or every rule there: null.
 * T263: a port with its rule that Windows' block rules stop (its question "allow access?" closed at the first start on the LAN,
 * after the rule was added) gets the step that takes the port out of them.
 */
export async function openMissingLanRules(installRoot: string, ports: readonly number[], run: CommandRunner = runCommand, platform: NodeJS.Platform = process.platform, quiet?: QuietRunner, capture?: QuietCapture): Promise<FirewallResult | null> {
    if (platform !== "win32") return null;
    const { planned, failures } = await runFirewallPlans(installRoot, ports, run, true, quiet, capture);
    const result = planned.length ? { opened: failures.length === 0, failures, ports: planned } : null;
    lastFailed = result?.failures.length ? result : null;
    return result;
}

/**
 * T263: on Windows, while the LAN is served, what stops the other devices on this PC's side, looked at when the setting is shown: the
 * adapters of `addresses` whose network Windows calls "Public" (the rule is for private and domain networks only), and the `ports`
 * that Windows' block rules of this Node stop (taken out at the next start), and the firewall's last steps when they failed.
 * `ports` none: the block rules are not looked at (the steps just run looked at them: R16). Other systems: nothing is looked at.
 */
export async function lanNetworkCheck(installRoot: string, addresses: readonly string[], ports: readonly number[], capture: CommandCapture = captureCommand, platform: NodeJS.Platform = process.platform): Promise<LanNetworkCheck> {
    if (platform !== "win32" || !addresses.length) return { publicNetworks: [], blocked: [] };
    const firewall = lastFailed ? { firewall: lastFailed } : {};
    const setup = localServerSetup(installRoot);
    const listed = (script: string) => capture("powershell.exe", setup.encodedPowerShell(script));
    const [networksPrinted, ...blocksPrinted] = await Promise.all([listed(setup.publicNetworksScript(addresses)), ...ports.map((port) => listed(setup.blockedProgramsScript([process.execPath], "list", port)))]);
    // 0.9 (A53-03 of the GPT audit of 0.9.53): a look that failed (PowerShell did not start, ended with an error or ran past 30 s)
    // is not "nothing found": the answer says it could not be checked
    const unchecked = [networksPrinted, ...blocksPrinted].includes(null) ? { unchecked: true as const } : {};
    return { publicNetworks: printedLines(networksPrinted), blocked: ports.filter((_, index) => printedLines(blocksPrinted[index]).length > 0), ...unchecked, ...firewall };
}
