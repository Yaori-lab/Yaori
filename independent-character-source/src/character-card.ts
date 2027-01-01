import type { CharacterType, CognitionOverrides } from "./cognition.ts";
import type { PersonaCard } from "./persona.ts";
import { copyFileSync, readFileSync } from "node:fs";
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";
import { validateName } from "./card-rules.ts";
export { validateId, validateName } from "./card-rules.ts"; // T132 (R13): the one rule of an ID and of a name, shared with Heaven's Door
import { assetsField, type CardAsset, PNG_DATA_URL } from "./card-assets.ts";
import { applyCardFieldsUpdate, cardInfoOf, checkCardFieldsUpdate, type CardFieldsUpdate, type CardInfo } from "./card-fields.ts"; // T279: a card's assets (the same file in Heaven's Door and the Character)
export { cardAssetsOf, replaceCharacterImageInPng } from "./card-assets.ts";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export const CARD_KEYWORDS = ["ccv3", "chara"] as const;
export const YAORI_CARD_EXTENSION_KEY = "yaori";

export type CardKeyword = typeof CARD_KEYWORDS[number];

/** v0.8.11.3: typing speed (seconds per character) of Human types; see CharacterCardYaoriConfig.typingSecondsPerCharacter. */
// v0.8.19.48: 0.1 s (0.2 until 0.8.19.47); a Character without its own speed types at the new default
export const DEFAULT_TYPING_SECONDS_PER_CHARACTER = 0.1;
export const MAX_TYPING_SECONDS_PER_CHARACTER = 1;
export const TYPING_SECONDS_STEP = 0.05;
/**
 * Absent (undefined / null) stays absent (= the default). A number is clamped to 0..1 and rounded to the 0.05 step
 * (never an error, as the editors' number fields do); anything else is refused.
 */
export function normalizeTypingSecondsPerCharacter(value: unknown): number | undefined {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("typingSecondsPerCharacter must be a number from 0 to 1.");
    const clamped = Math.min(MAX_TYPING_SECONDS_PER_CHARACTER, Math.max(0, value));
    return Number((Math.round(clamped / TYPING_SECONDS_STEP) * TYPING_SECONDS_STEP).toFixed(2));
}
/** v0.8.19.227: the card's values as stored: texts, each trimmed; the empty ones dropped; none is stored as absent. */
export function valuesField(values: unknown): { values?: string[] } {
    if (values === undefined || values === null) return {};
    if (!Array.isArray(values) || values.some((value) => typeof value !== "string")) throw new Error("values must be a list of texts.");
    const kept = values.map((value: string) => value.trim()).filter(Boolean);
    return kept.length ? { values: kept } : {};
}
type MetadataEncoding = "base64" | "json";

