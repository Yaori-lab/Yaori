/**
 * v0.8.13.16: one screen language for all of Yaori. Akane Chat keeps it (its config/settings.json ui.locale). The
 * other screens ask it for the language whenever a page loads or comes back to the front, and save a choice made on
 * their own picker there as well. Each keeps a copy in its own settings, used while Akane Chat does not answer.
 * T330 (a language, a mode or the descriptions' switch chosen on this screen while Akane Chat did not answer was lost when it
 * answered again, and the pages were told a fixed mode and "off" meanwhile): a choice Akane Chat has not taken waits in this
 * server and is passed on the first time Akane Chat answers again (one request then, none otherwise); without an answer a page
 * is told the choice waiting, else what Akane Chat said last. Both are held in memory for the Akane Chat at a URL, nothing is
 * stored: the language chosen is in this screen's own settings already, and the mode is remembered by the browser.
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

/** What Akane Chat answered: a JSON object, or {} for anything else. */
type ChatAnswer = Record<string, unknown>;

/** T330: a choice sent to Akane Chat (PUT): its answer ({} when it refused it), or null when it does not answer. */
async function putChoice(chatUrl: string, pathname: string, body: ChatAnswer, timeoutMs: number): Promise<ChatAnswer | null> {
    try {
        const response = await fetch(`${chatUrl}${pathname}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
        return response.ok ? ((await response.json()) as ChatAnswer) : {};
    } catch { return null; /* Akane Chat does not run */ }
}

/** The setting and language of an answer of Akane Chat, or null when it has no language. */
function localeStateOf(body: ChatAnswer): UiLocaleState | null {
    const locale = body.locale;
    if (typeof locale !== "string" || !locale) return null;
    return { locale, resolved: typeof body.resolved === "string" && body.resolved ? body.resolved : locale };
}

/** Akane Chat's setting and language, or null when it does not answer (or answers without a language). */
async function chatUiLocaleState(chatUrl: string, acceptLanguage: string, timeoutMs: number): Promise<UiLocaleState | null> {
    try {
        const response = await fetch(`${chatUrl}/api/ui/locale`, { headers: { "accept-language": acceptLanguage || "*" }, signal: AbortSignal.timeout(timeoutMs) });
        if (!response.ok) return null;
        return localeStateOf((await response.json()) as ChatAnswer);
    } catch { return null; /* Akane Chat does not run */ }
}

/** T330: the language chosen on this screen that the Akane Chat at a URL has not taken yet (it did not answer). */
const waitingLocales = new Map<string, string>();

/**
 * T330: Akane Chat answers (`told`): a language waiting for it is passed on now, and its answer to that is what it says (null:
 * it stopped answering; the language waits on). Taken off the list before it is sent: pages asking at once send it once.
 */
async function afterWaitingLocale(chatUrl: string, told: UiLocaleState, timeoutMs: number): Promise<UiLocaleState | null> {
    const locale = waitingLocales.get(chatUrl);
    waitingLocales.delete(chatUrl);
    if (locale === undefined || locale === told.locale) return told;
    const answer = await putChoice(chatUrl, "/api/ui/locale", { locale }, timeoutMs);
    if (answer !== null) return localeStateOf(answer) ?? told;
    waitingLocales.set(chatUrl, locale);
    return null;
}

/**
 * Akane Chat's setting and language (the setting copied into this screen's own settings when it changed), or the own ones without an
 * answer. A language this screen does not have keeps its own. T164 (R10): the list of this screen's languages (with the ones the user
 * added) is asked outside any catch, so one of them that cannot be read is an error naming it, not this screen's own language.
 */
export async function sharedUiLocaleState(chatUrl: string, own: OwnLocale, acceptLanguage = "*", timeoutMs = 1500): Promise<UiLocaleState> {
    const answered = await chatUiLocaleState(chatUrl, acceptLanguage, timeoutMs);
    const told = answered && await afterWaitingLocale(chatUrl, answered, timeoutMs);
    if (told && told.locale === own.read()) return told;
    if (told && (told.locale === AUTO_UI_LOCALE || own.codes().includes(told.locale))) { own.save(told.locale); return told; }
    return ownState(own, acceptLanguage);
}

/** Akane Chat's language in use (v0.8.19.15: for "Auto", the language the browser told), for this screen's server. */
export async function sharedUiLocale(chatUrl: string, own: OwnLocale, timeoutMs = 1500): Promise<string> {
    return (await sharedUiLocaleState(chatUrl, own, "*", timeoutMs)).resolved;
}

/**
 * A choice made on this screen: saved here (checked), then in Akane Chat for every other screen. T330: when Akane Chat does not
 * answer, it waits and is passed on the first time it answers again (sharedUiLocaleState), instead of being overwritten then.
 */
export async function saveSharedUiLocale(chatUrl: string, locale: string, own: OwnLocale, timeoutMs = 3000): Promise<string> {
    const value = own.save(locale);
    if (await putChoice(chatUrl, "/api/ui/locale", { locale: value }, timeoutMs) === null) waitingLocales.set(chatUrl, value);
    else waitingLocales.delete(chatUrl);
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
 * T330: one switch Akane Chat keeps for every screen (its GET and PUT at `pathname` answer { [field]: value }), as this server
 * passes it on: `shown`, what a page is told: Akane Chat's value; without an answer the choice waiting for it, else what it said
 * last, else null (this server has heard none). `save`, a choice made on this screen: Akane Chat's answer; without one the choice
 * waits and is passed on the first time `shown` gets an answer again (one request then). `read`: the value of an answer.
 */
function sharedSwitch<T>(pathname: string, field: string, read: (value: unknown) => T) {
    const byChat = new Map<string, { waiting?: T; known?: T }>();
    const keptOf = (chatUrl: string) => byChat.get(chatUrl) ?? byChat.set(chatUrl, {}).get(chatUrl)!;
    async function save(chatUrl: string, value: T, timeoutMs: number): Promise<T> {
        const kept = keptOf(chatUrl);
        delete kept.waiting; // before it is sent: pages asking at once send it once
        const answer = await putChoice(chatUrl, pathname, { [field]: value }, timeoutMs);
        if (answer === null) { kept.waiting = value; return value; } // Akane Chat does not run: it waits
        if (answer[field] === undefined) return value; // Akane Chat refused it: only this page shows the choice
        return (kept.known = read(answer[field]));
    }
    async function shown(chatUrl: string, timeoutMs: number): Promise<T | null> {
        const kept = keptOf(chatUrl);
        let told: ChatAnswer | null = null;
        try {
            const response = await fetch(`${chatUrl}${pathname}`, { signal: AbortSignal.timeout(timeoutMs) });
            if (response.ok) told = (await response.json()) as ChatAnswer;
        } catch { /* Akane Chat does not run */ }
        if (told === null) return kept.waiting ?? kept.known ?? null;
        if (kept.waiting !== undefined) return save(chatUrl, kept.waiting, timeoutMs);
        return (kept.known = read(told[field]));
    }
    return { shown, save };
}

/**
 * v0.8.13.24: "Show descriptions" on the Character settings screens (Gold Experience, Heaven's Door, Akane Chat's
 * editor). Akane Chat keeps the one switch (ui.showHints). T330: while it does not answer, the choice made here meanwhile, else
 * what it said last; off only when this server has heard neither (the switch as the product ships it).
 */
const hintsSwitch = sharedSwitch<boolean>("/api/ui/hints", "show", (value) => value === true);
export async function sharedUiHints(chatUrl: string, timeoutMs = 1500): Promise<boolean> {
    return (await hintsSwitch.shown(chatUrl, timeoutMs)) ?? false;
}

/** A choice made on this screen, saved in Akane Chat for the other screens (T330: passed on later when it does not answer now). */
export async function saveSharedUiHints(chatUrl: string, show: unknown, timeoutMs = 3000): Promise<boolean> {
    if (typeof show !== "boolean") throw new Error("show must be a boolean.");
    return hintsSwitch.save(chatUrl, show, timeoutMs);
}

/**
 * T241: the light or dark mode of every screen, or the system's ("system", the default). Akane Chat keeps it (ui.theme).
 * T330: while it does not answer, the choice made here meanwhile, else what it said last; null when this server has heard
 * neither: the page keeps the mode its browser remembers (ui-theme.js), which a fixed "system" overwrote.
 */
export type UiTheme = "light" | "dark" | "system";
const UI_THEMES: readonly UiTheme[] = ["light", "dark", "system"];
const uiThemeOf = (value: unknown): UiTheme => UI_THEMES.find((theme) => theme === value) ?? "system";
const themeSwitch = sharedSwitch<UiTheme>("/api/ui/theme", "theme", uiThemeOf);
export async function sharedUiTheme(chatUrl: string, timeoutMs = 1500): Promise<UiTheme | null> {
    return themeSwitch.shown(chatUrl, timeoutMs);
}

/** A choice made on this screen, saved in Akane Chat for the other screens (T330: passed on later when it does not answer now). */
export async function saveSharedUiTheme(chatUrl: string, theme: unknown, timeoutMs = 3000): Promise<UiTheme> {
    const choice = UI_THEMES.find((known) => known === theme);
    if (choice === undefined) throw new Error("theme must be light, dark or system.");
    return themeSwitch.save(chatUrl, choice, timeoutMs);
}
