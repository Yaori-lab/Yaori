import { GLOBAL_API_KEY_ENVS, isCharacterModelApiKeyConfigured } from "./api-keys.ts";
import { getDisabledProviders, getModelConfigs, getSelectableModelConfigs } from "./config.ts";
import { inPullDownOrder, localModelRegistered, shownModelLabel, usableModelRoutes } from "./models-file.ts";

/**
 * The AI models this Character can use now (its editors' AI model pull-down, the comparison window, and, v0.9.2 (T49), the AI
 * models it may give a voice of its own inner meeting: deliberation.ts newVoiceLines). Out of server.ts (v0.9.2), the one list.
 */
export function availableCharacterModels(characterId: string) {
    // v0.8.10.15: each model also carries the models it would actually try (usable fallback order) and its auxModel's.
    const { usable, route } = usableModelRoutes({ disabledProviders: getDisabledProviders(), models: getModelConfigs() },
        (model) => isCharacterModelApiKeyConfigured(characterId, model.provider, model.apiKeyEnv));
    // v0.8.18.5 (the AI model pull-down does not show a local LLM that is not installed: only the models set up in [API keys / local LLM settings]): a local LLM is offered only once its server URL is set (Akane Chat's [API keys / local LLM settings]),
    // as any other model only with its key (v0.8.15.152 offered every local LLM, its URL to be entered in [Detailed settings]). A Character
    // whose own model is not offered is told so by the editors (currentModelUnavailable), as before.
    // v0.8.18.13: in the order of models.json, a custom AI model after its base (models-file.ts inPullDownOrder)
    return inPullDownOrder(getSelectableModelConfigs())
        .filter((model) => usable.has(model.id))
        .map((model) => ({
            id: model.id,
            label: shownModelLabel(model), // v0.8.19.31: a local model as "(local:<address>)"
            provider: model.provider,
            ...(model.provider === "local" ? { registered: localModelRegistered(model) } : {}),
            apiKeyEnv: model.apiKeyEnv ?? GLOBAL_API_KEY_ENVS[model.provider],
            ...(model.pricing ? { pricing: model.pricing } : {}), // v0.8.19.50: the price the pull-down shows
            defaultCharacterModel: model.defaultCharacterModel === true,
            route: route(model.id),
            auxModel: model.auxModel,
            auxRoute: route(model.auxModel),
        }));
}
