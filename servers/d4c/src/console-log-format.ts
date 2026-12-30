/**
 * v0.8.13.29: the format of data/log/console.txt, shared by every Yaori system (the same file in each component's src/,
 * imports nothing). Writing: console-log.ts. Reading the recent errors: Akane Chat (recent-errors.ts).
 *
 * One entry per console call: "[YYYY/MM/DD HH:MM:SS ZONE] " + an optional level tag + the message. A message of several
 * lines (a stack trace) continues on the following lines, which never start with a timestamp.
 *   [2026/10/17 19:06:00 UTC] Server listening on http://127.0.0.1:8030/
 *   [2026/10/17 19:06:01 UTC] [WARN] ...
 *   [2026/10/17 19:06:02 UTC] [ERROR] [Fatal] uncaughtException: Error: ...
 *       at ...
 */
export type ConsoleLevel = "log" | "info" | "warn" | "error" | "debug";
export type ConsoleEntry = { at: string; level: "error" | "warn" | "info"; message: string; detail: string };

export const ERROR_TAG = "[ERROR] ";
export const WARN_TAG = "[WARN] ";
// v0.8.15.19 (B19): the time zone is part of every timestamp (formatLogTimestamp always writes it).
const ENTRY_START = /^\[(\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2} [^\]]+)\] (.*)$/u;

export function levelTag(level: ConsoleLevel): string {
    return level === "error" ? ERROR_TAG : level === "warn" ? WARN_TAG : "";
}

/**
 * v0.8.15.8: one entry as written to console.txt. A logged value can come from outside (a requested ID, a Character's
 * name, a model's answer): a line break in it must never start a line that reads as a new entry (a forged "[ERROR]" in
 * the Recent errors of the settings screen). Every line break (\r, \n, U+0085, U+2028, U+2029) becomes "\n", every
 * following line that does not already start with a space is indented, and the other control characters are shown as
 * \uXXXX. The only place an entry is formatted; console-log.ts uses it for every line it writes.
 */
