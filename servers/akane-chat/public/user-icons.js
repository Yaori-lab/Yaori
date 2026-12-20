// v0.8.19.121: pictures of the user's own choosing for the API keys' rows, the AI models, the companies
// (an AI model's provider: shown for its keys and models without their own) and the image partners. The product ships no other
// company's logo and fetches none. Without a picture nothing changes: a pull-down stays the plain <select> it was, and is drawn
// with icons (icon-select.js) only once one of its rows has a picture (its own or its company's); an image partner without
// one keeps the product's own /icons/image-partner-*.svg.
// v0.8.19.126: an API key's row has no picture of its own: its icon is its company's brand icon.
//
// Akane Chat keeps the pictures, once, beside the originals of what they picture (user-icons.ts; v0.8.19.123): GET
// /api/admin/user-icons, PUT and DELETE /api/admin/user-icons/{kind}/{key as hexadecimal UTF-8}, the picture at
// /user-icons/{kind}-{hex}.png. Heaven's Door's pages reach them through its /api/chat (setUserIconBase). A chosen file is made a small square here (USER_ICON_SIZE, the middle of the picture) before it
// is sent; its name is not sent. This file is the same in Akane Chat and Heaven's Door.
// icon-select.js is loaded only when a pull-down first has a picture (the pages' scripts are also read by the tests, without a page).

import { routerSlotOfModel } from "./router-slots.js"; // v0.8.22.61: a router's model shows its own router's picture

export const USER_ICON_SIZE = 96;
/** The pictures a user may choose: a PNG of any size (v0.8.22.110.1, T87; it was 20 MiB), made a square of USER_ICON_SIZE before it is sent. */
const EMPTY = () => ({ model: {}, provider: {}, imagePartner: {} }); // v0.8.19.126: a key's row shows its company's
/** The company of an API key's row. v0.8.19.149: Sakana's two contracts each have their own picture (one company before). */
const SLOT_PROVIDER = { brave_search: "brave" };
/** v0.8.19.149: a Sakana AI model's picture is its contract's, by the key it uses. */
const CONTRACT_OF_KEY = { NAMAZU_API_KEY: "sakana_payg", SAKANA_API_KEY: "sakana_subscription" };
/** v0.8.19.149: a contract without its own picture shows the one set for Sakana before (no migration). */
const COMPANY_BEFORE = { sakana_payg: "sakana", sakana_subscription: "sakana" };

let icons = EMPTY(), loading = null, base = "";
/** v0.8.19.123: where Akane Chat's API is from this page ("" in Akane Chat, "/api/chat" in Heaven's Door). Before anything is read. */
export function setUserIconBase(value) { base = value; }
/**
 * v0.8.19.164 (ML136-01 of the memory review): who is told of a change, with the element it draws (`owner`). A listener whose element
 * left the page is forgotten at the next registration or change (a compare pane, a details form, a button drawn again). One whose
 * element was never on the page is kept a minute (it may be about to be added).
 */
const listeners = new Map();
const UNSEEN_KEEP_MS = 60_000;
function stillWanted(entry, now) {
    if (!entry.owner) return true;
    if (entry.owner.isConnected) { entry.seen = true; return true; }
    return !entry.seen && now - entry.since < UNSEEN_KEEP_MS;
}
function forgetGone() {
    const now = Date.now();
    for (const [listener, entry] of listeners) if (!stillWanted(entry, now)) listeners.delete(listener);
}

