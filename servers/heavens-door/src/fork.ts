import { randomBytes } from "node:crypto";
import { cpSync, existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { startScriptShown } from "./console-windows.ts"; // T333
import { folderIds, folderPorts } from "./character-folder.ts";
import { requiredStoredJson, storedText, StoredDataError } from "./stored-file.ts";
import { PENDING_MODEL_FILE } from "./pending-model.ts";
import { storedCyberizationFile, storedPubertyFile } from "./body-records.ts";
import { storedModelsFile } from "./stored-models.ts";
import { DatabaseSync } from "node:sqlite";
import { updateCharacterYaoriConfigInPng, type CharacterCardYaoriConfig } from "./character-card.ts";
import { characterType, cognitionFamily } from "./cognition.ts";
import { placeWrittenSync, syncTreeSync } from "./durable-file.ts";
import { settleUnsettled, undoPlaced } from "./unsettled-registration.ts"; // v0.8.19.202
import { firstFreeCharacterPort } from "./character-ports.ts"; // T256
import { forkActiveContexts } from "./active-context-owner.ts"; // the 0.9.56.2 audit's A562-01
import { hasTable } from "./interest-topic-names.ts";

/**
 * v0.8.13.6: forking a Character in Heaven's Door.
 *
 * The Character is a book (stopped, its folder held by this edit session), so its folder is copied as it is into a
 * staging folder and made a new Character there:
 * - a new ID (the source ID + 2, 3, ... : the first one not used by any Character folder,
 *   registered Character, USER or group), the name the USER typed, a free port and a new token;
 * - .env / character-local.json / its card (renamed to <new ID>.png) carry the new identity; API keys set for the source
 *   (<SOURCE>_..._API_KEY) are set under the new ID's prefix; its memory database is renamed and its owner ID rewritten;
 * - the card records the lineage { forkedFrom, forkedAt, sharedExperience: false, forkedFromName }: what happened
 *   before the fork is the past of both; afterwards they are separate people (conversation logs are not rewritten);
 * - what was in flight for the source (undelivered speech, invitations, chat creations, schedules and
 *   reminders, pending cyberization requests, logs) is not copied.
 * Akane Chat then registers it (the USER active there owns its new, empty 1:1 chat; when that USER is not the source's
 * producer, the producer must have agreed) and starts it. All or nothing: on any failure the new folder is removed.
 */
export class ForkError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

export const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/u;
/** Names Windows reserves for devices (same rule as Gold Experience). */
export const WINDOWS_RESERVED_ID = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/iu;

/** Never copied into the fork: the source's in-flight state, process locks and logs. */
const EXCLUDED = [
    "ownership", "node_modules", "character-provision.json", "character-provision.png",
    // v0.8.13.27: a stopped source's request to change its own AI model on its next start.
    PENDING_MODEL_FILE,
    // v0.8.15.75: and its request to apply the settings of a model entry on its next start ("Set for all Characters").
    "character-pending-model-entry.json",
    "data/log", "data/runtime-outbox", "data/chat-invitations", "data/chat-creations",
    "data/schedules", "data/memory/save-retries",
    // v0.8.13.9: the source's "back from maintenance" sentence is its own to say.
    "data/maintenance-away.json",
];
export function copiedIntoFork(relative: string): boolean {
    if (!relative) return true;
    const normalized = relative.split(/[\\/]/u).join("/");
    if (!normalized.includes("/") && normalized.startsWith(".") && normalized !== ".env" && normalized !== ".env.example") return false;
    return !EXCLUDED.some((item) => normalized === item || normalized.startsWith(`${item}/`));
}

export type ForkSource = {
    characterId: string; instanceId: string; directory: string; cardFile: string; yaoriConfig: CharacterCardYaoriConfig;
    name: string; birthDate: string; sex?: string; humanFork: boolean;
};
export type ChatForkInfo = {
    characterId: string; characterName: string;
    activeUser: { id: string; name: string };
    producer: { id: string; name: string } | null;
    consent: "notRequired" | "none" | "pending" | "approved" | "declined";
    takenIds: string[];
    takenPorts: number[];
};
export type ForkDeps = {
    /** independent-characters (holds the Character folders). */
    root: string;
    /** Ports of Akane Chat, LLM Activity, Heaven's Door, Crazy Diamond, D4C and Gold Experience. */
    reservedPorts: number[];
    isPortOpen(port: number): Promise<boolean>;
    chat: {
        /** null: Akane Chat is not running. */
        prepare(characterId: string): Promise<ChatForkInfo | null>;
        requestConsent(characterId: string): Promise<ChatForkInfo>;
        register(instanceId: string, forkOf: string): Promise<{ started: boolean; startError?: string }>;
        /** Whether Akane Chat has this Character completely registered; null when it cannot be asked. */
        registered(instanceId: string): Promise<boolean | null>;
    };
    now?: () => Date;
    retryDelayMs?: number;
};

/** Line by line, so Windows line endings are kept (same as Gold Experience). */
function upsertEnv(text: string, name: string, value: string): string {
    const newline = text.includes("\r\n") ? "\r\n" : "\n";
    const pattern = new RegExp(`^[ \\t]*${name}[ \\t]*=`, "u");
    let replaced = false;
    const lines = text.split(/\r?\n/u).flatMap((line) => {
        if (!pattern.test(line)) return [line];
        if (replaced) return [];
        replaced = true;
        return [`${name}=${value}`];
    });
    if (replaced) return lines.join(newline);
    return `${text.replace(/\s*$/u, "")}${newline}${name}=${value}${newline}`;
}
/** The per-Character API key prefix (IC api-keys.ts): the ID in capitals with '-' as '_'. */
function apiKeyPrefix(characterId: string): string { return characterId.trim().toUpperCase().replaceAll("-", "_"); }
/** The source's own API keys (<SOURCE>_<NAME>_API_KEY / <SOURCE>_<models.json apiKeyEnv>) under the fork's prefix. */
export function forkEnvText(text: string, input: { sourceId: string; forkId: string; port: number; token: string; keyEnvNames: ReadonlySet<string> }): string {
    const from = `${apiKeyPrefix(input.sourceId)}_`, to = `${apiKeyPrefix(input.forkId)}_`;
    let result = text.split(/(\r?\n)/u).map((part) => {
        const match = /^([ \t]*)([A-Za-z_][A-Za-z0-9_]*)([ \t]*=.*)$/u.exec(part);
        if (!match || !match[2]!.startsWith(from)) return part;
        const rest = match[2]!.slice(from.length);
        if (!rest.endsWith("API_KEY") && !input.keyEnvNames.has(rest)) return part;
        return `${match[1]}${to}${rest}${match[3]}`;
    }).join("");
    result = upsertEnv(result, "YAORI_CHARACTER_INSTANCE_ID", input.forkId);
    result = upsertEnv(result, "YAORI_CHARACTER_ID", input.forkId);
    result = upsertEnv(result, "YAORI_CHARACTER_PORT", String(input.port));
    result = upsertEnv(result, "YAORI_CHARACTER_TOKEN", input.token);
    return result;
}

/** Every Character ID in use here (the folders and what each says of itself), lower case. v0.8.22.21: the archive of versions up to 0.8.17.6 is not read. */
export function idsInUse(root: string, chatTakenIds: readonly string[]): Set<string> {
    const taken = new Set(chatTakenIds.map((id) => id.toLowerCase()));
    if (!existsSync(root)) return taken;
    for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        // A fork or creation in progress (.forking-<id>-..., .creating-<id>-...) holds its ID too.
        const staging = /^\.(?:forking|creating)-([A-Za-z0-9_-]{1,64})-[0-9a-f]+$/u.exec(entry.name);
        if (staging) { taken.add(staging[1]!.toLowerCase()); continue; }
        if (entry.name.startsWith(".")) continue;
        taken.add(entry.name.toLowerCase());
        for (const id of folderIds(path.join(root, entry.name))) taken.add(id.toLowerCase()); // v0.8.22.21 (R10): one that cannot be read is an error, not a free ID
    }
    return taken;
}

