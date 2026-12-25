/**
 * v0.8.13.17: LLM Activity inside the chat screen. In a tall window it is below the chat, in a wide one right of it;
 * the line between them can be dragged. Its × closes the pane (LLM Activity keeps running). "Open in a separate tab"
 * keeps the earlier way (for a second display). The choice, the size and whether it was open are kept per browser.
 */
import { isAppWindow } from "./app-window.js"; // T275

const MODE_KEY = "yaori.llmActivity.mode", SIZE_KEY = "yaori.llmActivity.size", OPEN_KEY = "yaori.llmActivity.open";
const MIN = 0.15, MAX = 0.85, DEFAULT_SIZE = 0.35;
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* not kept */ } };
const clamp = (value) => Math.min(MAX, Math.max(MIN, value));

/** The page LLM Activity shows inside Akane Chat (its × then closes the pane instead of quitting). */
export function embeddedUrl(url) {
    const target = new URL(url);
    target.searchParams.set("embedded", "1");
    // v0.8.15.17: no language is passed; LLM Activity is in English only.
    return target.href;
}

/**
 * v0.8.19.125 (where LLM Activity is shown was reset by an update): the choice is kept by Akane Chat
 * (/api/ui/llm-activity-mode, config/settings.json); the browser's copy is only what is shown before it answers.
 */
function followSavedMode(win, mode) {
    if (typeof win.fetch !== "function") return;
    void win.fetch("/api/ui/llm-activity-mode", { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).then((saved) => {
        if (saved?.mode !== "inline" && saved?.mode !== "tab") return;
        mode.value = saved.mode; write(MODE_KEY, saved.mode);
    }).catch(() => { /* the browser's copy stays */ });
}
function saveMode(win, value) {
    if (typeof win.fetch !== "function") return;
    void win.fetch("/api/ui/llm-activity-mode", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: value }) }).catch(() => { /* kept in the browser only */ });
}

export function installLlmPane({ doc = document, win = window } = {}) {
    const $ = (selector) => doc.querySelector(selector);
    const workspace = $("#workspace"), pane = $("#llm-pane"), splitter = $("#llm-splitter"), mode = $("#llm-activity-mode");
    let frame = $("#llm-frame");
    /**
     * v0.8.13.33: the frame is replaced by a new one instead of being sent elsewhere. Sending a frame to another page adds
     * an entry to the tab's history, and a browser lets a page close its own tab only while that history has one entry:
     * "Quit everything" could not close the Akane Chat tab once LLM Activity had been shown.
     */
    function load(src) {
        const next = frame.cloneNode(false);
        if (src) next.setAttribute("src", src); else next.removeAttribute("src");
        frame.replaceWith(next); frame = next;
    }
    let size = clamp(Number(read(SIZE_KEY)) || DEFAULT_SIZE);
    mode.value = read(MODE_KEY) === "tab" ? "tab" : "inline";
    // T275: the app on the home screen of an iPhone or iPad has no tabs: there it is always shown in this page (the choice stays for the PC)
    const inline = () => isAppWindow(win) || mode.value !== "tab";
    const portrait = () => win.innerHeight > win.innerWidth;
    function layout() {
        workspace.classList.toggle("portrait", portrait());
        workspace.style.setProperty("--llm-pane-size", `${(size * 100).toFixed(1)}%`);
        splitter.setAttribute("aria-orientation", portrait() ? "horizontal" : "vertical");
        splitter.setAttribute("aria-valuenow", String(Math.round(size * 100)));
    }
    function show(url) {
        const target = embeddedUrl(url);
        if (frame.getAttribute("src") !== target) load(target);
        reveal();
    }
    /** T239: [Start] in Settings: loaded again, also when it is the page shown (the taste chosen meanwhile is shown). */
    function showAgain(url) { load(embeddedUrl(url)); reveal(); }
    function reveal() {
        pane.hidden = false; splitter.hidden = false; workspace.classList.add("with-llm");
        write(OPEN_KEY, "1"); layout();
    }
    function close() {
        pane.hidden = true; splitter.hidden = true; workspace.classList.remove("with-llm");
        if (frame.hasAttribute("src")) load(null); // stops its polling
        write(OPEN_KEY, null);
    }
    mode.addEventListener("change", () => { write(MODE_KEY, mode.value); saveMode(win, mode.value); if (!inline()) close(); });
    followSavedMode(win, mode); // v0.8.19.125
    win.addEventListener("message", (event) => { if (event.source === frame.contentWindow && event.data?.type === "yaori-llm-activity-close") close(); });
    // v0.8.19.160 (AI Model Activity's POWER icon, lit, does what the burger menu's POWER does): this screen's Quit dialog
    win.addEventListener("message", (event) => { if (event.source === frame.contentWindow && event.data?.type === "yaori-llm-activity-power") doc.querySelector("#shutdown-open")?.click(); });
    // Dragging the line: the pane's share of the window, from where the pointer is (the frame does not take the pointer meanwhile).
    // T166 (v0.9.2): side by side the pane is at the inline end of the row: the right, or the left in a right-to-left language.
    const rightToLeft = () => doc.documentElement.dir === "rtl";
    const sizeAt = (event) => {
        const rect = workspace.getBoundingClientRect();
        if (portrait()) return clamp((rect.bottom - event.clientY) / rect.height);
        return clamp((rightToLeft() ? event.clientX - rect.left : rect.right - event.clientX) / rect.width);
    };
    let dragging = false;
    splitter.addEventListener("pointerdown", (event) => { dragging = true; splitter.setPointerCapture?.(event.pointerId); workspace.classList.add("dragging"); event.preventDefault(); });
    splitter.addEventListener("pointermove", (event) => { if (dragging) { size = sizeAt(event); layout(); } });
    const end = () => { if (!dragging) return; dragging = false; workspace.classList.remove("dragging"); write(SIZE_KEY, size.toFixed(3)); };
    splitter.addEventListener("pointerup", end); splitter.addEventListener("pointercancel", end);
    splitter.addEventListener("keydown", (event) => {
        const toStart = rightToLeft() ? -0.02 : 0.02; // the line moved toward the row's start makes the pane larger
        const step = { ArrowUp: 0.02, ArrowLeft: toStart, ArrowDown: -0.02, ArrowRight: -toStart }[event.key];
        if (step === undefined) return;
        size = clamp(size + step); layout(); write(SIZE_KEY, size.toFixed(3)); event.preventDefault();
    });
    win.addEventListener("resize", layout);
    layout();
    return {
        inline,
        isOpen: () => !pane.hidden,
        show, showAgain, close,
        /** T209 (A92-10): Settings was closed: the page in the pane asks for its taste again (a taste chosen there is shown at once). */
        settingsClosed: () => frame.contentWindow?.postMessage({ type: "yaori-llm-activity-taste" }, "*"),
        /** Open again after a reload or a restart when it was open (v0.8.13.31: LLM Activity is started again if it stopped). */
        wasOpen: () => read(OPEN_KEY) === "1" && inline(),
    };
}
