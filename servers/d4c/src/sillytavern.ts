import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { orderConversationFile } from "./conversations.ts";
import { readCardText } from "./png-card.ts";
import { parseTimestamp } from "./timestamps.ts";
import {
    emptyStats, type ApiKeySlotHint, type ConversationRead, type ConversationStats, type Fingerprint, type ImportMessage, type MigrationSource,
    type Problem, type SourceCharacter, type SourceConversation, type SourceGroup, type SourcePersona, type SourceSecret, type SourceSnapshot,
} from "./source.ts";

/**
 * SillyTavern as a migration source (read only). Knows both layouts: data/<user>/... (dataRoot from config.yaml,
 * default "data") and the legacy public/... layout. Everything found here is untrusted input: symbolic links are
 * refused, unreadable files are skipped with a warning, and nothing is ever written.
 */
type Scope = {
    key: string; label: string; root: string;
    charactersDir: string; chatsDir: string; groupsDir: string; groupChatsDir: string; userAvatarsDir: string; settingsPath: string; secretsPath: string;
};
type Internal = { scopes: Scope[]; characters: SourceCharacter[]; personas: SourcePersona[]; leftOut: SourceCharacter[] };
const internals = new WeakMap<SourceSnapshot, Internal>();

const cleanName = (value: unknown) => typeof value === "string" ? value.trim() : "";
const safeBase = (value: string) => path.basename(value).replace(/\.png$/iu, "").trim();
const unique = <T>(values: Iterable<T>) => [...new Set(values)];
/** A string with something in it. */
function isSomeText(value: unknown): value is string { return typeof value === "string" && Boolean(value.trim()); }
const sha = (...parts: string[]) => createHash("sha256").update(parts.join("\0")).digest("hex");

async function exists(p: string): Promise<boolean> { try { await stat(p); return true; } catch { return false; } }
async function isDirectory(p: string): Promise<boolean> { try { return (await stat(p)).isDirectory(); } catch { return false; } }
async function assertRegularNoSymlink(p: string): Promise<void> {
    const item = await lstat(p);
    if (item.isSymbolicLink()) throw new Error(`Symbolic links are not read: ${p}`);
    if (!item.isFile()) throw new Error(`Not a regular file: ${p}`);
}
async function listRegularFiles(dir: string, extension?: string): Promise<string[]> {
    if (!(await exists(dir))) return [];
    const info = await lstat(dir);
    if (info.isSymbolicLink() || !info.isDirectory()) return [];
    return (await readdir(dir, { withFileTypes: true }))
        .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && (!extension || entry.name.toLowerCase().endsWith(extension)))
        .map((entry) => path.join(dir, entry.name)).sort((a, b) => a.localeCompare(b));
}
async function listDirectories(dir: string): Promise<string[]> {
    if (!(await exists(dir))) return [];
    const info = await lstat(dir);
    if (info.isSymbolicLink() || !info.isDirectory()) return [];
    return (await readdir(dir, { withFileTypes: true })).filter((entry) => entry.isDirectory() && !entry.isSymbolicLink()).map((entry) => path.join(dir, entry.name)).sort();
}
async function loadJsonIfPresent(file: string): Promise<unknown> {
    if (!(await exists(file))) return null;
    await assertRegularNoSymlink(file);
    try { return JSON.parse((await readFile(file, "utf8")).replace(/^﻿/u, "")); } catch { return null; }
}

