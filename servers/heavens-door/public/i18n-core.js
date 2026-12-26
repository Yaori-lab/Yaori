// Shared UI i18n core (Akane Chat, Heaven's Door, Gold Experience and Crazy Diamond ship identical copies).
// - i18n/locales.json is the single list of UI locales; the language picker is generated from it.
// - Missing keys fall back to the registry's fallback locale (English), then to the key itself; so does a plain word whose
//   placeholders ({count} ...) are not the English word's.
// - Plural entries are objects keyed by Intl.PluralRules categories (zero/one/two/few/many/other),
//   selected with the numeric `count` value.
// - createI18n({ own }): the folder of the locales' own bundles ("/i18n" unless given; v0.8.19.1: a second page of one
//   program, such as Heaven's Door's /create/, has its own).
// - createI18n({ shared, mount }): a shared bundle folder (e.g. "/i18n/character-editor", the texts of the three
//   character editors) is merged into every locale bundle, at the top level or under the `mount` key.
// - T291: numbers, dates and times are formatted with formatLocale (the UI language, Gregorian calendar, ASCII digits).
// - v0.8.19.15: [UI language] "Auto" — the browser's language. The setting "auto" is kept by Akane Chat
//   (ui.locale); the language it stands for is decided from the browser's Accept-Language (the server, on GET
//   /api/ui/locale) and, only when the browser's own list (navigator.languages) gives another one, sent with PUT
//   /api/ui/locale/auto (uiLocaleOfSetting). One rule (closestUiLocale, matchUiLocale) for the server and the pages; no
//   match in any of the browser's languages is English.

const PLURAL_CATEGORIES = new Set(["zero", "one", "two", "few", "many", "other"]);

/** v0.8.19.15: the value of ui.locale that follows the browser's language. */
export const AUTO_UI_LOCALE = "auto";
/** v0.8.19.15: the language "Auto" stands for when none of the browser's languages is a UI language. */
export const AUTO_UI_FALLBACK = "en";

/**
 * v0.8.22.102 (T84: a language tag takes the same of the product's languages here as in the programs' product-languages.ts): Cantonese is
 * Traditional Chinese and Wu Simplified Chinese (until 0.8.22.101 neither was Chinese here, and a Cantonese browser had English).
 */
const CHINESE_OF = Object.freeze({ yue: "Hant", wuu: "Hans" });
function likelySubtags(code) {
    try {
        const locale = new Intl.Locale(code).maximize();
        const script = CHINESE_OF[locale.language];
        return script ? { language: "zh", script, region: locale.region ?? "" } : { language: locale.language, script: locale.script ?? "", region: locale.region ?? "" };
    } catch { return null; }
}

/**
 * The UI language (one of `codes`) for one language tag, or null when none has its language: the exact code; else the
 * same language, script and region; else the same language and script ("zh-Hant", "zh-HK" -> "zh-TW", "zh-CN" ->
 * "zh-Hans", "pt-BR" -> "pt"); else the same language.
 */
export function closestUiLocale(code, codes) {
    const requested = String(code || "").trim().replace(/_/gu, "-");
    if (!requested) return null;
    const exact = codes.find((item) => item.toLowerCase() === requested.toLowerCase());
    if (exact) return exact;
    const want = likelySubtags(requested);
    if (!want) return null;
    const candidates = codes.map((item) => ({ code: item, have: likelySubtags(item) })).filter((item) => item.have?.language === want.language);
    const sameRegion = candidates.find((item) => item.have.script === want.script && item.have.region === want.region);
    const sameScript = candidates.find((item) => item.have.script === want.script);
    return (sameRegion ?? sameScript ?? candidates[0])?.code ?? null;
}

/** v0.8.19.15: the first of the browser's languages (in its order) that has a UI language, or null. */
export function matchUiLocale(tags, codes) {
    for (const tag of Array.isArray(tags) ? tags : []) {
        const found = closestUiLocale(tag, codes);
        if (found) return found;
    }
    return null;
}

/**
 * v0.8.19.15: the languages of an Accept-Language header, highest q first (the header's order among equal ones);
 * q=0 and "*" are left out. A header with none (absent, "*" as Node's fetch sends) gives [].
 */
