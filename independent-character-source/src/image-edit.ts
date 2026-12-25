/**
 * v0.8.15.170: the Character draws and edits PNG images itself, in the product (no image model,
 * no external library). It writes a block into its utterance:
 *
 *     [[image picture.png]]            (edit the newest attachment of that name in the chat — the USER's or its own)
 *     [[image sketch.png 640x480]]     (a new image, white; a colour may follow: 640x480 #202020)
 *     crop 10 10 200 150
 *     ...one operation per line (OPERATIONS below)...
 *     [[/image]]
 *
 * The product runs the operations and attaches the result to the utterance as a new PNG of that name; the block itself
 * is not part of what is said. Naming the same file again in a later utterance edits the result, so a drawing can be
 * built up over several utterances (not limited to one call; drawing in parts). The first version has no
 * text drawing (fonts' licences) and no image model (later).
 *
 * Limits (about 800×800 at first): a new image and a resize are at most MAX_IMAGE_SIDE on each side (beyond it
 * is refused). v0.8.19.77 (a picture is not shrunk unless a limit makes an error; this editing is the product's own
 * code, with no such limit): an existing picture is edited at its own size (it was scaled down to MAX_IMAGE_SIDE first), at most MAX_OPERATIONS operations in a block
 * and MAX_BLOCKS blocks in one utterance. A block that cannot be run is reported (chat.ts); nothing is guessed.
 */
import { type RgbaImage } from "./png-image.ts";
import { promptField } from "./prompt-trust.ts"; // v0.8.22.64: what the USER wrote of an image model is untrusted text
import { IMAGE_MODEL_COMMENT_MAX } from "./models-file.ts"; // v0.8.22.64
import { MAX_REFERENCE_IMAGES } from "./image-generation.ts"; // T159: how many images the image model is given at most

export const MAX_IMAGE_SIDE = 800;
export const MAX_OPERATIONS = 200;
export const MAX_BLOCKS = 4;
export const IMAGE_OPEN = "[[image ";
export const IMAGE_CLOSE = "[[/image]]";

export type ImageBlock = {
    /** The file name (`*.png`, a plain base name). */
    name: string;
    /** A new image of this size (null: edit the existing attachment of that name). */
    create: { width: number; height: number; color: Rgba } | null;
    /** v0.8.15.171: a picture made by the Character's image model from this prompt (the block's lines); null otherwise.
     * v0.8.19.73: `face` (`[[image name.png generate face]]`): the Character draws itself; its face goes to the image model as a reference.
     * v0.8.22.64: `model` (`[[image name.png generate ID]]`, `… generate face ID`): the ID of the image model the Character chose.
     * T159: `references` (`[[image name.png generate photo.png]]`, `… generate face photo.png ID`): the names of images of this chat
     * given to the image model to draw from (a reference, or the picture to start from), in the order written. */
    generate: { prompt: string; face?: true; model?: string; references?: string[] } | null;
    operations: string[];
};
export const GENERATE_WORD = "generate";
/** v0.8.19.73: after GENERATE_WORD, the Character draws itself from its own face (character-face.ts). */
export const FACE_WORD = "face";

export type Rgba = [number, number, number, number];

export const OPERATIONS = [
    "crop X Y W H", "resize W H (one of them may be auto)", "rotate 90|180|270", "flip horizontal|vertical",
    "brightness N (-100..100)", "contrast N (-100..100)", "grayscale", "invert", "fill COLOR",
    "rect X Y W H COLOR", "frame X Y W H COLOR [WIDTH]", "line X1 Y1 X2 Y2 COLOR [WIDTH]", "circle CX CY R COLOR", "ring CX CY R COLOR [WIDTH]", "pixel X Y COLOR",
] as const;

const NAMED_COLORS: Record<string, Rgba> = {
    white: [255, 255, 255, 255], black: [0, 0, 0, 255], red: [255, 0, 0, 255], green: [0, 128, 0, 255], blue: [0, 0, 255, 255],
    yellow: [255, 255, 0, 255], orange: [255, 165, 0, 255], purple: [128, 0, 128, 255], gray: [128, 128, 128, 255], grey: [128, 128, 128, 255],
    pink: [255, 192, 203, 255], brown: [139, 69, 19, 255], cyan: [0, 255, 255, 255], magenta: [255, 0, 255, 255], transparent: [0, 0, 0, 0],
};

export function parseColor(token: string): Rgba {
    const lower = token.toLowerCase();
    if (NAMED_COLORS[lower]) return [...NAMED_COLORS[lower]] as Rgba;
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/u.exec(lower);
    if (!hex) throw new Error(`not a colour: ${token} (use #rrggbb, #rrggbbaa, or a name such as red)`);
    const h = hex[1]!;
    if (h.length === 3) return [parseInt(h[0]! + h[0]!, 16), parseInt(h[1]! + h[1]!, 16), parseInt(h[2]! + h[2]!, 16), 255];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255];
}

/**
 * `name.png`: a plain base name (no path, no control characters). v0.8.23.2 (T101; no limit on size): of any length (was at
 * most 80 characters); the name is never a file name on disk (Akane Chat keeps the file under its ID, the Character as `original.png` in the ID's folder).
 */
