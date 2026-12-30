import { setConfiguredTimeZone } from "./time-zone.ts";
import { YAORI_INDEPENDENT_CHARACTER_PROTOCOL } from "./independent-character-handshake.ts";
import { checkAttachmentRef } from "./attachment-ref.ts";

/**
 * v0.8.13.58: the Character keeps no copy of the bulletin board (data/chat-mirror is gone).
 * What it said and read is its memory (data/chats); the groups it takes part in are its record in data/groups; the
 * calendar and reminders are in data/schedules; the attachments it read are in data/attachments. This module holds
 * only what Akane Chat tells it about the connection right now (in memory, never written to disk): which chats it is in
 * with whom, and the USER currently selected. It is filled again from bootstrap and chat.sync whenever it connects.
 */

export type AkaneChatActiveUser = {
    id: string;
    name: string;
    birthDate?: string;
    sex?: string;
    profile?: string;
    multipleUsers?: boolean;
    users?: { name: string; birthDate?: string; sex?: string }[];
};

/** Akane Chat's USER data is untrusted input: only the known fields, with the expected types, are kept. */
export function sanitizeActiveUser(value: unknown): AkaneChatActiveUser | null {
    const user = value as Partial<AkaneChatActiveUser> | null;
    if (!user || typeof user.id !== "string" || !user.id || typeof user.name !== "string" || !user.name) return null;
    return { id: user.id, name: user.name, ...(typeof user.birthDate === "string" ? { birthDate: user.birthDate } : {}), ...(typeof user.sex === "string" ? { sex: user.sex } : {}),
        ...(typeof user.profile === "string" ? { profile: user.profile } : {}), ...(typeof user.multipleUsers === "boolean" ? { multipleUsers: user.multipleUsers } : {}),
        ...(Array.isArray(user.users) ? { users: user.users.filter((item) => item && typeof item.name === "string" && item.name).slice(0, 100)
            .map((item) => ({ name: item.name, ...(typeof item.birthDate === "string" ? { birthDate: item.birthDate } : {}), ...(typeof item.sex === "string" ? { sex: item.sex } : {}) })) } : {}) };
}

/**
 * Someone taking part in a chat, as Akane Chat tells it: an ID and a name. Nothing says whether the person is a
 * Character or a USER. birthDate is there when Akane Chat knows it (used by the age safeguards).
 */
export type ChatParticipantInfo = { id: string; name: string; birthDate?: string };

/** Akane Chat's participants list is untrusted input: only well-formed entries with the known fields are kept. */
export function sanitizeParticipants(value: unknown): ChatParticipantInfo[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const seen = new Set<string>(), result: ChatParticipantInfo[] = [];
    for (const raw of value.slice(0, 512)) {
        const item = raw as Partial<ChatParticipantInfo> | null;
        if (!item || typeof item.id !== "string" || !item.id || item.id.length > 120 || seen.has(item.id) || typeof item.name !== "string" || !item.name.trim()) continue;
        seen.add(item.id);
        result.push({ id: item.id, name: item.name.trim().slice(0, 200), ...(typeof item.birthDate === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(item.birthDate) ? { birthDate: item.birthDate } : {}) });
    }
    return result;
}

export type IndependentCharacterChatSnapshot = {
    id: string;
    title: string;
    kind: "individual" | "group";
    participantIds: string[];
    /** Everyone in the chat (this Character included), without kinds. */
    participants?: unknown;
    historyCursor: string | null;
    scheduleRevision?: number;
    /** Akane Chat's per-chat conversation language selection (applied by the phase-2 connector). */
    conversationLanguage?: unknown;
};

export type IndependentCharacterBootstrapSnapshot = {
    protocol: typeof YAORI_INDEPENDENT_CHARACTER_PROTOCOL;
    serverInstanceId: string;
    instanceId: string;
    activeUser: AkaneChatActiveUser;
    /** T322: what Akane Chat's chat window does with what the Character writes ({ diagrams }: ```mermaid blocks drawn as diagrams). */
    chatWindow?: unknown;
    chats: IndependentCharacterChatSnapshot[];
};

