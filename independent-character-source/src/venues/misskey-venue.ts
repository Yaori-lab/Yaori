/**
 * v0.8.15.65: the Character in Misskey. It connects with its own account, remembers the notes
 * of its home timeline and those addressed to it (mentions, replies, quotes) as messages of their threads' chats
 * (venue-threads.ts), and its cognition runs on them as on any chat. v0.8.15.66: it speaks there — an utterance in a
 * thread's chat is posted as a reply in that thread (`publish`): to the newest note addressed to it since it last
 * spoke there, otherwise to the thread's newest note, with that note's visibility. v0.8.15.67: the files attached to
 * notes are read (misskey-attachments.ts: the kinds attachments.ts reads; PDF from v0.8.15.97).
 *
 * Reading: the stream (misskey-stream.ts) while connected; each time the stream is (re)connected, the HTTP API for
 * what may have been missed — the newest notes of the timeline and of the mentions, and when there are more than one
 * page of them, every note newer than the newest the Character remembers (`sinceId`). A note is remembered once
 * however often it arrives. A reply's thread is found through `notes/conversation` (its ancestors, which are
 * remembered too, so a thread the Character joins midway is read from its start).
 */
import type { ExternalSpeechCommitDraft } from "../chat.ts";
import { splitVenueFiles, type VenueFile } from "./venue-files.ts";
import { CHATS } from "../chats.ts";
import { recentMessages } from "../storage.ts";
import type { AttachmentRef, LoadedAttachment } from "../attachments.ts";
import type { ChatId, StoredMessage } from "../types.ts";
import { MisskeyClient, misskeySecretFree, type MisskeyNote, type MisskeyQuoteNotification, type MisskeyUser } from "./misskey-api.ts";
import type { MisskeyVenueConfig } from "./misskey-config.ts";
import { loadMisskeyAttachment } from "./misskey-attachments.ts";
import { isPlainRenote, misskeyHandle, misskeyNoteToStored } from "./misskey-notes.ts";
import { MisskeyStream } from "./misskey-stream.ts";
import { PublishedNotes } from "./published-notes.ts";
import { syntheticNoticeFor, venueWriteAccess, withSyntheticNotice, type VenueWriteAccess } from "./venue-write-policy.ts";
import { registerVenuePrompt, unregisterVenuePrompt } from "./venue-prompt.ts";
import { VenueThreadBook, type VenueThreadNote, type VenueThreadWake } from "./venue-threads.ts";

export const MISSKEY_RETRY_MS = 5_000;
const EXPIRE_INTERVAL_MS = 10 * 60_000;
const PAGE = 100;
const MAX_PAGES = 50;
/** v0.8.15.70: pages of quote notifications per catch-up (100 notifications of every kind each; the API's limit is 30 calls in 30 s). */
const MAX_QUOTE_PAGES = 10;
const MAX_CONVERSATION_HOPS = 10;
const MAX_NOTE_META = 5000;
const MAX_FILE_URLS = 20000;
/** v0.8.15.71 (review finding): the note → thread-root map is bounded like the others; a forgotten note's thread is found again through notes/conversation. */
const MAX_ROOT_OF = 20000;
/**
 * v0.8.15.149 (ML148-01 of the memory leak report of v0.8.15.148): stream notes waiting to be remembered. Past it, the
 * stream's notes are not queued (until 148.1 every one waited, without a bound, while the Character was slow); one
 * catch-up is queued instead, which reads them from the timeline once the waiting ones are remembered: none is lost.
 */
export const MAX_PENDING_STREAM_NOTES = 500;

/** What the Character keeps of a note while it runs, for replying: who wrote it, to whom it is visible, whether it is addressed to the Character. */
type NoteMeta = { userId: string; visibility: MisskeyNote["visibility"]; visibleUserIds: string[]; addressed: boolean };

export type MisskeyVenueWake = VenueThreadWake;

export type MisskeyVenueOptions = {
    config: MisskeyVenueConfig;
    characterId: string;
    /** v0.8.15.169: the Character's type now (the card's `sex`; it can change while running): who may write (venue-write-policy.ts). */
    characterType: () => string | undefined;
    /** Called with every chat that got new messages (cognition is woken there). */
    onFresh: (woken: readonly MisskeyVenueWake[]) => Promise<void>;
    /** v0.8.15.72: called with the threads that stopped being current (the caller lets go of what it holds for them). */
    onExpired?: (chatIds: readonly ChatId[]) => void;
    client?: MisskeyClient;
    webSocketImpl?: typeof WebSocket;
    retryMs?: number;
    log?: Pick<Console, "log" | "warn" | "error">;
    /** Where the venue's own records live (tests); `data/venues` by default. */
    dataRoot?: string;
    /** v0.8.15.149: MAX_PENDING_STREAM_NOTES (tests). */
    maxPendingStreamNotes?: number;
};

