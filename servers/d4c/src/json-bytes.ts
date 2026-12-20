import { constants } from "node:buffer";

/**
 * T145 (the audit of 0.8.23.16.3, Y16-03; CLAUDE.md 4: no limit on size): JSON read from its UTF-8 bytes. A text no longer
 * than a string can be is parsed whole (JSON.parse); a longer one (V8 makes no string over MAX_STRING_LENGTH, about 512 MiB)
 * is parsed value by value from the bytes, so only the values it holds are made, never the whole text as one string.
 */
export function parseJsonBytes(bytes: Buffer): unknown {
    return bytes.length <= constants.MAX_STRING_LENGTH ? JSON.parse(bytes.toString("utf8")) : parseJsonPieces(bytes);
}

type Reader = { bytes: Buffer; at: number };
const SPACE: ReadonlySet<number> = new Set([0x20, 0x09, 0x0a, 0x0d]);
const QUOTE = 0x22, BACKSLASH = 0x5c, COMMA = 0x2c, COLON = 0x3a;
const OPEN_OBJECT = 0x7b, CLOSE_OBJECT = 0x7d, OPEN_ARRAY = 0x5b, CLOSE_ARRAY = 0x5d;

/** The same values as JSON.parse, made from the bytes a value at a time (each string and literal parsed by JSON.parse). */
export function parseJsonPieces(bytes: Buffer): unknown {
    const reader: Reader = { bytes, at: 0 };
    const value = readValue(reader);
    skipSpace(reader);
    if (reader.at !== bytes.length) throw new SyntaxError(`Unexpected data after the JSON value at byte ${reader.at}`);
    return value;
}
function skipSpace(reader: Reader): void {
    while (SPACE.has(reader.bytes[reader.at]!)) reader.at += 1;
}
function readValue(reader: Reader): unknown {
    skipSpace(reader);
    const byte = reader.bytes[reader.at];
    if (byte === OPEN_OBJECT) return readObject(reader);
    if (byte === OPEN_ARRAY) return readArray(reader);
    if (byte === QUOTE) return readString(reader);
    return readLiteral(reader);
}
/** After a member: true when a comma says another follows, false at the closing byte. */
function another(reader: Reader, close: number): boolean {
    skipSpace(reader);
    const byte = reader.bytes[reader.at];
    reader.at += 1;
    if (byte === COMMA) return true;
    if (byte === close) return false;
    throw new SyntaxError(`Unexpected byte at ${reader.at - 1}`);
}
/** True (and past it) when the container closes at once. */
function closesAt(reader: Reader, close: number): boolean {
    reader.at += 1;
    skipSpace(reader);
    if (reader.bytes[reader.at] !== close) return false;
    reader.at += 1;
    return true;
}
function readObject(reader: Reader): Record<string, unknown> {
    const object: Record<string, unknown> = {};
    if (closesAt(reader, CLOSE_OBJECT)) return object;
    do {
        skipSpace(reader);
        const key = readString(reader);
        skipSpace(reader);
        if (reader.bytes[reader.at] !== COLON) throw new SyntaxError(`Expected ':' at byte ${reader.at}`);
        reader.at += 1;
        // as JSON.parse: "__proto__" is an own key, never the prototype
        Object.defineProperty(object, key, { value: readValue(reader), enumerable: true, writable: true, configurable: true });
    } while (another(reader, CLOSE_OBJECT));
    return object;
}
function readArray(reader: Reader): unknown[] {
    const array: unknown[] = [];
    if (closesAt(reader, CLOSE_ARRAY)) return array;
    do array.push(readValue(reader)); while (another(reader, CLOSE_ARRAY));
    return array;
}
function readString(reader: Reader): string {
    const { bytes } = reader;
    if (bytes[reader.at] !== QUOTE) throw new SyntaxError(`Expected a string at byte ${reader.at}`);
    let end = reader.at + 1;
    while (end < bytes.length && bytes[end] !== QUOTE) end += bytes[end] === BACKSLASH ? 2 : 1;
    if (end >= bytes.length) throw new SyntaxError("Unterminated string");
    const value = JSON.parse(bytes.toString("utf8", reader.at, end + 1)) as string;
    reader.at = end + 1;
    return value;
}
/** A number, true, false or null: the bytes up to the next separator, parsed by JSON.parse (which refuses anything else). */
function readLiteral(reader: Reader): unknown {
    const { bytes } = reader;
    let end = reader.at;
    while (end < bytes.length && !SPACE.has(bytes[end]!) && bytes[end] !== COMMA && bytes[end] !== CLOSE_ARRAY && bytes[end] !== CLOSE_OBJECT) end += 1;
    if (end === reader.at) throw new SyntaxError(`Unexpected byte at ${reader.at}`);
    const value: unknown = JSON.parse(bytes.toString("latin1", reader.at, end));
    reader.at = end;
    return value;
}
