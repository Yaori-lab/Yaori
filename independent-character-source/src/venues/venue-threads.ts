/**
 * v0.8.15.65: in a venue outside Akane Chat, each THREAD — a root note and every reply under it —
 * is one chat of the Character: its record is `data/chats/<venueId>-<rootNoteId>.jsonl` (indexed with the others), its
 * title is the start of the root note, and the Character's memory treats it as a group (Speech Intent decides there;
 * everyone in it is a participant). A thread is in CHATS — in the Character's view of "its chats" — while its newest
 * note is at most VENUE_THREAD_LIVE_HOURS old; older threads stay in the record and the memory layers (the group
 * participation record keeps them) but are not listed as current chats, so a long-lived account does not carry every
 * thread it ever read into every decision. A thread a new note arrives in becomes current again.
 *
 * This file knows nothing of Misskey: it is given remembered-message shaped notes with their thread root.
 */
import { CHATS } from "../chats.ts";
import { getGroupHistoryTitle, recordGroupParticipation } from "../config.ts";
import { latestStoredMessage, listStoredChatIds, recentMessages, rememberCanonicalMessage, storedSpeakers } from "../storage.ts";
import type { ChatDefinition, ChatId, ChatParticipant, StoredMessage } from "../types.ts";

/** How long a thread counts as a current chat after its newest note (the same span as the memory's recent window). */
export const VENUE_THREAD_LIVE_HOURS = 36;
const MAX_TITLE = 60;
const ROOT_ID = /^[A-Za-z0-9]{1,30}$/u;
/**
 * v0.8.15.99 (up to the Character): the venue's TIMELINE chat, `<venueId>-_timeline` (the "_" is never in a note ID):
 * a chat where what the Character says is posted as a new note of its own, not as a reply — it starts a thread. It is
 * one of the Character's chats while the venue is connected; Speech Intent may choose it like any other, whenever the
 * Character has something of its own to say there. Its record holds what the Character posted there.
 */
export const VENUE_TIMELINE_SUFFIX = "_timeline";

export { VENUE_CHAT_PREFIXES, isVenueChatId } from "./venue-ids.ts"; // v0.8.15.66: moved to a module without imports

/** A chat with something new: `linked` when the only news is the Character's own note come back (no cognition is due). */
/**
 * A chat with something new. v0.8.15.110 (of the review of v0.8.15.109, inefficiency 1): a `linked` wake carries
 * the chat's recent history (the speech state takes note of it); any other carries only when the newest new note of
 * others was written (`othersAt`, ms; NaN for a time that cannot be read; null when the new notes are all its own) —
 * that is all the 3-minute wait needs, and the history is read once when the thread is thought about. Before, every
 * wake copied the recent history (every message) only to set the wait's timer.
 */
export type VenueThreadWake =
    | { chatId: ChatId; committedId: string; linked: true; history: readonly StoredMessage[] }
    | { chatId: ChatId; committedId: string; linked: false; othersAt: number | null };

export type VenueThreadNote = {
    /** The note as a message of the thread's chat; `chatId` is filled in by the book. */
    message: Omit<StoredMessage, "chatId">;
    /** The thread's root note (the note itself when it starts a thread). */
    rootId: string;
    /** The root note's text when this note is the root (the thread's title comes from it). */
    rootText?: string;
};

export type VenueThreadBookOptions = {
    venueId: string;
    characterId: string;
    /** A short name of the venue for titles and logs, e.g. "Misskey". */
    venueLabel: string;
    /** v0.8.15.72 (review finding): told which threads stopped being current, so that what is held in memory for them (the recent window, the speech state) is let go. */
    onExpired?: (chatIds: readonly ChatId[]) => void;
    now?: () => number;
};

type Thread = { chatId: ChatId; rootId: string; title: string; newestAtMs: number; speakers: Map<string, string> };

export class VenueThreadBook {
    private readonly threads = new Map<ChatId, Thread>();
    /** v0.8.15.125 (ML124-01): counts closeAll(); a load() that began before a close registers nothing after it. */
    private closings = 0;
    private readonly now: () => number;
    private readonly options: VenueThreadBookOptions;
    constructor(options: VenueThreadBookOptions) { this.options = options; this.now = options.now ?? Date.now; }

