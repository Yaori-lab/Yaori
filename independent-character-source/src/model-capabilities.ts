/**
 * v0.8.15.75 (editing models.json by hand can stop a Character from starting, so a screen is
 * needed): which settings of a model entry a screen may offer, and which values. One table for every screen
 * (Akane Chat's default AI model and character editor, Heaven's Door, Gold Experience — byte-identical copies of this
 * file, as chat-index.ts is). What it offers always passes the startup check (models-file.ts validateModels and
 * model-parameters.ts; a test walks every combination), and it offers only what is sent to the model: a value the
 * startup check accepts but the request leaves out (temperature for Anthropic, say) is not offered.
 *
 * `checked: false`: this release has no rule of its own for that model (models-file.ts lets it through as written);
 * the choices are the general ones and the API may still refuse a value — the screen says so.
 *
 * No imports: the copies in other components stand alone.
 */
// v0.8.15.152 (the speech model on a local LLM too): "local" is a local LLM server answering as OpenAI's Chat
// Completions (Ollama, llama.cpp, vLLM …) at the entry's baseUrl; it needs no API key.
// v0.8.19.219: "router" is a model of an OpenAI-compatible router (OpenRouter, OrcaRouter …): the same Chat Completions at the
// router's URL (the entry's baseUrl), with the router's API key (ROUTER_API_KEY).
// T171: "mistral" (MISTRAL_API_KEY) T172: "deepseek" (DEEPSEEK_API_KEY) and T173: "moonshot" (MOONSHOT_API_KEY, Kimi) are AI services answering as Chat Completions at their own URL (model.ts CHAT_SERVICES).
export type ApiKeyProvider = "anthropic" | "google" | "sakana" | "openai" | "meta" | "xai" | "mistral" | "deepseek" | "moonshot" | "local" | "router";
export type CapabilityEffort = "none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
export type CapabilityVerbosity = "low" | "medium" | "high";

export type ModelParameterCapabilities = {
    /** Values reasoning.enabled may take (leaving it out is always allowed). Empty: not used for this model. */
    reasoningEnabled: readonly boolean[];
    /** Values reasoning.effort may take (leaving it out is always allowed). Empty: not used for this model. */
    efforts: readonly CapabilityEffort[];
    /** When reasoning.enabled is false, only these efforts (absent: the same as efforts). */
    effortsWhenDisabled?: readonly CapabilityEffort[];
    /** When reasoning.enabled is true, only these efforts (absent: the same as efforts). */
    effortsWhenEnabled?: readonly CapabilityEffort[];
    /** temperature (0 to 2) is sent for this model. */
    temperature: boolean;
    /** temperature is sent only when reasoning is off (effort "none", or enabled false): GPT 6 Sol. */
    temperatureOnlyWithoutReasoning?: true;
    /** Values verbosity may take. Empty: not used for this model. */
    verbosity: readonly CapabilityVerbosity[];
    /** The rules come from this release's own checks (true), or are the general choices (false). */
    checked: boolean;
    /** v0.8.15.152: the entry's server URL (baseUrl) and SearXNG URL (searchUrl) are offered (a local LLM only). */
    serverUrls?: true;
};

/**
 * T191 (a new model brought without a new release: its values come with its entry): the capabilities a model entry of models.json
 * states itself (its "capabilities"). They are used in place of this release's tables for that model: the screens offer them, and
 * the startup check and the requests hold to them (model-parameters.ts). models-file.ts declaredCapabilitiesOf reads them.
 */
export type DeclaredCapabilities = Pick<ModelParameterCapabilities, "reasoningEnabled" | "efforts" | "effortsWhenDisabled" | "effortsWhenEnabled" | "temperature" | "verbosity">;
/**
 * T191: the settings besides reasoning.effort that each AI service's request sends (model.ts), so that an entry states only what is
 * sent: Anthropic thinking on or off, Sakana Namazu's thinking switch, Meta's temperature. A local LLM and a router's model have
 * rules of their own (SERVED_CAPABILITIES) and state none.
 */
