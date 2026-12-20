/**
 * v0.8.18.10 (Heaven's Door's full editor and its full "+ Create" get [Social networks and boards] as Akane Chat's editor
 * has it): the venue settings as values of the Character's .env, apart from a running venue, so that a screen for a
 * Character that does not run checks them as the Character does. The Character's own [Settings] (venue-settings.ts) uses the
 * same check; Heaven's Door and Gold Experience ship this file byte for byte (with misskey-config.ts and
 * venue-write-policy.ts).
 * - Heaven's Door edits a Character that is a book: what is set there is a request the Character applies itself on its next
 *   start (PENDING_VENUES_FILE, applyPendingVenues), as the requests of its models.json are; its .env is the Character's.
 * - Gold Experience writes the values into the new Character's .env with the rest of it (the Character does not exist yet).
 * The token is never sent back: only its last four characters.
 */
import { MISSKEY_CONNECT_ENV, MISSKEY_DOMESTIC_JP_ENV, MISSKEY_SYNTHETIC_NOTICE_ENV, MISSKEY_TOKEN_ENV, MISSKEY_URL_ENV, resolveMisskeyVenueConfig, syntheticNoticeProblem, type MisskeyVenueConfig } from "./misskey-config.ts";
import { defaultSyntheticNotice, SYNTHETIC_NOTICES, venueWriteAccess } from "./venue-write-policy.ts";

export const VENUE_KINDS = ["misskey"] as const;
export type VenueKind = typeof VENUE_KINDS[number];
/** The .env names of the venue settings (the only ones a venue request may hold). */
export const VENUE_ENV_NAMES = [MISSKEY_URL_ENV, MISSKEY_TOKEN_ENV, MISSKEY_CONNECT_ENV, MISSKEY_DOMESTIC_JP_ENV, MISSKEY_SYNTHETIC_NOTICE_ENV] as const;
/** .env name → value; "" removes the name. */
export type VenueValues = Partial<Record<typeof VENUE_ENV_NAMES[number], string>>;

export class VenueSettingsError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

export function venueKindOf(kind: string): VenueKind {
    if (!(VENUE_KINDS as readonly string[]).includes(kind)) throw new VenueSettingsError(404, "unknown_venue", `Unknown venue: ${kind}`);
    return kind as VenueKind;
}

/**
 * The settings in a [Settings] body ({ url, token, domesticJapan, syntheticNotice }; an empty token is the saved one), checked as at
 * startup. v0.8.15.169: `domesticJapan` (boolean; absent: false) and `syntheticNotice` (string; absent or empty: the default).
 * `env` holds the saved values (the token kept for its own server only).
 */
export function venueConfigOf(env: NodeJS.ProcessEnv, body: Record<string, unknown>): MisskeyVenueConfig {
    checkSettingsBodyTypes(body);
    const domesticJapan = body.domesticJapan === true;
    const typedNotice = typedSyntheticNoticeOf(body);
    const typedToken = (body.token as string | undefined)?.trim() ?? "";
    // v0.8.15.124 (AC-SEC-07 of the security reviews of v0.8.15.121.1 and 123): the saved token is used again only
    // for the server it was saved for. Before, a new URL with the token left empty sent the saved token to that other
    // server ([Check connection] did so without saving). The URL is checked first, without any token, to know its origin.
    const shape = resolveMisskeyVenueConfig({ [MISSKEY_URL_ENV]: body.url as string, [MISSKEY_TOKEN_ENV]: typedToken || "-" });
    if (!shape.ok || !shape.config) throw new VenueSettingsError(400, "invalid_venue", shape.ok ? "The settings are incomplete." : shape.reason);
    const token = typedToken || savedTokenFor(env, shape.config.origin);
    return { ...shape.config, token, domesticJapan, syntheticNotice: typedNotice || null };
}

