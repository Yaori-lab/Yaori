import type { IncomingMessage, ServerResponse } from "node:http";
import {
    YAORI_INDEPENDENT_CHARACTER_PROTOCOL,
    authenticateIndependentCharacterRequest,
    resolveIndependentCharacterHandshakeConfig,
    characterInterfaceCodeOf,
    characterInterfaceError,
    independentCharacterErrorBody,
    independentCharacterJson,
    independentCharacterPublicAvatar,
    readIndependentCharacterJson,
} from "./independent-character-handshake.ts";
import { getIndependentCharacterInterfaceConfig, getServicePortsConfig } from "./config.ts";
import { applyCanonicalConversationLanguage } from "./conversation-language.ts";
import {
    AkaneChatState,
    validateCanonicalAttachments,
    type KnownChat,
    type AkaneChatActiveUser,
    type IndependentCharacterBootstrapSnapshot,
    type IndependentCharacterHistoryPage,
} from "./akane-chat-state.ts";

const INBOX_PATH = "/api/independent-character/v1/inbox";
const HISTORY_PAGE_LIMIT = 500;
const RETRY_DELAY_MS = 5_000;
const REQUEST_TIMEOUT_MS = 3_000;
const EVENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export type IndependentCharacterEventEnvelope = {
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

export type ChatConnectionState = "disconnected" | "connecting" | "syncing" | "connected";

export type ChatConnectionSnapshot = {
    state: ChatConnectionState;
    source: string;
    lastError: string | null;
};

export type IndependentCharacterPhase2Hooks = {
    /**
     * v0.8.13.58: the Character remembers messages of the bulletin board it reads (data/chats). Called before the inbox
     * answers, so an accepted message is remembered. Remembering the same message again changes nothing. `fresh`: the
     * Character's own IDs of the messages newly remembered (or, for its own utterance coming back, newly linked).
     */
    rememberMessages?: (chatId: string, messages: readonly Record<string, unknown>[]) => Promise<{ appended: number; fresh: string[] }>;
    /**
     * v0.8.13.58: the latest messages the Character remembers from this chat's bulletin board (their Akane Chat IDs, newest
     * first, up to 50). Catching up after a reconnect asks Akane Chat for what follows them (3, then 10, then 50); none
     * remembered at all (a new chat) reads it from its start.
     */
    rememberedMessageIds?: (chatId: string) => Promise<string[]>;
    /** Akane Chat bootstrap/history catch-up completed. This is connector state, not Character lifecycle. */
    onConnected?: (chats: readonly KnownChat[]) => void | Promise<void>;
    /**
     * v0.8.13.59: the chats the Character cannot read: none of the latest 50 board messages it remembers is in Akane
     * Chat's record any more. Such a chat is not read from its start (it may be huge); the Character says it cannot read
     * the chat (a failure for a system engineer). Called after onConnected on every connection (an empty list: all read).
     */
    onChatsUnreadable?: (chatIds: readonly string[]) => void | Promise<void>;
    onChatSync?: (chatId: string, active: boolean) => void | Promise<void>;
    /** After the inbox answered: `fresh` as from rememberMessages (empty: the Character already knew this message). */
    onMessageCommitted?: (event: IndependentCharacterEventEnvelope, fresh: readonly string[]) => void | Promise<void>;
    onTurnNudge?: (event: IndependentCharacterEventEnvelope) => void | Promise<void>;
    onSpeechCommitRejected?: (event: IndependentCharacterEventEnvelope) => void | Promise<void>;
    onScheduleChanged?: (event: IndependentCharacterEventEnvelope) => void | Promise<void>;
    onScheduleChangeRejected?: (event: IndependentCharacterEventEnvelope) => void | Promise<void>;
    /** An invitation to a group chat: recorded durably before the inbox answers (the Character decides later). */
    onChatInvitation?: (event: IndependentCharacterEventEnvelope) => void | Promise<void>;
    onChatInvitationRejected?: (event: IndependentCharacterEventEnvelope) => void | Promise<void>;
    /** Akane Chat's answer to this Character's chat.create.request. */
    onChatCreateAnswer?: (event: IndependentCharacterEventEnvelope) => void | Promise<void>;
    /** v0.8.13.2: the person's answer to this Character's cyberization.request (approved / declined), or Akane Chat's refusal (rejected). */
    onCyberizationAnswer?: (event: IndependentCharacterEventEnvelope) => void | Promise<void>;
    onScheduleReminder?: (event: IndependentCharacterEventEnvelope) => void | Promise<void>;
};

export function resolveAkaneChatBaseUrl(environment: NodeJS.ProcessEnv = process.env): string {
    // config/settings.json is validated strictly at configuration load; no implicit defaults here.
    const envName = getIndependentCharacterInterfaceConfig().akaneChatBaseUrlEnv;
    const port = getServicePortsConfig().akaneChat;
    const raw = environment[envName]?.trim() || `http://127.0.0.1:${port}`;
    const url = new URL(raw);
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1") {
        throw new Error(`${envName} must use http://127.0.0.1:<port> for yaori-independent-character/1.`);
    }
    url.pathname = url.pathname.replace(/\/$/u, "");
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/u, "");
}

