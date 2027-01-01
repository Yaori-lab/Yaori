import { isCharacterModelApiKeyConfigured, resolveCharacterApiKey } from "./api-keys.ts";
import { getCharacterConfigs, getDefaultModelSetting, getDisabledProviders, getModelConfigs, type CharacterConfig, type ModelConfig } from "./config.ts";
import { usableModelRoutes } from "./models-file.ts";
import type { ApiKeyProvider } from "./model.ts";
import { characterInternalModelRouteForPurpose } from "./model-router.ts";
import type { LlmCallPurpose } from "./llm-call-telemetry.ts";
import { triedOrder } from "./free-use.ts"; // T347

/**
 * v0.8.13.27: the model this Character talks with. Its own model while it can be used (an API key for it, its provider
 * not disabled); otherwise Akane Chat's default AI model when that one can be used. The card keeps its own model.
 * T333: here (the configuration only), so that its memory work and research, also in a worker, use the same model.
 */
export function effectiveModelId(config: CharacterConfig): string {
    try {
        const { usable, whyNot } = usableModelRoutes({ disabledProviders: getDisabledProviders(), models: getModelConfigs() },
            (model) => isCharacterModelApiKeyConfigured(config.id, model.provider, model.apiKeyEnv));
        if (usable.has(config.model)) return config.model;
        const fallback = getDefaultModelSetting();
        if (fallback && fallback !== config.model && usable.has(fallback)) {
            saidStandIn(config, fallback, whyNot(config.model));
            return fallback;
        }
    } catch { /* the Character's own model; the router reports what is wrong */ }
    return config.model;
}

/** T333: said once for each model that stands in and each reason (the memory work asks too, many times a night), not at every asking. */
const standInsSaid = new Set<string>();
function saidStandIn(config: CharacterConfig, fallback: string, why: string | null): void {
    const key = `${config.id}\0${config.model}\0${fallback}\0${why}`;
    if (standInsSaid.has(key)) return;
    standInsSaid.add(key);
    console.warn(`[Model] ${config.name}: ${config.model} cannot be used now (${why}); using the default AI model ${fallback}.`);
}

/** T333: the models a Character's internal work of `purpose` asks in turn: the route of the model it talks with now (T347: the models its key has no free use of last). */
export function characterModelsOf(config: CharacterConfig, purpose: LlmCallPurpose): ModelConfig[] {
    const route = characterInternalModelRouteForPurpose(effectiveModelId(config), purpose);
    return triedOrder(route, (model) => {
        try { return resolveCharacterApiKey(config.id, model.provider, model.label, model.apiKeyEnv); } catch { return null; }
    }).map((at) => route[at]!);
}

/** Worker-safe Character model route: configuration snapshot only, never the live Character registry. */
export function characterModelsForPurpose(characterId: string, purpose: LlmCallPurpose): ModelConfig[] {
    const character = getCharacterConfigs().find((item) => item.id === characterId);
    if (!character) throw new Error(`Character ${characterId} is not configured.`);
    return characterModelsOf(character, purpose);
}

export function characterModelIdsForPurpose(characterId: string, purpose: LlmCallPurpose): string[] {
    return characterModelsForPurpose(characterId, purpose).map((model) => model.id);
}

/** Internal cognition uses the same Character-specific credential resolution as public speech. */
export function characterInternalApiKey(
    characterId: string,
    provider: ApiKeyProvider,
    label: string,
    configuredEnvName?: string,
): string {
    return resolveCharacterApiKey(characterId, provider, label, configuredEnvName);
}
