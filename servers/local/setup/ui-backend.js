'use strict';
// v0.8.15.154 (the local LLM's installation and setup in a ZIP apart from the product, with a window like the update's and checkboxes instead of command-line options such as /lan): the backend of the setup window (v0.8.19.204: Yaori's own window in the browser, "Add local AI models"; the Windows Forms window and the terminal's questions are gone). It was first the backend of that window and of questions in a
// terminal. The window only shows choices and results; what this PC has, what is run and what
// Yaori needs afterwards are decided here, so they can be tested without Windows. The setups themselves are the
// command-line ones (setup-qwen-embedding.js and the others), run one after another with --yes: the choices made in the window
// are the answers.
//
//   node ui-backend.js detect <result.json> [ui language]
//   node ui-backend.js run <choices.json> <log file> <result.json> [ui language]
//   node ui-backend.js devices <program|""> <result.json> [ui language]   (v0.8.19.4: the GPUs the stable-diffusion.cpp program sees; "" = the image server's)
//   node ui-backend.js image-server <remove|try> <model|GPU> <result.json> [ui language]   (v0.8.19.207: a model out of this PC's image server; a test picture on one of its GPUs)
//   node ui-backend.js installed <result.json> [ui language]   (what Yaori's setups put on this PC, installed.js installedList)
//   node ui-backend.js remove <choices.json> <result.json> [ui language]   ({ ids, list }: those items off the disk and out of their servers, installed.js removeItems)
//   node ui-backend.js updates <result.json> [ui language]   (T311: each thing's version now and the latest, updates.js checkUpdates; nothing is changed)
//   node ui-backend.js recover <result.json>   (T311: after an update that did not end, the model files kept beside put back, updates.js recoverKept)
//   node ui-backend.js rollback <id> <result.json> [ui language]   (T311: a program back to its previous version, updates.js rollBack)
//
// detect: { platform, gpus[{index,name,memoryMiB}], ollama, docker, lan[], installer, recommended{...}, summary[] }
// devices: { ok, program, devices[{name,description}], text } (v0.8.19.4; nothing is changed)
// image-server: { ok, action, lines[] } (v0.8.19.207; the lines are what the image server's setup said)
// updates: { at, rows[], needBytes, freeBytes }; rollback: { ok, key?, from, to, list }; a run with choices.update: also updated[{ id, ok, from, to, restored }] and list (the list after it)
// installed: { items[], disks[], totalBytes }; remove: { ok, removed[], failed[{ id, key }], lines[], list } (key: the window's word of why)
// run:    { ok, again, steps[{id,title,ok,again,code}], urls[{label,url}], title, message, logFile }. While it runs, the log file
//         gets every line the setups print, and <log file>.progress the line a download is updating (overwritten).
const childProcess = require('node:child_process');
const crypto = require('node:crypto'); // T104: the id of the plan agreed to
const fs = require('node:fs');
const path = require('node:path');
const { PRODUCT_LANGUAGES, productLanguageOf } = require('./product-languages.cjs');
const qwen = require('./setup-qwen-embedding.js');
/** The size of Qwen3-Embedding the window's choices mean when they name none (planSteps, the URLs and, T309, the placement: one value). */
const EMBEDDING_DEFAULT_SIZE = '4b';
const llm = require('./setup-local-llm.js');
const speechServer = require('./speech-llm-server.js'); // T73: the speech AI of one GPU on llama-server
const searxng = require('./setup-searxng.js');
const sparse = require('./setup-bge-m3-sparse.js');
const vlEmbedding = require('./setup-qwen-vl-embedding.js'); // T162: the Embedding of pictures (Qwen3-VL-Embedding on llama-server)
const decisionJudge = require('./setup-decision-judge.js'); // T131: the judge of how a Character answers (a decision model on llama-server)
const gpuPlacement = require('./gpu-placement.js'); // T309: every local AI on a GPU that holds it, decided in one place
const balancerImages = require('./balancer-images.js'); // v0.8.19.205
const localLaunch = require('./local-launch.js'); // v0.8.22.15: the list of the local servers, through its own check
const storedFile = require('./stored-file.cjs'); // v0.8.20.14 (R10): the one entry for reading stored data
const layout = require('./install-layout.js'); // T164: where the UI languages the user adds are
const gpuDetect = require('./gpu-detect.js'); // v0.8.22.16: the makers' names, for the description of the kept diagnosis
const image = require('./setup-local-image.js'); // v0.8.15.172
const catalog = require('./model-catalog.js'); // v0.8.15.173
const llmCatalog = require('./llm-catalog.js');
const llamaCpp = require('./llama-cpp-release.js'); // T73 (R13): llama.cpp's license, one place
const llamaServer = require('./llama-server-setup.js'); // T304: the build a llama-server setup runs, read back for the window
const reach = require('./reach.js'); // T329: whether the places a plan takes from are reached now
const licenseTexts = require('./license-texts.js'); // T305: the full texts of the licenses, for [Auto setup]
const diskSpace = require('./disk-space.js'); // v0.8.19.195 // v0.8.19.161: the local LLM candidates of each language
const { lanAddresses, networkInterfaces, neutralFolder, proxySettings, runCapture, runQuiet, writeWithFolder } = require('./local-server-setup.js');

const HERE = __dirname;
const PACKAGE_ROOT = path.resolve(HERE, '..');
const VERSION = storedFile.requiredStoredObject(path.join(HERE, 'package.json')).version;
const EMBEDDING_SIZES = qwen.SIZES;
const LLM_SIZES = llm.SIZES;
const { OLLAMA_PORT } = speechServer; // T73 (R13): the port beside llama-server's, where speechServer.serverOf puts it
const STEP_ORDER = ['embedding', 'sparse', 'vlEmbedding', 'llm', 'catalog', 'decision', 'image', 'search']; // T131: decision; v0.8.15.172: image; v0.8.19.161: catalog (the candidates chosen, one step each); T162: vlEmbedding
const SCRIPTS = { embedding: 'setup-qwen-embedding.js', sparse: 'setup-bge-m3-sparse.js', vlEmbedding: 'setup-qwen-vl-embedding.js', llm: 'setup-local-llm.js', catalog: 'setup-catalog-llm.js', decision: 'setup-decision-judge.js', image: 'setup-local-image.js', search: 'setup-searxng.js' };
const IMAGE_BACKENDS = require('./image-server.js').BACKENDS;
const setupState = require('./setup-state.js'); // T305: the options and each part's last run, kept for the window
const installed = require('./installed.js'); // what is on this PC, and its removal
const ollamaPull = require('./ollama-pull.js'); // T311: the Ollama models an update fetches again (UPDATE_ENV)
const ollamaBlobs = require('./ollama-blobs.js'); // T329: Ollama's registry, the address its downloads use
const updates = require('./updates.js'); // T311: [Check for updates], an update's run, [Go back to the previous version]

/** UI strings: i18n/<lang>.json over English; lang may be "ja-JP", "pt-BR", "zh-Hant-TW"... (as the update window). */
function loadStrings(language, i18nDir = path.join(HERE, 'i18n')) {
    const read = (code) => storedFile.storedJson(path.join(i18nDir, code + '.json'), storedFile.storedObject); // v0.8.20.14 (R10): null only when there is no such language
    const english = read('en') || {};
    // v0.8.22.102 (T84, R13): the language as everywhere (product-languages.cjs); none of them, or none written: English
    const code = productLanguageOf(language);
    const bundle = userStrings(language, i18nDir) || (code ? read(code) : null);
    if (bundle) return { ...english, ...bundle };
    return english;
}

/**
 * T164: the words a UI language the user added has for this screen (null when it has none: the product's, else English). A language
 * the user added is a folder with its language.json (as the servers read it, src/ui-languages.ts); its words are at the place of the
 * product's, from the root. A file of it that cannot be read is an error naming it (R10). A product language is none the user added
 * (T246: its words are the product's; a folder of its name is not read), as the servers take it (src/ui-languages.ts).
 */
function userStrings(language, i18nDir) {
    const code = String(language || '');
    if (!/^[A-Za-z0-9-]{2,20}$/u.test(code) || PRODUCT_LANGUAGES.some((product) => product.toLowerCase() === code.toLowerCase())) return null;
    try { new Intl.Locale(code); } catch { return null; } // a language tag, as the servers take a folder's name (src/ui-languages.ts)
    const root = layout.installRootFrom(path.join(HERE, '..'));
    const folder = path.join(layout.uiLanguagesDir(root), code);
    if (!storedFile.storedJson(path.join(folder, 'language.json'), (value) => uiLanguageOf(value, code))) return null;
    return storedFile.storedJson(path.join(folder, path.relative(root, i18nDir), code + '.json'), storedFile.storedObject);
}

/** For a shape: a UI language the user added (language.json: code, name, dir), as the servers read it (src/ui-languages.ts); else the reason is thrown. */
function uiLanguageOf(value, folder) {
    const language = storedFile.storedObject(value);
    if (typeof language.code !== 'string' || typeof language.name !== 'string' || !['ltr', 'rtl'].includes(language.dir)) throw new Error('not a UI language ({ code, name, dir: "ltr" | "rtl" })');
    if (language.code !== folder) throw new Error(`"code" is not the folder's name (${folder})`);
    return language;
}

function format(text, values = {}) {
    return String(text == null ? '' : text).replace(/\{([A-Za-z0-9_]+)\}/gu, (match, name) => (Object.hasOwn(values, name) ? String(values[name]) : match));
}

/**
 * T267: the memory (MiB) the largest GPU can give a model: its own memory, or on a Mac (Apple silicon, whose GPU has no memory
 * of its own) the share of the unified memory the GPU may take (llm-catalog.js memoryOf: kind "unified"), so that a Mac with
 * much memory is offered the larger models.
 */
function gpuMemoryFor(gpus, memory) {
    const own = gpus.reduce((most, gpu) => Math.max(most, Number.isFinite(gpu.memoryMiB) ? gpu.memoryMiB : 0), 0);
    return memory && memory.kind === 'unified' ? Math.max(own, memory.budgetMiB) : own;
}

/**
 * A61-02 (the audit of 0.9.61: an 8 GB Mac was offered every image model, a 12 GB one first): the memory a model may take on one
 * GPU (MiB), or null when it is not known: its own memory, else on a Mac (Apple silicon) the GPU's share of the unified memory
 * (memoryOf's "unified"), the same budget the speech models are offered by (gpuMemoryFor).
 */
function gpuBudgetMiB(gpu, memory) {
    if (Number.isFinite(gpu.memoryMiB)) return gpu.memoryMiB;
    return memory && memory.kind === 'unified' && gpu.vendor === 'apple' ? memory.budgetMiB : null;
}
/** A61-02: the GPUs as the window and Yaori's screens get them: each with budgetMiB (gpuBudgetMiB), which narrows the image models. */
function gpusForWindow(gpus, memory) { return gpus.map((gpu) => ({ ...gpu, budgetMiB: gpuBudgetMiB(gpu, memory) })); }

/**
 * What to offer first, from the GPUs (memory in MiB): the speech model that fits one GPU, every GPU of 10 GB or more sharing
 * one model (v0.8.15.160, --multi-gpu; until 159 two GPUs for speech and Aux), and the Qwen3-Embedding size. Only a
 * starting point: every choice can be changed in the window.
 */
function recommend(gpus, memory) {
    const big = (gpu) => gpu.memoryMiB >= 10 * 1024;
    const largest = gpuMemoryFor(gpus, memory);
    const pair = gpus.filter(big);
    const llmSize = largest >= 22 * 1024 ? '35b-a3b' : largest >= 18 * 1024 ? '27b' : largest >= 10 * 1024 ? '9b' : null; // v0.8.17.6: Qwen3.5 9B (was gemma4-12b)
    const multiGpu = pair.length >= 2 && largest < 22 * 1024;
    return {
        llmSize: multiGpu ? llm.MULTI_DEFAULT_SIZE : (llmSize || llm.MULTI_DEFAULT_SIZE),
        llmFits: Boolean(llmSize),
        multiGpu,
        gpus: multiGpu ? pair.map((gpu) => gpu.index) : gpus.map((gpu) => gpu.index),
        embeddingSize: largest >= 8 * 1024 ? '4b' : '0.6b',
        vlEmbeddingSize: largest >= 16 * 1024 ? '8b' : '2b', // T162: Qwen3-VL-Embedding 8B takes about 12 GB with its pictures
        // v0.8.19.195: BGE-M3 sparse's PyTorch is installed for CUDA (NVIDIA) only; other GPUs: its CPU build
        sparseCpu: !gpus.some(isNvidia),
        // v0.8.15.172: the image server's backend: CUDA for a NVIDIA GPU, else Vulkan (AMD, Intel and others; v0.8.19.195: by the
        // GPU's maker, until 0.8.19.194 by whether nvidia-smi answered); the GPU number is that backend's own. Only a starting point.
        imageBackend: imageBackendFor(gpus), // T267: a Mac's GPU: its Metal build
        imageDevice: 0,
        imageSize: image.DEFAULT_SIZE,
    };
}

/** An Ollama installer at hand (Windows): OllamaSetup.exe in servers/local, else in Downloads. */
function findInstaller({ platform = process.platform, env = process.env, exists = fs.existsSync, root = PACKAGE_ROOT } = {}) {
    if (platform !== 'win32') return null;
    const candidates = [path.win32.join(root, 'OllamaSetup.exe'), env.USERPROFILE && path.win32.join(env.USERPROFILE, 'Downloads', 'OllamaSetup.exe')];
    return candidates.find((file) => file && exists(file)) || null;
}

/** v0.8.15.172: the stable-diffusion.cpp program at hand: sd-server (v0.8.15.177) / sd / sd-cli (.exe on Windows) in servers/local, else in Downloads. */
function findImageProgram({ platform = process.platform, env = process.env, exists = fs.existsSync, root = PACKAGE_ROOT } = {}) {
    const p = platform === 'win32' ? path.win32 : path.posix;
    const names = image.PROGRAM_NAMES.filter((name) => (platform === 'win32') === name.endsWith('.exe'));
    const home = platform === 'win32' ? env.USERPROFILE : env.HOME;
    const dirs = [root, ...(home ? [p.join(home, 'Downloads')] : [])];
    for (const dir of dirs) for (const name of names) { const file = p.join(dir, name); if (exists(file)) return file; }
    return null;
}

/** v0.8.15.173: the model catalogue for the window (id, label, defaults, licenses). v0.8.19.77: bestSize (v0.8.22.65: the sizes offered within it are gone: every screen takes a width and a height, checked against it). */
function imageCatalog() {
    return catalog.CATALOG.map((entry) => ({ id: entry.id, label: entry.label, recommended: entry.recommended, minVramMiB: entry.minVramMiB, size: entry.defaults.size, steps: entry.defaults.steps, bestSize: entry.bestSize, licenses: catalog.entryLicenses(entry).map((license) => ({ name: license.name, url: license.url })) }));
}

/**
 * v0.8.17.6 (the image models offered are narrowed by the GPU chosen): the catalogue's models that fit the chosen
 * GPU's memory (minVramMiB). The CPU, or a GPU the detection does not list (its memory unknown), offers them all. The window
 * and Yaori's screens (image-server-editor.js) apply the same rule. A61-02: the GPU's budgetMiB (gpusForWindow: a Mac's share of
 * its unified memory) when it is known, else its own memory.
 */
function imageCatalogFor(list, gpus, backendName, device) {
    const entries = Array.isArray(list) ? list : [];
    if (backendName === 'cpu') return entries;
    const gpu = (Array.isArray(gpus) ? gpus : []).find((item) => item && item.index === device);
    const memory = gpu && (Number.isFinite(gpu.budgetMiB) ? gpu.budgetMiB : gpu.memoryMiB);
    if (!Number.isFinite(memory)) return entries;
    return entries.filter((entry) => !Number.isFinite(entry.minVramMiB) || entry.minVramMiB <= memory);
}

