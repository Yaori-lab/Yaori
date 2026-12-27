/**
 * T300: when a Human or Prosthetic Character sleeps by default. One file, the same in the Character
 * (independent-character-source/src) and Heaven's Door's editor (public); Heaven's Door's server reads this one
 * (src/sleep-hours.js). Who sleeps: the Human and Prosthetic families (a living brain). When by default: up to the 20s 22:00-08:00, the
 * 30s and 40s 00:00-08:00, from 50 00:00-06:00, no date of birth 00:00-08:00.
 * This file is arithmetic on wall-clock times and calendar dates only; it knows nothing of time zones or instants.
 */

/** A wall-clock time "HH:MM" (00:00-23:59): the sleep hours and the research hours. */
export const CLOCK = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/u;

/** Whether a Character of this cognition family ("human", "prosthetic", "synthetic", "ai") has a living brain: it sleeps at night, and its recall fades with time (recall-firing.ts). */
export function hasLivingBrain(family) {
    return family === "human" || family === "prosthetic";
}

/** The default bedtime and wake-up time for an age in whole years (null: no date of birth). */
export function defaultSleepHours(age) {
    if (age === null || !Number.isFinite(age)) return { bedTime: "00:00", wakeTime: "08:00" };
    if (age < 30) return { bedTime: "22:00", wakeTime: "08:00" };
    if (age < 50) return { bedTime: "00:00", wakeTime: "08:00" };
    return { bedTime: "00:00", wakeTime: "06:00" };
}

/** The age in whole years on `today` ({ year, month, day }) of a date of birth "YYYY-MM-DD" (null: none or not a date). */
export function ageOn(birthDate, today) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(String(birthDate ?? ""));
    if (!match) return null;
    const [year, month, day] = match.slice(1).map(Number);
    const passed = today.month > month || (today.month === month && today.day >= day);
    return today.year - year - (passed ? 0 : 1);
}

/** The cognition fields to save: none when the times are the age's default (they then follow the age), else both. */
export function sleepHoursPayload(bedTime, wakeTime, defaults) {
    return bedTime === defaults.bedTime && wakeTime === defaults.wakeTime ? {} : { sleepBedTime: bedTime, sleepWakeTime: wakeTime };
}