export function formatConsoleEntry(stamp: string, tag: string, text: string): string {
    const lines = String(text).replace(/\r\n?|[\u0085\u2028\u2029]/gu, "\n")
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,
            (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`)
        .split("\n");
    const [first = "", ...rest] = lines;
    return [`${stamp} ${tag}${first}`, ...rest.map((line) => /^\s/u.test(line) || line === "" ? line : `  ${line}`)].join("\n");
}

const pad = (value: number, width = 2) => String(value).padStart(width, "0");
/** T330: the time zone of the device the program runs on (UTC when the device names none). */
export function deviceTimeZone(): string {
    let zone = "";
    try { zone = new Intl.DateTimeFormat().resolvedOptions().timeZone ?? ""; } catch { /* no time zone data: UTC */ }
    return zone || "UTC";
}
/**
 * "[YYYY/MM/DD HH:MM:SS ZONE]" in an IANA time zone. T330: ZONE is the zone's own name, whichever zone it is (none is shortened),
 * and a zone that is not one falls back to the device's.
 */
export function formatLogTimestamp(now: Date, timeZone: string): string {
    let zone = timeZone;
    let parts: Record<string, string>;
    try { parts = zonedParts(now, zone); }
    catch { zone = deviceTimeZone(); parts = zonedParts(now, zone); }
    return `[${parts.year}/${parts.month}/${parts.day} ${parts.hour === "24" ? "00" : parts.hour}:${parts.minute}:${parts.second} ${zone}]`;
}
function zonedParts(now: Date, timeZone: string): Record<string, string> {
    const format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
    const parts = Object.fromEntries(format.formatToParts(now).map((part) => [part.type, part.value]));
    return { year: pad(Number(parts.year), 4), month: parts.month!, day: parts.day!, hour: parts.hour!, minute: parts.minute!, second: parts.second! };
}

/** The entries of a console.txt text (a cut-off first entry is skipped). */
export function parseConsoleLog(text: string): ConsoleEntry[] {
    const entries: ConsoleEntry[] = [];
    let current: { at: string; level: ConsoleEntry["level"]; lines: string[] } | null = null;
    const finish = () => {
        if (!current) return;
        const [first = "", ...rest] = current.lines;
        entries.push({ at: current.at, level: current.level, message: first, detail: rest.join("\n").replace(/\s+$/u, "") });
        current = null;
    };
    for (const raw of text.split(/\r?\n/u)) {
        const match = ENTRY_START.exec(raw);
        if (match) {
            finish();
            let body = match[2]!;
            let level: ConsoleEntry["level"] = "info";
            if (body.startsWith(ERROR_TAG)) { level = "error"; body = body.slice(ERROR_TAG.length); }
            else if (body.startsWith(WARN_TAG)) { level = "warn"; body = body.slice(WARN_TAG.length); }
            current = { at: match[1]!, level, lines: [body] };
        } else if (current) current.lines.push(raw);
    }
    finish();
    return entries;
}

/** The error entries of a console.txt text, oldest first. */
export function consoleLogErrors(text: string): ConsoleEntry[] {
    return parseConsoleLog(text).filter((entry) => entry.level === "error");
}

/**
 * v0.8.22.97 (T79): data/log/errors.txt, beside console.txt: every different error of the program once. Written by console-log.ts
 * at each [ERROR] (an uncaught [Fatal] too); read by "Recent errors" and the notice of errors (recent-errors.ts, error-notices.ts).
 * One entry is the error as console.txt has it (without the timestamp before it) and one line of its times:
 *   [ERROR] [Chat] the reply failed: ...
 *     at ...
 *   first: [2026/12/10 09:00:00 UTC] v0.8.22.97 / last: [2026/12/10 09:30:00 UTC] v0.8.22.98 / count: 3
 * an empty line after each, the error that came last at the top. Two errors with the same first line are the same error: its
 * count grows, and its last time, version and details are the newest. T294: "the same" without what a service makes anew for
 * each call (errorIdentity: a request's ID), so an AI service's answer that names its request is one error, not one a call. The file is never rotated: it goes on over restarts and
 * versions, so an error's first time and version stay.
 */
export const ERROR_RECORD_FILE = "errors.txt";
/** When an error came, and in which version of the program. */
export type ErrorMoment = { at: string; version: string };
/** One different error of errors.txt: its first line (`message`, without [ERROR]), its details (the lines after it), its times. */
export type ErrorRecordEntry = { message: string; detail: string; first: ErrorMoment; last: ErrorMoment; count: number };
const RECORD_TIMES = /^first: \[([^\]]+)\] v(\S+) \/ last: \[([^\]]+)\] v(\S+) \/ count: ([1-9]\d*)$/u;

/** The text of errors.txt for its entries (the newest first). */
export function errorRecordText(entries: readonly ErrorRecordEntry[]): string {
    return entries.map((entry) => [
        `${ERROR_TAG}${entry.message}`, ...(entry.detail ? [entry.detail] : []),
        `first: [${entry.first.at}] v${entry.first.version} / last: [${entry.last.at}] v${entry.last.version} / count: ${entry.count}`,
    ].join("\n") + "\n\n").join("");
}

/** One entry of errors.txt that begins at `lines[start]`, and where the next one may begin; the reason is thrown when it is not one. */
function errorRecordEntryAt(lines: readonly string[], start: number): { entry: ErrorRecordEntry; next: number } {
    const head = lines[start]!;
    if (!head.startsWith(ERROR_TAG)) throw new Error(`line ${start + 1} does not begin an error ([ERROR])`);
    let at = start + 1;
    while (at < lines.length && !RECORD_TIMES.test(lines[at]!)) {
        if (lines[at] !== "" && !/^\s/u.test(lines[at]!)) throw new Error(`line ${at + 1} is neither a detail of the error of line ${start + 1} nor its times`);
        at += 1;
    }
    const times = at < lines.length ? RECORD_TIMES.exec(lines[at]!) : null;
    if (!times) throw new Error(`the error of line ${start + 1} has no line of its times`);
    const count = Number(times[5]);
    if (!Number.isSafeInteger(count)) throw new Error(`the count of line ${at + 1} is not a whole number`);
    const entry = {
        message: head.slice(ERROR_TAG.length), detail: lines.slice(start + 1, at).join("\n"),
        first: { at: times[1]!, version: times[2]! }, last: { at: times[3]!, version: times[4]! }, count,
    };
    return { entry, next: at + 1 };
}

/** The entries of an errors.txt text (the newest first); the reason is thrown when it is not one (for the stored-file entry). */
export function errorRecordOf(text: string): ErrorRecordEntry[] {
    const lines = text.split("\n"), entries: ErrorRecordEntry[] = [], seen = new Set<string>();
    for (let at = 0; at < lines.length;) {
        if (lines[at] === "") { at += 1; continue; }
        const { entry, next } = errorRecordEntryAt(lines, at);
        if (seen.has(entry.message)) throw new Error(`the error of line ${at + 1} is in the file twice`);
        seen.add(entry.message); entries.push(entry); at = next;
    }
    return entries;
}

/**
 * What a service makes anew for each call, in an error's first line: a request's ID (`req_…`, as OpenAI and Anthropic name it).
 * (Not any UUID: Yaori's own, such as an attachment's, tell different errors apart.)
 */
const PER_CALL = [/\breq_[A-Za-z0-9]{8,}\b/gu];
/** A time as the logs write it (`2026/12/10 09:00:00 UTC`), comparable as text: its date and time (without its zone). */
export const wallTime = (at: string): string => at.slice(0, 19);
/** T294: an error's first line as the same error has it at every call (what PER_CALL matches is "…"): two errors are the same when theirs are. */
export function errorIdentity(message: string): string { return PER_CALL.reduce((text, pattern) => text.replace(pattern, "…"), message); }
/**
 * The entries after one more error: `logged` is the [ERROR] entry as console.txt has it after its timestamp. The same error
 * (errorIdentity of its first line) is counted, given its newest first line, time, version and details, and moved to the top;
 * a new one goes to the top. T294: entries of the same error written apart before (one a request's ID) become one here, their
 * counts added, the first time the earliest of theirs (wallTime).
 */
export function withError(entries: readonly ErrorRecordEntry[], logged: string, moment: ErrorMoment): ErrorRecordEntry[] {
    const [first = "", ...rest] = (logged.startsWith(ERROR_TAG) ? logged.slice(ERROR_TAG.length) : logged).split("\n");
    const same = errorIdentity(first), before = entries.filter((entry) => errorIdentity(entry.message) === same);
    const entry = { message: first, detail: rest.join("\n").replace(/\s+$/u, ""), first: before.reduce<ErrorMoment>((earliest, item) => wallTime(item.first.at) < wallTime(earliest.at) ? item.first : earliest, before[0]?.first ?? moment), last: moment, count: before.reduce((sum, item) => sum + item.count, 0) + 1 };
    return [entry, ...entries.filter((item) => !before.includes(item))];
}
