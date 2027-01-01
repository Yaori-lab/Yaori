import { mkdir, open, unlink } from "node:fs/promises";
import { storedJson, storedTime } from "./stored-file.ts";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { isValidTimeZone, wallTimeInstant } from "./time-zone.ts";
import { isCalendarDate, isOccurrence, parseRecurrence, type ScheduleRecurrence } from "./schedule-recurrence.js";
import { placeWritten } from "./durable-file.ts";

export const MAX_SCHEDULE_ENTRIES = 128;
const WALL_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;
export type ScheduleActor = { kind: "user" | "character"; id: string; name: string };
/**
 * v0.8.15.54: an entry is one-time ("once") or repeating ("recurring"; akane-chat/src/chat-schedule.ts
 * says what the fields mean). The Character only reads a repeating entry's `nextDate` and `previousDate`: Akane Chat moves
 * them; the Character asks for an entry with a `recurrence` and reads the calendar Akane Chat sends back.
 */
export type ScheduleEntryBase = {
    id: string; date: string; time: string; timeZone: string;
    scheduledAt: string; summary: string; createdAt: string; updatedAt: string;
    createdBy: ScheduleActor; updatedBy: ScheduleActor;
};
export type OnceScheduleEntry = ScheduleEntryBase & { kind: "once" };
export type RecurringScheduleEntry = ScheduleEntryBase & { kind: "recurring"; recurrence: ScheduleRecurrence; nextDate: string; previousDate?: string };
export type ScheduleEntry = OnceScheduleEntry | RecurringScheduleEntry;
export type ScheduleDocument = { schema: 1; chatId: string; revision: number; entries: ScheduleEntry[] };
export type ScheduleOperation = { op: "create" | "update" | "delete"; id?: string;
    date?: string; time?: string; timeZone?: string; summary?: string; kind?: "once" | "recurring"; recurrence?: ScheduleRecurrence | null };
