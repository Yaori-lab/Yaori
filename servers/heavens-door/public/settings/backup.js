// v0.8.19.112 ([Backup] above Recent errors: a backup on a schedule — every day, every week on a day, every month on a
// day, at a time — and [Back up now], which stops the chat and the Characters, backs up and starts them again; [Settings]
// chooses the folder). Akane Chat keeps the settings and starts the Launcher's backup (/api/admin/backup, through /api/chat).
// v0.8.19.114 (Heaven's Door and D4C stop too, and the backup has a screen of its own with a progress bar; a stop
// names its cause; the scheduled backups keep a number of generations): [Back up now] moves this tab to the backup's
// screen (the Launcher serves it while Heaven's Door is stopped; its address is in the backup's record), [Generations kept] sets
// backup.keep, and the last backup's failure is shown by its cause.
import { askScreenTimeZone, screenTime } from "../screen-clock.js"; // T330: times in the zone of all chats and the UI language (T291: Gregorian, ASCII digits)

const EVERY = ["off", "day", "week", "month"];
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const SCREEN_WAIT_MS = 30_000;

function size(bytes) {
    if (typeof bytes !== "number" || !Number.isFinite(bytes)) return "?";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let value = bytes, unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
    return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}
/** A failure's cause from its code. */
export function backupCause(error, t) {
    if (!error) return "";
    const values = { path: error.path ?? "", which: error.which ?? "", detail: error.detail ?? "", needed: size(error.needed), free: size(error.free) };
    const key = error.code === "noSpace" && typeof error.needed !== "number" ? "backup.errors.noSpaceDuring" : `backup.errors.${error.code}`;
    const text = t(key, values);
    return text === key ? t("backup.errors.other", values) : text;
}

