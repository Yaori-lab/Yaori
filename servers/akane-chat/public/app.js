import { renderMessageHtml } from "./message-format.js";
import { installFreeLimit } from "./free-limit.js"; // T346: an AI service's limit of use, in the chat
import { firstChatAsked, installFirstChat } from "./first-chat.js"; // T346: after the first screen, the Concierge and the Butler to choose from
import { installStartWait } from "./start-wait.js"; // T346
import { drawDiagrams } from "./mermaid-diagram.js"; // T322
import { deliberationFold } from "./deliberation-fold.js"; // v0.8.19.115
import { isIssueReport, issueReportCard } from "./issue-report.js"; // 0.9.7 (T212)
import { attachmentShown, messageFileLink } from "./message-file.js"; // T277
import { installChatSchedule } from "./chat-schedule.js";
import { installChatLorebook } from "./chat-lorebook.js"; // v0.8.19.238
import { installScheduleReminders } from "./schedule-reminders.js";
import { installConversationLanguage } from "./conversation-language.js";
import { installChatTimeZone } from "./chat-time-zone.js"; // v0.8.18.0
import { createI18n, formatLocale, writtenText } from "./i18n-core.js";
import { followModelIcons, loadUserIcons, companyOfEntry, onUserIconsChange, userIconUrl } from "./user-icons.js"; // v0.8.19.121: the user's own pictures
import { installPartnerIcon } from "./partner-icon.js";
import { alignModelChoices, COLUMN, priceColumns } from "./model-price.js"; // v0.8.19.133: the image models' prices in [Draw]
import { installUserDialog, showHintSwitches } from "./editor-dialog.js"; // v0.8.19.129: one look for add and edit; T99: the user dialog
import { sayServerGone } from "./server-words.js"; // T158
import { closePopupFrame, hidePopupWaiting, openPopupFrame, openScreenFrame, showPopupWaiting } from "./popup-frame.js"; // v0.8.19.157: openScreenFrame
// v0.8.19.157: // v0.8.19.130: and the hourglass // v0.8.19.128: the menu's [Edit] and [+ Add] over this page
import { installLocalServers } from "./local-servers.js"; // v0.8.18.5
import { OPENAI_IMAGE_SIZES, showSizeDefault, sizeOfFields, sizeProblem } from "./image-size.js"; // v0.8.22.65: a picture's size, as every screen takes it
import { installApiKeys, needsApiKeySetup } from "./api-keys.js";
import { installServices } from "./services.js";
import { installUpdateMenu } from "./update-menu.js"; // v0.8.19.225
import { installLlmPane } from "./llm-pane.js";
import { isAppWindow } from "./app-window.js"; // T275
import { installHomeScreenHint } from "./home-screen-hint.js"; // T315
import { pngNotes, imageRequestOf } from "./png-notes.js"; // v0.8.19.8
import { installImageDialog } from "./image-dialog.js"; // T276
// v0.8.19.23 (the window goes): image-chat.js ([Talk with the image model]) is gone; an image partner is a chat.
import { installCognitionHover } from "./cognition-hover.js";
import { installSideChat, sendsOnEnter } from "./side-chat.js"; // v0.8.19.237
import { installIconSelect } from "./icon-select.js";
import { addPresenceDot, addVenueCount, presenceOf, presenceText, syncPresenceDots, syncVenueCounts, venuesOf, venuesText } from "./presence-dot.js"; // T301, T339
import { correctionMark, installMessageCorrection, keptAttachmentIds, messageBody } from "./message-correction.js"; // v0.8.23.65 (T193)

const $ = (selector) => document.querySelector(selector);
let info = null;
const startWait = installStartWait({ page: $("#workspace"), card: $("#start-wait"), words: $("#start-wait-words") }); // T346: until init has ended it
let cognitionHover = null; // v0.8.11.3: the avatar hover (installed at start-up)
let chats = [];
let invitations = []; // the active USER's pending invitations (shown at the top of the talk list)
let talkListLoaded = false; // the active USER's chats and invitations were both read (the empty-list hint needs both)
let currentChat = null;
let forkConsentRequest = null; // v0.8.13.6: another USER's wish to fork the Character of the open 1:1 chat (its producer answers)
let cyberizationRequest = null; // v0.8.13.2: the pending request shown in the open 1:1 chat ("Go to the hospital?")
let currentLocale = "en";
let localeSetting = "en"; // v0.8.19.15: [UI language] as set ("auto" = the browser's language, or a language)
let pendingAttachment = null;
let eventSource = null;
let apiKeys = null;
let partnerIcon = null; // v0.8.19.121: [🖼] of an image partner's chat
let settingsMode = "simple"; // v0.8.19.0: Settings is simple (the default) or detailed (ui.settingsMode)
let sending = false;
const folderSelection = new Map(); // v0.8.13.4: talk-list folder key → the chat chosen in its dropdown (this session)

const i18n = createI18n({ shared: "/i18n/character-editor", mount: "characterEditor" });
const t = i18n.t;
sayServerGone(t);
// v0.8.23.65 (T193): the USER's newest message edited and sent again
const corrections = installMessageCorrection({ t, bar: $("#correction-bar"), text: $("#correction-text"), cancelButton: $("#correction-cancel"), input: $("#input"), changed: () => { resizeInput(); updateSendButtonLabel(); } });
async function loadLocale(code) {
    currentLocale = await i18n.load(code);
    applyI18n();
}
/**
 * v0.8.19.15: the language of the setting. "Auto" is the browser's language; the server took it from
 * Accept-Language, and only another one from navigator.languages is sent (PUT /api/ui/locale/auto).
 */
async function settingLocale(state) {
    localeSetting = typeof state?.locale === "string" && state.locale ? state.locale : "en";
    return i18n.uiLocaleOfSetting(state, (code) => request("/api/ui/locale/auto", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locale: code }) }));
}
function applyI18n() {
    for (const element of document.querySelectorAll("[data-i18n]")) element.textContent = t(element.dataset.i18n);
    for (const element of document.querySelectorAll("[data-i18n-placeholder]")) element.setAttribute("placeholder", t(element.dataset.i18nPlaceholder));
    for (const element of document.querySelectorAll("[data-i18n-title]")) element.setAttribute("title", t(element.dataset.i18nTitle));
    for (const element of document.querySelectorAll("[data-i18n-aria-label]")) element.setAttribute("aria-label", t(element.dataset.i18nAriaLabel));
    $("#input").placeholder = t("chat.messagePlaceholder"); updateSendButtonLabel(); $("#attach").title = t("chat.attach");
    if (info) { $("#split-status").textContent = independentCharacterStatusText(); updateChatStatus(); }
}
function independentCharacterStatusText() {
    const instances = Array.isArray(info?.independentCharacters?.instances) ? info.independentCharacters.instances : [];
    if (!instances.length) return t("status.independentCharacterNotConfigured");
    const connected = instances.filter((item) => item.connected).length;
    return t("status.independentCharacterConnected", { connected, total: instances.length, protocol: info.independentCharacters.protocol || "yaori-independent-character/1" });
}
// The chat header line (as before the split): "<USER> / <model status>". The models are what each Character
// reports about itself; Akane Chat only shows them. A Character that is not connected shows "—".
function modelStatus(chat) {
    const models = Array.isArray(chat?.models) ? chat.models : [];
    const label = (item) => item.connected && item.model ? `${item.model}${item.thinking ? ` / Thinking ${item.thinking}` : ""}` : "—";
    if (models.length <= 3) return models.map((item) => `${item.characterName}: ${label(item)}`).join("  |  ");
    const counts = new Map();
    for (const item of models) counts.set(label(item), (counts.get(label(item)) ?? 0) + 1);
    return [...counts.entries()].map(([text, count]) => count > 1 ? `${text} ×${count}` : text).join("  |  ");
}
/** T347: why another model answers than the one chosen for a Character of the chat, each reason once ("" when none does). */
function modelInPlaceText(chat) {
    const standing = (chat.models ?? []).filter((item) => item.connected && item.inPlaceOf);
    return [...new Set(standing.map((item) => t("status.modelInPlace", { chosen: item.inPlaceOf, model: item.model })))].join(" ");
}
function chatStatusText(chat) {
    const user = (info?.users ?? []).find((item) => item.id === info?.activeUserId);
    const models = modelStatus(chat);
    return [user?.name, models].filter(Boolean).join(" / ");
}
/** T339: where the Character is connected to, as its own part of the header line: a narrow screen does not show it (style.css). */
function venuesPart(venues) { const part = document.createElement("span"); part.className = "chat-status-venues"; part.textContent = venues && `${venues} / `; return part; }
// The connection summary stays available as the header line's tooltip.
function updateChatStatus() {
    if (!currentChat) return;
    // T301: a 1:1 chat's Character's state in words first (the dot's colour is not the only sign)
    const one = currentChat.participantIds.length === 1 ? currentChat.participantIds[0] : null;
    const presence = one ? presenceText(t, characterPresence(one)) : "", venues = one ? venuesText(t, characterVenues(one)) : ""; // T339: and where it is connected to
    const status = $("#chat-status"); status.replaceChildren(presence && `${presence} / `, venuesPart(venues), chatStatusText(currentChat)); status.title = independentCharacterStatusText();
    const note = $("#chat-model-note"); note.textContent = modelInPlaceText(currentChat); note.hidden = !note.textContent;
}
/** The screen's words for an answer's code (the other refusals say the server's own words). */
const ANSWER_TEXTS = Object.freeze({ migration_in_progress: "migration.blocked", attachment_size_invalid: "chat.attachmentEmpty", attachment_type_invalid: "chat.attachmentTypeInvalid", node_skipped: "update.nodeSkip", running: "update.alreadyRunning", not_started: "update.notStarted" });
/** A refused answer in the screen's words (its code's, with what the answer names: a log), else the server's own. */
const refusalText = (data) => (Object.hasOwn(ANSWER_TEXTS, String(data.code)) ? t(ANSWER_TEXTS[data.code], data) : data.error);
async function request(url, options = {}) {
    const response = await fetch(url, { cache: "no-store", ...options });
    const data = await response.json().catch(() => ({}));
    // v0.8.15.47: while D4C migrates, a change is refused (409 migration_in_progress) and the screen says so in its language.
    // GPT audit 0.8.23.73 (A73-02): an attachment refused (one the Characters could not receive) is said in the screen's language too
    if (!response.ok) throw new Error(refusalText(data) || response.statusText);
    return data;
}
function showScreen(id) { for (const screen of document.querySelectorAll(".screen")) screen.classList.toggle("active", screen.id === id); if (id === "talk-list-screen") offerConcierges(); if (id === "shutdown-screen") startWait.end(); }
// v0.8.14.0: back to the talk list (the menu closed, a chat left): Akane Chat adds the Concierges that should be there
// (the one of the screen language, or the English one when it has none) in the background. Nothing is waited for or shown.
function offerConcierges() { if (apiKeys?.inSetup() || !$("#main-menu").hidden) return; void guidesOffered(); }
/** T346: has them made, and answers the ids of the Concierge and the Butler the list will have (none when it cannot be asked: nothing is waited for). */
const guidesOffered = () => request("/api/concierges", { method: "POST" }).then((answer) => answer.ids, () => []);
// The first-run API key setup keeps the menu open until a key is saved (api-keys.js).
function closeMenu() { if (apiKeys?.inSetup()) return; $("#main-menu").hidden = true; $("#main-menu-toggle").setAttribute("aria-expanded", "false"); menuBackHome(); offerConcierges(); }
/**
 * v0.8.19.218 (the burger button at the top left of Heaven's Door's page shows this page's burger menu): a screen drawn over this page
 * (popup-frame.js; Heaven's Door's page over the Settings page) says where its burger button is, and the one menu is moved into the
 * screen's holder, under that button, over a shade that takes the presses outside it (the screen is another page: a press there would
 * not be heard here). What the menu does is what it does on the chat page (a choice that opens another screen takes this one away).
 * When the menu closes it goes back to the talk list's button (placeMenuUnder moves it on to the button pressed next).
 */
function showMenuOverScreen(event) {
    const { place, holder } = event.detail, menu = $("#main-menu");
    if (!menu.hidden) closeMenu();
    const shade = document.createElement("div");
    shade.className = "screen-menu-shade";
    shade.addEventListener("click", closeMenu);
    holder.append(shade, menu);
    menu.classList.add("over-screen");
    menu.style.insetInlineStart = `${place.start}px`; menu.style.top = `${place.top}px`; // T166: from the inline start (popup-frame.js menuPlaceUnder)
    $("#main-menu-toggle").click(); // opens it as the button does (its parts are brought up to date)
}
function menuBackHome() {
    const menu = $("#main-menu");
    if (!menu.classList.contains("over-screen")) return;
    menu.classList.remove("over-screen");
    menu.style.insetInlineStart = ""; menu.style.top = "";
    document.querySelector(".screen-menu-shade")?.remove();
    $(".list-menu-wrap").append(menu);
}
window.addEventListener("yaori-screen-menu", showMenuOverScreen);
/**
 * v0.8.23.35.2 (T158: the Settings page drawn over this page has the burger menu's update and power icons): a press there does what the
 * menu's same icon does here (the update's or the Quit dialog, over the screens). Only these two; anything else is not done.
 */
const SCREEN_MENU_ACTIONS = { update: "#update-open", shutdown: "#shutdown-open" };
window.addEventListener("yaori-screen-menu-action", (event) => { const button = Object.hasOwn(SCREEN_MENU_ACTIONS, event.detail) ? $(SCREEN_MENU_ACTIONS[event.detail]) : null; button?.click(); });
// v0.8.18.0: in the chat's own time zone (/api/chats: its own, else all chats'; info.timeZone is all chats').
function formatTime(value, timeZone) {
    try { return timeFormat(timeZone).format(new Date(value)); }
    catch { return value || ""; }
}
/** v0.8.22.57: the formats made, by language and time zone (a chat of 1,000 messages made 1,000 of them each time it was drawn). */
const timeFormats = new Map();
/** The format of times in a language and a time zone, made once (a zone that is none throws, as before: formatTime's catch). */
function timeFormat(timeZone) {
    const zone = timeZone || info?.timeZone || undefined, key = `${currentLocale}\n${zone ?? ""}`;
    const made = timeFormats.get(key);
    if (made) return made;
    const format = new Intl.DateTimeFormat(formatLocale(currentLocale), { dateStyle: "short", timeStyle: "short", timeZone: zone }); // T291: Gregorian, ASCII digits
    timeFormats.set(key, format);
    return format;
}
function characterAvatarRevision(instanceId) {
    const instances = Array.isArray(info?.independentCharacters?.instances) ? info.independentCharacters.instances : [];
    return instances.find((item) => item.instanceId === instanceId)?.avatarRevision || "";
}
function createAvatar(name, src, className = "") {
    const avatar = document.createElement("div"); avatar.className = `avatar ${className}`.trim();
    const fallback = document.createElement("span"); fallback.className = "avatar-fallback"; fallback.textContent = [...String(name || "?")].slice(0, 1).join("") || "?";
    avatar.append(fallback);
    if (src) {
        const img = document.createElement("img"); img.className = "avatar-image"; img.src = src; img.alt = "";
        img.addEventListener("load", () => avatar.classList.add("has-image"));
        img.addEventListener("error", () => img.remove());
        avatar.append(img);
    }
    return avatar;
}
/**
 * v0.8.19.121: an image partner's own picture, else the product's icon of its kind (local or cloud). v0.8.19.150 (the
 * owner): between them its AI provider's picture (the company's, as an AI model without its own; "local" for a local one).
 */
