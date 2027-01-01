import {
    isRememberableAttachmentId, loadAttachmentOriginal, rememberAkaneChatAttachment, rememberedUnlessDamaged, withImage,
    type AttachmentRef, type LoadedAttachment,
} from "./attachments.ts";
import { extractAttachmentTextFor } from "./attachment-pdf.ts";
import { YAORI_INDEPENDENT_CHARACTER_PROTOCOL } from "./independent-character-handshake.ts";
import { checkAttachmentRef } from "./attachment-ref.ts";
import { ISSUE_REPORT_FILE } from "./issue-report.ts";

const REQUEST_TIMEOUT_MS = 5_000;

type IndependentCharacterPhase5Options = {
    instanceId: string;
    /** v0.8.15.97: whose AI models read a PDF attachment (attachment-pdf.ts). */
    characterId: string;
    token: string;
    baseUrl: string;
    chatActive: (chatId: string) => boolean;
};

function normalizeMimeType(value: string): string {
    return value.split(";", 1)[0]!.trim().toLowerCase();
}

function validateRef(ref: AttachmentRef): void {
    checkAttachmentRef(ref, "Attachment"); // v0.8.22.101 (R13): the one check (attachment-ref.ts)
}

async function readLimitedBody(response: Response, expectedLength: number): Promise<Buffer> {
    if (!response.body) throw new Error("Attachment response body is missing.");
    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let total = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = Buffer.from(value);
        total += chunk.length;
        if (total > expectedLength) { // v0.8.22.101 (T86): never more than Akane Chat said (was: more than 10 MiB)
            await reader.cancel().catch(() => undefined);
            throw new Error(`Attachment body exceeds its Content-Length ${expectedLength}.`);
        }
        chunks.push(chunk);
    }
    if (total !== expectedLength) throw new Error(`Attachment body length ${total} does not match Content-Length ${expectedLength}.`);
    return Buffer.concat(chunks, total);
}

/**
 * v0.8.22.42 (out of fetchAttachment, by role): what Akane Chat's answer says of the attachment (its ID, kind, size and
 * ETag), which must be the reference's; its size and ETag.
 */
function answeredFor(response: Response, ref: AttachmentRef): { contentLength: number; etag: string } {
    const returnedId = response.headers.get("x-yaori-attachment-id");
    if (returnedId !== ref.id) throw new Error("Attachment response ID does not match the canonical attachment reference.");
    const contentType = response.headers.get("content-type");
    if (!contentType || normalizeMimeType(contentType) !== normalizeMimeType(ref.mimeType)) {
        throw new Error("Attachment response Content-Type does not match the canonical attachment reference.");
    }
    const contentLengthRaw = response.headers.get("content-length");
    const contentLength = contentLengthRaw ? Number(contentLengthRaw) : Number.NaN;
    if (!Number.isSafeInteger(contentLength) || contentLength <= 0 || contentLength !== ref.size) {
        throw new Error("Attachment response Content-Length does not match the canonical attachment reference.");
    }
    const etag = response.headers.get("etag")?.trim() ?? "";
    if (!etag) throw new Error("Attachment response is missing ETag.");
    return { contentLength, etag };
}

/**
 * Attachments of the bulletin board's messages. v0.8.13.58: what the Character read is remembered in data/attachments
 * (attachments.ts). v0.8.13.59: an attachment the Character remembers is its own memory and it
 * reads it whenever it likes, without asking Akane Chat. Only one it does not remember yet is fetched from Akane Chat,
 * which decides who may read it (active membership of the chat).
 */
/**
 * v0.8.22.47: the original bytes of an attachment that was just read: a PNG's come with it (LoadedImage `original`); of any
 * other kind they are read from what is remembered, once.
 */
async function originalOf(loaded: LoadedAttachment): Promise<Buffer> {
    return loaded.image ? loaded.image.original : (await loadAttachmentOriginal(loaded.ref.id)).bytes;
}

export class IndependentCharacterPhase5Attachments {
    private readonly token: string;
    private readonly characterId: string;
    private readonly baseUrl: string;
    private readonly chatActive: (chatId: string) => boolean;
    private readonly inFlight = new Map<string, Promise<LoadedAttachment>>();

    constructor(options: IndependentCharacterPhase5Options) {
        this.characterId = options.characterId;
        this.token = options.token;
        this.baseUrl = options.baseUrl.replace(/\/$/u, "");
        this.chatActive = options.chatActive;
    }

    private assertActive(chatId: string): void {
        if (!this.chatActive(chatId)) throw new Error(`Attachment access requires active canonical membership for chat ${chatId}.`);
    }

