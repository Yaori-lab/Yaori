// v0.8.19.8 (the prompt actually given to the image model, shown under (portrait) or beside (landscape) the picture at
// full size, to be copied): the text notes of a PNG (tEXt: Latin-1; iTXt: UTF-8, compressed or not), read in the browser.
// A picture an image model made in Yaori carries "AkaneChat Prompt" (the prompt as sent) and "AkaneChat Request" (JSON: the
// image model, the other fields sent, a prompt the model rewrote, the parameters the local image server used); an edit of it,
// "AkaneChat Edited" (image-generation.ts imageRequestTexts).

export const IMAGE_PROMPT_KEY = "AkaneChat Prompt";
export const IMAGE_REQUEST_KEY = "AkaneChat Request";
export const IMAGE_EDITED_KEY = "AkaneChat Edited";
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const MAX_NOTE_BYTES = 1024 * 1024;

async function inflate(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** keyword -> text of a PNG's tEXt and iTXt chunks (before the image data); {} for anything that is not a PNG. */
export async function pngNotes(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const notes = {};
    if (bytes.length < 8 || SIGNATURE.some((value, index) => bytes[index] !== value)) return notes;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const latin1 = new TextDecoder("latin1"), utf8 = new TextDecoder("utf-8");
    let offset = 8;
    while (offset + 8 <= bytes.length) {
        const length = view.getUint32(offset), type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
        const data = bytes.subarray(offset + 8, offset + 8 + length);
        if (data.length !== length || type === "IDAT" || type === "IEND") break;
        offset += 12 + length;
        if ((type !== "tEXt" && type !== "iTXt") || length > MAX_NOTE_BYTES) continue;
        const zero = data.indexOf(0);
        if (zero <= 0) continue;
        const keyword = latin1.decode(data.subarray(0, zero));
        try {
            if (type === "tEXt") notes[keyword] = latin1.decode(data.subarray(zero + 1));
            else {
                const compressed = data[zero + 1] === 1;
                const language = data.indexOf(0, zero + 3);
                const translated = language < 0 ? -1 : data.indexOf(0, language + 1);
                if (translated < 0) continue;
                const body = data.subarray(translated + 1);
                notes[keyword] = utf8.decode(compressed ? await inflate(body) : body);
            }
        } catch { /* a damaged note is not read */ }
    }
    return notes;
}

/** What was asked of the image model, from a PNG's notes; null when the picture carries none. */
export function imageRequestOf(notes) {
    const prompt = notes[IMAGE_PROMPT_KEY];
    if (typeof prompt !== "string") return null;
    let request = {};
    try { const parsed = JSON.parse(notes[IMAGE_REQUEST_KEY] ?? "{}"); if (parsed && typeof parsed === "object") request = parsed; } catch { /* only the prompt */ }
    return { prompt, request, edited: notes[IMAGE_EDITED_KEY] === "yes" };
}
