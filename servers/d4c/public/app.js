import { createI18n, formatLocale } from "./i18n-core.js";
import { createServerWatch } from "./server-watch.js";
import { keyRefusalParams } from "./key-refusal.js"; // v0.8.22.75: a key Akane Chat refused

// D4C: migration from SillyTavern. (1) scan the SillyTavern folder (read only) → (2) preview with the choices →
// (3) commit; the progress is polled from the job. Key values never reach this page.
const $ = (selector) => document.querySelector(selector);
const i18n = createI18n();
/**
 * v0.8.19.157 (tabs only for the chat, Settings and AI Model Activity; D4C over the Settings page, with the hourglass):
 * ?overlay=1 — this page is drawn over the Settings page (popup-frame.js openScreenFrame): it says { shown } once drawn, and once its
 * × has quit D4C it says { closed } (until 0.8.19.156 a tab, which then closed).
 */
const OVERLAY = new URLSearchParams(location.search).get("overlay") === "1" && window.parent !== window;
function tellOverlayHost(answer) { window.parent.postMessage({ yaoriPopup: answer }, "*"); }
function followOverlayHost() { if (OVERLAY) tellOverlayHost({ shown: true }); }
function leaveScreen() {
    if (OVERLAY) { tellOverlayHost({ closed: true }); return; }
    try { window.close(); } catch { /* a tab the user opened may refuse script-initiated close */ }
}
// v0.8.15.133: the source (SillyTavern, or RisuAI as an alpha). With RisuAI, a text that names the source is taken from
// "risuai.<key>" when that exists; every other text is the same.
let sourceKind = "sillytavern";
const t = (key, values) => {
    if (sourceKind === "risuai") { const own = i18n.t(`risuai.${key}`, values); if (own !== `risuai.${key}`) return own; }
    return i18n.t(key, values);
};
function setSourceKind(kind) {
    sourceKind = kind === "risuai" ? "risuai" : "sillytavern";
    for (const input of document.querySelectorAll('input[name="source-kind"]')) input.checked = input.value === sourceKind;
    document.querySelector("#left-out-notice").hidden = sourceKind !== "sillytavern"; // v0.8.22.71: a SillyTavern matter
    applyStaticTranslations();
}
let currentLocale = "en";
let info = null;
let plan = null;
let job = null;
let polling = null;
// v0.8.13.22: "unspecified" (Not set) first; it is the default when the card has no type.
const TYPES = ["unspecified", "female", "male", "diverse", "ai", "prosthetic", "synthetic"];
const SEXES = ["", "female", "male", "diverse"];
// v0.8.13.52: the server is watched (server-watch.js). After a restart the page is loaded again unless a preview with
// the user's choices is open (it would be lost); the job's progress is asked again either way.
const watch = createServerWatch({ serviceId: "d4c", t, appName: () => t("app.name"), setMessage: (text, error) => showMessage(text, error),
    canReload: () => !plan, onRestarted: () => refreshJob() });

function applyStaticTranslations() {
    for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
    // v0.8.13.16: shown by what it does ("Add character" and so on), not by its internal name.
    document.title = t("app.name");
    for (const el of document.querySelectorAll("[data-i18n-placeholder]")) el.setAttribute("placeholder", t(el.dataset.i18nPlaceholder));
    for (const el of document.querySelectorAll("[data-i18n-title]")) el.setAttribute("title", t(el.dataset.i18nTitle));
    for (const el of document.querySelectorAll("[data-i18n-aria-label]")) el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel));
}
/** v0.8.19.15: the language of the setting ("Auto": the browser's; another one than the server's is sent). The UI language is
 *  chosen only in Heaven's Door's Settings ("UI settings" at the bottom); this page shows the language chosen there. */
