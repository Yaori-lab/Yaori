// v0.8.19.6 (the reorganization of 0.8.19.x: Settings moves from Akane Chat to Heaven's Door):
// Heaven's Door's Settings page. Akane Chat keeps the settings: the requests of Akane Chat's paths go through /api/chat
// (chat-settings-proxy.ts); the setup of the local servers (/api/admin/local-setup) and the screen settings (UI language,
// descriptions) are Heaven's Door's own. The sections are the files Akane Chat's screen had (the same files: api-keys.js,
// default-model.js, recent-errors.js, local-servers.js). ?level=simple|detailed (else Akane Chat's ui.settingsMode);
// ?setup=1: opened by Akane Chat while no API key and no local LLM is set (the simple Settings at the start).
import { AUTO_UI_LOCALE, createI18n } from "../i18n-core.js";
import { installApiKeys, needsApiKeySetup } from "../api-keys.js";
import { failedAnswer } from "../said-words.js"; // v0.8.22.75: the error of a request, as the API key window words it
import { installDefaultModel } from "../default-model.js";
import { installPickRowFit } from "./pick-row-fit.js"; // v0.8.19.153: two lines when the default AI model's row does not fit
import { installRecentErrors } from "../recent-errors.js";
import { installLocalServers } from "../local-servers.js";
import { installPeople } from "./people.js"; // v0.8.19.9: the users, Characters and groups
import { installImagePartners } from "./image-partners.js"; // v0.8.19.19: the image partners
import { installLlmActivity } from "./llm-activity.js"; // v0.8.19.26: LLM Activity, moved from Akane Chat's menu
import { installBackup } from "./backup.js"; // v0.8.19.112: the backup
import { installLanAccess } from "./lan-access.js"; // T192: [Use from other devices on the LAN]
import { installMermaid } from "./mermaid.js"; // T322: [Show diagrams (Mermaid) in chats]
import { installFirstStart } from "./first-start.js"; // T346: the first screen
import { installUpdateBox } from "./update-box.js"; // v0.8.19.225: [Update Yaori] of the first-run page
import { installTranslateRest } from "./translate-rest.js"; // T246: [Translate the rest], only for an added language with English words
import { setUserIconBase } from "../user-icons.js";
import { showHintSwitches } from "../editor-dialog.js"; // v0.8.19.129: [Show descriptions] in the add / edit dialogs too
import { hidePopupWaiting, menuPlaceUnder, openScreenFrame, showPopupWaiting } from "../popup-frame.js"; // v0.8.19.157: D4C and Heaven's Door over this page
setUserIconBase("/api/chat"); // v0.8.19.123: the user's own pictures are Akane Chat's (kept once, beside the originals)

const $ = (selector) => document.querySelector(selector);
/** v0.8.19.218: [Chat] at the top right and the bottom right of the page */
const chatButtons = [...document.querySelectorAll(".back-to-chat")];
const i18n = createI18n({ own: "/settings/i18n", shared: "/i18n/character-editor", mount: "characterEditor" });
const t = i18n.t;
const translateRest = installTranslateRest({ t, button: $("#ui-language-translate") }); // T246
const params = new URLSearchParams(window.location.search);
let currentLocale = "en";
let localeSetting = "en"; // v0.8.19.15: [UI language] as set ("auto" = the browser's language, or a language)
let mode = "detailed"; // v0.8.19.111: always detailed (until 0.8.19.110 ?level= or Akane Chat's ui.settingsMode chose)
let chatUrl = "";
let d4cInstalled = false;
let apiKeys = null, defaultModel = null, people = null, imagePartners = null; // v0.8.19.19: imagePartners