export function validImageName(name: string): boolean {
    return /^[^\\/:*?"<>|\u0000-\u001f]+\.png$/iu.test(name) && !name.startsWith(".");
}

/** v0.8.18.3: a line that is only a decoration a model puts around a block (bold or italic marks, a code fence). */
const DECORATION_LINE = /^(?:[*_~]+|`{1,3}[A-Za-z]*)$/u;

/**
 * v0.8.18.3 (local LLMs, Gemma 4 and Qwen3.5 27B among them, said they had pasted a picture but none came; told to write the
 * three lines with nothing else mixed in and the same line breaks, they drew): a block written loosely is read as
 * the block it means. Full-width brackets, spaces or capitals inside the markers (full-width square brackets around "image a.png generate",
 * "[[ Image a.png ]]", "[[ /image ]]"), a marker in the middle of a sentence or the block on one line ("Here. [[image a.png
 * generate]] a fox [[/image]] Done.") and bold, italic or code marks around a marker ("**[[image a.png generate]]**", a
 * code fence around the block) become the block on its own lines; the words around it stay the utterance.
 */
export function normalizeImageBlocks(content: string): string {
    let text = content
        .replace(/［［([^］\n]*)］］/gu, (whole, inner: string) => (/^\s*\/?\s*image\b/iu.test(inner) ? `[[${inner}]]` : whole))
        .replace(/\[\[\s*\/\s*image\s*\]\]/giu, IMAGE_CLOSE)
        .replace(/\[\[\s*image\s+([^\]\n]*?)\s*\]\]/giu, (_whole, header: string) => `${IMAGE_OPEN}${header.trim()}]]`);
    if (!text.includes(IMAGE_OPEN) && !text.includes(IMAGE_CLOSE)) return content;
    // each marker on a line of its own (a line break added only where something else shares its line)
    const markers = /(\[\[image [^\]\n]*\]\]|\[\[\/image\]\])/gu;
    text = text.replace(/[ \t]*(\[\[image [^\]\n]*\]\]|\[\[\/image\]\])[ \t]*/gu, "$1")
        .replace(/([^\n])(?=\[\[image [^\]\n]*\]\]|\[\[\/image\]\])/gu, "$1\n")
        .replace(markers, (found: string, _m: string, offset: number, whole: string) => (offset + found.length < whole.length && whole[offset + found.length] !== "\n" ? `${found}\n` : found));
    const lines = text.split("\n");
    const marker = (line: string | undefined) => line !== undefined && (line.trim().startsWith(IMAGE_OPEN) || line.trim() === IMAGE_CLOSE);
    // a decoration line next to a marker goes with it
    return lines.filter((line, i) => !(DECORATION_LINE.test(line.trim()) && (marker(lines[i - 1]) || marker(lines[i + 1])))).join("\n");
}

/** v0.8.19.85: what the opening line of a block says: its name, and whether it generates (with the face; v0.8.22.64: by the image model chosen) or creates or edits. */
type ImageHeader = { name: string; generating: boolean; face: boolean; model: string | null; references: string[]; create: ImageBlock["create"] };

/**
 * v0.8.19.85: reads the opening line of a block (`[[image name.png]]`, `… WIDTHxHEIGHT [COLOR]`, `… generate`, `… generate face`).
 * v0.8.19.84: `generate` read in any case, as `face` is (a model may write `Generate`; it was then a bad header and no picture).
 */
function readImageHeader(trimmed: string): ImageHeader {
    if (!trimmed.endsWith("]]")) throw new Error(`the image line is not closed with "]]": ${trimmed.slice(0, 80)}`);
    const header = trimmed.slice(IMAGE_OPEN.length, -2).trim().split(/\s+/u);
    const name = header[0] ?? "";
    if (!validImageName(name)) throw new Error(`not a usable image name: ${name || "(none)"} (a plain name ending in .png)`);
    const generating = header.length >= 2 && header[1]!.toLowerCase() === GENERATE_WORD;
    if (generating) return generationHeader(name, header.slice(2));
    return { name, generating: false, face: false, model: null, references: [], create: header.length > 1 ? newImageOf(header, trimmed) : null };
}
/**
 * v0.8.22.64 (a Character chooses among its image models): the words after `generate`: `face` (v0.8.19.73; read in any case),
 * then the image model chosen. v0.8.22.66 (the request: the Character's pictures were no longer posted, with no error): all the words
 * after them are the image model chosen, as written (its ID, or its name with spaces, perhaps with its size): 0.8.22.64 read one
 * word only and refused the line for more, which dropped every picture of the utterance. chat.ts finds the model (imageModelNamed).
 * T159: a word that is an image name (`name.png`) is an image of this chat given to the image model to draw from; the
 * other words are the image model chosen.
 */
function generationHeader(name: string, words: readonly string[]): ImageHeader {
    const face = words[0]?.toLowerCase() === FACE_WORD;
    const rest = face ? words.slice(1) : words;
    const named = rest.filter((word) => !validImageName(word)).join(" ");
    return { name, generating: true, face, model: named || null, references: rest.filter(validImageName), create: null };
}
/** v0.8.22.66: a name as it is compared: its letters and digits in lower case, everything else one space. */
const nameKey = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/**
 * v0.8.22.66: the image model of `chain` a generating line named (`named`, as written after `generate`): by its ID as written, its
 * ID or its name without regard to capitals and marks (quotes, brackets, hyphens), its ID as the first word, then its name inside
 * the words (a size written after it); null when none of them is it. The first of the chain that fits each try in turn.
 */
export function imageModelNamed<T extends { id: string; label: string }>(chain: readonly T[], named: string): T | null {
    const key = nameKey(named), first = nameKey(named.split(/\s+/u)[0] ?? "");
    const tries: Array<(entry: T) => boolean> = [
        (entry) => entry.id === named,
        (entry) => nameKey(entry.id) === key || nameKey(entry.label) === key,
        (entry) => nameKey(entry.id) === first,
        (entry) => nameKey(entry.label) !== "" && ` ${key} `.includes(` ${nameKey(entry.label)} `),
    ];
    for (const fits of tries) { const found = chain.find(fits); if (found) return found; }
    return null;
}

/** v0.8.19.85: the new picture of `[[image name.png WIDTHxHEIGHT [COLOR]]]` (white when no colour is given). */
function newImageOf(header: readonly string[], trimmed: string): NonNullable<ImageBlock["create"]> {
    const size = /^(\d{1,4})x(\d{1,4})$/u.exec(header[1]!);
    if (!size || header.length > 3) throw new Error(`the image line is "[[image name.png]]" or "[[image name.png WIDTHxHEIGHT [COLOR]]]": ${trimmed.slice(0, 80)}`);
    const width = Number(size[1]), height = Number(size[2]);
    if (width < 1 || height < 1 || width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE) throw new Error(`a new image is at most ${MAX_IMAGE_SIDE}×${MAX_IMAGE_SIDE}: ${header[1]}`);
    return { width, height, color: header[2] ? parseColor(header[2]) : [255, 255, 255, 255] };
}

/**
 * v0.8.18.3: the lines of the block opened at `open`: up to its closing line, or (left open) the first empty line, the next
 * block or the end. `last` is the line the reading goes on after (the closing line, or the line before what ends it).
 */
function imageBlockBody(lines: readonly string[], open: number): { body: string[]; last: number } {
    for (let j = open + 1; j < lines.length; j++) {
        const line = lines[j]!.trim();
        if (line === IMAGE_CLOSE) return { body: lines.slice(open + 1, j), last: j };
        if (line.startsWith(IMAGE_OPEN)) break;
    }
    let j = open + 1;
    while (j < lines.length && lines[j]!.trim() && !lines[j]!.trim().startsWith(IMAGE_OPEN)) j++;
    return { body: lines.slice(open + 1, j), last: j - 1 };
}

/**
 * v0.8.19.85: adds a block; a name appears once in an utterance, except (v0.8.15.171) a block editing a picture generated
 * earlier in the same utterance (generate, then crop…).
 */
function addImageBlock(blocks: ImageBlock[], block: ImageBlock): void {
    const earlier = blocks.find((item) => item.name.toLowerCase() === block.name.toLowerCase());
    const editsGenerated = Boolean(earlier?.generate) && !block.generate && !block.create;
    if (earlier && !editsGenerated) throw new Error(`${block.name} appears twice in one utterance`);
    blocks.push(block);
    if (blocks.length > MAX_BLOCKS) throw new Error(`at most ${MAX_BLOCKS} images in one utterance`);
}

/** v0.8.19.85: the block a header and its lines make: the prompt to generate from (v0.8.15.171), or the operations. */
/** v0.8.22.64: `{ model }` of the image model a generating line chose, else nothing. */
const chosenModel = (model: string | null): { model?: string } => (model ? { model } : {});
/** T159: `{ references }` of the images of this chat a generating line named, else nothing. */
const namedReferences = (references: readonly string[]): { references?: string[] } => (references.length ? { references: [...references] } : {});
function imageBlockOf(head: ImageHeader, body: readonly string[]): ImageBlock {
    if (head.generating) {
        const prompt = body.join("\n").trim();
        if (!prompt) throw new Error(`the block of ${head.name} has no prompt to generate from`);
        return { name: head.name, create: null, generate: { prompt, ...(head.face ? { face: true as const } : {}), ...chosenModel(head.model) /* v0.8.22.64 */, ...namedReferences(head.references) /* T159 */ }, operations: [] };
    }
    const operations = body.map((op) => op.trim()).filter(Boolean);
    if (operations.length > MAX_OPERATIONS) throw new Error(`the block of ${head.name} has ${operations.length} operations; at most ${MAX_OPERATIONS} in one utterance (continue in the next)`);
    return { name: head.name, create: head.create, generate: null, operations };
}

/**
 * Splits an utterance into the text to say and its image blocks. A malformed block (a bad header, too many blocks or
 * operations) is an error: the caller reports it; the utterance is not changed in silence.
 * v0.8.18.3: read after normalizeImageBlocks; a block left open is its lines up to the first empty line (or the end):
 * what follows that empty line is the utterance again.
 * v0.8.19.85: the header, the block's lines and the block are read by their own functions (complexity 33 to under 20).
 */
export function splitImageBlocks(content: string): { text: string; blocks: ImageBlock[] } {
    const blocks: ImageBlock[] = [];
    const lines = normalizeImageBlocks(content).split("\n");
    const kept: string[] = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!;
        const trimmed = line.trim();
        if (!trimmed.startsWith(IMAGE_OPEN)) {
            if (trimmed === IMAGE_CLOSE) throw new Error(`"${IMAGE_CLOSE}" without an opening "[[image name.png]]" line.`);
            kept.push(line);
            continue;
        }
        const head = readImageHeader(trimmed);
        const { body, last } = imageBlockBody(lines, i);
        i = last;
        addImageBlock(blocks, imageBlockOf(head, body));
    }
    return { text: kept.join("\n").replace(/\n{3,}/gu, "\n\n").trim(), blocks };
}

export function blankImage(width: number, height: number, color: Rgba): RgbaImage {
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = color[0]; data[i + 1] = color[1]; data[i + 2] = color[2]; data[i + 3] = color[3]; }
    return { width, height, data };
}

/**
 * v0.8.19.52 (an attached image did not come across): scales an image down to width × height by the area
 * average: each new pixel is the mean of every source pixel it covers (a pixel cut by its edge counts by the part inside),
 * so nothing is skipped. Colours are weighted by their alpha (a transparent pixel adds no colour at the edge of a shape).
 * Row by row: a source row is resampled across at most twice, and only two rows of numbers are held. Enlarging (either
 * side larger than the source) is left to resize (bilinear).
 */
export function downscaleArea(image: RgbaImage, width: number, height: number): RgbaImage {
    if (width > image.width || height > image.height) return resize(image, width, height);
    if (width === image.width && height === image.height) return { width, height, data: new Uint8Array(image.data) };
    const spans = (from: number, to: number) => {
        const scale = from / to;
        return Array.from({ length: to }, (_unused, index) => {
            const a = index * scale, b = Math.min(from, (index + 1) * scale);
            const start = Math.floor(a), end = Math.min(from, Math.ceil(b));
            const weights = new Float64Array(end - start);
            for (let i = start; i < end; i++) weights[i - start] = Math.min(b, i + 1) - Math.max(a, i);
            return { start, weights };
        });
    };
    const across = spans(image.width, width), down = spans(image.height, height);
    const data = image.data, out = new Uint8Array(width * height * 4);
    const row = new Float64Array(width * 4), sum = new Float64Array(width * 4);
    let rowOf = -1;
    const resample = (y: number) => {
        if (rowOf === y) return;
        rowOf = y;
        const base = y * image.width * 4;
        for (let x = 0; x < width; x++) {
            const { start, weights } = across[x]!;
            let r = 0, g = 0, b = 0, a = 0, total = 0;
            for (let k = 0; k < weights.length; k++) {
                const p = base + (start + k) * 4, w = weights[k]!, alpha = data[p + 3]! * w;
                r += data[p]! * alpha; g += data[p + 1]! * alpha; b += data[p + 2]! * alpha; a += alpha; total += w;
            }
            const o = x * 4;
            row[o] = r / total; row[o + 1] = g / total; row[o + 2] = b / total; row[o + 3] = a / total;
        }
    };
    for (let y = 0; y < height; y++) {
        const { start, weights } = down[y]!;
        sum.fill(0);
        let total = 0;
        for (let k = 0; k < weights.length; k++) {
            resample(start + k);
            const w = weights[k]!;
            for (let i = 0; i < sum.length; i++) sum[i] += row[i]! * w;
            total += w;
        }
        for (let x = 0; x < width; x++) {
            const i = x * 4, o = (y * width + x) * 4, alpha = sum[i + 3]!;
            out[o + 3] = Math.round(alpha / total);
            for (let c = 0; c < 3; c++) out[o + c] = alpha > 0 ? Math.min(255, Math.round(sum[i + c]! / alpha)) : 0;
        }
    }
    return { width, height, data: out };
}

export function resize(image: RgbaImage, width: number, height: number): RgbaImage {
    const out = new Uint8Array(width * height * 4);
    const sx = image.width / width, sy = image.height / height;
    for (let y = 0; y < height; y++) {
        const fy = Math.min(image.height - 1, (y + 0.5) * sy - 0.5), y0 = Math.max(0, Math.floor(fy)), y1 = Math.min(image.height - 1, y0 + 1), wy = fy - y0;
        for (let x = 0; x < width; x++) {
            const fx = Math.min(image.width - 1, (x + 0.5) * sx - 0.5), x0 = Math.max(0, Math.floor(fx)), x1 = Math.min(image.width - 1, x0 + 1), wx = fx - x0;
            const o = (y * width + x) * 4;
            for (let c = 0; c < 4; c++) {
                const p00 = image.data[(y0 * image.width + x0) * 4 + c]!, p10 = image.data[(y0 * image.width + x1) * 4 + c]!;
                const p01 = image.data[(y1 * image.width + x0) * 4 + c]!, p11 = image.data[(y1 * image.width + x1) * 4 + c]!;
                out[o + c] = Math.round((p00 * (1 - wx) + p10 * wx) * (1 - wy) + (p01 * (1 - wx) + p11 * wx) * wy);
            }
        }
    }
    return { width, height, data: out };
}

function crop(image: RgbaImage, x: number, y: number, w: number, h: number): RgbaImage {
    if (w < 1 || h < 1 || x < 0 || y < 0 || x + w > image.width || y + h > image.height) throw new Error(`crop ${x} ${y} ${w} ${h} is outside the image (${image.width}×${image.height})`);
    const out = new Uint8Array(w * h * 4);
    for (let row = 0; row < h; row++) out.set(image.data.subarray(((y + row) * image.width + x) * 4, ((y + row) * image.width + x + w) * 4), row * w * 4);
    return { width: w, height: h, data: out };
}

function rotate(image: RgbaImage, degrees: number): RgbaImage {
    const { width, height, data } = image;
    if (degrees === 180) {
        const out = new Uint8Array(data.length);
        for (let i = 0, n = width * height; i < n; i++) out.set(data.subarray(i * 4, i * 4 + 4), (n - 1 - i) * 4);
        return { width, height, data: out };
    }
    const out = new Uint8Array(data.length);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const [nx, ny] = degrees === 90 ? [height - 1 - y, x] : [y, width - 1 - x];
        out.set(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4), (ny * height + nx) * 4);
    }
    return { width: height, height: width, data: out };
}

function flip(image: RgbaImage, horizontal: boolean): RgbaImage {
    const { width, height, data } = image;
    const out = new Uint8Array(data.length);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const [nx, ny] = horizontal ? [width - 1 - x, y] : [x, height - 1 - y];
        out.set(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4), (ny * width + nx) * 4);
    }
    return { width, height, data: out };
}

function adjust(image: RgbaImage, map: (v: number) => number): RgbaImage {
    const table = new Uint8Array(256);
    for (let v = 0; v < 256; v++) table[v] = Math.max(0, Math.min(255, Math.round(map(v))));
    const out = new Uint8Array(image.data);
    for (let i = 0; i < out.length; i += 4) { out[i] = table[out[i]!]!; out[i + 1] = table[out[i + 1]!]!; out[i + 2] = table[out[i + 2]!]!; }
    return { width: image.width, height: image.height, data: out };
}

function grayscale(image: RgbaImage): RgbaImage {
    const out = new Uint8Array(image.data);
    for (let i = 0; i < out.length; i += 4) { const v = Math.round(0.299 * out[i]! + 0.587 * out[i + 1]! + 0.114 * out[i + 2]!); out[i] = v; out[i + 1] = v; out[i + 2] = v; }
    return { width: image.width, height: image.height, data: out };
}

/** Paints a colour over a pixel (source-over with the colour's alpha). */
function blend(data: Uint8Array, o: number, color: Rgba): void {
    const a = color[3] / 255;
    if (a >= 1) { data[o] = color[0]; data[o + 1] = color[1]; data[o + 2] = color[2]; data[o + 3] = 255; return; }
    if (a <= 0) return;
    const da = data[o + 3]! / 255, outA = a + da * (1 - a);
    for (let c = 0; c < 3; c++) data[o + c] = outA ? Math.round((color[c]! * a + data[o + c]! * da * (1 - a)) / outA) : 0;
    data[o + 3] = Math.round(outA * 255);
}

function paintRect(image: RgbaImage, x: number, y: number, w: number, h: number, color: Rgba): void {
    const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(image.width, x + w), y1 = Math.min(image.height, y + h);
    for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) blend(image.data, (py * image.width + px) * 4, color);
}

function paintDisc(image: RgbaImage, cx: number, cy: number, r: number, color: Rgba, inner = -1): void {
    const r2 = r * r, i2 = inner < 0 ? -1 : inner * inner; // inner < 0: a full disc
    for (let py = Math.max(0, Math.floor(cy - r)); py <= Math.min(image.height - 1, Math.ceil(cy + r)); py++) {
        for (let px = Math.max(0, Math.floor(cx - r)); px <= Math.min(image.width - 1, Math.ceil(cx + r)); px++) {
            const d2 = (px - cx) ** 2 + (py - cy) ** 2;
            if (d2 <= r2 && d2 > i2) blend(image.data, (py * image.width + px) * 4, color);
        }
    }
}

function paintLine(image: RgbaImage, x1: number, y1: number, x2: number, y2: number, color: Rgba, width: number): void {
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
    const half = (width - 1) / 2;
    for (let s = 0; s <= steps; s++) {
        const px = Math.round(x1 + (x2 - x1) * s / steps), py = Math.round(y1 + (y2 - y1) * s / steps);
        if (width <= 1) { if (px >= 0 && py >= 0 && px < image.width && py < image.height) blend(image.data, (py * image.width + px) * 4, color); }
        else paintDisc(image, px, py, half);
    }
    function paintDisc(target: RgbaImage, cx: number, cy: number, r: number): void {
        for (let py = Math.max(0, Math.floor(cy - r)); py <= Math.min(target.height - 1, Math.ceil(cy + r)); py++) {
            for (let qx = Math.max(0, Math.floor(cx - r)); qx <= Math.min(target.width - 1, Math.ceil(cx + r)); qx++) {
                if ((qx - cx) ** 2 + (py - cy) ** 2 <= r * r + 0.25) blend(target.data, (py * target.width + qx) * 4, color);
            }
        }
    }
}

function int(token: string | undefined, what: string, min = -100000, max = 100000): number {
    if (token === undefined || !/^-?\d{1,6}$/u.test(token)) throw new Error(`${what} must be a whole number${token === undefined ? " (missing)" : `: ${token}`}`);
    const value = Number(token);
    if (value < min || value > max) throw new Error(`${what} must be between ${min} and ${max}: ${token}`);
    return value;
}

type OperationRun = (image: RgbaImage, args: string[]) => RgbaImage;
/** A copy of the image to paint on (operations never change the given one in place). */
const paintable = (image: RgbaImage): RgbaImage => ({ ...image, data: new Uint8Array(image.data) });
/** A line's width (WIDTH, 1 when it is not given). */
const widthOf = (token: string | undefined): number => (token === undefined ? 1 : int(token, "WIDTH", 1, 200));

function resizeOperation(image: RgbaImage, args: string[]): RgbaImage {
    let w = args[0] === "auto" ? NaN : int(args[0], "W", 1, MAX_IMAGE_SIDE), h = args[1] === "auto" ? NaN : int(args[1], "H", 1, MAX_IMAGE_SIDE);
    if (Number.isNaN(w) && Number.isNaN(h)) throw new Error("resize: one of W and H must be a number");
    if (Number.isNaN(w)) w = Math.max(1, Math.round(image.width * h / image.height));
    if (Number.isNaN(h)) h = Math.max(1, Math.round(image.height * w / image.width));
    if (w > MAX_IMAGE_SIDE || h > MAX_IMAGE_SIDE) throw new Error(`resize: at most ${MAX_IMAGE_SIDE}×${MAX_IMAGE_SIDE}`);
    return resize(image, w, h);
}
function rotateOperation(image: RgbaImage, args: string[]): RgbaImage {
    const d = int(args[0], "degrees");
    if (![90, 180, 270].includes(d)) throw new Error("rotate: 90, 180 or 270");
    return rotate(image, d);
}
function flipOperation(image: RgbaImage, args: string[]): RgbaImage {
    const dir = args[0]!.toLowerCase();
    if (dir !== "horizontal" && dir !== "vertical") throw new Error("flip: horizontal or vertical");
    return flip(image, dir === "horizontal");
}
function contrastOperation(image: RgbaImage, args: string[]): RgbaImage {
    const n = int(args[0], "N", -100, 100);
    const f = (259 * (n + 255)) / (255 * (259 - n));
    return adjust(image, (v) => f * (v - 128) + 128);
}
function frameOperation(image: RgbaImage, args: string[]): RgbaImage {
    const out = paintable(image);
    const x = int(args[0], "X"), y = int(args[1], "Y"), w = int(args[2], "W", 1), h = int(args[3], "H", 1), color = parseColor(args[4]!), t = widthOf(args[5]);
    paintRect(out, x, y, w, t, color); paintRect(out, x, y + h - t, w, t, color); paintRect(out, x, y + t, t, h - 2 * t, color); paintRect(out, x + w - t, y + t, t, h - 2 * t, color);
    return out;
}
function ringOperation(image: RgbaImage, args: string[]): RgbaImage {
    const out = paintable(image);
    const r = int(args[2], "R", 1), t = widthOf(args[4]);
    paintDisc(out, int(args[0], "CX"), int(args[1], "CY"), r, parseColor(args[3]!), Math.max(0, r - t));
    return out;
}
function pixelOperation(image: RgbaImage, args: string[]): RgbaImage {
    const out = paintable(image);
    const x = int(args[0], "X"), y = int(args[1], "Y");
    if (x >= 0 && y >= 0 && x < out.width && y < out.height) blend(out.data, (y * out.width + x) * 4, parseColor(args[2]!));
    return out;
}
function paintedWith(image: RgbaImage, paint: (out: RgbaImage) => void): RgbaImage { const out = paintable(image); paint(out); return out; }

/**
 * Each operation (its name in lower case): the values it needs at least, and how it runs. v0.8.22.110.1 (T54): applyOperation
 * was one switch (36); the shape, the tone and the painting are each their own function here.
 */
const OPERATION_RUNS: ReadonlyMap<string, { count: number; run: OperationRun }> = new Map<string, { count: number; run: OperationRun }>([
    // the shape
    ["crop", { count: 4, run: (image, args) => crop(image, int(args[0], "X", 0), int(args[1], "Y", 0), int(args[2], "W", 1), int(args[3], "H", 1)) }],
    ["resize", { count: 2, run: resizeOperation }],
    ["rotate", { count: 1, run: rotateOperation }],
    ["flip", { count: 1, run: flipOperation }],
    // the tone
    ["brightness", { count: 1, run: (image, args) => { const n = int(args[0], "N", -100, 100); return adjust(image, (v) => v + n * 2.55); } }],
    ["contrast", { count: 1, run: contrastOperation }],
    ["grayscale", { count: 0, run: (image) => grayscale(image) }],
    ["invert", { count: 0, run: (image) => adjust(image, (v) => 255 - v) }],
    // the painting
    ["fill", { count: 1, run: (image, args) => paintedWith(image, (out) => paintRect(out, 0, 0, out.width, out.height, parseColor(args[0]!))) }],
    ["rect", { count: 5, run: (image, args) => paintedWith(image, (out) => paintRect(out, int(args[0], "X"), int(args[1], "Y"), int(args[2], "W", 1), int(args[3], "H", 1), parseColor(args[4]!))) }],
    ["frame", { count: 5, run: frameOperation }],
    ["line", { count: 5, run: (image, args) => paintedWith(image, (out) => paintLine(out, int(args[0], "X1"), int(args[1], "Y1"), int(args[2], "X2"), int(args[3], "Y2"), parseColor(args[4]!), widthOf(args[5]))) }],
    ["circle", { count: 4, run: (image, args) => paintedWith(image, (out) => paintDisc(out, int(args[0], "CX"), int(args[1], "CY"), int(args[2], "R", 0), parseColor(args[3]!))) }],
    ["ring", { count: 4, run: ringOperation }],
    ["pixel", { count: 3, run: pixelOperation }],
]);

/** Runs one operation line; returns the new image (operations never change the given one in place). */
export function applyOperation(image: RgbaImage, line: string): RgbaImage {
    const [op, ...args] = line.trim().split(/\s+/u);
    const operation = OPERATION_RUNS.get(op?.toLowerCase() ?? "");
    if (!operation) throw new Error(`unknown operation: ${op ?? "(empty)"} (${OPERATIONS.map((item) => item.split(" ")[0]).join(", ")})`);
    if (args.length < operation.count) throw new Error(`${op} needs ${operation.count} values: ${line}`);
    return operation.run(image, args);
}

/** Runs a block's operations on its source (a new blank image or the existing one at its own size; v0.8.19.77: no longer scaled down first). */
export function runImageBlock(block: ImageBlock, source: RgbaImage | null): RgbaImage {
    let image = block.create ? blankImage(block.create.width, block.create.height, block.create.color) : source;
    if (!image) throw new Error(`${block.name}: there is no image of that name to edit (to make a new one, write its size: [[image ${block.name} 640x480]])`);
    for (const [index, line] of block.operations.entries()) {
        try { image = applyOperation(image, line); }
        catch (error) { throw new Error(`${block.name}, line ${index + 1} "${line}": ${error instanceof Error ? error.message : String(error)}`); }
    }
    return image;
}

/**
 * v0.8.17.6 (a Character said it could not refer to the description it wrote for its last picture; the utterance is
 * kept without its blocks, so the description was nowhere): what the Character remembers of a picture it made, as the text of the
 * remembered attachment (content.txt): its size, then the description given to its image model or the operations it ran.
 */
export function imageWorkText(block: ImageBlock, image: { width: number; height: number }, modelLabel: string | null = null, earlier: string | null = null): string {
    const size = `[PNG image, ${image.width}×${image.height} pixels]`;
    if (block.generate) return `${size}\nGenerated by the image model ${modelLabel ?? "(unknown)"}${referencesWorkText(block.generate.references)} from this description:\n${block.generate.prompt}`;
    const how = block.create ? `Drawn on a new ${block.create.width}x${block.create.height} image` : "Edited from the earlier image of this name";
    const work = `${size}\n${how}${block.operations.length ? ` with these operations:\n${block.operations.join("\n")}` : " (no operations)"}`;
    if (block.create || !earlier) return work;
    // an edit keeps how the earlier image was made (its description), bounded so that a chain of edits does not grow without end
    const kept = Array.from(earlier);
    return `${work}\nThe earlier image:\n${kept.length > OWN_PICTURE_TEXT_MAX ? `${kept.slice(0, OWN_PICTURE_TEXT_MAX).join("")}\n(cut here)` : earlier}`;
}
/** T159: how the images of the chat given to the image model are remembered with the picture. */
function referencesWorkText(references: readonly string[] | undefined): string {
    return references?.length ? `, given ${references.join(", ")} of this chat to draw from,` : "";
}
/** v0.8.17.6: the longest part of one remembered picture's text shown to the speaking model (the rest is cut, and said to be). */
export const OWN_PICTURE_TEXT_MAX = 2000;
/** v0.8.17.6: the speaking model is shown how it made its own pictures in this chat (newest first), so it can refer to them and make them again. */
export function ownPicturesPromptLines(pictures: ReadonlyArray<{ name: string; text: string }>): string[] {
    if (pictures.length === 0) return [];
    return [
        "# Your pictures in this chat (how you made them; newest first)",
        ...pictures.map(({ name, text }) => {
            const cut = Array.from(text);
            const shown = cut.length > OWN_PICTURE_TEXT_MAX ? `${cut.slice(0, OWN_PICTURE_TEXT_MAX).join("")}\n(cut here)` : text;
            return `## ${name}\n${shown}`;
        }),
    ];
}

