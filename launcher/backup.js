'use strict';

/**
 * v0.8.19.112 ([Backup] above Recent errors in Settings: a backup on a schedule and one at once; at once it stops
 * the chat and the Characters, backs up, and starts them again when it has finished; [Settings] chooses the folder).
 * v0.8.19.114 (Heaven's Door and D4C stop too; the backup has a screen of its own with a progress bar, at once and on
 * the schedule; a stop names its cause as well as it can (a full disk, say); the scheduled backups keep a number of
 * generations). Started by Akane Chat (backup.cmd / backup.sh, in a process of its own; YAORI_BACKUP_SCHEDULED=1 on the
 * schedule):
 *   0. its screen: a small HTTP server of this process (127.0.0.1, a port the system gives) serves public/backup/ and the
 *      backup's state; the URL is written to data/backup-latest.json (Heaven's Door's Settings page moves its tab there).
 *      On the schedule the browser is opened on it. It answers until the screen has seen the end (at most ten minutes after);
 *   1. the folder is checked (set, a full path, outside the Yaori folder, there), the files are counted and the free space
 *      of the folder's drive compared with their size, before anything stops;
 *   2. the installation is held (T296: launcher.js heldForBackup: until 5, nothing else starts a program in it), and D4C, Heaven's
 *      Door and the Characters, then Akane Chat, are asked to stop and waited for, as stop-all does (LLM Activity
 *      and the local servers keep running: they write nothing of Yaori's records);
 *   3. the Yaori folder is copied file by file into <folder>/Yaori-backup-<YYYYMMDD-HHmmss> (on the schedule
 *      Yaori-autobackup-<...>), the bytes counted for the progress bar. Left out: node_modules, .git, an update's unfinished
 *      .yaori-deploy-* folders and this backup's own record and the Launcher's log (launcher/data/backup-latest.json,
 *      launcher/data/log), which change while it copies. A copy that stops half way is removed;
 *   4. on the schedule, the oldest Yaori-autobackup-* folders beyond backup.keep are removed;
 *   5. Akane Chat, the Characters, and Heaven's Door and D4C when they had been running, are started again, also when 1 to 4
 *      failed (a failure before anything was to be stopped starts nothing).
 * Screen text goes through the screen's i18n: a failure is recorded as { code, detail, path, needed, free } (detail in English).
 */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { Transform } = require('node:stream');
const launcher = require('./launcher.js');
const storedFile = require('./stored-file.cjs'); // v0.8.20.16 (R10): the one entry for reading stored data
const { serveStatusPage, shownFields, pageTheme, pageLanguage } = require('./status-page.js');

const EARLY_STAGES = ['d4c', 'heavensDoor', 'independentCharacters']; // stopped together, as stop-all does
const LATE_STAGE = 'akaneChat';
const RESTARTED_KINDS = ['akaneChat', 'independentCharacter', 'heavensDoor']; // start-all's (Heaven's Door when it starts it)
/**
 * v0.8.19.117: what the local servers' setups download into servers/local (the image server's models and stable-diffusion.cpp
 * program, the BGE-M3 sparse server's Python environment and model cache): left out unless backup.includeLocalDownloads.
 * Their settings (config.json, launch.json, the keys) are small and are copied.
 * v0.8.19.174: Ollama's models and program too (inside the product since 0.8.19.168: servers/local/ollama).
 * T209 (A92-02): and llama.cpp's programs (servers/local/llama-cpp), the picture Embedding's model files (vl-embedding/models) and
 * a local LLM's parts joined before Ollama takes it (llm-files).
 * T255: and the Node.js start-all downloads (servers/local/node).
 * T73: and the speech models llama-server runs on one GPU (speech-llm/models; its presets models.ini are copied).
 * T131: and the decision model that judges how a Character answers (decision-judge/models).
 */
const LOCAL_DOWNLOADS = Object.freeze(['servers/local/image-server/models', 'servers/local/image-server/sd', 'servers/local/bge-m3-sparse/venv', 'servers/local/bge-m3-sparse/hf-cache', 'servers/local/ollama/models', 'servers/local/ollama/program',
    'servers/local/llama-cpp', 'servers/local/vl-embedding/models', 'servers/local/llm-files', 'servers/local/speech-llm/models', 'servers/local/node', 'servers/local/decision-judge/models']);
