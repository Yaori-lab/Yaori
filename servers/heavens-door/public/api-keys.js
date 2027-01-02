import { KEY_COMPANIES } from "./key-company.js";
import { byName, companyAt, companyName, keyEntry, putKey, wayButton } from "./key-entry.js"; // T350: the field for a key, as on the first screen
import { companyIconUrl, iconElement, loadUserIcons, onUserIconsChange, userIconButton } from "./user-icons.js"; // v0.8.19.121: the user's own pictures of the companies
import { installRouterSettings } from "./router-settings.js"; // v0.8.19.219: the row "OpenAI-compatible router"
import { errorWords, failedAnswer, ownWords } from "./said-words.js"; // v0.8.22.75: the reasons in the reader's language

/**
 * [API keys / local LLM settings] (T350: as the first screen, no pull-down): one field for a key of any company (key-entry.js), the
 * companies whose key is set and the OpenAI-compatible routers (a row each: its picture, the Characters that lack the key, a router's
 * [Edit], [Icon picture], [Remove]), and a button for the AI of this device (its own window). A new router is the last of the companies
 * to choose from.
 * Akane Chat saves the key in IC-Source's .env (Characters created later get it), hands it to every running
 * Character (which writes it into its own .env) and writes it into the own .env of every registered Character that is
 * not running; the key value is never read back into the page. The status covers every Character (a stopped one's
 * from its .env, booleans only); "partial" lists the Characters that lack the key under the company's name.
 *
 * First run: while no API key is configured anywhere (IC-Source's .env has none and no running Character reports one),
 * the menu opens in a setup state (when Heaven's Door's first page cannot be opened) where what SETUP_LOCKED names cannot be used:
 * the API keys, [Copy from SillyTavern / RisuAI] (D4C), Settings, the update and power can. It ends as soon as a key is saved (here, or by D4C: Akane Chat then sends api-keys-updated). When the status cannot be read (request failed, IC-Source not found, or a registered
 * Character is not running so its keys are unknown), the page is never locked.
 */

/** v0.8.15.163: a key that is not an AI model's (the Web search): it alone does not end the first-run setup. */
const NOT_AI_SLOTS = new Set(["brave_search"]);

async function requestJson(url, options = {}) {
    const response = await fetch(url, options);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw failedAnswer(response, body); // v0.8.22.41: with why a key was refused; v0.8.22.75: and what Akane Chat said, by name
    return body;
}

// The migration from SillyTavern (D4C) stays usable: it can bring the API keys along.
// v0.8.15.156 (JD155-01 of the document review of v0.8.15.155): Settings stays usable too, so that a PC with only a local
// LLM can leave the setup: its URL is entered in "Default AI model" there ([Detailed settings]); until 155 Settings was locked, and
// without an API key there was no way in.
const SETUP_LOCKED = ["#main-menu-toggle", "#user-select-field", "#main-menu [data-service]:not([data-service='d4c'])", "#llm-activity-mode", "#character-select-field", "#talk-list-screen > .split-status", "#talk-list", "#app-version", "#chat-screen"];

/** Whether the first-run setup is needed: the status was read, IC-Source's .env is known and nothing has a key. */
export function needsApiKeySetup(status) {
    const source = status?.source?.apiKeyStatus;
    if (!source || typeof source !== "object") return false;
    if (status.source.localModels === true) return false; // v0.8.15.152: a local LLM with its URL needs no API key
    const characters = Array.isArray(status.characters) ? status.characters : [];
    if (characters.some((item) => !item.running || !item.apiKeyStatus)) return false;
    const hasKey = (record) => Object.entries(record ?? {}).some(([slot, configured]) => configured && !NOT_AI_SLOTS.has(slot));
    return !hasKey(source) && !characters.some((item) => hasKey(item.apiKeyStatus));
}

/** The state of one slot and the names of the Characters that lack the key (only for "partial"). */
export function apiKeySlotState(characters, source, slot) {
    const known = (characters ?? []).filter((item) => item.apiKeyStatus);
    if (!known.length) return { state: source?.[slot] ? "configured" : "notConfigured", missing: [] };
    const missing = known.filter((item) => !item.apiKeyStatus[slot]);
    if (!missing.length) return { state: "configured", missing: [] };
    return missing.length === known.length ? { state: "notConfigured", missing: [] } : { state: "partial", missing: missing.map((item) => item.name) };
}

