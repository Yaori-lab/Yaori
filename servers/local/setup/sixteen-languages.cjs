'use strict';
/**
 * v0.8.22.102 (T84, R13): the same choice as sixteen-languages.ts (the Character, Akane Chat and Heaven's Door), for the local
 * servers' setup (CommonJS): which of the product's 16 languages a BCP 47 tag takes; null when none. A test checks both give the
 * same answers.
 */
const SIXTEEN_LANGUAGES = Object.freeze(['ja', 'en', 'zh-Hans', 'zh-TW', 'ko', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'hi', 'bn', 'id', 'tr', 'vi']);

function sixteenLanguageOf(tag) {
    const text = typeof tag === 'string' ? tag.trim().replace(/_/gu, '-') : '';
    if (!text) return null;
    let locale;
    try { locale = new Intl.Locale(text).maximize(); } catch { return null; } // not a language tag: none of them
    const language = locale.language;
    if (language === 'zh' || language === 'yue' || language === 'wuu') return language === 'yue' || locale.script === 'Hant' ? 'zh-TW' : 'zh-Hans';
    return SIXTEEN_LANGUAGES.includes(language) ? language : null;
}

module.exports = { SIXTEEN_LANGUAGES, sixteenLanguageOf };
