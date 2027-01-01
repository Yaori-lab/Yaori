/**
 * v0.8.15.176 (the image model, cloud or local, chosen from every place that has the AI model's Details; and a
 * test picture): the image model and the local image servers of the creation form's [Detailed settings], as in Heaven's Door's
 * (public/image-server-editor.js, the same file). The new Character does not exist yet, so the form keeps both — the image
 * servers typed here (`servers`, image-server-choice.ts ImageModelsChange) and the chosen image model (`choice`) — and sends
 * them with the creation; this module shows IC-Source's image models (the template) with the typed servers beside them,
 * checks a save against the template with the Characters' own startup check, and tests a picture with IC-Source's keys,
 * writing nothing. The creation (creation.ts) checks them again and writes the servers as the new Character's
 * character-pending-image-models.json (applied by the Character at its first start). v0.8.18.11: the choice is the AI model's
 * field imageModel (with the entry's settings, character-pending-model-entry.json), no longer on the card.
 */
import { templateModels } from "./creation-model-details.ts";
import { checkImageServer, imageModelsChangeOf, imageModelsView, parsePendingImageModels, PENDING_IMAGE_MODELS_SCHEMA, withImageModelsChange, type ImageModelsChange } from "./image-server-choice.ts";
import { testImageModel, type ImageCallRecorder, type ImageModelTest } from "./image-generation.ts";
import { ModelDetailsError } from "./model-entry.ts";
import { validateModels, type ModelsFile } from "./models-file.ts";
import { newCharacterApiKeys, newCharacterOptions, type NewCharacterOptions, type SettingsPaths } from "./new-character-settings.ts";

function template(paths: SettingsPaths): ModelsFile {
    const raw = templateModels(paths.independentCharacterSource) as unknown as ModelsFile;
    try { return validateModels(structuredClone(raw)); }
    catch (error) { throw new ModelDetailsError(409, `IC-Source's config/models.json does not pass the startup check: ${error instanceof Error ? error.message : String(error)}`); }
}
/** What the form keeps: the typed local image servers (null: none yet), checked against the template. */
export function creationImageServers(paths: SettingsPaths, value: unknown): ImageModelsChange | null {
    if (value === undefined || value === null) return null;
    let kept: ImageModelsChange;
    try { kept = parsePendingImageModels({ schemaVersion: PENDING_IMAGE_MODELS_SCHEMA, ...(value as object) }); }
    catch (error) { throw new ModelDetailsError(400, error instanceof Error ? error.message : String(error)); }
    const models = template(paths); // T336: a template that cannot be read is its own 409, not a refusal of the typed servers
    try { withImageModelsChange(models, kept); } catch (error) { throw new ModelDetailsError(400, error instanceof Error ? error.message : String(error)); }
    return kept;
}
/** The template with the typed servers in place of its local image servers (none typed: as it is). */
function withServers(models: ModelsFile, servers: ImageModelsChange | null): ModelsFile {
    return servers ? withImageModelsChange(models, servers) : models;
}
/** The image models a new Character could use: IC-Source's usable ones (new-character-settings.ts) and every typed local server (it has its URL). */
function creationImageModelOptions(paths: SettingsPaths, servers: ImageModelsChange | null, env: Readonly<Record<string, string | undefined>> = process.env): NewCharacterOptions["imageModels"] {
    const options = newCharacterOptions(paths, env);
    const typed = (servers?.local ?? []).map((item) => ({ id: item.id, label: item.label, provider: "local", model: item.model, size: item.size }));
    return [...options.imageModels.filter((entry) => entry.provider !== "local" || !typed.some((item) => item.id === entry.id)), ...typed];
}

/**
 * The form's image servers section: `{ servers?, save? }`. `servers` is what the form keeps, `save` a change of the screen
 * (image-server-choice.ts ImageModelsChange input). The answer has the shape a Character gives ({ current: { local, others }, pending: null }).
 */
export function creationImageServersView(paths: SettingsPaths, body: Record<string, unknown>) {
    const models = template(paths);
    let kept = creationImageServers(paths, body.servers);
    if (body.save !== undefined) {
        if (!body.save || typeof body.save !== "object" || Array.isArray(body.save)) throw new ModelDetailsError(400, "The image servers must be an object.");
        kept = imageModelsChangeOf(models, body.save as Record<string, unknown>); // a ModelDetailsError 400 with the reason when refused
    }
    return { view: { current: imageModelsView(withServers(models, kept)), pending: null }, servers: kept };
}

/**
 * The form's image model section: `{ servers? }` — the image models a new Character could use (the shape a Character gives,
 * { options }). v0.8.18.11 (the AI model is the whole set): which one an AI model uses is its entry's field
 * imageModel, kept with the entry's settings (creationModelEntries) and written with them.
 */
export function creationImageModel(paths: SettingsPaths, body: Record<string, unknown>, env: Readonly<Record<string, string | undefined>> = process.env) {
    return { view: { options: creationImageModelOptions(paths, creationImageServers(paths, body.servers), env) } };
}

/**
 * [Draw a test picture]: one picture by the image model (IC-Source's entry or a typed server) with IC-Source's keys. T189 (audit
 * 0.8.23.52 MA-03): each picture drawn recorded with `record` (Heaven's Door's calls in AI Model Activity: no Character is there yet).
 */
export async function creationImageModelTest(paths: SettingsPaths, body: Record<string, unknown>, env: Readonly<Record<string, string | undefined>> = process.env, fetchImpl: typeof fetch = fetch, record?: ImageCallRecorder): Promise<ImageModelTest> {
    const servers = creationImageServers(paths, body.servers);
    const id = typeof body.imageModel === "string" ? body.imageModel.trim() : "";
    if (!id) throw new ModelDetailsError(400, "Choose an image model first.");
    const entry = (withServers(template(paths), servers).imageModels ?? []).find((item) => item.id === id);
    if (!entry) throw new ModelDetailsError(400, `Image model ${id} does not exist in IC-Source's models.json imageModels nor among the typed servers.`);
    const keys = newCharacterApiKeys(paths);
    return testImageModel(entry, { fetchImpl, apiKey: (envName) => keys.get(envName) ?? env[envName], ...(record ? { record } : {}) });
}
export { checkImageServer };
