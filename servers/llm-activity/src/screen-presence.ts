/**
 * v0.8.19.158 (a Character lives without a screen — it does its autonomous research and takes part in SNS by itself —
 * so the chat is only a chat and no longer the product's centre; a Character checked Always on in its editor is never stopped
 * automatically, and, the other way round, a server without a screen ends after a while): the pages of a screen (Akane Chat,
 * Heaven's Door, D4C, AI Model Activity) say every SCREEN_BEAT_MS that they are open (public/screen-beat.js: POST
 * /api/screen/beat); GET /api/screen says whether a page of this program has been seen and how long ago the last one beat.
 * Once a page has been seen and none has beaten for SCREENLESS_STOP_MS, `onScreenless` is called, once: unless the program is
 * at work (`busy`: a migration, a creation) or, for Akane Chat, a page of another screen beat lately (`screenElsewhere`).
 * A program no page has ever been seen on (a test, a start without a browser) is never stopped by this.
 * The same file in Akane Chat, Heaven's Door, D4C and AI Model Activity (llm-activity).
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { isThisComputerHost } from "./loopback-host.ts";

export const SCREEN_BEAT_PATH = "/api/screen/beat";
export const SCREEN_STATE_PATH = "/api/screen";
/** How often a page beats (public/screen-beat.js has the same; a tab in the background may be slowed to once a minute). */
export const SCREEN_BEAT_MS = 30_000;
/** How long after the last page's beat a program without a screen ends. */
export const SCREENLESS_STOP_MS = 10 * 60_000;
/** How often it is looked at. */
export const SCREEN_CHECK_MS = 60_000;

export type ScreenState = { seen: boolean; lastBeatAgoMs: number | null };
export type ScreenPresenceOptions = {
    onScreenless: () => void;
    /** At work now: not stopped yet (asked again at the next check). */
    busy?: () => boolean;
    /** Akane Chat: whether a page of another screen (Heaven's Door, D4C, AI Model Activity) beat lately. */
    screenElsewhere?: () => Promise<boolean>;
    stopAfterMs?: number;
    checkEveryMs?: number;
    now?: () => number;
};
export type ScreenPresence = {
    beat(): void;
    state(): ScreenState;
    /** Answers POST /api/screen/beat and GET /api/screen (true), or leaves the request to the program (false). */
    answer(req: IncomingMessage, res: ServerResponse): boolean;
    /** One look (the timer's); true when `onScreenless` was called. */
    check(): Promise<boolean>;
    close(): void;
};

export function createScreenPresence(options: ScreenPresenceOptions): ScreenPresence {
    const now = options.now ?? Date.now;
    const stopAfterMs = options.stopAfterMs ?? SCREENLESS_STOP_MS;
    let last: number | null = null;
    let fired = false;
    const beat = () => { last = now(); };
    const state = (): ScreenState => ({ seen: last !== null, lastBeatAgoMs: last === null ? null : now() - last });
    let checking = false;
    const due = () => screenGoneFor(state(), stopAfterMs) && !options.busy?.();
    /**
     * v0.8.19.202: one check at a time, and its own pages are looked at again after the other screens answered. A page that
     * came back while they were asked used to be stopped all the same, and two checks waiting together both stopped.
     */
    async function check(): Promise<boolean> {
        if (fired || checking || !due()) return false;
        checking = true;
        try {
            if (await anotherScreen(options)) return false;
            if (!due()) return false;
            fired = true;
            options.onScreenless();
            return true;
        } finally { checking = false; }
    }
    const timer = setInterval(() => { void check().catch(() => false); }, options.checkEveryMs ?? SCREEN_CHECK_MS);
    (timer as unknown as { unref?: () => void }).unref?.(); // a page's timer must not keep the program alive (Node's Timeout)
    return { beat, state, check, answer: (req, res) => answerScreenRequest(req, res, beat, state), close: () => clearInterval(timer) };
}

/** A page was seen and none has beaten for `stopAfterMs`. */
export function screenGoneFor(state: ScreenState, stopAfterMs: number): boolean {
    return state.seen && state.lastBeatAgoMs !== null && state.lastBeatAgoMs >= stopAfterMs;
}
async function anotherScreen(options: ScreenPresenceOptions): Promise<boolean> {
    if (!options.screenElsewhere) return false;
    return options.screenElsewhere().catch(() => false);
}

/**
 * Only this computer's pages (as every request of these programs: loopback-host.ts); a beat only delays a stop. T192: a page
 * opened on another device of the LAN by this PC's LAN address is one of them while that is served.
 */
function fromThisComputer(req: IncomingMessage): boolean {
    const origin = req.headers.origin;
    return req.headers.host !== undefined && isThisComputerHost(req.headers.host) && (origin === undefined || isThisComputerHost(origin.replace(/^https?:\/\//u, "")));
}
function reply(res: ServerResponse, status: number, body?: unknown): void {
    res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
    res.end(body === undefined ? undefined : JSON.stringify(body));
}
export function answerScreenRequest(req: IncomingMessage, res: ServerResponse, beat: () => void, state: () => ScreenState): boolean {
    const path = (req.url ?? "").split("?", 1)[0];
    if (path !== SCREEN_BEAT_PATH && path !== SCREEN_STATE_PATH) return false;
    if (!fromThisComputer(req)) { reply(res, 403, { error: "Only pages of this computer." }); return true; }
    if (path === SCREEN_BEAT_PATH && req.method === "POST") { beat(); reply(res, 204); return true; }
    if (path === SCREEN_STATE_PATH && req.method === "GET") { reply(res, 200, state()); return true; }
    reply(res, 405, { error: "Method not allowed" });
    return true;
}

/** Akane Chat: whether the screen at `baseUrl` (another program's) had a page beat within `stopAfterMs`. */
export async function screenSeenLately(baseUrl: string, stopAfterMs: number = SCREENLESS_STOP_MS): Promise<boolean> {
    const response = await fetch(new URL(SCREEN_STATE_PATH, baseUrl), { cache: "no-store", signal: AbortSignal.timeout(3000) }).catch(() => null);
    if (!response?.ok) return false;
    const state = await response.json().catch(() => null) as ScreenState | null;
    return Boolean(state?.seen) && !screenGoneFor(state as ScreenState, stopAfterMs);
}
