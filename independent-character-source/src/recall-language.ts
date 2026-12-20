import { resolveConversationLanguage } from "./conversation-language.ts";
import type { ChatId } from "./types.ts";
import { characterWords, filledIn } from "./character-words.ts";
import { sixteenLanguageOf } from "./sixteen-languages.ts";

/**
 * Wording that is added to LongMemory / Unified Recall retrieval queries. It is written in the chat's
 * conversation language (explicit or auto, as selected in Akane Chat) so keyword (FTS) recall matches
 * memories written in that language. Prompts sent to the model stay English; only retrieval text follows
 * the conversation language. Languages without wording here use English.
 *
 * The wording of each language is in i18n/<language>.json (character-words.ts; v0.8.22.102). Translations other than en/ja are
 * machine-authored and should be reviewed by native speakers.
 */
export type RecallWording = {
    personFrame: (name: string, birthDate: string) => string;
    identityUncertain: (current: string, conflicts: string) => string;
    additionalPurpose: string;
    omitted: string;
    listSeparator: string;
};

/** The language whose wording a conversation language takes (sixteen-languages.ts; English when none of them). */
export function recallWordingKey(language: string): string {
    return sixteenLanguageOf(language) ?? "en";
}

const made = new Map<string, RecallWording>();
/** v0.8.22.102 (T84): the wording is in the Character's words, i18n/<language>.json recallWording (until 0.8.22.101 it was written here). */
export function recallWording(language: string): RecallWording {
    const key = recallWordingKey(language);
    let wording = made.get(key);
    if (!wording) {
        const words = characterWords(key).recallWording;
        wording = {
            personFrame: (name, birthDate) => filledIn(words.personFrame, { name, birthDate }),
            identityUncertain: (current, conflicts) => filledIn(words.identityUncertain, { current, conflicts }),
            additionalPurpose: words.additionalPurpose, omitted: words.omitted, listSeparator: words.listSeparator,
        };
        made.set(key, wording);
    }
    return wording;
}

/** Wording for the chat a retrieval query belongs to; English when the chat is unknown. */
export function recallWordingForChat(chatId: ChatId | undefined | null): RecallWording {
    if (!chatId) return recallWording("en");
    return recallWording(resolveConversationLanguage(chatId));
}
