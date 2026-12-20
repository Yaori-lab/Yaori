// v0.8.19.130 ([Cognition / Memory] and [Detailed settings] as the Embedding model's setting: an [Auto] check box first;
// checked, the fold has the initial settings (those of a new Character) and hides its items). Used by Heaven's Door's editor
// (app.js) and the form that adds a Character (create/app.js), which give what "initial" is (`reset`) and what the fold's settings
// are (`state`, the payload).

/** What a new Character starts with (IC-Source's NEW_CHARACTER_COGNITION; v0.8.22.72: the editor and the page Add a Character both import this one): Recent Episodic, Long-term
 *  Memory and research OFF; Complete Memory ON. */
export const NEW_CHARACTER_COGNITION = Object.freeze({ episodicMemory: false, longTermMemory: false, researchEnabled: false, jsonlDirectAccess: true });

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
 * The [Autonomous research] check box of a form: disabled for an AI, as before; while research is unavailable, unchecked and
 * disabled for every type (a card that had it checked is saved without it).
 */
export function setResearchSwitch(box, ai) {
    if (!AUTONOMOUS_RESEARCH_AVAILABLE) box.checked = false;
    box.disabled = ai || !AUTONOMOUS_RESEARCH_AVAILABLE;
}

/** A check that may throw (a field being typed that is not valid yet): its value, or false. */
export function initialOr(check) {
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
 *  fold's items are hidden (style.css details.auto-on). `follow()` checks it when the fold is at its initial settings (on opening
 *  the form); `reapply()` resets again while checked (a change of the type changes what initial is). */
export function installAutoBox(details, { t, reset, state, after }) {
    const label = document.createElement("label"); label.className = "checkbox-label auto-box";
    const box = document.createElement("input"); box.type = "checkbox"; box.className = "auto-box-input";
    const text = document.createElement("span"); text.dataset.i18n = "character.autoBox"; text.textContent = t("character.autoBox");
    label.append(box, text);
    const hint = document.createElement("p"); hint.className = "note form-note hint-note auto-box-hint"; hint.dataset.i18n = "character.autoBoxHint"; hint.textContent = t("character.autoBoxHint");
    details.querySelector("summary").after(label, hint);
    const draw = () => details.classList.toggle("auto-on", box.checked);
    box.addEventListener("change", () => { if (box.checked) { reset(); after(); } draw(); });
    return {
        follow() { box.checked = atInitial(details, { reset, state, after }); draw(); },
        reapply() { if (box.checked) { reset(); after(); } },
    };
}
