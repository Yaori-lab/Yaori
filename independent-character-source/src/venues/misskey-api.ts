/**
 * v0.8.15.65: the Misskey HTTP API as the Character uses it — a JSON POST to `/api/<endpoint>` with the account token
 * as `i` (Misskey's own convention). No library: `fetch` with a timeout. Every call either returns the parsed body or
 * throws a MisskeyApiError that names the endpoint and the server's error code (never the token).
 */
import { connectionCause } from "../service-said.ts";
import { logClean } from "../autonomous-research-diagnostics.ts";
export const MISSKEY_REQUEST_TIMEOUT_MS = 5_000;

export class MisskeyApiError extends Error {
    readonly endpoint: string;
    readonly status: number;
    readonly code: string;
    constructor(endpoint: string, status: number, code: string, message: string) {
        super(`Misskey ${endpoint}: ${status} ${code}${message ? ` (${message})` : ""}`);
        this.name = "MisskeyApiError";
        this.endpoint = endpoint; this.status = status; this.code = code;
    }
}

/**
 * T106 (R13: the one rule of what Misskey text may carry into a log, a status or an answer): the account's token never,
 * as it is or URL-encoded, and nothing shaped like a credential (the common credential forms, URL query values:
 * logClean). Nothing is cut. Whatever the server or the system said goes through this before it leaves the venue.
 */
export function misskeySecretFree(text: string, token: string): string {
    let said = text;
    if (token) for (const form of new Set([token, encodeURIComponent(token)])) said = said.split(form).join("[token]");
    return logClean(said) ?? "";
}

export type MisskeyUser = { id: string; username: string; name: string | null; host: string | null };
export type MisskeyFile = { id: string; name: string; type: string; size: number; url: string | null };
/** A note as the API and the stream give it; only what the Character reads. `reply` and `renote` are one level deep. */
export type MisskeyNote = {
    id: string;
    createdAt: string;
    userId: string;
    user: MisskeyUser;
    text: string | null;
    cw: string | null;
    visibility: "public" | "home" | "followers" | "specified";
    replyId: string | null;
    renoteId: string | null;
    reply?: MisskeyNote | null;
    renote?: MisskeyNote | null;
    files?: MisskeyFile[];
    mentions?: string[];
    visibleUserIds?: string[];
};

/** v0.8.15.69: a `quote` notification: its own ID and time (the paging keys of the notifications API) and the quoting note. */
export type MisskeyQuoteNotification = { id: string; createdAt: string; note: MisskeyNote };

export type MisskeyClientOptions = { origin: string; token: string; timeoutMs?: number; fetchImpl?: typeof fetch };

/**
 * v0.8.15.121 (why it failed, on the spot, with its code): a request that never got an answer. `fetch` says
 * only "fetch failed"; the reason is in its cause (ECONNREFUSED, ENOTFOUND, a certificate code …). Code "timeout" when
 * the time ran out, else "unreachable"; the message starts with the system's code when there is one.
 */
export function misskeyTransportError(endpoint: string, error: unknown, timeoutMs: number, token = ""): MisskeyApiError {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) return new MisskeyApiError(endpoint, 0, "timeout", `no answer within ${timeoutMs / 1000} s`);
    // v0.8.22.91 (R13): the one reading of the cause (connectionCause); T106: without the token (misskeySecretFree)
    return new MisskeyApiError(endpoint, 0, "unreachable", misskeySecretFree(connectionCause(error) ?? (error instanceof Error ? error.message : String(error)), token));
}

export class MisskeyClient {
    private readonly origin: string;
    private readonly token: string;
    private readonly timeoutMs: number;
    private readonly fetchImpl: typeof fetch;
    constructor(options: MisskeyClientOptions) {
        this.origin = options.origin;
        this.token = options.token;
        this.timeoutMs = options.timeoutMs ?? MISSKEY_REQUEST_TIMEOUT_MS;
        this.fetchImpl = options.fetchImpl ?? fetch;
    }

    /** `wss://host/streaming?i=<token>` (or ws:// for an http server). */
    get streamingUrl(): string {
        const url = new URL("/streaming", this.origin);
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        url.searchParams.set("i", this.token);
        return url.toString();
    }

