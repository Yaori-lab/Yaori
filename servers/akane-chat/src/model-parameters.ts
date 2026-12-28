import type { ModelReasoningConfig, ModelVerbosity, ReasoningEffort } from './models-file.ts';
import { CAPABILITY_VERBOSITIES, effortsFor, type DeclaredCapabilities } from './model-capabilities.ts';

/** Pure request validation, not configuration migration or a catalogue writer. */
export type ModelGenerationParameters = {
    provider: string;
    apiModel: string;
    reasoning?: ModelReasoningConfig;
    temperature?: number;
    verbosity?: ModelVerbosity;
    /** T191: the capabilities the model's entry states (models.json "capabilities"); the model is held to them, not to the tables below. */
    capabilities?: DeclaredCapabilities;
};

export class ModelParameterError extends Error {
    constructor(model: string, detail: string) {
        super(`Model ${model}: ${detail}`);
        this.name = 'ModelParameterError';
    }
}

/** v0.8.15.102: reasoning.effort of the OpenAI models this release ships (model-capabilities.ts OPENAI_EFFORTS, the same values). */
const SHIPPED_OPENAI_EFFORTS: Readonly<Record<string, readonly string[]>> = {
    'gpt-6.3-astra': ['low', 'medium', 'high', 'xhigh', 'max'], // v0.8.23.16.2
    'gpt-6.2-astra': ['low', 'medium', 'high', 'xhigh', 'max'], // v0.8.19.118
    'gpt-6.2-sol': ['low', 'medium', 'high', 'xhigh', 'max'], // v0.8.19.118
    'gpt-6-astra': ['low', 'medium', 'high', 'xhigh', 'max'],
    'gpt-6.1-terra': ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
    'gpt-6-luna': ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
    'gpt-5.6-sol': ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
    'gpt-5.6-terra': ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
    'gpt-5.6-luna': ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
    'gpt-5.5': ['none', 'low', 'medium', 'high', 'xhigh'],
};

/**
 * v0.8.19.72 (the ten most complex functions to a cyclomatic complexity of 20 or less): the checks of one family of
 * models each, tried in the order of 0.8.19.71's one function (the first family that matches decides; verbosity is checked before
 * the later families, as it was). The messages are those of 0.8.19.71.
 */
type ParameterCheck = { config: ModelGenerationParameters; fail: (detail: string) => never };
type ModelFamily = { when: (provider: string, apiModel: string) => boolean; check: (c: ParameterCheck) => void };
const CLAUDE_EFFORTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max'];

function effortOneOf(c: ParameterCheck, allowed: readonly string[], note = ''): void {
    const effort = c.config.reasoning?.effort;
    if (effort !== undefined && !allowed.includes(effort)) c.fail(`reasoning.effort must be one of: ${allowed.join(', ')}${note}.`);
}
function temperatureFromZeroToTwo(c: ParameterCheck): void {
    const temperature = c.config.temperature;
    if (temperature !== undefined && (!Number.isFinite(temperature) || temperature < 0 || temperature > 2)) c.fail('temperature must be a finite number from 0 to 2.');
}
function noTemperature(c: ParameterCheck, detail: string): void {
    if (c.config.temperature !== undefined) c.fail(detail);
}
function noEnabled(c: ParameterCheck, detail: string): void {
    if (c.config.reasoning?.enabled !== undefined) c.fail(detail);
}
function enabledIsBoolean(c: ParameterCheck): void {
    const enabled = c.config.reasoning?.enabled;
    if (enabled !== undefined && typeof enabled !== 'boolean') c.fail('reasoning.enabled must be a boolean.');
}

