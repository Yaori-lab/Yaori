'use strict';
// T266: the Node.js of launcher/node-runtime.txt (the version this Yaori downloads, and for each system its official file and
// SHA-256) and the one inside the Yaori folder (servers/local/node/v<version>/), for the update window of Akane Chat and the
// Launcher's update (update.js, YAORI_UPDATE_NODE). start-all's node-install.sh / node-install.cmd read the same file.
// Plain JavaScript (Akane Chat reads it too), English only.
const fs = require('node:fs');
const path = require('node:path');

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
 * whether it is inside already, the official file for this PC (null: none to download) and its license.
 */
function nodeState(root, { execPath = process.execPath, running = process.versions.node, platform = process.platform, system = systemOf() } = {}) {
    const runtime = readRuntime(root);
    const entry = runtime.files[system];
    const inside = runsInside(root, execPath);
    return {
        running, inside, version: runtime.version,
        installed: fs.existsSync(nodeOf(root, runtime.version, platform)),
        current: inside && running === runtime.version,
        download: entry ? { url: `https://nodejs.org/dist/v${runtime.version}/${entry.file}`, file: entry.file, sha256: entry.sha256, folder: `node-v${runtime.version}-${system}` } : null,
        license: `https://github.com/nodejs/node/blob/v${runtime.version}/LICENSE`,
    };
}

module.exports = { runsInside, insideDir, systemOf, nodeOf, readRuntime, nodeState, othersInside, removeOthers };
