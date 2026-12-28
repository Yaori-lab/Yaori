import { createHash } from "node:crypto";
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readdirSync, readSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { isTornJsonlLine } from "./durable-file.ts";
import { storedJsonOf, storedObject } from "./stored-file.ts";

/**
 * v0.8.15.48: the index of a Character's chat records (data/chats/<chatId>.jsonl: its memory of
 * each chat), as a SQLite file next to them (v0.8.15.60: one file for every chat, data/chats/index.sqlite; until
 * v0.8.15.59 one per chat, data/chats/<chatId>.index.sqlite). Every line of the record (a message, an edit
 * record, an unspoken decision) is indexed with its kind, ID, speaker, generationId, turn identity, time and place (byte
 * offset and length), and the text of messages and unspoken decisions is in a full-text index (FTS5, trigram), so that:
 * - the Character's duplicate checks (rememberCanonicalMessage) look the line up instead of keeping the whole file in
 *   memory (the in-process chatMemoryIndexes of v0.8.13.x are gone);
 * - the Character's Complete Memory recall (direct-chat-archive.ts) finds the lines that hold a trigram of the query
 *   through the index instead of reading every record whole at each utterance;
 * - Heaven's Door's Complete Memory screen lists and searches by the index, reading one page of lines, and rebuilds the
 *   index when it rewrites the record (an edit, an addition, a deletion; only while the Character is a book).
 *
 * The index is made with the record (the Character's first line of a chat). It is never made from an existing record
 * at first use: a record without its index is an error (the data of an earlier version is given its indexes by the
 * migration tool; from 0.9, Deploy).
 *
 * v0.8.15.49: lines are put into the index in two places only: the Character's append (inside
 * the record's serialized append queue: it catches the index up to the record's end, writes, then registers what it
 * wrote) and the Character's start (checkStoredChatIndexes catches every index up once, before anything else runs).
 * A read opens the index and queries it; it never registers lines. (In v0.8.15.48 every open caught up, so a read that
 * ran between an append's write and its registration registered the new line too, and the append registered it again.)
 * The catch-up (catchUpChatIndex) also tells a record replaced behind the index's back: shorter than what is indexed, or
 * its last indexed line not at its place with the same bytes: an error, unless the one who replaced it rebuilt the
 * index (rebuildChatIndex), as Heaven's Door does (v0.8.20.8: the Character itself never replaces a record).
 *
 * This file is the same in the Character and in Heaven's Door; it imports nothing of either program.
 */
/**
 * 2 (v0.8.15.50): an index on the timestamp column, for the readers of a time range (long-term memory, research).
 * 3 (v0.8.15.51): the vocabulary of the full-text index (fts5vocab: how many lines hold each trigram) and the counters
 * searchable_lines / text_chars_total in meta, for Complete Memory's BM25 ranking with weights shared by every chat.
 * 4 (v0.8.15.52): the trigram tokenizer with case_sensitive 1. The text is already in its searchable form
 * (compactSearchText: NFKC, lower case) on both sides, and SQLite's own case folding (which also maps a final sigma
 * ς to σ, among others) changed the vocabulary's terms, so a term looked up in the vocabulary by its own form was not
 * found (GPT's finding). Now the vocabulary holds exactly the text's trigrams.
 * 5 (v0.8.15.53): the user_id column (a USER's row from the board has speakerId "user" and its userId; the people the
 * Character remembers at start are told apart by it; GPT's finding).
 * An index of an earlier schema is remade: at the Character's start (v0.8.15.53: [ERROR], then
 * rebuilt from the record before it starts), and by the migration tool.
 * 6 (v0.8.15.60): ONE index for every chat of the Character (data/chats/index.sqlite) instead of
 * one file per chat (data/chats/<chatId>.index.sqlite), so that a search across the chats is one query (Complete
 * Memory's recall, Heaven's Door's search) and BM25's weights come from one vocabulary. `lines` gained the chat_id
 * column; what the per-chat meta held (indexed_bytes, the last indexed line) is a row of the `chats` table; the
 * counters of the searchable text (searchable_lines, text_chars_total) count every chat. The functions keep their
 * (dir, chatId) shape; a chatId of null means every chat where a search allows it. The index is touched in five
 * places only: the Character's start (check, rebuild, stop when it cannot), the Character's append,
 * Heaven's Door's rewrite of a record, Heaven's Door's "rebuild the index" button (rebuildAllChatIndexes), and the
 * making of an empty record. An index of the earlier shape (<chatId>.index.sqlite) is not converted; the Character's
 * start (and the migration tool) make the new one from the records. v0.8.15.63 (GPT's finding, relayed):
 * the product does not look for or remove the old files (no migration of an earlier version's data in
 * the product); the migration tool removes them. Old files left behind are not read.
 */
export const CHAT_INDEX_SCHEMA = 6;
/** v0.8.15.60: the one index file of a Character's chats (a chat ID never has a dot, so no record or old index has this name). */
export const CHAT_INDEX_FILE = "index.sqlite";
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/u;

export type IndexedLine = {
    rowid: number;
    /** v0.8.15.60: the chat the line belongs to (the index holds every chat of the Character). */
    chatId: string;
    kind: string; // "message", or the record kind ("edit", "unspoken", ...)
    id: string | null;
    speakerId: string | null;
    speakerName: string | null;
    userId: string | null;
    generationId: string | null;
    turnId: string | null;
    processingStartedAt: string | null;
    timestamp: string | null;
    offset: number;
    length: number;
};
export class ChatIndexError extends Error {
    readonly code: string;
    constructor(code: string, message: string) { super(message); this.code = code; }
}

