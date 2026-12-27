import { YAORI_INDEPENDENT_CHARACTER_PROTOCOL } from "./independent-character-handshake.ts";
import { lorebookEntries, type LorebookEntry } from "./lorebook-entries.ts";

const REQUEST_TIMEOUT_MS = 3_000;

/** Where a Character asks Akane Chat for a chat's resource, and as whom. */
export type ChatResourceOptions = { baseUrl: string; token: string; chatActive: (chatId: string) => boolean };
/**
 * GET of a chat's resource of Akane Chat (`/api/independent-character/v1/chats/<chatId>/<resource>`), with the ETag got last
 * (304 when unchanged) and a 3 s time-out: the one request of the lorebook and, from T294, of the record of errors.
 */
export async function chatResource(options: ChatResourceOptions, chatId: string, resource: string, etag: string | undefined): Promise<Response> {
    return await fetch(`${options.baseUrl}/api/independent-character/v1/chats/${encodeURIComponent(chatId)}/${resource}`, {
        method: "GET",
        headers: {
            accept: "application/json",
            authorization: `Bearer ${options.token}`,
            "x-yaori-protocol": YAORI_INDEPENDENT_CHARACTER_PROTOCOL,
            ...(etag ? { "if-none-match": etag } : {}),
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
}

/**
 * v0.8.19.238: a chat's lorebook is Akane Chat's (it belongs to the chat, not to a Character: every Character in the chat gets
 * the same one, and none takes it into another chat). The Character asks for it when it replies, as it asks for the messages;
 * what it got last is kept with Akane Chat's ETag, so an unchanged lorebook is not sent again (304).
 */
export class ChatLorebookClient {
    private readonly kept = new Map<string, { etag: string; entries: LorebookEntry[] }>();
    private readonly options: ChatResourceOptions;
    constructor(options: ChatResourceOptions) { this.options = options; }

    /** The chat's entries (none for a chat Akane Chat has not given this Character). A failed request throws. */
    async entries(chatId: string): Promise<LorebookEntry[]> {
        if (!this.options.chatActive(chatId)) { this.kept.delete(chatId); return []; }
        const kept = this.kept.get(chatId);
        const response = await chatResource(this.options, chatId, "lorebook", kept?.etag);
        if (response.status === 304 && kept) return kept.entries;
        if (!response.ok) throw new Error(`Akane Chat lorebook fetch returned HTTP ${response.status}`);
        const entries = lorebookEntries(await response.json());
        this.kept.set(chatId, { etag: response.headers.get("etag") ?? "", entries });
        return entries;
    }
}