/**
 * v0.8.19.4 (the report's fix 7: the image server is one on this PC and keeps every model installed): what the image server of
 * this PC holds — { program, models[{name,size}], devices[{name,gpu}] } — or null when it is not set up (v0.8.20.14: settings that cannot be read are an error).
 */
/** v0.8.19.208 (--list-models went with the commands): a model of the image server for the window: its id, its size, and where its file came from when its settings say so. */
function installedImageModel(model) {
    return { name: model.name, size: model.defaults.size, ...(model.source ? { source: model.source } : {}) };
}
function installedImageServer({ localDir = PACKAGE_ROOT, readFile } = {}) {
    const found = image.readExisting(image.serverFiles(localDir).config, readFile);
    if (!found.config) return null;
    return { program: found.config.sdServer, models: found.config.models.map(installedImageModel), devices: found.config.devices.map((device) => ({ name: require('./image-server.js').deviceName(device), ...(device.gpu ? { gpu: device.gpu } : {}) })) };
}

/**
 * v0.8.19.4 (the report's fix 4: the GPU chosen by what the program sees, not by a number guessed from another tool): the GPUs
 * the stable-diffusion.cpp program lists (its --list-devices; sd-server of the folder of the program given, or the image server's own program
 * when none is given). { ok, program, devices[{name,description}], text } — text: one line for the window.
 */
function imageDevices(program, strings = {}, deps = {}) {
    const exists = deps.exists || fs.existsSync;
    const given = imageProgramGiven(program, deps);
    if (!given || !exists(given)) return { ok: false, program: given, devices: [], text: strings.imageGpusNoProgram || 'The program is not there yet (a download happens at the setup).' };
    const platform = deps.platform || process.platform;
    const sd = image.sdServerBeside(given, exists, platform === 'win32' ? path.win32 : path.posix) || given;
    const listed = imageGpusListed(sd, deps.runOutput || require('./local-server-setup.js').runOutput);
    return imageDevicesAnswer(sd, listed, strings);
}

/** T54 (R24): the program asked for its GPUs: the one given, or the image server's own program when none is given ('' when neither). */
function imageProgramGiven(program, deps) {
    if (typeof program === 'string' && program.trim()) return image.cleanPath(program);
    return (installedImageServer(deps) || {}).program || '';
}

/** T54 (R24): what the program says of its GPUs: { canList: false } when its --help has no --list-devices, else its GPUs (not the CPU) and its output. */
function imageGpusListed(sd, output) {
    const help = output(sd, ['--help'], { timeout: 30000 });
    if (!/--list-devices/u.test(help.output)) return { canList: false };
    const listed = output(sd, ['--list-devices'], { timeout: 60000 });
    const devices = require('./image-server.js').parseDeviceList(listed.output).filter((item) => item.index >= 0).map((item) => ({ name: item.name, description: item.description })); // v0.8.19.5: the GPUs (not the CPU)
    return { canList: true, devices, output: listed.output };
}

/** T54 (R24): the answer for the window from what the program said: { ok, program, devices, text }. */
function imageDevicesAnswer(sd, listed, strings) {
    if (!listed.canList) return { ok: false, program: sd, devices: [], text: strings.imageGpusNoList || 'This build of the program cannot list its GPUs: give their numbers.' };
    const devices = listed.devices;
    if (!devices.length) return { ok: false, program: sd, devices: [], text: format(strings.imageGpusFailed || 'The GPUs could not be listed: {message}', { message: listed.output.split(/\r?\n/u).filter(Boolean).at(-1) || 'no output' }) };
    return { ok: true, program: sd, devices, every: require('./image-server.js').everyDeviceByBackend(listed.output) /* A74-06 */, text: format(strings.imageGpusFound || 'The GPUs the program sees: {list}', { list: devices.map((item) => item.name + (item.description ? ' ' + item.description : '')).join(', ') }) };
}

/** v0.8.19.161: the memory a local LLM may take on this PC (llm-catalog.js memoryOf; deps.arch and deps.totalBytes for the tests). */
function memoryHere(deps, platform, gpus) {
    return llmCatalog.memoryOf({ platform, arch: deps.arch || process.arch, gpus, totalBytes: deps.totalBytes || require('node:os').totalmem() });
}

const isNvidia = (gpu) => gpu.vendor === 'nvidia';
/** The image server's backends the window offers on this OS: metal only on macOS (a Mac's GPU; T267), the others elsewhere. */
function imageBackendsOn(platform) { return IMAGE_BACKENDS.filter((name) => (name === 'metal') === (platform === 'darwin') || name === 'cpu'); }
/** The image server's backend to offer first: CUDA for a NVIDIA GPU, Metal for a Mac's (Apple silicon; T267), else Vulkan (any maker's). */
function imageBackendFor(gpus) {
    if (gpus.some(isNvidia)) return 'cuda';
    return gpus.some((gpu) => gpu.vendor === 'apple') ? 'metal' : 'vulkan';
}

/**
 * v0.8.19.199 (looking at this PC took minutes at each opening of the window): the diagnosis of this PC is kept in
 * servers/local/data/pc-diagnosis.json: the window's first opening makes it (detect), later openings read it, and
 * [Diagnose this PC again] (`refresh`) makes it again. The image server's program's GPUs (imageDevices) are part of it. The words of its
 * lines follow the UI language of each reading.
 */
const DIAGNOSIS_FILE = path.join(__dirname, '..', 'data', 'pc-diagnosis.json');
function diagnosis({ refresh = false, file = DIAGNOSIS_FILE, now = () => new Date(), deps = {} } = {}) {
    const kept = refresh ? null : readDiagnosis(file);
    if (kept) return { ...withProduct(kept, deps), kept: true };
    const found = { ...pcFacts(deps), ...imageListingOf(deps), diagnosedAt: now().toISOString() };
    try { writeWithFolder(file, JSON.stringify(found, null, 2), 'utf8'); } catch { /* not kept: the next opening looks again */ }
    return { ...withProduct(found, deps), kept: false };
}
/**
 * v0.8.19.199: the kept diagnosis, or null when none is kept. v0.8.20.14 (R10): one that is there and cannot be read, or is not a
 * diagnosis, is an error naming the file (it was "none", and the next diagnosis was written over it); [Diagnose this PC again] writes a new one without reading it.
 */
function readDiagnosis(file) {
    return storedFile.storedJson(file, namedDiagnosis);
}
/**
 * v0.8.22.15 kept the whole of what the window is told, with what is made from the product's own files. v0.8.22.16: what is kept
 * is what looking at this PC found (pcFacts), the GPUs the image program lists, and when; each part is described here.
 */
const DIAGNOSIS_PARTS = {
    platform: 'string',
    memory: { kind: storedFile.storedOneOf('gpu', 'unified', 'gpuUnknown', 'cpu'), budgetMiB: 'number', systemMiB: 'number', gpuMiB: 'number' },
    gpus: [{ index: storedFile.storedCount, vendor: storedFile.storedOneOf(...Object.values(gpuDetect.VENDORS), 'other' /* T304 */), name: 'string', memoryMiB: storedFile.storedOrNull('number'), pci: storedFile.storedOrNull('string') }],
    gpuProblem: storedFile.storedOrNull('string'),
    ollama: 'boolean', docker: 'boolean', dockerTooOld: storedFile.storedOrNull('number'),
    lan: ['string'], installer: storedFile.storedOrNull('string'), imageProgram: storedFile.storedOrNull('string'),
    imageGpus: storedFile.storedOrNull([{ name: 'string', description: 'string' }]),
    imageEvery: storedFile.storedOrNull({ '*': [storedFile.storedCount] }), // A74-06: the GPUs "all" draws on, by backend (the update takes away a diagnosis without it: deploy diagnosisEveryGpu)
    diagnosedAt: storedFile.storedTime,
};
const STORED_DIAGNOSIS = storedFile.storedShape(DIAGNOSIS_PARTS);
/** For the entry: a kept diagnosis, checked, as the parts the description names (a part it does not name is not looked at, and not handed on). */
function namedDiagnosis(value) {
    const kept = STORED_DIAGNOSIS(value);
    return Object.fromEntries(Object.keys(DIAGNOSIS_PARTS).map((key) => [key, kept[key]]));
}
/** v0.8.19.199: the GPUs the image server's program sees (until 0.8.19.198 the window's [Find GPUs]); null without the program. */
function imageGpusOf(deps) { return imageListingOf(deps).imageGpus; }
/** A74-06: what the diagnosis keeps of the image program's list: its GPUs (imageGpus) and those "all" draws on by backend (imageEvery, image-server.js everyDeviceByBackend); null without the program. */
function imageListingOf(deps) {
    const answer = (deps.imageDevices || imageDevices)('', {}, deps); // v0.8.20.14 (R10): no catch around it: the image server's settings that cannot be read are an error (every failure was "no program")
    return answer.ok ? { imageGpus: answer.devices, imageEvery: answer.every || null } : { imageGpus: null, imageEvery: null };
}

/** What this PC has now; nothing is changed. */
function detect(deps = {}) { return withProduct(pcFacts(deps), deps); }
/** What looking at this PC finds (the part that takes time, and is kept: diagnosis). */
function pcFacts(deps = {}) {
    const platform = deps.platform || process.platform;
    const env = deps.env || process.env;
    const capture = deps.capture || runCapture;
    const run = deps.run || runQuiet;
    const exists = deps.exists || fs.existsSync;
    const gpuReport = llm.thisPcGpuReport(capture, deps); // v0.8.19.195: every maker's GPUs (gpu-detect.js), until 0.8.19.194 nvidia-smi's
    const gpus = gpuReport.gpus;
    let ollama = false;
    try { ollama = Boolean(qwen.findOllama({ platform, env, run, exists })); } catch { ollama = false; }
    const docker = run('docker', ['--version']).ok;
    // v0.8.15.163: a Windows Docker Desktop does not run on (its build), or null; the window does not offer the Web search then.
    const dockerTooOld = docker ? null : searxng.dockerDesktopTooOld(platform, deps.osRelease);
    const lan = lanAddresses(deps.interfaces || networkInterfaces()).map((item) => item.address);
    const memory = memoryHere(deps, platform, gpus); // v0.8.19.161: the memory a local LLM may take here, and the candidates with what it takes
    // v0.8.19.196: gpuProblem, why no GPU was found (the window says it)
    return { platform, memory, gpus, gpuProblem: gpuReport.problem, ollama, docker, dockerTooOld, lan, installer: findInstaller({ platform, env, exists, root: deps.root || PACKAGE_ROOT }),
        imageProgram: findImageProgram({ platform, env, exists, root: deps.root || PACKAGE_ROOT }) };
}
/**
 * T309 (the 0.9.77 audit's A77-04: the image program numbers its GPUs its own way, Vulkan by the driver, not as the diagnosis does by
 * PCI): each GPU of the program's list (`imageGpus`) as the diagnosis numbers it, found by its PCI address or name (gpu-placement.js
 * matchByIdentity). { <backend>: { <the program's number>: <the diagnosis' number, -1 when not found> } }; null without the list. The
 * window narrows the image models by it ("all": imageEvery's numbers; else the numbers typed, which are the program's).
 */
function imageGpuNumbers(facts) {
    if (!Array.isArray(facts.imageGpus)) return null;
    const listed = require('./image-server.js').parseDeviceList(facts.imageGpus.map((item) => item.name + '\t' + item.description).join('\n')).filter((item) => item.index >= 0);
    const found = gpuPlacement.matchByIdentity(listed.map((item, at) => ({ index: at, gpu: item.description, pci: item.pci })), Array.isArray(facts.gpus) ? facts.gpus : []);
    const numbering = {};
    listed.forEach((item, at) => { (numbering[item.backend] ??= {})[item.index] = found.has(at) ? found.get(at).index : -1; });
    return numbering;
}
/**
 * `facts` with what is made at each reading from the product's own files and this PC's image server's settings: the lists of
 * the models and sizes, the version, the recommendation. v0.8.22.16: these are not kept with the diagnosis (a kept one went on
 * saying the lists and the version of the product that made it, and the image server's settings of that day).
 */
function withProduct(facts, deps = {}) {
    return { ...facts, llmCatalog: llmCatalog.forWindow(facts.memory), version: VERSION, imageBackends: imageBackendsOn(facts.platform), imageCatalog: imageCatalog(), recommended: recommend(facts.gpus, facts.memory),
        gpus: gpusForWindow(facts.gpus, facts.memory), // A61-02: each GPU with the memory a model may take on it (budgetMiB)
        imageGpuNumbers: imageGpuNumbers(facts), // T309 (the 0.9.77 audit's A77-04): the image program's GPU numbers as the diagnosis numbers them
        imageServer: installedImageServer({ localDir: deps.localDir || PACKAGE_ROOT, readFile: deps.readFile }), // v0.8.19.4
        llama: llamaBuilds(facts.platform, deps, facts.gpus), // T304: the llama.cpp builds this PC may choose, and the one its servers run
        state: setupState.readSetupState(deps.localDir || PACKAGE_ROOT), // T305: the [Detailed settings] of the last run and each part's last run
        // v0.8.16.3: the sizes the setups know, for a screen that is not the window (Yaori's [Detailed settings] "Install on this PC")
        sizes: { embedding: EMBEDDING_SIZES.map((id) => ({ id, tag: qwen.MODELS[id].tag, label: qwen.MODELS[id].label, download: qwen.MODELS[id].download, needMiB: qwen.MODELS[id].needMiB })),
            vlEmbedding: vlEmbedding.SIZES.map((id) => ({ id, model: vlEmbedding.MODELS[id].id, label: vlEmbedding.MODELS[id].label, download: vlEmbedding.MODELS[id].download, needMiB: vlEmbedding.MODELS[id].needMiB })), // T162; T309: model and needMiB (the window counts the size set now)
            sparse: { needMiB: sparse.NEED_MIB }, // T309
            llm: LLM_SIZES.map((id) => ({ id, tag: llm.MODELS[id].tag, label: llm.MODELS[id].label, download: llm.MODELS[id].download })),
            decision: { label: decisionJudge.MODEL.label, download: decisionJudge.MODEL.download, needMiB: decisionJudge.MODEL.needMiB } } }; // T131: the window offers it when a GPU holds it beside the speech model
}

/** T304: each llama-server setup by the window's word for it (a step's id) and its launch.json key (the 0.9.73.1 audit's A731-01: the disks' check reads them too). */
const LLAMA_ROLES = Object.freeze({ llm: speechServer.LAUNCH_KEY, vlEmbedding: vlEmbedding.LAUNCH_KEY, decision: decisionJudge.LAUNCH_KEY });
/**
 * T304: { kinds: [{ id, devices: [ids] }] (llama-cpp-release.js kindsFor, this PC's system and processor), roles: the build each
 * llama-server setup set up runs ([{ role (the window's word for it: llm, vlEmbedding, decision), kind, device }]: llama-server-setup.js
 * runningBuilds; A71-01: each falls back on its own), system: false when llama.cpp publishes no build for this PC (an Intel Mac) }.
 */
function llamaBuilds(platform, deps = {}, gpus = []) {
    const arch = deps.arch || process.arch;
    const system = platform + '-' + arch;
    const launched = localLaunch.readLaunchFile(deps.localDir || PACKAGE_ROOT, deps.readFile); // R10: one that cannot be read is an error, as balancerHere's
    const roles = llamaServer.runningBuilds(launched, LLAMA_ROLES, system);
    // T305: the build [Auto setup] tries first for these GPUs (autoKinds, else the build for any GPU: `anyGpu`, GPU_BUILDS' kind)
    const anyGpu = llamaCpp.gpuBuildKind(platform, arch), auto = llamaCpp.autoKinds(Array.isArray(gpus) ? gpus : [], platform, arch);
    return { kinds: llamaCpp.kindsFor(platform, arch).map((kind) => ({ id: kind.id, devices: (kind.devices || []).map((device) => device.id) })), roles, system: Boolean(llamaCpp.BUILDS[system]), anyGpu, auto: auto.length ? auto[0].kind.id : anyGpu };
}

