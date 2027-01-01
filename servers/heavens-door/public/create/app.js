import { createI18n, formatLocale } from "../i18n-core.js";
import { screenDate } from "../screen-clock.js"; // T330: "today" in the zone of all chats
import { fileToBase64 } from "../sillytavern-card.js";
import { chooseCardFile } from "../card-file.js"; // T279: a PNG, CHARX or JSON card as the PNG card Yaori keeps
import { valuesFromText, valuesToText } from "../sillytavern-card.js"; // v0.8.19.227: the card's values
import { clampNumberInput, installNumberRange } from "../number-range.js";
import { cropImage } from "../image-crop.js";
import { createServerWatch } from "./server-watch.js";
import { installConsultModels } from "../consult-models.js"; // v0.8.19.130: Deliberation partners when it is added too
import { installLocalAiModels } from "../local-ai-models.js"; // v0.8.19.152: the window of the local AI models from [Detailed settings]
import { NEW_CHARACTER_COGNITION, alignMemorySwitches, linkMemorySwitches, installAutoBox, setResearchSwitch, fillResearchTemperament, researchTemperamentPayload, setTemperamentHidden, fillRecallAvoidance, recallAvoidancePayload, fillAssociationDepth, associationDepthPayload, fillWebSearchLimit, showWebSearchLimit, webSearchLimitPayload } from "../auto-mark.js"; // v0.8.19.130: [Auto] of Cognition / Memory / Detailed settings
import { embeddingLines } from "../model-route.js";
import { createModelDetailsDialog, showRefusedFields } from "../model-details.js";
import { followModelIcons, providerFrom, setUserIconBase } from "../user-icons.js"; // v0.8.19.121: the user's own pictures
import { alignModelChoices, modelChoiceLabel, unknownPrice } from "../model-price.js"; // v0.8.19.50: the price in the pull-down (v0.8.19.53: its columns lined up)
import { loadEmbeddingSection } from "../embedding-editor.js";
import { installVenueEditor } from "../venue-editor.js"; // v0.8.18.10: [Social networks and boards] (the same file as Akane Chat's)
import { buildCardPng } from "./card-export.js"; // v0.8.18.10: [Export] of the form (the same file as Akane Chat's)
import { installCardTexts } from "../card-texts.js"; // T339: the nickname, the scenario, the greetings and Card information, as in the editor
import { renderCardAssets } from "../card-info.js"; // T339: a loaded card's pictures
import { hasLivingBrain } from "../sleep-hours.js"; // T339: who sleeps (the same file as the Character's)
import { installSleepField } from "../sleep-field.js"; // T339: the bedtime and wake-up time
import { loadModelDetailsSections } from "../image-server-editor.js"; // v0.8.15.175-176: the sections under the AI model's fields (the same file in every screen)

// v0.8.10.18.1: number fields stay within their range (clamped, never an error).
installNumberRange(document);

// Gold Experience (v0.8.10.17): gives life to a new Character. The form is the one Akane Chat's "Add Character"
// dialog had up to 0.8.10.17; Akane Chat still registers and starts the Character.
const $ = (selector) => document.querySelector(selector);
// v0.8.19.1: this page is /create/ of Heaven's Door: its own texts are in /create/i18n, the shared files one folder up.
const i18n = createI18n({ own: "/create/i18n", shared: "/i18n/character-editor" });
/**
 * v0.8.19.127 ([+ Add] of the Settings page as a popup, as the burger menu's): ?popup=1 — this page is drawn in a frame
 * over Heaven's Door's Settings page (settings/popup-frame.js) as a dialog (style.css html.in-popup). × and Esc close it; a
 * Character made and started closes it too, and the Settings page shows it.
 */
const POPUP = new URLSearchParams(location.search).get("popup") === "1" && window.parent !== window;
if (POPUP) document.documentElement.classList.add("in-popup");
/** v0.8.19.127: tells the Settings page that holds this page's frame what became of it ({ closed } or { created, message }) */
function closePopup(answer = { closed: true }) { window.parent.postMessage({ yaoriPopup: answer }, "*"); } // v0.8.19.128: as app.js tellPopupHost
/** v0.8.19.127: Esc closes the popup, unless one of this page's own dialogs is open (Esc closes that one) */
function closePopupOnEscape(event) { if (event.key === "Escape" && !document.querySelector("dialog[open]")) closePopup(); }
if (POPUP) document.addEventListener("keydown", closePopupOnEscape);
// v0.8.19.130: in a frame, the page that holds it is told when the form is shown (its hourglass goes). v0.8.20.10: from the burger menu
// the form is the Settings page's, the AI model's [Detailed settings] included (?menu=1 and the rule hiding it are gone)
const tellShown = POPUP ? () => closePopup({ shown: true }) : () => undefined;
const consultModels = installConsultModels({ t: (key, values) => t(key, values) });
const t = i18n.t;
let currentLocale = "en";
const cardTexts = installCardTexts(document, t, () => currentLocale); // T339
/** T339: today in the zone of all chats (T330), as the parts the sleep hours count an age from. */
function todayParts() { const [year, month, day] = screenDate().split("-").map(Number); return { year, month, day }; }
const sleepField = installSleepField(document, { t, today: todayParts }); // T339
let info = null;
const CHARACTER_START_WAIT_MS = 180_000;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function applyStaticTranslations() {
    for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
    // v0.8.13.16: shown by what it does ("Add character" and so on), not by its internal name.
    document.title = t("app.name");
    for (const el of document.querySelectorAll("[data-i18n-placeholder]")) el.setAttribute("placeholder", t(el.dataset.i18nPlaceholder));
    for (const el of document.querySelectorAll("[data-i18n-title]")) el.setAttribute("title", t(el.dataset.i18nTitle));
    for (const el of document.querySelectorAll("[data-i18n-aria-label]")) el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel));
}
// v0.8.15.19 (B47): no language picker on this screen; the language is Akane Chat's (its own ui.locale without an answer).
async function loadTranslations(locale) {
    currentLocale = await i18n.load(locale); applyStaticTranslations(); renderCard(); renderImageStatus(); renderCardOptionPlaceholders();
    sleepField.redraw(); renderCardInfo(); // T339
    renderModels();
}

async function apiJson(url, options = {}) {
    const response = await fetch(url, { ...options, headers: { "content-type": "application/json", ...(options.headers ?? {}) } });
    const body = await response.json().catch(() => ({}));
    // v0.8.15.47: while D4C migrates, a change is refused (409 migration_in_progress) and the screen says so in its language.
    if (!response.ok) { const error = new Error(body.code === "migration_in_progress" ? t("migration.blocked") : (body.error || `HTTP ${response.status}`)); error.problems = body.problems ?? []; throw error; }
    return body;
}
function showMessage(text, error = false) { const box = $("#message"); box.textContent = text; box.hidden = !text; box.classList.toggle("error", error); }
function showProgress(text) { const box = $("#progress"); box.textContent = text; box.hidden = !text; }
function showFormError(text) { const box = $("#form-message"); box.textContent = text; box.hidden = !text; }
// v0.8.13.52: the server is watched (server-watch.js). After a restart the page is loaded again only while the form is
// untouched (nothing typed or chosen yet), so nothing entered is lost.
let formTouched = false;
const watch = createServerWatch({ serviceId: "heavensDoor", t, appName: () => t("app.name"), setMessage: (text, error) => showMessage(text, error),
    canReload: () => !formTouched && !creating, onRestarted: () => refreshInfo() });
function render() {
    $("#app-version").textContent = info ? `v${info.version}` : "";
    $("#chat-warning").hidden = !info || info.chatRunning;
}
async function refreshInfo() {
    try { info = await apiJson("/api/info"); render(); } catch (error) { showMessage(error.message, true); watch.failed(error); }
}

// v0.8.10.18: the settings Heaven's Door edits later (AI model, cognition / memory, card options) are chosen
// here too. The ids, rules and texts are Heaven's Door's; Gold Experience checks them again on the server.
let options = { models: [], defaultModelId: null, routeModels: [] };
function optionModels() { return options.models; }
setUserIconBase("/api/chat"); // v0.8.19.123: the pictures are Akane Chat's (kept once, beside the originals)
installLocalAiModels(); // v0.8.19.152
followModelIcons(document.querySelector("#character-model"), providerFrom(optionModels)); // v0.8.19.121: plain until a picture is set
let optionsLoaded = false;
let cognitionFamily = "human";
const sexValue = () => $("#character-sex").value;
const familyFor = (type) => (type === "ai" ? "ai" : type === "prosthetic" ? "prosthetic" : type === "synthetic" ? "synthetic" : "human");

