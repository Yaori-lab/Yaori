/** Shared calendar (one-time and, from v0.8.15.54, repeating entries). SSE invalidation is UI synchronization, not a reminder. */
import { RECURRENCE_WEEKDAYS, occurrenceDates } from "./schedule-recurrence.js";
import { formatLocale } from "./i18n-core.js"; // T291: dates in the UI language, Gregorian, ASCII digits
export const MAX_DAY_CELL_ITEMS = 2;

const pad = (value) => String(value).padStart(2, "0");
function dateKey(year, month, day) { return `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}`; }

/** Today's date (YYYY-MM-DD) in an IANA zone; the browser zone when none is known yet. */
export function todayIn(timeZone, now = new Date()) {
    try {
        const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: timeZone || undefined, year: "numeric", month: "2-digit", day: "2-digit" })
            .formatToParts(now).filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
        return `${parts.year}-${parts.month}-${parts.day}`;
    } catch { return now.toISOString().slice(0, 10); } // T330: a zone the browser does not know: the day in UTC, not on the device's clock
}

/** First weekday of the UI locale (0 = Sunday ... 6 = Saturday); Sunday when the browser does not say. */
export function firstWeekday(locale) {
    try {
        const value = new Intl.Locale(locale);
        const info = typeof value.getWeekInfo === "function" ? value.getWeekInfo() : value.weekInfo;
        if (info && Number.isInteger(info.firstDay)) return info.firstDay % 7;
    } catch { /* unknown locale */ }
    return 0;
}

/** Whole weeks covering one month: each cell is { date, day, inMonth }. */
export function monthGrid(year, month, weekStart = 0) {
    const first = new Date(Date.UTC(year, month - 1, 1));
    const lead = (first.getUTCDay() - weekStart + 7) % 7;
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const total = Math.ceil((lead + days) / 7) * 7;
    const cells = [];
    for (let index = 0; index < total; index++) {
        const at = new Date(Date.UTC(year, month - 1, 1 - lead + index));
        cells.push({ date: dateKey(at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate()), day: at.getUTCDate(), inMonth: at.getUTCMonth() === month - 1 });
    }
    return cells;
}

/**
 * Entries grouped by their local date, each day sorted by time. v0.8.15.54: a repeating entry appears on each of its days
 * from `from` to `to` (both inclusive; without them, on its next day only), as a copy whose `date` is that day.
 */
export function entriesByDate(entries, from, to) {
    const days = new Map();
    const place = (date, entry) => { if (!days.has(date)) days.set(date, []); days.get(date).push(entry); };
    for (const entry of entries ?? []) {
        if (entry.kind === "recurring") {
            const dates = from && to ? occurrenceDates(entry.recurrence, entry.date, from, to) : [entry.nextDate];
            for (const date of dates) place(date, { ...entry, date, startDate: entry.date, occurrence: true });
        } else place(entry.date, entry);
    }
    for (const list of days.values()) list.sort((a, b) => a.time.localeCompare(b.time) || a.scheduledAt.localeCompare(b.scheduledAt));
    return days;
}
/** The monthly "same weekday" rule of a start day: its ordinal weekday (a fifth one is the last). */
export function monthlyWeekdayOf(startDate) {
    const day = new Date(startDate + "T00:00:00Z"), ordinal = Math.ceil(day.getUTCDate() / 7);
    return `${ordinal === 5 ? -1 : ordinal}${RECURRENCE_WEEKDAYS[day.getUTCDay()]}`;
}
/** A number in a UI language's ordinal form (English "1st", "2nd"): `schedule.ordinal.<the Intl.PluralRules ordinal category>`. */
export function ordinalText(n, { t, locale }) {
    return t(`schedule.ordinal.${new Intl.PluralRules(locale, { type: "ordinal" }).select(n)}`, { n });
}
/**
 * "the 2nd Tuesday" / "the last Friday" for a monthly byDay code ("2TU", "-1FR") in a UI language; the number in the
 * language's ordinal form (`ordinalText`). The words are `schedule.monthlyByWeekday.<weekday code>`, one for each weekday,
 * for the languages whose words follow the weekday's gender (Portuguese "na 1ª terça-feira", "no 1º sábado").
 */
