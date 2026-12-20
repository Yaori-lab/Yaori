import path from "node:path";
import { wallTimeInstant } from "./time-zone.ts";
import type { ScheduleOutcome, SchedulePlan, ScheduleView } from "./chat-schedule-runtime.ts";
import { YAORI_INDEPENDENT_CHARACTER_PROTOCOL } from "./independent-character-handshake.ts";
import type { IndependentCharacterEventEnvelope } from "./independent-character-phase2.ts";
import type { IndependentCharacterPhase3Outbox } from "./independent-character-phase3.ts";
import { ChatScheduleStore, SCHEDULE_REQUEST_MAX_OPERATIONS, type ScheduleDocument, type ScheduleEntry } from "./chat-schedule.ts";
import { reminderForEntry, ScheduleReminderStore, type ReminderDocument, type ScheduleReminder } from "./schedule-reminders.ts";
import { isValidTimeZone } from "./time-zone.ts";
import { getUiTimeZone } from "./config.ts";
import { forgetNoticeFiles, keepNoticeFiles, noticeFilesOfPayload } from "./notice-files.ts"; // v0.8.22.2
import { DELIBERATE_LOOK_CANDIDATES } from "./deliberate-look.ts"; // v0.8.22.2: as many files of a notice are kept as are offered of a chat

const REQUEST_TIMEOUT_MS = 3_000;
const MAX_REMINDERS_PER_CHAT = 128;
const SAFE_TEXT = /^[^\u0000-\u001f\u007f]*$/u;

/**
 * v0.8.13.58: the shared calendar of a chat and the reminders the Character received are its
 * memory, kept where its calendar has always been kept: data/schedules/<chat>.json (the calendar as Akane Chat last
 * told it, same format as Akane Chat's) and data/schedules/reminders/<chat>.json (each reminder and when the Character
 * took it in). Nothing of this is in a copy of the bulletin board any more (data/chat-mirror is gone). Akane Chat stays
 * the authority: the Character only asks for changes (schedule.change.request); its calendar changes when Akane Chat
 * says so (schedule.changed), never earlier.
 */
type Phase6Options = {
    instanceId: string;
    characterId: string;
    token: string;
    baseUrl: string;
    outbox: IndependentCharacterPhase3Outbox;
    chatActive: (chatId: string) => boolean;
    lastCanonicalMessageId: (chatId: string) => Promise<string | undefined>;
    wakeReminder?: (chatId: string) => void | Promise<void>;
    /** data/schedules of the Character folder (tests give another one). */
    scheduleRoot?: string;
};

/**
 * v0.8.15.21: a designed refusal of a schedule change request, not a fault: the plan was made against a schedule
 * revision or a conversation that has moved on since. The Character gets the outcome in its reply context; the log
 * line is a normal one (console.log), not an error.
 */
export class ScheduleChangeNotSent extends Error {
    constructor(message: string) {
        super(message);
        this.name = "ScheduleChangeNotSent";
    }
}

