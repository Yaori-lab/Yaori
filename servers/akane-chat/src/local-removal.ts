/**
 * The list "On this PC" of the window "Add local AI models" (servers/local/setup/installed.js lists what Yaori's setups put on this
 * PC): each item with who uses it (local-current.ts usersOf) and, for an AI model a Character or the settings speak or draw with,
 * what can be used instead: the other local ones installed first, then the AI model's own fallbacks in their order. Before such
 * an item is removed, everything that uses it is switched to the replacement chosen (a running Character now, through its own
 * settings path; a stopped one by the request it applies on its next start; the settings at once). An Embedding model is never
 * switched to another (the memories of two Embedding models do not mix): it is taken out of the list of those that name it, and
 * they search with the rest, or with the default when none is left.
 */
import { storedModelsIfThere, storedModelsOf } from "./stored-object.ts";
import { entriesOfUse, servedHere, usersOf, type LocalCharacter, type LocalUse, type LocalUser } from "./local-current.ts";
import { readModelDetails, saveModelDetails, saveSourceEmbedding, sourceModelsPathOf, waitingEmbeddingOf, writePendingEmbedding, writePendingFields, type WaitingEmbedding } from "./model-details.ts";
import { embeddingChangeOf } from "./embedding-choice.ts";
import type { ModelsFile } from "./models-file.ts";

export type InstalledItem = { id: string; kind: string; uses: LocalUse[]; [key: string]: unknown };
/** `key`: what serves one of this PC (an item's `uses`), so that the window offers none that goes with the items removed. */
export type Replacement = { id: string; label: string; local: boolean; key?: string };
export type ShownItem = InstalledItem & { users: LocalUser[]; replacements: Replacement[] };
/** A Character's request through Akane Chat (independent-character-interface.ts manageCharacter). */
export type Manage = (instanceId: string, request: { method: "GET" | "PUT"; subpath: string; query?: string; body?: Buffer; contentType?: string }) => Promise<{ status: number; body: Buffer }>;
export type RemovalDeps = {
    sourceDir: string; characters: LocalCharacter[]; defaultModel: string;
    /** T311 (A83-03): this PC's addresses (its LAN ones): an entry served at another PC's is not a user of this PC's item (local-current.ts servedHere). */
    here: string[];
    setDefaultModel: (model: string) => void;
    /** A Character's AI model changed (now when it runs, else on its next start): its result ("now", "pending", "unchanged", or "failed" with error). */
    switchModel: (character: LocalCharacter, model: string) => Promise<{ result: string; error?: string }>;
    manage: Manage;
};
/** What a removal switched first: a user (`name`) of `item` switched to `to` (its Aux only: `aux`), or its Embedding taken out (to: null). */
export type Switched = { name: string; item: string; to: string | null; aux?: true };
class LocalRemovalError extends Error {
    status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
}

/**
 * The Characters' own models.json as checked (none there: null), each read once for a list or a removal; a stopped one's with its
 * waiting Embedding request applied (A831-02: a second removal before it starts keeps the first one and a URL saved meanwhile).
 */
