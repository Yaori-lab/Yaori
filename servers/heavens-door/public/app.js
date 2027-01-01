import { createI18n, formatLocale, writtenText } from "./i18n-core.js";
import { screenTimeZone } from "./screen-clock.js"; // T330
import { cropImage } from "./image-crop.js";
import { clampNumberInput, installNumberRange } from "./number-range.js";
import { embeddingLines } from "./model-route.js";
import { createModelDetailsDialog, showRefusedFields } from "./model-details.js";
import { menuPlaceUnder, openScreenFrame } from "./popup-frame.js"; // v0.8.19.157: [Compare AI models] over this page (v0.8.19.133 to 156: a tab per Character)
import { followModelIcons, providerFrom, setUserIconBase, showPictureOnButton } from "./user-icons.js"; // v0.8.19.121: the user's own pictures
import { alignModelChoices, modelChoiceLabel, unknownPrice } from "./model-price.js"; // v0.8.19.50: the price in the pull-down (v0.8.19.53: its columns lined up)
import { loadModelDetailsSections } from "./image-server-editor.js"; // v0.8.15.174-176: the sections under the AI model's fields (the same file in every screen)
import { loadEmbeddingSection } from "./embedding-editor.js";
import { installVenueEditor } from "./venue-editor.js"; // v0.8.18.10: [Social networks and boards] (the same file as Akane Chat's)
import { installConsultModels } from "./consult-models.js"; // v0.8.19.115: the AI models it consults in its mind
import { installLocalAiModels } from "./local-ai-models.js"; // v0.8.19.152: the window of the local AI models from [Detailed settings]
import { NEW_CHARACTER_COGNITION, linkMemorySwitches, installAutoBox, setResearchSwitch, fillResearchTemperament, researchTemperamentPayload, setTemperamentHidden, fillRecallAvoidance, recallAvoidancePayload, fillAssociationDepth, associationDepthPayload, fillWebSearchLimit, showWebSearchLimit, webSearchLimitPayload, keepSavedWebSearchLimit } from "./auto-mark.js"; // v0.8.19.130: [Auto] of Cognition / Memory / Detailed settings
import { installConceptMap } from "./concept-map.js"; // v0.8.19.235: the Character's map of concepts (only to look at)
import { installMemorySettle } from "./memory-settle.js"; // T169: [Settle memories]
import { installGestaltView } from "./gestalt-view.js"; // v0.8.21.1: the Character's views and the mixes of its replies (only to look at)
import { installInterestTopics } from "./interest-topics.js"; // 0.9.45 (T47): the topics of its interests (only to look at)
import { installPersonasEditor } from "./personas-editor.js"; // T132: the personas of its card
import { identityNote } from "./identity-note.js"; // T335: what an identity's numbers do, under their inputs
import { CLOCK, hasLivingBrain } from "./sleep-hours.js"; // T300: who sleeps, a time as HH:MM (the same file as the Character's)
import { installSleepField } from "./sleep-field.js"; // T339 (R13): the form's bedtime and wake-up time fields
import { valuesFromText, valuesToText } from "./sillytavern-card.js"; // v0.8.18.10: [Load a Character Card] (the same file as Akane Chat's and Gold Experience's)
import { chooseCardFile } from "./card-file.js"; // T279: a PNG, CHARX or JSON card as the PNG card Yaori keeps
import { renderCardAssets } from "./card-info.js"; // T279: Card information
import { installCardTexts } from "./card-texts.js"; // T280: the nickname, scenario, greetings and the rest of Card information

// v0.8.10.18.1: number fields stay within their range (clamped, never an error).
installNumberRange(document);

const characterList = document.querySelector("#character-list");
const manageMessage = document.querySelector("#manage-message");
const characterDialog = document.querySelector("#character-dialog");
const characterForm = document.querySelector("#character-form"); showRefusedFields(characterForm); // T336
const characterDialogMessage = document.querySelector("#character-dialog-message");
const characterCardDescription = document.querySelector("#character-card-description");
// v0.8.10.13: the card's personality and first_mes, edited with the description (order: personality, description, first_mes).
const characterCardPersonality = document.querySelector("#character-card-personality");
const characterCardFirstMes = document.querySelector("#character-card-first-mes");
const characterCardValues = document.querySelector("#character-card-values"); // v0.8.19.227: the card's values (full only)
const characterCardStatus = document.querySelector("#character-card-status");
// v0.8.10.14: switches for the card's system_prompt / post_history_instructions (off by default); the texts are shown read-only.
const characterCardSystemPrompt = document.querySelector("#character-card-system-prompt");
const characterCardPostHistory = document.querySelector("#character-card-post-history");
const characterCardSystemPromptText = document.querySelector("#character-card-system-prompt-text");
const characterCardPostHistoryText = document.querySelector("#character-card-post-history-text");
// v0.8.11.3: Akane Chat display settings (stored in the Character's card): Active Context hover (off by default) and
// the Human types' typing speed in seconds per character (0..1, step 0.05, default 0.1 since v0.8.19.48).
const characterActiveContextHover = document.querySelector("#character-active-context-hover");
const characterTypingSpeed = document.querySelector("#character-typing-speed");
// v0.8.23.21 (T130): the Character's jurisdictionSwitch and its model ({ on, model, url }), given to the AI model's [Detailed settings]
// while it is on (null: not shown); the dialog saves it and keeps what it saved here.
let characterJurisdiction = null;
const DEFAULT_TYPING_SECONDS = 0.1;
// v0.8.10.15: one "Change image" button (choose, crop, applied at once) and "Export", as in Akane Chat.
const characterImageFile = document.querySelector("#character-image-file");
const characterImageChooseButton = document.querySelector("#character-image-choose");
const characterCardExportButton = document.querySelector("#character-card-export");
const characterResearchThreshold = document.querySelector("#character-research-threshold");
const characterResearchInterval = document.querySelector("#character-research-interval");
const characterResearchEnabled = document.querySelector("#character-research-enabled");
const characterResearchStartTime = document.querySelector("#character-research-start-time");
const characterResearchEndTime = document.querySelector("#character-research-end-time");
const characterLiveMessages = document.querySelector("#character-live-messages");
const characterJsonlDirect = document.querySelector("#character-jsonl-direct");
const characterActiveChunks = document.querySelector("#character-active-chunks");
const characterEpisodicMemory = document.querySelector("#character-episodic-memory");
const characterLongMemory = document.querySelector("#character-long-memory");
linkMemorySwitches(characterEpisodicMemory, characterLongMemory); // v0.8.22.73 (Q15-A)
const characterSemanticKnowledge = document.querySelector("#character-semantic-knowledge"); // v0.8.15.18: Research results
const characterAcquiredIdentity = document.querySelector("#character-acquired-identity"); // v0.8.15.18: Acquired Identity
// v0.8.15.168: a group answered without Speech Intent (the card's groupDirectReply). v0.8.18.10: shown the other way round,
// "the Aux model decides whether to speak in a group chat", checked by default (checked = groupDirectReply off).
const characterGroupAuxDecides = document.querySelector("#character-group-aux-decides");
const characterWebSearch = document.querySelector("#character-web-search");
const characterWebSearchLimit = document.querySelector("#character-web-search-limit"); // T210
const characterPreCyberizationSexField = document.querySelector("#character-pre-cyberization-sex-field");
const characterTypeLockNote = document.querySelector("#character-type-lock-note");
const characterTypeHumanNote = document.querySelector("#character-type-human-note");
const characterPreCyberizationSex = document.querySelector("#character-pre-cyberization-sex");
const characterApiKeyRule = document.querySelector("#character-key-rule");
const characterModelAvailabilityMessage = document.querySelector("#character-model-availability-message");
const characterModelRoute = document.querySelector("#character-model-route");
const characterAuxModelRoute = document.querySelector("#character-aux-route");
const characterEmbeddingRoute = document.querySelector("#character-embedding-route"); // v0.8.15.18
// v0.8.13.6: the fork (Fork) and the lineage it recorded (shown, never edited).
const characterLineageInfo = document.querySelector("#character-lineage-info");
const characterLineageDerived = document.querySelector("#character-lineage-derived");
const characterForkButton = document.querySelector("#character-fork");
const forkDialog = document.querySelector("#fork-dialog");
const forkForm = document.querySelector("#fork-form");
const forkName = document.querySelector("#fork-name");
const forkMessage = document.querySelector("#fork-message");
const manageScreen = document.querySelector(".manage-screen");
/**
 * v0.8.19.3 (the reorganization, second stage: one editor; Akane Chat's "Edit" opens this page in a new tab): with
 * ?character=<id or instance id>&level=simple|detailed|full the page is that one Character's editor (no list). Below full it
 * takes no edit session (the Character may be awake: the server chooses the road, character-api.ts) and shows only what its
 * level may change (data-level-min, style.css). Without them it is the list as before, whose editor is full. v0.8.19.127 (the
 * owner: as the other editors, Edit character): the editor is named Edit character at every level (until 0.8.19.126 Settings below full).
 */
const pageQuery = new URLSearchParams(location.search);
const PAGE_CHARACTER = pageQuery.get("character") ?? "";
const PAGE_LEVEL = PAGE_CHARACTER && ["simple", "detailed", "full"].includes(pageQuery.get("level") ?? "") ? pageQuery.get("level") : "";
/**
 * v0.8.19.127 (the Settings page is behind the editor of a Character, from the Settings page and from the burger menu):
 * ?popup=1 — this page is drawn in a frame over Heaven's Door's Settings page (settings/popup-frame.js): the editor alone on a
 * see-through page (style.css html.in-popup). Closing the editor, or the page failing to open it, tells the Settings page, which
 * takes the frame away.
 */
const PAGE_POPUP = Boolean(PAGE_LEVEL) && pageQuery.get("popup") === "1" && window.parent !== window;
if (PAGE_POPUP) document.documentElement.classList.add("in-popup");
/**
 * v0.8.19.127: tells the page that holds this page's frame what became of the editor ({ closed, message, error }). v0.8.19.128 (the
 * owner: the burger menu's [Edit] a popup over the chat page): that page is the Settings page or Akane Chat's chat page, another
 * origin, so the message goes to any origin: only those two may frame this page (server.ts frame-ancestors) and it says only that
 * the editor closed.
 */
function tellPopupHost(answer) { window.parent.postMessage({ yaoriPopup: answer }, "*"); }
/**
 * v0.8.19.157 (tabs only for the chat, Settings and AI Model Activity; Heaven's Door over the Settings page): ?overlay=1 —
 * this page (the Characters) is drawn over the Settings page (popup-frame.js openScreenFrame); it says { shown } once drawn, and its
 * [Chat] takes it away ({ closed, chat }: v0.8.19.218, backToChat).
 */
const PAGE_OVERLAY = !PAGE_LEVEL && pageQuery.get("overlay") === "1" && window.parent !== window;
function followOverlayHost() { if (PAGE_OVERLAY) tellPopupHost({ shown: true }); }
/**
 * v0.8.19.218: Akane Chat's burger button at the top left, when the chat page is under the Settings page this page is drawn over
 * (&burger=1, settings/app.js): a press says where the button is ({ menu: { start, top } }; the screens fill the window, so the place
 * is the same in the chat page), and the chat page shows its burger menu there.
 */
const CHAT_MENU = PAGE_OVERLAY && pageQuery.get("burger") === "1";
function askChatMenu(event) { tellPopupHost({ menu: menuPlaceUnder(event.currentTarget) }); }
document.querySelector("#chat-menu-open").hidden = !CHAT_MENU;
document.querySelector("#chat-menu-open").addEventListener("click", askChatMenu);
/**
 * v0.9.4 (T201: as on the Settings page): with the burger, the burger menu's Settings, update and power icons at the left of the
 * bottom row. Settings takes this screen away and leaves the Settings page under it ({ closed }, no chat); update and power ask the
 * chat page for its update and Quit windows ({ menuAction }: the Settings page passes it on, settings/app.js).
 */
const MENU_ICON_ANSWERS = { "#menu-settings": { closed: true }, "#menu-update": { menuAction: "update" }, "#menu-shutdown": { menuAction: "shutdown" } };
for (const [id, answer] of Object.entries(MENU_ICON_ANSWERS)) {
    const button = document.querySelector(id);
    button.hidden = !CHAT_MENU;
    button.addEventListener("click", () => { tellPopupHost(answer); });
}
let pageRoad = ""; // the road the page's Character takes: "character" (it is awake and changes itself) or "files"

let adminConfig = null;
let characterEditorBaseline = null;
/**
 * v0.8.19.158 (Always on in the Character editor; a Character checked so is never stopped automatically): kept by Akane Chat
 * with the registration (its /api/admin/characters/<id>/always-on, through this program's /api/chat); read when the editor opens,
 * saved with [Save]. Akane Chat not answering: shown unchecked and cannot be changed.
 */
const characterAlwaysOn = document.querySelector("#character-always-on");
let alwaysOnLoaded = null;
const alwaysOnUrl = (id) => `/api/chat/api/admin/characters/${encodeURIComponent(id)}/always-on`;
async function loadAlwaysOn(id) {
    alwaysOnLoaded = null; characterAlwaysOn.checked = false; characterAlwaysOn.disabled = true;
    try { alwaysOnLoaded = (await apiJson(alwaysOnUrl(id))).alwaysOn === true; characterAlwaysOn.checked = alwaysOnLoaded; characterAlwaysOn.disabled = false; }
    catch { /* Akane Chat does not answer, or the Character is not registered */ }
}
async function saveAlwaysOn(id) {
    if (alwaysOnLoaded === null || characterAlwaysOn.checked === alwaysOnLoaded) return;
    await apiJson(alwaysOnUrl(id), { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ alwaysOn: characterAlwaysOn.checked }) });
    alwaysOnLoaded = characterAlwaysOn.checked;
}
let characterCardLoadedFile = "";
let characterCardSavedDescription = "";
let characterCardSavedPersonality = "";
let characterCardSavedFirstMes = "";
let characterEditorSaving = false;
let characterEditSession = null;
let characterEditBeat = null;
let characterEditorOriginalModel = "";
let characterModelOptions = [];
/** T339: the default AI model the server tells with the list (the settings' default AI model when it is offered): what [Auto] of Cognition / Memory chooses. */
let characterDefaultModelId = "";
/** T339: the Character's own switch as it was read: its AI model follows the default AI model of the settings (it was saved with [Auto] of Cognition / Memory checked). */
let characterModelFollowsDefault = false;
function characterModelList() { return characterModelOptions; }
setUserIconBase("/api/chat"); // v0.8.19.123: the pictures are Akane Chat's (kept once, beside the originals)
installLocalAiModels(); // v0.8.19.152
followModelIcons(document.querySelector("#character-model"), providerFrom(characterModelList)); // v0.8.19.121: plain until a picture is set
let characterRouteModels = [];
let characterEmbedding = []; // v0.8.15.18: the Embedding model (embedding-summary.ts)
// v0.8.15.175: the image model is chosen in the AI model's [Detailed settings] (the row after the Embedding model), not in the form.
// v0.8.18.11 (the AI model is the whole set): it is a field of the AI model's entry, saved with the Details.
let characterModelOptionsRequest = 0;
let characterCognitionFamily = "human";
// v0.8.10.17: the type as loaded.
let characterLoadedSex = "";
let characterSelectedSex = "";
const HUMAN_TYPES = ["male", "female", "diverse"];
const characterTypeChanging = () => characterLoadedSex !== "" && document.querySelector("#character-sex").value !== characterLoadedSex;
// v0.8.13.1: cyberization (Human -> Prosthetic, one way) keeps the memory settings.
const characterCyberizing = () => HUMAN_TYPES.includes(characterLoadedSex) && document.querySelector("#character-sex").value === "prosthetic";
// v0.8.13.22: a type that is not set (Not set) is set once to male / female / diverse; that is not a sex change.
const characterSettingType = () => characterLoadedSex === "unspecified" && HUMAN_TYPES.includes(document.querySelector("#character-sex").value);
const characterAiToSynthetic = () => characterLoadedSex === "ai" && document.querySelector("#character-sex").value === "synthetic";
// v0.8.15.169: a Prosthetic can become a Synthetic (once; never back). Its cyberization stays as history.
const characterProstheticToSynthetic = () => characterLoadedSex === "prosthetic" && document.querySelector("#character-sex").value === "synthetic";
/**
 * v0.8.15.167: the body / reproductive settings in Detailed settings (character-store.ts normalizeReproductive), back after
 * v0.8.13.61 took them out with the switch that turned them on. They are shown only for a Character whose
 * config/features.json has reproductiveLifecycle true and whose type has a body (nothing here turns them on), with the
 * type as it was loaded (while a type change is pending the server decides what stays), a birth date, and no earlier
 * type change (that Character has no reproductive function any more). An artificial body has the cycle only.
 */
