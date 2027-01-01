import { mkdirSync, openSync, closeSync, fstatSync, readSync } from "node:fs";
import { storedJson, storedOneOf, storedShape } from "./stored-file.ts";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { ChatId } from "./types.ts";
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";

export type ConversationLanguage = string;
export type ConversationLanguageMode = "auto" | "explicit";

/**
 * v0.8.15.9: the last resort only. A chat with no explicit and no detected language uses the UI language (the language
 * chosen at the top left of the menu), supplied by setConversationLanguageFallbackSource. Before, this was a fixed "ja".
 */
export const DEFAULT_CONVERSATION_LANGUAGE: ConversationLanguage = "en";
let fallbackLanguageSource: () => unknown = () => DEFAULT_CONVERSATION_LANGUAGE;

/** v0.8.15.9: where the fallback language comes from (Akane Chat passes its UI language). */
export function setConversationLanguageFallbackSource(source: (() => unknown) | null): void {
    fallbackLanguageSource = source ?? (() => DEFAULT_CONVERSATION_LANGUAGE);
}

/**
 * v0.8.15.15: a dialect screen language (a private-use tag such as "ja-x-kyoto") converses in its language ("ja").
 * v0.8.15.43: no UI language is a dialect any more (a dialect is a conversation language); the rule stays for a stored
 * UI locale that still is one.
 */
export function conversationLanguageOfUiLocale(value: unknown): ConversationLanguage {
    const canonical = canonicalizeConversationLanguage(value);
    const privateUse = canonical.search(/(?:^|-)x-/u);
    return privateUse > 0 ? canonical.slice(0, privateUse) : canonical;
}

function fallbackConversationLanguage(): ConversationLanguage {
    return conversationLanguageOfUiLocale(fallbackLanguageSource()); // v0.8.15.19: an invalid screen language is an error
}

export type ConversationLanguageState = Readonly<{
    mode: ConversationLanguageMode;
    explicitLanguage: ConversationLanguage | null;
    autoLanguage: ConversationLanguage | null;
    resolvedLanguage: ConversationLanguage;
    source: "explicit" | "auto-sticky" | "fallback";
}>;

type StoredChatLanguage = {
    mode?: ConversationLanguageMode;
    explicitLanguage?: string;
    autoLanguage?: string;
    pendingLanguage?: string;
    pendingCount?: number;
    updatedAt?: string;
};

type StoredLanguageFile = {
    version: 1;
    chats: Record<string, StoredChatLanguage>;
};

const STORE_BASENAME = "conversation-languages.json";
const MAX_BOOTSTRAP_BYTES = 256 * 1024;
const AUTO_SWITCH_CONFIRMATIONS = 2;

function storePath(): string { return path.resolve("data/chats", STORE_BASENAME); }
function chatJsonlPath(chatId: ChatId): string { return path.resolve("data/chats", `${chatId}.jsonl`); }

function emptyStore(): StoredLanguageFile { return { version: 1, chats: {} }; }

/**
 * v0.8.22.5 (R10): the file as writeStore writes it, each chat's record too (a record of another type, or a part of one, was
 * taken as it was: a mode that is none read as "auto", a count that is no number was counted on). Every record written has its mode
 * and when it was written; the languages and the count are there only when there is one.
 */
const storedLanguages = storedShape<StoredLanguageFile>({ version: storedOneOf(1), chats: { "*": { mode: storedOneOf("auto", "explicit"), "explicitLanguage?": "string", "autoLanguage?": "string", "pendingLanguage?": "string", "pendingCount?": "whole", updatedAt: "string" } } });
/** v0.8.15.19: an unreadable file is an error, not silently emptied. v0.8.20.13 (R10): read through the one entry (its error names the file). */
function readStore(): StoredLanguageFile {
    const parsed = storedJson(storePath(), storedLanguages);
    return parsed === null ? emptyStore() : { version: 1, chats: { ...parsed.chats } as Record<string, StoredChatLanguage> };
}