export type MisskeyVenueStatus = {
    state: "starting" | "connecting" | "connected" | "disconnected" | "stopped";
    account: string | null;
    lastError: string | null;
    threads: number;
    remembered: number;
    /** v0.8.15.169: whether the Character may write here now, and why not. */
    writes: boolean;
    writeReason: string | null;
    /** v0.8.15.169: the line a Synthetic's notes carry here (null while the Character is no Synthetic). */
    syntheticNotice: string | null;
};

export class MisskeyVenue {
    readonly book: VenueThreadBook;
    private readonly client: MisskeyClient;
    private readonly log: Pick<Console, "log" | "warn" | "error">;
    private readonly retryMs: number;
    private stream: MisskeyStream | null = null;
    private me: MisskeyUser | null = null;
    private maxNoteTextLength = 3000;
    private newest: { id: string; atMs: number } | null = null;
    private readonly rootOf = new Map<string, string>();
    private rememberRoot(noteId: string, rootId: string): void {
        this.rootOf.delete(noteId);
        this.rootOf.set(noteId, rootId);
        while (this.rootOf.size > MAX_ROOT_OF) { const oldest = this.rootOf.keys().next().value; if (oldest === undefined) break; this.rootOf.delete(oldest); }
    }
    private queue: Promise<void> = Promise.resolve();
    private retryTimer: NodeJS.Timeout | null = null;
    private expireTimer: NodeJS.Timeout | null = null;
    private stopped = false;
    private remembered = 0;
    /** v0.8.15.149 (ML148-01): stream notes in the queue, and whether a catch-up already stands in for the ones not queued. */
    private pendingStream = 0;
    private overflowed = false;
    /** v0.8.15.150 (ML149-01): a catch-up is waiting in the queue (not started yet): another request joins it. */
    private catchUpWaiting = false;
    private readonly noteMeta = new Map<string, NoteMeta>();
    /** v0.8.15.67: the URL of each file seen on a note (Misskey gives it with the note; there is no API for another account's file by ID). */
    private readonly fileUrls = new Map<string, string>();
    private readonly published: PublishedNotes;
    private readonly publishing = new Set<Promise<unknown>>();
    private status: MisskeyVenueStatus = { state: "starting", account: null, lastError: null, threads: 0, remembered: 0, writes: false, writeReason: null, syntheticNotice: null }; // the last three are computed in currentStatus()

    private readonly options: MisskeyVenueOptions;
    constructor(options: MisskeyVenueOptions) {
        this.options = options;
        this.client = options.client ?? new MisskeyClient({ origin: options.config.origin, token: options.config.token });
        this.log = options.log ?? console;
        this.retryMs = options.retryMs ?? MISSKEY_RETRY_MS;
        this.book = new VenueThreadBook({ venueId: options.config.venueId, characterId: options.characterId, venueLabel: "Misskey", onExpired: options.onExpired });
        this.published = new PublishedNotes(options.config.venueId, options.dataRoot);
    }

    get host(): string { return new URL(this.options.config.origin).host; }
    /** The server's limit for one note (from `meta`; the default of a Misskey server until read). */
    get noteTextLimit(): number { return this.maxNoteTextLength; }
    /** v0.8.15.169: whether the Character, as it is now, may write on this venue (venue-write-policy.ts). */
    writeAccess(): VenueWriteAccess { return venueWriteAccess(this.options.characterType(), this.options.config.domesticJapan); }
    /** v0.8.15.169: the line appended to every note while the Character is a Synthetic; null otherwise. */
    syntheticNotice(): string | null {
        return this.writeAccess().family === "synthetic" ? syntheticNoticeFor(this.options.config.domesticJapan, this.options.config.syntheticNotice) : null;
    }
    currentStatus(): MisskeyVenueStatus {
        const access = this.writeAccess();
        return { ...this.status, threads: this.book.currentThreads, remembered: this.remembered,
            writes: access.allowed, writeReason: access.allowed ? null : access.reason, syntheticNotice: this.syntheticNotice() };
    }
    isVenueChat(chatId: string): boolean { return this.book.isVenueChat(chatId); }
    /** v0.8.15.66: a thread the Character may speak in now — one of its current chats (CHATS) of this venue. */
    isCurrentChat(chatId: string): boolean { return this.book.isVenueChat(chatId) && Boolean(CHATS[chatId]); }

