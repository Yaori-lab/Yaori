// T346: an AI service's limit of use, said where the reply would have been. A limit that is back within a minute is waited for by the Character:
// the seconds left, and a button that stops the wait. A longer one: when it is back, and three ways to go on
// at once. A busy AI service is waited for in the same way; when it stays busy, or takes less in one request than the reply needs, the same ways but the credits. An AI added from here is used by the Characters whose AI service reached its limit, without a setting to change.
import { screenDate, screenTime } from "./screen-clock.js"; // times in the zone of all chats and the UI language

const CREDITS = "https://openrouter.ai/settings/credits";

/** When a limit is back: the time, with its date when that is not today. */
function backAt(until, locale) {
    const at = new Date(until), day = screenDate(at) === screenDate() ? {} : { month: "short", day: "numeric" };
    return screenTime(at, { ...day, hour: "numeric", minute: "2-digit" }, locale);
}

/**
 * `openKey`, `openLocal`: the screens where an AI is added; the page calls `added()` when one may have been added there, `ended()` when
 * such a screen closes or is opened from elsewhere (`localEnded()`: the local AI window), and `onward(open)` when that window hands over to another.
 */
export function installFreeLimit({ t, locale, request, openKey, openLocal }) {
    /** While a screen opened from a limit is open: the Character whose reply the limit stopped, its bubble, and the AI models there were before. */
    let going = null;
    const element = (name, className, text = "") => Object.assign(document.createElement(name), { className, textContent: text });
    const button = (words, act) => { const made = element("button", "small-button", words); made.type = "button"; made.addEventListener("click", act); return made; };
    const listed = (names) => new Intl.ListFormat(locale(), { type: "conjunction" }).format(names);

    /** The bubble of a reply that waits, until the next piece of it comes (`waitingOver`). */
    function waits(bubble, chatId, event) {
        const words = element("div", "limit-words"), stop = button(t("freeLimit.stop"), () => { void stopWait(stop, words, chatId, event.speakerId); });
        const tell = () => {
            const seconds = Math.max(0, Math.ceil((Date.parse(event.waitUntil) - Date.now()) / 1000));
            words.textContent = t(event.busy ? "freeLimit.busyWaiting" : "freeLimit.waiting", { seconds: new Intl.NumberFormat(locale()).format(seconds) });
            if (!seconds || !bubble.isConnected) clearInterval(timer);
        };
        waitingOver(bubble);
        const timer = setInterval(tell, 1000);
        bubble.limitTimer = timer; bubble.classList.add("limit");
        bubble.replaceChildren(words, stop); tell();
    }
    function waitingOver(bubble) {
        if (!bubble.limitTimer) return;
        clearInterval(bubble.limitTimer); bubble.limitTimer = 0; bubble.classList.remove("limit"); bubble.replaceChildren();
    }
    async function stopWait(stop, words, chatId, speakerId) {
        stop.disabled = true;
        try { await request(`/api/chats/${encodeURIComponent(chatId)}/stop-wait`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ speakerId }) }); }
        catch (error) { stop.disabled = false; words.textContent = t("error.eventPrefix", { message: error.message }); }
    }

    /** The bubble of a reply that a limit stopped. */
    function stopped(bubble, { speakerId, limit }) {
        if (limit.span === "minute") { bubble.textContent = t("freeLimit.minute"); return; }
        const credits = element("a", "small-button", t("freeLimit.credits"));
        credits.href = CREDITS; credits.target = "_blank"; credits.rel = "noopener";
        offer(bubble, speakerId, t("freeLimit.day", { time: backAt(limit.until, locale()) }), [[credits, limit.service === "openrouter" ? "creditsNote" : "creditsNew"]]);
    }
    /** The bubble of a reply a busy AI service did not make, although it was asked again: later, or with another AI. */
    function busy(bubble, { speakerId }) { offer(bubble, speakerId, t("freeLimit.busy"), []); }
    /** The bubble of a reply that needs more than the AI service takes in one request: waiting does not help, another AI does. */
    function tooLarge(bubble, { speakerId }) { offer(bubble, speakerId, t("freeLimit.tooLarge"), []); }
    /** What happened, and the ways to go on: those given (a control and its note), then another AI by its key or on this device. */
    function offer(bubble, speakerId, words, first) {
        const ways = [], result = element("div", "limit-words"), add = (open) => () => { void goingToAdd(result, speakerId, open); };
        for (const [control, note] of [...first, [button(t("freeLimit.key"), add(openKey)), "keyNote"], [button(t("freeLimit.local"), add(openLocal)), "localNote"]]) {
            const way = element("div", "limit-way"); way.append(control, element("span", "limit-note", t(`freeLimit.${note}`))); ways.push(way);
        }
        result.setAttribute("role", "status"); result.hidden = true;
        bubble.classList.add("limit"); bubble.replaceChildren(element("div", "limit-words", words), ...ways, result);
    }
    function say(result, text) { result.textContent = text; result.hidden = false; }
    async function goingToAdd(result, speakerId, open) {
        let known;
        try { known = (await request("/api/admin/default-model")).models.map((model) => model.id); }
        catch (error) { say(result, t("error.eventPrefix", { message: error.message })); return; }
        opened(open, { result, speakerId, known });
    }
    function opened(open, next) {
        open(); // it ends what an earlier screen was opened for
        going = next && { ...next, screen: open };
    }
    /** With an AI added in the screen opened from a limit, the Characters go over to it. */
    async function added() {
        if (!going) return;
        const mine = going, { result, speakerId, known } = mine;
        try {
            const answer = await request("/api/admin/default-model/go-on", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ character: speakerId, known }) });
            if (answer.model === null) return;
            if (going === mine) going = null;
            const names = (...results) => answer.characters.filter((item) => results.includes(item.result)).map((item) => item.name);
            const lines = [["now", names("now", "unchanged")], ["later", names("pending")], ["failed", names("failed")]].filter(([, who]) => who.length);
            say(result, lines.map(([key, who]) => t(`freeLimit.${key}`, { names: listed(who), model: answer.label })).join(" "));
        } catch (error) { say(result, t("error.eventPrefix", { message: error.message })); }
    }
    /** What is added from now on is not for a limit: nobody goes over to it. */
    function ended() { going = null; }
    /** The local AI window has closed (its close may be told after it handed over to another: that one goes on). */
    function localEnded() { if (going?.screen === openLocal) ended(); }
    const onward = (open) => opened(open, going);
    return { waits, waitingOver, stopped, busy, tooLarge, added, ended, localEnded, onward };
}