function writeStore(store: StoredLanguageFile): void {
    const target = storePath();
    mkdirSync(path.dirname(target), { recursive: true });
    const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;
    writeFileDurableSync(temporary, `${JSON.stringify(store, null, 2)}\n`, "utf8");
    placeWrittenSync(temporary, target);
}

export function canonicalizeConversationLanguage(value: unknown): ConversationLanguage {
    if (typeof value !== "string") throw new Error("conversation language must be a BCP 47 language tag.");
    const normalized = value.trim().replaceAll("_", "-");
    if (!normalized || normalized.length > 64) throw new Error("conversation language must be a BCP 47 language tag.");
    let canonical: string;
    try { canonical = Intl.getCanonicalLocales(normalized)[0] ?? ""; }
    catch { throw new Error(`Invalid BCP 47 conversation language: ${normalized}`); }
    if (!canonical || canonical.split("-", 1)[0]!.toLowerCase() === "und") {
        throw new Error(`Invalid BCP 47 conversation language: ${normalized}`);
    }
    return canonical;
}

function countScript(text: string, script: string): number {
    const pattern = new RegExp(`\\p{Script=${script}}`, "gu");
    return [...text.matchAll(pattern)].length;
}

function cleanDetectionText(input: string): string {
    return input
        .replace(/```[\s\S]*?```/gu, " ")
        .replace(/`[^`]*`/gu, " ")
        .replace(/https?:\/\/\S+/gu, " ")
        .replace(/\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/gu, " ")
        .normalize("NFKC")
        .trim();
}

const WORDS: Readonly<Record<string, ReadonlySet<string>>> = Object.freeze({
    en: new Set(["the","and","you","are","is","to","of","in","that","this","for","it","with","we","i","please","can","let","hello","how","what","about","from","have","not","yes"]),
    fr: new Set(["le","la","les","un","une","et","est","suis","tu","vous","je","nous","de","des","du","dans","pour","avec","ce","cette","bonjour","comment","que","qui","pas","oui"]),
    es: new Set(["el","la","los","las","un","una","y","es","soy","tu","usted","yo","nosotros","de","del","en","para","con","esto","esta","hola","como","que","no","si"]),
    de: new Set(["der","die","das","ein","eine","und","ist","bin","du","sie","ich","wir","von","im","in","fur","für","mit","dies","diese","hallo","wie","was","nicht","ja"]),
    it: new Set(["il","lo","la","gli","le","un","una","e","è","sono","tu","lei","io","noi","di","del","in","per","con","questo","questa","ciao","come","che","non","si"]),
    pt: new Set(["o","a","os","as","um","uma","e","é","sou","voce","você","eu","nos","nós","de","do","da","em","para","com","isso","esta","olá","ola","como","que","não","nao","sim"]),
    nl: new Set(["de","het","een","en","is","ben","jij","u","ik","wij","van","in","voor","met","dit","deze","hallo","hoe","wat","niet","ja"]),
    pl: new Set(["i","jest","to","ja","ty","my","wy","nie","tak","z","do","na","dla","czy","jak","co","dzień","dzien","cześć","czesc"]),
    tr: new Set(["ve","bir","bu","şu","su","ben","sen","biz","siz","de","da","için","icin","ile","merhaba","nasıl","nasil","ne","değil","degil","evet","hayır","hayir"]),
    id: new Set(["dan","yang","ini","itu","saya","aku","kamu","anda","kita","kami","di","ke","untuk","dengan","halo","bagaimana","apa","tidak","ya"]),
    vi: new Set(["và","la","là","tôi","toi","bạn","ban","chúng","chung","của","cua","trong","cho","với","voi","xin","chào","chao","thế","the","nào","nao","không","khong","có","co"]),
    ru: new Set(["и","в","не","на","я","ты","вы","мы","это","что","как","для","с","по","привет","да","нет","есть"]),
    uk: new Set(["і","в","не","на","я","ти","ви","ми","це","що","як","для","з","по","привіт","так","ні","є"]),
    bg: new Set(["и","в","не","на","аз","ти","вие","ние","това","как","за","с","по","здравей","да","има"]),
    ar: new Set(["من","في","على","هذا","هذه","هو","هي","و","لا","نعم","مرحبا","كيف","ما","مع","إلى","الى"]),
    fa: new Set(["من","در","این","آن","است","و","برای","با","سلام","چطور","نه","بله","به","که"]),
    ur: new Set(["میں","ہے","یہ","وہ","اور","کے","کی","کو","سے","سلام","کیا","نہیں","ہاں"]),
});

const LANGUAGE_HINT_WORDS: Readonly<Record<string, ReadonlySet<string>>> = Object.freeze({
    en: new Set(["hello"]), fr: new Set(["bonjour"]), es: new Set(["hola"]), de: new Set(["hallo"]),
    it: new Set(["ciao"]), pt: new Set(["olá"]), tr: new Set(["merhaba"]), id: new Set(["halo"]),
    ru: new Set(["привет"]), uk: new Set(["привіт"]), ar: new Set(["مرحبا"]), fa: new Set(["سلام"]), ur: new Set(["سلام"]),
});

// v0.8.15.43: Cantonese ("yue") and Shanghainese ("wuu") are no longer detected; like the
// Japanese dialects, they are spoken only when chosen explicitly as the chat's conversation language.

function distinctMarkers(text: string, markers: readonly string[]): number {
    return markers.filter((marker) => text.includes(marker)).length;
}

// Han-only text is shared by Japanese and Chinese (an address or a university name written in Han characters alone). It is treated as Chinese only
// when it also contains at least two different everyday Chinese function words / pronouns that Japanese
// kanji compounds do not use; otherwise detection returns null and the chat keeps its current language.
const CHINESE_EVIDENCE_MARKERS: readonly string[] = Object.freeze([
    "的", "了", "吗", "嗎", "呢", "吧", "很", "您", "们", "們", "这", "這", "没", "沒", "说", "說",
    "还", "還", "啊", "呀", "么", "麼", "你", "我", "她", "他", "是", "那", "个", "個",
]);
// Characters whose Traditional and Simplified forms differ (each list holds one side only).
const TRADITIONAL_ONLY: readonly string[] = Object.freeze([..."們這說個來時會麼嗎對還沒為與開關問題學國氣電話認識讓從寫讀聽見覺經長東車書買賣點樣種錯難歡謝請應該現發論討體"]);
const SIMPLIFIED_ONLY: readonly string[] = Object.freeze([..."们这说个来时会么吗对还没为与开关问题学国气电话认识让从写读听见觉经长东车书买卖点样种错难欢谢请应该现发论讨体"]);

/**
 * Han-only text: "zh-Hant" when the text is clearly Traditional, "zh" (Simplified / unspecified) when it is clearly
 * Chinese, and null when it could just as well be Japanese.
 */
function chineseVariety(text: string): ConversationLanguage | null {
    if (distinctMarkers(text, CHINESE_EVIDENCE_MARKERS) < 2) return null;
    const traditional = distinctMarkers(text, TRADITIONAL_ONLY);
    const simplified = distinctMarkers(text, SIMPLIFIED_ONLY);
    return traditional >= 2 && traditional > simplified ? "zh-Hant" : "zh";
}

const DIRECT_SCRIPTS: ReadonlyArray<readonly [string, string, number]> = Object.freeze([
    ["Greek", "el", 4], ["Hebrew", "he", 4], ["Devanagari", "hi", 4], ["Thai", "th", 4], ["Armenian", "hy", 4],
    ["Georgian", "ka", 4], ["Bengali", "bn", 4], ["Gujarati", "gu", 4], ["Gurmukhi", "pa", 4],
    ["Tamil", "ta", 4], ["Telugu", "te", 4], ["Kannada", "kn", 4], ["Malayalam", "ml", 4],
    ["Sinhala", "si", 4], ["Khmer", "km", 4], ["Myanmar", "my", 4], ["Lao", "lo", 4],
]);

/**
 * Conservative, dependency-free detector for auto mode.
 * It intentionally returns null rather than guessing when evidence is weak or a script is language-ambiguous.
 * Explicit BCP 47 chat settings remain authoritative for languages the detector cannot differentiate safely.
 */
export function inferConversationLanguage(input: string): ConversationLanguage | null {
    const text = cleanDetectionText(input);
    if (!text) return null;
    const cjk = eastAsianLanguage(text);
    if (cjk !== undefined) return cjk;
    return scriptLanguage(text) ?? vocabularyLanguage(text);
}

/**
 * R24/T54 (from inferConversationLanguage): Japanese by its kana, Korean by Hangul, Chinese by Han alone; null for Han that
 * could as well be Japanese; undefined when the text is none of them (the other detectors decide).
 */
function eastAsianLanguage(text: string): ConversationLanguage | null | undefined {
    const hiragana = countScript(text, "Hiragana"), katakana = countScript(text, "Katakana");
    const hangul = countScript(text, "Hangul"), han = countScript(text, "Han");
    if (hiragana + katakana >= 2 || (hiragana + katakana >= 1 && han >= 1)) return "ja";
    if (hangul >= 3) return "ko";
    if (han >= 4 && hiragana + katakana === 0 && hangul === 0) return chineseVariety(text);
    return undefined;
}

/** R24/T54 (from inferConversationLanguage): a language with a script of its own (DIRECT_SCRIPTS), enough of it; else null. */
function scriptLanguage(text: string): ConversationLanguage | null {
    for (const [script, language, minimum] of DIRECT_SCRIPTS) {
        if (countScript(text, script) >= minimum) return language;
    }
    return null;
}

/** R24/T54 (from inferConversationLanguage): the language whose common words the text uses most (a hint word counts 2), when it is clear. */
function vocabularyLanguage(text: string): ConversationLanguage | null {
    const words = text.toLocaleLowerCase("und").match(/\p{L}+/gu) ?? [];
    if (words.length === 0) return null;
    const scores = new Map<string, number>();
    for (const [language, vocabulary] of Object.entries(WORDS)) {
        let score = 0;
        const hintWords = LANGUAGE_HINT_WORDS[language];
        for (const word of words) {
            if (vocabulary.has(word)) score += hintWords?.has(word) ? 2 : 1;
        }
        if (score > 0) scores.set(language, score);
    }
    const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const top = ranked[0], second = ranked[1];
    if (!top) return null;
    if (top[1] < 2) return null;
    if (second && top[1] === second[1]) return null;
    return top[0];
}

function applyAutoDetection(record: StoredChatLanguage, detected: ConversationLanguage): boolean {
    if (record.mode === "explicit") return false;
    record.mode = "auto";
    if (!record.autoLanguage) {
        record.autoLanguage = detected;
        delete record.pendingLanguage; delete record.pendingCount;
        record.updatedAt = new Date().toISOString();
        return true;
    }
    if (record.autoLanguage === detected) {
        if (record.pendingLanguage || record.pendingCount) {
            delete record.pendingLanguage; delete record.pendingCount;
            record.updatedAt = new Date().toISOString();
            return true;
        }
        return false;
    }
    if (record.pendingLanguage === detected) record.pendingCount = (record.pendingCount ?? 0) + 1;
    else { record.pendingLanguage = detected; record.pendingCount = 1; }
    if ((record.pendingCount ?? 0) >= AUTO_SWITCH_CONFIRMATIONS) {
        record.autoLanguage = detected;
        delete record.pendingLanguage; delete record.pendingCount;
    }
    record.updatedAt = new Date().toISOString();
    return true;
}

/** The users' words of these chat.jsonl lines, in order (T54: out of recentUserTexts, which reads the tail of the file). */
function userTextsOf(lines: string[]): string[] {
    const values: string[] = [];
    for (const line of lines) {
        if (!line.trim()) continue;
        try {
            const item = JSON.parse(line) as { speakerId?: unknown; userId?: unknown; content?: unknown };
            if (typeof item.userId !== "string") continue; // v0.8.15.19 (B1): a USER message has a userId
            if (typeof item.content === "string" && item.content.trim()) values.push(item.content);
        } catch { /* Ignore incomplete/corrupt tail lines here; storage diagnostics handle the authoritative file. */ }
    }
    return values;
}

function recentUserTexts(chatId: ChatId): string[] {
    let fd: number | undefined;
    try {
        fd = openSync(chatJsonlPath(chatId), "r");
        const info = fstatSync(fd);
        if (info.size <= 0) return [];
        const length = Math.min(info.size, MAX_BOOTSTRAP_BYTES);
        const start = Math.max(0, info.size - length);
        const buffer = Buffer.alloc(length);
        readSync(fd, buffer, 0, length, start);
        const lines = buffer.toString("utf8").split("\n");
        if (start > 0) lines.shift();
        return userTextsOf(lines).slice(-8);
    } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return [];
        console.warn(`[ConversationLanguage] history bootstrap failed for ${chatId}: ${error instanceof Error ? error.message : String(error)}`);
        return [];
    } finally { if (fd !== undefined) closeSync(fd); }
}

function bootstrapAutoLanguage(chatId: ChatId, store: StoredLanguageFile, record: StoredChatLanguage): boolean {
    if (record.mode === "explicit" || record.autoLanguage) return false;
    let changed = false;
    for (const text of recentUserTexts(chatId)) {
        const detected = inferConversationLanguage(text);
        if (detected) changed = applyAutoDetection(record, detected) || changed;
    }
    if (changed) store.chats[chatId] = record;
    return changed;
}

function publicState(record: StoredChatLanguage | undefined): ConversationLanguageState {
    const mode: ConversationLanguageMode = record?.mode === "explicit" ? "explicit" : "auto";
    const explicitLanguage = record?.explicitLanguage ? canonicalizeConversationLanguage(record.explicitLanguage) : null;
    const autoLanguage = record?.autoLanguage ? canonicalizeConversationLanguage(record.autoLanguage) : null;
    if (mode === "explicit" && explicitLanguage) {
        return Object.freeze({ mode, explicitLanguage, autoLanguage, resolvedLanguage: explicitLanguage, source: "explicit" });
    }
    if (autoLanguage) {
        return Object.freeze({ mode: "auto", explicitLanguage, autoLanguage, resolvedLanguage: autoLanguage, source: "auto-sticky" });
    }
    return Object.freeze({ mode: "auto", explicitLanguage, autoLanguage, resolvedLanguage: fallbackConversationLanguage(), source: "fallback" });
}

type ConversationLanguageListener = (chatId: ChatId, state: ConversationLanguageState) => void;
let languageChangedListener: ConversationLanguageListener | null = null;

/** Akane Chat owns the per-chat conversation language; listeners forward changes to Independent Characters. */
export function setConversationLanguageChangedListener(listener: ConversationLanguageListener | null): void {
    languageChangedListener = listener;
}

function sameState(a: ConversationLanguageState, b: ConversationLanguageState): boolean {
    return a.mode === b.mode && a.explicitLanguage === b.explicitLanguage && a.autoLanguage === b.autoLanguage
        && a.resolvedLanguage === b.resolvedLanguage && a.source === b.source;
}

function notifyIfChanged(chatId: ChatId, before: ConversationLanguageState, after: ConversationLanguageState): void {
    if (sameState(before, after)) return;
    try { languageChangedListener?.(chatId, after); }
    catch (error) { console.warn(`[ConversationLanguage] change listener failed for ${chatId}: ${error instanceof Error ? error.message : String(error)}`); }
}

/**
 * v0.8.19.222 (multilingual review of 0.8.19.221, CL-02): the store as last read whole. A message's delivery to its Characters
 * reads the chat's language; when the file has become unreadable, the delivery goes on with the language last read (or the
 * fallback), and the file is left as it is for the person to see (the error is logged; nothing is written over it).
 */
let lastGoodStore: StoredLanguageFile | null = null;
let readFailureLogged = false;
function readStoreKept(): StoredLanguageFile | null {
    try {
        lastGoodStore = readStore();
        readFailureLogged = false;
        return lastGoodStore;
    } catch (error) {
        if (!readFailureLogged) console.error(`${error instanceof Error ? error.message : String(error)}; the chats' last known languages are used until it can be read`);
        readFailureLogged = true;
        return null;
    }
}
function stateFromStore(chatId: ChatId, store: StoredLanguageFile): ConversationLanguageState {
    const record: StoredChatLanguage = { ...(store.chats[chatId] ?? { mode: "auto" }) };
    if (bootstrapAutoLanguage(chatId, store, record)) writeStore(store);
    return publicState(store.chats[chatId] ?? record);
}
export function getConversationLanguageState(chatId: ChatId): ConversationLanguageState {
    const store = readStoreKept();
    return store ? stateFromStore(chatId, store) : publicState(lastGoodStore?.chats[chatId]);
}