function partnerAvatarSrc(instanceId, kind, provider) { return userIconUrl("imagePartner", instanceId, provider) || `/icons/image-partner-${kind}.svg`; }
/** v0.8.19.121: the talk list, the open chat and the menu's pull-down drawn again with the pictures now. */
function redrawUserIcons() { renderTalkList(); renderCharacterPicker(); if (currentChat) void redrawCurrentChat(); }
function reloadUserIcons() { void loadUserIcons(true); }
function syncPartnerIcon() { partnerIcon?.sync(); }
function chatNow() { return currentChat; }
function createCharacterAvatar(instanceId, fallbackName, className = "") {
    // v0.8.19.23 (the icon is chosen by the image model's kind): an image partner's icon, local or cloud.
    if (/^img-[a-f0-9]{12}$/u.test(instanceId)) {
        const provider = chats.find((chat) => chat.id === instanceId)?.imagePartner?.provider;
        return createAvatar(fallbackName || instanceId, partnerAvatarSrc(instanceId, provider === "local" ? "local" : "cloud", provider), className);
    }
    const revision = characterAvatarRevision(instanceId);
    const src = `/characters/${encodeURIComponent(instanceId)}.png${revision ? `?v=${encodeURIComponent(revision)}` : ""}`;
    const avatar = createAvatar(fallbackName || instanceId, src, className);
    addPresenceDot(avatar, instanceId, characterPresence, t, characterNameOf); // T301
    addVenueCount(avatar, instanceId, characterVenues, t, characterNameOf); // T339
    return avatar;
}
/** T301: what a registered Character is doing now, for the dot on its icon and the chat header (presence-dot.js). */
function characterPresence(instanceId) { return presenceOf(info?.independentCharacters?.instances, instanceId); }
/** T339: the social networks and boards a registered Character is connected to now, for the number on its icon and the chat header. */
function characterVenues(instanceId) { return venuesOf(info?.independentCharacters?.instances, instanceId); }
// v0.8.15.118: the icons of the USER, Character and group pull-downs of the menu and the settings
// screen (icon-select.js). A USER's is its avatar, a Character's its card image, a group's its first two Characters
// (as in the talk list); without an image, the first letter of the name.
function userPickerIcon(option) { return option.value ? createAvatar(option.textContent, `/users/${encodeURIComponent(option.value)}.png`) : null; }
function characterPickerIcon(option) { return option.value ? createCharacterAvatar(option.value, option.textContent) : null; }
function createTalkAvatar(chat) {
    if (chat.participantIds.length === 1) return createCharacterAvatar(chat.participantIds[0], chat.title, "message-avatar talk-avatar");
    const group = document.createElement("div"); group.className = "avatar-group";
    for (const instanceId of chat.participantIds.slice(0, 2)) group.append(createCharacterAvatar(instanceId, instanceId, "message-avatar group-avatar"));
    return group;
}

function readMarkerKey(kind, chatId) { return `akane.${kind}-read.${info?.activeUserId || "user"}.${chatId}`; }
function readMarker(kind, chatId) { try { return localStorage.getItem(readMarkerKey(kind, chatId)); } catch { return null; } }
function writeMarker(kind, chatId, messageId) { if (!messageId) return; try { localStorage.setItem(readMarkerKey(kind, chatId), messageId); } catch { /* private storage may be unavailable */ } }
function hasUnreadCharacterSpeech(chat) { return Boolean(chat?.lastCharacterMessageId && readMarker("speech", chat.id) !== chat.lastCharacterMessageId); }
/**
 * v0.8.22.60 (59-01 of the audit of 0.8.22.59): what is marked read is what was drawn. The newest speech the list knows is
 * written as read only when its message is among the IDs drawn (`drawn`, a Set); while the list already knows a speech the rows
 * do not show yet (the chat's messages and the list are read side by side), it stays unread until it is drawn. Until 0.8.22.59
 * the list's newest was written as soon as the list was in. One rule for the chat and the side sheet. A speech already read: nothing
 * written, the list not drawn again (v0.8.22.57).
 */
function markSpeechRead(chat, drawn) {
    if (!hasUnreadCharacterSpeech(chat) || !drawn.has(chat.lastCharacterMessageId)) return;
    writeMarker("speech", chat.id, chat.lastCharacterMessageId); renderTalkList();
}
/** v0.8.19.237: the side sheet's: what a Character said in its 1:1 chat, shown there (`drawn`: the IDs it drew), is read (as in the chat itself). */
function markChatSpeechRead(chatId, drawn) { markSpeechRead(chats.find((item) => item.id === chatId), drawn); }
function individualUnread(characterId) { return hasUnreadCharacterSpeech(chats.find((chat) => chat.id === characterId && chat.kind === "individual")); }
function markCurrentCharacterSpeechRead() {
    if (!currentChat || document.visibilityState !== "visible" || !$("#chat-screen").classList.contains("active")) return;
    markSpeechRead(currentChat, drawnMessageIds);
}

// v0.8.15.138 (E137-03 of the efficiency review of v0.8.15.137): `known`, an answer just fetched, is shown as it is
// (the start fetched /api/info twice in a row).
/**
 * v0.8.19.0 (Settings has a simple / detailed switch, simple by default, in its header next to the title, as LLM Activity has its own): simple hides the default AI
 * model's [Detailed settings] and the Heaven's Door button (style.css: by their ids, while the body is not data-settings-mode="detailed"); detailed adds a Character on
 * the screen with every item (Gold Experience) and edits one with Heaven's Door's items (v0.8.19.130: both are Heaven's Door's pages).
 */
function applySettingsMode(mode) {
    settingsMode = mode === "detailed" ? "detailed" : "simple";
    document.body.dataset.settingsMode = settingsMode; // v0.8.19.9: the switch is on Heaven's Door's Settings page; the mode is still read for the levels opened from here
}
/**
 * v0.8.19.0 ([Move Characters from another system] is in the menu until a migration succeeded once or five Characters or more are registered, then in Settings, as the API keys are): the block is where /api/info says (migrationInSettings; it does not come
 * back). As the API keys' (api-keys.js place), it moves only when the menu or Settings is opened, never under the user's hand.
 */
function placeMigration() {
    const block = $("#menu-migration"), slot = $("#migration-settings-slot"), inSettings = info?.migrationInSettings === true;
    if (inSettings && block.parentElement !== slot) slot.append(block);
    if (!inSettings && block.parentElement === slot) $("#main-menu").insertBefore(block, $("#main-menu .main-menu-divider"));
}
async function refreshInfo(known = null) {
    info = known ?? await request("/api/info");
    applySettingsMode(info.settingsMode);
    $("#app-version").textContent = `Akane Chat ${info.version}`;
    $("#split-status").textContent = independentCharacterStatusText(); updateChatStatus(); syncCognitionHoverAvatars();
    syncPresenceDots(document, characterPresence, t, characterNameOf); // T301
    syncVenueCounts(document, characterVenues, t, characterNameOf); // T339
    renderUserPickers(); renderCharacterPicker();
}
// v0.8.13.20: the menu's Character picker chooses which Character "Edit" opens (it changes nothing else).
function renderCharacterPicker() {
    const select = $("#menu-character-select"), previous = select.value;
    const instances = info?.independentCharacters?.instances ?? [];
    select.replaceChildren();
    if (!instances.length) { const option = document.createElement("option"); option.value = ""; option.textContent = t("menu.noCharacters"); select.append(option); }
    for (const item of instances) { const option = document.createElement("option"); option.value = item.instanceId; option.textContent = item.characterName || item.instanceId; select.append(option); }
    if (instances.some((item) => item.instanceId === previous)) select.value = previous;
    const chosen = instances.find((item) => item.instanceId === select.value);
    // v0.8.19.3: a Character that does not run is edited too (Heaven's Door writes its files)
    $("#menu-edit-character").disabled = !chosen;
    $("#menu-compare-character").disabled = !chosen; // v0.8.19.107
}
// The USER picker is in the menu and at the top right of the chat window; both switch the same active USER. The menu
// lists every USER; the chat window lists only the USER members of the open chat.
function renderUserPickers() {
    if (!info) return;
    const members = currentChat && Array.isArray(currentChat.userIds) ? currentChat.userIds : null;
    for (const [userSelect, users] of [[$("#user-select"), info.users], [$("#chat-user-select"), members ? info.users.filter((user) => members.includes(user.id)) : info.users]]) {
        userSelect.replaceChildren();
        for (const user of users) { const option = document.createElement("option"); option.value = user.id; option.textContent = user.name; option.selected = user.id === info.activeUserId; userSelect.append(option); }
    }
}
// v0.8.15.81 (SA-01 of the review of v0.8.15.74): the chat open when a refresh ends is the one kept — before,
// the chat open when it started was put back, so a chat opened while it waited (B, its title shown) was replaced by the
// former one (A) and a message written for B was sent to A. A refresh that a newer one overtook does not apply its older
// list either; its caller gets the newer one's result.
// v0.8.15.104 (of the review of v0.8.15.95: overlapping refreshes each read /api/chats and /api/invitations, and
// all but the newest result were thrown away): one reading at a time. A refresh asked for while one reads waits for it
// and then reads once more (however many were asked for meanwhile); every caller gets that later result.
let refreshChatsRunning = null, refreshChatsQueued = null;
function refreshChats() {
    if (!refreshChatsRunning) {
        refreshChatsRunning = loadChats().finally(() => { refreshChatsRunning = null; });
        return refreshChatsRunning;
    }
    refreshChatsQueued ??= refreshChatsRunning.catch(() => {}).then(() => { refreshChatsQueued = null; return refreshChats(); });
    return refreshChatsQueued;
}
async function loadChats() {
    let loaded;
    try { loaded = await request("/api/chats"); }
    catch (error) { talkListLoaded = false; throw error; }
    let invitationsRead = true;
    const loadedInvitations = await request("/api/invitations").then((data) => data.invitations ?? []).catch(() => { invitationsRead = false; return []; });
    chats = loaded; invitations = loadedInvitations;
    talkListLoaded = invitationsRead;
    const currentId = currentChat?.id; // the chat open now (it may have changed while the lists were read)
    chats.sort((a, b) => {
        const aTime = a.lastMessage?.timestamp ? Date.parse(a.lastMessage.timestamp) : Number.NEGATIVE_INFINITY;
        const bTime = b.lastMessage?.timestamp ? Date.parse(b.lastMessage.timestamp) : Number.NEGATIVE_INFINITY;
        if (bTime !== aTime) return bTime - aTime;
        return String(a.title || a.id).localeCompare(String(b.title || b.id), currentLocale);
    });
    if (currentId) currentChat = chats.find((chat) => chat.id === currentId) || null;
    // The open chat is no longer the active USER's (another USER was picked in the menu): back to the talk list.
    if (currentId && !currentChat && $("#chat-screen").classList.contains("active")) { showScreen("talk-list-screen"); window.dispatchEvent(new CustomEvent("yaori-current-chat-changed")); }
    renderTalkList(); updateChatStatus(); renderUserPickers(); updateComposerState();
    window.dispatchEvent(new CustomEvent("akane-chats-loaded")); // v0.8.19.237: the side sheet's red "!" (side-chat.js)
}
// An invitation for the active USER: title, inviter and participants, with Join / Decline.
function createInvitationRow(invitation) {
    const row = document.createElement("div"); row.className = "invitation-item";
    const title = document.createElement("strong"); title.textContent = invitation.title;
    const from = document.createElement("span"); from.textContent = t("talk.invitationFrom", { name: invitation.inviter?.name ?? "" });
    const people = document.createElement("small"); people.textContent = t("talk.invitationParticipants", { names: (invitation.participants ?? []).map((item) => item.name).join(", ") });
    row.append(title, from, people);
    if (invitation.message) { const note = document.createElement("small"); note.textContent = invitation.message; row.append(note); }
    const actions = document.createElement("div"); actions.className = "invitation-actions";
    for (const [answer, key, className] of [["accept", "talk.accept", "small-button primary"], ["decline", "talk.decline", "ghost-button"]]) {
        const button = document.createElement("button"); button.type = "button"; button.className = className; button.textContent = t(key); button.dataset.invitationAnswer = answer;
        button.addEventListener("click", async () => {
            for (const item of actions.querySelectorAll("button")) item.disabled = true;
            try { await request(`/api/invitations/${encodeURIComponent(invitation.chatId)}/${answer}`, { method: "POST" }); } catch (e) { alert(e.message); }
            await refreshChats();
        });
        actions.append(button);
    }
    row.append(actions); return row;
}
function renderTalkList() {
    const list = $("#talk-list"); list.replaceChildren();
    for (const invitation of invitations) list.append(createInvitationRow(invitation));
    if (!chats.length) {
        // The active USER is in no chat and has no invitation: one line on switching the USER (not while loading or after a failed read).
        if (!invitations.length && talkListLoaded) {
            const name = (info?.users ?? []).find((user) => user.id === info?.activeUserId)?.name ?? "";
            const hint = document.createElement("p"); hint.className = "status talk-empty-hint"; hint.textContent = t("talk.noChatsHint", { name }); list.append(hint);
        }
        return;
    }
    for (const row of talkRows(chats)) list.append(row.chat ? createChatRow(row.chat) : createFolderRow(row));
}
/**
 * v0.8.13.4: talk-list rows. Chats in the same folder (chat.folder.key) are one row, placed where its newest chat would
 * be; a folder with a single chat, and a chat without a folder, is a plain row. `chats` is sorted newest first.
 */
