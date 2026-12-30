'use strict';
// What Yaori's setups put on this PC, and their removal (the window "Add local AI models", "On this PC": the SSD fills up, and an
// AI model no longer used is to be removed from the window). Every place a setup puts something is looked at as it is on the disk
// (nothing is taken from the shipped lists to show a thing that is there): the speech AI's models of llama-server (speech-llm/models/
// <size>), Ollama's models (the product's folder, and on Linux this PC's Ollama service), the Embedding of pictures (vl-embedding),
// the judge (decision-judge), the image server's models (image-server/models, by its settings) and its program (image-server/sd/<tag>),
// the environment of BGE-M3 sparse (bge-m3-sparse/venv and hf-cache) and llama.cpp (llama-cpp/<tag>). Each is one item with its size
// as measured on the disk; the disks' room and Yaori's total are beside them. Who uses an AI model (a Character, the settings) is
// Akane Chat's to say (local-current.ts): an item names what it is used by (`uses`).
// A removal takes an item off the disk and out of its server's settings (launch.json, the image server's config.json, the speech
// AI's models.ini), with the server stopped first and started again if it ran and keeps something to serve; Ollama removes its own
// models (DELETE /api/delete: a file another tag shares stays). A file two image models share goes only with the last of them.
// An Ollama model Yaori did not put there (ollama-pull.js keeps the record) is marked, and the window asks twice before it goes.
// Plain JavaScript, English text only.
const fs = require('node:fs');
const path = require('node:path');
const launch = require('./local-launch.js');
const imageServer = require('./image-server.js');
const { launchTools } = require('./local-server-setup.js');
const diskSpace = require('./disk-space.js'); // the disks' room (freeOn, deviceOf), Ollama's folders and manifests (R13)
const place = require('./ollama-place.js');
const ollamaPull = require('./ollama-pull.js'); // the record of the models Yaori put into Ollama
const speechServer = require('./speech-llm-server.js');
const llm = require('./setup-local-llm.js');
const llmCatalog = require('./llm-catalog.js');
const qwen = require('./setup-qwen-embedding.js');
const vl = require('./setup-qwen-vl-embedding.js');
const judge = require('./setup-decision-judge.js');
const sparse = require('./setup-bge-m3-sparse.js');
const image = require('./setup-local-image.js');
const catalog = require('./model-catalog.js');
const storedFile = require('./stored-file.cjs');

const LOCAL_DIR = path.resolve(__dirname, '..');
const LLAMA_FOLDER = 'llama-cpp';
const SD_FOLDER = path.join(image.SERVER_FOLDER, 'sd');

