import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, unlinkSync } from "node:fs";
import type { BackupSettings } from "./backup.ts"; // v0.8.19.112
import path from "node:path";
import { getConfiguredTimeZone, isTimeZoneSetting, resolveTimeZone, setConfiguredTimeZone, zonedDateString, zonedParts } from "./time-zone.ts";
import { readSettingsFile, SETTINGS_PATH, validateSettings, llmActivityTasteOf, UI_THEMES, type LlmActivityMode, type LlmActivityTaste, type SettingsFile, type UiTheme } from "./settings-file.ts";
import { setDetailedDiagnosticsEnabled } from "./detailed-diagnostics.ts";
import { charactersProducedBy, REGISTRY_FILE, registeredCharacterProducers } from "./producer-users.ts";
import { sharedDefaultCharacterIds } from "./concierge.ts";
import { randomBytes } from "node:crypto";
import { invitationMessage, planGroupPeople, STORED_INVITATION, validateInvitations, type Invitation } from "./group-invitations.ts";
import { initializeUserCardFromPng, loadUserCardFromPng, replaceUserImageInPng, updateUserCardInPng, writeMetadataFreePng, type UserCardRecord } from "./user-card.ts";
import type { ChatFolder } from "./types.ts";
import { writeFileDurableSync } from "./durable-file.ts";
import { storedOneOf, storedShape, storedTime, type StoredPart } from "./stored-file.ts";
import { requiredStoredJson } from "./stored-object.ts";
import { createChatIndex, removeChatIndexFile, indexFileOfRecord } from "./chat-index.ts";
import { LOREBOOK_DIR } from "./chat-lorebook.ts";

export type UserSex = "male" | "female" | "diverse";
// v0.8.19.48 (a USER's birth date need not be required): birthDate is optional (absent when not given)
export type UserProfile = { id: string; name: string; birthDate?: string; sex?: UserSex; avatarFile?: string; profile?: string };
/**
 * members: the group's Characters (in speaking order); userIds: its USER members. creatorId, establishedAt and
 * invitations: see group-invitations.ts (a group without creatorId is in use as it is).
 */
export type GroupConfig = { id: string; title: string; members: string[]; userIds: string[]; creatorId?: string; establishedAt?: string; invitations: Invitation[];
    /** v0.8.13.4: the talk-list folder (see ChatFolder). */
    folder?: ChatFolder;
    /** A chat a Character created: its chat.create.request (one group per request) and when its opening nudge was delivered. */
    creationRequestId?: string; openingDeliveredAt?: string };
/**
 * An admin request: the wanted Characters (members) and USERs (userIds), members and invitees alike. userIds left out:
 * a new group gets the active USER, an edited one keeps its USERs. historyImport (D4C only): the group is a past fact,
 * so the given people are members at once, without a creator or invitations. message: sent with new invitations.
 */
export type GroupInput = { id: string; title: string; members: string[]; userIds?: string[]; historyImport?: boolean; message?: string;
    /** v0.8.13.4: the talk-list folder; left out: a new group has none and an edited one keeps its folder; null: no folder. */
    folder?: ChatFolder | null };
type GroupsFile = { version: 1; groups: GroupConfig[] };
type UsersFile = { version: 1; activeUserId: string; users: UserProfile[] };
type MembershipInterval = { from: string; to?: string };
/** members: Character intervals; users: USER member intervals (recorded the same way). */
type MembershipFile = { version: 1; groups: Record<string, { title: string; members: Record<string, MembershipInterval[]>; users: Record<string, MembershipInterval[]> }> };

const USER_DIR = path.resolve("data/users");
const PUBLIC_USER_DIR = path.resolve("public/users");
const GROUP_DIR = path.resolve("data/groups");
const GROUPS_PATH = path.join(GROUP_DIR, "groups.json");
const MEMBERSHIP_PATH = path.join(GROUP_DIR, "group-membership-history.json");
const CHAT_DIR = path.resolve("data/chats");
const DEFAULT_USER_IMAGE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2rkcAAAAASUVORK5CYII=", "base64");
const DEFAULT_USER: UserProfile = { id: "user1", name: "USER", birthDate: "2000-01-01", profile: "" };
const DEFAULT_GROUPS: GroupsFile = { version: 1, groups: [] };
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/u;
/** Names Windows reserves for devices (any case): files named after them (USER cards, chat logs) cannot be opened. Checked for new IDs. */
const WINDOWS_RESERVED_ID = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/iu;
function refuseReservedId(id: string, label: string): void { if (WINDOWS_RESERVED_ID.test(id)) throw new Error(`${label} ID ${id} cannot be used: Windows reserves it (CON, PRN, AUX, NUL, COM0-9, LPT0-9).`); }

let settingsFile: SettingsFile;
let usersFile: UsersFile = { version: 1, activeUserId: DEFAULT_USER.id, users: [] };
let groupsFile: GroupsFile = structuredClone(DEFAULT_GROUPS);
let membershipFile: MembershipFile = { version: 1, groups: {} };