/** What the speaking model is told it can do with images (Akane Chat chats only; a venue has no such block). */
/** v0.8.19.85: said to a Character with no usable image model (none of its image models has a key or a server). */
export const NO_IMAGE_MODEL_LINE = "You have no image model you can use now, so you cannot make a picture or a photograph from a description here (you can still draw and edit with the operations below). Others in this chat may post pictures their image models made; do not say that you made, attached or posted such a picture yourself.";

/** v0.8.19.105 (S68-06): the same text every turn (it follows the base system prompt); the images of the chat are named with the turn (imagesInChatPromptLine). */
/**
 * v0.8.19.116 (anime image models that read Danbooru tags): how the Character's image model reads the description of a
 * picture (models-file.ts promptStyle); nothing for a model that reads plain sentences (every model before).
 */
export function imagePromptStyleLines(generation: { promptStyle?: string } | null): string[] {
    return styleLines(generation?.promptStyle, "Your image model");
}
/** v0.8.22.64: the lines of a prompt style, said of `who` (the Character's image model, or the ones of its list marked with that style). */
function styleLines(style: string | undefined, who: string): string[] {
    if (style === "danbooru-tags") return [`${who} reads English Danbooru-style tags best, not sentences: write the description in the block as tags separated by commas (lowercase, spaces instead of underscores), beginning with masterpiece, best quality, then the number of people (1girl, 2boys, no humans ...), who they are, then the details (hair, eyes, clothes, pose, expression, the place, the light), e.g. masterpiece, best quality, 1girl, solo, long hair, red eyes, school uniform, smile, cherry blossoms, sunset.`];
    if (style === "tags-and-text") return [`${who} reads English Danbooru-style tags and plain English sentences: write the description in the block beginning with masterpiece, best quality, then tags separated by commas (lowercase, spaces instead of underscores: the number of people such as 1girl, who they are, the details), and add a sentence or two about the scene when it helps.`];
    return [];
}
/** v0.8.22.64: an image model of the Character's list to choose among (its comment: what the USER wrote of when to use it). */
export type ImageChoice = { id: string; label: string; size: string; promptStyle?: string; comment?: string };
/** v0.8.22.64: the mark of a prompt style in the list of image models (none for plain sentences). */
const STYLE_MARKS: Readonly<Record<string, string>> = { "danbooru-tags": "tags", "tags-and-text": "tags and sentences" };
/**
 * v0.8.22.64 (a Character chooses among the image models of its AI model, its image model and image fallbacks, by what the
 * USER wrote of each, else by the name): the list of them, said as facts and a choice it has, not as an order (R09) (two or
 * more; with one there is nothing to choose), in the order
 * they are tried, the first the one named above. Each with its ID, its name and size, the mark of how it reads a description
 * (the lines of each mark follow), and what is written of it, as an untrusted line (prompt-trust.ts promptField).
 */