function talkRows(list) {
    const rows = [], folders = new Map();
    for (const chat of list) {
        const key = chat.folder?.key;
        if (!key) { rows.push({ chat }); continue; }
        let row = folders.get(key);
        if (!row) { row = { key, folder: chat.folder, chats: [] }; folders.set(key, row); rows.push(row); }
        row.chats.push(chat);
    }
    return rows.map((row) => row.chats?.length === 1 ? { chat: row.chats[0] } : row);
}
/** The unread mark on an avatar (a Character spoke since the active USER last read the chat). */
function withUnreadNotice(avatar, unread) {
    const avatarNotice = document.createElement("span"); avatarNotice.className = "talk-avatar-notice"; avatarNotice.append(avatar);
    if (unread) {
        const badge = document.createElement("span"); badge.className = "speech-unread-badge"; badge.textContent = "!";
        badge.setAttribute("aria-label", t("talk.unreadSpeech")); avatarNotice.append(badge);
    }
    return avatarNotice;
}
function chatStateText(chat) { return chat.state && chat.state !== "established" ? t(chat.state === "waiting" ? "talk.waiting" : "talk.allDeclined") : ""; }
function talkItemBody(titleText, chat, stateText) {
    const body = document.createElement("div"); body.className = "talk-item-body";
    const title = document.createElement("strong"); title.append(writtenText(titleText));
    // A new group nobody has accepted yet (or everyone declined): only its creator sees it.
    if (stateText) { const state = document.createElement("span"); state.className = "talk-state"; state.textContent = ` · ${stateText}`; title.append(state); }
    const preview = document.createElement("span"); preview.className = "status"; preview.append(chat.lastMessage?.content ? writtenText(chat.lastMessage.content) : t("talk.empty"));
    const meta = document.createElement("small"); meta.className = "status";
    if (chat.lastMessage) meta.append(writtenText(chat.lastMessage.speakerName), ` · ${formatTime(chat.lastMessage.timestamp, chat.timeZone)}`);
    else meta.textContent = chat.kind === "group" ? chat.participantIds.join(" · ") : chat.participantIds[0] || chat.id;
    body.append(title, preview, meta); return body;
}
function createChatRow(chat) {
    const button = document.createElement("button"); button.type = "button"; button.className = "talk-item";
    const avatar = createTalkAvatar(chat);
    button.append(withUnreadNotice(avatar, hasUnreadCharacterSpeech(chat)), talkItemBody(chat.title, chat, chatStateText(chat)));
    button.addEventListener("click", () => void openChat(chat.id)); return button;
}
/** The folder's name: a Character's folder is named like its 1:1 chat (the Character's current name). */
function folderName(row) { return (row.folder.kind === "character" ? row.chats.find((chat) => chat.kind === "individual")?.title : null) || row.folder.name; }
/**
 * A folder row: its name, avatar and newest message, the unread mark when any chat in it is unread, and a dropdown of
 * its chats (each with its own unread / waiting / declined mark; the chat with the newest message first and selected
 * unless another one was chosen) ending with "+ New chat". Tapping the row opens the selected chat; choosing a chat opens it.
 */
function createFolderRow(row) {
    const container = document.createElement("div"); container.className = "talk-folder";
    const newest = row.chats[0];
    const selectedId = row.chats.some((chat) => chat.id === folderSelection.get(row.key)) ? folderSelection.get(row.key) : newest.id;
    const avatar = row.folder.kind === "character" ? createCharacterAvatar(row.folder.characterId, folderName(row), "message-avatar talk-avatar") : createTalkAvatar(newest);
    const button = document.createElement("button"); button.type = "button"; button.className = "talk-item talk-folder-open";
    button.append(withUnreadNotice(avatar, row.chats.some(hasUnreadCharacterSpeech)), talkItemBody(folderName(row), newest, ""));
    button.addEventListener("click", () => void openChat(folderSelection.get(row.key) && row.chats.some((chat) => chat.id === folderSelection.get(row.key)) ? folderSelection.get(row.key) : newest.id));
    const select = document.createElement("select"); select.className = "talk-folder-select"; select.setAttribute("aria-label", t("talk.folderChats", { name: folderName(row) }));
    for (const chat of row.chats) {
        const option = document.createElement("option"); option.value = chat.id; option.selected = chat.id === selectedId;
        const state = chatStateText(chat);
        option.textContent = `${hasUnreadCharacterSpeech(chat) ? `● ${t("talk.unreadShort")} · ` : ""}${chat.title}${state ? ` · ${state}` : ""}`;
        select.append(option);
    }
    const create = document.createElement("option"); create.value = "__new__"; create.textContent = t("talk.newChat"); select.append(create);
    select.addEventListener("change", () => {
        const value = select.value;
        if (value === "__new__") { select.value = selectedId; void createFollowUpChat(row.key, selectedId); return; }
        folderSelection.set(row.key, value); void openChat(value);
    });
    container.append(button, select); return container;
}
/** "+ New chat" (a folder's dropdown, or + in the chat window): the same people as that chat, in the same folder; then it opens (empty). */
async function createFollowUpChat(folderKey, chatId) {
    let created;
    try { created = await request(`/api/chats/${encodeURIComponent(chatId)}/new-chat`, { method: "POST" }); }
    catch (e) { alert(e.message); return; }
    if (folderKey) folderSelection.set(folderKey, created.chat.id);
    await refreshChats(); await openChat(created.chat.id);
}
// v0.8.10.9: the view follows new messages only while the reader is at the bottom (as before the split).
const AUTO_SCROLL_BOTTOM_THRESHOLD_PX = 48;
let followLatestMessage = true;
function isNearMessageBottom() { const container = $("#messages"); return container.scrollHeight - container.scrollTop - container.clientHeight <= AUTO_SCROLL_BOTTOM_THRESHOLD_PX; }
function scrollToBottom(force = false) {
    if (!force && !followLatestMessage) return;
    const container = $("#messages"); container.scrollTop = container.scrollHeight; followLatestMessage = true;
}
$("#messages").addEventListener("scroll", (event) => {
    followLatestMessage = isNearMessageBottom();
    if (event.currentTarget.scrollTop < OLDER_AT_PX) void drawOlderMessages(); // 0.9 (T265)
}, { passive: true });
const OLDER_AT_PX = 200;
function isRegisteredCharacter(instanceId) { return (info?.independentCharacters?.instances ?? []).some((item) => item.instanceId === instanceId); }
// v0.8.11.3: the Active Context hover is the Character's own setting (default OFF, set in Heaven's Door). Akane Chat
// only follows what the Character reports in /info: the avatar gets the hover only while it says ON.
function activeContextHoverOn(instanceId) { return (info?.independentCharacters?.instances ?? []).some((item) => item.instanceId === instanceId && item.activeContextHover === true); }
function applyCognitionHover(avatar) {
    const id = avatar.dataset.characterAvatarId, name = avatar.dataset.characterAvatarName || id;
    if (id && activeContextHoverOn(id)) {
        avatar.dataset.cognitionCharacterId = id; avatar.tabIndex = 0;
        avatar.setAttribute("aria-label", t("cognitionHover.avatarLabel", { name }));
    } else {
        delete avatar.dataset.cognitionCharacterId; avatar.removeAttribute("tabindex"); avatar.removeAttribute("aria-label");
    }
}
/** After the Characters' reported status changed: avatars already shown follow the hover setting at once. */
function syncCognitionHoverAvatars() {
    for (const avatar of document.querySelectorAll("#messages [data-character-avatar-id]")) applyCognitionHover(avatar);
    if (!document.querySelector("#messages [data-cognition-character-id]")) cognitionHover?.hide();
}
/** v0.8.23.35.2 (T54): the avatar of a message's speaker; a registered Character's avatar follows its Active Context hover. */
function messageAvatar(message, user) {
    let avatar;
    if (user && message.userId) avatar = createAvatar(message.speakerName || "USER", `/users/${encodeURIComponent(message.userId)}.png`, "message-avatar");
    else if (message.speakerId) avatar = createCharacterAvatar(message.speakerId, message.speakerName || message.speakerId, "message-avatar");
    else avatar = createAvatar(message.speakerName || message.speakerId, "", "message-avatar");
    if (!user && isRegisteredCharacter(message.speakerId)) {
        avatar.dataset.characterAvatarId = message.speakerId; avatar.dataset.characterAvatarName = message.speakerName || message.speakerId;
        applyCognitionHover(avatar);
    }
    return avatar;
}
/** v0.8.23.35.2 (T54): an attached PNG shown as a picture, with [use as reference] in an image partner chat. */
function messageImageFigure(item) {
    const figure = document.createElement("figure"); figure.className = "message-image";
    const img = document.createElement("img"); img.src = `/api/attachments/${encodeURIComponent(item.id)}`; img.alt = item.name; img.loading = "lazy"; img.decoding = "async";
    img.addEventListener("click", () => openImage(img.src, item.name));
    const caption = document.createElement("figcaption"); caption.textContent = item.name;
    figure.append(img, caption);
    // v0.8.19.23 (a reference image stays until [×]): in an image partner chat a picture can become a reference image.
    if (currentChat?.imagePartner) {
        const use = document.createElement("button"); use.type = "button"; use.className = "small-button image-chat-use-reference"; use.textContent = t("imageChat.useAsReference");
        const chatId = currentChat.id; use.addEventListener("click", () => { void changePartnerReference(chatId, item.id, "POST"); });
        figure.append(use);
    }
    return figure;
}
/** v0.8.23.35.2 (T54): a message's attachments under its bubble (none: nothing is added). */
function appendMessageAttachments(bubble, message, user) {
    if (!message.attachments?.length) return;
    const attachments = document.createElement("div"); attachments.className = "message-attachments";
    for (const item of message.attachments) {
        // v0.8.15.170: a PNG is shown as a picture (smaller; clicking opens it at full size); 0.9.7 (T212): a Character's report of
        // Yaori's errors as its card; T277: another kind kept here by its name, which downloads it (message-file.js)
        const shown = attachmentShown(item, { user, isReport: (ref) => isIssueReport(ref, info?.issueReportFile) });
        if (shown === "picture") attachments.append(messageImageFigure(item));
        else if (shown === "report") attachments.append(issueReportCard(t, { attachmentId: item.id }));
        else if (shown === "file") attachments.append(messageFileLink(document, item));
        else { const tag = document.createElement("span"); tag.textContent = `📎 ${item.name}`; attachments.append(tag); }
    }
    bubble.append(attachments);
}
function createMessageRow(message) {
    const user = typeof message.userId === "string"; // v0.8.15.19 (B1): the same rule as storage.ts isUserMessage
    const row = document.createElement("article"); row.className = `message-row${user ? " user" : ""}`;
    if (message.id) row.dataset.messageId = message.id;
    if (message.generationId) row.dataset.generationId = message.generationId;
    if (user) row.dataset.userId = message.userId; // 0.9 (T265): an earlier page drawn later finds the USER's and the corrections below it
    if (message.corrects) row.dataset.corrects = message.corrects;
    const avatar = messageAvatar(message, user);
    const content = document.createElement("div"); content.className = "message-content";
    const meta = document.createElement("div"); meta.className = "message-meta"; meta.append(writtenText(message.speakerName || message.speakerId), ` ·${formatTime(message.timestamp, currentChat?.timeZone)}`); // T291: the name isolated
    meta.append(...correctionMark(t, message)); // v0.8.23.65 (T193)
    const bubble = document.createElement("div"); bubble.className = "bubble"; bubble.innerHTML = renderMessageHtml(message.content || "");
    drawDiagrams(bubble, t); // T322: a written message's diagrams (not while it is typed: drawStreamText)
    appendMessageAttachments(bubble, message, user);
    content.append(meta, bubble, ...deliberationFoldOf(message)); row.append(avatar, content); return row;
}
/** v0.8.19.122: whether a Character's inner talk is shown (its own setting in Heaven's Door's [Read and write memories], reported in its /info). */
function innerTalkOn(instanceId) { return (info?.independentCharacters?.instances ?? []).some((item) => item.instanceId === instanceId && item.showInnerTalk === true); }
/**
 * v0.8.19.115: a deliberated reply's inner talk, folded under it (asked when opened). v0.8.19.122: while that Character's own setting
 * says so (Heaven's Door's one switch until 0.8.19.121); the inner talk may be the reasoning its AI model gave back.
 */
