/**
 * v0.8.19.238: the chat's lorebook (v0.8.22.69: a line of the chat's 🌐 dialog, until then its own [📖]; src/chat-lorebook.ts keeps it). The entries are edited here and saved whole;
 * a SillyTavern World Info file or the lorebook of a card (character_book) is read into entries added after the others.
 */

import { lorebookCaseSensitive, lorebookEnabled, lorebookKeys, lorebookOrder, lorebookRegexProblem, lorebookSecondaryKeys, lorebookSelective, lorebookUsesRegex } from "./lorebook-rules.js";

const text = (value) => typeof value === "string" ? value : "";
/**
 * T281: the words typed in the keywords' field: split at ",", but a regular expression's "/…/flags", and a "{…}" of a pattern
 * typed alone, keep their "," (an entry that uses regular expressions).
 */
export function typedWords(value, regex) {
    const parts = regex ? value.match(/\s*\/(?:\\.|[^\\/])+\/[a-z]*(?=\s*(?:,|$))|(?:\{[^}]*\}|[^,])+/gu) ?? [] : value.split(",");
    return parts.map((item) => item.trim()).filter(Boolean);
}
/** An entry of a file as the chat keeps it (T281: how its fields are read is lorebook-rules.js, the Character's too). */
function entryOf(entry) {
    if (!entry || typeof entry !== "object" || !text(entry.content).trim()) return null;
    return { keys: lorebookKeys(entry), content: entry.content, constant: entry.constant === true, enabled: lorebookEnabled(entry),
        order: lorebookOrder(entry), comment: text(entry.comment), secondary_keys: lorebookSecondaryKeys(entry), selective: lorebookSelective(entry),
        use_regex: lorebookUsesRegex(entry), case_sensitive: lorebookCaseSensitive(entry) };
}
/**
 * The entries of a file: SillyTavern's World Info file ({ entries: { "0": {...} } }, in the order of their uid: the order of
 * an object's number keys) or a card's
 * character_book ({ entries: [...] }). An entry without text is left out. A file without entries is an error.
 */
export function lorebookFromFile(document) {
    const raw = document && typeof document === "object" && !Array.isArray(document) ? document.entries : undefined;
    const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? Object.values(raw) : [];
    const entries = list.map(entryOf).filter(Boolean);
    if (!entries.length) throw Object.assign(new Error("This file has no lorebook entries."), { code: "noEntries" });
    return entries;
}