export function imageChoiceLines(choices: readonly ImageChoice[] | undefined): string[] {
    if (!choices || choices.length < 2) return [];
    const marks = [...new Set(choices.map((choice) => choice.promptStyle).filter((style): style is string => Boolean(style && STYLE_MARKS[style])))];
    return [
        `You have ${choices.length} image models, listed below in the order they are tried (the first is the one named above), each with what the USER wrote of when to use it ("for: …") or that nothing is written. A picture can be drawn by any of them: its ID (or its name) written after \`${GENERATE_WORD}\` on the first line names it (\`[[image name.png ${GENERATE_WORD} ID]]\`; \`[[image name.png ${GENERATE_WORD} ${FACE_WORD} ID]]\` when you draw yourself). Without an ID the first one draws; when the one named cannot draw, the others are tried in this order.`,
        ...choices.map(imageChoiceLine),
        ...marks.flatMap((style) => styleLines(style, `An image model marked "${STYLE_MARKS[style]}"`)),
    ];
}
/** v0.8.22.64: one image model of the list (`- ID: name, size [mark]; for: comment`). */
function imageChoiceLine(choice: ImageChoice): string {
    const mark = choice.promptStyle && STYLE_MARKS[choice.promptStyle] ? ` [${STYLE_MARKS[choice.promptStyle]}]` : "";
    const use = choice.comment ? `for: ${promptField(choice.comment, IMAGE_MODEL_COMMENT_MAX)}` : "nothing written";
    return `- ${promptField(choice.id)}: ${promptField(choice.label)}, ${choice.size}${mark}; ${use}`;
}