    get prefix(): string { return `${this.options.venueId}-`; }
    isVenueChat(chatId: string): boolean { return chatId.startsWith(this.prefix); }
    get timelineChatId(): ChatId { return `${this.prefix}${VENUE_TIMELINE_SUFFIX}`; }
    isTimelineChat(chatId: string): boolean { return chatId === this.timelineChatId; }
    private timeline: ChatDefinition | null = null;
    /** v0.8.15.99: the timeline chat becomes one of the Character's chats (when the venue is connected). */
    openTimeline(title: string): void {
        this.timeline = { id: this.timelineChatId, title, kind: "group", participantIds: [this.options.characterId], participants: [] };
        CHATS[this.timeline.id] = this.timeline;
        recordGroupParticipation(this.timeline.id, title, this.options.characterId, true);
    }
    closeTimeline(): void {
        if (!this.timeline) return;
        delete CHATS[this.timeline.id];
        this.timeline = null;
    }
    chatIdFor(rootId: string): ChatId {
        if (!ROOT_ID.test(rootId)) throw new Error(`${this.options.venueLabel}: a note ID of an unexpected shape: ${JSON.stringify(rootId.slice(0, 40))}`);
        return `${this.options.venueId}-${rootId}`;
    }

    /** The threads from the record at startup: each venue chat's last message tells when it was last active. Returns the newest note of the venue (for catching up). */
    async load(): Promise<{ threads: number; current: number; newest: { id: string; chatId: ChatId; atMs: number } | null }> {
        let newest: { id: string; chatId: ChatId; atMs: number } | null = null;
        const generation = this.closings;
        for (const chatId of await listStoredChatIds()) {
            if (this.closings !== generation) break; // v0.8.15.125 (ML124-01): closed while loading — nothing more is read
            const stored = await this.storedThread(chatId);
            if (!stored) continue;
            const { thread, lastId } = stored;
            if (!newest || thread.newestAtMs > newest.atMs) newest = { id: lastId, chatId, atMs: thread.newestAtMs };
            if (!this.isCurrent(thread)) continue;
            await this.addStoredSpeakers(thread);
            // v0.8.15.125 (ML124-01 of the memory review of v0.8.15.124): closed ([Disconnect]) during the reads above —
            // the thread does not come back into the shared CHATS after closeAll() emptied it.
            if (this.closings !== generation) break;
            this.threads.set(chatId, thread);
            CHATS[chatId] = this.definition(thread);
        }
        return { threads: this.threads.size, current: this.projection().length, newest };
    }

    /** 0.9.45.1 (T54, from load): a venue thread in the record, by its last message (null: not a thread, or no message with a time). */
    private async storedThread(chatId: ChatId): Promise<{ thread: Thread; lastId: string } | null> {
        if (!this.isVenueChat(chatId) || this.isTimelineChat(chatId)) return null; // v0.8.15.99: the timeline is not a thread
        const last = await latestStoredMessage(chatId);
        if (!last) return null;
        const atMs = Date.parse(last.timestamp);
        if (!Number.isFinite(atMs)) return null;
        return { lastId: last.id, thread: { chatId, rootId: chatId.slice(this.prefix.length), title: this.titleFromRecord(chatId), newestAtMs: atMs, speakers: new Map() } };
    }

    /** 0.9.45.1 (T54, from load): the people who spoke in a current thread, from its record (not the Character itself). */
    private async addStoredSpeakers(thread: Thread): Promise<void> {
        for (const speaker of await storedSpeakers(thread.chatId)) if (speaker.speakerId !== this.options.characterId) thread.speakers.set(speaker.speakerId, speaker.speakerName ?? speaker.speakerId);
    }

    private titleFromRecord(chatId: ChatId): string {
        return getGroupHistoryTitle(chatId) ?? `${this.options.venueLabel}: ${chatId.slice(this.prefix.length)}`;
    }

    private isCurrent(thread: Thread): boolean { return thread.newestAtMs >= this.now() - VENUE_THREAD_LIVE_HOURS * 3_600_000; }

    private definition(thread: Thread): ChatDefinition {
        const participants: ChatParticipant[] = [...thread.speakers].map(([id, name]) => ({ id, name }));
        return { id: thread.chatId, title: thread.title, kind: "group", participantIds: [this.options.characterId, ...thread.speakers.keys()], participants };
    }

    /** The current threads as chat definitions (for the CHATS projection on a reload). */
    projection(): ChatDefinition[] {
        return [...this.threads.values()].filter((thread) => this.isCurrent(thread)).map((thread) => this.definition(thread))
            .concat(this.timeline ? [this.timeline] : []); // v0.8.15.99
    }
    /** The current threads (the timeline chat is not one). */
    get currentThreads(): number { return [...this.threads.values()].filter((thread) => this.isCurrent(thread)).length; }

    /**
     * v0.8.15.121: the venue disconnected from the character editor: every thread and the timeline chat leave CHATS
     * (their records stay), with the same letting go as an expired thread (onExpired). Returns their chat IDs.
     */
    closeAll(): ChatId[] {
        this.closings += 1; // v0.8.15.125 (ML124-01)
        const closed = [...this.threads.keys()];
        for (const chatId of closed) delete CHATS[chatId];
        this.threads.clear();
        if (this.timeline) closed.push(this.timeline.id);
        this.closeTimeline();
        if (closed.length) this.options.onExpired?.(closed);
        return closed;
    }