export type CharacterCardYaoriConfig = {
    version: 1;
    enabled?: boolean;
    id: string;
    /** v0.8.13.22: optional (absent when the Character has no birth date). */
    birthDate?: string;
    model: string;
    /** v0.8.15.171: the image-generation model (an id of models.json imageModels); absent: none. */
    imageModel?: string;
    cognition?: CognitionOverrides;
    webSearch?: boolean;
    /** v0.8.10.14: use the card's system_prompt / post_history_instructions for utterance generation (off when absent). */
    cardSystemPrompt?: boolean;
    cardPostHistoryInstructions?: boolean;
    /** v0.8.11.3: Akane Chat may show the Active Context hover on this Character's avatar (off when absent). */
    activeContextHover?: boolean;
    /** T280: a new individual chat opens with one of first_mes and alternate_greetings (absent: first_mes only). */
    cardGreetingChoice?: boolean;
    /** T339: the AI model follows the default AI model of the settings (absent: it does not). */
    modelFollowsDefault?: boolean;
    /**
     * v0.8.11.3: how fast a Human-type Character (male / female / diverse) types a message in the chat, in seconds per
     * character: 0 to 1 in steps of 0.05, 0 = the whole message at once. Absent = 0.1 (0.2 until 0.8.19.47). Other types do not use it.
     */
    typingSecondsPerCharacter?: number;
    /** v0.8.19.227: the values written in the card: its core (what it holds important and good), one a line. Read whole into its description; never changed by the Character itself. */
    values?: string[];
    /** T132: the other personas of the Character (persona.ts: each its id, name, description and, when it has them, its own topics, AI model and voices). Absent: only the card's own. */
    personas?: PersonaCard[];
    /**
     * v0.8.13.59: the USER this Character belongs to for now — part of its own profile, like its
     * name, birth date and picture (the original is here, in its card; Akane Chat only keeps what the Character declares
     * in its info). Its individual chat is this USER's, and a fork of it needs this USER's consent.
     * v0.8.15.134 (A4: "Producer"): its producer — before, "owner" (a provisional name: owning
     * a person sounds like slavery). It may still become a relationship the Character entrusts its rights to for a while.
     * name: what the Character last heard this USER called (its individual chat's participants); the ID never changes
     * that way.
     */
    producer?: { id: string; name?: string };
    lineage?: {
        /** Another configured character representing the same pre-fork identity. */
        forkedFrom: string;
        /** ISO-8601 timestamp at which the identities diverged. */
        forkedAt: string;
        /** When both branches are in the same group chat, both retain the event as first-hand experience. */
        sharedExperience?: boolean;
        /**
         * v0.8.13.6: the fork source's name at the fork (a fork in its own folder has no card of its source).
         * v0.8.15.21: required; a card without it is an error (config.ts validateCharacter).
         */
        forkedFromName: string;
    };
    sex?: CharacterType;
    preCyberizationSex?: "male" | "female" | "diverse";
    /** v0.8.10.17: set (true, never removed) once the type was changed after creation (Human types only, in
     * Heaven's Door). Such a Character permanently has no reproductive function and no `reproductive` settings. */
    sexChanged?: boolean;
    /** v0.8.13.2: when and why a Prosthetic body was cyberized (accident: Heaven's Door; elective: the Character's own wish). */
    cyberization?: { at: string; reason: "accident" | "elective" };
    /** v0.8.15.169: when this Synthetic was a Prosthetic body before (Heaven's Door; one way). cyberization and preCyberizationSex stay as its history. */
    syntheticSince?: string;
    reproductive?: {
        stage?: "pre_menarche" | "reproductive" | "post_menopause" | "pre_spermarche" | "post_spermarche";
        femaleStage?: "pre_menarche" | "reproductive" | "post_menopause";
        maleStage?: "pre_spermarche" | "post_spermarche";
        /** Explicit opt-in for the unusual adult + pre-menarche combination. */
        adultPreMenarcheConfirmed?: boolean;
        menstrualCycle?: {
            enabled?: boolean;
            baselineDay1: string;
            cycleDays: number;
        };
        pregnancy?: {
            active?: boolean;
            startedOn: string;
            durationDays?: number;
        };
        /** v0.8.13.27: menopausal symptoms from startedOn to endsOn (inclusive). */
        menopause?: {
            enabled?: boolean;
            startedOn: string;
            endsOn: string;
        };
        /** v0.8.13.5: when menarche / spermarche happened (ISO-8601; recorded by the Character itself). */
        menarcheAt?: string;
        spermarcheAt?: string;
    };
};


export type CharacterCardMetadata = {
    keyword: CardKeyword;
    encoding: MetadataEncoding;
    payload: Record<string, unknown>;
};

export type CharacterCardDescription = {
    keyword: CardKeyword;
    description: string;
};

export type CharacterCardRecord = CharacterCardDescription & {
    name: string;
    personality: string;
    scenario: string;
    firstMes: string;
    mesExample: string;
    alternateGreetings: string[];
    groupOnlyGreetings: string[];
    systemPrompt: string;
    postHistoryInstructions: string;
    /** T279: the card's V3 assets (none: an empty list; card-assets.ts). */
    assets: CardAsset[];
    yaoriConfig?: CharacterCardYaoriConfig;
} & CardInfo; // T280: its nickname, the author's notes, sources and dates (card-fields.ts)

function stringField(data: Record<string, unknown>, key: string): string {
    return typeof data[key] === "string" ? data[key] as string : "";
}

function stringArrayField(data: Record<string, unknown>, key: string): string[] {
    return Array.isArray(data[key])
        ? (data[key] as unknown[]).filter((value): value is string => typeof value === "string")
        : [];
}

