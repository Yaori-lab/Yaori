import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { orderConversationFile } from "./conversations.ts";
import { writeFileDurableSync } from "./durable-file.ts";
import { cardPng, isCompletePng, placeholderPng } from "./png-card.ts";
import { decodeColdItem, decodeRisuSave, fileBytes, readBackupEntry, readBackupIndex, RisuSaveError, type BackupEntries, type RisuDatabase } from "./risuai-save.ts";
import { extractExplicitBirthDateFromCardText, fingerprintFiles, SourceError } from "./sillytavern.ts";
import { emptyStats, type ApiKeySlotHint, type ConversationRead, type ConversationStats, type ImportMessage, type MigrationSource, type Problem, type SourceCharacter, type SourceConversation, type SourceGroup, type SourcePersona, type SourceSecret, type SourceSnapshot } from "./source.ts";
import { parseTimestamp } from "./timestamps.ts";

/**
 * v0.8.15.133 (the D4C migration from Risu.AI, an alpha in 0.9 since there is no environment to check it in): RisuAI as a source of
 * D4C (alpha). It only READS RisuAI's data, from either
 * - RisuAI's app data folder (the desktop app: database/database.bin, remotes/, coldstorage/, assets/), or
 * - a folder with a local backup file of RisuAI (*.bin, Settings > Backup; the newest when there are several).
 * Characters (not groups) become Characters: RisuAI has no card files, so D4C makes a Character Card V2 PNG of each
 * (data/risuai-cards/; the Character's picture when it is a PNG, else a plain one). Personas become USERs; groups
 * become groups; every chat becomes a Yaori chat of its own (its greeting first, as SillyTavern keeps it). The OpenAI,
 * Anthropic and Google keys are offered like SillyTavern's. The save's formats: risuai-save.ts.
 */
type Character = Record<string, unknown>;
type Located = { kind: "app" | "backup"; root: string; file: string; entries?: BackupEntries };
type Internal = { located: Located; database: RisuDatabase; characters: Map<string, Character>; chats: Map<string, { owner: Character; chat: Record<string, unknown> }>; personas: SourcePersona[]; userPersona: Map<string, string>; fallbackPersona: string | null };
const internals = new WeakMap<SourceSnapshot, Internal>();

const COLD_HEADER = "COLDSTORAGE";
const sha = (...parts: string[]) => createHash("sha256").update(parts.join("\0")).digest("hex");
const text = (value: unknown) => typeof value === "string" ? value : "";
const clean = (value: unknown) => text(value).trim();
const record = (value: unknown): Record<string, unknown> | null => value && typeof value === "object" && !Array.isArray(value) && !Buffer.isBuffer(value) ? value as Record<string, unknown> : null;
const SCOPE = "RisuAI";

function fail(error: unknown): never {
    if (error instanceof SourceError) throw error;
    if (error instanceof RisuSaveError) throw new SourceError(error.code, error.message);
    throw error;
}

/** Where RisuAI's data is: the app data folder, or the newest backup file in the folder. */
function locate(rootInput: string, warnings: Problem[]): Located {
    const raw = rootInput.trim();
    if (!raw) throw new SourceError("rootRequired", "The RisuAI folder is required.");
    const root = path.resolve(raw);
    let info;
    try { info = lstatSync(root); } catch { throw new SourceError("rootMissing", `The folder does not exist: ${root}`, { path: root }); }
    if (info.isSymbolicLink()) throw new SourceError("rootSymlink", "The folder must be the real folder, not a symbolic link.", { path: root });
    if (!info.isDirectory()) throw new SourceError("rootMissing", `Not a folder: ${root}`, { path: root });
    const database = path.join(root, "database", "database.bin");
    if (existsSync(database) && statSync(database).isFile()) return { kind: "app", root, file: database };
    const { backups, encrypted } = backupsIn(root);
    if (!backups.length) {
        if (encrypted) throw new SourceError("risuEncrypted", "The RisuAI backup is encrypted (RisuAI on the web with an account) and cannot be read.", { path: root });
        throw new SourceError("notRisuAI", "This folder has neither RisuAI's app data (database/database.bin) nor a RisuAI backup (*.bin).", { path: root });
    }
    backups.sort((a, b) => b.mtimeMs - a.mtimeMs);
    if (backups.length > 1) warnings.push({ code: "risuSeveralBackups", params: { file: path.basename(backups[0]!.file), count: backups.length } });
    return { kind: "backup", root, file: backups[0]!.file, entries: backups[0]!.entries };
}

