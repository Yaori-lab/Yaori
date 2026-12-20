import path from "node:path";
import { requiredListAt, requiredStoredObject } from "./stored-object.ts";
import { acceptLanguageTags, AUTO_UI_FALLBACK, matchUiLocale } from "../public/i18n-core.js";
import { uiLanguageCodes } from "./ui-languages.ts";

/**
 * v0.8.19.15: [UI language] "Auto" follows the browser's language. The first measure is the browser's
 * Accept-Language: GET /api/ui/locale takes the language from it (the same rule as the pages, public/i18n-core.js) and
 * keeps it as ui.autoLocale. A page sends PUT /api/ui/locale/auto only when its own list (navigator.languages) gives
 * another one. A header without a language (absent, or "*" as Node's fetch sends it for another server) changes nothing.
 */

let codesCache: string[] | null = null;

/** The UI languages: public/i18n/locales.json (read once) and the ones the user added (T164: read each time, as they are added while running). */
export function uiLocaleCodes(publicDir: string, root: string): string[] {
    if (!codesCache) {
        const file = path.join(publicDir, "i18n", "locales.json");
        // v0.8.20.13 (R10): through the one entry; the list is required
        codesCache = requiredListAt(file, requiredStoredObject(file), "locales").map((item) => String(item.code ?? "")).filter(Boolean);
    }
    return uiLanguageCodes(codesCache, root);
}

/** The UI language an Accept-Language header asks for (English when none of its languages is one), or null without a language. */
export function acceptLanguageUiLocale(header: string | string[] | undefined, codes: readonly string[]): string | null {
    const tags = acceptLanguageTags(Array.isArray(header) ? header.join(",") : header) as string[];
    if (!tags.length) return null;
    return (matchUiLocale(tags, [...codes]) as string | null) ?? AUTO_UI_FALLBACK;
}