const hex = (text) => [...new TextEncoder().encode(String(text))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
export function userIconFileName(kind, key) { return `${kind}-${hex(key)}.png`; }
export function slotProvider(slot) { return SLOT_PROVIDER[slot] ?? slot; }
/** A page to draw in (not a test's stand-in without one). */
function onPage() { return typeof document !== "undefined" && typeof document.createElement === "function" && typeof MutationObserver === "function"; }

function setIcons(value) {
    icons = { ...EMPTY(), ...(value && typeof value === "object" ? value : {}) };
    forgetGone();
    for (const listener of [...listeners.keys()]) listener();
    return icons;
}
async function readIcons() {
    try {
        const response = await fetch(`${base}/api/admin/user-icons`);
        return setIcons(response.ok ? (await response.json()).icons : null);
    } catch { return setIcons(null); }
}
/** Reads the list of pictures (once, or again with `again`). */
export function loadUserIcons(again = false) {
    if (again || !loading) loading = readIcons();
    return loading;
}
/** Called whenever the list changes, while `owner` (the element it draws; none: always) is on the page. */
export function onUserIconsChange(listener, owner) { forgetGone(); listeners.set(listener, { owner, since: Date.now(), seen: false }); }
/** v0.8.19.164: how many are told of a change (the memory test). */
export function userIconListenerCount() { forgetGone(); return listeners.size; }

function ownUrl(kind, key) {
    const revision = icons[kind]?.[key];
    return revision ? `${base}/user-icons/${userIconFileName(kind, key)}?v=${encodeURIComponent(revision)}` : "";
}
/** v0.8.19.149: a company's (or a Sakana contract's) picture, else the one set for its company before. */
export function companyIconUrl(company) {
    return ownUrl("provider", company) || ownUrl("provider", COMPANY_BEFORE[company] ?? "");
}
/** The picture of a row: its own, else its company's ("" when neither). */
export function userIconUrl(kind, key, provider = "") {
    return ownUrl(kind, key) || (provider ? companyIconUrl(provider) : "");
}

/** A picture with the first letter of the name under it (as the users' and the Characters' pictures). */
export function iconElement(src, name) {
    const avatar = document.createElement("div"); avatar.className = "avatar";
    const fallback = document.createElement("span"); fallback.className = "avatar-fallback"; fallback.textContent = [...String(name || "?")].slice(0, 1).join("") || "?";
    const img = document.createElement("img"); img.className = "avatar-image"; img.src = src; img.alt = "";
    img.addEventListener("load", () => avatar.classList.add("has-image"));
    img.addEventListener("error", () => img.remove());
    avatar.append(fallback, img);
    return avatar;
}

/**
 * A pull-down whose rows may have pictures: `urlOf(option)` gives a row's picture ("" for none). It stays a plain <select> until
 * a row has one; from then on it is drawn with icons (`fallback(option)`: the icon of a row without a picture, or null).
 */
export function followUserIcons(select, urlOf, fallback = () => null) {
    if (!select || !onPage()) return;
    void loadUserIcons();
    let handle = null, installing = false;
    const icon = (option) => { const src = option.value ? urlOf(option) : ""; return src ? iconElement(src, option.textContent) : fallback(option); };
    const check = () => {
        if (handle) { handle.render(); return; }
        if (installing || ![...select.options].some((option) => option.value && urlOf(option))) return;
        installing = true;
        void import("./icon-select.js").then(({ installIconSelect }) => { handle = installIconSelect(select, icon); });
    };
    onUserIconsChange(check, select);
    new MutationObserver(check).observe(select, { childList: true });
    check();
}

/** The middle square of a chosen PNG, USER_ICON_SIZE a side (smaller pictures are not made larger), as a PNG Blob. */
export async function shrinkUserIcon(file) {
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height), size = Math.min(USER_ICON_SIZE, side);
    const canvas = document.createElement("canvas"); canvas.width = size; canvas.height = size;
    canvas.getContext("2d").drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
    bitmap.close?.();
    return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made."))), "image/png"));
}

/** A reason a file cannot be a picture ("" when it can). */
export function userIconFileProblem(file, t) {
    if (!(file.type === "image/png" || /\.png$/iu.test(file.name))) return t("userIcons.notPng");
    return "";
}

async function send(method, kind, key, body) {
    const response = await fetch(`${base}/api/admin/user-icons/${encodeURIComponent(kind)}/${hex(key)}`, { method, ...(body ? { headers: { "Content-Type": "image/png" }, body } : {}) });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(answer.error || `HTTP ${response.status}`);
    await loadUserIcons(true);
    return answer;
}
export async function putUserIcon(kind, key, file) { return send("PUT", kind, key, await shrinkUserIcon(file)); }
export async function deleteUserIcon(kind, key) { return send("DELETE", kind, key, null); }

/**
 * One row to choose, change or remove a picture: `target()` → { kind, key, name } (or null: the row is hidden), read each time
 * the row is drawn (a dialog shared by several rows: call `render()` when it opens). `label(target)`: the row's title.
 */