type Backup = { file: string; mtimeMs: number; entries: BackupEntries };
/** T145 (CLAUDE.md R24, T54: locate was 15): the RisuAI backups (*.bin) in a folder, and whether an encrypted one was passed over. */
function backupsIn(root: string): { backups: Backup[]; encrypted: boolean } {
    const backups: Backup[] = [];
    let encrypted = false;
    for (const name of readdirSync(root)) {
        if (!/\.bin$/iu.test(name)) continue;
        const file = path.join(root, name);
        try {
            if (!lstatSync(file).isFile()) continue;
            const entries = readBackupIndex(file);
            if (entries.has("encryption.risudat")) { encrypted = true; continue; }
            backups.push({ file, mtimeMs: statSync(file).mtimeMs, entries });
        } catch { /* not a backup of RisuAI */ }
    }
    return { backups, encrypted };
}
/** A file of the app data folder by its RisuAI path ("assets/x.png"), or null when it is not inside the folder. */
function appFile(located: Located, relative: string): string | null {
    const file = path.resolve(located.root, relative);
    return file.startsWith(located.root + path.sep) && existsSync(file) ? file : null;
}
/** An asset's bytes ("assets/<id>.<ext>"), or null. */
function asset(located: Located, value: unknown): Buffer | null {
    const name = clean(value);
    if (!name || name.startsWith("data:") || /^https?:/iu.test(name)) return null;
    try {
        if (located.kind === "app") { const file = appFile(located, name); return file ? readFileSync(file) : null; }
        const entry = located.entries!.get(path.posix.basename(name.replaceAll("\\", "/")));
        return entry ? readBackupEntry(located.file, entry) : null;
    } catch { return null; }
}
/** A cold storage item by its key, or null. */
async function coldItem(located: Located, key: string): Promise<unknown> {
    if (!/^[0-9A-Fa-f-]{8,64}$/u.test(key)) return null;
    try {
        if (located.kind === "app") { const file = appFile(located, path.join("coldstorage", `${key}.json`)); return file ? await decodeColdItem(readFileSync(file)) : null; }
        const entry = located.entries!.get(`coldstorage_${key}.json`);
        return entry ? await decodeColdItem(readBackupEntry(located.file, entry)) : null;
    } catch { return null; }
}
/** T145: the save is read from its file a block at a time (the backup's database.risudat from its place in the backup). */
async function loadDatabase(located: Located, warnings: Problem[]): Promise<RisuDatabase> {
    try {
        const save = located.kind === "app" ? fileBytes(located.file) : fileBytes(located.file, located.entries!.get("database.risudat")!);
        const readRemote = (name: string) => {
            if (located.kind !== "app" || !/^[A-Za-z0-9_.:-]{1,200}$/u.test(name)) return null;
            const file = appFile(located, path.join("remotes", `${name}.local.bin`));
            return file ? readFileSync(file) : null;
        };
        const { database, missing } = await decodeRisuSave(save, readRemote);
        for (const name of missing) warnings.push({ code: "risuBlockMissing", params: { name } });
        return database;
    } catch (error) { return fail(error); }
}
/** A Character in cold storage is brought back (the save keeps only its name and picture then). */
async function warmCharacter(located: Located, character: Character, warnings: Problem[]): Promise<Character> {
    const key = clean(character.coldstorage);
    if (!key) return character;
    const item = record(await coldItem(located, key));
    const full = record(item?.character);
    if (full) return full;
    warnings.push({ code: "risuColdMissing", params: { name: clean(character.name) || "?" } });
    return character;
}
/** A chat's messages, from cold storage when they were moved there. */
async function chatMessages(located: Located, chat: Record<string, unknown>): Promise<Array<Record<string, unknown>> | null> {
    const messages = Array.isArray(chat.message) ? chat.message : [];
    const first = record(messages[0]);
    if (first && text(first.data).startsWith(COLD_HEADER)) {
        const item = await coldItem(located, text(first.data).slice(COLD_HEADER.length));
        const stored = Array.isArray(item) ? item : Array.isArray(record(item)?.message) ? record(item)!.message as unknown[] : null;
        return stored ? stored.map(record).filter((m): m is Record<string, unknown> => Boolean(m)) : null;
    }
    return messages.map(record).filter((m): m is Record<string, unknown> => Boolean(m));
}

