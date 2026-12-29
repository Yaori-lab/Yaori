// T322: draws the one Mermaid diagram the chat sends (mermaid-diagram.js) and answers with its height, or that it cannot be drawn.
// The page is sandboxed without an origin and its Content-Security-Policy allows nothing but this program's scripts and the styles
// Mermaid writes; "strict" makes Mermaid treat the text as text (no HTML in labels, no clicks, no scripts).
"use strict";
let asked = false;
window.addEventListener("message", (event) => {
    if (event.source !== window.parent || asked || typeof event.data?.source !== "string") return;
    asked = true;
    draw(event.data.source, event.data.dark === true, typeof event.data.font === "string" ? event.data.font : "");
});
/** font: the chat's own font family (its ui-theme.css), which the frame has no way to read itself. */
async function draw(source, dark, font) {
    const answer = (data) => window.parent.postMessage(data, "*");
    try {
        const mermaid = globalThis.mermaid;
        const wrapping = { wrappingWidth: LABEL_WIDTH };
        if (font) document.body.style.fontFamily = font;
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: dark ? "dark" : "default", fontFamily: getComputedStyle(document.body).fontFamily,
            flowchart: wrapping, class: wrapping, state: wrapping, er: wrapping, block: wrapping });
        const { svg } = await mermaid.render("diagram-svg", source);
        const place = document.getElementById("diagram");
        document.documentElement.classList.toggle("dark", dark); // the frame's color scheme is the chat's, so its background stays clear
        place.innerHTML = svg;
        for (const label of place.querySelectorAll("text")) balanceLines(label);
        // the width the diagram asks for (Mermaid writes it as the SVG's max-width), and the height it has at the width it is given
        const wanted = Number.parseFloat(place.firstElementChild?.style.maxWidth) || place.getBoundingClientRect().width;
        const tell = () => answer({ type: "drawn", width: wanted, height: place.getBoundingClientRect().height });
        tell();
        new ResizeObserver(tell).observe(place);
    } catch {
        answer({ type: "failed" });
    }
}

/** The width a label is wrapped at (Mermaid's own, 120 px, broke a nine-letter Japanese label). */
const LABEL_WIDTH = 200;
/** Letters that do not begin a line in Japanese and Chinese (the closing marks and the small kana a line may not start with). */
const NOT_FIRST = new Set("\u3001\u3002\uff0c\uff0e,.!?\uff01\uff1f)\uff09\u300d\u300f\u3011\u3015\u3009\u300b]\uff5d}\u30fc\u3041\u3043\u3045\u3047\u3049\u3063\u3083\u3085\u3087\u308e\u30a1\u30a3\u30a5\u30a7\u30a9\u30c3\u30e3\u30e5\u30e7\u30ee\u30f5\u30f6\u30fb\uff1a\uff1b");
/**
 * A label Mermaid wrapped without spaces (Japanese, Chinese) is broken where the width ran out, leaving one or two letters on the
 * last line (a nine-letter label as eight letters and one). Its letters are shared out evenly over the same lines, no line longer than Mermaid's longest
 * (so they fit the box it drew): a line ends at a word's end when one is near (the browser's word breaks), and does not begin with a
 * closing mark.
 */
function balanceLines(label) {
    const lines = [...label.children].filter((child) => child.tagName === "tspan");
    if (lines.length < 2 || lines.some((line) => /\s/u.test(line.textContent.trim()) || line.children.length)) return;
    const texts = lines.map((line) => [...line.textContent.trim()]);
    const letters = texts.flat(), longest = Math.max(...texts.map((text) => text.length));
    const size = Math.ceil(letters.length / lines.length);
    const wordEnds = new Set();
    let at = 0;
    for (const { segment } of new Intl.Segmenter(undefined, { granularity: "word" }).segment(letters.join(""))) wordEnds.add(at += [...segment].length);
    let start = 0;
    lines.forEach((line, index) => {
        let end = letters.length;
        if (index < lines.length - 1) {
            end = Math.min(letters.length, start + size);
            const near = [0, -1, 1, -2, 2].map((step) => end + step).find((one) => wordEnds.has(one) && one > start && one - start <= longest);
            if (near !== undefined) end = near;
            while (end < letters.length && end - start < longest && NOT_FIRST.has(letters[end])) end++;
        }
        line.textContent = letters.slice(start, end).join("");
        start = end;
    });
}
