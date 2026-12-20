import { readFileSync } from "node:fs";

/**
 * v0.8.20.12: the one way a program reads what was stored (settings, records, .env files; its own or another program's).
 * "None" is only that there is no such file. A file that is there and cannot be read, is not JSON, or has another shape than
 * the one asked for is an error that names the file; it is never taken for "none", for an empty value or for a default, and
 * so never written over by the next save. Each program had its own readers, and many turned every failure into a default
 * (`catch { return ...; }`): a broken file then looked like a new installation.
 * The same file in every program (integration-tests: stored-file-v0.8.20.12).
 */
export class StoredDataError extends Error {
    readonly file: string;
    constructor(file: string, reason: string) {
        super(`Stored data cannot be read (${reason}): ${file}`);
        this.name = "StoredDataError";
        this.file = file;
        said(this.message);
    }
}

/**
 * v0.8.22.17 (R10: while a program runs, a stored file that cannot be read is an error in its log). The error was said by
 * whoever caught it, and a catch that only answered the request with it said nothing in the log. A program that goes on
 * running names here, once it has started, where such an error is said (its log): from then on every one is said when it
 * is made, whoever catches it; not again while the same message repeats (a page that asks every second). Without it (a
 * program that ends with the error, a start, a test) nothing is said here: the one who catches it says it.
 */
let sayTo: ((message: string) => void) | null = null;
let lastSaid = "";
export function sayStoredDataErrors(to: ((message: string) => void) | null): void { sayTo = to; lastSaid = ""; }
/**
 * Whether this error was said here when it was made (a stored file's, in a program that named where). A catch whose line for
 * the log would be the error's message alone leaves it out then; until the program names where, it says it itself.
 */
export function storedDataErrorWasSaid(error: unknown): boolean { return sayTo !== null && error instanceof StoredDataError; }
/**
 * v0.8.22.18 (it was written once in Akane Chat and once in D4C): for a catch whose line in the log is
 * the error's message alone (with the name of its part: `[Attachment] <message>`). `say` is given the message, unless it was
 * said here when the error was made: the same sentence is not in the log twice. A line that says what could not be done
 * because of it (`[DefaultModel] the image models could not be read: <message>`) is another sentence, and is not for this.
 */