function validateId(value: unknown, label: string): string {
    const id = String(value ?? "").trim();
    if (!SAFE_ID.test(id) || ["__proto__", "constructor", "prototype"].includes(id)) throw new Error(`${label} ID is invalid.`);
    return id;
}
function validDate(value: unknown): string {
    const text = String(value ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(text) || Number.isNaN(Date.parse(text + "T00:00:00.000Z"))) throw new Error("birthDate must be YYYY-MM-DD.");
    return text;
}
function atomicWrite(filePath: string, value: unknown): void {
    mkdirSync(path.dirname(filePath), { recursive: true });
    const temp = `${filePath}.${process.pid}.tmp`;
    writeFileDurableSync(temp, JSON.stringify(value, null, 2) + "\n", "utf8");
    renameSync(temp, filePath);
}
/** v0.8.23.4.1 (R24: validateUser, 19, by its fields): a USER's name, one line of 1 to 80 characters. */
function userName(value: unknown): string {
    const name = String(value ?? "").trim();
    if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/u.test(name)) throw new Error("USER name is invalid.");
    return name;
}
/** v0.8.23.4.1 (R24: validateUser, 19, by its fields): a USER's sex, absent or one of the three. */
function userSex(sex: unknown): UserSex | undefined {
    if (sex !== undefined && !["male", "female", "diverse"].includes(sex as string)) throw new Error("USER sex is invalid.");
    return sex as UserSex | undefined;
}
function validateUser(input: UserProfile): UserProfile {
    const id = validateId(input?.id, "USER");
    const name = userName(input?.name);
    // v0.8.19.48: empty is no birth date; one that is given must be a date
    const birthDate = String(input?.birthDate ?? "").trim() ? validDate(input?.birthDate) : undefined;
    const sex = userSex(input?.sex);
    const profile = String(input?.profile ?? "").trim(); // v0.8.23.4.1 (T87): of any length (until then at most 4,000 characters)
    return { id, name, ...(birthDate ? { birthDate } : {}), ...(sex ? { sex } : {}), ...(profile ? { profile } : {}), avatarFile: `${id}.png` };
}
/** A group as data/groups/groups.json holds it: what each part is, is said by the file's description (`storedGroups`). */
type StoredGroup = Omit<GroupConfig, "folder"> & { folder?: unknown };
/** What the description cannot say of a group read from groups.json: no unknown field, the IDs' and the title's form, no member twice, which folders there are. */
function validateStoredGroup(raw: StoredGroup): GroupConfig {
    for (const key of Object.keys(raw)) if (!GROUP_FIELDS.includes(key)) throw new Error(`Group ${raw.id}: unknown field '${key}'.`);
    const base = validateGroup({ id: raw.id, title: raw.title, members: raw.members, userIds: raw.userIds });
    if (raw.creationRequestId !== undefined && !REQUEST_ID.test(raw.creationRequestId)) throw new Error(`Group ${base.id} creationRequestId is invalid.`);
    return { id: base.id, title: base.title, members: base.members, userIds: base.userIds as string[] /* given above, so checked */,
        ...(raw.creatorId !== undefined ? { creatorId: validateId(raw.creatorId, "Group creator") } : {}),
        ...(raw.establishedAt !== undefined ? { establishedAt: raw.establishedAt } : {}), invitations: validateInvitations(raw.invitations, base.id),
        ...(raw.creationRequestId !== undefined ? { creationRequestId: raw.creationRequestId } : {}),
        ...(raw.openingDeliveredAt !== undefined ? { openingDeliveredAt: raw.openingDeliveredAt } : {}), ...(raw.folder !== undefined ? { folder: validateFolder(raw.folder) } : {}) };
}
/** A chat title (group titles and named folders): 1-120 characters after trimming, no control characters. */
function validTitle(value: unknown): string | null {
    const title = String(value ?? "").trim();
    return !title || title.length > 120 || /[\u0000-\u001f\u007f]/u.test(title) ? null : title;
}
/** v0.8.13.4: a talk-list folder (ChatFolder). Unknown fields, kinds or an invalid name / Character ID are refused. */
export function validateFolder(value: unknown): ChatFolder {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Group folder must be an object.");
    const raw = value as Record<string, unknown>;
    if (raw.kind === "character") {
        if (Object.keys(raw).some((key) => key !== "kind" && key !== "id")) throw new Error("Group folder has an unknown field.");
        return { kind: "character", id: validateId(raw.id, "Folder Character") };
    }
    if (raw.kind === "named") {
        if (Object.keys(raw).some((key) => key !== "kind" && key !== "name")) throw new Error("Group folder has an unknown field.");
        const name = validTitle(raw.name);
        if (!name) throw new Error("Folder name is invalid (1-120 characters, no control characters).");
        return { kind: "named", name };
    }
    throw new Error("Group folder kind must be character or named.");
}
function validateGroup(input: GroupInput): Omit<GroupInput, "historyImport" | "message"> {
    const id = validateId(input?.id, "Group");
    const title = validTitle(input?.title);
    if (!title) throw new Error("Group title is invalid.");
    if (!Array.isArray(input?.members)) throw new Error("Group members must be an array of Character IDs.");
    const members = input.members.map((member) => validateId(member, "Character"));
    if (members.length > 256 || new Set(members).size !== members.length) throw new Error("Group Character IDs must be unique (max 256).");
    if (input.userIds === undefined) return { id, title, members };
    if (!Array.isArray(input.userIds)) throw new Error("Group userIds must be an array of USER IDs.");
    const userIds = input.userIds.map((userId) => validateId(userId, "USER"));
    if (userIds.length > 256 || new Set(userIds).size !== userIds.length) throw new Error("Group USER IDs must be unique (max 256).");
    return { id, title, members, userIds };
}
/** Every USER member must be an existing USER (checked for admin changes; see readGroups for the file). */
function requireExistingUsers(userIds: readonly string[]): void {
    const missing = userIds.filter((userId) => !usersFile.users.some((user) => user.id === userId));
    if (missing.length) throw new Error(`USER ${missing.join(", ")} does not exist.`);
}
function toUserCard(user: UserProfile, enabled = true): UserCardRecord {
    return { version: 1, enabled, id: user.id, name: user.name, ...(user.birthDate ? { birthDate: user.birthDate } : {}), ...(user.sex ? { sex: user.sex } : {}), ...(user.profile ? { profile: user.profile } : {}) };
}
function userCardPath(userId: string): string {
    const id = validateId(userId, "USER"), filePath = path.resolve(USER_DIR, `${id}.png`);
    if (!filePath.startsWith(USER_DIR + path.sep)) throw new Error("Invalid USER card path.");
    return filePath;
}
function publicUserImagePath(userId: string): string {
    const id = validateId(userId, "USER"), filePath = path.resolve(PUBLIC_USER_DIR, `${id}.png`);
    if (!filePath.startsWith(PUBLIC_USER_DIR + path.sep)) throw new Error("Invalid public USER image path.");
    return filePath;
}
/** v0.8.15.29: a USER card that cannot be read is an error naming the file (before, it was skipped with a warning). */
function loadUsersFromCards(): UserProfile[] {
    const users: UserProfile[] = [];
    for (const fileName of readdirSync(USER_DIR).filter((name) => name.toLowerCase().endsWith(".png")).sort()) {
        try {
            const card = loadUserCardFromPng(path.resolve(USER_DIR, fileName));
            if (card.enabled === false) continue;
            if (fileName !== `${card.id}.png`) throw new Error(`USER card filename must be ${card.id}.png.`);
            users.push(validateUser({ id: card.id, name: card.name, birthDate: card.birthDate, sex: card.sex, profile: card.profile }));
        } catch (error) { throw new Error(`data/users/${fileName}: ${error instanceof Error ? error.message : String(error)}`, { cause: error }); }
    }
    if (new Set(users.map((user) => user.id)).size !== users.length) throw new Error("Duplicate USER IDs in USER cards.");
    return users;
}
export function syncPublicUserImage(userId: string): void {
    const user = usersFile.users.find((item) => item.id === userId);
    if (!user) return;
    writeMetadataFreePng(userCardPath(user.id), publicUserImagePath(user.id));
}
/**
 * v0.8.22.11 (R10): what data/groups/groups.json holds, part by part (stored-file.ts): every text is a text and every time
 * a time (an ID or a title that was a number was made a text and went on). The parts with "?" are those the writer leaves
 * out: a group brought in as a past fact, or made by "+ New chat", has no creator, one not yet established has no establishedAt, only a chat a
 * Character created has its request and the time its opening was delivered, a chat outside every folder has none (a
 * folder's own parts are `validateFolder`'s, which the screens' requests go through too; here only that its texts are
 * texts). What the description cannot say (no unknown field, the form of an ID, nothing twice) is `validateStoredGroup`'s.
 */
