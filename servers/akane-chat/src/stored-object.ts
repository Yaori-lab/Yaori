import path from "node:path";
import { StoredDataError, requiredStoredJson, storedJson, storedObject, storedText } from "./stored-file.ts";
import { storedModelsFile, type StoredModels } from "./stored-models.ts"; // v0.8.22.18: the same file as Heaven's Door's
export type { StoredModels };

/**
 * v0.8.20.13 (R10): a stored JSON object this program cannot go on without (its settings, IC-Source's and a
 * Character's models.json, a package.json), read through the one entry (stored-file.ts). No such file is an error naming it,
 * as is a file that cannot be read, is not JSON or is not an object. Until 0.8.20.12 nine files of Akane Chat each had a
 * reader of their own for it (readJson, readRaw, readJsonFile, or the read and the parse written out in place).
 */
export function requiredStoredObject<T = Record<string, unknown>>(file: string): T {
    return requiredStoredJson(file, storedObject) as T;
}
/** v0.8.22.11: the same for a file whose shape is described. v0.8.22.18: it is the entry's (stored-file.ts), where Heaven's Door has it too. */
export { requiredStoredJson };

/** The list of objects at `key` of what was read from `file`, where the file must have one (the list of the UI languages' "locales"). Anything else there is not the stored shape. */
export function requiredListAt(file: string, object: Record<string, unknown>, key: string): Array<Record<string, unknown>> {
    const list = object[key];
    if (!Array.isArray(list) || list.some((item) => !item || typeof item !== "object" || Array.isArray(item))) throw new StoredDataError(file, `"${key}" is not a list of objects`);
    return list as Array<Record<string, unknown>>;
}

/** The config/models.json of IC-Source or of a Character (`dir`) as stored, with its `models` (the list its owner requires), read once; null only when there is no such file. */
export function storedModelsIfThere(dir: string): StoredModels | null {
    const modelsPath = path.join(dir, "config", "models.json");
    return storedJson(modelsPath, storedModelsFile);
}
/** The same, where the file must be there: no such file is an error naming it. */
export function storedModelsOf(dir: string): StoredModels {
    const stored = storedModelsIfThere(dir);
    if (stored === null) throw new StoredDataError(path.join(dir, "config", "models.json"), "no such file");
    return stored;
}

/** The text of a stored file this program cannot go on without (a card or a guide that comes with it); no such file is an error naming it. */
export function requiredStoredText(file: string): string {
    const text = storedText(file);
    if (text === null) throw new StoredDataError(file, "no such file");
    return text;
}
