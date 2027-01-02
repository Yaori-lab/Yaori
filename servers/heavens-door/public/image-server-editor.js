// v0.8.15.174 (a local image server set up and checked in Yaori's AI model details, as the other local LLMs
// are): the local image servers (models.json imageModels with provider "local"; the image server of servers/local, port
// 8070), read from and saved to `serversUrl` ({ local: [...] }); [Check connection] asks the server (`${serversUrl}/check`; nothing
// written) and fills in the model name and the size it answers. Every text is set as text, never HTML. Used by the
// character editor (the Character's own models.json, applied on its next start), the settings (IC-Source's, written at
// once), Heaven's Door's editor and Gold Experience's creation, which ship this same file.
// v0.8.15.175: loadImageModelSection (the image model's choice). v0.8.15.176: loadModelDetailsSections, the one order of the
// sections every screen's Details shows, and [Draw a test picture].
// v0.8.16.2 (the local LLMs' UI unified: every model is a field to choose with [Detailed settings] on its right; the image servers' list (174) goes: a local server is added from "+ Add a local server…" at
// the end of the image model's pull-down, and each image model's [Detailed settings] (a dialog on top, like the
// Aux model's) holds its fields — a local server: the name, the model, the URL, the size, the timeout, the key variable,
// [Check connection] [Draw a test picture] side by side and [Remove]; a cloud model: what it is and [Draw a test picture]). openSubDialog is the dialog on
// top the Embedding models use too (embedding-editor.js).
const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
const input = (value, placeholder, type = "text") => { const node = el("input"); node.type = type; node.value = value ?? ""; if (placeholder) node.placeholder = placeholder; node.spellcheck = false; node.autocomplete = "off"; return node; };
const ADD_LOCAL = "__add_local_image_server__";
/** v0.8.19.152: the event that opens the page's window of the local AI models (local-servers.js, "Add local AI models"). */
export const OPEN_LOCAL_SERVERS = "yaori-open-local-servers";
function openLocalServers() { window.dispatchEvent(new CustomEvent(OPEN_LOCAL_SERVERS)); }
/**
 * T320: the event that says that window closed (on this page: local-servers.js; over Heaven's Door's editor in a frame:
 * local-ai-models.js): what it set (the servers' URLs) is in models.json, and a [Detailed settings] still open reads it again.
 */
export const LOCAL_SERVERS_CLOSED = "yaori-local-servers-closed";
/**
 * A82-02 (T320's list of the Embedding models was not the only one: the image models' list and the Aux model's pull-down stayed as read
 * too): what an open [Detailed settings] does when that window closes, the one way for every list there that a [+ Add] of the window
 * feeds. `read()` what is saved now and `take(it)`: only the newest read's answer, and only while the dialog shows the list
 * (`stale()`); a failed read is `said(reason)`, and `said("")` once one went well after it (T336: the reason stayed on the screen).
 * `ready()`, awaited by a save before it sends anything: the read still on its way ends first, and a failed one refuses the save with
 * its reason (the rows on the screen may be older than what is saved). `settled()`, awaited by a [Detailed settings] of a row before it
 * opens: the read still on its way ends first, failed or not (T336: a row it replaced took what was typed in the dialog with it).
 */
export function readAgainWhenLocalServersClose({ stale, read, take, said }) {
    let newest = 0, unread = null, reading = Promise.resolve();
    const listener = () => {
        if (stale()) { window.removeEventListener(LOCAL_SERVERS_CLOSED, listener); return; }
        const run = ++newest;
        reading = (async () => {
            let now;
            try { now = await read(); }
            catch (error) { if (run === newest) { unread = error; if (!stale()) said(error.message); } return; }
            if (run !== newest) return;
            const failedBefore = unread !== null;
            unread = null;
            if (stale()) return;
            take(now);
            if (failedBefore) said("");
        })();
    };
    window.addEventListener(LOCAL_SERVERS_CLOSED, listener);
    const settled = async () => { for (let waited = null; waited !== reading;) { waited = reading; await waited; } };
    return { settled, async ready() { await settled(); if (unread) throw unread; } };
}
/**
 * v0.8.19.152: a button of the AI model's [Detailed settings] that opens the window of the local AI models: [+ Add] of the Aux
 * model, [Add local LLM] of the Embedding model, [Add a local image model] of the image model. The page opens it (the Settings page
 * its own, Heaven's Door's editor and form the Settings page's over them: local-ai-models.js).
 */
export function localAddButton(t, key) {
    const node = el("button", "small-button local-add-button", t(key)); node.type = "button";
    node.addEventListener("click", openLocalServers);
    return node;
}
/** v0.8.19.151: an image model's company for its picture: a cloud one's provider, else a local server's "local" ([+ Add]: none). */
function imageModelCompany(cloud, value) {
    if (value === ADD_LOCAL) return "";
    const entry = cloud.find((item) => item.id === value);
    return entry ? companyOfEntry(entry) : "local"; // v0.8.22.61: a router's, its own router's picture
}
const FOUND_LOCAL = "__found_local_image_server__"; // v0.8.17.6

/**
 * v0.8.16.2: a small dialog on top of the model details dialog (as the Aux model's [Detailed settings] is): `build(form, tools)` fills
 * it and returns `{ submit }`, which [OK] calls (a string back is shown as the message and keeps the dialog open; anything
 * else closes it). Resolves true on [OK], false on [Cancel] or Esc. One dialog per `id`, made once.
 */
import { localModelLabel } from "./local-label.js"; // v0.8.19.31
import { keptOf, lastOptions } from "./local-llm-choice.js"; // T305: the [Detailed settings] as chosen at the last setup; T309: keptOf
import { alignModelChoices, COLUMN, priceColumns } from "./model-price.js"; // v0.8.19.133: each with its price
import { followModelIcons, companyOfEntry } from "./user-icons.js"; // v0.8.19.151: the image models' pictures
// T143 (v0.8.23.27.2): a local image server's wait when its field is empty, as models-file.ts DEFAULT_LOCAL_IMAGE_TIMEOUT_SECONDS
// (the page cannot import the server's module; one place on the page)
const LOCAL_IMAGE_TIMEOUT_SECONDS = 7200;
import { OPENAI_IMAGE_SIZES, setSizeFields, showSizeDefault, sizeFields, sizeProblem, sizeUsed, titledRow } from "./image-size.js"; // v0.8.22.65: a picture's size, as every screen takes it
export function openSubDialog({ t, id, title, note = "", okLabel = null, build }) {
    let dialog = document.getElementById(id);
    if (!dialog) {
        dialog = el("dialog", "editor-dialog wide-dialog model-details-dialog model-details-subdialog");
        dialog.id = id;
        dialog.append(el("form", "editor-form model-details-form"));
        document.body.append(dialog);
    }
    const form = dialog.querySelector("form");
    form.method = "dialog";
    form.replaceChildren();
    const titleRow = el("div", "dialog-title-row"); titleRow.append(el("h2", "", title)); form.append(titleRow);
    if (note) form.append(el("p", "form-note", note));
    const body = el("div", "model-details-subdialog-body"); form.append(body);
    const message = el("div", "dialog-message"); message.hidden = true;
    const actions = el("div", "dialog-actions");
    const cancel = el("button", "ghost-button", t("common.cancel")); cancel.type = "button";
    const ok = el("button", "small-button primary", okLabel ?? t("common.ok")); ok.type = "submit";
    actions.append(cancel, ok);
    form.append(message, actions);
    const showMessage = (text) => { message.textContent = text; message.hidden = !text; };
    const built = build(body, { showMessage, close: () => dialog.close() }) ?? {};
    return new Promise((resolve) => {
        let settled = false;
        const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
        cancel.onclick = () => { finish(false); dialog.close(); };
        dialog.onclose = () => finish(false);
        form.onsubmit = async (event) => {
            event.preventDefault();
            ok.disabled = true;
            try {
                const verdict = await (built.submit ? built.submit() : true);
                if (typeof verdict === "string") { showMessage(verdict); return; }
                finish(true); dialog.close();
            } catch (error) { showMessage(error.message); }
            finally { ok.disabled = false; }
        };
        if (!dialog.open) dialog.showModal();
    });
}

/** A labelled field of a dialog on top (the label, an explanation shown with "Show explanations", the control). */
export function subField(t, labelKey, control, helpKey = null) {
    const box = el("div", "model-details-row");
    const help = helpKey ? [el("span", "form-note model-details-help", t(helpKey))] : [];
    box.append(titledRow(control, el("span", "model-details-label", t(labelKey)), "model-details-field", ...help)); // v0.8.22.76: a group of fields is not put inside a label
    return box;
}

/**
 * v0.8.22.65 (every screen takes a picture's size alike, image-size.js): a local image model's size fields, its size set in
 * them and in grey (one side left empty takes it; both empty: that size), each side up to 4096 (a model with a best size may
 * go beyond 2048 within its pixels; the size is checked against it when the dialog's [OK] is pressed). Until 0.8.22.64 a list
 * of sizes within the best size (localSizeChoices).
 */
function localSizeFields(t, size) {
    const fields = sizeFields({ width: t("imageServer.width"), height: t("imageServer.height") }, { max: 4096 });
    setSizeFields(fields, size); showSizeDefault(fields, size);
    return fields;
}
/** A local image model's size as its fields say it (both empty: the size in grey). */
const localSizeOf = (item) => sizeUsed(item.size);
/** [OK] of a local image server's [Detailed settings]: the size taken (a side alone with the grey one) is its size now, typed and in grey. */
function keepLocalSize(item) { const size = localSizeOf(item); setSizeFields(item.size, size); showSizeDefault(item.size, size); }
/**
 * What the image server said of the model of an item: its best size (v0.8.19.77) and how it reads a prompt (v0.8.19.116), kept with
 * the model it was said of (`item.said`). Another model typed since: nothing is known of it until [Check connection] says it.
 */
