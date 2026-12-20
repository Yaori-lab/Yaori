/**
 * v0.8.19.238: the entries of a lorebook (SillyTavern's World Info), read and chosen (lorebook.ts says how they reach a reply).
 * No other module is imported here: the Character's first start reads a card's lorebook with it before its configuration is
 * read (character-provisioning.ts).
 */
export type LorebookEntry = { keys: string[]; content: string; constant: boolean; enabled: boolean; order: number; title: string };

/** SillyTavern's default order of an entry (a higher order is more important). */
const DEFAULT_LOREBOOK_ORDER = 100;
const MAX_LOREBOOK_ENTRIES = 2000;
const MAX_LOREBOOK_KEYS = 64;

const text = (value: unknown): string => typeof value === "string" ? value : "";
/** The words of an entry: SillyTavern's World Info file has `key`, a card's character_book `keys`; a "," list is split. */
function keysOf(entry: Record<string, unknown>): string[] {
    const raw = Array.isArray(entry.keys) ? entry.keys : Array.isArray(entry.key) ? entry.key : [];
    return raw.flatMap((item) => text(item).split(","))
        .map((item) => item.trim()).filter(Boolean).slice(0, MAX_LOREBOOK_KEYS);
}
/** Whether an entry is on: `enabled` (character_book, Yaori) or `disable` (World Info file). */
function enabledOf(entry: Record<string, unknown>): boolean {
    if (typeof entry.enabled === "boolean") return entry.enabled;
    return entry.disable !== true;
}
/** Its order: `order` (World Info file, Yaori) or `insertion_order` (character_book). */
function orderOf(entry: Record<string, unknown>): number {
    const value = typeof entry.order === "number" ? entry.order : entry.insertion_order;
    return typeof value === "number" && Number.isFinite(value) ? value : DEFAULT_LOREBOOK_ORDER;
}
function entryOf(raw: unknown): LorebookEntry | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const entry = raw as Record<string, unknown>;
    const content = text(entry.content).trim();
    if (!content) return null;
    const keys = keysOf(entry);
    return { keys, content, constant: entry.constant === true, enabled: enabledOf(entry), order: orderOf(entry),
        title: (text(entry.comment) || text(entry.name) || keys.join(", ")).trim() };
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
/** Whether one of the entry's words is in the scanned text (already folded). */
export function lorebookEntryMatches(entry: LorebookEntry, foldedText: string): boolean {
    return entry.keys.some((key) => foldedText.includes(lorebookFold(key)));
}
/** The entries given now: on, and constant or with a word in the text; the most important first (higher order, then earlier). */
export function selectLorebookEntries(entries: readonly LorebookEntry[], scannedText: string): LorebookEntry[] {
    const folded = lorebookFold(scannedText);
    return entries.map((entry, index) => ({ entry, index }))
        .filter(({ entry }) => entry.enabled && (entry.constant || lorebookEntryMatches(entry, folded)))
        .sort((a, b) => b.entry.order - a.entry.order || a.index - b.index)
        .map(({ entry }) => entry);
}
