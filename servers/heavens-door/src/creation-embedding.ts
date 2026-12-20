/**
 * v0.8.15.137 (the AI model details of HD and GE get the Embedding model too): the Embedding model at the bottom
 * of the creation form's [Detailed settings], as in Akane Chat's (public/embedding-editor.js). Like the AI model's settings
 * (creation-model-details.ts) the new Character does not exist yet: the form keeps the choice and sends it with the
 * creation; this module shows IC-Source's Embedding model (the template) with that choice applied, and checks a save
 * against the template with the Characters' own startup check, writing nothing. The creation (creation.ts) checks it
 * again and writes it as the new Character's character-pending-embedding.json, which it applies itself at its first
 * start. What a choice means and its check are embedding-choice.ts, the Character's own file (a byte-identical copy).
 */
import { templateModels } from "./creation-model-details.ts";
import { embeddingChangeOf, embeddingView, mergedPendingEmbedding, parsePendingEmbedding, PENDING_EMBEDDING_SCHEMA, withPendingEmbedding, type PendingEmbedding } from "./embedding-choice.ts";
import { ModelDetailsError } from "./model-entry.ts";
import { validateModels, type ModelsFile } from "./models-file.ts";
import { newCharacterEmbeddingUsable, type SettingsPaths } from "./new-character-settings.ts";

function template(paths: SettingsPaths): ModelsFile {
    const raw = templateModels(paths.independentCharacterSource) as unknown as ModelsFile;
    try { return validateModels(structuredClone(raw)); }
    catch (error) { throw new ModelDetailsError(409, `IC-Source's config/models.json does not pass the startup check: ${error instanceof Error ? error.message : String(error)}`); }
}
/** v0.8.15.139: what the form keeps — a request of this version (null: none yet), checked against the template. */
function keptOf(models: ModelsFile, value: unknown): PendingEmbedding | null {
    if (value === undefined || value === null) return null;
    let pending: PendingEmbedding;
    try { pending = parsePendingEmbedding({ schemaVersion: PENDING_EMBEDDING_SCHEMA, ...(value as object) }); }
    catch (error) { throw new ModelDetailsError(400, error instanceof Error ? error.message : String(error)); }
    validateModels(withPendingEmbedding(models, pending)); // a ModelDetailsError 400 with the reason when refused
    return pending;
}

/** The Embedding models the form sends with the creation (none: the template as it is), checked against the template. */
export function creationEmbeddingPending(paths: SettingsPaths, value: unknown): PendingEmbedding | null {
    return value === undefined || value === null ? null : keptOf(template(paths), value);
}

/**
 * The form's [Detailed settings]: `{ model, choice?, save? }`. `choice` is what the form keeps (from earlier saves), `save` a change
 * of the screen (embedding-choice.ts EmbeddingChange). The answer has the shape a Character gives (embedding-editor.js
 * reads both) for `model`, and what the form keeps from now on.
 */
export function creationEmbedding(paths: SettingsPaths, body: Record<string, unknown>, env: Readonly<Record<string, string | undefined>> = process.env) {
    const models = template(paths);
    let kept = keptOf(models, body.choice);
    const base = kept ? validateModels(withPendingEmbedding(models, kept)) : models;
    const usable = newCharacterEmbeddingUsable(paths, models.disabledProviders ?? [], env);
    let modelId = typeof body.model === "string" ? body.model.trim() : "";
    if (body.save !== undefined) {
        if (!body.save || typeof body.save !== "object" || Array.isArray(body.save)) throw new ModelDetailsError(400, "The Embedding models must be an object.");
        const change = embeddingChangeOf(base, body.save as Record<string, unknown>); // a ModelDetailsError 400 with the reason when refused
        kept = mergedPendingEmbedding(kept, change);
        modelId = change.model;
    }
    if (!modelId) throw new ModelDetailsError(400, "model is required.");
    const applied = kept ? validateModels(withPendingEmbedding(models, kept)) : models;
    return { view: { current: embeddingView(applied, modelId, usable), pending: null }, choice: kept };
}