const PAGE_DIR = path.join(__dirname, 'public', 'backup');
const AUTO_PREFIX = 'Yaori-autobackup-';
/**
 * v0.8.19.202: every backup says which installation it is a copy of (this file in its top folder: { from }). The schedule
 * removes only its own installation's old backups; two installations that back up into one folder used to remove each other's.
 * v0.8.19.222 (static analysis of 0.8.19.221, 03 and 04): the file is written after the last file is copied, so it also says the
 * copy is whole; a backup without it, or whose file cannot be read (a copy cut off by a power cut, another installation's), is
 * neither counted among this installation's nor removed. Before, a copy cut off counted as one of the backups kept (and a whole
 * one was removed for it), and a backup whose file could not be read was taken for this installation's and could be removed.
 */
const ORIGIN_FILE = '.akanechat-backup-origin.json';
const LEFT_OUT = new Set(['node_modules', '.git', ORIGIN_FILE]); // never copied (a restored copy's ORIGIN_FILE is not this backup's)
/** T73: the prompts llama-server put aside for the speech AI (servers/local/setup/speech-llm-server.js PROMPT_CACHE): a copy made again by reading (R10), never copied. */
const PROMPT_CACHE = 'servers/local/speech-llm/prompt-cache';
const PAGE_WAIT_MS = 30_000; // at once: the Settings tab moves to the screen before Heaven's Door stops
const LINGER_MS = 10 * 60_000; // the screen's server after the end, when no screen has seen it

class BackupFailure extends Error {
    constructor(code, detail, extra = {}) { super(detail); this.code = code; this.extra = extra; }
}

function statusPath(baseDir) { return path.join(baseDir, 'data', 'backup-latest.json'); }
function writeStatus(baseDir, status) {
    launcher.writeJsonWhole(statusPath(baseDir), status); // T287 (R13): the Launcher's one way of writing a JSON file whole
}
function writeLog(baseDir, lines) {
    const dir = path.join(baseDir, 'data', 'log');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'backup-latest.log'), `${lines.join('\n')}\n`, 'utf8');
}
function pad(value) { return String(value).padStart(2, '0'); }
/** YYYYMMDD-HHmmss in the PC's time. */
function stamp(date) {
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}
/**
 * v0.8.19.202: the places themselves are compared (a link or junction from outside into the Yaori folder is inside it),
 * and only a path that climbs out ("..", "../x") is outside: a folder of the product named "..backups" is inside. A backup
 * folder taken for outside while it was inside put every earlier backup into the next one.
 */
function realPlace(target) {
    const resolved = path.resolve(target);
    try { return fs.realpathSync(resolved); } catch { return resolved; }
}
/** A relative path that leaves its starting folder ("..", "../x", or another drive's full path). */
function climbsOut(relative) { return relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative); }
function isInside(parent, child) {
    const relative = path.relative(realPlace(parent), realPlace(child));
    return relative === '' || !climbsOut(relative);
}
/** v0.8.20.16 (R10): Akane Chat's settings through the one entry (no such file is an error too). */
function chatSettings(config) { return storedFile.requiredStoredObject(path.join(config.paths.akaneChat, 'config', 'settings.json')); }
/**
 * v0.8.22.3 (R10) the settings as the backup reads them: the three parts of `backup` this program uses, each there and of its
 * type (v0.8.22.10: as Akane Chat, whose file it is, reads them; an absent part was taken as the value the product ships with).
 */
const settingsWithBackup = storedFile.storedShape({ backup: { folder: 'string', keep: (value, where) => (Number.isInteger(value) && value >= 1 ? null : storedFile.storedProblem(where, 'not a whole number of 1 or more')), includeLocalDownloads: 'boolean' } });
/** The `backup` of Akane Chat's settings, its shape checked. Settings that are not there are an error, as for `chatSettings`. */
function storedBackup(config) {
    const file = path.join(config.paths.akaneChat, 'config', 'settings.json');
    const settings = storedFile.storedJson(file, settingsWithBackup);
    if (settings === null) throw new storedFile.StoredDataError(file, 'no such file');
    return settings.backup;
}

