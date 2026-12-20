import { CHATS } from "./chats.ts";
import { ChatLorebookService } from "./chat-lorebook.ts";
/** v0.8.19.238: the chats' lorebooks (chat-lorebook.ts), one service for the page's API and the Independent Character API. */
export const chatLorebooks = new ChatLorebookService({ chatExists: (chatId) => Object.hasOwn(CHATS, chatId) });
