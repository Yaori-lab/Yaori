// v0.8.19.225 (the update's own screen, as the backup's): the Launcher's update.js serves this page and GET /status while it runs;
// when the update is done and the chat answers, the tab goes to the chat.
const $ = (id) => document.getElementById(id);
let words = {};
const started = Date.now();

async function loadWords(look) {
    const screen = await import("/screen-language.js");
    const locale = screen.screenLocale(look, navigator); // T274: one of the files of i18n/ (status-page.js pageLanguage, screen-language.js)
    const get = async (name) => { try { const res = await fetch(`/i18n/${name}.json`); return res.ok ? await res.json() : {}; } catch { return {}; } };
    const english = await get("en");
    words = locale !== "en" ? { ...english, ...(await get(locale)) } : english;
    document.documentElement.lang = locale;
    document.documentElement.dir = screen.screenDirection(look, locale); // T291: Arabic, Urdu, Persian and Hebrew right to left
    for (const item of document.querySelectorAll("[data-i18n]")) item.textContent = t(item.dataset.i18n);
}
export function t(key, values = {}, from = words) {
    const text = key.split(".").reduce((node, part) => (node && typeof node === "object" ? node[part] : undefined), from) ?? key;
    return String(text).replace(/\{(\w+)\}/gu, (_all, name) => String(values[name] ?? ""));
}
function size(bytes) {
    if (typeof bytes !== "number" || !Number.isFinite(bytes)) return "?";
    const units = ["B", "KB", "MB", "GB"];
    let value = bytes, unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
    return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}
