import { randomUUID } from "node:crypto";
import type { ChatCharacter, ChatGroup, ChatUser } from "./yaori.ts";
import { chatTitle, deriveId, ID_PATTERN, WINDOWS_RESERVED_ID } from "./ids.ts";
import { Ledger } from "./ledger.ts";
import type { SakanaKeyKind } from "./sakana-probe.ts";
import { emptyStats, type ConversationStats, type MigrationSource, type Problem, type SourceSnapshot } from "./source.ts";

/**
 * The preview (plan) of a migration and the user's choices on it.
 * - Everything is selectable and selected by default: Characters, personas (USERs) and chats (each SillyTavern chat
 *   file). Unselected items are not migrated, and their choices are not checked (an unselected Character needs no birth
 *   date or type). A later run can select them (the ledger skips what is done).
 * - A selected Character: its Yaori ID is derived from its name (editable), its birth date comes from the card when the
 *   card states one (otherwise required), its type is required. Its individual (1:1) chat starts empty.
 * - Its producer (producerUser): of the USERs the personas speaking in its own chat files are migrated to, the one with
 *   the most messages in those files (SillyTavern group chats do not count); a tie goes to the one whose first message
 *   is earliest. No such USER: the USER active in Akane Chat.
 * - Or a selected Character is merged into an existing Yaori Character (mode "merge"): nothing is created, its chat files
 *   become groups of that Character, whose producer and settings never change. card "yaori" keeps the Yaori card as
 *   it is; card "sillytavern" replaces the Yaori card's texts (name, description, personality, scenario, first message,
 *   example messages, system prompt, post-history instructions) and picture with the SillyTavern card's, through the
 *   Character's own management API (via Akane Chat): the Character must be running, and at most one SillyTavern card per
 *   Yaori Character. Default: an existing Yaori Character with the same name (trimmed, any case) with "yaori", else new.
 * - A SillyTavern group can be left out (its row's checkbox): none of its chat files is migrated then.
 * - A selected persona (or other USER name found in the chats) becomes a USER: an existing Yaori USER with the same
 *   name is assigned by default, otherwise a new USER is created (its birth date may be left empty: v0.8.19.48).
 * - Every chat file becomes its own Yaori group chat (never merged), titled with the file name (chatTitle). Members:
 *   the Character (a Character's file) or the SillyTavern group's members and the Characters speaking in the file (a
 *   group's file), the selected ones only; USER members: the USERs of every persona speaking in the file, else the
 *   Character's producer (a Character's file) or the USER active in Akane Chat (a group's file).
 * - A chat can be migrated only when what it needs comes along (chatBlock): a Character's file needs its Character, a
 *   group's file at least one of its members (the others' messages are not imported, also not later: imported history
 *   is only ever appended to); every persona that speaks in it must be selected. Otherwise it is not migrated and the
 *   preview says why. A file without importable messages is not offered (a warning names it).
 * - Items the ledger shows as already migrated (and still in Yaori) are skipped. Existing Yaori data is never changed.
 * - API keys: per key found, import it into its Yaori slot or leave the current one.
 */
export type YaoriState = {
    characters: ChatCharacter[]; users: ChatUser[]; groups: ChatGroup[]; folders: string[];
    apiKeyStatus: Record<string, boolean> | null; timeZone: string;
};
// v0.8.13.22: "unspecified" (Not set, Human without reproductive settings) is the default when the card has no type.
export const CHARACTER_TYPES = ["unspecified", "female", "male", "diverse", "ai", "prosthetic", "synthetic"];
const USER_SEXES = ["male", "female", "diverse"];
export const API_KEY_SLOTS = ["anthropic", "deepseek", "google", "groq", "meta", "mistral", "moonshot", "openai", "openrouter", "sakana_payg", "sakana_subscription", "xai"];
/** T346: the services Akane Chat uses as a router (their key brings one model that costs nothing): saved after the other keys, as the first key that is saved chooses the default AI model. */
const ROUTER_SERVICES = new Set(["groq", "openrouter"]);