/**
 * v0.8.15.9: the UI language changed. Chats that still use the fallback now resolve to the new language, so their
 * Characters are told through the change listener. Chats with an explicit or a detected language do not change.
 */
export function notifyConversationLanguageFallbackChanged(chatIds: Iterable<ChatId>): void {
    // v0.8.15.11: the store is read once. A chat with an explicit or a detected language is skipped without reading its
    // history; only a chat on the fallback is looked at (detected from its history, as when it is read), and a language
    // found that way is saved once at the end.
    const store = readStore();
    let detected = false;
    const fallbackChats: Array<[ChatId, ConversationLanguageState]> = [];
    for (const chatId of chatIds) {
        let state: ConversationLanguageState;
        try {
            if (publicState(store.chats[chatId]).source !== "fallback") continue;
            const record: StoredChatLanguage = { ...(store.chats[chatId] ?? { mode: "auto" }) };
            if (bootstrapAutoLanguage(chatId, store, record)) detected = true;
            state = publicState(store.chats[chatId] ?? record);
        } catch (error) { console.warn(`[ConversationLanguage] cannot read the language of ${chatId}: ${error instanceof Error ? error.message : String(error)}`); continue; }
        if (state.source === "fallback") fallbackChats.push([chatId, state]);
    }
    if (detected) {
        try { writeStore(store); }
        catch (error) { console.warn(`[ConversationLanguage] cannot save the detected languages: ${error instanceof Error ? error.message : String(error)}`); }
    }
    for (const [chatId, state] of fallbackChats) {
        try { languageChangedListener?.(chatId, state); }
        catch (error) { console.warn(`[ConversationLanguage] change listener failed for ${chatId}: ${error instanceof Error ? error.message : String(error)}`); }
    }
}