export function userIconPicker({ t, target, label = () => t("userIcons.own") }) {
    const row = document.createElement("div"); row.className = "user-icon-picker";
    const title = document.createElement("span"); title.className = "user-icon-title";
    const preview = document.createElement("span"); preview.className = "user-icon-preview";
    const choose = document.createElement("button"); choose.type = "button"; choose.className = "small-button user-icon-choose";
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "ghost-button user-icon-remove"; remove.textContent = t("userIcons.remove");
    const input = document.createElement("input"); input.type = "file"; input.accept = "image/png,.png"; input.hidden = true;
    const message = document.createElement("p"); message.className = "form-note user-icon-message"; message.hidden = true;
    const note = document.createElement("p"); note.className = "form-note user-icon-note"; note.textContent = t("userIcons.note");
    const controls = document.createElement("span"); controls.className = "user-icon-controls"; controls.append(preview, choose, remove, input);
    row.append(title, controls, message, note);
    const say = (text) => { message.textContent = text; message.hidden = !text; };
    function render() {
        const item = target();
        row.hidden = !item;
        if (!item) return;
        title.textContent = label(item);
        const src = ownUrl(item.kind, item.key);
        preview.replaceChildren(...(src ? [iconElement(src, item.name)] : []));
        preview.hidden = !src; remove.hidden = !src;
        choose.textContent = t(src ? "userIcons.change" : "userIcons.choose");
    }
    async function act(work) {
        const item = target();
        if (!item) return;
        choose.disabled = true; remove.disabled = true; say("");
        try { await work(item); }
        catch (error) { say(t("userIcons.failed", { message: error.message })); }
        finally { choose.disabled = false; remove.disabled = false; render(); }
    }
    choose.addEventListener("click", () => input.click());
    input.addEventListener("change", () => {
        const file = input.files?.[0]; input.value = "";
        if (!file) return;
        const problem = userIconFileProblem(file, t);
        if (problem) { say(problem); return; }
        void act((item) => putUserIcon(item.kind, item.key, file));
    });
    remove.addEventListener("click", () => { void act((item) => deleteUserIcon(item.kind, item.key)); });
    onUserIconsChange(render, row);
    render();
    return { element: row, render };
}

/** A pull-down of AI models: a row's picture is the model's, else its company's (`providerOf(id)`). */
export function followModelIcons(select, providerOf) {
    followUserIcons(select, (option) => userIconUrl("model", option.value, providerOf(option.value) ?? ""));
}
/** v0.8.19.125: the picture of `item` as the elements to show (none: nothing). v0.8.19.156: `url`, the picture it is shown with. */
function iconOf(item) {
    const src = "url" in item ? item.url : ownUrl(item.kind, item.key);
    return src ? [iconElement(src, item.name)] : [];
}
/**
 * v0.8.19.156 (one UI/UX, as [Icon picture]): a button that changes a picture shows that picture before its words
 * ([Avatar image], [Change image]); `src` "" (none yet): its words only.
 */
export function showPictureOnButton(button, src, name, text) {
    button.classList.add("user-icon-button");
    button.replaceChildren(...(src ? [iconElement(src, name)] : []), document.createTextNode(text));
}
/**
 * v0.8.19.125 (one picture, not two; only a button [Icon picture], with no words about it): the button that chooses
 * the picture of `target()` → { kind, key, name } (null: hidden). Its picture, if any, is on the button; nothing else is shown
 * but a failure.
 */
