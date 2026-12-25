/**
 * T281: how a lorebook entry is read and how its words match (SillyTavern's World Info file, a card's character_book with
 * Character Card V3's fields, the chat's lorebook as Akane Chat keeps it). The same file is used by the Character
 * (independent-character-source/src/lorebook-entries.ts: which entries a reply is given) and Akane Chat's lorebook window
 * (servers/akane-chat/public/chat-lorebook.js: reading a file into entries, and why an expression is not valid), so the two
 * agree. Nothing is imported here.
 */

/** SillyTavern's default order of an entry. */
export const DEFAULT_LOREBOOK_ORDER = 100;
/** As many entries a lorebook as are read. */
export const MAX_LOREBOOK_ENTRIES = 2000;
/** As many words an entry as are read. */
export const MAX_LOREBOOK_KEYS = 64;

const text = (value) => (typeof value === "string" ? value : "");
/** A list of words: an array whose items may each be a "," list (`whole`: a regular expression's words, whose comma is not a list's). */
export function lorebookWords(raw, whole = false) {
    return (Array.isArray(raw) ? raw : []).flatMap((item) => (whole ? [text(item)] : text(item).split(",")))
        .map((item) => item.trim()).filter((item) => item !== "").slice(0, MAX_LOREBOOK_KEYS);
}
/** Whether the entry's words are regular expressions (Character Card V3's use_regex). */
export const lorebookUsesRegex = (entry) => entry.use_regex === true;
/** The words of an entry: `key` (World Info file) or `keys` (character_book, Yaori). */
export const lorebookKeys = (entry) => lorebookWords(Array.isArray(entry.keys) ? entry.keys : entry.key, lorebookUsesRegex(entry));
/** Its second words: `secondary_keys` (character_book, Yaori) or `keysecondary` (World Info file); none with regular expressions. */
export const lorebookSecondaryKeys = (entry) => (lorebookUsesRegex(entry) ? [] : lorebookWords(Array.isArray(entry.secondary_keys) ? entry.secondary_keys : entry.keysecondary));
/** Whether a word of the second words must appear too; a World Info file's selectiveLogic other than 0 (AND ANY) is not V3's. */
export const lorebookSelective = (entry) => entry.selective === true && (entry.selectiveLogic === undefined || entry.selectiveLogic === 0);
/** Whether case is compared: `case_sensitive` (character_book, Yaori) or `caseSensitive` (World Info file; null: not). */
export const lorebookCaseSensitive = (entry) => entry.case_sensitive === true || entry.caseSensitive === true;
/** Whether the entry is on: `enabled` (character_book, Yaori) or `disable` (World Info file). */
export const lorebookEnabled = (entry) => (typeof entry.enabled === "boolean" ? entry.enabled : entry.disable !== true);
/** Its order: `order` (World Info file, Yaori) or `insertion_order` (character_book); the lower is given first. */
export function lorebookOrder(entry) {
    const value = typeof entry.order === "number" ? entry.order : entry.insertion_order;
    return typeof value === "number" && Number.isFinite(value) ? value : DEFAULT_LOREBOOK_ORDER;
}

/**
 * A word of an entry that uses regular expressions, as an expression compared with the text in NFKC (width is never compared):
 * "/pattern/flags" (SillyTavern, RisuAI) or the pattern alone. Case is the entry's `case_sensitive` whatever the flags say (an
 * "i" among them too); "g" and "y" are not used. Its reason when it is not valid (such an entry is not used at all).
 */
export function lorebookRegex(key, caseSensitive) {
    const normalized = key.normalize("NFKC");
    const slashed = /^\/([^]+)\/([a-z]*)$/u.exec(normalized);
    const flags = (slashed ? slashed[2].replace(/[gyi]/gu, "") : "") + (caseSensitive ? "" : "i");
    try { return new RegExp(slashed ? slashed[1] : normalized, flags.includes("u") || flags.includes("v") ? flags : `${flags}u`); }
    catch (error) { return { problem: error instanceof Error ? error.message : String(error) }; }
}
/** Why a word of an entry that uses regular expressions is not a valid one ("" when it is). */
export function lorebookRegexProblem(key, caseSensitive = false) {
    const expression = lorebookRegex(key, caseSensitive);
    return expression instanceof RegExp ? "" : expression.problem;
}
