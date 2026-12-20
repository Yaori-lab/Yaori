// v0.8.18.5 (the Character Card's [Export] in "+ Add" too): the Character Card of a Character not made yet,
// written from what the dialog holds, in the browser. The picture is the one chosen (else the Character Card's, else the
// default picture); the card's data is the loaded card's (every field kept) with the dialog's name and profile, or a new
// SillyTavern card (chara_card_v2); the Yaori settings chosen (birth date, type, AI model) go into extensions.yaori,
// as a Character writes them, so that "+ Add" or Gold Experience reads them back. No ID is written (a new one is made).

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(bytes) { let crc = 0xffffffff; for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }

/** The chunks of a PNG ({ type, data }), or null when it is not one. */
export function pngChunks(buffer) {
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 8 || SIGNATURE.some((value, index) => bytes[index] !== value)) return null;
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

function chunkBytes(type, data) {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
}
const latin1 = (text) => Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);
function utf8ToBase64(text) {
    let binary = "";
    for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
    return btoa(binary);
}
function base64ToUtf8(value) {
    const binary = atob(value.trim());
    return new TextDecoder("utf-8").decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}
/** The card JSON of a PNG by its tEXt keyword ("ccv3" or "chara"), or null. */
function cardJson(chunks, keyword) {
    for (const chunk of chunks) {
        if (chunk.type !== "tEXt") continue;
        const zero = chunk.data.indexOf(0);
        if (zero <= 0 || String.fromCharCode(...chunk.data.subarray(0, zero)).toLowerCase() !== keyword) continue;
        try { return JSON.parse(base64ToUtf8(new TextDecoder("latin1").decode(chunk.data.subarray(zero + 1)))); } catch { return null; }
    }
    return null;
}
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** The card's JSON with the dialog's values (the loaded card's other fields kept). */
/** v0.8.19.227 (from withValues, complexity rule B): the card's Yaori settings with the form's choices (birth date, type, the sex before cyberization, AI model, values). */
function yaoriSettingsWith(own, values) {
    const yaori = isObject(own) ? own : {};
    delete yaori.id; // a new Character gets its own ID
    const settings = { ...yaori, ...(values.birthDate ? { birthDate: values.birthDate } : {}), sex: values.sex || "unspecified", ...(values.preCyberizationSex ? { preCyberizationSex: values.preCyberizationSex } : {}), ...(values.model ? { model: values.model } : {}) };
    if (!values.preCyberizationSex) delete settings.preCyberizationSex;
    if (!values.birthDate) delete settings.birthDate;
    setCardValues(settings, values.cardValues); // v0.8.19.227
    return settings;
}
/** v0.8.19.227: the card's values typed in the form (none: none). */
function setCardValues(settings, list) {
    if (Array.isArray(list) && list.length) settings.values = list;
    else delete settings.values;
}
function withValues(json, spec, version, values) {
    const card = isObject(json) ? structuredClone(json) : { spec, spec_version: version, data: {} };
    if (!isObject(card.data)) card.data = {};
    const data = card.data;
    for (const [key, empty] of [["name", ""], ["description", ""], ["personality", ""], ["scenario", ""], ["first_mes", ""], ["mes_example", ""], ["creator_notes", ""], ["system_prompt", ""], ["post_history_instructions", ""], ["alternate_greetings", []], ["tags", []], ["creator", ""], ["character_version", ""]]) if (data[key] === undefined) data[key] = empty;
    data.name = values.name;
    data.description = values.description;
    // v0.8.18.10: Gold Experience's form has the personality and the first message too (absent: the card's kept)
    if (typeof values.personality === "string") data.personality = values.personality;
    if (typeof values.firstMes === "string") data.first_mes = values.firstMes;
    if (!isObject(data.extensions)) data.extensions = {};
    data.extensions.yaori = yaoriSettingsWith(data.extensions.yaori, values);
    // SillyTavern reads the top-level fields of a V2 card too
    if (card.spec === "chara_card_v2") Object.assign(card, { name: data.name, description: data.description, personality: data.personality, first_mes: data.first_mes, scenario: data.scenario, mes_example: data.mes_example });
    return card;
}

/**
 * The PNG of the card: `picture` (the chosen picture, the card or the default picture; a PNG), `card` (the loaded Character
 * Card's PNG or null) and the dialog's `values` { name, description, birthDate, sex, preCyberizationSex, model } (v0.8.18.10: and
 * personality, firstMes when the screen has them: Gold Experience).
 */
export function buildCardPng(picture, card, values) {
    const pictureChunks = pngChunks(picture);
    if (!pictureChunks) throw new Error("The picture is not a PNG image.");
    const cardChunks = card ? pngChunks(card) ?? [] : [];
    const v3 = cardJson(cardChunks, "ccv3");
    const v2 = withValues(cardJson(cardChunks, "chara"), "chara_card_v2", "2.0", values);
    const keep = pictureChunks.filter((chunk) => !(chunk.type === "tEXt" && /^(?:chara|ccv3)\0/iu.test(new TextDecoder("latin1").decode(chunk.data.subarray(0, 6)))) && chunk.type !== "IEND");
    const texts = [chunkBytes("tEXt", latin1(`chara\0${utf8ToBase64(JSON.stringify(v2))}`))];
    if (v3) texts.push(chunkBytes("tEXt", latin1(`ccv3\0${utf8ToBase64(JSON.stringify(withValues(v3, "chara_card_v3", "3.0", values)))}`)));
    const parts = [new Uint8Array(SIGNATURE), ...keep.map((chunk) => chunkBytes(chunk.type, chunk.data)), ...texts, chunkBytes("IEND", new Uint8Array(0))];
    const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0;
    for (const part of parts) { out.set(part, offset); offset += part.length; }
    return out;
}
