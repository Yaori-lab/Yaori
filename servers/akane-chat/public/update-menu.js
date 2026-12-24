// v0.8.19.225 (in place of update.cmd / update.sh, an update icon right of Settings in the menu): the icon's mark (the
// red "!" of the chat list) while a newer version is published (Akane Chat asks GitHub when it starts and every day at 5:00), and
// its window: the version here and the latest one, [Check again], [Update] (the Launcher's update: it downloads the latest
// version, updates this folder and starts it again, on a screen of its own, to which this tab moves). T191: the mark also while
// Yaori Lab's model catalog has an AI model this installation has not, and the window lists those with [Add] (model-catalog.ts).
import { modelChoiceColumns } from "./model-price.js"; // T191: an offered AI model's price, as the pull-downs show it
const MARK_EVERY_MS = 10 * 60_000; // the mark follows the check of 5:00 while the page stays open

/** T191: an offered AI model's line, in the AI model pull-downs' form (model-price.js modelChoiceColumns: the price now, a flat rate's monthly range, a contract), with its service after the name. */
export function catalogModelText(model, t) {
    const [name, ...price] = modelChoiceColumns(model, (key, values) => t(`characterEditor.${key}`, values));
    return `${name} - ${model.provider}${price.join("")}`;
}
/** T191: the model catalog's note under its list: why the AI models apart cannot be added, or why the catalog was not read. */
export function catalogNote(catalog, t) {
    const lines = (catalog?.refused ?? []).map((model) => t("update.modelRefused", { label: model.label, reason: model.reason }));
    if (catalog?.error) lines.push(t("update.modelsUnknown", { error: catalog.error }));
    return lines.join("\n");
}
/** A51-01: names in a sentence of the reader's language ("A, B and C"). */
const namesOf = (list, locale) => new Intl.ListFormat(locale, { type: "conjunction" }).format(list);
/** A51-01: a Character's name with the reason it has not got the AI model, when one is known. */
const withReason = (item) => (item.reason ? `${item.name} (${item.reason})` : item.name);
/**
 * A51-01: the window's words for an answer of [Add] or [Hand again] (custom-model-files.ts CustomModelHandOver), a line each: the
 * Characters it was handed to (each takes it at its next start), those that had it already (A541-01: left as they were), those it
 * could not be handed to with the reason, and those no longer here (A541-01). One it was not handed to makes the answer an error.
 */
export function handOverText(answer, label, t, locale, again = false) {
    const lines = [];
    const add = (key, list, values) => { if (list?.length) lines.push(t(key, { label, ...values(list) })); };
    add(again ? "update.modelHanded" : "update.modelAddedHanded", answer.handed, (list) => ({ characters: namesOf(list, locale) }));
    add("update.modelHadAlready", answer.had, (list) => ({ characters: namesOf(list, locale) }));
    add(again ? "update.modelNotHanded" : "update.modelAddedSkipped", answer.skipped, (list) => ({ skipped: namesOf(list.map(withReason), locale) }));
    add("update.modelGone", answer.gone, (list) => ({ characters: namesOf(list, locale) }));
    if (!lines.length) lines.push(t("update.modelAdded", { label }));
    return { done: !answer.skipped?.length && !answer.gone?.length, text: lines.join("\n") };
}
/** A51-01: an added AI model's line in the window while Characters have not got it (their names, with the reason when known), for [Hand again]. */
export function unhandedText(model, t, locale) {
    return t("update.modelUnhanded", { label: model.label, characters: namesOf(model.characters.map(withReason), locale) });
}
/**
 * T266: the window's Node.js (GET /api/admin/update/node): its line, and its button (null: none) — [Update Node.js] for an older one
 * inside the Yaori folder, [Put it in the Yaori folder and switch] for an older one of this PC (whose Node.js is not changed).
 */
