/**
 * v0.8.19.52 (an image is cut to the largest size each AI model takes): the PNG of the USER's message
 * as one AI model is given it. The attachment is kept as it was sent (attachments.ts imagePayload); here it is made to fit
 * that model's limits (models.json visionLimits, from the maker's documentation):
 * - maxSide: the longest side in pixels;
 * - patchSide and maxPatches: the image is covered by patchSide×patchSide squares, at most maxPatches of them
 *   (ceil(w / patchSide) × ceil(h / patchSide); Anthropic 28 px, OpenAI 32 px);
 * - maxBytes: the most bytes of the PNG file itself (the maker's limit is often on the base64 text, 4/3 of it).
 * Within all of them the original bytes go unchanged. Otherwise the image is scaled down whole (never cropped) by the
 * area average (image-edit.ts downscaleArea: every source pixel counts, so fine lines and small letters are not lost to
 * sampling, as the bilinear sampling of v0.8.15.170 lost them), keeping its shape. Without visionLimits the image goes as
 * it is (the decoder has no limit on size: v0.8.23.0).
 *
 * v0.8.19.77 (Anthropic and Google as they are; the others scaled down when beyond each maker's largest): Anthropic
 * and Google scale a larger image themselves, so theirs goes as it was sent; only maxBytes, past which the request itself fails,
 * still applies to them (limitsFor). The others as before.
 */
import { downscaleArea } from "./image-edit.ts";
import type { ModelImageInput } from "./model.ts";
import type { VisionLimits } from "./models-file.ts";
import { decodePng, encodePng, pngDimensions } from "./png-image.ts";

/** How many patchSide squares cover a width × height image. */
export function patchCount(width: number, height: number, patchSide: number): number {
    return Math.ceil(width / patchSide) * Math.ceil(height / patchSide);
}

/** The largest size of the image's shape within maxSide and maxPatches (the size itself when it fits). */
export function visionSize(width: number, height: number, limits: VisionLimits = {}): { width: number; height: number } {
    let scale = Math.min(1, limits.maxSide ? limits.maxSide / Math.max(width, height) : 1);
    const at = (value: number) => Math.max(1, Math.floor(value * scale));
    if (limits.patchSide && limits.maxPatches) {
        const { patchSide, maxPatches } = limits;
        if (patchCount(at(width), at(height), patchSide) > maxPatches) {
            // start from the area the patches cover, then step down until the rounded-up count fits
            scale = Math.min(scale, Math.sqrt(maxPatches * patchSide * patchSide / (width * height)));
            for (let step = 0; step < 400 && patchCount(at(width), at(height), patchSide) > maxPatches; step++) scale *= 0.995;
        }
    }
    return { width: at(width), height: at(height) };
}

/** The PNG for a model with these limits: the original when it fits, else scaled down (then smaller still for maxBytes). */
export function fitPngForModel(original: Buffer, limits: VisionLimits = {}): { png: Buffer; width: number; height: number } {
    const size = pngDimensions(original);
    const target = visionSize(size.width, size.height, limits);
    const fitsBytes = (bytes: Buffer) => !limits.maxBytes || bytes.length <= limits.maxBytes;
    if (target.width === size.width && target.height === size.height && fitsBytes(original)) return { png: original, ...size };
    const image = decodePng(original);
    let { width, height } = target;
    let png = width === size.width && height === size.height ? encodePng(image) : encodePng(downscaleArea(image, width, height));
    for (let step = 0; step < 12 && !fitsBytes(png); step++) {
        const shrink = Math.min(0.95, Math.sqrt(limits.maxBytes! / png.length) * 0.97);
        width = Math.max(1, Math.floor(width * shrink)); height = Math.max(1, Math.floor(height * shrink));
        png = encodePng(downscaleArea(image, width, height));
    }
    if (!fitsBytes(png)) throw new Error(`The image cannot be made smaller than ${limits.maxBytes} bytes.`);
    return { png, width, height };
}

/** v0.8.19.77: the makers that scale a larger image themselves (theirs as it was sent). */
export const SELF_SCALING_PROVIDERS: readonly string[] = ["anthropic", "google"];
/** v0.8.19.77: the limits applied for a model of `provider`: a self-scaling maker's maxBytes only, else all of them. */
export function limitsFor(limits: VisionLimits | undefined, provider?: string): VisionLimits {
    if (provider && SELF_SCALING_PROVIDERS.includes(provider)) return limits?.maxBytes ? { maxBytes: limits.maxBytes } : {};
    return limits ?? {};
}

const prepared = new WeakMap<Buffer, Map<string, ModelImageInput>>();

/** The images as this model is given them (the same image and limits are scaled once). v0.8.19.77: `provider`, the model's maker (limitsFor). */
export function imagesForModel(images: readonly ModelImageInput[], limitsGiven: VisionLimits | undefined, provider?: string): ModelImageInput[] {
    const limits = limitsFor(limitsGiven, provider);
    return images.map((image) => {
        if (!image.original) return image;
        const key = JSON.stringify(limits);
        let byLimits = prepared.get(image.original);
        if (!byLimits) { byLimits = new Map(); prepared.set(image.original, byLimits); }
        const known = byLimits.get(key);
        if (known) return known;
        const fitted = fitPngForModel(image.original, limits);
        const made: ModelImageInput = { mimeType: "image/png", dataBase64: fitted.png === image.original ? image.dataBase64 : fitted.png.toString("base64"), filename: image.filename, original: image.original, width: fitted.width, height: fitted.height };
        byLimits.set(key, made);
        return made;
    });
}
