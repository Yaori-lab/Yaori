// v0.8.19.114 (the backup's own screen with a simple progress bar, at once and on the schedule; when it stops on an
// error, the screen says as exactly as it can why). The Launcher's backup.js serves this page and GET /status while it runs.
const $ = (id) => document.getElementById(id);
let words = {}, english = {};
const started = Date.now();

/** v0.8.19.222: the languages this page has words in (public/backup/i18n). */
const PAGE_LANGUAGES = ["en", "ja"];
/**
 * v0.8.19.117 (with the UI language "Auto" the page said English in <html lang>); v0.8.19.222 (multilingual review of 0.8.19.221,
 * UI-01: a language the page has no words in was still written in <html lang> over English words): the page's language is one it
 * has words in. "Auto" is the first of this browser's languages (navigator.languages) that the page has, as the other screens
 * choose; a UI language the page does not have is shown in English, and <html lang> says so.
 */
function pageLocale(look) {
    return pageLanguageOf(look && look.auto ? browserLanguages() : [(look && look.locale) || "en"]);
}
/** This browser's languages, the one it likes best first. */
function browserLanguages() {
    return Array.isArray(navigator.languages) && navigator.languages.length ? navigator.languages : [navigator.language];
}
/** The first of these language tags that the page has words in (by its base language); English when none. */
function pageLanguageOf(tags) {
    for (const tag of tags) {
        const base = String(tag ?? "").toLowerCase().split("-")[0];
        if (PAGE_LANGUAGES.includes(base)) return base;
    }
    return "en";
}
async function loadWords(look) {
    const locale = pageLocale(look);
    const get = async (name) => { try { const res = await fetch(`/i18n/${name}.json`); return res.ok ? await res.json() : {}; } catch { return {}; } };
    english = await get("en");
    words = locale !== "en" ? { ...english, ...(await get(locale)) } : english;
    document.documentElement.lang = locale;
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
const count = (value) => Number(value ?? 0).toLocaleString();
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
function showEnd(status) {
    const ok = status.state === "done";
    $("result").hidden = false;
    $("result").classList.toggle("error", !ok);
    $("result-title").textContent = ok ? t("done") : t("failed");
    $("result-text").textContent = resultText(status);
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
