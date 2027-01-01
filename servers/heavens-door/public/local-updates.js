// T311 [Check for updates] of "On this PC" (the window "Add local AI models": when something misbehaves, whether a newer one is
// out): pressed, Akane Chat's /api/admin/local-installed/updates looks each thing up (servers/local/setup/updates.js: llama.cpp and
// stable-diffusion.cpp against GitHub's latest release, the models against Hugging Face's and Ollama's files, SearXNG's image,
// BGE-M3's FlagEmbedding; Ollama updates itself), and a box under the list shows each with its version now and the latest. Nothing
// is looked up before the button and nothing is updated before [Update] or [Update all]: those are a run of the window's setups
// (`update`, local-servers.js runUpdate), which keeps what it replaces until the new one works and goes back to it when it does
// not; the box then says what works now and what went back. A program's previous version, kept, goes back by [Go back to the
// previous version] (/api/admin/local-installed/rollback). The same file in Akane Chat and Heaven's Door. Every text is set as text.
import { gbText } from "./auto-setup.js";
import { itemName } from "./local-installed.js";
import { itemNames, runTime } from "./local-status.js"; // the window's names of its parts, its times

/** A row's name as the window says it. */
const rowName = (w, row) => (row.nameKey ? w(row.nameKey) : row.name);
/** A row's versions: now and the latest (a version number, or the day the files here were put there). */
function versionLines(w, row) {
    const now = row.now ? w("updatesNow", { version: row.now }) : row.nowAt ? w("updatesNowAt", { date: runTime(row.nowAt, false) }) : "";
    const lines = [row.state === "current" && !row.now ? w("updatesNowLatest") : now];
    if (row.state === "update") lines.push(row.latest ? w("updatesLatest", { version: row.latest }) : w("updatesNewer"));
    return lines.filter(Boolean);
}
/** llama.cpp and stable-diffusion.cpp: programs, whose previous version is kept. */
const isProgram = (row) => row.kind === "llama" || row.kind === "sd";
/** What a row's update does, in the window's words: its lines. */
function rowNote(w, row) {
    if (row.state === "unknown") return [row.errorKey ? w(row.errorKey) : w("updatesUnknown", { error: row.error ?? "" })];
    if (row.state === "self") return [w("updatesSelf")];
    const used = row.parts.length ? w("updatesUsedBy", { parts: itemNames(w, row.parts) }) : "";
    if (row.state !== "update") return [used].filter(Boolean);
    const how = { llama: "updatesKeepPrevious", sd: "updatesKeepPrevious", ollama: "updatesOllamaModel", search: "updatesSearxng", sparse: "updatesSparse" }[row.kind] ?? "updatesRefetch";
    return [used, w(how, { size: gbText(w, row.bytes) })].filter(Boolean);
}

/**
 * The box of the updates, under the list: `w` the window's words, `el` its maker of elements, `request` its requests, `showMessage`
 * its message line, `list` the list as it is now (for the previous versions' sizes), `show(list)` a list
 * an answer brought shown (not made again), `update(rows)`
 * the window's run of an update (the rows' `updated` once it ended; null when it did not start), `box` where it goes, `hold(on)`
 * [Check for updates] itself held while an update goes on (a box made anew meanwhile would have no place for what it says).
 */