/** v0.8.19.161: the line of the memory a local LLM may take ([] when detect did not say it). */
function memoryLines(memory, strings, gb) {
    if (!memory) return [];
    return [format(strings['foundMemory_' + memory.kind], { gb: gb(memory.budgetMiB), system: gb(memory.systemMiB) })];
}

/** v0.8.19.195: one GPU of the line: its number, name and memory (when the system says it). */
function gpuText(gpu, strings, gb) {
    return gpu.memoryMiB ? format(strings.gpuItem, { index: gpu.index, name: gpu.name, gb: gb(gpu.memoryMiB) }) : format(strings.gpuItemNoMemory, { index: gpu.index, name: gpu.name });
}

/** v0.8.19.196: the line of no GPU, with why none was found when detect says it. */
function noGpuText(found, strings) {
    return found.gpuProblem ? strings.foundNoGpu + ' ' + format(strings.foundGpuProblem, { reason: found.gpuProblem }) : strings.foundNoGpu;
}

/** The lines the window shows about this PC. */
function summaryLines(found, strings) {
    const gb = (mib) => (Math.round(mib / 102.4) / 10).toFixed(1).replace(/\.0$/u, '');
    const lines = [];
    lines.push(found.gpus.length
        ? format(strings.foundGpus, { list: found.gpus.map((gpu) => gpuText(gpu, strings, gb)).join(', ') })
        : noGpuText(found, strings));
    lines.push(found.ollama ? strings.foundOllama : strings.foundNoOllama);
    lines.push(found.docker ? strings.foundDocker : found.dockerTooOld ? format(strings.foundDockerTooOld, { build: found.dockerTooOld }) : strings.foundNoDocker);
    lines.push(found.lan.length ? format(strings.foundLan, { address: found.lan.join(', ') }) : strings.foundNoLan);
    if (found.installer) lines.push(format(strings.foundInstaller, { file: found.installer }));
    if (found.imageProgram) lines.push(format(strings.foundImageProgram, { file: found.imageProgram })); // v0.8.15.172
    // v0.8.19.4: the image server of this PC, its models and GPUs (the report's fix 7)
    lines.push(...memoryLines(found.memory, strings, gb)); // v0.8.19.161
    if (found.imageServer) lines.push(format(strings.foundImageServer, { models: found.imageServer.models.map((model) => model.name).join(', '), gpus: found.imageServer.devices.map((device) => device.name + (device.gpu ? ' ' + device.gpu : '')).join(', ') }));
    return lines;
}

class ChoiceError extends Error {}
/** v0.8.19.195: a disk without room for the models chosen: `text` says which, how much is free and how much is needed. */
class DiskError extends ChoiceError {
    constructor(text) { super('errorDiskShort'); this.text = text; }
}
/** T309: local AI that no GPU holds beside the others chosen and set up: `parts` names them (choiceFailure says it in the window's language). */
class GpuRoomError extends ChoiceError {
    constructor(parts) { super('errorGpuRoom'); this.parts = parts; }
}

/**
 * T309 (GPUs of different memory: every local AI on a GPU that holds it beside the others): where the parts chosen go, with the
 * parts set up already that are not chosen again (`c.kept`: [{ role, needMiB }], what the window knows is set up), by
 * gpu-placement.js (`deps`: keptBalancerGpus'); null when the diagnosis knows no GPU (nothing pinned, as before). A part no GPU holds is a GpuRoomError.
 */
function placementOf(c, on, kept, deps = {}) {
    if (!kept || !Array.isArray(kept.gpus) || !kept.gpus.length || !kept.gpus.some((gpu) => Number.isFinite(gpuBudgetMiB(gpu, kept.memory)))) return null;
    const gpus = gpusForWindow(kept.gpus, kept.memory).map((gpu) => ({ index: gpu.index, memoryMiB: gpu.budgetMiB, vendor: gpu.vendor, name: gpu.name, pci: gpu.pci }));
    const chosen = chosenParts(c, on);
    const parts = [...keptParts(c, gpus, deps).filter((part) => !chosen.some((item) => item.role === part.role)), ...chosen];
    const placed = gpuPlacement.place(gpus, parts);
    if (placed.left.length) throw new GpuRoomError(placed.left.map((part) => (part.name || ROLE_NAMES[part.role]) + ' (' + Math.ceil(part.needMiB / 1024) + ' GB)').join(', ')); // A80-02: an image model by its name
    return placed;
}
/** T309: the parts' names in the setup's message (the programs' own names; the same in every language). */
const ROLE_NAMES = Object.freeze({ llm: 'LLM', embedding: 'Qwen3-Embedding', decision: decisionJudge.MODEL.label, vlEmbedding: 'Qwen3-VL-Embedding', sparse: 'BGE-M3', image: 'stable-diffusion.cpp' });
/** T309: the parts chosen, each with the memory it takes (the candidates' needMiB, the catalogue's minVramMiB). */
function chosenParts(c, on) {
    const multi = Boolean(on('llm') && c.llm.multiGpu);
    // the speech AI also when only LLMs of the catalogue are chosen (speechNeedMiB); the others when chosen
    return Object.entries(PART_OF).map(([role, partOf]) => (role === 'llm' || on(role) ? partOf(c, on, multi) : null)).filter((part) => part !== null);
}
/** T309: where BGE-M3 may go when it is chosen: an NVIDIA GPU (PyTorch's CUDA), else the CPU (set up already: keptWhere). */
const SPARSE_PLACE = Object.freeze({ nvidia: true, orCpu: true });
/** T309: each part's memory and where it may go, out of the choice (null: none to place). */
const PART_OF = Object.freeze({
    llm: (c, on, multi) => { const need = speechNeedMiB(c, on); return need ? { role: 'llm', needMiB: need, ...(multi ? { gpus: (c.llm.gpus || []).map(Number) } : on('llm') ? {} : { anyGpu: true }) } : null; }, // A80-01: the catalogue's LLMs alone run on Ollama, which chooses the GPU
    embedding: (c, on, multi) => sizedPart('embedding', qwen.MODELS[c.embedding.size || EMBEDDING_DEFAULT_SIZE], multi ? { everyGpu: true } : { anyGpu: true }), // A80-01: alone, on Ollama
    decision: () => ({ role: 'decision', needMiB: decisionJudge.MODEL.needMiB }),
    vlEmbedding: (c) => sizedPart('vlEmbedding', vlEmbedding.MODELS[c.vlEmbedding.size || vlEmbedding.DEFAULT_SIZE], {}),
    sparse: (c) => (!c.sparse.cpu && (c.sparse.gpu === undefined || c.sparse.gpu === null) ? { role: 'sparse', needMiB: sparse.NEED_MIB, ...SPARSE_PLACE } : null),
    image: (c) => ({ role: 'image', ...imageNeeds(c.image) }),
});
/** T309: a part of a model of known sizes (null for a size not of the list: the step itself refuses it). */
function sizedPart(role, model, more) { return model ? { role, needMiB: model.needMiB, ...more } : null; }
/** T309: the speech AI's memory: its largest candidate chosen (one is loaded at a time); 0 when none is chosen. */
function speechNeedMiB(c, on) {
    const entries = [];
    if (on('llm')) entries.push(...(c.llm.multiGpu ? (c.llm.candidates || []).map((id) => llmCatalog.entryOf(String(id))) : [llmCatalog.shippedOf(c.llm.size || llm.DEFAULT_SIZE)]));
    if (on('catalog')) entries.push(...(Array.isArray(c.catalog.ids) ? c.catalog.ids : []).map((id) => llmCatalog.entryOf(String(id))));
    return entries.filter(Boolean).reduce((most, entry) => Math.max(most, llmCatalog.needMiB(entry)), 0);
}
/**
 * T309: the image models' memory (`models`): those chosen and those the image server of this PC has (null: not of the catalogue, held
 * anywhere). A80-02: `chosen`, those asked for now with their names ({ name, needMiB }), each of which must fit one GPU.
 */
function imageNeeds(img) {
    const chosen = Array.isArray(img.models) && img.models.length ? img.models.map((item) => item.modelSource) : [img.modelSource];
    const installed = (installedImageServer() || { models: [] }).models.map((model) => model.name);
    const needOf = (name) => catalog.catalogNeedMiB(String(name));
    return { models: [...new Set([...chosen, ...installed])].map(needOf), chosen: [...new Set(chosen)].map((name) => ({ name: String(name), needMiB: needOf(name) })) };
}
/**
 * T309: the parts set up already (`c.kept`, local-llm-choice.js keptOf); a part not of the list, or without its memory, is not
 * taken (errorChoice). The 0.9.80 audit's A80-01: each where it is (`at`), counted before the parts added and never moved:
 * keptWhere. `gpus`: the diagnosis' GPUs; `deps`: { localDir, readFile } of launch.json.
 */
function keptParts(c, gpus, deps = {}) {
    const kept = Array.isArray(c.kept) ? c.kept : [];
    if (!kept.every((part) => part && gpuPlacement.ORDER.includes(part.role) && part.role !== 'image' && Number.isInteger(part.needMiB) && part.needMiB > 0)) throw new ChoiceError('errorChoice');
    if (!kept.length) return [];
    const where = keptWhere(gpus, deps);
    return kept.map((part) => ({ role: part.role, needMiB: part.needMiB, at: where[part.role]() })).filter((part) => part.at.gpus.length);
}
/**
 * A80-01: where each part set up already is ({ gpus, how }, gpu-placement.js `at`): the speech AI and Qwen3-Embedding behind this
 * PC's load balancer, a copy on each of its GPUs (keptBalancerGpus); a llama-server (the speech AI of one server, the judge,
 * Qwen3-VL-Embedding) on the GPUs it recorded when it was kept to them (PLACED_ENV of its launch.json entry); where it is not
 * known (a llama-server that recorded none, set up before 0.9.80's fix or across every GPU; what Ollama runs, Qwen3-Embedding alone
 * and the catalogue's LLMs, as Ollama chooses the GPU) on each GPU, its whole memory on each (large rather than too little);
 * BGE-M3 on each NVIDIA GPU (none: the CPU, nothing counted). R10: launch.json, the balancer's settings and a record that cannot be
 * read are errors.
 */
function keptWhere(gpus, deps) {
    const launched = localLaunch.readLaunchFile(deps.localDir || PACKAGE_ROOT, deps.readFile);
    const balancer = keptBalancerGpus(launched, deps);
    const every = gpus.map((gpu) => gpu.index);
    const unknown = { gpus: every, how: 'each' }; // where it is not known: on each GPU it may be on (large, not split)
    const llamaAt = (key) => recordedAt(llamaServer.recordedGpus(launched, key), gpus) || unknown;
    return {
        llm: () => (balancer ? { gpus: balancer, how: 'each' } : llamaServer.recordedGpus(launched, LLAMA_ROLES.llm) !== undefined ? llamaAt(LLAMA_ROLES.llm) : unknown),
        embedding: () => (balancer ? { gpus: balancer, how: 'each' } : unknown),
        decision: () => llamaAt(LLAMA_ROLES.decision),
        vlEmbedding: () => llamaAt(LLAMA_ROLES.vlEmbedding),
        sparse: () => ({ gpus: gpus.filter(isNvidia).map((gpu) => gpu.index), how: 'each' }),
    };
}
/** A80-01: the diagnosis' GPUs of those a llama-server recorded (llama-server-setup.js recordedGpus) found by their PCI address or name; null without a record or when one of them is not found. */
function recordedAt(recorded, gpus) {
    if (!recorded) return null;
    const found = gpuPlacement.matchByIdentity(recorded.map((gpu, index) => ({ index, gpu: gpu.name, pci: gpu.pci })), gpus);
    if (found.size !== recorded.length) return null;
    const on = recorded.map((gpu, index) => found.get(index).index);
    return { gpus: on, how: on.length > 1 ? 'split' : 'each' };
}
/**
 * T309: the GPUs (the diagnosis' numbers) of the load balancer set up on this PC: its settings' backends (setup-local-llm.js
 * balancerFiles, `gpu` of each), when launch.json (`launched`, read once by keptWhere) starts it; null without one. R10: settings
 * that cannot be read, or a backend without its GPU, are an error, not "no balancer".
 */
function keptBalancerGpus(launched, { localDir = PACKAGE_ROOT, readFile } = {}) {
    if (launched === null || !Object.values(launched.servers).some((entry) => entry.dir === llm.BALANCER_FOLDER)) return null;
    const settings = storedFile.storedJson(llm.balancerFiles(localDir).config, storedFile.storedObject, readFile); // R10: the one entry for stored data; none is an error below
    const gpus = (Array.isArray(settings && settings.backends) ? settings.backends : []).map((backend) => backend.gpu);
    if (gpus.length < 2 || !gpus.every((gpu) => Number.isInteger(gpu) && gpu >= 0)) throw new Error('llm-balancer/config.json: its backends must name their GPUs');
    return gpus;
}
/** T309: a llama-server setup's GPUs placed, as llama-server-setup.js takes them (--llama-gpus <number>:<MiB>,...); [] when not placed. */
function placedArgs(placed, role) {
    const on = placed && placed.placed[role];
    return on && on.length ? ['--llama-gpus', gpuPlacement.gpusArgument(on.map((index) => ({ memoryMiB: placed.memoryMiB[index], ...placed.about[index] })))] : [];
}
/** T309: BGE-M3 on the NVIDIA GPU placed for it (CUDA's number: its place among the NVIDIA GPUs), else on the CPU. */
function placedSparse(placed) {
    const on = placed.placed.sparse;
    if (!on) return ['--cpu'];
    return ['--gpu', String(placed.nvidia.indexOf(on[0]))];
}
/** T309: the GPUs with the memory left for the image models (--gpu-memory, gpusArgument; the image setup finds each by its PCI address or name): a model goes only where it fits. */
function imageMemoryArgs(placed) {
    if (!placed) return [];
    const room = Object.entries(placed.imageRoomMiB).filter(([, mib]) => Number.isFinite(mib)); // a GPU with no room left is given 0: it draws nothing (left out, it would hold anything)
    return room.length ? ['--gpu-memory', gpuPlacement.gpusArgument(room.map(([index, mib]) => ({ memoryMiB: Math.max(0, mib), ...placed.about[index] })))] : [];
}

/**
 * The setups to run for the choices of the window, in order; a choice that cannot be made throws a ChoiceError(key).
 * T104: each step with `terms`, what it installs under which license or terms (stepTerms adds what depends on the PC's system).
 */
function planSteps(choices, file = DIAGNOSIS_FILE) {
    const c = choices || {};
    const on = (part) => Boolean(c[part] && c[part].enabled);
    if (!STEP_ORDER.some(on)) throw new ChoiceError('errorNothingChosen');
    const lan = lanArgs(c);
    const placed = placementOf(c, on, keptFor(c, file)); // T309: where each part goes (null: no GPU known, nothing pinned)
    const keep = c.keepLoaded ? ['--keep-loaded'] : []; // v0.8.19.199: the window always asks for it (its choices' keepLoaded: true)
    const installer = typeof c.installer === 'string' && c.installer.trim() ? ['--installer', c.installer.trim()] : [];
    const steps = [];
    const embedding = embeddingPlace(c, on, [...lan, ...keep, ...installer]); // v0.8.19.200: after the speech AI's when the GPUs share the work
    steps.push(...embedding.before);
    if (on('sparse')) steps.push({ id: 'sparse', args: [...lan, ...sparseDevice(c.sparse, placed)], terms: [TERMS_OF.python, TERMS_OF.pytorch, TERMS_OF.flagEmbedding, TERMS_OF.bgeM3] }); // v0.8.19.200: sparseDevice
    if (on('vlEmbedding')) steps.push(vlEmbeddingStep(c.vlEmbedding, c, placed)); // T162
    if (on('llm')) steps.push(llmStep(c, on, [...lan, ...keep, ...installer], placed)); // v0.8.19.199: llmStep
    steps.push(...embedding.after);
    steps.push(...catalogSteps(c, on, [...lan, ...keep, ...installer], placed)); // v0.8.19.161: the candidates chosen ([] when none)
    if (on('decision')) steps.push({ id: 'decision', llama: true, args: [...lan, ...llamaArgs(c), ...placedArgs(placed, 'decision')], terms: [...decisionJudge.licensesOf(), ...llamaTerms(c)] }); // T131: after the speech AI's (its GPU memory is counted first)
    if (on('image')) steps.push(...imageSteps(c.image, [...lan, ...imageMemoryArgs(placed)])); // v0.8.19.199: one step per image model
    if (on('search')) steps.push(searchStep(c.search, lan));
    return steps.map((step) => ({ ...step, script: SCRIPTS[step.id], args: [...step.args, '--yes'] }));
}

