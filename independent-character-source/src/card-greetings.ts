/**
 * T280 (Character Card V3 greetings): which of the card's greetings opens a new chat. The greeting is only a reference; the
 * Character greets in its own words (character.ts firstMessageGreetingTopic, groupGreetingSection).
 *
 * - An individual chat: first_mes; with the Character's setting cardGreetingChoice (the editor's "how a new chat starts"),
 *   one of first_mes and alternate_greetings, a different one from chat to chat.
 * - A group chat: one of group_only_greetings (none: no greeting, as before).
 * The choice is the chat's own (its ID), so a chat keeps the same greeting however often its first words are asked again.
 */
import type { ChatDefinition } from "./types.ts";

/** The card's greetings as the card has them. */
export type CardGreetings = { firstMes: string; alternateGreetings: readonly string[]; groupOnlyGreetings: readonly string[] };

/** A number of the chat's ID (the same ID, the same number). */
function chatNumber(chatId: string): number {
    let hash = 0;
    for (const char of chatId) hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0;
    return hash;
}

/** The greetings a chat may open with (the empty ones left out). */
export function greetingCandidates(card: CardGreetings, kind: ChatDefinition["kind"], choice: boolean): string[] {
    const candidates = kind === "group" ? card.groupOnlyGreetings : choice ? [card.firstMes, ...card.alternateGreetings] : [card.firstMes];
    return candidates.filter((text) => text.trim() !== "");
}

/** The greeting this chat opens with ("": none). */
export function cardGreeting(card: CardGreetings, chat: Pick<ChatDefinition, "id" | "kind">, choice: boolean): string {
    const candidates = greetingCandidates(card, chat.kind, choice);
    return candidates.length ? candidates[chatNumber(chat.id) % candidates.length]! : "";
}
