/**
 * v0.8.15.65: Misskey's streaming API (a WebSocket; Node's own client, no library). The Character listens to two
 * channels: `homeTimeline` (its own notes and those of the people it follows) and `main` (what is addressed to it:
 * mentions, replies, quotes). A connection that drops is made again 5 seconds later, and the venue reads what it may
 * have missed through the HTTP API each time the stream is (re)connected.
 */
import type { MisskeyNote } from "./misskey-api.ts";
import { isMisskeyNote } from "./misskey-notes.ts";

export const MISSKEY_STREAM_RECONNECT_MS = 5_000;
const TIMELINE_CHANNEL_ID = "home-timeline";
const MAIN_CHANNEL_ID = "main";

export type MisskeyStreamHooks = {
    /** A note from the stream, with the channel it came through. */
    onNote: (note: MisskeyNote, via: "timeline" | "mention") => void;
    /** The stream is open and both channels are requested (the venue catches up through the HTTP API here). */
    onOpen: () => void;
    /** The stream closed or failed; a new connection follows after the delay unless stopped. */
    onClose: (reason: string) => void;
};

export class MisskeyStream {
    private socket: WebSocket | null = null;
    private timer: NodeJS.Timeout | null = null;
    private stopped = false;
    private readonly url: string;
    private readonly hooks: MisskeyStreamHooks;
    private readonly webSocketImpl: typeof WebSocket;
    private readonly reconnectMs: number;
    constructor(url: string, hooks: MisskeyStreamHooks, webSocketImpl: typeof WebSocket = WebSocket, reconnectMs = MISSKEY_STREAM_RECONNECT_MS) {
        this.url = url; this.hooks = hooks; this.webSocketImpl = webSocketImpl; this.reconnectMs = reconnectMs;
    }

    start(): void { this.stopped = false; this.connect(); }

    stop(): void {
        this.stopped = true;
        if (this.timer) { clearTimeout(this.timer); this.timer = null; }
        const socket = this.socket;
        this.socket = null;
        if (socket) { try { socket.close(1000, "stopped"); } catch { /* closing */ } }
    }

    get connected(): boolean { return this.socket?.readyState === 1; }

    private connect(): void {
        if (this.stopped) return;
        let socket: WebSocket;
        try { socket = new this.webSocketImpl(this.url); }
        catch (error) { this.scheduleReconnect(error instanceof Error ? error.message : String(error)); return; }
        this.socket = socket;
        let closed = false;
        const close = (reason: string) => {
            if (closed) return;
            closed = true;
            if (this.socket === socket) this.socket = null;
            this.hooks.onClose(reason);
            this.scheduleReconnect(reason);
        };
        socket.addEventListener("open", () => {
            if (this.socket !== socket) return;
            socket.send(JSON.stringify({ type: "connect", body: { channel: "homeTimeline", id: TIMELINE_CHANNEL_ID } }));
            socket.send(JSON.stringify({ type: "connect", body: { channel: "main", id: MAIN_CHANNEL_ID } }));
            this.hooks.onOpen();
        });
        socket.addEventListener("message", (event) => {
            if (this.socket !== socket) return;
            this.receive(typeof event.data === "string" ? event.data : "");
        });
        socket.addEventListener("close", (event) => close(`closed (${event.code}${event.reason ? ` ${event.reason}` : ""})`));
        socket.addEventListener("error", () => close("connection error"));
    }

    private scheduleReconnect(_reason: string): void {
        if (this.stopped || this.timer) return;
        this.timer = setTimeout(() => { this.timer = null; this.connect(); }, this.reconnectMs);
        this.timer.unref?.();
    }

    /** One frame from the server: a channel message with a note, or something the Character does not listen to. */
    private receive(data: string): void {
        const channel = channelOf(data);
        const heard = channel ? noteOfChannel(channel) : null;
        if (heard) this.hooks.onNote(heard.note, heard.where);
    }
}

type StreamChannel = { id?: unknown; type?: unknown; body?: unknown };
type HeardNote = { note: MisskeyNote; where: "timeline" | "mention" };

/** The channel message of a frame (undefined: not JSON, or not a channel message with a body). */
function channelOf(data: string): StreamChannel | undefined {
    let frame: unknown;
    try { frame = JSON.parse(data); } catch { return; }
    if (!frame || typeof frame !== "object") return undefined;
    const { type, body } = frame as { type?: unknown; body?: unknown };
    return type === "channel" && body && typeof body === "object" ? body as StreamChannel : undefined;
}

/** The note a channel message brings and where it was heard: a note of the timeline, or one that mentions or answers the Character (null: none). */
function noteOfChannel(channel: StreamChannel): HeardNote | null {
    if (channel.id === TIMELINE_CHANNEL_ID) return channel.type === "note" && isMisskeyNote(channel.body) ? { note: channel.body, where: "timeline" } : null;
    if (channel.id !== MAIN_CHANNEL_ID) return null;
    if ((channel.type === "mention" || channel.type === "reply") && isMisskeyNote(channel.body)) return { note: channel.body, where: "mention" };
    return channel.type === "notification" ? noteOfNotification(channel.body) : null;
}

/** The note of a notification that mentions, answers or quotes the Character (null: another notification). */
function noteOfNotification(body: unknown): HeardNote | null {
    if (!body || typeof body !== "object") return null;
    const notification = body as { type?: unknown; note?: unknown };
    const mentions = notification.type === "mention" || notification.type === "reply" || notification.type === "quote";
    return mentions && isMisskeyNote(notification.note) ? { note: notification.note, where: "mention" } : null;
}
