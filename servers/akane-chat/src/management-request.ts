/**
 * v0.8.19.179 ([Compare AI models]: "Character … is not reachable: fetch failed" five minutes after sending, while the
 * Character went on, finished its answer and called its image model; the finished answer was never shown): a request to a
 * Character's management API, sent with Node's own HTTP client. Node's fetch gives up by itself on an answer whose headers
 * have not come within 300 s, and a Character answers a trial reply only when the reply is finished. fetch-limits.ts lifts
 * that limit by replacing a part of Node's fetch, which depends on how the running Node builds its fetch; this request does
 * not go through fetch at all, so only the wait given here (`timeoutMs`) ends it. A connection of its own for each request.
 * (The image calls have gone by node:http since 0.8.19.17, image-generation.ts nodeHttpFetch; that one sends a text body, and a
 * management request also carries a picture, so this one sends the bytes as they are.)
 */
import http from "node:http";
import https from "node:https";

export type CharacterAnswer = { status: number; contentType: string; body: Buffer };

/** The Character's answer, whole; rejects when it cannot be reached, breaks off, or has not answered within `timeoutMs`. */
export function requestCharacter(url: string, options: { method: string; headers: Record<string, string>; body?: Buffer; timeoutMs: number }): Promise<CharacterAnswer> {
    return new Promise((resolve, reject) => {
        const target = new URL(url);
        const send = target.protocol === "https:" ? https.request : http.request;
        const headers = options.body ? { ...options.headers, "content-length": String(options.body.length) } : options.headers;
        const request = send(target, { method: options.method, headers, agent: false });
        const timer = setTimeout(() => request.destroy(new Error(`no answer within ${Math.round(options.timeoutMs / 1000)} s`)), options.timeoutMs);
        const fail = (error: Error): void => { clearTimeout(timer); reject(error); };
        request.on("error", fail);
        request.on("response", (response) => {
            const chunks: Buffer[] = [];
            response.on("data", (chunk: Buffer) => chunks.push(chunk));
            response.on("error", fail);
            response.on("end", () => {
                clearTimeout(timer);
                resolve({ status: response.statusCode ?? 502, contentType: String(response.headers["content-type"] ?? "application/json"), body: Buffer.concat(chunks) });
            });
        });
        request.end(options.body);
    });
}
