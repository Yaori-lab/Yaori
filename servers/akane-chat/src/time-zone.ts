export const DEFAULT_TIME_ZONE = "Asia/Tokyo";
/**
 * v0.8.18.0 (the default is the local time, that is, the time zone of the PC): the setting "local" is
 * the time zone of the PC Akane Chat runs on (the browser shows it on the same PC); every use takes the zone it stands for.
 */
export const LOCAL_TIME_ZONE = "local";
export function hostTimeZone(): string {
    let zone = "";
    try { zone = new Intl.DateTimeFormat().resolvedOptions().timeZone ?? ""; } catch { /* no time zone data: UTC */ }
    return zone && isValidTimeZone(zone) ? zone : "UTC";
}
/** A setting: "local" or an IANA time zone. */
export function isTimeZoneSetting(value: unknown): value is string { return value === LOCAL_TIME_ZONE || (typeof value === "string" && isValidTimeZone(value)); }
/** The IANA time zone a setting stands for ("local": the PC's). */
export function resolveTimeZone(value: unknown): string { return value === LOCAL_TIME_ZONE ? hostTimeZone() : normalizeTimeZone(value); }
let configuredTimeZone = DEFAULT_TIME_ZONE;
let lastValidTimeZone = DEFAULT_TIME_ZONE;
let partsFormatter: Intl.DateTimeFormat | undefined;
let partsFormatterTimeZone = "";

export function getConfiguredTimeZone(): string { return configuredTimeZone; }
export function setConfiguredTimeZone(value: unknown): void { configuredTimeZone = resolveTimeZone(value); }
export function isValidTimeZone(value: string): boolean {
    const normalized = String(value ?? "").trim();
    if (!normalized) return false;
    if (normalized === lastValidTimeZone) return true;
    try { new Intl.DateTimeFormat("en-US", { timeZone: normalized }).format(new Date(0)); lastValidTimeZone = normalized; return true; }
    catch { return false; }
}
export function normalizeTimeZone(value: unknown, fallback = DEFAULT_TIME_ZONE): string {
    const normalized = typeof value === "string" ? value.trim() : "";
    return isValidTimeZone(normalized) ? normalized : fallback;
}
export function supportedTimeZones(): string[] {
    const values = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
    return Array.from(new Set(["UTC", DEFAULT_TIME_ZONE, ...values])).sort((a, b) => a.localeCompare(b, "en"));
}
export type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };
export function zonedParts(date: Date, timeZone: string): ZonedParts {
    const zone = normalizeTimeZone(timeZone);
    if (!partsFormatter || partsFormatterTimeZone !== zone) {
        partsFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
        partsFormatterTimeZone = zone;
    }
    const parts = Object.fromEntries(partsFormatter.formatToParts(date).filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
    return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute, second: parts.second };
}
export function zonedDateString(parts: Pick<ZonedParts, "year" | "month" | "day">): string {
    return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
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