/** A persona's messages in a Character's own chat files, and when its first one was (for the producer). */
export type PersonaActivity = { personaKey: string; messages: number; firstAt: string };
export type PlanCharacter = {
    key: string; name: string; fileName: string; scope: string; excerpt: string;
    id: string; birthDate: string | null; birthDateSource: string; sex: string | null; preCyberizationSex: string | null;
    nameCollision: string[]; migrated: string | null; chat: { files: number; messages: number } | null;
    personaActivity: PersonaActivity[];
    /** The existing Yaori Character with the same name (merged into by default, keeping its card), or null. */
    existingMatch: string | null;
    /** A merge with the SillyTavern card that did not finish (an earlier run): chosen again by default. */
    pendingMerge: { id: string; card: "sillytavern" } | null;
};
/** A Yaori Character a SillyTavern Character can be merged into; connected: running now (needed for the SillyTavern card). */
export type PlanExistingCharacter = { id: string; name: string; connected: boolean };
export type PlanUser = { key: string; name: string; scope: string; hasAvatar: boolean; hasProfile: boolean; id: string; existingMatch: string | null; migrated: string | null };
export type PlanGroup = { key: string; title: string; scope: string; memberKeys: string[]; unresolvedMembers: string[]; chat: { files: number; messages: number } | null };
/** One selectable chat: one SillyTavern chat file (of a Character or of a group), migrated as its own Yaori group chat. */
export type PlanChat = {
    key: string; kind: "character" | "group"; title: string; file: string; characterKey?: string; groupKey?: string;
    /** The Characters that are members of its Yaori group (when selected). */
    memberKeys: string[];
    /** Characters / personas whose messages are in this file (from the scan). */
    characterKeys: string[]; personaKeys: string[];
    messages: number;
    /** The Yaori group already created for this file (an earlier run), or null. */
    groupId: string | null;
    migrated: boolean;
};
export type PlanApiKey = { secretId: string; label: string; sourceSlot: string; slot: string | null; probe: SakanaKeyKind | null; currentConfigured: boolean; imported: boolean; action: "import" | "skip" };
export type PlanPublic = {
    planId: string; source: string; sourceRoot: string; createdAt: string; timeZone: string;
    characters: PlanCharacter[]; users: PlanUser[]; existingUsers: Array<{ id: string; name: string }>; existingCharacters: PlanExistingCharacter[]; groups: PlanGroup[]; chats: PlanChat[]; apiKeys: PlanApiKey[];
    totals: ConversationStats & { conversations: number }; warnings: Problem[];
};

const cleanLower = (value: string) => value.trim().toLowerCase();
/** The ledger key of the Yaori group made for a chat file. */
export const groupLedgerKey = (chatKey: string) => `group:${chatKey}`;

/**
 * The producer rule: the USER (persona → USER by userOf; personas without a USER do not count) with the most messages;
 * a tie goes to the earliest first message, then to the smaller ID. null: none (the USER active in Akane Chat).
 */
export function chooseProducerUser(activity: PersonaActivity[], userOf: (personaKey: string) => string | undefined): string | null {
    const byUser = new Map<string, { messages: number; firstAt: number }>();
    for (const item of activity) {
        const userId = userOf(item.personaKey);
        if (!userId) continue;
        const current = byUser.get(userId) ?? { messages: 0, firstAt: Number.POSITIVE_INFINITY };
        const at = Date.parse(item.firstAt);
        byUser.set(userId, { messages: current.messages + item.messages, firstAt: Number.isFinite(at) ? Math.min(current.firstAt, at) : current.firstAt });
    }
    const ranked = [...byUser].sort(([a, x], [b, y]) => (y.messages - x.messages) || (x.firstAt - y.firstAt) || (a < b ? -1 : a > b ? 1 : 0));
    return ranked[0]?.[0] ?? null;
}

/** What the plan's parts read of Akane Chat and of the ledger: the IDs taken (deriveId adds to it) and what is migrated already. */
type PlanContext = {
    snapshot: SourceSnapshot; yaori: YaoriState; ledger: Ledger; taken: Set<string>;
    exists: Record<"character" | "user" | "group", Set<string>>;
};
type Activity = Map<string, { messages: number; firstAt: number }>;
/** One chat file as read: its importable messages, the Characters and personas speaking in it, and each persona's activity. */
type ConversationRead = { messages: number; speakers: Set<string>; personas: Set<string>; activity: Activity };