/** v0.8.15.175: a local LLM whose URL is in neither IC-Source's entry nor the form's [Detailed settings] (creationModelEntries). */
const localModelUnregistered = (model) => model.provider === "local" && model.registered === false && !(creationModelEntries.find((entry) => entry.model === model.id)?.fields?.baseUrl || "").trim();
function modelLabel(model) {
    // v0.8.19.50: the price; a model without one keeps its contract's name. v0.8.15.175: the note as Akane Chat's settings show it
    // v0.8.19.87 (the pull-downs were not as asked): a local LLM too through modelChoiceLabel, "<name> - Local: <address>" (v0.8.19.61; it had kept "<name> (local:<address>)" here)
    return `${modelChoiceLabel(model, t)}${localModelUnregistered(model) ? t("modelDetails.notRegistered") : ""}`;
}
/** Only usable models are offered; a model that is not offered (e.g. from a Yaori card) falls back to the default. */
function renderModels(selected = $("#character-model").value) {
    const select = $("#character-model");
    // v0.8.18.5 (the AI model pull-downs in alphabetical order, the local LLMs among them): by the name shown.
    // v0.8.18.13 (the list: by maker, newest and highest first): in the order the server gives (models.json's, a custom AI model after its base)
    select.replaceChildren(...options.models.map((model) => { const option = document.createElement("option"); option.value = model.id; option.textContent = modelLabel(model) + unknownPrice(model, t); return option; }));
    alignModelChoices(select); // v0.8.19.53
    consultModels.fill(options.models); // v0.8.19.130: the AI models it can consult are those it can use
    if (selected && options.models.some((model) => model.id === selected)) select.value = selected;
    else if (options.defaultModelId) select.value = options.defaultModelId;
    else select.selectedIndex = -1;
    select.disabled = options.models.length === 0;
    $("#character-model-details").disabled = options.models.length === 0; // v0.8.15.80
    // v0.8.15.175 (on a new install the first creation could not choose a local LLM): one without its URL is offered,
    // and this note asks for the URL in [Detailed settings] (the creation refuses it without one: problem.localModelUrl)
    const chosen = options.models.find((model) => model.id === select.value);
    const needsUrl = Boolean(chosen && localModelUnregistered(chosen));
    $("#character-model-availability-message").hidden = !optionsLoaded || (options.models.length > 0 && !needsUrl);
    $("#character-model-availability-message").textContent = !options.models.length ? t("character.noAvailableModels") : needsUrl ? t("character.localModelUrl") : "";
    renderModelRoute(); fitRagToModel(); updateWebSearchLimit(); // T210
}
// v0.8.15.171: the image-generation model (IC-Source's models.json imageModels). v0.8.15.175: chosen in the AI model's
// [Detailed settings] (the row after the Embedding model). v0.8.15.176 (cloud and local image models from every Details; a test
// picture): the local image servers typed in the dialog (creationImageServers, written as the new Character's request at the
// creation); Gold Experience answers the dialog's requests from them (/api/image-model, /api/image-servers), writing nothing.
// v0.8.18.11 (the AI model is the whole set): the choice is the AI model's field imageModel, kept with the entry's
// settings (creationModelEntries); /api/image-model answers the image models that can be used.
let creationImageServers = null;
async function imageModelRequest(url, options = {}) {
    if (url.endsWith("/test")) return apiJson("/api/image-model/test", { method: "POST", body: JSON.stringify({ ...JSON.parse(options.body), servers: creationImageServers }) });
    return (await apiJson("/api/image-model", { method: "POST", body: JSON.stringify({ servers: creationImageServers }) })).view;
}
async function imageServersRequest(url, options = {}) {
    if (url.endsWith("/check")) return apiJson("/api/image-servers/check", { method: "POST", body: options.body });
    const result = await apiJson("/api/image-servers", { method: "POST", body: JSON.stringify({ servers: creationImageServers, ...(options.method === "PUT" ? { save: JSON.parse(options.body) } : {}) }) });
    if (options.method === "PUT") { creationImageServers = result.servers; formTouched = true; }
    return result.view;
}
/** v0.8.16.3: the requests of "Install on this PC" sent to this server for real: the setups' and (T309) what is set up now, which it counts on the GPUs. */
const askedForReal = (url) => url.startsWith("/api/admin/local-setup") || url === "/api/admin/local-current";
/** The dialog's requests, by URL: the Embedding model, the image model, the image servers (each kept in the form). */
function detailsSectionRequest(url, options = {}) {
    if (askedForReal(url)) return apiJson(url, options); // v0.8.16.3: "Install on this PC" asks this server for real
    if (url.startsWith("/image-model")) return imageModelRequest(url, options);
    if (url.startsWith("/image-servers")) return imageServersRequest(url, options);
    return embeddingRequest(url, options);
}
function routeText(ids) {
    return ids.map((id) => { const model = options.routeModels.find((item) => item.id === id) ?? options.models.find((item) => item.id === id); return model ? modelLabel(model) : id; }).join(" → ");
}
/** The chosen AI model's entry of the options (what the server tells of it), or undefined. */
function chosenModel() { return options.models.find((item) => item.id === $("#character-model").value); }
/** T210: the searches of one utterance, shown for the chosen model while Web search is on (auto-mark.js). */
function updateWebSearchLimit() { showWebSearchLimit(document, chosenModel()); }
function renderModelRoute() {
    const model = chosenModel();
    // v0.8.15.18: each line on its own; the Embedding model and the API key are always shown (model-route.js).
    $("#character-model-route").hidden = !model?.route?.length;
    $("#character-model-route").textContent = model?.route?.length ? t("character.fallbackOrder", { route: routeText(model.route) }) : "";
    $("#character-aux-route").hidden = !model?.auxRoute?.length;
    $("#character-aux-route").textContent = model?.auxRoute?.length ? t("character.auxModelRoute", { route: routeText(model.auxRoute) }) : "";
    $("#character-embedding-route").textContent = embeddingLines(t, options.embedding).join(" / ");
}
async function loadOptions() {
    try { options = await apiJson("/api/new-character-options"); optionsLoaded = true; }
    catch (error) { showMessage(error.message, true); }
    renderModels(); updateReproductiveVisibility(); // v0.8.15.167: whether the body settings exist is in the options
}