let characterLoadedReproductiveLifecycle = false;
let characterLoadedSexChanged = false;
const $r = (id) => document.querySelector(`#character-reproductive-${id}`);
function reproductiveShape() {
    const type = document.querySelector("#character-sex").value;
    if (!characterLoadedReproductiveLifecycle || characterLoadedSexChanged || characterTypeChanging() || !document.querySelector("#character-birth-date").value) return null;
    if (type === "female" || type === "male" || type === "diverse") return type;
    if (type === "prosthetic" || type === "synthetic") return "artificial";
    return null;
}
function updateReproductiveVisibility() {
    const shape = PAGE_LEVEL && PAGE_LEVEL !== "full" ? null : reproductiveShape(); // v0.8.19.3: the body settings are full's alone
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
function setReproductiveFields(reproductive, sex) {
    const r = reproductive ?? {};
    setStageFields(r, sex);
    setCycleFields(r.menstrualCycle);
    setPregnancyFields(r.pregnancy);
    setMenopauseFields(r.menopause);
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
/** What the save sends as `reproductive` (the server validates it); nothing while the section is hidden (the stored values stay). */
function characterReproductivePayload() {
    const shape = reproductiveShape();
    if (shape === null) return {};
    if (shape === "artificial") return { reproductive: $r("cycle-baseline").value || $r("cycle-enabled").checked ? { menstrualCycle: reproductiveCycleInput() } : {} };
    if (shape === "male") return { reproductive: $r("male-stage").value ? { stage: $r("male-stage").value } : {} };
    const femaleStage = $r("female-stage").value;
    return { reproductive: { ...reproductiveStagesInput(shape, femaleStage), ...femaleBodyInput(femaleStage) } };
}
/** The menstrual cycle as the section's fields say it. */
function reproductiveCycleInput() {
    return { enabled: $r("cycle-enabled").checked, baselineDay1: $r("cycle-baseline").value, cycleDays: Number($r("cycle-days").value) };
}
/** The stages of a female or diverse body: `stage` for female, `femaleStage` and `maleStage` for diverse (only those chosen). */
function reproductiveStagesInput(shape, femaleStage) {
    const r = {};
    if (shape === "female" && femaleStage) r.stage = femaleStage;
    if (shape === "diverse") { if (femaleStage) r.femaleStage = femaleStage; if ($r("male-stage").value) r.maleStage = $r("male-stage").value; }
    return r;
}
/** What the female stage opens: the adult confirmation before menarche, the cycle and pregnancy while reproductive, menopause (only those filled in). */
function femaleBodyInput(femaleStage) {
    const r = {};
    if (femaleStage === "pre_menarche" && $r("adult-pre-menarche").checked) r.adultPreMenarcheConfirmed = true;
    if (femaleStage === "reproductive") {
        if ($r("cycle-baseline").value || $r("cycle-enabled").checked) r.menstrualCycle = reproductiveCycleInput();
        if ($r("pregnancy-started").value || $r("pregnancy-active").checked) r.pregnancy = { active: $r("pregnancy-active").checked, startedOn: $r("pregnancy-started").value, durationDays: Number($r("pregnancy-duration").value) };
    }
    if ((femaleStage === "reproductive" || femaleStage === "post_menopause") && ($r("menopause-started").value || $r("menopause-ends").value || $r("menopause-enabled").checked)) {
        r.menopause = { enabled: $r("menopause-enabled").checked, startedOn: $r("menopause-started").value, endsOn: $r("menopause-ends").value };
    }
    return r;
}
let currentLocale = "en";
let currentTimeZone = screenTimeZone(); // T330: the zone of all chats (the server tells it with /api/admin/config), the device's before

const i18n = createI18n({ shared: "/i18n/character-editor" });
const consultModels = installConsultModels({ t: (key, values) => i18n.t(key, values) }); // v0.8.19.115
const t = i18n.t;
const cardTexts = installCardTexts(document, t, () => currentLocale); // T280
const characterSleep = installSleepField(document, { t, today: () => configuredTimeZoneParts(new Date()) }); // T300, T339 (R13): the bedtime and wake-up time of [Detailed settings], the form's part shared with the screen that adds a Character
const characterCardGreetingChoice = document.querySelector("#character-card-greeting-choice"); // T280
function applyStaticTranslations() {
    for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
    for (const el of document.querySelectorAll("[data-i18n-placeholder]")) el.setAttribute("placeholder", t(el.dataset.i18nPlaceholder));
    for (const el of document.querySelectorAll("[data-i18n-title]")) el.setAttribute("title", t(el.dataset.i18nTitle));
    for (const el of document.querySelectorAll("[data-i18n-aria-label]")) el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel));
}
async function loadTranslations(locale) {
    currentLocale = await i18n.load(locale);
    applyStaticTranslations();
}
/** v0.8.19.15: the language of the setting ("Auto": the browser's; another one than the server's is sent). The UI language is
 *  chosen only in Settings ("UI settings" at the bottom); this page shows the language chosen there. */
async function settingLocale(state) {
    return i18n.uiLocaleOfSetting(state, (code) => apiJson("/api/ui/locale/auto", { method: "PUT", body: JSON.stringify({ locale: code }) }));
}
let localeChange = Promise.resolve();

// v0.8.13.16: one language for every screen. The language chosen in Settings applies here when this tab comes back to the front.
function followSharedLocale() {
    if (document.hidden) return;
    localeChange = localeChange.then(async () => {
        const locale = await settingLocale(await apiJson("/api/ui/locale")); // v0.8.19.15: "Auto" too
        if (locale && locale !== currentLocale) { await loadTranslations(locale); if (adminConfig) renderAdminLists(); }
    }).catch(() => undefined);
}
window.addEventListener("focus", followSharedLocale);
document.addEventListener("visibilitychange", followSharedLocale);

// v0.8.13.24: "Show descriptions" (off by default), one switch for Gold Experience, Heaven's Door and Akane Chat's
// editor (Akane Chat keeps it). Off hides the fixed description texts; statuses and messages stay.
// v0.8.13.27: also in the Character editor's title row.
const HINT_SWITCHES = ["#show-hints", "#dialog-show-hints"];
function applyShowHints(show) { document.body.classList.toggle("hints-off", !show); for (const selector of HINT_SWITCHES) { const box = document.querySelector(selector); if (box) box.checked = show; } }
function followSharedHints() {
    if (document.hidden) return;
    apiJson("/api/ui/hints").then(({ show }) => applyShowHints(show === true)).catch(() => undefined);
}
for (const selector of HINT_SWITCHES) document.querySelector(selector)?.addEventListener("change", (event) => {
    const show = event.target.checked; applyShowHints(show);
    apiJson("/api/ui/hints", { method: "PUT", body: JSON.stringify({ show }) }).then((result) => applyShowHints(result.show === true)).catch(() => undefined);
});
window.addEventListener("focus", followSharedHints);
document.addEventListener("visibilitychange", followSharedHints);
followSharedHints();

async function apiJson(url, options = {}) {
    const headers = new Headers(options.headers ?? {});
    const body = options.body;
    if (body !== undefined && !(body instanceof Blob) && !headers.has("content-type")) headers.set("content-type", "application/json");
    // v0.8.19.3: every request of a page below full says its level (the server refuses what the level may not do)
    if (PAGE_LEVEL && PAGE_LEVEL !== "full") headers.set("x-heavens-door-level", PAGE_LEVEL);
    const response = await fetch(url, { ...options, headers });
    const text = await response.text();
    let payload = {};
    try { payload = text ? JSON.parse(text) : {}; } catch { payload = { error: text || response.statusText }; }
    // v0.8.15.47: while D4C migrates, a change is refused (409 migration_in_progress) and the screen says so in its language.
    if (!response.ok) { const error = new Error(payload.code === "migration_in_progress" ? t("migration.blocked") : (payload.error ?? `${response.status} ${response.statusText}`)); if (payload.code) error.code = payload.code; throw error; }
    return payload;
}

function setManageMessage(message = "", isError = false) {
    manageMessage.textContent = message;
    manageMessage.classList.toggle("error", isError);
}
function setDialogMessage(element, message = "", isError = true) {
    element.textContent = message;
    element.hidden = !message;
    element.classList.toggle("error", isError && Boolean(message));
}
function setCharacterCardStatus(text, error = false) {
    characterCardStatus.textContent = text;
    characterCardStatus.classList.toggle("error", error);
}

function adminRow(titleText, detailText, onEdit, onDelete) {
    const row = document.createElement("div");
    row.className = "manage-row";
    const text = document.createElement("div");
    text.className = "manage-row-text";
    const title = document.createElement("strong");
    title.append(writtenText(titleText));
    const detail = document.createElement("span");
    detail.textContent = detailText;
    text.append(title, detail);
    const actions = document.createElement("div");
    actions.className = "manage-row-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "small-button";
    edit.textContent = t("common.edit");
    edit.addEventListener("click", onEdit);
    actions.append(edit);
    if (onDelete) {
        const del = document.createElement("button");
        del.type = "button";
        del.className = "ghost-button danger";
        del.textContent = t("common.delete");
        del.addEventListener("click", onDelete);
        actions.append(del);
    }
    row.append(text, actions);
    return row;
}

function characterModelDisplayLabel(model) {
    // v0.8.15.152: a local LLM whose server URL is not written yet says so (its URL is entered in [Detailed settings]).
    // v0.8.19.50: the price; a model without one keeps its contract's name
    // v0.8.19.87 (the pull-downs were not as asked): a local LLM too through modelChoiceLabel, "<name> - Local: <address>" (v0.8.19.61; it had kept "<name> (local:<address>)" here)
    return `${modelChoiceLabel(model, t)}${model.provider === "local" && model.registered === false ? t("modelDetails.notRegistered") : ""}`;
}
function effectiveCharacterModel() {
    return (document.querySelector("#character-model")?.value ?? "") || characterEditorOriginalModel;
}
function populateCharacterModelOptions(models, selectedModel = "", defaultModelId = "") {
    const select = document.querySelector("#character-model");
    // v0.8.18.5 (the AI model pull-downs in alphabetical order, the local LLMs among them): by the name shown.
    // v0.8.18.13 (the list: by maker, newest and highest first): in the order the server gives (models.json's, a custom AI model after its base)
    models = [...models];
    characterModelOptions = models;
    select.replaceChildren();
    for (const model of models) {
        const option = document.createElement("option");
        option.value = model.id;
        option.textContent = characterModelDisplayLabel(model) + unknownPrice(model, t);
        select.append(option);
    }
    alignModelChoices(select); // v0.8.19.53
    consultModels.fill(models); // v0.8.19.115
    const selectedAvailable = selectedModel && models.some((model) => model.id === selectedModel);
    const originalUnavailable = characterEditorOriginalModel && !models.some((model) => model.id === characterEditorOriginalModel);
    if (selectedAvailable) select.value = selectedModel;
    else if (characterEditorOriginalModel && originalUnavailable) select.selectedIndex = -1;
    else if (defaultModelId && models.some((model) => model.id === defaultModelId)) select.value = defaultModelId;
    else if (models.length) select.value = models[0].id;
    else select.selectedIndex = -1;
    select.disabled = models.length === 0;
    document.querySelector("#character-model-details").disabled = models.length === 0; // v0.8.15.79
    showModelAvailability(originalUnavailable, models.length);
    updateCharacterModelRoute();
}
/** The line under the pull-down: the Character's own AI model cannot be used now, or no AI model can. */
function showModelAvailability(originalUnavailable, count) {
    if (originalUnavailable) {
        characterModelAvailabilityMessage.textContent = t("character.currentModelUnavailable", { id: characterEditorOriginalModel });
        characterModelAvailabilityMessage.hidden = false;
    } else if (!count) {
        characterModelAvailabilityMessage.textContent = t("character.noAvailableModels");
        characterModelAvailabilityMessage.hidden = false;
    } else {
        characterModelAvailabilityMessage.textContent = "";
        characterModelAvailabilityMessage.hidden = true;
    }
}
/** v0.8.10.15: the usable fallback order of the selected model and of its AuxModel. */
function characterRouteText(ids) {
    return ids.map((id) => { const model = characterRouteModels.find((item) => item.id === id) ?? characterModelOptions.find((item) => item.id === id); return model ? characterModelDisplayLabel(model) : id; }).join(" → ");
}
/** T210: the chosen AI model's entry of the list (what the server tells of it), or undefined. */
function selectedCharacterModelOption() {
    return characterModelOptions.find((item) => item.id === effectiveCharacterModel());
}
/** T210: the searches of one utterance, shown for the chosen model while Web search is on (auto-mark.js). */
function updateWebSearchLimit() { showWebSearchLimit(document, selectedCharacterModelOption()); }
function updateCharacterModelRoute() {
    const model = selectedCharacterModelOption();
    // v0.8.15.18: each line on its own; the Embedding model and the API key are always shown (model-route.js).
    characterModelRoute.hidden = !model?.route?.length;
    characterModelRoute.textContent = characterModelRoute.hidden ? "" : t("character.fallbackOrder", { route: characterRouteText(model.route) });
    characterAuxModelRoute.hidden = !model?.auxRoute?.length;
    characterAuxModelRoute.textContent = characterAuxModelRoute.hidden ? "" : t("character.auxModelRoute", { route: characterRouteText(model.auxRoute) });
    characterEmbeddingRoute.textContent = embeddingLines(t, characterEmbedding).join(" / ");
}
async function refreshCharacterModelOptions(selectedModel = "") {
    const requestId = ++characterModelOptionsRequest;
    const characterId = document.querySelector("#character-id").value.trim();
    const params = new URLSearchParams({ characterId }); // T339: no provider remembered from the last choice (the default is the settings')
    const result = await apiJson(`/api/admin/character-models?${params.toString()}`, { cache: "no-store" });
    if (requestId !== characterModelOptionsRequest) return;
    characterRouteModels = result.routeModels ?? [];
    characterEmbedding = result.embedding ?? []; // v0.8.15.18
    characterDefaultModelId = result.defaultModelId ?? "";
    populateCharacterModelOptions(result.models ?? [], selectedModel, characterDefaultModelId);
    updateWebSearchLimit(); // T210: the field follows the chosen model
    updateCharacterApiKeyRule();
}
/**
 * v0.8.15.19 (B7, the only order): 1. <ID>_ENV  2. ENV  3. <ID>_DEF  4. DEF, duplicates skipped. ENV is the model's
 * apiKeyEnv, DEF the default name of its key slot (apiKeyDefaultEnv, from the server); <ID> is the Character ID
 * upper-cased with '-' as '_'.
 */
function characterApiKeyEnvNames(characterId, apiKeyEnv, defaultEnv) {
    if (!characterId || !apiKeyEnv || !defaultEnv) return [];
    const prefix = characterId.toUpperCase().replaceAll("-", "_");
    return [...new Set([`${prefix}_${apiKeyEnv}`, apiKeyEnv, `${prefix}_${defaultEnv}`, defaultEnv])];
}
function updateCharacterApiKeyRule() {
    const modelId = effectiveCharacterModel();
    const model = characterModelOptions.find((item) => item.id === modelId) ?? (adminConfig?.models ?? []).find((item) => item.id === modelId);
    const characterId = document.querySelector("#character-id").value.trim();
    const names = model ? characterApiKeyEnvNames(characterId, model.apiKeyEnv, model.apiKeyDefaultEnv) : [];
    characterApiKeyRule.textContent = names.length
        ? t("character.apiKeyRule", { names: names.join(" → ") })
        : t("character.apiKeyRuleGeneric");
}
// v0.8.15.19 (B2): every listed Character has a type (a card without one is shown as that Character's error).
function characterTypeLabel(type) {
    return t(`character.${type}`);
}

// v0.8.13.51: Heaven's Door's server can go down while this page stays open (a deploy stops it; the page is not closed).
// The page checks that its server answers before [Turn into a book] / [Wake up] and every 10 seconds. When it does not, the page says
// so and asks Akane Chat to start it again (the user is not asked), then loads itself again from the restarted server.
const SERVER_RESTART_WAIT_MS = 90_000;
const RESTARTED_MARK = "heavensDoorRestarted";
const serverNotice = document.querySelector("#server-notice");
const characterErrors = new Map();
let serverRestart = null;
// T296: Akane Chat refused the start because everything is being stopped (a POWER that stops everything, stop-all, an update): the
// server is not started again from this page; it is only asked whether it answers (start-all starts it again).
let everythingStopping = false;
async function serverAlive() {
    try { return (await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(4000) })).ok; } catch { return false; }
}
let serverNoticeTimer = 0;
function showServerNotice(message = "", isError = false, hideAfterMs = 0) {
    clearTimeout(serverNoticeTimer);
    serverNotice.textContent = message; serverNotice.hidden = !message; serverNotice.classList.toggle("error", isError);
    if (message) setManageMessage(message, isError);
    // "Restarted" is shown for a while; the message line keeps it.
    if (message && hideAfterMs) serverNoticeTimer = setTimeout(() => { serverNotice.hidden = true; }, hideAfterMs);
}
/** True when the server answers; otherwise it is restarted (once, whoever asks) and false is returned. */
async function ensureServer() {
    if (everythingStopping) return serverAlive();
    if (await serverAlive()) return true;
    serverRestart ??= restartServer().finally(() => { serverRestart = null; });
    await serverRestart;
    return false;
}
async function restartServer() {
    showServerNotice(t("server.down"));
    const chat = adminConfig?.akaneChatUrl;
    let requested = false;
    try {
        if (!chat) throw new Error("no Akane Chat address");
        const response = await fetch(`${chat}/api/admin/services/heavensDoor/start`, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(10_000) });
        if (!response.ok) {
            const payload = await response.json().catch(() => ({}));
            if (payload.code === "stopping_all") { everythingStopping = true; showServerNotice(t("server.stoppingAll")); return; }
            showServerNotice(t("server.restartFailed", { message: payload.error ?? `${response.status} ${response.statusText}` }), true);
            return;
        }
        requested = true;
    } catch { showServerNotice(t("server.chatDown"), true); }
    const until = Date.now() + SERVER_RESTART_WAIT_MS;
    while (Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (!await serverAlive()) continue;
        // The restarted server may be a newer version: its own page is loaded, unless something is open in a dialog.
        if (!document.querySelector("dialog[open]")) {
            try { sessionStorage.setItem(RESTARTED_MARK, "1"); } catch { /* the notice is then not repeated after loading */ }
            location.reload();
            return;
        }
        showServerNotice(t("server.restarted"), false, 15_000);
        try { await loadAdminConfig(); renderAdminLists(true); } catch { /* the next check reports it */ }
        return;
    }
    if (requested) showServerNotice(t("server.restartTimeout"), true);
}
/** Before [Turn into a book] / [Wake up]: when the server is down, nothing is done; the row says so and the server is restarted. */
async function serverReadyForAction(character, failedKey) {
    if (await serverAlive()) return true;
    characterErrors.set(character.id, t(failedKey, { name: character.name, message: t("server.notDone") }));
    renderAdminLists(true);
    await ensureServer();
    return false;
}
function characterActionFailed(character, failedKey, error) {
    const message = t(failedKey, { name: character.name, message: error.message });
    characterErrors.set(character.id, message); setManageMessage(message, true);
    // A request that never got an answer: the server may have gone down meanwhile.
    if (error instanceof TypeError) void ensureServer();
}
// Coming back to this tab: check at once (the 10-second check does not run while the tab is hidden).
document.addEventListener("visibilitychange", () => { if (!document.hidden && adminConfig && !serverRestart) void ensureServer(); });
try { if (sessionStorage.getItem(RESTARTED_MARK)) { sessionStorage.removeItem(RESTARTED_MARK); serverNotice.dataset.pending = "server.restarted"; } } catch { /* storage unavailable */ }

