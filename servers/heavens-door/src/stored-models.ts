import { storedObject } from "./stored-file.ts";
import { validateModels, type ModelsFile } from "./models-file.ts";

/** `file` and `models`: as stored (what a writer here changes and writes back); `checked`: the same file as the check of the program whose file it is returns it (what a reader here takes: every part of it is what that check says). */
export type StoredModels = { file: Record<string, unknown>; models: Array<Record<string, unknown>>; checked: ModelsFile };
/**
 * v0.8.22.14 (R10): for the entry, a models.json as it is stored, after the whole of it passed the check of the program
 * whose file it is (models-file.ts `validateModels`, the same file as the Character's: what the Character refuses at its start is refused
 * here too; until then only that `models` is a list of objects was looked at, and each reader passed over the entries it
 * could not use). The check is made once: its answer goes to the readers, the file as stored to the writers.
 * v0.8.22.18: a file of its own (it was in Akane Chat's stored-object.ts), the same in Akane Chat and Heaven's Door, where the
 * making of custom AI models (custom-model-files.ts) reads a models.json too.
 */
export function storedModelsFile(value: unknown): StoredModels {
    const file = storedObject(value);
    const checked = validateModels(structuredClone(file) as unknown as ModelsFile);
    return { file, models: file.models as Array<Record<string, unknown>>, checked };
}
