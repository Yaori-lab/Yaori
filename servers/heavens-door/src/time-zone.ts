/**
 * T330: the one place of Heaven's Door's time zone. Heaven's Door has no time zone of its own: its times (the screens, the day a
 * Character comes of age, the first day of a cycle, the log) are in the zone of all chats, which the globe of the chat window sets
 * and Akane Chat keeps (GET /api/ui/time-zone, `resolved`: the device's zone while the setting is "local"). While Akane Chat
 * does not answer, the zone is the one it answered last; before its first answer, the one of the device Heaven's Door runs on,
 * which is shown and logged but never counted into a date that is saved (assertZoneToldForSavedDate).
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

/** The zone Akane Chat answered last (chatTimeZone); null: it has not answered in this run. */
let lastZone: string | null = null;

/**
 * The zone of all chats, asked from Akane Chat now; when it does not answer, the zone it answered last (an answer is not dropped
 * for a late or missing one), and the device's before its first answer. The server asks once for a request that shows the zone,
 * saves a Character's settings or creates a Character (server.ts, creation-routes.ts), and what runs within that request reads
 * the answer (heavensDoorTimeZone).
 */
export async function chatTimeZone(chatUrl: string, timeoutMs = 1500): Promise<string> {
    lastZone = await toldTimeZone(chatUrl, timeoutMs) ?? lastZone;
    return heavensDoorTimeZone();
}

/** The zone Akane Chat answered last, for what cannot wait for it (a save's dates, the log's times); the device's before its first answer. */
export function heavensDoorTimeZone(): string { return lastZone ?? deviceTimeZone(); }

/**
 * For a save that writes a date counted in the zone of all chats (the first day of a cycle): refused while Akane Chat has never
 * answered in this run, since the device's zone is not the user's setting and the date written would stay.
 */
export function assertZoneToldForSavedDate(): void {
    if (lastZone === null) throw new Error("Akane Chat has not answered the time zone of all chats yet, so the date this save writes cannot be counted. Save again when Akane Chat answers.");
}