    /** Loads the threads from the record, then connects; a failed connection is tried again every `retryMs`. */
    async start(): Promise<void> {
        this.published.load();
        const loaded = await this.book.load();
        if (this.stopped) return; // v0.8.15.68 (GPT's finding): stopped while loading — no timer, no connection
        this.newest = loaded.newest ? await this.noteIdOf(loaded.newest) : null;
        // v0.8.15.124 (ML1211-01 of the memory review of v0.8.15.121.1 and 123): stopped while the newest note was
        // looked up ([Disconnect] in the editor) — the expiry timer is not made, or it would keep the stopped venue for good.
        if (this.stopped) return;
        this.log.log(`[Misskey] ${this.host}: threads in the record=${loaded.threads} current=${loaded.current}`);
        this.expireTimer = setInterval(() => { const expired = this.book.expire(); if (expired.length) this.log.log(`[Misskey] ${expired.length} thread(s) no longer current`); }, EXPIRE_INTERVAL_MS);
        this.expireTimer.unref?.();
        await this.connect();
    }

    /**
     * v0.8.15.68 (GPT's finding): the newest remembered message may be the Character's own utterance, kept under its own
     * UUID — not a note ID (`sinceId` with it would be INVALID_PARAM and the whole catch-up would fail). Its posted note
     * is taken from the record of posted notes; failing that, the newest message of the thread that is a note.
     */
    private async noteIdOf(newest: { id: string; chatId: ChatId; atMs: number }): Promise<{ id: string; atMs: number } | null> {
        if (!newest.id.includes("-")) return { id: newest.id, atMs: newest.atMs };
        for (const message of (await recentMessages(newest.chatId)).reverse()) {
            if (!message.id.includes("-")) return { id: message.id, atMs: Date.parse(message.timestamp) || newest.atMs };
            const posted = message.generationId ? this.published.byGeneration(message.generationId)?.noteId : undefined;
            if (posted) return { id: posted, atMs: Date.parse(message.timestamp) || newest.atMs };
        }
        return null;
    }

