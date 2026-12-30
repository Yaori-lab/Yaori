import { codePieces, fenceName } from "./code-colors.js";
import { latexToMath } from "./math-format.js";

export function escapeHtml(text) {
    return String(text)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

// v0.8.15.117 (https URLs as links, more of Markdown; not Mermaid): links go only to https. A link
// is made only from a URL the browser's URL parser accepts as https without a user name or password (a link that
// shows one site and opens another, `https://site@other`, is left as text). The page is opened in a new tab with no
// opener and no referrer, so the chat stays where it is and the site learns nothing of it.
const URL_MAX = 2048;
const LABEL_MAX = 500;
function linkHref(raw) {
    if (raw.length > URL_MAX) return null;
    let url;
    try { url = new URL(raw); } catch { return null; }
    if (url.protocol !== "https:" || url.username || url.password || !url.hostname) return null;
    return url.href;
}
function linkHtml(href, labelHtml) {
    return `<a class="markdown-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${labelHtml}</a>`;
}
// A URL written in the text: printable ASCII but quotes, angle brackets and the backtick (a letter outside ASCII, as in
// Japanese written right after the URL, ends it). Trailing punctuation belongs to the sentence, and a closing bracket
// belongs to the URL only when the URL opened it.
const BARE_URL = /https:\/\/[\x21\x23-\x26\x28-\x3B\x3D\x3F-\x5F\x61-\x7E]+/gu;
function trimBareUrl(url) {
    let end = url.length;
    for (;;) {
        const last = url[end - 1];
        if (".,;:!?*_~".includes(last)) { end--; continue; }
        if (last === ")" || last === "]") {
            const open = last === ")" ? "(" : "[";
            const part = url.slice(0, end);
            if (part.split(open).length < part.split(last).length) { end--; continue; }
        }
        return url.slice(0, end);
    }
}
// [label](https://…): the label has no brackets and stays on one line; the URL may hold one level of brackets
// (`https://example.org/wiki/Name_(word)`).
const MARKDOWN_LINK = /\[([^\[\]\n]+)\]\((https:\/\/(?:[^\s<>()]|\([^\s<>()]*\))+)\)/gu;

// T321: a formula inside a line: $$…$$ (shown on its own line), \(…\) (on one line), and $…$ (\[…\] only on lines of its own:
// a bracket written \[ like this\] in a sentence stays text). A $ opens a formula only before a
// character that is not blank and closes it only after one, and not right before a digit or a letter, so that amounts of
// money ("$5 and $10", "US$5") stay text. A formula LaTeX math in this file cannot turn into MathML stays text as written.
const INLINE_MATH = /\$\$((?:\\[\s\S]|[^$\\])+?)\$\$|\\\(([^\n]+?)\\\)|(?<![\\$\w])\$(?![\s$])((?:\\.|[^$\\\n])*?[^\s\\$])\$(?![\w$])/gu;
// A formula opened and not closed: $$ (to the next empty line), \( and $ (to the end of the line). A $ or $$ counts only when
// a sign of a formula follows in that text (\ ^ {, or a single letter before _): "use $PATH and **this**" and "$5 for *all*"
// are sentences and keep their emphasis and links.
const MATH_SIGN = String.raw`(?:[\\^{]|(?<![\p{L}\p{N}_])\p{L}_)`;
const UNCLOSED_SIGN = new RegExp(MATH_SIGN, "u");
// The sign is looked for once in what a mark takes (not from every $ again: a long line of amounts of money stays quick). A
// mark without a sign takes the rest of its line or paragraph as it is: no later mark there has a sign either.
const UNCLOSED_MATH = /\$\$(?:(?!\n[ \t]*\n)[\s\S])*|\\\([^\n]*|(?<![\\$\w])\$(?![\s$])[^\n]*/gu;
const unclosedFormula = (match) => match.startsWith("\\(") || UNCLOSED_SIGN.test(match.slice(match.startsWith("$$") ? 2 : 1));
/** The HTML of a formula's MathML tree (every text escaped), or "" for none. */
function mathHtml(tree) {
    if (!tree) return "";
    const attrs = Object.entries(tree.attrs ?? {}).map(([name, value]) => ` ${name}="${escapeHtml(value)}"`).join("");
    const inner = tree.text !== undefined ? escapeHtml(tree.text) : tree.children.map(mathHtml).join("");
    return `<${tree.tag}${attrs}>${inner}</${tree.tag}>`;
}

const TOKEN = /(\d+)/gu;
function renderInlineHtml(text) {
    // Code spans and links are taken out first and put back last, so that no later pattern (emphasis, the colour of
    // corner brackets and full-width parentheses) reaches into them or into a link's href. A link's label may hold a code span: both use one table.
    const tokens = [];
    const keep = (html) => { const token = `${tokens.length}`; tokens.push(html); return token; };
    // The two private-use characters that mark a token are never taken from the text (a mark written in the text would
    // point at a token, or at the token that holds it, and putting it back would not end).
    let source = String(text).replace(/[]/gu, "�");
    source = source.replace(/`([^`\n]+)`/gu, (_match, code) => keep(`<code>${escapeHtml(code)}</code>`));
    source = source.replace(INLINE_MATH, (match, ...groups) => {
        // A formula holding a code span already taken out (its marks) stays text, so that the code is put back whole.
        if (/[\uE000\uE001]/u.test(match)) return match;
        const [dollars, parentheses, dollar] = groups;
        // A formula that cannot be shown is its text as written: kept out like code, so no emphasis reaches into it.
        return keep(mathHtml(latexToMath(dollars ?? parentheses ?? dollar, dollars !== undefined)) || escapeHtml(match));
    });
    // A formula opened and not closed (the message is still being typed) is its text as written too, to the end of its line.
    source = source.replace(UNCLOSED_MATH, (match) => (unclosedFormula(match) ? keep(escapeHtml(match)) : match));
    source = source.replace(MARKDOWN_LINK, (match, label, url) => {
        const href = label.length <= LABEL_MAX ? linkHref(url) : null;
        return href ? keep(linkHtml(href, formatInline(label))) : match;
    });
    source = source.replace(BARE_URL, (match) => {
        if (match.length > URL_MAX) return match;
        const url = trimBareUrl(match), href = linkHref(url);
        return href ? keep(linkHtml(href, escapeHtml(url))) + match.slice(url.length) : match;
    });
    const restore = (html) => html.replace(TOKEN, (_match, index) => restore(tokens[Number(index)] ?? ""));
    return restore(formatInline(source));
}
/** Emphasis and the colour of corner brackets and full-width parentheses over escaped text (tokens pass through untouched). */
function formatInline(source) {
    let html = escapeHtml(source);
    html = html.replace(/\*\*\*([^*\n]+)\*\*\*/gu, "<strong><em>$1</em></strong>");
    html = html.replace(/\*\*(.+?)\*\*/gsu, "<strong>$1</strong>");
    html = html.replace(/(^|[^\p{L}\p{N}_])__([^_\n]+)__(?![\p{L}\p{N}_])/gu, "$1<strong>$2</strong>");
    html = html.replace(/~~(.+?)~~/gsu, "<del>$1</del>");
    html = html.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/gu, "$1<em>$2</em>");
    // `_` inside a word (snake_case, or between letters of any script) is not emphasis.
    html = html.replace(/(^|[^\p{L}\p{N}_])_([^_\n]+)_(?![\p{L}\p{N}_])/gu, "$1<em>$2</em>");
    // Treat full-width/half-width bracket variants as the same pair so mixed
    // output such as a corner bracket closed by a half-width one, or a full-width parenthesis closed by a half-width one, receives the same chat coloring.
    html = html.replace(/[「｢]([^「｢」｣\n]*)[」｣]/gu, '<span class="dialogue">$&</span>');
    html = html.replace(/[（(]([^（）()\n]*)[）)]/gu, '<span class="parenthetical">$&</span>');
    return html;
}

function splitTableRow(line) {
    let source = String(line).trim();
    if (source.startsWith("|")) source = source.slice(1);
    if (source.endsWith("|")) source = source.slice(0, -1);

    const cells = [];
    let current = "";
    let escaped = false;
    let inCode = false;
    for (const ch of source) {
        if (escaped) {
            current += ch;
            escaped = false;
            continue;
        }
        if (ch === "\\") {
            current += ch;
            escaped = true;
            continue;
        }
        if (ch === "`") {
            inCode = !inCode;
            current += ch;
            continue;
        }
        if (ch === "|" && !inCode) {
            cells.push(current.trim().replace(/\\\|/gu, "|"));
            current = "";
            continue;
        }
        current += ch;
    }
    cells.push(current.trim().replace(/\\\|/gu, "|"));
    return cells;
}

