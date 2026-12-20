/**
 * v0.8.15.65: a Misskey note as the Character remembers it — a message of the thread's chat, in the shape of every
 * other remembered message (storage.ts StoredMessage). What the Character reads of a note: its text, its content
 * warning (as `[CW: …]` before the text), the note it quotes (as `[QUOTE of @name: …]` after the text) and its files
 * (as attachments, read in a later version). A plain renote (no text, no CW, no file of its own) is not a message and
 * is not remembered.
 */
import type { AttachmentRef, StoredMessage } from "../types.ts";
import type { MisskeyNote, MisskeyUser } from "./misskey-api.ts";

export const MAX_NOTE_SPEAKER_NAME = 200;
const MAX_QUOTE_EXCERPT = 200;

/** The handle as Misskey shows it: `@username` on the Character's own server, `@username@host` elsewhere. */
export function misskeyHandle(user: Pick<MisskeyUser, "username" | "host">): string {
    return user.host ? `@${user.username}@${user.host}` : `@${user.username}`;
}

/** The name the Character remembers the speaker by: the display name, then the handle in parentheses. */
export function misskeySpeakerName(user: MisskeyUser): string {
    const handle = misskeyHandle(user);
    const name = (user.name ?? "").replace(/\s+/gu, " ").trim();
    const full = name && name !== user.username ? `${name} (${handle})` : handle;
    return full.length > MAX_NOTE_SPEAKER_NAME ? full.slice(0, MAX_NOTE_SPEAKER_NAME) : full;
}

/** The speaker's ID in the Character's memory: the venue, then Misskey's user ID (never confused with Akane Chat's people). */
export function misskeySpeakerId(venueId: string, userId: string): string { return `${venueId}:${userId}`; }

export function isPlainRenote(note: MisskeyNote): boolean {
    return Boolean(note.renoteId) && !(note.text ?? "").trim() && !(note.cw ?? "").trim() && !(note.files?.length);
}

function excerpt(note: MisskeyNote): string {
    const text = [note.cw ? `[CW: ${note.cw}]` : "", note.text ?? ""].filter(Boolean).join(" ").replace(/\s+/gu, " ").trim();
    return text.length > MAX_QUOTE_EXCERPT ? `${text.slice(0, MAX_QUOTE_EXCERPT - 1)}…` : text;
}

/** The text the Character reads: `[CW: …]` on its own line before the text, `[QUOTE of @name: …]` after it. */
export function misskeyNoteContent(note: MisskeyNote): string {
    const parts: string[] = [];
    if (note.cw?.trim()) parts.push(`[CW: ${note.cw.trim()}]`);
    if (note.text?.trim()) parts.push(note.text);
    if (note.renoteId && note.renote) parts.push(`[QUOTE of ${misskeyHandle(note.renote.user)}: ${excerpt(note.renote) || "(no text)"}]`);
    else if (note.renoteId) parts.push(`[QUOTE of a note that could not be read: ${note.renoteId}]`);
    return parts.join("\n");
}

/** v0.8.23.2 (T101; no limit on size): every file of the note, each under its whole name (the 9th on were dropped, a name cut at 240 characters). */
export function misskeyAttachments(note: MisskeyNote): AttachmentRef[] | undefined {
    if (!note.files) return undefined;
    const files = note.files.flatMap((file) => {
        if (!file || typeof file.id !== "string" || !file.id || typeof file.name !== "string") return [];
        const size = Number.isSafeInteger(file.size) && file.size > 0 ? file.size : 1;
        return [{ id: file.id, name: file.name.trim() || file.id, mimeType: typeof file.type === "string" && file.type ? file.type : "application/octet-stream", size }];
    });
    return files.length ? files : undefined;
}

/** Whether a note (its shape as the API gives it) can be read at all: the fields every note has. */
export function isMisskeyNote(value: unknown): value is MisskeyNote {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const note = value as Record<string, unknown>;
    return noteIdentified(note) && noteAuthor(note.user) && NOTE_OPTIONAL_TEXTS.every((key) => optionalText(note[key]));
}
/** v0.8.23.19 (T54, out of isMisskeyNote by role): the fields a note may leave out or give as null, a text when given. */
const NOTE_OPTIONAL_TEXTS = ["text", "cw", "replyId", "renoteId"] as const;
/** v0.8.23.19 (T54): the note's own ID, when it was made and whose it is. */
function noteIdentified(note: Record<string, unknown>): boolean {
    return nonEmptyText(note.id) && typeof note.createdAt === "string" && !Number.isNaN(Date.parse(note.createdAt)) && nonEmptyText(note.userId);
}
/** v0.8.23.19 (T54): the note's author as the API gives it (its ID and user name). */
function noteAuthor(value: unknown): boolean {
    if (!value || typeof value !== "object") return false;
    const user = value as Record<string, unknown>;
    return typeof user.id === "string" && typeof user.username === "string";
}
function optionalText(value: unknown): boolean { return value === null || value === undefined || typeof value === "string"; }
function nonEmptyText(value: unknown): boolean { return typeof value === "string" && value.length > 0; }

/**
 * The note as a remembered message of `chatId`. The Character's own notes (its account's user ID) are remembered under
 * its own ID like what it says in Akane Chat; everyone else under the venue's speaker ID.
 */
export function misskeyNoteToStored(note: MisskeyNote, options: { chatId: string; venueId: string; characterId: string; selfUserId: string }): StoredMessage {
    const own = note.userId === options.selfUserId;
    const attachments = misskeyAttachments(note);
    return {
        id: note.id,
        chatId: options.chatId,
        speakerId: own ? options.characterId : misskeySpeakerId(options.venueId, note.userId),
        speakerName: misskeySpeakerName(note.user),
        timestamp: new Date(note.createdAt).toISOString(),
        content: misskeyNoteContent(note),
        ...(attachments ? { attachments } : {}),
    };
}
