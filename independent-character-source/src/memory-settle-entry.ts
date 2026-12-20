// T169 (the memory settling, memory-settle.ts): the process Heaven's Door starts in this Character's folder while the Character is
// a book. Heaven's Door holds the folder (its edit session, ownership/lock.sqlite), so this process takes no lock of its own and
// starts nothing else (no server, no chat, no night; the Character's console log is not begun again: what this writes is in
// Heaven's Door's log). It uses the Character's own .env (its keys) and its own Embedding models.
// T175: its Embedding calls go to AI Model Activity and are kept (data/llm-calls) as the Character's own calls, the same way as
// while the Character runs (llm-activity-transport.ts sendCallsToLlmActivity).
// The progress goes to Heaven's Door on the IPC channel: { done, total } after each step, then { finished: { done, total,
// failures } }; an error that stops it before the count is { error }. { stop: true } from Heaven's Door (the editor closed) stops it
// between requests (a message, not a signal: the same on every OS).
import "./own-env.ts";
import { format } from "node:util";
import { levelTag } from "./console-log-format.ts";

// T178: Heaven's Door writes what this process writes into its own log, by the tag of each line on the standard error
// (console-log-format.ts WARN_TAG / ERROR_TAG): a warning stays a warning there (every line here was an error in its errors.txt).
for (const level of ["warn", "error"] as const) {
    console[level] = (...args: unknown[]) => { process.stderr.write(`${format(...args).split(/\r?\n/u).map((line) => `${levelTag(level)}${line}`).join("\n")}\n`); };
}

const send = (message: Record<string, unknown>) => { process.send?.(message); };
let stopping = false;
process.on("message", (told) => { if ((told as { stop?: unknown } | null)?.stop === true) stopping = true; });

/**
 * T175: the calls of the settling sent to AI Model Activity as the Character's, with its heartbeat (AI Model Activity does not
 * show the calls of a Character whose heartbeat stopped, as it did when the Character became a book). The heartbeat has no port:
 * there is no server to read the kept calls from; the Character's next start gives them. The close sends what is left.
 * Its version is the one Heaven's Door gives (the first argument: the Character's record, read from its package.json there).
 */
async function sendingCallsToLlmActivity(characterId: string, characterName: string, version: string): Promise<() => Promise<void>> {
    const { llmActivityTransportConfig, sendCallsToLlmActivity, sendingWithHeartbeat } = await import("./llm-activity-transport.ts");
    const { getLlmActivityConnectionConfig, getServicePortsConfig } = await import("./config.ts");
    return sendingWithHeartbeat(sendCallsToLlmActivity(llmActivityTransportConfig(getServicePortsConfig(), getLlmActivityConnectionConfig())), { id: characterId, name: characterName, version });
}

async function settle(): Promise<void> {
    const { resolveIndependentCharacterHandshakeConfig } = await import("./independent-character-handshake.ts");
    const resolution = resolveIndependentCharacterHandshakeConfig();
    if (!resolution.ok) throw new Error(`Character identity is not configured: ${resolution.reason}`);
    const characterId = resolution.config.characterId;
    process.env.YAORI_CHARACTER_OWNER_ID = characterId;
    const { CHARACTERS } = await import("./character.ts");
    const character = CHARACTERS[characterId as keyof typeof CHARACTERS];
    if (!character) throw new Error(`Character ${characterId} is not configured in this Character folder.`);
    const version = process.argv[2]?.trim();
    if (!version) throw new Error("The Character's version was not given (Heaven's Door gives it as the first argument).");
    const closeLlmActivity = await sendingCallsToLlmActivity(characterId, character.name, version);
    try { await settleWith(characterId); }
    finally { await closeLlmActivity(); }
}

/** The settling of the three kinds (memory-settle.ts), with the same stores and models as the Character's start. */
async function settleWith(characterId: string): Promise<void> {
    const { PerCharacterLongTermMemoryWriteStore } = await import("./long-term-memory-per-character-db.ts");
    const { LongTermMemoryEmbeddingIndexer, createLongMemoryEmbeddingClient, createLongMemoryAdditionalEmbeddingClients } = await import("./long-term-memory-embedding.ts");
    const { createSparseEmbeddingClients } = await import("./sparse-embedding.ts");
    const { setEarlierEpisodeSearch, earlierEpisodeIndexer } = await import("./earlier-episodes.ts");
    const { SqliteRecentEpisodes } = await import("./recent-episodic-state.ts");
    const { pictureVectorIndex } = await import("./picture-vectors.ts");
    const { settleMemories } = await import("./memory-settle.ts");
    // the same stores and models as the Character's start (server.ts initializeLongTermMemory)
    const client = createLongMemoryEmbeddingClient();
    const additional = createLongMemoryAdditionalEmbeddingClients();
    const memories = new LongTermMemoryEmbeddingIndexer(new PerCharacterLongTermMemoryWriteStore(undefined, undefined, { includeDisabled: true }), client, [...additional, ...createSparseEmbeddingClients()]);
    setEarlierEpisodeSearch(new SqliteRecentEpisodes(), client, additional);
    const episodes = earlierEpisodeIndexer([characterId]);
    const result = await settleMemories([
        { name: "memories", missing: () => memories.pendingCount(), make: async (onStored, shouldStop) => { await memories.indexPending(shouldStop, onStored); } },
        { name: "episodes", missing: () => episodes?.pendingCount() ?? 0, make: async (onStored, shouldStop) => { await episodes?.indexPending(shouldStop, onStored); } },
        { name: "pictures", missing: () => pictureVectorIndex.missingCount(), make: (onStored, shouldStop) => pictureVectorIndex.makeMissing(characterId, () => onStored(1), shouldStop) },
    ], (progress) => send(progress), () => stopping);
    send({ finished: result });
}

let code = 0;
try { await settle(); }
catch (error) {
    code = 1;
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[MemorySettle] the memories could not be settled: ${message}`);
    send({ error: message });
}
process.disconnect?.();
process.exitCode = code;
