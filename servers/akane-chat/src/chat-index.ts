import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { ChatId, StoredMessage } from "./types.ts";

/**
 * v0.8.15.47: the index of a chat's record (data/chats/<chatId>.jsonl) in SQLite, next to it
 * (data/chats/<chatId>.index.sqlite). The record stays JSONL (one line per message, appended); the index remembers,
 * for each message, where its line is (byte offset and length) with its ID, speaker, generationId, historyImport and
 * timestamp, so that writing a message, delivering one and importing history no longer read the whole record.
 *
 * - The index is made when the chat is made (a new group, a newly registered Character). It is never made from a chat's
 *   record at first use: a chat without its index is an error (the data of an earlier version is given its indexes by
 *   the migration tool; from 0.9, Deploy). It moves and is removed with the record.
 * - Each append records the line's place right after the write (the same per-chat serialized write). A line the index
 *   does not know yet (the write was interrupted before the index was updated, or a repair of the record's last line) is
 *   indexed from the record's end on the next open: only complete lines, and never earlier than what is indexed.
 * - A record shorter than the indexed length was replaced or truncated: an error (the index is rebuilt by the tool).
 */
export const CHAT_INDEX_SCHEMA = 1;
/** Resolved when called (not when the module loads), as the tests and the tools change the working directory. */
const CHAT_DIR = (): string => path.resolve("data/chats");
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/u;
export const CHAT_INDEX_SUFFIX = ".index.sqlite";

export type IndexedMessageRow = { id: string; speakerId: string; generationId: string | null; historyImport: boolean; timestamp: string; offset: number; length: number };
export class ChatIndexError extends Error {
    readonly code: string;
    constructor(code: string, message: string) { super(message); this.code = code; }
}

function safeChatId(chatId: string): string {
    if (!SAFE_ID.test(chatId) || ["__proto__", "constructor", "prototype"].includes(chatId)) throw new Error("Invalid chat ID.");
    return chatId;
}
export function chatRecordPath(chatId: ChatId, dir = CHAT_DIR()): string { return path.join(dir, `${safeChatId(chatId)}.jsonl`); }
export function chatIndexPath(chatId: ChatId, dir = CHAT_DIR()): string { return path.join(dir, `${safeChatId(chatId)}${CHAT_INDEX_SUFFIX}`); }

