import { mkdir, open, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { storedJson, storedObject, storedTime } from "./stored-file.ts";
import { isValidTimeZone, wallTimeInstant, zonedDateString, zonedParts } from "./time-zone.ts";
import { addDays, firstOccurrenceDate, isCalendarDate, isOccurrence, nextOccurrenceDate, parseRecurrence, RECURRENCE_LOOKAHEAD_DAYS, type ScheduleRecurrence } from "../public/schedule-recurrence.js";
import { placeWritten } from "./durable-file.ts";

export const MAX_SCHEDULE_ENTRIES = 128;
const WALL_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;
/** v0.8.15.19 (B17): a stored editor is a USER or a Character, as when it is written (and as the Character requires). */
export type StoredScheduleActor = ScheduleActor;
export type ScheduleActor = { kind: "user" | "character"; id: string; name: string };
/**
 * v0.8.15.54: an entry is one-time ("once") or repeating ("recurring"). A repeating entry keeps its
 * start day in `date`, how it repeats in `recurrence` (schedule-recurrence.js), the day of its next occurrence in
 * `nextDate` (its `scheduledAt` is that occurrence) and, once an occurrence has passed, that day in `previousDate`.
 * Akane Chat moves `nextDate` forward when an occurrence has passed (ChatScheduleService.advanceDue); a Character only
 * reads these fields. After its last occurrence the entry stays as it is, like a one-time entry whose time has passed.
 */
export type ScheduleEntryBase = {
    id: string; date: string; time: string; timeZone: string;
    scheduledAt: string; summary: string; createdAt: string; updatedAt: string;
    createdBy: StoredScheduleActor; updatedBy: StoredScheduleActor;
};
export type OnceScheduleEntry = ScheduleEntryBase & { kind: "once" };
export type RecurringScheduleEntry = ScheduleEntryBase & { kind: "recurring"; recurrence: ScheduleRecurrence; nextDate: string; previousDate?: string };
export type ScheduleEntry = OnceScheduleEntry | RecurringScheduleEntry;
export type ScheduleDocument = { schema: 1; chatId: string; revision: number; entries: ScheduleEntry[] };
/** `recurrence: null` on an update turns a repeating entry into a one-time one (on its `date`). */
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
function storedActor(value: unknown): StoredScheduleActor {
    const v = object(value); id(v.id);
    if ((v.kind !== "user" && v.kind !== "character") || typeof v.name !== "string" || !v.name.trim() || v.name.length > 200) throw new ScheduleError("Invalid stored editor (kind must be user or character).");
    return { kind: v.kind, id: v.id, name: v.name };
}
function actor(value: ScheduleActor): ScheduleActor {
    id(value?.id);
    if ((value.kind !== "user" && value.kind !== "character") || typeof value.name !== "string" || !value.name.trim()) throw new ScheduleError("Invalid editor.");
    return { kind: value.kind, id: value.id, name: value.name };
}
function recurrenceOf(value: unknown): ScheduleRecurrence {
    try { return parseRecurrence(value); } catch (error) { throw new ScheduleError(error instanceof Error ? error.message : String(error)); }
}
type EntryFields = Pick<OnceScheduleEntry, "kind" | "date" | "time" | "timeZone" | "scheduledAt" | "summary">
    | Pick<RecurringScheduleEntry, "kind" | "date" | "time" | "timeZone" | "scheduledAt" | "summary" | "recurrence" | "nextDate" | "previousDate">;
/** The common fields of an entry (date is the day of a one-time entry, the start day of a repeating one). */
function commonFields(value: Record<string, unknown>, defaultZone: string): { date: string; time: string; timeZone: string; summary: string } {
    const date = value.date, time = value.time, zone = value.timeZone ?? defaultZone;
    if (typeof date !== "string" || typeof time !== "string" || typeof zone !== "string") throw new ScheduleError("Specify date, time and timezone.");
    // A repeating entry's start day only needs to be a day (the time is checked on each occurrence: occurrenceInstant).
    const valid = value.kind === "recurring" ? isCalendarDate(date) && WALL_TIME.test(time) && isValidTimeZone(zone) : wallTimeInstant(date, time, zone) !== null;
    if (!valid) throw new ScheduleError("Invalid date/time or timezone; nonexistent local times are not accepted.");
    if (typeof value.summary !== "string" || !value.summary.trim() || /[\u0000-\u001f\u007f]/u.test(value.summary)) throw new ScheduleError("Summary must be one nonempty line.");
    return { date, time, timeZone: zone, summary: value.summary.trim() };
}
/**
 * The instant of an occurrence of a repeating entry: the first occurrence on or after `notBefore` whose local time exists
 * (a day the clocks skip the time, at a daylight-saving change, is left out). Null when the rule has none.
 */
function occurrenceInstant(rule: ScheduleRecurrence, start: string, time: string, timeZone: string, notBefore: string): { date: string; at: number } | null {
    let date = firstOccurrenceDate(rule, start, notBefore);
    for (let guard = 0; date !== null && guard <= RECURRENCE_LOOKAHEAD_DAYS; guard++) {
        const at = wallTimeInstant(date, time, timeZone);
        if (at !== null) return { date, at };
        date = nextOccurrenceDate(rule, start, date);
    }
    return null;
}
/** The occurrence a repeating entry waits for from `now` on: the first whose instant is not yet past. */
function upcomingOccurrence(rule: ScheduleRecurrence, start: string, time: string, timeZone: string, now: number): { date: string; at: number } | null {
    // From the day before "today" in the entry's zone: an occurrence earlier today whose time has passed is skipped below.
    let found = occurrenceInstant(rule, start, time, timeZone, addDays(zonedDateString(zonedParts(new Date(now), timeZone)), -1));
    for (let guard = 0; found !== null && found.at < now && guard <= RECURRENCE_LOOKAHEAD_DAYS; guard++) found = occurrenceInstant(rule, start, time, timeZone, addDays(found.date, 1));
    return found !== null && found.at >= now ? found : null;
}
/** The fields of a new or changed entry as they are stored. `now` places a repeating entry's next occurrence. */
function fields(value: Record<string, unknown>, defaultZone: string, now: number): EntryFields {
    const recurring = value.kind === "recurring" || (value.kind === undefined && value.recurrence !== undefined && value.recurrence !== null);
    if (value.kind !== undefined && value.kind !== "once" && value.kind !== "recurring") throw new ScheduleError("kind must be once or recurring.");
    if (!recurring) {
        if (value.recurrence !== undefined && value.recurrence !== null) throw new ScheduleError("A one-time entry has no recurrence.");
        const common = commonFields({ ...value, kind: "once" }, defaultZone);
        return { kind: "once", ...common, scheduledAt: new Date(wallTimeInstant(common.date, common.time, common.timeZone)!).toISOString() };
    }
    return repeatingFields(value, defaultZone, now);
}
/** 0.9 (T54): a repeating entry's fields, with the next occurrence from `now`. */
function repeatingFields(value: Record<string, unknown>, defaultZone: string, now: number): EntryFields {
    if (value.recurrence === undefined || value.recurrence === null) throw new ScheduleError("A repeating entry needs a recurrence.");
    const common = commonFields({ ...value, kind: "recurring" }, defaultZone), recurrence = recurrenceOf(value.recurrence);
    if (recurrence.until !== undefined && recurrence.until < common.date) throw new ScheduleError("recurrence.until is before the start date.");
    const next = upcomingOccurrence(recurrence, common.date, common.time, common.timeZone, now);
    if (next === null) throw new ScheduleError("The recurrence has no occurrence from now on.");
    return { kind: "recurring", ...common, recurrence, nextDate: next.date, scheduledAt: new Date(next.at).toISOString() };
}
/**
 * v0.8.22.7 (R10): a stored rule has its interval (a request may leave it out and means 1; what is stored always says it, so a
 * rule without it is not one this program wrote, and was read as "every 1").
 */
function storedRecurrenceOf(value: unknown): ScheduleRecurrence {
    if (value !== null && typeof value === "object" && (value as { interval?: unknown }).interval === undefined) throw new ScheduleError("Invalid schedule entry (a stored recurrence has its interval).", 503);
    return recurrenceOf(value);
}
/** A stored repeating entry as it was saved (its nextDate is kept; the time of its occurrence must be the one stored). */
function storedRecurringFields(e: Record<string, unknown>): EntryFields {
    const common = commonFields({ ...e, kind: "recurring" }, e.timeZone as string), recurrence = storedRecurrenceOf(e.recurrence);
    if (typeof e.nextDate !== "string" || !isOccurrence(recurrence, common.date, e.nextDate)) throw new ScheduleError("Invalid schedule entry.", 503);
    const at = wallTimeInstant(e.nextDate, common.time, common.timeZone);
    if (at === null) throw new ScheduleError("Invalid schedule entry.", 503);
    if (e.previousDate !== undefined && (typeof e.previousDate !== "string" || !isOccurrence(recurrence, common.date, e.previousDate) || e.previousDate >= e.nextDate)) throw new ScheduleError("Invalid schedule entry.", 503);
    return { kind: "recurring", ...common, recurrence, nextDate: e.nextDate, scheduledAt: new Date(at).toISOString(), ...(e.previousDate !== undefined ? { previousDate: e.previousDate } : {}) };
}
const ENTRY_FIELDS = ["op", "id", "date", "time", "timeZone", "summary", "kind", "recurrence"];
/** T278: the operations of one change, applied together (all or none); as many as the calendar holds entries (a list of events the person gave is one change). */
export function parseScheduleOperations(value: unknown): ScheduleOperation[] {
    if (!Array.isArray(value) || value.length < 1 || value.length > MAX_SCHEDULE_ENTRIES) throw new ScheduleError(`Use between one and ${MAX_SCHEDULE_ENTRIES} schedule operations.`);
    return value.map((raw) => {
        const v = object(raw);
        checkOperationTarget(v);
        if (v.op !== "delete") checkOperationFields(v);
        return { ...v } as ScheduleOperation;
    });
}
/** v0.8.23.62 (R24: the operations' check, 21, by its parts): the kind of an operation, its fields allowed and its ID. */
function checkOperationTarget(v: Record<string, unknown>): void {
    if (v.op !== "create" && v.op !== "update" && v.op !== "delete") throw new ScheduleError("Invalid schedule operation.");
    const allowed = v.op === "delete" ? ["op", "id"] : ENTRY_FIELDS;
    if (Object.keys(v).some((key) => !allowed.includes(key))) throw new ScheduleError("Unknown schedule field; editor overrides are not supported.");
    if (v.op === "create") { if (v.id !== undefined) throw new ScheduleError("A new entry cannot supply an ID."); }
    else id(v.id);
}
/** The fields of a create or an update. */
function checkOperationFields(v: Record<string, unknown>): void {
    if (v.kind !== undefined && v.kind !== "once" && v.kind !== "recurring") throw new ScheduleError("kind must be once or recurring.");
    for (const key of ["date", "time", "timeZone", "summary"]) if (v[key] !== undefined && typeof v[key] !== "string") throw new ScheduleError("Invalid " + key + ".");
    if (v.recurrence !== undefined && v.recurrence !== null) recurrenceOf(v.recurrence);
    if (v.op === "create" && v.recurrence === null) throw new ScheduleError("recurrence must be an object or absent on create.");
    if (v.op === "update" && !["date", "time", "timeZone", "summary", "recurrence"].some((key) => Object.hasOwn(v, key))) throw new ScheduleError("An update needs changed fields.");
}
/**
 * One stored entry as it was saved: its kind and zone; its day and time, with the times it was made and changed (v0.8.22.7: times
 * written as text, the entry's `storedTime`; a number passed when its text could be read as a time); nothing of a repeating
 * entry in a one-time one; who made and who changed it.
 */
function checkStoredEntry(e: Record<string, unknown>): void {
    if ((e.kind !== "once" && e.kind !== "recurring") || typeof e.timeZone !== "string") throw new ScheduleError("Invalid schedule entry.", 503);
    const parsed = e.kind === "once" ? fields(e, e.timeZone, 0) : storedRecurringFields(e);
    if (parsed.scheduledAt !== e.scheduledAt || storedTime(e.createdAt, "createdAt") !== null || storedTime(e.updatedAt, "updatedAt") !== null) throw new ScheduleError("Invalid schedule timestamps.", 503);
    if (e.kind === "once" && (e.recurrence !== undefined || e.nextDate !== undefined || e.previousDate !== undefined)) throw new ScheduleError("Invalid schedule entry.", 503);
    storedActor(e.createdBy); storedActor(e.updatedBy);
}
/** A chat's stored schedule: the file's outside, each entry's ID once, each entry (checkStoredEntry). */
function validateDocument(raw: unknown, chatId: string): ScheduleDocument {
    const v = object(raw);
    if (v.schema !== 1 || v.chatId !== chatId || !Number.isSafeInteger(v.revision) || Number(v.revision) < 0
        || !Array.isArray(v.entries) || v.entries.length > MAX_SCHEDULE_ENTRIES) throw new ScheduleError("Invalid schedule storage.", 503);
    const seen = new Set<string>();
    for (const rawEntry of v.entries) {
        const e = object(rawEntry); id(e.id);
        if (seen.has(e.id)) throw new ScheduleError("Invalid schedule entry.", 503);
        seen.add(e.id);
        checkStoredEntry(e);
    }
    return structuredClone(v) as ScheduleDocument;
}
/** Lazy, per-chat storage. Reads never create files; corruption never becomes an empty calendar. */
export class ChatScheduleStore {
    private readonly root: string;
    constructor(root = path.resolve("data/schedules")) { this.root = root; }
    private file(chatId: string): string { id(chatId); return path.join(this.root, chatId + ".json"); }
    async load(chatId: string): Promise<ScheduleDocument> {
        const file = this.file(chatId);
        try {
            // v0.8.20.13 (R10): the one entry; null only when there is no file, and a file of another shape is an error that names it
            return storedJson(file, (value) => validateDocument(storedObject(value), chatId)) ?? { schema: 1, chatId, revision: 0, entries: [] };
        } catch (error) {
            throw new ScheduleError("Cannot read schedule storage: " + String(error), 503);
        }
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
export type ScheduleHooks = {
    chatExists: (chatId: string) => boolean;
    canEdit: (chatId: string, editor: ScheduleActor) => boolean;
    timeZone: (chatId: string) => string;
    store?: Pick<ChatScheduleStore, "load" | "save">;
    changed?: (chatId: string, revision: number) => void;
    now?: () => number;
};
/** Shared-space schedule storage. Revision checks prevent lost edits. */
export class ChatScheduleService {
    private readonly hooks: ScheduleHooks;
    private readonly store: Pick<ChatScheduleStore, "load" | "save">;
    private readonly chains = new Map<string, Promise<unknown>>();
    constructor(hooks: ScheduleHooks) { this.hooks = hooks; this.store = hooks.store ?? new ChatScheduleStore(); }
    private serialized<T>(chatId: string, operation: () => Promise<T>): Promise<T> {
        id(chatId);
        const current = (this.chains.get(chatId) ?? Promise.resolve()).catch(() => undefined).then(operation);
        this.chains.set(chatId, current);
        void current.finally(() => { if (this.chains.get(chatId) === current) this.chains.delete(chatId); }).catch(() => undefined);
        return current;
    }
    private check(chatId: string): void { if (!this.hooks.chatExists(chatId)) throw new ScheduleError("Chat not found.", 404); }
    private now(): number { return this.hooks.now?.() ?? Date.now(); }
    async list(chatId: string): Promise<ScheduleDocument> {
        return this.serialized(chatId, async () => { this.check(chatId); return validateDocument(await this.store.load(chatId), chatId); });
    }
    async change(chatId: string, expectedRevision: unknown, input: unknown, editor: ScheduleActor): Promise<ScheduleDocument> {
        const operations = parseScheduleOperations(input), by = actor(editor);
        if (!Number.isSafeInteger(expectedRevision) || Number(expectedRevision) < 0) throw new ScheduleError("expectedRevision is required.");
        return this.serialized(chatId, async () => {
            this.check(chatId);
            if (!this.hooks.canEdit(chatId, by)) throw new ScheduleError("Editor is not a current chat participant.", 403);
            const doc = validateDocument(await this.store.load(chatId), chatId);
            if (doc.revision !== expectedRevision) throw new ScheduleError("The schedule changed. Reload before editing.", 409);
            const now = this.now(), draft = structuredClone(doc), stamp = new Date(now).toISOString();
            for (const op of operations) {
                if (op.op === "create") {
                    if (draft.entries.length >= MAX_SCHEDULE_ENTRIES) throw new ScheduleError("This chat already has 128 schedule entries.");
                    draft.entries.push({ ...fields(op as unknown as Record<string, unknown>, this.hooks.timeZone(chatId), now), id: randomUUID(),
                        createdAt: stamp, updatedAt: stamp, createdBy: { ...by }, updatedBy: { ...by } } as ScheduleEntry);
                } else {
                    const index = draft.entries.findIndex((e) => e.id === op.id);
                    if (index < 0) throw new ScheduleError("Schedule entry not found in this chat.", 404);
                    if (op.op === "delete") draft.entries.splice(index, 1);
                    else {
                        // The changed entry is placed again from now (a repeating one gets its next occurrence from now on).
                        const old = draft.entries[index]!, { kind: _kind, nextDate: _next, previousDate: _previous, recurrence: oldRecurrence, ...rest } = old as RecurringScheduleEntry;
                        const merged: Record<string, unknown> = { ...rest, ...(oldRecurrence ? { recurrence: oldRecurrence } : {}), ...op };
                        if (merged.recurrence === null) delete merged.recurrence;
                        draft.entries[index] = { ...rest, ...fields(merged, old.timeZone, now), updatedAt: stamp, updatedBy: { ...by } } as ScheduleEntry;
                    }
                }
            }
            // A participant removed while an asynchronous read was pending cannot commit.
            this.check(chatId);
            if (!this.hooks.canEdit(chatId, by)) throw new ScheduleError("Editor is no longer a chat participant.", 403);
            draft.revision++;
            draft.entries.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt) || a.id.localeCompare(b.id));
            await this.store.save(draft);
            try { this.hooks.changed?.(chatId, draft.revision); } catch (error) { console.error("[Schedule] refresh signal failed: " + String(error)); }
            return structuredClone(draft);
        });
    }
    /**
     * v0.8.15.54: moves every repeating entry whose occurrence has passed (its `scheduledAt` is not after `now`) to its
     * next occurrence after `now`; the passed one becomes `previousDate`. An entry without a later occurrence is left as
     * it is. Returns the document and whether it changed (then the revision went up and `changed` was signalled). Not an
     * edit by anyone: `updatedBy` and `updatedAt` stay. Called by the reminder scan (independent-character-interface.ts).
     */
    async advanceDue(chatId: string): Promise<{ document: ScheduleDocument; advanced: RecurringScheduleEntry[] }> {
        return this.serialized(chatId, async () => {
            this.check(chatId);
            const doc = validateDocument(await this.store.load(chatId), chatId), now = this.now(), advanced: RecurringScheduleEntry[] = [];
            for (const [index, entry] of doc.entries.entries()) {
                if (entry.kind !== "recurring" || Date.parse(entry.scheduledAt) > now) continue;
                const next = upcomingOccurrence(entry.recurrence, entry.date, entry.time, entry.timeZone, now + 1);
                if (next === null) continue;
                const moved: RecurringScheduleEntry = { ...entry, previousDate: entry.nextDate, nextDate: next.date, scheduledAt: new Date(next.at).toISOString() };
                doc.entries[index] = moved; advanced.push(moved);
            }
            if (!advanced.length) return { document: doc, advanced };
            doc.revision++;
            doc.entries.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt) || a.id.localeCompare(b.id));
            await this.store.save(doc);
            try { this.hooks.changed?.(chatId, doc.revision); } catch (error) { console.error("[Schedule] refresh signal failed: " + String(error)); }
            return { document: structuredClone(doc), advanced };
        });
    }
    async drain(): Promise<void> { await Promise.allSettled([...this.chains.values()]); }
}
