import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { storedJson, storedText } from "./stored-file.ts";
import { storedRagDocuments } from "./rag-index.ts";
import { replaceFileDurableSync, writeFileDurableSync } from "./durable-file.ts";
import { randomBytes } from "node:crypto";
import path from "node:path";

/**
 * v0.8.15.0: a Character's RAG documents (data/rag/ in its folder; the Character's own rag.ts reads
 * them when it speaks). Heaven's Door lists, adds, removes and switches them (server.ts routeRag says for which Characters
 * and when). Text and Markdown, of any size (v0.8.22.110, T87: 5 MB each until then). The documents put in every time may together use at most
 * 30% of the smallest context window of the Character's model and its fallbacks (the same rule as the Character).
 *
 * v0.8.15.132 (PDF was asked for from the start; the reading is left to the AI model): a PDF (of any size from v0.8.22.110;
 * it was 10 MB) can be added too. Heaven's Door only stores it (<id>.pdf); the Character reads it with its AI model when
 * it next starts and keeps the reading beside it (<id>.read.md, rag.ts ragReadingFile). Until then the PDF is "not read
 * yet": it has no text and no tokens, so it does not count toward the limit (the Character leaves out an "always"
 * document over the limit, as for any document).
 *
 * v0.8.19.238: a lorebook (.json: SillyTavern's World Info file or a card's character_book) is a document of mode "keyword": the
 * Character gives each entry whole when one of its words is in the newest messages (its lorebook.ts). Its mode is that of its
 * file and cannot be switched; it never counts toward the limit of the documents put in every time. A Character created from a
 * card that carries a lorebook gets it as such a document (its character-provisioning.ts).
 */
export type RagMode = "always" | "search" | "keyword";
type Entry = { id: string; name: string; mode: RagMode; file: string; addedAt: string };
export class RagError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
export const RAG_SHARE = 0.3;
const isPdf = (file: string): boolean => file.endsWith(".pdf");
/** v0.8.19.238: a lorebook is a .json file, and a .json file is a lorebook (the same rule as the Character's rag.ts). */
const isLorebook = (file: string): boolean => file.endsWith(".json");
/** The mode of a listed document: a lorebook's is "keyword"; any other is "search" or "always". */
const modeOf = (item: Entry): RagMode => isLorebook(item.file) ? "keyword" : item.mode === "search" ? "search" : "always";
/** The Character's reading of a PDF document (the same name as rag.ts ragReadingFile). */
const readingFile = (file: string): string => `${file.slice(0, -".pdf".length)}.read.md`;

/** The same local estimate as the Character (cognition-context.ts estimateInputTokens). */
export function estimateTokens(text: string): number {
    let ascii = 0, other = 0;
    for (const c of text) { if (c.codePointAt(0)! < 128) ascii++; else other++; }
    return Math.ceil(ascii / 3 + other * 1.5);
}
/**
 * RAG_SHARE of the AI model's own context window (65536 when not given). v0.8.20.9: no longer of the smallest among it and its
 * fallbacks: the Character judges again for a fallback that answers, and searches for it a document that does not fit it.
 */
export function ragLimitTokens(models: ReadonlyArray<{ id: string; contextWindowTokens?: number }>, modelId: string): number {
    return Math.floor(RAG_SHARE * (models.find((item) => item.id === modelId)?.contextWindowTokens ?? 65536));
}

const dirOf = (directory: string) => path.join(directory, "data", "rag");
/**
 * The registered documents. No index yet: none. v0.8.19.1 (a static analysis given as a reference; reproduced on
 * 0.8.19.0): an index that is there but cannot be read, is not JSON or does not hold what this program writes is an error that
 * names the file, and nothing is written. Until v0.8.19.0 every such case read as "no document", and the next document added
 * wrote a new index over the old one: the documents registered before left the list (their files stayed).
 */
