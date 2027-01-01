'use strict';
// T266: the Node.js of launcher/node-runtime.txt (the version this Yaori downloads, and for each system its official file and
// SHA-256) and the one inside the Yaori folder (servers/local/node/v<version>/), for the update window of Akane Chat and the
// Launcher's update (update.js, YAORI_UPDATE_NODE). start-all's node-install.sh / node-install.cmd read the same file.
// T323: and for start-all, which asks it (--offer, --keep) about a Node.js Yaori can run on already, and the one place of
// [Do not update Node.js], chosen in the update window or at start-all.
// Plain JavaScript (Akane Chat reads it too), English only.
const fs = require('node:fs');
const path = require('node:path');
const storedFile = require('./stored-file.cjs'); // R10: the one entry for reading stored data

/** -1, 0 or 1: version a before, as or after b (dotted numbers). */
function compareVersions(a, b) {
    const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
        const d = (x[i] || 0) - (y[i] || 0);
        if (d) return d < 0 ? -1 : 1;
    }
    return 0;
}

/** The folder start-all and the update put Node.js in. */
function insideDir(root) { return path.join(root, 'servers', 'local', 'node'); }
/** node-runtime.txt's system names: win-x64, win-arm64, linux-x64, linux-arm64 (linux-<arch>-musl on musl libc). */
function systemOf(platform = process.platform, arch = process.arch, glibc = process.report?.getReport?.().header?.glibcVersionRuntime) {
    const name = `${platform === 'win32' ? 'win' : platform}-${arch}`;
    return platform === 'linux' && !glibc ? `${name}-musl` : name;
}
/** The node program of a version inside the folder. */
function nodeOf(root, version, platform = process.platform) {
    const dir = path.join(insideDir(root), `v${version}`);
    return platform === 'win32' ? path.join(dir, 'node.exe') : path.join(dir, 'bin', 'node');
}
/** A582-01: the folders of the other versions inside (v<version>/ other than `version`). */
function othersInside(root, version) {
    const place = insideDir(root);
    return fs.existsSync(place) ? fs.readdirSync(place).filter((name) => /^v\d/u.test(name) && name !== `v${version}`) : [];
}
/**
 * T266: the one place that removes the other versions inside (the update window's switch, and start-all through node-settled.js),
 * only once the chat answered on `version` (A58-01, A582-01). One in use is left (Windows: the node.exe an update runs on): the
 * names left are returned.
 */
function removeOthers(root, version) {
    return othersInside(root, version).filter((name) => {
        try { fs.rmSync(path.join(insideDir(root), name), { recursive: true, force: true }); return false; } catch { return true; }
    });
}
/** T323: whether a node program is one inside the Yaori folder (servers/local/node/), not one of the PC. */
function runsInside(root, execPath) { return path.resolve(execPath).startsWith(path.resolve(insideDir(root)) + path.sep); }
/** node-runtime.txt: { version, files: { <system>: { file, sha256 } } }. */
function readRuntime(root) {
    const text = fs.readFileSync(path.join(root, 'launcher', 'node-runtime.txt'), 'utf8');
    const version = /^version (\S+)$/mu.exec(text)?.[1];
    if (!version) throw new Error(`${path.join(root, 'launcher', 'node-runtime.txt')} names no version`);
    const files = {};
    for (const line of text.split(/\r?\n/u)) {
        const [system, file, sha256] = line.split(' ');
        if (system && !line.startsWith('#') && system !== 'version' && /^[0-9a-f]{64}$/u.test(sha256 ?? '')) files[system] = { file, sha256 };
    }
    return { version, files };
}
/**
 * What the update window shows: the Node.js running (its version, inside the folder or this PC's), the version of node-runtime.txt,
 * whether the one running is older than it, whether it is inside already, the official file for this PC (null: none to download) and its license.
 */
function nodeState(root, { execPath = process.execPath, running = process.versions.node, platform = process.platform, system = systemOf() } = {}) {
    const runtime = readRuntime(root);
    const entry = runtime.files[system];
    const inside = runsInside(root, execPath);
    return {
        running, inside, version: runtime.version,
        installed: fs.existsSync(nodeOf(root, runtime.version, platform)),
        current: inside && running === runtime.version,
        older: compareVersions(running, runtime.version) < 0, // by the numbers: 26.9 before 26.15
        download: entry ? { url: `https://nodejs.org/dist/v${runtime.version}/${entry.file}`, file: entry.file, sha256: entry.sha256, folder: `node-v${runtime.version}-${system}` } : null,
        license: `https://github.com/nodejs/node/blob/v${runtime.version}/LICENSE`,
    };
}

/** T323: [Do not update Node.js], kept for the next starts and updates (every device's window shows it): no file, not chosen. */
const choiceFile = (root) => path.join(root, 'launcher', 'data', 'update-node.json');
const storedChoice = storedFile.storedShape({ skip: 'boolean' });
/** Whether the Node.js is left as it is; an error that names the file when the choice kept cannot be read (R10). */
function nodeSkipped(root) { return storedFile.storedJson(choiceFile(root), storedChoice)?.skip ?? false; }
/** Keeps [Do not update Node.js] as checked or not (one that cannot be read is not written over: R10). */
function keepNodeChoice(root, skip) {
    nodeSkipped(root);
    require('./launcher.js').writeJsonWhole(choiceFile(root), { skip });
}

/**
 * T323: what start-all does about the Node.js it found, one Yaori can run on, as its exit code: 0 it is not older than
 * node-runtime.txt's; 10 the newer one is offered; 11 that one is inside already (NODE_EXE names the older one); 12 Yaori goes on
 * with the older one: the user chose that, there is none for this system, or no one can answer (YAORI_HIDDEN_CONSOLE, no terminal).
 */
const OFFER = { inStep: 0, offered: 10, inside: 11, goOn: 12 };
function startOffer(root, { canAnswer, ...of }) {
    const state = nodeState(root, of);
    if (!state.older) return OFFER.inStep;
    if (nodeSkipped(root)) return OFFER.goOn;
    if (state.installed) return OFFER.inside;
    return state.download && canAnswer ? OFFER.offered : OFFER.goOn;
}
if (require.main === module) {
    const root = path.join(__dirname, '..');
    try {
        if (process.argv[2] === '--offer') process.exitCode = startOffer(root, { canAnswer: require('./node-version.js').hasConsole() });
        else if (process.argv[2] === '--keep') {
            keepNodeChoice(root, true);
            console.log(`Yaori goes on with Node.js v${process.versions.node} and does not ask about it again. To update it later, clear "Do not update Node.js" in the chat's update window.`);
        }
    } catch (error) {
        console.error(`ERROR: ${error.message}`);
        process.exitCode = 1;
    }
}

module.exports = { compareVersions, nodeSkipped, keepNodeChoice, startOffer, insideDir, systemOf, nodeOf, readRuntime, nodeState, othersInside, removeOthers };