/** The paths that are Akane Chat's (reached through /api/chat); the others are this program's. As chat-settings-proxy.ts. */
const CHAT_PATHS = ["/api/info", "/api/ui/settings-mode", "/api/ui/llm-activity-mode", "/api/ui/llm-activity-taste", "/api/ui/languages", "/api/admin/api-keys", "/api/admin/local-llms", "/api/admin/local-remote", "/api/admin/local-file-pick", "/api/admin/router", "/api/admin/router/models", "/api/admin/first-start", "/api/admin/default-model", "/api/admin/card-budget", "/api/admin/services", "/api/admin/local-installed", "/api/admin/local-installed/remove", "/api/admin/local-installed/updates", "/api/admin/local-installed/rollback", "/api/admin/image-partners", "/api/admin/local-current", "/api/admin/backup", "/api/admin/lan-access", "/api/admin/mermaid", "/api/admin/update/candidates", "/api/admin/update/folder", "/api/admin/update/run"];
function chatPathOf(url) {
    const pathname = url.split("?", 1)[0];
    return CHAT_PATHS.some((item) => pathname === item || pathname.startsWith(`${item}/`)) ? `/api/chat${url}` : url;
}
/** v0.8.22.41 (out of request, by role): the headers of a request; a body that is text is JSON unless the caller says what it is. */
function headersOf(options) {
    const named = Object.keys(options.headers ?? {}).some((key) => key.toLowerCase() === "content-type");
    return typeof options.body === "string" && !named ? { ...(options.headers ?? {}), "Content-Type": "application/json" } : options.headers;
}
/** v0.8.22.41 (out of request, by role): what the page does once a request was answered. */
function afterAnswer(url, options, body) {
    // the first-run note follows the keys' status wherever it is read (the key dialog reads it again after a save)
    if (url === "/api/admin/api-keys" && (!options.method || options.method === "GET")) showSetup(needsApiKeySetup(body));
    // v0.8.19.13: a key or a local LLM saved or removed changes the AI models the default can be
    if (options.method && options.method !== "GET" && (url.startsWith("/api/admin/api-keys") || url.startsWith("/api/admin/local-llms"))) void defaultModel?.refresh();
}
async function request(url, options = {}) {
    const headers = headersOf(options);
    const response = await fetch(chatPathOf(url), { ...options, ...(headers ? { headers } : {}) });
    const body = await response.json().catch(() => ({}));
    // v0.8.22.41: refused: why an API key was not saved (api-keys.js says it in the reader's language); v0.8.22.75: and what
    // Akane Chat said by name (`said`), carried as on Akane Chat's page (said-words.js failedAnswer)
    if (!response.ok) throw failedAnswer(response, body);
    afterAnswer(url, options, body);
    return body;
}

function applyStaticTranslations() {
    for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
    for (const el of document.querySelectorAll("[data-i18n-placeholder]")) el.setAttribute("placeholder", t(el.dataset.i18nPlaceholder));
    for (const el of document.querySelectorAll("[data-i18n-title]")) el.setAttribute("title", t(el.dataset.i18nTitle));
    for (const el of document.querySelectorAll("[data-i18n-aria-label]")) el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel));
    document.title = pageTitle(); // v0.8.19.127
}
/** v0.8.19.127: the tab's name: Edit character while it shows the editor of a Character from the burger menu, else Settings */
function pageTitle() { return singleCharacter() ? t("characterEditor.character.editTitle") : t("settings.title"); }
function showMessage(text, error = false) { const box = $("#settings-message"); box.textContent = text || ""; box.hidden = !text; box.classList.toggle("error", error); }
/**
 * v0.8.19.198, T346: until an API key or a local LLM is set, the page is the first screen (first-start.js) only. Once one is set, a page
 * opened for the first start goes on to the chat; another (the last key was deleted in Settings) shows Settings again.
 */
function showSetup(active) {
    document.body.classList.remove("setup-reading"); // T346
    if (ADDING) { document.body.classList.add("setup-only", "setup-add"); firstStart.setActive(true); return; }
    if (!active && FIRST_RUN && document.body.classList.contains("setup-only")) { goToFirstChat(); return; }
    document.body.classList.toggle("setup-only", active);
    firstStart.setActive(active);
}
/** To the field a key goes in: the first screen's, or that of the section of the API keys. */
function focusKeyField() {
    if (document.body.classList.contains("setup-only")) { $("#first-start-any").focus(); return; }
    $("#api-key-section").scrollIntoView({ block: "start" });
    $("#api-key-provider").focus({ preventScroll: true });
}
/** T346: from the first screen to the chat page, where the Concierge and the Butler are waited for, to choose from (?firstChat=1); not while a window is still open over it (its end asks again). */
function goToFirstChat() {
    if (document.querySelector("dialog[open]")) return;
    if (SCREEN) { closeScreen(); return; }
    if (!chatUrl) { firstStart.report(t("settings.chatNotRunning")); return; }
    const url = new URL(chatUrl); url.searchParams.set("firstChat", "1");
    window.location.assign(url.href);
}