// v0.8.19.6 (Settings moves to Heaven's Door: this file is the same in Akane Chat and in Heaven's Door's Settings page): `request`
// reads and writes the keys (Heaven's Door's page passes one that reaches Akane Chat), `menu: false` is a page without Akane
// Chat's menu (no first-run state there, nothing moved between the menu and Settings).
export function installApiKeys({ t, locale = () => globalThis.document?.documentElement?.lang || "en", openLocalServers = () => {}, request = requestJson, menu = true }) {
    const $ = (selector) => document.querySelector(selector);
    const result = $("#api-key-result");
    const dialog = $("#api-key-dialog"), form = $("#api-key-form"), value = $("#api-key-value");
    const dialogProvider = $("#api-key-dialog-provider"), message = $("#api-key-dialog-message"), save = $("#api-key-save");
    let characters = [], source = null, setup = false, configured = false;
    let locals = null, routers = null; // the local LLMs and the routers saved (null: not known)
    let unread = []; // [what could not be read, why]: said among the rows, so that a key that is set does not seem to be gone
    let dialogSlot = "", openings = 0; // the slot of the key dialog, and how many times it was opened (send)
    const label = (slot) => companyName(t, slot);
    const names = (list) => { try { return new Intl.ListFormat(locale(), { type: "conjunction" }).format(list); } catch { return list.join(", "); } };
    // v0.8.19.219: an OpenAI-compatible router has a window of its own (its URL, its key, the models to use); what it saved is said
    // here, and the page's AI model pull-downs are told (yaori-router-saved); the field for a key loses only the key that was saved there
    const router = installRouterSettings({ t, request, failureText: (error) => failureText("router", error), onDone: (text, savedKey = "") => { if (savedKey && entry.input.value.trim() === savedKey) entry.input.value = ""; showResult(text); void refresh(); window.dispatchEvent(new CustomEvent("yaori-router-saved")); } });
    const openRouter = (key) => { showResult(""); void router.open({ key }); }, openLocal = () => { showResult(""); openLocalServers(); };

    // T350: the field of the first screen, the rows of the keys that are set, and the local AI's button
    const entry = keyEntry({ t, id: "api-key-field", label: "apiKey.value", hint: "characterEditor.apiKey.entry.hint", request, openRouter, locale,
        withLocal: () => locals?.length !== 0 && [t("apiKey.localGroup"), openLocal], onSaved: (slot, body) => saved(slot, false, body), onBusy: (on) => { if (on) showResult(""); } });
    const rows = document.createElement("div"); rows.className = "api-key-rows";
    const localWay = wayButton(t, "api-key-local", "characterEditor.apiKey.entry.local");
    const ways = document.createElement("div"); ways.className = "first-start-others"; ways.append(localWay.button);
    $("#api-key-entry").append(entry.form, entry.note, rows, ways);
    localWay.button.addEventListener("click", openLocal);
    void loadUserIcons();
    onUserIconsChange(render, rows);

    /** The Characters without the key of `slot` (every one, when only the template for new Characters has it). */
    function lacking(slot) {
        const { state, missing } = apiKeySlotState(characters, source, slot);
        return state === "notConfigured" && source?.[slot] ? characters.filter((item) => item.apiKeyStatus).map((item) => item.name) : missing;
    }
    function smallButton(words, act, kind = "") {
        const button = document.createElement("button");
        button.type = "button"; button.className = `small-button${kind}`; button.textContent = words;
        button.addEventListener("click", () => { void act(button); });
        return button;
    }
    /** A company whose key is set, or a router: its picture and name (the Characters that lack the key under it), its own buttons, [Icon picture], [Remove]. */
    function keyRow(slot, name, { remove = (button) => removeKey(slot, button), buttons = [], without = "" } = {}) {
        const row = document.createElement("div"), text = document.createElement("span"), missingLine = document.createElement("span");
        const missing = lacking(slot);
        row.className = "key-set-row"; row.dataset.slot = slot;
        text.className = "api-key-name"; text.textContent = name;
        missingLine.className = "api-key-missing"; missingLine.textContent = missing.length ? t("apiKey.missing", { names: names(missing) }) : without; missingLine.hidden = !missingLine.textContent;
        text.append(missingLine);
        // v0.8.19.126: the picture is the company's (a Sakana contract's own), shown for its key and for its AI models without their own
        row.append(iconElement(companyIconUrl(slot), name), text, ...buttons, userIconButton({ t, target: () => ({ kind: "provider", key: slot, name }) }).element, smallButton(t("common.delete"), remove, " danger"));
        return row;
    }
    /** A router: named by its company when it is at the address of one (key-company.js), else by its URL; [Edit] opens its window. */
    function routerRow(one, name = one.url) {
        const edit = smallButton(t("apiKey.router.edit"), () => { showResult(""); return router.open({ slot: one.slot }); });
        return keyRow(one.slot, name, { buttons: [edit], without: one.keySet ? "" : t("apiKey.notConfigured"), remove: (button) => removeRouter(one, button) });
    }
    function render() {
        const set = KEY_COMPANIES.filter((slot) => source?.[slot] || apiKeySlotState(characters, source, slot).state !== "notConfigured");
        const title = document.createElement("span"); title.className = "first-start-small"; title.textContent = t("apiKey.configured");
        const known = [], others = []; // the routers that are a company's are among the companies, by name
        for (const one of routers ?? []) (companyAt(one.url) ? known : others).push(one);
        const named = byName([...set.map((slot) => [slot, companyName(t, slot)]), ...known.map((one) => [one, companyAt(one.url)])], locale());
        const all = [...named.map(([of, name]) => (of.slot ? routerRow(of, name) : keyRow(of, name))), ...others.map((one) => routerRow(one))];
        for (const [what, why] of unread) { const line = document.createElement("p"); line.className = "api-key-missing"; line.textContent = `${t(what)}: ${errorWords(t, why)}`; all.push(line); }
        rows.replaceChildren(...(all.length ? [title, ...all] : []));
        rows.hidden = !all.length;
        localWay.button.hidden = locals?.length === 0;
        localWay.line.textContent = locals ? t(locals.some((item) => item.registered === true) ? "apiKey.configured" : "apiKey.notConfigured") : "";
    }
    /** Enter or leave the first-run setup state (menu open, what SETUP_LOCKED names inert). */
    function setSetup(active) {
        setup = active;
        if (!menu) return;
        document.body.classList.toggle("api-key-setup", active);
        $("#api-key-setup-prompt").hidden = !active;
        for (const selector of SETUP_LOCKED) for (const element of document.querySelectorAll(selector)) element.inert = active;
        if (active) { configured = false; place(); $("#main-menu").hidden = false; $("#main-menu-toggle").setAttribute("aria-expanded", "true"); }
    }
    /**
     * v0.8.13.19: until a key is set the API key picker is in the menu (a new user finds it first, right under the
     * language); once one is set it moves to Settings, where it is changed now and then. It moves only when the menu
     * or Settings is opened, never under the user's hand.
     */
    function place() {
        if (!menu) return;
        const block = $(".menu-api-key"), slot = $("#api-key-settings-slot");
        if (configured && block.parentElement !== slot) slot.append(block);
        if (!configured && block.parentElement === slot) $("#main-menu").insertBefore(block, $("#user-select-field"));
        const section = $("#api-key-section"); if (section) section.hidden = !configured; // v0.8.19.9: Akane Chat has no Settings screen (its slot is a hidden holder)
    }
    function showResult(text, error = false) { result.textContent = text; result.hidden = !text; result.classList.toggle("error", error); }
    /** What is set: the local LLMs of IC-Source, the routers and the keys; what could not be read is null, with why (`unread`). */
    async function readAll() {
        const read = (url) => request(url).then((body) => ({ body }), (why) => ({ body: null, why }));
        const [local, router, keys] = await Promise.all(["/api/admin/local-llms", "/api/admin/router", "/api/admin/api-keys"].map(read));
        const noKeys = keys.why ?? (keys.body.source?.error ? new Error(keys.body.source.error) : null); // IC-Source itself was not found
        return { status: keys.body, locals: local.body?.models ?? null, routers: router.body?.routers ?? null,
            unread: [["apiKey.value", noKeys], ["characterEditor.apiKey.providers.router", router.why]].filter(([, why]) => why) };
    }
    /** Shows what was read; returns the status of the keys (null: it could not be read). Leaves the setup state once a key exists. */
    function show({ status, ...read }) {
        ({ locals, routers, unread } = read);
        characters = status?.characters ?? []; source = status?.source?.apiKeyStatus ?? null;
        if (status) configured = !needsApiKeySetup(status);
        render();
        if (setup && !needsApiKeySetup(status)) setSetup(false);
        return status;
    }
    let newest = null;
    /** Reads what is set again. Of several readings under way (a save during one that waits for a Character) only the one begun last is shown, and each returns what that one read. */
    function refresh() {
        const mine = readAll().then((read) => (newest === mine ? show(read) : newest));
        newest = mine;
        return mine;
    }
    /**
     * T346: whether a key or a local AI of IC-Source alone says that something is set (no Character is asked: right after a start they
     * answer late). Then the keys have their place in Settings, as after the whole reading (refresh).
     */
    async function setInSource() {
        const status = await request("/api/admin/api-keys?of=source").catch(() => null);
        if (!status || needsApiKeySetup(status)) return false;
        configured = true;
        return true;
    }
    /** First run: open the menu in the setup state when no key is configured anywhere. */
    async function checkSetup() {
        const status = await refresh();
        if (needsApiKeySetup(status)) setSetup(true);
    }
    function summary(slot, cleared, body) {
        const list = body.characters ?? [];
        const applied = list.filter((item) => item.applied), failed = list.filter((item) => !item.applied);
        const reason = (item) => item.noEnv ? t("apiKey.noEnv") : item.error;
        const lines = [t(cleared ? "apiKey.clearedSource" : "apiKey.savedSource", { vendor: label(slot) })];
        if (applied.length) lines.push(t(cleared ? "apiKey.clearedFrom" : "apiKey.savedTo", { vendor: label(slot), names: names(applied.map((item) => item.name)) }));
        if (failed.length) lines.push(t(cleared ? "apiKey.notCleared" : "apiKey.notSaved", { names: names(failed.map((item) => `${item.name}${reason(item) ? ` (${reason(item)})` : ""}`)) }));
        return { text: lines.join(" "), error: failed.length > 0 };
    }
    async function saved(slot, cleared, body) {
        const outcome = summary(slot, cleared, body);
        showResult(outcome.text, outcome.error);
        await refresh();
    }
    /** The key typed into the dialog, saved. An answer that comes after the dialog was closed is said on the page, and leaves a dialog opened again as it is. */
    async function send(key) {
        const slot = dialogSlot, opening = openings, stays = () => dialog.open && opening === openings;
        message.hidden = true;
        save.disabled = true;
        let body = null;
        try { body = await putKey(request, slot, key); }
        catch (error) {
            if (stays()) { message.textContent = failureText(slot, error); message.hidden = false; }
            else showResult(failureText(slot, error), true);
        } finally { save.disabled = false; }
        if (!body) return;
        if (stays()) { value.value = ""; dialog.close(); }
        await saved(slot, !key, body);
    }
    /**
     * v0.8.22.41: why a key was not saved. A key its AI service refused, whose service gave no answer, or (v0.8.22.42) that
     * could not be checked (Akane Chat checks it before it saves it: `refused`, of the kind "refused", "unreachable" or
     * "unchecked"), is said in the reader's language with the service's own words; anything else as the server said it.
     */
    function failureText(slot, error) {
        const refused = error.refused;
        if (!refused) return errorWords(t, error); // v0.8.22.75: by its name, in the reader's language
        // T329: a service that gave no answer: where the request stopped (the name, the connection, TLS, the answer), then the system's code
        const stopped = refused.stoppedAt ? `${t(`apiKey.stoppedAt.${refused.stoppedAt}`)} (${refused.message})` : null;
        return t(`apiKey.${refused.kind}`, { vendor: label(slot), status: refused.status, message: stopped ?? (refused.said ? ownWords(t, refused.said) : refused.message) });
    }
    /** v0.8.19.129 ([Remove] in the row of a key): the key, everywhere */
    async function removeKey(slot, remove) {
        if (!confirm(t("apiKey.clearConfirm", { vendor: label(slot) }))) return;
        showResult("");
        remove.disabled = true;
        try { await saved(slot, true, await putKey(request, slot, "")); }
        catch (error) { showResult(errorWords(t, error), true); await refresh(); } // v0.8.22.75: by its name, in the reader's language
    }

    /** [Remove] in the row of a router: its models and its key, everywhere (router-settings.js says it: onDone). */
    async function removeRouter(one, button) {
        showResult("");
        button.disabled = true;
        try { await router.remove(one); }
        catch (error) { showResult(t("apiKey.router.notRemoved", { error: failureText("router", error) }), true); }
        finally { button.disabled = false; }
    }

    /** The dialog of a key that is not an AI model's: the Brave Search key (a local LLM's Web search), from the AI model's [Detailed settings] and the local servers' window. */
    function openKeyDialog(slot) {
        dialogSlot = slot; openings += 1;
        dialogProvider.textContent = label(slot);
        value.value = ""; message.hidden = true;
        dialog.showModal();
        queueMicrotask(() => value.focus());
    }
    window.addEventListener("yaori-open-api-key", (event) => { const slot = event.detail?.slot; if (NOT_AI_SLOTS.has(slot)) openKeyDialog(slot); });
    form.addEventListener("submit", (event) => {
        event.preventDefault();
        const key = value.value.trim();
        if (!key) { message.textContent = t("apiKey.empty"); message.hidden = false; return; }
        void send(key);
    });
    dialog.addEventListener("close", () => { value.value = ""; });
    if (menu) $("#main-menu-toggle").addEventListener("click", () => { if (!$("#main-menu").hidden) { showResult(""); place(); void refresh(); } });
    return { refresh, setInSource, render, checkSetup, place, openRouter, focus: () => { entry.form.scrollIntoView({ block: "center" }); entry.input.focus({ preventScroll: true }); }, inSetup: () => setup };
}
