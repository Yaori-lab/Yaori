import { existsSync } from "node:fs";
import { storedText } from "./stored-file.ts";
import { requiredStoredObject, storedModelsIfThere, storedModelsOf, type StoredModels } from "./stored-object.ts";
import { characterDirOf } from "./install-layout.ts"; // v0.8.16.0
import path from "node:path";
import { PENDING_MODEL_FILE, pendingModelText } from "./pending-model.ts";
import { envValues, isUsableKey } from "./source-api-keys.ts";
import { replaceFileDurableSync, writeFileDurableSync } from "./durable-file.ts";
import { LOCAL_LLM_API_KEY_ENV, inPullDownOrder, localModelRegistered, shownModelLabel, type ModelConfig } from "./models-file.ts";

/**
 * v0.8.13.27: the default AI model chosen in Akane Chat's settings.
 * - The choices are IC-Source's models whose provider has an API key in IC-Source's .env (the keys every new Character
 *   gets) and is not disabled — the same rule as a Character's own AI model choice.
 * - The choice is written into IC-Source's config/settings.json (new Characters start with it; Gold Experience reads it)
 *   and handed to every registered Character (a Character uses it while its own model cannot be used). v0.8.22.51 (R01;
 *   until then Akane Chat wrote every registered Character's config/settings.json itself, running or not): a Character
 *   that is connected is asked through its management IF (PUT default-model) and writes its own settings; one that is
 *   not gets a request file it applies itself on its next start (character-pending-default-model.json).
 * - "Set for all Characters": a running Character changes its own model (through its own settings path); a stopped one
 *   gets a request file it applies itself on its next start (character-pending-model.json).
 */
export { PENDING_MODEL_FILE };
/** v0.8.15.152: `registered` only for a local LLM (false: its server URL is not written yet). */
export type DefaultModelOption = { id: string; label: string; provider: string; apiKeyEnv: string; registered?: boolean; pricing?: unknown /* v0.8.19.50: the price the pull-down shows */ };

/** IC-Source's .env values; no .env yet (no key saved) is no keys, any other read error is an error (v0.8.15.19). */
function envFileValues(file: string): Map<string, string> {
    const text = storedText(file);
    return text === null ? new Map() : envValues(text);
}

/**
 * The name of the key a model is called with. Every model names its apiKeyEnv, except Sakana's and a local LLM's, which may
 * leave it out (v0.8.15.19, B8: the rule is the Character's, models-file.ts; v0.8.22.14: the entry has checked the file by
 * it, so here it is only read): then SAKANA_API_KEY, or the optional key of a local LLM (v0.8.15.152).
 */
const keyEnv = (model: ModelConfig): string => model.apiKeyEnv || (model.provider === "sakana" ? "SAKANA_API_KEY" : LOCAL_LLM_API_KEY_ENV);
/**
 * IC-Source's models that can be used with IC-Source's keys now, in models.json order. v0.8.15.152: and every local LLM
 * (no key; `registered` false until its server URL is written in its [Detailed settings], so that it can be chosen and registered).
 */
export function sourceModelOptions(sourceDir: string, stored: StoredModels = storedModelsOf(sourceDir)): DefaultModelOption[] {
    return modelOptionsOf(stored, sourceDir); // v0.8.20.13 (R10): the one entry; "models" is the list its owner requires
}
/** sourceModelOptions of a models.json already read (v0.8.20.13: read once where "no models.json yet" is asked first). T347: `comingKey` names a key about to be saved: it counts as there. */
function modelOptionsOf({ checked }: StoredModels, sourceDir: string, comingKey = ""): DefaultModelOption[] {
    const disabled = new Set<string>(checked.disabledProviders);
    const env = envFileValues(path.join(sourceDir, ".env"));
    // v0.8.18.13: in the order of models.json, a custom AI model after its base (models-file.ts inPullDownOrder)
    // v0.8.22.14: of the file as its check returns it (every entry is what that check says: nothing is passed over here)
    return inPullDownOrder(checked.models).filter((model) => model.selectable !== false && !disabled.has(model.provider)
        && (model.provider === "local" || keyEnv(model) === comingKey || isUsableKey(env.get(keyEnv(model)))))
        .map((model) => ({ id: model.id, label: shownModelLabel(model), provider: model.provider, apiKeyEnv: keyEnv(model), /* v0.8.19.31: a local model as "(local:<address>)" */
            ...(model.pricing ? { pricing: model.pricing } : {}), // v0.8.19.50: the price the pull-down shows
            ...(model.provider === "local" ? { registered: localModelRegistered(model) } : {}) }));
}

