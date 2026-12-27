// v0.8.19.114 (the backup's own screen with a simple progress bar, at once and on the schedule; when it stops on an
// error, the screen says as exactly as it can why). The Launcher's backup.js serves this page and GET /status while it runs.
const $ = (id) => document.getElementById(id);
let words = {}, english = {};
let numberLocale = "en"; // T291: the screen's language with ASCII digits (screen-language.js formatLocale), set with its words
const started = Date.now();

async function loadWords(look) {
    const screen = await import("/screen-language.js");
    const locale = screen.screenLocale(look, navigator); // T274: one of the files of i18n/ (status-page.js pageLanguage, screen-language.js)
    const get = async (name) => { try { const res = await fetch(`/i18n/${name}.json`); return res.ok ? await res.json() : {}; } catch { return {}; } };
    english = await get("en");
    words = locale !== "en" ? { ...english, ...(await get(locale)) } : english;
    document.documentElement.lang = locale;
    document.documentElement.dir = screen.screenDirection(look, locale); // T291: Arabic, Urdu, Persian and Hebrew right to left
    numberLocale = screen.formatLocale(locale);
    for (const item of document.querySelectorAll("[data-i18n]")) item.textContent = t(item.dataset.i18n);
}
function t(key, values = {}) {
    const text = key.split(".").reduce((node, part) => (node && typeof node === "object" ? node[part] : undefined), words) ?? key;
    return String(text).replace(/\{(\w+)\}/gu, (_all, name) => String(values[name] ?? ""));
}
function size(bytes) {
    if (typeof bytes !== "number" || !Number.isFinite(bytes)) return "?";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let value = bytes, unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
    return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}
const count = (value) => Number(value ?? 0).toLocaleString(numberLocale);
function clock(ms) {
    const seconds = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The cause of a failure, from its code (the details for a search: the path, the sizes). */
export function causeText(error, translate = t) {
    if (!error) return "";
    const values = { path: error.path ?? "", which: error.which ?? "", detail: error.detail ?? "", needed: size(error.needed), free: size(error.free) };
    const key = error.code === "noSpace" && typeof error.needed !== "number" ? "errors.noSpaceDuring" : `errors.${error.code}`;
    const text = translate(key, values);
    return text === key ? translate("errors.other", values) : text;
}
/** T54 (out of showProgress): the bar's value (of 1000) and the percent shown, from the bytes copied; null while preparing and stopping (a moving bar). */
export function progressShown(status) {
    if (!["copying", "finished", "pruning", "restarting"].includes(status.stage)) return null;
    const progress = status.progress ?? {};
    const fraction = progress.totalBytes > 0 ? Math.min(1, progress.bytes / progress.totalBytes) : (status.stage === "finished" && status.state === "done" ? 1 : 0);
    return { value: Math.round(fraction * 1000), percent: `${Math.floor(fraction * 100)}%` };
}
function showProgress(status) {
    const progress = status.progress ?? {};
    const shown = progressShown(status);
    if (shown) $("bar").value = shown.value;
    else $("bar").removeAttribute("value"); // moving bar while preparing and stopping
    $("percent").textContent = shown ? shown.percent : "";
    $("amount").textContent = progress.totalFiles ? t("amount", { bytes: size(progress.bytes), total: size(progress.totalBytes), files: count(progress.files), totalFiles: count(progress.totalFiles) }) : "";
    $("current").textContent = status.stage === "copying" ? progress.current ?? "" : "";
    $("current").hidden = status.stage === "finished";
}
/** T54 (out of showEnd): the result's sentence: where the copy went and how many old ones went, or why it failed and whether the part copied went. */
export function resultText(status, translate = t) {
    if (status.state !== "done") return causeText(status.error, translate) + (status.error?.removedPartial ? ` ${translate("removedPartial")}` : "");
    return translate("savedTo", { path: status.copy ?? "" }) + (status.removedOld?.length ? ` ${translate("removedOld", { count: status.removedOld.length })}` : "");
}
/**
 * A702-01 (T291): the result's sentence in pieces, each path in it (where the copy went, the path of a failure) a piece of its own,
 * so that the page shows it left to right as one piece inside a sentence of either direction (<bdi dir="ltr">); the letters are
 * resultText's. [{ text, identifier }].
 */
export function resultPieces(status, translate = t) {
    const mark = "\u2063"; // an invisible separator: in no path and in no translation
    const marked = (value) => (typeof value === "string" && value ? `${mark}${value}${mark}` : value);
    const text = resultText({ ...status, copy: marked(status.copy), error: status.error && { ...status.error, path: marked(status.error.path) } }, translate);
    return text.split(mark).map((piece, index) => ({ text: piece, identifier: index % 2 === 1 })).filter((piece) => piece.text);
}
function identifierOrText({ text, identifier }) {
    if (!identifier) return document.createTextNode(text);
    const item = document.createElement("bdi");
    item.dir = "ltr";
    item.textContent = text;
    return item;
}
function showEnd(status) {
    const ok = status.state === "done";
    $("result").hidden = false;
    $("result").classList.toggle("error", !ok);
    $("result-title").textContent = ok ? t("done") : t("failed");
    $("result-text").replaceChildren(...resultPieces(status).map(identifierOrText)); // A702-01: a path inside the sentence left to right
    $("result-detail").textContent = ok ? "" : status.error?.detail ?? "";
    $("restart").hidden = status.restarted !== false;
    $("restart").textContent = status.restarted === false ? t("restartFailed", { names: (status.restartFailed ?? []).join(", ") }) : "";
    if (status.settingsUrl) { $("back").href = status.settingsUrl; $("back").hidden = false; }
    $("note").hidden = true;
}
function show(status) {
    $("stage").textContent = status.stage === "finished" ? "" : t(`stages.${status.stage}`);
    $("stage").hidden = status.stage === "finished"; // the result says it
    showProgress(status);
    const end = status.finishedAt ? Date.parse(status.finishedAt) : Date.now();
    $("elapsed").textContent = t("elapsed", { time: clock(end - (Date.parse(status.startedAt) || started)) });
    if (status.stage === "finished") showEnd(status);
}

async function poll() {
    let finished = false;
    try {
        const res = await fetch("/status", { cache: "no-store" });
        const status = await res.json();
        if (!Object.keys(words).length) await loadWords(status.look); // v0.8.19.117: the look (its "auto")
        show(status);
        finished = status.stage === "finished";
    } catch { /* the backup has ended and its server closed: the last state stays */ finished = Boolean($("result") && !$("result").hidden); }
    if (!finished) setTimeout(poll, 500);
}
if (typeof document !== "undefined" && document.getElementById("bar")) void poll();