export const DECLARABLE_SETTINGS: Partial<Record<ApiKeyProvider, { reasoningEnabled: boolean; temperature: boolean; verbosity: boolean }>> = {
    anthropic: { reasoningEnabled: true, temperature: false, verbosity: false },
    sakana: { reasoningEnabled: true, temperature: false, verbosity: false },
    meta: { reasoningEnabled: false, temperature: true, verbosity: false },
    openai: { reasoningEnabled: false, temperature: false, verbosity: false },
    google: { reasoningEnabled: false, temperature: false, verbosity: false },
    xai: { reasoningEnabled: false, temperature: false, verbosity: false },
    mistral: { reasoningEnabled: false, temperature: false, verbosity: false },
    deepseek: { reasoningEnabled: false, temperature: false, verbosity: false },
    moonshot: { reasoningEnabled: false, temperature: false, verbosity: false },
};

/**
 * The fields of a model entry a screen edits (the rest — id, label, provider, apiModel, apiKeyEnv, selectable … — it does not).
 * v0.8.18.11: imageModel (the image model of the AI model's set; until 0.8.18.10 the card's) is saved with them.
 * v0.8.18.12: imageFallback (the image models tried in turn when the image model fails) too.
 */
// v0.8.19.52: vision, whether the model is given the USER's images (a switch in the Details)
export const EDITABLE_MODEL_FIELDS = ["reasoning", "temperature", "verbosity", "maxTokens", "idleTimeoutSeconds", "contextWindowTokens", "auxModel", "fallback", "baseUrl", "searchUrl", "imageModel", "imageFallback", "vision"] as const;
export type EditableModelField = typeof EDITABLE_MODEL_FIELDS[number];

/** The ranges models-file.ts checks (inclusive), and the value it uses when a field is left out. */
export const MODEL_FIELD_LIMITS = {
    maxTokens: { min: 512, max: 131072, absent: 8192 },
    // v0.8.19.64 (answers cut a few seconds before they came): not set 900 s; no bound but the timers' 2147483 s
    // v0.8.19.64 (no bound that refuses what the user sets): 1 s or more; a longer value than a timer can wait waits as long as it can
    idleTimeoutSeconds: { min: 1, max: Number.MAX_SAFE_INTEGER, absent: 900 },
    contextWindowTokens: { min: 2048, max: 2000000, absent: null },
    temperature: { min: 0, max: 2, absent: null },
} as const;

/** Every value reasoning.effort may take in models.json (models-file.ts reads it against this list; T191: the one list, R13). */
export const CAPABILITY_EFFORTS: readonly CapabilityEffort[] = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
/** Every value verbosity may take (model-parameters.ts, models-file.ts; T191: the one list, R13). */
export const CAPABILITY_VERBOSITIES: readonly CapabilityVerbosity[] = ["low", "medium", "high"];
const ALL = CAPABILITY_EFFORTS;
const LOW_TO_MAX: readonly CapabilityEffort[] = ["low", "medium", "high", "xhigh", "max"];
const LOW_TO_HIGH: readonly CapabilityEffort[] = ["low", "medium", "high"];
/** v0.8.19.147: Claude Opus 4.6 and Sonnet 4.6 take max but not xhigh (xhigh came with Opus 4.7). */
const CLAUDE_46_EFFORTS: readonly CapabilityEffort[] = ["low", "medium", "high", "max"];
/** v0.8.15.102: reasoning.effort of the OpenAI models this release ships (their model pages). Shared with model-parameters.ts by value. */
const OPENAI_EFFORTS: Readonly<Record<string, readonly CapabilityEffort[]>> = {
    // v0.8.19.118: GPT-6.2 Astra and Sol (2026-11-17): low to max; none is refused (OpenAI's "Using GPT-6.2": none or minimal -> low)
    // v0.8.23.16.2: GPT-6.3 Astra (2026-12-11): low to max, as GPT-6.2 Astra (OpenAI's "Using GPT-6.3")
    "gpt-6.3-astra": LOW_TO_MAX,
    "gpt-6.2-astra": LOW_TO_MAX,
    "gpt-6.2-sol": LOW_TO_MAX,
    "gpt-6-astra": LOW_TO_MAX,
    "gpt-6.1-terra": ["none", ...LOW_TO_MAX],
    "gpt-6-luna": ["none", ...LOW_TO_MAX],
    "gpt-5.6-sol": ["none", ...LOW_TO_MAX],
    "gpt-5.6-terra": ["none", ...LOW_TO_MAX],
    "gpt-5.6-luna": ["none", ...LOW_TO_MAX],
    "gpt-5.5": ["none", "low", "medium", "high", "xhigh"],
};
const cap = (value: Omit<ModelParameterCapabilities, "verbosity" | "temperature" | "checked"> & Partial<Pick<ModelParameterCapabilities, "verbosity" | "temperature" | "checked">>): ModelParameterCapabilities =>
    ({ verbosity: [], temperature: false, checked: true, ...value });