export function parseSillyTavernDataRootText(text: string): string | null {
    for (const rawLine of text.replace(/^﻿/u, "").split(/\r?\n/u)) {
        const line = rawLine.replace(/\s+#.*$/u, "").trim();
        const match = /^dataRoot\s*:\s*(.+?)\s*$/u.exec(line);
        if (!match) continue;
        let value = match[1]!.trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
        return value.trim() || null;
    }
    return null;
}
export class SourceError extends Error {
    readonly problem: Problem;
    constructor(code: string, message: string, params: Record<string, string | number> = {}) { super(message); this.problem = { code, params }; }
}
async function validateExplicitRoot(input: string): Promise<string> {
    const raw = input.trim();
    if (!raw) throw new SourceError("rootRequired", "SillyTavern root path is required.");
    const resolved = path.resolve(raw);
    if (!(await isDirectory(resolved))) throw new SourceError("rootMissing", `SillyTavern root does not exist or is not a directory: ${resolved}`, { path: resolved });
    if ((await lstat(resolved)).isSymbolicLink()) throw new SourceError("rootSymlink", "SillyTavern root must be the real installation folder, not a symbolic link.", { path: resolved });
    const markers = ["config.yaml", "data", "public", "server.js", "package.json"];
    const count = (await Promise.all(markers.map((name) => exists(path.join(resolved, name))))).filter(Boolean).length;
    if (count < 2) throw new SourceError("notSillyTavern", "This folder does not look like a SillyTavern installation folder.", { path: resolved });
    return resolved;
}
async function resolveDataRoot(root: string): Promise<string | null> {
    const configPath = path.join(root, "config.yaml");
    let configured: string | null = null;
    if (await exists(configPath)) { await assertRegularNoSymlink(configPath); configured = parseSillyTavernDataRootText(await readFile(configPath, "utf8")); }
    const candidate = configured ? path.resolve(root, configured) : path.join(root, "data");
    if (await isDirectory(candidate)) {
        if ((await lstat(candidate)).isSymbolicLink()) throw new SourceError("rootSymlink", `SillyTavern dataRoot must not be a symbolic link: ${candidate}`, { path: candidate });
        return candidate;
    }
    return null;
}
function scopeFor(key: string, label: string, root: string, secretsPath: string): Scope {
    return {
        key, label, root, charactersDir: path.join(root, "characters"), chatsDir: path.join(root, "chats"), groupsDir: path.join(root, "groups"),
        groupChatsDir: path.join(root, "group chats"), userAvatarsDir: path.join(root, "User Avatars"), settingsPath: path.join(root, "settings.json"), secretsPath,
    };
}
async function buildScopes(root: string, dataRoot: string | null): Promise<{ scopes: Scope[]; layouts: string[] }> {
    const scopes: Scope[] = [], layouts: string[] = [];
    if (dataRoot) {
        for (const userDir of await listDirectories(dataRoot)) {
            const indicators = ["characters", "chats", "groups", "group chats", "User Avatars", "settings.json", "secrets.json"];
            if (!(await Promise.all(indicators.map((name) => exists(path.join(userDir, name))))).some(Boolean)) continue;
            const label = path.basename(userDir);
            scopes.push(scopeFor(`data:${label}`, label, userDir, path.join(userDir, "secrets.json")));
        }
        if (scopes.length) layouts.push("data-root");
    }
    const publicRoot = path.join(root, "public");
    if (!scopes.length && (await Promise.all(["characters", "chats", "groups", "group chats"].map((name) => exists(path.join(publicRoot, name))))).some(Boolean)) {
        scopes.push(scopeFor("legacy:public", "public", publicRoot, path.join(root, "secrets.json")));
        layouts.push("legacy-public");
    }
    if (!scopes.length) throw new SourceError("noData", "No SillyTavern user data was found in this folder.", { path: root });
    return { scopes, layouts };
}

// ---- birth dates written in the card ---------------------------------------------------------------------------
function validDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
    const [y, m, d] = value.split("-").map(Number);
    const date = new Date(Date.UTC(y!, m! - 1, d!));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m! - 1 && date.getUTCDate() === d;
}
const ENGLISH_MONTHS: Record<string, string> = {
    january: "01", jan: "01", february: "02", feb: "02", march: "03", mar: "03", april: "04", apr: "04", may: "05", june: "06", jun: "06", july: "07", jul: "07",
    august: "08", aug: "08", september: "09", sep: "09", sept: "09", october: "10", oct: "10", november: "11", nov: "11", december: "12", dec: "12",
};
/** A birth date stated explicitly ("Date of birth: 2001-04-02" in Japanese, "Date of birth: April 2, 2001", ...); two different ones are ambiguous. */
export function extractExplicitBirthDateFromCardText(card: { description?: string; personality?: string; scenario?: string; systemPrompt?: string; postHistoryInstructions?: string }): { birthDate?: string; ambiguous: boolean } {
    const text = [card.description, card.personality, card.scenario, card.systemPrompt, card.postHistoryInstructions].filter(isSomeText).join("\n");
    const found = new Set<string>();
    const add = (year: string, month: string, day: string) => { const value = `${year.padStart(4, "0")}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`; if (validDate(value)) found.add(value); };
    for (const m of text.matchAll(/(?:生年月日|誕生日|date\s*of\s*birth|birth\s*date|dob|birthday)\s*(?:[:：＝=]|は|is)?\s*(\d{4})\s*(?:年|[/.-])\s*(\d{1,2})\s*(?:月|[/.-])\s*(\d{1,2})\s*日?/giu)) add(m[1]!, m[2]!, m[3]!);
    const months = "january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept?|october|oct|november|nov|december|dec";
    for (const m of text.matchAll(new RegExp(`(?:date\\s*of\\s*birth|birth\\s*date|dob|birthday)\\s*(?:[:=]|is)?\\s*(${months})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*,?\\s*(\\d{4})`, "giu"))) {
        const month = ENGLISH_MONTHS[m[1]!.toLowerCase()]; if (month) add(m[3]!, month, m[2]!);
    }
    for (const m of text.matchAll(new RegExp(`(?:date\\s*of\\s*birth|birth\\s*date|dob|birthday)\\s*(?:[:=]|is)?\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+(${months})\\s*,?\\s*(\\d{4})`, "giu"))) {
        const month = ENGLISH_MONTHS[m[2]!.toLowerCase()]; if (month) add(m[3]!, month, m[1]!);
    }
    const values = [...found];
    return values.length === 1 ? { birthDate: values[0], ambiguous: false } : { ambiguous: values.length > 1 };
}

// ---- Characters -------------------------------------------------------------------------------------------------
/** A card's birth date: its Yaori birth date when valid, else one its text states explicitly (none when ambiguous). */
function cardBirthDateFields(card: SourceCharacter["card"]): Pick<SourceCharacter, "birthDate" | "birthDateSource" | "birthDateAmbiguous"> {
    const yaoriDate = card.yaori?.birthDate && validDate(card.yaori.birthDate) ? card.yaori.birthDate : undefined;
    const detected = yaoriDate ? { birthDate: yaoriDate, ambiguous: false } : extractExplicitBirthDateFromCardText(card);
    return {
        ...(detected.birthDate ? { birthDate: detected.birthDate } : {}),
        birthDateSource: yaoriDate ? "yaori" : detected.birthDate ? "card-text" : "none",
        ...(detected.ambiguous ? { birthDateAmbiguous: true } : {}),
    };
}

/** A card's Character type and, for a prosthetic one, its sex before cyberization (each only when a known value). */
function cardSexFields(card: SourceCharacter["card"]): Pick<SourceCharacter, "sex" | "preCyberizationSex"> {
    const TYPES = ["male", "female", "diverse", "ai", "prosthetic", "synthetic", "unspecified"];
    const sex = card.yaori?.sex && TYPES.includes(card.yaori.sex) ? card.yaori.sex : undefined;
    return {
        ...(sex ? { sex } : {}),
        ...(sex === "prosthetic" && card.yaori?.preCyberizationSex && ["male", "female", "diverse"].includes(card.yaori.preCyberizationSex) ? { preCyberizationSex: card.yaori.preCyberizationSex } : {}),
    };
}