/** v0.8.19.111 (the burger menu serves what the simple Settings did): the page is always detailed (no switch). */
function applyMode() {
    document.body.dataset.settingsMode = mode;
}

/** The migration ([Move API keys and Characters from another system]; v0.8.19.12 and before [Move Characters from another system]) at the top until five Characters are registered (Akane Chat's migrationInSettings), then above the recent errors. */
function placeMigration(inSettings) { (inSettings ? $("#migration-lower-slot") : $("#migration-top-slot")).append($("#migration-section")); }
/**
 * v0.8.19.157 (tabs only for the chat, this page and AI Model Activity; Heaven's Door and D4C over this page, with the
 * hourglass): D4C is started (through Akane Chat) under the hourglass and drawn over this page (until 0.8.19.156 a new tab).
 */
async function openMigrationOver() {
    const result = $("#migration-result"), button = $("#migrate");
    const report = (text, error = false) => {
        if (document.body.classList.contains("setup-only")) { firstStart.report(text); return; } // T346
        result.textContent = text; result.hidden = !text; result.classList.toggle("error", error); };
    if (!d4cInstalled) { report(t("settings.noD4c"), true); return; }
    showPopupWaiting(t("tools.waiting"));
    button.disabled = true;
    try {
        const status = await d4cRunning();
        if (!status.running || !status.url) { hidePopupWaiting(); report(t("tools.timeout", { name: t("tools.d4c"), script: status.startScript ?? "" }), true); return; } // T333: this device's start script
        report("");
        openScreenFrame(`${status.url}?overlay=1`, () => { void afterCopy(); }, screenWords());
    } catch (error) { hidePopupWaiting(); report(t("tools.failed", { name: t("tools.d4c"), message: error.message }), true); }
    finally { button.disabled = false; }
}
/** v0.8.19.198: keys moved in end the first steps; T346: Characters copied without a key that can be used leave the first screen, which says so. */
async function afterCopy() {
    const status = await apiKeys?.refresh();
    if (status?.characters?.length && needsApiKeySetup(status)) firstStart.copiedWithoutKey();
}
/** v0.8.19.157: D4C started (through Akane Chat) and waited for, at most two minutes: its status (not running: not in time). */
async function d4cRunning() {
    let status = await request("/api/admin/services/d4c/start", { method: "POST", body: "{}" });
    for (let i = 0; !status.running && i < 120; i += 1) { await new Promise((resolve) => setTimeout(resolve, 1000)); status = (await request("/api/admin/services")).services.find((item) => item.id === "d4c") ?? status; }
    return status;
}
/** v0.8.19.157: the words of a screen drawn over this page (popup-frame.js openScreenFrame). */
function screenWords() { return { waiting: t("tools.waiting"), close: t("common.close") }; }
$("#migrate").addEventListener("click", () => { void openMigrationOver(); });
/** v0.8.19.13 (Heaven's Door had disappeared from the detailed Settings): Heaven's Door's own page (the Characters); v0.8.19.157: over this page. */
$("#open-heavens-door").addEventListener("click", () => { openScreenFrame(HEAVENS_DOOR_OVER, afterHeavensDoor, screenWords()); });
/**
 * v0.8.19.218: Heaven's Door's page has Akane Chat's burger button when this page is drawn over the chat page (&burger=1): its press
 * ({ menu }, popup-frame.js "yaori-screen-menu") is passed on to the chat page, which shows its burger menu over the screens.
 */