function tableAlignment(cell) {
    const value = String(cell).trim();
    if (!/^:?-+:?$/u.test(value)) return null;
    if (value.startsWith(":") && value.endsWith(":")) return "center";
    if (value.endsWith(":")) return "right";
    if (value.startsWith(":")) return "left";
    return "start"; // T166: no alignment written: the start of the line (the left, or the right in a right-to-left language)
}

function parseTableAt(lines, start) {
    if (start + 1 >= lines.length || !lines[start].includes("|")) return null;
    const headers = splitTableRow(lines[start]);
    const separators = splitTableRow(lines[start + 1]);
    if (headers.length < 2 || separators.length !== headers.length) return null;
    const alignments = separators.map(tableAlignment);
    if (alignments.some((alignment) => alignment === null)) return null;

    const rows = [];
    let index = start + 2;
    while (index < lines.length && lines[index].trim() && lines[index].includes("|")) {
        const cells = splitTableRow(lines[index]);
        if (cells.length !== headers.length) break;
        rows.push(cells);
        index++;
    }

    // v0.8.15.8: a class, not a style attribute (the page's Content-Security-Policy does not allow inline styles, so the
    // alignment was dropped). The classes are in style.css.
    const headerHtml = headers.map((cell, i) => `<th class="markdown-align-${alignments[i]}">${renderInlineHtml(cell)}</th>`).join("");
    const bodyHtml = rows.map((row) => `<tr>${row.map((cell, i) => `<td class="markdown-align-${alignments[i]}">${renderInlineHtml(cell)}</td>`).join("")}</tr>`).join("");
    return {
        nextIndex: index,
        html: `<div class="markdown-table-wrap"><table class="markdown-table"><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`,
    };
}