/** The source ID + 2, then 3, 4, ... until the ID is free (and not a name Windows reserves). */
export function forkId(sourceId: string, taken: ReadonlySet<string>): string {
    for (let n = 2; ; n += 1) {
        const candidate = `${sourceId}${n}`;
        if (!ID_PATTERN.test(candidate)) throw new ForkError(409, "idTooLong", `No fork ID can be made from ${sourceId} (an ID is at most 64 characters).`);
        if (WINDOWS_RESERVED_ID.test(candidate) || taken.has(candidate.toLowerCase())) continue;
        return candidate;
    }
}

/**
 * T132: the fork's ID: free among the Characters here, and none of the ids of the personas its card lists (the fork's card keeps
 * them as they are, and a persona with the Character's own ID stops its start: persona.ts). The Character's start is the one check
 * of the list (a list of a wrong shape is copied as it is and stops the fork's start as it stops the source's).
 */
function newForkId(source: ForkSource, root: string, chatTakenIds: readonly string[]): string {
    const taken = idsInUse(root, chatTakenIds);
    const personas = source.yaoriConfig.personas;
    if (Array.isArray(personas)) for (const persona of personas) if (typeof persona?.id === "string") taken.add(persona.id.toLowerCase());
    return forkId(source.characterId, taken);
}

