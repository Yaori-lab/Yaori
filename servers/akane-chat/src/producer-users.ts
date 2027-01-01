import { existsSync } from "node:fs";
import { storedRegistryOf } from "./registration-shape.ts";
import path from "node:path";
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";

/**
 * The producer of each registered Character: the USER it belongs to for now (its individual chat is that USER's; a
 * fork of it needs that USER's consent).
 *
 * v0.8.13.59: it is part of the Character's own profile, like its name and picture: the original
 * is in its card, and the Character declares it in its info (character.producer). Akane Chat does not manage Characters;
 * like any service, it keeps the registration information the Character gives it: here, producerUserId in the
 * Character's registry entry (config/independent-characters.json), written only from the Character's declaration. Akane
 * Chat never decides or changes a producer itself.
 * v0.8.15.134 (A4: "Producer"): "producer" — before, the temporary name "owner" (this file was
 * owner-users.ts; the registry's ownerUserId is producerUserId; the migration tool moves it).
 */
export const REGISTRY_FILE = path.resolve("config/independent-characters.json");
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/u;

function readRegistryText(file: string): { version?: unknown; instances?: Array<Record<string, unknown>> } {
    return storedRegistryOf(file) as unknown as { version?: unknown; instances?: Array<Record<string, unknown>> }; // v0.8.22.5 (R10): the registration's one description
}
/**
 * instanceId → producer's USER ID as the Character declared it (undefined: it has declared none yet).
 * v0.8.15.41: no registration file means no Character is registered (empty). A file that cannot be
 * read or parsed is an error (logged, then thrown), never taken as "no Characters": deleting a USER is then refused.
 */
export function registeredCharacterProducers(file = REGISTRY_FILE): Map<string, string | undefined> {
    if (!existsSync(file)) return new Map();
    try {
        const producers = new Map<string, string | undefined>();
        for (const item of readRegistryText(file).instances ?? []) {
            if (typeof item?.instanceId === "string") producers.set(item.instanceId, typeof item.producerUserId === "string" && SAFE_ID.test(item.producerUserId) ? item.producerUserId : undefined);
        }
        return producers;
    } catch (error) {
        const detail = `The Character registration ${file} cannot be read: ${error instanceof Error ? error.message : String(error)}`;
        console.error(`[ProducerUsers] ${detail}`);
        throw new Error(detail);
    }
}
/** The Characters whose individual chat belongs to this USER. */
export function charactersProducedBy(userId: string, file = REGISTRY_FILE): string[] {
    return [...registeredCharacterProducers(file)].filter(([, producer]) => producer === userId).map(([id]) => id).sort();
}

/**
 * Keeps the producer a Character declared (its info) in its registration. Returns whether it changed. An invalid
 * declaration, or one for a Character not registered, changes nothing.
 */
export function recordDeclaredProducer(instanceId: string, producerUserId: unknown, file = REGISTRY_FILE): boolean {
    if (typeof producerUserId !== "string" || !SAFE_ID.test(producerUserId)) return false;
    let registry: ReturnType<typeof readRegistryText>;
    // v0.8.15.47: a registration that cannot be read is an error in the log (nothing is changed).
    try { registry = readRegistryText(file); }
    catch (error) { console.error(`[ProducerUsers] the producer ${producerUserId} declared by ${instanceId} was not recorded: the Character registration ${file} cannot be read: ${error instanceof Error ? error.message : String(error)}`); return false; }
    const entry = registry.instances?.find((item) => item?.instanceId === instanceId);
    if (!entry || entry.producerUserId === producerUserId) return false;
    entry.producerUserId = producerUserId;
    const temp = `${file}.${process.pid}.producer.tmp`;
    writeFileDurableSync(temp, `${JSON.stringify(registry, null, 2)}\n`, "utf8"); placeWrittenSync(temp, file);
    return true;
}