/** v0.8.20.2: how the image model takes the face (face-use.ts faceUseSentence), else the general words of v0.8.19.73. */
function faceTaking(generation: { face?: string }): string {
    return generation.face ? `is then given to the image model. ${generation.face}` : "is then given to the image model as a reference so that it draws you as you look.";
}
export function imageEditingPromptLines(generation: { label: string; size: string; seconds: number; promptStyle?: string; face?: string } | null = null, choices?: readonly ImageChoice[]): string[] {
    return [
        "# Images (PNG)",
        // v0.8.15.171: a picture by the Character's image model, when its card names one.
        // v0.8.15.176 (a local LLM could say it had drawn and handed over a picture without writing the block): said as what
        // can be done, pictures and photographs alike, with one example to copy — not as an order.
        // v0.8.18.3 (local LLMs could draw only when told to write these lines with nothing else mixed in and the same line
        // breaks): the form is said once, here: three lines, each on its own, nothing else on them, the line breaks as shown.
        // v0.8.19.73 (the Character draws itself from its face, the picture it is shown as in the chat; given when it wants to): `generate face`.
        // v0.8.19.85 (1A; in a group chat a Character with no usable image model answered as if it had drawn,
        // like the others who had): without one, it is told that it cannot make such a picture here.
        ...(generation ? [`You can also make a picture or a photograph from a description with your image model (${generation.label}, ${generation.size}): a picture appears when you write \`[[image name.png generate]]\`, the description of the picture on the following lines (what is in it, the style, the light; be concrete), then \`[[/image]]\` — all in your utterance. These are lines of their own: the first line is only \`[[image name.png generate]]\`, then the description, then a line that is only \`[[/image]]\`, with the line breaks exactly as shown and nothing else on the two marker lines (no other words, quotation marks, bold or other marks, no code block); your other sentences go on lines before or after them; exactly like this:\n[[image sunset.png generate]]\nA photograph of a quiet harbour at sunset, small fishing boats, warm orange light on the water, soft focus.\n[[/image]]\nThe picture exists only when such a block is in your utterance (a sentence saying you made one does not make it). It takes up to ${generation.seconds} seconds and is attached as that file; the picture carries a note that an image model made it. A later block \`[[image name.png]]\` in the same utterance, or in a later one, edits it with the operations below. To draw yourself (your expression, or you in a photograph or an illustration: a souvenir photograph of a season or a trip, an illustration for a story), write \`[[image name.png ${GENERATE_WORD} ${FACE_WORD}]]\` as the first line instead: your own face, the picture you are shown as in this chat, ${faceTaking(generation)} Describe the scene, your expression, pose and clothes as usual. Without \`${FACE_WORD}\` nothing of your looks is given, so write it only when you are in the picture. To draw from images of this chat (a photograph or a picture the USER gave you, or one you made; they are named under "Images in this chat now"), write their names after \`${GENERATE_WORD}\` on the first line, after \`${FACE_WORD}\` if you write it: \`[[image name.png ${GENERATE_WORD} photo.png]]\`. They are given to the image model as references (with some image models, the first one is the picture it starts from), ${MAX_REFERENCE_IMAGES} images at most with your face; describe what to make of them as usual.`] : [NO_IMAGE_MODEL_LINE]),
        ...imagePromptStyleLines(generation), // v0.8.19.116
        ...imageChoiceLines(choices), // v0.8.22.64: the image models to choose among
        `You can draw and edit PNG images yourself, in your utterance. Write a block on its own lines (the marker lines with nothing else on them): \`[[image name.png]]\` to edit the newest image of that name in this chat (they are named under "Images in this chat now", with this turn), or \`[[image name.png WIDTHxHEIGHT [COLOR]]]\` for a new one (white unless a colour is given); then one operation per line; then \`[[/image]]\`. The result is attached to your message as that file; the block is not shown. Naming the same file again later edits the result, so you can build a drawing up over several utterances.`,
        `Operations: ${OPERATIONS.join("; ")}. Coordinates are pixels from the top-left; COLOR is #rrggbb, #rrggbbaa or a name (white, black, red, green, blue, yellow, orange, purple, gray, pink, brown, cyan, magenta, transparent). A new image and a resize are at most ${MAX_IMAGE_SIDE}×${MAX_IMAGE_SIDE} pixels; an existing image is edited at its own size. ${MAX_OPERATIONS} operations per block, ${MAX_BLOCKS} blocks per utterance. No text can be drawn yet.`,
        "Your utterance still needs a sentence outside the blocks (say what you drew or changed). An image you cannot see is edited blind: say so rather than pretending.",
    ];
}

