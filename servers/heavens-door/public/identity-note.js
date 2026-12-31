/**
 * T335: the line under an identity's confidence and centrality inputs (Heaven's Door, the Acquired Identity window): what
 * the numbers in the inputs make of the identity, said where they are typed. When it is applied is not said: the window opens only
 * while the Character is stopped, and the Character cannot be woken while it is open.
 */

/** Which sentence the numbers get: "core" from the core numbers up, "notCore" below them (or when one is not a number). */
export function identityNoteKey(confidence, centrality, core) {
    return Number.isFinite(confidence) && Number.isFinite(centrality) && confidence >= core.confidence && centrality >= core.centrality ? "core" : "notCore";
}

/** The line itself: it follows the two inputs as they are typed. `core`: the numbers the list answered with. */
export function identityNote({ confidence, centrality, core, t, element }) {
    const note = element("p", "form-note memory-number-note");
    note.setAttribute("aria-live", "polite");
    const unit = (value) => Number(value).toFixed(2);
    const say = () => {
        const key = identityNoteKey(confidence.value === "" ? NaN : Number(confidence.value), centrality.value === "" ? NaN : Number(centrality.value), core);
        note.textContent = t(`records.note.${key}`, { confidence: unit(core.confidence), centrality: unit(core.centrality) });
    };
    confidence.addEventListener("input", say); centrality.addEventListener("input", say);
    say();
    return note;
}
