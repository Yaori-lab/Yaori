'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

/**
 * The one server of the Launcher's passing screens: the backup's (backup.js) and the update's (update.js). It serves the
 * screen's files, the state (GET /status) and the mode (GET /api/ui/theme) on 127.0.0.1 at a port the system gives.
 * A web page can still reach 127.0.0.1 by pointing a name of its own at it (DNS rebinding) and then read the answers (the
 * folders and the progress), so only loopback names are served: the same rule, answer and names as src/loopback-host.ts of
 * the other programs. A request without a Host header is not from a browser (browsers always send it).
 */
const LOOPBACK_NAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Whether a Host header names this computer. */
function isLoopbackHost(host) {
    if (host === undefined) return true;
    return LOOPBACK_NAMES.has(host.trim().toLowerCase().replace(/:\d{1,5}$/u, ''));
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' };

/** One request: another Host gets 403 before anything else (a refused request is not the screen having looked). */
function answer(req, res, state, bodyOf) {
    if (!isLoopbackHost(req.headers.host)) {
        res.writeHead(403, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Connection: 'close' });
        res.end(JSON.stringify({ error: 'Host not allowed' }));
        return;
    }
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
    if (req.method !== 'GET') { send(405, TYPES['.json'], '{"error":"Method not allowed"}'); return; }
    if (pathname === '/status') { state.seen = true; if (state.status.stage === 'finished') state.seenEnd = true; send(200, TYPES['.json'], JSON.stringify(state.view())); return; }
    if (pathname === '/api/ui/theme') { send(200, TYPES['.json'], JSON.stringify({ theme: state.look.theme })); return; }
    const body = bodyOf(pathname);
    if (body) send(200, TYPES[path.extname(pathname)] || TYPES['.html'], body); else send(404, TYPES['.json'], '{"error":"Not found"}');
}

/**
 * The screen's server. `state`: { status, look, seen, seenEnd, view() } (view: only what the screen shows);
 * `bodyOf(pathname)`: a file of the screen, or null. Resolves null when it cannot listen (the work goes on without a screen).
 */
function serveStatusPage(state, bodyOf) {
    const server = http.createServer((req, res) => answer(req, res, state, bodyOf));
    return new Promise((resolve) => {
        server.once('error', () => resolve(null));
        server.listen(0, '127.0.0.1', () => resolve(server));
    });
}

/** The fields of a state that its screen shows (GET /status): the others (its own address, folders it does not show) are not sent. */
function shownFields(status, names) {
    return Object.fromEntries(names.filter((name) => status[name] !== undefined).map((name) => [name, status[name]]));
}

/** T241: the mode the update's and the backup's pages show: Akane Chat's choice (ui.theme: light, dark or the system's), the system's
 *  when it has none of the three. */
function pageTheme(theme) { return ['light', 'dark', 'system'].includes(theme) ? theme : 'system'; }
/**
 * T274 (the screens had the words of the 16 languages, but each page kept its own list of two, English and Japanese, so every other
 * UI language was shown in English): what a screen needs to choose its language: { locale, auto, languages }: Akane Chat's UI
 * language (Auto: the one Akane Chat chose for the browser, ui.autoLocale), whether it is Auto, and the languages of the screen's
 * words (the files of its i18n folder). The page chooses with the other screens' rule (public/screen-language.js).
 * T291: and rightToLeft, the screens' languages written right to left, as the other screens' list says (Heaven's Door's
 * locales.json "dir"; the page shows itself in English when it cannot be read, as when the settings cannot).
 */
function pageLanguage(ui, i18nDir, localesFile) {
    const languages = fs.readdirSync(i18nDir).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -'.json'.length));
    const rightToLeft = JSON.parse(fs.readFileSync(localesFile, 'utf8')).locales.filter((item) => item.dir === 'rtl').map((item) => item.code);
    return { locale: (ui.locale === 'auto' ? ui.autoLocale : ui.locale) || 'en', auto: ui.locale === 'auto', languages, rightToLeft };
}
module.exports = { pageLanguage, pageTheme, isLoopbackHost, serveStatusPage, shownFields };
