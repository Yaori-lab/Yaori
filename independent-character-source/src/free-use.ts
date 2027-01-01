import { createHash } from "node:crypto";
import type { ModelConfig } from "./config.ts";
import { saysNoFreeUse } from "./service-said.ts";

/**
 * T347: the models an AI service gives an API key no free use of (service-said.ts saysNoFreeUse), as the calls of this Character found
 * them: such a model is tried last, so that a reply does not begin with a refusal. In memory only, by the key and the model: no setting
 * changes, and another key has its own. The model is tried in its place again after ASK_AGAIN_MS (a key that has begun to be paid for is
 * used again by itself), and at once counts as usable when it answers.
 */
const ASK_AGAIN_MS = 60 * 60 * 1000;
/** When the service last said it, by the key's digest and the model as sent. */
const saidAt = new Map<string, number>();
const entryOf = (model: ModelConfig, key: string): string => `${createHash("sha256").update(key).digest("hex")} ${model.provider} ${model.apiModel}`;

/** What a model's key is; null when it has none. */
export type KeyOf = (model: ModelConfig) => string | null;

/** A call of `model` was refused with `status` and `body`. */
export function noteRefusal(model: ModelConfig, keyOf: KeyOf, status: number | null, body: string): void {
    if (!saysNoFreeUse(model.provider, status, body)) return;
    const key = keyOf(model);
    if (key) saidAt.set(entryOf(model, key), Date.now());
}
/** A call of `model` was answered. */
export function noteAnswer(model: ModelConfig, keyOf: KeyOf): void {
    if (!saidAt.size) return;
    const key = keyOf(model);
    if (key) saidAt.delete(entryOf(model, key));
}
function saidOf(model: ModelConfig, keyOf: KeyOf): number | undefined {
    if (!saidAt.size) return undefined;
    const key = keyOf(model);
    return key ? saidAt.get(entryOf(model, key)) : undefined;
}
/** Whether the service said so of `model` and its key, and the model has not answered since. */
export function hasNoFreeUse(model: ModelConfig, keyOf: KeyOf): boolean {
    return saidOf(model, keyOf) !== undefined;
}

/**
 * The places of a route in the order they are tried: as written, but the models without free use last. When the first model is one of them,
 * its Aux model (light, of the same service), if the route has it, comes first. `askAgainMs`: how long what the service said counts.
 */
export function triedOrder(route: readonly ModelConfig[], keyOf: KeyOf, askAgainMs = ASK_AGAIN_MS): number[] {
    const places = route.map((_, at) => at);
    const last = new Set(places.filter((at) => { const said = saidOf(route[at]!, keyOf); return said !== undefined && Date.now() - said < askAgainMs; }));
    if (!last.size) return places;
    const usable = places.filter((at) => !last.has(at));
    const aux = last.has(0) ? usable.find((at) => route[at]!.id === route[0]!.auxModel) : undefined;
    return [...(aux === undefined ? usable : [aux, ...usable.filter((at) => at !== aux)]), ...last];
}