/** The backup settings of Akane Chat, the folder checked: set, a full path, outside the Yaori folder, there. */
function backupSettings(config, installRoot) {
    const backup = storedBackup(config);
    const folder = backup.folder.trim(); // "": not set
    if (!folder) throw new BackupFailure('noFolder', 'No backup folder is set (the Settings page, Backup).');
    if (!path.isAbsolute(folder)) throw new BackupFailure('folderRelative', `The backup folder must be a full path: ${folder}`, { path: folder });
    if (isInside(installRoot, folder)) throw new BackupFailure('folderInside', `The backup folder must be outside the Yaori folder: ${folder}`, { path: folder });
    let stat = null;
    try { stat = fs.statSync(folder); } catch { /* reported below */ }
    if (!stat || !stat.isDirectory()) throw new BackupFailure('folderMissing', `The backup folder was not found (a drive not connected?): ${folder}`, { path: folder });
    return { folder, keep: backup.keep, skipped: skippedDownloads(backup) };
}

/** What is copied: true for a path below the install root that the backup takes. */
function takes(installRoot, source) {
    const name = path.basename(source);
    if (LEFT_OUT.has(name) || name.startsWith('.yaori-deploy-')) return false;
    const relative = path.relative(installRoot, source).split(path.sep).join('/');
    if (launcher.runsOnlyNow(relative)) return false; // T296: gone at any moment while it copies, and nothing a restored copy may have
    return !(relative === 'launcher/data/log' || relative.startsWith('launcher/data/backup-latest.json') || relative === PROMPT_CACHE);
}

/** v0.8.19.117: the folders (relative, "/") a backup leaves out: the local servers' downloads unless they are chosen. */
function skippedDownloads(backup) { return new Set(backup.includeLocalDownloads === true ? [] : LOCAL_DOWNLOADS); }
/** v0.8.19.117: the log's line of what was left out. */
function leftOutLine(skipped) { return skipped.size ? `LEFT OUT (downloaded by the local servers' setups): ${[...skipped].join(', ')}` : "INCLUDED the local servers' downloads"; }
/** v0.8.19.117: what the copy takes (takes), less the folders left out (`skipped`, none when absent). */
function takesWith(installRoot, source, skipped) {
    return takes(installRoot, source) && !(skipped && skipped.has(path.relative(installRoot, source).split(path.sep).join('/')));
}

/** Every directory, file and link the copy takes, with the bytes of the files (v0.8.19.117: `skipped`, the folders left out). */
async function listInstall(installRoot, skipped) {
    const entries = [];
    let bytes = 0;
    const walk = async (dir) => {
        for (const item of await fsp.readdir(dir, { withFileTypes: true })) {
            const source = path.join(dir, item.name);
            if (!takesWith(installRoot, source, skipped)) continue;
            const relative = path.relative(installRoot, source);
            if (item.isSymbolicLink()) { entries.push({ type: 'link', relative }); continue; }
            if (item.isDirectory()) { entries.push({ type: 'dir', relative }); await walk(source); continue; }
            if (!item.isFile()) continue;
            const stat = await fsp.stat(source);
            entries.push({ type: 'file', relative, size: stat.size, mode: stat.mode, mtime: stat.mtime });
            bytes += stat.size;
        }
    };
    await walk(installRoot);
    return { entries, bytes, files: entries.filter((entry) => entry.type === 'file').length };
}

/** Free bytes of the folder's drive (null: the system does not say). */
function freeBytes(folder) {
    try { const stat = fs.statfsSync(folder); return Number(stat.bavail) * Number(stat.bsize); } catch { return null; }
}
function checkSpace(folder, needed) {
    const free = freeBytes(folder);
    if (free !== null && needed > free) throw new BackupFailure('noSpace', `Not enough free space in the backup folder's drive: ${needed} bytes needed, ${free} free.`, { path: folder, needed, free });
}