const STORED_GROUP = { id: "string", title: "string", members: ["string"], userIds: ["string"], "creatorId?": "string", "establishedAt?": storedTime,
    invitations: [STORED_INVITATION], "creationRequestId?": "string", "openingDeliveredAt?": storedTime, "folder?": { "kind?": "string", "id?": "string", "name?": "string" } } as const satisfies StoredPart;
const GROUP_FIELDS: readonly string[] = Object.keys(STORED_GROUP).map((name) => name.replace(/\?$/u, "")); // the description's keys: one list
const storedGroups = storedShape<{ groups: StoredGroup[] }>({ version: storedOneOf(1), groups: [STORED_GROUP] });
/** The groups as stored, each checked; no such file is an error naming it, as every other reason is. */
function storedGroupList(): GroupConfig[] {
    return requiredStoredJson(GROUPS_PATH, (value) => {
        const inputs = storedGroups(value).groups.map((group) => validateStoredGroup(group));
        if (new Set(inputs.map((group) => group.id)).size !== inputs.length) throw new Error("Duplicate group IDs.");
        return inputs;
    });
}
/** A USER member whose card is gone (disabled outside Akane Chat) is not a member any more. */
function readGroups(): GroupsFile {
    const allUsers = usersFile.users.map((user) => user.id);
    return { version: 1, groups: storedGroupList().map((group) => ({ ...group, userIds: group.userIds.filter((userId) => allUsers.includes(userId)) })) };
}
/** v0.8.22.11 (R10): a time someone was a member from, and until (absent while they are). */
const STORED_INTERVALS: StoredPart = { "*": [{ from: storedTime, "to?": storedTime }] };
const storedMembership = storedShape<MembershipFile>({ version: storedOneOf(1), groups: { "*": { title: "string", members: STORED_INTERVALS, users: STORED_INTERVALS } } });
function readMembership(): MembershipFile {
    // v0.8.15.27: an unreadable or invalid history is an error. Before, it was taken as empty and then written over,
    // which lost the history silently. v0.8.15.29: the product has the file; a missing one is an error too.
    // v0.8.22.11: every part of it is looked at (a group's title and each time were not), through the one entry.
    return requiredStoredJson(MEMBERSHIP_PATH, storedMembership);
}
function syncIntervals(record: Record<string, MembershipInterval[]>, currentIds: readonly string[], now: string): void {
    const current = new Set(currentIds);
    for (const id of new Set([...Object.keys(record), ...currentIds])) {
        const intervals = record[id] ?? [], open = intervals.find((interval) => !interval.to);
        if (current.has(id) && !open) intervals.push({ from: now });
        if (!current.has(id) && open) open.to = now;
        if (intervals.length) record[id] = intervals;
    }
}
/** v0.8.15.8: the file is written only when the history changed (before, every reload of the groups rewrote it). */
function syncMembershipHistory(): void {
    const before = JSON.stringify(membershipFile);
    const now = new Date().toISOString();
    for (const group of groupsFile.groups) {
        const entry = membershipFile.groups[group.id] ?? { title: group.title, members: {}, users: {} };
        entry.title = group.title;
        syncIntervals(entry.members, group.members, now);
        // USER members are recorded like Characters.
        syncIntervals(entry.users, group.userIds, now);
        membershipFile.groups[group.id] = entry;
    }
    if (JSON.stringify(membershipFile) !== before || !existsSync(MEMBERSHIP_PATH)) atomicWrite(MEMBERSHIP_PATH, membershipFile);
}
/** Persist first; a failed save leaves every in-memory settings view unchanged. */
function commitSettings(next: SettingsFile): void {
    const validated = validateSettings(next);
    atomicWrite(SETTINGS_PATH, validated);
    settingsFile = validated;
    setDetailedDiagnosticsEnabled(validated.detailedLogs);
    setConfiguredTimeZone(validated.ui.timeZone);
    usersFile.activeUserId = validated.activeUserId;
}

export function loadConfiguration(): void {
    // v0.8.15.29: reading only. The initial files (the groups, the membership history, the first USER card and its public
    // image) are in the product; a missing or unreadable one is an error. Before, loading created the missing ones, wrote
    // every USER's public image and reconciled the membership history, each time this file was loaded.
    settingsFile = readSettingsFile();
    setDetailedDiagnosticsEnabled(settingsFile.detailedLogs);
    usersFile = { version: 1, activeUserId: settingsFile.activeUserId, users: loadUsersFromCards() };
    if (!usersFile.users.some((user) => user.id === usersFile.activeUserId)) throw new Error(`Active USER ${usersFile.activeUserId} does not exist.`);
    groupsFile = readGroups(); // after the USERs: USER members whose card is gone are dropped
    membershipFile = readMembership();
    for (const group of groupsFile.groups) if (usersFile.users.some((user) => user.id === group.id)) throw new Error(`Group ID ${group.id} conflicts with a USER ID.`);
    setConfiguredTimeZone(settingsFile.ui.timeZone);
}

export function getUsersConfig(): UsersFile { return structuredClone(usersFile); }
export function getActiveUserProfile(): UserProfile { const user = usersFile.users.find((item) => item.id === usersFile.activeUserId); if (!user) throw new Error("Active USER is unavailable."); return structuredClone(user); }
export function getUserProfile(userId: string): UserProfile | undefined { const user = usersFile.users.find((item) => item.id === userId); return user ? structuredClone(user) : undefined; }
export function setActiveUser(userId: string): void { const id = validateId(userId, "USER"); if (!usersFile.users.some((user) => user.id === id)) throw new Error(`USER ${id} does not exist.`); commitSettings({ ...settingsFile, activeUserId: id }); }
export function getChatPort(): number { return settingsFile.ports.akaneChat; }
/**
 * v0.8.19.15: [UI language] "Auto" — ui.locale "auto" follows the browser's language. getUiLocaleSetting
 * is the setting ("auto" or a language); getUiLocale the language in use (for "auto", ui.autoLocale, the language a page
 * told last, English until one did). Everything on the server (the Concierges, the conversation language's fallback,
 * the local setup, <html lang>) uses getUiLocale.
 */
