// v0.8.10.20: the Character's own .env wins over the inherited environment (normally already done by the preload).
import "./own-env.ts";
import { acquireCharacterOwnership, CharacterOwnershipConflictError, releaseCharacterOwnership, updateCharacterOwnershipMetadata, type CharacterOwnershipHandle } from "./character-ownership.ts";
import { giveWayWhileStarting } from "./start-priority.ts";

/**
 * v0.8.13.30: a second start of a Character that already runs (start-all while it runs, ...) ends quietly: the running
 * one is not affected, so this is a warning (exit code 0), not a crash. A folder held by something else (Heaven's
 * Door's editor) is an error the user has to act on (exit code 1). Both are written to data/log/console.txt.
 */
async function acquireOwnershipOrEnd(): Promise<CharacterOwnershipHandle> {
    try {
        return acquireCharacterOwnership(process.cwd(), { role: "runtime" });
    } catch (error) {
        if (!(error instanceof CharacterOwnershipConflictError)) throw error;
        const holders = error.entries.join(", ");
        const alreadyRunning = error.entries.length > 0 && error.entries.every((entry) => /\(runtime\b/u.test(entry));
        if (alreadyRunning) console.warn(`[Startup] This Character is already running (process ${holders}). This second start ends; the running one is not affected.`);
        else console.error(`[Startup] This Character's folder is in use (${holders}), so it was not started. If Heaven's Door is editing it, close the editor and start it again.`);
        const { closeConsoleLog } = await import("./console-log.ts");
        await closeConsoleLog();
        process.exit(alreadyRunning ? 0 : 1);
    }
}

// Ownership is the first product-local operation. Do not statically import handshake/config/Character
// modules above this point: they may read the Character Card. Every contender first takes the folder's lock
// (ownership/lock.sqlite) and proceeds only if it got it (v0.8.13.8.3).
const ownership = await acquireOwnershipOrEnd();
giveWayWhileStarting(); // T346: until it is connected (server.ts onConnected)
let ownershipReleased = false;
const releaseOwnership = () => {
    if (ownershipReleased) return;
    ownershipReleased = true;
    releaseCharacterOwnership(ownership);
};
process.once("exit", releaseOwnership);

try {
    // v0.8.13.8.4: temporary files left by writes cut off by a power cut or a forced end (this process now holds the folder).
    const { removeLeftoverTempFiles } = await import("./durable-file.ts");
    for (const file of removeLeftoverTempFiles([process.cwd()])) console.log(`[Startup] removed a leftover temporary file: ${file}`);

    // v0.8.9.3.1: a Character created from Akane Chat creates its own card on first start (before config reads its card).
    // v0.8.15.26: the card is data/characters/<Character ID>.png, so only the Character ID names it (never the instance ID;
    // without the Character ID the handshake below is the startup error).
    const provisionId = process.env.YAORI_CHARACTER_ID?.trim() || "";
    if (provisionId) {
        const { placeCardLorebook, provisionCharacterIfRequested } = await import("./character-provisioning.ts");
        const created = provisionCharacterIfRequested(process.cwd(), provisionId);
        if (created) console.log(`[Provisioning] created the Character Card for ${provisionId}: ${created}`);
        // v0.8.19.238: the lorebook the card carries becomes one of its RAG documents (works in every chat).
        // A card whose lorebook cannot be placed still starts the Character (the card keeps the lorebook).
        if (created) try { placeCardLorebook(process.cwd(), created); } catch (error) { console.warn(`[Provisioning] the card's lorebook could not be added to the RAG documents: ${error instanceof Error ? error.message : String(error)}`); }
    }
    const { resolveIndependentCharacterHandshakeConfig } = await import("./independent-character-handshake.ts");
    const resolution = resolveIndependentCharacterHandshakeConfig();
    if (!resolution.ok) {
        throw new Error(`Character identity is not configured: ${resolution.reason}`);
    }

    updateCharacterOwnershipMetadata(ownership, {
        instanceId: resolution.config.instanceId,
        characterId: resolution.config.characterId,
    });

    // One Character per Independent Character process. server.ts checks the same identity again (and that
    // data/characters holds only this Character's card, B28: other PNG files are named, never opened) and does not start
    // without it (v0.8.15.19, B27/B29; v0.8.15.26).
    // The long-term memory scheduler spreads its nightly start by this ID.
    process.env.YAORI_CHARACTER_OWNER_ID = resolution.config.characterId;

    await import("./server.ts");
} catch (error) {
    releaseOwnership();
    throw error;
}
