import { requiredStoredJson, storedOneOf, storedShape } from "./stored-file.ts";

/**
 * v0.8.22.5 (R10, R13): the registration of the Characters (config/independent-characters.json) as Akane Chat writes it,
 * said once for everything that reads it (the reading at startup, the lifecycle of the Characters, the producers). Each
 * had looked at its own part by hand: that `instances` and `banned` were lists, or the entries of `instances` but not
 * `alwaysOn` and not the entries of `banned`. `banned` is left out when no Character is BANned, `producerUserId` and
 * `alwaysOn` when there is none. The rules of the values (an ID once, an address on this computer) are the startup's
 * (independent-character-interface.ts).
 * v0.8.22.18: the same file in Heaven's Door, which reads whether a Character is BANned (it read `banned` by hand, and a
 * registration that could not be read BANned nobody); it needs the entry alone (stored-file.ts).
 */
export type RegisteredCharacter = { instanceId: string; baseUrl: string; tokenEnv: string; producerUserId?: string; alwaysOn?: true };
export type StoredRegistry = { version: 1; instances: RegisteredCharacter[]; banned?: Array<RegisteredCharacter & { name: string; bannedAt: string }> };
const REGISTERED = { instanceId: "string", baseUrl: "string", tokenEnv: "string", "producerUserId?": "string", "alwaysOn?": storedOneOf(true) } as const;
const storedRegistry = storedShape<StoredRegistry>({ version: storedOneOf(1), instances: [REGISTERED], "banned?": [{ ...REGISTERED, name: "string", bannedAt: "string" }] });

/** The registration in `file`, as it is stored; no such file is an error too (the registration ships with the product). */
export function storedRegistryOf(file: string): StoredRegistry {
    return requiredStoredJson(file, storedRegistry);
}
