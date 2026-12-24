/**
 * 0.9.55.6 (R13): the one length of a day in milliseconds, and the nights from one date to another, for every count of days in
 * this program (the nightly settling of what strengthens with use: recall-firing-db.ts, concept-map-db.ts, gestalt-db.ts; the
 * fading of the automatic recall: recall-firing.ts; and the counts of days elsewhere). schedule-recurrence.js keeps its own: it is
 * the same file in three programs.
 */
export const DAY_MS = 86_400_000;

/** The nights from one 3:00 date (YYYY-MM-DD) to another (0 when the same or earlier). */
export function nightsBetween(from: string, to: string): number {
    return Math.max(0, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS));
}
