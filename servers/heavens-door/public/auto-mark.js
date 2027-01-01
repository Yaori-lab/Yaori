// v0.8.19.130 ([Cognition / Memory] and [Detailed settings] as the Embedding model's setting: an [Auto] check box first;
// checked, the fold has the initial settings (those of a new Character) and hides its items). Used by Heaven's Door's editor
// (app.js) and the form that adds a Character (create/app.js), which give what "initial" is (`reset`) and what the fold's settings
// are (`state`, the payload).

/** What a new Character starts with (IC-Source's NEW_CHARACTER_COGNITION; v0.8.22.72: the editor and the page Add a Character both import this one): Recent Episodic, Long-term
 *  and Complete Memory ON; research OFF (T340: the two memories started OFF until then). */
export const NEW_CHARACTER_COGNITION = Object.freeze({ episodicMemory: true, longTermMemory: true, researchEnabled: false, jsonlDirectAccess: true });

/**
 * v0.8.22.73 (Q15-A): Long-term Memory is made from the episodes of Recent Episodic Memory (Mid-term Memory), so it is on only
 * with it (the Character refuses a card with the one on and the other off: cognition.ts withLongTermEpisodes). Turning
 * Long-term Memory on turns Recent Episodic Memory on; turning Recent Episodic Memory off turns Long-term Memory off.
 */
export function linkMemorySwitches(episodic, longTerm) {
    longTerm.addEventListener("change", () => alignMemorySwitches(episodic, longTerm));
    episodic.addEventListener("change", () => { if (!episodic.checked) longTerm.checked = false; });
}
/** Long-term Memory on brings Recent Episodic Memory on (also for settings filled from a card that has the one without the other). */
export function alignMemorySwitches(episodic, longTerm) {
    if (longTerm.checked) episodic.checked = true;
}

/** v0.8.19.217: autonomous research is not finished (src/cognition.ts has the same value: no Character researches). true when it is finished.
 *  v0.8.19.229 (stage 2 of the redesign): available again. */
export const AUTONOMOUS_RESEARCH_AVAILABLE = true;

/** v0.8.19.229: the research temperament (src/cognition.ts): its two settings, each 0-1 in a number field. */
const RESEARCH_TEMPERAMENT = Object.freeze([["counterEvidenceSeeking", "#character-counter-evidence"], ["curiosityBreadth", "#character-curiosity-breadth"]]);
/** v0.8.19.229: a setting's default: 0.5; looking for counter-evidence 1 for an AI and a Synthetic (src/cognition.ts researchTemperamentDefault). */
export function temperamentDefault(key, type) { return key === "counterEvidenceSeeking" && (type === "ai" || type === "synthetic") ? 1 : 0.5; }
/** v0.8.19.229: the fields shown only while research is on (as the threshold). */
export function setTemperamentHidden(root, hidden) {
    for (const [, id] of RESEARCH_TEMPERAMENT) root.querySelector(`${id}-field`).hidden = hidden;
}
/** v0.8.19.229: the fields filled from the card's cognition (the type's default where it has none). */
export function fillResearchTemperament(root, cognition, type) {
    for (const [key, id] of RESEARCH_TEMPERAMENT) root.querySelector(id).value = String(typeof cognition?.[key] === "number" ? cognition[key] : temperamentDefault(key, type));
}
/** v0.8.19.229: the fields as the card's cognition (a default is not written); a value that is not 0-1 throws `message(key)`. */
export function researchTemperamentPayload(root, type, message) {
    const out = {};
    for (const [key, id] of RESEARCH_TEMPERAMENT) {
        const text = root.querySelector(id).value, value = Number(text);
        if (!text.trim() || !Number.isFinite(value) || value < 0 || value > 1) throw new Error(message(key));
        if (value !== temperamentDefault(key, type)) out[key] = value;
    }
    return out;
}
/** v0.8.19.231 (stage 3b of the redesign): how hard an inconvenient memory is to recall (src/cognition.ts RECALL_AVOIDANCE_KEYS), each 0-1. */
const RECALL_AVOIDANCE = Object.freeze([["recallAvoidSelfImage", "#character-recall-avoid-self-image"], ["recallAvoidValues", "#character-recall-avoid-values"],
    ["recallAvoidBeliefs", "#character-recall-avoid-beliefs"], ["recallAvoidPain", "#character-recall-avoid-pain"], ["recallAvoidShame", "#character-recall-avoid-shame"]]);
