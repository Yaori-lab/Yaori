'use strict';
// v0.8.19.195: before the window's setup runs, whether the disks where the AI models go have room for what was chosen (Ollama's
// models: servers/local/ollama/models, on Linux the models folder of Ollama's own service, /usr/share/ollama/.ollama/models,
// except the models on every GPU; a model in several files is joined in servers/local/llm-files first): the local LLMs (the
// candidates, a shipped model on every GPU) and Qwen3-Embedding. A model Ollama already has needs nothing; a model in several
// files needs twice its size (the parts and the joined file, then the joined file and Ollama's copy). Less free space than
// that: the setup is refused before anything is downloaded; less than that and SPARE_BYTES more: it goes on with a warning.
// T162: Qwen3-VL-Embedding's files too (servers/local/vl-embedding/models; nothing when its model file is there).
// T73: a shipped speech model on one GPU, llama-server's files (servers/local/speech-llm/models/<size>), not Ollama's.
// T307: and in llm-files the largest file of a model Ollama pulls (Yaori downloads it there, then hands it to Ollama: handoffItems; the 0.9.73.6 audit A736-02: at its peak, less what an interrupted run left).
// Plain JavaScript, English text only.
const fs = require('node:fs');
const path = require('node:path');
const llmCatalog = require('./llm-catalog.js');
const place = require('./ollama-place.js');
const downloads = require('./downloads.js'); // A736-02: how it takes a large file (SEGMENT_MIN_BYTES, SEGMENTS)
const speechServer = require('./speech-llm-server.js'); // T73 (R13): which server a model is on (serverOf)

const LOCAL_DIR = path.resolve(__dirname, '..');
const SPARE_BYTES = 1024 ** 3;
const LINUX_SERVICE_MODELS = '/usr/share/ollama/.ollama/models';

/** "639 MB", "2.5 GB" (as the setups write a download's size) in bytes; 0 when it is not a size. */
function bytesOf(text) {
    const match = /^([\d.]+)\s*([KMGT])B$/iu.exec(String(text || '').trim());
    return match ? Math.round(Number(match[1]) * { K: 1e3, M: 1e6, G: 1e9, T: 1e12 }[match[2].toUpperCase()]) : 0;
}
/** Where an Ollama tag ("hf.co/<repo>:<quant>", "<name>:<tag>", "<namespace>/<name>") comes from: { where: [server, ...name], version }. */
function registryOf(tag) {
    const [name, version = 'latest'] = String(tag).split(':');
    const parts = name.split('/');
    return { where: parts[0] === 'hf.co' ? parts : parts.length > 1 ? ['registry.ollama.ai', ...parts] : ['registry.ollama.ai', 'library', name], version };
}
/** The manifest Ollama keeps for a model it has, under its models folder. */
function manifestOf(tag, modelsDir) {
    const { where, version } = registryOf(tag); // T307: the one rule (ollama-blobs.js reads the same manifest from its server)
    return path.join(modelsDir, 'manifests', ...where, version);
}
/** The folders a model goes to: Ollama's (`ollama`: of the product, `service`: of this PC's Ollama) and llm-files. */
function foldersOf(localDir, platform) {
    const own = place.ollamaModelsDir(localDir);
    return { own, ollama: platform === 'linux' ? LINUX_SERVICE_MODELS : own, files: path.join(localDir, 'llm-files'), local: localDir };
}
/** One candidate to make room for: { label, tag, models (Ollama's folder it goes to), dir (the folder its bytes are on), bytes (the most it takes), download (T305: its files) }. */
function catalogItem(entry, models, folders) {
    const split = Boolean(entry.install.split);
    return { label: entry.name, tag: llmCatalog.installTag(entry), models, dir: split ? folders.files : models, bytes: Math.round(entry.sizeGB * 1e9) * (split ? 2 : 1), download: Math.round(entry.sizeGB * 1e9) }; // T305: bytes = the room it takes while joined, download = the files
}
/** v0.8.19.199: the models of every GPU: the candidates chosen for the balancer, else the shipped model of its size. */
function llmIdsOf(choice) { return Array.isArray(choice.candidates) && choice.candidates.length ? choice.candidates.map(String) : ['builtin-' + choice.size]; }
/** The models the window's choices download (llm: a shipped model on every GPU; catalog: the candidates; embedding: Qwen3-Embedding). */
function chosenModels(choices, embeddingModels, folders) {
    const c = choices || {};
    const on = (part) => Boolean(c[part] && c[part].enabled);
    const entries = (ids) => ids.map((id) => llmCatalog.entryOf(String(id))).filter((entry) => entry && llmCatalog.installable(entry));
    const speech = (entry) => speechServer.serverOf(entry.install.builtin, c).llamaServer; // T73 (R13): llama-server's files
    const models = [
        ...entries(on('llm') ? llmIdsOf(c.llm) : []).flatMap((entry) => (speech(entry) ? speechItems(entry, folders) : [catalogItem(entry, folders.own, folders)])), // every GPU: the product's folder
        ...entries(on('catalog') && Array.isArray(c.catalog.ids) ? c.catalog.ids : []).flatMap((entry) => (speech(entry) ? speechItems(entry, folders) : [catalogItem(entry, folders.ollama, folders)])),
    ];
    const embedding = on('embedding') ? embeddingModels[c.embedding.size] : null;
    if (embedding) models.push({ label: embedding.label, tag: embedding.tag, models: folders.ollama, dir: folders.ollama, bytes: bytesOf(embedding.download) });
    return [...models, ...vlEmbeddingItems(c, on, folders), ...decisionItems(on, folders)];
}
/**
 * T73: a shipped speech model's files on one GPU (servers/local/speech-llm/models/<size>), each counted while it is not there.
 * T245 (A28-02): its two files apart, as llama-server's setup downloads them (speech-llm-server.js filesOf, R13): the model file and its
 * vision part (mmproj; its size is the catalog's mmprojBytes, the rest of the shipped row's download is the model file), so a setup cut
 * off after the model file still counts the vision part it lacks, and one with the vision part only counts the model file.
 */