export const UI_LOCALE_AUTO = "auto";
export function getUiLocaleSetting(): string { return settingsFile.ui.locale; }
export function getUiLocale(): string { return settingsFile.ui.locale === UI_LOCALE_AUTO ? (settingsFile.ui.autoLocale || "en") : settingsFile.ui.locale; }
/** v0.8.19.15: whether a page has told the language "Auto" stands for (always true for a chosen language). */
export function uiLocaleKnown(): boolean { return settingsFile.ui.locale !== UI_LOCALE_AUTO || Boolean(settingsFile.ui.autoLocale); }
export function setUiLocale(locale: string): string { const value = String(locale ?? "").trim(); if (!/^[A-Za-z0-9_-]{2,20}$/u.test(value)) throw new Error("UI locale is invalid."); commitSettings({ ...settingsFile, ui: { ...settingsFile.ui, locale: value } }); return value; }
/** v0.8.19.15: the language "Auto" stands for (one of `supported`, the UI languages); written only when it changed. */
export function setUiAutoLocale(locale: string, supported: readonly string[]): string {
    const value = String(locale ?? "").trim();
    if (!supported.includes(value)) throw new Error(`Unsupported UI language: ${value || "(empty)"}`);
    if (settingsFile.ui.autoLocale !== value) commitSettings({ ...settingsFile, ui: { ...settingsFile.ui, autoLocale: value } });
    return value;
}
/** v0.8.13.24: the descriptions on the Character settings screens (shared by Gold Experience, Heaven's Door and the editor here). */
export function getUiShowHints(): boolean { return settingsFile.ui.showHints; }
export function setUiShowHints(show: unknown): boolean {
    if (typeof show !== "boolean") throw new Error("show must be a boolean.");
    commitSettings({ ...settingsFile, ui: { ...settingsFile.ui, showHints: show } }); return show;
}
/** v0.8.19.125 (kept through an update): where LLM Activity is shown (ui.llmActivityMode), inside Akane Chat's page by default. */
export function getUiLlmActivityMode(): LlmActivityMode { return settingsFile.ui.llmActivityMode; }
export function setUiLlmActivityMode(mode: unknown): LlmActivityMode {
    if (mode !== "inline" && mode !== "tab") throw new Error("mode must be inline or tab.");
    commitSettings({ ...settingsFile, ui: { ...settingsFile.ui, llmActivityMode: mode } }); return mode;
}
/** T135: AI Model Activity's look (ui.llmActivityTaste), chosen in Settings left of where it is shown; 70s by default. */
export function getUiLlmActivityTaste(): LlmActivityTaste { return settingsFile.ui.llmActivityTaste; }
export function setUiLlmActivityTaste(taste: unknown): LlmActivityTaste {
    const value = llmActivityTasteOf(taste, "taste");
    commitSettings({ ...settingsFile, ui: { ...settingsFile.ui, llmActivityTaste: value } }); return value;
}
/** v0.8.19.112 ([Backup] in Settings): the backup folder and the schedule (off until set). */
export function getBackupSettings(): BackupSettings { return settingsFile.backup; }
/** T192: [Use from other devices on the LAN] as saved (Akane Chat reads it when it starts: lan-access.ts). */
export function getLanAccess(): boolean { return settingsFile.lanAccess; }
export function setLanAccess(on: unknown): boolean {
    if (typeof on !== "boolean") throw new Error("lanAccess must be true or false.");
    commitSettings({ ...settingsFile, lanAccess: on }); return on;
}
/** T322: [Show diagrams (Mermaid) in chats] (mermaid-library.ts; the Characters are told it while it is on). */
export function getMermaidDiagrams(): boolean { return settingsFile.mermaidDiagrams; }
export function setMermaidDiagrams(on: unknown): boolean {
    if (typeof on !== "boolean") throw new Error("mermaidDiagrams must be true or false.");
    commitSettings({ ...settingsFile, mermaidDiagrams: on }); return on;
}
export function setBackupSettings(next: BackupSettings): BackupSettings { commitSettings({ ...settingsFile, backup: next }); return next; }
/** T241: the light or dark mode of every screen, or the system's ("system", the default) (ui.theme), chosen right of [UI language]. */
export function getUiTheme(): UiTheme { return settingsFile.ui.theme; }
export function setUiTheme(theme: unknown): UiTheme {
    const value = UI_THEMES.find((one) => one === theme);
    if (value === undefined) throw new Error("theme must be light, dark or system.");
    commitSettings({ ...settingsFile, ui: { ...settingsFile.ui, theme: value } }); return value;
}
/** v0.8.19.0 (a switch at the top of Settings, simple by default): how Settings is shown (ui.settingsMode). */
export type UiSettingsMode = "simple" | "detailed";
export function getUiSettingsMode(): UiSettingsMode { return settingsFile.ui.settingsMode; }
export function setUiSettingsMode(mode: unknown): UiSettingsMode {
    if (mode !== "simple" && mode !== "detailed") throw new Error("mode must be simple or detailed.");
    commitSettings({ ...settingsFile, ui: { ...settingsFile.ui, settingsMode: mode } }); return mode;
}
/**
 * v0.8.19.0 ([Move Characters from another system] moves from the menu to Settings once a migration succeeded or five Characters or more are registered, as the API keys are): whether it has moved (ui.migrationInSettings). It does not move back.
 */
export function getUiMigrationInSettings(): boolean { return settingsFile.ui.migrationInSettings; }
export function markUiMigrationInSettings(): void {
    if (settingsFile.ui.migrationInSettings === true) return;
    commitSettings({ ...settingsFile, ui: { ...settingsFile.ui, migrationInSettings: true } });
}
/** v0.8.13.27: the default AI model ("" = none). */
export function getDefaultModel(): string { return settingsFile.defaultModel; }
export function setDefaultModel(model: string): string {
    const value = String(model ?? "").trim();
    if (value.length > 120) throw new Error("The model ID is too long.");
    commitSettings({ ...settingsFile, defaultModel: value }); return value;
}
/**
 * v0.8.18.0: the time zone of every chat that has none of its own (chat-time-zone.ts): the setting
 * (getUiTimeZoneSetting: "local", the PC's, by default, or an IANA zone), and the IANA zone it stands for (getUiTimeZone).
 */
