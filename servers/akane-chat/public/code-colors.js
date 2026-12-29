// T321 (the colours of a code block, made here with no library): a code block whose fence names a language is cut into
// pieces of five kinds: comment, string, number, keyword and the rest. Only what each language's own rules make plain is told
// apart (where a comment, a string or a number starts and ends, and the reserved words); a language not named here, or no
// name, gives one plain piece, so the block shows as before. A wrong colour never changes the code: the text of the pieces
// joined is always the text given. Strings and line comments end at the end of their line unless the language lets them run
// on (a block comment, a template or a triple-quoted string), so a quote the rules do not know spoils one line at most.

const words = (text) => new Set(text.split(" "));

const C_FAMILY = "break case continue default do else for goto if return switch while";
const C_TYPES = "auto bool char const double enum extern float inline int long register restrict short signed sizeof static struct typedef union unsigned void volatile";
const LITERALS = "true false null";

/** A language's rules: its comments, its quotes, its reserved words (`fold`: the words in any letter case). */
const C_LIKE = { line: ["//"], block: [["/*", "*/"]], quotes: ['"', "'"] };
const SPECS = {
    javascript: { ...C_LIKE, quotes: ['"', "'"], multi: ["`"], keywords: words(`${C_FAMILY} async await class const debugger delete export extends finally function import in instanceof let new of static super this throw try typeof var void with yield ${LITERALS} undefined NaN Infinity`) },
    typescript: { ...C_LIKE, quotes: ['"', "'"], multi: ["`"], keywords: words(`${C_FAMILY} abstract any as async await boolean class const declare delete enum export extends finally function implements import in instanceof interface keyof let namespace never new number of private protected public readonly static string super this throw try type typeof undefined unknown var void with yield ${LITERALS}`) },
    python: { line: ["#"], block: [], quotes: ['"', "'"], multi: ['"""', "'''"], keywords: words("and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield match case self") },
    c: { ...C_LIKE, keywords: words(`${C_FAMILY} ${C_TYPES} NULL true false`) },
    cpp: { ...C_LIKE, keywords: words(`${C_FAMILY} ${C_TYPES} catch class constexpr delete explicit friend mutable namespace new noexcept nullptr operator override private protected public template this throw try typename using virtual true false`) },
    csharp: { ...C_LIKE, keywords: words(`${C_FAMILY} abstract as async await base bool byte catch char class const decimal delegate double enum event explicit extern finally fixed float foreach implicit in int interface internal is lock long namespace new object operator out override params private protected public readonly ref sbyte sealed short static string struct this throw try typeof uint ulong unsafe ushort using var virtual void ${LITERALS}`) },
    java: { ...C_LIKE, keywords: words(`${C_FAMILY} abstract assert boolean byte catch char class const double enum extends final finally float implements import instanceof int interface long native new package private protected public record short static super synchronized this throw throws transient try var void volatile ${LITERALS}`) },
    kotlin: { ...C_LIKE, multi: ['"""'], keywords: words(`${C_FAMILY} as class data fun in interface is object override package private public return sealed super this throw try typealias val var when ${LITERALS}`) },
    swift: { ...C_LIKE, quotes: ['"'], multi: ['"""'], keywords: words(`${C_FAMILY} as associatedtype class deinit enum extension fileprivate func guard import in init inout internal is let nil open operator private protocol public repeat rethrows self static struct subscript super throw throws try typealias var where true false`) },
    go: { ...C_LIKE, multi: ["`"], keywords: words("break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var true false nil iota") },
    rust: { ...C_LIKE, quotes: ['"'], keywords: words("as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while") },
    php: { line: ["//", "#"], block: [["/*", "*/"]], quotes: ['"', "'"], keywords: words("abstract and array as break case catch class clone const continue declare default do echo else elseif empty extends final finally fn for foreach function global if implements include interface isset list match namespace new or private protected public require return static switch throw trait try unset use var while yield true false null") },
    ruby: { line: ["#"], block: [], word: /[A-Za-z_]\w*[?!]?/y, quotes: ['"', "'"], keywords: words("alias and begin break case class def defined? do else elsif end ensure false for if in module next nil not or redo rescue retry return self super then true undef unless until when while yield") },
    shell: { line: ["#"], lineAfterBlank: true, block: [], quotes: ['"', "'"], keywords: words("case do done elif else esac exit export fi for function if in local readonly return select then until while") },
    powershell: { line: ["#"], block: [["<#", "#>"]], word: /\$?[A-Za-z_][\w-]*/y, quotes: ['"', "'"], fold: true, keywords: words("begin break catch class continue data do dynamicparam else elseif end exit filter finally for foreach function if in param process return switch throw trap try until while $true $false $null") },
    sql: { line: ["--"], block: [["/*", "*/"]], quotes: ["'", '"'], fold: true, keywords: words("add all alter and as asc between by case create delete desc distinct drop else end exists from group having in index inner insert into is join key left like limit not null on or order outer primary references right select set table then union unique update values view when where with") },
    css: { line: [], block: [["/*", "*/"]], word: /[@!]?[A-Za-z_][\w-]*/y, quotes: ['"', "'"], keywords: words("@media @import @keyframes @font-face @supports @layer @container !important") },
    json: { line: [], block: [], quotes: ['"'], keywords: words(LITERALS) },
    yaml: { line: ["#"], lineAfterBlank: true, block: [], quotes: ['"', "'"], keywords: words("true false null yes no on off") },
    markup: { markup: true },
};
/** The names a fence may give a language (in any letter case). */
const NAMES = {
    javascript: "javascript js jsx mjs cjs node", typescript: "typescript ts tsx", python: "python py python3", c: "c h",
    cpp: "cpp c++ cc cxx hpp", csharp: "csharp cs c#", java: "java", kotlin: "kotlin kt kts", swift: "swift", go: "go golang",
    rust: "rust rs", php: "php", ruby: "ruby rb", shell: "shell sh bash zsh console", powershell: "powershell ps1 pwsh ps",
    sql: "sql mysql postgresql postgres sqlite", css: "css scss", json: "json jsonc json5", yaml: "yaml yml",
    markup: "html xml svg xhtml vue",
};
const LANGUAGES = new Map(Object.entries(NAMES).flatMap(([spec, names]) => names.split(" ").map((name) => [name, SPECS[spec]])));

