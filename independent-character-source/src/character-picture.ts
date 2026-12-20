/**
 * v0.8.19.73 (one size for a Character's picture, the public avatar and the reference image alike, fitted when a card
 * from another system is read in): a Character's picture (its card PNG without the card's text) is at most
 * MAX_CHARACTER_PICTURE_BYTES. The value is Gemini's: a request with an inline image is at most 20 MB, and base64 makes the
 * picture a third larger, which leaves room for the prompt (the same reckoning as v0.8.19.52's limit for the speaking models).
 * OpenAI's image edits take a picture of less than 50 MB, and xAI 20 MiB; Akane Chat's public avatar had 20 MiB and the
 * reference image 10 MiB (the latter Claude's choice in v0.8.19.12, after Akane Chat's attachments).
 *
 * A larger picture is made smaller, its proportions kept (averaging the pixels of each area, image-edit.ts downscaleArea),
 * until it fits, when a card's picture comes in (a new Character's first start, a picture replaced): the card is written with
 * the smaller picture and its text unchanged. Only there (no card larger than this is in place).
 */
import { readFileSync } from "node:fs";
import { downscaleArea } from "./image-edit.ts";
import { decodePng, encodePng } from "./png-image.ts";
import { replaceCharacterImageInPng, stripPngMetadata } from "./character-card.ts";

export const MAX_CHARACTER_PICTURE_BYTES = 14_000_000;
/** At most this many tries, each smaller than the last (the PNG's size does not follow the pixels exactly). */
const FIT_TRIES = 8;

/**
 * `png` (a picture, with or without card text) as a picture of at most `limit` bytes without its text: the same bytes when
 * its picture already fits, else the picture alone, made smaller. A picture that cannot be read to be made smaller is an error.
 */
export function fittedPicture(png: Buffer, limit = MAX_CHARACTER_PICTURE_BYTES): Buffer {
    const picture = stripPngMetadata(png);
    if (picture.length <= limit) return png;
    let image;
    try { image = decodePng(picture); }
    catch (error) { throw new Error(`the picture is larger than ${limit} bytes and cannot be made smaller (${error instanceof Error ? error.message : String(error)})`); }
    let scale = Math.sqrt(limit / picture.length) * 0.95;
    for (let attempt = 0; attempt < FIT_TRIES; attempt += 1) {
        const width = Math.max(1, Math.floor(image.width * scale)), height = Math.max(1, Math.floor(image.height * scale));
        const smaller = encodePng(downscaleArea(image, width, height));
        if (smaller.length <= limit) return smaller;
        scale *= Math.min(0.9, Math.sqrt(limit / smaller.length) * 0.95);
    }
    throw new Error(`the picture is larger than ${limit} bytes and could not be made small enough`);
}

/** The card file at `filePath` with its picture fitted (written only when it was too large); true when it was made smaller. */
export function fitCardFilePicture(filePath: string, limit = MAX_CHARACTER_PICTURE_BYTES): boolean {
    const card = readFileSync(filePath);
    const fitted = fittedPicture(card, limit);
    if (fitted === card) return false;
    replaceCharacterImageInPng(filePath, fitted);
    return true;
}
