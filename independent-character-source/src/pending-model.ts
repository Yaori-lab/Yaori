/**
 * The request "set for all Characters" leaves in a stopped Character's folder (Akane Chat writes it): the Character takes the AI
 * model at its next start; Heaven's Door shows it until then, and a save of the Character's settings there ends it.
 * The same file in the three programs (T333), without files of its own.
 */
import { storedOneOf, storedShape } from "./stored-file.ts";

export const PENDING_MODEL_FILE = "character-pending-model.json";
/** The request as it is stored (an error of another shape: the entry names the file). */
export const parsePendingModel = storedShape<{ schemaVersion: 1; model: string }>({ schemaVersion: storedOneOf(1), model: "string" });
export const pendingModelText = (model: string): string => `${JSON.stringify({ schemaVersion: 1, model }, null, 2)}\n`;