export type IndependentCharacterHistoryPage = {
    chatId: string;
    messages: Record<string, unknown>[];
    nextCursor: string | null;
    hasMore: boolean;
};

/** A chat as Akane Chat described it in this connection (active: the Character takes part in it now). */
export type KnownChat = {
    id: string;
    title: string;
    kind: "individual" | "group";
    participantIds: string[];
    participants?: ChatParticipantInfo[];
    scheduleRevision?: number;
    active: boolean;
};

/**
 * A committed message's attachment references are untrusted input: checked before the Character remembers them.
 * v0.8.23.2 (T101; no limit on size): any number of attachments (was at most 8).
 */
export function validateCanonicalAttachments(message: Record<string, unknown>): void {
    if (message.attachments === undefined) return;
    if (!Array.isArray(message.attachments)) throw new Error("Canonical message attachments must be an array.");
    for (const raw of message.attachments) checkAttachmentRef(raw, "Canonical attachment");
}

function validateChat(snapshot: IndependentCharacterChatSnapshot, instanceId: string): void {
    if (!snapshot.id || !snapshot.title) throw new Error("Bootstrap chat is missing id/title.");
    if (snapshot.kind !== "individual" && snapshot.kind !== "group") throw new Error(`Unsupported chat kind for ${snapshot.id}.`);
    if (!Array.isArray(snapshot.participantIds) || snapshot.participantIds.some((id) => typeof id !== "string" || !id)) {
        throw new Error(`Invalid participantIds for ${snapshot.id}.`);
    }
    if (!snapshot.participantIds.includes(instanceId)) throw new Error(`Bootstrap exposed chat ${snapshot.id} to non-participant Independent Character ${instanceId}.`);
}

const MAX_RECENT_EVENTS = 4096;

/** What Akane Chat said about this connection, in memory only. */
/**
 * The chat a chat.sync payload defines (from applyChatSync, T54): its id, title, kind and participant ids; an error when any of them
 * is missing or of another form (a participant id that is not a non-empty text included).
 */
function syncedChat(payload: Record<string, unknown>): Pick<KnownChat, "id" | "title" | "kind" | "participantIds"> {
    const id = typeof payload.id === "string" ? payload.id : "";
    const title = typeof payload.title === "string" ? payload.title : "";
    const kind = payload.kind === "individual" || payload.kind === "group" ? payload.kind : null;
    const participantIds = Array.isArray(payload.participantIds)
        ? payload.participantIds.filter((value): value is string => typeof value === "string" && Boolean(value))
        : [];
    if (!id || !title || !kind || participantIds.length !== (Array.isArray(payload.participantIds) ? payload.participantIds.length : -1)) {
        throw new Error("chat.sync payload is invalid.");
    }
    return { id, title, kind, participantIds };
}

export class AkaneChatState {
    private readonly instanceId: string;
    private readonly chats = new Map<string, KnownChat>();
    private user: AkaneChatActiveUser | null = null;
    private diagrams = false; // T322
    /**
     * Events already taken in during this run: Akane Chat may deliver an event again when its answer was lost. Every
     * handler is also safe to run twice (what it records is keyed by IDs); this only spares the Character a second
     * reaction to the same turn while it runs.
     */
    private readonly recentEvents = new Set<string>();

    constructor(instanceId: string) { this.instanceId = instanceId; }

    applyBootstrap(snapshot: IndependentCharacterBootstrapSnapshot): void {
        this.validateBootstrap(snapshot);
        this.replaceChats(snapshot.chats);
        this.user = sanitizeActiveUser(snapshot.activeUser);
        this.applyChatWindow(snapshot.chatWindow);
    }