export class ScheduleError extends Error {
    readonly status: number;
    constructor(message: string, status = 400) { super(message); this.name = "ScheduleError"; this.status = status; }
}
const ID = /^[a-zA-Z0-9_-]{1,80}$/;
function id(value: unknown): asserts value is string {
    if (typeof value !== "string" || !ID.test(value) || value === "__proto__" || value === "constructor" || value === "prototype") throw new ScheduleError("Invalid schedule or chat ID.");
}
function object(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new ScheduleError("Expected an object.");
    return value as Record<string, unknown>;
}
function actor(value: ScheduleActor): ScheduleActor {
    id(value?.id);
    if ((value.kind !== "user" && value.kind !== "character") || typeof value.name !== "string" || !value.name.trim()) throw new ScheduleError("Invalid editor.");
    return { kind: value.kind, id: value.id, name: value.name };
}
function recurrenceOf(value: unknown): ScheduleRecurrence {
    try { return parseRecurrence(value); } catch (error) { throw new ScheduleError(error instanceof Error ? error.message : String(error)); }
}
type EntryFields = Pick<RecurringScheduleEntry, "kind" | "date" | "time" | "timeZone" | "scheduledAt" | "summary"> & Partial<Pick<RecurringScheduleEntry, "recurrence" | "nextDate" | "previousDate">>;
/** v0.8.23.4.1 (R24: fields, 25, by its parts): an entry's summary, one non-empty line of any length (T87; until then at most 500 characters). */
function summaryOf(value: unknown): string {
    if (typeof value !== "string" || !value.trim() || /[\u0000-\u001f\u007f]/u.test(value)) throw new ScheduleError("Summary must be one nonempty line.");
    return value.trim();
}
/** A stored entry's fields as Akane Chat keeps them (a one-time entry's instant; a repeating entry's next occurrence). */
function fields(value: Record<string, unknown>, defaultZone: string): EntryFields {
    if (value.kind !== undefined && value.kind !== "once" && value.kind !== "recurring") throw new ScheduleError("kind must be once or recurring.");
    const date = value.date, time = value.time, zone = value.timeZone ?? defaultZone;
    if (typeof date !== "string" || typeof time !== "string" || typeof zone !== "string") throw new ScheduleError("Specify date, time and timezone.");
    const summary = summaryOf(value.summary);
    if (value.kind !== "recurring") {
        const at = wallTimeInstant(date, time, zone);
        if (at === null) throw new ScheduleError("Invalid date/time or timezone; nonexistent local times are not accepted.");
        return { kind: "once", date, time, timeZone: zone, scheduledAt: new Date(at).toISOString(), summary } as never;
    }
    return recurringFields(value, date, time, zone, summary);
}
/** v0.8.23.4.1 (R24: fields, 25, by its parts): a repeating entry's start, its rule and its next (and previous) occurrence. */
function recurringFields(value: Record<string, unknown>, date: string, time: string, zone: string, summary: string): EntryFields {
    if (!isCalendarDate(date) || !WALL_TIME.test(time) || !isValidTimeZone(zone)) throw new ScheduleError("Invalid date/time or timezone; nonexistent local times are not accepted.");
    const recurrence = recurrenceOf(value.recurrence);
    if (typeof value.nextDate !== "string" || !isOccurrence(recurrence, date, value.nextDate)) throw new ScheduleError("Invalid schedule entry.", 503);
    const at = wallTimeInstant(value.nextDate, time, zone);
    if (at === null) throw new ScheduleError("Invalid schedule entry.", 503);
    if (value.previousDate !== undefined && (typeof value.previousDate !== "string" || !isOccurrence(recurrence, date, value.previousDate) || value.previousDate >= value.nextDate)) throw new ScheduleError("Invalid schedule entry.", 503);
    return { kind: "recurring", date, time, timeZone: zone, scheduledAt: new Date(at).toISOString(), summary, recurrence, nextDate: value.nextDate, ...(value.previousDate !== undefined ? { previousDate: value.previousDate } : {}) };
}
/**
 * T278: the operations of one change, applied together (all or none). As many as the calendar holds entries
 * (MAX_SCHEDULE_ENTRIES): a list of events the person gave (written as a list or in a file they attached) is one change.
 */