function planContext(snapshot: SourceSnapshot, yaori: YaoriState, ledger: Ledger): PlanContext {
    const taken = new Set<string>([...yaori.characters.map((c) => c.instanceId), ...yaori.users.map((u) => u.id), ...yaori.groups.map((g) => g.id), ...yaori.folders].map(cleanLower));
    const exists = { character: new Set(yaori.characters.map((c) => c.instanceId)), user: new Set(yaori.users.map((u) => u.id)), group: new Set(yaori.groups.map((g) => g.id)) };
    return { snapshot, yaori, ledger, taken, exists };
}
const entryFor = (ctx: PlanContext, itemKey: string) => ctx.ledger.get(Ledger.key(ctx.snapshot.source, ctx.snapshot.root, itemKey));
/** A merge with the SillyTavern card that did not finish (an earlier run). */
function unfinishedMerge(entry: ReturnType<typeof entryFor>): boolean {
    return entry?.kind === "character" && entry.merged === "sillytavern" && entry.done === false;
}
/** The Yaori ID an item was migrated to (still in Yaori), or null. */
function migratedId(ctx: PlanContext, kind: "character" | "user" | "group", itemKey: string): string | null {
    const entry = entryFor(ctx, itemKey);
    // A merge with the SillyTavern card that did not finish is not migrated yet (it is offered again).
    if (unfinishedMerge(entry)) return null;
    return entry && entry.kind === kind && ctx.exists[kind].has(entry.yaoriId) ? entry.yaoriId : null;
}

/** Each persona's messages in one chat file and when its first one was. */
function personaActivityOf(messages: Awaited<ReturnType<MigrationSource["readConversation"]>>["messages"]): Activity {
    const activity: Activity = new Map();
    for (const message of messages) {
        if (message.role !== "user" || !message.personaKey) continue;
        const current = activity.get(message.personaKey) ?? { messages: 0, firstAt: Number.POSITIVE_INFINITY };
        activity.set(message.personaKey, { messages: current.messages + 1, firstAt: Math.min(current.firstAt, Date.parse(message.timestamp)) });
    }
    return activity;
}
/** Every chat file read once, in the snapshot's order; and the totals of all of them. */
async function readConversations(source: MigrationSource, snapshot: SourceSnapshot, yaori: YaoriState): Promise<{ reads: Map<string, ConversationRead>; totals: PlanPublic["totals"] }> {
    const totals = { ...emptyStats(), conversations: 0 };
    const reads = new Map<string, ConversationRead>();
    for (const conversation of snapshot.conversations) {
        const read = await source.readConversation(snapshot, conversation.key, yaori.timeZone);
        const activity = personaActivityOf(read.messages);
        reads.set(conversation.key, {
            messages: read.messages.length, speakers: new Set(read.messages.flatMap((m) => m.characterKey ? [m.characterKey] : [])),
            personas: new Set(activity.keys()), activity,
        });
        totals.conversations += 1;
        for (const [name, value] of Object.entries(read.stats)) (totals as Record<string, number>)[name] += value;
    }
    return { reads, totals };
}

type Conversations = SourceSnapshot["conversations"];
/** The number of files and of their importable messages (null: no file). */
function counts(files: Conversations, reads: Map<string, ConversationRead>): { files: number; messages: number } | null {
    return files.length ? { files: files.length, messages: files.reduce((sum, c) => sum + (reads.get(c.key)?.messages ?? 0), 0) } : null;
}
/** The personas' activity in a Character's own chat files together. */
function activityOver(own: Conversations, reads: Map<string, ConversationRead>): PersonaActivity[] {
    const activity: Activity = new Map();
    for (const conversation of own) {
        for (const [personaKey, item] of reads.get(conversation.key)?.activity ?? []) {
            const current = activity.get(personaKey) ?? { messages: 0, firstAt: Number.POSITIVE_INFINITY };
            activity.set(personaKey, { messages: current.messages + item.messages, firstAt: Math.min(current.firstAt, item.firstAt) });
        }
    }
    return [...activity].map(([personaKey, item]) => ({ personaKey, messages: item.messages, firstAt: new Date(Number.isFinite(item.firstAt) ? item.firstAt : 0).toISOString() }));
}
/** The unfinished merge of a Character not migrated, chosen again by default, when its Yaori Character is still there. */
function pendingMergeOf(ctx: PlanContext, key: string, migrated: string | null): PlanCharacter["pendingMerge"] {
    const entry = entryFor(ctx, key);
    return !migrated && unfinishedMerge(entry) && entry?.kind === "character" && ctx.exists.character.has(entry.yaoriId) ? { id: entry.yaoriId, card: "sillytavern" as const } : null;
}
function planCharacter(ctx: PlanContext, character: SourceSnapshot["characters"][number], reads: Map<string, ConversationRead>): PlanCharacter {
    const migrated = migratedId(ctx, "character", character.key);
    const own = ctx.snapshot.conversations.filter((c) => c.kind === "character" && c.characterKey === character.key);
    const sameName = ctx.yaori.characters.filter((c) => cleanLower(c.characterName ?? "") === cleanLower(character.name));
    return {
        key: character.key, name: character.name.slice(0, 80), fileName: character.fileName, scope: character.scope,
        excerpt: character.card.description.replace(/\s+/gu, " ").trim().slice(0, 140),
        id: migrated ?? deriveId(character.name, character.key, "st", ctx.taken),
        birthDate: character.birthDate ?? null, birthDateSource: character.birthDateSource, sex: character.sex ?? null, preCyberizationSex: character.preCyberizationSex ?? null,
        nameCollision: migrated ? [] : sameName.map((c) => c.instanceId),
        existingMatch: migrated ? null : sameName[0]?.instanceId ?? null,
        pendingMerge: pendingMergeOf(ctx, character.key, migrated),
        migrated, chat: counts(own, reads),
        personaActivity: activityOver(own, reads),
    };
}
function planUser(ctx: PlanContext, persona: SourceSnapshot["personas"][number]): PlanUser {
    const migrated = migratedId(ctx, "user", persona.key);
    const match = ctx.yaori.users.find((user) => cleanLower(user.name) === cleanLower(persona.name));
    return {
        key: persona.key, name: persona.name, scope: persona.scope, hasAvatar: Boolean(persona.avatarPath), hasProfile: Boolean(persona.profile),
        id: migrated ?? deriveId(persona.name, persona.key, "st-user", ctx.taken), existingMatch: match?.id ?? null, migrated,
    };
}