export function sayUnlessSaid(error: unknown, say: (message: string) => void): void {
    if (storedDataErrorWasSaid(error)) return;
    say(error instanceof Error ? error.message : String(error));
}
function said(message: string): void {
    if (!sayTo || message === lastSaid) return;
    lastSaid = message;
    sayTo(message);
}

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** The text of a stored file, without a byte-order mark; null only when there is no such file. */
export function storedText(file: string): string | null {
    let text: string;
    try { text = readFileSync(file, "utf8"); }
    catch (error) {
        if ((error as NodeJS.ErrnoException | null)?.code === "ENOENT") return null;
        throw new StoredDataError(file, reasonOf(error));
    }
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** What `shape` makes of the JSON in `text` (the text of `file`). `shape` throws the reason when the value is not what is stored there. */
export function storedJsonOf<T>(text: string, file: string, shape: (value: unknown) => T): T {
    let value: unknown;
    try { value = JSON.parse(text); } catch { throw new StoredDataError(file, "not JSON"); }
    try { return shape(value); }
    catch (error) { throw error instanceof StoredDataError ? error : new StoredDataError(file, reasonOf(error)); }
}

/** What `shape` makes of a stored JSON file; null only when there is no such file. */
export function storedJson<T>(file: string, shape: (value: unknown) => T): T | null {
    const text = storedText(file);
    return text === null ? null : storedJsonOf(text, file, shape);
}

/**
 * v0.8.22.97 (T79): what `shape` makes of a stored text file that is not JSON (a program's errors.txt); null only when there is
 * no such file. `shape` throws the reason when the text is not what is stored there.
 */
export function storedTextAs<T>(file: string, shape: (text: string) => T): T | null {
    const text = storedText(file);
    if (text === null) return null;
    try { return shape(text); }
    catch (error) { throw error instanceof StoredDataError ? error : new StoredDataError(file, reasonOf(error)); }
}

/** v0.8.22.18 (it was Akane Chat's own, stored-object.ts): what `shape` makes of a stored JSON file that must be there; no such file is an error naming it too. */
export function requiredStoredJson<T>(file: string, shape: (value: unknown) => T): T {
    const value = storedJson(file, shape);
    if (value === null) throw new StoredDataError(file, "no such file");
    return value;
}

/** For a shape: the value as an object (not null, not an array); else the reason is thrown. */
export function storedObject(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
    return value as Record<string, unknown>;
}

/** For a shape: the object at `key`; undefined when the key is not there. Anything else there is not the stored shape (the reason is thrown). */
export function storedObjectAt(object: Record<string, unknown>, key: string): Record<string, unknown> | undefined {
    if (object[key] === undefined) return undefined;
    try { return storedObject(object[key]); } catch { throw new Error(`"${key}" is not an object`); }
}

/** For a shape: the string at `key`; undefined when the key is not there. Anything else there is not the stored shape (the reason is thrown). */
export function storedStringAt(object: Record<string, unknown>, key: string): string | undefined {
    const value = object[key];
    if (value !== undefined && typeof value !== "string") throw new Error(`"${key}" is not a string`);
    return value;
}

/**
 * v0.8.22.3 (R10): what a stored file holds, said once as a description, so that a shape looks at every part a reader takes
 * (shapes written by hand looked at the outside and left the parts to `?? {}`, `?? []` and `typeof` in the reader). A part is:
 * "string", "number", "whole" (a whole number) or "boolean"; `[part]`, a list of that part; an object of parts by key, where
 * "key?" may be absent and "*" is every key not named (a list by name); or a function for anything else (`storedOneOf`,
 * `storedOrNull`, `storedTime`, `storedCount`, or the reader's own), which gives the reason or null. A key that is not named and has no "*" is not looked at.
 */
export type StoredPart = "string" | "number" | "whole" | "boolean" | readonly [StoredPart] | { readonly [key: string]: StoredPart } | ((value: unknown, where: string) => string | null);

const PLAIN: Record<string, [(value: unknown) => boolean, string]> = {
    string: [(value) => typeof value === "string", "not a string"],
    number: [(value) => typeof value === "number" && Number.isFinite(value), "not a number"],
    whole: [(value) => Number.isInteger(value), "not a whole number"],
    boolean: [(value) => typeof value === "boolean", "not true or false"],
};
/** The reason as it is thrown: the part's place in the file, then what is wrong with it (the whole file: only what is wrong). */
export const storedProblem = (where: string, what: string): string => (where ? `"${where}" is ${what}` : what);
const keyAt = (where: string, key: string): string => (where ? `${where}.${key}` : key);

/** Why `value` is not the part described (null: it is). */
export function storedPartProblem(value: unknown, part: StoredPart, where: string): string | null {
    if (typeof part === "function") return part(value, where);
    if (typeof part === "string") { const [is, what] = PLAIN[part]!; return is(value) ? null : storedProblem(where, what); }
    if (Array.isArray(part)) return listProblem(value, part[0] as StoredPart, where);
    return objectProblem(value, part as { readonly [key: string]: StoredPart }, where);
}
function listProblem(value: unknown, item: StoredPart, where: string): string | null {
    if (!Array.isArray(value)) return storedProblem(where, "not a list");
    for (const [index, one] of value.entries()) {
        const problem = storedPartProblem(one, item, `${where}[${index}]`);
        if (problem) return problem;
    }
    return null;
}
function objectProblem(value: unknown, parts: { readonly [key: string]: StoredPart }, where: string): string | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return storedProblem(where, "not an object");
    const object = value as Record<string, unknown>;
    const named = new Set<string>();
    for (const [name, part] of Object.entries(parts)) {
        if (name === "*") continue;
        const key = name.endsWith("?") ? name.slice(0, -1) : name;
        named.add(key);
        if (object[key] === undefined && key !== name) continue;
        const problem = object[key] === undefined ? storedProblem(keyAt(where, key), "not there") : storedPartProblem(object[key], part, keyAt(where, key));
        if (problem) return problem;
    }
    return parts["*"] === undefined ? null : restProblem(object, named, parts["*"], where);
}
function restProblem(object: Record<string, unknown>, named: ReadonlySet<string>, part: StoredPart, where: string): string | null {
    for (const [key, one] of Object.entries(object)) {
        const problem = named.has(key) ? null : storedPartProblem(one, part, keyAt(where, key));
        if (problem) return problem;
    }
    return null;
}
/** For a description: one of these values. */
export function storedOneOf(...values: ReadonlyArray<string | number | boolean | null>): (value: unknown, where: string) => string | null {
    return (value, where) => (values.includes(value as string) ? null : storedProblem(where, `not one of: ${values.join(", ")}`));
}
/** For a description: the part, or null. */
export function storedOrNull(part: StoredPart): (value: unknown, where: string) => string | null {
    return (value, where) => (value === null ? null : storedPartProblem(value, part, where));
}
/** For a description: a time as it is written (a date and time that can be read as one). */
export const storedTime = (value: unknown, where: string): string | null => (typeof value === "string" && Number.isFinite(Date.parse(value)) ? null : storedProblem(where, "not a time"));
/** For a description: a count (a whole number of 0 or more). */
export const storedCount = (value: unknown, where: string): string | null => (Number.isSafeInteger(value) && (value as number) >= 0 ? null : storedProblem(where, "not a whole number of 0 or more"));
/** A shape for `storedJson`: the value as it is when it is what the description says; else the reason is thrown. */
export function storedShape<T>(part: StoredPart): (value: unknown) => T {
    return (value) => {
        const problem = storedPartProblem(value, part, "");
        if (problem) throw new Error(problem);
        return value as T;
    };
}

/**
 * v0.8.22.72 (R10, R13): a stored object has only the fields of its shape: one that is not an object, or that has a field of
 * another version, is an error naming it. The one check (it was copied into the settings, models and cognition readers).
 */
export function assertKnownFields(value: unknown, fields: Readonly<Record<string, true>>, location: string): asserts value is Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${location}: must be an object.`);
    for (const key of Object.keys(value)) {
        if (!Object.hasOwn(fields, key)) throw new Error(`${location}: unknown field '${key}'.`);
    }
}