/** The types of a [Settings] body's fields: url a non-empty string; token, domesticJapan and syntheticNotice absent or of their type. */
function checkSettingsBodyTypes(body: Record<string, unknown>): void {
    if (typeof body.url !== "string" || !body.url.trim()) throw new VenueSettingsError(400, "url_required", "url (the server's address) is required.");
    if (body.token !== undefined && typeof body.token !== "string") throw new VenueSettingsError(400, "invalid_token", "token must be a string (empty keeps the saved token).");
    if (body.domesticJapan !== undefined && typeof body.domesticJapan !== "boolean") throw new VenueSettingsError(400, "invalid_domestic_japan", "domesticJapan must be true or false.");
    if (body.syntheticNotice !== undefined && typeof body.syntheticNotice !== "string") throw new VenueSettingsError(400, "invalid_synthetic_notice", "syntheticNotice must be a string (empty: the default line).");
}

/** The typed synthetic notice, trimmed ("" when absent or empty: the default line), checked as at startup. */
function typedSyntheticNoticeOf(body: Record<string, unknown>): string {
    const typedNotice = (body.syntheticNotice as string | undefined)?.trim() ?? "";
    if (typedNotice) { const problem = syntheticNoticeProblem(typedNotice); if (problem) throw new VenueSettingsError(400, "invalid_synthetic_notice", `syntheticNotice ${problem}`); }
    return typedNotice;
}

/** The saved token, for an empty typed one: only when settings are saved and only for the server (`origin`) they were saved for. */
function savedTokenFor(env: NodeJS.ProcessEnv, origin: string): string {
    const saved = resolveMisskeyVenueConfig(env);
    const savedConfig = saved.ok ? saved.config : null;
    if (!savedConfig) throw new VenueSettingsError(400, "token_required", "token (the account's access token) is required.");
    if (savedConfig.origin !== origin) throw new VenueSettingsError(400, "token_required_for_new_server", "The server changed: enter the access token for the new server (the saved token is used only for the server it was saved for).");
    return savedConfig.token;
}

/** The .env values of saved settings; `connected`: whether it connects (else MISSKEY_CONNECT_ENV=off, kept until [Connect]). */
export function venueValuesOf(config: MisskeyVenueConfig, connected: boolean): VenueValues {
    return { [MISSKEY_URL_ENV]: config.origin, [MISSKEY_TOKEN_ENV]: config.token, [MISSKEY_CONNECT_ENV]: connected ? "" : "off",
        [MISSKEY_DOMESTIC_JP_ENV]: config.domesticJapan ? "on" : "", [MISSKEY_SYNTHETIC_NOTICE_ENV]: config.syntheticNotice ?? "" };
}
/** [Settings]'s [Remove]: every venue value removed. */
export const CLEARED_VENUE_VALUES: VenueValues = Object.freeze(Object.fromEntries(VENUE_ENV_NAMES.map((name) => [name, ""])) as VenueValues);

/** `env` with `values` over it ("" removes a name): what the Character's .env holds once they are written. */
export function envWithVenueValues(env: NodeJS.ProcessEnv, values: VenueValues): NodeJS.ProcessEnv {
    const next: NodeJS.ProcessEnv = { ...env };
    for (const [name, value] of Object.entries(values)) { if (value) next[name] = value; else delete next[name]; }
    return next;
}

/** The write rules as the row shows them: the saved settings', else the .env's (v0.8.15.169: shown before the venue is configured). */
function writeRulesOf(env: NodeJS.ProcessEnv, config: MisskeyVenueConfig | null) {
    return {
        domesticJapan: config?.domesticJapan ?? env[MISSKEY_DOMESTIC_JP_ENV]?.trim() === "on",
        syntheticNotice: config?.syntheticNotice ?? (env[MISSKEY_SYNTHETIC_NOTICE_ENV]?.trim() || null),
    };
}

/**
 * The Misskey row from the .env and the Character's type: all but the running state, which the caller adds (the Character's
 * [Settings], venue-settings.ts, from the running venue; a screen for a Character that does not run: "off"). v0.8.22.102: one
 * row for both (until 0.8.22.101 each built it).
 */
