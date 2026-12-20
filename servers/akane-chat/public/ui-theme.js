// v0.8.19.110 (light by default): the light or dark mode of every screen, chosen with "Light mode [switch] Dark mode" right of
// [UI language] in Heaven's Door's Settings ("UI settings", the only switch); the mode is data-theme="dark" on <html> (ui-theme.css).
// Identical in every screen (akane-chat, heavens-door, d4c: public/ui-theme.js; llm-activity: monitor/ui-theme.js), loaded as a plain script
// in <head> right after ui-theme.css, so the page is drawn in the mode remembered by this browser from the start.
// - Akane Chat keeps the choice (config/settings.json ui.theme); a screen asks its own server (GET /api/ui/theme: Akane Chat's
//   own, the others pass it on) when the page loads and whenever it comes back to the front, and a switch saves a choice there
//   (PUT /api/ui/theme).
// - <script src="/ui-theme.js" data-follow="parent">: a page shown inside another (LLM Activity's pane in the chat screen) asks
//   that page instead; it has no setting of its own. A page answers the frames inside it and tells them every change.
//   v0.8.19.111 (LLM Activity stayed light in the dark mode): a page opened in a tab by another (LLM Activity opened by
//   the chat screen or by Settings) asks the page that opened it, at the start and whenever it comes back to the front; the
//   page asked first asks its own server, so that a choice made in another tab is answered (until 0.8.19.110 only a frame asked,
//   and a page answered with the mode it showed, which a tab behind did not know yet).
// - A switch is <input type="checkbox" data-theme-switch>: on (the knob right) is the dark mode.
// - v0.8.19.117 (LLM Activity's <html lang> stayed English with the UI language "Auto"): a page that follows another
//   (data-follow="parent") takes its <html lang> too, with the mode; alone (no page to follow) it takes the browser's language.
//   v0.8.19.153 (LLM Activity's HTML language went back to English again and again): alone, it keeps the language its
//   server gave it (LLM Activity: the UI language, src/page-language.ts); the browser's language overwrote it.
(() => {
    const KEY = "yaori.ui.theme";
    const ENDPOINT = "/api/ui/theme";
    const followParent = document.currentScript?.dataset.follow === "parent";
    const root = document.documentElement;

    function valid(theme) { return theme === "dark" ? "dark" : "light"; }
    function remembered() {
        try { return valid(localStorage.getItem(KEY)); } catch { return "light"; }
    }
    function current() { return valid(root.dataset.theme); }
    /** v0.8.19.111: the page this one follows: the page around it (a frame), else the page that opened it (a tab); none: null. */
    function guide() {
        if (window.parent !== window) return window.parent;
        try { return window.opener && !window.opener.closed ? window.opener : null; } catch { return null; }
    }
    function askGuide() { guide()?.postMessage({ type: "yaori-ui-theme-ask" }, "*"); }
    function showOnSwitches(theme) {
        for (const input of document.querySelectorAll("input[data-theme-switch]")) input.checked = theme === "dark";
    }
    function tellFrames(theme) {
        for (const frame of document.querySelectorAll("iframe")) frame.contentWindow?.postMessage({ type: "yaori-ui-theme", theme, lang: root.lang }, "*");
    }
    /** v0.8.19.117: a following page's language: the page it follows says it; alone, the browser's. */
    function followLang(lang) {
        if (followParent && typeof lang === "string" && /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/u.test(lang)) root.lang = lang;
    }
    /** Shows the mode, remembers it in this browser for the next page and tells the frames inside the page. */
    function apply(theme) {
        const value = valid(theme);
        root.dataset.theme = value;
        try { localStorage.setItem(KEY, value); } catch { /* not kept: the next page asks again */ }
        showOnSwitches(value);
        tellFrames(value);
        return value;
    }
    async function answerOf(response) {
        if (!response.ok) return current();
        return apply((await response.json()).theme);
    }
    /** The mode kept by Akane Chat, shown (the remembered one when it does not answer). */
    async function follow() {
        if (followParent) { askGuide(); return current(); }
        try { return await answerOf(await fetch(ENDPOINT, { cache: "no-store" })); } catch { return current(); }
    }
    /** A choice on a switch: shown at once, then saved; the answer is what is kept. */
    async function choose(theme) {
        apply(theme);
        try {
            return await answerOf(await fetch(ENDPOINT, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ theme: valid(theme) }) }));
        } catch { return current(); }
    }
    function answer(source) { void follow().then((theme) => source.postMessage({ type: "yaori-ui-theme", theme, lang: root.lang }, "*")); }
    function fromOtherWindow(event) {
        const type = event.data?.type;
        if (type === "yaori-ui-theme" && event.source && event.source === guide()) { apply(event.data.theme); followLang(event.data.lang); }
        if (type === "yaori-ui-theme-ask" && event.source) answer(event.source);
    }
    function bindSwitches() {
        showOnSwitches(current());
        for (const input of document.querySelectorAll("input[data-theme-switch]")) {
            input.addEventListener("change", () => { void choose(input.checked ? "dark" : "light"); });
        }
    }
    function askAgainWhenShown() {
        if (document.visibilityState === "visible") void follow();
    }

    root.dataset.theme = remembered();
    window.addEventListener("message", fromOtherWindow);
    document.addEventListener("visibilitychange", askAgainWhenShown);
    document.addEventListener("DOMContentLoaded", bindSwitches);
    globalThis.yaoriTheme = { current, apply, follow, choose };
    void follow();
})();