/** The Yaori group already made for a chat file (an earlier run), and whether the file is migrated into it. */
function chatMigration(ctx: PlanContext, key: string): { groupId: string | null; migrated: boolean } {
    const groupId = migratedId(ctx, "group", groupLedgerKey(key));
    const chatEntry = entryFor(ctx, key);
    return { groupId, migrated: Boolean(groupId && chatEntry?.kind === "chat" && chatEntry.done && chatEntry.yaoriId === groupId) };
}
/** One chat file as offered: its title (after its Character or group), its Character or group, and the members of its Yaori group. */
function planChat(ctx: PlanContext, conversation: Conversations[number], read: ConversationRead, characters: PlanCharacter[], groups: PlanGroup[]): PlanChat {
    const owner = conversation.kind === "character" ? characters.find((c) => c.key === conversation.characterKey) : undefined;
    const group = conversation.kind === "group" ? groups.find((g) => g.key === conversation.groupKey) : undefined;
    return {
        key: conversation.key, kind: conversation.kind, title: chatTitle(conversation.name, owner?.name ?? group?.title ?? ""), file: conversation.file.relative,
        ...(conversation.characterKey ? { characterKey: conversation.characterKey } : {}), ...(conversation.groupKey ? { groupKey: conversation.groupKey } : {}),
        memberKeys: conversation.kind === "character" ? [conversation.characterKey!] : [...new Set([...(group?.memberKeys ?? []), ...read.speakers])],
        characterKeys: [...read.speakers], personaKeys: [...read.personas], messages: read.messages, ...chatMigration(ctx, conversation.key),
    };
}
/** The chat files offered (a file without importable messages is not: a warning names it). */
function planChats(ctx: PlanContext, reads: Map<string, ConversationRead>, characters: PlanCharacter[], groups: PlanGroup[], warnings: Problem[]): PlanChat[] {
    const chats: PlanChat[] = [];
    for (const conversation of ctx.snapshot.conversations) {
        const read = reads.get(conversation.key)!;
        if (!read.messages) { warnings.push({ code: "chatEmpty", params: { file: conversation.file.relative } }); continue; }
        chats.push(planChat(ctx, conversation, read, characters, groups));
    }
    return chats;
}

/** The Yaori slot of a key: a Sakana key's by what the probe found (null: neither kind), another's by its source. */
function slotOf(sourceSlot: string, kind: SakanaKeyKind | null): string | null {
    if (sourceSlot !== "sakana") return sourceSlot; // named as Akane Chat names it (ApiKeySlotHint)
    return kind === "payg" ? "sakana_payg" : kind === "subscription" ? "sakana_subscription" : null;
}
/** The API keys found, each with its slot and the default action (the Sakana keys probed one after another). */
async function planApiKeys(ctx: PlanContext, probe: (secretId: string) => Promise<SakanaKeyKind>): Promise<PlanApiKey[]> {
    const apiKeys: PlanApiKey[] = [];
    const defaultedSlots = new Set<string>();
    for (const secret of ctx.snapshot.secrets) {
        const kind = secret.slot === "sakana" ? await probe(secret.id) : null;
        const slot = slotOf(secret.slot, kind);
        const imported = Boolean(entryFor(ctx, `apiKey:${secret.id}`));
        const currentConfigured = slot ? ctx.yaori.apiKeyStatus?.[slot] === true : false;
        // One key per slot is offered for import by default; a slot that already has a key keeps it unless chosen.
        const action = !imported && kind !== "invalid" && !currentConfigured && !(slot && defaultedSlots.has(slot)) ? "import" : "skip";
        if (action === "import" && slot) defaultedSlots.add(slot);
        apiKeys.push({ secretId: secret.id, label: secret.label, sourceSlot: secret.slot, slot, probe: kind, currentConfigured, imported, action });
    }
    return apiKeys;
}

