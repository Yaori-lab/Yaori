/**
 * T246: [Translate the rest] of the Settings page (under [UI language]): there only while the language shown is one the user added
 * whose words are partly English, named with how many (Akane Chat's GET /api/ui/languages counts them for each such language).
 * A product language's words come with the product, so it never has the button.
 */
export function installTranslateRest({ t, button }) {
    let languages = [];
    function render(locale) {
        const left = languages.find((language) => language.code === locale)?.untranslated ?? 0;
        button.hidden = left === 0;
        button.textContent = t("uiLanguages.translate", { count: left });
    }
    return {
        render,
        /** Akane Chat's answer about the UI languages, for the language shown: the button drawn again, the translation's state returned. */
        take({ languages: added, translation }, locale) { languages = added; render(locale); return translation; },
    };
}
