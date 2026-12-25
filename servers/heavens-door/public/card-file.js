// T279: a Character Card chosen with [Load a Character Card] (the editor and the new Character page) as the PNG card Yaori keeps.
// A PNG card (V2, V3) is used as it is, unless its assets are PNG chunks (chara-ext-asset_:<path>, uri __asset:<path>) or pictures that are not PNG;
// a CHARX card (a ZIP with card.json and its files) and a JSON card (V3 or V2) are made into a PNG card. The card's
// pictures go into the card itself: each image asset becomes a PNG data URL in ccv3's `assets`, so it moves with the card
// wherever the card goes (the creation, the Character's own card, the export). The main icon is the card's picture; a JSON
// card has none and gets Yaori's default picture. An asset that is not an image is kept as a data URL of its own type.
// The browser turns other pictures (JPEG, WebP, ...) into PNG (`toPng`); the tests give their own.
import { readSillyTavernCard } from "./sillytavern-card.js";
import { isPng, pngChunks, pngOf, textOf, cardTextChunk, bytesToBase64, base64ToBytes } from "./png-card.js"; // the chunks and base64 in one place (R13)

const ZIP_LOCAL = 0x04034b50, ZIP_CENTRAL = 0x02014b50, ZIP_END = 0x06054b50;
const IMAGE_TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif", bmp: "image/bmp" };
const OTHER_TYPES = { mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", mp4: "video/mp4", webm: "video/webm", json: "application/json", txt: "text/plain" };

const isZip = (bytes) => bytes.length >= 4 && new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true) === ZIP_LOCAL;
const extOf = (name) => (/\.([a-z0-9]+)$/iu.exec(String(name ?? ""))?.[1] ?? "").toLowerCase();

/** The PNG picture in a browser: a PNG as it is, any other picture the browser can open drawn into a canvas and saved as PNG. */
export async function browserToPng(bytes, mimeType) {
    if (isPng(bytes)) return bytes;
    const bitmap = await createImageBitmap(new Blob([bytes], { type: mimeType }));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("the picture could not be made into a PNG");
    return new Uint8Array(await blob.arrayBuffer());
}

/**
 * The file as the PNG card Yaori keeps, and what the form reads from it: `{ png, read }` (`read` as readSillyTavernCard's,
 * with `assets`: the card's assets), or `{ error }` when it is not a Character Card (a broken ZIP, a CHARX without
 * card.json, a JSON that is not a card). `options.toPng(bytes, mimeType)` makes a picture PNG; `options.template()` gives
 * the default picture (PNG bytes) for a card without one.
 */
export async function readCardFile(name, buffer, options) {
    const bytes = new Uint8Array(buffer);
    try {
        if (isPng(bytes)) return await pngCard(bytes, options);
        if (isZip(bytes)) return await charxCard(bytes, options);
        if (extOf(name) === "json" || bytes[0] === 0x7b || bytes[0] === 0xef) return await jsonCard(bytes, options);
        return { error: "not a Character Card" };
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    }
}

/** The card read back from the PNG made, with its assets (the form shows them). */
function finished(png) {
    const read = readSillyTavernCard(png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength));
    if (!read) throw new Error("not a Character Card");
    return { png, read: { ...read, assets: cardAssetsOfPng(png) } };
}