/**
 * The plan: every chat file read, then the Characters (their IDs derived first), the USERs, the groups, the chats and the API keys.
 * v0.8.22.101 (T54): split by role (until 100 one function of complexity 38); the same plan, in the same order.
 */
export async function buildPlan(source: MigrationSource, snapshot: SourceSnapshot, yaori: YaoriState, ledger: Ledger, probe: (secretId: string) => Promise<SakanaKeyKind>): Promise<PlanPublic> {
    const ctx = planContext(snapshot, yaori, ledger);
    const warnings: Problem[] = [...snapshot.warnings];
    const { reads, totals } = await readConversations(source, snapshot, yaori);
    const characters = snapshot.characters.map((character) => planCharacter(ctx, character, reads));
    const users = snapshot.personas.map((persona) => planUser(ctx, persona));
    const groups: PlanGroup[] = snapshot.groups.map((group) => ({
        key: group.key, title: group.title, scope: group.scope, memberKeys: group.memberKeys, unresolvedMembers: group.unresolvedMembers,
        chat: counts(snapshot.conversations.filter((c) => c.kind === "group" && c.groupKey === group.key), reads),
    }));
    const chats = planChats(ctx, reads, characters, groups, warnings);
    const apiKeys = await planApiKeys(ctx, probe);
    return {
        planId: randomUUID(), source: snapshot.source, sourceRoot: snapshot.root, createdAt: new Date().toISOString(), timeZone: yaori.timeZone,
        characters, users, existingUsers: yaori.users.map((u) => ({ id: u.id, name: u.name })),
        existingCharacters: yaori.characters.map((c) => ({ id: c.instanceId, name: c.characterName ?? c.instanceId, connected: c.connected === true })), groups, chats, apiKeys, totals, warnings,
    };
}

// ---- the user's choices -------------------------------------------------------------------------------------------
export type Selections = {
    /** mode "merge": into the existing Yaori Character existingId, keeping its card (card "yaori") or taking the SillyTavern card's texts and picture (card "sillytavern"). */
    characters?: Record<string, { include?: boolean; mode?: "new" | "merge"; existingId?: string; card?: "yaori" | "sillytavern"; id?: string; birthDate?: string; sex?: string; preCyberizationSex?: string }>;
    /** Per SillyTavern group (PlanGroup.key); default: included. A group left out takes all its chat files with it. */
    groups?: Record<string, { include?: boolean }>;
    users?: Record<string, { include?: boolean; mode?: "new" | "existing"; id?: string; existingId?: string; birthDate?: string; sex?: string }>;
    /** Per chat (PlanChat.key); default: included. */
    chats?: Record<string, { include?: boolean }>;
    apiKeys?: Record<string, { action?: "import" | "skip"; slot?: string }>;
};
/**
 * producerUserId: the producer (absent: the USER active in Akane Chat); only for a Character created now.
 * merge: merged into the existing Yaori Character id (nothing is created; its producer is kept).
 */
export type ResolvedCharacter = { key: string; id: string; name: string; birthDate: string; sex: string; preCyberizationSex?: string; producerUserId?: string; merge?: "yaori" | "sillytavern"; migrated: string | null };
export type ResolvedUser = { key: string; mode: "new" | "existing"; id: string; name: string; birthDate?: string; sex?: string; migrated: string | null };
/**
 * One chat file to migrate as its own Yaori group: id (derived, or the group an earlier run created: groupCreated),
 * its selected member Characters and the personas speaking in it (their USERs are its USER members). fallbackUserId:
 * the USER member when no persona speaks in it (a Character's file: the Character's producer; null: the USER active
 * in Akane Chat).
 */
