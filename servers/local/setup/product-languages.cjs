'use strict';
/**
 * v0.8.22.102 (T84, R13): the same choice as product-languages.ts (the Character, Akane Chat and Heaven's Door), for the local
 * servers' setup (CommonJS): which of the product's languages (T291: 20, with Arabic, Urdu, Persian and Hebrew) a BCP 47 tag takes;
 * null when none. A test checks both give the same answers.
 */
const PRODUCT_LANGUAGES = Object.freeze(['ja', 'en', 'zh-Hans', 'zh-TW', 'ko', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'hi', 'bn', 'id', 'tr', 'vi', 'ar', 'ur', 'fa', 'he']);

function productLanguageOf(tag) {
    const text = typeof tag === 'string' ? tag.trim().replace(/_/gu, '-') : '';
    if (!text) return null;
    let locale;
    try { locale = new Intl.Locale(text).maximize(); } catch { return null; } // not a language tag: none of them
    const language = locale.language;
    if (language === 'zh' || language === 'yue' || language === 'wuu') return language === 'yue' || locale.script === 'Hant' ? 'zh-TW' : 'zh-Hans';
    return PRODUCT_LANGUAGES.includes(language) ? language : null;
}

module.exports = { PRODUCT_LANGUAGES, productLanguageOf };
