// v0.8.19.127 (the Settings page is behind the editor of a Character; [+ Add] of a Character on the Settings page is a
// popup, as the burger menu's): a page of Heaven's Door drawn over this page in a see-through frame (style.css .popup-frame).
// The page in the frame (?popup=1: Heaven's Door's app.js PAGE_POPUP, create/app.js POPUP, settings/app.js POPUP) draws its dialog
// and tells this page, by a message { yaoriPopup: { closed } | { created, message } }, when it is done; the frame is then taken away
// and `onDone` gets the answer. v0.8.19.128 (every [Edit] and [+ Add] of the burger menu a popup over the chat page): this
// file is the same in Akane Chat (public/) and Heaven's Door (public/; until 0.8.19.127 settings/popup-frame.js); the frame's page
// may be of another origin (Heaven's Door's, over Akane Chat), and only its own messages are taken.
// v0.8.19.130 (waiting for the server to start, with nothing shown, one is tempted to click again): while the page is on
// its way (its program starting, the page loading) an hourglass and Starting… cover this page (showPopupWaiting), until the page in
// the frame says its dialog is open ({ shown }) or closes.
// v0.8.19.157 (tabs only for the chat, Settings and AI Model Activity; Heaven's Door and D4C over the Settings page,
// with the hourglass): openScreenFrame draws a whole screen (Heaven's Door's page, D4C, [Compare AI models]) over this page in a modal
// dialog (above a dialog already open here, as the Character editor), the hourglass in it until the screen says { shown }.
// v0.8.22.49 ([Copy] of Settings > Recent errors, in Chrome: "The Clipboard API has been blocked because of a permissions
// policy applied to the current document"): the page in a frame is another program's, of another origin, and Chrome lets
// such a page write to the clipboard only when its frame says so (`allow`). Every frame that shows a program's page says so.
export const FRAME_MAY = "clipboard-write";
let current = null; // { frame, holder, card, origin, onDone } while a popup is open (holder: what is taken away)
let waiting = null; // the hourglass while a popup is on its way
const WAITING_LIMIT_MS = 60_000; // a page that never says it is shown does not leave the hourglass on for ever

/** Opens `url` over this page; `onDone(answer)` when it closes. One popup at a time. */
export function openPopupFrame(url, onDone) {
    closePopupFrame();
    const frame = document.createElement("iframe");
    frame.className = "popup-frame";
    frame.allow = FRAME_MAY; // before the page is asked for
    frame.src = url;
    document.body.append(frame);
    frame.focus();
    current = { frame, holder: frame, card: null, origin: new URL(url, location.href).origin, onDone };
}

/**
 * v0.8.19.157: a whole screen over this page (`words`: { waiting, close }, the hourglass's words and, if the screen never says it is
 * shown, the button that takes it away). Esc does not take it away: the screen's own buttons do, as its tab's did.
 */
export function openScreenFrame(url, onDone, words) {
    closePopupFrame();
    hidePopupWaiting();
    const holder = document.createElement("dialog");
    holder.className = "screen-frame-dialog";
    holder.addEventListener("cancel", keepScreen);
    const frame = document.createElement("iframe");
    frame.className = "screen-frame";
    frame.allow = FRAME_MAY;
    frame.src = url;
    const card = waitingBox(words.waiting);
    card.querySelector(".popup-waiting-card").append(giveUpButton(words.close));
    holder.append(frame, card);
    document.body.append(holder);
    holder.showModal();
    frame.focus();
    current = { frame, holder, card, origin: new URL(url, location.href).origin, onDone };
    setTimeout(offerGivingUp.bind(null, card), WAITING_LIMIT_MS);
}
/** v0.8.19.157: Esc on this page does not take a screen away. */
function keepScreen(event) { event.preventDefault(); }
/** v0.8.19.157: [Close] in the hourglass, shown when the screen never said it was shown (its server gone meanwhile). */
function giveUpButton(text) {
    const button = document.createElement("button");
    button.type = "button"; button.className = "ghost-button popup-waiting-close"; button.hidden = true; button.textContent = text;
    button.addEventListener("click", giveUpScreen);
    return button;
}
function offerGivingUp(card) { for (const button of card.querySelectorAll(".popup-waiting-close")) button.hidden = false; }
function giveUpScreen() {
    const onDone = current?.onDone;
    closePopupFrame();
    onDone?.({ closed: true });
}
/** v0.8.19.157: the hourglass in a screen's dialog goes once the screen is shown. */
function takeCardAway() { current?.card?.remove(); }