function safeChatId(chatId: string): string {
    if (!SAFE_ID.test(chatId) || ["__proto__", "constructor", "prototype"].includes(chatId)) throw new Error("Invalid chat ID.");
    return chatId;
}
export function chatRecordPath(dir: string, chatId: string): string { return path.join(dir, `${safeChatId(chatId)}.jsonl`); }
/** v0.8.15.60: the one index file of the Character's chats. */
export function chatIndexPath(dir: string): string { return path.join(dir, CHAT_INDEX_FILE); }
/** The chat records of the folder (every <chatId>.jsonl whose name is a chat ID), sorted. */
export function recordedChatIds(dir: string): string[] {
    if (!existsSync(dir)) return [];
    return readdirSync(dir).filter((name: string) => name.endsWith(".jsonl")).map((name: string) => name.slice(0, -".jsonl".length)).filter((id: string) => SAFE_ID.test(id)).sort();
}

/** The searchable form of a text: NFKC, lower case, letters and digits only (direct-chat-archive.ts compactSearchText). */
export function compactSearchText(value: string): string {
    return Array.from(value.normalize("NFKC").toLowerCase()).filter((char) => /[\p{L}\p{N}]/u.test(char)).join("");
}

let sqlite: typeof import("node:sqlite") | undefined;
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
CREATE TABLE IF NOT EXISTS chats (
    chat_id TEXT PRIMARY KEY,
    indexed_bytes INTEGER NOT NULL DEFAULT 0,
    last_line_offset INTEGER,
    last_line_length INTEGER,
    last_line_sha256 TEXT
);
CREATE TABLE IF NOT EXISTS lines (
    rowid INTEGER PRIMARY KEY,
    chat_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    id TEXT,
    speaker_id TEXT,
    speaker_name TEXT,
    user_id TEXT,
    generation_id TEXT,
    turn_id TEXT,
    processing_started_at TEXT,
    timestamp TEXT,
    offset INTEGER NOT NULL,
    length INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS lines_chat_offset ON lines(chat_id, offset);
CREATE INDEX IF NOT EXISTS lines_chat_kind_id ON lines(chat_id, kind, id);
CREATE INDEX IF NOT EXISTS lines_chat_generation ON lines(chat_id, speaker_id, generation_id);
CREATE INDEX IF NOT EXISTS lines_chat_turn ON lines(chat_id, turn_id, processing_started_at);
CREATE INDEX IF NOT EXISTS lines_chat_timestamp ON lines(chat_id, timestamp);
CREATE VIRTUAL TABLE IF NOT EXISTS line_text USING fts5(text, tokenize='trigram case_sensitive 1');
CREATE VIRTUAL TABLE IF NOT EXISTS line_text_vocab USING fts5vocab('line_text', 'row');
`;

const open = new Map<string, DatabaseSync>();
function openRaw(file: string): DatabaseSync {
    return withSettings(new (sqliteModule().DatabaseSync)(file));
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
    return (db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined)?.value;
}
function setMeta(db: DatabaseSync, key: string, value: string): void {
    db.prepare("INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}
type ChatRow = { chat_id: string; indexed_bytes: number; last_line_offset: number | null; last_line_length: number | null; last_line_sha256: string | null };
function chatRow(db: DatabaseSync, chatId: string): ChatRow | undefined {
    return db.prepare("SELECT chat_id, indexed_bytes, last_line_offset, last_line_length, last_line_sha256 FROM chats WHERE chat_id = ?").get(chatId) as ChatRow | undefined;
}
/** The chat's row of the index; a chat the index does not know is an error (its index is made with its record, or rebuilt). */
function requireChat(db: DatabaseSync, dir: string, chatId: string): ChatRow {
    const row = chatRow(db, safeChatId(chatId));
    if (!row) throw new ChatIndexError("chat_index_missing", `The index ${chatIndexPath(dir)} does not hold chat ${chatId}; the Character's start (or the migration tool) rebuilds it from the record.`);
    return row;
}
const indexedBytes = (db: DatabaseSync, dir: string, chatId: string): number => Number(requireChat(db, dir, chatId).indexed_bytes);
/**
 * What the index covers of a chat: the bytes up to `end`, and the last indexed line (its place and a digest of its
 * bytes), so that a record rewritten behind the index's back and then longer than before (not an append) is told apart
 * from appended lines: an appended record still has that line at that place.
 */
function setIndexedEnd(db: DatabaseSync, chatId: string, end: number, last: { offset: number; length: number; text: string | Buffer } | null): void {
    if (last) {
        db.prepare("UPDATE chats SET indexed_bytes = ?, last_line_offset = ?, last_line_length = ?, last_line_sha256 = ? WHERE chat_id = ?")
            .run(end, last.offset, last.length, createHash("sha256").update(last.text).digest("hex"), chatId);
    } else db.prepare("UPDATE chats SET indexed_bytes = ? WHERE chat_id = ?").run(end, chatId);
}
function lastIndexedLineIntact(row: ChatRow, record: string): boolean {
    const offset = Number(row.last_line_offset ?? -1);
    const length = Number(row.last_line_length ?? -1);
    const digest = row.last_line_sha256;
    if (offset < 0 || length < 0 || !digest) return true; // nothing indexed yet
    const fd = openSync(record, "r");
    try {
        if (fstatSync(fd).size < offset + length) return false;
        const buffer = Buffer.alloc(length);
        readSync(fd, buffer, 0, length, offset);
        return createHash("sha256").update(buffer).digest("hex") === digest;
    } finally { closeSync(fd); }
}

/**
 * v0.8.15.50: a time in the index is the UTC ISO 8601 form of the line's time (so a range of the index compares as the
 * times compare); a time that cannot be parsed is kept as written (it is outside every range).
 */