// v0.8.15.117: the blocks of Markdown, each read from the start of a line (up to 3 spaces before it). One pass over the
// lines; nothing is guessed: a line that is not exactly one of these is text.
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/u;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(\S.*)$/u;
const QUOTE = /^ {0,3}> ?(.*)$/u;
const LIST_ITEM = /^( *)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/u;
const QUOTE_DEPTH_MAX = 8;
const LIST_DEPTH_MAX = 8;

/**
 * v0.8.15.120 (AC-SEC-06 of the security review of v0.8.15.118): a heading's closing `#`s (after a space or tab)
 * and its trailing blanks are taken off in one pass from the end. The pattern /[ \t]+#+[ \t]*$/ tried every start in a
 * long run of blanks: "# x" + 80,000 spaces + "x" took seconds.
 */
function headingTitle(raw) {
    const blank = (ch) => ch === " " || ch === "\t";
    let end = raw.length;
    while (end > 0 && blank(raw[end - 1])) end--;
    let hashes = end;
    while (hashes > 0 && raw[hashes - 1] === "#") hashes--;
    if (hashes < end && hashes > 0 && blank(raw[hashes - 1])) end = hashes;
    return raw.slice(0, end).trim();
}
function isRule(line) {
    const indent = line.length - line.trimStart().length;
    const marks = line.replace(/[ \t]/gu, "");
    return indent <= 3 && marks.length >= 3 && /^(?:-+|\*+|_+)$/u.test(marks);
}
function fenceAt(lines, start) {
    const open = FENCE.exec(lines[start]);
    if (!open || (open[1][0] === "`" && open[2].includes("`"))) return null;
    const mark = open[1][0], size = open[1].length;
    let index = start + 1;
    const code = [];
    let closed = false;
    for (; index < lines.length; index++) {
        const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/u.exec(lines[index]);
        if (close && close[1][0] === mark && close[1].length >= size) { index++; closed = true; break; }
        code.push(lines[index]);
    }
    // An unclosed fence runs to the end of the message (also while the message is still being typed).
    const html = `<pre class="markdown-code"><code>${codeHtml(code.join("\n"), open[2])}</code></pre>`;
    // T322: a closed ```mermaid block is the place of a diagram, its text inside (no language of colours, so as written):
    // the chat draws the diagram over it in a frame of its own (mermaid-diagram.js), and the text stays when it cannot.
    // An unclosed one is still being written: code.
    if (closed && fenceName(open[2]) === "mermaid") return { nextIndex: index, html: `<div class="markdown-mermaid">${html}</div>` };
    return { nextIndex: index, html };
}
/** T321: a code block's text in the colours of the language its fence names (code-colors.js); no colour for another. */
function codeHtml(code, info) {
    return codePieces(code, info).map(({ text, kind }) => (kind ? `<span class="code-${kind}">${escapeHtml(text)}</span>` : escapeHtml(text))).join("");
}
// T321: a formula on lines of its own: $$ … $$, \[ … \], or \begin{equation|align|gather}…\end{…}, on one line or several.
// A formula not yet closed (the message still being typed) or not known is its text as written.
const DISPLAY_OPEN = /^ {0,3}(\$\$|\\\[|\\begin\{(equation|align|gather|multline)(\*?)\})/u;
/** The opening of a formula block on a line: its closing mark, where the formula starts, where to look for the closing mark. */
function displayOpen(line) {
    const open = DISPLAY_OPEN.exec(line);
    if (!open) return null;
    const indent = open[0].length - open[1].length;
    if (open[2]) return { close: `\\end{${open[2]}${open[3]}}`, from: indent, after: open[1].length };
    return { close: open[1] === "$$" ? "$$" : "\\]", from: open[0].length, after: 0 };
}
function displayMathAt(lines, start) {
    const open = displayOpen(lines[start]);
    if (!open) return null;
    const { close } = open, environment = close.startsWith("\\end");
    const text = [];
    for (let index = start; index < lines.length; index++) {
        const line = index === start ? lines[index].slice(open.from) : lines[index];
        const at = line.indexOf(close, index === start ? open.after : 0);
        if (at < 0) { text.push(line); continue; }
        const trailing = Boolean(line.slice(at + close.length).trim());
        if (trailing && index === start) return null; // "$$x$$ and more" on one line: a formula inside the line
        text.push(line.slice(0, environment ? at + close.length : at));
        const html = trailing ? "" : mathHtml(latexToMath(text.join("\n"), true));
        return { nextIndex: index + 1, html: html ? `<div class="markdown-math-block">${html}</div>` : writtenBlock(lines, start, index) };
    }
    return unclosedMathAt(lines, start, close);
}
/**
 * A formula block not closed (the message is still being typed): as written up to the next empty line, so no emphasis reaches
 * into it. "$$ is the number of this shell, **really**" is a sentence: without a sign of a formula the lines are ordinary text.
 */
function unclosedMathAt(lines, start, close) {
    let end = start;
    while (end + 1 < lines.length && lines[end + 1].trim()) end++;
    if (close === "$$" && !UNCLOSED_SIGN.test(lines.slice(start, end + 1).join("\n"))) return null;
    return { nextIndex: end + 1, html: writtenBlock(lines, start, end) };
}
/**
 * The lines of a formula block that cannot be shown or is not closed, as written: kept apart, so that its closing mark is not read as
 * the opening of a formula after it, and no other formatting reaches into it. Its class keeps its lines as they were written
 * (a formula the browser lays out has no lines of text to keep).
 */
function writtenBlock(lines, start, end) {
    return `<div class="markdown-math-block markdown-math-written">${escapeHtml(lines.slice(start, end + 1).join("\n"))}</div>`;
}
function listAt(lines, start) {
    const { items, nextIndex } = listItemsAt(lines, start);
    return { nextIndex, html: listHtml(items) };
}
/** v0.8.23.35.2 (T54): reads the items of a list from its first line; returns them and the line after the list. */
function listItemsAt(lines, start) {
    const items = [];
    let index = start;
    for (; index < lines.length; index++) {
        const line = lines[index];
        const item = LIST_ITEM.exec(line);
        if (item) {
            if (isRule(line)) break;
            items.push(listItem(item));
        } else if (!line.trim()) {
            // A blank line ends the list unless the list goes on right after it.
            if (!(index + 1 < lines.length && isListItemLine(lines[index + 1]))) break;
        } else if (items.length && line.length - line.trimStart().length > items.at(-1).indent) {
            // A line indented under the item goes on with it.
            items.at(-1).lines.push(line.trim());
        } else break;
    }
    return { items, nextIndex: index };
}
/** v0.8.23.35.2 (T54): one list item from the match of its line (indent, kind, start number, first line of text). */
function listItem(match) {
    const marker = match[2], ordered = /\d/u.test(marker);
    return { indent: match[1].length, ordered, number: ordered ? Number.parseInt(marker, 10) : 0, lines: [match[3]] };
}
/** v0.8.23.35.2 (T54): whether a line starts a list item (a rule such as "- - -" does not). */
function isListItemLine(line) {
    return LIST_ITEM.test(line) && !isRule(line);
}
/** v0.8.23.35.2 (T54): the HTML of the items, nested by their indents. */
function listHtml(items) {
    let html = "";
    const open = [];
    for (const item of items) {
        html += closeLists(open, item.indent);
        html += placeListItem(open, item);
        html += `<li>${renderInlineHtml(item.lines.join("\n"))}`;
    }
    return html + closeLists(open, -Infinity);
}
/** v0.8.23.35.2 (T54): closes the open lists that are indented deeper than an item. */
function closeLists(open, indent) {
    let html = "";
    while (open.length && indent < open.at(-1).indent) html += `</li></${open.pop().tag}>`;
    return html;
}
/** v0.8.23.35.2 (T54): ends the previous item, or opens a list for the item (a sibling, a new kind, or one level deeper). */
function placeListItem(open, item) {
    const tag = item.ordered ? "ol" : "ul";
    const top = open.at(-1);
    if (top && item.indent === top.indent && top.tag === tag) return "</li>";
    if (top && (item.indent === top.indent || open.length >= LIST_DEPTH_MAX)) {
        if (top.tag === tag) return "</li>";
        return `</li></${open.pop().tag}>${openList(open, item, tag)}`;
    }
    return openList(open, item, tag);
}
/** v0.8.23.35.2 (T54): opens a list for an item and keeps it on the stack of open lists. */
function openList(open, item, tag) {
    open.push({ indent: item.indent, tag });
    return listOpen(item);
}
function listOpen(item) {
    if (!item.ordered) return '<ul class="markdown-list">';
    return item.number === 1 ? '<ol class="markdown-list">' : `<ol class="markdown-list" start="${item.number}">`;
}

export function renderMessageHtml(text) {
    return renderBlocks(text, 0);
}
function renderBlocks(text, depth) {
    const lines = String(text).split("\n").map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line));
    const output = [];
    let plain = [];

    // Text next to a block loses the blank lines that only separated it from the block (the block has its own margin).
    // v0.8.15.120 (E117-01 of the efficiency review): the leading blank lines are counted and cut once (shift()
    // one at a time took seconds after a block followed by 100,000 empty lines).
    const flushPlain = (beforeBlock) => {
        if (output.length && typeof output.at(-1) === "object") {
            let first = 0;
            while (first < plain.length && !plain[first].trim()) first++;
            if (first) plain = plain.slice(first);
        }
        if (beforeBlock) while (plain.length && !plain.at(-1).trim()) plain.pop();
        if (plain.length) output.push(renderInlineHtml(plain.join("\n")));
        plain = [];
    };
    const block = (html) => { flushPlain(true); output.push({ html }); };

    for (let index = 0; index < lines.length;) {
        const line = lines[index];
        const fence = fenceAt(lines, index);
        if (fence) { block(fence.html); index = fence.nextIndex; continue; }
        const math = displayMathAt(lines, index);
        if (math) { block(math.html); index = math.nextIndex; continue; }
        const heading = HEADING.exec(line);
        if (heading) {
            const level = heading[1].length, title = headingTitle(heading[2]);
            block(`<h${level} class="markdown-heading">${renderInlineHtml(title)}</h${level}>`);
            index++;
            continue;
        }
        if (isRule(line)) { block('<hr class="markdown-rule">'); index++; continue; }
        if (QUOTE.test(line) && depth < QUOTE_DEPTH_MAX) {
            const quoted = [];
            for (let match; index < lines.length && (match = QUOTE.exec(lines[index])); index++) quoted.push(match[1]);
            block(`<blockquote class="markdown-quote">${renderBlocks(quoted.join("\n"), depth + 1)}</blockquote>`);
            continue;
        }
        if (LIST_ITEM.test(line)) {
            const list = listAt(lines, index);
            block(list.html);
            index = list.nextIndex;
            continue;
        }
        const table = parseTableAt(lines, index);
        if (table) { block(table.html); index = table.nextIndex; continue; }
        plain.push(line);
        index++;
    }
    flushPlain(false);
    return output.map((part) => (typeof part === "object" ? part.html : part)).join("");
}