/** Takes the popup away (without an answer). */
export function closePopupFrame() {
    current?.holder.remove();
    current = null;
}

/** v0.8.19.130: the hourglass and `text` over this page, until the popup is shown, closes or hidePopupWaiting. */
export function showPopupWaiting(text) {
    hidePopupWaiting();
    const box = waitingBox(text);
    document.body.append(box);
    waiting = { box, timer: setTimeout(hidePopupWaiting, WAITING_LIMIT_MS) };
}

/** v0.8.19.130: the hourglass and `text` (v0.8.19.157: also in a screen's dialog, openScreenFrame). */
function waitingBox(text) {
    const box = document.createElement("div");
    box.className = "popup-waiting"; box.setAttribute("role", "status"); box.setAttribute("aria-live", "polite");
    const card = document.createElement("div"); card.className = "popup-waiting-card";
    const glass = document.createElement("span"); glass.className = "popup-waiting-glass"; glass.setAttribute("aria-hidden", "true"); glass.textContent = "⏳";
    const words = document.createElement("span"); words.textContent = text;
    card.append(glass, words); box.append(card);
    return box;
}

/** v0.8.19.130: takes the hourglass away. */
export function hidePopupWaiting() {
    if (!waiting) return;
    clearTimeout(waiting.timer); waiting.box.remove(); waiting = null;
}

/**
 * v0.8.19.218: what a screen says without going away: that it is shown, or that its burger button was pressed ({ menu: { start, top } },
 * the place under the button). The page it is drawn over hears "yaori-screen-menu" with the place and the screen's holder: Akane Chat's
 * chat page shows its burger menu there (app.js), the Settings page passes it on to the page it is drawn over (settings/app.js).
 * v0.8.23.35.2 (T158): or that its update or power icon was pressed ({ menuAction: "update" | "shutdown" }): the page hears
 * "yaori-screen-menu-action" with it, and Akane Chat's chat page does what the burger menu's same icon does (app.js).
 */
/**
 * v0.8.23.35.2 (T158; the place of v0.8.19.218): where a screen's burger button has the chat page's menu open: under the button.
 * T166 (v0.9.2): `start` is the distance from the window's inline start (its left, or its right in a right-to-left language) to the
 * button's start, so the menu opens toward the inside of the window in both.
 */
export function menuPlaceUnder(button) {
    const box = button.getBoundingClientRect(), page = document.documentElement;
    const start = page.dir === "rtl" ? page.clientWidth - box.right : box.left;
    return { start: Math.round(start), top: Math.round(box.bottom + 6) };
}
function staysOpen(answer) {
    if (answer.menu) window.dispatchEvent(new CustomEvent("yaori-screen-menu", { detail: { place: answer.menu, holder: current.holder } }));
    if (answer.menuAction) window.dispatchEvent(new CustomEvent("yaori-screen-menu-action", { detail: answer.menuAction }));
    return Boolean(answer.shown || answer.menu || answer.menuAction);
}
/** The answer of the page in the frame (only from that frame, of the origin it was opened at): shown, its burger or a menu icon pressed, or done. */
function onPopupMessage(event) {
    const answer = event.data?.yaoriPopup;
    if (!current || !answer || event.source !== current.frame.contentWindow || event.origin !== current.origin) return;
    hidePopupWaiting(); takeCardAway();
    if (staysOpen(answer)) return;
    const { onDone } = current;
    closePopupFrame();
    onDone?.(answer);
}
window.addEventListener("message", onPopupMessage);