export function indexTime(value: string | null): string | null {
    if (value === null) return null;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : value;
}
type LineEntry = { line: Omit<IndexedLine, "rowid" | "chatId" | "offset" | "length">; searchText: string | null };
type RecordItem = Record<string, unknown>;
const textAt = (item: RecordItem, key: string): string | null => (typeof item[key] === "string" ? item[key] as string : null);
/** A record's line (a string `record`: its kind) in the index. */
function recordEntry(item: RecordItem, kind: string): LineEntry {
    const str = (key: string): string | null => textAt(item, key);
    const id = str("id") ?? str("localId");
    // A decision not to speak, or what a reply did (speech-restraint.ts), is searched by what it holds in words: its
    // reason, the words it followed, its triggers and deeds (every text in the record except its identity, and T132: the persona that
    // decided, as a message's personaId is not searched). The fixed wording the Character puts around them when it remembers them is not indexed.
    const texts: string[] = [];
    if (kind === "unspoken" || kind === "acted") {
        const collect = (value: unknown): void => {
            if (typeof value === "string") texts.push(value);
            else if (Array.isArray(value)) value.forEach(collect);
            else if (value && typeof value === "object") Object.values(value as Record<string, unknown>).forEach(collect);
        };
        for (const [key, value] of Object.entries(item)) if (!["record", "id", "chatId", "at", "decision", "messageId", "personaId"].includes(key)) collect(value);
    }
    const searchText = texts.length ? compactSearchText(texts.join("\n")) : null;
    return { line: { kind, id, speakerId: null, speakerName: null, userId: null, generationId: null, turnId: null, processingStartedAt: null, timestamp: indexTime(str("at") ?? str("editedAt")) }, searchText };
}
/** A message's line (a string `id`) in the index. */
function messageEntry(item: RecordItem, id: string): LineEntry {
    const str = (key: string): string | null => textAt(item, key);
    // A message is searched by its text as the Character reads it (storage.ts storedMessageContentForModel): the content
    // and, after it, one "[ATTACHMENT: name]" per attachment (the name cut at 200 characters, prompt-trust.ts promptField).
    const content = typeof item.content === "string" ? item.content : "";
    const attachments = Array.isArray(item.attachments)
        ? item.attachments.map((entry) => `[ATTACHMENT: ${Array.from(String((entry as { name?: unknown })?.name ?? "")).slice(0, 200).join("")}]`)
        : [];
    return {
        line: { kind: "message", id, speakerId: str("speakerId"), speakerName: str("speakerName"), userId: str("userId"), generationId: str("generationId"), turnId: str("turnId"), processingStartedAt: str("processingStartedAt"), timestamp: indexTime(str("timestamp")) },
        searchText: compactSearchText([content, ...attachments].join("\n")),
    };
}
/**
 * v0.8.22.33 (R10, R13): the shape of a line of a chat's record, for the one entry (stored-file.ts): a JSON object that is a
 * message (a string `id`) or a record (a string `record`), whose `personaId` (T132), when there, is a non-empty string. The one place that says so: the index (lineEntry), the Character's
 * readers (record-line.ts) and Heaven's Door's editing of the record (complete-memory.ts) read a line with it, so that a line
 * one of them takes is a line the others take.
 */
export function storedRecordLine(value: unknown): Record<string, unknown> {
    const item = storedObject(value);
    if (typeof item.record !== "string" && typeof item.id !== "string") throw new Error("neither a message (a string id) nor a record (a string record)");
    // T132 (R10): whose memory the line is (persona.ts memoryOf) is a name of a persona unit, never anything else.
    if (item.personaId !== undefined && !(typeof item.personaId === "string" && item.personaId.length > 0)) throw new Error("personaId is not a name of a persona unit (a non-empty string)");
    return item;
}

/**
 * What a line of the record becomes in the index. v0.8.22.33 (R10): a line is a message or a record (storedRecordLine),
 * read through the one entry. null only for an unfinished line, what a power cut or a
 * forced end leaves (durable-file.ts isTornJsonlLine), which no reader takes either. Any other line is an error of stored
 * data that says where it is (`source`: the record and the place), and the index does not go on past it. Such a line was
 * left out of the index without a word, and what it held could not be found again.
 */
export function lineEntry(text: string, source: string): LineEntry | null {
    if (isTornJsonlLine(text)) return null;
    const item = storedJsonOf(text, source, storedRecordLine);
    return typeof item.record === "string" ? recordEntry(item, item.record) : messageEntry(item, String(item.id));
}

function insertLine(db: DatabaseSync, chatId: string, entry: NonNullable<ReturnType<typeof lineEntry>>, offset: number, length: number): void {
    const { line, searchText } = entry;
    const result = db.prepare("INSERT INTO lines(chat_id, kind, id, speaker_id, speaker_name, user_id, generation_id, turn_id, processing_started_at, timestamp, offset, length) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
        .run(chatId, line.kind, line.id, line.speakerId, line.speakerName, line.userId, line.generationId, line.turnId, line.processingStartedAt, line.timestamp, offset, length);
    if (searchText !== null) {
        db.prepare("INSERT INTO line_text(rowid, text) VALUES(?, ?)").run(result.lastInsertRowid, searchText);
        // v0.8.15.51: the counters of the searchable text (BM25's N and average length; v0.8.15.60: over every chat, in one index).
        db.prepare("UPDATE meta SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = 'searchable_lines'").run();
        db.prepare("UPDATE meta SET value = CAST(CAST(value AS INTEGER) + CAST(? AS INTEGER) AS TEXT) WHERE key = 'text_chars_total'").run(Array.from(searchText).length);
    }
}
function initMeta(db: DatabaseSync): void {
    setMeta(db, "schema_version", String(CHAT_INDEX_SCHEMA));
    setMeta(db, "searchable_lines", "0");
    setMeta(db, "text_chars_total", "0");
}
/** Adds a chat to the index (nothing indexed yet). A chat already there is kept. */
function addChat(db: DatabaseSync, chatId: string): void {
    db.prepare("INSERT INTO chats(chat_id, indexed_bytes) VALUES(?, 0) ON CONFLICT(chat_id) DO NOTHING").run(safeChatId(chatId));
}
/** Removes a chat's lines (and their text, and their share of the counters) from the index; the chat's row stays. */
function clearChat(db: DatabaseSync, chatId: string): void {
    const gone = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(length(t.text)), 0) AS chars FROM line_text t JOIN lines l ON l.rowid = t.rowid WHERE l.chat_id = ?").get(chatId) as { n: number; chars: number };
    db.prepare("DELETE FROM line_text WHERE rowid IN (SELECT rowid FROM lines WHERE chat_id = ?)").run(chatId);
    db.prepare("DELETE FROM lines WHERE chat_id = ?").run(chatId);
    db.prepare("UPDATE meta SET value = CAST(MAX(0, CAST(value AS INTEGER) - ?) AS TEXT) WHERE key = 'searchable_lines'").run(Number(gone.n));
    db.prepare("UPDATE meta SET value = CAST(MAX(0, CAST(value AS INTEGER) - ?) AS TEXT) WHERE key = 'text_chars_total'").run(Number(gone.chars));
    db.prepare("UPDATE chats SET indexed_bytes = 0, last_line_offset = NULL, last_line_length = NULL, last_line_sha256 = NULL WHERE chat_id = ?").run(chatId);
}

