/**
 * T330: the one place of Heaven's Door's time zone. Heaven's Door has no time zone of its own: its times (the screens, the day a
 * Character comes of age, the first day of a cycle, the log) are in the zone of all chats, which the globe of the chat window sets
 * and Akane Chat keeps (GET /api/ui/time-zone, `resolved`: the device's zone while the setting is "local"). While Akane Chat
 * does not answer, the zone is the one of the device Heaven's Door runs on.
 * A date is taken from an instant in a zone by localDateIn (puberty-rules.ts).
 */
import { deviceTimeZone } from "./console-log-format.ts";

/** Whether a name is a time zone this device knows. */
function knownZone(value: unknown): value is string {
    if (typeof value !== "string" || !value) return false;
    try { new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0); return true; }
    catch { return false; /* Intl refuses a name that is no zone */ }
}

/** The zone of all chats as Akane Chat tells it, or null when it does not answer (or answers without a zone). */
async function toldTimeZone(chatUrl: string, timeoutMs: number): Promise<string | null> {
    try {
        const response = await fetch(`${chatUrl}/api/ui/time-zone`, { signal: AbortSignal.timeout(timeoutMs) });
        if (!response.ok) return null;
        const resolved = ((await response.json()) as { resolved?: unknown }).resolved;
        return knownZone(resolved) ? resolved : null;
    } catch { return null; /* Akane Chat does not run */ }
}

/** The zone of the last answer (chatTimeZone); null: not asked yet. */
let lastZone: string | null = null;

/**
 * The zone of all chats, asked from Akane Chat now; the device's when it does not answer. The server asks once for a request that
 * shows the zone, saves a Character's settings or creates a Character (server.ts, creation-routes.ts), and what runs within that
 * request reads the answer (heavensDoorTimeZone).
 */
export async function chatTimeZone(chatUrl: string, timeoutMs = 1500): Promise<string> {
    lastZone = await toldTimeZone(chatUrl, timeoutMs) ?? deviceTimeZone();
    return lastZone;
}

/** The zone of the last answer, for what cannot wait for Akane Chat (a save's dates, the log's times); the device's before the first. */
export function heavensDoorTimeZone(): string { return lastZone ?? deviceTimeZone(); }