/** T311 (R16): while a list is made, the sizes it measured by place (`sizes`) and the ones known already, not measured again (`known`). */
let measuring = null;
/** The bytes under `dir` (disk-space.js bytesUnder), told by the list being made when it knows them; kept for it. */
function bytesUnder(dir) {
    const bytes = measuring && measuring.known.has(dir) ? measuring.known.get(dir) : diskSpace.bytesUnder(dir);
    if (measuring) measuring.sizes.set(dir, bytes);
    return bytes;
}
/** The names in a folder that are folders (none when there is no folder). */
function foldersIn(dir) {
    try { return fs.readdirSync(dir, { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name).sort(); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
/** The names in a folder that are files (none when there is no folder). */
function filesIn(dir) {
    try { return fs.readdirSync(dir, { withFileTypes: true }).filter((item) => item.isFile()).map((item) => item.name).sort(); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
/** A model's name without " (local)" (the shipped labels of models.json). */
const shortLabel = (label) => String(label).replace(/ \(local\)$/u, '');
/** A catalogue label's name ("Z-Image Turbo (photographs; ...)" → "Z-Image Turbo"). */
const catalogName = (label) => String(label).replace(/ \(.*$/u, '');

/** T329: the files in a model's folder that a setup kept beside the published ones (model-catalog.js keptBeside): removed with the folder, so the window names them first. */
const keptIn = (dir) => filesIn(dir).filter(catalog.isKept);
/** One item of the list: what it is, its size and where it is (`dir`: the folder its bytes are on, for its disk), and what uses it. */
function itemOf(id, kind, fields) {
    return { id, kind, name: '', nameKey: null, role: kind, bytes: 0, dir: '', uses: [], recorded: true, listed: true, inUse: false, version: null, parts: [], sharedBy: [], kept: [], ...fields };
}

/** The speech AI's models of llama-server: one per size folder (its name and tag from the shipped sizes, else the folder's name). */
function speechItems(localDir) {
    const root = path.join(localDir, speechServer.SERVER_FOLDER, 'models');
    return foldersIn(root).map((size) => {
        const model = llm.MODELS[size] || null;
        const dir = path.join(root, size);
        return itemOf('speech:' + size, 'speech', { name: model ? shortLabel(model.label) : size, role: 'speech', bytes: bytesUnder(dir), dir, kept: keptIn(dir), uses: model ? [{ kind: 'llm', key: model.tag }] : [], listed: Boolean(model) });
    });
}

/** Ollama's folders of models on this PC that are there: the product's, and on Linux this PC's Ollama service's. */
function ollamaFolders(localDir, platform) {
    const folders = diskSpace.foldersOf(localDir, platform);
    return [...new Set([folders.own, folders.ollama])].filter((dir) => fs.existsSync(path.join(dir, 'manifests')));
}
/** The tag of a manifest's place (manifests/<server>/<namespace>/<name>/<version>) as Ollama names it (disk-space.js registryOf, read back). */
function tagOfManifest(parts) {
    const [server, namespace, name, version] = parts;
    if (server === 'registry.ollama.ai') return (namespace === 'library' ? name : namespace + '/' + name) + ':' + version;
    return server + '/' + namespace + '/' + name + ':' + version;
}
/** Every manifest under a models folder: [place parts...] four deep. */
function manifestPlaces(dir) {
    const root = path.join(dir, 'manifests');
    return foldersIn(root).flatMap((server) => foldersIn(path.join(root, server)).flatMap((namespace) => foldersIn(path.join(root, server, namespace))
        .flatMap((name) => filesIn(path.join(root, server, namespace, name)).map((version) => [server, namespace, name, version]))));
}
const manifestShape = storedFile.storedShape({ layers: [{ digest: 'string', size: 'number' }], 'config?': { digest: 'string', size: 'number' } });
/** The files a manifest of Ollama's names (its layers and config: { digest, size }), as Ollama recorded what it holds (the one reader of a manifest). */
function manifestFiles(file) {
    const manifest = storedFile.storedJson(file, manifestShape);
    return [...manifest.layers, ...(manifest.config ? [manifest.config] : [])];
}
/** What the shipped lists call an Ollama tag: an Embedding size, a candidate of the list, or nothing. */
function ollamaListed(tag) {
    const embedding = Object.values(qwen.MODELS).find((model) => model.tag === tag);
    if (embedding) return { name: embedding.label, role: 'embedding' };
    const entry = llmCatalog.models().find((item) => llmCatalog.installTag(item) === tag || (item.install && item.install.tag === tag));
    return entry ? { name: entry.name, role: 'speechOllama' } : null;
}
/**
 * Ollama's models: one per tag, with whether Yaori put it there (the record) and whether the shipped lists still have it. A file of
 * Ollama's that one tag names is that tag's; a file several tags name (by digest) is a part of its own, counted once, that goes with
 * the last of them (Ollama keeps it while a tag names it).
 */
function ollamaItems(localDir, platform, pulled) {
    const recorded = new Set(pulled);
    return ollamaFolders(localDir, platform).flatMap((dir, index) => {
        const suffix = index ? '@' + index : ''; // a second folder (Linux: the service's) may hold the same tags: ids of its own
        const tags = manifestPlaces(dir).map((parts) => ({ tag: tagOfManifest(parts), files: manifestFiles(path.join(dir, 'manifests', ...parts)) }));
        const owners = new Map();
        for (const { tag, files } of tags) for (const file of files) owners.set(file.digest, { size: file.size, ids: [...new Set([...(owners.get(file.digest)?.ids || []), 'ollama:' + tag + suffix])] });
        const items = tags.map(({ tag, files }) => ollamaItem(tag, files, owners, dir, recorded, suffix));
        const shared = [...owners].filter(([, owner]) => owner.ids.length > 1).map(([digest, owner]) => itemOf('part:' + digest + suffix, 'part', { name: digest.replace(':', '-').slice(0, 19), role: 'ollamaPart', bytes: owner.size, dir, sharedBy: owner.ids }));
        for (const item of items) item.parts = shared.filter((part) => part.sharedBy.includes(item.id)).map((part) => part.id);
        return [...items, ...shared];
    });
}
function ollamaItem(tag, files, owners, dir, recorded, suffix) {
    const listed = ollamaListed(tag);
    const own = files.filter((file) => owners.get(file.digest).ids.length === 1);
    return itemOf('ollama:' + tag + suffix, 'ollama', { tag, name: listed ? listed.name + ' (' + tag + ')' : tag, role: listed ? listed.role : 'ollama', bytes: own.reduce((sum, file) => sum + file.size, 0), dir, digests: files.map((file) => file.digest),
        uses: [{ kind: 'llm', key: tag }, { kind: 'embedding', key: tag }], recorded: recorded.has(tag), listed: Boolean(listed) || !recorded.has(tag) });
}

/**
 * launch.json's servers, the image server's settings and the record of the Ollama models Yaori put there (`pulled`), read once for a
 * list or an update (none set up: none; R10: ones that cannot be read are an error).
 */
function installedContext(localDir) {
    const file = launch.readLaunchFile(localDir) || { version: launch.LAUNCH_VERSION, servers: {} };
    const read = image.readExisting(image.serverFiles(localDir).config);
    return { launch: file, servers: file.servers, config: read.config, imageRaw: read.raw, pulled: ollamaPull.pulledTags(localDir) };
}
/** The Embedding of pictures: one per size whose model file is there; the one launch.json runs is in use. */
function vlItems(localDir, servers) {
    const dir = path.join(localDir, vl.SERVER_FOLDER, 'models');
    const started = JSON.stringify(servers[vl.LAUNCH_KEY] || null);
    return vl.SIZES.filter((size) => fs.existsSync(path.join(dir, vl.MODELS[size].files.model.saveAs))).map((size) => {
        const model = vl.MODELS[size];
        const files = [model.files.model.saveAs, model.files.mmproj.saveAs].map((name) => path.join(dir, name));
        return itemOf('vl:' + size, 'vl', { name: model.label, role: 'vision', bytes: files.reduce((sum, file) => sum + bytesUnder(file), 0), dir, files, uses: [{ kind: 'embedding', key: model.id }], serving: started.includes(model.files.model.saveAs) });
    });
}
/** The judge of how a Character answers: its models folder, in use while launch.json runs it. */
function judgeItems(localDir, servers) {
    const dir = path.join(localDir, judge.SERVER_FOLDER, 'models');
    if (!filesIn(dir).length) return [];
    return [itemOf('judge', 'judge', { name: judge.MODEL.label, role: 'judge', bytes: bytesUnder(dir), dir, kept: keptIn(dir), inUse: Boolean(servers[judge.LAUNCH_KEY]) })];
}
/** The environment of BGE-M3 sparse (its Python and its model's cache), used by the Characters' sparse Embedding. */
function sparseItems(localDir) {
    const root = sparse.installDir(localDir);
    const dirs = ['venv', 'hf-cache'].map((name) => path.join(root, name)).filter((dir) => fs.existsSync(dir));
    if (!dirs.length) return [];
    return [itemOf('sparse', 'sparse', { nameKey: 'installedSparseName', role: 'sparse', bytes: dirs.reduce((sum, dir) => sum + bytesUnder(dir), 0), dir: root, uses: [{ kind: 'sparse', key: 'sparse' }] })];
}

/**
 * The image server's models (by its settings) and the files of its models folder: a file one model uses is that model's; a file
 * several use is a part of its own that goes with the last of them; a file none uses is left over (an earlier removal kept it).
 */
function imageItems(localDir, config) {
    const dir = path.join(image.serverFiles(localDir).dir, 'models');
    const models = config ? config.models : [];
    const owners = new Map();
    for (const model of models) for (const file of image.modelFiles(model, dir)) owners.set(file, [...(owners.get(file) || []), 'image:' + model.name]);
    const parts = [...owners].filter(([, ids]) => ids.length > 1);
    const items = models.map((model) => imageModelItem(model, dir, owners));
    const shared = parts.map(([file, ids]) => itemOf('part:' + path.basename(file), 'part', { name: path.basename(file).replace(/\.[^.]+$/u, ''), role: 'imagePart', bytes: bytesUnder(file), dir, files: [file], sharedBy: ids }));
    const left = filesIn(dir).map((name) => path.join(dir, name)).filter((file) => !owners.has(file))
        .map((file) => itemOf('file:' + path.basename(file), 'file', { name: path.basename(file), role: 'imageFile', bytes: bytesUnder(file), dir, files: [file] }));
    for (const item of items) item.parts = shared.filter((part) => part.sharedBy.includes(item.id)).map((part) => part.id);
    return [...items, ...shared, ...left];
}
function imageModelItem(model, dir, owners) {
    const entry = catalog.catalogEntry(model.name);
    const own = image.modelFiles(model, dir).filter((file) => owners.get(file).length === 1);
    return itemOf('image:' + model.name, 'image', { name: entry ? catalogName(entry.label) : model.name, role: 'image', bytes: own.reduce((sum, file) => sum + bytesUnder(file), 0), dir, uses: [{ kind: 'image', key: model.name }], listed: Boolean(entry) });
}

/** The folders of llama.cpp and of the image program that a server runs from (launch.json's commands, the image server's settings). */
function programsInUse(localDir, servers, config) {
    const named = [JSON.stringify(Object.values(servers)).replace(/\$\{local\}/gu, localDir.split(path.sep).join('/'))];
    if (config) named.push(config.sdServer, ...config.models.map((model) => (model.contentFilter ? model.contentFilter.llamaServer : '')));
    const text = named.join('\n').split(path.sep).join('/');
    return (folder) => text.includes(folder.split(path.sep).join('/') + '/');
}
/** A program folder's version: the number of its release tag (llama.cpp "b8301", the image program's "master-489-...") and its build. */
function versionOf(name) {
    const llama = /^b(\d+)(?:-(.+))?$/u.exec(name);
    if (llama) return { number: Number(llama[1]), group: llama[2] || '' };
    const digits = /(\d+)/u.exec(name);
    return { number: digits ? Number(digits[1]) : 0, group: '' };
}
/**
 * The one rule of the versions kept (part of the list and of the updates): of the folders of one program (`names`) whose servers
 * use `used`, each build's ones in use are "used"; the newest one not used that is older than the newest in use is "previous" (kept
 * to go back to: only one); every other one is "unused". A Map of name → state.
 */
function versionStates(names, used) {
    const states = new Map();
    const groups = new Map();
    for (const name of names) { const version = versionOf(name); groups.set(version.group, [...(groups.get(version.group) || []), { name, ...version }]); }
    for (const list of groups.values()) {
        const newest = Math.max(-1, ...list.filter((item) => used(item.name)).map((item) => item.number));
        const older = list.filter((item) => !used(item.name) && item.number < newest).sort((a, b) => b.number - a.number);
        for (const item of list) states.set(item.name, used(item.name) ? 'used' : item === older[0] ? 'previous' : 'unused');
    }
    return states;
}
/** The program folders of llama.cpp and of the image server, each with its state (versionStates). */
function programItems(localDir, servers, config) {
    const inUse = programsInUse(localDir, servers, config);
    return [[LLAMA_FOLDER, 'llama', 'llama.cpp'], [SD_FOLDER, 'sd', 'stable-diffusion.cpp']].flatMap(([folder, kind, label]) => {
        const root = path.join(localDir, folder);
        const names = foldersIn(root);
        const states = versionStates(names, (name) => inUse(path.join(root, name)));
        return names.map((name) => itemOf(kind + ':' + name, kind, { name: label + ' ' + name, role: 'program', bytes: bytesUnder(path.join(root, name)), dir: path.join(root, name), version: states.get(name), inUse: states.get(name) === 'used' }));
    });
}

/** Each disk of the items: its free and whole bytes and Yaori's on it (disks told apart by their device, disk-space.js deviceOf); each item gets its disk's place (`disk`). */
function disksOf(items, { statfs = fs.statfsSync, stat = fs.statSync } = {}) {
    const disks = new Map();
    for (const item of items) {
        const key = diskSpace.deviceOf(item.dir, stat);
        const disk = disks.get(key) || { dir: item.dir, root: path.parse(path.resolve(item.dir)).root, yaoriBytes: 0 };
        disk.yaoriBytes += item.bytes;
        disks.set(key, disk);
        item.disk = [...disks.keys()].indexOf(key);
    }
    return [...disks.values()].map((disk) => ({ ...disk, ...diskSpace.diskRoom(disk.dir, statfs) })); // each disk asked once (R16)
}

/**
 * What is on this PC: { items, disks, totalBytes, settings } (items as itemOf; `deps`: localDir, platform, statfs, stat for the tests;
 * the context read already, installedContext, when the caller has it). `settings`: launch.json and the image server's settings as
 * read for it, and the record of the Ollama models Yaori put there ({ launch, imageRaw, pulled }), for a removal of the same operation (removeItems: not read again, R16; Akane Chat does not
 * hand them to the window).
 * Settings that cannot be read (launch.json, the image server's, the record, a manifest) are an error naming the file (R10).
 */
function installedList(deps = {}, context = installedContext(deps.localDir || LOCAL_DIR)) {
    const localDir = deps.localDir || LOCAL_DIR;
    const { servers, config } = context;
    const sizes = new Map();
    measuring = { known: deps.known || new Map(), sizes };
    let items;
    try {
        items = [...speechItems(localDir), ...ollamaItems(localDir, deps.platform || process.platform, context.pulled || ollamaPull.pulledTags(localDir)), ...vlItems(localDir, servers), ...judgeItems(localDir, servers),
            ...imageItems(localDir, config), ...sparseItems(localDir), ...programItems(localDir, servers, config)];
    } finally { measuring = null; }
    const list = { items, disks: disksOf(items, deps), totalBytes: items.reduce((sum, item) => sum + item.bytes, 0), settings: { launch: context.launch, imageRaw: context.imageRaw ?? null, pulled: context.pulled || [] } };
    return Object.defineProperty(list, 'sizes', { value: sizes }); // not handed on (JSON): for a list made again in the same operation (listRemade)
}
/**
 * The list again after an operation changed the items `changed` (ids of `list`, made in the same operation): what is on the disk read
 * again, but only the places of the changed items and the places new since `list` measured (R16: a model of some GB that did not
 * change is not measured again).
 */
function listRemade(list, changed, deps, context) {
    const places = list.items.filter((item) => changed.includes(item.id)).flatMap((item) => (item.files && item.files.length ? item.files : [item.dir])).filter(Boolean);
    const touched = (at) => places.some((place) => at === place || at.startsWith(place + path.sep));
    const known = new Map([...(list.sizes || [])].filter(([at]) => !touched(at)));
    return installedList({ ...deps, known }, context);
}
/** The context of a list's `settings` (installedList): launch.json and the image server's settings as that list read them. */
function contextOf(settings) {
    return { launch: settings.launch, servers: settings.launch.servers, config: settings.imageRaw ? imageServer.readConfig(settings.imageRaw) : null, imageRaw: settings.imageRaw || undefined, pulled: settings.pulled || [] };
}
/**
 * The list after a removal, made from the one it chose from (R16: no folder measured again): the items removed out; a shared part
 * goes when none that shares it is left, and is the one left's own when one is; the programs' states from the folders left and the
 * settings as the removal left them (`context`); each disk asked again for its room when something went.
 */
function listAfter(list, removed, context, deps) {
    const gone = new Set(removed);
    const kept = list.items.filter((item) => !gone.has(item.id)).map((item) => ({ ...item, parts: [...item.parts] }));
    const byId = new Map(kept.map((item) => [item.id, item]));
    const items = kept.filter((item) => {
        if (item.kind !== 'part') return true;
        item.sharedBy = item.sharedBy.filter((id) => !gone.has(id));
        if (item.sharedBy.length > 1) return true;
        const owner = item.sharedBy.length ? byId.get(item.sharedBy[0]) : null;
        if (owner) { owner.bytes += item.bytes; owner.parts = owner.parts.filter((id) => id !== item.id); }
        return false;
    });
    const inUse = programsInUse(deps.localDir, context.servers, context.config);
    for (const kind of ['llama', 'sd']) {
        const programs = items.filter((item) => item.kind === kind);
        const roots = [...new Set(programs.map((item) => path.dirname(item.dir)))];
        for (const root of roots) {
            const here = programs.filter((item) => path.dirname(item.dir) === root);
            const states = versionStates(here.map((item) => path.basename(item.dir)), (name) => inUse(path.join(root, name)));
            for (const item of here) { item.version = states.get(path.basename(item.dir)); item.inUse = item.version === 'used'; }
        }
    }
    return { items, disks: removed.length ? disksOf(items, deps) : list.disks, totalBytes: items.reduce((sum, item) => sum + item.bytes, 0) }; // nothing went: the disks as asked (R16)
}

/** A removal refused (the item is not there, goes only with another, or a server runs from it): `key` names it in the window's words. */
class RemoveError extends Error {
    constructor(key, id) { super(key + ': ' + id); this.key = key; this.id = id; }
}
/** The items chosen, checked: each is on the list, none is a shared part alone or a program a server runs from. */
function chosenItems(list, ids) {
    return [...new Set(ids)].map((id) => {
        const item = list.items.find((one) => one.id === id);
        if (!item) throw new RemoveError('installedErrorGone', id);
        if (item.kind === 'part') throw new RemoveError('installedErrorShared', id);
        if (item.version === 'used') throw new RemoveError('installedErrorProgramUsed', id);
        return item;
    });
}

/**
 * A server of launch.json by its key (the removal's and the update's, updates.js): whether it runs, stopped, started (`started`:
 * also when `again` though it seems to run, then waited for until it answers), taken out of start-all (the tests give their own tools).
 */
function serverOf(key, io) {
    const tools = launchTools(io.deps, { localDir: io.localDir, launchKey: key, logError: io.logError });
    const file = io.launch || tools.readLaunch(); // R16: launch.json as the operation read it (io.launch), else read once here
    const current = file ? file.servers[key] || null : null;
    const entry = () => current;
    const resolved = (one) => launch.resolveEntry(one, { localDir: io.localDir });
    const running = async (one) => (io.deps.serverRunning ? io.deps.serverRunning(one) : (await (io.deps.state || launch.state)(resolved(one))).running);
    return {
        entry,
        async stopped() { const one = entry(); if (!one || !(await running(one))) return false; await tools.stopEntry(one); return true; },
        start() { const one = entry(); if (one) tools.startEntry(one); },
        async started(again = false) {
            const one = entry();
            if (!one) return true;
            if (again || !(await running(one))) tools.startEntry(one);
            return (io.deps.waitHealthy || launch.waitHealthy)(resolved(one), { timeoutMs: io.deps.waitMs || 180000 });
        },
        remove: () => (io.dropped ? io.dropped.push(key) : tools.removeLaunch()), // R16: in a removal, out with the others in one write (removeItems)
    };
}
/** The files or folders `paths` off the disk (with their server stopped), and its start-all entry out when `whole`; started again if it ran and stays. */
async function removedWithServer(key, paths, whole, io) {
    const server = serverOf(key, io);
    const ran = await server.stopped();
    for (const one of paths) io.remove(one);
    if (whole) server.remove();
    else if (ran) server.start();
}

/** The speech AI's sizes off the disk; the presets written again from the files left (none left: the server out of start-all). */
async function removeSpeech(items, io) {
    const server = serverOf(speechServer.LAUNCH_KEY, io);
    const ran = await server.stopped();
    for (const item of items) io.remove(item.dir);
    const left = io.list.items.filter((item) => item.kind === 'speech' && !items.includes(item)).length; // from the list it chose from (R16: not measured again)
    const presets = path.join(io.localDir, speechServer.SERVER_FOLDER, speechServer.PRESET_FILE);
    if (!left) { io.remove(presets); server.remove(); return; }
    io.writeFile(presets, speechServer.presetText(llm.SIZES, llm.MODELS, { localDir: io.localDir }));
    if (ran) server.start();
}
/**
 * Ollama's models removed by Ollama (DELETE /api/delete: a file another tag shares stays), together: one refused is said and the
 * others go on, and those removed go out of the record in one write (R16). The ones not removed ([{ id, key }]).
 */
async function removeOllama(items, io) {
    const failed = [], gone = [];
    for (const item of items) {
        try { await ollamaRemoved(item, io); gone.push(item.tag); }
        catch (error) {
            if (!(error instanceof RemoveError)) throw error;
            io.logError('ERROR: ' + error.message);
            failed.push({ id: item.id, key: error.key });
        }
    }
    if (gone.length) ollamaPull.forgetPulled(io.localDir, gone, io.context.pulled); // the record as the list read it (R16)
    return failed;
}
/** One model removed by Ollama, or a RemoveError saying why not. */
async function ollamaRemoved(item, io) {
    let response;
    try { response = await io.fetchImpl(io.ollamaBase + '/api/delete', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: item.tag }), signal: AbortSignal.timeout(60000) }); }
    catch { throw new RemoveError('installedErrorOllamaDown', item.id); }
    if (!response.ok && response.status !== 404) throw new RemoveError('installedErrorOllamaRefused', item.id);
    if (fs.existsSync(diskSpace.manifestOf(item.tag, item.dir))) throw new RemoveError('installedErrorOllamaKept', item.id); // the Ollama that answered does not use this folder
    io.log('Ollama removed ' + item.tag + '.');
}
/** The image models through the image server's one removal (setup-local-image.js removeModels); left-over files off the disk. */
async function removeImages(items, io) {
    const names = items.filter((item) => item.kind === 'image').map((item) => item.id.slice('image:'.length));
    const dropLaunch = { removeLaunchEntry: () => io.dropped.push(image.LAUNCH_KEY) }; // R16: out of launch.json with the others (removeItems)
    const imageRead = { config: io.context.config, raw: io.context.imageRaw }; // read once for the removal (R16); as written after it (removeModels)
    io.imageRead = imageRead;
    if (names.length && (await image.removeModels(names, image.removalIo({ ...io.deps, ...dropLaunch, imageRead, localDir: io.localDir, log: io.log, logError: io.logError, deleteFile: io.remove }))) !== 0) throw new RemoveError('installedErrorImage', names.join(', '));
    for (const item of items.filter((one) => one.kind === 'file')) io.remove(item.files[0]);
}
/** The Embedding of pictures: its files; the server goes from start-all when it ran this size. */
async function removeVl(items, io) { // its sizes together: the server stopped once (R16); out of start-all when the one it serves goes
    await removedWithServer(vl.LAUNCH_KEY, items.flatMap((item) => item.files), items.some((item) => item.serving), io);
}
const REMOVERS = {
    speech: removeSpeech, ollama: removeOllama, image: removeImages, vl: removeVl,
    judge: (items, io) => removedWithServer(judge.LAUNCH_KEY, items.map((item) => item.dir), true, io),
    sparse: (items, io) => removedWithServer(sparse.LAUNCH_KEY, ['venv', 'hf-cache'].map((name) => path.join(sparse.installDir(io.localDir), name)), true, io),
    llama: async (items, io) => { for (const item of items) io.remove(item.dir); },
    sd: async (items, io) => { for (const item of items) io.remove(item.dir); },
};
/** The remover of an item's kind (a left-over file of the image server's goes with its models). */
const removerKind = (item) => (item.kind === 'file' ? 'image' : item.kind);
/** The kinds removed together (one server's settings written once); the others one by one, so that one refused leaves the rest removed. */
const TOGETHER = new Set(['speech', 'ollama', 'image', 'vl', 'judge', 'sparse']);
/** The items in the order of REMOVERS, in batches: a kind's items together, or one by one. */
function batchesOf(chosen) {
    return Object.keys(REMOVERS).flatMap((kind) => {
        const items = chosen.filter((item) => removerKind(item) === kind);
        if (!items.length) return [];
        return TOGETHER.has(kind) ? [items] : items.map((item) => [item]);
    });
}

/** The tools of a removal: this PC's, or the tests' (`deps`: localDir, fetch, log, logError, and launch.json's tools as local-server-setup.js launchTools takes them). */
function removalIo(deps) {
    const lines = [];
    const log = deps.log || ((line) => lines.push(line));
    return {
        deps, lines, log, logError: deps.logError || ((line) => lines.push(line)),
        localDir: deps.localDir || LOCAL_DIR, fetchImpl: deps.fetch || fetch, ollamaBase: deps.ollamaBase || qwen.serverUrl(deps.env), // R13: the one rule of OLLAMA_HOST
        remove: deps.remove || ((one) => fs.rmSync(one, { recursive: true, force: true })),
        writeFile: deps.writeFile || ((file, text) => fs.writeFileSync(file, text, 'utf8')),
    };
}
/**
 * The items `ids` removed (a removal of the window's list): { ok, removed, failed: [{ id, key }], lines }, then the list as it is
 * after it. Kinds are removed one after another; one that fails is said by its key and the others go on.
 */
async function removeItems(ids, deps = {}, given = null) {
    const io = removalIo(deps);
    // R16: `given`, the list Akane Chat made just before for the same removal, with launch.json and the image server's settings as it read them
    const context = given && given.settings ? contextOf(given.settings) : installedContext(io.localDir);
    const list = given || installedList({ ...deps, localDir: io.localDir }, context);
    Object.assign(io, { context, list, launch: context.launch, dropped: [] });
    const chosen = chosenItems(list, ids);
    const removed = [], failed = [];
    for (const items of batchesOf(chosen)) {
        try {
            const refused = (await REMOVERS[removerKind(items[0])](items, io)) || []; // a remover of several says those it did not remove (Ollama's)
            failed.push(...refused);
            removed.push(...items.filter((item) => !refused.some((one) => one.id === item.id)).map((item) => item.id));
        }
        catch (error) {
            if (!(error instanceof RemoveError)) throw error;
            io.logError('ERROR: ' + error.message);
            failed.push(...items.map((item) => ({ id: item.id, key: error.key })));
        }
    }
    if (io.dropped.length) launchTools(deps, { localDir: io.localDir, logError: io.logError }).writeLaunchAll({}, { remove: io.dropped, current: io.launch }); // one write
    const after = { ...context, config: io.imageRead ? io.imageRead.config : context.config }; // the image server's settings as the removal wrote them
    return { ok: !failed.length, removed, failed, lines: io.lines, list: listAfter(list, removed, after, { ...deps, localDir: io.localDir }) };
}

module.exports = { LOCAL_DIR, bytesUnder, manifestFiles, serverOf, installedContext, installedList, listRemade, listAfter, programsInUse, versionStates, versionOf, removeItems, RemoveError, tagOfManifest };
