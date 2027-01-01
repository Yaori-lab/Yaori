// v0.8.19.225 (in place of update.cmd / update.sh, an update icon right of Settings in the menu): the icon's mark (the
// red "!" of the chat list) while a newer version is published (Akane Chat asks GitHub when it starts and every day at 5:00), and
// its window: the version here and the latest one, [Check again], [Update] (the Launcher's update: it downloads the latest
// version, updates this folder and starts it again, on a screen of its own, to which this tab moves). T191: the mark also while
// Yaori Lab's model catalog has an AI model this installation has not, and the window lists those with [Add] (model-catalog.ts),
// and while a Character uses an AI model the catalog marks retired (the window names them).
import { isThisPc } from "./app-window.js"; // T275
import { modelChoiceColumns } from "./model-price.js"; // T191: an offered AI model's price, as the pull-downs show it
import { askScreenTimeZone, screenTime } from "./screen-clock.js"; // T330: times in the zone of all chats and the UI language (T291: Gregorian, ASCII digits)
const MARK_EVERY_MS = 10 * 60_000; // the mark follows the check of 5:00 while the page stays open
/** T275: how often a phone or a tablet asks how the update on the PC goes. */
export const BACK_EVERY_MS = 3000;
/** T275: where a tab keeps, over its loading again, the log of an update that failed after it had stopped this tab's chat. */
const FAILED_KEY = "yaori-update-failed";
/** T275: how long Yaori may not answer before the phone or the tablet says to look at the PC (an update takes a few minutes). */
export const SILENT_AT_MOST_MS = 10 * 60_000;
/** A592-01: how long one question (its answer and its body) may take before it counts as Yaori not answering. */
export const ASK_AT_MOST_MS = 10_000;

/**
 * T275: the update's record as Akane Chat answers it (GET /api/admin/update/run): { run }; { error } when Akane Chat answers that it
 * cannot read the record (R10: said, not taken for silence) or that the update did not start (`answer`: what it said, its code and
 * the log it names); null while Yaori does not answer.
 */
async function askUpdateRun(fetchFn, timeout) {
    // A592-01: the question and the reading of its body end after ASK_AT_MOST_MS (a connection that hangs is Yaori not answering)
    const signal = timeout(ASK_AT_MOST_MS);
    let response, body;
    try {
        response = await fetchFn("/api/admin/update/run", { cache: "no-store", signal });
        body = await response.json().catch((error) => { if (signal.aborted) throw error; return {}; });
    } catch { return null; }
    return response.ok ? { run: body.run ?? null } : { error: body.error || `HTTP ${response.status}`, answer: body };
}
/**
 * T275: what an answer of the update's record means for the page that started the update: "reload", "failed", "screen" (the update's own, for a page that can go there: `toScreen`) or "" (asked again).
 * `seen`: the start of this page's update (the first record answered: it was written before the update was answered) and whether
 * Yaori has stopped answering since. A592-01 (0.9.59.2 audit): an answer after a silence is read as any other (a Wi-Fi that dropped
 * for a moment is not a restart): this update failed (also when the one before it was started again), its log is told; done, the page
 * is loaded again; still running, it is followed on. Another update's record after a silence: this one ended, the page is loaded again.
 */
function updateAnswerMeans(run, seen, toScreen) {
    if (toScreen && run.state === "running" && run.url) return "screen";
    seen.begun ??= run.startedAt;
    if (run.startedAt !== seen.begun) return seen.stopped ? "reload" : ""; // another update's record
    if (run.state === "failed") return "failed";
    return run.state === "done" ? "reload" : "";
}
/**
 * T275: the update's own screen is the Launcher's, on this PC only (127.0.0.1). A phone or a tablet on the LAN (and the app on its home
 * screen, which has no Back) stays on this page and asks Akane Chat for the update's record (GET /api/admin/update/run) every few
 * seconds (updateAnswerMeans): the update done, the page is loaded again; failed, `failed(logFile)`; the record not read (Akane Chat's
 * error), `unreadable(message)`; Yaori not answering for SILENT_AT_MOST_MS, `silent()` (once; it goes on asking).
 * A592-01: `begun`, the start of an update already running when the page was loaded; `timeout`, the end of a question.
 * `screen(url)`: on this PC, the update's own screen once it has one (an update that took long to begin): the tab moves there, and
 * nothing more is asked.
 */
