// T274 (the update's and the backup's screens had the words of the 16 languages, but each page kept its own list of two, English
// and Japanese): the language a screen shows, from what its server gives (status-page.js pageLanguage: { locale, auto, languages }),
// by the rule of the other screens (Heaven's Door's i18n-core.js matchUiLocale, served beside this file by update.js and backup.js).
import { matchUiLocale } from "/i18n-core.js";

/**
 * The screen's language, one of `look.languages`: with Auto the first of this browser's languages the screen has words in, else (or
 * when the browser gives none of them) Akane Chat's UI language ("zh-CN" is zh-Hans, "pt-BR" pt, a dialect its language); English
 * when the screen has neither.
 */
export function screenLocale(look, browser) {
    const languages = Array.isArray(look?.languages) ? look.languages : ["en"];
    const tags = Array.isArray(browser?.languages) && browser.languages.length ? browser.languages : [browser?.language];
    return (look?.auto ? matchUiLocale(tags, languages) : null) ?? matchUiLocale([look?.locale], languages) ?? "en";
}