export async function checkUpdates({ w, el, request, showMessage, list, show, update, box, hold }) {
    const section = box.querySelector(".local-updates") ?? el("section", "local-updates local-servers-field");
    box.append(section);
    section.replaceChildren(el("p", "form-note", w("updatesChecking")));
    let answer;
    try { answer = await request("/api/admin/local-installed/updates"); }
    catch (error) { section.replaceChildren(el("p", "form-note error", error.message)); return; }
    const after = el("div", "local-updates-after");
    const busy = (on) => { hold(on); for (const button of section.querySelectorAll("button")) button.disabled = on; };
    /** [Update] of rows: the run, then what works and what went back. */
    async function updated(rows) {
        busy(true);
        let results = null;
        try { results = await update(rows); } finally { busy(false); }
        if (!results) return;
        showAfter(rows, results); // R16: the list is read again once, at the run's end (local-servers.js finished)
    }
    function showAfter(rows, results) {
        const table = el("table", "local-installed-table");
        for (const result of results) table.append(afterRow(rows.find((row) => row.id === result.id) ?? { id: result.id, name: result.id, kind: "" }, result));
        after.replaceChildren(el("h3", "local-servers-section-title", w("updatesAfterTitle")), table);
    }
    /** What an update's result says: works or failed, with the version. */
    function afterSaid(row, result) {
        if (result.ok) return w(result.to ? "updatesWorks" : "updatesWorksPlain", { version: result.to ?? "" });
        return w(result.to && result.to !== result.from ? "updatesFailed" : "updatesFailedPlain", { version: row.latest ?? "" });
    }
    /** Its note: a program's previous version kept, or what went back. */
    function afterNote(row, result) {
        if (result.ok && result.kept?.length) return w("updatesKeptOwn", { files: result.kept.join(", ") }); // T329: a file that was not the published one stays beside
        if (result.ok) return isProgram(row) ? w("updatesKeptPrevious") : "";
        return w(result.restored ? (result.from ? "updatesRestored" : "updatesRestoredPlain") : "updatesNotRestored", { version: result.from ?? "" });
    }
    /** A note cell, a line each. */
    function noteCell(lines) {
        const td = el("td", "form-note");
        td.append(...lines.map((line) => el("div", "", line)));
        return td;
    }
    function afterRow(row, result) {
        const tr = el("tr");
        const action = el("td", "local-status-actions");
        if (result.ok && isProgram(row) && result.from && result.from !== result.to) action.append(rollBackButton(`${row.kind}:${result.from}`, rowName(w, row), result.from));
        if (!result.ok) action.append(whyButton());
        tr.append(el("td", "", rowName(w, row)), el("td", result.ok ? "local-updates-works" : "local-updates-failed", afterSaid(row, result)), el("td", "form-note", afterNote(row, result)), action);
        return tr;
    }
    /** [See why]: a failed update's reason is in the setup's log. */
    function whyButton() {
        const why = el("button", "small-button", w("updatesWhy")); why.type = "button";
        why.addEventListener("click", () => showMessage(w("updatesWhyText"), true));
        return why;
    }
    /** [Go back to the previous version] of a program: its servers switched to the folder kept, checked; the list as it is after. */
    function rollBackButton(id, name, version) {
        const button = el("button", "small-button", w("updatesRollBack")); button.type = "button";
        button.addEventListener("click", async () => {
            busy(true);
            try {
                const done = await request("/api/admin/local-installed/rollback", { method: "POST", body: JSON.stringify({ id }) });
                showMessage(done.ok ? w("updatesRolledBack", { name, version }) : w(done.key), !done.ok);
                show(done.list); // R16: the list the answer brought (server.ts rolledBackLocal), not made again
            } catch (error) { showMessage(error.message, true); } finally { busy(false); }
        });
        return button;
    }
    function rowOf(row) {
        const tr = el("tr", "local-updates-row");
        tr.dataset.update = row.id;
        const action = el("td", "local-status-actions");
        if (row.state === "update") { const button = el("button", "small-button", w("updatesUpdate")); button.type = "button"; button.addEventListener("click", () => { void updated([row]); }); action.append(button); }
        else if (row.state === "current") action.append(el("span", "local-updates-current", w("updatesCurrent")));
        const versions = el("td", "local-updates-versions"); versions.append(...versionLines(w, row).map((line) => el("div", "", line)));
        tr.append(el("td", "local-installed-name", rowName(w, row)), versions, noteCell(rowNote(w, row)), action);
        return tr;
    }
    const newer = answer.rows.filter((row) => row.state === "update");
    const table = el("table", "local-installed-table local-updates-table");
    table.append(...answer.rows.map(rowOf));
    if (!answer.rows.length) { const tr = el("tr"); tr.append(el("td", "form-note", w("updatesNone"))); table.append(tr); }
    const foot = el("div", "local-installed-foot");
    if (newer.length) {
        const all = el("button", "small-button", w("updatesAll")); all.type = "button"; all.addEventListener("click", () => { void updated(newer); });
        foot.append(el("span", "form-note", w("updatesNeed", { need: gbText(w, answer.needBytes), free: answer.freeBytes === null ? "?" : gbText(w, answer.freeBytes) })), el("span", "dialog-action-spacer"), all);
    }
    const frame = el("div", "local-installed-frame"); frame.append(table, foot);
    const kept = list?.items.filter((item) => item.version === "previous") ?? [];
    const previous = el("div", "local-installed-foot");
    for (const item of kept) previous.append(el("span", "form-note", w("updatesPreviousKept", { name: itemName(w, item), size: gbText(w, item.bytes) })), rollBackButton(item.id, item.name, item.id.slice(item.id.indexOf(":") + 1)));
    section.replaceChildren(el("h3", "local-servers-section-title", w("updatesTitle", { time: runTime(answer.at, true) })), frame, previous, after, el("p", "form-note local-servers-hint", w("updatesNote")));
}
