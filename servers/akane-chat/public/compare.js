// v0.8.19.107 (to find the AI model that suits a Character's settings, trial conversations side by side): one Character
// in 2, 4 or 8 windows, each with its own AI model (the pull-down at its top). The USER writes only in the top left window; what is
// written goes into every window, and the Character answers in each as always, with that window's AI model (its Aux model for the
// recall decision too). Memories are recalled as always; this conversation is kept only in this page (the Character keeps nothing:
// POST /api/admin/characters/<id>/trial-reply). The number of windows follows the screen (4K: 8, else 2; between: 4) and can be changed.
// v0.8.19.108: the Character draws, edits and makes pictures here too; they are kept only in this page and, for its
// later edits, in the Character's memory by this page's session (nothing is written).
// v0.8.19.125: the title is "Try AI models for {name}"; the note says "left side" with 2 windows, "top left" with 4 or 8; each window's
// pull-down starts with "None": such a window keeps the USER's words only and calls no AI model (to compare fewer models than
// windows, and to read the USER's words alone without the Character's replies in between).
// v0.8.19.153 (the image models as choices too): under the AI model's pull-down, the window's image model —
// "The AI model's own" (the AI model's own image models, as before) or one the Character can call now (the models GET imageModels);
// sent as trial-reply's imageModel ("": the AI model's own). The pull-down is hidden when the Character can call none.
import { createI18n } from "./i18n-core.js";
import { sayServerGone } from "./server-words.js";
import { modelChoiceLabel, unknownPrice } from "./model-price.js";
import { renderMessageHtml } from "./message-format.js";
import { deliberationFold } from "./deliberation-fold.js"; // v0.8.19.115
import { followModelIcons, loadUserIcons, providerFrom } from "./user-icons.js"; // v0.8.19.150: the pull-downs' pictures

const $ = (selector) => document.querySelector(selector);
const i18n = createI18n({ shared: "/i18n/character-editor", mount: "characterEditor" });
const t = i18n.t;
const editorT = (key, values) => t(`characterEditor.${key}`, values);
const characterId = new URLSearchParams(globalThis.location?.search ?? "").get("character") ?? "";
/**
 * v0.8.19.157 (tabs only for the chat, Settings and AI Model Activity): ?overlay=1 — this page is drawn over the page that
 * opened it (popup-frame.js openScreenFrame): it says { shown } once drawn, and [Close] says { closed } (until 0.8.19.156 a tab).
 */
const OVERLAY = new URLSearchParams(globalThis.location?.search ?? "").get("overlay") === "1" && globalThis.parent !== globalThis;
function tellOverlayHost(answer) { globalThis.parent.postMessage({ yaoriPopup: answer }, "*"); }
function followOverlayHost() {
    if (!OVERLAY) return;
    $("#compare-close").hidden = false;
    $("#compare-close").addEventListener("click", () => tellOverlayHost({ closed: true }));
    tellOverlayHost({ shown: true });
}
const state = { character: null, chatId: "", user: null, models: [], imageModels: [], panes: [], busy: false,
    session: globalThis.crypto?.randomUUID?.() ?? `page-${Date.now()}-${Math.random().toString(36).slice(2)}` };

async function request(url, options = {}) {
    const response = await fetch(url, { cache: "no-store", ...options });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error?.message ?? (typeof data.error === "string" ? data.error : response.statusText));
    return data;
}

/** 4K (3840 physical pixels across) or more: 8; 2560 or more: 4; else 2 (chosen by the screen, changeable). */
export function panesForScreen(width, pixelRatio) {
    const physical = Math.round(width * (pixelRatio || 1));
    return physical >= 3840 ? 8 : physical >= 2560 ? 4 : 2;
}

/** The AI models of the windows: the Character's own first, then the others in the pull-down's order, kept when there are fewer. */
export function initialModels(models, ownId, count) {
    const ids = models.map((model) => model.id);
    const ordered = [...(ids.includes(ownId) ? [ownId] : []), ...ids.filter((id) => id !== ownId)];
    return Array.from({ length: count }, (_, index) => ordered[index % Math.max(1, ordered.length)] ?? "");
}