// v0.8.15.13: the first RAG documents of a new AI or Synthetic Character, with Heaven's Door's rules: .md / .txt, of any
// size (v0.8.22.110; it was 5 MB each); the documents put in every time stay within the chosen model's limit (30% of the smallest context window of the
// model and its fallbacks); one that does not fit is put in as a searched document. Gold Experience checks them again.
const RAG_TYPES = new Set(["ai", "synthetic"]);
const MAX_RAG_DOCUMENTS = 5; // a document of any size (v0.8.22.110, T87: it was 5 MB, a PDF 10 MB)
let ragDocuments = []; // { id, name, mode, content, bytes, tokens } (v0.8.15.132: a PDF has contentBase64 instead of content)
/** The same local estimate as the Character and Heaven's Door. */
function estimateTokens(text) {
    let ascii = 0, other = 0;
    for (const c of text) { if (c.codePointAt(0) < 128) ascii++; else other++; }
    return Math.ceil(ascii / 3 + other * 1.5);
}
const ragLimitTokens = () => chosenModel()?.ragLimitTokens ?? Math.floor(0.3 * 65536);
const ragAlwaysTokens = (except = null) => ragDocuments.filter((doc) => doc.mode === "always" && doc !== except).reduce((sum, doc) => sum + doc.tokens, 0);
function ragShowMessage(text, error = false) { const box = $("#character-rag-message"); box.hidden = !text; box.textContent = text || ""; box.classList.toggle("error", Boolean(error)); }
function renderRag() {
    $("#character-rag-block").hidden = !RAG_TYPES.has(sexValue());
    const list = $("#character-rag-list"); list.replaceChildren();
    for (const doc of ragDocuments) {
        const row = document.createElement("div"); row.className = "rag-row";
        const name = document.createElement("span"); name.className = "rag-name"; name.textContent = doc.contentBase64 !== undefined
            ? `${doc.name} (${Math.max(1, Math.round(doc.bytes / 1024))} KB, ${t("rag.pdfUnread")})`
            : `${doc.name} (${Math.max(1, Math.round(doc.bytes / 1024))} KB, ~${doc.tokens.toLocaleString(formatLocale(currentLocale))} tokens)`;
        const always = document.createElement("label"); always.className = "checkbox-label";
        // A PDF is searched until the Character has read it (it can be put in whole every time later, in Heaven's Door).
        const box = document.createElement("input"); box.type = "checkbox"; box.checked = doc.mode === "always"; box.disabled = doc.contentBase64 !== undefined;
        const label = document.createElement("span"); label.textContent = t("rag.always");
        box.addEventListener("change", () => {
            if (box.checked && ragAlwaysTokens(doc) + doc.tokens > ragLimitTokens()) { box.checked = false; ragShowMessage(t("rag.error.ragTooLarge"), true); return; }
            doc.mode = box.checked ? "always" : "search"; ragShowMessage(""); renderRag();
        });
        always.append(box, label);
        const remove = document.createElement("button"); remove.type = "button"; remove.className = "ghost-button"; remove.textContent = t("rag.remove");
        remove.addEventListener("click", () => { ragDocuments = ragDocuments.filter((item) => item !== doc); ragShowMessage(""); renderRag(); });
        row.append(name, always, remove);
        list.append(row);
    }
    if (!ragDocuments.length) { const none = document.createElement("p"); none.className = "note"; none.textContent = t("rag.none"); list.append(none); }
    $("#character-rag-usage").textContent = t("rag.usage", { used: ragAlwaysTokens().toLocaleString(formatLocale(currentLocale)), limit: ragLimitTokens().toLocaleString(formatLocale(currentLocale)) });
}
/** Another model may have a smaller limit: the documents that no longer fit (in their order) are put in as searched ones. */
function fitRagToModel() {
    const limit = ragLimitTokens(), moved = [];
    let used = 0;
    for (const doc of ragDocuments) {
        if (doc.mode !== "always") continue;
        if (used + doc.tokens > limit) { doc.mode = "search"; moved.push(doc.name); } else used += doc.tokens;
    }
    if (moved.length) ragShowMessage(t("rag.movedToSearch", { names: moved.join(", ") }));
    renderRag();
}
$("#character-rag-add").addEventListener("click", () => {
    if (ragDocuments.length >= MAX_RAG_DOCUMENTS) { ragShowMessage(t("rag.error.ragTooMany", { max: MAX_RAG_DOCUMENTS }), true); return; }
    $("#character-rag-file").click();
});
// v0.8.22.110 (R24: the listener below was 16 after T87 took its size checks; split by role, each as before): a new id among
// the documents, a PDF added, a text added, and the listener that checks the file and chooses.
const newId = () => {
    const random = new Uint8Array(4); let id;
    do { crypto.getRandomValues(random); id = `doc-${[...random].map((b) => b.toString(16).padStart(2, "0")).join("")}`; } while (ragDocuments.some((doc) => doc.id === id));
    return id;
};
// v0.8.15.132: a PDF is sent as base64 and is a searched document; the Character reads it with its AI model when it starts.
async function addRagPdfFile(file) {
    let bytes;
    try { bytes = new Uint8Array(await file.arrayBuffer()); } catch (error) { ragShowMessage(String(error?.message ?? error), true); return; }
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    ragDocuments.push({ id: newId(), name: file.name, mode: "search", contentBase64: btoa(binary), bytes: bytes.length, tokens: 0 });
    ragShowMessage(t("rag.pdfAdded", { name: file.name }));
    renderRag();
}
$("#character-rag-file").addEventListener("change", async () => {
    const file = $("#character-rag-file").files?.[0]; $("#character-rag-file").value = "";
    if (!file) return;
    if (!/\.(md|txt|pdf)$/iu.test(file.name) || file.name.length > 120) { ragShowMessage(t("rag.error.ragOnlyText"), true); return; }
    if (ragDocuments.length >= MAX_RAG_DOCUMENTS) { ragShowMessage(t("rag.error.ragTooMany", { max: MAX_RAG_DOCUMENTS }), true); return; }
    if (/\.pdf$/iu.test(file.name)) { await addRagPdfFile(file); return; }
    let content;
    try { content = await file.text(); } catch (error) { ragShowMessage(String(error?.message ?? error), true); return; }
    const bytes = new TextEncoder().encode(content).length;
    const tokens = estimateTokens(content), fits = ragAlwaysTokens() + tokens <= ragLimitTokens();
    ragDocuments.push({ id: newId(), name: file.name, mode: fits ? "always" : "search", content, bytes, tokens });
    ragShowMessage(fits ? "" : t("rag.addedAsSearch", { name: file.name }));
    renderRag();
});
/** The request's documents (only for AI and Synthetic; a document left from another type is not sent). */
const ragPayload = () => (RAG_TYPES.has(sexValue()) && ragDocuments.length ? { rag: ragDocuments.map(({ id, name, mode, content, contentBase64 }) => (contentBase64 !== undefined ? { id, name, mode, contentBase64 } : { id, name, mode, content })) } : {});