/** v0.8.19.231: their default: 0 for an AI and a Synthetic, else 0.5 (src/cognition.ts recallAvoidanceDefault). */
export function avoidanceDefault(type) { return type === "ai" || type === "synthetic" ? 0 : 0.5; }
/** v0.8.19.231: the fields filled from the card's cognition (the type's default where it has none). */
export function fillRecallAvoidance(root, cognition, type) {
    for (const [key, id] of RECALL_AVOIDANCE) root.querySelector(id).value = String(typeof cognition?.[key] === "number" ? cognition[key] : avoidanceDefault(type));
}
/** v0.8.19.231: the fields as the card's cognition (a default is not written); a value that is not 0-1 throws `message`. */
export function recallAvoidancePayload(root, type, message) {
    const out = {};
    for (const [key, id] of RECALL_AVOIDANCE) {
        const text = root.querySelector(id).value, value = Number(text);
        if (!text.trim() || !Number.isFinite(value) || value < 0 || value > 1) throw new Error(message);
        if (value !== avoidanceDefault(type)) out[key] = value;
    }
    return out;
}
/** v0.8.19.233 (stage 4a of the redesign): the association depth (src/cognition.ts associationDepth), 0-1, 0.5 by default. */
export function fillAssociationDepth(root, cognition) {
    root.querySelector("#character-association-depth").value = String(typeof cognition?.associationDepth === "number" ? cognition.associationDepth : 0.5);
}
/** v0.8.19.233: the field as the card's cognition (0.5 is not written); a value that is not 0-1 throws `message`. */
export function associationDepthPayload(root, message) {
    const text = root.querySelector("#character-association-depth").value, value = Number(text);
    if (!text.trim() || !Number.isFinite(value) || value < 0 || value > 1) throw new Error(message);
    return value === 0.5 ? {} : { associationDepth: value };
}
/**
 * T210: the searches of one utterance (src/cognition.ts webSearchLimit). The field is shown while [External memory (Web Search /
 * Attachments)] is checked and the AI model takes the number: the server gives such a model its default and range
 * (webSearchLimitDefault, webSearchLimitMin, webSearchLimitMax: src/cognition.ts webSearchLimitOffer, the range the card is read
 * with); a model without them searches by its own rule, and the field is not shown.
 */
function webSearchLimitShown(root, model) {
    return root.querySelector("#character-web-search").checked && model?.webSearchLimitDefault !== undefined;
}
/**
 * T210: the card's number as it was given to the form, kept while the field is not shown. T261: in a hidden form field of the fold
 * (#character-web-search-limit-card), so that what the fold's [Auto] check resets on opening (atInitial) is put back with it.
 */
function cardLimitField(root) { return root.querySelector("#character-web-search-limit-card"); }
function keepCardLimit(root, limit) { cardLimitField(root).value = limit === undefined ? "" : String(limit); }
/** T210: the card's number, else the model's default (empty for a model that takes none). */
export function fillWebSearchLimit(root, cognition, model) {
    const field = root.querySelector("#character-web-search-limit");
    keepCardLimit(root, cognition?.webSearchLimit);
    field.value = String(cognition?.webSearchLimit ?? model?.webSearchLimitDefault ?? "");
}
/** T210: shows or hides the field for the model and the Web search switch now, with the model's range; shown empty (the model changed), it has the model's default. */
export function showWebSearchLimit(root, model) {
    const shown = webSearchLimitShown(root, model), field = root.querySelector("#character-web-search-limit");
    root.querySelector("#character-web-search-limit-field").hidden = !shown;
    if (!shown) return;
    field.min = String(model.webSearchLimitMin); field.max = String(model.webSearchLimitMax);
    if (!field.value.trim()) field.value = String(model.webSearchLimitDefault);
}
/**
 * T210: the field as the card's cognition: while it is not shown, the card's number as it was (unchanged); nothing at the model's
 * default; not an integer in the model's range throws `message`.
 */
