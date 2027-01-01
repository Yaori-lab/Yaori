// T346: whose API key a pasted one is, by its shape: the first screen asks only that company whether it takes the key (a key is never
// tried at one company after another). Keys whose shape names no company, and Sakana AI's (one shape for two contracts), are asked of the user.

const SHAPES = [["sk-ant-", "anthropic"], ["sk-or-", "openrouter"], ["sk-proj-", "openai"], ["sk-svcacct-", "openai"], ["AIza", "google"], ["AQ.", "google"], ["gsk_", "groq"], ["xai-", "xai"]];
/** The slot a key is saved in (PUT /api/admin/api-keys), or "" when its shape does not say. */
export function companyOfKey(key) { return SHAPES.find(([start]) => key.startsWith(start))?.[1] ?? ""; }

const SAKANA = ["sakana_payg", "sakana_subscription"];
const ANY = ["anthropic", "deepseek", "google", "meta", "mistral", "moonshot", "openai", "openrouter", ...SAKANA, "xai", "router"];
/** The companies to choose from for a key whose shape does not say one ("router": another OpenAI-compatible service). */
export function companiesToAsk(key) { return key.startsWith("fish_") ? SAKANA : ANY; }

/** A key as it was copied: without the spaces and line ends a copy takes along. */
export function keyAsCopied(text) { return String(text ?? "").replace(/\s+/gu, ""); }
