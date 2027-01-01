import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename } from "node:fs/promises";
import { storedCount, storedJson, storedOneOf, storedShape } from "./stored-file.ts";
import { urlHasQueryOrFragment } from "./models-file.ts"; // v0.8.22.63: "?" or "#" with nothing after it too
import { storedRegistryOf, type RegisteredCharacter } from "./registration-shape.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { CHATS, reloadChats } from "./chats.ts";
import { recordDeclaredProducer, registeredCharacterProducers } from "./producer-users.ts";
import { answerInvitation, ChatCreateError, type GroupConfig, createGroupByCharacter, getActiveUserProfile, getGroupConfigs, getMermaidDiagrams, getUiTimeZone, getUserProfile, getUsersConfig, groupFilesChangedOnDisk, markInvitationDelivered, markOpeningDelivered } from "./config.ts";
import { chatTimeZone } from "./chat-time-zone.ts"; // v0.8.18.0: each chat's time zone
import { chatSchedules } from "./chat-schedule-runtime.ts";
import { chatLorebooks } from "./chat-lorebook-runtime.ts";
import { ScheduleError } from "./chat-schedule.ts";
import { loadAttachmentBinary, loadAttachmentRefs, storeAttachment, AttachmentChatError } from "./attachments.ts";
import { appendIndependentCharacterMessage, chatDigest, findStoredGeneration, findStoredMessage, isUserMessage, loadMessages, storedHistory, type StoredHistory } from "./storage.ts";
import { stripPngMetadata } from "./user-card.ts";
import { getConversationLanguageState } from "./conversation-language.ts";
import { detailedDiagnostic } from "./detailed-diagnostics.ts";
import { remindersForEntry, SCHEDULE_REMINDER_LEAD_MS } from "./schedule-reminders.ts";
import type { AttachmentRef, ChatDefinition, StoredMessage } from "./types.ts";
import type { TellerRecordFile } from "./error-notices.ts"; // T294
import { CyberizationRequestError, cyberizationRequests } from "./cyberization-requests.ts";
import { writeFileDurable } from "./durable-file.ts";
import { requestCharacter } from "./management-request.ts"; // v0.8.19.179
import { unlimitedFetch } from "./image-generation.ts"; // v0.8.19.180: the outbox stream stays open (Node's fetch ends one that is silent for 300 s)
import { ISSUE_REPORT_FILE, ISSUE_REPORT_MIME, keptPost, type PublicReportFacts } from "./public-report.ts"; // 0.9.7 (T212), T53
import { installRootFrom } from "./install-layout.ts";
import os from "node:os";
import { ATTACHMENT_REF_ERROR_CODES, type AttachmentRefErrorCode } from "./attachment-ref.ts";
import { CHAT_INDEX_ERROR_CODES, type ChatIndexErrorCode } from "./chat-index.ts";
import { listedCodeOf, refusal } from "./interface-error-code.ts";
import { readBody } from "./request-body.ts"; // v0.8.23.3.1 (T102): the one reader (the public avatar's 14,000,000 bytes are judged after it, by storeIndependentCharacterPublicAvatar)

export const YAORI_INDEPENDENT_CHARACTER_PROTOCOL = "yaori-independent-character/1";
const CONFIG_FILE = path.resolve("config/independent-characters.json");
const STATE_FILE = path.resolve("data/independent-character-interface/state.json");
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/u;
const EVENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
/** v0.8.19.73: the one limit of a Character's picture (IC character-picture.ts MAX_CHARACTER_PICTURE_BYTES), was 20 MiB. */
const MAX_PUBLIC_AVATAR_BYTES = 14_000_000;
const PUBLIC_CHARACTER_DIR = path.resolve("public/characters");
const REQUEST_TIMEOUT_MS = 3_000;
const MANAGEMENT_TIMEOUT_MS = 120_000;
/**
 * v0.8.15.177 (the test picture was reported as failed while the local image server was still drawing it): the test picture waits as long as an image model may take (models.json imageModels
 * timeoutSeconds, at most 1,800 s; models-file.ts) plus a margin, not the 120 s of the other management requests.
 */
export const IMAGE_TEST_TIMEOUT_MS = 2_147_483_000; // v0.8.19.63 (no 30-minute limit): the timers' longest (the image model's own timeoutSeconds ends the picture)
/** The wait of one management request: the test picture's own, every other request 120 s. */
/** v0.8.19.107: a trial reply of [Compare AI models] waits as long as the slowest AI model may write (a local LLM) */
const TRIAL_REPLY_TIMEOUT_MS = 30 * 60_000;
const MANAGEMENT_TIMEOUTS: Readonly<Record<string, number>> = { "image-model/test": IMAGE_TEST_TIMEOUT_MS, "trial-reply": TRIAL_REPLY_TIMEOUT_MS };
export function managementTimeoutMs(subpath: string): number { return MANAGEMENT_TIMEOUTS[subpath] ?? MANAGEMENT_TIMEOUT_MS; }
const POLL_MS = 3_000;
const RECONNECT_MS = 2_000;
const MAX_PROCESSED = 20_000;
const MAX_REMINDER_RECEIPTS = 20_000;
const MESSAGE_DELIVERY_RETRY_MS = 2_000;
/**
 * The Character's management paths Akane Chat forwards (manageCharacter). v0.8.15.112: `model-details` added — the
 * Character editor's [Detailed settings] (v0.8.15.77) was accepted by server.ts but refused here ("Unknown character management
 * endpoint."). A test checks that every path server.ts accepts is in this set.
 */
// v0.8.15.121: venues, venues/misskey, venues/misskey/connect, venues/misskey/check (the editor's [Social networks and boards]; the
// Character keeps them). v0.8.15.125: embedding, embedding/check (the Embedding model in the editor's [Detailed settings]).
export const CHARACTER_MANAGEMENT_SUBPATHS: ReadonlySet<string> = new Set(["character", "character/description", "character/image", "character/card.png", "models", "model-details", "default-model" /* v0.8.22.51 */, "api-keys", "api-key", "cognition", "venues", "venues/misskey", "venues/misskey/connect", "venues/misskey/check", "embedding", "embedding/check", "image-models", "image-models/check" /* v0.8.15.174 */, "image-model", "image-model/test" /* v0.8.15.176 */, "card-budget", "trial-reply" /* v0.8.19.107 */, "deliberation" /* v0.8.19.115 */, "speech/stop-wait" /* T346 */]);
/** v0.8.15.121: the subpaths asked with POST (and only with POST): connecting or disconnecting a venue, and checking its settings. */
// v0.8.15.156: card-budget (the card's size for an AI model; nothing is written) is POST only too.
// v0.8.15.176: image-model/test (one test picture; nothing is written) is POST only too.
// v0.8.19.107: trial-reply ([Compare AI models]: one reply with another AI model; nothing is written) is POST only too.
const POST_ONLY_SUBPATHS: ReadonlySet<string> = new Set(["card-budget", "trial-reply", "speech/stop-wait" /* T346: its wait for a limit of the AI service ended */]);
export const characterManagementPostOnly = (subpath: string): boolean => /\/(?:connect|check|test)$/u.test(subpath) || POST_ONLY_SUBPATHS.has(subpath);
/** v0.8.15.41: the due schedule reminders are looked for every 60 seconds, one scan at a time. */
const REMINDER_SCAN_MS = 60_000;

type IndependentCharacterFileEntry = { instanceId: string; baseUrl: string; tokenEnv: string; producerUserId?: string };
type IndependentCharacterFile = { version: 1; instances: IndependentCharacterFileEntry[] };
type IndependentCharacterInfo = {
    protocol: string;
    characterVersion: string;
    instanceId: string;
    state: string;
    presence?: unknown;
    venues?: unknown;
    character: { id: string; name: string; avatarRevision: string; model?: unknown; activeContextHover?: unknown; showInnerTalk?: unknown; birthDate?: unknown; producer?: unknown };
    capabilities: string[];
};
/** The Character's current conversation model as it reports it in /info. Display only. */
type ReportedModel = { id: string; label: string; reasoningEffort?: string };
/** The model chosen for a Character; `answeredBy` (T347): the one that answers in its place, because the API key has no free use of it. */
export type IndependentCharacterModelInfo = ReportedModel & { answeredBy?: ReportedModel };
type IndependentCharacterStatus = IndependentCharacterFileEntry & {
    configured: boolean;
    connected: boolean;
    state: string;
    characterVersion?: string;
    characterId?: string;
    characterName?: string;
    avatarRevision?: string;
    model?: IndependentCharacterModelInfo;
    /** v0.8.11.3: the Character's own card setting as it reports it in /info; Akane Chat shows the avatar hover only when true. */
    activeContextHover: boolean;
    /** v0.8.19.122 (per Character): its cognition.showInnerTalk as it reports it in /info; the inner talk is shown under its replies only when true. */
    showInnerTalk?: boolean;
    /** The Character's own birth date as it reports it in /info (kept while Akane Chat runs, also when it goes offline). */
    birthDate?: string;
    /** T301: what the Character last reported it is doing in /info (the dot on its icon; read only while it is connected). */
    presence?: CharacterPresence;
    /** T339: the social networks and boards the Character last reported in /info it is connected to (the number on its icon; read only while it is connected). */
    venues?: string[];
    capabilities: string[];
    lastError?: string;
    lastSeenAt?: string;
    lastDeliveryError?: string;
    lastDeliveryFailureAt?: string;
    pendingMessageDeliveries?: number;
};
type IndependentCharacterEventEnvelope = {
    protocol: typeof YAORI_INDEPENDENT_CHARACTER_PROTOCOL;
    eventId: string;
    type: string;
    occurredAt: string;
    instanceId: string;
    chatId?: string;
    turnId?: string;
    correlationId?: string;
    payload: Record<string, unknown>;
};
type DurableReceipt = { instanceId: string; eventId: string; type: string; processedAt: string };
type PendingMessageDelivery = {
    instanceId: string;
    chatId: string;
    messageId: string;
    queuedAt: string;
    attempts: number;
    retryable: boolean;
    lastAttemptAt?: string;
    lastError?: string;
};
type InterfaceState = { schemaVersion: 1; processed: DurableReceipt[]; reminderDeliveries: string[]; pendingMessageDeliveries: PendingMessageDelivery[] };
type EventDeliveryResult = { ok: boolean; retryable: boolean; error?: string; status?: number };
type IndependentCharacterAuth = { entry: IndependentCharacterFileEntry; token: string };
type IndependentCharacterHooks = {
    onSpeechFrame?: (instanceId: string, type: string, envelope: IndependentCharacterEventEnvelope) => void;
    /** v0.8.10.9.1: the Character's event stream ended (stopped, restarted or unreachable). */
    onOutboxClosed?: (instanceId: string) => void;
    onAvatarUpdated?: (instanceId: string, avatarRevision: string) => void | Promise<void>;
    /** v0.8.13.59: a Character declared a new producer (who sees its individual chat changed). */
    onProducerDeclared?: (instanceId: string) => void;
    onMessageCommitted?: (message: StoredMessage) => void;
    /** A Character's connection, name or reported model changed (display only: the chat header follows it). */
    onDisplayStatusChanged?: (instanceId: string) => void;
    /** v0.8.22.2: after each scan of the due reminders: Yaori's new errors are made known to the Concierge or the Butler (error-notices.ts; it says its own failures). */
    tellErrors?: () => Promise<void>;
    /** T294: the record of Yaori's errors for a Concierge or a Butler (error-notices.ts tellerRecordFile); null for any other Character. */
    errorRecord?: (instanceId: string) => TellerRecordFile | null;
    /** A Character answered an invitation (its own decision); the group changed. */
    onInvitationAnswered?: (chatId: string, instanceId: string, accept: boolean, reason: string) => void;
    /** A Character created a chat (chat.create.request); its invitations are on their way. */
    onChatCreated?: (chatId: string, instanceId: string, title: string, inviteeIds: readonly string[]) => void;
    /** v0.8.13.2: a Character asked to go to the hospital for its cyberization; its 1:1 chat shows the question. */
    onCyberizationRequested?: (chatId: string, instanceId: string, requestId: string) => void;
};

/**
 * T336: the codes of the errors Akane Chat answers a Character with (/api/independent-character/v1/). This list is the only one: an
 * error body takes a code of it, and a code that is not here does not compile. The codes of the attachment reference, of the chat
 * index and of an attachment of another chat are their own files'.
 */
const OWN_INTERFACE_ERROR_CODES = [
    "unsupported_protocol", "authentication_required", "invalid_token", "malformed_request", "history_cursor_invalid", "too_many_after_ids",
    "history_after_id_unknown", "payload_too_large", "route_not_found", "method_not_allowed", "chat_not_found", "not_participant",
    "invalid_content_type", "unsupported_attachment", "invalid_file_name", "not_png", "not_utf8", "empty_report", "not_yaori_github",
    "attachment_not_referenced", "no_error_record", "internal_error",
] as const;
type InterfaceErrorCode = (typeof OWN_INTERFACE_ERROR_CODES)[number] | AttachmentRefErrorCode | ChatIndexErrorCode | AttachmentChatError["code"];
const INTERFACE_ERROR_CODES: ReadonlySet<string> = new Set([...OWN_INTERFACE_ERROR_CODES, ...ATTACHMENT_REF_ERROR_CODES, ...CHAT_INDEX_ERROR_CODES, "attachment_other_chat" satisfies AttachmentChatError["code"]]);
function errorBody(code: InterfaceErrorCode, message: string, retryable: boolean) { return { error: { code, message, retryable } }; }
/** A refusal of a Character's request, with a code of the list. */
const interfaceError = (message: string, at: { status: number; code: InterfaceErrorCode }): Error => refusal<InterfaceErrorCode>(message, at);
/** The code of the body that answers a failed request: the error's own when it is of the list; "internal_error" for another code, "malformed_request" for none. */
const interfaceCodeOf = (error: unknown): InterfaceErrorCode => listedCodeOf<InterfaceErrorCode>(error, INTERFACE_ERROR_CODES);
function json(res: ServerResponse, status: number, value: unknown): void {
    const body = JSON.stringify(value);
    res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "content-length": Buffer.byteLength(body) });
    res.end(body);
}
function safeEqual(expected: string, actual: string): boolean {
    const a = Buffer.from(expected, "utf8"), b = Buffer.from(actual, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
}
// v0.8.18.0: `banned` holds the BANned Characters' registrations (character-lifecycle.ts); they are not connected.
const REGISTRY_FIELDS: Readonly<Record<string, true>> = { version: true, instances: true, banned: true };
const REGISTRY_ENTRY_FIELDS: Readonly<Record<string, true>> = { instanceId: true, baseUrl: true, tokenEnv: true, producerUserId: true, alwaysOn: true }; // v0.8.19.158: alwaysOn (the Launcher reads it)
function assertRegistryFields(value: unknown, fields: Readonly<Record<string, true>>, location: string): asserts value is Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${location}: must be an object.`);
    for (const key of Object.keys(value)) {
        if (!Object.hasOwn(fields, key)) throw new Error(`${location}: unknown field '${key}'.`);
    }
}
/** The address of a registered Character as it is kept: http on this computer, without a trailing slash. */
function loopbackBaseUrl(item: RegisteredCharacter): string {
    const url = new URL(item.baseUrl);
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.username || url.password || urlHasQueryOrFragment(item.baseUrl)) throw new Error(`Independent Character ${item.instanceId} baseUrl must be loopback http://127.0.0.1:<port>.`);
    url.pathname = url.pathname.replace(/\/+$/u, "");
    return url.toString().replace(/\/$/u, "");
}
/** The rules of one registered Character's values: its ID, the name of its token, its producer. */
function checkRegisteredValues(item: RegisteredCharacter): void {
    if (!SAFE_ID.test(item.instanceId)) throw new Error("Independent Character instance IDs must be unique and match [A-Za-z0-9_-]{1,80}.");
    // v0.8.19.185 (a static analysis: an ID of 59-64 letters made a name over 80, and Akane Chat could no longer start): long enough for any ID (80) and YAORI_CHARACTER_ … _TOKEN
    if (!/^[A-Z][A-Z0-9_]{1,119}$/u.test(item.tokenEnv)) throw new Error(`Independent Character ${item.instanceId} tokenEnv is invalid.`);
    // v0.8.13.59: the producer the Character declared (registration information; the original is the Character's).
    if (item.producerUserId !== undefined && !SAFE_ID.test(item.producerUserId)) throw new Error(`Independent Character ${item.instanceId} producerUserId is invalid.`);
}
/**
 * The registry ships with the package (instances: []); a missing file is a startup error, never an implicit empty registry.
 * v0.8.22.5 (R10, R13): its shape is the registration's one description (registration-shape.ts: every entry, `alwaysOn`
 * and the entries of `banned` too, which this did not look at); here are the fields nobody knows and the rules of the values.
 */
