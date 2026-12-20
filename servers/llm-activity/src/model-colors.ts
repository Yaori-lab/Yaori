import { mkdirSync } from "node:fs";
import { replaceFileDurableSync } from "./durable-file.ts"; // v0.8.22.97: on the disk before it is renamed into place
import { storedJson, storedObject } from "./stored-file.ts";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * v0.8.19.59 (two models had the same colour in LLM Activity and could not be told apart): the color of each model on the screen,
 * chosen with [Model colors]. A model without one keeps the color made from its ID (app.js). Kept in data/model-colors.json
 * (config/settings.json stays read-only; data/ is kept by Deploy): {"version": 1, "colors": {"<model ID>": "#rrggbb"}}.
 * No file: no colors chosen. v0.8.20.17 (R10): a file that cannot be read or is not of this shape is an error naming it (it counted
 * as no colors chosen, and was written over).
 */
export const DEFAULT_MODEL_COLORS_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "model-colors.json");
export const MAX_MODEL_COLORS = 500;
const COLOR = /^#[0-9a-f]{6}$/u;
const MODEL_ID = /^[\x21-\x7e]{1,200}$/u;

export class ModelColors {
    private colors: Record<string, string> | null = null;
    private readonly file: string;
    constructor(file: string) { this.file = file; }

    /** The chosen colors (lower-case #rrggbb by model ID). */
    all(): Record<string, string> {
        this.colors ??= this.read();
        return { ...this.colors };
    }

    /** {modelId, color}: the color chosen ("#rrggbb"); color null: back to the color made from its ID. The colors after. */
    set(input: unknown): Record<string, string> {
        if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("expected {modelId, color}");
        const { modelId, color } = input as { modelId?: unknown; color?: unknown };
        if (typeof modelId !== "string" || !MODEL_ID.test(modelId)) throw new Error("modelId must be a model ID");
        const colors = this.all();
        if (color === null) delete colors[modelId];
        else if (typeof color === "string" && COLOR.test(color.toLowerCase())) {
            if (!Object.hasOwn(colors, modelId) && Object.keys(colors).length >= MAX_MODEL_COLORS) throw new Error(`at most ${MAX_MODEL_COLORS} colors`);
            colors[modelId] = color.toLowerCase();
        } else throw new Error("color must be #rrggbb or null");
        mkdirSync(path.dirname(this.file), { recursive: true });
        replaceFileDurableSync(this.file, `${JSON.stringify({ version: 1, colors }, null, 2)}\n`, "utf8");
        this.colors = colors;
        return { ...colors };
    }

    /**
     * v0.8.20.17 (R10): through the one entry. No file: no color chosen. A file that cannot be read, or holds something that is not
     * a model's color, is an error naming it (it was read as "no color chosen", and the next color chosen was written over it).
     */
    private read(): Record<string, string> {
        return storedJson(this.file, storedColors) ?? {};
    }
}
/** For the entry: the colors as the file holds them, { version: 1, colors: { <model ID>: "#rrggbb" } } (the reason is thrown). */
function storedColors(value: unknown): Record<string, string> {
    const stored = storedObject(value);
    if (stored.version !== 1 || !stored.colors || typeof stored.colors !== "object" || Array.isArray(stored.colors)) throw new Error("not a version 1 file of colors");
    const colors: Record<string, string> = {};
    for (const [id, color] of Object.entries(stored.colors as Record<string, unknown>)) {
        if (!MODEL_ID.test(id) || typeof color !== "string" || !COLOR.test(color.toLowerCase())) throw new Error(`the color of "${id}" is not a model's color (#rrggbb)`);
        colors[id] = color.toLowerCase();
    }
    if (Object.keys(colors).length > MAX_MODEL_COLORS) throw new Error(`more than ${MAX_MODEL_COLORS} colors`);
    return colors;
}
