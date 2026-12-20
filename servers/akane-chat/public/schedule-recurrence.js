/**
 * v0.8.15.54: a repeating entry of the shared schedule ("every second week on Mon, Wed, Fri").
 *
 * This file is calendar arithmetic on dates (YYYY-MM-DD) only; it knows nothing of time zones or instants. The same file
 * is used by Akane Chat's server (chat-schedule.ts), the schedule screen (chat-schedule.js) and the Character
 * (independent-character-source/src/schedule-recurrence.js), so the three agree on which days an entry falls on.
 *
 * A rule is a small subset of iCalendar RRULE:
 *   { freq: "daily" | "weekly" | "monthly", interval: 1..99,
 *     byDay?: ["MO", ...]            weekly: the weekdays; monthly: ordinal weekdays such as "2TU" (second Tuesday)
 *                                    or "-1FR" (last Friday),
 *     byMonthDay?: [1..31]           monthly only: the days of the month (a day a month does not have is skipped),
 *     until?: "YYYY-MM-DD" }         the last day an occurrence may fall on (inclusive)
 * The entry's `date` is the start: the first day an occurrence may fall on, and (for weekly rules with an interval) the
 * week that counts as the first. Weeks start on Monday, whatever the screen language.
 */
export const RECURRENCE_FREQUENCIES = ["daily", "weekly", "monthly"];
export const RECURRENCE_WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
export const MAX_RECURRENCE_INTERVAL = 99;
/** How far ahead the next occurrence is looked for (days). A rule with nothing in this span has ended. */
export const RECURRENCE_LOOKAHEAD_DAYS = 366 * 10;

const DATE = /^\d{4}-\d{2}-\d{2}$/u;
const ORDINAL_WEEKDAY = /^(-?[1-5])(SU|MO|TU|WE|TH|FR|SA)$/u;

function fail(message) { throw new Error(message); }
/** Days since 1970-01-01 of a YYYY-MM-DD date (UTC arithmetic; no time zone is involved). */
function dayNumber(date) {
    if (typeof date !== "string" || !DATE.test(date)) fail("Invalid date.");
    const [year, month, day] = date.split("-").map(Number);
    const at = Date.UTC(year, month - 1, day);
    if (!Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== date) fail("Invalid date.");
    return Math.round(at / 86_400_000);
}
function dateOf(dayNumberValue) { return new Date(dayNumberValue * 86_400_000).toISOString().slice(0, 10); }
export function isCalendarDate(value) { try { dayNumber(value); return true; } catch { return false; } }
export function addDays(date, days) { return dateOf(dayNumber(date) + days); }
function weekday(date) { return new Date(dayNumber(date) * 86_400_000).getUTCDay(); }
function yearMonth(date) { const [year, month] = date.split("-").map(Number); return { year, month }; }
function daysInMonth(year, month) { return new Date(Date.UTC(year, month, 0)).getUTCDate(); }
/** Monday of the week that holds the date. */
function mondayOf(date) { const number = dayNumber(date); return number - ((weekday(date) + 6) % 7); }

/** Rejects a rule that is not a plain object or carries a field the subset does not have. */
function checkRecurrenceShape(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) fail("recurrence must be an object.");
    const allowed = ["freq", "interval", "byDay", "byMonthDay", "until"];
    for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`Unknown recurrence field '${key}'.`);
}
/** The interval (1 when not given), checked against its range. */
function parseInterval(value) {
    const interval = value === undefined ? 1 : value;
    if (!Number.isInteger(interval) || interval < 1 || interval > MAX_RECURRENCE_INTERVAL) fail(`recurrence.interval must be an integer from 1 to ${MAX_RECURRENCE_INTERVAL}.`);
    return interval;
}
/** One byDay entry: a weekday for a weekly rule, an ordinal weekday for a monthly one. */
function checkByDayEntry(freq, item) {
    if (typeof item !== "string") fail("recurrence.byDay entries must be strings.");
    if (freq === "weekly" && !RECURRENCE_WEEKDAYS.includes(item)) fail("recurrence.byDay of a weekly rule must be weekdays such as MO or FR.");
    if (freq === "monthly" && !ORDINAL_WEEKDAY.test(item)) fail("recurrence.byDay of a monthly rule must be ordinal weekdays such as 2TU or -1FR.");
}
/** byDay without repeats, in order: weekly by weekday (Sunday first), monthly as text. */
function parseByDay(freq, items) {
    if (freq === "daily") fail("recurrence.byDay is not used with a daily rule.");
    if (!Array.isArray(items) || !items.length || items.length > 7) fail("recurrence.byDay must list one to seven weekdays.");
    const seen = new Set();
    for (const item of items) {
        checkByDayEntry(freq, item);
        if (seen.has(item)) fail("recurrence.byDay repeats a weekday.");
        seen.add(item);
    }
    return freq === "weekly" ? [...seen].sort((a, b) => RECURRENCE_WEEKDAYS.indexOf(a) - RECURRENCE_WEEKDAYS.indexOf(b)) : [...seen].sort();
}
/** byMonthDay (monthly rules without byDay only) without repeats, in ascending order. */
function parseByMonthDay(freq, hasByDay, items) {
    if (freq !== "monthly") fail("recurrence.byMonthDay is only used with a monthly rule.");
    if (hasByDay) fail("recurrence.byMonthDay and recurrence.byDay cannot both be given.");
    if (!Array.isArray(items) || !items.length || items.length > 31) fail("recurrence.byMonthDay must list one to 31 days.");
    const days = new Set();
    for (const item of items) {
        if (!Number.isInteger(item) || item < 1 || item > 31) fail("recurrence.byMonthDay entries must be integers from 1 to 31.");
        if (days.has(item)) fail("recurrence.byMonthDay repeats a day.");
        days.add(item);
    }
    return [...days].sort((a, b) => a - b);
}
/** Checks and normalizes a rule (its own copy, keys in a fixed order). Throws with the reason. */
export function parseRecurrence(value) {
    checkRecurrenceShape(value);
    const { freq } = value;
    if (!RECURRENCE_FREQUENCIES.includes(freq)) fail("recurrence.freq must be daily, weekly or monthly.");
    const rule = { freq, interval: parseInterval(value.interval) };
    if (value.byDay !== undefined) rule.byDay = parseByDay(freq, value.byDay);
    if (value.byMonthDay !== undefined) rule.byMonthDay = parseByMonthDay(freq, Boolean(rule.byDay), value.byMonthDay);
    if (value.until !== undefined) {
        if (!isCalendarDate(value.until)) fail("recurrence.until must be a date YYYY-MM-DD.");
        rule.until = value.until;
    }
    return rule;
}

