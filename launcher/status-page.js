'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { addedLanguage, overEnglish } = require('./starting-window.js'); // T330: a UI language the user added, read in one place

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
function answer(req, res, state, bodyOf, core) {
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
    const added = state.look.addedWords; // T330: the screen's words in the UI language the user added (pageLanguage)
    if (added && pathname === added.pathname) { send(200, TYPES['.json'], added.body); return; }
    const body = bodyOf(pathname);
    const type = TYPES[path.extname(pathname)] || TYPES['.html'];
    if (!body) send(404, TYPES['.json'], '{"error":"Not found"}');
    else send(200, type, type === TYPES['.html'] ? inScreenLanguage(body, screenLanguage(state.look, req.headers['accept-language'], core)) : body);
}

/** The other screens' rule of the UI language (Heaven's Door's i18n-core.js: matchUiLocale, acceptLanguageTags), from this folder. */
const LANGUAGE_RULE = path.join(__dirname, '..', 'servers', 'heavens-door', 'public', 'i18n-core.js');
/**
 * The language a screen is shown in, one of `look.languages`, and its direction (T291). With Auto the first of the browser's
 * languages (`acceptLanguage`, the request's header) the screen has words in, else (or when the browser gives none of them) Akane
 * Chat's UI language ("zh-CN" is zh-Hans, "pt-BR" pt, a dialect its language); English when the screen has neither, and when the
 * settings could not be read (a look without languages).
 */
function screenLanguage({ locale, auto = false, languages = ['en'], rightToLeft = [] }, acceptLanguage, core) {
    const lang = (auto ? core.matchUiLocale(core.acceptLanguageTags(acceptLanguage), languages) : null) ?? core.matchUiLocale([locale], languages) ?? 'en';
    return { lang, dir: rightToLeft.includes(lang) ? 'rtl' : 'ltr' };
}
/**
 * T323 (the page was sent with the file's lang="en" and only its script wrote the language, so the browser took it for an English
 * page): the page leaves here with its language and direction on <html>, as every other program sends its pages. This is the one
 * place that decides them: the page's script shows the words of the language it finds there.
 */
function inScreenLanguage(page, { lang, dir }) {
    return page.toString('utf8').replace(/<html lang="[^"]*">/u, `<html lang="${lang}" dir="${dir}">`);
}

/**
 * The screen's server. `state`: { status, look, seen, seenEnd, view() } (view: only what the screen shows);
 * `bodyOf(pathname)`: a file of the screen, or null. Resolves null when it cannot be shown (the work goes on without a screen).
 * The language's rule is loaded before it listens: an update replaces this folder's programs while the screen is shown.
 */
async function serveStatusPage(state, bodyOf) {
    let core;
    try { core = await import(pathToFileURL(LANGUAGE_RULE).href); }
    catch (error) { console.error(`ERROR the screen cannot be shown: ${error instanceof Error ? error.message : String(error)}`); return null; }
    const server = http.createServer((req, res) => answer(req, res, state, bodyOf, core));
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
 * UI language was shown in English): what the screen's language is chosen from (screenLanguage): { locale, auto, languages }: Akane Chat's UI
 * language (Auto: the one Akane Chat chose for the browser, ui.autoLocale), whether it is Auto, and the languages of the screen's
 * words (the files of its i18n folder).
 * T291: and rightToLeft, the screens' languages written right to left, as the other screens' list says (Heaven's Door's
 * locales.json "dir"; the page shows itself in English when it cannot be read, as when the settings cannot).
 * T330 (a UI language the user added was shown in English here: only the shipped i18n folder was listed): when Akane Chat's UI
 * language is one the user added (`root`: the installation whose Akane Chat keeps it, data/ui-languages), it is one of the
 * screen's languages too, in its direction, and its words for the screen (translated with the other bundles: Akane Chat's
 * TRANSLATED_BUNDLES) are served at /i18n/<code>.json over the English ones (a word not translated is English, as on the other
 * screens). They are read here, once (addedWords). A file of the language that cannot
 * be read is said here; the caller shows the page in English then, as when the settings cannot be read.
 */
function pageLanguage(ui, i18nDir, localesFile, root = OWN_ROOT) {
    const languages = fs.readdirSync(i18nDir).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -'.json'.length));
    const rightToLeft = JSON.parse(fs.readFileSync(localesFile, 'utf8')).locales.filter((item) => item.dir === 'rtl').map((item) => item.code);
    const locale = (ui.locale === 'auto' ? ui.autoLocale : ui.locale) || 'en';
    const look = { locale, auto: ui.locale === 'auto', languages, rightToLeft };
    const added = languages.includes(locale) ? null : addedPageLanguage(root, locale, i18nDir);
    if (!added) return look;
    return { ...look, languages: [...languages, added.code], rightToLeft: added.dir === 'rtl' ? [...rightToLeft, added.code] : rightToLeft, addedWords: { pathname: `/i18n/${added.code}.json`, body: JSON.stringify(added.words) } };
}
const OWN_ROOT = path.resolve(__dirname, '..');
/** T330: the UI language the user added and its words for a screen over the English ones ({ code, dir, words }); null when `code` is none. */
function addedPageLanguage(root, code, i18nDir) {
    try {
        const added = addedLanguage(root, code, path.relative(OWN_ROOT, i18nDir).split(path.sep).join('/'));
        return added && { ...added, words: overEnglish(JSON.parse(fs.readFileSync(path.join(i18nDir, 'en.json'), 'utf8')), added.words) };
    } catch (error) {
        console.error(`ERROR the UI language ${code} cannot be shown on this screen: ${error instanceof Error ? error.message : String(error)}`);
        throw error;
    }
}
module.exports = { pageLanguage, pageTheme, serveStatusPage, shownFields };
