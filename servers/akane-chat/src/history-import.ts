import type { ChatDefinition, StoredMessage } from "./types.ts";
import type { UserProfile } from "./config.ts";
import { HistoryImportError } from "./storage.ts";

/**
 * POST /api/admin/chats/:chatId/history-import — chat history imported from another chat app (D4C, the SillyTavern
 * migration). Only this checks and shapes a chunk; storage.ts appendImportedHistory writes it.
 *
 * Request: { expectedLastId: string | null, messages: [{ id, speakerId, speakerName?, userId?, timestamp, content }] }.
 * - speakerId is a current member of the chat (a Character), or "user" with the userId of an existing USER; a USER
 *   message gets that USER's birth date and sex like a message written in Akane Chat.
 * - id: 1-80 letters, digits, '-' or '_' (D4C derives them from the source, so a re-run produces the same IDs).
 * - timestamp: an ISO 8601 instant; the chunk never goes back in time (checked against the chat in storage.ts).
 * Every stored message carries historyImport: true.
 */
export const HISTORY_IMPORT_MAX_MESSAGES = 2000;
const MESSAGE_ID = /^[A-Za-z0-9_-]{1,80}$/u;
const FIELDS = new Set(["id", "speakerId", "speakerName", "userId", "timestamp", "content"]);
/** A chunk refused for its form (400 invalid_request): the one place this answer is made. */
const bad = (message: string): HistoryImportError => new HistoryImportError(400, "invalid_request", message);

export function validateHistoryImport(body: unknown, chat: ChatDefinition, userProfile: (id: string) => UserProfile | undefined): { expectedLastId: string | null; messages: StoredMessage[] } {
    if (!body || typeof body !== "object" || Array.isArray(body)) throw bad("Expected an object.");
    const input = body as Record<string, unknown>;
    const expectedLastId = input.expectedLastId === null || input.expectedLastId === undefined ? null : input.expectedLastId;
    if (expectedLastId !== null && (typeof expectedLastId !== "string" || !expectedLastId)) throw bad("expectedLastId must be a message ID or null.");
    if (!Array.isArray(input.messages) || input.messages.length === 0 || input.messages.length > HISTORY_IMPORT_MAX_MESSAGES) {
        throw bad(`messages must be an array of 1 to ${HISTORY_IMPORT_MAX_MESSAGES} messages.`);
    }
    const messages = input.messages.map((raw, index): StoredMessage => importedMessage(raw, `messages[${index}]`, chat, userProfile));
    return { expectedLastId: expectedLastId as string | null, messages };
}

/** One message of a chunk: its own fields checked (the object, its fields, its ID, its time, its text). */
function checkedItem(raw: unknown, where: string): { item: Record<string, unknown>; id: string; timestamp: string; content: string } {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw bad(`${where} must be an object.`);
    const item = raw as Record<string, unknown>;
    for (const key of Object.keys(item)) if (!FIELDS.has(key)) throw bad(`${where}: unknown field '${key}'.`);
    const id = typeof item.id === "string" ? item.id : "";
    if (!MESSAGE_ID.test(id)) throw bad(`${where}.id is invalid.`);
    const timestamp = typeof item.timestamp === "string" ? item.timestamp : "";
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/u.test(timestamp) || !Number.isFinite(Date.parse(timestamp))) throw bad(`${where}.timestamp must be an ISO 8601 instant.`);
    if (typeof item.content !== "string") throw bad(`${where}.content must be text.`); // v0.8.22.108 (T87): of any length (was at most 200,000 characters)
    return { item, id, timestamp, content: item.content };
}

/** One message of a chunk as it is stored: a USER's (with that USER's birth date and sex) or a member Character's. */
function importedMessage(raw: unknown, where: string, chat: ChatDefinition, userProfile: (id: string) => UserProfile | undefined): StoredMessage {
    const { item, id, timestamp, content } = checkedItem(raw, where);
    const speakerName = typeof item.speakerName === "string" ? item.speakerName.trim().slice(0, 200) : "";
    const iso = new Date(Date.parse(timestamp)).toISOString();
    if (item.speakerId === "user") return importedUserMessage(item, where, { id, chatId: chat.id, speakerName, iso, content }, userProfile);
    if (item.userId !== undefined) throw bad(`${where}.userId is only for USER messages.`);
    const speakerId = typeof item.speakerId === "string" ? item.speakerId : "";
    if (!chat.participantIds.includes(speakerId)) throw new HistoryImportError(409, "not_member", `${where}: ${speakerId || "(none)"} is not a member of this chat.`);
    return { id, chatId: chat.id, speakerId, ...(speakerName ? { speakerName } : {}), timestamp: iso, content, historyImport: true };
}

/** A USER's message of a chunk: the USER must exist; the message gets that USER's birth date and sex. */
function importedUserMessage(item: Record<string, unknown>, where: string, message: { id: string; chatId: string; speakerName: string; iso: string; content: string }, userProfile: (id: string) => UserProfile | undefined): StoredMessage {
    const { id, chatId, speakerName, iso, content } = message;
    const user = typeof item.userId === "string" ? userProfile(item.userId) : undefined;
    if (!user) throw new HistoryImportError(409, "unknown_user", `${where}: USER ${String(item.userId ?? "(none)")} does not exist.`);
    return {
        id, chatId, speakerId: "user", userId: user.id, speakerName: speakerName || user.name, ...(user.birthDate ? { userBirthDate: user.birthDate } : {}), // v0.8.19.48
        ...(user.sex ? { userSex: user.sex } : {}), timestamp: iso, content, historyImport: true,
    };
}