    async call<T = unknown>(endpoint: string, body: Record<string, unknown> = {}): Promise<T> {
        const parsed = await this.post(endpoint, { headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, i: this.token }) });
        return parsed as T;
    }

    /**
     * T106: the one request that carries the token (as `i` in the body). It goes to the configured server only: a
     * redirect is not followed (the body, token included, would go wherever the answer points), it is an error that
     * names where it pointed (the origin only), so the URL can be set to it. What the server or the system said is
     * cleared of the token before it is put in the error (misskeySecretFree).
     */
    private async post(endpoint: string, init: { headers?: Record<string, string>; body: string | FormData }): Promise<unknown> {
        let response: Response;
        try {
            response = await this.fetchImpl(`${this.origin}/api/${endpoint}`, { method: "POST", ...init, redirect: "manual", signal: AbortSignal.timeout(this.timeoutMs) });
        } catch (error) {
            throw misskeyTransportError(endpoint, error, this.timeoutMs, this.token);
        }
        if (response.status >= 300 && response.status < 400) {
            throw new MisskeyApiError(endpoint, response.status, "redirected", `the server points elsewhere (${redirectOrigin(response, this.origin)}); the token is sent only to ${this.origin}`);
        }
        return misskeyAnswer(endpoint, response, this.token);
    }

    /** The account the token belongs to. */
    me(): Promise<MisskeyUser> { return this.call<MisskeyUser>("i"); }
    /** The server's settings; the Character needs `maxNoteTextLength` and the name. */
    meta(): Promise<{ name: string | null; maxNoteTextLength: number }> { return this.call("meta", { detail: false }); }
    /** The home timeline: notes newer than `sinceId`, oldest first (Misskey's order with sinceId); at most `limit` (≤ 100). */
    homeTimeline(options: { sinceId?: string; limit?: number }): Promise<MisskeyNote[]> {
        return this.call<MisskeyNote[]>("notes/timeline", { limit: options.limit ?? 100, ...(options.sinceId ? { sinceId: options.sinceId } : {}) });
    }
    /** Notes that mention the account (mentions, replies, quotes), newer than `sinceId`, oldest first. */
    mentions(options: { sinceId?: string; limit?: number }): Promise<MisskeyNote[]> {
        return this.call<MisskeyNote[]>("notes/mentions", { limit: options.limit ?? 100, ...(options.sinceId ? { sinceId: options.sinceId } : {}) });
    }
    /**
     * v0.8.15.68: the account's `quote` notifications — the notes of others that quote its notes (needs
     * `read:notifications`; `markAsRead: false` so that reading them here does not mark them as read). v0.8.15.69
     * (GPT's finding): each notification with its own ID and time — the notifications API pages by NOTIFICATION IDs
     * (`untilId`: older than), not by note IDs, and it takes `limit` notifications of every kind before it keeps the
     * quotes, so a page with few quotes does not mean there are no older ones; the venue pages until the notifications
     * are older than what it remembers (misskey-venue.ts `fetchQuotes`). Newest first.
     */
    async quoteNotifications(options: { untilId?: string; limit?: number }): Promise<MisskeyQuoteNotification[]> {
        const notifications = await this.call<Array<{ id?: unknown; createdAt?: unknown; type?: unknown; note?: unknown }>>("i/notifications", { limit: options.limit ?? 100, includeTypes: ["quote"], markAsRead: false, ...(options.untilId ? { untilId: options.untilId } : {}) });
        return (Array.isArray(notifications) ? notifications : []).flatMap((item) => item && typeof item === "object" && typeof item.id === "string" && typeof item.createdAt === "string" && item.type === "quote" && item.note && typeof item.note === "object" && typeof (item.note as MisskeyNote).id === "string"
            ? [{ id: item.id, createdAt: item.createdAt, note: item.note as MisskeyNote }] : []);
    }
    /** The notes a note replies to, nearest parent first (up to `limit`, ≤ 100). */
    conversation(noteId: string, limit = 100): Promise<MisskeyNote[]> { return this.call<MisskeyNote[]>("notes/conversation", { noteId, limit }); }
    show(noteId: string): Promise<MisskeyNote> { return this.call<MisskeyNote>("notes/show", { noteId }); }
    /** v0.8.15.66: posts a note (a reply when `replyId` is given) and returns it as the server made it. */
    async createNote(body: { text: string; replyId?: string; visibility: MisskeyNote["visibility"]; visibleUserIds?: string[]; fileIds?: string[] }): Promise<MisskeyNote> {
        const result = await this.call<{ createdNote: MisskeyNote }>("notes/create", body);
        if (!result || typeof result !== "object" || !result.createdNote || typeof result.createdNote.id !== "string") throw new MisskeyApiError("notes/create", 200, "malformed_response", "no createdNote");
        return result.createdNote;
    }

    /**
     * v0.8.15.98: puts a file in the account's drive (`drive/files/create`, multipart with the token as `i`; needs
     * `write:drive`) for a note to carry (venue-files.ts).
     */
    async uploadFile(file: { name: string; type: string; bytes: Buffer }): Promise<MisskeyFile> {
        const endpoint = "drive/files/create";
        const form = new FormData();
        form.set("i", this.token);
        form.set("name", file.name);
        form.set("file", new Blob([new Uint8Array(file.bytes)], { type: `${file.type}; charset=utf-8` }), file.name);
        const parsed = await this.post(endpoint, { body: form });
        if (!parsed || typeof parsed !== "object" || typeof (parsed as MisskeyFile).id !== "string") throw new MisskeyApiError(endpoint, 200, "malformed_response", "no file ID");
        return parsed as MisskeyFile;
    }

    /** v0.8.15.98: removes a drive file this process put there for a note that was then not posted. */
    async deleteFile(fileId: string): Promise<void> { await this.call("drive/files/delete", { fileId }); }
}

/** The parsed body of an answer that is not a redirect; an error with the server's code and words (without the token) when it is not a success. */
async function misskeyAnswer(endpoint: string, response: Response, token: string): Promise<unknown> {
    const text = await response.text();
    let parsed: unknown = null;
    if (text) { try { parsed = JSON.parse(text); } catch { parsed = null; } }
    if (!response.ok) {
        const error = (parsed as { error?: { code?: unknown; message?: unknown } } | null)?.error;
        const code = typeof error?.code === "string" ? error.code : `http_${response.status}`;
        const message = typeof error?.message === "string" ? error.message : "";
        throw new MisskeyApiError(endpoint, response.status, misskeySecretFree(code, token), misskeySecretFree(message, token));
    }
    if (text && parsed === null) throw new MisskeyApiError(endpoint, response.status, "malformed_response", "the body is not JSON");
    return parsed;
}

/** Where a redirect pointed, as an origin (a path or a query could carry anything); "(no Location)" when it named none. */
function redirectOrigin(response: Response, base: string): string {
    const location = response.headers.get("location");
    if (!location) return "no Location";
    try { return new URL(location, base).origin; } catch { return "a Location that is not a URL"; }
}
