import { existsSync } from "node:fs";
import { mkdir, open, readdir } from "node:fs/promises";
import { editFor, loadChatEdits } from "./chat-edits.ts";
import { endsInCutOffLine } from "./durable-file.ts";
import {
    catchUpChatIndex, closeAllChatIndexes, createChatIndex, indexedByteCount, indexedLinesAfter, indexedLinesBetween, indexedMessageById, indexedMessagesAfter, indexedMessagesByGeneration,
    indexedMessagesByTurn, indexedSpeakers, indexedTail, lineEntry, noteAppendedLines, openChatIndex, readIndexedLine, readIndexedLines, rebuildAllChatIndexes, rebuildChatIndex, type IndexedLine,
} from "./chat-index.ts";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { isUserMessage } from "./message-kind.ts";
import type { AttachmentRef, CharacterId, ChatId, SpeakerId, StoredMessage, UserId } from "./types.ts";
import { getUiTimeZone, knownUserIdentities } from "./config.ts";
import { formatPromptTimestamp, formatZonedTimestampFromIso } from "./time-zone.ts";
import { CHARACTERS, currentInputParticipant, getUser, recordedPersonaOf, userDisplayName } from "./character.ts"; // T132: recordedPersonaOf
import { parseRecordLine, wholeRecordLine } from "./record-line.ts"; // v0.8.22.32
import { storedText } from "./stored-file.ts";
import { promptField, promptRecord, promptTrustBoundary, recordsBlock } from "./prompt-trust.ts";

import { recallWordingForChat } from "./recall-language.ts";

const DATA_DIR = path.resolve("data/chats");
/** v0.8.15.48: where the chat records and their indexes are (for the readers that use the index, chat-index.ts). */
export function chatRecordDir(): string { return DATA_DIR; }

const appendChains = new Map<string, Promise<void>>();

/**
 * v0.8.15.48: the index of each chat record is a SQLite file next to it (chat-index.ts). The
 * in-process index of v0.8.13.x, rebuilt from the whole file whenever its size changed, is gone: a duplicate check
 * looks the line up in the index and reads that line alone.
 */
/** The stored message at an indexed line (what the readers would have parsed there). */
function storedMessageAt(chatId: ChatId, line: IndexedLine): StoredMessage {
    return wholeRecordLine<StoredMessage>(readIndexedLine(DATA_DIR, chatId, line), `${chatFile(chatId)}@${line.offset}`); // v0.8.22.32: the one parse of a record's line (it was a JSON.parse whose error did not say the file)
}

/** Earliest stored record (file order) that is the same local utterance, as the former full scan returned. */
function findLocalUtterance(incoming: StoredMessage, localCharacterId: CharacterId): StoredMessage | undefined {
    const seen = new Set<number>();
    const candidates = [
        ...(incoming.generationId ? indexedMessagesByGeneration(DATA_DIR, incoming.chatId, incoming.generationId) : []),
        ...(incoming.turnId && incoming.processingStartedAt ? indexedMessagesByTurn(DATA_DIR, incoming.chatId, incoming.turnId, incoming.processingStartedAt) : []),
    ].filter((line) => !seen.has(line.rowid) && seen.add(line.rowid)).sort((a, b) => a.offset - b.offset);
    for (const line of candidates) {
        const existing = storedMessageAt(incoming.chatId, line);
        if (sameLocalUtterance(existing, incoming, localCharacterId)) return existing;
    }
    return undefined;
}

/**
 * Appends one line to the chat's record and indexes it. The index is made with the record (its first line); a record
 * that exists without its index is an error (chat-index.ts: the migration tool makes the indexes of earlier data), and
 * nothing is written to it.
 */
async function appendJsonlRecord(
    chatId: ChatId,
    serialized: string,
    alreadyPresent?: () => Promise<boolean>,
): Promise<boolean> {
    const filePath = chatFile(chatId);
    let appended = false;
    const previous = appendChains.get(filePath) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(async () => {
        // v0.8.15.49: the index is caught up here, inside the append queue (and at startup), never by a read; before the
        // duplicate check, so that it sees every line the record holds.
        if (existsSync(filePath)) catchUpChatIndex(DATA_DIR, chatId); // caught up, or an error before anything is written
        if (alreadyPresent && await alreadyPresent()) return;
        if (!existsSync(filePath)) createChatIndex(DATA_DIR, chatId);
        const handle = await open(filePath, "a+");
        let offset: number;
        const lines: Array<{ text: string; offset: number }> = [];
        try {
            const info = await handle.stat();
            offset = info.size;
            if (endsInCutOffLine(filePath)) {
                // The unfinished last line becomes complete with this newline: it is indexed with the new line.
                const from = indexedByteCount(DATA_DIR, chatId);
                const tail = Buffer.alloc(info.size - from);
                await handle.read(tail, 0, tail.length, from);
                lines.push({ text: tail.toString("utf8"), offset: from });
                // v0.8.22.33 (R10): before anything is written. A last line that ends as a record ends and is not one
                // (cut inside it) is an error of stored data; with the line break it would be a broken line for good.
                lineEntry(lines[0].text, `${filePath}@${from}`);
                await handle.write("\n", null, "utf8");
                offset += 1;
                console.warn(`[Storage] JSONL boundary repair: added missing trailing newline before append: ${filePath}`);
            }
            await handle.write(`${serialized}\n`, null, "utf8");
            // v0.8.13.8.4: on the disk before it returns (a power cut cannot take it back); a clock occurrence is so before
            // its receipt is saved.
            await handle.sync();
            appended = true;
        } finally {
            await handle.close();
        }
        lines.push({ text: serialized, offset });
        noteAppendedLines(DATA_DIR, chatId, lines);
        for (const line of lines) noteRecentLine(chatId, line.text); // v0.8.15.50: the memory window follows the record
    });

    appendChains.set(filePath, current);
    try {
        await current;
        return appended;
    } finally {
        if (appendChains.get(filePath) === current) appendChains.delete(filePath);
    }
}



