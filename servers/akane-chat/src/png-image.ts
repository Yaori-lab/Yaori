/**
 * v0.8.15.170: PNG images read and written by the product itself (`node:zlib` only; no external
 * library, as the rest of the product). A decoded image is 8-bit RGBA, row by row (`data[(y * width + x) * 4 + c]`).
 * Reading accepts every PNG colour type and bit depth (1, 2, 4, 8 and 16 bits; greyscale, truecolour, indexed, with
 * and without alpha; tRNS transparency) and Adam7 interlacing. Writing makes an 8-bit RGBA, non-interlaced PNG.
 * This module refuses only what is not a PNG or a corrupt file (nothing is guessed about a broken file). v0.8.23.0: no
 * limit on the size of the picture (CLAUDE.md 4: no limit on size, pictures included); a picture larger than the memory can
 * hold is an error of the memory, not a limit of this module.
 */
import { deflateSync, inflateSync } from "node:zlib";

export type RgbaImage = { width: number; height: number; data: Uint8Array };

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function isPng(buffer: Buffer): boolean {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE);
}

/** The width and height of a PNG from its header only (no pixels are read). */
export function pngDimensions(buffer: Buffer): { width: number; height: number } {
    if (!isPng(buffer)) throw new Error("Not a PNG file.");
    if (buffer.length < 33 || buffer.toString("latin1", 12, 16) !== "IHDR") throw new Error("PNG: the IHDR chunk is missing.");
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        table[n] = c >>> 0;
    }
    return table;
})();
function crc32(buffer: Uint8Array): number {
    let crc = 0xffffffff;
    for (let i = 0; i < buffer.length; i++) crc = crcTable[(crc ^ buffer[i]!) & 0xff]! ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}

type Chunk = { type: string; data: Buffer };
function readChunks(buffer: Buffer): Chunk[] {
    if (!isPng(buffer)) throw new Error("Not a PNG file.");
    const chunks: Chunk[] = [];
    let offset = 8;
    while (offset + 8 <= buffer.length) {
        const length = buffer.readUInt32BE(offset);
        const type = buffer.toString("latin1", offset + 4, offset + 8);
        if (offset + 12 + length > buffer.length) throw new Error(`PNG: the ${type} chunk is cut off.`);
        const data = buffer.subarray(offset + 8, offset + 8 + length);
        const crc = buffer.readUInt32BE(offset + 8 + length);
        if (crc !== crc32(buffer.subarray(offset + 4, offset + 8 + length))) throw new Error(`PNG: the ${type} chunk has a wrong CRC.`);
        chunks.push({ type, data });
        offset += 12 + length;
        if (type === "IEND") break;
    }
    if (!chunks.length || chunks[0]!.type !== "IHDR") throw new Error("PNG: the IHDR chunk is missing.");
    if (chunks.at(-1)!.type !== "IEND") throw new Error("PNG: the IEND chunk is missing.");
    return chunks;
}

