// v0.8.18.0: the time zone moved from the menu into the chat's 🌐. It can be set for all chats or for
// each chat; the default is all chats, and the default is the local time (the PC's time zone). Saved with the 🌐 dialog's
// [Save] (Akane Chat's /api/chats/<id>/time-zone); then the page shows the times again (the "yaori-time-zone-changed" event).
export function installChatTimeZone({ getChat, t }) {
    const $ = (selector) => document.querySelector(selector);
    const scope = $("#chat-time-zone-scope"), zone = $("#chat-time-zone"), note = $("#chat-time-zone-note"), error = $("#chat-time-zone-error");
    let chatId = null, loaded = null;
    const endpoint = () => `/api/chats/${encodeURIComponent(chatId)}/time-zone`;
    async function request(options = {}) {
        const response = await fetch(endpoint(), { cache: "no-store", ...options });
        const value = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(value.error || response.statusText);
        return value;
    }
    function render(state) {
        loaded = state;
        const local = document.createElement("option"); local.value = "local"; local.textContent = t("chatTimeZone.local", { zone: state.localZone });
        zone.replaceChildren(local, ...state.timeZones.map((name) => { const option = document.createElement("option"); option.value = name; option.textContent = name; return option; }));
        scope.value = state.scope;
        zone.value = state.timeZone;
        updateNote();
    }
    /** "All chats" shows (and edits) the zone of all chats; "This chat only" the chat's own (from all chats' zone at first). */
    function updateNote() { note.textContent = scope.value === "all" ? t("chatTimeZone.allNote") : ""; note.hidden = scope.value !== "all"; }
    scope.addEventListener("change", () => { if (loaded && scope.value === "all") zone.value = loaded.allChats; updateNote(); });
    $("#conversation-language-open").addEventListener("click", async () => {
        const chat = getChat(); if (!chat) return;
        chatId = chat.id; loaded = null; error.hidden = true; zone.disabled = true; scope.disabled = true;
        try { render(await request()); }
        catch (value) { error.textContent = String(value?.message ?? value); error.hidden = false; }
        finally { zone.disabled = false; scope.disabled = false; }
    });
    $("#conversation-language-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!loaded || !chatId) return;
        if (scope.value === loaded.scope && zone.value === loaded.timeZone) return; // nothing changed
        error.hidden = true;
        try {
            render(await request({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope: scope.value, timeZone: zone.value }) }));
            window.dispatchEvent(new CustomEvent("yaori-time-zone-changed", { detail: { chatId } }));
        } catch (value) { error.textContent = String(value?.message ?? value); error.hidden = false; }
    });
}