function checkLocal(c: ParameterCheck): void {
    // v0.8.15.152: a local LLM (LocalModel): reasoning.enabled switches thinking (false: reasoning_effort "none");
    // no reasoning.effort (the servers differ in what they take); temperature 0 to 2.
    if (c.config.reasoning?.effort !== undefined) c.fail('a local LLM has no reasoning.effort; use reasoning.enabled (true or false) to switch thinking.');
    enabledIsBoolean(c);
    if (c.config.verbosity !== undefined) c.fail('verbosity must be omitted for a local LLM.');
    temperatureFromZeroToTwo(c);
}
function checkNamazu(c: ParameterCheck): void {
    // console.sakana.ai: thinking is on by default and is switched with chat_template_kwargs.thinking; reasoning.effort is not documented.
    if (c.config.reasoning?.effort !== undefined) c.fail('Sakana Namazu has no reasoning.effort; use reasoning.enabled (true or false) to switch thinking.');
    enabledIsBoolean(c); // temperature: accepted in models.json but never sent (the rule for every Sakana model)
}
function checkFugu(c: ParameterCheck): void {
    // console.sakana.ai/get-started: reasoning.effort is high or xhigh (max is accepted and maps to xhigh; fugu-ultra-v1.1 has its own max).
    effortOneOf(c, ['high', 'xhigh', 'max']);
    noEnabled(c, 'Sakana Fugu has no thinking switch; omit reasoning.enabled.');
}
function checkHaiku45(c: ParameterCheck): void {
    // Claude Haiku 4.5 uses manual extended thinking (thinking.type "enabled" with budget_tokens) and has no effort; this release
    // does not implement a thinking budget, so thinking stays off (reasoning.enabled false or omitted).
    if (c.config.reasoning?.effort !== undefined) c.fail('Claude Haiku 4.5 does not support output_config.effort; omit reasoning.effort.');
    if (c.config.reasoning?.enabled === true) c.fail('Claude Haiku 4.5 uses manual extended thinking (budget_tokens), which this release does not implement; omit reasoning.enabled or set it to false.');
}
function checkFable(c: ParameterCheck): void {
    if (c.config.reasoning?.enabled === false) c.fail('Adaptive thinking is always on for this model; reasoning.enabled=false is a 400 error at the API.');
    noTemperature(c, 'temperature must be omitted for this model (non-default sampling is a 400 error at the API).');
    effortOneOf(c, CLAUDE_EFFORTS);
}
function checkOpus5(c: ParameterCheck): void {
    const reasoning = c.config.reasoning;
    if (reasoning?.enabled === false && (reasoning.effort === 'xhigh' || reasoning.effort === 'max')) c.fail('Claude Opus 5 cannot disable thinking at xhigh or max effort.');
    noTemperature(c, 'temperature must be omitted for Claude Opus 5.');
    effortOneOf(c, CLAUDE_EFFORTS);
}
const GEMINI_NO_MINIMAL: readonly string[] = ['gemini-4-carbon', 'gemini-3.8-flash', 'gemini-3.1-pro-preview']; // v0.8.19.11: Carbon low / medium / high
/** v0.8.19.40: Hydrogen low / medium / high / xhigh, no temperature, as Carbon. v0.8.19.142: Gemini 4 Neon the same (minimal is 400). */
const GEMINI_XHIGH: readonly string[] = ['gemini-4-hydrogen', 'gemini-4-neon'];
/** v0.8.23.64 (T190): Gemini Helium minimal / low / medium / high / xhigh; the API fixes temperature and ignores it. */
const GEMINI_FIVE_LEVELS: readonly string[] = ['gemini-helium'];
const GEMINI_NAMES: Readonly<Record<string, string>> = { 'gemini-4-carbon': 'Gemini 4 Carbon', 'gemini-4-hydrogen': 'Gemini 4 Hydrogen', 'gemini-4-neon': 'Gemini 4 Neon', 'gemini-helium': 'Gemini Helium' };
function geminiLevels(apiModel: string): string[] {
    if (GEMINI_FIVE_LEVELS.includes(apiModel)) return ['minimal', 'low', 'medium', 'high', 'xhigh'];
    if (GEMINI_XHIGH.includes(apiModel)) return ['low', 'medium', 'high', 'xhigh'];
    return GEMINI_NO_MINIMAL.includes(apiModel) ? ['low', 'medium', 'high'] : ['minimal', 'low', 'medium', 'high'];
}
function geminiName(apiModel: string): string {
    return GEMINI_NAMES[apiModel] ?? apiModel;
}
function checkGemini(c: ParameterCheck): void {
    // ai.google.dev thinking levels: Gemini 4 Carbon, 3.8 Flash and 3.1 Pro take low/medium/high; the other 3.x models also minimal.
    // No level in models.json leaves thinkingConfig out (the API default), never a silent "medium".
    const apiModel = c.config.apiModel;
    noEnabled(c, 'Gemini uses reasoning.effort (the thinking level); reasoning.enabled must be omitted.');
    effortOneOf(c, geminiLevels(apiModel));
    const noTemperatureModel = GEMINI_NAMES[apiModel] !== undefined; // the Gemini models named above (Carbon, Hydrogen, Neon, Helium)
    if (noTemperatureModel) noTemperature(c, `temperature must be omitted for ${geminiName(apiModel)} (the API ignores it).`);
}
function checkVerbosity(c: ParameterCheck): void {
    const verbosity = c.config.verbosity;
    if (verbosity === undefined) return;
    if (!CAPABILITY_VERBOSITIES.includes(verbosity)) c.fail('verbosity must be low, medium or high.');
    const gpt6Sol = c.config.provider === 'openai' && c.config.apiModel === 'gpt-6-sol';
    if (!gpt6Sol) c.fail('verbosity is implemented only for gpt-6-sol in this release.');
}
function checkGrok(c: ParameterCheck): void {
    noEnabled(c, 'SpaceXAI models use reasoning.effort; reasoning.enabled must be omitted.');
    noTemperature(c, 'temperature must be omitted for this SpaceXAI model in this release.');
    effortOneOf(c, c.config.apiModel === 'grok-4.3' ? ['none', 'low', 'medium', 'high', 'xhigh'] : ['low', 'medium', 'high', 'xhigh']);
}
function checkHaiku55(c: ParameterCheck): void {
    // Adaptive thinking is on by default; temperature other than 1, top_p, top_k and prefill are 400 errors.
    noTemperature(c, 'temperature must be omitted for Claude Haiku 5.5.');
    if (c.config.reasoning?.enabled === false) c.fail('Claude Haiku 5.5 uses adaptive thinking; reasoning.enabled=false is not supported in this release.');
    effortOneOf(c, CLAUDE_EFFORTS);
}
function checkWonder(c: ParameterCheck): void {
    noEnabled(c, 'Meta models use reasoning.effort; reasoning.enabled must be omitted.');
    noTemperature(c, `temperature must be omitted for ${c.config.apiModel === 'muse-ember-1.0' ? 'Muse Ember' : 'Muse Wonder'} in this release.`);
    effortOneOf(c, ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'], ' (none is not supported)');
}
function checkShippedOpenAi(c: ParameterCheck): void {
    // v0.8.15.102: the startup check of the models whose ranges the screens now offer as checked (model-capabilities.ts;
    // the vendors' pages, 2026-10-31). A value outside them would be refused by the AI service.
    noEnabled(c, 'Only reasoning.effort is sent for this OpenAI model; reasoning.enabled must be omitted.');
    noTemperature(c, 'temperature must be omitted for this OpenAI model in this release.');
    effortOneOf(c, SHIPPED_OPENAI_EFFORTS[c.config.apiModel]!);
}
function checkOpus4(c: ParameterCheck): void {
    noTemperature(c, 'temperature must be omitted for this Claude model.');
    effortOneOf(c, CLAUDE_EFFORTS);
}
/**
 * v0.8.19.147 (still active at Anthropic): Claude Sonnet 5 (adaptive thinking by default, or disabled; effort low to max),
 * Opus 4.6 and Sonnet 4.6 (adaptive or disabled; effort low, medium, high or max; xhigh came with Opus 4.7) and Opus 4.5 (extended
 * thinking with budget_tokens only, not implemented, so off as Haiku 4.5; effort low, medium or high). platform.claude.com.
 */
function checkOlderClaude(c: ParameterCheck): void {
    const { apiModel, reasoning } = c.config;
    noTemperature(c, 'temperature must be omitted for this Claude model.');
    if (apiModel === 'claude-sonnet-5') { enabledIsBoolean(c); effortOneOf(c, CLAUDE_EFFORTS); return; }
    if (apiModel === 'claude-opus-4-6' || apiModel === 'claude-sonnet-4-6') { enabledIsBoolean(c); effortOneOf(c, ['low', 'medium', 'high', 'max'], ' (xhigh is not supported)'); return; }
    if (reasoning?.enabled === true) c.fail('Claude Opus 4.5 uses manual extended thinking (budget_tokens), which this release does not implement; omit reasoning.enabled or set it to false.');
    effortOneOf(c, ['low', 'medium', 'high']);
}
const OLDER_CLAUDE: readonly string[] = ['claude-sonnet-5', 'claude-opus-4-6', 'claude-sonnet-4-6'];
function checkMuseSpark(c: ParameterCheck): void {
    noEnabled(c, 'Meta models use reasoning.effort; reasoning.enabled must be omitted.');
    temperatureFromZeroToTwo(c);
    const allowed = c.config.apiModel === 'muse-spark-1.3' ? ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'] : ['minimal', 'low', 'medium', 'high', 'xhigh'];
    effortOneOf(c, allowed, ' (none is not supported)');
}
/** gpt-6-sol, gpt-6.1-sol, the Claude 5.5 and 5.6 Opus and Sonnet: the common checks, then each one's own. */
function checkNewestModels(c: ParameterCheck): void {
    const { provider, apiModel, reasoning } = c.config;
    enabledIsBoolean(c);
    temperatureFromZeroToTwo(c);
    const gpt6Sol = provider === 'openai' && apiModel === 'gpt-6-sol';
    effortOneOf(c, gpt6Sol ? ['none', 'low', 'medium', 'high', 'xhigh', 'max'] : CLAUDE_EFFORTS);
    const own = NEWEST_OWN_CHECKS[`${provider}/${apiModel}`];
    if (own) { own(c); return; }
    const effort = reasoning?.effort;
    if (reasoning?.enabled === false && effort !== undefined && effort !== 'none') c.fail('reasoning.enabled=false conflicts with reasoning.effort; omit effort or specify none.');
    if (reasoning?.enabled === true && effort === 'none') c.fail('reasoning.enabled=true conflicts with reasoning.effort=none.');
}
/** T226 (platform.claude.com: Opus 5.5, Opus 5.6 and Sonnet 5.6 accept adaptive thinking only, and no sampling parameters). */
function alwaysThinkingClaude(c: ParameterCheck, label: string): void {
    if (c.config.reasoning?.enabled === false) c.fail('Thinking is always enabled; reasoning.enabled=false is not supported.');
    noTemperature(c, `temperature must be omitted for ${label}.`);
}
const NEWEST_OWN_CHECKS: Readonly<Record<string, (c: ParameterCheck) => void>> = {
    'openai/gpt-6.1-sol': (c) => {
        if (c.config.reasoning?.enabled === false) c.fail('GPT 6.1 Sol does not support reasoning.enabled=false or reasoning.effort=none.');
        noTemperature(c, 'temperature must be omitted for GPT 6.1 Sol.');
    },
    'anthropic/claude-opus-5-6': (c) => alwaysThinkingClaude(c, 'Claude Opus 5.6'),
    'anthropic/claude-opus-5-5': (c) => alwaysThinkingClaude(c, 'Claude Opus 5.5'),
    'anthropic/claude-sonnet-5-6': (c) => alwaysThinkingClaude(c, 'Claude Sonnet 5.6'), // T226: unlike Sonnet 5.5, no between_tools
    'anthropic/claude-sonnet-5-5': (c) => {
        noTemperature(c, 'temperature must be omitted for Claude Sonnet 5.5.');
        const reasoning = c.config.reasoning;
        if (reasoning?.enabled === false && (reasoning.effort === 'xhigh' || reasoning.effort === 'max')) c.fail('Claude Sonnet 5.5 between_tools thinking supports only low, medium or high effort.');
    },
};
/**
 * T171: the Mistral models (ChatServiceModel sends only reasoning_effort), each with its efforts (docs.mistral.ai): Mistral Large 4
 * low, medium or high; T312: Mistral Small 4 none or high.
 */
const MISTRAL_EFFORTS: Readonly<Record<string, readonly ReasoningEffort[]>> = { 'mistral-large-4': ['low', 'medium', 'high'], 'mistral-small-2603': ['none', 'high'] };
function checkMistral(c: ParameterCheck): void {
    noEnabled(c, 'Mistral models use reasoning.effort; reasoning.enabled must be omitted.');
    noTemperature(c, 'temperature must be omitted for this Mistral model.');
    effortOneOf(c, MISTRAL_EFFORTS[c.config.apiModel]!);
}
/** T172: DeepSeek V4 Pro and V4.1 Flash (api-docs.deepseek.com: reasoning_effort none, low, high or max; temperature is ignored while thinking). */
function checkDeepSeek(c: ParameterCheck): void {
    noEnabled(c, 'DeepSeek models use reasoning.effort; reasoning.enabled must be omitted.');
    noTemperature(c, 'temperature must be omitted for this DeepSeek model.');
    effortOneOf(c, ['none', 'low', 'high', 'max']);
}
/** T173: Kimi K3.1 Pro (platform.moonshot.ai: it always thinks, reasoning_effort low, high or max; temperature is fixed and not to be sent). */
function checkKimi(c: ParameterCheck): void {
    noEnabled(c, 'Kimi models use reasoning.effort; reasoning.enabled must be omitted.');
    noTemperature(c, 'temperature must be omitted for this Kimi model.');
    effortOneOf(c, ['low', 'high', 'max']);
}
const NEWEST_MODELS: readonly string[] = ['openai/gpt-6-sol', 'openai/gpt-6.1-sol', 'anthropic/claude-opus-5-6', 'anthropic/claude-opus-5-5', 'anthropic/claude-sonnet-5-6', 'anthropic/claude-sonnet-5-5'];
const FABLE_MODELS: readonly string[] = ['claude-fable-5-2', 'claude-fable-5-1', 'claude-fable-5'];
const WONDER_MODELS: readonly string[] = ['muse-wonder-1.0', 'muse-ember-1.0']; // v0.8.19.40: Muse Ember takes Wonder's (minimal to max, default max)
/** The families checked before verbosity, in their order (v0.8.15.45: the official specifications, checked). */
const FAMILIES_FIRST: readonly ModelFamily[] = [
    { when: (provider) => provider === 'local', check: checkLocal },
    { when: (provider, apiModel) => provider === 'sakana' && /^sakana-namazu(?:-v[0-9.]+)?$/u.test(apiModel), check: checkNamazu },
    { when: (provider, apiModel) => provider === 'sakana' && /^fugu(?:-|$)/u.test(apiModel), check: checkFugu },
    { when: (provider, apiModel) => provider === 'anthropic' && apiModel.startsWith('claude-haiku-4-5'), check: checkHaiku45 },
    { when: (provider, apiModel) => provider === 'anthropic' && FABLE_MODELS.includes(apiModel), check: checkFable },
    { when: (provider, apiModel) => provider === 'anthropic' && apiModel === 'claude-opus-5', check: checkOpus5 },
    { when: (provider) => provider === 'google', check: checkGemini },
];
/** The families checked after verbosity, in their order; a model in none of them is not reinterpreted. */
const FAMILIES_AFTER_VERBOSITY: readonly ModelFamily[] = [
    { when: (provider, apiModel) => provider === 'xai' && (apiModel === 'grok-4.3' || apiModel === 'grok-4.7'), check: checkGrok },
    // v0.8.13.37: Claude Haiku 5.5, Muse Wonder.
    { when: (provider, apiModel) => provider === 'anthropic' && apiModel === 'claude-haiku-5-5', check: checkHaiku55 },
    { when: (provider, apiModel) => provider === 'meta' && WONDER_MODELS.includes(apiModel), check: checkWonder },
    { when: (provider, apiModel) => provider === 'openai' && SHIPPED_OPENAI_EFFORTS[apiModel] !== undefined, check: checkShippedOpenAi },
    { when: (provider, apiModel) => provider === 'anthropic' && (apiModel === 'claude-opus-4-8' || apiModel === 'claude-opus-4-7'), check: checkOpus4 },
    { when: (provider, apiModel) => provider === 'anthropic' && (OLDER_CLAUDE.includes(apiModel) || apiModel.startsWith('claude-opus-4-5')), check: checkOlderClaude }, // v0.8.19.147
    { when: (provider, apiModel) => provider === 'meta' && (apiModel === 'muse-spark-1.3' || apiModel === 'muse-spark-1.2'), check: checkMuseSpark },
    { when: (provider, apiModel) => NEWEST_MODELS.includes(`${provider}/${apiModel}`), check: checkNewestModels },
    { when: (provider, apiModel) => provider === 'mistral' && MISTRAL_EFFORTS[apiModel] !== undefined, check: checkMistral }, // T171, T312
    { when: (provider, apiModel) => provider === 'deepseek' && (apiModel === 'deepseek-v4-pro' || apiModel === 'deepseek-flash'), check: checkDeepSeek }, // T172
    { when: (provider, apiModel) => provider === 'moonshot' && apiModel === 'kimi-k3.1-pro', check: checkKimi }, // T173
];

/** T191: a model whose entry states its capabilities: each value given is one of them (leaving a value out is always allowed). */
function checkDeclared(c: ParameterCheck, declared: DeclaredCapabilities): void {
    const { reasoning, temperature, verbosity } = c.config;
    const enabled = reasoning?.enabled;
    if (enabled !== undefined && !declared.reasoningEnabled.includes(enabled)) c.fail(`reasoning.enabled ${enabled} is not in the entry's capabilities.reasoningEnabled.`);
    const efforts = effortsFor(declared, enabled);
    if (reasoning?.effort !== undefined && !efforts.includes(reasoning.effort)) c.fail(efforts.length ? `reasoning.effort must be one of: ${efforts.join(', ')} (the entry's capabilities).` : "reasoning.effort must be omitted (the entry's capabilities have no efforts).");
    if (temperature !== undefined && !declared.temperature) c.fail("temperature must be omitted (the entry's capabilities have no temperature).");
    temperatureFromZeroToTwo(c);
    if (verbosity !== undefined && !declared.verbosity.includes(verbosity)) c.fail("verbosity must be omitted or one of the entry's capabilities.verbosity.");
}

export function validateModelGenerationParameters(config: ModelGenerationParameters): void {
    const { provider, apiModel } = config;
    const c: ParameterCheck = { config, fail: (detail: string): never => { throw new ModelParameterError(apiModel, detail); } };
    if (config.capabilities) { checkDeclared(c, config.capabilities); return; } // T191
    const first = FAMILIES_FIRST.find((family) => family.when(provider, apiModel));
    if (first) { first.check(c); return; }
    checkVerbosity(c);
    FAMILIES_AFTER_VERBOSITY.find((family) => family.when(provider, apiModel))?.check(c); // Do not reinterpret older models or other providers.
}

export function openAIRequestControls(config: Omit<ModelGenerationParameters, 'provider'>): {
    reasoning?: { effort: ReasoningEffort };
    temperature?: number;
    text?: { verbosity: ModelVerbosity };
} {
    validateModelGenerationParameters({ ...config, provider: 'openai' });
    let effort = config.reasoning?.effort;
    if (config.apiModel !== 'gpt-6-sol') {
        return effort === undefined ? {} : { reasoning: { effort } };
    }
    if (config.reasoning?.enabled === false) effort = 'none';
    else if (config.reasoning?.enabled === true && effort === undefined) effort = 'medium';
    // Omitted effort means the provider's medium default, NEVER none.
    return {
        ...(effort === undefined ? {} : { reasoning: { effort } }),
        ...(effort === 'none' && config.temperature !== undefined ? { temperature: config.temperature } : {}),
        ...(config.verbosity === undefined ? {} : { text: { verbosity: config.verbosity } }),
    };
}
