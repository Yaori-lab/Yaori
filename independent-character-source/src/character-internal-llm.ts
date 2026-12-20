import { resolveCharacterApiKey } from "./api-keys.ts";
import { getCharacterConfigs, type ModelConfig } from "./config.ts";
import type { ApiKeyProvider } from "./model.ts";
import { characterInternalModelRouteForPurpose } from "./model-router.ts";
import type { LlmCallPurpose } from "./llm-call-telemetry.ts";

function characterModelId(characterId: string): string {
    const character = getCharacterConfigs().find((item) => item.id === characterId);
    if (!character) throw new Error(`Character ${characterId} is not configured.`);
    return character.model;
}

/** Worker-safe Character model route: configuration snapshot only, never the live Character registry. */
export function characterModelsForPurpose(characterId: string, purpose: LlmCallPurpose): ModelConfig[] {
    return characterInternalModelRouteForPurpose(characterModelId(characterId), purpose);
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
