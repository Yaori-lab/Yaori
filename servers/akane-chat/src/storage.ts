import { mkdir, readdir, stat } from "node:fs/promises";
import { StoredDataError, storedOneOf, storedPartProblem, storedText, storedTime, type StoredPart } from "./stored-file.ts";
import { STORED_ATTACHMENT_REF } from "./attachments.ts";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { AttachmentRef, ChatId, StoredMessage } from "./types.ts";
import type { UserProfile } from "./config.ts";
import { appendJsonlDurable, isTornJsonlLine } from "./durable-file.ts";
import { CHATS, reloadChats } from "./chats.ts";
import { chatIndexPath, chatRecordPath, indexedIdsExist, indexedLastMessage, indexedMessageByGeneration, indexedMessageById, indexedHasNotImported, indexedMessageTotal, indexedPositionOf, indexedRange, indexedTail, noteAppendedMessages, openChatIndex, readIndexedLines, type IndexedMessageRow } from "./chat-index.ts";

/**
 * v0.8.13.8.4: on the disk before it returns; a record cut off by a power cut or a forced end keeps its own line.
 * v0.8.15.47: returns the byte offset at which `text` starts (the chat's writes are serialized, so the size before the
 * append is that offset; a boundary repair adds one byte before it).
 */
async function appendJsonl(file: string, text: string): Promise<number> {
    const { size } = await stat(file).catch((error: NodeJS.ErrnoException) => { if (error.code === "ENOENT") return { size: 0 }; throw error; });
    const repaired = await appendJsonlDurable(file, text);
    if (repaired) console.warn(`[Storage] JSONL boundary repair: added missing trailing newline before append: ${file}`);
    return size + (repaired ? 1 : 0);
}
/** v0.8.15.47: the message at the indexed place of the record (ChatIndexError when the index and the record disagree). */
function indexedMessage(chatId: ChatId, row: IndexedMessageRow | undefined): StoredMessage | undefined {
    return row ? indexedMessages(chatId, [row])[0] : undefined;
}
/** v0.8.15.116 (E115-02): the messages at their indexed places, with the record opened once. */
function indexedMessages(chatId: ChatId, rows: readonly IndexedMessageRow[]): StoredMessage[] {
    return readIndexedLines(chatId, rows).map((line) => indexedLine(chatId, line));
}
/** v0.8.22.13 (R10): a line read at its indexed place; one that is not a message of this chat is an error naming the record (it was thrown without the file). */
function indexedLine(chatId: ChatId, line: string): StoredMessage {
    try { return validateMessage(JSON.parse(line), chatId); }
    catch (error) { throw new StoredDataError(filePath(chatId), error instanceof Error ? error.message : String(error)); }
}
/**
 * v0.8.15.113 (E110-03 of the review of v0.8.15.110): a chat's history as a Character pages through it, answered
 * from the index instead of reading and parsing the whole record for every page and at every bootstrap. Positions are
 * 0-based in record order. A chat with neither a record nor an index has no messages (as loadMessages answered []).
 */
export type StoredHistory = {
    total: number;
    lastId: string | undefined;
    idAt(position: number): string | undefined;
    positionOf(id: string): number | undefined;
    page(start: number, end: number): StoredMessage[];
};
export function storedHistory(chatId: ChatId): StoredHistory {
    const id = safeChatId(chatId);
    if (!existsSync(chatRecordPath(id)) && !existsSync(chatIndexPath(id))) return { total: 0, lastId: undefined, idAt: () => undefined, positionOf: () => undefined, page: () => [] };
    return {
        total: indexedMessageTotal(id),
        lastId: indexedLastMessage(id)?.id,
        idAt: (position) => indexedRange(id, position, 1)[0]?.id,
        positionOf: (messageId) => indexedPositionOf(id, messageId),
        page: (start, end) => indexedMessages(id, indexedRange(id, start, end - start)),
    };
}
/** v0.8.15.47: a message by its ID without reading the whole record. */
export async function findStoredMessage(chatId: ChatId, id: string): Promise<StoredMessage | undefined> {
    return indexedMessage(chatId, indexedMessageById(safeChatId(chatId), id));
}
/** v0.8.15.47: a Character's message by its generationId without reading the whole record. */
export async function findStoredGeneration(chatId: ChatId, speakerId: string, generationId: string): Promise<StoredMessage | undefined> {
    return indexedMessage(chatId, indexedMessageByGeneration(safeChatId(chatId), speakerId, generationId));
}

