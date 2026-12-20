/**
 * v0.8.10.19: the picture and card texts chosen in Gold Experience, put into the first-registration card
 * (character-provision.png) that the new Character turns into its own card on its first start.
 *
 * - A chosen picture (the 2:3 crop at the picture's own pixels, v0.8.19.77; 400x600 before) replaces only the picture: the card metadata (tEXt ccv3 / chara) of the
 *   loaded Character Card, or of IC-Source's default card when none was loaded, is moved onto it unchanged.
 * - The card options' texts (system_prompt / post_history_instructions) are written into every card chunk (ccv3 and
 *   chara), in the card's data like any other card field. Everything else in the card is kept.
 * The Character's provisioning keeps every card field it does not set itself, so these reach its own card.
 */
import type { Problem } from "./creation.ts";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CARD_KEYWORDS = new Set(["ccv3", "chara"]);
const MAX_IMAGE_SIDE = 8192;

/** v0.9.2 (T100): `problems` say on the screen, in the UI language, what was refused (create/i18n problem.<code>). */
export class ProvisionCardError extends Error {
    readonly problems: Problem[];
    constructor(message: string, problems: Problem[] = []) { super(message); this.problems = problems; }
}
type Chunk = { type: string; start: number; end: number; data: Buffer };

/** The PNG's chunks up to IEND; throws when it is not a complete PNG (signature, IHDR first, IDAT, IEND, lengths). */
export function pngChunks(png: Buffer): Chunk[] {
    if (png.length < 8 || !png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new ProvisionCardError("not a PNG file");
    const chunks: Chunk[] = [];
    for (let offset = 8; ;) {
        if (offset + 12 > png.length) throw new ProvisionCardError("the PNG is incomplete");
        const length = png.readUInt32BE(offset), type = png.toString("latin1", offset + 4, offset + 8), end = offset + 12 + length;
        if (end > png.length) throw new ProvisionCardError("the PNG is incomplete");
        chunks.push({ type, start: offset, end, data: png.subarray(offset + 8, offset + 8 + length) });
        offset = end;
        if (type === "IEND") break;
    }
    if (chunks[0]?.type !== "IHDR" || chunks[0].data.length !== 13 || !chunks.some((chunk) => chunk.type === "IDAT")) throw new ProvisionCardError("the PNG is incomplete");
    return chunks;
}
const cardKeyword = (chunk: Chunk): string | null => {
    if (chunk.type !== "tEXt") return null;
    const zero = chunk.data.indexOf(0), keyword = zero > 0 ? chunk.data.toString("latin1", 0, zero) : "";
    return CARD_KEYWORDS.has(keyword) ? keyword : null;
};

/** The picture chosen in the form (base64): a complete PNG of at most 8192 px a side, of any size in bytes (v0.8.22.110.1, T87; it was 5 MB). */
export function chosenImagePng(base64: unknown): Buffer {
    if (typeof base64 !== "string" || !base64) throw new ProvisionCardError("The picture is empty.");
    const png = Buffer.from(base64, "base64");
    let chunks: Chunk[];
    try { chunks = pngChunks(png); } catch (error) { throw new ProvisionCardError(`The picture is not a PNG image (${(error as Error).message}).`); }
    const width = chunks[0]!.data.readUInt32BE(0), height = chunks[0]!.data.readUInt32BE(4);
    // v0.9.2 (T100): the refusal names the picture's size and the limit (problem imageSize)
    if (!width || !height || width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE) {
        throw new ProvisionCardError(`The picture's size is invalid: ${width} x ${height} px (each side 1 to ${MAX_IMAGE_SIDE} px).`,
            [{ code: "imageSize", params: { width, height, max: MAX_IMAGE_SIDE } }]);
    }
    return png;
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buffer: Buffer): number { let crc = 0xffffffff; for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
function makeChunk(type: string, data: Buffer): Buffer {
    const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, "latin1");
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
}

/** The card's picture replaced by image; the card metadata chunks move onto it (before its first IDAT), the image's own card chunks are dropped. */
export function replaceCardPicture(card: Buffer, image: Buffer): Buffer {
    const cardChunks = pngChunks(card).filter((chunk) => cardKeyword(chunk)).map((chunk) => card.subarray(chunk.start, chunk.end));
    if (!cardChunks.length) throw new ProvisionCardError("The Character Card has no card data.");
    const out: Buffer[] = [PNG_SIGNATURE];
    let inserted = false;
    for (const chunk of pngChunks(image)) {
        if (cardKeyword(chunk)) continue;
        if (!inserted && chunk.type === "IDAT") { out.push(...cardChunks); inserted = true; }
        out.push(image.subarray(chunk.start, chunk.end));
    }
    return Buffer.concat(out);
}

export type CardTexts = { systemPrompt?: string; postHistoryInstructions?: string };
/** The card options' texts from the request (of any length: v0.8.22.109); only a checked option sends its text (an unchecked one leaves the card's own). */
export function cardTexts(raw: unknown): CardTexts {
    const value = (raw ?? {}) as Record<string, unknown>, texts: CardTexts = {};
    for (const key of ["systemPrompt", "postHistoryInstructions"] as const) {
        if (value[key] === undefined || value[key] === null) continue;
        if (typeof value[key] !== "string") throw new ProvisionCardError(`${key} must be text.`);
        texts[key] = value[key] as string;
    }
    return texts;
}

/** Writes the texts into every card chunk (ccv3 and chara; data.system_prompt / data.post_history_instructions), keeping the encoding style as base64. */
export function writeCardTexts(card: Buffer, texts: CardTexts): Buffer {
    if (texts.systemPrompt === undefined && texts.postHistoryInstructions === undefined) return card;
    const out: Buffer[] = [PNG_SIGNATURE];
    for (const chunk of pngChunks(card)) {
        const keyword = cardKeyword(chunk);
        if (!keyword) { out.push(card.subarray(chunk.start, chunk.end)); continue; }
        const encoded = chunk.data.toString("latin1", keyword.length + 1).trim();
        let payload: Record<string, unknown>;
        try { payload = JSON.parse(Buffer.from(encoded, "base64").toString("utf8")); }
        catch { try { payload = JSON.parse(encoded); } catch { throw new ProvisionCardError(`The Character Card's ${keyword} data cannot be read.`); } }
        if (!payload || typeof payload !== "object") throw new ProvisionCardError(`The Character Card's ${keyword} data cannot be read.`);
        const data = (payload.data && typeof payload.data === "object" ? payload.data : payload) as Record<string, unknown>;
        if (texts.systemPrompt !== undefined) data.system_prompt = texts.systemPrompt;
        if (texts.postHistoryInstructions !== undefined) data.post_history_instructions = texts.postHistoryInstructions;
        out.push(makeChunk("tEXt", Buffer.concat([Buffer.from(keyword, "latin1"), Buffer.from([0]), Buffer.from(Buffer.from(JSON.stringify(payload), "utf8").toString("base64"), "latin1")])));
    }
    return Buffer.concat(out);
}

/**
 * The character-provision.png to write, or null when nothing asks for one (no card, no picture, no card text):
 * the loaded card (or IC-Source's default card) with the chosen picture and the card texts.
 */
export function provisionCardPng(card: Buffer | null, image: Buffer | null, texts: CardTexts, defaultCard: () => Buffer): Buffer | null {
    const hasTexts = texts.systemPrompt !== undefined || texts.postHistoryInstructions !== undefined;
    if (!card && !image && !hasTexts) return null;
    let png = card ?? defaultCard();
    if (image) png = replaceCardPicture(png, image);
    return writeCardTexts(png, texts);
}
