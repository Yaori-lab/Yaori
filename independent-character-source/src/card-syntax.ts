import { createHash } from "node:crypto";

/**
 * T281: the curly braced syntaxes of Character Card V3 (SPEC_V3 "Curly Braced Syntaxes") besides the names ({{char}}, {{user}}:
 * character.ts expandParticipantMacros), in the card's texts and in lorebook entries, before they reach the AI model:
 * - {{random:A,B,C}}: one of the values, chosen anew each time; {{pick:A,B,C}}: one of them, the same each time for the same text
 *   (the seed: the chat and the Character); {{roll:N}} / {{roll:dN}}: a whole number from 1 to N. "\," is a comma inside a value.
 * - {{reverse:A}}: A reversed.
 * - {{// A}}, {{hidden_key:A}}, {{comment:A}}: nothing (notes for the card's readers, never given to the AI model).
 * The names are case-insensitive (the specification). A value may hold other syntaxes ({{random:{{char}} smiles,…}},
 * {{random:{{comment:a note}},b}}): they nest (A62-05), a chosen value is put in in its turn, and notes are left out at any depth.
 * The names are put in after this pass, so a name is never read as a syntax. An unknown name is left as written.
 */
export type CardSyntaxOptions = {
    /** What {{pick}} is chosen by: the same seed and text give the same values. */
    pickSeed: string;
    /** False: {{random}} and {{roll}} are left as written (a text that has to stay the same, e.g. a key; character.ts). */
    chance: boolean;
    /** A number in [0, 1) ({{random}}, {{roll}}). */
    random?: () => number;
};

const NAMES = new Set(["random", "pick", "roll", "reverse", "hidden_key", "comment"]);
const DEPENDS_ON_CHAT = /\{\{\s*(?:random|roll|pick)\s*:/iu;
/** A62-05: how deep syntaxes may sit in one another; a deeper one (and its notes) is left out, never given as written. */
const MAX_DEPTH = 16;

/** Where the "}}" that closes the "{{" at `open` is (syntaxes inside counted); none: -1. */
function closeOf(text: string, open: number): number {
    let depth = 0;
    for (let at = open; at < text.length - 1; at += 1) {
        if (text.startsWith("{{", at)) { depth += 1; at += 1; }
        else if (text.startsWith("}}", at)) { depth -= 1; if (depth === 0) return at; at += 1; }
    }
    return -1;
}
/** The values of a list: split at "," that is neither "\," nor inside another syntax, each with "\," made ",". `pick::A` is `pick:A`. */
function valuesOf(body: string): string[] {
    const text = body.replace(/^:/u, ""), values: string[] = [];
    let depth = 0, start = 0;
    for (let at = 0; at < text.length; at += 1) {
        if (text.startsWith("{{", at)) { depth += 1; at += 1; }
        else if (text.startsWith("}}", at)) { depth = Math.max(0, depth - 1); at += 1; }
        else if (text[at] === "\\" && text[at + 1] === ",") at += 1;
        else if (text[at] === "," && depth === 0) { values.push(text.slice(start, at)); start = at + 1; }
    }
    values.push(text.slice(start));
    return values.map((value) => value.replace(/\\,/gu, ","));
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

/** The head of a note, never given to the AI: {{// …}}, {{hidden_key:…}}, {{comment:…}}. */
const NOTE_HEAD = /^\s*(?:\/\/|(?:hidden_key|comment)\s*:)/iu;

type Expansion = { options: CardSyntaxOptions; random: () => number; picks: Map<string, number> };

/** One syntax `{{inner}}` put in: a chosen value is put in in its turn, notes inside anything are left out (A62-05). */
function expandOne(inner: string, run: Expansion, depth: number): string {
    if (/^\s*\/\//u.test(inner)) return "";
    const named = /^\s*([A-Za-z_]+)\s*:/u.exec(inner), name = named?.[1]!.toLowerCase();
    if (!named || !NAMES.has(name!)) return `{{${expandIn(inner, run, depth)}}}`; // another syntax ({{char}}): as written, its notes left out
    const body = inner.slice(named[0].length);
    switch (name) {
        case "hidden_key":
        case "comment": return "";
        case "reverse": return Array.from(expandIn(body, run, depth)).reverse().join("");
        case "pick": {
            const values = valuesOf(body), nth = run.picks.get(body) ?? 0;
            run.picks.set(body, nth + 1);
            return expandIn(values[pickIndex(run.options.pickSeed, body, nth, values.length)]!, run, depth);
        }
        case "random": return randomOf(named[0], body, run, depth);
        default: return rollIn(named[0], body, run, depth);
    }
}
/** {{random}}: a value chosen and put in; without chance, as written with its values put in (notes left out). */
function randomOf(head: string, body: string, run: Expansion, depth: number): string {
    const values = valuesOf(body);
    if (!run.options.chance) return `{{${head}${values.map((value) => escapedCommas(expandIn(value, run, depth))).join(",")}}}`;
    return expandIn(values[Math.floor(run.random() * values.length)]!, run, depth);
}
/** A value written back into a list: its "," made "\\," except inside another syntax (kept as written, e.g. a random in a random). */
function escapedCommas(value: string): string {
    let depth = 0, out = "";
    for (let at = 0; at < value.length; at += 1) {
        if (value.startsWith("{{", at)) { depth += 1; out += "{{"; at += 1; }
        else if (value.startsWith("}}", at)) { depth = Math.max(0, depth - 1); out += "}}"; at += 1; }
        else out += value[at] === "," && depth === 0 ? "\\," : value[at];
    }
    return out;
}
/** {{roll}}: its number put in first; without chance or without a whole number, as written. */
function rollIn(head: string, body: string, run: Expansion, depth: number): string {
    const sides = expandIn(body, run, depth);
    return (run.options.chance ? rollOf(sides, run.random) : null) ?? `{{${head}${sides}}}`;
}
/** The text with its syntaxes put in, from the left; a "{{" that is never closed stays as written, and what follows it is read on. */
function expandIn(text: string, run: Expansion, depth: number): string {
    if (!text.includes("{{")) return text;
    if (depth >= MAX_DEPTH) return "";
    let out = "", at = 0;
    for (let open = text.indexOf("{{"); open >= 0; open = text.indexOf("{{", at)) {
        const close = closeOf(text, open);
        if (close < 0) {
            // a note with an unpaired "{{" in it ({{comment: use {{ to start }}) ends at its first "}}": still left out (as before A62-05)
            const first = NOTE_HEAD.test(text.slice(open + 2)) ? text.indexOf("}}", open + 2) : -1;
            if (first >= 0) { out += text.slice(at, open); at = first + 2; continue; }
            out += text.slice(at, open + 2); at = open + 2; continue; // never closed: that "{{" as written, the rest read on
        }
        out += text.slice(at, open) + expandOne(text.slice(open + 2, close), run, depth + 1);
        at = close + 2;
    }
    return out + text.slice(at);
}

/** The text with every syntax of this module put in (see the module's comment). */
export function expandCardSyntax(text: string, options: CardSyntaxOptions): string {
    if (!text.includes("{{")) return text;
    return expandIn(text, { options, random: options.random ?? Math.random, picks: new Map() }, 0);
}

/**
 * Whether the text has a syntax whose value depends on the chat ({{pick}}: by the chat's seed, A62-06) or on the moment
 * ({{random}}, {{roll}}): it is then put in per chat, like a chat's macros, so the judgement and the speech read the same.
 */
export const hasChatDependentSyntax = (text: string): boolean => DEPENDS_ON_CHAT.test(text);
