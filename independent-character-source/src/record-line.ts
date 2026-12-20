import { isTornJsonlLine } from "./durable-file.ts";
import { storedRecordLine } from "./chat-index.ts";
import { storedJsonOf } from "./stored-file.ts";

/**
 * v0.8.22.32 (R10, R13): one line of a chat's record (data/chats/<chat>.jsonl), parsed as every reader parses it, through the
 * one entry (stored-file.ts): a line is a JSON object that is a message or a record (v0.8.22.33: chat-index.ts storedRecordLine). A line that is not is an error of stored data that says where it is
 * (`source`: the file and the place), as any stored data that cannot be read. Only what a power cut or a forced end leaves
 * (zeros, or a line that does not end as a record ends: durable-file.ts isTornJsonlLine) is skipped with a warning (null).
 * Two readers that took lines from the index's places (the edits of a chat, the attachments Deliberate Look offers) had a
 * parse of their own, and a line that could not be read was "nothing there" without a word.
 * v0.8.15.19 (B5): two records joined on one line (`}{`) are an error like any other (no recovery).
 */
export function parseRecordLine<T extends object>(line: string, source: string): T | null {
    if (isTornJsonlLine(line)) {
        // v0.8.13.8.4: what a power cut or a forced end leaves is skipped, not fatal.
        console.warn(`[Storage] skipped an unfinished record (power cut or forced end): ${source}`);
        return null;
    }
    return wholeRecordLine<T>(line, source);
}
/**
 * A line that must be a whole record: one the reader needs as it is (a message looked up by its ID or its turn, a memory
 * read at its place). Anything else is an error of stored data that says where the line is.
 */
export function wholeRecordLine<T extends object>(line: string, source: string): T {
    return storedJsonOf(line, source, storedRecordLine) as T; // v0.8.22.33: a message or a record, the shape the index reads a line with
}
