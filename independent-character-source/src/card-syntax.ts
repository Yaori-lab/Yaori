import { createHash } from "node:crypto";

/**
 * T281: the curly braced syntaxes of Character Card V3 (SPEC_V3 "Curly Braced Syntaxes") besides the names ({{char}}, {{user}}:
 * character.ts expandParticipantMacros), in the card's texts and in lorebook entries, before they reach the AI model:
 * - {{random:A,B,C}}: one of the values, chosen anew each time; {{pick:A,B,C}}: one of them, the same each time for the same text
 *   (the seed: the chat and the Character); {{roll:N}} / {{roll:dN}}: a whole number from 1 to N. "\," is a comma inside a value.
 * - {{reverse:A}}: A reversed.
 * - {{// A}}, {{hidden_key:A}}, {{comment:A}}: nothing (notes for the card's readers, never given to the AI model).
 * The names are case-insensitive (the specification). A value may hold other syntaxes ({{random:{{char}} smiles,…}}): the
 * names are put in after this pass, so a name is never read as a syntax. An unknown name is left as written.
 */
export type CardSyntaxOptions = {
    /** What {{pick}} is chosen by: the same seed and text give the same values. */
    pickSeed: string;
    /** False: {{random}} and {{roll}} are left as written (a text that has to stay the same, e.g. a key; character.ts). */
    chance: boolean;
    /** A number in [0, 1) ({{random}}, {{roll}}). */
    random?: () => number;
};

const SYNTAX = /\{\{\s*(?:(\/\/)|(random|pick|roll|reverse|hidden_key|comment)\s*:)((?:\{\{[^{}]*\}\}|(?!\}\})[^])*)\}\}/giu;
const CHANCE = /\{\{\s*(?:random|roll)\s*:/iu;

/** The values of a list: split at "," that is not "\,", each with "\," made ",". The specification's example `pick::A` is `pick:A`. */
function valuesOf(body: string): string[] {
    return body.replace(/^:/u, "").split(/(?<!\\),/u).map((value) => value.replace(/\\,/gu, ","));
}
/** The index {{pick}} chooses: a hash of the seed, the values and which pick of the same values in the text it is. */
function pickIndex(seed: string, body: string, nth: number, count: number): number {
    const digest = createHash("sha256").update(`${seed}\u0000${body}\u0000${nth}`).digest();
    return digest.readUInt32BE(0) % count;
}
/** {{roll}}'s value, or null when N is not a whole number of 1 or more (left as written). */
function rollOf(body: string, random: () => number): string | null {
    const match = /^\s*d?(\d+)\s*$/iu.exec(body);
    const sides = match ? Number(match[1]) : 0;
    return Number.isSafeInteger(sides) && sides >= 1 ? String(1 + Math.floor(random() * sides)) : null;
}

/** The text with every syntax of this module put in (see the module's comment). */
export function expandCardSyntax(text: string, options: CardSyntaxOptions): string {
    if (!text.includes("{{")) return text;
    const random = options.random ?? Math.random;
    const picks = new Map<string, number>();
    return text.replace(SYNTAX, (match, note: string | undefined, name: string | undefined, body: string) => {
        if (note) return "";
        switch (name!.toLowerCase()) {
            case "hidden_key":
            case "comment": return "";
            case "reverse": return Array.from(body).reverse().join("");
            case "pick": {
                const values = valuesOf(body), nth = picks.get(body) ?? 0;
                picks.set(body, nth + 1);
                return values[pickIndex(options.pickSeed, body, nth, values.length)]!;
            }
            case "random": {
                if (!options.chance) return match;
                const values = valuesOf(body);
                return values[Math.floor(random() * values.length)]!;
            }
            default: return options.chance ? rollOf(body, random) ?? match : match;
        }
    });
}

/** Whether the text has a syntax chosen anew each time ({{random}}, {{roll}}): it then depends on the moment, like a chat's macros. */
export const hasChanceSyntax = (text: string): boolean => CHANCE.test(text);