function paeth(a: number, b: number, c: number): number {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Undoes the row filters of one (sub)image in place and returns the rows' bytes without the filter bytes. */
/** The inflated length the header promises: every row carries 1 filter byte; Adam7 counts the rows of each non-empty pass. */
function expectedRawLength(header: Header, bitsPerPixel: number): number {
    let total = 0;
    for (const pass of passesOf(header)) total += (1 + Math.ceil(pass.width * bitsPerPixel / 8)) * pass.height;
    return total;
}

function unfilter(raw: Uint8Array, offset: number, width: number, height: number, bitsPerPixel: number): { rows: Uint8Array; next: number } {
    const stride = Math.ceil(width * bitsPerPixel / 8);
    const bpp = Math.max(1, Math.ceil(bitsPerPixel / 8));
    const rows = new Uint8Array(stride * height);
    let at = offset;
    let previous: Uint8Array | null = null;
    for (let y = 0; y < height; y++) {
        if (at + 1 + stride > raw.length) throw new Error("PNG: the image data is shorter than the header says.");
        const filter = raw[at]!;
        const row = rows.subarray(y * stride, (y + 1) * stride);
        row.set(raw.subarray(at + 1, at + 1 + stride));
        at += 1 + stride;
        unfilterRow(filter, row, previous, bpp);
        previous = row;
    }
    return { rows, next: at };
}

/** T54 (0.9.29, from unfilter): undoes one row's filter in place; the bytes left of, above and above-left of byte i are 0 outside the image. */
function unfilterRow(filter: number, row: Uint8Array, previous: Uint8Array | null, bpp: number): void {
    const stride = row.length;
    switch (filter) {
        case 0: break;
        case 1: for (let i = bpp; i < stride; i++) row[i] = (row[i]! + row[i - bpp]!) & 0xff; break;
        case 2: if (previous) for (let i = 0; i < stride; i++) row[i] = (row[i]! + previous[i]!) & 0xff; break;
        case 3: for (let i = 0; i < stride; i++) row[i] = (row[i]! + ((leftOf(row, i, bpp) + aboveOf(previous, i)) >> 1)) & 0xff; break;
        case 4: for (let i = 0; i < stride; i++) row[i] = (row[i]! + paeth(leftOf(row, i, bpp), aboveOf(previous, i), aboveLeftOf(previous, i, bpp))) & 0xff; break;
        default: throw new Error(`PNG: unknown row filter ${filter}.`);
    }
}

const leftOf = (row: Uint8Array, i: number, bpp: number): number => i >= bpp ? row[i - bpp]! : 0;
const aboveOf = (previous: Uint8Array | null, i: number): number => previous ? previous[i]! : 0;
const aboveLeftOf = (previous: Uint8Array | null, i: number, bpp: number): number => previous && i >= bpp ? previous[i - bpp]! : 0;

type Header = { width: number; height: number; bitDepth: number; colorType: number; interlace: number };

function samplesPerPixel(colorType: number): number {
    switch (colorType) {
        case 0: return 1; case 2: return 3; case 3: return 1; case 4: return 2; case 6: return 4;
        default: throw new Error(`PNG: unknown colour type ${colorType}.`);
    }
}

/** Reads one sample (0..2^bitDepth-1) at sample index `index` of a row. */
function sampleAt(row: Uint8Array, index: number, bitDepth: number): number {
    switch (bitDepth) {
        case 8: return row[index]!;
        case 16: return (row[index * 2]! << 8) | row[index * 2 + 1]!;
        case 1: return (row[index >> 3]! >> (7 - (index & 7))) & 1;
        case 2: return (row[index >> 2]! >> ((3 - (index & 3)) * 2)) & 3;
        case 4: return (row[index >> 1]! >> ((1 - (index & 1)) * 4)) & 15;
        default: throw new Error(`PNG: unknown bit depth ${bitDepth}.`);
    }
}

/** v0.8.23.21 (R24, T54: convertRows, 25, by its parts): what one pixel is read with: its row, the bit depth, the 8-bit scale, the palette and the transparency. */
type PixelSource = { row: Uint8Array; bitDepth: number; to8: (v: number) => number; palette: Buffer | null; transparency: Buffer | null; transparentGrey: number; transparentRgb: number[] | null };
type PixelWriter = (source: PixelSource, x: number, target: Uint8Array, o: number) => void;
/** v0.8.23.21 (R24): one pixel of each colour type written as RGBA at `o` (grey, RGB, palette, grey with alpha, RGBA). */
const PIXEL_WRITERS: Record<number, PixelWriter> = {
    0: (s, x, target, o) => { const g = sampleAt(s.row, x, s.bitDepth); const v = s.to8(g); target[o] = v; target[o + 1] = v; target[o + 2] = v; target[o + 3] = g === s.transparentGrey ? 0 : 255; },
    2: (s, x, target, o) => {
        const r = sampleAt(s.row, x * 3, s.bitDepth), g = sampleAt(s.row, x * 3 + 1, s.bitDepth), b = sampleAt(s.row, x * 3 + 2, s.bitDepth);
        const t = s.transparentRgb;
        target[o] = s.to8(r); target[o + 1] = s.to8(g); target[o + 2] = s.to8(b);
        target[o + 3] = t && r === t[0] && g === t[1] && b === t[2] ? 0 : 255;
    },
    3: (s, x, target, o) => {
        const i = sampleAt(s.row, x, s.bitDepth), { palette, transparency } = s;
        if (!palette || i * 3 + 2 >= palette.length) throw new Error("PNG: a pixel points outside the palette.");
        target[o] = palette[i * 3]!; target[o + 1] = palette[i * 3 + 1]!; target[o + 2] = palette[i * 3 + 2]!;
        target[o + 3] = transparency && i < transparency.length ? transparency[i]! : 255;
    },
    4: (s, x, target, o) => { const v = s.to8(sampleAt(s.row, x * 2, s.bitDepth)); target[o] = v; target[o + 1] = v; target[o + 2] = v; target[o + 3] = s.to8(sampleAt(s.row, x * 2 + 1, s.bitDepth)); },
    6: (s, x, target, o) => { for (let c = 0; c < 4; c++) target[o + c] = s.to8(sampleAt(s.row, x * 4 + c, s.bitDepth)); },
};

/** Writes the pixels of one (sub)image into the RGBA target, at the positions the interlace pass gives. */
function convertRows(rows: Uint8Array, header: Header, subWidth: number, subHeight: number, palette: Buffer | null, transparency: Buffer | null,
    target: Uint8Array, place: (x: number, y: number) => number): void {
    const { bitDepth, colorType } = header;
    const spp = samplesPerPixel(colorType);
    const write = PIXEL_WRITERS[colorType];
    if (!write) throw new Error(`PNG: unknown colour type ${colorType}.`);
    const stride = Math.ceil(subWidth * spp * bitDepth / 8);
    const scale = bitDepth === 16 ? 1 / 257 : bitDepth === 8 ? 1 : 255 / ((1 << bitDepth) - 1);
    const source: PixelSource = {
        row: rows, bitDepth, to8: (v: number) => Math.round(v * scale), palette, transparency,
        transparentGrey: transparency && colorType === 0 && transparency.length >= 2 ? transparency.readUInt16BE(0) : -1,
        transparentRgb: transparency && colorType === 2 && transparency.length >= 6 ? [transparency.readUInt16BE(0), transparency.readUInt16BE(2), transparency.readUInt16BE(4)] : null,
    };
    for (let y = 0; y < subHeight; y++) {
        source.row = rows.subarray(y * stride, (y + 1) * stride);
        for (let x = 0; x < subWidth; x++) write(source, x, target, place(x, y) * 4);
    }
}

const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] as const;

