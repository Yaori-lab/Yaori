/**
 * v0.8.19.168: the image partners' lines. They are the partner's own messages in a chat, so the chat's conversation language
 * chooses them (until 0.8.19.167 the UI language did). T330: in every language of the product (product-languages.ts: the
 * language the chat's conversation language takes, a dialect or a variety as its language), English for a language that is none
 * of them (until T330: Japanese for a Japanese chat, else English).
 */
import { fileURLToPath } from "node:url";
import { StoredDataError } from "./stored-file.ts";
import { requiredStoredObject } from "./stored-object.ts";
import { productLanguageOf } from "./product-languages.ts";

export type PartnerLines = {
    drawing: string;
    drawn: (label: string, width: number, height: number, seconds: number) => string;
    failed: (message: string) => string;
    noPrompt: string;
    cut: string;
};
type Texts = { drawing: string; drawn: string; failed: string; noPrompt: string; cut: string };

/** {label} {w} {h} {s} and {message} are filled in. v0.8.19.211: the words are in i18n/<language>.json (imagePartnerLines), read when used. */
const LINES = ["drawing", "drawn", "failed", "noPrompt", "cut"] as const;
const wordsOf = (language: string): Texts => storedLines(fileURLToPath(new URL(`../i18n/${language}.json`, import.meta.url)));
/** v0.8.20.13 (R10): a language's lines, through the one entry; a file without the five lines is an error naming it. */
function storedLines(file: string): Texts {
    const words = requiredStoredObject(file).imagePartnerLines as Record<string, unknown> | undefined;
    if (!words || typeof words !== "object" || LINES.some((key) => typeof words[key] !== "string")) throw new StoredDataError(file, '"imagePartnerLines" does not hold the five lines');
    return words as Texts;
}

/** T330: the product language whose lines a conversation language takes (R13: productLanguageOf), "en" when it is none of them. */
export function partnerLanguage(language: string): string {
    return productLanguageOf(language) ?? "en";
}

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/gu, (all, key: string) => (key in values ? String(values[key]) : all));

export function partnerLines(language: string): PartnerLines {
    const t = wordsOf(partnerLanguage(language));
    return {
        drawing: t.drawing, noPrompt: t.noPrompt, cut: t.cut,
        drawn: (label, w, h, s) => fill(t.drawn, { label, w, h, s }),
        failed: (message) => fill(t.failed, { message }),
    };
}

