import { existsSync, mkdirSync } from "node:fs";
import { storedJson, storedOneOf, storedShape, storedText } from "./stored-file.ts";
import net from "node:net";
import path from "node:path";
import { startScriptDetached } from "./console-windows.ts";
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";

/**
 * v0.8.10.5: "Turn into a book" (turn into a book) and "Wake up" (wake up) in Heaven's Door.
 * A Character can only be read and written while it is stopped. "Turn into a book" asks the Character itself to stop through
 * its own management API (it finishes writing its memories first), using the token in its own .env. "Wake up" runs the
 * Character's own start.cmd (console shown or hidden per the Launcher setting). Heaven's Door never kills a process.
 */
const PROTOCOL = "yaori-independent-character/1";
export const STOP_WAIT_MS = 60_000;
export const WAKE_GRACE_MS = 60_000;

export class CharacterProcessError extends Error {
    readonly status: number;
    /** v0.8.19.0: what the screen acts on ("character_banned": it asks whether to bring the Character back). */
    readonly code?: string;
    constructor(status: number, message: string, code?: string) { super(message); this.status = status; if (code) this.code = code; }
}

export type ProcessTarget = { characterId: string; instanceId: string; directory: string; port: number };
export type StopStyle = "book" | "maintenance";
export type Announcement = { posted: boolean; chatId?: string; chatTitle?: string; reason?: string };

/**
 * How a Character is stopped. Humans are turned into a book (no word; the chat just stops answering). AI and
 * android (synthetic) Characters go into maintenance: they leave one sentence in their own words first. A
 * prosthetic body (cyberized brain) is chosen per Character in Heaven's Door (book by default).
 */
export function stopStyleFor(sex: string | undefined, chosen: StopStyle | undefined): StopStyle {
    if (sex === "ai" || sex === "synthetic") return "maintenance";
    if (sex === "prosthetic") return chosen === "maintenance" ? "maintenance" : "book";
    return "book";
}

/** Heaven's Door's own record of the choice for prosthetic bodies: data/stop-styles.json { characterId: style }. */
export function readStopStyles(file: string): Record<string, StopStyle> {
    // v0.8.22.19 (R10): through the one entry, with the record's shape said as a description: none only when there is no record.
    // One that cannot be read, or holds anything else, is an error naming the file (it was "no choice", and the next choice
    // was written over it; a style that is none of the two was passed over).
    const stored = storedJson(file, STORED_STOP_STYLES);
    return stored ? stored.styles : {};
}
const STORED_STOP_STYLES = storedShape<{ version: 1; styles: Record<string, StopStyle> }>({ version: storedOneOf(1), styles: { "*": storedOneOf("book", "maintenance") } });
export function writeStopStyle(file: string, characterId: string, style: StopStyle): void {
    if (style !== "book" && style !== "maintenance") throw new CharacterProcessError(400, "style must be \"book\" or \"maintenance\".");
    const styles = { ...readStopStyles(file), [characterId]: style };
    mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    writeFileDurableSync(temp, `${JSON.stringify({ version: 1, styles }, null, 2)}\n`, "utf8");
    placeWrittenSync(temp, file);
}
export type CharacterState = "running" | "stopped" | "waking" | "stopping";

export type ProcessDeps = {
    isPortOpen(port: number): Promise<boolean>;
    requestShutdown(port: number, token: string, announce?: "maintenance"): Promise<{ status: number; announcement?: Announcement }>;
    startProcess(directory: string): void;
    editing(characterId: string): boolean;
    /**
     * v0.8.10.5.2: whether the Character's process still exists. It closes its port first and then finishes writing
     * its memories (databases) before it exits, so "stopped" means: port closed and the process gone.
     */
    processAlive(directory: string): boolean;
    /** v0.8.18.0: whether Akane Chat has BANned the Character (a BANned Character is not started; its revival is Akane Chat's). */
    banned?(instanceId: string): boolean;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
    stopWaitMs?: number;
};