function deliberationFoldOf(message) {
    if (!message.deliberated || !innerTalkOn(message.speakerId) || !currentChat || !message.generationId) return [];
    const chatId = currentChat.id;
    return [deliberationFold(t, { load: async () => {
        const params = new URLSearchParams({ speakerId: message.speakerId, generationId: message.generationId });
        const response = await fetch(`/api/chats/${encodeURIComponent(chatId)}/deliberation?${params}`, { cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw Object.assign(new Error(data.error || response.statusText), { status: response.status });
        return data.deliberation;
    } })];
}
// Speech still being typed by a Character, by speaker (current chat only). Kept across refreshes until the
// committed message with the same generationId replaces it.
const streamingRows = new Map();
/** T346: the row of each Character's reply that could not be made; it goes when that Character begins a reply again. */
const failedRows = new Map();
// v0.8.15.114 (E110-02 of the review of v0.8.15.110): what is drawn — the chat, how many messages and the last
// one's ID. A new message is fetched and drawn alone (appendMessages) instead of the whole chat again; the record is only
// ever appended to, and the server sends the whole chat when what is drawn no longer matches it.
// 0.9 (T265): only the newest PAGE_MESSAGES are drawn when a chat is shown (from: the record's index of the first drawn, count: of
// the one after the last); the earlier ones are read in pages of the same size when the list is scrolled to its top (drawOlderMessages).
// Every row drawn was laid out again at each key typed, so a long chat made typing slow.
/** T346: an AI service's limit of use (free-limit.js); an AI is added in Heaven's Door's first screen (setup=add) or in the window of the local AI models. */
let openLocalAi = () => {};
const freeLimit = installFreeLimit({ t, locale: () => currentLocale, request, openKey: () => openSettingsScreen("&setup=add"), openLocal: () => openLocalAi() });
let shownChat = null;
const PAGE_MESSAGES = 20;
/**
 * v0.8.22.57: the generation IDs of the committed messages drawn (renderMessages, appendMessages, clearMessages keep it). A
 * piece of speech still being typed whose generation is among them is not drawn: it came after its message. Until 0.8.22.56
 * every piece of speech listed every message row of the chat to look for it (1,000 messages and 100 pieces: 100,000 rows).
 */
let committedGenerations = new Set();
/** v0.8.22.60: the IDs of the messages drawn (kept where committedGenerations is): the speech marked read is one of them (markSpeechRead). */
let drawnMessageIds = new Set();
/**
 * v0.8.22.60: the messages drawn are noted, in one place for renderMessages (anew) and appendMessages (added): their generations
 * (a late piece of their speech is not drawn) and their IDs (the read mark). Returns the generations of these messages.
 */
function noteDrawn(messages) {
    const committed = new Set(messages.map((message) => message.generationId).filter(Boolean));
    for (const generation of committed) committedGenerations.add(generation);
    for (const message of messages) drawnMessageIds.add(message.id);
    return committed;
}
function renderMessages(messages, from = 0) {
    shownChat = currentChat ? { chatId: currentChat.id, from, count: from + messages.length, lastId: messages.at(-1)?.id ?? "" } : null;
    const container = $("#messages"); const follow = followLatestMessage, scroll = container.scrollTop;
    committedGenerations = new Set(); drawnMessageIds = new Set(); const committed = noteDrawn(messages);
    for (const [speakerId, row] of streamingRows) if (committed.has(row.dataset.generationId)) streamingRows.delete(speakerId);
    container.replaceChildren(...messages.map(createMessageRow), ...streamingRows.values());
    if (currentChat?.imagePartner && from === 0) container.prepend(partnerNotice());
    if (!container.children.length) { const empty = document.createElement("div"); empty.className = "empty-chat"; empty.textContent = t("talk.empty"); container.append(empty); }
    corrections.show(container, messages, info?.activeUserId, true); // v0.8.23.65 (T193)
    keepPlace(container, follow, scroll);
    fillMessagesView();
}
/**
 * 0.9 (T265): the page of messages before the first drawn, read when the list is scrolled to its top (or does not fill it yet), drawn
 * above the rows without moving what is in view. One reading at a time; what comes after the chat or what is drawn changed is not drawn.
 */
let olderReading = null;
/** What is drawn, when an earlier page is there to read now (none is being read, and the chat drawn is the one shown); else null. */
function olderPageWanted() {
    const known = shownChat;
    return !olderReading && currentChat && known?.chatId === currentChat.id && known.from > 0 ? known : null;
}
async function drawOlderMessages() {
    const known = olderPageWanted();
    if (!known) return;
    olderReading = request(`/api/chats/${encodeURIComponent(known.chatId)}/messages?before=${known.from}&limit=${PAGE_MESSAGES}`);
    let answer;
    try { answer = await olderReading; } catch (error) { console.error(error); return; } finally { olderReading = null; }
    if (shownChat !== known || !Array.isArray(answer?.messages) || answer.from + answer.messages.length !== known.from) return;
    const container = $("#messages"), below = container.scrollHeight - container.scrollTop;
    noteDrawn(answer.messages);
    container.prepend(...answer.messages.map(createMessageRow));
    if (currentChat?.imagePartner && answer.from === 0) container.prepend(partnerNotice());
    corrections.showEarlier(container, answer.messages, info?.activeUserId); // v0.8.23.65 (T193)
    if (known.chatId === currentChat?.id) markCurrentCharacterSpeechRead(); // 0.9 (A53-02 of the GPT audit of 0.9.53): an unread speech now drawn
    known.from = answer.from; // the same record (what follows, read meanwhile, is still added)
    container.scrollTop = container.scrollHeight - below;
    fillMessagesView();
}
/** 0.9 (T265): while the rows drawn do not fill the list (no scrolling to its top is possible), the earlier page is read. */
function fillMessagesView() {
    const container = $("#messages");
    if (shownChat?.from > 0 && container.clientHeight > 0 && container.scrollHeight <= container.clientHeight) void drawOlderMessages(); // not while hidden (no height)
}
/** v0.8.19.62: an image partner's chat begins with what it is (drawing only; the USER's words are the prompt). (v0.8.22.57: out of renderMessages.) */
function partnerNotice() {
    const notice = document.createElement("div"); notice.className = "partner-notice";
    notice.textContent = t("imageChat.partnerNotice", { user: (info?.users ?? []).find((user) => user.id === info?.activeUserId)?.name ?? "USER" });
    return notice;
}
/**
 * After the rows were drawn: to the newest when the view followed it (`follow`), else back where it was (`scroll`). One place
 * for renderMessages and appendMessages (v0.8.22.57; each had the same line).
 */
function keepPlace(container, follow, scroll) {
    if (follow) scrollToBottom(true); else { container.scrollTop = scroll; followLatestMessage = false; }
}
/** v0.8.15.114: the messages that follow what is drawn, added before the speech still being typed. */
function appendMessages(messages) {
    if (!messages.length) return;
    const container = $("#messages"); const follow = followLatestMessage, scroll = container.scrollTop;
    const committed = noteDrawn(messages);
    for (const [speakerId, row] of streamingRows) if (committed.has(row.dataset.generationId)) { row.remove(); streamingRows.delete(speakerId); }
    container.querySelector(".empty-chat")?.remove();
    const rows = messages.map(createMessageRow); const firstStreaming = streamingRows.values().next().value;
    if (firstStreaming && firstStreaming.parentNode === container) for (const row of rows) container.insertBefore(row, firstStreaming); else container.append(...rows);
    corrections.show(container, messages, info?.activeUserId, false); // v0.8.23.65 (T193)
    shownChat.count += messages.length; shownChat.lastId = messages.at(-1).id; // 0.9 (T265): the same record (an earlier page read meanwhile is still drawn)
    keepPlace(container, follow, scroll);
}
/** v0.8.15.114: the open chat drawn again in full (what the rows show changed: the time zone, an icon, the USER). */
async function redrawCurrentChat() { shownChat = null; await refreshCurrentChat(); if (currentChat) await restoreSpeechPresentations(currentChat.id); }
/** v0.8.15.116 (SA115-01 of the review of v0.8.15.115): the rows are emptied and what is drawn is forgotten in one
 * place. Emptying the rows alone kept shownChat, so opening the same chat again asked only for what followed and the
 * earlier messages stayed missing. */
function clearMessages() { shownChat = null; olderReading = null; streamingRows.clear(); failedRows.clear(); committedGenerations = new Set(); drawnMessageIds = new Set(); $("#messages").replaceChildren(); corrections.cancel(); }
// v0.8.10.9: live speech (chat-stream). Only the plain text is shown, through the same safe renderer as messages.
// v0.8.22.57: split by role (it was of complexity 30): a piece taken back or begun again (settledStream), the row of the
// speech (streamRow), a failure (showStreamFailure), the text that came (tookStreamText), and its drawing (drawStreamText).
function receiveSpeechStream(chatId, event) {
    if (!currentChat || currentChat.id !== chatId || !$("#chat-screen").classList.contains("active")) return;
    if (committedGenerations.has(event.generationId)) return; // its message is drawn already (v0.8.22.57: one look, not every row)
    const current = streamingRows.get(event.speakerId);
    const row = current?.dataset.generationId === event.generationId ? current : null;
    if (waitsForLimit(chatId, event, row, current) || settledStream(row, event)) return;
    const shown = row ?? streamRow(event, current);
    if (event.type === "error") { showStreamFailure(shown, event); return; }
    if (!tookStreamText(shown, event)) return;
    drawStreamText(shown);
    scrollToBottom();
}
/** T346: a reply that waits for a limit of the AI service (a page opened meanwhile gets it too): said in its row, until any other piece of it comes (false). */
function waitsForLimit(chatId, event, row, current) {
    if (!event.waitUntil) { if (row) freeLimit.waitingOver(row.querySelector(".bubble")); return false; }
    freeLimit.waits((row ?? streamRow(event, current)).querySelector(".bubble"), chatId, event);
    scrollToBottom();
    return true;
}
/** A piece taken back (cancel: its row goes) or begun again (retry: the next delta replaces the text); false for any other. */
function settledStream(row, event) {
    if (event.type === "cancel") { if (row) { row.remove(); streamingRows.delete(event.speakerId); } return true; }
    if (event.type === "retry") { if (row) row.dataset.replaceOnNextDelta = "1"; return true; }
    return false;
}
/** A new row for a piece of speech (the one of the same speaker before it goes); a failure's row is not one being typed. */
function streamRow(event, current) {
    const container = $("#messages");
    const row = createMessageRow({ speakerId: event.speakerId, speakerName: event.speakerName, timestamp: event.timestamp, content: "", generationId: event.generationId });
    container.querySelector(".empty-chat")?.remove(); container.append(row);
    failedRows.get(event.speakerId)?.remove(); failedRows.delete(event.speakerId);
    if (event.type !== "error") { current?.remove(); row.querySelector(".bubble").classList.add("streaming"); streamingRows.set(event.speakerId, row); }
    return row;
}
/** A failed generation is shown, not silently dropped: what the user can do, not the service's own words (T346; those are in Recent errors). */
function showStreamFailure(row, event) {
    if (streamingRows.get(event.speakerId) === row) streamingRows.delete(event.speakerId);
    if (!event.limit && event.refused !== true) failedRows.set(event.speakerId, row);
    sayFailure(row.querySelector(".bubble"), event);
    scrollToBottom();
}
/** Why there is no reply, in its bubble (the chat's, and the side sheet's: side-chat.js). */
function sayFailure(bubble, event) {
    bubble.classList.remove("streaming");
    if (event.limit) { freeLimit.stopped(bubble, event); return; } // T346
    if (event.busy || event.tooLarge) { freeLimit[event.busy ? "busy" : "tooLarge"](bubble, event); return; }
    // v0.8.23.18 (T130): a remark the AI service refused for its content is only left out (the conversation goes on); said in a short line
    bubble.classList.add("error"); bubble.textContent = event.refused === true ? t("error.refusedRemark", { name: event.speakerName }) : t("error.replyFailed");
}
/** The text of a piece taken into the row; false when it is older than what is shown (nothing to draw). */
function tookStreamText(row, event) {
    if (event.type === "presentation") {
        // v0.8.13.56: a newer edit (the typed text taken back to fix it) replaces what is shown, even when shorter.
        const edit = Number(event.edit || 0), shownEdit = Number(row.dataset.edit || 0);
        if (edit < shownEdit || (edit === shownEdit && event.revealed < Number(row.dataset.revealed || 0))) return false;
        row.dataset.edit = String(edit); row.dataset.revealed = String(event.revealed); row.dataset.streamText = event.text; row.dataset.streamPlain = "1";
    } else if (event.type === "delta") {
        row.dataset.streamText = (row.dataset.replaceOnNextDelta ? "" : row.dataset.streamText || "") + event.text; delete row.dataset.replaceOnNextDelta; delete row.dataset.streamPlain;
    }
    return true;
}
/**
 * Paced speech (presentation) carries the already-formatted visible text, so it is shown as plain text; the formatting
 * appears when the message is committed. Unpaced deltas are raw Markdown and are rendered as such.
 */
function drawStreamText(row) {
    const bubble = row.querySelector(".bubble");
    if (row.dataset.streamPlain) { bubble.classList.add("plain-stream"); bubble.textContent = row.dataset.streamText || ""; }
    else { bubble.classList.remove("plain-stream"); bubble.innerHTML = renderMessageHtml(row.dataset.streamText || ""); }
}
async function restoreSpeechPresentations(chatId) {
    const snapshots = await request(`/api/chats/${encodeURIComponent(chatId)}/presentations`).catch(() => []);
    for (const snapshot of Array.isArray(snapshots) ? snapshots : []) if (snapshot.type !== "error" || !failureIsOver(snapshot)) receiveSpeechStream(chatId, snapshot);
}
/** T346: whether a failure asked for is drawn already, or its speaker began another speech meanwhile. */
function failureIsOver({ speakerId, generationId }) {
    const typing = streamingRows.get(speakerId);
    return typing ? typing.dataset.generationId !== generationId : Boolean($("#messages").querySelector(`[data-generation-id="${CSS.escape(generationId)}"]`));
}
// v0.8.15.112 (E110-01 of the review of v0.8.15.110): one reading of the open chat at a time, as refreshChats
// (v0.8.15.104). Several updates of the same chat arriving together each fetched and drew the whole chat; now one asked
// for while it reads waits for it and reads once more (however many were asked for), and every caller gets that. Another
// chat opened meanwhile starts its own reading at once.
let currentChatReading = null;
function refreshCurrentChat() {
    if (!currentChat) return Promise.resolve(); const chatId = currentChat.id;
    const reading = currentChatReading?.chatId === chatId ? currentChatReading : null;
    if (!reading || !reading.running) {
        const state = reading ?? { chatId, running: null, queued: null }; currentChatReading = state;
        state.running = loadCurrentChat(chatId).finally(() => { state.running = null; });
        return state.running;
    }
    reading.queued ??= reading.running.catch(() => {}).then(() => { reading.queued = null; return refreshCurrentChat(); });
    return reading.queued;
}
async function loadCurrentChat(chatId) {
    const known = shownChat?.chatId === chatId && shownChat.count > 0 ? shownChat : null;
    // 0.9 (T265): what follows what is drawn, or else the newest page (last)
    const url = `/api/chats/${encodeURIComponent(chatId)}/messages?last=${PAGE_MESSAGES}` + (known ? `&known=${known.count}&lastId=${encodeURIComponent(known.lastId)}` : "");
    const answer = await request(url);
    // v0.8.15.33: messages fetched for a chat are drawn only while that chat is still shown. After a switch they are not
    // drawn into the other chat; they stay in their own chat's record and are shown when it is opened again.
    if (currentChat?.id !== chatId) return;
    if (answer.newest) renderMessages(answer.messages, answer.from); // 0.9 (T265): the newest page (what is drawn no longer matched)
    // v0.8.15.114: only what follows, while what is drawn is still what was asked from (a full redraw meanwhile asks again).
    else if (known && answer.from === known.count && shownChat === known) appendMessages(answer.messages);
    else { shownChat = null; return loadCurrentChat(chatId); }
    markCurrentCharacterSpeechRead();
}
async function openChat(id) {
    currentChat = chats.find((chat) => chat.id === id) || null; if (!currentChat) return;
    // A chat whose USER members do not include the active USER opens as its first USER member.
    const members = Array.isArray(currentChat.userIds) ? currentChat.userIds : [];
    if (members.length && !members.includes(info?.activeUserId)) {
        try { await request("/api/active-user", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: members[0] }) }); }
        catch (e) { alert(e.message); currentChat = null; return; }
        await refreshInfo(); await refreshChats(); currentChat = chats.find((chat) => chat.id === id) || null; if (!currentChat) return;
    }
    renderUserPickers(); updateComposerState();
    $("#chat-title").replaceChildren(writtenText(currentChat.title)); updateChatStatus(); showScreen("chat-screen"); closeMenu(); // T291: the title isolated
    clearMessages(); followLatestMessage = true;
    $("#partner-references").hidden = true; $("#partner-reference-list").replaceChildren(); void refreshPartnerReferences(); // v0.8.19.23
    window.dispatchEvent(new CustomEvent("yaori-current-chat-changed", { detail: { chatId: id } })); await refreshCurrentChat(); await refreshCyberizationBar(); await refreshForkConsentBar(); await restoreSpeechPresentations(id);
    scrollToBottom(true); restoreHeldText(); // 0.9 (A551-02)
}

// v0.8.13.2: a Character's own wish to be cyberized: in its 1:1 chat its producer is asked whether to agree and go with it to the surgery (YES / NO).
// A USER element, not a chat message; shown again after a reload until it is answered.
async function refreshCyberizationBar() {
    const bar = $("#cyberization-bar"), chat = currentChat;
    if (!chat || chat.kind !== "individual") { cyberizationRequest = null; bar.hidden = true; return; }
    const data = await request(`/api/chats/${encodeURIComponent(chat.id)}/cyberization-request`).catch(() => ({ request: null }));
    if (currentChat?.id !== chat.id) return;
    cyberizationRequest = data?.request ?? null; bar.hidden = !cyberizationRequest;
    // The Character's name (the 1:1 chat's title) in the question: "{name} wishes to be cyberized. …"
    $("#cyberization-question").textContent = cyberizationRequest ? t("chat.cyberizationQuestion", { name: chat.title || chat.id }) : "";
    for (const button of bar.querySelectorAll("button")) button.disabled = false;
}
async function answerCyberization(answer) {
    const chat = currentChat, pending = cyberizationRequest; if (!chat || !pending) return;
    for (const button of $("#cyberization-bar").querySelectorAll("button")) button.disabled = true;
    try { await request(`/api/chats/${encodeURIComponent(chat.id)}/cyberization-request/${encodeURIComponent(pending.requestId)}/${answer}`, { method: "POST" }); }
    catch (e) { alert(e.message); }
    await refreshCyberizationBar();
}
for (const button of document.querySelectorAll("[data-cyberization-answer]")) button.addEventListener("click", () => { void answerCyberization(button.dataset.cyberizationAnswer); });

