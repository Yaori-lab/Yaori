import { StoredDataError, storedJsonOf, storedOrNull, storedPartProblem, storedTime, type StoredPart } from "./stored-file.ts";

/**
 * v0.8.22.34 (R10): a column of one of the Character's databases that holds JSON, read through the one entry (stored-file.ts
 * storedJsonOf). "Nothing recorded" (null) only when the column is NULL, which is what its writer writes for nothing. A
 * column that is not NULL holds JSON of the shape its writer writes (`shape`, which throws the reason); one that is not
 * JSON, or of another shape, is an error of stored data that says where it is (`where`: the table, the column and the row),
 * never an empty value, a default or "nothing recorded".
 */
export function storedColumn<T>(held: unknown, where: string, shape: (value: unknown) => T): T | null {
    if (held === null || held === undefined) return null;
    if (typeof held !== "string") throw new StoredDataError(where, "not text");
    return storedJsonOf(held, where, shape);
}

/**
 * 0.9.55.6 (R10, R13): a column of one of the Character's databases that holds a plain value (a number, a time), checked with
 * the one description of the part (stored-file.ts StoredPart: "number", storedTime, storedOrNull(...)). A value that is not that
 * is an error of stored data naming the database (`file`) and the row (`where`: the table, the column and the row).
 */
export function storedValueColumn<T>(held: unknown, part: StoredPart, file: string, where: string): T {
    const problem = storedPartProblem(held, part, where);
    if (problem) throw new StoredDataError(file, problem);
    return held as T;
}

/** 0.9.55.6 (R10, R13): a time column that may be NULL (an unknown time): its text, or null; anything else is the error naming `file` and `where`. */
export function storedTimeColumn(held: unknown, file: string, where: string): string | null {
    return storedValueColumn<string | null>(held ?? null, storedOrNull(storedTime), file, where);
}

/** A column that its table never leaves NULL: nothing there is an error too. */
export function requiredColumn<T>(held: unknown, where: string, shape: (value: unknown) => T): T {
    const value = storedColumn(held, where, shape);
    if (value === null) throw new StoredDataError(where, "nothing in a column that always holds a value");
    return value;
}

/** For a shape: a list whose items are all strings (the reason is thrown). */
export function storedStrings(value: unknown): string[] {
    if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) throw new Error("not a list of strings");
    return value as string[];
}

/** For a shape: a list whose items are all objects (the reason is thrown). */
export function storedObjects(value: unknown): Array<Record<string, unknown>> {
    if (!Array.isArray(value) || !value.every((item) => item && typeof item === "object" && !Array.isArray(item))) throw new Error("not a list of objects");
    return value as Array<Record<string, unknown>>;
}

/** For a shape: any JSON value (the column holds whatever was given to its writer). */
export const storedAnyJson = (value: unknown): unknown => value;
