/**
 * v0.8.15.65: a Character can take part in a place outside Akane Chat — a "venue". The first
 * venue is Misskey. The connection is the Character's own: its server and its account's access token, in its .env
 * (`YAORI_MISSKEY_URL`, `YAORI_MISSKEY_TOKEN`). Neither set: no venue, and the Character runs as before. One without
 * the other, or a value of the wrong shape: a startup error that names the variable (nothing is assumed). The token is
 * never logged; the startup summary names the variables only.
 */
import { urlHasQueryOrFragment } from "../models-file.ts"; // v0.8.22.63: "?" or "#" with nothing after it too
export const MISSKEY_URL_ENV = "YAORI_MISSKEY_URL";
export const MISSKEY_TOKEN_ENV = "YAORI_MISSKEY_TOKEN";
/**
 * v0.8.15.121 (the connection set from the Character's editor, not by editing .env): `off` while
 * the user has disconnected it with [Disconnect] (kept across restarts); not set: connected whenever it is configured. Any
 * other value is an error that names the variable.
 */
export const MISSKEY_CONNECT_ENV = "YAORI_MISSKEY_CONNECT";
/**
 * v0.8.15.169: who may write on a venue depends on the Character's type and on whether the venue
 * is a service for Japan (venue-write-policy.ts). `on` marks the venue as one for Japan (the user says so; nothing
 * is inferred from the host); not set: not one. Any other value is an error that names the variable.
 */
export const MISSKEY_DOMESTIC_JP_ENV = "YAORI_MISSKEY_DOMESTIC_JP";
/**
 * v0.8.15.169: the line every note of a Synthetic Character carries, saying that a Synthetic
 * wrote it. Not set: the default of venue-write-policy.ts (Japanese for a venue for Japan, else English). Set: one line
 * of any length (v0.8.23.4.1, T87; until then at most 200 characters; an empty value is an error: the line is never empty).
 */
export const MISSKEY_SYNTHETIC_NOTICE_ENV = "YAORI_MISSKEY_SYNTHETIC_NOTICE";

export type MisskeyVenueConfig = {
    /** The server's origin (scheme, host and port; no path), e.g. http://192.168.0.5:3000 */
    origin: string;
    /** The Character's account token, sent as `i` with every API call and the streaming connection. */
    token: string;
    /** The venue as it names its chats and speakers: "misskey-" + the host with every non-alphanumeric run as "-". */
    venueId: string;
    /** v0.8.15.169: the user marked this venue as a service for Japan (people and prosthetic bodies may write too). */
    domesticJapan: boolean;
    /** v0.8.15.169: the Synthetic's own line on every note (null: the default of venue-write-policy.ts). */
    syntheticNotice: string | null;
};

export type MisskeyVenueResolution =
    | { ok: true; config: MisskeyVenueConfig | null; connect: boolean }
    | { ok: false; reason: string };

/** The venue's ID from the server's host: `misskey-192-168-0-5-3000`, `misskey-misskey-example-net`. */
export function misskeyVenueId(host: string): string {
    return `misskey-${host.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-+|-+$/gu, "")}`;
}

/** The longest venue ID that leaves room for a note ID in a chat ID (`<venueId>-<noteId>`, 80 characters at most). */
const MAX_VENUE_ID_LENGTH = 48;

/**
 * The venue's configuration from the Character's .env: the switches beside the connection first (checked even while the venue is
 * not configured: a wrong value is never kept), then the server and its token. v0.8.22.63 (R24: the function was worked on, at 33):
 * split by role into misskeySwitches, misskeyServer and misskeyOrigin; the checks, their order and their words are as before.
 */
