/**
 * v0.8.13.5: menarche / spermarche as bodily life events (only with the reproductive lifecycle feature on).
 * Shared by Heaven's Door and the Independent Character: the two copies of this file (heavens-door/src and
 * independent-character-source/src) are byte-identical and import nothing.
 *
 * - Menarche (female, and 🌈's female side, at pre_menarche) at 06:00 on the morning after the 12th birthday; spermarche
 *   (male, and 🌈's male side, at pre_spermarche) at 06:00 on the morning after the 13th birthday, in the configured time
 *   zone. A Character already at or past that age gets it on the morning after its next birthday.
 * - A 29 February birthday is on 1 March in years without 29 February (the event is then on 2 March).
 * - The card records when it happened: reproductive.menarcheAt / reproductive.spermarcheAt (ISO-8601). A record goes
 *   with a body past that event (female side reproductive or post_menopause; male side post_spermarche).
 * - A USER's forward change of the stage (Heaven's Door, or Akane Chat's editor) is the event at that moment; a side that
 *   has passed it never goes back (manualPubertyTransition).
 */
export type PubertyKind = "menarche" | "spermarche";
export const MENARCHE_AGE = 12;
export const SPERMARCHE_AGE = 13;
/** The local time of the event (the morning after the birthday). */
export const PUBERTY_EVENT_HOUR = 6;
/** A first cycle started by menarche (when none was configured): 28 days, day 1 = the event date. */
export const FIRST_CYCLE_DAYS = 28;
export type PubertyRecords = { menarcheAt?: string; spermarcheAt?: string };

/** Validates a stored event time (absent: undefined); kept as an ISO-8601 UTC time. */
export function normalizePubertyTime(value: unknown, field: string): string | undefined {
    if (value === undefined || value === null) return undefined;
    const text = typeof value === "string" ? value.trim() : "";
    const ms = /^\d{4}-\d{2}-\d{2}T/u.test(text) ? Date.parse(text) : Number.NaN;
    if (!Number.isFinite(ms)) throw new Error(`reproductive.${field} must be an ISO-8601 date and time.`);
    return new Date(ms).toISOString();
}

const PAST_MENARCHE = ["reproductive", "post_menopause"];
const PAST_SPERMARCHE = ["post_spermarche"];

/** Whether a body is past menarche: a female side (female or diverse) at reproductive or post_menopause (T54: from validatedPubertyRecords). */
function pastMenarche(sex: string | undefined, femaleStage: string | undefined): boolean {
    return (sex === "female" || sex === "diverse") && PAST_MENARCHE.includes(femaleStage ?? "");
}

/** Whether a body is past spermarche: a male side (male or diverse) at post_spermarche (T54: from validatedPubertyRecords). */
function pastSpermarche(sex: string | undefined, maleStage: string | undefined): boolean {
    return (sex === "male" || sex === "diverse") && PAST_SPERMARCHE.includes(maleStage ?? "");
}

/**
 * Validates the records against the body: menarcheAt only with a female side (female or diverse) that is reproductive or
 * post_menopause, spermarcheAt only with a male side (male or diverse) that is post_spermarche. A record together with an
 * earlier stage (or on a side the body does not have) is refused.
 */
export function validatedPubertyRecords(sex: string | undefined, femaleStage: string | undefined, maleStage: string | undefined, source: { menarcheAt?: unknown; spermarcheAt?: unknown } | undefined): PubertyRecords {
    const menarcheAt = normalizePubertyTime(source?.menarcheAt, "menarcheAt");
    const spermarcheAt = normalizePubertyTime(source?.spermarcheAt, "spermarcheAt");
    if (menarcheAt && !pastMenarche(sex, femaleStage)) {
        throw new Error("reproductive.menarcheAt requires a female stage past menarche (reproductive or post_menopause).");
    }
    if (spermarcheAt && !pastSpermarche(sex, maleStage)) {
        throw new Error("reproductive.spermarcheAt requires the male stage post_spermarche.");
    }
    return { ...(menarcheAt ? { menarcheAt } : {}), ...(spermarcheAt ? { spermarcheAt } : {}) };
}

type Stages = { stage?: string; femaleStage?: string; maleStage?: string; menstrualCycle?: unknown; menarcheAt?: unknown; spermarcheAt?: unknown } | undefined;
/** The female / male side's stage of a body (female: stage, male: stage, diverse: femaleStage / maleStage). */
export function pubertySides(sex: string | undefined, reproductive: Stages): { female?: string; male?: string } {
    if (sex === "female") return { female: reproductive?.stage };
    if (sex === "male") return { male: reproductive?.stage };
    if (sex === "diverse") return { female: reproductive?.femaleStage, male: reproductive?.maleStage };
    return {};
}

/** The local date (YYYY-MM-DD) of an instant in a time zone. */
export function localDateIn(at: Date, timeZone: string): string {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at).map((part) => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}

/** A refused stage change (the event cannot be undone, or menarche would be skipped). */
export class PubertyTransitionError extends Error {}

/**
 * A USER's save of the body settings of the same (Human) type, before -> after. A forward change is the event at `at`
 * (the save time, never a client value): pre_menarche -> reproductive is menarche (menarcheAt; a 28-day cycle with day 1
 * = the local date starts when the save sets none), pre_spermarche -> post_spermarche is spermarche (spermarcheAt). A side
 * past the event (its stage, or a record) never goes back to an earlier stage or to none; pre_menarche ->
 * post_menopause is refused (menarche comes first). Returns the records (kept and new) and a started cycle, to put on the
 * saved settings; the stored records always win over the client's.
 */