window.addEventListener("yaori-screen-menu", (event) => { tellPopupHost({ menu: event.detail.place }); });
/** v0.9.4 (T201): and its update and power icons ({ menuAction }, popup-frame.js "yaori-screen-menu-action"), as this page's own. */
window.addEventListener("yaori-screen-menu-action", (event) => { tellPopupHost({ menuAction: event.detail }); });
/**
 * v0.8.19.157: the chat page's menu asks for the migration: ?migrate=1 (v0.8.19.214: the only way, the Settings page being over
 * the chat page; the message of 0.8.19.157 is gone). The address loses migrate=1, so that a reload does not open D4C again.
 */
function followMigrationAsked() {
    if (params.get("migrate") !== "1") return;
    params.delete("migrate");
    history.replaceState(null, "", `${location.pathname}?${params}`);
    void openMigrationOver();
}

/**
 * v0.8.19.214 (a tab of its own only for AI Model Activity; Settings and the rest over the chat): ?overlay=1 — this page is drawn
 * over Akane Chat's chat page (popup-frame.js openScreenFrame); it says { shown } once drawn, and [Chats] takes it away ({ closed }).
 */
const SCREEN = params.get("overlay") === "1" && window.parent !== window;
/** v0.8.19.218: Heaven's Door's page over this one; with the chat page under this one, it has the chat's burger button (&burger=1). */
const HEAVENS_DOOR_OVER = `/?overlay=1${SCREEN ? "&burger=1" : ""}`;
function closeScreen() { tellPopupHost({ closed: true }); }
function showScreen() { tellPopupHost({ shown: true }); }
/** [Chats] (instead of ×): back to Akane Chat — this tab closes when Akane Chat opened it, else it goes there. */
function backToChat() {
    try { if (window.opener && !window.opener.closed) { window.opener.focus(); window.close(); return; } } catch { /* another origin may refuse */ }
    if (chatUrl) window.location.href = chatUrl;
}
const leaveSettings = SCREEN ? closeScreen : backToChat; // v0.8.19.214: over the chat it takes itself away
for (const button of chatButtons) button.addEventListener("click", leaveSettings); // v0.8.19.218: at the top right and the bottom right
/** v0.8.19.218: Heaven's Door's page over this one was left by its [Chat] ({ chat }): this page leaves too. */
function afterHeavensDoor(answer) { if (answer?.chat) leaveSettings(); }
/**
 * v0.8.23.35.2 (T158: the update and the power off from the Settings page too): over the chat page this page has
 * the chat's burger button left of its title, and the burger menu's update and power icons at the left of the bottom row. They do
 * what the chat page's do (popup-frame.js { menu } / { menuAction }).
 * T317 (a first start whose setup failed could neither quit nor update): on the first-start page (?setup=1, in the chat's tab, not over it)
 * the two icons stay in the window's bottom corners, the update at the start and the power at the end (body.page-corners), and a press
 * goes back to the chat page, which opens that icon's dialog (?menuIcon=, Akane Chat's app.js); with Akane Chat not answering, it says so. Another page not over the chat page shows none.
 */
/** T346: another AI is added, asked from a reply that an AI service's limit stopped (?setup=add, over the chat): the first screen with its key field and the AI of this device alone. */
const ADDING = SCREEN && params.get("setup") === "add";
const FIRST_RUN = params.get("setup") === "1", FIRST_START = !SCREEN && FIRST_RUN;
$("#chat-menu-open").hidden = !SCREEN;
for (const id of ["#menu-update", "#menu-shutdown"]) $(id).hidden = !SCREEN && !FIRST_START;
document.body.classList.toggle("page-corners", FIRST_START); document.body.classList.toggle("setup-reading", FIRST_START); // T346 setup-reading: the first start waits for showSetup (init when nothing can be read)
// the corner icons in a row of their own after the bottom row, which sticks to the bottom of the page that scrolls inside the column: placed
// by the window's width (position: fixed), a scroll bar that takes room from the page moved them out of line with the column
if (FIRST_START) {
    const corners = document.createElement("div");
    corners.className = "page-corner-icons";
    corners.append($("#menu-update"), $("#menu-shutdown"));
    $(".page-bottom-actions").after(corners);
}
$("#chat-menu-open").addEventListener("click", (event) => { tellPopupHost({ menu: menuPlaceUnder(event.currentTarget) }); });
async function pressMenuIcon(action) {
    if (SCREEN) { tellPopupHost({ menuAction: action }); return; }
    // asked when pressed: Akane Chat may have stopped since the page was opened
    try { await request("/api/info"); } catch (error) { showMessage(error.status === 502 || error instanceof TypeError ? t("settings.chatNotRunning") : error.message, true); return; }
    if (!chatUrl) { showMessage(t("settings.chatNotRunning"), true); return; }
    const url = new URL(chatUrl); url.searchParams.set("menuIcon", action);
    window.location.assign(url.href);
}
$("#menu-update").addEventListener("click", () => { void pressMenuIcon("update"); });
$("#menu-shutdown").addEventListener("click", () => { void pressMenuIcon("shutdown"); });