type Pass = { width: number; height: number; at: (x: number, y: number) => number };

/** v0.8.23.0: the passes of the image data, in their order: one for a picture that is not interlaced (every pixel), the seven of
 * Adam7 for one that is (those with a pixel); `at` is the place of a pass's pixel in the whole picture. */
function passesOf(header: Header): Pass[] {
    const grid: readonly (readonly [number, number, number, number])[] = header.interlace === 0 ? [[0, 0, 1, 1]] : ADAM7;
    const passes: Pass[] = [];
    for (const [startX, startY, stepX, stepY] of grid) {
        const width = Math.ceil((header.width - startX) / stepX), height = Math.ceil((header.height - startY) / stepY);
        if (width > 0 && height > 0) passes.push({ width, height, at: (x, y) => (startY + y * stepY) * header.width + startX + x * stepX });
    }
    return passes;
}

/** The IHDR chunk, checked for what a PNG may say (v0.8.23.0: of decodePng). */
function readHeader(ihdr: Buffer): Header {
    if (ihdr.length !== 13) throw new Error("PNG: the IHDR chunk has the wrong length.");
    const header: Header = { width: ihdr.readUInt32BE(0), height: ihdr.readUInt32BE(4), bitDepth: ihdr[8]!, colorType: ihdr[9]!, interlace: ihdr[12]! };
    if (ihdr[10] !== 0 || ihdr[11] !== 0) throw new Error("PNG: unknown compression or filter method.");
    if (header.width === 0 || header.height === 0) throw new Error("PNG: the image is empty.");
    const allowedDepths: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
    if (!allowedDepths[header.colorType]?.includes(header.bitDepth)) throw new Error(`PNG: colour type ${header.colorType} with bit depth ${header.bitDepth} is not valid.`);
    if (header.interlace !== 0 && header.interlace !== 1) throw new Error(`PNG: unknown interlace method ${header.interlace}.`);
    return header;
}