/** SearXNG's step (T311: with --pull, the window's update: the newest image, the previous one back when it does not answer). */
function searchStep(search, lan) {
    return { id: 'search', args: [...lan, ...(search.pull === true ? ['--pull'] : [])], terms: [TERMS_OF.searxng] };
}

/**
 * v0.8.19.199 (the balancer could be chosen for one shipped model only): the speech AI's step: with --multi-gpu the candidates
 * chosen (`candidates`, any of the list, several) on every GPU's server, else one shipped model of its size.
 */
function llmStep(c, on, common, placed = null) {
    const multi = c.llm.multiGpu ? multiArgs(c, placed) : [];
    const candidates = c.llm.multiGpu && Array.isArray(c.llm.candidates) ? [...new Set(c.llm.candidates.map(String))] : null;
    if (candidates) {
        if (!candidates.length || !candidates.every((id) => llmCatalog.entryOf(id) && llmCatalog.installable(llmCatalog.entryOf(id)))) throw new ChoiceError('errorChoice');
        const entries = candidates.map((id) => llmCatalog.entryOf(id));
        return { id: 'llm', args: [...multi, '--candidates', candidates.join(','), ...common], terms: [TERMS_OF.ollama, ...candidatesTerms(entries)] }; // T104: each candidate's own
    }
    const size = c.llm.size || llm.DEFAULT_SIZE;
    if (!LLM_SIZES.includes(size)) throw new ChoiceError('errorChoice');
    const server = speechServer.serverOf(size, c); // T73 (R13): which server, decided in one place
    if (server.llamaServer) return speechStep(server, c, placed); // one GPU, llama-server
    return { id: 'llm', args: [size, ...multi, ...common], terms: [TERMS_OF.ollama, ...candidatesTerms([llmCatalog.shippedOf(size)])] }; // R13: the shipped row's license and page
}
/** v0.8.19.200: BGE-M3 on the CPU (--cpu), on the NVIDIA GPU chosen (--gpu, CUDA's number), or on PyTorch's first GPU. */
function sparseDevice(sparse, placed = null) {
    if (sparse.upgrade === true) return ['--upgrade', ...sparseDevice({ ...sparse, upgrade: false }, placed)]; // T311: the window's update
    if (sparse.cpu) return ['--cpu'];
    if (sparse.gpu === undefined || sparse.gpu === null) return placed ? placedSparse(placed) : []; // T309: the NVIDIA GPU placed for it, else the CPU
    if (!Number.isInteger(sparse.gpu) || sparse.gpu < 0 || sparse.gpu > 99) throw new ChoiceError('errorChoice');
    return ['--gpu', String(sparse.gpu)];
}
/**
 * v0.8.19.200 (the balancer for the Embedding too): Qwen3-Embedding's step and its place. With the speech AI on every GPU it runs
 * after that one: setup-qwen-embedding.js then finds the balancer on the port and puts the model into the GPUs' servers
 * (v0.8.19.166), and the balancer gives each Embedding request to a free GPU. Until 0.8.19.199 the two could not be chosen together.
 */
function embeddingPlace(c, on, common) {
    if (!on('embedding')) return { before: [], after: [] };
    const size = c.embedding.size || EMBEDDING_DEFAULT_SIZE;
    if (!EMBEDDING_SIZES.includes(size)) throw new ChoiceError('errorChoice');
    const step = { id: 'embedding', args: [size, ...common], terms: [TERMS_OF.ollama, TERMS_OF.qwenEmbedding] };
    return on('llm') && c.llm.multiGpu ? { before: [], after: [step] } : { before: [step], after: [] };
}
/** T162: Qwen3-VL-Embedding's step (its size; T316: and --lan, as every server's), under the licenses its setup names (llama.cpp, the model). */
function vlEmbeddingStep(choice, c, placed = null) {
    const size = choice.size || vlEmbedding.DEFAULT_SIZE;
    if (!vlEmbedding.SIZES.includes(size)) throw new ChoiceError('errorChoice');
    return { id: 'vlEmbedding', llama: true, args: [size, ...lanArgs(c), ...llamaArgs(c), ...placedArgs(placed, 'vlEmbedding')], terms: [...vlEmbedding.licensesOf(size), ...llamaTerms(c)] };
}
/**
 * T304: the window's llama.cpp build for every llama-server setup (`c.llama`: { kind, device }; "auto": the automatic build; none
 * or "keep": each setup stays on the build it runs, A71-01), as the setups take it (llama-server-setup.js takeLlamaChoice). An
 * unknown kind or device is not taken (errorChoice).
 */
function llamaArgs(c) {
    const kind = chosenKind(c);
    if (!kind) return c && c.llama && c.llama.kind === 'auto' ? ['--llama-build', 'auto'] : []; // chosen in the window: chosen from the GPUs again (R25: not given, a server stays on its build)
    const device = c.llama.device ? llamaCpp.deviceOf(kind, String(c.llama.device)) : null;
    if (c.llama.device && !device) throw new ChoiceError('errorChoice');
    return ['--llama-build', kind.id, ...(device ? ['--llama-device', device.id] : [])];
}
/** T304: the chosen build's kind (null: the automatic build). */
function chosenKind(c) {
    const id = c && c.llama && c.llama.kind ? String(c.llama.kind) : 'auto';
    if (id === 'auto' || id === 'keep') return null;
    const kind = llamaCpp.kindOf(id);
    if (!kind) throw new ChoiceError('errorChoice');
    return kind;
}
/**
 * T304: the terms of what the builds a setup may try carry besides llama.cpp (their runtime libraries): the chosen build's, and
 * those of the makers' builds of the automatic order for the GPUs of the kept diagnosis of this PC (llama-cpp-release.js autoKinds;
 * none kept: none), which a chosen build that is not usable goes on to.
 */
const llamaTermsOf = new WeakMap(); // T304 (R16): the kept diagnosis read once for a plan's three llama-server steps
function llamaTerms(c, file = DIAGNOSIS_FILE) {
    if (file === DIAGNOSIS_FILE && llamaTermsOf.has(c)) return llamaTermsOf.get(c);
    const terms = termsOfBuilds(c, file);
    if (file === DIAGNOSIS_FILE) llamaTermsOf.set(c, terms);
    return terms;
}
/** T305 (R16): the kept diagnosis, read once for one set of choices (the terms of its builds and [Auto setup]'s build both take it). */
const keptFor = (() => {
    const read = new WeakMap();
    return (c, file) => {
        if (file !== DIAGNOSIS_FILE) return readDiagnosis(file);
        if (!read.has(c)) read.set(c, readDiagnosis(file));
        return read.get(c);
    };
})();
/** T305: the maker's build [Auto setup] tries first for the kept diagnosis's GPUs (autoKinds), or null: the build for any GPU. */
function autoKindOf(c, file = DIAGNOSIS_FILE) {
    const kept = keptFor(c, file);
    const auto = llamaCpp.autoKinds(kept ? kept.gpus : [], kept ? kept.platform : process.platform, process.arch);
    return auto.length ? auto[0].kind : null;
}
/**
 * T329: the places the setups take from, each asked by a request its setup makes (a list of releases, the first byte of a model's
 * file, the registry), at the address its setup holds (R13: no copy here). `kind`: what is taken there (the programs that run
 * the AI, AI models, or parts of a step: the window's words). Who can use a place is not kept anywhere: each is asked when a plan is about to start.
 */
const PLACES = Object.freeze({
    github: { name: 'GitHub', kind: 'program', url: llamaCpp.RELEASES_API },
    huggingface: { name: 'Hugging Face', kind: 'model', url: catalog.sourceUrl(catalog.HF, sparse.MODEL, 'pytorch_model.bin') },
    ollama: { name: 'Ollama', kind: 'model', url: ollamaBlobs.REGISTRY + '/v2/' },
    pytorch: { name: 'PyTorch', kind: 'part', url: sparse.PYTORCH_INDEX.cpu + '/' },
    pypi: { name: 'Python (PyPI)', kind: 'part', url: 'https://pypi.org/simple/pip/' }, // pip's own index: no setup of Yaori's writes this address
    docker: { name: 'Docker Hub', kind: 'part', url: updates.DOCKER_REGISTRY },
});
/** The places a step of each script takes from; a step a llama-server runs (`llama`) takes the program from GitHub and its model from Hugging Face. */
const PLACES_OF_STEP = Object.freeze({ embedding: ['ollama'], llm: ['ollama'], catalog: ['ollama'], sparse: ['pytorch', 'pypi', 'huggingface'], search: ['docker'] });
const LLAMA_PLACES = Object.freeze(['github', 'huggingface']);
/** An image model's places: the program when it is downloaded, the catalogue's model (a file at an address of yours is asked by the setup itself). */
function imagePlaces(image) {
    const model = catalog.catalogEntry(String(image.modelSource)) ? ['huggingface'] : [];
    return [...(image.programSource === 'download' ? ['github'] : []), ...model];
}
/** The speech LLM candidates a step sets up through Ollama (a "catalog" step's one; a multi-GPU "llm" step's --candidates), or null for any other step. */
function candidatesOf(step) {
    if (step.id === 'catalog') return [step.model];
    const at = step.id === 'llm' && !step.llama ? step.args.indexOf('--candidates') : -1;
    return at < 0 ? null : step.args[at + 1].split(',');
}
/**
 * Where candidates are taken from: one of split files as a llama-server's (Yaori downloads the parts from Hugging Face and the
 * program that joins them from GitHub: setup-catalog-llm.js), one of a repository of Hugging Face there (Ollama pulls hf.co/…),
 * else Ollama's registry (llm-catalog.js installTag's kinds).
 */
function candidatePlaces(ids) {
    const placesOf = ({ install }) => (install.split ? LLAMA_PLACES : [!install.builtin && install.repo ? 'huggingface' : 'ollama']);
    return [...new Set(ids.flatMap((id) => placesOf(llmCatalog.entryOf(id))))];
}
/** Whether a step sets up a candidate of split files: those files Yaori downloads itself (the other candidates are Ollama's to pull). */
function splitCandidates(step) {
    const ids = candidatesOf(step);
    return ids !== null && ids.some((id) => Boolean(llmCatalog.entryOf(id).install.split));
}
/** The steps whose program and model files Yaori downloads itself (llama.cpp or the image program from GitHub, the models from Hugging Face). */
const ownFiles = (step) => step.id === 'image' || step.llama === true || step.id === 'decision' || step.id === 'vlEmbedding';
const BY_YAORI = Object.freeze(['github', 'huggingface', 'other']);
function placesOfStep(step, choices) {
    const own = ownFiles(step);
    const candidates = own ? null : candidatesOf(step);
    const places = step.id === 'image' ? imagePlaces(choices.image || {}) : own ? LLAMA_PLACES : candidates ? candidatePlaces(candidates) : PLACES_OF_STEP[step.id] || [];
    // another source of AI model files (choices.otherSource): only the steps whose files Yaori downloads itself take them there; a step whose program fetches its model (Ollama, sparse) asks its own place still
    return own && sourceOfChoices(choices) ? places.map((id) => (id === 'huggingface' ? OTHER_SOURCE : id)) : places;
}
/**
 * Another place that hands out the same AI model files (choices.otherSource: the address typed in the window), as the setups use
 * it (model-catalog.js sourceOf); null without one. An address that is none: the window's words (errorSource).
 */
const OTHER_SOURCE = 'other';
function sourceOfChoices(choices) {
    if (choices.otherSource === undefined || choices.otherSource === null || choices.otherSource === '') return null;
    try { return catalog.sourceOf(choices.otherSource); } catch { throw new ChoiceError('errorSource'); }
}
/** The first model file ({ repo, file }) a step whose files Yaori downloads takes, as its own setup names it; null when none is known before it runs. */
function firstFileOf(step, choices) {
    if (step.id === 'decision') return decisionJudge.MODEL.file;
    if (step.id === 'image') { const entry = catalog.catalogEntry(String((choices.image || {}).modelSource)); return entry ? entry.files[0] : null; }
    if (step.id === 'vlEmbedding') { const model = vlEmbedding.MODELS[step.args[0]]; return model ? model.files.model : null; }
    if (step.id === 'llm') { const model = llm.MODELS[step.args[0]]; return model ? model.gguf : null; }
    return null;
}
/**
 * The file asked of another source to see that it hands out the plan's files: the first file of the plan's steps that take from
 * it which the shipped list holds (never a file the plan does not take); null when no such file is known (the source is then
 * asked at its address, and only for an answer).
 */
function sourceProbe(source, steps, choices) {
    const files = catalog.shippedOnce();
    const first = steps.map((step) => firstFileOf(step, choices)).find((file) => file && files[file.repo + '/' + file.file]);
    return first ? catalog.sourceUrl(source, first.repo, first.file) : null;
}
/** The places asked for a plan: the fixed ones, and another source when the choices name one (by its host; asked for a file it must hand out). */
function placesFor(plan, choices) {
    const source = sourceOfChoices(choices);
    if (!source) return PLACES;
    const steps = plan.steps.filter((step) => placesOfStep(step, choices).includes(OTHER_SOURCE));
    const probe = sourceProbe(source, steps, choices);
    return { ...PLACES, [OTHER_SOURCE]: { name: new URL(source).host, kind: 'model', url: probe || source, file: probe !== null } }; // `file`: the answer must hand out that file
}
/** The places of a plan, in PLACES' order: [{ id, name, kind, url, steps: the ids of the steps that take from it, takes: their titles, taken }]. */
function planPlaces(plan, choices, strings) {
    const all = placesFor(plan, choices);
    return Object.keys(all).map((id) => {
        const steps = plan.steps.filter((step) => placesOfStep(step, choices).includes(id));
        // `byYaori`: a step takes from it by Yaori's own request (BY_YAORI); any other place is fetched by another program with its own network settings (Ollama, Docker, pip)
        return { id, ...all[id], byYaori: BY_YAORI.includes(id) && steps.some((step) => ownFiles(step) || splitCandidates(step)), steps: [...new Set(steps.map((step) => step.id))], takes: [...new Set(steps.map((step) => stepTitle(step, strings)))],
            taken: steps.map((step) => ({ step: step.id, title: stepTitle(step, strings) })) }; // `taken`: each step with its title (the window names what is left without some steps)
    }).filter((place) => place.steps.length);
}
/**
 * What the window's "Details" say of the request to a place: the host and the port asked first, whether the place sent the
 * request on to another host (`sentOn`: `host` is then that one, where the files are handed out), and how long a stage (the name, the connection, TLS) that
 * did not answer was waited for (seconds; reach.js's limit).
 */
