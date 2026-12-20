import path from "node:path";
import { envValues } from "./new-character-settings.ts";
import { storedJson, storedObject, storedText } from "./stored-file.ts";

/**
 * v0.8.22.21 (R10): what marks a folder of the Characters' folder as a Character's, read through the one entry
 * (stored-file.ts) by everything that walks the folders: the list of the Characters (character-store.ts), and a creation and
 * a fork that look for the ports and the IDs in use (they each read the two files in a line of their own, and passed over
 * one that could not be read as if its port and its IDs were free).
 */
export type CharacterLocalRecord = { schemaVersion: 1; instanceId: string; characterId: string; port: number };
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/u;
const INSTANCE_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/u;
const validPort = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 65535;

/** A character-local.json as a shape for the entry: every field looked at, the reason thrown. */
export function storedLocalRecord(value: unknown): CharacterLocalRecord {
    const local = storedObject(value);
    if (local.schemaVersion !== 1) throw new Error("schemaVersion must be 1");
    if (typeof local.instanceId !== "string" || !INSTANCE_ID_PATTERN.test(local.instanceId)) throw new Error("instanceId is invalid");
    if (typeof local.characterId !== "string" || !ID_PATTERN.test(local.characterId)) throw new Error("characterId is invalid");
    if (!validPort(local.port)) throw new Error("port is invalid");
    return local as CharacterLocalRecord;
}

/** The character-local.json of a folder; null when the folder has none (it is no Character's). One that cannot be read is an error naming it. */
export function folderLocalRecord(directory: string): CharacterLocalRecord | null {
    return storedJson(path.join(directory, "character-local.json"), storedLocalRecord);
}

/** The ports a folder holds: that of its character-local.json and YAORI_CHARACTER_PORT of its .env (each only when the file is there). */
export function folderPorts(directory: string): number[] {
    const local = folderLocalRecord(directory);
    const env = storedText(path.join(directory, ".env"));
    const ownPort = env === null ? Number.NaN : Number(envValues(env).get("YAORI_CHARACTER_PORT"));
    return [...(local ? [local.port] : []), ...(Number.isInteger(ownPort) && ownPort > 0 ? [ownPort] : [])];
}

/** The IDs a folder holds (its instance ID and its Character ID); none when it has no character-local.json. */
export function folderIds(directory: string): string[] {
    const local = folderLocalRecord(directory);
    return local ? [local.instanceId, local.characterId] : [];
}
