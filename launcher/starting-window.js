'use strict';
// v0.8.19.168 (Windows): while start-all starts the servers, a small window of its own (not a browser page) says that it is
// starting, with the wait cursor and a moving bar. The screen that opens its page once it has started closes it
// (YAORI_STARTING_WINDOW_PID, open-start-page.ts of each screen); with nothing started it is closed at once, and it closes
// itself after 3 minutes in any case. The browser is no longer opened before a server answers (it showed an error page).
// Its words: Japanese when this PC's language is Japanese, else English (as the other texts outside the screens). v0.8.19.211:
// the words are in i18n/<language>.json (startingWindow), not in the code.

const { spawn } = require('child_process');
const path = require('path');
const storedFile = require('./stored-file.cjs'); // v0.8.20.16 (R10): the one entry for reading stored data

const MAX_MS = 3 * 60 * 1000;
const read = {};
const wordsOf = (language) => (read[language] ??= Object.freeze(storedFile.requiredStoredObject(path.join(__dirname, 'i18n', `${language}.json`)).startingWindow)); // v0.8.20.16 (R10): the one entry
const TEXTS = Object.freeze({ get ja() { return wordsOf('ja'); }, get en() { return wordsOf('en'); } }); // read when used (not on require)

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

function wordsFor(locale) { return /^ja(?:-|$)/iu.test(String(locale || '')) ? TEXTS.ja : TEXTS.en; }

/** Shows the window (Windows, when a screen is to be opened); its PID, or null. The screens started from here get the PID. */
function showStartingWindow({ platform = process.platform, env = process.env, spawnFn = spawn, locale = Intl.DateTimeFormat().resolvedOptions().locale } = {}) {
    if (platform !== 'win32' || env.YAORI_NO_BROWSER) return null;
    const words = wordsFor(locale);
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

module.exports = { MAX_MS, TEXTS, windowScript, wordsFor, showStartingWindow, closeStartingWindow };
