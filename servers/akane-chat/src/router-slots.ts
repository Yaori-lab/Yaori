/**
 * v0.8.22.61 (several OpenAI-compatible routers): a router is told by the slot of its API key. The first is "router"
 * (ROUTER_API_KEY), the next ones "router_2", "router_3" … (ROUTER_2_API_KEY …; no number is too large). A router's entries in models.json (its
 * AI models, Embedding models and image models) say which router they are of by their `apiKeyEnv`; their `baseUrl` is
 * its URL. The one rule of these names: the same file in Akane Chat, the Character and Heaven's Door (which follows a model's
 * apiKeyEnv, and gives a new Character the later routers' keys: new-character-settings.ts), and, for the pages, public/router-slots.js
 * (the same answers: integration-tests shared-files).
 */
import { ROUTER_API_KEY_ENV } from "./models-file.ts"; // the first router's key (models-file.ts: the key a router's entry has when it names none)

export const FIRST_ROUTER_SLOT = "router";
const SLOT = /^router(?:_([2-9]|[1-9][0-9]+))?$/u;
const ENV = /^ROUTER_(?:([2-9]|[1-9][0-9]+)_)?API_KEY$/u;

/** Whether a slot is a router's ("router", "router_2" …; no leading zero, and "router_1" is "router"). */
export function isRouterSlot(slot: string): boolean { return SLOT.test(slot); }
/** The number of a router's slot (1 for "router"); null for a slot that is no router's. */
export function routerNumber(slot: string): number | null {
    const match = SLOT.exec(slot);
    return match ? Number(match[1] ?? 1) : null;
}
/** The slot of the router of a number (1: "router"). */
export function routerSlotOf(number: number): string { return number === 1 ? FIRST_ROUTER_SLOT : `router_${number}`; }
/** The name of a router's key (ROUTER_API_KEY, ROUTER_2_API_KEY …); null for a slot that is no router's. */
export function routerKeyEnv(slot: string): string | null {
    const number = routerNumber(slot);
    return number === null ? null : number === 1 ? ROUTER_API_KEY_ENV : `ROUTER_${number}_API_KEY`;
}
/** The slot of a router's key name; null for a name that is no router's key. */
export function routerSlotOfEnv(envName: string): string | null {
    const match = ENV.exec(envName);
    return match ? routerSlotOf(Number(match[1] ?? 1)) : null;
}
/**
 * The key of a router's entry in models.json: its apiKeyEnv; an entry that names none has the first router's (as models-file.ts
 * reads every router's entry that names none).
 */
export function routerKeyOfModel(apiKeyEnv: unknown): string { return typeof apiKeyEnv === "string" && apiKeyEnv !== "" ? apiKeyEnv : ROUTER_API_KEY_ENV; }
/** What the names of a router's models end with in the pull-downs: "(router)", "(router 2)" … */
export function routerMark(slot: string): string {
    const number = routerNumber(slot);
    return number === null || number === 1 ? "(router)" : `(router ${number})`;
}
/** The slot a new router takes: the smallest number no router of `slots` has. */
export function freeRouterSlot(slots: Iterable<string>): string {
    const taken = new Set([...slots].map(routerNumber));
    let number = 1;
    while (taken.has(number)) number++;
    return routerSlotOf(number);
}