const saidOf = (item) => (item.said.model === item.model.value.trim() ? item.said : {});
/** What is known of an entry's model, as `item.said` keeps it. */
const saidFrom = (entry) => ({ model: entry.model ?? "", bestSize: entry.bestSize ?? "", promptStyle: entry.promptStyle });
/** Why a local image server's [Detailed settings] cannot be closed with [OK] (its URL and model name are needed; its size as it takes one), or "" (it can). */
function localFieldsProblem(t, item) {
    if (!item.model.value.trim() || !item.baseUrl.value.trim()) return t("imageServer.fieldsRequired");
    const problem = sizeProblem(localSizeOf(item), { bestSize: saidOf(item).bestSize });
    if (problem === "best") return t("imageServer.sizeInvalidBest", { best: saidOf(item).bestSize });
    return problem ? t("imageServer.sizeInvalid") : "";
}
/**
 * [Check connection] of a local image server answered: the server's model when none is typed, v0.8.19.77 the model's best size
 * as the server says it (v0.8.22.65: the size typed is checked against it at [OK]), v0.8.19.116 how it reads a prompt, and a
 * name when none is typed.
 */
function takeCheckAnswer(item, found) {
    if (found.model && !item.model.value.trim()) item.model.value = found.model;
    const model = item.model.value.trim(), own = found.defaultsByModel?.[model];
    if (own) item.said = { ...saidOf(item), ...(own.bestSize ? { bestSize: own.bestSize } : {}), ...styleField(own.promptStyle), model };
    if (!item.label.value.trim()) item.label.value = `${item.model.value.trim() || found.model} (local)`;
}
/** [Cancel] of a local image server's [Detailed settings]: its fields back to what they were (`was`: localEntryOf before the dialog). */
function restoreLocalItem(item, was) {
    item.label.value = was.label; item.model.value = was.model; item.baseUrl.value = was.baseUrl; item.said = saidFrom(was);
    setSizeFields(item.size, was.size); showSizeDefault(item.size, was.size); item.timeout.value = String(was.timeoutSeconds); item.apiKeyEnv.value = was.apiKeyEnv ?? "";
    item.strength.value = was.referenceStrength === undefined ? "" : String(was.referenceStrength);
    const d = was.drawing ?? {}; item.steps.value = d.steps === undefined ? "" : String(d.steps); item.cfgScale.value = d.cfgScale === undefined ? "" : String(d.cfgScale); item.seed.value = d.seed === undefined ? "" : String(d.seed); item.negative.value = d.negativePrompt ?? ""; // v0.8.19.70
    item.comment.value = was.comment; // v0.8.22.64 (0.8.22.64 left the comment typed)
}
/** The size hint of a provider whose size is taken otherwise than as an aspect ratio and detail (T152: Meta takes the size as sent). */
const SIZE_HINTS = { openai: "imageServer.sizeHintOpenai", meta: "imageServer.sizeHintMeta" };
/**
 * v0.8.22.65: a cloud image model's size fields in its [Detailed settings] (its size set in them and in grey: one side left
 * empty takes it), when its settings are the screen's (`editable`); else its size as a fact. GPT Image takes three sizes only.
 */
function cloudSizeFields(t, body, entry, editable, current, fact) {
    if (!editable) { body.append(fact("imageServer.size", entry.size)); return null; }
    const fields = sizeFields({ width: t("imageServer.width"), height: t("imageServer.height") });
    fields.row.id = "image-model-cloud-size";
    setSizeFields(fields, current); showSizeDefault(fields, current);
    const say = (key) => t(key, { sizes: OPENAI_IMAGE_SIZES.join(" / ") }); // GPT Image's sizes from the one list (image-size.js)
    body.append(subField(say, "imageServer.size", fields.row, SIZE_HINTS[entry.provider] ?? "imageServer.sizeHintCloud"));
    return fields;
}
/** The size a cloud image model's fields say (both empty: its size), or why it cannot be used (`problem`, said with its words). */
function cloudSizeOf(t, fields, entry) {
    const size = sizeUsed(fields); // its size in grey when both are empty
    const problem = sizeProblem(size, { provider: entry.provider });
    if (problem === "openai") return { problem: t("imageServer.sizeInvalidOpenai", { sizes: OPENAI_IMAGE_SIZES.join(" / ") }) };
    return problem ? { problem: t("imageServer.sizeInvalid") } : { size };
}
/** v0.8.19.116: `{ promptStyle }` of an entry, the server's check or the screen's item (how its model reads a prompt; none: nothing). */
const styleField = (value) => (typeof value === "string" && value ? { promptStyle: value } : {});
/**
 * v0.8.22.64 (a Character chooses among its image models by what the USER wrote of each): an image model's comment, as typed.
 * The server makes it what is saved (models-file.ts imageModelCommentOf: trimmed, "" none, one line of at most 200 characters;
 * the hint says so, the server says what is wrong), so the screen sends it as it is, "" when there is none.
 */
function commentInput(value) { const node = input(value, ""); node.className = "image-model-comment"; return node; }
/** v0.8.22.64: an image model's comment as the screen has it ("" when it has none). */
const commentText = (entry) => (typeof entry?.comment === "string" ? entry.comment : "");
/**
 * v0.8.22.64 (R24: the section's render was worked on, at 30; split by role, the values as they were): what the image model
 * section starts with, from what was read (`data`: the AI model's image models; `servers`: the image models' view, null when it
 * could not be read; `entry`: the AI model's Details): the cloud models; the local servers as items to edit; the text of the
 * servers as saved (nothing changed: nothing saved); v0.8.19.14 the cloud models' sizes, v0.8.22.64 and their comments (none:
 * undefined, read as empty); the image model chosen and its default; v0.8.18.12 the image fallback (null: the default order, the
 * field left out), the default order and the names of the image models.
 */
function imageSectionStart(t, data, servers, entry) {
    return { ...imageModelsStart(t, data, servers), ...imageChoiceStart(entry), ...imageFallbackStart(entry) };
}
/** The image models of the section: the cloud ones, the local servers to edit, the servers as saved, the cloud ones' sizes and comments. */
function imageModelsStart(t, data, servers) {
    const view = servers ? serversNow(servers) : null;
    const others = view?.others ?? [];
    return {
        cloud: (data.options ?? []).filter((item) => item.provider !== "local"),
        locals: view ? view.local.map((item) => localItem(t, item)) : null,
        savedLocals: view ? savedLocalsText(view) : null,
        cloudSizes: new Map(others.map((item) => [item.id, item.size])),
        cloudComments: new Map(others.map((item) => [item.id, commentText(item)])),
    };
}
/** The local image servers as saved: the ones waiting for the next start, else the ones in use. */
const serversNow = (view) => view.pending ?? view.current;
/** A82-02: each saved local server's fields as the screen sends them, by its id, as they were read (what "not changed here" is told by). */
function readTexts(items) {
    return new Map((items ?? []).filter((item) => item.id).map((item) => [item.id, JSON.stringify(localEntryOf(item))]));
}
/**
 * A82-02, A85-03: the one rule of a list on the screen once what is saved (`saved`, entries with an id) is read again after the window
 * of the local AI models closed (the image models' local servers, the Embedding models' local ones): one saved meanwhile is added, one
 * not changed here since it was read (`unchanged`) takes what is saved (`make`) or goes when no longer saved; one added, changed or
 * removed here stays as it is on the screen. In the saved order, the ones not saved after them. `idOf(item)`: "" for one not saved yet.
 */