export function getUiTimeZoneSetting(): string { return settingsFile.ui.timeZone; }
export function getUiTimeZone(): string { return resolveTimeZone(settingsFile.ui.timeZone); }
export function setUiTimeZone(timeZone: string): string { const value = String(timeZone ?? "").trim(); if (!isTimeZoneSetting(value)) throw new Error("UI time zone is invalid."); commitSettings({ ...settingsFile, ui: { ...settingsFile.ui, timeZone: value } }); return value; }
/** v0.8.10.1: groups (still existing) the Character used to be in and is not in now, newest departure first. */
export function formerGroupsOf(instanceId: string): Array<{ id: string; title: string; leftAt: string }> {
    const result: Array<{ id: string; title: string; leftAt: string }> = [];
    for (const group of groupsFile.groups) {
        if (group.members.includes(instanceId)) continue;
        const intervals = membershipFile.groups[group.id]?.members[instanceId] ?? [];
        const last = intervals.at(-1);
        if (last?.to) result.push({ id: group.id, title: group.title, leftAt: last.to });
    }
    return result.sort((a, b) => b.leftAt.localeCompare(a.leftAt));
}
export function getGroupConfigs(): GroupConfig[] { return structuredClone(groupsFile.groups); }
export function reloadGroupsFromDisk(): void { groupsFile = readGroups(); membershipFile = readMembership(); syncMembershipHistory(); groupFilesSeen = groupFilesSignature(); }
/**
 * v0.8.15.64 (GPT's finding, relayed): the invitation delivery ran every 2 seconds and began with a full
 * reload of the groups, the membership history and the Character registry, whether or not anything was pending. The
 * periodic pass now reloads only when one of those files has changed on disk since the last reload (size and mtime; a
 * stat each, not a parse). Every change made in this process reloads anyway, so this only catches a change from outside.
 */
let groupFilesSeen = "";
function groupFilesSignature(): string {
    return [GROUPS_PATH, MEMBERSHIP_PATH, REGISTRY_FILE].map((file) => { try { const s = statSync(file); return `${s.size}:${s.mtimeMs}`; } catch { return "-"; } }).join("|");
}
export function groupFilesChangedOnDisk(): boolean { return groupFilesSignature() !== groupFilesSeen; }
/**
 * Create or edit a group from the admin API. The inviter is whoever acts (the active USER for the Settings screen).
 * New group: the inviter is its creator and first member; everyone else wanted is invited. Edit: see planGroupPeople
 * (new people are invited, removed members leave at once, removed pending invitations are cancelled).
 * historyImport (D4C's migration, a new group only): the given people are members at once (no creator, no invitations).
 * Returns the group and who was invited now.
 */
export function upsertGroup(input: GroupInput, originalId?: string, inviterId = usersFile.activeUserId): GroupConfig & { invited: string[] } {
    // v0.8.22.110 (T54: this was 37; split by role, each as before): the group's ID and the checks (checkedGroupTarget), its
    // folder (groupFolderOf), its people (importedGroup / invitedGroup), then the save.
    const { input: given, validated, existing } = checkedGroupTarget(input, originalId);
    const message = invitationMessage(given.message);
    const before = existing >= 0 ? groupsFile.groups[existing]! : null;
    const folder = groupFolderOf(given.folder, before);
    const wantedUsers = validated.userIds ?? (before ? [...before.userIds] : [inviterId]);
    requireExistingUsers(wantedUsers);
    const { group, invited } = given.historyImport ? { group: importedGroup(validated, wantedUsers), invited: [] as string[] } : invitedGroup(validated, before, wantedUsers, inviterId, message);
    if (folder) group.folder = folder;
    // v0.8.15.47: the index of the chat's record is made when the chat is made.
    if (existing < 0) createChatIndex(group.id);
    if (existing >= 0) groupsFile.groups[existing] = group; else groupsFile.groups.push(group);
    saveGroups(); return { ...structuredClone(group), invited };
}
type ValidatedGroup = ReturnType<typeof validateGroup>;
/** The input (with a new ID when none is given), validated, and the index of the group it edits (-1: a new one). */
function checkedGroupTarget(input: GroupInput, originalId: string | undefined): { input: GroupInput; validated: ValidatedGroup; existing: number } {
    // v0.8.13.16: a new group's ID when none is given (Settings no longer asks for one), like the chats Characters make.
    if (!originalId && !(typeof input.id === "string" && input.id.trim())) { const taken = takenIds(); input = { ...input, id: newChatId((id) => taken.has(id)) }; }
    const validated = validateGroup(input);
    if (originalId && originalId !== validated.id) throw new Error("Existing group IDs cannot be changed.");
    if (usersFile.users.some((user) => user.id === validated.id)) throw new Error(`Group ID ${validated.id} conflicts with a USER ID.`);
    const existing = groupsFile.groups.findIndex((item) => item.id === (originalId ?? validated.id));
    if (!originalId && existing >= 0) throw new Error(`Group ${validated.id} already exists.`);
    if (existing < 0) refuseReservedId(validated.id, "Group");
    if (input.historyImport !== undefined && (input.historyImport !== true || existing >= 0)) throw new Error("historyImport is only for creating a group (D4C).");
    return { input, validated, existing };
}
/** The folder: unchanged when not given, none when null, else the given one checked. */
function groupFolderOf(given: GroupInput["folder"], before: GroupConfig | null): GroupConfig["folder"] {
    return given === undefined ? before?.folder : given === null ? undefined : validateFolder(given);
}
/** historyImport (see upsertGroup; a new group only): the given people are members at once (no creator, no invitations). */
function importedGroup(validated: ValidatedGroup, wantedUsers: string[]): GroupConfig {
    return { id: validated.id, title: validated.title, members: validated.members, userIds: wantedUsers, invitations: [] };
}
/** A group made or edited from the Settings screen: its people planned (planGroupPeople), what it keeps of before. */
function invitedGroup(validated: ValidatedGroup, before: GroupConfig | null, wantedUsers: string[], inviterId: string, message: ReturnType<typeof invitationMessage>): { group: GroupConfig; invited: string[] } {
    const creator = before ? before.creatorId : inviterId;
    // The creator is a member from the start (a new group always has it, whatever was checked).
    const current = before ?? { members: [], userIds: usersFile.users.some((user) => user.id === inviterId) ? [inviterId] : [], invitations: [] };
    const wanted = { members: validated.members, userIds: !before && current.userIds.includes(inviterId) && !wantedUsers.includes(inviterId) ? [inviterId, ...wantedUsers] : wantedUsers };
    const plan = planGroupPeople(current, wanted, inviterId, new Date().toISOString(), message);
    const group: GroupConfig = { id: validated.id, title: validated.title, members: plan.members, userIds: plan.userIds, ...(creator ? { creatorId: creator } : {}),
        ...keptOfBefore(before, plan.invitations) };
    return { group, invited: plan.invited };
}
/** What an edited group keeps of before (its establishment, its creation request, its opening), the invitations in their place. */
function keptOfBefore(before: GroupConfig | null, invitations: GroupConfig["invitations"]): Pick<GroupConfig, "invitations"> & Partial<Pick<GroupConfig, "establishedAt" | "creationRequestId" | "openingDeliveredAt">> {
    return { ...(before?.establishedAt ? { establishedAt: before.establishedAt } : {}), invitations,
        ...(before?.creationRequestId ? { creationRequestId: before.creationRequestId } : {}), ...(before?.openingDeliveredAt ? { openingDeliveredAt: before.openingDeliveredAt } : {}) };
}
/**
 * T330: the order of two texts by their code points (the same text in the same form: NFC). It is no language's sorting rule and
 * the same on every device, so the groups are kept in one order whatever the language of the titles, the screen or the device
 * (until T330 the titles were sorted by the Japanese rule).
 */
