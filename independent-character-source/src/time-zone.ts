import { AsyncLocalStorage } from "node:async_hooks";
import { deviceTimeZone } from "./console-log-format.ts";

/**
 * T330: the Character's clock, the one place where an instant becomes a date and a time (and where another calendar or another
 * place's time would be read). The Character keeps no time zone of its own: the zone is the one set with the 🌐 of Akane Chat's
 * chat window, as Akane Chat tells it — the one for all chats (setConfiguredTimeZone), and a chat's own (setChatTimeZone).
 * Whatever is done for a chat (inChatClock: a wake of the Character's speech in that chat, a remark it makes in a chat, a reply
 * compared there, what it remembers for that chat, and what these read, write and search) reads the chat's zone; what it has in
 * mind (its Active Context, one for all its chats: onCharacterClock) and everything else (sleep, own research, memory work) the one for all chats. Until Akane Chat
 * told one, the device's.
 */
let allChatsTimeZone: string | null = null;
const chatTimeZones = new Map<string, string>();
const clockChat = new AsyncLocalStorage<string>();
let lastValidTimeZone = "UTC";
let partsFormatter: Intl.DateTimeFormat | undefined;
let partsFormatterTimeZone = "";

/** The zone the Character's own day follows (its sleep, its own research, its body, its log), whatever chat it is working for: the one for all chats (the device's until it is told). */
export function characterTimeZone(): string { return allChatsTimeZone ?? deviceTimeZone(); }

/** The zone in use here: inside inChatClock the chat's, else the Character's. */
export function getConfiguredTimeZone(): string {
    const chatId = clockChat.getStore();
    return chatId !== undefined ? chatTimeZoneOf(chatId) : characterTimeZone();
}

/** The zone for all chats, as Akane Chat told it. One that is no zone is not taken (the one in use stays). */
export function setConfiguredTimeZone(value: unknown): void {
    if (typeof value === "string" && isValidTimeZone(value)) allChatsTimeZone = value.trim();
}

/** A chat's zone, as Akane Chat told it (its own, or the one for all chats when it has none). One that is no zone is not taken. */
export function setChatTimeZone(chatId: string, value: unknown): void {
    if (typeof value === "string" && isValidTimeZone(value)) chatTimeZones.set(chatId, value.trim());
}
export function forgetChatTimeZone(chatId: string): void { chatTimeZones.delete(chatId); }
/** Whether Akane Chat told the chat's zone in this run. */
export function chatTimeZoneTold(chatId: string): boolean { return chatTimeZones.has(chatId); }
/** The zone of a chat: what Akane Chat told for it, else the one for all chats (wherever it is asked: never another chat's). */
export function chatTimeZoneOf(chatId: string): string { return chatTimeZones.get(chatId) ?? characterTimeZone(); }
/** Runs what is done for a chat on that chat's clock. */
export function inChatClock<T>(chatId: string, run: () => T): T { return clockChat.run(chatId, run); }

/** Runs what is the Character's own, one for all its chats (what it has in mind), on the zone for all chats, wherever it was started from. */
export function onCharacterClock<T>(run: () => T): T { return clockChat.exit(run); }

type ZonedParts = {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
};

export function isValidTimeZone(value: string): boolean {
    const normalized = String(value ?? "").trim();
    if (!normalized) return false;
    if (normalized === lastValidTimeZone) return true;
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: normalized }).format(new Date(0));
        lastValidTimeZone = normalized;
        return true;
    } catch {
        return false;
    }
}

export function normalizeTimeZone(value: unknown, fallback = getConfiguredTimeZone()): string {
    const normalized = typeof value === "string" ? value.trim() : "";
    return isValidTimeZone(normalized) ? normalized : fallback;
}

export function supportedTimeZones(): string[] {
    const values = typeof Intl.supportedValuesOf === "function"
        ? Intl.supportedValuesOf("timeZone")
        : [];
    return Array.from(new Set(["UTC", ...values])).sort((a, b) => a.localeCompare(b, "en"));
}

