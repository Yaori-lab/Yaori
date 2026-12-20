import { mkdirSync, renameSync } from "node:fs";
import { storedJson, storedOneOf, storedShape } from "./stored-file.ts";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { ChatId } from "./types.ts";
import { writeFileDurableSync } from "./durable-file.ts";

export type ConversationLanguage = string;
export type ConversationLanguageMode = "auto" | "explicit";

// v0.8.15.9: for a chat, Akane Chat's fallback (its UI language) comes first; this value is used only when Akane Chat
// has not sent one, and for work that belongs to no chat.
export const DEFAULT_CONVERSATION_LANGUAGE: ConversationLanguage = "ja";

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
    /** v0.8.15.9: Akane Chat's fallback for this chat (its UI language), used while nothing is chosen or detected. */
    fallbackLanguage?: string;
    updatedAt?: string;
};

type StoredLanguageFile = {
    version: 1;
    chats: Record<string, StoredChatLanguage>;
};

const STORE_BASENAME = "conversation-languages.json";

function storePath(): string { return path.resolve("data/chats", STORE_BASENAME); }

function emptyStore(): StoredLanguageFile { return { version: 1, chats: {} }; }

/**
 * v0.8.22.23 (R10): the file as writeStore writes it, for the one entry: every record has its mode and when it was written;
 * the languages are there only when there is one. A record of any other shape is refused with the file's name (a mode that is
 * none, or a language that is no text, was taken as it was).
 */
const storedLanguages = storedShape<StoredLanguageFile>({ version: storedOneOf(1), chats: { "*": { mode: storedOneOf("auto", "explicit"), "explicitLanguage?": "string", "autoLanguage?": "string", "fallbackLanguage?": "string", updatedAt: "string" } } });
/** v0.8.15.19: an unreadable file is an error, not silently emptied. No file: no chat has a record yet. */
function storedLanguageFile(value: unknown): StoredLanguageFile {
    const file = storedLanguages(value);
    // v0.8.15.19: the language guessing was removed; a record that still has its fields is refused, not read.
    for (const [chatId, entry] of Object.entries(file.chats)) {
        if ("pendingLanguage" in entry || "pendingCount" in entry) throw new Error(`chat ${chatId} still has pendingLanguage / pendingCount (removed in v0.8.15.19)`);
        if (entry.mode === "explicit" && entry.explicitLanguage === undefined) throw new Error(`"chats.${chatId}.explicitLanguage" is not there (its mode is explicit)`);
    }
    return file;
}
function readStore(): StoredLanguageFile {
    const parsed = storedJson(storePath(), storedLanguageFile);
    return parsed === null ? emptyStore() : { version: 1, chats: { ...parsed.chats } };
}

function writeStore(store: StoredLanguageFile): void {
    const target = storePath();
    mkdirSync(path.dirname(target), { recursive: true });
    const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;
    writeFileDurableSync(temporary, `${JSON.stringify(store, null, 2)}\n`, "utf8");
    renameSync(temporary, target);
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

// v0.8.15.19 (B21): the Character does not guess a chat's language (not from its history, not from the messages it
// reads); Akane Chat's state decides it (applyCanonicalConversationLanguage).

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
    return Object.freeze({ mode: "auto", explicitLanguage, autoLanguage, resolvedLanguage: storedFallbackLanguage(record), source: "fallback" });
}

/** v0.8.15.9: the fallback Akane Chat sent; DEFAULT_CONVERSATION_LANGUAGE only when Akane Chat has not sent one. */
function storedFallbackLanguage(record: StoredChatLanguage | undefined): ConversationLanguage {
    if (!record?.fallbackLanguage) return DEFAULT_CONVERSATION_LANGUAGE;
    return canonicalizeConversationLanguage(record.fallbackLanguage); // v0.8.15.19: an invalid stored value is an error
}

export function getConversationLanguageState(chatId: ChatId): ConversationLanguageState {
    return publicState(readStore().chats[chatId]);
}

export function resolveConversationLanguage(chatId: ChatId): ConversationLanguage {
    return getConversationLanguageState(chatId).resolvedLanguage;
}

/** What Akane Chat sent for a chat, checked (the languages canonical). */
type LanguageInput = { mode: ConversationLanguageMode; explicitLanguage: string | null; autoLanguage: string | null; fallbackLanguage: string | null };
/** v0.8.22.39 (out of applyCanonicalConversationLanguage): the value Akane Chat sent as a language state; one that is not throws the reason. */
function languageInput(value: unknown): LanguageInput {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("must be an object");
    const input = value as Record<string, unknown>;
    if (input.mode !== "auto" && input.mode !== "explicit") throw new Error("mode must be auto or explicit");
    const explicitLanguage = input.explicitLanguage == null ? null : canonicalizeConversationLanguage(input.explicitLanguage);
    const autoLanguage = input.autoLanguage == null ? null : canonicalizeConversationLanguage(input.autoLanguage);
    if (input.mode === "explicit" && !explicitLanguage) throw new Error("explicit mode requires explicitLanguage");
    // v0.8.15.9: while Akane Chat resolves the chat to its fallback (its UI language), that language is kept too;
    // other states keep the fallback stored before.
    return { mode: input.mode, explicitLanguage, autoLanguage, fallbackLanguage: input.source === "fallback" ? canonicalizeConversationLanguage(input.resolvedLanguage) : null };
}
/** The record written for a chat: what was sent, with the fallback stored before when none was sent. */
function languageRecord(input: LanguageInput, previous: StoredChatLanguage): StoredChatLanguage {
    const fallbackLanguage = input.fallbackLanguage ?? previous.fallbackLanguage ?? null;
    return {
        mode: input.mode,
        ...(input.explicitLanguage ? { explicitLanguage: input.explicitLanguage } : {}),
        ...(input.autoLanguage ? { autoLanguage: input.autoLanguage } : {}),
        ...(fallbackLanguage ? { fallbackLanguage } : {}),
        updatedAt: new Date().toISOString(),
    };
}
/** Whether two records say the same state (when they were written apart). */
function sameLanguageRecord(a: StoredChatLanguage, b: StoredChatLanguage): boolean {
    const parts = (record: StoredChatLanguage) => [record.mode, record.explicitLanguage ?? null, record.autoLanguage ?? null, record.fallbackLanguage ?? null];
    return parts(a).every((part, at) => part === parts(b)[at]);
}

/**
 * Apply Akane Chat's per-chat language selection (carried on bootstrap, chat.sync and message.committed).
 * Akane Chat owns the user's choice (auto or an explicit language); the Character follows it so its output
 * language and retrieval wording match what the user selected. Returns false when nothing changed.
 * Invalid input is reported and ignored: a bad language value must never block conversation delivery.
 * v0.8.22.39 (R10): only what was sent is "invalid input". The Character's own record of the languages
 * (data/chats/conversation-languages.json) that cannot be read is an error of stored data and goes to the caller (it was
 * caught with the input's errors, and said as an ignored value of Akane Chat's).
 */
export function applyCanonicalConversationLanguage(chatId: ChatId, value: unknown): boolean {
    if (value === undefined) return false;
    let input: LanguageInput;
    try { input = languageInput(value); }
    catch (error) {
        console.warn(`[ConversationLanguage] ignored invalid Akane Chat language state for ${chatId}: ${error instanceof Error ? error.message : String(error)}`);
        return false;
    }
    const store = readStore();
    const previous = store.chats[chatId] ?? {};
    const next = languageRecord(input, previous);
    if (sameLanguageRecord(previous, next)) return false;
    store.chats[chatId] = next;
    writeStore(store);
    return true;
}