function speechItems(entry, folders) {
    const llm = require('./setup-local-llm.js');
    const size = entry.install.builtin, model = llm.MODELS[size], files = speechServer.filesOf(model), dir = speechServer.modelDir(size, folders.local);
    const vision = Number(model.gguf.mmprojBytes) || 0, total = bytesOf(model.download);
    return [{ label: entry.name, present: path.join(dir, files.model.saveAs), dir, bytes: Math.max(total - vision, 0) },
        { label: entry.name, present: path.join(dir, files.mmproj.saveAs), dir, bytes: vision }];
}
/** T162: Qwen3-VL-Embedding's files ({ label, present: its model file, which says it is here, dir, bytes }), when it is chosen. */
function vlEmbeddingItems(c, on, folders) {
    if (!on('vlEmbedding')) return [];
    const vl = require('./setup-qwen-vl-embedding.js');
    const size = vl.SIZES.includes(c.vlEmbedding.size) ? c.vlEmbedding.size : vl.DEFAULT_SIZE;
    return [{ label: vl.MODELS[size].label, present: vl.modelPath(size, folders.local), dir: path.dirname(vl.modelPath(size, folders.local)), bytes: bytesOf(vl.MODELS[size].download) }];
}
/** T131: the decision model's file (servers/local/decision-judge/models), counted while it is not there. */
function decisionItems(on, folders) {
    if (!on('decision')) return [];
    const judge = require('./setup-decision-judge.js');
    return [{ label: judge.MODEL.label, present: judge.modelPath(folders.local), dir: path.dirname(judge.modelPath(folders.local)), bytes: bytesOf(judge.MODEL.download) }];
}
/** The nearest folder of `dir` that is there (the disk it will be on). */
function existingDir(dir, exists) {
    let at = path.resolve(dir);
    while (!exists(at) && path.dirname(at) !== at) at = path.dirname(at);
    return at;
}
/** The bytes free for this user on the disk of `dir` (null when the system does not say). */
function freeOn(dir, statfs) { return diskRoom(dir, statfs).freeBytes; }
/** T311: the disk of `dir`, asked once: the bytes free for this user and its size (null each when the system does not say). */
function diskRoom(dir, statfs) {
    try { const stat = statfs(dir); return { freeBytes: Number(stat.bavail) * Number(stat.bsize), sizeBytes: Number(stat.blocks) * Number(stat.bsize) }; } catch { return { freeBytes: null, sizeBytes: null }; }
}

