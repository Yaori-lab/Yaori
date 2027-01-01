// v0.8.19.115 (a deliberative path; 1A: the AI models a Character consults, chosen per Character): the card's
// cognition.consultModels in the Character editor. None: it never deliberates. Whether to deliberate is the AI model's own judgment each time.
// v0.8.19.122: in Cognition / Memory, with the check box of whether its inner talk (and its AI model's reasoning) is shown under its
// replies in Akane Chat (cognition.showInnerTalk, off by default; Settings' one switch until 0.8.19.121).
// v0.8.19.132 (answer 1): a fold; [+] adds a row of an AI model (the AI models it can use), a way of thinking
// (THINKING_PATTERNS, the same list as cognition.ts) and [Remove]. One AI model may come in several rows with other ways of thinking (7A).
// A row is kept as the model's id when it thinks flat (as before 0.8.19.132), else as { model, pattern }. The rows' value is held in a
// hidden field of the fold (as JSON), so that [Auto]'s check on opening (auto-mark.js atInitial: reset, compare, put the fields back)
// puts the rows back as it does the other fields.
// v0.8.19.133: the fold is Inner meeting (a row is "another self"); the ways of thinking Angel and Devil; with [Show descriptions]
// (hint-note), each way of thinking's description as a list under [+] (character.consultPatternNote<Id>). (17:06) The AI model's
// pull-down of a row names its models with their prices, as the AI model's own pull-down (model-price.js, its columns lined up).
// (17:17) Otaku and Fujoshi; Prompt ("custom"): chosen, a field shows under its row for the way of thinking (Leaning) as a prompt
// ({ model, pattern: "custom", prompt }; of any length from v0.8.23.4.1, T87: until then at most 1000 characters).
// v0.9.2 (T49): a row the Character made itself ({ ..., by: "character" }; the Character's deliberation.ts newVoiceEntry) is shown with
// a mark (character.consultMadeByCharacter) and kept so; changed here (its AI model, way of thinking or prompt), it is no longer the
// Character's own one and is kept without the mark.
// T49 (0.9.26): the check box of whether the Character makes (and drops) voices of its own (cognition.makeOwnVoices, off by default):
// off, only the rows set here are its voices.
import { alignModelChoices, modelChoiceLabel, unknownPrice } from "./model-price.js";
import { companyIn, followModelIcons } from "./user-icons.js"; // v0.8.19.151: the pull-downs' pictures

/** The ways of thinking, in the order of the pull-down (cognition.ts THINKING_PATTERNS). */
export const THINKING_PATTERNS = ["flat", "humor", "logic", "rational", "conservative", "innovative", "objective", "intuitive", "preference", "taste",
    "paternal", "male", "maternal", "female", "kingly", "hegemonic", "contrarian", "angel", "devil", "otaku", "fujoshi", "custom"];
/** v0.8.19.133: the end of a way of thinking's word keys ("logic" → "Logic"). */
const keyOf = (pattern) => pattern[0].toUpperCase() + pattern.slice(1);

/** A kept entry as a row ({ model, pattern }), or null when it is not one. */
function rowOf(entry) {
    if (typeof entry === "string") return { model: entry, pattern: "flat" };
    if (entry && typeof entry.model === "string" && THINKING_PATTERNS.includes(entry.pattern)) return { model: entry.model, pattern: entry.pattern, prompt: promptOf(entry), ...byOf(entry) };
    return null;
}
/** v0.8.19.133: a kept entry's prompt ("" when it has none). */
function promptOf(entry) { return typeof entry.prompt === "string" ? entry.prompt : ""; }
/** v0.9.2 (T49): { by: "character" } for an entry the Character made itself, else nothing. */
function byOf(entry) { return entry.by === "character" ? { by: "character" } : {}; }
/** v0.8.19.133: a row's prompt field as the card keeps it (only a "custom" one has it). */
function promptField(row) { return row.pattern === "custom" ? { prompt: row.prompt.trim() } : {}; }
/** A row as the card keeps it. */
// v0.9.2 (T49): with the Character's mark while the row is as it made it (a "custom" one: changedHere takes it off).
const entryOf = (row) => (row.pattern === "flat" ? row.model : { model: row.model, pattern: row.pattern, ...promptField(row), ...byOf(row) });

function option(value, label, selected) {
    const item = document.createElement("option"); item.value = value; item.textContent = label; item.selected = selected;
    return item;
}

