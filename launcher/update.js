'use strict';

/**
 * v0.8.19.225 (in place of update.cmd / update.sh: the menu's update icon, and [Update Yaori] on the first-run Settings page of a
 * new version unzipped): the update, in a process of its own with a screen of its own, as backup.js. Started by Akane Chat (the
 * update icon: --download) or by Heaven's Door (the first-run page: --target <the folder used until now>):
 *   --download         the latest release on GitHub (its Yaori-v<version>.zip, checked against the SHA-256 GitHub gives) is
 *                      downloaded and unpacked into launcher/data/update/ of this installation, and that release updates this
 *                      installation; the download is removed afterwards, also when the update failed;
 *   --target <folder>  this folder is the release: it updates <folder>, and is stopped (stop-all) before it does.
 * Both: the release's deploy.js checks first (--dry-run, nothing changed; a failure stops here), then updates (it stops the
 * installation, replaces its programs and rolls them back on a failure: the installation then stays stopped), and the installation
 * is started (start-all). The screen moves to the chat when it answers. --back <url>: where the screen's link goes when the
 * update stopped before anything was stopped. The state: launcher/data/update-latest.json (its `url` is the screen's).
 * T266: --node <version> (YAORI_UPDATE_NODE=<version>: the Node.js running, from the update window): the Node.js of node-runtime.txt is put inside this
 * folder (servers/local/node/v<version>/: the official file downloaded, checked against its SHA-256 and unpacked) unless it is
 * there and answers that version (A58-01), this installation is stopped and started again on it; the other versions there are
 * removed once its chat answers on it, else it starts again on the Node.js before (YAORI_UPDATE_NODE_FROM; A582-02: and waits for
 * its chat). The PC's Node.js is not touched.
 * T323: --download (the Node.js running: YAORI_UPDATE_NODE_FROM, Akane Chat's): once the new release runs and its chat answers, the
 * Node.js of the new release's node-runtime.txt is put inside this folder in the same way when it is newer than that one, also when
 * that one is the PC's (not changed), unless YAORI_UPDATE_NODE_SKIP=1 ([Do not update Node.js] of the update window) or there is
 * none for this PC. Its failure does not undo the update (Yaori runs on: the new release on the Node.js before) and is the state's
 * `nodeError`.
 * v0.8.19.226: --download without GitHub (it cannot be reached, or its ZIP cannot be downloaded): the newest Yaori-v<version>.zip in
 * the user's default Downloads folder, when it is newer than this version (it is unpacked from there and left in place).
 * T274 (a download failed and the reason was gone: update-latest.log is written again by every update): each update's log is also
 * kept under its own name, update-<start time>.log, which the screen names; the log says what downloaded the ZIP (curl and its
 * version, or Node's fetch), from where, and on a failure the bytes received of the size expected and the stage it stopped in.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const launcher = require('./launcher.js');
const storedFile = require('./stored-file.cjs'); // v0.8.20.16 (R10): the one entry for reading stored data
const { serveStatusPage, shownFields, pageTheme, pageLanguage } = require('./status-page.js');
const nodeRuntime = require('./node-runtime.js'); // T266: the Node.js of node-runtime.txt, and where it goes
const { compareVersions } = nodeRuntime;

const RELEASES_API = 'https://api.github.com/repos/Yaori-lab/Yaori/releases/latest';
const ASSET_RE = /^Yaori-v(\d+(?:\.\d+)+)\.zip$/u; // the product's ZIP (not Yaori-development-package-v<version>.zip)
const PAGE_DIR = path.join(__dirname, 'public', 'update');
const PAGE_WAIT_MS = 30_000; // the tab that started the update moves to the screen before what serves it stops
const LINGER_MS = 10 * 60_000; // the screen's server after the end, when no screen has seen it
const APP_WAIT_MS = 180_000; // the chat answering after start-all

class UpdateFailure extends Error {
    constructor(code, detail) { super(detail); this.code = code; }
}

/** The latest release's product ZIP: { version, name, url, size, sha256 }; an UpdateFailure when GitHub has none. */
async function latestRelease(fetchImpl = fetch) {
    let body;
    try {
        const res = await fetchImpl(RELEASES_API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Yaori-update' }, signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
        body = await res.json();
    } catch (error) { throw new UpdateFailure('noRelease', error instanceof Error ? error.message : String(error)); }
    const asset = (Array.isArray(body.assets) ? body.assets : []).find((item) => ASSET_RE.test(String(item.name)));
    if (!asset) throw new UpdateFailure('noRelease', `The latest release (${body.tag_name ?? '?'}) has no Yaori-v<version>.zip.`);
    const digest = String(asset.digest || '');
    return { version: ASSET_RE.exec(asset.name)[1], name: asset.name, url: asset.browser_download_url, size: Number(asset.size) || null,
        sha256: /^sha256:[0-9a-f]{64}$/u.test(digest) ? digest.slice(7) : null };
}

/** A program run to its end: { code, output } (stdout and stderr together). It does not hold up this process's screen. */
function runNode(args, options = {}) {
    return new Promise((resolve) => {
        let output = '';
        const child = spawn(options.command || process.execPath, args, { cwd: options.cwd, env: { ...process.env, ...options.env }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        child.stdout.on('data', (d) => { output += d; });
        child.stderr.on('data', (d) => { output += d; });
        child.on('error', (error) => resolve({ code: -1, output: `${output}${error.message}\n` }));
        child.on('close', (code) => resolve({ code, output }));
    });
}
/** The ERROR line of a program's output (deploy.js says ERROR: ...), else its last line. */
function errorOf(output) {
    const lines = String(output).split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
    const error = lines.find((line) => line.startsWith('ERROR:'));
    return error ? error.slice('ERROR:'.length).trim() : lines.at(-1) ?? '';
}

/**
 * v0.8.19.226 (when GitHub cannot be reached, the newest Yaori ZIP in the user's Downloads folder): the user's default Downloads
 * folder. Windows: the shell's own place for it (the user may have moved it; PowerShell's shell:Downloads, in UTF-8 for a name in
 * the user's language), else Downloads in the user's folder; Linux: XDG_DOWNLOAD_DIR of ~/.config/user-dirs.dirs (a name in the
 * user's language), else ~/Downloads.
 */
const SHELL_DOWNLOADS = "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; [Console]::Out.Write((New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path)";
function downloadsFolder(platform = process.platform, deps = {}) {
    const home = (deps.homedir || os.homedir)();
    if (platform === 'win32') {
        const shell = (deps.spawnSync || spawnSync)('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', SHELL_DOWNLOADS], { encoding: 'utf8', windowsHide: true, timeout: 30_000 });
        const folder = String(shell.stdout ?? '').trim();
        return folder && path.win32.isAbsolute(folder) ? folder : path.win32.join(home, 'Downloads');
    }
    try {
        const line = /^XDG_DOWNLOAD_DIR="([^"]+)"/mu.exec((deps.readFile || fs.readFileSync)(path.join(home, '.config', 'user-dirs.dirs'), 'utf8'));
        if (line) return line[1].replace(/^\$HOME(?=\/|$)/u, home);
    } catch { /* no such file: the usual name */ }
    return path.join(home, 'Downloads');
}
const DOWNLOADED_RE = /^Yaori-v(\d+(?:\.\d+)+)(?: \(\d+\))?\.zip$/u; // a browser names a second copy "... (1).zip"
/** The newest Yaori-v<version>.zip in a folder: { version, file }, or null. */
function newestZipIn(folder) {
    let names = [];
    try { names = fs.readdirSync(folder); } catch { return null; }
    return names.map((name) => ({ name, match: DOWNLOADED_RE.exec(name) })).filter((item) => item.match)
        .map((item) => ({ version: item.match[1], file: path.join(folder, item.name) }))
        .sort((a, b) => compareVersions(b.version, a.version))[0] ?? null;
}