const KEY_FIELDS: Array<{ slot: ApiKeySlotHint; label: string; read: (db: RisuDatabase) => string }> = [
    { slot: "openai", label: "OpenAI", read: (db) => clean(db.openAIKey) },
    { slot: "anthropic", label: "Anthropic (Claude)", read: (db) => clean(db.claudeAPIKey) },
    { slot: "google", label: "Google (Gemini)", read: (db) => clean(record(db.google)?.accessToken) },
    { slot: "mistral", label: "Mistral", read: (db) => clean(db.mistralKey) }, // T346
    { slot: "deepseek", label: "DeepSeek", read: (db) => clean(record(db.OaiCompAPIKeys)?.deepseek) }, // T346: the keys of its OpenAI-compatible services, by the service's name
    { slot: "openrouter", label: "OpenRouter", read: (db) => clean(db.openrouterKey) }, // T346
];
const secretId = (slot: string) => `secret-${sha("risuai", slot).slice(0, 16)}`;

type Chats = Internal["chats"];

/** One Character of the save as a source Character: its card written as a PNG (the picture, or a placeholder when it is not a
 * complete PNG), and the birth date its text states. */
function sourceCharacter(located: Located, character: Character, id: string, cardsDir: string, warnings: Problem[]): SourceCharacter {
    const name = clean(character.name) || "RisuAI";
    const card = {
        name, description: text(character.desc), personality: text(character.personality), scenario: text(character.scenario), firstMes: text(character.firstMessage),
        systemPrompt: text(character.systemPrompt), postHistoryInstructions: text(character.postHistoryInstructions), mesExample: text(character.exampleMessage),
    };
    const picture = asset(located, character.image);
    const png = picture && isCompletePng(picture) ? picture : null;
    if (!png) warnings.push({ code: "risuPictureNotPng", params: { name } });
    const cardPath = path.join(cardsDir, `${sha(located.file, id).slice(0, 24)}.png`);
    writeFileDurableSync(cardPath, cardPng(png ?? placeholderPng(), {
        ...card, alternateGreetings: (Array.isArray(character.alternateGreetings) ? character.alternateGreetings : []).map(text),
        creatorNotes: text(character.creatorNotes), creator: text(character.creator), tags: (Array.isArray(character.tags) ? character.tags : []).map(text),
    }));
    const birth = extractExplicitBirthDateFromCardText(card);
    if (birth.ambiguous) warnings.push({ code: "birthDateAmbiguous", params: { name } });
    return { key: `risu:${id}`, scope: SCOPE, name, fileName: name, cardPath, card, ...(birth.birthDate ? { birthDate: birth.birthDate } : {}), birthDateSource: birth.birthDate ? "card-text" : "none", ...(birth.ambiguous ? { birthDateAmbiguous: true } : {}) };
}

/** The save's Characters and groups (`all`, those in cold storage brought back), and its Characters (not groups; the first of an
 * id) by id and as source Characters. */
async function scanCharacters(located: Located, database: RisuDatabase, warnings: Problem[]): Promise<{ all: Character[]; byId: Map<string, Character>; characters: SourceCharacter[] }> {
    const cardsDir = path.resolve("data", "risuai-cards");
    mkdirSync(cardsDir, { recursive: true });
    const all: Character[] = [];
    for (const saved of (Array.isArray(database.characters) ? database.characters : []).map(record)) if (saved) all.push(await warmCharacter(located, saved, warnings));
    const byId = new Map<string, Character>();
    const characters: SourceCharacter[] = [];
    for (const character of all) {
        const id = clean(character.chaId);
        if (!id || character.type === "group" || byId.has(id)) continue;
        byId.set(id, character);
        characters.push(sourceCharacter(located, character, id, cardsDir, warnings));
    }
    return { all, byId, characters };
}

/** Personas: RisuAI's list (or, with none, the one user name it had before personas); RisuAI's persona ids by their keys, and the
 * persona selected (else the first). */
