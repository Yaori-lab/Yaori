import { readFileSync } from "node:fs";
import { productLanguageOf } from "./product-languages.ts";

/**
 * v0.8.22.102 (T84, R13: the Character's own words in one place): what the Character writes or searches with in a chat's language,
 * in i18n/<language>.json (the languages of product-languages.ts; a language that is none of them: English). Until 0.8.22.101
 * the held-back reason was assets/held-back-reason.json, the recall wording was written in recall-language.ts, and only the notice of
 * an unreadable chat was here (in Japanese and English), each choosing the language its own way.
 * - unreadableChatNotice: posted when the Character can no longer read a chat's record (maintenance-announcement.ts).
 * - heldBackReason: the reason of a "held back" record, speech the AI service refused (speech-restraint.ts).
 * - recallWording: added to Long-term Memory and Unified Recall queries, so that keyword recall matches memories written in the
 *   chat's language ({name}, {birthDate}, {current} and {conflicts} are filled in: recall-language.ts).
 * - earlierFileWords (T330): the words by which a message asks for a file given earlier in the chat (attachments.ts reads every
 *   language's, since a message may be written in any of them), each a list of words with "|" between them: `earlier` (it was
 *   given before), `file` (what was given) and `read` (it is to be read or asked about) are looked for from the start of a word
 *   (a longer form of the word counts); `all` (all of them) and `one` to `four` (that many of them) as whole words.
 */
export type RecallWords = { personFrame: string; identityUncertain: string; additionalPurpose: string; omitted: string; listSeparator: string };
export type EarlierFileWords = { earlier: string; file: string; read: string; all: string; one: string; two: string; three: string; four: string };
export type CharacterWords = { unreadableChatNotice: string; heldBackReason: string; recallWording: RecallWords; earlierFileWords: EarlierFileWords };

const read = new Map<string, CharacterWords>();
/** The words of a language tag's language (read once each; they are the product's own files, not stored data). */
export function characterWords(language: unknown): CharacterWords {
    const code = productLanguageOf(language) ?? "en";
    let words = read.get(code);
    if (!words) {
        words = JSON.parse(readFileSync(new URL(`../i18n/${code}.json`, import.meta.url), "utf8")) as CharacterWords;
        read.set(code, words);
    }
    return words;
}

/** A text of these words with its {placeholders} filled in, in one pass (a value that holds "{name}" is not filled again). */
export function filledIn(text: string, values: Readonly<Record<string, string>>): string {
    return text.replace(/\{([A-Za-z]+)\}/gu, (whole, key: string) => (Object.hasOwn(values, key) ? values[key]! : whole));
}