export function mergedWithSaved(items, saved, { idOf, unchanged, make }) {
    const savedOf = (item) => saved.find((entry) => entry.id === idOf(item));
    const kept = items.filter((item) => !idOf(item) || !unchanged(item) || savedOf(item)).map((item) => (idOf(item) && unchanged(item) ? make(savedOf(item)) : item));
    const added = saved.filter((entry) => !items.some((item) => idOf(item) === entry.id)).map(make);
    const order = (item) => { const at = saved.findIndex((entry) => entry.id === idOf(item)); return at < 0 ? saved.length : at; };
    return [...kept, ...added].sort((one, other) => order(one) - order(other));
}
/** A82-02: the local image servers on the screen once the saved ones are read again (mergedWithSaved; `lastRead`: as they were read). */
function mergedLocals(t, items, saved, lastRead) {
    return mergedWithSaved(items, saved, { idOf: (item) => item.id, unchanged: (item) => !item.removed && lastRead.get(item.id) === JSON.stringify(localEntryOf(item)), make: (entry) => localItem(t, entry) });
}
/** The image model the AI model chose, and its default one. */
function imageChoiceStart(entry) {
    return { chosen: entry?.fields?.imageModel || "", defaultId: entry?.imageDefault?.id ?? "" };
}
/** v0.8.18.12: the AI model's image fallback (null: the default order, the field left out), the default order, the image models' names. */
function imageFallbackStart(entry) {
    return {
        fallback: Array.isArray(entry?.fields?.imageFallback) ? [...entry.fields.imageFallback] : null,
        fallbackDefault: Array.isArray(entry?.imageFallbackDefault) ? entry.imageFallbackDefault : [],
        imageLabels: Array.isArray(entry?.imageLabels) ? entry.imageLabels : [],
    };
}
/** v0.8.22.64: a cloud image model's comment field in its [Detailed settings], when its settings are the screen's (`editable`), else null. */
function cloudCommentField(t, body, editable, value) {
    if (!editable) return null;
    const node = commentInput(value); node.id = "image-model-cloud-comment";
    body.append(subField(t, "imageServer.comment", node, "imageServer.commentHint"));
    return node;
}
/** v0.8.22.64: the comment typed in a cloud image model's [Detailed settings], kept for [Save] (none shown: nothing); true (kept). */
function keepCloudComment(comments, id, node) { if (node) comments.set(id, node.value); return true; }
/** A local image server as typed on the screen; `id` is empty until the server has saved it (image-server-choice.ts gives it one). */
function localItem(t, entry = {}) {
    return { id: entry.id ?? "", removed: false, saved: Boolean(entry.id),
        label: input(entry.label ?? "", ""), model: input(entry.model ?? "", ""), baseUrl: input(entry.baseUrl ?? "", "http://127.0.0.1:8070/v1"),
        size: localSizeFields(t, entry.size ?? "1024x1024"), said: saidFrom(entry), timeout: input(entry.timeoutSeconds === undefined ? "" : String(entry.timeoutSeconds), String(LOCAL_IMAGE_TIMEOUT_SECONDS), "number") /* v0.8.19.64 (was 600) */, apiKeyEnv: input(entry.apiKeyEnv ?? "", "LOCAL_IMAGE_API_KEY"),
        strength: strengthInput(entry.referenceStrength), // v0.8.19.14
        comment: commentInput(commentText(entry)), // v0.8.22.64
        // v0.8.19.70 (a Character's drawing set here): steps, CFG scale, seed, negative prompt (empty: the image server's own)
        ...drawingInputs(entry.drawing) };
}
/** v0.8.19.70: the four fields of how the image server draws (models-file.ts ImageDrawingSettings); empty: the server's own (or a new seed). */
function drawingInputs(drawing = {}) {
    const number = (value, min, max, step) => { const node = input(value === undefined ? "" : String(value), "", "number"); node.min = min; if (max) node.max = max; node.step = step; return node; };
    const negative = document.createElement("textarea"); negative.rows = 2; negative.value = drawing.negativePrompt ?? "";
    return { steps: number(drawing.steps, "1", "150", "1"), cfgScale: number(drawing.cfgScale, "0", "30", "0.1"), seed: number(drawing.seed, "0", "", "1"), negative };
}
/** v0.8.19.70: the drawing as typed (only the fields given); the server checks it (image-server-choice.ts). */
export function drawingOf(item) {
    const out = {};
    for (const [key, node] of [["steps", item.steps], ["cfgScale", item.cfgScale], ["seed", item.seed]]) if (node.value.trim() !== "") out[key] = Number(node.value);
    if (item.negative.value.trim()) out.negativePrompt = item.negative.value.trim();
    return out;
}
/** v0.8.19.14 (the reference image's strength in the image model's Details): above 0, at most 1; empty: the image server's own (0.7). */
function strengthInput(value) { const node = input(value === undefined ? "" : String(value), "0.7", "number"); node.min = "0.01"; node.max = "1"; node.step = "0.01"; return node; }
const localEntryOf = (item) => ({ ...(item.id ? { id: item.id } : {}), label: item.label.value.trim(), model: item.model.value.trim(), baseUrl: item.baseUrl.value.trim(), size: localSizeOf(item) /* v0.8.22.65 */, ...(saidOf(item).bestSize ? { bestSize: saidOf(item).bestSize } : {}), timeoutSeconds: item.timeout.value.trim() === "" ? LOCAL_IMAGE_TIMEOUT_SECONDS /* v0.8.19.65: as its placeholder (0.8.19.64 left 600) */ : Number(item.timeout.value), ...(item.apiKeyEnv.value.trim() ? { apiKeyEnv: item.apiKeyEnv.value.trim() } : {}), ...(item.strength.value.trim() ? { referenceStrength: Number(item.strength.value) } : {}), ...(Object.keys(drawingOf(item)).length ? { drawing: drawingOf(item) } : {}) /* v0.8.19.70 */, ...styleField(saidOf(item).promptStyle) /* v0.8.19.116 */, comment: item.comment.value /* v0.8.22.64: as typed */ });
/**
 * v0.8.17.6 (when an image model is installed, the models offered are narrowed by the GPU chosen): the catalogue's
 * models that fit the chosen GPU's memory (minVramMiB, the files and drawing together). The CPU, or a GPU this PC's detection
 * does not list (its memory unknown), offers them all.
 * A61-02: the GPU's budgetMiB (the setup's gpusForWindow: a Mac's share of its unified memory) when it is known, else its own memory.
 */
export function imageCatalogFor(catalog, gpus, backend, device) {
    const list = Array.isArray(catalog) ? catalog : [];
    if (backend === "cpu") return list;
    const gpu = (Array.isArray(gpus) ? gpus : []).find((item) => item && item.index === device);
    const memory = gpu && (Number.isFinite(gpu.budgetMiB) ? gpu.budgetMiB : gpu.memoryMiB);
    if (!Number.isFinite(memory)) return list;
    return list.filter((entry) => !Number.isFinite(entry.minVramMiB) || entry.minVramMiB <= memory);
}
/** v0.8.19.207 (some of the GPUs only, typed as the command's --device vulkan:0,2 took them): the GPU numbers typed ("0", or several: "0,2"); [] when what is typed is not that. */
export function gpuNumbersOf(text) {
    const items = String(text ?? "").split(",").map((item) => item.trim());
    return items.every((item) => /^\d{1,2}$/u.test(item)) ? items.map(Number) : [];
}
/**
 * v0.8.19.207: the catalogue's models that fit one of the GPUs typed (T309; until then every one of them; GPU 0 while nothing usable is typed). A74-06 (with "Use every GPU"
 * the list was narrowed by GPU 0 alone, the number left in the disabled field): `every`, given while "Use every GPU" is checked, is
 * the diagnosis's imageEvery (the GPUs "all" draws on by backend, as the setup chooses them: image-server.js everyDevice); its
 * backend's GPUs are used when the program listed them, else (no program yet, a build that cannot list) the GPUs typed as before.
 * T309 (the 0.9.77 audit's A77-04): those numbers are the program's; `numbering` (the diagnosis' imageGpuNumbers) gives each the
 * diagnosis' number of the same GPU (-1: not found, every model offered for it); without it they are taken as they are.
 */
export function imageCatalogForGpus(catalog, gpus, backend, text, every = null, numbering = null) {
    const drawn = every && Array.isArray(every[backend]) && every[backend].length ? every[backend] : null;
    const theirs = numbering && numbering[backend] ? numbering[backend] : {}; // T309 (A77-04): the program's numbers as the diagnosis numbers its GPUs
    const numbers = (drawn ?? gpuNumbersOf(text)).map((number) => (Object.hasOwn(theirs, number) ? theirs[number] : number));
    // T309: the models one of those GPUs holds (the image server draws each only on a GPU that holds it: image-server.js fitsOn)
    const lists = (numbers.length ? numbers : [0]).map((number) => imageCatalogFor(catalog, gpus, backend, number));
    return (Array.isArray(catalog) ? catalog : []).filter((entry) => lists.some((list) => list.some((item) => item.id === entry.id)));
}
/** v0.8.17.6: the image server on this PC, looked for when the image model's section opens (servers/local's default port). */
export const THIS_PC_IMAGE_SERVER_URL = "http://127.0.0.1:8070/v1";
const sameUrl = (a, b) => String(a ?? "").trim().replace(/\/+$/u, "").replace("://localhost:", "://127.0.0.1:") === String(b ?? "").trim().replace(/\/+$/u, "").replace("://localhost:", "://127.0.0.1:");
/**
 * v0.8.19.205 (the image models behind the load balancer): this PC's image server asked through this PC's balancer (its image
 * entrance, servers/local's llm-balancer.js); an image model registered there is the one found at THIS_PC_IMAGE_SERVER_URL.
 */
const THIS_PC_IMAGE_ENTRANCE_URL = "http://127.0.0.1:11434/yaori-images/v1";
const atThisPc = (url) => sameUrl(url, THIS_PC_IMAGE_SERVER_URL) || sameUrl(url, THIS_PC_IMAGE_ENTRANCE_URL);
const sameServer = (a, b) => sameUrl(a, b) || (atThisPc(a) && atThisPc(b));
/**
 * v0.8.17.6 (a local image server set up and running did not appear in the pull-down; it had to be added by hand
 * with its URL and model name), v0.8.19.4 (the report on the image server of v0.8.19.1, item 1: every model installed in the
 * image server can be chosen): each model the server on this PC holds, found by [Check connection]'s own check (its GET
 * /v1/models; the one /health names first), with its own size (`defaultsByModel`), as an entry the pull-down offers — the ones
 * not registered yet (the same URL and model); none when nothing answered. Chosen, it becomes a new local server (saved with
 * [Save], as one added by hand); not chosen, nothing is written.
 */
export function foundLocalServers(check, saved) {
    const found = check && (check.check ?? check);
    if (!found || found.ok !== true || typeof found.model !== "string" || !found.model) return [];
    const baseUrl = typeof found.baseUrl === "string" && found.baseUrl ? found.baseUrl : THIS_PC_IMAGE_SERVER_URL;
    const ids = [found.model, ...(Array.isArray(found.models) ? found.models : []).filter((id) => typeof id === "string" && id && id !== found.model)];
    const sizeOf = (id) => found.defaultsByModel?.[id]?.size ?? (id === found.model && found.defaults && typeof found.defaults.size === "string" ? found.defaults.size : "1024x1024");
    return ids.filter((id) => !(saved ?? []).some((entry) => sameServer(entry.baseUrl, baseUrl) && entry.model === id)) // v0.8.19.205: sameServer
        .map((id) => ({ label: `${id} (local)`, model: id, baseUrl, size: sizeOf(id), ...(found.defaultsByModel?.[id]?.bestSize ? { bestSize: found.defaultsByModel[id].bestSize } : {}) /* v0.8.19.77 */, ...foundStyle(found, id) /* v0.8.19.116 */, timeoutSeconds: LOCAL_IMAGE_TIMEOUT_SECONDS })); // v0.8.19.64 (was 600)
}
/** v0.8.19.116: the prompt style a check says of a model found. */
const foundStyle = (found, id) => styleField(found.defaultsByModel && found.defaultsByModel[id] ? found.defaultsByModel[id].promptStyle : undefined);
// v0.8.19.14: with the reference strength and the cloud models' sizes, as saveLocals sends them
const savedLocalsText = (view) => JSON.stringify({ local: (view.local ?? []).map((entry) => ({ id: entry.id, label: entry.label, model: entry.model, baseUrl: entry.baseUrl, size: entry.size, ...(entry.bestSize ? { bestSize: entry.bestSize } : {}), timeoutSeconds: entry.timeoutSeconds, ...(entry.apiKeyEnv ? { apiKeyEnv: entry.apiKeyEnv } : {}), ...(entry.referenceStrength !== undefined ? { referenceStrength: entry.referenceStrength } : {}), ...styleField(entry.promptStyle), comment: commentText(entry) })), cloud: (view.others ?? []).map((entry) => ({ id: entry.id, size: entry.size, comment: commentText(entry) })) }); // v0.8.22.64: comments