// v0.8.10.5: Turn into a book (stop the Character so it can be read and edited) / Wake up (start it again).
const processBusy = new Set();
function characterLogPath(character) {
    const root = String(adminConfig?.independentCharacterRoot ?? "").replace(/[\\/]+$/u, "");
    return `${root}\\${character.instanceId ?? character.id}\\data\\log\\console.txt`;
}
// Humans are turned into a book; AI and android Characters (and prosthetic bodies that chose it) go into
// maintenance and leave one sentence in their own words first. The texts follow the style.
const processKey = (character, key) => character.stopStyle === "maintenance" ? `process.maintenance.${key}` : `process.${key}`;
function processStateLabel(character, state) { return t(processKey(character, `state.${["running", "stopped", "waking", "stopping"].includes(state) ? state : "stopped"}`)); }
async function bookCharacter(character) {
    characterErrors.delete(character.id);
    if (!await serverReadyForAction(character, "process.bookFailed")) return;
    // v0.8.15.158 (no Y/N confirmation each time a Character is turned into a book in HD): no confirmation (waking it again is one press).
    processBusy.add(character.id); renderAdminLists(); setManageMessage(t(processKey(character, "booking"), { name: character.name }));
    try {
        const result = await apiJson(`/api/admin/characters/${encodeURIComponent(character.id)}/book`, { method: "POST" });
        const lines = [t(processKey(character, "booked"), { name: character.name })];
        if (result.announcement) lines.push(result.announcement.posted ? t("process.maintenance.announced", { chat: result.announcement.chatTitle || result.announcement.chatId }) : t("process.maintenance.notAnnounced", { reason: result.announcement.reason || "" }));
        setManageMessage(lines.join(" "));
    } catch (error) { characterActionFailed(character, "process.bookFailed", error); }
    finally { processBusy.delete(character.id); await refreshAfterAdminChange(true).catch(() => undefined); }
}
async function wakeCharacter(character) {
    characterErrors.delete(character.id);
    if (!await serverReadyForAction(character, "process.wakeFailed")) return;
    processBusy.add(character.id); renderAdminLists(); setManageMessage(t(processKey(character, "waking"), { name: character.name }));
    try {
        // v0.8.19.0: a BANned Character is not an error in English: the screen asks whether to bring it back.
        const asked = await apiJson(`/api/admin/characters/${encodeURIComponent(character.id)}/wake`, { method: "POST" }).catch((error) => { if (error.code === "character_banned") return { banned: true }; throw error; });
        if (asked.banned) { setManageMessage(""); askRevival(character); return; }
        const until = Date.now() + 60_000;
        let running = false;
        while (!running && Date.now() < until) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
            try { await loadAdminConfig(); running = (adminConfig.characters ?? []).some((item) => item.id === character.id && item.processState === "running"); } catch { /* keep waiting */ }
        }
        const message = running ? t(processKey(character, "woke"), { name: character.name }) : t(processKey(character, "wakeTimeout"), { name: character.name, path: characterLogPath(character) });
        if (!running) characterErrors.set(character.id, message);
        setManageMessage(message, !running);
    } catch (error) { characterActionFailed(character, "process.wakeFailed", error); }
    finally { processBusy.delete(character.id); await refreshAfterAdminChange(true).catch(() => undefined); }
}
/**
 * v0.8.19.0 (waking a BANned Character asks whether to revive it, answered with YES or NO; the same role as the "+ Revive" Akane Chat's settings had): YES asks this server, which asks Akane Chat for the revival (it puts the registration back and starts the Character);
 * then the row is watched until it runs, as after [Wake up]. NO changes nothing.
 */
const reviveDialog = document.querySelector("#revive-dialog"), reviveMessage = document.querySelector("#revive-message");
const reviveYes = document.querySelector("#revive-yes"), reviveNo = document.querySelector("#revive-no");
let reviveTarget = null;
function askRevival(character) {
    reviveTarget = character;
    document.querySelector("#revive-title").textContent = character.name;
    setDialogMessage(reviveMessage, ""); reviveYes.disabled = false; reviveNo.disabled = false;
    if (!reviveDialog.open) reviveDialog.showModal();
}
reviveNo.addEventListener("click", () => { reviveTarget = null; reviveDialog.close(); });
reviveDialog.addEventListener("cancel", (event) => { if (reviveYes.disabled) event.preventDefault(); else reviveTarget = null; });
document.querySelector("#revive-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const character = reviveTarget; if (!character) { reviveDialog.close(); return; }
    reviveYes.disabled = true; reviveNo.disabled = true; setDialogMessage(reviveMessage, t("process.reviving", { name: character.name }), false);
    let result;
    try { result = await apiJson(`/api/admin/characters/${encodeURIComponent(character.id)}/revive`, { method: "POST", body: "{}" }); }
    catch (error) {
        const message = error.code === "chat_unreachable" ? t("process.reviveChatDown") : error.message;
        setDialogMessage(reviveMessage, t("process.reviveFailed", { name: character.name, message })); reviveYes.disabled = false; reviveNo.disabled = false;
        if (error instanceof TypeError) void ensureServer();
        return;
    }
    reviveTarget = null; reviveDialog.close(); characterErrors.delete(character.id);
    const lines = [t("process.revived", { name: character.name })];
    if (result.formerGroups?.length) lines.push(t("process.reviveFormerGroups", { groups: result.formerGroups.join(", ") }));
    if (!result.started) {
        lines.push(t("process.reviveNotStarted", { message: result.startError ?? "" }));
        characterErrors.set(character.id, lines.join(" ")); setManageMessage(lines.join(" "), true);
        await refreshAfterAdminChange(true).catch(() => undefined); return;
    }
    processBusy.add(character.id); renderAdminLists(true); setManageMessage(lines.join(" "));
    try {
        const until = Date.now() + 60_000;
        let running = false;
        while (!running && Date.now() < until) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
            try { await loadAdminConfig(); running = (adminConfig.characters ?? []).some((item) => item.id === character.id && item.processState === "running"); } catch { /* keep waiting */ }
        }
        if (!running) { const message = t(processKey(character, "wakeTimeout"), { name: character.name, path: characterLogPath(character) }); characterErrors.set(character.id, message); setManageMessage([lines[0], message].join(" "), true); }
    } finally { processBusy.delete(character.id); await refreshAfterAdminChange(true).catch(() => undefined); }
});
// v0.8.15.118: each Character's icon in the list — the picture of its card (asked for with its
// ETag, so a redraw costs a 304 while the card is unchanged); the first letter of its name until it loads, or without it.
function characterIcon(character) {
    const icon = document.createElement("div"); icon.className = "character-icon";
    const letter = document.createElement("span"); letter.className = "character-icon-letter"; letter.textContent = [...String(character.name || character.id || "?")][0] ?? "?";
    const image = document.createElement("img"); image.className = "character-icon-image"; image.alt = ""; image.decoding = "async";
    image.addEventListener("load", () => icon.classList.add("has-image"));
    image.addEventListener("error", () => image.remove());
    image.src = `/api/admin/characters/${encodeURIComponent(character.id)}/icon.png`;
    icon.append(letter, image);
    return icon;
}
function characterRow(character) {
    const runtimeDetail = `${character.instanceId ?? "?"}:${character.characterPort ?? "?"} / IR ${character.characterVersion ?? "?"}`;
    const row = adminRow(character.name, `${character.id} / ${characterTypeLabel(character.sex)} / ${runtimeDetail}`, () => openCharacterEditor(character), null);
    row.classList.add("with-icon"); row.prepend(characterIcon(character));
    const state = processBusy.has(character.id) && character.processState !== "stopping" ? "waking" : character.processState;
    const badge = document.createElement("span"); badge.className = `process-state process-${state ?? "stopped"}`; badge.textContent = processStateLabel(character, state);
    row.querySelector(".manage-row-text").append(badge);
    if (character.sex === "prosthetic") {
        // A prosthetic body: chosen per Character whether it is turned into a book or goes into maintenance.
        const label = document.createElement("label"); label.className = "stop-style";
        const caption = document.createElement("span"); caption.textContent = t("process.styleLabel");
        const select = document.createElement("select");
        for (const [value, key] of [["book", "process.styleBook"], ["maintenance", "process.styleMaintenance"]]) {
            const option = document.createElement("option"); option.value = value; option.textContent = t(key); option.selected = character.stopStyle === value; select.append(option);
        }
        select.disabled = processBusy.has(character.id) || state === "waking" || state === "stopping";
        select.addEventListener("change", async () => {
            try { await apiJson(`/api/admin/characters/${encodeURIComponent(character.id)}/stop-style`, { method: "PUT", body: JSON.stringify({ style: select.value }) }); await refreshAfterAdminChange(true); }
            catch (error) { setManageMessage(error.message, true); select.value = character.stopStyle; }
        });
        label.append(caption, select); row.querySelector(".manage-row-text").append(label);
    }
    const actions = row.querySelector(".manage-row-actions");
    const edit = actions.querySelector("button");
    edit.textContent = t("process.memoryReadWrite"); // v0.8.19.29: [Read and write memories], not [Edit] (the Character is not edited; its book is read and written)
    const stopped = state === "stopped" && !processBusy.has(character.id);
    edit.disabled = !stopped; if (!stopped) edit.title = t(processKey(character, "editRunning"));
    const toggle = document.createElement("button"); toggle.type = "button";
    if (state === "running") { toggle.className = "ghost-button process-book"; toggle.textContent = t(processKey(character, "book")); toggle.addEventListener("click", () => void bookCharacter(character)); }
    else { toggle.className = "ghost-button process-wake"; toggle.textContent = t(processKey(character, "wake")); toggle.addEventListener("click", () => void wakeCharacter(character)); }
    toggle.disabled = processBusy.has(character.id) || state === "waking" || state === "stopping";
    actions.prepend(toggle);
    // v0.8.13.51: a failed [Turn into a book] / [Wake up] is shown on the Character's own row too (the message at the top may be scrolled away).
    const failure = characterErrors.get(character.id);
    if (failure) { const note = document.createElement("span"); note.className = "process-error"; note.setAttribute("role", "alert"); note.textContent = failure; row.querySelector(".manage-row-text").append(note); }
    return row;
}
function renderAdminLists(keepMessage = false) {
    characterList.replaceChildren();
    for (const character of adminConfig?.characters ?? []) characterList.append(characterRow(character));
    if (keepMessage) return;
    const characterDiscoveryErrors = adminConfig?.runtimeErrors ?? [];
    if (characterDiscoveryErrors.length) setManageMessage(t("status.characterDiscoveryErrors", { count: characterDiscoveryErrors.length, message: characterDiscoveryErrors.join("; ") }), true);
    else setManageMessage("");
}

function cognitionFamilyForUi(type) {
    if (type === "ai") return "ai";
    if (type === "prosthetic") return "prosthetic";
    if (type === "synthetic") return "synthetic";
    return "human";
}
function updateCognitionVisibility() {
    const type = document.querySelector("#character-sex").value;
    const ai = type === "ai";
    const family = cognitionFamilyForUi(type);
    const human = family === "human", prosthetic = family === "prosthetic";
    document.querySelector("#character-ai-cognition-note").hidden = !ai;
    // v0.8.10.21: each memory checkbox is shown with its description (not for AI).
    // v0.8.14.6: an AI has Complete Memory too (it can be turned on and off); it has no Semantic
    // Knowledge or Acquired Identity to edit (it does no autonomous research), so those buttons are not shown for an AI.
    // v0.8.15.16: an AI has no Active Context and no Acquired Identity, so their hover setting is not shown either.
    // v0.8.15.18: Acquired Identity and Research results (Semantic Knowledge) have their own switch rows now.
    for (const id of ["#character-active-chunks-field", "#character-acquired-identity-block", "#character-active-context-hover-block", "#character-semantic-knowledge-block", "#character-episodic-memory-block", "#character-long-memory-block"]) {
        document.querySelector(id).hidden = ai;
    }
    // v0.8.19.61 (set in Heaven's Door only; the Character editor, detailed or not, neither shows nor sets it): not on the
    // editor page ([Edit], ?character=); only in [Read and write memories] (the list's editor) and on the new Character page (/create/).
    if (PAGE_CHARACTER) document.querySelector("#character-active-context-hover-block").hidden = true;
    // v0.8.15.16: Synthetic 0-64 (1-18 weighed by the Character's model, 19-64 ranked locally; no switch any more).
    characterActiveChunks.min = human ? "5" : "0";
    characterActiveChunks.max = human ? "9" : (prosthetic ? "18" : "64");
    clampNumberInput(characterActiveChunks, characterActiveChunks.min);
    for (const el of [characterActiveChunks, characterEpisodicMemory, characterLongMemory, characterSemanticKnowledge, characterAcquiredIdentity, characterResearchThreshold, characterResearchInterval]) el.disabled = ai;
    updateResearchVisibility(type, ai);
    updateWebSearchLimit(); // T210
}
/** v0.8.19.229 (from updateCognitionVisibility, rule B): autonomous research's fields, shown only while research is on (not for an AI). */
function updateResearchVisibility(type, ai) {
    // v0.8.10.20: the threshold and the hours are shown only while research is on (hidden ones keep their values).
    setResearchSwitch(characterResearchEnabled, ai); // v0.8.19.217: unchecked and disabled while research is unavailable
    const research = !ai && characterResearchEnabled.checked;
    document.querySelector("#character-research-enabled-field").hidden = ai;
    for (const id of ["#character-research-threshold-field", "#character-research-interval-field", "#character-research-schedule-field"]) document.querySelector(id).hidden = !research;
    setTemperamentHidden(document, !research); // v0.8.19.229
    const allDayResearch = type === "synthetic";
    // v0.8.10.21: one title, then the start / end inputs side by side; Synthetic researches all day (no hours).
    for (const id of ["#character-research-hours-title", "#character-research-start-time", "#character-research-end-time"]) document.querySelector(id).hidden = ai || allDayResearch;
    document.querySelector("#character-research-all-day-note").hidden = ai || !allDayResearch;
    characterResearchStartTime.disabled = ai || allDayResearch;
    characterResearchEndTime.disabled = ai || allDayResearch;
}
// v0.8.15.8: the same memory settings as a new Character of Add a Character (NEW_CHARACTER_COGNITION, auto-mark.js:
// Recent Episodic, Long-Term and Complete Memory on, autonomous research off).
function resetCognitionInputs() {
    const type = document.querySelector("#character-sex").value;
    characterActiveChunks.value = "7"; characterResearchThreshold.value = "0.5"; characterResearchInterval.value = "30";
    characterResearchEnabled.checked = NEW_CHARACTER_COGNITION.researchEnabled; characterResearchStartTime.value = "08:00"; characterResearchEndTime.value = "21:00";
    // v0.8.22.73 (R13): the memories of a new Character are the one NEW_CHARACTER_COGNITION's (auto-mark.js)
    characterLiveMessages.value = type === "ai" ? "64" : "24"; characterEpisodicMemory.checked = NEW_CHARACTER_COGNITION.episodicMemory; characterLongMemory.checked = NEW_CHARACTER_COGNITION.longTermMemory; characterJsonlDirect.checked = NEW_CHARACTER_COGNITION.jsonlDirectAccess;
    characterSemanticKnowledge.checked = true; characterAcquiredIdentity.checked = true; // v0.8.15.18: ON by default
    fillRecallAvoidance(document, {}, type); // v0.8.19.231
    fillAssociationDepth(document, {}); // v0.8.19.233
}