function askedOf(place, found) {
    const first = new URL(place.url);
    return { asked: first.hostname, port: Number(first.port) || 443, sentOn: found.host !== first.hostname, waited: reach.STEP_MS / 1000 };
}
/** One place asked, as the window shows it: reached or where it stopped (the count of addresses, not the addresses). */
function placeShown(place, found) {
    const { reached, refused, status, stoppedAt, code, host, addresses } = found;
    const noFile = Boolean(place.file) && reached && !refused && status !== 200 && status !== 206; // another source that answers, but not with the file asked
    // The one place that says it (R13; the windows read it). `failed`: not reached, refusing, or another source without the file.
    // `unusable`: failed, and Yaori itself takes from it, so its steps cannot work now; a place only another program takes from
    // (with a proxy or a mirror of its own, which Yaori's request does not use) stops nothing beforehand.
    const failed = !reached || refused || noFile;
    return { id: place.id, name: place.name, kind: place.kind, steps: place.steps, takes: place.takes, taken: place.taken, ...askedOf(place, found), reached, refused, noFile, failed, unusable: failed && place.byYaori === true, status, stoppedAt, code, host, v4: addresses ? addresses.v4.length : null, v6: addresses ? addresses.v6.length : null };
}
/** The words of a place that cannot be used now: "Hugging Face (…where it stopped…)". */
function placeSaid(place, strings) {
    return place.name + ' (' + (place.reached ? format(place.noFile ? strings.reachNoFile : strings.reachRefused, { status: place.status }) : strings['reachAt_' + place.stoppedAt]) + ')';
}
/**
 * T329: the places of a plan asked now ({ reach: each place, at: when, seconds: how long it took }); with one not reached or refusing, `error` too: the
 * words every screen that asks the terms shows (nothing is planned or started on it). Asked again each time: nothing is remembered.
 */
async function reachedAnswer(plan, choices, strings, ask = reach.reachAll) {
    const places = planPlaces(plan, choices, strings);
    const started = Date.now();
    const found = await ask(places.map(({ id, url }) => ({ id, url })));
    const shown = places.map((place, index) => placeShown(place, found[index]));
    const unusable = shown.filter((place) => place.unusable);
    const answer = { reach: shown, at: new Date().toISOString(), seconds: Math.round((Date.now() - started) / 1000) }; // `seconds`: how long asking took
    return unusable.length ? { ...answer, error: format(strings.reachError, { places: unusable.map((place) => placeSaid(place, strings)).join(', ') }) } : answer;
}
/**
 * T329: the terms of choices once their places are reached (`terms(plan)`: the answer to give then, of the plan made here once,
 * R16); the reason and the places (`reach`, `at`) when one is not. `reached` (the window's lighter choices of one press, whose
 * places were asked a moment ago): not asked again. An answer of terms that is a refusal carries no places: only a place that
 * cannot be used is answered with `reach`.
 */
async function termsWhenReached(asked, strings, terms, ask) {
    const { room, reached: asked_, ...choices } = asked;
    let plan;
    try { sourceOfChoices(choices); plan = setupPlan(choices); } // an address of another source that is none: refused here
    catch (error) {
        if (!(error instanceof ChoiceError)) throw error;
        return { error: choiceFailure(error, strings).message };
    }
    if (asked_ === true) return terms(plan);
    const reached = await reachedAnswer(plan, choices, strings, ask);
    if (reached.error) return reached;
    const answer = await terms(plan);
    return answer.error ? { ...answer, reached: true } : { ...answer, reach: reached.reach }; // `reached`: refused after its places were asked (the window's next, lighter choice does not ask them again)
}

/**
 * T305: the terms answer asked with room ([Auto setup], before its [Agree]): each thing with its full text (license-texts.js) and,
 * when a llama-server runs a step, the llama.cpp build it downloads first counted with the models (in the table and on its disk);
 * `program`: { build } of it, or { why } when its size cannot be told (the table says "-").
 */
async function roomAnswer(asked, strings, { download = llamaCpp.buildDownload, texts = licenseTexts.withTexts, check = diskSpace.diskCheck, running, made } = {}) {
    const { room, ...choices } = asked;
    let plan = null;
    const refused = answered(choices, strings, (one) => { plan = one; return []; }, made); // the plan made once (R16; T329: `made`, the one termsWhenReached made)
    if (!plan) return refused;
    let counted;
    try { counted = await llamaRoom(choices, plan.steps, download, running); }
    catch (error) { return { error: strings.errorChoice + ' (' + error.message + ')' }; } // 0.9.73.6: launch.json not readable…: told with its cause, not left unanswered
    const { program, extra } = counted;
    const answer = planAnswer(plan, strings, check(choices, { extra }));
    return { ...answer, terms: await texts(answer.terms), program: program && (program.error ? { why: program.error } : { build: program.build, here: program.here }) };
}
/**
 * T305 (the 0.9.73 audit's A73-03): the room llama.cpp takes on its disk when a step of the plan (`steps`) runs llama-server, told
 * as installLlamaCppProgram gets it (buildDownload: the same release and folder, the build chosen, else the automatic one): nothing
 * when that build is here already, its download when not (what it unpacks to is not known before: the screen says so). The terms
 * of [Auto setup] and the run's own check of the disks (runPlan) both count it; one that cannot be told counts nothing (`program.error`).
 */
async function llamaRoom(choices, steps, download = llamaCpp.buildDownload, running = runningNow) {
    const llama = steps.filter((step) => step.llama);
    if (!llama.length) return { program: null, extra: [] };
    const dir = path.join(diskSpace.LOCAL_DIR, 'llama-cpp');
    const fetchImpl = fetchedOnce(); // the release asked once for every build (R16)
    const programs = await Promise.all(buildsTaken(choices, llama, running).map((kind) => download(kind, { dir, fetchImpl })));
    const bytes = programs.reduce((sum, program) => sum + (program.bytes || 0), 0);
    // the build the screen tells of (auto-setup.js roomOf): one not told first (its size is not counted), else one to download (it unpacks), else the first
    const program = programs.find((item) => item.error) || programs.find((item) => !item.here) || programs[0];
    return { program, extra: bytes ? [{ label: 'llama.cpp', dir, bytes }] : [] };
}
/** A fetch that asks each address once (its answer's body kept and given again): the builds of one look share llama.cpp's release. */
function fetchedOnce(fetchImpl = fetch) {
    const asked = new Map();
    return (url, options) => {
        if (!asked.has(String(url))) asked.set(String(url), fetchImpl(url, options).then(async (response) => ({ body: await response.arrayBuffer(), status: response.status, headers: response.headers })));
        return asked.get(String(url)).then(({ body, status, headers }) => new Response(status === 204 || status === 304 ? null : body.slice(0), { status, headers }));
    };
}
/**
 * The 0.9.73.1 audit's A731-01: the builds the llama-server `steps` run, each once (a kind; null: the build for any GPU), as the
 * setups take them: the build chosen; "auto", the automatic one; none or "keep" (each stays on its build), the build each step's
 * server runs now (`running`: launch.json's, llama-server-setup.js runningBuilds), else (none yet, or the build for any GPU, which
 * keptBuild leaves to the automatic order) the automatic one.
 */
function buildsTaken(choices, steps, running) {
    const chosen = chosenKind(choices);
    if (chosen) return [chosen];
    const auto = autoKindOf(choices);
    if (choices && choices.llama && choices.llama.kind === 'auto') return [auto];
    const now = running();
    const kinds = steps.map((step) => {
        const kept = now.find((item) => item.role === step.id);
        return (kept && llamaServer.keptKind(kept.kind)) || auto; // as the setup keeps it (llama-server-setup.js keptBuild)
    });
    // 0.9.73.6: the build for any GPU (null: buildDownload takes GPU_BUILDS' build) is the same build as the kind that names it (Vulkan's): once
    const anyGpu = llamaCpp.gpuBuildKind(process.platform, process.arch);
    const idOf = (kind) => (kind ? kind.id : anyGpu);
    return kinds.filter((kind, index) => kinds.findIndex((other) => idOf(other) === idOf(kind)) === index);
}
/** A731-01: the build each llama-server setup set up runs now (launch.json; [] when there is none). */
function runningNow() {
    return llamaServer.runningBuilds(localLaunch.readLaunchFile(PACKAGE_ROOT), LLAMA_ROLES, process.platform + '-' + process.arch);
}
function termsOfBuilds(c, file) {
    const chosen = chosenKind(c);
    const kept = keptFor(c, file); // a chosen build that is not usable goes on to the automatic order (llama-server-setup.js workingServer)
    const kinds = [...(chosen ? [chosen] : []), ...llamaCpp.autoKinds(kept ? kept.gpus : [], kept ? kept.platform : process.platform, process.arch).map((one) => one.kind)];
    return [...new Set(kinds.filter((kind) => kind.terms).map((kind) => kind.terms))];
}
/** v0.8.15.160: --multi-gpu and its GPUs (T309: those the placement kept, `placed`); the balancer takes port 11434 of this PC and every GPU (v0.8.19.200: Qwen3-Embedding behind it too: embeddingPlace). */
function multiArgs(c, placed = null) {
    const gpus = placed && placed.placed.llm ? placed.placed.llm : Array.isArray(c.llm.gpus) ? c.llm.gpus.map(Number) : []; // T309: the GPUs of those chosen that hold the model beside the others
    if (gpus.length < 2 || !gpus.every((gpu) => Number.isInteger(gpu) && gpu >= 0) || new Set(gpus).size !== gpus.length) throw new ChoiceError('errorGpus');
    return ['--multi-gpu', '--gpus', gpus.join(',')];
}
/** v0.8.19.199: the image models chosen (`models`: [{ modelSource, model }], the window's [+]; else the one of modelSource and model), one step each. */
function imageSteps(img, lan) {
    const models = Array.isArray(img.models) && img.models.length ? img.models : [{ modelSource: img.modelSource, model: img.model }];
    const sizes = [img.size, ...models.slice(1).map((item) => addedModelSize(item.modelSource, img.size))];
    return models.map((item, index) => imageStep({ ...img, modelSource: item.modelSource, model: item.model, size: sizes[index] }, lan));
}
/**
 * v0.8.19.202: the window's size is the first model's (it shows that model's own). A model added with [+] that the size is too
 * large for (Stable Diffusion 1.5 after a 1024x1024 model) takes its own catalogue size; the whole plan used to be refused for it,
 * though nobody had typed a size.
 */
function addedModelSize(modelSource, size) {
    const entry = catalog.catalogEntry(modelSource);
    const best = entry ? catalog.catalogBestSize(modelSource) : null;
    if (!best) return size;
    try { require('./image-server.js').parseSize(String(size || image.DEFAULT_SIZE), best.split('x').map(Number)); return size; }
    catch { return entry.defaults?.size || best; }
}
/** One image model's step (until 0.8.19.198 in planSteps). */
function imageStep(img, lan) {
    // v0.8.15.172: the image server on one GPU of its own (never behind the balancer); the program and the model are the user's.
    const { programSource, modelSource, sd, model } = imageSources(img);
    const backend = String(img.backend || '');
    if (!IMAGE_BACKENDS.includes(backend)) throw new ChoiceError('errorChoice');
    // v0.8.19.4: one GPU, several ("0,1" or [0, 1]) or "all" (every GPU the program sees)
    const device = imageDeviceText(backend, img.device);
    const size = String(img.size || image.DEFAULT_SIZE);
    // v0.8.19.77: a catalogue model's size within its best size
    const best = catalog.catalogEntry(modelSource) ? catalog.catalogBestSize(modelSource) : null;
    try { require('./image-server.js').parseSize(size, best ? best.split('x').map(Number) : null); } catch { throw new ChoiceError('errorImageSize'); }
    const program = programSource === 'download' ? ['--get-program'] : ['--sd', sd];
    const args = [...program, ...imageModelArgs(modelSource, model), '--device', backend === 'cpu' ? 'cpu' : backend + ':' + device, '--size', size, ...lan];
    return { id: 'image', args, terms: imageTerms({ programSource, modelSource, model }) }; // T104: each image model's own (the first and those added)
}
/**
 * v0.8.15.173: the program from the official releases (programSource "download") or a file, the model from the catalogue
 * (modelSource = its id), a URL (modelSource "url", the URL in `model`) or a file, each under its license (acceptLicense).
 */
function imageSources(img) {
    const programSource = img.programSource === undefined ? 'file' : String(img.programSource);
    const modelSource = img.modelSource === undefined ? 'file' : String(img.modelSource);
    const sd = typeof img.sd === 'string' ? img.sd.trim() : '';
    const model = typeof img.model === 'string' ? img.model.trim() : '';
    checkImageSources(programSource, modelSource, sd, model, img.acceptLicense);
    return { programSource, modelSource, sd, model };
}
/** T54 (0.9.35.8): the checks of imageSources: a known choice, a program and a model where a file or URL is chosen, the license. */
function checkImageSources(programSource, modelSource, sd, model, acceptLicense) {
    if (programSource !== 'download' && programSource !== 'file') throw new ChoiceError('errorChoice');
    if (modelSource !== 'file' && modelSource !== 'url' && !catalog.catalogEntry(modelSource)) throw new ChoiceError('errorChoice');
    if ((programSource === 'file' && !sd) || ((modelSource === 'file' || modelSource === 'url') && !model)) throw new ChoiceError('errorImageProgram');
    if (modelSource !== 'file' && acceptLicense !== true) throw new ChoiceError('errorImageLicense');
}
function imageModelArgs(modelSource, model) {
    return modelSource === 'file' ? ['--model', model] : modelSource === 'url' ? ['--model-url', model, '--accept-license'] : ['--catalog', modelSource, '--accept-license'];
}

/**
 * v0.8.19.161: one step per candidate chosen (one or more, each one Ollama can install; v0.8.19.195: as many as the window's [+]
 * adds, until 0.8.19.194 three at most), on the Ollama of this PC (port 11434): not with --multi-gpu, whose balancer holds that port.
 */
function catalogSteps(c, on, common, placed = null) {
    if (!on('catalog')) return [];
    const ids = Array.isArray(c.catalog.ids) ? [...new Set(c.catalog.ids.map(String))] : [];
    if (!ids.length) throw new ChoiceError('errorCatalogCount');
    if (on('llm') && c.llm.multiGpu) throw new ChoiceError('errorMultiWithCatalog');
    const entries = ids.map((id) => llmCatalog.entryOf(id));
    if (!entries.every((entry) => entry && llmCatalog.installable(entry))) throw new ChoiceError('errorChoice');
    return entries.map((entry) => {
        const server = speechServer.serverOf(entry.install.builtin, c); // T73 (R13): a shipped one is llama-server's
        return server.llamaServer ? speechStep(server, c, placed) : candidateStep(entry, common);
    });
}
/** v0.8.19.162: a candidate's step by setup-catalog-llm.js (Ollama). T73: a shipped one is speechStep's. */
function candidateStep(entry, common) {
    return { id: 'catalog', model: entry.id, name: entry.name, args: [entry.id, ...common], terms: [TERMS_OF.ollama, ...candidatesTerms([entry])] }; // T104
}
/**
 * T73: a shipped speech model on llama-server (`server`: speechServer.serverOf's answer; setup-local-llm.js), under the licenses
 * its setup names (llama.cpp, the model). `llamaServer` marks the step for stepTerms (R13: the decision is serverOf's, not guessed from the terms).
 */
function speechStep(server, c, placed = null) {
    return { id: 'llm', llamaServer: true, llama: true, args: [server.size, ...lanArgs(c), ...llamaArgs(c), ...placedArgs(placed, 'llm')], terms: [...speechServer.licensesOf(llm.MODELS[server.size]), ...llamaTerms(c)] }; // T304: llamaArgs
}
/** The window's choice to open the servers to the LAN, as the setups take it. */
function lanArgs(c) { return c.lan ? ['--lan'] : []; }

/**
 * v0.8.19.114 (the setup says that it installs each thing under its terms): what the chosen setups install, each with
 * its license or terms and where to read them ({ name, terms, url, ifMissing }: ifMissing, only when this PC does not have it).
 * winget accepts its sources' agreements and the packages' (--accept-source-agreements --accept-package-agreements); the user
 * agrees to them here, before anything is installed. The licenses as their publishers state them (2026-11).
 */