export function installBackup({ t, request, showMessage }) {
    const $ = (selector) => document.querySelector(selector);
    const every = $("#backup-every"), weekday = $("#backup-weekday"), day = $("#backup-day"), time = $("#backup-time"), keep = $("#backup-keep");
    const folder = $("#backup-folder"), status = $("#backup-status"), now = $("#backup-now"), choose = $("#backup-folder-choose");
    const includeLocal = $("#backup-include-local"); // v0.8.19.117
    let state = null;
    const option = (value, label) => { const item = document.createElement("option"); item.value = value; item.textContent = label; return item; };
    function fillChoices() {
        every.replaceChildren(...EVERY.map((value) => option(value, t(`backup.every.${value}`))));
        weekday.replaceChildren(...WEEKDAYS.map((key, index) => option(String(index), t(`backup.weekdays.${key}`))));
        day.replaceChildren(...Array.from({ length: 31 }, (_, index) => option(String(index + 1), t("backup.dayOfMonth", { day: index + 1 }))));
    }
    const when = (iso) => (iso ? screenTime(iso) : "");
    function statusText(last) {
        if (!last) return t("backup.never");
        if (last.state === "running") return t("backup.running", { time: when(last.startedAt) });
        const text = last.state === "done" ? t("backup.done", { time: when(last.finishedAt), copy: last.copy ?? "" }) : t("backup.failed", { time: when(last.finishedAt), error: backupCause(last.error, t) });
        return last.restarted === false ? `${text} ${t("backup.notRestarted")}` : text;
    }
    function show(next) {
        state = next;
        fillChoices();
        folder.textContent = next.folder || t("backup.noFolder");
        folder.classList.toggle("empty", !next.folder);
        showSchedule(next);
        now.disabled = !next.folder || next.status?.state === "running";
        status.textContent = statusText(next.status);
        status.classList.toggle("error", next.status?.state === "failed" || next.status?.restarted === false);
        showScreenLink(next.status);
    }
    function showSchedule(next) {
        every.value = next.every; weekday.value = String(next.weekday); day.value = String(next.day); time.value = next.time; keep.value = String(next.keep ?? 7);
        weekday.hidden = next.every !== "week"; day.hidden = next.every !== "month"; keep.closest("label").hidden = next.every === "off";
        includeLocal.checked = next.includeLocalDownloads === true; // v0.8.19.117
    }
    /**
     * v0.8.19.117 (the local servers' downloads out of the backup by default; checked only after a warning and [OK]):
     * checking it shows the warning first (large files; some may not be passed on under their licenses, so such a backup is
     * not to be copied to others); [Cancel] leaves it unchecked. Unchecking saves at once.
     */
    function chooseIncludeLocal() {
        if (!includeLocal.checked) { void save({ includeLocalDownloads: false }); return; }
        if (window.confirm(t("backup.includeLocalWarning"))) void save({ includeLocalDownloads: true }); else includeLocal.checked = false;
    }
    /** A backup running (its screen still answers): a link to it. */
    function showScreenLink(last) {
        if (last?.state !== "running" || !last.url) return;
        const link = document.createElement("a"); link.href = last.url; link.textContent = t("backup.openScreen");
        status.append(" ", link);
    }
    function saveKeep() {
        const value = Number(keep.value);
        if (Number.isInteger(value) && value >= 1) void save({ keep: value }); else keep.value = String(state?.keep ?? 7);
    }
    async function reload() {
        await askScreenTimeZone(); // T330: the last backup's time in the zone of all chats as it is now
        try { show(await request("/api/admin/backup")); } catch (error) { status.textContent = error.message; status.classList.add("error"); }
    }
    async function save(change) {
        try { show(await request("/api/admin/backup", { method: "PUT", body: JSON.stringify(change) })); }
        catch (error) { showMessage(error.message, true); void reload(); }
    }
    /** After [Back up now]: the backup's record names its screen (before anything stops); this tab moves there. */
    async function goToTheScreen(since) {
        now.disabled = true;
        status.classList.remove("error");
        status.textContent = t("backup.opening");
        for (const until = Date.now() + SCREEN_WAIT_MS; Date.now() < until;) {
            try {
                const next = await request("/api/admin/backup");
                const record = next.status;
                if (record && Date.parse(record.startedAt) >= since && record.url) { window.location.assign(record.url); return; }
                if (record && Date.parse(record.startedAt) >= since && record.state !== "running") { show(next); return; }
            } catch { /* asked again */ }
            await new Promise((resolve) => { setTimeout(resolve, 500); });
        }
        status.textContent = t("backup.notStarted"); status.classList.add("error"); now.disabled = false;
    }
    every.addEventListener("change", () => { void save({ every: every.value }); });
    weekday.addEventListener("change", () => { void save({ weekday: Number(weekday.value) }); });
    day.addEventListener("change", () => { void save({ day: Number(day.value) }); });
    time.addEventListener("change", () => { if (/^\d\d:\d\d$/u.test(time.value)) void save({ time: time.value }); });
    keep.addEventListener("change", saveKeep);
    includeLocal.addEventListener("change", chooseIncludeLocal); // v0.8.19.117
    choose.addEventListener("click", async () => {
        choose.disabled = true;
        try { show(await request("/api/admin/backup/folder", { method: "POST", body: JSON.stringify({ title: t("backup.chooseTitle") }) })); }
        catch (error) {
            // no folder dialog here (a PC without a desktop): the path is typed
            const typed = error.status === 501 ? window.prompt(t("backup.pathPrompt"), state?.folder ?? "") : null;
            if (typed !== null) await save({ folder: typed.trim() }); else if (error.status !== 501) showMessage(error.message, true);
        }
        finally { choose.disabled = false; }
    });
    now.addEventListener("click", async () => {
        if (!window.confirm(t("backup.confirmNow"))) return;
        const since = Date.now() - 5000; // the PC's clock is the Launcher's
        try { await request("/api/admin/backup/run", { method: "POST", body: "{}" }); void goToTheScreen(since); }
        catch (error) { showMessage(error.message, true); }
    });
    return { reload };
}
