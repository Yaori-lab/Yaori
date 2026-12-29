// T319 (R16: one action of the person, one request): `yaoriComeBack(run)` runs `run` once when the person comes back to this page.
// Bringing a tab to the front fires both the page's visibilitychange and the window's focus (one after the other, a few ms apart);
// a window on another display, beside the one used meanwhile, only gets focus. Both come here: what one return fires is run once,
// not while the run before has not finished (its answer is what the return asked), nor within COME_BACK_MS after it started (the
// other event of the same return). The same file in Heaven's Door and AI Model Activity (test come-back-R16); loaded as a script or
// imported, it adds the one function.
(() => {
    const COME_BACK_MS = 1000; // the two events of one return come within some ms; a person's next return takes longer than a second
    globalThis.yaoriComeBack = (run) => {
        let started = -Infinity, running = null;
        const back = () => {
            if (document.hidden || running || Date.now() - started < COME_BACK_MS) return;
            started = Date.now();
            try { running = Promise.resolve(run()); } catch { running = Promise.resolve(); }
            void running.catch(() => undefined).finally(() => { running = null; });
        };
        document.addEventListener("visibilitychange", back);
        window.addEventListener("focus", back);
        return back; // the same, called by the page itself (its first ask)
    };
})();
