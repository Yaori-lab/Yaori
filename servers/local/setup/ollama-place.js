'use strict';
// v0.8.19.168 (Yaori is portable: nothing of it may fill the system drive): where Ollama's program and its models are.
// Both are inside the product, in servers/local/ollama/: the program (Windows: the installer's /DIR, winget's --location) in
// program/, the models (OLLAMA_MODELS, given to every Ollama this setup starts and kept for the Ollama app) in models/.
// Until 0.8.19.167 Ollama kept its models in the user's folder (~/.ollama/models) on the system drive, and its program in
// %LOCALAPPDATA%\Programs\Ollama. Models found there are moved into the product (moveHomeModels; a download that stopped
// half way, a "-partial" file, is deleted), by the setups after they stopped Ollama and by the update after Yaori stopped.

const fs = require('fs');
const path = require('path');
const storedFile = require('./stored-file.cjs');

const OLLAMA_FOLDER = 'ollama';
/** The models' folder as launch.json names it (`${local}` is servers/local of this deployment). */
const LAUNCH_MODELS = '${local}/' + OLLAMA_FOLDER + '/models';
function ollamaProgramDir(localDir) { return path.join(localDir, OLLAMA_FOLDER, 'program'); }
function ollamaModelsDir(localDir) { return path.join(localDir, OLLAMA_FOLDER, 'models'); }

/** Where an Ollama without OLLAMA_MODELS keeps its models: the user's folder. Null when it cannot be told. */
function homeModelsDir(env = process.env, platform = process.platform) {
    const home = platform === 'win32' ? env.USERPROFILE : env.HOME;
    return home ? path.join(home, '.ollama', 'models') : null;
}

