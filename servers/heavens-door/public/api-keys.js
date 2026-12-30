import { installKeyIcons } from "./user-icons.js"; // v0.8.19.121: the user's own pictures of the rows and companies
import { installRouterSettings } from "./router-settings.js"; // v0.8.19.219: the row "OpenAI-compatible router"
import { errorWords, failedAnswer, ownWords } from "./said-words.js"; // v0.8.22.75: the reasons in the reader's language

/**
 * API keys from the main menu, laid out like the monolithic UI: provider + status button → key dialog.
 * Akane Chat saves the key in IC-Source's .env (Characters created later get it), hands it to every running
 * Character (which writes it into its own .env) and writes it into the own .env of every registered Character that is
 * not running; the key value is never read back into the page. The status covers every Character (a stopped one's
 * from its .env, booleans only); "partial" lists the Characters that lack the key under the button.
 *
 * First run: while no API key is configured anywhere (IC-Source's .env has none and no running Character reports one),
 * the menu opens in a setup state where only the language, time zone, API key, "Migrate from SillyTavern" (D4C) and power
 * controls are usable. It ends as soon as a key is saved (here, or by D4C: Akane Chat then sends api-keys-updated). When the status cannot be read (request failed, IC-Source not found, or a registered
 * Character is not running so its keys are unknown), the page is never locked.
 */

const PROVIDER_LABEL_KEYS = {
    anthropic: "characterEditor.apiKey.providers.anthropic", deepseek: "characterEditor.apiKey.providers.deepseek" /* T172 */, google: "characterEditor.apiKey.providers.google",
    meta: "characterEditor.apiKey.providers.meta", mistral: "characterEditor.apiKey.providers.mistral", // T171: Mistral AI
    moonshot: "characterEditor.apiKey.providers.moonshot", // T173: Moonshot AI (Kimi)
    openai: "characterEditor.apiKey.providers.openai",
    sakana_payg: "characterEditor.apiKey.providers.sakanaPayg", sakana_subscription: "characterEditor.apiKey.providers.sakanaSubscription",
    xai: "characterEditor.apiKey.providers.xai",
    brave_search: "characterEditor.apiKey.providers.braveSearch", // v0.8.15.163: a local LLM's Web search
    router: "characterEditor.apiKey.providers.router", // v0.8.19.219: an OpenAI-compatible router (its own window, router-settings.js)
};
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

/** v0.8.18.5 (the pull-downs in alphabetical order): a select's options by their text (the UI language's collation). */
export function sortOptions(select, locale = "en") {
    let collator;
    try { collator = new Intl.Collator(locale, { sensitivity: "base", numeric: true }); } catch { collator = new Intl.Collator("en", { sensitivity: "base", numeric: true }); }
    if (!select?.options || typeof select.append !== "function") return;
    const chosen = select.value;
    select.append(...[...select.options].sort((a, b) => collator.compare(a.textContent.trim(), b.textContent.trim())));
    select.value = chosen;
}