async function settingLocale(state) {
    return i18n.uiLocaleOfSetting(state, (code) => apiJson("/api/ui/locale/auto", { method: "PUT", body: JSON.stringify({ locale: code }) }));
}
async function loadTranslations(locale) {
    const choices = plan ? collectSelections() : null;
    currentLocale = await i18n.load(locale); applyStaticTranslations();
    if (plan) renderPlan(choices);
    renderJob();
}
async function apiJson(url, options = {}) {
    const response = await fetch(url, { ...options, headers: { "content-type": "application/json", ...(options.headers ?? {}) } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(body.error || `HTTP ${response.status}`); error.problems = body.problems ?? []; throw error; }
    return body;
}
const PROBLEM_PARAMS = { apiKeyRefused: (params) => keyRefusalParams(t, params) }; // v0.8.22.75: in the reader's language
const problemText = (problem) => {
    const params = problem.params ?? {};
    const key = `problems.${problem.code}`, text = t(key, PROBLEM_PARAMS[problem.code]?.(params) ?? params);
    return text === key ? null : text;
};
function errorText(error) { const known = (error.problems ?? []).map(problemText).filter(Boolean); return known.length ? known.join("\n") : error.message; }
function showMessage(text, error = false) { const box = $("#message"); box.textContent = text; box.hidden = !text; box.classList.toggle("error", error); }
const el = (tag, props = {}, ...children) => { const node = document.createElement(tag); Object.assign(node, props); node.append(...children.filter((c) => c !== null && c !== undefined)); return node; };
const option = (value, text, selected) => el("option", { value, textContent: text, selected });
const badge = (text, kind = "") => el("span", { className: `badge ${kind}`, textContent: text });

// ---- preview ------------------------------------------------------------------------------------------------------
/** v0.8.23.55 (R24, T54: the row of a Character, 22, by its parts): a Character's row of the preview, with what it chose before. */
function characterRow(item, choice) {
    const row = el("tr", { className: item.migrated ? "migrated" : "" }); row.dataset.key = item.key;
    const include = el("input", { type: "checkbox", checked: item.migrated ? true : choice.include ?? true, disabled: Boolean(item.migrated), className: "include" });
    include.setAttribute("aria-label", t("preview.include"));
    const target = characterTarget(item, choice);
    const targetNote = el("div", { className: "note small target-note" });
    // v0.8.15.156 (a Character Card that alone does not fit the LLM gets a warning with the recommended size when D4C migrates it, worded as the limit for this AI model): the card against the AI model it will be used with (a new Character's, or the Character whose
    // texts it replaces), from Akane Chat (card-budget.ts); nothing when it keeps the Yaori card or cannot be told.
    const budgetNote = el("div", { className: "note small card-budget", hidden: true });
    const refreshBudget = cardBudgetRefresher(item, include, target, budgetNote);
    const id = el("input", { value: choice.id ?? item.id, className: "char-id", maxLength: 64, disabled: Boolean(item.migrated), spellcheck: false });
    id.setAttribute("aria-label", t("common.id"));
    const { birth, birthCell, type } = characterBirthAndType(item, choice);
    const chats = item.chat ? t("preview.chatCount", { files: item.chat.files, messages: item.chat.messages }) : t("preview.noChats");
    row.append(el("td", {}, include), characterNameCell(item), el("td", {}, target, targetNote, budgetNote), el("td", { className: "char-id-cell", hidden: true }, id), birthCell, el("td", {}, type, ...(item.migrated ? [el("span", { className: "note", textContent: "—" })] : [])), el("td", { className: "note", textContent: chats }));
    const sync = characterRowSync(item, { row, include, target, targetNote, inputs: [id, birth, type], birthCell, refreshBudget });
    target.addEventListener("change", () => { sync(); updateChatAvailability(); });
    include.addEventListener("change", () => { sync(); updateChatAvailability(); });
    sync();
    return row;
}

/** v0.8.23.55 (R24, T54): the name of the Yaori Character with this ID (else the SillyTavern Character's own). */
function yaoriCharacterName(item, id) { return plan.existingCharacters.find((c) => c.id === id)?.name ?? item.name; }

/** v0.8.23.55 (R24, T54): the name cell of a Character's row, with its badges. */
function characterNameCell(item) {
    const nameCell = el("td", {}, el("div", { className: "name", textContent: item.name }), el("div", { className: "note small", textContent: item.fileName }));
    // v0.8.13.22: Character IDs are not shown (the badges name the Yaori Character instead).
    if (item.migrated) nameCell.append(badge(t("preview.migrated", { name: yaoriCharacterName(item, item.migrated) }), "ok"));
    if (item.nameCollision.length) nameCell.append(badge(t("preview.nameCollision"), "warn"));
    // The producer (its individual chat is theirs); follows the persona choices below. Read only.
    if (!item.migrated) nameCell.append(el("div", { className: "note small producer-note" }));
    return nameCell;
}

/** v0.8.23.55 (R24, T54): where a Character goes: a new Character, or merged into an existing Yaori Character (keeping its card, or taking the SillyTavern card). */
function characterTarget(item, choice) {
    const mergeDefault = item.pendingMerge ? `st:${item.pendingMerge.id}` : item.existingMatch ? `yaori:${item.existingMatch}` : "new";
    const chosenTarget = choice.mode === "merge" && choice.existingId ? `${choice.card === "sillytavern" ? "st" : "yaori"}:${choice.existingId}` : choice.mode === "new" ? "new" : mergeDefault;
    const target = el("select", { className: "char-target", disabled: Boolean(item.migrated) }, option("new", t("preview.newCharacter"), chosenTarget === "new"),
        ...plan.existingCharacters.flatMap((existing) => [
            option(`yaori:${existing.id}`, t("preview.mergeYaoriCard", { name: existing.name }), chosenTarget === `yaori:${existing.id}`),
            option(`st:${existing.id}`, t("preview.mergeSillyTavernCard", { name: existing.name }), chosenTarget === `st:${existing.id}`),
        ]));
    target.setAttribute("aria-label", t("preview.yaoriCharacter"));
    if (item.migrated) target.replaceChildren(option(item.migrated, t("preview.migrated", { name: yaoriCharacterName(item, item.migrated) }), true));
    return target;
}

/** v0.8.23.55 (R24, T54): what asks Akane Chat again whether the card fits the AI model it will be used with, and shows the answer (only the newest). */
function cardBudgetRefresher(item, include, target, budgetNote) {
    let budgetRequest = 0;
    return async () => {
        const request = ++budgetRequest;
        const show = (budget) => {
            if (request !== budgetRequest) return;
            const level = budget?.level ?? null;
            budgetNote.hidden = !level; budgetNote.classList.toggle("error", level === "over");
            const number = (value) => Number(value).toLocaleString(formatLocale(currentLocale));
            budgetNote.textContent = !level ? "" : t(level === "over" ? "preview.cardBudgetOver" : "preview.cardBudgetLarge",
                { model: budget.model, limit: number(budget.limitChars), recommended: number(budget.recommendedChars), chars: number(budget.cardChars) });
        };
        if (item.migrated || !include.checked || target.value.startsWith("yaori:")) { show(null); return; }
        try { show((await apiJson("/api/card-budget", { method: "POST", body: JSON.stringify({ key: item.key, target: target.value }) })).budget); }
        catch { show(null); }
    };
}

/** v0.8.23.55 (R24, T54): the birth date and type of a Character (nothing to choose when it is already in Yaori). */
function characterBirthAndType(item, choice) {
    const birth = el("input", { type: "date", value: choice.birthDate ?? item.birthDate ?? "", className: "char-birth", disabled: Boolean(item.migrated) });
    birth.setAttribute("aria-label", t("common.birthDate"));
    const birthCell = el("td", {}, birth, el("div", { className: "note small birth-note", textContent: item.birthDate ? t(`preview.birthFrom.${item.birthDateSource}`) : t("preview.birthOptional") }));
    const type = el("select", { className: "char-type", disabled: Boolean(item.migrated) }, ...TYPES.map((value) => option(value, t(`character.${value}`), (choice.sex || item.sex || "unspecified") === value)));
    type.setAttribute("aria-label", t("character.type"));
    // Already in Yaori: nothing to choose (its birth date and type are the Yaori Character's own).
    if (item.migrated) { birth.hidden = true; type.hidden = true; birthCell.replaceChildren(birth, el("span", { className: "note", textContent: "—" })); }
    return { birth, birthCell, type };
}

/** v0.8.23.55 (R24, T54): what sets a Character's row by its choices. Unselected: not migrated, so nothing to fill in. Merged: nothing is created (no ID, birth date or type). */
function characterRowSync(item, { row, include, target, targetNote, inputs, birthCell, refreshBudget }) {
    return () => {
        if (item.migrated) return;
        const merged = target.value !== "new";
        showCharacterFields(row, { include, target, inputs, birthCell }, merged);
        showCharacterTargetNote(item, target, targetNote, merged);
        void refreshBudget();
    };
}

/** v0.8.23.55 (R24, T54): the fields of a Character's row that are filled in only when it is chosen and not merged. */
function showCharacterFields(row, { include, target, inputs, birthCell }, merged) {
    row.classList.toggle("unselected", !include.checked); target.disabled = !include.checked;
    for (const input of inputs) { input.disabled = !include.checked || merged; input.hidden = merged; }
    const note = birthCell.querySelector(".birth-note"); if (note) note.hidden = !include.checked || merged;
    const producer = row.querySelector(".producer-note"); if (producer) producer.hidden = merged;
}

/** v0.8.23.55 (R24, T54): what the row says of the Yaori Character it is merged into (a SillyTavern card needs that Character running). */
function showCharacterTargetNote(item, target, targetNote, merged) {
    const existingId = merged ? target.value.slice(target.value.indexOf(":") + 1) : null;
    const existing = plan.existingCharacters.find((c) => c.id === existingId);
    targetNote.textContent = !merged ? "" : target.value.startsWith("st:") ? (existing?.connected ? t("preview.mergeSillyTavernNote") : t("problems.mergeNeedsRunning", { name: item.name, target: existing?.name ?? "" })) : t("preview.mergeYaoriNote");
    targetNote.classList.toggle("blocked", merged && target.value.startsWith("st:") && !existing?.connected);
}

/** A persona's Yaori USER: a new USER or an existing one it chose (the one it was migrated to, fixed). */
function userMapSelect(item, choice, userName) {
    const mode = choice.mode === "new" ? "new" : choice.existingId ?? (choice.mode === undefined ? item.existingMatch ?? "new" : "new");
    const select = el("select", { className: "user-map", disabled: Boolean(item.migrated) }, option("new", t("preview.newUser"), mode === "new"),
        ...plan.existingUsers.map((user) => option(user.id, t("preview.existingUser", { name: user.name, id: user.id }), mode === user.id)));
    if (item.migrated) select.replaceChildren(option(item.migrated, t("preview.migrated", { name: userName(item.migrated) }), true));
    select.setAttribute("aria-label", t("preview.yaoriUser"));
    return select;
}
/** A persona's name cell: what comes along with it (avatar, profile) and the USER it was migrated to. */
function userNameCell(item, userName) {
    const nameCell = el("td", {}, el("div", { className: "name", textContent: item.name }), el("div", { className: "note small", textContent: [item.hasAvatar ? t("preview.hasAvatar") : "", item.hasProfile ? t("preview.hasProfile") : ""].filter(Boolean).join(" · ") }));
    if (item.migrated) nameCell.append(badge(t("preview.migrated", { name: userName(item.migrated) }), "ok"));
    return nameCell;
}

function renderPlan(choices = null) {
    $("#preview-panel").hidden = !plan;
    if (!plan) return;
    const c = { characters: {}, users: {}, groups: {}, chats: {}, apiKeys: {}, ...(choices ?? {}) };
    const messages = [...plan.characters, ...plan.groups].reduce((sum, item) => sum + (item.chat?.messages ?? 0), 0);
    $("#preview-summary").textContent = t("preview.summary", { characters: plan.characters.length, users: plan.users.length, groups: plan.groups.length, messages });

    $("#character-table tbody").replaceChildren(...plan.characters.map((item) => characterRow(item, c.characters[item.key] ?? {})));

    $("#user-table tbody").replaceChildren(...plan.users.map((item) => {
        const choice = c.users[item.key] ?? {};
        const row = el("tr", { className: item.migrated ? "migrated" : "" }); row.dataset.key = item.key;
        const include = el("input", { type: "checkbox", checked: item.migrated ? true : choice.include ?? true, disabled: Boolean(item.migrated), className: "include" });
        include.setAttribute("aria-label", t("preview.include"));
        const userName = (id) => plan.existingUsers.find((u) => u.id === id)?.name ?? item.name;
        const select = userMapSelect(item, choice, userName);
        const isNew = !item.migrated && select.value === "new";
        const id = el("input", { value: choice.id ?? item.id, className: "user-id", maxLength: 64, disabled: !isNew, spellcheck: false });
        const birth = el("input", { type: "date", value: choice.birthDate ?? "", className: "user-birth", disabled: !isNew });
        const sex = el("select", { className: "user-sex", disabled: !isNew }, ...SEXES.map((value) => option(value, value ? t(`character.${value}`) : t("preview.unspecified"), (choice.sex ?? "") === value)));
        const sync = () => {
            if (item.migrated) return;
            const on = include.checked, fresh = select.value === "new";
            row.classList.toggle("unselected", !on);
            select.disabled = !on; id.disabled = !on || !fresh; birth.disabled = !on || !fresh; sex.disabled = !on || !fresh;
        };
        select.addEventListener("change", () => { sync(); updateProducers(); });
        id.addEventListener("input", updateProducers);
        include.addEventListener("change", () => { sync(); updateChatAvailability(); updateProducers(); });
        const nameCell = userNameCell(item, userName);
        const dash = () => (item.migrated ? el("span", { className: "note", textContent: "—" }) : null);
        if (item.migrated) { id.hidden = true; birth.hidden = true; sex.hidden = true; }
        row.append(el("td", {}, include), nameCell, el("td", {}, select), el("td", {}, id, dash()), el("td", {}, birth, dash()), el("td", {}, sex, dash()));
        sync();
        return row;
    }));

    const nameOf = (key) => plan.characters.find((item) => item.key === key)?.name ?? key;
    // Each SillyTavern group: unchecked, none of its chat files is migrated (their checkboxes below are disabled).
    $("#group-table tbody").replaceChildren(...plan.groups.map((item) => {
        const row = el("tr"); row.dataset.key = item.key;
        const include = el("input", { type: "checkbox", checked: c.groups[item.key]?.include ?? true, className: "include" });
        include.setAttribute("aria-label", t("preview.include"));
        include.addEventListener("change", () => { row.classList.toggle("unselected", !include.checked); updateChatAvailability(); });
        row.classList.toggle("unselected", !include.checked);
        const title = el("td", {}, el("div", { className: "name", textContent: item.title }));
        const members = [...item.memberKeys.map(nameOf), ...item.unresolvedMembers.map((name) => t("preview.missingMember", { name }))].join(", ");
        row.append(el("td", {}, include), title, el("td", { className: "note", textContent: members }), el("td", { className: "note", textContent: item.chat ? t("preview.chatCount", { files: item.chat.files, messages: item.chat.messages }) : t("preview.noChats") }));
        return row;
    }));
    $("#no-groups").hidden = plan.groups.length > 0;

    // One row per SillyTavern chat file: each becomes its own Yaori group chat.
    const chats = plan.chats;
    $("#chat-table tbody").replaceChildren(...chats.map((item) => {
        const choice = c.chats[item.key] ?? {};
        const row = el("tr", { className: item.migrated ? "migrated" : "" }); row.dataset.key = item.key;
        const include = el("input", { type: "checkbox", checked: item.migrated ? true : choice.include ?? true, disabled: Boolean(item.migrated), className: "include" });
        include.setAttribute("aria-label", t("preview.include"));
        include.dataset.wanted = String(include.checked);
        // What the user wants is kept while the checkbox is disabled (it comes back when the reason goes away).
        include.addEventListener("change", () => { include.dataset.wanted = String(include.checked); });
        const title = el("td", {}, el("div", { className: "name", textContent: item.title }), el("div", { className: "note small", textContent: item.file }));
        if (item.migrated) title.append(badge(t("preview.chatMigrated"), "ok"));
        const owner = item.kind === "character" ? nameOf(item.characterKey) : plan.groups.find((g) => g.key === item.groupKey)?.title ?? "";
        const personas = item.personaKeys.length ? item.personaKeys.map(personaName).join(", ") : t(item.kind === "character" ? "preview.noPersonaCharacter" : "preview.noPersonaGroup");
        row.append(el("td", {}, include), title,
            el("td", {}, el("div", { textContent: owner }), badge(t(`preview.chatKind.${item.kind}`))),
            el("td", { className: "note", textContent: String(item.messages) }),
            el("td", { className: "note", textContent: personas }),
            el("td", { className: "note chat-status" }));
        return row;
    }));
    $("#no-chats").hidden = chats.length > 0;
    updateChatAvailability();
    updateProducers();

    $("#api-key-table tbody").replaceChildren(...plan.apiKeys.map((item) => {
        const choice = c.apiKeys[item.secretId] ?? {};
        const row = el("tr"); row.dataset.secret = item.secretId;
        const slotCell = el("td");
        if (item.sourceSlot === "sakana") {
            const select = el("select", { className: "key-slot" }, option("", t("preview.choose"), !item.slot), option("sakana_payg", t("slots.sakana_payg"), (choice.slot ?? item.slot) === "sakana_payg"), option("sakana_subscription", t("slots.sakana_subscription"), (choice.slot ?? item.slot) === "sakana_subscription"));
            select.setAttribute("aria-label", t("preview.slot"));
            slotCell.append(select, el("div", { className: "note small", textContent: t(`probe.${item.probe ?? "unknown"}`) }));
        } else slotCell.append(el("span", { textContent: t(`slots.${item.slot}`) }));
        if (item.currentConfigured) slotCell.append(badge(t("preview.slotHasKey"), "warn"));
        if (item.imported) slotCell.append(badge(t("preview.keyImported"), "ok"));
        row.append(el("td", { textContent: item.label }), slotCell, el("td", {}, keyAction(plan, item, choice.action ?? item.action)));
        return row;
    }));
    $("#no-api-keys").hidden = plan.apiKeys.length > 0;

    const n = plan.totals;
    $("#not-imported").textContent = t("preview.notImported", { hidden: n.hidden, swipes: n.swipesDropped, reasoning: n.reasoning, attachments: n.attachments, metadata: n.chatMetadata, empty: n.empty });
    $("#warnings").replaceChildren(...plan.warnings.map((w) => el("li", { textContent: problemText(w) ?? w.code })));
    $("#problems").hidden = true;
}
/** T346: what is done with an API key. The API keys are copied too: leaving one out is a choice only where another key may be meant (its place has a key already, or several keys are for it). */
function keyAction(plan, item, chosen) {
    if (item.action === "import" && plan.apiKeys.filter((other) => other.slot === item.slot).length === 1) return el("span", { className: "note", textContent: t("preview.importKey") });
    const action = el("select", { className: "key-action" }, option("import", t("preview.importKey"), chosen === "import"), option("skip", item.currentConfigured ? t("preview.keepKey") : t("preview.skipKey"), chosen === "skip"));
    action.setAttribute("aria-label", t("preview.action"));
    return action;
}
const characterName = (key) => plan.characters.find((item) => item.key === key)?.name ?? key;
const personaName = (key) => plan.users.find((item) => item.key === key)?.name ?? key;
function selectedKeys(table) {
    return new Set([...document.querySelectorAll(`${table} tbody tr`)].filter((row) => row.querySelector(".include")?.checked).map((row) => row.dataset.key));
}
/** The same rules as D4C's chatBlock (src/plan.ts); D4C checks them again when migrating. */
function chatBlock(chat, characters, personas, groups = null) {
    if (chat.groupKey && groups && !groups.has(chat.groupKey)) return t("problems.chatGroupNotSelected");
    if (!chat.groupId) {
        if (chat.kind === "character") {
            if (!characters.has(chat.characterKey)) return t("problems.chatCharacterNotSelected");
        } else if (!chat.memberKeys.some((key) => characters.has(key))) return t("problems.chatNoMemberSelected");
    }
    const missing = chat.personaKeys.filter((key) => !personas.has(key));
    return missing.length ? t("problems.chatPersonaNotSelected", { names: missing.map(personaName).join(", ") }) : null;
}
function updateChatAvailability() {
    if (!plan) return;
    const characters = selectedKeys("#character-table"), personas = selectedKeys("#user-table"), groups = selectedKeys("#group-table");
    for (const row of document.querySelectorAll("#chat-table tbody tr")) {
        const chat = plan.chats.find((item) => item.key === row.dataset.key);
        if (!chat) continue;
        const include = row.querySelector(".include"), status = row.querySelector(".chat-status");
        if (chat.migrated) { status.textContent = ""; continue; }
        const blocked = chatBlock(chat, characters, personas, groups);
        include.disabled = Boolean(blocked);
        include.checked = !blocked && include.dataset.wanted === "true";
        row.classList.toggle("unselected", !include.checked);
        let text = blocked ?? "";
        if (!blocked && chat.kind === "group" && !chat.groupId) {
            const without = chat.memberKeys.filter((key) => !characters.has(key));
            if (without.length) text = t("preview.chatWithout", { names: without.map(characterName).join(", ") });
        }
        status.textContent = text;
        status.classList.toggle("blocked", Boolean(blocked));
    }
}
/** The USER each selected persona becomes now (from the persona table): personaKey → { id, label }. */
function chosenUsers() {
    const result = new Map();
    for (const row of document.querySelectorAll("#user-table tbody tr")) {
        if (!row.querySelector(".include")?.checked) continue;
        const item = plan.users.find((user) => user.key === row.dataset.key);
        if (!item) continue;
        const value = row.querySelector(".user-map").value;
        const id = item.migrated ?? (value === "new" ? row.querySelector(".user-id").value.trim() : value);
        if (!id) continue;
        const name = plan.existingUsers.find((user) => user.id === id)?.name ?? item.name;
        result.set(item.key, { id, label: `${name} (${id})` });
    }
    return result;
}
/** The same rule as D4C's chooseProducerUser (src/plan.ts): most messages in the Character's own chat files, a tie to the earliest first message. */
function producerUser(activity, users) {
    const byUser = new Map();
    for (const item of activity) {
        const user = users.get(item.personaKey);
        if (!user) continue;
        const current = byUser.get(user.id) ?? { label: user.label, messages: 0, firstAt: Infinity };
        const at = Date.parse(item.firstAt);
        byUser.set(user.id, { label: user.label, messages: current.messages + item.messages, firstAt: Number.isFinite(at) ? Math.min(current.firstAt, at) : current.firstAt });
    }
    const ranked = [...byUser].sort(([a, x], [b, y]) => (y.messages - x.messages) || (x.firstAt - y.firstAt) || (a < b ? -1 : a > b ? 1 : 0));
    return ranked[0]?.[1].label ?? null;
}
function updateProducers() {
    if (!plan) return;
    const users = chosenUsers();
    for (const row of document.querySelectorAll("#character-table tbody tr")) {
        const note = row.querySelector(".producer-note"), item = plan.characters.find((c) => c.key === row.dataset.key);
        if (!note || !item) continue;
        const producer = producerUser(item.personaActivity, users);
        note.textContent = producer ? t("preview.producer", { user: producer }) : t("preview.producerActive");
    }
}
function setAll(table, checked) {
    for (const box of document.querySelectorAll(`${table} tbody .include`)) {
        if (box.disabled) continue;
        box.checked = checked; box.dispatchEvent(new Event("change"));
    }
    if (table === "#chat-table") for (const box of document.querySelectorAll("#chat-table tbody .include")) if (!box.closest("tr").classList.contains("migrated")) box.dataset.wanted = String(checked);
    updateChatAvailability();
    updateProducers();
}
/** The choice in an API key's row (T346: a row without a choice is a key that is copied). */
function keySelection(row) {
    const slot = row.querySelector(".key-slot")?.value;
    return { action: row.querySelector(".key-action")?.value ?? "import", ...(slot !== undefined ? { slot } : {}) };
}
function collectSelections() {
    const selections = { characters: {}, users: {}, groups: {}, chats: {}, apiKeys: {} };
    for (const row of document.querySelectorAll("#character-table tbody tr")) {
        const target = row.querySelector(".char-target").value, include = row.querySelector(".include").checked;
        const [card, existingId] = target === "new" ? [null, null] : [target.slice(0, target.indexOf(":")), target.slice(target.indexOf(":") + 1)];
        selections.characters[row.dataset.key] = existingId
            ? { include, mode: "merge", existingId, card: card === "st" ? "sillytavern" : "yaori" }
            : { include, mode: "new", id: row.querySelector(".char-id").value.trim(), birthDate: row.querySelector(".char-birth").value, sex: row.querySelector(".char-type").value };
    }
    for (const row of document.querySelectorAll("#group-table tbody tr")) selections.groups[row.dataset.key] = { include: row.querySelector(".include").checked };
    for (const row of document.querySelectorAll("#user-table tbody tr")) {
        const map = row.querySelector(".user-map").value, include = row.querySelector(".include").checked;
        selections.users[row.dataset.key] = map === "new"
            ? { include, mode: "new", id: row.querySelector(".user-id").value.trim(), birthDate: row.querySelector(".user-birth").value, sex: row.querySelector(".user-sex").value }
            : { include, mode: "existing", existingId: map };
    }
    // A chat's choice is what the user wants (kept while it is unavailable; D4C skips it then anyway).
    for (const row of document.querySelectorAll("#chat-table tbody tr")) selections.chats[row.dataset.key] = { include: row.querySelector(".include").dataset.wanted === "true" };
    for (const row of document.querySelectorAll("#api-key-table tbody tr")) selections.apiKeys[row.dataset.secret] = keySelection(row);
    return selections;
}

// ---- job ----------------------------------------------------------------------------------------------------------
function renderJob() {
    $("#job-panel").hidden = !job;
    if (!job) return;
    $("#job-state").textContent = t(`job.state.${job.state}`);
    $("#job-state").className = `badge ${job.state === "done" ? "ok" : job.state === "running" ? "" : "warn"}`;
    $("#job-current").textContent = job.state === "running" ? t("job.current", { step: t(`job.step.${job.step}`), item: job.current ?? "" }) : t("job.source", { path: job.plan?.sourceRoot ?? "" });
    $("#job-progress").replaceChildren(...["apiKeys", "users", "characters", "groups", "chats", "messages"].map((name) => {
        const count = job.progress[name];
        const bar = el("progress", { max: Math.max(count.total, 1), value: count.done });
        return el("div", { className: "progress-row" }, el("span", { textContent: t(`job.count.${name}`) }), bar, el("span", { className: "note", textContent: `${count.done} / ${count.total}` }));
    }));
    $("#job-error").hidden = !job.error;
    if (job.error) $("#job-error").textContent = `${problemText(job.error) ?? job.error.message}${job.state === "failed" ? `\n${t("job.failedHint")}` : ""}`;
    $("#resume-button").hidden = !["failed", "stopped", "interrupted"].includes(job.state);
    renderJobReport();
}
/** The job's report, once it no longer runs: what was created, skipped, merged and imported, and what was not. */
function renderJobReport() {
    const report = $("#job-report");
    report.hidden = job.state === "running";
    if (job.state !== "running") {
        const r = job.report, created = r.created;
        const lines = [
            t("report.created", { users: created.users.length, characters: created.characters.length, groups: created.groups.length, apiKeys: created.apiKeys.length }),
            t("report.skipped", { users: r.skipped.users, characters: r.skipped.characters, groups: r.skipped.groups, chats: r.skipped.chats, apiKeys: r.skipped.apiKeys }),
            ...r.merged.map((item) => t(item.card === "sillytavern" ? "report.mergedSillyTavernCard" : "report.mergedYaoriCard", { name: item.name, id: item.id })),
            ...r.chats.map((chat) => t("report.chat", { title: chat.title, imported: chat.imported, already: chat.alreadyThere, notMembers: chat.notMembers })),
            // v0.8.15.19 (B1): USER messages whose persona has no USER in Akane Chat are skipped, not imported.
            ...(r.noUser ? [t("report.noUser", { count: r.noUser })] : []),
            // T346: a key that was not saved (the copy went on without it)
            ...(r.apiKeysNotSaved ?? []).map(problemText),
            // T99: a USER made without its picture (a later run sends only the picture)
            ...(r.userImagesNotMigrated ? r.userImagesNotMigrated.map((item) => t("report.userImageNotMigrated", { name: item.name, id: item.id })) : []),
            t("preview.notImported", { hidden: r.notImported.hidden, swipes: r.notImported.swipesDropped, reasoning: r.notImported.reasoning, attachments: r.notImported.attachments, metadata: r.notImported.chatMetadata, empty: r.notImported.empty }),
        ];
        if (job.state === "done") lines.unshift(t("report.done"));
        if (created.characters.some((c) => !c.started)) lines.push(t("report.notStarted"));
        if (r.goldExperienceStopped) lines.push(t("report.goldExperienceStopped"));
        report.replaceChildren(...lines.map((line) => el("p", { textContent: line })));
    }
}
async function refreshJob() {
    // Polled while running and while D4C still finishes (shutting down a Gold Experience it started).
    try { const body = await apiJson("/api/job"); job = body.job; if (!plan && job?.plan?.source && job.plan.source !== sourceKind) setSourceKind(job.plan.source); renderJob(); if (job?.state === "running" || body.writing) schedulePoll(); }
    catch (error) { watch.failed(error); /* shown on the next poll */ }
}
function schedulePoll() { clearTimeout(polling); polling = setTimeout(() => { void refreshJob(); }, 1000); }

// ---- events -------------------------------------------------------------------------------------------------------
// v0.8.13.27: the folder comes from Windows' folder dialog (shown by D4C); it is read as soon as it is chosen.
function showSourceRoot() {
    const value = $("#source-root").value.trim();
    $("#source-root-display").textContent = value;
    if (value) $("#source-actions").hidden = false;
}
$("#folder-choose").addEventListener("click", async () => {
    $("#folder-choose").disabled = true; showMessage("");
    if (!await watch.ready()) { showMessage(watch.notDone(), true); $("#folder-choose").disabled = false; return; }
    try {
        const { path } = await apiJson("/api/pick-folder", { method: "POST", body: JSON.stringify({ title: t("source.chooseFolderTitle"), initial: $("#source-root").value.trim() }) });
        if (!path) return;
        $("#source-root").value = path; showSourceRoot();
        $("#source-form").requestSubmit();
    } catch (error) {
        // Not on Windows (or no dialog): the folder path can be entered instead.
        $("#source-root-field").hidden = false; $("#source-actions").hidden = false;
        showMessage(errorText(error), true);
    } finally { $("#folder-choose").disabled = false; }
});
// v0.8.15.135 (SA1341-01 of the static analysis of v0.8.15.134.1): a scan answers the source and folder it was asked
// for; once the source or the folder has changed (or another scan began), its answer is not shown (nor migrated with).
let scanRun = 0;
// Another source: its own texts; a preview of the other source is put away (its folder is not this source's).
for (const input of document.querySelectorAll('input[name="source-kind"]')) input.addEventListener("change", () => {
    if (!input.checked || input.value === sourceKind) return;
    // v0.8.15.136 (SA135-01 of the static analysis of v0.8.15.135): the scan waited for is ended, so its button is free
    // again here (its own finally no longer frees it; a new scan disables it until its own answer).
    scanRun++; $("#scan-button").disabled = false;
    setSourceKind(input.value);
    $("#source-root").value = ""; $("#source-root-display").textContent = ""; $("#source-actions").hidden = true; showMessage("");
    if (plan) { plan = null; renderPlan(); }
});
$("#source-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!await watch.ready()) { showMessage(watch.notDone(), true); return; }
    const run = ++scanRun, kind = sourceKind, root = $("#source-root").value;
    const current = () => run === scanRun && kind === sourceKind && root === $("#source-root").value;
    showMessage(t("source.scanning")); $("#scan-button").disabled = true;
    try {
        const answer = (await apiJson("/api/plan", { method: "POST", body: JSON.stringify({ source: kind, sourceRoot: root }) })).plan;
        if (!current() || answer?.source !== kind) return;
        plan = answer; renderPlan(); showMessage("");
    }
    catch (error) { if (current()) { showMessage(errorText(error), true); watch.failed(error); } }
    finally { if (run === scanRun) $("#scan-button").disabled = false; }
});
$("#commit-button").addEventListener("click", async () => {
    const problems = $("#problems");
    problems.hidden = true;
    $("#commit-button").disabled = true;
    if (!await watch.ready()) { problems.textContent = watch.notDone(); problems.hidden = false; $("#commit-button").disabled = false; return; }
    try {
        // v0.8.15.135 (SA1341-01): with the source shown, so a preview of another source is refused (planExpired).
        const body = await apiJson("/api/commit", { method: "POST", body: JSON.stringify({ planId: plan.planId, source: sourceKind, selections: collectSelections() }) });
        // The preview has been used: a new migration starts from a new scan (already migrated items are then marked).
        job = body.job; plan = null; renderPlan(); renderJob(); schedulePoll();
        $("#job-panel").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) { problems.textContent = errorText(error); problems.hidden = false; watch.failed(error); }
    finally { $("#commit-button").disabled = false; }
});
$("#resume-button").addEventListener("click", async () => {
    $("#resume-button").disabled = true;
    if (!await watch.ready()) { $("#job-error").textContent = watch.notDone(); $("#job-error").hidden = false; $("#resume-button").disabled = false; return; }
    try { job = (await apiJson("/api/job/resume", { method: "POST", body: "{}" })).job; renderJob(); schedulePoll(); }
    catch (error) { $("#job-error").textContent = errorText(error); $("#job-error").hidden = false; watch.failed(error); }
    finally { $("#resume-button").disabled = false; }
});
for (const button of document.querySelectorAll("[data-select-all], [data-clear-all]")) {
    button.addEventListener("click", () => setAll(button.dataset.selectAll ?? button.dataset.clearAll, button.dataset.selectAll !== undefined));
}
let localeChange = Promise.resolve();

