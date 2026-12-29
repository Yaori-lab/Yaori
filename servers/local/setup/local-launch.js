'use strict';
/**
 * v0.8.16.1 (the product is portable, so the local servers have no autostart; start-all starts the local LLM too, through the Launcher): servers/local/launch.json names the local servers set up on this
 * PC (the image server, the Ollama servers and the balancer, the BGE-M3 sparse server, SearXNG), and how each is started,
 * asked whether it runs, and stopped. The setups (servers/local/setup) write it, one entry each; the Launcher reads it:
 * start-all starts every entry that does not run, stop-all stops every entry that does. Nothing of them starts with the PC
 * or at sign-in. This file is the same in the Launcher and in servers/local/setup (a test compares them).
 *
 * launch.json (strict: every field required, no other field, no default):
 *   { "version": 1, "servers": { "<key>": {
 *       "label": "Image server",                    shown in the Launcher's log
 *       "dir": "image-server",                      the server's own folder under servers/local (its settings, log, pids)
 *       "start": [ { "command": "${node}", "args": ["${local}/setup/image-server.js", "--config", "${local}/image-server/config.json"], "env": {} } ],
 *       "health": "http://127.0.0.1:8060/health",   answers 2xx while it runs
 *       "stop": { "kind": "http", "url": "http://127.0.0.1:8060/yaori-image-server/stop" }
 *               | { "kind": "command", "command": "docker", "args": ["stop", "akanechat-searxng"] }
 *               | { "kind": "process" }             (the processes started here are ended)
 *   } } }
 * `${local}` is servers/local of this deployment, `${node}` the Node that runs the Launcher: the file holds no absolute path
 * of the deployment, so the folder can be moved. The processes a start left are recorded in <dir>/pids.json and ended at
 * the stop when they still run (after the http or command stop).
 */
const fs = require('node:fs');
const path = require('node:path');
const childProcess = require('node:child_process');
const os = require('node:os');
const storedFile = require('./stored-file.cjs'); // v0.8.20.14 (R10): the one entry for reading stored data

const LAUNCH_FILE = 'launch.json';
const LAUNCH_VERSION = 1;
const PIDS_FILE = 'pids.json';
const ENTRY_FIELDS = ['label', 'dir', 'start', 'health', 'stop'];
const START_FIELDS = ['command', 'args', 'env'];
const STOP_KINDS = { http: ['kind', 'url'], command: ['kind', 'command', 'args'], process: ['kind'] };

function fail(where, message) { throw new Error(LAUNCH_FILE + ' ' + where + ': ' + message); }
function knownFields(value, fields, where) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(where, 'must be an object');
    for (const field of fields) if (!(field in value)) fail(where, 'is missing "' + field + '"');
    for (const field of Object.keys(value)) if (!fields.includes(field)) fail(where, 'has an unknown field "' + field + '"');
}
const isText = (value) => typeof value === 'string' && value.length > 0;