export type ResolvedChat = {
    key: string; kind: "character" | "group"; id: string; title: string; characterKey?: string;
    memberKeys: string[]; personaKeys: string[]; fallbackUserId: string | null; groupCreated: boolean;
    /** A SillyTavern group's file: the talk-list folder named after the group (a Character's file: that Character's folder). */
    folderName?: string;
};
export type ResolvedPlan = { characters: ResolvedCharacter[]; users: ResolvedUser[]; chats: ResolvedChat[]; apiKeys: Array<{ secretId: string; slot: string }> };

/** Why a chat cannot be migrated with these Characters and personas (null: it can). See the rules at the top. */
export type ChatBlock = { code: "chatCharacterNotSelected" } | { code: "chatNoMemberSelected" } | { code: "chatPersonaNotSelected"; personaKeys: string[] };
export function chatBlock(chat: PlanChat, characterKeys: ReadonlySet<string>, personaKeys: ReadonlySet<string>): ChatBlock | null {
    // A group an earlier run created keeps its Yaori members.
    if (!chat.groupId) {
        if (chat.kind === "character") {
            if (!chat.characterKey || !characterKeys.has(chat.characterKey)) return { code: "chatCharacterNotSelected" };
        } else if (!chat.memberKeys.some((key) => characterKeys.has(key))) return { code: "chatNoMemberSelected" };
    }
    const missing = chat.personaKeys.filter((key) => !personaKeys.has(key));
    return missing.length ? { code: "chatPersonaNotSelected", personaKeys: missing } : null;
}

function validDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
    const [y, m, d] = value.split("-").map(Number);
    const date = new Date(Date.UTC(y!, m! - 1, d!));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m! - 1 && date.getUTCDate() === d;
}

/**
 * v0.8.19.165 (the complexity review: the most complex function, one step a version): the choices are checked in the units
 * the preview shows — the IDs taken, each Character (merged into an existing one, or created), each USER (an existing one, or
 * created), the producers of the Characters created now, each chat, the API keys. The rules and the order are as before.
 */
type Resolving = { plan: PlanPublic; selections: Selections; yaori: YaoriState; problems: Problem[]; taken: Set<string>; claim: (id: string, name: string) => void };
type CharacterChoice = NonNullable<Selections["characters"]>[string];
type UserChoice = NonNullable<Selections["users"]>[string];

/** The IDs in use in Yaori now, and `claim`: a new ID must be valid, not reserved, and not taken (then it is taken). */
function idClaimer(yaori: YaoriState, problems: Problem[]): { taken: Set<string>; claim: (id: string, name: string) => void } {
    const taken = new Set<string>([...yaori.characters.map((c) => c.instanceId), ...yaori.users.map((u) => u.id), ...yaori.groups.map((g) => g.id), ...yaori.folders].map(cleanLower));
    const claim = (id: string, name: string) => {
        if (!ID_PATTERN.test(id) || id.toLowerCase() === "user") { problems.push({ code: "idInvalid", params: { name, id } }); return; }
        if (WINDOWS_RESERVED_ID.test(id)) { problems.push({ code: "idReserved", params: { name, id } }); return; }
        if (taken.has(id.toLowerCase())) { problems.push({ code: "idInUse", params: { name, id } }); return; }
        taken.add(id.toLowerCase());
    };
    return { taken, claim };
}

/** Merging with the SillyTavern card: the target must be running, and take that card only once (problems otherwise). */
function checkSillyTavernCardMerge(name: string, target: YaoriState["characters"][number], existingId: string, ctx: Resolving, characters: ResolvedCharacter[]): void {
    const params = { name, target: target.characterName ?? existingId };
    if (target.connected !== true) ctx.problems.push({ code: "mergeNeedsRunning", params });
    if (characters.some((c) => c.merge === "sillytavern" && c.id === existingId)) ctx.problems.push({ code: "mergeCardTwice", params });
}

/** A Character merged into an existing Yaori Character (null: no target, a problem). */
function mergedCharacter(item: PlanPublic["characters"][number], choice: CharacterChoice, ctx: Resolving, characters: ResolvedCharacter[]): ResolvedCharacter | null {
    const existingId = String(choice.existingId ?? item.pendingMerge?.id ?? item.existingMatch ?? "");
    const card = choice.card ?? item.pendingMerge?.card ?? "yaori";
    const target = ctx.yaori.characters.find((c) => c.instanceId === existingId);
    if (!target) { ctx.problems.push({ code: "mergeTargetRequired", params: { name: item.name } }); return null; }
    if (card === "sillytavern") checkSillyTavernCardMerge(item.name, target, existingId, ctx, characters);
    return { key: item.key, id: existingId, name: item.name, birthDate: "", sex: "", merge: card === "sillytavern" ? "sillytavern" : "yaori", migrated: null };
}