/** The system errors of the copy that the screen names by their code alone: the kind and what is said of the path. */
const COPY_FAILURE_OF_CODE = {
    ENOSPC: ['noSpace', (where) => `The backup folder's drive became full: ${where}`],
    EDQUOT: ['noSpace', (where) => `The backup folder's drive became full: ${where}`],
    EACCES: ['noPermission', (where) => `No permission to read or write: ${where}`],
    EPERM: ['noPermission', (where) => `No permission to read or write: ${where}`],
    EBUSY: ['busy', (where) => `A file is in use by another program: ${where}`],
    ETXTBSY: ['busy', (where) => `A file is in use by another program: ${where}`],
    ENAMETOOLONG: ['pathTooLong', (where) => `A path is too long for the backup folder: ${where}`],
    EIO: ['ioError', (where) => `The drive could not read or write: ${where}`],
};
/** A system error of the copy as the screen names it. */
function copyFailure(error, where, folder) {
    const code = error && error.code;
    if (typeof code === 'string' && Object.hasOwn(COPY_FAILURE_OF_CODE, code)) {
        const [kind, said] = COPY_FAILURE_OF_CODE[code];
        return new BackupFailure(kind, said(where), kind === 'noSpace' ? { path: where, free: freeBytes(folder) } : { path: where });
    }
    if (code === 'ENOENT' && !fs.existsSync(folder)) return new BackupFailure('folderMissing', `The backup folder disappeared while copying (a drive disconnected?): ${folder}`, { path: folder });
    return new BackupFailure('other', `${code ? `${code}: ` : ''}${error instanceof Error ? error.message : String(error)}`, { path: where });
}

async function copyFile(source, target, entry, onBytes) {
    const counter = new Transform({ transform(chunk, _encoding, done) { onBytes(chunk.length); done(null, chunk); } });
    await pipeline(fs.createReadStream(source), counter, fs.createWriteStream(target, { mode: entry.mode }));
    await fsp.chmod(target, entry.mode & 0o7777);
    await fsp.utimes(target, entry.mtime, entry.mtime);
}
async function copyEntry(installRoot, target, entry, progress) {
    const source = path.join(installRoot, entry.relative);
    const destination = path.join(target, entry.relative);
    progress.current = entry.relative;
    if (entry.type === 'dir') { await fsp.mkdir(destination, { recursive: true }); return; }
    if (entry.type === 'link') { await fsp.symlink(await fsp.readlink(source), destination); return; }
    await copyFile(source, destination, entry, (count) => { progress.bytes += count; });
    progress.files += 1;
}

/**
 * 3. The copy, file by file (progress: { bytes, files, current } as it goes); its folder. A copy that stops is removed, and
 * the cause thrown as a BackupFailure.
 */
async function copyInstall(installRoot, folder, now, options) {
    const target = path.join(folder, backupName(now, options));
    if (fs.existsSync(target)) throw new BackupFailure('exists', `The backup folder already exists: ${target}`, { path: target });
    return copyInto(installRoot, folder, target, options);
}
function backupName(now, options) { return `${options && options.scheduled ? AUTO_PREFIX : 'Yaori-backup-'}${stamp(now)}`; }
async function copyInto(installRoot, folder, target, options = {}) {
    const list = options.list || await listInstall(installRoot, options.skipped);
    const progress = options.progress || {};
    Object.assign(progress, { bytes: 0, files: 0, totalBytes: list.bytes, totalFiles: list.files, current: '' });
    checkSpace(folder, list.bytes);
    await makeBackupFolder(target, folder);
    try {
        for (const entry of list.entries) {
            try { await copyEntry(installRoot, target, entry, progress); }
            catch (error) { throw copyFailure(error, path.join(installRoot, entry.relative), folder); }
        }
        await fsp.writeFile(path.join(target, ORIGIN_FILE), `${JSON.stringify({ from: realPlace(installRoot) })}\n`, 'utf8');
    } catch (error) {
        progress.removedPartial = removeQuietly(target);
        throw error instanceof BackupFailure ? error : copyFailure(error, target, folder);
    }
    progress.current = '';
    return target;
}
/** v0.8.19.202: whether the backup is a whole copy of this installation (its ORIGIN_FILE says so; v0.8.19.222: nothing else is). */
function ownBackup(backup, installRoot, logLines) {
    if (!installRoot) return true;
    // v0.8.20.16: through the one entry. A folder without the record, or with one that cannot be read, is no installation's
    // (v0.8.19.222): it is neither counted nor removed. The record that cannot be read is now said in the log, with its name.
    let origin;
    try { origin = storedFile.storedJson(path.join(backup, ORIGIN_FILE), storedFile.storedObject); }
    catch (error) { logLines.push(`WARN ${error.message} (the folder is left as it is)`); return false; } // the entry throws a StoredDataError
    return origin !== null && origin.from === realPlace(installRoot);
}
/**
 * v0.8.19.202: the backup's folder, made before anything that removes it can run. A folder that another backup made in the
 * meantime (the same second's name) is that backup's: this one stops and leaves it whole. It used to be removed.
 */
