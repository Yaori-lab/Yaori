import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, unlink } from "node:fs/promises";
import path from "node:path";
import { storedJson, storedObject } from "./stored-file.ts";
import { wallTimeInstant } from "./time-zone.ts";
import { MAX_SCHEDULE_ENTRIES, type ScheduleDocument, type ScheduleEntry } from "./chat-schedule.ts";
import { placeWritten } from "./durable-file.ts";

export type ScheduleReminder = { id: string; chatId: string; entryId: string; scheduledAt: string; date: string; time: string; timeZone: string; summary: string };
export const SCHEDULE_REMINDER_LEAD_MS = 180_000;
/** v0.8.15.58: a chat's reminder record holds at most this many deliveries (v0.8.15.54: two per repeating entry), and a receipt may name as many. */
export const MAX_RECEIVED_IDS = MAX_SCHEDULE_ENTRIES * 2;
/**
 * v0.8.15.33: each USER member receives a reminder by itself (receivedBy: USER ID -> when). One USER's receipt does not
 * mark it received for the others. The file is schema 2; a schema 1 file (one receipt for the whole chat) is an error.
 */
type ReminderDelivery = { reminder: ScheduleReminder; userRecipient: true; receivedBy: Record<string, string> };
const DELIVERY_FIELDS = ["reminder", "userRecipient", "receivedBy"];
type ReminderDocument = { schema: 2; chatId: string; deliveries: ReminderDelivery[] };
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/u, HASH = /^[a-f0-9]{64}$/u;
function requireId(id: string): void { if (!SAFE_ID.test(id)) throw new Error("Invalid reminder chat ID."); }
function fingerprint(value: Omit<ScheduleReminder, "id">): string { return createHash("sha256").update(JSON.stringify([value.chatId, value.entryId, value.scheduledAt, value.date, value.time, value.timeZone, value.summary])).digest("hex"); }
/** The reminder of an entry's occurrence: of a repeating entry, the next one (its `nextDate`); of a one-time entry, its day. */
export function reminderForEntry(chatId: string, entry: ScheduleEntry): ScheduleReminder { return reminderForOccurrence(chatId, entry, entry.kind === "recurring" ? entry.nextDate : entry.date, entry.scheduledAt); }
function reminderForOccurrence(chatId: string, entry: ScheduleEntry, date: string, scheduledAt: string): ScheduleReminder { const value = { chatId, entryId: entry.id, scheduledAt, date, time: entry.time, timeZone: entry.timeZone, summary: entry.summary }; return { ...value, id: fingerprint(value) }; }
/**
 * v0.8.15.54: the reminders an entry can have now: its next occurrence and, for a repeating entry, the occurrence that
 * has just passed (`previousDate`; Akane Chat moved the entry on, but whoever has not received that reminder still does).
 */