/**
 * The image-generation model of the AI model whose [Detailed settings] this is. v0.8.18.11 (the AI model is the whole set;
 * no "(none)"): the AI model's field imageModel (the Details give it: `details.fields.imageModel`; its default, the same
 * provider's first, `details.imageDefault`, is the first choice), sent with the entry's fields (`values()`); `url` answers
 * the image models that can be used ({ options }). With the local image servers (`serversUrl`) behind the pull-down's last choice and each choice's [Detailed settings]. [Draw a test picture] (`${url}/test`,
 * POST { imageModel }) makes one small picture with the chosen image model — without the LLM — and shows it in the dialog on
 * top, so that "the server works, the LLM does not write the block" can be told apart from "the server does not answer".
 * The picture is shown from the PNG the server answered. A local server changed or added is saved before its test (the
 * server draws with what is written), and the main dialog's [Save] saves the rest.
 * v0.8.18.12 (the image model falls back as the speaking model does, its order set in the same kind of list): under
 * it the image fallback — the AI model's imageFallback, or its default order (`details.imageFallbackDefault`: the local image
 * servers, then the newest of OpenAI, Google and xAI) while it is not changed — with ↑ ↓ ×, [Add] and [Back to the default order]. One
 * the Character cannot call now (no key) stays in the list, marked; it is passed over when pictures are made.
 */
