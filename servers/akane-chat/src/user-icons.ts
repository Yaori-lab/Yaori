/**
 * v0.8.19.121: a picture of the user's own choosing for an API key's row, an AI model, a company (the
 * provider: shown for its keys and models that have none of their own) and an image partner. The product ships no other
 * company's logo and fetches none: without a picture the pull-downs stay as they were (their text only; an image partner's own
 * /icons/image-partner-*.svg).
 * v0.8.19.126: an API key's row has no picture of its own: its icon is its company's brand icon.
 *
 * v0.8.19.123 (think of it as objects, and of where the original is): a picture is kept beside the original of what
 * it pictures, once. The API keys (.env), the AI models and their companies (config/models.json) are IC-Source's, so their
 * pictures are in IC-Source's config/icons/; the image partners are Akane Chat's (config/image-partners.json), so theirs are in
 * Akane Chat's config/icons/. Heaven's Door keeps none: its pages read and change them through Akane Chat's API (/api/chat).
 * One PNG a picture, named by its kind and its key (the key as hexadecimal UTF-8, so any model ID makes a safe file name). The
 * screen makes the picture a small square before it is sent (user-icons.js); here it is checked again (a PNG, at most
 * MAX_USER_ICON_SIDE pixels a side) and kept without its metadata (no name, no source of the file). Nothing leaves this PC.
 */
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";
import { replaceFileDurableSync } from "./durable-file.ts";
import { isPng, pngDimensions } from "./png-image.ts";

// v0.8.19.126 (an API key's icon is its company's brand icon): no picture of a key's row apart from its company's
export const USER_ICON_KINDS = ["model", "provider", "imagePartner"] as const;
export type UserIconKind = (typeof USER_ICON_KINDS)[number];
/** v0.8.19.123: where a kind's pictures are, beside the originals (`sourceDir`: IC-Source's folder; Akane Chat's own config/). */
export function userIconDirOf(kind: UserIconKind, sourceDir: string, chatDir = path.resolve("config", "icons")): string {
    return kind === "imagePartner" ? chatDir : path.join(sourceDir, "config", "icons");
}
/** The screen sends a square of USER_ICON_SIZE (user-icons.js); a larger one is refused. Its bytes have no limit (v0.8.22.110.1; it was 1 MiB). */
export const MAX_USER_ICON_SIDE = 256;
const KEY_RULES: Record<UserIconKind, RegExp> = {
    model: /^[^\u0000-\u001f\u007f]{1,200}$/u, // an AI model's ID in models.json (custom ones too)
    provider: /^[a-z][a-z0-9_-]{0,39}$/u, // a company: an AI model's provider (openai, sakana, local, ...)
    imagePartner: /^img-[a-f0-9]{12}$/u,
};
const FILE_NAME = /^(model|provider|imagePartner)-((?:[0-9a-f]{2})+)\.png$/u;

export class UserIconError extends Error {
    readonly status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
}

export function isUserIconKind(value: string): value is UserIconKind {
    return (USER_ICON_KINDS as readonly string[]).includes(value);
}

/** The file name of a picture: `<kind>-<key as hexadecimal UTF-8>.png`. */
export function userIconFileName(kind: string, key: string): string {
    if (!isUserIconKind(kind)) throw new UserIconError(404, "Unknown kind of picture.");
    if (!KEY_RULES[kind].test(key)) throw new UserIconError(400, "The picture's key is not valid.");
    return `${kind}-${Buffer.from(key, "utf8").toString("hex")}.png`;
}

function parsed(fileName: string): { kind: UserIconKind; key: string } | null {
    const match = FILE_NAME.exec(fileName);
    if (!match) return null;
    return { kind: match[1] as UserIconKind, key: Buffer.from(match[2]!, "hex").toString("utf8") };
}

/** The key a request names as hexadecimal UTF-8 (so an AI model's ID with "/" or ".." passes any URL as it is). */
export function userIconKeyOfHex(hex: string): string {
    if (!/^(?:[0-9a-f]{2}){1,800}$/u.test(hex)) throw new UserIconError(400, "The picture's key is not valid.");
    return Buffer.from(hex, "hex").toString("utf8");
}

/** Every kept picture: kind → key → its revision (the file's time, for the screens' caches). */
export function listUserIcons(dir: string): Record<UserIconKind, Record<string, string>> {
    const out: Record<UserIconKind, Record<string, string>> = { model: {}, provider: {}, imagePartner: {} };
    if (!existsSync(dir)) return out;
    for (const name of readdirSync(dir).sort()) {
        const item = parsed(name);
        if (item) out[item.kind][item.key] = String(Math.round(statSync(path.join(dir, name)).mtimeMs));
    }
    return out;
}

function checkedIcon(png: Buffer): Buffer {
    if (!isPng(png)) throw new UserIconError(400, "The picture must be a PNG file.");
    let size: { width: number; height: number };
    try { size = pngDimensions(png); } catch { throw new UserIconError(400, "The picture is not a valid PNG file."); }
    if (!(size.width >= 1 && size.height >= 1 && size.width <= MAX_USER_ICON_SIDE && size.height <= MAX_USER_ICON_SIDE)) throw new UserIconError(400, `The picture must be at most ${MAX_USER_ICON_SIDE}x${MAX_USER_ICON_SIDE} pixels.`);
    try { return keptChunks(png); } catch { throw new UserIconError(400, "The picture is not a valid PNG file."); }
}

/** The picture's chunks without its texts and other metadata (the same chunks as a user's picture keeps). */
function keptChunks(png: Buffer): Buffer {
    const kept = new Set(["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]), parts: Buffer[] = [png.subarray(0, 8)], seen = new Set<string>();
    for (let offset = 8; offset < png.length;) {
        if (offset + 12 > png.length) throw new Error("PNG: a chunk is cut off.");
        const length = png.readUInt32BE(offset), type = png.toString("latin1", offset + 4, offset + 8), end = offset + 12 + length;
        if (end > png.length) throw new Error("PNG: a chunk is cut off.");
        if (kept.has(type)) { parts.push(png.subarray(offset, end)); seen.add(type); }
        offset = end;
        if (type === "IEND") break;
    }
    if (!["IHDR", "IDAT", "IEND"].every((type) => seen.has(type))) throw new Error("PNG image is incomplete.");
    return Buffer.concat(parts);
}

/** Keeps (or replaces) a picture; returns its revision. */
export function saveUserIcon(kind: string, key: string, png: Buffer, dir: string): { kind: string; key: string; revision: string } {
    const name = userIconFileName(kind, key);
    const data = checkedIcon(png);
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, name);
    replaceFileDurableSync(file, data);
    return { kind, key, revision: String(Math.round(statSync(file).mtimeMs)) };
}

/** Removes a picture; false when there was none. */
export function removeUserIcon(kind: string, key: string, dir: string): boolean {
    const file = path.join(dir, userIconFileName(kind, key));
    if (!existsSync(file)) return false;
    unlinkSync(file);
    return true;
}

/** The file of `/user-icons/<file name>` (only a kept picture's name), or null. */
export function userIconFile(fileName: string, dir: string): string | null {
    if (!parsed(fileName)) return null;
    const file = path.join(dir, fileName);
    return existsSync(file) ? file : null;
}

