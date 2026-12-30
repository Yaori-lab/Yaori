// T330: the one place of the times a screen shows outside a chat (a backup's, an update's check, the local AI's runs, a card's
// dates, "today" of a form). They are in the time zone of all chats (the globe of the chat window), which the page asks its own
// server for (GET /api/ui/time-zone, `resolved`: Akane Chat keeps it, Heaven's Door asks Akane Chat), and in the UI language
// (formatLocale: Gregorian, ASCII digits). Until the server has answered, and whenever it does not, the zone is the device's.
// Asked when the page loads, when it comes back to the front, and when the globe saved a zone on this page. Akane Chat and
// Heaven's Door ship this file byte for byte.
import { formatLocale } from "./i18n-core.js";

/** The zone the server told last (null: not yet). */
let told = null;
/** The device's zone (UTC when it names none). */
function deviceTimeZone() {
    try { return new Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
}
/** The zone of the screen's times. */
export function screenTimeZone() { return told ?? deviceTimeZone(); }

/** Asks the page's server for the zone of all chats; the zone in use after it (the one before when the server does not answer). */
export async function askScreenTimeZone() {
    try {
        const response = await fetch("/api/ui/time-zone", { cache: "no-store" });
        const zone = response.ok ? (await response.json()).resolved : null;
        if (typeof zone === "string" && zone) told = zone;
    } catch { /* the server does not answer: the zone stays */ }
    return screenTimeZone();
}

/**
 * A time as the screen shows it: `at` (a Date, or what Date reads) in the zone of all chats, in the UI language (`locale`; without
 * one the page's), with the parts `options` names (Intl.DateTimeFormat's; none: the date and the time to the second). "" for no time.
 */
export function screenTime(at, options, locale) {
    const time = at instanceof Date ? at : new Date(at ?? "");
    if (Number.isNaN(time.getTime())) return "";
    const parts = options ?? { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" };
    try { return new Intl.DateTimeFormat(formatLocale(locale), { ...parts, timeZone: screenTimeZone() }).format(time); }
    catch { return new Intl.DateTimeFormat(formatLocale(locale), parts).format(time); /* a zone this browser does not know: its own */ }
}

/** The date (YYYY-MM-DD) of an instant in the zone of all chats: "today" of a form. */
export function screenDate(at = new Date()) {
    const format = (timeZone) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    let parts;
    try { parts = format(screenTimeZone()).formatToParts(at); } catch { parts = format(undefined).formatToParts(at); /* as screenTime */ }
    const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${value.year}-${value.month}-${value.day}`;
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
    void askScreenTimeZone();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void askScreenTimeZone(); });
    window.addEventListener("yaori-time-zone-changed", () => { void askScreenTimeZone(); }); // chat-time-zone.js: the globe's [Save]
}
