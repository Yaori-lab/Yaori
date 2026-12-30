'use strict';
// The updates of what Yaori's setups put on this PC (the window "Add local AI models", "On this PC", [Check for updates]: when
// something misbehaves, whether a newer one is out). Nothing is looked up or changed before the button is pressed.
//   checkUpdates: each thing with its version now and the latest one (looked up then): llama.cpp and stable-diffusion.cpp (the
//     release a server runs from and GitHub's latest), the models taken from Hugging Face (the files on the disk and the published
//     ones), the Ollama models Yaori put there (their files and the registry's), SearXNG's Docker image (the one here and the
//     registry's), the Python package of BGE-M3 sparse (the one in its environment and PyPI's), and Ollama itself (it updates itself).
//   An update is a run of the window's setups (ui-backend.js run) with the choices each part was set up with (setup-state.js), which
//     fetch what changed and start the servers again with it; `update` in the run's choices names what is updated, and updatedRun
//     keeps what it replaces until it works: a changed model file stays beside as "<file>.previous" until its part's run ended well
//     (else it is put back and its server started again), a program's folder in use stays (the setups install the new release
//     beside it; a part that failed is switched back to it), and once the new one works the one before stays as the previous
//     version (one only: versionStates of installed.js) and older ones are removed. SearXNG and BGE-M3 go back by their setups
//     (--pull, --upgrade).
//   rollBack: a program switched back to its previous version (launch.json and the image server's settings), its servers started
//     again and checked; one that does not answer is switched forward again.
// Plain JavaScript, English text only.
const fs = require('node:fs');
const path = require('node:path');
const { launchTools, runOutput } = require('./local-server-setup.js');
const installed = require('./installed.js');
const setupState = require('./setup-state.js');
const diskSpace = require('./disk-space.js');
const qwenEmbedding = require('./setup-qwen-embedding.js'); // serverUrl: the one rule of OLLAMA_HOST
const ollamaBlobs = require('./ollama-blobs.js');
const llamaCpp = require('./llama-cpp-release.js');
const sdRelease = require('./sd-release.js');
const catalog = require('./model-catalog.js');
const { fetchJson } = require('./downloads.js');
const speechServer = require('./speech-llm-server.js');
const llm = require('./setup-local-llm.js');
const vl = require('./setup-qwen-vl-embedding.js');
const judge = require('./setup-decision-judge.js');
const sparse = require('./setup-bge-m3-sparse.js');
const searxng = require('./setup-searxng.js');
const image = require('./setup-local-image.js');
const imageServer = require('./image-server.js');

/** The part of the window (setup-state.js PARTS) each start-all entry serves. */
const PART_OF_LAUNCH = Object.freeze({ [speechServer.LAUNCH_KEY]: 'llm', [llm.LAUNCH_KEY]: 'llm', [judge.LAUNCH_KEY]: 'judge', [vl.LAUNCH_KEY]: 'vision', [image.LAUNCH_KEY]: 'image', [sparse.LAUNCH_KEY]: 'sparse', [searxng.LAUNCH_KEY]: 'search' });
/** The start-all entry of each part whose models are files (the server started again when a model goes back). */
const LAUNCH_OF_KIND = Object.freeze({ speech: speechServer.LAUNCH_KEY, vl: vl.LAUNCH_KEY, judge: judge.LAUNCH_KEY, image: image.LAUNCH_KEY });
const PART_OF_KIND = Object.freeze({ speech: 'llm', vl: 'vision', judge: 'judge', image: 'image', sparse: 'sparse', search: 'search' });
const PYPI = 'https://pypi.org/pypi/FlagEmbedding/json';
const KEPT = '.previous';

/** One row of the check: what it is, its parts (the window's), its version now and the latest, and its state. */
function rowOf(id, kind, fields) {
    return { id, kind, name: '', parts: [], now: null, nowAt: null, latest: null, state: 'current', bytes: 0, choices: {}, error: null, ...fields };
}
/** A row whose look-up failed: said with its reason, nothing to update. */
async function looked(id, kind, fields, look) {
    try { return await look(); } catch (error) { return rowOf(id, kind, { ...fields, state: 'unknown', error: error.message, errorKey: error.key || null }); }
}
/** A look-up that cannot be made, with the window's words of why (`key`). */
const lookError = (key, message) => Object.assign(new Error(message), { key });

