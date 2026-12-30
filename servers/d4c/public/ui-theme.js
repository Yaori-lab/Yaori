// v0.8.19.110: the light or dark mode of every screen, chosen right of
// [UI language] in Heaven's Door's Settings ("UI settings", the only switch); the mode is data-theme="dark" on <html> (ui-theme.css).
// Identical in every screen (akane-chat, heavens-door, d4c: public/ui-theme.js), loaded as a plain script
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
// - T241 (light, dark or the system's, the system's by default): the choice is "light", "dark" or "system" (ui.theme), shown on
//   <html> as data-theme-choice; data-theme is the mode drawn ("light" or "dark"): with "system" the one the system asks for
//   (prefers-color-scheme), followed when it changes. With "system" the page also follows the system's contrast: data-contrast
//   "more" or "less" (prefers-contrast; ui-theme.css changes the words and the lines) and none otherwise. The browser itself
//   draws a forced high contrast (forced-colors) in any choice.
// - The choice is three radio buttons <input type="radio" data-theme-choice value="light|dark|system">.
// - v0.8.19.117 (LLM Activity's <html lang> stayed English with the UI language "Auto"): a page that follows another
//   (data-follow="parent") takes its <html lang> too, with the mode; alone (no page to follow) it takes the browser's language.
//   v0.8.19.153 (LLM Activity's HTML language went back to English again and again): alone, it keeps the language its
//   server gave it (LLM Activity: the UI language, src/page-language.ts); the browser's language overwrote it.
(() => {
    const KEY = "yaori.ui.theme";
    const ENDPOINT = "/api/ui/theme";
    const CHOICES = ["light", "dark", "system"];
    const followParent = document.currentScript?.dataset.follow === "parent";
    const root = document.documentElement;
    const media = (query) => globalThis.matchMedia?.(query) ?? null;
    const SYSTEM_DARK = media("(prefers-color-scheme: dark)");
    const SYSTEM_MORE = media("(prefers-contrast: more)");
    const SYSTEM_LESS = media("(prefers-contrast: less)");

    function valid(choice) { return CHOICES.includes(choice) ? choice : "system"; }
    function remembered() {
        try { return valid(localStorage.getItem(KEY)); } catch { return "system"; }
    }
    function current() { return valid(root.dataset.themeChoice); }
    /** T241: the mode drawn for a choice: with "system", the system's. */
    function shownMode(choice) {
        if (choice !== "system") return choice;
        return SYSTEM_DARK?.matches ? "dark" : "light";
    }
    /** T241: the system's contrast, followed only with "system": "more", "less" or "". */
    function shownContrast(choice) {
        if (choice !== "system") return "";
        if (SYSTEM_MORE?.matches) return "more";
        return SYSTEM_LESS?.matches ? "less" : "";
    }
    function draw(choice) {
        root.dataset.themeChoice = choice;
        root.dataset.theme = shownMode(choice);
        const contrast = shownContrast(choice);
        if (contrast) root.dataset.contrast = contrast; else delete root.dataset.contrast;
    }
    /** v0.8.19.111: the page this one follows: the page around it (a frame), else the page that opened it (a tab); none: null. */
    function guide() {
        if (window.parent !== window) return window.parent;
        try { return window.opener && !window.opener.closed ? window.opener : null; } catch { return null; }
    }
    function askGuide() { guide()?.postMessage({ type: "yaori-ui-theme-ask" }, "*"); }
    function showOnSwitches(choice) {
        for (const input of document.querySelectorAll("input[data-theme-choice]")) input.checked = input.value === choice;
    }
    function tellFrames(choice) {
        for (const frame of document.querySelectorAll("iframe")) frame.contentWindow?.postMessage({ type: "yaori-ui-theme", theme: choice, lang: root.lang }, "*");
    }
    /** v0.8.19.117: a following page's language: the page it follows says it; alone, the browser's. */
    function followLang(lang) {
        if (followParent && typeof lang === "string" && /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/u.test(lang)) root.lang = lang;
    }
    /** Shows the choice, remembers it in this browser for the next page and tells the frames inside the page. */
    function apply(theme) {
        const value = valid(theme);
        draw(value);
        try { localStorage.setItem(KEY, value); } catch { /* not kept: the next page asks again */ }
        showOnSwitches(value);
        tellFrames(value);
        return value;
    }
    /** T330: an answer without a choice (a screen's server that Akane Chat does not answer and that has heard none) changes nothing: the remembered one stays. */
    async function answerOf(response) {
        if (!response.ok) return current();
        const theme = (await response.json()).theme;
        return CHOICES.includes(theme) ? apply(theme) : current();
    }
    /** The choice kept by Akane Chat, shown (the remembered one when it does not answer). */
    async function follow() {
        if (followParent) { askGuide(); return current(); }
        try { return await answerOf(await fetch(ENDPOINT, { cache: "no-store" })); } catch { return current(); }
    }
    /** A choice on the switch: shown at once, then saved; the answer is what is kept. */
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
        for (const input of document.querySelectorAll("input[data-theme-choice]")) {
            input.addEventListener("change", () => { if (input.checked) void choose(input.value); });
        }
    }
    function askAgainWhenShown() {
        if (document.visibilityState === "visible") void follow();
    }
    /** T241: the system's mode or contrast changed: drawn again when the choice is "system" (nothing is saved). */
    function systemChanged() { draw(current()); }

    draw(remembered());
    for (const query of [SYSTEM_DARK, SYSTEM_MORE, SYSTEM_LESS]) query?.addEventListener?.("change", systemChanged);
    window.addEventListener("message", fromOtherWindow);
    document.addEventListener("visibilitychange", askAgainWhenShown);
    document.addEventListener("DOMContentLoaded", bindSwitches);
    globalThis.yaoriTheme = { current, apply, follow, choose };
    void follow();
})();
