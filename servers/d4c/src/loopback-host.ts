import type { IncomingMessage, ServerResponse } from "node:http";

/**
 * v0.8.13.12: every server here listens on 127.0.0.1 only, yet a web page can still reach one by pointing a name of its
 * own at 127.0.0.1 (DNS rebinding). The browser then treats that page and the server as one site and lets the page read
 * the answers (chats, settings). Such a request carries the page's name in its Host header, so only loopback names are
 * served.
 */
const LOOPBACK_NAMES = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Whether a Host header names this computer. A request without one is not from a browser (browsers always send it). */
export function isLoopbackHost(host: string | undefined): boolean {
    if (host === undefined) return true;
    return LOOPBACK_NAMES.has(host.trim().toLowerCase().replace(/:\d{1,5}$/u, ""));
}

/** Answers 403 to a request for another name; true when it did (the request is not handled further). */
export function refuseForeignHost(req: IncomingMessage, res: ServerResponse): boolean {
    if (isLoopbackHost(req.headers.host)) return false;
    res.writeHead(403, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", connection: "close" });
    res.end(JSON.stringify({ error: "Host not allowed" }));
    return true;
}
