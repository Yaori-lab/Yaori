// v0.8.13.52: this screen's server can stop while its page stays open (a deploy stops it; the tab is not closed).
// The page checks that its server answers before an action, every 10 seconds and when the tab is shown again. When it
// does not, the page says so at the very top and asks Akane Chat to start this screen again (the user is not asked).
// When it is back, the page is loaded again from the restarted server unless something unsaved is open on it.
// Akane Chat accepts this one request from the screen's own address only (see akane-chat/src/on-demand-services.ts).
// The same file is used by Crazy Diamond, Gold Experience and D4C; Heaven's Door has the same in its app.js.
export function createServerWatch({ serviceId, t, appName, setMessage = () => undefined, canReload = () => true, onRestarted = async () => undefined,
    intervalMs = 10_000, restartWaitMs = 90_000 }) {
    const mark = `${serviceId}Restarted`;
    const notice = document.createElement("div");
    notice.className = "server-notice"; notice.setAttribute("role", "status"); notice.setAttribute("aria-live", "polite"); notice.hidden = true;
    document.body.prepend(notice);
    const text = (key, params = {}) => t(`server.${key}`, { name: appName(), ...params });
    let chatUrl = "", restart = null, quitting = false, timer = 0, noticeTimer = 0;
    // T296: Akane Chat refused the start because everything is being stopped: the server is not started again from here, only asked.
    let everythingStopping = false;

    function show(message, isError = false, hideAfterMs = 0) {
        clearTimeout(noticeTimer);
        notice.textContent = message; notice.hidden = !message; notice.classList.toggle("error", isError);
        if (message) setMessage(message, isError);
        // "Restarted" is shown for a while; the page's own message line keeps it.
        if (message && hideAfterMs) noticeTimer = setTimeout(() => { notice.hidden = true; }, hideAfterMs);
    }
    async function alive() {
        try { return (await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(4000) })).ok; } catch { return false; }
    }
    /** Akane Chat is asked to start this screen: "requested", "refused" (said here), or "unanswered" (Akane Chat has stopped too: said here). */
    async function askStart() {
        try {
            if (!chatUrl) throw new Error("no Akane Chat address");
            const response = await fetch(`${chatUrl}/api/admin/services/${serviceId}/start`, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(10_000) });
            if (response.ok) return "requested";
            const payload = await response.json().catch(() => ({}));
            if (payload.code === "stopping_all") { everythingStopping = true; show(text("stoppingAll")); return "refused"; }
            show(text("restartFailed", { message: payload.error ?? `${response.status} ${response.statusText}` }), true);
            return "refused";
        } catch { show(text("chatDown"), true); return "unanswered"; }
    }
    async function restartServer() {
        show(text("down"));
        const asked = await askStart();
        if (asked === "refused") return;
        const requested = asked === "requested";
        const until = Date.now() + restartWaitMs;
        while (Date.now() < until && !quitting) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
            if (!await alive()) continue;
            // The restarted server may be a newer version: its own page is loaded, unless something unsaved is open.
            if (canReload()) {
                try { sessionStorage.setItem(mark, "1"); } catch { /* the notice is then not repeated after loading */ }
                location.reload();
                return;
            }
            show(text("restarted"), false, 15_000);
            try { await onRestarted(); } catch { /* the next check reports it */ }
            return;
        }
        if (requested && !quitting) show(text("restartTimeout"), true);
    }
    /** True when the server answers; otherwise it is restarted (once, whoever asks) and false is returned. */
    async function ensure() {
        if (quitting) return false;
        if (everythingStopping) return alive();
        if (await alive()) return true;
        restart ??= restartServer().finally(() => { restart = null; });
        await restart;
        return false;
    }
    function watch() { clearInterval(timer); timer = setInterval(() => { if (!document.hidden && !restart && !quitting) void ensure(); }, intervalMs); }
    return {
        /** Called once the page has its translations and Akane Chat's address (from /api/info). */
        start(url) {
            chatUrl = url || chatUrl;
            try { if (sessionStorage.getItem(mark)) { sessionStorage.removeItem(mark); show(text("restarted"), false, 15_000); } } catch { /* storage unavailable */ }
            watch();
            document.addEventListener("visibilitychange", () => { if (!document.hidden && !restart && !quitting) void ensure(); });
        },
        /** Before an action: false at once when the server is down (the action is not done; the restart goes on meanwhile). */
        async ready() {
            if (quitting) return false;
            if (everythingStopping) return alive();
            if (!restart && await alive()) return true;
            if (!quitting) restart ??= restartServer().finally(() => { restart = null; });
            return false;
        },
        /** The reason shown where an action failed because the server had stopped. */
        notDone: () => text("notDone"),
        /** A request that got no answer at all: the server may have stopped meanwhile. */
        failed(error) { if (error instanceof TypeError && !quitting) void ensure(); },
        /** The user quits this screen with its own button: it is never started again from here. */
        quit(on = true) { quitting = on; if (on) { clearInterval(timer); show(""); } else watch(); },
    };
}