/** T346: the first screen; its windows are the page's own. */
const firstStart = installFirstStart({ t, root: $("#first-start"), location: window.location,
    save: (slot, key) => request("/api/admin/api-keys", { method: "PUT", body: JSON.stringify({ slot, key }) }),
    signIn: (path, body) => request(path, { method: "POST", body: JSON.stringify(body) }),
    onSaved: () => (ADDING ? closeScreen() : apiKeys.refresh()), leave: ADDING ? closeScreen : null,
    openLocal: () => { window.dispatchEvent(new CustomEvent("yaori-open-local-servers")); },
    openCopy: () => { void openMigrationOver(); },
    diagnose: (refresh) => request(`/api/admin/local-setup/detect${refresh ? "?refresh=1" : ""}`),
    openRouter: () => { $("#api-key-provider").value = "router"; $("#api-key-button").click(); },
    leavePage: (url) => { (SCREEN ? window.top : window).location.assign(url); } });
/** T346: a window over the first screen closed: what it set up may end the first start (app.js goToFirstChat waits for it). */
$("#local-servers-dialog").addEventListener("close", () => { if (ADDING) closeScreen(); else if (document.body.classList.contains("setup-only")) void apiKeys?.refresh(); });
/** T346: back from OpenRouter's page (?signIn=, Akane Chat's /openrouter/callback), once: a reload does not ask again. */
function followSignIn() {
    const id = params.get("signIn");
    if (id === null) return;
    params.delete("signIn");
    history.replaceState(null, "", `${location.pathname}?${params}`);
    if (document.body.classList.contains("setup-only")) firstStart.backFromOpenRouter(id);
}

// the screen settings shared with Akane Chat: the UI language and "Show descriptions"
const showHints = {
    get: async () => (await request("/api/ui/hints")).show === true,
    set: async (show) => (await request("/api/ui/hints", { method: "PUT", body: JSON.stringify({ show }) })).show === true,
};
function applyShowHints(show) { document.body.classList.toggle("hints-off", !show); $("#show-hints").checked = show; showHintSwitches(show); }
/** v0.8.19.129: the page's [Show descriptions] and the dialogs' ([data-hints-switch]) are one setting */
function changeHints(event) { void showHints.set(event.target.checked).then(applyShowHints).catch(() => undefined); }
for (const box of document.querySelectorAll("#show-hints, input[data-hints-switch]")) box.addEventListener("change", changeHints);
// v0.8.19.15: "Auto" first (the browser's language), then the UI languages.
function renderLocales() { for (const select of document.querySelectorAll(".locale-select")) renderLocalesOf(select); } // T346: the first screen's too
function renderLocalesOf(select) {
    select.replaceChildren();
    const auto = document.createElement("option"); auto.value = AUTO_UI_LOCALE; auto.textContent = "Auto"; auto.selected = localeSetting === AUTO_UI_LOCALE; select.append(auto);
    for (const { code, name } of i18n.locales()) { const option = document.createElement("option"); option.value = code; option.textContent = name; option.selected = localeSetting !== AUTO_UI_LOCALE && code === currentLocale; select.append(option); }
}
/** v0.8.19.15: the language of the setting ("Auto": the browser's; another one than the server's is sent). */
async function settingLocale(state) {
    localeSetting = typeof state?.locale === "string" && state.locale ? state.locale : "en";
    return i18n.uiLocaleOfSetting(state, (code) => request("/api/ui/locale/auto", { method: "PUT", body: JSON.stringify({ locale: code }) }));
}
async function loadTranslations(locale) { currentLocale = await i18n.load(locale); document.documentElement.lang = currentLocale; applyStaticTranslations(); renderLocales(); translateRest.render(currentLocale); apiKeys?.render(); people?.render(); imagePartners?.render(); }
for (const select of document.querySelectorAll(".locale-select")) select.addEventListener("change", async (event) => {
    try { await loadTranslations(await settingLocale(await request("/api/ui/locale", { method: "PUT", body: JSON.stringify({ locale: event.target.value }) }))); void defaultModel?.refresh(); }
    catch (error) { showMessage(error.message, true); }
});
/**
 * T165: [Add language] and [Translate the rest] (the language shown now): Akane Chat has the default AI model translate the
 * screens' words; the page asks how far it is until it ends, then shows the new words.
 */