function compareCodePoints(a: string, b: string): number {
    const left = Array.from(a.normalize("NFC")), right = Array.from(b.normalize("NFC"));
    for (let index = 0; index < Math.min(left.length, right.length); index++) {
        const difference = left[index]!.codePointAt(0)! - right[index]!.codePointAt(0)!;
        if (difference) return difference;
    }
    return left.length - right.length;
}
function saveGroups(): void {
    groupsFile.groups.sort((a, b) => compareCodePoints(a.title, b.title) || compareCodePoints(a.id, b.id));
    atomicWrite(GROUPS_PATH, groupsFile); syncMembershipHistory();
}
/**
 * An invitee's answer (a Character's own decision, or a USER in the talk list). Only a pending invitation can be
 * answered (status 409 otherwise). Accepting makes the invitee a member (a Character joins at the end of the speaking
 * order; recorded in the membership history) and establishes the group if it was not yet.
 */
export function answerInvitation(groupId: string, inviteeId: string, accept: boolean, invitedAt?: string): GroupConfig {
    const group = groupsFile.groups.find((item) => item.id === groupId);
    // invitedAt (sent by Characters) names the invitation answered: an answer to an invitation that was cancelled and
    // sent again meanwhile is refused instead of being applied to the new one.
    const invitation = group?.invitations.find((item) => item.inviteeId === inviteeId && item.state === "pending" && (invitedAt === undefined || item.invitedAt === invitedAt));
    if (!group || !invitation) throw Object.assign(new Error(`${inviteeId} has no pending invitation to ${groupId}.`), { status: 409, code: "no_pending_invitation" });
    const now = new Date().toISOString();
    invitation.state = accept ? "accepted" : "declined"; invitation.answeredAt = now;
    if (accept) {
        if (usersFile.users.some((user) => user.id === inviteeId)) { if (!group.userIds.includes(inviteeId)) group.userIds.push(inviteeId); }
        else if (!group.members.includes(inviteeId)) group.members.push(inviteeId);
        group.establishedAt ??= now;
    }
    saveGroups(); return structuredClone(group);
}
/** A Character's inbox accepted the invitation (Akane Chat stops delivering it). Ignored when it changed meanwhile. */
const REQUEST_ID = /^[A-Za-z0-9_-]{1,80}$/u;
/** Rejection of a chat.create.request: the reason the Character is told (nothing is created). */
export class ChatCreateError extends Error {
    readonly reason: string;
    constructor(reason: string, message: string) { super(message); this.reason = reason; }
}
/**
 * Have these two people been in a chat together (now or before)? A Character's individual chat counts with its
 * producer; a group counts when both appear in its membership history (members or USERs, current or past, deleted groups too).
 */
export function haveSharedChat(a: string, b: string): boolean {
    const producers = registeredCharacterProducers();
    if (producers.get(a) === b || producers.get(b) === a) return true;
    for (const entry of Object.values(membershipFile.groups)) {
        const people = new Set([...Object.keys(entry.members), ...Object.keys(entry.users)]);
        if (people.has(a) && people.has(b)) return true;
    }
    return groupsFile.groups.some((group) => { const people = [...group.members, ...group.userIds]; return people.includes(a) && people.includes(b); });
}
/** A new chat ID: chat-YYYYMMDD-<6 hex>, used by nobody (USER, group, Character, old chat log). */
/** Every ID already used for a USER, a group, a Character or a chat file (lower case). */
function takenIds(): Set<string> {
    return new Set([...usersFile.users.map((user) => user.id), ...groupsFile.groups.map((group) => group.id), ...registeredCharacterProducers().keys(), ...(existsSync(CHAT_DIR) ? readdirSync(CHAT_DIR).map((name) => name.replace(/\.jsonl$/u, "")) : [])].map((id) => id.toLowerCase()));
}
/**
 * v0.8.13.16: a new USER's ID when none is given (Settings no longer asks for one). Never one used before by anyone
 * now here, and random, so a new USER never takes over the ID (and so what Characters remember) of a deleted one.
 */