/** --download: the ZIP fetched from GitHub (checked against its SHA-256) into launcher/data/update/; its path. */
async function downloadZip(run, release, deps) {
    const { status, progress } = run.state;
    const zip = path.join(run.baseDir, 'data', 'update', release.name);
    status.stage = 'downloading';
    Object.assign(progress, { bytes: 0, totalBytes: release.size || 0 });
    run.logLines.push(`Download: ${release.url} (${release.size ?? '?'} bytes, SHA-256 ${release.sha256 ?? 'not published'}) with ${(deps.downloader || downloaderOf)(run)}`);
    try {
        const got = await (deps.download || downloadHelpers(run).downloadFile)(release.url, zip, { expectedSize: release.size, sha256: release.sha256, onProgress: (received, total) => { progress.bytes = received; if (total) progress.totalBytes = total; } });
        run.logLines.push(downloadedLine(got));
    } catch (error) {
        run.logLines.push(`Download failed after ${progress.bytes} of ${release.size ?? '?'} bytes`);
        throw new UpdateFailure('download', error instanceof Error ? error.message : String(error));
    }
    return zip;
}
/** T274: the log's line of a download that went through: by what, curl's failure when fetch did it in its place, waits for its name. */
function downloadedLine(got) {
    let line = `Downloaded ${got?.bytes ?? '?'} bytes with ${got?.method ?? '?'}`;
    if (got?.curlFailed) line += `; after curl failed: ${got.curlFailed}`;
    if (got?.renameRetries) line += `; named after ${got.renameRetries} waits for a program holding the file`;
    return line;
}
/** T274: what downloads the ZIP, for the log: the OS's curl with the first line of its --version, else Node's fetch. */
function downloaderOf(run) {
    try {
        const curl = downloadHelpers(run).findCurl(process.platform);
        if (!curl) return `Node.js ${process.version} fetch`;
        const shown = spawnSync(curl, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 10_000 });
        return String(shown.stdout ?? '').split(/\r?\n/u)[0].trim() || `${curl} (no version said)`;
    } catch (error) { return `not known (${error instanceof Error ? error.message : String(error)})`; }
}
/** The setups' downloads (curl, resume, SHA-256, the OS's unzip). */
function downloadHelpers(run) { return require(path.join(run.ownRoot, 'servers', 'local', 'setup', 'downloads.js')); }
/** A ZIP unpacked into launcher/data/update/: the release's folder (Yaori-v<version>). */
async function unpackZip(run, zip, version, deps) {
    const dir = path.join(run.baseDir, 'data', 'update');
    fs.mkdirSync(dir, { recursive: true });
    run.state.status.stage = 'unpacking';
    const unpack = (deps.extractor || downloadHelpers(run).zipExtractor)(process.platform, zip, dir);
    if (!unpack) throw new UpdateFailure('unpack', 'Nothing on this PC unpacks a ZIP (tar, unzip or python3).');
    const unpacked = await (run.deps.runNode || runNode)(unpack.args, { command: unpack.command });
    if (unpacked.code !== 0) throw new UpdateFailure('unpack', errorOf(unpacked.output));
    const releaseRoot = path.join(dir, `Yaori-v${version}`);
    if (!fs.existsSync(path.join(releaseRoot, 'deploy', 'deploy.js'))) throw new UpdateFailure('unpack', `${path.basename(zip)} has no Yaori-v${version}/deploy/deploy.js.`);
    return releaseRoot;
}
/**
 * v0.8.19.226: GitHub could not be reached (or its ZIP not downloaded): the newest ZIP of the Downloads folder, when it is newer
 * than this version; else the failure stands (it names the folder looked in).
 */
