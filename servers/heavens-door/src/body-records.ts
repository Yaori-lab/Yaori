import { storedOneOf, storedShape, storedTime } from "./stored-file.ts";

/**
 * v0.8.22.24 (R10, R13): two records a Character keeps of its own body, each as a shape for the one entry (stored-file.ts),
 * in one place for both programs that read them: the Character (puberty.ts, cyberization.ts) and Heaven's Door, whose fork
 * carries them over under the new ID (the same file in both). Every part is what the Character's stores write.
 */
export type StoredPubertyEvent = { characterId: string; kind: "menarche" | "spermarche"; birthDate: string; at: string };
export type StoredPubertyFile = { schemaVersion: 1; scheduled: StoredPubertyEvent[] };
/** data/puberty/<ID>.json: the events the Character is waiting for. */
export const storedPubertyFile = storedShape<StoredPubertyFile>({
    schemaVersion: storedOneOf(1),
    scheduled: [{ characterId: "string", kind: storedOneOf("menarche", "spermarche"), birthDate: "string", at: storedTime }], // `at` is compared as a time: a time as it is written
});

export type StoredCyberizationRequest = { requestId: string; chatId: string; requestedAt: string; state: "pending" | "approved" | "declined" | "rejected"; answeredAt?: string; reason?: string };
export type StoredCyberizationFile = { schemaVersion: 1; requests: StoredCyberizationRequest[]; remarks: { at?: string; done: Record<string, string[]> } };
/** data/cyberization/<ID>.json: its requests, and the remarks it made after a surgery (stage: the chats). */
export const storedCyberizationFile = storedShape<StoredCyberizationFile>({
    schemaVersion: storedOneOf(1),
    requests: [{ requestId: "string", chatId: "string", requestedAt: "string", state: storedOneOf("pending", "approved", "declined", "rejected"), "answeredAt?": "string", "reason?": "string" }],
    remarks: { "at?": "string", done: { "*": ["string"] } },
});