export async function followUpdateElsewhere({ failed, unreadable, silent, screen = null, begun = null, ...given }) {
    const { fetchFn, now, wait, reload, timeout } = { ...FOLLOW_DEFAULTS, ...given };
    const seen = { begun, stopped: false };
    let lastAnswer = now(), told = false;
    for (;;) {
        await wait(BACK_EVERY_MS);
        const answer = await askUpdateRun(fetchFn, timeout);
        if (answer === null) {
            seen.stopped = true;
            if (!told && now() - lastAnswer >= SILENT_AT_MOST_MS) { told = true; silent(); }
            continue;
        }
        if (answer.error) { unreadable(answer.error, answer.answer); return; }
        lastAnswer = now();
        const act = answer.run && { screen: ({ url }) => screen(url), reload: () => reload(), failed: ({ logFile }) => failed(logFile) }[updateAnswerMeans(answer.run, seen, Boolean(screen))]; // no record yet: asked again
        if (act) { act(answer.run); return; }
    }
}
/**
 * A592-01: whether an update runs on the PC when the page is loaded: { begun } (its start) while one runs; { error } when Akane
 * Chat answers that it cannot read the record (R10: said, not taken for none); null when none runs or Yaori does not answer.
 */
export async function updateRunningElsewhere(given = {}) {
    const { fetchFn, timeout } = { ...FOLLOW_DEFAULTS, ...given };
    const answer = await askUpdateRun(fetchFn, timeout);
    if (!answer) return null;
    if (answer.error) return answer;
    return answer.run?.state === "running" ? { begun: answer.run.startedAt } : null;
}
/** What followUpdateElsewhere uses unless a test gives its own (A592-01: R24, by its parts). */
const FOLLOW_DEFAULTS = {
    fetchFn: (...args) => fetch(...args), now: () => Date.now(), wait: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
    reload: () => window.location.reload(), timeout: (ms) => AbortSignal.timeout(ms),
};

/** T191: an offered AI model's line, in the AI model pull-downs' form (model-price.js modelChoiceColumns: the price now, a flat rate's monthly range, a contract), with its service after the name. */
export function catalogModelText(model, t) {
    const [name, ...price] = modelChoiceColumns(model, (key, values) => t(`characterEditor.${key}`, values));
    return `${name} - ${model.provider}${price.join("")}`;
}
/** T191: what a service's own AI model has apart from the catalog's ones, for its line while the explanations are shown ("" for the catalog's). */
function listedNote(model, t) {
    return model.listed ? [t("update.modelTry"), ...(model.listed.efforts ? [] : [t("update.modelNoEfforts")])].join(" ") : "";
}
/** Whether the model catalog asks something of the user: an AI model of Yaori Lab's to add (not one only its service lists), Characters to hand one to again, or Characters on a retired one (the mark shows). */
export const catalogAsks = (catalog) => ["offered", "unhanded", "retired"].some((list) => catalog?.[list]?.some((model) => !model.listed));
/** Names in a sentence of the reader's language ("A, B and C"). */
const namesOf = (list, locale) => new Intl.ListFormat(locale, { type: "conjunction" }).format(list);
/** T191: the model catalog's note under its list: the retired AI models Characters still use, why the AI models apart cannot be added, or why the catalog was not read. */
export function catalogNote(catalog, t, locale) {
    const lines = (catalog?.retired ?? []).map((model) => t(model.successorLabel ? "update.modelRetired" : "update.modelRetiredNone",
        { label: model.label, successor: model.successorLabel, characters: namesOf(model.characters, locale) }));
    lines.push(...(catalog?.refused ?? []).map((model) => t("update.modelRefused", { label: model.label, reason: model.reason })));
    if (catalog?.error) lines.push(t("update.modelsUnknown", { error: catalog.error }));
    return lines.join("\n");
}
/** A51-01: a Character's name with the reason it has not got the AI model, when one is known. */
const withReason = (item) => (item.reason ? `${item.name} (${item.reason})` : item.name);
/**
 * A51-01: the window's words for an answer of [Add] or [Hand again] (custom-model-files.ts CustomModelHandOver), a line each: the
 * Characters it was handed to (each takes it at its next start), those that had it already (A541-01: left as they were), those it
 * could not be handed to with the reason, and those no longer here (A541-01). One it was not handed to makes the answer an error.
 */