const TRANSLATION_POLL_MS = 2000;
function translationText(state) {
    if (state.error) return t("uiLanguages.failed", { name: state.name, error: state.error });
    if (state.running) return state.total ? t("uiLanguages.running", { name: state.name, done: state.done, total: state.total }) : t("uiLanguages.runningStart", { name: state.name });
    return t("uiLanguages.done", { name: state.name, placed: state.placed, kept: state.kept, left: state.left });
}
function showTranslation(state) {
    const box = $("#ui-language-status");
    box.hidden = !state; box.textContent = state ? translationText(state) : ""; box.classList.toggle("error", Boolean(state?.error));
    $("#ui-language-translate").disabled = Boolean(state?.running);
}
async function watchTranslation() {
    const translation = translateRest.take(await request("/api/ui/languages"), currentLocale);
    showTranslation(translation);
    if (translation?.running) { setTimeout(() => void watchTranslation().catch((error) => showMessage(error.message, true)), TRANSLATION_POLL_MS); return; }
    if (translation && !translation.error && translation.code === currentLocale) await loadTranslations(currentLocale);
}
$("#ui-language-add").addEventListener("click", () => { $("#ui-language-form").reset(); $("#ui-language-dialog-message").hidden = true; $("#ui-language-dialog").showModal(); });
$("#ui-language-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
        const { translation } = await request("/api/ui/languages", { method: "POST", body: JSON.stringify({ name: $("#ui-language-name").value, code: $("#ui-language-code").value }) });
        $("#ui-language-dialog").close();
        await loadTranslations(currentLocale); // the new language in the pull-down
        showTranslation(translation); void watchTranslation().catch((error) => showMessage(error.message, true));
    } catch (error) { const box = $("#ui-language-dialog-message"); box.textContent = error.message; box.hidden = false; }
});
$("#ui-language-translate").addEventListener("click", async () => {
    try { showTranslation((await request("/api/ui/languages/translate", { method: "POST", body: JSON.stringify({ code: currentLocale }) })).translation); void watchTranslation().catch((error) => showMessage(error.message, true)); }
    catch (error) { showMessage(error.message, true); }
});
for (const button of document.querySelectorAll("[data-close-dialog]")) button.addEventListener("click", () => document.getElementById(button.dataset.closeDialog)?.close());

/** v0.8.22.1: ?errors=1 (start-all could start nothing and had this page opened): the recent errors are shown at once. */
function showErrorsIfAsked() { if (params.get("errors") === "1") $("#recent-errors-open").click(); }

