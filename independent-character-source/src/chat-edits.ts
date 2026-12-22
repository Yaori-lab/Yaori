import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { indexedLines, readIndexedLines } from "./chat-index.ts";
import { parseRecordLine } from "./record-line.ts";
import { StoredDataError } from "./stored-file.ts";

/**
 * v0.8.13.7: edits of the Character's Complete Memory (Complete memory), made by the USER in Heaven's Door while the Character
 * is a book. Only its own 1:1 chat. Heaven's Door rewrites data/chats/<chatId>.jsonl itself and records each edited or
 * deleted message, because Akane Chat's record of the chat (the chat screen) is never changed: the Character's memory
 * and the chat may simply differ from then on.
 *
 * - The record keeps Akane Chat's bulletin board (a message delivered again, or read again after a reconnect) from
 *   bringing an edited or deleted message back into data/chats.
 * - Everything the Character reads of the chat (live conversation, Speech Intent, cognition, archive) is data/chats as
 *   Heaven's Door left it (v0.8.13.58: there is no copy of the bulletin board), so it sees the chat as it remembers it.
 * - Entries not applied yet make the Character rebuild the memories made from them when it starts (LongMemory: the
 *   batches holding them are extracted again; its saved Active Context is dropped; Recent Episodic is rebuilt anyway).
 * - v0.8.13.10: "add" puts a message the USER added into the chat as remembered, right after the message it follows
 *   (its anchor: by ID, or for the Character's own utterance by generation / turn identity). Heaven's Door writes the
 *   message into data/chats too; it is taken in by LongMemory together with the batch of its anchor.
 * - v0.8.13.57: the edits are records in the chat's own file (data/chats/<chatId>.jsonl, a line
 *   {"record":"edit", ...ChatEditEntry} per message). A chat is one file.
 * - v0.8.20.8: the Character only ever adds a last line to that file. Having rebuilt the memories made from some edits,
 *   it adds {"record":"edit-applied","at":...,"edits":[{localId, editedAt}]}; an edit is waiting while no such line names
 *   it (by its message and the time of the edit, so an edit made again waits again). It used to write the whole file
 *   again to put "applied": true into the edit's own line.
 */
export type ChatEditEntry = {
    /** The message's ID in data/chats (Akane Chat's ID for USER messages; a local ID for the Character's own utterances). */
    localId: string;
    /** For the Character's own utterances: what links Akane Chat's copy (another ID) to the local record. */
    generationId?: string;
    turnId?: string;
    processingStartedAt?: string;
    action: "edit" | "delete" | "add";
    /** The remembered text (action "edit"). */
    content?: string;
    /** action "add": the added message (as in data/chats; its id is localId) and the message it follows. */
    message?: { id: string; content: string; timestamp: string; speakerId: string; speakerName?: string } & Record<string, unknown>;
    afterId?: string;
    after?: { generationId?: string; turnId?: string; processingStartedAt?: string };
    editedAt: string;
};

/** data/chats of the Character folder (the working directory; resolved at each use): where the edit records live. */
export const chatEditsDir = (): string => path.resolve("data/chats");
const SAFE_CHAT_ID = /^[A-Za-z0-9_-]{1,128}$/u;
export const EDIT_RECORD = "edit";
export const EDIT_APPLIED_RECORD = "edit-applied";

export function chatEditsPath(chatId: string, root = chatEditsDir()): string {
    if (!SAFE_CHAT_ID.test(chatId)) throw new Error(`Invalid chat ID for chat edits: ${chatId}`);
    return path.join(root, `${chatId}.jsonl`);
}
/** v0.8.15.48: the edit records of a chat, by its index (the lines of kind "edit", read at their places). */
function editLines(chatId: string, root: string): Array<Record<string, unknown> | null> {
    return recordLines(chatId, root, EDIT_RECORD);
}
/** The records of one kind of a chat, by its index (read at their places). */
function recordLines(chatId: string, root: string, kind: string): Array<Record<string, unknown> | null> {
    const lines = indexedLines(root, chatId, { kind }), file = chatEditsPath(chatId, root), texts = readIndexedLines(root, chatId, lines);
    // v0.8.22.32 (R10, R13): each line through the one parse of a record's line (record-line.ts): a line the index points at
    // that is not JSON is an error saying where it is (it was "no such line": an edit that waited was not applied).
    return lines.map((line, at) => parseRecordLine<Record<string, unknown>>(texts[at]!, `${file}@${line.offset}`));
}
function entryOf(value: Record<string, unknown> | null): ChatEditEntry | null {
    if (!value || value.record !== EDIT_RECORD) return null;
    const { record: _record, ...entry } = value;
    return entry as unknown as ChatEditEntry;
}

