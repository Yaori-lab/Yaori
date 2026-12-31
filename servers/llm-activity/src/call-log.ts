/**
 * v0.8.15.123: LLM Activity keeps a record of every LLM call across restarts.
 *   1. the records survive a restart (first as JSONL per Character, then as CSV, which suits a log
 *   better); 2. one log file per month (the year and month in the file name), kept for 12 months; 3. totals per month,
 *   downloadable as a CSV file; 4. Tokens today shows today's totals.
 *   The columns (date and time, Character ID, AI model, purpose and tokens): the date and time
 *   (as a spreadsheet reads it), the Character ID, the AI model, the purpose, and the tokens — in and out
 *   apart, since "Tokens today" shows Input and Output and is given back from this log at start.
 *   T330: the date and time are those of the time zone in use when the row was written (chat-clock.ts: the globe's of all
 *   chats), for a person; the last column, utcDateTime, is the same instant in UTC ("YYYY-MM-DDTHH:MM:SSZ"), and it is what this
 *   program reads back: a row stays the same instant whatever the time zone is later, and at a change of summer time.
 *
 * One CSV file per Character and month: data/log/llm-calls/<characterId>-<YYYY-MM>.csv (UTF-8 with a BOM and a header
 * row, so a spreadsheet opens it as it is), one row per finished call, appended when the call finishes. The month is
 * that of the operational day the call finished on (from 04:00 of the time zone in use, as "Tokens today"), so a day is never
 * split between two files. Files of more than CALL_LOG_MONTHS_KEPT months (this month and the 11 before) are removed at start
 * and when a new month begins. Rows are read back by their header names; a row that cannot be read is skipped. T330 (R10): a file whose header row lacks
 * one of the columns is not a call log of this version and is an error naming it (its rows were left out without a word).
 *
 * v0.8.15.124 (AC-SEC-08 of the security review of v0.8.15.123): the 12 months are counted from this computer's
 * clock, never from a call's own time (a call dated two years ahead removed every file kept). A call older than the months
 * kept is not written (it would be removed at once). SA123-01 of the static analysis: a Character ID is what the
 * Characters themselves allow, [A-Za-z0-9_-]{1,80} (CHARACTER_ID_PATTERN; `_x` and `-x` were refused before), and the
 * door (external-telemetry.ts) refuses any other, so the log no longer keeps the IDs it refused (ML123-01).
 *
 * A text cell that a spreadsheet would take as a formula (=, +, -, @, tab) is written with a leading apostrophe and
 * read back without it. Line breaks inside a value are written as spaces, so a row is always one line.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { storedTextAs } from "./stored-file.ts";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { LlmCallRecord } from "./llm-call-telemetry.ts";
import type { PriceBook } from "./model-prices.ts";
import { instantOf, instantText, isZonedDateTime, operationalDay, zonedDateTime } from "./chat-clock.ts";

export const CALL_LOG_MONTHS_KEPT = 12;
export const DEFAULT_CALL_LOG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "log", "llm-calls");
/**
 * T342: reusedInputTokens and cacheWriteTokens, of the call's inputTokens, what the AI service read back from what it had kept
 * (its prompt cache) and what it kept for later calls; empty: the service told none. The cost counts them at their own prices.
 */
export const CALL_LOG_COLUMNS = ["dateTime", "characterId", "model", "purpose", "inputTokens", "outputTokens", "utcDateTime", "reusedInputTokens", "cacheWriteTokens"] as const;
/**
 * v0.8.15.125 (the date and time to the second, not the month → only the detail rows): one row per call.
 * v0.8.19.53 (a column of the cost as pay-as-you-go): paygCostUsd, US dollars (model-prices.ts; empty: not known).
 */
export const USAGE_COLUMNS = ["dateTime", "characterId", "axis", "purpose", "model", "inputTokens", "outputTokens", "totalTokens", "paygCostUsd"] as const;
/** A Character ID, as the Characters allow it (IC-Source independent-character-handshake.ts; Gold Experience allows less). */
export const CHARACTER_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/u;
const LOG_FILE = /^([A-Za-z0-9_-]{1,80})-(\d{4}-\d{2})\.csv$/u;
const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/u;
const BOM = "﻿";

