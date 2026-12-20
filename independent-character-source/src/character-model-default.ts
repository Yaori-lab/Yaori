export type CharacterModelDefaultCandidate = {
    id: string;
    provider: string;
    defaultCharacterModel?: boolean;
};

/**
 * Choose the default Character Model from an already availability-filtered list.
 *
 * Provider choice:
 * - reuse preferredProvider when it still has at least one available model;
 * - otherwise use the provider of the first available model (models.json order).
 *
 * Model choice within that provider:
 * - first available defaultCharacterModel=true wins;
 * - if no default is available, first available model wins.
 *
 * Multiple defaults are deliberately allowed; array order is the tie-breaker.
 */
export function chooseDefaultCharacterModelId(
    models: readonly CharacterModelDefaultCandidate[],
    preferredProvider = "",
): string | null {
    if (models.length === 0) return null;
    const normalizedPreferred = String(preferredProvider ?? "").trim();
    const provider = normalizedPreferred && models.some((model) => model.provider === normalizedPreferred)
        ? normalizedPreferred
        : models[0]!.provider;
    const providerModels = models.filter((model) => model.provider === provider);
    return providerModels.find((model) => model.defaultCharacterModel === true)?.id
        ?? providerModels[0]?.id
        ?? null;
}