export async function loadImageModelSection({ t, apiJson, url, serversUrl, setupUrl = null, note = null }) {
    // v0.8.17.6: the image server running on this PC, asked as [Check connection] asks (nothing written; no answer is no offer). Not
    // waited for: the dialog opens at once and the pull-down gets the offer when the answer comes.
    const thisPc = apiJson(`${serversUrl}/check`, { method: "POST", body: JSON.stringify({ baseUrl: THIS_PC_IMAGE_SERVER_URL }) }).catch(() => null);
    const [data, servers] = await Promise.all([apiJson(url), apiJson(serversUrl).catch(() => null)]);
    return {
        render(outer, { stale = () => false, details: entry = null } = {}) {
            // v0.8.18.13 (the Details open and close by section): ▶ Image model, closed at first, holding the image model,
            // its fallback and the local image servers
            const box = el("details", "settings-details model-details-group image-model-group"); box.dataset.group = "image";
            box.append(el("summary", "", t("character.imageModel")));
            outer.append(box);
            const row = el("div", "model-details-row image-model-section");
            const heading = el("label");
            const select = el("select");
            select.id = "model-details-image-model";
            heading.append(el("span", "model-details-label", t("character.imageModel")), el("span", "form-note model-details-help", t("character.imageModelHint")));
            if (note) heading.append(el("span", "form-note model-details-help", note));
            if (servers) heading.append(el("span", "form-note model-details-help", t("imageServer.note")));
            heading.append(el("span", "form-note model-details-help", t("modelPrice.imageNote"))); // v0.8.19.133: what the prices are
            // v0.8.22.64 (R24): what the section starts with, from what was read (imageSectionStart)
            const start = imageSectionStart(t, data, servers, entry);
            const { cloud, locals, cloudSizes, cloudComments, defaultId, fallbackDefault, imageLabels } = start;
            let { savedLocals, chosen, fallback } = start;
            followModelIcons(select, imageModelCompany.bind(null, cloud)); // v0.8.19.151: the image models' pictures
            // the local servers the pull-down offers: the saved ones (by id) and the ones added here (not saved yet: by their item)
            const localValue = (item) => item.id || `new:${locals.indexOf(item)}`;
            const localOf = (value) => locals?.find((item) => !item.removed && localValue(item) === value) ?? null;
            // v0.8.17.6: the server found on this PC, offered until it is chosen (then a new local server, saved with [Save]);
            // v0.8.19.4: each model it holds (founds)
            let founds = [];
            // v0.8.19.31: a local server as "(local:<address>)", then its model and size
            const describe = (entry) => entry.provider === "local" ? `${localModelLabel(entry.label, entry.baseUrl)} (${entry.model}, ${entry.size})` : `${entry.label} (${entry.provider}: ${entry.model}, ${entry.size})`;
            // v0.8.19.133: a cloud image model with its price after its name (seen in the closed pull-down), then its
            // provider, model and size; as columns (alignModelChoices). One without a price as before.
            const choiceText = (entry) => {
                const price = priceColumns(entry.pricing, t);
                return price.length ? [entry.label, ...price, ` (${entry.provider}: ${entry.model}, ${entry.size})`].join(COLUMN) : describe(entry);
            };
            // T54 (R24: renderOptions split by its parts, as it drew them): the local servers' options, and the found ones not added
            const appendLocalOptions = () => {
                for (const item of locals ?? []) {
                    if (item.removed) continue;
                    const entry = localEntryOf(item);
                    const option = el("option", null, describe({ label: entry.label || entry.model || t("imageServer.newServer"), provider: "local", model: entry.model || "?", size: entry.size || "1024x1024", baseUrl: entry.baseUrl }));
                    option.value = localValue(item); select.append(option);
                }
            };
            const appendFoundOptions = () => {
                founds.forEach((found, at) => {
                    if ((locals ?? []).some((item) => !item.removed && sameServer(item.baseUrl.value, found.baseUrl) && item.model.value.trim() === found.model)) return;
                    const option = el("option", "image-model-found-local", describe({ label: found.label, provider: "local", model: found.model, size: found.size, baseUrl: found.baseUrl })); option.value = `${FOUND_LOCAL}:${at}`; select.append(option);
                });
            };
            const renderOptions = () => {
                select.replaceChildren();
                const byDefault = el("option", null, entry?.imageDefault ? t("imageModel.defaultOption", { model: entry.imageDefault.label }) : t("imageModel.defaultNone")); byDefault.value = ""; select.append(byDefault);
                for (const entry of cloud) { const option = el("option", null, choiceText(entry)); option.value = entry.id; select.append(option); }
                appendLocalOptions();
                appendFoundOptions();
                if (chosen && ![...select.options].some((option) => option.value === chosen)) { const option = el("option", null, chosen); option.value = chosen; select.append(option); }
                if (locals) { const add = el("option", "image-model-add-local", t("imageServer.addChoice")); add.value = ADD_LOCAL; select.append(add); }
                select.value = chosen;
                showDetailsButton();
                noOptions.hidden = cloud.length > 0 || (locals ?? []).some((item) => !item.removed) || founds.length > 0;
                renderFallback(); // v0.8.18.12: a local server added or removed changes what the fallback offers
                alignModelChoices(select); // v0.8.19.133
            };
            const details = el("button", "small-button", t("modelDetails.open")); details.type = "button";
            /** [Detailed settings] opens the image model chosen, the default one's when none is. */
            const showDetailsButton = () => { details.disabled = !(chosen || defaultId); };
            const line = el("div", "model-details-aux"); line.append(select, details);
            heading.append(line);
            row.append(heading);
            const noOptions = el("p", "form-note", t("imageModel.noOptions"));
            row.append(noOptions);
            const pendingNote = el("p", "form-note model-details-pending", t("imageServer.pendingNote")); pendingNote.hidden = !servers?.pending;
            if (servers) row.append(pendingNote); // A85-03: made always, shown while there is a change waiting (taken again by takeSavedLocals)
            box.append(row);

            // v0.8.18.12: the image fallback (null: the default order, the field left out)
            const usableIds = () => new Set([...cloud.map((item) => item.id), ...(locals ?? []).filter((item) => !item.removed && item.id).map((item) => item.id)]);
            const removedIds = () => new Set((locals ?? []).filter((item) => item.removed && item.id).map((item) => item.id));
            const fallbackLabelOf = (id) => {
                const local = (locals ?? []).find((item) => item.id === id && !item.removed);
                const label = local ? (local.label.value.trim() || local.model.value.trim()) : imageLabels.find((item) => item.id === id)?.label ?? cloud.find((item) => item.id === id)?.label ?? id;
                return usableIds().has(id) ? label : `${label} ${t("imageModel.fallbackUnusable")}`;
            };
            /** v0.8.19.133: a fallback's name and price columns (a cloud one's price; none for a local server). */
            const fallbackColumns = (id) => [fallbackLabelOf(id), ...priceColumns(cloud.find((item) => item.id === id)?.pricing, t)];
            const fallbackRow = el("div", "model-details-row image-fallback-section");
            const fallbackHeading = el("label"); // the speaking model's fallback row (model-details.js row()): the list inside its label
            fallbackHeading.append(el("span", "model-details-label", t("imageModel.fallback")), el("span", "form-note model-details-help", t("imageModel.fallbackHint")));
            const fallbackList = el("ol", "model-details-fallback");
            const defaultNote = el("p", "form-note image-fallback-default-note", t("imageModel.fallbackDefault"));
            const addSelect = el("select");
            addSelect.id = "model-details-image-fallback-add";
            followModelIcons(addSelect, imageModelCompany.bind(null, cloud)); // v0.8.19.151
            const addButton = el("button", "small-button", t("modelDetails.add")); addButton.type = "button";
            const resetButton = el("button", "small-button", t("imageModel.fallbackReset")); resetButton.type = "button";
            const shown = () => (fallback ?? fallbackDefault).filter((id) => !removedIds().has(id));
            /**
             * v0.8.22.66 (the request: what the Character is told of each image model could be written for the image model only, not for
             * its fallbacks): the [Detailed settings] of the image model of `value` (a cloud model's or a local server's, as the image
             * model's button opens them; their comments are saved with [Save]); nothing for one not offered here (no API key).
             */
            const openDetailsOf = async (value) => {
                const entry = cloud.find((item) => item.id === value);
                if (entry) { await cloudDetails(entry); return; }
                const item = localOf(value);
                if (item) await localDetails(item);
            };
            /** T336: `node` opens the [Detailed settings] of `valueNow()` once the servers being read again are read. */
            const opensDetails = (node, valueNow) => node.addEventListener("click", async () => { await again?.settled(); if (!stale()) await openDetailsOf(valueNow()); });
            /** v0.8.22.66: a fallback's [Detailed settings] (disabled for one the Character cannot use now: no API key, marked so in the list). */
            const fallbackDetailsButton = (id) => {
                const node = el("button", "ghost-button", t("modelDetails.open")); node.type = "button";
                node.disabled = !usableIds().has(id);
                opensDetails(node, () => id);
                return node;
            };
            const renderFallback = () => {
                const list = shown();
                fallbackList.replaceChildren(...list.map((id, index) => {
                    const item = el("li");
                    const button = (text, action, disabled) => { const node = el("button", "ghost-button", text); node.type = "button"; node.disabled = disabled; node.addEventListener("click", () => { fallback = [...list]; action(fallback); renderFallback(); }); return node; };
                    item.append(
                        button(t("modelDetails.up"), (next) => { [next[index - 1], next[index]] = [next[index], next[index - 1]]; }, index === 0),
                        button(t("modelDetails.down"), (next) => { [next[index + 1], next[index]] = [next[index], next[index + 1]]; }, index === list.length - 1),
                        el("span", "", fallbackColumns(id).join("")),
                        fallbackDetailsButton(id), // v0.8.22.66: its [Detailed settings] (its comment), as the image model's
                        button(t("modelDetails.remove"), (next) => { next.splice(index, 1); }, false));
                    return item;
                }));
                if (!list.length) fallbackList.append(el("li", "form-note", t("imageModel.noFallback")));
                defaultNote.hidden = fallback !== null;
                resetButton.disabled = fallback === null;
                const choices = [...usableIds()].filter((id) => !list.includes(id));
                addSelect.replaceChildren(...choices.map((id) => { const option = el("option", null, fallbackColumns(id).join(COLUMN)); option.value = id; return option; }));
                alignModelChoices(addSelect); // v0.8.19.133
                addSelect.disabled = addButton.disabled = !choices.length;
            };
            addButton.addEventListener("click", () => { if (!addSelect.value) return; fallback = [...shown(), addSelect.value]; renderFallback(); });
            resetButton.addEventListener("click", () => { fallback = null; renderFallback(); });
            const addRow = el("div", "model-details-fallback-add"); addRow.append(addSelect, addButton, resetButton);
            const fallbackBox = el("div"); fallbackBox.append(fallbackList, defaultNote, addRow);
            fallbackHeading.append(fallbackBox);
            fallbackRow.append(fallbackHeading);
            box.append(fallbackRow);
            const addLocalRow = el("div", "model-details-row image-model-add-local-row"); addLocalRow.append(localAddButton(t, "imageServer.addLocalModel")); // v0.8.19.152: at the bottom
            box.append(addLocalRow);
            renderFallback();
            // A82-02: the servers the window saved meanwhile (readAgainWhenLocalServersClose)
            const readError = el("p", "form-note error"); readError.hidden = true;
            row.append(readError);
            let lastRead = readTexts(locals);
            const takeSavedLocals = (view) => {
                pendingNote.hidden = !view.pending; // A85-03: as a new opening would say it
                const now = serversNow(view);
                const chosenItem = chosen.startsWith("new:") ? localOf(chosen) : null; // one added here: by its place, which the merge moves
                locals.splice(0, locals.length, ...mergedLocals(t, locals, now.local, lastRead));
                lastRead = readTexts(now.local.map((entry) => localItem(t, entry)));
                savedLocals = savedLocalsText(now);
                if (chosenItem) chosen = localValue(chosenItem);
                renderOptions();
            };
            const again = locals ? readAgainWhenLocalServersClose({ stale, read: () => apiJson(serversUrl), take: takeSavedLocals, said: (reason) => { readError.textContent = reason; readError.hidden = !reason; } }) : null;

            /** The local servers written (PUT); the ids the server gave are taken over, so a new one can be chosen and tested. */
            const saveLocals = async () => {
                await again?.ready(); // A82-02: the servers the window saved are read first (a failed read refuses the save)
                const kept = locals.filter((item) => !item.removed);
                const body = JSON.stringify({ local: kept.map(localEntryOf), cloud: [...cloudSizes].map(([id, size]) => ({ id, size, comment: cloudComments.get(id) })) }); // v0.8.19.14: cloud; v0.8.22.64: comments
                if (body === savedLocals) return false;
                const chosenItem = chosen.startsWith("new:") ? localOf(chosen) : null; // before the ids change what the choice is called
                const view = await apiJson(serversUrl, { method: "PUT", body });
                const saved = serversNow(view).local;
                kept.forEach((item, index) => { if (saved[index]) { item.id = saved[index].id; item.saved = true; } });
                savedLocals = savedLocalsText(serversNow(view));
                if (chosenItem) chosen = chosenItem.id;
                return true;
            };
            const picture = () => { const img = el("img", "image-model-test-picture"); img.hidden = true; img.alt = ""; return img; };
            /** [Draw a test picture] of the dialog on top: the picture under the buttons. */
            const testButton = (resolveId, result, img) => {
                const test = el("button", "small-button", t("imageModel.test")); test.type = "button";
                const smallImg = picture(); // v0.8.18.9: the small picture, put before the full one when there is one
                test.addEventListener("click", async () => {
                    test.disabled = true; img.hidden = true; smallImg.hidden = true; result.hidden = false; result.classList.remove("is-error");
                    try {
                        const id = await resolveId();
                        const entry = cloud.find((item) => item.id === id) ?? localOf(id);
                        result.textContent = t("imageModel.testing", { model: entry ? (typeof entry.model === "string" ? entry.model : entry.model.value.trim()) : id });
                        const answer = await apiJson(`${url}/test`, { method: "POST", body: JSON.stringify({ imageModel: id }) });
                        if (stale()) return;
                        const made = answer.test ?? answer;
                        // v0.8.18.9 (a small picture first to see whether it works, then the full size; both results are shown): a local image model
                        // answers its small picture (`small`) too: both lines and both pictures, the small one first
                        const lines = [];
                        if (made.small) {
                            lines.push(made.small.ok ? t("imageModel.testSmallOk", { seconds: String(made.small.seconds), width: String(made.small.width), height: String(made.small.height) }) : t("imageModel.testSmallFailed", { size: made.small.size, message: made.small.message }));
                            if (made.small.ok) { if (!smallImg.isConnected) img.before(smallImg); smallImg.src = `data:image/png;base64,${made.small.png}`; smallImg.hidden = false; }
                        }
                        if (made.ok) {
                            lines.push(t("imageModel.testOk", { seconds: String(made.seconds), width: String(made.width), height: String(made.height), model: made.model }));
                            img.src = `data:image/png;base64,${made.png}`; img.hidden = false;
                        } else {
                            if (!made.small || made.small.ok) lines.push(made.small ? t("imageModel.testFullFailed", { size: made.size, message: made.message }) : t("imageModel.testFailed", { message: made.message }));
                            result.classList.add("is-error");
                        }
                        result.textContent = lines.join("\n");
                    } catch (error) {
                        if (stale()) return;
                        result.textContent = t("imageModel.testFailed", { message: error.message }); result.classList.add("is-error");
                    } finally { test.disabled = false; }
                });
                return test;
            };
            /**
             * [Detailed settings] of a cloud image model: what it is, its size, and [Draw a test picture]. v0.8.19.14 (the size set in the image
             * model's Details): the size is chosen here (GPT Image: one of the sizes it takes; Gemini and xAI: any, sent as its aspect
             * ratio and 1K / 2K) and saved with the dialog's [Save], as the local servers are; [Draw a test picture] saves it first.
             */
            const cloudDetails = (entry) => openSubDialog({ t, id: "image-model-details-dialog", title: t("imageModel.detailsTitle", { model: entry.label }), note: t("imageServer.cloudNote"), build(body) {
                const text = (labelKey, value) => { const node = el("p", "model-details-row image-model-fact"); node.append(el("span", "model-details-label", t(labelKey)), el("span", "", value)); return node; };
                body.append(text("imageServer.provider", entry.provider), text("imageServer.model", entry.model));
                const editable = cloudSizes.has(entry.id);
                const current = cloudSizes.get(entry.id) ?? entry.size;
                const size = cloudSizeFields(t, body, entry, editable, current, text); // v0.8.22.65: a width and a height (image-size.js)
                const comment = cloudCommentField(t, body, editable, cloudComments.get(entry.id)); // v0.8.22.64: what it is used for, saved with the size
                /** The size typed, kept for [Save] (a wrong one: the message, nothing kept). */
                const keep = () => {
                    if (!size) return keepCloudComment(cloudComments, entry.id, comment); // v0.8.22.64: the comment kept with what is kept
                    const { size: value, problem } = cloudSizeOf(t, size, entry);
                    if (problem) return problem;
                    cloudSizes.set(entry.id, value); entry.size = value;
                    return keepCloudComment(cloudComments, entry.id, comment);
                };
                const result = el("p", "form-note image-model-test-result"); result.hidden = true;
                const img = picture();
                const actions = el("div", "image-server-actions"); actions.append(testButton(async () => {
                    const kept = keep();
                    if (kept !== true) throw new Error(kept);
                    if (editable) { await saveLocals(); renderOptions(); } // the test draws with what is written
                    return entry.id;
                }, result, img));
                body.append(actions, result, img);
                return { submit() { const kept = keep(); if (kept === true) renderOptions(); return kept; } };
            } });
            /** [Detailed settings] of a local image server (or a new one): its fields, [Check connection] [Draw a test picture] and [Remove]. */
            const localDetails = (item, { isNew = false } = {}) => {
                const before = JSON.stringify(localEntryOf(item));
                let removed = false;
                return openSubDialog({ t, id: "image-model-details-dialog", title: isNew ? t("imageServer.newServer") : t("imageModel.detailsTitle", { model: item.label.value.trim() || item.model.value.trim() }), okLabel: t("common.ok"), build(body) {
                    body.append(subField(t, "imageServer.url", item.baseUrl, "imageServer.urlHint"), subField(t, "imageServer.model", item.model, "imageServer.modelHint"), subField(t, "imageServer.label", item.label), subField(t, "imageServer.comment", item.comment, "imageServer.commentHint") /* v0.8.22.64 */,
                        subField(t, "imageServer.size", item.size.row, "imageServer.sizeHintLocal") /* v0.8.22.65 */, subField(t, "imageServer.timeout", item.timeout, "imageServer.timeoutHint"), subField(t, "imageServer.apiKeyEnv", item.apiKeyEnv), // v0.8.19.209: timeoutHint (a local image server is waited for by its state)
                        subField(t, "imageServer.referenceStrength", item.strength, "imageServer.referenceStrengthHint"), // v0.8.19.14
                        // v0.8.19.70 (a Character's drawing set in the AI model's [Detailed settings])
                        subField(t, "imageServer.steps", item.steps, "imageServer.stepsHint"), subField(t, "imageServer.cfgScale", item.cfgScale, "imageServer.cfgScaleHint"),
                        subField(t, "imageServer.seed", item.seed, "imageServer.seedHint"), subField(t, "imageServer.negativePrompt", item.negative, "imageServer.negativePromptHint"));
                    // v0.8.16.3: the image server set up on this PC from here (setup-local-image through local-setup.ts); done, its URL goes into the field
                    const setup = localSetupPanel({ t, apiJson, setupUrl, kind: "image", onUrl: (serverUrl) => { item.baseUrl.value = serverUrl; } });
                    if (setup) body.append(setup);
                    const result = el("p", "form-note image-server-result"); result.hidden = true;
                    const img = picture();
                    const check = el("button", "small-button", t("imageServer.check")); check.type = "button";
                    check.addEventListener("click", async () => {
                        const baseUrl = item.baseUrl.value.trim();
                        if (!baseUrl) { result.hidden = false; result.classList.add("is-error"); result.textContent = t("imageServer.urlRequired"); return; }
                        check.disabled = true; img.hidden = true; result.hidden = false; result.classList.remove("is-error"); result.textContent = t("imageServer.checking");
                        try {
                            const answer = await apiJson(`${serversUrl}/check`, { method: "POST", body: JSON.stringify({ baseUrl, ...(item.apiKeyEnv.value.trim() ? { apiKeyEnv: item.apiKeyEnv.value.trim() } : {}) }) });
                            if (stale()) return;
                            const found = answer.check ?? answer;
                            result.textContent = found.message || (found.ok ? t("imageServer.checkOk") : t("imageServer.checkFailed"));
                            result.classList.toggle("is-error", !found.ok);
                            if (found.ok) takeCheckAnswer(item, found); // v0.8.22.65 (out of here, by role)
                        } catch (error) {
                            if (stale()) return;
                            result.textContent = error.message; result.classList.add("is-error");
                        } finally { check.disabled = false; }
                    });
                    // the test draws with what is written: a server changed or added here is saved first (its id then known)
                    const test = testButton(async () => {
                        if (!item.model.value.trim() || !item.baseUrl.value.trim()) throw new Error(t("imageServer.fieldsRequired"));
                        if (isNew && !locals.includes(item)) locals.push(item);
                        await saveLocals();
                        renderOptions();
                        return item.id;
                    }, result, img);
                    const remove = el("button", "small-button", t("imageServer.remove")); remove.type = "button";
                    remove.hidden = isNew;
                    remove.addEventListener("click", () => { removed = true; body.closest("form").requestSubmit(); });
                    const actions = el("div", "image-server-actions"); actions.append(check, test, remove);
                    body.append(actions, result, img);
                    return { submit() {
                        if (removed) { item.removed = true; if (localValue(item) === chosen) chosen = ""; return true; }
                        const problem = localFieldsProblem(t, item); // v0.8.22.65: the size as the model takes it too
                        if (problem) return problem;
                        keepLocalSize(item); // v0.8.22.65: what was taken is the size now (in the fields and in grey)
                        if (!item.label.value.trim()) item.label.value = `${item.model.value.trim()} (local)`;
                        if (isNew && !locals.includes(item)) locals.push(item);
                        return true;
                    } };
                } }).then((ok) => {
                    // cancelled: a new server is dropped, an existing one goes back to what it was
                    if (!ok && !removed) {
                        if (isNew) { if (locals.includes(item) && !item.saved) locals.splice(locals.indexOf(item), 1); }
                        else restoreLocalItem(item, JSON.parse(before)); // v0.8.22.65 (out of here, by role)
                    }
                    if (!ok && isNew && locals.includes(item) && item.saved) chosen = localValue(item); // tested, so saved: it stays, and is chosen
                    else if (ok && isNew) chosen = localValue(item);
                    renderOptions();
                    return ok;
                });
            };
            opensDetails(details, () => select.value || defaultId);
            select.addEventListener("change", async () => {
                if (select.value === ADD_LOCAL) { await localDetails(localItem(t), { isNew: true }); return; }
                if (select.value.startsWith(`${FOUND_LOCAL}:`)) { const at = Number(select.value.slice(FOUND_LOCAL.length + 1)); const item = localItem(t, founds[at]); locals.push(item); founds = founds.filter((_, i) => i !== at); chosen = localValue(item); renderOptions(); return; }
                chosen = select.value; showDetailsButton();
            });
            renderOptions();
            if (servers) thisPc.then((answer) => { if (stale()) return; founds = foundLocalServers(answer, locals.filter((item) => !item.removed).map(localEntryOf)); if (founds.length) renderOptions(); });
            return {
                /** The local servers saved when changed (a refusal stops the dialog's [Save] with its reason); a new one chosen gets its id. */
                async save() { const saved = locals ? await saveLocals() : false; renderFallback(); return saved; },
                /** v0.8.18.11: the AI model's image model ("" = the default: null, the field left out). */
                values() { return { imageModel: chosen && !chosen.startsWith("new:") ? chosen : null, imageFallback: fallback === null ? null : shown() }; }, // v0.8.18.12: imageFallback
                /**
                 * A82-02: the AI model's image model as saved changed from `before` to `after` (the window of the local AI models switched
                 * the users of a removed one): taken when the one chosen here is still `before` (null: the default).
                 */
                followChosen(before, after) { if (chosen === (before ?? "") && chosen !== (after ?? "")) { chosen = after ?? ""; renderOptions(); } },
            };
        },
    };
}