export function misskeyVenueRow(env: NodeJS.ProcessEnv, characterType: string | undefined) {
    const resolution = resolveMisskeyVenueConfig(env);
    if (!resolution.ok) throw new VenueSettingsError(409, "venue_misconfigured", resolution.reason);
    const token = resolution.config?.token ?? "";
    const { domesticJapan, syntheticNotice } = writeRulesOf(env, resolution.config);
    const access = venueWriteAccess(characterType, domesticJapan);
    return {
        kind: "misskey" as VenueKind, label: "Misskey",
        configured: Boolean(resolution.config), origin: resolution.config?.origin ?? null, tokenTail: token ? token.slice(-4) : null,
        connect: resolution.connect, domesticJapan, syntheticNotice, defaultSyntheticNotice: defaultSyntheticNotice(domesticJapan),
        defaultSyntheticNotices: SYNTHETIC_NOTICES, // v0.8.22.102 (T84): the default line of each rule, so the editor shows it in no language of its own
        characterType: access.family, writes: access.allowed, writeReason: access.allowed ? null : access.reason,
    };
}

/** A Character's venues as the editor shows them, from its .env alone (it does not run: "off", no account, no error). */
export function venueSettingsOffline(env: NodeJS.ProcessEnv, characterType: string | undefined) {
    return [{ ...misskeyVenueRow(env, characterType), state: "off" as const, account: null, lastError: null }];
}

// ---- the request for the next start (Heaven's Door) ----
export const PENDING_VENUES_FILE = "character-pending-venues.json";
const PENDING_VENUES_SCHEMA = 1;
/** The request's values (only the venue names, strings), or a VenueSettingsError 400 that says what is wrong. */
export function parsePendingVenues(raw: unknown): VenueValues {
    const request = raw as { schemaVersion?: unknown; values?: unknown } | null;
    if (!request || typeof request !== "object" || request.schemaVersion !== PENDING_VENUES_SCHEMA || !request.values || typeof request.values !== "object" || Array.isArray(request.values)) {
        throw new VenueSettingsError(400, "invalid_request", `${PENDING_VENUES_FILE} is not a request of version ${PENDING_VENUES_SCHEMA} with values.`);
    }
    const values: VenueValues = {};
    for (const [name, value] of Object.entries(request.values as Record<string, unknown>)) {
        if (!(VENUE_ENV_NAMES as readonly string[]).includes(name)) throw new VenueSettingsError(400, "invalid_request", `${PENDING_VENUES_FILE}: ${name} is not a venue setting.`);
        if (typeof value !== "string" || /[\r\n]/u.test(value)) throw new VenueSettingsError(400, "invalid_request", `${PENDING_VENUES_FILE}: ${name} must be one line of text.`);
        values[name as typeof VENUE_ENV_NAMES[number]] = value;
    }
    return values;
}
export function pendingVenuesText(values: VenueValues): string {
    return `${JSON.stringify({ schemaVersion: PENDING_VENUES_SCHEMA, values }, null, 2)}\n`;
}
/**
 * At the Character's start, before its venue is read: the request (read through the one entry with parsePendingVenues, so it
 * is one of this version) checked against its .env as it will be (as at startup), then written into the .env (`write`).
 * Returns what happened, for the log. v0.8.22.23 (R10): a request that could not be read does not come here (it was
 * given as it was, refused here and removed by the caller).
 */
export function applyPendingVenueRequest(values: VenueValues, env: NodeJS.ProcessEnv, write: (values: VenueValues) => void): { applied: boolean; reason: string } {
    const resolution = resolveMisskeyVenueConfig(envWithVenueValues(env, values));
    if (!resolution.ok) return { applied: false, reason: resolution.reason };
    write(values);
    return { applied: true, reason: resolution.config ? `${resolution.config.origin}${resolution.connect ? "" : " (not connected)"}` : "no venue" };
}