async function scanCharacters(scopes: Scope[], warnings: Problem[]): Promise<SourceCharacter[]> {
    const result: SourceCharacter[] = [];
    for (const scope of scopes) {
        for (const file of await listRegularFiles(scope.charactersDir, ".png")) {
            let card;
            try { card = readCardText(await readFile(file)); } catch { card = null; }
            if (!card) { warnings.push({ code: "cardUnreadable", params: { file: path.basename(file) } }); continue; }
            const relative = path.relative(scope.root, file).replaceAll("\\", "/");
            result.push({
                key: `character:${scope.key}:${relative}`, scope: scope.label, name: card.name, fileName: path.basename(file), cardPath: file, card,
                ...cardBirthDateFields(card),
                ...cardSexFields(card),
            });
        }
    }
    return result;
}
const scopeKeyOf = (key: string) => key.split(":").slice(1, 3).join(":");
/**
 * v0.8.22.71: SillyTavern's own default character, which SillyTavern puts into every new user's characters folder under
 * this file name (its default content, `default/content/index.json`), with a lorebook of its own. It is left out of the
 * migration for copyright reasons (the screen says so in red): it is not offered, nor are its chats; in a group, its
 * messages stay behind like those of any member not migrated. A Character the user made has a file name of its own.
 */
const LEFT_OUT_DEFAULT_CARDS = new Set(["default_seraphina"]);
/**
 * The one rule of what is left out: a card file name, an avatar a message names, a chat folder or a group member (SillyTavern
 * names the last two after the card file) that is SillyTavern's default card. It holds when the card itself was deleted too.
 */
const isLeftOutCardName = (value: string) => LEFT_OUT_DEFAULT_CARDS.has(avatarKey(value));
const isLeftOutDefault = (character: SourceCharacter) => isLeftOutCardName(character.fileName);
/** The Characters to migrate, and SillyTavern's default ones left out (each named in the warnings). */
function withoutLeftOutDefaults(scanned: SourceCharacter[], warnings: Problem[]): { characters: SourceCharacter[]; leftOut: SourceCharacter[] } {
    const leftOut = scanned.filter(isLeftOutDefault);
    for (const character of leftOut) warnings.push({ code: "characterLeftOut", params: { name: character.name, file: character.fileName } });
    return { characters: scanned.filter((character) => !isLeftOutDefault(character)), leftOut };
}
/**
 * Whether a chat file is the left-out default Character's: its folder is that card's (SillyTavern names a Character's chat
 * folder after its card file), or, for a file of no folder, its header names it and no Character to migrate has that name.
 * Decided before the Character a chat belongs to is looked for, so that a Character the user made with the same name does not take these chats.
 */