    /** Checks the whole bootstrap before anything of it is taken in. */
    private validateBootstrap(snapshot: IndependentCharacterBootstrapSnapshot): void {
        if (snapshot.protocol !== YAORI_INDEPENDENT_CHARACTER_PROTOCOL) throw new Error(`Bootstrap protocol must be ${YAORI_INDEPENDENT_CHARACTER_PROTOCOL}.`);
        if (snapshot.instanceId !== this.instanceId) throw new Error(`Bootstrap instanceId ${snapshot.instanceId} does not match ${this.instanceId}.`);
        if (!snapshot.serverInstanceId) throw new Error("Bootstrap is missing serverInstanceId.");
        if (!snapshot.activeUser || typeof snapshot.activeUser.id !== "string" || typeof snapshot.activeUser.name !== "string") {
            throw new Error("Bootstrap activeUser is invalid.");
        }
        if (!Array.isArray(snapshot.chats)) throw new Error("Bootstrap chats must be an array.");
        for (const chat of snapshot.chats) validateChat(chat, this.instanceId);
    }

    /** The bootstrap's chats become the active ones; a chat known before and missing from it is kept as inactive. */
    private replaceChats(chats: IndependentCharacterBootstrapSnapshot["chats"]): void {
        const incoming = new Set<string>();
        for (const chat of chats) {
            incoming.add(chat.id);
            const participants = sanitizeParticipants(chat.participants);
            this.chats.set(chat.id, {
                id: chat.id, title: chat.title, kind: chat.kind, participantIds: [...chat.participantIds],
                ...(participants ? { participants } : {}),
                ...(chat.scheduleRevision !== undefined ? { scheduleRevision: chat.scheduleRevision } : {}),
                active: true,
            });
        }
        for (const [chatId, chat] of this.chats) if (!incoming.has(chatId)) this.chats.set(chatId, { ...chat, active: false });
    }

    /** chat.sync: the chat's definition now (active: whether this Character takes part in it). */
    applyChatSync(payload: Record<string, unknown>): { active: boolean } {
        const { id, title, kind, participantIds } = syncedChat(payload);
        const active = participantIds.includes(this.instanceId);
        const previous = this.chats.get(id);
        const participants = sanitizeParticipants(payload.participants);
        this.chats.set(id, {
            id, title, kind, participantIds: [...participantIds],
            ...(participants ? { participants } : {}),
            ...(previous?.scheduleRevision !== undefined ? { scheduleRevision: previous.scheduleRevision } : {}),
            active,
        });
        return { active };
    }

    /** Akane Chat's current USER (carried by bootstrap, message.committed, turn.nudge and user.changed). */
    applyActiveUser(value: unknown): void {
        const next = sanitizeActiveUser(value);
        if (next) this.user = next;
    }

    activeUser(): AkaneChatActiveUser | null { return this.user ? structuredClone(this.user) : null; }
    /**
     * T322: Akane Chat's chat window as it last said (bootstrap, message.committed, turn.nudge, user.changed): whether it draws
     * diagrams. T330: and the time zone set for all chats with its 🌐, which the Character's clock takes (time-zone.ts).
     */
    applyChatWindow(value: unknown): void {
        const told = value as { diagrams?: unknown; timeZone?: unknown } | null | undefined;
        if (typeof told?.diagrams === "boolean") this.diagrams = told.diagrams;
        setConfiguredTimeZone(told?.timeZone);
    }
    drawsDiagrams(): boolean { return this.diagrams; }
    chat(chatId: string): KnownChat | null { const chat = this.chats.get(chatId); return chat ? structuredClone(chat) : null; }
    /** Every chat told about in this run, including ones the Character left or that were deleted (active=false). */
    allChats(): KnownChat[] { return [...this.chats.values()].map((chat) => structuredClone(chat)); }
    activeChats(): KnownChat[] { return this.allChats().filter((chat) => chat.active && chat.participantIds.includes(this.instanceId)); }

    seenEvent(eventId: string): boolean { return this.recentEvents.has(eventId); }
    noteEvent(eventId: string): void {
        this.recentEvents.add(eventId);
        if (this.recentEvents.size > MAX_RECENT_EVENTS) this.recentEvents.delete(this.recentEvents.values().next().value!);
    }
}
