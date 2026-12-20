/**
 * v0.8.15.80 (asked for in v0.8.15.75): [Detailed settings] on the right of the AI model in the creation form. The
 * new Character does not exist yet, so nothing is written while the form is open: the screen keeps the settings it saved
 * (the entries of a request, model-entry.ts version 2) and sends them with the creation; this module shows an entry of
 * IC-Source's config/models.json (the template the new Character gets) with those entries applied, and checks a save
 * against the template with the Characters' own startup check. The creation (creation.ts) checks them again and writes
 * them as the new Character's character-pending-model-entry.json, which it applies itself at its first start (only the
 * Character writes its models.json). model-entry.ts, model-capabilities.ts, model-parameters.ts and models-file.ts are
 * byte-identical copies of the Character's.
 */
import { requiredStoredJson } from "./stored-file.ts";
import { storedModelsFile } from "./stored-models.ts";
import path from "node:path";
import { ModelDetailsError, PENDING_MODEL_ENTRY_SCHEMA, detailsOf, parsePendingEntries, savePending, withPendingEntries, type ModelDetails, type PendingModelEntry, type RawModels } from "./model-entry.ts";
import { withImageModelsChange, type ImageModelsChange } from "./image-server-choice.ts";
import type { ModelsFile } from "./models-file.ts";

export { ModelDetailsError };

export function templateModels(independentCharacterSource: string): RawModels {
    // v0.8.22.19 (R10): through the one entry and the whole of the file's own check (stored-models.ts)
    try { return requiredStoredJson(path.join(independentCharacterSource, "config", "models.json"), storedModelsFile).file as RawModels; }
    catch (error) { throw new ModelDetailsError(409, `IC-Source's config/models.json could not be read: ${error instanceof Error ? error.message : String(error)}`); }
}

/** The entries the screen sends (none when absent), read as a request (version 2). */
export function creationEntries(value: unknown): PendingModelEntry[] {
    if (value === undefined || value === null) return [];
    return parsePendingEntries({ schemaVersion: PENDING_MODEL_ENTRY_SCHEMA, entries: value });
}

/**
 * v0.8.18.11 (the AI model is the whole set, its image model a field of the entry): the template as the new
 * Character will have it before the entries' settings — with the local image servers typed in the form (the Character
 * applies them first), so that an entry may name one.
 */
export function creationBaseModels(independentCharacterSource: string, servers: ImageModelsChange | null): RawModels {
    const raw = templateModels(independentCharacterSource);
    return servers ? withImageModelsChange(raw as unknown as ModelsFile, servers) as unknown as RawModels : raw;
}

/**
 * The screen's [Detailed settings]: `{ model, entries, fields? }`. Without fields, the entry as the new Character would have it;
 * with fields, a save — the entries after it (checked whole against the template) and the entry as saved.
 */
export function creationModelDetails(independentCharacterSource: string, body: Record<string, unknown>, servers: ImageModelsChange | null = null): { details: ModelDetails & { pending: false }; entries: PendingModelEntry[] } {
    const model = typeof body.model === "string" ? body.model.trim() : "";
    if (!model) throw new ModelDetailsError(400, "model is required.");
    const raw = creationBaseModels(independentCharacterSource, servers); // v0.8.18.11
    let entries = creationEntries(body.entries);
    let applied: RawModels | null = null;
    if (body.fields !== undefined) {
        if (!body.fields || typeof body.fields !== "object" || Array.isArray(body.fields)) throw new ModelDetailsError(400, "The settings must be an object.");
        ({ entries, applied } = savePending(raw, entries, model, body.fields as Record<string, unknown>)); // v0.8.15.105: built and checked once
    }
    // pending: false — nothing waits in a Character yet; the screen keeps these until the creation.
    return { details: { ...detailsOf(applied ?? (entries.length ? withPendingEntries(raw, entries) : raw), model), pending: false }, entries };
}