function clock(ms) {
    const seconds = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The versions line: from and to (the update icon), or the folder updated (the first-run page's button). */
export function versionsText(status, translate = t) {
    if (status.mode === "node") return translate("node.fromTo", { from: status.fromVersion ?? "", to: status.toVersion ?? "" }); // T266
    if (status.mode === "target") return translate("target", { target: status.target ?? "", to: status.toVersion ?? "" });
    const lines = [status.toVersion ? translate("fromTo", { from: status.fromVersion ?? "", to: status.toVersion }) : ""];
    // T323: the Node.js inside the folder put in step with the new release, after it
    if (status.nodeToVersion) lines.push(translate("node.fromTo", { from: status.nodeFromVersion ?? "", to: status.nodeToVersion }));
    return lines.filter(Boolean).join("\n");
}
/** The result: title, text and the link (where it goes, its words), from the state at the end. */
export function resultOf(status, translate = t) {
    return status.state === "done" ? doneResult(status, translate) : failedResult(status, translate);
}
function doneResult(status, translate) {
    if (status.upToDate) return { ok: true, title: translate("upToDate", { version: status.fromVersion ?? "" }), text: "", link: status.backUrl ? [status.backUrl, translate("back")] : null };
    if (status.nodeError) return nodeFailedAfter(status, translate);
    return { ok: true, title: translate(status.mode === "node" ? "node.done" : "done", { to: status.toVersion ?? "" }), text: translate(status.appReady ? "moving" : "notAnswering"), link: status.appUrl ? [status.appUrl, translate("openChat")] : null,
        detail: [sourceDetail(status, translate), status.nodeToVersion ? translate("node.done", { to: status.nodeToVersion }) : ""].filter(Boolean).join("\n") };
}
/**
 * T323: Yaori updated, the Node.js after it not (status.nodeError): the result says why, and the tab stays on it (moves()) for the
 * user to read it; [Open the chat] only while Yaori runs on the Node.js before (not after a stop that failed or nodeStartBack).
 */
function nodeFailedAfter(status, translate) {
    return { ok: false, title: translate("done", { to: status.toVersion ?? "" }), text: [translate("node.notUpdated"), causeText(`node.errors.${status.nodeError.code}`, status, translate)].join(" "),
        detail: failureDetail(status.nodeError, status, translate), link: failedLink(status, translate) }; // the chat, while Yaori runs on the Node.js before (backToChat)
}
/** Whether the tab moves to the chat by itself at the end: done, the chat answering, and (T323) nothing left to read. */
export function moves(status) {
    return status.state === "done" && Boolean(status.appReady && status.appUrl) && !status.nodeError;
}
/** v0.8.19.226: where the version came from, when not GitHub (the ZIP of the Downloads folder). */
function sourceDetail(status, translate) {
    return status.source === "downloads" ? translate("fromDownloads", { file: status.zipFile ?? "" }) : "";
}
/** v0.8.19.226: the Downloads folder looked in, for the words of a failure. */
function lookedIn(status) { return { folder: status.downloadsFolder ?? "" }; }
/** A failure: its cause, the detail and the log; the way back only while nothing was stopped. */
function failedResult(status, translate) {
    const code = status.error?.code ?? "other";
    // T266: the Node.js update's own failures (nodeSystem, nodeDownload, nodeUnpack, nodeStart, nodeStartWaiting, nodeStartBack) are under node.errors
    const key = code.startsWith("node") ? `node.errors.${code}` : `errors.${code}`;
    // T305: updated, only its start failed (the old Launcher's update starting this one, refused say): not "the update failed"
    return { ok: false, title: translate(code === "start" ? "updatedNotStarted" : "failed"), text: causeText(key, status, translate),
        detail: failureDetail(status.error, status, translate), link: failedLink(status, translate) };
}
/** A failure's cause in the screen's words (the key's; a code without words: "errors.other"). */
function causeText(key, status, translate) {
    const text = translate(key, lookedIn(status));
    return text === key ? translate("errors.other") : text;
}
/** A failure's detail: what the program said, and the log's place. */
function failureDetail(error, status, translate) {
    return [error?.detail ?? "", status.logFile ? translate("log", { path: status.logFile }) : ""].filter(Boolean).join("\n");
}
/** The way back only while nothing was stopped; A582-02: the chat, once Yaori started again on the Node.js before. */
function failedLink(status, translate) {
    if (status.backToChat && status.appUrl) return [status.appUrl, translate("openChat")];
    return !status.stopped && status.backUrl ? [status.backUrl, translate("back")] : null;
}
/** T274: what [Copy] puts on the clipboard: the result's title, its text and the detail (the cause and the log's place). */
export function copyText(end) {
    return [end.title, end.text, end.detail].filter(Boolean).join("\n");
}
/**
 * T274: [Copy]: the clipboard; where the browser refuses, the result is selected for the user's own copy (Ctrl+C). The rule is
 * Heaven's Door's recent-errors.js copyOrSelect (its one place; served beside this file by update.js).
 */
async function copyResult(end) {
    const { copyOrSelect } = await import("/recent-errors.js");
    $("copy").textContent = t(await copyOrSelect(copyText(end), $("result"), { selectOnRefusal: true }) === "copied" ? "copied" : "copySelected");
}
function showEnd(status) {
    const end = resultOf(status);
    $("copy").onclick = () => { void copyResult(end); };
    $("result").hidden = false;
    $("result").classList.toggle("error", !end.ok);
    $("result-title").textContent = end.title;
    $("result-text").textContent = end.text;
    $("result-detail").textContent = end.detail ?? "";
    $("go").hidden = !end.link;
    if (end.link) { $("go").href = end.link[0]; $("go").textContent = end.link[1]; }
    $("bar").hidden = true; $("note").hidden = true; $("stage").hidden = true;
    if (moves(status)) setTimeout(() => { window.location.replace(status.appUrl); }, 1500);
}
/** v0.8.22.56: the stages of an update, in their order (update.js); the bar goes through them. */
const STAGES = ["starting-page", "finding", "downloading", "unpacking", "checking", "stopping-this", "updating", "starting", "waiting-app"];
/**
 * v0.8.22.56 (T14: the bar did not move): how far the whole update is, from 0 to 1000 (the bar's max): the place of its stage,
 * and inside the download how many of its bytes came. Until 0.8.22.55 the bar had a value only while the ZIP was downloaded,
 * which is over within a moment; in the other stages it had none, and with the page's colours it stood still and empty.
 */
export function barValue(status) {
    if (status.stage === "finished") return 1000;
    const at = Math.max(0, STAGES.indexOf(status.stage));
    return Math.round(((at + downloaded(status)) / STAGES.length) * 1000);
}
/** How much of the download came, from 0 to 1 (0 outside the download, or while its size is not known). */
function downloaded(status) {
    const progress = status.progress ?? {};
    return status.stage === "downloading" && progress.totalBytes > 0 ? Math.min(1, progress.bytes / progress.totalBytes) : 0;
}
function show(status) {
    if (status.mode === "node") { document.querySelector("h1").textContent = t("node.title"); document.title = t("node.title"); } // T266
    $("versions").textContent = versionsText(status);
    $("stage").textContent = status.stage === "finished" ? "" : t(`stages.${status.stage}`); // the result says it
    const progress = status.progress ?? {};
    const downloading = status.stage === "downloading" && progress.totalBytes > 0;
    $("bar").value = barValue(status); // v0.8.22.56: always a value (a bar without one stood still and empty)
    $("amount").textContent = downloading ? t("amount", { bytes: size(progress.bytes), total: size(progress.totalBytes) }) : "";
    const end = status.finishedAt ? Date.parse(status.finishedAt) : Date.now();
    $("elapsed").textContent = t("elapsed", { time: clock(end - (Date.parse(status.startedAt) || started)) });
    if (status.stage === "finished") showEnd(status);
}

async function poll() {
    let finished = false;
    try {
        const status = await (await fetch("/status", { cache: "no-store" })).json();
        if (!Object.keys(words).length) await loadWords(status.look);
        show(status);
        finished = status.stage === "finished";
    } catch { finished = !$("result").hidden; /* the update has ended and its server closed: the last state stays */ }
    if (!finished) setTimeout(poll, 500);
}
if (typeof document !== "undefined" && document.getElementById("bar")) void poll();
