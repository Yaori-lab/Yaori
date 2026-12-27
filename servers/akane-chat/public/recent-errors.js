// v0.8.13.29: "Recent errors" at the bottom of Settings: the errors of every system (v0.8.22.97, T79: each different
// error once, from each one's data\log\errors.txt, with how many times it came and when first and last; until then the
// entries of the end of console.txt; v0.8.22.1: by Heaven's Door, whose page this is; by Akane Chat before). The texts are
// shown as text, never HTML. T294: [Archive and clear] puts the errors shown into an archive; the list then shows what came
// after, and the archives are listed under it, each opened when asked.
export function installRecentErrors({ t, request }) {
    const $ = (selector) => document.querySelector(selector);
    const dialog = $("#recent-errors-dialog"), list = $("#recent-errors-list"), status = $("#recent-errors-status"), archivesBox = $("#recent-errors-archives");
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
    /** How many times an error came, and when first and last (each with the program's version then); T294: after the archives, and how many they hold. */
    const timesOf = (error) => error.archived
        ? t("recentErrors.timesAfterArchive", { count: error.count, last: error.last.at, lastVersion: error.last.version, archived: error.archived })
        : t("recentErrors.times", { count: error.count, first: error.first.at, firstVersion: error.first.version, last: error.last.at, lastVersion: error.last.version });
    const totalOf = (systems) => systems.reduce((sum, system) => sum + system.errors.length, 0);
    /** A system's block: its name and count, its log, and its errors (each opened for its times and details). */
    function systemBlock(system) {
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
            item.append(summary, el("pre", "recent-error-detail", [timesOf(error), error.detail].filter(Boolean).join("\n\n")));
            block.append(item);
        }
        block.append(...notesOf(system));
        return block;
    }
    /** The systems with errors first (the order of the list otherwise), then the others in one line each. */
    const blocksOf = (systems) => [...systems.filter((system) => system.errors.length), ...systems.filter((system) => !system.errors.length)].map(systemBlock);
    /** The line above the list: how many errors (T294: since the newest archive, when there is one). */
    function statusOf(result) {
        const total = totalOf(result.systems), newest = result.archives[0];
        if (!newest) return total ? t("recentErrors.total", { count: total }) : t("recentErrors.allClear");
        return total ? t("recentErrors.totalSinceArchive", { count: total, at: newest.at }) : t("recentErrors.allClearSinceArchive", { at: newest.at });
    }
    function render(result) {
        last = result;
        status.textContent = statusOf(result);
        list.replaceChildren(...blocksOf(result.systems));
        renderArchives(result);
    }
    /** T294: under the list, the archives (newest first), each opened when asked; one that cannot be read is said by its name. */
    function renderArchives(result) {
        const rows = result.archives.map(archiveRow), problems = result.archiveProblems.map((problem) => el("div", "manage-message error", t("recentErrors.archiveUnreadable", problem)));
        archivesBox.replaceChildren(...(rows.length || problems.length ? [el("h3", "recent-errors-archives-title", t("recentErrors.archives", { count: rows.length })), ...problems, ...rows] : []));
    }
    const namesOfArchive = (archive) => archive.systems.map((system) => `${nameOf(system)} ${system.count}`).join(t("recentErrors.listSeparator"));
    function archiveRow(archive) {
        const row = el("details", "recent-errors-archive"), body = el("div", "recent-errors-archive-body");
        row.append(el("summary", "", t("recentErrors.archiveSummary", { at: archive.at, count: archive.total, names: namesOfArchive(archive) })), body);
        row.addEventListener("toggle", () => { if (row.open && !body.childElementCount) void openArchive(archive.name, body); });
        return row;
    }
    async function openArchive(name, body) {
        body.replaceChildren(el("div", "form-note", t("recentErrors.loading")));
        try {
            const archive = await request(`/api/admin/recent-errors/archives/${encodeURIComponent(name)}`);
            const note = el("span", "form-note"), copy = el("button", "ghost-button dialog-action-start", t("recentErrors.copy")), actions = el("div", "dialog-actions");
            copy.type = "button";
            copy.addEventListener("click", () => { void copyInto(note, asText(archive.systems), body); });
            actions.append(copy, note);
            body.replaceChildren(el("div", "recent-errors-path", archive.name), actions, ...blocksOf(archive.systems));
        } catch (error) { body.replaceChildren(el("div", "manage-message error", t("recentErrors.failed", { message: error.message }))); }
    }
    async function load() {
        status.textContent = t("recentErrors.loading");
        try { render(await request("/api/admin/recent-errors")); }
        catch (error) { last = null; list.replaceChildren(); archivesBox.replaceChildren(); status.textContent = t("recentErrors.failed", { message: error.message }); }
    }
    /** T294: [Archive and clear]: the errors shown go into a new archive; then the list is read again. */
    async function archive() {
        status.textContent = t("recentErrors.archiving");
        try {
            const answer = await request("/api/admin/recent-errors/archive", { method: "POST" });
            await load();
            if (!answer.archive) status.textContent = t("recentErrors.nothingToArchive");
        } catch (error) { status.textContent = t("recentErrors.archiveFailed", { message: error.message }); }
    }
    function asText(systems) {
        const lines = [];
        for (const system of systems) {
            if (!system.errors.length) continue;
            lines.push(`## ${nameOf(system)} (${system.log})`);
            for (const error of system.errors) lines.push(`[${error.last.at}] ${error.message}\n${timesOf(error)}${error.detail ? `\n${error.detail}` : ""}`);
            lines.push("");
        }
        return lines.join("\n") || t("recentErrors.allClear");
    }
    /** Copies `text`, and says so in `line` (or that it is selected in `element`, to copy with the device's menu). */
    async function copyInto(line, text, element) {
        try { line.textContent = t(`recentErrors.${await copyOrSelect(text, element)}`); }
        catch (error) { line.textContent = t("recentErrors.failed", { message: error.message }); }
    }
    $("#recent-errors-open").addEventListener("click", () => { dialog.showModal(); void load(); });
    $("#recent-errors-reload").addEventListener("click", () => { void load(); });
    $("#recent-errors-archive").addEventListener("click", () => { void archive(); });
    $("#recent-errors-copy").addEventListener("click", () => (last ? copyInto(status, asText(last.systems), list) : undefined));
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