export function handOverText(answer, label, t, locale, again = false) {
    const lines = [];
    const add = (key, list, values) => { if (list?.length) lines.push(t(key, { label, ...values(list) })); };
    add(again ? "update.modelHanded" : "update.modelAddedHanded", answer.handed, (list) => ({ characters: namesOf(list, locale) }));
    add("update.modelHadAlready", answer.had, (list) => ({ characters: namesOf(list, locale) }));
    add(again ? "update.modelNotHanded" : "update.modelAddedSkipped", answer.skipped, (list) => ({ skipped: namesOf(list.map(withReason), locale) }));
    add("update.modelGone", answer.gone, (list) => ({ characters: namesOf(list, locale) }));
    if (!lines.length) lines.push(t("update.modelAdded", { label }));
    return { done: !answer.skipped?.length && !answer.gone?.length, text: lines.join("\n") };
}
/** A51-01: an added AI model's line in the window while Characters have not got it (their names, with the reason when known), for [Hand again]. */
export function unhandedText(model, t, locale) {
    return t("update.modelUnhanded", { label: model.label, characters: namesOf(model.characters.map(withReason), locale) });
}
/**
 * T323: why the newest Node.js of nodejs.org is not the one here: Yaori uses an LTS release, and not a newer one before it becomes LTS
 * (its number when known); "" while Yaori runs on one of this PC that is not LTS (the sentence would not be true).
 */
function ltsText(node, t) {
    if (!node.lts) return "";
    return node.notLts ? t("update.nodeLtsNot", { version: node.notLts }) : t("update.nodeLts");
}
/**
 * T266: the window's Node.js (GET /api/admin/update/node). `text`: whether there is a newer one than the one Yaori runs on, in the
 * words of Yaori's own line (T323: the folder it lies in says nothing to most people), and nothing else; `lts`: the small line next
 * to it (ltsText); `choice`: whether [Do not update Node.js] is there; `note`: the small line under that ("": none); `license`: the
 * button its license line names (null: no license line).
 * T323: [Update] takes the Node.js with it (no button of its own) unless `node.skip`: an older one is updated by it (`withUpdate`:
 * [Update] may run for it alone), and one in step is put in step with a newer Yaori (`yaoriNewer`) when that one names a newer
 * Node.js. It goes into the Yaori folder also when Yaori runs on this PC's, which is not changed.
 */
export function nodeView(node, t, yaoriNewer = false) {
    if (!node) return null;
    const newer = !node.current && node.older; // older: the server compares the versions (update.ts)
    const text = newer ? t("update.available", { latest: node.version, current: node.running }) : t("update.upToDate", { current: node.running });
    const none = { text, lts: ltsText(node, t), choice: false, note: "", license: null, withUpdate: false };
    if (!node.installed && !node.download) return newer ? { ...none, note: t("update.nodeNoDownload") } : none;
    if (node.skip) return { ...none, choice: true };
    if (!newer && !yaoriNewer) return none;
    return { ...none, choice: true, note: nodeNote(node, t, newer), license: t("update.run"), withUpdate: newer };
}
/** T323: what [Update] does with the Node.js: when it updates it (said while this Yaori's is not newer), and that this PC's is not changed. */
function nodeNote(node, t, newer) {
    return [newer ? "" : t("update.nodeWithYaori"), node.inside ? "" : t("update.nodePcKept")].filter(Boolean).join("\n");
}
/** T323: the release notes of the newer version (GET /api/admin/update `notes`, update.ts): its page's words and address, and the list's; null: none newer. */
export function notesView(state, t) {
    return state?.available && state.notes ? { latest: [t("update.notesLatest", { latest: state.latest }), state.notes.latest], all: [t("update.notesAll"), state.notes.all] } : null;
}
/**
 * T323: what [Update] does: "yaori" (the newer version, and with it the Node.js when the new one names a newer one: the
 * Launcher's update), "node" (only the Node.js, older, with no newer version) or "" (nothing: the button is off).
 */
export function runsWith(state, view) {
    if (state?.available) return "yaori";
    return view?.withUpdate ? "node" : "";
}
/** A newer version: from GitHub, or (v0.8.19.226) a ZIP of the Downloads folder. */
function availableText(state, t) {
    return t(state.from === "downloads" ? "update.availableDownloads" : "update.available", { latest: state.latest, current: state.current, file: state.file });
}
/** The window's line for a state of the check. */
export function updateText(state, t) {
    if (!state || !state.checkedAt) return t("update.notChecked");
    if (state.available) return availableText(state, t);
    if (state.error) return t("update.unknown", { error: state.error });
    return t("update.upToDate", { current: state.current });
}

