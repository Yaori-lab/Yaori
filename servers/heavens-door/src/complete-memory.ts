import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { storedJsonOf, storedShape, storedText } from "./stored-file.ts";
import path from "node:path";
import { isTornJsonlLine, placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";
import {
    catchUpChatIndex, closeChatIndex, hasChatIndexFile, storedRecordLine, indexedChatIds, indexedLastMessageBySpeaker, indexedLineCount, indexedLines, indexedLinesByRowid,
    indexedMessageById, indexedMessagesBySpeakerNames, indexedNeighbours, indexedSpeakerNames, indexedTail, readIndexedLines, rebuildAllChatIndexes, rebuildChatIndex, searchLines, type IndexedLine,
} from "./chat-index.ts";
import { PAGE_SIZE, pageAt } from "./pages.ts"; // 0.9.55.6 (R13): the one paging of Heaven's Door's lists

/**
 * v0.8.13.7: editing a Character's Complete Memory (Complete memory) in Heaven's Door, while it is a book (the edit session holds
 * its folder). Only its own 1:1 chat (data/chats/<characterId>.jsonl): a group chat is remembered by everyone in it.
 *
 * A message's text can be rewritten or the message deleted. Akane Chat's record of the chat (the chat screen) does not
 * change; from then on the Character's memory and the chat may differ. Each edit is also recorded in
 * data/chat-edits/<chatId>.json (the Character's chat-edits.ts): it keeps Akane Chat's copy from bringing the message
 * back, makes the Character read the chat as it remembers it, and makes it rebuild the memories made from these messages
 * (live conversation, Recent Episodic, LongMemory) when it is woken. Acquired Identity is not touched.
 *
 * v0.8.13.57: a chat is one file. The edit records are lines of data/chats/<chatId>.jsonl
 * ({"record":"edit", ...}), next to the messages, and so are the Character's decisions not to speak
 * ({"record":"unspoken", ...}), which this screen shows among the messages. A line without "record" is a message.
 * (Data of an earlier version is moved into this shape by Yaori Deploy, never here.)
 *
 * v0.8.15.48: the screen lists and searches by the record's index (chat-index.ts, the same file
 * as the Character's; v0.8.15.60: one index for every chat, data/chats/index.sqlite), reading only the lines of one page;
 * a rewrite of the record (an edit, a deletion, an addition) rebuilds the chat's part of the index right after, while
 * the Character is a book. A record without its index (data of an earlier version, not yet rebuilt) is an error here as
 * in the Character (the "rebuild the index" button, rebuildCompleteMemoryIndex, makes it). The index is closed after
 * each request, so the Character's folder is free when it wakes.
 */
export class CompleteMemoryError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
export const MESSAGE_ID = /^[A-Za-z0-9._:-]{1,200}$/u;

type StoredLine = { raw: string; message: Record<string, unknown> | null; record: Record<string, unknown> | null };
type EditEntry = {
    localId: string; generationId?: string; turnId?: string; processingStartedAt?: string; action: "edit" | "delete" | "add"; content?: string; editedAt: string;
    /** v0.8.13.10 (action "add"): the added message and the message it follows. */
    message?: Record<string, unknown>; afterId?: string; after?: { generationId?: string; turnId?: string; processingStartedAt?: string };
};

function chatDir(directory: string): string { return path.join(directory, "data", "chats"); }
function chatFile(directory: string, chatId: string): string { return path.join(chatDir(directory), `${chatId}.jsonl`); }

/**
 * v0.8.22.22 (R10): a line of the record. What a power cut or a forced end leaves (durable-file.ts isTornJsonlLine) is kept as
 * it is, neither a message nor a record; any other line that is not JSON is an error naming the file (it was kept the same
 * way, without a word). v0.8.22.33: so is a line that is JSON and neither a message nor a record (chat-index.ts
 * storedRecordLine, the shape the index reads a line with): it was kept and written back, and the index made after the
 * writing has no place for it.
 */
function parseLine(raw: string, file: string): StoredLine {
    if (isTornJsonlLine(raw)) return { raw, message: null, record: null };
    const object = storedJsonOf(raw, file, storedRecordLine);
    return typeof object.record === "string" ? { raw, message: null, record: object } : { raw, message: object, record: null };
}
/** The lines the index points at, read at their places (one read for a page). */
function linesAt(directory: string, chatId: string, lines: readonly IndexedLine[]): StoredLine[] {
    const file = chatFile(directory, chatId);
    return readIndexedLines(chatDir(directory), chatId, lines).map((line) => parseLine(line, file));
}
const EDIT_RECORD = "edit";
// v0.8.20.8: the line the Character adds once it rebuilt the memories made from some edits ({ edits: [{ localId, editedAt }] });
// it never writes into the edit records themselves (it only adds a last line to its record).
const EDIT_APPLIED_RECORD = "edit-applied";
const editKey = (edit: { localId: string; editedAt: string }): string => `${edit.localId}\n${edit.editedAt}`;
/** The edits the Character has rebuilt its memories from, named by its "edit-applied" lines. A line of another shape is an error. */
function appliedKeys(lines: readonly StoredLine[]): Set<string> {
    const keys = new Set<string>();
    for (const line of lines) {
        if (line.record?.record !== EDIT_APPLIED_RECORD) continue;
        const edits = line.record.edits;
        if (!Array.isArray(edits) || !edits.every((edit) => edit && typeof edit.localId === "string" && typeof edit.editedAt === "string")) throw new Error("The record of the chat has an \"edit-applied\" line that does not name its edits.");
        for (const edit of edits) keys.add(editKey(edit));
    }
    return keys;
}
const UNSPOKEN_RECORD = "unspoken";
const SHOWN_KINDS = ["message", UNSPOKEN_RECORD];
/** A line this screen shows: a message, or an unspoken decision with its id and time. */
const shown = (line: IndexedLine): boolean => line.kind === "message" || (line.kind === UNSPOKEN_RECORD && line.id !== null && line.timestamp !== null);
/** Writes the record whole, durably, and rebuilds its index (the record was replaced). */
function writeAtomic(directory: string, chatId: string, text: string): void {
    const file = chatFile(directory, chatId);
    mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
    try { writeFileDurableSync(temp, text, "utf8"); placeWrittenSync(temp, file); }
    catch (error) { rmSync(temp, { force: true }); throw error; }
    rebuildChatIndex(chatDir(directory), chatId);
}
/** The index is closed after each request (the Character's folder must be free when it wakes; a book is still a folder). */
function withIndexClosed<T>(directory: string, chatId: string, work: () => T): T {
    try { return work(); } finally { closeChatIndex(chatDir(directory), chatId); }
}
/**
 * v0.8.15.60: the "rebuild the index" button. The Character's one index is made again from every
 * record of its data/chats (the per-chat index files of v0.8.15.48-59 are removed with it), while it is a book. This,
 * the Character's start, the Character's append, this screen's rewrites and the making of an empty record are the only
 * places that touch the index.
 */
export function rebuildCompleteMemoryIndex(directory: string): { chats: string[] } {
    const dir = chatDir(directory);
    try { return { chats: rebuildAllChatIndexes(dir) }; }
    finally { closeChatIndex(dir); }
}
function readEdits(directory: string, chatId: string): EditEntry[] {
    if (!existsSync(chatFile(directory, chatId))) return [];
    return linesAt(directory, chatId, indexedLines(chatDir(directory), chatId, { kind: EDIT_RECORD })).flatMap((line) => {
        if (line.record?.record !== EDIT_RECORD) return [];
        const { record: _record, ...entry } = line.record;
        return [entry as unknown as EditEntry];
    });
}
/**
 * v0.8.15.63 (GPT's finding, relayed): one change of the Complete Memory used to write the record whole and
 * rebuild its index twice (the message, then the edit records; a re-anchoring could make a third). Now a change is worked
 * out on a draft read once — the record's lines without the edit records, and the edit records — and the draft is
 * written once (the lines in their order, the edit records after them, as before); a draft equal to the file is not
 * written at all (saving a message with the same text changes nothing).
 */
type Draft = { lines: StoredLine[]; edits: EditEntry[]; applied: Set<string>; text: string };
function loadDraft(directory: string, chatId: string): Draft {
    const file = chatFile(directory, chatId);
    const text = storedText(file) ?? ""; // v0.8.22.22 (R10): through the one entry; no record yet only when there is no file
    const all = text.split("\n").filter((line) => line.trim()).map((line) => parseLine(line, file));
    const edits = all.filter((line) => line.record?.record === EDIT_RECORD).flatMap((line) => { const { record: _record, ...entry } = line.record!; return [entry as unknown as EditEntry]; });
    const lines = all.filter((line) => line.record?.record !== EDIT_RECORD);
    return { lines, edits, applied: appliedKeys(lines), text };
}
/** Writes the draft once (nothing when it equals the file). Returns whether the file was written. */
function saveDraft(directory: string, chatId: string, draft: Draft): boolean {
    const all = [...draft.lines.map((line) => line.raw), ...draft.edits.map((entry) => JSON.stringify({ record: EDIT_RECORD, ...entry }))];
    const text = all.length ? `${all.join("\n")}\n` : "";
    if (text === draft.text) return false;
    writeAtomic(directory, chatId, text);
    return true;
}
/** Records an edit or a deletion of a message in the draft's edit records. */
function recordEdit(draft: Draft, message: Record<string, unknown>, action: "edit" | "delete", content?: string): void {
    const added = draft.edits.find((entry) => entry.localId === message.id && entry.action === "add");
    const edits = draft.edits.filter((entry) => entry.localId !== message.id);
    // v0.8.13.10: a message the USER added stays an addition when rewritten; deleted before the Character took it in, it
    // simply goes (taken in already, it is let go like any deleted message).
    if (added && action === "edit") edits.push({ ...added, message: { ...added.message, content: content! }, editedAt: new Date().toISOString() });
    if (added && (action === "edit" || !draft.applied.has(editKey(added)))) { draft.edits = edits; return; }
    const text = (key: string) => typeof message[key] === "string" ? { [key]: message[key] as string } : {};
    edits.push({
        localId: String(message.id), ...text("generationId"), ...text("turnId"), ...text("processingStartedAt"),
        action, ...(action === "edit" ? { content: content! } : {}), editedAt: new Date().toISOString(),
    });
    draft.edits = edits;
}

export type MemoryMessage = {
    id: string; speakerId: string; speakerName: string; timestamp: string; content: string; own: boolean; edited: boolean; added?: boolean;
    attachments?: string[]; editable: boolean;
    /** v0.8.15.60: the chat the line is from, when it is not the 1:1 chat (a search looks in every chat; such a line is shown, not edited). */
    chatId?: string;
    /** v0.8.13.57: the Character's own decision not to speak (not a message): its reason is the content. */
    unspoken?: { decision: "decided" | "withdrawn" | "refused"; reason: string | null; after: string | null };
};
/**
 * Brings the index up to the record for the chats the request reads, before listing.
 * v0.8.15.49: the Character registers lines only when it saves and when it starts; this screen holds the book (the
 * Character is stopped) and is alone with the record, so it catches the index up itself before listing: a line the
 * Character wrote but did not register before it stopped is shown, and a record rewritten by hand is refused.
 * v0.8.15.60: a search looks in every chat of the index. v0.8.15.61: the chats come from the
 * index file whenever there is one, not only when the 1:1 chat exists (a Character that has only spoken in groups
 * has no 1:1 record yet). v0.8.15.63 (GPT's finding): only the chats the request reads are caught up — the 1:1
 * chat for the listing, every chat for a search (the listing caught every chat up at each page before).
 */
function catchUpReadChats(dir: string, chatId: string, exists: boolean, query: string, indexed: readonly string[]): void {
    if (query) for (const id of indexed) catchUpChatIndex(dir, id);
    if (exists && (!query || !indexed.includes(chatId))) catchUpChatIndex(dir, chatId); // the 1:1 chat is in the index (or this is the error that says it is not)
}
/** The 1:1 chat's messages that were edited and those that were added, by their local IDs. */
function editMarksOf(directory: string, chatId: string, exists: boolean): { edited: Set<string>; added: Set<string> } {
    const recorded = exists ? readEdits(directory, chatId) : [];
    return {
        edited: new Set(recorded.filter((entry) => entry.action === "edit").map((entry) => entry.localId)),
        added: new Set(recorded.filter((entry) => entry.action === "add").map((entry) => entry.localId)),
    };
}
type MemoryPage = { total: number; page: number; pages: number; pageLines: IndexedLine[] };
const EMPTY_PAGE = (): MemoryPage => ({ total: 0, page: 0, pages: 1, pageLines: [] });
/** Which page is shown of `total` lines (page 0 = the newest), and the range [start, end) of its lines in record order. */
function pageRange(total: number, requested: number | undefined): { page: number; pages: number; start: number; end: number } {
    const { page, pages } = pageAt(total, requested);
    const end = total - page * PAGE_SIZE;
    return { page, pages, start: Math.max(0, end - PAGE_SIZE), end };
}
/** A page of the 1:1 chat without a query: the lines of the page, read once from the index. */
function listingPage(dir: string, chatId: string, requested: number | undefined): MemoryPage {
    // (An unspoken record without its id or time is counted here but not shown; the Character reports such a record as an error.)
    const total = indexedLineCount(dir, chatId, "message") + indexedLineCount(dir, chatId, UNSPOKEN_RECORD);
    const { page, pages, start, end } = pageRange(total, requested);
    return { total, page, pages, pageLines: indexedLines(dir, chatId, { kinds: SHOWN_KINDS, from: start, limit: end - start }) };
}
/** A page of the lines in every chat that the query finds: by text, by speaker name, and the Character's own unspoken decisions by its name. */
function searchPage(dir: string, chatId: string, query: string, ownName: string, indexed: readonly string[], requested: number | undefined): MemoryPage {
    const rowids = new Set<number>();
    for (const rowid of searchLines(dir, null, query)) rowids.add(rowid);
    const names = indexedSpeakerNames(dir, null).filter((name) => name.toLowerCase().includes(query));
    for (const line of indexedMessagesBySpeakerNames(dir, null, names)) rowids.add(line.rowid);
    if (ownName.toLowerCase().includes(query)) for (const id of indexed) for (const line of indexedLines(dir, id, { kind: UNSPOKEN_RECORD })) rowids.add(line.rowid);
    // Each chat in its record order (as before): the 1:1 chat first, then the other chats by their IDs.
    const rank = (id: string): number => (id === chatId ? 0 : 1);
    const found = indexedLinesByRowid(dir, null, rowids).filter(shown)
        .sort((a, b) => rank(a.chatId) - rank(b.chatId) || a.chatId.localeCompare(b.chatId) || a.offset - b.offset);
    const { page, pages, start, end } = pageRange(found.length, requested);
    return { total: found.length, page, pages, pageLines: found.slice(start, end) };
}
/** The stored lines of a page: each chat's lines read from that chat's record (one read per chat). */
function readPageLines(directory: string, pageLines: readonly IndexedLine[]): Map<IndexedLine, StoredLine> {
    const byChat = new Map<string, IndexedLine[]>();
    for (const line of pageLines) { const list = byChat.get(line.chatId); if (list) list.push(line); else byChat.set(line.chatId, [line]); }
    const read = new Map<IndexedLine, StoredLine>();
    for (const [id, lines] of byChat) linesAt(directory, id, lines).forEach((stored, at) => read.set(lines[at]!, stored));
    return read;
}
type ShownContext = { chatId: string; characterId: string; ownName: string; edited: Set<string>; added: Set<string> };
/** v0.8.13.57: the Character's own decision not to speak, where it happened (shown, not edited here). */
function unspokenEntry(record: Record<string, unknown> & { id: string; at: string }, context: ShownContext, elsewhere: { chatId?: string }): MemoryMessage {
    const reason = typeof record.reason === "string" ? record.reason : null;
    const afterOf = record.after as { speakerName?: unknown; excerpt?: unknown } | null | undefined;
    const after = afterOf && typeof afterOf.excerpt === "string" ? `${String(afterOf.speakerName ?? "")}: ${afterOf.excerpt}` : null;
    return { id: `unspoken:${record.id}`, speakerId: context.characterId, speakerName: context.ownName, timestamp: record.at, content: reason ?? "",
        own: true, edited: false, editable: false, unspoken: { decision: record.decision === "withdrawn" || record.decision === "refused" ? record.decision : "decided", reason, after }, ...elsewhere };
}
/**
 * 0.9.55.6 (R13): who said a message, as every list here shows it: its speaker's name as written then, or its speaker's ID when it
 * names none (or an empty one). The one rule of the complete memory, the speakers of an added message and a view's grounds.
 */
function speakerOf(message: { speakerName?: unknown; speakerId?: unknown }): string {
    return typeof message.speakerName === "string" && message.speakerName !== "" ? message.speakerName : String(message.speakerId ?? "");
}
/** A message as the screen shows it (editable only in the 1:1 chat). */
function messageEntry(message: Record<string, unknown>, line: IndexedLine, context: ShownContext, elsewhere: { chatId?: string }): MemoryMessage {
    const content = typeof message.content === "string" ? message.content : "";
    const speakerName = speakerOf(message);
    const attachments = Array.isArray(message.attachments) ? message.attachments.map((item) => String((item as { name?: unknown })?.name ?? "")).filter(Boolean) : [];
    const ownChat = line.chatId === context.chatId;
    return {
        id: String(message.id), speakerId: String(message.speakerId ?? ""), speakerName, timestamp: String(message.timestamp ?? ""), content,
        own: message.speakerId === context.characterId, edited: ownChat && context.edited.has(String(message.id)), ...(ownChat && context.added.has(String(message.id)) ? { added: true } : {}),
        ...(attachments.length ? { attachments } : {}),
        editable: ownChat,
        ...elsewhere,
    };
}
/** The entries a page line shows: its unspoken decision or its message (none for a line that is neither). */
function shownEntries(line: IndexedLine, stored: StoredLine, context: ShownContext): MemoryMessage[] {
    const { message, record } = stored;
    const elsewhere = line.chatId !== context.chatId ? { chatId: line.chatId } : {};
    if (record?.record === UNSPOKEN_RECORD && typeof record.id === "string" && typeof record.at === "string") return [unspokenEntry(record as Record<string, unknown> & { id: string; at: string }, context, elsewhere)];
    if (!message) return [];
    return [messageEntry(message, line, context, elsewhere)];
}
/**
 * The messages of the 1:1 chat, newest page first (page 0 = the latest PAGE_SIZE messages, in time order within the page).
 * `query` filters by text or speaker name.
 *
 * v0.8.15.48: by the index. Without a query, the page is the lines of the page (messages and unspoken decisions, in
 * record order), read once. With a query, the lines are those whose text holds it in the index's searchable form
 * (chat-index.ts compactSearchText: letters and digits only, NFKC, lower case; so "hello world" also finds "helloworld",
 * and a query of punctuation alone finds no text), plus the messages whose speaker name holds it and, when the
 * Character's own name holds it, its unspoken decisions; then the page of those.
 *
 * v0.8.15.60: the Character has one index for every chat, and a search looks in every chat it
 * holds (the 1:1 chat and the group chats the Character remembers): the 1:1 chat's lines first, then each other chat's,
 * each in record order; a line of another chat carries its chatId and is shown, not edited (a group chat is remembered
 * by everyone in it). Without a query, the 1:1 chat as before.
 */
export function listCompleteMemory(directory: string, characterId: string, options: { page?: number; query?: string; characterName?: string } = {}): { chatId: string; total: number; page: number; pages: number; messages: MemoryMessage[] } {
    const chatId = characterId;
    return withIndexClosed(directory, chatId, () => {
        const dir = chatDir(directory);
        const exists = existsSync(chatFile(directory, chatId));
        const query = (options.query ?? "").trim().toLowerCase();
        const indexed = hasChatIndexFile(dir) ? indexedChatIds(dir) : [];
        catchUpReadChats(dir, chatId, exists, query, indexed);
        const { edited, added } = editMarksOf(directory, chatId, exists);
        const ownName = options.characterName ?? characterId;
        const { total, page, pages, pageLines } = !query ? (exists ? listingPage(dir, chatId, options.page) : EMPTY_PAGE())
            : (exists || indexed.length ? searchPage(dir, chatId, query, ownName, indexed, options.page) : EMPTY_PAGE());
        const read = readPageLines(directory, pageLines);
        const context: ShownContext = { chatId, characterId, ownName, edited, added };
        const messages = pageLines.flatMap((line) => shownEntries(line, read.get(line)!, context));
        // v0.8.13.10: the newest message (an addition with "+ Add" follows it) and who an addition can be from.
        const lastId = exists ? indexedTail(dir, chatId, 1, ["message"])[0]?.id : undefined;
        return { chatId, total, page, pages, messages, speakers: speakersOf(directory, characterId, options.characterName), ...(lastId ? { lastId } : {}) };
    });
}

/** 0.9.55.6 (T27): a message's words as its record keeps them, and who said them. */
export type RecordedWords = { speaker: string; text: string };
/** 0.9.55.6 (R10): who said a message (speakerOf) and its words, as Akane Chat writes them (speakerId and content always). */
const MESSAGE_WORDS = storedShape<{ speakerId: string; speakerName?: string; content: string }>({ speakerId: "string", "speakerName?": "string", content: "string" });

/**
 * 0.9.55.6 (T27, the replies that made a view): messages of one chat (any chat the Character remembers) by their IDs, each with
 * the message just before it in the record (what it answered), as the record holds them, read at their places by the index. A
 * message not in the record (deleted in Heaven's Door, or no record of that chat) is not in the answer; a message line whose
 * speakerId or content is not text (or whose speakerName is there and is not text) is an error that names the record and the message.
 */
export function messagesWithTheOneBefore(directory: string, chatId: string, ids: readonly string[]): Map<string, { before: RecordedWords | null; message: RecordedWords }> {
    const found = new Map<string, { before: RecordedWords | null; message: RecordedWords }>();
    if (!ids.length || !existsSync(chatFile(directory, chatId))) return found;
    const dir = chatDir(directory), file = chatFile(directory, chatId);
    const wordsOf = (line: IndexedLine, raw: string): RecordedWords => {
        const words = storedJsonOf(raw, `${file} (message ${line.id})`, MESSAGE_WORDS);
        return { speaker: speakerOf(words), text: words.content };
    };
    return withIndexClosed(directory, chatId, () => {
        catchUpChatIndex(dir, chatId);
        for (const id of ids) {
            const line = indexedMessageById(dir, chatId, id);
            if (!line) continue;
            const before = indexedNeighbours(dir, chatId, line.rowid, 1, ["message"]).before[0];
            const [own, previous] = readIndexedLines(dir, chatId, before ? [line, before] : [line]);
            found.set(id, { message: wordsOf(line, own!), before: before ? wordsOf(before, previous!) : null });
        }
        return found;
    });
}

/** v0.8.13.10: who an added message can be from: the Character itself and the USER of its 1:1 chat (as they appear there). */
function speakersOf(directory: string, characterId: string, characterName?: string): Array<{ kind: "own" | "user"; name: string }> {
    const dir = chatDir(directory);
    const exists = existsSync(chatFile(directory, characterId));
    const own = exists ? indexedLastMessageBySpeaker(dir, characterId, { is: characterId }) : undefined;
    const user = exists ? indexedLastMessageBySpeaker(dir, characterId, { isNot: [characterId, "system"] }) : undefined;
    // The Character itself can always be chosen (by its card's name when it has not spoken in this chat yet).
    return [{ kind: "own" as const, name: own ? speakerOf(own) : characterName ?? characterId }, ...(user ? [{ kind: "user" as const, name: speakerOf(user) }] : [])];
}

/** Changes one message of the draft (replaced by `apply`'s result, or removed when it returns null); returns the original. */
function change(draft: Draft, messageId: string, apply: (message: Record<string, unknown>) => Record<string, unknown> | null): Record<string, unknown> {
    if (!MESSAGE_ID.test(messageId)) throw new CompleteMemoryError(400, "invalidMessage", "Invalid message ID.");
    const index = draft.lines.findIndex((line) => line.message?.id === messageId);
    if (index < 0) throw new CompleteMemoryError(404, "messageMissing", "The message is not in the Complete Memory.");
    const original = draft.lines[index]!.message!;
    const next = apply(original);
    if (next) draft.lines[index] = { raw: JSON.stringify(next), message: next, record: null };
    else draft.lines.splice(index, 1);
    return original;
}

/** Rewrites the text of a message of the 1:1 chat (the Character remembers it so from now on). */
export function editCompleteMemory(directory: string, characterId: string, messageId: string, rawContent: unknown): { id: string; content: string } {
    // v0.8.22.108 (T87): a text of any length (it was at most 200,000 characters)
    if (typeof rawContent !== "string") throw new CompleteMemoryError(400, "contentInvalid", "The text must be a string.");
    const content = rawContent;
    return withIndexClosed(directory, characterId, () => {
        const draft = loadDraft(directory, characterId);
        let changed = false;
        const original = change(draft, messageId, (message) => {
            const hasAttachments = Array.isArray(message.attachments) && message.attachments.length > 0;
            if (!content.trim() && !hasAttachments) throw new CompleteMemoryError(400, "contentEmpty", "The text is empty. Delete the message instead.");
            changed = message.content !== content;
            return { ...message, content };
        });
        // v0.8.15.64 (GPT's finding): the same text changes nothing, so nothing is written — not even when the edit records
        // are not at the end of the file (the Character's later messages were appended after them), where the draft's text
        // (edit records last) would differ from the file's and v0.8.15.63 wrote the record whole and rebuilt its index.
        if (!changed) return { id: messageId, content };
        recordEdit(draft, original, "edit", content);
        reanchorAdditions(draft);
        saveDraft(directory, characterId, draft);
        return { id: messageId, content };
    });
}

/** Deletes a message of the 1:1 chat from the Character's memory. */
export function deleteCompleteMemory(directory: string, characterId: string, messageId: string): { id: string; deleted: true } {
    return withIndexClosed(directory, characterId, () => {
        const draft = loadDraft(directory, characterId);
        const original = change(draft, messageId, () => null);
        recordEdit(draft, original, "delete");
        reanchorAdditions(draft);
        saveDraft(directory, characterId, draft);
        return { id: messageId, deleted: true };
    });
}


/**
 * v0.8.13.10: adds a message to the 1:1 chat as the Character remembers it, right after another (`afterId`), said by the
 * Character itself or by the USER of the chat. Its time is between that message and the next. Akane Chat's record does
 * not change; the Character takes it in when it is woken (as for a rewritten message).
 */
export function addCompleteMemory(directory: string, characterId: string, input: { afterId?: unknown; speaker?: unknown; content?: unknown }, characterName = characterId): { id: string } {
    const afterId = String(input.afterId ?? "");
    if (!MESSAGE_ID.test(afterId)) throw new CompleteMemoryError(400, "invalidMessage", "Invalid message ID.");
    if (typeof input.content !== "string" || !input.content.trim()) throw new CompleteMemoryError(400, "contentEmpty", "The text is empty."); // of any length (v0.8.22.108, T87)
    if (input.speaker !== "own" && input.speaker !== "user") throw new CompleteMemoryError(400, "speakerInvalid", "Choose who said it.");
    return withIndexClosed(directory, characterId, () => {
        const draft = loadDraft(directory, characterId);
        const lines = draft.lines;
        const index = lines.findIndex((line) => line.message?.id === afterId);
        if (index < 0) throw new CompleteMemoryError(404, "messageMissing", "The message is not in the Complete Memory.");
        // The speaker as the chat has them (their latest message there), without what belongs to that message only.
        const template = lines.map((line) => line.message).filter((m): m is Record<string, unknown> => Boolean(m))
            .findLast((m) => input.speaker === "own" ? m.speakerId === characterId : m.speakerId !== characterId && m.speakerId !== "system");
        if (!template && input.speaker !== "own") throw new CompleteMemoryError(400, "speakerInvalid", "There is no message of that speaker in this chat yet.");
        const keep = ["chatId", "speakerId", "speakerName", "userId", "userBirthDate", "userSex"];
        const anchor = lines[index]!.message!;
        const nextAt = Date.parse(String(lines.slice(index + 1).find((line) => line.message)?.message?.timestamp ?? ""));
        const anchorAt = Date.parse(String(anchor.timestamp ?? "")) || Date.now();
        const at = Number.isFinite(nextAt) && nextAt > anchorAt ? Math.floor((anchorAt + nextAt) / 2) : anchorAt + 1000;
        const id = `local-add-${randomUUID()}`;
        const fields = template ? Object.fromEntries(keep.filter((key) => template[key] !== undefined).map((key) => [key, template[key]])) : { speakerId: characterId, speakerName: characterName };
        const message: Record<string, unknown> = { id, ...fields, chatId: characterId, timestamp: new Date(at).toISOString(), content: input.content };
        lines.splice(index + 1, 0, { raw: JSON.stringify(message), message, record: null });
        const text = (key: string) => typeof anchor[key] === "string" ? { [key]: anchor[key] as string } : {};
        draft.edits.push({ localId: id, action: "add", message, afterId, after: { ...text("generationId"), ...text("turnId"), ...text("processingStartedAt") }, editedAt: new Date().toISOString() });
        reanchorAdditions(draft);
        saveDraft(directory, characterId, draft);
        return { id };
    });
}

/**
 * v0.8.13.10.1: each added message follows the message right before it in the remembered chat, as the file has them now.
 * Kept so after every change: a message added after another added message stays when that one is deleted (it follows
 * what came before), and messages added after the same message keep the order they have here. An added message at the
 * very start follows nothing (""). A changed anchor makes the Character take it in again.
 */
function reanchorAdditions(draft: Draft): void {
    const edits = draft.edits;
    if (!edits.some((entry) => entry.action === "add")) return;
    // v0.8.15.63: for each added message still in the draft, the message right before it in the draft's lines (until
    // v0.8.15.62 by the index, after the record had been written; now on the draft, before the one write).
    const messages = draft.lines.map((line) => line.message).filter((m): m is Record<string, unknown> => Boolean(m));
    // v0.8.16.7 (an outside review: each added message searched the whole history from its start): the index by id, once
    const indexOf = new Map<string, number>();
    messages.forEach((m, at) => { if (typeof m.id === "string" && !indexOf.has(m.id)) indexOf.set(m.id, at); });
    const before = new Map<string, Record<string, unknown> | null>();
    for (const entry of edits) {
        if (entry.action !== "add") continue;
        const at = indexOf.get(entry.localId);
        if (at === undefined) continue;
        before.set(entry.localId, at > 0 ? messages[at - 1]! : null);
    }
    let changed = false;
    const next = edits.map((entry) => {
        if (entry.action !== "add" || !before.has(entry.localId)) return entry;
        const prev = before.get(entry.localId) ?? null;
        const afterId = prev ? String(prev.id) : "";
        const text = (key: string) => prev && typeof prev[key] === "string" ? { [key]: prev[key] as string } : {};
        const after = { ...text("generationId"), ...text("turnId"), ...text("processingStartedAt") };
        if (entry.afterId === afterId && JSON.stringify(entry.after ?? {}) === JSON.stringify(after)) return entry;
        changed = true;
        return { ...entry, afterId, after, editedAt: new Date().toISOString() }; // a new time: it waits for the Character again
    });
    if (changed) draft.edits = next;
}
