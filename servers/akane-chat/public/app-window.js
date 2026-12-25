// T275 (the chat added to the home screen of an iPhone or iPad opens as an app of its own): in that window there are no tabs
// and no Back of Safari, so what opens a tab elsewhere (AI Model Activity) is shown inside the chat page, and every screen over
// it is closed back to the chat. This file says which window the page is in and whether it is opened on this PC.
import { isThisPcHost } from "./local-label.js";

/** The page opened from the home screen (full screen, without Safari's bars and tabs). */
export function isAppWindow(win = globalThis.window) {
    if (!win) return false;
    if (win.navigator?.standalone === true) return true; // Safari on an iPhone or iPad
    try { return Boolean(win.matchMedia?.("(display-mode: standalone)").matches); } catch { return false; }
}

/** The page opened on this PC (its own address), not from a phone or a tablet on the LAN. */
export function isThisPc(win = globalThis.window) {
    return isThisPcHost(String(win?.location?.hostname ?? "").replace(/^\[|\]$/gu, ""));
}
