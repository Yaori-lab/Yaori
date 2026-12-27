import { chatResource, type ChatResourceOptions } from "./chat-lorebook-client.ts";
import { DELIBERATE_LOOK_CANDIDATES } from "./deliberate-look.ts";
import { keepNoticeFiles, noticeFilesOfPayload, type CarriedFile } from "./notice-files.ts";

/**
 * T294: Yaori's record of errors for a Concierge or a Butler (Akane Chat's error-notices.ts tellerRecord: the errors of now and
 * every archive the user made in Settings), asked for when it replies in a chat, as the chat's lorebook is
 * (chat-lorebook-client.ts). Akane Chat answers only a Concierge or a Butler in its individual chat; any other chat is answered
 * 404, and is not asked again in this run. What it got last is kept by Akane Chat's ETag, so an unchanged record is not sent
 * again (304). The file is the attachment yaori-errors.txt of that chat, carried as a notice's file is (notice-files.ts).
 */
export class ErrorRecordClient {
    private readonly etags = new Map<string, string>();
    private readonly notOffered = new Set<string>();
    private readonly options: ChatResourceOptions;
    constructor(options: ChatResourceOptions) { this.options = options; }

    /** Takes the record when it is new or changed: kept as a notice's file is (as many as are offered of a chat), so Deliberate Look offers it. */
    async take(chatId: string, now = new Date()): Promise<void> {
        const file = await this.changed(chatId);
        if (file) await keepNoticeFiles(chatId, [file], now.toISOString(), DELIBERATE_LOOK_CANDIDATES);
    }
    /** The record when it is new or changed since it was got last; null when there is none, or it is unchanged. A failed request throws. */
    async changed(chatId: string): Promise<CarriedFile | null> {
        if (this.notOffered.has(chatId) || !this.options.chatActive(chatId)) return null;
        const response = await chatResource(this.options, chatId, "yaori-errors", this.etags.get(chatId));
        if (response.status === 304) return null;
        if (response.status === 404) { this.notOffered.add(chatId); return null; }
        if (!response.ok) throw new Error(`Akane Chat's record of errors returned HTTP ${response.status}`);
        const file = carriedRecord(await response.json());
        this.etags.set(chatId, response.headers.get("etag") ?? "");
        return file;
    }
}
/** The answer `{ attachment, text }` as the one file a notice carries (the same check: an attachment of Akane Chat, its size that of its text). */
function carriedRecord(value: unknown): CarriedFile {
    const raw = value as { attachment?: Record<string, unknown>; text?: unknown } | null;
    if (!raw || !raw.attachment || typeof raw.attachment !== "object") throw new Error("Akane Chat's record of errors has no attachment.");
    return noticeFilesOfPayload([{ ...raw.attachment, text: raw.text }])[0]!;
}