function scanPersonas(located: Located, database: RisuDatabase): { personas: SourcePersona[]; userPersona: Map<string, string>; fallbackPersona: string | null } {
    const personas: SourcePersona[] = [];
    const userPersona = new Map<string, string>();
    const avatarsDir = path.resolve("data", "risuai-cards", "personas");
    const addPersona = (key: string, name: string, icon: unknown, profile: string) => {
        if (!name || personas.some((p) => p.key === key)) return;
        const picture = asset(located, icon);
        let avatarPath: string | undefined;
        if (picture && isCompletePng(picture)) {
            mkdirSync(avatarsDir, { recursive: true });
            avatarPath = path.join(avatarsDir, `${sha(located.file, key).slice(0, 24)}.png`);
            writeFileDurableSync(avatarPath, picture);
        }
        personas.push({ key, scope: SCOPE, name: name.slice(0, 80), ...(avatarPath ? { avatarPath } : {}), ...(profile.trim() ? { profile: profile.trim() } : {}) });
    };
    const list = (Array.isArray(database.personas) ? database.personas : []).map(record);
    list.forEach((persona, index) => {
        if (!persona) return;
        const key = `persona:risu:${clean(persona.id) || `#${index}`}`;
        addPersona(key, clean(persona.name), persona.icon, text(persona.personaPrompt));
        if (clean(persona.id)) userPersona.set(clean(persona.id), key);
    });
    if (!personas.length) addPersona("persona:risu:user", clean(database.username) || "User", database.userIcon, text(database.personaPrompt));
    const selected = typeof database.selectedPersona === "number" ? list[database.selectedPersona] : null;
    const fallbackPersona = (selected && personas.find((p) => p.key === `persona:risu:${clean(selected.id) || `#${list.indexOf(selected)}`}`)?.key) ?? personas[0]?.key ?? null;
    return { personas, userPersona, fallbackPersona };
}

/** Groups and chats: every chat of a Character or a group is a conversation of its own. */
function scanConversations(located: Located, all: Character[], byId: Map<string, Character>, characters: SourceCharacter[], warnings: Problem[]): { groups: SourceGroup[]; conversations: SourceConversation[]; chats: Chats } {
    const groups: SourceGroup[] = [];
    const conversations: SourceConversation[] = [];
    const chats: Chats = new Map();
    const relative = path.relative(located.root, located.file).replaceAll("\\", "/");
    const addChats = (owner: Character, kind: "character" | "group", ownerKey: string) => {
        const ownerName = clean(owner.name) || "RisuAI";
        (Array.isArray(owner.chats) ? owner.chats : []).map(record).forEach((chat, index) => {
            if (!chat) return;
            const key = `risuchat:${clean(owner.chaId)}:${index}`;
            chats.set(key, { owner, chat });
            const name = clean(chat.name) || `${ownerName} ${index + 1}`;
            conversations.push({ key, kind, scope: SCOPE, ...(kind === "character" ? { characterKey: ownerKey } : { groupKey: ownerKey }), file: { path: located.file, relative: `${relative}#${ownerName}/${name}` }, name });
        });
    };
    for (const character of characters) addChats(byId.get(character.key.slice("risu:".length))!, "character", character.key);
    for (const group of all.filter((c) => c.type === "group" && clean(c.chaId))) {
        const key = `risugroup:${clean(group.chaId)}`;
        const title = (clean(group.name) || clean(group.chaId)).slice(0, 120);
        const members = (Array.isArray(group.characters) ? group.characters : []).map(clean).filter(Boolean);
        const memberKeys = members.filter((id) => byId.has(id)).map((id) => `risu:${id}`);
        const unresolvedMembers = members.filter((id) => !byId.has(id));
        groups.push({ key, scope: SCOPE, title, memberKeys: [...new Set(memberKeys)], unresolvedMembers });
        for (const member of unresolvedMembers) warnings.push({ code: "groupMemberMissing", params: { group: title, member } });
        addChats(group, "group", key);
    }
    return { groups, conversations, chats };
}

/** The files whose change makes the snapshot old: the save, and in the app's folder its remotes and cold storage. */
function sourceFilesOf(located: Located): string[] {
    const sourceFiles = [located.file];
    if (located.kind === "app") for (const dir of ["remotes", "coldstorage"]) {
        const folder = path.join(located.root, dir);
        if (existsSync(folder)) for (const name of readdirSync(folder)) { const file = path.join(folder, name); if (lstatSync(file).isFile()) sourceFiles.push(file); }
    }
    return sourceFiles;
}

/** v0.8.23.0 (CLAUDE.md R24, T54): the Characters, the personas, the groups and chats, and the files watched are of their own. */
async function scan(rootInput: string): Promise<SourceSnapshot> {
    const warnings: Problem[] = [];
    const located = locate(rootInput, warnings);
    const database = await loadDatabase(located, warnings);
    const { all, byId, characters } = await scanCharacters(located, database, warnings);
    const { personas, userPersona, fallbackPersona } = scanPersonas(located, database);
    const { groups, conversations, chats } = scanConversations(located, all, byId, characters, warnings);
    const secrets: SourceSecret[] = KEY_FIELDS.filter((field) => field.read(database)).map((field) => ({ id: secretId(field.slot), slot: field.slot, scope: SCOPE, label: `${SCOPE} / ${field.label}` }));
    if (!characters.length) warnings.push({ code: "noCharacters" });
    return fingerprintFiles(sourceFilesOf(located)).then((fingerprints) => {
        const snapshot: SourceSnapshot = { source: "risuai", root: located.root, dataRoot: null, layouts: [located.kind === "app" ? "risuai-app" : "risuai-backup"], characters, personas, groups, conversations, secrets, fingerprints, warnings };
        internals.set(snapshot, { located, database, characters: byId, chats, personas, userPersona, fallbackPersona });
        return snapshot;
    });
}

async function readMessages(internal: Internal, conversation: SourceConversation, timeZone: string, stats: ConversationStats): Promise<ImportMessage[]> {
    const found = internal.chats.get(conversation.key);
    if (!found) return [];
    const { owner, chat } = found;
    const messages = await chatMessages(internal.located, chat);
    if (!messages) { stats.invalidLines += 1; return []; }
    const personaKey = internal.userPersona.get(clean(chat.bindedPersona)) ?? internal.fallbackPersona;
    const persona = internal.personas.find((p) => p.key === personaKey);
    const mtime = statSync(internal.located.file).mtimeMs;
    const result: ImportMessage[] = [];
    let previous: number | null = null;
    const push = (role: "user" | "character", speaker: { characterKey?: string; personaKey?: string; name: string }, content: string, rawTime: unknown, index: string) => {
        let parsed = parseTimestamp(rawTime, timeZone);
        if (!parsed) { parsed = { iso: new Date((previous ?? mtime) + 1).toISOString(), guessed: true }; stats.timestampGuesses += 1; }
        const at = Date.parse(parsed.iso);
        previous = previous === null ? at : Math.max(previous, at);
        const dedupeKey = sha(role, speaker.name.toLowerCase(), JSON.stringify(rawTime ?? null), content);
        result.push({ id: `risu-${sha(conversation.key, index, dedupeKey).slice(0, 32)}`, role, ...(speaker.characterKey ? { characterKey: speaker.characterKey } : {}), ...(speaker.personaKey ? { personaKey: speaker.personaKey } : {}), speakerName: speaker.name, timestamp: parsed.iso, content, dedupeKey });
    };
    // The greeting is shown from the card, not kept in the chat: it comes first, just before the first message.
    if (conversation.kind === "character") {
        const greetings = Array.isArray(owner.alternateGreetings) ? owner.alternateGreetings.map(text) : [];
        const index = typeof chat.fmIndex === "number" ? chat.fmIndex : -1;
        const greeting = index >= 0 ? greetings[index] ?? "" : text(owner.firstMessage);
        const firstTime = messages.map((m) => typeof m.time === "number" ? m.time : NaN).find(Number.isFinite);
        if (greeting.trim()) push("character", { characterKey: conversation.characterKey!, name: clean(owner.name) }, greeting, firstTime !== undefined ? firstTime - 1 : undefined, "greeting");
    }
    messages.forEach((message, index) => {
        if (message.isComment === true || message.disabled === true) { stats.hidden += 1; return; }
        const content = text(message.data);
        if (!content.trim()) { stats.empty += 1; return; }
        if (message.role === "user") {
            if (!persona) { stats.unresolvedSpeakers += 1; return; }
            push("user", { personaKey: persona.key, name: persona.name }, content, message.time, String(index));
            return;
        }
        const speakerId = conversation.kind === "group" ? clean(message.saying) : clean(owner.chaId);
        const speaker = internal.characters.get(speakerId);
        if (!speaker) { stats.unresolvedSpeakers += 1; return; }
        push("character", { characterKey: `risu:${speakerId}`, name: clean(speaker.name) || "RisuAI" }, content, message.time, String(index));
    });
    return result;
}

async function readConversation(snapshot: SourceSnapshot, key: string, timeZone: string): Promise<ConversationRead> {
    const internal = internals.get(snapshot);
    if (!internal) throw new Error("The RisuAI scan is not available; scan again.");
    const conversation = snapshot.conversations.find((item) => item.key === key);
    if (!conversation) throw new Error(`Unknown conversation: ${key}`);
    const stats = emptyStats();
    stats.files = 1;
    const messages = await readMessages(internal, conversation, timeZone, stats);
    return { messages: orderConversationFile(messages, stats), stats };
}

async function secretValue(snapshot: SourceSnapshot, id: string): Promise<string | null> {
    const internal = internals.get(snapshot);
    if (!internal) return null;
    const field = KEY_FIELDS.find((item) => secretId(item.slot) === id);
    return field ? field.read(internal.database) || null : null;
}

export const risuAiSource: MigrationSource = { id: "risuai", scan: async (root) => { try { return await scan(root); } catch (error) { return fail(error); } }, readConversation, secretValue };