const CHAT_DIR = path.resolve("data/chats");
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/u;
const chatWriteChains = new Map<string, Promise<unknown>>();
function serializedWrite<T>(chatId: string, work: () => Promise<T>): Promise<T> {
    const current = (chatWriteChains.get(chatId) ?? Promise.resolve()).catch(() => undefined).then(work);
    chatWriteChains.set(chatId, current);
    void current.finally(() => { if (chatWriteChains.get(chatId) === current) chatWriteChains.delete(chatId); }).catch(() => undefined);
    return current;
}
function safeChatId(chatId: string): string {
    if (!SAFE_ID.test(chatId) || ["__proto__", "constructor", "prototype"].includes(chatId)) throw new Error("Invalid chat ID.");
    return chatId;
}
function filePath(chatId: string): string { return path.join(CHAT_DIR, `${safeChatId(chatId)}.jsonl`); }
/**
 * v0.8.15.41: a message is written only to a chat that exists when it is written (checked just
 * before the write, no lock): a write that finishes after its chat was deleted does not make the deleted chat's log again.
 */
function requireExistingChat(chatId: string): void {
    reloadChats(true);
    if (!Object.hasOwn(CHATS, chatId)) throw Object.assign(new Error(`Chat ${chatId} does not exist; the message is not written.`), { code: "chat_not_found" });
}

export async function listStoredChatIds(): Promise<ChatId[]> {
    try {
        const files = await readdir(CHAT_DIR, { withFileTypes: true });
        return files.filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
            .map((entry) => entry.name.slice(0, -6)).filter((id) => SAFE_ID.test(id)).sort();
    } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
}

/**
 * v0.8.22.13 (R10): one line of a chat's record, part by part (stored-file.ts). The parts with "?" are those a writer leaves
 * out: only a USER's line has the USER (userId, and the birth date and sex the USER had, when given); a Character's line
 * brought in from another system may be without the speaker's name (a USER's line always has it), and such lines are marked historyImport; only a Character's line has what its
 * generation was (generationId, and the turn, the Speech Intent, the model and the start of the work when the Character said
 * them, and deliberated when it talked the reply over first); attachments only when there are some. v0.8.23.65 (T193): only a
 * USER's line that corrects that USER's previous message has corrects (the earlier message's ID).
 */
const STORED_MESSAGE: StoredPart = { id: "string", chatId: "string", speakerId: "string", "userId?": "string", "speakerName?": "string", "userBirthDate?": "string", "userSex?": "string", timestamp: storedTime, content: "string",
    "attachments?": [STORED_ATTACHMENT_REF], "processingStartedAt?": "string", "turnId?": "string", "generationId?": "string", "speechIntentId?": "string", "modelId?": "string",
    "historyImport?": storedOneOf(true), "deliberated?": storedOneOf(true), "corrects?": "string" };
/** The line as a message: of the shape above, of this chat, and a USER's line with its USER and the USER's name, which every writer writes (v0.8.22.13: a line that says "user" without its USER was reported and read on). */
function validateMessage(value: unknown, chatId: string): StoredMessage {
    const problem = storedPartProblem(value, STORED_MESSAGE, "");
    if (problem) throw new Error(`Invalid chat JSONL record (${problem}).`);
    const item = value as StoredMessage;
    if (item.chatId !== chatId) throw new Error(`Invalid chat JSONL record ("chatId" is not ${chatId}).`);
    const absent = item.speakerId === "user" ? (["userId", "speakerName"] as const).find((part) => item[part] === undefined) : undefined;
    if (absent) throw new Error(`Invalid chat JSONL record ("${absent}" is not there in a line of the speaker "user").`);
    if (item.corrects !== undefined && item.speakerId !== "user") throw new Error(`Invalid chat JSONL record ("corrects" in a line of the speaker "${item.speakerId}").`);
    return item;
}

