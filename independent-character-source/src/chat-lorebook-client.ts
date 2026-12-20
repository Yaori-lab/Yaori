import { YAORI_INDEPENDENT_CHARACTER_PROTOCOL } from "./independent-character-handshake.ts";
import { lorebookEntries, type LorebookEntry } from "./lorebook-entries.ts";

const REQUEST_TIMEOUT_MS = 3_000;

/**
 * v0.8.19.238: a chat's lorebook is Akane Chat's (it belongs to the chat, not to a Character: every Character in the chat gets
 * the same one, and none takes it into another chat). The Character asks for it when it replies, as it asks for the messages;
 * what it got last is kept with Akane Chat's ETag, so an unchanged lorebook is not sent again (304).
 */
export class ChatLorebookClient {
    private readonly kept = new Map<string, { etag: string; entries: LorebookEntry[] }>();
    private readonly options: { baseUrl: string; token: string; chatActive: (chatId: string) => boolean };
    constructor(options: { baseUrl: string; token: string; chatActive: (chatId: string) => boolean }) { this.options = options; }

    /** The chat's entries (none for a chat Akane Chat has not given this Character). A failed request throws. */
    async entries(chatId: string): Promise<LorebookEntry[]> {
        if (!this.options.chatActive(chatId)) { this.kept.delete(chatId); return []; }
        const kept = this.kept.get(chatId);
        const response = await fetch(`${this.options.baseUrl}/api/independent-character/v1/chats/${encodeURIComponent(chatId)}/lorebook`, {
            method: "GET",
            headers: {
                accept: "application/json",
                authorization: `Bearer ${this.options.token}`,
                "x-yaori-protocol": YAORI_INDEPENDENT_CHARACTER_PROTOCOL,
                ...(kept ? { "if-none-match": kept.etag } : {}),
            },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (response.status === 304 && kept) return kept.entries;
        if (!response.ok) throw new Error(`Akane Chat lorebook fetch returned HTTP ${response.status}`);
        const entries = lorebookEntries(await response.json());
        this.kept.set(chatId, { etag: response.headers.get("etag") ?? "", entries });
        return entries;
    }
}