    stop(): void {
        this.stopped = true;
        this.status = { ...this.status, state: "stopped" };
        if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null; }
        if (this.expireTimer) { clearInterval(this.expireTimer); this.expireTimer = null; }
        this.stream?.stop();
        this.stream = null;
        unregisterVenuePrompt(this.book.prefix);
        this.book.closeTimeline(); // v0.8.15.99
    }

    /** Waits for the notes being remembered right now (tests and shutdown). */
    async idle(): Promise<void> { await this.queue; }

    private async connect(): Promise<void> {
        if (this.stopped) return;
        this.status = { ...this.status, state: "connecting" };
        try {
            this.me = await this.client.me();
            if (this.stopped) return; // v0.8.15.69 (GPT's finding): stopped while the account was being read — meta is not asked
            const meta = await this.client.meta();
            if (this.stopped) return;
            if (Number.isSafeInteger(meta.maxNoteTextLength) && meta.maxNoteTextLength > 0) this.maxNoteTextLength = meta.maxNoteTextLength;
            this.status = { ...this.status, account: misskeyHandle(this.me), lastError: null };
            this.log.log(`[Misskey] ${this.host}: account=${misskeyHandle(this.me)} / server=${meta.name ?? "(unnamed)"} / note text limit=${this.maxNoteTextLength}`);
            registerVenuePrompt(this.book.prefix, { place: `Misskey (${this.host})`, handle: misskeyHandle(this.me), noteTextLimit: this.maxNoteTextLength,
                syntheticNotice: () => this.syntheticNotice() }); // v0.8.15.169: asked when the prompt is built (the type can change)
            // v0.8.15.99 (up to the Character): where it may post a new note of its own, when it wants to.
            // v0.8.15.169: not while it may not write here (nothing could be posted there); it opens on the next connection.
            const access = this.writeAccess();
            if (access.allowed) this.book.openTimeline(`Misskey (${this.host}): my timeline — a new note of my own`);
            this.log.log(`[Misskey] ${this.host}: writes=${access.allowed ? `yes (type ${access.family}${this.options.config.domesticJapan ? ", a service for Japan" : ""})` : `no: ${access.reason}`}${this.syntheticNotice() ? ` / every note ends with "${this.syntheticNotice()}"` : ""}`);
        } catch (error) {
            if (this.stopped) return;
            this.fail(`the account could not be read: ${this.said(error)}`);
            this.scheduleRetry();
            return;
        }
        this.stream = new MisskeyStream(this.client.streamingUrl, {
            onOpen: () => { if (this.stopped) return; this.status = { ...this.status, state: "connected" }; this.requestCatchUp(); },
            onNote: (note) => { if (!this.stopped) this.takeFromStream(note); },
            onClose: (closed) => { if (this.stopped) return; const reason = this.said(closed); this.status = { ...this.status, state: "disconnected", lastError: reason }; this.log.warn(`[Misskey] ${this.host}: stream ${reason}; connecting again in ${this.retryMs / 1000} s`); },
        }, this.options.webSocketImpl, this.retryMs);
        this.stream.start();
    }

    private fail(message: string): void {
        this.status = { ...this.status, state: "disconnected", lastError: message };
        this.log.error(`[ERROR] [Misskey] ${this.host}: ${message}`);
    }

    private scheduleRetry(): void {
        if (this.stopped || this.retryTimer) return;
        this.retryTimer = setTimeout(() => { this.retryTimer = null; void this.connect(); }, this.retryMs);
        this.retryTimer.unref?.();
    }

    /** v0.8.15.149 (ML148-01): a stream note is queued while fewer than the bound wait; past it one catch-up stands in for the rest. */
    private takeFromStream(note: MisskeyNote): void {
        if (this.pendingStream >= (this.options.maxPendingStreamNotes ?? MAX_PENDING_STREAM_NOTES)) {
            if (this.overflowed) return;
            this.overflowed = true;
            this.log.warn(`[Misskey] ${this.host}: ${this.pendingStream} notes are waiting to be remembered; the newer ones are read from the timeline after them`);
            this.requestCatchUp();
            return;
        }
        this.pendingStream += 1;
        this.enqueue(async () => { try { await this.take([note], "stream"); } finally { this.pendingStream -= 1; } });
    }

    /**
     * v0.8.15.150 (ML149-01 of the memory leak report of v0.8.15.149.1): one catch-up waits in the queue at most. A request
     * (a stream opened again, the bound of waiting notes reached) while one waits joins it; once it has started, a new
     * request queues another, so what came after its start is read too. Until 149.1 every reconnect queued its own.
     */
    private requestCatchUp(): void {
        if (this.catchUpWaiting) return;
        this.catchUpWaiting = true;
        this.enqueue(async () => {
            this.catchUpWaiting = false;
            this.overflowed = false;
            await this.catchUp();
        });
    }

    private enqueue(work: () => Promise<void>): void {
        this.queue = this.queue.then(work).catch((error) => { this.log.error(`[ERROR] [Misskey] ${this.host}: ${this.said(error)}`); });
    }

    /** What the stream may have missed: the newest page of the timeline and of the mentions, and everything newer than the newest remembered note when there is more. */
    private async catchUp(): Promise<void> {
        if (this.stopped || !this.me) return;
        try {
            const timeline = await this.fetchNew((options) => this.client.homeTimeline(options));
            const mentions = await this.fetchNew((options) => this.client.mentions(options));
            // v0.8.15.68 (GPT's finding): a quote of the Character's note by someone it does not follow is neither in the
            // timeline nor in notes/mentions; it is a `quote` notification (read without marking it as read).
            let quotes: MisskeyNote[] = [];
            try { quotes = await this.fetchQuotes(); }
            catch (error) { this.log.warn(`[Misskey] ${this.host}: the quotes could not be read (${this.said(error)}); the token may lack read:notifications`); }
            const byId = new Map<string, MisskeyNote>();
            for (const note of [...timeline, ...mentions, ...quotes]) byId.set(note.id, note);
            const notes = [...byId.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
            const before = this.remembered;
            await this.take(notes, "catch-up");
            this.log.log(`[Misskey] ${this.host}: caught up / read=${notes.length} / new=${this.remembered - before} / current threads=${this.book.projection().length}`);
        } catch (error) {
            this.log.warn(`[Misskey] ${this.host}: catching up failed (${this.said(error)}); the stream goes on and the next connection tries again`);
        }
    }

    /**
     * v0.8.15.69 (GPT's finding): the quote notifications, newest first, page by page (`untilId` = the last
     * notification's own ID), until a page is empty, or its oldest notification is not newer than the newest note the
     * Character remembers, or MAX_PAGES. The notifications API keeps the quotes out of `limit` notifications of every
     * kind, so a page may hold one quote with older quotes behind it; "fewer than a page" ends nothing here.
     */
    private async fetchQuotes(): Promise<MisskeyNote[]> {
        const notes = new Map<string, MisskeyNote>();
        const sinceMs = this.newest?.atMs ?? 0;
        let untilId: string | undefined;
        // v0.8.15.70 (review finding): at most MAX_QUOTE_PAGES calls (Misskey allows i/notifications 30 times in 30 s),
        // and a failure part-way keeps the quotes read so far instead of losing them all.
        for (let page = 0; page < MAX_QUOTE_PAGES; page++) {
            let items: MisskeyQuoteNotification[];
            try { items = await this.client.quoteNotifications({ limit: PAGE, ...(untilId ? { untilId } : {}) }); }
            catch (error) {
                if (page === 0) throw error;
                this.log.warn(`[Misskey] ${this.host}: the quote notifications could not be read beyond page ${page} (${this.said(error)}); ${notes.size} quote(s) read so far are kept`);
                break;
            }
            if (!items.length) break;
            for (const item of items) notes.set(item.note.id, item.note); // a note already remembered is refused by the record later
            const oldest = items.at(-1)!;
            if (sinceMs && Date.parse(oldest.createdAt) <= sinceMs) break;
            untilId = oldest.id;
        }
        return [...notes.values()];
    }

    private async fetchNew(fetchPage: (options: { sinceId?: string; limit: number }) => Promise<MisskeyNote[]>): Promise<MisskeyNote[]> {
        const latest = await fetchPage({ limit: PAGE }); // newest first
        const since = this.newest?.id;
        if (!since || latest.length < PAGE || latest.some((note) => note.id === since)) return latest;
        // More than a page may be new: everything after the newest remembered note, oldest first.
        const all = new Map(latest.map((note) => [note.id, note]));
        let sinceId = since;
        for (let page = 0; page < MAX_PAGES; page++) {
            const older = await fetchPage({ sinceId, limit: PAGE });
            for (const note of older) all.set(note.id, note);
            if (older.length < PAGE) break;
            sinceId = older.at(-1)!.id;
        }
        return [...all.values()];
    }

    /** Remembers notes (threads resolved) and wakes cognition in the chats that got something new. */
    private async take(notes: readonly MisskeyNote[], via: string): Promise<void> {
        if (this.stopped || !this.me) return;
        // v0.8.15.68 (GPT's finding): the Character's own note can reach the stream before notes/create has answered,
        // when its ID is not yet in the record of posted notes; such a note waits for the publications in flight.
        if (this.publishing.size && notes.some((note) => note.userId === this.me!.id && !this.published.get(note.id))) await Promise.allSettled([...this.publishing]);
        const threadNotes: VenueThreadNote[] = [];
        for (const note of notes) {
            if (isPlainRenote(note)) continue;
            try { threadNotes.push(...await this.resolveThread(note)); }
            catch (error) { this.log.warn(`[Misskey] ${this.host}: note ${note.id} (${via}) could not be placed in its thread: ${this.said(error)}`); }
        }
        if (!threadNotes.length) return;
        const { appended, woken } = await this.book.remember(threadNotes);
        for (const note of threadNotes) {
            const atMs = Date.parse(note.message.timestamp);
            if (!this.newest || atMs > this.newest.atMs) this.newest = { id: note.message.id, atMs };
        }
        this.remembered += appended;
        if (woken.length) await this.options.onFresh(woken);
    }

    /** The note and, when it replies into a thread the Character has not placed yet, its ancestors (root first). */
    private async resolveThread(note: MisskeyNote): Promise<VenueThreadNote[]> {
        const stored = (item: MisskeyNote, rootId: string): VenueThreadNote => {
            this.noteMetaOf(item);
            return {
                message: this.linkPublished(item, omitChat(misskeyNoteToStored(item, { chatId: "", venueId: this.options.config.venueId, characterId: this.options.characterId, selfUserId: this.me!.id }))),
                rootId, ...(item.id === rootId ? { rootText: [item.cw ?? "", item.text ?? ""].filter(Boolean).join(" ") } : {}),
            };
        };
        if (!note.replyId) { this.rememberRoot(note.id, note.id); return [stored(note, note.id)]; }
        const known = this.rootOf.get(note.replyId) ?? this.rootOf.get(note.id);
        if (known) { this.rememberRoot(note.id, known); return [stored(note, known)]; }
        if (CHATS[this.book.chatIdFor(note.replyId)]) { this.rememberRoot(note.id, note.replyId); return [stored(note, note.replyId)]; }
        // The ancestors, nearest parent first; a deeper thread than one page is followed up to the root.
        const ancestors: MisskeyNote[] = [];
        let from = note.id;
        for (let hop = 0; hop < MAX_CONVERSATION_HOPS; hop++) {
            const page = await this.client.conversation(from);
            ancestors.push(...page);
            const last = page.at(-1);
            if (!last || !last.replyId || page.length < PAGE) break;
            from = last.id;
        }
        const root = ancestors.at(-1);
        // No ancestor can be read (deleted, or not visible to the Character): the parent's ID names the thread.
        const rootId = root && !root.replyId ? root.id : (root?.replyId ?? note.replyId);
        for (const item of ancestors) this.rememberRoot(item.id, rootId);
        this.rememberRoot(note.id, rootId);
        return [...ancestors.reverse().filter((item) => !isPlainRenote(item)).map((item) => stored(item, rootId)), stored(note, rootId)];
    }

    /** Keeps (and returns) what replying needs of a note: its author, its visibility, whether it is addressed to the Character. */
    private noteMetaOf(note: MisskeyNote): NoteMeta {
        const known = this.noteMeta.get(note.id);
        if (known) return known;
        const me = this.me!.id;
        const addressed = note.userId !== me && ((note.mentions ?? []).includes(me) || note.reply?.userId === me || (note.replyId ? this.noteMeta.get(note.replyId)?.userId === me : false) || note.renote?.userId === me);
        const meta: NoteMeta = { userId: note.userId, visibility: note.visibility ?? "public", visibleUserIds: [...(note.visibleUserIds ?? [])], addressed };
        this.rememberMeta(note.id, meta);
        this.noteFileUrls(note);
        return meta;
    }

    /** v0.8.15.72 (review finding): every entry of noteMeta goes through the one bound (its own posted notes went around it). */
    private rememberMeta(noteId: string, meta: NoteMeta): void {
        this.noteMeta.delete(noteId);
        this.noteMeta.set(noteId, meta);
        while (this.noteMeta.size > MAX_NOTE_META) { const oldest = this.noteMeta.keys().next().value; if (oldest === undefined) break; this.noteMeta.delete(oldest); }
    }

    private noteFileUrls(note: MisskeyNote): void {
        for (const file of note.files ?? []) {
            if (!file || typeof file.id !== "string" || typeof file.url !== "string" || !file.url) continue;
            this.fileUrls.delete(file.id);
            this.fileUrls.set(file.id, file.url);
        }
        while (this.fileUrls.size > MAX_FILE_URLS) { const oldest = this.fileUrls.keys().next().value; if (oldest === undefined) break; this.fileUrls.delete(oldest); }
    }

    /**
     * v0.8.15.67: a file attached to a note of one of this venue's threads, read (misskey-attachments.ts). Its URL is
     * the one its note gave; when this process has not seen that note, the note is read again (`notes/show`: the
     * message's ID is the note's).
     */
    async loadAttachment(chatId: string, ref: AttachmentRef): Promise<LoadedAttachment> {
        if (!this.book.isVenueChat(chatId)) throw new Error(`Misskey ${this.host}: ${chatId} is not a thread of this venue.`);
        return await loadMisskeyAttachment(this.options.config.venueId, chatId, ref, {
            serverOrigin: this.options.config.origin, // v0.8.15.82: a file elsewhere only from a public address
            characterId: this.options.characterId, // v0.8.15.97: its AI models read a PDF
            urlOf: async (_chatId, file) => {
                const known = this.fileUrls.get(file.id);
                if (known) return known;
                const message = (await recentMessages(chatId)).find((item) => item.attachments?.some((attachment) => attachment.id === file.id));
                if (!message || message.id.includes("-")) return null;
                this.noteFileUrls(await this.client.show(message.id));
                return this.fileUrls.get(file.id) ?? null;
            },
        });
    }

    /**
     * v0.8.15.66: a note the Character posted (published-notes.ts) comes back with the generation that made it and the
     * text as remembered, so storage.ts links it to the utterance already in the record instead of remembering it twice.
     */
    private linkPublished(note: MisskeyNote, message: Omit<StoredMessage, "chatId">): Omit<StoredMessage, "chatId"> {
        const own = this.published.get(note.id);
        if (!own || message.speakerId !== this.options.characterId) return message;
        const same = (value: string) => value.normalize("NFC").trim();
        // v0.8.15.169: a Synthetic's note carries the appended line; the memory keeps what the Character said (own.content).
        return { ...message, generationId: own.generationId, turnId: own.turnId, processingStartedAt: own.processingStartedAt, ...(same(message.content) === same(own.text ?? own.content) ? { content: own.content } : {}) };
    }

    /**
     * v0.8.15.66: an utterance in a thread's chat is posted as a REPLY in that thread, under the
     * Character's account: to the newest note addressed to the Character since it last spoke there (a mention, a reply
     * to one of its notes, a quote of one), otherwise to the thread's newest note (its own, when it continues itself).
     * The reply has the visibility of the note it answers (a `specified` note's readers plus its author). A text longer
     * than the server allows is not posted (an error: the prompt states the limit; nothing is shortened in silence).
     * The posted note's ID is recorded (published-notes.ts) for its return through the timeline.
     * v0.8.23.47 (R24/T54: publish, 22, by its parts): whether it may post here, its text, whom it answers, its files, the note, then what is remembered.
     */
    async publish(draft: ExternalSpeechCommitDraft): Promise<{ noteId: string; replyToId: string | null }> {
        if (!this.me) throw new Error(`Misskey ${this.host}: not connected; nothing is posted.`);
        this.assertWritable(draft.chatId);
        const onTimeline = this.book.isTimelineChat(draft.chatId); // v0.8.15.99: a new note of its own, not a reply
        const { text, files, notice } = this.noteText(draft.content);
        const { target, meta, visibleUserIds } = await this.audienceOf(draft, onTimeline);
        const fileIds = await this.uploadFiles(files);
        const created = await this.createNote(draft, { text, notice, target, meta, visibleUserIds, fileIds });
        // v0.8.15.99: a note from the timeline starts its own thread (its replies come there).
        this.rememberRoot(created.id, target ? this.rootOf.get(target) ?? draft.chatId.slice(this.book.prefix.length) : created.id);
        this.rememberMeta(created.id, { userId: this.me.id, visibility: meta.visibility, visibleUserIds: visibleUserIds ?? [], addressed: false });
        this.log.log(`[Misskey] ${this.host}: posted note ${created.id} in ${draft.chatId} (${target ? `reply to ${target}` : "a new note on its timeline"}, ${meta.visibility}, ${[...text].length} chars${files.length ? `, files ${files.map((file) => file.name).join(", ")}` : ""})`);
        return { noteId: created.id, replyToId: target };
    }

    /** v0.8.23.47 (R24): an error unless the chat is one of the venue's current threads and the Character may write here. */
    private assertWritable(chatId: string): void {
        if (!this.isCurrentChat(chatId)) throw new Error(`Misskey ${this.host}: ${chatId} is not a current thread of this venue; nothing is posted.`);
        // v0.8.15.169: who may write here, checked where the note is posted.
        const access = this.writeAccess();
        if (!access.allowed) throw new Error(`Misskey ${this.host}: this Character may not write on this venue (${access.reason}); nothing is posted.`);
    }

    /** v0.8.23.47 (R24): the note's text (with a Synthetic's line) and the files of the utterance, or an error when it cannot be posted as it is. */
    private noteText(content: string): { text: string; files: VenueFile[]; notice: string | null } {
        // v0.8.15.98: the files the Character wrote into its utterance are attached (venue-files.ts); the rest is the text.
        const { text: written, files } = splitVenueFiles(content);
        if (!written) throw new Error(`Misskey ${this.host}: the utterance has files but no text; it is not posted.`);
        // v0.8.15.169: a Synthetic's note always ends with the line that says so (the product appends it; the limit counts it).
        const notice = this.syntheticNotice();
        const text = notice ? withSyntheticNotice(written, notice) : written;
        if ([...text].length > this.maxNoteTextLength) throw new Error(`Misskey ${this.host}: the utterance has ${[...text].length} characters${notice ? ` (with the Synthetic's line)` : ""}, more than the server's ${this.maxNoteTextLength}; it is not posted.`);
        return { text, files, notice };
    }

    /** v0.8.23.47 (R24): the note the utterance answers (none on the timeline), its visibility and, for a `specified` one, its readers. */
    private async audienceOf(draft: ExternalSpeechCommitDraft, onTimeline: boolean): Promise<{ target: string | null; meta: NoteMeta; visibleUserIds: string[] | undefined }> {
        const target = onTimeline ? null : await this.replyTarget(draft.chatId, draft.generationId);
        const meta: NoteMeta = target ? await this.metaFor(target) : { userId: this.me!.id, visibility: "public", visibleUserIds: [], addressed: false };
        const visibleUserIds = meta.visibility === "specified" ? [...new Set([meta.userId, ...meta.visibleUserIds])].filter((id) => id !== this.me!.id) : undefined;
        return { target, meta, visibleUserIds };
    }

    /** v0.8.23.47 (R24): the utterance's files uploaded to the drive, their IDs in order (the ones uploaded are removed again when one fails). */
    private async uploadFiles(files: readonly VenueFile[]): Promise<string[]> {
        const fileIds: string[] = [];
        try { for (const file of files) fileIds.push((await this.client.uploadFile(file)).id); }
        catch (error) { await this.dropFiles(fileIds); throw error; }
        return fileIds;
    }

    /** v0.8.23.47 (R24): the note created and recorded as published (published-notes.ts); its drive files are removed again when it fails. */
    private async createNote(draft: ExternalSpeechCommitDraft, parts: { text: string; notice: string | null; target: string | null; meta: NoteMeta; visibleUserIds: string[] | undefined; fileIds: string[] }): Promise<MisskeyNote> {
        const { text, notice, target, meta, visibleUserIds, fileIds } = parts;
        const creating = this.client.createNote({ text, ...(target ? { replyId: target } : {}), visibility: meta.visibility, ...(visibleUserIds ? { visibleUserIds } : {}), ...(fileIds.length ? { fileIds } : {}) })
            .then((note) => { this.published.add({ noteId: note.id, generationId: draft.generationId, turnId: draft.turnId, processingStartedAt: draft.processingStartedAt, content: draft.content, ...(notice ? { text } : {}), postedAt: new Date().toISOString() }); return note; });
        this.publishing.add(creating);
        try { return await creating; }
        catch (error) { await this.dropFiles(fileIds); throw error; }
        finally { this.publishing.delete(creating); }
    }

    /** v0.8.15.98: the drive files of a note that was not posted are removed again (a failure there is only logged). */
    private async dropFiles(fileIds: readonly string[]): Promise<void> {
        for (const fileId of fileIds) {
            try { await this.client.deleteFile(fileId); }
            catch (error) { this.log.error(`[ERROR] [Misskey] ${this.host}: could not remove drive file ${fileId} of a note not posted: ${this.said(error)}`); }
        }
    }

    /** The note a new utterance in the thread answers (see publish). */
    private async replyTarget(chatId: string, generationId: string): Promise<string> {
        // v0.8.15.68 (GPT's finding): chat.ts remembers the utterance before it is published, so the record's last
        // message is the one being posted now; it is left out, or nothing would come "after its last utterance".
        const history = (await recentMessages(chatId)).filter((message) => message.generationId !== generationId);
        let lastOwn = -1;
        for (let index = history.length - 1; index >= 0; index--) if (history[index]!.speakerId === this.options.characterId) { lastOwn = index; break; }
        for (let index = history.length - 1; index > lastOwn; index--) {
            const message = history[index]!;
            if (this.noteMeta.get(message.id)?.addressed) return message.id;
        }
        // The thread's newest note: its own utterances are remembered under their own IDs, so their posted note is
        // looked up (one that was never posted is passed over).
        for (let index = history.length - 1; index >= 0; index--) {
            const message = history[index]!;
            if (message.speakerId !== this.options.characterId) return message.id;
            const posted = message.generationId ? this.published.byGeneration(message.generationId)?.noteId : undefined;
            if (posted) return posted;
            if (!message.id.includes("-")) return message.id; // its own note read from the timeline (posted outside this process)
        }
        return chatId.slice(this.book.prefix.length);
    }

    /** T106: what failed, for the log and the status, without the token or anything shaped like a credential (misskeySecretFree). */
    private said(error: unknown): string {
        return misskeySecretFree(error instanceof Error ? error.message : String(error), this.options.config.token);
    }

    private async metaFor(noteId: string): Promise<NoteMeta> {
        const known = this.noteMeta.get(noteId);
        if (known) return known;
        return this.noteMetaOf(await this.client.show(noteId));
    }
}

function omitChat(message: StoredMessage): Omit<StoredMessage, "chatId"> { const { chatId: _chatId, ...rest } = message; return rest; }