export function independentCharacterFile(): IndependentCharacterFile {
    const raw = storedRegistryOf(CONFIG_FILE);
    assertRegistryFields(raw, REGISTRY_FIELDS, "config/independent-characters.json");
    const seen = new Set<string>();
    const ports = new Set<string>();
    const instances = raw.instances.map((item, index) => {
        assertRegistryFields(item, REGISTRY_ENTRY_FIELDS, `config/independent-characters.json instances[${index}]`);
        checkRegisteredValues(item);
        if (seen.has(item.instanceId)) throw new Error("Independent Character instance IDs must be unique and match [A-Za-z0-9_-]{1,80}.");
        const baseUrl = loopbackBaseUrl(item);
        if (ports.has(baseUrl)) throw new Error(`Independent Character endpoint ${baseUrl} is configured more than once.`);
        seen.add(item.instanceId); ports.add(baseUrl);
        return { instanceId: item.instanceId, baseUrl, tokenEnv: item.tokenEnv, ...(item.producerUserId ? { producerUserId: item.producerUserId } : {}) };
    });
    return { version: 1, instances };
}
function tokenFor(entry: IndependentCharacterFileEntry): string {
    const value = process.env[entry.tokenEnv] ?? "";
    if (Buffer.byteLength(value, "utf8") < 32) throw new Error(`${entry.tokenEnv} must contain at least 32 bytes of secret token material.`);
    return value;
}
/**
 * v0.8.15.113 (E110-03 of the review of v0.8.15.110): what paging needs of a chat's history — how many messages,
 * the ID at a position, the position of an ID. The history endpoints give the record's index (storedHistory), so a page
 * reads only its own lines; an array is accepted as well (the same answers).
 */
type HistoryPositions = Pick<StoredHistory, "total" | "idAt" | "positionOf">;
function historyPositions(history: readonly StoredMessage[] | HistoryPositions): HistoryPositions {
    if (!Array.isArray(history)) return history as HistoryPositions;
    const messages = history as readonly StoredMessage[];
    let positions: Map<string, number> | undefined;
    return {
        total: messages.length,
        idAt: (position) => messages[position]?.id,
        positionOf: (id) => (positions ??= new Map(messages.map((message, index) => [message.id, index]))).get(id),
    };
}
function canonicalMessageCursor(history: readonly StoredMessage[] | HistoryPositions, count?: number): string | null {
    const view = historyPositions(history); const n = count ?? view.total;
    if (n <= 0) return null;
    const id = view.idAt(n - 1);
    if (id === undefined) throw new Error("History cursor index is invalid.");
    return Buffer.from(JSON.stringify({ v: 1, n, id }), "utf8").toString("base64url");
}
export function decodeHistoryCursor(cursor: string | null | undefined, history: readonly StoredMessage[] | HistoryPositions): number {
    if (!cursor) return 0;
    const view = historyPositions(history);
    try {
        const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as { v?: unknown; n?: unknown; id?: unknown };
        if (parsed.v !== 1 || !Number.isSafeInteger(parsed.n) || Number(parsed.n) < 0 || Number(parsed.n) > view.total || typeof parsed.id !== "string") throw new Error();
        const n = Number(parsed.n);
        if (n === 0 || view.idAt(n - 1) !== parsed.id) throw new Error();
        return n;
    } catch { throw interfaceError("History cursor is invalid or no longer matches canonical history.", { status: 409, code: "history_cursor_invalid" }); }
}
/**
 * v0.8.13.58: the position after the message with this ID (the Character's latest remembered message). v0.8.13.59: the
 * Character may name several (newest first, at most 50); the first one this chat has decides.
 */
