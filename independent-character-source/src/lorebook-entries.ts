/**
 * v0.8.19.238: the entries of a lorebook (SillyTavern's World Info file), read and chosen (lorebook.ts says how they reach a reply).
 * Only lorebook-rules.js is imported here (T281: how an entry is read and matched, the same file as Akane Chat's lorebook window's),
 * and it imports nothing: the Character's first start reads a card's lorebook with it before its configuration is read
 * (character-provisioning.ts).
 */
import { MAX_LOREBOOK_ENTRIES, lorebookCaseSensitive, lorebookEnabled, lorebookKeys, lorebookOrder, lorebookRegex, lorebookSecondaryKeys, lorebookSelective, lorebookUsesRegex } from "./lorebook-rules.js";

export type LorebookEntry = {
    keys: string[]; content: string; constant: boolean; enabled: boolean; order: number; title: string;
    /** T281 (Character Card V3): with `selective`, a word of these too must be in the text. */
    secondaryKeys: string[]; selective: boolean;
    /** T281: the words are regular expressions ("/…/flags" or the pattern alone); an entry with one that is not valid is not used. */
    useRegex: boolean;
    /** T281: the words are compared with their case (false: without; width is never compared). */
    caseSensitive: boolean;
};

const text = (value: unknown): string => typeof value === "string" ? value : "";
/**
 * T281: an entry's text without its decorators (Character Card V3: the lines at its start that begin with "@@", and the newlines
 * around them). They are not carried out (Yaori places and paces the entries itself) and never reach the AI model.
 */
export const withoutDecorators = (content: string): string => content.replace(/^(?:[ \t]*@@[^\n]*(?:\n|$)|[ \t]*\r?\n)*/u, "");
function entryOf(raw: unknown): LorebookEntry | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const entry = raw as Record<string, unknown>;
    const content = withoutDecorators(text(entry.content)).trim();
    if (!content) return null;
    const keys = lorebookKeys(entry);
    return { keys, content, constant: entry.constant === true, enabled: lorebookEnabled(entry), order: lorebookOrder(entry),
        title: (text(entry.comment) || text(entry.name) || keys.join(", ")).trim(),
        secondaryKeys: lorebookSecondaryKeys(entry), selective: lorebookSelective(entry), useRegex: lorebookUsesRegex(entry),
        caseSensitive: lorebookCaseSensitive(entry) };
}
/**
 * The entries of a lorebook as Yaori keeps it ({ entries: [...] }), as a card's character_book ({ entries: [...] }) or as
 * SillyTavern's World Info file ({ entries: { "0": {...}, ... } }). An entry without text is left out; the rest keep their order.
 */
export function lorebookEntries(document: unknown): LorebookEntry[] {
    const raw = document && typeof document === "object" ? (document as { entries?: unknown }).entries : undefined;
    const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? Object.values(raw) : [];
    return list.slice(0, MAX_LOREBOOK_ENTRIES).map(entryOf).filter((entry): entry is LorebookEntry => entry !== null);
}

/** Text compared without case and width (NFKC: full-width letters, half-width katakana). */
export const lorebookFold = (value: string): string => value.normalize("NFKC").toLowerCase();
/** The scanned text in both forms an entry compares with: with its case (NFKC) and without (folded). */
export type LorebookScan = { normalized: string; folded: string; raw: string };
export const lorebookScan = (text: string): LorebookScan => ({ raw: text, normalized: text.normalize("NFKC"), folded: lorebookFold(text) });

/** Whether one of the words is in the scan, with or without case. */
function someWord(words: readonly string[], scan: LorebookScan, caseSensitive: boolean): boolean {
    return caseSensitive ? words.some((word) => scan.normalized.includes(word.normalize("NFKC")))
        : words.some((word) => scan.folded.includes(lorebookFold(word)));
}
/** T281: an entry's expressions (lorebook-rules.js), null when one is not valid (the specification: such an entry is not used). */
function expressionsOf(entry: LorebookEntry): RegExp[] | null {
    const expressions = entry.keys.map((key) => lorebookRegex(key, entry.caseSensitive));
    return expressions.every((expression) => expression instanceof RegExp) ? expressions as RegExp[] : null;
}
/** Whether the entry's words are in the scanned text: a word (or an expression, on the text in NFKC) of its keys, and with `selective` one of its second words. */
export function lorebookEntryMatches(entry: LorebookEntry, scan: LorebookScan): boolean {
    if (entry.useRegex) {
        const expressions = expressionsOf(entry);
        return expressions !== null && expressions.some((expression) => expression.test(scan.normalized));
    }
    if (!someWord(entry.keys, scan, entry.caseSensitive)) return false;
    return !entry.selective || !entry.secondaryKeys.length || someWord(entry.secondaryKeys, scan, entry.caseSensitive);
}
/** Whether the entry can be given at all: on, and without an expression that is not valid (constant or not). */
const usable = (entry: LorebookEntry): boolean => entry.enabled && (!entry.useRegex || expressionsOf(entry) !== null);
/**
 * The entries given now: usable, and constant or with its words in the text; T281 (Character Card V3 insertion_order, SillyTavern's
 * order alike): the lower order first (then the earlier). When they do not fit, the lower order goes first (prompt-fit.ts).
 */
export function selectLorebookEntries(entries: readonly LorebookEntry[], scannedText: string): LorebookEntry[] {
    const scan = lorebookScan(scannedText);
    return entries.map((entry, index) => ({ entry, index }))
        .filter(({ entry }) => usable(entry) && (entry.constant || lorebookEntryMatches(entry, scan)))
        .sort((a, b) => a.entry.order - b.entry.order || a.index - b.index)
        .map(({ entry }) => entry);
}