// v0.8.13.16: one language for every screen. The language chosen in Settings applies here when this tab comes back to the front.
function followSharedLocale() {
    if (document.hidden) return;
    localeChange = localeChange.then(async () => {
        const locale = await settingLocale(await apiJson("/api/ui/locale")); // v0.8.19.15: "Auto" too
        if (locale && locale !== currentLocale) { await loadTranslations(locale); }
    }).catch(() => undefined);
}
window.addEventListener("focus", followSharedLocale);
document.addEventListener("visibilitychange", followSharedLocale);
/** After the quit is accepted: wait until the server stops answering, then close this tab (Akane Chat's menu opened it). */
async function closeWhenServerStopped({ intervalMs = 500, timeoutMs = 300_000 } = {}) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
        try { await fetch("/api/health", { cache: "no-store" }); }
        catch {
            $("#shutdown-screen-title").textContent = t("shutdown.doneTitle");
            $("#shutdown-screen-message").textContent = t("shutdown.doneMessage");
            leaveScreen(); // v0.8.19.157: the tab closes, or the Settings page takes this page away
            return true;
        }
    }
    return false;
}
// v0.8.13.8.5: the power button quits at once (no confirmation), like the window's own close button: work in progress is
// finished first, and Akane Chat's menu starts it again.
$("#shutdown-button").addEventListener("click", async () => {
    $("#shutdown-button").disabled = true;
    watch.quit(); // quit by the user: never started again from this page
    try {
        await apiJson("/api/admin/shutdown", { method: "POST", body: "{}" });
        $("#main-screen").classList.remove("active"); $("#shutdown-screen").classList.add("active");
        void closeWhenServerStopped();
    } catch (error) {
        showMessage(t("shutdown.failed", { message: error.message }), true);
        $("#shutdown-button").disabled = false; watch.quit(false);
    }
});

async function init() {
    try { info = await apiJson("/api/info"); } catch (error) { showMessage(error.message, true); }
    await loadTranslations(await settingLocale(await apiJson("/api/ui/locale").catch(() => ({ locale: info?.uiLocale ?? "en" })))); // v0.8.19.15
    $("#app-version").textContent = info ? `v${info.version}` : "";
    $("#chat-warning").hidden = !info || info.chatRunning;
    watch.start(info?.chatUrl);
    // v0.8.15.133: Akane Chat's menu opens this page with "?source=risuai" for "Migrate from RisuAI".
    const asked = new URLSearchParams(location.search).get("source");
    if (asked === "risuai" || asked === "sillytavern") setSourceKind(asked);
    followOverlayHost(); // v0.8.19.157
    await refreshJob();
    // A preview from before a reload is shown again unless it has been migrated with since (or another source was asked for).
    try { const kept = (await apiJson("/api/plan")).plan; if (kept && (!asked || kept.source === asked)) { setSourceKind(kept.source); $("#source-root").value = kept.sourceRoot; showSourceRoot(); if (job?.planId !== kept.planId) { plan = kept; renderPlan(); } } } catch { /* no preview yet */ }
}
void init();