export function nodeView(node, t) {
    if (!node) return null;
    const where = node.inside ? "update.nodeInside" : "update.nodePc";
    const text = t(where, { running: node.running, version: node.version });
    if (node.current || !node.older) return { text, button: null }; // older: the server compares the versions (update.ts)
    if (!node.installed && !node.download) return { text: `${text} ${t("update.nodeNoDownload")}`, button: null };
    return { text: `${text} ${t(node.inside ? "update.nodeNewer" : "update.nodeNewerPc", { version: node.version })}`, button: t(node.inside ? "update.nodeUpdate" : "update.nodeSwitch") };
}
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
    // T191: `done` shows a result (an AI model added), not an error
    const message = (text, done = false) => { $("#update-dialog-message").textContent = text || ""; $("#update-dialog-message").hidden = !text; $("#update-dialog-message").classList.toggle("error", !done); };
    let catalog = null; // T191: GET /api/admin/model-catalog
    let node = null; // T266: GET /api/admin/update/node
    function renderNode() {
        const view = nodeView(node, t);
        $("#update-node").hidden = !view;
        if (!view) return;
        $("#update-node-text").textContent = view.text;
        $("#update-node-run").hidden = !view.button;
        $("#update-node-run").textContent = view.button ?? "";
        $("#update-node-license").hidden = !view.button;
        $("#update-node-license-link").href = $("#update-node-license-link").textContent = node.license;
    }
    function renderModels() {
        const list = $("#update-models-list"), note = catalogNote(catalog, t);
        const line = (text, label, act) => {
            const item = document.createElement("li"), name = document.createElement("span"), button = document.createElement("button");
            name.textContent = text;
            Object.assign(button, { type: "button", className: "small-button", textContent: label });
            button.addEventListener("click", () => { void act(button); });
            item.append(name, button);
            return item;
        };
        list.replaceChildren(...(catalog?.offered ?? []).map((model) => line(catalogModelText(model, t), t("update.addModel"), (button) => send("add", model, button))),
            ...(catalog?.unhanded ?? []).map((model) => line(unhandedText(model, t, locale()), t("update.handAgain"), (button) => send("hand", model, button, true))));
        $("#update-models-refused").textContent = note;
        $("#update-models-refused").hidden = !note;
        $("#update-models").hidden = !list.children.length && !note;
    }
    /** [Add] of what the window shows (A51-02: its digest; an AI model changed or added since is refused, and the list is read again) or [Hand again] (A51-01). */
    async function send(action, model, button, again = false) {
        message(""); button.disabled = true;
        try {
            const answer = await request(`/api/admin/model-catalog/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(again ? { id: model.id } : { id: model.id, digest: model.digest }) });
            catalog = answer.catalog;
            const said = handOverText(answer, model.label, t, locale(), again);
            message(said.text, said.done);
        } catch (error) {
            message(error.message); button.disabled = false;
            try { catalog = await request("/api/admin/model-catalog/check", { method: "POST" }); } catch { /* the list stays as it was */ }
        }
        render();
    }
    function render() {
        $("#update-badge").hidden = !state?.available && !catalog?.offered?.length && !catalog?.unhanded?.length;
        renderModels();
        renderNode();
        $("#update-dialog-text").textContent = updateText(state, t);
        $("#update-dialog-checked").textContent = state?.checkedAt ? t("update.checkedAt", { time: new Date(state.checkedAt).toLocaleString(locale()) }) : "";
        $("#update-run").disabled = !state?.available;
    }
    async function refresh() {
        try { state = await request("/api/admin/update"); } catch { /* the mark stays as it was */ }
        try { catalog = await request("/api/admin/model-catalog"); } catch { /* the list stays as it was */ }
        try { ({ node } = await request("/api/admin/update/node")); } catch { /* the Node.js line stays as it was */ }
        render();
    }
    async function checkAgain() {
        message(""); $("#update-dialog-text").textContent = t("update.checking"); $("#update-check").disabled = true;
        try { state = await request("/api/admin/update/check", { method: "POST" }); } catch (error) { message(error.message); }
        try { catalog = await request("/api/admin/model-catalog/check", { method: "POST" }); } catch (error) { message(error.message); }
        $("#update-check").disabled = false;
        render();
    }
    // T266: `nodeToo` is [Update Node.js] / [Put it in the Yaori folder and switch]: the Launcher's update of the Node.js
    async function run(nodeToo = false) {
        message(""); $("#update-run").disabled = true; $("#update-check").disabled = true; $("#update-node-run").disabled = true;
        $("#update-dialog-text").textContent = t("update.starting");
        try {
            const { url } = await request("/api/admin/update/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ back: window.location.href, ...(nodeToo ? { node: true } : {}) }) });
            window.location.assign(url);
        } catch (error) { message(error.message); $("#update-check").disabled = false; $("#update-node-run").disabled = false; render(); }
    }
    // v0.8.19.232: opening the window checks now (GitHub, else the Downloads folder), as [Check again] does: a ZIP downloaded since
    // the last check (at the start or at 5:00) was not found until [Check again]
    $("#update-open").addEventListener("click", () => { closeMenu(); render(); dialog.showModal(); void checkAgain(); });
    $("#update-check").addEventListener("click", () => { void checkAgain(); });
    $("#update-run").addEventListener("click", () => { void run(); });
    $("#update-node-run").addEventListener("click", () => { void run(true); });
    void refresh();
    setInterval(() => { void refresh(); }, MARK_EVERY_MS);
    return { refresh };
}
