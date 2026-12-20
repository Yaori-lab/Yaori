import { CHARACTERS } from "./character.ts";
import type { ChatDefinition, ChatId } from "./types.ts";

export const CHATS: Record<ChatId, ChatDefinition> = {};

/**
 * v0.8.10.6: in an Independent Character process, the chats come from Akane Chat (what it told this Character since it
 * started). A reload keeps them (it used to drop every chat Akane Chat had given, until the next sync, losing speech in
 * progress). v0.8.15.19 (B27): there is no mode without Akane Chat any more, so the old local groups.json groups are
 * never chats; before server.ts sets the projection (at startup) there is only the Character's own individual chat.
 */
let chatProjection: (() => ChatDefinition[]) | null = null;
export function setChatProjection(projection: (() => ChatDefinition[]) | null): void { chatProjection = projection; reloadChats(); }

/**
 * v0.8.15.84 (item 1 of the review of v0.8.15.74): who is told when a chat stops being one of the Character's
 * (deleted, left, no longer projected), so the copies of its history kept for it are let go (server.ts).
 */
const chatRemovedListeners = new Set<(chatId: ChatId) => void>();
export function onChatRemoved(listener: (chatId: ChatId) => void): () => void { chatRemovedListeners.add(listener); return () => chatRemovedListeners.delete(listener); }
export function chatRemoved(chatId: ChatId): void { for (const listener of chatRemovedListeners) listener(chatId); }

export function reloadChats(): void {
    const before = Object.keys(CHATS);
    const next: Record<ChatId, ChatDefinition> = {};
    for (const character of Object.values(CHARACTERS)) {
        next[character.id] = { id: character.id, title: character.name, participantIds: [character.id], kind: "individual" };
    }
    if (chatProjection) for (const chat of chatProjection()) next[chat.id] = { ...chat, participantIds: [...chat.participantIds] };
    for (const key of Object.keys(CHATS)) delete CHATS[key];
    Object.assign(CHATS, next);
    for (const chatId of before) if (!Object.hasOwn(CHATS, chatId)) chatRemoved(chatId);
}

reloadChats();

export function getChat(chatId: ChatId): ChatDefinition {
    const chat = CHATS[chatId];
    if (!chat) throw new Error(`Chat ${chatId} does not exist.`);
    return chat;
}
