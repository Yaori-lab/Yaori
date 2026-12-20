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
    return Buffer.from(body.toString("utf8").replace(/<html lang="[^"]*">/u, `<html lang="${tagOf(lang) || "en"}">`), "utf8");
}