// v0.8.13.6: another USER asked in Heaven's Door to fork this Character: its producer agrees or not here (YES / NO).
async function refreshForkConsentBar() {
    const bar = $("#fork-consent-bar"), chat = currentChat;
    if (!chat || chat.kind !== "individual") { forkConsentRequest = null; bar.hidden = true; return; }
    const data = await request(`/api/chats/${encodeURIComponent(chat.id)}/fork-consent`).catch(() => ({ request: null }));
    if (currentChat?.id !== chat.id) return;
    forkConsentRequest = data?.request ?? null; bar.hidden = !forkConsentRequest;
    $("#fork-consent-question").textContent = forkConsentRequest ? t("chat.forkConsentQuestion", { user: forkConsentRequest.requesterName, name: chat.title || chat.id }) : "";
    for (const button of bar.querySelectorAll("button")) button.disabled = false;
}
async function answerForkConsent(answer) {
    const chat = currentChat, pending = forkConsentRequest; if (!chat || !pending) return;
    for (const button of $("#fork-consent-bar").querySelectorAll("button")) button.disabled = true;
    try { await request(`/api/chats/${encodeURIComponent(chat.id)}/fork-consent/${encodeURIComponent(pending.requesterUserId)}/${answer}`, { method: "POST" }); }
    catch (e) { alert(e.message); }
    await refreshForkConsentBar();
}
for (const button of document.querySelectorAll("[data-fork-consent-answer]")) button.addEventListener("click", () => { void answerForkConsent(button.dataset.forkConsentAnswer); });

// Before a new group is established (or when everyone declined) nobody can post in it: the composer is off with a note.
/**
 * v0.8.13.4: the chat window's "+ New chat" (+) is for the open chat's USER members only, in an established chat, and
 * not during the first-run setup.
 */
function newChatAllowed(chat, activeUserId, inSetup) {
    // v0.8.15.19 (B18): the server always sends state (no "established" default for an older shape).
    return Boolean(chat && !inSetup && chat.state === "established" && Array.isArray(chat.userIds) && chat.userIds.includes(activeUserId));
}
function updateNewChatButton() {
    const button = $("#new-chat-open"), allowed = newChatAllowed(currentChat, info?.activeUserId, Boolean(apiKeys?.inSetup()));
    button.hidden = !allowed; button.disabled = !allowed;
}
function updateComposerState() {
    updateNewChatButton();
    const note = $("#chat-waiting-note"), state = currentChat?.state, closed = Boolean(currentChat) && state !== "established"; // v0.8.15.19 (B18)
    note.hidden = !closed; note.textContent = closed ? t(state === "waiting" ? "chat.waitingNote" : "chat.declinedNote") : "";
    if (!sending) for (const control of [$("#send"), $("#input"), $("#attach"), $("#draw-attach")]) control.disabled = closed;
    syncPartnerIcon(); // v0.8.19.121
    $("#draw-attach").hidden = !currentChat || Boolean(currentChat.imagePartner); // v0.8.19.62: a Character's chat only (an image partner's is all drawing)
}
function clearAttachment() { pendingAttachment = null; $("#attachment-input").value = ""; $("#attachment-preview").hidden = true; $("#attachment-preview-name").textContent = ""; updateSendButtonLabel(); }
// An empty send asks the Characters to speak (turn nudge), so the button says so.
function updateSendButtonLabel() { $("#send").textContent = $("#input").value.trim() || pendingAttachment ? t("chat.send") : t("chat.speak"); }
function resizeInput() { const input = $("#input"); input.style.height = "auto"; input.style.height = `${Math.min(input.scrollHeight, 160)}px`; }
function selectAttachment(file) {
    const extension = file && file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".")).toLowerCase() : "";
    const supported = info?.attachments?.supportedExtensions ?? [];
    if (file && supported.length && !supported.includes(extension)) { alert(t("chat.attachmentTypeUnsupported")); file = null; }
    if (file && file.size === 0) { alert(t("chat.attachmentEmpty")); file = null; } // GPT audit 0.8.23.73 (A73-02): nothing to send
    if (!file) { clearAttachment(); return; }
    pendingAttachment = file; $("#attachment-preview").hidden = false; $("#attachment-preview-name").textContent = file.name; updateSendButtonLabel();
}
async function uploadAttachment(file, chatId) {
    return request("/api/attachments", { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream", "X-File-Name": encodeURIComponent(file.name), "X-Chat-Id": encodeURIComponent(chatId) }, body: file });
}

// v0.8.19.9 (Settings is Heaven's Door's page now): a message of opening another program (Heaven's Door) is shown only when it failed.
function manageMessage(message, error = false) { if (error && message) alert(message); }
// Characters (v0.8.9.3.0) are added and edited on Heaven's Door's pages (v0.8.19.3, v0.8.19.130; v0.8.19.136: Akane Chat's own
// "+ Add" dialog, character-editor.js, is gone).
let services = null;
let llmPane = null; // T209 (A92-10): told when Settings closes, so that a taste chosen there is shown at once
// T99: the user dialog is editor-dialog.js's installUserDialog (the same as Heaven's Door's Settings page): the profile, then the picture
const userDialog = installUserDialog({ request, t, saved: () => refreshInfo() }); // v0.8.19.9: the menu's pickers
function openUserDialog(user = null) {
    userDialog.open(user); followUserHints(); $("#user-dialog").showModal(); // v0.8.19.129: [Show descriptions]
}
function drawUserHints(show) { $("#user-dialog").classList.toggle("hints-off", !show); showHintSwitches(show); }
function followUserHints() { void request("/api/ui/hints").then((answer) => drawUserHints(answer.show === true)).catch(() => drawUserHints(false)); }
$("#user-show-hints").addEventListener("change", (event) => {
    const show = event.target.checked; drawUserHints(show);
    void request("/api/ui/hints", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ show }) }).catch(() => undefined);
});

/**
 * The chat-updated event: the lists are read again, and the open chat when it is the one updated. v0.8.22.57 (the chat's
 * latency, its second point): the open chat's new message is asked for at once, beside the lists (all the chats and the
 * invitations), not after them; when both are in, the open chat's newest speech is marked read with the list just read (when
 * the rows show it: markSpeechRead, v0.8.22.60), and an image partner's pictures are read again. A chat that is not the open
 * one is the lists' only (as before). The messages of a chat that the lists say is no longer the active USER's are not drawn
 * (loadCurrentChat draws only for the chat open).
 * v0.8.22.60 (59-02 of the audit of 0.8.22.59): both readings are held from their start (allSettled), so a failure of either,
 * whichever comes first, has its handler at once (until 0.8.22.59 the lists' was taken only after the open chat's had ended:
 * failing first, it was for a while unhandled). When both are in, a failure is the call's and nothing follows; else what follows, once.
 */
async function chatUpdated(data) {
    const value = JSON.parse(data || "{}");
    const open = Boolean(currentChat) && currentChat.id === value.chatId;
    await allRead([refreshChats(), open ? refreshCurrentChat() : null]);
    if (open && currentChat?.id === value.chatId) { markCurrentCharacterSpeechRead(); await refreshPartnerReferences(); }
    window.dispatchEvent(new CustomEvent("akane-chat-updated", { detail: value })); // v0.8.19.237: the side sheet (side-chat.js)
}
/** v0.8.22.60: readings held together from their start (none of their failures is left unhandled); when all are in, the first failure is thrown. */
async function allRead(readings) {
    const failed = (await Promise.allSettled(readings)).find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
}
function connectEvents() {
    if (eventSource || !("EventSource" in window)) return; eventSource = new EventSource("/api/system/events");
    eventSource.addEventListener("chat-updated", (event) => { void chatUpdated(event.data).catch(console.error); });
    eventSource.addEventListener("fork-consent-updated", (event) => { void (async () => { const value = JSON.parse(event.data || "{}"); if (currentChat && currentChat.id === value.chatId) await refreshForkConsentBar(); })().catch(console.error); });
    eventSource.addEventListener("cyberization-updated", (event) => { void (async () => { const value = JSON.parse(event.data || "{}"); if (currentChat && currentChat.id === value.chatId) await refreshCyberizationBar(); })().catch(console.error); });
    eventSource.addEventListener("chat-stream", (event) => { try { const value = JSON.parse(event.data || "{}"); if (value.event) receiveSpeechStream(value.chatId, value.event); if (value.event?.type === "error") window.dispatchEvent(new CustomEvent("yaori-reply-failed", { detail: { chatId: value.chatId } })); } catch (error) { console.error(error); } });
    let openedBefore = false;
    eventSource.addEventListener("open", () => { void (async () => {
        if (openedBefore) await refreshInfo(); // T301: what changed while the stream was away (the window in the background, a network gap): the Characters' states too (the first open follows the page's own read)
        openedBefore = true;
        await refreshChats(); if (currentChat) { await refreshCurrentChat(); await restoreSpeechPresentations(currentChat.id); await refreshCyberizationBar(); await refreshForkConsentBar(); }
        window.dispatchEvent(new CustomEvent("yaori-schedule-updated"));
        window.dispatchEvent(new CustomEvent("yaori-schedule-reminders-updated"));
    })().catch(console.error); });
    eventSource.addEventListener("schedule-updated", (event) => window.dispatchEvent(new CustomEvent("yaori-schedule-updated", { detail: JSON.parse(event.data || "{}") })));
    eventSource.addEventListener("schedule-reminders-updated", (event) => window.dispatchEvent(new CustomEvent("yaori-schedule-reminders-updated", { detail: JSON.parse(event.data || "{}") })));
    eventSource.addEventListener("user-icons-updated", reloadUserIcons); // v0.8.19.121: a picture changed here or in Heaven's Door
    eventSource.addEventListener("avatar-updated", async () => { await refreshInfo(); renderTalkList(); if (currentChat) await redrawCurrentChat(); });
    // A Character connected, went offline or reports another model: refresh the header line and the connection summary.
    eventSource.addEventListener("character-status-updated", () => { void (async () => { await refreshInfo(); await refreshChats(); })().catch(console.error); });
    // A key was saved (in this menu, another tab or by D4C): refresh the key status; the first-run setup ends with it.
    eventSource.addEventListener("api-keys-updated", () => { void firstRunIfNothingSet(); }); // v0.8.19.6: every key and local LLM removed
    eventSource.addEventListener("shutdown-start", (event) => {
        shutdownScope ??= "chat"; const { update } = JSON.parse(event.data || "{}");
        stoppedByUpdate = Boolean(update); showShutdownProgress();
        if (update) void updateMenu?.comeBack(update, () => { stoppedByUpdate = false; shutdownCompleteWords(); }).catch(console.error); // T275; not back for long: it has ended
    });
    eventSource.addEventListener("shutdown-all-failed", (event) => {
        let logPath = ""; try { logPath = JSON.parse(event.data).logPath || ""; } catch { /* no details */ }
        shutdownScope = null; showScreen("talk-list-screen"); void refreshChats();
        alert(t("shutdown.allFailed", { path: logPath }));
    });
    eventSource.addEventListener("shutdown-complete", showShutdownComplete);
}

// v0.8.10.3.4: the menu closes with a click outside it or with Esc (dialogs opened from the menu do not close it).
// v0.8.15.155 (choosing a Character or USER in the menu must not close it): choosing
// in a pull-down of the menu (USER, Character) never closes it. The list of a pull-down can open outside the menu, and
// a browser may hand the click on its item to the page there; so a click closes the menu only when the press that began
// it was outside the menu too, and never while a pull-down of the menu has the focus.
const MENU_AREA = "#main-menu, #main-menu-toggle, #chat-menu-toggle, dialog"; // v0.8.19.110: the chat window's burger too
/**
 * v0.8.19.110 (the burger menu at the top left of the chat window too): one menu, moved under the button that is
 * pressed (the talk list's or the chat window's) before it opens; the chat window's button opens it as the talk list's does.
 */
const MENU_HOMES = { "main-menu-toggle": ".list-menu-wrap", "chat-menu-toggle": ".chat-menu-wrap" };
function placeMenuUnder(event) {
    const toggle = event.isTrusted && event.target instanceof Element ? event.target.closest("#main-menu-toggle, #chat-menu-toggle") : null;
    if (!toggle) return;
    const home = $(MENU_HOMES[toggle.id]), menu = $("#main-menu");
    if (menu.parentElement !== home) { menu.hidden = true; home.append(menu); }
}
document.addEventListener("click", placeMenuUnder, true);
$("#chat-menu-toggle").addEventListener("click", () => $("#main-menu-toggle").click());
let menuPressInside = false;
document.addEventListener("pointerdown", (event) => { menuPressInside = Boolean(event.target instanceof Element && event.target.closest(MENU_AREA)); }, true);
document.addEventListener("click", (event) => {
    const menu = $("#main-menu");
    if (menu.hidden || (event.target instanceof Element && event.target.closest(MENU_AREA))) return;
    if (menuPressInside || document.activeElement?.matches?.("#main-menu select")) return;
    closeMenu();
});
document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || $("#main-menu").hidden || document.querySelector("dialog[open]")) return;
    closeMenu(); $("#main-menu-toggle").focus();
});
$("#main-menu-toggle").addEventListener("click", () => { const menu = $("#main-menu"); menu.hidden = !menu.hidden; $("#main-menu-toggle").setAttribute("aria-expanded", String(!menu.hidden)); if (!menu.hidden) { placeMigration(); void request("/api/info").then((latest) => { if (info) info.migrationInSettings = latest.migrationInSettings === true; }).catch(() => undefined); } }); // v0.8.19.0: where the migration's button is (as known now; asked again for the next opening)
$("#back").addEventListener("click", () => { currentChat = null; void refreshPartnerReferences(); void refreshCyberizationBar(); void refreshForkConsentBar(); renderUserPickers(); showScreen("talk-list-screen"); window.dispatchEvent(new CustomEvent("yaori-current-chat-changed")); void refreshChats(); });
$("#new-chat-open").addEventListener("click", () => { if (newChatAllowed(currentChat, info?.activeUserId, Boolean(apiKeys?.inSetup()))) void createFollowUpChat(currentChat.folder?.key ?? null, currentChat.id); });
// v0.8.19.9 (the reorganization, its second step): the gear opens Settings, Heaven's Door's page (users, Characters and groups too).
$("#manage").addEventListener("click", () => { closeMenu(); openSettingsPage(); });
// v0.8.13.19: "+ Add" right of the menu's USER picker (a USER is set up first, then a Character).
$("#menu-add-user").addEventListener("click", () => { closeMenu(); openUserDialog(); });
// v0.8.13.20: "Edit" beside the menu's USER picker (the selected USER) and Character picker (the chosen Character).
$("#menu-edit-user").addEventListener("click", async () => {
    try {
        const config = await request("/api/admin/config"), users = config.users.users; // v0.8.15.19 (B18): always { users: [...] }
        const user = users.find((item) => item.id === $("#user-select").value);
        if (user) { closeMenu(); openUserDialog(user); }
    } catch (error) { console.error(error); }
});
$("#menu-character-select").addEventListener("change", renderCharacterPicker);
/**
 * v0.8.19.3 (the reorganization, second stage: one editor: Akane Chat opens the merged system as it opens Heaven's
 * Door, in a new tab): "Edit" is Heaven's Door's page of that Character (/?character=<instance id>&level=), started first when
 * it does not run (as the detailed "+ Add" opens /create/). The level follows Settings: simple from the menu and from the simple
 * Settings, detailed from the detailed Settings. The Character may be awake (it changes itself) or not (its files).
 */