/** A Character created now: its ID claimed, its birth date (optional, v0.8.13.22) and type ("unspecified" when none). */
function newCharacter(item: PlanPublic["characters"][number], choice: CharacterChoice, ctx: Resolving): ResolvedCharacter {
    const id = String(choice.id ?? item.id).trim();
    const rawBirthDate = String(choice.birthDate ?? item.birthDate ?? "").trim();
    const birthDate = validDate(rawBirthDate) ? rawBirthDate : "";
    const sex = String(choice.sex || item.sex || "unspecified").trim();
    ctx.claim(id, item.name);
    if (!CHARACTER_TYPES.includes(sex)) ctx.problems.push({ code: "typeRequired", params: { name: item.name } });
    const pre = String(choice.preCyberizationSex ?? item.preCyberizationSex ?? "").trim();
    return { key: item.key, id, name: item.name, birthDate, sex, ...(sex === "prosthetic" && USER_SEXES.includes(pre) ? { preCyberizationSex: pre } : {}), migrated: null };
}

/** The Characters: migrated before (kept), left out, merged or created. */
function resolveCharacters(ctx: Resolving): ResolvedCharacter[] {
    const characters: ResolvedCharacter[] = [];
    for (const item of ctx.plan.characters) {
        const choice = ctx.selections.characters?.[item.key] ?? {};
        if (item.migrated) { characters.push({ key: item.key, id: item.migrated, name: item.name, birthDate: item.birthDate ?? "", sex: item.sex ?? "", migrated: item.migrated }); continue; }
        if (choice.include === false) continue;
        const mode = choice.mode ?? (item.pendingMerge || item.existingMatch ? "merge" : "new");
        const character = mode === "merge" ? mergedCharacter(item, choice, ctx, characters) : newCharacter(item, choice, ctx);
        if (character) characters.push(character);
    }
    return characters;
}

/** A USER created now: its ID claimed; a birth date given must be a date (none is fine, v0.8.19.48). */
function newUser(item: PlanPublic["users"][number], choice: UserChoice, ctx: Resolving): ResolvedUser {
    const id = String(choice.id ?? item.id).trim();
    const birthDate = String(choice.birthDate ?? "").trim();
    const sex = String(choice.sex ?? "").trim();
    ctx.claim(id, item.name);
    if (birthDate && !validDate(birthDate)) ctx.problems.push({ code: "userBirthDateInvalid", params: { name: item.name } });
    return { key: item.key, mode: "new", id, name: item.name, ...(birthDate ? { birthDate } : {}), ...(USER_SEXES.includes(sex) ? { sex } : {}), migrated: null };
}

/** The personas: migrated before (kept), left out, an existing USER (it must exist) or a USER created now. */
function resolveUsers(ctx: Resolving): ResolvedUser[] {
    const users: ResolvedUser[] = [];
    for (const item of ctx.plan.users) {
        if (item.migrated) { users.push({ key: item.key, mode: "existing", id: item.migrated, name: item.name, migrated: item.migrated }); continue; }
        const choice = ctx.selections.users?.[item.key] ?? {};
        if (choice.include === false) continue;
        if ((choice.mode ?? (item.existingMatch ? "existing" : "new")) !== "existing") { users.push(newUser(item, choice, ctx)); continue; }
        const existingId = String(choice.existingId ?? item.existingMatch ?? "");
        if (!ctx.yaori.users.some((u) => u.id === existingId)) ctx.problems.push({ code: "userRequired", params: { name: item.name } });
        users.push({ key: item.key, mode: "existing", id: existingId, name: item.name, migrated: null });
    }
    return users;
}

/** The producers of the Characters created now (see chooseProducerUser); the USERs are known now (new ones by their ID). */
function assignProducers(plan: PlanPublic, characters: ResolvedCharacter[], users: ResolvedUser[]): void {
    const userOf = (personaKey: string) => users.find((u) => u.key === personaKey)?.id;
    for (const character of characters) {
        if (character.migrated || character.merge) continue;
        const producer = chooseProducerUser(plan.characters.find((c) => c.key === character.key)!.personaActivity, userOf);
        if (producer) character.producerUserId = producer;
    }
}

