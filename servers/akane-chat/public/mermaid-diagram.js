// T322: the Mermaid diagrams of a message. message-format.js leaves a closed ```mermaid block as <div class="markdown-mermaid">
// with its text inside; here a message that is no longer being written gets each diagram drawn over its text, in a frame apart from
// the chat (mermaid-frame.html: sandboxed, no access to this page, its own Content-Security-Policy), because the text comes from a
// Character or the web and is not trusted. Akane Chat gets Mermaid once, the first time a diagram is to be drawn (/api/mermaid/prepare:
// it is not in the product); while it does, the block says so. When Mermaid is not there (switched off in Settings, or it could not be
// got) or the text is not a diagram Mermaid can draw, the text is shown as it is.

/** The one asking of a page: whether Akane Chat has Mermaid to draw with (false when it is switched off or could not be got). */
let ready = null;
function libraryReady() {
    ready ??= fetch("/api/mermaid/prepare", { method: "POST", cache: "no-store" })
        .then((response) => (response.ok ? response.json() : { ready: false }))
        .then((answer) => answer.ready === true, () => false)
        .then((yes) => { if (!yes) ready = null; return yes; }); // asked again for the next diagram (the server waits between tries)
    return ready;
}

/** Draws the diagrams of a message's bubble; `t` gives the screen's words. */
export function drawDiagrams(bubble, t) {
    const places = [...bubble.querySelectorAll(".markdown-mermaid:not([data-drawn])")];
    if (!places.length) return;
    for (const place of places) {
        place.dataset.drawn = "waiting";
        const note = document.createElement("p"); note.className = "markdown-mermaid-note"; note.textContent = t("chat.mermaidPreparing");
        place.prepend(note);
    }
    libraryReady().then((yes) => {
        for (const place of places) {
            place.querySelector(".markdown-mermaid-note")?.remove();
            if (yes && place.isConnected) drawDiagram(place);
            else place.dataset.drawn = "text";
        }
    });
}

function drawDiagram(place) {
    const source = place.querySelector("code")?.textContent ?? "";
    const frame = document.createElement("iframe");
    frame.className = "markdown-mermaid-frame";
    frame.setAttribute("sandbox", "allow-scripts"); // no allow-same-origin: the frame is of no origin and cannot reach this page
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.title = "Mermaid";
    frame.hidden = true;
    const answered = (event) => {
        if (!frame.isConnected) { window.removeEventListener("message", answered); return; } // the message was drawn again
        if (event.source !== frame.contentWindow || typeof event.data !== "object" || event.data === null) return;
        if (event.data.type === "drawn" && Number.isFinite(event.data.height) && Number.isFinite(event.data.width)) {
            frame.style.width = `${Math.ceil(event.data.width)}px`; // no wider than the bubble (style.css)
            frame.style.height = `${Math.ceil(event.data.height)}px`;
            frame.hidden = false; place.dataset.drawn = "diagram";
            const text = place.querySelector(".markdown-code");
            if (text) text.hidden = true; // the text under the diagram
        } else if (event.data.type === "failed") {
            window.removeEventListener("message", answered); frame.remove(); place.dataset.drawn = "text";
        }
    };
    window.addEventListener("message", answered);
    frame.addEventListener("load", () => {
        frame.contentWindow?.postMessage({ source, dark: document.documentElement.dataset.theme === "dark", font: getComputedStyle(place).fontFamily }, "*");
    }, { once: true });
    frame.src = "/mermaid-frame.html";
    place.append(frame);
}
