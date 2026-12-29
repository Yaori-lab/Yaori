// T305 (one could not tell, in the window, the setups that ended from what is still to add, nor what to do with each):
// "Local AI on this PC": each part, its state (usable, not yet, failed) and the button for it: [Change] for a usable part, [Add]
// for one not yet, [See why] and [Again] for one whose last setup failed. A part's button opens that part's own choices in its row
// (the window's local-servers.js openItem); the other parts are not touched. The same file in Akane Chat and Heaven's Door.
import { setNow } from "./auto-setup.js";
import { KEEP_LOADED, lastOptions } from "./local-llm-choice.js";
import { hostOfUrl, isThisPcHost } from "./local-label.js";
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
 * (the diagnosis' `state.results`): "failed" (its last run failed, set or not: A77-01), "usable" (set) or "none". null when what is set now is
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
        if (results[item.id]?.ok === false) return [item.id, "failed"]; // A77-01: its last run failed, set before or not (its reason shown)
        return [item.id, set[item.role ?? item.id] === true ? "usable" : "none"];
    }));
}

/** The choices of a run that sets nothing up but what it is given (ui-backend.js planSteps: every part not enabled). */
const NOTHING_CHOSEN = Object.freeze({
    embedding: { enabled: false }, sparse: { enabled: false }, vlEmbedding: { enabled: false }, llm: { enabled: false },
    catalog: { enabled: false, ids: [] }, image: { enabled: false }, search: { enabled: false }, decision: { enabled: false },
});
/**
 * When "Used from other PCs on the LAN" is changed to `lan`: the run that sets this PC's parts up again with it (the parts set
 * whose servers are all this PC's, a part whose last run failed too: A77-01, A77-02), each with the choices it was set up with
 * (setup-state.js keeps them, a failed run those of the run before it: its files are not fetched again, its server is stopped and
 * started again), each llama-server on the build it runs (A77-03), without the models no longer offered (A78-01). `ids`: the
 * parts set up again; `left`: those whose choices are not kept (set up before they were): those take the change at their own
 * [Change]; `retired`: those with only models no longer offered, left as they are. null when there is none or what is set now is
 * not known.
 */
export function lanChoices(found, current, lan) {
    const set = setNow(found, current);
    // A77-01: a part set whose last run failed is set up again too; A77-02: only the parts whose servers are this PC's
    const parts = set ? STATUS_ITEMS.filter((item) => set[item.role ?? item.id] === true && onThisPc(item.id, current)).map((item) => item.id) : [];
    if (!parts.length) return null;
    const { results } = found.state;
    const kept = parts.filter((id) => results[id]?.choices), left = parts.filter((id) => !results[id]?.choices);
    const offered = Object.fromEntries(kept.map((id) => [id, offeredOnly(results[id].choices, found)]));
    const ids = kept.filter((id) => offered[id]), retired = kept.filter((id) => !offered[id]); // A78-01
    // A77-03: each llama-server stays on the build it runs ("keep": ui-backend.js llamaArgs gives none), whichever part was set up last
    const choices = Object.assign({}, NOTHING_CHOSEN, ...ids.map((id) => offered[id]), { llama: { kind: "keep" }, installer: lastOptions(found).installer, keepLoaded: KEEP_LOADED, lan });
    return { choices: ids.length ? choices : null, ids, left, retired };
}
/**
 * A78-01 (a model set up before it left the lists of what is offered made the whole change refused): a part's kept choices
 * without the models no longer offered (the Ollama candidates, the balancer's candidates, the picture models) — those the window's detection does not list, the lists ui-backend.js checks a run
 * against — which are never set up (fetched) again; null when nothing of the part is offered any more (the part is left as it is:
 * its files, its URL, a picture model's content filter).
 */