function readEntries(directory: string): Entry[] {
    const file = path.join(dirOf(directory), "index.json");
    // v0.8.22.22 (R10): through the one entry, with the list's shape (storedRagEntries); its error, which names the file, is in the answer
    let entries: Entry[] | null;
    try { entries = storedJson(file, storedRagEntries); }
    catch (error) { throw new RagError(500, "ragIndexUnreadable", `The list of the RAG documents cannot be used: ${error instanceof Error ? error.message : String(error)}. Nothing was changed; put the file right (or move it away to start a new list; the documents themselves are in data/rag/files).`); };
    return entries === null ? [] : entries; // no index yet: no document
}
/** v0.8.22.22 (R10): the list as stored (its one shape: rag-index.ts), each document with the mode this screen gives it. */
function storedRagEntries(value: unknown): Entry[] {
    return storedRagDocuments(value).map((item) => ({ id: item.id, name: item.name, mode: modeOf(item), file: item.file, addedAt: item.addedAt }));
}
function writeEntries(directory: string, entries: readonly Entry[]): void {
    const dir = dirOf(directory);
    mkdirSync(path.join(dir, "files"), { recursive: true });
    replaceFileDurableSync(path.join(dir, "index.json"), `${JSON.stringify({ version: 1, documents: entries }, null, 2)}\n`, "utf8");
}
/** The text of a document; a PDF's is the Character's reading, null while it is not read (or the PDF is newer). */
const textOrNull = (directory: string, entry: Entry): string | null => {
    const files = path.join(dirOf(directory), "files");
    // v0.8.22.22 (R10): through the one entry: no text only when the file is not there (one that could not be read was "no text")
    return isPdf(entry.file) ? pdfReading(files, entry.file) : storedText(path.join(files, entry.file)) ?? "";
};
/** The Character's reading of a PDF; null while there is none, or the PDF is newer than its reading. */
function pdfReading(files: string, file: string): string | null {
    const pdf = path.join(files, file), reading = path.join(files, readingFile(file));
    if (!existsSync(pdf) || !existsSync(reading) || statSync(reading).mtimeMs < statSync(pdf).mtimeMs) return null;
    return storedText(reading);
}
const textOf = (directory: string, entry: Entry): string => textOrNull(directory, entry) ?? "";
const fileBytes = (directory: string, entry: Entry): number => { try { return statSync(path.join(dirOf(directory), "files", entry.file)).size; } catch { return 0; } };

export type RagList = { documents: Array<{ id: string; name: string; mode: RagMode; bytes: number; tokens: number; pdf: boolean; unread: boolean }>; alwaysTokens: number; limitTokens: number };
export function listRag(directory: string, limitTokens: number): RagList {
    const documents = readEntries(directory).map((entry) => {
        const text = textOrNull(directory, entry), pdf = isPdf(entry.file);
        return { id: entry.id, name: entry.name, mode: entry.mode, bytes: pdf ? fileBytes(directory, entry) : Buffer.byteLength(text ?? "", "utf8"), tokens: estimateTokens(text ?? ""), pdf, unread: text === null };
    });
    return { documents, alwaysTokens: documents.filter((item) => item.mode === "always").reduce((sum, item) => sum + item.tokens, 0), limitTokens };
}
/** A document's text (a PDF's: what the Character read from it; unread while it has not). */
export function readRag(directory: string, id: string): { id: string; name: string; content: string; unread: boolean } {
    const entry = readEntries(directory).find((item) => item.id === id);
    if (!entry) throw new RagError(404, "ragNotFound", "No such RAG document.");
    const text = textOrNull(directory, entry);
    return { id: entry.id, name: entry.name, content: text ?? "", unread: text === null };
}
function checkLimit(directory: string, entries: readonly Entry[], limitTokens: number, extra: { id?: string; text?: string }): void {
    const total = entries.filter((item) => item.mode === "always").reduce((sum, item) => sum + estimateTokens(item.id === extra.id && extra.text !== undefined ? extra.text : textOf(directory, item)), 0)
        + (extra.id === undefined && extra.text !== undefined ? estimateTokens(extra.text) : 0);
    if (total > limitTokens) throw new RagError(409, "ragTooLarge", `The documents put in every time would use about ${total} tokens; the limit is about ${limitTokens}.`);
}
/** The bytes of a PDF given as base64 (contentBase64), checked: starting with %PDF- (of any size: v0.8.22.110, T87; it was 10 MB at most). */
function pdfBytes(value: unknown): Buffer {
    if (typeof value !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/u.test(value)) throw new RagError(400, "ragNotPdf", "The PDF must be given as base64 (contentBase64).");
    const bytes = Buffer.from(value, "base64");
    if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new RagError(400, "ragNotPdf", "This file named .pdf is not a PDF file.");
    return bytes;
}
/**
 * v0.8.22.110 (R24: addRag was 17 after T87 took its size checks; split by role, each as before): what is added, read from the
 * request: its name (.md, .txt or .pdf), whether it is a PDF, and its content (the PDF's bytes, or the text).
 */