export function installUpdateMenu({ t, request, refusalText, closeMenu, locale }) {
    const $ = (selector) => document.querySelector(selector);
    const dialog = $("#update-dialog");
    let state = null;
    let updatingOnPc = ""; // T275: started from a phone or a tablet: what the window says (the update on the PC), until the page is loaded again
    let endedOnPc = ""; // T338: how the update followed on the PC ended (failed, or its record not read): said until [Check again] or [Update]
    const message = (text) => {
        const said = [endedOnPc, text].filter(Boolean).join("\n");
        $("#update-dialog-message").textContent = said; $("#update-dialog-message").hidden = !said;
    };
    const endOnPc = (text) => { endedOnPc = text; message(""); };
    let catalog = null; // T191: GET /api/admin/model-catalog
    /** T191: what [Add] or [Hand again] of an AI model came to, by its id, under its line until the lists are read again (T338: and it was there to see, the window open): { model, text, done, busy, seen }. */
    const answers = new Map();
    let drawn = []; // the ids of the lines as they stand
    // T191: [Show descriptions], the setting all screens share (ui.showHints): what the new AI models' list explains
    let hintsShown = false;
    const drawHints = (show) => {
        hintsShown = show; $("#update-show-hints").checked = show;
        for (const note of dialog.querySelectorAll(".form-note[data-i18n]")) note.hidden = !show;
        renderModels();
    };
    const followHints = async () => { let show = false; try { show = (await request("/api/ui/hints")).show === true; } catch { /* not shown */ } drawHints(show); };
    const saveHints = async () => {
        const show = $("#update-show-hints").checked;
        drawHints(show);
        try { await request("/api/ui/hints", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ show }) }); } catch (error) { message(error.message); }
    };
    let node = null; // T266: GET /api/admin/update/node
    function renderNode(view) {
        $("#update-node").hidden = !view;
        if (!view) return;
        $("#update-node-text").textContent = view.text;
        $("#update-node-lts").hidden = !view.lts;
        $("#update-node-lts").textContent = view.lts;
        $("#update-node-note").hidden = !view.note;
        $("#update-node-note").textContent = view.note;
        $("#update-node-choice").hidden = !view.choice;
        $("#update-node-skip").checked = node.skip;
        $("#update-node-license").hidden = !view.license;
        $("#update-node-license-text").textContent = view.license ? t("update.nodeLicense", { button: view.license }) : "";
        $("#update-node-license-link").href = $("#update-node-license-link").textContent = node.license;
    }
    /** T323: the release notes' line, while a newer version is there. */
    function renderNotes() {
        const view = notesView(state, t);
        $("#update-notes").hidden = !view;
        if (!view) return;
        for (const [id, [words, href]] of [["#update-notes-latest", view.latest], ["#update-notes-all", view.all]]) Object.assign($(id), { textContent: words, href });
    }
    /** A line of the AI models' list: its words, the explanation while shown, what its button came to, and the button (off while at work). */
    function modelLine({ model, text, label, act, explained }) {
        const item = document.createElement("li"), name = document.createElement("span"), answer = answers.get(model.id);
        const under = (className, textContent) => { const note = document.createElement("div"); Object.assign(note, { className, textContent }); name.append(note); return note; };
        name.textContent = text;
        if (hintsShown && explained) under("form-note", explained);
        if (answer) under(answer.done ? "form-message" : "form-message error", answer.text).role = "status";
        item.append(name);
        if (!act) return item;
        const button = document.createElement("button");
        Object.assign(button, { type: "button", className: "small-button", textContent: label, disabled: answer?.busy === true });
        button.addEventListener("click", () => { void act(); });
        item.append(button);
        return item;
    }
    function renderModels() {
        const list = $("#update-models-list"), note = catalogNote(catalog, t, locale());
        const lines = [...(catalog?.offered ?? []).map((model) => ({ model, text: catalogModelText(model, t), label: t("update.addModel"), act: () => send("add", model), explained: listedNote(model, t) })),
            ...(catalog?.unhanded ?? []).map((model) => ({ model, text: unhandedText(model, t, locale()), label: t("update.handAgain"), act: () => send("hand", model, true) }))];
        // one no longer in the lists (added, or handed to all) stays in its place while its answer is shown, with no button
        const gone = [...answers.values()].filter(({ model }) => !lines.some((line) => line.model.id === model.id)).map(({ model }) => ({ model, at: drawn.indexOf(model.id) })).sort((a, b) => a.at - b.at);
        for (const { model, at } of gone) lines.splice(Math.max(0, at), 0, { model, text: model.provider ? catalogModelText(model, t) : model.label });
        drawn = lines.map((line) => line.model.id);
        list.replaceChildren(...lines.map(modelLine));
        $("#update-models-refused").textContent = note;
        $("#update-models-refused").hidden = !note;
        $("#update-models").hidden = !list.children.length && !note;
        if (dialog.open) for (const answer of answers.values()) answer.seen = !answer.busy;
    }
    /** [Add] of what the window shows (A51-02: its digest; an AI model changed or added since is refused, and the list is read again) or [Hand again] (A51-01). */
    async function send(action, model, again = false) {
        const say = (text, done, busy = false) => answers.set(model.id, { model, text, done, busy });
        message(""); say(t("update.checking"), true, true); renderModels();
        try {
            const answer = await request(`/api/admin/model-catalog/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(again ? { id: model.id } : { id: model.id, digest: model.digest }) });
            catalog = answer.catalog;
            const { text, done } = answer.refused ? { text: t("update.modelNotAnswered", { label: model.label, provider: model.provider, answer: answer.refused }), done: false } : handOverText(answer, model.label, t, locale(), again);
            say(text, done);
        } catch (error) {
            say(error.message, false);
            try { catalog = await request("/api/admin/model-catalog/check", { method: "POST" }); } catch { /* the list stays as it was */ }
        } finally { render(); }
    }
    function render() {
        $("#update-badge").hidden = !state?.available && !catalogAsks(catalog);
        renderModels();
        const nodeNow = nodeView(node, t, Boolean(state?.available));
        renderNode(nodeNow);
        renderNotes();
        $("#update-dialog-text").textContent = updatingOnPc || updateText(state, t);
        $("#update-dialog-checked").textContent = state?.checkedAt ? t("update.checkedAt", { time: screenTime(state.checkedAt, undefined, locale()) }) : "";
        $("#update-run").disabled = Boolean(updatingOnPc) || !runsWith(state, nodeNow);
    }
    /** The Node.js line (not read: it stays as it was); T323: `say`, while the window is used: why it could not be read. */
    async function refreshNode(say = () => {}) {
        try { ({ node } = await request("/api/admin/update/node")); } catch (error) { say(error.message); }
    }
    async function refresh() {
        try { state = await request("/api/admin/update"); } catch { /* the mark stays as it was */ }
        try { catalog = await request("/api/admin/model-catalog"); } catch { /* the list stays as it was */ }
        await refreshNode();
        await askScreenTimeZone(); // T330: the check's time in the zone of all chats as it is now
        render();
    }
    async function checkAgain() {
        message(""); for (const [id, { busy, seen }] of [...answers]) if (!busy && seen) answers.delete(id);
        renderModels();
        $("#update-dialog-text").textContent = t("update.checking"); $("#update-check").disabled = true;
        try { state = await request("/api/admin/update/check", { method: "POST" }); } catch (error) { message(error.message); }
        render(); // the version is said while the AI services' lists are still read (T191)
        try { catalog = await request("/api/admin/model-catalog/check", { method: "POST" }); } catch (error) { message(error.message); }
        await refreshNode(message); // T323: the number nodejs.org may have answered meanwhile
        $("#update-check").disabled = Boolean(updatingOnPc); // T338: not while an update on the PC is followed
        render();
    }
    /** T323: [Do not update Node.js] kept as checked or not, for the next updates too; not kept (the error is said), the box goes back. */
    async function keepNodeChoice() {
        const box = $("#update-node-skip");
        message(""); box.disabled = true; $("#update-run").disabled = true;
        try { ({ node } = await request("/api/admin/update/node", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skip: box.checked }) })); }
        catch (error) { message(error.message); }
        box.disabled = false;
        render();
    }
    /** [Update]: the newer Yaori, or the Node.js alone (runsWith), by the Launcher's update. */
    async function run() {
        const nodeAlone = runsWith(state, nodeView(node, t, Boolean(state?.available))) === "node";
        endOnPc(""); $("#update-run").disabled = true; $("#update-check").disabled = true; $("#update-node-skip").disabled = true;
        $("#update-dialog-text").textContent = t("update.starting");
        try {
            const { url } = await request("/api/admin/update/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ back: window.location.href, ...(nodeAlone ? { node: true } : {}) }) });
            if (isThisPc() && url) { window.location.assign(url); return; }
            await followOnPc(null);
        } catch (error) {
            message(error.message);
            await refreshNode(); // T323: [Do not update Node.js] checked on another device meanwhile is shown
            $("#update-check").disabled = false; $("#update-node-skip").disabled = false; render();
        }
    }
    let following = false, stopped = null; // stopped: this page is on the quitting, the update having stopped the chat: { silent }
    /** The page loaded again after an update that failed once it had stopped this page's chat: the window says so then (FAILED_KEY). */
    const reloadSaying = (logFile) => {
        try { sessionStorage.setItem(FAILED_KEY, logFile ?? ""); } catch { /* no storage: the page comes back without the words */ }
        window.location.reload();
    };
    function saidOverReload() {
        let log = null;
        try { log = sessionStorage.getItem(FAILED_KEY); sessionStorage.removeItem(FAILED_KEY); } catch { /* no storage */ }
        if (log !== null) endOnPc(t("update.failedOnPc", { log }));
    }
    /**
     * T275: a phone or a tablet follows the update on the PC (`begun`: the start of one already running when the page was loaded, A592-01);
     * on the PC itself, one whose screen was not up when [Update] was answered: the tab moves to that screen once it is.
     */
    async function followOnPc(begun) {
        following = true;
        updatingOnPc = t("update.onThePc"); $("#update-run").disabled = true; $("#update-check").disabled = true; $("#update-node-skip").disabled = true; render();
        const again = () => { following = false; $("#update-check").disabled = false; $("#update-node-skip").disabled = false; render(); };
        await followUpdateElsewhere({
            begun,
            failed: (logFile) => { if (stopped) { reloadSaying(logFile); return; } updatingOnPc = ""; endOnPc(t("update.failedOnPc", { log: logFile ?? "" })); again(); },
            unreadable: (error, answer) => { if (stopped) { window.location.reload(); return; } updatingOnPc = ""; endOnPc(refusalText(answer) || error); again(); },
            screen: isThisPc() ? (url) => { window.location.assign(url); } : null,
            silent: () => { updatingOnPc = t("update.silentOnPc"); render(); stopped?.silent(); },
        });
    }
    /** A592-01: a page loaded on a phone or a tablet while an update runs on the PC (its reload, or another page) follows it too. */
    async function followRunning() {
        if (isThisPc()) return;
        const running = await updateRunningElsewhere();
        if (running?.error) endOnPc(refusalText(running.answer) || running.error); // R10: Akane Chat could not read the record: said
        else if (running) await followOnPc(running.begun);
    }
    /**
     * T275 (a tab stayed on "ended" after an update, while Yaori ran again): the page of a chat the update begun at `begun` stops is
     * loaded again once that update has ended and Yaori answers, whatever it came to (failed and started again, the page is as at a
     * start, and its update window says so); `silent`: Yaori has not answered for SILENT_AT_MOST_MS (it goes on asking). One that follows
     * the update already goes on doing so, and comes back the same way.
     */
    async function comeBack(begun, silent) {
        stopped = { silent };
        if (following) return;
        following = true;
        const reload = () => { window.location.reload(); };
        await followUpdateElsewhere({ begun, failed: reloadSaying, unreadable: reload, silent, reload });
    }
    // v0.8.19.232: opening the window checks now (GitHub, else the Downloads folder), as [Check again] does: a ZIP downloaded since
    // the last check (at the start or at 5:00) was not found until [Check again]
    $("#update-open").addEventListener("click", () => { closeMenu(); render(); drawHints(hintsShown); void followHints(); dialog.showModal(); void checkAgain(); });
    $("#update-show-hints").addEventListener("change", () => { void saveHints(); });
    $("#update-check").addEventListener("click", () => { endOnPc(""); void checkAgain(); });
    $("#update-run").addEventListener("click", () => { void run(); }); // T323: what it runs, from runsWith
    $("#update-node-skip").addEventListener("change", () => { void keepNodeChoice(); });
    saidOverReload();
    void refresh();
    void followRunning().catch((error) => { console.error(`The update on the PC could not be followed: ${error.message}`); });
    setInterval(() => { void refresh(); }, MARK_EVERY_MS);
    return { refresh, comeBack };
}
