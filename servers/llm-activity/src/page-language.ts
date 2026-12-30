import { storedJson, storedObject, storedObjectAt } from "./stored-file.ts";
import { isPort } from "./service-settings.ts";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * v0.8.19.153 (LLM Activity's HTML language was English; it is the UI language, "Auto" included): LLM Activity's screen
 * stays in English (its words are English only, v0.8.15.17: that is the specification), but its page is served with
 * <html lang> in the UI language, as Heaven's Door and D4C serve theirs (v0.8.19.44): Akane Chat is asked for the language in use
 * (GET /api/ui/locale with the browser's Accept-Language, so "Auto" is the language the browser asks for; its `resolved`). Akane
 * Chat not answering: the first language of the Accept-Language, else "en". The file itself keeps lang="en".
 * Akane Chat's port is read from its config/settings.json beside this server (servers/akane-chat, install-layout).
 */
const AKANE_CHAT_SETTINGS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "akane-chat", "config", "settings.json");
const LANGUAGE_TAG = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/u;

/** The language tag when it is one (not "auto", not "*"), else "". */
function tagOf(value: unknown): string {
    return typeof value === "string" && value !== "auto" && LANGUAGE_TAG.test(value) ? value : "";
}

/** The first language of an Accept-Language header ("" when there is none). */
export function firstAcceptedLanguage(acceptLanguage: string): string {
    return tagOf(String(acceptLanguage ?? "").split(",")[0]?.split(";")[0]?.trim());
}

/** Akane Chat's port from its settings ("" when this installation has no Akane Chat settings). v0.8.20.17 (R10): settings that cannot be read are an error (they were ""). */
function akaneChatPort(settingsFile: string): string {
    return storedJson(settingsFile, storedPort) ?? "";
}
/** For the entry: ports.akaneChat of Akane Chat's settings, as text (the reason is thrown: settings without the port are not "no Akane Chat"). */
function storedPort(value: unknown): string {
    const port = storedObjectAt(storedObject(value), "ports")?.akaneChat;
    if (!isPort(port)) throw new Error('"ports.akaneChat" is not a port (an integer from 1 to 65535)');
    return String(port);
}

/** v0.8.19.160: Akane Chat's address on this computer, from its settings ("" when there are none), for the POWER icon. */
let knownAkaneChatUrl = "";
export function akaneChatUrl(settingsFile = AKANE_CHAT_SETTINGS): string {
    if (knownAkaneChatUrl) return knownAkaneChatUrl;
    const port = akaneChatPort(settingsFile);
    knownAkaneChatUrl = port ? `http://127.0.0.1:${port}` : "";
    return knownAkaneChatUrl;
}

/**
 * T330: the time zone the chat window's globe sets for all chats, as Akane Chat answers it (GET /api/ui/time-zone, its `resolved`,
 * an IANA name); "" when Akane Chat does not answer or this installation has none. Kept and used by chat-clock.ts only.
 */
export async function chatTimeZoneAnswer(settingsFile = AKANE_CHAT_SETTINGS, timeoutMs = 1500): Promise<string> {
    const port = akaneChatPort(settingsFile);
    if (!port) return "";
    try {
        const response = await fetch(`http://127.0.0.1:${port}/api/ui/time-zone`, { signal: AbortSignal.timeout(timeoutMs) });
        const body = (await response.json()) as { resolved?: unknown };
        if (response.ok && typeof body.resolved === "string") return body.resolved;
    } catch { /* Akane Chat does not run */ }
    return "";
}

/** The UI language in use for a request with this Accept-Language (see above). */
export async function pageLanguage(acceptLanguage: string, settingsFile = AKANE_CHAT_SETTINGS, timeoutMs = 1500): Promise<string> {
    const port = akaneChatPort(settingsFile);
    try {
        const response = await fetch(`http://127.0.0.1:${port}/api/ui/locale`, { headers: { "accept-language": acceptLanguage || "*" }, signal: AbortSignal.timeout(timeoutMs) });
        const body = (await response.json()) as { locale?: unknown; resolved?: unknown };
        const shown = tagOf(body.resolved) || tagOf(body.locale);
        if (response.ok && shown) return shown;
    } catch { /* Akane Chat does not run (or has no port): the browser's language */ }
    return firstAcceptedLanguage(acceptLanguage) || "en";
}

/** The page with its <html lang> set to `lang`. */
export function withPageLanguage(body: Buffer, lang: string): Buffer {
    return Buffer.from(body.toString("utf8").replace(/<html lang="[^"]*"/u, `<html lang="${tagOf(lang) || "en"}"`), "utf8");
}

/**
 * T135 (AI Model Activity no longer follows the light or dark mode of the other screens): its look is the era taste Akane Chat keeps
 * (config/settings.json ui.llmActivityTaste, chosen in Settings; Akane Chat checks it is one of its tastes). Asked of Akane Chat
 * (GET /api/ui/llm-activity-taste) for the page (data-taste on its <html>) and for the page's own question (GET /api/taste, when it
 * comes back to the front, and in Akane Chat's pane when its Settings was closed). Akane Chat not answering, or answering no taste: "" (the page keeps the taste it shows; the file's is
 * the 70s, Akane Chat's default). T319: Akane Chat also answers the tastes to choose from (its one list), which the page's pull-down
 * offers (served in the page with its taste, from the same answer: opening the page asks Akane Chat once), and keeps the one chosen there (PUT /api/taste, passed on): this server holds no list and no check of its own.
 */
const TASTE_WORD = /^[a-z0-9]{1,20}$/u;
const isTasteWord = (value: unknown): value is string => typeof value === "string" && TASTE_WORD.test(value);
const tasteAddress = (settingsFile: string) => `http://127.0.0.1:${akaneChatPort(settingsFile)}/api/ui/llm-activity-taste`;
/** T319: the taste and the tastes to choose from, as Akane Chat answers them; { taste: "", tastes: [] } when it does not answer, or answers no taste. */
export async function pageTaste(settingsFile = AKANE_CHAT_SETTINGS, timeoutMs = 1500): Promise<{ taste: string; tastes: string[] }> {
    const address = tasteAddress(settingsFile);
    try {
        const response = await fetch(address, { signal: AbortSignal.timeout(timeoutMs) });
        const body = (await response.json()) as { taste?: unknown; tastes?: unknown };
        if (response.ok && isTasteWord(body.taste)) return { taste: body.taste, tastes: Array.isArray(body.tastes) ? body.tastes.filter(isTasteWord) : [] };
    } catch { /* Akane Chat does not run (or has no port) */ }
    return { taste: "", tastes: [] };
}
/**
 * The page with data-taste on its <html> set to the taste ("": as the file has it) and, T319 (R16: the page opened asks nothing
 * more), data-tastes set to the tastes to choose from, separated by spaces (the pull-down's; none answered: the file's "", and the
 * page asks when it comes back to the front). Only taste words ([a-z0-9]) are written: nothing to escape.
 */
export function withPageTaste(body: Buffer, { taste, tastes }: { taste: string; tastes: string[] }): Buffer {
    if (!TASTE_WORD.test(taste)) return body;
    const offered = tastes.filter(isTasteWord).join(" ");
    return Buffer.from(body.toString("utf8").replace(/(<html [^>]*)data-taste="[^"]*"/u, `$1data-taste="${taste}"`)
        .replace(/(<html [^>]*)data-tastes="[^"]*"/u, `$1data-tastes="${offered}"`), "utf8");
}
/** The page as it is served (by this server and by its standby): in the UI language and the taste (with the tastes), both asked of Akane Chat at once. */
export async function servedPage(body: Buffer, acceptLanguage: string): Promise<Buffer> {
    const [lang, taste] = await Promise.all([pageLanguage(acceptLanguage), pageTaste()]);
    return withPageTaste(withPageLanguage(body, lang), taste);
}
/** T135: the answer of GET /api/taste: [status, body]; T319: with the tastes to choose from. */
export async function tasteAnswer(settingsFile = AKANE_CHAT_SETTINGS): Promise<[number, Record<string, unknown>]> {
    const asked = await pageTaste(settingsFile, 1500);
    return asked.taste ? [200, asked] : [503, { error: "Akane Chat did not answer the taste of AI Model Activity." }];
}
/** T319: the answer of PUT /api/taste: the taste chosen on the page, kept by Akane Chat (which checks it), its answer passed on; 503 when it does not answer. */
export async function keptTasteAnswer(body: unknown, settingsFile = AKANE_CHAT_SETTINGS, timeoutMs = 5000): Promise<[number, Record<string, unknown>]> {
    const address = tasteAddress(settingsFile);
    const taste = typeof body === "object" && body !== null ? (body as { taste?: unknown }).taste : undefined;
    try {
        const response = await fetch(address, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ taste }), signal: AbortSignal.timeout(timeoutMs) });
        return [response.status, (await response.json()) as Record<string, unknown>];
    } catch { return [503, { error: "Akane Chat did not answer; the taste was not kept." }]; }
}
