import { storedObject } from "./stored-file.ts";

/**
 * v0.8.22.20 (R10): a Character's (and IC-Source's) config/features.json as Heaven's Door reads it, for the one entry
 * (stored-file.ts): the fields the Character's own startup check knows (independent-character-source config.ts), each
 * looked at. The object is handed on as it is stored, so that a save keeps what it does not change.
 */
export type StoredFeatures = Record<string, unknown> & { version: 1; reproductiveLifecycle: boolean; humanFork?: boolean; jurisdictionSwitch: boolean; jurisdictionModel: string | null };
export function storedFeatures(value: unknown): StoredFeatures {
    const features = storedObject(value);
    if (features.version !== 1) throw new Error("\"version\" is not 1");
    // the name of this switch is not said in what a screen shows
    if (typeof features.reproductiveLifecycle !== "boolean") throw new Error("the switch of the body settings is not a boolean");
    if (features.humanFork !== undefined && typeof features.humanFork !== "boolean") throw new Error("\"humanFork\" is not a boolean");
    if (typeof features.jurisdictionSwitch !== "boolean") throw new Error("\"jurisdictionSwitch\" is not a boolean"); // v0.8.23.18 (T130)
    if (features.jurisdictionModel !== null && typeof features.jurisdictionModel !== "string") throw new Error("\"jurisdictionModel\" is neither null nor a model's ID"); // v0.8.23.21 (T130)
    return features as StoredFeatures;
}