/** Indexes the complete lines of a chat's record from `from` to its end and records where the chat's index now ends. */
function indexFrom(db: DatabaseSync, chatId: string, record: string, from: number): void {
    const size = statSync(record).size;
    if (size <= from) { if (from === 0) setIndexedEnd(db, chatId, 0, null); return; }
    const fd = openSync(record, "r");
    let buffer: Buffer;
    try { buffer = Buffer.alloc(size - from); readSync(fd, buffer, 0, size - from, from); } finally { closeSync(fd); }
    let position = 0, indexedTo = from;
    let last: { offset: number; length: number; text: Buffer } | null = null;
    while (position < buffer.length) {
        const newline = buffer.indexOf(0x0a, position);
        if (newline < 0) break; // an unfinished line waits until it is complete
        const line = buffer.subarray(position, newline);
        const text = line.toString("utf8");
        if (text.trim()) { const entry = lineEntry(text, `${record}@${from + position}`); if (entry) insertLine(db, chatId, entry, from + position, line.length); }
        last = { offset: from + position, length: line.length, text: line };
        position = newline + 1;
        indexedTo = from + position;
    }
    setIndexedEnd(db, chatId, indexedTo, last);
}

/** Makes the index file (schema 6, empty) when the folder has none yet; returns its path. */
function ensureIndexFile(dir: string): string {
    const file = chatIndexPath(dir);
    if (existsSync(file)) return file;
    mkdirSync(dir, { recursive: true });
    const db = openRaw(file);
    try { db.exec(SCHEMA_SQL); initMeta(db); } finally { db.close(); }
    return file;
}
/**
 * Makes the index of a chat whose record is being made (the index file too, when it is the Character's first chat). A
 * chat already in the index is kept. Returns the index file.
 */
export function createChatIndex(dir: string, chatId: string): string {
    safeChatId(chatId);
    const file = ensureIndexFile(dir);
    addChat(openChatIndex(dir), chatId);
    return file;
}

/**
 * Catches the index up with its record: lines after what is indexed are indexed (complete ones only). A record shorter
 * than what is indexed, or whose last indexed line is not where it was, was replaced without rebuilding the index: an
 * error. v0.8.15.49: called by the Character's append (before it writes, inside the record's append queue) and by its
 * start (checkStoredChatIndexes); never by a read.
 */
export function catchUpChatIndex(dir: string, chatId: string): void {
    const db = openChatIndex(dir);
    const row = requireChat(db, dir, chatId);
    const record = chatRecordPath(dir, chatId);
    const from = Number(row.indexed_bytes);
    if (!existsSync(record)) { if (from > 0) throw new ChatIndexError("chat_index_ahead", `The index of chat ${chatId} covers ${from} bytes but the record ${record} does not exist; the index is rebuilt from the record.`); return; }
    const size = statSync(record).size;
    if (size < from) throw new ChatIndexError("chat_index_ahead", `The index of chat ${chatId} covers ${from} bytes but the record ${record} is ${size} bytes; the index is rebuilt from the record.`);
    // A rewrite behind the index's back (by hand; the product rebuilds the index after each of its own rewrites) is told
    // by the last indexed line: it is no longer at its place, or it is not the same line.
    if (!lastIndexedLineIntact(row, record)) throw new ChatIndexError("chat_index_stale", `The record ${record} was rewritten behind its index (the last indexed line is not where it was); the index is rebuilt from the record.`);
    if (size === from) return;
    db.exec("BEGIN;");
    try { indexFrom(db, chatId, record, from); db.exec("COMMIT;"); }
    catch (error) { db.exec("ROLLBACK;"); throw error; }
}

/**
 * The open index of the Character's chats (one handle per process). It is only opened and queried here; nothing is
 * registered (v0.8.15.49). v0.8.15.60: one file for every chat; with a chatId, the chat must be in it.
 */
export function openChatIndex(dir: string, chatId?: string): DatabaseSync {
    const file = chatIndexPath(dir);
    let db = open.get(file);
    if (!db) {
        if (!existsSync(file)) throw new ChatIndexError("chat_index_missing", `The chat index ${file} does not exist; the Character's start (or the migration tool) makes it from the records.`);
        db = openRaw(file);
        try {
            const version = metaValue(db, "schema_version");
            if (version !== String(CHAT_INDEX_SCHEMA)) throw new ChatIndexError("chat_index_schema", `The chat index ${file} has schema ${version ?? "(none)"}, not ${CHAT_INDEX_SCHEMA}; the Character's start (or the migration tool) rebuilds it from the records.`);
        } catch (error) { db.close(); throw error; }
        open.set(file, db);
    }
    if (chatId !== undefined) requireChat(db, dir, chatId);
    return db;
}
/** v0.8.15.61: whether the folder has its index file at all (its schema is not checked here; opening it checks). */
export function hasChatIndexFile(dir: string): boolean { return existsSync(chatIndexPath(dir)); }
/** Whether the index holds this chat (false when there is no index file, or one of another schema). */
export function hasChatIndex(dir: string, chatId: string): boolean {
    try { return chatRow(openChatIndex(dir), safeChatId(chatId)) !== undefined; }
    catch (error) { if (error instanceof ChatIndexError) return false; throw error; }
}
/** How many bytes of the record the index covers (the end of the last indexed complete line). */
export function indexedByteCount(dir: string, chatId: string): number { return indexedBytes(openChatIndex(dir), dir, chatId); }
/** Closes the index handle of this folder (the chatId is accepted for the callers' shape; the handle is the folder's). */
export function closeChatIndex(dir: string, _chatId?: string): void {
    const file = chatIndexPath(dir);
    const db = open.get(file);
    if (!db) return;
    open.delete(file);
    try { db.close(); } catch { /* already closed */ }
}
export function closeAllChatIndexes(): void { for (const [file, db] of [...open]) { open.delete(file); try { db.close(); } catch { /* closed */ } } }