function downloadedInstead(run, failure, deps) {
    const folder = (deps.downloadsFolder || downloadsFolder)();
    const zip = newestZipIn(folder);
    run.state.status.downloadsFolder = folder;
    run.logLines.push(`GitHub: ${failure.message}; the Downloads folder ${folder}: ${zip ? zip.file : 'no Yaori ZIP'}`);
    if (!zip || compareVersions(zip.version, launcher.VERSION) <= 0) throw failure;
    Object.assign(run.state.status, { toVersion: zip.version, source: 'downloads', zipFile: zip.file });
    return zip;
}
/** The newer version's ZIP: from GitHub, else from the Downloads folder; null when this version is the latest. */
async function newerZip(run, deps) {
    let release;
    try { release = await (deps.latestRelease || latestRelease)(); } catch (failure) { return downloadedInstead(run, failure, deps); }
    run.state.status.toVersion = release.version;
    if (compareVersions(release.version, launcher.VERSION) <= 0) return null;
    try { return { version: release.version, file: await downloadZip(run, release, deps) }; } catch (failure) { return downloadedInstead(run, failure, deps); }
}
/** Where the release comes from: this folder (--target), or the newer version's ZIP unpacked (--download; up to date: null). */
async function releaseFor(run, deps) {
    if (!run.download) return run.ownRoot;
    run.state.status.stage = 'finding';
    fs.rmSync(path.join(run.baseDir, 'data', 'update'), { recursive: true, force: true });
    const zip = await newerZip(run, deps);
    return zip ? unpackZip(run, zip.file, zip.version, deps) : null;
}
/** A step's program (options: runNode's; a stage of the screen unless it is null), logged; its result. */
async function ran(run, stage, args, options) {
    if (stage) run.state.status.stage = stage;
    const result = await (run.deps.runNode || runNode)(args, { cwd: run.ownRoot, ...options });
    run.logLines.push(`== ${stage || args.join(' ')} (exit ${result.code})`, result.output.trimEnd());
    return result;
}
/** A step's program; an UpdateFailure of `code` when it did not end well. */
async function step(run, stage, code, args, env) {
    const result = await ran(run, stage, args, { env });
    if (result.code !== 0) throw new UpdateFailure(code, errorOf(result.output));
    return result;
}
/**
 * T266: this installation's launcher.js run on a node program (NODE_EXE: the services start on it too; no browser opened).
 * T287: its starts follow this update's stop, so the screens that stop found running (run.screensAgain) start again too
 * (YAORI_START_AGAIN; a stop does not read it).
 */