export function installChatLorebook({ getChat, t }) {
    const $ = (selector) => document.querySelector(selector);
    const dialog = $("#lorebook-dialog"), list = $("#lorebook-list"), error = $("#lorebook-error"), status = $("#lorebook-status"), save = $("#lorebook-save");
    const file = $("#lorebook-file"), summary = $("#lorebook-summary"), add = $("#lorebook-add"), importButton = $("#lorebook-import");
    let chatId = null, revision = 0, entries = [];
    /**
     * v0.8.22.70: the chat's lorebook as read, `{ chatId, read }` (`hold`): read when the 🌐 dialog opens, and the lorebook's
     * dialog opened from it edits a copy of that answer (one GET from opening the 🌐 to editing; R16) instead of reading again.
     */
    let held = null;
    /** v0.8.22.70: which opening of the lorebook's dialog is shown; an answer for an earlier one (another chat's) changes nothing. */
    let opening = 0;
    /** v0.8.22.70: which opening of the 🌐 dialog the line of the lorebook is for; an answer for an earlier one changes nothing. */
    let globe = 0;
    const endpoint = (id) => `/api/chats/${encodeURIComponent(id)}/lorebook`;
    /** How many entries the lorebook has, in words (the dialog's status, the 🌐 dialog's line). */
    const countText = (count) => (count ? t("lorebook.count", { count }) : t("lorebook.empty"));
    const show = (target, message) => { target.textContent = message; target.hidden = !message; };
    /** v0.8.22.70: a failure said in the page's language; the server's reason, as it is, inside it. */
    const failed = (key, value) => t(key, { error: String(value?.message ?? value) });
    /** v0.8.22.70: nothing can be added, read in or saved before the lorebook is read (nor after it could not be: R10). */
    const editable = (on) => { save.disabled = !on; add.disabled = !on; importButton.disabled = !on; };

    /** A row of checkboxes for `entry`'s fields [[field, label]], each change written into it at once (then `changed()`). */
    function checks(entry, fields, changed) {
        const flags = document.createElement("div"); flags.className = "lorebook-flags";
        for (const [key, label] of fields) {
            const row = document.createElement("label"), check = document.createElement("input"), name = document.createElement("span");
            check.type = "checkbox"; check.checked = entry[key]; name.textContent = t(label);
            check.addEventListener("change", () => { entry[key] = check.checked; changed(); });
            row.append(check, name); flags.append(row);
        }
        return flags;
    }
    /**
     * T281 (Character Card V3): the second keywords, when both must appear (selective), whether the keywords are regular expressions
     * and whether case counts; under them, why a keyword is not a valid expression (such an entry is not used). `rekey()` reads the
     * keywords' field again (a "," inside "/…/" is not a separator once the keywords are expressions).
     */
    function matchFields(entry, box, rekey) {
        const group = document.createElement("div"); group.className = "lorebook-match";
        const row = document.createElement("label"), name = document.createElement("span"), second = document.createElement("input");
        name.textContent = t("lorebook.secondaryKeys"); second.type = "text"; second.value = entry.secondary_keys.join(", ");
        second.addEventListener("input", () => { entry.secondary_keys = typedWords(second.value, false); });
        row.append(name, second);
        const note = document.createElement("p"), problem = document.createElement("p");
        note.className = "form-note"; note.textContent = t("lorebook.regexNote"); problem.className = "dialog-message"; problem.hidden = true;
        const problems = () => {
            const found = entry.use_regex ? entry.keys.map((key) => [key, lorebookRegexProblem(key, entry.case_sensitive)]).filter(([, why]) => why) : [];
            show(problem, found.map(([key, error]) => t("lorebook.regexProblem", { key, error })).join("\n"));
        };
        const flags = checks(entry, [["selective", "lorebook.selective"], ["use_regex", "lorebook.useRegex"], ["case_sensitive", "lorebook.caseSensitive"]], () => { rekey(); problems(); });
        group.append(row, flags, note, problem); box.append(group); problems();
        return { problems };
    }
    /** One entry's fields; each change is written into `entries` at once. */
    function entryView(entry, index) {
        const box = document.createElement("details"); box.className = "lorebook-entry";
        const summary = document.createElement("summary");
        const title = () => { summary.textContent = `${entry.enabled ? "" : "⏸ "}${entry.constant ? "📌 " : ""}${entry.comment || entry.keys.join(", ") || t("lorebook.untitled")}`; };
        title(); box.append(summary);
        const field = (label, control) => { const row = document.createElement("label"); const name = document.createElement("span"); name.textContent = t(label); row.append(name, control); box.append(row); return control; };
        const input = (type, value) => { const element = document.createElement(type === "textarea" ? "textarea" : "input"); if (type !== "textarea") element.type = type; element.value = value; return element; };
        field("lorebook.name", input("text", entry.comment)).addEventListener("input", (event) => { entry.comment = event.target.value; title(); });
        const keys = field("lorebook.keys", input("text", entry.keys.join(", ")));
        keys.addEventListener("input", () => { entry.keys = typedWords(keys.value, entry.use_regex); title(); matchView.problems(); });
        const matchView = matchFields(entry, box, () => { entry.keys = typedWords(keys.value, entry.use_regex); title(); });
        const content = field("lorebook.content", input("textarea", entry.content)); content.rows = 5;
        content.addEventListener("input", () => { entry.content = content.value; });
        const order = field("lorebook.order", input("number", String(entry.order))); order.step = "1";
        order.addEventListener("input", () => { entry.order = Number(order.value) || 0; });
        const flags = checks(entry, [["enabled", "lorebook.enabled"], ["constant", "lorebook.constant"]], title);
        const remove = document.createElement("button"); remove.type = "button"; remove.className = "ghost-button"; remove.textContent = t("lorebook.remove");
        remove.addEventListener("click", () => { entries.splice(index, 1); render(); });
        flags.append(remove); box.append(flags);
        return box;
    }
    function render(open = -1) {
        list.replaceChildren(...entries.map(entryView));
        if (open >= 0) list.children[open]?.setAttribute("open", "");
        show(status, countText(entries.length));
    }
    /** The chat's lorebook as saved (`{ revision, entries }`). */
    async function saved(id) {
        const response = await fetch(endpoint(id), { cache: "no-store" });
        const value = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(value.error || response.statusText);
        return value;
    }
    /**
     * The lorebook of `id` as held: read once and kept until the 🌐 dialog is opened again, it is saved (the saved one is kept),
     * it is found changed elsewhere (409), or it could not be read (each of these reads it again the next time).
     */
    function hold(id) {
        if (held?.chatId === id) return held;
        const asked = { chatId: id, read: saved(id) }; held = asked;
        asked.read.catch(() => { if (held === asked) held = null; });
        return asked;
    }
    // v0.8.22.69: the lorebook is a line of the chat's 🌐 dialog (until 0.8.22.68 its own 📖 among the chat's tools)
    /** The 🌐 dialog's line: reads the chat's lorebook once and says how many entries it has, unless the 🌐 was opened again since. */
    async function countFor(id) {
        const mine = ++globe; held = null; const asked = hold(id); summary.textContent = "";
        let said;
        try { said = countText((await asked.read).entries.length); } catch (value) { said = failed("lorebook.loadFailed", value); }
        if (mine === globe) summary.textContent = said;
    }
    $("#conversation-language-open").addEventListener("click", () => { const chat = getChat(); return chat ? countFor(chat.id) : undefined; });
    /** Shows the lorebook read for `id` in the dialog of this opening, unless another opening came after it. */
    async function showRead(id, mine) {
        try {
            const value = await hold(id).read;
            if (mine !== opening) return;
            revision = value.revision; entries = structuredClone(value.entries); render(); editable(true);
        } catch (value) { if (mine === opening) show(error, failed("lorebook.loadFailed", value)); }
    }
    $("#lorebook-open").addEventListener("click", () => {
        const chat = getChat(); if (!chat) return;
        const mine = ++opening;
        chatId = chat.id; entries = []; render(); show(status, ""); show(error, ""); editable(false);
        $("#lorebook-chat").textContent = chat.title;
        dialog.showModal();
        return showRead(chat.id, mine);
    });
    add.addEventListener("click", () => {
        entries.push({ keys: [], content: "", constant: false, enabled: true, order: 100, comment: "", secondary_keys: [], selective: false, use_regex: false, case_sensitive: false });
        render(entries.length - 1);
    });
    importButton.addEventListener("click", () => file.click());
    file.addEventListener("change", async () => {
        const chosen = file.files?.[0]; file.value = ""; if (!chosen) return;
        try {
            const added = lorebookFromFile(JSON.parse(await chosen.text()));
            entries.push(...added); render(); show(error, "");
            show(status, t("lorebook.imported", { count: added.length }));
        } catch (value) { show(error, value?.code === "noEntries" ? t("lorebook.noEntries") : failed("lorebook.importFailed", value)); }
    });
    /**
     * The answer of a save: the 🌐 line and what the 🌐 holds follow it only while the 🌐 is of that chat, and the dialog only
     * while it is the same opening (the answer for a chat left before changes neither).
     */
    function savedNow(target, mine, value) {
        if (held?.chatId === target) { held = { chatId: target, read: Promise.resolve(value) }; summary.textContent = countText(value.entries.length); }
        if (mine !== opening) return;
        revision = value.revision; entries = structuredClone(value.entries); render(); show(status, t("lorebook.saved"));
    }
    /** Changed elsewhere (409): what the 🌐 read is old, so the dialog opened again reads the lorebook again ("close it and open it again"). */
    const forgetChanged = (target, answered) => { if (answered === 409 && held?.chatId === target) held = null; };
    /** The words of a save that failed: changed elsewhere (409), or why it could not be saved. */
    const saveError = (answered, value) => (answered === 409 ? t("lorebook.changed") : failed("lorebook.saveFailed", value));
    /** Saves the dialog's entries to the chat it was opened for; the answer shows only in that same opening. */
    async function saveFor(target, mine) {
        save.disabled = true; show(error, "");
        let answered = 0; // the HTTP status of the answer (0: none)
        try {
            const response = await fetch(endpoint(target), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedRevision: revision, entries }) });
            const value = await response.json().catch(() => ({}));
            answered = response.status;
            if (!response.ok) throw new Error(value.error || response.statusText);
            savedNow(target, mine, value);
        } catch (value) { forgetChanged(target, answered); if (mine === opening) show(error, saveError(answered, value)); }
        if (mine === opening) save.disabled = false;
    }
    $("#lorebook-form").addEventListener("submit", (event) => { event.preventDefault(); return saveFor(chatId, opening); });
}