/**
 * v0.8.19.219 (a router's models beside the local LLMs; one table, so that modelParameterCapabilities stays as simple): the models
 * called as OpenAI's Chat Completions at their entry's URL. A local LLM: LocalModel sends temperature, and reasoning.enabled false
 * as reasoning_effort "none" (thinking off); the server's URL and the SearXNG URL are the entry's own (v0.8.15.152). A router's model:
 * temperature only (what each model behind a router takes besides is not known here); its URL is the router's, set with the router.
 */
const SERVED_CAPABILITIES: Partial<Record<ApiKeyProvider, () => ModelParameterCapabilities>> = {
    local: () => cap({ reasoningEnabled: [true, false], efforts: [], temperature: true, serverUrls: true }),
    router: () => cap({ reasoningEnabled: [], efforts: [], temperature: true, checked: false }),
};
/** The Anthropic models named exactly (a table, so that anthropicCapabilities stays as simple). AnthropicModel gets reasoning only
 * (thinking.type from enabled, output_config.effort from effort); no temperature. */
const ANTHROPIC_EXACT: Readonly<Record<string, () => ModelParameterCapabilities>> = {
    "claude-fable-5-2": () => cap({ reasoningEnabled: [true], efforts: LOW_TO_MAX }),
    "claude-fable-5-1": () => cap({ reasoningEnabled: [true], efforts: LOW_TO_MAX }),
    "claude-fable-5": () => cap({ reasoningEnabled: [true], efforts: LOW_TO_MAX }),
    "claude-opus-5": () => cap({ reasoningEnabled: [true, false], efforts: LOW_TO_MAX, effortsWhenDisabled: LOW_TO_HIGH }),
    "claude-opus-5-6": () => cap({ reasoningEnabled: [true], efforts: LOW_TO_MAX }), // T226: always thinks, like Opus 5.5
    "claude-opus-5-5": () => cap({ reasoningEnabled: [true], efforts: LOW_TO_MAX }),
    "claude-sonnet-5-6": () => cap({ reasoningEnabled: [true], efforts: LOW_TO_MAX }), // T226: thinking cannot be disabled (no between_tools)
    "claude-sonnet-5-5": () => cap({ reasoningEnabled: [true, false], efforts: LOW_TO_MAX, effortsWhenDisabled: LOW_TO_HIGH }),
    "claude-haiku-5-5": () => cap({ reasoningEnabled: [true], efforts: LOW_TO_MAX }),
    // v0.8.15.102: platform.claude.com thinking (Opus 4.8 / 4.7: "adaptive" or "disabled", no limit on effort when disabled) and effort (low to max) pages.
    "claude-opus-4-8": () => cap({ reasoningEnabled: [true, false], efforts: LOW_TO_MAX }),
    "claude-opus-4-7": () => cap({ reasoningEnabled: [true, false], efforts: LOW_TO_MAX }),
    // v0.8.19.147 (still active at Anthropic): platform.claude.com effort and adaptive-thinking pages: adaptive (default) or disabled.
    "claude-sonnet-5": () => cap({ reasoningEnabled: [true, false], efforts: LOW_TO_MAX }),
    "claude-opus-4-6": () => cap({ reasoningEnabled: [true, false], efforts: CLAUDE_46_EFFORTS }), // no xhigh
    "claude-sonnet-4-6": () => cap({ reasoningEnabled: [true, false], efforts: CLAUDE_46_EFFORTS }),
};
/** v0.8.19.147: the Anthropic models (its own function, so that modelParameterCapabilities stays as simple): Haiku 4.5 first (its dated names), then the exact names, then Opus 4.5 (extended thinking only, not implemented). */
function anthropicCapabilities(apiModel: string): ModelParameterCapabilities {
    if (apiModel.startsWith("claude-haiku-4-5")) return cap({ reasoningEnabled: [false], efforts: [] });
    const exact = Object.hasOwn(ANTHROPIC_EXACT, apiModel) ? ANTHROPIC_EXACT[apiModel] : undefined;
    if (exact) return exact();
    if (apiModel.startsWith("claude-opus-4-5")) return cap({ reasoningEnabled: [false], efforts: LOW_TO_HIGH });
    return cap({ reasoningEnabled: [true, false], efforts: LOW_TO_MAX, checked: false });
}
/** The OpenAI models. */
function openAiCapabilities(apiModel: string): ModelParameterCapabilities {
    // model-router.ts: OpenAIModel gets reasoning, temperature and verbosity; openAIRequestControls sends enabled and
    // temperature for gpt-6-sol only (temperature only with effort none), verbosity for gpt-6-sol only.
    if (apiModel === "gpt-6-sol") return cap({ reasoningEnabled: [true, false], efforts: ["none", ...LOW_TO_MAX], effortsWhenDisabled: ["none"], effortsWhenEnabled: LOW_TO_MAX, temperature: true, temperatureOnlyWithoutReasoning: true, verbosity: CAPABILITY_VERBOSITIES });
    if (apiModel === "gpt-6.1-sol") return cap({ reasoningEnabled: [true], efforts: LOW_TO_MAX });
    // v0.8.15.102 (the shipped values were questioned as incomplete): the ranges of the models this release ships, from OpenAI's model pages
    // (developers.openai.com/api/docs/models/<model>, 2026-10-31). Only reasoning.effort is sent for them.
    const openAiEfforts = OPENAI_EFFORTS[apiModel];
    if (openAiEfforts) return cap({ reasoningEnabled: [], efforts: openAiEfforts });
    return cap({ reasoningEnabled: [], efforts: ALL, checked: false }); // only reasoning.effort is sent
}
/** The Sakana models (Namazu and Fugu). */
function sakanaCapabilities(apiModel: string): ModelParameterCapabilities {
    if (/^sakana-namazu(?:-v[0-9.]+)?$/u.test(apiModel)) return cap({ reasoningEnabled: [true, false], efforts: [] });
    if (/^fugu(?:-|$)/u.test(apiModel)) return cap({ reasoningEnabled: [], efforts: ["high", "xhigh", "max"] });
    return cap({ reasoningEnabled: [], efforts: ["low", "medium", "high"], checked: false });
}
/** The Gemini models. */
function googleCapabilities(apiModel: string): ModelParameterCapabilities {
    // GeminiModel gets the thinking level (reasoning.effort) only.
    if (apiModel === "gemini-helium") return cap({ reasoningEnabled: [], efforts: ["minimal", ...LOW_TO_HIGH, "xhigh"] }); // v0.8.23.64 (T190): five thinking levels
    if (["gemini-4-hydrogen", "gemini-4-neon"].includes(apiModel)) return cap({ reasoningEnabled: [], efforts: [...LOW_TO_HIGH, "xhigh"] }); // v0.8.19.40: four thinking levels (xhigh new with it). v0.8.19.142: Neon the same
    const noMinimal = ["gemini-4-carbon", "gemini-3.8-flash", "gemini-3.1-pro-preview"].includes(apiModel); // v0.8.19.11: Carbon low / medium / high
    return cap({ reasoningEnabled: [], efforts: noMinimal ? LOW_TO_HIGH : ["minimal", ...LOW_TO_HIGH] });
}
/** The xAI models. */
function xaiCapabilities(apiModel: string): ModelParameterCapabilities {
    // XAIModel gets reasoning.effort only.
    if (apiModel === "grok-4.3") return cap({ reasoningEnabled: [], efforts: ["none", "low", "medium", "high", "xhigh"] });
    if (apiModel === "grok-4.7") return cap({ reasoningEnabled: [], efforts: ["low", "medium", "high", "xhigh"] });
    return cap({ reasoningEnabled: [], efforts: LOW_TO_HIGH, checked: false });
}
/** T171: the Mistral models (ChatServiceModel gets reasoning.effort only). T312: Mistral Small 4 takes none or high (docs.mistral.ai). */
function mistralCapabilities(apiModel: string): ModelParameterCapabilities {
    if (apiModel === "mistral-large-4") return cap({ reasoningEnabled: [], efforts: LOW_TO_HIGH });
    if (apiModel === "mistral-small-2603") return cap({ reasoningEnabled: [], efforts: ["none", "high"] });
    return cap({ reasoningEnabled: [], efforts: LOW_TO_HIGH, checked: false });
}
/** T172: the DeepSeek models (api-docs.deepseek.com: reasoning_effort none, low, high or max; ChatServiceModel gets reasoning.effort only). */
function deepSeekCapabilities(apiModel: string): ModelParameterCapabilities {
    return cap({ reasoningEnabled: [], efforts: ["none", "low", "high", "max"], checked: apiModel === "deepseek-v4-pro" || apiModel === "deepseek-flash" });
}
/** T173: the Kimi models (platform.moonshot.ai: K3.1 Pro always thinks; reasoning_effort low, high or max; ChatServiceModel gets reasoning.effort only). */
function moonshotCapabilities(apiModel: string): ModelParameterCapabilities {
    return cap({ reasoningEnabled: [], efforts: ["low", "high", "max"], checked: apiModel === "kimi-k3.1-pro" });
}
/** The Meta models (and a provider of none of the families above). */
function metaCapabilities(apiModel: string): ModelParameterCapabilities {
    // meta: MetaModel gets temperature and reasoning.effort; with web search (Responses) "none" is refused, "max" only
    // for muse-spark-1.3 and muse-wonder-1.0 (model.ts; T191: or a model whose entry states max), so those are not offered where they would fail.
    if (apiModel === "muse-wonder-1.0" || apiModel === "muse-ember-1.0") return cap({ reasoningEnabled: [], efforts: ["minimal", ...LOW_TO_MAX] }); // v0.8.19.40: Muse Ember as Wonder (dev.meta.ai choose-a-model)
    // v0.8.15.102: dev.meta.ai reasoning ("none" not supported by Muse Spark; "max" only muse-spark-1.3 and muse-wonder-1.0)
    // and chat-completions (Muse Spark: temperature 0 to 2) pages.
    if (apiModel === "muse-spark-1.3") return cap({ reasoningEnabled: [], efforts: ["minimal", ...LOW_TO_MAX], temperature: true });
    if (apiModel === "muse-spark-1.2") return cap({ reasoningEnabled: [], efforts: ["minimal", "low", "medium", "high", "xhigh"], temperature: true });
    return cap({ reasoningEnabled: [], efforts: ["minimal", "low", "medium", "high", "xhigh"], temperature: true, checked: false });
}
/** Each provider's models (a served provider, such as a local LLM, is looked up in SERVED_CAPABILITIES). */
const PROVIDER_CAPABILITIES: Partial<Record<ApiKeyProvider, (apiModel: string) => ModelParameterCapabilities>> = {
    openai: openAiCapabilities, anthropic: anthropicCapabilities, sakana: sakanaCapabilities, google: googleCapabilities, xai: xaiCapabilities,
    mistral: mistralCapabilities, // T171
    deepseek: deepSeekCapabilities, // T172
    moonshot: moonshotCapabilities, // T173
};
/** What a screen may offer for the model with this provider and apiModel (T191: the entry's own capabilities when it states them). */
export function modelParameterCapabilities(provider: ApiKeyProvider, apiModel: string, declared?: DeclaredCapabilities): ModelParameterCapabilities {
    if (declared) return { ...declared, checked: true };
    const ofProvider = PROVIDER_CAPABILITIES[provider];
    if (ofProvider) return ofProvider(apiModel);
    const served = SERVED_CAPABILITIES[provider];
    if (served) return served();
    return metaCapabilities(apiModel);
}

/** The efforts a screen offers with this reasoning.enabled (undefined: left out). */
export function effortsFor(capabilities: Pick<ModelParameterCapabilities, "efforts" | "effortsWhenDisabled" | "effortsWhenEnabled">, enabled: boolean | undefined): readonly CapabilityEffort[] {
    if (enabled === false) return capabilities.effortsWhenDisabled ?? capabilities.efforts;
    if (enabled === true) return capabilities.effortsWhenEnabled ?? capabilities.efforts;
    return capabilities.efforts;
}

/** Whether temperature is offered with these reasoning values. */
export function temperatureOffered(capabilities: ModelParameterCapabilities, enabled: boolean | undefined, effort: CapabilityEffort | undefined): boolean {
    if (!capabilities.temperature) return false;
    if (!capabilities.temperatureOnlyWithoutReasoning) return true;
    return effort === "none" || (enabled === false && effort === undefined);
}