function envValues(file: string): Map<string, string> {
    const values = new Map<string, string>();
    const text = storedText(file); // v0.8.22.22 (R10): through the one entry; no values only when there is no .env
    if (text === null) return values;
    for (const line of text.split(/\r?\n/u)) {
        const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/u.exec(line);
        if (match) values.set(match[1]!, match[2]!.replace(/^"(.*)"$/u, "$1"));
    }
    return values;
}

/** The port the Character listens on: its own .env first (Crazy Diamond may have moved it), then character-local.json. */
export function characterPort(directory: string, fallback: number): number {
    const value = Number(envValues(path.join(directory, ".env")).get("YAORI_CHARACTER_PORT"));
    return Number.isInteger(value) && value >= 1 && value <= 65535 ? value : fallback;
}

const busy = new Map<string, "stopping" | "waking">();
const wakingUntil = new Map<string, number>();

/** v0.8.10.5.3: a Character woken a moment ago may not hold its folder yet; the editor must not take it meanwhile. */
export function characterWaking(characterId: string, now = Date.now()): boolean {
    return busy.get(characterId) === "waking" || (wakingUntil.get(characterId) ?? 0) > now;
}

export async function characterState(target: ProcessTarget, deps: ProcessDeps): Promise<CharacterState> {
    const now = (deps.now ?? Date.now)();
    if (busy.get(target.characterId) === "stopping") return "stopping";
    if (await deps.isPortOpen(target.port)) { wakingUntil.delete(target.characterId); return "running"; }
    if ((wakingUntil.get(target.characterId) ?? 0) > now) return "waking";
    return deps.processAlive(target.directory) ? "stopping" : "stopped";
}

/**
 * [Turn into a book] / [Maintenance]: ask the Character to stop itself and wait until it has. For maintenance the Character first
 * leaves one sentence in its own words (its answer says whether that worked; the stop goes ahead either way).
 */
export async function bookCharacter(target: ProcessTarget, deps: ProcessDeps, style: StopStyle = "book"): Promise<{ characterId: string; state: "stopped"; alreadyStopped: boolean; style: StopStyle; announcement?: Announcement }> {
    // Marked busy before anything is awaited, so a second request cannot also pass (one stop, one sentence).
    if (busy.has(target.characterId)) throw new CharacterProcessError(409, `${target.characterId} is already being stopped or started.`);
    busy.set(target.characterId, "stopping");
    try {
        if (!(await deps.isPortOpen(target.port))) {
            if (deps.processAlive(target.directory)) throw new CharacterProcessError(409, `${target.characterId} is still finishing its shutdown. Try again shortly.`);
            return { characterId: target.characterId, state: "stopped", alreadyStopped: true, style };
        }
        const token = managementToken(target);
        const { status, announcement } = await deps.requestShutdown(target.port, token, style === "maintenance" ? "maintenance" : undefined);
        if (status !== 202 && status !== 503) throw new CharacterProcessError(502, `${target.characterId} did not accept the stop request (HTTP ${status}).`);
        await waitUntilStopped(target, deps);
        wakingUntil.delete(target.characterId);
        return { characterId: target.characterId, state: "stopped", alreadyStopped: false, style, ...(style === "maintenance" ? { announcement: announcement ?? { posted: false, reason: "The Character did not report an announcement." } } : {}) };
    } finally { busy.delete(target.characterId); }
}

/** The Character's management token from its .env (needed to ask it to stop). */
function managementToken(target: ProcessTarget): string {
    const token = envValues(path.join(target.directory, ".env")).get("YAORI_CHARACTER_TOKEN") ?? "";
    if (token.length < 32) throw new CharacterProcessError(409, `${target.characterId} has no management token in its .env, so it cannot be asked to stop.`);
    return token;
}