function offeredOnly(choices, found) {
    const offeredLlm = (id) => (found.llmCatalog ?? []).some((item) => item.id === id && item.tag);
    const out = { ...choices };
    if (out.catalog?.enabled) {
        const ids = out.catalog.ids.filter(offeredLlm);
        out.catalog = ids.length ? { ...out.catalog, ids } : { enabled: false, ids: [] };
    }
    if (out.llm?.enabled && Array.isArray(out.llm.candidates)) out.llm = offeredBalanced(out.llm, offeredLlm);
    if (out.image?.enabled) out.image = offeredImage(out.image, found);
    return Object.values(out).some((choice) => choice?.enabled) ? out : null;
}
/** The speech AI on every GPU (the balancer: its `candidates`) with only the candidates still offered; not enabled when none is. */
function offeredBalanced(llm, offered) {
    const candidates = llm.candidates.filter(offered);
    return candidates.length ? { ...llm, candidates } : { enabled: false };
}
/** The image choice with only the picture models still offered (a file of one's own and a URL always are); not enabled when none is. */
function offeredImage(image, found) {
    const offered = (source) => source === undefined || source === "file" || source === "url" || (found.imageCatalog ?? []).some((item) => item.id === source);
    const models = (Array.isArray(image.models) && image.models.length ? image.models : [{ modelSource: image.modelSource, model: image.model }]).filter((pick) => offered(pick.modelSource));
    return models.length ? { ...image, models, modelSource: models[0].modelSource, model: models[0].model } : { enabled: false };
}
/** Whether a URL is this PC's (local-label.js: the screens' one rule of the host and of this PC's names). */
const hereUrl = (url) => isThisPcHost(hostOfUrl(url));
/** A77-02 (a part used from another PC's server was set up here again over its URL): whether every server part `id` is set with is this PC's. */
function onThisPc(id, current) {
    if (id === "judge") return true; // set by this PC's launch.json (the diagnosis' llama.roles)
    if (id === "search") return hereUrl(current.llm?.searchUrl ?? "");
    const servers = SERVERS_OF[id](current);
    return servers.length > 0 && servers.every((server) => hereUrl(server.baseUrl));
}
/**
 * The URL each usable part of this PC is used at from the other PCs of the LAN ([{ id, url }]: its server's URL with this PC's
 * first LAN address, as ui-backend.js serverUrls says it after a run), while "Used from other PCs on the LAN" is checked (the
 * box kept: setup-state.js); none for a part another PC serves, nor for the judge (no URL: the speech AI's server uses it).
 */
export function lanUrls(found, current) {
    const address = found?.lan?.[0];
    const states = address && found.state?.options?.lan ? itemStates(found, current) : null;
    if (!states) return [];
    return LAN_PARTS.filter((id) => states[id] === "usable" && onThisPc(id, current))
        .flatMap((id) => [...new Set(urlsOf(id, current))].map((url) => ({ id, url: onAddress(url, address) })));
}
const LAN_PARTS = Object.freeze(["llm", "text", "vision", "sparse", "image", "search"]);
const urlsOf = (id, current) => (id === "search" ? [current.llm.searchUrl] : SERVERS_OF[id](current).map((server) => server.baseUrl));
/** `url` with `address` for its host (its port and path kept). */
function onAddress(url, address) {
    const { host, port } = new URL(url);
    return url.replace(host, port ? `${address}:${port}` : address);
}
/** The choices that set the parts `ids` up again, each with the choices it was set up with (the newest run last: its llama.cpp build), with "Used from other PCs on the LAN" `lan`. */
function keptChoicesOf(found, ids, lan) {
    const kept = ids.map((id) => found.state.results[id]).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    return Object.assign({}, NOTHING_CHOSEN, ...kept.map((run) => run.choices), { installer: lastOptions(found).installer, keepLoaded: KEEP_LOADED, lan });
}
/**
 * T311: the rows of one [Update all] in runs one after another: a run sets up one model of a part (its own size or image model,
 * row.choices), so two models of the same part (the speech AI's 9B and 27B) go in two runs.
 */
export function updateBatches(rows) {
    const batches = [];
    for (const row of rows) {
        const parts = Object.keys(row.choices ?? {});
        const batch = batches.find((one) => !one.some((other) => Object.keys(other.choices ?? {}).some((part) => parts.includes(part))));
        if (batch) batch.push(row); else batches.push([row]);
    }
    return batches;
}
/**
 * T311 ([Update] of the window's updates, local-updates.js): the run that updates `rows`: the parts they belong to set up again with
 * the choices each was set up with and the LAN as it was chosen, what only an update asks (row.choices: SearXNG's pull, BGE-M3's
 * upgrade) and `update` (the rows' ids: what the run keeps until it works). { choices } or, when a part has no choices kept, { missing }.
 */
