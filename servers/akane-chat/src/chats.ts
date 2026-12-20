import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { getGroupConfigs, getUsersConfig, reloadGroupsFromDisk } from "./config.ts";
import { sharedDefaultCharacterIds } from "./concierge.ts";
import { registeredCharacterProducers } from "./producer-users.ts";
import { groupState } from "./group-invitations.ts";
import { imagePartners } from "./image-partners.ts";
import { sayUnlessSaid } from "./stored-file.ts";
import type { ChatDefinition, ChatId } from "./types.ts";

const CHAT_DIR = path.resolve("data/chats");
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/u;
export const CHATS: Record<ChatId, ChatDefinition> = {};

function historicalChatIds(): string[] {
    if (!existsSync(CHAT_DIR)) return [];
    return readdirSync(CHAT_DIR, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
        .map((entry) => entry.name.slice(0, -6)).filter((id) => SAFE_ID.test(id));
}
type Groups = ReturnType<typeof getGroupConfigs>;
/**
 * The individual chats, by the Character's ID in order. v0.8.10.3.6: an individual chat exists only for a registered Character. A
 * log left in data/chats by a deleted group or a banned Character is never shown as somebody's individual chat (and nothing
 * can write to it). It belongs to the Character's producer only (none until the registry entry has a producer); v0.8.19.48: a
 * Concierge's or a Butler's is every USER's (concierge.ts sharedDefaultCharacterIds).
 */
function individualChats(groups: Groups, registered: Map<string, string | undefined>): Record<string, ChatDefinition> {
    const groupIds = new Set(groups.map((group) => group.id));
    const individualIds = new Set<string>();
    for (const group of groups) for (const member of group.members) if (!groupIds.has(member) && registered.has(member)) individualIds.add(member);
    for (const id of historicalChatIds()) if (!groupIds.has(id) && registered.has(id)) individualIds.add(id);
    const next: Record<string, ChatDefinition> = {};
    const shared = sharedDefaultCharacterIds(), everyone = getUsersConfig().users.map((user) => user.id);
    for (const id of [...individualIds].sort()) { const producer = registered.get(id); next[id] = { id, title: id, participantIds: [id], userIds: shared.has(id) ? [...everyone] : producer ? [producer] : [], kind: "individual", state: "established", folder: { kind: "character", id } }; }
    return next;
}
/**
 * v0.8.19.19: the image partners' individual chats (image-partners.ts), each its USER's only, in its own folder. A file that
 * cannot be read leaves them out (said in the log) rather than stopping every chat.
 */
function partnerChats(): ChatDefinition[] {
    let partners: ReturnType<typeof imagePartners> = [];
    try { partners = imagePartners(); } catch (error) { sayUnlessSaid(error, (message) => console.error(`[ImagePartner] ${message}`)); }
    return partners.map((partner) => ({ id: partner.id, title: partner.name, participantIds: [partner.id], userIds: [partner.producerUserId], kind: "individual", state: "established", folder: { kind: "character", id: partner.id } }));
}
/**
 * The groups' chats. Invitees (pending or declined) are not participants: only members are. v0.8.18.0: the chats in a BANned
 * Character's own folder (no other Character) are hidden with its individual chat (config.ts leaveGroupsOnBan keeps them); they
 * are back with its revival.
 */
function groupChats(groups: Groups, registered: Map<string, string | undefined>): ChatDefinition[] {
    const hidden = (group: Groups[number]) => group.folder?.kind === "character" && !registered.has(group.folder.id) && group.members.length > 0 && group.members.every((member) => member === group.folder!.id);
    return groups.filter((group) => !hidden(group)).map(groupChat);
}
/** A group's chat: its members and USERs, its state, and its folder when it is in one. */
function groupChat(group: Groups[number]): ChatDefinition {
    return { id: group.id, title: group.title, participantIds: [...group.members], userIds: [...group.userIds], kind: "group", state: groupState(group), ...(group.folder ? { folder: structuredClone(group.folder) } : {}) };
}
/** v0.8.22.17 (in units of meaning: it was one function of 21): the chats are the individual ones, the image partners' where there is none of that ID, and the groups'. */
export function reloadChats(reloadGroups = true): void {
    if (reloadGroups) reloadGroupsFromDisk();
    const groups = getGroupConfigs(), registered = registeredCharacterProducers();
    const next = individualChats(groups, registered);
    for (const chat of partnerChats()) if (!next[chat.id]) next[chat.id] = chat;
    for (const chat of groupChats(groups, registered)) next[chat.id] = chat;
    for (const key of Object.keys(CHATS)) delete CHATS[key];
    Object.assign(CHATS, next);
}
reloadChats(false);
export function isChatId(value: string): value is ChatId { return Object.prototype.hasOwnProperty.call(CHATS, value); }
/** Whether this USER is a member of the chat (the talk list and every per-chat USER action depend on it). */
export function chatHasUser(chatId: ChatId, userId: string): boolean { return Boolean(CHATS[chatId]?.userIds.includes(userId)); }