export function manualPubertyTransition(sex: string | undefined, before: Stages, after: Stages, at: Date, timeZone: string): PubertyTransition {
    const was = pubertySides(sex, before), now = pubertySides(sex, after);
    const result: PubertyTransition = {};
    if (sex === "female" || sex === "diverse") femaleSideTransition(was.female, now.female, before, after, at, timeZone, result);
    if (sex === "male" || sex === "diverse") maleSideTransition(was.male, now.male, before, at, result);
    return result;
}

/** The records (kept and new) and a started first cycle that a USER's stage change puts on the saved settings. */
type PubertyTransition = PubertyRecords & { startedCycle?: { enabled: true; baselineDay1: string; cycleDays: number } };

/**
 * Refuses a female stage change that undoes menarche (a side past it goes back to pre_menarche or none) or skips it
 * (pre_menarche -> post_menopause).
 * v0.8.23.3.3 (T54): split from manualPubertyTransition (33).
 */
function refuseMenarcheReversal(wasFemale: string | undefined, nowFemale: string | undefined, before: Stages): void {
    const passed = PAST_MENARCHE.includes(wasFemale ?? "") || normalizePubertyTime(before?.menarcheAt, "menarcheAt") !== undefined;
    if (passed && !PAST_MENARCHE.includes(nowFemale ?? "")) throw new PubertyTransitionError("Menarche cannot be undone: the female stage cannot go back to pre_menarche (or none).");
    if (wasFemale === "pre_menarche" && nowFemale === "post_menopause") throw new PubertyTransitionError("Menarche comes first: change pre_menarche to reproductive before post_menopause.");
}

/**
 * The female side of a USER's stage change: refuses an undone or skipped menarche, keeps the stored menarcheAt or
 * records menarche at `at` (pre_menarche -> reproductive), and starts a 28-day cycle when the save sets none.
 * v0.8.23.3.3 (T54): split from manualPubertyTransition (33).
 */
function femaleSideTransition(wasFemale: string | undefined, nowFemale: string | undefined, before: Stages, after: Stages, at: Date, timeZone: string, result: PubertyTransition): void {
    refuseMenarcheReversal(wasFemale, nowFemale, before);
    const menarche = wasFemale === "pre_menarche" && nowFemale === "reproductive";
    const menarcheAt = normalizePubertyTime(before?.menarcheAt, "menarcheAt") ?? (menarche ? at.toISOString() : undefined);
    if (menarcheAt) result.menarcheAt = menarcheAt;
    if (menarche && !after?.menstrualCycle) {
        result.startedCycle = { enabled: true, baselineDay1: localDateIn(at, timeZone), cycleDays: FIRST_CYCLE_DAYS };
    }
}

/**
 * The male side of a USER's stage change: refuses an undone spermarche, keeps the stored spermarcheAt or records
 * spermarche at `at` (pre_spermarche -> post_spermarche).
 * v0.8.23.3.3 (T54): split from manualPubertyTransition (33).
 */
function maleSideTransition(wasMale: string | undefined, nowMale: string | undefined, before: Stages, at: Date, result: PubertyTransition): void {
    const passed = PAST_SPERMARCHE.includes(wasMale ?? "") || normalizePubertyTime(before?.spermarcheAt, "spermarcheAt") !== undefined;
    if (passed && !PAST_SPERMARCHE.includes(nowMale ?? "")) throw new PubertyTransitionError("Spermarche cannot be undone: the male stage cannot go back to pre_spermarche (or none).");
    const spermarcheAt = normalizePubertyTime(before?.spermarcheAt, "spermarcheAt") ?? (wasMale === "pre_spermarche" && nowMale === "post_spermarche" ? at.toISOString() : undefined);
    if (spermarcheAt) result.spermarcheAt = spermarcheAt;
}

function leapYear(year: number): boolean { return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0; }
const pad = (value: number, width = 2) => String(value).padStart(width, "0");

/** The birthday in a given year (29 February: 1 March in years without it), as YYYY-MM-DD. */
export function birthdayInYear(birthDate: string, year: number): string {
    const [, month, day] = birthDate.split("-").map(Number);
    if (month === 2 && day === 29 && !leapYear(year)) return `${pad(year, 4)}-03-01`;
    return `${pad(year, 4)}-${pad(month!)}-${pad(day!)}`;
}

/** The local date of the event for the birthday in `year`: the day after it (YYYY-MM-DD). */
export function pubertyEventDateForYear(birthDate: string, year: number): string {
    const [y, m, d] = birthdayInYear(birthDate, year).split("-").map(Number);
    const next = new Date(Date.UTC(y!, m! - 1, d! + 1));
    return `${pad(next.getUTCFullYear(), 4)}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

/**
 * The event's local date: the morning after the age-th birthday, or, when that moment has already passed (isPast tells
 * for a local date whether its 06:00 is not in the future), the morning after the next birthday whose morning is still ahead.
 */
export function pubertyEventDate(birthDate: string, kind: PubertyKind, isPast: (localDate: string) => boolean): string {
    const birthYear = Number(birthDate.slice(0, 4));
    const age = kind === "menarche" ? MENARCHE_AGE : SPERMARCHE_AGE;
    for (let year = birthYear + age; ; year += 1) {
        const date = pubertyEventDateForYear(birthDate, year);
        if (!isPast(date)) return date;
    }
}
