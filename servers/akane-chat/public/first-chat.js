// T346: the first chat. The first screen (Heaven's Door's Settings page) comes back with ?firstChat=1 once an API key or a local AI is
// there: the list of chats waits for the Concierge and the Butler to be there (they are being made; nothing can be pressed meanwhile:
// start-wait.js), and the user chooses whom to talk with: no chat opens by itself. In the chat of either, where the user has said
// nothing yet, three questions can be sent with a press.

import { LIMIT_MS } from "./start-wait.js";

const GUIDE = /^(?:concierge|butler)-/u, QUESTIONS = ["whatCanIDo", "makeCharacter", "howMuchFree"];

/** Whether the address asks for the first chat; asked once (a reload does not wait again). */
export function firstChatAsked(win = window) {
    const url = new URL(win.location.href);
    if (!url.searchParams.has("firstChat")) return false;
    url.searchParams.delete("firstChat"); win.history.replaceState(win.history.state, "", url.href);
    return true;
}

/**
 * `messages`: where the chat's messages are drawn; `questions`: the place of the questions; `wait`: the waiting card (start-wait.js);
 * `offer`: has the Concierge and the Butler made, and answers the ids of those the list will have; `chats`, `chat`, `fromStart`: the page
 * as it is now (`fromStart`: no earlier page of the chat is left undrawn).
 */
export function installFirstChat({ t, messages, questions, wait, offer, chats, chat, fromStart, send }) {
    let until = 0, guides = null; // guides: the ids waited for; null until the server has said them
    function look() {
        if (!until) return;
        const there = (id) => chats().some((item) => item.id === id && item.characterConnected);
        if (Date.now() >= until || guides?.every(there)) { until = 0; wait.end(); }
    }
    async function open() {
        until = Date.now() + LIMIT_MS; guides = null;
        wait.begin(t("firstChat.preparing"));
        setTimeout(look, LIMIT_MS);
        guides = await offer();
        look();
    }
    function showQuestions() {
        const now = chat();
        questions.hidden = !GUIDE.test(now?.id ?? "") || !fromStart() || !messages.querySelector(".message-row") || messages.querySelector(".message-row.user") !== null;
        if (!questions.hidden) questions.replaceChildren(...QUESTIONS.map(questionButton));
    }
    function questionButton(name) {
        const button = document.createElement("button");
        button.type = "button"; button.className = "first-chat-question"; button.textContent = t(`firstChat.${name}`);
        button.addEventListener("click", () => { questions.hidden = true; send(button.textContent); });
        return button;
    }
    window.addEventListener("akane-chats-loaded", look);
    new MutationObserver(showQuestions).observe(messages, { childList: true });
    return { open, waiting: () => until > 0 };
}