function launcherOn(run, stage, node, args) {
    return ran(run, stage, [path.join(run.ownRoot, 'launcher', 'launcher.js'), ...args], { command: node, env: { NODE_EXE: node, YAORI_NO_BROWSER: '1', YAORI_START_AGAIN: run.screensAgain.join(','), YAORI_AFTER_UPDATE: '1' } });
}
/** T266: the Node.js of node-runtime.txt downloaded, checked and unpacked into servers/local/node/v<version>/ (its node program). */
async function putNodeInside(run, state) {
    const { status, progress } = run.state;
    if (!state.download) throw new UpdateFailure('nodeSystem', `node-runtime.txt has no Node.js for this PC (${nodeRuntime.systemOf()}).`);
    const place = nodeRuntime.insideDir(run.ownRoot), work = path.join(place, `.download-v${state.version}`), archive = path.join(work, state.download.file);
    fs.rmSync(work, { recursive: true, force: true });
    fs.mkdirSync(work, { recursive: true });
    status.stage = 'downloading';
    try {
        await (run.deps.download || downloadHelpers(run).downloadFile)(state.download.url, archive, { sha256: state.download.sha256, onProgress: (received, total) => { progress.bytes = received; if (total) progress.totalBytes = total; } });
    } catch (error) { fs.rmSync(work, { recursive: true, force: true }); throw new UpdateFailure('nodeDownload', error instanceof Error ? error.message : String(error)); }
    status.stage = 'unpacking';
    // Windows: its own tar.exe (bsdtar, which unpacks the ZIP), as node-install.cmd, not another tar on the PATH
    const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    const unpacked = await (run.deps.runNode || runNode)(['-xf', archive, '-C', work], { command: tar });
    const node = nodeRuntime.nodeOf(run.ownRoot, state.version);
    const from = path.join(work, state.download.folder);
    if (unpacked.code !== 0 || !fs.existsSync(path.join(from, path.relative(path.join(place, `v${state.version}`), node)))) {
        fs.rmSync(work, { recursive: true, force: true });
        throw new UpdateFailure('nodeUnpack', unpacked.code !== 0 ? errorOf(unpacked.output) : `${state.download.file} has no ${state.download.folder}.`);
    }
    fs.rmSync(path.join(place, `v${state.version}`), { recursive: true, force: true });
    storedFile.placeWrittenSync(from, path.join(place, `v${state.version}`));
    fs.rmSync(work, { recursive: true, force: true });
    return node;
}
/** A58-01: whether a node program answers the version expected (`--version`): a folder whose node is another is not used. */
async function runsAs(run, node, version) {
    return fs.existsSync(node) && await versionOf(run, node) === version;
}
/**
 * A58-01: Yaori started again on the Node.js it ran on before (the new one's folder removed, the old ones kept). A582-02: the code
 * of the failure says how far: the chat answers on it again (nodeStart, status.backToChat: the screen links to it), it started but
 * the chat does not answer yet (nodeStartWaiting, a link too), or it did not start (nodeStartBack). A stop that failed, or a new
 * folder left (start-all would take it first), is said in the detail.
 */
async function startedBack(run, state, detail) {
    const notes = [detail];
    if ((await launcherOn(run, null, run.nodeFrom, ['--shutdown'])).code !== 0) notes.push(`stopping what ran on Node.js v${state.version} failed: it may still run`);
    const folder = path.join(nodeRuntime.insideDir(run.ownRoot), `v${state.version}`);
    try { fs.rmSync(folder, { recursive: true, force: true }); } catch (error) { notes.push(`${folder} could not be removed (${error.message}): remove it before start-all, which would take it first`); }
    const back = (await launcherOn(run, null, run.nodeFrom, [])).code === 0;
    const answered = back && await answers(run.state.status.appUrl, run.deps);
    run.state.status.backToChat = back;
    return new UpdateFailure(answered ? 'nodeStart' : back ? 'nodeStartWaiting' : 'nodeStartBack', notes.join('\n'));
}
/**
 * T266: --node: the Node.js of node-runtime.txt inside the folder (put there unless a node answering that version is), the
 * installation started again on it. A58-01: the other versions inside are removed only once Yaori started on it and the chat
 * answers on it (A582-01: ON_PINNED); else Yaori starts again on the Node.js it ran on (startedBack).
 */