export function monthlyWeekdayPhrase(code, { t, locale, weekdayName }) {
    const [, number, day] = /^(-?\d)(\w\w)$/u.exec(code) ?? [];
    const n = Number(number), weekday = weekdayName(RECURRENCE_WEEKDAYS.indexOf(day));
    if (n < 0) return t("schedule.monthlyByLastWeekday", { weekday });
    return t(`schedule.monthlyByWeekday.${day}`, { ordinal: ordinalText(n, { t, locale }), weekday });
}
/**
 * T144 (the audit of 0.8.23.16.3, Y16-05): every ordinal weekday of a monthly rule, as a list ("the 1st Monday, the last
 * Friday"): each one makes the entry fall, so each one is shown (only the first was, in the form and in the entry's line).
 */
export function monthlyWeekdaysPhrase(codes, words) {
    return codes.map((code) => monthlyWeekdayPhrase(code, words)).join(words.t("schedule.listSeparator"));
}
/**
 * v0.8.15.54: the form's recurrence controls as a rule for the server (null: a one-time entry).
 * v0.8.15.56: `existing` is the rule of the entry being edited (null for a new entry). A monthly rule keeps what it had
 * (its `byMonthDay` with "by date", its `byDay` with "by weekday"): a Character may ask for days or a weekday that the
 * start day does not show (day 15 from a start on the 1st, the last Friday), and editing the summary must not change
 * them. The start day decides only for a new entry, or when the monthly mode is switched to one the rule did not have.
 */
export function recurrenceFromForm({ freq, interval, weekdays, monthlyMode, startDate, until, existing = null }) {
    if (!freq || freq === "none") return null;
    const rule = { freq, interval: Math.max(1, Math.min(99, Number(interval) || 1)) };
    if (freq === "weekly" && weekdays?.length) rule.byDay = [...weekdays];
    if (freq === "monthly") Object.assign(rule, monthlyDaysOf(monthlyMode, startDate, existing));
    if (until) rule.until = until;
    return rule;
}
/** v0.8.23.63 (R24: recurrenceFromForm, 20, by its parts): the days of a monthly rule, kept from `existing` or from the start day. */
function monthlyDaysOf(monthlyMode, startDate, existing) {
    const kept = existing?.freq === "monthly" ? existing : null;
    if (monthlyMode === "weekday") {
        if (kept?.byDay?.length) return { byDay: [...kept.byDay] };
        return startDate ? { byDay: [monthlyWeekdayOf(startDate)] } : {};
    }
    return kept?.byMonthDay?.length ? { byMonthDay: [...kept.byMonthDay] } : {};
}

/** What a day cell shows: the first lines ("HH:mm summary") and how many more there are. */
export function dayCellSummary(entries, limit = MAX_DAY_CELL_ITEMS) {
    const list = entries ?? [];
    return { lines: list.slice(0, limit).map((entry) => `${entry.time} ${entry.summary}`), more: Math.max(0, list.length - limit), count: list.length };
}

