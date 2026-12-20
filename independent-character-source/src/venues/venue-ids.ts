/**
 * v0.8.15.66: the chat IDs of venues outside Akane Chat, with no imports (character.ts asks about them when it builds
 * a prompt; a module that reached chats.ts from there would make a cycle). Every venue's chat IDs start with its
 * kind: `misskey-…`. A chat of a venue is never one of Akane Chat's.
 */
export const VENUE_CHAT_PREFIXES = ["misskey-"] as const;
export function isVenueChatId(chatId: string): boolean { return VENUE_CHAT_PREFIXES.some((prefix) => chatId.startsWith(prefix)); }
