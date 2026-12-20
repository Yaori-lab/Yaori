// v0.8.19.125 ([Settings] opened one more Settings page at every click; the other screens likewise): a screen already open in
// a tab this page opened is brought to the front instead of opening another tab. `key` names the screen (its page and what it
// shows: another Character's editor is another tab). This file is the same in Akane Chat and Heaven's Door.
const tabs = new Map();

/** The tab of `key` when it is still open (else null). */
export function openedTab(key) {
    const tab = tabs.get(key);
    if (tab && !tab.closed) return tab;
    tabs.delete(key);
    return null;
}
/** Brings the tab of `key` to the front; false when there is none. */
export function focusOpened(key) {
    const tab = openedTab(key);
    if (!tab) return false;
    try { tab.focus(); return true; } catch { return false; }
}
/** Remembers the tab opened for `key` (after it was opened some other way, e.g. before a screen was started). */
export function keepTab(key, tab) { if (tab) tabs.set(key, tab); }
// v0.8.19.157: openOnce is gone (the only tabs are the chat, Settings and AI Model Activity; the others are drawn over a page).