export function parsePngChunks(png: Buffer): Array<{
    offset: number;
    length: number;
    type: string;
    dataStart: number;
    dataEnd: number;
    chunkEnd: number;
}> {
    if (png.length < 8 || !png.subarray(0, 8).equals(PNG_SIGNATURE)) {
        throw new Error("Not a PNG file.");
    }

    const chunks = [];
    let offset = 8;
    while (offset + 12 <= png.length) {
        const length = png.readUInt32BE(offset);
        const typeStart = offset + 4;
        const dataStart = offset + 8;
        const dataEnd = dataStart + length;
        const chunkEnd = dataEnd + 4;
        if (chunkEnd > png.length) throw new Error("Broken PNG chunk length.");
        const type = png.toString("ascii", typeStart, typeStart + 4);
        chunks.push({ offset, length, type, dataStart, dataEnd, chunkEnd });
        offset = chunkEnd;
        if (type === "IEND") break;
    }
    return chunks;
}

export function decodeJson(encoded: string, source: string): { payload: Record<string, unknown>; encoding: MetadataEncoding } {
    const trimmed = encoded.trim();
    try {
        const value = JSON.parse(Buffer.from(trimmed, "base64").toString("utf8")) as unknown;
        if (!value || typeof value !== "object") throw new Error("not object");
        return { payload: value as Record<string, unknown>, encoding: "base64" };
    } catch {
        try {
            const value = JSON.parse(trimmed) as unknown;
            if (!value || typeof value !== "object") throw new Error("Character card metadata is invalid.");
            return { payload: value as Record<string, unknown>, encoding: "json" };
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            throw new Error(`[JSON parse error] ${source}: ${message}`);
        }
    }
}

export function rawCardMetadata(png: Buffer): Map<CardKeyword, string> {
    const found = new Map<CardKeyword, string>();
    for (const chunkInfo of parsePngChunks(png)) {
        if (chunkInfo.type !== "tEXt") continue;
        const chunk = png.subarray(chunkInfo.dataStart, chunkInfo.dataEnd);
        const separator = chunk.indexOf(0);
        if (separator < 0) continue;
        const keyword = chunk.subarray(0, separator).toString("latin1") as CardKeyword;
        if (!CARD_KEYWORDS.includes(keyword)) continue;
        if (!found.has(keyword)) found.set(keyword, chunk.subarray(separator + 1).toString("latin1"));
    }
    return found;
}

function findCharacterCardMetadata(png: Buffer, source = "Character Card PNG metadata"): CharacterCardMetadata {
    const found = rawCardMetadata(png);
    for (const keyword of CARD_KEYWORDS) {
        const encoded = found.get(keyword);
        if (!encoded) continue;
        const decoded = decodeJson(encoded, `${source}#${keyword}`);
        return { keyword, encoding: decoded.encoding, payload: decoded.payload };
    }

    throw new Error("PNG has no SillyTavern character metadata.");
}

export function cardData(payload: Record<string, unknown>): Record<string, unknown> {
    return payload.data && typeof payload.data === "object"
        ? payload.data as Record<string, unknown>
        : payload;
}

function cardExtensions(data: Record<string, unknown>, create = false): Record<string, unknown> | undefined {
    if (data.extensions && typeof data.extensions === "object") {
        return data.extensions as Record<string, unknown>;
    }
    if (!create) return undefined;
    const extensions: Record<string, unknown> = {};
    data.extensions = extensions;
    return extensions;
}

function readYaoriConfig(data: Record<string, unknown>): CharacterCardYaoriConfig | undefined {
    const raw = cardExtensions(data)?.[YAORI_CARD_EXTENSION_KEY];
    if (!raw || typeof raw !== "object") return undefined;
    return structuredClone(raw as CharacterCardYaoriConfig);
}

function crc32(buffer: Buffer): number {
    let crc = 0xffffffff;
    for (const byte of buffer) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit += 1) {
            crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
        }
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

function jsonAsLatin1SafeText(payload: Record<string, unknown>): string {
    return JSON.stringify(payload).replace(/[^\x00-\xff]/g, (char) => {
        return `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`;
    });
}

function encodeMetadata(metadata: CharacterCardMetadata): string {
    if (metadata.encoding === "base64") {
        return Buffer.from(JSON.stringify(metadata.payload), "utf8").toString("base64");
    }
    return jsonAsLatin1SafeText(metadata.payload);
}

export function metadataChunk(metadata: CharacterCardMetadata): Buffer {
    return makeChunk("tEXt", Buffer.concat([
        Buffer.from(metadata.keyword, "latin1"),
        Buffer.from([0]),
        Buffer.from(encodeMetadata(metadata), "latin1"),
    ]));
}