// T305: `program`: a program (the [Auto setup] box lists it apart from the models); a model has none
const TERMS_OF = Object.freeze({
    winget: { name: 'winget (Microsoft): the agreements of its sources', terms: 'e.g. the Microsoft Store Terms of Transaction', url: 'https://aka.ms/microsoft-store-terms-of-transaction', ifMissing: true , program: true },
    ollama: { name: 'Ollama', terms: 'MIT License', url: 'https://github.com/ollama/ollama/blob/main/LICENSE', ifMissing: true , program: true },
    qwenEmbedding: { name: 'Qwen3-Embedding (Qwen, Alibaba Cloud)', terms: 'Apache License 2.0', url: 'https://ollama.com/library/qwen3-embedding' },
    python: { name: 'Python 3.12', terms: 'PSF License', url: 'https://docs.python.org/3/license.html', ifMissing: true , program: true },
    // T305 (found by the SBOM, T308): on Windows the BGE-M3 setup installs Microsoft's runtime when the one there is older than PyTorch needs (setup-bge-m3-sparse.js vcRedist)
    vcRedist: { name: 'Microsoft Visual C++ Redistributable (Windows)', terms: 'Microsoft Visual C++ Runtime license terms', url: 'https://visualstudio.microsoft.com/license-terms/vs2022-cruntime/', ifMissing: true, program: true },
    pytorch: { name: 'PyTorch', terms: 'BSD 3-Clause License', url: 'https://github.com/pytorch/pytorch/blob/main/LICENSE' , program: true },
    flagEmbedding: { name: 'FlagEmbedding (and the Python packages it needs, each under its own license on PyPI)', terms: 'MIT License', url: 'https://github.com/FlagOpen/FlagEmbedding/blob/master/LICENSE' , program: true },
    bgeM3: { name: 'BAAI/bge-m3 (the model)', terms: 'MIT License', url: 'https://huggingface.co/BAAI/bge-m3' },
    dockerDesktop: { name: 'Docker Desktop', terms: 'Docker Subscription Service Agreement (a paid subscription for larger businesses)', url: 'https://www.docker.com/legal/docker-subscription-service-agreement/', ifMissing: true , program: true },
    dockerEngine: { name: 'Docker Engine', terms: 'Apache License 2.0', url: 'https://github.com/moby/moby/blob/master/LICENSE', ifMissing: true , program: true },
    searxng: { name: 'SearXNG (container image searxng/searxng)', terms: 'GNU Affero General Public License v3.0', url: 'https://github.com/searxng/searxng/blob/master/LICENSE' , program: true },
    sdcpp: { name: 'stable-diffusion.cpp (the program)', terms: 'MIT License', url: 'https://github.com/leejet/stable-diffusion.cpp/blob/master/LICENSE' , program: true },
    llamacpp: llamaCpp.licenseOf('llama-gguf-split joins a model in parts; v0.8.19.162'),
});
/** T104: the steps whose setups may install their programs with winget on Windows (Ollama, Python, Docker Desktop). */
const WINGET_STEPS = new Set(['embedding', 'sparse', 'llm', 'catalog', 'search']);
/** T104: what one step installs: winget's agreements (Windows), Docker for the web search (Engine on Linux, else Desktop), Microsoft's C++ runtime for BGE-M3 (Windows; T305), then the step's own. */
function stepTerms(step, platform) {
    const winget = platform === 'win32' && WINGET_STEPS.has(step.id) && !step.llamaServer ? [TERMS_OF.winget] : []; // T73: llama-server is not installed with winget (speechStep's mark)
    const docker = step.id === 'search' ? [platform === 'linux' ? TERMS_OF.dockerEngine : TERMS_OF.dockerDesktop] : [];
    const runtime = platform === 'win32' && step.id === 'sparse' ? [TERMS_OF.vcRedist] : []; // T305: before PyTorch, which needs it
    return [...winget, ...docker, ...runtime, ...step.terms];
}
/** T104: each thing once, in the order the steps install them. */
function uniqueTerms(list) {
    const seen = new Set();
    return list.filter((item) => { const key = [item.name, item.terms, item.url].join('\n'); if (seen.has(key)) return false; seen.add(key); return true; });
}
/** T104: a plan's id: the SHA-256 of the steps it runs and of the licenses and terms it shows. */
function planId(steps, terms) {
    const text = JSON.stringify({ steps: steps.map((step) => [step.script, ...step.args]), terms: terms.map((item) => [item.name, item.terms, item.url, item.ifMissing === true]) });
    return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}
/**
 * T104 (the confirmation listed what it guessed from the choices, apart from the steps: the candidates on every GPU and the image
 * models added were missing from it): the setup of the choices, resolved once: its steps (planSteps), what they install under
 * which licenses and terms (each step's own, stepTerms) and its id (planId). The question shows these terms with the id, and a
 * run sets up these steps only when given that id (plannedSteps); a ChoiceError when the choices cannot be set up.
 */
function setupPlan(choices, platform = process.platform) {
    const steps = planSteps(choices);
    const terms = uniqueTerms(steps.flatMap((step) => stepTerms(step, platform).map((item) => ({ ...item, step: step.id })))); // T305: step (the box's rows)
    return { steps, terms, id: planId(steps, terms) };
}
/** What the chosen setups install, each with its license or terms and where to read them (setupPlan's terms). */
function thirdPartyTerms(choices, platform = process.platform) { return setupPlan(choices, platform).terms; }
/** v0.8.19.162: llama.cpp when a candidate in several files is chosen (its llama-gguf-split may join the parts), then each candidate under its license (T73: these are Ollama's steps, so the page of what Ollama pulls). */
function candidatesTerms(entries) {
    return [...(entries.some((entry) => entry.install.split) ? [TERMS_OF.llamacpp] : []), ...entries.map((entry) => ({ name: entry.name, terms: entry.license, url: llmCatalog.ollamaPageOf(entry) }))];
}
/** v0.8.19.161: the candidates chosen that the list has. */
function catalogEntries(c) { return (Array.isArray(c.catalog.ids) ? c.catalog.ids : []).map((id) => llmCatalog.entryOf(String(id))).filter(Boolean); }
/** One image model's: stable-diffusion.cpp when it is downloaded, the catalogue model's licenses, or the file at a URL (yours to check). */
function imageTerms(image) {
    const list = image.programSource === 'download' ? [TERMS_OF.sdcpp] : [];
    const entry = catalog.catalogEntry(String(image.modelSource));
    if (entry) for (const license of catalog.entryLicenses(entry)) list.push({ name: license.applies, terms: license.name, url: license.url });
    if (image.modelSource === 'url') list.push({ name: String(image.model || ''), terms: 'the license of the file at that address (yours to check)', url: String(image.model || '') });
    return list;
}
/** The lines shown before the setup starts (the intro, one line per thing of a plan's `terms`; the question is the caller's). */
function termsLines(terms, strings) {
    const lines = [strings.termsIntro];
    for (const item of terms) lines.push('- ' + item.name + (item.ifMissing ? ' ' + strings.termsIfMissing : '') + ': ' + item.terms + '  ' + item.url);
    return lines;
}

/** v0.8.19.4: the window's GPU choice as --device takes it after "<backend>:" — "0", "0,1" or "all"; a mistake is errorImageDevice. */
function imageDeviceText(backend, value) {
    if (backend === 'cpu') return '0';
    const text = Array.isArray(value) ? value.join(',') : String(value === undefined || value === null ? '' : value).trim().toLowerCase();
    if (text === 'all') return 'all';
    const items = text.split(',').map((item) => item.trim());
    const numbers = items.map(Number);
    if (!text || !items.every((item) => /^\d{1,2}$/u.test(item)) || new Set(numbers).size !== numbers.length || numbers.length > require('./image-server.js').MAX_DEVICES) throw new ChoiceError('errorImageDevice');
    return numbers.join(',');
}

/** v0.8.19.161: the URL of each candidate chosen (Ollama's: the Yaori screen adds the candidate to the AI models with it). */
function catalogUrls(c, on, host, strings) {
    if (!on('catalog')) return [];
    return catalogEntries(c).map((entry) => ({ label: format(strings.urlCatalog, { model: entry.name }), url: 'http://' + host + ':' + speechServer.serverOf(entry.install.builtin, c).port + '/v1' })); // T73 (R13): the port of its server
}

/** v0.8.19.199: the speech AI's URL: with --multi-gpu the balancer's one URL for the candidates chosen (or the shipped model). */
function llmUrl(c, host, strings) {
    const candidates = c.llm.multiGpu && Array.isArray(c.llm.candidates) ? c.llm.candidates.map((id) => llmCatalog.entryOf(String(id))).filter(Boolean).map((entry) => entry.name) : [];
    const model = llm.MODELS[c.llm.size || llm.DEFAULT_SIZE];
    const label = candidates.length ? candidates.join(', ') : model.label;
    // v0.8.15.160: with --multi-gpu the balancer's one URL, for the AI model and its Aux model alike.
    // T73 (R13): the server speechServer.serverOf decides: on one GPU llama-server's port
    const server = speechServer.serverOf(c.llm.size || llm.DEFAULT_SIZE, c);
    return { label: format(server.llamaServer ? strings.urlSpeech : strings.urlBalancer, { model: label, aux: candidates.length ? label : model.auxLabel || model.label }), url: 'http://' + host + ':' + server.port + '/v1' };
}
/** v0.8.19.199: the image server's URL for each image model chosen. */
function imageUrls(img, host, strings) {
    const models = Array.isArray(img.models) && img.models.length ? img.models : [{ modelSource: img.modelSource, model: img.model }];
    return models.map((item) => imageUrl(item, host, strings));
}
function imageUrl(item, host, strings) {
    // v0.8.15.172: the model id is the model file's name without its extension (setup-local-image.js); v0.8.15.173: a
    // catalogue model's id is the id itself (a URL's: its file name).
    const source = item.modelSource === undefined ? 'file' : String(item.modelSource);
    const model = source !== 'file' && source !== 'url' ? source : path.basename(String(item.model || '').trim().replace(/\\/gu, '/').split('?')[0]).replace(/\.[A-Za-z0-9]+$/u, '');
    return { label: format(strings.urlImage, { model }), url: 'http://' + host + ':' + image.DEFAULT_PORT + '/v1' };
}

/**
 * v0.8.19.205 (the image models behind the load balancer): the address Yaori is given for a PC's image models: the balancer's
 * image entrance (balancer-images.js: /yaori-images on the balancer's port) when the PC has the balancer, else the image
 * server's own port.
 */
function imageBase(host, viaBalancer) {
    return viaBalancer ? 'http://' + host + ':' + OLLAMA_PORT + balancerImages.IMAGE_PREFIX + '/v1' : 'http://' + host + ':' + image.DEFAULT_PORT + '/v1';
}
/** Whether this PC has the balancer: this setup puts it there (the speech AI on several GPUs), or start-all starts one (launch.json). */
function balancerHere(c, { localDir = PACKAGE_ROOT, readFile } = {}) {
    if (c.llm && c.llm.enabled && c.llm.multiGpu) return true;
    // v0.8.20.14 (R10): no launch.json is "nothing set up"; one that cannot be read is an error (it was "no balancer", and the URLs shown were the image server's own)
    // v0.8.22.15: the whole list through its own check (local-launch.js readLaunchFile), as start-all reads it: a list start-all refuses is not read here as one without a balancer
    const launched = localLaunch.readLaunchFile(localDir, readFile);
    return launched !== null && Object.values(launched.servers).some((entry) => entry.dir === 'llm-balancer');
}
/** The image models' URLs (imageUrls) at `base`. */
function imageUrlsAt(img, base, strings) { return imageUrls(img, '', strings).map((entry) => ({ ...entry, url: base })); }
/** The URLs to enter in Yaori (its "Details"): the LAN address with --lan, else this PC. */
function serverUrls(choices, lan, strings) {
    const c = choices || {};
    const on = (part) => Boolean(c[part] && c[part].enabled);
    const host = c.lan && lan.length ? lan[0] : '127.0.0.1';
    const urls = [];
    if (on('embedding')) urls.push({ label: format(strings.urlEmbedding, { model: qwen.MODELS[c.embedding.size || EMBEDDING_DEFAULT_SIZE].label }), url: 'http://' + host + ':' + OLLAMA_PORT + '/v1' });
    if (on('sparse')) urls.push({ label: strings.urlSparse, url: 'http://' + host + ':' + sparse.DEFAULT_PORT });
    if (on('vlEmbedding')) urls.push({ label: format(strings.urlEmbedding, { model: vlEmbedding.MODELS[c.vlEmbedding.size || vlEmbedding.DEFAULT_SIZE].label }), url: 'http://' + host + ':' + vlEmbedding.DEFAULT_PORT + '/v1' }); // T162; T316: on the LAN with --lan, as the other Embeddings
    if (on('llm')) urls.push(llmUrl(c, host, strings)); // v0.8.19.199: llmUrl
    urls.push(...catalogUrls(c, on, host, strings)); // v0.8.19.161
    if (on('image')) urls.push(...imageUrlsAt(c.image, imageBase(host, balancerHere(c)), strings)); // v0.8.19.199: one per image model; v0.8.19.205: through the balancer when this PC has it
    if (on('search')) urls.push({ label: strings.urlSearch, url: 'http://' + host + ':' + searxng.DEFAULT_PORT });
    return urls;
}

/**
 * The output of a setup as lines for the log: escape sequences taken out, and a line a download keeps rewriting (ending in
 * a carriage return) handed to `progress` instead, so the log holds each line once.
 * v0.8.19.55 (installing the speaking model from [API keys / local LLM settings] filled "What the setting prints" with hundreds to thousands of `pulling …` lines): `ollama pull` redraws its whole progress block about every 0.1 s
 * without carriage returns: it hides the cursor (ESC[?25l), moves it up to the block's first line (ESC[A, or ESC[nA), goes to
 * the line's start (ESC[1G), writes each line followed by ESC[K and a line feed (none after the last), and shows the cursor
 * (ESC[?25h); when it stops, one line feed. Taking the sequences out made every redraw new lines. Now such a block (from a
 * cursor hidden or moved up) is kept as rows of a small screen: a redrawn row only updates `progress`; when the block ends (a
 * line ends below it while nothing is being drawn, e.g. Ollama's last line feed) or the output ends, each row's last state is
 * written once (a row already in the log as it is, not again). Output without these sequences is handled as before.
 */
