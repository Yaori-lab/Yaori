import { MIMEType } from "node:util";

export type ResearchTextDecoding = {
    text: string;
    encoding: string;
    encodingSource: "bom" | "http-charset" | "html-meta" | "xml-declaration" | "xml-signature" | "utf-8-default";
};

export class ResearchTextDecodingError extends Error {
    constructor(message: string) {
        super(`Autonomous Research text decoding failed: ${message}`);
        this.name = "ResearchTextDecodingError";
    }
}

const PRESCAN_BYTES = 1024;

function bytePrefix(bytes: Uint8Array): string {
    // One byte per character: inspect ASCII declarations without decoding body bytes.
    return Buffer.from(bytes.subarray(0, PRESCAN_BYTES)).toString("latin1");
}

function mimeParts(contentType: string): { type: string; charset: string | null } {
    try {
        const mime = new MIMEType(contentType);
        return { type: mime.essence.toLowerCase(), charset: mime.params.get("charset") };
    } catch {
        throw new ResearchTextDecodingError("invalid Content-Type header");
    }
}

function hasPrefix(bytes: Uint8Array, prefix: readonly number[]): boolean {
    return bytes.length >= prefix.length && prefix.every((value, index) => bytes[index] === value);
}

function bomEncoding(bytes: Uint8Array): string | null {
    // UTF-32 must not be mistaken for a UTF-16LE BOM or ASCII with embedded NULs.
    if (hasPrefix(bytes, [0xff, 0xfe, 0, 0]) || hasPrefix(bytes, [0, 0, 0xfe, 0xff])) {
        throw new ResearchTextDecodingError("UTF-32 is not supported by the research decoder");
    }
    if (hasPrefix(bytes, [0xef, 0xbb, 0xbf])) return "utf-8";
    if (hasPrefix(bytes, [0xff, 0xfe])) return "utf-16le";
    if (hasPrefix(bytes, [0xfe, 0xff])) return "utf-16be";
    return null;
}

function decoderFor(label: string): TextDecoder {
    try {
        return new TextDecoder(label.trim(), { fatal: true });
    } catch {
        throw new ResearchTextDecodingError(`unsupported charset ${JSON.stringify(label.slice(0, 80))}`);
    }
}

function attributes(text: string): Map<string, string> {
    const attrs = new Map<string, string>();
    const pattern = /([^\t\n\f\r />=]+)(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"([^"]*)"|'([^']*)'|([^\t\n\f\r >]+)))?/gu;
    for (const match of text.matchAll(pattern)) {
        const name = match[1]!.toLowerCase();
        // HTML duplicate attributes keep the first occurrence.
        if (!attrs.has(name)) attrs.set(name, match[2] ?? match[3] ?? match[4] ?? "");
    }
    return attrs;
}

/** The index just past the comment opening at index, or -1 when it does not close within the prefix. */
function commentEnd(prefix: string, index: number): number {
    const end = prefix.indexOf("-->", index + 4);
    return end < 0 ? -1 : end + 3;
}

/** The index of the ">" closing the tag that opens at start (quoted values may hold ">"), or -1 when it is not within the prefix. */
function tagEnd(prefix: string, start: number): number {
    let quote = "";
    for (let end = start + 1; end < prefix.length; end++) {
        const ch = prefix[end]!;
        if (quote) { if (ch === quote) quote = ""; }
        else if (ch === '"' || ch === "'") quote = ch;
        else if (ch === ">") return end;
    }
    return -1;
}

/** The index just past the closing tag of a raw-text element, or -1 when it does not close within the prefix. */
function rawTextEnd(prefix: string, name: string, index: number): number {
    const closing = new RegExp(`</${name}[\\t\\n\\f\\r ]*>`, "igu");
    closing.lastIndex = index;
    return closing.exec(prefix) ? closing.lastIndex : -1;
}

/** The charset a meta tag declares, by its charset attribute or by its Content-Type pragma; undefined when it declares none. */
function metaCharset(attributeText: string): string | undefined {
    const attrs = attributes(attributeText);
    const direct = attrs.get("charset");
    if (direct !== undefined) return direct;
    if (attrs.get("http-equiv")?.trim().toLowerCase() !== "content-type") return undefined;
    const content = attrs.get("content");
    if (!content) return undefined;
    // Legacy pragma syntax is itself a MIME Content-Type value.
    try {
        return new MIMEType(content).params.get("charset") ?? undefined;
    } catch { /* not an encoding declaration */ }
    return undefined;
}

