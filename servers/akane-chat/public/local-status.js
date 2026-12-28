// T305 (one could not tell, in the window, the setups that ended from what is still to add, nor what to do with each):
// "Local AI on this PC": each part, its state (usable, not yet, failed) and the button for it: [Change] for a usable part, [Add]
// for one not yet, [See why] and [Again] for one whose last setup failed. A part's button opens that part's own choices in its row
// (the window's local-servers.js openItem); the other parts are not touched. The same file in Akane Chat and Heaven's Door.
import { setNow } from "./auto-setup.js";
import { KEEP_LOADED, lastOptions } from "./local-llm-choice.js";
import { formatLocale } from "./i18n-core.js"; // T291: the one rule of dates on the screens

/** The parts listed, in their order: each with the role it is set by (auto-setup.js setNow) and the note said while it is not set. */
export const STATUS_ITEMS = Object.freeze([
    { id: "llm", key: "statusItemLlm" },
    { id: "text", key: "statusItemText" },
    { id: "vision", key: "statusItemVision", note: "statusNoteVision" },
    { id: "sparse", key: "statusItemSparse" },
    { id: "judge", key: "statusItemJudge", role: "decision", note: "statusNoteJudge" },
    { id: "image", key: "statusItemImage", note: "statusNoteImage" },
    { id: "search", key: "statusItemSearch", note: "statusNoteSearch" },
]);

/**
 * Each part's state by what is set now (local-current's roles, the diagnosis' llama.roles for the judge) and the last run kept
 * (the diagnosis' `state.results`): "usable", "failed" (not usable, its last run failed) or "none". null when what is set now is
 * not known (nothing is listed then).
 */
/**
 * What [Add], [Change] or [Again] of item `id` chooses in "Choose yourself": the window's part it is in, and the boxes of that part
 * checked (only its own; the speech AI keeps its candidates, the other items choose none).
 */
export function openedChoice(id) {
    const part = { llm: "llm", search: "llm", judge: "llm", text: "embedding", vision: "embedding", sparse: "embedding", image: "image" }[id];
    const boxes = { search: id === "search", decision: id === "judge", embedding: id === "text", sparse: id === "sparse", vlEmbedding: id === "vision" };
    return { part, boxes, candidates: id === "llm" };
}
export function itemStates(found, current) {
    const set = setNow(found, current);
    if (!set) return null;
    const { results } = found.state; // setup-state.js: {} when nothing is kept
    return Object.fromEntries(STATUS_ITEMS.map((item) => {
        const usable = set[item.role ?? item.id] === true;
        return [item.id, usable ? "usable" : results[item.id]?.ok === false ? "failed" : "none"];
    }));
}

/** The choices of a run that sets nothing up but what it is given (ui-backend.js planSteps: every part not enabled). */
const NOTHING_CHOSEN = Object.freeze({
    embedding: { enabled: false }, sparse: { enabled: false }, vlEmbedding: { enabled: false }, llm: { enabled: false },
    catalog: { enabled: false, ids: [] }, image: { enabled: false }, search: { enabled: false }, decision: { enabled: false },
});
/**
 * When "Used from other PCs on the LAN" is changed to `lan`: the run that sets the usable parts up again with it, each with the
 * choices it was set up with (setup-state.js keeps them: its files are not fetched again, its server is stopped and started
 * again). `ids`: the parts set up again; `left`: the usable parts whose choices are not kept (set up before they were): those
 * take the change at their own [Change]. null when nothing is usable or what is set now is not known.
 */
export function lanChoices(found, current, lan) {
    const states = itemStates(found, current);
    const usable = states ? STATUS_ITEMS.filter((item) => states[item.id] === "usable").map((item) => item.id) : [];
    if (!usable.length) return null;
    const { results } = found.state;
    const ids = usable.filter((id) => results[id]?.choices), left = usable.filter((id) => !results[id]?.choices);
    const kept = ids.map((id) => results[id]).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)); // the newest last: its llama.cpp build
    const choices = Object.assign({}, NOTHING_CHOSEN, ...kept.map((run) => run.choices), { installer: lastOptions(found).installer, keepLoaded: KEEP_LOADED, lan });
    return { choices: ids.length ? choices : null, ids, left };
}
/** The names of parts of the list (`ids`), as the window says them, joined. */
export function itemNames(w, ids) {
    return new Intl.ListFormat(formatLocale(), { type: "conjunction" }).format(ids.map((id) => w(STATUS_ITEMS.find((item) => item.id === id).key)));
}