/** The IDAT chunks inflated, exactly as long as the header says (v0.8.23.0: of decodePng). */
function inflateImageData(chunks: Chunk[], header: Header, bitsPerPixel: number): Uint8Array {
    const idat = Buffer.concat(chunks.filter((chunk) => chunk.type === "IDAT").map((chunk) => chunk.data));
    if (!idat.length) throw new Error("PNG: no image data.");
    // v0.8.16.4: the inflated length is known from the header (each row: 1 filter byte + the pixels; Adam7 pass by pass), so
    // inflate is told to stop there: a small header with a huge stream is refused before the memory is taken, not after.
    const expected = expectedRawLength(header, bitsPerPixel);
    let raw: Uint8Array;
    try { raw = inflateSync(idat, { maxOutputLength: expected }); } catch (error) {
        if (error instanceof RangeError && (error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE") throw new Error("PNG: the image data is longer than the header says.");
        throw new Error(`PNG: the image data cannot be inflated: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (raw.length !== expected) throw new Error(raw.length < expected ? "PNG: the image data is shorter than the header says." : "PNG: the image data is longer than the header says.");
    return raw;
}

/** The inflated image data as 8-bit RGBA, pass by pass (v0.8.23.0: of decodePng). */
function rgbaPixels(raw: Uint8Array, header: Header, bitsPerPixel: number, palette: Buffer | null, transparency: Buffer | null): Uint8Array {
    const data = new Uint8Array(header.width * header.height * 4);
    let at = 0;
    for (const pass of passesOf(header)) {
        const { rows, next } = unfilter(raw, at, pass.width, pass.height, bitsPerPixel);
        at = next;
        convertRows(rows, header, pass.width, pass.height, palette, transparency, data, pass.at);
    }
    if (at !== raw.length) throw new Error("PNG: the image data is longer than the header says.");
    return data;
}

/** Decodes a PNG to 8-bit RGBA. */
export function decodePng(buffer: Buffer): RgbaImage {
    const chunks = readChunks(buffer);
    const header = readHeader(chunks[0]!.data);
    const palette = chunks.find((chunk) => chunk.type === "PLTE")?.data ?? null;
    if (header.colorType === 3 && !palette) throw new Error("PNG: an indexed image without a palette.");
    const transparency = chunks.find((chunk) => chunk.type === "tRNS")?.data ?? null;
    const bitsPerPixel = samplesPerPixel(header.colorType) * header.bitDepth;
    const raw = inflateImageData(chunks, header, bitsPerPixel);
    return { width: header.width, height: header.height, data: rgbaPixels(raw, header, bitsPerPixel, palette, transparency) };
}

function chunk(type: string, data: Uint8Array): Buffer {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "latin1");
    out.set(data, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
}

/**
 * Encodes 8-bit RGBA as a PNG (truecolour with alpha, 8 bits, not interlaced; rows filtered with "Sub").
 * v0.8.15.171: `text` writes tEXt chunks (keyword: Latin-1, 1-79 characters; text: Latin-1) — used to mark a picture an
 * image model made ("Software", "Comment").
 * v0.8.19.8: a text that is not Latin-1 (a prompt in Japanese) is written as an iTXt chunk (UTF-8, not compressed), whole.
 */
export function encodePng(image: RgbaImage, text: Readonly<Record<string, string>> = {}): Buffer {
    const { width, height, data } = image;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) throw new Error("PNG: the image has no size.");
    if (data.length !== width * height * 4) throw new Error("PNG: the pixel data does not match the size.");
    const stride = width * 4;
    const raw = new Uint8Array((stride + 1) * height);
    for (let y = 0; y < height; y++) {
        const row = data.subarray(y * stride, (y + 1) * stride);
        const o = y * (stride + 1);
        raw[o] = 1; // Sub
        for (let i = 0; i < stride; i++) raw[o + 1 + i] = (row[i]! - (i >= 4 ? row[i - 4]! : 0)) & 0xff;
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    const texts = Object.entries(text).map(([keyword, value]) => {
        if (!/^[\x20-\x7e\xa1-\xff]{1,79}$/u.test(keyword)) throw new Error(`PNG: the text keyword "${keyword}" must be 1 to 79 Latin-1 characters.`);
        if (!/^[\x20-\x7e\xa1-\xff\n]*$/u.test(value)) return chunk("iTXt", Buffer.concat([Buffer.from(keyword, "latin1"), Buffer.from([0, 0, 0, 0, 0]), Buffer.from(value, "utf8")]));
        return chunk("tEXt", Buffer.concat([Buffer.from(keyword, "latin1"), Buffer.from([0]), Buffer.from(value, "latin1")]));
    });
    return Buffer.concat([PNG_SIGNATURE, chunk("IHDR", ihdr), ...texts, chunk("IDAT", deflateSync(raw, { level: 6 })), chunk("IEND", new Uint8Array(0))]);
}

/**
 * v0.8.19.137 (SEC19136-05): a picture's notes are short (a generated picture's prompt and settings), but a compressed iTXt note of a
 * few KB can inflate to many MB. All the notes of one picture together are read up to this many bytes (a compressed one inflated to at
 * most what is left); a note beyond it is not read, as a damaged one.
 */
export const PNG_TEXT_MAX_BYTES = 1024 * 1024;
/** v0.8.15.171: the tEXt chunks of a PNG (keyword → text). v0.8.19.8: and its iTXt chunks (UTF-8; compressed or not). */
export function pngTexts(buffer: Buffer): Record<string, string> {
    const out: Record<string, string> = {};
    let left = PNG_TEXT_MAX_BYTES;
    for (const item of readChunks(buffer)) {
        const zero = item.data.indexOf(0);
        const value = zero > 0 ? textChunkValue(item, zero, left) : null;
        if (!value) continue;
        out[item.data.toString("latin1", 0, zero)] = value.text;
        left -= value.bytes;
    }
    return out;
}
type TextValue = { text: string; bytes: number };
/** v0.8.19.137: one note's text when it fits in what is left; null when it does not, is damaged or is not a note. */
function textChunkValue(item: Chunk, zero: number, left: number): TextValue | null {
    if (item.type === "tEXt") return fitting(item.data.subarray(zero + 1), left, "latin1");
    return item.type === "iTXt" ? iTxtValue(item.data, zero, left) : null;
}
function fitting(bytes: Buffer, left: number, encoding: BufferEncoding): TextValue | null {
    return bytes.length <= left ? { text: bytes.toString(encoding), bytes: bytes.length } : null;
}
function iTxtValue(data: Buffer, zero: number, left: number): TextValue | null {
    const language = data.indexOf(0, zero + 3);
    const translated = language < 0 ? -1 : data.indexOf(0, language + 1);
    if (translated < 0 || left <= 0) return null;
    const body = data.subarray(translated + 1);
    if (data[zero + 1] !== 1) return fitting(body, left, "utf8");
    try { return fitting(inflateSync(body, { maxOutputLength: left }), left, "utf8"); } catch { return null; } // damaged, or longer than what is left
}