function updateCognitionVisibility() {
    const type = sexValue(), ai = type === "ai", family = familyFor(type);
    const human = family === "human", prosthetic = family === "prosthetic";
    $("#character-ai-cognition-note").hidden = !ai;
    // v0.8.10.21: each memory checkbox is shown with its description (not for AI).
    // v0.8.14.6: an AI has Complete Memory too (v0.8.14.7: ON for a new AI, like every new Character).
    // v0.8.15.16: an AI has no Active Context and no Acquired Identity, so their hover setting is not shown either.
    // v0.8.15.18: Acquired Identity and Research results (Semantic Knowledge) have their own switches (an AI has neither).
    for (const id of ["#character-active-chunks-field", "#character-acquired-identity-block", "#character-active-context-hover-block", "#character-semantic-knowledge-block", "#character-episodic-memory-block", "#character-long-memory-block"]) $(id).hidden = ai;
    // v0.8.15.16: Synthetic 0-64 (1-18 weighed by the Character's model, 19-64 ranked locally; no switch any more).
    $("#character-active-chunks").min = human ? "5" : "0";
    $("#character-active-chunks").max = human ? "9" : (prosthetic ? "18" : "64");
    clampNumberInput($("#character-active-chunks"), $("#character-active-chunks").min);
    for (const id of ["#character-active-chunks", "#character-episodic-memory", "#character-long-memory", "#character-semantic-knowledge", "#character-acquired-identity", "#character-research-threshold", "#character-research-interval"]) $(id).disabled = ai;
    // v0.8.10.20: the threshold and the hours are shown only while research is on (hidden ones keep their values).
    setResearchSwitch($("#character-research-enabled"), ai); // v0.8.19.217: unchecked and disabled while research is unavailable
    const research = !ai && $("#character-research-enabled").checked;
    $("#character-research-enabled-field").hidden = ai;
    for (const id of ["#character-research-threshold-field", "#character-research-interval-field", "#character-research-schedule-field"]) $(id).hidden = !research;
    setTemperamentHidden(document, !research); // v0.8.19.229
    const allDayResearch = type === "synthetic";
    // v0.8.10.21: one title, then the start / end inputs side by side; Synthetic researches all day (no hours).
    for (const id of ["#character-research-hours-title", "#character-research-start-time", "#character-research-end-time"]) $(id).hidden = ai || allDayResearch;
    updateWebSearchLimit(); // T210
    $("#character-research-all-day-note").hidden = ai || !allDayResearch;
    $("#character-research-start-time").disabled = ai || allDayResearch; $("#character-research-end-time").disabled = ai || allDayResearch;
}
/** Fills the cognition controls from card-style overrides (missing values are the defaults), clamped to the type's range. */
function setCognition(cognition = NEW_CHARACTER_COGNITION, webSearch = true) {
    const c = cognition ?? {};
    setResearchFields(c);
    fillRecallAvoidance(document, c, sexValue()); // v0.8.19.231
    fillAssociationDepth(document, c); // v0.8.19.233
    fillWebSearchLimit(document, c, chosenModel()); // T210
    $("#character-live-messages").value = String(c.liveMessages ?? (sexValue() === "ai" ? 64 : 24));
    $("#character-episodic-memory").checked = c.episodicMemory ?? true; $("#character-long-memory").checked = c.longTermMemory ?? true;
    $("#character-jsonl-direct").checked = c.jsonlDirectAccess ?? false;
    $("#character-group-aux-decides").checked = c.groupDirectReply !== true; // v0.8.15.168: absent = OFF; v0.8.18.10: shown the other way round (the Aux model decides: checked)
    $("#character-semantic-knowledge").checked = c.semanticKnowledge ?? true; $("#character-acquired-identity").checked = c.acquiredIdentity ?? true; // v0.8.15.18
    $("#character-web-search").checked = webSearch !== false;
    updateCognitionVisibility();
    const chunks = $("#character-active-chunks"), clamp = (value, input) => String(Math.max(Number(input.min), Math.min(Number(input.max), Number.isInteger(value) ? value : 7)));
    chunks.value = clamp(c.activeChunks ?? 7, chunks);
    $("#character-live-messages").value = clamp(Number($("#character-live-messages").value), $("#character-live-messages"));
    consultModels.set(c.consultModels); // v0.8.19.130: a card's choice (none by default)
    consultModels.setShown(c.showInnerTalk); consultModels.setMakesOwn(c.makeOwnVoices); // T339: a card's own (off by default)
}
/** v0.8.19.229 (from setCognition, rule B): autonomous research's fields from the card (with the temperament). */
function setResearchFields(c) {
    $("#character-research-threshold").value = String(c.researchThreshold ?? 0.5);
    $("#character-research-interval").value = String(c.researchIntervalMinutes ?? 30);
    $("#character-research-enabled").checked = c.researchEnabled === true; // v0.8.15.9: absent = OFF
    $("#character-research-start-time").value = c.researchStartTime ?? "08:00"; $("#character-research-end-time").value = c.researchEndTime ?? "21:00";
    fillResearchTemperament(document, c, sexValue()); // v0.8.19.229
}
function cognitionPayload() {
    const type = sexValue(), webSearch = $("#character-web-search").checked, liveMessages = Number($("#character-live-messages").value);
    if (!Number.isInteger(liveMessages) || liveMessages < 0 || liveMessages > 64) throw new Error(t("error.liveMessages"));
    const searchModel = chosenModel(), webSearchLimit = webSearchLimitPayload(document, searchModel, t("error.webSearchLimit", { min: searchModel?.webSearchLimitMin, max: searchModel?.webSearchLimitMax })); // T210
    // v0.8.15.168: groupDirectReply is OFF by default, so only ON is written (for an AI too). v0.8.18.10: unchecked = the speaking model decides.
    const groupDirectReply = $("#character-group-aux-decides").checked ? {} : { groupDirectReply: true };
    if (type === "ai") return { cognition: { ...(liveMessages === 64 ? {} : { liveMessages }), ...($("#character-jsonl-direct").checked ? { jsonlDirectAccess: true } : {}), ...webSearchLimit, ...groupDirectReply, ...consultModels.payload() }, webSearch }; // v0.8.19.130: consultModels
    const activeChunks = formActiveChunks(type);
    const cognition = { ...researchCognition(type), ...memoryCognition(activeChunks, liveMessages), ...recallAvoidancePayload(document, type, t("error.recallAvoidance")), ...associationDepthPayload(document, t("error.associationDepth")), ...webSearchLimit }; // v0.8.19.231, v0.8.19.233, T210
    Object.assign(cognition, groupDirectReply, consultModels.payload()); // v0.8.19.130: consultModels
    return { cognition, webSearch };
}
/** v0.8.19.229 (from cognitionPayload, rule B): the Active Context's chunks, within the type's limits (else an error). */
function formActiveChunks(type) {
    const activeChunks = Number($("#character-active-chunks").value), family = familyFor(type), human = family === "human", prosthetic = family === "prosthetic";
    const min = human ? 5 : 0, max = human ? 9 : (prosthetic ? 18 : 64);
    const key = human ? "error.humanActiveChunks" : prosthetic ? "error.prostheticActiveChunks" : "error.syntheticActiveChunks";
    if (!Number.isInteger(activeChunks) || activeChunks < min || activeChunks > max) throw new Error(t(key));
    return activeChunks;
}
/** v0.8.19.229 (from cognitionPayload, rule B): autonomous research: its threshold, interval, switch, hours and (v0.8.19.229) temperament. */
function researchCognition(type) {
    const thresholdText = $("#character-research-threshold").value, threshold = Number(thresholdText);
    if (!thresholdText.trim() || !Number.isFinite(threshold) || threshold < 0 || threshold > 1) throw new Error(t("error.researchThreshold"));
    const interval = Number($("#character-research-interval").value); if (!Number.isInteger(interval) || interval < 1 || interval > 120) throw new Error(t("error.researchInterval"));
    const cognition = {};
    if (threshold !== 0.5) cognition.researchThreshold = threshold;
    if (interval !== 30) cognition.researchIntervalMinutes = interval;
    if ($("#character-research-enabled").checked) cognition.researchEnabled = true; // v0.8.15.9: OFF is the default
    Object.assign(cognition, researchHours(type));
    return { ...cognition, ...researchTemperamentPayload(document, type, (key) => t(`error.${key}`)) };
}
/** v0.8.19.229 (from cognitionPayload, rule B): the research hours (a Synthetic researches all day: none). */
function researchHours(type) {
    if (type === "synthetic") return {};
    const start = $("#character-research-start-time").value, end = $("#character-research-end-time").value, valid = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/u;
    if (!valid.test(start) || !valid.test(end) || start === end) throw new Error(t("error.researchHours"));
    return { ...(start !== "08:00" ? { researchStartTime: start } : {}), ...(end !== "21:00" ? { researchEndTime: end } : {}) };
}
/** v0.8.19.229 (from cognitionPayload, rule B): the memories' sizes and switches (a default is not written). */
function memoryCognition(activeChunks, liveMessages) {
    const cognition = {};
    if (activeChunks !== 7) cognition.activeChunks = activeChunks;
    if (liveMessages !== 24) cognition.liveMessages = liveMessages;
    if (!$("#character-episodic-memory").checked) cognition.episodicMemory = false;
    if (!$("#character-long-memory").checked) cognition.longTermMemory = false;
    if ($("#character-jsonl-direct").checked) cognition.jsonlDirectAccess = true;
    if (!$("#character-semantic-knowledge").checked) cognition.semanticKnowledge = false; // v0.8.15.18: ON is the default
    if (!$("#character-acquired-identity").checked) cognition.acquiredIdentity = false;
    return cognition;
}
/** Autonomous research needs Web Search (as in Heaven's Door). */
function confirmResearchWebSearch() {
    if (sexValue() === "ai" || !$("#character-research-enabled").checked || $("#character-web-search").checked) return true;
    if (!confirm(t("confirm.enableWebSearchForResearch"))) { $("#character-research-enabled").checked = false; updateCognitionVisibility(); return false; }
    $("#character-web-search").checked = true; updateWebSearchLimit(); return true;
}

/**
 * Card options (system_prompt / post_history_instructions), OFF by default. v0.8.10.19: a checked option shows its
 * text, editable and prefilled from a loaded card; that text is written into the new Character's card. An unchecked
 * option leaves the card's own text as it is.
 */
const CARD_OPTIONS = [["#character-card-system-prompt", "#character-card-system-prompt-text"], ["#character-card-post-history", "#character-card-post-history-text"]];
let cardOptionsFromCard = false;
function updateCardOptionTexts() { for (const [box, text] of CARD_OPTIONS) $(text).hidden = !$(box).checked; }
function renderCardOptionPlaceholders() { for (const [, text] of CARD_OPTIONS) $(text).placeholder = cardOptionsFromCard ? t("character.cardInstructionEmpty") : ""; }
function setCardOptions(systemPrompt = false, postHistory = false, card = null) {
    $("#character-card-system-prompt").checked = systemPrompt; $("#character-card-post-history").checked = postHistory;
    $("#character-card-system-prompt-text").value = card?.systemPrompt ?? ""; $("#character-card-post-history-text").value = card?.postHistoryInstructions ?? "";
    cardOptionsFromCard = Boolean(card); renderCardOptionPlaceholders(); updateCardOptionTexts();
    fillCardValues(card);
}
/** v0.8.19.227: a card read in brings its values (a card without them: empty); no card: the field is left as it is. */
function fillCardValues(card) {
    if (card) $("#character-values").value = valuesToText(card.yaori);
}
/** The texts of the checked card options, for the request (an unchecked one is not sent, so the card keeps its own). */
function cardOptionTexts() {
    return {
        ...($("#character-card-system-prompt").checked ? { systemPrompt: $("#character-card-system-prompt-text").value } : {}),
        ...($("#character-card-post-history").checked ? { postHistoryInstructions: $("#character-card-post-history-text").value } : {}),
    };
}
for (const [box] of CARD_OPTIONS) $(box).addEventListener("change", updateCardOptionTexts);
/**
 * v0.8.11.3: Akane Chat display settings, as in Heaven's Door: Active Context hover (off by default) and the Human
 * types' typing speed (seconds per character, 0..1 in 0.05 steps, default 0.1 since v0.8.19.48; the field is shown only for Human types).
 */
const DEFAULT_TYPING_SECONDS = 0.1;
function setDisplaySettings(activeContextHover = false, typingSeconds = DEFAULT_TYPING_SECONDS) {
    $("#character-active-context-hover").checked = activeContextHover === true;
    $("#character-typing-speed").value = String(typingSeconds ?? DEFAULT_TYPING_SECONDS);
    clampNumberInput($("#character-typing-speed"), String(DEFAULT_TYPING_SECONDS));
}
/** A98-01: whether the form's AI model follows the default: a new Character's does; a Yaori card says it (its own model may be the same as the default). */
let modelFollowsDefault = true;
/**
 * v0.8.19.130 (as the Embedding model's setting): an [Auto] check box first in [Cognition / Memory] and [Detailed settings]; checked,
 * the fold has a new Character's settings and hides its items (auto-mark.js). A new form starts with both checked; a Character
 * Card with settings of its own unchecks them; a change of the type applies the initial ones again while checked.
 */