const MAX_BLOCK_ROWS = 500;  // a block that grows past this is written out (a program that never ends its drawing)
const RECENT_LINES = 200;    // the lines last written, for a redraw that moves above its block
class LineCleaner {
    constructor(writeLine, progress) {
        this.writeLine = writeLine;
        this.progress = progress;
        this.current = '';
        this.carriageReturn = false; // a CR that may still be the first half of CRLF
        this.escape = '';            // an escape sequence not complete yet (a chunk may end inside one)
        this.block = null;           // { rows, logged, row, drawing, fresh } while a program redraws lines in place
        this.recent = [];
    }
    log(line) {
        this.writeLine(line);
        this.recent.push(line);
        if (this.recent.length > RECENT_LINES) this.recent.shift();
    }
    push(chunk) {
        for (const char of String(chunk)) {
            if (this.escape) {
                this.escape += char;
                const done = this.escape.length === 2 ? !'[]'.includes(char)
                    : this.escape[1] === '[' ? /[@-~]/u.test(char)
                    : char === '\u0007' || this.escape.endsWith('\u001b\\');
                if (done) { const sequence = this.escape; this.escape = ''; this.sequence(sequence); }
                continue;
            }
            if (char === '\u001b') { this.escape = char; continue; }
            if (this.block) { this.blockChar(char); continue; }
            if (this.carriageReturn) {
                this.carriageReturn = false;
                if (char === '\n') { this.log(this.current); this.current = ''; continue; }
                if (this.current.trim()) this.progress(this.current.trim());
                this.current = '';
            }
            if (char === '\n') { this.log(this.current); this.current = ''; }
            else if (char === '\r') this.carriageReturn = true;
            else this.current += char;
        }
    }
    /** A complete escape sequence: outside a block only the start of one matters (the others are dropped, as before). */
    sequence(text) {
        const csi = /^\u001b\[([0-9;?]*)([@-~])$/u.exec(text);
        if (!csi) return; // OSC and the rest: dropped
        const [, parameter, final] = csi;
        const startsDrawing = parameter === '?25' && final === 'l';
        if (!this.block) {
            if (!startsDrawing && final !== 'A') return;
            this.openBlock();
        }
        this.blockSequence(this.block, parameter, final);
    }
    /** A control sequence inside a block: the cursor hidden or shown, moved up, back to the line's start, or the line erased. */
    blockSequence(block, parameter, final) {
        if (parameter === '?25' && final === 'l') block.drawing = true;
        else if (parameter === '?25' && final === 'h') { block.drawing = false; this.shown(block, block.row, this.current); } // a drawing done: its last line too
        else if (final === 'A') this.cursorUp(block, parameter);
        else if (final === 'G' || (final === 'K' && parameter === '2')) {
            block.fresh = true; // back to the line's start (and erased): what is written next replaces the row
        } else if (final === 'K') {
            if (block.fresh) { this.current = ''; block.fresh = false; }
        }
    }
    /** A block begins (a cursor hidden or moved up): a line a carriage return left open goes to the progress, the current line is its first row. */
    openBlock() {
        if (this.carriageReturn) { this.carriageReturn = false; if (this.current.trim()) this.progress(this.current.trim()); this.current = ''; }
        this.block = { rows: [this.current], logged: [null], shown: [null], row: 0, drawing: false, fresh: false, pulled: 0 };
    }
    /** ESC[nA: the cursor `parameter` rows up (at least 1); above the block, the lines already in the log become its rows (a row redrawn as it is is not written again). */
    cursorUp(block, parameter) {
        block.rows[block.row] = this.current;
        const up = Math.max(1, Number.parseInt(parameter, 10) || 1);
        while (up > block.row && block.pulled < this.recent.length) {
            const line = this.recent[this.recent.length - 1 - block.pulled];
            block.pulled++;
            block.rows.unshift(line); block.logged.unshift(line); block.shown.unshift(line); block.row++;
        }
        block.row = Math.max(0, block.row - up);
        this.current = block.rows[block.row];
        block.fresh = false;
    }
    blockChar(char) {
        const block = this.block;
        if (char === '\r') { block.fresh = true; return; } // a CRLF ends the row with its line feed; a lone CR rewrites it
        if (char !== '\n') {
            if (block.fresh) { this.current = ''; block.fresh = false; }
            this.current += char;
            return;
        }
        // a row is done
        block.rows[block.row] = this.current;
        this.shown(block, block.row, this.current);
        const bottom = block.row === block.rows.length - 1;
        block.row++;
        if (block.row === block.rows.length) { block.rows.push(''); block.logged.push(null); block.shown.push(null); }
        this.current = block.rows[block.row];
        block.fresh = true;
        if ((bottom && !block.drawing) || block.rows.length > MAX_BLOCK_ROWS) this.closeBlock();
    }
    /** A row redrawn with another text than it showed: the progress shows it (so the line that moves is the one shown). */
    shown(block, row, text) {
        if (!text.trim() || text === block.shown[row]) return;
        block.shown[row] = text;
        this.progress(text.trim());
    }
    /** Each row of the block in its last state, once (not a row the log has as it is; not the empty rows below its last line). */
    closeBlock() {
        const block = this.block;
        this.block = null;
        block.rows[block.row] = this.current;
        this.current = '';
        let last = block.rows.length;
        while (last > 0 && block.rows[last - 1] === '' && block.logged[last - 1] === null) last--;
        for (let index = 0; index < last; index++) {
            if (block.rows[index] !== block.logged[index]) this.log(block.rows[index]);
        }
    }
    end() {
        if (this.block) this.closeBlock();
        this.escape = ''; this.carriageReturn = false; if (this.current) this.writeLine(this.current); this.current = '';
    }
}

/**
 * v0.8.19.207 (what only the commands of servers/local/command-line did is in the window; the commands are gone): the
 * arguments of one action on this PC's image server, as its setup takes them (setup-local-image.js):
 *   "remove", a model the server holds:              --remove-model (the model out of the server, with its files no other model uses; the server starts again)
 *   "try", a GPU the server uses, by name ("vulkan1"): --try-device (a small test picture on that GPU of the running server)
 * Only a model and a GPU of the server's own settings are passed on; anything else is a ChoiceError(key).
 */
function imageActionArgs(action, value, config) {
    const port = ['--port', String(config.listen.port)];
    if (action === 'remove') {
        if (!config.models.some((model) => model.name === value)) throw new ChoiceError('errorImageActionModel');
        return ['--remove-model', value, ...port];
    }
    if (action !== 'try') throw new ChoiceError('errorChoice');
    const device = config.devices.find((item) => require('./image-server.js').deviceName(item) === value);
    if (!device) throw new ChoiceError('errorImageActionDevice');
    return ['--try-device', device.backend === 'cpu' ? 'cpu' : device.backend + ':' + device.index, ...port];
}
/** v0.8.19.207: that action done, with what the setup said: { ok, action, lines }. */
async function imageServerAction(action, value, deps = {}) {
    const strings = loadStrings(deps.language);
    const found = image.readExisting(image.serverFiles(deps.localDir || PACKAGE_ROOT).config, deps.readFile);
    if (!found.config) return { ok: false, action, lines: [strings.imageActionNoServer] };
    let args;
    try { args = imageActionArgs(action, String(value ?? ''), found.config); }
    catch (error) {
        if (!(error instanceof ChoiceError)) throw error;
        return { ok: false, action, lines: [strings[error.message] || error.message] };
    }
    const lines = [];
    const code = await (deps.runStep || runStep)({ script: SCRIPTS.image, args }, { appendLog: (line) => lines.push(line), progress: () => {} });
    return { ok: code === 0, action, lines };
}

/** The removal of the window's list (installed.js removeItems); a choice it refuses (not there, shared, a program in use) is answered with its key. */
async function removedAnswer({ ids, list } = {}, deps = {}) {
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) throw new Error('The items to remove must be a list of their ids.');
    try { return await installed.removeItems(ids, deps, list && Array.isArray(list.items) ? list : null); }
    catch (error) {
        if (!(error instanceof installed.RemoveError)) throw error;
        return { ok: false, removed: [], failed: [{ id: error.id, key: error.key }], lines: [], list: installed.installedList(deps) };
    }
}

/** T311: the ids an update's run names (choices.update: { ids }), checked. */
function updateIds(update) {
    if (!update || !Array.isArray(update.ids) || !update.ids.every((id) => typeof id === 'string' && id)) throw new Error('choices.update must be { ids: [the ids of the items updated] }.');
    return update.ids;
}

