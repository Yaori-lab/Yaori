// v0.8.19.225 (in place of update.cmd / update.sh, an update icon right of Settings in the menu): the icon's mark (the
// red "!" of the chat list) while a newer version is published (Akane Chat asks GitHub when it starts and every day at 5:00), and
// its window: the version here and the latest one, [Check again], [Update] (the Launcher's update: it downloads the latest
// version, updates this folder and starts it again, on a screen of its own, to which this tab moves).
const MARK_EVERY_MS = 10 * 60_000; // the mark follows the check of 5:00 while the page stays open

/** A newer version: from GitHub, or (v0.8.19.226) a ZIP of the Downloads folder. */
function availableText(state, t) {
    return t(state.from === "downloads" ? "update.availableDownloads" : "update.available", { latest: state.latest, current: state.current, file: state.file });
}
/** The window's line for a state of the check. */
export function updateText(state, t) {
    if (!state || !state.checkedAt) return t("update.notChecked");
    if (state.available) return availableText(state, t);
    if (state.error) return t("update.unknown", { error: state.error });
    return t("update.upToDate", { current: state.current });
}

export function installUpdateMenu({ t, request, closeMenu, locale }) {
    const $ = (selector) => document.querySelector(selector);
    const dialog = $("#update-dialog");
    let state = null;
    const message = (text) => { $("#update-dialog-message").textContent = text || ""; $("#update-dialog-message").hidden = !text; };
    function render() {
        $("#update-badge").hidden = !state?.available;
        $("#update-dialog-text").textContent = updateText(state, t);
        $("#update-dialog-checked").textContent = state?.checkedAt ? t("update.checkedAt", { time: new Date(state.checkedAt).toLocaleString(locale()) }) : "";
        $("#update-run").disabled = !state?.available;
    }
    async function refresh() {
        try { state = await request("/api/admin/update"); } catch { /* the mark stays as it was */ }
        render();
    }
    async function checkAgain() {
        message(""); $("#update-dialog-text").textContent = t("update.checking"); $("#update-check").disabled = true;
        try { state = await request("/api/admin/update/check", { method: "POST" }); } catch (error) { message(error.message); }
        $("#update-check").disabled = false;
        render();
    }
    async function run() {
        message(""); $("#update-run").disabled = true; $("#update-check").disabled = true;
        $("#update-dialog-text").textContent = t("update.starting");
        try {
            const { url } = await request("/api/admin/update/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ back: window.location.href }) });
            window.location.assign(url);
        } catch (error) { message(error.message); $("#update-check").disabled = false; render(); }
    }
    // v0.8.19.232: opening the window checks now (GitHub, else the Downloads folder), as [Check again] does: a ZIP downloaded since
    // the last check (at the start or at 5:00) was not found until [Check again]
    $("#update-open").addEventListener("click", () => { closeMenu(); render(); dialog.showModal(); void checkAgain(); });
    $("#update-check").addEventListener("click", () => { void checkAgain(); });
    $("#update-run").addEventListener("click", () => { void run(); });
    void refresh();
    setInterval(() => { void refresh(); }, MARK_EVERY_MS);
    return { refresh };
}