export function remindersForEntry(chatId: string, entry: ScheduleEntry): ScheduleReminder[] {
    const list = [reminderForEntry(chatId, entry)];
    if (entry.kind === "recurring" && entry.previousDate !== undefined) {
        const at = wallTimeInstant(entry.previousDate, entry.time, entry.timeZone);
        if (at !== null) list.unshift(reminderForOccurrence(chatId, entry, entry.previousDate, new Date(at).toISOString()));
    }
    return list;
}
/** One stored delivery: its reminder is the one its fields make (its id is their fingerprint), at its own wall time. */
function deliveryReminderValid(item: ReminderDelivery, chatId: string, seen: Set<string>): boolean {
    const r = item?.reminder;
    if (!r || !HASH.test(r.id) || seen.has(r.id) || r.chatId !== chatId || !SAFE_ID.test(r.entryId) || typeof r.summary !== "string") return false;
    if (fingerprint(r) !== r.id || item.userRecipient !== true || Object.keys(item).some((key) => !DELIVERY_FIELDS.includes(key))) return false;
    const at = wallTimeInstant(r.date, r.time, r.timeZone);
    return at !== null && new Date(at).toISOString() === r.scheduledAt;
}
/** Who received a delivery and when: an object of user ids to times. */
function receiptsValid(receivedBy: unknown): boolean {
    if (!receivedBy || typeof receivedBy !== "object" || Array.isArray(receivedBy)) return false;
    return Object.entries(receivedBy).every(([userId, at]) => SAFE_ID.test(userId) && typeof at === "string" && Number.isFinite(Date.parse(at)));
}
function validate(raw: unknown, chatId: string): ReminderDocument {
    if (!raw || typeof raw !== "object") throw new Error("Invalid schedule-reminder storage.");
    const doc = raw as ReminderDocument;
    if (doc.schema !== 2 || doc.chatId !== chatId || !Array.isArray(doc.deliveries) || doc.deliveries.length > MAX_RECEIVED_IDS) throw new Error("Invalid schedule-reminder storage.");
    const seen = new Set<string>();
    for (const item of doc.deliveries) {
        if (!deliveryReminderValid(item, chatId, seen)) throw new Error("Invalid schedule-reminder storage.");
        if (!receiptsValid(item.receivedBy)) throw new Error("Invalid schedule-reminder receipt.");
        seen.add(item.reminder.id);
    }
    return structuredClone(doc);
}
class ScheduleReminderStore {
    private readonly root: string;
    constructor(root = path.resolve("data/schedules/reminders")) { this.root = root; }
    private file(chatId: string): string { requireId(chatId); return path.join(this.root, chatId + ".json"); }
    /** v0.8.20.13 (R10): read through the one entry; no file is a chat without deliveries, and a file that cannot be read or has another shape is an error that names it. */
    async load(chatId: string): Promise<ReminderDocument> { return storedJson(this.file(chatId), (value) => validate(storedObject(value), chatId)) ?? { schema: 2, chatId, deliveries: [] }; }
    async save(doc: ReminderDocument): Promise<void> { validate(doc, doc.chatId); const file = this.file(doc.chatId), temp = file + "." + randomUUID() + ".tmp"; await mkdir(this.root, { recursive: true }); try { const handle = await open(temp, "wx", 0o600); try { await handle.writeFile(JSON.stringify(doc, null, 2) + "\n", "utf8"); await handle.sync(); } finally { await handle.close(); } await placeWritten(temp, file); } catch (error) { await unlink(temp).catch(() => undefined); throw error; } }
}
export type ReminderHooks = { schedules: { list: (chatId: string) => Promise<ScheduleDocument> }; userPresent: (chatId: string) => boolean; userChanged?: (chatId: string) => void; now?: () => number };
export class ScheduleReminderService {
    private readonly store = new ScheduleReminderStore(); private readonly chains = new Map<string, Promise<unknown>>();
    private readonly hooks: ReminderHooks;
    constructor(hooks: ReminderHooks) { this.hooks = hooks; }
    private serial<T>(chatId: string, work: () => Promise<T>): Promise<T> { requireId(chatId); const next = (this.chains.get(chatId) ?? Promise.resolve()).catch(() => undefined).then(work); this.chains.set(chatId, next); void next.finally(() => { if (this.chains.get(chatId) === next) this.chains.delete(chatId); }).catch(() => undefined); return next; }
    private async reconcile(chatId: string): Promise<ReminderDocument> {
        const board = await this.hooks.schedules.list(chatId), original = await this.store.load(chatId), old = new Map(original.deliveries.map((item) => [item.reminder.id, item])), now = this.hooks.now?.() ?? Date.now();
        const doc: ReminderDocument = { schema: 2, chatId, deliveries: board.entries.flatMap((entry) => remindersForEntry(chatId, entry)).map((reminder): ReminderDelivery | null => {
            const existing = old.get(reminder.id);
            if (existing) return this.hooks.userPresent(chatId) ? { reminder, userRecipient: true as const, receivedBy: { ...existing.receivedBy } } : null;
            return Date.parse(reminder.scheduledAt) - SCHEDULE_REMINDER_LEAD_MS <= now && this.hooks.userPresent(chatId) ? { reminder, userRecipient: true as const, receivedBy: {} } : null;
        }).filter((item): item is ReminderDelivery => item !== null) };
        if (JSON.stringify(original) !== JSON.stringify(doc)) { await this.store.save(doc); this.hooks.userChanged?.(chatId); }
        return doc;
    }
    /** The reminders due that this USER has not received yet. */
    async pendingUser(chatId: string, userId: string): Promise<ScheduleReminder[]> { if (!SAFE_ID.test(userId)) throw new Error("Invalid USER ID."); return this.serial(chatId, async () => { if (!this.hooks.userPresent(chatId)) return []; const doc = await this.reconcile(chatId), now = this.hooks.now?.() ?? Date.now(); return doc.deliveries.filter((item) => !Object.hasOwn(item.receivedBy, userId) && Date.parse(item.reminder.scheduledAt) - SCHEDULE_REMINDER_LEAD_MS <= now).map((item) => ({ ...item.reminder })); }); }
    /**
     * This USER received these reminders; the other USER members still receive them. v0.8.15.58: the IDs are bounded by
     * what a chat can hold (MAX_RECEIVED_IDS = the storage bound, two per repeating entry); the screen sends every pending
     * reminder's ID at once, and the bound of 128 that stayed from v0.8.15.33 refused 129 or more.
     */
    async receivedUser(chatId: string, userId: string, ids: readonly string[]): Promise<void> { if (!SAFE_ID.test(userId)) throw new Error("Invalid USER ID."); if (!Array.isArray(ids) || ids.length > MAX_RECEIVED_IDS || ids.some((id) => !HASH.test(id))) throw new Error("Invalid schedule reminder IDs."); return this.serial(chatId, async () => { if (!this.hooks.userPresent(chatId)) return; const doc = await this.reconcile(chatId), selected = new Set(ids), at = new Date(this.hooks.now?.() ?? Date.now()).toISOString(); let changed = false; for (const item of doc.deliveries) if (!Object.hasOwn(item.receivedBy, userId) && selected.has(item.reminder.id)) { item.receivedBy[userId] = at; changed = true; } if (changed) { await this.store.save(doc); this.hooks.userChanged?.(chatId); } }); }
    async drain(): Promise<void> { await Promise.allSettled([...this.chains.values()]); }
}
