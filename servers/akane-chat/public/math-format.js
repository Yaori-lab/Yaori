// T321 (formulas in LaTeX shown as formulas, made here with no library): the common part of LaTeX's math is turned into
// MathML, which the browser lays out itself. The commands come from LaTeX's and amsmath's documented math commands; the
// output is MathML Core (W3C) plus the attributes the older MathML engines read. A formula holding anything not known here
// (a command of its own (\newcommand), chemistry (\ce), drawings (tikz), colours, struck-out parts, spaces of a written size) gives null, and the
// message shows the formula's own text as it was written: nothing is shown half made.
//
// The result is a tree of { tag, attrs?, children? | text? }; message-format.js writes it as HTML (escaping every text).

class Unsupported extends Error {}
const refuse = (what) => { throw new Unsupported(what); };

// A formula nested deeper than this is refused (its text is shown): each atom and each group inside another is a call of
// the parser, and the stack of calls is the limit; no formula a person writes comes near it.
const DEPTH_MAX = 128;

// The tables are looked up with names written in the formula: they have no prototype, so a name such as "constructor" or
// "toString" is not found in them (it is a command not known here, and the formula stays its text).
const lookup = (entries) => Object.freeze(Object.assign(Object.create(null), entries));

const GREEK = lookup({
    alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ϵ", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ",
    vartheta: "ϑ", iota: "ι", kappa: "κ", varkappa: "ϰ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", omicron: "ο", pi: "π",
    varpi: "ϖ", rho: "ρ", varrho: "ϱ", sigma: "σ", varsigma: "ς", tau: "τ", upsilon: "υ", phi: "ϕ", varphi: "φ", chi: "χ",
    psi: "ψ", omega: "ω", digamma: "ϝ",
});
const GREEK_UPPER = lookup({
    Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
});
/** Letter-like symbols (identifiers). */
const ORDINARY = lookup({
    infty: "∞", partial: "∂", nabla: "∇", hbar: "ℏ", hslash: "ℏ", ell: "ℓ", Re: "ℜ", Im: "ℑ", aleph: "ℵ", beth: "ℶ", wp: "℘",
    emptyset: "∅", varnothing: "∅", angle: "∠", top: "⊤", bot: "⊥", imath: "ı", jmath: "ȷ", flat: "♭", sharp: "♯",
    natural: "♮", clubsuit: "♣", diamondsuit: "♢", heartsuit: "♡", spadesuit: "♠", Box: "□", square: "□", blacksquare: "■",
    triangle: "△", checkmark: "✓", degree: "°", prime: "′", backprime: "‵", mho: "℧", eth: "ð", surd: "√",
});
/** Operators, relations, arrows and punctuation. */
const OPERATORS = lookup({
    pm: "±", mp: "∓", times: "×", div: "÷", cdot: "⋅", ast: "∗", star: "⋆", circ: "∘", bullet: "∙", oplus: "⊕",
    ominus: "⊖", otimes: "⊗", odot: "⊙", oslash: "⊘", cup: "∪", cap: "∩", setminus: "∖", smallsetminus: "∖", wedge: "∧",
    vee: "∨", land: "∧", lor: "∨", sqcup: "⊔", sqcap: "⊓", dagger: "†", ddagger: "‡", amalg: "⨿", wr: "≀", diamond: "⋄",
    uplus: "⊎", lt: "<", gt: ">", le: "≤", leq: "≤", ge: "≥", geq: "≥", leqslant: "⩽", geqslant: "⩾", ne: "≠", neq: "≠",
    approx: "≈", sim: "∼", simeq: "≃", cong: "≅", equiv: "≡", propto: "∝", prec: "≺", succ: "≻", preceq: "⪯", succeq: "⪰",
    ll: "≪", gg: "≫", subset: "⊂", supset: "⊃", subseteq: "⊆", supseteq: "⊇", subsetneq: "⊊", supsetneq: "⊋", in: "∈",
    ni: "∋", notin: "∉", perp: "⊥", parallel: "∥", mid: "∣", nmid: "∤", vdash: "⊢", dashv: "⊣", models: "⊨", doteq: "≐",
    asymp: "≍", triangleq: "≜", coloneqq: "≔", sqsubseteq: "⊑", sqsupseteq: "⊒", lesssim: "≲", gtrsim: "≳",
    to: "→", rightarrow: "→", leftarrow: "←", gets: "←", leftrightarrow: "↔", Rightarrow: "⇒", Leftarrow: "⇐",
    Leftrightarrow: "⇔", implies: "⟹", impliedby: "⟸", iff: "⟺", mapsto: "↦", longmapsto: "⟼", longrightarrow: "⟶",
    longleftarrow: "⟵", longleftrightarrow: "⟷", Longrightarrow: "⟹", Longleftarrow: "⟸", Longleftrightarrow: "⟺",
    hookrightarrow: "↪", hookleftarrow: "↩", rightleftharpoons: "⇌", leftrightharpoons: "⇋", uparrow: "↑",
    downarrow: "↓", updownarrow: "↕", Uparrow: "⇑", Downarrow: "⇓", nearrow: "↗", searrow: "↘", swarrow: "↙", nwarrow: "↖",
    forall: "∀", exists: "∃", nexists: "∄", neg: "¬", lnot: "¬", therefore: "∴", because: "∵", ldots: "…", dots: "…",
    dotsc: "…", dotsb: "⋯", cdots: "⋯", vdots: "⋮", ddots: "⋱", colon: ":", backslash: "∖", vert: "|", Vert: "‖",
    "|": "‖", "{": "{", "}": "}", lbrace: "{", rbrace: "}", langle: "⟨", rangle: "⟩", lfloor: "⌊", rfloor: "⌋",
    lceil: "⌈", rceil: "⌉", lvert: "|", rvert: "|", lVert: "‖", rVert: "‖", lbrack: "[", rbrack: "]", bmod: "mod",
});
/** Characters written with a backslash that stand for themselves. */
const ESCAPED = lookup({ "%": "%", $: "$", "#": "#", "&": "&", _: "_" });
/** Big operators: their limits go under and over in a displayed formula. Integrals keep theirs at the side. */
const BIG_OPERATORS = lookup({ sum: "∑", prod: "∏", coprod: "∐", bigcup: "⋃", bigcap: "⋂", bigoplus: "⨁", bigotimes: "⨂", bigodot: "⨀", bigvee: "⋁", bigwedge: "⋀", bigsqcup: "⨆" });
const INTEGRALS = lookup({ int: "∫", iint: "∬", iiint: "∭", oint: "∮", oiint: "∯" });
const FUNCTIONS = new Set("sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh coth log ln lg exp ker dim deg arg hom".split(" "));
const LIMIT_FUNCTIONS = lookup({ lim: "lim", limsup: "lim sup", liminf: "lim inf", max: "max", min: "min", sup: "sup", inf: "inf", det: "det", gcd: "gcd", Pr: "Pr", argmax: "arg max", argmin: "arg min" });
const SPACES = lookup({ ",": "0.1667em", thinspace: "0.1667em", ":": "0.2222em", ">": "0.2222em", medspace: "0.2222em", ";": "0.2778em", thickspace: "0.2778em", " ": "0.25em", enspace: "0.5em", quad: "1em", qquad: "2em", "!": "0em", negthinspace: "0em" });
/** Accents over (or under) their argument: the mark, whether it stretches over the whole argument. */
const ACCENTS = lookup({
    hat: ["^", false], widehat: ["^", true], check: ["ˇ", false], tilde: ["~", false], widetilde: ["~", true],
    bar: ["¯", false], overline: ["‾", true], vec: ["→", false], overrightarrow: ["→", true], overleftarrow: ["←", true],
    overleftrightarrow: ["↔", true], dot: ["˙", false], ddot: ["¨", false], dddot: ["⃛", false], acute: ["´", false],
    grave: ["`", false], breve: ["˘", false], mathring: ["˚", false], overbrace: ["⏞", true],
});
const UNDER_ACCENTS = lookup({ underline: "_", underbrace: "⏟", underleftarrow: "←", underrightarrow: "→" });
/** Font commands: the alphabet their letters take (Unicode's mathematical alphanumerics), "normal" for upright. */
const FONTS = lookup({
    mathbf: "bold", mathit: "italic", boldsymbol: "bold-italic", bm: "bold-italic", mathcal: "script", mathscr: "script",
    mathfrak: "fraktur", mathbb: "double-struck", mathsf: "sans-serif", mathtt: "monospace", mathrm: "normal",
    mathup: "normal", rm: "normal", bf: "bold", it: "italic", cal: "script",
});
const TEXT_COMMANDS = new Set(["text", "textrm", "textnormal", "textup", "textit", "textbf", "textsf", "texttt", "mbox"]);
/** Where an alphabet starts in Unicode (capital A, small a, digit 0), and its letters that sit elsewhere. */
const ALPHABETS = lookup({
    bold: [0x1d400, 0x1d41a, 0x1d7ce, {}],
    italic: [0x1d434, 0x1d44e, null, { h: "ℎ" }],
    "bold-italic": [0x1d468, 0x1d482, 0x1d7ce, {}],
    script: [0x1d49c, 0x1d4b6, null, { B: "ℬ", E: "ℰ", F: "ℱ", H: "ℋ", I: "ℐ", L: "ℒ", M: "ℳ", R: "ℛ", e: "ℯ", g: "ℊ", o: "ℴ" }],
    fraktur: [0x1d504, 0x1d51e, null, { C: "ℭ", H: "ℌ", I: "ℑ", R: "ℜ", Z: "ℨ" }],
    "double-struck": [0x1d538, 0x1d552, 0x1d7d8, { C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ" }],
    "sans-serif": [0x1d5a0, 0x1d5ba, 0x1d7e2, {}],
    monospace: [0x1d670, 0x1d68a, 0x1d7f6, {}],
});
/** \not before these gives the crossed-out sign; before others a combining long stroke. */
const NEGATED = lookup({ "=": "≠", "<": "≮", ">": "≯", "∈": "∉", "≡": "≢", "⊂": "⊄", "⊃": "⊅", "⊆": "⊈", "⊇": "⊉", "∼": "≁", "≈": "≉", "≤": "≰", "≥": "≱", "∣": "∤", "∃": "∄" });
/** Dirac's notation (the braket package): \bra{a} is ⟨a|, \ket{a} is |a⟩, \braket{a|b} is ⟨a|b⟩. */
const DIRAC = lookup({ bra: ["⟨", "|"], ket: ["|", "⟩"], braket: ["⟨", "⟩"] });
/** \displaystyle and \textstyle: the value of displaystyle. */
const STYLES = lookup({ displaystyle: "true", textstyle: "false" });
const DELIMITER_SIZES = lookup({ big: "1.2em", Big: "1.8em", bigg: "2.4em", Bigg: "3em" });
/** Matrices and their fences. */
const MATRICES = lookup({ matrix: ["", ""], pmatrix: ["(", ")"], bmatrix: ["[", "]"], Bmatrix: ["{", "}"], vmatrix: ["|", "|"], Vmatrix: ["‖", "‖"], smallmatrix: ["", ""] });
const ALIGNED = new Set(["aligned", "align", "align*", "split", "alignat", "alignat*", "alignedat", "flalign", "flalign*", "eqnarray", "eqnarray*"]);
const GATHERED = new Set(["gathered", "gather", "gather*", "equation", "equation*", "multline", "multline*", "displaymath"]);

/** An element: its children (a list of elements) or its text, and its attributes if any. */
function element(tag, content, attrs) {
    const made = Array.isArray(content) ? { tag, children: content } : { tag, text: content };
    return attrs ? { ...made, attrs } : made;
}
const node = element;
const leaf = element;
const row = (children) => (children.length === 1 ? children[0] : node("mrow", children));
const operator = (text, attrs) => leaf("mo", text, attrs);

/** The tokens of a formula: a command (`\name` or `\` and one character), a number, or one character. Blanks are kept (\text reads them). */
function tokenize(tex) {
    const tokens = [];
    for (const match of tex.matchAll(/\\([A-Za-z]+\*?|[\s\S])|(\s+)|(\d+(?:\.\d+)?)|([\s\S])/gu)) {
        const [raw, command, blank, number] = match;
        if (command !== undefined) tokens.push({ kind: "command", value: command.trim() ? command : " ", raw });
        else if (blank !== undefined) tokens.push({ kind: "blank", value: raw, raw });
        else if (number !== undefined) tokens.push({ kind: "number", value: number, raw });
        else tokens.push({ kind: "char", value: raw, raw });
    }
    return tokens;
}

/**
 * A formula in LaTeX as MathML: a { tag: "math" } tree, or null when the formula holds something not known here or is not
 * well formed. `display`: a formula on its own lines (limits go under and over big operators).
 */
export function latexToMath(tex, display) {
    try {
        const parser = new Parser(tokenize(String(tex)), display);
        const children = parser.rowUntil(() => false);
        if (parser.index < parser.tokens.length || !children.length) return null;
        return node("math", [row(children)], display ? { display: "block", class: "markdown-math" } : { class: "markdown-math" });
    } catch {
        // Whatever stopped the reading (Unsupported, or a fault in this file), the formula stays text: the message is still shown.
        return null;
    }
}

class Parser {
    constructor(tokens, display) {
        this.tokens = tokens;
        this.index = 0;
        this.display = display;
        this.depth = 0;
        this.font = null;
    }
    peek() {
        while (this.tokens[this.index]?.kind === "blank") this.index++;
        return this.tokens[this.index];
    }
    next() { const token = this.peek(); if (token) this.index++; return token; }
    isChar(token, value) { return token?.kind === "char" && token.value === value; }
    isCommand(token, value) { return token?.kind === "command" && token.value === value; }
    expectChar(value) { if (!this.isChar(this.next(), value)) refuse(`expected ${value}`); }

    /** Atoms (with their scripts) up to a token `stop` accepts, or the end; `stop`'s token is not taken. */
    rowUntil(stop) {
        if (++this.depth > DEPTH_MAX) refuse("too deep");
        const children = [];
        for (let token = this.peek(); token && !stop(token); token = this.peek()) {
            const style = this.styleAt(token, stop);
            if (style) { children.push(style); break; }
            const split = this.fractionAt(token, stop, children);
            if (split) return this.leave([split]);
            const atom = this.scripted(this.atom());
            if (atom) children.push(...this.spaced(unary(atom, children.at(-1))));
        }
        return this.leave(children);
    }
    leave(children) { this.depth--; return children; }

    /** \displaystyle and its kin: the rest of the row in that style. */
    styleAt(token, stop) {
        if (token.kind !== "command" || !(token.value in STYLES)) return null;
        this.next();
        return node("mstyle", [row(this.rowUntil(stop))], { displaystyle: STYLES[token.value], scriptlevel: "0" });
    }
    /** `a \over b` and `n \choose k`: what came before over what comes after. */
    fractionAt(token, stop, before) {
        if (token.kind !== "command" || !["over", "choose", "atop"].includes(token.value)) return null;
        this.next();
        const after = this.rowUntil(stop);
        const fraction = node("mfrac", [row(before), row(after)], token.value === "over" ? undefined : { linethickness: "0" });
        return token.value === "choose" ? row([fence("("), fraction, fence(")")]) : fraction;
    }
    /** A function's name keeps a thin space from what follows it, as in LaTeX, unless a bracket follows. */
    spaced(atom) {
        if (!atom.fn) return [atom];
        delete atom.fn;
        const after = this.peek();
        const opens = after && (["(", "["].includes(after.value) || this.isCommand(after, "left"));
        return opens || !after ? [atom] : [atom, leaf("mspace", "", { width: "0.1667em" })];
    }

    /** The argument of a command: a group in braces, or one token (one digit of a number). */
    argument() {
        const token = this.peek();
        if (!token) refuse("argument missing");
        if (this.isChar(token, "{")) return row(this.group());
        if (token.kind === "number" && token.value.length > 1) {
            // x^23 is x² followed by 3: the argument is the first digit, the rest stays.
            const first = token.value[0];
            token.value = token.raw = token.value.slice(1);
            return leaf("mn", this.lettered(first));
        }
        return this.atom() ?? refuse("argument missing");
    }
    group() {
        this.expectChar("{");
        const children = this.rowUntil((token) => this.isChar(token, "}"));
        this.expectChar("}");
        return children;
    }
    /** An optional argument in brackets, or null. */
    optional() {
        if (!this.isChar(this.peek(), "[")) return null;
        this.next();
        const children = this.rowUntil((token) => this.isChar(token, "]"));
        this.expectChar("]");
        return row(children);
    }
    /** The text of a group as written (for \text, \operatorname, \begin's name and column spec). */
    rawGroup() {
        this.expectChar("{");
        let depth = 1, text = "";
        for (let token = this.tokens[this.index++]; token; token = this.tokens[this.index++]) {
            if (this.isChar(token, "{")) depth++;
            if (this.isChar(token, "}") && --depth === 0) return text;
            text += token.raw;
        }
        return refuse("group not closed");
    }

    /** One atom: a character, a number, a group or a command. Null for what shows nothing (\label, \nonumber). */
    atom() {
        if (++this.depth > DEPTH_MAX) refuse("too deep");
        try {
            const token = this.next() ?? refuse("atom missing");
            if (token.kind === "number") return this.number(token);
            if (token.kind === "char") return this.character(token.value);
            return this.command(token.value);
        } finally { this.depth--; }
    }
    number(token) { return leaf("mn", this.lettered(token.value)); }
    character(value) {
        if (value === "{") { this.index--; return row(this.group()); }
        if (value === "}" || value === "&" || value === "^" || value === "_") refuse(`stray ${value}`);
        if (value === "~") return leaf("mspace", "", { width: "0.25em" });
        if (value === "'") return node("msup", [node("mrow", []), operator("′")]);
        if (/\p{L}/u.test(value)) return this.identifier(value);
        if (/\p{N}/u.test(value)) return leaf("mn", value);
        return this.symbol(value);
    }
    identifier(value) {
        if (this.font === "normal") return leaf("mi", value, { mathvariant: "normal" });
        return leaf("mi", this.lettered(value));
    }
    /** A sign written as itself: minus is U+2212; brackets and bars do not stretch unless \left, \right or \big says so. */
    symbol(value) {
        const signs = { "-": "−", "*": "∗" };
        if ("()[]|/".includes(value)) return operator(value, { stretchy: "false" });
        return operator(signs[value] ?? value);
    }
    /** Letters and digits in the alphabet of the font command around them. */
    lettered(text) {
        const alphabet = ALPHABETS[this.font];
        if (!alphabet) return text;
        const [capital, small, digit, elsewhere] = alphabet;
        return [...text].map((ch) => {
            if (elsewhere[ch]) return elsewhere[ch];
            if (ch >= "A" && ch <= "Z") return String.fromCodePoint(capital + ch.charCodeAt(0) - 65);
            if (ch >= "a" && ch <= "z") return String.fromCodePoint(small + ch.charCodeAt(0) - 97);
            if (digit && ch >= "0" && ch <= "9") return String.fromCodePoint(digit + ch.charCodeAt(0) - 48);
            return ch;
        }).join("");
    }

    command(name) {
        const simple = this.simpleCommand(name);
        if (simple !== undefined) return simple;
        const handler = COMMANDS[name] ?? (name in FONTS ? FONT_COMMAND : null) ?? (TEXT_COMMANDS.has(name) ? COMMANDS.text : null);
        if (!handler) return refuse(`\\${name}`);
        return handler.call(this, name);
    }
    /** A command that stands for one sign or letter (undefined when it is not one). */
    simpleCommand(name) {
        if (name in GREEK) return leaf("mi", GREEK[name]);
        if (name in GREEK_UPPER) return leaf("mi", GREEK_UPPER[name], { mathvariant: "normal" });
        if (name in ORDINARY) return leaf("mi", ORDINARY[name], ORDINARY[name].length === 1 ? { mathvariant: "normal" } : undefined);
        if (name in OPERATORS) return operator(OPERATORS[name], FENCES.includes(OPERATORS[name]) ? { stretchy: "false" } : undefined);
        if (name in ESCAPED) return operator(ESCAPED[name]);
        if (name in SPACES) return leaf("mspace", "", { width: SPACES[name] });
        if (name in BIG_OPERATORS) return Object.assign(operator(BIG_OPERATORS[name]), { limits: true });
        if (name in INTEGRALS) return operator(INTEGRALS[name]);
        if (FUNCTIONS.has(name)) return Object.assign(leaf("mi", name), { fn: true });
        if (name in LIMIT_FUNCTIONS) return Object.assign(operator(LIMIT_FUNCTIONS[name], { movablelimits: "true", form: "prefix" }), { limits: true, fn: true });
        return undefined;
    }

    /** An atom with the scripts after it: ^, _ and primes. Big operators and braces take theirs under and over. */
    scripted(base) {
        if (!base) return base;
        let sub = null, sup = null, primes = "";
        for (let token = this.peek(); token; token = this.peek()) {
            if (this.isChar(token, "'")) { this.next(); primes += "′"; continue; }
            if (this.isCommand(token, "limits") || this.isCommand(token, "nolimits")) { this.next(); base.limits = token.value === "limits"; continue; }
            if (!this.isChar(token, "^") && !this.isChar(token, "_")) break;
            this.next();
            if (token.value === "^") { if (sup) refuse("double superscript"); sup = this.argument(); } else { if (sub) refuse("double subscript"); sub = this.argument(); }
        }
        if (primes) sup = sup ? row([operator(primes), sup]) : operator(primes);
        return this.withScripts(base, sub, sup);
    }
    withScripts(base, sub, sup) {
        const { limits, fn, brace } = base;
        delete base.limits;
        delete base.brace;
        if (!sub && !sup) return fn ? Object.assign(base, { fn }) : base;
        const under = limits && Boolean(this.display || base.attrs?.movablelimits || brace);
        const result = node(scriptTag(under, sub, sup), [base, ...[sub, sup].filter((script) => script)]);
        return fn ? Object.assign(result, { fn }) : result;
    }

    /** \left( … \middle| … \right): the fences stretch over what they hold. */
    delimiter() {
        const token = this.next();
        if (!token) refuse("delimiter missing");
        if (token.kind === "char" && "()[]|/.".includes(token.value)) return token.value === "." ? "" : token.value;
        if (token.kind === "char" && token.value === "<") return "⟨";
        if (token.kind === "char" && token.value === ">") return "⟩";
        if (token.kind === "command" && token.value in OPERATORS && "{}⟨⟩⌊⌋⌈⌉|‖∖".includes(OPERATORS[token.value])) return OPERATORS[token.value];
        return refuse("not a delimiter");
    }

    /** \begin{name} … \end{name}: rows split by \\, cells by &. */
    environment() {
        const name = this.rawGroup().trim();
        const columns = name === "array" || name === "alignat" || name === "alignat*" || name === "alignedat" ? this.rawGroup() : "";
        const rows = this.tableRows(name);
        return ENVIRONMENTS.call(this, name, rows, columns);
    }
    tableRows(name) {
        const rows = [[]];
        const stop = (token) => this.isChar(token, "&") || this.isCommand(token, "\\") || this.isCommand(token, "end") || this.isCommand(token, "cr");
        for (;;) {
            rows.at(-1).push(row(this.rowUntil(stop)));
            const token = this.next();
            if (!token) refuse("environment not closed");
            if (this.isCommand(token, "end")) break;
            if (token.value === "&") continue;
            this.optionalSkip();
            rows.push([]);
        }
        if (this.rawGroup().trim() !== name) refuse("environment closed by another name");
        const last = rows.at(-1);
        if (rows.length > 1 && last.length === 1 && last[0].tag === "mrow" && !last[0].children.length) rows.pop();
        return rows;
    }
    /** `\\[2pt]`: the space asked between rows is left to the browser. */
    optionalSkip() {
        if (!this.isChar(this.peek(), "[")) return;
        while (this.next() && !this.isChar(this.tokens[this.index - 1], "]"));
    }
}

/** The element of a base with scripts: under and over it (limits), or at its side. */
function scriptTag(under, sub, sup) {
    const tags = under ? ["munder", "mover", "munderover"] : ["msub", "msup", "msubsup"];
    if (sub && sup) return tags[2];
    return sub ? tags[0] : tags[1];
}
/** Brackets written without \left, \right or \big keep their size. */
const FENCES = "{}⟨⟩⌊⌋⌈⌉|‖";
/** A plus or minus at the start, or right after another sign, belongs to what follows (no space as around a sum). */
function unary(atom, before) {
    if (atom.tag !== "mo" || !["−", "+", "±", "∓"].includes(atom.text) || (before && before.tag !== "mo")) return atom;
    return { ...atom, attrs: { ...atom.attrs, form: "prefix" } };
}
const fence = (text) => operator(text, { stretchy: "true", fence: "true" });
const sized = (text, size) => operator(text, { stretchy: "true", minsize: size, maxsize: size });

/** A table: `aligns` is the alignment of each column, repeated when there are more columns. */
function table(rows, aligns, attrs = {}) {
    const trs = rows.map((cells) => node("mtr", cells.map((cell, index) => {
        const align = aligns[index % aligns.length];
        return node("mtd", [cell], { columnalign: align, class: `math-${align}` });
    })));
    return node("mtable", trs, attrs);
}
function ENVIRONMENTS(name, rows, columns) {
    if (name in MATRICES) {
        const [open, close] = MATRICES[name];
        const matrix = table(rows, ["center"], name === "smallmatrix" ? { class: "math-small" } : {});
        return open ? row([fence(open), matrix, fence(close)]) : matrix;
    }
    if (name === "cases" || name === "dcases") return row([fence("{"), table(rows, ["left"], { class: "math-cases" }), fence("")]);
    if (name === "rcases") return row([fence(""), table(rows, ["left"], { class: "math-cases" }), fence("}")]);
    if (ALIGNED.has(name)) return node("mstyle", [table(rows, ["right", "left"], { class: "math-aligned" })], { displaystyle: "true" });
    if (GATHERED.has(name)) return node("mstyle", [table(rows, ["center"])], { displaystyle: "true" });
    if (name === "array") {
        const aligns = [...columns].flatMap((ch) => ({ l: ["left"], c: ["center"], r: ["right"] })[ch] ?? []);
        return table(rows, aligns.length ? aligns : ["center"]);
    }
    return refuse(`environment ${name}`);
}

/** Commands that read arguments. `this` is the parser. */
const COMMANDS = Object.assign(Object.create(null), {
    frac() { return node("mfrac", [this.argument(), this.argument()]); },
    dfrac() { return node("mstyle", [node("mfrac", [this.argument(), this.argument()])], { displaystyle: "true" }); },
    tfrac() { return node("mstyle", [node("mfrac", [this.argument(), this.argument()])], { displaystyle: "false" }); },
    cfrac() { return node("mstyle", [node("mfrac", [this.argument(), this.argument()])], { displaystyle: "true" }); },
    binom() { return row([fence("("), node("mfrac", [this.argument(), this.argument()], { linethickness: "0" }), fence(")")]); },
    dbinom() { return node("mstyle", [COMMANDS.binom.call(this)], { displaystyle: "true" }); },
    tbinom() { return node("mstyle", [COMMANDS.binom.call(this)], { displaystyle: "false" }); },
    sqrt() {
        const index = this.optional();
        const base = this.argument();
        return index ? node("mroot", [base, index]) : node("msqrt", [base]);
    },
    left() {
        const open = this.delimiter();
        const inner = this.rowUntil((token) => this.isCommand(token, "right"));
        if (!this.isCommand(this.next(), "right")) refuse("\\left without \\right");
        return node("mrow", [fence(open), ...inner, fence(this.delimiter())]);
    },
    right() { return refuse("\\right without \\left"); },
    middle() { return fence(this.delimiter()); },
    big(name) { return sized(this.delimiter(), DELIMITER_SIZES[name.replace(/[lrm]$/u, "")]); },
    font(name) {
        const outer = this.font;
        this.font = FONTS[name];
        try { return this.argument(); } finally { this.font = outer; }
    },
    text() { return leaf("mtext", this.rawGroup().replace(/\\([{}$%&_#])/gu, "$1").replace(/\\ /gu, " ")); },
    operatorname(name) {
        const text = this.rawGroup().replace(/\\,/gu, " ").trim();
        if (name.endsWith("*")) return Object.assign(operator(text, { movablelimits: "true", form: "prefix" }), { limits: true, fn: true });
        return Object.assign(leaf("mi", text, text.length === 1 ? { mathvariant: "normal" } : undefined), { fn: true });
    },
    accent(name) {
        const [mark, stretchy] = ACCENTS[name];
        const base = this.argument();
        const result = node("mover", [base, operator(mark, { stretchy: String(stretchy) })], { accent: "true" });
        return name === "overbrace" ? Object.assign(result, { limits: true, brace: true }) : result;
    },
    underAccent(name) {
        const result = node("munder", [this.argument(), operator(UNDER_ACCENTS[name], { stretchy: "true" })], { accentunder: "true" });
        return name === "underbrace" ? Object.assign(result, { limits: true, brace: true }) : result;
    },
    dirac(name) {
        const [open, close] = DIRAC[name];
        return row([operator(open, { stretchy: "false" }), this.argument(), operator(close, { stretchy: "false" })]);
    },
    // \boxed{…} (amsmath): a frame around its argument, the answer of a calculation. MathML Core has no element for a frame:
    // a row with a class, its border is the style sheet's.
    boxed() { return node("mrow", [this.argument()], { class: "math-boxed" }); },
    overset() { const over = this.argument(); return node("mover", [this.argument(), over]); },
    underset() { const under = this.argument(); return node("munder", [this.argument(), under]); },
    xarrow(name) {
        const below = this.optional();
        const above = this.argument();
        const arrow = operator(name === "xleftarrow" ? "←" : "→", { stretchy: "true", minsize: "2em" });
        return below ? node("munderover", [arrow, below, above]) : node("mover", [arrow, above]);
    },
    not() {
        const next = this.atom();
        if (next?.tag !== "mo" && next?.tag !== "mi") return refuse("\\not before a group");
        return operator(NEGATED[next.text] ?? `${next.text}\u0338`);
    },
    pmod() { return row([leaf("mspace", "", { width: "0.4em" }), operator("(", { stretchy: "false" }), leaf("mi", "mod"), leaf("mspace", "", { width: "0.3333em" }), this.argument(), operator(")", { stretchy: "false" })]); },
    mod() { return row([leaf("mspace", "", { width: "0.5em" }), leaf("mi", "mod"), leaf("mspace", "", { width: "0.3333em" })]); },
    tag() { const text = this.rawGroup(); return row([leaf("mspace", "", { width: "2em" }), leaf("mtext", `(${text})`)]); },
    "tag*"() { return row([leaf("mspace", "", { width: "2em" }), leaf("mtext", this.rawGroup())]); },
    label() { this.rawGroup(); return null; },
    nonumber() { return null; },
    notag() { return null; },
    begin() { return this.environment(); },
    end() { return refuse("\\end without \\begin"); },
    "\\"() { return refuse("line break outside a table"); },
});
for (const name of ["bigl", "bigr", "bigm", "Big", "Bigl", "Bigr", "Bigm", "bigg", "biggl", "biggr", "biggm", "Bigg", "Biggl", "Biggr", "Biggm"]) COMMANDS[name] = COMMANDS.big;
for (const name of Object.keys(ACCENTS)) COMMANDS[name] = COMMANDS.accent;
for (const name of Object.keys(UNDER_ACCENTS)) COMMANDS[name] = COMMANDS.underAccent;
for (const name of Object.keys(DIRAC)) COMMANDS[name] = COMMANDS.dirac;
COMMANDS["operatorname*"] = COMMANDS.operatorname;
COMMANDS.stackrel = COMMANDS.overset;
COMMANDS.xrightarrow = COMMANDS.xarrow;
COMMANDS.xleftarrow = COMMANDS.xarrow;
// The names above that only name a shared reading are not commands of LaTeX: "\accent{x}" is an unknown command.
const FONT_COMMAND = COMMANDS.font;
for (const name of ["font", "accent", "underAccent", "dirac", "xarrow"]) delete COMMANDS[name];