/** Replace the first ccv3/chara chunk of each given keyword; a keyword the PNG lacks is inserted after the existing card chunk. */
function writeMetadataChunks(filePath: string, png: Buffer, metadata: CharacterCardMetadata[]): void {
    const pending = new Map(metadata.map((item) => [item.keyword, item]));
    const present = rawCardMetadata(png);
    const output: Buffer[] = [Buffer.from(png.subarray(0, 8))];
    const chunks = parsePngChunks(png);
    for (const chunkInfo of chunks) {
        const raw = png.subarray(chunkInfo.offset, chunkInfo.chunkEnd);
        const data = png.subarray(chunkInfo.dataStart, chunkInfo.dataEnd);
        const separator = chunkInfo.type === "tEXt" ? data.indexOf(0) : -1;
        const keyword = separator >= 0 ? data.subarray(0, separator).toString("latin1") as CardKeyword : undefined;
        const replacement = keyword ? pending.get(keyword) : undefined;
        if (!replacement) {
            output.push(Buffer.from(raw));
            continue;
        }
        pending.delete(replacement.keyword);
        output.push(metadataChunk(replacement));
        for (const created of [...pending.values()].filter((item) => !present.has(item.keyword))) {
            pending.delete(created.keyword);
            output.push(metadataChunk(created));
        }
    }
    if (pending.size > 0) throw new Error("Character card metadata chunk disappeared while editing.");
    output.push(Buffer.from(png.subarray(chunks.at(-1)!.chunkEnd)));
    const tempPath = `${filePath}.yaori-card-edit.tmp`;
    writeFileDurableSync(tempPath, Buffer.concat(output));
    placeWrittenSync(tempPath, filePath);
}

/** Prefer ccv3; read the legacy chara metadata only when ccv3 is absent. */
export function loadCharacterCardFromPng(filePath: string): CharacterCardRecord {
    const metadata = findCharacterCardMetadata(readFileSync(filePath), filePath);
    const data = cardData(metadata.payload);
    const description = stringField(data, "description");
    const name = data.name;
    if (typeof name !== "string" || !name.trim()) {
        throw new Error("Character card name is empty.");
    }
    // v0.8.15.90 (inefficiency finding 6 of the review of v0.8.15.74): read (and cloned) once, not once to test and once to keep.
    const yaoriConfig = readYaoriConfig(data);
    return {
        keyword: metadata.keyword,
        name: name.trim(),
        description,
        personality: stringField(data, "personality"),
        scenario: stringField(data, "scenario"),
        firstMes: stringField(data, "first_mes"),
        mesExample: stringField(data, "mes_example"),
        alternateGreetings: stringArrayField(data, "alternate_greetings"),
        groupOnlyGreetings: stringArrayField(data, "group_only_greetings"),
        systemPrompt: stringField(data, "system_prompt"),
        postHistoryInstructions: stringField(data, "post_history_instructions"),
        assets: assetsField(data, filePath),
        ...cardInfoOf(data, filePath), // T280
        ...(yaoriConfig ? { yaoriConfig } : {}),
    };
}

/** v0.8.19.238: the lorebook the card carries (character_book of the V2 and V3 specifications); null when it has none. */
export function cardCharacterBook(filePath: string): unknown {
    return cardData(findCharacterCardMetadata(readFileSync(filePath), filePath).payload).character_book ?? null;
}

export type CharacterCardUpdate = {
    name?: string;
    description?: string;
    personality?: string;
    firstMes?: string;
    /** v0.8.13.4: the other card texts (D4C replaces a merged Character's card texts with its SillyTavern card's). */
    scenario?: string;
    systemPrompt?: string;
    postHistoryInstructions?: string;
    mesExample?: string;
    yaoriConfig?: CharacterCardYaoriConfig;
    /** T280: creation_date (Unix seconds) written when the card has none. */
    createdAt?: number;
} & CardFieldsUpdate; // T280: nickname and greetings (card-fields.ts)
/** v0.8.13.4: the optional card texts an update may carry, with their card field names (of any length: v0.8.22.109). */
export const OPTIONAL_CARD_TEXT_FIELDS = { personality: "personality", firstMes: "first_mes", scenario: "scenario", systemPrompt: "system_prompt", postHistoryInstructions: "post_history_instructions", mesExample: "mes_example" } as const;

