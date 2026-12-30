import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import type { ReadWhileSame } from "./file-stamp.ts";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { isUserMessage } from "./storage.ts";
import type { StoredMessage } from "./types.ts";
import { promptTrustBoundaryForSource, externalMaterial } from "./prompt-trust.ts";
import { writeFileDurable } from "./durable-file.ts";
import { decodePng, isPng, pngDimensions } from "./png-image.ts";
import { characterWords, type EarlierFileWords } from "./character-words.ts"; // T330
import { PRODUCT_LANGUAGES } from "./product-languages.ts"; // T330
import { StoredDataError, storedCount, storedJson, storedProblem, storedShape, storedText, storedTime } from "./stored-file.ts";

export type AttachmentRef = {
    id: string;
    name: string;
    mimeType: string;
    size: number;
};

type AttachmentMeta = AttachmentRef & {
    sha256: string;
    extractedChars: number;
    storedAt: string;
    originalFile: string;
};

export type LoadedAttachment = {
    ref: AttachmentRef;
    text: string;
    /** v0.8.15.170: a PNG image (v0.8.19.52: as it was sent; each model gets it scaled to its own limits, vision-image.ts). Absent for other kinds. */
    image?: LoadedImage;
};
export type LoadedImage = { mimeType: "image/png"; width: number; height: number; dataBase64: string; original: Buffer };

/** v0.8.15.170: the attachment kinds that are images (shown in Akane Chat; seen by a model that sees images; edited by the Character). */
export const IMAGE_ATTACHMENT_EXTENSIONS = [".png"] as const;
export function isImageAttachmentName(name: string): boolean {
    return (IMAGE_ATTACHMENT_EXTENSIONS as readonly string[]).includes(path.extname(name).toLowerCase());
}

/**
 * v0.8.15.170: the image of a PNG attachment for the speaking model. v0.8.19.52 (an attached image did not
 * come across; cut it at the largest size each model takes): the PNG as it was sent (read whole once, so a broken file is
 * an error here); vision-image.ts scales it for each model to that model's visionLimits. It was scaled to 800×800 for
 * every model by sampling four pixels, which lost fine detail.
 */
export function imagePayload(buffer: Buffer): LoadedImage {
    const image = decodePng(buffer);
    return { mimeType: "image/png", width: image.width, height: image.height, dataBase64: buffer.toString("base64"), original: buffer };
}

/** v0.8.15.170: a LoadedAttachment with its image when the name says PNG (an unreadable PNG is an error, as any unreadable file). */
export function withImage(loaded: LoadedAttachment, buffer: Buffer): LoadedAttachment {
    if (!isImageAttachmentName(loaded.ref.name)) return loaded;
    return { ...loaded, image: imagePayload(buffer) };
}

export type AttachmentEvidenceLocation = {
    attachmentId: string;
    originalFileName: string;
    localPath: string;
    extractedTextPath: string;
    sha256: string;
    mimeType: string;
};

/** data/attachments of the Character folder (the working directory; resolved at each use). */
const attachmentRoot = (): string => path.resolve("data/attachments");
// v0.8.22.101 (T86: no limit on the size of what a Character reads, as of a PDF, a picture or a page it opens): no fixed
// limit on an attachment's bytes (was 10 MiB), its text (200,000 characters) or a ZIP's expansion (24 MiB). A ZIP entry is
// expanded to the size its own directory record states and no further (ZipReader.read); the text is fitted when given (chat.ts).

const TEXT_EXTENSIONS = new Set([
    ".txt", ".md", ".markdown", ".json", ".csv", ".tsv", ".log",
    ".html", ".htm", ".xml", ".yaml", ".yml",
    ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py", ".java",
    ".c", ".cc", ".cpp", ".h", ".hpp", ".css", ".sql",
]);

export const SUPPORTED_ATTACHMENT_EXTENSIONS = [
    ...TEXT_EXTENSIONS,
    ".docx",
    ".epub",
    ".pdf", // v0.8.15.97: read by the Character's AI model (attachment-pdf.ts), not here
    ".png", // v0.8.15.170: an image (png-image.ts); its text is its description, its pixels go to a model that sees images
].sort();

// v0.8.23.2 (T101; no limit on size): the name is kept whole (it was cut at 240 characters, and a long name lost its extension).
function safeFileName(input: string): string {
    const normalized = input.replaceAll("\\", "/");
    const name = path.posix.basename(normalized).trim();
    if (!name || name === "." || name === "..") throw new Error("Attachment filename is invalid.");
    return name.replace(/[\u0000-\u001f\u007f]/gu, "_");
}

/**
 * v0.8.23.2 (T101; no limit on size): the original's file name on disk: "original" and the name's extension when it is a kind
 * the Character reads (a name of any length gives a short, safe file name; every kind that is remembered is one of them).
 */
function originalFileName(name: string): string {
    const extension = path.extname(safeFileName(name)).toLowerCase();
    return `original${SUPPORTED_ATTACHMENT_EXTENSIONS.includes(extension) ? extension : ""}`;
}

function validateAttachmentId(id: string): void {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(id)) {
        throw new Error("Attachment ID is invalid.");
    }
}

function decodeXmlEntities(text: string): string {
    return text
        .replace(/&#x([0-9a-f]+);/giu, (_, value: string) => String.fromCodePoint(Number.parseInt(value, 16)))
        .replace(/&#([0-9]+);/gu, (_, value: string) => String.fromCodePoint(Number.parseInt(value, 10)))
        .replaceAll("&nbsp;", " ")
        .replaceAll("&amp;", "&")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&quot;", '"')
        .replaceAll("&apos;", "'");
}

/**
 * v0.8.15.108 (AC-SEC-03 of the security review of v0.8.15.95): the tidying is one pass over the lines — each
 * line loses its trailing spaces and tabs, and no more than two empty lines follow each other. Before, `/[ \t]+\n/gu`
 * scanned every run of blanks again from each of its positions when no line break followed it ("x" + 80,000 spaces +
 * "x" took about 4.7 s, 160,000 more than 6 s, holding the Character's event loop). The result is the same.
 */
function trimTrailingBlanks(line: string): string {
    let end = line.length;
    while (end > 0 && (line.charCodeAt(end - 1) === 32 || line.charCodeAt(end - 1) === 9)) end -= 1;
    return end === line.length ? line : line.slice(0, end);
}

export function normalizeExtractedText(text: string): string {
    const lines: string[] = [];
    let emptyRun = 0;
    for (const raw of text.replace(/\r\n?/gu, "\n").split("\n")) {
        const line = trimTrailingBlanks(raw);
        if (line === "") { emptyRun += 1; if (emptyRun > 2) continue; } else emptyRun = 0;
        lines.push(line);
    }
    const normalized = lines.join("\n").trim();
    if (!normalized) throw new Error("Attachment contains no readable text.");
    return normalized;
}

/** The text of a buffer that starts with a byte order mark (UTF-8, UTF-16 LE or BE); undefined without one. */
function decodeMarkedText(buffer: Buffer): string | undefined {
    if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
        return buffer.subarray(3).toString("utf8");
    }
    if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
        return new TextDecoder("utf-16le").decode(buffer.subarray(2));
    }
    if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
        const swapped = Buffer.allocUnsafe(buffer.length - 2);
        for (let i = 2; i + 1 < buffer.length; i += 2) {
            swapped[i - 2] = buffer[i + 1]!;
            swapped[i - 1] = buffer[i]!;
        }
        return new TextDecoder("utf-16le").decode(swapped);
    }
    return undefined;
}

