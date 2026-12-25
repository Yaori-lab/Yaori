// v0.8.13.29: "Recent errors" at the bottom of Settings: the errors of every system (v0.8.22.97, T79: each different
// error once, from each one's data\log\errors.txt, with how many times it came and when first and last; until then the
// entries of the end of console.txt; v0.8.22.1: by Heaven's Door, whose page this is; by Akane Chat before). Read only;
// the texts are shown as text, never HTML.
export function installRecentErrors({ t, request }) {
    const $ = (selector) => document.querySelector(selector);
    const dialog = $("#recent-errors-dialog"), list = $("#recent-errors-list"), status = $("#recent-errors-status");
    let last = null;
    // v0.8.15.3: the services that have a name on the screens are shown by it (Gold Experience is "Add character",
    // Crazy Diamond "Bring back a character", D4C "Migrate from SillyTavern"); the others by their own names.
    const SCREEN_NAMES = { d4c: "tools.d4c" }; // v0.8.18.0: Crazy Diamond gone; v0.8.19.1: Gold Experience gone (a part of Heaven's Door)
    const nameOf = (system) => system.kind === "character" ? t("recentErrors.characterName", { name: system.name })
        : SCREEN_NAMES[system.id] ? t(SCREEN_NAMES[system.id]) : system.name;
    const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };

    /** What is said under a system's errors: that it has older ones than those shown. */
    function notesOf(system) {
        return system.more ? [el("div", "form-note", t("recentErrors.more", { count: system.errors.length }))] : [];
    }
    /** How many times an error came, and when first and last (each with the program's version then). */
    const timesOf = (error) => t("recentErrors.times", { count: error.count, first: error.first.at, firstVersion: error.first.version, last: error.last.at, lastVersion: error.last.version });
    function render(result) {
        last = result;
        list.replaceChildren();
        const total = result.systems.reduce((sum, system) => sum + system.errors.length, 0);
        status.textContent = total ? t("recentErrors.total", { count: total }) : t("recentErrors.allClear");
        // Systems with errors first (the order of the list otherwise), then the others in one line each.
        const ordered = [...result.systems.filter((system) => system.errors.length), ...result.systems.filter((system) => !system.errors.length)];
        for (const system of ordered) {
            const block = el("section", `recent-errors-system${system.errors.length ? " has-errors" : ""}`);
            const head = el("div", "recent-errors-system-head");
            head.append(el("strong", "", nameOf(system)),
                el("span", "recent-errors-count", !system.found ? t("recentErrors.noLog") : system.errors.length ? t("recentErrors.total", { count: system.errors.length }) : t("recentErrors.none")));
            block.append(head);
            if (system.found) block.append(el("div", "recent-errors-path", system.log));
            for (const error of system.errors) {
                const item = el("details", "recent-error");
                const summary = el("summary");
                summary.append(el("span", "recent-error-time", error.last.at), el("span", "recent-error-message", error.message));
                item.append(summary);
                const detail = [timesOf(error), error.detail].filter(Boolean).join("\n\n");
                item.append(el("pre", "recent-error-detail", detail));
                block.append(item);
            }
            block.append(...notesOf(system));
            list.append(block);
        }
    }
    async function load() {
        status.textContent = t("recentErrors.loading");
        try { render(await request("/api/admin/recent-errors")); }
        catch (error) { last = null; list.replaceChildren(); status.textContent = t("recentErrors.failed", { message: error.message }); }
    }
    function asText(result) {
        const lines = [];
        for (const system of result.systems) {
            if (!system.errors.length) continue;
            lines.push(`## ${nameOf(system)} (${system.log})`);
            for (const error of system.errors) lines.push(`[${error.last.at}] ${error.message}\n${timesOf(error)}${error.detail ? `\n${error.detail}` : ""}`);
            lines.push("");
        }
        return lines.join("\n") || t("recentErrors.allClear");
    }
    $("#recent-errors-open").addEventListener("click", () => { dialog.showModal(); void load(); });
    $("#recent-errors-reload").addEventListener("click", () => { void load(); });
    $("#recent-errors-copy").addEventListener("click", async () => {
        if (!last) return;
        try { status.textContent = t(`recentErrors.${await copyOrSelect(asText(last), list)}`); }
        catch (error) { status.textContent = t("recentErrors.failed", { message: error.message }); }
    });
}

/**
 * Text to the clipboard. T192: a page opened from another device of the LAN (plain http) has no clipboard: the element is
 * selected, to copy with the device's menu. A clipboard that refuses throws, unless selectOnRefusal (then the element is selected too).
 * The answer: "copied" or "selected". The one copy of this rule (T53: issue-report.js uses it too).
 */
export async function copyOrSelect(text, element, { selectOnRefusal = false } = {}) {
    if (navigator.clipboard) {
        try { await navigator.clipboard.writeText(text); return "copied"; }
        catch (error) { if (!selectOnRefusal) throw error; }
    }
    window.getSelection()?.selectAllChildren(element);
    return "selected";
}
