// T315 (Safari offers no install, and since iOS 26 its Share button is inside the "⋯"
// menu): on an iPhone or iPad, in Safari and not in the app added to the home screen (app-window.js), the chat page says how to add
// it, in one line with [Close]. Closed, it is not shown again on that device (the browser keeps it).
import { isAppWindow } from "./app-window.js";

const CLOSED_KEY = "yaori.homeScreenHint.closed";
// The browsers of an iPhone or iPad other than Safari name themselves in their user agent (Chrome, Firefox, Edge, Opera)
const OTHER_BROWSERS = /CriOS|FxiOS|EdgiOS|OPiOS/u;

/** Safari of an iPhone or iPad (an iPad's Safari says "Macintosh" by default, and is told apart by its touch screen). */
export function isIosSafari(win = globalThis.window) {
    const agent = String(win?.navigator?.userAgent ?? "");
    const ios = /iPhone|iPad|iPod/u.test(agent) || (/Macintosh/u.test(agent) && Number(win?.navigator?.maxTouchPoints ?? 0) > 1);
    return ios && !OTHER_BROWSERS.test(agent);
}

/** Shows #home-screen-hint where it applies; its text is the page's (data-i18n). */
export function installHomeScreenHint({ doc = document, win = window } = {}) {
    const hint = doc.querySelector("#home-screen-hint");
    if (!hint || !isIosSafari(win) || isAppWindow(win) || closedBefore(win)) return;
    hint.hidden = false;
    hint.querySelector("button").addEventListener("click", () => {
        hint.hidden = true;
        try { win.localStorage.setItem(CLOSED_KEY, "1"); } catch { /* shown again next time */ }
    });
}
function closedBefore(win) {
    try { return win.localStorage.getItem(CLOSED_KEY) === "1"; } catch { return false; }
}