/** The button state for one slot and the names of the Characters that lack the key (only for "partial"). */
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
    const provider = $("#api-key-provider"), button = $("#api-key-button"), result = $("#api-key-result");
    const dialog = $("#api-key-dialog"), form = $("#api-key-form"), value = $("#api-key-value");
    const dialogProvider = $("#api-key-dialog-provider"), message = $("#api-key-dialog-message");
    const save = $("#api-key-save"), remove = $("#api-key-delete"), missingLine = $("#api-key-missing"); // v0.8.19.129: [Remove] beside the row's button
    let characters = [], source = null, setup = false, configured = false;
    // v0.8.18.0: [API keys / local LLM settings]: the local LLMs followed the providers in the pull-down, each
    // with the setup of one local LLM; a finished setup writes the model's server URL (its details' default values;
    // /api/admin/local-llms). The key dialog's slot is its own (dialogSlot), as the Brave Search key
    // is set from the AI model's details (v0.8.18.0: no longer in this pull-down; the event "yaori-open-api-key").
    // v0.8.18.5 (the pull-down of [API keys / local LLM settings] shows Local LLM as one row, in alphabetical order):
    // one row "Local LLM" (set when one of IC-Source's local LLMs has its server URL), the rows in alphabetical order; its button
    // opens the window of servers/local (local-servers.js) instead of one local LLM's setup.
    let locals = [], dialogSlot = "";
    const LOCAL = "local";
    const localOf = (value) => value === LOCAL;
    const label = (slot) => t(PROVIDER_LABEL_KEYS[slot] ?? slot);
    const names = (list) => { try { return new Intl.ListFormat(locale(), { type: "conjunction" }).format(list); } catch { return list.join(", "); } };
    // v0.8.19.121: a picture of the user's own for each row and each company (none: as before)
    function keySlot() { return dialogSlot; }
    const renderKeyIcons = installKeyIcons(t, provider, save, keySlot);
    // v0.8.19.219: the row "OpenAI-compatible router" opens the router's window (its URL, its key, the models to use); what it
    // saved is said under the row, and the page's AI model pull-downs are told (yaori-router-saved)
    const router = installRouterSettings({ t, request, failureText: (error) => failureText("router", error), onDone: (text) => { showResult(text); void refresh(); window.dispatchEvent(new CustomEvent("yaori-router-saved")); } });
    /** v0.8.18.5, v0.8.19.219: the rows whose button opens a window of their own instead of the key dialog. */
    const OPENERS = { [LOCAL]: openLocalServers, router: () => { void router.open(); } };

    function render() {
        const slot = provider.value || "anthropic";
        if (localOf(slot)) {
            const registered = locals.some((item) => item.registered === true);
            button.textContent = t(registered ? "apiKey.configured" : "apiKey.notConfigured");
            button.classList.toggle("active", registered); button.classList.remove("partial");
            missingLine.textContent = ""; missingLine.hidden = true;
            remove.disabled = true; // v0.8.19.129: the local LLMs are removed in their own window
            return;
        }
        const { state, missing } = apiKeySlotState(characters, source, slot);
        button.textContent = t(`apiKey.${state}`);
        button.classList.toggle("active", state === "configured");
        button.classList.toggle("partial", state === "partial");
        missingLine.textContent = missing.length ? t("apiKey.missing", { names: names(missing) }) : "";
        missingLine.hidden = !missing.length;
        remove.disabled = state === "notConfigured"; // v0.8.19.129
    }
    /** Enter or leave the first-run setup state (menu open, everything but language / time zone / API key / power inert). */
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
    /** Reads the status; returns it, or null when it could not be read. Leaves the setup state once a key exists. */
    /** v0.8.18.5: one "Local LLM" row (when IC-Source has local LLMs), and every row in alphabetical order; the choice kept. */
    async function loadLocals() {
        try { locals = (await request("/api/admin/local-llms")).models ?? []; } catch { locals = []; }
        const chosen = provider.value;
        provider.querySelector(`option[value="${LOCAL}"]`)?.remove();
        if (locals.length) { const option = document.createElement("option"); option.value = LOCAL; option.dataset.i18n = "apiKey.localGroup"; option.textContent = t("apiKey.localGroup"); provider.append(option); }
        sortOptions(provider, locale());
        if ([...provider.options].some((option) => option.value === chosen)) provider.value = chosen;
    }
    async function refresh() {
        let status = null;
        await loadLocals();
        try { status = await request("/api/admin/api-keys"); } catch { status = null; }
        characters = status?.characters ?? []; source = status?.source?.apiKeyStatus ?? null;
        if (status) configured = !needsApiKeySetup(status);
        render();
        if (setup && !needsApiKeySetup(status)) setSetup(false);
        return status;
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
    async function send(key) {
        const slot = dialogSlot;
        message.hidden = true;
        save.disabled = true;
        try {
            const body = await request("/api/admin/api-keys", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slot, key }) });
            value.value = "";
            dialog.close();
            const outcome = summary(slot, !key, body);
            showResult(outcome.text, outcome.error);
            await refresh();
        } catch (error) {
            message.textContent = failureText(slot, error); message.hidden = false;
        } finally { save.disabled = false; }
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
    /** v0.8.19.129 ([Remove] right of the row's button; [Clear API key] no longer in the dialog): the chosen row's key, everywhere */
    async function removeKey() {
        const slot = provider.value;
        if (!confirm(t("apiKey.clearConfirm", { vendor: label(slot) }))) return;
        remove.disabled = true;
        try {
            const body = await request("/api/admin/api-keys", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slot, key: "" }) });
            const outcome = summary(slot, true, body);
            showResult(outcome.text, outcome.error);
        } catch (error) { showResult(errorWords(t, error), true); } // v0.8.22.75: by its name, in the reader's language
        await refresh();
    }

    function openKeyDialog(slot) {
        dialogSlot = slot;
        dialogProvider.textContent = label(slot);
        value.value = ""; message.hidden = true;
        renderKeyIcons();
        dialog.showModal();
        queueMicrotask(() => value.focus());
    }
    provider.addEventListener("change", () => { showResult(""); render(); });
    button.addEventListener("click", async () => {
        showResult("");
        await refresh();
        const opener = OPENERS[provider.value]; // v0.8.18.5: the window of servers/local; v0.8.19.219: the router's
        if (opener) { opener(); return; }
        openKeyDialog(provider.value);
    });
    // v0.8.18.0: the Brave Search key (a local LLM's Web search) is set from the AI model's [Detailed settings] (model-details.js).
    window.addEventListener("yaori-open-api-key", (event) => { const slot = event.detail?.slot; if (PROVIDER_LABEL_KEYS[slot]) openKeyDialog(slot); });
    form.addEventListener("submit", (event) => {
        event.preventDefault();
        const key = value.value.trim();
        if (!key) { message.textContent = t("apiKey.empty"); message.hidden = false; return; }
        void send(key);
    });
    remove.addEventListener("click", () => { showResult(""); void removeKey(); });
    dialog.addEventListener("close", () => { value.value = ""; });
    if (menu) $("#main-menu-toggle").addEventListener("click", () => { if (!$("#main-menu").hidden) { showResult(""); place(); void refresh(); } });
    return { refresh, render, checkSetup, place, inSetup: () => setup };
}