/**
 * T279: the pictures of its own card (an expression, a background, ...; character-card.ts cardPictures), given with the turn
 * when it has any: what they are called and what writing one's name in an image block does (said as what can be done: R09).
 */
export function cardPicturesPromptLine(pictures: ReadonlyArray<{ name: string; type: string }>): string {
    return `Pictures of your Character Card (yours; not in this chat until you show one): ${pictures.map((picture) => `${picture.name} (${picture.type})`).join(", ")}. When no image of this chat has that name, \`[[image ${pictures[0]?.name ?? "name.png"}]]\` with \`[[/image]]\` on the next line puts that picture into your utterance as it is; operations between the two lines edit it, and a picture you generate can name it to draw from.`;
}

/** v0.8.19.105 (S68-06): the images of this chat now (newest first, at most 8), given with the turn. */
export function imagesInChatPromptLine(existing: readonly string[]): string {
    return `Images in this chat now (newest first): ${existing.length ? existing.slice(0, 8).join(", ") : "none yet"}.`;
}

/**
 * v0.8.15.170: what is streamed to the screen while the Character types: the text outside image blocks. A block is
 * withheld from its "[[image " line to its "[[/image]]" line (what is shown is the utterance; the block is work).
 * Text that may be the start of a block ("[[", "[[ima") is held back until it is known either way.
 */