// v0.8.19.127 (named Edit character). v0.8.19.128 (1A: every [Edit] and [+ Add] of the burger menu a popup
// over the chat page): Heaven's Door's page of the Character (?popup=1) in a frame over this page (until 0.8.19.127 a new tab:
// the Settings page with the editor over it)
// v0.8.19.130: as the Settings page's. v0.8.19.215: the AI model's [Detailed settings] too (menu=1, which hid it, is gone)
function openCharacterSettings(instanceId, level) {
    openHeavensDoorPopup("", `character=${encodeURIComponent(instanceId)}&level=${level}&popup=1`, t("characterEditor.character.editTitle"));
}
/** v0.8.19.128: a page of Heaven's Door over this page (popup-frame.js), Heaven's Door started first when it does not run */
// v0.8.19.130 (waiting for the server, with nothing shown, one is tempted to click again): the hourglass and Starting… until the
// form is shown (popup-frame.js); a failure to start takes it away and says so
function openHeavensDoorPopup(path, query, name) {
    showPopupWaiting(t("tools.waiting"));
    void services.open("heavensDoor", { path, query, name, show: popupStartMessage, quiet: true, into: (url) => openPopupFrame(url, afterHeavensDoorPopup) });
}
/** v0.8.19.130: a message of starting Heaven's Door for a popup: a failure ends the waiting */
function popupStartMessage(text, error = false) {
    if (error) hidePopupWaiting();
    manageMessage(text, error);
}
/** v0.8.19.128: after the popup: what went wrong, if anything, and the names and the groups read again */
function afterHeavensDoorPopup(answer) {
    if (answer.message) manageMessage(answer.message, answer.error === true);
    void refreshInfo().catch(() => undefined);
    void renderGroupPicker();
    void refreshChats().catch(() => undefined); // v0.8.19.130: a Character added from the menu is in the talk list
}
$("#menu-edit-character").addEventListener("click", () => {
    const id = $("#menu-character-select").value; if (!id) return;
    closeMenu(); openCharacterSettings(id, "detailed"); // v0.8.19.130: Cognition / Memory and Detailed settings too
});
// v0.8.19.107: the chosen Character's replies with several AI models side by side, in a page of its own (compare.html)
$("#menu-compare-character").addEventListener("click", () => {
    const id = $("#menu-character-select").value; if (!id) return;
    closeMenu(); openCompare(id);
});
/** v0.8.19.157 (tabs only for the chat, Settings and AI Model Activity): [Compare AI models] over this page, with the hourglass */
function openCompare(id) {
    openScreenFrame(`/compare.html?character=${encodeURIComponent(id)}&overlay=1`, null, { waiting: t("tools.waiting"), close: t("common.close") });
}
/**
 * v0.8.19.157 (D4C over the Settings page, with the hourglass): [Move API keys and Characters from another system] of the menu opens the
 * Settings page, which draws D4C over itself (settings/app.js). v0.8.19.214: the Settings page is over this page.
 */
function openMigrationInSettings() {
    closeMenu();
    openSettingsScreen("&migrate=1");
}
$("#menu-migrate").addEventListener("click", openMigrationInSettings);
for (const button of document.querySelectorAll("[data-close-dialog]")) button.addEventListener("click", () => document.getElementById(button.dataset.closeDialog)?.close());

async function switchActiveUser(event) {
    const select = event.target, previous = info?.activeUserId;
    for (const other of [$("#user-select"), $("#chat-user-select")]) other.disabled = true;
    try { await request("/api/active-user", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: select.value }) }); }
    catch (e) { if (previous) select.value = previous; alert(e.message); }
    finally { for (const other of [$("#user-select"), $("#chat-user-select")]) other.disabled = false; }
    await refreshInfo(); await refreshChats(); if (currentChat) await redrawCurrentChat();
    restoreHeldText(); // 0.9 (A551-02)
}
$("#user-select").addEventListener("change", switchActiveUser);
$("#chat-user-select").addEventListener("change", switchActiveUser);
// The language set on another screen (Settings: v0.8.19.111, the menu has no picker any more) is followed one change at a time.
let localeChange = Promise.resolve();
// v0.8.13.16: one language for every screen. A language chosen on another screen (saved here by that screen)
// applies when this tab comes back to the front. A chat's own conversation language (🌐) is not touched.
function followSharedLocale() {
    if (document.hidden) return;
    localeChange = localeChange.then(async () => {
        const previousSetting = localeSetting;
        const locale = await settingLocale(await request("/api/ui/locale")); // v0.8.19.15: "Auto" too
        if (!locale || (locale === currentLocale && localeSetting === previousSetting)) return;
        await loadLocale(locale); await refreshInfo(); renderTalkList(); apiKeys?.render();
        offerConcierges();
        window.dispatchEvent(new CustomEvent("yaori-schedule-reminders-updated"));
    }).catch(() => undefined);
}
window.addEventListener("focus", followSharedLocale);
document.addEventListener("visibilitychange", followSharedLocale);
// v0.8.18.0: the time zone is set in the chat's 🌐 (chat-time-zone.js); the times are shown again.
window.addEventListener("yaori-time-zone-changed", async () => { await refreshInfo(); await refreshChats(); if (currentChat) await redrawCurrentChat(); });

$("#attach").addEventListener("click", () => $("#attachment-input").click());
// v0.8.19.62 (a USER could attach a picture but not have an image model draw one): [🎨] opens the drawing dialog;
// [Draw] draws the prompt as written (POST /api/chats/{chatId}/draw), the picture is shown, [Attach] makes it the attachment.
let drawn = null, drawChatId = null;
/** v0.8.19.133: an image model of [Draw] with its price, as a column (the character editor's words). */
const drawChoice = (model) => [model.label, ...priceColumns(model.pricing, (key, values) => t(`characterEditor.${key}`, values))].join(COLUMN);
function drawStatus(text) { $("#draw-status").textContent = text; }
$("#draw-attach").addEventListener("click", async () => {
    if (!currentChat || currentChat.imagePartner) return;
    drawChatId = currentChat.id; drawn = null; $("#draw-preview").hidden = true; $("#draw-use").disabled = true; drawStatus("");
    const select = $("#draw-model"), keep = select.value; select.replaceChildren();
    $("#draw-dialog").showModal();
    void request("/api/ui/hints").then((answer) => drawHints(answer.show === true)).catch(() => drawHints(false)); // v0.8.19.70: [Show descriptions], shared (ui.showHints)
    try {
        const { imageModels } = await request(`/api/chats/${encodeURIComponent(drawChatId)}/draw`);
        drawModels = new Map((imageModels ?? []).map((model) => [model.id, model])); // v0.8.19.70
        for (const model of imageModels ?? []) { const option = document.createElement("option"); option.value = model.id; option.textContent = drawChoice(model); select.append(option); }
        alignModelChoices(select); // v0.8.19.133
        if ([...select.options].some((option) => option.value === keep)) select.value = keep;
        drawModelChosen();
        $("#draw-run").disabled = !select.options.length; if (!select.options.length) drawStatus(t("imageChat.noModels"));
    } catch (error) { $("#draw-run").disabled = true; drawStatus(t("imageChat.failed", { message: error.message })); }
    $("#draw-prompt").focus();
});
/**
 * v0.8.19.70 (the 🎨 dialog sets these, with [Show descriptions]): this picture's size (any image model),
 * and an image server's steps, CFG scale, seed and negative prompt; empty, the image model's own ([Detailed settings], shown as placeholders).
 */
let drawModels = new Map();
function drawHints(show) { $("#draw-dialog").classList.toggle("hints-off", !show); $("#draw-show-hints").checked = show; }
$("#draw-show-hints").addEventListener("change", () => { const show = $("#draw-show-hints").checked; drawHints(show); void request("/api/ui/hints", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ show }) }).catch(() => undefined); });
/** v0.8.22.65: the dialog's width and height fields, as every screen that sets a picture's size takes them (image-size.js). */
const drawSize = { width: $("#draw-width"), height: $("#draw-height") };
/** The image model chosen: its size in grey in the size fields, its note, and (an image server's) its drawing settings in grey. */
function drawModelChosen() {
    const model = drawModels.get($("#draw-model").value);
    drawSizeChosen(model);
    drawSettingsChosen(model);
}
/** v0.8.22.65 (out of drawModelChosen, by role): the model's size in grey, the largest side (v0.8.19.77: a local model's best size bounds the size, its pixels; each side up to 4096) and the note of the sizes it takes. */
function drawSizeChosen(model) {
    const size = model?.size ?? "1024x1024";
    showSizeDefault(drawSize, size);
    for (const side of [drawSize.width, drawSize.height]) side.max = model?.bestSize ? "4096" : "2048";
    $("#draw-size-note").textContent = drawSizeNote(model, size);
}
/** The note under the size fields: the model's best size, an OpenAI model's three sizes, or the range. */
function drawSizeNote(model, size) {
    const shown = size.replace("x", "×");
    if (model?.bestSize) return t("imageChat.sizeBestNote", { best: model.bestSize.replace("x", "×"), size: shown });
    if (model?.provider === "openai") return t("imageChat.sizeOpenaiNote", { sizes: OPENAI_IMAGE_SIZES.map((item) => item.replace("x", "×")).join(" / ") });
    return t("imageChat.sizeNote", { size: shown });
}
/** v0.8.19.70 (out of drawModelChosen, by role): an image server's drawing settings in grey (its own; shown for a local model only). */
function drawSettingsChosen(model) {
    const drawing = model?.drawing ?? {};
    $("#draw-local").hidden = model?.provider !== "local";
    $("#draw-steps").placeholder = drawing.steps === undefined ? t("imageChat.serverDefault") : String(drawing.steps);
    $("#draw-cfg").placeholder = drawing.cfgScale === undefined ? t("imageChat.serverDefault") : String(drawing.cfgScale);
    $("#draw-seed").placeholder = drawing.seed === undefined ? t("imageChat.random") : String(drawing.seed);
    $("#draw-negative").placeholder = drawing.negativePrompt ?? "";
}
$("#draw-model").addEventListener("change", drawModelChosen);
/** v0.8.19.151: [Draw]'s image model pull-down with the pictures (the model's, else its company's; a local one "local"). */
function drawModelCompany(id) { return companyOfEntry(drawModels.get(id)); } // v0.8.22.61: a router's, its own router's picture
followModelIcons($("#draw-model"), drawModelCompany);
/** v0.8.19.70: the dialog's own settings as sent ({ size?, drawing? }), or { error } naming what is wrong (the server checks them again). */
function drawOptions() {
    const model = drawModels.get($("#draw-model").value);
    const size = drawSizeOption(model);
    if (size.error || model?.provider !== "local") return size;
    const drawing = drawSettingsOption();
    return drawing.error ? drawing : { ...size, ...drawing };
}
/**
 * v0.8.22.65 (out of drawOptions, by role): the size typed ({} when both fields are empty: the model's own), checked as the
 * model takes it (image-size.js sizeProblem). A side typed alone takes the model's other side (the grey value): until
 * 0.8.22.64 it was an error while the other side showed its value in grey.
 */
