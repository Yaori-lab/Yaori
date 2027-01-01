// T346: the first chat. The first screen (Heaven's Door's Settings page) comes back with ?firstChat=1 once an API key or a local AI is
// there: the Concierge's chat of the screen's language opens by itself as soon as the Concierge is there (it is being made meanwhile), if the
// user is still at the list of chats. In a Concierge's chat where the user has said nothing yet, three questions can be sent with a press.

/** How long the Concierge is waited for; after that the list of chats stays as it is. */
export const WAIT_MS = 60_000;
const CONCIERGE = "concierge-", QUESTIONS = ["whatCanIDo", "makeCharacter", "howMuchFree"];

/** The Concierge's chat to open: of the screen's language, else the English one; undefined while there is none. */
function conciergeChat(chats, locale) {
    return chats.find((chat) => chat.id === `${CONCIERGE}${locale}`) ?? chats.find((chat) => chat.id === `${CONCIERGE}en`);
}
/** Whether the address asks for the first chat; asked once (a reload does not open it again). */
export function firstChatAsked(win = window) {
    const url = new URL(win.location.href);
    if (!url.searchParams.has("firstChat")) return false;
    url.searchParams.delete("firstChat"); win.history.replaceState(win.history.state, "", url.href);
    return true;
}

/**
 * `messages`: where the chat's messages are drawn; `questions`, `preparing`: the places of the questions and of the words while waiting;
 * `chats`, `locale`, `atList`, `chat`, `fromStart`: the page as it is now (`fromStart`: no earlier page of the chat is left undrawn).
 */
export function installFirstChat({ t, messages, questions, preparing, chats, locale, atList, chat, fromStart, openChat, send }) {
    let until = 0;
    function look() {
        if (!until) return;
        // a Concierge of another language is opened only when none of the screen's language came in time
        const late = Date.now() >= until, found = conciergeChat(chats(), locale());
        if (!atList()) { stop(); return; }
        if (found && (late || found.id === `${CONCIERGE}${locale()}`)) { stop(); void openChat(found.id); return; }
        if (late) stop();
    }
    function stop() { until = 0; preparing.hidden = true; }
    function open() {
        until = Date.now() + WAIT_MS;
        preparing.textContent = t("firstChat.preparing"); preparing.hidden = false;
        setTimeout(look, WAIT_MS);
        look();
    }
    function offer() {
        const now = chat();
        questions.hidden = !now?.id.startsWith(CONCIERGE) || !fromStart() || !messages.querySelector(".message-row") || messages.querySelector(".message-row.user") !== null;
        if (!questions.hidden) questions.replaceChildren(...QUESTIONS.map(questionButton));
    }
    function questionButton(name) {
        const button = document.createElement("button");
        button.type = "button"; button.className = "first-chat-question"; button.textContent = t(`firstChat.${name}`);
        button.addEventListener("click", () => { questions.hidden = true; send(button.textContent); });
        return button;
    }
    window.addEventListener("akane-chats-loaded", look);
    new MutationObserver(offer).observe(messages, { childList: true });
    return { open };
}