/** The weekdays of a weekly rule; without byDay, the start's weekday. */
function weeklyDays(rule, start) { return rule.byDay ?? [RECURRENCE_WEEKDAYS[weekday(start)]]; }
/** Whether the date (not before the start) is the nth weekday of its month as an ordinal such as "2TU" or "-1FR" says. */
function matchesOrdinalWeekday(date, ordinal) {
    const [, ordinalText, code] = ORDINAL_WEEKDAY.exec(ordinal);
    if (RECURRENCE_WEEKDAYS[weekday(date)] !== code) return false;
    const n = Number(ordinalText), { year, month } = yearMonth(date), day = Number(date.slice(8, 10));
    if (n > 0) return Math.ceil(day / 7) === n;
    return Math.ceil((daysInMonth(year, month) - day + 1) / 7) === -n;
}
/** Whether the rule (with its start) falls on the date. */
export function isOccurrence(rule, start, date) {
    const startNumber = dayNumber(start), number = dayNumber(date);
    if (number < startNumber) return false;
    if (rule.until !== undefined && number > dayNumber(rule.until)) return false;
    if (rule.freq === "daily") return (number - startNumber) % rule.interval === 0;
    if (rule.freq === "weekly") {
        if (!weeklyDays(rule, start).includes(RECURRENCE_WEEKDAYS[weekday(date)])) return false;
        return ((number - mondayOf(start)) / 7 | 0) % rule.interval === 0;
    }
    const from = yearMonth(start), to = yearMonth(date);
    if (((to.year - from.year) * 12 + (to.month - from.month)) % rule.interval !== 0) return false;
    if (rule.byDay) return rule.byDay.some((ordinal) => matchesOrdinalWeekday(date, ordinal));
    return (rule.byMonthDay ?? [Number(start.slice(8, 10))]).includes(Number(date.slice(8, 10)));
}
/** The first occurrence on or after the date (null when the rule has none within RECURRENCE_LOOKAHEAD_DAYS). */
export function firstOccurrenceDate(rule, start, notBefore) {
    let number = Math.max(dayNumber(start), dayNumber(notBefore));
    const last = rule.until !== undefined ? Math.min(dayNumber(rule.until), number + RECURRENCE_LOOKAHEAD_DAYS) : number + RECURRENCE_LOOKAHEAD_DAYS;
    for (; number <= last; number++) { const date = dateOf(number); if (isOccurrence(rule, start, date)) return date; }
    return null;
}
/** The first occurrence strictly after the date (null when the rule has none within RECURRENCE_LOOKAHEAD_DAYS). */
export function nextOccurrenceDate(rule, start, after) { return firstOccurrenceDate(rule, start, addDays(after, 1)); }
/** Every occurrence from one date to another (both inclusive), in order. */
export function occurrenceDates(rule, start, from, to) {
    const dates = [];
    for (let number = Math.max(dayNumber(from), dayNumber(start)), last = dayNumber(to); number <= last; number++) {
        const date = dateOf(number);
        if (isOccurrence(rule, start, date)) dates.push(date);
    }
    return dates;
}
/** One English line saying how an entry repeats (for logs and the Character's prompt). */
export function describeRecurrence(rule) {
    const every = rule.interval === 1 ? "every" : `every ${rule.interval}`;
    const unit = (one, many) => (rule.interval === 1 ? one : many);
    let text;
    if (rule.freq === "daily") text = `${every} ${unit("day", "days")}`;
    else if (rule.freq === "weekly") text = `${every} ${unit("week", "weeks")} on ${rule.byDay ? rule.byDay.join(", ") : "the start's weekday"} (weeks start on Monday)`;
    else if (rule.byDay) text = `${every} ${unit("month", "months")} on the ${rule.byDay.join(", ")} (ordinal weekday: 2TU = second Tuesday, -1FR = last Friday)`;
    else text = `${every} ${unit("month", "months")} on day ${rule.byMonthDay ? rule.byMonthDay.join(", ") : "of the start"}`;
    return rule.until !== undefined ? `${text}, until ${rule.until}` : text;
}