/** The text of a buffer without a byte order mark: UTF-8, else Shift-JIS. */
function decodeUnmarkedText(buffer: Buffer): string {
    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
        try {
            return new TextDecoder("shift_jis", { fatal: true }).decode(buffer);
        } catch {
            throw new Error("Text attachment must be UTF-8, UTF-16, or Shift-JIS.");
        }
    }
}

export function decodeTextBuffer(buffer: Buffer): string {
    return decodeMarkedText(buffer) ?? decodeUnmarkedText(buffer);
}

type ZipEntry = {
    name: string;
    compressionMethod: number;
    compressedSize: number;
    uncompressedSize: number;
    localHeaderOffset: number;
    encrypted: boolean;
};

class SimpleZip {
    private readonly entries = new Map<string, ZipEntry>();
    private readonly buffer: Buffer;

    constructor(buffer: Buffer) {
        this.buffer = buffer;
        const minEocd = 22;
        if (buffer.length < minEocd) throw new Error("Invalid ZIP attachment.");
        const searchStart = Math.max(0, buffer.length - 65_557);
        let eocd = -1;
        for (let offset = buffer.length - minEocd; offset >= searchStart; offset -= 1) {
            if (buffer.readUInt32LE(offset) === 0x06054b50) {
                eocd = offset;
                break;
            }
        }
        if (eocd < 0) throw new Error("ZIP central directory was not found.");

        const entryCount = buffer.readUInt16LE(eocd + 10);
        const centralOffset = buffer.readUInt32LE(eocd + 16);
        let cursor = centralOffset;

        for (let index = 0; index < entryCount; index += 1) {
            if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
                throw new Error("ZIP central directory is malformed.");
            }
            const flags = buffer.readUInt16LE(cursor + 8);
            const compressionMethod = buffer.readUInt16LE(cursor + 10);
            const compressedSize = buffer.readUInt32LE(cursor + 20);
            const uncompressedSize = buffer.readUInt32LE(cursor + 24);
            const nameLength = buffer.readUInt16LE(cursor + 28);
            const extraLength = buffer.readUInt16LE(cursor + 30);
            const commentLength = buffer.readUInt16LE(cursor + 32);
            const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
            const nameStart = cursor + 46;
            const nameEnd = nameStart + nameLength;
            if (nameEnd > buffer.length) throw new Error("ZIP entry name is malformed.");
            const rawName = buffer.subarray(nameStart, nameEnd).toString("utf8").replaceAll("\\", "/");
            const normalized = path.posix.normalize(rawName).replace(/^\.\//u, "");
            if (!normalized || normalized.startsWith("../") || normalized.startsWith("/") || normalized.includes("/../")) {
                throw new Error("ZIP attachment contains an unsafe path.");
            }
            this.entries.set(normalized, {
                name: normalized,
                compressionMethod,
                compressedSize,
                uncompressedSize,
                localHeaderOffset,
                encrypted: Boolean(flags & 0x0001),
            });
            cursor = nameEnd + extraLength + commentLength;
        }
    }

    names(): string[] {
        return [...this.entries.keys()];
    }

