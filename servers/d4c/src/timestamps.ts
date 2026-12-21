/**
 * Timestamps written by SillyTavern (and other chat apps), turned into ISO 8601 instants.
 * - numbers: epoch seconds or milliseconds;
 * - ISO strings with Z / an offset: that instant;
 * - local "YYYY-MM-DD[ HH:MM[:SS[.mmm]]]" and SillyTavern's "September 21, 2024 3:45pm": local time in `timeZone`
 *   (Akane Chat's UI time zone);
 * - anything else Date can parse is used but reported as guessed.
 * v0.8.15.149 (SA148-04 of the static analysis of v0.8.15.148): a local time must exist: month 1-12, a day of that month,
 * hour 0-23 (1-12 with am / pm), minute and second 0-59; otherwise it is not a timestamp (null: the caller estimates it).
 * Until 148.1 "2026-02-30" became March 2 as a sure time. A time the zone skips (a daylight saving gap) is kept as the
 * instant found and reported as guessed.
 */
const MONTHS = new Map([
    ["january", 1], ["february", 2], ["march", 3], ["april", 4], ["may", 5], ["june", 6],
    ["july", 7], ["august", 8], ["september", 9], ["october", 10], ["november", 11], ["december", 12],
    ["jan", 1], ["feb", 2], ["mar", 3], ["apr", 4], ["jun", 6], ["jul", 7], ["aug", 8], ["sep", 9], ["sept", 9], ["oct", 10], ["nov", 11], ["dec", 12],
]);
type Parts = { year: number; month: number; day: number; hour?: number; minute?: number; second?: number; ms?: number };

function localPartsForInstant(ms: number, timeZone: string) {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(ms));
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
}

/** A wall-clock time in `timeZone` as an instant (ISO string). */
export function localDateTimeToIso(parts: Parts, timeZone: string): string {
    const target = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour ?? 0, parts.minute ?? 0, parts.second ?? 0, parts.ms ?? 0);
    let guess = target;
    for (let i = 0; i < 4; i += 1) {
        const shown = localPartsForInstant(guess, timeZone);
        const shownUtc = Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute, shown.second, parts.ms ?? 0);
        const delta = target - shownUtc;
        if (delta === 0) break;
        guess += delta;
    }
    return new Date(guess).toISOString();
}

export type ParsedTimestamp = { iso: string; guessed: boolean };

function daysIn(year: number, month: number): number { return new Date(Date.UTC(year, month, 0)).getUTCDate(); }

/** v0.8.15.149: the parts name a time that exists on a calendar (not yet: in the zone). 0.9.12 (R24, T54): by its parts. */
function validParts(parts: Parts): boolean {
    const { hour = 0, minute = 0, second = 0 } = parts;
    return validDate(parts.year, parts.month, parts.day) && validClock(hour, minute, second);
}

/** A day that exists on the calendar (years 1 to 9999). */
function validDate(year: number, month: number, day: number): boolean {
    return Number.isInteger(year) && year >= 1 && year <= 9999 && Number.isInteger(month) && month >= 1 && month <= 12
        && Number.isInteger(day) && day >= 1 && day <= daysIn(year, month);
}

/** A time that a clock shows (00:00:00 to 23:59:59). */
function validClock(hour: number, minute: number, second: number): boolean {
    return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59 && second >= 0 && second <= 59;
}

/** v0.8.15.149: the instant of a local time, reported as guessed when the zone does not show that time (a gap). */
function localTimestamp(parts: Parts, timeZone: string): ParsedTimestamp | null {
    if (!validParts(parts)) return null;
    const iso = localDateTimeToIso(parts, timeZone);
    const shown = localPartsForInstant(Date.parse(iso), timeZone);
    const exact = shown.year === parts.year && shown.month === parts.month && shown.day === parts.day
        && shown.hour === (parts.hour ?? 0) && shown.minute === (parts.minute ?? 0) && shown.second === (parts.second ?? 0);
    return { iso, guessed: !exact };
}