/**
 * Rebuilds one chat's part of the index from its whole record (the record was rewritten by the one who calls this:
 * Heaven's Door's edit; or the start found the chat missing or out of step). The other
 * chats are untouched. Without an index file yet, one is made. An index file of another schema is an error here
 * (rebuildAllChatIndexes remakes it).
 */
export function rebuildChatIndex(dir: string, chatId: string): void {
    safeChatId(chatId);
    ensureIndexFile(dir);
    const db = openChatIndex(dir);
    const record = chatRecordPath(dir, chatId);
    db.exec("BEGIN;");
    try {
        addChat(db, chatId);
        clearChat(db, chatId);
        if (existsSync(record)) indexFrom(db, chatId, record, 0); else setIndexedEnd(db, chatId, 0, null);
        db.exec("COMMIT;");
    } catch (error) { db.exec("ROLLBACK;"); throw error; }
}

/**
 * v0.8.15.60: rebuilds the whole index from every record of the folder (Heaven's Door's "rebuild the index" button; the
 * Character's start when the index file is missing or of another schema; the migration tool). A new file is written and
 * put in the old one's place, durably. Returns the chats indexed. (v0.8.15.60-62 also removed the per-chat index files
 * of v0.8.15.48-59 here; v0.8.15.63: not any more, see the file comment.)
 */
export function rebuildAllChatIndexes(dir: string): string[] {
    mkdirSync(dir, { recursive: true });
    closeChatIndex(dir);
    const file = chatIndexPath(dir);
    const temp = `${file}.${process.pid}.rebuild.tmp`;
    rmSync(temp, { force: true });
    const chatIds = recordedChatIds(dir);
    // v0.8.22.33: a record with a line that cannot be read stops the making (lineEntry); the index in place stays as it
    // was, and the unfinished new one is not left beside it.
    try { writeIndexFile(temp, dir, chatIds); }
    catch (error) { rmSync(temp, { force: true }); throw error; }
    renameSync(temp, file);
    return chatIds;
}

/** A new index file of these chats' records, whole or an error. */
function writeIndexFile(file: string, dir: string, chatIds: readonly string[]): void {
    const db = openRaw(file);
    try {
        db.exec(SCHEMA_SQL);
        initMeta(db);
        db.exec("BEGIN;");
        for (const chatId of chatIds) { addChat(db, chatId); indexFrom(db, chatId, chatRecordPath(dir, chatId), 0); }
        db.exec("COMMIT;");
    } finally { db.close(); }
}

/** Called right after lines were appended to the record (inside the record's append queue). */
export function noteAppendedLines(dir: string, chatId: string, appended: ReadonlyArray<{ text: string; offset: number }>): void {
    if (!appended.length) return;
    const db = openChatIndex(dir, chatId); // the caller caught up (catchUpChatIndex) before writing; these lines are the rest
    db.exec("BEGIN;");
    try {
        let end = indexedBytes(db, dir, chatId);
        let last: { offset: number; length: number; text: string } | null = null;
        for (const item of appended) {
            const length = Buffer.byteLength(item.text);
            const entry = lineEntry(item.text, `${chatRecordPath(dir, chatId)}@${item.offset}`);
            if (entry) insertLine(db, chatId, entry, item.offset, length);
            end = Math.max(end, item.offset + length + 1);
            last = { offset: item.offset, length, text: item.text };
        }
        setIndexedEnd(db, chatId, end, last);
        db.exec("COMMIT;");
    } catch (error) { db.exec("ROLLBACK;"); throw error; }
}

function toLine(raw: Record<string, unknown>): IndexedLine {
    const s = (key: string): string | null => (raw[key] === null || raw[key] === undefined ? null : String(raw[key]));
    return { rowid: Number(raw.rowid), chatId: String(raw.chat_id), kind: String(raw.kind), id: s("id"), speakerId: s("speaker_id"), speakerName: s("speaker_name"), userId: s("user_id"), generationId: s("generation_id"), turnId: s("turn_id"), processingStartedAt: s("processing_started_at"), timestamp: s("timestamp"), offset: Number(raw.offset), length: Number(raw.length) };
}
const SELECT = "SELECT rowid, chat_id, kind, id, speaker_id, speaker_name, user_id, generation_id, turn_id, processing_started_at, timestamp, offset, length FROM lines";

