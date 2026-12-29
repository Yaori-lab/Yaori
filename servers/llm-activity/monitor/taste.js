// T135 (AI Model Activity no longer follows the light or dark mode of the other screens): its look is one of the era tastes (seven since T288), chosen in
// Settings left of where it is shown and kept by Akane Chat (ui.llmActivityTaste): "70s" (the analog meters and the lamps), "80s" (the
// LED meters and the fluorescent dots), "90s" (a CD boombox's monochrome LCD), "millennium" (an early-2000s flip phone's color screen);
// T288: "2010s" (flat and light, a graph in each cell), "2020s" (dark glass tiles), "2030s" (each Character a shape of light).
// The page is served with data-taste on <html> (its server asks Akane Chat: src/page-language.ts servedPage). Loaded in <head> before
// style.css, this script gives the taste its brightness, the one place that says it: data-theme, which ui-theme.css reads (DARK_TASTES:
// the 80s, the 2020s and the 2030s dark, the others light). It asks the server again whenever the page comes back to the front (a taste chosen in Settings
// meanwhile is shown then; once for one return, come-back.js), and, in Akane Chat's pane, when Akane Chat says its Settings was closed (T209, A92-10: the pane stays
// in view meanwhile), and when its window is used again (T319); app.js draws the connection and the clock again when data-taste changes.
// T319: the pull-down "Taste" right of the order switch chooses it here too (below). Opening the page asks nothing (R16): the page
// is served with the taste and the tastes to choose from (data-tastes), read from Akane Chat once.
(() => {
    const DARK_TASTES = new Set(["80s", "2020s", "2030s"]); // T288: the 2010s light, the 2020s dark; T290: the 2030s dark
    const root = document.documentElement;
    function show(taste) {
        if (typeof taste !== "string" || !taste) return;
        const theme = DARK_TASTES.has(taste) ? "dark" : "light";
        if (root.dataset.theme === theme && root.dataset.taste === taste) return; // T319 (R16): the same taste is not set again (app.js would draw all again)
        root.dataset.theme = theme;
        root.dataset.taste = taste;
    }
    // T319 (the taste chosen on this page too, right of the order switch): the pull-down offers the tastes Akane Chat
    // answers (its one list, served in the page; a page served while Akane Chat did not answer has none: only the taste shown, and it
    // cannot be opened, until the page comes back to the front and asks), shows the taste shown, and a taste chosen there
    // is shown at once and kept by Akane Chat, as Settings keeps it (PUT /api/taste); not kept, the taste before comes back.
    const pick = () => document.getElementById("taste-choice");
    const wordsOf = (taste) => taste.charAt(0).toUpperCase() + taste.slice(1);
    function offer(tastes) {
        const select = pick();
        if (!select) return;
        const list = tastes?.length ? tastes : [root.dataset.taste];
        const same = [...select.options].map((option) => option.value).join() === list.join(); // the same list: not built again
        if (!same && (tastes?.length || !select.options.length)) select.replaceChildren(...list.map((taste) => new Option(wordsOf(taste), taste)));
        select.value = root.dataset.taste;
        select.disabled = !tastes?.length && select.options.length < 2;
    }
    let choices = 0; // a taste asked while one was chosen here is not shown over it
    async function ask() {
        const at = choices;
        try {
            const response = await fetch("/api/taste", { cache: "no-store" });
            if (!response.ok || at !== choices) return;
            const answer = await response.json();
            show(answer.taste);
            offer(answer.tastes);
        } catch { /* not answered: the taste shown stays */ }
    }
    async function choose(taste) {
        const before = root.dataset.taste;
        choices += 1;
        show(taste);
        try {
            const response = await fetch("/api/taste", { method: "PUT", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify({ taste }) });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            show((await response.json()).taste);
        } catch { show(before); }
        offer(null);
    }
    show(root.dataset.taste);
    // the page coming back to the front, and (T319) a window beside Settings (another display) used again: one ask for one return
    // (come-back.js, loaded right after this). The page opened asks nothing (R16: it was served with the taste and the tastes); its
    // opening goes through the same as a return that asks nothing, so the focus a page opened may also get is not a second read.
    document.addEventListener("DOMContentLoaded", () => {
        offer(root.dataset.tastes ? root.dataset.tastes.split(" ") : null);
        pick()?.addEventListener("change", (event) => { void choose(event.target.value); });
        let opened = false;
        globalThis.yaoriComeBack(() => { if (opened) return ask(); opened = true; return undefined; })();
    });
    window.addEventListener("message", (event) => { if (event.source === window.parent && event.data?.type === "yaori-llm-activity-taste") void ask(); });
})();
