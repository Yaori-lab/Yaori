import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { getUiTimeZone, getUiTimeZoneSetting } from "./config.ts";
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";
import { storedJson, storedObject } from "./stored-file.ts";
import { hostTimeZone, isTimeZoneSetting, resolveTimeZone } from "./time-zone.ts";

/**
 * v0.8.18.0 (the time zone moves from the menu into the chat's 🌐; it is set for all chats or for each chat, all chats by default; the default is the local time, the PC's time zone). A chat
 * either follows the setting for all chats (config/settings.json ui.timeZone) or has its own, kept here
 * (data/chats/chat-time-zones.json: { version: 1, chats: { <chatId>: "local" | <IANA zone> } }). A chat that is not in the
 * file follows all chats. Its time zone is what its times are shown in and what its schedule's new entries are set in.
 */
type Store = { version: 1; chats: Record<string, string> };
const STORE_BASENAME = "chat-time-zones.json";
function storePath(): string { return path.resolve("data/chats", STORE_BASENAME); }

function readStore(): Store {
    const parsed = storedJson(storePath(), storedObject) as Partial<Store> | null; // v0.8.20.13 (R10): the one entry
    if (parsed === null) return { version: 1, chats: {} };
    if (parsed.version !== 1 || !parsed.chats || typeof parsed.chats !== "object" || Array.isArray(parsed.chats)) throw new Error(`[ChatTimeZone] ${storePath()} cannot be read: invalid schema.`);
    const chats: Record<string, string> = {};
    for (const [chatId, zone] of Object.entries(parsed.chats)) {
        // v0.8.20.8: a zone that is not one is an error; it used to be dropped (the chat then followed all chats, and the next save removed it from the file).
        if (!isTimeZoneSetting(zone)) throw new Error(`[ChatTimeZone] ${storePath()} cannot be read: the time zone of chat ${chatId} is invalid.`);
        chats[chatId] = zone;
    }
    return { version: 1, chats };
}
function writeStore(store: Store): void {
    const target = storePath();
    mkdirSync(path.dirname(target), { recursive: true });
    const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;
    writeFileDurableSync(temporary, `${JSON.stringify(store, null, 2)}\n`, "utf8");
    placeWrittenSync(temporary, target);
}

export type ChatTimeZoneState = {
    /** "all": the chat follows the setting for all chats; "chat": it has its own. */
    scope: "all" | "chat";
    /** The setting in effect for the chat ("local" or an IANA zone) and the zone it stands for. */
    timeZone: string; resolved: string;
    /** The setting for all chats, the PC's zone ("local"), and the zones to choose from. */
    allChats: string; localZone: string;
};
/** The IANA time zone of a chat (its own, else the one for all chats). v0.8.20.8: a store that cannot be read is an error, not all chats' zone. */
export function chatTimeZone(chatId: string): string {
    const own = readStore().chats[chatId];
    return own ? resolveTimeZone(own) : getUiTimeZone();
}
export function chatTimeZoneState(chatId: string): ChatTimeZoneState {
    const own = readStore().chats[chatId], allChats = getUiTimeZoneSetting(), timeZone = own ?? allChats;
    return { scope: own ? "chat" : "all", timeZone, resolved: resolveTimeZone(timeZone), allChats, localZone: hostTimeZone() };
}
/** "chat": the chat's own zone. "all": the chat follows all chats again (its own is dropped). */
export function setChatTimeZone(chatId: string, scope: "all" | "chat", timeZone?: string): ChatTimeZoneState {
    const store = readStore();
    if (scope === "chat") {
        if (!isTimeZoneSetting(timeZone)) throw new Error("The time zone is invalid.");
        store.chats[chatId] = timeZone;
    } else delete store.chats[chatId];
    writeStore(store);
    return chatTimeZoneState(chatId);
}
