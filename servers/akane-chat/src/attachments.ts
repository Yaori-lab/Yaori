import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { AttachmentRef } from "./types.ts";
import { checkAttachmentRef } from "./attachment-ref.ts";
import { writeFileDurable } from "./durable-file.ts";
import { storedCount, storedJson, storedOneOf, storedShape } from "./stored-file.ts";

/** File types the Characters can read (the same list as independent-character-source/src/attachments.ts). */
export const SUPPORTED_ATTACHMENT_EXTENSIONS = [
    ".c", ".cc", ".cjs", ".cpp", ".css", ".csv", ".docx", ".epub", ".h", ".hpp", ".htm", ".html", ".java", ".js", ".json", ".jsx",
    ".log", ".markdown", ".md", ".mjs", ".pdf", ".png", ".py", ".sql", ".ts", ".tsv", ".tsx", ".txt", ".xml", ".yaml", ".yml", // v0.8.15.97: .pdf; v0.8.15.170: .png (shown in the chat)
];
/** v0.8.15.170: the attachment kinds the chat shows as pictures (GET /api/attachments/{id}). */
export const IMAGE_ATTACHMENT_EXTENSIONS = [".png"] as const;
const ROOT = path.resolve("data/attachments");
const SAFE_ID = /^[a-f0-9-]{36}$/u;
// v0.8.23.2 (T101; no limit on size): a name of any length (was at most 240 characters); only the ID names the folder on disk.
function safeName(value: string): string {
    const name = path.basename(String(value || "attachment")).replace(/[\u0000-\u001f\u007f]/gu, "_").trim();
    if (!name) throw new Error("Attachment filename is invalid.");
    return name;
}
function directory(id: string): string { if (!SAFE_ID.test(id)) throw new Error("Invalid attachment ID."); return path.join(ROOT, id); }
/** v0.8.15.33: the file records the chat it was added for (meta.json chatId). */
export async function storeAttachment(fileName: string, mimeType: string, buffer: Buffer, chatId: string): Promise<AttachmentRef> {
    // v0.8.22.101 (T86: no limit on the size of what a Character reads): any size (was at most 10 MiB)
    if (typeof chatId !== "string" || !chatId) throw new Error("The chat of an attachment is required.");
    const id = randomUUID(), name = safeName(fileName), dir = directory(id), type = String(mimeType || "application/octet-stream");
    const ref: AttachmentRef = { id, name, mimeType: type, size: buffer.length };
    // GPT audit 0.8.23.73 (A73-02): what the Characters would refuse to receive (an empty file, a kind over 160 characters, until then
    // cut to 200) is not kept: the same check as theirs (attachment-ref.ts), an AttachmentRefError with the code of what is wrong
    checkAttachmentRef(ref, "Attachment");
    await mkdir(dir, { recursive: true });
    await writeFileDurable(path.join(dir, "original"), buffer);
    await writeFileDurable(path.join(dir, "meta.json"), JSON.stringify({ version: 1, ...ref, chatId, originalFile: "original" }, null, 2) + "\n", "utf8");
    return ref;
}
/** v0.8.20.13: no attachment of this ID is stored (its record is not there). A record that is there and cannot be read is another error (stored-file.ts). */
export class AttachmentMissingError extends Error {}
/**
 * v0.8.20.13 (R10): an attachment's record through the one entry: one that cannot be read, or is not such a record, is an error
 * that names the file. v0.8.22.17: it is said in the log by the entry when the error is made (stored-file.ts sayStoredDataErrors; it
 * was said here, because some who ask, as a Character's commit, answer every failure the same way).
 */
async function loadAttachmentMeta(id: string): Promise<{ ref: AttachmentRef; chatId: string }> {
    const meta = storedJson(path.join(directory(id), "meta.json"), (value) => attachmentMetaOf(id, value));
    if (meta === null) throw new AttachmentMissingError(`Attachment ${id} is not stored.`);
    return meta;
}
/**
 * What an attachment's record holds, as storeAttachment writes it (for the entry: the reason is thrown). v0.8.22.8 (the product
 * reads only what its own version writes): the chat it was added for is a part of every record; one without it (stored before
 * v0.8.15.33) is not a record of this version and is an error (a tool apart from the product gives such a record its chat).
 */
/** v0.8.22.13: what names an attachment wherever it is stored (its record here, a line of a chat's record, a notice waiting to be told): said once. */
export const STORED_ATTACHMENT_REF = { id: "string", name: "string", mimeType: "string", size: storedCount } as const;
const storedAttachmentMeta = storedShape<AttachmentRef & { version: 1; chatId: string; originalFile: string }>({ version: storedOneOf(1), ...STORED_ATTACHMENT_REF, chatId: "string", originalFile: "string" });
function attachmentMetaOf(id: string, value: unknown): { ref: AttachmentRef; chatId: string } {
    const stored = storedAttachmentMeta(value);
    if (stored.id !== id) throw new Error(`"id" is not the ID of its folder (${id})`);
    return { ref: { id, name: stored.name, mimeType: stored.mimeType, size: stored.size }, chatId: stored.chatId };
}
export async function loadAttachmentRef(id: string): Promise<AttachmentRef> {
    return (await loadAttachmentMeta(id)).ref;
}
/**
 * v0.8.15.33: a USER message attaches only files added for its own chat (an attachment ID from another chat is refused).
 * The Characters still read any file their chat's history refers to
 * (independent-character-interface.ts), whatever chat it was added for.
 */
export class AttachmentChatError extends Error { readonly status = 403; readonly code = "attachment_other_chat"; }
// v0.8.23.2 (T101; no limit on size): a message references any number of attachments (was at most 8).
export async function loadAttachmentRefs(ids: readonly string[], chatId: string): Promise<AttachmentRef[]> {
    return Promise.all(ids.map(async (id) => {
        const meta = await loadAttachmentMeta(id);
        if (meta.chatId !== chatId) throw new AttachmentChatError(`Attachment ${id} was not added for this chat.`);
        return meta.ref;
    }));
}

export async function loadAttachmentBinary(id: string): Promise<{ ref: AttachmentRef; bytes: Buffer }> {
    const ref = await loadAttachmentRef(id);
    const bytes = await readFile(path.join(directory(id), "original"));
    if (bytes.length !== ref.size) throw new Error("Attachment binary size does not match metadata.");
    return { ref, bytes };
}
