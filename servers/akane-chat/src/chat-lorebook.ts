import { mkdir, open, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { storedJson, storedObject } from "./stored-file.ts";
import { MAX_LOREBOOK_ENTRIES, MAX_LOREBOOK_KEYS } from "../public/lorebook-rules.js";
import { placeWritten } from "./durable-file.ts";

/**
 * v0.8.19.238 (a lorebook works for the chat, not for a Character, so it belongs to Akane Chat): a chat's lorebook
 * (SillyTavern's World Info). Every Character in the chat gets the same entries (the Independent Character API, GET
 * /api/independent-character/v1/chats/{id}/lorebook) and chooses those whose words are in the newest messages when it replies
 * (independent-character-source/src/lorebook.ts). Members of the chat read and replace it whole (GET, PUT /api/chats/{id}/lorebook;
 * the page reads a SillyTavern World Info file into these entries: public/chat-lorebook.js). A revision keeps two editors from
 * writing over each other.
 *
 * data/lorebooks/<chat>.json: { schema: 1, chatId, revision, entries: [{ keys, content, constant, enabled, order, comment,
 * secondary_keys, selective, use_regex, case_sensitive }] } (T281: the last four are Character Card V3's, by its names; the
 * Character reads them by lorebook-entries.ts; the update (Deploy) wrote them into the files kept before).
 */
export type LorebookEntry = {
    keys: string[]; content: string; constant: boolean; enabled: boolean; order: number; comment: string;
    secondary_keys: string[]; selective: boolean; use_regex: boolean; case_sensitive: boolean;
};
export type LorebookDocument = { schema: 1; chatId: string; revision: number; entries: LorebookEntry[] };

/** As many entries, and words an entry, as the Character reads (lorebook-rules.js, the same file as the Character's). */
export { MAX_LOREBOOK_ENTRIES, MAX_LOREBOOK_KEYS };
export const LOREBOOK_DIR = path.resolve("data/lorebooks");

export class LorebookError extends Error {
    readonly status: number;
    constructor(message: string, status = 400) { super(message); this.name = "LorebookError"; this.status = status; }
}
const ID = /^[a-zA-Z0-9_-]{1,80}$/u;
function chatIdOf(value: unknown): string {
    if (typeof value !== "string" || !ID.test(value)) throw new LorebookError("Invalid chat ID.");
    return value;
}
function keysOf(value: unknown, index: number, field = "keys"): string[] {
    if (!Array.isArray(value) || value.length > MAX_LOREBOOK_KEYS || value.some((key) => typeof key !== "string")) throw new LorebookError(`Entry ${index + 1}: ${field} must be a list of at most ${MAX_LOREBOOK_KEYS} words.`);
    return (value as string[]).map((key) => key.trim()).filter(Boolean);
}
/** T281 (R24: entryOf would be 14): how an entry's words match (Character Card V3's selective, use_regex, case_sensitive) must be said. */
function requireMatchFlags(v: Record<string, unknown>, index: number): asserts v is Record<string, unknown> & { selective: boolean; use_regex: boolean; case_sensitive: boolean } {
    if (typeof v.selective !== "boolean" || typeof v.use_regex !== "boolean" || typeof v.case_sensitive !== "boolean") throw new LorebookError(`Entry ${index + 1}: selective, use_regex and case_sensitive are required.`);
}
/** One entry as it is kept (the words trimmed; an entry without text is refused: it would never say anything). */
function entryOf(raw: unknown, index: number): LorebookEntry {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new LorebookError(`Entry ${index + 1} must be an object.`);
    const v = raw as Record<string, unknown>;
    if (typeof v.content !== "string" || !v.content.trim()) throw new LorebookError(`Entry ${index + 1} has no text.`);
    if (typeof v.order !== "number" || !Number.isFinite(v.order)) throw new LorebookError(`Entry ${index + 1}: order must be a number.`);
    if (typeof v.constant !== "boolean" || typeof v.enabled !== "boolean" || typeof v.comment !== "string") throw new LorebookError(`Entry ${index + 1}: constant, enabled and comment are required.`);
    requireMatchFlags(v, index);
    return { keys: keysOf(v.keys, index), content: v.content, constant: v.constant, enabled: v.enabled, order: v.order, comment: v.comment.trim(),
        secondary_keys: keysOf(v.secondary_keys, index, "secondary_keys"), selective: v.selective, use_regex: v.use_regex, case_sensitive: v.case_sensitive };
}
/** The entries of a request or of the file, checked. */
export function lorebookEntriesOf(value: unknown): LorebookEntry[] {
    if (!Array.isArray(value) || value.length > MAX_LOREBOOK_ENTRIES) throw new LorebookError(`entries must be a list of at most ${MAX_LOREBOOK_ENTRIES} entries.`);
    const entries = value.map(entryOf);
    // of any size (v0.8.22.110, T87: a whole lorebook was 5 MB at most)
    return entries;
}
function documentOf(raw: unknown, chatId: string): LorebookDocument {
    const v = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    if (v.schema !== 1 || v.chatId !== chatId || !Number.isSafeInteger(v.revision) || Number(v.revision) < 0) throw new LorebookError("Invalid lorebook storage.", 503);
    return { schema: 1, chatId, revision: Number(v.revision), entries: lorebookEntriesOf(v.entries) };
}

/** Per-chat files; a chat without one has an empty lorebook (revision 0). A damaged file is an error, never an empty lorebook. */
export class ChatLorebookStore {
    private readonly root: string;
    constructor(root = LOREBOOK_DIR) { this.root = root; }
    private file(chatId: string): string { return path.join(this.root, `${chatIdOf(chatId)}.json`); }
    async load(chatId: string): Promise<LorebookDocument> {
        try {
            // v0.8.20.13 (R10): the one entry; null only when there is no file, and a file of another shape is an error that names it
            return storedJson(this.file(chatId), (value) => documentOf(storedObject(value), chatId)) ?? { schema: 1, chatId, revision: 0, entries: [] };
        } catch (error) {
            if (error instanceof LorebookError) throw error;
            throw new LorebookError(`Cannot read the lorebook of chat ${chatId}: ${String(error)}`, 503);
        }
    }
    async save(document: LorebookDocument): Promise<void> {
        const file = this.file(document.chatId), temp = `${file}.${randomUUID()}.tmp`;
        await mkdir(this.root, { recursive: true });
        try {
            const handle = await open(temp, "wx", 0o600);
            try { await handle.writeFile(`${JSON.stringify(document, null, 2)}\n`, "utf8"); await handle.sync(); }
            finally { await handle.close(); }
            await placeWritten(temp, file);
        } catch (error) { await unlink(temp).catch(() => undefined); throw error; }
    }
}

/** Reading and replacing a chat's lorebook, one change at a time per chat. */
export class ChatLorebookService {
    private readonly chains = new Map<string, Promise<unknown>>();
    private readonly hooks: { chatExists: (chatId: string) => boolean };
    private readonly store: Pick<ChatLorebookStore, "load" | "save">;
    constructor(hooks: { chatExists: (chatId: string) => boolean; store?: Pick<ChatLorebookStore, "load" | "save"> }) {
        this.hooks = hooks; this.store = hooks.store ?? new ChatLorebookStore();
    }
    private serialized<T>(chatId: string, operation: () => Promise<T>): Promise<T> {
        const current = (this.chains.get(chatId) ?? Promise.resolve()).catch(() => undefined).then(operation);
        this.chains.set(chatId, current);
        void current.finally(() => { if (this.chains.get(chatId) === current) this.chains.delete(chatId); }).catch(() => undefined);
        return current;
    }
    private check(chatId: string): void { if (!this.hooks.chatExists(chatIdOf(chatId))) throw new LorebookError("Chat not found.", 404); }
    async get(chatId: string): Promise<LorebookDocument> {
        this.check(chatId);
        return await this.store.load(chatId);
    }
    /** Replaces the entries; refused when the lorebook changed since `expectedRevision` was read. */
    async replace(chatId: string, expectedRevision: unknown, entries: unknown): Promise<LorebookDocument> {
        this.check(chatId);
        const checked = lorebookEntriesOf(entries);
        if (!Number.isSafeInteger(expectedRevision) || Number(expectedRevision) < 0) throw new LorebookError("expectedRevision is required.");
        return await this.serialized(chatId, async () => {
            const current = await this.store.load(chatId);
            if (current.revision !== expectedRevision) throw new LorebookError("The lorebook changed. Reload before editing.", 409);
            const next: LorebookDocument = { schema: 1, chatId, revision: current.revision + 1, entries: checked };
            await this.store.save(next);
            return next;
        });
    }
}
