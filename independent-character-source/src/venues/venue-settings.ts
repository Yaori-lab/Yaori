/**
 * v0.8.15.121: the Character's places outside Akane Chat are set from Akane Chat's character
 * editor ([Social networks and boards]: a pull-down of the places, [Settings] and [Connect]/[Disconnect]), not by editing .env by hand. The
 * Character keeps them in its own .env as before (MISSKEY_URL_ENV, MISSKEY_TOKEN_ENV) and writes them itself through
 * its management API (the Character's folder is written by the Character); [Disconnect] is kept across restarts as
 * MISSKEY_CONNECT_ENV=off. Connecting and disconnecting take effect at once, without a restart.
 *
 * Saving keeps the connection as it is: a connected venue reconnects with the new settings; one not connected stays so
 * (off) until [Connect]. A setting of the wrong shape is refused when it is saved (resolveMisskeyVenueConfig, the same
 * check as at startup) and nothing is written. The token is never sent back: only its last four characters.
 */
import { MisskeyApiError, MisskeyClient, misskeySecretFree } from "./misskey-api.ts";
import { misskeyHandle } from "./misskey-notes.ts";
import type { MisskeyVenueStatus } from "./misskey-venue.ts";
import { MISSKEY_CONNECT_ENV, MISSKEY_DOMESTIC_JP_ENV, MISSKEY_SYNTHETIC_NOTICE_ENV, MISSKEY_TOKEN_ENV, MISSKEY_URL_ENV, resolveMisskeyVenueConfig, type MisskeyVenueConfig } from "./misskey-config.ts";
import type { SYNTHETIC_NOTICES } from "./venue-write-policy.ts";
// v0.8.18.10: the kinds, the error and the check of a [Settings] body live in venue-values.ts (shared with Heaven's Door and Gold Experience)
import { VENUE_KINDS, VenueSettingsError, misskeyVenueRow, venueConfigOf, venueKindOf, type VenueKind } from "./venue-values.ts";
export { VENUE_KINDS, VenueSettingsError, type VenueKind };

export type VenueSetting = {
    kind: VenueKind;
    label: string;
    configured: boolean;
    origin: string | null;
    /** The last four characters of the token (never the token). */
    tokenTail: string | null;
    /** Connected on start and now, unless [Disconnect] (MISSKEY_CONNECT_ENV=off). */
    connect: boolean;
    /** "off" while not connected; else the venue's own state. */
    state: MisskeyVenueStatus["state"] | "off";
    account: string | null;
    lastError: string | null;
    /** v0.8.15.169: the venue is a service for Japan (the user's own mark). */
    domesticJapan: boolean;
    /** v0.8.15.169: the Synthetic's line as set (null: the default), and the default for this venue. */
    syntheticNotice: string | null;
    defaultSyntheticNotice: string;
    /** v0.8.22.102 (T84): both lines, for a form that changes the mark (Heaven's Door). */
    defaultSyntheticNotices: typeof SYNTHETIC_NOTICES;
    /** v0.8.15.169: whether the Character, as it is now, may write here, and why not (venue-write-policy.ts). */
    characterType: string;
    writes: boolean;
    writeReason: string | null;
};

export type VenueSettingsDeps = {
    env: NodeJS.ProcessEnv;
    /** v0.8.15.169: the Character's type now (the card's `sex`). */
    characterType: () => string | undefined;
    /** The running venue's status, or null when it is not running. */
    running(): MisskeyVenueStatus | null;
    start(config: MisskeyVenueConfig): void;
    stop(): void;
    /** Writes the values into the Character's .env (empty removes) and process.env: own-env.ts writeOwnEnvValues. */
    write(values: Record<string, string>): void;
};

function resolved(env: NodeJS.ProcessEnv) {
    const resolution = resolveMisskeyVenueConfig(env);
    if (!resolution.ok) throw new VenueSettingsError(409, "venue_misconfigured", resolution.reason);
    return resolution;
}

export function venueSettings(deps: VenueSettingsDeps): VenueSetting[] {
    const row = misskeyVenueRow(deps.env, deps.characterType()); // v0.8.22.102: the row as Heaven's Door's offline one (venue-values.ts)
    const status = deps.running();
    return [{ ...row, state: status?.state ?? "off", account: status?.account ?? null, lastError: status?.lastError ?? null }];
}

/** T339: the names of the venues the Character is connected to now, said in /info for the number on its icon in Akane Chat. */
export function connectedVenues(deps: VenueSettingsDeps): string[] {
    return deps.running()?.state === "connected" ? venueSettings(deps).filter((venue) => venue.state === "connected").map((venue) => venue.label) : [];
}

const kindOf = venueKindOf;