function object(value: unknown, label: string): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object.`);
    return value as Record<string, unknown>;
}

function nonEmptyText(value: unknown, label: string, max = 500): string {
    if (typeof value !== "string" || !value.trim() || value.length > max || !SAFE_TEXT.test(value)) throw new Error(`${label} is invalid.`);
    return value.trim();
}

/** Akane Chat's calendar of a chat (untrusted input): checked like any stored calendar before it is kept. */
function scheduleFromAkaneChat(value: unknown, chatId: string): { document: ScheduleDocument; timeZone: string } {
    const raw = object(value, "Schedule snapshot");
    if (raw.chatId !== undefined && raw.chatId !== chatId) throw new Error("Schedule snapshot chatId does not match the requested chat.");
    if (!Number.isSafeInteger(raw.revision) || Number(raw.revision) < 0) throw new Error("Schedule revision is invalid.");
    const timeZone = nonEmptyText(raw.timeZone, "Schedule timezone", 160);
    if (!isValidTimeZone(timeZone)) throw new Error("Schedule timezone is invalid.");
    if (!Array.isArray(raw.entries)) throw new Error("Schedule entries are invalid.");
    const document = { schema: 1 as const, chatId, revision: Number(raw.revision), entries: structuredClone(raw.entries) as ScheduleEntry[] };
    ChatScheduleStore.validate(document);
    return { document, timeZone };
}

/** v0.8.15.19 (B24): Akane Chat sends `{reminder: {…}}` with every field; no other shape, no filling in from the table. */
function reminderFromPayload(event: IndependentCharacterEventEnvelope): ScheduleReminder {
    const raw = object(event.payload.reminder, "schedule.reminder payload");
    const entryId = nonEmptyText(raw.entryId, "Reminder entryId", 160);
    const date = nonEmptyText(raw.date, "Reminder date", 32);
    const time = nonEmptyText(raw.time, "Reminder time", 16);
    const timeZone = nonEmptyText(raw.timeZone, "Reminder timezone", 160);
    const scheduledAt = nonEmptyText(raw.scheduledAt, "Reminder scheduledAt", 80);
    const summary = nonEmptyText(raw.summary, "Reminder summary", Infinity); // v0.8.23.4.1 (T87): of any length (until then 500)
    if (!isValidTimeZone(timeZone)) throw new Error("Reminder timezone is invalid.");
    const at = wallTimeInstant(date, time, timeZone);
    if (at === null || new Date(at).toISOString() !== scheduledAt) throw new Error("Reminder timestamp is inconsistent.");
    // The same reminder is the same record however often it arrives: its ID is made from what it says.
    return reminderForEntry(event.chatId!, { id: entryId, date, time, timeZone, scheduledAt, summary } as ScheduleEntry);
}

/** v0.8.22.2: the files a schedule.reminder carries (none for a reminder of the calendar); another shape is refused as the reminder's own is. */
function carriedFilesOf(event: IndependentCharacterEventEnvelope) {
    try { return noticeFilesOfPayload(event.payload.attachments); }
    catch (error) { throw Object.assign(new Error(error instanceof Error ? error.message : String(error)), { status: 400, code: "invalid_payload" }); }
}

export class IndependentCharacterPhase6Controller {
    private readonly characterId: string;
    private readonly token: string;
    private readonly baseUrl: string;
    private readonly outbox: IndependentCharacterPhase3Outbox;
    private readonly chatActive: (chatId: string) => boolean;
    private readonly lastCanonicalMessageId: (chatId: string) => Promise<string | undefined>;
    private readonly wakeReminder?: (chatId: string) => void | Promise<void>;
    private readonly schedules: ChatScheduleStore;
    private readonly reminders: ScheduleReminderStore;
    /** Akane Chat's time zone for each chat's calendar, as it said when the calendar was last read (this run). */
    private readonly timeZones = new Map<string, string>();
    private stopped = false;
    private chain: Promise<void> = Promise.resolve();

    constructor(options: Phase6Options) {
        this.characterId = options.characterId;
        this.token = options.token;
        this.baseUrl = options.baseUrl.replace(/\/$/u, "");
        this.outbox = options.outbox;
        this.chatActive = options.chatActive;
        this.lastCanonicalMessageId = options.lastCanonicalMessageId;
        this.wakeReminder = options.wakeReminder;
        const root = options.scheduleRoot ?? path.resolve("data/schedules");
        this.schedules = new ChatScheduleStore(root);
        this.reminders = new ScheduleReminderStore(path.join(root, "reminders"));
    }

    private serial<T>(work: () => Promise<T>): Promise<T> {
        const result = this.chain.then(work, work);
        this.chain = result.then(() => undefined, () => undefined);
        return result;
    }

    /** Nothing to load: the calendar and the reminders are read from the Character's memory when needed. */
    async load(): Promise<void> {}

    /** The calendar to tell the Character. One that cannot be read is not told, and nothing is written here; before a save it is read with schedules.load, whose error stops the save. */
    private async storedSchedule(chatId: string): Promise<ScheduleDocument | null> {
        try { return await this.schedules.load(chatId); }
        catch (error) { console.warn(`[Schedule] the calendar of ${chatId} could not be read: ${String(error)}`); return null; }
    }

    private async getSchedule(chatId: string): Promise<{ document: ScheduleDocument; timeZone: string }> {
        const response = await fetch(`${this.baseUrl}/api/independent-character/v1/chats/${encodeURIComponent(chatId)}/schedule`, {
            method: "GET",
            headers: {
                accept: "application/json",
                authorization: `Bearer ${this.token}`,
                "x-yaori-protocol": YAORI_INDEPENDENT_CHARACTER_PROTOCOL,
            },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) {
            const text = await response.text().catch(() => "");
            throw new Error(`Akane Chat schedule fetch returned HTTP ${response.status}${text ? `: ${text.slice(0, 300)}` : ""}`);
        }
        return scheduleFromAkaneChat(await response.json(), chatId);
    }

    /** Reads the chat's calendar from Akane Chat unless the one remembered is that revision already. */
    async syncSchedule(chatId: string, canonicalRevision?: number): Promise<void> {
        if (this.stopped || !this.chatActive(chatId)) return;
        await this.serial(async () => {
            // v0.8.22.24 (R10): a calendar that cannot be read stops here (its error names the file); it is not written over.
            const current = await this.schedules.load(chatId);
            if (canonicalRevision !== undefined && current.revision === canonicalRevision && this.timeZones.has(chatId)) return;
            const next = await this.getSchedule(chatId);
            if (!this.chatActive(chatId)) return;
            await this.schedules.save(next.document);
            // v0.8.15.144 (ML1431-01): a chat removed while the save was waiting is not remembered again.
            if (this.chatActive(chatId)) this.timeZones.set(chatId, next.timeZone);
        });
    }

    async onChatConnected(chats: readonly { id: string; scheduleRevision?: number }[]): Promise<void> {
        for (const chat of chats) {
            if (this.stopped || !this.chatActive(chat.id)) continue;
            if (chat.scheduleRevision !== undefined) {
                try { await this.syncSchedule(chat.id, chat.scheduleRevision); }
                catch (error) { console.warn(`[IndependentCharacterIF] phase=6-schedule-sync / chat=${chat.id} / status=degraded / ${String(error)}`); }
            }
        }
    }

    /** Wakes the Character for the reminders of these chats it has not taken in yet (after it connected). */
    async wakePendingReminders(chatIds: readonly string[]): Promise<void> {
        for (const chatId of chatIds) {
            if (!this.chatActive(chatId) || !(await this.pendingReminders(this.characterId, chatId)).length) continue;
            void Promise.resolve(this.wakeReminder?.(chatId)).catch((error) => console.error(`[IndependentCharacterIF] schedule.reminder wake failed: ${String(error)}`));
        }
    }

    async applyScheduleChanged(event: IndependentCharacterEventEnvelope): Promise<void> {
        if (!event.chatId || !this.chatActive(event.chatId)) throw Object.assign(new Error("Schedule update references an inactive chat."), { status: 409, code: "chat_not_synced", retryable: true });
        let snapshot: { document: ScheduleDocument; timeZone: string };
        try { snapshot = scheduleFromAkaneChat({ chatId: event.chatId, ...event.payload }, event.chatId); }
        catch (error) { throw Object.assign(new Error(`schedule.changed is invalid: ${error instanceof Error ? error.message : String(error)}`), { status: 400, code: "invalid_payload" }); }
        await this.serial(async () => {
            const current = await this.schedules.load(event.chatId!); // v0.8.22.24 (R10): one that cannot be read is not written over
            // An update delivered late never replaces a newer calendar.
            if (current.revision > snapshot.document.revision) return;
            await this.schedules.save(snapshot.document);
            if (this.chatActive(event.chatId!)) this.timeZones.set(event.chatId!, snapshot.timeZone); // v0.8.15.144 (ML1431-01)
        });
    }

    async applyScheduleChangeRejected(event: IndependentCharacterEventEnvelope): Promise<void> {
        if (!event.chatId || !this.chatActive(event.chatId)) throw Object.assign(new Error("Schedule rejection references an inactive chat."), { status: 409, code: "chat_not_synced", retryable: true });
        const payload = object(event.payload, "schedule.change.rejected payload");
        if (typeof payload.reason !== "string" || !payload.reason) throw new Error("schedule.change.rejected reason is required.");
        if (!Number.isSafeInteger(payload.currentRevision) || Number(payload.currentRevision) < 0) throw new Error("schedule.change.rejected currentRevision is invalid.");
        const currentRevision = Number(payload.currentRevision);
        void this.syncSchedule(event.chatId, currentRevision).catch((error) => console.warn(`[IndependentCharacterIF] schedule rejection resync failed / chat=${event.chatId} / ${String(error)}`));
    }

    async applyScheduleReminder(event: IndependentCharacterEventEnvelope): Promise<void> {
        if (!event.chatId || !this.chatActive(event.chatId)) throw Object.assign(new Error("Schedule reminder references an inactive chat."), { status: 409, code: "chat_not_synced", retryable: true });
        const chatId = event.chatId;
        // v0.8.22.2: a reminder may come with files of the chat that hold what it is about (Yaori's notice of its errors)
        const files = carriedFilesOf(event);
        const pending = await this.serial(async () => {
            const reminder = reminderFromPayload(event);
            const doc = await this.reminders.load(chatId);
            const existing = doc.deliveries.find((item) => item.reminder.id === reminder.id);
            if (existing) {
                // Delivered again: one record. It wakes the Character only while it has not taken it in.
                if (!existing.recipients.includes(this.characterId)) { existing.recipients.push(this.characterId); await this.reminders.save(doc); }
                return !existing.received[this.characterId];
            }
            doc.deliveries.push({ reminder, recipients: [this.characterId], received: {} });
            prune(doc, this.characterId);
            await this.reminders.save(doc);
            return true;
        });
        await keepNoticeFiles(chatId, files, event.occurredAt, DELIBERATE_LOOK_CANDIDATES);
        if (pending) void Promise.resolve(this.wakeReminder?.(chatId)).catch((error) => console.error(`[IndependentCharacterIF] schedule.reminder wake failed: ${String(error)}`));
    }

    async scheduleForChat(chatId: string): Promise<{ document: ScheduleView; timeZone: string } | null> {
        return await this.serial(async () => {
            if (!this.chatActive(chatId)) return null;
            const schedule = await this.storedSchedule(chatId);
            if (!schedule) return null;
            const entries = schedule.entries.map((entry) => ({ id: entry.id, date: entry.date, time: entry.time, timeZone: entry.timeZone, scheduledAt: entry.scheduledAt, summary: entry.summary,
                // v0.8.15.54: a repeating entry's rule and next day travel with it into the prompt (chat-schedule-runtime.ts scheduleContext).
                ...(entry.kind === "recurring" ? { kind: "recurring" as const, recurrence: structuredClone(entry.recurrence), nextDate: entry.nextDate } : {}) }));
            return { document: { chatId, revision: schedule.revision, entries }, timeZone: this.timeZones.get(chatId) ?? getUiTimeZone() };
        });
    }

    async pendingReminders(characterId: string, chatId: string): Promise<ScheduleReminder[]> {
        return await this.serial(async () => {
            if (characterId !== this.characterId || !this.chatActive(chatId)) return [];
            const doc = await this.reminders.load(chatId);
            return doc.deliveries.filter((item) => item.recipients.includes(characterId) && !item.received[characterId])
                .slice(0, 8).map((item) => structuredClone(item.reminder));
        });
    }

    async receiveReminders(characterId: string, chatId: string, reminders: readonly ScheduleReminder[]): Promise<void> {
        await this.serial(async () => {
            if (characterId !== this.characterId || !this.chatActive(chatId)) return;
            const ids = new Set(reminders.map((item) => item.id));
            if (!ids.size) return;
            const doc = await this.reminders.load(chatId);
            const stamp = new Date().toISOString();
            let changed = false;
            for (const item of doc.deliveries) {
                if (ids.has(item.reminder.id) && item.recipients.includes(characterId) && !item.received[characterId]) { item.received[characterId] = stamp; changed = true; }
            }
            if (changed) await this.reminders.save(doc);
        });
    }

    async requestScheduleChange(characterId: string, plan: SchedulePlan): Promise<ScheduleOutcome> {
        try {
            if (characterId !== this.characterId || !this.chatActive(plan.chatId)) throw new Error("Character no longer belongs to this canonical chat.");
            if (plan.operations.length !== SCHEDULE_REQUEST_MAX_OPERATIONS) throw new Error("Canonical schedule requests support exactly one operation per request.");
            const current = await this.scheduleForChat(plan.chatId);
            if (!current) throw new Error("Canonical schedule is unavailable.");
            if (current.document.revision !== plan.expectedRevision) throw new ScheduleChangeNotSent("Canonical schedule revision changed before the request was sent.");
            if (plan.sourceMessageId) {
                const latest = await this.lastCanonicalMessageId(plan.chatId);
                if (latest !== plan.sourceMessageId) throw new ScheduleChangeNotSent("Conversation changed; this proposed edit was not requested.");
            }
            const published = await this.outbox.publishScheduleChangeRequest(plan.chatId, plan.expectedRevision, plan.operations[0] as unknown as Record<string, unknown>);
            return { chatId: plan.chatId, ok: false, pending: true, requestEventId: published.eventId };
        } catch (error) {
            if (error instanceof ScheduleChangeNotSent) console.log(`[Schedule] ${characterId}: change not sent: ${error.message}`);
            else console.error(`[Schedule] ${characterId}: canonical change request failed: ${String(error)}`);
            return { chatId: plan.chatId, ok: false, error: error instanceof Error ? error.message : String(error) };
        }
    }

    /**
     * v0.8.15.140 (ML139-03 of the memory review of v0.8.15.139): a chat that is no longer the Character's lets go of its
     * calendar's time zone (taken again by the next sync if it comes back).
     */
    forgetChat(chatId: string): void { this.timeZones.delete(chatId); forgetNoticeFiles(chatId); }
    stop(): void { this.stopped = true; }
}

/** At most 128 reminders per chat are kept: the oldest the Character already took in go first. */
function prune(doc: ReminderDocument, characterId: string): void {
    while (doc.deliveries.length > MAX_REMINDERS_PER_CHAT) {
        const taken = doc.deliveries.findIndex((item) => Boolean(item.received[characterId]));
        doc.deliveries.splice(taken >= 0 ? taken : 0, 1);
    }
}
