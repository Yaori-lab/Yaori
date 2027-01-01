/**
 * T279 (Character Card V3 assets): the card's assets, read and kept. This file is the same file in Heaven's Door
 * (servers/heavens-door/src) and the Character (independent-character-source/src): the one rule of a card's assets (R13),
 * byte-identical in both (each reads its own character-card.ts by the same names).
 *
 * An asset of the V3 specification is { type, uri, name, ext }; Yaori keeps the pictures in the card as PNG data URLs
 * (data:image/png;base64,...), the card's own picture as "ccdefault:". A card whose assets are not that shape cannot be read
 * (an error naming the card): its pictures are never guessed. A new picture with a Character Card (a card loaded in the
 * place of the Character's) gives the Character's card that card's assets; a picture only keeps them; a card without
 * assets takes them out.
 */
import { readFileSync } from "node:fs";
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";
import {
    CARD_KEYWORDS, cardData, cardMetadataChunks, decodeJson, loadCharacterCardFromPng, metadataChunk, parsePngChunks, rawCardMetadata,
    type CardKeyword, type CharacterCardMetadata, type CharacterCardRecord,
} from "./character-card.ts";

/** An asset of a Character Card (V3): its type, where it is, its name; other fields (ext, ...) are kept as they are. */
export type CardAsset = { type: string; uri: string; name: string } & Record<string, unknown>;
/** A card picture's URI: a PNG data URL (the one copy; character-card.ts reads it). */
export const PNG_DATA_URL = "data:image/png;base64,";
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/u;
const PNG_START = "iVBORw0KGgo"; // the PNG signature, base64

/** The card's assets: none is an empty list (the field is optional); anything that is not a list of assets is an error. */
export function assetsField(data: Record<string, unknown>, source: string): CardAsset[] {
    if (data.assets === undefined) return [];
    if (!Array.isArray(data.assets)) throw new Error(`${source}: the Character Card's assets are not a list.`);
    data.assets.forEach((asset, index) => checkAsset(asset, `${source}: the Character Card's asset ${index + 1}`));
    return data.assets as CardAsset[];
}
function checkAsset(asset: unknown, label: string): void {
    const entry = asset && typeof asset === "object" && !Array.isArray(asset) ? asset as Record<string, unknown> : null;
    if (!entry) throw new Error(`${label} is not an asset ({ type, uri, name }).`);
    for (const key of ["type", "uri", "name"]) if (typeof entry[key] !== "string" || !(entry[key] as string).trim()) throw new Error(`${label} has no ${key}.`);
    const uri = entry.uri as string;
    if (uri.startsWith(PNG_DATA_URL) && !(BASE64.test(uri.slice(PNG_DATA_URL.length)) && uri.startsWith(PNG_START, PNG_DATA_URL.length))) throw new Error(`${label} is not a PNG picture (${entry.name}).`);
}

/**
 * The assets a PNG's own Character Card carries: its ccv3's `assets` (null when that card has none, or is a V2 card);
 * undefined when the PNG carries no card (a picture only).
 */
export function cardAssetsOf(png: Buffer, source = "the loaded Character Card"): CardAsset[] | null | undefined {
    const raw = rawCardMetadata(png);
    if (!raw.size) return undefined;
    const encoded = raw.get("ccv3");
    if (!encoded) return null;
    const data = cardData(decodeJson(encoded, `${source}#ccv3`).payload);
    return data.assets === undefined ? null : assetsField(data, source);
}

/**
 * Replace only the PNG image payload while keeping this character card metadata. When `cardSource` (the file chosen; by
 * default the picture itself) is a Character Card, the card's assets become that card's (a picture made smaller loses its
 * chunks, so the file chosen is given as it came). Written once.
 */
export function replaceCharacterImageInPng(filePath: string, replacementPng: Buffer, cardSource: Buffer = replacementPng): CharacterCardRecord {
    const assets = cardAssetsOf(cardSource);
    const original = readFileSync(filePath);
    const preservedCardChunks = cardChunksWithAssets(original, assets, filePath);
    if (preservedCardChunks.length === 0) throw new Error("Character card metadata is missing.");
    const tempPath = `${filePath}.yaori-image-edit.tmp`;
    writeFileDurableSync(tempPath, pictureWithCardChunks(replacementPng, preservedCardChunks));
    placeWrittenSync(tempPath, filePath);
    return loadCharacterCardFromPng(filePath);
}

/** The card's chunks to keep with a new picture, its ccv3 with `assets` (undefined: as they are; null: none; the V2 chunk has none). */
function cardChunksWithAssets(original: Buffer, assets: CardAsset[] | null | undefined, filePath: string): Buffer[] {
    const chunks = cardMetadataChunks(original);
    const encoded = rawCardMetadata(original).get("ccv3");
    if (assets === undefined || !encoded) return chunks;
    const v3: CharacterCardMetadata = { keyword: "ccv3", ...decodeJson(encoded, `${filePath}#ccv3`) };
    const data = cardData(v3.payload);
    if (assets === null) delete data.assets;
    else data.assets = structuredClone(assets);
    return withFreshCcv3(chunks, metadataChunk(v3));
}

/** The card's chunks with its ccv3 chunk replaced by `fresh` (T279, T280: the one place that does it). */
export function withFreshCcv3(chunks: Buffer[], fresh: Buffer): Buffer[] {
    return chunks.map((chunk) => chunk.subarray(8, 13).toString("latin1") === "ccv3\0" ? fresh : chunk);
}

/** The new picture with the card's chunks before its first IDAT (its own card chunks left out). */
export function pictureWithCardChunks(replacementPng: Buffer, preservedCardChunks: Buffer[]): Buffer {
    const replacementChunks = parsePngChunks(replacementPng);
    if (!replacementChunks.some((item) => item.type === "IHDR") ||
        !replacementChunks.some((item) => item.type === "IDAT") ||
        !replacementChunks.some((item) => item.type === "IEND")) {
        throw new Error("Replacement image is not a complete PNG.");
    }
    const output: Buffer[] = [Buffer.from(replacementPng.subarray(0, 8))];
    let inserted = false;
    for (const chunkInfo of replacementChunks) {
        if (chunkInfo.type === "tEXt") {
            const data = replacementPng.subarray(chunkInfo.dataStart, chunkInfo.dataEnd);
            const separator = data.indexOf(0);
            const keyword = separator >= 0 ? data.subarray(0, separator).toString("latin1") : "";
            if (CARD_KEYWORDS.includes(keyword as CardKeyword)) continue;
        }
        if (!inserted && (chunkInfo.type === "IDAT" || chunkInfo.type === "IEND")) {
            output.push(...preservedCardChunks);
            inserted = true;
        }
        output.push(Buffer.from(replacementPng.subarray(chunkInfo.offset, chunkInfo.chunkEnd)));
    }
    if (!inserted) throw new Error("Replacement PNG has no insertion point.");
    return Buffer.concat(output);
}