async function makeBackupFolder(target, folder) {
    try { await fsp.mkdir(target); }
    catch (error) {
        if (error && error.code === 'EEXIST') throw new BackupFailure('exists', `The backup folder already exists: ${target}`, { path: target });
        throw copyFailure(error, target, folder);
    }
}
function removeQuietly(target) {
    try { fs.rmSync(target, { recursive: true, force: true }); return true; } catch { return false; }
}

/** 4. The scheduled backups beyond `keep`, oldest first (their names sort by time); the names removed. */
function pruneScheduled(folder, keep, logLines = [], installRoot) {
    const pattern = new RegExp(`^${AUTO_PREFIX}\\d{8}-\\d{6}$`, 'u');
    const names = fs.readdirSync(folder, { withFileTypes: true }).filter((item) => item.isDirectory() && pattern.test(item.name)).map((item) => item.name)
        .filter((name) => ownBackup(path.join(folder, name), installRoot, logLines)).sort();
    const removed = [];
    for (const name of names.slice(0, Math.max(0, names.length - keep))) {
        if (removeQuietly(path.join(folder, name)) && !fs.existsSync(path.join(folder, name))) { removed.push(name); logLines.push(`REMOVED ${name}`); }
        else logLines.push(`WARN could not remove the old backup ${name}`);
    }
    return removed;
}

/**
 * 2. D4C, Heaven's Door and the Characters together, then Akane Chat; what ran (kinds) goes into `ran`; throws when one did not stop.
 * v0.8.19.137 (SA19136-02): `ran` is filled before anything stops, so that when a stop fails half way (D4C stopped, a Character
 * not) the restart still starts what was stopped, and says when it could not. Both callers pass every argument.
 */
async function stopForBackup(config, logLines, options, ran) {
    const plan = launcher.buildShutdownPlan(config);
    for (const warning of plan.warnings) logLines.push(`WARN ${warning}`);
    if (plan.errors.length) throw new BackupFailure('notStopped', `could not plan the stop: ${plan.errors.join('; ')}`);
    const wanted = [...EARLY_STAGES, LATE_STAGE];
    const stages = plan.stages.filter((stage) => wanted.includes(stage.name)), items = stages.flatMap((stage) => stage.items);
    await launcher.startsOnTheirWay({ items }, config, options, logLines); // T296: what was just started holds its lock before it is looked for (one that never does is in the log)
    if (options.stillWanted?.() === false) throw new BackupFailure('other', 'Everything was stopped before the backup had begun to copy; nothing was copied.');
    const captured = launcher.captureShutdownTargets({ ...plan, items, stages }, options);
    for (const note of captured.notes) logLines.push(note);
    if (captured.errors.length) throw new BackupFailure('notStopped', `could not check what runs: ${captured.errors.join('; ')}`);
    captured.items.filter((item) => item.pid).forEach((item) => ran.add(item.kind));
    const stopPhase = async (names) => {
        const phase = captured.stages.filter((stage) => names.includes(stage.name));
        const results = await Promise.all(phase.map((stage) => launcher.shutdownStage(stage, config, logLines, options)));
        const failed = phase.filter((_stage, index) => !results[index].ok).map((stage) => stage.label);
        if (failed.length) throw new BackupFailure('notStopped', `${failed.join(', ')} did not stop`, { which: failed.join(', ') });
    };
    await stopPhase(EARLY_STAGES);
    await stopPhase([LATE_STAGE]);
    return ran;
}