/**
 * v0.8.15.176 (every place with the AI model's Details has the same content): the sections under the AI
 * model's fields, in this order — the Embedding model, then the image model (v0.8.16.2: with the local image servers
 * behind its pull-down and [Detailed settings]) — loaded together. Each screen gives its own `apiJson` (the real routes, or Gold
 * Experience's in-memory answers) and the URLs (`urls.imageServers`: the list of the local image servers);
 * `urls.setup` (v0.8.16.3) is the screen's server's local-setup route ("Install on this PC"), null where there is none.
 */
export async function loadModelDetailsSections({ t, apiJson, model, urls, loadEmbeddingSection, imageModelNote = null }) {
    const [embedding, imageModel] = await Promise.all([
        loadEmbeddingSection({ t, apiJson, url: urls.embedding, model, setupUrl: urls.setup ?? null }),
        loadImageModelSection({ t, apiJson, url: urls.imageModel, serversUrl: urls.imageServers, setupUrl: urls.setup ?? null, note: imageModelNote }),
    ]);
    return combineSections(embedding, imageModel);
}

/**
 * Several sections as one (model-details.js takes one `extra`): rendered in order, saved in order; null sections are skipped.
 * v0.8.18.11: `save(options)` hands the options on (keepChoice), and `values()` joins what each gives.
 */
export function combineSections(...sections) {
    const present = sections.filter(Boolean);
    return {
        render(box, options) {
            const rendered = present.map((section) => section.render(box, options));
            return {
                async save(saveOptions = {}) { let saved = false; for (const part of rendered) if (await part.save(saveOptions)) saved = true; return saved; },
                values() { return Object.assign({}, ...rendered.map((part) => part.values?.() ?? {})); },
                followChosen(...change) { for (const part of rendered) part.followChosen?.(...change); }, // A82-02: the image model's
            };
        },
    };
}

/**
 * v0.8.22.65 (out of localSetupPanel's opening, by role; the controls and their order as they were): the controls of the kind
 * of server set up here, into `controls` and `body`. `ctx`: the panel's words, requests, what was detected (`found`,
 * `advice`), the model this [Detailed settings] is for (`fixed`), and its helpers (check, selectOf, field).
 */
