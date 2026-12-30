'use strict';
// v0.8.19.168 (Windows): while start-all starts the servers, a small window of its own (not a browser page) says that it is
// starting, with the wait cursor and a moving bar. The screen that opens its page once it has started closes it
// (YAORI_STARTING_WINDOW_PID, open-start-page.ts of each screen); with nothing started it is closed at once, and it closes
// itself after 3 minutes in any case. The browser is no longer opened before a server answers (it showed an error page).
// Its words are in i18n/<language>.json (startingWindow), not in the code (v0.8.19.211).
// T330 (the window was Japanese or English only, by this PC's language, though the Launcher has the words of every language of the
// product): the windows the Launcher shows outside the screens (this one and the license's answers) are in the screen language
// Akane Chat keeps (its config/settings.json ui.locale; "auto": ui.autoLocale), also one the user added; only while none is saved
// (the first start) in this device's language, the closest of the product's, English when it has none (windowWords: the one rule).

const { spawn } = require('child_process');
const path = require('path');
const layout = require('./install-layout.js');
const storedFile = require('./stored-file.cjs'); // v0.8.20.16 (R10): the one entry for reading stored data

const MAX_MS = 3 * 60 * 1000;
const OWN_ROOT = path.resolve(__dirname, '..');
/** The Launcher's own words (the windows outside the screens), from the installation's root: a bundle [Add language] translates too. */
const WINDOW_BUNDLE = 'launcher/i18n';
const AUTO = 'auto';

/** This device's language (a BCP 47 tag). */
function deviceLocale() { return Intl.DateTimeFormat().resolvedOptions().locale; }

/**
 * T330: the screen language Akane Chat keeps, from its config/settings.json (for the stored-file entry: the reason is thrown, R10):
 * ui.locale, with "auto" the language it took from the browser (ui.autoLocale); null while none is saved ("auto" before any page
 * was opened).
 */
function savedUiLanguage(settings) {
    const ui = storedFile.storedObjectAt(storedFile.storedObject(settings), 'ui');
    if (ui === undefined) throw new Error('"ui" is not there');
    const locale = storedFile.storedStringAt(ui, 'locale'), autoLocale = storedFile.storedStringAt(ui, 'autoLocale');
    if (!locale) throw new Error('"ui.locale" is not a language or "auto"');
    if (locale === AUTO && autoLocale === undefined) throw new Error('"ui.autoLocale" is not there');
    return (locale === AUTO ? autoLocale : locale) || null;
}

/** For a shape: a UI language the user added (language.json: code, name, dir), as the servers read it (src/ui-languages.ts); else the reason is thrown. */
function addedLanguageOf(value, folder) {
    const language = storedFile.storedObject(value);
    if (typeof language.code !== 'string' || typeof language.name !== 'string' || !['ltr', 'rtl'].includes(language.dir)) throw new Error('not a UI language ({ code, name, dir: "ltr" | "rtl" })');
    if (language.code !== folder) throw new Error(`"code" is not the folder's name (${folder})`);
    return language;
}

/**
 * T330: a UI language the user added (Akane Chat's data/ui-languages/<code>/language.json under `root`), with the words it has for a
 * bundle (`bundle`: the bundle's folder from the root; null when it has not translated it): { code, dir, words }; null when `code`
 * is none the user added (a product language's words are the product's: a folder of its name is not read, as the servers take it).
 * A file of it that cannot be read is an error naming it (R10).
 */
function addedLanguage(root, code, bundle) {
    const { PRODUCT_LANGUAGES } = require('../servers/local/setup/product-languages.cjs');
    if (!/^[A-Za-z0-9-]{2,20}$/u.test(code) || PRODUCT_LANGUAGES.some((product) => product.toLowerCase() === code.toLowerCase())) return null;
    const folder = path.join(layout.uiLanguagesDir(root), code);
    const language = storedFile.storedJson(path.join(folder, 'language.json'), (value) => addedLanguageOf(value, code));
    if (language === null) return null;
    return { code, dir: language.dir, words: storedFile.storedJson(path.join(folder, ...bundle.split('/'), `${code}.json`), storedFile.storedObject) };
}

/** `own` over `english`, part by part: a word `own` has not is the English one. */
function overEnglish(english, own) {
    const words = { ...english };
    for (const [key, value] of Object.entries(own ?? {})) {
        const nested = value && typeof value === 'object' && english[key] && typeof english[key] === 'object';
        words[key] = nested ? overEnglish(english[key], value) : value;
    }
    return words;
}

