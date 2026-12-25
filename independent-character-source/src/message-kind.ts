/**
 * Which messages are a USER's (v0.8.15.19 (B1)): a USER message is one with a userId. This is the only copy of that rule
 * (R13); storage.ts exports it for its callers, and character.ts reads it here (storage.ts imports character.ts).
 */
import type { StoredMessage } from "./types.ts";

/** v0.8.15.19 (B1): a USER message is one with a userId (the only rule; Akane Chat uses the same). */
export function isUserMessage(message: Pick<StoredMessage, "speakerId" | "userId">): boolean {
    return typeof message.userId === "string";
}