type OwnOf = ((character: LocalCharacter) => ModelsFile | null) & {
    /** A stopped Character's files as read for it (its models.json and the request waiting; R16: written from them, not read again). */
    waiting: (character: LocalCharacter) => WaitingEmbedding | null;
};
function ownModelsOnce(): OwnOf {
    const owns = new Map<string, { models: ModelsFile | null; waiting: WaitingEmbedding | null }>();
    const read = (character: LocalCharacter) => {
        if (!owns.has(character.instanceId)) {
            const own = storedModelsIfThere(character.dir)?.checked ?? null;
            const waiting = own && !character.connected ? waitingEmbeddingOf(character.dir, own) : null;
            owns.set(character.instanceId, { models: waiting ? waiting.models : own, waiting });
        }
        return owns.get(character.instanceId)!;
    };
    return Object.assign((character: LocalCharacter) => read(character).models, { waiting: (character: LocalCharacter) => read(character).waiting });
}
/** The keys of a kind after a removal (`gone`): `left`, those the items that stay still serve; `going`, those nothing here serves any more. */
type Keys = { left: ReadonlySet<string>; going: ReadonlySet<string> };
function keysAfter(items: readonly InstalledItem[], kind: string, gone: ReadonlySet<string>): Keys {
    const keysOf = (some: readonly InstalledItem[]) => new Set(some.flatMap((item) => item.uses.filter((use) => use.kind === kind).map((use) => use.key)));
    const left = keysOf(items.filter((item) => !gone.has(item.id)));
    return { left, going: new Set([...keysOf(items)].filter((key) => !left.has(key))) };
}
/** An entry of a models.json as a replacement: with `key` when this PC serves it (servedHere: another PC's server of the same model stays). */
const replacementOf = (entry: { id: string; label: string; provider: string; baseUrl?: string }, key: string, local: boolean, here: readonly string[]): Replacement =>
    ({ id: entry.id, label: entry.label, local, ...(entry.provider === "local" && servedHere(entry.baseUrl, here) ? { key } : {}) });
/** The fallbacks offered after the local ones: none twice, and none that goes with the items removed. */
const fallbacksAfter = (local: readonly Replacement[], fallbacks: readonly Replacement[], keys: Keys) => fallbacks.filter((choice) => !local.some((one) => one.id === choice.id) && !(choice.key !== undefined && keys.going.has(choice.key)));
/** What a speech AI used by `users` can be switched to: the AI models of this PC that stay, then the first user's fallbacks, in order. */
function speechReplacements(source: ModelsFile, users: readonly LocalUser[], keys: Keys, here: readonly string[]): Replacement[] {
    const local = source.models.filter((model) => model.provider === "local" && model.selectable !== false && servedHere(model.baseUrl, here) && keys.left.has(model.apiModel)).map((model) => replacementOf(model, model.apiModel, true, here));
    const used = source.models.find((model) => model.id === users[0]?.model);
    const fallback = (used?.fallback ?? []).map((id) => source.models.find((model) => model.id === id)).filter((model) => model !== undefined).map((model) => replacementOf(model, model.apiModel, false, here));
    return [...local, ...fallbacksAfter(local, fallback, keys)];
}
/** What an image model used by `users` can be switched to: the image models of this PC that stay, then the first user's image fallbacks (else the other image models), in order. */
function imageReplacements(source: ModelsFile, users: readonly LocalUser[], keys: Keys, here: readonly string[]): Replacement[] {
    const images = source.imageModels ?? [];
    const local = images.filter((entry) => entry.provider === "local" && servedHere(entry.baseUrl, here) && keys.left.has(entry.model)).map((entry) => replacementOf(entry, entry.model, true, here));
    const used = source.models.find((model) => model.id === users[0]?.model);
    const order = used?.imageFallback?.length ? used.imageFallback : images.filter((entry) => entry.provider !== "local").map((entry) => entry.id);
    const fallback = order.map((id) => images.find((entry) => entry.id === id)).filter((entry) => entry !== undefined).map((entry) => replacementOf(entry, entry.model, false, here));
    return [...local, ...fallbacksAfter(local, fallback, keys)];
}
/** The replacements of an item by the kind its users use it as (none: it is not spoken or drawn with). */
function replacementsOf(item: InstalledItem, users: readonly LocalUser[], items: readonly InstalledItem[], source: ModelsFile, gone: ReadonlySet<string>, here: readonly string[]): Replacement[] {
    const speaking = users.filter((user) => user.use === "llm"), drawing = users.filter((user) => user.use === "image");
    const without = new Set([...gone, item.id]);
    if (speaking.length) return speechReplacements(source, speaking, keysAfter(items, "llm", without), here);
    return drawing.length ? imageReplacements(source, drawing, keysAfter(items, "image", without), here) : [];
}