/** Wait until the Character's port is closed and its process is gone, or fail after the stop wait. */
async function waitUntilStopped(target: ProcessTarget, deps: ProcessDeps): Promise<void> {
    const sleep = deps.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
    const now = deps.now ?? Date.now;
    const deadline = now() + (deps.stopWaitMs ?? STOP_WAIT_MS);
    while (await deps.isPortOpen(target.port) || deps.processAlive(target.directory)) {
        if (now() > deadline) throw new CharacterProcessError(504, `${target.characterId} is still running after ${Math.round((deps.stopWaitMs ?? STOP_WAIT_MS) / 1000)} seconds.`);
        await sleep(500);
    }
}

/** Wake up: start the Character with its own start.cmd. Not while it is open in the editor. */
export async function wakeCharacter(target: ProcessTarget, deps: ProcessDeps): Promise<{ characterId: string; state: "running" | "waking"; started: boolean }> {
    if (busy.has(target.characterId)) throw new CharacterProcessError(409, `${target.characterId} is already being stopped or started.`);
    if (await deps.isPortOpen(target.port)) return { characterId: target.characterId, state: "running", started: false };
    const now = (deps.now ?? Date.now)();
    if ((wakingUntil.get(target.characterId) ?? 0) > now) return { characterId: target.characterId, state: "waking", started: false };
    if (!existsSync(path.join(target.directory, "start.cmd"))) throw new CharacterProcessError(409, `${target.directory}\\start.cmd was not found.`);
    if (deps.banned?.(target.instanceId)) throw new CharacterProcessError(409, `${target.characterId} is BANned in Akane Chat. It is brought back first (the screen asks), then it starts.`, "character_banned"); // v0.8.19.0: the code
    // Checked after the await above, right before starting, with nothing awaited in between.
    if (deps.editing(target.characterId)) throw new CharacterProcessError(409, `${target.characterId} is open in the editor. Close it, then wake the Character.`);
    if (deps.processAlive(target.directory)) throw new CharacterProcessError(409, `${target.characterId} is still finishing its shutdown. Try again shortly.`);
    if (busy.has(target.characterId)) throw new CharacterProcessError(409, `${target.characterId} is already being stopped or started.`);
    busy.set(target.characterId, "waking");
    try {
        deps.startProcess(target.directory);
        wakingUntil.set(target.characterId, now + WAKE_GRACE_MS);
    } catch (error) {
        throw new CharacterProcessError(501, error instanceof Error ? error.message : String(error));
    } finally { busy.delete(target.characterId); }
    return { characterId: target.characterId, state: "waking", started: true };
}

export function isLoopbackPortOpen(port: number): Promise<boolean> {
    return new Promise((done) => {
        const socket = net.connect({ host: "127.0.0.1", port });
        const finish = (open: boolean) => { socket.destroy(); done(open); };
        socket.setTimeout(800, () => finish(false));
        socket.once("connect", () => finish(true));
        socket.once("error", () => finish(false));
    });
}

export async function requestCharacterShutdown(port: number, token: string, announce?: "maintenance"): Promise<{ status: number; announcement?: Announcement }> {
    try {
        // Maintenance waits for the Character's one sentence (its own LLM call and Akane Chat's receipt).
        const response = await fetch(`http://127.0.0.1:${port}/api/independent-character/v1/manage/shutdown`, {
            method: "POST", headers: { authorization: `Bearer ${token}`, "x-yaori-protocol": PROTOCOL, accept: "application/json", ...(announce ? { "content-type": "application/json" } : {}) },
            ...(announce ? { body: JSON.stringify({ announce }) } : {}),
            signal: AbortSignal.timeout(announce ? 150_000 : 10_000),
        });
        const body = await response.json().catch(() => ({})) as { announcement?: Announcement };
        return { status: response.status, ...(body.announcement ? { announcement: body.announcement } : {}) };
    } catch (error) {
        throw new CharacterProcessError(502, `The stop request could not be sent: ${error instanceof Error ? error.message : String(error)}`);
    }
}

/** Windows: <install>/independent-characters/<id>/start.cmd; v0.8.13.61 Linux: its start.sh. */
export function startCharacterProcess(directory: string): void {
    startScriptDetached(directory, path.resolve(directory, "..", ".."), "characters");
}