export function installChatSchedule({ getChat, t, getLocale = () => "en" }) {
    const el = (id) => document.querySelector("#schedule-" + id);
    const dialog = el("dialog"), form = el("form"), list = el("list"), error = el("error");
    const calendarView = el("calendar-view"), dayView = el("day-view"), calendar = el("calendar");
    const time = el("time"), summary = el("summary"), save = el("save"), resetButton = el("reset");
    // v0.8.15.54: how the entry repeats.
    const repeat = el("repeat"), interval = el("interval"), weekdaysBox = el("weekdays"), monthlyMode = el("monthly-mode"), until = el("until"), repeatOptions = el("repeat-options");
    let chatId, documentState, editId, zone, defaultZone, formRevision, dirty = false, busy = false;
    let pendingRefresh = null; // a reading asked for while another went on: { pressed }
    let loadProblem = ""; // why the schedule could not be read ("": it was)
    let shownMonth = null, selectedDate = null, editStartDate = null, editRule = null; // v0.8.15.56: the edited entry's rule
    const endpoint = () => `/api/chats/${encodeURIComponent(chatId)}/schedule`;
    const showError = (e) => { error.textContent = String(e?.message ?? e); error.hidden = false; };
    /** What was said of a press is gone; why the schedule could not be read stays until it is read. */
    const clearError = () => { error.textContent = loadProblem; error.hidden = !loadProblem; };
    function setBusy(value) { busy = value; save.disabled = value; resetButton.disabled = value; }
    async function request(url, options = {}) {
        const response = await fetch(url, { cache: "no-store", ...options });
        const data = await response.json();
        if (!response.ok) throw new Error(response.status === 409 ? t("schedule.conflict") : data.error || response.statusText);
        return data;
    }
    function locale() { return getLocale() || "en"; }
    /** T291: the locale dates are written in (the Gregorian calendar and ASCII digits in every UI language). */
    function dateLocale() { return formatLocale(locale()); }
    function weekdayName(index, style = "short") {
        try { return new Intl.DateTimeFormat(dateLocale(), { weekday: style, timeZone: "UTC" }).format(new Date(Date.UTC(2023, 0, 1 + index))); }
        catch { return RECURRENCE_WEEKDAYS[index]; }
    }
    /** The weekday checkboxes, in the locale's week order (built once the locale is known). */
    function renderWeekdays(checked = []) {
        const weekStart = firstWeekday(locale());
        weekdaysBox.replaceChildren(...Array.from({ length: 7 }, (_, offset) => {
            const index = (weekStart + offset) % 7, code = RECURRENCE_WEEKDAYS[index];
            const label = document.createElement("label"); label.className = "schedule-weekday-choice";
            const box = document.createElement("input"); box.type = "checkbox"; box.value = code; box.checked = checked.includes(code);
            label.append(box, document.createTextNode(" " + weekdayName(index)));
            return label;
        }));
    }
    function selectedWeekdays() { return [...weekdaysBox.querySelectorAll("input:checked")].map((box) => box.value); }
    function showRepeatOptions() {
        const freq = repeat.value;
        repeatOptions.hidden = freq === "none";
        el("weekdays-row").hidden = freq !== "weekly";
        el("monthly-row").hidden = freq !== "monthly";
        el("interval-unit").textContent = intervalUnitText(freq);
        if (freq === "monthly") showMonthlyChoices();
    }
    const INTERVAL_UNIT_KEYS = { daily: "schedule.everyDays", weekly: "schedule.everyWeeks", monthly: "schedule.everyMonths" };
    function intervalUnitText(freq) { return INTERVAL_UNIT_KEYS[freq] ? t(INTERVAL_UNIT_KEYS[freq], { count: interval.value || 1 }) : ""; }
    /**
     * v0.8.15.56: the monthly choices say what the edited entry's rule has (its days, its weekdays); the start day only
     * for a new entry or for the mode the rule does not have.
     */
    function showMonthlyChoices() {
        const base = editId ? editStartDate : selectedDate;
        if (!base) return;
        const kept = editId && editRule?.freq === "monthly" ? editRule : null;
        monthlyMode.options[0].textContent = t("schedule.monthlyByDate", { day: kept?.byMonthDay?.length ? kept.byMonthDay.join(t("schedule.listSeparator")) : Number(base.slice(8, 10)) });
        monthlyMode.options[1].textContent = monthlyWeekdaysText(kept?.byDay?.length ? kept.byDay : [monthlyWeekdayOf(base)]); // T144: every weekday of the rule
    }
    function monthlyWeekdaysText(codes) { return monthlyWeekdaysPhrase(codes, { t, locale: locale(), weekdayName: (index) => weekdayName(index, "long") }); }
    /** The form's recurrence controls set from a rule (or cleared for a one-time entry). */
    function setRecurrence(rule) {
        repeat.value = rule?.freq ?? "none"; interval.value = String(rule?.interval ?? 1); until.value = rule?.until ?? "";
        renderWeekdays(rule?.freq === "weekly" ? rule.byDay ?? [] : []);
        monthlyMode.value = rule?.freq === "monthly" && rule.byDay ? "weekday" : "date";
        showRepeatOptions();
    }
    /** One line saying how an entry repeats, in the screen language. */
    function describeRule(entry) {
        const rule = entry.recurrence, count = rule.interval;
        let text;
        if (rule.freq === "daily") text = t("schedule.everyDays", { count });
        else if (rule.freq === "weekly") text = `${t("schedule.everyWeeks", { count })} ${(rule.byDay ?? []).map((code) => weekdayName(RECURRENCE_WEEKDAYS.indexOf(code))).join(t("schedule.listSeparator"))}`;
        else if (rule.byDay) text = `${t("schedule.everyMonths", { count })} ${monthlyWeekdaysText(rule.byDay)}`;
        else text = `${t("schedule.everyMonths", { count })} ${t("schedule.monthlyByDate", { day: (rule.byMonthDay ?? [Number((entry.startDate ?? entry.date).slice(8, 10))]).join(t("schedule.listSeparator")) })}`;
        const parts = [t("schedule.repeatSummary", { rule: text }), t("schedule.repeatFrom", { date: entry.startDate ?? entry.date })];
        if (rule.until) parts.push(t("schedule.repeatUntil", { date: rule.until }));
        parts.push(t("schedule.nextOccurrence", { date: entry.nextDate }));
        return parts.join(" ");
    }
    function dayTitle(date) {
        const [year, month, day] = date.split("-").map(Number);
        try { return new Intl.DateTimeFormat(dateLocale(), { dateStyle: "full", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day))); }
        catch { return date; }
    }
    function reset() {
        editId = undefined; editRule = null; dirty = false; form.reset(); zone = defaultZone; setRecurrence(null);
        formRevision = documentState?.revision; resetButton.hidden = true; save.textContent = t("common.add");
        el("zone").textContent = zone ? t("schedule.zone", { zone }) : "";
        el("changed").hidden = true;
    }
    function showView(view) {
        const day = view === "day";
        calendarView.hidden = day; dayView.hidden = !day; save.hidden = !day;
        time.disabled = !day; summary.disabled = !day; repeat.disabled = !day;
        if (!day) resetButton.hidden = true;
    }
    // v0.8.23.72 (R24, T54): renderCalendar (20) in its parts: the month's name, the weekdays' heads, a day's button and what it lists.
    function showMonthLabel(year, month) {
        try { el("month-label").textContent = new Intl.DateTimeFormat(dateLocale(), { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1))); }
        catch { el("month-label").textContent = `${year}-${pad(month)}`; }
    }
    /** The seven heads of the weekdays, from the locale's first day of the week. */
    function weekdayHeads(weekStart) {
        let weekdayFormat;
        try { weekdayFormat = new Intl.DateTimeFormat(dateLocale(), { weekday: "short", timeZone: "UTC" }); } catch { weekdayFormat = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }); }
        const heads = [];
        for (let index = 0; index < 7; index++) {
            const weekday = (weekStart + index) % 7;
            const head = document.createElement("div"); head.className = "schedule-weekday"; head.setAttribute("role", "columnheader");
            // 2023-01-01 was a Sunday.
            head.textContent = weekdayFormat.format(new Date(Date.UTC(2023, 0, 1 + weekday)));
            if (weekday === 0) head.classList.add("sunday"); if (weekday === 6) head.classList.add("saturday");
            heads.push(head);
        }
        return heads;
    }
    /** What a day with entries shows in its button: its first lines, how many more, and the count. */
    function dayItems(info) {
        const items = document.createElement("span"); items.className = "schedule-day-items";
        for (const line of info.lines) { const item = document.createElement("span"); item.className = "schedule-day-item"; item.textContent = line; items.append(item); }
        if (info.more) { const more = document.createElement("span"); more.className = "schedule-day-more"; more.textContent = `+${info.more}`; items.append(more); }
        const count = document.createElement("span"); count.className = "schedule-day-count"; count.textContent = String(info.count); count.setAttribute("aria-hidden", "true");
        return [items, count];
    }
    /** A day's button in the month's grid, opening the day. */
    function dayButton(cell, entries, today) {
        const info = dayCellSummary(entries);
        const button = document.createElement("button"); button.type = "button"; button.className = "schedule-day"; button.dataset.date = cell.date;
        button.setAttribute("role", "gridcell");
        if (!cell.inMonth) button.classList.add("outside");
        if (cell.date === today) { button.classList.add("today"); button.setAttribute("aria-current", "date"); }
        if (info.count) button.classList.add("has-entries");
        const weekday = new Date(cell.date + "T00:00:00Z").getUTCDay();
        if (weekday === 0) button.classList.add("sunday"); if (weekday === 6) button.classList.add("saturday");
        const number = document.createElement("span"); number.className = "schedule-day-number"; number.textContent = String(cell.day);
        button.append(number);
        if (info.count) button.append(...dayItems(info));
        button.setAttribute("aria-label", info.count ? `${dayTitle(cell.date)} — ${t("schedule.entryCount", { count: info.count })}` : dayTitle(cell.date));
        button.title = info.count ? entries.map((entry) => `${entry.time} ${entry.summary}`).join("\n") : "";
        button.addEventListener("click", () => openDay(cell.date));
        return button;
    }
    function renderCalendar() {
        const today = todayIn(defaultZone);
        if (!shownMonth) { const [year, month] = today.split("-").map(Number); shownMonth = { year, month }; }
        const { year, month } = shownMonth;
        showMonthLabel(year, month);
        const weekStart = firstWeekday(locale());
        const grid = monthGrid(year, month, weekStart);
        const byDate = entriesByDate(documentState?.entries, grid[0].date, grid[grid.length - 1].date);
        const cells = weekdayHeads(weekStart);
        for (const cell of grid) cells.push(dayButton(cell, byDate.get(cell.date) ?? [], today));
        calendar.replaceChildren(...cells);
    }
    function renderDay() {
        if (!selectedDate) return;
        el("day-label").textContent = dayTitle(selectedDate);
        const data = documentState;
        list.replaceChildren();
        if (!data) return; // not read: whether the day has entries is not known (so it is when the newest reading failed: loadProblem)
        const entries = entriesByDate(data.entries, selectedDate, selectedDate).get(selectedDate) ?? [];
        if (!entries.length && !loadProblem) { const p = document.createElement("p"); p.className = "form-note"; p.textContent = t("schedule.dayEmpty"); list.append(p); }
        for (const entry of entries) {
            const row = document.createElement("div"); row.className = "schedule-entry";
            const details = document.createElement("div"); details.className = "schedule-entry-details";
            const when = document.createElement("strong"); when.textContent = entry.timeZone === defaultZone ? entry.time : `${entry.time} (${entry.timeZone})`;
            const text = document.createElement("p"); text.textContent = entry.summary;
            const author = document.createElement("small"); author.textContent = t("schedule.updatedBy", { name: entry.updatedBy.name });
            details.append(when, text);
            if (entry.kind === "recurring") { const rule = document.createElement("p"); rule.className = "schedule-entry-rule"; rule.textContent = describeRule(entry); details.append(rule); }
            details.append(author);
            const edit = document.createElement("button"); edit.type = "button"; edit.className = "ghost-button"; edit.textContent = t("common.edit");
            edit.addEventListener("click", () => {
                if (busy) return;
                editId = entry.id; formRevision = data.revision; zone = entry.timeZone; dirty = false;
                editStartDate = entry.startDate ?? entry.date; editRule = entry.kind === "recurring" ? entry.recurrence : null;
                time.value = entry.time; summary.value = entry.summary; setRecurrence(editRule);
                el("zone").textContent = t("schedule.zone", { zone }); save.textContent = t("common.save");
                resetButton.hidden = false; el("changed").hidden = true; clearError(); summary.focus();
            });
            const remove = document.createElement("button"); remove.type = "button"; remove.className = "ghost-button danger"; remove.textContent = t("common.delete");
            remove.addEventListener("click", async () => {
                if (busy || !window.confirm(t("schedule.deleteConfirm", { summary: entry.summary }))) return;
                setBusy(true); clearError();
                try {
                    const doc = await request(endpoint() + "/" + encodeURIComponent(entry.id), { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedRevision: data.revision }) });
                    documentState = doc; reset(); render(doc);
                } catch (e) { showError(e); } finally { setBusy(false); await flushRefresh(); }
            });
            row.append(details, edit, remove); list.append(row);
        }
    }
    /**
     * The schedule as read, shown. What is being written stays; that the schedule changed meanwhile is said. A new entry touches no
     * other one, so it is always sent with the newest revision; an entry being edited is, once the user has read the schedule again
     * (`pressed`: [Refresh schedule]), as the refusal of a save asks.
     */
    function render(data, pressed = false) {
        const writing = dirty || Boolean(editId), before = formRevision;
        documentState = data; defaultZone = data.timeZone;
        if (loadProblem) { loadProblem = ""; clearError(); }
        if (!writing || !zone) { zone = defaultZone; el("zone").textContent = t("schedule.zone", { zone }); }
        if (!editId || pressed) formRevision = data.revision;
        if (!writing || pressed) el("changed").hidden = true;
        else if (before !== undefined && before !== data.revision) el("changed").hidden = false;
        renderCalendar();
        renderDay();
    }
    function openDay(date) {
        if (busy) return;
        selectedDate = date; reset(); clearError(); showView("day"); renderDay(); showRepeatOptions();
        time.focus();
    }
    function backToCalendar() {
        if (busy) return;
        selectedDate = null; reset(); clearError(); showView("calendar");
        if (documentState) renderCalendar();
    }
    function moveMonth(delta) {
        if (!shownMonth) return;
        const at = new Date(Date.UTC(shownMonth.year, shownMonth.month - 1 + delta, 1));
        shownMonth = { year: at.getUTCFullYear(), month: at.getUTCMonth() + 1 }; renderCalendar();
    }
    /** The schedule read again (`pressed`: the user asked with [Refresh schedule]). */
    async function refresh(pressed = false) {
        if (!chatId || !dialog.open) return;
        if (busy) { pendingRefresh = { pressed: pressed || pendingRefresh?.pressed === true }; return; }
        setBusy(true);
        try {
            const data = await request(endpoint());
            if (pressed) clearError();
            render(data, pressed);
        } catch (e) { loadProblem = String(e?.message ?? e); clearError(); renderDay(); }
        finally { setBusy(false); await flushRefresh(); }
    }
    async function flushRefresh() { const asked = pendingRefresh; pendingRefresh = null; if (asked) await refresh(asked.pressed); }
    el("open").addEventListener("click", async () => {
        const chat = getChat(); if (!chat || busy) return;
        chatId = chat.id; dialog.dataset.chatId = chatId; documentState = undefined; defaultZone = undefined; shownMonth = null; selectedDate = null; loadProblem = "";
        reset(); clearError(); showView("calendar");
        list.replaceChildren(); el("chat").textContent = chat.title; renderCalendar(); dialog.showModal(); await refresh();
    });
    el("prev-month").addEventListener("click", () => moveMonth(-1));
    el("next-month").addEventListener("click", () => moveMonth(1));
    el("today").addEventListener("click", () => { shownMonth = null; renderCalendar(); });
    el("back").addEventListener("click", backToCalendar);
    form.addEventListener("input", () => { dirty = true; resetButton.hidden = false; });
    repeat.addEventListener("change", () => { if (repeat.value === "weekly" && !selectedWeekdays().length && selectedDate) renderWeekdays([RECURRENCE_WEEKDAYS[new Date(selectedDate + "T00:00:00Z").getUTCDay()]]); showRepeatOptions(); });
    interval.addEventListener("input", showRepeatOptions);
    renderWeekdays();
    resetButton.addEventListener("click", async () => { if (busy) return; reset(); clearError(); await refresh(); });
    el("refresh").addEventListener("click", () => { void refresh(true); });
    form.addEventListener("submit", async (event) => {
        event.preventDefault(); if (busy || !selectedDate) return;
        if (!Number.isSafeInteger(formRevision) || !zone) { showError(t("schedule.reloadFirst")); return; }
        setBusy(true); clearError();
        try {
            // The day is fixed by the calendar cell that opened this view (for a repeating entry, its start day).
            const recurrence = recurrenceFromForm({ freq: repeat.value, interval: interval.value, weekdays: selectedWeekdays(), monthlyMode: monthlyMode.value, startDate: editId ? editStartDate : selectedDate, until: until.value, existing: editId ? editRule : null });
            const doc = await request(endpoint() + (editId ? "/" + encodeURIComponent(editId) : ""), {
                method: editId ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ expectedRevision: formRevision, date: editId ? editStartDate : selectedDate, time: time.value, timeZone: zone, summary: summary.value, ...(recurrence || editId ? { recurrence } : {}) }),
            });
            documentState = doc; reset(); render(doc);
        } catch (e) { showError(e); } finally { setBusy(false); await flushRefresh(); }
    });
    window.addEventListener("yaori-schedule-updated", (event) => {
        if (dialog.open && (!event.detail?.chatId || event.detail.chatId === chatId)) void refresh();
    });
}