/** The item that starts a screen that start-all does not start (Heaven's Door, D4C: Akane Chat starts them when asked); T313: Heaven's Door is given the LAN addresses (launcher.js lanScreenItem). */
function screenItem(kind, label, cwd, config, platform) {
    const entrypoint = launcher.launchEntrypoint(config.entrypoint, platform);
    return { kind, name: label, cwd, entrypoint, available: fs.existsSync(path.join(cwd, entrypoint)) };
}
/** 5. Akane Chat and the Characters as start-all starts them, then Heaven's Door and D4C when they ran; what failed. */
function startAgain(config, logLines, options = {}, ran = new Set()) {
    const lanHosts = launcher.lanHostsServed(config, options.baseDir || __dirname); // T313: as start-all gives them (R10: Akane Chat's settings unreadable: nothing started)
    return itemsToStart(config, options.platform || process.platform, ran, lanHosts).filter((item) => !startItem(item, config, logLines, options)).map((item) => item.name);
}
function restartable(entry) { return RESTARTED_KINDS.includes(entry.kind) && entry.available !== false; }
function itemsToStart(config, platform, ran, lanHosts) {
    const items = launcher.buildLaunchPlan(config, platform, lanHosts).items.filter(restartable);
    if (ran.has('heavensDoor') && !items.some((item) => item.kind === 'heavensDoor')) items.push(launcher.lanScreenItem(screenItem('heavensDoor', "Heaven's Door", config.paths.heavensDoor, config, platform), lanHosts));
    if (ran.has('d4c')) items.push(screenItem('d4c', 'D4C', config.paths.d4c, config, platform));
    return items;
}
/** One item started (or found running); false when it could not be started. */
function startItem(item, config, logLines, options) {
    try {
        if (launcher.lockHolder(item, options)) { logLines.push(`RUNNING ${item.kind} ${item.name} (not started again)`); return true; }
        const child = (options.launchItemFn || launcher.launchItem)(item, { ...options, consoleWindows: config.consoleWindows });
        logLines.push(`START ${item.kind} ${item.name} pid=${String(child.pid ?? '')}`);
        return true;
    } catch (error) {
        logLines.push(`ERROR ${item.kind} ${item.name}: ${error instanceof Error ? error.message : String(error)}`);
        return false;
    }
}

/** The page's language and mode: Akane Chat's choice (Auto: the language the browser gave it last). */
function pageLook(config) {
    // v0.8.20.16: read once, when the backup begins (as the update's page does; it was read at every question of the page). Settings
    // that are not there or cannot be read fail the backup itself, with the file's name (backupSettings): this page is what shows
    // that failure, so it is shown in English, in the system's mode.
    try {
        const ui = chatSettings(config).ui; // settings without it are not read by Akane Chat either: the page is shown as when they cannot be read
        return { ...pageLanguage(ui, path.join(PAGE_DIR, 'i18n'), path.join(config.paths.heavensDoor, 'public', 'i18n', 'locales.json')), theme: pageTheme(ui.theme) }; // T274: one of the page's languages
    } catch { return { locale: 'en', theme: pageTheme() }; }
}
function settingsUrl(config) {
    try { return `http://127.0.0.1:${launcher.servicePort(config.paths.heavensDoor, 'heavensDoor', "Heaven's Door")}/settings/`; } catch { return null; }
}