/** [Settings]: { url, token } (an empty token keeps the saved one), or { clear: true } to remove the settings. */
export function saveVenueSettings(deps: VenueSettingsDeps, kind: string, body: Record<string, unknown>): VenueSetting[] {
    kindOf(kind);
    if (body.clear === true) {
        deps.stop();
        deps.write({ [MISSKEY_URL_ENV]: "", [MISSKEY_TOKEN_ENV]: "", [MISSKEY_CONNECT_ENV]: "", [MISSKEY_DOMESTIC_JP_ENV]: "", [MISSKEY_SYNTHETIC_NOTICE_ENV]: "" });
        return venueSettings(deps);
    }
    const config = venueConfigOf(deps.env, body);
    const wasRunning = deps.running() !== null;
    if (wasRunning) deps.stop();
    deps.write({ [MISSKEY_URL_ENV]: config.origin, [MISSKEY_TOKEN_ENV]: config.token, [MISSKEY_CONNECT_ENV]: wasRunning ? "" : "off",
        [MISSKEY_DOMESTIC_JP_ENV]: config.domesticJapan ? "on" : "", [MISSKEY_SYNTHETIC_NOTICE_ENV]: config.syntheticNotice ?? "" }); // v0.8.15.169
    if (wasRunning) deps.start(config);
    return venueSettings(deps);
}

/**
 * v0.8.15.121 (a settings screen that checks the connection and lets it be fixed there): [Check connection] in the settings dialog. The
 * settings as typed (not saved; an empty token is the saved one) are tried against the server, step by step, with what
 * the Character needs: the account (i), the server (meta), reading notes (notes/timeline: read:account) and reading
 * notifications (i/notifications: read:notifications). It stops at the first step that fails and gives back that step,
 * the HTTP status and the server's error code (or the system's, as ECONNREFUSED), so the editor can say why at once.
 * Nothing is written and nothing is posted (write:notes and write:drive are not tried: that would post).
 */
export const VENUE_CHECK_STEPS = ["account", "server", "notes", "notifications"] as const;
export type VenueCheck = {
    ok: boolean;
    origin: string;
    account: string | null;
    server: string | null;
    passed: Array<typeof VENUE_CHECK_STEPS[number]>;
    failed: { step: typeof VENUE_CHECK_STEPS[number]; endpoint: string; status: number; code: string; message: string } | null;
};
export async function checkVenueSettings(deps: VenueSettingsDeps, kind: string, body: Record<string, unknown>,
    makeClient: (options: { origin: string; token: string }) => MisskeyClient = (options) => new MisskeyClient(options)): Promise<VenueCheck> {
    kindOf(kind);
    const config = venueConfigOf(deps.env, body);
    const client = makeClient({ origin: config.origin, token: config.token });
    const result: VenueCheck = { ok: false, origin: config.origin, account: null, server: null, passed: [], failed: null };
    const steps: Array<[typeof VENUE_CHECK_STEPS[number], string, () => Promise<void>]> = [
        ["account", "i", async () => { const me = await client.me(); result.account = misskeyHandle(me); }],
        ["server", "meta", async () => { const meta = await client.meta(); result.server = typeof meta?.name === "string" ? meta.name : null; }],
        ["notes", "notes/timeline", async () => { await client.homeTimeline({ limit: 1 }); }],
        ["notifications", "i/notifications", async () => { await client.quoteNotifications({ limit: 1 }); }],
    ];
    for (const [step, endpoint, run] of steps) {
        try { await run(); result.passed.push(step); }
        catch (error) {
            result.failed = error instanceof MisskeyApiError
                ? { step, endpoint: error.endpoint, status: error.status, code: error.code, message: error.message }
                : { step, endpoint, status: 0, code: "error", message: misskeySecretFree(error instanceof Error ? error.message : String(error), config.token) };
            return result;
        }
    }
    result.ok = true;
    return result;
}

/** [Connect] / [Disconnect]. */
export function connectVenue(deps: VenueSettingsDeps, kind: string, connect: unknown): VenueSetting[] {
    kindOf(kind);
    if (typeof connect !== "boolean") throw new VenueSettingsError(400, "connect_required", "connect must be true or false.");
    if (connect) {
        const resolution = resolved(deps.env);
        if (!resolution.config) throw new VenueSettingsError(409, "venue_not_configured", "The venue has no settings yet; save them first.");
        deps.write({ [MISSKEY_CONNECT_ENV]: "" });
        if (deps.running() === null) deps.start(resolution.config);
    } else {
        deps.stop();
        deps.write({ [MISSKEY_CONNECT_ENV]: "off" });
    }
    return venueSettings(deps);
}