export function installConsultModels({ t }) {
    const box = document.querySelector("#character-consult-models");
    const show = document.querySelector("#character-consult-show-inner-talk");
    const own = document.querySelector("#character-consult-make-own"); // T49
    const add = document.querySelector("#character-consult-add");
    const count = document.querySelector("#character-consult-count");
    const store = document.createElement("input"); store.type = "hidden"; store.className = "consult-value"; store.value = "[]";
    box.after(store);
    const notes = document.createElement("ul"); notes.className = "form-note hint-note consult-pattern-notes"; // v0.8.19.133: under [+]
    add.after(notes);
    /** v0.8.19.133: each way of thinking, "name: description" (shown with [Show descriptions]). */
    function describePatterns() {
        notes.replaceChildren(...THINKING_PATTERNS.map((pattern) => {
            const item = document.createElement("li");
            item.textContent = t("character.consultPatternNoteLine", { name: t(`character.consultPattern${keyOf(pattern)}`), note: t(`character.consultPatternNote${keyOf(pattern)}`) });
            return item;
        }));
    }
    let usable = [];
    let wanted = [];
    /** The rows into the hidden field (after every change). */
    const keep = () => { store.value = JSON.stringify(wanted.map(entryOf)); };
    /** The AI model's pull-down: the models it can use now; a kept one that is not usable now is kept and named. */
    function modelSelect(row) {
        const select = document.createElement("select"); select.className = "consult-model-select"; select.setAttribute("aria-label", t("character.consultModel"));
        const options = usable.map((model) => option(model.id, model.label, model.id === row.model));
        if (!usable.some((model) => model.id === row.model)) options.push(option(row.model, t("character.consultUnavailable", { id: row.model }), true));
        select.append(...options);
        alignModelChoices(select); // v0.8.19.133: the prices' columns (done once the row is on the page)
        followModelIcons(select, companyIn(usable)); // v0.8.19.151: the model's picture, else its company's
        select.addEventListener("change", () => { row.model = select.value; changedHere(row); keep(); });
        return select;
    }
    // v0.8.19.133: `changed` after a choice (the prompt field shown or hidden)
    function patternSelect(row, changed) {
        const select = document.createElement("select"); select.className = "consult-pattern-select"; select.setAttribute("aria-label", t("character.consultPattern"));
        select.append(...THINKING_PATTERNS.map((pattern) => option(pattern, t(`character.consultPattern${keyOf(pattern)}`), pattern === row.pattern)));
        select.addEventListener("change", () => { row.pattern = select.value; changedHere(row); keep(); changed(); });
        return select;
    }
    /** v0.8.19.133: the field of a "custom" row's way of thinking, shown only while Prompt is chosen. */
    function promptInput(row) {
        const field = document.createElement("textarea"); field.className = "consult-prompt"; field.rows = 2; field.value = row.prompt ?? "";
        field.placeholder = t("character.consultPromptPlaceholder"); field.setAttribute("aria-label", t("character.consultPromptLabel")); field.hidden = row.pattern !== "custom";
        field.addEventListener("input", () => { row.prompt = field.value; changedHere(row); keep(); });
        return field;
    }
    /** v0.9.2 (T49): the mark of a row the Character made itself (hidden once it is changed here). */
    function madeMark(row) {
        const mark = document.createElement("span"); mark.className = "consult-made-by-character"; mark.textContent = t("character.consultMadeByCharacter");
        mark.hidden = row.by !== "character";
        row.mark = mark;
        return mark;
    }
    /** v0.9.2 (T49): a row changed here is no longer as the Character made it. */
    function changedHere(row) { delete row.by; if (row.mark) row.mark.hidden = true; }
    function rowElement(row) {
        const item = document.createElement("div"); item.className = "consult-row";
        const remove = document.createElement("button"); remove.type = "button"; remove.className = "small-button danger consult-remove"; remove.textContent = t("common.delete");
        remove.addEventListener("click", () => { wanted = wanted.filter((other) => other !== row); keep(); draw(); });
        const prompt = promptInput(row);
        const showPrompt = () => { prompt.hidden = row.pattern !== "custom"; if (!prompt.hidden) prompt.focus(); };
        item.append(modelSelect(row), patternSelect(row, showPrompt), remove, prompt);
        prompt.before(madeMark(row)); // v0.9.2 (T49): under the row, above the prompt's field
        return item;
    }
    function draw() {
        box.replaceChildren(...wanted.map(rowElement));
        if (!usable.length && !wanted.length) { const note = document.createElement("p"); note.className = "form-note"; note.textContent = t("character.noAvailableModels"); box.append(note); }
        add.disabled = !usable.length;
        count.textContent = wanted.length ? `(${wanted.length})` : "";
    }
    /** [+]: a row of the first AI model, thinking flat; its AI model's pull-down gets the focus. */
    function addRow() {
        wanted.push({ model: usable[0].id, pattern: "flat", prompt: "" });
        keep();
        draw();
        box.lastElementChild.querySelector("select").focus();
    }
    add.addEventListener("click", addRow);
    /** The models it can use now (the same list as the AI model's pull-down). */
    // v0.8.19.133: and the descriptions (the words are loaded by then)
    // v0.8.19.133: each named with its price (modelChoiceLabel)
    function fill(models) { usable = models.map((model) => ({ id: model.id, label: modelChoiceLabel(model, t) + unknownPrice(model, t) })); describePatterns(); draw(); }
    /** The rows as the card keeps them (from the hidden field). */
    function selected() { return JSON.parse(store.value); }
    /** The saved choice of the Character being edited (absent: none). */
    function set(entries) { wanted = (Array.isArray(entries) ? entries : []).map(rowOf).filter(Boolean); keep(); draw(); }
    /** v0.8.19.122: the saved showInnerTalk of the Character being edited. */
    function setShown(value) { show.checked = value === true; }
    const shownField = () => (show.checked ? { showInnerTalk: true } : {});
    /** T49: the saved makeOwnVoices of the Character being edited. */
    function setMakesOwn(value) { own.checked = value === true; }
    const ownField = () => (own.checked ? { makeOwnVoices: true } : {});
    return { fill, set, setShown, setMakesOwn, selected, payload: () => ({ consultModels: selected(), ...ownField(), ...shownField() }) };
}