function configuredTimeZoneParts(date) {
    return Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
        timeZone: currentTimeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(date).filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
}
function isoToLocalDateTimeInput(value) {
    if (!value) return "";
    const date = new Date(value); if (!Number.isFinite(date.getTime())) return "";
    const p = configuredTimeZoneParts(date);
    return `${String(p.year).padStart(4,"0")}-${String(p.month).padStart(2,"0")}-${String(p.day).padStart(2,"0")}T${String(p.hour).padStart(2,"0")}:${String(p.minute).padStart(2,"0")}`;
}
/** v0.8.13.6: the lineage this Character's card records (its fork source) and the forks made from it. */
function populateLineageEditor(character = null) {
    const lineage = character?.lineage;
    characterLineageInfo.hidden = !lineage?.forkedFrom;
    characterLineageInfo.textContent = lineage?.forkedFrom ? t("character.forkedFromInfo", { name: lineage.forkedFromName, id: lineage.forkedFrom, at: formatConfiguredDateTime(lineage.forkedAt) }) : "";
    const children = (adminConfig?.characters ?? []).filter((candidate) => character?.id && candidate?.lineage?.forkedFrom === character.id).map((candidate) => `${candidate.name || candidate.id} (${candidate.id})`);
    characterLineageDerived.hidden = !children.length;
    characterLineageDerived.textContent = children.length ? t("character.forkDescendants", { names: children.join(", ") }) : "";
}
function formatConfiguredDateTime(iso) {
    const value = isoToLocalDateTimeInput(iso);
    return value ? value.replace("T", " ") : String(iso ?? "");
}
function updateCharacterDetailsVisibility() {
    const type = document.querySelector("#character-sex").value;
    characterPreCyberizationSexField.hidden = type !== "prosthetic";
    if (type !== "prosthetic") characterPreCyberizationSex.value = "";
    // v0.8.13.1: on cyberization the pre-cyberization sex is the current Human type and cannot be chosen (the server sets it too).
    if (characterCyberizing()) characterPreCyberizationSex.value = characterLoadedSex;
    characterPreCyberizationSex.disabled = characterCyberizing();
    // v0.8.11.3: only Human types type their messages; for other types the field is hidden (its value is kept).
    document.querySelector("#character-typing-speed-field").hidden = !HUMAN_TYPES.includes(type) && type !== "unspecified";
    document.querySelector("#character-sleep-field").hidden = !hasLivingBrain(cognitionFamilyForUi(type)); // T300
    updateReproductiveVisibility(); // v0.8.15.167
    updateCharacterApiKeyRule();
}
function confirmAutonomousResearchWebSearch() {
    const type = document.querySelector("#character-sex").value;
    if (type === "ai" || !characterResearchEnabled.checked || characterWebSearch.checked) return true;
    if (!confirm(t("confirm.enableWebSearchForResearch"))) { characterResearchEnabled.checked = false; updateCognitionVisibility(); return false; }
    characterWebSearch.checked = true; updateWebSearchLimit(); return true;
}
function cognitionSnapshot() {
    return { type: document.querySelector("#character-sex").value, activeChunks: characterActiveChunks.value, webSearchLimit: characterWebSearchLimit.value, // T210
        researchThreshold: characterResearchThreshold.value, researchIntervalMinutes: characterResearchInterval.value, researchEnabled: characterResearchEnabled.checked, researchStartTime: characterResearchStartTime.value,
        researchEndTime: characterResearchEndTime.value, sleep: characterSleep.state(), liveMessages: characterLiveMessages.value, episodicMemory: characterEpisodicMemory.checked,
        longTermMemory: characterLongMemory.checked, jsonlDirectAccess: characterJsonlDirect.checked, semanticKnowledge: characterSemanticKnowledge.checked,
        acquiredIdentity: characterAcquiredIdentity.checked, groupDirectReply: !characterGroupAuxDecides.checked, webSearch: characterWebSearch.checked, consultModels: consultModels.selected() };
}
function characterCognitionPayload() {
    const type = document.querySelector("#character-sex").value; const webSearch = characterWebSearch.checked; const liveMessages = Number(characterLiveMessages.value);
    if (!Number.isInteger(liveMessages) || liveMessages < 0 || liveMessages > 64) throw new Error(t("error.liveMessages"));
    const searchModel = selectedCharacterModelOption(), webSearchLimit = webSearchLimitPayload(document, searchModel, t("error.webSearchLimit", { min: searchModel?.webSearchLimitMin, max: searchModel?.webSearchLimitMax })); // T210
    // v0.8.15.168: groupDirectReply is OFF by default, so only ON is written (for an AI too).
    const groupDirectReply = characterGroupAuxDecides.checked ? {} : { groupDirectReply: true };
    if (type === "ai") return { cognition: { ...(liveMessages === 64 ? {} : { liveMessages }), ...(characterJsonlDirect.checked ? { jsonlDirectAccess: true } : {}), ...webSearchLimit, ...groupDirectReply, ...consultModels.payload() }, webSearch };
    const activeChunks = checkedActiveChunks(type);
    const cognition = { ...characterResearchCognition(type), ...characterMemoryCognition(activeChunks, liveMessages), ...recallAvoidancePayload(document, type, t("error.recallAvoidance")), ...associationDepthPayload(document, t("error.associationDepth")), ...webSearchLimit }; // v0.8.19.231, v0.8.19.233, T210
    if (hasLivingBrain(cognitionFamilyForUi(type))) Object.assign(cognition, characterSleep.payload()); // T300
    Object.assign(cognition, groupDirectReply, consultModels.payload()); // v0.8.19.115: consultModels
    return { cognition, webSearch };
}
/** v0.8.19.229 (from fillCharacterCognition, rule B): autonomous research's fields from the card (with the temperament). */
function fillCharacterResearch(cognition, sex) {
    characterActiveChunks.value=String(cognition.activeChunks??7);characterResearchThreshold.value=String(cognition.researchThreshold??0.5);characterResearchInterval.value=String(cognition.researchIntervalMinutes??30);
    characterResearchEnabled.checked=cognition.researchEnabled===true;characterResearchStartTime.value=cognition.researchStartTime??"08:00";characterResearchEndTime.value=cognition.researchEndTime??"21:00";
    fillResearchTemperament(document, cognition, sex);
}
/** v0.8.19.229 (from characterCognitionPayload, rule B): the Active Context's chunks, within the type's limits (else an error). */
function checkedActiveChunks(type) {
    const activeChunks = Number(characterActiveChunks.value); const family = cognitionFamilyForUi(type); const human = family === "human"; const prosthetic = family === "prosthetic";
    const min = human ? 5 : 0; const max = human ? 9 : (prosthetic ? 18 : 64);
    const key = human ? "error.humanActiveChunks" : prosthetic ? "error.prostheticActiveChunks" : "error.syntheticActiveChunks";
    if (!Number.isInteger(activeChunks) || activeChunks < min || activeChunks > max) throw new Error(t(key));
    return activeChunks;
}
/** v0.8.19.229 (from characterCognitionPayload, rule B): autonomous research: its threshold, interval, switch, hours and (v0.8.19.229) temperament. */
function characterResearchCognition(type) {
    const threshold = Number(characterResearchThreshold.value); if (!characterResearchThreshold.value.trim() || !Number.isFinite(threshold) || threshold < 0 || threshold > 1) throw new Error(t("error.researchThreshold"));
    const interval = Number(characterResearchInterval.value); if (!Number.isInteger(interval) || interval < 1 || interval > 120) throw new Error(t("error.researchInterval"));
    const cognition = {}; if (threshold !== 0.5) cognition.researchThreshold = threshold; if (interval !== 30) cognition.researchIntervalMinutes = interval; if (characterResearchEnabled.checked) cognition.researchEnabled = true; // v0.8.15.9: OFF is the default
    Object.assign(cognition, characterResearchHours(type));
    return { ...cognition, ...researchTemperamentPayload(document, type, (key) => t(`error.${key}`)) };
}
/** v0.8.19.229 (from characterResearchCognition): the research hours (a Synthetic researches all day: none). */
function characterResearchHours(type) {
    const cognition = {};
    if (type !== "synthetic") { const start=characterResearchStartTime.value,end=characterResearchEndTime.value; if(!CLOCK.test(start)||!CLOCK.test(end)||start===end) throw new Error(t("error.researchHours")); if(start!=="08:00") cognition.researchStartTime=start; if(end!=="21:00") cognition.researchEndTime=end; }
    return cognition;
}
/** v0.8.19.229 (from characterCognitionPayload, rule B): the memories' sizes and switches (a default is not written). */
function characterMemoryCognition(activeChunks, liveMessages) {
    const cognition = {};
    if(activeChunks!==7)cognition.activeChunks=activeChunks; if(liveMessages!==24)cognition.liveMessages=liveMessages; if(!characterEpisodicMemory.checked)cognition.episodicMemory=false; if(!characterLongMemory.checked)cognition.longTermMemory=false; if(characterJsonlDirect.checked)cognition.jsonlDirectAccess=true;
    if (!characterSemanticKnowledge.checked) cognition.semanticKnowledge = false; if (!characterAcquiredIdentity.checked) cognition.acquiredIdentity = false; // v0.8.15.18: ON is the default
    return cognition;
}
function characterTypeSnapshot() {
    const type=document.querySelector("#character-sex").value;
    return {type,...(type==="prosthetic"?{preCyberizationSex:characterPreCyberizationSex.value}: {})};
}
function characterTypePayload() {
    const sex=document.querySelector("#character-sex").value;
    return {sex,...(sex==="prosthetic"?{preCyberizationSex:characterPreCyberizationSex.value}: {})};
}
function characterEditorSnapshot() {
    return JSON.stringify({id:document.querySelector("#character-id").value,name:document.querySelector("#character-name").value,cardFile:document.querySelector("#character-card-file").value,birthDate:document.querySelector("#character-birth-date").value,model:effectiveCharacterModel(),modelFollows:characterModelFollows(),type:characterTypeSnapshot(),cognition:cognitionSnapshot(),cardInstructions:[characterCardSystemPrompt.checked,characterCardPostHistory.checked],display:[characterActiveContextHover.checked,characterTypingSpeed.value],reproductive:characterReproductivePayload(),description:characterCardDescription.value,personality:characterCardPersonality.value,firstMes:characterCardFirstMes.value,values:characterCardValues.value,cardTexts:cardTexts.values(),greetingChoice:characterCardGreetingChoice.value});
}
function characterCardTextChanged() { return characterCardDescription.value!==characterCardSavedDescription||characterCardPersonality.value!==characterCardSavedPersonality||characterCardFirstMes.value!==characterCardSavedFirstMes||cardTexts.changed(); } // T280: and the nickname, scenario and greetings
// v0.8.15.156 (a Character Card that alone does not fit the LLM gets a warning with the recommended size when it is edited, based on the chosen AI model's limit and worded as the limit for this AI model): the card's size (personality and description) against the
// selected AI model of this Character's models.json (card-budget.ts), on each change of the texts or the model.
const characterCardBudget = document.querySelector("#character-card-budget");
let characterCardBudgetTimer = null, characterCardBudgetRequest = 0;
function showCharacterCardBudget(result) {
    const level = result?.level ?? null;
    characterCardBudget.hidden = !level; characterCardBudget.classList.toggle("error", level === "over");
    if (!level) { characterCardBudget.textContent = ""; return; }
    const number = (value) => Number(value).toLocaleString(formatLocale(currentLocale));
    characterCardBudget.textContent = t(level === "over" ? "cardBudget.over" : "cardBudget.large", { model: result.model, limit: number(result.limitChars), recommended: number(result.recommendedChars), chars: number(result.cardChars) });
}
function refreshCharacterCardBudget() {
    clearTimeout(characterCardBudgetTimer);
    characterCardBudgetTimer = setTimeout(async () => {
        const id = document.querySelector("#character-original-id").value, model = effectiveCharacterModel();
        if (!id || !model) { showCharacterCardBudget(null); return; }
        const request = ++characterCardBudgetRequest;
        try {
            const result = await apiJson(`/api/admin/characters/${encodeURIComponent(id)}/card-budget`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model, description: characterCardDescription.value, personality: characterCardPersonality.value, values: valuesFromText(characterCardValues.value), scenario: cardTexts.values().scenario }) });
            if (request === characterCardBudgetRequest) showCharacterCardBudget(result);
        } catch { if (request === characterCardBudgetRequest) showCharacterCardBudget(null); }
    }, 400);
}
for (const field of [characterCardDescription, characterCardPersonality, characterCardValues, document.querySelector("#character-card-scenario")]) field.addEventListener("input", refreshCharacterCardBudget); // T280: the scenario counts too
function setCharacterCardText(card, disabled) {
    characterCardPersonality.value=card?.personality??""; characterCardDescription.value=card?.description??""; characterCardFirstMes.value=card?.firstMes??"";
    characterCardSystemPromptText.value=card?.systemPrompt??""; characterCardPostHistoryText.value=card?.postHistoryInstructions??"";
    characterCardSavedPersonality=characterCardPersonality.value; characterCardSavedDescription=characterCardDescription.value; characterCardSavedFirstMes=characterCardFirstMes.value;
    for(const field of [characterCardPersonality,characterCardDescription,characterCardFirstMes]) field.disabled=disabled;
    cardTexts.fill(card,disabled); // T280
    refreshCharacterCardBudget();
}
/** v0.8.10.20: each card option's (read-only) card text is shown only while the option is checked, as in Gold Experience. */
function updateCardOptionTexts() { characterCardSystemPromptText.hidden = !characterCardSystemPrompt.checked; characterCardPostHistoryText.hidden = !characterCardPostHistory.checked; }
characterCardSystemPrompt.addEventListener("change", updateCardOptionTexts); characterCardPostHistory.addEventListener("change", updateCardOptionTexts);
/** v0.8.11.3: the display settings to save (the typing speed is kept within 0..1 on its 0.05 step). */
function characterDisplayPayload() {
    clampNumberInput(characterTypingSpeed, String(DEFAULT_TYPING_SECONDS));
    // v0.8.15.16: never for an AI (it has no Active Context).
    // v0.8.19.61: the editor page ([Edit]) does not set the hover (absent: the server keeps the Character's).
    // v0.8.19.227: and the card's values (full only: characterValuesPayload)
    if (PAGE_CHARACTER) return { typingSecondsPerCharacter: Number(characterTypingSpeed.value), ...characterValuesPayload() };
    return { activeContextHover: document.querySelector("#character-sex").value !== "ai" && characterActiveContextHover.checked, typingSecondsPerCharacter: Number(characterTypingSpeed.value), ...characterValuesPayload() };
}
function characterEditorDirty() { return characterEditorBaseline !== null && characterEditorSnapshot() !== characterEditorBaseline; }
function confirmCloseCharacterEditor() { return !characterEditorDirty() || confirm(t("confirm.discardEditor")); }

/** v0.8.19.2: the one address of a Character's settings and card texts; `level` says how much this screen may do with it. */
const EDIT_LEVEL = PAGE_LEVEL || "full"; // v0.8.19.3: the page's level (the list's editor is full)
// v0.8.19.150: the full editor ([Read and write memories]) edits a Character that sleeps, so [Compare AI models] could never work there
document.querySelector("#character-model-compare").hidden = EDIT_LEVEL === "full";
const characterUrl = (characterId) => `/api/characters/${encodeURIComponent(characterId)}?level=${EDIT_LEVEL}`;
async function loadCharacterCardEditor(characterId, expectedCardFile = "") {
    for (const field of [characterCardPersonality, characterCardDescription, characterCardFirstMes]) field.disabled = true;
    setCharacterCardStatus(t("status.cardLoading"));
    try {
        const { card } = await apiJson(characterUrl(characterId), { cache: "no-store" }); // v0.8.19.2: the one request for a Character
        if (expectedCardFile && card.cardFile !== expectedCardFile) throw new Error(t("error.cardFileChanged", { expected: expectedCardFile, actual: card.cardFile }));
        setCharacterCardText(card,false); characterCardLoadedFile=card.cardFile??""; showCharacterCardAssets(card.assets); // T279
        setCharacterCardStatus(t("status.cardLoaded", { file:card.cardFile, keyword:card.keyword, count:characterCardDescription.value.length.toLocaleString(formatLocale(currentLocale)) })); return true;
    } catch(error) { setCharacterCardText(null,true); characterCardLoadedFile=""; showCharacterCardAssets([]); setCharacterCardStatus(t("status.cardLoadFailed",{message:error.message}),true); return false; }
}
/** T279: the assets of the Character's card as read (Card information shows them again when a loaded card is taken off). */
let characterCardAssets = [], characterCardPicture = "", loadedCardPicture = "";
function showCharacterCardAssets(assets) { characterCardAssets = Array.isArray(assets) ? assets : []; renderCardAssets(document.querySelector("#character-card-assets"), characterCardAssets, t, characterCardPicture); }
/** T279: the loaded card's pictures (its main icon: the chosen file's picture), or none to show the Character's own again. */
function showLoadedCardAssets(file, assets) {
    if (loadedCardPicture) URL.revokeObjectURL(loadedCardPicture);
    loadedCardPicture = file ? URL.createObjectURL(file) : "";
    renderCardAssets(document.querySelector("#character-card-assets"), file ? assets : characterCardAssets, t, file ? loadedCardPicture : characterCardPicture);
}

async function acquireCharacterEditSession(characterId) {
    const session = await apiJson(`/api/admin/characters/${encodeURIComponent(characterId)}/edit-session`, { method: "POST" });
    characterEditSession = session;
    startEditBeat();
    return session;
}
/**
 * v0.8.19.202: the open editor tells its session it is still there once a minute; a session whose page is gone falls silent,
 * and the server then lets the next editor have the Character (it used to keep it until Heaven's Door ended).
 */
function startEditBeat() {
    characterEditBeat ??= setInterval(() => {
        const held = characterEditSession;
        if (!held) return;
        void fetch(`/api/admin/characters/${encodeURIComponent(held.characterId)}/edit-session`, { method: "PUT", headers: { "x-heavens-door-edit-session": held.sessionId } }).catch(() => {});
    }, 60_000);
}
function stopEditBeatWhenClosed() {
    if (!characterEditSession && characterEditBeat) { clearInterval(characterEditBeat); characterEditBeat = null; }
}
async function releaseCharacterEditSession() {
    const session = characterEditSession;
    if (!session) return;
    await apiJson(`/api/admin/characters/${encodeURIComponent(session.characterId)}/edit-session`, {
        method: "DELETE",
        headers: { "x-heavens-door-edit-session": session.sessionId },
    });
    if (characterEditSession?.sessionId === session.sessionId) characterEditSession = null;
    stopEditBeatWhenClosed();
}
function editSessionHeaders(extra = {}) {
    if (EDIT_LEVEL !== "full") return { ...extra }; // v0.8.19.3: below full no edit session (the server holds the folder for a write)
    if (!characterEditSession?.sessionId) throw new Error("Character edit ownership is not active.");
    return { ...extra, "x-heavens-door-edit-session": characterEditSession.sessionId };
}
async function closeCharacterEditor() {
    try { await releaseCharacterEditSession(); characterDialog.close(); }
    catch (error) { setDialogMessage(characterDialogMessage, error.message); return; }
    if (PAGE_LEVEL) closeSinglePage(); // v0.8.19.3: the page of one Character closes with its editor
}
/** v0.8.19.3: the page opened for one Character (a tab Akane Chat opened may be closed by a script; otherwise the user is asked to). */
function closeTabPage() {
    try { window.close(); } catch { /* a tab the user opened may refuse */ }
    setManageMessage(t("manage.closeTab"));
}
/** v0.8.19.127: the Settings page takes the frame away */
function closePopupPage() { tellPopupHost({ closed: true }); }
const closeSinglePage = PAGE_POPUP ? closePopupPage : closeTabPage;
/** v0.8.19.127: a page in a frame that could not open its editor gives the Settings page back, with what went wrong */
function followPopupHost() {
    if (!PAGE_POPUP) return;
    tellPopupHost(characterDialog.open ? { shown: true } : { closed: true, message: manageMessage.textContent, error: true }); // v0.8.19.130: shown
}
/**
 * v0.8.19.130 (as the Embedding model's setting): an [Auto] check box first in [Cognition / Memory] and [Detailed settings];
 * checked, the fold has a new Character's settings and hides its items (auto-mark.js). Checked on opening when the Character's
 * settings are those ([Cognition / Memory]: and it was saved with [Auto], so that its AI model follows the default, whatever model it has
 * for the moment; a model of its own that is the same as the default is its own: A98-01); a change of the type applies the initial ones
 * again while it is checked.
 */
function resetCognition() {
    const sex = document.querySelector("#character-sex").value;
    fillCharacterCognition({ cognition: NEW_CHARACTER_COGNITION }, sex); consultModels.set([]);
    characterWebSearch.checked = true; characterActiveContextHover.checked = false;
    document.querySelector("#character-model").value = defaultCharacterModel(); // T339
}
/**
 * T339: the AI model of [Auto] of Cognition / Memory when the pull-down offers it, else the model chosen: the default AI model. A Character that
 * follows the default already keeps the model it has: it takes the settings' default itself, and has none to take while the settings choose none.
 */
function defaultCharacterModel() {
    const model = characterModelFollowsDefault ? characterEditorOriginalModel : characterDefaultModelId;
    const offered = [...document.querySelector("#character-model").options].some((option) => option.value === model);
    return offered ? model : effectiveCharacterModel();
}
/** T339: whether a save says that the AI model follows the default AI model: [Auto] of Cognition / Memory checked, on a page that shows the fold (simple shows none and sends the model as it is). */
function characterModelFollows() { return EDIT_LEVEL !== "simple" && cognitionAuto.checked(); }
/** T339: the AI model a save sends: the default while it follows it (the field, not shown then, gets it too), else the one chosen. */
function characterModelToSave() {
    const select = document.querySelector("#character-model");
    if (characterModelFollows() && select.value !== defaultCharacterModel()) { select.value = defaultCharacterModel(); afterCharacterModelChoice(); }
    return effectiveCharacterModel();
}
/** T339: what follows the chosen AI model (the key rule, the fallback lines, the searches of one utterance, the card's size against it). */
function afterCharacterModelChoice() { updateCharacterApiKeyRule(); updateCharacterModelRoute(); updateWebSearchLimit(); refreshCharacterCardBudget(); }
function afterCognitionReset() { consultModels.set(consultModels.selected()); afterCharacterModelChoice(); updateCognitionVisibility(); }
function resetDetails() {
    characterCardSystemPrompt.checked = false; characterCardPostHistory.checked = false;
    characterTypingSpeed.value = String(DEFAULT_TYPING_SECONDS); setReproductiveFields(undefined, document.querySelector("#character-sex").value);
    characterSleep.fill({}); // T300: the age's default
    if (!characterAlwaysOn.disabled) characterAlwaysOn.checked = false; // T339: a new Character is not kept running (not answered by Akane Chat: left as shown)
}
/** T300: the bedtime and wake-up time are in [Detailed settings], so [Auto] of Cognition / Memory does not look at them. */
function cognitionWithoutSleep(payload) { const { sleepBedTime, sleepWakeTime, ...cognition } = payload.cognition; return { ...payload, cognition }; }
function afterDetailsReset() { updateCardOptionTexts(); updateReproductiveVisibility(); }
const cognitionAuto = installAutoBox(document.querySelector("#character-cognition-details"), { t,
    reset: resetCognition, after: afterCognitionReset, saved: () => characterModelFollowsDefault, state: () => ({ ...cognitionWithoutSleep(characterCognitionPayload()), hover: characterActiveContextHover.checked }) });
