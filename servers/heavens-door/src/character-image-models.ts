/**
 * v0.8.15.174 (a local image server set up and checked in the AI model's details, as the other local LLMs are):
 * the local image servers (models.json imageModels, provider "local") at the bottom of [Detailed settings] in Heaven's Door's editor,
 * as in Akane Chat's (public/image-server-editor.js). Like the Embedding model (character-embedding.ts) it is saved into
 * the request the Character applies itself on its next start (character-pending-image-models.json): Heaven's Door does
 * not write the Character's models.json. What a change means and its check are image-server-choice.ts, the Character's
 * own file (a byte-identical copy).
 */
import { storedJson } from "./stored-file.ts";
import path from "node:path";
import { characterEmbeddingStatus } from "./character-store.ts";
import { replaceFileDurableSync } from "./durable-file.ts";
import { PENDING_IMAGE_MODELS_FILE, imageModelsChangeOf, imageModelsView, parsePendingImageModels, pendingImageModelsText, withImageModelsChange, type ImageModelsView, type PendingImageModels } from "./image-server-choice.ts";
import { ModelDetailsError, PENDING_MODEL_ENTRY_FILE, parsePendingEntries, pendingEntriesText, withPendingEntries, type RawModels } from "./model-entry.ts";
import { validateModels, type ModelsFile } from "./models-file.ts";

export type CharacterImageModels = { current: ImageModelsView; pending: ImageModelsView | null };


function stateOf(characterId: string): { directory: string; models: ModelsFile; pending: PendingImageModels | null } {
    let status: ReturnType<typeof characterEmbeddingStatus>;
    try { status = characterEmbeddingStatus(characterId); }
    catch (error) { throw new ModelDetailsError(500, `The Character's config/models.json cannot be read (${error instanceof Error ? error.message : String(error)}).`); }
    let models: ModelsFile;
    try { models = validateModels(structuredClone(status.models) as ModelsFile); }
    catch (error) { throw new ModelDetailsError(500, `The Character's config/models.json does not pass the startup check (${error instanceof Error ? error.message : String(error)}).`); }
    const request = path.join(status.directory, PENDING_IMAGE_MODELS_FILE);
    // v0.8.22.19 (R10): the waiting request through the one entry: one that is there and cannot be read, or is no request of this
    // version, is an error naming the file (it was "none", because the Character drops it at its start, and the next save wrote over it)
    const pending = storedJson(request, parsePendingImageModels);
    return { directory: status.directory, models, pending };
}

/** The local image servers of the Character's models.json and the ones waiting for its next start. */
export function readCharacterImageModels(characterId: string): CharacterImageModels {
    const { models, pending } = stateOf(characterId);
    let pendingView: ImageModelsView | null = null;
    if (pending) { try { pendingView = imageModelsView(withImageModelsChange(models, pending)); } catch { pendingView = null; } }
    return { current: imageModelsView(models), pending: pendingView };
}

/** Saves the screen's set of local image servers into the request (checked against the Character's models.json). */
export function saveCharacterImageModels(characterId: string, input: Record<string, unknown>): CharacterImageModels {
    const { directory, models } = stateOf(characterId);
    const change = imageModelsChangeOf(models, input); // a ModelDetailsError 400 with the reason when refused
    // v0.8.18.11: the settings waiting for the next start may name a local server as an AI model's image model: one removed
    // here while named is refused with the reason (the Character would drop the whole request at its start otherwise)
    const entriesFile = path.join(directory, PENDING_MODEL_ENTRY_FILE);
    const entries = storedJson(entriesFile, parsePendingEntries); // v0.8.22.19 (R10): through the entry; unreadable is an error naming the file (it was "none")
    if (entries) {
        // v0.8.18.12: a server removed leaves the waiting image fallbacks (as withImageModelsChange does for models.json)
        const next = withImageModelsChange(models, change);
        const kept = new Set((next.imageModels ?? []).map((entry) => entry.id));
        const trimmed = entries.map((entry) => (Array.isArray(entry.fields.imageFallback) ? { ...entry, fields: { ...entry.fields, imageFallback: (entry.fields.imageFallback as unknown[]).filter((id) => kept.has(String(id))) } } : entry));
        if (entries.length) withPendingEntries(next as unknown as RawModels, trimmed);
        if (JSON.stringify(trimmed) !== JSON.stringify(entries)) replaceFileDurableSync(entriesFile, pendingEntriesText(trimmed), "utf8");
    }
    replaceFileDurableSync(path.join(directory, PENDING_IMAGE_MODELS_FILE), pendingImageModelsText(change), "utf8");
    return readCharacterImageModels(characterId);
}
