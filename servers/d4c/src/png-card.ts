/**
 * Reading Character Card PNGs (SillyTavern / RisuAI: tEXt "ccv3" or "chara", base64 JSON; ccv3 first) and checking
 * plain PNG images. D4C only reads cards: Gold Experience gets the card file unchanged and the Character writes its own.
 * v0.8.15.133: and makes one (cardPng) for a RisuAI Character, which has no card file.
 */
import { crc32, deflateSync } from "node:zlib";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CARD_KEYWORDS = ["ccv3", "chara"] as const;

export type CardText = {
    name: string;
    description: string;
    personality: string;
    scenario: string;
    firstMes: string;
    systemPrompt: string;
    postHistoryInstructions: string;
    mesExample: string;
    /** data.extensions.yaori of a card exported from Yaori (birth date and type are taken from it). */
    yaori?: { birthDate?: string; sex?: string; preCyberizationSex?: string };
};

type Chunk = { type: string; data: Buffer };
export function pngChunks(png: Buffer): Chunk[] {
    if (png.length < 8 || !png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error("not a PNG file");
    const chunks: Chunk[] = [];
    for (let offset = 8; offset + 12 <= png.length;) {
        const length = png.readUInt32BE(offset), type = png.toString("latin1", offset + 4, offset + 8);
        if (offset + 12 + length > png.length) throw new Error("the PNG is incomplete");
        chunks.push({ type, data: png.subarray(offset + 8, offset + 8 + length) });
        offset += 12 + length;
        if (type === "IEND") break;
    }
    return chunks;
}

/** A complete PNG image (IHDR first, IDAT, IEND). */
export function isCompletePng(png: Buffer): boolean {
    try { const chunks = pngChunks(png); return chunks[0]?.type === "IHDR" && chunks.some((c) => c.type === "IDAT") && chunks.at(-1)?.type === "IEND"; }
    catch { return false; }
}

function decodePayload(text: string): Record<string, unknown> | null {
    const trimmed = text.trim();
    for (const attempt of [() => Buffer.from(trimmed, "base64").toString("utf8"), () => trimmed]) {
        try { const value = JSON.parse(attempt()) as unknown; if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>; }
        catch { /* next encoding */ }
    }
    return null;
}
const str = (value: unknown) => typeof value === "string" ? value : "";

/** The card's texts, or null when the PNG carries no readable card. */
export function readCardText(png: Buffer): CardText | null {
    let chunks: Chunk[];
    try { chunks = pngChunks(png); } catch { return null; }
    const found = cardChunkTexts(chunks);
    for (const keyword of CARD_KEYWORDS) {
        const raw = found.get(keyword);
        const payload = raw === undefined ? null : decodePayload(raw);
        if (!payload) continue;
        const card = cardTextOf(payload);
        if (card) return card;
    }
    return null;
}

/** v0.8.19.227 (from readCardText, complexity rule B): the texts of the card's tEXt chunks (ccv3, chara), the first of each keyword. */
function cardChunkTexts(chunks: Chunk[]): Map<string, string> {
    const found = new Map<string, string>();
    for (const chunk of chunks) {
        if (chunk.type !== "tEXt") continue;
        const zero = chunk.data.indexOf(0);
        if (zero <= 0) continue;
        const keyword = chunk.data.toString("latin1", 0, zero).toLowerCase();
        if ((CARD_KEYWORDS as readonly string[]).includes(keyword) && !found.has(keyword)) found.set(keyword, chunk.data.toString("latin1", zero + 1));
    }
    return found;
}

/** v0.8.19.227 (from readCardText, complexity rule B): one card's texts (and its Yaori settings), or null without a name. */
function cardTextOf(payload: Record<string, unknown>): CardText | null {
    const data = (payload.data && typeof payload.data === "object" && !Array.isArray(payload.data) ? payload.data : payload) as Record<string, unknown>;
    const name = str(data.name).trim();
    if (!name) return null;
    const extensions = data.extensions && typeof data.extensions === "object" ? data.extensions as Record<string, unknown> : {};
    const yaoriRaw = extensions.yaori && typeof extensions.yaori === "object" ? extensions.yaori as Record<string, unknown> : null;
    return {
        name, description: str(data.description), personality: str(data.personality), scenario: str(data.scenario), firstMes: str(data.first_mes),
        systemPrompt: str(data.system_prompt), postHistoryInstructions: str(data.post_history_instructions), mesExample: str(data.mes_example),
        ...(yaoriRaw ? { yaori: { ...(typeof yaoriRaw.birthDate === "string" ? { birthDate: yaoriRaw.birthDate } : {}), ...(typeof yaoriRaw.sex === "string" ? { sex: yaoriRaw.sex } : {}), ...(typeof yaoriRaw.preCyberizationSex === "string" ? { preCyberizationSex: yaoriRaw.preCyberizationSex } : {}) } } : {}),
    };
}

/** A PNG chunk with its length and CRC. */
function chunk(type: string, data: Buffer): Buffer {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "latin1");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
    return Buffer.concat([head, data, crc]);
}
/**
 * v0.8.15.133: a Character Card V2 PNG for a Character that is not in a card file (RisuAI keeps its Characters in its
 * save): the picture's image chunks and one tEXt "chara" chunk (base64 JSON, chara_card_v2) — what Gold Experience takes.
 */
export function cardPng(picture: Buffer, card: { name: string; description: string; personality: string; scenario: string; firstMes: string; mesExample: string; systemPrompt: string; postHistoryInstructions: string; alternateGreetings: string[]; creatorNotes: string; creator: string; tags: string[] }): Buffer {
    const image = imageOnlyPng(picture);
    const json = {
        spec: "chara_card_v2", spec_version: "2.0",
        data: {
            name: card.name, description: card.description, personality: card.personality, scenario: card.scenario, first_mes: card.firstMes, mes_example: card.mesExample,
            creator_notes: card.creatorNotes, system_prompt: card.systemPrompt, post_history_instructions: card.postHistoryInstructions,
            alternate_greetings: card.alternateGreetings, tags: card.tags, creator: card.creator, character_version: "", extensions: {},
        },
    };
    const text = chunk("tEXt", Buffer.concat([Buffer.from("chara\0", "latin1"), Buffer.from(Buffer.from(JSON.stringify(json), "utf8").toString("base64"), "latin1")]));
    return Buffer.concat([image.subarray(0, image.length - 12), text, image.subarray(image.length - 12)]);
}
/** v0.8.15.133: a plain picture (one grey square, 256 px) for a Character whose picture is not a PNG. */
export function placeholderPng(size = 256): Buffer {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
    const row = Buffer.alloc(1 + size * 3, 0xc8); row[0] = 0;
    return Buffer.concat([PNG_SIGNATURE, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: size }, () => row)))), chunk("IEND", Buffer.alloc(0))]);
}

/** A metadata-free copy of a PNG image (only the image chunks), e.g. a persona picture for a USER card. */
export function imageOnlyPng(png: Buffer): Buffer {
    const keep = new Set(["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]);
    const out: Buffer[] = [PNG_SIGNATURE];
    let offset = 8;
    while (offset + 12 <= png.length) {
        const length = png.readUInt32BE(offset), type = png.toString("latin1", offset + 4, offset + 8);
        if (keep.has(type)) out.push(png.subarray(offset, offset + 12 + length));
        offset += 12 + length;
        if (type === "IEND") break;
    }
    return Buffer.concat(out);
}
