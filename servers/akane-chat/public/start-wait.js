// T346: while the first start gets something ready (Heaven's Door for the first screen; then the Concierge), nothing of the chat page can
// be pressed or reached by the keyboard (`page` is inert, as index.html has it from the start) and a card says what is waited for. The
// card is seen only after a moment (style.css .start-wait), so an ordinary start shows none. Whatever happens, it ends after LIMIT_MS.
export const LIMIT_MS = 60_000;

/** `page`: what cannot be used meanwhile; `card`, `words`: the waiting card and its words. The page is waiting already when this is called. */
export function installStartWait({ page, card, words }) {
    let timer = 0;
    function end() { clearTimeout(timer); page.inert = false; card.hidden = true; }
    /** Waits (or goes on waiting, with other words). */
    function begin(text) {
        clearTimeout(timer); timer = setTimeout(end, LIMIT_MS);
        words.textContent = text; page.inert = true; card.hidden = false;
    }
    begin("");
    return { begin, end };
}
