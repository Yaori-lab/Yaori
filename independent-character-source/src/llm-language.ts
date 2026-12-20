import type { ChatId } from "./types.ts";
import {
    DEFAULT_CONVERSATION_LANGUAGE,
    resolveConversationLanguage,
    type ConversationLanguage,
} from "./conversation-language.ts";

export type { ConversationLanguage } from "./conversation-language.ts";
export { DEFAULT_CONVERSATION_LANGUAGE } from "./conversation-language.ts";
export type PromptLanguage = "en";

export type LlmLanguageContext = Readonly<{
    conversationLanguage: ConversationLanguage;
    promptLanguage: PromptLanguage;
    outputLanguage: ConversationLanguage;
}>;

export const DEFAULT_PROMPT_LANGUAGE: PromptLanguage = "en";

/**
 * Chat-owned conversation-language routing. v0.8.5.5.2 resolves explicit > auto-sticky > compatibility fallback.
 * Prompt language stays English; natural-language output follows the resolved conversation language.
 */
export function llmLanguageContextForChat(chatId?: ChatId | null): LlmLanguageContext {
    const conversationLanguage = chatId ? resolveConversationLanguage(chatId) : DEFAULT_CONVERSATION_LANGUAGE;
    return Object.freeze({
        conversationLanguage,
        promptLanguage: DEFAULT_PROMPT_LANGUAGE,
        outputLanguage: conversationLanguage,
    });
}