function resetCreationCognition() {
    setCognition(); consultModels.set([]); $("#character-active-context-hover").checked = false;
    // T339: and the default AI model (when it is offered; else the model stays), as in the editor
    if (options.models.some((model) => model.id === options.defaultModelId)) $("#character-model").value = options.defaultModelId;
}
function resetCreationDetails() {
    setCardOptions(false, false, null); setReproductiveFields(null);
    $("#character-typing-speed").value = String(DEFAULT_TYPING_SECONDS);
    sleepField.fill({}); // T339: the age's default
}
/** T339: what follows the chosen AI model (its note, the fallback lines, the RAG limit, the searches of one utterance, the card's size against it). */
function afterModelChoice() { renderModels(); refreshCardBudget(); }
function afterCreationReset() { consultModels.set(consultModels.selected()); afterModelChoice(); updateCognitionVisibility(); updateCardOptionTexts(); updateReproductiveVisibility(); }
linkMemorySwitches($("#character-episodic-memory"), $("#character-long-memory")); // v0.8.22.73 (Q15-A)
const cognitionAuto = installAutoBox($("#character-cognition-details"), { t, reset: resetCreationCognition, after: afterCreationReset, saved: () => modelFollowsDefault,
    state: () => ({ ...cognitionPayload(), hover: $("#character-active-context-hover").checked, model: $("#character-model").value }) }); // T339: the AI model is this fold's
const detailsAuto = installAutoBox($("#character-other-details"), { t, reset: resetCreationDetails, after: afterCreationReset,
    state: () => ({ typing: $("#character-typing-speed").value, sleep: sleepField.state(), system: $("#character-card-system-prompt").checked, post: $("#character-card-post-history").checked, ...reproductivePayload() }) });
function followAutoBoxes() { cognitionAuto.follow(); detailsAuto.follow(); }
document.getElementById("character-sex").addEventListener("change", () => { cognitionAuto.reapply(); detailsAuto.reapply(); });
function displayPayload() {
    clampNumberInput($("#character-typing-speed"), String(DEFAULT_TYPING_SECONDS));
    // v0.8.15.16: never for an AI (it has no Active Context).
    // v0.8.19.227: and the card's values typed after the personality
    return { activeContextHover: sexValue() !== "ai" && $("#character-active-context-hover").checked, typingSecondsPerCharacter: Number($("#character-typing-speed").value), values: valuesFromText($("#character-values").value) };
}
/** The new-Character defaults for the current type. */
function applyDefaultSettings() {
    modelFollowsDefault = true; renderModels(""); setCognition(); setCardOptions(false, false, null); setDisplaySettings(); setReproductiveFields(null);
    sleepField.fill({}); $("#character-card-greeting-choice").value = "first"; // T339
}
/**
 * v0.8.15.167: the body / reproductive settings of the new Character (new-character-settings.ts normalizeReproductive), back
 * after v0.8.13.61 took them out with the switch that turned them on. Shown only when IC-Source's config/features.json has
 * reproductiveLifecycle true (options.reproductiveLifecycle; the new Character inherits it), the type has a body and the
 * birth date is 18 or more years ago (the server decides for sure). An artificial body has the cycle only.
 */
const $r = (id) => $(`#character-reproductive-${id}`);
function isAdultBirthDate(birthDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(birthDate)) return false;
    const today = screenDate();
    const year = Number(birthDate.slice(0, 4)) + 18; const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const birthday = birthDate.slice(5) === "02-29" && !leap ? `${String(year).padStart(4, "0")}-03-01` : `${String(year).padStart(4, "0")}${birthDate.slice(4)}`;
    return birthday <= today;
}
function reproductiveShape() {
    const type = sexValue();
    if (!optionsLoaded || options.reproductiveLifecycle !== true || !isAdultBirthDate($("#character-birth-date").value)) return null;
    if (type === "female" || type === "male" || type === "diverse") return type;
    if (type === "prosthetic" || type === "synthetic") return "artificial";
    return null;
}
function updateReproductiveVisibility() {
    const shape = reproductiveShape();
    $r("section").hidden = shape === null;
    if (shape === null) return;
    const femaleStage = shape === "female" || shape === "diverse" ? $r("female-stage").value : "";
    $r("artificial-note").hidden = shape !== "artificial";
    $r("female-stage-field").hidden = !(shape === "female" || shape === "diverse");
    $r("male-stage-field").hidden = !(shape === "male" || shape === "diverse");
    $r("adult-pre-menarche-field").hidden = femaleStage !== "pre_menarche";
    $r("cycle-block").hidden = !(shape === "artificial" || femaleStage === "reproductive");
    $r("pregnancy-block").hidden = femaleStage !== "reproductive";
    $r("menopause-block").hidden = !(femaleStage === "reproductive" || femaleStage === "post_menopause");
}
function setReproductiveFields(reproductive, sex = sexValue()) {
    const r = reproductive ?? {};
    setStageFields(r, sex);
    setCycleFields(r.menstrualCycle);
    setPregnancyFields(r.pregnancy);
    setMenopauseFields(r.menopause);
    updateReproductiveVisibility();
}
/** T54 (from setReproductiveFields): the female and male stages (a card of one sex keeps its stage under stage). */
function setStageFields(r, sex) {
    $r("female-stage").value = (sex === "female" ? r.stage : r.femaleStage) ?? "";
    $r("male-stage").value = (sex === "male" ? r.stage : r.maleStage) ?? "";
    $r("adult-pre-menarche").checked = r.adultPreMenarcheConfirmed === true;
}
/** T54 (from setReproductiveFields): the menstrual cycle fields. */
function setCycleFields(cycle) {
    $r("cycle-enabled").checked = cycle ? cycle.enabled !== false : false;
    $r("cycle-baseline").value = cycle?.baselineDay1 ?? "";
    $r("cycle-days").value = String(cycle?.cycleDays ?? 28);
}
/** T54 (from setReproductiveFields): the pregnancy fields. */
function setPregnancyFields(pregnancy) {
    $r("pregnancy-active").checked = pregnancy?.active === true;
    $r("pregnancy-started").value = pregnancy?.startedOn ?? "";
    $r("pregnancy-duration").value = String(pregnancy?.durationDays ?? 280);
}
/** T54 (from setReproductiveFields): the menopause fields. */
function setMenopauseFields(menopause) {
    $r("menopause-enabled").checked = menopause ? menopause.enabled !== false : false;
    $r("menopause-started").value = menopause?.startedOn ?? "";
    $r("menopause-ends").value = menopause?.endsOn ?? "";
}
/** What the creation sends as settings.reproductive (the server validates it); nothing while the section is hidden. */
function reproductivePayload() {
    const shape = reproductiveShape();
    if (shape === null) return {};
    if (shape === "artificial") {
        const menstrualCycle = enteredCycle();
        return menstrualCycle ? { reproductive: { menstrualCycle } } : {};
    }
    if (shape === "male") return $r("male-stage").value ? { reproductive: { stage: $r("male-stage").value } } : {};
    const femaleStage = $r("female-stage").value;
    const r = { ...humanStages(shape, femaleStage), ...femaleStageRecords(femaleStage) };
    return Object.keys(r).length ? { reproductive: r } : {};
}
/** The stage fields of a female or diverse character, with the adult confirmation of a pre-menarche stage. */
function humanStages(shape, femaleStage) {
    const r = {};
    if (shape === "female" && femaleStage) r.stage = femaleStage;
    if (shape === "diverse") { if (femaleStage) r.femaleStage = femaleStage; if ($r("male-stage").value) r.maleStage = $r("male-stage").value; }
    if (femaleStage === "pre_menarche" && $r("adult-pre-menarche").checked) r.adultPreMenarcheConfirmed = true;
    return r;
}
/** The cycle, pregnancy and menopause records the female stage allows, each only when one of its fields is set. */
function femaleStageRecords(femaleStage) {
    const r = {};
    if (femaleStage === "reproductive") {
        const menstrualCycle = enteredCycle();
        if (menstrualCycle) r.menstrualCycle = menstrualCycle;
        const pregnancy = enteredPregnancy();
        if (pregnancy) r.pregnancy = pregnancy;
    }
    if (femaleStage === "reproductive" || femaleStage === "post_menopause") {
        const menopause = enteredMenopause();
        if (menopause) r.menopause = menopause;
    }
    return r;
}
function enteredCycle() {
    if (!$r("cycle-baseline").value && !$r("cycle-enabled").checked) return undefined;
    return { enabled: $r("cycle-enabled").checked, baselineDay1: $r("cycle-baseline").value, cycleDays: Number($r("cycle-days").value) };
}
function enteredPregnancy() {
    if (!$r("pregnancy-started").value && !$r("pregnancy-active").checked) return undefined;
    return { active: $r("pregnancy-active").checked, startedOn: $r("pregnancy-started").value, durationDays: Number($r("pregnancy-duration").value) };
}
function enteredMenopause() {
    if (!$r("menopause-started").value && !$r("menopause-ends").value && !$r("menopause-enabled").checked) return undefined;
    return { enabled: $r("menopause-enabled").checked, startedOn: $r("menopause-started").value, endsOn: $r("menopause-ends").value };
}
for (const id of ["female-stage", "male-stage"]) $r(id).addEventListener("change", updateReproductiveVisibility);
$("#character-birth-date").addEventListener("input", updateReproductiveVisibility);
$("#character-birth-date").addEventListener("input", sleepField.followDefault); // T339