/** Keys that exist only in the V3 spec and are left out when a V2 chara chunk is derived from ccv3. */
export const V3_ONLY_DATA_KEYS: readonly string[] = [
    "assets", "nickname", "creator_notes_multilingual", "source", "group_only_greetings", "creation_date", "modification_date",
];

function cardSpec(keyword: CardKeyword): { spec: string; spec_version: string } {
    return keyword === "ccv3"
        ? { spec: "chara_card_v3", spec_version: "3.0" }
        : { spec: "chara_card_v2", spec_version: "2.0" };
}

function applyCardUpdate(data: Record<string, unknown>, update: CharacterCardUpdate): void {
    if (update.name !== undefined) data.name = update.name.trim();
    if (update.description !== undefined) data.description = update.description;
    for (const [key, field] of Object.entries(OPTIONAL_CARD_TEXT_FIELDS) as Array<[keyof typeof OPTIONAL_CARD_TEXT_FIELDS, string]>) {
        if (update[key] !== undefined) data[field] = update[key];
    }
    if (update.yaoriConfig !== undefined) {
        const extensions = cardExtensions(data, true)!;
        extensions[YAORI_CARD_EXTENSION_KEY] = structuredClone(update.yaoriConfig);
    }
}

/**
 * Partially update the card metadata while keeping the PNG image body and unknown card fields.
 * The same changed fields are written into both the ccv3 and the chara chunk (a missing one is created),
 * so SillyTavern and other readers never see a stale copy. A V1 (flat) card is rewritten in the V2 shape.
 * Akane Chat specific settings are stored only in data.extensions.yaori.
 */
export function updateCharacterCardInPng(filePath: string, update: CharacterCardUpdate): CharacterCardRecord {
    checkCardUpdate(update);
    const png = readFileSync(filePath);
    const preferred = findCharacterCardMetadata(png, filePath);
    const raw = rawCardMetadata(png);
    const metadata = [...updatedCardChunks(raw, preferred, update, filePath), ...missingCardChunks(raw, cardData(preferred.payload), update)];
    writeMetadataChunks(filePath, png, metadata);
    return loadCharacterCardFromPng(filePath);
}

/** v0.8.22.109 (R24): what an update may not be: an empty description, a name that is not 1-80 characters. */
function checkCardUpdate(update: CharacterCardUpdate): void {
    checkCardFieldsUpdate(update); // T280
    // v0.8.22.109 (T87; CLAUDE.md "no limit on sizes"): the card's texts have no limit on their length (each was at most 200,000 characters)
    if (update.description !== undefined && !update.description.trim()) throw new Error("Character card description must not be empty.");
    if (update.name !== undefined) validateName(update.name.trim(), "Character card");
}

/** v0.8.22.109 (R24): the card's chunks it has (ccv3, chara), each with the update applied (a V1 flat card in the V2 shape). */
function updatedCardChunks(raw: Map<CardKeyword, string>, preferred: CharacterCardMetadata, update: CharacterCardUpdate, filePath: string): CharacterCardMetadata[] {
    const metadata: CharacterCardMetadata[] = [];
    for (const keyword of CARD_KEYWORDS) {
        const encoded = raw.get(keyword);
        if (!encoded) continue;
        const decoded = keyword === preferred.keyword ? preferred : { keyword, ...decodeJson(encoded, `${filePath}#${keyword}`) };
        if (!decoded.payload.data || typeof decoded.payload.data !== "object") {
            decoded.payload = { ...cardSpec(keyword), data: decoded.payload };
        }
        applyCardUpdate(cardData(decoded.payload), update);
        applyCardFieldsUpdate(cardData(decoded.payload), keyword, update, update.createdAt); // T280
        metadata.push(decoded);
    }
    return metadata;
}

