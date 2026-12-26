// T135 (AI Model Activity no longer follows the light or dark mode of the other screens): its look is one of the era tastes (seven since T288), chosen in
// Settings left of where it is shown and kept by Akane Chat (ui.llmActivityTaste): "70s" (the analog meters and the lamps), "80s" (the
// LED meters and the fluorescent dots), "90s" (a CD boombox's monochrome LCD), "millennium" (an early-2000s flip phone's color screen);
// T288: "2010s" (flat and light, a graph in each cell), "2020s" (dark glass tiles), "2030s" (each Character a shape of light).
// The page is served with data-taste on <html> (its server asks Akane Chat: src/page-language.ts servedPage). Loaded in <head> before
// style.css, this script gives the taste its brightness, the one place that says it: data-theme, which ui-theme.css reads (DARK_TASTES:
// the 80s, the 2020s and the 2030s dark, the others light). It asks the server again whenever the page comes back to the front (a taste chosen in Settings
// meanwhile is shown then), and, in Akane Chat's pane, when Akane Chat says its Settings was closed (T209, A92-10: the pane stays
// in view meanwhile); app.js draws the connection and the clock again when data-taste changes.
(() => {
    const DARK_TASTES = new Set(["80s", "2020s", "2030s"]); // T288: the 2010s light, the 2020s dark; T290: the 2030s dark
    const root = document.documentElement;
    function show(taste) {
        if (typeof taste !== "string" || !taste) return;
        root.dataset.theme = DARK_TASTES.has(taste) ? "dark" : "light";
        root.dataset.taste = taste;
    }
    async function ask() {
        try {
            const response = await fetch("/api/taste", { cache: "no-store" });
            if (response.ok) show((await response.json()).taste);
        } catch { /* not answered: the taste shown stays */ }
    }
    show(root.dataset.taste);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void ask(); });
    window.addEventListener("message", (event) => { if (event.source === window.parent && event.data?.type === "yaori-llm-activity-taste") void ask(); });
})();