export type CallLogRow = {
    /** When the call finished (epoch ms). */
    completedAt: number; characterId: string; model: string; purpose: string; inputTokens: number | null; outputTokens: number | null;
    /** T342: of the input, what the AI service read back and what it kept (null: it told none). */
    reusedInputTokens: number | null; cacheWriteTokens: number | null;
};

export const isCallLogMonth = (value: string): boolean => MONTH.test(value);
/** The month (YYYY-MM) of the operational day `ms` falls on. */
export function callLogMonth(ms: number): string { return operationalDay(ms).operationalDate.slice(0, 7); }
/** `month` moved by `delta` months. */
export function shiftMonth(month: string, delta: number): string {
    const [year, mon] = month.split("-").map(Number) as [number, number];
    const index = year * 12 + (mon - 1) + delta;
    return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
}

function csvCell(value: unknown): string {
    if (value === null || value === undefined) return "";
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    let text = String(value).replace(/[\r\n]+/gu, " ");
    if (/^[=+\-@\t]/u.test(text)) text = `'${text}`;
    return /[",]/u.test(text) || text !== text.trim() ? `"${text.replaceAll('"', '""')}"` : text;
}
export const csvLine = (values: readonly unknown[]): string => `${values.map(csvCell).join(",")}\r\n`;

/** One CSV line into its cells (quotes as RFC 4180); null when the quotes do not close. */
export function parseCsvLine(line: string): string[] | null {
    const cells: string[] = [];
    let index = 0;
    for (;;) {
        let cell = "";
        if (line[index] === '"') {
            index++;
            for (;;) {
                const quote = line.indexOf('"', index);
                if (quote < 0) return null;
                cell += line.slice(index, quote);
                if (line[quote + 1] === '"') { cell += '"'; index = quote + 2; continue; }
                index = quote + 1;
                break;
            }
            if (index < line.length && line[index] !== ",") return null;
        } else {
            const comma = line.indexOf(",", index);
            cell = line.slice(index, comma < 0 ? line.length : comma);
            index = comma < 0 ? line.length : comma;
        }
        cells.push(/^'[=+\-@\t]/u.test(cell) ? cell.slice(1) : cell);
        if (index >= line.length) return cells;
        index++; // the comma
    }
}

/** v0.8.19.53: US dollars as a spreadsheet reads them (no exponent; at most 8 places; null: empty). */
export const usdText = (value: number | null): string | null => (value === null || !Number.isFinite(value) ? null : value.toFixed(8).replace(/\.?0+$/u, ""));
const integerOrNull = (text: string): number | null => (text === "" ? null : Number.isSafeInteger(Number(text)) ? Number(text) : Number.NaN);

/** For the entry: the rows of a call log's text. T330: a header row without one of the columns is thrown (not a call log of this version). */
function loggedRows(text: string): CallLogRow[] {
    const rows: CallLogRow[] = [];
    if (!text) return rows; // nothing written yet
    const lines = text.split(/\r?\n/u);
    const header = parseCsvLine(lines[0]!);
    if (!header) throw new Error("the header row cannot be read");
    const missing = CALL_LOG_COLUMNS.filter((column) => !header.includes(column));
    if (missing.length) throw new Error(`the header row has no column ${missing.join(", ")}`);
    const at = (cells: string[], column: typeof CALL_LOG_COLUMNS[number]): string => cells[header.indexOf(column)] ?? "";
    for (const line of lines.slice(1)) {
        if (!line) continue;
        const cells = parseCsvLine(line);
        if (!cells) continue;
        const row = loggedRow((column) => at(cells, column));
        if (row) rows.push(row);
    }
    return rows;
}
/** One row from its cells by column; null when it cannot be read (a row cut short, and the one written onto it). */
function loggedRow(at: (column: typeof CALL_LOG_COLUMNS[number]) => string): CallLogRow | null {
    const row: CallLogRow = {
        completedAt: instantOf(at("utcDateTime")), characterId: at("characterId"), model: at("model"),
        purpose: at("purpose"), inputTokens: integerOrNull(at("inputTokens")), outputTokens: integerOrNull(at("outputTokens")),
        reusedInputTokens: integerOrNull(at("reusedInputTokens")), cacheWriteTokens: integerOrNull(at("cacheWriteTokens")),
    };
    if (!Number.isFinite(row.completedAt) || !isZonedDateTime(at("dateTime")) || !row.characterId) return null;
    return [row.inputTokens, row.outputTokens, row.reusedInputTokens, row.cacheWriteTokens].some(Number.isNaN) ? null : row;
}

export class CallLog {
    readonly dir: string;
    private readonly log: Pick<Console, "error">;
    private readonly now: () => number;
    private prunedFor = "";
    constructor(dir = DEFAULT_CALL_LOG_DIR, options: { log?: Pick<Console, "error">; now?: () => number } = {}) {
        this.dir = dir;
        this.log = options.log ?? console;
        this.now = options.now ?? Date.now;
    }

    fileOf(characterId: string, month: string): string { return path.join(this.dir, `${characterId}-${month}.csv`); }

    /**
     * A finished call, as one row of its Character's file of that month. Never throws (the monitor keeps running). v0.8.19.167:
     * false when the row could not be written (the catch-up then does not count it as logged); a call not to be logged is true.
     */
    append(record: LlmCallRecord): boolean {
        try {
            if (!record.characterId || record.completedAt === null) return true;
            if (!CHARACTER_ID_PATTERN.test(record.characterId)) {
                this.log.error(`[ERROR] [AI Model Activity] a call of a Character ID that cannot be a file name is not logged: ${JSON.stringify(record.characterId.slice(0, 100))}`);
                return true;
            }
            const now = this.now();
            if (callLogMonth(now) !== this.prunedFor) this.prune(now);
            const month = callLogMonth(record.completedAt);
            if (month < shiftMonth(this.prunedFor, -(CALL_LOG_MONTHS_KEPT - 1))) return true; // older than kept: it would go at once
            mkdirSync(this.dir, { recursive: true });
            const file = this.fileOf(record.characterId, month);
            const header = existsSync(file) ? "" : BOM + csvLine(CALL_LOG_COLUMNS);
            appendFileSync(file, header + csvLine([
                zonedDateTime(record.completedAt), record.characterId, record.modelId, record.purpose, record.inputTokens, record.outputTokens,
                instantText(record.completedAt), record.reusedInputTokens, record.cacheWriteTokens,
            ]), "utf8");
            return true;
        } catch (error) {
            this.log.error(`[ERROR] [AI Model Activity] a call could not be logged: ${error instanceof Error ? error.message : String(error)}`);
            return false;
        }
    }

    /** Removes the files older than the months kept (this month and the 11 before, by this computer's clock). The removed file names. */
    prune(nowMs = this.now()): string[] {
        const current = callLogMonth(nowMs);
        this.prunedFor = current;
        const oldestKept = shiftMonth(current, -(CALL_LOG_MONTHS_KEPT - 1));
        const removed: string[] = [];
        for (const name of this.files()) {
            const month = LOG_FILE.exec(name)![2]!;
            if (month >= oldestKept) continue;
            try { rmSync(path.join(this.dir, name), { force: true }); removed.push(name); }
            catch (error) { this.log.error(`[ERROR] [AI Model Activity] an old call log could not be removed: ${name}: ${error instanceof Error ? error.message : String(error)}`); }
        }
        return removed;
    }

    private files(): string[] {
        try { return readdirSync(this.dir).filter((name) => LOG_FILE.test(name)).sort(); } catch { return []; }
    }

    /**
     * v0.8.19.159: when the last call of `characterId` logged before `beforeMs` ended (NaN: none), from the newest month that
     * has one (call-catch-up.ts asks its Character for the calls after it).
     * v0.8.19.165: and the rows logged in that second (the log keeps the second: call-catch-up.ts tells those calls from the
     * others that ended in it). The newest is found row by row (SA19164-01 of the static analysis: `Math.max(...times)` threw
     * RangeError on a month of some hundred thousand rows, and the catch-up never began).
     */
    lastLogged(characterId: string, beforeMs: number): { at: number; rows: CallLogRow[] } {
        for (const month of this.months()) {
            // v0.8.19.164 (E19163-02 of the efficiency review): that Character's file of the month only, not every Character's
            const rows = this.fileRows(this.fileOf(characterId, month)).filter((row) => row.characterId === characterId && row.completedAt < beforeMs);
            const at = rows.reduce((latest, row) => Math.max(latest, row.completedAt), Number.NEGATIVE_INFINITY);
            if (rows.length) return { at, rows: rows.filter((row) => row.completedAt === at) };
        }
        return { at: Number.NaN, rows: [] };
    }

    /** The months that have a log, newest first. */
    months(): string[] { return [...new Set(this.files().map((name) => LOG_FILE.exec(name)![2]!))].sort().reverse(); }

    /**
     * Every row of a month (all Characters), in file order (Character by Character); rows that cannot be read are skipped.
     * v0.8.15.124 (E123-01 of the efficiency review): not sorted by time — the usage and the totals at start add
     * them up and need no order.
     */
    rows(month: string): CallLogRow[] {
        if (!isCallLogMonth(month)) return [];
        return this.files().filter((name) => LOG_FILE.exec(name)![2] === month).flatMap((name) => this.fileRows(path.join(this.dir, name)));
    }

    /**
     * T330: the rows among which the calls of today are (today's totals at start, and again when the time zone changed): those of
     * the month of `nowMs`, of the month before and of the month after — a row is in the file of the month it had in the time zone
     * in use when it was written, which near the end of a month is not always the month it has in the one in use now.
     */
    rowsAroundToday(nowMs = this.now()): CallLogRow[] {
        const month = callLogMonth(nowMs);
        return [-1, 0, 1].flatMap((delta) => this.rows(shiftMonth(month, delta)));
    }

    /** v0.8.19.164: the rows of one file (none when it is not there). v0.8.20.17 (R10): through the one entry; a log that cannot be read is an error (it was "no rows"). */
    private fileRows(file: string): CallLogRow[] { return storedTextAs(file, loggedRows) ?? []; }

    /**
     * The month's usage as CSV (UTF-8 with a BOM): every call of every Character, by time — its date and time to the
     * second (T330: in the time zone in use now, chat-clock.ts), the Character, the screen's axis (`axisOf`), the purpose, the model and the tokens. v0.8.15.125
     * (the date and time to the second, not the month): before, one row per Character, purpose and model a month;
     * the sums are left to the spreadsheet. v0.8.19.53: and the call's cost as pay-as-you-go (`costOf`, model-prices.ts; empty
     * when it is not known), written as a plain decimal (no exponent) of at most 8 places.
     */
    usageCsv(month: string, axisOf: (purpose: string) => string, costOf: PriceBook = () => null): string {
        const rows = this.rows(month).sort((a, b) => a.completedAt - b.completedAt || a.characterId.localeCompare(b.characterId));
        return BOM + csvLine(USAGE_COLUMNS) + rows.map((row) => csvLine([
            zonedDateTime(row.completedAt), row.characterId, axisOf(row.purpose), row.purpose, row.model,
            row.inputTokens, row.outputTokens, row.inputTokens === null && row.outputTokens === null ? null : (row.inputTokens ?? 0) + (row.outputTokens ?? 0),
            usdText(costOf(row.model, row.completedAt, row.inputTokens, row.outputTokens, { reused: row.reusedInputTokens, kept: row.cacheWriteTokens })),
        ])).join("");
    }
}