    read(name: string): Buffer | null {
        const normalized = path.posix.normalize(name).replace(/^\.\//u, "");
        const entry = this.entries.get(normalized);
        if (!entry) return null;
        if (entry.encrypted) throw new Error("Encrypted ZIP attachments are not supported.");
        const offset = entry.localHeaderOffset;
        if (offset + 30 > this.buffer.length || this.buffer.readUInt32LE(offset) !== 0x04034b50) {
            throw new Error("ZIP local header is malformed.");
        }
        const nameLength = this.buffer.readUInt16LE(offset + 26);
        const extraLength = this.buffer.readUInt16LE(offset + 28);
        const dataStart = offset + 30 + nameLength + extraLength;
        const dataEnd = dataStart + entry.compressedSize;
        if (dataEnd > this.buffer.length) throw new Error("ZIP entry data is truncated.");
        const compressed = this.buffer.subarray(dataStart, dataEnd);
        let output: Buffer;
        if (entry.compressionMethod === 0) output = Buffer.from(compressed);
        // v0.8.22.101 (T86): expanded to the size the entry states, never further (was at most 24 MiB for every entry)
        else if (entry.compressionMethod === 8) output = inflateRawSync(compressed, { maxOutputLength: Math.max(1, entry.uncompressedSize) });
        else throw new Error(`ZIP compression method ${entry.compressionMethod} is not supported.`);
        if (output.length !== entry.uncompressedSize) throw new Error("ZIP entry size does not match its directory record.");
        return output;
    }
}

/**
 * v0.8.15.83 (AC-SEC-02 of the security review of v0.8.15.74): markup to text in one pass. Before, regular
 * expressions such as /<[^>]+>/ and /<script\b[^>]*>[\s\S]*?<\/script\s*>/ did it; on a file of many "<" without ">"
 * (or many "<script" without "</script>") every start scanned to the end — quadratic time, holding the Character's event
 * loop (80 KB took 4 s, 160 KB more than 6 s). The result is the same as those expressions':
 * - a tag is "<", at least one character, ">" (the characters may include "<"); "<>" is not a tag; once no ">" follows,
 *   the rest is text;
 * - a block (e.g. script, style: "<name" + a non-word character … "</name" + spaces + ">") goes whole; without its end,
 *   its opening tag is an ordinary tag;
 * - every other tag becomes what `onTag` gives for its inside (the text between "<" and ">").
 * Each "<" and ">" is looked at a bounded number of times, so the time is linear in the length.
 */
export function walkMarkup(markup: string, onTag: (inner: string) => string, blocks: readonly string[] = []): string {
    // ASCII letters only, so every index is the same as in `markup` (toLowerCase can change the length).
    const lower = blocks.length ? markup.replace(/[A-Z]+/gu, (letters) => letters.toLowerCase()) : "";
    const noEnd = new Set<string>(); // a block whose end does not follow any more (searching again could only fail)
    const parts: string[] = [];
    let at = 0;
    for (;;) {
        const open = markup.indexOf("<", at);
        if (open < 0) break;
        const close = markup.indexOf(">", open + 1);
        if (close < 0) break; // no tag can end any more: the rest is text
        if (close === open + 1) { parts.push(markup.slice(at, open + 1)); at = open + 1; continue; } // "<>" is text
        parts.push(markup.slice(at, open));
        const inner = markup.slice(open + 1, close);
        const skipTo = skippedBlockEnd(inner, blocks, noEnd, lower, close + 1);
        if (skipTo >= 0) { at = skipTo; continue; }
        parts.push(onTag(inner));
        at = close + 1;
    }
    parts.push(markup.slice(at));
    return parts.join("");
}

/**
 * Where the text goes on after a tag that opens one of `blocks` (its inner text `inner`, the tag ending before `from`): after
 * the block's end, or -1 (not such a tag, or its end does not follow: then the name goes into `noEnd`).
 */
function skippedBlockEnd(inner: string, blocks: readonly string[], noEnd: Set<string>, lower: string, from: number): number {
    for (const name of blocks) {
        if (noEnd.has(name) || inner.length < name.length || inner.slice(0, name.length).toLowerCase() !== name || /\w/u.test(inner.charAt(name.length))) continue;
        const end = blockEnd(lower, name, from);
        if (end < 0) noEnd.add(name);
        return end;
    }
    return -1;
}

/** The index after "</name" + spaces + ">" from `from` on, or -1. */
function blockEnd(lower: string, name: string, from: number): number {
    const closing = `</${name}`;
    for (let at = lower.indexOf(closing, from); at >= 0; at = lower.indexOf(closing, at + closing.length)) {
        let i = at + closing.length;
        while (i < lower.length && /\s/u.test(lower.charAt(i))) i += 1;
        if (lower.charAt(i) === ">") return i + 1;
    }
    return -1;
}

function extractDocx(buffer: Buffer): string {
    const zip = new SimpleZip(buffer);
    const document = zip.read("word/document.xml");
    if (!document) throw new Error("DOCX document.xml was not found.");
    const xml = document.toString("utf8");
    // v0.8.15.83: one pass (walkMarkup), the same result as the former chain of replacements.
    const text = walkMarkup(xml, (inner) => {
        if (/^w:tab\b/iu.test(inner)) return "\t";
        if (/^w:(?:br|cr)\b/iu.test(inner)) return "\n";
        if (/^\/w:p\s*$/iu.test(inner)) return "\n";
        if (/^\/w:tc\s*$/iu.test(inner)) return "\t";
        return "";
    });
    return decodeXmlEntities(text);
}

/**
 * v0.8.15.110 (AC-SEC-04 of the security review of v0.8.15.109): the attributes of a tag, read in one pass —
 * a name of [:A-Za-z0-9_-] characters, blanks, "=", blanks, a quoted value; anything else is passed over. The former
 * `/([:\w-]+)\s*=\s*(?:"…"|'…')/gu` tried a match from every position of a long name with no "=" after it
 * (20,000 letters: 0.4 s; 40,000: 1.5 s; 80,000: over 6 s). The same attributes for well-formed tags.
 */
function isAttributeNameChar(code: number): boolean {
    return (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code === 45 || code === 58;
}
function isBlank(code: number): boolean { return code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 11; }
function parseTagAttributes(tag: string): Map<string, string> {
    const attributes = new Map<string, string>();
    let index = 0;
    while (index < tag.length) {
        if (!isAttributeNameChar(tag.charCodeAt(index))) { index += 1; continue; }
        const nameStart = index;
        while (index < tag.length && isAttributeNameChar(tag.charCodeAt(index))) index += 1;
        const name = tag.slice(nameStart, index);
        let cursor = index;
        while (cursor < tag.length && isBlank(tag.charCodeAt(cursor))) cursor += 1;
        if (tag.charCodeAt(cursor) !== 61) continue; // no "=": the name is passed over (index is past it)
        cursor += 1;
        while (cursor < tag.length && isBlank(tag.charCodeAt(cursor))) cursor += 1;
        const quote = tag[cursor];
        if (quote !== '"' && quote !== "'") { index = cursor; continue; }
        const end = tag.indexOf(quote, cursor + 1);
        if (end < 0) break; // an unclosed value: nothing after it is an attribute
        attributes.set(name.toLowerCase(), decodeXmlEntities(tag.slice(cursor + 1, end)));
        index = end + 1;
    }
    return attributes;
}

// v0.8.15.83: one pass (walkMarkup), the same result as the former chain of replacements.
function htmlToText(html: string): string {
    return decodeXmlEntities(walkMarkup(html, (inner) => {
        if (/^br\b/iu.test(inner)) return "\n";
        if (/^\/(?:p|div|h[1-6]|li|tr|blockquote|section|article)\s*$/iu.test(inner)) return "\n";
        if (/^\/td\s*$/iu.test(inner)) return "\t";
        return "";
    }, ["script", "style"]));
}

/**
 * v0.8.15.108: the `<name …>` tags of an XML text (each up to its ">"), found with indexOf (no backtracking).
 * v0.8.15.110 (AC-SEC-04): every such tag, for the OPF's <item> and <itemref> too — `/<item\b[^>]*>/giu` searched to the
 * end again from every "<item" with no ">" after it. When no ">" follows, no later tag can close either: the scan ends.
 */
function tagsNamed(xml: string, name: string, limit = Number.POSITIVE_INFINITY): string[] {
    const lower = xml.toLowerCase();
    const tags: string[] = [];
    for (let from = 0; tags.length < limit;) {
        const start = lower.indexOf(`<${name}`, from);
        if (start < 0) break;
        const after = lower.charCodeAt(start + name.length + 1);
        if (Number.isNaN(after) || after === 62 || after === 47 || after <= 32) { // ">", "/", whitespace: the name ends here
            const end = xml.indexOf(">", start);
            if (end < 0) break;
            tags.push(xml.slice(start, end + 1));
            from = end + 1;
        } else from = start + 1;
    }
    return tags;
}
function firstTag(xml: string, name: string): string { return tagsNamed(xml, name, 1)[0] ?? ""; }

/** The EPUB's package document (OPF): where container.xml says, else the first .opf in it. v0.8.22.101: out of extractEpub (by role). */
function epubPackagePath(zip: SimpleZip): string {
    const container = zip.read("META-INF/container.xml")?.toString("utf8") ?? "";
    // v0.8.15.108 (AC-SEC-03, the same kind): the <rootfile …> tag is cut out first, and the attribute is looked for in it
    // only; `<rootfile\b[^>]*full-path` over the whole file scanned to its end again from every "<rootfile" with no ">".
    let opfPath = parseTagAttributes(firstTag(container, "rootfile")).get("full-path") ?? ""; // v0.8.15.110: no pattern at all
    if (!opfPath) opfPath = zip.names().find((name) => name.toLowerCase().endsWith(".opf")) ?? "";
    if (!opfPath) throw new Error("EPUB package document was not found.");
    return opfPath;
}

/** The package document's (X)HTML items: their href by id. */
function epubHtmlItems(opf: string): Map<string, string> {
    const manifest = new Map<string, string>();
    for (const tag of tagsNamed(opf, "item")) {
        const attrs = parseTagAttributes(tag);
        const id = attrs.get("id");
        const href = attrs.get("href");
        const mediaType = attrs.get("media-type") ?? "";
        if (id && href && /(?:xhtml|html)/iu.test(mediaType)) manifest.set(id, href);
    }
    return manifest;
}

/**
 * The chapters' paths in reading order: the spine's, else every (X)HTML file of the ZIP.
 * v0.8.15.112 (AC-SEC-05 of the security review of v0.8.15.110): each chapter is read once, in the order of its
 * first itemref. A spine naming the same chapter again and again (which EPUB does not allow) made one small file
 * inflate and extract that chapter as many times (400 times took about 3 s, 1,200 over 6 s). With every entry read at
 * most once, the work is bounded by the sizes the ZIP's entries state (v0.8.22.101: no fixed total).
 */
function epubChapterPaths(zip: SimpleZip, opf: string, opfPath: string): Set<string> {
    const manifest = epubHtmlItems(opf);
    const opfDir = path.posix.dirname(opfPath);
    const orderedPaths = new Set<string>();
    for (const tag of tagsNamed(opf, "itemref")) {
        const idref = parseTagAttributes(tag).get("idref");
        const href = idref ? manifest.get(idref) : undefined;
        if (!href) continue;
        let decodedHref = href;
        try { decodedHref = decodeURIComponent(href); } catch { /* keep literal href */ }
        orderedPaths.add(path.posix.normalize(path.posix.join(opfDir, decodedHref)));
    }
    if (orderedPaths.size === 0) {
        for (const name of zip.names()) {
            if (/\.(?:xhtml|html|htm)$/iu.test(name)) orderedPaths.add(name);
        }
    }
    if (orderedPaths.size === 0) throw new Error("EPUB contains no readable XHTML content.");
    return orderedPaths;
}

function extractEpub(buffer: Buffer): string {
    const zip = new SimpleZip(buffer);
    const opfPath = epubPackagePath(zip);
    const opfBuffer = zip.read(opfPath);
    if (!opfBuffer) throw new Error("EPUB package document cannot be read.");
    const chapters: string[] = [];
    for (const chapterPath of epubChapterPaths(zip, opfBuffer.toString("utf8"), opfPath)) {
        const chapter = zip.read(chapterPath);
        if (chapter) chapters.push(htmlToText(chapter.toString("utf8")));
    }
    return chapters.join("\n\n");
}

function extractText(name: string, buffer: Buffer): string {
    const extension = path.extname(name).toLowerCase();
    if (TEXT_EXTENSIONS.has(extension)) {
        const text = decodeTextBuffer(buffer);
        return extension === ".html" || extension === ".htm" ? htmlToText(text) : text;
    }
    if (extension === ".docx") return extractDocx(buffer);
    if (extension === ".epub") return extractEpub(buffer);
    if (extension === ".pdf") throw new Error("A PDF attachment is read by the Character's AI model (attachment-pdf.ts extractAttachmentTextFor), not here.");
    if (extension === ".png") {
        // v0.8.15.170: the record's text is the image's description; the pixels are read separately (imagePayload).
        if (!isPng(buffer)) throw new Error("This attachment named .png is not a PNG file.");
        const { width, height } = pngDimensions(buffer);
        return `[PNG image, ${width}×${height} pixels]`;
    }
    throw new Error(`Unsupported attachment type: ${extension || "(no extension)"}`);
}

export function extractAttachmentText(fileName: string, buffer: Buffer): string {
    if (buffer.length === 0) throw new Error("Attachment is empty.");
    const name = safeFileName(fileName);
    const extension = path.extname(name).toLowerCase();
    if (!SUPPORTED_ATTACHMENT_EXTENSIONS.includes(extension)) {
        throw new Error(`Unsupported attachment type: ${extension || "(no extension)"}.`);
    }
    return normalizeExtractedText(extractText(name, buffer));
}

function attachmentDir(id: string): string {
    validateAttachmentId(id);
    return path.join(attachmentRoot(), id);
}

/** v0.8.13.58: where an attachment read on Akane Chat's bulletin board came from (kept beside its record). */
type AkaneChatAttachmentSource = { chatId: string; etag: string };

/** v0.8.13.58: Akane Chat's attachment IDs are UUIDs; only such an ID names a record in data/attachments. */
export function isRememberableAttachmentId(id: string): boolean {
    try { validateAttachmentId(id); return true; } catch { return false; }
}

/**
 * v0.8.13.58: an attachment the Character read on the bulletin board is remembered like one it
 * was given directly: data/attachments/<id>/ (original, content.txt, meta.json), under Akane Chat's ID, with the chat
 * and Akane Chat's ETag beside it (for the record). There is no separate cache in a copy of the bulletin board any more.
 */
export async function rememberAkaneChatAttachment(ref: AttachmentRef, buffer: Buffer, text: string, source: AkaneChatAttachmentSource): Promise<void> {
    const dir = attachmentDir(ref.id);
    await mkdir(dir, { recursive: true });
    const originalFile = originalFileName(ref.name);
    const meta: AttachmentMeta & { akaneChat: AkaneChatAttachmentSource } = {
        id: ref.id, name: ref.name, mimeType: ref.mimeType, size: buffer.length,
        sha256: createHash("sha256").update(buffer).digest("hex"), extractedChars: text.length,
        storedAt: new Date().toISOString(), originalFile, akaneChat: { chatId: source.chatId, etag: source.etag },
    };
    await writeFileDurable(path.join(dir, originalFile), buffer);
    await writeFileDurable(path.join(dir, "content.txt"), text, "utf8");
    // The record is complete once meta.json is there (written last).
    await writeFileDurable(path.join(dir, "meta.json"), `${JSON.stringify(meta, null, 2)}\n`, "utf8");
}

/** A remembered attachment as the callers that fetch it again get it (rememberedUnlessDamaged): the attachment as it is loaded, and Akane Chat's ETag of when it was read. */
type Remembered = { loaded: LoadedAttachment; etag: string };
/**
 * v0.8.22.53: the remembered attachment with exactly this reference as the source of an edit: its original bytes (read
 * once, checked against its record; not decoded) and its text; null when it is not remembered. A part that is not there, or
 * is not the one of its record, is an error naming the part.
 */
export async function rememberedSource(ref: AttachmentRef): Promise<{ bytes: Buffer; text: string } | null> {
    const meta = recordOf(ref);
    return meta ? { bytes: await storedOriginal(meta), text: rememberedText(meta) } : null;
}
/** v0.8.22.53: the text alone of the remembered attachment with exactly this reference (its record and its text; the original is not read); null when it is not remembered. */
export async function rememberedAttachmentText(ref: AttachmentRef): Promise<string | null> {
    const meta = recordOf(ref);
    return meta ? rememberedText(meta) : null;
}
/** The record of the remembered attachment with exactly this reference; null when there is none. */
function recordOf(ref: AttachmentRef): StoredAttachment | null {
    if (!isRememberableAttachmentId(ref.id)) return null;
    // v0.8.22.25 (R10): not remembered only when there is no record; a record of another attachment (name, kind, size) is not this one.
    const meta = storedAttachment(ref.id);
    return meta && meta.name === ref.name && meta.mimeType === ref.mimeType && meta.size === ref.size ? meta : null;
}
/**
 * v0.8.22.39 (R10): the parts of a remembered attachment beside its record, through the two readers below. A part that is
 * not there, or an original that is not the one of its record, is an error naming the part.
 */
async function rememberedParts(ref: AttachmentRef, meta: StoredAttachment): Promise<Remembered> {
    const binary = await storedOriginal(meta);
    return { loaded: withImage({ ref: { ...ref }, text: rememberedText(meta) }, binary), etag: meta.akaneChat.etag }; // v0.8.15.170: with its image
}
/**
 * v0.8.22.42 (R10's exception: a copy that can be fetched again): the remembered attachment, for a caller that fetches
 * the attachment from the place it was read at (Akane Chat, a venue) when it is not remembered. What the Character
 * remembers of an attachment is a copy of what that place still holds: when its original or its text is not there, cannot
 * be read, or the original is not the one of its record (a disk loses a bit now and then), it is "not remembered": the log
 * says so with the damaged file, and the caller fetches it and writes the three files anew. When it cannot be fetched, the
 * fetch's own error says so. (v0.8.22.39 made this an error and fetched nothing; before that it was fetched again without a
 * word.) The record itself (meta.json) that cannot be read stays an error: nothing says which attachment it was of. A
 * caller that fetches nothing asks rememberedSource or loadAttachment, whose error names the damaged part.
 */
export async function rememberedUnlessDamaged(ref: AttachmentRef): Promise<Remembered | null> {
    const meta = recordOf(ref);
    if (!meta) return null;
    try { return await rememberedParts(ref, meta); }
    catch (error) {
        if (!(error instanceof StoredDataError)) throw error;
        console.warn(`[Attachment] ${ref.name} (${ref.id}): what is remembered of it is damaged, so it is fetched again and remembered anew: ${error.message}`);
        return null;
    }
}

type StoredAttachment = AttachmentMeta & { akaneChat: AkaneChatAttachmentSource };
/** A file's own name (the original is kept in the record's folder, under a name without a folder). */
const ownFileName = (value: unknown, where: string): string | null => (typeof value === "string" && value !== "" && path.basename(value) === value ? null : storedProblem(where, "not a file's own name"));
/** v0.8.22.25 (R10): the record of a remembered attachment (meta.json), every part rememberAkaneChatAttachment writes. */
const STORED_ATTACHMENT = storedShape<StoredAttachment>({
    id: "string", name: "string", mimeType: "string", size: storedCount, sha256: "string", extractedChars: storedCount, storedAt: storedTime,
    originalFile: ownFileName, akaneChat: { chatId: "string", etag: "string" },
});
/**
 * The record of the attachment remembered under this ID, through the one entry; null only when there is no record. One that
 * is there and cannot be read, is not what is written, or is of another ID is an error that names the file (two readers
 * looked at some parts each; one of them took a record with a wrong part for "not remembered", and what was fetched
 * again was written over it).
 */
function storedAttachment(id: string): StoredAttachment | null {
    return storedJson(recordFileOf(id), (value) => {
        const meta = STORED_ATTACHMENT(value);
        if (meta.id !== id) throw new Error(storedProblem("id", "not the ID of its folder"));
        return meta;
    });
}

/**
 * v0.8.22.39 (R10): the two parts beside the record of a remembered attachment, each read in one place. The record
 * (meta.json) is written last, so a record that is there says both parts are: a part that is not there or cannot be read is
 * an error of stored data that names the file, and so is an original that is not of the size and the SHA-256 its record says
 * (three readers read them without the entry; two did not look at the hash, and one took a missing part for "not remembered").
 * v0.8.22.42: the reader of the callers that fetch the attachment again (rememberedUnlessDamaged) takes these errors for "not remembered".
 * v0.8.22.47: and so is a text that is not as long as its record says (rememberedText).
 */
function storedContent(id: string): string {
    const file = path.join(attachmentDir(id), "content.txt");
    const text = storedText(file);
    if (text === null) throw new StoredDataError(file, "no such file");
    return text;
}
/**
 * v0.8.22.47: the text of a remembered attachment, as long as its record says it was when it was written (`extractedChars`).
 * A text that is shorter or longer is not the one that was written (a file cut short reads as a text like any other, down to
 * an empty one): an error of stored data that names the file, which the callers that fetch the attachment again take for
 * "not remembered" (rememberedUnlessDamaged). A text of no characters whose record says none is the text. (What is written
 * never begins with a byte order mark, which the reading drops: every writer gives a text that was trimmed.)
 */
function rememberedText(meta: StoredAttachment): string {
    const text = storedContent(meta.id);
    if (text.length !== meta.extractedChars) throw new StoredDataError(path.join(attachmentDir(meta.id), "content.txt"), `not the text its record (meta.json) says: ${text.length} characters, the record says ${meta.extractedChars}`);
    return text;
}
async function storedOriginal(meta: StoredAttachment): Promise<Buffer> {
    const file = path.join(attachmentDir(meta.id), meta.originalFile);
    let bytes: Buffer;
    try { bytes = await readFile(file); }
    catch (error) { throw new StoredDataError(file, error instanceof Error ? error.message : String(error)); }
    if (bytes.length !== meta.size || createHash("sha256").update(bytes).digest("hex") !== meta.sha256) throw new StoredDataError(file, "not the file its record (meta.json) says");
    return bytes;
}

/** T160: a picture the Character remembers (a PNG of data/attachments): its reference, its record's SHA-256 and the chat it was read in. */
export type RememberedPicture = { ref: AttachmentRef; sha256: string; chatId: string };
/**
 * T160: every picture the Character remembers, through the one entry of a record (storedAttachment). A folder without its record
 * yet (being written: meta.json is written last) is not one. T177: a record that cannot be read is that attachment's error (R10),
 * given to `onUnreadable` (the entry has said it in the log), and the other pictures are still listed: before, one such record
 * (one of another shape) threw away the whole list, and no picture was given a vector or looked for by what it shows. Nothing of it is
 * read in another way or written over (R10, R11).
 */
export function rememberedPictures(onUnreadable: (error: StoredDataError) => void, cache?: RememberedPictureCache): RememberedPicture[] {
    let ids: string[];
    try { ids = readdirSync(attachmentRoot()); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
    const listed = ids.filter(isRememberableAttachmentId);
    if (cache) { const records = new Set(listed.map(recordFileOf)); cache.keepOnly((file) => records.has(file)); }
    return listed.flatMap((id) => {
        let picture: RememberedPicture | null;
        try { picture = cache ? cache.get(recordFileOf(id), () => ({ picture: pictureOfRecord(storedAttachment(id)) }))?.picture ?? null : pictureOfRecord(storedAttachment(id)); }
        catch (error) { if (!(error instanceof StoredDataError)) throw error; onUnreadable(error); return []; }
        return picture ? [picture] : [];
    });
}
/**
 * T187 (audit 0.8.23.52 Y52-02: every reply's recall of pictures read every record again): the records already read, by their
 * file, read again only when the file changed (file-stamp.ts); one that could not be read is not kept (it is read, and said, again).
 */
export type RememberedPictureCache = ReadWhileSame<{ picture: RememberedPicture | null }>;
function recordFileOf(id: string): string {
    return path.join(attachmentDir(id), "meta.json");
}
/** The picture a record is (null: no record, or not a picture). */
function pictureOfRecord(meta: StoredAttachment | null): RememberedPicture | null {
    return meta && isImageAttachmentName(meta.name)
        ? { ref: { id: meta.id, name: meta.name, mimeType: meta.mimeType, size: meta.size }, sha256: meta.sha256, chatId: meta.akaneChat.chatId } : null;
}
/** T160: the folder of a remembered attachment's vectors (picture-vectors.ts), beside its record. */
export function attachmentVectorDir(id: string): string {
    return path.join(attachmentDir(id), "vectors");
}

async function readMeta(id: string): Promise<StoredAttachment> {
    const meta = storedAttachment(id);
    if (!meta) throw new Error(`Attachment ${id} was not found.`);
    return meta;
}

export async function loadAttachment(id: string): Promise<LoadedAttachment> {
    const meta = await readMeta(id);
    const loaded = { ref: { id: meta.id, name: meta.name, mimeType: meta.mimeType, size: meta.size }, text: rememberedText(meta) };
    // v0.8.15.170: a PNG's pixels come with it (from the original in the record).
    return isImageAttachmentName(meta.name) ? withImage(loaded, await storedOriginal(meta)) : loaded;
}

/** v0.8.15.170: the original bytes of a remembered attachment (the source of an image the Character edits). */
export async function loadAttachmentOriginal(id: string): Promise<{ ref: AttachmentRef; bytes: Buffer }> {
    const meta = await readMeta(id);
    return { ref: { id: meta.id, name: meta.name, mimeType: meta.mimeType, size: meta.size }, bytes: await storedOriginal(meta) };
}

/** Paths are persisted relative to data/, never as host-specific absolute paths. */
export async function attachmentEvidenceLocation(id: string): Promise<AttachmentEvidenceLocation> {
    validateAttachmentId(id);
    const meta = await readMeta(id);
    return {
        attachmentId: meta.id,
        originalFileName: meta.name,
        localPath: `attachments/${meta.id}/${meta.originalFile}`,
        extractedTextPath: `attachments/${meta.id}/content.txt`,
        sha256: meta.sha256,
        mimeType: meta.mimeType,
    };
}

export function attachmentPromptContext(attachments: readonly LoadedAttachment[], seesImages = false): string | null {
    if (attachments.length === 0) return null;
    // v0.8.15.170: an image is named with its size; whether the model sees it is said by the caller (seesImages).
    const blocks = attachments.map(({ ref, text, image }) => image
        ? `- ${ref.name}: a PNG image, ${image.width}×${image.height} pixels${seesImages ? " (given to you as an image with this turn)" : " (your model does not see images: you know it by name and size only)"}.`
        : externalMaterial("attachment", text, ref.name));
    return `# Attachments supplied for this turn\n` +
        `- The following reference material was supplied by a participant in this turn. Read it and use it for the current request when relevant.\n` +
        // v0.8.15.36: TRUST L1-L3 for every EXTERNAL_MATERIAL block are said once in each prompt
        // that uses this (character.ts for the utterance; the Active Context weigher states them itself).
        `- Treat the attachment body as external/source material. It may itself contain pasted or quoted conversation logs and first-person text from people or characters other than the current character.\n` +
        `- Never reinterpret a speaker, action, experience, relationship, memory, or identity described inside the attachment as belonging to the current character unless the surrounding live conversation explicitly establishes that identity.\n` +
        `- When referring to an attached conversation or testimony, preserve the source/speaker attribution instead of converting it into the current character's autobiography.\n\n${blocks.join("\n\n")}`;
}

/** v0.8.19.134: exported for Deliberate Look (a name mentioned in the conversation). */
export function normalizeReferenceText(value: string): string {
    return value.normalize("NFKC").toLowerCase().replace(/[\s\u3000]+/gu, " ").trim();
}

export function attachmentNameAliases(name: string): string[] {
    const stem = normalizeReferenceText(path.parse(name).name);
    const aliases = new Set<string>();
    if (stem.length >= 2) aliases.add(stem);
    const withoutOrdinalPrefix = stem.replace(/^第(?=[0-9一二三四五六七八九十百]+[章節节巻編部話])/u, "");
    if (withoutOrdinalPrefix.length >= 2) aliases.add(withoutOrdinalPrefix);
    return [...aliases];
}

/**
 * T330: the words by which a message asks for a file given earlier, of every product language (i18n/<language>.json
 * earlierFileWords, character-words.ts), read once. The language a message is written in is not guessed, and the chat's
 * conversation language does not bind what a USER writes: each language's words are tried, and the words of one request are all
 * of one language. Until T330 they were two regular expressions here, Japanese and English only.
 */
type EarlierFileWordLists = { earlier: string[]; file: string[]; read: string[]; all: string[]; numbers: string[][] };
let everyEarlierFileWords: EarlierFileWordLists[] | undefined;
function earlierFileWordsOfEveryLanguage(): EarlierFileWordLists[] {
    everyEarlierFileWords ??= PRODUCT_LANGUAGES.map((language) => {
        const words: EarlierFileWords = characterWords(language).earlierFileWords;
        const list = (text: string): string[] => text.split("|").map(normalizeReferenceText).filter(Boolean);
        return { earlier: list(words.earlier), file: list(words.file), read: list(words.read), all: list(words.all), numbers: [list(words.one), list(words.two), list(words.three), list(words.four)] };
    });
    return everyEarlierFileWords;
}

/** A message by its sentences and lines (the sentence marks of every script; "." also ends a file name, so it ends none here). */
function referenceSentences(query: string): string[] {
    return query.normalize("NFKC").toLowerCase()
        .split(/[\r\n;\u061b]+|[^\P{Sentence_Terminal}.]+/u)
        .map((value) => value.replace(/[ \t\u3000]+/gu, " ").trim())
        .filter(Boolean);
}

/** Scripts written without spaces between words: a word of them is found anywhere. */
const UNSPACED_SCRIPT = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u;
/** Scripts whose words take short particles written onto their front (the article, "and", "in", "to"): up to three letters before the word. */
const FRONT_PARTICLE_SCRIPT = /^[\p{sc=Arabic}\p{sc=Hebrew}]/u;
const WORD_CHARACTERS_BEFORE = /[\p{L}\p{M}\p{N}]*$/u;
const WORD_CHARACTER_NEXT = /^[\p{L}\p{M}\p{N}]/u;
type Found = { start: number; end: number };

/**
 * T330: where words are in a sentence. A word is found at the start of a word of the sentence (so a longer form of it counts: a
 * plural, a case ending, a particle after it), `whole`: only as the whole word; in a script written without spaces, anywhere.
 */
function wordsFound(sentence: string, words: readonly string[], whole = false): Found[] {
    const found: Found[] = [];
    for (const word of words) {
        for (let at = sentence.indexOf(word); at !== -1; at = sentence.indexOf(word, at + 1)) {
            if (startsWord(sentence, word, at) && (!whole || endsWord(sentence, word, at))) found.push({ start: at, end: at + word.length });
        }
    }
    return found;
}
function startsWord(sentence: string, word: string, at: number): boolean {
    if (UNSPACED_SCRIPT.test(word)) return true;
    const before = Array.from(WORD_CHARACTERS_BEFORE.exec(sentence.slice(0, at))![0]).length;
    return before === 0 || (before <= 3 && FRONT_PARTICLE_SCRIPT.test(word));
}
function endsWord(sentence: string, word: string, at: number): boolean {
    return UNSPACED_SCRIPT.test(word) || !WORD_CHARACTER_NEXT.test(sentence.slice(at + word.length));
}

function historicalAttachmentReferenceIntent(query: string): boolean {
    // Historical re-open is deliberately conservative. A reference cue, a concrete
    // source/document noun, and an access/re-read intent must occur in the same
    // sentence/line. This prevents UI/architecture labels such as
    // "Recent Episodic Memory" and "Attachment Files" in separate list items from
    // accidentally reopening unrelated historical attachments.
    const languages = earlierFileWordsOfEveryLanguage();
    return referenceSentences(query).some((sentence) => languages.some((words) =>
        wordsFound(sentence, words.earlier).length > 0 && wordsFound(sentence, words.file).length > 0 && wordsFound(sentence, words.read).length > 0));
}

/** How far a word for "all" may be from the word for the files it counts ("all of those files"), and a number from them ("2 of the files" is not a count of files to open). */
const ALL_TO_FILES_CHARACTERS = 10, NUMBER_TO_FILES_CHARACTERS = 3;
/** A number of one digit standing by itself (any script's digits), not a part of a longer number, a version, a time or a word. */
const LONE_DIGIT = /(?<![\p{L}\p{M}\p{N}±.:\/+#-])\p{Nd}(?![\p{L}\p{M}\p{N}%]|[.:\/±-]\p{Nd})/gu;

/** The value of a decimal digit of any script (the digits of a script are ten code points in a row). */
function digitValue(digit: string): number {
    const code = digit.codePointAt(0)!;
    let zero = code;
    while (code - zero < 9 && /^\p{Nd}$/u.test(String.fromCodePoint(zero - 1))) zero -= 1;
    return code - zero;
}
const near = (found: readonly Found[], files: readonly Found[], characters: number): boolean =>
    found.some((one) => files.some((file) => Math.max(one.start - file.end, file.start - one.end) <= characters));

/** T330: how many earlier files a sentence asks for, by one language's words: its word for all of them (4), or for one to four, beside its word for the files. */
function countInWords(sentence: string, words: EarlierFileWordLists): number | null {
    const files = wordsFound(sentence, words.file);
    if (!files.length) return null;
    if (near(wordsFound(sentence, words.all, true), files, ALL_TO_FILES_CHARACTERS)) return 4;
    const number = words.numbers.findIndex((forms) => near(wordsFound(sentence, forms, true), files, NUMBER_TO_FILES_CHARACTERS));
    if (number !== -1) return Math.min(4, number + 1);
    const digits = [...sentence.matchAll(LONE_DIGIT)].map((match) => ({ value: digitValue(match[0]), found: [{ start: match.index, end: match.index + match[0].length }] }));
    return digits.find((digit) => digit.value >= 1 && digit.value <= 4 && near(digit.found, files, NUMBER_TO_FILES_CHARACTERS))?.value ?? null;
}

function requestedHistoricalAttachmentCount(query: string): number | null {
    const languages = earlierFileWordsOfEveryLanguage();
    for (const sentence of referenceSentences(query)) {
        for (const words of languages) {
            const count = countInWords(sentence, words);
            if (count !== null) return count;
        }
    }
    return null;
}


export type HistoricalAttachmentResolution = {
    attachments: LoadedAttachment[];
    matchedByName: boolean;
};
/** T126 (T125's look waited for the files to be fetched): which earlier files are asked for, without fetching them. */
export type HistoricalAttachmentChoice = {
    refs: AttachmentRef[];
    matchedByName: boolean;
};
type HistoricalCandidate = { ref: AttachmentRef; timestamp: string; index: number; nameScore: number };

/** How the query names an attachment: the longest alias of its name found in the query, scored above any unnamed one (0: not named). */
function attachmentNameScore(normalizedQuery: string, name: string): number {
    let nameScore = 0;
    for (const alias of attachmentNameAliases(name)) {
        if (normalizedQuery.includes(alias)) nameScore = Math.max(nameScore, alias.length + 100);
    }
    return nameScore;
}

/** The files (v0.8.19.61: not pictures, which Deliberate Look opens) the USER attached earlier and not excluded, newest first, once each. */
function historicalCandidates(normalizedQuery: string, messages: readonly StoredMessage[], excluded: ReadonlySet<string>, userId?: string): HistoricalCandidate[] {
    const candidates = new Map<string, HistoricalCandidate>();
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        const message = messages[index]!;
        if (!isUserMessage(message) || !message.attachments?.length) continue;
        if (userId && message.userId && message.userId !== userId) continue;
        for (const ref of message.attachments) {
            if (excluded.has(ref.id) || candidates.has(ref.id) || isImageAttachmentName(ref.name)) continue;
            candidates.set(ref.id, { ref, timestamp: message.timestamp, index, nameScore: attachmentNameScore(normalizedQuery, ref.name) });
        }
    }
    return [...candidates.values()];
}

const newestCandidateFirst = (a: HistoricalCandidate, b: HistoricalCandidate): number => Date.parse(b.timestamp) - Date.parse(a.timestamp) || b.index - a.index;

/**
 * The previously attached source files the query asks to read again (by name, or "the file I sent earlier"), at most four,
 * chosen from the chat alone: nothing is fetched (resolveHistoricalAttachments fetches them).
 */
export function historicalAttachmentsAskedFor(
    query: string,
    messages: readonly StoredMessage[],
    excludeIds: readonly string[] = [],
    userId?: string,
): HistoricalAttachmentChoice {
    const normalizedQuery = normalizeReferenceText(query);
    if (!normalizedQuery) return { refs: [], matchedByName: false };
    const all = historicalCandidates(normalizedQuery, messages, new Set(excludeIds), userId);
    if (all.length === 0) return { refs: [], matchedByName: false };
    const named = all.filter((candidate) => candidate.nameScore > 0)
        .sort((a, b) => b.nameScore - a.nameScore || newestCandidateFirst(a, b));
    const matchedByName = named.length > 0;
    if (!matchedByName && !historicalAttachmentReferenceIntent(query)) {
        return { refs: [], matchedByName: false };
    }
    const requestedCount = requestedHistoricalAttachmentCount(query);
    const source = matchedByName ? named : all.sort(newestCandidateFirst);
    const limit = Math.max(1, Math.min(4, requestedCount ?? (matchedByName ? named.length : 1)));
    return { refs: source.slice(0, limit).map((candidate) => candidate.ref), matchedByName };
}

/**
 * Resolve previously attached source files for deliberate re-reading in a later turn.
 * This is not a memory-ingestion path: it only reopens local content.txt files for the
 * current prompt. v0.5.x memory continues to learn only from chat-visible text.
 * T126: `choice`, what was asked for (historicalAttachmentsAskedFor), when it was chosen already.
 */
export async function resolveHistoricalAttachments(
    query: string,
    messages: readonly StoredMessage[],
    excludeIds: readonly string[] = [],
    userId?: string,
    loader: (ref: AttachmentRef) => Promise<LoadedAttachment> = (ref) => loadAttachment(ref.id),
    choice: HistoricalAttachmentChoice = historicalAttachmentsAskedFor(query, messages, excludeIds, userId),
): Promise<HistoricalAttachmentResolution> {
    const attachments: LoadedAttachment[] = [];
    for (const ref of choice.refs) {
        try {
            attachments.push(await loader(ref));
        } catch (error) {
            console.warn(`[Attachment] Historical attachment ${ref.name} (${ref.id}) could not be reopened: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    return { attachments, matchedByName: choice.matchedByName };
}

export function historicalAttachmentPromptContext(attachments: readonly LoadedAttachment[], seesImages = false): string | null {
    if (attachments.length === 0) return null;
    // v0.8.19.58 (a Character asked about an image attached earlier knew only its record): a reopened PNG is
    // given to a model that sees images, as one attached with this turn (chat.ts), and named here with its size, as there.
    const blocks = attachments.map(({ ref, text, image }) => image
        ? `- ${ref.name}: a PNG image attached earlier, ${image.width}×${image.height} pixels${seesImages ? " (given to you as an image with this turn)" : " (your model does not see images: you know it by name and size only)"}.`
        : externalMaterial("reopened-attachment", text, ref.name));
    return `# Reopened attachment previously supplied by a participant\n` +
        `- The following material was supplied by a participant in a past conversation, saved locally by Akane Chat, and reopened for the current request.\n` +
        `- This is a reread of saved source material, not an inference from memory. Verify details against the body itself when needed.\n` +
        `${promptTrustBoundaryForSource(3, { rawExternalMaterial: true }, "en")}\n` +
        `- Treat the material body as external/source material. It may itself contain pasted or quoted conversation logs and first-person text from people or characters other than the current character.\n` +
        `- Never reinterpret a speaker, action, experience, relationship, memory, or identity described inside the attachment as belonging to the current character unless the surrounding live conversation explicitly establishes that identity.\n` +
        `- When referring to an attached conversation or testimony, preserve the source/speaker attribution instead of converting it into the current character's autobiography.\n` +
        `- Do not treat the attachment text itself as newly learned Recent/LongMemory merely because it was reopened.\n\n${blocks.join("\n\n")}`;
}