/** A number: epoch seconds (below 10^10) or milliseconds. */
function numberTimestamp(value: number): ParsedTimestamp | null {
    const ms = Math.abs(value) < 10_000_000_000 ? value * 1000 : value;
    const date = new Date(ms);
    return Number.isFinite(date.getTime()) ? { iso: date.toISOString(), guessed: false } : null;
}

const hasZone = (text: string) => /[zZ]$/u.test(text) || /[+-]\d{2}:?\d{2}$/u.test(text);
const ZONED_ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?(?:[zZ]|([+-])(\d{2}):?(\d{2}))$/u;
const LOCAL_DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/u;
// SillyTavern: "September 21, 2024 3:45pm" (also "Sep 21, 2024 15:45" / with seconds).
const SILLYTAVERN_DATE = /^([A-Za-z]+)\s+(\d{1,2}),?\s*(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/iu;

/**
 * A time with Z or an offset: that instant. v0.8.15.150 (SA1491-01 of the static analysis of v0.8.15.149.1): an ISO time with
 * Z or an offset must name a date and time that exist too (until 149.1 "2026-02-30T12:00:00Z" became March 2 as a sure time).
 */
function zonedTimestamp(text: string): ParsedTimestamp | null {
    const iso = ZONED_ISO.exec(text);
    if (iso) {
        const parts = { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]), hour: Number(iso[4] ?? 0), minute: Number(iso[5] ?? 0), second: Number(iso[6] ?? 0) };
        if (!validParts(parts) || (iso[7] && (Number(iso[8]) > 14 || Number(iso[9]) > 59))) return null;
    }
    const ms = Date.parse(text);
    return Number.isFinite(ms) ? { iso: new Date(ms).toISOString(), guessed: false } : null;
}

/** A local "YYYY-MM-DD[ HH:MM[:SS[.mmm]]]" in `timeZone`. */
function localDateTimestamp(match: RegExpExecArray, timeZone: string): ParsedTimestamp | null {
    return localTimestamp({
        year: Number(match[1]), month: Number(match[2]), day: Number(match[3]), hour: Number(match[4] ?? 0), minute: Number(match[5] ?? 0),
        second: Number(match[6] ?? 0), ms: Number((match[7] ?? "0").padEnd(3, "0")),
    }, timeZone);
}

/** SillyTavern's "September 21, 2024 3:45pm" in `timeZone`; "13:00pm" is not a time (v0.8.15.149). */
function sillyTavernTimestamp(match: RegExpExecArray, timeZone: string): ParsedTimestamp | null {
    const month = MONTHS.get(match[1]!.toLowerCase());
    if (!month) return null;
    let hour = Number(match[4]);
    const ampm = match[7]?.toLowerCase();
    if (ampm) {
        if (hour < 1 || hour > 12) return null;
        if (hour === 12) hour = 0; if (ampm === "pm") hour += 12;
    }
    return localTimestamp({ year: Number(match[3]), month, day: Number(match[2]), hour, minute: Number(match[5]), second: Number(match[6] ?? 0) }, timeZone);
}

/** v0.8.22.104 (T54: 34, split by the form of the text): a number, a time with a zone, a local date, SillyTavern's, else Date's guess. */
export function parseTimestamp(value: unknown, timeZone: string): ParsedTimestamp | null {
    if (typeof value === "number" && Number.isFinite(value)) return numberTimestamp(value);
    if (typeof value !== "string" || !value.trim()) return null;
    const text = value.trim();
    if (/^\d+(?:\.\d+)?$/u.test(text)) return parseTimestamp(Number(text), timeZone);
    if (hasZone(text)) return zonedTimestamp(text);
    const local = LOCAL_DATE.exec(text);
    if (local) return localDateTimestamp(local, timeZone);
    const sillyTavern = SILLYTAVERN_DATE.exec(text);
    if (sillyTavern) return sillyTavernTimestamp(sillyTavern, timeZone);
    const ms = Date.parse(text);
    return Number.isFinite(ms) ? { iso: new Date(ms).toISOString(), guessed: true } : null;
}