function showStatus(text) { $("#compare-status").textContent = text; $("#compare-status").hidden = !text; }

function messageRow(kind, text) {
    const row = document.createElement("div");
    row.className = `compare-message compare-${kind}`;
    if (kind === "character") row.innerHTML = renderMessageHtml(text); else row.textContent = text;
    return row;
}

/** v0.8.19.108: a picture of the Character's reply (PNG in base64), shown and opened at full size in a new tab. */
function pictureFigure(image) {
    const bytes = Uint8Array.from(atob(image.png), (char) => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
    const figure = document.createElement("figure");
    figure.className = "compare-picture";
    const link = document.createElement("a");
    link.href = url; link.target = "_blank"; link.rel = "noopener";
    const img = document.createElement("img");
    img.src = url; img.alt = image.name;
    link.append(img);
    const caption = document.createElement("figcaption");
    caption.textContent = image.name;
    figure.append(link, caption);
    return figure;
}

/**
 * v0.8.19.137 (ML136-02): the pictures of a window's messages let go (their Blob URLs revoked) when the window is cleared or
 * removed; a picture already opened in a tab stays there.
 */
function forgetPictures(element) {
    for (const link of element.querySelectorAll(".compare-picture a")) URL.revokeObjectURL(link.href);
}

/** The Character's reply: its words (when it has any) and its pictures. */
function replyRow(reply) {
    const row = messageRow("character", reply.text);
    if (!reply.text) row.replaceChildren();
    for (const image of reply.images ?? []) row.append(pictureFigure(image));
    row.append(...comparisonFold(reply)); // v0.8.19.115
    return row;
}
/** v0.8.19.115: the inner talk that came with the reply, folded, only while Heaven's Door's setting says so. */
function comparisonFold(reply) { return reply.deliberation && state.showDeliberation ? [deliberationFold(t, { given: reply.deliberation })] : []; }

/**
 * v0.8.19.150 (from the editor the page said the Character slept): a Character that sleeps (or is still waking) is waited
 * for: asked again every few seconds, the page goes on by itself once it is awake (until 0.8.19.149 it had to be opened again).
 */
export const AWAKE_CHECK_MS = 3000;
/**
 * v0.8.19.164: the next check waits while the page is hidden (a phone's battery).
 * v0.8.19.165: by waiting for the page to be shown, not by a timer every 3 s while hidden.
 */
async function nextAwakeCheck() {
    await new Promise((resolve) => setTimeout(resolve, AWAKE_CHECK_MS));
    if (globalThis.document?.hidden) await pageShown();
}
/** When the page is shown again (visibilitychange). */
function pageShown() {
    return new Promise((resolve) => {
        const shown = () => { if (document.hidden) return; document.removeEventListener("visibilitychange", shown); resolve(); };
        document.addEventListener("visibilitychange", shown);
    });
}
async function untilAwake() {
    for (;;) {
        await nextAwakeCheck();
        const info = await request("/api/info").catch(() => null);
        if ((info?.independentCharacters?.instances ?? []).some((item) => item.instanceId === characterId && item.connected)) return;
    }
}
/** v0.8.19.125: "None" (no AI model: the window keeps the USER's words only), the first of a window's pull-down. */
function noneOption() { const option = document.createElement("option"); option.value = ""; option.textContent = t("compare.none"); return option; }
function modelSelect(pane) {
    const select = pane.element.querySelector(".compare-model");
    select.append(noneOption());
    for (const model of state.models) {
        const option = document.createElement("option"); option.value = model.id; option.textContent = modelChoiceLabel(model, editorT) + unknownPrice(model, editorT); select.append(option);
    }
    select.value = pane.model;
    followModelIcons(select, providerFrom(() => state.models)); // v0.8.19.150: the model's picture, else its company's
    select.addEventListener("change", () => {
        pane.model = select.value;
        pane.element.querySelector(".compare-messages").append(messageRow("info", t("compare.switched", { model: select.selectedOptions[0]?.textContent ?? select.value })));
    });
}

/** v0.8.19.153: the window's image model: "The AI model's own" first, then the image models the Character can call. */
function imageModelSelect(pane) {
    const select = pane.element.querySelector(".compare-image-model");
    select.setAttribute("aria-label", t("compare.imageModel"));
    const own = document.createElement("option"); own.value = ""; own.textContent = t("compare.imageOwn"); select.append(own);
    for (const model of state.imageModels) {
        const option = document.createElement("option"); option.value = model.id; option.textContent = t("compare.imageOption", { model: modelChoiceLabel(model, editorT) }); select.append(option);
    }
    select.value = pane.imageModel;
    select.hidden = !state.imageModels.length;
    select.addEventListener("change", () => {
        pane.imageModel = select.value;
        pane.element.querySelector(".compare-messages").append(messageRow("info", t("compare.switched", { model: select.selectedOptions[0]?.textContent ?? select.value })));
    });
}

function newPane(model) {
    const element = $("#compare-pane").content.firstElementChild.cloneNode(true);
    const pane = { element, model, imageModel: "", history: [] };
    modelSelect(pane);
    imageModelSelect(pane); // v0.8.19.153
    return pane;
}

/** The windows: kept as they are when the number changes (their conversation and AI model), new ones start with the conversation so far. */
function layoutPanes(count) {
    const models = initialModels(state.models, state.character.ownModel, count);
    while (state.panes.length < count) {
        const pane = newPane(models[state.panes.length]);
        pane.history = state.panes[0] ? state.panes[0].history.filter((item) => item.from === "user").map((item) => ({ ...item })) : [];
        for (const item of pane.history) pane.element.querySelector(".compare-messages").append(messageRow("user", item.text));
        state.panes.push(pane);
    }
    state.panes.slice(count).forEach((pane) => forgetPictures(pane.element)); // v0.8.19.137
    state.panes.length = count;
    $(".compare-note").textContent = t(noteKeyFor(count)); // v0.8.19.125
    const grid = $("#compare-grid");
    grid.dataset.panes = String(count);
    grid.replaceChildren(...state.panes.map((pane) => pane.element));
    if (!state.panes[0].element.querySelector(".compare-composer")) state.panes[0].element.append(composer());
}

function composer() {
    const form = $("#compare-composer").content.firstElementChild.cloneNode(true);
    form.querySelector(".compare-input").placeholder = t("compare.placeholder");
    form.querySelector(".compare-send").textContent = t("compare.send");
    form.addEventListener("submit", (event) => { event.preventDefault(); void send(form.querySelector(".compare-input")); });
    return form;
}

/** v0.8.19.108: the pictures of a reply in the conversation sent back: their ids only (the Character keeps the bytes for this page). */
function imageIdsOf(reply) {
    const images = (reply.images ?? []).map((image) => ({ id: image.id, name: image.name }));
    return images.length ? { images } : {};
}

/** One window's reply to its conversation (the USER's message is already in it). */
async function answer(pane) {
    const messages = pane.element.querySelector(".compare-messages");
    const waiting = messageRow("info", t("compare.thinking"));
    messages.append(waiting);
    const started = Date.now();
    try {
        const reply = await request(`/api/admin/characters/${encodeURIComponent(characterId)}/trial-reply`, { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chatId: state.chatId, model: pane.model, imageModel: pane.imageModel, session: state.session, user: state.user, messages: pane.history }) }); // v0.8.19.153: imageModel
        pane.history.push({ from: "character", text: reply.text, at: new Date().toISOString(), ...imageIdsOf(reply) });
        waiting.replaceWith(replyRow(reply), messageRow("info", t("compare.seconds", { seconds: ((Date.now() - started) / 1000).toFixed(1) })));
    } catch (error) {
        waiting.replaceWith(messageRow("error", t("compare.failed", { message: error.message })));
    }
    messages.scrollTop = messages.scrollHeight;
}

