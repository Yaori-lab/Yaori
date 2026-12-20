import { mkdirSync, readFileSync, renameSync } from "node:fs";
import path from "node:path";
import { replaceFileDurableSync, writeFileDurableSync } from "./durable-file.ts";
import { storedOneOf, storedShape } from "./stored-file.ts";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export const AKANE_CHAT_USER_CARD_KEYWORD = "akane_user";

export type UserCardRecord = {
    version: 1;
    enabled: boolean; // false: the USER was deleted (the card stays)
    id: string;
    name: string;
    birthDate?: string; // v0.8.19.48: optional
    sex?: "male" | "female" | "diverse";
    profile?: string;
};

type Chunk = { offset: number; length: number; type: string; dataStart: number; dataEnd: number; chunkEnd: number };

function parsePngChunks(png: Buffer): Chunk[] {
    if (png.length < 8 || !png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error("Not a PNG file.");
    const chunks: Chunk[] = [];
    let offset = 8;
    while (offset + 12 <= png.length) {
        const length = png.readUInt32BE(offset);
        const dataStart = offset + 8;
        const dataEnd = dataStart + length;
        const chunkEnd = dataEnd + 4;
        if (chunkEnd > png.length) throw new Error("Broken PNG chunk length.");
        const type = png.toString("ascii", offset + 4, offset + 8);
        chunks.push({ offset, length, type, dataStart, dataEnd, chunkEnd });
        offset = chunkEnd;
        if (type === "IEND") break;
    }
    return chunks;
}

function crc32(buffer: Buffer): number {
    let crc = 0xffffffff;
    for (const byte of buffer) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Buffer): Buffer {
    const typeBuffer = Buffer.from(type, "ascii");
    const chunk = Buffer.allocUnsafe(12 + data.length);
    chunk.writeUInt32BE(data.length, 0);
    typeBuffer.copy(chunk, 4);
    data.copy(chunk, 8);
    chunk.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 8 + data.length);
    return chunk;
}

function textMetadataChunk(png: Buffer, keyword: string): { chunk: Chunk; value: string } | null {
    for (const chunkInfo of parsePngChunks(png)) {
        if (chunkInfo.type !== "tEXt") continue;
        const data = png.subarray(chunkInfo.dataStart, chunkInfo.dataEnd);
        const separator = data.indexOf(0);
        if (separator < 0 || data.subarray(0, separator).toString("latin1") !== keyword) continue;
        return { chunk: chunkInfo, value: data.subarray(separator + 1).toString("latin1") };
    }
    return null;
}

function upsertTextMetadataChunk(filePath: string, png: Buffer, keyword: string, value: string): void {
    const data = Buffer.concat([Buffer.from(keyword, "latin1"), Buffer.from([0]), Buffer.from(value, "latin1")]);
    const replacement = makeChunk("tEXt", data);
    const existing = textMetadataChunk(png, keyword);
    let updated: Buffer;
    if (existing) {
        updated = Buffer.concat([png.subarray(0, existing.chunk.offset), replacement, png.subarray(existing.chunk.chunkEnd)]);
    } else {
        const insertBefore = parsePngChunks(png).find((item) => item.type === "IDAT" || item.type === "IEND");
        if (!insertBefore) throw new Error("PNG has no metadata insertion point.");
        updated = Buffer.concat([png.subarray(0, insertBefore.offset), replacement, png.subarray(insertBefore.offset)]);
    }
    const tempPath = `${filePath}.yaori-user-edit.tmp`;
    writeFileDurableSync(tempPath, updated);
    renameSync(tempPath, filePath);
}

/**
 * v0.8.22.12 (R10): the record in a USER card, part by part (stored-file.ts): what each part is. The writer always writes the
 * version and whether the USER is there (`enabled`), and leaves out a birth date, a sex and a profile that are not given.
 * What the texts must be (the form of the ID, the name's length, a date, which sexes) is `validateUser`'s (config.ts), which
 * what a screen sends goes through too.
 */
const storedUserCard = storedShape<UserCardRecord>({ version: storedOneOf(1), enabled: "boolean", id: "string", name: "string", "birthDate?": "string", "sex?": "string", "profile?": "string" });
function decodeUserCardMetadata(filePath: string, metadataValue: string): UserCardRecord {
    const source = `${filePath}#${AKANE_CHAT_USER_CARD_KEYWORD}`;
    let parsed: unknown;
    try { parsed = JSON.parse(Buffer.from(metadataValue.trim(), "base64").toString("utf8")); }
    catch (error) { throw new Error(`[JSON parse error] ${source}: ${error instanceof Error ? error.message : String(error)}`); }
    try { return structuredClone(storedUserCard(parsed)); }
    catch (error) { throw new Error(`USER card metadata is invalid (${error instanceof Error ? error.message : String(error)}): ${source}`); }
}

export function loadUserCardFromPngIfPresent(filePath: string): UserCardRecord | null {
    const png = readFileSync(filePath);
    const metadata = textMetadataChunk(png, AKANE_CHAT_USER_CARD_KEYWORD);
    return metadata ? decodeUserCardMetadata(filePath, metadata.value) : null;
}

export function loadUserCardFromPng(filePath: string): UserCardRecord {
    const user = loadUserCardFromPngIfPresent(filePath);
    if (!user) throw new Error("PNG has no Akane Chat USER metadata.");
    return user;
}

export function updateUserCardInPng(filePath: string, user: UserCardRecord): UserCardRecord {
    const png = readFileSync(filePath);
    upsertTextMetadataChunk(filePath, png, AKANE_CHAT_USER_CARD_KEYWORD, Buffer.from(JSON.stringify(user), "utf8").toString("base64"));
    return loadUserCardFromPng(filePath);
}

export function stripPngMetadata(png: Buffer): Buffer {
    const chunks = parsePngChunks(png);
    if (!chunks.some((item) => item.type === "IHDR") || !chunks.some((item) => item.type === "IDAT") || !chunks.some((item) => item.type === "IEND")) {
        throw new Error("PNG image is incomplete.");
    }
    const allowed = new Set(["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]);
    return Buffer.concat([Buffer.from(png.subarray(0, 8)), ...chunks.filter((item) => allowed.has(item.type)).map((item) => Buffer.from(png.subarray(item.offset, item.chunkEnd)))]);
}

export function writeMetadataFreePng(sourcePath: string, targetPath: string): void {
    mkdirSync(path.dirname(targetPath), { recursive: true });
    const tempPath = `${targetPath}.tmp`;
    writeFileDurableSync(tempPath, stripPngMetadata(readFileSync(sourcePath)));
    renameSync(tempPath, targetPath);
}

export function initializeUserCardFromPng(image: Buffer, targetPath: string, user: UserCardRecord): UserCardRecord {
    mkdirSync(path.dirname(targetPath), { recursive: true });
    replaceFileDurableSync(targetPath, stripPngMetadata(image));
    return updateUserCardInPng(targetPath, user);
}

export function replaceUserImageInPng(filePath: string, replacementPng: Buffer): UserCardRecord {
    const existing = loadUserCardFromPng(filePath);
    replaceFileDurableSync(filePath, stripPngMetadata(replacementPng));
    return updateUserCardInPng(filePath, existing);
}