export function zonedParts(date: Date, timeZone: string): ZonedParts {
    const zone = normalizeTimeZone(timeZone);
    if (!partsFormatter || partsFormatterTimeZone !== zone) {
        partsFormatter = new Intl.DateTimeFormat("en-CA", {
            timeZone: zone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hourCycle: "h23",
        });
        partsFormatterTimeZone = zone;
    }
    const parts = Object.fromEntries(
        partsFormatter.formatToParts(date)
            .filter((part) => part.type !== "literal")
            .map((part) => [part.type, Number(part.value)]),
    );
    return {
        year: parts.year,
        month: parts.month,
        day: parts.day,
        hour: parts.hour,
        minute: parts.minute,
        second: parts.second,
    };
}

export function zonedDateString(parts: Pick<ZonedParts, "year" | "month" | "day">): string {
    return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function addCalendarDays(dateText: string, days: number): string {
    const [year, month, day] = dateText.split("-").map(Number);
    const shifted = new Date(Date.UTC(year!, month! - 1, day! + days, 0, 0, 0));
    return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

export function localDateTimeToUtc(
    local: { year: number; month: number; day: number; hour?: number; minute?: number; second?: number },
    timeZone: string,
): Date {
    const zone = normalizeTimeZone(timeZone);
    const targetMs = Date.UTC(local.year, local.month - 1, local.day, local.hour ?? 0, local.minute ?? 0, local.second ?? 0);
    let guessMs = targetMs;
    for (let index = 0; index < 4; index += 1) {
        const observed = zonedParts(new Date(guessMs), zone);
        const observedMs = Date.UTC(observed.year, observed.month - 1, observed.day, observed.hour, observed.minute, observed.second);
        const delta = targetMs - observedMs;
        if (delta === 0) break;
        guessMs += delta;
    }
    return new Date(guessMs);
}

export function formatZonedTimestamp(date: Date, timeZone: string): string {
    const zone = normalizeTimeZone(timeZone);
    const p = zonedParts(date, zone);
    return `${zonedDateString(p)} ${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}:${String(p.second).padStart(2, "0")} ${zone}`;
}

export function formatZonedTimestampFromIso(isoTimestamp: string, timeZone: string): string {
    const date = new Date(isoTimestamp);
    if (!Number.isFinite(date.getTime())) return isoTimestamp;
    return formatZonedTimestamp(date, timeZone).replace(/^(\d{4})-(\d{2})-(\d{2})/u, "$1/$2/$3");
}

/**
 * v0.8.15.36: the time of a record in a speaking prompt, "YYYY/MM/DD HH:mm". No seconds and no
 * zone name on each record: the prompt says the application time zone once. A time that is not a date is an error.
 */
export function formatPromptTimestamp(isoTimestamp: string, timeZone: string): string {
    const date = new Date(isoTimestamp);
    if (!Number.isFinite(date.getTime())) throw new Error(`Not a valid record time for a prompt: ${JSON.stringify(isoTimestamp)}`);
    // v0.8.15.38: an unknown zone is an error, not silently the default zone.
    if (!isValidTimeZone(timeZone)) throw new Error(`Not a valid time zone for a prompt: ${JSON.stringify(timeZone)}`);
    const p = zonedParts(date, timeZone);
    return `${zonedDateString(p).replaceAll("-", "/")} ${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

const WALL_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const WALL_DATE = /^\d{4}-\d{2}-\d{2}$/;
function validWallDate(value: unknown): value is string {
    if (typeof value !== "string" || !WALL_DATE.test(value) || value < "1000-01-01") return false;
    const parsed = new Date(value + "T00:00:00.000Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Resolve a local wall time (YYYY-MM-DD, HH:mm) in an IANA zone without the host timezone.
 * Nonexistent DST times return null; repeated wall times choose the FIRST occurrence. */
export function wallTimeInstant(date: string, time: string, timeZone: string): number | null {
    if (!validWallDate(date) || typeof time !== "string" || !WALL_TIME.test(time) || !isValidTimeZone(timeZone)) return null;
    const wall = Date.parse(date + "T" + time + ":00.000Z");
    const offsets = new Set<number>();
    for (let hours = -36; hours <= 36; hours += 6) {
        const sample = wall + hours * 3_600_000;
        const p = zonedParts(new Date(sample), timeZone);
        offsets.add(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - sample);
    }
    const matches: number[] = [];
    for (const offset of offsets) {
        const candidate = wall - offset;
        const p = zonedParts(new Date(candidate), timeZone);
        if (zonedDateString(p) === date && `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}` === time && p.second === 0) matches.push(candidate);
    }
    return matches.length ? Math.min(...matches) : null;
}
