import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { StoredMessage } from "./types.ts";
import { DEFAULT_SEMANTIC_KNOWLEDGE_DIR, semanticKnowledgeDbPath } from "./semantic-knowledge-db.ts";
import { requiredColumn } from "./stored-column.ts";
import { StoredDataError, storedCount, storedShape } from "./stored-file.ts";

export const MIN_SELF_SPEECH_GAP_MS = 3_000;
/** How long is left of the gap after its utterance completed at `completedAtMs` before it speaks again (0 or less: none). */
export function selfSpeechGapLeft(completedAtMs: number, now = Date.now()): number {
    return completedAtMs + MIN_SELF_SPEECH_GAP_MS - now;
}
export const MAX_CONSECUTIVE_SELF_SPEECH = 2;
export type SpeechTraffic = {
    schema: 1;
    characterId: string;
    lastSpeechCompletedAtMs: number;
    consecutiveSelfSpeechCount: number;
    cursors: Record<string, { index: number; messageId: string }>;
};
/** The Character's own public utterance (a USER identity always wins over a coincident speaker id). */
export function isSelfSpeech(message: StoredMessage, characterId: string): boolean {
    return !message.userId && message.speakerId === characterId;
}
/**
 * v0.8.13.55: someone else has the last word in this chat, so a reply from the Character would be an answer, not a
 * monologue. The self-speech allowance limits monologue only; it never keeps the Character from considering a chat
 * in which it is being waited for (it may still choose silence).
 */
export function awaitsReply(history: readonly StoredMessage[], characterId: string): boolean {
    const last = history.at(-1);
    return Boolean(last) && !isSelfSpeech(last!, characterId);
}
/** For the entry: the cursors as they are kept (speech_traffic_state.cursors_json): for each chat, how far its messages were seen. */
const STORED_CURSORS = storedShape<SpeechTraffic["cursors"]>({ "*": { index: storedCount, messageId: "string" } });

export function emptySpeechTraffic(characterId: string): SpeechTraffic {
    return { schema: 1, characterId, lastSpeechCompletedAtMs: 0, consecutiveSelfSpeechCount: 0, cursors: Object.create(null) };
}
/** Ingress order is recognition order. Old history and duplicate delivery never reset a counter. */
export function recognizeSpeechHistory(
    state: SpeechTraffic, chatId: string, history: readonly StoredMessage[],
    canRecognize: (message: StoredMessage) => boolean, now = Date.now(),
): boolean {
    const cursor = state.cursors[chatId];
    let start = 0;
    if (cursor) {
        if (history[cursor.index]?.id === cursor.messageId) start = cursor.index + 1;
        else {
            const position = history.findIndex((message) => message.id === cursor.messageId);
            // Stale snapshots cannot rewind recognition. Explicit archive replacement is
            // rebased on runtime reinitialization, not treated as a new external utterance.
            if (position < 0) return false;
            start = position + 1;
        }
    }
    let changed = false;
    for (let index = start; index < history.length; index++) {
        const message = history[index]!;
        state.cursors[chatId] = { index, messageId: message.id };
        changed = true;
        if (!canRecognize(message)) continue;
        if (!message.userId && message.speakerId === state.characterId) {
            state.consecutiveSelfSpeechCount = Math.min(MAX_CONSECUTIVE_SELF_SPEECH, state.consecutiveSelfSpeechCount + 1);
            const timestamp = Date.parse(message.timestamp);
            state.lastSpeechCompletedAtMs = Math.max(state.lastSpeechCompletedAtMs, Number.isFinite(timestamp) ? timestamp : now);
        } else {
            state.consecutiveSelfSpeechCount = 0;
        }
    }
    return changed;
}