/** An added message as Heaven's Door writes it: after a message, with the message itself under the edit's own ID. */
function validAddition(entry: ChatEditEntry): boolean {
    const message = entry.message;
    return typeof entry.afterId === "string" && Boolean(message) && message!.id === entry.localId
        && typeof message!.content === "string" && typeof message!.timestamp === "string" && typeof message!.speakerId === "string";
}
/** What each kind of edit holds: an edit its new text, a deletion nothing more, an addition its message. */
function validAction(entry: ChatEditEntry): boolean {
    if (entry.action === "edit") return typeof entry.content === "string";
    return entry.action === "delete" || (entry.action === "add" && validAddition(entry));
}
/** The identities of an utterance an edit may name besides its ID: each absent or a string. */
const OPTIONAL_TEXTS = ["generationId", "turnId", "processingStartedAt"] as const;
function validEntry(value: unknown): value is ChatEditEntry {
    const entry = value as ChatEditEntry | null;
    return Boolean(entry) && typeof entry!.localId === "string" && entry!.localId.length > 0 && validAction(entry!)
        && typeof entry!.editedAt === "string" && OPTIONAL_TEXTS.every((key) => entry![key] === undefined || typeof entry![key] === "string");
}

/**
 * The edits of a chat, from its index (v0.8.15.48: the whole file is not read any more). A chat without a record has
 * none; a record whose index is missing or unusable is an error (chat-index.ts), not an empty list.
 */
export function loadChatEdits(chatId: string, root = chatEditsDir()): ChatEditEntry[] {
    let file: string;
    try { file = chatEditsPath(chatId, root); } catch { return []; }
    if (!existsSync(file)) return [];
    return editsOfLines(editLines(chatId, root), chatId, file);
}
/**
 * v0.8.22.32 (R10): the edits these lines hold. A line that is not an edit as Heaven's Door writes it is an error naming the
 * record (it was left out without a word); an unfinished line (null: a power cut) holds none.
 */
function editsOfLines(lines: ReadonlyArray<Record<string, unknown> | null>, chatId: string, file: string): ChatEditEntry[] {
    const edits: ChatEditEntry[] = [];
    for (const line of lines) {
        if (line === null) continue;
        const entry = entryOf(line);
        if (!entry || !validEntry(entry)) throw new StoredDataError(file, `an "${EDIT_RECORD}" line of chat ${chatId} is not an edit as it is written`);
        edits.push(entry);
    }
    return edits;
}

type MessageIdentity = { id: string; generationId?: string; turnId?: string; processingStartedAt?: string };
/** The edit of this message (matched by ID, or for its own utterance by generation / turn identity). */
export function editFor(edits: readonly ChatEditEntry[], message: MessageIdentity): ChatEditEntry | undefined {
    if (!edits.length) return undefined;
    return edits.find((edit) => edit.action !== "add" && (edit.localId === message.id
        || (Boolean(edit.generationId) && edit.generationId === message.generationId)
        || (Boolean(edit.turnId && edit.processingStartedAt) && edit.turnId === message.turnId && edit.processingStartedAt === message.processingStartedAt)));
}

/** What names one edit in an "edit-applied" line: the message and the time of that edit. */
export const editKey = (edit: { localId: string; editedAt: string }): string => `${edit.localId}\n${edit.editedAt}`;
/** The line the Character adds once it rebuilt the memories made from these edits. */
export function editsAppliedRecord(edits: readonly ChatEditEntry[], at: string): { record: string; at: string; edits: Array<{ localId: string; editedAt: string }> } {
    return { record: EDIT_APPLIED_RECORD, at, edits: edits.map((edit) => ({ localId: edit.localId, editedAt: edit.editedAt })) };
}
/** The edits of a chat the Character has rebuilt its memories from (the keys its "edit-applied" lines name). A line of another shape is an error. */
export function appliedEditKeys(chatId: string, root = chatEditsDir()): Set<string> {
    const keys = new Set<string>();
    // v0.8.22.32: an unfinished line (null: a power cut, skipped with a warning by the one parse of a line) names no edit; a
    // line of another shape is an error of stored data that names the record.
    for (const line of recordLines(chatId, root, EDIT_APPLIED_RECORD).filter((item) => item !== null)) {
        const edits = line.edits;
        if (!Array.isArray(edits) || !edits.every((edit) => edit && typeof edit.localId === "string" && typeof edit.editedAt === "string")) throw new StoredDataError(chatEditsPath(chatId, root), `an "${EDIT_APPLIED_RECORD}" line of chat ${chatId} does not name its edits`);
        for (const edit of edits) keys.add(editKey(edit));
    }
    return keys;
}

/** The edits of a chat that no "edit-applied" line names yet. */
function waitingEdits(chatId: string, root: string): ChatEditEntry[] {
    const all = loadChatEdits(chatId, root);
    if (!all.length) return [];
    const applied = appliedEditKeys(chatId, root);
    return all.filter((edit) => !applied.has(editKey(edit)));
}

/** Chats with edits whose memories have not been rebuilt yet. */
export function pendingChatEdits(root = chatEditsDir()): Array<{ chatId: string; edits: ChatEditEntry[] }> {
    if (!existsSync(root)) return [];
    const pending: Array<{ chatId: string; edits: ChatEditEntry[] }> = [];
    for (const name of readdirSync(root).sort()) {
        if (!name.endsWith(".jsonl")) continue;
        const chatId = name.slice(0, -6);
        if (!SAFE_CHAT_ID.test(chatId)) continue;
        const edits = waitingEdits(chatId, root);
        if (edits.length) pending.push({ chatId, edits });
    }
    return pending;
}