type ConversationActivityListener = (timestamp: string) => void;
const conversationActivityListeners = new Set<ConversationActivityListener>();

export function onConversationActivity(listener: ConversationActivityListener): () => void {
    conversationActivityListeners.add(listener);
    return () => conversationActivityListeners.delete(listener);
}

function notifyConversationActivity(timestamp: string): void {
    for (const listener of conversationActivityListeners) {
        try { listener(timestamp); } catch (error) {
            console.warn(`[Storage] conversation activity listener failed: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
}

export async function listStoredChatIds(): Promise<ChatId[]> {
    await ensureDataDir();
    // v0.8.22.39 (R10): the folder was made just above; one that cannot be listed is an error (it was "no chats").
    return (await readdir(DATA_DIR))
        .filter((name) => name.endsWith(".jsonl"))
        .map((name) => name.slice(0, -6))
        .filter(Boolean)
        .sort() as ChatId[];
}

/**
 * v0.8.15.48: opens every chat index once at startup (catching each up with its record: v0.8.15.49, this and the append
 * are the only places that register lines). v0.8.15.53: a chat whose record has no index, or an
 * index that cannot be used (an earlier schema, a record replaced or rewritten behind the index), is reported as
 * [ERROR] and its index is rebuilt from the record before the Character starts (until v0.8.15.52 it was only reported,
 * and the chat stayed unusable until the migration tool). v0.8.15.57: a rebuild that fails is
 * reported as [ERROR] too, and the chats whose rebuild failed are returned; the Character then stops (server.ts) instead
 * of running with a record it cannot read or write (until v0.8.15.56 it went on, with that chat unusable).
 * v0.8.15.60: the index is one file for every chat. When that file is missing (the data of
 * v0.8.15.59 or earlier, whose per-chat index files are not converted) or of another schema, it is reported as [ERROR]
 * and made whole from every record (rebuildAllChatIndexes, which also removes the old per-chat files); when that fails
 * the Character stops. Then each chat is checked as before.
 */
export async function checkStoredChatIndexes(): Promise<ChatId[]> {
    const failed: ChatId[] = [];
    const chatIds = await listStoredChatIds();
    if (chatIds.length > 0) {
        let whole: string | null = null;
        try { openChatIndex(DATA_DIR); }
        catch (error) { whole = error instanceof Error ? error.message : String(error); }
        if (whole !== null) {
            console.error(`[ERROR] [Startup] chat index: ${whole}; the index is made from every record.`);
            try { const made = rebuildAllChatIndexes(DATA_DIR); recentWindows.clear(); console.log(`[Startup] chat index: made from the records of ${made.length} chat(s).`); }
            catch (error) { console.error(`[ERROR] [Startup] chat index: the index could not be made: ${error instanceof Error ? error.message : String(error)}`); return [...chatIds]; }
        }
    }
    for (const chatId of chatIds) {
        try { catchUpChatIndex(DATA_DIR, chatId); continue; }
        catch (error) { console.error(`[ERROR] [Startup] chat ${chatId}: ${error instanceof Error ? error.message : String(error)}; the index is rebuilt from the record.`); }
        try { rebuildChatIndex(DATA_DIR, chatId); catchUpChatIndex(DATA_DIR, chatId); recentWindows.delete(chatId); console.log(`[Startup] chat ${chatId}: the index was rebuilt from the record.`); }
        catch (error) { console.error(`[ERROR] [Startup] chat ${chatId}: the index could not be rebuilt: ${error instanceof Error ? error.message : String(error)}`); failed.push(chatId); }
    }
    return failed;
}
/** Closes the open chat indexes (at shutdown). */
export function closeStoredChatIndexes(): void { closeAllChatIndexes(); }

/**
 * When the last message of any chat was said. v0.8.22.39 (R10, R13): by the index, as every other reader of "the last
 * message" (latestStoredMessage). It read the end of each record itself (up to 1 MB), passed over every line it could not
 * read without a word, and took a folder that could not be listed for "no message yet".
 */
export async function findLatestStoredMessageTimestamp(): Promise<string | null> {
    let latest: string | null = null;
    let latestMillis = Number.NEGATIVE_INFINITY;
    for (const chatId of await listStoredChatIds()) {
        const timestamp = (await latestStoredMessage(chatId))?.timestamp;
        if (!timestamp) continue;
        const millis = new Date(timestamp).getTime();
        if (Number.isFinite(millis) && millis > latestMillis) {
            latest = timestamp;
            latestMillis = millis;
        }
    }
    return latest;
}

export function formatTimestampLocal(isoTimestamp: string): string {
    return formatZonedTimestampFromIso(isoTimestamp, getUiTimeZone());
}

/** v0.8.15.36: a record time in a speaking prompt, in the application time zone (time-zone.ts formatPromptTimestamp). */
export function formatPromptTimestampLocal(isoTimestamp: string): string {
    return formatPromptTimestamp(isoTimestamp, getUiTimeZone());
}

async function ensureDataDir(): Promise<void> {
    await mkdir(DATA_DIR, { recursive: true });
}

function chatFile(chatId: ChatId): string {
    return path.join(DATA_DIR, `${chatId}.jsonl`);
}

/**
 * v0.8.13.57: one file per chat holds everything the Character keeps of it, in order:
 * - a line without "record": a chat message (what was said, as remembered);
 * - {"record":"edit", ...}: an edit of the Character's Complete Memory made in Heaven's Door (chat-edits.ts);
 * - {"record":"unspoken", ...}: the Character's own decision not to speak (speech-restraint.ts), never a message.
 * loadMessages returns the messages only; loadChatRecords the other records.
 */
export type ChatFileRecord = { record: string } & Record<string, unknown>;
export function isChatFileRecord(value: unknown): value is ChatFileRecord {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value) && typeof (value as { record?: unknown }).record === "string";
}

export async function loadMessages(chatId: ChatId): Promise<StoredMessage[]> {
    return (await loadChatFile(chatId)).filter((item): item is StoredMessage => !isChatFileRecord(item));
}
/** v0.8.13.57: the non-message records of a chat (one kind, or all), in file order. */
export async function loadChatRecords(chatId: ChatId, kind?: string): Promise<ChatFileRecord[]> {
    return (await loadChatFile(chatId)).filter((item): item is ChatFileRecord => isChatFileRecord(item) && (!kind || item.record === kind));
}
type ChatLine = StoredMessage | ChatFileRecord;
const copyLine = <T extends object>(line: T): T => ({ ...line });

/** One line of a chat record, parsed as every reader parses it (record-line.ts; null: a torn line, skipped with a warning). */
function parseChatLine(line: string, source: string): ChatLine | null {
    const record = parseRecordLine<StoredMessage>(line, source);
    // v0.8.15.19 (B1): a USER row carries its userId. One that says speakerId "user" without it is reported and is
    // not counted as the USER's (no guess); old rows are fixed by a tool.
    if (record && (record as { speakerId?: unknown }).speakerId === "user" && typeof record.userId !== "string") {
        console.error(`[Storage] a USER row without userId (not counted as a USER message): ${source} id=${String(record.id)}`);
    }
    return record;
}

/**
 * v0.8.13.57: every line of a chat file, messages and records, in file order: the whole record, read from the disk.
 * v0.8.15.50: used only where the whole record is the subject (the start after an edit in Heaven's Door, the tests); what the Character looks
 * at while it runs comes from its memory (recentLines) or from the index (linesBetween). The parse cache of
 * v0.8.13.58 (parsedChatFiles) is gone with the whole reads.
 */
export async function loadChatFile(chatId: ChatId): Promise<ChatLine[]> {
    await ensureDataDir();
    const filePath = chatFile(chatId);
    const text = storedText(filePath); // v0.8.22.39 (R10): through the one entry; no lines only when there is no record
    if (text === null) return [];
    const messages: ChatLine[] = [];
    const lines = text.split("\n");
    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        if (!line.trim()) continue;
        const parsed = parseChatLine(line, `${filePath}:${index + 1}`);
        if (parsed) messages.push(parsed);
    }
    return messages;
}

/**
 * v0.8.15.50 (everything is done in memory; storage access is minimal): what the Character
 * looks at at every utterance is in memory. For each chat, the recent part of its record (the last RECENT_HOURS of
 * lines, and never fewer than RECENT_MIN_LINES: what the live conversation, Speech Intent, the recent experiences and the
 * catch-up with the board need) is read once, by the index, the first time the chat is looked at after the start, and
 * from then on the Character's own appends keep it (the Character is the only writer of its record while it runs;
 * Heaven's Door writes only while it is a book, and the start reads afresh). Callers get their own copies of the lines.
 */
export const RECENT_HOURS = 36;
export const RECENT_MIN_LINES = 256;
const recentWindows = new Map<ChatId, ChatLine[]>();
const lineTime = (line: ChatLine): string => String((line as { timestamp?: unknown }).timestamp ?? (line as { at?: unknown }).at ?? (line as { editedAt?: unknown }).editedAt ?? "");

/** v0.8.15.72 (review finding): lets go of a chat's recent window (a venue's thread that stopped being current); it is read again at the next look. */
export function forgetRecentWindow(chatId: ChatId): boolean { return recentWindows.delete(chatId); }

async function recentWindow(chatId: ChatId): Promise<ChatLine[]> {
    const cached = recentWindows.get(chatId);
    if (cached) return cached;
    const filePath = chatFile(chatId);
    const window: ChatLine[] = [];
    if (existsSync(filePath)) {
        const since = new Date(Date.now() - RECENT_HOURS * 3_600_000).toISOString();
        const seen = new Set<number>();
        const lines = [...indexedTail(DATA_DIR, chatId, RECENT_MIN_LINES), ...indexedLinesBetween(DATA_DIR, chatId, since, "9999-12-31T23:59:59.999Z")]
            .filter((line) => !seen.has(line.rowid) && seen.add(line.rowid)).sort((a, b) => a.offset - b.offset);
        window.push(...parsedIndexedLines(chatId, lines));
    }
    recentWindows.set(chatId, window);
    return window;
}
/** The lines the index names, read from the chat's record and parsed as every reader parses them (a torn line is skipped). 0.9.9.1.3: one place for the readers by the index. */
function parsedIndexedLines(chatId: ChatId, lines: readonly IndexedLine[]): ChatLine[] {
    const filePath = chatFile(chatId), texts = readIndexedLines(DATA_DIR, chatId, lines), out: ChatLine[] = [];
    lines.forEach((line, position) => { const parsed = parseChatLine(texts[position]!, `${filePath}@${line.offset}`); if (parsed) out.push(parsed); });
    return out;
}
/** Called inside the append queue, right after a line was written and indexed. */
function noteRecentLine(chatId: ChatId, serialized: string): void {
    const window = recentWindows.get(chatId);
    if (!window) return; // read from the index at the next look
    const parsed = parseChatLine(serialized, `${chatFile(chatId)}@append`);
    if (!parsed) return;
    window.push(parsed);
    const cutoff = new Date(Date.now() - RECENT_HOURS * 3_600_000).toISOString();
    while (window.length > RECENT_MIN_LINES && lineTime(window[0]!) < cutoff) window.shift();
}
/**
 * v0.8.15.84 (SA-02 of the review of v0.8.15.74): the lines of a chat from `since` on, read by the index and
 * not kept — for a chat that is no longer one of the Character's (a group it was in, a venue's past thread) that the
 * Recent Episodic Memory still looks at. Before, recentLines read it into a recent window that stayed (it was let go only
 * when the thread expired, and this read made it again), with at least 256 lines even when all were old.
 */
export async function linesSinceUnkept(chatId: ChatId, since: string): Promise<ChatLine[]> {
    const cached = recentWindows.get(chatId);
    if (cached) return cached.filter((line) => lineTime(line) >= since).map(copyLine);
    const filePath = chatFile(chatId);
    if (!existsSync(filePath)) return [];
    return parsedIndexedLines(chatId, indexedLinesBetween(DATA_DIR, chatId, since, "9999-12-31T23:59:59.999Z").sort((a, b) => a.offset - b.offset));
}
/** The recent lines of a chat (messages and records, record order; see recentWindow). */
export async function recentLines(chatId: ChatId): Promise<ChatLine[]> { return (await recentWindow(chatId)).map(copyLine); }
/** The recent messages of a chat (record order). */
export async function recentMessages(chatId: ChatId): Promise<StoredMessage[]> {
    return (await recentWindow(chatId)).filter((item): item is StoredMessage => !isChatFileRecord(item)).map(copyLine);
}
/**
 * 0.9.9.1.3 (T219): the lines of some kinds added to a chat's record after a byte offset (-1: from its start), by the index, with the
 * offset of the last one (the offset given when none): the record only grows while the program runs, so a reader that keeps this
 * offset reads only what was added since.
 */
export async function linesAfter(chatId: ChatId, offset: number, kinds: readonly string[]): Promise<{ lines: ChatLine[]; offset: number }> {
    await ensureDataDir();
    const filePath = chatFile(chatId);
    if (!existsSync(filePath)) return { lines: [], offset };
    const found = indexedLinesAfter(DATA_DIR, chatId, offset, kinds);
    return { lines: parsedIndexedLines(chatId, found), offset: found.at(-1)?.offset ?? offset };
}
/** The lines of a chat within a time range (ISO 8601, inclusive), by the index: all kinds, or some. */
export async function linesBetween(chatId: ChatId, from: string, to: string, kinds?: readonly string[]): Promise<ChatLine[]> {
    await ensureDataDir();
    const filePath = chatFile(chatId);
    if (!existsSync(filePath)) return [];
    return parsedIndexedLines(chatId, indexedLinesBetween(DATA_DIR, chatId, from, to, kinds));
}
export async function messagesBetween(chatId: ChatId, from: string, to: string): Promise<StoredMessage[]> {
    return (await linesBetween(chatId, from, to, ["message"])).filter((item): item is StoredMessage => !isChatFileRecord(item));
}
/** v0.8.15.65: the last message of a chat's record, by the index (none when the chat has no record or no message). */
export async function latestStoredMessage(chatId: ChatId): Promise<StoredMessage | undefined> {
    await ensureDataDir();
    if (!existsSync(chatFile(chatId))) return undefined;
    const line = indexedTail(DATA_DIR, chatId, 1, ["message"]).at(-1);
    return line ? storedMessageAt(chatId, line) : undefined;
}
/** The speakers of a chat's messages (each ID with the name of its latest message), by the index (v0.8.15.50: the people remembered at start). */
export async function storedSpeakers(chatId: ChatId): Promise<Array<{ speakerId: string; userId: string | null; speakerName: string | null }>> {
    await ensureDataDir();
    if (!existsSync(chatFile(chatId))) return [];
    return indexedSpeakers(DATA_DIR, chatId);
}
/**
 * The messages with these IDs (by the index; the ones not in the record are left out), in record order (v0.8.15.52: in
 * v0.8.15.50-51 they came in the order of the IDs, so a re-extraction after an edit in Heaven's Door could get a
 * conversation out of order; GPT's finding).
 */
export async function messagesById(chatId: ChatId, ids: Iterable<string>): Promise<StoredMessage[]> {
    await ensureDataDir();
    if (!existsSync(chatFile(chatId))) return [];
    const lines: IndexedLine[] = [];
    for (const id of new Set(ids)) { const line = indexedMessageById(DATA_DIR, chatId, id); if (line) lines.push(line); }
    lines.sort((a, b) => a.offset - b.offset);
    return lines.map((line) => storedMessageAt(chatId, line));
}

/**
 * T209 (A92-04: the night's look at an expectation read every message after its reply, however many, to use the first few): the
 * message with this ID and up to `count` messages after it in the record, by the index (null: no such message in the record).
 */
export async function messageAndFollowing(chatId: ChatId, id: string, count: number): Promise<{ message: StoredMessage; following: StoredMessage[] } | null> {
    await ensureDataDir();
    if (!existsSync(chatFile(chatId))) return null;
    const line = indexedMessageById(DATA_DIR, chatId, id);
    if (!line) return null;
    return { message: storedMessageAt(chatId, line), following: indexedMessagesAfter(DATA_DIR, chatId, line.offset, count).map((next) => storedMessageAt(chatId, next)) };
}

/** v0.8.13.57: appends a non-message record to the chat's file (after the messages already in it). */
export async function appendChatRecord(chatId: ChatId, record: ChatFileRecord): Promise<void> {
    await ensureDataDir();
    await appendJsonlRecord(chatId, JSON.stringify(record));
}
export type AppendMessageOptions = {
    userId?: UserId;
    speakerName?: string;
    userBirthDate?: string;
    userSex?: "male" | "female" | "diverse";
    attachments?: readonly AttachmentRef[];
    processingStartedAt?: string;
    turnId?: string;
    generationId?: string;
    selectorRunId?: string;
    speechIntentId?: string;
    modelId?: string;
    /** T132: the persona whose record it is (named, even as undefined: that one; not named: the persona in front, recordedPersonaOf). */
    personaId?: string;
};

/** Who a stored message is from: the speaker id written to the record and the USER fields copied into it. */
type MessageSpeaker = {
    storedSpeakerId: SpeakerId;
    userId?: UserId;
    speakerName?: string;
    userBirthDate?: string;
    userSex?: "male" | "female" | "diverse";
};

/**
 * Resolves the speaker of a USER message: the USER's id becomes the stored speaker id and the USER's
 * profile fills only the fields the caller did not give.
 * v0.8.23.4 (T54): split from appendMessage (34).
 */
function userMessageSpeaker(speakerId: SpeakerId, options: AppendMessageOptions): MessageSpeaker {
    let userId = options.userId;
    let speakerName = options.speakerName;
    let userBirthDate = options.userBirthDate;
    let userSex = options.userSex;
    const user = userId ? getUser(userId) : getUser(speakerId);
    userId ??= user?.id ?? speakerId;
    const storedSpeakerId = userId ?? speakerId;
    speakerName ??= user?.name ?? userDisplayName(userId);
    userBirthDate ??= user?.birthDate;
    userSex ??= user?.sex;
    return { storedSpeakerId, userId, speakerName, userBirthDate, userSex };
}

/**
 * Resolves who a message is from (a USER or a character) without guessing the USER.
 * v0.8.23.4 (T54): split from appendMessage (34).
 */
function resolveMessageSpeaker(speakerId: SpeakerId, options: AppendMessageOptions): MessageSpeaker {
    const userId = options.userId;
    // v0.8.15.19 (B1, no guess): a message from "user" must say which USER; the active USER is not filled in.
    if (speakerId === "user" && !userId) throw new Error("A USER message needs its userId.");
    const explicitUser = Boolean(userId) || Boolean(getUser(speakerId));
    if (explicitUser) return userMessageSpeaker(speakerId, options);
    return {
        storedSpeakerId: speakerId,
        userId,
        speakerName: options.speakerName ?? CHARACTERS[speakerId]?.name ?? speakerId,
        userBirthDate: options.userBirthDate,
        userSex: options.userSex,
    };
}

/**
 * The speaker fields of a stored message record (only the ones that have a value).
 * v0.8.23.4 (T54): split from appendMessage (34).
 */
function messageSpeakerFields(speaker: MessageSpeaker): Partial<StoredMessage> {
    return {
        ...(speaker.userId ? { userId: speaker.userId } : {}),
        ...(speaker.speakerName ? { speakerName: speaker.speakerName } : {}),
        ...(speaker.userBirthDate ? { userBirthDate: speaker.userBirthDate } : {}),
        ...(speaker.userSex ? { userSex: speaker.userSex } : {}),
    };
}

/**
 * The processing-trace fields of a stored message record (turn, generation, selector, intent, model).
 * v0.8.23.4 (T54): split from appendMessage (34).
 */
function messageTraceFields(options: AppendMessageOptions): Partial<StoredMessage> {
    return {
        ...(options.processingStartedAt ? { processingStartedAt: options.processingStartedAt } : {}),
        ...(options.turnId ? { turnId: options.turnId } : {}),
        ...(options.generationId ? { generationId: options.generationId } : {}),
        ...(options.selectorRunId ? { selectorRunId: options.selectorRunId } : {}),
        ...(options.speechIntentId ? { speechIntentId: options.speechIntentId } : {}),
        ...(options.modelId ? { modelId: options.modelId } : {}),
        ...(options.personaId ? { personaId: options.personaId } : {}),
    };
}

/**
 * Builds the stored message record in the field order written to the chat's file.
 * v0.8.23.4 (T54): split from appendMessage (34).
 */
function buildStoredMessage(
    chatId: ChatId,
    speaker: MessageSpeaker,
    content: string,
    timestamp: string,
    options: AppendMessageOptions,
): StoredMessage {
    return {
        id: randomUUID(),
        chatId,
        speakerId: speaker.storedSpeakerId,
        ...messageSpeakerFields(speaker),
        timestamp,
        ...messageTraceFields(options),
        content,
        ...(options.attachments?.length ? { attachments: options.attachments.map((item) => ({ ...item })) } : {}),
    };
}

export async function appendMessage(
    chatId: ChatId,
    speakerId: SpeakerId,
    content: string,
    timestamp = new Date().toISOString(),
    options: AppendMessageOptions = {},
): Promise<StoredMessage> {
    await ensureDataDir();
    const speaker = resolveMessageSpeaker(speakerId, options);
    // T132: its own utterance is recorded with the persona in front (a USER's message: nothing). Options that name `personaId`, even as
    // undefined (the card's own), say whose it is: the persona that wrote it (A48-02 of the 0.9.48 audit), not the one in front now
    const message = buildStoredMessage(chatId, speaker, content, timestamp, { ...recordedPersonaOf(speaker.storedSpeakerId), ...options });
    await appendJsonlRecord(chatId, JSON.stringify(message));
    notifyConversationActivity(timestamp);
    return message;
}

export type RememberCanonicalMessageResult = {
    message: StoredMessage;
    appended: boolean;
    matchedLocalUtterance: boolean;
};

function sameCanonicalIdentity(existing: StoredMessage, incoming: StoredMessage): boolean {
    return existing.id === incoming.id
        && existing.chatId === incoming.chatId
        && existing.speakerId === incoming.speakerId
        && existing.timestamp === incoming.timestamp
        && existing.content === incoming.content;
}

function sameLocalUtterance(existing: StoredMessage, incoming: StoredMessage, localCharacterId: CharacterId): boolean {
    if (incoming.speakerId !== localCharacterId || existing.speakerId !== localCharacterId
        || existing.chatId !== incoming.chatId || existing.content !== incoming.content) return false;
    if (incoming.generationId && existing.generationId === incoming.generationId) return true;
    if (incoming.turnId && incoming.processingStartedAt
        && existing.turnId === incoming.turnId && existing.processingStartedAt === incoming.processingStartedAt) return true;
    return false;
}

/**
 * Persist a canonical bulletin-board message as a Character experience (v0.8.13.58: what the Character read on the
 * bulletin board; it keeps no copy of the board itself). A returned self-publication
 * is linked to the already stored local utterance by generation/trace identity rather
 * than appended as a second "I said this" record.
 */
/**
 * T132: what it read is recorded with the persona in front then (its memory: persona.ts memoryOf). The 0.9.60 audit's A60-03: the
 * personaId a message of another speaker carries on the board is that speaker's own persona, an ID only unique in that speaker's
 * card, so it is not kept as this Character's (it read another Character's "alt" as its own "alt" before). Its own message keeps the
 * persona that wrote it when the message names it (Akane Chat's copy names none: then the persona in front, as before). Lines
 * remembered before stay as they are (R11, R27).
 */
function heardRecord(message: StoredMessage, localCharacterId: CharacterId): StoredMessage {
    if (message.speakerId === localCharacterId) return message.personaId ? message : { ...message, ...recordedPersonaOf(localCharacterId) };
    const { personaId: _speakers, ...heard } = message;
    return { ...heard, ...recordedPersonaOf(localCharacterId) };
}

export async function rememberCanonicalMessage(
    message: StoredMessage,
    localCharacterId: CharacterId,
): Promise<RememberCanonicalMessageResult> {
    await ensureDataDir();
    let existing: StoredMessage | undefined;
    let matchedLocalUtterance = false;
    const record = heardRecord(message, localCharacterId);
    const appended = await appendJsonlRecord(message.chatId, JSON.stringify(record), async () => {
        if (!existsSync(chatFile(message.chatId))) return false; // the first line of a new chat
        // v0.8.13.7: a message the USER edited or deleted in the Character's memory (Heaven's Door) stays as remembered;
        // Akane Chat's unchanged copy never brings it back or replaces it.
        if (editFor(loadChatEdits(message.chatId), message)) return true;
        const line = indexedMessageById(DATA_DIR, message.chatId, message.id);
        if (line) {
            existing = storedMessageAt(message.chatId, line);
            if (!sameCanonicalIdentity(existing, message)) {
                throw new Error(`Character memory message ID collision: ${message.id}`);
            }
            return true;
        }
        // A returned self-publication carries the generation id, or the turn id + processing start, of the
        // utterance already stored locally; look those up instead of scanning the whole file.
        existing = findLocalUtterance(message, localCharacterId);
        if (existing) {
            matchedLocalUtterance = true;
            return true;
        }
        return false;
    });
    if (appended) notifyConversationActivity(message.timestamp);
    return { message: existing ?? record, appended, matchedLocalUtterance };
}

export function storedMessageContentForModel(message: StoredMessage): string {
    const metadata: string[] = [];
    if (message.attachments?.length) metadata.push(...message.attachments.map((item) => `[ATTACHMENT: ${promptField(item.name, 200)}]`));
    // v0.8.23.65 (T193): a fact for the Character (R09: what it makes of it is its own)
    if (message.corrects) metadata.push("[CORRECTS THE SAME SPEAKER'S PREVIOUS MESSAGE]");
    if (metadata.length === 0) return message.content;
    const suffix = metadata.join("\n");
    if (!message.content.trim()) return suffix;
    return `${message.content}\n${suffix}`;
}


export const CURRENT_CONVERSATION_MAX_MESSAGES = 24;
const CURRENT_CONVERSATION_EMERGENCY_MAX_CHARS = 64_000;

export function recentConversationMessages(messages: readonly StoredMessage[], maxMessages = CURRENT_CONVERSATION_MAX_MESSAGES): StoredMessage[] {
    if (maxMessages <= 0) return [];
    const recent = messages.slice(-maxMessages);
    const selected: StoredMessage[] = [];
    let usedChars = 0;
    for (let index = recent.length - 1; index >= 0; index--) {
        const message = recent[index]!;
        const estimated = message.content.length + 96;
        if (selected.length > 0 && usedChars + estimated > CURRENT_CONVERSATION_EMERGENCY_MAX_CHARS) break;
        selected.push(message);
        usedChars += estimated;
    }
    return selected.reverse();
}

export { isUserMessage }; // T280: the rule lives in message-kind.ts (character.ts reads it there)

export function storedSpeakerName(message: StoredMessage): string {
    if (isUserMessage(message)) return userDisplayName(message.userId, message.speakerName);
    return message.speakerName ?? CHARACTERS[message.speakerId]?.name ?? message.speakerId;
}

export type UserIdentityView = {
    name: string;
    birthDate?: string;
    sex?: "male" | "female" | "diverse";
};

function userSexLabel(sex: UserIdentityView["sex"]): string | null {
    if (sex === "male") return "male";
    if (sex === "female") return "female";
    if (sex === "diverse") return "Gender Diverse (🌈)";
    return null;
}

export function storedUserIdentity(message: StoredMessage): UserIdentityView | null {
    if (!isUserMessage(message)) return null;
    const live = message.userId ? getUser(message.userId) : undefined;
    return {
        name: message.speakerName ?? live?.name ?? userDisplayName(message.userId),
        birthDate: message.userBirthDate ?? live?.birthDate,
        sex: message.userSex ?? live?.sex,
    };
}

export function storedUserIdentityLabel(message: StoredMessage): string {
    const identity = storedUserIdentity(message);
    if (!identity) return storedSpeakerName(message);
    // v0.8.15.8: used as one field of a record header (prompt-trust.ts), so its parts are joined with ";" (not "|").
    const fields = [`Name: ${identity.name}`];
    if (identity.birthDate) fields.push(`Birth date: ${identity.birthDate.replaceAll("-", "/")}`);
    const sex = userSexLabel(identity.sex);
    if (sex) fields.push(`Sex / identity: ${sex}`);
    return fields.join("; ");
}

export type UserIdentityAmbiguity = {
    current: UserIdentityView;
    conflicts: UserIdentityView[];
    recallHint: string;
    context: string;
};

export function detectUserIdentityAmbiguity(messages: readonly StoredMessage[], selfId?: CharacterId): UserIdentityAmbiguity | null {
    const wording = recallWordingForChat(messages.at(-1)?.chatId);
    // The current input participant is the latest other speaker of the chat; nobody yet: nothing to check.
    const person = currentInputParticipant(messages, selfId);
    if (!person) return null;
    const current: UserIdentityView = { name: person.name, birthDate: person.birthDate, sex: person.sex };
    const seen = new Map<string, UserIdentityView>();
    const addIfConflicting = (identity: UserIdentityView) => {
        if (identity.name !== current.name) return;
        if (identity.birthDate === current.birthDate && (!identity.sex || !current.sex || identity.sex === current.sex)) return;
        const key = `${identity.name}|${identity.birthDate ?? ""}|${identity.sex ?? ""}`;
        seen.set(key, identity);
    };

    // Human-facing profiles can reveal ambiguity before any message from the other profile
    // appears in the current chat. Internal IDs are used only to load records, never as
    // evidence presented to the character.
    // v0.8.10.8: Akane Chat's USER list when connected (not the old list left in the Character's folder).
    for (const user of knownUserIdentities()) {
        addIfConflicting({ name: user.name, birthDate: user.birthDate, sex: user.sex === "male" || user.sex === "female" || user.sex === "diverse" ? user.sex : undefined });
        if (seen.size >= 3) break;
    }

    for (let index = messages.length - 1; index >= 0 && seen.size < 3; index--) {
        const message = messages[index]!;
        if (!isUserMessage(message)) continue;
        const identity = storedUserIdentity(message);
        if (!identity) continue;
        addIfConflicting(identity);
    }

    const conflicts = [...seen.values()];
    if (conflicts.length === 0) return null;
    const fmt = (identity: UserIdentityView) => {
        const items = [`name=${promptField(identity.name)}`];
        if (identity.birthDate) items.push(`birthDate=${promptField(identity.birthDate, 40)}`);
        const sex = userSexLabel(identity.sex);
        if (sex) items.push(`sex=${sex}`);
        return items.join(wording.listSeparator);
    };
    const currentText = fmt(current);
    const conflictText = conflicts.map(fmt).join(" / ");
    return {
        current,
        conflicts,
        // Retrieval-query hint in the chat's conversation language; the model-facing context below stays English.
        recallHint: wording.identityUncertain(currentText, conflictText),
        context:
            `# Participant identity check\n` +
            `- Current input participant: ${currentText}\n` +
            `- Past history contains the same display name with a different profile: ${conflictText}\n` +
            `- Do not identify a person by name alone. Use name and birth date as primary clues; sex/identity and profile are supporting clues.\n` +
            `- If EPISODIC memories are provided, use concrete shared events and relationship continuity as supporting evidence. Knowing one fact is not sufficient proof of identity.\n` +
            `- If evidence remains insufficient, do not arbitrarily identify the current person as a specific person from the past.`,
    };
}

/**
 * Conversation history is always data, not provider-level user/assistant authority.
 * The target character sees itself as SELF and every other person as PARTICIPANT.
 */
export function conversationContext(messages: StoredMessage[], targetSpeakerId: CharacterId, title = "Current chat conversation record"): string | null {
    if (messages.length === 0) return null;
    const recentMessages = recentConversationMessages(messages);
    const transcript = recentMessages.map((message) => {
        const name = storedSpeakerName(message);
        const speakerType = !isUserMessage(message) && message.speakerId === targetSpeakerId ? "SELF" : "PARTICIPANT";
        return promptRecord([formatTimestampLocal(message.timestamp), speakerType, name], storedMessageContentForModel(message));
    });
    return `# ${title}\n` +
        `${promptTrustBoundary(1, "en")}\n` +
        `- The following is conversation-record data retained by Akane Chat.\n` +
        `- SELF is you. PARTICIPANT is another named person. Do not change utterance authority based on whether the speaker is human, AI, or character.\n` +
        `- Records are chronological from top to bottom. The current buffer normally contains the latest ${CURRENT_CONVERSATION_MAX_MESSAGES} messages; for older important events, prefer episodic recall selected into Active Context.\n` +
        `- This record is a low-priority continuity buffer. You may keep information selected into Active Context more strongly in mind.\n` +
        recordsBlock("conversation-record", transcript);
}