async function init() {
    const [localeState, config] = await Promise.all([request("/api/ui/locale").catch(() => ({ locale: "en" })), request("/api/admin/config").catch(() => ({}))]);
    const locale = await settingLocale(localeState); // v0.8.19.15: "Auto" too
    chatUrl = typeof config.akaneChatUrl === "string" ? config.akaneChatUrl : "";
    d4cInstalled = typeof config.d4cUrl === "string" && config.d4cUrl !== "";
    await loadTranslations(locale || "en");
    applyShowHints(await showHints.get().catch(() => false));
    void request("/api/ui/languages").then((answer) => { if (translateRest.take(answer, currentLocale)?.running) return watchTranslation(); return undefined; }).catch(() => undefined); // T165: a translation still running is shown
    let info = null;
    try { info = await request("/api/info"); } catch (error) { if (error.status === 502) $("#chat-not-running").hidden = false; else showMessage(error.message, true); }
    applyMode();
    placeMigration(info?.migrationInSettings === true);
    // v0.8.22.1: the recent errors are Heaven's Door's own (it reads the logs): there without Akane Chat too
    installRecentErrors({ t, request });
    showErrorsIfAsked();
    if (!info) return;
    const localServers = installLocalServers({ t, request, showHints, onDone: () => { void apiKeys?.refresh(); void defaultModel?.refresh(); },
        onApiKeys: () => { focusKeyField(); } }); // T305: a device that cannot run a local AI: to the API keys
    apiKeys = installApiKeys({ t, locale: () => currentLocale, openLocalServers: () => { void localServers.open(); }, request, menu: false });
    installLocalAdd(localServers); // v0.8.19.152: [+ Add] of the default AI model and of the AI model's details
    window.addEventListener("yaori-default-model-details-saved", () => { void apiKeys?.refresh(); });
    window.addEventListener("yaori-router-saved", () => { void defaultModel?.refresh(); }); // v0.8.19.219: the router's AI models
    defaultModel = installDefaultModel({ t, request });
    void installBackup({ t, request, showMessage }).reload(); // v0.8.19.112
    void installLanAccess({ t, request }).reload(); // T192
    void installMermaid({ t, request }).reload(); // T322
    void installUpdateBox({ t, request }).load(); // v0.8.19.225
    people = installPeople({ t, request, level: () => mode ?? "simple", showMessage });
    imagePartners = installImagePartners({ t, request, showMessage }); void imagePartners.reload(); // v0.8.19.19
    installLlmActivity({ t, request, backToChat: leaveSettings, app: params.get("app") === "1" }); // v0.8.19.26 (v0.8.19.214: leaveSettings; T275: app)
    // v0.8.19.13 (the default AI model's pull-down showed nothing): its list is read at the start too (0.8.19.6 to 0.8.19.12 read
    // it only when the UI language or a local server changed), and again after a key or a local LLM is saved or removed (request below)
    await Promise.all([apiKeys.refresh(), defaultModel.refresh(), people.reload().catch((error) => showMessage(error.message, true))]);
    if (FIRST_RUN && !document.body.classList.contains("setup-only")) focusKeyField();
    followSignIn(); // T346
    people.openGroupOf(params.get("group")); // v0.8.19.111: [Edit] / [+ Add] of Group chats in Akane Chat's menu
    followSingleGroup(); // v0.8.19.124
    people.openCharacterOf(params.get("character"), params.get("level"), closeSingleCharacter); // v0.8.19.127: [Edit] of a Character in Akane Chat's menu
    followMigrationAsked(); // v0.8.19.157
}
/**
 * v0.8.19.152: the window of the local AI models (local-servers.js, "Add local AI models") opened by [+ Add] right of the
 * default AI model's pull-down and by the AI model's [Detailed settings] (its Aux model's [+ Add], the Embedding model's [Add local LLM], the
 * image model's [Add a local image model]: the event "yaori-open-local-servers", image-server-editor.js localAddButton); with
 * ?local=1&single=1 (local-ai-models.js: over Heaven's Door's editor) the window alone, and the page goes when it closes.
 */