function ragInputOf(input: { name?: unknown; content?: unknown; contentBase64?: unknown }): { name: string; pdf: boolean; content: string | Buffer } {
    const name = String(input.name ?? "").trim().split(/[\\/]/u).pop() ?? "";
    if (!/\.(?:md|txt|pdf)$/iu.test(name) || name.length > 120) throw new RagError(400, "ragOnlyText", "Only .md, .txt and .pdf files can be added.");
    const pdf = /\.pdf$/iu.test(name);
    if (pdf) return { name, pdf, content: pdfBytes(input.contentBase64) };
    if (typeof input.content !== "string") throw new RagError(400, "ragOnlyText", "The document must be text.");
    return { name, pdf, content: input.content };
}
export function addRag(directory: string, input: { name?: unknown; content?: unknown; contentBase64?: unknown; mode?: unknown }, limitTokens: number, now = new Date()): RagList {
    const { name, pdf, content } = ragInputOf(input);
    const mode: RagMode = input.mode === "search" ? "search" : "always";
    const entries = readEntries(directory);
    // A PDF has no text until the Character reads it, so it is not counted here.
    if (mode === "always" && !pdf) checkLimit(directory, entries, limitTokens, { text: content as string });
    let id: string;
    do { id = `doc-${randomBytes(4).toString("hex")}`; } while (entries.some((item) => item.id === id));
    const file = `${id}${pdf ? ".pdf" : /\.txt$/iu.test(name) ? ".txt" : ".md"}`;
    mkdirSync(path.join(dirOf(directory), "files"), { recursive: true });
    if (pdf) writeFileDurableSync(path.join(dirOf(directory), "files", file), content);
    else writeFileDurableSync(path.join(dirOf(directory), "files", file), content, "utf8");
    writeEntries(directory, [...entries, { id, name, mode, file, addedAt: now.toISOString() }]);
    return listRag(directory, limitTokens);
}
export function setRagMode(directory: string, id: string, mode: unknown, limitTokens: number): RagList {
    const entries = readEntries(directory);
    const entry = entries.find((item) => item.id === id);
    if (!entry) throw new RagError(404, "ragNotFound", "No such RAG document.");
    const next: Entry[] = entries.map((item) => item.id === id ? { ...item, mode: switchedMode(entry, mode) } : item);
    if (mode === "always") checkLimit(directory, next, limitTokens, {});
    writeEntries(directory, next);
    return listRag(directory, limitTokens);
}
/** v0.8.19.238: the mode a document may be switched to: always or search, and never a lorebook's (it is given by its keywords). */
function switchedMode(entry: Entry, mode: unknown): RagMode {
    if (mode !== "always" && mode !== "search") throw new RagError(400, "ragBadMode", "mode must be always or search.");
    if (isLorebook(entry.file)) throw new RagError(400, "ragLorebookMode", "A lorebook is given by its keywords; its mode cannot be switched.");
    return mode;
}
/** v0.8.19.238: the entries of a lorebook given as text: SillyTavern's World Info file ({ entries: {...} }) or a card's character_book ({ entries: [...] }). */
function lorebookEntryCount(content: string): number {
    let raw: unknown;
    try { raw = JSON.parse(content.replace(/^\uFEFF/u, "")); } catch { return 0; }
    const entries = raw && typeof raw === "object" ? (raw as { entries?: unknown }).entries : undefined;
    return entries && typeof entries === "object" ? Object.keys(entries).length : 0;
}
/** v0.8.19.238: adds a lorebook (.json) as a document of mode "keyword" (the Character reads its entries; of any size: v0.8.22.110, T87). */
export function addRagLorebook(directory: string, input: { name?: unknown; content?: unknown }, limitTokens: number, now = new Date()): RagList {
    const name = String(input.name ?? "").trim().split(/[\\/]/u).pop() ?? "";
    if (!/\.json$/iu.test(name) || name.length > 120 || typeof input.content !== "string") throw new RagError(400, "ragOnlyText", "Only .md, .txt, .pdf and .json files can be added.");
    if (!lorebookEntryCount(input.content)) throw new RagError(400, "ragNotLorebook", "This JSON file is not a lorebook (it has no entries).");
    const entries = readEntries(directory);
    let id: string;
    do { id = `doc-${randomBytes(4).toString("hex")}`; } while (entries.some((item) => item.id === id));
    mkdirSync(path.join(dirOf(directory), "files"), { recursive: true });
    writeFileDurableSync(path.join(dirOf(directory), "files", `${id}.json`), input.content, "utf8");
    writeEntries(directory, [...entries, { id, name, mode: "keyword", file: `${id}.json`, addedAt: now.toISOString() }]);
    return listRag(directory, limitTokens);
}
/** v0.8.19.238: a file added from the editor: a lorebook (.json) as such, any other as before (addRag). */
export function addRagDocument(directory: string, input: { name?: unknown; content?: unknown; contentBase64?: unknown; mode?: unknown }, limitTokens: number): RagList {
    return /\.json$/iu.test(String(input.name ?? "").trim()) ? addRagLorebook(directory, input, limitTokens) : addRag(directory, input, limitTokens);
}
export function removeRag(directory: string, id: string, limitTokens: number): RagList {
    const entries = readEntries(directory);
    const entry = entries.find((item) => item.id === id);
    if (!entry) throw new RagError(404, "ragNotFound", "No such RAG document.");
    // v0.8.19.202: the files first, then the list. A file that could not be removed (in use, no right) used to leave the
    // document off the list with its file still there, and nothing on the screen could remove it any more.
    for (const name of isPdf(entry.file) ? [entry.file, readingFile(entry.file)] : [entry.file]) {
        const file = path.join(dirOf(directory), "files", name);
        if (existsSync(file)) rmSync(file, { force: true });
    }
    writeEntries(directory, entries.filter((item) => item.id !== id));
    return listRag(directory, limitTokens);
}
