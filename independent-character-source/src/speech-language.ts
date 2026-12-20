/**
 * v0.8.15.43: the chat's conversation language as the language the Character speaks in.
 *
 * The conversation language of a chat (Akane Chat's choice: an explicit BCP 47 tag, or the language it detected) is
 * put into the system prompt as one rule in English:
 *   "The rule of this chat is to talk in Japanese (Kyoto dialect). You also speak in Japanese (Kyoto dialect)."
 * A card writes the rule where it wants with the macro {{speech_language}} (character.ts expandParticipantMacros);
 * a card without the macro gets the rule at the end of "# Current chat" (character.ts conversationContext).
 *
 * The choices are the one list of conversation-languages.js, the same file as Akane Chat's (public/; v0.8.22.102, T85: until
 * 0.8.22.101 the list was written here and again in Akane Chat, kept equal by a test). A dialect, a regional variety
 * or a speech style is a BCP 47 private-use tag ("ja-x-kyoto", "en-GB-x-cockney", "ja-x-neko"); Akane Chat never
 * detects one, so a Character speaks that way only when the chat's language was chosen explicitly.
 */

import { CONVERSATION_LANGUAGES } from "./conversation-languages.js";

export type SpeechLanguageChoice = Readonly<{ tag: string; nativeName: string; english: string }>;

/** The explicit choices, in the order Akane Chat shows them (conversation-languages.js). */
export const SPEECH_LANGUAGE_CHOICES: readonly SpeechLanguageChoice[] = CONVERSATION_LANGUAGES;

/** What Akane Chat's detector reports (akane-chat/src/conversation-language.ts) but does not offer as a choice. */
const DETECTED_ONLY: Readonly<Record<string, string>> = Object.freeze({
    zh: "Chinese (Simplified)",
    "zh-Hant": "Chinese (Traditional)",
});

const BY_TAG: ReadonlyMap<string, SpeechLanguageChoice> = new Map(SPEECH_LANGUAGE_CHOICES.map((item) => [item.tag.toLowerCase(), item]));

/** The macro that puts the rule where the card wants it. */
export const SPEECH_LANGUAGE_MACRO = /\{\{\s*speech_language\s*\}\}/giu;

export function hasSpeechLanguageMacro(text: string | null | undefined): boolean {
    return typeof text === "string" && new RegExp(SPEECH_LANGUAGE_MACRO.source, "iu").test(text);
}

/**
 * The English name of a conversation language for the rule: the table above; else the language's English name
 * (Intl, so "ar" is "Arabic" without a table row); a tag nobody can name is an error, never a guess.
 */
export function speechLanguageName(tag: string): string {
    const listed = BY_TAG.get(tag.toLowerCase());
    if (listed) return listed.english;
    const detected = DETECTED_ONLY[tag];
    if (detected) return detected;
    let name: string | undefined;
    try { name = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" }).of(tag); } catch { name = undefined; }
    if (!name) throw new Error(`Conversation language ${tag} has no English name for the speech rule.`);
    return name;
}

/** The rule sentence, in the form decided. */
export function speechLanguageRule(tag: string): string {
    const name = speechLanguageName(tag);
    return `The rule of this chat is to talk in ${name}. You also speak in ${name}.`;
}

/**
 * v0.8.15.175 (the English Concierge and Butler greeted in Japanese): in a chat where nothing has been said and
 * no language was chosen (Akane Chat's state is only its fallback, the screen's language), the Character speaks the
 * language its card is written in — the first words of an empty chat. From the person's first message on, the chat's
 * language follows them (Akane Chat's detection), and the usual rule applies.
 */
export const CARD_LANGUAGE_RULE = "No one has spoken in this chat yet and no language has been chosen for it: speak in the language your Character Card is written in. From the person's first message on, the chat's language follows them.";