/** What a folder holds; nothing when it is not there (ENOENT). Any other failure throws. */
function entriesOf(dir) {
    try { return fs.readdirSync(dir, { withFileTypes: true }); } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

/**
 * The files of a folder, each with its path from the folder ('blobs/sha256-…', 'manifests/…'). A folder that is not there
 * has none. v0.8.19.174: a folder that cannot be listed throws (until 0.8.19.173 it counted as empty, and a place that
 * could not be read was taken for an empty one and replaced).
 */
function filesUnder(dir, prefix = '') {
    return entriesOf(path.join(dir, prefix)).flatMap((entry) => {
        const rel = prefix ? path.join(prefix, entry.name) : entry.name;
        return entry.isDirectory() ? filesUnder(dir, rel) : [rel];
    });
}

/** v0.8.19.174: whether two files hold the same bytes (read side by side, a megabyte at a time). */
function sameContent(one, other) {
    if (fs.statSync(one).size !== fs.statSync(other).size) return false;
    // v0.8.19.185 (a memory review): the first file is closed even when the second cannot be opened
    const a = fs.openSync(one, 'r');
    try {
        const b = fs.openSync(other, 'r');
        try {
            const left = Buffer.allocUnsafe(1 << 20), right = Buffer.allocUnsafe(1 << 20);
            for (;;) {
                const read = fs.readSync(a, left, 0, left.length, null);
                if (fs.readSync(b, right, 0, right.length, null) !== read) return false;
                if (read === 0) return true;
                if (left.compare(right, 0, read, 0, read) !== 0) return false;
            }
        } finally { fs.closeSync(b); }
    } finally { fs.closeSync(a); }
}

/** The name a file has while it is being copied (renamed to its own name once whole: a copy cut short leaves no half file under the real name). */
const COPYING = '.yaori-copying';

/**
 * The files copied; throws when one cannot be (nothing is deleted then). Answers the files that were NOT copied because
 * the place already holds a file of that name with other content (v0.8.19.174: both are kept and the file is not moved;
 * until 0.8.19.173 a file of the same size counted as copied, whatever it held, and the original was deleted). A file
 * already there with the same bytes is kept.
 */
function copyFiles(from, to, files) {
    const conflicts = [];
    for (const rel of files) {
        const source = path.join(from, rel), target = path.join(to, rel);
        if (fs.existsSync(target)) { if (!sameContent(source, target)) conflicts.push(rel); continue; }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(source, target + COPYING);
        storedFile.placeWrittenSync(target + COPYING, target);
    }
    return conflicts;
}

/**
 * The models of the user's folder into the product's. A "-partial" file (a download that stopped) is deleted. To an empty
 * place on the same drive the folder is renamed at once; otherwise every file is copied first and only then are the originals
 * deleted (a copy that fails leaves the user's folder whole: Ollama keeps finding its models there). Answers what was done;
 * v0.8.19.174: a file the product already holds with other content stays where it is, in both folders, is named in the log
 * and in `conflicts`, and is not counted as moved.
 */
function moveHomeModels(from, to, { log = () => {} } = {}) {
    const none = { moved: 0, deleted: 0, bytes: 0 };
    if (!from || path.resolve(from) === path.resolve(to) || !fs.existsSync(from)) return none;
    const partial = filesUnder(from).filter((rel) => /-partial(?:-\d+)?$/u.test(rel));
    for (const rel of partial) fs.rmSync(path.join(from, rel), { force: true });
    const files = filesUnder(from);
    const sizes = new Map(files.map((rel) => [rel, fs.statSync(path.join(from, rel)).size]));
    const conflicts = files.length && !renamedWhole(from, to) ? copyFiles(from, to, files) : [];
    const moved = files.filter((rel) => !conflicts.includes(rel));
    // after a rename the folder itself went; after a copy the originals of what was copied are deleted
    for (const rel of moved) { try { fs.rmSync(path.join(from, rel), { force: true }); } catch { /* left: the copy is in the product */ } }
    const done = { moved: moved.length, deleted: partial.length, bytes: moved.reduce((sum, rel) => sum + sizes.get(rel), 0) };
    logMove(log, from, to, done, conflicts);
    return conflicts.length ? { ...done, conflicts } : done;
}

/** The log's lines of a move: what was moved and deleted, and each file left in both folders. */
function logMove(log, from, to, done, conflicts) {
    if (done.moved || done.deleted) log('Ollama\'s models: ' + done.moved + ' file(s) (' + (done.bytes / 1e9).toFixed(1) + ' GB) moved from ' + from + ' to ' + to + (done.deleted ? ', ' + done.deleted + ' unfinished download(s) deleted' : ''));
    for (const rel of conflicts) log('Ollama\'s models: NOT moved, ' + path.join(to, rel) + ' is there already with other content; ' + path.join(from, rel) + ' is kept too');
}

/** Why a folder is copied instead of renamed: another drive, or the place is not empty after all. */
const NOT_RENAMED = new Set(['EXDEV', 'ENOTEMPTY', 'EEXIST']);

/** v0.8.19.174: a folder with no file in it removed, folder by folder (never a file: one that appeared meanwhile makes this throw ENOTEMPTY). */
function removeEmptyFolders(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of entriesOf(dir)) if (entry.isDirectory()) removeEmptyFolders(path.join(dir, entry.name));
    fs.rmdirSync(dir);
}

/**
 * The whole folder renamed into an empty place on the same drive; false when it cannot be (another drive, files there).
 * v0.8.19.174: the empty place is removed without touching a file (until 0.8.19.173 it was deleted with everything in it).
 */
function renamedWhole(from, to) {
    if (filesUnder(to).length) return false;
    try {
        fs.mkdirSync(path.dirname(to), { recursive: true });
        removeEmptyFolders(to);
        fs.renameSync(from, to);
        return true;
    } catch (error) {
        if (NOT_RENAMED.has(error.code)) return false;
        throw error;
    }
}

module.exports = { OLLAMA_FOLDER, LAUNCH_MODELS, ollamaProgramDir, ollamaModelsDir, homeModelsDir, filesUnder, moveHomeModels };
