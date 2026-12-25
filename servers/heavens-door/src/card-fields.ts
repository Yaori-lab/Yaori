/**
 * T280 (Character Card V3 texts): the card's fields that Yaori reads besides its texts, and the ones the editor writes. This
 * file is the same file in Heaven's Door (servers/heavens-door/src) and the Character (independent-character-source/src),
 * byte-identical in both (R13; each reads its own character-card.ts and card-assets.ts by the same names).
 *
 * - nickname: what the Character is called ({{char}} becomes it; the name stays the Character's name).
 * - creator_notes, creator_notes_multilingual, source: the card author's notes and where the card came from; shown only.
 * - creation_date, modification_date (Unix seconds, UTC): written when the card is made (kept when it has one) and when it
 *   is exported; shown only.
 * The V3-only fields are written into the ccv3 chunk only: a V2 (chara) chunk does not have them.
 */
import { readFileSync } from "node:fs";
import { pictureWithCardChunks, withFreshCcv3 } from "./card-assets.ts";
import { V3_ONLY_DATA_KEYS, cardData, cardMetadataChunks, decodeJson, metadataChunk, rawCardMetadata, type CardKeyword, type CharacterCardMetadata } from "./character-card.ts";

/** The card's information: its nickname, the author's notes (by language), its sources and its dates (null: none). */
export type CardInfo = {
    nickname: string;
    creatorNotes: string;
    creatorNotesMultilingual: Record<string, string>;
    source: string[];
    creationDate: number | null;
    modificationDate: number | null;
};

/** What the editor changes of the card besides its texts (absent: unchanged). */
export type CardFieldsUpdate = {
    nickname?: string;
    alternateGreetings?: string[];
    groupOnlyGreetings?: string[];
};

/** The update's names and the card's field names. */
const UPDATE_FIELDS = { nickname: "nickname", alternateGreetings: "alternate_greetings", groupOnlyGreetings: "group_only_greetings" } as const;

/** A field of the card: absent is "" / null; another type is an error naming the field (R10). */
function textOf(data: Record<string, unknown>, key: string, source: string): string {
    const value = data[key];
    if (value === undefined) return "";
    if (typeof value !== "string") throw new Error(`${source}: the Character Card's ${key} is not a text.`);
    return value;
}
function dateOf(data: Record<string, unknown>, key: string, source: string): number | null {
    const value = data[key];
    if (value === undefined) return null;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new Error(`${source}: the Character Card's ${key} is not a date (Unix seconds).`);
    return Math.floor(value);
}
function textsOf(data: Record<string, unknown>, key: string, source: string): string[] {
    const value = data[key];
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) throw new Error(`${source}: the Character Card's ${key} is not a list of texts.`);
    return (value as string[]).filter((item) => item.trim() !== "");
}
function notesByLanguage(data: Record<string, unknown>, source: string): Record<string, string> {
    const notes = data.creator_notes_multilingual;
    if (notes === undefined) return {};
    if (!notes || typeof notes !== "object" || Array.isArray(notes) || Object.values(notes).some((note) => typeof note !== "string")) {
        throw new Error(`${source}: the Character Card's creator_notes_multilingual is not texts by language.`);
    }
    return Object.fromEntries(Object.entries(notes as Record<string, string>).filter((entry) => entry[1].trim() !== ""));
}

/** The card's information as the card has it (absent fields are none; a field of another type is an error naming the card's file `source`, R10). */
export function cardInfoOf(data: Record<string, unknown>, source: string): CardInfo {
    return {
        nickname: textOf(data, "nickname", source).trim(),
        creatorNotes: textOf(data, "creator_notes", source),
        creatorNotesMultilingual: notesByLanguage(data, source),
        source: textsOf(data, "source", source),
        creationDate: dateOf(data, "creation_date", source),
        modificationDate: dateOf(data, "modification_date", source),
    };
}

/** An update whose fields are not texts (the greetings: lists of texts) is an error naming the field. */
export function checkCardFieldsUpdate(update: CardFieldsUpdate): void {
    if (update.nickname !== undefined && typeof update.nickname !== "string") throw new Error("Character card nickname must be a text.");
    for (const key of ["alternateGreetings", "groupOnlyGreetings"] as const) {
        const value = update[key];
        if (value !== undefined && (!Array.isArray(value) || value.some((item) => typeof item !== "string"))) throw new Error(`Character card ${key} must be a list of texts.`);
    }
}

/**
 * The update written into one chunk's data. An empty nickname takes the field out; the empty greetings are left out.
 * `createdAt` (Unix seconds) is written as creation_date only when the card has none.
 */
export function applyCardFieldsUpdate(data: Record<string, unknown>, keyword: CardKeyword, update: CardFieldsUpdate, createdAt?: number): void {
    for (const [key, field] of Object.entries(UPDATE_FIELDS) as Array<[keyof typeof UPDATE_FIELDS, string]>) {
        const value = update[key];
        // the V3-only fields (character-card.ts's list) are not in a V2 chunk
        if (value === undefined || (keyword === "chara" && V3_ONLY_DATA_KEYS.includes(field))) continue;
        if (typeof value === "string") {
            if (value.trim()) data[field] = value.trim(); else delete data[field];
        } else data[field] = value.filter((item) => item.trim() !== "");
    }
    if (createdAt !== undefined && keyword === "ccv3" && dateOf(data, "creation_date", "the card") === null) data.creation_date = Math.floor(createdAt);
}

/** What the editor shows of a card besides its description, personality and first_mes (the GET of a Character's card). */
export function cardEditorFields(card: CardInfo & { scenario: string; alternateGreetings: string[]; groupOnlyGreetings: string[] }): CardInfo & { scenario: string; alternateGreetings: string[]; groupOnlyGreetings: string[] } {
    const { nickname, creatorNotes, creatorNotesMultilingual, source, creationDate, modificationDate, scenario, alternateGreetings, groupOnlyGreetings } = card;
    return { nickname, creatorNotes, creatorNotesMultilingual, source, creationDate, modificationDate, scenario, alternateGreetings, groupOnlyGreetings };
}

/** The nickname and greetings of a request (a PUT of the card's texts): what it does not name is left out; another type is an error. */
export function cardFieldsUpdateOf(body: Record<string, unknown>): CardFieldsUpdate {
    const update: CardFieldsUpdate = {};
    for (const key of Object.keys(UPDATE_FIELDS) as Array<keyof typeof UPDATE_FIELDS>) if (body[key] !== undefined) (update as Record<string, unknown>)[key] = body[key];
    checkCardFieldsUpdate(update);
    return update;
}

/** The card's PNG as exported: its ccv3 with modification_date `now` (Unix seconds); a card without ccv3 is as it is. */
export function exportedCardPng(png: Buffer, now: number, source = "the Character Card"): Buffer {
    const encoded = rawCardMetadata(png).get("ccv3");
    if (!encoded) return png;
    const v3: CharacterCardMetadata = { keyword: "ccv3", ...decodeJson(encoded, `${source}#ccv3`) };
    cardData(v3.payload).modification_date = Math.floor(now);
    return pictureWithCardChunks(png, withFreshCcv3(cardMetadataChunks(png), metadataChunk(v3)));
}

/** The card file as exported (see exportedCardPng), read now. */
export function exportedCardFile(filePath: string, now = Date.now() / 1000): Buffer {
    return exportedCardPng(readFileSync(filePath), now, filePath);
}
