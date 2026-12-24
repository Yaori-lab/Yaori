'use strict';
// v0.8.13.64: start-all and update run this first, so a Node.js too old says so plainly instead of
// failing with an error about TypeScript or SQLite. Plain JavaScript on purpose: it must run on any Node.js.
// v0.8.13.65: English only. A console is not known to show Japanese without garbling (code page,
// fonts), so console messages are never in Japanese unless that is certain.
// v0.8.15.130 (Node.js should be 26.13.x or later because of the vulnerabilities found): 26.13 (the LTS of 2026-10-28).
// v0.8.15.131 (do not stop; warn, recommend updating to 26.13 or later, and ask whether to go on): an older Node.js is warned about, not stopped:
//   - below 22.18 Yaori cannot run at all (TypeScript type stripping, node:sqlite): it stops (exit code 1);
//   - from 22.18 to before 26.13 it warns and asks whether to go on (Enter or y: go on; n: stop with exit code 1); with no
//     console to answer (started from elsewhere) it warns and goes on;
//   - 26.13 or later: nothing is said.
const REQUIRED = [22, 18];
const MINIMUM = [26, 13];
const RECOMMENDED = 'the newest Node.js 26.x LTS';

function atLeast(version, minimum) {
    const [major, minor] = String(version).replace(/^v/u, '').split('.').map((part) => Number.parseInt(part, 10));
    if (!Number.isInteger(major) || !Number.isInteger(minor)) return false;
    return major > minimum[0] || (major === minimum[0] && minor >= minimum[1]);
}
/** Whether this Node.js is new enough to use without a warning (26.13 or later). */
function usable(version) { return atLeast(version, MINIMUM); }
/** Whether Yaori can run on it at all (22.18 or later). */
function runnable(version) { return atLeast(version, REQUIRED); }

function message(version) {
    return [
        `ERROR: Node.js ${REQUIRED.join('.')} or later is required to run Yaori; this is ${version}. Recommended: ${RECOMMENDED}.`,
        'Install it from https://nodejs.org/ (or set NODE_EXE to a newer node).',
    ].join('\n');
}
function warning(version) {
    return [
        `WARNING: Node.js ${MINIMUM.join('.')} or later is recommended; this is ${version}. Older versions have known vulnerabilities.`,
        `Please update Node.js to ${RECOMMENDED}: https://nodejs.org/ (or set NODE_EXE to a newer node).`,
    ].join('\n');
}

/**
 * What to do for `version`: { status, lines, ask }. `answer` is what the user typed (null: no console to answer).
 * status 0 = go on, 1 = stop.
 */
function decide(version, answer) {
    if (usable(version)) return { status: 0, lines: [] };
    if (!runnable(version)) return { status: 1, lines: [message(version)] };
    if (answer === null) return { status: 0, lines: [warning(version), 'Continuing (there is no console to answer).'] };
    const stop = /^\s*n/iu.test(answer);
    return { status: stop ? 1 : 0, lines: [stop ? 'Stopped. Update Node.js and run it again.' : 'Continuing.'] };
}

/** A console someone can answer at (not a hidden one: YAORI_HIDDEN_CONSOLE, the launcher started without a window). */
function hasConsole() { return Boolean(process.stdin.isTTY) && !process.env.YAORI_HIDDEN_CONSOLE; }

/** One line typed at the console, or null when there is none to answer (not a terminal, or it cannot be read). */
function readAnswer() {
    if (!hasConsole()) return null;
    try {
        const fs = require('node:fs');
        const buffer = Buffer.alloc(256);
        const read = fs.readSync(0, buffer, 0, buffer.length, null);
        return buffer.toString('utf8', 0, read).split(/\r?\n/u)[0];
    } catch { return null; }
}

if (require.main === module && (process.argv[2] === '--runnable' || process.argv[2] === '--usable')) {
    // T255: start-all asks only whether Yaori can run on this Node.js at all (exit code 0) before it offers to download one.
    // T266: --usable, whether it is new enough to use without a warning; when not, start-all offers the newer one inside the folder.
    process.exitCode = (process.argv[2] === '--runnable' ? runnable : usable)(`v${process.versions.node}`) ? 0 : 1;
} else if (require.main === module && process.env.YAORI_NODE_KEPT) {
    // T266: the user has just chosen to go on with this Node.js instead of the newer one start-all offered: warned, not asked again.
    const version = `v${process.versions.node}`;
    if (!usable(version)) console.error([warning(version), 'Continuing with this Node.js, as chosen.'].join('\n'));
} else if (require.main === module) {
    const version = `v${process.versions.node}`;
    let result;
    if (!usable(version) && runnable(version) && hasConsole()) {
        console.error(warning(version));
        process.stderr.write('Continue anyway? [Y/n] ');
        result = decide(version, readAnswer() ?? '');
    } else {
        result = decide(version, null);
    }
    for (const line of result.lines) console.error(line);
    process.exitCode = result.status;
}

module.exports = { usable, runnable, decide, message, warning, MINIMUM, REQUIRED, RECOMMENDED };