/** T197 (T54, validateEntry 19 in units of meaning): one step of an entry's start; throws on anything out of shape. */
function validateStartStep(step, at) {
    knownFields(step, START_FIELDS, at);
    if (!isText(step.command)) fail(at + '.command', 'must be text');
    if (!Array.isArray(step.args) || step.args.some((arg) => typeof arg !== 'string')) fail(at + '.args', 'must be a list of text');
    if (!step.env || typeof step.env !== 'object' || Array.isArray(step.env) || Object.values(step.env).some((value) => typeof value !== 'string')) fail(at + '.env', 'must be an object of text');
}
/** T197 (T54): an entry's stop; throws on anything out of shape. */
function validateStop(stop, where) {
    if (!stop || typeof stop !== 'object' || !STOP_KINDS[stop.kind]) fail(where + '.stop', 'kind must be http, command or process');
    knownFields(stop, STOP_KINDS[stop.kind], where + '.stop');
    if (stop.kind === 'http' && !/^http:\/\/127\.0\.0\.1:\d+\//u.test(stop.url)) fail(where + '.stop.url', 'must be an http://127.0.0.1:<port>/... URL');
    if (stop.kind === 'command' && !isText(stop.command)) fail(where + '.stop.command', 'must be text');
    if (stop.kind === 'command' && (!Array.isArray(stop.args) || stop.args.some((arg) => typeof arg !== 'string'))) fail(where + '.stop.args', 'must be a list of text');
}
/** Checks one entry; throws on anything out of shape. */
function validateEntry(key, entry) {
    const where = 'servers.' + key;
    if (!/^[a-z][a-zA-Z0-9-]*$/u.test(key)) fail('servers', 'the key "' + key + '" must be letters, digits and -');
    knownFields(entry, ENTRY_FIELDS, where);
    if (!isText(entry.label)) fail(where + '.label', 'must be text');
    if (!isText(entry.dir) || /[\\/]|^\.+$/u.test(entry.dir)) fail(where + '.dir', 'must be one folder name under servers/local');
    if (!Array.isArray(entry.start) || !entry.start.length) fail(where + '.start', 'must list at least one command');
    entry.start.forEach((step, index) => validateStartStep(step, where + '.start[' + index + ']'));
    if (!isText(entry.health) || !/^http:\/\/127\.0\.0\.1:\d+\//u.test(entry.health)) fail(where + '.health', 'must be an http://127.0.0.1:<port>/... URL');
    validateStop(entry.stop, where);
    return entry;
}

function launchFilePath(localDir) { return path.join(localDir, LAUNCH_FILE); }

/** The file's content checked, or null when there is no file (nothing was set up on this PC). */
function readLaunchFile(localDir, readFile) {
    const parsed = storedFile.storedJson(launchFilePath(localDir), storedFile.storedObject, readFile); // v0.8.20.14 (R10): null only when there is no file
    if (parsed === null) return null;
    knownFields(parsed, ['version', 'servers'], '');
    if (parsed.version !== LAUNCH_VERSION) fail('version', 'must be ' + LAUNCH_VERSION + ' (got ' + JSON.stringify(parsed.version) + ')');
    if (!parsed.servers || typeof parsed.servers !== 'object' || Array.isArray(parsed.servers)) fail('servers', 'must be an object');
    for (const [key, entry] of Object.entries(parsed.servers)) validateEntry(key, entry);
    return parsed;
}

/** Writes one entry (the others stay; the file is made when there is none). Returns the file's path. */
function writeLaunchEntry(localDir, key, entry) {
    return writeLaunchEntries(localDir, { [key]: entry });
}
/**
 * T311: several entries (`entries`: key → entry) set and the keys `remove` taken out in one write of the file (a program's folder
 * switched in all of them; the servers of one removal). `current`: the file as the caller read it already (not read again); it is
 * changed as written. Returns the file's path.
 */
function writeLaunchEntries(localDir, entries, { remove = [], current: read = null } = {}) {
    for (const [key, entry] of Object.entries(entries)) validateEntry(key, entry);
    const current = read || readLaunchFile(localDir) || { version: LAUNCH_VERSION, servers: {} };
    Object.assign(current.servers, entries);
    for (const key of remove) delete current.servers[key];
    fs.mkdirSync(localDir, { recursive: true });
    fs.writeFileSync(launchFilePath(localDir), JSON.stringify(current, null, 2) + '\n');
    return launchFilePath(localDir);
}

/** Removes one entry; the file stays (with the others, or none). */
function removeLaunchEntry(localDir, key) {
    const current = readLaunchFile(localDir);
    if (!current || !(key in current.servers)) return false;
    delete current.servers[key];
    fs.writeFileSync(launchFilePath(localDir), JSON.stringify(current, null, 2) + '\n');
    return true;
}

/** `${local}` and `${node}` filled in. */
function fillTokens(text, tokens) { return text.replace(/\$\{(local|node)\}/gu, (match, name) => tokens[name]); }
function resolveEntry(entry, { localDir, node = process.execPath }) {
    const tokens = { local: localDir, node };
    return {
        ...entry,
        dir: path.join(localDir, entry.dir),
        start: entry.start.map((step) => ({
            command: fillTokens(step.command, tokens),
            args: step.args.map((arg) => fillTokens(arg, tokens)),
            env: Object.fromEntries(Object.entries(step.env).map(([name, value]) => [name, fillTokens(value, tokens)])),
        })),
        stop: entry.stop.kind === 'command' ? { ...entry.stop, command: fillTokens(entry.stop.command, tokens), args: entry.stop.args.map((arg) => fillTokens(arg, tokens)) } : entry.stop,
    };
}

function pidsFile(resolved) { return path.join(resolved.dir, PIDS_FILE); }
/**
 * The processes of the server's last start ([]: no record, it was not started). v0.8.20.8: a record that cannot be read is an
 * error: it was taken for "no process", so a stop ended nothing, removed the record and reported the server stopped.
 */
function readPids(resolved) {
    const file = pidsFile(resolved);
    const pids = storedProcessIds(file);
    // v0.8.22.93 (T78: after the OS restarted by itself in the night, start-all left a local server unstarted): a record written
    // before this PC last started holds processes that ended with it; their numbers may be other programs' now (they were taken
    // for the server still running, and it was not started)
    return pids.length && fs.statSync(file).mtimeMs < bootTime() ? [] : pids;
}
/** v0.8.22.93 (T78): when this PC last started. */
function bootTime() { return Date.now() - os.uptime() * 1000; }
/** v0.8.20.14 (R10): the record through the one entry; [] only when there is no record. */
function storedProcessIds(file) {
    try { return storedFile.storedJson(file, processIds) ?? []; }
    catch (error) { throw new Error(`The record of the server's processes cannot be read: ${file}. Which processes it started cannot be told: end them by hand, then delete this file. (${error.message})`); }
}
/** For the entry: the record as a list of process IDs (the reason is thrown). */
function processIds(list) {
    if (!Array.isArray(list) || !list.every((pid) => Number.isInteger(pid) && pid > 0)) throw new Error('not a list of process IDs');
    return list;
}
function writePids(resolved, pids) {
    fs.mkdirSync(resolved.dir, { recursive: true });
    if (pids.length) fs.writeFileSync(pidsFile(resolved), JSON.stringify(pids) + '\n');
    else fs.rmSync(pidsFile(resolved), { force: true });
}

function isPidAlive(pid) {
    try { process.kill(pid, 0); return true; } catch (error) { return error && error.code === 'EPERM'; }
}

/** GET health within `timeoutMs`: true on a 2xx answer. */
async function isHealthy(resolved, { fetchImpl = fetch, timeoutMs = 3000 } = {}) {
    try { const response = await fetchImpl(resolved.health, { signal: AbortSignal.timeout(timeoutMs) }); return response.ok; } catch { return false; }
}

/**
 * Whether the server runs: its health answers, or a process of its last start is still alive (a server loading its
 * model answers nothing yet). { running, healthy, pids }.
 */
async function state(resolved, deps = {}) {
    const healthy = await isHealthy(resolved, deps);
    const alive = readPids(resolved).filter((pid) => (deps.isPidAlive || isPidAlive)(pid));
    return { running: healthy || alive.length > 0, healthy, pids: alive };
}

/**
 * T258: the folders a command of the entry names as its own to write in, which the program wants there before it starts
 * (llama-server's --cache-disk: an argument error otherwise). The folder is kept out of the backup (launcher/backup.js
 * PROMPT_CACHE), so after a restore it is made again here, at every start (start-all, the setup, a restart alike); only a
 * folder under the server's own folder, none elsewhere.
 */
const MADE_FOLDER_FLAGS = ['--cache-disk'];
function madeFolders(resolved, step) {
    const named = step.args.filter((arg, index) => MADE_FOLDER_FLAGS.includes(step.args[index - 1])).map((arg) => path.resolve(resolved.dir, arg));
    return named.filter((folder) => isInside(folder, resolved.dir));
}

/** Starts every command of the entry, detached and hidden; records the processes. Returns the pids. */
function startEntry(resolved, { spawnFn = childProcess.spawn, run = childProcess.spawnSync, platform = process.platform, env = process.env, log = () => {} } = {}) {
    fs.mkdirSync(resolved.dir, { recursive: true });
    const pids = [];
    for (const step of resolved.start) {
        const pid = spawnStep(resolved, step, { spawnFn, run, platform, env, log });
        if (pid) pids.push(pid);
    }
    writePids(resolved, pids);
    return pids;
}
/** One command of the entry started, detached and hidden (v0.8.19.163: out of startEntry, for restartSteps too): its pid, or null. */
function spawnStep(resolved, step, { spawnFn = childProcess.spawn, run = childProcess.spawnSync, platform = process.platform, env = process.env, log = () => {} } = {}) {
    const failed = (message) => log('ERROR ' + resolved.label + ': ' + step.command + ' could not be started: ' + message);
    for (const folder of madeFolders(resolved, step)) fs.mkdirSync(folder, { recursive: true });
    return startHidden(step.command, step.args, { cwd: resolved.dir, env: { ...env, ...step.env }, platform, spawnFn, run, failed });
}

/** T180: one argument as Windows programs read their command line (CommandLineToArgvW): quoted when it holds a space, a tab or a quote. */
function windowsArg(arg) {
    const text = String(arg);
    if (text !== '' && !/[\s"]/u.test(text)) return text;
    return '"' + text.replace(/(\\*)"/gu, '$1$1\\"').replace(/(\\+)$/u, '$1$1') + '"';
}
/**
 * T180 (with local models installed, many windows flashed at the start): a process started detached has no console
 * at all, so on Windows every console program it starts gets a new, visible console of its own (Ollama starts several to look
 * at the GPUs; windowsHide cannot reach them). PowerShell's Start-Process -WindowStyle Hidden gives the program a hidden console
 * of its own instead, which the programs it starts share; it is not tied to the starter, and its process number is written out.
 * (The same as hiddenCmdPowerShell of the Launcher and the screens, for a program instead of a start.cmd.)
 */
function hiddenStartPowerShell(command, args, cwd) {
    const quote = (value) => `'${String(value).replace(/'/gu, "''")}'`;
    const argumentList = args.length ? ' -ArgumentList ' + quote(args.map(windowsArg).join(' ')) : '';
    const folder = cwd ? ' -WorkingDirectory ' + quote(cwd) : '';
    const script = ["$ErrorActionPreference = 'Stop'", `$p = Start-Process -FilePath ${quote(command)}${argumentList}${folder} -WindowStyle Hidden -PassThru`, '[Console]::Out.Write($p.Id)'].join('; ');
    return ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
}
/** T180: Windows: the program started with a hidden console of its own (hiddenStartPowerShell); its pid, or null after `failed`. */
function startHiddenOnWindows(command, args, { cwd, env, run, failed }) {
    const result = run('powershell.exe', hiddenStartPowerShell(command, args, cwd), { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const pid = Number(String(result.stdout || '').trim());
    if (result.status === 0 && Number.isInteger(pid) && pid > 0) return pid;
    failed(result.error ? result.error.message : (String(result.stderr || '').trim().split(/\r?\n/u)[0] || 'PowerShell ended with ' + result.status));
    return null;
}
/**
 * T180: a program started detached, without a window and not tied to the starter (the local servers of start-all and those the
 * setups leave running): its pid, or null after `failed` (told again when it cannot be started).
 */
function startHidden(command, args, { cwd, env = process.env, platform = process.platform, spawnFn = childProcess.spawn, run = childProcess.spawnSync, failed = () => {} } = {}) {
    if (platform === 'win32') return startHiddenOnWindows(command, args, { cwd, env, run, failed });
    const child = spawnFn(command, args, { cwd, detached: true, stdio: 'ignore', windowsHide: true, env });
    if (typeof child.once === 'function') child.once('error', (error) => failed(error.message));
    if (typeof child.unref === 'function') child.unref();
    return Number.isInteger(child.pid) ? child.pid : null;
}
/**
 * v0.8.19.163 ("HTTP 502": the balancer ran on, the Ollama servers of the GPUs behind it had ended, and start-all, seeing
 * the balancer, started nothing): the commands of an entry whose recorded process has ended while another of its processes runs
 * (their indexes); [] when all run, none runs (a stopped server: started whole), or the record does not hold one process per command.
 */
function endedSteps(resolved, alive = isPidAlive) {
    const pids = readPids(resolved);
    if (pids.length !== resolved.start.length) return [];
    const ended = pids.map((pid, index) => (alive(pid) ? -1 : index)).filter((index) => index >= 0);
    return ended.length < pids.length ? ended : [];
}
/** v0.8.19.163: those commands started again; the record keeps one process per command. v0.8.22.93 (R16): returns the record as written (it was their new pids; the callers read it again). */
function restartSteps(resolved, indexes, deps = {}) {
    const pids = readPids(resolved);
    for (const index of indexes) pids[index] = spawnStep(resolved, resolved.start[index], deps) || pids[index];
    writePids(resolved, pids);
    return pids;
}

function delay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

/** v0.8.22.93 (T78, R13: the one place; the setup renames it too): the Ollama app's shortcut in the Startup folder (Windows), which starts it at sign-in. */
const OLLAMA_APP = 'ollama app.exe';
const OLLAMA_STARTUP_LINK = 'Ollama.lnk';
function ollamaStartupLink(env = process.env) {
    return path.win32.join(env.APPDATA || path.win32.join(env.USERPROFILE || 'C:\\', 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', OLLAMA_STARTUP_LINK);
}
/**
 * v0.8.22.93 (T78): who answers on the server's port when the server does not: 'ollama' (Ollama's own app or server: "Ollama is
 * running"), 'other', or null (nothing answers).
 */
async function portHolder(resolved, { fetchImpl = fetch, timeoutMs = 3000 } = {}) {
    try {
        const response = await fetchImpl(new URL('/', resolved.health).href, { signal: AbortSignal.timeout(timeoutMs) });
        return /Ollama is running/u.test(await response.text()) ? 'ollama' : 'other';
    } catch { return null; }
}
/**
 * v0.8.22.93 (T78, Q46-A: as the local LLM's setup does): Ollama's own app ended with its server, and kept from starting at sign-in
 * (its Startup shortcut, which an update of Ollama puts back, renamed .disabled). Windows: what was done, said; null elsewhere
 * (Ollama's own service is turned off by its setup, as the administrator).
 */
function stopOllamaApp({ platform = process.platform, env = process.env, run = childProcess.spawnSync, exists = fs.existsSync, rename = fs.renameSync } = {}) {
    if (platform !== 'win32') return null;
    run('taskkill', ['/F', '/T', '/IM', OLLAMA_APP], { stdio: 'ignore', windowsHide: true });
    const said = ['Ollama\'s own app (' + OLLAMA_APP + '), which held the port, was ended'];
    const link = ollamaStartupLink(env);
    if (exists(link)) { rename(link, link + '.disabled'); said.push('it is kept from starting at sign-in: ' + link + ' was renamed ' + OLLAMA_STARTUP_LINK + '.disabled'); }
    return said;
}

/**
 * v0.8.17.2: right after a start, whether the server is on its way: its health answers, or at least one of its processes
 * is still alive (a server loading its model answers nothing yet). Returns as soon as the health answers or every process
 * has ended, else after `timeoutMs`. { healthy, alive } — healthy false and alive empty: it ended right after the start
 * (its settings refused, its program missing...), which start-all reports as an error instead of START.
 */
async function confirmStart(resolved, pids, { timeoutMs = 3000, intervalMs = 250, sleep = delay, isPidAlive: alive = isPidAlive, ...deps } = {}) {
    const until = Date.now() + timeoutMs;
    for (;;) {
        if (await isHealthy(resolved, deps)) return { healthy: true, alive: pids.filter(alive) };
        const living = pids.filter(alive);
        if (!living.length) return { healthy: false, alive: [] };
        if (Date.now() >= until) return { healthy: false, alive: living };
        await sleep(intervalMs);
    }
}

/** Waits until the health answers, at most `timeoutMs`. */
async function waitHealthy(resolved, { timeoutMs = 60000, intervalMs = 1000, sleep = delay, ...deps } = {}) {
    const until = Date.now() + timeoutMs;
    for (;;) {
        if (await isHealthy(resolved, deps)) return true;
        if (Date.now() >= until) return false;
        await sleep(intervalMs);
    }
}

/** Ends a process: on Windows its tree, forcibly (taskkill /T /F); elsewhere by `signal` (T297: SIGKILL for a program that did not stop when asked). */
function endProcess(pid, platform, run = childProcess.spawnSync, signal = 'SIGTERM') {
    if (platform === 'win32') { run('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); return; }
    try { process.kill(pid, signal); } catch { /* already gone */ }
}

/**
 * Stops the server: its stop (http: POST the URL; command: the command run; process: nothing first), then the
 * processes of its last start that still run are ended, and the pids file is removed. Returns { asked, ended } (what was
 * done) after waiting at most `timeoutMs` for the health to stop answering, then `graceMs` for the processes to end by
 * themselves (the ones that do not, such as the Ollama servers behind the balancer, are ended).
 */
async function stopEntry(resolved, options = {}) {
    const deps = stopDeps(options);
    const asked = await askStop(resolved, deps);
    if (asked) await waitStopped(resolved, deps);
    const ended = readPids(resolved).filter(deps.alive);
    for (const pid of ended) endProcess(pid, deps.platform, deps.run);
    writePids(resolved, []);
    return { asked, ended };
}
/** R24 (T54): stopEntry's tools and times: the options given, else this computer's and the defaults. */
function stopDeps({ fetchImpl = fetch, platform = process.platform, run = childProcess.spawnSync, sleep = delay, timeoutMs = 30000, intervalMs = 500, graceMs = 3000, isPidAlive: alive = isPidAlive } = {}) {
    return { fetchImpl, platform, run, sleep, timeoutMs, intervalMs, graceMs, alive };
}
/** R24 (T54): the server's own stop (http: POST the URL; command: the command run; process: none); whether it was asked. */
async function askStop(resolved, { fetchImpl, run, timeoutMs }) {
    if (resolved.stop.kind === 'http') {
        try { await fetchImpl(resolved.stop.url, { method: 'POST', signal: AbortSignal.timeout(5000) }); return true; } catch { return false; }
    }
    if (resolved.stop.kind !== 'command') return false;
    const result = run(resolved.stop.command, resolved.stop.args, { stdio: 'ignore', windowsHide: true, timeout: timeoutMs });
    return !result.error && result.status === 0;
}
/** R24 (T54): after an asked stop, waits for the health to stop answering (timeoutMs), then for the processes to end (graceMs). */
async function waitStopped(resolved, { fetchImpl, sleep, timeoutMs, intervalMs, graceMs, alive }) {
    const until = Date.now() + timeoutMs;
    while (await isHealthy(resolved, { fetchImpl, timeoutMs: 2000 }) && Date.now() < until) await sleep(intervalMs);
    // the process ends right after its last answer; the ones that do not end by themselves are ended by stopEntry
    const grace = Date.now() + graceMs;
    while (readPids(resolved).some(alive) && Date.now() < grace) await sleep(intervalMs);
}

/** Whether `file` is under the folder `dir` (not the folder itself, not outside it). The one rule of "inside a folder" (T311, R13). */
function isInside(file, dir) {
    const relative = path.relative(dir, file);
    return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

module.exports = { isInside, madeFolders, startHidden, hiddenStartPowerShell, windowsArg, OLLAMA_STARTUP_LINK, ollamaStartupLink, portHolder, stopOllamaApp, LAUNCH_FILE, LAUNCH_VERSION, PIDS_FILE, launchFilePath, validateEntry, readLaunchFile, writeLaunchEntry, writeLaunchEntries, removeLaunchEntry, resolveEntry, fillTokens, readPids, isPidAlive, isHealthy, state, startEntry, spawnStep, endedSteps, restartSteps, confirmStart, waitHealthy, stopEntry, endProcess };