export class BlockStreamFilter {
    private pending = "";
    private inBlock = false;
    /** 0.9.7 (T212): the markers of the block withheld (an image block, or a report of Yaori's errors: issue-report.ts). */
    private readonly open: string;
    private readonly close: string;
    constructor(open: string, close: string) { this.open = open; this.close = close; }
    feed(chunk: string): string {
        this.pending += chunk;
        let out = "";
        for (;;) {
            if (this.inBlock) {
                const end = this.pending.indexOf(this.close);
                if (end < 0) { this.pending = this.pending.slice(-this.close.length); return out; }
                this.pending = this.pending.slice(end + this.close.length).replace(/^\n/u, "");
                this.inBlock = false;
                continue;
            }
            const start = this.pending.indexOf(this.open);
            if (start >= 0) {
                out += this.pending.slice(0, start).replace(/\n$/u, "");
                this.pending = this.pending.slice(start);
                this.inBlock = true;
                continue;
            }
            // keep a tail that could still become the open marker
            let hold = 0;
            for (let n = Math.min(this.open.length - 1, this.pending.length); n > 0; n--) {
                if (this.open.startsWith(this.pending.slice(-n))) { hold = n; break; }
            }
            out += this.pending.slice(0, this.pending.length - hold);
            this.pending = this.pending.slice(this.pending.length - hold);
            return out;
        }
    }
    /** What is still held back at the end (text that never became a block). */
    flush(): string { const rest = this.inBlock ? "" : this.pending; this.pending = ""; this.inBlock = false; return rest; }
}
/** v0.8.15.170: an image block, from its "[[image " line to its "[[/image]]" line. */
export class ImageBlockStreamFilter extends BlockStreamFilter { constructor() { super(IMAGE_OPEN, IMAGE_CLOSE); } }

/**
 * The failure path: the blocks (closed or not) taken out of an utterance that could not be run, so the text is still said.
 * v0.8.18.3: read as splitImageBlocks reads them (normalizeImageBlocks; a block left open ends at the first empty line).
 */
export function stripImageBlocksLoosely(content: string): string {
    const lines = normalizeImageBlocks(content).split("\n");
    const kept: string[] = [];
    let inBlock = false, closes = false;
    for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i]!.trim();
        if (trimmed.startsWith(IMAGE_OPEN)) {
            inBlock = true;
            closes = false;
            for (let j = i + 1; j < lines.length && !lines[j]!.trim().startsWith(IMAGE_OPEN); j++) if (lines[j]!.trim() === IMAGE_CLOSE) { closes = true; break; }
            continue;
        }
        if (inBlock) {
            if (trimmed === IMAGE_CLOSE) { inBlock = false; continue; }
            if (closes || trimmed) continue;
            inBlock = false;
        }
        if (trimmed === IMAGE_CLOSE) continue;
        kept.push(lines[i]!);
    }
    return kept.join("\n").replace(/\n{3,}/gu, "\n\n").trim();
}