const detailsAuto = installAutoBox(document.querySelector("#character-other-details"), { t,
    reset: resetDetails, after: afterDetailsReset, state: () => ({ alwaysOn: characterAlwaysOn.checked, typing: characterTypingSpeed.value, sleep: characterSleep.state(), system: characterCardSystemPrompt.checked, post: characterCardPostHistory.checked, ...characterReproductivePayload() }) });
document.getElementById("character-sex").addEventListener("change", () => { cognitionAuto.reapply(); detailsAuto.reapply(); }); // after the type's own listener's place in the file
/** v0.8.19.3: the page's one Character (by its id or its instance id), read on its road: awake, as it has itself. */
async function openSingleCharacter() {
    manageScreen.classList.add("single-character");
    if (EDIT_LEVEL !== "full") document.title = t("character.editTitle"); // v0.8.19.127: Edit character (until 0.8.19.126 Settings)
    const entry = (adminConfig.characters ?? []).find((item) => item.id === PAGE_CHARACTER || item.instanceId === PAGE_CHARACTER);
    if (!entry) { setManageMessage(t("manage.notFound", { id: PAGE_CHARACTER }), true); return; }
    let character = entry;
    if (EDIT_LEVEL !== "full") {
        const read = await apiJson(characterUrl(entry.id), { cache: "no-store" });
        pageRoad = read.road;
        character = { ...entry, ...read.character, id: entry.id, cardFile: entry.cardFile, features: entry.features };
    }
    await openCharacterEditor(character);
}

/**
 * The editor of a Character (the dialog), filled from its settings. v0.8.19.95 (the next ten most complex
 * functions to 20 or less, by meaning; this was 112): its parts are functions of their own, in the order and with the
 * effects of the one function before: the title, the names, the type, the memory and research settings, the card's
 * switches and the rest.
 */
async function openCharacterEditor(character = null) {
    setDialogMessage(characterDialogMessage, "");
    if (!character) { setManageMessage(t("error.existingCharacterOnly"), true); return; }
    if (EDIT_LEVEL === "full") { // v0.8.19.3: below full no edit session
        try { await acquireCharacterEditSession(character.id); }
        catch (error) { setManageMessage(error.message, true); return; }
    }
    try {
    resetMemorySettle(); // T169
    document.querySelector("#character-dialog-title").textContent = characterDialogTitle();
    await fillCharacterNames(character);
    const sex=character.sex;
    fillCharacterType(character, sex);
    fillCharacterCognition(character, sex);
    characterSleep.fill(character.cognition ?? {}); // T300
    fillCharacterSwitches(character);
    fillCharacterBodyAndPanels(character, sex);
    fillCharacterCard(character);
    await loadAlwaysOn(character.id); // v0.8.19.158
    characterEditorBaseline=null; characterDialog.showModal(); await loadCharacterCardEditor(character.id,character.cardFile); cognitionAuto.follow(); detailsAuto.follow(); characterEditorBaseline=characterEditorSnapshot(); // v0.8.19.130: [Auto]
    void venueEditor.load(); // v0.8.18.10: the venues as the Character will have them at its next start
    } catch (error) {
        try { await releaseCharacterEditSession(); } catch { /* Keep the original open failure. */ }
        setManageMessage(error.message, true);
    }
}

/** v0.8.19.216: whose RAG documents the editor shows: Heaven's Door's own (full) every Character's, the detailed one (the menu's [Edit character]) an AI's or a Synthetic's. */
function ragShownFor(sex) {
    if (EDIT_LEVEL === "simple") return false;
    return EDIT_LEVEL === "full" || sex === "ai" || sex === "synthetic";
}
/** v0.8.19.95 (from openCharacterEditor): the reproductive settings (v0.8.15.167), the memory panels (RAG: ragShownFor), the lineage */
function fillCharacterBodyAndPanels(character, sex) {
    characterLoadedReproductiveLifecycle=character.features?.reproductiveLifecycle===true; characterLoadedSexChanged=character.sexChanged===true; setReproductiveFields(character.reproductive,sex);
    characterCognitionFamily=cognitionFamilyForUi(sex); void loadRag(ragShownFor(sex)?character.id:null); document.querySelector("#character-cognition-details").open=false; document.querySelector("#character-other-details").open=false; populateLineageEditor(character); updateCognitionVisibility(); updateCharacterDetailsVisibility();
}

/** v0.8.19.95 (from openCharacterEditor): the card's picture field, its texts and status (v0.8.18.10: nothing loaded yet) */
function fillCharacterCard(character) {
    characterImageFile.value="";
    showCharacterPicture(character); // v0.8.19.156
    characterCardLoadedFile=""; setCharacterCardText(null,true);
    setCharacterCardStatus(t("status.cardLoading"));
    setLoadedCard(null);
}

/**
 * v0.8.19.156 (one UI/UX, as [Icon picture]): both [Change image] (in the card's row and at the bottom left) show the
 * Character's picture now (asked afresh, so a replaced one shows).
 */
function showCharacterPicture(character) {
    const src = `/api/admin/characters/${encodeURIComponent(character.id)}/icon.png?v=${Date.now()}`;
    characterCardPicture = src; // T279: the main icon in Card information
    for (const button of document.querySelectorAll(".character-image-button")) showPictureOnButton(button, src, character.name ?? character.id, t("character.changeImage"));
}
/** v0.8.19.156: both [Change image] wait while a picture is replaced. */
function characterImageButtonsBusy(busy) { for (const button of document.querySelectorAll(".character-image-button")) button.disabled = busy; }

/** v0.8.19.61: the list's editor, opened by [Read and write memories], is named so; the editor page ([Edit]) as before. */
function characterDialogTitle() {
    // v0.8.19.106: always with a Character (openCharacterEditor returns before without one); a new or imported card's title was never reached
    // v0.8.19.127 (as the other editors): the page of one Character is Edit character at every level (until 0.8.19.126 Settings below full)
    return !PAGE_CHARACTER ? t("process.memoryReadWrite") : t("character.editTitle");
}

/** v0.8.19.95 (from openCharacterEditor): the id (fixed once made), the name, the card's file, the birth date and the AI model */
async function fillCharacterNames(character) {
    document.querySelector("#character-original-id").value=character.id;
    const idInput=document.querySelector("#character-id"); idInput.value=character.id; idInput.readOnly=true;
    document.querySelector("#character-name").value=character.name??"";
    const cardFileInput=document.querySelector("#character-card-file"); cardFileInput.value=character.cardFile??""; cardFileInput.readOnly=true;
    document.querySelector("#character-birth-date").value=character.birthDate??"";
    characterEditorOriginalModel=character.model??""; characterModelFollowsDefault=character.modelFollowsDefault===true; await refreshCharacterModelOptions(character.model??"");
}

/**
 * v0.8.15.19 (B2): the card's own type, never a default (a card without one is not listed: it is that Character's error).
 * v0.8.10.17 / v0.8.13.1: a Human type can be changed to another Human type or cyberized (Prosthetic); every other type
 * stays fixed. v0.8.13.22: Not set can be set once to male / female / diverse (not cyberized before that); nothing can be
 * changed to Not set. v0.8.15.0: an AI can become a Synthetic (once; it cannot be undone). v0.8.15.169: a Prosthetic can
 * become a Synthetic too. v0.8.19.3: the type, the birth date and the sex before cyberization are changed at full only.
 */
function fillCharacterType(character, sex) {
    const sexSelect=document.querySelector("#character-sex"); sexSelect.value=sex;
    characterLoadedSex=sex; characterSelectedSex=sex; const human=HUMAN_TYPES.includes(sex), unset=sex==="unspecified";
    const loadedAi=sex==="ai", loadedProsthetic=sex==="prosthetic";
    for(const option of sexSelect.options) option.disabled=!typeChoiceOpen(option.value, sex);
    const changeable=human||unset||loadedAi||loadedProsthetic;
    sexSelect.disabled=!changeable; characterTypeLockNote.hidden=changeable; document.querySelector("#character-type-ai-note").hidden=!loadedAi; document.querySelector("#character-type-prosthetic-note").hidden=!loadedProsthetic; characterTypeHumanNote.hidden=!human; document.querySelector("#character-type-unspecified-note").hidden=!unset;
    characterPreCyberizationSex.value=sex==="prosthetic"?(character.preCyberizationSex??""):"";
    const below=EDIT_LEVEL!=="full"; // T339: below full they are shown only, as disabled fields (until then the birth date was a read-only field that looked like one to fill in)
    if(below)sexSelect.disabled=true;characterPreCyberizationSex.disabled=below;document.querySelector("#character-birth-date").disabled=below;
}

/** v0.8.19.95: whether the type `value` can be chosen for a Character of the type `sex` (see fillCharacterType) */
function typeChoiceOpen(value, sex) {
    if (sex === "unspecified") return ["unspecified", ...HUMAN_TYPES].includes(value);
    if (sex === "ai") return ["ai", "synthetic"].includes(value);
    if (sex === "prosthetic") return ["prosthetic", "synthetic"].includes(value);
    return !(HUMAN_TYPES.includes(sex) && !HUMAN_TYPES.includes(value) && value !== "prosthetic");
}

/** v0.8.19.95 (from openCharacterEditor): the memory and research settings (their defaults when not set; an AI keeps more live messages) */
function fillCharacterCognition(character, sex) {
    const cognition = character.cognition ?? {};
    fillCharacterResearch(cognition, sex);
    fillRecallAvoidance(document, cognition, sex); // v0.8.19.231
    fillAssociationDepth(document, cognition); // v0.8.19.233
    fillWebSearchLimit(document, cognition, selectedCharacterModelOption()); // T210
    characterEpisodicMemory.checked=cognition.episodicMemory??true;characterLongMemory.checked=cognition.longTermMemory??true;characterLiveMessages.value=String(cognition.liveMessages??(sex==="ai"?64:24));
    characterJsonlDirect.checked=cognition.jsonlDirectAccess??false;characterSemanticKnowledge.checked=cognition.semanticKnowledge??true;characterAcquiredIdentity.checked=cognition.acquiredIdentity??true;characterGroupAuxDecides.checked=cognition.groupDirectReply!==true;consultModels.set(cognition.consultModels);consultModels.setShown(cognition.showInnerTalk);consultModels.setMakesOwn(cognition.makeOwnVoices);
}

/** v0.8.19.95 (from openCharacterEditor): Web search, the card's system prompt and post-history instructions, the hover, the typing speed */
function fillCharacterSwitches(character) {
    characterWebSearch.checked=character.webSearch??true;
    characterCardGreetingChoice.value=character.cardGreetingChoice===true?"choice":"first"; characterCardSystemPrompt.checked=character.cardSystemPrompt===true; characterCardPostHistory.checked=character.cardPostHistoryInstructions===true; updateCardOptionTexts();
    characterActiveContextHover.checked=character.activeContextHover===true; characterTypingSpeed.value=String(character.typingSecondsPerCharacter??DEFAULT_TYPING_SECONDS);
    characterCardValues.value=valuesToText(character); // v0.8.19.227
    // v0.8.23.18 (T130): shown only while the Character has it on (nothing here turns it on); v0.8.23.21: in the AI model's [Detailed settings]
    characterJurisdiction=character.features?.jurisdictionSwitch===true?{on:true,model:character.features.jurisdictionModel,url:`/api/admin/characters/${encodeURIComponent(character.id)}/jurisdiction`}:null;
}
/** v0.8.19.227: the card's values to save: only the full level changes them (below it they are not sent; the server keeps them). */
function characterValuesPayload() { return EDIT_LEVEL === "full" ? { values: valuesFromText(characterCardValues.value) } : {}; }

async function loadAdminConfig() {
    adminConfig=await apiJson("/api/admin/config",{cache:"no-store"}); currentTimeZone=adminConfig.timeZone; document.querySelector("#app-version").textContent=`v${adminConfig.version}`;
}
async function refreshAfterAdminChange(keepMessage = false) { await loadAdminConfig(); renderAdminLists(keepMessage); }

/** v0.8.23.1.3 (from characterForm's submit): the form's values to save; undefined after its message when they cannot be read */
function characterFormPayload() {
    let payload;
    try {
        const id=document.querySelector("#character-id").value.trim(); const cardFile=document.querySelector("#character-card-file").value.trim()||`${id}.png`; const model=characterModelToSave(); if(!model)throw new Error(t("error.characterModelRequired"));
        payload={id,name:document.querySelector("#character-name").value.trim(),cardFile,birthDate:document.querySelector("#character-birth-date").value,model,...characterTypePayload(),...characterCognitionPayload(),modelFollowsDefault:characterModelFollows(),cardGreetingChoice:characterCardGreetingChoice.value==="choice",cardSystemPrompt:characterCardSystemPrompt.checked,cardPostHistoryInstructions:characterCardPostHistory.checked,...characterDisplayPayload(),...characterReproductivePayload()};
    } catch(error){setDialogMessage(characterDialogMessage,error.message);return;}
    return payload;
}
/** v0.8.23.1.3 (from characterForm's submit): the questions of a type change; false (undefined) when one is answered no */
function confirmCharacterTypeChange() {
    if(characterAiToSynthetic()&&!confirm(t("confirm.aiToSynthetic")))return;
    if(characterProstheticToSynthetic()&&!confirm(t("confirm.prostheticToSynthetic")))return; // v0.8.15.169
    if(characterTypeChanging()&&!characterCyberizing()&&!characterSettingType()&&!characterAiToSynthetic()&&!characterProstheticToSynthetic()&&!confirm(t("confirm.typeChange")))return;
    if(characterSettingType()&&!confirm(t("confirm.typeSet",{type:characterTypeLabel(document.querySelector("#character-sex").value)})))return;
    return true;
}
/** v0.8.23.1.3 (from characterForm's submit): what is sent for the editor's level */
function characterSentFields(payload) {
    // v0.8.19.2: one request saves the settings and the card's texts (PUT /api/characters/<id>?level=; the server chooses the road).
    // v0.8.19.3: below full only what the level may change is sent (simple: the name and the AI model; detailed: all but the
    // type, the birth date and the body), so a value this screen does not show is never sent back as a change.
    const sent=EDIT_LEVEL==="simple"?{name:payload.name,model:payload.model}:EDIT_LEVEL==="detailed"?Object.fromEntries(Object.entries(payload).filter(([key])=>!["sex","birthDate","preCyberizationSex","reproductive","reproductiveLifecycle"].includes(key))):payload;
    return sent;
}
/**
 * v0.8.23.1.3 (from characterForm's submit): the one request, then [Always on], the card's saved texts and its picture.
 * T216 (A95-02): the card's settings are saved once the one request is answered, so the number of searches kept while its field is
 * not shown is the saved one from then on, even when [Always on] or the picture then fails.
 */
async function putCharacterSettings(originalId, payload, sent, cardChanged) {
    const saved=await apiJson(characterUrl(originalId),{method:"PUT",headers:editSessionHeaders({"content-type":"application/json"}),body:JSON.stringify({character:sent,...(cardChanged?{card:{description:characterCardDescription.value,personality:characterCardPersonality.value,firstMes:characterCardFirstMes.value,...cardTexts.values(),expectedCardFile:characterCardLoadedFile}}:{})})}); 
    keepSavedWebSearchLimit(document,sent.cognition); // T210; T216: as soon as the card has it
    if(sent.modelFollowsDefault!==undefined){characterEditorOriginalModel=sent.model;characterModelFollowsDefault=sent.modelFollowsDefault;} // T339: the page stays open on what is saved
    await saveAlwaysOn(originalId); // v0.8.19.158: [Always on] (Akane Chat)
    if(cardChanged){characterCardSavedDescription=characterCardDescription.value;characterCardSavedPersonality=characterCardPersonality.value;characterCardSavedFirstMes=characterCardFirstMes.value;cardTexts.markSaved();}
    // v0.8.18.10: a Character Card read in: its picture too (the texts went with the card above)
    if(loadedCard){await apiJson(`/api/admin/characters/${encodeURIComponent(originalId)}/image`,{method:"PUT",headers:editSessionHeaders({"content-type":"image/png"}),body:loadedCard.file});setLoadedCard(null);}
    return saved;
}
/** v0.8.23.1.3 (from characterForm's submit): after [Save]: close, stay on the page of one Character, or close the list's editor */
async function afterCharacterSaved(saved, payload, andClose) {
    // v0.8.19.3: the page of one Character stays open on its editor and says how the change applies (awake: at once)
    if(PAGE_LEVEL&&andClose){characterEditorBaseline=characterEditorSnapshot();await closeCharacterEditor();return;} // v0.8.19.63: saved, then closed
    if(PAGE_LEVEL){characterEditorBaseline=characterEditorSnapshot();setDialogMessage(characterDialogMessage,t(saved.restartRequired===false?"manage.savedAwake":"manage.savedAsleep",{name:payload.name}),false);return;}
    characterEditorBaseline=characterEditorSnapshot();await releaseCharacterEditSession();characterDialog.close();await refreshAfterAdminChange();setManageMessage(t("status.savedRestartRequired",{name:payload.name}));
}

// v0.8.19.63: [Save and close], on the page of one Character only (the list's editor closes on [Save])
for (const button of document.querySelectorAll("[data-save-close]")) button.hidden = !PAGE_LEVEL;
characterForm.addEventListener("submit", async (event) => {
    const andClose = event.submitter?.dataset?.saveClose === "1"; // v0.8.19.63
    event.preventDefault(); if(characterEditorSaving)return; const originalId=document.querySelector("#character-original-id").value;
    if (!originalId) { setDialogMessage(characterDialogMessage, t("error.existingCharacterOnly")); return; }
    if(!confirmAutonomousResearchWebSearch())return;
    const payload=characterFormPayload(); if(!payload)return;
    if(!confirmCharacterTypeChange())return;
    const cardChanged=Boolean(originalId)&&!characterCardDescription.disabled&&characterCardTextChanged();
    if(cardChanged&&payload.cardFile!==characterCardLoadedFile){setCharacterCardStatus(t("error.cardRenameConflict"),true);setDialogMessage(characterDialogMessage,t("error.cardRenameConflict"));return;}
    const sent=characterSentFields(payload);
    try { characterEditorSaving=true; const saved=await putCharacterSettings(originalId,payload,sent,cardChanged); await afterCharacterSaved(saved,payload,andClose);
    } catch(error){setDialogMessage(characterDialogMessage,error.message);setCharacterCardStatus(t("error.saveFailed",{message:error.message}),true);} finally{characterEditorSaving=false;}
});

