/**
 * v0.8.15.176 (the image model, cloud or local, chosen from every place that has the AI model's Details; and a
 * test picture): the image model of Heaven's Door's Details, shown and tested.
 * - read: the image models this Character can use now (character-store.ts characterModelOptions: a cloud one with its key
 *   in the Character's .env or the environment, a local one with its URL). v0.8.18.11: no choice of the card any more.
 * - test: one picture by the chosen image model with the Character's keys (image-generation.ts testImageModel, the same
 *   file as the Character's), without the LLM; nothing is written. T189: each picture is the Character's call in AI Model Activity
 *   (server.ts pictureCalls).
 * The answer's shape is the Character's management API `image-model`, so the shared screen file serves both.
 */
import { characterImageModelApiKey, characterModelOptions, characterModelsFile, readCharacterConfig } from "./character-store.ts";
import { testImageModel, type ImageCallRecorder, type ImageModelTest } from "./image-generation.ts";
import { ModelDetailsError } from "./model-entry.ts";
import { routerKeyOfEntry, validateImageModels, type ModelPricing } from "./models-file.ts";

/** v0.8.18.11 (the AI model is the whole set): the options only; which one an AI model uses is its entry's imageModel (model-details). */
export type CharacterImageModel = { options: Array<{ id: string; label: string; provider: string; model: string; size: string; pricing?: ModelPricing; apiKeyEnv?: string }> }; // v0.8.19.133: pricing; v0.8.22.61: a router's key's name (which router's picture it shows)
/** v0.8.19.133 (the image models' prices in the Details): an entry's price, when it has one. */
function pricedOf(entry: { pricing?: ModelPricing }): { pricing?: ModelPricing } { return entry.pricing ? { pricing: entry.pricing } : {}; }


export function readCharacterImageModel(characterId: string): CharacterImageModel {
    const options = characterModelOptions(characterId).imageModels.map((entry) => ({ id: entry.id, label: entry.label, provider: entry.provider, model: entry.model, size: entry.size ?? "1024x1024", ...pricedOf(entry), ...routerKeyOfEntry(entry) /* v0.8.22.61: its router's picture */ }));
    return { options };
}

/** The image model of the Character's AI model's set (as models-file.ts imageModelOf: its own, else the same provider's first). */
function setImageModelId(file: ReturnType<typeof characterModelsFile>, modelId: string): string {
    const model = file.models.find((entry) => entry.id === modelId) as ({ provider: string; imageModel?: unknown } | undefined);
    if (!model) return "";
    if (typeof model.imageModel === "string") return model.imageModel;
    return (file.imageModels ?? []).find((entry) => entry.provider === model.provider)?.id ?? "";
}

/**
 * One picture by the given image model, else the one of the Character's AI model's set. T189 (audit 0.8.23.52 MA-03): each picture
 * drawn is the Character's call in AI Model Activity (`record` gets its ID and name; a running Character draws it itself instead).
 */
export async function testCharacterImageModel(characterId: string, input: Record<string, unknown>, fetchImpl: typeof fetch = fetch, record?: (who: { id: string; name: string }) => ImageCallRecorder): Promise<ImageModelTest> {
    const file = characterModelsFile(characterId), config = readCharacterConfig(characterId);
    const id = typeof input.imageModel === "string" && input.imageModel.trim() ? input.imageModel.trim() : setImageModelId(file, config.model);
    if (!id) throw new ModelDetailsError(400, "This AI model has no image model (its provider has none); choose one.");
    const entry = validateImageModels(file.imageModels ?? []).find((item) => item.id === id);
    if (!entry) throw new ModelDetailsError(400, `Image model ${id} does not exist in this Character's models.json imageModels.`);
    return testImageModel(entry, { fetchImpl, apiKey: (envName) => characterImageModelApiKey(characterId, entry.provider, envName), ...(record ? { record: record({ id: characterId, name: config.name }) } : {}) });
}