function portsInUse(root: string, chatPorts: readonly number[], reserved: readonly number[]): Set<number> {
    const ports = new Set<number>([...reserved, ...chatPorts]);
    if (!existsSync(root)) return ports;
    for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        for (const port of folderPorts(path.join(root, entry.name))) ports.add(port); // v0.8.22.21 (R10): the one reading (character-folder.ts), as a creation's
    }
    return ports;
}

export function forkAllowed(source: Pick<ForkSource, "sex" | "humanFork">): boolean {
    // v0.8.13.22: "unspecified" (type not set) is Human too. v0.8.15.26: the Human types are cognition.ts's (one rule);
    // a missing type is an error there (before, it was taken as not Human, so the fork was allowed).
    return cognitionFamily(source.sex) !== "human" || source.humanFork;
}

export type ForkInfo = {
    allowed: boolean;
    reason?: "humanForkDisabled" | "chatNotRunning";
    sourceName: string;
    newId?: string;
    activeUser?: { id: string; name: string };
    producer?: { id: string; name: string } | null;
    consent?: ChatForkInfo["consent"];
};
/** What the fork dialog shows: whether it may be forked, its new ID, whose it will be and the producer's consent. */
export async function forkInfo(source: ForkSource, deps: ForkDeps): Promise<ForkInfo> {
    if (!forkAllowed(source)) return { allowed: false, reason: "humanForkDisabled", sourceName: source.name };
    const chat = await deps.chat.prepare(source.characterId);
    if (!chat) return { allowed: false, reason: "chatNotRunning", sourceName: source.name };
    return { allowed: true, sourceName: source.name, newId: newForkId(source, deps.root, chat.takenIds), activeUser: chat.activeUser, producer: chat.producer, consent: chat.consent };
}

/** Rewrites the copied folder as the fork. Exported for tests. */
export function makeForkFolder(dir: string, source: ForkSource, fork: { id: string; name: string; port: number; token: string; forkedAt: string; producer?: { id: string; name: string } }): void {
    const oldId = source.characterId;
    // .env and character-local.json
    // v0.8.22.21 (R10): the copied models.json whole through the check of the program whose file it is (stored-models.ts); one
    // that cannot be read is an error (the fork went on with the *_API_KEY names only)
    const models = requiredStoredJson(path.join(dir, "config", "models.json"), storedModelsFile).models;
    const keyEnvNames = new Set(models.map((model) => model.apiKeyEnv).filter((name): name is string => typeof name === "string"));
    const envFile = path.join(dir, ".env");
    const envText = storedText(envFile) ?? ""; // v0.8.22.22 (R10): through the one entry
    writeFileSync(envFile, forkEnvText(envText, { sourceId: oldId, forkId: fork.id, port: fork.port, token: fork.token, keyEnvNames }), { encoding: "utf8", mode: 0o600 });
    writeFileSync(path.join(dir, "character-local.json"), `${JSON.stringify({ schemaVersion: 1, instanceId: fork.id, characterId: fork.id, port: fork.port }, null, 2)}\n`);
    // The card: new ID and name, the lineage, renamed to <new ID>.png.
    const cards = path.join(dir, "data", "characters");
    const copiedCard = path.join(cards, source.cardFile);
    const lineage = { forkedFrom: oldId, forkedAt: fork.forkedAt, sharedExperience: false, forkedFromName: source.name };
    // v0.8.13.59: the fork belongs to the forking USER (its producer, part of its profile in its card); the
    // source's producer is not carried over.
    const { producer: _sourceProducer, ...sourceConfig } = structuredClone(source.yaoriConfig);
    updateCharacterYaoriConfigInPng(copiedCard, { ...sourceConfig, id: fork.id, lineage, ...(fork.producer ? { producer: { id: fork.producer.id, name: fork.producer.name } } : {}) }, fork.name);
    placeWrittenSync(copiedCard, path.join(cards, `${fork.id}.png`));
    // The memory database (Semantic Knowledge, LongMemory, Acquired Identity, Active Context, Speech Traffic).
    const memory = path.join(dir, "data", "memory");
    const oldDb = path.join(memory, `${oldId}.sqlite`), newDb = path.join(memory, `${fork.id}.sqlite`);
    if (existsSync(oldDb)) {
        for (const suffix of ["", "-wal", "-shm"]) if (existsSync(`${oldDb}${suffix}`)) placeWrittenSync(`${oldDb}${suffix}`, `${newDb}${suffix}`);
        forkMemoryDb(newDb, source, fork.id);
    }
    // Its own body records (keyed by its ID).
    const puberty = path.join(dir, "data", "puberty", `${oldId}.json`);
    if (existsSync(puberty)) {
        const value = requiredStoredJson(puberty, storedPubertyFile); // v0.8.22.24: the record's one shape (body-records.ts, the same file as the Character's)
        value.scheduled = value.scheduled.map((item) => ({ ...item, characterId: fork.id }));
        writeFileSync(path.join(dir, "data", "puberty", `${fork.id}.json`), `${JSON.stringify(value, null, 2)}\n`);
        rmSync(puberty);
    }
    const cyberization = path.join(dir, "data", "cyberization", `${oldId}.json`);
    if (existsSync(cyberization)) {
        // The remarks after a surgery stay; the source's requests (answered in its own 1:1 chat) do not.
        const value = requiredStoredJson(cyberization, storedCyberizationFile);
        writeFileSync(path.join(dir, "data", "cyberization", `${fork.id}.json`), `${JSON.stringify({ ...value, requests: [] }, null, 2)}\n`);
        rmSync(cyberization);
    }
    // Akane Chat registers only a folder that has a first-registration request; the card exists, so the Character just
    // removes the request on its first start.
    // v0.8.15.19 (B2): a card without sex is an error (no default type for the fork).
    // v0.8.15.26: the one check of the type (cognition.ts); a value that is not a type is refused here too.
    const sex = characterType(source.yaoriConfig.sex, `Character ${oldId} card (it cannot be forked)`);
    writeFileSync(path.join(dir, "character-provision.json"), `${JSON.stringify({ schemaVersion: 1, id: fork.id, name: fork.name, ...(source.birthDate ? { birthDate: source.birthDate } : {}), sex }, null, 2)}\n`);
}