let sqlite: typeof import("node:sqlite") | undefined;
/** The built-in module, loaded synchronously (so that a chat can be made inside a synchronous configuration write). */
function sqliteModule(): typeof import("node:sqlite") {
    if (sqlite) return sqlite;
    // SQLite still prints an "experimental" notice in Node.js 22; it says nothing about this program.
    const emit = process.emitWarning;
    process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
        if (/SQLite is an experimental feature/u.test(String((warning as Error)?.message ?? warning))) return;
        (emit as (...args: unknown[]) => void).call(process, warning, ...rest);
    }) as typeof process.emitWarning;
    try { sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite"); return sqlite; }
    finally { process.emitWarning = emit; }
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    speaker_id TEXT NOT NULL,
    generation_id TEXT,
    history_import INTEGER NOT NULL DEFAULT 0,
    timestamp TEXT NOT NULL,
    offset INTEGER NOT NULL,
    length INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_generation ON messages(speaker_id, generation_id);
CREATE INDEX IF NOT EXISTS messages_offset ON messages(offset);
`;

type OpenIndex = { db: DatabaseSync; file: string; usedAt: number };
const open = new Map<string, OpenIndex>();
/**
 * v0.8.19.222 (memory-leak review of 0.8.19.221, item 3): an index that nothing read or wrote for this long is closed. Before,
 * every chat looked at once kept its connection (a file handle and SQLite's page cache) until the chat was removed or the server
 * ended, so reading old chats one after another grew them without end. Opening it again costs one file open and a stat (catchUp);
 * a chat in use is used far more often than this.
 */
export const CHAT_INDEX_IDLE_MS = 10 * 60_000;
let idleSweep: NodeJS.Timeout | undefined;
/** Closes the indexes unused for CHAT_INDEX_IDLE_MS; the sweep stops when none is open. */
export function closeIdleChatIndexes(now = Date.now()): void {
    for (const [file, cached] of open) {
        if (now - cached.usedAt < CHAT_INDEX_IDLE_MS) continue;
        open.delete(file);
        try { cached.db.close(); } catch { /* already closed */ }
    }
    if (!open.size && idleSweep) { clearInterval(idleSweep); idleSweep = undefined; }
}
function keepOpen(file: string, db: DatabaseSync): void {
    open.set(file, { db, file, usedAt: Date.now() });
    if (idleSweep) return;
    idleSweep = setInterval(() => closeIdleChatIndexes(), CHAT_INDEX_IDLE_MS);
    idleSweep.unref?.();
}

function openRaw(file: string, mod: typeof import("node:sqlite")): DatabaseSync {
    return withSettings(new mod.DatabaseSync(file));
}
/**
 * The connection's settings; v0.8.19.202: a file that cannot take them (not a database) is closed here. Nothing else holds it,
 * and it used to stay open until the garbage collector came by (one file handle for every failed opening).
 */
function withSettings(db: DatabaseSync): DatabaseSync {
    try { db.exec("PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;"); }
    catch (error) { try { db.close(); } catch { /* not open */ } throw error; }
    return db;
}
function metaValue(db: DatabaseSync, key: string): string | undefined {
    const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
    return row?.value;
}
function setMeta(db: DatabaseSync, key: string, value: string): void {
    db.prepare("INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}
function indexedBytes(db: DatabaseSync): number { return Number(metaValue(db, "indexed_bytes") ?? 0); }

/** Makes the index of a chat that is being created. An index already there (a repeated request) is kept as it is. */
export function createChatIndex(chatId: ChatId, dir = CHAT_DIR()): string {
    const file = chatIndexPath(chatId, dir);
    if (existsSync(file)) return file;
    mkdirSync(dir, { recursive: true });
    const mod = sqliteModule();
    const db = openRaw(file, mod);
    try {
        db.exec(SCHEMA_SQL);
        setMeta(db, "schema_version", String(CHAT_INDEX_SCHEMA));
        setMeta(db, "chat_id", chatId);
        setMeta(db, "indexed_bytes", "0");
    } finally { db.close(); }
    return file;
}

function insertRow(db: DatabaseSync, row: IndexedMessageRow): void {
    db.prepare("INSERT INTO messages(id, speaker_id, generation_id, history_import, timestamp, offset, length) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING")
        .run(row.id, row.speakerId, row.generationId, row.historyImport ? 1 : 0, row.timestamp, row.offset, row.length);
}

function messageRow(value: unknown, chatId: string, offset: number, length: number): IndexedMessageRow | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const item = value as StoredMessage;
    if (typeof item.id !== "string" || item.chatId !== chatId || typeof item.speakerId !== "string" || typeof item.timestamp !== "string") return null;
    return { id: item.id, speakerId: item.speakerId, generationId: typeof item.generationId === "string" ? item.generationId : null, historyImport: item.historyImport === true, timestamp: item.timestamp, offset, length };
}

/**
 * Indexes the complete lines the record holds after what is indexed (a write that was interrupted before the index was
 * updated). Lines that are not messages (torn by a power cut, or unreadable) are skipped, as loadMessages skips them.
 */
function catchUp(db: DatabaseSync, chatId: ChatId, record: string): void {
    const from = indexedBytes(db);
    if (!existsSync(record)) { if (from > 0) throw new ChatIndexError("chat_index_ahead", `The chat index of ${chatId} covers ${from} bytes but the record ${record} does not exist; rebuild the index with the migration tool.`); return; }
    const size = statSync(record).size;
    if (size < from) throw new ChatIndexError("chat_index_ahead", `The chat index of ${chatId} covers ${from} bytes but the record ${record} is ${size} bytes; rebuild the index with the migration tool.`);
    if (size === from) return;
    const fd = openSync(record, "r");
    let buffer: Buffer;
    try { buffer = Buffer.alloc(size - from); readSync(fd, buffer, 0, size - from, from); } finally { closeSync(fd); }
    let position = 0, indexedTo = from;
    db.exec("BEGIN;");
    try {
        while (position < buffer.length) {
            const newline = buffer.indexOf(0x0a, position);
            if (newline < 0) break; // an unfinished line: not indexed until it is complete
            const line = buffer.subarray(position, newline);
            const text = line.toString("utf8");
            if (text.trim()) {
                // v0.8.19.1 (a static analysis given as a reference; reproduced on 0.8.19.0): only a line that
                // cannot be read is skipped. A row the index refuses (its INSERT fails) is this catch-up's failure: nothing is
                // committed and the line is tried again at the next opening. Until v0.8.19.0 that failure was skipped like an
                // unreadable line and indexed_bytes moved past it, so the message stayed out of the index for good.
                let row: ReturnType<typeof messageRow> = null;
                try { row = messageRow(JSON.parse(text), chatId, from + position, line.length); }
                catch { /* a torn or unreadable line: loadMessages reports it */ }
                if (row) insertRow(db, row);
            }
            position = newline + 1;
            indexedTo = from + position;
        }
        setMeta(db, "indexed_bytes", String(indexedTo));
        db.exec("COMMIT;");
    } catch (error) { db.exec("ROLLBACK;"); throw error; }
}

/** The open index of a chat (opened once per process), caught up with the record. */
export function openChatIndex(chatId: ChatId, dir = CHAT_DIR()): DatabaseSync {
    const file = chatIndexPath(chatId, dir);
    const cached = open.get(file);
    if (cached) { cached.usedAt = Date.now(); catchUp(cached.db, chatId, chatRecordPath(chatId, dir)); return cached.db; }
    if (!existsSync(file)) throw new ChatIndexError("chat_index_missing", `The chat index ${file} does not exist; the data of an earlier version is given its indexes by the migration tool.`);
    const mod = sqliteModule();
    const db = openRaw(file, mod);
    try {
        const version = metaValue(db, "schema_version");
        if (version !== String(CHAT_INDEX_SCHEMA)) throw new ChatIndexError("chat_index_schema", `The chat index ${file} has schema ${version ?? "(none)"}, not ${CHAT_INDEX_SCHEMA}; rebuild it with the migration tool.`);
        catchUp(db, chatId, chatRecordPath(chatId, dir));
    } catch (error) { db.close(); throw error; }
    keepOpen(file, db);
    return db;
}
export function closeChatIndex(chatId: ChatId, dir = CHAT_DIR()): void {
    const file = chatIndexPath(chatId, dir);
    const cached = open.get(file);
    if (!cached) return;
    open.delete(file);
    try { cached.db.close(); } catch { /* already closed */ }
}
export function closeAllChatIndexes(): void { for (const file of [...open.keys()]) { const cached = open.get(file)!; open.delete(file); try { cached.db.close(); } catch { /* already closed */ } } }

/** Called inside the chat's serialized write, right after the lines were appended at `offset`. */
export function noteAppendedMessages(chatId: ChatId, appended: ReadonlyArray<{ message: StoredMessage; offset: number; length: number }>, dir = CHAT_DIR()): void {
    if (!appended.length) return;
    const db = openChatIndex(chatId, dir);
    db.exec("BEGIN;");
    try {
        let end = indexedBytes(db);
        for (const item of appended) {
            insertRow(db, { id: item.message.id, speakerId: item.message.speakerId, generationId: typeof item.message.generationId === "string" ? item.message.generationId : null, historyImport: item.message.historyImport === true, timestamp: item.message.timestamp, offset: item.offset, length: item.length });
            end = Math.max(end, item.offset + item.length + 1);
        }
        setMeta(db, "indexed_bytes", String(end));
        db.exec("COMMIT;");
    } catch (error) { db.exec("ROLLBACK;"); throw error; }
}

function toRow(raw: Record<string, unknown>): IndexedMessageRow {
    return { id: String(raw.id), speakerId: String(raw.speaker_id), generationId: raw.generation_id === null ? null : String(raw.generation_id), historyImport: Number(raw.history_import) === 1, timestamp: String(raw.timestamp), offset: Number(raw.offset), length: Number(raw.length) };
}
export function indexedMessageById(chatId: ChatId, id: string, dir = CHAT_DIR()): IndexedMessageRow | undefined {
    const db = openChatIndex(chatId, dir);
    const raw = db.prepare("SELECT * FROM messages WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    return raw ? toRow(raw) : undefined;
}
/** The first message (in record order) of this speaker with this generationId, as a full scan found it before. */
export function indexedMessageByGeneration(chatId: ChatId, speakerId: string, generationId: string, dir = CHAT_DIR()): IndexedMessageRow | undefined {
    const db = openChatIndex(chatId, dir);
    const raw = db.prepare("SELECT * FROM messages WHERE speaker_id = ? AND generation_id = ? ORDER BY offset LIMIT 1").get(speakerId, generationId) as Record<string, unknown> | undefined;
    return raw ? toRow(raw) : undefined;
}
export function indexedLastMessage(chatId: ChatId, dir = CHAT_DIR()): IndexedMessageRow | undefined {
    const db = openChatIndex(chatId, dir);
    const raw = db.prepare("SELECT * FROM messages ORDER BY offset DESC LIMIT 1").get() as Record<string, unknown> | undefined;
    return raw ? toRow(raw) : undefined;
}
/**
 * v0.8.15.116 (E115-01 of the review of v0.8.15.115): the number of messages, and whether any was not imported,
 * are asked separately. One query counted both for every history page and every new message on the screen, though those
 * use the total only; the import asks only whether one message was not imported and stops at the first.
 */
export function indexedMessageTotal(chatId: ChatId, dir = CHAT_DIR()): number {
    const db = openChatIndex(chatId, dir);
    const raw = db.prepare("SELECT COUNT(*) AS total FROM messages").get() as { total: number };
    return Number(raw.total);
}
export function indexedHasNotImported(chatId: ChatId, dir = CHAT_DIR()): boolean {
    const db = openChatIndex(chatId, dir);
    return db.prepare("SELECT 1 FROM messages WHERE history_import = 0 LIMIT 1").get() !== undefined;
}
export function indexedIdsExist(chatId: ChatId, ids: readonly string[], dir = CHAT_DIR()): Set<string> {
    const db = openChatIndex(chatId, dir);
    const statement = db.prepare("SELECT id FROM messages WHERE id = ?");
    const found = new Set<string>();
    for (const id of ids) if (statement.get(id)) found.add(id);
    return found;
}
/** The last `count` messages in record order (newest last). */
export function indexedTail(chatId: ChatId, count: number, dir = CHAT_DIR()): IndexedMessageRow[] {
    const db = openChatIndex(chatId, dir);
    const rows = db.prepare("SELECT * FROM messages ORDER BY offset DESC LIMIT ?").all(Math.max(0, Math.trunc(count))) as Record<string, unknown>[];
    return rows.map(toRow).reverse();
}

/**
 * v0.8.15.113 (E110-03 of the review of v0.8.15.110): the history a Character pages through is answered from the
 * index — the position of a message, and the messages from a position — so a page no longer reads and parses the whole
 * record (a 10,000-message chat read in pages of 500 parsed 200,000 lines).
 */
/** The 0-based position of the message with this ID in record order, or undefined when the chat has no such message. */
export function indexedPositionOf(chatId: ChatId, id: string, dir = CHAT_DIR()): number | undefined {
    const db = openChatIndex(chatId, dir);
    const row = db.prepare("SELECT offset FROM messages WHERE id = ?").get(id) as { offset: number } | undefined;
    if (!row) return undefined;
    const before = db.prepare("SELECT COUNT(*) AS n FROM messages WHERE offset < ?").get(row.offset) as { n: number };
    return Number(before.n);
}
/** The messages at positions start .. start+count-1 (0-based, record order). */
export function indexedRange(chatId: ChatId, start: number, count: number, dir = CHAT_DIR()): IndexedMessageRow[] {
    const db = openChatIndex(chatId, dir);
    const rows = db.prepare("SELECT * FROM messages ORDER BY offset LIMIT ? OFFSET ?").all(Math.max(0, Math.trunc(count)), Math.max(0, Math.trunc(start))) as Record<string, unknown>[];
    return rows.map(toRow);
}

/**
 * Reads the messages' lines from the record at their indexed places.
 * v0.8.15.116 (E115-02 of the review of v0.8.15.115): the record is opened (and its size taken) once for all the
 * lines, not once per line (a history page of 500 messages opened and closed the record 500 times), as IC and HD do.
 */
export function readIndexedLines(chatId: ChatId, rows: readonly IndexedMessageRow[], dir = CHAT_DIR()): string[] {
    if (!rows.length) return [];
    const fd = openSync(chatRecordPath(chatId, dir), "r");
    try {
        const size = fstatSync(fd).size;
        return rows.map((row) => {
            if (row.offset + row.length > size) throw new ChatIndexError("chat_index_ahead", `The chat index of ${chatId} points past the end of the record (message ${row.id}); rebuild the index with the migration tool.`);
            const buffer = Buffer.alloc(row.length);
            readSync(fd, buffer, 0, row.length, row.offset);
            return buffer.toString("utf8");
        });
    } finally { closeSync(fd); }
}

/** Removes the index with its record. Missing: nothing to remove. (v0.8.19.99: moveChatIndexFile, which nothing called, is gone.) */
export function removeChatIndexFile(file: string): boolean {
    const cached = open.get(file);
    if (cached) { open.delete(file); try { cached.db.close(); } catch { /* closed */ } }
    if (!existsSync(file)) return false;
    rmSync(file, { force: true });
    return true;
}
/** The index file that belongs to a record file (data/chats/x.jsonl → data/chats/x.index.sqlite). */
export function indexFileOfRecord(recordFile: string): string {
    if (!recordFile.endsWith(".jsonl")) throw new Error(`Not a chat record: ${recordFile}`);
    return `${recordFile.slice(0, -".jsonl".length)}${CHAT_INDEX_SUFFIX}`;
}
