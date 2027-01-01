// v0.8.19.237 (a word with one Character during a group chat, without going back and forth between chats): in a group chat a
// Character's icon opens a sheet at the bottom of the chat screen with that Character's 1:1 chat (its last messages and a field to
// write in). What is said there is the 1:1 chat's (kept there; [Open the 1:1 chat] shows all of it).
// Click (mouse, pen) or tap opens the sheet. The Active Context window keeps the mouse's hover; with a finger it is a long press
// (LONG_PRESS_MS), and a tap does not give the icon the focus (which would open that window too).
// When the Character writes in its 1:1 chat and it is not read yet, its icons in the group chat wear the red "!" (as the talk list's).
import { renderMessageHtml } from "./message-format.js";
import { drawDiagrams } from "./mermaid-diagram.js"; // T322

export const LONG_PRESS_MS = 500;
export const SHEET_MESSAGES = 30; // the 1:1 chat's last messages in the sheet
/**
 * 0.9 (T265): Enter (without Shift) sends, but not the Enter that ends a conversion of the input method: Safari ends the composition
 * before its keydown (isComposing false), so its key code 229 is looked at too. The chat's field and the sheet's.
 */
export function sendsOnEnter(event) { return event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229; }
const MOVE_TOLERANCE_PX = 10; // a finger moving more than this is a scroll, not a press