async function nodeUpdate(run) {
    const { status } = run.state;
    const state = run.nodeState;
    let node = nodeRuntime.nodeOf(run.ownRoot, state.version);
    if (!(await runsAs(run, node, state.version))) {
        node = await putNodeInside(run, state);
        if (!(await runsAs(run, node, state.version))) {
            // T323: one this PC cannot run is not left inside: start-all would take it first, and Yaori would not start
            fs.rmSync(path.join(nodeRuntime.insideDir(run.ownRoot), `v${state.version}`), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
            throw new UpdateFailure('nodeUnpack', `${node} does not answer v${state.version}.`);
        }
    }
    status.stopped = true;
    const stopped = await step(run, 'stopping-this', 'stopThis', [path.join(run.ownRoot, 'launcher', 'launcher.js'), '--shutdown']);
    run.screensAgain = launcher.stopFoundRunning(stopped.output).screens; // T287: kept for the start on the Node.js before, too
    const started = await launcherOn(run, 'starting', node, []);
    status.stage = 'waiting-app';
    status.appUrl ??= chatUrl(run.target); // T323 (R16): after --download the chat's address is read already (update)
    status.appReady = started.code === 0 && await answers(status.appUrl, run.deps, ON_PINNED);
    if (!status.appReady) throw await startedBack(run, state, started.code !== 0 ? errorOf(started.output) : `the chat did not answer on Node.js v${state.version}`);
    // one still in use (Windows: the node.exe this update runs on) is left: start-all removes it (node-settled.js)
    for (const left of nodeRuntime.removeOthers(run.ownRoot, state.version)) run.logLines.push(`== ${left} left (in use)`);
}
/** T323: the Node.js failures before anything is stopped (putNodeInside, runsAs). */
const NOTHING_STOPPED = ['nodeSystem', 'nodeDownload', 'nodeUnpack'];
/**
 * T323: after --download, the new release's Node.js (node-runtime.txt) put inside this folder and run on (nodeUpdate) when it is newer
 * than the one Yaori ran on (run.nodeFrom, inside or the PC's); not with run.nodeSkip, nor when there is none for this PC (the
 * update window says so). A failure is said (status.nodeError), not thrown: Yaori runs on.
 * backToChat: Yaori runs on the Node.js before (nothing was stopped, or startedBack started it again), for the screen's link.
 */
async function nodeAfterYaori(run) {
    const { status } = run.state;
    if (run.nodeSkip) return;
    const running = await versionOf(run, run.nodeFrom);
    if (!running) return;
    try {
        // the new release's node-runtime.txt: one that cannot be read is said as the Node.js not updated (R10), Yaori runs on
        const state = nodeRuntime.nodeState(run.ownRoot, { execPath: run.nodeFrom, running });
        if (!state.older || !(state.installed || state.download)) return;
        Object.assign(run, { nodeState: state });
        Object.assign(status, { nodeFromVersion: running, nodeToVersion: state.version });
        await nodeUpdate(run);
    } catch (error) {
        status.nodeError = failureOf(error);
        run.logLines.push(`NODE.JS NOT UPDATED ${status.nodeError.code} (stage ${status.stage}): ${status.nodeError.detail}`);
        // nothing stopped (the Node.js not put): the chat answers as before; else only nodeStart says it answers again (a stop that failed, nodeStartWaiting, nodeStartBack)
        if (NOTHING_STOPPED.includes(status.nodeError.code)) status.backToChat = true; else status.appReady = status.nodeError.code === 'nodeStart';
    }
}
/** T323: the version a node program answers (`--version`, without its "v"; logged), or null when it does not answer. */
async function versionOf(run, node) {
    const answer = await (run.deps.runNode || runNode)(['--version'], { command: node });
    run.logLines.push(`== ${node} --version (exit ${answer.code}): ${answer.output.trim()}`);
    const version = /^v(\d+\.\d+\.\d+)$/u.exec(answer.output.trim())?.[1];
    return answer.code === 0 && version ? version : null;
}
/** The update itself: the release found, checked, this folder stopped (--target), the installation updated and started. */
async function update(run) {
    const { status } = run.state;
    if (run.node) return nodeUpdate(run);
    const releaseRoot = await releaseFor(run, run.deps);
    if (!releaseRoot) { status.upToDate = true; return; }
    const deployJs = path.join(releaseRoot, 'deploy', 'deploy.js');
    await step(run, 'checking', 'check', [deployJs, '--dry-run', run.target]);
    status.stopped = true; // from here on the back link is not offered: what served the tab is stopped
    if (!run.download) await step(run, 'stopping-this', 'stopThis', [path.join(run.ownRoot, 'launcher', 'launcher.js'), '--shutdown']);
    await step(run, 'updating', 'update', [deployJs, run.target]);
    await step(run, 'starting', 'start', [path.join(run.target, 'launcher', 'launcher.js')], { YAORI_NO_BROWSER: '1', YAORI_AFTER_UPDATE: '1' });
    status.stage = 'waiting-app';
    status.appUrl = chatUrl(run.target);
    status.appReady = await answers(status.appUrl, run.deps);
    if (run.download && status.appReady) await nodeAfterYaori(run); // T323
}
/** The chat of an installation (its Akane Chat's port), or null when it has no settings of Akane Chat. */
function chatUrl(root) {
    // v0.8.20.16 (R10): null only when that installation has no settings of Akane Chat; settings that cannot be read, or without
    // the port, are an error (the Launcher's one reader of a program's port, servicePort)
    const chat = path.join(root, 'servers', 'akane-chat');
    if (!fs.existsSync(path.join(chat, 'config', 'settings.json'))) return null;
    return `http://127.0.0.1:${launcher.servicePort(chat, 'akaneChat', 'Akane Chat')}/`;
}
/**
 * Whether the chat answers within APP_WAIT_MS (deps.appWaitMs). A582-01: `ask` another of its pages (path) and what its answer
 * must say (test): ON_PINNED, that the chat runs on the Node.js of node-runtime.txt inside the folder.
 */
async function answers(url, deps, ask = {}) {
    if (!url) return false;
    const until = Date.now() + (deps.appWaitMs ?? APP_WAIT_MS);
    while (Date.now() < until) {
        try {
            const response = await (deps.fetch || fetch)(`${url}${ask.path || 'api/info'}`, { signal: AbortSignal.timeout(3000) });
            if (response.ok && (!ask.test || ask.test(await response.json()))) return true;
        } catch { /* not yet */ }
        await sleep(1000);
    }
    return false;
}
// A582-01: Akane Chat's GET /api/admin/update/node says `current`: it runs on the Node.js of node-runtime.txt inside the folder
const ON_PINNED = { path: 'api/admin/update/node', test: (body) => body?.node?.current === true };
/** A582-01: whether this installation's chat answers on the Node.js of node-runtime.txt inside the folder (node-settled.js). */
function settled(root, deps) { return answers(chatUrl(root), deps, ON_PINNED); }

function sleep(ms) { return new Promise((resolve) => { setTimeout(resolve, ms); }); }
async function waitFor(test, ms, every = 200) {
    for (const until = Date.now() + ms; Date.now() < until && !test();) await sleep(every);
}
function statusPath(baseDir) { return path.join(baseDir, 'data', 'update-latest.json'); }

/**
 * The screen's look (language, dark mode) from the installation's Akane Chat, as the backup's screen. T291: which languages are
 * written right to left comes from this folder (ownRoot), whose words the screen shows (pageFiles), not from the one updated.
 */
function pageLook(root, ownRoot) {
    // v0.8.20.16: through the one entry. Settings that cannot be read fail the update itself, with the file's name (Deploy's check):
    // this page is what shows that failure, so it is shown in English, in the system's mode.
    try {
        const ui = storedFile.requiredStoredObject(path.join(root, 'servers', 'akane-chat', 'config', 'settings.json')).ui;
        return { ...pageLanguage(ui, path.join(PAGE_DIR, 'i18n'), path.join(ownRoot, 'servers', 'heavens-door', 'public', 'i18n', 'locales.json'), root), theme: pageTheme(ui.theme) }; // T330: root: the installation whose UI languages the user added
    } catch { return { locale: 'en', theme: pageTheme() }; }
}
/**
 * The screen's files, read before anything is updated (an update replaces this folder's programs while the screen is shown):
 * the page, its words, and Heaven's Door's theme files.
 */
function pageFiles(root) {
    const files = new Map();
    const add = (name, file) => { try { files.set(name, fs.readFileSync(file)); } catch { /* not served */ } };
    for (const name of ['index.html', 'page.js', 'page.css']) add(`/${name}`, path.join(PAGE_DIR, name));
    for (const name of fs.readdirSync(path.join(PAGE_DIR, 'i18n'))) add(`/i18n/${name}`, path.join(PAGE_DIR, 'i18n', name));
    for (const name of ['ui-theme.css', 'ui-theme.js', 'i18n-core.js', 'recent-errors.js']) add(`/${name}`, path.join(root, 'servers', 'heavens-door', 'public', name));
    files.set('/', files.get('/index.html'));
    return files;
}
/** --download, --target <folder>, --back <url>; without arguments, from YAORI_UPDATE_DOWNLOAD=1, YAORI_UPDATE_TARGET, YAORI_UPDATE_BACK. */
/** The arguments followed by a value, and the option each sets (T266: --node <the version running>). */
const VALUED_ARGS = { '--node': 'node', '--target': 'target', '--back': 'back' };
function parseUpdateArgs(argv, env = process.env) {
    if (!argv.length) return checkedArgs({ download: env.YAORI_UPDATE_DOWNLOAD === '1', node: env.YAORI_UPDATE_NODE || null, target: env.YAORI_UPDATE_TARGET || null, back: env.YAORI_UPDATE_BACK || null });
    const options = { download: false, node: null, target: null, back: null };
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--download') options.download = true;
        else if (VALUED_ARGS[argv[i]]) options[VALUED_ARGS[argv[i]]] = argv[++i] ?? null;
    }
    return checkedArgs(options);
}
function checkedArgs(options) {
    if ([options.download, Boolean(options.node), Boolean(options.target)].filter(Boolean).length !== 1) throw new Error('Give one of --download, --node <version> or --target <folder>.');
    if (options.node && !/^\d+\.\d+\.\d+$/u.test(options.node)) throw new Error(`--node takes the version of the Node.js running (not ${options.node}).`);
    return options;
}
/** What the screen shows (public/update/page.js): not its own address. */
const SHOWN = ['state', 'stage', 'mode', 'fromVersion', 'toVersion', 'nodeFromVersion', 'nodeToVersion', 'nodeError', 'target', 'source', 'zipFile', 'downloadsFolder', 'upToDate', 'stopped', 'appUrl', 'appReady', 'backToChat', 'backUrl', 'error', 'logFile', 'startedAt', 'finishedAt'];
function updateRun(options) {
    const baseDir = options.baseDir || __dirname;
    const ownRoot = path.resolve(baseDir, '..');
    const args = parseUpdateArgs(options.argv ?? process.argv.slice(2));
    const own = args.download || args.node; // T266: --node is this installation's own Node.js
    const target = own ? ownRoot : path.resolve(args.target);
    const progress = { bytes: 0, totalBytes: 0 };
    const nodeState = args.node ? nodeRuntime.nodeState(ownRoot) : null; // T266: node-runtime.txt read once for the whole update
    const status = { state: 'running', stage: 'starting-page', ...modeOf(args, nodeState), target, startedAt: new Date().toISOString(), backUrl: args.back };
    const look = pageLook(target, ownRoot);
    const state = { status, progress, look, seen: false, seenEnd: false, view: () => ({ ...shownFields(status, SHOWN), progress: { ...progress } }) };
    const logLines = [`[${status.startedAt}] Yaori Launcher v${launcher.VERSION} update (${status.mode}) of ${target}`];
    // A58-01: the Node.js Yaori ran on before (Akane Chat's, YAORI_UPDATE_NODE_FROM), to start on again when the new one fails
    const nodeFrom = process.env.YAORI_UPDATE_NODE_FROM || process.execPath;
    return { baseDir, ownRoot, target, download: args.download, node: args.node, nodeState, nodeFrom, nodeSkip: process.env.YAORI_UPDATE_NODE_SKIP === '1', deps: options.deps || {}, state, logLines };
}
/** The screen's mode and versions: the latest release (from this one), this folder's release into another, or (T266) the Node.js. */
function modeOf(args, nodeState) {
    if (args.node) return { mode: 'node', fromVersion: args.node, toVersion: nodeState.version };
    return args.download ? { mode: 'download', fromVersion: launcher.VERSION, toVersion: null } : { mode: 'target', fromVersion: null, toVersion: launcher.VERSION };
}
/** A failure as the state says it: an UpdateFailure's code and detail, anything else as "other". */
function failureOf(error) {
    return error instanceof UpdateFailure ? { code: error.code, detail: error.message } : { code: 'other', detail: error instanceof Error ? error.message : String(error) };
}
function finish(run, error) {
    const { status } = run.state;
    run.ended = true; // main: from here on the log is this function's
    if (error) {
        status.state = 'failed';
        status.error = failureOf(error);
        run.logLines.push(`ERROR ${status.error.code} (stage ${status.stage}): ${status.error.detail}`);
    } else status.state = 'done';
    // A592-06 (T274): the clean-up after the update is a step of its own: when it fails (a file held by an antivirus on Windows),
    // the result above stays, the failure is a line of the log, and the log and the state are written all the same
    if (run.download) cleanUp(run, () => fs.rmSync(path.join(run.baseDir, 'data', 'update'), { recursive: true, force: true }), 'the downloaded files');
    const logDir = path.join(run.baseDir, 'data', 'log');
    status.stage = 'finished';
    status.finishedAt = new Date().toISOString();
    // R14: the state names a log only when one was written (Akane Chat reads `logFile` as a text or none)
    const logFile = writtenLog(run, logDir, runLogName(status.startedAt));
    if (logFile) status.logFile = logFile; else delete status.logFile;
    launcher.writeJsonWhole(statusPath(run.baseDir), status);
}
/** A592-06 (T274): a step of the clean-up; its failure is a line of the log, not the update's end. */
function cleanUp(run, step, what) {
    try { step(); } catch (error) { run.logLines.push(`CLEAN-UP FAILED (${what}): ${error instanceof Error ? error.message : String(error)}`); }
}
/**
 * T274: this update's own log (not written again by the next one) and update-latest.log (A592-06: written also after a failed
 * clean-up). The log's path, or null when it could not be written (the state then names none).
 */
