/**
 * T346: the AI services that are used as an OpenAI-compatible router (router-models.ts) and whose API key alone is enough: the
 * router's address and the model a key starts with are known here, so a key given by the name of the service (PUT
 * /api/admin/api-keys with the slot of its name, a sign-in, a copy from another system) needs no router's window.
 * `models`: the names asked for a small message, in order; the first that answers is saved with the key. `keyUrl`: the request that costs nothing and that
 * only a key the service knows gets an answer of (asked when a model was too busy to answer, or the key's limit was reached).
 */
export type ServiceRouter = { name: string; url: string; keyUrl: string; models: readonly string[] };
export const SERVICE_ROUTERS: Readonly<Record<string, ServiceRouter>> = {
    openrouter: { name: "OpenRouter", url: "https://openrouter.ai/api/v1", keyUrl: "https://openrouter.ai/api/v1/key", models: ["openrouter/free"] }, // its router of the models that cost nothing
    groq: { name: "Groq", url: "https://api.groq.com/openai/v1", keyUrl: "https://api.groq.com/openai/v1/models", models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"] },
};
/** The service a slot names, or null for every other slot (a name of the page is no property of the table: hasOwn). */
export function serviceRouterOf(slot: string): ServiceRouter | null {
    return Object.hasOwn(SERVICE_ROUTERS, slot) ? SERVICE_ROUTERS[slot]! : null;
}
