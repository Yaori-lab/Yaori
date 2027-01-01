import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { placeWritten, writeFileDurable } from "./durable-file.ts";
import { storedJson, storedObject } from "./stored-file.ts";

/**
 * v0.8.13.2: a Character's own wish to be cyberized (outbox cyberization.request { requestId, chatId }).
 *
 * Akane Chat only asks and passes the answer on: in the Character's 1:1 chat its producer sees "Go to the hospital?" with
 * YES / NO (a USER UI element, not a chat message). The answer goes to the Character's inbox as cyberization.approved or
 * cyberization.declined { requestId }, delivered until the Character takes it (also after it was offline). The Character
 * changes its own card itself; Akane Chat never edits it.
 *
 * Kept in data/cyberization-requests.json (atomic writes): pending requests, and answered ones until delivered.
 */
export type CyberizationRequestState = "pending" | "approved" | "declined";
export type CyberizationRequestEntry = {
    requestId: string;
    instanceId: string;
    chatId: string;
    requestedAt: string;
    state: CyberizationRequestState;
    answeredAt?: string;
    answeredBy?: string;
};
type CyberizationRequestFile = { version: 1; requests: CyberizationRequestEntry[] };
export const CYBERIZATION_REQUESTS_FILE = path.resolve("data/cyberization-requests.json");
const REQUEST_ID = /^[A-Za-z0-9._:-]{1,200}$/u;
const STATES = new Set<unknown>(["pending", "approved", "declined"]);

/** v0.8.15.149 (SA148-02): the file as read, or an error naming it (another version or shape is refused and left as it is). */
function parseRequestFile(raw: unknown, file: string): CyberizationRequestFile {
    const value = raw as Partial<CyberizationRequestFile> | null;
    if (!value || value.version !== 1 || !Array.isArray(value.requests)) throw new Error(`${file} is not a cyberization request file of version 1; it was not changed.`);
    for (const item of value.requests) {
        const entry = item as Partial<CyberizationRequestEntry> | null;
        if (!entry || typeof entry !== "object" || !hasRequestIdentity(entry) || !hasRequestState(entry)) {
            throw new Error(`${file} has an entry that is not a cyberization request; it was not changed.`);
        }
    }
    return { version: 1, requests: value.requests };
}
/** v0.8.23.65.1 (R24/T54: parseRequestFile, 19, by its parts): an entry's request ID, Character and chat, each of its shape. */
function hasRequestIdentity(entry: Partial<CyberizationRequestEntry>): boolean {
    return typeof entry.requestId === "string" && REQUEST_ID.test(entry.requestId) && typeof entry.instanceId === "string" && Boolean(entry.instanceId)
        && typeof entry.chatId === "string" && Boolean(entry.chatId);
}
/** v0.8.23.65.1 (R24/T54): an entry's time, state and answer (the answer's time and USER only when given, as strings). */
function hasRequestState(entry: Partial<CyberizationRequestEntry>): boolean {
    return typeof entry.requestedAt === "string" && STATES.has(entry.state)
        && (entry.answeredAt === undefined || typeof entry.answeredAt === "string") && (entry.answeredBy === undefined || typeof entry.answeredBy === "string");
}

/** A refused cyberization.request: the reason the Character is told (cyberization.rejected { requestId, reason }). */
export class CyberizationRequestError extends Error {
    readonly reason: "invalid_request" | "not_own_chat" | "already_pending";
    constructor(reason: CyberizationRequestError["reason"], message: string) { super(message); this.reason = reason; }
}