function leftOutChat(fileScan: FileScan, characters: SourceCharacter[], scopeKey: string, leftOut: SourceCharacter[]): boolean {
    if (fileScan.folder) return isLeftOutCardName(fileScan.folder);
    const header = fileScan.headerCharacter;
    return Boolean(header) && matchByName(leftOut, scopeKey, header).length > 0 && !matchByName(characters, scopeKey, header).length;
}
/** Why a member of a group comes without its Character: it is the left-out default Character, or its card is missing. */
function missingMember(group: string, member: string): Problem {
    return { code: isLeftOutCardName(member) ? "groupMemberLeftOut" : "groupMemberMissing", params: { group, member } };
}
function characterAliases(character: SourceCharacter): string[] {
    return unique([character.name, safeBase(character.fileName)].map((name) => cleanName(name).toLowerCase()).filter(Boolean));
}
function avatarKey(value: string): string {
    let text = value.trim().replaceAll("\\", "/");
    try { text = decodeURIComponent(text); } catch { /* keep the original text */ }
    text = text.split(/[?#]/u, 1)[0] ?? text;
    return safeBase(text).toLowerCase();
}
function matchByName(characters: SourceCharacter[], scopeKey: string, name: string): SourceCharacter[] {
    const wanted = cleanName(name).toLowerCase();
    if (!wanted) return [];
    return characters.filter((c) => scopeKeyOf(c.key) === scopeKey && characterAliases(c).includes(wanted));
}
function matchByAvatar(characters: SourceCharacter[], scopeKey: string, values: unknown[]): SourceCharacter[] {
    const keys = unique(values.filter(isSomeText).map(avatarKey).filter(Boolean));
    return unique(keys.flatMap((key) => characters.filter((c) => scopeKeyOf(c.key) === scopeKey && safeBase(c.fileName).toLowerCase() === key)));
}

// ---- chat files: a quick pass for headers and speaker names ----------------------------------------------------
type FileScan = { scope: Scope; path: string; relative: string; folder?: string; headerCharacter: string; headerUser: string; userNames: string[]; characterNames: string[] };
async function forEachJsonLine(file: string, visit: (item: Record<string, unknown> | null, lineNo: number) => void): Promise<void> {
    await assertRegularNoSymlink(file);
    const input = createReadStream(file, { encoding: "utf8" });
    const reader = createInterface({ input, crlfDelay: Infinity });
    let lineNo = 0;
    try {
        for await (const raw of reader) {
            lineNo += 1;
            const line = lineNo === 1 ? raw.replace(/^﻿/u, "") : raw;
            if (!line.trim()) continue;
            let item: unknown;
            try { item = JSON.parse(line); } catch { visit(null, lineNo); continue; }
            visit(item && typeof item === "object" && !Array.isArray(item) ? item as Record<string, unknown> : null, lineNo);
        }
    } finally { reader.close(); input.destroy(); }
}
const isHeader = (item: Record<string, unknown>) => Boolean(item.chat_metadata) && item.mes === undefined;
async function scanFile(scope: Scope, file: string, folder?: string): Promise<FileScan> {
    const scan: FileScan = { scope, path: file, relative: path.relative(scope.root, file).replaceAll("\\", "/"), ...(folder ? { folder } : {}), headerCharacter: "", headerUser: "", userNames: [], characterNames: [] };
    const users = new Set<string>(), characters = new Set<string>();
    await forEachJsonLine(file, (item) => {
        if (!item) return;
        if (isHeader(item)) { scan.headerUser = cleanName(item.user_name); const c = cleanName(item.character_name); scan.headerCharacter = c.toLowerCase() === "unused" ? "" : c; return; }
        if (item.mes === undefined && !Array.isArray(item.swipes)) return;
        const name = cleanName(item.name);
        if (item.is_user === true) users.add(name || scan.headerUser || "User");
        else if (name) characters.add(name);
    });
    scan.userNames = [...users]; scan.characterNames = [...characters];
    return scan;
}

// ---- personas (USERs) -------------------------------------------------------------------------------------------
function personaMap(settings: unknown, key: "personas" | "persona_descriptions"): Record<string, unknown> {
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return {};
    const root = settings as Record<string, unknown>;
    const direct = root[key];
    if (direct && typeof direct === "object" && !Array.isArray(direct)) return direct as Record<string, unknown>;
    const power = root.power_user;
    if (power && typeof power === "object" && !Array.isArray(power)) {
        const nested = (power as Record<string, unknown>)[key];
        if (nested && typeof nested === "object" && !Array.isArray(nested)) return nested as Record<string, unknown>;
    }
    return {};
}
function profileText(value: unknown): string | undefined {
    if (typeof value === "string") return value.trim() || undefined;
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const doc = value as Record<string, unknown>;
    for (const candidate of [doc.description, doc.profile, doc.prompt]) if (isSomeText(candidate)) return candidate.trim();
    return undefined;
}
function personasFromSettings(settings: unknown): Array<{ name: string; avatarFile?: string; profile?: string }> {
    const personas = personaMap(settings, "personas"), descriptions = personaMap(settings, "persona_descriptions");
    const result: Array<{ name: string; avatarFile?: string; profile?: string }> = [];
    const seen = new Set<string>();
    for (const [avatar, raw] of Object.entries(personas)) {
        const name = personaName(avatar, raw);
        if (!name || seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());
        const profile = personaProfile(descriptions, avatar, name, raw);
        const avatarFile = personaAvatarFile(avatar);
        result.push({ name, ...(avatarFile ? { avatarFile } : {}), ...(profile ? { profile } : {}) });
    }
    return result;
}
/** T54 (R24, personasFromSettings 18): a persona's name: its own (a text, or name / display_name of an object), else its avatar file's base name. */
function personaName(avatar: string, raw: unknown): string {
    const own = typeof raw === "string" ? cleanName(raw) : raw && typeof raw === "object" && !Array.isArray(raw) ? cleanName((raw as Record<string, unknown>).name ?? (raw as Record<string, unknown>).display_name) : "";
    return own || safeBase(avatar);
}
/** T54: a persona's profile: its description by avatar, else by name, else the persona object's own text. */
function personaProfile(descriptions: Record<string, unknown>, avatar: string, name: string, raw: unknown): string | undefined {
    return profileText(descriptions[avatar]) ?? profileText(descriptions[name]) ?? (raw && typeof raw === "object" ? profileText(raw) : undefined);
}
/** T54: the avatar's file name when it is a bare, non-empty file name (no folder), else none. */
function personaAvatarFile(avatar: string): string | undefined {
    return path.basename(avatar) === avatar && avatar.trim() ? avatar : undefined;
}
async function personaAvatar(scope: Scope, avatarFile: string | undefined, name: string): Promise<string | undefined> {
    const candidates = [...(avatarFile ? [avatarFile] : []), `${name}.png`];
    for (const candidate of candidates) {
        if (path.basename(candidate) !== candidate || !candidate.toLowerCase().endsWith(".png")) continue;
        const file = path.join(scope.userAvatarsDir, candidate);
        try { await assertRegularNoSymlink(file); return file; } catch { /* next */ }
    }
    return undefined;
}
const personaKey = (scope: Scope, name: string) => `persona:${scope.key}:${cleanName(name).toLowerCase()}`;

// ---- API keys ---------------------------------------------------------------------------------------------------
const SECRET_SLOTS: Record<string, ApiKeySlotHint> = {
    api_key_openai: "openai", api_key_claude: "anthropic", api_key_makersuite: "google", api_key_xai: "xai", api_key_meta: "meta", api_key_llama: "meta",
    api_key_deepseek: "deepseek", api_key_groq: "groq", api_key_mistralai: "mistral", api_key_moonshot: "moonshot", api_key_openrouter: "openrouter", // T346
};
/** Every key record of secrets.json (old format: "name": "value"; new format: "name": [{ id, value, label, active }]); the active entries when marked. */
function collectSecretRecords(document: unknown): Array<{ key: string; index: number; value: string; label?: string }> {
    const result: Array<{ key: string; index: number; value: string; label?: string }> = [];
    if (!document || typeof document !== "object" || Array.isArray(document)) return result;
    for (const [key, raw] of Object.entries(document as Record<string, unknown>)) {
        if (typeof raw === "string") { if (raw.trim()) result.push({ key, index: 0, value: raw.trim() }); continue; }
        const values = (Array.isArray(raw) ? raw : [raw]).filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item));
        const active = values.filter((item) => item.active === true);
        (active.length ? active : values).forEach((item) => {
            const value = [item.value, item.secret, item.key].find(isSomeText);
            if (!value) return;
            const label = typeof item.label === "string" ? item.label.trim() : typeof item.name === "string" ? item.name.trim() : "";
            result.push({ key, index: values.indexOf(item), value: value.trim(), ...(label ? { label } : {}) });
        });
    }
    return result;
}
/** Whether the settings point SillyTavern's custom (OpenAI-compatible) source at Sakana. */
function customUrlIsSakana(settings: unknown): boolean {
    let found = false;
    const visit = (value: unknown, depth: number): void => {
        if (found || depth > 6 || !value || typeof value !== "object") return;
        if (Array.isArray(value)) { value.forEach((item) => visit(item, depth + 1)); return; }
        for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
            if (/custom_url|custom_endpoint|api_url/iu.test(key) && typeof item === "string" && /(^|\.)sakana\.ai(\/|:|$)/iu.test(item.replace(/^https?:\/\//iu, "").split("/")[0] + "/")) found = true;
            visit(item, depth + 1);
        }
    };
    visit(settings, 0);
    return found;
}
function secretSlot(key: string, value: string, settings: unknown): ApiKeySlotHint | null {
    if (value.startsWith("fish_")) return "sakana";
    if (key === "api_key_custom" && customUrlIsSakana(settings)) return "sakana";
    return SECRET_SLOTS[key] ?? null;
}
const secretId = (scope: Scope, key: string, index: number) => `secret-${sha(scope.key, key, String(index)).slice(0, 16)}`;
async function scanSecrets(scopes: Scope[]): Promise<SourceSecret[]> {
    const result: SourceSecret[] = [];
    const seen = new Set<string>();
    for (const scope of scopes) {
        const document = await loadJsonIfPresent(scope.secretsPath);
        if (!document) continue;
        const settings = await loadJsonIfPresent(scope.settingsPath);
        for (const record of collectSecretRecords(document)) {
            const slot = secretSlot(record.key, record.value, settings);
            if (!slot) continue;
            const digest = `${slot}:${sha(record.value)}`;
            if (seen.has(digest)) continue; // the same key in several places is offered once
            seen.add(digest);
            result.push({ id: secretId(scope, record.key, record.index), slot, scope: scope.label, label: `${scope.label} / ${record.label ?? record.key}` });
        }
    }
    return result;
}

// ---- fingerprints -----------------------------------------------------------------------------------------------
async function sha256File(file: string): Promise<string> {
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
    return hash.digest("hex");
}
export async function fingerprintFiles(files: Iterable<string>): Promise<Fingerprint[]> {
    const result: Fingerprint[] = [];
    for (const file of unique(files)) {
        if (!(await exists(file))) continue;
        await assertRegularNoSymlink(file);
        result.push({ path: file, size: (await stat(file)).size, sha256: await sha256File(file) });
    }
    return result;
}
/** The files that changed (or disappeared) since they were fingerprinted. */
export async function changedFiles(items: Fingerprint[]): Promise<string[]> {
    const changed: string[] = [];
    for (const item of items) {
        try { const info = await stat(item.path); if (info.size !== item.size || await sha256File(item.path) !== item.sha256) changed.push(item.path); }
        catch { changed.push(item.path); }
    }
    return changed;
}

// ---- scan -------------------------------------------------------------------------------------------------------
/** A chat file as a conversation of its own (one Yaori chat each). */
function fileConversation(scan: { scope: Scope; path: string; relative: string }) {
    return { key: `chatfile:${scan.scope.key}:${scan.relative}`, scope: scan.scope.label, file: { path: scan.path, relative: scan.relative }, name: path.basename(scan.path).replace(/\.jsonl$/iu, "") };
}
/** The chat files of a scope's Characters: chats/<Character folder>/*.jsonl, and loose files directly in chats/. */
async function individualChatFiles(scope: Scope): Promise<Array<{ file: string; folder?: string }>> {
    const files: Array<{ file: string; folder?: string }> = [];
    for (const child of await listDirectories(scope.chatsDir)) for (const file of await listRegularFiles(child, ".jsonl")) files.push({ file, folder: path.basename(child) });
    for (const file of await listRegularFiles(scope.chatsDir, ".jsonl")) files.push({ file });
    return files;
}
/** The Character a chat file belongs to: by its folder, else its header, else the one Character speaking in it. */
function chatOwner(fileScan: FileScan, characters: SourceCharacter[], scopeKey: string): SourceCharacter | undefined {
    const byFolder = fileScan.folder ? matchByName(characters, scopeKey, fileScan.folder) : [];
    const byHeader = fileScan.headerCharacter ? matchByName(characters, scopeKey, fileScan.headerCharacter) : [];
    const byMessages = unique(fileScan.characterNames.flatMap((name) => matchByName(characters, scopeKey, name)));
    return byFolder.length === 1 ? byFolder[0] : byHeader.length === 1 ? byHeader[0] : byMessages.length === 1 ? byMessages[0] : undefined;
}
/** Individual chats with the Character each belongs to; a file without one is named in a warning (and said why). */
async function scanIndividualChats(scopes: Scope[], characters: SourceCharacter[], leftOut: SourceCharacter[], warnings: Problem[], allScans: FileScan[]): Promise<Array<{ scan: FileScan; characterKey: string }>> {
    const individualFiles: Array<{ scan: FileScan; characterKey: string }> = [];
    for (const scope of scopes) {
        for (const { file, folder } of await individualChatFiles(scope)) {
            const fileScan = await scanFile(scope, file, folder);
            if (leftOutChat(fileScan, characters, scope.key, leftOut)) { warnings.push({ code: "chatLeftOut", params: { file: fileScan.relative } }); continue; }
            allScans.push(fileScan);
            const owner = chatOwner(fileScan, characters, scope.key);
            if (!owner) { warnings.push({ code: "chatUnassigned", params: { file: fileScan.relative } }); continue; }
            individualFiles.push({ scan: fileScan, characterKey: owner.key });
        }
    }
    return individualFiles;
}
/** The Characters' chat files as conversations, Character by Character. */
function characterConversations(characters: SourceCharacter[], individualFiles: Array<{ scan: FileScan; characterKey: string }>): SourceConversation[] {
    const conversations: SourceConversation[] = [];
    for (const character of characters) {
        for (const item of individualFiles.filter((entry) => entry.characterKey === character.key)) conversations.push({ ...fileConversation(item.scan), kind: "character", characterKey: character.key });
    }
    return conversations;
}
/** A group's members: the Characters found (by avatar file, else by name), and the names of those not found. */
function groupMembers(doc: Record<string, unknown>, characters: SourceCharacter[], scopeKey: string): { memberKeys: string[]; unresolvedMembers: string[] } {
    const members = Array.isArray(doc.members) ? doc.members.map((item) => String(item)).filter((item) => item.trim()) : [];
    const memberKeys: string[] = [], unresolvedMembers: string[] = [];
    for (const member of members) {
        const match = matchByAvatar(characters, scopeKey, [member]);
        const byName = match.length ? match : matchByName(characters, scopeKey, safeBase(member));
        if (byName.length === 1) memberKeys.push(byName[0]!.key); else unresolvedMembers.push(safeBase(member));
    }
    return { memberKeys: unique(memberKeys), unresolvedMembers };
}
/** The ids of a group's chats (its current chat and the list), as the names of their files in "group chats". */
function groupChatIds(doc: Record<string, unknown>): string[] {
    const listed = Array.isArray(doc.chats) ? doc.chats : [];
    return unique([doc.chat_id, ...listed].filter(isSomeText).map((v) => path.basename(v, path.extname(v))));
}
/** One group file: the group, and its chat files as conversations (`used` collects the files that belong to a group). */
async function scanGroup(scope: Scope, file: string, groupFiles: string[], ctx: { characters: SourceCharacter[]; warnings: Problem[]; allScans: FileScan[]; conversations: SourceConversation[]; used: Set<string> }): Promise<SourceGroup | null> {
    const doc = await loadJsonIfPresent(file) as Record<string, unknown> | null;
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) { ctx.warnings.push({ code: "groupUnreadable", params: { file: path.basename(file) } }); return null; }
    const sourceId = String(doc.id ?? path.basename(file, ".json")).trim();
    const title = (cleanName(doc.name ?? doc.title) || sourceId).slice(0, 120);
    const { memberKeys, unresolvedMembers } = groupMembers(doc, ctx.characters, scope.key);
    const key = `group:${scope.key}:${sourceId}`;
    for (const name of unresolvedMembers) ctx.warnings.push(missingMember(title, name));
    const chatIds = groupChatIds(doc);
    for (const item of groupFiles.filter((entry) => chatIds.includes(path.basename(entry, ".jsonl")))) {
        ctx.used.add(item);
        const fileScan = await scanFile(scope, item);
        ctx.allScans.push(fileScan);
        ctx.conversations.push({ ...fileConversation(fileScan), kind: "group", groupKey: key });
    }
    return { key, scope: scope.label, title, memberKeys, unresolvedMembers };
}
/** Groups: groups/<id>.json with their chats in "group chats/<chat id>.jsonl"; a group chat of no group is named in a warning. */
async function scanGroups(scopes: Scope[], ctx: { characters: SourceCharacter[]; warnings: Problem[]; allScans: FileScan[]; conversations: SourceConversation[] }): Promise<SourceGroup[]> {
    const groups: SourceGroup[] = [];
    const used = new Set<string>();
    for (const scope of scopes) {
        const groupFiles = await listRegularFiles(scope.groupChatsDir, ".jsonl");
        for (const file of await listRegularFiles(scope.groupsDir, ".json")) {
            const group = await scanGroup(scope, file, groupFiles, { ...ctx, used });
            if (group) groups.push(group);
        }
        for (const file of groupFiles) if (!used.has(file)) ctx.warnings.push({ code: "groupChatOrphan", params: { file: path.relative(scope.root, file).replaceAll("\\", "/") } });
    }
    return groups;
}
/** Personas: the settings' personas, then every other USER name found in the chats. */
async function scanPersonas(scopes: Scope[], allScans: FileScan[]): Promise<SourcePersona[]> {
    const personas: SourcePersona[] = [];
    for (const scope of scopes) {
        const settings = await loadJsonIfPresent(scope.settingsPath);
        const add = async (name: string, avatarFile?: string, profile?: string) => {
            const key = personaKey(scope, name);
            if (!cleanName(name) || personas.some((p) => p.key === key)) return;
            const avatarPath = await personaAvatar(scope, avatarFile, name);
            personas.push({ key, scope: scope.label, name: cleanName(name).slice(0, 80), ...(avatarPath ? { avatarPath } : {}), ...(profile ? { profile } : {}) });
        };
        for (const persona of personasFromSettings(settings)) await add(persona.name, persona.avatarFile, persona.profile);
        for (const fileScan of allScans.filter((item) => item.scope === scope)) for (const name of fileScan.userNames) await add(name);
    }
    return personas;
}
/**
 * v0.8.22.71: split by what each part reads (R24: it was one function of complexity 38): the Characters (SillyTavern's
 * default one left out), the individual chats, the groups and their chats, the personas, the secrets and the fingerprints.
 */
async function scan(rootInput: string): Promise<SourceSnapshot> {
    const root = await validateExplicitRoot(rootInput);
    const dataRoot = await resolveDataRoot(root);
    const { scopes, layouts } = await buildScopes(root, dataRoot);
    const warnings: Problem[] = [];
    const { characters, leftOut } = withoutLeftOutDefaults(await scanCharacters(scopes, warnings), warnings);
    for (const character of characters) if (character.birthDateAmbiguous) warnings.push({ code: "birthDateAmbiguous", params: { name: character.name } });
    const allScans: FileScan[] = [];
    const individualFiles = await scanIndividualChats(scopes, characters, leftOut, warnings, allScans);
    const conversations = characterConversations(characters, individualFiles);
    const groups = await scanGroups(scopes, { characters, warnings, allScans, conversations });
    const personas = await scanPersonas(scopes, allScans);
    const secrets = await scanSecrets(scopes);
    const fingerprints = await fingerprintFiles([
        path.join(root, "config.yaml"),
        ...characters.map((c) => c.cardPath),
        ...personas.map((p) => p.avatarPath).filter((p): p is string => Boolean(p)),
        ...conversations.map((c) => c.file.path),
        ...scopes.flatMap((s) => [s.settingsPath, s.secretsPath]),
        ...(await Promise.all(scopes.map((s) => listRegularFiles(s.groupsDir, ".json")))).flat(),
    ]);
    if (!characters.length) warnings.push({ code: "noCharacters" });
    const snapshot: SourceSnapshot = { source: "sillytavern", root, dataRoot, layouts, characters, personas, groups, conversations, secrets, fingerprints, warnings };
    internals.set(snapshot, { scopes, characters, personas, leftOut });
    return snapshot;
}

// ---- reading one conversation -----------------------------------------------------------------------------------
function activeText(message: Record<string, unknown>): string {
    if (Array.isArray(message.swipes) && Number.isInteger(message.swipe_id)) {
        const selected = message.swipes[message.swipe_id as number];
        if (typeof selected === "string") return selected;
    }
    return typeof message.mes === "string" ? message.mes : "";
}
function selectedSendDate(message: Record<string, unknown>): unknown {
    if (Array.isArray(message.swipe_info) && Number.isInteger(message.swipe_id)) {
        const info = message.swipe_info[message.swipe_id as number] as Record<string, unknown> | undefined;
        if (info && info.send_date !== undefined) return info.send_date;
    }
    return message.send_date;
}
function hasAttachment(extra: Record<string, unknown>): boolean {
    return Boolean(extra.image || extra.inline_image || extra.file || (Array.isArray(extra.files) && extra.files.length) || (Array.isArray(extra.image_swipes) && extra.image_swipes.length) || extra.video);
}
/**
 * The names of the left-out default Characters in a group's file they were members of, unless a member of the user's has the
 * same name (then only a message naming the default card is left out). Elsewhere none: a Character of the user's speaks there.
 */
type LeftOutHere = { names: Set<string> };
function leftOutSpeakers(conversation: SourceConversation, groups: SourceGroup[], characters: SourceCharacter[], leftOut: SourceCharacter[], scopeKey: string): LeftOutHere {
    const group = groups.find((g) => g.key === conversation.groupKey); // the snapshot's, in memory (a character's file has none)
    if (!group || !group.unresolvedMembers.some(isLeftOutCardName)) return { names: new Set() };
    const memberNames = new Set(characters.filter((c) => group.memberKeys.includes(c.key)).map((c) => cleanName(c.name).toLowerCase()));
    const names = leftOut.filter((c) => scopeKeyOf(c.key) === scopeKey).map((c) => cleanName(c.name).toLowerCase()).filter((name) => !memberNames.has(name));
    return { names: new Set(names) };
}
const LEFT_OUT_SPEAKER = Symbol("left out");
/**
 * The Character that said a message: by name, else by the avatar the message names, else (a Character's own file) its owner.
 * v0.8.22.71: a message of the left-out default Character (its avatar, or its name in a group's file it was a member of) is
 * LEFT_OUT_SPEAKER: it is not imported (the scan's warning says so), and a Character the user made with the same name does not
 * take it. null: no one.
 */
function speakingCharacter(item: Record<string, unknown>, name: string, ctx: { characters: SourceCharacter[]; scopeKey: string; conversation: SourceConversation; owner: SourceCharacter | undefined; leftOutHere: LeftOutHere }): SourceCharacter | typeof LEFT_OUT_SPEAKER | null {
    if ([item.original_avatar, item.force_avatar].filter(isSomeText).some(isLeftOutCardName) || (name && ctx.leftOutHere.names.has(name.toLowerCase()))) return LEFT_OUT_SPEAKER;
    let matches = name ? matchByName(ctx.characters, ctx.scopeKey, name) : [];
    if (matches.length !== 1) { const byAvatar = matchByAvatar(ctx.characters, ctx.scopeKey, [item.original_avatar, item.force_avatar]); if (byAvatar.length === 1) matches = byAvatar; }
    if (matches.length !== 1 && ctx.conversation.kind === "character" && ctx.owner && (!name || !matchByName(ctx.characters, ctx.scopeKey, name).length)) matches = [ctx.owner];
    return matches.length === 1 ? matches[0]! : null;
}
/** A chat file's header: the USER's name and the date the chat was made (null when unreadable); its metadata is counted. */
function readHeader(item: Record<string, unknown>, timeZone: string, stats: ConversationStats): { user: string; date: string | null } {
    const parsed = parseTimestamp(item.create_date, timeZone);
    const meta = item.chat_metadata;
    if (meta && typeof meta === "object" && Object.keys(meta).length) stats.chatMetadata += 1;
    return { user: cleanName(item.user_name), date: parsed?.iso ?? null };
}
/** What of a message is not imported, counted once per message (`counted`); the text to import, or null for none. */
function importableText(item: Record<string, unknown>, stats: ConversationStats, counted: Set<string>): string | null {
    const once = (field: "hidden" | "empty" | "swipesDropped" | "reasoning" | "attachments", amount = 1) => {
        const key = `${field}\0${JSON.stringify(item.send_date ?? null)}\0${cleanName(item.name)}\0${typeof item.mes === "string" ? item.mes : ""}`;
        if (!counted.has(key)) { counted.add(key); stats[field] += amount; }
    };
    if (item.is_system === true) { once("hidden"); return null; }
    const extra = item.extra && typeof item.extra === "object" ? item.extra as Record<string, unknown> : {};
    if (Array.isArray(item.swipes) && item.swipes.length > 1) once("swipesDropped", item.swipes.length - 1);
    if (isSomeText(extra.reasoning)) once("reasoning");
    if (hasAttachment(extra)) once("attachments");
    const text = activeText(item);
    if (!text.trim()) { once("empty"); return null; }
    return text;
}
type Speaker = { role: "user" | "character"; characterKey?: string; persona?: SourcePersona; speakerName: string };
type SpeakerContext = { scope: Scope; personas: SourcePersona[]; headerUser: string; stats: ConversationStats; character: Parameters<typeof speakingCharacter>[2] };
/** Who said a message: a persona (a USER's message) or a Character; null when not imported (no one known: counted). */
function speakerOf(item: Record<string, unknown>, name: string, ctx: SpeakerContext): Speaker | null {
    if (item.is_user === true) {
        const userName = name || ctx.headerUser || "User";
        const persona = ctx.personas.find((p) => p.key === personaKey(ctx.scope, userName));
        if (!persona) { ctx.stats.unresolvedSpeakers += 1; return null; }
        return { role: "user", persona, speakerName: userName };
    }
    const speaker = speakingCharacter(item, name, ctx.character);
    if (speaker === LEFT_OUT_SPEAKER) return null;
    if (!speaker) { ctx.stats.unresolvedSpeakers += 1; return null; }
    return { role: "character", characterKey: speaker.key, speakerName: name || speaker.name };
}
/** When a message was said: its own date, else the header's, else just after the one before (or the file's time); guesses are counted. */
function messageTime(rawDate: unknown, timeZone: string, headerDate: string | null, previous: number | null, mtime: number, stats: ConversationStats): string {
    let parsed = parseTimestamp(rawDate, timeZone);
    if (!parsed && headerDate) parsed = { iso: headerDate, guessed: true };
    if (!parsed) parsed = { iso: new Date((previous ?? mtime) + 1).toISOString(), guessed: true };
    if (parsed.guessed) stats.timestampGuesses += 1;
    return parsed.iso;
}
/** v0.8.22.71: split into what each part decides (R24: the line's reader was one function of complexity 42). */
async function readFileMessages(file: { path: string; relative: string }, scope: Scope, conversation: SourceConversation, characters: SourceCharacter[], personas: SourcePersona[], timeZone: string, stats: ConversationStats, leftOutHere: LeftOutHere): Promise<ImportMessage[]> {
    const counted = new Set<string>();
    const messages: ImportMessage[] = [];
    let headerUser = "", headerDate: string | null = null, previous: number | null = null;
    const mtime = (await stat(file.path)).mtimeMs;
    const sourceKey = `${scope.key}/${file.relative}`;
    const owner = conversation.characterKey ? characters.find((c) => c.key === conversation.characterKey) : undefined;
    const character = { characters, scopeKey: scope.key, conversation, owner, leftOutHere };
    await forEachJsonLine(file.path, (item, lineNo) => {
        if (!item) { stats.invalidLines += 1; return; }
        if (isHeader(item)) { ({ user: headerUser, date: headerDate } = readHeader(item, timeZone, stats)); return; }
        if (item.mes === undefined && !Array.isArray(item.swipes)) return;
        const text = importableText(item, stats, counted);
        if (text === null) return;
        const speaker = speakerOf(item, cleanName(item.name), { scope, personas, headerUser, stats, character });
        if (!speaker) return;
        const rawDate = selectedSendDate(item);
        const timestamp = messageTime(rawDate, timeZone, headerDate, previous, mtime, stats);
        const at = Date.parse(timestamp);
        previous = previous === null ? at : Math.max(previous, at);
        const dedupeKey = sha(speaker.role, cleanName(speaker.speakerName).toLowerCase(), JSON.stringify(rawDate ?? null), text);
        messages.push({
            id: `st-${sha(sourceKey, String(lineNo), dedupeKey).slice(0, 32)}`, role: speaker.role, ...(speaker.characterKey ? { characterKey: speaker.characterKey } : {}), ...(speaker.persona ? { personaKey: speaker.persona.key } : {}),
            speakerName: speaker.speakerName, timestamp, content: text, dedupeKey,
        });
    });
    return messages;
}

async function readConversation(snapshot: SourceSnapshot, key: string, timeZone: string): Promise<ConversationRead> {
    const internal = internals.get(snapshot);
    if (!internal) throw new Error("The SillyTavern scan is not available; scan again.");
    const conversation = snapshot.conversations.find((item) => item.key === key);
    if (!conversation) throw new Error(`Unknown conversation: ${key}`);
    const stats = emptyStats();
    const scope = internal.scopes.find((s) => conversation.file.path.startsWith(s.root + path.sep));
    if (!scope) return { messages: [], stats };
    stats.files = 1;
    const leftOutHere = leftOutSpeakers(conversation, snapshot.groups, internal.characters, internal.leftOut, scope.key);
    const messages = await readFileMessages(conversation.file, scope, conversation, internal.characters, internal.personas, timeZone, stats, leftOutHere);
    return { messages: orderConversationFile(messages, stats), stats };
}

async function secretValue(snapshot: SourceSnapshot, id: string): Promise<string | null> {
    const internal = internals.get(snapshot);
    if (!internal) return null;
    for (const scope of internal.scopes) {
        const document = await loadJsonIfPresent(scope.secretsPath);
        for (const record of collectSecretRecords(document)) if (secretId(scope, record.key, record.index) === id) return record.value;
    }
    return null;
}

export const sillyTavernSource: MigrationSource = { id: "sillytavern", scan: (root) => scan(root), readConversation, secretValue };
