/**
 * T330: this program's clock: the one place of its time zone and of everything it reads by a calendar (the day of "Tokens today",
 * a call's date and time as a person reads them, the date of the debug log, the instant a row of the call log keeps).
 *
 * The time zone is the one the chat window's globe sets for all chats, which Akane Chat keeps: GET /api/ui/time-zone, its `resolved`
 * (an IANA name; the setting "local" is already Akane Chat's device there). Until Akane Chat has answered in this run it is this
 * device's time zone ("UTC" when the device names none). An answer stays in use while Akane Chat does not answer later: stopping
 * Akane Chat does not move the day. Akane Chat is asked at start and, while a page asks for the state, at most once every
 * CHAT_TIME_ZONE_ASK_MS (llm-monitor-server.ts followChatTimeZone) — never for a call.
 *
 * A day of "Tokens today" begins at DAY_BOUNDARY_HOUR o'clock of that time zone's own wall clock, so a day with a change of
 * summer time is 23 or 25 hours long.
 */
import { chatTimeZoneAnswer } from "./page-language.ts";
import { deviceTimeZone } from "./console-log-format.ts"; // this device's time zone, read in one place (R13)

/** The hour of the wall clock at which a day of "Tokens today" begins. */
export const DAY_BOUNDARY_HOUR = 4;
/** While a page is shown, Akane Chat is asked for the time zone at most this often. */
export const CHAT_TIME_ZONE_ASK_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;


function isTimeZone(value: string): boolean {
    if (!value) return false;
    try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; } catch { return false; }
}

let answeredTimeZone = "";
let askedAt = Number.NEGATIVE_INFINITY;
/** The time zone this program reads its times in (see above). */
export function chatTimeZone(): string { return answeredTimeZone || deviceTimeZone(); }

/**
 * Asks Akane Chat for the time zone, unless it was asked less than `everyMs` ago. True when the time zone in use changed
 * (what was counted by the day is then counted again: llm-call-telemetry.ts recountLlmCallDailyTokens).
 */
export async function askChatTimeZone(everyMs = 0, settingsFile?: string): Promise<boolean> {
    const now = Date.now();
    if (now - askedAt < everyMs) return false;
    askedAt = now;
    const before = chatTimeZone();
    const answer = await chatTimeZoneAnswer(settingsFile);
    if (isTimeZone(answer)) answeredTimeZone = answer;
    return chatTimeZone() !== before;
}

type WallTime = { year: number; month: number; day: number; hour: number; minute: number; second: number };
let wallFormat: Intl.DateTimeFormat | null = null;
let wallFormatZone = "";
/** The wall clock of `timeZone` at an instant. */
function wallTime(ms: number, timeZone: string): WallTime {
    if (!wallFormat || wallFormatZone !== timeZone) {
        wallFormat = new Intl.DateTimeFormat("en-CA", { timeZone, calendar: "iso8601", numberingSystem: "latn", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
        wallFormatZone = timeZone;
    }
    const part = Object.fromEntries(wallFormat.formatToParts(new Date(ms)).map(({ type, value }) => [type, Number(value)])) as Record<string, number>;
    return { year: part.year!, month: part.month!, day: part.day!, hour: part.hour!, minute: part.minute!, second: part.second! };
}
/** A wall clock's reading as the milliseconds UTC would have at it (to compare and to move by days). */
const wallMs = (wall: WallTime): number => Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
/** The wall clock of `timeZone` at an instant, as wallMs. */
const wallMsAt = (ms: number, timeZone: string): number => wallMs(wallTime(ms, timeZone));

/** "YYYY-MM-DD HH:MM:SS" of an instant on the wall clock of the time zone, as a person and a spreadsheet read it. */
export function zonedDateTime(ms: number, timeZone = chatTimeZone()): string {
    return new Date(wallMsAt(ms, timeZone)).toISOString().slice(0, 19).replace("T", " "); // the wall clock's digits, written as UTC's would be
}
/** Whether a text has the shape zonedDateTime writes. */
export function isZonedDateTime(text: string): boolean { return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/u.test(text); }

/** An instant to the second as the call log keeps it, "YYYY-MM-DDTHH:MM:SSZ" (UTC): the same instant in whatever time zone it is read. */
export function instantText(ms: number): string { return `${new Date(ms).toISOString().slice(0, 19)}Z`; }
/** Back from instantText (NaN when it is not that shape). */
export function instantOf(text: string): number {
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u.test(text) ? Date.parse(text) : Number.NaN;
}

/**
 * The first instant at which the wall clock of `timeZone` reads `wall` (as wallMs) or later. A reading the clock shows twice
 * (clocks set back) is its first time; one it never shows (clocks set forward over it) is the instant the clocks were set.
 */
function instantOfWall(wall: number, timeZone: string): number {
    // the clock's lead over UTC a day before and a day after: one of the two holds at the reading (a zone does not change twice in two days)
    const candidates = [wall - DAY_MS, wall + DAY_MS].map((near) => wall - (wallMsAt(near, timeZone) - near));
    const shown = candidates.filter((ms) => wallMsAt(ms, timeZone) === wall);
    if (shown.length) return Math.min(...shown);
    let before = Math.min(...candidates), after = Math.max(...candidates);
    while (after - before > 1000) {
        const middle = before + Math.floor((after - before) / 2000) * 1000;
        if (wallMsAt(middle, timeZone) >= wall) after = middle; else before = middle;
    }
    return after;
}

export type OperationalDay = { operationalDate: string; startedAt: number; endsAt: number };
let lastDay: (OperationalDay & { timeZone: string }) | null = null;
/**
 * The day of "Tokens today" an instant falls on: from DAY_BOUNDARY_HOUR o'clock on the wall clock of the time zone to the next
 * day's, and its date (YYYY-MM-DD, of its beginning). The last answer is kept: the calls of one day ask for the same one.
 */
export function operationalDay(ms: number, timeZone = chatTimeZone()): OperationalDay {
    if (lastDay && lastDay.timeZone === timeZone && ms >= lastDay.startedAt && ms < lastDay.endsAt) return lastDay;
    const wall = wallTime(ms, timeZone);
    const boundary = (days: number): number => Date.UTC(wall.year, wall.month - 1, wall.day + days, DAY_BOUNDARY_HOUR);
    const days = instantOfWall(boundary(0), timeZone) <= ms ? 0 : -1;
    lastDay = {
        timeZone,
        operationalDate: new Date(boundary(days)).toISOString().slice(0, 10),
        startedAt: instantOfWall(boundary(days), timeZone),
        endsAt: instantOfWall(boundary(days + 1), timeZone),
    };
    return lastDay;
}