function writtenLog(run, logDir, name) {
    try { fs.mkdirSync(logDir, { recursive: true }); } catch (error) { console.error(`The update's log folder could not be made: ${error.message}`); return null; }
    const log = `${run.logLines.join('\n')}\n`, file = path.join(logDir, name);
    try { fs.writeFileSync(file, log, 'utf8'); } catch (error) { console.error(`The update's log could not be written: ${error.message}`); return null; }
    try { fs.writeFileSync(path.join(logDir, 'update-latest.log'), log, 'utf8'); } catch (error) { console.error(`update-latest.log could not be written: ${error.message}`); }
    return file;
}
/** T274: the name of an update's own log, from its start time (its ':' and '.' as '-', which a Windows file name allows). */
function runLogName(startedAt) { return `update-${String(startedAt).replace(/[:.]/gu, '-')}.log`; }

async function runUpdate(options = {}, run = updateRun(options)) {
    const { state } = run;
    const files = options.noPage ? null : pageFiles(run.ownRoot);
    const server = files ? await serveStatusPage(state, (pathname) => files.get(pathname)) : null;
    if (server) state.status.url = `http://127.0.0.1:${server.address().port}/`;
    launcher.writeJsonWhole(statusPath(run.baseDir), state.status);
    if (server && !options.noWaitForPage) await waitFor(() => state.seen, PAGE_WAIT_MS);
    let failure = null;
    try { await update(run); } catch (error) { failure = error; }
    try { finish(run, failure); } finally {
        // A592-06: the screen's server ends even when the state could not be written
        if (server) {
            if (state.seen) { await waitFor(() => state.seenEnd, options.lingerMs ?? LINGER_MS, 500); await sleep(1500); }
            server.close();
        }
    }
    return state.status;
}

