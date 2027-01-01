import { randomBytes } from "node:crypto";
import { charactersDir } from "./install-layout.ts"; // v0.8.16.0
import { startScriptDetached } from "./console-windows.ts";
import {
    existsSync, mkdirSync, rmSync, writeFileSync,
} from "node:fs";
import net from "node:net";
import path from "node:path";
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";
import { storedJson, storedObject, storedText } from "./stored-file.ts";
import { storedRegistryOf } from "./registration-shape.ts";
import { requiredStoredText } from "./stored-object.ts";
import { envValues } from "./source-api-keys.ts";
import { ChatIndexError, createChatIndex, indexFileOfRecord, removeChatIndexFile } from "./chat-index.ts";

/**
 * Registering and deleting Independent Characters (v0.8.9.3.1).
 *
 * New (v0.8.10.17): Gold Experience creates the new Character's folder (IC-Source copy, .env with port and token,
 * character-local.json and the first-registration request) and asks Akane Chat to register it; Akane Chat reads the
 * port and token from the folder (it never writes the folder), registers it, creates its individual chat and starts
 * it. The Character creates its own card from the request on first start.
 *
 * BAN (v0.8.18.0: a BAN does not delete the Character: it only can no longer take part in the
 * chats): the Character is stopped and its registration is set aside (the registry's `banned`); its folder is not touched
 * (it stays where it is, so an update updates it), its token stays, it is not started (Launcher, Heaven's Door) and it is
 * not connected. Its revival puts the registration back and starts it.
 */
/** Errors the admin screen can act on; status is the HTTP status Akane Chat answers with. */
export class CharacterLifecycleError extends Error {
    readonly status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
}
const invalid = (message: string) => new CharacterLifecycleError(400, message);
const conflict = (message: string) => new CharacterLifecycleError(409, message);

export const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/u;
/**
 * A Character's registration: how to reach it, and (v0.8.13.59) the producer it declared (its own profile; Akane Chat
 * keeps it as registration information and never sets it itself).
 */
// v0.8.19.158: `alwaysOn` (Always on): the Launcher leaves it running when it stops the servers without a screen
export type RegistryEntry = { instanceId: string; baseUrl: string; tokenEnv: string; producerUserId?: string; alwaysOn?: true };
/** v0.8.18.0: a BANned Character's registration as it was, with its name and when it was BANned. */
export type BannedEntry = RegistryEntry & { name: string; bannedAt: string };
export type Registry = { version: 1; instances: RegistryEntry[]; banned: BannedEntry[] };
export type LifecyclePaths = {
    installRoot: string;          // the deployment's root (install-layout.ts: servers/akane-chat and independent-characters are under it)
    registryFile: string;         // akane-chat/config/independent-characters.json
    secretsFile: string;          // akane-chat/config/independent-character-secrets.cmd
    chatLogDir: string;           // akane-chat/data/chats
    publicCharacterDir: string;   // akane-chat/public/characters
};
export type LifecycleDeps = {
    paths: LifecyclePaths;
    reservedIds: () => string[];  // USER and group IDs
    startProcess: (directory: string) => void;
    isPortOpen: (port: number) => Promise<boolean>;
    now?: () => Date;
};

const icRoot = (paths: LifecyclePaths) => charactersDir(paths.installRoot); // v0.8.16.0: install-layout.ts

function writeAtomic(file: string, text: string): void {
    const temp = `${file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
    try { writeFileDurableSync(temp, text, "utf8"); placeWrittenSync(temp, file); }
    catch (error) { rmSync(temp, { force: true }); throw error; }
}
function tokenEnvFor(instanceId: string): string { return `YAORI_CHARACTER_${instanceId.toUpperCase().replace(/[^A-Z0-9]/gu, "_")}_TOKEN`; }

/** v0.8.22.5 (R10): the registration through its one description (registration-shape.ts); `banned` not there: no Character is BANned. */
function registryOf(file: string): Registry {
    const stored = storedRegistryOf(file);
    return { version: 1, instances: stored.instances, banned: stored.banned ?? [] };
}
export function readRegistry(paths: LifecyclePaths): Registry { return registryOf(paths.registryFile); }
/** `banned` left out: the BANned Characters on file stay as they are. */
function writeRegistry(paths: LifecyclePaths, registry: { version: 1; instances: RegistryEntry[]; banned?: BannedEntry[] }): void {
    const banned = registry.banned ?? (existsSync(paths.registryFile) ? readRegistry(paths).banned : []);
    writeAtomic(paths.registryFile, `${JSON.stringify({ version: 1, instances: registry.instances, ...(banned.length ? { banned } : {}) }, null, 2)}\n`);
}
function readSecrets(paths: LifecyclePaths): string { return storedText(paths.secretsFile) ?? "@echo off\r\n"; }
function setSecret(paths: LifecyclePaths, envName: string, token: string | null): void {
    const lines = readSecrets(paths).split(/\r?\n/u).filter((line) => line !== "" && !line.startsWith(`set "${envName}=`));
    if (token !== null) lines.push(`set "${envName}=${token}"`);
    writeAtomic(paths.secretsFile, `${lines.join("\r\n")}\r\n`);
}