/** 0. The screen: its files and the shared theme files of Heaven's Door (the state and the mode: status-page.js). */
function pageFile(pathname, config) {
    if (pathname === '/' || pathname === '/index.html') return path.join(PAGE_DIR, 'index.html');
    if (['/ui-theme.css', '/ui-theme.js', '/i18n-core.js'].includes(pathname)) return path.join(config.paths.heavensDoor, 'public', pathname.slice(1));
    if (pathname === '/screen-language.js') return path.join(__dirname, 'public', 'screen-language.js'); // T274: the language with Auto
    const match = /^\/((?:i18n\/)?[a-z0-9-]+\.(?:js|css|json))$/iu.exec(pathname);
    return match ? path.join(PAGE_DIR, match[1]) : null;
}
function pageBody(pathname, config) {
    const file = pageFile(pathname, config);
    try { return file ? fs.readFileSync(file) : null; } catch { return null; }
}
function servePage(state, config, options) {
    if (options.noPage) return Promise.resolve(null);
    return serveStatusPage(state, (pathname) => pageBody(pathname, config));
}
function openBrowser(url, platform = process.platform) {
    try {
        const child = platform === 'win32'
            ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `start "" "${url}"`], { detached: true, stdio: 'ignore', windowsHide: true })
            : (process.env.DISPLAY || process.env.WAYLAND_DISPLAY || platform === 'darwin') ? spawn(platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }) : null;
        if (child) { child.on('error', () => {}); child.unref(); return true; }
    } catch { /* the screen is also reachable from Settings */ }
    return false;
}
function sleep(ms) { return new Promise((resolve) => { setTimeout(resolve, ms); }); }
async function waitFor(test, ms, step = 200) {
    for (const until = Date.now() + ms; Date.now() < until && !test();) await sleep(step);
}

function failureOf(error) {
    if (error instanceof BackupFailure) return { code: error.code, detail: error.message, ...error.extra };
    return { code: 'other', detail: error instanceof Error ? error.message : String(error) };
}

async function backUp(state, config, installRoot, logLines, options) {
    const { status, progress } = state;
    status.stage = 'preparing';
    const settings = backupSettings(config, installRoot);
    status.folder = settings.folder;
    const before = await listInstall(installRoot, settings.skipped); // before anything stops: a folder that cannot take it stops nothing
    logLines.push(leftOutLine(settings.skipped));
    Object.assign(progress, { totalBytes: before.bytes, totalFiles: before.files });
    checkSpace(settings.folder, before.bytes);
    status.stage = 'stopping';
    state.hold = await launcher.heldForBackup(options.baseDir || __dirname, config, options); // T296
    await stopForBackup(config, logLines, options, state.ran); // v0.8.19.137: state.ran filled even when a stop fails
    status.stage = 'copying';
    status.copy = await copyInstall(installRoot, settings.folder, options.now || new Date(), { scheduled: status.scheduled, progress, skipped: settings.skipped });
    logLines.push(`COPIED ${status.copy} bytes=${progress.bytes} files=${progress.files}`);
    if (status.scheduled) { status.stage = 'pruning'; status.removedOld = pruneScheduled(settings.folder, settings.keep, logLines, installRoot); }
}