function drawSizeOption(model) {
    const size = sizeOfFields(drawSize);
    if (!size) return {};
    const problem = sizeProblem(size, model);
    return problem ? { error: drawSizeError(problem, model) } : { size };
}
/** What is wrong with the size, said for the model (image-size.js sizeProblem's answer). */
function drawSizeError(problem, model) {
    if (problem === "best") return t("imageChat.needSizeBest", { best: model.bestSize.replace("x", "×") });
    if (problem === "openai") return t("imageChat.sizeOpenaiNote", { sizes: OPENAI_IMAGE_SIZES.map((item) => item.replace("x", "×")).join(" / ") });
    return t("imageChat.needSize");
}
/** v0.8.19.70 (out of drawOptions, by role): an image server's steps, CFG scale, seed and negative prompt typed ({ drawing } of those typed; {} none), or { error }. */
function drawSettingsOption() {
    const drawing = {};
    for (const [field, name, fits, message] of DRAW_NUMBERS) {
        const text = $(field).value.trim();
        if (!text) continue;
        if (!fits(Number(text))) return { error: t(message) };
        drawing[name] = Number(text);
    }
    const negative = $("#draw-negative").value.trim();
    if (negative) drawing.negativePrompt = negative;
    return Object.keys(drawing).length ? { drawing } : {};
}
/** The number fields of an image server's drawing: the field, the setting, the numbers it takes, the words when it does not. */
const DRAW_NUMBERS = [
    ["#draw-steps", "steps", (value) => Number.isInteger(value) && value >= 1 && value <= 150, "imageChat.needSteps"],
    ["#draw-cfg", "cfgScale", (value) => Number.isFinite(value) && value >= 0 && value <= 30, "imageChat.needCfgScale"],
    ["#draw-seed", "seed", (value) => Number.isSafeInteger(value) && value >= 0, "imageChat.needSeed"],
];
$("#draw-prompt").addEventListener("keydown", (event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); $("#draw-form").requestSubmit(); } });
$("#draw-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const prompt = $("#draw-prompt").value.trim(), imageModel = $("#draw-model").value;
    if (!prompt || !imageModel || !drawChatId) return;
    const options = drawOptions(); // v0.8.19.70
    if (options.error) { drawStatus(options.error); return; }
    $("#draw-run").disabled = true; $("#draw-use").disabled = true; drawStatus(t("imageChat.drawing"));
    try {
        const result = await request(`/api/chats/${encodeURIComponent(drawChatId)}/draw`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imageModel, prompt, ...options }) });
        if (!result.ok) throw new Error(result.message || "");
        drawn = result; $("#draw-preview-img").src = `data:image/png;base64,${result.png}`; $("#draw-preview-img").alt = prompt; $("#draw-preview").hidden = false;
        drawStatus(t("imageChat.made", { label: result.label, width: result.width, height: result.height, seconds: result.seconds })); $("#draw-use").disabled = false;
    } catch (error) { drawStatus(t("imageChat.failed", { message: error.message })); }
    finally { $("#draw-run").disabled = !$("#draw-model").options.length; }
});
$("#draw-use").addEventListener("click", () => {
    if (!drawn?.png || currentChat?.id !== drawChatId) return;
    const bytes = Uint8Array.from(atob(drawn.png), (char) => char.charCodeAt(0));
    const stamp = new Date().toISOString().replace(/[-:]/gu, "").replace("T", "-").slice(0, 15);
    selectAttachment(new File([bytes], `drawing-${stamp}.png`, { type: "image/png" }));
    $("#draw-dialog").close();
});
$("#attachment-input").addEventListener("change", (event) => selectAttachment(event.target.files?.[0] || null));
$("#attachment-remove").addEventListener("click", clearAttachment);
$("#composer").addEventListener("submit", async (event) => {
    event.preventDefault(); if (!currentChat || sending) return; const input = $("#input"), written = takeComposerText(input), text = written.trim();
    // 0.9 (T265): the field stays usable while the message is on its way (disabled, a phone closed its keyboard, and focus() afterwards
    // did not open it again). 0.9 (A53-01 of the GPT audit of 0.9.53): what is being sent leaves the field, so what is written meanwhile
    // is the next message and the end of the sending never cuts it
    const controls = [$("#send"), $("#attach"), $("#attachment-remove"), $("#chat-user-select")];
    sending = true; for (const control of controls) control.disabled = true;
    // v0.8.15.33: the chat is fixed when sending starts; switching chats while the file uploads does not change it.
    // 0.9 (A551-02 of the GPT audit of 0.9.55.1): and so are the USER and the place a text not sent goes back to
    const chatId = currentChat.id;
    const sender = { userId: info?.activeUserId, before: shownChat?.chatId === chatId ? shownChat.lastId : undefined, text };
    const key = composerKey(chatId, sender.userId);
    try {
        const attachment = pendingAttachment ? await uploadAttachment(pendingAttachment, chatId) : null;
        const correcting = corrections.current(); // v0.8.23.65 (T193): it keeps the attachments of the message it corrects
        const attachmentIds = [...keptAttachmentIds(correcting), ...(attachment ? [attachment.id] : [])];
        const notSent = await postedMessage(chatId, messageBody(text, attachmentIds, correcting), sender);
        if (notSent) throw notSent;
        clearAttachment(); corrections.cancel(); followLatestMessage = true;
        await refreshAfterSending();
    } catch (e) { restoreUnsentText(input, written, key); alert(e.message); } finally { sending = false; for (const control of controls) control.disabled = false; updateComposerState(); input.focus(); }
});
/**
 * 0.9 (A551-01 of the GPT audit of 0.9.55.1): null when the message is in the chat's record: the server answered the POST, or no
 * answer came (the connection failed) and the newest messages show it (the USER's same text after the last one drawn when sending
 * started). Otherwise the error: the server's refusal (nothing written), or that it is not known whether it was sent.
 */