function parseEnvelope(value: unknown, instanceId: string): IndependentCharacterEventEnvelope {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw characterInterfaceError("Expected an event object.", { status: 400, code: "malformed_request" });
    const raw = value as Record<string, unknown>;
    checkEnvelopeHeader(raw);
    checkEnvelopeTarget(raw, instanceId);
    return raw as IndependentCharacterEventEnvelope;
}

/** The event's own fields: its protocol, ID, type and time. */
function checkEnvelopeHeader(raw: Record<string, unknown>): void {
    if (raw.protocol !== YAORI_INDEPENDENT_CHARACTER_PROTOCOL) throw characterInterfaceError(`Event protocol must be ${YAORI_INDEPENDENT_CHARACTER_PROTOCOL}.`, { status: 426, code: "unsupported_protocol" });
    if (typeof raw.eventId !== "string" || !EVENT_ID_PATTERN.test(raw.eventId)) throw characterInterfaceError("eventId must be a UUID.", { status: 400, code: "invalid_event_id" });
    if (typeof raw.type !== "string" || !raw.type) throw characterInterfaceError("Event type is required.", { status: 400, code: "invalid_event_type" });
    if (typeof raw.occurredAt !== "string" || !Number.isFinite(Date.parse(raw.occurredAt))) throw characterInterfaceError("occurredAt must be an ISO 8601 timestamp.", { status: 400, code: "invalid_occurred_at" });
}

/** Whom and what the event is for: this Character's instance, its payload and its chat. */
function checkEnvelopeTarget(raw: Record<string, unknown>, instanceId: string): void {
    if (raw.instanceId !== instanceId) throw characterInterfaceError("Event instanceId does not match the authenticated Independent Character.", { status: 403, code: "instance_id_mismatch" });
    if (!raw.payload || typeof raw.payload !== "object" || Array.isArray(raw.payload)) throw characterInterfaceError("Event payload must be an object.", { status: 400, code: "invalid_payload" });
    if (raw.chatId !== undefined && (typeof raw.chatId !== "string" || !raw.chatId)) throw characterInterfaceError("chatId must be a non-empty string.", { status: 400, code: "invalid_chat_id" });
}

class AkaneChat8010Client {
    private readonly instanceId: string;
    private readonly token: string;
    readonly baseUrl: string;

    constructor(instanceId: string, token: string, baseUrl: string) {
        this.instanceId = instanceId;
        this.token = token;
        this.baseUrl = baseUrl;
    }

