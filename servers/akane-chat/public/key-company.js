// T346, T350: the one definition of the companies whose API key Yaori takes: the address a key is sent to, its shape, and its name. The field for a key
// (key-entry.js) tells by it whose a pasted key is, and shows the address before anything is sent; Akane Chat's check of a key (src/api-key-check.ts) and the
// services used as a router (src/service-routers.ts) ask at the same addresses. One more such service is one more row here.

/**
 * `base`: the address; `starts`: the starts only that company's keys have; `mark`: what only its keys hold; `like`: a shape its keys have and others' may have too (so
 * the user is asked); `mixed`: some of its keys with its starts are not for AI models (the user is told to look); `unusable`: the starts of its keys that no AI answers
 * to; `name`: its name, the same in every language; `keysUrl`: its page where a key is made, where it is known.
 * `models` (a service used as a router): the models a key starts with unless the user chooses another, in order (none: the user chooses); `keyUrl`: the request that costs nothing and that only a
 * key the service knows gets an answer of (`keyPost`: it is a POST; left out where there is none, as a list that anyone may read says nothing of a key: the model chosen is asked for a few words).
 */
export const COMPANIES = {
    aimlapi: { name: "AI/ML API", base: "https://api.aimlapi.com/v1", starts: ["sk-aimlapi-"], mixed: true, keyUrl: "https://api.aimlapi.com/v2/usage", models: [] },
    anthropic: { name: "Anthropic Claude", base: "https://api.anthropic.com/v1", starts: ["sk-ant-"], unusable: ["sk-ant-admin"], keysUrl: "https://platform.claude.com/settings/keys" },
    deepseek: { name: "DeepSeek", base: "https://api.deepseek.com", like: /^sk-[a-z0-9]{32}$/u },
    deepinfra: { name: "DeepInfra", base: "https://api.deepinfra.com/v1/openai", starts: ["sk-di-"], mixed: true, models: [] },
    fireworks: { name: "Fireworks AI", base: "https://api.fireworks.ai/inference/v1", starts: ["fw_"], keyUrl: "https://api.fireworks.ai/v1/accounts", models: [] },
    google: { name: "Google Gemini", base: "https://generativelanguage.googleapis.com/v1beta", starts: ["AIza", "AQ."], keysUrl: "https://aistudio.google.com/apikey" },
    groq: { name: "Groq", base: "https://api.groq.com/openai/v1", starts: ["gsk_"], keysUrl: "https://console.groq.com/keys", keyUrl: "https://api.groq.com/openai/v1/models", models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"] },
    huggingface: { name: "Hugging Face", base: "https://router.huggingface.co/v1", starts: ["hf_"], mixed: true, keyUrl: "https://huggingface.co/api/whoami-v2", models: [] },
    meta: { name: "Meta Model API", base: "https://api.meta.ai/v1", starts: ["LLM_", "LLM|"] },
    mistral: { name: "Mistral AI", base: "https://api.mistral.ai/v1", like: /^[A-Za-z0-9]{32}$/u },
    moonshot: { name: "Moonshot AI Kimi", base: "https://api.moonshot.ai/v1", starts: ["sk-ms-"], like: /^sk-[\w-]{48}$/u, unusable: ["sk-admin-"] }, // like: its keys before sk-ms-
    nanogpt: { name: "NanoGPT", base: "https://api.nano-gpt.com/api/v1", starts: ["sk-nano-"], like: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u, // like: its keys before sk-nano-
        keyUrl: "https://api.nano-gpt.com/api/check-balance", keyPost: true, models: [] },
    novita: { name: "Novita AI", base: "https://api.novita.ai/openai/v1", like: /^sk_/u, keyUrl: "https://api.novita.ai/openapi/v1/billing/balance/detail", models: [] },
    nvidia: { name: "NVIDIA", base: "https://integrate.api.nvidia.com/v1", starts: ["nvapi-"], mixed: true, models: [] },
    openai: { name: "OpenAI ChatGPT", base: "https://api.openai.com/v1", starts: ["sk-proj-", "sk-svcacct-"], mark: /^sk-[\w-]*T3BlbkFJ/u, unusable: ["sk-admin-"] }, // mark: its keys before its projects
    openrouter: { name: "OpenRouter", base: "https://openrouter.ai/api/v1", starts: ["sk-or-"], keyUrl: "https://openrouter.ai/api/v1/key", models: ["openrouter/free"] }, // its router of the models that cost nothing
    sakana: { name: "Sakana.AI", base: "https://api.sakana.ai/v1", starts: ["fish_"] },
    together: { name: "Together.ai", base: "https://api.together.ai/v1", starts: ["tgp_v1_"], unusable: ["tgo_v1_"], like: /^[0-9a-f]{64}$/u, // like: its keys before its projects
        keysUrl: "https://api.together.ai/settings/projects/~current/api-keys", keyUrl: "https://api.together.ai/v3/whoami", models: ["zai-org/GLM-5.3-Flash", "deepseek-ai/DeepSeek-V4.1-Flash"] },
    vercel: { name: "Vercel AI Gateway", base: "https://ai-gateway.vercel.sh/v1", starts: ["vck_"], mixed: true, keyUrl: "https://ai-gateway.vercel.sh/v1/credits", models: [] },
    xai: { name: "SpaceXAI", base: "https://api.x.ai/v1", starts: ["xai-"] },
};
/** Sakana's two contracts, each with a key of its own; "sakana": the server asks Sakana which of them a key is of. */
export const SAKANA_CONTRACTS = ["sakana_payg", "sakana_subscription"];
/** The definition of a slot's company (a contract of Sakana's: Sakana's). */
export const companyOf = (slot) => COMPANIES[SAKANA_CONTRACTS.includes(slot) ? "sakana" : slot];
/** Every host the key of a slot goes to when [Connect to ...] is pressed: where its models are, and where the key itself is asked about. */
export function hostsOf(slot) {
    const { base, keyUrl = base } = companyOf(slot);
    return [...new Set([base, keyUrl].map((url) => new URL(url).host))];
}
/** The companies whose key is saved as it is: the rows of the keys that are set (api-keys.js). */
export const KEY_COMPANIES = Object.keys(COMPANIES).filter((slot) => !COMPANIES[slot].models).flatMap((slot) => slot === "sakana" ? SAKANA_CONTRACTS : [slot]);
/** Keys of services that are no AI, by their starts: never sent anywhere (a payment service's, a hosting account's). */
const OTHER_SECRETS = { Stripe: ["sk_live_", "sk_test_", "sk_org_", "rk_live_", "rk_test_", "pk_live_", "pk_test_", "whsec_"], Vercel: ["vcp_", "vci_", "vca_", "vcr_"] };
/** What is entered for a router that asks no key. */
const NO_KEY = /^noapikey$/iu;

const startOf = (key, starts = []) => starts.find((start) => key.startsWith(start));
/**
 * Whose a key is by its shape: `slot` when only that company's keys have it, with its start (`mark`); `unusable`: the companies that have such keys, none of them
 * for AI models; `secretOf`: the service that is no AI whose key it is; `noKey`: a router that asks none; else `like`: the companies that have such keys, as others may (none: the shape says nothing).
 */
export function judgeKey(key) {
    const secretOf = Object.keys(OTHER_SECRETS).find((name) => startOf(key, OTHER_SECRETS[name]));
    if (secretOf) return { secretOf };
    const unusable = Object.keys(COMPANIES).filter((slot) => startOf(key, COMPANIES[slot].unusable));
    if (unusable.length) return { unusable };
    for (const [slot, { starts, mark }] of Object.entries(COMPANIES)) {
        const start = startOf(key, starts) ?? (mark?.test(key) ? "sk-" : undefined);
        if (start) return { slot, mark: start };
    }
    return NO_KEY.test(key) ? { noKey: true } : { like: Object.keys(COMPANIES).filter((slot) => COMPANIES[slot].like?.test(key)) };
}

/** A key as it was copied: without the spaces and line ends a copy takes along. */
export function keyAsCopied(text) { return String(text ?? "").replace(/\s+/gu, ""); }