export function resolveConversationLanguage(chatId: ChatId): ConversationLanguage {
    return getConversationLanguageState(chatId).resolvedLanguage;
}

export function observeUserConversationLanguage(chatId: ChatId, text: string): ConversationLanguageState {
    const detected = inferConversationLanguage(text);
    const store = readStore();
    const before = publicState(store.chats[chatId]);
    const record: StoredChatLanguage = { ...(store.chats[chatId] ?? { mode: "auto" }) };
    if (detected && applyAutoDetection(record, detected)) {
        store.chats[chatId] = record;
        writeStore(store);
    }
    const after = publicState(store.chats[chatId] ?? record);
    notifyIfChanged(chatId, before, after);
    return after;
}

export function setConversationLanguagePreference(
    chatId: ChatId,
    input: { mode: ConversationLanguageMode; language?: unknown },
): ConversationLanguageState {
    if (input.mode !== "auto" && input.mode !== "explicit") throw new Error("conversation language mode must be auto or explicit.");
    const store = readStore();
    const before = publicState(store.chats[chatId]);
    const record: StoredChatLanguage = { ...(store.chats[chatId] ?? { mode: "auto" }) };
    record.mode = input.mode;
    if (input.mode === "explicit") record.explicitLanguage = canonicalizeConversationLanguage(input.language);
    delete record.pendingLanguage; delete record.pendingCount;
    record.updatedAt = new Date().toISOString();
    store.chats[chatId] = record;
    writeStore(store);
    const after = publicState(record);
    notifyIfChanged(chatId, before, after);
    return after;
}