/** The first message with this ID (record order), as the readers found it. */
export function indexedMessageById(dir: string, chatId: string, id: string): IndexedLine | undefined {
    const raw = openChatIndex(dir, chatId).prepare(`${SELECT} WHERE chat_id = ? AND kind = 'message' AND id = ? ORDER BY offset LIMIT 1`).get(chatId, id) as Record<string, unknown> | undefined;
    return raw ? toLine(raw) : undefined;
}
/** T209 (A92-04): up to `count` messages after the line at `offset`, in record order (only as many as asked are read). */
export function indexedMessagesAfter(dir: string, chatId: string, offset: number, count: number): IndexedLine[] {
    return (openChatIndex(dir, chatId).prepare(`${SELECT} WHERE chat_id = ? AND kind = 'message' AND offset > ? ORDER BY offset LIMIT ?`).all(chatId, offset, count) as Record<string, unknown>[]).map(toLine);
}
/** The messages with this generationId, or with this turn identity, in record order (the Character's own utterance). */
export function indexedMessagesByGeneration(dir: string, chatId: string, generationId: string): IndexedLine[] {
    return (openChatIndex(dir, chatId).prepare(`${SELECT} WHERE chat_id = ? AND kind = 'message' AND generation_id = ? ORDER BY offset`).all(chatId, generationId) as Record<string, unknown>[]).map(toLine);
}
export function indexedMessagesByTurn(dir: string, chatId: string, turnId: string, processingStartedAt: string): IndexedLine[] {
    return (openChatIndex(dir, chatId).prepare(`${SELECT} WHERE chat_id = ? AND kind = 'message' AND turn_id = ? AND processing_started_at = ? ORDER BY offset`).all(chatId, turnId, processingStartedAt) as Record<string, unknown>[]).map(toLine);
}
/** Lines of a chat in record order: all, or one page (offset/limit by position), or only some kinds. */
export function indexedLines(dir: string, chatId: string, options: { kind?: string; kinds?: readonly string[]; from?: number; limit?: number } = {}): IndexedLine[] {
    const kinds = options.kinds ?? (options.kind ? [options.kind] : []);
    const where = kinds.length ? `AND kind IN (${kinds.map(() => "?").join(",")})` : "";
    const params: unknown[] = [chatId, ...kinds];
    let sql = `${SELECT} WHERE chat_id = ? ${where} ORDER BY offset`;
    if (options.limit !== undefined) { sql += " LIMIT ? OFFSET ?"; params.push(Math.max(0, Math.trunc(options.limit)), Math.max(0, Math.trunc(options.from ?? 0))); }
    return (openChatIndex(dir, chatId).prepare(sql).all(...(params as string[])) as Record<string, unknown>[]).map(toLine);
}
/** 0.9.9.1.3 (T219): the lines of some kinds written after a byte offset of the chat's record (record order): what was added since. */
export function indexedLinesAfter(dir: string, chatId: string, offset: number, kinds: readonly string[]): IndexedLine[] {
    if (!kinds.length) return [];
    const rows = openChatIndex(dir, chatId).prepare(`${SELECT} WHERE chat_id = ? AND offset > ? AND kind IN (${kinds.map(() => "?").join(",")}) ORDER BY offset`)
        .all(chatId, offset, ...kinds) as Record<string, unknown>[];
    return rows.map(toLine);
}
/** v0.8.15.60: the chats the index holds (sorted), for a search over every chat. */
export function indexedChatIds(dir: string): string[] {
    return (openChatIndex(dir).prepare("SELECT chat_id FROM chats ORDER BY chat_id").all() as Array<{ chat_id: string }>).map((row) => row.chat_id);
}
/**
 * The lines of these kinds whose time is within [from, to] (ISO 8601 strings compare as text), in record order.
 * v0.8.15.50: for the readers of a time range (recent experiences, long-term memory's window, research), instead of
 * reading the record whole.
 */
export function indexedLinesBetween(dir: string, chatId: string, from: string, to: string, kinds?: readonly string[]): IndexedLine[] {
    if (kinds && !kinds.length) return [];
    const kindsWhere = kinds ? `kind IN (${kinds.map(() => "?").join(",")}) AND ` : "";
    const rows = openChatIndex(dir, chatId).prepare(`${SELECT} WHERE chat_id = ? AND ${kindsWhere}timestamp >= ? AND timestamp <= ? ORDER BY offset`)
        .all(chatId, ...(kinds ?? []), from, to) as Record<string, unknown>[];
    return rows.map(toLine);
}
/** The speakers of the messages: each speaker ID with the name its latest message gives it (record order). */
export function indexedSpeakers(dir: string, chatId: string): Array<{ speakerId: string; userId: string | null; speakerName: string | null }> {
    // v0.8.15.53: a USER's row from the board has speakerId "user" and its userId; the person is the userId when there is one.
    const rows = openChatIndex(dir, chatId).prepare("SELECT speaker_id AS id, user_id AS userId, speaker_name AS name FROM lines WHERE chat_id = ? AND kind = 'message' AND speaker_id IS NOT NULL ORDER BY offset").all(chatId) as Array<{ id: string; userId: string | null; name: string | null }>;
    const latest = new Map<string, { speakerId: string; userId: string | null; speakerName: string | null }>();
    for (const row of rows) latest.set(row.userId ?? row.id, { speakerId: row.id, userId: row.userId, speakerName: row.name });
    return [...latest.values()];
}
/** The distinct speaker names of the messages (as the record has them). v0.8.15.60: chatId null = every chat. */
export function indexedSpeakerNames(dir: string, chatId: string | null): string[] {
    const db = openChatIndex(dir, chatId ?? undefined);
    const rows = chatId === null
        ? db.prepare("SELECT DISTINCT speaker_name AS name FROM lines WHERE kind = 'message' AND speaker_name IS NOT NULL").all()
        : db.prepare("SELECT DISTINCT speaker_name AS name FROM lines WHERE chat_id = ? AND kind = 'message' AND speaker_name IS NOT NULL").all(chatId);
    return (rows as Array<{ name: string }>).map((row) => row.name);
}
/** The messages of these speakers (by their recorded names), in record order. v0.8.15.60: chatId null = every chat. */
export function indexedMessagesBySpeakerNames(dir: string, chatId: string | null, names: readonly string[]): IndexedLine[] {
    if (!names.length) return [];
    const db = openChatIndex(dir, chatId ?? undefined);
    const rows: Record<string, unknown>[] = [];
    for (let at = 0; at < names.length; at += 500) {
        const slice = names.slice(at, at + 500);
        rows.push(...((chatId === null
            ? db.prepare(`${SELECT} WHERE kind = 'message' AND speaker_name IN (${slice.map(() => "?").join(",")})`).all(...slice)
            : db.prepare(`${SELECT} WHERE chat_id = ? AND kind = 'message' AND speaker_name IN (${slice.map(() => "?").join(",")})`).all(chatId, ...slice)) as Record<string, unknown>[]));
    }
    return rows.map(toLine).sort(byChatAndOffset);
}
const byChatAndOffset = (a: IndexedLine, b: IndexedLine): number => a.chatId.localeCompare(b.chatId) || a.offset - b.offset;
/** The last message of a speaker, or the last one of none of the given speakers. */
export function indexedLastMessageBySpeaker(dir: string, chatId: string, speaker: { is: string } | { isNot: readonly string[] }): IndexedLine | undefined {
    const db = openChatIndex(dir, chatId);
    const raw = ("is" in speaker
        ? db.prepare(`${SELECT} WHERE chat_id = ? AND kind = 'message' AND speaker_id = ? ORDER BY offset DESC LIMIT 1`).get(chatId, speaker.is)
        : db.prepare(`${SELECT} WHERE chat_id = ? AND kind = 'message' AND speaker_id IS NOT NULL AND speaker_id NOT IN (${speaker.isNot.map(() => "?").join(",")}) ORDER BY offset DESC LIMIT 1`).get(chatId, ...speaker.isNot)
    ) as Record<string, unknown> | undefined;
    return raw ? toLine(raw) : undefined;
}
/**
 * The lines with these rowids, in record order (v0.8.15.60: chatId null = the rowids may be of any chat; the lines come
 * by chat, then in record order, each with its chatId). A rowid of another chat than the given one is not returned.
 */