/** v0.8.19.125: the note says left side with 2 windows (the input is at the bottom left), top left with 4 or 8. */
function noteKeyFor(count) { return count === 2 ? "compare.noteTwo" : "compare.note"; }
/** v0.8.19.125: a window answers when it has an AI model ("None": the USER's words only). */
function answering(pane) { return pane.model !== ""; }
async function send(input) {
    const text = input.value.trim();
    if (!text || state.busy) return;
    state.busy = true; input.disabled = true;
    const at = new Date().toISOString();
    for (const pane of state.panes) {
        pane.history.push({ from: "user", text, at });
        pane.element.querySelector(".compare-messages").append(messageRow("user", text));
    }
    input.value = "";
    await Promise.all(state.panes.filter(answering).map(answer)); // v0.8.19.125: a window with "None" calls no AI model
    state.busy = false; input.disabled = false; input.focus();
}

function clearAll() {
    if (state.busy) return;
    for (const pane of state.panes) { pane.history = []; forgetPictures(pane.element); pane.element.querySelector(".compare-messages").replaceChildren(); }
}

/** v0.8.19.153: the image models the Character can call (none when the answer has no list). */
function imageModelsOf(options) { return Array.isArray(options.imageModels) ? options.imageModels : []; }

/** 0.9 (T54): the USER of the chat screen and its own chat with the Character; null when either is not there. */
async function userChat(info) {
    const user = (info.users ?? []).find((item) => item.id === info.activeUserId);
    const chat = (await request("/api/chats")).find((item) => item.kind === "individual" && (item.participantIds ?? []).includes(characterId));
    return user && chat ? { user, chat } : null;
}