    /** Takes the threads whose newest note is now too old out of CHATS (their records stay). Returns their chat IDs. */
    expire(): ChatId[] {
        const expired: ChatId[] = [];
        for (const [chatId, thread] of this.threads) {
            if (this.isCurrent(thread)) continue;
            this.threads.delete(chatId);
            delete CHATS[chatId];
            expired.push(chatId);
        }
        if (expired.length) this.options.onExpired?.(expired);
        return expired;
    }

    /**
     * Remembers notes (in the order given) and returns how many were new and, per chat that got anything new, the ID
     * of its newest new message and its recent history — what cognition is woken with. A note already remembered
     * changes nothing.
     */
    async remember(notes: readonly VenueThreadNote[]): Promise<{ appended: number; woken: VenueThreadWake[] }> {
        const fresh = new Map<ChatId, { committedId: string; linked: boolean }>();
        const othersAt = new Map<ChatId, number>(); // v0.8.15.110: the newest new note of others per chat
        let appended = 0;
        for (const note of notes) {
            const chatId = this.chatIdFor(note.rootId);
            const message: StoredMessage = { ...note.message, chatId };
            const thread = await this.threadFor(chatId, note);
            const result = await rememberCanonicalMessage(message, this.options.characterId);
            const atMs = Date.parse(message.timestamp);
            if (Number.isFinite(atMs) && atMs > thread.newestAtMs) thread.newestAtMs = atMs;
            if (message.speakerId !== this.options.characterId) thread.speakers.set(message.speakerId, message.speakerName ?? message.speakerId);
            // Only a current thread is one of the Character's chats (an old thread read while catching up is memory only).
            if (this.isCurrent(thread)) CHATS[chatId] = this.definition(thread);
            if (result.appended) {
                appended++; fresh.set(chatId, { committedId: result.message.id, linked: false });
                if (message.speakerId !== this.options.characterId) {
                    const before = othersAt.get(chatId);
                    othersAt.set(chatId, before === undefined || !(atMs <= before) ? atMs : before); // NaN (unreadable) wins: wait the full time
                }
            }
            // v0.8.15.70 (review finding): its own note coming back is linked to the utterance it already remembers. That
            // is reported as `linked`, and the caller only lets the speech state take note of it (no cognition, no
            // model): the utterance was recognized when it was made, and the same note comes back again at every
            // catch-up — after a restart as well, which an in-memory "seen" set (v0.8.15.69) could not tell.
            else if (result.matchedLocalUtterance && !fresh.has(chatId)) fresh.set(chatId, { committedId: result.message.id, linked: true });
        }
        const woken: VenueThreadWake[] = [];
        for (const [chatId, { committedId, linked }] of fresh) {
            woken.push(linked ? { chatId, committedId, linked: true, history: await recentMessages(chatId) } : { chatId, committedId, linked: false, othersAt: othersAt.get(chatId) ?? null });
        }
        return { appended, woken };
    }

    /** The thread of a chat; one not held (new, or no longer current) is opened with what its record already has. */
    private async threadFor(chatId: ChatId, note: VenueThreadNote): Promise<Thread> {
        let thread = this.threads.get(chatId);
        const rootTitle = note.rootText !== undefined && note.message.id === note.rootId ? this.title(note.rootText) : undefined;
        if (!thread) {
            const last = await latestStoredMessage(chatId);
            const newestAtMs = last ? Date.parse(last.timestamp) : 0;
            thread = { chatId, rootId: note.rootId, title: rootTitle ?? this.titleFromRecord(chatId), newestAtMs: Number.isFinite(newestAtMs) ? newestAtMs : 0, speakers: new Map() };
            if (last) for (const speaker of await storedSpeakers(chatId)) if (speaker.speakerId !== this.options.characterId) thread.speakers.set(speaker.speakerId, speaker.speakerName ?? speaker.speakerId);
            this.threads.set(chatId, thread);
        } else if (rootTitle && thread.title !== rootTitle) thread.title = rootTitle;
        // The Character's own record of the groups it took part in (memory keeps a thread after it stops being current).
        recordGroupParticipation(chatId, thread.title, this.options.characterId, true);
        return thread;
    }

    private title(rootText: string): string {
        const text = rootText.replace(/\s+/gu, " ").trim();
        const body = text ? (text.length > MAX_TITLE ? `${text.slice(0, MAX_TITLE - 1)}…` : text) : "(no text)";
        return `${this.options.venueLabel}: ${body}`;
    }
}