/** The list as the window shows it: each item with its users and its replacements (`gone`: the items being removed with it; `source`: IC-Source's models.json, when read already). */
export function shownItems(items: readonly InstalledItem[], deps: Pick<RemovalDeps, "sourceDir" | "characters" | "defaultModel" | "here">, gone: ReadonlySet<string> = new Set(), source: ModelsFile = storedModelsOf(deps.sourceDir).checked, ownOf: OwnOf = ownModelsOnce()): ShownItem[] {
    return items.map((item) => {
        const users = usersOf(item.uses, source, deps.characters, deps.defaultModel, ownOf, deps.here);
        return { ...item, users, replacements: replacementsOf(item, users, items, source, gone, deps.here) };
    });
}

/**
 * The stopped Characters whose AI model this server has not heard (not connected since its start): Akane Chat reads no Character's
 * card (R01), so the window names them; one whose AI model goes speaks with its fallbacks from its next start.
 */
export function unheardOf(characters: readonly LocalCharacter[]): string[] {
    return characters.filter((character) => !character.connected && !character.model).map((character) => character.name);
}

/** The answer of a Character's request, or the error it said. */
async function managed(deps: RemovalDeps, instanceId: string, request: Parameters<Manage>[1]): Promise<Record<string, unknown>> {
    const answer = await deps.manage(instanceId, request);
    const body = JSON.parse(answer.body.toString("utf8") || "{}") as Record<string, unknown> & { error?: { message?: string } };
    if (answer.status >= 400) throw new LocalRemovalError(502, String(body.error?.message ?? `HTTP ${answer.status}`));
    return body;
}
const jsonBody = (value: unknown) => ({ body: Buffer.from(JSON.stringify(value)), contentType: "application/json" });

/** A field of a user's AI model set to `to` (its image model, its Aux): the settings' default AI model in IC-Source's models.json, a Character's AI model's (now, or on its next start). */
async function switchedField(user: LocalUser, field: "imageModel" | "auxModel", to: string, deps: RemovalDeps): Promise<void> {
    if (user.kind === "setting") { const file = sourceModelsPathOf(deps.sourceDir); saveModelDetails(file, user.model, { ...readModelDetails(file, user.model).fields, [field]: to }); return; }
    const character = deps.characters.find((item) => item.instanceId === user.instanceId)!;
    if (!character.connected) { writePendingFields(character.dir, user.model, { [field]: to }); return; }
    const query = new URLSearchParams({ model: user.model }).toString();
    const details = await managed(deps, character.instanceId, { method: "GET", subpath: "model-details", query }) as { fields?: Record<string, unknown> };
    await managed(deps, character.instanceId, { method: "PUT", subpath: "model-details", query, ...jsonBody({ fields: { ...details.fields, [field]: to } }) });
}
/** The Embedding models `ids` taken out of the list a user's AI model names (the rest, or the default when none is left); one that uses the default names none. */
async function withoutEmbedding(user: LocalUser, ids: readonly string[], source: ModelsFile, ownOf: OwnOf, deps: RemovalDeps): Promise<void> {
    const character = user.kind === "character" ? deps.characters.find((item) => item.instanceId === user.instanceId)! : null;
    const models = character ? ownOf(character) : source;
    const named = models?.models.find((model) => model.id === user.model)?.embedding;
    if (!models || !named) return; // the default: nothing to take out
    const rest = named.filter((id) => !ids.includes(id));
    const input = { model: user.model, embedding: rest.length ? rest : "default" };
    if (!character) saveSourceEmbedding(deps.sourceDir, input);
    else if (character.connected) await managed(deps, character.instanceId, { method: "PUT", subpath: "embedding", ...jsonBody(input) });
    else writePendingEmbedding(character.dir, embeddingChangeOf(models, input), ownOf.waiting(character)); // as read for this removal (R16)
}
/** A user of a speech AI switched to `to`: the settings' default AI model, or the Character's AI model. */
async function switchedSpeech(user: LocalUser, to: string, deps: RemovalDeps): Promise<void> {
    if (user.kind === "setting") { deps.setDefaultModel(to); return; }
    const character = deps.characters.find((item) => item.instanceId === user.instanceId)!;
    const done = await deps.switchModel(character, to);
    if (done.result === "failed") throw new LocalRemovalError(502, `${character.name}: ${done.error ?? "failed"}`);
}