export function acceptLanguageTags(header) {
    const items = [];
    String(header ?? "").split(",").forEach((part, index) => {
        const [tagPart, ...params] = part.trim().split(";");
        const tag = (tagPart ?? "").trim();
        if (!tag || tag === "*" || !/^[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*$/u.test(tag)) return;
        let q = 1;
        for (const param of params) {
            const match = /^\s*q\s*=\s*([0-9.]+)\s*$/iu.exec(param);
            if (match) q = Number(match[1]);
        }
        if (!Number.isFinite(q) || q <= 0) return;
        items.push({ tag, q, index });
    });
    return items.sort((a, b) => b.q - a.q || a.index - b.index).map((item) => item.tag);
}

/** v0.8.19.15: the browser's own list of languages (navigator.languages, else navigator.language). */
export function browserLanguageTags() {
    const nav = globalThis.navigator;
    if (Array.isArray(nav?.languages) && nav.languages.length) return [...nav.languages];
    return nav?.language ? [nav.language] : [];
}

/**
 * T291: the locale a page formats numbers, dates and times with (toLocaleString, Intl.NumberFormat, Intl.DateTimeFormat): the UI
 * language (`code`; when none is given, the page's <html lang>, which load() sets) with the Gregorian calendar and ASCII digits, as
 * the product's words write them in every language (Persian alone would give Persian digits and the Solar Hijri calendar, Arabic
 * may give Arabic-Indic digits, Bengali its own). A tag Intl cannot read is English.
 */
export function formatLocale(code) {
    const tag = String(code || globalThis.document?.documentElement?.lang || AUTO_UI_FALLBACK).trim().replace(/_/gu, "-");
    try { return new Intl.Locale(tag, { calendar: "gregory", numberingSystem: "latn" }).toString(); }
    catch { return new Intl.Locale(AUTO_UI_FALLBACK, { calendar: "gregory", numberingSystem: "latn" }).toString(); }
}

function pathValue(bundle, key) {
    return key.split(".").reduce((value, part) => value && typeof value === "object" ? value[part] : undefined, bundle);
}

function isPluralEntry(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value)
        && Object.keys(value).length > 0 && Object.keys(value).every((key) => PLURAL_CATEGORIES.has(key));
}

/**
 * T291: a text the user or a Character wrote (a name, a chat's title) inside a line of the screen: isolated, its direction from its
 * own letters (an Arabic title in an English screen reads right to left, an English name in an Arabic one left to right).
 */
export function writtenText(text) {
    const item = globalThis.document.createElement("bdi"); item.textContent = text; return item;
}

/** The placeholders of a word ({name}, {count} ...), sorted. */
export function placeholdersOf(text) {
    return [...text.matchAll(/\{[^{}\s]*\}/gu)].map((match) => match[0]).sort();
}

/** Whether a translation has exactly the English word's placeholders (the pages, and Akane Chat's [Translate the rest]). */
export function placeholdersMatch(english, translated) {
    const wanted = placeholdersOf(english);
    const given = placeholdersOf(translated);
    return wanted.length === given.length && wanted.every((item, index) => item === given[index]);
}

/**
 * T251: a plain word of the language shown, left out where its placeholders are not the English word's (one translated before
 * the English word changed them): that word stays English, as Akane Chat counts it for [Translate the rest].
 */
function ownWord(own, english) {
    if (typeof own !== "string" || typeof english !== "string") return own;
    return placeholdersMatch(english, own) ? own : undefined;
}

function mergeInto(target, source) {
    for (const [key, value] of Object.entries(source ?? {})) {
        const current = target[key];
        if (value && typeof value === "object" && !Array.isArray(value) && current && typeof current === "object" && !Array.isArray(current)) mergeInto(current, value);
        else target[key] = value;
    }
    return target;
}