const RAW_TEXT_ELEMENTS = ["script", "style", "title", "textarea"];

function htmlCharset(prefix: string): string | null {
    // Bounded declaration scanner, not a browser/DOM or a body-encoding guesser.
    let index = 0;
    while ((index = prefix.indexOf("<", index)) !== -1) {
        if (prefix.startsWith("<!--", index)) {
            index = commentEnd(prefix, index);
            if (index < 0) return null;
            continue;
        }
        const end = tagEnd(prefix, index);
        if (end < 0) return null;
        const tag = prefix.slice(index + 1, end);
        index = end + 1;
        const name = /^([a-z][a-z0-9:-]*)(?=[\t\n\f\r /]|$)/iu.exec(tag)?.[1]?.toLowerCase();
        if (!name) continue;
        if (RAW_TEXT_ELEMENTS.includes(name)) {
            index = rawTextEnd(prefix, name, index);
            if (index < 0) return null;
            continue;
        }
        if (name !== "meta") continue;
        const charset = metaCharset(tag.slice(name.length));
        if (charset !== undefined) return charset;
    }
    return null;
}

// T54 (R24): the XML document's encoding, by step (signatures refused, the UTF-16 signature, the declaration's text, its label).
function xmlEncoding(bytes: Uint8Array): { label: string; source: ResearchTextDecoding["encodingSource"] } | null {
    refuseUnsupportedXmlSignature(bytes);
    const signature = xmlUtf16Signature(bytes);
    const label = xmlDeclaredLabel(xmlDeclarationText(bytes, signature));
    if (signature) {
        if (label && label.toLowerCase() !== "utf-16" && decoderFor(label).encoding !== signature) {
            throw new ResearchTextDecodingError("XML declaration conflicts with UTF-16 byte signature");
        }
        return { label: signature, source: "xml-signature" };
    }
    if (label?.toLowerCase() === "utf-16") {
        throw new ResearchTextDecodingError("XML UTF-16 has no BOM or byte-order signature");
    }
    return label ? { label, source: "xml-declaration" } : null;
}
/** A UTF-32 or EBCDIC byte signature, which is not read. */
function refuseUnsupportedXmlSignature(bytes: Uint8Array): void {
    if (hasPrefix(bytes, [0, 0, 0, 0x3c]) || hasPrefix(bytes, [0x3c, 0, 0, 0]) ||
        hasPrefix(bytes, [0, 0, 0x3c, 0]) || hasPrefix(bytes, [0, 0x3c, 0, 0]) ||
        hasPrefix(bytes, [0x4c, 0x6f, 0xa7, 0x94])) {
        throw new ResearchTextDecodingError("unsupported XML UTF-32/EBCDIC byte signature");
    }
}
/** The UTF-16 byte order an XML declaration's first characters show without a BOM; null for none. */
function xmlUtf16Signature(bytes: Uint8Array): "utf-16be" | "utf-16le" | null {
    return hasPrefix(bytes, [0, 0x3c, 0, 0x3f]) ? "utf-16be" : hasPrefix(bytes, [0x3c, 0, 0x3f, 0]) ? "utf-16le" : null;
}
/** The document's first bytes as text, enough for its declaration: by the UTF-16 signature, or byte by byte. */
function xmlDeclarationText(bytes: Uint8Array, signature: "utf-16be" | "utf-16le" | null): string {
    if (!signature) return bytePrefix(bytes);
    // Only declaration syntax is needed; do not decode a truncated multibyte body.
    let prefix = "";
    for (let i = 0; i + 1 < Math.min(bytes.length, PRESCAN_BYTES); i += 2) {
        prefix += String.fromCharCode(signature === "utf-16le"
            ? bytes[i]! | (bytes[i + 1]! << 8) : (bytes[i]! << 8) | bytes[i + 1]!);
    }
    return prefix;
}
/** The encoding an XML declaration names; undefined for none. */
function xmlDeclaredLabel(prefix: string): string | undefined {
    const declaration = /^<\?xml[\t\r\n ]([\s\S]*?)\?>/u.exec(prefix)?.[1];
    return declaration?.match(/(?:^|[\t\r\n ])encoding[\t\r\n ]*=[\t\r\n ]*(["'])([A-Za-z][A-Za-z0-9._-]*)\1/u)?.[2];
}

type EncodingChoice = { label: string; encodingSource: ResearchTextDecoding["encodingSource"] };

/** Classify the Content-Type essence into the formats that have their own charset rules. */
function documentFormat(type: string): "html" | "xml" | "json" | "other" {
    if (type === "text/html") return "html";
    if (type === "application/xml" || type === "text/xml" || type.endsWith("+xml")) return "xml";
    if (type === "application/json" || type.endsWith("+json")) return "json";
    return "other";
}

/** JSON is always UTF-8: reject a conflicting BOM or charset and report what confirmed it. */
function jsonEncoding(bom: string | null, charset: string | null): EncodingChoice {
    if (bom && bom !== "utf-8") throw new ResearchTextDecodingError("JSON requires UTF-8");
    if (charset !== null && decoderFor(charset).encoding !== "utf-8") {
        throw new ResearchTextDecodingError("JSON declares a non-UTF-8 charset");
    }
    const encodingSource = bom ? "bom" : charset !== null ? "http-charset" : "utf-8-default";
    return { label: "utf-8", encodingSource };
}

/** Use the HTTP charset; an XML "utf-16" label needs a byte-order signature for its endianness. */
function httpCharsetEncoding(bytes: Uint8Array, charset: string, xml: boolean): EncodingChoice {
    if (!xml || charset.trim().toLowerCase() !== "utf-16") return { label: charset, encodingSource: "http-charset" };
    const detected = xmlEncoding(bytes);
    if (!detected || !detected.label.startsWith("utf-16")) {
        throw new ResearchTextDecodingError("XML UTF-16 has no BOM or byte-order signature");
    }
    return { label: detected.label, encodingSource: "http-charset" };
}

/** Use an HTML meta charset from the prescan, mapped the way HTML requires. */
function htmlMetaEncoding(bytes: Uint8Array): EncodingChoice | null {
    const declared = htmlCharset(bytePrefix(bytes));
    if (declared === null) return null;
    // HTML meta UTF-16 declarations mean UTF-8; actual UTF-16 needs a BOM/HTTP label.
    const label = declared.trim().toLowerCase() === "x-user-defined" ? "windows-1252" : declared;
    const canonical = decoderFor(label).encoding;
    return { label: canonical === "utf-16le" || canonical === "utf-16be" ? "utf-8" : label, encodingSource: "html-meta" };
}

/** Use the XML declaration or byte signature when the document has one. */
function xmlDeclaredEncoding(bytes: Uint8Array): EncodingChoice | null {
    const declared = xmlEncoding(bytes);
    return declared ? { label: declared.label, encodingSource: declared.source } : null;
}

/** Pick the label by precedence: BOM > HTTP charset > format-specific declaration > strict UTF-8. */
function chooseEncoding(bytes: Uint8Array, type: string, charset: string | null): EncodingChoice {
    const format = documentFormat(type);
    const bom = bomEncoding(bytes);
    if (format === "json") return jsonEncoding(bom, charset);
    if (bom) return { label: bom, encodingSource: "bom" };
    if (charset !== null) return httpCharsetEncoding(bytes, charset, format === "xml");
    const declared = format === "html" ? htmlMetaEncoding(bytes)
        : format === "xml" ? xmlDeclaredEncoding(bytes) : null;
    if (declared) return declared;
    return { label: "utf-8", encodingSource: "utf-8-default" };
}

/** Decode strictly with the chosen label; malformed bytes and NUL characters are errors. */
function decodeStrict(bytes: Uint8Array, choice: EncodingChoice): ResearchTextDecoding {
    const { encodingSource } = choice;
    const decoder = decoderFor(choice.label);
    let text: string;
    try {
        text = decoder.decode(bytes);
    } catch {
        throw new ResearchTextDecodingError(`invalid byte sequence for ${decoder.encoding} (${encodingSource})`);
    }
    if (text.includes("\u0000")) throw new ResearchTextDecodingError("decoded text contains NUL characters");
    return { text, encoding: decoder.encoding, encodingSource };
}

/** Decode once, before extraction, hashing, Evidence or Claim construction.
 * BOM > HTTP charset > format-specific declaration > strict UTF-8.
 * HTML meta is scanned in the first 1024 bytes. No locale/LLM charset guessing.
 * XHTML is XML, not HTML. JSON follows UTF-8 per RFC 8259.
 */
export function decodeResearchText(bytes: Uint8Array, contentType: string): ResearchTextDecoding {
    const { type, charset } = mimeParts(contentType);
    return decodeStrict(bytes, chooseEncoding(bytes, type, charset));
}