/** A PNG card: as it is; with assets in chunks (__asset:) or pictures that are not PNG, those made PNG data URLs (the chunks left out). */
async function pngCard(bytes, options) {
    const chunks = readPng(bytes);
    const texts = new Map(chunks.map(textOf).filter(Boolean).map(({ keyword, text }) => [keyword, text]));
    const ccv3 = texts.get("ccv3");
    const card = ccv3 ? parseCardText(ccv3) : null;
    const assets = card && Array.isArray(card.data?.assets) ? card.data.assets : [];
    if (!assets.some(needsInlining)) return finished(bytes);
    const files = new Map([...texts].filter(([keyword]) => keyword.startsWith("chara-ext-asset_")).map(([keyword, text]) => [keyword.slice("chara-ext-asset_".length).replace(/^:/u, ""), base64ToBytes(text)]));
    card.data.assets = await inlineAssets(assets, (uri) => uri.startsWith("__asset:") ? files.get(uri.slice("__asset:".length)) : undefined, options);
    return finished(cardPng(chunks, card));
}
/** An asset a PNG card keeps as it is not: a file in a chunk, or a picture in the card that is not PNG. */
function needsInlining(asset) {
    const uri = typeof asset?.uri === "string" ? asset.uri : "";
    return uri.startsWith("__asset:") || (/^data:image\//iu.test(uri) && !/^data:image\/png;base64,/iu.test(uri));
}

/** A CHARX card: card.json, and the files its assets name (embeded://<path>); the main icon is the picture. */
async function charxCard(bytes, options) {
    const files = await unzip(bytes);
    const json = files.get("card.json");
    if (!json) throw new Error("the CHARX file has no card.json");
    const card = cardOfJson(new TextDecoder("utf-8").decode(json));
    const fileOf = (uri) => uri.startsWith("embeded://") ? files.get(uri.slice("embeded://".length)) : uri.startsWith("embedded://") ? files.get(uri.slice("embedded://".length)) : undefined;
    const assets = Array.isArray(card.data.assets) ? card.data.assets : [];
    const { picture, cover } = await cardCover(mainIcon(assets), fileOf, options);
    card.data.assets = await inlineAssets(assets, fileOf, options, cover);
    return finished(cardPng(readPng(picture), card));
}

/**
 * The card's picture: its main icon when the card holds that picture's bytes (a file in the CHARX, a data URL), and then that
 * icon is the cover (`cover`, written ccdefault:); else Yaori's default picture, and the icon (a URL, none) stays as it is
 * (A62-01: an icon that is not the picture is kept, not replaced by ccdefault:).
 */
async function cardCover(icon, fileOf, options) {
    const bytes = icon ? fileOf(icon.uri) ?? dataUrlBytes(icon.uri) : undefined;
    return bytes ? { picture: await options.toPng(bytes, mimeOf(icon.ext, icon.uri)), cover: icon } : { picture: await options.template(), cover: null };
}

/** A JSON card (V3 or V2): its main icon as the picture when the card holds its bytes (a data URL), else Yaori's default picture. */
async function jsonCard(bytes, options) {
    const card = cardOfJson(new TextDecoder("utf-8").decode(bytes));
    const assets = card.spec === "chara_card_v3" && Array.isArray(card.data.assets) ? card.data.assets : [];
    const { picture, cover } = await cardCover(mainIcon(assets), () => undefined, options);
    if (assets.length) card.data.assets = await inlineAssets(assets, () => undefined, options, cover);
    return finished(cardPng(readPng(picture), card));
}

/** A card's JSON as { spec, spec_version, data } (a V1 flat card in the V2 shape); not a card is an error. */
function cardOfJson(text) {
    let json;
    try { json = JSON.parse(text.replace(/^\uFEFF/u, "")); } catch { throw new Error("the JSON cannot be read"); }
    if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("the JSON is not a Character Card");
    const data = json.data && typeof json.data === "object" && !Array.isArray(json.data) ? json.data : json;
    if (typeof data.name !== "string" || !data.name.trim()) throw new Error("the JSON is not a Character Card");
    const v3 = json.spec === "chara_card_v3";
    return { spec: v3 ? "chara_card_v3" : "chara_card_v2", spec_version: v3 ? String(json.spec_version ?? "3.0") : "2.0", data: structuredClone(data) };
}

/** The main icon (type icon, name main), else the first icon; none: null. */
function mainIcon(assets) {
    const icons = assets.filter((asset) => asset && asset.type === "icon" && typeof asset.uri === "string");
    return icons.find((asset) => asset.name === "main") ?? icons[0] ?? null;
}

/**
 * The assets with their files as data URLs: an image as PNG, another file as it is; the icon that became the card's picture
 * (`icon`, cardCover) is ccdefault:. An asset whose file is not in the card (a URL, ccdefault:) stays as it was.
 */
async function inlineAssets(assets, fileOf, options, icon = null) {
    const result = [];
    for (const asset of assets) {
        if (!asset || typeof asset !== "object" || typeof asset.uri !== "string") { result.push(asset); continue; }
        if (asset === icon) { result.push({ ...asset, uri: "ccdefault:", ext: "png" }); continue; }
        const file = fileOf(asset.uri) ?? dataUrlBytes(asset.uri);
        if (!file) { result.push(asset); continue; }
        const mime = mimeOf(asset.ext, asset.uri);
        if (mime.startsWith("image/")) result.push({ ...asset, uri: `data:image/png;base64,${bytesToBase64(await options.toPng(file, mime))}`, ext: "png" });
        else result.push({ ...asset, uri: `data:${mime};base64,${bytesToBase64(file)}` });
    }
    return result;
}

/** The type of an asset's file: its data URL's, else its ext's. */
function mimeOf(ext, uri) {
    const declared = /^data:([^;,]+)/u.exec(uri)?.[1];
    if (declared) return declared;
    const key = String(ext ?? extOf(uri)).toLowerCase();
    return IMAGE_TYPES[key] ?? OTHER_TYPES[key] ?? "application/octet-stream";
}

/** The bytes of a base64 data URL; anything else: undefined. */
function dataUrlBytes(uri) {
    const match = /^data:[^,]*;base64,(.*)$/su.exec(uri);
    return match ? base64ToBytes(match[1]) : undefined;
}

/** The assets of a PNG card's ccv3 (empty when it has none). */
function cardAssetsOfPng(png) {
    const ccv3 = readPng(png).map(textOf).find((text) => text?.keyword === "ccv3");
    const card = ccv3 ? parseCardText(ccv3.text) : null;
    return card && Array.isArray(card.data?.assets) ? card.data.assets : [];
}

// ---- PNG ----

/** The chunks of a PNG; not a PNG or one that ends early: an error. */
function readPng(bytes) {
    const chunks = pngChunks(bytes);
    if (!chunks) throw new Error(isPng(bytes) ? "the PNG is incomplete" : "the picture is not a PNG");
    return chunks;
}
/** A card chunk's text (base64 JSON) as the card; not readable: null. */
function parseCardText(text) {
    try { const json = JSON.parse(new TextDecoder("utf-8").decode(base64ToBytes(text))); return json && typeof json === "object" ? json : null; }
    catch { return null; }
}
/**
 * The PNG card: the picture's chunks (without its text chunks: a card's are written anew) with the card's chunk before the
 * first IDAT: ccv3 for a V3 card, chara for a V2 card (the Character writes the other one when it keeps the card).
 */
function cardPng(pictureChunks, card) {
    const kept = pictureChunks.filter((chunk) => !["tEXt", "zTXt", "iTXt"].includes(chunk.type));
    const at = kept.findIndex((chunk) => chunk.type === "IDAT");
    const v3 = card.spec === "chara_card_v3";
    const own = v3 ? cardTextChunk("ccv3", { spec: "chara_card_v3", spec_version: card.spec_version, data: card.data }) : cardTextChunk("chara", { spec: "chara_card_v2", spec_version: "2.0", data: card.data });
    return pngOf([...kept.slice(0, at), own, ...kept.slice(at)]);
}

// ---- ZIP (stored and deflate, the two a CHARX uses) ----

/** The files of a ZIP by their paths, from its central directory; a broken ZIP is an error. */
async function unzip(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = -1;
    for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - 65535); at -= 1) if (view.getUint32(at, true) === ZIP_END) { end = at; break; }
    if (end < 0) throw new Error("the ZIP file is broken (no end of its directory)");
    const count = view.getUint16(end + 10, true);
    const files = new Map();
    for (let at = view.getUint32(end + 16, true), n = 0; n < count; n += 1) {
        if (at + 46 > bytes.length || view.getUint32(at, true) !== ZIP_CENTRAL) throw new Error("the ZIP file is broken (its directory)");
        const entry = { method: view.getUint16(at + 10, true), compressed: view.getUint32(at + 20, true), nameLength: view.getUint16(at + 28, true),
            extra: view.getUint16(at + 30, true), comment: view.getUint16(at + 32, true), local: view.getUint32(at + 42, true) };
        const name = new TextDecoder("utf-8").decode(bytes.subarray(at + 46, at + 46 + entry.nameLength));
        if (!name.endsWith("/")) files.set(name, await zipEntry(bytes, view, entry, name));
        at += 46 + entry.nameLength + entry.extra + entry.comment;
    }
    return files;
}
async function zipEntry(bytes, view, entry, name) {
    if (entry.local + 30 > bytes.length || view.getUint32(entry.local, true) !== ZIP_LOCAL) throw new Error(`the ZIP file is broken (${name})`);
    const start = entry.local + 30 + view.getUint16(entry.local + 26, true) + view.getUint16(entry.local + 28, true);
    if (start + entry.compressed > bytes.length) throw new Error(`the ZIP file is broken (${name})`);
    const data = bytes.subarray(start, start + entry.compressed); // the central directory's size (a local header may leave it 0)
    if (entry.method === 0) return data;
    if (entry.method !== 8) throw new Error(`the ZIP file uses a compression Yaori cannot read (${name})`);
    try { return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer()); }
    catch { throw new Error(`the ZIP file is broken (${name})`); }
}

/** The default picture of a card without one (Yaori's default Character picture). */
async function defaultPicture() {
    const response = await fetch(new URL("./templates/default-character.png", import.meta.url));
    if (!response.ok) throw new Error(`the default picture cannot be read (${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
}
/** In the browser: the chosen file as `{ file, read }` (`file`: the PNG card as a File named <name>.png) or `{ error }`. */
export async function chooseCardFile(file) {
    const buffer = await file.arrayBuffer().catch(() => new ArrayBuffer(0));
    const result = await readCardFile(file.name, buffer, { toPng: browserToPng, template: defaultPicture });
    if ("error" in result) return result;
    const name = `${file.name.replace(/\.[^.]*$/u, "") || "card"}.png`;
    return { file: new File([result.png], name, { type: "image/png" }), read: result.read };
}