function syncType() {
    const type = sexValue(), prosthetic = type === "prosthetic";
    $("#pre-cyberization-field").hidden = !prosthetic; if (!prosthetic) $("#pre-cyberization-sex").value = "";
    $("#character-typing-speed-field").hidden = familyFor(type) !== "human";
    $("#character-sleep-field").hidden = !hasLivingBrain(familyFor(type)); // T300, T339: as in the editor
    // As in Heaven's Door: another kind of cognition starts again from the (new-Character) defaults.
    const family = familyFor(type);
    if (family !== cognitionFamily) setCognition();
    cognitionFamily = family;
    updateCognitionVisibility(); renderRag(); updateReproductiveVisibility(); // v0.8.15.167
}
// v0.8.10.12: optionally create the Character from a Character Card (its picture and card fields are kept).
let chosenCard = null;
let cardLabel = null; // [key, params] so the label follows a language change
function renderCard() { $("#card-name").textContent = cardLabel ? t(cardLabel[0], cardLabel[1]) : ""; }
function setCard(file, label = null) {
    chosenCard = file; cardLabel = label; renderCard(); $("#card-clear").hidden = !file;
}
// v0.8.10.19: the new Character's picture — chosen, cropped to 2:3 (at its own pixels, v0.8.19.77; the same cropper as Akane Chat) and
// previewed on a canvas (the page allows no blob: images). Only the picture changes; a loaded card keeps all its data.
// v0.8.10.20: chosen from the card section's header (as "Change image" in Heaven's Door); its status line says which picture is used.
let chosenImage = null, chosenImageName = "";
// v0.8.13.25: the status names a chosen picture only; what happens without one is the section's description (form.imageHint).
function renderImageStatus() { $("#character-card-status").textContent = chosenImage ? t("form.imageChosen", { file: chosenImageName }) : ""; }
async function setImage(png, name = "") {
    chosenImage = png; chosenImageName = png ? name : ""; $("#image-clear").hidden = !png; renderImageStatus();
    const canvas = $("#image-preview"), context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height); canvas.hidden = !png;
    if (!png) return;
    const bitmap = await createImageBitmap(png);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close?.();
}
$("#image-choose").addEventListener("click", () => $("#image-file").click());
$("#image-clear").addEventListener("click", () => { void setImage(null); });
$("#image-file").addEventListener("change", async () => {
    const file = $("#image-file").files?.[0]; $("#image-file").value = "";
    if (!file) return;
    const png = await cropImage(file, { t });
    if (png) await setImage(png, file.name).catch((error) => showFormError(error.message));
});
$("#card-choose").addEventListener("click", () => $("#card-file").click());
$("#card-clear").addEventListener("click", () => { setCard(null); setCardOptions($("#character-card-system-prompt").checked, $("#character-card-post-history").checked, null); void showCardInfo(null); });
/**
 * T339: Card information of the loaded card, in [Detailed settings] as in the editor: its pictures (card-info.js) and, read by the
 * server as the editor reads them, the author's notes, the sources and the dates (card-texts.js). No card: not shown.
 */
let cardInfo = null, cardInfoPicture = "";
function renderCardInfo() {
    $("#character-card-info-section").hidden = !cardInfo;
    if (!cardInfo) return;
    renderCardAssets($("#character-card-assets"), cardInfo.assets, t, cardInfoPicture);
    cardTexts.showInfo(cardInfo.card);
}
async function showCardInfo(file, assets = []) {
    cardInfo = null; cardInfoPicture = "";
    try {
        if (file) {
            const card = await fileToBase64(file);
            cardInfoPicture = `data:image/png;base64,${card}`; // the card's own picture (its main icon), as a data: image (the page shows no blob: images)
            cardInfo = { assets, card: (await apiJson("/api/new-character/card-info", { method: "POST", body: JSON.stringify({ card }) })).card };
        }
    } catch (error) { showFormError(error.message); }
    renderCardInfo();
}
/**
 * A Yaori card: birth date and type come from it too (its ID never: the new Character always gets a new ID); its other Yaori
 * settings are taken over by the new Character when it creates its own card. v0.8.22.73: out of the card's handler (R24).
 */
