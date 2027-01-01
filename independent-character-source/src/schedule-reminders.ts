import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, unlink } from "node:fs/promises";
import { storedJson } from "./stored-file.ts";
import path from "node:path";
import { wallTimeInstant } from "./time-zone.ts";
import type { ScheduleEntry } from "./chat-schedule.ts";
import { dataBlock } from "./prompt-trust.ts";
import { placeWritten } from "./durable-file.ts";

export type ScheduleReminder = {
    id: string; chatId: string; entryId: string; scheduledAt: string;
    date: string; time: string; timeZone: string; summary: string;
};
export type ReminderDelivery = { reminder: ScheduleReminder; recipients: string[]; received: Record<string, string> };
export type ReminderDocument = { schema: 1; chatId: string; deliveries: ReminderDelivery[] };
const SAFE_ID = /^[a-zA-Z0-9_-]{1,80}$/;
const HASH = /^[a-f0-9]{64}$/;
function validId(id: unknown): id is string {
    return typeof id === "string" && SAFE_ID.test(id) && !["__proto__", "constructor", "prototype"].includes(id);
}
function requireId(id: string): void { if (!validId(id)) throw new Error("Invalid reminder owner/chat ID."); }
function fingerprint(value: Omit<ScheduleReminder, "id">): string {
    return createHash("sha256").update(JSON.stringify([value.chatId, value.entryId, value.scheduledAt,
        value.date, value.time, value.timeZone, value.summary])).digest("hex");
}
export function reminderForEntry(chatId: string, entry: ScheduleEntry): ScheduleReminder {
    // v0.8.15.54: of a repeating entry, the day of the occurrence (nextDate), as Akane Chat sends it.
    const value = { chatId, entryId: entry.id, scheduledAt: entry.scheduledAt,
        date: entry.kind === "recurring" ? entry.nextDate : entry.date, time: entry.time, timeZone: entry.timeZone, summary: entry.summary };
    return { ...value, id: fingerprint(value) };
}
export function reminderContext(reminders: readonly Pick<ScheduleReminder, "date" | "time" | "timeZone" | "summary">[]): string {
    if (!reminders.length) return "";
    // Delivery time is intentionally absent: the date/time below ALWAYS describes the appointment.
    // v0.8.15.38: a DATA block, covered by the trust rule of the prompt (no TRUST line of its own).
    return "Schedule reminder (system-provided data, NOT a participant utterance):\n"
        + dataBlock("schedule-reminders", JSON.stringify(reminders.map(({ date, time, timeZone, summary }) => ({ date, time, timeZone, summary }))))
        + "\nThese are the scheduled dates/times and summaries, even when delivery is late. Do not replace them with now. "
        + "Do not infer that an action happened or completed. You may speak or remain silent. "
        + "A reminder alone is not permission to create, edit or delete a schedule entry; a repeating entry's next occurrence is already kept by Akane Chat. Respect the originating chat's privacy.";
}
const failStored = (): never => { throw new Error("Invalid schedule-reminder storage; no data was reset."); };
// T54 (v0.8.22.100): `validate` split by role: the document, one reminder, its receipts.
function validDocumentHeader(raw: unknown, chatId: string): raw is ReminderDocument {
    if (!raw || typeof raw !== "object") return false;
    const doc = raw as ReminderDocument;
    return doc.schema === 1 && doc.chatId === chatId && Array.isArray(doc.deliveries) && doc.deliveries.length <= 128;
}
/** The reminder's ID (its fingerprint's form, not seen before in the document) and whose it is. */
function validReminderOwner(r: ScheduleReminder | undefined, chatId: string, ids: ReadonlySet<string>): r is ScheduleReminder {
    return !!r && typeof r.id === "string" && HASH.test(r.id) && !ids.has(r.id) && r.chatId === chatId && validId(r.entryId);
}
/** The appointment's fields and its summary text (not empty, no control characters, of any length: v0.8.23.4.1, T87). */
function validReminderText(r: ScheduleReminder): boolean {
    if (typeof r.date !== "string" || typeof r.time !== "string" || typeof r.timeZone !== "string" || typeof r.scheduledAt !== "string") return false;
    return typeof r.summary === "string" && !!r.summary.trim() && !/[\u0000-\u001f\u007f]/u.test(r.summary);
}
/** One reminder: owner, text, the ID being its fingerprint, and the appointment's time. */
function validReminder(r: ScheduleReminder | undefined, chatId: string, ids: ReadonlySet<string>): boolean {
    if (!validReminderOwner(r, chatId, ids) || !validReminderText(r) || fingerprint(r) !== r.id) return false;
    const at = wallTimeInstant(r.date, r.time, r.timeZone);
    return at !== null && new Date(at).toISOString() === r.scheduledAt;
}
/** Who it is for and who received it when (each receipt by one of the recipients, with a time). */
function validReceipts(item: ReminderDelivery): boolean {
    // v0.8.15.19: the local USER receipts of the removed local reminder service are not read (an error, not ignored).
    if (Object.hasOwn(item, "userRecipient") || Object.hasOwn(item, "userReceivedAt")) return false;
    if (!Array.isArray(item.recipients) || item.recipients.length > 4096 || !item.recipients.every(validId)
        || new Set(item.recipients).size !== item.recipients.length || !item.received || typeof item.received !== "object" || Array.isArray(item.received)) return false;
    return Object.entries(item.received).every(([owner, stamp]) => item.recipients.includes(owner) && typeof stamp === "string" && Number.isFinite(Date.parse(stamp)));
}
function validate(raw: unknown, chatId: string): ReminderDocument {
    if (!validDocumentHeader(raw, chatId)) return failStored();
    const ids = new Set<string>();
    for (const item of raw.deliveries) {
        if (!validReminder(item?.reminder, chatId, ids)) return failStored();
        ids.add(item.reminder.id);
        if (!validReceipts(item)) return failStored();
    }
    return structuredClone(raw);
}
/** Separate, lazy receipt storage: never changes the schedule, its revision, or chat history. */
export class ScheduleReminderStore {
    private readonly root: string;
    constructor(root = path.resolve("data/schedules/reminders")) { this.root = root; }
    private file(chatId: string): string { requireId(chatId); return path.join(this.root, chatId + ".json"); }
    async load(chatId: string): Promise<ReminderDocument> {
        // v0.8.22.24 (R10): through the one entry, with the receipts' own check as its shape; its error names the file
        const stored = storedJson(this.file(chatId), (value) => validate(value, chatId));
        return stored === null ? { schema: 1, chatId, deliveries: [] } : stored;
    }
    async save(doc: ReminderDocument): Promise<void> {
        validate(doc, doc.chatId);
        const file = this.file(doc.chatId), temp = file + "." + randomUUID() + ".tmp";
        await mkdir(this.root, { recursive: true });
        try {
            const handle = await open(temp, "wx", 0o600);
            try { await handle.writeFile(JSON.stringify(doc, null, 2) + "\n", "utf8"); await handle.sync(); }
            finally { await handle.close(); }
            await placeWritten(temp, file);
        } catch (error) { await unlink(temp).catch(() => undefined); throw error; }
    }
}