/** v0.8.22.109 (R24): the chunks the card lacks (chara, then ccv3), made from the preferred one's data as it is now. */
function missingCardChunks(raw: Map<CardKeyword, string>, source: Record<string, unknown>, update: CharacterCardUpdate): CharacterCardMetadata[] {
    const metadata: CharacterCardMetadata[] = [];
    if (!raw.get("chara")) {
        const data = structuredClone(source);
        for (const key of V3_ONLY_DATA_KEYS) delete data[key];
        metadata.push({ keyword: "chara", encoding: "base64", payload: { ...cardSpec("chara"), data } });
    }
    if (!raw.get("ccv3")) {
        const data = structuredClone(source);
        if (!Array.isArray(data.group_only_greetings)) data.group_only_greetings = [];
        applyCardFieldsUpdate(data, "ccv3", update, update.createdAt); // T280: the V3-only fields a V2 chunk did not take
        metadata.push({ keyword: "ccv3", encoding: "base64", payload: { ...cardSpec("ccv3"), data } });
    }
    return metadata;
}


export function cardMetadataChunks(png: Buffer): Buffer[] {
    const chunks = parsePngChunks(png);
    const result: Buffer[] = [];
    for (const chunkInfo of chunks) {
        if (chunkInfo.type !== "tEXt") continue;
        const data = png.subarray(chunkInfo.dataStart, chunkInfo.dataEnd);
        const separator = data.indexOf(0);
        if (separator < 0) continue;
        const keyword = data.subarray(0, separator).toString("latin1");
        if (!CARD_KEYWORDS.includes(keyword as CardKeyword)) continue;
        result.push(Buffer.from(png.subarray(chunkInfo.offset, chunkInfo.chunkEnd)));
    }
    return result;
}

export function initializeCharacterCardFromTemplate(
    templatePath: string,
    targetPath: string,
    name: string,
    description?: string,
): CharacterCardRecord {
    copyFileSync(templatePath, targetPath);
    return updateCharacterCardInPng(targetPath, {
        name,
        description: description?.trim() || "Character description is not configured yet.",
    });
}

export function updateCharacterYaoriConfigInPng(
    filePath: string,
    yaoriConfig: CharacterCardYaoriConfig,
    name?: string,
): CharacterCardRecord {
    return updateCharacterCardInPng(filePath, { yaoriConfig, ...(name !== undefined ? { name } : {}) });
}


export function stripPngMetadata(png: Buffer): Buffer {
    const chunks = parsePngChunks(png);
    if (!chunks.some((item) => item.type === "IHDR") || !chunks.some((item) => item.type === "IDAT") || !chunks.some((item) => item.type === "IEND")) {
        throw new Error("PNG image is incomplete.");
    }
    const allowed = new Set(["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]);
    return Buffer.concat([
        Buffer.from(png.subarray(0, 8)),
        ...chunks.filter((item) => allowed.has(item.type)).map((item) => Buffer.from(png.subarray(item.offset, item.chunkEnd))),
    ]);
}

/** T279: a picture of the Character's card it can show in a chat as it is (`[[image <name>]]`): its file name, the asset's type and the PNG. */
export type CardPicture = { name: string; type: string; png: Buffer };
/**
 * T279: the card's pictures besides its own picture (the main icon, ccdefault:): each PNG asset (Heaven's Door makes a
 * card's pictures PNG data URLs when it loads the card; card-assets.ts checks each when the card is read) as "<its name>.png";
 * a name used twice gets "-2", "-3". Another asset (a URL, a file that is not a PNG) is not one.
 */
export function cardPictures(assets: readonly CardAsset[]): CardPicture[] {
    const pictures: CardPicture[] = [];
    const taken = new Set<string>();
    for (const asset of assets) {
        if (!asset.uri.startsWith(PNG_DATA_URL)) continue;
        pictures.push({ name: uniquePictureName(pictureBaseName(asset.name), taken), type: asset.type, png: Buffer.from(asset.uri.slice(PNG_DATA_URL.length), "base64") });
    }
    return pictures;
}
/**
 * The asset's name as a file name: the characters a file name cannot have, white space (image-edit.ts reads an image line's words
 * by it, A62-04) and a leading dot become "_", a picture's extension goes.
 */
function pictureBaseName(name: string): string {
    return name.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/gu, "_").replace(/\s+/gu, "_").replace(/^\./u, "_").replace(/\.(png|jpe?g|webp|gif|avif|bmp)$/iu, "");
}
function uniquePictureName(base: string, taken: Set<string>): string {
    for (let n = 1; ; n += 1) {
        const name = `${n === 1 ? base : `${base}-${n}`}.png`;
        if (!taken.has(name.toLowerCase())) { taken.add(name.toLowerCase()); return name; }
    }
}