/**
 * The fork's memory database (copied from the source's and renamed) made the fork's: whose its memories are (the meta rows of the
 * long-term memory and of the Acquired Identity), its saved Active Context (the 0.9.56.2 audit's A562-01: the row now and every set
 * put away, whether the source ever loaded them or not: active-context-owner.ts), and no pacing state of the source's. Each row of
 * whose it is must be the source's own; one of another Character (also of the one the source was forked from) stops the fork.
 */
function forkMemoryDb(file: string, source: ForkSource, forkId: string): void {
    const db = new DatabaseSync(file);
    try {
        db.exec("PRAGMA busy_timeout=5000;");
        for (const table of ["episodic_meta", "acquired_identity_meta"]) if (hasTable(db, table)) forkMetaOwner(db, file, table, source.characterId, forkId);
        // The source's own pacing state; the fork starts its own.
        if (hasTable(db, "speech_traffic_state")) db.exec("DELETE FROM speech_traffic_state");
        forkActiveContexts(db, file, source.characterId, forkId);
        db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } finally { db.close(); }
}

/** A meta row of whose the memories are (key character_id), the source's, as the fork's; a row of another Character stops the fork. */
function forkMetaOwner(db: DatabaseSync, file: string, table: string, sourceId: string, forkId: string): void {
    const row = db.prepare(`SELECT value FROM ${table} WHERE key='character_id'`).get() as { value: unknown } | undefined;
    if (!row) return;
    if (row.value !== sourceId) throw new StoredDataError(`${file} (${table} character_id)`, `it is not ${sourceId}'s but ${String(row.value)}'s`);
    db.prepare(`UPDATE ${table} SET value=? WHERE key='character_id'`).run(forkId);
}

/** What a fork answers: the new Character, whether Akane Chat started it, and whose it is. */
// T333: startScript (not started): the fork's start script on this device, for the screen to tell
type ForkResult = { id: string; name: string; port: number; started: boolean; startError?: string; startScript?: string; producer: { id: string; name: string } };
let busy = false;
/**
 * v0.9.16.6.2 (R24: forkCharacter was 19; split by what each step decides): the name and whether it may be forked, Akane Chat's
 * answer, the free port, then the copy placed and registered. The order and the errors are the same.
 */
export async function forkCharacter(source: ForkSource, rawName: unknown, deps: ForkDeps): Promise<ForkResult> {
    const name = forkName(source, rawName);
    if (busy) throw new ForkError(409, "busy", "Another fork is in progress.");
    busy = true;
    try {
        const chat = await preparedChat(source, deps);
        const id = newForkId(source, deps.root, chat.takenIds);
        const port = await freeForkPort(deps, chat);
        return await placedFork(source, deps, chat, { id, name, port });
    } finally { busy = false; }
}