/** One setup, its output into the log; its exit code. */
// v0.8.18.8: each setup runs in a folder Yaori never replaces (local-server-setup.js neutralFolder), so nothing it starts (an
// installer that starts Ollama's app, say) keeps servers/local/setup as its current folder; the setups find their files by __dirname.
function runStep(step, { node = process.execPath, appendLog, progress, spawn = childProcess.spawn, env = process.env, cwd = neutralFolder() || HERE }) {
    return new Promise((resolve) => {
        let child;
        try {
            child = spawn(node, [path.join(HERE, step.script), ...step.args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
        } catch (error) {
            appendLog('ERROR: ' + (error && error.message ? error.message : String(error)));
            resolve(1);
            return;
        }
        const out = new LineCleaner(appendLog, progress);
        const err = new LineCleaner(appendLog, progress);
        child.stdout.on('data', (chunk) => out.push(chunk));
        child.stderr.on('data', (chunk) => err.push(chunk));
        child.on('error', (error) => { appendLog('ERROR: ' + error.message); });
        child.on('close', (code) => { out.end(); err.end(); resolve(code === null ? 1 : code); });
    });
}

/** "2026-11-07 09:51:08 +09:00": the time as the PC's clock shows it. */
function localTime(date) {
    const pad = (n) => String(n).padStart(2, '0');
    const offset = -date.getTimezoneOffset();
    const sign = offset >= 0 ? '+' : '-';
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds()) + ' ' + sign + pad(Math.floor(Math.abs(offset) / 60)) + ':' + pad(Math.abs(offset) % 60);
}

/** v0.8.19.161: a step's title: its words, a candidate's with its name. */
function stepTitle(step, strings) { return step.model ? format(strings.step_catalog, { model: step.name }) : strings['step_' + step.id]; }
/** A step's result (v0.8.19.161: out of runPlan, with the candidate's id): ok, and again (the Web search's "run it again"). */
function stepResult(step, title, code, lines = []) {
    const result = { id: step.id, ...(step.model ? { model: step.model } : {}), title, ok: code === 0, again: step.id === 'search' && code === searxng.AGAIN_EXIT, code };
    return result.ok ? result : { ...result, ...failureOf(lines) };
}
/**
 * T305 (the window's [See why]: the reason of a failed setup in words a user reads, not the log's): the kind of failure the
 * step's own lines say (the first kind whose words are in them; none: "unknown"), and the line that said it (for the curious).
 */
const FAILURE_KINDS = [
    ['source', /the file at the other source is not the one Hugging Face publishes|is not in the list of files this version of Yaori can check/u], // T329: model-catalog.js's two refusals of another source
    ['memory', /out of memory|not enough memory|insufficient memory|failed to allocate|cudaMalloc|OutOfDeviceMemory|PREFETCH_NO_MEMORY|MemoryError|paging file is too small|WinError 1455|cannot allocate memory|bad_alloc/iu],
    ['disk', /ENOSPC|no space left|disk is full|not enough space/iu],
    ['docker', /docker daemon|docker desktop is not running|cannot connect to the docker|docker: not found|docker engine/iu],
    ['port', /EADDRINUSE|address already in use|port is already/iu],
    ['refused', /EPERM|EACCES|access is denied|cancel+ed by the user|elevation|not elevated/iu],
    ['network', /ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|fetch failed|getaddrinfo|socket hang up|HTTP 5\d\d|network/iu],
];
function failureOf(lines) {
    const said = lines.map((line) => line.trim()).filter((line) => line && !line.startsWith('====='));
    const text = said.join('\n');
    const kind = (FAILURE_KINDS.find(([, words]) => words.test(text)) ?? ['unknown'])[0];
    const detail = [...said].reverse().find((line) => /error|failed/iu.test(line)) ?? said.at(-1) ?? '';
    return { why: kind, detail: detail.slice(0, 300) };
}

/** v0.8.19.195: one disk's answer as the window's words (its folder, GB free and needed, the models). */
function diskText(key, disk, strings) {
    return format(strings[key], { dir: disk.dir, free: diskSpace.gb(disk.freeBytes), need: diskSpace.gb(disk.needBytes), models: disk.models.join(', ') });
}
/**
 * v0.8.19.195: the steps of the choices (planSteps), refused (DiskError) when a disk has less free space than the models
 * chosen need, with a warning in the log for each disk that would have less than 1 GB left; the warnings are returned too.
 * T104: the steps of the plan agreed to only: refused (errorPlanNotAgreed) unless `agreedPlan` is the id of these choices' plan
 * (setupPlan), the one whose licenses and terms were asked; then nothing is set up.
 */
function plannedSteps(choices, strings, appendLog, check, agreedPlan, made = setupPlan(choices)) {
    const { steps, id } = made;
    appendLog('Plan: ' + id + ', agreed to: ' + (typeof agreedPlan === 'string' && agreedPlan ? agreedPlan : 'none'));
    if (agreedPlan !== id) throw new ChoiceError('errorPlanNotAgreed');
    sourceOfChoices(choices); // T329: an address of another source that is none sets up nothing
    const disks = (check || diskSpace.diskCheck)(choices);
    const short = disks.filter((disk) => disk.level === 'short');
    if (short.length) throw new DiskError(short.map((disk) => diskText('errorDiskShort', disk, strings)).join('\n'));
    const warnings = disks.filter((disk) => disk.level === 'tight').map((disk) => diskText('warningDiskTight', disk, strings));
    for (const line of warnings) appendLog('WARNING: ' + line);
    for (const disk of disks.filter((item) => item.level === 'unknown')) appendLog('Note: the free space of ' + disk.dir + ' is not known (' + diskSpace.gb(disk.needBytes) + ' GB are needed there).');
    return { steps, warnings };
}
/**
 * T311: an update's room (updates.js updatedRun): the disks that have not the room for what it downloads (`extra`, diskCheck's), as
 * the window's answer of a run refused (the words of a run whose disk is short), or null.
 */
function updateRoom(strings, check = diskSpace.diskCheck) {
    return (extra) => {
        const short = check({}, { extra }).filter((disk) => disk.level === 'short');
        if (!short.length) return null;
        return { ok: false, again: false, steps: [], urls: [], title: strings.failedTitle, message: short.map((disk) => diskText('errorDiskShort', disk, strings)).join('\n') };
    };
}
/** v0.8.19.195: what the log and the window say of choices that cannot be set up. */
function choiceFailure(error, strings) {
    const key = error instanceof ChoiceError ? error.message : 'errorChoice';
    if (error instanceof DiskError) return { log: key + ': ' + error.text, message: error.text };
    if (error instanceof GpuRoomError) { const text = format(strings.errorGpuRoom, { parts: error.parts }); return { log: key + ': ' + text, message: text }; } // T309
    if (!(error instanceof ChoiceError)) return { log: key + ': ' + error.message, message: strings.errorChoice }; // 0.9.73.5: an unexpected failure (launch.json not readable…) keeps its cause in the log
    return { log: key, message: strings[key] || strings.errorChoice };
}

/** The setup's log: the file (emptied, its folder made) and the window's lines, and the throttled progress line beside it. */
function setupLog(logFile, onLine, onProgress) {
    const appendLog = (line) => { if (logFile) fs.appendFileSync(logFile, line + '\n', 'utf8'); if (onLine) onLine(line); };
    let lastProgress = 0;
    const progress = (line) => {
        if (onProgress) onProgress(line);
        if (!logFile) return;
        const time = Date.now();
        if (time - lastProgress < 300) return;
        lastProgress = time;
        try { fs.writeFileSync(logFile + '.progress', line, 'utf8'); } catch { /* the window reads it now and then */ }
    };
    if (logFile) writeWithFolder(logFile, '', 'utf8');
    return { appendLog, progress };
}
/** The log's first lines: the version, the time, the choices, Node and the proxy. */
function logHeader(appendLog, choices, now, env) {
    appendLog('Yaori local server setup v' + VERSION);
    appendLog('Time: ' + localTime(now)); // v0.8.15.175: the PC's own time (easier to read than an ISO/UTC time)
    appendLog('Choices: ' + JSON.stringify(choices));
    appendLog('Node: ' + process.version + ', proxy settings: ' + proxySettings(env)); // v0.8.19.162: what fetch goes through
}
/** Runs the steps one after another (each one even when one before it failed), logging each, and returns their results. */
async function runSteps(steps, strings, logFile, { appendLog, progress, spawn, node, env, choices = {}, reachAsk }) {
    const results = [];
    for (const step of steps) {
        const title = stepTitle(step, strings); // v0.8.19.161: a candidate by its name
        appendLog('');
        appendLog('===== ' + step.script + ' ' + step.args.join(' '));
        if (logFile) { try { fs.writeFileSync(logFile + '.progress', title, 'utf8'); } catch { /* shown later */ } }
        const lines = []; // T305: the step's own lines (what it failed of, when it does)
        const stepLog = (line) => { lines.push(String(line)); appendLog(line); };
        const code = await runStep(step, { appendLog: stepLog, progress, ...(spawn ? { spawn } : {}), ...(node ? { node } : {}), ...(env ? { env } : {}) });
        appendLog('===== exit code ' + code);
        const kept = catalog.keptNames(lines); // T329: the files here that were not the published ones, kept beside (said under the step)
        results.push(await withStopped({ ...stepResult(step, title, code, lines.slice(-200)), ...(kept.length ? { kept } : {}) }, step, { choices, strings, appendLog, ask: reachAsk }));
    }
    return results;
}
/**
 * T329: a step that failed of the network (failureOf): its places asked now, and what the window says of it (`detail`) is where
 * the request stops (the places that cannot be used), or, when every place answers now, that they are reached (the run's next
 * try goes on from what is here). Any other result as it is.
 */
async function withStopped(result, step, { choices, strings, appendLog, ask = reach.reachAll }) {
    if (result.ok || result.why !== 'network') return result;
    const places = planPlaces({ steps: [step] }, choices, strings);
    if (!places.length) return result;
    const found = await ask(places.map(({ id, url }) => ({ id, url })));
    const shown = places.map((place, index) => placeShown(place, found[index]));
    const unusable = shown.filter((place) => place.failed); // after a failure: every place of the step that does not answer
    const detail = unusable.length ? format(strings.reachStopped, { places: unusable.map((place) => placeSaid(place, strings)).join(', ') }) : format(strings.reachBack, { places: shown.map((place) => place.name).join(', ') });
    appendLog('Reach: ' + shown.map((place) => place.host + ' ' + (place.reached ? 'HTTP ' + place.status : place.stoppedAt + ' ' + place.code)).join(', '));
    return { ...result, detail, stopped: true };
}
/** The window's answer to the steps' results: ok, again (only "run it again" failures), the lines, the URLs and the title. */
function planOutcome(choices, results, warnings, addresses, strings) {
    const ok = results.every((step) => step.ok);
    const again = !ok && results.every((step) => step.ok || step.again);
    // T329: under a step that failed of the network, where its request stops now (withStopped's words); under one whose setup kept a file of this device beside, its name
    const under = (step) => [...(step.stopped ? [step.detail] : []), ...(step.kept ? [format(strings.updatesKeptOwn, { files: step.kept.join(', ') })] : [])].map((line) => '\n  ' + line).join('');
    const lineOf = (step) => format(step.ok ? strings.stepDone : step.again ? strings.stepAgain : strings.stepFailed, { step: step.title }) + under(step);
    const urls = serverUrls(choices, addresses, strings);
    const message = [
        ...warnings, // v0.8.19.195: a disk nearly full
        ...results.map(lineOf),
        '',
        ok ? strings.doneMessage : again ? strings.againMessage : strings.failedMessage,
        ...(choices && choices.lan ? [] : ['', strings.notLanNote]),
    ].join('\n');
    return { ok, again, steps: results, urls, title: ok ? strings.doneTitle : again ? strings.againTitle : strings.failedTitle, message };
}
/**
 * Runs the setups of the choices one after another (each one even when one before it failed) and reports each.
 * T104: `agreedPlan`, the id of the plan agreed to (the terms' `plan`); a run without it, or of other choices, sets up nothing.
 */
async function runPlan(choices, { logFile, language, lan, now = new Date(), spawn, node, env, onLine, onProgress, diskCheck, agreedPlan, llamaDownload, llamaRunning, reachAsk } = {}) {
    const strings = loadStrings(language);
    const { appendLog, progress } = setupLog(logFile, onLine, onProgress);
    logHeader(appendLog, choices, now, env);
    let steps, warnings;
    try {
        const made = setupPlan(choices);
        // A73-03: llama.cpp counted as the terms of [Auto setup] count it; asked of its release only for the plan agreed to
        const { extra } = agreedPlan === made.id ? await llamaRoom(choices, made.steps, llamaDownload, llamaRunning) : { extra: [] };
        ({ steps, warnings } = plannedSteps(choices, strings, appendLog, (c) => (diskCheck || diskSpace.diskCheck)(c, { extra }), agreedPlan, made));
    } catch (error) { // v0.8.19.195: and the disks' space
        const failure = choiceFailure(error, strings);
        appendLog('ERROR: ' + failure.log);
        return { ok: false, again: false, steps: [], urls: [], title: strings.failedTitle, message: failure.message, logFile: logFile || '' };
    }
    const addresses = lan || lanAddresses(networkInterfaces()).map((item) => item.address);
    const results = await runSteps(steps, strings, logFile, { appendLog, progress, spawn, node, env, choices, reachAsk });
    const outcome = planOutcome(choices, results, warnings, addresses, strings);
    if (logFile) { try { fs.rmSync(logFile + '.progress', { force: true }); } catch { /* left behind: harmless */ } }
    return { ...outcome, logFile: logFile || '' };
}

function stamp(date = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return date.getFullYear() + p(date.getMonth() + 1) + p(date.getDate()) + '-' + p(date.getHours()) + p(date.getMinutes()) + p(date.getSeconds());
}
/**
 * T104: the answer of `terms`: the question, the lines of what the plan of the choices installs and the plan's id
 * ({ question, lines, plan }; T305: with `terms`, the same things as data, and `disks`, the room each disk has (diskCheck) when `room` is asked with the choices, else none), or, when the choices cannot be set up, why ({ error }: the window's words, as a run would say).
 */
function termsAnswer(asked, strings, check = diskSpace.diskCheck, made) {
    const { room, ...choices } = asked;
    // T305: asked (`room`: [Auto setup], before its [Agree]), the room on each disk; [Set up]'s one press is checked once, by the run (which refuses a short disk)
    return answered(choices, strings, () => (room ? check(choices) : []), made);
}
/** T305 (out of termsAnswer): the answer of choices (without `room`) with the disks `disksOf(plan)` finds, or why they cannot be set up. */
function answered(choices, strings, disksOf, made) { // T329: `made`, the plan of the choices when the caller made it already (R16)
    try {
        const plan = made || setupPlan(choices);
        return planAnswer(plan, strings, disksOf(plan));
    } catch (error) {
        if (!(error instanceof ChoiceError)) throw error;
        return { error: choiceFailure(error, strings).message };
    }
}
/** The answer of a plan: the question, its lines, its id, each thing as data (the box of [Auto setup] lists them), the disks found (`found`), each download and the steps. */
function planAnswer(plan, strings, found) {
    const disks = found.map(({ level, needBytes, downloadBytes, freeBytes, dir }) => ({ level, needGb: diskSpace.gb(needBytes), downloadGb: diskSpace.gb(downloadBytes), freeGb: freeBytes === null ? null : diskSpace.gb(freeBytes), dir }));
    const downloads = found.flatMap((disk) => disk.sizes).map(({ label, bytes }) => ({ label, gb: diskSpace.gb(bytes) })); // each model's own download
    const steps = plan.steps.map((step) => ({ id: step.id, title: stepTitle(step, strings), llama: step.llama === true })); // T305: the box's list while it runs; llama: a llama-server runs it (the steps given llamaArgs mark it)
    return { question: strings.confirm, lines: termsLines(plan.terms, strings), plan: plan.id, terms: plan.terms, disks, downloads, steps };
}
/** Where the window keeps its logs: servers/local/logs. */
function newLogFile(now = new Date(), root = PACKAGE_ROOT) { return path.join(root, 'logs', 'setup-' + stamp(now) + '.log'); }

/**
 * T305: a run kept for the window (its options, each part's last run; read again as it is now, so that the other program's run that
 * ended meanwhile is kept too); a run refused before its steps changes nothing. Not kept (the file cannot be read or written): the
 * run is not shown as ended well, with the reason, and the reason goes to the console as every error of the command.
 */
function keptAfter(result, choices, logFile, root = PACKAGE_ROOT) {
    if (!result.steps.length) return Promise.resolve(result);
    return Promise.resolve().then(() => setupState.keepRun(root, choices, result.steps, { at: new Date().toISOString(), log: logFile })).then(() => result, (error) => {
        const reason = String(error && error.message ? error.message : error);
        console.error(reason);
        return { ...result, ok: false, message: `${result.message}\n\n${reason}` };
    });
}

module.exports = { withStopped /* T329 */, planOutcome /* T329 */, useSource /* T329 */, sourceOfChoices /* T329 */, planPlaces /* T329 */, reachedAnswer /* T329 */, termsWhenReached /* T329 */, llamaArgs /* T311 */, placementOf /* T309 */, imageMemoryArgs /* T309 */, imageGpuNumbers /* T309 */, updateIds, updateRoom, removedAnswer, keptAfter, failureOf, FAILURE_KINDS, llamaTerms, llamaBuilds, roomAnswer, llamaRoom, fetchedOnce, autoKindOf, gpuBudgetMiB, gpusForWindow, imageBackendsOn, DIAGNOSIS_FILE, diagnosis, readDiagnosis, imageGpusOf, imageListingOf, llmStep, multiArgs, embeddingPlace, sparseDevice, imageSteps, imageStep, imageSources, imageModelArgs, llmUrl, imageUrls, imageUrl, imageBase, balancerHere, imageUrlsAt, imageActionArgs, imageServerAction, catalogSteps, thirdPartyTerms, termsLines, setupPlan, termsAnswer, installedImageServer, imageDevices, imageDeviceText, VERSION, PACKAGE_ROOT, STEP_ORDER, SCRIPTS, IMAGE_BACKENDS, ChoiceError, DiskError, diskText, plannedSteps, choiceFailure, loadStrings, format, recommend, isNvidia, gpuText, noGpuText, findInstaller, findImageProgram, imageCatalog, imageCatalogFor, detect, summaryLines, planSteps, serverUrls, LineCleaner, runStep, runPlan, newLogFile, localTime };

/**
 * T329: the other source of the choices given to this process and to the setups it runs (model-catalog.js reads it where a file of
 * Hugging Face is asked for); an address that is none is left to the plan, which refuses it in the window's words.
 */
function useSource(choices, env = process.env) {
    let source = null;
    try { source = sourceOfChoices(choices); } catch { /* refused by the plan (termsWhenReached, plannedSteps) */ }
    if (source) env[catalog.SOURCE_ENV] = source; else delete env[catalog.SOURCE_ENV];
}

if (require.main === module) {
    const [mode, ...rest] = process.argv.slice(2);
    const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
    if (mode === 'detect' && rest[0]) {
        // v0.8.19.199: node ui-backend.js detect [refresh] <result.json> [language]: the kept diagnosis, or a new one
        const refresh = rest[0] === 'refresh';
        const [out, language] = refresh ? rest.slice(1) : rest;
        // v0.8.22.17 (R10): a kept diagnosis (or this PC's image server's settings) that cannot be read ends this with code 1 and the
        // error as its last line, which names the file (the error was not caught: the last line was Node's version, and Akane
        // Chat, which shows the last line, said "failed" without the file)
        try {
            const found = diagnosis({ refresh, file: process.env.AKANECHAT_PC_DIAGNOSIS_FILE || DIAGNOSIS_FILE }); // the variable: a test's own file
            const summary = summaryLines(found, loadStrings(language));
            // v0.8.19.28: gpuSummary, the first line (v0.8.19.195: every maker's GPUs; until 0.8.19.194 nvidia-smi's, which an image model's [Install on this PC] left out)
            write(out, { ...found, summary, gpuSummary: summary[0] });
        } catch (error) { console.error(String(error && error.message ? error.message : error)); process.exitCode = 1; }
    } else if (mode === 'run' && rest[2]) {
        const choices = JSON.parse(fs.readFileSync(rest[0], 'utf8').replace(/^﻿/u, ''));
        // T104: node ui-backend.js run <choices.json> <log file> <result.json> [language] [plan agreed to]
        // T305: the window's kept state is read before anything starts (R10: one that cannot be read refuses the run, with its reason)
        // T311: an update (choices.update: the ids of the window's list) keeps what it replaces until it works (updates.js updatedRun)
        useSource(choices); // T329
        const runOf = (c, { ollamaUpdate = [] } = {}) => runPlan(c, { logFile: rest[1], language: rest[3], agreedPlan: rest[4], env: ollamaUpdate.length ? { ...process.env, [ollamaPull.UPDATE_ENV]: ollamaUpdate.join(' ') } : undefined });
        const { update, ...plain } = choices;
        Promise.resolve().then(() => setupState.readSetupState(PACKAGE_ROOT)).then(() => (update ? updates.updatedRun(updateIds(update), plain, runOf, { roomShort: updateRoom(loadStrings(rest[3])) }) : runOf(plain)))
            .then((result) => keptAfter(result, updates.keptChoices(plain), rest[1])).then((result) => {
                write(rest[2], result);
                process.exitCode = result.ok ? 0 : 1;
            }).catch((error) => {
            write(rest[2], { ok: false, again: false, steps: [], urls: [], title: 'ERROR', message: String(error && error.message ? error.message : error), logFile: rest[1] });
            process.exitCode = 1;
        });
    } else if (mode === 'terms' && rest[1]) {
        // v0.8.19.114: node ui-backend.js terms <choices.json> <result.json> [language]: the window's lines before it asks;
        // T195: with the question asked over them (every screen that installs asks the same, image-server-editor.js agreedToTerms)
        // T104: and the plan's id (`plan`), which the run is given once they are agreed to; choices that cannot be set up: their reason (`error`)
        const choices = JSON.parse(fs.readFileSync(rest[0], 'utf8').replace(/^\uFEFF/u, ''));
        const strings = loadStrings(rest[2]);
        useSource(choices); // T329
        // T305: asked with room ([Auto setup]), each thing with its full text and llama.cpp's download (roomAnswer), read in the box before its [Agree]
        // T329: the places the plan takes from asked first; one not reached: its reason, nothing planned
        const { reached, ...asked } = choices;
        const terms = (made) => (asked.room === true ? roomAnswer(asked, strings, { made }) : termsAnswer(asked, strings, undefined, made));
        termsWhenReached(choices, strings, terms).then((answer) => write(rest[1], answer), (error) => { write(rest[1], { error: String(error && error.message ? error.message : error) }); process.exitCode = 1; });
    } else if (mode === 'image-server' && rest[2]) {
        // v0.8.19.207: node ui-backend.js image-server <remove|try> <model or GPU> <result.json> [language]
        imageServerAction(rest[0], rest[1], { language: rest[3] }).then((result) => { write(rest[2], result); process.exitCode = result.ok ? 0 : 1; }, (error) => {
            write(rest[2], { ok: false, action: rest[0], lines: [String(error && error.message ? error.message : error)] });
            process.exitCode = 1;
        });
    } else if (mode === 'installed' && rest[0]) {
        try { write(rest[0], installed.installedList()); }
        catch (error) { console.error(String(error && error.message ? error.message : error)); process.exitCode = 1; }
    } else if (mode === 'updates' && rest[0]) {
        updates.checkUpdates().then((answer) => write(rest[0], answer), (error) => { console.error(String(error && error.message ? error.message : error)); process.exitCode = 1; });
    } else if (mode === 'recover' && rest[0]) {
        updates.recoverKept().then((kinds) => write(rest[0], { ok: true, restored: kinds }), (error) => { console.error(String(error && error.message ? error.message : error)); process.exitCode = 1; });
    } else if (mode === 'rollback' && rest[1]) {
        updates.rollBack(rest[0]).then((answer) => { write(rest[1], answer); process.exitCode = answer.ok ? 0 : 1; }, (error) => { console.error(String(error && error.message ? error.message : error)); process.exitCode = 1; });
    } else if (mode === 'remove' && rest[1]) {
        removedAnswer(JSON.parse(fs.readFileSync(rest[0], 'utf8'))).then((answer) => { write(rest[1], answer); process.exitCode = answer.ok ? 0 : 1; },
            (error) => { console.error(String(error && error.message ? error.message : error)); process.exitCode = 1; });
    } else if (mode === 'devices' && rest[1]) {
        // v0.8.19.4: node ui-backend.js devices <program or ""> <result.json> [language]
        try { write(rest[1], imageDevices(rest[0], loadStrings(rest[2]))); }
        catch (error) { write(rest[1], { ok: false, program: rest[0], devices: [], text: String(error && error.message ? error.message : error) }); process.exitCode = 1; }
    } else {
        console.error('Usage: node ui-backend.js detect <result.json> [language]');
        console.error('       node ui-backend.js devices <program or ""> <result.json> [language]');
        console.error('       node ui-backend.js image-server <remove|try> <model or GPU> <result.json> [language]');
        console.error('       node ui-backend.js run <choices.json> <log file> <result.json> [language] [plan agreed to]');
        console.error('       node ui-backend.js terms <choices.json> <result.json> [language]');
        console.error('       node ui-backend.js installed <result.json> [language]');
        console.error('       node ui-backend.js remove <ids.json> <result.json> [language]');
        console.error('       node ui-backend.js updates <result.json> [language]');
        console.error('       node ui-backend.js rollback <id> <result.json> [language]');
        process.exitCode = 2;
    }
}
