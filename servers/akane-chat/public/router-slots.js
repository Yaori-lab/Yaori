// v0.8.22.61 (several OpenAI-compatible routers): the names of a router's key and slot, for the pages. The same rule as
// src/router-slots.ts (the first router "router" with ROUTER_API_KEY, then "router_2" with ROUTER_2_API_KEY …; the same
// answers: integration-tests shared-files). The same file in Akane Chat and Heaven's Door.
const ENV = /^ROUTER_(?:([2-9]|[1-9][0-9]+)_)?API_KEY$/u;

/** The slot of a router's key name (ROUTER_2_API_KEY: "router_2"); null for a name that is no router's key. */
export function routerSlotOfEnv(envName) {
    const match = ENV.exec(String(envName ?? ""));
    return match ? (match[1] ? `router_${Number(match[1])}` : "router") : null;
}
/** The slot of a router's model by its key's name; a model that names none is of the first router (as models.json reads it). */
export function routerSlotOfModel(apiKeyEnv) { return apiKeyEnv ? routerSlotOfEnv(apiKeyEnv) : "router"; }
