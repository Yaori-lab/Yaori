/**
 * v0.8.20.2 (a Character drawing itself with `face` got a close-up of its face though it described a full-length photograph: the
 * local image server's Z-Image Turbo cannot read a reference image and draws over the face picture, img2img; how the face is
 * taken differs by image model, and the Character was told only that it is "given as a reference"): what the Character's
 * speaking model is told of how its image model takes its face, as facts (nothing it must do; it decides how to draw):
 * - a local image server: its own answer (GET /health, `referenceMode` "ref" or "init" for each model, and the share drawn again,
 *   `referenceStrength`, of an "init" model), learned before a reply and kept FACE_USE_REFRESH_MS;
 * - Gemini: the face beside the description as a reference image; OpenAI, xAI and (T152) Meta: an edit of the face picture (their images edits);
 * - the size of the face picture (the card's PNG header) and the picture's size (the model's set size, else the face picture's shape).
 */
import { closeSync, existsSync, openSync, readSync } from "node:fs";
import { getCharacterCardPathForAdmin, getCharacterConfigs } from "./config.ts";
import type { ImageModelEntry } from "./models-file.ts";
import { StoredDataError } from "./stored-file.ts";

export const FACE_USE_REFRESH_MS = 10 * 60 * 1000;
const HEALTH_TIMEOUT_MS = 5000;
type LocalReference = { mode: "ref" | "init" | null; strength: number | null; at: number };
const learned = new Map<string, LocalReference>();
const keyOf = (entry: ImageModelEntry): string => `${entry.baseUrl ?? ""}\u0000${entry.model}`;

/**
 * The width and height of the Character's face picture (its card PNG's header); null when there is no such Character or
 * its card is not there. v0.8.22.37 (R10): a card that is there and cannot be read, or does not begin as a PNG begins, is an
 * error of stored data naming it (it was "no face").
 */
export function characterFaceSize(characterId: string, open: (filePath: string) => number = (filePath) => openSync(filePath, "r")): { width: number; height: number } | null {
    if (!getCharacterConfigs().some((item) => item.id === characterId)) return null; // no such Character
    const { filePath } = getCharacterCardPathForAdmin(characterId);
    return existsSync(filePath) ? pngSize(filePath, open) : null;
}
/** The width and height a PNG's header says. */
function pngSize(filePath: string, open: (filePath: string) => number): { width: number; height: number } {
    let fd: number | null = null;
    try {
        fd = open(filePath);
        const head = Buffer.alloc(24);
        if (readSync(fd, head, 0, 24, 0) < 24 || head.toString("latin1", 12, 16) !== "IHDR") throw new Error("not a PNG");
        return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
    } catch (error) { throw new StoredDataError(filePath, error instanceof Error ? error.message : String(error)); }
    finally { if (fd !== null) closeSync(fd); }
}

/** What a local image server says of one of its models: how it takes a reference image (null: it does not say, or no answer). */
async function askLocalServer(entry: ImageModelEntry, fetchImpl: typeof fetch): Promise<Omit<LocalReference, "at">> {
    const root = String(entry.baseUrl ?? "").trim().replace(/\/+$/u, "").replace(/\/v1$/u, "");
    const key = entry.apiKeyEnv ? process.env[entry.apiKeyEnv] : undefined;
    const response = await fetchImpl(`${root}/health`, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
    const body = response.ok ? await response.json().catch(() => null) as { models?: Array<{ name?: unknown; referenceMode?: unknown; referenceStrength?: unknown }> } | null : null;
    const model = (body?.models ?? []).find((item) => item?.name === entry.model);
    const mode = model?.referenceMode === "ref" || model?.referenceMode === "init" ? model.referenceMode : null;
    return { mode, strength: typeof model?.referenceStrength === "number" ? model.referenceStrength : null };
}

/** Before a reply: a local image model's way with a reference image, asked again when older than FACE_USE_REFRESH_MS. */
export async function learnFaceUse(entry: ImageModelEntry | undefined, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<void> {
    if (entry?.provider !== "local") return;
    const known = learned.get(keyOf(entry));
    if (known && now - known.at < FACE_USE_REFRESH_MS) return;
    const asked = await askLocalServer(entry, fetchImpl).catch(() => ({ mode: known?.mode ?? null, strength: known?.strength ?? null }));
    learned.set(keyOf(entry), { ...asked, at: now });
}

/** How the image model takes the face: a local server's answer, or the provider's way (the API it is called with). */
function takes(entry: ImageModelEntry, face: string): string {
    if (entry.provider === "google") return `reads ${face} as a reference image beside your description`;
    if (entry.provider !== "local") return `edits from ${face} with your description (its image-editing API)`;
    const known = learned.get(keyOf(entry));
    if (known?.mode === "ref") return `reads ${face} as a reference image beside your description`;
    const share = entry.referenceStrength ?? known?.strength ?? null;
    if (known?.mode === "init") return `does not read a reference image: ${face} is the picture it starts from, and it draws over it${share === null ? "" : ` (about ${Math.round(share * 100)}% of it drawn again)`}, img2img`;
    return `is given ${face}; how the local image server takes it could not be learned (it did not say)`;
}

/** The sentence on `face` for the speaking model: how this image model takes the face picture, and at what size it draws. */
export function faceUseSentence(entry: ImageModelEntry, faceSize: { width: number; height: number } | null): string {
    const face = faceSize ? `your face picture (${faceSize.width}x${faceSize.height})` : "your face picture";
    const size = entry.size ?? (faceSize ? `the shape of your face picture` : "its own size");
    return `With \`face\`, your image model ${takes(entry, face)}; the picture is drawn at ${size}.`;
}
