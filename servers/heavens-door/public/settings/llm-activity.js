// v0.8.19.26 (LLM Activity moves from the burger menu to Settings, on the row after the default AI model): where it is
// shown (inside Akane Chat's page, or a separate tab) and [Start]. Inside Akane Chat: the page that opened this tab (Akane Chat) is
// asked to show it in its pane (services.js, "yaori-settings-open-llm-activity"; Akane Chat checks that the message comes from
// Heaven's Door), and this tab goes back to it as [Chats] does. A separate tab, or no Akane Chat page to show it in: LLM Activity
// is started through Akane Chat (/api/admin/services, as the migration's D4C) and opened in a new tab from here.
// T135: the row is its taste's pull-down (Akane Chat keeps it: /api/ui/llm-activity-taste; AI Model Activity asks it when it is shown;
// T319: AI Model Activity's own pull-down changes the same one),
// then "In the chat [switch] Separate tab" (the switch on: a separate tab; it replaced the pull-down of where), then [Start].
import { focusOpened, keepTab, openedTab } from "../open-once.js"; // v0.8.19.125
import "../come-back.js"; // T319 (R16): yaoriComeBack, one read for one return to this page
/** v0.8.19.157 (the hourglass while a server starts, everywhere): the tab shows it until AI Model Activity is there. */
function waitInTab(tab, text) {
    try { tab?.document.write(`<!doctype html><title>AI Model Activity</title><link rel="stylesheet" href="/ui-theme.css"><link rel="stylesheet" href="/settings/style.css"><body class="placeholder-tab"><div class="popup-waiting" role="status"><div class="popup-waiting-card"><span class="popup-waiting-glass" aria-hidden="true">⏳</span><span>${text.replace(/[<>&]/gu, "")}</span></div></div></body>`); } catch { /* the tab may already be elsewhere */ }
}

const MODE_KEY = "yaori.settings.llmActivity.mode";
/** v0.8.19.138: how often the lamp of [Start] asks whether LLM Activity runs, while this page is seen. */
export const LAMP_EVERY_MS = 10_000;
/** v0.8.19.148: how soon the lamp asks again while it is red (LLM Activity runs without the Characters' names). */
export const READY_EVERY_MS = 2000;
const read = () => { try { return localStorage.getItem(MODE_KEY); } catch { return null; } };
const write = (value) => { try { localStorage.setItem(MODE_KEY, value); } catch { /* not kept */ } };