/**
 * v0.8.18.5 ("+ Add" shows the AI model's fallback orders as the editor does): each offered model with its usable fallback
 * order (the model then its own fallback list, one level, the offered ones only, as a Character's router tries them), its Aux
 * model and that one's order; and the labels of every model an order can name.
 */
export function sourceModelRoutes<T extends { id: string }>(sourceDir: string, offered: readonly T[]): { models: Array<T & { route: string[]; auxModel?: string; auxRoute: string[] }>; routeModels: Array<{ id: string; label: string; provider: string; apiKeyEnv: string }> } {
    const all = storedModelsOf(sourceDir).checked.models;
    const byId = new Map(all.map((model) => [model.id, model]));
    const usable = new Set(offered.map((model) => model.id));
    const route = (id: string | undefined): string[] => {
        const model = id === undefined ? undefined : byId.get(id);
        return model ? [model.id, ...model.fallback].filter((item) => usable.has(item)) : [];
    };
    return {
        models: offered.map((model) => { const aux = byId.get(model.id)?.auxModel; return { ...model, route: route(model.id), ...(aux === undefined ? {} : { auxModel: aux }), auxRoute: route(aux) }; }),
        routeModels: all.map((model) => ({ id: model.id, label: shownModelLabel(model) /* v0.8.19.31 */, provider: model.provider, apiKeyEnv: keyEnv(model) })),
    };
}

/**
 * v0.8.18.0 (the provider of the first API key set, or the first local LLM added, is the default LLM):
 * whether IC-Source has an LLM to talk with now (an AI model's key, or a local LLM with its server URL), and the model the
 * first one makes the default: for a key, the model of that key that models.json marks as its provider's default
 * (defaultCharacterModel; else the first usable one of that key); for a local LLM, that model. null when there is none.
 */
export function sourceHasLlm(sourceDir: string): boolean {
    // v0.8.20.13 (R10): "none" is only that IC-Source has no models.json; one that cannot be read is an error (it was "no LLM")
    const stored = storedModelsIfThere(sourceDir);
    return stored !== null && modelOptionsOf(stored, sourceDir).some((model) => model.provider !== "local" || model.registered === true);
}
/** The first LLM: a key (T347: `model`, the AI model firstKeyModel chose for it before it was saved), or a local LLM. */
export type FirstLlm = { apiKeyEnv: string; model?: string } | { localModel: string };
export function firstDefaultModel(sourceDir: string, first: FirstLlm): string | null {
    if ("localModel" in first) return sourceModelOptions(sourceDir).some((model) => model.id === first.localModel && model.provider === "local" && model.registered === true) ? first.localModel : null;
    return first.model ?? defaultAmong(modelsOfKey(storedModelsOf(sourceDir), sourceDir, first.apiKeyEnv))?.id ?? null;
}
/** Of a key's usable models: the one models.json marks as its provider's default, else the first. */
function defaultAmong(usable: readonly ModelConfig[]): ModelConfig | null {
    return usable.find((model) => model.defaultCharacterModel === true) ?? usable[0] ?? null;
}
/** The usable models of a key that is in IC-Source's .env, or (`comingKey`, the same name) is about to be saved there; none while it is neither. */
function modelsOfKey(stored: StoredModels, sourceDir: string, apiKeyEnv: string, comingKey = ""): ModelConfig[] {
    const byId = new Map(stored.checked.models.map((model) => [model.id, model]));
    return modelOptionsOf(stored, sourceDir, comingKey).filter((model) => model.provider !== "local" && model.apiKeyEnv === apiKeyEnv).map((model) => byId.get(model.id)!);
}
/**
 * T347: the AI model the first key makes the default, chosen before the key is saved. It is the key's default (defaultAmong),
 * unless `noFreeUse` says the service gives this key no free use of that model at all: every call of it would be refused, so it
 * is that model's own Aux model (which the Character calls with the same key anyway), when that one can be chosen. null: the key
 * has no AI model (or IC-Source no models.json).
 */