export async function loadMessages(chatId: ChatId): Promise<StoredMessage[]> {
    const file = filePath(chatId);
    const text = storedText(file); // v0.8.20.13 (R10): the one entry; null only when the chat has no record yet
    if (text === null) return [];
    const messages: StoredMessage[] = [];
    for (const [index, line] of text.split(/\r?\n/u).entries()) {
        if (!line.trim()) continue;
        try {
            messages.push(validateMessage(JSON.parse(line), chatId));
        }
        catch (error) {
            // v0.8.13.8.4: what a power cut or a forced end leaves (zeros, a record cut off) is skipped, not fatal.
            if (isTornJsonlLine(line)) { console.warn(`[Storage] skipped an unfinished record (power cut or forced end): ${file}:${index + 1}`); continue; }
            throw new Error(`[JSON parse error] ${file}:${index + 1}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    return messages;
}

/**
 * v0.8.15.88 (SA-03 and the inefficiency findings 2 and 3 of the reviews of v0.8.15.74): what the talk list
 * needs of a chat — its last message, its last Character message and, per speaker, the last message with a name — kept
 * in memory. Before, every list (GET /api/chats, at every chat-updated) read and parsed every chat's whole record and
 * copied and reversed it several times. The digest is made from the record once, then kept by this module's own
 * appends (Akane Chat is the only writer of its records); the record's size is checked at every look, so a record that
 * changed otherwise (archived and restored, replaced by a tool) is read again.
 */
export type ChatDigest = { last: StoredMessage | null; lastCharacter: StoredMessage | null; lastNamedBySpeaker: StoredMessage[] };
type KeptDigest = { size: number; last: StoredMessage | null; lastCharacter: StoredMessage | null; named: Map<string, StoredMessage> };
const chatDigests = new Map<ChatId, KeptDigest>();
/**
 * v0.8.15.110 (SA109-01 and the leak of the reviews of v0.8.15.109): a reading of a record in progress, by token.
 * forgetChatDigest drops the token, so a reading that started before the chat was deleted does not put its digest back
 * when it ends (before, 30 groups read and deleted at once left 30 digests). Removed when the reading ends.
 */
const digestReadings = new Map<ChatId, symbol>();
export function fileSize(chatId: ChatId): number { try { return statSync(filePath(chatId)).size; } catch { return 0; } }
function addToDigest(digest: KeptDigest, message: StoredMessage): void {
    digest.last = message;
    if (!isUserMessage(message)) digest.lastCharacter = message;
    if (typeof message.speakerName === "string" && message.speakerName.trim()) { digest.named.delete(message.speakerId); digest.named.set(message.speakerId, message); }
}
function digestView(digest: KeptDigest): ChatDigest { return { last: digest.last, lastCharacter: digest.lastCharacter, lastNamedBySpeaker: [...digest.named.values()] }; }
export async function chatDigest(chatId: ChatId): Promise<ChatDigest> {
    const size = fileSize(chatId);
    const kept = chatDigests.get(chatId);
    if (kept && kept.size === size) return digestView(kept);
    const digest: KeptDigest = { size, last: null, lastCharacter: null, named: new Map() };
    const token = Symbol(chatId);
    digestReadings.set(chatId, token);
    try {
        for (const message of await loadMessages(chatId)) addToDigest(digest, message);
        // The size read before the record: an append meanwhile makes the next look read it again (never a wrong digest).
        // v0.8.15.110: kept only when the chat was not forgotten (deleted) meanwhile, and no newer reading took over.
        if (digestReadings.get(chatId) === token) chatDigests.set(chatId, digest);
    } finally { if (digestReadings.get(chatId) === token) digestReadings.delete(chatId); }
    return digestView(digest);
}
/**
 * v0.8.15.106 (of the review of v0.8.15.95, leak 1): a deleted chat's digest goes with its record — it held the
 * chat's last message and each speaker's last message in full, with no bound (a group deleted, a BANned Character's
 * chats). Called where Akane Chat deletes or archives a record.
 */
export function forgetChatDigest(chatId: ChatId): void { chatDigests.delete(chatId); digestReadings.delete(chatId); }
/** v0.8.15.110: how many digests are kept (tests). */
export function keptChatDigestCount(): number { return chatDigests.size; }
/** Inside the chat's serialized write, after an append of `bytes` bytes at `offset`. */
function noteDigest(chatId: ChatId, messages: readonly StoredMessage[], offset: number, bytes: number): void {
    const kept = chatDigests.get(chatId);
    if (!kept) return;
    if (kept.size !== offset) { chatDigests.delete(chatId); return; } // not the record the digest was made from: read it again
    for (const message of messages) addToDigest(kept, message);
    kept.size = offset + bytes;
}

/** v0.8.23.65 (T193): corrects, the ID of the message the new one corrects (correctableMessage says which one may be). */
export type AppendMessageOptions = { attachments?: AttachmentRef[]; timestamp?: string; corrects?: string };
/** v0.8.23.65 (T193): a correction that names a message the USER may not correct (409: nothing is written). */
export class CorrectionError extends Error {
    readonly status = 409; readonly code = "not_correctable";
}
/** How many lines correctableMessage reads at a time, from the end of the record. */
const CORRECTION_PAGE = 50;
/**
 * v0.8.23.65 (T193: only the message just said can be edited and sent again, for an Enter pressed by mistake): the
 * message a USER may correct is that USER's newest message in the chat. Read from the end of the record by its index, a page at a
 * time, up to that USER's newest line; undefined when the USER has said nothing in the chat.
 */
export function correctableMessage(chatId: ChatId, userId: string): StoredMessage | undefined {
    const history = storedHistory(chatId);
    for (let end = history.total; end > 0; end -= CORRECTION_PAGE) {
        const page = history.page(Math.max(0, end - CORRECTION_PAGE), end);
        const own = [...page].reverse().find((message) => message.userId === userId);
        if (own) return own;
    }
    return undefined;
}
/**
 * v0.8.15.33: the USER who speaks is the one the request was authorized for (server.ts takes it when it checks the
 * membership), not whoever is active when the message is written: the active USER can change while the request waits.
 */
export async function appendMessage(chatId: ChatId, content: string, user: UserProfile, options: AppendMessageOptions = {}): Promise<StoredMessage> {
    safeChatId(chatId);
    return serializedWrite(chatId, async () => {
        const timestamp = options.timestamp ?? new Date().toISOString();
        if (!Number.isFinite(Date.parse(timestamp))) throw new Error("Invalid message timestamp.");
        // v0.8.23.65 (T193): looked at inside the chat's serialized write, so that no message of the USER comes in between
        if (options.corrects !== undefined && correctableMessage(chatId, user.id)?.id !== options.corrects) throw new CorrectionError(`Only ${user.id}'s newest message in ${chatId} can be corrected.`);
        const message: StoredMessage = {
            id: randomUUID(), chatId, speakerId: "user", userId: user.id, speakerName: user.name,
            ...(user.birthDate ? { userBirthDate: user.birthDate } : {}), ...(user.sex ? { userSex: user.sex } : {}), timestamp, // v0.8.19.48: none when the USER has no birth date
            content: String(content ?? ""), ...(options.attachments?.length ? { attachments: options.attachments.map((item) => ({ ...item })) } : {}),
            ...(options.corrects !== undefined ? { corrects: options.corrects } : {}),
        };
        requireExistingChat(chatId);
        openChatIndex(chatId); // v0.8.15.47: the chat's index must be there before anything is written
        await mkdir(CHAT_DIR, { recursive: true });
        const line = JSON.stringify(message);
        const offset = await appendJsonl(filePath(chatId), line + "\n");
        noteAppendedMessages(chatId, [{ message, offset, length: Buffer.byteLength(line) }]);
        noteDigest(chatId, [message], offset, Buffer.byteLength(line) + 1); // v0.8.15.88
        return message;
    });
}

export type AppendIndependentCharacterMessageOptions = {
    instanceId: string;
    speakerName: string;
    turnId?: string;
    generationId: string;
    processingStartedAt?: string;
    speechIntentId?: string;
    modelId?: string;
    timestamp?: string;
    /** v0.8.15.170: the images the Character made with this utterance (verified by the interface before). */
    attachments?: readonly AttachmentRef[];
    /** v0.8.19.115: talked over in the Character's own mind first. */
    deliberated?: boolean;
};

/** v0.8.19.115: { deliberated: true } for a reply the Character talked over first, else nothing. */
function deliberatedField(value: boolean | undefined): { deliberated?: true } { return value === true ? { deliberated: true } : {}; }
export async function appendIndependentCharacterMessage(chatId: ChatId, content: string, options: AppendIndependentCharacterMessageOptions): Promise<{ message: StoredMessage; appended: boolean }> {
    safeChatId(chatId);
    return serializedWrite(chatId, async () => {
        if (!SAFE_ID.test(options.instanceId)) throw new Error("Invalid Independent Character instance ID.");
        if (typeof options.generationId !== "string" || !options.generationId.trim()) throw new Error("generationId is required.");
        // v0.8.15.47: the index answers whether this generation is already written (no full read of the record).
        const previous = await findStoredGeneration(chatId, options.instanceId, options.generationId);
        if (previous) return { message: previous, appended: false };
        const timestamp = options.timestamp ?? new Date().toISOString();
        if (!Number.isFinite(Date.parse(timestamp))) throw new Error("Invalid message timestamp.");
        const message: StoredMessage = {
            id: randomUUID(), chatId, speakerId: options.instanceId, speakerName: options.speakerName, timestamp, content: String(content ?? ""),
            ...(options.processingStartedAt ? { processingStartedAt: options.processingStartedAt } : {}),
            ...(options.turnId ? { turnId: options.turnId } : {}),
            generationId: options.generationId,
            ...(options.speechIntentId ? { speechIntentId: options.speechIntentId } : {}),
            ...(options.modelId ? { modelId: options.modelId } : {}),
            ...(options.attachments?.length ? { attachments: options.attachments.map((ref) => ({ ...ref })) } : {}), // v0.8.15.170
            ...deliberatedField(options.deliberated), // v0.8.19.115
        };
        requireExistingChat(chatId);
        await mkdir(CHAT_DIR, { recursive: true });
        const line = JSON.stringify(message);
        const offset = await appendJsonl(filePath(chatId), line + "\n");
        noteAppendedMessages(chatId, [{ message, offset, length: Buffer.byteLength(line) }]);
        noteDigest(chatId, [message], offset, Buffer.byteLength(line) + 1); // v0.8.15.88
        return { message, appended: true };
    });
}


/**
 * Imported history (D4C, the SillyTavern migration): a chunk of complete messages appended after `expectedLastId`
 * (null: the chat must be empty), inside the chat's serialized write. All or nothing: every check passes before the
 * chunk is written in one append. A chunk already appended (its messages are the end of the file) is answered as
 * done, so a retry after a lost answer is harmless. Messages anyone else wrote end the import (HistoryImportError).
 */
export class HistoryImportError extends Error {
    readonly status: number; readonly code: string;
    constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
export async function appendImportedHistory(chatId: ChatId, expectedLastId: string | null, messages: StoredMessage[]): Promise<{ appended: number; lastId: string; alreadyImported: boolean }> {
    safeChatId(chatId);
    return serializedWrite(chatId, async () => {
        // v0.8.15.47: the index answers what the chat holds (no full read of the record for each chunk).
        if (indexedHasNotImported(chatId)) {
            throw new HistoryImportError(409, "chat_in_use", "This chat already has messages that were not imported; imported history can only be added to a chat nobody has written in yet.");
        }
        const tail = indexedTail(chatId, messages.length);
        if (tail.length === messages.length && tail.every((row, index) => row.id === messages[index]!.id)) {
            return { appended: 0, lastId: messages.at(-1)!.id, alreadyImported: true };
        }
        const last = indexedLastMessage(chatId);
        const lastId = last?.id ?? null;
        if (lastId !== expectedLastId) throw new HistoryImportError(409, "expected_last_id_mismatch", `The chat's last message is ${lastId ?? "(none)"}, not ${expectedLastId ?? "(none)"}.`);
        const known = indexedIdsExist(chatId, messages.map((message) => message.id));
        let previous = last ? Date.parse(last.timestamp) : -Infinity;
        for (const message of messages) {
            if (known.has(message.id)) throw new HistoryImportError(400, "duplicate_message_id", `Message ID ${message.id} is used twice.`);
            known.add(message.id);
            const at = Date.parse(message.timestamp);
            if (at < previous) throw new HistoryImportError(400, "timestamp_order", `Message ${message.id} is older than the message before it.`);
            previous = at;
        }
        await mkdir(CHAT_DIR, { recursive: true });
        const lines = messages.map((message) => JSON.stringify(message));
        const offset = await appendJsonl(filePath(chatId), lines.join("\n") + "\n");
        let position = offset;
        const appended = messages.map((message, index) => { const length = Buffer.byteLength(lines[index]!); const item = { message, offset: position, length }; position += length + 1; return item; });
        noteAppendedMessages(chatId, appended);
        noteDigest(chatId, messages, offset, Buffer.byteLength(lines.join("\n") + "\n")); // v0.8.15.88
        return { appended: messages.length, lastId: messages.at(-1)!.id, alreadyImported: false };
    });
}

/** v0.8.15.19 (B1): a USER message is one with a userId (the only rule; Akane Chat's screen and the Character use it too). */
export function isUserMessage(message: Pick<StoredMessage, "speakerId" | "userId">): boolean {
    return typeof message.userId === "string";
}
export function storedSpeakerName(message: StoredMessage): string {
    return typeof message.speakerName === "string" && message.speakerName.trim() ? message.speakerName : message.speakerId;
}
