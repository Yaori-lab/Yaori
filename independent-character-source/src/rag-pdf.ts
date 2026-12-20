/**
 * v0.8.15.132 (PDF was asked for from the start; the reading is left to the AI model): the PDF documents of RAG are read by
 * the Character's own AI model that reads PDFs, the way a PDF attachment is (attachment-pdf.ts extractAttachmentTextFor),
 * once: what the model wrote is kept next to the PDF (rag.ts ragReadingFile) and is the document from then on. A PDF is
 * read again only when it is newer than its reading. Done when the Character starts (Heaven's Door adds documents while
 * the Character is a book), one PDF after another. A PDF that cannot be read (no model that reads PDFs, too large, not a
 * PDF) is logged and left out; it is tried again at the next start. v0.8.22.58: a damaged reading (rag.ts pdfReadingOf) is
 * read again too, at the start, and at once when a reply finds it while the Character runs (rag.ts whenPdfReadingDamaged).
 * Kept apart from rag.ts so that the speech path does not load the model modules.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { extractAttachmentTextFor } from "./attachment-pdf.ts";
import { replaceFileDurableSync } from "./durable-file.ts";
import { isRagPdf, pdfReadingOf, RAG_DIR, ragReadingFile, readRagEntries, type RagDocumentEntry } from "./rag.ts";

export type RagPdfReader = (characterId: string, fileName: string, buffer: Buffer) => Promise<string>;

/**
 * The PDF documents without a reading to use: none, one older than the PDF, or (v0.8.22.58) a damaged one (`damaged`).
 * Only reads: what is damaged is said by a reply (rag.ts documentTextSaying), not here.
 */
export function unreadRagPdfs(root = process.cwd()): UnreadPdf[] {
    const dir = path.join(root, RAG_DIR);
    return readRagEntries(root).flatMap((entry) => unreadPdf(dir, entry));
}
type UnreadPdf = RagDocumentEntry & { damaged: boolean };
/** v0.8.22.58: the entry as a PDF without a reading to use (one, with whether its reading is damaged), or none. */
function unreadPdf(dir: string, entry: RagDocumentEntry): UnreadPdf[] {
    if (!isRagPdf(entry.file) || !existsSync(path.join(dir, "files", entry.file))) return [];
    const reading = pdfReadingOf(dir, entry.file);
    return "text" in reading ? [] : [{ ...entry, damaged: "damage" in reading }];
}

/**
 * The PDFs without a reading to use are read by the AI model, one after another, and their readings written (also over a
 * damaged one: v0.8.22.58). One run at a time: ragPdfRuns runs it.
 */
export async function readRagPdfs(
    characterId: string,
    root = process.cwd(),
    read: RagPdfReader = extractAttachmentTextFor,
): Promise<{ read: number; failed: number }> {
    const dir = path.join(root, RAG_DIR);
    let done = 0, failed = 0;
    for (const entry of unreadRagPdfs(root)) if (await readOne(characterId, dir, entry, read)) done++; else failed++;
    return { read: done, failed };
}
/** One PDF read by the AI model and its reading written; false when it was not (said by notRead). */
async function readOne(characterId: string, dir: string, entry: UnreadPdf, read: RagPdfReader): Promise<boolean> {
    const started = Date.now();
    try {
        const text = (await read(characterId, entry.name, readFileSync(path.join(dir, "files", entry.file)))).trim();
        if (!text) throw new Error("The model wrote nothing.");
        // v0.8.22.58: renamed over the reading, so a damaged one that cannot be opened (permissions, a link) is replaced too
        replaceFileDurableSync(path.join(dir, "files", ragReadingFile(entry.file)), `${text}\n`, "utf8");
        console.log(`[RAG] read the PDF document ${entry.name}: ${text.length} characters in ${Math.round((Date.now() - started) / 1000)} s`);
        return true;
    } catch (error) {
        notRead(entry, error);
        return false;
    }
}
/**
 * v0.8.22.58: the Character's reading of its PDF documents, then what follows it (the vectors): one run at a time. Asked
 * while a run goes on (a reply found a damaged reading: rag.ts whenPdfReadingDamaged), it runs once more when that run ends,
 * so nothing asked is dropped and nothing is read twice at once. The answer is settled when no run is left.
 * The Character's start asks first (server.ts), and gives the same asking to whenPdfReadingDamaged.
 */
export function ragPdfRuns(characterId: string, then: () => unknown, root = process.cwd(), read: RagPdfReader = extractAttachmentTextFor): () => Promise<void> {
    let running: Promise<void> | null = null, again = false;
    const runs = async (): Promise<void> => {
        // `running` is let go in the same turn as the last look at `again`: an asking after it starts a new run
        try { do { again = false; await ragPdfRun(characterId, then, root, read); } while (again); }
        finally { running = null; }
    };
    return () => {
        if (running) { again = true; return running; }
        running = runs();
        return running;
    };
}
/** One run: the PDFs read, then `then`; a failure of either is said in the log (no one waits for the answer). */
async function ragPdfRun(characterId: string, then: () => unknown, root: string, read: RagPdfReader): Promise<void> {
    try { await readRagPdfs(characterId, root, read); }
    catch (error) { console.error(`[ERROR] [RAG] reading the PDF documents failed: ${error instanceof Error ? error.message : String(error)}`); }
    try { await then(); }
    catch (error) { console.error(`[ERROR] [RAG] the documents were not given their vectors: ${error instanceof Error ? error.message : String(error)}`); }
}
/**
 * A PDF that the model did not read is left out until it is. One that had a reading (damaged: v0.8.22.58) is an error
 * in the log, the reading could not be made again; one never read yet is a warning, as before (tried again at the next start).
 */
function notRead(entry: { name: string; damaged: boolean }, error: unknown): void {
    const why = error instanceof Error ? error.message : String(error);
    if (entry.damaged) console.error(`[ERROR] [RAG] the damaged reading of the PDF document ${entry.name} could not be made again by the AI model; it is left out (tried again at the next start): ${why}`);
    else console.warn(`[RAG] the PDF document ${entry.name} could not be read; it is left out until it is (tried again at the next start): ${why}`);
}