export function userIconButton({ t, target }) {
    const box = document.createElement("span"); box.className = "user-icon-button-box";
    const button = document.createElement("button"); button.type = "button"; button.className = "small-button user-icon-button";
    const input = document.createElement("input"); input.type = "file"; input.accept = "image/png,.png"; input.hidden = true;
    const message = document.createElement("span"); message.className = "form-note user-icon-message"; message.hidden = true;
    box.append(button, input, message);
    const say = (text) => { message.textContent = text; message.hidden = !text; };
    function render() {
        const item = target();
        box.hidden = !item;
        if (item) button.replaceChildren(...iconOf(item), document.createTextNode(t("userIcons.own"))); // v0.8.19.156: iconOf
    }
    button.addEventListener("click", () => input.click());
    input.addEventListener("change", () => {
        const file = input.files?.[0], item = target(); input.value = "";
        if (!file || !item) return;
        const problem = userIconFileProblem(file, t);
        if (problem) { say(problem); return; }
        say(""); button.disabled = true;
        putUserIcon(item.kind, item.key, file).catch((error) => say(t("userIcons.failed", { message: error.message }))).finally(() => { button.disabled = false; render(); });
    });
    onUserIconsChange(render, box);
    render();
    return { element: box, render };
}
/** v0.8.19.125: the [Icon picture] of an AI model's details (at the left of its buttons, the bottom left of the dialog). */
export function modelIconButton(t, details) {
    if (!onPage()) return document.createElement("span");
    void loadUserIcons();
    return userIconButton({ t, target: () => ({ kind: "model", key: details.model, name: details.label, url: shownModelIcon(details) }) }).element; // v0.8.19.156: url
}
/** v0.8.19.156: the picture an AI model is shown with in the pull-downs: its own, else its company's (a Sakana contract's). */
function shownModelIcon(details) { return userIconUrl("model", details.model, companyIn(details.fallbackChoices)(details.model) || details.provider); }
/**
 * [API keys / local LLM settings]: the pull-down's rows with their company's pictures, and in the key dialog (first among the buttons of
 * `button`) the company's [Icon picture] (`slotOf()`: the dialog's row; v0.8.19.126). Returns what draws it again.
 */
/** v0.8.19.201: the keys whose company has no picture to set: the ones no AI model or pull-down row shows (the Web search's key). */
const NO_ICON_SLOTS = new Set(["brave_search"]);
export function hasIcon(slot) { return Boolean(slot) && !NO_ICON_SLOTS.has(slot); }
export function installKeyIcons(t, select, button, slotOf) {
    if (!onPage()) return () => {};
    void loadUserIcons();
    followUserIcons(select, (option) => companyIconUrl(slotProvider(option.value))); // v0.8.19.149: a Sakana contract's own
    const slot = () => slotOf() || null;
    // v0.8.19.126 (an API key's icon is its company's brand icon): the picture is the company's, shown for its keys and
    // for its AI models without their own
    // v0.8.19.201: no [Icon picture] for a key that is not an AI's (Brave Search: its picture is shown nowhere)
    const picture = userIconButton({ t, target: () => (hasIcon(slot()) ? { kind: "provider", key: slotProvider(slot()), name: slotProvider(slot()) } : null) });
    button.closest(".dialog-actions")?.prepend(picture.element);
    return picture.render;
}
/** An AI model's company by its ID, from a list of models (`listOf()`: the page's list now); v0.8.19.149: a Sakana model's contract. */
export function providerFrom(listOf) {
    return (id) => companyOfModel((listOf() ?? []).find((model) => model.id === id));
}
/** v0.8.19.151: an AI model's company by its ID, from a list of models known now (a pull-down made from it). */
export function companyIn(list) {
    return (id) => companyOfModel((list ?? []).find((model) => model.id === id));
}
/** v0.8.19.151: an image or Embedding model's company for its picture: a local one (or a server on a PC) is "local". */
export function localOrProvider(provider) { return ["local", "openai-compatible", "sparse"].includes(provider) ? "local" : provider ?? ""; }
/** v0.8.19.149: the company whose picture an AI model shows: a Sakana model's contract (its key), v0.8.22.61: a router's model its own router, else its provider. */
export function companyOfModel(model) {
    return companyOfKey(model) ?? model?.provider ?? "";
}
/** The company a model's key says: a Sakana contract's, (v0.8.22.61) a router's own router; null for another key. */
function companyOfKey(model) { return CONTRACT_OF_KEY[model?.apiKeyEnv] ?? routerOfModel(model); }
/** v0.8.22.61: an image or Embedding model's company for its picture: a router's its own router, else as localOrProvider. */
export function companyOfEntry(entry) { return routerOfModel(entry) ?? localOrProvider(entry?.provider); }
/** v0.8.22.61 (several routers): the router of a router's model, by its key's name ("router", "router_2" …: the picture set in its router's window); null for another model. */
function routerOfModel(model) { return model?.provider === "router" ? routerSlotOfModel(model.apiKeyEnv) : null; }