/** The start-all keys of the servers that run from a program folder (launch.json's entries, the image server's content filter and program; installed.js programsInUse). */
function keysUsing(folder, context, localDir) {
    const runs = (servers, config) => installed.programsInUse(localDir, servers, config)(folder);
    const keys = Object.entries(context.servers).filter(([key, entry]) => runs({ [key]: entry }, null)).map(([key]) => key);
    if (context.config && runs({}, context.config)) keys.push(image.LAUNCH_KEY);
    return [...new Set(keys)];
}
/** The window's parts whose servers run from a program folder. */
function partsUsing(folder, context, localDir) {
    return [...new Set(keysUsing(folder, context, localDir).map((key) => (key === image.LAUNCH_KEY ? 'image' : PART_OF_LAUNCH[key])).filter(Boolean))];
}
/** llama.cpp's and stable-diffusion.cpp's folders in use, each with GitHub's latest release (one look-up per program). */
async function programRows(list, context, deps) {
    const latest = { llama: () => llamaCpp.latestRelease({ fetchImpl: deps.fetchImpl }), sd: () => sdRelease.latestRelease({ fetchImpl: deps.fetchImpl }) };
    const asked = {};
    return Promise.all(list.items.filter((item) => (item.kind === 'llama' || item.kind === 'sd') && item.version === 'used').map((item) => {
        const tag = item.id.slice(item.kind.length + 1);
        const fields = { name: item.name, parts: partsUsing(item.dir, context, deps.localDir), now: tag };
        return looked(item.id, item.kind, fields, async () => {
            asked[item.kind] = asked[item.kind] || latest[item.kind]();
            const release = await asked[item.kind];
            const newer = installed.versionOf(release.tag).number > installed.versionOf(tag).number;
            return rowOf(item.id, item.kind, { ...fields, latest: release.tag, state: newer ? 'update' : 'current' });
        });
    }));
}

/** The Hugging Face files of a model item ([{ repo, file, saveAs }] in item.dir); none for a model not of the shipped lists. */
function filesOfItem(item) {
    const key = item.id.slice(item.id.indexOf(':') + 1);
    if (item.kind === 'speech') return llm.MODELS[key] ? Object.values(speechServer.filesOf(llm.MODELS[key])) : [];
    if (item.kind === 'vl') return Object.values(vl.MODELS[key].files);
    if (item.kind === 'judge') return [judge.MODEL.file];
    const entry = item.kind === 'image' ? catalog.catalogEntry(key) : null;
    if (!entry) return [];
    return [...entry.files, ...(entry.contentFilter ? [entry.contentFilter.model, entry.contentFilter.mmproj] : [])];
}
/** The files of an item that differ from the published ones: [{ file, bytes }] (a file not on the disk is not this item's to update). */
async function changedFiles(item, deps) {
    const changed = [];
    for (const spec of filesOfItem(item)) {
        const file = path.join(item.dir, spec.saveAs);
        if (!fs.existsSync(file)) continue;
        const published = await catalog.hfFile(spec.repo, spec.file, { fetchImpl: deps.fetchImpl });
        // T329: `own`: not a file Hugging Face published as far as Yaori can tell (changed on this device): kept beside when the update replaces it
        const sha256 = catalog.sha256Once(file); // R16: read once for both comparisons
        if (!(await catalog.wholeFile(file, published, { fsImpl: fs, verifyExisting: true, sha256 }))) changed.push({ file, bytes: published.size || 0, own: !(await catalog.shippedHere(spec, file, fs, deps.shippedFiles, sha256)) });
    }
    return changed;
}
/**
 * The choices of the window that set up this model again (its own size, its own image model; the rest of its part's run as it was
 * set up, local-status.js updateChoices): another model of the same part may be the one its part's last run set up.
 */