/** The name a fence's info string gives (its first word, in lower case): the one place that reads it. */
export function fenceName(info) {
    return String(info ?? "").trim().split(/\s+/u)[0].toLowerCase();
}
/** The language a fence's info string names, or null. */
function languageOf(info) {
    return LANGUAGES.get(fenceName(info)) ?? null;
}

/**
 * The pieces of a code block: [{ text, kind }], kind one of "comment", "string", "number", "keyword" or "" (the rest).
 * The texts joined are the code.
 */
export function codePieces(code, info) {
    const source = String(code);
    const spec = languageOf(info);
    if (!spec || !source) return [{ text: source, kind: "" }];
    const pieces = spec.markup ? markupPieces(source) : sourcePieces(source, spec);
    return mergePieces(pieces);
}

const IDENTIFIER = /[A-Za-z_$][\w$]*/y;
const NUMBER = /\d[\w.]*/y;

function sourcePieces(source, spec) {
    const pieces = [];
    let plainFrom = 0;
    for (let index = 0; index < source.length;) {
        const found = pieceAt(source, index, spec);
        if (!found) { index++; continue; }
        if (found.end === index) { index++; continue; }
        if (plainFrom < index) pieces.push({ text: source.slice(plainFrom, index), kind: "" });
        pieces.push({ text: source.slice(index, found.end), kind: found.kind });
        index = plainFrom = found.end;
    }
    if (plainFrom < source.length) pieces.push({ text: source.slice(plainFrom), kind: "" });
    return pieces;
}

/** The piece that starts at `index` ({ end, kind }), or null when the character there is of the rest. */
function pieceAt(source, index, spec) {
    return commentAt(source, index, spec) ?? stringAt(source, index, spec) ?? wordAt(source, index, spec);
}

