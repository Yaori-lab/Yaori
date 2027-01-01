/**
 * On-demand screens start only when opened: LLM Activity, "Add character" (Gold Experience) and "Migrate from
 * SillyTavern" (D4C) from the menu; Heaven's Door, Gold Experience ("Add", v0.8.13.15 again) and Crazy Diamond
 * ("Restore") from the Characters section.
 * A tab is opened at the click (so the browser does not block it) and moves to the screen once it answers.
 */
import { isAppWindow } from "./app-window.js"; // T275

async function requestJson(url, options = {}) {
    const response = await fetch(url, options);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
    return body;
}

/** v0.8.19.157: the hourglass of popup-frame.js (style.css .popup-waiting) as the markup of a tab that waits for its screen. */
/**
 * v0.8.19.160 (AI Model Activity's × and lamp made one POWER icon): its × closed its pane in this screen; now
 * [AI Model Activity] closes the pane when it is open (and opens it when it is not, as before).
 */
function closePaneOnSecondClick(buttons, pane) {
    for (const button of buttons) {
        if (button.dataset.service !== "llmActivity") continue;
        button.addEventListener("click", (event) => { if (!pane?.inline() || !pane.isOpen()) return; pane.close(); event.stopImmediatePropagation(); });
    }
}

export function waitingHtml(text) {
    return `<div class="popup-waiting" role="status" aria-live="polite"><div class="popup-waiting-card"><span class="popup-waiting-glass" aria-hidden="true">⏳</span><span>${text.replace(/[<>&]/gu, "")}</span></div></div>`;
}

/** T239: the screens whose tab, opened again, is loaded again (not only brought to the front): AI Model Activity, whose taste is chosen in Settings. */
const LOADED_AGAIN = new Set(["llmActivity"]);

/** v0.8.19.148: how soon the menu asks again while LLM Activity's lamp is red. */
export const READY_EVERY_MS = 2000;

