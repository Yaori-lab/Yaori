import { createHash } from "node:crypto";
import { extractAttachmentText, isRememberableAttachmentId, rememberAkaneChatAttachment } from "./attachments.ts";
import type { AttachmentRef } from "./types.ts";

/**
 * v0.8.22.2: the files that came with a reminder of Akane Chat that is no entry of the calendar (Yaori's notice of its errors:
 * Akane Chat's error-notices.ts). A reminder says in its summary what it is about; what it is about is in a file of the chat,
 * carried by the event (`attachments`, each with its text: no message of the chat refers to it, so it cannot be asked for).
 * The Character keeps it as it keeps every attachment it read on Akane Chat (attachments.ts) and opens it when it chooses to
 * (Deliberate Look offers it among the files of the chat).
 * Kept in memory only, for the chats of this run (R06: what the bulletin board says while connected is not stored; R07: no new
 * place of memory: the file itself is in the Character's attachments, where every attachment it read is). After a restart the
 * reminder is still there with its summary; that a file came with it is no longer known.
 */
export type NoticeFile = { ref: AttachmentRef; at: string };
const files = new Map<string, NoticeFile[]>();

/** A file as an event carries it: the reference of Akane Chat's attachment and its text. */
export type CarriedFile = { ref: AttachmentRef; text: string };
/** The files an event carries (`attachments`: none when the field is not there); anything else is not Akane Chat's shape. */
export function noticeFilesOfPayload(value: unknown): CarriedFile[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new Error("schedule.reminder attachments must be a list.");
    return value.map(carriedFile);
}
function carriedFile(item: unknown): CarriedFile {
    const raw = item as (Partial<AttachmentRef> & { text?: unknown }) | null;
    if (!raw || typeof raw.id !== "string" || typeof raw.name !== "string" || !raw.name || typeof raw.mimeType !== "string" || typeof raw.text !== "string") {
        throw new Error("schedule.reminder attachments must each have id, name, mimeType, size and text.");
    }
    const size = Buffer.byteLength(raw.text, "utf8");
    if (!isRememberableAttachmentId(raw.id) || raw.size !== size) throw new Error("schedule.reminder attachments must each be an attachment of Akane Chat whose size is that of its text.");
    return { ref: { id: raw.id, name: raw.name, mimeType: raw.mimeType, size }, text: raw.text };
}
/**
 * Keeps the files as attachments the Character read on Akane Chat (attachments.ts: the same record, read the same way, so its
 * usual way of opening an attachment finds them), then remembers that they came with a notice of this chat.
 */
export async function keepNoticeFiles(chatId: string, carried: readonly CarriedFile[], at: string, keep: number): Promise<void> {
    for (const { ref, text } of carried) {
        const bytes = Buffer.from(text, "utf8");
        await rememberAkaneChatAttachment(ref, bytes, extractAttachmentText(ref.name, bytes), { chatId, etag: `"sha256:${createHash("sha256").update(bytes).digest("hex")}"` });
    }
    noteNoticeFiles(chatId, carried.map((item) => item.ref), at, keep);
}
/** Remembers them for the chat, the newest first, each once, at most `keep` (as many as are offered of a chat: the caller's number). */
export function noteNoticeFiles(chatId: string, refs: readonly AttachmentRef[], at: string, keep: number): void {
    if (!refs.length) return;
    const ids = new Set(refs.map((ref) => ref.id));
    const kept = (files.get(chatId) ?? []).filter((item) => !ids.has(item.ref.id));
    files.set(chatId, [...refs.map((ref) => ({ ref, at })), ...kept].slice(0, keep));
}
export function noticeFilesOf(chatId: string): NoticeFile[] { return [...(files.get(chatId) ?? [])]; }
/** A chat the Character is no longer in. */
export function forgetNoticeFiles(chatId: string): void { files.delete(chatId); }