const CHOICES_OF_KIND = Object.freeze({
    speech: (item) => ({ llm: { enabled: true, size: item.id.slice('speech:'.length) } }),
    vl: (item) => ({ vlEmbedding: { enabled: true, size: item.id.slice('vl:'.length) } }),
    judge: () => ({}),
    image: (item, context) => {
        const name = item.id.slice('image:'.length);
        const model = (context.config?.models || []).find((one) => one.name === name);
        return { image: { enabled: true, modelSource: name, model: '', models: [{ modelSource: name }], ...(model?.defaults?.size ? { size: model.defaults.size } : {}), acceptLicense: true } };
    },
});
/** The models of the speech AI, the Embedding of pictures, the judge and the image server, each against Hugging Face's files. */
async function fileRows(list, context, deps) {
    const rows = [];
    for (const item of list.items.filter((one) => LAUNCH_OF_KIND[one.kind] && one.listed && filesOfItem(one).length)) {
        const fields = { name: item.name, parts: [PART_OF_KIND[item.kind]], choices: CHOICES_OF_KIND[item.kind](item, context), nowAt: newestTime(filesOfItem(item).map((spec) => path.join(item.dir, spec.saveAs))) };
        rows.push(await looked(item.id, item.kind, fields, async () => {
            const changed = await changedFiles(item, deps);
            return rowOf(item.id, item.kind, { ...fields, state: changed.length ? 'update' : 'current', bytes: changed.reduce((sum, one) => sum + one.bytes, 0) });
        }));
    }
    return rows;
}
/** The time the newest of the files was written (ISO), or null. */
function newestTime(files) {
    const times = files.map((file) => { try { return fs.statSync(file).mtimeMs; } catch { return 0; } }).filter(Boolean);
    return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

/** The files of the registry's manifest of an Ollama model that the one here does not name (installed.js: its `digests`; a changed file: a newer one), with their sizes. */
async function ollamaMissing(item, deps) {
    return (await ollamaBlobs.filesOf(item.tag, deps.fetchImpl)).filter((file) => !item.digests.includes(file.digest)); // the list read the manifest
}
/** The Ollama models Yaori put there that the shipped lists have, each against the registry's files (a changed file: a newer one). */
async function ollamaRows(list, deps) {
    const rows = [];
    for (const item of list.items.filter((one) => one.kind === 'ollama' && one.recorded && one.listed)) {
        const tag = item.tag;
        const manifest = diskSpace.manifestOf(tag, item.dir);
        const fields = { name: item.name, parts: [item.role === 'embedding' ? 'text' : 'llm'], nowAt: newestTime([manifest]) };
        rows.push(await looked(item.id, 'ollama', fields, async () => {
            const missing = await ollamaMissing(item, deps);
            return rowOf(item.id, 'ollama', { ...fields, state: missing.length ? 'update' : 'current', bytes: missing.reduce((sum, file) => sum + (file.size || 0), 0) });
        }));
    }
    return rows;
}
/** Ollama itself, when it answers: its version (it updates itself; Yaori does not). */
async function ollamaSelfRow(deps) {
    try {
        const answer = await fetchJson(deps.ollamaBase + '/api/version', { fetchImpl: deps.fetchImpl, timeoutMs: 5000 });
        return [rowOf('ollama-app', 'ollama-app', { name: 'Ollama', now: String(answer.version || ''), state: 'self' })];
    } catch { return []; }
}

const DOCKER_REGISTRY = 'https://registry-1.docker.io/v2/';
/** The digest of SearXNG's image as Docker Hub publishes it now (its token, then the manifest's digest). */
async function searxngLatest(fetchImpl) {
    const repo = searxng.IMAGE.split(':')[0];
    const token = await fetchJson('https://auth.docker.io/token?service=registry.docker.io&scope=repository:' + repo + ':pull', { fetchImpl, timeoutMs: 30000 });
    const response = await fetchImpl(DOCKER_REGISTRY + repo + '/manifests/' + searxng.IMAGE.split(':')[1], {
        method: 'HEAD', headers: { Authorization: 'Bearer ' + token.token, Accept: 'application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json' }, signal: AbortSignal.timeout(30000) });
    const digest = response.headers.get('docker-content-digest');
    if (!response.ok || !digest) throw new Error('Docker Hub did not give the digest of ' + searxng.IMAGE + ' (HTTP ' + response.status + ')');
    return digest;
}
/** SearXNG, when start-all starts it: the image here (its digests and the time it was made) and Docker Hub's. */
async function searxngRows(context, deps) {
    if (!context.servers[searxng.LAUNCH_KEY]) return [];
    const fields = { nameKey: 'updatesSearxngName', parts: ['search'], choices: { search: { pull: true } } };
    return [await looked('search', 'search', fields, async () => {
        const docker = (deps.dockerCommand || searxng.dockerCommand)(); // the tests give their own
        if (!docker) throw lookError('updatesDockerDown', 'Docker does not answer');
        const said = deps.output(docker.command, [...docker.prefix, 'image', 'inspect', searxng.IMAGE, '--format', '{{json .RepoDigests}} {{.Created}}']);
        if (!said.ok) throw new Error('docker image inspect ' + searxng.IMAGE + ': ' + said.output);
        const [digests, created] = said.output.split(' ');
        const latest = await searxngLatest(deps.fetchImpl);
        return rowOf('search', 'search', { ...fields, nowAt: created || null, state: JSON.parse(digests).some((one) => one.endsWith('@' + latest)) ? 'current' : 'update' });
    })];
}

/** Whether the version `a` is newer than `b` ("1.10.0" after "1.9.2"). */
function newerVersion(a, b) {
    const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
}
/** BGE-M3 sparse, when set up: FlagEmbedding in its environment and PyPI's latest. */
async function sparseRows(list, deps) {
    const item = list.items.find((one) => one.kind === 'sparse');
    const now = item ? sparse.flagEmbeddingHere(path.join(item.dir, 'venv')) : null;
    if (!now) return [];
    const fields = { nameKey: 'installedSparseName', parts: ['sparse'], now, choices: { sparse: { upgrade: true } } };
    return [await looked('sparse', 'sparse', fields, async () => {
        const latest = String((await fetchJson(PYPI, { fetchImpl: deps.fetchImpl, timeoutMs: 30000 })).info.version);
        return rowOf('sparse', 'sparse', { ...fields, latest, state: newerVersion(latest, now) ? 'update' : 'current' });
    })];
}

/** The tools of a check or an update: this PC's, or the tests' (`deps`). */
function toolsOf(deps = {}) {
    return { ...deps, localDir: deps.localDir || installed.LOCAL_DIR, fetchImpl: deps.fetch || fetch, ollamaBase: deps.ollamaBase || qwenEmbedding.serverUrl(deps.env), output: deps.runOutput || runOutput }; // R13: OLLAMA_HOST's one rule
}
/**
 * [Check for updates]: { at, rows, needBytes, freeBytes } (rows as rowOf: state "update", "current", "self" for Ollama itself,
 * "unknown" with the error of a look-up that failed). needBytes: what updating all of them downloads, with what is kept beside
 * until the new one works; freeBytes: the room on the disk of Yaori's servers.
 */
async function checkUpdates(deps = {}) {
    const io = toolsOf(deps);
    const context = installed.installedContext(io.localDir); // read once for the list and the rows
    const list = installed.installedList(io, context);
    const rows = [...await programRows(list, context, io), ...await fileRows(list, context, io), ...await ollamaRows(list, io), ...await ollamaSelfRow(io),
        ...await searxngRows(context, io), ...await sparseRows(list, io)];
    const needBytes = rows.filter((row) => row.state === 'update').reduce((sum, row) => sum + row.bytes * (LAUNCH_OF_KIND[row.kind] ? 2 : 1), 0);
    const here = list.items.find((item) => item.dir.startsWith(io.localDir)); // Yaori's disk, as the list asked it (R16: not asked again)
    return { at: new Date().toISOString(), rows, needBytes, freeBytes: here ? list.disks[here.disk].freeBytes : diskSpace.freeOn(io.localDir, io.statfs || fs.statfsSync) };
}

/** Whether each part of `parts` ran in the run and ended well (setup-state.js PART_OF_STEP). */
function partsEnded(result, parts) {
    const steps = (result.steps || []).filter((step) => parts.includes(setupState.PART_OF_STEP[step.id]));
    return steps.length > 0 && steps.every((step) => step.ok);
}
/** A server of launch.json by its key (installed.js serverOf), none set up: null. */
function serverOf(key, io) {
    const server = installed.serverOf(key, { deps: io, localDir: io.localDir, logError: io.logError, launch: io.launch }); // launch.json as the operation read or wrote it (R16)
    return server.entry() ? server : null;
}
/** A server of launch.json started again (stopped when it runs, then started), and whether it answers after. */
async function restarted(key, io) {
    const server = serverOf(key, io);
    if (!server) return true;
    await server.stopped();
    return server.started(true);
}

/**
 * What updating each item takes, nothing changed yet: a model's changed files (`files`: { file, bytes }), an Ollama model's missing
 * files (their bytes), a program's folder in use (the run puts the new release beside it). `room`: what the run downloads, as
 * disk-space.js diskCheck's `extra` ({ label, dir, bytes }).
 */
async function planned(ids, list, context, io) {
    const plans = [];
    for (const id of ids) {
        const item = list.items.find((one) => one.id === id);
        if (item && LAUNCH_OF_KIND[item.kind]) {
            const files = await changedFiles(item, io);
            plans.push({ id, kind: item.kind, parts: [PART_OF_KIND[item.kind]], files, room: { label: item.name, dir: item.dir, bytes: files.reduce((sum, one) => sum + one.bytes, 0) } });
        } else if (item && (item.kind === 'llama' || item.kind === 'sd')) {
            plans.push({ id, kind: item.kind, parts: partsUsing(item.dir, context, io.localDir), root: path.dirname(item.dir), before: path.basename(item.dir) });
        } else if (item && item.kind === 'ollama') {
            const bytes = (await ollamaMissing(item, io)).reduce((sum, file) => sum + (file.size || 0), 0);
            plans.push({ id, kind: item.kind, parts: [item.role === 'embedding' ? 'text' : 'llm'], item, room: { label: item.name, dir: item.dir, bytes } });
        } else plans.push({ id, kind: item ? item.kind : id, parts: [PART_OF_KIND[item ? item.kind : id] || 'llm'] }); // SearXNG ("search") is no item of the list
    }
    return plans;
}
/** A model's files after its part's run: the kept ones removed when it ended well and put each of them there again, else put back and its server started again. */
async function settledFiles(one, ok, io) {
    if (ok && one.moved.every((file) => fs.existsSync(file))) { // the run fetched each of them again (else: put back, not updated)
        // T329: a file that was not Hugging Face's (changedFiles' `own`) is not removed: it stays beside under a name of its own, and the window says so
        const own = new Set(one.files.filter((item) => item.own).map((item) => item.file)), kept = [];
        for (const file of one.moved) { if (own.has(file)) kept.push(path.basename(catalog.keptBeside(file, fs, file + KEPT))); else io.remove(file + KEPT); }
        if (one.ran) await serverOf(LAUNCH_OF_KIND[one.kind], io)?.started(); // the server stopped for the move runs again
        return { id: one.id, ok: true, ...(kept.length ? { kept } : {}) };
    }
    for (const file of one.moved) { if (fs.existsSync(file + KEPT)) { if (fs.existsSync(file)) io.remove(file); fs.renameSync(file + KEPT, file); } }
    if (one.moved.length) await restarted(LAUNCH_OF_KIND[one.kind], io);
    return { id: one.id, ok: false, restored: one.moved.length > 0 };
}
/** The items of `list` a run may have changed: the ones updated, and every one of a part the run set up (it may fetch a model again). */
function changedByRun(list, plans, result) {
    const ran = new Set((result.steps || []).map((step) => setupState.PART_OF_STEP[step.id]));
    const partOf = (item) => (item.role === 'imagePart' || item.role === 'imageFile' ? 'image' : PART_OF_KIND[item.kind]);
    return [...plans.map((one) => one.id), ...list.items.filter((item) => ran.has(partOf(item))).map((item) => item.id)];
}
/** A program folder removed, and noted for the list after the run (settledAll). */
function removedFolder(dir, io) {
    io.remove(dir);
    io.droppedFolders.push(dir);
}
/**
 * A program after its parts' run (its folders as `after` lists them: installed.js's list made again once after the run, for every
 * program of it): the folders not used removed when it ended
 * well (versionStates keeps one previous); else switched back to the one it ran, checked, and only what the run put there (the newer
 * folders) removed.
 */
async function settledProgram(one, ok, io, after) {
    const version = (item) => installed.versionOf(path.basename(item.dir));
    const before = installed.versionOf(one.before);
    const folders = after.items.filter((item) => item.kind === one.kind && path.dirname(item.dir) === one.root);
    const used = folders.filter((item) => item.version === 'used' && version(item).group === before.group).sort((a, b) => version(b).number - version(a).number)[0]; // the newest one in use
    const now = used ? path.basename(used.dir) : one.before;
    if (ok) {
        const gone = (dir) => dir.version === 'unused' && version(dir).group === before.group && (used || path.basename(dir.dir) !== one.before); // ended on another build: the one before stays to go back to
        for (const item of folders.filter(gone)) removedFolder(item.dir, io); // only this build's (another build has its own previous one)
        return { id: one.id, ok, from: one.before, to: now, restored: false };
    }
    const back = now !== one.before ? fs.existsSync(path.join(one.root, one.before)) && await switchedProgram(one.root, now, one.before, io, io.context)
        : await answering(keysUsing(path.join(one.root, one.before), io.context, io.localDir), io); // the setup switched back itself: whether its servers answer
    for (const item of folders.filter((dir) => version(dir).group === before.group && version(dir).number > before.number)) removedFolder(item.dir, io); // a failed run: only what it put there
    return { id: one.id, ok, from: one.before, to: one.before, restored: back };
}
/**
 * A model's changed files moved beside (`.previous`) before its run, its server stopped first when it runs (a file a server has
 * open cannot be renamed on Windows; `ran`: started again after). A move that fails puts back the ones moved before it.
 */
async function keptBeside(one, io) {
    one.moved = [];
    if (!one.files.length) return;
    const server = serverOf(LAUNCH_OF_KIND[one.kind], io);
    one.ran = server ? await server.stopped() : false;
    try {
        for (const file of one.files.map((item) => item.file)) { fs.renameSync(file, file + KEPT); one.moved.push(file); }
    } catch (error) {
        for (const file of one.moved) fs.renameSync(file + KEPT, file);
        one.moved = [];
        throw error;
    }
}
/** Where an Ollama model's files are kept while it is updated: beside its models folder (the same disk, so hard links take no room). */
function keptOllamaDir(item) { return path.join(path.dirname(item.dir), OLLAMA_KEPT, item.tag.replace(/[^A-Za-z0-9._-]/gu, '_')); }
const OLLAMA_KEPT = 'yaori-ollama-previous';
const blobOf = (dir, digest) => path.join(dir, 'blobs', digest.replace(':', '-'));
/**
 * An Ollama model's manifest copied and its files hard-linked beside before its update (Ollama's pull removes the files no tag uses
 * any more); none kept, said in the log, when the disk cannot link them (the update goes on without going back).
 */
function keptOllama(one, io) {
    const kept = keptOllamaDir(one.item);
    io.remove(kept);
    try {
        fs.mkdirSync(path.join(kept, 'blobs'), { recursive: true });
        fs.copyFileSync(diskSpace.manifestOf(one.item.tag, one.item.dir), path.join(kept, 'manifest'));
        for (const digest of one.item.digests) fs.linkSync(blobOf(one.item.dir, digest), blobOf(kept, digest));
        one.kept = kept;
    } catch (error) {
        io.remove(kept);
        io.logError(`[ERROR] [Update] ${one.item.name}: its files could not be kept beside (${error.message}); it is updated without going back to them.`);
    }
}
/** An Ollama model's kept files put back: the files not there linked again and its manifest written (Ollama reads it at each request). */
function putBackOllama(kept, item) {
    for (const name of fs.readdirSync(path.join(kept, 'blobs'))) { const file = path.join(item.dir, 'blobs', name); if (!fs.existsSync(file)) fs.linkSync(path.join(kept, 'blobs', name), file); }
    const manifest = diskSpace.manifestOf(item.tag, item.dir);
    fs.mkdirSync(path.dirname(manifest), { recursive: true });
    fs.copyFileSync(path.join(kept, 'manifest'), manifest);
}
/**
 * An Ollama model after its part's run: what was kept removed when it ended well; else put back first. A run that ended well with
 * the model's manifest as before did not fetch the new version: not "works with the new version" (the one before stays).
 */
function settledOllama(one, ok, io) {
    const fetched = ok && manifestText(one.item) !== one.manifest;
    if (ok && !fetched) io.logError(`[ERROR] [Update] ${one.item.name}: the run ended without the new version (its manifest is the one before); it stays on that one.`);
    if (!one.kept) return { id: one.id, ok: fetched, restored: false };
    if (!ok) putBackOllama(one.kept, one.item);
    io.remove(one.kept);
    return { id: one.id, ok: fetched, restored: !ok };
}
/** An Ollama model's manifest as it is on the disk (null: none). */
function manifestText(item) {
    try { return fs.readFileSync(diskSpace.manifestOf(item.tag, item.dir), 'utf8'); } catch { return null; }
}
/** The files kept beside (`.previous`) under `dir`. */
function keptIn(dir) {
    let names;
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (error) { if (error.code === 'ENOENT') return []; throw error; } // a folder not there keeps nothing
    return names.flatMap((one) => (one.isDirectory() ? keptIn(path.join(dir, one.name)) : one.name.endsWith(KEPT) ? [path.join(dir, one.name)] : []));
}
/**
 * After an update that did not end (the window's [Stop] ended its process; the PC went off): every model file kept beside put back
 * in place of what the run left, and its server started. Run by Akane Chat after a stopped run, and before each update. The kinds
 * put back.
 */
async function recoverKept(deps = {}) {
    const io = { ...toolsOf(deps), remove: deps.remove || ((one) => fs.rmSync(one, { recursive: true, force: true })) };
    const context = installed.installedContext(io.localDir);
    io.launch = context.launch; // R16: read once for every server it starts again
    return recoveredIn(installed.installedList(io, context), io);
}
/** recoverKept over the list `list` (made already). */
async function recoveredIn(list, io) {
    const dirs = new Map(list.items.filter((item) => LAUNCH_OF_KIND[item.kind]).map((item) => [item.dir, item.kind]));
    const kinds = new Set();
    for (const [dir, kind] of dirs) {
        for (const file of keptIn(dir)) {
            const original = file.slice(0, -KEPT.length);
            if (fs.existsSync(original)) io.remove(original);
            fs.renameSync(file, original);
            kinds.add(kind);
        }
    }
    for (const kind of kinds) await serverOf(LAUNCH_OF_KIND[kind], io)?.started();
    for (const item of list.items.filter((one) => one.kind === 'ollama' && fs.existsSync(keptOllamaDir(one)))) { // an Ollama model's update that did not end
        putBackOllama(keptOllamaDir(item), item);
        io.remove(keptOllamaDir(item));
        kinds.add('ollama');
    }
    return [...kinds];
}
/** The start-all entries of the parts whose setups go back themselves when an update does not work (--pull, --upgrade). */
const SET_UP_BACK = Object.freeze({ search: searxng.LAUNCH_KEY, sparse: sparse.LAUNCH_KEY });
/** After such a part's failed update: whether it works as before (its server set up, running and answering), not only that its setup tried. */
async function wentBack(kind, io) {
    const server = SET_UP_BACK[kind] ? serverOf(SET_UP_BACK[kind], io) : null;
    return server ? server.started() : false;
}
/** The answer of an update refused before anything changed (`said`: the window's words of the disks without room). */
function refusedRun(ids, said) {
    return { ...said, updated: ids.map((id) => ({ id, ok: false, restored: false })) };
}
/**
 * The run of an update (`run`: the window's run of `choices`) with what it replaces kept until it works (see the top): the run's
 * result with `updated` ([{ id, ok, from, to, restored }]) and the list after it (`list`: the window shows it, not read again; R16). Refused before anything changes when a disk has not the room for what
 * the run downloads with what it keeps beside (`deps.roomShort(extra)`: the window's answer of the disks without room, or null).
 */
async function updatedRun(ids, choices, run, deps = {}) {
    const io = { ...toolsOf(deps), remove: deps.remove || ((one) => fs.rmSync(one, { recursive: true, force: true })), logError: deps.logError || console.error };
    const context = installed.installedContext(io.localDir);
    io.launch = context.launch; // R16: launch.json as read once, for every server stopped and started before the run
    const list = installed.installedList(io, context); // read once: what an update that did not end kept beside is put back in the same places
    await recoveredIn(list, io);
    const plans = await planned(ids, list, context, io);
    const short = deps.roomShort ? deps.roomShort(plans.filter((one) => one.room && one.room.bytes).map((one) => one.room)) : null;
    if (short) return refusedRun(ids, short);
    for (const one of plans.filter((item) => item.files)) await keptBeside(one, io);
    for (const one of plans.filter((item) => item.kind === 'ollama')) { one.manifest = manifestText(one.item); keptOllama(one, io); } // the manifest before: whether the run fetched another (settledOllama)
    const result = await run(choices, { ollamaUpdate: plans.filter((one) => one.kind === 'ollama').map((one) => one.item.tag) }); // fetched again, not kept as Ollama has them (ollama-pull.js UPDATE_ENV)
    return { ...result, ...await settledAll(plans, result, io, list) };
}
/**
 * After the run: each planned thing kept if its parts ended well, else put back ({ updated: [{ id, ok, from, to, restored }], list }).
 * The models first; then the list made again once (installed.js listRemade: only what the run changed is measured), which the programs
 * are settled by; the folders they remove taken out of it (installed.js listAfter), not measured again.
 */
async function settledAll(plans, result, io, before) {
    const updated = new Array(plans.length);
    io.context = installed.installedContext(io.localDir); // R16: launch.json and the image server's settings as the run left them, read once
    io.launch = io.context.launch;
    for (const [at, one] of plans.entries()) {
        const ok = partsEnded(result, one.parts);
        if (one.moved) updated[at] = await settledFiles(one, ok, io);
        else if (one.root) continue;
        else if (one.kind === 'ollama') updated[at] = settledOllama(one, ok, io);
        else updated[at] = { id: one.id, ok, restored: !ok && await wentBack(one.kind, io) };
    }
    const after = installed.listRemade(before, changedByRun(before, plans, result), io, io.context);
    io.droppedFolders = [];
    for (const [at, one] of plans.entries()) if (one.root) updated[at] = await settledProgram(one, partsEnded(result, one.parts), io, after);
    return { updated, list: installed.listAfter(after, after.items.filter((item) => io.droppedFolders.includes(item.dir)).map((item) => item.id), io.context, io) };
}

/** The choices a run keeps for its parts (setup-state.js): without what only an update asks (SearXNG's --pull, BGE-M3's --upgrade). */
function keptChoices(choices) {
    const without = (part, key) => (choices[part] && typeof choices[part] === 'object' ? { [part]: Object.fromEntries(Object.entries(choices[part]).filter(([name]) => name !== key)) } : {});
    return { ...choices, ...without('search', 'pull'), ...without('sparse', 'upgrade') };
}
/** A path's text with the program folder `from` of `root` named `to` (either separator). */
function renamed(text, root, from, to) {
    let out = text;
    for (const sep of ['/', '\\', '\\\\']) out = out.split(path.basename(root) + sep + from + sep).join(path.basename(root) + sep + to + sep);
    return out;
}
/**
 * The program folder `from` of `root` switched to `to` in launch.json and the image server's settings (`context`: both as read once,
 * installed.js installedContext; changed as written, so that the operation goes on with them without reading them again: R16): the
 * start-all keys changed.
 */
function switchedSettings(root, from, to, io, context) {
    const changed = {};
    for (const [key, entry] of Object.entries(context.launch.servers)) {
        const text = JSON.stringify(entry), next = renamed(text, root, from, to);
        if (next !== text) changed[key] = JSON.parse(next);
    }
    if (Object.keys(changed).length) launchTools(io, { localDir: io.localDir, logError: io.logError }).writeLaunchAll(changed, { current: context.launch }); // one write
    const keys = Object.keys(changed);
    if (context.config) {
        const text = JSON.stringify(context.imageRaw), next = renamed(text, root, from, to); // the settings as written, every field kept
        if (next !== text) {
            const raw = JSON.parse(next);
            context.config = imageServer.readConfig(raw);
            fs.writeFileSync(image.serverFiles(io.localDir).config, JSON.stringify(raw, null, 2) + '\n');
            context.imageRaw = raw;
            keys.push(image.LAUNCH_KEY);
        }
    }
    return [...new Set(keys)];
}
/** Switched (`context`: launch.json and the image server's settings as just read), and the servers that run from it started again: whether all of them answer. */
async function switchedProgram(root, from, to, io, context) {
    const keys = switchedSettings(root, from, to, io, context);
    io.launch = context.launch; // the servers started again from launch.json as just written
    let ok = true;
    for (const key of keys) ok = (await restarted(key, io)) && ok;
    return ok;
}
/** Whether the servers `keys` run and answer (started when they do not run). */
async function answering(keys, io) {
    let ok = true;
    for (const key of keys) ok = ((await serverOf(key, io)?.started()) ?? true) && ok;
    return ok;
}
/**
 * [Go back to the previous version] of a program (`id`: its folder kept as the previous one): its servers switched to it and started
 * again; one that does not answer switches them forward again. { ok, key (the window's word when not), list }.
 */
async function rollBack(id, deps = {}) {
    const io = { ...toolsOf(deps), logError: deps.logError || console.error };
    const context = installed.installedContext(io.localDir); // read once for the lists, the switch and the servers (R16)
    io.launch = context.launch;
    const list = installed.installedList(io, context);
    const item = list.items.find((one) => one.id === id && one.version === 'previous');
    if (!item) return { ok: false, key: 'updatesErrorNoPrevious', list };
    const root = path.dirname(item.dir), to = path.basename(item.dir);
    const used = list.items.find((one) => one.kind === item.kind && one.version === 'used' && path.dirname(one.dir) === root && installed.versionOf(path.basename(one.dir)).group === installed.versionOf(to).group);
    if (!used) return { ok: false, key: 'updatesErrorNoPrevious', list };
    const from = path.basename(used.dir);
    const ok = await switchedProgram(root, from, to, io, context);
    if (!ok) await switchedProgram(root, to, from, io, context);
    const after = installed.listAfter(list, [], context, io); // R16: no folder changed; only which one is used, from the settings as written
    return ok ? { ok, from, to, list: after } : { ok, key: 'updatesErrorRollBack', from, to, list: after };
}

module.exports = { DOCKER_REGISTRY /* T329 */, checkUpdates, updatedRun, recoverKept, rollBack, keptChoices, renamed, partsEnded, newerVersion, filesOfItem, PART_OF_LAUNCH };
