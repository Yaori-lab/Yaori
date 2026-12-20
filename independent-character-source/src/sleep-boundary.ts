/**
 * v0.8.22.81 (T32: the Short-term Memory after sleep): for a
 * Character of the type Human or Prosthetic with Long-term Memory on, the end of what the last consolidation that completed
 * for it covered (its Long-term Memory DB's episodic_consolidation_state: that run's snapshot cut-off) bounds its Short-term
 * Memory (the Live Conversation). The messages up to it are no longer given automatically, those after it (also the ones that
 * came during the consolidation) are. A consolidation that failed or stopped writes no mark, so the boundary does not move.
 * AI, Synthetic, and a Character with Long-term Memory off keep the Live Conversation as before. Nothing is deleted: the
 * messages up to the boundary are recalled from Mid-term, Long-term and Complete Memory.
 */
import type { EffectiveCognition } from "./cognition.ts";
import { recentConversationMessages } from "./storage.ts";
import type { StoredMessage } from "./types.ts";

/** The end of the last completed consolidation of a Character (null: none), set by the server from its Long-term Memory DB. */
let consolidatedThrough: ((characterId: string) => string | null) | null = null;
export function setConsolidatedThrough(source: ((characterId: string) => string | null) | null): void { consolidatedThrough = source; }

/** The Character's boundary after sleep (null: none: not a type that sleeps, Long-term Memory off, or no consolidation yet). */
export function sleepBoundary(characterId: string, profile: Pick<EffectiveCognition, "family" | "longTermMemory">): string | null {
    if (!consolidatedThrough || !profile.longTermMemory || (profile.family !== "human" && profile.family !== "prosthetic")) return null;
    return consolidatedThrough(characterId);
}

/** The messages after the Character's boundary after sleep (all of them when it has none). */
export function sinceSleep<T extends Pick<StoredMessage, "timestamp">>(characterId: string, profile: Pick<EffectiveCognition, "family" | "longTermMemory">,
    messages: readonly T[]): readonly T[] {
    const boundary = sleepBoundary(characterId, profile);
    if (boundary === null) return messages;
    const end = Date.parse(boundary);
    return messages.filter((message) => !(Date.parse(message.timestamp) <= end)); // a time that cannot be read is kept (nothing left out by it)
}

/** The Character's Live Conversation of a chat: its last messages after its boundary after sleep (storage.ts recentConversationMessages). */
export function liveConversation(characterId: string, profile: Pick<EffectiveCognition, "family" | "longTermMemory">,
    messages: readonly StoredMessage[], maxMessages?: number): StoredMessage[] {
    return recentConversationMessages(sinceSleep(characterId, profile, messages), maxMessages);
}
