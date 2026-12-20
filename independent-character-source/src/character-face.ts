/**
 * v0.8.19.73 (the Character should know its own face, the picture it is shown as in the chat window, and draw from it
 * its expressions, souvenir photographs of a season or a trip, and illustrations for a story; it is given when the Character, in
 * its utterance, wants to draw itself): the Character's face as a reference image for its image model. Akane Chat shows a
 * Character by its card image without the card's text (independent-character-handshake.ts independentCharacterPublicAvatar), so
 * the face is that picture: the card PNG without its metadata (the card's description and settings never go to the image model),
 * sent at its own size, within the one limit of a Character's picture (character-picture.ts).
 */
import { readFileSync } from "node:fs";
import { stripPngMetadata } from "./character-card.ts";
import { getCharacterCardPathForAdmin } from "./config.ts";
import { referenceImage, type ReferenceImage } from "./image-generation.ts";

/** The Character's face (its card image without the card's text), checked as a reference image; an error says why it cannot be given. */
export function characterFaceReference(characterId: string, read: (filePath: string) => Buffer = readFileSync): ReferenceImage {
    const what = "your face (the picture you are shown as in the chat)";
    const { filePath } = getCharacterCardPathForAdmin(characterId);
    let face: Buffer;
    try { face = stripPngMetadata(read(filePath)); }
    catch (error) { throw new Error(`${what} could not be read (${error instanceof Error ? error.message : String(error)})`); }
    return referenceImage(face, what);
}
