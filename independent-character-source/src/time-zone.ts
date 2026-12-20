export const DEFAULT_TIME_ZONE = "Asia/Tokyo";
// Published by config.ts after startup load and successful UI saves.
// Console preloading must not import config.ts or read settings separately.
let configuredTimeZone = DEFAULT_TIME_ZONE;
let lastValidTimeZone = DEFAULT_TIME_ZONE;
let partsFormatter: Intl.DateTimeFormat | undefined;
let partsFormatterTimeZone = "";

export function getConfiguredTimeZone(): string {
    return configuredTimeZone;
}

export function setConfiguredTimeZone(value: unknown): void {
    configuredTimeZone = normalizeTimeZone(value);
}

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

export function normalizeTimeZone(value: unknown, fallback = DEFAULT_TIME_ZONE): string {
    const normalized = typeof value === "string" ? value.trim() : "";
    return isValidTimeZone(normalized) ? normalized : fallback;
}

export function supportedTimeZones(): string[] {
    const values = typeof Intl.supportedValuesOf === "function"
        ? Intl.supportedValuesOf("timeZone")
        : [];
    return Array.from(new Set(["UTC", DEFAULT_TIME_ZONE, ...values])).sort((a, b) => a.localeCompare(b, "en"));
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
    const label = zone === DEFAULT_TIME_ZONE ? "JST" : zone;
    return `${zonedDateString(p)} ${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}:${String(p.second).padStart(2, "0")} ${label}`;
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