function kindSetupControls(kind, ctx) {
    if (kind === "embedding" || kind === "llm") modelSizeControls(kind, ctx);
    if (kind === "llm") llmGpuControls(ctx);
    if (kind === "sparse") { const cpu = ctx.check(Boolean(ctx.advice.sparseCpu), "localSetup.cpu"); ctx.body.append(cpu.label); ctx.controls.cpu = cpu.box; }
    if (kind === "image") imageSetupControls(ctx);
}
/** A local LLM's or an Embedding model's size (the model this is for, else the recommendation), keeping it loaded, Ollama's installer. */
function modelSizeControls(kind, { found, advice, fixed, body, controls, check, selectOf, field }) {
    const sizes = (found.sizes ?? {})[kind] ?? [];
    const recommendedSize = kind === "llm" ? advice.llmSize : advice.embeddingSize;
    // the model this [Detailed settings] is for (its Ollama tag, or the setup's size id), else the window's recommendation
    const own = sizes.find((item) => (fixed.tag && item.tag === fixed.tag) || (fixed.size && item.id === fixed.size)) ?? null;
    const value = own ? own.id : sizes.some((item) => item.id === recommendedSize) ? recommendedSize : (sizes[0]?.id ?? "");
    controls.size = selectOf(sizes.map((item) => [item.id, `${item.label} (${item.download})`]), value);
    if (own) controls.size.disabled = true;
    body.append(field("localSetup.size", controls.size));
    const keep = check(false, "localSetup.keepLoaded"); body.append(keep.label); controls.keepLoaded = keep.box;
    controls.installer = input(lastOptions(found).installer, "OllamaSetup.exe"); body.append(field("localSetup.installer", controls.installer, "localSetup.installerHint"));
}
/** v0.8.19.x: a local LLM on several GPUs (each GPU checked, shown when several are wanted). */
function llmGpuControls({ t, found, advice, body, controls, check }) {
    const gpus = Array.isArray(found.gpus) ? found.gpus : [];
    const multi = check(Boolean(advice.multiGpu) && gpus.length >= 2, "localSetup.multiGpu"); body.append(multi.label); controls.multiGpu = multi.box;
    controls.gpus = gpus.map((gpu) => { const row = check(true, "localSetup.gpu"); row.label.lastChild.textContent = t("localSetup.gpu", { index: String(gpu.index), name: gpu.name, memory: String(Math.round((gpu.memoryMiB ?? 0) / 1024)) }); row.label.hidden = true; body.append(row.label); return { index: gpu.index, box: row.box, label: row.label }; });
    multi.box.disabled = gpus.length < 2;
    const showGpus = () => { for (const gpu of controls.gpus) gpu.label.hidden = !multi.box.checked; };
    multi.box.addEventListener("change", showGpus); showGpus();
}
/** The image server: its program, the backend and the GPU, the catalogue's models that fit, its license, and (v0.8.22.65) the size as a width and a height. */
function imageSetupControls({ t, apiJson, setupUrl, found, advice, body, controls, check, selectOf, field }) {
    controls.programSource = selectOf([["download", t("localSetup.programDownload")], ["file", t("localSetup.programFile")]], found.imageProgram ? "file" : "download");
    body.append(field("localSetup.program", controls.programSource));
    controls.sd = input(found.imageProgram ?? "", "C:\\sd\\sd-server.exe"); body.append(field("localSetup.programPath", controls.sd));
    // v0.8.17.6 (the image models offered are narrowed by the GPU chosen): the backend and the GPU first, then the
    // models of the catalogue that fit that GPU's memory (imageCatalogFor), offered again whenever the GPU changes
    const backends = Array.isArray(found.imageBackends) ? found.imageBackends : ["vulkan", "cuda", "rocm", "metal", "cpu"]; // T267: metal = a Mac's GPU
    controls.backend = selectOf(backends.map((name) => [name, name]), advice.imageBackend && backends.includes(advice.imageBackend) ? advice.imageBackend : backends[0]);
    body.append(field("localSetup.backend", controls.backend, "localSetup.backendHint"));
    controls.device = input(String(advice.imageDevice ?? 0), "0,2"); controls.device.inputMode = "numeric"; /* v0.8.19.207: one number or several ("0,2") */ body.append(field("localSetup.device", controls.device, "localSetup.deviceHint"));
    // v0.8.19.28: as the local servers' window (v0.8.19.4/5): every GPU unless one is chosen (one sd-server per GPU, pictures side by
    // side), and [Find GPUs] (POST <setupUrl>/devices: the GPUs the program sees; nothing is changed)
    const allGpus = check(true, "localSetup.allGpus"); body.append(allGpus.label); controls.allGpus = allGpus.box;
    if (found.imageServer && Array.isArray(found.imageServer.devices)) controls.allGpus.checked = found.imageServer.devices.length !== 1;
    const findGpus = el("button", "small-button", t("localSetup.findGpus")); findGpus.type = "button";
    const gpusFound = el("p", "form-note local-setup-gpus"); gpusFound.hidden = true;
    const findRow = el("div", "image-server-actions"); findRow.append(findGpus); body.append(findRow, gpusFound);
    const deviceState = () => { controls.allGpus.disabled = controls.backend.value === "cpu"; controls.device.disabled = controls.allGpus.checked && !controls.allGpus.disabled; };
    controls.allGpus.addEventListener("change", deviceState); controls.backend.addEventListener("change", deviceState); deviceState();
    findGpus.addEventListener("click", async () => {
        findGpus.disabled = true; gpusFound.hidden = false; gpusFound.classList.remove("is-error"); gpusFound.textContent = t("localSetup.findingGpus");
        try { const answer = await apiJson(`${setupUrl}/devices`, { method: "POST", body: JSON.stringify({ program: controls.programSource.value === "file" ? controls.sd.value.trim() : "" }) }); gpusFound.textContent = String(answer.text ?? ""); }
        catch (error) { gpusFound.textContent = t("localSetup.gpusFailed", { message: error.message }); gpusFound.classList.add("is-error"); }
        finally { findGpus.disabled = false; }
    });
    const catalog = Array.isArray(found.imageCatalog) ? found.imageCatalog : [];
    const gpuList = Array.isArray(found.gpus) ? found.gpus : [];
    controls.modelSource = selectOf([], "");
    const fillModels = () => {
        const fits = imageCatalogForGpus(catalog, gpuList, controls.backend.value, controls.device.value, controls.allGpus.checked ? found.imageEvery : null, found.imageGpuNumbers); // A74-06; T309 (A77-04): the program's numbers as the diagnosis'
        const before = controls.modelSource.value;
        const recommended = fits.find((entry) => entry.recommended) ?? fits[0];
        controls.modelSource.replaceChildren();
        for (const [value, text] of [...fits.map((entry) => [entry.id, entry.label]), ["file", t("localSetup.modelFile")], ["url", t("localSetup.modelUrl")]]) { const option = el("option", null, text); option.value = value; controls.modelSource.append(option); }
        controls.modelSource.value = [...controls.modelSource.options].some((option) => option.value === before) ? before : recommended ? recommended.id : "file";
    };
    fillModels();
    body.append(field("localSetup.model", controls.modelSource));
    controls.model = input("", "C:\\models\\sd_xl_base_1.0.safetensors"); body.append(field("localSetup.modelPath", controls.model));
    const licenses = el("p", "form-note local-setup-licenses");
    const showLicenses = () => { const entry = catalog.find((item) => item.id === controls.modelSource.value); licenses.textContent = entry ? entry.licenses.map((license) => `${license.name}: ${license.url}`).join("\n") : ""; licenses.hidden = !entry; };
    controls.modelSource.addEventListener("change", showLicenses); showLicenses();
    for (const control of [controls.backend, controls.device, controls.allGpus /* A74-06 */]) control.addEventListener("change", () => { fillModels(); showLicenses(); });
    body.append(licenses);
    const accept = check(false, "localSetup.acceptLicense"); body.append(accept.label); controls.acceptLicense = accept.box;
    // v0.8.22.65: a width and a height, as every screen takes a picture's size (image-size.js); in grey the size of the model
    // chosen (a catalogue model's own, else the setup's), which a side left empty takes and both left empty are
    controls.imageSize = sizeFields({ width: t("imageServer.width"), height: t("imageServer.height") }, { max: 4096 }); // a catalogue model may be best beyond 2048 (the setup checks the size against it)
    const showModelSize = () => showSizeDefault(controls.imageSize, catalogImageSize(catalog, controls.modelSource.value, advice));
    controls.modelSource.addEventListener("change", showModelSize); showModelSize();
    for (const control of [controls.backend, controls.device, controls.allGpus]) control.addEventListener("change", showModelSize); // after fillModels: the model it left chosen
    body.append(field("localSetup.imageSize", controls.imageSize.row, "localSetup.imageSizeHint"));
}
/** v0.8.22.65: the size a setup draws with for a model of the image catalogue (`id`; its own size), else the setup's (`advice`). */
const catalogImageSize = (catalog, id, advice) => catalog.find((item) => item.id === id)?.size ?? advice.imageSize ?? "1024x1024";
/**
 * T195 (only the window's [Set up] asked for the terms; "Install on this PC" installed without them, and the server ran a setup
 * without them): the one question before any setup of servers/local starts, from the screen's local-setup route
 * (`POST <setupUrl>/terms`, ui-backend.js terms): the question and what the choices install, each under its license or terms and
 * where to read them. T104: the plan asked (the answer's `plan`, which the run is given as `agreed`) when answered OK, else null;
 * an error when they cannot be had (then nothing starts).
 */