    private async getJson<T>(pathname: string): Promise<T> {
        const response = await fetch(`${this.baseUrl}${pathname}`, {
            method: "GET",
            headers: {
                accept: "application/json",
                authorization: `Bearer ${this.token}`,
                "x-yaori-protocol": YAORI_INDEPENDENT_CHARACTER_PROTOCOL,
            },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) {
            const text = await response.text().catch(() => "");
            throw Object.assign(new Error(`Akane Chat ${pathname} returned HTTP ${response.status}${text ? `: ${text.slice(0, 300)}` : ""}`), { status: response.status });
        }
        return await response.json() as T;
    }

    async publishAvatar(bytes: Buffer, expectedRevision: string): Promise<void> {
        const response = await fetch(`${this.baseUrl}/api/independent-character/v1/avatar`, {
            method: "PUT",
            headers: {
                accept: "application/json",
                authorization: `Bearer ${this.token}`,
                "x-yaori-protocol": YAORI_INDEPENDENT_CHARACTER_PROTOCOL,
                "content-type": "image/png",
            },
            body: bytes as Uint8Array<ArrayBuffer>,
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) { const text = await response.text().catch(() => ""); throw new Error(`Akane Chat avatar publish returned HTTP ${response.status}${text ? `: ${text.slice(0, 300)}` : ""}`); }
        const result = await response.json() as { protocol?: unknown; instanceId?: unknown; avatarRevision?: unknown };
        if (result.protocol !== YAORI_INDEPENDENT_CHARACTER_PROTOCOL || result.instanceId !== this.instanceId || result.avatarRevision !== expectedRevision) {
            throw new Error("Akane Chat public avatar acknowledgement does not match the published avatar.");
        }
    }

    async bootstrap(): Promise<IndependentCharacterBootstrapSnapshot> {
        const snapshot = await this.getJson<IndependentCharacterBootstrapSnapshot>("/api/independent-character/v1/bootstrap");
        if (snapshot.protocol !== YAORI_INDEPENDENT_CHARACTER_PROTOCOL) throw new Error(`Bootstrap protocol must be ${YAORI_INDEPENDENT_CHARACTER_PROTOCOL}.`);
        if (snapshot.instanceId !== this.instanceId) throw new Error(`Bootstrap instanceId ${snapshot.instanceId} does not match ${this.instanceId}.`);
        return snapshot;
    }

    /** One page of a chat's history: after a page cursor of this read, or after a message ID (the start of a catch-up). */
    async history(chatId: string, after: HistoryReadFrom): Promise<IndependentCharacterHistoryPage> {
        const query = new URLSearchParams({ limit: String(HISTORY_PAGE_LIMIT) });
        if (after && "cursor" in after) query.set("after", after.cursor);
        else if (after) for (const id of after.afterIds) query.append("afterId", id);
        const encodedChatId = encodeURIComponent(chatId);
        const page = await this.getJson<IndependentCharacterHistoryPage>(`/api/independent-character/v1/chats/${encodedChatId}/messages?${query.toString()}`);
        if (page.chatId !== chatId) throw new Error(`History response chatId ${page.chatId} does not match ${chatId}.`);
        return page;
    }
}

/** Where a history read starts: the next page of this read, after the first known of these messages, or the start. */
export type HistoryReadFrom = { cursor: string } | { afterIds: readonly string[] } | null;

/**
 * v0.8.13.59: the stages of remembered messages a catch-up names (newest first): the latest 3, then up to 10, then up to
 * 50. Each stage is one request (Akane Chat answers after the first it has).
 */
export const CATCH_UP_STAGES = [3, 10, 50] as const;

/** v0.8.13.59: none of the latest 50 board messages the Character remembers is in Akane Chat's record. */
export class ChatUnreadableError extends Error {
    readonly chatId: string;
    constructor(chatId: string, tried: number) {
        super(`Chat ${chatId} cannot be read: none of the latest ${tried} messages the Character remembers is in Akane Chat's record.`);
        this.name = "ChatUnreadableError";
        this.chatId = chatId;
    }
}

/**
 * v0.8.13.58: reads what was said in a chat since the latest message the Character remembers from it, and remembers
 * it. Nothing about the reading is kept: the next catch-up starts again from the Character's memory.
 * v0.8.13.59: a remembered message Akane Chat no longer has (deleted there) is skipped for earlier
 * ones in stages (3, then 10, then 50). If none of them is there, the chat is NOT read from its start (it may be huge):
 * ChatUnreadableError (a failure a system engineer must look at). Only a chat the Character remembers nothing of from
 * the board (a new chat) is read from its start.
 */
export async function catchUpChatHistory(
    chatId: string,
    read: (after: HistoryReadFrom) => Promise<IndependentCharacterHistoryPage>,
    rememberedIds: readonly string[],
    remember: (messages: readonly Record<string, unknown>[]) => Promise<number>,
): Promise<number> {
    let page = await firstPageAfter(chatId, read, rememberedIds);
    let appended = 0;
    for (;;) {
        checkHistoryPage(chatId, page);
        if (page.messages.length) appended += await remember(page.messages);
        if (!page.hasMore) return appended;
        const previous = page.nextCursor;
        if (!previous) throw new Error(`History cursor for ${chatId} did not advance while hasMore=true.`);
        page = await read({ cursor: previous });
        if (page.hasMore && page.nextCursor === previous) throw new Error(`History cursor for ${chatId} did not advance while hasMore=true.`);
    }
}

/**
 * 0.9.55.6 (T54, from catchUpChatHistory): the first page of what was said after the latest message the Character remembers
 * that the board still has, looked for in stages (3, then 10, then 50: a 409 is "not there", any other failure is thrown); none
 * of them there: ChatUnreadableError. A chat it remembers nothing of is read from its start.
 */
async function firstPageAfter(chatId: string, read: (after: HistoryReadFrom) => Promise<IndependentCharacterHistoryPage>, rememberedIds: readonly string[]): Promise<IndependentCharacterHistoryPage> {
    if (!rememberedIds.length) return read(null);
    let from = 0;
    for (const upTo of CATCH_UP_STAGES) {
        const afterIds = rememberedIds.slice(from, upTo);
        from = upTo;
        if (!afterIds.length) break;
        try { return await read({ afterIds }); }
        catch (error) { if ((error as { status?: number }).status !== 409) throw error; }
    }
    throw new ChatUnreadableError(chatId, Math.min(rememberedIds.length, CATCH_UP_STAGES.at(-1)!));
}

/** 0.9.55.6 (T54, from catchUpChatHistory): a page of the chat's history as the board gives it, each message looked at, before any is remembered. */
function checkHistoryPage(chatId: string, page: IndependentCharacterHistoryPage): void {
    if (!Array.isArray(page.messages)) throw new Error("History page messages must be an array.");
    if (typeof page.hasMore !== "boolean") throw new Error("History page hasMore is invalid.");
    for (const message of page.messages) {
        validateCanonicalAttachments(message);
        if (typeof message.id !== "string" || !message.id.trim()) throw new Error("Canonical message is missing id.");
        if (message.chatId !== chatId) throw new Error(`Canonical message ${message.id} has mismatched chatId.`);
    }
}

/**
 * v0.8.23.71 (T113; R10, R27): a committed message with an attachment reference that cannot be read is refused whole (the
 * inbox answers Akane Chat with the error) and the error is in the log; it is not remembered without its attachments.
 */
function refuseUnreadableAttachments(record: Record<string, unknown>, chatId: string): void {
    try { validateCanonicalAttachments(record); }
    catch (error) {
        console.error(`[ERROR] [IndependentCharacterIF] message.committed refused / chat=${chatId} / message=${String(record.id)} / ${error instanceof Error ? error.message : String(error)}`);
        throw error;
    }
}

/** v0.8.22.84 (R24, T54): what an inbox event leaves to do after the inbox answers it. */
type InboxOutcome = { resyncNeeded: boolean; fresh: string[]; chatSyncActive: boolean | null };

/** v0.8.22.84 (R24, T54): an event for a chat the Character is not in (as Akane Chat described it) is refused, to be sent again. */
function requireActiveChat(state: AkaneChatState, chatId: string): void {
    const chat = state.chat(chatId);
    if (!chat?.active) throw characterInterfaceError(`Chat ${chatId} is not active for this Independent Character.`, { status: 409, code: "chat_not_synced", retryable: true });
}

export class IndependentCharacterPhase2Controller {
    private state: AkaneChatState | null = null;
    private hooks: IndependentCharacterPhase2Hooks = {};
    private client: AkaneChat8010Client | null = null;
    private running = false;
    private inboxReady = false;
    private retryTimer: NodeJS.Timeout | null = null;
    private syncPromise: Promise<void> | null = null;
    private lastError: string | null = null;
    private connectionState: ChatConnectionState = "disconnected";

    setHooks(hooks: IndependentCharacterPhase2Hooks): void {
        this.hooks = hooks;
    }

    start(): void {
        if (this.running) return;
        this.running = true;
        const resolution = resolveIndependentCharacterHandshakeConfig();
        if (!resolution.ok) {
            this.lastError = resolution.reason;
            this.connectionState = "disconnected";
            return;
        }
        try {
            const baseUrl = resolveAkaneChatBaseUrl();
            // v0.8.13.58: nothing to restore: what the Character knows of its chats is its memory; the connection state is
            // filled from Akane Chat when it connects.
            this.state = new AkaneChatState(resolution.config.instanceId);
            this.client = new AkaneChat8010Client(resolution.config.instanceId, resolution.config.token, baseUrl);
            this.inboxReady = true;
            this.kick();
        } catch (error) {
            this.lastError = error instanceof Error ? error.message : String(error);
            this.connectionState = "disconnected";
        }
    }

    stop(): void {
        this.running = false;
        this.inboxReady = false;
        this.connectionState = "disconnected";
        if (this.retryTimer) clearTimeout(this.retryTimer);
        this.retryTimer = null;
    }

    private scheduleRetry(): void {
        if (!this.running || this.retryTimer) return;
        this.retryTimer = setTimeout(() => {
            this.retryTimer = null;
            this.kick();
        }, RETRY_DELAY_MS);
        this.retryTimer.unref?.();
    }

    /** Publish the current avatar to Akane Chat now (after the Character's image was replaced). */
    async republishAvatar(): Promise<void> {
        if (!this.client) return;
        const resolution = resolveIndependentCharacterHandshakeConfig();
        if (!resolution.ok) return;
        const avatar = independentCharacterPublicAvatar(resolution.config.characterId);
        await this.client.publishAvatar(avatar.bytes, avatar.revision);
    }

    kick(): void {
        if (!this.running || !this.client || !this.state || this.syncPromise) return;
        this.syncPromise = this.syncNow().finally(() => { this.syncPromise = null; });
    }

    private async catchUp(chatId: string): Promise<number> {
        const client = this.client!;
        return await catchUpChatHistory(chatId, (after) => client.history(chatId, after),
            await this.hooks.rememberedMessageIds?.(chatId) ?? [],
            async (messages) => (await this.hooks.rememberMessages?.(chatId, messages))?.appended ?? 0);
    }

    private async syncNow(): Promise<void> {
        if (!this.client || !this.state) return;
        this.connectionState = "connecting";
        try {
            const resolution = resolveIndependentCharacterHandshakeConfig();
            if (!resolution.ok) throw new Error(resolution.reason);
            const avatar = independentCharacterPublicAvatar(resolution.config.characterId);
            await this.client.publishAvatar(avatar.bytes, avatar.revision);
            const bootstrap = await this.client.bootstrap();
            this.state.applyBootstrap(bootstrap);
            for (const chat of bootstrap.chats) applyCanonicalConversationLanguage(chat.id, chat.conversationLanguage);
            this.connectionState = "syncing";
            const unreadable: string[] = [];
            for (const chat of this.state.activeChats()) {
                try { await this.catchUp(chat.id); }
                catch (error) {
                    if (!(error instanceof ChatUnreadableError)) throw error;
                    // v0.8.13.59: the other chats go on; this one is reported (by the Character, in the chat).
                    console.error(`[IndependentCharacterIF] phase=2-history-sync / chat=${chat.id} / status=unreadable / ${error.message} A system engineer must look at it.`);
                    unreadable.push(chat.id);
                }
            }
            this.lastError = null;
            this.connectionState = "connected";
            await this.hooks.onConnected?.(this.state.activeChats());
            await this.hooks.onChatsUnreadable?.(unreadable);
            console.log(`[IndependentCharacterIF] phase=2-history-sync / status=connected / source=${this.client.baseUrl} / chats=${this.state.activeChats().length}`);
        } catch (error) {
            this.lastError = error instanceof Error ? error.message : String(error);
            this.connectionState = "disconnected";
            console.warn(`[IndependentCharacterIF] phase=2-history-sync / status=disconnected / ${this.lastError}`);
            this.scheduleRetry();
        }
    }

    /**
     * v0.8.22.84 (R24, T54: handleInbox, 68, by its roles): what an inbox event does to the connection's state and the hooks,
     * before the inbox answers it; what is to be done after the answer.
     */
    private async applyInboxEvent(state: AkaneChatState, envelope: IndependentCharacterEventEnvelope): Promise<InboxOutcome> {
        // Akane Chat's language selection for the chat travels with chat.sync and message.committed.
        const languageChatId = envelope.chatId ?? (typeof envelope.payload.id === "string" ? envelope.payload.id : null);
        if (languageChatId && (envelope.type === "chat.sync" || envelope.type === "message.committed")) {
            applyCanonicalConversationLanguage(languageChatId, envelope.payload.conversationLanguage);
        }
        if (envelope.type === "chat.sync") {
            const result = state.applyChatSync(envelope.payload);
            return { resyncNeeded: result.active, fresh: [], chatSyncActive: result.active };
        }
        if (envelope.type === "message.committed") return { resyncNeeded: false, fresh: await this.committedMessage(state, envelope), chatSyncActive: null };
        await this.otherInboxEvent(state, envelope);
        return { resyncNeeded: false, fresh: [], chatSyncActive: null };
    }

    /** v0.8.22.84 (R24, T54): a message committed in a chat, remembered before the inbox answers; the ids of the new ones. */
    private async committedMessage(state: AkaneChatState, envelope: IndependentCharacterEventEnvelope): Promise<string[]> {
        if (!envelope.chatId) throw characterInterfaceError("message.committed requires chatId.", { status: 400, code: "invalid_chat_id" });
        requireActiveChat(state, envelope.chatId);
        state.applyActiveUser(envelope.payload.activeUser);
        state.applyChatWindow(envelope.payload.chatWindow); // T322
        const message = envelope.payload.message;
        if (!message || typeof message !== "object" || Array.isArray(message)) throw new Error("message.committed payload.message is invalid.");
        const record = message as Record<string, unknown>;
        if (typeof record.id !== "string" || !record.id.trim()) throw new Error("Canonical message is missing id.");
        if (record.chatId !== envelope.chatId) throw new Error(`Canonical message ${record.id} has mismatched chatId.`);
        refuseUnreadableAttachments(record, envelope.chatId);
        const fresh = (await this.hooks.rememberMessages?.(envelope.chatId, [record]))?.fresh ?? [];
        return fresh;
    }

    /** v0.8.22.84 (R24, T54): the events other than chat.sync and message.committed (an unknown one is refused). */
    private async otherInboxEvent(state: AkaneChatState, envelope: IndependentCharacterEventEnvelope): Promise<void> {
        if (envelope.type === "turn.nudge") return this.turnNudge(state, envelope);
        if (envelope.type === "user.changed") {
            // v0.8.10.9.2: the USER was switched in Akane Chat. T330: or the time zone for all chats was set with the chat window's 🌐.
            state.applyActiveUser(envelope.payload.activeUser);
            state.applyChatWindow(envelope.payload.chatWindow);
            return;
        }
        if (await this.answerEvent(envelope) || await this.scheduleEvent(envelope)) return;
        throw characterInterfaceError(`Event type ${envelope.type} is not enabled in the current Independent Character phase.`, { status: 400, code: "unsupported_event_type" });
    }

    /** v0.8.22.84 (R24, T54): Akane Chat nudges the Character to take its turn in a chat. */
    private async turnNudge(state: AkaneChatState, envelope: IndependentCharacterEventEnvelope): Promise<void> {
        if (!envelope.chatId) throw characterInterfaceError("turn.nudge requires chatId.", { status: 400, code: "invalid_chat_id" });
        requireActiveChat(state, envelope.chatId);
        if (!this.hooks.onTurnNudge) throw characterInterfaceError("turn.nudge handler is not ready.", { status: 503, code: "turn_nudge_not_ready", retryable: true });
        // v0.8.10.9.2: the USER may have been switched without a message in between.
        state.applyChatWindow(envelope.payload?.chatWindow); // T322
        state.applyActiveUser(envelope.payload?.activeUser);
        await this.hooks.onTurnNudge(envelope);
    }

    /** v0.8.22.84 (R24, T54): Akane Chat's answers to what the Character asked for, and its invitations (false: not one of them, or no hook). */
    private async answerEvent(envelope: IndependentCharacterEventEnvelope): Promise<boolean> {
        if (envelope.type === "speech.commit.rejected" && this.hooks.onSpeechCommitRejected) {
            await this.hooks.onSpeechCommitRejected(envelope);
        } else if (envelope.type === "chat.invitation" && this.hooks.onChatInvitation) {
            await this.hooks.onChatInvitation(envelope);
        } else if ((envelope.type === "chat.create.result" || envelope.type === "chat.create.rejected") && this.hooks.onChatCreateAnswer) {
            await this.hooks.onChatCreateAnswer(envelope);
        } else if (["cyberization.approved", "cyberization.declined", "cyberization.rejected"].includes(envelope.type)) {
            if (!this.hooks.onCyberizationAnswer) throw characterInterfaceError("Cyberization answers are not ready.", { status: 503, code: "cyberization_not_ready", retryable: true });
            await this.hooks.onCyberizationAnswer(envelope);
        } else if (envelope.type === "chat.invitation.rejected" && this.hooks.onChatInvitationRejected) {
            await this.hooks.onChatInvitationRejected(envelope);
        } else return false;
        return true;
    }

    /** v0.8.22.84 (R24, T54): the schedule's events, each in a chat (false: not one of them, or no hook). */
    private async scheduleEvent(envelope: IndependentCharacterEventEnvelope): Promise<boolean> {
        if (envelope.type === "schedule.changed" && this.hooks.onScheduleChanged) {
            if (!envelope.chatId) throw characterInterfaceError("schedule.changed requires chatId.", { status: 400, code: "invalid_chat_id" });
            await this.hooks.onScheduleChanged(envelope);
        } else if (envelope.type === "schedule.change.rejected" && this.hooks.onScheduleChangeRejected) {
            if (!envelope.chatId) throw characterInterfaceError("schedule.change.rejected requires chatId.", { status: 400, code: "invalid_chat_id" });
            await this.hooks.onScheduleChangeRejected(envelope);
        } else if (envelope.type === "schedule.reminder" && this.hooks.onScheduleReminder) {
            if (!envelope.chatId) throw characterInterfaceError("schedule.reminder requires chatId.", { status: 400, code: "invalid_chat_id" });
            await this.hooks.onScheduleReminder(envelope);
        } else return false;
        return true;
    }

    /** v0.8.22.84 (R24, T54): what follows the inbox's answer: the chat's sync, the committed message, a new sync of the history. */
    private async afterInboxAnswer(envelope: IndependentCharacterEventEnvelope, outcome: InboxOutcome): Promise<void> {
        if (envelope.type === "chat.sync" && outcome.chatSyncActive !== null) {
            const syncedChatId = envelope.chatId ?? (typeof envelope.payload.id === "string" ? envelope.payload.id : null);
            if (syncedChatId) await this.hooks.onChatSync?.(syncedChatId, outcome.chatSyncActive);
        }
        if (envelope.type === "message.committed") await this.hooks.onMessageCommitted?.(envelope, outcome.fresh);
        if (outcome.resyncNeeded) this.kick();
    }

    async handleInbox(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
        const pathname = (req.url ?? "").split("?", 1)[0] ?? "";
        if (pathname !== INBOX_PATH) return false;
        if (req.method !== "POST") {
            independentCharacterJson(res, 405, independentCharacterErrorBody("method_not_allowed", "Only POST is allowed for this endpoint.", false));
            return true;
        }
        const resolution = resolveIndependentCharacterHandshakeConfig();
        const config = authenticateIndependentCharacterRequest(req, res, resolution);
        if (!config) return true;
        if (!this.inboxReady || !this.state) {
            independentCharacterJson(res, 503, independentCharacterErrorBody("independent_character_not_ready", "Independent Character Phase 2 inbox is not ready.", true));
            return true;
        }
        const state = this.state;

        try {
            const envelope = parseEnvelope(await readIndependentCharacterJson(req), config.instanceId);
            if (state.seenEvent(envelope.eventId)) {
                independentCharacterJson(res, 202, { accepted: true, duplicate: true, eventId: envelope.eventId });
                return true;
            }
            const outcome = await this.applyInboxEvent(state, envelope);
            state.noteEvent(envelope.eventId);
            independentCharacterJson(res, 202, { accepted: true, duplicate: false, eventId: envelope.eventId });
            await this.afterInboxAnswer(envelope, outcome);
            return true;
        } catch (error) {
            const typed = error as Error & { status?: number; code?: string; retryable?: boolean };
            independentCharacterJson(res, typed.status ?? 400, independentCharacterErrorBody(characterInterfaceCodeOf(error), typed.message, typed.retryable ?? false));
            return true;
        }
    }

    /** A chat as Akane Chat described it in this connection (null: not told about it since the Character started). */
    knownChat(chatId: string): KnownChat | null {
        return this.state?.chat(chatId) ?? null;
    }

    /** T322: whether Akane Chat draws ```mermaid blocks as diagrams, as it last said (false before it said). */
    drawsDiagrams(): boolean {
        return this.state?.drawsDiagrams() ?? false;
    }
    activeUser(): AkaneChatActiveUser | null {
        return this.state?.activeUser() ?? null;
    }

    /** Every chat told about since the Character started, including ones it left (active=false). */
    knownChats(): readonly KnownChat[] {
        return this.state?.allChats() ?? [];
    }

    activeChats(): readonly KnownChat[] {
        return this.state?.activeChats() ?? [];
    }

    connectionSnapshot(): ChatConnectionSnapshot {
        return { state: this.connectionState, source: this.client?.baseUrl ?? "unconfigured", lastError: this.lastError };
    }

    summary(): string {
        const source = this.client?.baseUrl ?? "unconfigured";
        return `[IndependentCharacterIF] phase=2-history-sync / source=${source} / connection=${this.connectionState} / inbox=${this.inboxReady ? "enabled" : "disabled"}${this.lastError ? ` / lastError=${this.lastError}` : ""}`;
    }
}