export function webSearchLimitPayload(root, model, message) {
    if (!webSearchLimitShown(root, model)) {
        const kept = cardLimitField(root).value;
        return kept === "" ? {} : { webSearchLimit: Number(kept) };
    }
    const text = root.querySelector("#character-web-search-limit").value, value = Number(text);
    if (!text.trim() || !Number.isInteger(value) || value < model.webSearchLimitMin || value > model.webSearchLimitMax) throw new Error(message);
    return value === model.webSearchLimitDefault ? {} : { webSearchLimit: value };
}
/**
 * T210 (after a save): the number the card now has is the one kept while the field is not shown, so a page that stays open after
 * [Save] keeps it on the next save. `cognition` is what was sent (none: the card's cognition was not sent, and stays as it was).
 */
export function keepSavedWebSearchLimit(root, cognition) {
    if (!cognition) return;
    keepCardLimit(root, cognition.webSearchLimit);
}
/**
 * The [Autonomous research] check box of a form: disabled for an AI, as before; while research is unavailable, unchecked and
 * disabled for every type (a card that had it checked is saved without it).
 */
export function setResearchSwitch(box, ai) {
    if (!AUTONOMOUS_RESEARCH_AVAILABLE) box.checked = false;
    box.disabled = ai || !AUTONOMOUS_RESEARCH_AVAILABLE;
}

/** A check that may throw (a field being typed that is not valid yet): its value, or false. */
function initialOr(check) {
    try { return check(); } catch { return false; }
}

/** Whether the fold's settings are its initial ones: `state()` now and after `reset()` are the same. The fold's fields are put back
 *  as they were afterwards (file fields are left alone), then `after()` (the page draws what depends on them). */
export function atInitial(details, { reset, state, after }) {
    const fields = [...details.querySelectorAll("input, select, textarea")].filter((field) => field.type !== "file");
    const saved = fields.map((field) => [field, field.checked, field.value]);
    const now = initialOr(() => JSON.stringify(state()));
    reset();
    const initial = initialOr(() => JSON.stringify(state()));
    for (const [field, checked, value] of saved) { field.checked = checked; field.value = value; }
    after();
    return now !== false && now === initial;
}

/** The [Auto] check box right under the fold's title (with its description, shown with [Show descriptions]). Checked: `reset()` and the
 *  fold's items are hidden (style.css details.auto-on). `follow()` checks it on opening the form: when the fold is at its initial settings
 *  and, where the settings say whether they were saved with it (`saved`, A98-01), they were: values that are the initial ones by chance do
 *  not check it. `reapply()` resets again while checked (a change of the type changes what initial is). */
export function installAutoBox(details, { t, reset, state, after, saved = () => true }) {
    const label = document.createElement("label"); label.className = "checkbox-label auto-box";
    const box = document.createElement("input"); box.type = "checkbox"; box.className = "auto-box-input";
    const text = document.createElement("span"); text.dataset.i18n = "character.autoBox"; text.textContent = t("character.autoBox");
    label.append(box, text);
    const hint = document.createElement("p"); hint.className = "note form-note hint-note auto-box-hint"; hint.dataset.i18n = "character.autoBoxHint"; hint.textContent = t("character.autoBoxHint");
    details.querySelector("summary").after(label, hint);
    const draw = () => details.classList.toggle("auto-on", box.checked);
    box.addEventListener("change", () => { if (box.checked) { reset(); after(); } draw(); });
    return {
        follow() { box.checked = atInitial(details, { reset, state, after }) && saved(); draw(); },
        reapply() { if (box.checked) { reset(); after(); } },
        checked() { return box.checked; }, // T339: what a save says of the fold ([Auto] of Cognition / Memory: the AI model follows the default)
    };
}
