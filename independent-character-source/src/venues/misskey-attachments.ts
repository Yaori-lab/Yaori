/**
 * v0.8.15.67: the files attached to Misskey notes, read. A file of a kind the Character can read
 * (attachments.ts SUPPORTED_ATTACHMENT_EXTENSIONS: txt, md and the other text kinds, docx, epub; v0.8.15.97: PDF too, read by
 * the Character's AI model, attachment-pdf.ts — before, not PDF, decided for this version) is downloaded from the server's URL for it, its text extracted, and the file
 * remembered in data/attachments like one read in Akane Chat (an attachment the Character read is its own memory,
 * v0.8.13.59): under an ID derived from the venue and Misskey's file ID (attachments.ts keeps records under UUID-shaped
 * IDs only). A file of another kind, or one that cannot be fetched, is an error the caller logs; the Character still
 * speaks, without that file (the same as a file Akane Chat cannot hand over).
 */
import { createHash } from "node:crypto";
import path from "node:path";
import { fetchMisskeyFile } from "./misskey-file-fetch.ts";
import { extractAttachmentTextFor } from "../attachment-pdf.ts";
import { SUPPORTED_ATTACHMENT_EXTENSIONS, rememberAkaneChatAttachment, rememberedUnlessDamaged, type AttachmentRef, type LoadedAttachment, withImage } from "../attachments.ts";

export const MISSKEY_FILE_TIMEOUT_MS = 10_000;

/** The ID the Character remembers a venue's file under: UUID-shaped (version 4 digit, variant bits), from the venue and the file's ID. */
export function venueAttachmentId(venueId: string, fileId: string): string {
    const hex = createHash("sha256").update(`${venueId}\u0000${fileId}`).digest("hex").slice(0, 32).split("");
    hex[12] = "4";
    hex[16] = ["8", "9", "a", "b"][Number.parseInt(hex[16]!, 16) % 4]!;
    const joined = hex.join("");
    return `${joined.slice(0, 8)}-${joined.slice(8, 12)}-${joined.slice(12, 16)}-${joined.slice(16, 20)}-${joined.slice(20, 32)}`;
}

export type MisskeyAttachmentSource = {
    /** The URL of the file as the note gives it (`files[].url`). */
    urlOf: (chatId: string, ref: AttachmentRef) => Promise<string | null>;
    /** v0.8.15.82: the configured server's origin; a file elsewhere is fetched only from a public address (misskey-file-fetch.ts). */
    serverOrigin: string;
    /** v0.8.15.97: whose AI models read a PDF (attachment-pdf.ts). */
    characterId: string;
    timeoutMs?: number;
    /** For tests: how a host name outside the server is resolved. */
    lookupImpl?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
};

/**
 * The attachment's text: from memory when the Character read this very file before, otherwise downloaded, extracted
 * and remembered. `ref` is the reference as the note's message holds it (Misskey's file ID).
 */
export async function loadMisskeyAttachment(venueId: string, chatId: string, ref: AttachmentRef, source: MisskeyAttachmentSource): Promise<LoadedAttachment> {
    // v0.8.15.68 (GPT's finding): a kind the Character does not read is refused before anything is fetched (before, the
    // whole file was downloaded and then refused — at every look).
    const extension = path.extname(ref.name).toLowerCase();
    if (!SUPPORTED_ATTACHMENT_EXTENSIONS.includes(extension)) throw new Error(`Unsupported attachment type: ${extension || "(no extension)"} (Misskey file ${ref.name} is known by name only).`);
    // v0.8.22.101 (T86): any size (was at most 10 MiB); the file fetched must be this size (fetchMisskeyFile maxBytes)
    if (!Number.isSafeInteger(ref.size) || ref.size <= 0) throw new Error(`Misskey file ${ref.name}: its size (${ref.size} bytes) is not a size.`);
    const remembered = { ...ref, id: venueAttachmentId(venueId, ref.id) };
    const known = await rememberedUnlessDamaged(remembered); // v0.8.22.42: one that is damaged is fetched again below
    if (known) return { ref: { ...ref }, text: known.loaded.text, ...(known.loaded.image ? { image: known.loaded.image } : {}) }; // v0.8.15.170: with its image
    const binary = await misskeyFileBytes(chatId, ref, source);
    const text = await extractAttachmentTextFor(source.characterId, ref.name, binary); // v0.8.15.97: a PDF by the AI model; an unsupported kind is an error ("Unsupported attachment type")
    await rememberAkaneChatAttachment(remembered, binary, text, { chatId, etag: `misskey:${ref.id}` });
    return withImage({ ref: { ...ref }, text }, binary); // v0.8.15.170: a PNG comes with its image
}
/** v0.8.22.42 (out of loadMisskeyAttachment, by role): the file's bytes as the venue gives them now, of the size the note announced. */
async function misskeyFileBytes(chatId: string, ref: AttachmentRef, source: MisskeyAttachmentSource): Promise<Buffer> {
    const url = await source.urlOf(chatId, ref);
    if (!url) throw new Error(`Misskey file ${ref.name} (${ref.id}): its URL is not known (the note it came with could not be read).`);
    // v0.8.15.82 (AC-SEC-01): only from the server itself or a public address, each redirect checked (misskey-file-fetch.ts).
    let answer: { status: number; bytes: Buffer };
    try { answer = await fetchMisskeyFile(url, { serverOrigin: source.serverOrigin, maxBytes: ref.size, timeoutMs: source.timeoutMs ?? MISSKEY_FILE_TIMEOUT_MS, ...(source.lookupImpl ? { lookupImpl: source.lookupImpl } : {}) }); }
    catch (error) { throw new Error(`Misskey file ${ref.name}: could not be fetched: ${error instanceof Error ? error.message : String(error)}`); }
    if (answer.status !== 200) throw new Error(`Misskey file ${ref.name}: the server answered HTTP ${answer.status}.`);
    if (answer.bytes.length !== ref.size) throw new Error(`Misskey file ${ref.name}: the file has ${answer.bytes.length} bytes, not the announced ${ref.size}`);
    return answer.bytes;
}