function fillFromYaoriCard(yaori) {
    if (/^\d{4}-\d{2}-\d{2}$/u.test(yaori.birthDate)) $("#character-birth-date").value = yaori.birthDate;
    const sex = yaori.sex;
    if ([...$("#character-sex").options].some((option) => option.value === sex)) { $("#character-sex").value = sex; syncType(); }
    if (sex === "prosthetic") $("#pre-cyberization-sex").value = yaori.preCyberizationSex;
    // v0.8.10.18: its settings fill the form (the model only when it can be used here; A98-01: one that follows the default has the default here).
    modelFollowsDefault = yaori.modelFollowsDefault === true;
    renderModels(modelFollowsDefault ? "" : yaori.model);
    // v0.8.15.9: a setting the card does not have shows the new-Character default.
    const own = yaori.cognition && typeof yaori.cognition === "object" ? yaori.cognition : {};
    setCognition({ ...NEW_CHARACTER_COGNITION, ...own }, yaori.webSearch ?? true);
    alignMemorySwitches($("#character-episodic-memory"), $("#character-long-memory")); // v0.8.22.73: as the Character will be made (Q15-A)
    fillYaoriDetails(yaori, own);
}
/** T339 (from the card's handler, R24): a Yaori card's [Detailed settings]: the display settings, the sleep hours, how a new chat starts, the body. */
function fillYaoriDetails(yaori, cognition) {
    setDisplaySettings(yaori.activeContextHover === true, yaori.typingSecondsPerCharacter);
    sleepField.fill(cognition); // after the card's date of birth: the times the card does not have are the age's default
    $("#character-card-greeting-choice").value = yaori.cardGreetingChoice === true ? "choice" : "first";
    setReproductiveFields(yaori.reproductive ?? null, yaori.sex ?? sexValue()); // v0.8.15.167
}
$("#card-file").addEventListener("change", async () => {
    const file = $("#card-file").files?.[0]; $("#card-file").value = "";
    if (!file) return;
    const chosen = await chooseCardFile(file); // T279
    if ("error" in chosen) { setCard(null, ["form.cardInvalid", { file: file.name }]); return; }
    const card = chosen.read;
    $("#character-name").value = card.name.slice(0, 80); $("#character-description").value = card.description;
    $("#character-personality").value = card.personality; $("#character-first-mes").value = card.firstMes;
    cardTexts.load(card.fields); refreshCardBudget(); updateExport(); // T339: its nickname, scenario and greetings
    // v0.8.15.19 (B2): the type is the card's; a card without one (any card that is not a Yaori card, or a Yaori card
    // without sex) is created as Not set (unspecified), whatever was chosen before.
    $("#character-sex").value = "unspecified"; syncType();
    applyDefaultSettings();
    if (card.yaori) fillFromYaoriCard(card.yaori);
    setCardOptions(card.yaori?.cardSystemPrompt === true, card.yaori?.cardPostHistoryInstructions === true, card);
    void showCardInfo(chosen.file, card.assets); // T339: Card information
    setCard(chosen.file, [card.yaori ? "form.cardLoadedYaori" : "form.cardLoaded", { file: file.name, name: card.name }]);
    followAutoBoxes(); // v0.8.19.130: a card with settings of its own unchecks [Auto]
});
$("#character-sex").addEventListener("change", syncType);
$("#character-model").addEventListener("change", () => { renderModelRoute(); fitRagToModel(); refreshCardBudget(); });
for (const input of [$("#character-model"), $("#character-web-search")]) input.addEventListener("change", updateWebSearchLimit); // T210
// v0.8.15.156 (a Character Card that alone does not fit the LLM gets a warning with the recommended size when it is edited, based on the chosen AI model's limit and worded as the limit for this AI model): the card's size (personality and description) against the
// chosen AI model (card-budget.ts), on each change of the texts or the model.
let cardBudgetTimer = null, cardBudgetRequest = 0;
function showCardBudget(result) {
    const note = $("#character-card-budget"), level = result?.level ?? null;
    note.hidden = !level; note.classList.toggle("error", level === "over");
    if (!level) { note.textContent = ""; return; }
    const number = (value) => Number(value).toLocaleString(formatLocale(currentLocale));
    note.textContent = t(level === "over" ? "cardBudget.over" : "cardBudget.large", { model: result.model, limit: number(result.limitChars), recommended: number(result.recommendedChars), chars: number(result.cardChars) });
}
function refreshCardBudget() {
    clearTimeout(cardBudgetTimer);
    cardBudgetTimer = setTimeout(async () => {
        const model = $("#character-model").value;
        if (!model) { showCardBudget(null); return; }
        const request = ++cardBudgetRequest;
        try {
            const result = await apiJson("/api/card-budget", { method: "POST", body: JSON.stringify({ model, entries: creationModelEntries, description: $("#character-description").value, personality: $("#character-personality").value, values: valuesFromText($("#character-values").value), scenario: $("#character-card-scenario").value }) }); // T339: the scenario counts, as in the editor
            if (request === cardBudgetRequest) showCardBudget(result);
        } catch { if (request === cardBudgetRequest) showCardBudget(null); }
    }, 400);
}
for (const id of ["#character-description", "#character-personality", "#character-values", "#character-card-scenario"]) $(id).addEventListener("input", refreshCardBudget);
// v0.8.15.80: [Detailed settings] of the selected AI model (and, from the dialog, of its Aux model). The new
// Character does not exist yet: the form keeps the saved settings (creationModelEntries, the entries of a request) and
// sends them with the creation; Gold Experience shows IC-Source's entry with them and checks a save, writing nothing.
let creationModelEntries = [];
let modelDetailsDialog = null;
async function modelDetailsRequest(url, options = {}) {
    if (askedForReal(url)) return apiJson(url, options); // v0.8.16.3: "Install on this PC" asks this server for real
    // v0.8.18.11: a custom AI model is made from IC-Source's entry with what the form keeps (and written into IC-Source for real)
    if (url.startsWith("/api/custom-models")) return apiJson(url, options.method === "POST" ? { ...options, body: JSON.stringify({ ...JSON.parse(options.body), entries: creationModelEntries, servers: creationImageServers }) } : options);
    const body = { model: new URL(url, location.href).searchParams.get("model") ?? "", entries: creationModelEntries, servers: creationImageServers }; // v0.8.18.11: an entry may name a typed image server
    if (options.method === "PUT") body.fields = JSON.parse(options.body).fields;
    const result = await apiJson("/api/model-details", { method: "POST", body: JSON.stringify(body) });
    if (options.method === "PUT") { creationModelEntries = result.entries; formTouched = true; renderModels(); /* v0.8.15.175: a URL typed for a local LLM takes "(URL not set)" off */ }
    return result.details;
}
// v0.8.15.137 (the AI model details of HD and GE get the Embedding model too): the Embedding model at the bottom,
// as in Akane Chat's editor (embedding-editor.js; the same file). The form keeps the choice (creationEmbedding) and sends
// it with the creation; Gold Experience shows IC-Source's Embedding model with it and checks a save, writing nothing.
let creationEmbedding = null;
// v0.8.15.139: of the AI model whose [Detailed settings] it is (?model=); the form keeps every change (for any of its AI models).
async function embeddingRequest(url, options = {}) {
    if (url.endsWith("/check")) return apiJson("/api/embedding/check", { method: "POST", body: options.body });
    const model = new URL(url, location.href).searchParams.get("model") ?? "";
    const result = await apiJson("/api/embedding", { method: "POST", body: JSON.stringify({ model, choice: creationEmbedding, ...(options.method === "PUT" ? { save: JSON.parse(options.body) } : {}) }) });
    if (options.method === "PUT") { creationEmbedding = result.choice; formTouched = true; }
    return result.view;
}
$("#character-model-details").addEventListener("click", async () => {
    const model = $("#character-model").value;
    if (!model) return;
    modelDetailsDialog ??= createModelDetailsDialog({ t, request: modelDetailsRequest });
    showFormError("");
    try {
        // v0.8.15.138 (SA137-03): loaded by the dialog's open (an earlier open still loading then shows nothing).
        // v0.8.15.176: the one loader every screen uses (the Embedding model, the image model with [Draw a test picture], the image servers)
        const extra = async () => loadModelDetailsSections({ t, apiJson: detailsSectionRequest, model, loadEmbeddingSection, imageModelNote: t("character.imageModelCreationNote"), urls: { embedding: "/embedding", imageModel: "/image-model", imageServers: "/image-servers", setup: "/api/admin/local-setup" } }); // v0.8.16.3: the setups run by Gold Experience (this PC)
        // v0.8.18.11: saved under another name, a custom AI model (in IC-Source, so offered here, and given to every Character), chosen for the new one
        const saved = async (_details, change = {}) => {
            const skipped = (change.skipped ?? []).map((item) => `${item.name} (${item.reason})`);
            if (change.created || change.deleted) {
                await loadOptions();
                if (change.created) { $("#character-model").value = change.created; renderModels(change.created); }
            }
            const line = change.created ? t("modelDetails.customCreated", { name: change.details?.label ?? "" }) : change.deleted ? t("modelDetails.customDeleted") : t("modelDetails.savedCreation");
            showMessage(skipped.length ? `${line}\n${t("modelDetails.customSkipped", { names: skipped.join(", ") })}` : line, skipped.length > 0);
        };
        await modelDetailsDialog.open(`/model-details?model=${encodeURIComponent(model)}`, saved, { note: t("modelDetails.creationNote"), urlFor: (id) => `/model-details?model=${encodeURIComponent(id)}`, extra, setupUrl: "/api/admin/local-setup", customUrl: "/api/custom-models" });
    } catch (error) { showFormError(error.message); }
});
$("#character-research-enabled").addEventListener("change", updateCognitionVisibility);
function resetForm() {
    setCard(null); void setImage(null);
    for (const id of ["#character-name", "#character-birth-date", "#character-personality", "#character-description", "#character-first-mes", "#character-values"]) $(id).value = "";
    cardTexts.load({}); void showCardInfo(null); // T339: the nickname, the scenario, the greetings; Card information
    ragDocuments = []; ragShowMessage("");
    creationModelEntries = []; // v0.8.15.80
    creationEmbedding = null; // v0.8.15.137
    creationImageServers = null; // v0.8.15.176
    $("#character-sex").value = "unspecified"; syncType(); applyDefaultSettings(); followAutoBoxes(); // v0.8.19.130
    void loadVenues(); updateExport(); // v0.8.18.10
    formTouched = false;
}