export class SpeechTrafficStore {
    private readonly rootDir: string;
    constructor(rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR) { this.rootDir = rootDir; }
    private dbPath(characterId: string): string { return semanticKnowledgeDbPath(characterId, this.rootDir); }
    /** Whose a state is, and its numbers (the row's columns beside the cursors); the cursors' one shape is STORED_CURSORS. */
    private static checkRow(state: Omit<SpeechTraffic, "cursors">, characterId: string): void {
        if (state.schema !== 1 || state.characterId !== characterId || !Number.isFinite(state.lastSpeechCompletedAtMs) || state.lastSpeechCompletedAtMs < 0
            || !Number.isInteger(state.consecutiveSelfSpeechCount) || state.consecutiveSelfSpeechCount < 0
            || state.consecutiveSelfSpeechCount > MAX_CONSECUTIVE_SELF_SPEECH) {
            throw new Error("Invalid Speech Intent traffic state for " + characterId);
        }
    }
    /** A state about to be saved: its row and its cursors as they are kept. */
    private static validate(state: SpeechTraffic, characterId: string): SpeechTraffic {
        SpeechTrafficStore.checkRow(state, characterId);
        try { return { ...state, cursors: Object.assign(Object.create(null), STORED_CURSORS(state.cursors)) }; }
        catch { throw new Error("Invalid Speech Intent traffic state for " + characterId); }
    }
    async load(characterId: string): Promise<SpeechTraffic | null> {
        const dbPath = this.dbPath(characterId);
        if (!existsSync(dbPath)) return null;
        const db = new DatabaseSync(dbPath, { readOnly: true });
        try {
            db.exec("PRAGMA query_only = ON; PRAGMA busy_timeout = 50;");
            const hasTable = db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name='speech_traffic_state'").get();
            if (!hasTable) return null;
            const row = db.prepare(`SELECT schema_version, character_id, last_speech_completed_at_ms,
                consecutive_self_speech_count, cursors_json FROM speech_traffic_state WHERE singleton=1`).get() as Record<string, unknown> | undefined;
            if (!row) return null;
            // v0.8.22.36 (R10): the column through the one entry, and a state that is not one as it is kept is the error of
            // stored data, which says the table (it was an error that named neither).
            const cursors = requiredColumn(row.cursors_json, `speech_traffic_state.cursors_json of ${characterId}`, STORED_CURSORS);
            const state = {
                schema: Number(row.schema_version) as 1,
                characterId: String(row.character_id),
                lastSpeechCompletedAtMs: Number(row.last_speech_completed_at_ms),
                consecutiveSelfSpeechCount: Number(row.consecutive_self_speech_count),
            };
            try { SpeechTrafficStore.checkRow(state, characterId); }
            catch { throw new StoredDataError(`speech_traffic_state of ${characterId}`, "its Character or its numbers are not those of a state as it is kept"); }
            return { ...state, cursors: Object.assign(Object.create(null), cursors) };
        } finally { db.close(); }
    }
    async save(state: SpeechTraffic): Promise<void> {
        const checked = SpeechTrafficStore.validate(state, state.characterId);
        const dbPath = this.dbPath(checked.characterId);
        await mkdir(path.dirname(dbPath), { recursive: true });
        const db = new DatabaseSync(dbPath);
        try {
            db.exec(`PRAGMA busy_timeout = 5000;
                PRAGMA journal_mode = WAL;
                PRAGMA synchronous = NORMAL;
                CREATE TABLE IF NOT EXISTS speech_traffic_state (
                    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
                    schema_version INTEGER NOT NULL CHECK(schema_version=1),
                    character_id TEXT NOT NULL,
                    last_speech_completed_at_ms INTEGER NOT NULL CHECK(last_speech_completed_at_ms>=0),
                    consecutive_self_speech_count INTEGER NOT NULL CHECK(consecutive_self_speech_count BETWEEN 0 AND 2),
                    cursors_json TEXT NOT NULL
                );`);
            const existing = db.prepare("SELECT character_id FROM speech_traffic_state WHERE singleton=1").get() as { character_id?: unknown } | undefined;
            if (existing && String(existing.character_id) !== checked.characterId) {
                throw new Error("Invalid Speech Intent traffic state for " + checked.characterId);
            }
            db.exec("BEGIN IMMEDIATE;");
            try {
                db.prepare(`INSERT INTO speech_traffic_state(singleton,schema_version,character_id,last_speech_completed_at_ms,
                    consecutive_self_speech_count,cursors_json) VALUES(1,?,?,?,?,?)
                    ON CONFLICT(singleton) DO UPDATE SET schema_version=excluded.schema_version, character_id=excluded.character_id,
                    last_speech_completed_at_ms=excluded.last_speech_completed_at_ms,
                    consecutive_self_speech_count=excluded.consecutive_self_speech_count, cursors_json=excluded.cursors_json`).run(
                    checked.schema, checked.characterId, checked.lastSpeechCompletedAtMs,
                    checked.consecutiveSelfSpeechCount, JSON.stringify(checked.cursors));
                db.exec("COMMIT;");
            } catch (error) {
                try { db.exec("ROLLBACK;"); } catch { /* Preserve the original write error. */ }
                throw error;
            }
        } finally { db.close(); }
    }
}
