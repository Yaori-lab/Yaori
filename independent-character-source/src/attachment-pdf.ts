/**
 * v0.8.15.97 (the Character reads txt, md and PDF where it is; decided in v0.8.15.59, PDF left out
 * of v0.8.15.67 for want of a reader): a PDF attachment — from Akane Chat or a Misskey note — is read the way Autonomous
 * Research reads PDFs (research-pdf-reader.ts readPdfForResearch): the file is given to one of the Character's AI models
 * that reads PDFs (Claude, GPT, Gemini; its own route first, then its helper route), section by section, and the notes
 * it writes are the attachment's text. Without such a model (or for a file larger than it takes) it is an error the
 * caller logs, and the Character speaks without that file. Every other kind is attachments.ts extractAttachmentText.
 * Kept apart from attachments.ts so the reading of text files does not load the model modules.
 */
import path from "node:path";
import { extractAttachmentText, normalizeExtractedText } from "./attachments.ts";
import { readPdfForResearch } from "./research-pdf-reader.ts";

export async function extractAttachmentTextFor(
    characterId: string,
    fileName: string,
    buffer: Buffer,
    readPdf: typeof readPdfForResearch = readPdfForResearch,
): Promise<string> {
    if (path.extname(fileName).toLowerCase() !== ".pdf") return extractAttachmentText(fileName, buffer);
    if (buffer.length === 0) throw new Error("Attachment is empty.");
    if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("This attachment named .pdf is not a PDF file.");
    const result = await readPdf({ characterId, url: `attachment:///${encodeURIComponent(path.basename(fileName))}`, title: path.basename(fileName), bytes: buffer });
    return normalizeExtractedText(result.content);
}
