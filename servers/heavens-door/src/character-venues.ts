/**
 * v0.8.18.10 (Heaven's Door's full editor gets the Character Card's reading and [Social networks and boards]): [Social networks and boards] of
 * Heaven's Door's editor, the same section as Akane Chat's (venue-editor.js). Heaven's Door edits a Character that is a book,
 * so nothing connects here: what is set is the request the Character applies itself on its next start
 * (character-pending-venues.json; venues/venue-values.ts, the Character's own file), as the requests of its models.json are.
 * The settings are checked as the Character checks them; its .env is not written here. [Check connection] needs the Character
 * running (it is not offered here); [Connect]/[Disconnect] says whether it connects once it starts.
 */
import { storedJson } from "./stored-file.ts";
import path from "node:path";
import { characterFolderAndEnv, readCharacterConfig } from "./character-store.ts";
import { replaceFileDurableSync } from "./durable-file.ts";
import { CLEARED_VENUE_VALUES, PENDING_VENUES_FILE, VenueSettingsError, envWithVenueValues, parsePendingVenues, pendingVenuesText, venueConfigOf, venueKindOf, venueSettingsOffline, venueValuesOf, type VenueValues } from "./venues/venue-values.ts";
import { MISSKEY_CONNECT_ENV, resolveMisskeyVenueConfig } from "./venues/misskey-config.ts";

export { VenueSettingsError };

function stateOf(characterId: string): { directory: string; env: NodeJS.ProcessEnv; pending: VenueValues | null; sex: string | undefined } {
    const { directory, env } = characterFolderAndEnv(characterId);
    const file = path.join(directory, PENDING_VENUES_FILE);
    // v0.8.22.19 (R10): the waiting request through the one entry: one that cannot be read, or is no request of this version, is an
    // error naming the file (it was "none", because the Character drops it at its start, and the next save wrote over it)
    const pending = storedJson(file, parsePendingVenues);
    return { directory, env, pending, sex: readCharacterConfig(characterId).sex };
}
/** The venues as the Character will have them at its next start (its .env with the request over it); `pending` while one waits. */
export function readCharacterVenues(characterId: string) {
    const { env, pending, sex } = stateOf(characterId);
    return { venues: venueSettingsOffline(pending ? envWithVenueValues(env, pending) : env, sex).map((venue) => ({ ...venue, pending: Boolean(pending) })) };
}
function savePending(characterId: string, values: VenueValues) {
    const { directory, env, pending } = stateOf(characterId);
    const next = { ...(pending ?? {}), ...values };
    const resolution = resolveMisskeyVenueConfig(envWithVenueValues(env, next)); // as the Character checks it at its start
    if (!resolution.ok) throw new VenueSettingsError(400, "invalid_venue", resolution.reason);
    const file = path.join(directory, PENDING_VENUES_FILE);
    replaceFileDurableSync(file, pendingVenuesText(next), { encoding: "utf8", mode: 0o600 }); // it holds the token, as the .env does
    return readCharacterVenues(characterId);
}
/** [Settings]: { url, token, domesticJapan, syntheticNotice } (an empty token keeps the saved one for its own server), or { clear: true }. */
export function saveCharacterVenue(characterId: string, kind: string, body: Record<string, unknown>) {
    venueKindOf(kind);
    if (body && body.clear === true) return savePending(characterId, CLEARED_VENUE_VALUES);
    const { env, pending } = stateOf(characterId);
    const now = pending ? envWithVenueValues(env, pending) : env;
    const config = venueConfigOf(now, body ?? {});
    const connect = resolveMisskeyVenueConfig(now);
    return savePending(characterId, venueValuesOf(config, connect.ok && connect.config ? connect.connect : false)); // a new venue starts not connected, as in Akane Chat
}
/** [Connect]/[Disconnect]: whether the venue connects when the Character starts. */
export function connectCharacterVenue(characterId: string, kind: string, connect: unknown) {
    venueKindOf(kind);
    if (typeof connect !== "boolean") throw new VenueSettingsError(400, "connect_required", "connect must be true or false.");
    if (connect) {
        const { env, pending } = stateOf(characterId);
        const resolution = resolveMisskeyVenueConfig(pending ? envWithVenueValues(env, pending) : env);
        if (!resolution.ok || !resolution.config) throw new VenueSettingsError(409, "venue_not_configured", "The venue has no settings yet; save them first.");
    }
    return savePending(characterId, { [MISSKEY_CONNECT_ENV]: connect ? "" : "off" });
}
