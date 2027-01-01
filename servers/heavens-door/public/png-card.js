// T279 (R13: one place): the PNG chunks and base64 of a Character Card in the browser, shared by [Export] (create/card-export.js),
// [Load a Character Card] (card-file.js) and the card reader (sillytavern-card.js).

export const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(bytes) { let crc = 0xffffffff; for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }

/** Keys that exist only in the V3 spec and are left out of a V2 card's data made from a V3 card (T338: Heaven's Door's one list, its server reads it too: src/character-card.ts). */
export const V3_ONLY_DATA_KEYS = ["assets", "nickname", "creator_notes_multilingual", "source", "group_only_greetings", "creation_date", "modification_date"];

/**
 * T338 (R13: one place for loading a card, reading one and [Export]): the object of a card's JSON that holds its texts: its `data`, or
 * the JSON itself (a V1 card has them at its top); what is not an object: null. Whether it is a card (its name) is the caller's to ask.
 */
export function cardDataOf(json) {
    return [json?.data, json].find((value) => Boolean(value) && typeof value === "object" && !Array.isArray(value)) ?? null;
}

/** Whether the bytes begin as a PNG. */
export function isPng(bytes) { return bytes.length >= 8 && PNG_SIGNATURE.every((value, index) => bytes[index] === value); }

/** The chunks of a PNG ({ type, data }) up to IEND, or null when it is not one (or ends early). */
export function pngChunks(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (!isPng(bytes)) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const chunks = [];
    for (let offset = 8; offset + 12 <= bytes.length;) {
        const length = view.getUint32(offset);
        if (offset + 12 + length > bytes.length) return null;
        const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
        chunks.push({ type, data: bytes.slice(offset + 8, offset + 8 + length) });
        offset += 12 + length;
        if (type === "IEND") return chunks;
    }
    return null;
}

/** A chunk's bytes: length, type, data, CRC. */
function chunkBytes(type, data) {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
}

/** The PNG of the signature and the chunks ({ type, data }) in their order. */
export function pngOf(chunks) {
    return concatBytes([new Uint8Array(PNG_SIGNATURE), ...chunks.map((chunk) => chunkBytes(chunk.type, chunk.data))]);
}

/** A tEXt chunk as { keyword (lower case), text }; one without a keyword: null. */
export function textOf(chunk) {
    const zero = chunk.data.indexOf(0);
    if (chunk.type !== "tEXt" || zero <= 0) return null;
    const latin1 = new TextDecoder("latin1");
    return { keyword: latin1.decode(chunk.data.subarray(0, zero)).toLowerCase(), text: latin1.decode(chunk.data.subarray(zero + 1)) };
}

/** A card's tEXt chunk: the keyword, then the JSON as base64. */
export function cardTextChunk(keyword, json) {
    return { type: "tEXt", data: Uint8Array.from(`${keyword}\0${utf8ToBase64(JSON.stringify(json))}`, (char) => char.charCodeAt(0) & 0xff) };
}

function concatBytes(parts) {
    const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0;
    for (const part of parts) { out.set(part, offset); offset += part.length; }
    return out;
}

export function bytesToBase64(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
}
export function base64ToBytes(text) {
    const binary = atob(String(text).trim());
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
}
function utf8ToBase64(text) { return bytesToBase64(new TextEncoder().encode(text)); }
export function base64ToUtf8(value) { return new TextDecoder("utf-8").decode(base64ToBytes(value)); }
