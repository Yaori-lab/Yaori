import { existsSync } from "node:fs";
import { loadCharacterCardFromPng, type CharacterCardRecord } from "./character-card.ts";
import { StoredDataError } from "./stored-file.ts";

/**
 * v0.8.22.37 (R10): a Character Card as stored data, for whoever reads the card of this Character. Null only when there is
 * no such file. A file that is there and cannot be read, or is not a Character Card (not a PNG, no card in it, a card
 * without a name: character-card.ts refuses each), is an error of stored data naming the file. Each reader had a catch of
 * its own, and went on without the card (the built-in description, no instructions, the default card, no budget).
 */
export function storedCharacterCard(filePath: string): CharacterCardRecord | null {
    if (!existsSync(filePath)) return null;
    try { return loadCharacterCardFromPng(filePath); }
    catch (error) { throw new StoredDataError(filePath, error instanceof Error ? error.message : String(error)); }
}

/** A card that whoever asks cannot go on without: no file is the error of stored data too. */
export function requiredCharacterCard(filePath: string): CharacterCardRecord {
    const card = storedCharacterCard(filePath);
    if (!card) throw new StoredDataError(filePath, "there is no such Character Card");
    return card;
}

/** For a catch that says more about another failure: the error of stored data goes on as it is (it names its file). */
export function passStoredDataError(error: unknown): void {
    if (error instanceof StoredDataError) throw error;
}