export function updateChoices(found, rows) {
    const parts = [...new Set(rows.flatMap((row) => row.parts))];
    const missing = parts.filter((id) => !found?.state?.results[id]?.choices);
    if (missing.length || !parts.length) return { missing };
    const choices = keptChoicesOf(found, parts, lastOptions(found).lan === true);
    for (const row of rows) for (const [part, more] of Object.entries(row.choices)) choices[part] = { ...choices[part], ...more };
    return { choices: { ...choices, update: { ids: rows.map((row) => row.id) } } };
}
/** Names joined as the screen's language joins them ("A, B and C"; formatLocale). */
export const namesJoined = (names) => new Intl.ListFormat(formatLocale(), { type: "conjunction" }).format(names);
/** The names of parts of the list (`ids`), as the window says them, joined. */
export function itemNames(w, ids) {
    return namesJoined(ids.map((id) => w(STATUS_ITEMS.find((item) => item.id === id).key)));
}

/** The servers a part of local-current is set with now, by part (the judge is set by launch.json, the Web search by a URL). */
const embeddingServers = (role) => (current) => (current?.embedding?.servers ?? []).filter((server) => server.role === role);
const SERVERS_OF = Object.freeze({
    llm: (current) => current?.llm?.servers ?? [],
    text: embeddingServers("text"), vision: embeddingServers("vision"), sparse: embeddingServers("sparse"),
    image: (current) => current?.image?.servers ?? [],
});
/** What a usable part is set with, as the window says it (its models, its server), by part. */
const labels = (servers) => servers.map((server) => server.label).join(", ");
const serverLabels = (id) => (found, current) => labels(SERVERS_OF[id](current));
const USABLE_TEXT = Object.freeze({
    llm: serverLabels("llm"), text: serverLabels("text"), vision: serverLabels("vision"), sparse: serverLabels("sparse"), image: serverLabels("image"),
    judge: (found) => found?.sizes?.decision?.label ?? "",
    search: (found, current) => current?.llm?.searchUrl ?? "",
});
function usableText(item, found, current) { return USABLE_TEXT[item.id](found, current); }
/** The kind of a failed run (setup-state.js keeps it with every failed run) as the words' keys name it ("Memory", ...). */
function whyKind(result) { return result.why[0].toUpperCase() + result.why.slice(1); }
/** A time (a part's last run, an update's check) in the screen's language (formatLocale: Gregorian, ASCII digits), month-day and, `withTime`, hour:minute; "" when not known. */
export function runTime(at, withTime = true) {
    const time = new Date(at ?? "");
    if (Number.isNaN(time.getTime())) return "";
    return new Intl.DateTimeFormat(formatLocale(), { month: "2-digit", day: "2-digit", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}) }).format(time);
}

/**
 * The list ("Local AI on this PC"): `w` the window's words, `el` its maker of elements, `actions` the window's ({ open(item), why(item) }).
 * show(found, current) lists the parts; slot(id) is the place under a part's row where its choices are opened.
 */
export function localStatusBox({ w, el, actions }) {
    const box = el("section", "local-servers-section local-status");
    box.hidden = true;
    const table = el("table", "local-status-table");
    const lanNote = el("div", "form-note local-status-lan"); // the URLs of the LAN (lanUrls)
    box.append(el("h3", "local-servers-section-title", w("statusTitle")), table, lanNote, el("p", "form-note local-servers-hint", w("statusHint")));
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
        const urls = lanUrls(found, current);
        lanNote.hidden = !urls.length;
        const name = (id) => w(STATUS_ITEMS.find((item) => item.id === id).key);
        lanNote.replaceChildren(...(urls.length ? [el("p", "", w("statusLanUrls")), ...urls.map(({ id, url }) => el("p", "local-status-detail", `${name(id)}: ${url}`))] : []));
    }
    return { box, show, slot: (id) => slots[id] ?? null };
}