export function installLlmActivity({ t, request, backToChat, app = false }) {
    const $ = (selector) => document.querySelector(selector);
    const mode = $("#llm-activity-mode"), taste = $("#llm-activity-taste"), button = $("#llm-activity-open"), result = $("#llm-activity-message");
    const report = (text, error = false) => { result.textContent = text; result.hidden = !text; result.classList.toggle("error", error); };
    // v0.8.19.214: the chat page is the page around this one (Settings over the chat), else the one that opened this tab
    const framingChat = () => (window.parent !== window ? window.parent : null);
    const openingChat = () => { try { return window.opener && !window.opener.closed ? window.opener : null; } catch { return null; } };
    const chatPage = () => framingChat() ?? openingChat();
    // T275: over the chat in the app on an iPhone or iPad (`app`: ?app=1, the chat's app-window.js), which has no tabs
    const inApp = app && framingChat() !== null;
    /** T135: the switch's choice: on, a separate tab ("tab"); off, inside the chat page ("inline"). Kept for every screen. */
    const chosen = () => (mode.checked ? "tab" : "inline");
    /** Where [Start] shows it: as the switch says; T275: in the app, always inside the chat page. */
    const place = () => (inApp ? "inline" : chosen());
    mode.checked = read() === "tab";
    // v0.8.19.125 (reset by an update): Akane Chat keeps the choice (config/settings.json); the browser's copy is shown until it answers
    void request("/api/ui/llm-activity-mode").then((saved) => { if (saved?.mode === "inline" || saved?.mode === "tab") { mode.checked = saved.mode === "tab"; write(saved.mode); } }).catch(() => { /* the browser's copy stays */ });
    mode.addEventListener("change", () => {
        write(chosen());
        void request("/api/ui/llm-activity-mode", { method: "PUT", body: JSON.stringify({ mode: chosen() }) }).catch(() => { /* kept in the browser only */ });
        // Akane Chat keeps its own choice too (its pane is closed for "a separate tab", and not opened again after a reload)
        chatPage()?.postMessage({ type: "yaori-settings-llm-activity-mode", mode: chosen() }, "*");
    });
    // T135: the taste Akane Chat keeps is shown (the pull-down is disabled until it answers: nothing else is known); a choice is kept there
    taste.disabled = true;
    let choices = 0; // T319: a taste read while one was chosen here is not shown over it
    const readTaste = () => { const at = choices; return request("/api/ui/llm-activity-taste").then((saved) => { if (at === choices) taste.value = saved.taste; taste.disabled = false; }); };
    // T319: a taste chosen meanwhile in AI Model Activity's own pull-down (the same one setting) is shown when this page is seen or used
    // again: read once for one return (come-back.js: the tab to the front fires visibilitychange and focus both). R16: the first read
    // goes through the same, as AI Model Activity's (taste.js): the page opened over the chat is focused right after (popup-frame.js),
    // one action, one read. Until a read succeeded, its failure is said (the pull-down stays disabled); later the taste shown stays.
    let tasteRead = false;
    globalThis.yaoriComeBack(() => readTaste().then(() => { tasteRead = true; }, (error) => { if (!tasteRead) report(t("llmActivity.tasteFailed", { message: error.message }), true); }))();
    // T239: the taste's saving, which [Start] waits for (AI Model Activity, loaded at [Start], shows the taste just chosen)
    let saving = Promise.resolve();
    taste.addEventListener("change", () => {
        choices += 1;
        saving = request("/api/ui/llm-activity-taste", { method: "PUT", body: JSON.stringify({ taste: taste.value }) }).then(() => report("")).catch((error) => report(t("llmActivity.tasteFailed", { message: error.message }), true));
    });
    /**
     * v0.8.19.125: LLM Activity already open in a tab from here comes to the front. T239: and is loaded again (a window on another
     * display stays visible, so it did not ask its taste again: the taste chosen meanwhile was shown only after a reload).
     */
    async function openTabOnce() { await openInTab(openedTab("llmActivity")); }
    /** AI Model Activity started through Akane Chat; its status once it runs, or the last one answered (not running: not in time). */
    async function startActivity() {
        let status = await request("/api/admin/services/llmActivity/start", { method: "POST", body: "{}" });
        if (status.started || status.alreadyStarting) report(t("tools.starting", { name: "AI Model Activity" }));
        for (let i = 0; !status.running && i < 120; i += 1) { await new Promise((resolve) => setTimeout(resolve, 1000)); status = (await request("/api/admin/services")).services.find((item) => item.id === "llmActivity") ?? status; }
        return status;
    }
    /** AI Model Activity in `opened` (its tab already open: to the front, then loaded again), or in a new tab. */
    async function openInTab(opened) {
        const tab = opened ?? window.open("", "_blank");
        if (opened) focusOpened("llmActivity");
        else { keepTab("llmActivity", tab); waitInTab(tab, t("tools.waiting")); } // v0.8.19.157
        const drop = () => { if (!opened) tab?.close(); }; // a tab open before stays
        button.disabled = true;
        try {
            await saving;
            const status = await startActivity();
            if (!status.running || !status.url) { drop(); report(t("tools.timeout", { name: "AI Model Activity", script: status.startScript ?? "" }), true); return; } // T333: this device's start script
            if (tab) tab.location.href = status.url; else window.open(status.url, "_blank");
            button.classList.add("running"); // v0.8.19.138
            report("");
        } catch (error) { drop(); report(t("tools.failed", { name: "AI Model Activity", message: error.message }), true); }
        finally { button.disabled = false; }
    }
    /**
     * v0.8.19.138: [Start]'s lamp: lit while LLM Activity runs (asked of Akane Chat, as the burger menu's); unlit when not or
     * unknown. v0.8.19.148: red right after it is on, green (ready) once LLM Activity has the Characters' names; while red
     * it is asked again shortly.
     */
    async function lamp() { showLamp(await llmActivityStatus()); }
    async function llmActivityStatus() {
        try { return (await request("/api/admin/services")).services.find((item) => item.id === "llmActivity") ?? null; } catch { return null; /* unknown: unlit */ }
    }
    let readyTimer = 0;
    function showLamp(status) {
        const running = Boolean(status?.running), ready = Boolean(status?.ready);
        button.classList.toggle("running", running);
        button.classList.toggle("ready", ready);
        if (running && !ready && !readyTimer) readyTimer = setTimeout(() => { readyTimer = 0; void lamp(); }, READY_EVERY_MS);
    }
    setInterval(() => { if (document.visibilityState === "visible") void lamp(); }, LAMP_EVERY_MS);
    // once when this page comes back (T319, R16: not once for each of its two events), and the first ask through the same (the
    // page opened is focused right after: one action, one ask)
    globalThis.yaoriComeBack(lamp)();
    button.addEventListener("click", () => {
        const chat = chatPage();
        if (place() === "inline" && chat) {
            // T239: once the taste is saved (the chat page loads AI Model Activity again)
            void saving.then(() => { chat.postMessage({ type: "yaori-settings-open-llm-activity" }, "*"); backToChat(); });
            return;
        }
        void openTabOnce();
    });
}