/** A Character's chat file: its USER when no persona speaks — an existing Yaori Character (migrated or merged into) keeps its producer. */
function chatFallbackUser(item: PlanChat, characters: ResolvedCharacter[], yaori: YaoriState): string | null {
    if (item.kind !== "character") return null;
    const character = characters.find((c) => c.key === item.characterKey);
    const existingId = character?.migrated ?? (character?.merge ? character.id : null);
    return existingId ? yaori.characters.find((c) => c.instanceId === existingId)?.producerUserId ?? null : character?.producerUserId ?? null;
}

/**
 * Chats: selected (default) and possible with the selected Characters and personas; a blocked one is simply not migrated
 * (the preview shows why), it is not an error. Each gets its own group ID (after the Characters' and USERs').
 */
/** A chat left out: migrated before, unchecked (itself or its SillyTavern group), or blocked by what does not come along. */
function chatLeftOut(item: PlanChat, ctx: Resolving, included: ReadonlySet<string>, includedUsers: ReadonlySet<string>): boolean {
    if (item.migrated || ctx.selections.chats?.[item.key]?.include === false) return true;
    if (item.groupKey && ctx.selections.groups?.[item.groupKey]?.include === false) return true;
    return Boolean(chatBlock(item, included, includedUsers));
}

/** A chat to migrate with its members: its group ID (the Yaori group's, or one derived and taken now) and its USER when no persona speaks. */
function resolvedChat(item: PlanChat, memberKeys: string[], ctx: Resolving, characters: ResolvedCharacter[]): ResolvedChat {
    return {
        key: item.key, kind: item.kind, id: item.groupId ?? deriveId(item.title, item.key, "st-chat", ctx.taken), title: item.title,
        ...(item.characterKey ? { characterKey: item.characterKey } : {}), memberKeys, personaKeys: item.personaKeys,
        fallbackUserId: chatFallbackUser(item, characters, ctx.yaori), groupCreated: Boolean(item.groupId),
        ...(item.kind === "group" ? { folderName: chatTitle(ctx.plan.groups.find((g) => g.key === item.groupKey)?.title ?? "", "SillyTavern") } : {}),
    };
}

function resolveChats(ctx: Resolving, characters: ResolvedCharacter[], users: ResolvedUser[]): ResolvedChat[] {
    const included = new Set(characters.map((c) => c.key)), includedUsers = new Set(users.map((u) => u.key));
    const chats: ResolvedChat[] = [];
    for (const item of ctx.plan.chats) {
        if (chatLeftOut(item, ctx, included, includedUsers)) continue;
        const memberKeys = item.memberKeys.filter((k) => included.has(k));
        if (!item.groupId && !memberKeys.length) continue;
        chats.push(resolvedChat(item, memberKeys, ctx, characters));
    }
    return chats;
}

/** The API keys to import: each into a known slot, no slot twice; those of a router last. */
function resolveApiKeys(ctx: Resolving): Array<{ secretId: string; slot: string }> {
    const apiKeys: Array<{ secretId: string; slot: string }> = [];
    const slots = new Set<string>();
    for (const item of ctx.plan.apiKeys) {
        const choice = ctx.selections.apiKeys?.[item.secretId] ?? {};
        if ((choice.action ?? item.action) !== "import") continue;
        const slot = String(choice.slot ?? item.slot ?? "");
        if (!API_KEY_SLOTS.includes(slot)) { ctx.problems.push({ code: "apiKeySlotRequired", params: { name: item.label } }); continue; }
        if (slots.has(slot)) { ctx.problems.push({ code: "apiKeySlotTwice", params: { name: item.label } }); continue; }
        slots.add(slot);
        apiKeys.push({ secretId: item.secretId, slot });
    }
    return apiKeys.sort((a, b) => Number(ROUTER_SERVICES.has(a.slot)) - Number(ROUTER_SERVICES.has(b.slot)));
}

/** The choices checked against the plan and Yaori now; problems name the item (shown next to it in the preview). */
export function resolveSelections(plan: PlanPublic, selections: Selections, yaori: YaoriState): { resolved: ResolvedPlan; problems: Problem[] } {
    const problems: Problem[] = [];
    const ctx: Resolving = { plan, selections, yaori, problems, ...idClaimer(yaori, problems) };
    const characters = resolveCharacters(ctx);
    const users = resolveUsers(ctx);
    assignProducers(plan, characters, users);
    const chats = resolveChats(ctx, characters, users);
    const apiKeys = resolveApiKeys(ctx);
    return { resolved: { characters, users, chats, apiKeys }, problems };
}