export function installServices({ t, waitMs = 60_000, pollMs = 250, pane = null }) {
    const buttons = [...document.querySelectorAll("[data-service]")];
    const result = document.querySelector("#tools-result");
    const show = (text, error = false) => { result.textContent = text; result.hidden = !text; result.classList.toggle("error", error); };
    let statuses = [];
    // v0.8.13.33: the screens this page opened in tabs; "Quit everything" closes them (a page may close what it opened).
    const openedTabs = new Set();
    // v0.8.19.125 (the gear opened one more Settings page each time): a screen already open in a tab this page opened is
    // brought to the front instead of another tab (by the screen, its page and its query: another Character's editor is another tab)
    const screens = new Map();
    const screenKey = (id, path, query) => `${id}|${path}|${query}`;
    function forget(tab) { for (const [key, value] of screens) if (value === tab) screens.delete(key); }
    function openedScreen(key) {
        const tab = screens.get(key);
        if (!tab || tab.closed) { screens.delete(key); return null; }
        return tab;
    }
    function focusOpened(key) {
        const tab = openedScreen(key);
        if (!tab) return false;
        try { tab.focus(); return true; } catch { return false; }
    }
    /** A menu entry by its screen's status; v0.8.19.148: `ready` makes [LLM Activity]'s lamp green (red while it runs without it). */
    function markService(button, status) {
        button.hidden = !status?.installed;
        button.classList.toggle("running", Boolean(status?.running));
        button.classList.toggle("ready", Boolean(status?.ready));
    }
    /** v0.8.19.148: while the menu is open and LLM Activity runs without the Characters' names (red), asked again shortly. */
    let readyTimer = 0;
    function askAgainUntilReady() {
        const status = statuses.find((item) => item.id === "llmActivity");
        if (readyTimer || !status?.running || status.ready) return;
        readyTimer = setTimeout(() => { readyTimer = 0; refreshOpenMenu(); }, READY_EVERY_MS);
    }
    /** The screens' statuses asked and shown in the menu; whether they were read (T338). */
    async function refresh() {
        let asked = true;
        // v0.8.15.19: a screen whose settings cannot be read is shown as the error (naming the file), not hidden silently.
        try { statuses = (await requestJson("/api/admin/services")).services; } catch (error) { statuses = []; asked = false; show(error.message, true); }
        for (const button of buttons) markService(button, statuses.find((item) => item.id === button.dataset.service));
        askAgainUntilReady();
        // Entries opened elsewhere (v0.8.11.6: "Restore" in the Characters section opens Crazy Diamond) show only when installed.
        for (const entry of document.querySelectorAll("[data-service-entry]")) entry.hidden = !statuses.find((item) => item.id === entry.dataset.serviceEntry)?.installed;
        return asked;
    }
    /**
     * v0.8.13.8.5.1: a screen quit with its power button closes its own tab once it has stopped. The tab this page opened
     * is watched (in the page only, nothing is asked meanwhile) and the menu's "running" marks are asked again when it is gone.
     */
    // v0.8.15.87 (item 3 of the review of v0.8.15.74): a closed tab is also let go from openedTabs (before, the
    // page kept a reference to every tab it had opened until "Quit everything").
    function watchUntilClosed(tab, everyMs = 1000) {
        const timer = setInterval(() => { if (tab.closed) { clearInterval(timer); openedTabs.delete(tab); forget(tab); void refresh(); } }, everyMs);
    }
    /** The screen in its tab (the one opened before waiting, or a new one), watched until it is closed and found again by its key. */
    function keepScreen(key, tab, url) {
        const opened = tab ?? window.open(url, "_blank");
        if (tab) tab.location.href = url;
        if (!opened || screens.get(key) === opened) return; // T239: a tab loaded again is watched already
        openedTabs.add(opened); screens.set(key, opened); watchUntilClosed(opened);
    }
    async function waitUntilRunning(id) {
        const until = Date.now() + waitMs;
        while (Date.now() < until) {
            await new Promise((resolve) => setTimeout(resolve, pollMs));
            const status = (await requestJson("/api/admin/services").catch(() => ({ services: [] }))).services.find((item) => item.id === id);
            if (status?.running) return status;
        }
        return null;
    }
    // Role: the options of open with their defaults. v0.8.23.3.2 (T54): split from open (33)
    function openOptions(id, { name = statuses.find((item) => item.id === id)?.name ?? id, notice = "", show: shown = show, button = null, into = null, query = "", quiet = false, path = "" } = {}) {
        return { name, notice, shown, button, into, query, quiet, path };
    }
    // Role: the hourglass in the new tab while the screen starts. v0.8.23.3.2 (T54): split from open (33)
    function writePlaceholder(tab, name, notice) {
        const placeholder = notice || t("tools.starting", { name });
        // v0.8.19.157 (the hourglass while a server starts, everywhere): the tab shows the same hourglass as the popups
        try { tab?.document.write(`<!doctype html><title>${name.replace(/[<>&]/gu, "")}</title><link rel="stylesheet" href="/ui-theme.css"><link rel="stylesheet" href="/style.css"><body class="placeholder-tab">${waitingHtml(placeholder)}</body>`); } catch { /* the tab may already be elsewhere */ }
    }
    // Role: the running screen's address with its page and query. v0.8.23.3.2 (T54): split from open (33)
    function screenUrl(ready, { path, query }) {
        // v0.8.15.17: no language is added to LLM Activity's address; it is in English only.
        const address = path ? `${ready.url}${path}` : ready.url;
        const url = query ? `${address}${address.includes("?") ? "&" : "?"}${query}` : address;
        return url;
    }
    /**
     * Start one screen (unless it runs) and open it in a new tab. Call it straight from a click handler: the tab is
     * opened before anything is awaited. `notice` is shown while it starts and stays afterwards; `show` is where
     * messages go (the menu's own line by default).
     */
    // v0.8.15.133: `query` is added to the screen's address (D4C's "?source=risuai").
    // v0.8.19.1: `path` is a page of the screen other than its first ("create/": Heaven's Door's page that adds Characters).
    // v0.8.18.0 (a message such as the one that a BANned Character is revived at the top of Settings was out of place on coming back from the screen): `quiet` keeps `notice` to the new tab's placeholder; the messages say only "starting" and failures.
    async function open(id, options) {
        const { name, notice, shown, button, into, query, quiet, path } = openOptions(id, options);
        const report = (text, error = false) => shown(quiet && text === notice ? "" : text, error);
        const place = screenTab(id, screenKey(id, path, query), { into, name, notice });
        if (!place) return; // v0.8.19.125: already open: to the front
        report(notice);
        const { tab, fresh } = place, drop = () => { if (fresh) tab?.close(); }; // a tab open before stays
        if (button) button.disabled = true;
        try {
            const ready = await startUntilRunning(id, { name, notice, quiet }, report);
            if (!ready) { drop(); report(t("tools.timeout", { name, script: statuses.find((item) => item.id === id)?.startScript ?? "" }), true); return; } // T333: this device's start script
            const url = screenUrl(ready, { path, query });
            if (into) into(url);
            else keepScreen(screenKey(id, path, query), tab, url);
            report(notice);
        } catch (error) {
            drop();
            report(t("tools.failed", { name, message: error.message }), true);
        } finally { if (button) button.disabled = false; void refresh(); }
    }
    // Role: where the screen is shown. v0.8.13.17: `into` shows it inside this page (LLM Activity's pane): no tab. Its tab already
    // open comes to the front (v0.8.19.125): null, nothing more; T239: AI Model Activity's is loaded again in it (its taste is chosen
    // in Settings; a window on another display stays visible and did not ask it again). Else a new tab with the hourglass (`fresh`).
    function screenTab(id, key, { into, name, notice }) {
        if (into) return { tab: null, fresh: false };
        const again = LOADED_AGAIN.has(id) ? openedScreen(key) : null;
        if (focusOpened(key)) return again ? { tab: again, fresh: false } : null;
        const tab = window.open("", "_blank");
        writePlaceholder(tab, name, notice);
        return { tab, fresh: true };
    }
    // Role: ask the server to start the screen and wait until it runs (null when it did not in time). v0.8.23.3.2 (T54): split from open (33)
    async function startUntilRunning(id, { name, notice, quiet }, report) {
        const status = await requestJson(`/api/admin/services/${encodeURIComponent(id)}/start`, { method: "POST" });
        if (status.started || status.alreadyStarting) report((quiet ? "" : notice) || t("tools.starting", { name }));
        return status.running ? status : await waitUntilRunning(id);
    }
    closePaneOnSecondClick(buttons, pane); // v0.8.19.160
    for (const button of buttons) {
        // data-service-notice: a text shown while it starts and in its tab before it answers (Gold Experience's).
        button.addEventListener("click", () => {
            const into = button.dataset.service === "llmActivity" && pane?.inline() ? pane.show : null;
            // v0.8.13.20: data-service-name: the name in its messages when the button says only "Open" or "+ Add".
            const name = button.dataset.serviceName ? t(button.dataset.serviceName) : button.dataset.serviceLabel ?? button.textContent.trim();
            void open(button.dataset.service, { name, notice: button.dataset.serviceNotice ? t(button.dataset.serviceNotice) : "", button, into, query: button.dataset.serviceQuery ?? "" });
        });
    }
    document.querySelector("#main-menu-toggle").addEventListener("click", () => { if (!document.querySelector("#main-menu").hidden) void refresh(); });
    // v0.8.13.8.5.1: also when this tab comes back to the front (a screen opened some other way may have been quit).
    const refreshOpenMenu = () => { if (!document.hidden && !document.querySelector("#main-menu").hidden) void refresh(); };
    window.addEventListener("focus", refreshOpenMenu);
    document.addEventListener("visibilitychange", refreshOpenMenu);
    /**
     * T338: for the pane to come back: the statuses, asked again while they cannot be read (at most waitMs); false: still not read, or
     * the pane was opened meanwhile. Not read is not "not installed": that it was open stays kept, for the next reload.
     */
    async function readAgainUntilRead() {
        if (await refresh()) return true;
        const until = Date.now() + waitMs;
        while (Date.now() < until) {
            await new Promise((resolve) => setTimeout(resolve, pollMs));
            if (pane.isOpen() || !pane.wasOpen()) return false;
            if (await refresh()) { show(""); return true; }
        }
        return false;
    }
    // v0.8.13.17: LLM Activity's pane comes back after a reload when it was open and LLM Activity still runs.
    // v0.8.13.31: also after Akane Chat was quit and started again: LLM Activity is started again and shown as it was.
    async function restorePane() {
        if (!pane?.wasOpen()) return;
        if (!await readAgainUntilRead()) return;
        const status = statuses.find((item) => item.id === "llmActivity");
        if (!status?.installed) { pane.close(); return; }
        if (status.running) { pane.show(status.url); return; }
        await open("llmActivity", { name: status.name ?? "AI Model Activity", into: pane.show });
    }
    /**
     * v0.8.19.26 (LLM Activity moved to Heaven's Door's Settings page): that page (a tab this page opened) asks to show
     * LLM Activity inside this page ("yaori-settings-open-llm-activity") or keeps the choice of where ("yaori-settings-llm-activity-mode").
     * Only a message from Heaven's Door's own address is taken.
     */
    async function fromHeavensDoor(origin) {
        let hd = statuses.find((item) => item.id === "heavensDoor");
        if (!hd?.url) { await refresh(); hd = statuses.find((item) => item.id === "heavensDoor"); }
        try { return Boolean(hd?.url) && new URL(hd.url).origin === origin; } catch { return false; }
    }
    window.addEventListener("message", (event) => {
        const type = event.data?.type;
        if (type !== "yaori-settings-open-llm-activity" && type !== "yaori-settings-llm-activity-mode") return;
        void fromHeavensDoor(event.origin).then((ok) => {
            if (!ok) return;
            const mode = document.querySelector("#llm-activity-mode");
            const chosen = type === "yaori-settings-open-llm-activity" ? "inline" : event.data.mode === "tab" ? "tab" : "inline";
            // T275: [Start] in the app on an iPhone or iPad shows it here without changing the PC's choice of a separate tab
            const keepsChoice = type === "yaori-settings-open-llm-activity" && isAppWindow();
            if (mode && mode.value !== chosen && !keepsChoice) { mode.value = chosen; mode.dispatchEvent(new Event("change")); }
            // T239: [Start] in Settings loads it again (in the pane too), showing the taste chosen there
            if (type === "yaori-settings-open-llm-activity") void open("llmActivity", { name: "AI Model Activity", into: pane?.showAgain ?? null });
        });
    });
    function closeOpenedTabs() {
        for (const tab of openedTabs) { try { if (!tab.closed) tab.close(); } catch { /* already gone */ } }
        openedTabs.clear();
    }
    return { refresh, open, restorePane, closeOpenedTabs };
}