export function installSideChat({ root, sheet, t, request, chatNow, chatsNow, activeUserId, unreadOf, markRead, openFullChat, sayFailure,
    cognition, document: doc = document, window: win = window }) {
    const part = (selector) => sheet.querySelector(selector);
    const list = part(".side-chat-messages"), note = part(".side-chat-note"), form = part(".side-chat-form");
    const input = part(".side-chat-input"), send = part(".side-chat-send"), title = part(".side-chat-title");
    let characterId = null, characterName = "", generation = 0, press = null, pressOpened = false, waiting = false;
    let drawn = new Set(); // v0.8.22.60: the IDs of the messages the sheet shows: only a speech among them is marked read (markRead)
    const sending = new Set(); // T338: the Characters a word is on its way to: no second one is sent meanwhile, by [Send] or Enter
    const drafts = new Map(); // v0.8.22.76: each Character's draft (its ID -> the text), while the page is open
    const inGroup = () => chatNow()?.kind === "group";
    const avatarAt = (target) => {
        const avatar = target?.closest?.("[data-character-avatar-id]");
        return avatar && root.contains(avatar) && inGroup() ? avatar : null;
    };
    const individualChat = (id) => chatsNow().find((chat) => chat.id === id && chat.kind === "individual") ?? null;
    const nameOf = (avatar) => avatar.dataset.characterAvatarName || avatar.dataset.characterAvatarId;

    function messageItem(message) {
        const item = doc.createElement("div");
        item.className = `side-chat-message${typeof message.userId === "string" ? " user" : ""}`;
        const speaker = doc.createElement("div"); speaker.className = "side-chat-speaker"; speaker.textContent = message.speakerName || message.speakerId || "";
        const bubble = doc.createElement("div"); bubble.className = "bubble"; bubble.innerHTML = renderMessageHtml(message.content || "");
        drawDiagrams(bubble, t); // T322
        item.append(speaker, bubble);
        return item;
    }
    function showNote(text) { note.textContent = text; note.hidden = !text; }
    const isMember = (chat) => Boolean(chat) && (chat.userIds ?? []).includes(activeUserId());
    /** [Send] of the Character whose sheet it is: for a member of its 1:1 chat, and while no word is on its way to it. */
    function allowSend() { send.disabled = !isMember(individualChat(characterId)) || sending.has(characterId); }
    /** Whether the active USER may write in the Character's 1:1 chat (null: no such chat for this USER); the field and note follow. */
    function access(chat) {
        const member = isMember(chat);
        input.disabled = !member; allowSend();
        if (!chat) { list.replaceChildren(); drawn = new Set(); showNote(t("sideChat.noChat")); }
        else if (!member) showNote(t("sideChat.readOnly"));
        return member;
    }
    /** T346: a reply that failed: why, where it would have been. */
    function failureItem(event) {
        const item = messageItem({ speakerId: event.speakerId, speakerName: event.speakerName });
        sayFailure(item.children[1], event);
        return item;
    }
    /** The last messages drawn, the newest in view, then the failures; the note says whether the Character's answer is awaited. */
    function draw(messages, failures, member) {
        list.replaceChildren(...messages.map(messageItem), ...failures.map(failureItem)); drawn = new Set(messages.map((message) => message.id));
        if (!list.children.length) list.append(Object.assign(doc.createElement("p"), { className: "status", textContent: t("sideChat.empty") }));
        list.scrollTop = list.scrollHeight;
        if (failures.length || answered(messages)) waiting = false;
        if (member) showNote(waiting ? t("sideChat.waiting", { name: characterName }) : "");
    }
    const answered = (messages) => messages.length > 0 && typeof messages.at(-1).userId !== "string";
    /** The last messages of the 1:1 chat, and the failures of the reply to them while there is none. */
    async function read(id) {
        const at = `/api/chats/${encodeURIComponent(id)}`, answer = await request(`${at}/messages?last=${SHEET_MESSAGES}`); // 0.9 (T265): only what is shown
        const messages = (Array.isArray(answer) ? answer : answer.messages ?? []).slice(-SHEET_MESSAGES);
        return { messages, failures: answered(messages) ? [] : (await request(`${at}/presentations`)).filter((item) => item.type === "error") };
    }
    /** The 1:1 chat's last messages, read again (after a reply too); what is shown is read, as in the chat itself. */
    async function load() {
        const id = characterId, expected = ++generation, chat = individualChat(id), member = access(chat);
        if (!chat) return;
        let now;
        try { now = await read(id); }
        catch (error) { if (expected === generation) showNote(t("sideChat.failed", { message: error.message })); return; }
        if (expected !== generation) return;
        draw(now.messages, now.failures, member);
        if (!sheet.hidden && doc.visibilityState === "visible") markRead(id, drawn);
        sync();
    }
    /** v0.8.22.76: the field's text is the draft of the Character whose sheet it is (kept when another is opened, or the sheet closed). */
    function keepDraft() {
        if (!characterId) return;
        if (input.value) drafts.set(characterId, input.value); else drafts.delete(characterId);
    }
    function open(avatar, typing = false) {
        cognition?.hide();
        keepDraft();
        characterId = avatar.dataset.characterAvatarId; characterName = nameOf(avatar); waiting = false;
        title.textContent = t("sideChat.title", { name: characterName });
        list.replaceChildren(); drawn = new Set(); showNote(""); input.value = drafts.get(characterId) ?? ""; // v0.8.22.76: its own draft
        sheet.hidden = false;
        if (typing) input.focus(); // with a mouse or the keyboard; with a finger the screen keyboard waits for a tap in the field
        void load();
    }
    function close() {
        if (sheet.hidden) return;
        keepDraft(); // v0.8.22.76: back in the field when the sheet is opened again
        sheet.hidden = true; characterId = null; generation++;
        sync();
    }
    /**
     * v0.8.22.38: what was written into the field for the same Character while the word was on its way is the next draft: it
     * stays (it was emptied with the word that was sent). The draft is emptied only when it still holds what was sent.
     * v0.8.22.76: the draft of the Character the word was sent to: in the field while its sheet is open, else kept for it.
     */
    function emptyUnlessWrittenSince(id, written) {
        if (id === characterId && !sheet.hidden) { if (input.value === written) input.value = ""; return; }
        if (drafts.get(id) === written) drafts.delete(id);
    }
    async function submit(event) {
        event.preventDefault();
        const written = input.value, text = written.trim(), id = characterId;
        if (!text || !id || sending.has(id)) return; // T338: Enter sent it again while it was on its way
        sending.add(id); allowSend();
        try {
            await request(`/api/chats/${encodeURIComponent(id)}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text, attachmentIds: [] }) });
        } catch (error) { showNote(t("sideChat.failed", { message: error.message })); return; }
        finally { sending.delete(id); allowSend(); }
        // v0.8.22.31: when another Character's chat was opened while this one was being sent, what is in the field now is a draft
        // for that Character: it stays. v0.8.22.76: the draft of the Character the word was sent to is emptied, wherever it is.
        emptyUnlessWrittenSince(id, written);
        if (id !== characterId) return;
        waiting = true;
        await load();
    }
    /** The red "!" on a Character's icons in the group chat while its 1:1 chat has words not read yet (not while its sheet is open). */
    function sync() {
        const group = inGroup();
        if (characterId && !sheet.hidden && unreadOf(characterId) && doc.visibilityState === "visible") markRead(characterId, drawn); // shown in the sheet (v0.8.22.60: when drawn)
        for (const avatar of root.querySelectorAll("[data-character-avatar-id]")) {
            const id = avatar.dataset.characterAvatarId, unread = group && id !== characterId && unreadOf(id);
            avatar.classList.toggle("side-chat-avatar", group);
            let badge = avatar.querySelector(":scope > .side-chat-badge");
            if (unread && !badge) {
                badge = doc.createElement("span"); badge.className = "speech-unread-badge side-chat-badge"; badge.textContent = "!";
                badge.setAttribute("aria-label", t("sideChat.unread", { name: nameOf(avatar) }));
                avatar.append(badge);
            } else if (!unread && badge) badge.remove();
            avatar.classList.toggle("side-chat-unread", Boolean(unread));
        }
    }

    function endPress() { if (press) win.clearTimeout(press.timer); press = null; }
    function pressStart(event) {
        const avatar = event.pointerType === "touch" ? avatarAt(event.target) : null;
        if (!avatar) return;
        event.preventDefault(); // a tap does not give the icon the focus (the Active Context window would open with it)
        pressOpened = false;
        press = { x: event.clientX, y: event.clientY, timer: win.setTimeout(() => {
            press = null;
            if (avatar.dataset.cognitionCharacterId) { pressOpened = true; cognition?.open(avatar); }
        }, LONG_PRESS_MS) };
    }
    function pressMove(event) {
        if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_TOLERANCE_PX) endPress();
    }
    function clicked(event) {
        const avatar = avatarAt(event.target);
        if (!avatar) return;
        if (pressOpened) { pressOpened = false; return; } // the long press showed the Active Context window
        open(avatar, event.pointerType !== "touch");
    }
    function keyed(event) {
        if (event.key === "Escape" && !sheet.hidden && (sheet.contains(doc.activeElement) || doc.activeElement === doc.body)) { event.preventDefault(); close(); return; }
        const avatar = (event.key === "Enter" || event.key === " ") ? avatarAt(event.target) : null;
        if (avatar) { event.preventDefault(); open(avatar, true); }
    }
    function outside(event) { if (pressOpened && !event.target?.closest?.(".cognition-hover")) { pressOpened = false; cognition?.hide(); } }

    root.addEventListener("pointerdown", pressStart);
    root.addEventListener("pointermove", pressMove);
    for (const type of ["pointerup", "pointercancel"]) root.addEventListener(type, endPress);
    root.addEventListener("contextmenu", (event) => { if (avatarAt(event.target)) event.preventDefault(); }); // the long press is not a menu
    root.addEventListener("click", clicked);
    doc.addEventListener("keydown", keyed);
    doc.addEventListener("pointerdown", outside, true);
    form.addEventListener("submit", (event) => { void submit(event); });
    input.addEventListener("keydown", (event) => { if (sendsOnEnter(event)) { event.preventDefault(); form.requestSubmit(); } });
    part(".side-chat-close").addEventListener("click", close);
    part(".side-chat-open-full").addEventListener("click", () => { const id = characterId; close(); if (id) openFullChat(id); });
    for (const type of ["akane-chat-updated", "yaori-reply-failed"]) win.addEventListener(type, (event) => { if (characterId && event.detail?.chatId === characterId) void load(); });
    win.addEventListener("yaori-current-chat-changed", () => { if (!inGroup()) close(); sync(); });
    win.addEventListener("akane-chats-loaded", () => sync()); // the chats read again: which 1:1 chats are unread
    new win.MutationObserver(() => sync()).observe(root, { childList: true });
    return { sync, close, open, isOpenFor: (id) => !sheet.hidden && id === characterId };
}