/**
 * The update as a program: its exit code (0 done, 1 failed, 2 it ended outside its steps). One that ends before its end is reached
 * (what it was told to do is refused, node-runtime.txt or its screen's files cannot be read, its state cannot be written) leaves the
 * reason as its log: Akane Chat, which waited for the state, names update-latest.log, and that file was the log of the update
 * before. Past its end (finish) the log is written already, and is not written again.
 */
async function main(options = {}) {
    let run = null;
    try {
        run = updateRun(options);
        return (await runUpdate(options, run)).state === 'done' ? 0 : 1;
    } catch (error) {
        const reason = error instanceof Error ? error.stack || error.message : String(error);
        console.error(reason);
        if (!run?.ended) notBegun(run, reason, path.join(options.baseDir || __dirname, 'data', 'log'));
        return 2;
    }
}
/** The log of an update that ended before its end was reached: its lines so far (none: it was refused at once) and the reason. */
function notBegun(run, reason, logDir) {
    const startedAt = run?.state.status.startedAt ?? new Date().toISOString();
    const lines = run?.logLines ?? [`[${startedAt}] Yaori Launcher v${launcher.VERSION} update did not begin`];
    writtenLog({ logLines: [...lines, `ERROR ${reason}`] }, logDir, runLogName(startedAt));
}

if (require.main === module) main().then((code) => { process.exitCode = code; });

module.exports = { main, runLogName, SHOWN, chatUrl, settled, RELEASES_API, ASSET_RE, compareVersions, latestRelease, downloadsFolder, newestZipIn, errorOf, parseUpdateArgs, runUpdate, statusPath, UpdateFailure };
