// v0.8.19.158 (a server without a screen ends after a while; a Character checked Always on keeps running): this page says
// every 30 seconds that it is open (src/screen-presence.ts: POST /api/screen/beat). A program none of whose pages has beaten for
// ten minutes ends; Akane Chat then has the Launcher stop the rest, but the Characters checked Always on. The same file in Akane Chat,
// Heaven's Door, D4C and AI Model Activity.
(() => {
    const SCREEN_BEAT_MS = 30_000;
    const beat = () => { fetch("/api/screen/beat", { method: "POST", cache: "no-store", keepalive: true }).catch(() => undefined); };
    beat();
    setInterval(beat, SCREEN_BEAT_MS);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) beat(); });
})();
