// T280 (Character Card V3 texts in the editor): the nickname, the scenario, the other greetings, the group-only greetings and how
// a new chat starts; and in Card information the author's notes (by language), the sources and the dates, shown only.
// app.js gives the elements' document, its translation function and the screen's language.

import { screenTime } from "./screen-clock.js"; // T330: dates in the zone of all chats and the UI language (T291: Gregorian, ASCII digits)

/** The card fields this screen edits, as a card read in has them (texts; the greetings: lists of texts). */
export function cardFieldsOf(data) {
    const text = (key) => (typeof data?.[key] === "string" ? data[key] : "");
    const list = (key) => (Array.isArray(data?.[key]) ? data[key].filter((item) => typeof item === "string") : []);
    return { nickname: text("nickname").trim(), scenario: text("scenario"), alternateGreetings: list("alternate_greetings"), groupOnlyGreetings: list("group_only_greetings") };
}

/**
 * The author's notes to show first: those in the screen's language, else English, else the first ones; the plain creator_notes
 * count as English when no English ones are given. Returns { languages: [code...], chosen: code | "" , notes: { code: text } }.
 */
export function creatorNotesChoice(card, locale) {
    const notes = { ...(card?.creatorNotesMultilingual ?? {}) };
    if (!notes.en && typeof card?.creatorNotes === "string" && card.creatorNotes.trim()) notes.en = card.creatorNotes;
    const languages = Object.keys(notes);
    const base = String(locale ?? "").toLowerCase();
    const chosen = languages.find((code) => code.toLowerCase() === base) ?? languages.find((code) => code.toLowerCase() === base.split("-")[0])
        ?? (notes.en ? "en" : languages[0] ?? "");
    return { languages, chosen, notes };
}

/** A date of the card (Unix seconds) as the screen shows it; none: "". */
export function cardDateText(seconds, locale) {
    if (typeof seconds !== "number" || !(seconds > 0)) return "";
    return screenTime(seconds * 1000, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }, locale);
}

/** A language code by its name in the screen's language (the code when the browser cannot name it). */
function languageName(code, locale) {
    try { return new Intl.DisplayNames([locale || "en"], { type: "language" }).of(code) || code; } catch { return code; }
}

/** The editor's part of the card texts: fill(card, disabled), values(), changed(), markSaved(), snapshot()/restore(), showInfo(card). */
export function installCardTexts(doc, t, locale) {
    const $ = (id) => doc.getElementById(id);
    const nickname = $("character-card-nickname"), scenario = $("character-card-scenario");
    const lists = { alternateGreetings: $("character-card-alternate-greetings"), groupOnlyGreetings: $("character-card-group-greetings") };
    let saved = "";

    function addGreeting(box, text = "", focus = false) {
        const row = doc.createElement("div"); row.className = "greeting-row";
        const number = doc.createElement("span"); number.className = "greeting-number";
        const field = doc.createElement("textarea"); field.rows = 3; field.spellcheck = false; field.value = text;
        row.append(number, field);
        box.append(row);
        renumber(box);
        if (focus) field.focus();
    }
    function renumber(box) {
        [...box.querySelectorAll(".greeting-row")].forEach((row, index) => {
            row.querySelector(".greeting-number").textContent = String(index + 1);
            row.querySelector("textarea").setAttribute("aria-label", t("character.greetingNumber", { n: index + 1 }));
        });
    }
    function setList(box, items) { box.replaceChildren(); for (const item of items) addGreeting(box, item); }
    function listOf(box) { return [...box.querySelectorAll("textarea")].map((field) => field.value).filter((text) => text.trim() !== ""); }
    $("character-card-alternate-greeting-add").addEventListener("click", () => addGreeting(lists.alternateGreetings, "", true));
    $("character-card-group-greeting-add").addEventListener("click", () => addGreeting(lists.groupOnlyGreetings, "", true));

    const values = () => ({ nickname: nickname.value.trim(), scenario: scenario.value, alternateGreetings: listOf(lists.alternateGreetings), groupOnlyGreetings: listOf(lists.groupOnlyGreetings) });
    const set = (fields) => {
        nickname.value = fields.nickname ?? ""; scenario.value = fields.scenario ?? "";
        setList(lists.alternateGreetings, fields.alternateGreetings ?? []); setList(lists.groupOnlyGreetings, fields.groupOnlyGreetings ?? []);
    };
    function disable(disabled) {
        for (const field of [nickname, scenario, ...doc.querySelectorAll(".greeting-row textarea"), $("character-card-alternate-greeting-add"), $("character-card-group-greeting-add")]) field.disabled = disabled;
    }

    const notesLanguage = $("character-card-creator-notes-language"), notesText = $("character-card-creator-notes");
    let notes = {};
    notesLanguage.addEventListener("change", () => { notesText.value = notes[notesLanguage.value] ?? ""; });
    function showInfo(card) {
        const choice = creatorNotesChoice(card, locale());
        notes = choice.notes;
        notesLanguage.replaceChildren(...choice.languages.map((code) => new Option(languageName(code, locale()), code)));
        notesLanguage.value = choice.chosen; notesLanguage.hidden = choice.languages.length < 2;
        notesText.value = choice.chosen ? notes[choice.chosen] : ""; notesText.placeholder = t("cardInfo.noCreatorNotes");
        const source = $("character-card-source"); source.replaceChildren();
        const sources = Array.isArray(card?.source) ? card.source : [];
        if (!sources.length) { const none = doc.createElement("p"); none.className = "form-note"; none.textContent = t("cardInfo.noSource"); source.append(none); }
        for (const item of sources) {
            const line = doc.createElement("div");
            if (/^https?:\/\//iu.test(item)) { const link = doc.createElement("a"); link.href = item; link.textContent = item; link.target = "_blank"; link.rel = "noopener noreferrer"; line.append(link); }
            else line.textContent = item;
            source.append(line);
        }
        $("character-card-creation-date").value = cardDateText(card?.creationDate, locale()) || t("cardInfo.noDate");
        $("character-card-modification-date").value = cardDateText(card?.modificationDate, locale()) || t("cardInfo.noDate");
    }

    return {
        fill(card, disabled) { set(card ?? {}); saved = JSON.stringify(values()); disable(disabled); showInfo(card ?? {}); },
        values,
        changed: () => JSON.stringify(values()) !== saved,
        markSaved() { saved = JSON.stringify(values()); },
        snapshot: () => values(),
        restore: (fields) => set(fields),
        load: (fields) => set(fields),
        showInfo,
    };
}