for(const button of document.querySelectorAll("[data-close-dialog]")){button.addEventListener("click",()=>{if(characterDialog.open&&!confirmCloseCharacterEditor())return;void closeCharacterEditor();});}
// v0.8.15.18: only the dialog's own cancel (Esc). Cancelling a file picker inside it (picture, RAG) sends a "cancel" that
// bubbles up to here, and closed the editor.
characterDialog.addEventListener("cancel",event=>{if(event.target!==characterDialog)return;event.preventDefault();if(!confirmCloseCharacterEditor())return;void closeCharacterEditor();});
// v0.8.18.10 (Heaven's Door's full editor gets the Character Card's reading and [Social networks and boards]): as Akane Chat's "Edit".
// [Social networks and boards]: a Character that is a book: what is set waits for its next start (character-venues.ts); every change
// carries the edit session.
// v0.8.19.3: an awake Character (the page of one Character below full) keeps its venues itself and can try them.
const venueEditor = installVenueEditor({ t, book: () => pageRoad !== "character",
    base: () => `/api/admin/characters/${encodeURIComponent(document.querySelector("#character-original-id").value)}`,
    apiJson: (url, options = {}) => apiJson(url, options.method && options.method !== "GET" ? { ...options, headers: editSessionHeaders({ "content-type": "application/json", ...(options.headers ?? {}) }) } : options) });
document.querySelector("#venue-cancel").addEventListener("click", () => document.querySelector("#venue-dialog").close());
characterDialog.addEventListener("close", () => { venueEditor.reset(); setLoadedCard(null); });
// [Load a Character Card]: the name, the profile, the personality and the first message into the fields; [Save] writes them and the picture.
const cardLoadButton = document.querySelector("#character-card-load"), cardLoadFile = document.querySelector("#character-card-load-file");
const cardLoadStatus = document.querySelector("#character-card-load-status"), cardLoadClear = document.querySelector("#character-card-load-clear");
let loadedCard = null; // { file, before: { name, description, personality, firstMes } }
function setLoadedCard(next, text = "", error = false) {
    loadedCard = next;
    cardLoadStatus.textContent = text; cardLoadStatus.classList.toggle("error", error);
    cardLoadClear.hidden = !next;
}
cardLoadButton.addEventListener("click", () => cardLoadFile.click());
cardLoadFile.addEventListener("change", async () => {
    const file = cardLoadFile.files?.[0]; cardLoadFile.value = "";
    if (!file) return;
    const chosen = await chooseCardFile(file); // T279: PNG, CHARX or JSON
    if ("error" in chosen) { setLoadedCard(loadedCard, t("cardLoad.invalid", { file: file.name }), true); return; }
    const { read } = chosen;
    const name = document.querySelector("#character-name");
    const before = loadedCard?.before ?? { name: name.value, description: characterCardDescription.value, personality: characterCardPersonality.value, firstMes: characterCardFirstMes.value, texts: cardTexts.snapshot() };
    name.value = read.name.slice(0, 80);
    characterCardDescription.value = read.description; characterCardPersonality.value = read.personality; characterCardFirstMes.value = read.firstMes;
    cardTexts.load(read.fields); // T280: its nickname, scenario and greetings
    for (const field of [characterCardDescription, characterCardPersonality, characterCardFirstMes]) field.dispatchEvent(new Event("input"));
    setLoadedCard({ file: chosen.file, before }, t("cardLoad.loaded", { file: file.name, name: read.name }));
    showLoadedCardAssets(chosen.file, read.assets); // T279: the loaded card's pictures
});
cardLoadClear.addEventListener("click", () => {
    if (!loadedCard) return;
    const { before } = loadedCard;
    document.querySelector("#character-name").value = before.name;
    characterCardDescription.value = before.description; characterCardPersonality.value = before.personality; characterCardFirstMes.value = before.firstMes;
    cardTexts.restore(before.texts); // T280
    for (const field of [characterCardDescription, characterCardPersonality, characterCardFirstMes]) field.dispatchEvent(new Event("input"));
    setLoadedCard(null);
    showLoadedCardAssets(null); // T279: the Character's own again
});
// v0.8.10.15: choose a picture, choose the part to show (as in SillyTavern), and it is applied at once (edit session as before).
characterImageChooseButton.addEventListener("click",()=>characterImageFile.click());
document.querySelector("#character-image-choose-bottom").addEventListener("click",()=>characterImageFile.click()); // v0.8.19.156: the bottom left one
characterImageFile.addEventListener("change",async()=>{
    const id=document.querySelector("#character-original-id").value,file=characterImageFile.files?.[0]; characterImageFile.value="";
    if(!id||!file)return;
    const png=await cropImage(file,{t}); if(!png)return;
    characterImageButtonsBusy(true); setCharacterCardStatus(t("status.imageReplacing")); // v0.8.19.156: both
    try{await apiJson(`/api/admin/characters/${encodeURIComponent(id)}/image`,{method:"PUT",headers:editSessionHeaders({"content-type":"image/png"}),body:png});setCharacterCardStatus(t("status.imageReplacedRestart"));showCharacterPicture({ id });await refreshAfterAdminChange();} // v0.8.19.156: the new picture in the buttons
    catch(error){setCharacterCardStatus(t("error.imageReplaceFailed",{message:error.message}),true);}
    finally{characterImageButtonsBusy(false);}
});
// v0.8.10.15: export the card PNG as stored (SillyTavern-compatible); unsaved edits are not in it.
characterCardExportButton.addEventListener("click",async()=>{
    const id=document.querySelector("#character-original-id").value; if(!id||(characterEditorDirty()&&!confirm(t("confirm.exportUnsaved"))))return;
    characterCardExportButton.disabled=true;
    try{
        const response=await fetch(`/api/admin/characters/${encodeURIComponent(id)}/card.png`,{cache:"no-store"});
        if(!response.ok){const payload=await response.json().catch(()=>({}));throw new Error(payload.error??`${response.status} ${response.statusText}`);}
        saveDownload(await response.blob(),downloadFileName(response.headers.get("content-disposition"),`${id}.png`));
    }catch(error){setCharacterCardStatus(t("error.exportFailed",{message:error.message}),true);}
    finally{characterCardExportButton.disabled=false;}
});
// v0.8.13.6: Fork. The Character is a book in this edit session; its saved state is copied into a new Character with
// the next free ID (source ID + 2, 3, ...) and the name typed here. It belongs to the USER active in Akane Chat; when that
// USER is not the source's producer, the producer agrees first in the source's 1:1 chat.
let forkState = null;
const forkUrl = (id, suffix = "") => `/api/admin/characters/${encodeURIComponent(id)}/fork${suffix}`;
function renderForkDialog() {
    const info = forkState?.info; if (!info) return;
    document.querySelector("#fork-title").textContent = t("fork.title", { name: info.sourceName });
    document.querySelector("#fork-new-id").value = info.newId ?? "";
    const producer = document.querySelector("#fork-producer");
    producer.textContent = info.activeUser ? t("fork.producer", { user: info.activeUser.name }) : "";
    const required = Boolean(info.consent) && info.consent !== "notRequired";
    const consent = document.querySelector("#fork-consent");
    consent.hidden = !required;
    consent.textContent = required ? t(`fork.consent.${info.consent}`, { producer: info.producer?.name ?? "", name: info.sourceName }) : "";
    document.querySelector("#fork-consent-actions").hidden = !required || info.consent === "approved";
    document.querySelector("#fork-consent-request").hidden = info.consent === "pending";
    document.querySelector("#fork-run").disabled = !info.allowed || (required && info.consent !== "approved");
    forkName.disabled = !info.allowed;
    setDialogMessage(forkMessage, info.allowed ? "" : t(`fork.reason.${info.reason}`));
}
async function loadForkInfo() {
    const id = document.querySelector("#character-original-id").value;
    try { forkState = { characterId: id, info: await apiJson(forkUrl(id), { cache: "no-store" }) }; renderForkDialog(); }
    catch (error) { document.querySelector("#fork-run").disabled = true; setDialogMessage(forkMessage, t("fork.failed", { message: error.message })); }
}
characterForkButton.addEventListener("click", () => {
    if (characterEditorDirty()) { setDialogMessage(characterDialogMessage, t("fork.saveFirst")); return; }
    forkState = null; forkName.value = ""; forkName.disabled = false; setDialogMessage(forkMessage, "");
    document.querySelector("#fork-title").textContent = t("fork.title", { name: document.querySelector("#character-name").value });
    document.querySelector("#fork-new-id").value = ""; document.querySelector("#fork-producer").textContent = ""; document.querySelector("#fork-consent").hidden = true; document.querySelector("#fork-consent-actions").hidden = true;
    document.querySelector("#fork-run").disabled = true;
    forkDialog.showModal(); void loadForkInfo();
});
document.querySelector("#fork-cancel").addEventListener("click", () => forkDialog.close());
document.querySelector("#fork-refresh").addEventListener("click", () => { void loadForkInfo(); });
document.querySelector("#fork-consent-request").addEventListener("click", async () => {
    const id = forkState?.characterId; if (!id) return;
    try { forkState = { characterId: id, info: await apiJson(forkUrl(id, "/consent"), { method: "POST", headers: editSessionHeaders(), body: "{}" }) }; renderForkDialog(); }
    catch (error) { setDialogMessage(forkMessage, t("fork.failed", { message: error.message })); }
});
forkForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const id = forkState?.characterId, name = forkName.value.trim(); if (!id) return;
    if (!name) { setDialogMessage(forkMessage, t("fork.nameRequired")); forkName.focus(); return; }
    const run = document.querySelector("#fork-run"); run.disabled = true; setDialogMessage(forkMessage, t("fork.working"), false);
    try {
        const forked = await apiJson(forkUrl(id), { method: "POST", headers: editSessionHeaders({ "content-type": "application/json" }), body: JSON.stringify({ name }) });
        forkDialog.close();
        await refreshAfterAdminChange(true);
        populateLineageEditor((adminConfig?.characters ?? []).find((item) => item.id === id) ?? null);
        setDialogMessage(characterDialogMessage, t(forked.started ? "fork.done" : "fork.doneNotStarted", { name: forked.name, id: forked.id, user: forked.producer?.name ?? "", script: forked.startScript ?? "" }), false);
    } catch (error) {
        setDialogMessage(forkMessage, t("fork.failed", { message: error.message }));
        if (error.code === "consentRequired") await loadForkInfo(); else run.disabled = false;
    }
});
// v0.8.13.7: Complete memory — the Character's memory of its 1:1 chat, read, rewritten or deleted while it is a book (this edit
// session). Only its memory changes; Akane Chat's record of the chat stays. The Character rebuilds the memories made
// from it (live conversation, Recent Episodic, LongMemory) when it is woken.
const memoryDialog = document.querySelector("#memory-dialog");
const memoryList = document.querySelector("#memory-list");
const memoryMessage = document.querySelector("#memory-message");
const memorySearch = document.querySelector("#memory-search");
let memoryState = { page: 0, query: "", data: null };
const memoryUrl = (suffix = "") => `/api/admin/characters/${encodeURIComponent(document.querySelector("#character-original-id").value)}/complete-memory${suffix}`;
function memoryTime(iso) { const value = isoToLocalDateTimeInput(iso); return value ? value.replace("T", " ") : String(iso ?? ""); }
/**
 * v0.8.13.10: the pager of both memory dialogs: "← Older" / "Newer →" and which of all the items are shown, counted from
 * the newest (page 0 is the newest). Hidden when everything fits on one page.
 */