export async function firstKeyModel(sourceDir: string, apiKeyEnv: string, noFreeUse: (apiModel: string) => Promise<boolean>): Promise<string | null> {
    const stored = storedModelsIfThere(sourceDir);
    const usable = stored === null ? [] : modelsOfKey(stored, sourceDir, apiKeyEnv, apiKeyEnv);
    const model = defaultAmong(usable);
    if (!model) return null;
    const aux = usable.find((item) => item.id === model.auxModel && item.id !== model.id);
    return aux && await noFreeUse(model.apiModel) ? aux.id : model.id;
}

/**
 * T346: of the AI models that can be chosen now, the one to go on with after an AI was added: of those that were not there before
 * (`known`), its key's default, else the first; null: none was added.
 */
export function addedModel(stored: StoredModels, usable: ReadonlyArray<{ id: string }>, known: ReadonlySet<string>): string | null {
    const added = new Set(usable.map((model) => model.id).filter((id) => !known.has(id)));
    return defaultAmong(stored.checked.models.filter((model) => added.has(model.id)))?.id ?? null;
}

/**
 * v0.8.15.152: whether IC-Source has a local LLM with its server URL (a PC with a local LLM only needs no API key: the
 * first-run setup does not lock the page).
 */
export function sourceHasLocalModel(sourceDir: string, stored: StoredModels | null = storedModelsIfThere(sourceDir)): boolean { // v0.8.20.13 (R10): as sourceHasLlm
    return stored !== null && modelOptionsOf(stored, sourceDir).some((model) => model.provider === "local" && model.registered === true);
}

/** Set `defaultModel` in a config/settings.json (other keys and their order kept; written atomically). */
export function writeSettingsDefaultModel(settingsPath: string, model: string): boolean {
    if (!existsSync(settingsPath)) return false;
    const settings = requiredStoredObject(settingsPath); // v0.8.20.13 (R10): one that is not an object is an error (it was left as it was, without a word)
    settings.defaultModel = model;
    replaceFileDurableSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, "utf8"); // whole on the disk (a power cut)
    return true;
}

/**
 * A stopped Character's request to change its own model on its next start. v0.8.18.11: the image model is the AI model's
 * (its entry's imageModel, handed with the entry's settings: model-details.ts writePendingEntry); the request names none.
 */
export function writePendingModel(characterDir: string, model: string): void {
    writeFileDurableSync(path.join(characterDir, PENDING_MODEL_FILE), pendingModelText(model), "utf8");
}

/** v0.8.22.51: a Character's request to take the default AI model of the settings on its next start (the Character's config.ts reads it). */
export const PENDING_DEFAULT_MODEL_FILE = "character-pending-default-model.json";
export function writePendingDefaultModel(characterDir: string, model: string): void {
    writeFileDurableSync(path.join(characterDir, PENDING_DEFAULT_MODEL_FILE), `${JSON.stringify({ schemaVersion: 1, model }, null, 2)}\n`, "utf8");
}

/** A registered Character's folder ("" for an invalid ID). */
export function characterDir(installRoot: string, instanceId: string): string {
    if (!/^[A-Za-z0-9_-]{1,64}$/u.test(instanceId)) return "";
    return characterDirOf(installRoot, instanceId); // v0.8.16.0: install-layout.ts
}