/** What the screen shows (public/backup/page.js): not its own address, nor the folder before the copy names it. */
const SHOWN = ['state', 'stage', 'startedAt', 'finishedAt', 'copy', 'removedOld', 'error', 'restarted', 'restartFailed', 'settingsUrl'];
function backupRun(options) {
    const baseDir = options.baseDir || __dirname;
    const config = launcher.loadConfig(baseDir, options.configPath || null);
    const now = options.now || new Date();
    const scheduled = options.scheduled ?? process.env.YAORI_BACKUP_SCHEDULED === '1';
    const logLines = [`[${now.toISOString()}] Yaori Launcher v${launcher.VERSION} backup${scheduled ? ' (scheduled)' : ''}`];
    const progress = { bytes: 0, files: 0, totalBytes: 0, totalFiles: 0, current: '' };
    const status = { state: 'running', stage: 'starting-page', scheduled, startedAt: now.toISOString(), settingsUrl: settingsUrl(config) };
    const look = pageLook(config);
    const state = { status, progress, look, ran: new Set(), seen: false, seenEnd: false, view: () => ({ ...shownFields(status, SHOWN), progress: { ...progress }, look }) };
    return { baseDir, installRoot: path.resolve(baseDir, '..'), config, logLines, state };
}
/** 0. The screen: served, its address recorded, opened (schedule) or waited for (at once: the Settings tab moves to it). */
async function openScreen(run, options) {
    const { status } = run.state;
    const server = await servePage(run.state, run.config, options);
    if (server) status.url = `http://127.0.0.1:${server.address().port}/`;
    writeStatus(run.baseDir, status);
    const opened = Boolean(status.url && status.scheduled && !options.noBrowser && openBrowser(status.url, options.platform));
    if (status.url && !status.scheduled && !options.noWaitForPage) await waitFor(() => run.state.seen, PAGE_WAIT_MS);
    return { server, opened };
}
/** The screen keeps answering until it has seen the end (when one was opened or has asked). */
async function closeScreen(screen, state, options) {
    if (!screen.server) return;
    if (screen.opened || state.seen) { await waitFor(() => state.seenEnd, options.lingerMs ?? LINGER_MS, 500); await sleep(1500); }
    screen.server.close();
}
function recordFailure(run, error) {
    const { status, progress } = run.state;
    status.state = 'failed';
    status.error = failureOf(error);
    if (progress.removedPartial !== undefined) status.error.removedPartial = progress.removedPartial;
    run.logLines.push(`ERROR ${status.error.code}: ${status.error.detail}`);
}
/**
 * v0.8.20.16 (R10): what could not be started again. When the start cannot be planned (Akane Chat's registration of the Characters
 * cannot be read) nothing is started: the error is in the log and Akane Chat is named as not started (the backup itself is done).
 */
function restartFailures(run, given) {
    const { stillWanted, hold } = run.state;
    const options = { ...given, stillWanted }; // T296: asked right before each start
    if (!hold) return []; // it ended before it stopped anything (its folder is gone, say): it has nothing to start again, and an update may be changing the programs
    if (!run.state.ran.size && !stillWanted()) { hold.end(); return []; } // the same: everything was stopped before
    try { return startAgain(run.config, run.logLines, options, run.state.ran); }
    catch (error) {
        run.logLines.push(`ERROR restart: ${error instanceof Error ? error.message : String(error)}`);
        return ['Akane Chat'];
    } finally { hold.end(); }
}
/** 5. Started again, then the record and the log written. */
function restartAndRecord(run, options) {
    const { status, progress } = run.state;
    status.stage = 'restarting';
    status.restartFailed = restartFailures(run, options);
    status.restarted = status.restartFailed.length === 0;
    status.stage = 'finished';
    status.finishedAt = new Date().toISOString();
    status.progress = { ...progress, current: '' };
    writeStatus(run.baseDir, status);
    writeLog(run.baseDir, run.logLines);
}

async function runBackup(options = {}) {
    const run = backupRun(options);
    // T296: a stop of everything (stop-all, the menu's; not an update's, which starts Yaori again itself) that runs now or is asked from here on means that the backup starts nothing again
    run.state.stillWanted = await launcher.wantedFromNow(run.baseDir, options);
    const screen = await openScreen(run, options);
    try {
        await backUp(run.state, run.config, run.installRoot, run.logLines, { ...options, stillWanted: run.state.stillWanted });
        run.state.status.state = 'done';
    } catch (error) {
        recordFailure(run, error);
    }
    restartAndRecord(run, options);
    await closeScreen(screen, run.state, options);
    return run.state.status;
}

if (require.main === module) {
    runBackup().then((status) => { process.exitCode = status.state === 'done' && status.restarted ? 0 : 1; })
        .catch((error) => { console.error(error instanceof Error ? error.stack || error.message : String(error)); process.exitCode = 2; });
}

module.exports = { LOCAL_DOWNLOADS, skippedDownloads, takesWith, backupSettings, listInstall, copyInstall, pruneScheduled, stopForBackup, startAgain, stamp, statusPath, copyFailure, takes, AUTO_PREFIX };