export const MAX_HISTORY_AFTER_IDS = 50;
export function historyStartAfterIds(afterIds: readonly string[], history: readonly StoredMessage[] | HistoryPositions): number {
    if (afterIds.length > MAX_HISTORY_AFTER_IDS) throw interfaceError(`At most ${MAX_HISTORY_AFTER_IDS} afterId.`, { status: 400, code: "too_many_after_ids" });
    const view = historyPositions(history);
    for (const afterId of afterIds) {
        const index = afterId ? view.positionOf(afterId) : undefined;
        if (index !== undefined) return index + 1;
    }
    throw interfaceError("No afterId is a message of this chat.", { status: 409, code: "history_after_id_unknown" });
}
function parseSseFrame(frame: string): { sequence: number; envelope: IndependentCharacterEventEnvelope } | null {
    let id = "", data = "", event = "";
    for (const line of frame.split(/\r?\n/u)) {
        if (line.startsWith("id:")) id = line.slice(3).trim();
        else if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (event && event !== "independent-character-event") return null;
    const sequence = Number(id);
    if (!Number.isSafeInteger(sequence) || sequence < 0 || !data) return null;
    const envelope = JSON.parse(data) as IndependentCharacterEventEnvelope;
    return { sequence, envelope };
}
export async function storeIndependentCharacterPublicAvatar(instanceId: string, source: Buffer, directory = PUBLIC_CHARACTER_DIR): Promise<{ avatarRevision: string; bytes: Buffer; filePath: string }> {
    if (!SAFE_ID.test(instanceId)) throw new Error("Independent Character instanceId is invalid for public avatar storage.");
    const bytes = stripPngMetadata(source);
    if (bytes.length > MAX_PUBLIC_AVATAR_BYTES) throw interfaceError(`Public avatar exceeds ${MAX_PUBLIC_AVATAR_BYTES} bytes after sanitization.`, { status: 413, code: "payload_too_large" });
    const avatarRevision = `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
    await mkdir(directory, { recursive: true });
    const filePath = path.join(directory, `${instanceId}.png`);
    const temp = `${filePath}.${randomUUID()}.tmp`;
    await writeFileDurable(temp, bytes, { mode: 0o644 });
    await rename(temp, filePath);
    return { avatarRevision, bytes, filePath };
}
// Restore only the sanitized public derivative owned by Chat. The Character Card
// and private metadata remain exclusively inside the Independent Character.
export async function storedIndependentCharacterPublicAvatarRevision(instanceId: string, directory = PUBLIC_CHARACTER_DIR): Promise<string | null> {
    if (!SAFE_ID.test(instanceId)) throw new Error("Independent Character instanceId is invalid for public avatar storage.");
    let bytes: Buffer;
    try { bytes = await readFile(path.join(directory, `${instanceId}.png`)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
    if (bytes.length > MAX_PUBLIC_AVATAR_BYTES || !stripPngMetadata(bytes).equals(bytes)) throw new Error("Stored public avatar is not a sanitized PNG.");
    return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}
/** Accept only the plain display fields of the reported model; anything else is ignored, never an error. */
export function reportedModelInfo(value: unknown): IndependentCharacterModelInfo | undefined {
    const model = reportedModel(value), answeredBy = model && reportedModel((value as { answeredBy?: unknown }).answeredBy);
    return model && { ...model, ...(answeredBy ? { answeredBy } : {}) };
}
function reportedModel(value: unknown): ReportedModel | undefined {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const raw = value as Record<string, unknown>;
    const text = (item: unknown) => typeof item === "string" && item.trim() ? item.trim().slice(0, 120) : undefined;
    const id = text(raw.id); if (!id) return undefined;
    const effort = text(raw.reasoningEffort);
    return { id, label: text(raw.label) ?? id, ...(effort ? { reasoningEffort: effort } : {}) };
}
/** 0.9.7 (T212): the OS user's name ("" where the OS has none for this process: os.userInfo throws). */
function osUserName(): string { try { return os.userInfo().username; } catch { return ""; } }
/** 0.9.7 (T212): what is taken out of a report of this chat: the installation's and the home's folders, the names, the USERs' words. */
async function publicReportFacts(chatId: string, characterNames: readonly string[]): Promise<PublicReportFacts> {
    const messages = await loadMessages(chatId);
    const home = os.homedir();
    return {
        folders: [{ path: installRootFrom(), as: "<Yaori>" }, ...(home ? [{ path: home, as: "<home>" }] : [])],
        names: [osUserName(), ...characterNames, ...getUsersConfig().users.map((user) => user.name), ...messages.map((message) => message.speakerName ?? "")],
        userTexts: messages.filter(isUserMessage).map((message) => message.content),
    };
}
type ParticipantDisplay = { connected: boolean; characterName?: string; model?: IndependentCharacterModelInfo };

/** One chat-header entry per participant (shown as "name: model / Thinking effort"). */
export type ChatModelEntry = { characterId: string; characterName: string; connected: boolean; model: string | null; thinking: string | null; /** T347: the name of the model chosen for the Character, when `model` answers in its place */ inPlaceOf?: string };

/**
 * The models shown under the chat title, as each Character reports them (display only; Akane Chat never chooses them).
 * A Character that is not connected keeps its name but shows no model.
 */
export function chatModelEntries(participantIds: readonly string[], history: readonly StoredMessage[], display: (instanceId: string) => ParticipantDisplay): ChatModelEntry[] {
    return participantIds.map((characterId) => {
        const current = display(characterId);
        // Not connected since Akane Chat started: the name it last spoke under. v0.8.15.88 (the review's inefficiency
        // finding 3): looked for only when the current name is not known, from the end, without copying the history.
        let spokenName: string | undefined;
        if (current.characterName == null) {
            for (let index = history.length - 1; index >= 0; index -= 1) {
                const item = history[index]!;
                if (item.speakerId === characterId && typeof item.speakerName === "string" && item.speakerName.trim()) { spokenName = item.speakerName.trim(); break; }
            }
        }
        const characterName = current.characterName ?? spokenName ?? characterId;
        return { characterId, characterName, connected: current.connected, ...shownModel(current.connected ? current.model : undefined) };
    });
}
/** A model as a chat's entry says it: the one that answers (none: null; T347: `inPlaceOf` only when that is not the chosen one). */
function shownModel(model: IndependentCharacterModelInfo | undefined): Pick<ChatModelEntry, "model" | "thinking" | "inPlaceOf"> {
    const answers = model?.answeredBy ?? model;
    return { model: answers?.label ?? null, thinking: answers?.reasoningEffort ?? null, ...(model?.answeredBy ? { inPlaceOf: model.label } : {}) };
}
/** The fields of a speech.commit.request as they came (a missing or other-typed one is empty). */
function speechCommitFields(envelope: IndependentCharacterEventEnvelope): { chatId: string; p: Record<string, unknown>; generationId: string; speakerId: string; content: string } {
    const chatId = envelope.chatId ?? "", p = object(envelope.payload, "speech.commit.request payload");
    const generationId = typeof p.generationId === "string" ? p.generationId : "";
    const speakerId = typeof p.speakerId === "string" ? p.speakerId : "";
    const content = typeof p.content === "string" ? p.content : ""; // v0.8.22.108 (T87): of any length (was refused past 256 KiB)
    return { chatId, p, generationId, speakerId, content };
}
function object(value: unknown, label: string): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object.`);
    return value as Record<string, unknown>;
}
/** v0.8.22.59 (from processInvitationResponse, R24): "invalid_response" when the answer to an invitation is not of its shape. */
function invitationAnswerProblem(p: Record<string, unknown>, chatId: string, invitedAt: string | undefined): string | null {
    return typeof p.accept !== "boolean" || p.chatId !== undefined && p.chatId !== chatId || !chatId || p.invitedAt !== undefined && !invitedAt ? "invalid_response" : null;
}
/** v0.8.22.59 (from processInvitationResponse, R24): the answer recorded; "no_pending_invitation" when there is none to answer. */
function recordedInvitationAnswer(chatId: string, entry: IndependentCharacterFileEntry, accept: boolean, invitedAt: string | undefined): string | null {
    try { answerInvitation(chatId, entry.instanceId, accept, invitedAt); return null; }
    catch (error) { if ((error as { code?: string }).code === "no_pending_invitation") return "no_pending_invitation"; throw error; }
}
/** One event ID per invitation (a re-invitation is a new one), so a Character that already has it ignores a repeat. */
function invitationDeliveryEventId(instanceId: string, chatId: string, invitedAt: string): string { return canonicalMessageDeliveryEventId(instanceId, `invitation\0${chatId}\0${invitedAt}`); }
export function canonicalMessageDeliveryEventId(instanceId: string, messageId: string): string {
    const bytes = createHash("sha256").update(`${instanceId}\0${messageId}`, "utf8").digest().subarray(0, 16);
    bytes[6] = (bytes[6]! & 0x0f) | 0x50;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = bytes.toString("hex");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function initialState(): InterfaceState { return { schemaVersion: 1, processed: [], reminderDeliveries: [], pendingMessageDeliveries: [] }; }
/**
 * v0.8.15.19 (B15, no silent default): the state as atomicState writes it; anything else is an error naming the file.
 * v0.8.22.6 (R10): said as a description for the entry, every part looked at (the receipts and the reminders delivered were
 * handed on as they were, and a delivery's `retryable`, `lastAttemptAt` and `lastError` of another type were passed over).
 */
const storedInterfaceState = storedShape<InterfaceState>({
    schemaVersion: storedOneOf(1), processed: [{ instanceId: "string", eventId: "string", type: "string", processedAt: "string" }], reminderDeliveries: ["string"],
    pendingMessageDeliveries: [{ instanceId: "string", chatId: "string", messageId: "string", queuedAt: "string", attempts: storedCount, retryable: "boolean", "lastAttemptAt?": "string", "lastError?": "string" }],
});
/** retryable is set again on load (the specification: a restart retries every pending one). */
function retriedAgain(pending: readonly PendingMessageDelivery[]): PendingMessageDelivery[] { return pending.map((row) => ({ ...row, retryable: true })); }
async function atomicState(value: InterfaceState): Promise<void> {
    await mkdir(path.dirname(STATE_FILE), { recursive: true });
    const temp = `${STATE_FILE}.${randomUUID()}.tmp`;
    await writeFileDurable(temp, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    await rename(temp, STATE_FILE);
}

/** v0.8.10.6: the USER currently selected in Akane Chat travels with every committed message (switching USER included). */
/** T322: what the chat window does with what a Character writes, told with the USER: whether it draws ```mermaid blocks as diagrams. */
/** T330: with the time zone set for all chats with the chat window's 🌐 (a chat's own travels with its calendar: schedule.changed, GET schedule). */
function chatWindowSnapshot(): { diagrams: boolean; timeZone: string } { return { diagrams: getMermaidDiagrams(), timeZone: getUiTimeZone() }; }
function activeUserSnapshot(): { id: string; name: string; birthDate?: string; sex?: string; profile?: string; multipleUsers: boolean; users: { name: string; birthDate?: string; sex?: string }[] } | undefined {
    // v0.8.10.8: with every USER's name / birth date / sex, so a Character can tell people with the same name apart.
    try { const user = getActiveUserProfile(); const users = getUsersConfig().users; return { id: user.id, name: user.name, ...(user.birthDate ? { birthDate: user.birthDate } : {}), multipleUsers: users.length > 1, // v0.8.19.48: a birth date only when the USER has one
        users: users.map((item) => ({ name: item.name, ...(item.birthDate ? { birthDate: item.birthDate } : {}), ...(item.sex ? { sex: item.sex } : {}) })), ...(user.sex ? { sex: user.sex } : {}), ...(user.profile ? { profile: user.profile } : {}) }; }
    catch { return undefined; }
}

/**
 * Everyone taking part in a chat, as a Character is told: an ID and a name per person, Characters and USER members alike,
 * with no flag saying which is which (a Character cannot tell them apart). Everyone's birth date is added the same way
 * when Akane Chat knows it (a USER's from the USER card, a Character's as it reported it in /info), for the Characters'
 * age safeguards. participantIds keeps listing the Characters only.
 */
export type ChatParticipant = { id: string; name: string; birthDate?: string };
export function chatParticipants(chat: ChatDefinition, characterName: (instanceId: string) => string | undefined, characterBirthDate: (instanceId: string) => string | undefined = () => undefined): ChatParticipant[] {
    const characters = chat.participantIds.map((id) => { const birthDate = characterBirthDate(id); return { id, name: characterName(id) ?? id, ...(birthDate ? { birthDate } : {}) }; });
    const users = chat.userIds.flatMap((id) => { const user = getUserProfile(id); return user ? [{ id, name: user.name, ...(user.birthDate ? { birthDate: user.birthDate } : {}) }] : []; });
    return [...characters, ...users];
}

/** The envelope of an event to a Character's inbox (a new event id unless one is given). */
function eventEnvelope(instanceId: string, type: string, payload: Record<string, unknown>, options: { chatId?: string; turnId?: string; correlationId?: string; eventId?: string }): IndependentCharacterEventEnvelope {
    return { protocol: YAORI_INDEPENDENT_CHARACTER_PROTOCOL, eventId: options.eventId ?? randomUUID(), type, occurredAt: new Date().toISOString(), instanceId, ...(options.chatId ? { chatId: options.chatId } : {}), ...(options.turnId ? { turnId: options.turnId } : {}), ...(options.correlationId ? { correlationId: options.correlationId } : {}), payload };
}
/** A Character's inbox that did not take an event: whether to try again, and what it said (its error's code and message, when it gave them). */
async function inboxRefusal(response: Response): Promise<{ retryable: boolean; detail: string }> {
    let retryable = response.status === 409 || response.status === 503 || response.status >= 500;
    let detail = `inbox HTTP ${response.status}`;
    try {
        const said = inboxError(await response.json());
        if (said) {
            if (said.retryable !== undefined) retryable = said.retryable;
            if (said.code || said.message) detail += `${said.code ? ` ${said.code}` : ""}${said.message ? `: ${said.message}` : ""}`;
        }
    } catch { /* response body is diagnostic only */ }
    return { retryable, detail };
}
/** The error a Character's inbox answered with ({ error: { code, message, retryable } }), the fields of the wrong type left out. */
function inboxError(body: unknown): { code: string; message: string; retryable?: boolean } | undefined {
    const error = (body as { error?: { code?: unknown; message?: unknown; retryable?: unknown } } | null)?.error;
    if (!error || typeof error !== "object") return undefined;
    return { code: typeof error.code === "string" ? error.code : "", message: typeof error.message === "string" ? error.message : "", ...(typeof error.retryable === "boolean" ? { retryable: error.retryable } : {}) };
}

/** T301: what a Character can report it is doing now (its presence.ts); another value is not shown. */
const CHARACTER_PRESENCES = ["asleep", "talking", "research", "free"] as const;
type CharacterPresence = typeof CHARACTER_PRESENCES[number];
export function reportedPresence(value: unknown): CharacterPresence | undefined { return CHARACTER_PRESENCES.find((item) => item === value); }

/** T339: the names of the venues a Character reports; anything else than a list of names is none. */
function reportedVenues(value: unknown): string[] { return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item !== "") : []; }

/** Record what a probed Character reports about itself in its connection status. */
function applyReportedInfo(status: IndependentCharacterStatus, info: IndependentCharacterInfo): void {
    Object.assign(status, { connected: true, state: info.state, characterVersion: info.characterVersion, characterId: info.character.id, characterName: info.character.name, avatarRevision: info.character.avatarRevision, capabilities: Array.isArray(info.capabilities) ? [...info.capabilities] : [], lastSeenAt: new Date().toISOString() });
    // v0.8.11.3: only an explicit true turns the hover on (a Character that does not report it: off).
    status.activeContextHover = info.character.activeContextHover === true;
    status.showInnerTalk = info.character.showInnerTalk === true; // v0.8.19.122: likewise, only an explicit true
    if (typeof info.character.birthDate === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(info.character.birthDate)) status.birthDate = info.character.birthDate; else delete status.birthDate;
    const model = reportedModelInfo(info.character.model);
    if (model) status.model = model; else delete status.model;
    const presence = reportedPresence(info.presence);
    if (presence) status.presence = presence; else delete status.presence;
    status.venues = reportedVenues(info.venues);
    delete status.lastError;
}

/** What the chat header shows for a Character (connected, name, model, the Active Context hover, the inner talk: v0.8.19.122, what it is doing: T301, the venues it is connected to: T339). */
function headerKey(status: IndependentCharacterStatus): string {
    return JSON.stringify([status.connected, status.characterName ?? "", status.model ?? null, status.activeContextHover === true, status.showInnerTalk === true, status.presence ?? null, status.venues ?? null]);
}
export class IndependentCharacterInterfaceManager {
    private readonly serverInstanceId = randomUUID();
    private readonly hooks: IndependentCharacterHooks;
    private entries: IndependentCharacterFileEntry[] = [];
    private readonly statuses = new Map<string, IndependentCharacterStatus>();
    private state: InterfaceState = initialState();
    private started = false;
    private pollTimer: NodeJS.Timeout | null = null;
    private reminderTimer: NodeJS.Timeout | null = null;
    private deliveryTimer: NodeJS.Timeout | null = null;
    private readonly aborters = new Map<string, AbortController>();
    /** v0.8.15.149 (E148-03): the check of each Character running now, and the one asked for while it ran. */
    private readonly probing = new Map<string, { run: Promise<void>; next?: Promise<void> }>();
    private readonly displayKeys = new Map<string, string>();
    private readonly participantNames = new Map<string, string>();
    private stateChain: Promise<void> = Promise.resolve();
    private deliveryChain: Promise<void> = Promise.resolve();

    constructor(hooks: IndependentCharacterHooks = {}) { this.hooks = hooks; }

    private enqueueState<T>(work: () => Promise<T>): Promise<T> {
        const result = this.stateChain.then(work, work);
        this.stateChain = result.then(() => undefined, () => undefined);
        return result;
    }
    private async loadState(): Promise<void> {
        // v0.8.15.19 (B15): a file of another shape is an error, not silently replaced by an empty state. v0.8.20.13 (R10): the one entry; no file: the state as it begins.
        const parsed = storedJson(STATE_FILE, storedInterfaceState);
        if (parsed !== null) this.state = { schemaVersion: 1, processed: parsed.processed, reminderDeliveries: parsed.reminderDeliveries, pendingMessageDeliveries: retriedAgain(parsed.pendingMessageDeliveries) };
    }
    private statusFor(entry: IndependentCharacterFileEntry): IndependentCharacterStatus {
        let status = this.statuses.get(entry.instanceId);
        if (!status) {
            status = { ...entry, configured: true, connected: false, state: "unavailable", activeContextHover: false, capabilities: [] };
            this.statuses.set(entry.instanceId, status);
        }
        return status;
    }
    private authHeaders(entry: IndependentCharacterFileEntry): Record<string, string> {
        return { authorization: `Bearer ${tokenFor(entry)}`, "x-yaori-protocol": YAORI_INDEPENDENT_CHARACTER_PROTOCOL };
    }
    /**
     * v0.8.18.8 (the pre-freeze run of 0.8.18.8 met it once): the registered Characters, known before the first request is
     * answered. Until 0.8.18.7 they were read only by start(), after the startup's awaits, so a screen asking at once was
     * told there were none (a test of the API keys saw an empty list).
     */
    loadRegistered(): void {
        this.entries = independentCharacterFile().instances;
        for (const entry of this.entries) this.statusFor(entry);
    }
    async start(): Promise<void> {
        if (this.started) return;
        this.started = true;
        await this.loadState();
        this.loadRegistered();
        await Promise.allSettled(this.entries.map((entry) => this.probe(entry)));
        for (const entry of this.entries) void this.outboxLoop(entry);
        this.pollTimer = setInterval(() => { void Promise.allSettled(this.entries.map((entry) => this.probe(entry))); }, POLL_MS); this.pollTimer.unref?.();
        this.reminderTimer = setInterval(() => { void this.deliverDueReminders().catch((error) => console.error(`[IndependentCharacterIF] reminder scan failed: ${String(error)}`)); }, REMINDER_SCAN_MS); this.reminderTimer.unref?.();
        this.deliveryTimer = setInterval(() => { void this.enqueueDeliveryFlush(); void this.enqueueInvitationDelivery(); }, MESSAGE_DELIVERY_RETRY_MS); this.deliveryTimer.unref?.();
        void this.enqueueDeliveryFlush();
        void this.deliverDueReminders().catch((error) => console.error(`[IndependentCharacterIF] reminder scan failed: ${String(error)}`));
    }
    async stop(): Promise<void> {
        this.started = false;
        if (this.pollTimer) clearInterval(this.pollTimer);
        if (this.reminderTimer) clearInterval(this.reminderTimer);
        if (this.deliveryTimer) clearInterval(this.deliveryTimer);
        this.pollTimer = this.reminderTimer = this.deliveryTimer = null;
        for (const controller of this.aborters.values()) controller.abort();
        this.aborters.clear();
        await this.deliveryChain.catch(() => undefined);
        await this.stateChain.catch(() => undefined);
    }
    private async ensurePublicAvatarSynchronized(entry: IndependentCharacterFileEntry, expectedRevision: string): Promise<void> {
        const status = this.statusFor(entry);
        if (status.avatarRevision === expectedRevision) return;

        // A Chat process restart clears its in-memory revision, not the public
        // PNG on disk. Restore its digest only if it matches authenticated IC info.
        try {
            const storedRevision = await storedIndependentCharacterPublicAvatarRevision(entry.instanceId);
            if (storedRevision === expectedRevision) { status.avatarRevision = storedRevision; return; }
        } catch (error) {
            console.warn(`[IndependentCharacterIF] unusable cached public avatar for ${entry.instanceId}: ${String(error)}`);
        }

        // The IC may also have changed its image while Chat was offline. Pull
        // only the IC's already-sanitized public avatar over the authenticated
        // interface, sanitize it again, and validate its revision BEFORE storing. v0.8.23.4: read whole; the size is
        // judged on the sanitized PNG by storeIndependentCharacterPublicAvatar, as for a PUT (was cut on the bytes received).
        const response = await fetch(`${entry.baseUrl}/api/independent-character/v1/avatar`, {
            headers: { ...this.authHeaders(entry), accept: "image/png" },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) throw new Error(`Independent Character public avatar HTTP ${response.status}`);
        if (String(response.headers.get("content-type") ?? "").split(";", 1)[0]!.trim().toLowerCase() !== "image/png") throw new Error("Independent Character public avatar content type is invalid.");
        const safeBytes = stripPngMetadata(Buffer.from(await response.arrayBuffer()));
        const actualRevision = `sha256:${createHash("sha256").update(safeBytes).digest("hex")}`;
        if (actualRevision !== expectedRevision) throw new Error("Independent Character public avatar revision mismatch; refusing synchronization.");
        if (status.avatarRevision === expectedRevision) return; // IC push completed while we pulled.
        const stored = await storeIndependentCharacterPublicAvatar(entry.instanceId, safeBytes);
        status.avatarRevision = stored.avatarRevision;
        await this.hooks.onAvatarUpdated?.(entry.instanceId, stored.avatarRevision);
    }
    /** Re-read one Character's info (name, avatar revision) right after an admin change. */
    async refreshCharacterStatus(instanceId: string): Promise<void> {
        const entry = this.entries.find((item) => item.instanceId === instanceId);
        if (entry) await this.probe(entry, true).catch(() => undefined);
    }
    /**
     * v0.8.15.149 (E148-03 of the efficiency review of v0.8.15.148): one check of a Character at a time. The 3-second poll
     * joins the one running (until 148.1 a slow info + avatar download could overlap the next poll, downloading the same
     * picture twice); a refresh after an admin change (`fresh`) gets one more check once the running one ends.
     */
    private probe(entry: IndependentCharacterFileEntry, fresh = false): Promise<void> {
        const slot = this.probing.get(entry.instanceId);
        if (slot) {
            if (!fresh) return slot.run;
            slot.next ??= slot.run.catch(() => undefined).then(() => this.probe(entry));
            return slot.next;
        }
        const run = this.probeOnce(entry).finally(() => { if (this.probing.get(entry.instanceId)?.run === run) this.probing.delete(entry.instanceId); });
        this.probing.set(entry.instanceId, { run });
        return run;
    }
    private async probeOnce(entry: IndependentCharacterFileEntry): Promise<void> {
        const status = this.statusFor(entry);
        try {
            const info = await this.fetchCharacterInfo(entry);
            await this.ensurePublicAvatarSynchronized(entry, info.character.avatarRevision);
            if (status.avatarRevision !== info.character.avatarRevision) throw new Error("Independent Character public avatar is not synchronized to Akane Chat.");
            applyReportedInfo(status, info);
            this.noticeDeclaredProducer(entry, info);
        } catch (error) {
            status.connected = false; status.state = "unavailable"; status.lastError = error instanceof Error ? error.message : String(error);
            detailedDiagnostic("IndependentCharacterIF", `info probe failed / character=${entry.instanceId} / ${entry.baseUrl}`, error);
        }
        this.noticeDisplayStatus(entry.instanceId, status);
    }
    /** Ask the Character for its info and check it keeps the contract (protocol, instance, avatar revision). */
    private async fetchCharacterInfo(entry: IndependentCharacterFileEntry): Promise<IndependentCharacterInfo> {
        const headers = this.authHeaders(entry);
        const response = await fetch(`${entry.baseUrl}/api/independent-character/v1/info`, { headers: { ...headers, accept: "application/json" }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
        if (!response.ok) throw new Error(`info HTTP ${response.status}`);
        const info = await response.json() as IndependentCharacterInfo;
        if (info.protocol !== YAORI_INDEPENDENT_CHARACTER_PROTOCOL || info.instanceId !== entry.instanceId || !info.character || typeof info.character.avatarRevision !== "string") throw new Error("Independent Character info contract mismatch.");
        if (!/^sha256:[0-9a-f]{64}$/u.test(info.character.avatarRevision)) throw new Error("Independent Character public avatar revision is invalid.");
        return info;
    }
    // v0.8.13.59: the USER it belongs to for now, as the Character declares it (its own profile; Akane Chat keeps
    // it in the Character's registration). A new or changed producer changes who sees its individual chat.
    private noticeDeclaredProducer(entry: IndependentCharacterFileEntry, info: IndependentCharacterInfo): void {
        if (recordDeclaredProducer(entry.instanceId, (info.character.producer as { id?: unknown } | undefined)?.id)) {
            reloadChats(true);
            void this.broadcastChatSync(entry.instanceId);
            try { this.hooks.onProducerDeclared?.(entry.instanceId); } catch { /* display only */ }
        }
    }
    /**
     * Tell the browser when what the chat header shows for a Character changed, and the other Characters of its chats when
     * its name or birth date did (checked on every probe). T278 (R24/T54: 18, by its parts): noticeHeader, noticeIdentity.
     */
    private noticeDisplayStatus(instanceId: string, status: IndependentCharacterStatus): void {
        this.noticeHeader(instanceId, status);
        this.noticeIdentity(instanceId, status);
    }
    /** The browser is told when what the chat header shows for a Character changed (not on the first probe). */
    private noticeHeader(instanceId: string, status: IndependentCharacterStatus): void {
        const key = headerKey(status);
        const previous = this.displayKeys.get(instanceId);
        this.displayKeys.set(instanceId, key);
        if (previous !== undefined && previous !== key) { try { this.hooks.onDisplayStatusChanged?.(instanceId); } catch { /* display only */ } }
    }
    /**
     * The other Characters of its chats know it by its name and birth date in the participants list: a new one is sent to
     * them (also when the birth date first becomes known after Akane Chat started).
     */
    private noticeIdentity(instanceId: string, status: IndependentCharacterStatus): void {
        const name = status.characterName?.trim(), identity = JSON.stringify([name ?? "", status.birthDate ?? ""]);
        const known = this.participantNames.get(instanceId);
        if (name && known !== identity && (known !== undefined || status.birthDate)) {
            reloadChats(true);
            for (const chat of Object.values(CHATS)) if (chat.participantIds.includes(instanceId) && chat.participantIds.length > 1) void this.broadcastChatSync(chat.id);
        }
        if (name) this.participantNames.set(instanceId, identity);
    }
    /** v0.8.23.47.1 (R24/T54: outboxLoop, 22, by its parts): keep one Character's outbox stream open while it is registered, reconnecting after RECONNECT_MS. */
    private async outboxLoop(entry: IndependentCharacterFileEntry): Promise<void> {
        while (this.started && this.entries.includes(entry)) {
            const controller = new AbortController(); this.aborters.set(entry.instanceId, controller);
            try {
                const body = await this.openOutboxStream(entry, controller);
                await this.readOutboxStream(entry, body, controller);
            } catch (error) {
                this.noticeOutboxLost(entry, controller, error);
            } finally {
                if (this.aborters.get(entry.instanceId) === controller) this.aborters.delete(entry.instanceId);
                try { this.hooks.onOutboxClosed?.(entry.instanceId); } catch { /* display only */ }
            }
            if (this.started && this.entries.includes(entry)) await new Promise((resolve) => setTimeout(resolve, RECONNECT_MS));
        }
    }
    /** Open a Character's outbox event stream and mark it connected (an answer without a body throws). */
    private async openOutboxStream(entry: IndependentCharacterFileEntry, controller: AbortController): Promise<ReadableStream<Uint8Array>> {
        const response = await unlimitedFetch(`${entry.baseUrl}/api/independent-character/v1/outbox/stream`, { headers: { ...this.authHeaders(entry), accept: "text/event-stream" }, signal: controller.signal });
        if (!response.ok || !response.body) throw new Error(`outbox HTTP ${response.status}`);
        const status = this.statusFor(entry); status.connected = true; delete status.lastError;
        detailedDiagnostic("IndependentCharacterIF", `outbox stream connected / character=${entry.instanceId}`);
        return response.body;
    }
    /** Read an open outbox stream until it ends or is aborted, handing on every complete frame. */
    private async readOutboxStream(entry: IndependentCharacterFileEntry, body: ReadableStream<Uint8Array>, controller: AbortController): Promise<void> {
        const reader = body.getReader(); const decoder = new TextDecoder(); let pending = "";
        while (this.started && !controller.signal.aborted) {
            const { done, value } = await reader.read(); if (done) break;
            pending += decoder.decode(value, { stream: true }).replace(/\r\n/gu, "\n");
            pending = await this.handleOutboxFrames(entry, pending);
        }
    }
    /** Handle the complete SSE frames at the start of the received text (comments and empty ones skipped); returns the rest. */
    private async handleOutboxFrames(entry: IndependentCharacterFileEntry, received: string): Promise<string> {
        let pending = received;
        for (;;) {
            const at = pending.indexOf("\n\n"); if (at < 0) break;
            const frame = pending.slice(0, at); pending = pending.slice(at + 2);
            if (!frame.trim() || frame.startsWith(":")) continue;
            const parsed = parseSseFrame(frame); if (parsed) await this.handleOutbox(entry, parsed.sequence, parsed.envelope);
        }
        return pending;
    }
    /** Mark a Character unavailable when its outbox stream failed while it was wanted (not when it was ended on purpose). */
    private noticeOutboxLost(entry: IndependentCharacterFileEntry, controller: AbortController, error: unknown): void {
        if (this.started && !controller.signal.aborted) {
            const status = this.statusFor(entry); status.connected = false; status.state = "unavailable"; status.lastError = error instanceof Error ? error.message : String(error);
            detailedDiagnostic("IndependentCharacterIF", `outbox stream disconnected / character=${entry.instanceId}`, error);
        }
    }
    /**
     * Re-read config/independent-characters.json after a Character was added or deleted from the admin screen
     * (v0.8.9.3.1): new Characters are connected, removed ones are disconnected, others are left untouched.
     */
    async reloadRegistry(): Promise<{ added: string[]; removed: string[] }> {
        const next = independentCharacterFile().instances;
        const removed = this.entries.filter((entry) => !next.some((item) => item.instanceId === entry.instanceId));
        const kept = this.entries.filter((entry) => next.some((item) => item.instanceId === entry.instanceId && item.baseUrl === entry.baseUrl && item.tokenEnv === entry.tokenEnv));
        const added = next.filter((item) => !kept.some((entry) => entry.instanceId === item.instanceId));
        // v0.8.19.202: a Character whose address or token name changed is "added" under its new settings; its connection
        // under the old ones is ended here like a removed one's. It used to stay open (the new connection took over the
        // ID's place among the aborters), one more stream for every such change until the other side closed it.
        const replaced = this.entries.filter((entry) => !kept.includes(entry) && !removed.includes(entry));
        this.entries = [...kept, ...added];
        for (const entry of [...removed, ...replaced]) { this.aborters.get(entry.instanceId)?.abort(); this.aborters.delete(entry.instanceId); this.statuses.delete(entry.instanceId); this.displayKeys.delete(entry.instanceId); }
        removed.forEach((entry) => this.participantNames.delete(entry.instanceId));
        if (this.started) {
            for (const entry of added) { this.statusFor(entry); void this.outboxLoop(entry); }
            await Promise.allSettled(added.map((entry) => this.probe(entry)));
        }
        return { added: added.map((entry) => entry.instanceId), removed: removed.map((entry) => entry.instanceId) };
    }
    /** Ask a Character to stop itself (before its folder is archived). */
    async requestCharacterShutdown(instanceId: string): Promise<boolean> {
        const entry = this.entries.find((item) => item.instanceId === instanceId);
        if (!entry) return false;
        try {
            const response = await fetch(`${entry.baseUrl}/api/independent-character/v1/manage/shutdown`, { method: "POST", headers: { ...this.authHeaders(entry), accept: "application/json" }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
            return response.status === 202;
        } catch { return false; }
    }
    private validateEnvelope(entry: IndependentCharacterFileEntry, envelope: IndependentCharacterEventEnvelope): void {
        if (!envelope || envelope.protocol !== YAORI_INDEPENDENT_CHARACTER_PROTOCOL || envelope.instanceId !== entry.instanceId || !EVENT_ID.test(envelope.eventId) || typeof envelope.type !== "string" || !envelope.payload || typeof envelope.payload !== "object") throw new Error("Independent Character outbox event contract mismatch.");
    }
    private async alreadyProcessed(instanceId: string, eventId: string): Promise<boolean> { return this.state.processed.some((item) => item.instanceId === instanceId && item.eventId === eventId); }
    private async markProcessed(instanceId: string, envelope: IndependentCharacterEventEnvelope): Promise<void> {
        await this.enqueueState(async () => {
            if (this.state.processed.some((item) => item.instanceId === instanceId && item.eventId === envelope.eventId)) return;
            this.state.processed.push({ instanceId, eventId: envelope.eventId, type: envelope.type, processedAt: new Date().toISOString() });
            if (this.state.processed.length > MAX_PROCESSED) this.state.processed.splice(0, this.state.processed.length - MAX_PROCESSED);
            await atomicState(this.state);
        });
    }
    private async acknowledge(entry: IndependentCharacterFileEntry, throughSequence: number): Promise<void> {
        const response = await fetch(`${entry.baseUrl}/api/independent-character/v1/outbox/ack`, { method: "POST", headers: { ...this.authHeaders(entry), "content-type": "application/json" }, body: JSON.stringify({ throughSequence }), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
        if (!response.ok) throw new Error(`Independent Character ACK returned HTTP ${response.status}`);
    }
    private async handleOutbox(entry: IndependentCharacterFileEntry, sequence: number, envelope: IndependentCharacterEventEnvelope): Promise<void> {
        this.validateEnvelope(entry, envelope);
        if (envelope.type === "character.state") {
            const state = envelope.payload.state; if (typeof state === "string") this.statusFor(entry).state = state; return;
        }
        if (["speech.start", "speech.delta", "speech.presentation", "speech.retry", "speech.error", "speech.cancel"].includes(envelope.type)) {
            this.hooks.onSpeechFrame?.(entry.instanceId, envelope.type, envelope); return;
        }
        const durable = ["speech.commit.request", "schedule.change.request", "chat.invitation.respond", "chat.create.request", "cyberization.request"].includes(envelope.type);
        if (!durable) { console.warn(`[IndependentCharacterIF] ignored unsupported outbox event ${envelope.type} from ${entry.instanceId}`); return; }
        if (await this.alreadyProcessed(entry.instanceId, envelope.eventId)) {
            await this.redeliverProcessed(entry, envelope);
            await this.acknowledge(entry, sequence);
            return;
        }
        if (envelope.type === "speech.commit.request") await this.processSpeechCommit(entry, envelope);
        else if (envelope.type === "chat.invitation.respond") await this.processInvitationResponse(entry, envelope);
        else if (envelope.type === "chat.create.request") await this.processChatCreate(entry, envelope);
        else if (envelope.type === "cyberization.request") await this.processCyberizationRequest(entry, envelope);
        else await this.processScheduleChange(entry, envelope);
        await this.markProcessed(entry.instanceId, envelope);
        await this.acknowledge(entry, sequence);
    }
    private activeParticipant(chatId: string, instanceId: string): boolean { reloadChats(true); return Boolean(CHATS[chatId]?.participantIds.includes(instanceId)); }
    private async redeliverProcessed(entry: IndependentCharacterFileEntry, envelope: IndependentCharacterEventEnvelope): Promise<void> {
        if (envelope.type === "speech.commit.request" && envelope.chatId) {
            const generationId = typeof envelope.payload.generationId === "string" ? envelope.payload.generationId : "";
            const existing = await findStoredGeneration(envelope.chatId, entry.instanceId, generationId); // v0.8.15.47: by the chat index
            if (existing) { const delivered = await this.broadcastCanonicalMessage(existing); if (!delivered.get(entry.instanceId)) throw new Error("Canonical speech result could not be redelivered to the originating Independent Character."); }
        } else if (envelope.type === "chat.create.request") {
            // The answer may have been lost: the chat this request created is told again (nothing is created twice).
            const requestId = typeof envelope.payload.requestId === "string" ? envelope.payload.requestId : "";
            const created = getGroupConfigs().find((group) => group.creatorId === entry.instanceId && group.creationRequestId === requestId);
            if (created && !await this.sendEvent(entry.instanceId, "chat.create.result", { requestId, chatId: created.id }, { chatId: created.id, correlationId: envelope.eventId })) throw new Error("chat.create.result could not be redelivered.");
        } else if (envelope.type === "chat.invitation.respond" && envelope.chatId) {
            await this.broadcastChatSync(envelope.chatId, [entry.instanceId]); // it learns the current membership again
        } else if (envelope.type === "schedule.change.request" && envelope.chatId) {
            const delivered = await this.broadcastScheduleChanged(envelope.chatId);
            if (!delivered.get(entry.instanceId)) throw new Error("Canonical schedule result could not be redelivered to the originating Independent Character.");
        }
    }
    private async processSpeechCommit(entry: IndependentCharacterFileEntry, envelope: IndependentCharacterEventEnvelope): Promise<void> {
        const { chatId, p, generationId, speakerId, content } = speechCommitFields(envelope);
        if (!chatId || !generationId || speakerId !== entry.instanceId || !this.activeParticipant(chatId, entry.instanceId)) {
            await this.rejectSpeechCommit(entry, envelope, chatId, generationId, this.activeParticipant(chatId, entry.instanceId) ? "invalid_commit" : "not_participant");
            return;
        }
        const attachments = await this.speechCommitAttachments(entry, envelope, chatId, generationId, p.attachments);
        if (!attachments) return;
        const result = await appendIndependentCharacterMessage(chatId, content, this.speechCommitDetails(entry, envelope, p, generationId, attachments));
        await this.markProcessed(entry.instanceId, envelope);
        if (result.appended) this.hooks.onMessageCommitted?.(result.message);
        const delivered = await this.broadcastCanonicalMessage(result.message);
        if (!delivered.get(entry.instanceId)) throw new Error("Canonical speech result could not be delivered to the originating Independent Character.");
    }
    /** A speech.commit.request refused: the Character is told why (speech.commit.rejected); not told, it is an error. */
    private async rejectSpeechCommit(entry: IndependentCharacterFileEntry, envelope: IndependentCharacterEventEnvelope, chatId: string, generationId: string, reason: string): Promise<void> {
        const rejected = await this.sendEvent(entry.instanceId, "speech.commit.rejected", { generationId, reason }, { chatId, correlationId: envelope.eventId });
        if (!rejected) throw new Error("speech.commit.rejected could not be delivered to the originating Independent Character.");
    }
    /**
     * v0.8.15.170: the images the Character made: references to files it placed for this chat (POST …/attachments);
     * another chat's file, an unknown one, or a reference that does not match the stored file is refused (null: refused,
     * the Character told why).
     */
    private async speechCommitAttachments(entry: IndependentCharacterFileEntry, envelope: IndependentCharacterEventEnvelope, chatId: string, generationId: string, given: unknown): Promise<Awaited<ReturnType<typeof loadAttachmentRefs>> | null> {
        if (given === undefined) return [];
        const refused = async (reason: string) => { await this.rejectSpeechCommit(entry, envelope, chatId, generationId, reason); return null; };
        // v0.8.23.2 (T101; no limit on size): any number of attachments (was at most 8).
        if (!Array.isArray(given) || given.some((ref) => !ref || typeof ref !== "object" || typeof (ref as { id?: unknown }).id !== "string")) return refused("invalid_commit");
        const sent = given as Array<{ id: string; name?: unknown; mimeType?: unknown; size?: unknown }>;
        let attachments: Awaited<ReturnType<typeof loadAttachmentRefs>>;
        try { attachments = await loadAttachmentRefs(sent.map((ref) => ref.id), chatId); }
        catch (error) { return refused(error instanceof AttachmentChatError ? "attachment_other_chat" : "attachment_unknown"); }
        if (attachments.some((ref, index) => ref.name !== sent[index]!.name || ref.mimeType !== sent[index]!.mimeType || ref.size !== sent[index]!.size)) return refused("attachment_mismatch");
        return attachments;
    }
    /** What the committed utterance is written with (its speaker's name, its turn and generation, how it was made). */
    private speechCommitDetails(entry: IndependentCharacterFileEntry, envelope: IndependentCharacterEventEnvelope, p: Record<string, unknown>, generationId: string, attachments: Awaited<ReturnType<typeof loadAttachmentRefs>>): Parameters<typeof appendIndependentCharacterMessage>[2] {
        return {
            instanceId: entry.instanceId,
            ...(attachments.length ? { attachments } : {}),
            speakerName: typeof p.speakerName === "string" && p.speakerName.trim() ? p.speakerName.trim() : this.statusFor(entry).characterName ?? entry.instanceId,
            turnId: envelope.turnId,
            generationId,
            processingStartedAt: typeof p.processingStartedAt === "string" ? p.processingStartedAt : undefined,
            speechIntentId: typeof p.speechIntentId === "string" ? p.speechIntentId : undefined,
            modelId: typeof p.modelId === "string" ? p.modelId : undefined,
            deliberated: p.deliberated === true, // v0.8.19.115
        };
    }
    /**
     * chat.invitation.respond: the Character's own answer to an invitation. Akane Chat only records it: a pending
     * invitation of this Character to this chat becomes accepted (it joins) or declined. Anything else is refused with
     * chat.invitation.rejected { reason: "no_pending_invitation" | "invalid_response" } (nothing changes).
     */
    private async processInvitationResponse(entry: IndependentCharacterFileEntry, envelope: IndependentCharacterEventEnvelope): Promise<void> {
        const chatId = envelope.chatId ?? "", p = object(envelope.payload, "chat.invitation.respond payload");
        const reason = typeof p.reason === "string" ? p.reason.trim().slice(0, 500) : "";
        const invitedAt = typeof p.invitedAt === "string" ? p.invitedAt : undefined;
        const accept = p.accept === true;
        const refusal = invitationAnswerProblem(p, chatId, invitedAt) ?? recordedInvitationAnswer(chatId, entry, accept, invitedAt);
        if (refusal) return this.refuseInvitationAnswer(entry, envelope, chatId, refusal, invitedAt);
        await this.markProcessed(entry.instanceId, envelope);
        reloadChats(true);
        await this.broadcastChatSync(chatId);
        void this.enqueueInvitationDelivery(); // a chat a Character created may be established now: it opens the conversation
        try { this.hooks.onInvitationAnswered?.(chatId, entry.instanceId, accept, reason); } catch { /* display only */ }
    }
    /** v0.8.22.59 (from processInvitationResponse, R24): chat.invitation.rejected for an answer that is refused; nothing changes. */
    private async refuseInvitationAnswer(entry: IndependentCharacterFileEntry, envelope: IndependentCharacterEventEnvelope, chatId: string, refusal: string, invitedAt: string | undefined): Promise<void> {
        const rejected = await this.sendEvent(entry.instanceId, "chat.invitation.rejected", { chatId, reason: refusal, ...(invitedAt ? { invitedAt } : {}) }, { chatId, correlationId: envelope.eventId });
        if (!rejected) throw new Error("chat.invitation.rejected could not be delivered to the originating Independent Character.");
    }
    /**
     * chat.create.request: a Character creates a chat and invites people it knows (createGroupByCharacter checks them).
     * The answer is chat.create.result { requestId, chatId } or chat.create.rejected { requestId, reason }. No limits.
     */
    private async processChatCreate(entry: IndependentCharacterFileEntry, envelope: IndependentCharacterEventEnvelope): Promise<void> {
        const p = object(envelope.payload, "chat.create.request payload");
        const requestId = typeof p.requestId === "string" ? p.requestId : "";
        let result: { group: { id: string; title: string; invitations: { inviteeId: string }[] }; created: boolean };
        try {
            result = createGroupByCharacter({ requestId, creatorId: entry.instanceId, title: p.title, inviteeIds: p.inviteeIds, message: p.message,
                isCharacter: (id) => this.entries.some((item) => item.instanceId === id) });
        } catch (error) {
            if (!(error instanceof ChatCreateError)) throw error;
            console.warn(`[ChatCreate] ${entry.instanceId}: request ${requestId || "(none)"} refused: ${error.reason} / ${error.message}`);
            if (!await this.sendEvent(entry.instanceId, "chat.create.rejected", { requestId, reason: error.reason, message: error.message }, { correlationId: envelope.eventId })) throw new Error("chat.create.rejected could not be delivered to the originating Independent Character.");
            return;
        }
        await this.markProcessed(entry.instanceId, envelope);
        reloadChats(true);
        if (!await this.sendEvent(entry.instanceId, "chat.create.result", { requestId, chatId: result.group.id }, { chatId: result.group.id, correlationId: envelope.eventId })) throw new Error("chat.create.result could not be delivered to the originating Independent Character.");
        if (result.created) {
            await this.broadcastChatSync(result.group.id);
            void this.enqueueInvitationDelivery();
            try { this.hooks.onChatCreated?.(result.group.id, entry.instanceId, result.group.title, result.group.invitations.map((item) => item.inviteeId)); } catch { /* display only */ }
        }
    }
    /**
     * v0.8.13.2: cyberization.request { requestId, chatId }: a Character's own wish to go to the hospital for its
     * cyberization. Valid only from a registered Character for its own 1:1 chat (owned by a USER), at most one pending
     * request per Character; otherwise cyberization.rejected { requestId, reason: invalid_request | not_own_chat |
     * already_pending }. The producer answers in that chat ("Go to the hospital?" YES / NO).
     */
    private async processCyberizationRequest(entry: IndependentCharacterFileEntry, envelope: IndependentCharacterEventEnvelope): Promise<void> {
        const p = object(envelope.payload, "cyberization.request payload");
        const requestId = typeof p.requestId === "string" ? p.requestId : "";
        let created = false;
        try {
            reloadChats(true);
            const result = await cyberizationRequests.add({ instanceId: entry.instanceId, payload: p, ...(envelope.chatId ? { chatId: envelope.chatId } : {}),
                ownChat: (chatId) => CHATS[chatId]?.kind === "individual" && CHATS[chatId]!.participantIds.includes(entry.instanceId) && (CHATS[chatId]!.userIds ?? []).length > 0 });
            created = result.created;
        } catch (error) {
            if (!(error instanceof CyberizationRequestError)) throw error;
            console.warn(`[Cyberization] ${entry.instanceId}: request ${requestId || "(none)"} refused: ${error.reason}`);
            if (!await this.sendEvent(entry.instanceId, "cyberization.rejected", { requestId, reason: error.reason }, { correlationId: envelope.eventId })) throw new Error("cyberization.rejected could not be delivered to the originating Independent Character.");
            return;
        }
        if (created) {
            try { this.hooks.onCyberizationRequested?.(entry.instanceId, entry.instanceId, requestId); } catch { /* display only */ }
        }
    }
    /**
     * v0.8.13.2: the producer's answers are delivered until the Character's inbox takes them (cyberization.approved /
     * cyberization.declined { requestId }); a Character that is offline gets its answer when it is back.
     */
    async deliverCyberizationAnswers(): Promise<void> {
        for (const request of await cyberizationRequests.undelivered()) {
            if (!this.entries.some((item) => item.instanceId === request.instanceId)) { await cyberizationRequests.forgetCharacter(request.instanceId); continue; }
            const type = request.state === "approved" ? "cyberization.approved" : "cyberization.declined";
            const result = await this.sendEventDetailed(request.instanceId, type, { requestId: request.requestId }, { chatId: request.chatId, eventId: canonicalMessageDeliveryEventId(request.instanceId, `cyberization\0${request.requestId}`) });
            if (result.ok) await cyberizationRequests.delivered(request.instanceId, request.requestId);
            else detailedDiagnostic("IndependentCharacterIF", `cyberization answer pending / character=${request.instanceId} / ${result.error ?? "unknown error"}`);
        }
    }
    /**
     * When a chat a Character created is established (someone accepted), the Character is told once, with what it needs
     * to open the conversation: turn.nudge { reason: "chat-established", opening: { title, message, accepted } }.
     * Delivered until the Character's inbox takes it (a Character that is offline gets it when it is back).
     */
    private async deliverOpenings(): Promise<void> {
        for (const group of getGroupConfigs()) {
            if (!group.creatorId || !group.establishedAt || group.openingDeliveredAt || !group.members.includes(group.creatorId) || !this.entries.some((item) => item.instanceId === group.creatorId)) continue;
            const chat = CHATS[group.id]; if (!chat) continue;
            const participants = await this.participantsOf(chat);
            const accepted = group.invitations.filter((item) => item.state === "accepted").map((item) => participants.find((person) => person.id === item.inviteeId)).filter((item): item is ChatParticipant => Boolean(item)).map((item) => ({ id: item.id, name: item.name }));
            const message = group.invitations.find((item) => item.inviterId === group.creatorId && item.message)?.message;
            const payload = { reason: "chat-established", opening: { title: group.title, ...(message ? { message } : {}), accepted }, activeUser: activeUserSnapshot(), chatWindow: chatWindowSnapshot() };
            const result = await this.sendEventDetailed(group.creatorId, "turn.nudge", payload, { chatId: group.id, turnId: randomUUID(), eventId: canonicalMessageDeliveryEventId(group.creatorId, `opening\0${group.id}`) });
            if (result.ok) markOpeningDelivered(group.id);
            else detailedDiagnostic("IndependentCharacterIF", `opening nudge pending / character=${group.creatorId} / chat=${group.id} / ${result.error ?? "unknown error"}`);
        }
    }
    /**
     * Invitations to Characters are delivered until the Character's inbox accepts them (a stopped Character gets them
     * when it is back; they never expire): every pending invitation of a registered Character that is not delivered yet.
     */
    async deliverPendingInvitations(): Promise<void> {
        // v0.8.15.64 (GPT's finding): this runs every 2 seconds (and after a change made here, which has reloaded already);
        // the groups, the membership history and the registry are reloaded only when one of their files changed on disk.
        if (groupFilesChangedOnDisk()) reloadChats(true);
        for (const group of getGroupConfigs()) {
            const chat = CHATS[group.id]; if (!chat) continue;
            for (const invitation of group.invitations) {
                if (invitation.state !== "pending" || invitation.deliveredAt || !this.entries.some((item) => item.instanceId === invitation.inviteeId)) continue;
                await this.deliverInvitation(group, chat, invitation);
            }
        }
    }
    /** One pending invitation sent to the invited Character's inbox; marked delivered once it is accepted (T54: out of deliverPendingInvitations). */
    private async deliverInvitation(group: GroupConfig, chat: (typeof CHATS)[string], invitation: GroupConfig["invitations"][number]): Promise<void> {
        const inviterName = getUserProfile(invitation.inviterId)?.name ?? this.characterNameFor(invitation.inviterId) ?? invitation.inviterId;
        const payload = { chatId: group.id, title: group.title, inviter: { id: invitation.inviterId, name: inviterName }, participants: await this.participantsOf(chat),
            invitedAt: invitation.invitedAt, ...(invitation.message ? { message: invitation.message } : {}) };
        const result = await this.sendEventDetailed(invitation.inviteeId, "chat.invitation", payload, { chatId: group.id, eventId: invitationDeliveryEventId(invitation.inviteeId, group.id, invitation.invitedAt) });
        if (result.ok) markInvitationDelivered(group.id, invitation.inviteeId, invitation.invitedAt);
        else detailedDiagnostic("IndependentCharacterIF", `invitation delivery pending / character=${invitation.inviteeId} / chat=${group.id} / ${result.error ?? "unknown error"}`);
    }
    private async processScheduleChange(entry: IndependentCharacterFileEntry, envelope: IndependentCharacterEventEnvelope): Promise<void> {
        const chatId = envelope.chatId ?? "", p = object(envelope.payload, "schedule.change.request payload");
        try {
            if (!this.activeParticipant(chatId, entry.instanceId)) throw new ScheduleError("Editor is not a current chat participant.", 403);
            const expectedRevision = p.expectedRevision;
            // T278: every operation of one change, applied together (all or none: chat-schedule.ts change).
            await chatSchedules.change(chatId, expectedRevision, p.operations, { kind: "character", id: entry.instanceId, name: this.statusFor(entry).characterName ?? entry.instanceId });
            await this.markProcessed(entry.instanceId, envelope);
            const delivered = await this.broadcastScheduleChanged(chatId);
            if (!delivered.get(entry.instanceId)) throw new Error("Canonical schedule result could not be delivered to the originating Independent Character.");
        } catch (error) {
            if (await this.alreadyProcessed(entry.instanceId, envelope.eventId)) throw error;
            if (error instanceof ScheduleError && error.status >= 500) throw error;
            await this.rejectScheduleChange(entry, envelope, chatId, error);
        }
    }
    /** T278 (R24: processScheduleChange, 14, by its parts): the refusal of a change, with the calendar's revision now, to the Character that asked. */
    private async rejectScheduleChange(entry: IndependentCharacterFileEntry, envelope: IndependentCharacterEventEnvelope, chatId: string, error: unknown): Promise<void> {
        const current = await chatSchedules.list(chatId).catch(() => ({ revision: 0 }));
        const reason = error instanceof ScheduleError && error.status === 409 ? "revision_conflict" : error instanceof ScheduleError && error.status === 403 ? "not_participant" : "invalid_request";
        const rejected = await this.sendEvent(entry.instanceId, "schedule.change.rejected", { reason, currentRevision: current.revision }, { chatId, correlationId: envelope.eventId });
        if (!rejected) throw new Error("schedule.change.rejected could not be delivered to the originating Independent Character.");
    }
    private async sendEventDetailed(instanceId: string, type: string, payload: Record<string, unknown>, options: { chatId?: string; turnId?: string; correlationId?: string; eventId?: string } = {}): Promise<EventDeliveryResult> {
        const entry = this.entries.find((item) => item.instanceId === instanceId);
        if (!entry) return { ok: false, retryable: false, error: `Independent Character ${instanceId} is not configured.` };
        const envelope = eventEnvelope(instanceId, type, payload, options);
        const status = this.statusFor(entry);
        try {
            const response = await fetch(`${entry.baseUrl}/api/independent-character/v1/inbox`, { method: "POST", headers: { ...this.authHeaders(entry), "content-type": "application/json" }, body: JSON.stringify(envelope), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
            if (response.status === 202) { status.connected = true; delete status.lastError; return { ok: true, retryable: false, status: 202 }; }
            const { retryable, detail } = await inboxRefusal(response);
            status.connected = true; delete status.lastError; status.lastDeliveryError = detail; status.lastDeliveryFailureAt = new Date().toISOString();
            return { ok: false, retryable, error: detail, status: response.status };
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            status.connected = false; status.state = "unavailable"; status.lastError = detail; status.lastDeliveryError = detail; status.lastDeliveryFailureAt = new Date().toISOString();
            return { ok: false, retryable: true, error: detail };
        }
    }
    async sendEvent(instanceId: string, type: string, payload: Record<string, unknown>, options: { chatId?: string; turnId?: string; correlationId?: string } = {}): Promise<boolean> {
        return (await this.sendEventDetailed(instanceId, type, payload, options)).ok;
    }
    private deliveryKey(instanceId: string, chatId: string, messageId: string): string { return `${instanceId}\0${chatId}\0${messageId}`; }
    private async queueCanonicalMessageDeliveries(message: StoredMessage, targets: readonly string[]): Promise<void> {
        const queuedAt = new Date().toISOString();
        await this.enqueueState(async () => {
            let changed = false;
            for (const instanceId of targets) {
                const existing = this.state.pendingMessageDeliveries.find((item) => item.instanceId === instanceId && item.chatId === message.chatId && item.messageId === message.id);
                if (existing) { if (!existing.retryable) { existing.retryable = true; changed = true; } continue; }
                this.state.pendingMessageDeliveries.push({ instanceId, chatId: message.chatId, messageId: message.id, queuedAt, attempts: 0, retryable: true }); changed = true;
            }
            if (changed) await atomicState(this.state);
        });
    }
    private async updatePendingMessageDelivery(delivery: PendingMessageDelivery, result: EventDeliveryResult, remove = false): Promise<void> {
        await this.enqueueState(async () => {
            const key = this.deliveryKey(delivery.instanceId, delivery.chatId, delivery.messageId);
            const index = this.state.pendingMessageDeliveries.findIndex((item) => this.deliveryKey(item.instanceId, item.chatId, item.messageId) === key);
            if (index < 0) return;
            if (remove || result.ok) this.state.pendingMessageDeliveries.splice(index, 1);
            else {
                const current = this.state.pendingMessageDeliveries[index]!;
                current.attempts += 1; current.retryable = result.retryable; current.lastAttemptAt = new Date().toISOString();
                if (result.error) current.lastError = result.error;
            }
            await atomicState(this.state);
        });
        if (result.ok && !this.state.pendingMessageDeliveries.some((item) => item.instanceId === delivery.instanceId)) {
            const entry = this.entries.find((item) => item.instanceId === delivery.instanceId);
            if (entry) { const status = this.statusFor(entry); delete status.lastDeliveryError; delete status.lastDeliveryFailureAt; }
        }
    }
    private async attemptPendingMessageDelivery(delivery: PendingMessageDelivery): Promise<EventDeliveryResult> {
        // v0.8.15.138 (E137-02 of the efficiency review of v0.8.15.137): the groups, the membership history and the registry
        // are read again only when one of their files changed on disk (as the invitations, v0.8.15.64); a change made in
        // this process has reloaded them already. Before, every delivery read all three again.
        if (groupFilesChangedOnDisk()) reloadChats(true);
        const chat = CHATS[delivery.chatId];
        if (!chat || !chat.participantIds.includes(delivery.instanceId)) {
            console.warn(`[IndependentCharacterIF] dropping obsolete pending message delivery / character=${delivery.instanceId} / chat=${delivery.chatId} / message=${delivery.messageId}`);
            const result = { ok: true, retryable: false } satisfies EventDeliveryResult; await this.updatePendingMessageDelivery(delivery, result, true); return result;
        }
        const message = await findStoredMessage(delivery.chatId, delivery.messageId); // v0.8.15.47: by the chat index
        if (!message) {
            console.warn(`[IndependentCharacterIF] dropping pending delivery whose canonical message no longer exists / character=${delivery.instanceId} / chat=${delivery.chatId} / message=${delivery.messageId}`);
            const result = { ok: true, retryable: false } satisfies EventDeliveryResult; await this.updatePendingMessageDelivery(delivery, result, true); return result;
        }
        const send = (payloadMessage: StoredMessage) => this.sendEventDetailed(delivery.instanceId, "message.committed", { message: payloadMessage, conversationLanguage: getConversationLanguageState(message.chatId), activeUser: activeUserSnapshot(), chatWindow: chatWindowSnapshot() }, { chatId: message.chatId, turnId: message.turnId, eventId: canonicalMessageDeliveryEventId(delivery.instanceId, message.id) });
        const result = await send(message);
        if (!result.ok && !result.retryable) return this.deliverUndeliverableNotice(delivery, message, result, send);
        await this.updatePendingMessageDelivery(delivery, result);
        if (!result.ok) console.warn(`[IndependentCharacterIF] canonical message delivery pending / character=${delivery.instanceId} / chat=${delivery.chatId} / message=${delivery.messageId} / retryable=${result.retryable} / ${result.error ?? "unknown error"}`);
        return result;
    }
    /**
     * v0.8.15.41: a message the Character refuses for good (not retryable, e.g. of another shape) does not
     * hold up the ones after it. In its place the Character is given the same message (ID, time, speaker) whose text says it
     * could not be delivered and why (without attachments); then the next messages are delivered. When that notice is
     * refused for good too, the message is dropped with an error.
     */
    private async deliverUndeliverableNotice(delivery: PendingMessageDelivery, message: StoredMessage, refused: EventDeliveryResult, send: (payloadMessage: StoredMessage) => Promise<EventDeliveryResult>): Promise<EventDeliveryResult> {
        const reason = (refused.error ?? "unknown error").slice(0, 300);
        const { attachments: _attachments, ...rest } = message;
        const notice: StoredMessage = { ...rest, content: `[This message could not be delivered: ${reason}]` };
        const result = await send(notice);
        const where = `character=${delivery.instanceId} / chat=${delivery.chatId} / message=${delivery.messageId}`;
        if (result.ok) {
            console.warn(`[IndependentCharacterIF] canonical message not deliverable; a notice was delivered in its place / ${where} / ${reason}`);
            await this.updatePendingMessageDelivery(delivery, result, true);
            return result;
        }
        if (result.retryable) {
            await this.updatePendingMessageDelivery(delivery, result);
            console.warn(`[IndependentCharacterIF] notice for an undeliverable message pending / ${where} / ${result.error ?? "unknown error"}`);
            return result;
        }
        console.error(`[IndependentCharacterIF] canonical message and its notice could not be delivered; dropped / ${where} / ${reason} / notice: ${result.error ?? "unknown error"}`);
        const dropped = { ok: true, retryable: false } satisfies EventDeliveryResult;
        await this.updatePendingMessageDelivery(delivery, dropped, true);
        return dropped;
    }
    private async flushPendingMessageDeliveries(targetInstances?: ReadonlySet<string>): Promise<void> {
        const snapshot = this.state.pendingMessageDeliveries.map((item) => ({ ...item })).filter((item) => !targetInstances || targetInstances.has(item.instanceId));
        const byInstance = new Map<string, PendingMessageDelivery[]>();
        for (const item of snapshot) { const rows = byInstance.get(item.instanceId) ?? []; rows.push(item); byInstance.set(item.instanceId, rows); }
        await Promise.all([...byInstance.values()].map(async (rows) => {
            rows.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt) || a.messageId.localeCompare(b.messageId));
            for (const delivery of rows) {
                // v0.8.15.41: a message refused for good is replaced by a notice (deliverUndeliverableNotice), not waited on.
                const result = await this.attemptPendingMessageDelivery(delivery);
                if (!result.ok) break;
            }
        }));
    }
    private invitationChain: Promise<void> = Promise.resolve();
    /**
     * v0.8.15.112 (ML110-01 of the memory review of v0.8.15.110): at most one pass waits behind the running one.
     * The 2-second timer added a pass whether or not the last had finished, so while a Character took its 3-second timeout
     * the waiting passes grew without bound (20,000 held about 9 MiB) and all ran later. A pass reads the pending state
     * when it starts, so the one waiting pass covers everything asked for before it starts.
     */
    private invitationWaiting: Promise<void> | null = null;
    /** Serialized: one invitation delivery pass at a time (also asked for right after a group was edited). */
    enqueueInvitationDelivery(): Promise<void> {
        if (this.invitationWaiting) return this.invitationWaiting;
        const run = this.invitationChain.then(async () => { this.invitationWaiting = null; await this.deliverPendingInvitations(); await this.deliverOpenings(); await this.deliverCyberizationAnswers(); });
        this.invitationChain = run.catch((error) => { console.error(`[IndependentCharacterIF] invitation delivery failed: ${String(error)}`); });
        this.invitationWaiting = this.invitationChain;
        return this.invitationChain;
    }
    /** v0.8.15.112 (ML110-01): the one flush waiting behind the running one, and the Characters it is for (undefined: all). */
    private deliveryWaiting: { targets: Set<string> | undefined; run: Promise<void> } | null = null;
    private enqueueDeliveryFlush(targetInstances?: ReadonlySet<string>): Promise<void> {
        const waiting = this.deliveryWaiting;
        if (waiting) {
            // Not started yet: it is widened to these Characters too, and the caller waits for it.
            if (!targetInstances) waiting.targets = undefined;
            else if (waiting.targets) for (const id of targetInstances) waiting.targets.add(id);
            return waiting.run;
        }
        const next: { targets: Set<string> | undefined; run: Promise<void> } = { targets: targetInstances ? new Set(targetInstances) : undefined, run: Promise.resolve() };
        const start = () => { if (this.deliveryWaiting === next) this.deliveryWaiting = null; return this.flushPendingMessageDeliveries(next.targets); };
        next.run = this.deliveryChain.then(start, start);
        this.deliveryWaiting = next;
        this.deliveryChain = next.run.then(() => undefined, () => undefined);
        return next.run;
    }
    async broadcastCanonicalMessage(message: StoredMessage): Promise<Map<string, boolean>> {
        reloadChats(true); const chat = CHATS[message.chatId]; const result = new Map<string, boolean>(); if (!chat) return result;
        const targets = [...chat.participantIds];
        await this.queueCanonicalMessageDeliveries(message, targets);
        await this.enqueueDeliveryFlush(new Set(targets));
        for (const instanceId of targets) result.set(instanceId, !this.state.pendingMessageDeliveries.some((item) => item.instanceId === instanceId && item.chatId === message.chatId && item.messageId === message.id));
        return result;
    }
    async broadcastChatSync(chatId: string, explicitTargets?: readonly string[]): Promise<void> {
        reloadChats(true); const chat = CHATS[chatId];
        // conversationLanguage: Akane Chat's per-chat language selection (auto or explicit), carried to each Character.
        const payload = chat
            ? { id: chat.id, title: chat.title, kind: chat.kind, participantIds: [...chat.participantIds], participants: await this.participantsOf(chat), conversationLanguage: getConversationLanguageState(chat.id) }
            : { id: chatId, title: chatId, kind: "group" as const, participantIds: [] as string[], participants: [] as ChatParticipant[] };
        const targets = new Set(explicitTargets ?? chat?.participantIds ?? []);
        await Promise.allSettled([...targets].map((instanceId) => this.sendEvent(instanceId, "chat.sync", payload, { chatId })));
    }
    async broadcastTurnNudge(chatId: string, reason = "manual"): Promise<Map<string, boolean>> {
        reloadChats(true); const chat = CHATS[chatId]; const result = new Map<string, boolean>(); if (!chat) return result;
        const turnId = randomUUID();
        await Promise.all(chat.participantIds.map(async (instanceId) => {
            // v0.8.10.9.2: with the current USER, so "Speak" right after switching USER is heard as the new USER.
            result.set(instanceId, await this.sendEvent(instanceId, "turn.nudge", { reason, activeUser: activeUserSnapshot(), chatWindow: chatWindowSnapshot() }, { chatId, turnId }));
        }));
        return result;
    }
    async broadcastScheduleChanged(chatId: string): Promise<Map<string, boolean>> {
        reloadChats(true);
        return this.sendScheduleChanged(chatId);
    }
    /** T330 (from broadcastScheduleChanged, by its role): the chat's calendar with its time zone to its Characters, of the chats as they were read last (R16: one read for several chats). */
    private async sendScheduleChanged(chatId: string): Promise<Map<string, boolean>> {
        const chat = CHATS[chatId]; const result = new Map<string, boolean>(); if (!chat) return result;
        const doc = await chatSchedules.list(chatId);
        const payload = { revision: doc.revision, timeZone: chatTimeZone(chatId), entries: doc.entries }; // v0.8.18.0: the chat's
        await Promise.all(chat.participantIds.map(async (instanceId) => { result.set(instanceId, await this.sendEvent(instanceId, "schedule.changed", payload, { chatId })); }));
        return result;
    }
    private reminderScanRunning = false;
    /** v0.8.15.41: a scan is not started while the previous one runs (it would send the same reminder again). */
    private async deliverDueReminders(): Promise<void> {
        if (!this.started || this.reminderScanRunning) return;
        this.reminderScanRunning = true;
        try { await this.scanDueReminders(); await this.tellErrors(); } finally { this.reminderScanRunning = false; }
    }
    /** v0.8.22.2: with the calendar's way of telling a Character, and at its pace: Yaori's new errors (nothing is put into a calendar). */
    private async tellErrors(): Promise<void> { await this.hooks.tellErrors?.(); }
    /**
     * v0.8.22.2: one reminder that is no entry of a calendar, with the file that holds what it is about (a text attachment of the
     * chat and its text: no message refers to it, so it could not be asked for); true when the Character took it.
     */
    async sendNoticeReminder(instanceId: string, chatId: string, reminder: Record<string, unknown>, attachment: AttachmentRef, text: string): Promise<boolean> {
        return await this.sendEvent(instanceId, "schedule.reminder", { reminder, attachments: [{ ...attachment, text }] }, { chatId });
    }
    /** v0.8.15.47: the chats whose schedule could not be read (reported once each, until it can be read again). */
    private readonly unreadableSchedules = new Set<string>();
    /** v0.8.19.222 (memory-leak review of 0.8.19.221, item 4): a removed chat is no longer scanned, so its mark is dropped here. */
    private forgetRemovedSchedules(): void {
        for (const chatId of this.unreadableSchedules) if (!CHATS[chatId]) this.unreadableSchedules.delete(chatId);
    }
    private async scanDueReminders(): Promise<void> {
        reloadChats(true); const now = Date.now();
        this.forgetRemovedSchedules();
        for (const chat of Object.values(CHATS)) {
            let doc: Awaited<ReturnType<typeof chatSchedules.list>>;
            try { doc = await chatSchedules.list(chat.id); this.unreadableSchedules.delete(chat.id); }
            catch (error) {
                // v0.8.15.47: a schedule that cannot be read is an error in the log, not skipped silently.
                if (!this.unreadableSchedules.has(chat.id)) { this.unreadableSchedules.add(chat.id); console.error(`[IndependentCharacterIF] reminder scan: the schedule of chat ${chat.id} cannot be read (its reminders are not sent until it can): ${error instanceof Error ? error.message : String(error)}`); }
                continue;
            }
            // v0.8.15.54: a repeating entry has a reminder per occurrence (its next one and the one that has just passed).
            for (const reminder of doc.entries.flatMap((entry) => remindersForEntry(chat.id, entry))) {
                if (Date.parse(reminder.scheduledAt) - SCHEDULE_REMINDER_LEAD_MS > now) continue;
                for (const instanceId of chat.participantIds) {
                    const key = `${instanceId}:${reminder.id}`; if (this.state.reminderDeliveries.includes(key)) continue;
                    if (await this.sendEvent(instanceId, "schedule.reminder", { reminder }, { chatId: chat.id })) {
                        await this.enqueueState(async () => { if (!this.state.reminderDeliveries.includes(key)) this.state.reminderDeliveries.push(key); if (this.state.reminderDeliveries.length > MAX_REMINDER_RECEIPTS) this.state.reminderDeliveries.splice(0, this.state.reminderDeliveries.length - MAX_REMINDER_RECEIPTS); await atomicState(this.state); });
                    }
                }
            }
            // v0.8.15.54: after the reminders of this scan, a repeating entry whose occurrence has passed moves to its next one
            // (the calendar then shows the next day; everyone in the chat is told, as after an edit).
            try {
                const { advanced } = await chatSchedules.advanceDue(chat.id);
                if (advanced.length) {
                    console.log(`[Schedule] chat ${chat.id}: ${advanced.length} repeating ${advanced.length === 1 ? "entry" : "entries"} moved on to the next occurrence (${advanced.map((entry) => `${entry.id} -> ${entry.nextDate}`).join(", ")})`);
                    await this.broadcastScheduleChanged(chat.id);
                }
            } catch (error) { console.error(`[Schedule] chat ${chat.id}: the repeating entries could not be moved on: ${error instanceof Error ? error.message : String(error)}`); }
        }
    }
    private authenticate(req: IncomingMessage, res: ServerResponse): IndependentCharacterAuth | null {
        if (req.headers["x-yaori-protocol"] !== YAORI_INDEPENDENT_CHARACTER_PROTOCOL) { json(res, 426, errorBody("unsupported_protocol", `Expected X-Yaori-Protocol: ${YAORI_INDEPENDENT_CHARACTER_PROTOCOL}`, false)); return null; }
        const auth = req.headers.authorization; if (typeof auth !== "string" || !auth.startsWith("Bearer ")) { json(res, 401, errorBody("authentication_required", "A Independent Character bearer token is required.", false)); return null; }
        const supplied = auth.slice("Bearer ".length);
        for (const entry of this.entries) { try { const token = tokenFor(entry); if (safeEqual(token, supplied)) return { entry, token }; } catch { /* unconfigured token */ } }
        json(res, 401, errorBody("invalid_token", "Independent Character bearer token is invalid.", false)); return null;
    }
    /** v0.8.22.93 (T54, R24: handle8010Request, 48, by its parts): a Character's request of the interface: authenticated, then its route (routeRequest); an error is answered as the request's. */
    async handle8010Request(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
        const url = new URL(req.url ?? "/", "http://127.0.0.1");
        if (!url.pathname.startsWith("/api/independent-character/v1/")) return false;
        const auth = this.authenticate(req, res); if (!auth) return true;
        try {
            return await this.routeRequest(req, res, url, auth);
        } catch (error) {
            const typed = error as Error & { status?: number }; json(res, typed.status ?? 400, errorBody(interfaceCodeOf(error), typed.message, typed.status === 503)); return true;
        }
    }
    /** v0.8.22.93 (T54): the route of an authenticated request (404 when there is none). */
    private async routeRequest(req: IncomingMessage, res: ServerResponse, url: URL, auth: IndependentCharacterAuth): Promise<boolean> {
        if (url.pathname === "/api/independent-character/v1/avatar") return this.putAvatar(req, res, auth);
        if (url.pathname === "/api/independent-character/v1/bootstrap") return this.bootstrap(req, res, auth);
        const history = /^\/api\/independent-character\/v1\/chats\/([^/]+)\/messages$/u.exec(url.pathname);
        if (history) return this.historyPage(req, res, url, auth, history[1]!);
        const upload = /^\/api\/independent-character\/v1\/chats\/([^/]+)\/attachments$/u.exec(url.pathname);
        if (upload) return this.placeAttachment(req, res, auth, upload[1]!);
        const attachment = /^\/api\/independent-character\/v1\/chats\/([^/]+)\/attachments\/([^/]+)$/u.exec(url.pathname);
        if (attachment) return this.sendAttachment(req, res, auth, attachment[1]!, attachment[2]!);
        const schedule = /^\/api\/independent-character\/v1\/chats\/([^/]+)\/schedule$/u.exec(url.pathname);
        if (schedule) return this.scheduleOf(req, res, auth, schedule[1]!);
        const record = /^\/api\/independent-character\/v1\/chats\/([^/]+)\/yaori-errors$/u.exec(url.pathname);
        if (record) return this.errorRecordOf(req, res, auth, record[1]!);
        json(res, 404, errorBody("route_not_found", "Independent Character API route not found.", false)); return true;
    }
    /** v0.8.22.93 (T54): whether the request is of `method` (else answered 405). */
    private methodIs(req: IncomingMessage, res: ServerResponse, method: string): boolean {
        if (req.method === method) return true;
        json(res, 405, errorBody("method_not_allowed", `Only ${method} is allowed.`, false)); return false;
    }
    /** v0.8.22.93 (T54): the chat of the path (its ID as encoded there) when the Character takes part in it; else answered 404 or 403 (null). */
    private participantChat(res: ServerResponse, auth: IndependentCharacterAuth, encodedChatId: string): { chatId: string; chat: (typeof CHATS)[string] } | null {
        const chatId = decodeURIComponent(encodedChatId); reloadChats(true); const chat = CHATS[chatId];
        if (!chat) { json(res, 404, errorBody("chat_not_found", "Chat not found.", false)); return null; }
        if (!chat.participantIds.includes(auth.entry.instanceId)) { json(res, 403, errorBody("not_participant", "Independent Character is not a current participant of this chat.", false)); return null; }
        return { chatId, chat };
    }
    /** PUT avatar: the Character's public avatar (image/png). */
    private async putAvatar(req: IncomingMessage, res: ServerResponse, auth: IndependentCharacterAuth): Promise<boolean> {
        if (!this.methodIs(req, res, "PUT")) return true;
        const contentType = String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase();
        if (contentType !== "image/png") { json(res, 400, errorBody("invalid_content_type", "Public avatar must be image/png.", false)); return true; }
        const stored = await storeIndependentCharacterPublicAvatar(auth.entry.instanceId, await readBody(req));
        const status = this.statusFor(auth.entry);
        status.avatarRevision = stored.avatarRevision;
        await this.hooks.onAvatarUpdated?.(auth.entry.instanceId, stored.avatarRevision);
        json(res, 200, { protocol: YAORI_INDEPENDENT_CHARACTER_PROTOCOL, instanceId: auth.entry.instanceId, avatarRevision: stored.avatarRevision });
        return true;
    }
    /** GET bootstrap: the chats the Character takes part in, with every USER (v0.8.10.9.1: from the first connection). */
    private async bootstrap(req: IncomingMessage, res: ServerResponse, auth: IndependentCharacterAuth): Promise<boolean> {
        if (!this.methodIs(req, res, "GET")) return true;
        reloadChats(true); const chats = [];
        for (const chat of Object.values(CHATS)) if (chat.participantIds.includes(auth.entry.instanceId)) {
            // v0.8.15.113 (E110-03): the cursor from the index, the names from participantsOf (no whole-record read).
            const history = storedHistory(chat.id); const schedule = await chatSchedules.list(chat.id);
            chats.push({ id: chat.id, title: chat.title, kind: chat.kind, participantIds: [...chat.participantIds], participants: await this.participantsOf(chat), historyCursor: canonicalMessageCursor(history), scheduleRevision: schedule.revision, conversationLanguage: getConversationLanguageState(chat.id) });
        }
        json(res, 200, { protocol: YAORI_INDEPENDENT_CHARACTER_PROTOCOL, serverInstanceId: this.serverInstanceId, instanceId: auth.entry.instanceId, activeUser: activeUserSnapshot(), chatWindow: chatWindowSnapshot(), chats }); return true;
    }
    /**
     * GET a chat's messages. v0.8.13.58: the Character keeps no copy of the chat and no cursor; it asks for what follows the latest
     * message it remembers (afterId). v0.8.13.59: several afterId (newest first, at most 50): the first one this chat has wins. None
     * of them here is answered 409 history_after_id_unknown. v0.8.15.113 (E110-03): only the page's lines are read, by the record's index.
     */
    private historyPage(req: IncomingMessage, res: ServerResponse, url: URL, auth: IndependentCharacterAuth, encodedChatId: string): boolean {
        if (!this.methodIs(req, res, "GET")) return true;
        const found = this.participantChat(res, auth, encodedChatId); if (!found) return true;
        const { chatId } = found;
        const messages = storedHistory(chatId); const afterIds = url.searchParams.getAll("afterId");
        const start = afterIds.length ? historyStartAfterIds(afterIds, messages) : decodeHistoryCursor(url.searchParams.get("after"), messages); const rawLimit = Number(url.searchParams.get("limit") ?? "500"); const limit = Number.isSafeInteger(rawLimit) ? Math.max(1, Math.min(500, rawLimit)) : 500; const end = Math.min(messages.total, start + limit);
        json(res, 200, { chatId, messages: messages.page(start, end), nextCursor: canonicalMessageCursor(messages, end), hasMore: end < messages.total }); return true;
    }
    /**
     * v0.8.15.170: POST a PNG the Character drew or edited for a chat it takes part in (the utterance's speech.commit.request names
     * it). Only image/png, a plain .png name (v0.8.22.101, T86: any size; was at most 10 MiB). 0.9.7 (T212): or a report of
     * Yaori's errors (text/markdown named ISSUE_REPORT_FILE), kept with what is personal taken out (public-report.ts).
     */
    private async placeAttachment(req: IncomingMessage, res: ServerResponse, auth: IndependentCharacterAuth, encodedChatId: string): Promise<boolean> {
        if (!this.methodIs(req, res, "POST")) return true;
        const found = this.participantChat(res, auth, encodedChatId); if (!found) return true;
        const mimeType = String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase();
        let name = ""; try { name = decodeURIComponent(String(req.headers["x-file-name"] ?? "")); } catch { name = ""; }
        if (mimeType === ISSUE_REPORT_MIME && name === ISSUE_REPORT_FILE) return this.placeIssueReport(req, res, found.chatId); // 0.9.7 (T212)
        if (mimeType !== "image/png") { json(res, 415, errorBody("unsupported_attachment", "A Character places image/png files and reports of Yaori's errors only.", false)); return true; }
        // v0.8.23.2 (T101; no limit on size): a name of any length (was at most 80 characters); the file is kept under its ID.
        if (!/^[^\\/:*?"<>|\u0000-\u001f]+\.png$/iu.test(name) || name.startsWith(".")) { json(res, 400, errorBody("invalid_file_name", "x-file-name must be a plain name ending in .png.", false)); return true; }
        const bytes = await readBody(req);
        if (bytes.length < 8 || !bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) { json(res, 400, errorBody("not_png", "The file is not a PNG.", false)); return true; }
        json(res, 201, await storeAttachment(name, "image/png", bytes, found.chatId)); return true;
    }
    /** 0.9.7 (T212): a report of Yaori's errors (UTF-8 text), kept as public-report.ts leaves it; T53: or a Character's post to Yaori's GitHub. */
    private async placeIssueReport(req: IncomingMessage, res: ServerResponse, chatId: string): Promise<boolean> {
        const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
        let report: string;
        try { report = text.decode(await readBody(req)); } catch { json(res, 400, errorBody("not_utf8", "A report must be UTF-8 text.", false)); return true; }
        if (!report.trim()) { json(res, 400, errorBody("empty_report", "A report must not be empty.", false)); return true; }
        let kept: string; // T53: a comment on a page that is not of Yaori's public repository is refused (public-report.ts keptPost)
        const facts = await publicReportFacts(chatId, this.registeredNames());
        try { kept = keptPost(report, facts); }
        catch (error) { json(res, 400, errorBody("not_yaori_github", error instanceof Error ? error.message : String(error), false)); return true; }
        json(res, 201, await storeAttachment(ISSUE_REPORT_FILE, ISSUE_REPORT_MIME, Buffer.from(kept, "utf8"), chatId)); return true;
    }
    /** The names and IDs of every registered Character, as yaori-errors.txt may name them (not only this chat's). */
    private registeredNames(): string[] {
        return this.entries.flatMap((entry) => { const status = this.statusFor(entry); return [entry.instanceId, status.characterId ?? "", status.characterName ?? ""]; });
    }
    /** GET an attachment the chat's record refers to (304 when the Character has it already). */
    private async sendAttachment(req: IncomingMessage, res: ServerResponse, auth: IndependentCharacterAuth, encodedChatId: string, encodedAttachmentId: string): Promise<boolean> {
        if (!this.methodIs(req, res, "GET")) return true;
        const attachmentId = decodeURIComponent(encodedAttachmentId); // after the method, as before the split
        const found = this.participantChat(res, auth, encodedChatId); if (!found) return true;
        const chatId = found.chatId;
        const messages = await loadMessages(chatId); const canonicalRef = messages.flatMap((message) => message.attachments ?? []).find((ref) => ref.id === attachmentId);
        if (!canonicalRef) { json(res, 404, errorBody("attachment_not_referenced", "Attachment is not referenced by canonical chat history.", false)); return true; }
        const loaded = await loadAttachmentBinary(attachmentId); if (loaded.ref.name !== canonicalRef.name || loaded.ref.mimeType !== canonicalRef.mimeType || loaded.ref.size !== canonicalRef.size) throw new Error("Attachment metadata no longer matches canonical history.");
        const etag = `"sha256:${createHash("sha256").update(loaded.bytes).digest("hex")}"`;
        if (req.headers["if-none-match"] === etag) { res.writeHead(304, { etag, "cache-control": "private, no-cache", "x-yaori-attachment-id": attachmentId }); res.end(); return true; }
        res.writeHead(200, { "content-type": loaded.ref.mimeType, "content-length": String(loaded.bytes.length), etag, "cache-control": "private, no-cache", "x-yaori-attachment-id": attachmentId, "x-content-type-options": "nosniff" }); res.end(loaded.bytes); return true;
    }
    /** GET a chat's schedule, with its time zone. */
    private async scheduleOf(req: IncomingMessage, res: ServerResponse, auth: IndependentCharacterAuth, encodedChatId: string): Promise<boolean> {
        if (!this.methodIs(req, res, "GET")) return true;
        const found = this.participantChat(res, auth, encodedChatId); if (!found) return true;
        json(res, 200, { ...(await chatSchedules.list(found.chatId)), timeZone: chatTimeZone(found.chatId) }); return true;
    }
    /**
     * T294: GET /api/independent-character/v1/chats/{id}/yaori-errors: Yaori's record of errors, for a Concierge or a Butler in
     * its individual chat (the chat of its own ID): `{ attachment, text }`, the file yaori-errors.txt of that chat. Its ETag is
     * the text's: a Character that has it already gets 304. Any other Character or chat: 404 (an empty record is answered too, saying it is empty).
     */
    private async errorRecordOf(req: IncomingMessage, res: ServerResponse, auth: IndependentCharacterAuth, encodedChatId: string): Promise<boolean> {
        if (!this.methodIs(req, res, "GET")) return true;
        const found = this.participantChat(res, auth, encodedChatId); if (!found) return true;
        const record = found.chatId === auth.entry.instanceId && found.chat.kind === "individual" ? this.hooks.errorRecord?.(auth.entry.instanceId) ?? null : null;
        if (!record) { json(res, 404, errorBody("no_error_record", "There is no record of Yaori's errors for this Character in this chat.", false)); return true; }
        if (req.headers["if-none-match"] === record.etag) { res.writeHead(304, { etag: record.etag, "cache-control": "private, no-cache" }); res.end(); return true; }
        const { attachment, text } = await record.file();
        res.writeHead(200, { "content-type": "application/json; charset=utf-8", etag: record.etag, "cache-control": "private, no-cache" });
        res.end(JSON.stringify({ attachment, text }));
        return true;
    }
    /** v0.8.19.238: a Character's request: a chat's lorebook (handleLorebookRequest) or any other (handle8010Request). */
    async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
        return await this.handleLorebookRequest(req, res) || await this.handle8010Request(req, res);
    }
    /**
     * v0.8.19.238: GET /api/independent-character/v1/chats/{id}/lorebook: the chat's lorebook for a Character taking part in it
     * (chat-lorebook.ts). Its ETag is the revision: a Character that has it already gets 304. Not this path: false.
     */
    async handleLorebookRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
        const match = /^\/api\/independent-character\/v1\/chats\/([^/]+)\/lorebook$/u.exec(new URL(req.url ?? "/", "http://127.0.0.1").pathname);
        if (!match) return false;
        const auth = this.authenticate(req, res); if (!auth) return true;
        if (req.method !== "GET") { json(res, 405, errorBody("method_not_allowed", "Only GET is allowed.", false)); return true; }
        const chatId = decodeURIComponent(match[1]!); reloadChats(true); const chat = CHATS[chatId];
        if (!chat) { json(res, 404, errorBody("chat_not_found", "Chat not found.", false)); return true; }
        if (!chat.participantIds.includes(auth.entry.instanceId)) { json(res, 403, errorBody("not_participant", "Independent Character is not a current participant of this chat.", false)); return true; }
        const document = await chatLorebooks.get(chatId), etag = `"lorebook-${document.revision}"`;
        if (req.headers["if-none-match"] === etag) { res.writeHead(304, { etag, "cache-control": "private, no-cache" }); res.end(); return true; }
        res.writeHead(200, { "content-type": "application/json; charset=utf-8", etag, "cache-control": "private, no-cache" }); res.end(JSON.stringify(document));
        return true;
    }
    independentCharacterStatus(): IndependentCharacterStatus[] {
        // v0.8.13.59: the producer as each Character declared it (Akane Chat's record of it).
        const producers = registeredCharacterProducers();
        return this.entries.map((entry) => { const producer = producers.get(entry.instanceId); return { ...this.statusFor(entry), capabilities: [...this.statusFor(entry).capabilities], pendingMessageDeliveries: this.state.pendingMessageDeliveries.filter((item) => item.instanceId === entry.instanceId).length, ...(producer ? { producerUserId: producer } : {}) }; });
    }
    independentCharacterStatusFor(instanceId: string): IndependentCharacterStatus | null { const entry = this.entries.find((item) => item.instanceId === instanceId); return entry ? { ...this.statusFor(entry), capabilities: [...this.statusFor(entry).capabilities], pendingMessageDeliveries: this.state.pendingMessageDeliveries.filter((item) => item.instanceId === entry.instanceId).length } : null; }
    chatConnected(chat: ChatDefinition): boolean { return chat.participantIds.length > 0 && chat.participantIds.every((id) => this.statuses.get(id)?.connected === true); }
    dispatchSummary(chatId: string): { status: "queued" | "partial" | "unavailable"; targets: string[]; unavailable: string[] } {
        reloadChats(true); const targets = [...(CHATS[chatId]?.participantIds ?? [])]; const unavailable = targets.filter((id) => !this.statuses.get(id)?.connected); return { status: targets.length === 0 || unavailable.length === targets.length ? "unavailable" : unavailable.length ? "partial" : "queued", targets, unavailable };
    }
    /**
     * Character management (v0.8.9.3.0): forward an admin request to the Character's own management API.
     * Akane Chat never writes Character files; the Character validates and applies the change itself.
     */
    async manageCharacter(instanceId: string, request: { method: "GET" | "PUT" | "POST"; subpath: string; query?: string; body?: Buffer; contentType?: string }): Promise<{ status: number; contentType: string; body: Buffer }> {
        const entry = this.entries.find((item) => item.instanceId === instanceId);
        if (!entry) throw Object.assign(new Error(`Character ${instanceId} is not registered.`), { status: 404 });
        if (!CHARACTER_MANAGEMENT_SUBPATHS.has(request.subpath)) throw Object.assign(new Error("Unknown character management endpoint."), { status: 404 });
        // v0.8.10.9: the Character's Active Context is only ever read, never changed, by Akane Chat.
        if (request.subpath === "cognition" && request.method !== "GET") throw Object.assign(new Error("The cognition status is read-only."), { status: 405 });
        // v0.8.10.15: the card PNG is only exported (read), never written through this path.
        if (request.subpath === "character/card.png" && request.method !== "GET") throw Object.assign(new Error("The card export is read-only."), { status: 405 });
        // v0.8.15.121: POST only to connect or disconnect a venue or to check its settings.
        if ((request.method === "POST") !== characterManagementPostOnly(request.subpath)) throw Object.assign(new Error("Method not allowed for this character management endpoint."), { status: 405 });
        const url = `${entry.baseUrl}/api/independent-character/v1/manage/${request.subpath}${request.query ? `?${request.query}` : ""}`;
        // v0.8.19.179: with Node's own HTTP client (management-request.ts), not fetch: a trial reply of [Compare AI models] comes when the
        // reply is finished, and Node's fetch gave up by itself after 300 s ("fetch failed") while the Character went on
        try {
            return await requestCharacter(url, {
                method: request.method,
                headers: { ...this.authHeaders(entry), accept: request.subpath === "character/card.png" ? "image/png" : "application/json", ...(request.contentType ? { "content-type": request.contentType } : {}) },
                ...(request.body ? { body: request.body } : {}),
                // Settings changes re-initialize the Character's memory workers, which can take a while; a test picture by a local image server longer (v0.8.15.177).
                timeoutMs: managementTimeoutMs(request.subpath),
            });
        } catch (error) {
            throw Object.assign(new Error(`Character ${instanceId} is not reachable: ${error instanceof Error ? error.message : String(error)}`), { status: 503 });
        }
    }
    /** v0.8.10.5.4: the Character's current name, as it reported it (known while it is or was connected). */
    /**
     * T330: the time zone was set with a chat window's 🌐. For all chats (chatId null): every connected Character is told the chat
     * window (user.changed carries it) and, as the chats without a zone of their own follow it, each chat's calendar with its zone;
     * for one chat: that chat's calendar with its zone.
     */
    async notifyTimeZoneChanged(chatId: string | null): Promise<void> {
        if (chatId !== null) { await this.broadcastScheduleChanged(chatId); return; }
        const payload = { activeUser: activeUserSnapshot(), chatWindow: chatWindowSnapshot() };
        await Promise.allSettled(this.entries.filter((entry) => this.statuses.get(entry.instanceId)?.connected).map((entry) => this.sendEvent(entry.instanceId, "user.changed", payload)));
        reloadChats(true);
        await Promise.allSettled(Object.keys(CHATS).map((id) => this.sendScheduleChanged(id)));
    }
    /**
     * v0.8.10.9.2: tell every connected Character that the USER was switched, so its next speech (even one it starts
     * itself) is addressed to the new USER. A Character that is offline gets the USER with its next bootstrap.
     */
    async notifyActiveUserChanged(): Promise<void> {
        const activeUser = activeUserSnapshot(); if (!activeUser) return;
        await Promise.allSettled(this.entries.filter((entry) => this.statuses.get(entry.instanceId)?.connected).map((entry) => this.sendEvent(entry.instanceId, "user.changed", { activeUser })));
    }
    /** What the chat header shows for one participant: its name, whether it is connected and the model it reports. */
    participantDisplay(instanceId: string): { connected: boolean; characterName?: string; model?: IndependentCharacterModelInfo } {
        const status = this.statuses.get(instanceId);
        return { connected: status?.connected === true, ...(this.characterNameFor(instanceId) ? { characterName: this.characterNameFor(instanceId) } : {}), ...(status?.model ? { model: { ...status.model } } : {}) };
    }
    /** A Character not connected since Akane Chat started is named as it last spoke in this chat (as in the chat header). */
    async participantsOf(chat: ChatDefinition, history?: readonly StoredMessage[]): Promise<ChatParticipant[]> {
        // v0.8.15.113 (E110-03): a name not reported yet comes from the talk list's digest (each speaker's last message
        // with a name, kept while the record does not change) rather than from reading the whole record each time.
        const named = history ? [...history].reverse() : chat.participantIds.some((id) => !this.characterNameFor(id)) ? [...(await chatDigest(chat.id).catch(() => null))?.lastNamedBySpeaker ?? []] : [];
        const spoken = (id: string) => named.find((item) => item.speakerId === id && item.speakerName?.trim())?.speakerName?.trim();
        return chatParticipants(chat, (id) => this.characterNameFor(id) ?? spoken(id), (id) => this.statuses.get(id)?.birthDate);
    }
    /** chat.sync to every Character of the chats a USER is a member of (after the USER's name or birth date changed). */
    async broadcastUserChats(userId: string): Promise<void> {
        reloadChats(true);
        await Promise.allSettled(Object.values(CHATS).filter((chat) => chat.userIds.includes(userId)).map((chat) => this.broadcastChatSync(chat.id)));
    }
    characterNameFor(instanceId: string): string | undefined { const name = this.statuses.get(instanceId)?.characterName; return name?.trim() ? name.trim() : undefined; }
    /** v0.8.11.3: may the Active Context hover be shown for this Character (its reported card setting)? Off when unknown. */
    /** v0.8.19.122: whether this Character's inner talk (and its model's reasoning) is shown under its replies (its own setting). */
    innerTalkEnabled(instanceId: string): boolean {
        return this.entries.some((entry) => entry.instanceId === instanceId) && this.statuses.get(instanceId)?.showInnerTalk === true;
    }
    activeContextHoverEnabled(instanceId: string): boolean {
        return this.entries.some((entry) => entry.instanceId === instanceId) && this.statuses.get(instanceId)?.activeContextHover === true;
    }
    publicSummary() { const statuses = this.independentCharacterStatus(); return { connected: statuses.some((item) => item.connected), dispatch: statuses.length ? "enabled" : "unconfigured", protocol: YAORI_INDEPENDENT_CHARACTER_PROTOCOL, instances: statuses.map(({ tokenEnv: _tokenEnv, ...item }) => item) }; }
}