/** The fork's name (1-80 characters), of a Character that may be forked. */
function forkName(source: ForkSource, rawName: unknown): string {
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!name || name.length > 80) throw new ForkError(400, "nameInvalid", "Name must be 1-80 characters.");
    if (!forkAllowed(source)) throw new ForkError(403, "humanForkDisabled", "Forking a Human-type Character is turned off (config/features.json humanFork).");
    return name;
}

/** Akane Chat's answer for the fork: it runs, and the producer agreed (or need not). */
async function preparedChat(source: ForkSource, deps: ForkDeps): Promise<ChatForkInfo> {
    await settleUnsettled(deps.root, (unsettledId) => deps.chat.registered(unsettledId)); // v0.8.19.202: an earlier fork or creation Akane Chat did not answer about
    const chat = await deps.chat.prepare(source.characterId);
    if (!chat) throw new ForkError(409, "chatNotRunning", "Akane Chat is not running.");
    if (chat.consent !== "notRequired" && chat.consent !== "approved") throw new ForkError(409, "consentRequired", `The producer ${chat.producer?.name ?? ""} has not agreed to this fork.`);
    return chat;
}

/** T256: the fork's port, the first of the Characters' range (character-ports.ts) that nothing here holds and nothing listens on. */
async function freeForkPort(deps: ForkDeps, chat: ChatForkInfo): Promise<number> {
    const port = await firstFreeCharacterPort(portsInUse(deps.root, chat.takenPorts, deps.reservedPorts), deps.isPortOpen);
    if (port === null) throw new ForkError(409, "noPort", "No free port for the fork.");
    return port;
}

/** The copy made the fork, placed under its ID and registered; a copy that fails is removed (or kept, marked, when its registration is not known). */
async function placedFork(source: ForkSource, deps: ForkDeps, chat: ChatForkInfo, fork: { id: string; name: string; port: number }): Promise<ForkResult> {
    const { id, name, port } = fork;
    const staging = path.join(deps.root, `.forking-${id}-${randomBytes(4).toString("hex")}`);
    const target = path.join(deps.root, id);
    let placed = false;
    try {
        cpSync(source.directory, staging, { recursive: true, filter: (from: string) => copiedIntoFork(path.relative(source.directory, from)) });
        makeForkFolder(staging, source, { id, name, port, token: randomBytes(32).toString("hex"), forkedAt: (deps.now?.() ?? new Date()).toISOString(), producer: chat.activeUser });
        syncTreeSync(staging); // v0.8.13.8.4: whole on the disk before it becomes a Character (a power cut)
        placeWrittenSync(staging, target);
        placed = true;
        const registered = await registerReliably(deps, id, source.characterId);
        return { id, name, port, started: registered.started, ...(registered.startError ? { startError: registered.startError } : {}), ...(registered.started ? {} : { startScript: startScriptShown(path.dirname(deps.root), target) }), producer: chat.activeUser };
    } catch (error) {
        rmSync(staging, { recursive: true, force: true });
        // v0.8.19.202: a fork whose registration is not known keeps its folder, marked (unsettled-registration.ts)
        if (placed) undoPlaced(target, registrationUnknown(error));
        throw error;
    }
}

/** Akane Chat did not answer and could not be asked: whether it kept the registration is not known. */
const registrationUnknown = (error: unknown): boolean => error instanceof ForkError && error.code === "chatUncertain";
/** Akane Chat's registration is idempotent: a request whose answer was lost is repeated, then asked about. */
async function registerReliably(deps: ForkDeps, id: string, forkOf: string): Promise<{ started: boolean; startError?: string }> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
        try { return await deps.chat.register(id, forkOf); }
        catch (error) {
            if (error instanceof ForkError) throw error;
            lastError = error;
            await new Promise((resolve) => setTimeout(resolve, deps.retryDelayMs ?? 1000));
        }
    }
    if (await deps.chat.registered(id).catch(() => null) === true) return { started: true };
    throw new ForkError(503, "chatUncertain", `Akane Chat did not answer, so it is not known whether the fork was registered; its folder is kept and looked at again at the next fork or creation: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
}

/**
 * v0.8.13.8.4: a fork cut off by a power cut or a forced end leaves its unfinished copy (.forking-<id>-...), which would
 * hold that ID for good. Heaven's Door removes them when it starts (only it makes them, and nothing is being made then).
 */
export function removeUnfinishedForks(root: string): string[] {
    if (!existsSync(root)) return [];
    const removed: string[] = [];
    for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || !entry.name.startsWith(".forking-")) continue;
        try { rmSync(path.join(root, entry.name), { recursive: true, force: true }); removed.push(entry.name); } catch { /* tried again next start */ }
    }
    return removed;
}