export function parseScheduleOperations(value: unknown): ScheduleOperation[] {
    if (!Array.isArray(value) || value.length < 1 || value.length > MAX_SCHEDULE_ENTRIES) throw new ScheduleError(`Use between one and ${MAX_SCHEDULE_ENTRIES} schedule operations.`);
    return value.map((raw) => {
        const v = object(raw);
        checkOperationTarget(v);
        if (v.op !== "delete") checkOperationFields(v);
        return { ...v } as ScheduleOperation;
    });
}
/** v0.8.23.61 (R24: the operations' check, 21, by its parts): the kind of an operation, its fields allowed and its ID. */
function checkOperationTarget(v: Record<string, unknown>): void {
    if (v.op !== "create" && v.op !== "update" && v.op !== "delete") throw new ScheduleError("Invalid schedule operation.");
    const allowed = v.op === "delete" ? ["op", "id"] : ["op", "id", "date", "time", "timeZone", "summary", "kind", "recurrence"];
    if (Object.keys(v).some((key) => !allowed.includes(key))) throw new ScheduleError("Unknown schedule field; editor overrides are not supported.");
    if (v.op === "create") { if (v.id !== undefined) throw new ScheduleError("A new entry cannot supply an ID."); }
    else id(v.id);
}
/** The fields of a create or an update. */
function checkOperationFields(v: Record<string, unknown>): void {
    if (v.kind !== undefined && v.kind !== "once" && v.kind !== "recurring") throw new ScheduleError("kind must be once or recurring.");
    for (const key of ["date", "time", "timeZone", "summary"]) if (v[key] !== undefined && typeof v[key] !== "string") throw new ScheduleError("Invalid " + key + ".");
    // v0.8.15.54: `recurrence` (schedule-recurrence.js) makes the entry repeat; `recurrence: null` on an update makes it one-time.
    if (v.recurrence !== undefined && v.recurrence !== null) recurrenceOf(v.recurrence);
    if (v.op === "create" && v.recurrence === null) throw new ScheduleError("recurrence must be an object or absent on create.");
    if (v.op === "update" && !["date", "time", "timeZone", "summary", "recurrence"].some((key) => Object.hasOwn(v, key))) throw new ScheduleError("An update needs changed fields.");
}
/** One entry of a stored calendar, as this store keeps it; its ID is there once (`seen`). v0.8.22.24: apart from the calendar's own check (its head and the list). */
function validateEntry(rawEntry: unknown, seen: Set<string>): void {
    const e = object(rawEntry); id(e.id);
    if (seen.has(e.id) || (e.kind !== "once" && e.kind !== "recurring") || typeof e.timeZone !== "string") throw new ScheduleError("Invalid schedule entry.", 503);
    seen.add(e.id);
    const parsed = fields(e, e.timeZone);
    if (parsed.scheduledAt !== e.scheduledAt || storedTime(e.createdAt, "createdAt") !== null || storedTime(e.updatedAt, "updatedAt") !== null) throw new ScheduleError("Invalid schedule timestamps.", 503);
    if (e.kind === "once" && (e.recurrence !== undefined || e.nextDate !== undefined || e.previousDate !== undefined)) throw new ScheduleError("Invalid schedule entry.", 503);
    actor(e.createdBy as ScheduleActor); actor(e.updatedBy as ScheduleActor);
}
function validateDocument(raw: unknown, chatId: string): ScheduleDocument {
    const v = object(raw);
    if (v.schema !== 1 || v.chatId !== chatId || !Number.isSafeInteger(v.revision) || Number(v.revision) < 0
        || !Array.isArray(v.entries) || v.entries.length > MAX_SCHEDULE_ENTRIES) throw new ScheduleError("Invalid schedule storage.", 503);
    const seen = new Set<string>();
    for (const rawEntry of v.entries) validateEntry(rawEntry, seen);
    return structuredClone(v) as ScheduleDocument;
}
/** Lazy, per-chat storage. Reads never create files; corruption never becomes an empty calendar. */
export class ChatScheduleStore {
    private readonly root: string;
    constructor(root = path.resolve("data/schedules")) { this.root = root; }
    /** v0.8.13.58: checks a calendar as this store would keep it (Akane Chat's calendar, before an Independent Character keeps it). */
    static validate(document: ScheduleDocument): void { validateDocument(document, document.chatId); }
    private file(chatId: string): string { id(chatId); return path.join(this.root, chatId + ".json"); }
    async load(chatId: string): Promise<ScheduleDocument> {
        const file = this.file(chatId);
        // v0.8.22.24 (R10): through the one entry, with the calendar's own check as its shape; its error names the file
        let stored: ScheduleDocument | null;
        try { stored = storedJson(file, (value) => validateDocument(value, chatId)); }
        catch (error) { throw new ScheduleError("Cannot read schedule storage: " + String(error), 503); }
        return stored === null ? { schema: 1, chatId, revision: 0, entries: [] } : stored;
    }
    async save(document: ScheduleDocument): Promise<void> {
        validateDocument(document, document.chatId);
        const file = this.file(document.chatId), temp = file + "." + randomUUID() + ".tmp";
        await mkdir(this.root, { recursive: true });
        try {
            const handle = await open(temp, "wx", 0o600);
            try { await handle.writeFile(JSON.stringify(document, null, 2) + "\n", "utf8"); await handle.sync(); }
            finally { await handle.close(); }
            await placeWritten(temp, file);
        } catch (error) { await unlink(temp).catch(() => undefined); throw error; }
    }
}