// v0.8.18.10 (Heaven's Door's full "+ Add" gets [Social networks and boards] and the export): as Akane Chat's "+ Add".
// [Social networks and boards]: kept in the form (the venue editor's pending way) and sent with the creation (creation.ts venueEnvValues).
const venueEditor = installVenueEditor({ t, apiJson, base: () => "" });
$("#venue-cancel").addEventListener("click", () => $("#venue-dialog").close());
async function loadVenues() {
    try { venueEditor.loadPending((await apiJson("/api/new-character/venues")).venues); }
    catch { venueEditor.loadPending([]); } // the section stays hidden
}
// [Export]: a Character Card PNG of what the form holds: the chosen picture, else the card read in, else the default picture.
const exportButton = $("#character-card-export");
function updateExport() { exportButton.disabled = creating || !$("#character-name").value.trim(); }
$("#character-name").addEventListener("input", updateExport);
exportButton.addEventListener("click", async () => {
    const name = $("#character-name").value.trim();
    if (!name) return;
    exportButton.disabled = true;
    try {
        let picture = chosenImage ? await chosenImage.arrayBuffer() : chosenCard ? await chosenCard.arrayBuffer() : null;
        if (!picture) {
            const response = await fetch("/api/new-character/default-card.png", { cache: "no-store" });
            if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
            picture = await response.arrayBuffer();
        }
        const png = buildCardPng(picture, chosenCard ? await chosenCard.arrayBuffer() : null, {
            name, description: $("#character-description").value, personality: $("#character-personality").value, firstMes: $("#character-first-mes").value,
            birthDate: $("#character-birth-date").value, sex: $("#character-sex").value, preCyberizationSex: $("#character-sex").value === "prosthetic" ? $("#pre-cyberization-sex").value : "", model: $("#character-model").value, cardValues: valuesFromText($("#character-values").value), ...cardTexts.values() }); // T339: and the nickname, the scenario and the greetings
        const url = URL.createObjectURL(new Blob([png], { type: "image/png" }));
        const link = document.createElement("a"); link.href = url; link.download = `${name.replace(/[\\/:*?"<>|]+/gu, "_")}.png`;
        document.body.append(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) { showFormError(t("status.failed", { message: error.message })); }
    finally { updateExport(); }
});

async function waitForCharacter(instanceId) {
    const until = Date.now() + CHARACTER_START_WAIT_MS;
    while (Date.now() < until) {
        await delay(1500);
        try { if ((await apiJson(`/api/characters/${encodeURIComponent(instanceId)}/status`)).connected === true) return true; }
        catch { /* Gold Experience or Akane Chat busy; keep waiting */ }
    }
    return false;
}
const problemText = (problem) => t(`problem.${problem.code}`, problem.params ?? {});
let creating = false;
showRefusedFields($("#create-form")); // T336
$("#create-form").addEventListener("submit", async (event) => {
    event.preventDefault(); if (creating) return;
    const body = creationBody(); if (!body) return;
    const card = chosenCard, image = chosenImage;
    showMessage(""); showFormError("");
    if (!await watch.ready()) { showFormError([t("status.failed", { message: watch.notDone() }), t("status.nothingChanged")].join("\n")); return; }
    // v0.8.18.10: the venue section's buttons keep the state its editor gives them; [Export] follows the name (updateExport).
    const controls = [...$("#create-form").querySelectorAll("input, select, textarea, button")].filter((control) => !control.closest("#character-venue-section"));
    creating = true; for (const control of controls) control.disabled = true;
    showProgress(t("status.creating", { name: body.name }));
    try { await createCharacter(body, card, image); }
    catch (error) { creationFailed(error); }
    finally {
        creating = false; for (const control of controls) control.disabled = false;
        updateExport();
        void refreshInfo();
    }
});

/**
 * v0.8.23.71 (R24, T54: the form's submit handler, 21, by its roles): what the form asks Gold Experience to make; null when
 * it is not to be sent (web search for research not confirmed, or a setting that cannot be read: its error is shown).
 */
function creationBody() {
    // v0.8.13.16: no ID is asked for; Gold Experience makes one.
    const body = { name: $("#character-name").value.trim(), birthDate: $("#character-birth-date").value, sex: $("#character-sex").value };
    // v0.8.10.18: the settings (the form wins over a Yaori card's own settings; it was prefilled from them).
    if (!confirmResearchWebSearch()) return null;
    try { addCreationSettings(body); } catch (error) { showFormError(error.message); return null; }
    if (body.sex === "prosthetic" && $("#pre-cyberization-sex").value) body.preCyberizationSex = $("#pre-cyberization-sex").value;
    const description = $("#character-description").value; if (description.trim()) body.description = description;
    // v0.8.10.13: sent as they are (may be empty); prefilled from a SillyTavern card, so the form wins.
    body.personality = $("#character-personality").value; body.firstMes = $("#character-first-mes").value;
    Object.assign(body, cardTexts.values()); // T339: the nickname, the scenario and the greetings (the form was filled from a loaded card, so it wins)
    return body;
}

/** T339: the form's cognition with the sleep hours of [Detailed settings] (a Human or Prosthetic Character's; the age's default is not written). */
function creationCognition() {
    const payload = cognitionPayload();
    if (hasLivingBrain(familyFor(sexValue()))) Object.assign(payload.cognition, sleepField.payload());
    return payload;
}

/** v0.8.23.71 (R24, T54): the settings, card texts, RAG documents, models, image servers and venues of the form, into `body`. */
function addCreationSettings(body) {
    body.settings = { model: $("#character-model").value, ...creationCognition(), cardGreetingChoice: $("#character-card-greeting-choice").value === "choice", // T339: how a new chat starts
        ...(cognitionAuto.checked() ? { modelFollowsDefault: true } : {}), // T339: [Auto] of Cognition / Memory: the AI model follows the default AI model
        cardSystemPrompt: $("#character-card-system-prompt").checked, cardPostHistoryInstructions: $("#character-card-post-history").checked, ...displayPayload(), ...reproductivePayload() };
    Object.assign(body, cardOptionTexts()); // v0.8.10.19: written into the new Character's card
    Object.assign(body, ragPayload()); // v0.8.15.13: the first RAG documents
    if (creationModelEntries.length) body.modelDetails = creationModelEntries; // v0.8.15.80: the [Detailed settings] saved in the form
    if (creationEmbedding) body.embedding = creationEmbedding; // v0.8.15.137: and its Embedding model
    if (creationImageServers) body.imageServers = creationImageServers; // v0.8.15.176: and the local image servers typed there
    const venues = venueEditor.pendingVenues(); if (venues.length) body.venues = venues; // v0.8.18.10
}

/** v0.8.23.71 (R24, T54): Gold Experience makes the Character (with its card and picture) and starts it; then it is waited for. */
async function createCharacter(body, card, image) {
    if (card) body.card = await fileToBase64(card);
    if (image) body.image = await fileToBase64(image);
    const created = await apiJson("/api/characters?level=full", { method: "POST", body: JSON.stringify(body) }); // v0.8.19.2: this page is the whole form
    resetForm();
    if (!created.started) { showProgress(""); showMessage(t("status.startFailed", { name: body.name, id: created.instanceId, message: created.startError || "", script: created.startScript ?? "" }), true); return; }
    showProgress(t("status.waiting", { name: body.name }));
    const connected = await waitForCharacter(created.instanceId);
    showProgress("");
    afterCreated(body.name, created.instanceId, connected); // v0.8.19.127
}

/** v0.8.23.71 (R24, T54): making the Character failed: why (Gold Experience's problems, or the error), and nothing changed. */
function creationFailed(error) {
    showProgress("");
    const reasons = (error.problems ?? []).map(problemText);
    showFormError([t("status.failed", { message: reasons.length ? reasons.join(" ") : error.message }), t("status.nothingChanged")].join("\n"));
    watch.failed(error);
}

/** The Character made: said here (v0.8.19.127: in a popup, one that answers closes the popup and the Settings page says it) */
function afterCreated(name, instanceId, connected) {
    const message = t(connected ? "status.created" : "status.startTimeout", { name, id: instanceId });
    showMessage(message, !connected);
    if (POPUP && connected) closePopup({ created: instanceId, message });
}

let localeChange = Promise.resolve();
/** v0.8.19.15: the language of [UI language] ("Auto": the browser's; another one than the server's is sent). */
function settingLocale(state) {
    return i18n.uiLocaleOfSetting(state, (code) => apiJson("/api/ui/locale/auto", { method: "PUT", body: JSON.stringify({ locale: code }) }));
}

// v0.8.13.16: one language for every screen. A language chosen on another screen applies here when this tab comes
// back to the front.
function followSharedLocale() {
    if (document.hidden) return;
    localeChange = localeChange.then(async () => {
        const locale = await settingLocale(await apiJson("/api/ui/locale")); // v0.8.19.15: "Auto" too
        if (locale && locale !== currentLocale) { await loadTranslations(locale); render(); }
    }).catch(() => undefined);
}
window.addEventListener("focus", followSharedLocale);
document.addEventListener("visibilitychange", followSharedLocale);

// v0.8.13.24: "Show descriptions" (off by default), one switch for Gold Experience, Heaven's Door and Akane Chat's
// editor (Akane Chat keeps it). Off hides the fixed description texts; statuses and messages stay.
function applyShowHints(show) { document.body.classList.toggle("hints-off", !show); $("#show-hints").checked = show; }
function followSharedHints() {
    if (document.hidden) return;
    apiJson("/api/ui/hints").then(({ show }) => applyShowHints(show === true)).catch(() => undefined);
}
$("#show-hints").addEventListener("change", (event) => {
    const show = event.target.checked; applyShowHints(show);
    apiJson("/api/ui/hints", { method: "PUT", body: JSON.stringify({ show }) }).then((result) => applyShowHints(result.show === true)).catch(() => undefined);
});
window.addEventListener("focus", followSharedHints);
document.addEventListener("visibilitychange", followSharedHints);
followSharedHints();

// v0.8.13.8.5: the × button quits at once (no confirmation), like the window's own close button. v0.8.19.1: this page is a part
// of Heaven's Door (one program), so the button closes this page only; Heaven's Door itself is quit with its own button (a
// Character being created is finished by the server all the same).
// v0.8.19.127: in a popup, × closes the popup (closePopup)
function quitPage() {
    watch.quit(); // closed by the user: the server is not watched from this page any more
    $("#shutdown-screen-title").textContent = t("shutdown.doneTitle");
    $("#shutdown-screen-message").textContent = t("shutdown.doneMessage");
    $("#main-screen").classList.remove("active"); $("#shutdown-screen").classList.add("active");
    try { window.close(); } catch { /* a tab the user opened may refuse script-initiated close */ }
}
// v0.8.19.129: no ×; [Cancel] (top right and bottom right) does what it did
for (const cancel of document.querySelectorAll("[data-create-cancel]")) cancel.addEventListener("click", POPUP ? () => { watch.quit(); closePopup(); } : quitPage);

(async () => {
    try { info = await apiJson("/api/info"); await loadTranslations(await settingLocale(await apiJson("/api/ui/locale").catch(() => ({ locale: info.uiLocale })))); render(); syncType(); applyDefaultSettings(); await loadOptions(); void loadVenues(); updateExport(); watch.start(info.chatUrl); followAutoBoxes(); tellShown(); } // v0.8.19.130
    catch (error) { showMessage(error.message, true); }
    // Anything typed or chosen by the user (not the defaults filled in above).
    for (const type of ["input", "change"]) $("#create-form").addEventListener(type, (event) => { if (event.isTrusted) formTouched = true; });
})();