function installLocalAdd(localServers) {
    const open = () => { void localServers.open(); };
    $("#default-model-add").addEventListener("click", open);
    window.addEventListener("yaori-open-local-servers", open);
    openSingleLocal(open);
}
function singleLocal() { return params.get("local") === "1" && params.get("single") === "1"; }
function openSingleLocal(open) {
    if (!singleLocal()) return;
    $("#local-servers-dialog").addEventListener("close", leaveSingleLocal);
    open();
}
function markSingleLocal() { if (singleLocal()) document.body.classList.add("single-local"); }
/** v0.8.19.152: the window closed: the frame's page is told (local-ai-models.js), a tab of its own closes (if the browser lets it). */
function leaveSingleLocal() {
    if (POPUP) { tellPopupHost({ closed: true }); return; }
    try { window.close(); } catch { /* a tab the user opened may refuse */ }
}
/** v0.8.19.152: a page in a frame that could not open the window gives the editor back, with what went wrong. */
function giveBackLocal() {
    if (!POPUP || $("#local-servers-dialog").open) return;
    tellPopupHost({ closed: true, message: $("#settings-message").textContent || t("settings.chatNotRunning"), error: true });
}
/**
 * v0.8.19.127 (the Settings page is behind the editor of a Character opened from the burger menu, named Edit character):
 * ?character=<instance id>&level=simple&single=1 — the Settings page with the editor over it (people.js openCharacterOf); the tab
 * closes with the editor (if the browser lets it; else the Settings page stays).
 */
function singleCharacter() { return params.get("character") !== null && params.get("single") === "1"; }
function closeSingleCharacter() { if (singleCharacter()) { try { window.close(); } catch { /* a tab the user opened may refuse */ } } }
/**
 * v0.8.19.124 (the burger menu is the simple settings; its [+ Add] and [Edit] of Group chats are the simple ones, not
 * the detailed Settings page): opened from the menu (?group=&single=1), the page shows the group's dialog alone, as Heaven's Door's
 * page of one Character shows its editor alone, and the tab closes with it (if the browser lets it; else the page shows).
 */
function singleGroup() { return params.get("group") !== null && params.get("single") === "1"; }
function markSingleGroup() { if (singleGroup()) document.body.classList.add("single-group"); }
function followSingleGroup() {
    if (!singleGroup()) return;
    $("#group-dialog").addEventListener("close", leaveSingleGroup);
}
/**
 * v0.8.19.128 (1A: every [Edit] and [+ Add] of the burger menu a popup over the chat page): ?popup=1 — this page is in
 * Akane Chat's frame (popup-frame.js): the page is see-through (style.css html.in-popup), only the group's dialog is drawn, and
 * closing it tells the chat page, which takes the frame away (a page that could not open the dialog does too: giveBackPopup).
 */
const POPUP = params.get("popup") === "1" && window.parent !== window;
if (POPUP) document.documentElement.classList.add("in-popup");
/** v0.8.19.128: to the page that frames this one, which only those Heaven's Door lets frame it may be (app.js tellPopupHost) */
function tellPopupHost(answer) { window.parent.postMessage({ yaoriPopup: answer }, "*"); }
function closeGroupTab() {
    try { window.close(); } catch { /* a tab the user opened may refuse */ }
    setTimeout(() => document.body.classList.remove("single-group"), 400);
}
function closeGroupPopup() { tellPopupHost({ closed: true }); }
const leaveSingleGroup = POPUP ? closeGroupPopup : closeGroupTab;
/** v0.8.19.128: a page in a frame whose dialog did not open gives the chat page back, with what went wrong */
function giveBackPopup() {
    if (!POPUP) return;
    tellPopupHost($("#group-dialog").open ? { shown: true } : { closed: true, message: $("#settings-message").textContent || t("settings.chatNotRunning"), error: true }); // v0.8.19.130: shown
}
markSingleGroup();
markSingleLocal(); // v0.8.19.152
installPickRowFit(); // v0.8.19.153
const afterInit = SCREEN ? showScreen : giveBackPopup; // v0.8.19.214
void init().catch((error) => showMessage(String(error?.message || error), true)).finally(() => document.body.classList.remove("setup-reading")).then(singleLocal() ? giveBackLocal : afterInit); // v0.8.19.128: giveBackPopup (v0.8.19.152: giveBackLocal)
