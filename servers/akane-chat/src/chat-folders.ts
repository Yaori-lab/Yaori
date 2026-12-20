import { zonedDateString, zonedParts } from "./time-zone.ts";
import { chatFolderKey, type ChatFolder } from "./types.ts";

/**
 * v0.8.13.4: talk-list folders. Chats with the same folder are one row in the talk list (see ChatFolder in types.ts):
 * a Character's folder holds its 1:1 chat and the groups put into it (D4C's migrated chats, "+ New chat"); a named
 * folder is set in Settings (the group dialog) or by D4C for a SillyTavern group's chats.
 */
export type FolderSummary = { key: string; kind: ChatFolder["kind"]; name: string; characterId?: string };
/** What a chat summary says about its folder; a Character's folder is named after the Character's current name. */
export function folderSummary(folder: ChatFolder | undefined, characterName: (id: string) => string | undefined): FolderSummary | null {
    if (!folder) return null;
    if (folder.kind === "named") return { key: chatFolderKey(folder), kind: "named", name: folder.name };
    return { key: chatFolderKey(folder), kind: "character", characterId: folder.id, name: characterName(folder.id) ?? folder.id };
}
/** The title of a chat made with "+ New chat": the folder name and the date and time (Akane Chat's time zone), at most 120 characters. */
export function followUpChatTitle(folderName: string, now: Date, timeZone: string): string {
    const p = zonedParts(now, timeZone);
    const stamp = `${zonedDateString(p)} ${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
    let name = folderName.replace(/[\u0000-\u001f\u007f\s]+/gu, " ").trim();
    const room = 120 - stamp.length - 1;
    if (name.length > room) { name = name.slice(0, room); if (/[\ud800-\udbff]$/u.test(name)) name = name.slice(0, -1); name = name.trim(); }
    return name ? `${name} ${stamp}` : stamp;
}