export function newUserId(taken: (id: string) => boolean = (id) => takenIds().has(id)): string {
    for (;;) {
        const id = `user-${randomBytes(3).toString("hex")}`;
        if (!taken(id)) return id;
    }
}
export function newChatId(taken: (id: string) => boolean, now = new Date()): string {
    const day = zonedDateString(zonedParts(now, getConfiguredTimeZone())).replaceAll("-", ""); // T330: the day in the time zone for all chats
    for (;;) {
        const id = `chat-${day}-${randomBytes(3).toString("hex")}`;
        if (!WINDOWS_RESERVED_ID.test(id) && !taken(id.toLowerCase())) return id;
    }
}
/** The invitees of a chat a Character creates (T54: out of createGroupByCharacter): given, unique, not the creator, known and acquainted. */
function groupInvitees(input: { creatorId: string; inviteeIds: unknown; isCharacter: (id: string) => boolean }): string[] {
    if (!Array.isArray(input.inviteeIds) || input.inviteeIds.length === 0) throw new ChatCreateError("no_invitees", "Nobody is invited.");
    const inviteeIds = input.inviteeIds.map(String);
    if (new Set(inviteeIds).size !== inviteeIds.length || inviteeIds.includes(input.creatorId)) throw new ChatCreateError("invalid_invitee", "Invitees must be unique and must not include the creator.");
    const unknown = inviteeIds.filter((id) => !usersFile.users.some((user) => user.id === id) && !input.isCharacter(id));
    if (unknown.length) throw new ChatCreateError("invalid_invitee", `Unknown invitee: ${unknown.join(", ")}.`);
    const strangers = inviteeIds.filter((id) => !haveSharedChat(input.creatorId, id));
    if (strangers.length) throw new ChatCreateError("not_acquainted", `Never in a chat together: ${strangers.join(", ")}.`);
    return inviteeIds;
}
/**
 * A Character creates a chat (chat.create.request): a new group whose creator and first member is the Character, with an
 * invitation (and its message) to everyone it names. Every invitee must exist and must have shared a chat with it.
 * Idempotent on requestId: a repeated request gets the chat the first one created. No limits on how many.
 */
export function createGroupByCharacter(input: { requestId: unknown; creatorId: string; title: unknown; inviteeIds: unknown; message: unknown; isCharacter: (id: string) => boolean }): { group: GroupConfig; created: boolean } {
    if (typeof input.requestId !== "string" || !REQUEST_ID.test(input.requestId)) throw new ChatCreateError("invalid_request", "requestId is invalid.");
    const existing = groupsFile.groups.find((group) => group.creatorId === input.creatorId && group.creationRequestId === input.requestId);
    if (existing) return { group: structuredClone(existing), created: false };
    const title = String(input.title ?? "").trim();
    if (!title || title.length > 120 || /[\u0000-\u001f\u007f]/u.test(title)) throw new ChatCreateError("invalid_title", "The chat title is invalid (1-120 characters).");
    let message: string | undefined;
    try { message = invitationMessage(input.message); } catch (error) { throw new ChatCreateError("invalid_request", (error as Error).message); }
    const inviteeIds = groupInvitees(input);
    const taken = takenIds();
    const now = new Date().toISOString();
    const group: GroupConfig = { id: newChatId((id) => taken.has(id)), title, members: [input.creatorId], userIds: [], creatorId: input.creatorId, creationRequestId: input.requestId,
        invitations: inviteeIds.map((inviteeId) => ({ inviteeId, inviterId: input.creatorId, invitedAt: now, state: "pending" as const, ...(message ? { message } : {}) })) };
    createChatIndex(group.id); // v0.8.15.47: the chat's index is made with the chat
    groupsFile.groups.push(group); saveGroups();
    return { group: structuredClone(group), created: true };
}
/**
 * v0.8.13.4: "+ New chat" in a talk-list folder: a new group with the same Characters and USER members as a chat the
 * acting USER is in, in the same folder. The same people are already together, so they are members at once (no creator,
 * no invitations; established). The title is given (the folder name and the date and time).
 */
export function createFollowUpGroup(input: { title: string; members: readonly string[]; userIds: readonly string[]; folder?: ChatFolder }): GroupConfig {
    const title = validTitle(input.title);
    if (!title) throw new Error("Group title is invalid.");
    if (!input.members.length) throw new Error("A new chat needs a Character.");
    requireExistingUsers(input.userIds);
    const taken = new Set([...usersFile.users.map((user) => user.id), ...groupsFile.groups.map((group) => group.id), ...registeredCharacterProducers().keys(), ...(existsSync(CHAT_DIR) ? readdirSync(CHAT_DIR).map((name) => name.replace(/\.jsonl$/u, "")) : [])].map((id) => id.toLowerCase()));
    const group: GroupConfig = { id: newChatId((id) => taken.has(id)), title, members: [...input.members], userIds: [...input.userIds], invitations: [], ...(input.folder ? { folder: validateFolder(input.folder) } : {}) };
    createChatIndex(group.id); // v0.8.15.47: the chat's index is made with the chat
    groupsFile.groups.push(group); saveGroups();
    return structuredClone(group);
}
/** The creator Character was told its chat is established (it opens the conversation once). */
export function markOpeningDelivered(groupId: string): void {
    const group = groupsFile.groups.find((item) => item.id === groupId);
    if (!group || group.openingDeliveredAt) return;
    group.openingDeliveredAt = new Date().toISOString(); atomicWrite(GROUPS_PATH, groupsFile);
}
export function markInvitationDelivered(groupId: string, inviteeId: string, invitedAt: string): void {
    const invitation = groupsFile.groups.find((item) => item.id === groupId)?.invitations.find((item) => item.inviteeId === inviteeId && item.invitedAt === invitedAt && item.state === "pending");
    if (!invitation || invitation.deliveredAt) return;
    invitation.deliveredAt = new Date().toISOString(); atomicWrite(GROUPS_PATH, groupsFile);
}
/** Someone who no longer exists (a deleted USER or Character) leaves every group and its invitations. */
export function removeFromAllGroups(id: string): string[] {
    const changed = groupsFile.groups.filter((group) => group.members.includes(id) || group.userIds.includes(id) || group.invitations.some((item) => item.inviteeId === id)).map((group) => group.id);
    if (!changed.length) return [];
    for (const group of groupsFile.groups) {
        group.members = group.members.filter((member) => member !== id); group.userIds = group.userIds.filter((member) => member !== id);
        group.invitations = group.invitations.filter((item) => item.inviteeId !== id);
    }
    saveGroups(); return changed;
}
/**
 * v0.8.18.0 (a BAN only keeps the Character out of the chats; it leaves its groups): a BANned
 * Character leaves every group, as removeFromAllGroups, except the chats in its own talk-list folder that have no other
 * Character ("+ New chat" in its individual chat): those are kept as they are, hidden with its individual chat while it is
 * BANned (chats.ts) and back with its revival. A chat in its folder where other Characters stay leaves the folder (it stays
 * a group chat of theirs). Returns the IDs of the groups changed.
 */