/**
 * Whether the disks take the models chosen: one answer per disk ({ level: "ok" | "tight" (less than SPARE_BYTES left after
 * them) | "short" (not enough) | "unknown" (the system does not say), needBytes, freeBytes, dir, models }), the worst first.
 * Disks are told apart by the device of their nearest folder that is there. `deps` for the tests: localDir, platform, exists,
 * statfs, stat, embeddingModels.
 */
function diskCheck(choices, deps = {}) {
    const exists = deps.exists || fs.existsSync;
    const folders = foldersOf(deps.localDir || LOCAL_DIR, deps.platform || process.platform);
    const missing = chosenModels(choices, deps.embeddingModels || require('./setup-qwen-embedding.js').MODELS, folders).filter((model) => !exists(model.present || manifestOf(model.tag, model.models)));
    const keptOf = deps.keptOf || ((model) => bytesIn(pullDirOf(pullRootOf(folders), model.tag))); // A736-02: what an interrupted run left of it
    const models = handoffItems(missing, folders, keptOf).concat(deps.extra || []); // T162: present; T305: `extra`, what else the run downloads ([Auto setup]: llama.cpp's build)
    const disks = new Map();
    for (const model of models) {
        const dir = existingDir(model.dir, exists);
        const key = deviceOf(dir, deps.stat || fs.statSync);
        if (!disks.has(key)) disks.set(key, { dir, models: [] });
        disks.get(key).models.push(model);
    }
    for (const disk of disks.values()) { // A736-02: the room in llm-files on the disk of Ollama's copy (handoffItems); the answer without the links
        disk.models = disk.models.map((item) => roomOn(item, disk.models));
    }
    return [...disks.values()].map((disk) => answerOf(disk, deps.statfs || fs.statfsSync)).sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
}
/**
 * T307: a model Ollama pulls has its files downloaded by Yaori into llm-files first (ollama-blobs.js), each removed once Ollama has
 * its copy, one model at a time: room there for the model that takes the most (none when no such model is missing). The 0.9.73.6
 * audit's A736-02: at its peak, a file taken in segments (downloads.js) is the file and one segment (each segment is added to it,
 * then removed); what an interrupted run left in the model's own folder (`keptOf`: llm-files/pull/<its tag>, continued by the next
 * run) is on the disk already: it is taken off that model, there and from its download. On the disk of Ollama's copy too, the peak
 * is the file and that copy: there the file alone is added, model by model (`each`, diskCheck).
 */