export function indexedLinesByRowid(dir: string, chatId: string | null, rowids: Iterable<number>): IndexedLine[] {
    const db = openChatIndex(dir, chatId ?? undefined);
    const ids = [...new Set(rowids)];
    const rows: Record<string, unknown>[] = [];
    for (let at = 0; at < ids.length; at += 500) {
        const slice = ids.slice(at, at + 500);
        rows.push(...((chatId === null
            ? db.prepare(`${SELECT} WHERE rowid IN (${slice.map(() => "?").join(",")})`).all(...slice)
            : db.prepare(`${SELECT} WHERE chat_id = ? AND rowid IN (${slice.map(() => "?").join(",")})`).all(chatId, ...slice)) as Record<string, unknown>[]));
    }
    return rows.map(toLine).sort(byChatAndOffset);
}
export function indexedLineCount(dir: string, chatId: string, kind?: string): number {
    const db = openChatIndex(dir, chatId);
    const raw = (kind ? db.prepare("SELECT COUNT(*) AS n FROM lines WHERE chat_id = ? AND kind = ?").get(chatId, kind) : db.prepare("SELECT COUNT(*) AS n FROM lines WHERE chat_id = ?").get(chatId)) as { n: number };
    return Number(raw.n);
}
/** The last `count` lines of these kinds in record order (oldest first). */
export function indexedTail(dir: string, chatId: string, count: number, kinds?: readonly string[]): IndexedLine[] {
    if (kinds && !kinds.length) return [];
    const where = kinds ? `AND kind IN (${kinds.map(() => "?").join(",")})` : "";
    const rows = openChatIndex(dir, chatId).prepare(`${SELECT} WHERE chat_id = ? ${where} ORDER BY offset DESC LIMIT ?`)
        .all(chatId, ...(kinds ?? []), Math.max(0, Math.trunc(count))) as Record<string, unknown>[];
    return rows.map(toLine).reverse();
}
/** The lines around a line (by record order within its chat), `radius` on each side, of the given kinds. */
export function indexedNeighbours(dir: string, chatId: string, rowid: number, radius: number, kinds: readonly string[]): { before: IndexedLine[]; after: IndexedLine[] } {
    const db = openChatIndex(dir, chatId);
    const marks = kinds.map(() => "?").join(",");
    const centre = db.prepare("SELECT offset FROM lines WHERE chat_id = ? AND rowid = ?").get(chatId, rowid) as { offset: number } | undefined;
    if (!centre) return { before: [], after: [] };
    const before = (db.prepare(`${SELECT} WHERE chat_id = ? AND offset < ? AND kind IN (${marks}) ORDER BY offset DESC LIMIT ?`).all(chatId, centre.offset, ...kinds, radius) as Record<string, unknown>[]).map(toLine).reverse();
    const after = (db.prepare(`${SELECT} WHERE chat_id = ? AND offset > ? AND kind IN (${marks}) ORDER BY offset LIMIT ?`).all(chatId, centre.offset, ...kinds, radius) as Record<string, unknown>[]).map(toLine);
    return { before, after };
}

/**
 * For each search term (a trigram of compacted text, or a shorter text), the rowids of the lines whose text holds it;
 * summed per line: how many of the terms a line holds (direct-chat-archive.ts counts the same way over the whole file).
 * v0.8.15.60: chatId null = every chat (one query over the one index; the rowids are of any chat).
 */
export function countTermMatches(dir: string, chatId: string | null, terms: readonly string[]): Map<number, number> {
    const db = openChatIndex(dir, chatId ?? undefined);
    const counts = new Map<number, number>();
    const byTrigram = chatId === null
        ? db.prepare("SELECT rowid FROM line_text WHERE line_text MATCH ?")
        : db.prepare("SELECT rowid FROM line_text WHERE line_text MATCH ? AND rowid IN (SELECT rowid FROM lines WHERE chat_id = ?)");
    const byLike = chatId === null
        ? db.prepare("SELECT rowid FROM line_text WHERE text LIKE ? ESCAPE '\\'")
        : db.prepare("SELECT rowid FROM line_text WHERE text LIKE ? ESCAPE '\\' AND rowid IN (SELECT rowid FROM lines WHERE chat_id = ?)");
    const scope = chatId === null ? [] : [chatId];
    for (const term of new Set(terms)) {
        if (!term) continue;
        const rows = (Array.from(term).length >= 3
            ? byTrigram.all(`"${term.replace(/"/gu, "\"\"")}"`, ...scope)
            : byLike.all(`%${term.replace(/[\\%_]/gu, (c) => `\\${c}`)}%`, ...scope)) as Array<{ rowid: number }>;
        for (const row of rows) counts.set(Number(row.rowid), (counts.get(Number(row.rowid)) ?? 0) + 1);
    }
    return counts;
}
/** v0.8.15.51: the counters of the searchable text (BM25's N and average length). v0.8.15.60: of every chat, in the one index. */
export function searchableTextStats(dir: string): { lines: number; chars: number } {
    const db = openChatIndex(dir);
    return { lines: Number(metaValue(db, "searchable_lines") ?? 0), chars: Number(metaValue(db, "text_chars_total") ?? 0) };
}
/**
 * v0.8.15.51: for each term, how many lines hold it (the vocabulary of the full-text index; a term shorter than a
 * trigram is counted with LIKE): BM25's document frequency. v0.8.15.60: over every chat, from the one vocabulary.
 */
