import { createHash } from "node:crypto";
import {
    addCalendarDays,
    formatZonedTimestamp,
    localDateTimeToUtc,
    zonedDateString,
    zonedParts,
} from "./time-zone.ts";

export const LONG_MEMORY_START_HOUR_LOCAL = 3;
export const LONG_MEMORY_IDLE_MINUTES = 60;
export const LONG_MEMORY_POLL_MS = 60_000;
/**
 * v0.8.13.8.5: each Character starts a little after 03:00 (and after its 60 idle minutes), 0 to 29 minutes, fixed by its
 * ID, so the Characters on one PC (and everyone in one time zone) do not all call the AI services at the same moment.
 */
export const LONG_MEMORY_START_SPREAD_MINUTES = 30;

export function longMemoryStartOffsetMs(characterId: string): number {
    if (!characterId) return 0;
    const digest = createHash("sha256").update(characterId, "utf8").digest();
    return (digest.readUInt32BE(0) % LONG_MEMORY_START_SPREAD_MINUTES) * 60_000;
}

const IDLE_MS = LONG_MEMORY_IDLE_MINUTES * 60 * 1000;

export function dueScheduleDate(now: Date, timeZone: string): string {
    const parts = zonedParts(now, timeZone);
    const today = zonedDateString(parts);
    return parts.hour >= LONG_MEMORY_START_HOUR_LOCAL ? today : addCalendarDays(today, -1);
}

export function scheduleStartAt(scheduleDate: string, timeZone: string): Date {
    const [year, month, day] = scheduleDate.split("-").map(Number);
    return localDateTimeToUtc({ year: year!, month: month!, day: day!, hour: LONG_MEMORY_START_HOUR_LOCAL }, timeZone);
}

export function idleReadyAt(lastActivityAt: string | null): Date | null {
    if (!lastActivityAt) return null;
    const millis = new Date(lastActivityAt).getTime();
    if (!Number.isFinite(millis)) return null;
    return new Date(millis + IDLE_MS);
}

export function formatLocalTime(date: Date, timeZone: string): string {
    return formatZonedTimestamp(date, timeZone);
}