async function postedMessage(chatId, body, sender) {
    try { await request(`/api/chats/${encodeURIComponent(chatId)}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); return null; }
    catch (error) {
        if (!(error instanceof TypeError)) return error; // the server answered
        return (await foundInRecord(chatId, sender)) ? null : new Error(t("chat.sendUnknown"));
    }
}
/** 0.9 (A551-01): whether the newest messages of the chat have the USER's text after `before` (false when that cannot be told). */
async function foundInRecord(chatId, { userId, before, text }) {
    if (before === undefined) return false;
    try {
        const messages = (await request(`/api/chats/${encodeURIComponent(chatId)}/messages?last=${PAGE_MESSAGES}`)).messages ?? [];
        const from = messages.findIndex((message) => message.id === before);
        return from >= 0 && messages.slice(from + 1).some((message) => message.userId === userId && String(message.content ?? "").trim() === text);
    } catch (error) { console.error(error); return false; }
}
/**
 * v0.8.15.89 (inefficiency finding 4 of the review of v0.8.15.74): the server announces the message (chat-updated) and that event
 * refreshes the list and the open chat; refreshing here as well did it twice. Only without an open event stream (none, or reconnecting)
 * is it done here. 0.9 (A551-01): the message is sent; a refresh that fails is not a message not sent (the next event draws it).
 */
async function refreshAfterSending() {
    if (eventSource?.readyState === EventSource.OPEN) return;
    try { await refreshCurrentChat(); await refreshChats(); } catch (error) { console.error(error); }
}
/** 0.9 (A53-01 of the GPT audit of 0.9.53): the text to send is taken out of the field when the sending starts. */
function takeComposerText(input) { const written = input.value; input.value = ""; resizeInput(); return written; }
/** 0.9 (A551-02): the chat and the USER a field's text belongs to; the field's own while that chat is on the screen, else null. */
const composerKey = (chatId, userId) => `${chatId} ${userId ?? ""}`;
function currentComposerKey() { return currentChat && $("#chat-screen").classList.contains("active") ? composerKey(currentChat.id, info?.activeUserId) : null; }
/** 0.9 (A551-02): texts not sent, kept for their chat and USER while another chat (or USER, or screen) is shown. */
const heldUnsent = new Map();
/**
 * 0.9 (A53-01): a message that was not sent comes back to the field to be sent again: alone when the field is empty, otherwise before
 * what was written meanwhile (kept too). Not while a conversion is open (it would be broken): when it ends. 0.9 (A551-02): only into
 * the field of the chat and USER it was sent from (`key`, looked at when it comes back); otherwise kept until that chat is shown.
 */
function restoreUnsentText(input, written, key) {
    if (!written.trim()) return;
    if (composingInput) { input.addEventListener("compositionend", () => setTimeout(() => restoreUnsentText(input, written, key)), { once: true }); return; }
    if (currentComposerKey() !== key) { heldUnsent.set(key, heldUnsent.has(key) ? `${heldUnsent.get(key)}\n${written}` : written); return; }
    input.value = input.value.trim() ? `${written}\n${input.value}` : written; resizeInput(); updateSendButtonLabel();
}
/** 0.9 (A551-02): a chat shown (opened, or its USER changed): a text of its own not sent comes back to the field. */
function restoreHeldText() {
    const key = currentComposerKey(), text = key === null ? undefined : heldUnsent.get(key);
    if (text === undefined) return;
    heldUnsent.delete(key); restoreUnsentText($("#input"), text, key);
}
let composingInput = false;
$("#input").addEventListener("compositionstart", () => { composingInput = true; });
$("#input").addEventListener("compositionend", () => { composingInput = false; });
$("#input").addEventListener("input", () => { resizeInput(); updateSendButtonLabel(); });
$("#input").addEventListener("keydown", (event) => {
    if (sendsOnEnter(event)) { event.preventDefault(); $("#composer").requestSubmit(); } // 0.9 (T265): not the Enter that ends a conversion
});


// v0.8.10.3.6: the power button offers "everything" (default; the Launcher stops it all, Akane Chat does not stop
// Characters itself) and "Akane Chat only".
// T158: `shutdownScope` is set from the accepted request (or the server's word) on; `shutdownDone` once it has quit.
let shutdownScope = null, shutdownDone = false, shutdownWatched = false;
/** T275 (a tab stayed on "ended" after the update that had started Yaori again): an update stops Akane Chat: the page says so, and is loaded again when Yaori is back (update-menu.js comeBack). */
let stoppedByUpdate = false, updateMenu = null;
/**
 * T158 (the power icon of the Settings page: the quitting was shown on this page, under the Settings page drawn over it): what is drawn
 * over this page (a screen, a popup, the hourglass, a dialog) goes away, so the quitting is what is seen wherever on this page the
 * power button was pressed. Only when it is pressed here: quitting asked in another tab or device takes no form being edited
 * here away (the quitting is seen once that is closed). The update's dialog stays: on a phone it follows the update that stops Akane Chat.
 */
const COVERS = "dialog[open]:not(#update-dialog)";
const pageCovered = () => Boolean(document.querySelector(`${COVERS}, .popup-frame`));
function uncoverPage() {
    if (!$("#main-menu").hidden) closeMenu(); // over a screen, it goes back to this page before the screen is taken away
    closePopupFrame(); hidePopupWaiting();
    for (const dialog of document.querySelectorAll(COVERS)) dialog.close();
}
function showShutdownProgress() {
    showScreen("shutdown-screen");
    if (stoppedByUpdate) sayUpdating();
    else {
        $("#shutdown-screen-title").textContent = t(shutdownScope === "all" ? "shutdown.screenAllProgressTitle" : "shutdown.screenProgressTitle");
        $("#shutdown-screen-message").textContent = t(shutdownScope === "all" ? "shutdown.screenAllProgressMessage" : "shutdown.screenProgressMessage");
    }
    void watchShutdown();
}
function sayUpdating() { $("#shutdown-screen-title").textContent = t("update.title"); $("#shutdown-screen-message").textContent = t("update.onThePc"); }
function shutdownCompleteWords() {
    showScreen("shutdown-screen");
    if (stoppedByUpdate) { sayUpdating(); return; }
    $("#shutdown-screen-title").textContent = t(shutdownScope === "all" ? "shutdown.screenAllCompleteTitle" : "shutdown.screenCompleteTitle");
    $("#shutdown-screen-message").textContent = t("shutdown.screenCompleteMessage");
}
function showShutdownComplete() {
    if (shutdownDone) return;
    shutdownDone = true;
    shutdownCompleteWords();
    eventSource?.close(); eventSource = null;
    if (shutdownScope === "all") services?.closeOpenedTabs(); // v0.8.13.33
    if (!stoppedByUpdate) try { window.close(); } catch { /* normal browser tabs may refuse script-initiated close */ }
    setTimeout(() => { if (shutdownDone) shutdownCompleteWords(); }, 120);
}
/**
 * T158: the event stream may be away when Akane Chat quits (a network gap, a phone that slept): while the quitting is shown, Akane Chat
 * is asked every two seconds, and no answer twice in a row means it has quit (once may be the network).
 */
async function watchShutdown() {
    if (shutdownWatched) return;
    shutdownWatched = true;
    for (let silent = 0; shutdownScope && !shutdownDone && silent < 2;) {
        await new Promise((resolve) => { setTimeout(resolve, 2000); });
        silent = await fetch("/api/info", { cache: "no-store" }).then(() => 0, () => silent + 1);
        if (silent === 2 && shutdownScope) showShutdownComplete();
    }
    shutdownWatched = false;
}
$("#shutdown-open").addEventListener("click", () => {
    // T158: it is quitting, or has quit under what is drawn over this page: that is shown, not the dialog again
    if (shutdownScope && (!shutdownDone || pageCovered())) { uncoverPage(); return; }
    closeMenu(); $("#shutdown-dialog-message").hidden = true; for (const button of $("#shutdown-dialog").querySelectorAll("button")) button.disabled = false; $("#shutdown-dialog").showModal();
});
$("#shutdown-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const scope = event.submitter?.value === "chat" ? "chat" : "all";
    const buttons = [...$("#shutdown-dialog").querySelectorAll("button")]; for (const button of buttons) button.disabled = true;
    try {
        await request(scope === "all" ? "/api/admin/shutdown-all" : "/api/admin/shutdown", { method: "POST" });
        shutdownScope = scope; shutdownDone = false; uncoverPage(); showShutdownProgress();
        connectEvents(); // T158: a page left open after an earlier quit had let its stream go
    } catch (e) {
        const message = $("#shutdown-dialog-message"); message.textContent = e.message; message.hidden = false;
        for (const button of buttons) button.disabled = false;
    }
});
window.addEventListener("beforeunload", () => eventSource?.close());

async function init() {
    // v0.8.15.118: before the pickers are first filled (each follows its select from then on).
    installIconSelect($("#user-select"), userPickerIcon);
    installIconSelect($("#menu-character-select"), characterPickerIcon);
    // v0.8.15.119: the USER pull-down at the top right of the chat screen too.
    installIconSelect($("#chat-user-select"), userPickerIcon, "chat-user-picker");
    installIconSelect($("#menu-group-select"), groupPickerIcon); // v0.8.19.111
    const firstInfo = await request("/api/info"); await loadLocale(await settingLocale(await request("/api/ui/locale").catch(() => ({ locale: firstInfo.locale || "en" })))); startWait.begin(t("tools.waiting")); await refreshInfo(firstInfo); await refreshChats(); connectEvents();
    void renderGroupPicker(); // v0.8.19.111
    partnerIcon = installPartnerIcon({ t, chat: chatNow }); onUserIconsChange(redrawUserIcons); void loadUserIcons(); syncPartnerIcon(); // v0.8.19.121
    // v0.8.13.24: "Show descriptions" is a screen setting of Akane Chat (ui.showHints); a dialog only gets these two calls.
    const showHints = { get: async () => (await request("/api/ui/hints")).show === true,
        set: async (show) => (await request("/api/ui/hints", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ show }) })).show === true };
    // v0.8.18.5: [API keys / local LLM settings]'s "Local LLM" opens the window of servers/local as a dialog (local-servers.js).
    const localServers = installLocalServers({ t, request, showHints, onDone: () => { void apiKeys?.refresh(); void freeLimit.added(); window.dispatchEvent(new CustomEvent("yaori-default-model-details-saved")); },
        onApiKeys: () => freeLimit.onward(() => openSettingsScreen("&setup=1")) }); // T305: a device that cannot run a local AI: Heaven's Door's API key field (setup=1 puts the cursor there)
    openLocalAi = () => { void localServers.open(); };
    document.querySelector("#local-servers-dialog").addEventListener("close", () => freeLimit.localEnded()); // T346 (nothing goes on being set up once it is closed)
    apiKeys = installApiKeys({ t, locale: () => currentLocale, openLocalServers: () => { void localServers.open(); } });
    updateMenu = installUpdateMenu({ t, request, refusalText, closeMenu, locale: () => currentLocale }); // v0.8.19.225: the update icon of the menu
    window.addEventListener("yaori-default-model-details-saved", () => { void apiKeys?.refresh(); }); // v0.8.15.156
    llmPane = installLlmPane();
    installHomeScreenHint(); // T315
    services = installServices({ t, pane: llmPane });
    // v0.8.19.6 (until an API key or a local LLM is set, and again when all are removed, the simple Settings is shown
    // at the start): this tab goes to Heaven's Door's Settings page (simple); when Heaven's Door cannot be started, the menu's
    // first-run state of before (api-keys.js) is the way in.
    // T317: an icon of the first-start page asked for its dialog: that dialog first
    if (menuAsked) openAskedMenuDialog(menuAsked);
    firstChat = installFirstChat({ t, messages: $("#messages"), questions: $("#first-chat-questions"), wait: startWait, offer: guidesOffered, chats: () => chats, chat: () => currentChat, fromStart: () => shownChat?.from === 0,
        send: (text) => { $("#input").value = text; $("#composer").requestSubmit(); } }); // T346
    if (firstChatWanted) void firstChat.open();
    void firstRunIfNothingSet().catch(console.error).then(() => { if (firstChat.waiting()) return; if (!firstRunOpening) startWait.end(); offerConcierges(); }); // T346: the page is ready
    void services.restorePane();
    void services.refresh();
    // v0.8.19.130 (the menu's [+ Add] has Cognition / Memory and Detailed settings too): Heaven's Door's form that adds a Character over the
    // chat page (until 0.8.19.129 this page's dialog). v0.8.20.10: the AI model's [Detailed settings] too, as the Settings page's (menu=1, which hid it, is gone)
    $("#menu-add-character").addEventListener("click", () => { closeMenu(); openHeavensDoorPopup("create/", "popup=1", t("tools.addCharacter")); });
    // v0.8.19.0: no "+ Revive" (v0.8.18.0's list of the BANned Characters, character-revival.js): [Wake up] of a BANned
    // Character in Heaven's Door asks and brings it back.
    placeMigration();
    cognitionHover = installCognitionHover({ root: $("#messages"), t, isActive: () => $("#chat-screen").classList.contains("active") });
    installSideChat({ root: $("#messages"), sheet: $("#side-chat"), t, request, chatNow: () => currentChat, chatsNow: () => chats, // v0.8.19.237
        activeUserId: () => info?.activeUserId, unreadOf: individualUnread, markRead: markChatSpeechRead, openFullChat: (id) => void openChat(id), sayFailure, cognition: cognitionHover });
    installConversationLanguage({ getChat: () => currentChat, t, getLocale: () => currentLocale }); installChatTimeZone({ getChat: () => currentChat, t }); installChatSchedule({ getChat: () => currentChat, t, getLocale: () => currentLocale }); installScheduleReminders({ getChat: () => currentChat, t }); installChatLorebook({ getChat: () => currentChat, t });
}
void init().catch((error) => { startWait.end(); console.error(error); $("#split-status").textContent = String(error?.message || error); });

/**
 * T317: the first-start Settings page in this tab (not over it) has the two icons too: it comes back here with ?menuIcon=update|shutdown,
 * taken out of the address at once (the update's page comes back to this address). That icon's dialog opens instead of the first-start
 * page; closed without quitting or updating, the first-start page opens again while nothing is set. Anything else is not done.
 */
const MENU_DIALOGS = { update: "#update-dialog", shutdown: "#shutdown-dialog" };
function menuAskedOnOpen() {
    const url = new URL(window.location.href), action = url.searchParams.get("menuIcon");
    if (action === null) return null;
    url.searchParams.delete("menuIcon"); window.history.replaceState(window.history.state, "", url.href);
    return Object.hasOwn(SCREEN_MENU_ACTIONS, action) ? action : null;
}
const menuAsked = menuAskedOnOpen();
let menuDialogFromFirstRun = false, firstChat = null;
const firstChatWanted = firstChatAsked(); // T346: back from the first screen
function openAskedMenuDialog(action) {
    menuDialogFromFirstRun = true;
    $(MENU_DIALOGS[action]).addEventListener("close", () => {
        menuDialogFromFirstRun = false;
        if (!shutdownScope) void firstRunIfNothingSet();
    }, { once: true });
    $(SCREEN_MENU_ACTIONS[action]).click();
}
/** T275: Settings opened in the app on an iPhone or iPad says so (?app=1): its [Start] of AI Model Activity shows it in the chat page. */
const APP_QUERY = "&app=1";
/**
 * v0.8.19.6: the simple Settings (Heaven's Door's /settings/) in this tab (T275: over the chat in the app on an iPhone or iPad), while no API key and no local LLM is set; its
 * [Chats] comes back here. When Heaven's Door does not start, the menu's first-run state (api-keys.js checkSetup).
 */
let firstRunOpening = false;
/**
 * T317 (R13: one place for the four callers): the key status read again, and the first-start page opened while nothing is set.
 * T346: a key or a local AI of IC-Source alone says that something is set: the Characters' answers, late right after a start, are
 * waited for only without one (the menu's rows get them when they come: refresh).
 */
async function firstRunIfNothingSet() {
    const all = apiKeys?.refresh();
    if (await apiKeys?.setInSource()) return;
    if (needsApiKeySetup(await all)) await openFirstRunSettings();
}
async function openFirstRunSettings() {
    if (firstRunOpening || menuDialogFromFirstRun) return; // T317: not over a dialog the first-start page asked for
    firstRunOpening = true; startWait.begin(t("tools.waiting")); // T346: until the page is left
    let failed = false;
    // T275: the app on an iPhone or iPad cannot come back from another page (no Back of Safari): there Settings is drawn over the chat
    const over = isAppWindow();
    try {
        await services.open("heavensDoor", { name: "Heaven's Door", path: "settings/", query: `level=detailed&setup=1${over ? `&overlay=1${APP_QUERY}` : ""}`, quiet: true,
            into: over ? (url) => { startWait.end(); openScreenFrame(url, afterFirstRunScreen, { waiting: t("tools.waiting"), close: t("common.close") }); } : (url) => { window.location.replace(url); },
            show: (text, error) => { if (error) failed = true; } });
    } catch { failed = true; }
    if (failed) { firstRunOpening = false; startWait.end(); await apiKeys.checkSetup(); }
}
/** T275: the first Settings drawn over the chat was closed: what it changed is read again, and it opens again while nothing is set (as the page coming back did). */
function afterFirstRunScreen(answer) {
    afterSettingsScreen(answer);
    firstRunOpening = false;
    void firstRunIfNothingSet().then(() => { if (!firstRunOpening) void firstChat?.open(); }); // T346: something was set
}
/** v0.8.19.6: Settings (API keys, AI models, UI language, the migration, recent errors) is Heaven's Door's page. */
function openSettingsPage() {
    manageMessage("");
    openSettingsScreen(""); // v0.8.19.111: Settings is always detailed
}
/**
 * v0.8.19.111: Heaven's Door's Settings page (detailed: it has no simple form any more), with what it opens first (`extra`).
 * v0.8.19.214 (a tab of its own only for AI Model Activity; Settings and the rest over the chat): the Settings page is drawn over
 * this page (popup-frame.js openScreenFrame, ?overlay=1), with the hourglass while Heaven's Door starts; its [Chats] takes it away.
 */
function openSettingsScreen(extra) {
    freeLimit.ended(); // T346: opened from elsewhere, or anew
    showPopupWaiting(t("tools.waiting"));
    void services.open("heavensDoor", { name: t("manage.settingsPageTitle"), path: "settings/", query: `level=detailed&overlay=1${isAppWindow() ? APP_QUERY : ""}${extra}`, show: popupStartMessage, quiet: true,
        into: (url) => openScreenFrame(url, afterSettingsScreen, { waiting: t("tools.waiting"), close: t("common.close") }) });
}
/** v0.8.19.214: after the Settings page: what it changed is read again here (the UI language, API keys, Characters, groups, the screens' lamps). */
function afterSettingsScreen(answer) {
    afterHeavensDoorPopup(answer);
    llmPane?.settingsClosed(); // T209 (A92-10): the pane open beside the chat shows the taste chosen meanwhile
    followSharedLocale();
    void services.refresh();
    void freeLimit.added(); freeLimit.ended(); // T346: what is added later is not for the limit
}
/**
 * v0.8.19.111 ([Group chats] after the Characters in the menu, [Edit] and [+ Add], a pull-down with icons as the USER's
 * and the Character's): the groups of Akane Chat's config, each shown with its first two Characters (one: its own picture), as
 * the talk list shows them. They are edited and added on Heaven's Door's Settings page (?group=<id>, ?group=new), as before.
 */
let menuGroups = [];
function characterNameOf(instanceId) { return info?.independentCharacters?.instances?.find((item) => item.instanceId === instanceId)?.characterName || instanceId; }
function groupPickerIcon(option) {
    const members = menuGroups.find((group) => group.id === option.value)?.members ?? [];
    if (members.length < 2) return members[0] ? createCharacterAvatar(members[0], characterNameOf(members[0])) : null;
    const icon = document.createElement("div"); icon.className = "picker-avatar-group";
    for (const instanceId of members.slice(0, 2)) icon.append(createCharacterAvatar(instanceId, characterNameOf(instanceId)));
    return icon;
}
function fillGroupPicker() {
    const select = $("#menu-group-select"), previous = select.value;
    const options = menuGroups.map((group) => { const option = document.createElement("option"); option.value = group.id; option.textContent = group.title || group.id; return option; });
    if (!options.length) { const none = document.createElement("option"); none.value = ""; none.textContent = t("menu.noGroups"); options.push(none); }
    select.replaceChildren(...options);
    if (menuGroups.some((group) => group.id === previous)) select.value = previous;
    followGroupChoice();
}
async function renderGroupPicker() {
    try { menuGroups = (await request("/api/admin/config")).groups ?? []; } catch { return; }
    fillGroupPicker();
}
// v0.8.19.124 (the menu is the simple settings; its [+ Add] and [Edit] are the simple ones): the group's dialog alone
// (Heaven's Door's Settings page with ?single=1 shows nothing else), not the detailed Settings page as 0.8.19.111 to 123 opened.
// v0.8.19.128 (1A): in a frame over this page (&popup=1), not a new tab
function openGroupSettings(group) {
    openHeavensDoorPopup("settings/", `group=${encodeURIComponent(group)}&single=1&popup=1`, t("manage.settingsPageTitle"));
}
function followGroupChoice() { $("#menu-edit-group").disabled = !$("#menu-group-select").value; }
function editMenuGroup() { const id = $("#menu-group-select").value; if (!id) return; closeMenu(); openGroupSettings(id); }
function addMenuGroup() { closeMenu(); openGroupSettings("new"); }
/** the groups again whenever the menu opens (a group chat may have been made or changed in Settings meanwhile) */
function groupsOnMenuOpen() { if (!$("#main-menu").hidden) void renderGroupPicker(); }
$("#menu-group-select").addEventListener("change", followGroupChoice);
$("#menu-edit-group").addEventListener("click", editMenuGroup);
$("#menu-add-group").addEventListener("click", addMenuGroup);
$("#main-menu-toggle").addEventListener("click", groupsOnMenuOpen);
$("#open-settings")?.addEventListener("click", openSettingsPage);

// v0.8.15.170: a picture at full size (Escape or a click closes it).
// v0.8.19.8: with what was asked of the image model when it made the picture (its PNG notes, png-notes.js): the prompt
// to select and copy, a prompt the model rewrote, the rest of the request; under the picture on a portrait screen, beside it on a
// landscape one (style.css). `bytes`: the picture's bytes when they are at hand (a drawing of the former image-chat.js); else they are read.
let imageDialogTurn = 0;
function openImage(src, name, bytes = null) {
    const dialog = $("#image-dialog"); const img = $("#image-dialog-img");
    img.src = src; img.alt = name; $("#image-dialog-name").textContent = name;
    const panel = $("#image-dialog-prompt"); panel.hidden = true; dialog.classList.remove("with-prompt"); $("#image-prompt-status").textContent = "";
    const turn = ++imageDialogTurn;
    dialog.showModal();
    void (async () => {
        try {
            // v0.8.19.11 (a Character's picture showed no prompt): img.src is the absolute URL; what counts is that it is
            // this page's own attachment (its path), not how it is written
            const at = new URL(src, location.href);
            const own = at.origin === location.origin && at.pathname.startsWith("/api/attachments/");
            const data = bytes ?? (own ? new Uint8Array(await (await fetch(at.pathname)).arrayBuffer()) : null);
            if (!data) return;
            const asked = imageRequestOf(await pngNotes(data));
            if (!asked || turn !== imageDialogTurn) return;
            $("#image-prompt-text").value = asked.prompt;
            $("#image-prompt-edited").hidden = !asked.edited;
            const { revisedPrompt, serverParameters, fields, label, model, provider } = asked.request;
            $("#image-prompt-revised-block").hidden = !revisedPrompt;
            $("#image-prompt-revised").value = revisedPrompt || "";
            $("#image-prompt-details").textContent = JSON.stringify({ label, provider, model, ...(fields ?? {}), ...(serverParameters ? { server: serverParameters } : {}) }, null, 2);
            panel.hidden = false; dialog.classList.add("with-prompt");
        } catch { /* the picture is shown without it */ }
    })();
}
installImageDialog($("#image-dialog"));
$("#image-prompt-copy")?.addEventListener("click", async () => {
    const text = $("#image-prompt-text").value;
    try { await navigator.clipboard.writeText(text); }
    catch { $("#image-prompt-text").select(); document.execCommand?.("copy"); }
    $("#image-prompt-status").textContent = t("imageChat.copied");
});
// v0.8.19.23 (a reference image stays until [×]): an image partner chat's reference images, above the composer.
// A picture attached to a message, or one marked [Use as reference], is kept for the chat until its [×] takes it away.
let partnerReferencesTurn = 0;
async function refreshPartnerReferences() {
    const bar = $("#partner-references"), list = $("#partner-reference-list"), chat = currentChat;
    if (!bar || !list) return;
    if (!chat?.imagePartner) { bar.hidden = true; list.replaceChildren(); return; }
    const turn = ++partnerReferencesTurn;
    const data = await request(`/api/chats/${encodeURIComponent(chat.id)}/image-references`).catch(() => ({ references: [] }));
    if (turn !== partnerReferencesTurn || currentChat?.id !== chat.id) return;
    const references = Array.isArray(data?.references) ? data.references : [];
    list.replaceChildren(...references.map((item) => {
        const box = document.createElement("div"); box.className = "image-chat-reference";
        const img = document.createElement("img"); img.src = `/api/attachments/${encodeURIComponent(item.id)}`; img.alt = item.name; img.title = item.name;
        img.addEventListener("click", () => openImage(img.src, item.name));
        const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "×"; remove.title = t("imageChat.removeReference"); remove.setAttribute("aria-label", t("imageChat.removeReference"));
        remove.addEventListener("click", () => { void changePartnerReference(chat.id, item.id, "DELETE"); });
        box.append(img, remove); return box;
    }));
    bar.hidden = references.length === 0;
}
async function changePartnerReference(chatId, attachmentId, method) {
    const path = method === "DELETE" ? `/api/chats/${encodeURIComponent(chatId)}/image-references/${encodeURIComponent(attachmentId)}` : `/api/chats/${encodeURIComponent(chatId)}/image-references`;
    try { await request(path, { method, ...(method === "POST" ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ attachmentId }) } : {}) }); }
    catch (e) { alert(e.message); }
    await refreshPartnerReferences();
}