export class CyberizationRequests {
    private readonly file: string;
    private state: CyberizationRequestFile | null = null;
    private chain: Promise<unknown> = Promise.resolve();
    constructor(file = CYBERIZATION_REQUESTS_FILE) { this.file = file; }
    private serial<T>(work: (state: CyberizationRequestFile) => T, save = false): Promise<T> {
        const run = this.chain.then(async () => {
            if (!this.state) {
                const stored = storedJson(this.file, storedObject); // v0.8.20.13 (R10): the one entry; null only when there is no file
                this.state = stored === null ? { version: 1, requests: [] } : parseRequestFile(stored, this.file);
            }
            if (!save) return work(this.state);
            // v0.8.15.149 (SA148-01): a change is made on a copy, which becomes the state only once it is saved (until 148.1
            // a failed save left an answer in memory, and undelivered() handed it to the Character).
            const draft = structuredClone(this.state);
            const result = work(draft);
            await mkdir(path.dirname(this.file), { recursive: true });
            const temp = `${this.file}.${randomUUID()}.tmp`;
            await writeFileDurable(temp, `${JSON.stringify(draft, null, 2)}\n`, "utf8");
            await placeWritten(temp, this.file);
            this.state = draft;
            return result;
        });
        this.chain = run.catch(() => undefined);
        return run;
    }
    /**
     * Validates and records a request. The chat must be the Character's own 1:1 chat (its ID is the instance ID) with an
     * producer; at most one request per Character is pending. A repeat of the same requestId is harmless (false).
     */
    add(input: { instanceId: string; payload: Record<string, unknown>; chatId?: string; ownChat: (chatId: string) => boolean; nowMs?: number }): Promise<{ created: boolean; entry: CyberizationRequestEntry }> {
        const requestId = typeof input.payload.requestId === "string" ? input.payload.requestId : "";
        const chatId = typeof input.payload.chatId === "string" ? input.payload.chatId : "";
        return this.serial((state) => {
            if (!REQUEST_ID.test(requestId) || !chatId || (input.chatId !== undefined && input.chatId !== chatId)) {
                throw new CyberizationRequestError("invalid_request", "cyberization.request needs a requestId and the chatId of the Character's 1:1 chat.");
            }
            const same = state.requests.find((item) => item.instanceId === input.instanceId && item.requestId === requestId);
            if (same) return { created: false, entry: structuredClone(same) };
            if (chatId !== input.instanceId || !input.ownChat(chatId)) throw new CyberizationRequestError("not_own_chat", "A cyberization request can be made only in the Character's own 1:1 chat.");
            if (state.requests.some((item) => item.instanceId === input.instanceId && item.state === "pending")) {
                throw new CyberizationRequestError("already_pending", "This Character already has a pending cyberization request.");
            }
            const entry: CyberizationRequestEntry = { requestId, instanceId: input.instanceId, chatId, requestedAt: new Date(input.nowMs ?? Date.now()).toISOString(), state: "pending" };
            state.requests.push(entry);
            return { created: true, entry: structuredClone(entry) };
        }, true);
    }
    /** The pending request shown in this chat (null: none). */
    pendingFor(chatId: string): Promise<CyberizationRequestEntry | null> {
        return this.serial((state) => structuredClone(state.requests.find((item) => item.chatId === chatId && item.state === "pending") ?? null));
    }
    /** The USER's answer (YES: approved / NO: declined). null when there is no such pending request in this chat. */
    answer(chatId: string, requestId: string, approve: boolean, userId: string, nowMs = Date.now()): Promise<CyberizationRequestEntry | null> {
        return this.serial((state) => {
            const entry = state.requests.find((item) => item.chatId === chatId && item.requestId === requestId && item.state === "pending");
            if (!entry) return null;
            entry.state = approve ? "approved" : "declined"; entry.answeredAt = new Date(nowMs).toISOString(); entry.answeredBy = userId;
            return structuredClone(entry);
        }, true);
    }
    /** Answers not yet taken by the Character's inbox. */
    undelivered(): Promise<CyberizationRequestEntry[]> {
        return this.serial((state) => structuredClone(state.requests.filter((item) => item.state !== "pending")));
    }
    /** The Character took the answer: the request is done and forgotten here. */
    delivered(instanceId: string, requestId: string): Promise<void> {
        return this.serial((state) => { state.requests = state.requests.filter((item) => !(item.instanceId === instanceId && item.requestId === requestId && item.state !== "pending")); }, true);
    }
    /** A Character that is no longer registered: its requests are dropped. */
    forgetCharacter(instanceId: string): Promise<void> {
        return this.serial((state) => { state.requests = state.requests.filter((item) => item.instanceId !== instanceId); }, true);
    }
}

export const cyberizationRequests = new CyberizationRequests();
