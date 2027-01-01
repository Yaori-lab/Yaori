/**
 * T158 (a page left open after Akane Chat had quit said "Failed to fetch"): a request of this page that its own server does not answer
 * fails with the screen's words. One place for every part of the page (each has its own request): the page calls it once, with its t.
 * It stays a TypeError (the parts that tell "no answer" from a refusal by it do as before); a request given up, and one to another
 * program's address, fail as they did.
 */
export function sayServerGone(t, win = window) {
    const ask = win.fetch.bind(win), own = (url) => new URL(url, win.location.href).origin === win.location.origin;
    win.fetch = async (url, options) => {
        try { return await ask(url, options); } catch (error) {
            if (!(error instanceof TypeError) || !own(url)) throw error;
            throw new TypeError(t("common.notAnswering"), { cause: error });
        }
    };
}