export function createI18n(options = {}) {
    const sharedFolder = typeof options.shared === "string" ? options.shared.replace(/\/+$/u, "") : "";
    const ownFolder = typeof options.own === "string" && options.own ? options.own.replace(/\/+$/u, "") : "/i18n";
    const mountPath = typeof options.mount === "string" ? options.mount.split(".").filter(Boolean) : [];
    let registry = { version: 1, fallback: "en", locales: [{ code: "en", name: "English", dir: "ltr" }] };
    let selected = {};
    let fallback = {};
    let current = "en";
    let pluralRules = new Intl.PluralRules("en");

    function entry(code) {
        return registry.locales.find((item) => item.code === code);
    }

    /** closestUiLocale among the registry's codes; else the fallback locale. */
    function resolve(code) {
        return closestUiLocale(code, registry.locales.map((item) => item.code)) ?? registry.fallback;
    }

    function pick(value, values) {
        if (isPluralEntry(value)) {
            const count = Number(values.count);
            const category = Number.isFinite(count) ? pluralRules.select(count) : "other";
            return value[category] ?? value.other;
        }
        return value;
    }

    function t(key, values = {}) {
        let value = pick(ownWord(pathValue(selected, key), pathValue(fallback, key)), values);
        if (typeof value !== "string") value = pick(pathValue(fallback, key), values);
        if (typeof value !== "string") value = key;
        return value.replace(/\{([A-Za-z0-9_]+)\}/gu, (_match, name) => Object.hasOwn(values, name) ? String(values[name]) : `{${name}}`);
    }

    async function fetchJson(url) {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
        return response.json();
    }

    /** Fetch that never rejects: a missing or broken bundle falls back instead of stopping the page. */
    async function tryFetchJson(url, fallbackValue) {
        try { return await fetchJson(url); }
        catch (error) {
            console.warn(`[i18n] ${error instanceof Error ? error.message : String(error)}; using fallback`);
            return fallbackValue;
        }
    }

    /** A locale's own bundle with the shared bundle (if any) merged in at the mount point. */
    async function bundle(code, fallbackValue) {
        const own = await tryFetchJson(`${ownFolder}/${code}.json`, fallbackValue);
        if (!sharedFolder) return own;
        const shared = await tryFetchJson(`${sharedFolder}/${code}.json`, {});
        const result = structuredClone(own);
        let node = result;
        for (const part of mountPath) node = (node[part] && typeof node[part] === "object") ? node[part] : (node[part] = {});
        mergeInto(node, shared);
        return result;
    }

    let generation = 0;

    /**
     * Load a UI locale. Overlapping calls are resolved by "latest request wins": an older request that finishes
     * later is discarded, and the registry, bundles, plural rules and document lang/dir are switched together
     * only after everything for the newest request has been fetched. Never rejects: if the registry or a bundle
     * cannot be fetched, English (or, at worst, the raw keys) is shown so the page still starts.
     */
    async function load(code) {
        const ticket = ++generation;
        const nextRegistry = await tryFetchJson("/i18n/locales.json", registry);
        const valid = nextRegistry && Array.isArray(nextRegistry.locales) && nextRegistry.locales.length > 0 && typeof nextRegistry.fallback === "string";
        const usedRegistry = valid ? nextRegistry : registry;
        const previousRegistry = registry;
        registry = usedRegistry; // resolve() reads the registry; restored below if this request is superseded
        const nextCode = resolve(code);
        registry = previousRegistry;
        const nextFallback = await bundle(usedRegistry.fallback, {});
        const nextSelected = nextCode === usedRegistry.fallback ? nextFallback : await bundle(nextCode, nextFallback);
        if (ticket !== generation) return current;
        registry = usedRegistry;
        fallback = nextFallback;
        selected = nextSelected;
        current = nextCode;
        pluralRules = new Intl.PluralRules(current);
        document.documentElement.lang = current;
        document.documentElement.dir = entry(current)?.dir === "rtl" ? "rtl" : "ltr";
        return current;
    }

    /**
     * v0.8.19.15: the language to show for a GET /api/ui/locale answer ({ locale, resolved }). A chosen language is shown
     * as it is. "Auto" is the browser's language (navigator.languages); only when it differs from the one the server took
     * from Accept-Language (`resolved`) is it sent with putAuto(code) (not awaited; a failure is only logged).
     */
    async function uiLocaleOfSetting(state, putAuto) {
        const setting = typeof state?.locale === "string" && state.locale ? state.locale : AUTO_UI_FALLBACK;
        if (setting !== AUTO_UI_LOCALE) return setting;
        const nextRegistry = await tryFetchJson("/i18n/locales.json", registry);
        const codes = (Array.isArray(nextRegistry?.locales) ? nextRegistry.locales : registry.locales).map((item) => item.code);
        const mine = matchUiLocale(browserLanguageTags(), codes) ?? AUTO_UI_FALLBACK;
        if (mine !== state?.resolved && typeof putAuto === "function") {
            Promise.resolve().then(() => putAuto(mine)).catch((error) => { console.warn(`[i18n] the browser's language could not be saved: ${error instanceof Error ? error.message : String(error)}`); });
        }
        return mine;
    }

    return {
        t,
        load,
        uiLocaleOfSetting,
        isCurrent: (code) => code === current,
        locale: () => current,
        locales: () => registry.locales.map((item) => ({ ...item })),
    };
}
