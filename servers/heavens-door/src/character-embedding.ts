/**
 * v0.8.15.137 (the AI model details of HD and GE get the Embedding model too): the Embedding model at the bottom
 * of [Detailed settings] in Heaven's Door's editor, as in Akane Chat's (public/embedding-editor.js). Like the AI model's settings
 * (character-model-details.ts) it is saved into the request the Character applies itself on its next start
 * (character-pending-embedding.json, the same request as Akane Chat's editor and "Set for all Characters"): Heaven's Door
 * does not write the Character's models.json. What a choice means and its check are embedding-choice.ts, the
 * Character's own file (a byte-identical copy).
 */
import { storedJson } from "./stored-file.ts";
import path from "node:path";
import { characterEmbeddingStatus } from "./character-store.ts";
import { replaceFileDurableSync } from "./durable-file.ts";
import { PENDING_EMBEDDING_FILE, embeddingChangeOf, embeddingView, mergedPendingEmbedding, parsePendingEmbedding, pendingEmbeddingText, pendingView,
    withPendingEmbedding, type EmbeddingView, type PendingEmbedding } from "./embedding-choice.ts";
import { PENDING_CUSTOM_MODELS_FILE, parsePendingCustomModels, withCustomModels } from "./custom-models.ts";
import { ModelDetailsError, type RawModels } from "./model-entry.ts";
import { validateModels, type ModelsFile } from "./models-file.ts";

/** v0.8.15.139: of an AI model (the Embedding models are its attribute), in the shape the Character answers. */
export type CharacterEmbedding = { current: EmbeddingView; pending: EmbeddingView | null };

type Status = ReturnType<typeof characterEmbeddingStatus>;
/**
 * The Character's state for this screen, its models.json read once (v0.8.15.138, E137-01 of the efficiency review of
 * v0.8.15.137), and the request waiting for its next start (null when there is none; one that is no request of this version is an error).
 */
function stateOf(characterId: string): { status: Status; models: ModelsFile; pending: PendingEmbedding | null } {
    let status: Status;
    try { status = characterEmbeddingStatus(characterId); }
    catch (error) { throw new ModelDetailsError(500, `The Character's config/models.json cannot be read (${error instanceof Error ? error.message : String(error)}).`); }
    let models: ModelsFile;
    try { models = validateModels(structuredClone(status.models) as ModelsFile); }
    catch (error) { throw new ModelDetailsError(500, `The Character's config/models.json does not pass the startup check (${error instanceof Error ? error.message : String(error)}).`); }
    const request = path.join(status.directory, PENDING_EMBEDDING_FILE);
    // v0.8.20.1: a request that is there and is not one of this version is an error (said to the screen), not "no request".
    // v0.8.22.19 (R10): through the one entry, whose error names the file; null only when none waits.
    const pending = storedJson(request, parsePendingEmbedding);
    return { status, models, pending };
}

/**
 * The Character's AI models with the ones waiting for its next start (a router's or a custom AI model given while it did not ask for
 * them): the editor offers those too, and their [Detailed settings] opens as any other's. A request that does not apply is left out.
 */
function withWaitingModels(directory: string, models: ModelsFile): ModelsFile {
    const change = storedJson(path.join(directory, PENDING_CUSTOM_MODELS_FILE), parsePendingCustomModels);
    if (!change) return models;
    try { return validateModels(withCustomModels(models as unknown as RawModels, change) as unknown as ModelsFile); } catch { return models; }
}

/** The Embedding models of an AI model of the Character (its models.json) and the ones waiting for its next start. */
export function readCharacterEmbedding(characterId: string, modelId: string): CharacterEmbedding {
    const { status, models: own, pending } = stateOf(characterId);
    const models = withWaitingModels(status.directory, own);
    return { current: embeddingView(models, modelId, status.usable), pending: pending ? pendingView(models, pending, modelId, status.usable) : null };
}

/** Saves a change of the screen into the request (checked against the Character's models.json with its startup check). */
export function saveCharacterEmbedding(characterId: string, input: Record<string, unknown>): CharacterEmbedding {
    const { status, models, pending } = stateOf(characterId);
    let base = models, previous = pending;
    if (previous) { try { base = validateModels(withPendingEmbedding(models, previous)); } catch { previous = null; } }
    const change = embeddingChangeOf(base, input); // a ModelDetailsError 400 with the reason when refused
    const next = mergedPendingEmbedding(previous, change);
    replaceFileDurableSync(path.join(status.directory, PENDING_EMBEDDING_FILE), pendingEmbeddingText(next), "utf8");
    return { current: embeddingView(models, change.model, status.usable), pending: pendingView(models, next, change.model, status.usable) };
}