function commentAt(source, index, spec) {
    for (const [open, close] of spec.block) {
        if (!source.startsWith(open, index)) continue;
        const end = source.indexOf(close, index + open.length);
        return { end: end < 0 ? source.length : end + close.length, kind: "comment" };
    }
    const line = spec.line.find((mark) => source.startsWith(mark, index));
    if (!line || (spec.lineAfterBlank && index > 0 && !/\s/u.test(source[index - 1]))) return null;
    return { end: lineEnd(source, index), kind: "comment" };
}

function stringAt(source, index, spec) {
    const multi = (spec.multi ?? []).find((mark) => source.startsWith(mark, index));
    if (multi) return { end: closingAt(source, index + multi.length, multi, source.length), kind: "string" };
    const quote = spec.quotes.find((mark) => source[index] === mark);
    if (!quote) return null;
    return { end: closingAt(source, index + 1, quote, lineEnd(source, index)), kind: "string" };
}

/** The end of a string opened before `from`: after its closing mark (a backslash keeps the next character), or `limit`. */
function closingAt(source, from, mark, limit) {
    for (let index = from; index < limit; index++) {
        if (source[index] === "\\") { index++; continue; }
        if (source.startsWith(mark, index)) return index + mark.length;
    }
    return limit;
}

function wordAt(source, index, spec) {
    if (index > 0 && /[\p{L}\p{N}_$]/u.test(source[index - 1])) return null; // inside a word (of any script) or a number
    NUMBER.lastIndex = index;
    const number = NUMBER.exec(source);
    if (number) return { end: index + number[0].length, kind: "number" };
    const pattern = spec.word ?? IDENTIFIER;
    pattern.lastIndex = index;
    const word = pattern.exec(source);
    if (!word) return null;
    const key = spec.fold ? word[0].toLowerCase() : word[0];
    return { end: index + word[0].length, kind: spec.keywords.has(key) ? "keyword" : "" };
}

function lineEnd(source, index) {
    const end = source.indexOf("\n", index);
    return end < 0 ? source.length : end;
}

// HTML and XML: comments, the names of tags and the values of their attributes.
const MARKUP_COMMENT = /<!--[\s\S]*?(?:-->|$)/y;
const MARKUP_TAG = /<\/?[A-Za-z][\w:.-]*/y;
const MARKUP_VALUE = /"[^"]*"?|'[^']*'?/y;
function markupPieces(source) {
    const pieces = [];
    let plainFrom = 0, inTag = false;
    const take = (index, end, kind) => {
        if (plainFrom < index) pieces.push({ text: source.slice(plainFrom, index), kind: "" });
        pieces.push({ text: source.slice(index, end), kind });
        return (plainFrom = end);
    };
    for (let index = 0; index < source.length;) {
        const found = markupAt(source, index, inTag);
        if (found) { inTag = found.inTag; index = take(index, found.end, found.kind); continue; }
        if (source[index] === ">") inTag = false;
        index++;
    }
    if (plainFrom < source.length) pieces.push({ text: source.slice(plainFrom), kind: "" });
    return pieces;
}
function markupAt(source, index, inTag) {
    const match = (pattern) => { pattern.lastIndex = index; return pattern.exec(source)?.[0] ?? ""; };
    if (inTag) {
        const value = match(MARKUP_VALUE);
        return value ? { end: index + value.length, kind: "string", inTag } : null;
    }
    const comment = match(MARKUP_COMMENT);
    if (comment) return { end: index + comment.length, kind: "comment", inTag: false };
    const tag = match(MARKUP_TAG);
    return tag ? { end: index + tag.length, kind: "keyword", inTag: true } : null;
}

/** Neighbouring pieces of one kind become one. */
function mergePieces(pieces) {
    const merged = [];
    for (const piece of pieces) {
        const last = merged.at(-1);
        if (last && last.kind === piece.kind) last.text += piece.text;
        else merged.push({ ...piece });
    }
    return merged;
}