export function resolveMisskeyVenueConfig(environment: NodeJS.ProcessEnv = process.env): MisskeyVenueResolution {
    const switches = misskeySwitches(environment);
    if (!switches.ok) return switches;
    const server = misskeyServer(environment);
    if (!server.ok) return server;
    const config = server.config && { ...server.config, domesticJapan: switches.domesticJapan, syntheticNotice: switches.syntheticNotice };
    return { ok: true, config, connect: switches.connect };
}
type MisskeyRefusal = { ok: false; reason: string };
/** The switches beside the connection: [Disconnect] (`off`), the write rules of Japan (`on`), the Synthetic's notice line. */
function misskeySwitches(environment: NodeJS.ProcessEnv): MisskeyRefusal | { ok: true; connect: boolean; domesticJapan: boolean; syntheticNotice: string | null } {
    const connectValue = environment[MISSKEY_CONNECT_ENV]?.trim() ?? "";
    if (connectValue && connectValue !== "off") return { ok: false, reason: `${MISSKEY_CONNECT_ENV} must be off or not set.` };
    // v0.8.15.169: the venue's write rules
    const domesticValue = environment[MISSKEY_DOMESTIC_JP_ENV]?.trim() ?? "";
    if (domesticValue && domesticValue !== "on") return { ok: false, reason: `${MISSKEY_DOMESTIC_JP_ENV} must be on or not set.` };
    const noticeRaw = environment[MISSKEY_SYNTHETIC_NOTICE_ENV];
    const problem = noticeRaw === undefined ? null : syntheticNoticeProblem(noticeRaw);
    if (problem) return { ok: false, reason: `${MISSKEY_SYNTHETIC_NOTICE_ENV} ${problem}` };
    return { ok: true, connect: connectValue !== "off", domesticJapan: domesticValue === "on", syntheticNotice: noticeRaw === undefined ? null : noticeRaw.trim() };
}
/** The server and the account's token: both or neither (neither: no venue); the origin, the token's shape, the venue ID. */
function misskeyServer(environment: NodeJS.ProcessEnv): MisskeyRefusal | { ok: true; config: { origin: string; token: string; venueId: string } | null } {
    const url = environment[MISSKEY_URL_ENV]?.trim() ?? "";
    const token = environment[MISSKEY_TOKEN_ENV]?.trim() ?? "";
    if (!url && !token) return { ok: true, config: null };
    if (!url) return { ok: false, reason: `${MISSKEY_TOKEN_ENV} is set but ${MISSKEY_URL_ENV} is not set in the Character's .env.` };
    if (!token) return { ok: false, reason: `${MISSKEY_URL_ENV} is set but ${MISSKEY_TOKEN_ENV} is not set in the Character's .env.` };
    const origin = misskeyOrigin(url);
    if (!origin.ok) return origin;
    if (/\s/u.test(token) || token.length > 512) return { ok: false, reason: `${MISSKEY_TOKEN_ENV} must be one token without spaces (at most 512 characters).` };
    const venueId = misskeyVenueId(origin.parsed.host);
    if (venueId.length > MAX_VENUE_ID_LENGTH) return { ok: false, reason: `${MISSKEY_URL_ENV}: the host is too long for the venue's chat IDs (at most ${MAX_VENUE_ID_LENGTH - "misskey-".length} characters once reduced to letters, digits and "-").` };
    return { ok: true, config: { origin: origin.parsed.origin, token, venueId } };
}
/** The server's URL: http or https, its origin only (no path, query, fragment or credentials; v0.8.22.63: not a bare "?" or "#"). */
function misskeyOrigin(url: string): MisskeyRefusal | { ok: true; parsed: URL } {
    let parsed: URL;
    try { parsed = new URL(url); } catch { return { ok: false, reason: `${MISSKEY_URL_ENV} is not a URL.` }; }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return { ok: false, reason: `${MISSKEY_URL_ENV} must start with http:// or https://.` };
    if ((parsed.pathname !== "/" && parsed.pathname !== "") || urlHasQueryOrFragment(url) || parsed.username || parsed.password) {
        return { ok: false, reason: `${MISSKEY_URL_ENV} must be the server's origin only (scheme, host and port; no path, query or credentials).` };
    }
    return { ok: true, parsed };
}

/** v0.8.15.169: why a Synthetic's notice line is not acceptable, or null (one non-empty line, of any length). */
export function syntheticNoticeProblem(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) return "must not be empty (not set: the default line).";
    if (/[\r\n]/u.test(trimmed)) return "must be one line.";
    return null;
}
