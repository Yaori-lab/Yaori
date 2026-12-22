/**
 * v0.8.13.16: one screen language for all of Yaori. Akane Chat keeps it (its config/settings.json ui.locale). The
 * other screens ask it for the language whenever a page loads or comes back to the front, and save a choice made on
 * their own picker there as well. Each keeps a copy in its own settings, used while Akane Chat does not answer.
 */
import { acceptLanguageTags, AUTO_UI_FALLBACK, AUTO_UI_LOCALE, matchUiLocale } from "../public/i18n-core.js";

/** This screen's own language: its setting, its save (checked), and its languages (T164: with the ones the user added). */
type OwnLocale = { read(): string; save(locale: string): string; codes(): string[] };
/**
 * v0.8.19.15: [UI language] "Auto" follows the browser's language. `locale` is the setting ("auto" or a
 * language), `resolved` the language in use. Akane Chat takes the language of "Auto" from the browser's Accept-Language,
 * so the page's header is passed on (acceptLanguage); without one, "*" changes nothing there.
 */
export type UiLocaleState = { locale: string; resolved: string };

/** The language "Auto" stands for on this screen alone (Akane Chat does not answer): the header's, else English. */
function ownState(own: OwnLocale, acceptLanguage: string): UiLocaleState {
    const locale = own.read();
    if (locale !== AUTO_UI_LOCALE) return { locale, resolved: locale };
    // T164 (R10): a UI language the user added that cannot be read is an error naming it, not English
    const codes = own.codes();
    return { locale, resolved: (matchUiLocale(acceptLanguageTags(acceptLanguage), codes) as string | null) ?? AUTO_UI_FALLBACK };
}

/** Akane Chat's setting and language, or null when it does not answer (or answers without a language). */
async function chatUiLocaleState(chatUrl: string, acceptLanguage: string, timeoutMs: number): Promise<UiLocaleState | null> {
    try {
        const response = await fetch(`${chatUrl}/api/ui/locale`, { headers: { "accept-language": acceptLanguage || "*" }, signal: AbortSignal.timeout(timeoutMs) });
        if (!response.ok) return null;
        const body = (await response.json()) as { locale?: unknown; resolved?: unknown };
        const locale = body.locale;
        if (typeof locale !== "string" || !locale) return null;
        return { locale, resolved: typeof body.resolved === "string" && body.resolved ? body.resolved : locale };
    } catch { return null; /* Akane Chat does not run */ }
}

/**
 * Akane Chat's setting and language (the setting copied into this screen's own settings when it changed), or the own ones without an
 * answer. A language this screen does not have keeps its own. T164 (R10): the list of this screen's languages (with the ones the user
 * added) is asked outside any catch, so one of them that cannot be read is an error naming it, not this screen's own language.
 */
export async function sharedUiLocaleState(chatUrl: string, own: OwnLocale, acceptLanguage = "*", timeoutMs = 1500): Promise<UiLocaleState> {
    const told = await chatUiLocaleState(chatUrl, acceptLanguage, timeoutMs);
    if (told && told.locale === own.read()) return told;
    if (told && (told.locale === AUTO_UI_LOCALE || own.codes().includes(told.locale))) { own.save(told.locale); return told; }
    return ownState(own, acceptLanguage);
}

/** Akane Chat's language in use (v0.8.19.15: for "Auto", the language the browser told), for this screen's server. */
export async function sharedUiLocale(chatUrl: string, own: OwnLocale, timeoutMs = 1500): Promise<string> {
    return (await sharedUiLocaleState(chatUrl, own, "*", timeoutMs)).resolved;
}

/** A choice made on this screen: saved here (checked), then in Akane Chat for every other screen. */
export async function saveSharedUiLocale(chatUrl: string, locale: string, own: OwnLocale, timeoutMs = 3000): Promise<string> {
    const value = own.save(locale);
    try {
        await fetch(`${chatUrl}/api/ui/locale`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ locale: value }), signal: AbortSignal.timeout(timeoutMs) });
    } catch { /* Akane Chat does not run: it is passed on the next time a choice is made */ }
    return value;
}

/** v0.8.19.15: the browser's own language for "Auto", when it is not the one of its Accept-Language; kept by Akane Chat only. */
export async function saveSharedAutoUiLocale(chatUrl: string, locale: string, timeoutMs = 3000): Promise<UiLocaleState> {
    const response = await fetch(`${chatUrl}/api/ui/locale/auto`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ locale }), signal: AbortSignal.timeout(timeoutMs) });
    const body = (await response.json().catch(() => ({}))) as { locale?: unknown; resolved?: unknown; error?: unknown };
    if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : `Akane Chat answered ${response.status}.`);
    return { locale: String(body.locale ?? AUTO_UI_LOCALE), resolved: String(body.resolved ?? locale) };
}

/**
 * v0.8.13.24: "Show descriptions" on the Character settings screens (Gold Experience, Heaven's Door, Akane Chat's
 * editor). Akane Chat keeps the one switch (ui.showHints); off whenever it does not answer.
 */
export async function sharedUiHints(chatUrl: string, timeoutMs = 1500): Promise<boolean> {
    try {
        const response = await fetch(`${chatUrl}/api/ui/hints`, { signal: AbortSignal.timeout(timeoutMs) });
        if (response.ok) return ((await response.json()) as { show?: unknown }).show === true;
    } catch { /* Akane Chat does not run */ }
    return false;
}

/** A choice made on this screen, saved in Akane Chat for the other screens. */
export async function saveSharedUiHints(chatUrl: string, show: unknown, timeoutMs = 3000): Promise<boolean> {
    if (typeof show !== "boolean") throw new Error("show must be a boolean.");
    try {
        const response = await fetch(`${chatUrl}/api/ui/hints`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ show }), signal: AbortSignal.timeout(timeoutMs) });
        if (response.ok) return ((await response.json()) as { show?: unknown }).show === true;
    } catch { /* Akane Chat does not run: only this page shows the choice until it is made again */ }
    return show;
}

/**
 * T241: the light or dark mode of every screen, or the system's ("system", the default). Akane Chat keeps it (ui.theme); the
 * system's whenever it does not answer.
 */
export type UiTheme = "light" | "dark" | "system";
const UI_THEMES: readonly UiTheme[] = ["light", "dark", "system"];
const uiThemeOf = (value: unknown): UiTheme => UI_THEMES.find((theme) => theme === value) ?? "system";
export async function sharedUiTheme(chatUrl: string, timeoutMs = 1500): Promise<UiTheme> {
    try {
        const response = await fetch(`${chatUrl}/api/ui/theme`, { signal: AbortSignal.timeout(timeoutMs) });
        if (response.ok) return uiThemeOf(((await response.json()) as { theme?: unknown }).theme);
    } catch { /* Akane Chat does not run */ }
    return "system";
}

/** A choice made on this screen, saved in Akane Chat for the other screens. */
export async function saveSharedUiTheme(chatUrl: string, theme: unknown, timeoutMs = 3000): Promise<UiTheme> {
    if (!UI_THEMES.some((known) => known === theme)) throw new Error("theme must be light, dark or system.");
    try {
        const response = await fetch(`${chatUrl}/api/ui/theme`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ theme }), signal: AbortSignal.timeout(timeoutMs) });
        if (response.ok) return uiThemeOf(((await response.json()) as { theme?: unknown }).theme);
    } catch { /* Akane Chat does not run: only this page shows the choice until it is made again */ }
    return uiThemeOf(theme);
}