/** What a usable part is set with, as the window says it (its models, its server), by part. */
const labels = (servers) => (servers ?? []).map((server) => server.label).join(", ");
const embeddingLabels = (role) => (found, current) => labels((current?.embedding?.servers ?? []).filter((server) => server.role === role));
const USABLE_TEXT = Object.freeze({
    llm: (found, current) => labels(current?.llm?.servers),
    text: embeddingLabels("text"), vision: embeddingLabels("vision"), sparse: embeddingLabels("sparse"),
    judge: (found) => found?.sizes?.decision?.label ?? "",
    image: (found, current) => labels(current?.image?.servers),
    search: (found, current) => current?.llm?.searchUrl ?? "",
});
function usableText(item, found, current) { return USABLE_TEXT[item.id](found, current); }
/** The kind of a failed run (setup-state.js keeps it with every failed run) as the words' keys name it ("Memory", ...). */
function whyKind(result) { return result.why[0].toUpperCase() + result.why.slice(1); }
/** The time of a part's last run, in the screen's language (formatLocale: Gregorian, ASCII digits); "" when not known. */
function runTime(at) {
    const time = new Date(at ?? "");
    if (Number.isNaN(time.getTime())) return "";
    return new Intl.DateTimeFormat(formatLocale(), { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(time);
}

/**
 * The list ("Local AI on this PC"): `w` the window's words, `el` its maker of elements, `actions` the window's ({ open(item), why(item) }).
 * show(found, current) lists the parts; slot(id) is the place under a part's row where its choices are opened.
 */
export function localStatusBox({ w, el, actions }) {
    const box = el("section", "local-servers-section local-status");
    box.hidden = true;
    const table = el("table", "local-status-table");
    box.append(el("h3", "local-servers-section-title", w("statusTitle")), table, el("p", "form-note local-servers-hint", w("statusHint")));
    const slots = {};
    const act = (key, run) => { const node = el("button", "small-button", w(key)); node.type = "button"; node.addEventListener("click", run); return node; };
    function row(item, state, found, current) {
        const tr = el("tr", `local-status-row local-status-${state}`);
        tr.dataset.item = item.id;
        const result = found.state.results[item.id];
        const kind = state === "failed" ? whyKind(result) : "";
        const note = state === "usable" ? usableText(item, found, current) : state === "failed" ? w("statusFailedWhen", { why: w(`statusWhy${kind}`), time: runTime(result.at) }) : item.note ? w(item.note) : "";
        const buttons = el("td", "local-status-actions");
        const why = state === "failed" ? whyRow(kind, result) : null;
        if (state === "usable") buttons.append(act("statusChange", () => actions.open(item.id)));
        else if (state === "failed") buttons.append(act("statusWhy", () => { why.hidden = !why.hidden; }), act("statusAgain", () => actions.open(item.id)));
        else buttons.append(act("statusAdd", () => actions.open(item.id)));
        const cell = (text, className) => el("td", className, text);
        tr.append(cell(w(item.key), "local-status-name"), cell(w(`status${state[0].toUpperCase()}${state.slice(1)}`), "local-status-state"), cell(note, "form-note local-status-note"), buttons);
        const open = el("tr", "local-status-open"); open.hidden = true;
        const place = el("td"); place.colSpan = 4; open.append(place);
        slots[item.id] = { row: open, place };
        return [tr, why, open].filter(Boolean);
    }
    /** [See why]'s row (hidden until pressed): what to do about the kind of failure, the line that said it, and the folder of the logs. */
    function whyRow(kind, result) {
        const tr = el("tr", "local-status-why"); tr.hidden = true;
        const td = el("td"); td.colSpan = 4;
        td.append(el("p", "form-note", w(`statusDo${kind}`)));
        if (result?.detail) td.append(el("p", "form-note local-status-detail", result.detail));
        td.append(act("openLogs", () => actions.why()));
        tr.append(td);
        return tr;
    }
    function show(found, current) {
        const states = itemStates(found, current);
        box.hidden = !states;
        if (!states) return;
        table.replaceChildren(...STATUS_ITEMS.flatMap((item) => row(item, states[item.id], found, current)));
    }
    return { box, show, slot: (id) => slots[id] ?? null };
}