    private async fetchAttachment(chatId: string, ref: AttachmentRef): Promise<LoadedAttachment> {
        validateRef(ref);
        const remembered = await rememberedUnlessDamaged(ref); // v0.8.22.42: one that is damaged is fetched again below
        if (remembered) return remembered.loaded;
        this.assertActive(chatId);
        const { binary, etag } = await this.askAkaneChat(chatId, ref);
        this.assertActive(chatId);
        const text = await extractAttachmentTextFor(this.characterId, ref.name, binary); // v0.8.15.97: a PDF by the AI model
        this.assertActive(chatId);
        // An ID that is not Akane Chat's usual UUID cannot name a record: it is read, not remembered.
        if (isRememberableAttachmentId(ref.id)) await rememberAkaneChatAttachment(ref, binary, text, { chatId, etag });
        return withImage({ ref: { ...ref }, text }, binary); // v0.8.15.170: a PNG comes with its image
    }

    /**
     * v0.8.22.42 (out of fetchAttachment, by role): the attachment's bytes and its ETag as Akane Chat gives them now, the
     * answer checked against the reference.
     */
    private async askAkaneChat(chatId: string, ref: AttachmentRef): Promise<{ binary: Awaited<ReturnType<typeof readLimitedBody>>; etag: string }> {
        const encodedChatId = encodeURIComponent(chatId);
        const encodedAttachmentId = encodeURIComponent(ref.id);
        const headers: Record<string, string> = {
            accept: ref.mimeType,
            authorization: `Bearer ${this.token}`,
            "x-yaori-protocol": YAORI_INDEPENDENT_CHARACTER_PROTOCOL,
        };

        const response = await fetch(`${this.baseUrl}/api/independent-character/v1/chats/${encodedChatId}/attachments/${encodedAttachmentId}`, {
            method: "GET",
            headers,
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        this.assertActive(chatId);
        if (response.status !== 200) {
            const detail = await response.text().catch(() => "");
            throw new Error(`Akane Chat attachment fetch returned HTTP ${response.status}${detail ? `: ${detail.slice(0, 300)}` : ""}`);
        }
        const { contentLength, etag } = answeredFor(response, ref);
        return { binary: await readLimitedBody(response, contentLength), etag };
    }

    /**
     * v0.8.15.170: a PNG the Character drew or edited is placed in Akane Chat for the chat
     * (POST …/chats/{chatId}/attachments; 201 with the reference), to be named by the utterance's speech.commit.request.
     */
    async uploadAttachment(chatId: string, name: string, mimeType: string, bytes: Buffer): Promise<AttachmentRef> {
        this.assertActive(chatId);
        if (!bytes.length) throw new Error(`An attachment to place is empty (${name}).`); // v0.8.22.101 (T86): no upper limit (was 10 MiB)
        const response = await fetch(`${this.baseUrl}/api/independent-character/v1/chats/${encodeURIComponent(chatId)}/attachments`, {
            method: "POST",
            headers: { "content-type": mimeType, "content-length": String(bytes.length), "x-file-name": encodeURIComponent(name), authorization: `Bearer ${this.token}`, "x-yaori-protocol": YAORI_INDEPENDENT_CHARACTER_PROTOCOL },
            body: bytes,
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS * 6),
        });
        if (response.status !== 201) {
            const detail = await response.text().catch(() => "");
            throw new Error(`Akane Chat attachment upload returned HTTP ${response.status}${detail ? `: ${detail.slice(0, 300)}` : ""}`);
        }
        const ref = await response.json() as AttachmentRef;
        validateRef(ref);
        // T212: a report's size is the one of what Akane Chat kept (it takes what is personal out of it); every other file is kept as given
        const size = name === ISSUE_REPORT_FILE ? ref.size : bytes.length;
        if (ref.name !== name || ref.size !== size || normalizeMimeType(ref.mimeType) !== normalizeMimeType(mimeType)) throw new Error("Akane Chat's attachment reference does not match what was placed.");
        return ref;
    }

    /**
     * v0.8.15.170: the original bytes of an attachment of the chat (for an image edit), fetched and remembered as loadAttachment does.
     * v0.8.22.47: the bytes are the ones that reading gave (a PNG comes with its original, checked against its record); until
     * then the remembered original was read and checked three times, and the PNG decoded twice, for one edit.
     */
    async attachmentBytes(chatId: string, ref: AttachmentRef): Promise<Buffer> {
        const loaded = await this.loadAttachment(chatId, ref);
        if (!isRememberableAttachmentId(ref.id)) throw new Error(`Attachment ${ref.name} could not be remembered (an ID that is not a UUID); it cannot be edited.`);
        return originalOf(loaded);
    }

    async loadAttachment(chatId: string, ref: AttachmentRef): Promise<LoadedAttachment> {
        validateRef(ref);
        const key = `${chatId}\u0000${ref.id}`;
        const existing = this.inFlight.get(key);
        if (existing) return await existing;
        const operation = this.fetchAttachment(chatId, ref).finally(() => this.inFlight.delete(key));
        this.inFlight.set(key, operation);
        return await operation;
    }

}
