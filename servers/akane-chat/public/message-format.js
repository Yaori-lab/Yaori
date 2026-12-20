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
    for (; index < lines.length; index++) {
        const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/u.exec(lines[index]);
        if (close && close[1][0] === mark && close[1].length >= size) { index++; break; }
        code.push(lines[index]);
    }
    // An unclosed fence runs to the end of the message (also while the message is still being typed).
    return { nextIndex: index, html: `<pre class="markdown-code"><code>${escapeHtml(code.join("\n"))}</code></pre>` };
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
