/**
 * v0.8.15.82 (AC-SEC-01 of the security review of v0.8.15.74): a Misskey file is fetched only from where it may
 * be. Before, the note's `files[].url` went to fetch() as it was (and redirects were followed), so a URL or a redirect
 * someone controls made the Character send GET requests to 127.0.0.1, the LAN or link-local addresses.
 *
 * - The configured server's own origin (YAORI_MISSKEY_URL; the server may well be on the LAN) is trusted as it is.
 * - Any other place (a media server, an object store, a redirect target): http / https on the standard port only, no
 *   credentials in the URL, no local host names, and every address the name resolves to must be public
 *   (public-address.ts, the check Autonomous Research uses); the connection is pinned to the address checked, so the
 *   name is not resolved again between the check and the connection (DNS rebinding).
 * - Redirects are not followed by the HTTP client: each Location is checked the same way (at most 3).
 * - The body is read up to the size the note announced; more is an error.
 */
import { lookup } from "node:dns/promises";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { isPublicAddress } from "../public-address.ts";

export const MISSKEY_FILE_MAX_REDIRECTS = 3;

export type MisskeyFileFetchOptions = {
    /** The configured server's origin (trusted). */
    serverOrigin: string;
    /** The size the note announced: the body may not be larger. */
    maxBytes: number;
    timeoutMs: number;
    /** For tests: how a host name is resolved. */
    lookupImpl?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
};

type Target = { url: URL; address: string | null; family: 4 | 6 | null };

// T54 (R24): where a file URL is fetched from, by step (the URL itself, the outside server's port and host name, its addresses).
async function targetFor(url: URL, options: MisskeyFileFetchOptions): Promise<Target> {
    refuseUrlShape(url);
    if (url.origin === options.serverOrigin) return { url, address: null, family: null };
    const hostname = outsideHostName(url);
    const literal = isIP(hostname);
    if (literal) {
        if (!isPublicAddress(hostname)) throw new Error(`a file outside the Misskey server is not fetched from a non-public address (${hostname})`);
        return { url, address: hostname, family: literal as 4 | 6 };
    }
    const addresses = await (options.lookupImpl ?? ((name: string) => lookup(name, { all: true, verbatim: true })))(hostname);
    if (addresses.length === 0 || addresses.some((item: { address: string }) => !isPublicAddress(item.address))) {
        throw new Error(`a file outside the Misskey server is not fetched from a name that resolves to a non-public address (${hostname})`);
    }
    return { url, address: addresses[0]!.address, family: addresses[0]!.family === 6 ? 6 : 4 };
}
/** Only an http / https URL without credentials is fetched. */
function refuseUrlShape(url: URL): void {
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`only http / https files are fetched (${url.protocol})`);
    if (url.username || url.password) throw new Error("a file URL with credentials is not fetched");
}
/** A host outside the Misskey server: its name, lower case without brackets, when it is on the standard port and not a local name. */
function outsideHostName(url: URL): string {
    const standardPort = url.protocol === "https:" ? "443" : "80";
    if ((url.port || standardPort) !== standardPort) throw new Error(`a file outside the Misskey server is fetched only from the standard port (${url.host})`);
    const hostname = url.hostname.replace(/^\[|\]$/gu, "").toLowerCase();
    if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local") || hostname.endsWith(".internal") || hostname.endsWith(".home.arpa")) {
        throw new Error(`a file outside the Misskey server is not fetched from a local host name (${hostname})`);
    }
    return hostname;
}

async function readBounded(response: IncomingMessage, maxBytes: number): Promise<Buffer> {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of response) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buffer.length;
        if (total > maxBytes) { response.destroy(); throw new Error(`the file is larger than announced (${maxBytes} bytes)`); }
        chunks.push(buffer);
    }
    return Buffer.concat(chunks, total);
}

function requestOnce(target: Target, options: MisskeyFileFetchOptions, signal: AbortSignal): Promise<{ status: number; location: string | null; bytes: Buffer }> {
    const { url } = target;
    const requestFn = url.protocol === "https:" ? httpsRequest : httpRequest;
    const hostname = url.hostname.replace(/^\[|\]$/gu, "");
    return new Promise((resolve, reject) => {
        const request = requestFn({
            protocol: url.protocol,
            hostname: target.address ?? hostname,
            ...(target.family ? { family: target.family } : {}),
            port: Number(url.port || (url.protocol === "https:" ? 443 : 80)),
            method: "GET",
            path: `${url.pathname}${url.search}`,
            ...(url.protocol === "https:" && !isIP(hostname) ? { servername: hostname } : {}),
            headers: { host: url.host, "user-agent": "Yaori-IndependentCharacter", connection: "close" },
            signal,
        }, (response: IncomingMessage) => {
            const status = response.statusCode ?? 0;
            if (status >= 300 && status < 400) {
                const header = response.headers.location;
                response.resume();
                resolve({ status, location: (Array.isArray(header) ? header[0] : header) ?? null, bytes: Buffer.alloc(0) });
                return;
            }
            if (status !== 200) { response.resume(); resolve({ status, location: null, bytes: Buffer.alloc(0) }); return; }
            readBounded(response, options.maxBytes).then((bytes) => resolve({ status, location: null, bytes }), reject);
        });
        request.on("error", reject);
        request.end();
    });
}

/** The file's body (HTTP 200), or its status when the server answered otherwise. */
export async function fetchMisskeyFile(rawUrl: string, options: MisskeyFileFetchOptions): Promise<{ status: number; bytes: Buffer }> {
    const signal = AbortSignal.timeout(options.timeoutMs);
    let url: URL;
    try { url = new URL(rawUrl); } catch { throw new Error("the file URL is not a URL"); }
    for (let redirect = 0; ; redirect++) {
        const answer = await requestOnce(await targetFor(url, options), options, signal);
        if (answer.status < 300 || answer.status >= 400) return { status: answer.status, bytes: answer.bytes };
        if (!answer.location) throw new Error(`the server answered HTTP ${answer.status} without a Location`);
        if (redirect >= MISSKEY_FILE_MAX_REDIRECTS) throw new Error(`more than ${MISSKEY_FILE_MAX_REDIRECTS} redirects`);
        url = new URL(answer.location, url);
    }
}
