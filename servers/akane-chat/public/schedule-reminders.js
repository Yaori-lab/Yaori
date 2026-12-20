/** USER notification UI. Server time is authoritative; GET never acknowledges. */
export function installScheduleReminders({ getChat, t }) {
    const el = (id) => document.querySelector('#schedule-' + id);
    const badge = el('notification-badge'), button = el('open'), dialog = el('dialog');
    const notices = el('notices'), list = el('notices-list'), error = el('error');
    let sequence = 0, shownChat, shown = new Map();
    function updateBadge(count) {
        badge.hidden = count === 0;
        const label = count ? t('schedule.unread', { count }) : t('schedule.title');
        button.setAttribute('aria-label', label); button.setAttribute('title', label);
    }
    function resetShown() { shown.clear(); shownChat = undefined; list.replaceChildren(); notices.hidden = true; }
    const visible = (id) => !document.hidden && dialog.open && dialog.dataset.chatId === id && getChat()?.id === id;
    async function request(url, options = {}) {
        const response = await fetch(url, { cache: 'no-store', ...options });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || response.statusText);
        return data;
    }
    /** One notice: when (with its time zone) and what. */
    function noticeRow(reminder) {
        const row = document.createElement('div'); row.className = 'schedule-notice';
        const when = document.createElement('strong');
        when.textContent = `${reminder.date} ${reminder.time} (${reminder.timeZone})`;
        const summary = document.createElement('p'); summary.textContent = reminder.summary;
        row.append(when, summary);
        return row;
    }
    /** The notices shown in the open dialog of this chat: the ones shown before it closes, with the new ones. */
    function showReminders(id, reminders) {
        if (shownChat !== id) { resetShown(); shownChat = id; }
        for (const reminder of reminders) shown.set(reminder.id, reminder);
        list.replaceChildren(...[...shown.values()].map(noticeRow));
        notices.hidden = shown.size === 0;
    }
    /** Marks the notices received once the open, visible dialog could paint them; false when it closed or another chat came first (they stay unread). */
    async function received(ticket, id, url, reminders) {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        if (ticket !== sequence || !visible(id)) return false;
        await request(url + '/received', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: reminders.map((item) => item.id) }) });
        return true;
    }
    /** Whether a refresh is still the latest one, for the chat shown now. */
    const current = (ticket, id) => ticket === sequence && getChat()?.id === id;
    /** A refresh that failed: said in the open dialog, else in the console. The indicator is not cleared after an unsuccessful read/receipt. */
    function refreshFailed(id, e) {
        if (visible(id)) { error.textContent = String(e?.message ?? e); error.hidden = false; }
        else console.error('Schedule notification refresh failed', e);
    }
    async function refresh() {
        const ticket = ++sequence, id = getChat()?.id;
        if (!id) { updateBadge(0); resetShown(); return; }
        const url = `/api/chats/${encodeURIComponent(id)}/schedule-reminders`;
        try {
            const data = await request(url);
            if (!current(ticket, id)) return;
            updateBadge(data.reminders.length);
            if (!visible(id)) return;
            showReminders(id, data.reminders);
            if (!data.reminders.length) return;
            if (!(await received(ticket, id, url, data.reminders))) return;
            // Do not erase the just-shown notification text: keep it until this dialog closes.
            if (current(ticket, id)) await refresh();
        } catch (e) {
            if (current(ticket, id)) refreshFailed(id, e);
        }
    }
    button.addEventListener('click', () => { void refresh(); });
    el('refresh').addEventListener('click', () => { void refresh(); });
    dialog.addEventListener('close', () => { ++sequence; resetShown(); void refresh(); });
    window.addEventListener('yaori-current-chat-changed', () => { ++sequence; updateBadge(0); resetShown(); void refresh(); });
    for (const name of ['yaori-schedule-updated', 'yaori-schedule-reminders-updated']) {
        window.addEventListener(name, (event) => {
            if (!event.detail?.chatId || event.detail.chatId === getChat()?.id) void refresh();
        });
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
    window.addEventListener('online', () => { void refresh(); });
    void refresh();
    return { refresh };
}
