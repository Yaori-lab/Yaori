'use strict';
const fs = require('fs');

/**
 * v0.8.20.14: the one way a program in JavaScript reads what was stored (settings, records, .env files; its own or another
 * program's): the same rule, the same names and the same errors as src/stored-file.ts of the programs in TypeScript.
 * "None" is only that there is no such file. A file that is there and cannot be read, is not JSON, or has another shape than
 * the one asked for is an error that names the file; it is never taken for "none", for an empty value or for a default, and
 * so never written over by the next save.
 * The same file in the Launcher and in the local servers' setup (integration-tests: r10-local-setup-v0.8.20.14).
 */
class StoredDataError extends Error {
    constructor(file, reason) {
        super(`Stored data cannot be read (${reason}): ${file}`);
        this.name = 'StoredDataError';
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
let sayTo = null;
let lastSaid = '';
function sayStoredDataErrors(to) { sayTo = to; lastSaid = ''; }
function said(message) {
    if (!sayTo || message === lastSaid) return;
    lastSaid = message;
    sayTo(message);
}

const reasonOf = (error) => (error instanceof Error ? error.message : String(error));
const readUtf8 = (file) => fs.readFileSync(file, 'utf8');

/**
 * The text of a stored file, without a byte-order mark; null only when there is no such file.
 * `read`: what reads the file (a setup's own reader, replaced in its tests); it fails as fs does (`code` "ENOENT": no such file).
 */
function storedText(file, read = readUtf8) {
    let text;
    try { text = String(read(file)); }
    catch (error) {
        if (error && error.code === 'ENOENT') return null;
        throw new StoredDataError(file, reasonOf(error));
    }
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** What `shape` makes of the JSON in `text` (the text of `file`). `shape` throws the reason when the value is not what is stored there. */
function storedJsonOf(text, file, shape) {
    let value;
    try { value = JSON.parse(text); } catch { throw new StoredDataError(file, 'not JSON'); }
    try { return shape(value); }
    catch (error) { throw error instanceof StoredDataError ? error : new StoredDataError(file, reasonOf(error)); }
}

/** What `shape` makes of a stored JSON file; null only when there is no such file. */
function storedJson(file, shape, read = readUtf8) {
    const text = storedText(file, read);
    return text === null ? null : storedJsonOf(text, file, shape);
}

/** For a shape: the value as an object (not null, not an array); else the reason is thrown. */
function storedObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object');
    return value;
}

/** For a shape: the object at `key`; undefined when the key is not there. Anything else there is not the stored shape (the reason is thrown). */
function storedObjectAt(object, key) {
    if (object[key] === undefined) return undefined;
    try { return storedObject(object[key]); } catch { throw new Error(`"${key}" is not an object`); }
}

/** For a shape: the string at `key`; undefined when the key is not there. Anything else there is not the stored shape (the reason is thrown). */
function storedStringAt(object, key) {
    const value = object[key];
    if (value !== undefined && typeof value !== 'string') throw new Error(`"${key}" is not a string`);
    return value;
}

/** A stored JSON object the program cannot go on without: no such file is an error naming it too. */
function requiredStoredObject(file, read = readUtf8) {
    const value = storedJson(file, storedObject, read);
    if (value === null) throw new StoredDataError(file, 'no such file');
    return value;
}

/** The text of a stored file the program cannot go on without: no such file is an error naming it too. */
function requiredStoredText(file, read = readUtf8) {
    const text = storedText(file, read);
    if (text === null) throw new StoredDataError(file, 'no such file');
    return text;
}

/**
 * v0.8.22.3 (R10): what a stored file holds, said once as a description, so that a shape looks at every part a reader takes
 * (shapes written by hand looked at the outside and left the parts to `?? {}`, `?? []` and `typeof` in the reader). A part is:
 * "string", "number", "whole" (a whole number) or "boolean"; `[part]`, a list of that part; an object of parts by key, where
 * "key?" may be absent and "*" is every key not named (a list by name); or a function for anything else (`storedOneOf`,
 * `storedOrNull`, `storedTime`, `storedCount`, or the reader's own), which gives the reason or null. A key that is not named and has no "*" is not looked at.
 */
const PLAIN = {
    string: [(value) => typeof value === 'string', 'not a string'],
    number: [(value) => typeof value === 'number' && Number.isFinite(value), 'not a number'],
    whole: [(value) => Number.isInteger(value), 'not a whole number'],
    boolean: [(value) => typeof value === 'boolean', 'not true or false'],
};
/** The reason as it is thrown: the part's place in the file, then what is wrong with it (the whole file: only what is wrong). */
const storedProblem = (where, what) => (where ? `"${where}" is ${what}` : what);
const keyAt = (where, key) => (where ? `${where}.${key}` : key);

/** Why `value` is not the part described (null: it is). */
function storedPartProblem(value, part, where) {
    if (typeof part === 'function') return part(value, where);
    if (typeof part === 'string') { const [is, what] = PLAIN[part]; return is(value) ? null : storedProblem(where, what); }
    if (Array.isArray(part)) return listProblem(value, part[0], where);
    return objectProblem(value, part, where);
}
function listProblem(value, item, where) {
    if (!Array.isArray(value)) return storedProblem(where, 'not a list');
    for (const [index, one] of value.entries()) {
        const problem = storedPartProblem(one, item, `${where}[${index}]`);
        if (problem) return problem;
    }
    return null;
}
function objectProblem(value, parts, where) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return storedProblem(where, 'not an object');
    const named = new Set();
    for (const [name, part] of Object.entries(parts)) {
        if (name === '*') continue;
        const key = name.endsWith('?') ? name.slice(0, -1) : name;
        named.add(key);
        if (value[key] === undefined && key !== name) continue;
        const problem = value[key] === undefined ? storedProblem(keyAt(where, key), 'not there') : storedPartProblem(value[key], part, keyAt(where, key));
        if (problem) return problem;
    }
    return parts['*'] === undefined ? null : restProblem(value, named, parts['*'], where);
}
function restProblem(object, named, part, where) {
    for (const [key, one] of Object.entries(object)) {
        const problem = named.has(key) ? null : storedPartProblem(one, part, keyAt(where, key));
        if (problem) return problem;
    }
    return null;
}
/** For a description: one of these values. */
function storedOneOf(...values) {
    return (value, where) => (values.includes(value) ? null : storedProblem(where, `not one of: ${values.join(', ')}`));
}
/** For a description: the part, or null. */
function storedOrNull(part) {
    return (value, where) => (value === null ? null : storedPartProblem(value, part, where));
}
/** For a description: a time as it is written (a date and time that can be read as one). */
const storedTime = (value, where) => (typeof value === 'string' && Number.isFinite(Date.parse(value)) ? null : storedProblem(where, 'not a time'));
/** For a description: a count (a whole number of 0 or more). */
const storedCount = (value, where) => (Number.isSafeInteger(value) && value >= 0 ? null : storedProblem(where, 'not a whole number of 0 or more'));
/** A shape for `storedJson`: the value as it is when it is what the description says; else the reason is thrown. */
function storedShape(part) {
    return (value) => {
        const problem = storedPartProblem(value, part, '');
        if (problem) throw new Error(problem);
        return value;
    };
}

/**
 * T212: what was written beside a place (a temporary file) gets its name there; the JavaScript form of placeWrittenSync of
 * src/durable-file.ts, the same rule: refused because another program holds the file for a moment (Windows), it is tried again
 * after each wait; still held then, or any other error: the error, and what was in the place stays.
 */
const HELD_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const HELD_WAITS_MS = [10, 30, 60, 100, 200, 400];
function placeWrittenSync(written, place) {
    for (let attempt = 0; ; attempt++) {
        try { return fs.renameSync(written, place); }
        catch (error) {
            if (!HELD_CODES.has(error.code) || attempt >= HELD_WAITS_MS.length) throw error;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, HELD_WAITS_MS[attempt]);
        }
    }
}

module.exports = { HELD_CODES, placeWrittenSync, StoredDataError, sayStoredDataErrors, storedText, storedJsonOf, storedJson, storedObject, storedObjectAt, storedStringAt, requiredStoredObject, requiredStoredText, storedProblem, storedOneOf, storedOrNull, storedTime, storedCount, storedShape };