export async function agreedToTerms(apiJson, setupUrl, choices) {
    const { question, lines, plan } = await apiJson(`${setupUrl}/terms`, { method: "POST", body: JSON.stringify({ choices }) });
    if (typeof question !== "string" || !Array.isArray(lines) || typeof plan !== "string") throw new Error("The terms of what the setup installs could not be read.");
    return confirm(lines.length > 1 ? `${question}\n\n${lines.join("\n")}` : question) ? plan : null; // the first line introduces the list
}
/** "Install on this PC": a failure said under the panel (`view`: its words, progress, log and result). */
function showSetupFailure({ t, progress, result }, message) {
    progress.hidden = true; result.hidden = false; result.classList.add("is-error"); result.textContent = t("localSetup.failed", { message });
}
/**
 * T195 (R24: out of the panel's [Install on this PC], by role): the setup started with `choices` once the licenses and terms of
 * what it installs were agreed to (agreedToTerms, as the window asks), the run told so (agreed: the plan agreed to, T104); its
 * id, or null when not agreed or refused (said under the panel).
 */
async function startedSetup({ apiJson, setupUrl }, view, choices) {
    let agreed = null;
    try { agreed = await agreedToTerms(apiJson, setupUrl, choices); }
    catch (error) { showSetupFailure(view, error.message); }
    if (!agreed) return null;
    const { t, progress, log } = view;
    log.hidden = false; log.textContent = ""; progress.hidden = false; progress.textContent = t("localSetup.running");
    try { return (await apiJson(`${setupUrl}/run`, { method: "POST", body: JSON.stringify({ choices, agreed }) })).id; }
    catch (error) { showSetupFailure(view, error.message); return null; }
}
/** T195 (R24: out of the panel's [Install on this PC], by role): the run `id` followed until it ends (its log from where it left off, its progress), then its result. */
async function followSetupRun({ apiJson, setupUrl, onUrl, kind }, view, id) {
    const { t, progress, log } = view;
    let from = 0;
    for (;;) {
        let state;
        try { state = await apiJson(`${setupUrl}/status?id=${encodeURIComponent(id)}&from=${from}`); }
        catch (error) { showSetupFailure(view, error.message); return; }
        if (state.lines.length) { log.textContent += `${state.lines.join("\n")}\n`; log.scrollTop = log.scrollHeight; }
        from = state.next;
        if (state.running) { progress.textContent = state.progress || t("localSetup.running"); await new Promise((resolve) => setTimeout(resolve, 1500)); continue; }
        if (state.next > from || state.lines.length) continue; // the rest of the log
        showSetupResult(view, state, onUrl, kind);
        return;
    }
}
/**
 * The run's result under the panel; done, the URL the setup names goes into the field (`onUrl`).
 * T208 (audit A863-G01 of 0.9.86.3): the speech LLM's and the search's fields (model-details.js) have no [Check connection]: their line
 * says to save; the Embedding's and the image server's rows have it and say to check, then save.
 */
function showSetupResult({ t, progress, result }, state, onUrl, kind) {
    progress.hidden = true; result.hidden = false;
    const made = state.result;
    const ok = Boolean(made && made.ok);
    result.classList.toggle("is-error", !ok);
    result.textContent = made ? `${made.title}\n${made.message}` : t("localSetup.failed", { message: state.error || `exit code ${state.exitCode}` });
    const url = made && Array.isArray(made.urls) && made.urls[0] ? made.urls[0].url : null;
    if (ok && url && onUrl) { onUrl(url); result.textContent += `\n${t(SAVE_ONLY_KINDS.has(kind) ? "localSetup.urlFilledSave" : "localSetup.urlFilled", { url })}`; }
}
/** T309: what is set now (/api/admin/local-current, beside the setups' route); a failure to read it is thrown: the panel then sets nothing up (what is set up already would not be counted, R10). */
function currentOf(apiJson, setupUrl) { return apiJson(String(setupUrl).replace(/local-setup$/u, "local-current")); }
/**
 * v0.8.16.3 (the local LLM's installation moved inside its Details): "Install on this PC" — a collapsible inside a model's [Detailed settings] that runs the setup of servers/local for that
 * kind of server on the PC this screen's server runs on (local-setup.ts: `GET <setupUrl>/detect`, `POST <setupUrl>/run`,
 * `GET <setupUrl>/status`), with the choices of the setup window for that kind only, shows the setup's log as it grows,
 * and, done, puts the URL the setup names into the field (`onUrl`). `kind` is one of the window's steps: "embedding"
 * (Qwen3-Embedding, `fixed.size`), "sparse" (BGE-M3 sparse), "llm" (the speech model, `fixed.size`), "image", "search".
 * `setupUrl` null: no panel (a screen that cannot run setups). Every text is set as text, never HTML.
 */
/** T208 (A863-G01): the kinds whose field has no [Check connection] (model-details.js: the speech LLM's URL and the search's URL). */
export const SAVE_ONLY_KINDS = new Set(["llm", "search"]);
export function localSetupPanel({ t, apiJson, setupUrl, kind, fixed = {}, onUrl = null }) {
    if (!setupUrl) return null;
    const section = el("details", "settings-details local-setup");
    section.append(el("summary", "", t("localSetup.title")));
    const body = el("div", "local-setup-body");
    // v0.8.19.28 (the long explanation was hard to follow; one line that installs this image model on this PC is enough, and start-all starts it only with [Show descriptions]): one short line per kind, the rest an explanation (model-details-help)
    body.append(el("p", "form-note", t(kind === "image" ? "localSetup.introImage" : kind === "search" ? "localSetup.introSearch" : "localSetup.intro")));
    body.append(el("p", "form-note model-details-help", t("localSetup.introHint")));
    section.append(body);
    let loaded = false;
    const check = (checked, labelKey) => { const label = el("label", "embedding-choice local-setup-check"); const box = el("input"); box.type = "checkbox"; box.checked = checked; label.append(box, el("span", "", t(labelKey))); return { label, box }; };
    const selectOf = (options, value) => { const node = el("select"); for (const [v, text] of options) { const option = el("option", null, text); option.value = v; node.append(option); } node.value = value; return node; };
    const field = (labelKey, control, helpKey = null) => subField(t, labelKey, control, helpKey);
    section.addEventListener("toggle", async () => {
        if (!section.open || loaded) return;
        loaded = true;
        const wait = el("p", "form-note", t("localSetup.detecting"));
        body.append(wait);
        let found, current;
        try { [found, current] = await Promise.all([apiJson(`${setupUrl}/detect`), currentOf(apiJson, setupUrl)]); } // T309: current, the local AI set up already, counted on the GPUs before the part added here
        catch (error) { wait.textContent = t("localSetup.unavailable", { message: error.message }); wait.classList.add("is-error"); return; }
        wait.remove();
        // v0.8.19.28: the GPU line (then nvidia-smi's NVIDIA GPUs only: on a PC with AMD GPUs only it said there was none) was left
        // out for an image model. v0.8.19.195: it lists every maker's GPUs (servers/local gpu-detect.js) and is shown again; the
        // numbers the image server's program gives its GPUs are still found with [Find GPUs] below
        for (const line of found.summary ?? []) body.append(el("p", "form-note local-setup-summary", line));
        const advice = found.recommended ?? {}; // the window's starting point for this PC
        const controls = {};
        const lan = check(lastOptions(found).lan, "localSetup.lan"); body.append(lan.label); controls.lan = lan.box; // T305: as chosen at the last setup (setup-state.js)
        // v0.8.22.65 (R24: this function was worked on, at 35; split by role): the controls of the kind of server set up
        kindSetupControls(kind, { t, apiJson, setupUrl, found, advice, fixed, body, controls, check, selectOf, field });
        const run = el("button", "small-button primary", t("localSetup.run")); run.type = "button";
        const actions = el("div", "image-server-actions"); actions.append(run);
        const progress = el("p", "form-note local-setup-progress"); progress.hidden = true;
        const log = el("pre", "local-setup-log"); log.hidden = true;
        const result = el("p", "form-note local-setup-result"); result.hidden = true;
        body.append(actions, progress, log, result);
        const choicesNow = () => {
            const choices = { lan: controls.lan.checked, kept: keptOf(found, current) }; // T309: keptOf, as the window's
            if (kind === "embedding") choices.embedding = { enabled: true, size: controls.size.value };
            if (kind === "sparse") choices.sparse = { enabled: true, cpu: controls.cpu.checked };
            if (kind === "llm") choices.llm = { enabled: true, size: controls.size.value, multiGpu: controls.multiGpu.checked, gpus: controls.gpus.filter((gpu) => gpu.box.checked).map((gpu) => gpu.index) };
            if (kind === "image") {
                const source = controls.modelSource.value, size = sizeUsed(controls.imageSize); // v0.8.22.65: both empty: the size in grey
                choices.image = { enabled: true, programSource: controls.programSource.value, sd: controls.sd.value.trim(), modelSource: source, model: controls.model.value.trim(), acceptLicense: controls.acceptLicense.checked, backend: controls.backend.value, device: controls.allGpus.checked && !controls.allGpus.disabled ? "all" : controls.device.value.trim() || "0", ...(size ? { size } : {}) }; // v0.8.19.28: "all", as the window
            }
            if (kind === "search") choices.search = { enabled: true };
            if (controls.keepLoaded) choices.keepLoaded = controls.keepLoaded.checked;
            if (controls.installer && controls.installer.value.trim()) choices.installer = controls.installer.value.trim();
            return choices;
        };
        const view = { t, progress, log, result };
        run.addEventListener("click", async () => {
            run.disabled = true; result.hidden = true;
            const id = await startedSetup({ apiJson, setupUrl }, view, choicesNow()); // T195: the terms asked first
            if (id !== null) await followSetupRun({ apiJson, setupUrl, onUrl, kind }, view, id);
            run.disabled = false;
        });
    });
    return section;
}