const read = {};
const productWords = (language) => (read[language] ??= storedFile.requiredStoredObject(path.join(__dirname, 'i18n', `${language}.json`))); // v0.8.20.16 (R10): the one entry

/**
 * T330: the words of a window the Launcher shows outside the screens (`part`: "startingWindow" or "license"). In `saved`, the screen language Akane Chat keeps (savedUiLanguage), when it is a language the user added
 * (its words over the English ones) or one of the product's; with none saved, in the device's language (`device`), the closest
 * of the product's by the product's one rule (servers/local/setup/product-languages.cjs, R13); English when it has none.
 */
function windowWords(part, { saved = null, device = deviceLocale(), root = OWN_ROOT } = {}) {
    const { productLanguageOf } = require('../servers/local/setup/product-languages.cjs');
    const english = productWords('en')[part];
    const added = saved ? addedLanguage(root, saved, WINDOW_BUNDLE) : null;
    if (added) return overEnglish(english, added.words?.[part]);
    const language = productLanguageOf(saved || String(device)) || 'en';
    return overEnglish(english, productWords(language)[part]);
}

/** The window's PowerShell (ASCII only: Windows PowerShell 5.1; its words come from the environment). */
function windowScript() {
    return [
        'Add-Type -AssemblyName System.Windows.Forms',
        'Add-Type -AssemblyName System.Drawing',
        '$form = New-Object System.Windows.Forms.Form',
        '$form.Text = $env:YAORI_STARTING_TITLE',
        "$form.FormBorderStyle = 'FixedDialog'",
        '$form.MaximizeBox = $false',
        '$form.MinimizeBox = $false',
        "$form.StartPosition = 'CenterScreen'",
        '$form.ClientSize = New-Object System.Drawing.Size(400, 110)',
        '$form.TopMost = $true',
        '$form.UseWaitCursor = $true',
        '$label = New-Object System.Windows.Forms.Label',
        '$label.Text = $env:YAORI_STARTING_TEXT',
        '$label.Location = New-Object System.Drawing.Point(20, 18)',
        '$label.Size = New-Object System.Drawing.Size(360, 36)',
        '$bar = New-Object System.Windows.Forms.ProgressBar',
        "$bar.Style = 'Marquee'",
        '$bar.MarqueeAnimationSpeed = 40',
        '$bar.Location = New-Object System.Drawing.Point(20, 64)',
        '$bar.Size = New-Object System.Drawing.Size(360, 20)',
        '$form.Controls.Add($label)',
        '$form.Controls.Add($bar)',
        '$timer = New-Object System.Windows.Forms.Timer',
        '$timer.Interval = [int]$env:YAORI_STARTING_MAX_MS',
        '$timer.Add_Tick({ $form.Close() })',
        '$timer.Start()',
        '[System.Windows.Forms.Application]::Run($form)',
    ].join('\n');
}

/**
 * Shows the window (Windows, when a screen is to be opened); its PID, or null. The screens started from here get the PID.
 * T330: `saved`: the screen language Akane Chat keeps (null: none yet), `locale`: this device's, `root`: the installation (windowWords).
 */
function showStartingWindow({ platform = process.platform, env = process.env, spawnFn = spawn, saved = null, locale = deviceLocale(), root = OWN_ROOT } = {}) {
    if (platform !== 'win32' || env.YAORI_NO_BROWSER) return null;
    const words = windowWords('startingWindow', { saved, device: locale, root });
    const encoded = Buffer.from(windowScript(), 'utf16le').toString('base64');
    const child = spawnFn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], {
        stdio: 'ignore', windowsHide: true, detached: true,
        env: { ...env, YAORI_STARTING_TITLE: words.title, YAORI_STARTING_TEXT: words.text, YAORI_STARTING_MAX_MS: String(MAX_MS) },
    });
    if (typeof child.once === 'function') child.once('error', (error) => console.error(`WARN the starting window could not be shown: ${error.message}`));
    if (typeof child.unref === 'function') child.unref();
    if (!child.pid) return null;
    env.YAORI_STARTING_WINDOW_PID = String(child.pid);
    return child.pid;
}

/** Closes the window (nothing was started, so no screen will close it). */
function closeStartingWindow(pid, kill = process.kill) {
    if (!pid) return false;
    try { kill(pid); return true; } catch { return false; }
}

module.exports = { MAX_MS, windowScript, deviceLocale, savedUiLanguage, addedLanguage, overEnglish, windowWords, showStartingWindow, closeStartingWindow };