function renderPager(prefix, data) {
    const pager = document.querySelector(`#${prefix}-dialog .memory-pager`);
    const pages = Number(data.pages ?? 1), page = Number(data.page ?? 0), total = Number(data.total ?? 0), size = 50;
    pager.hidden = pages <= 1;
    if (pages <= 1) return;
    document.querySelector(`#${prefix}-page-info`).textContent = t("memory.range", { total, from: page * size + 1, to: Math.min(total, (page + 1) * size) });
    document.querySelector(`#${prefix}-older`).disabled = page >= pages - 1;
    document.querySelector(`#${prefix}-newer`).disabled = page <= 0;
}
async function loadMemoryPage() {
    try {
        const data = await apiJson(`${memoryUrl()}?page=${memoryState.page}&q=${encodeURIComponent(memoryState.query)}`, { cache: "no-store", headers: editSessionHeaders() });
        memoryState.data = data; memoryState.page = data.page; renderMemory();
    } catch (error) { setDialogMessage(memoryMessage, t("memory.loadFailed", { message: error.message })); }
}
function renderMemory() {
    const data = memoryState.data; if (!data) return;
    renderPager("memory", data);
    document.querySelector("#memory-add").disabled = !data.lastId || !data.speakers?.length;
    if (!data.messages.length) { const empty = document.createElement("p"); empty.className = "form-note"; empty.textContent = t(memoryState.query ? "memory.noMatch" : "memory.empty"); memoryList.replaceChildren(empty); return; }
    memoryList.replaceChildren(...data.messages.map((message) => {
        const item = document.createElement("div"); item.className = `memory-item${message.own ? " own" : ""}${message.unspoken ? " unspoken" : ""}`;
        const head = document.createElement("div"); head.className = "memory-item-head";
        const who = document.createElement("span"); who.textContent = `${memoryTime(message.timestamp)} · ${message.speakerName}`;
        // v0.8.15.60: a search looks in every chat of the Character; a line of another chat says which (and is not edited here).
        if (message.chatId) { const mark = document.createElement("span"); mark.className = "memory-edited"; mark.textContent = ` ${t("memory.inChat", { chat: message.chatId })}`; who.append(mark); }
        if (message.edited) { const mark = document.createElement("span"); mark.className = "memory-edited"; mark.textContent = ` ${t("memory.edited")}`; who.append(mark); }
        if (message.added) { const mark = document.createElement("span"); mark.className = "memory-edited"; mark.textContent = ` ${t("memory.added")}`; who.append(mark); }
        // v0.8.13.57: the Character's own decision not to speak (not a message; nobody saw it), with its reason.
        if (message.unspoken) { const mark = document.createElement("span"); mark.className = "memory-edited"; mark.textContent = ` ${t(message.unspoken.decision === "withdrawn" ? "memory.unspokenWithdrawn" : message.unspoken.decision === "refused" ? "memory.unspokenRefused" : "memory.unspoken")}`; who.append(mark); }
        head.append(who);
        const text = document.createElement("p"); text.className = "memory-item-text";
        text.textContent = message.unspoken
            ? [message.unspoken.after ? t("memory.unspokenAfter", { said: message.unspoken.after }) : "", message.unspoken.reason ? t("memory.unspokenReason", { reason: message.unspoken.reason }) : t("memory.unspokenNoReason")].filter(Boolean).join("\n")
            : message.content;
        if (message.editable) {
            const actions = document.createElement("div"); actions.className = "memory-item-actions";
            const edit = document.createElement("button"); edit.type = "button"; edit.className = "ghost-button"; edit.textContent = t("common.edit");
            const remove = document.createElement("button"); remove.type = "button"; remove.className = "ghost-button"; remove.textContent = t("common.delete");
            edit.addEventListener("click", () => startMemoryEdit(item, text, message));
            remove.addEventListener("click", () => { void deleteMemoryMessage(message); });
            // v0.8.13.10: a message added right after this one.
            const after = document.createElement("button"); after.type = "button"; after.className = "ghost-button"; after.textContent = t("memory.addAfter");
            after.disabled = !data.speakers?.length;
            after.addEventListener("click", () => startMemoryAdd(item, message.id));
            actions.append(edit, remove, after); head.append(actions);
        }
        item.append(head, text);
        if (message.attachments?.length) { const files = document.createElement("p"); files.className = "form-note"; files.textContent = t("memory.attachments", { names: message.attachments.join(", ") }); item.append(files); }
        return item;
    }));
}
function startMemoryEdit(item, text, message) {
    if (item.querySelector("textarea")) return;
    const area = document.createElement("textarea"); area.rows = Math.min(12, Math.max(3, message.content.split("\n").length + 1)); area.value = message.content;
    const row = document.createElement("div"); row.className = "memory-item-actions";
    const save = document.createElement("button"); save.type = "button"; save.className = "small-button primary"; save.textContent = t("common.save");
    const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "ghost-button"; cancel.textContent = t("common.cancel");
    cancel.addEventListener("click", () => { area.remove(); row.remove(); text.hidden = false; });
    save.addEventListener("click", async () => {
        save.disabled = true;
        try { await apiJson(memoryUrl(`/${encodeURIComponent(message.id)}`), { method: "PUT", headers: editSessionHeaders({ "content-type": "application/json" }), body: JSON.stringify({ content: area.value }) }); setDialogMessage(memoryMessage, ""); await loadMemoryPage(); }
        catch (error) { save.disabled = false; setDialogMessage(memoryMessage, t("memory.failed", { message: error.message })); }
    });
    row.append(save, cancel); text.hidden = true; item.append(area, row); area.focus();
}
/** v0.8.13.10: the form for a message added after `afterId` (placed after `anchorItem`, or at the end of the list). */
function startMemoryAdd(anchorItem, afterId) {
    memoryList.querySelector(".memory-add-form")?.remove();
    const form = element("div", "memory-add-form");
    const who = element("label", "", `${t("memory.speaker")} `); const select = document.createElement("select");
    for (const speaker of memoryState.data?.speakers ?? []) { const option = document.createElement("option"); option.value = speaker.kind; option.textContent = speaker.name; select.append(option); }
    who.append(select);
    const area = document.createElement("textarea"); area.rows = 3;
    const row = element("div", "memory-item-actions");
    const save = button(t("common.save"), "small-button primary", async () => {
        save.disabled = true;
        try { await apiJson(memoryUrl(), { method: "POST", headers: editSessionHeaders({ "content-type": "application/json" }), body: JSON.stringify({ afterId, speaker: select.value, content: area.value }) }); setDialogMessage(memoryMessage, ""); await loadMemoryPage(); }
        catch (error) { save.disabled = false; setDialogMessage(memoryMessage, t("memory.failed", { message: error.message })); }
    });
    row.append(save, button(t("common.cancel"), "ghost-button", () => form.remove()));
    form.append(who, area, row);
    if (anchorItem) anchorItem.after(form); else memoryList.append(form);
    area.focus();
}
async function deleteMemoryMessage(message) {
    if (!confirm(t("memory.deleteConfirm"))) return;
    try { await apiJson(memoryUrl(`/${encodeURIComponent(message.id)}`), { method: "DELETE", headers: editSessionHeaders() }); setDialogMessage(memoryMessage, ""); await loadMemoryPage(); }
    catch (error) { setDialogMessage(memoryMessage, t("memory.failed", { message: error.message })); }
}
document.querySelector("#character-jsonl-direct-edit").addEventListener("click", () => {
    const name = document.querySelector("#character-name").value || document.querySelector("#character-original-id").value;
    memoryState = { page: 0, query: "", data: null }; memorySearch.value = ""; memoryList.replaceChildren(); setDialogMessage(memoryMessage, "");
    document.querySelector("#memory-title").textContent = t("memory.title", { name });
    document.querySelector("#memory-hint").textContent = t("memory.hint", { name });
    memoryDialog.showModal(); void loadMemoryPage();
});
let memorySearchTimer = 0;
memorySearch.addEventListener("input", () => { clearTimeout(memorySearchTimer); memorySearchTimer = setTimeout(() => { memoryState.query = memorySearch.value.trim(); memoryState.page = 0; void loadMemoryPage(); }, 300); });
document.querySelector("#memory-older").addEventListener("click", () => { memoryState.page += 1; void loadMemoryPage(); });
document.querySelector("#memory-newer").addEventListener("click", () => { memoryState.page = Math.max(0, memoryState.page - 1); void loadMemoryPage(); });
document.querySelector("#memory-close").addEventListener("click", () => memoryDialog.close());
document.querySelector("#memory-close-x").addEventListener("click", () => memoryDialog.close());
// v0.8.13.10: "+ Add" adds after the newest message (shown on the newest page).
document.querySelector("#memory-add").addEventListener("click", async () => {
    if (memoryState.page !== 0 || memoryState.query) { memoryState.page = 0; memoryState.query = ""; memorySearch.value = ""; await loadMemoryPage(); }
    if (memoryState.data?.lastId) startMemoryAdd(null, memoryState.data.lastId);
});
// v0.8.15.60: the Character's one chat index is made again from every record, on request.
document.querySelector("#memory-rebuild-index").addEventListener("click", async () => {
    if (!confirm(t("memory.rebuildIndexConfirm"))) return;
    const trigger = document.querySelector("#memory-rebuild-index"); trigger.disabled = true;
    try {
        const result = await apiJson(memoryUrl("/rebuild-index"), { method: "POST", headers: editSessionHeaders() });
        setDialogMessage(memoryMessage, t("memory.rebuildIndexDone", { count: result.chats.length }));
        await loadMemoryPage();
    } catch (error) { setDialogMessage(memoryMessage, t("memory.failed", { message: error.message })); }
    finally { trigger.disabled = false; }
});
document.querySelector("#memory-form").addEventListener("submit", (event) => event.preventDefault());
// v0.8.13.8: long-term memory (view only: it is made from the Complete Memory), Semantic Knowledge and Acquired
// Identity (view and edit directly). Edits wait until the Character applies them itself when woken.
const recordsDialog = document.querySelector("#records-dialog");
const recordsList = document.querySelector("#records-list");
const recordsMessage = document.querySelector("#records-message");
const recordsSearch = document.querySelector("#records-search");
let recordsState = { kind: "long", page: 0, query: "", data: null };
const recordsUrl = (suffix = "") => `/api/admin/characters/${encodeURIComponent(document.querySelector("#character-original-id").value)}/memory/${recordsState.kind}${suffix}`;
const unitText = (value) => Number(value ?? 0).toFixed(2);
function element(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
function button(label, className, onClick) { const node = element("button", className, label); node.type = "button"; node.addEventListener("click", onClick); return node; }
async function loadRecords() {
    try {
        const data = await apiJson(`${recordsUrl()}?page=${recordsState.page}&q=${encodeURIComponent(recordsState.query)}`, { cache: "no-store", headers: editSessionHeaders() });
        recordsState.data = data; recordsState.page = data.page ?? 0; renderRecords();
    } catch (error) { setDialogMessage(recordsMessage, t("records.loadFailed", { message: error.message })); }
}
async function putRecord(id, body) {
    try { await apiJson(recordsUrl(`/${encodeURIComponent(id)}`), { method: "PUT", headers: editSessionHeaders({ "content-type": "application/json" }), body: JSON.stringify(body) }); setDialogMessage(recordsMessage, ""); await loadRecords(); return true; }
    catch (error) { setDialogMessage(recordsMessage, t("records.failed", { message: error.message })); return false; }
}
function waitingLine(item) {
    if (!item.waiting) return null;
    const line = element("div", "memory-waiting", t(item.waiting.action === "delete" ? "records.waitingDelete" : item.waiting.action === "add" ? "records.waitingAdd" : "records.waitingEdit"));
    line.append(button(t("records.cancelWaiting"), "ghost-button", () => { void putRecord(item.id, { action: "cancel" }); }));
    if (item.waiting.action !== "edit") return line; // an addition shows its text as the item itself
    // What it will be: the new text (and, for an identity, its new confidence / centrality).
    const wrap = element("div");
    const numbers = item.waiting.confidence !== undefined || item.waiting.centrality !== undefined
        ? ` (${t("records.confidence")} ${unitText(item.waiting.confidence ?? item.confidence)} · ${t("records.centrality")} ${unitText(item.waiting.centrality ?? item.centrality)})` : "";
    wrap.append(line, element("p", "memory-item-text memory-edited", `→ ${item.waiting.text ?? item.waiting.statement ?? item.statement}${numbers}`));
    return wrap;
}
// v0.8.22.108 (T54): one item of the records list (renderRecords), split by role: a long-term memory, or a knowledge or an
// identity with its head, sources, checks, history and what waits.
function longRecordBox(item, ownId) {
    const box = element("div", "memory-item");
    const where = item.chatId === ownId ? t("records.oneToOne") : item.chatId ? t("records.chat", { id: item.chatId }) : "";
    box.append(element("div", "memory-item-head", [item.occurredAt ? memoryTime(item.occurredAt) : "", where, t("records.importance", { value: unitText(item.importance) })].filter(Boolean).join(" · ")), element("p", "memory-item-text", item.text));
    return box;
}
// v0.8.13.40: on what kind of page the original was confirmed (full text / abstract), and on how many other sites.
function knowledgeSupport(verification) {
    const parts = [];
    const kinds = (verification.primaryPageKinds ?? []).map((kind) => t(`records.pageKind.${kind}`));
    if (verification.primaryConfirmed) parts.push(kinds.length ? t("records.basis.primaryOn", { kind: kinds.join(" / ") }) : t("records.basis.primary"));
    if (verification.siteCount > 0) parts.push(t("records.basis.sites", { count: verification.siteCount }));
    return parts;
}
// v0.8.13.38: objective confidence and how it was reached: confirmed in the original work, N other sites, or checked
// without support (0.40); "not checked yet" while it is still waiting.
function knowledgeBasis(verification) {
    if (!verification) return [];
    const parts = [`${t("records.knowledgeConfidence")} ${verification.confidence.toFixed(2)}`, ...knowledgeSupport(verification)];
    // v0.8.13.41: the page it was learned from also showed an error or notice (information only).
    if (verification.originScreen) parts.push(t("records.basis.originScreen"));
    else if (verification.originShowedWork === "no") parts.push(t("records.basis.originNoWork"));
    // v0.8.13.42: the first supporting site was the first reading of the content (not counted as support).
    if (verification.firstReading) parts.push(t("records.basis.firstReading"));
    // v0.8.13.47: supports that were not counted (details in the checks).
    const notCounted = (verification.supportsNotCounted ?? []).filter((entry) => entry.why !== "first-reading").length;
    if (notCounted) parts.push(t("records.basis.notCounted", { count: notCounted }));
    if (verification.screenDisplay) parts.push(t("records.basis.screenDisplay"));
    else if (!verification.primaryConfirmed && verification.siteCount === 0) parts.push(t(verification.checked ? "records.basis.checked" : "records.basis.unchecked"));
    return parts;
}
function recordHeadText(item, knowledge) {
    return knowledge
        ? [memoryTime(item.updatedAt), t(`records.status.${item.status}`), ...knowledgeBasis(item.verification)].join(" · ")
        : `${t(`records.status.${item.status}`)} · ${t("records.confidence")} ${unitText(item.confidence)} · ${t("records.centrality")} ${unitText(item.centrality)} · ${t(`records.formation.${item.formationMode}`)}`;
}
function recordSourcesLine(item) {
    return element("p", "memory-item-meta", t("records.sources", { list: item.sources.map((source) => `${source.title || source.locator || source.type}${source.pageKind ? ` (${t(`records.pageKind.${source.pageKind}`)})` : ""}`).join(" / ") }));
}
// v0.8.13.47 (asked for by a Character): a support that was not counted says why, with which page, by what
// wording and on which page it is written.
function checkResult(check, skipped) {
    return check.status === "complete" || check.status === "reused"
        ? [t(`records.verdict.${check.verdict}`), ...(check.primary ? [t("records.check.primary")] : []), ...(check.independent && !check.primary && !skipped ? [t("records.check.independent")] : []),
            ...(skipped ? [t(`records.notCounted.${skipped.why}`)] : [])]
        : [t("records.check.notRead")];
}
function appendRecordCheck(details, item, check) {
    const skipped = check.verdict === "supports" ? item.verification?.supportsNotCounted?.find((entry) => entry.locator === check.locator) : undefined;
    const result = checkResult(check, skipped);
    const line = element("div", "", [memoryTime(check.at), check.site || check.locator, t(`records.pageKind.${check.pageKind ?? "unknown"}`), ...result].join(" · "));
    line.title = check.locator;
    details.append(line);
    if (skipped && (skipped.with || skipped.evidence)) {
        details.append(element("div", "memory-item-meta", [skipped.with ? t("records.joinedWith", { page: skipped.with }) : "",
            skipped.evidence ? t("records.wording", { text: skipped.evidence }) : "", skipped.writtenOn ? t(`records.writtenOn.${skipped.writtenOn}`) : ""].filter(Boolean).join(" · ")));
    }
}
// v0.8.13.40: every check of this knowledge, with the site and the kind of page that was read.
function recordChecks(item) {
    const details = element("details"); details.append(element("summary", "", t("records.checks", { count: item.checks.length })));
    for (const check of item.checks) appendRecordCheck(details, item, check);
    return details;
}
function recordHistory(item, ownId) {
    const details = element("details"); details.append(element("summary", "", t("records.history")));
    for (const event of item.history) details.append(element("div", "", `${memoryTime(event.at)} ${t(`records.op.${event.operation}`)}${event.chatId ? ` · ${event.chatId === ownId ? t("records.oneToOne") : t("records.chat", { id: event.chatId })}` : ""}`));
    return details;
}
function recordBox(item, ownId) {
    if (recordsState.kind === "long") return longRecordBox(item, ownId);
    const box = element("div", "memory-item");
    const knowledge = recordsState.kind === "knowledge";
    const text = knowledge ? item.text : item.statement;
    const head = element("div", "memory-item-head");
    head.append(element("span", "", recordHeadText(item, knowledge)));
    const body = element("p", "memory-item-text", text);
    const actions = element("div", "memory-item-actions");
    actions.append(button(t("common.edit"), "ghost-button", () => startRecordEdit(box, body, item)), button(t("common.delete"), "ghost-button", () => {
        if (confirm(t(knowledge ? "records.deleteConfirmKnowledge" : "records.deleteConfirmIdentity"))) void putRecord(item.id, { action: "delete" });
    }));
    head.append(actions); box.append(head, body);
    if (knowledge && item.sources?.length) box.append(recordSourcesLine(item));
    if (knowledge && item.checks?.length) box.append(recordChecks(item));
    if (!knowledge && item.history?.length) box.append(recordHistory(item, ownId));
    const waiting = waitingLine(item); if (waiting) box.append(waiting);
    return box;
}
function renderRecords() {
    const data = recordsState.data; if (!data) return;
    renderPager("records", data);
    document.querySelector("#records-add").hidden = recordsState.kind === "long";
    if (!data.items.length) { recordsList.replaceChildren(element("p", "form-note", t(recordsState.query ? "memory.noMatch" : "records.empty"))); return; }
    const ownId = document.querySelector("#character-original-id").value;
    recordsList.replaceChildren(...data.items.map((item) => recordBox(item, ownId)));
    appendRecallState(recordsState.kind, data.items); // v0.8.19.231
}
/**
 * v0.8.19.231 (stage 3b of the redesign; not told to the Character, shown here): under each long-term memory, how settled it is
 * (its strength) and how inconvenient it is (five degrees given at 3:00, when any is above 0) with why.
 */
function appendRecallState(kind, items) {
    if (kind !== "long") return;
    const boxes = recordsList.querySelectorAll(".memory-item");
    items.forEach((item, index) => {
        const lines = [];
        if (item.strength != null) lines.push(t("records.strength", { value: unitText(item.strength) }));
        const rated = item.inconvenience;
        if (rated && ["selfImage", "values", "beliefs", "pain", "shame"].some((key) => rated[key] > 0)) {
            lines.push(t("records.inconvenience", { selfImage: unitText(rated.selfImage), values: unitText(rated.values), beliefs: unitText(rated.beliefs), pain: unitText(rated.pain), shame: unitText(rated.shame) }) + (rated.reason ? ` — ${rated.reason}` : ""));
        }
        if (lines.length) boxes[index]?.append(element("div", "memory-item-recall", lines.join(" · ")));
    });
}
/** v0.8.22.83: the text box of a record (an identity's statement has no length limit, until then 1200; v0.8.22.87: knowledge neither, until then 4000). */
function recordTextArea(rows) {
    const area = document.createElement("textarea"); area.rows = rows;
    return area;
}
/** v0.8.22.83 (R24: startRecordEdit, by its parts; R13: one for the edit and the addition): an identity's confidence and centrality inputs (none for knowledge). */
function recordNumberInputs(knowledge, values) {
    const numbers = element("div", "memory-number-row");
    if (knowledge) return { numbers, confidence: null, centrality: null };
    const number = (label, value) => { const wrap = element("label", "", `${label} `); const input = document.createElement("input"); input.type = "number"; input.min = "0"; input.max = "1"; input.step = "0.01"; input.value = unitText(value); wrap.append(input); numbers.append(wrap); return input; };
    const confidence = number(t("records.confidence"), values.confidence), centrality = number(t("records.centrality"), values.centrality);
    numbers.append(identityNote({ confidence, centrality, core: recordsState.data.core, t, element })); // T335: what the numbers do, said right under them
    return { numbers, confidence, centrality };
}
function startRecordEdit(box, body, item) {
    if (box.querySelector("textarea")) return;
    const knowledge = recordsState.kind === "knowledge";
    const area = recordTextArea(4);
    area.value = knowledge ? (item.waiting?.text ?? item.text) : (item.waiting?.statement ?? item.statement);
    const { numbers, confidence, centrality } = recordNumberInputs(knowledge, { ...item, ...item.waiting });
    const row = element("div", "memory-item-actions");
    const cancel = button(t("common.cancel"), "ghost-button", () => { area.remove(); numbers.remove(); row.remove(); body.hidden = false; });
    const save = button(t("common.save"), "small-button primary", async () => {
        save.disabled = true;
        const payload = knowledge ? { action: "edit", text: area.value } : { action: "edit", statement: area.value, confidence: Number(confidence.value), centrality: Number(centrality.value) };
        if (!await putRecord(item.id, payload)) save.disabled = false;
    });
    row.append(save, cancel); body.hidden = true;
    box.append(area); if (!knowledge) box.append(numbers); box.append(row); area.focus();
}
function openRecords(kind) {
    const name = document.querySelector("#character-name").value || document.querySelector("#character-original-id").value;
    recordsState = { kind, page: 0, query: "", data: null }; recordsSearch.value = ""; recordsList.replaceChildren(); setDialogMessage(recordsMessage, "");
    document.querySelector("#records-title").textContent = t(`records.title.${kind}`, { name });
    document.querySelector("#records-hint").textContent = t(`records.hint.${kind}`);
    document.querySelector("#records-concept-map").hidden = kind !== "long"; // v0.8.19.235
    document.querySelector("#records-gestalt").hidden = kind !== "long"; // v0.8.21.1
    recordsDialog.showModal(); void loadRecords();
}
document.querySelector("#character-long-memory-view").addEventListener("click", () => openRecords("long"));
const resetMemorySettle = installMemorySettle({ button: document.querySelector("#character-long-memory-settle"), row: document.querySelector("#character-long-memory-settle-row"), // T169
    bar: document.querySelector("#character-long-memory-settle-bar"), count: document.querySelector("#character-long-memory-settle-count"), message: document.querySelector("#character-long-memory-settle-message"),
    characterId: () => document.querySelector("#character-original-id").value, request: (url, options) => apiJson(url, { ...options, headers: editSessionHeaders() }), t });
installConceptMap({ button: document.querySelector("#records-concept-map"), dialog: document.querySelector("#concept-map-dialog"), // v0.8.19.235
    characterId: () => document.querySelector("#character-original-id").value, load: (url) => apiJson(url, { cache: "no-store", headers: editSessionHeaders() }), t, element });
installGestaltView({ button: document.querySelector("#records-gestalt"), dialog: document.querySelector("#gestalt-dialog"), // v0.8.21.1
    characterId: () => document.querySelector("#character-original-id").value, load: (url) => apiJson(url, { cache: "no-store", headers: editSessionHeaders() }), t, element, time: memoryTime });
installInterestTopics({ button: document.querySelector("#character-interest-topics-view"), dialog: document.querySelector("#interest-topics-dialog"), // 0.9.45 (T47)
    characterId: () => document.querySelector("#character-original-id").value, name: () => document.querySelector("#character-name").value || document.querySelector("#character-original-id").value,
    load: (url) => apiJson(url, { cache: "no-store", headers: editSessionHeaders() }), t, element });
installPersonasEditor({ button: document.querySelector("#character-personas-edit"), dialog: document.querySelector("#personas-dialog"), // T132
    characterId: () => document.querySelector("#character-original-id").value, name: () => document.querySelector("#character-name").value || document.querySelector("#character-original-id").value,
    load: (url) => apiJson(url, { cache: "no-store", headers: editSessionHeaders() }),
    save: (url, body) => apiJson(url, { method: "PUT", headers: editSessionHeaders({ "content-type": "application/json" }), body: JSON.stringify(body) }), t, element });
document.querySelector("#character-knowledge-edit").addEventListener("click", () => openRecords("knowledge"));
document.querySelector("#character-identity-edit").addEventListener("click", () => openRecords("identity"));
let recordsSearchTimer = 0;
recordsSearch.addEventListener("input", () => { clearTimeout(recordsSearchTimer); recordsSearchTimer = setTimeout(() => { recordsState.query = recordsSearch.value.trim(); recordsState.page = 0; void loadRecords(); }, 300); });
document.querySelector("#records-older").addEventListener("click", () => { recordsState.page += 1; void loadRecords(); });
document.querySelector("#records-newer").addEventListener("click", () => { recordsState.page = Math.max(0, recordsState.page - 1); void loadRecords(); });
document.querySelector("#records-close").addEventListener("click", () => recordsDialog.close());
document.querySelector("#records-close-x").addEventListener("click", () => recordsDialog.close());
// v0.8.13.10: the USER adds a claim or an acquired identity (the Character adds it itself when woken).
document.querySelector("#records-add").addEventListener("click", () => {
    recordsList.querySelector(".memory-add-form")?.remove();
    const knowledge = recordsState.kind === "knowledge";
    if (!knowledge && !recordsState.data) return; // T335: an identity's form needs the list's numbers (a list that did not load has said so)
    const form = element("div", "memory-add-form");
    const area = recordTextArea(3);
    form.append(area);
    const { numbers, confidence, centrality } = recordNumberInputs(knowledge, recordsState.data?.added); // T335: a new identity starts with the server's numbers (a core one)
    if (!knowledge) form.append(numbers);
    const row = element("div", "memory-item-actions");
    const save = button(t("common.save"), "small-button primary", async () => {
        save.disabled = true;
        const body = knowledge ? { text: area.value } : { statement: area.value, confidence: Number(confidence.value), centrality: Number(centrality.value) };
        try { await apiJson(recordsUrl(), { method: "POST", headers: editSessionHeaders({ "content-type": "application/json" }), body: JSON.stringify(body) }); setDialogMessage(recordsMessage, ""); recordsState.page = 0; await loadRecords(); }
        catch (error) { save.disabled = false; setDialogMessage(recordsMessage, t("records.failed", { message: error.message })); }
    });
    row.append(save, button(t("common.cancel"), "ghost-button", () => form.remove()));
    form.append(row);
    recordsList.prepend(form); area.focus();
});
document.querySelector("#records-form").addEventListener("submit", (event) => event.preventDefault());
function downloadFileName(disposition, fallback) {
    const encoded = /filename\*=UTF-8''([^;]+)/iu.exec(disposition ?? "")?.[1];
    try { return encoded ? decodeURIComponent(encoded) : fallback; } catch { return fallback; }
}
function saveDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = fileName;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// v0.8.13.1: choosing Prosthetic for a Human type is cyberization: asked first (cancel restores the type). A Human type's
// changes keep the memory settings (only the Current Focus range follows the type).
// v0.8.15.8: AI → Synthetic keeps them too (it is the same Character becoming an android; before, every memory setting
// was reset and autonomous research and both memories were turned on).
document.querySelector("#character-sex").addEventListener("change",()=>{const sexSelect=document.querySelector("#character-sex");if(characterCyberizing()&&characterSelectedSex!=="prosthetic"&&!confirm(t("confirm.cyberize"))){sexSelect.value=characterSelectedSex;return;}characterSelectedSex=sexSelect.value;const sex=sexSelect.value,family=cognitionFamilyForUi(sex),humanLoaded=HUMAN_TYPES.includes(characterLoadedSex);if(family!==characterCognitionFamily&&!humanLoaded&&!(characterCognitionFamily==="ai"&&family==="synthetic")&&!(characterCognitionFamily==="prosthetic"&&family==="synthetic"))resetCognitionInputs();characterCognitionFamily=family;updateCognitionVisibility();updateCharacterDetailsVisibility();});
// v0.8.15.167: the stages decide which body settings are shown; the birth date decides whether there are any.
for (const id of ["female-stage", "male-stage"]) $r(id).addEventListener("change", updateReproductiveVisibility);
document.querySelector("#character-birth-date").addEventListener("input", () => { updateReproductiveVisibility(); characterSleep.followDefault(); }); // T300
characterResearchEnabled.addEventListener("change",updateCognitionVisibility);
document.querySelector("#character-model").addEventListener("change",afterCharacterModelChoice);
for (const input of [document.querySelector("#character-model"), characterWebSearch]) input.addEventListener("change", updateWebSearchLimit); // T210
// v0.8.19.133: [Compare AI models] on the right of [Detailed settings]: Akane Chat's compare page for this Character (compare.js;
// the burger menu's [Compare AI models] opens the same), one window per Character.
document.querySelector("#character-model-compare").addEventListener("click", () => {
    const characterId = document.querySelector("#character-original-id").value;
    const chat = adminConfig?.akaneChatUrl;
    if (!characterId) return;
    if (!chat) { setDialogMessage(characterDialogMessage, t("character.compareNoChat"), true); return; }
    openScreenFrame(`${chat}/compare.html?character=${encodeURIComponent(characterId)}&overlay=1`, null, { waiting: t("manage.screenWaiting"), close: t("manage.screenClose") });
});
// v0.8.15.79: [Detailed settings] of the selected AI model (and, from the dialog, of its Aux model) — the
// Character's own models.json, saved into the request it applies on its next start (character-model-details.ts).
let modelDetailsDialog = null;
document.querySelector("#character-model-details").addEventListener("click", async () => {
    const model = effectiveCharacterModel();
    const session = characterEditSession;
    const characterId = document.querySelector("#character-original-id").value; // v0.8.19.3: below full there is no edit session
    if (!model || !characterId || (EDIT_LEVEL === "full" && !session)) return;
    const request = (url, options = {}) => apiJson(url, options.method && options.method !== "GET" ? { ...options, headers: editSessionHeaders(options.headers) } : options); // v0.8.18.11: POST and DELETE of a custom AI model too
    modelDetailsDialog ??= createModelDetailsDialog({ t, request });
    const base = `/api/admin/characters/${encodeURIComponent(characterId)}/model-details?model=`;
    setDialogMessage(characterDialogMessage, "");
    try {
        // v0.8.15.137 (the AI model details of HD and GE get the Embedding model too): the Embedding model at the
        // bottom, as in Akane Chat's editor (embedding-editor.js; the same file).
        // v0.8.15.138 (SA137-03): loaded by the dialog's open (an earlier open still loading then shows nothing).
        // v0.8.15.174: and the local image servers under it (image-server-editor.js; the Character applies them on its next start).
        // v0.8.15.175: the image model's choice between them. v0.8.15.176: the one loader every screen uses (the Embedding model,
        // the image model with [Draw a test picture], the image servers). v0.8.18.11: the image model is a field of the entry, saved with it.
        const root = `/api/admin/characters/${encodeURIComponent(characterId)}`;
        const extra = async () => loadModelDetailsSections({ t, apiJson: request, model, loadEmbeddingSection, urls: { embedding: `${root}/embedding`, imageModel: `${root}/image-model`, imageServers: `${root}/image-models`, setup: "/api/admin/local-setup" } }); // v0.8.16.3: the setups run by Heaven's Door (this PC)
        // v0.8.18.11: saved under another name, a custom AI model (given to every Character): chosen in the pull-down (the
        // editor's [Save] makes it this Character's); a custom one has [Remove].
        const saved = async (_details, change = {}) => {
            const skipped = (change.skipped ?? []).map((item) => `${item.name} (${item.reason})`);
            if (change.created || change.deleted) {
                const keep = document.querySelector("#character-model").value;
                try { await refreshCharacterModelOptions(change.created ?? (keep === change.deleted ? characterEditorOriginalModel : keep)); } catch (error) { setDialogMessage(characterDialogMessage, error.message); return; }
            }
            const line = change.created ? t("modelDetails.customCreated", { name: change.details?.label ?? "" }) : change.deleted ? t("modelDetails.customDeleted") : t("modelDetails.savedCharacter");
            setDialogMessage(characterDialogMessage, skipped.length ? `${line}\n${t("modelDetails.customSkipped", { names: skipped.join(", ") })}` : line, skipped.length > 0);
        };
        if (characterJurisdiction) characterJurisdiction.choices = characterModelOptions; // v0.8.23.21.4: the AI model pull-down's models
        await modelDetailsDialog.open(`${base}${encodeURIComponent(model)}`, saved, { note: t("modelDetails.characterNote"), jurisdiction: characterJurisdiction?.on ? characterJurisdiction : null, urlFor: (id) => `${base}${encodeURIComponent(id)}`, extra, setupUrl: "/api/admin/local-setup", stale: () => characterEditSession !== session, customUrl: `${root}/custom-models` });
    } catch (error) { setDialogMessage(characterDialogMessage, error.message); }
});
document.querySelector("#character-id").addEventListener("input",updateCharacterApiKeyRule);document.querySelector("#character-id").addEventListener("change",()=>{const selected=document.querySelector("#character-model").value;void refreshCharacterModelOptions(selected).catch(error=>setDialogMessage(characterDialogMessage,error.message));});
window.addEventListener("beforeunload",event=>{if(characterDialog.open&&characterEditorDirty()){event.preventDefault();event.returnValue="";}});
/**
 * v0.8.19.218: [Chat] at the top right and the bottom right of the page, the Settings page's button (until 0.8.19.217 a × that quit
 * Heaven's Door): back to Akane Chat. Over the Settings page, this screen says { closed, chat } and the Settings page leaves too
 * (settings/app.js); in a tab of its own, the tab closes when Akane Chat opened it, else it goes to Akane Chat.
 */
function backToChat() {
    if (PAGE_OVERLAY) { tellPopupHost({ closed: true, chat: true }); return; }
    try { if (window.opener && !window.opener.closed) { window.opener.focus(); window.close(); return; } } catch { /* another origin may refuse */ }
    const chat = adminConfig?.akaneChatUrl;
    if (chat) window.location.href = chat;
}
for (const button of document.querySelectorAll(".back-to-chat")) button.addEventListener("click", backToChat);

window.addEventListener("pagehide",()=>{const session=characterEditSession;if(!session)return;void fetch(`/api/admin/characters/${encodeURIComponent(session.characterId)}/edit-session`,{method:"DELETE",headers:{"x-heavens-door-edit-session":session.sessionId},keepalive:true}).catch(()=>{});});

// The list follows Characters started or stopped elsewhere (Launcher, Akane Chat).
// v0.8.16.7 (an outside review): one reading at a time — a reading that takes longer than the interval is not doubled.
let listRefreshing = false;
setInterval(async () => {
    if (listRefreshing || document.hidden || characterDialog.open || processBusy.size || !adminConfig) return;
    listRefreshing = true;
    try {
        const states = (list) => JSON.stringify((list ?? []).map((item) => [item.id, item.processState]));
        const before = states(adminConfig.characters);
        try { await loadAdminConfig(); } catch { if (!serverRestart) void ensureServer(); return; }
        if (states(adminConfig.characters) !== before) renderAdminLists(true);
    } finally { listRefreshing = false; }
}, 10_000);
characterDialog.dataset.level = EDIT_LEVEL; // v0.8.19.3: what the dialog shows (style.css)
(async()=>{try{await loadAdminConfig();await loadTranslations(await settingLocale(await apiJson("/api/ui/locale").catch(()=>({locale:adminConfig.uiLocale}))));renderAdminLists();followOverlayHost();if(PAGE_LEVEL){await openSingleCharacter();followPopupHost();}if(serverNotice.dataset.pending){showServerNotice(t(serverNotice.dataset.pending),false,15_000);delete serverNotice.dataset.pending;}}catch(error){setManageMessage(error.message,true);followPopupHost();}})(); // v0.8.19.127: followPopupHost

// v0.8.15.0: RAG — documents a Character answers from (data/rag/ in its folder). v0.8.19.216: whose are shown: ragShownFor.
// Each is put whole into every prompt (checked; first in the prompt so that prompt caching applies; together at most 30% of
// the smallest context window of its model and fallbacks) or searched (unchecked; only the matching passages are added).
// Shown only for a saved AI / Synthetic Character, used while it is a book in this edit session.
const ragBlock = document.querySelector("#character-rag-block");
const ragList = document.querySelector("#character-rag-list");
const ragUsage = document.querySelector("#character-rag-usage");
const ragMessage = document.querySelector("#character-rag-message");
const ragFile = document.querySelector("#character-rag-file");
let ragCharacterId = null;
const ragUrl = (suffix = "") => `/api/admin/characters/${encodeURIComponent(ragCharacterId)}/rag${suffix}`;
function ragShowMessage(text, error = false) { ragMessage.hidden = !text; ragMessage.textContent = text || ""; ragMessage.classList.toggle("error", Boolean(error)); }
function ragErrorText(error) {
    const code = error?.code ?? error?.body?.code;
    const text = code ? t(`rag.error.${code}`) : "";
    return text && text !== `rag.error.${code}` ? text : String(error?.message ?? error);
}
function renderRag(data) {
    ragList.replaceChildren();
    for (const doc of data.documents) {
        const row = document.createElement("div"); row.className = "rag-row";
        // v0.8.15.132: a PDF has no text until the Character reads it (when it next starts).
        const name = document.createElement("span"); name.className = "rag-name"; name.textContent = doc.unread
            ? `${doc.name} (${Math.max(1, Math.round(doc.bytes / 1024))} KB, ${t("rag.unread")})`
            : `${doc.name} (${Math.max(1, Math.round(doc.bytes / 1024))} KB, ~${doc.tokens.toLocaleString(formatLocale(currentLocale))} tokens)`;
        const always = ragModeControl(doc);
        const view = document.createElement("button"); view.type = "button"; view.className = "ghost-button"; view.textContent = t("rag.view");
        const content = document.createElement("pre"); content.className = "rag-content"; content.hidden = true;
        view.addEventListener("click", async () => {
            if (!content.hidden) { content.hidden = true; return; }
            try { const read = await apiJson(ragUrl(`/${encodeURIComponent(doc.id)}`), { cache: "no-store", headers: editSessionHeaders() }); content.textContent = read.unread ? t("rag.unreadNote") : read.content; content.hidden = false; }
            catch (error) { ragShowMessage(ragErrorText(error), true); }
        });
        const remove = document.createElement("button"); remove.type = "button"; remove.className = "ghost-button"; remove.textContent = t("rag.remove");
        remove.addEventListener("click", async () => {
            if (!confirm(t("rag.confirmRemove", { name: doc.name }))) return;
            try { renderRag(await apiJson(ragUrl(`/${encodeURIComponent(doc.id)}`), { method: "DELETE", headers: editSessionHeaders() })); ragShowMessage(""); }
            catch (error) { ragShowMessage(ragErrorText(error), true); }
        });
        row.append(name, always, view, remove, content);
        ragList.append(row);
    }
    if (!data.documents.length) { const none = document.createElement("p"); none.className = "form-note"; none.textContent = t("rag.none"); ragList.append(none); }
    ragUsage.textContent = t("rag.usage", { used: data.alwaysTokens.toLocaleString(formatLocale(currentLocale)), limit: data.limitTokens.toLocaleString(formatLocale(currentLocale)) });
}
/** [Put in whole every time] of a document; v0.8.19.238: a lorebook's line instead (it is given by its keywords; no switch). */
function ragModeControl(doc) {
    if (doc.mode === "keyword") { const note = document.createElement("span"); note.className = "form-note"; note.textContent = t("rag.keyword"); return note; }
    const always = document.createElement("label"); always.className = "checkbox-label";
    const box = document.createElement("input"); box.type = "checkbox"; box.checked = doc.mode === "always";
    const label = document.createElement("span"); label.textContent = t("rag.always");
    always.append(box, label);
    box.addEventListener("change", async () => {
        try { renderRag(await apiJson(ragUrl(`/${encodeURIComponent(doc.id)}`), { method: "PUT", headers: editSessionHeaders({ "content-type": "application/json" }), body: JSON.stringify({ mode: box.checked ? "always" : "search" }) })); ragShowMessage(""); }
        catch (error) { box.checked = !box.checked; ragShowMessage(ragErrorText(error), true); }
    });
    return always;
}
async function loadRag(characterId) {
    ragCharacterId = characterId; ragShowMessage(""); ragList.replaceChildren(); ragUsage.textContent = "";
    ragBlock.hidden = !characterId;
    if (!characterId) return;
    try { renderRag(await apiJson(ragUrl(), { cache: "no-store", headers: editSessionHeaders() })); }
    catch (error) { ragShowMessage(ragErrorText(error), true); }
}
document.querySelector("#character-rag-add").addEventListener("click", () => { if (ragCharacterId) ragFile.click(); });
/**
 * v0.8.19.238 (the listener below was 15; split by the kind of file added, each as before): what is added, and what the editor
 * then says ("" for nothing). A refusal throws (ragErrorText says it).
 * v0.8.15.132: a PDF is sent as base64 and added to be searched (its size in tokens is known only after the Character reads it;
 * [Put in whole every time] can be checked then).
 */
async function addRagPdf(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    renderRag(await apiJson(ragUrl(), { method: "POST", headers: editSessionHeaders({ "content-type": "application/json" }), body: JSON.stringify({ name: file.name, contentBase64: btoa(binary), mode: "search" }) }));
    return t("rag.pdfAdded", { name: file.name });
}
/** Text or Markdown: put in whole every time when it fits the limit; otherwise it is added to be searched (and the user is told). */
async function addRagText(file) {
    const content = await file.text();
    const add = (mode) => apiJson(ragUrl(), { method: "POST", headers: editSessionHeaders({ "content-type": "application/json" }), body: JSON.stringify({ name: file.name, content, mode }) });
    try { renderRag(await add("always")); return ""; }
    catch (error) {
        if ((error?.code ?? error?.body?.code) !== "ragTooLarge") throw error;
        renderRag(await add("search")); return t("rag.addedAsSearch", { name: file.name });
    }
}
/** v0.8.19.238: a lorebook (SillyTavern's World Info file, a card's character_book): given by its keywords. */
async function addRagLorebook(file) {
    renderRag(await apiJson(ragUrl(), { method: "POST", headers: editSessionHeaders({ "content-type": "application/json" }), body: JSON.stringify({ name: file.name, content: await file.text() }) }));
    return t("rag.lorebookAdded", { name: file.name });
}
const RAG_ADDERS = [[/\.pdf$/iu, addRagPdf], [/\.json$/iu, addRagLorebook], [/\.(md|txt)$/iu, addRagText]];
ragFile.addEventListener("change", async () => {
    const file = ragFile.files?.[0]; ragFile.value = "";
    if (!file || !ragCharacterId) return;
    const adder = RAG_ADDERS.find(([pattern]) => pattern.test(file.name))?.[1];
    if (!adder) { ragShowMessage(t("rag.error.ragOnlyText"), true); return; }
    try { ragShowMessage(await adder(file)); } catch (error) { ragShowMessage(ragErrorText(error), true); }
});