/** The Character, the USER's chat with it, and the AI models it can use; null (and why, said on the page) when it cannot be compared. */
async function loadCharacter() {
    const info = await request("/api/info");
    const instance = (info.independentCharacters?.instances ?? []).find((item) => item.instanceId === characterId);
    if (!instance) { showStatus(t("compare.unknown")); return null; }
    state.showDeliberation = instance.showInnerTalk === true; // v0.8.19.115; v0.8.19.122: the Character's own setting
    const name = instance.characterName || characterId;
    $("#compare-title").textContent = t("compare.title", { name });
    document.title = t("compare.title", { name });
    // a Character that sleeps is not woken here; v0.8.19.150: the page waits until it is awake
    if (!instance.connected) { showStatus(t("compare.sleeping", { name })); await untilAwake(); showStatus(""); }
    const found = await userChat(info);
    if (!found) { showStatus(t("compare.noChat", { name })); return null; }
    const { user, chat } = found;
    const options = await request(`/api/admin/characters/${encodeURIComponent(characterId)}/models`);
    state.models = (options.models ?? []).filter((model) => model.registered !== false);
    state.imageModels = imageModelsOf(options); // v0.8.19.153
    if (!state.models.length) { showStatus(t("compare.noModels")); return null; }
    state.chatId = chat.id; state.user = { id: user.id, name: user.name || user.id };
    return { name, ownModel: instance.model?.id ?? options.defaultModelId ?? "" };
}

/**
 * v0.8.19.110 (this page was English while [UI language] was Auto): the language of the setting as the chat screen takes
 * it (app.js settingLocale): "Auto" is the browser's own list of languages, told to Akane Chat when it took another one from
 * the request (until 0.8.19.109 this page showed the request's language and, asking, made it the one of "Auto").
 */
async function pageLocale() {
    const state = await request("/api/ui/locale").catch(() => ({ locale: "auto" }));
    return i18n.uiLocaleOfSetting(state, (code) => request("/api/ui/locale/auto", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locale: code }) }));
}

function applyI18n() {
    for (const element of document.querySelectorAll("[data-i18n]")) element.textContent = t(element.dataset.i18n);
}

async function start() {
    sayServerGone(t); // T158
    await i18n.load(await pageLocale());
    applyI18n();
    followOverlayHost(); // v0.8.19.157
    void loadUserIcons(); // v0.8.19.150
    state.character = await loadCharacter();
    if (!state.character) { $("#compare-panes").disabled = true; $("#compare-clear").disabled = true; return; }
    const count = panesForScreen(screen.width, devicePixelRatio);
    $("#compare-panes").value = String(count);
    $("#compare-panes").addEventListener("change", () => { if (!state.busy) layoutPanes(Number($("#compare-panes").value)); else $("#compare-panes").value = String(state.panes.length); });
    $("#compare-clear").addEventListener("click", clearAll);
    layoutPanes(count);
}

if (typeof document !== "undefined" && document.querySelector("#compare-grid")) void start().catch((error) => showStatus(error.message));
