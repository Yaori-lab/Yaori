import { createHash } from "node:crypto";

/**
 * Yaori IDs for migrated items: derived from the source name (stable for the same source item), made of letters,
 * digits, '-' and '_' (at most 64), and never one already used (compared without case, like Yaori does).
 * A name with no usable letters (e.g. Japanese) becomes "<prefix>-<hash of the source key>".
 */
export const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/u;
/** Names Windows reserves for devices (any case): never used as an ID (a derived one gets a suffix, e.g. con-2). */
export const WINDOWS_RESERVED_ID = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/iu;
export function sanitizeId(text: string): string {
    return text.normalize("NFKD").replace(/[̀-ͯ]/gu, "").replace(/[^A-Za-z0-9_-]+/gu, "-").replace(/-{2,}/gu, "-").replace(/^[-_]+|[-_]+$/gu, "").toLowerCase().slice(0, 56);
}
export function deriveId(name: string, sourceKey: string, prefix: string, taken: Set<string>): string {
    let base = sanitizeId(name);
    if (base.length < 2) base = `${prefix}-${createHash("sha256").update(sourceKey).digest("hex").slice(0, 8)}`;
    let id = base;
    for (let n = 2; taken.has(id.toLowerCase()) || id.toLowerCase() === "user" || WINDOWS_RESERVED_ID.test(id); n += 1) id = `${base.slice(0, 60)}-${n}`;
    taken.add(id.toLowerCase());
    return id;
}

/** Akane Chat's chat titles: 1-120 characters, no control characters. */
export const MAX_CHAT_TITLE = 120;
/**
 * The title of a migrated chat: the SillyTavern chat file name (without its extension), control characters and runs
 * of white space made one space, trimmed, at most 120 characters (never cutting a character in half); the fallback
 * (the Character's or group's name) when nothing is left.
 */
export function chatTitle(fileName: string, fallback: string): string {
    const clean = (text: string) => {
        let value = text.replace(/[\u0000-\u001f\u007f\s]+/gu, " ").trim();
        if (value.length > MAX_CHAT_TITLE) {
            value = value.slice(0, MAX_CHAT_TITLE);
            if (/[\ud800-\udbff]$/u.test(value)) value = value.slice(0, -1);
            value = value.trim();
        }
        return value;
    };
    return clean(fileName) || clean(fallback) || "SillyTavern";
}
