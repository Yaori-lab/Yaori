/**
 * v0.8.22.102 (T84, R13: the one way a language tag finds its words): the 16 languages the product's own words are written in
 * (the UI's, public/i18n/locales.json), and which of them a BCP 47 tag (a chat's conversation language, a UI language, a browser's)
 * takes: its language, Chinese by its script (Traditional, Cantonese: zh-TW; Simplified, Wu: zh-Hans), a dialect or a variety as its
 * language ("ja-x-kyoto": ja, "pt-BR": pt). Null: none of them (the caller says what then: English, or "multi"). Until 0.8.22.101
 * the same choice was written six times, and not alike (Cantonese was Traditional Chinese for the recall wording and English for
 * the held-back reason). The same file in the Character, Akane Chat and Heaven's Door (src/), and as sixteen-languages.cjs in the
 * local servers' setup; Akane Chat's pages (public/i18n-core.js) give the same answers (a test checks it).
 */
export const SIXTEEN_LANGUAGES = Object.freeze(["ja", "en", "zh-Hans", "zh-TW", "ko", "es", "fr", "de", "it", "pt", "ru", "hi", "bn", "id", "tr", "vi"]);

export function sixteenLanguageOf(tag: unknown): string | null {
    const text = typeof tag === "string" ? tag.trim().replace(/_/gu, "-") : "";
    if (!text) return null;
    let locale: Intl.Locale;
    try { locale = new Intl.Locale(text).maximize(); } catch { return null; } // not a language tag: none of them
    const language = locale.language;
    if (language === "zh" || language === "yue" || language === "wuu") return language === "yue" || locale.script === "Hant" ? "zh-TW" : "zh-Hans";
    return SIXTEEN_LANGUAGES.includes(language) ? language : null;
}