/** The Embedding entries of IC-Source's and the Characters' models.json an item's uses name (by the entry's id, which is the same in every copy). */
function embeddingIdsOfItem(item: InstalledItem, source: ModelsFile, here: readonly string[]): string[] {
    return [...new Set(item.uses.filter((use) => use.kind === "embedding" || use.kind === "sparse").flatMap((use) => entriesOfUse(source, use, here)))]; // local-current.ts: the one rule of what a use names
}
/** The uses whose users are switched to a replacement before a removal (they speak or draw with the item). */
const SWITCHED_USES: ReadonlySet<string> = new Set(["llm", "image"]);
/**
 * Before the items `ids` are removed: every Character and setting that uses one switched to the replacement chosen for it
 * (`replace`: item id → AI model or image model id, one of its replacements), and each Embedding taken out of the lists that name
 * it. What was switched, as { name, item, to } (to: null for an Embedding taken out). An item spoken or drawn with and no
 * replacement of its own chosen is refused (400) before anything is switched.
 */
export async function switchedBeforeRemoval(items: readonly InstalledItem[], ids: readonly string[], replace: Record<string, unknown>, deps: RemovalDeps): Promise<Switched[]> {
    const source = storedModelsOf(deps.sourceDir).checked, ownOf = ownModelsOnce(); // each read once for the whole removal
    const shown = shownItems(items, deps, new Set(ids), source, ownOf).filter((item) => ids.includes(item.id) && item.users.length);
    const switches = (item: ShownItem) => item.users.some((user) => SWITCHED_USES.has(user.use));
    for (const item of shown) if (switches(item) && !item.replacements.some((choice) => choice.id === replace[item.id])) throw new LocalRemovalError(400, `Choose what to use instead of ${item.id}.`);
    const switched: Switched[] = [];
    const recalling: Recalling = new Map(); // A83-04: each user's Embedding taken out once, of every item removed
    for (const item of shown) {
        const to = typeof replace[item.id] === "string" ? replace[item.id] as string : null;
        for (const user of item.users) {
            if (recalls(recalling, user, embeddingIdsOfItem(item, source, deps.here))) { switched.push({ name: user.name, item: item.id, to: null }); continue; }
            const done = await switchedUser(user, item, to, deps);
            if (done) switched.push({ name: user.name, item: item.id, ...done });
        }
    }
    for (const { user, ids } of recalling.values()) await withoutEmbedding(user, [...ids], source, ownOf, deps);
    return switched;
}
/** A83-04: the Embedding models to take out of each user's list (by the user: the settings or a Character, and its AI model). */
type Recalling = Map<string, { user: LocalUser; ids: Set<string> }>;
/** Whether `user` recalls with an item (its Embedding): then its entries `ids` are noted, to be taken out with the other items'. */
function recalls(recalling: Recalling, user: LocalUser, ids: readonly string[]): boolean {
    if (user.use !== "embedding" && user.use !== "sparse") return false;
    const key = `${user.kind}\u0000${user.instanceId ?? ""}\u0000${user.model}`;
    const one = recalling.get(key) ?? { user, ids: new Set<string>() };
    for (const id of ids) one.ids.add(id);
    recalling.set(key, one);
    return true;
}
/** One user of an item switched to `to` (speaking, drawing, its Aux); null when it neither speaks nor draws with it (an Embedding: switchedBeforeRemoval takes it out once for every item). */
async function switchedUser(user: LocalUser, item: ShownItem, to: string | null, deps: RemovalDeps): Promise<{ to: string | null; aux?: true } | null> {
    if (user.use === "llm" && to) { await switchedSpeech(user, to, deps); return { to }; }
    if (user.use === "image" && to) { await switchedField(user, "imageModel", to, deps); return { to }; }
    if (user.use === "aux") { // only its Aux: the local one chosen, else the AI model itself writes what the Aux wrote
        const aux = to && item.replacements.some((choice) => choice.local && choice.id === to) ? to : user.model;
        await switchedField(user, "auxModel", aux, deps);
        return { to: aux, aux: true };
    }
    return null;
}