export function termLineCounts(dir: string, terms: readonly string[]): Map<string, number> {
    const db = openChatIndex(dir);
    const byVocab = db.prepare("SELECT doc FROM line_text_vocab WHERE term = ?");
    const byLike = db.prepare("SELECT COUNT(*) AS n FROM line_text WHERE text LIKE ? ESCAPE '\\'");
    const counts = new Map<string, number>();
    for (const term of new Set(terms)) {
        if (!term) continue;
        const row = (Array.from(term).length >= 3
            ? byVocab.get(term) as { doc: number } | undefined
            : { doc: (byLike.get(`%${term.replace(/[\\%_]/gu, (c) => `\\${c}`)}%`) as { n: number }).n });
        counts.set(term, Number(row?.doc ?? 0));
    }
    return counts;
}
/**
 * v0.8.19.137 (E19136-02): the newest `limit` lines of one kind whose text holds this text (as searchLines, of three letters or
 * more), of every chat but `notChatId`; newest (highest rowid) first. SQLite stops at the limit; searchLines with
 * indexedLinesByRowid fetched every matching line, as many as the record had, on every turn.
 * T295: only those older than the line `before` (its rowid), where a narrower look ended, so a wider look reads no line again.
 */
export function newestLinesHolding(dir: string, text: string, kind: string, notChatId: string, limit: number, before = Number.MAX_SAFE_INTEGER, inChatIds?: readonly string[]): IndexedLine[] {
    const term = compactSearchText(text);
    if (Array.from(term).length < 3) return [];
    // T295 (A77-05): `inChatIds` = only those chats' lines (the chats the conversation names)
    const rows = openChatIndex(dir).prepare(`${SELECT} WHERE kind = ? AND chat_id <> ?${inChatIds === undefined ? "" : ` AND chat_id IN (${inChatIds.map(() => "?").join(",")})`} AND rowid < ? AND rowid IN (SELECT rowid FROM line_text WHERE line_text MATCH ?) ORDER BY rowid DESC LIMIT ?`)
        .all(kind, notChatId, ...(inChatIds === undefined ? [] : inChatIds), before, `"${term.replace(/"/gu, "\"\"")}"`, Math.max(0, Math.trunc(limit))) as Record<string, unknown>[];
    return rows.map(toLine);
}
/** The lines whose text (messages, unspoken decisions) holds this text (a substring search for a screen). chatId null = every chat. */
export function searchLines(dir: string, chatId: string | null, query: string): Set<number> {
    const compact = compactSearchText(query);
    if (!compact) return new Set();
    return new Set(countTermMatches(dir, chatId, [compact]).keys());
}

/** Reads one line of the record at its indexed place. */
export function readIndexedLine(dir: string, chatId: string, line: Pick<IndexedLine, "offset" | "length" | "id">): string {
    const fd = openSync(chatRecordPath(dir, chatId), "r");
    try {
        const size = fstatSync(fd).size;
        if (line.offset + line.length > size) throw new ChatIndexError("chat_index_ahead", `The chat index of ${chatId} points past the end of the record (line ${line.id ?? "?"}); rebuild the index with the migration tool.`);
        const buffer = Buffer.alloc(line.length);
        readSync(fd, buffer, 0, line.length, line.offset);
        return buffer.toString("utf8");
    } finally { closeSync(fd); }
}
export function readIndexedLines(dir: string, chatId: string, lines: ReadonlyArray<Pick<IndexedLine, "offset" | "length" | "id">>): string[] {
    if (!lines.length) return [];
    const fd = openSync(chatRecordPath(dir, chatId), "r");
    try {
        const size = fstatSync(fd).size;
        return lines.map((line) => {
            if (line.offset + line.length > size) throw new ChatIndexError("chat_index_ahead", `The chat index of ${chatId} points past the end of the record (line ${line.id ?? "?"}); rebuild the index with the migration tool.`);
            const buffer = Buffer.alloc(line.length);
            readSync(fd, buffer, 0, line.length, line.offset);
            return buffer.toString("utf8");
        });
    } finally { closeSync(fd); }
}

/**
 * v0.8.15.60: a chat's part of the index goes with its record: renamed (the record was moved to another chat ID) or
 * removed (the record was removed). Returns false when the index does not hold the chat (or there is no index).
 */
export function moveChatIndex(dir: string, fromChatId: string, toChatId: string): boolean {
    safeChatId(toChatId);
    if (!hasChatIndex(dir, fromChatId)) return false;
    const db = openChatIndex(dir);
    db.exec("BEGIN;");
    try {
        clearChat(db, toChatId); // whatever the index held under the new ID goes (its counters too)
        db.prepare("DELETE FROM chats WHERE chat_id = ?").run(toChatId);
        db.prepare("UPDATE chats SET chat_id = ? WHERE chat_id = ?").run(toChatId, fromChatId);
        db.prepare("UPDATE lines SET chat_id = ? WHERE chat_id = ?").run(toChatId, fromChatId);
        db.exec("COMMIT;");
    } catch (error) { db.exec("ROLLBACK;"); throw error; }
    return true;
}
export function removeChatIndex(dir: string, chatId: string): boolean {
    if (!hasChatIndex(dir, chatId)) return false;
    const db = openChatIndex(dir);
    db.exec("BEGIN;");
    try { clearChat(db, chatId); db.prepare("DELETE FROM chats WHERE chat_id = ?").run(chatId); db.exec("COMMIT;"); }
    catch (error) { db.exec("ROLLBACK;"); throw error; }
    return true;
}