function handoffItems(missing, folders, keptOf = () => 0) {
    const pulled = missing.filter((model) => model.tag && model.dir === model.models);
    if (!pulled.length) return missing;
    const kept = new Map(pulled.map((model) => [model, Math.min(model.bytes, keptOf(model))]));
    const most = (bytesOf) => Math.max(...pulled.map((model) => Math.max(0, bytesOf(model) - kept.get(model))));
    const shown = missing.map((model) => (kept.get(model) ? { ...model, download: model.bytes - kept.get(model) } : model));
    // each model's most: its peak, or on the disk of its own copy the file alone (diskCheck chooses, disk by disk)
    const each = pulled.map((model) => ({ model: shown[missing.indexOf(model)], peak: Math.max(0, peakOf(model.bytes) - kept.get(model)), file: Math.max(0, model.bytes - kept.get(model)) }));
    return [...shown, { label: each.reduce((big, one) => (one.peak > big.peak ? one : big)).model.label, dir: folders.files, bytes: most((model) => peakOf(model.bytes)), download: 0, each }]; // room only: nothing more is downloaded
}
/** A736-02: an item as it counts on a disk with `models` on it: llm-files' room (`each`) is, model by model, the file where its own copy is there too, else its peak; the most of them. */
function roomOn(item, models) {
    if (!item.each) return item;
    const { each, ...room } = item;
    const counted = each.map((one) => ({ label: one.model.label, bytes: models.includes(one.model) ? one.file : one.peak }));
    const top = counted.reduce((big, one) => (one.bytes > big.bytes ? one : big)); // named by the model that takes the most there
    return { ...room, label: top.label, bytes: top.bytes };
}
/** A736-02: the most a file of `bytes` takes while downloads.js takes it (in segments, segmentCount: the file and one segment). */
function peakOf(bytes) {
    const count = downloads.segmentCount(bytes, downloads.SEGMENTS);
    if (count < 2) return bytes;
    let segment = 0;
    for (let i = 0; i < count; i++) { const { start, end } = downloads.segmentRange(bytes, i, count); segment = Math.max(segment, end - start + 1); }
    return bytes + segment;
}
/** T307, A736-02: the one place of the downloads the setup hands to Ollama (llm-files/pull), under `folders` (foldersOf). */
function pullRootOf(folders) {
    return path.join(folders.files, 'pull');
}
/** A736-02: the folder in which Yaori downloads a model's files before handing them to Ollama (`under`: llm-files/pull). */
function pullDirOf(under, tag) {
    return path.join(under, String(tag).replace(/[^A-Za-z0-9._-]/gu, '_'));
}
/** A736-02: the bytes of the files in a folder, not in its folders (0: none, no folder, or not readable; `listDir`: the sizes, for the tests). */
function bytesIn(dir, listDir = null) {
    try { return listDir ? listDir(dir).reduce((sum, size) => sum + size, 0) : bytesUnder(dir, 1); } catch { return 0; }
}
/**
 * The one count of bytes on the disk (R13): the files under `dir` down to `depth` folders (a file: its own; nothing there: 0).
 * Links are not followed; an error other than "not there" is thrown (T311: the list says a folder it cannot read, R10).
 */
function bytesUnder(dir, depth = Infinity) {
    let stat;
    try { stat = fs.lstatSync(dir); } catch (error) { if (error.code === 'ENOENT') return 0; throw error; }
    if (!stat.isDirectory()) return stat.isFile() ? stat.size : 0;
    return depth > 0 ? fs.readdirSync(dir).reduce((sum, name) => sum + bytesUnder(path.join(dir, name), depth - 1), 0) : 0;
}
const LEVELS = ['short', 'tight', 'unknown', 'ok'];
/** A folder's disk (its device; the folder itself when the system does not say). */
function deviceOf(dir, stat) {
    try { return 'dev:' + stat(dir).dev; } catch { return dir; }
}
function answerOf(disk, statfs) {
    const needBytes = disk.models.reduce((sum, model) => sum + model.bytes, 0);
    const freeBytes = freeOn(disk.dir, statfs);
    const downloadBytes = disk.models.reduce((sum, model) => sum + (model.download ?? model.bytes), 0); // T305: what is downloaded (needBytes: the most it takes)
    return { level: levelOf(needBytes, freeBytes), needBytes, downloadBytes, freeBytes, dir: disk.dir, models: [...new Set(disk.models.map((model) => model.label))], sizes: sizesOf(disk.models) }; // T245: a model's two files, one name
}
/** T305: what each model downloads on this disk ({ label, bytes }: a model's files under its one name). */
function sizesOf(models) {
    const bytes = new Map();
    for (const model of models) bytes.set(model.label, (bytes.get(model.label) || 0) + (model.download ?? model.bytes));
    return [...bytes].map(([label, sum]) => ({ label, bytes: sum }));
}
function levelOf(needBytes, freeBytes) {
    if (!needBytes) return 'ok';
    if (freeBytes === null) return 'unknown';
    return freeBytes < needBytes ? 'short' : freeBytes < needBytes + SPARE_BYTES ? 'tight' : 'ok';
}
/** Bytes as GB with one decimal ("12.3"). */
function gb(bytes) { return (Math.round(bytes / 1e8) / 10).toFixed(1); }

module.exports = { llmIdsOf, LOCAL_DIR, SPARE_BYTES, LINUX_SERVICE_MODELS, LEVELS, bytesOf, registryOf, manifestOf, foldersOf, handoffItems, roomOn, peakOf, pullRootOf, pullDirOf, bytesIn, bytesUnder, catalogItem, chosenModels, existingDir, freeOn, diskRoom, diskCheck, deviceOf, answerOf, levelOf, gb };