/**
 * v0.8.18.0: BAN a Character. It is stopped (its port closed), then its registration is set aside with its name and the
 * time (the registry's `banned`). Its folder, its token and Akane Chat's record of its chats are kept as they are.
 */
export async function banCharacter(instanceId: string, name: string, deps: LifecycleDeps & { stop: () => Promise<void> }): Promise<{ bannedAt: string }> {
    const { paths } = deps;
    const registry = readRegistry(paths);
    const entry = registry.instances.find((item) => item.instanceId === instanceId);
    if (!entry) throw new CharacterLifecycleError(404, `Character ${instanceId} is not registered.`);
    const port = Number(new URL(entry.baseUrl).port);

    await deps.stop();
    const deadline = Date.now() + 60_000;
    while (await deps.isPortOpen(port)) {
        if (Date.now() > deadline) throw conflict(`${instanceId} is still running on port ${port}. Stop it, then BAN it again. Nothing was changed.`);
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const bannedAt = (deps.now ?? (() => new Date()))().toISOString();
    setAside(paths, entry, name || instanceId, bannedAt);
    return { bannedAt };
}
/**
 * The stopped Character's registration moved to the registry's `banned`. v0.8.19.202: the registry is read again here. The wait
 * for the stop can last a minute, and what was written meanwhile (another Character's BAN, an always-on setting) must not be
 * undone by writing back what was read before the wait.
 */
function setAside(paths: LifecyclePaths, entry: RegistryEntry, name: string, bannedAt: string): void {
    const now = readRegistry(paths);
    const current = now.instances.find((item) => item.instanceId === entry.instanceId) ?? entry;
    writeRegistry(paths, { version: 1, instances: now.instances.filter((item) => item.instanceId !== entry.instanceId),
        banned: [...now.banned.filter((item) => item.instanceId !== entry.instanceId), { ...current, name, bannedAt }] });
}
/** v0.8.18.0: the BANned Characters (the settings' revival list). */
/** v0.8.19.158: whether the registered Character is set always on (Always on); null when it is not registered. */
export function alwaysOnOf(paths: LifecyclePaths, instanceId: string): boolean | null {
    const entry = readRegistry(paths).instances.find((item) => item.instanceId === instanceId);
    return entry ? entry.alwaysOn === true : null;
}
/** v0.8.19.158: sets it (absent when off, as the registration had it before); a Character not registered is 404. */
export function setAlwaysOn(paths: LifecyclePaths, instanceId: string, alwaysOn: boolean): void {
    const registry = readRegistry(paths);
    if (!registry.instances.some((item) => item.instanceId === instanceId)) throw new CharacterLifecycleError(404, "Character not found");
    const instances = registry.instances.map((item) => item.instanceId === instanceId ? withAlwaysOn(item, alwaysOn) : item);
    writeRegistry(paths, { version: 1, instances });
}
function withAlwaysOn(entry: RegistryEntry, alwaysOn: boolean): RegistryEntry {
    const { alwaysOn: was, ...rest } = entry;
    void was;
    return alwaysOn ? { ...rest, alwaysOn: true } : rest;
}
export function bannedCharacters(paths: LifecyclePaths): Array<{ instanceId: string; name: string; bannedAt: string }> {
    return readRegistry(paths).banned.map((item) => ({ instanceId: item.instanceId, name: item.name || item.instanceId, bannedAt: item.bannedAt }));
}
/**
 * v0.8.18.0: the revival of a BANned Character: its registration is put back as it was, then it is started. Refused (and
 * nothing changed) when its folder is gone or another Character took its port.
 */
export function unbanCharacter(instanceId: string, deps: LifecycleDeps): { instanceId: string; name: string; port: number; started: boolean; startError?: string } {
    const { paths } = deps;
    const registry = readRegistry(paths);
    const entry = registry.banned.find((item) => item.instanceId === instanceId);
    if (!entry) throw new CharacterLifecycleError(404, `Character ${instanceId} is not BANned.`);
    const directory = path.join(icRoot(paths), instanceId);
    if (!existsSync(path.join(directory, ".env"))) throw new CharacterLifecycleError(404, `The Character's folder was not found: ${directory}`);
    const port = Number(new URL(entry.baseUrl).port);
    if (registry.instances.some((item) => item.instanceId.toLowerCase() === instanceId.toLowerCase())) throw conflict(`Character ID ${instanceId} is already registered.`);
    if (registry.instances.some((item) => Number(new URL(item.baseUrl).port) === port)) throw conflict(`Port ${port} is already used by another Character.`);
    const { name, bannedAt: _bannedAt, ...registration } = entry;
    writeRegistry(paths, { version: 1, instances: [...registry.instances, registration], banned: registry.banned.filter((item) => item.instanceId !== instanceId) });
    // A failed start keeps the registration; the user can start it with its start.cmd.
    try { deps.startProcess(directory); }
    catch (error) { return { instanceId, name, port, started: false, startError: error instanceof Error ? error.message : String(error) }; }
    return { instanceId, name, port, started: true };
}

/** Production helpers. */
/**
 * v0.8.10.1: register a Character from its folder's .env (port and token); Akane Chat reads them from there (it never
 * writes the folder). v0.8.18.0: Crazy Diamond's restore (with the chat of an earlier delete) is gone; the registration of a
 * new Character (registerNewCharacter) is what uses it.
 */
/**
 * v0.8.20.13 (registerFromFolder, 23, in three units of meaning): what a Character's folder says of itself in its .env, its
 * port and its token, checked. No .env is "the folder was not found" (404); one that is there and cannot be read is an
 * error (R10: it was "not found" too).
 */
function folderPortAndToken(directory: string, instanceId: string): { port: number; token: string } {
    const envText = storedText(path.join(directory, ".env"));
    if (envText === null) throw new CharacterLifecycleError(404, `The Character's folder was not found: ${directory}`);
    const env = envValues(envText);
    if (env.get("YAORI_CHARACTER_INSTANCE_ID") !== instanceId) throw conflict(`${directory}\\.env is not for ${instanceId}.`);
    const port = Number(env.get("YAORI_CHARACTER_PORT"));
    const token = env.get("YAORI_CHARACTER_TOKEN") ?? "";
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw conflict(`${directory}\\.env has no valid YAORI_CHARACTER_PORT.`);
    if (token.length < 32) throw conflict(`${directory}\\.env has no valid YAORI_CHARACTER_TOKEN.`);
    return { port, token };
}
/**
 * v0.8.20.13: the registered Characters other than `instanceId`, when it may be registered on `port`: refused (409) when another
 * Character has the port, or a BANned one has the ID or the port.
 */
function othersBesideNew(registry: Registry, instanceId: string, port: number): RegistryEntry[] {
    // v0.8.10.3.1: idempotent. A request repeated because its answer was lost gives the same registration, and an earlier
    // registration left behind by an interrupted one is replaced by the folder's current port and token.
    const others = registry.instances.filter((entry) => entry.instanceId.toLowerCase() !== instanceId.toLowerCase());
    if (others.some((entry) => Number(new URL(entry.baseUrl).port) === port)) throw conflict(`Port ${port} is already used by another Character.`);
    // v0.8.18.0: a BANned Character keeps its ID and its port (it comes back by its revival).
    if (registry.banned.some((entry) => entry.instanceId.toLowerCase() === instanceId.toLowerCase())) throw conflict(`Character ID ${instanceId} is BANned; it comes back by its revival.`);
    if (registry.banned.some((entry) => Number(new URL(entry.baseUrl).port) === port)) throw conflict(`Port ${port} is kept by a BANned Character.`);
    return others;
}
export function registerFromFolder(instanceId: string, deps: LifecycleDeps): { instanceId: string; port: number } {
    const { paths } = deps;
    if (typeof instanceId !== "string" || !ID_PATTERN.test(instanceId)) throw invalid("Character ID must be 1-64 letters, digits, '-' or '_'.");
    const registry = readRegistry(paths);
    const { port, token } = folderPortAndToken(path.join(icRoot(paths), instanceId), instanceId);
    const others = othersBesideNew(registry, instanceId, port);
    const tokenEnv = tokenEnvFor(instanceId);
    // v0.8.10.3.2: all or nothing. If any step fails, the registry, the token store, the process environment and
    // the individual chat are put back as they were, so a failure never leaves a half registration behind.
    const registryBefore = storedText(paths.registryFile);
    const secretsBefore = storedText(paths.secretsFile);
    const envBefore = process.env[tokenEnv];
    const log = path.join(paths.chatLogDir, `${instanceId}.jsonl`);
    let createdLog = false;
    try {
        // v0.8.13.59: the producer is the Character's own (it declares it in its info); a repeated request keeps what
        // it already declared.
        const declared = registry.instances.find((entry) => entry.instanceId === instanceId)?.producerUserId;
        writeRegistry(paths, { version: 1, instances: [...others, { instanceId, baseUrl: `http://127.0.0.1:${port}`, tokenEnv, ...(declared ? { producerUserId: declared } : {}) }] });
        setSecret(paths, tokenEnv, token);
        process.env[tokenEnv] = token;
        mkdirSync(paths.chatLogDir, { recursive: true });
        if (!existsSync(log)) { writeFileSync(log, ""); createdLog = true; }
        // v0.8.15.47: the chat's index is made when the chat is made (a record already there brings its
        // own; one without is the data of an earlier version: the migration tool gives it its index).
        if (createdLog) createChatIndex(instanceId, paths.chatLogDir);
        else if (!existsSync(indexFileOfRecord(log))) throw new ChatIndexError("chat_index_missing", `The chat record ${log} has no index (${indexFileOfRecord(log)}); the data of an earlier version is given its indexes by the migration tool.`);
    } catch (error) {
        const undo = (step: () => void) => { try { step(); } catch { /* keep undoing the rest */ } };
        if (createdLog) undo(() => { rmSync(log, { force: true }); removeChatIndexFile(indexFileOfRecord(log)); });
        if (envBefore === undefined) delete process.env[tokenEnv]; else process.env[tokenEnv] = envBefore;
        undo(() => { if (secretsBefore === null) rmSync(paths.secretsFile, { force: true }); else writeAtomic(paths.secretsFile, secretsBefore); });
        undo(() => { if (registryBefore === null) rmSync(paths.registryFile, { force: true }); else writeAtomic(paths.registryFile, registryBefore); });
        throw error;
    }
    return { instanceId, port };
}

/**
 * v0.8.10.3.2: whether a Character is completely registered from its folder: registry entry on the folder's port, and the
 * folder's token in both the token store and the running process. Asked when an answer was lost (v0.8.18.0: Heaven's Door's
 * fork; Gold Experience's creation by registerNewCharacter).
 */
export function restoredRegistrationComplete(instanceId: string, deps: LifecycleDeps): { complete: boolean } {
    const { paths } = deps;
    if (typeof instanceId !== "string" || !ID_PATTERN.test(instanceId)) throw invalid("Character ID must be 1-64 letters, digits, '-' or '_'.");
    const envText = storedText(path.join(icRoot(paths), instanceId, ".env")); // v0.8.20.12: one that cannot be read is an error (it was "not complete")
    if (envText === null) return { complete: false };
    const env = envValues(envText);
    const port = Number(env.get("YAORI_CHARACTER_PORT")), token = env.get("YAORI_CHARACTER_TOKEN") ?? "";
    const tokenEnv = tokenEnvFor(instanceId);
    const entry = readRegistry(paths).instances.find((item) => item.instanceId === instanceId);
    const stored = readSecrets(paths).split(/\r?\n/u).includes(`set "${tokenEnv}=${token}"`); // v0.8.20.13 (R10): a token store that cannot be read is an error (it was "not complete")
    return { complete: Boolean(token) && entry?.baseUrl === `http://127.0.0.1:${port}` && entry.tokenEnv === tokenEnv && stored && process.env[tokenEnv] === token };
}

/**
 * v0.8.10.17: register a Character that Gold Experience has just created, then start it. Gold Experience made the
 * folder (with its port and token in .env and the first-registration request); Akane Chat registers it all or
 * nothing (registerFromFolder: registry entry, token, individual chat) and starts it.
 * Idempotent: Gold Experience repeats the request when it did not get the answer; a Character that is already
 * completely registered from this folder is not registered or started again.
 * v0.8.13.59: the producer is not given here: Gold Experience writes it into the new Character's first-registration
 * request (the Character keeps it in its card, its own profile, and declares it;
 * Akane Chat keeps the declaration as the registry entry's producerUserId).
 */
export function registerNewCharacter(instanceId: string, deps: LifecycleDeps): { instanceId: string; port: number; started: boolean; startError?: string; alreadyRegistered: boolean } {
    if (typeof instanceId !== "string" || !ID_PATTERN.test(instanceId)) throw invalid("Character ID must be 1-64 letters, digits, '-' or '_'.");
    const directory = path.join(icRoot(deps.paths), instanceId);
    if (restoredRegistrationComplete(instanceId, deps).complete) {
        const port = Number(envValues(requiredStoredText(path.join(directory, ".env"))).get("YAORI_CHARACTER_PORT"));
        // v0.8.19.202: a request repeated after a start that failed starts it again and says how that went (it used to
        // answer "started" from the registration alone, so the failure never reached the screen that asked).
        const again = failedStarts.has(instanceId) ? startRegistered(instanceId, directory, deps) : { started: true };
        return { instanceId, port, ...again, alreadyRegistered: true };
    }
    if (deps.reservedIds().some((id) => id.toLowerCase() === instanceId.toLowerCase())) throw conflict(`Character ID ${instanceId} is already used by a USER or group.`);
    if (readRegistry(deps.paths).instances.some((entry) => entry.instanceId.toLowerCase() === instanceId.toLowerCase())) throw conflict(`Character ID ${instanceId} is already registered.`);
    // Only a folder Gold Experience has just created (its first-registration request is still there) is registered here.
    if (provisionRequestOf(directory).id !== instanceId) throw conflict(`${directory}\\character-provision.json is not for ${instanceId}.`);
    const { port } = registerFromFolder(instanceId, deps);
    // A failed start keeps the (complete) registration; the user can start it with its start.cmd.
    return { instanceId, port, ...startRegistered(instanceId, directory, deps), alreadyRegistered: false };
}
/** v0.8.20.13 (R10): the first-registration request Gold Experience left in a new Character's folder. None is "not found" (404); one that is there and cannot be read is an error (it was "not found" too). */
function provisionRequestOf(directory: string): Record<string, unknown> {
    const request = storedJson(path.join(directory, "character-provision.json"), storedObject);
    if (request === null) throw new CharacterLifecycleError(404, `No newly created Character was found: ${path.join(directory, "character-provision.json")}`);
    return request;
}
/** v0.8.19.202: the registered Characters whose start failed in this run (ID -> the reason), until a start of theirs works. */
const failedStarts = new Map<string, string>();
/** Starts a registered Character's process and remembers a failure for the next request about it. */
function startRegistered(instanceId: string, directory: string, deps: LifecycleDeps): { started: boolean; startError?: string } {
    try { deps.startProcess(directory); }
    catch (error) {
        const startError = error instanceof Error ? error.message : String(error);
        failedStarts.set(instanceId, startError);
        return { started: false, startError };
    }
    failedStarts.delete(instanceId);
    return { started: true };
}

export function isLoopbackPortOpen(port: number): Promise<boolean> {
    return new Promise((resolve) => {
        const socket = net.connect({ host: "127.0.0.1", port });
        const done = (open: boolean) => { socket.destroy(); resolve(open); };
        socket.setTimeout(800, () => done(false));
        socket.once("connect", () => done(true));
        socket.once("error", () => done(false));
    });
}
/** Starts a Character the same way the Launcher does (Windows: start.cmd, console shown or hidden per the Launcher setting; v0.8.13.61 Linux: start.sh). */
export function startCharacterProcess(directory: string): void {
    // The Character folder sits two levels below the installation folder.
    startScriptDetached(directory, path.resolve(directory, "..", ".."), "characters");
}
