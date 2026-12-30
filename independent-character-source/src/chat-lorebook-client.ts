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

/**
 * T330 (R16): a chat's lorebook is asked for once in a wake. The decision whether to speak asks first and the reply that follows
 * takes what it got (a reply without that decision asks itself); a request that failed is kept too, so it is logged once and the
 * whole wake goes on without the chat's lorebook (the decision, the reply and its private calls alike). Kept only for the wake:
 * the reply takes its chat's away, and the wake lets go of the rest when it has acted.
 */
export class WakeLorebooks {
    private readonly asked = new Map<string, Promise<readonly LorebookEntry[]>>();

    /** The chat's entries for this wake of the Character: `read` is called only when the wake has not asked yet. Never rejects. */
    once(character: { id: string; name: string }, chatId: string, read: (chatId: string) => Promise<readonly LorebookEntry[]>): Promise<readonly LorebookEntry[]> {
        const at = `${character.id}\n${chatId}`;
        let entries = this.asked.get(at);
        if (!entries) {
            entries = readOrNone(character.name, chatId, read);
            this.asked.set(at, entries);
        }
        return entries;
    }
    /** The reply has taken this chat's entries. */
    taken(characterId: string, chatId: string): void { this.asked.delete(`${characterId}\n${chatId}`); }
    /** The Character's wake has acted: what it asked for and no reply took is let go. */
    letGo(characterId: string): void {
        for (const at of [...this.asked.keys()]) if (at.startsWith(`${characterId}\n`)) this.asked.delete(at);
    }
}

/** The chat's lorebook; when Akane Chat does not answer, what is being done goes on with none (a warning says so). */
export async function readOrNone(characterName: string, chatId: string, read: (chatId: string) => Promise<readonly LorebookEntry[]>): Promise<readonly LorebookEntry[]> {
    try { return await read(chatId); }
    catch (error) {
        console.warn(`[Lorebook] ${characterName}: the lorebook of chat ${chatId} could not be read; what it is doing there now goes on without it: ${error instanceof Error ? error.message : String(error)}`);
        return [];
    }
}
