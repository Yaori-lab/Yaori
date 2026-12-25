// T281: the types of lorebook-rules.js (the same file in Akane Chat's public/).
type RawEntry = Record<string, unknown>;
export const DEFAULT_LOREBOOK_ORDER: number;
export const MAX_LOREBOOK_ENTRIES: number;
export const MAX_LOREBOOK_KEYS: number;
export function lorebookWords(raw: unknown, whole?: boolean): string[];
export function lorebookUsesRegex(entry: RawEntry): boolean;
export function lorebookKeys(entry: RawEntry): string[];
export function lorebookSecondaryKeys(entry: RawEntry): string[];
export function lorebookSelective(entry: RawEntry): boolean;
export function lorebookCaseSensitive(entry: RawEntry): boolean;
export function lorebookEnabled(entry: RawEntry): boolean;
export function lorebookOrder(entry: RawEntry): number;
export function lorebookRegex(key: string, caseSensitive: boolean): RegExp | { problem: string };
export function lorebookRegexProblem(key: string, caseSensitive?: boolean): string;