export function leaveGroupsOnBan(instanceId: string): string[] {
    const own = (group: GroupConfig) => group.folder?.kind === "character" && group.folder.id === instanceId && group.members.every((member) => member === instanceId);
    const changed = groupsFile.groups.filter((group) => !own(group) && (group.members.includes(instanceId) || group.userIds.includes(instanceId) || group.invitations.some((item) => item.inviteeId === instanceId) || (group.folder?.kind === "character" && group.folder.id === instanceId)));
    if (!changed.length) return [];
    for (const group of changed) {
        group.members = group.members.filter((member) => member !== instanceId); group.userIds = group.userIds.filter((member) => member !== instanceId);
        group.invitations = group.invitations.filter((item) => item.inviteeId !== instanceId);
        if (group.folder?.kind === "character" && group.folder.id === instanceId) delete group.folder;
    }
    saveGroups(); return changed.map((group) => group.id);
}
export function deleteGroup(groupId: string): void {
    const id = validateId(groupId, "Group"), index = groupsFile.groups.findIndex((group) => group.id === id);
    if (index < 0) throw new Error(`Group ${id} does not exist.`);
    const now = new Date().toISOString(), history = membershipFile.groups[id];
    if (history) for (const intervals of Object.values(history.members)) for (const interval of intervals) if (!interval.to) interval.to = now;
    groupsFile.groups.splice(index, 1); atomicWrite(GROUPS_PATH, groupsFile); atomicWrite(MEMBERSHIP_PATH, membershipFile);
    // v0.8.15.47: Akane Chat's copy of the group conversation is deleted with the group, with its
    // index (until v0.8.15.46 it was kept in data/chats/.deleted; nothing ever restored it). Each Character keeps its own
    // record and memories of the group. v0.8.19.238: and its lorebook (chat-lorebook.ts).
    const log = path.join(CHAT_DIR, `${id}.jsonl`);
    try { removeChatIndexFile(indexFileOfRecord(log)); if (existsSync(log)) unlinkSync(log); rmSync(path.join(LOREBOOK_DIR, `${id}.json`), { force: true }); }
    catch (error) { console.error(`[Config] group ${id} was deleted but its chat log could not be deleted: ${error instanceof Error ? error.message : String(error)}`); }
}
/** The ID a USER is saved under (T54: out of upsertUser): not another one for an existing USER, nor a group's, a taken or a reserved one. */
function refuseUserId(id: string, existing: boolean, originalId?: string): void {
    if (originalId && originalId !== id) throw new Error("Existing USER IDs cannot be changed.");
    if (groupsFile.groups.some((group) => group.id === id)) throw new Error(`USER ID ${id} conflicts with a group ID.`);
    if (!existing && usersFile.users.some((user) => user.id === id)) throw new Error(`USER ${id} already exists.`);
    if (!existing) refuseReservedId(id, "USER");
}
/** v0.8.19.48: the birth date, sex and profile of an existing USER kept when the request leaves them out (T54: out of upsertUser). */
function keptFields(input: UserProfile, existing: UserProfile): UserProfile {
    return { ...input, ...(input.birthDate === undefined ? { birthDate: existing.birthDate } : {}), ...(input.sex === undefined ? { sex: existing.sex } : {}), ...(input.profile === undefined ? { profile: existing.profile } : {}) };
}
export function upsertUser(input: UserProfile, originalId?: string): UserProfile {
    if (!originalId && !(typeof input.id === "string" && input.id.trim())) input = { ...input, id: newUserId() };
    const existing = originalId ? usersFile.users.find((item) => item.id === originalId) : undefined;
    // v0.8.19.48: a birth date left out of the request is kept (an empty one removes it), as the sex and the profile
    const merged = validateUser(existing ? keptFields(input, existing) : input);
    refuseUserId(merged.id, existing !== undefined, originalId);
    const filePath = userCardPath(merged.id);
    if (!existsSync(filePath)) initializeUserCardFromPng(DEFAULT_USER_IMAGE, filePath, toUserCard(merged)); else updateUserCardInPng(filePath, toUserCard(merged));
    usersFile.users = loadUsersFromCards(); syncPublicUserImage(merged.id);
    return structuredClone(usersFile.users.find((user) => user.id === merged.id) ?? merged);
}
/**
 * Deleting a USER: refused (status 409) while the USER is the producer of a Character's individual chat, naming those
 * Characters. Otherwise the USER leaves every group (a group left without USER members stays; it is just not listed).
 * Returns the groups the USER was removed from.
 */
export function deleteUser(userId: string, characterName: (instanceId: string) => string | undefined = () => undefined): string[] {
    const id = validateId(userId, "USER");
    if (usersFile.activeUserId === id) throw new Error("The active USER cannot be deleted. Select another USER first.");
    const existing = usersFile.users.find((user) => user.id === id);
    if (!existing) throw new Error(`USER ${id} does not exist.`);
    if (usersFile.users.length <= 1) throw new Error("At least one USER is required.");
    // v0.8.19.48: a Concierge's or a Butler's individual chat is every USER's, so its producer may be deleted
    const shared = sharedDefaultCharacterIds(), owned = charactersProducedBy(id).filter((instanceId) => !shared.has(instanceId));
    if (owned.length) {
        const names = owned.map((instanceId) => { const name = characterName(instanceId); return name && name !== instanceId ? `${name} (${instanceId})` : instanceId; });
        throw Object.assign(new Error(`USER ${existing.name} cannot be deleted: it is the producer of the individual chat with ${names.join(", ")}.`), { status: 409 });
    }
    updateUserCardInPng(userCardPath(id), toUserCard(existing, false)); usersFile.users = loadUsersFromCards();
    const preview = publicUserImagePath(id); if (existsSync(preview)) unlinkSync(preview);
    return removeFromAllGroups(id);
}
export function replaceUserCardImage(userId: string, image: Buffer): UserProfile {
    const user = usersFile.users.find((item) => item.id === userId); if (!user) throw new Error(`USER ${userId} does not exist.`);
    replaceUserImageInPng(userCardPath(userId), image); usersFile.users = loadUsersFromCards(); syncPublicUserImage(userId);
    return structuredClone(usersFile.users.find((item) => item.id === userId) ?? user);
}
export function configPaths(): { settings: string; users: string; groups: string; membership: string; independentCharacters: string } {
    return { settings: SETTINGS_PATH, users: `${USER_DIR}/*.png#akane_user`, groups: GROUPS_PATH, membership: MEMBERSHIP_PATH, independentCharacters: path.resolve("config/independent-characters.json") };
}

loadConfiguration();
