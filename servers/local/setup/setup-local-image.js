'use strict';
// v0.8.15.172 (pictures by an image-generation model on a local GPU; the image server on a GPU of its own, apart
// from the LLMs and their balancer, so that a picture is never stopped for a speech request): sets up the image server
// (image-server.js, an OpenAI-compatible /v1/images/generations in front of stable-diffusion.cpp) so that it runs now and
// is started by start-all (v0.8.16.1: servers/local/launch.json; nothing starts with the PC), on one GPU. Nothing is downloaded: the user provides the stable-diffusion.cpp program (a release build of
// https://github.com/leejet/stable-diffusion.cpp for this PC's GPU: Vulkan runs on every GPU, CUDA on NVIDIA, ROCm on AMD,
// or the CPU build) and the model file (a Stable Diffusion / SDXL / FLUX checkpoint, .safetensors / .gguf / .ckpt). It
// changes nothing of Yaori: the URL and the model name are registered in the AI model's Details ("Image server (local)";
// Yaori v0.8.15.174) or written into models.json "imageModels" (MODELS-JSON 18.), and a
// Character chooses the image model in Heaven's Door's "Edit" or Gold Experience's creation. Run by
// Yaori's window "Add local AI models" (ui-backend.js; until 0.8.19.206 also by the commands of servers/local/command-line). Plain JavaScript, English console text only.
// v0.8.15.177 (every picture ran sd-cli, which loaded the whole model each time, so one picture took minutes):
// the image server runs stable-diffusion.cpp's own server (sd-server, in the same release folder as sd-cli) once and keeps the model loaded.
// --sd may name sd-server itself or sd-cli / sd: sd-server is taken from the same folder, and without it nothing is changed.
// v0.8.16.1 (the product is portable; no %LOCALAPPDATA%, no autostart): the server runs from servers/local/setup,
// its settings, log and models are in servers/local/image-server, and the Launcher starts and stops it (local-launch.js).
// v0.8.19.4 (the report on the image server of v0.8.19.1, items 1 to 3 and its fixes 2, 4 and 7): the image server
// holds every model installed and runs them on several GPUs. A setup adds its model to the server's list (one of the same name is
// replaced) instead of writing the settings anew, and sets the GPUs: --device vulkan:0,1 or vulkan:all (every GPU the program
// lists). Each GPU is kept with its name from --list-devices (and its PCI address when listed), so that the image server finds it
// again when the numbers change. The test picture is drawn on each GPU in turn, its name said first, so that the GPU that works
// in the Task Manager can be seen (--try-device later). --remove-model.
// v0.8.19.208 (the commands are gone since 0.8.19.207): only the options the window gives are read (parseArgs).
const fs = require('node:fs');
const path = require('node:path');
const imageServer = require('./image-server.js');
const placement = require('./gpu-placement.js'); // T309
const sdRelease = require('./sd-release.js'); // v0.8.15.173
const catalog = require('./model-catalog.js'); // v0.8.15.173
const { lanTarget, firewallPlan, firewallOpened, launchTools, consoleLines, writeWithFolder, runQuiet, runOutput, runShown, delay, waitUntil, ask } = require('./local-server-setup.js');
const launch = require('./local-launch.js'); // v0.8.16.1
const storedFile = require('./stored-file.cjs'); // v0.8.20.14 (R10): the one entry for reading stored data

const DEFAULT_PORT = 8070;
const DEFAULT_SIZE = '768x768';
const DEFAULT_STEPS = 20;
const DEFAULT_TIMEOUT_SECONDS = 1800;
const DEFAULT_MODEL_ID = 'img-local';
const FIREWALL_RULE = 'YaoriImageServer';
/** v0.8.16.1: the server's folder under servers/local, and its entry in launch.json. */
const SERVER_FOLDER = 'image-server';
const LAUNCH_KEY = 'imageServer';
/** servers/local of this deployment (this file is servers/local/setup/setup-local-image.js). */
const LOCAL_DIR = path.resolve(__dirname, '..');
const TEST_SIZE = '256x256';
const TEST_STEPS = 4;
const MODEL_FILE_EXTENSIONS = Object.freeze(['.safetensors', '.gguf', '.ckpt', '.pt', '.pth', '.bin']);
/** The names --sd may point at (the window looks for them too): sd-server itself, or sd-cli / sd of the same release folder. */
const PROGRAM_NAMES = Object.freeze(['sd-server', 'sd', 'sd-cli', 'sd-server.exe', 'sd.exe', 'sd-cli.exe']);
/** v0.8.15.177: the program the image server runs (started once, the model kept loaded). */
const SD_SERVER_NAMES = Object.freeze(['sd-server', 'sd-server.exe']);
/**
 * v0.8.17.3 (--sd works with the folder or the program, with or without a "\" at the end of the folder): the path
 * as given, without the spaces around it, the quote mark Windows leaves at the end when a quoted path ends with "\"
 * ("C:\sd\" arrives as C:\sd"), and the "\" or "/" at the end (a drive's or the file system's root keeps its own).
 */
function cleanPath(value) {
    let text = String(value).trim();
    if (text.endsWith('"') && !text.startsWith('"')) text = text.slice(0, -1);
    if (text.length > 1 && text.startsWith('"') && text.endsWith('"')) text = text.slice(1, -1);
    while (/[\\/]$/u.test(text) && !/^(?:[A-Za-z]:)?[\\/]$/u.test(text)) text = text.slice(0, -1);
    return text;
}
/** Whether a path is a folder (false when it is not there). */
function isDirectory(target) { try { return fs.statSync(target).isDirectory(); } catch { return false; } }

/**
 * v0.8.19.91 (the next ten most complex functions to 20 or less, by meaning; parseArgs was 106): the options
 * that take no value and what each sets (Windows' /y and /? as --y and --?).
 */
const SWITCHES = {
    '--yes': (o) => { o.yes = true; }, '-y': (o) => { o.yes = true; }, '--y': (o) => { o.yes = true; },
    '--lan': (o) => { o.lan = true; },
    '--get-program': (o) => { o.getProgram = true; },
    '--accept-license': (o) => { o.acceptLicense = true; },
};
/** v0.8.19.91: the options that take the next argument as their value, and what each sets with it. */
const VALUED = {
    '--sd': (o, v) => { o.sd = cleanPath(v); },
    '--model': (o, v) => { o.model = v; },
    '--device': (o, v) => { o.device = v; },
    '--size': (o, v) => { o.size = v; o.sizeGiven = true; },
    '--catalog': (o, v) => { o.catalog = v; },
    '--model-url': (o, v) => { o.modelUrl = v; },
    '--port': (o, v) => { o.port = Number(v); },
    '--remove-model': (o, v) => { o.removeModel = v; },
    '--try-device': (o, v) => { o.tryDevice = v; },
    '--catalog-file': (o, v) => { o.catalogFile = v; }, // v0.8.19.116
    '--gpu-memory': (o, v) => { o.gpuMemory = placement.readGpusArgument(v, '--gpu-memory'); }, // T309: the GPUs' memory left for the image models (gpu-placement.js gpusArgument)
};

/**
 * The options the window gives (ui-backend.js). v0.8.19.91: read (readOptions), then checked by what is asked: an action on
 * this PC's image server, or a setup (setupChecked). v0.8.19.208 (the commands are gone): only what the window gives is
 * read: no --help, --check, --list-catalog, --list-devices, --list-models, --model-name, --models-dir, --sd-arg, --steps,
 * --timeout, --sd-server-port, --no-test.
 */
function parseArgs(argv) {
    const options = readOptions(argv);
    // v0.8.19.4: the actions on the image server of this PC (its settings), each alone
    if (options.removeModel !== null || options.tryDevice !== null) return serverActionChecked(options);
    return setupChecked(options);
}

/** v0.8.19.91: the options as given (each option's value checked only for being there). */
function readOptions(argv) {
    const options = { sd: null, model: null, device: null, size: DEFAULT_SIZE, steps: DEFAULT_STEPS, timeout: DEFAULT_TIMEOUT_SECONDS, port: DEFAULT_PORT, lan: false, yes: false,
        // v0.8.15.173: the downloads
        getProgram: false, catalog: null, modelUrl: null, acceptLicense: false, sizeGiven: false,
        removeModel: null, tryDevice: null /* v0.8.19.4 */, catalogFile: null /* v0.8.19.116 */, gpuMemory: [] /* T309 */ };
    for (let index = 0; index < argv.length; index++) {
        const arg = argv[index];
        const name = arg.replace(/^\//u, '--');
        if (Object.hasOwn(SWITCHES, name)) { SWITCHES[name](options); continue; }
        if (!Object.hasOwn(VALUED, name)) throw new Error('unknown option ' + arg);
        const next = argv[index + 1];
        if (next === undefined || next === '') throw new Error(name + ' needs a value');
        VALUED[name](options, next);
        index++;
    }
    return options;
}

/** v0.8.19.4: --remove-model or --try-device, each alone (with --port: the image server's port). */
function serverActionChecked(options) {
    const actions = [options.removeModel !== null, options.tryDevice !== null].filter(Boolean).length;
    if (actions > 1 || options.sd || options.getProgram || options.model || options.catalog || options.modelUrl || options.device || options.gpuMemory.length) throw new Error('--remove-model and --try-device each go alone (with --port: the image server\'s port)');
    if (options.tryDevice !== null) options.tryDevice = parseDevice(options.tryDevice);
    checkPort(options.port, '--port');
    return options;
}

/** v0.8.19.91 (from parseArgs): a setup: the program, the model (one way), the device, the numbers and the model's name. */
function setupChecked(options) {
    if (options.sd && options.getProgram) throw new Error('give either --sd <program> or --get-program, not both');
    if (!options.sd && !options.getProgram) throw new Error('--sd <the stable-diffusion.cpp program> is required, or --get-program to download the latest release');
    checkModelSource(options);
    checkCatalogFile(options); // v0.8.19.116
    if (!options.device) throw new Error('--device is required: vulkan:0, cuda:0, rocm:0 ... or cpu');
    // v0.8.19.4: one GPU, several (vulkan:0,1) or every GPU the program lists (vulkan:all); options.device is the first
    options.devices = parseDevices(options.device);
    options.device = firstDevice(options.devices);
    checkNumbers(options);
    options.modelName = setupModelName(options);
    // v0.8.19.208 (the message named --model-name, which the window never gave): the model's id is its file's name
    if (!/^[A-Za-z0-9._-]{1,80}$/u.test(options.modelName)) throw new Error('the model file\'s name must be 1 to 80 letters, digits, ".", "_" or "-" (it is "' + options.modelName + '"): rename the file and choose it again');
    // v0.8.19.77 (the largest a model draws is the size it is best at): a catalogue model's --size within its best size
    if (options.sizeGiven) imageServer.parseSize(options.size, imageServer.bestSizeOf({ name: options.modelName }));
    return options;
}

/** v0.8.15.173: the model one way only (a file, a catalogue model or a URL to download under its license). */
function checkModelSource(options) {
    const modelSources = [options.model ? '--model' : null, options.catalog ? '--catalog' : null, options.modelUrl ? '--model-url' : null].filter(Boolean);
    if (modelSources.length > 1) throw new Error('give the model one way only; got ' + modelSources.join(' and '));
    if (!modelSources.length) throw new Error('--model <the model file> is required (or --catalog <id> / --model-url <URL> to download one)');
    if (options.catalog && !catalog.catalogEntry(options.catalog)) throw new Error('--catalog: unknown model "' + options.catalog + '"');
    checkDownloadLicense(options);
    if (options.modelUrl) checkModelUrl(options.modelUrl);
}
/** T54 (0.9.37): a model downloaded (a catalogue model or a URL) only with --accept-license, its license shown for a catalogue model. */
function checkDownloadLicense(options) {
    if ((options.catalog || options.modelUrl) && !options.acceptLicense) throw new Error((options.catalog ? '--catalog' : '--model-url') + ' downloads a model under its own license: read it and add --accept-license to agree' + (options.catalog ? '\n' + catalog.licenseLines(catalog.catalogEntry(options.catalog)).join('\n') : ''));
}
/** T54 (0.9.37): --model-url is an http(s) URL. */
function checkModelUrl(modelUrl) {
    try { const url = new URL(modelUrl); if (!/^https?:$/u.test(url.protocol)) throw new Error('x'); } catch { throw new Error('--model-url must be an http(s) URL'); }
}

/** v0.8.19.116: --catalog-file only with --catalog of a model whose file comes from CivitAI. */
function checkCatalogFile(options) {
    if (options.catalogFile === null) return;
    if (!options.catalog || !catalog.catalogFromCivitai(catalog.catalogEntry(options.catalog))) throw new Error('--catalog-file goes with --catalog of a model from CivitAI');
}

/**
 * v0.8.19.116: what downloadCatalogModel needs for CivitAI: the key (the environment's CIVITAI_API_KEY, else the one the
 * window keeps in the image server's folder, .env) and the file at hand.
 */
function civitaiHow(options, deps, dir) {
    const env = deps.env || process.env;
    return { civitaiKey: env[catalog.CIVITAI_KEY_ENV] || savedCivitaiKey(dir, deps.readFile), catalogFile: options.catalogFile || '' };
}
/** v0.8.19.116: the CivitAI API key the window saved (servers/local/image-server/.env), or ''. */
function savedCivitaiKey(dir, readFile) {
    const text = storedFile.storedText(path.join(dir, '.env'), readFile) ?? ''; // v0.8.20.14 (R10): one that cannot be read is an error (it was "no key")
    const match = /^CIVITAI_API_KEY="([^"\r\n]+)"\s*$/mu.exec(text);
    return match ? match[1] : '';
}

/** v0.8.19.116: the model's "source" in the image server's settings: what was taken from CivitAI (none: nothing). */
function modelSource(got) {
    const parts = (got.sources || []).map(sourceText);
    return parts.length ? { source: parts.join('; ') } : {};
}
/** v0.8.19.116: one file taken from CivitAI (or given at hand) as text. */
function sourceText(item) {
    return item.atHand ? 'a file at hand: ' + item.atHand : item.modelName + ' ' + item.versionName + ' (CivitAI model ' + item.modelId + ', version ' + item.versionId + ', ' + item.site + ', ' + item.file + ')';
}
/** v0.8.19.116: the "source" field of a model of the settings (none: nothing). */
function sourceField(source) { return typeof source === 'string' && source ? { source } : {}; }

/** v0.8.19.91 (from parseArgs): the size and the two ports (the image server's, and stable-diffusion.cpp's: the next one, v0.8.15.177). */
function checkNumbers(options) {
    imageServer.parseSize(options.size);
    checkPort(options.port, '--port');
    options.sdServerPort = options.port + 1;
    checkPort(options.sdServerPort, 'the port after --port (stable-diffusion.cpp\'s)');
}

/** v0.8.19.91: a port number (1 to 65535). */
function checkPort(port, name) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(name + ' must be a port number');
}

/** v0.8.19.91 (from parseArgs): the model's name: the catalogue's id, the URL's file name, or the model file's name. */
function setupModelName(options) {
    if (options.catalog) return options.catalog;
    if (options.modelUrl) return decodeURIComponent(new URL(options.modelUrl).pathname.split('/').pop() || '').replace(/\.[A-Za-z0-9]+$/u, '');
    // the file's name on either OS's separator (the window of Windows may be checked on another OS)
    return String(options.model).split(/[\\/]/u).pop().replace(/\.[A-Za-z0-9]+$/u, '');
}

/**
 * v0.8.19.4: --device as the GPUs of the image server: "vulkan:0" -> { backend, indexes: [0] }, "vulkan:0,1" -> [0, 1],
 * "vulkan:all" -> indexes null (every GPU the program lists), "cpu" -> { backend: "cpu", indexes: [0] }.
 */
function parseDevices(text) {
    const value = String(text).trim().toLowerCase();
    if (value === 'cpu') return { backend: 'cpu', indexes: [0] };
    // T267: a Mac has one GPU, number 0: "all" (the window's "use every GPU", checked at first) is that GPU; metal:1 is refused
    if (value === 'metal:0' || value === 'metal:all') return { backend: 'metal', indexes: [0] };
    const match = /^(vulkan|cuda|rocm):(all|\d{1,2}(?:\s*,\s*\d{1,2})*)$/u.exec(value);
    if (!match) throw new Error('--device must be vulkan:N, cuda:N, rocm:N, metal:0 (N = the GPU number of that backend; several: vulkan:0,1; every GPU: vulkan:all) or cpu; got ' + text);
    if (match[2] === 'all') return { backend: match[1], indexes: null };
    const indexes = match[2].split(',').map((item) => Number(item.trim()));
    if (new Set(indexes).size !== indexes.length) throw new Error('--device names a GPU twice: ' + text);
    if (indexes.length > imageServer.MAX_DEVICES) throw new Error('--device: at most ' + imageServer.MAX_DEVICES + ' GPUs');
    return { backend: match[1], indexes };
}
/** The first GPU of parseDevices as { backend, index } (what one GPU was before v0.8.19.4). */
function firstDevice(devices) { return { backend: devices.backend, index: devices.indexes ? devices.indexes[0] : 0 }; }

/** "vulkan:0" -> { backend, index }; "cpu" -> { backend: "cpu", index: 0 }. */
function parseDevice(text) {
    const value = String(text).trim().toLowerCase();
    if (value === 'cpu') return { backend: 'cpu', index: 0 };
    if (value === 'metal:0') return { backend: 'metal', index: 0 }; // T267: a Mac's one GPU
    const match = /^(vulkan|cuda|rocm):(\d{1,2})$/u.exec(value);
    if (!match) throw new Error('--device must be vulkan:N, cuda:N, rocm:N, metal:0 (N = the GPU number of that backend) or cpu; got ' + text);
    return { backend: match[1], index: Number(match[2]) };
}

/** v0.8.16.1: the server's own folder, servers/local/image-server (its settings, log, models and the program downloaded). */
function serverDir(localDir = LOCAL_DIR) { return path.join(localDir, SERVER_FOLDER); }
/** The program runs from servers/local/setup (an update replaces it); the settings and the log are in the server's folder. */
function serverFiles(localDir = LOCAL_DIR) {
    const dir = serverDir(localDir);
    return { dir, script: path.join(localDir, 'setup', 'image-server.js'), config: path.join(dir, 'config.json'), log: path.join(dir, 'image-server.log') };
}
/** The launch.json entry: how start-all starts the server, asks whether it runs, and stop-all stops it (no absolute path of the deployment). */
function launchEntry(port) {
    return {
        label: 'Image server', dir: SERVER_FOLDER,
        start: [{ command: '${node}', args: ['${local}/setup/image-server.js', '--config', '${local}/' + SERVER_FOLDER + '/config.json', '--log', '${local}/' + SERVER_FOLDER + '/image-server.log'], env: {} }],
        health: 'http://127.0.0.1:' + port + '/health',
        stop: { kind: 'http', url: 'http://127.0.0.1:' + port + '/yaori-image-server/stop' },
    };
}

/**
 * v0.8.15.177: sd-server for the program --sd names (or --get-program found): the program itself when it is sd-server, else
 * sd-server (sd-server.exe) of the same folder; null when there is none there (the setup then changes nothing).
 * v0.8.17.2 (a report: --sd given the unpacked release folder found nothing, as the folder above it was searched): when --sd
 * names a folder, sd-server is looked for in that folder.
 */
function sdServerBeside(program, exists = fs.existsSync, p = path, isDir = isDirectory) {
    const base = p.basename(String(program)).toLowerCase();
    if (SD_SERVER_NAMES.includes(base) && !isDir(program)) return program;
    const dir = isDir(program) ? String(program) : p.dirname(String(program));
    for (const name of SD_SERVER_NAMES.filter((item) => (p === path.win32) === item.endsWith('.exe'))) { const candidate = p.join(dir, name); if (exists(candidate)) return candidate; }
    return null;
}

/**
 * The server's settings for the options (image-server.js readConfig checks them again when it starts). `resolved` (v0.8.15.173)
 * carries what the downloads decided: sd-server (v0.8.15.177: `sdServer`), the model's arguments and the device mode ("arg" for
 * a build with --list-devices / --backend, "env" otherwise).
 */
/**
 * T309: the GPUs of the settings with the memory each has left for the image models: from the placement (--gpu-memory, each GPU of
 * the program found by its PCI address or name, not by the diagnosis' number), else as the settings kept it for the same GPU (a model
 * added later without the placement keeps it), else none (it holds anything).
 */
function placedDevices(devices, gpus, existing) {
    const memory = placement.memoryByIdentity(devices, gpus);
    const before = (device) => ((existing && Array.isArray(existing.devices) ? existing.devices : []).find((item) => item.index === device.index && item.backend === device.backend && (item.gpu || null) === (device.gpu || null)) || {}).memoryMiB;
    return devices.map((device) => {
        const mib = Object.hasOwn(memory, device.index) ? memory[device.index] : gpus.length ? undefined : before(device);
        return Number.isInteger(mib) ? { ...device, memoryMiB: mib } : device;
    });
}
// v0.8.19.4 (item 1: the models installed are all kept and used): the settings of v0.8.19.4 — `existing` (the image
// server's settings as image-server.js readConfig read them, or null) keeps its models, one of the same id replaced in its place,
// and its API key; the GPUs are the ones of this setup (resolved.devices, with their names; else options.devices' numbers).
function serverConfig(options, bind, resolved = {}, existing = null) {
    const sdServer = resolved.sdServer || sdServerBeside(resolved.sd || options.sd);
    if (!sdServer) throw new Error('sd-server was not found beside ' + (resolved.sd || options.sd));
    const models = withModel(existing, setupModel(options, resolved));
    const devices = resolved.devices || (options.devices && options.devices.indexes ? options.devices.indexes : [options.device.index]).map((index) => ({ backend: options.device.backend, index: options.device.backend === 'cpu' ? 0 : index, mode: resolved.deviceMode || 'env' }));
    const placed = placedDevices(devices, options.gpuMemory || [], existing);
    return JSON.stringify({
        listen: { host: bind, port: options.port },
        sdServer: path.resolve(sdServer),
        sdServerPort: options.sdServerPort,
        models,
        devices: placed,
        timeoutSeconds: options.timeout,
        ...(existing && existing.apiKey ? { apiKey: existing.apiKey } : {}),
    }, null, 2) + '\n';
}

/** v0.8.19.4: the settings' models with this setup's: the others kept, one of the same name replaced, else it is added. */
function withModel(existing, model) {
    const kept = existing && Array.isArray(existing.models) ? existing.models.map(storedModel) : [];
    return kept.some((item) => item.name === model.name) ? kept.map((item) => (item.name === model.name ? model : item)) : [...kept, model];
}

/** The model this setup writes into the settings: its files, the catalogue's arguments and defaults, where it came from. */
function setupModel(options, resolved) {
    return {
        name: options.modelName,
        modelArgs: resolved.modelArgs ? resolved.modelArgs : options.model ? ['-m', path.resolve(options.model)] : [],
        extraArgs: [...(resolved.serverArgs || [])], // v0.8.17.6: the catalogue's serverArgs
        defaults: { size: options.size, steps: options.steps, ...(resolved.cfgScale !== undefined ? { cfgScale: resolved.cfgScale } : {}) }, // v0.8.17.6: cfgScale from the catalogue
        ...sourceField(resolved.source), // v0.8.19.116: the version taken from CivitAI
    };
}

/**
 * A model of the settings as it is written again (the others kept by a setup, or by a removal): every field image-server.js
 * read. v0.8.19.12: its "reference"; v0.8.19.116: its "source"; T157: its "contentFilter" (a removal also dropped "reference").
 */
function storedModel(item) {
    return {
        name: item.name, modelArgs: [...item.modelArgs], extraArgs: [...item.extraArgs], defaults: { ...item.defaults },
        ...(item.reference !== undefined ? { reference: item.reference } : {}), ...sourceField(item.source),
        ...(item.contentFilter ? { contentFilter: { ...item.contentFilter } } : {}),
    };
}

/**
 * v0.8.19.4: the image server's settings of this PC as image-server.js reads them: { config } (null when there are none).
 * v0.8.20.14 (R10): settings that are there and cannot be read, or are not such settings, are an error naming the file. The setup
 * used to write them anew with its model only (and say so): what is stored and cannot be read is not written over.
 */
function readExisting(file, readFile) {
    let raw = null; // T311 (R16): the settings as written too, every field kept (`config` is readConfig's, made anew), for a writer of them
    const config = storedFile.storedJson(file, (value) => { raw = value; return imageServer.readConfig(value); }, readFile);
    return config ? { config, raw } : { config };
}

/**
 * v0.8.19.4 (the report's fixes 2 and 4): the GPUs of the settings for --device. A program with --list-devices (`probe.devices`)
 * names them: every GPU of the backend for "all", else the numbers given, each with its name (and PCI address) as listed, so that
 * the image server finds it again when the numbers change. An older program takes the numbers as they are (no "all").
 * v0.8.19.5: "all" leaves out the GPUs that share the PC's memory (integrated GPUs; Vulkan says so with "uma: 1") when there is
 * a GPU of its own memory besides, so that pictures are not shared out to a much slower GPU; `notes` gets a line saying so.
 * A PC with integrated GPUs only uses them. Numbers given are used as they are.
 */
function chooseDevices(devices, probe, notes = []) {
    const mode = probe.mode;
    if (devices.backend === 'cpu') return [{ backend: 'cpu', index: 0, mode }];
    if (devices.backend === 'metal') return [{ backend: 'metal', index: 0, mode: 'env' }]; // T267: a Mac's one GPU, used by the Metal build by itself
    if (!probe.devices) {
        if (!devices.indexes) throw new Error('this build of the program has no --list-devices, so "' + devices.backend + ':all" cannot be told: give the GPU numbers (e.g. ' + devices.backend + ':0,1)');
        return devices.indexes.map((index) => ({ backend: devices.backend, index, mode }));
    }
    return listedDevices(devices, probe, notes, mode);
}
/** chooseDevices with a program that lists its GPUs (T267: split from chooseDevices; the same steps). */
function listedDevices(devices, probe, notes, mode) {
    const listed = imageServer.parseDeviceList(probe.devices.map((item) => item.name + '\t' + item.description).join('\n')).filter((item) => item.backend === devices.backend && item.index >= 0);
    const seen = probe.devices.map((item) => item.name + (item.description ? ' (' + item.description + ')' : '')).join(', ') || 'nothing';
    if (!listed.length) throw new Error('the program sees no ' + devices.backend + ' GPU. It sees: ' + seen + '.');
    const shared = probe.shared instanceof Set ? probe.shared : new Set();
    const every = imageServer.everyDevice(listed, shared); // A74-06: the windows narrow the image models by the same GPUs
    const left = listed.filter((item) => !every.includes(item) && shared.has(item.index));
    if (!devices.indexes && left.length) notes.push('Left out of "all": ' + left.map((item) => item.name + (item.description ? ' (' + item.description + ')' : '')).join(', ') + ' (it shares the PC\'s memory, an integrated GPU; give its number in --device to use it)');
    const chosen = devices.indexes ? devices.indexes.map((index) => listed.find((item) => item.index === index) || index) : every;
    const missing = chosen.filter((item) => typeof item === 'number');
    if (missing.length) throw new Error('the program sees no device ' + missing.map((index) => '"' + devices.backend + index + '"').join(', ') + '. It sees: ' + seen + '. Give --device accordingly (the backend of the build and its GPU numbers).');
    return chosen.map((item) => ({ backend: devices.backend, index: item.index, mode, ...(item.description ? { gpu: item.description } : {}), ...(item.pci ? { pci: item.pci } : {}) }));
}
/** v0.8.19.4: a GPU of the settings as the logs name it: vulkan1 "Example GPU". */
function gpuText(device) { return imageServer.deviceName(device) + (device.gpu ? ' "' + device.gpu + '"' : ''); }

/**
 * v0.8.15.173: how the program takes its device. A build whose --help names --list-devices takes `--backend <name>` (mode
 * "arg"); its devices are listed (name<TAB>description per line) and the chosen one must be among them. An older build gets
 * the backend's environment variable (mode "env"). Returns { mode, devices: [{ name, description }] | null }.
 */
function probeDevices(sd, helpOutput, device, runOutputImpl) {
    // T267: a Mac's GPU is not chosen by --backend (the Metal build uses it by itself), so it is not looked up in the list
    if (!/--list-devices/u.test(helpOutput) || device.backend === 'metal') return { mode: 'env', devices: null };
    const listed = runOutputImpl(sd, ['--list-devices'], { timeout: 60000 });
    // v0.8.19.5: read as the image server reads it (the program writes "Vulkan0", "CPU": 0.8.19.4 read only "vulkan0<TAB>")
    const devices = imageServer.parseDeviceList(listed.output).map((item) => ({ name: item.name, description: item.description }));
    if (!listed.ok && !devices.length) throw new Error(sd + ' --list-devices failed: ' + (listed.output.split(/\r?\n/u).filter(Boolean).at(-1) || 'no output'));
    const wanted = imageServer.deviceName(device);
    // v0.8.19.4: "all" (index null) and the other GPUs of a list are checked by chooseDevices
    if (device.index !== null && devices.length && !devices.some((item) => item.name.toLowerCase() === wanted)) throw new Error('the program sees no device "' + wanted + '". It sees: ' + devices.map((item) => item.name + (item.description ? ' (' + item.description + ')' : '')).join(', ') + '. Give --device accordingly (the backend of the build and its GPU number).');
    return { mode: 'arg', devices, shared: imageServer.sharedMemoryGpus(listed.output) }; // v0.8.19.5: the integrated GPUs (Vulkan)
}

/**
 * What the setup does (nothing of it is run here): the server's settings are written in its folder, an earlier server is asked
 * to stop (it holds the port), its launch.json entry is written and the server is started as start-all starts it. Each step
 * is { text, write }, { text, stopServer }, { text, launch: entry } or { text, start: entry }. v0.8.16.1: nothing is copied
 * out of the deployment and nothing starts at sign-in or with the PC (the Startup file and the systemd unit of 172 to 177.1
 * are gone; a one-off tool removes the ones an earlier setup wrote).
 */
function plan({ options, files, bind, resolved = {}, existing = null }) {
    const entry = launchEntry(options.port);
    // v0.8.19.4: the settings keep the models there (existing); the text says which ones and the GPUs
    const content = serverConfig(options, bind, resolved, existing);
    const written = JSON.parse(content);
    const others = written.models.map((model) => model.name).filter((name) => name !== options.modelName);
    return [
        { text: 'write its settings ' + files.config + ' (port ' + options.port + ' on ' + bind + '; sd-server on port ' + options.sdServerPort + (written.devices.length > 1 ? ' to ' + (options.sdServerPort + written.devices.length - 1) : '') + '; ' + written.devices.map(gpuText).join(', ') + (others.length ? '; the model "' + options.modelName + '" beside ' + others.map((name) => '"' + name + '"').join(', ') : '') + ')', write: { path: files.config, content } },
        { text: 'stop an earlier image server', stopServer: true },
        { text: 'have start-all start it and stop-all stop it: ' + launch.LAUNCH_FILE + ' "' + LAUNCH_KEY + '"', launch: entry },
        { text: 'start the server (' + bind + ':' + options.port + ')', start: entry },
    ];
}

/** An earlier server on this PC (it holds the port) is asked to stop. */
async function stopServer(port, fetchImpl = fetch, sleep = delay) {
    try { await fetchImpl('http://127.0.0.1:' + port + '/yaori-image-server/stop', { method: 'POST', signal: AbortSignal.timeout(3000) }); } catch { return; }
    await sleep(1000);
}

/** GET {base}/health: the server's state, or null. */
async function health(base, fetchImpl = fetch) {
    try {
        const response = await fetchImpl(base + '/health', { signal: AbortSignal.timeout(5000) });
        return response.ok ? await response.json() : null;
    } catch { return null; }
}

/** POST {base}/v1/images/generations as Yaori sends it; the size of the PNG and the time, or an Error. */
async function checkGeneration(base, modelName, { size = TEST_SIZE, steps = TEST_STEPS, timeoutMs = 1800000, fetchImpl = fetch, device = null } = {}) {
    const started = Date.now();
    const response = await require('./long-fetch.js').withoutNodeLimits(fetchImpl)(base + '/v1/images/generations', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        // v0.8.19.4: `device` (vulkan1) draws on that GPU of the image server (a request of this PC only)
        body: JSON.stringify({ model: modelName, prompt: 'a small red circle on a white background', n: 1, size, steps, response_format: 'b64_json', output_format: 'png', ...(device ? { device } : {}) }),
        signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await response.text();
    if (!response.ok) throw new Error('HTTP ' + response.status + ': ' + text.slice(0, 400));
    return { ms: Date.now() - started, bytes: pictureBytes(text) };
}
/** The size of the picture in checkGeneration's answer (T267, T54: split from checkGeneration), or an Error saying what is wrong. */
function pictureBytes(text) {
    let body;
    try { body = JSON.parse(text); } catch { throw new Error('the answer is not JSON: ' + text.slice(0, 300)); }
    const b64 = body && Array.isArray(body.data) && body.data[0] && body.data[0].b64_json;
    if (typeof b64 !== 'string' || !b64) throw new Error('the answer has no picture: ' + text.slice(0, 300));
    return Buffer.from(b64, 'base64').length;
}

/** The models.json entry and what to do on the screen. */
function screenSteps(options, base, lanBase) {
    const url = (lanBase || base) + '/v1';
    return [
        'To use it in Yaori:',
        '  1. Register it in the AI model\'s "Details" of Yaori (v0.8.15.174 and later): "Image server (local)" → Add,',
        '     the server\'s URL ' + url + ', the model "' + options.modelName + '", then "Check connection" (the settings screen for new',
        '     Characters and "Set for all Characters"; a Character\'s "Edit" or Heaven\'s Door for that Character, from its next start).',
        '     Or write it into config/models.json "imageModels" yourself (MODELS-JSON.md 18.), for example:',
        '     { "id": "' + DEFAULT_MODEL_ID + '", "label": "' + options.modelName + ' (local)", "provider": "local", "model": "' + options.modelName + '",',
        '       "baseUrl": "' + url + '", "size": "' + options.size + '", "timeoutSeconds": ' + Math.max(30, options.timeout) /* v0.8.19.63: no 1800 limit */ + ' }',
        '  2. Choose it as the Character\'s "Image model": in a Character\'s "Edit" (Heaven\'s Door) or when creating one (Gold Experience).',
        '  3. Save. The Character can then have pictures made ([[image name.png generate]] in its utterances).',
    ];
}

/**
 * The setup of the image server of this PC (or a check of another, or an action on this PC's server).
 * v0.8.19.93 (the next ten most complex functions to 20 or less, by meaning; main was 121): its steps are
 * functions of their own, in the order and with the effects of the one function before; each step answers the exit code
 * when the setup ends there (null: go on).
 */
async function main(argv, deps = {}) {
    const io = setupIo(deps);
    let options;
    try { options = parseArgs(argv); } catch (error) { io.logError('ERROR: ' + error.message); return 2; }
    // v0.8.19.4: --remove-model, --try-device (the image server of this PC)
    if (options.removeModel !== null || options.tryDevice !== null) return serverAction(options, removalIo(deps, io));
    if (!['win32', 'linux', 'darwin'].includes(io.platform)) { io.logError('ERROR: setup-local-image runs on Windows, Linux and macOS (where start-all starts the server).'); return 1; } // T267: macOS too
    const setup = { options, files: serverFiles(io.localDir), resolved: {}, devices: null, existing: null, lan: [], networks: [], bind: '127.0.0.1', lanBase: null };
    for (const step of [findProgram, checkModelFile, probeProgram, chooseImageDevices, downloadModel, lanOf]) {
        const code = await step(setup, io, deps);
        if (code !== null) return code;
    }
    describeSetup(setup, io);
    for (const step of [confirmSetup, startImageServer, drawTestPictures, openToLan]) {
        const code = await step(setup, io, deps);
        if (code !== null) return code;
    }
    for (const line of screenSteps(options, 'http://127.0.0.1:' + options.port, setup.lanBase)) io.log(line);
    return 0;
}

/** v0.8.19.93 (from main): what the setup does to the world, from `deps` (the tests give their own) or the real ones. */
function setupIo(deps) {
    const own = processIo(deps);
    return { ...own, ...worldIo(deps, own) };
}

/** this process: the OS, its folders, its output and the programs it runs */
function processIo(deps) {
    return {
        platform: deps.platform || process.platform,
        ...consoleLines(deps),
        quiet: deps.run || runQuiet,
        output: deps.runOutput || runOutput,
        shown: deps.runShown || runShown,
        node: deps.node || process.execPath,
        localDir: deps.localDir || LOCAL_DIR,
        arch: deps.arch || process.arch,
    };
}

/** the server started and written down, the network, the files, the user's answer and the downloads */
function worldIo(deps, own) {
    const { localDir, node, logError, platform } = own;
    return {
        ...launchTools(deps, { localDir, launchKey: LAUNCH_KEY, logError, node }), // T73 (R13): the one way
        fetchImpl: deps.fetch || fetch,
        sleep: deps.sleep || delay,
        exists: deps.exists || fs.existsSync,
        writeFile: deps.writeFile || writeWithFolder,
        interactive: deps.interactive !== undefined ? deps.interactive : Boolean(process.stdin.isTTY),
        askUser: deps.ask || ask,
        waitMs: deps.serverWaitMs || 60000,
        // v0.8.15.175: how the downloads run (the OS's curl when there is one; a live progress line) — tests give their own
        download: deps.download || { platform, ...(deps.which ? { which: deps.which } : {}), live: deps.live || ((text) => process.stdout.write(text + '\r')) },
    };
}

/**
 * The program: from the official releases when asked (v0.8.15.173: nothing else is downloaded for it), or the one given;
 * v0.8.15.177: the image server runs sd-server (once, the model kept loaded), taken from the folder of the program given.
 */
async function findProgram(setup, io, deps) {
    const { options, files, resolved } = setup;
    if (options.getProgram) {
        try {
            const { zipExtractor } = require('./downloads.js');
            const installed = await sdRelease.installProgram({ dir: path.join(files.dir, 'sd'), platform: io.platform, arch: io.arch, backend: options.device.backend, fetchImpl: io.fetchImpl, run: io.shown, log: io.log, fsImpl: deps.fsImpl, download: io.download,
                extractorFor: (zip, into) => zipExtractor(io.platform, zip, into, deps.which ? { which: deps.which } : {}) });
            resolved.sd = installed.program;
        } catch (error) { io.logError('ERROR: The program could not be downloaded: ' + error.message); return 1; }
    }
    const given = resolved.sd || options.sd;
    if (!io.exists(given)) { io.logError('ERROR: The program ' + given + ' was not found. Get a release build of stable-diffusion.cpp for this PC\'s GPU and give its path with --sd (or --get-program).'); return 1; }
    const sd = sdServerBeside(given, io.exists, io.platform === 'win32' ? path.win32 : path.posix);
    if (!sd) { io.logError('ERROR: sd-server (' + SD_SERVER_NAMES.join(' / ') + ') was not found in ' + (isDirectory(given) ? 'the folder ' : 'the folder of ') + given + '. The image server runs sd-server, which the releases of stable-diffusion.cpp ship beside sd-cli (a build without it is too old); give that folder or its program with --sd (or --get-program). Nothing was changed.'); return 1; }
    resolved.sdServer = sd;
    return null;
}

/** the model file given: there, and a model file */
function checkModelFile(setup, io) {
    const { options } = setup;
    if (options.model && !io.exists(options.model)) { io.logError('ERROR: The model file ' + options.model + ' was not found.'); return 1; }
    if (options.model && !MODEL_FILE_EXTENSIONS.includes(path.extname(options.model).toLowerCase())) { io.logError('ERROR: The model file ' + options.model + ' is not a model file (' + MODEL_FILE_EXTENSIONS.join(', ') + ').'); return 1; }
    return null;
}

/** sd-server runs (its --help) */
function probeProgram(setup, io) {
    const sd = setup.resolved.sdServer;
    const probe = io.output(sd, ['--help'], { timeout: 30000 });
    setup.probe = probe;
    if (!probe.ok && !/usage|options|--prompt|-p |--listen-port/iu.test(probe.output)) { io.logError('ERROR: ' + sd + ' could not be run (' + (probe.output.split(/\r?\n/u)[0] || 'no output') + '). Is it the stable-diffusion.cpp server program for this PC (the right build and architecture)?'); return 1; }
    return null;
}

/**
 * v0.8.15.173: how this build takes its device, and whether it sees the chosen one; v0.8.19.4: the GPUs, each with its
 * name (v0.8.19.5: an integrated GPU left out of "all" is said); the models already in the image server stay.
 */
function chooseImageDevices(setup, io, deps) {
    const { options, resolved } = setup;
    try {
        setup.devices = probeDevices(resolved.sdServer, setup.probe.output, options.devices.indexes ? options.device : { backend: options.device.backend, index: null }, io.output);
        resolved.deviceMode = setup.devices.mode;
        const notes = [];
        resolved.devices = chooseDevices(options.devices, setup.devices, notes);
        for (const note of notes) io.log(note);
    } catch (error) { io.logError('ERROR: ' + error.message); return 1; }
    // v0.8.19.4: the models already in the image server stay (one of the same id is replaced)
    try { setup.existing = readExisting(setup.files.config, deps.readFile); }
    catch (error) { io.logError('ERROR: ' + error.message + '. Correct the file, or move it away to set the image server up anew, then run this again. The settings were not changed.'); return 1; }
    return null;
}

/** v0.8.15.173: the model from the catalogue or a URL when asked (its license agreed to with --accept-license), with its defaults */
async function downloadModel(setup, io, deps) {
    const { options, files, resolved } = setup;
    if (!options.catalog && !options.modelUrl) return null;
    const modelsDir = path.join(files.dir, 'models');
    try {
        const entry = options.catalog ? catalog.catalogEntry(options.catalog) : null;
        if (entry) for (const line of catalog.licenseLines(entry)) io.log(line);
        io.log('You agreed with --accept-license.');
        const how = { fetchImpl: io.fetchImpl, log: io.log, fsImpl: deps.fsImpl, download: io.download, ...civitaiHow(options, deps, files.dir) };
        const got = entry ? await catalog.downloadCatalogModel(entry, modelsDir, how) : await catalog.downloadUrlModel(options.modelUrl, modelsDir, how);
        takeDownloaded(setup, got);
    } catch (error) { io.logError('ERROR: The model could not be downloaded: ' + error.message); return 1; }
    return null;
}

/** What the download gives the setup: the model's files and source, the catalogue's arguments, guidance scale, size and steps. */
function takeDownloaded({ options, resolved }, got) {
    resolved.modelArgs = got.modelArgs;
    Object.assign(resolved, modelSource(got)); // v0.8.19.116
    if (got.serverArgs && got.serverArgs.length) resolved.serverArgs = got.serverArgs; // v0.8.17.6
    if (got.defaults && got.defaults.cfgScale !== undefined) resolved.cfgScale = got.defaults.cfgScale;
    if (got.defaults) {
        if (!options.sizeGiven) options.size = got.defaults.size;
        options.steps = got.defaults.steps;
    }
}

/** --lan: this PC's LAN addresses (one is needed) and networks; the address the server listens on */
function lanOf(setup, io, deps) {
    const target = lanTarget(setup.options.lan, deps.interfaces, 'the server', io.logError); // R13: local-server-setup.js
    if (!target) return 1;
    Object.assign(setup, target);
    return null;
}

/** what the setup will do, said before it is asked */
function describeSetup(setup, io) {
    const { options, resolved, devices, existing } = setup;
    const log = io.log;
    log('Yaori: local image server setup (stable-diffusion.cpp, "' + options.modelName + '" on ' + options.device.backend + (options.device.backend === 'cpu' ? '' : ' device ' + options.device.index) + ')' + (options.lan ? ', for the LAN' : ''));
    log('');
    log('This will:');
    log('  - use the program ' + resolved.sdServer + (resolved.modelArgs ? ' and the model ' + resolved.modelArgs.filter((arg, i) => i % 2 === 1).join(', ') : ' and the model ' + options.model));
    log('    on ' + resolved.devices.map(gpuText).join(', ') + (devices.mode === 'arg' ? ' (the program\'s --backend' + (devices.devices && devices.devices.length ? '; it sees: ' + devices.devices.map((item) => item.name).join(', ') : '') + ')' : ' (the backend\'s environment variable)'));
    // v0.8.19.4 (the report's fix 7): one image server on this PC, holding every model installed
    const keptModels = existing.config ? existing.config.models.map((model) => model.name).filter((name) => name !== options.modelName) : [];
    if (keptModels.length) log('  - keep the models already in the image server: ' + keptModels.map((name) => '"' + name + '"').join(', ') + ' (each request is drawn with the model it names; a GPU loads another model only when it is not drawing)');
    else if (existing.config) log('  - replace the model "' + options.modelName + '" of the image server (the same id)');
    if (resolved.devices.length > 1) log('  - draw on ' + resolved.devices.length + ' GPUs at once (one sd-server per GPU, ports ' + options.sdServerPort + ' to ' + (options.sdServerPort + resolved.devices.length - 1) + ')');
    log('  - keep its settings, log and models at ' + setup.files.dir + ' and run it on port ' + options.port + ': an OpenAI-compatible /v1/images/generations that draws one picture at a time');
    log('    (default ' + options.size + ', ' + options.steps + ' steps; at most ' + options.timeout + ' seconds per picture); start-all starts it and stop-all stops it (nothing starts with the PC)');
    log('  - start sd-server once (port ' + options.sdServerPort + ', this PC only) with the first picture and keep the model loaded in the GPU\'s memory; each picture is one request to it');
    log('  - leave the local LLMs and their balancer alone: the image server is on its own GPU and is never stopped for a speech request');
    log('  - draw a small test picture (' + TEST_SIZE + ', ' + TEST_STEPS + ' steps) to check the program, the model and the GPU');
    if (options.lan) {
        log('  - let the other PCs of the LAN (' + (io.platform === 'win32' ? 'the local subnet' : setup.networks.join(', ')) + ') use it: it listens on every address, and the firewall is opened to the LAN only.');
        log('    It has no password: every PC of the LAN can use it.');
    }
}

/** --yes, or the user's "y" (nothing is changed without one) */
async function confirmSetup(setup, io) {
    if (setup.options.yes) return null;
    if (!io.interactive) { io.logError('Nothing was changed: run it again with --yes to go on without being asked.'); return 1; }
    const answer = String(await io.askUser('Go on? [y/N]: ')).trim().toLowerCase();
    if (answer !== 'y' && answer !== 'yes') { io.log('Cancelled. Nothing was changed.'); return 1; }
    return null;
}

/** the plan's steps (settings written, an earlier server stopped, launch.json, started), then the server answering */
async function startImageServer(setup, io, deps) {
    const { options, files } = setup;
    io.log('');
    io.log('Starting the server ...');
    let steps;
    try { steps = plan({ options, files, bind: setup.bind, resolved: setup.resolved, existing: setup.existing.config }); } catch (error) { io.logError('ERROR: ' + error.message + ' Nothing was changed.'); return 1; }
    for (const step of steps) {
        io.log('  - ' + step.text);
        if (step.write) { io.writeFile(step.write.path, step.write.content); continue; }
        if (step.stopServer) { await (deps.stopServer || stopServer)(options.port, io.fetchImpl, io.sleep); continue; }
        if (step.launch) { io.writeLaunch(step.launch); continue; }
        if (step.start) io.startEntry(step.start);
    }
    const local = 'http://127.0.0.1:' + options.port;
    if (!(await waitUntil(async () => Boolean(await health(local, io.fetchImpl)), { timeoutMs: io.waitMs, intervalMs: 1000, sleep: io.sleep }))) {
        io.logError('ERROR: The server does not answer at ' + local + '. Its log is ' + files.log + '. Is the port used by another program?');
        return 1;
    }
    io.log('The server answers at ' + local + '.');
    return null;
}

/**
 * the test picture; v0.8.19.4 (the report's fix 4): with several GPUs, one test picture on each in turn, its GPU named
 * first, so that the one working in the Task Manager (or nvtop, radeontop) can be seen to be that one. The 0.9.80 audit's A80-02:
 * only on the GPUs that hold the model (image-server.js fitsOn, with the memory placedDevices gives each, as in the settings).
 */
async function drawTestPictures(setup, io) {
    const { options, resolved, files } = setup;
    const local = 'http://127.0.0.1:' + options.port;
    // A80-02: the GPUs with the memory each has left for pictures, as the settings get them (placedDevices: one rule)
    const devices = placedDevices(resolved.devices, options.gpuMemory || [], setup.existing && setup.existing.config);
    const several = devices.length > 1;
    for (const device of several ? devices : [null]) {
        // A80-02: a GPU the model does not fit on (its memory left for pictures, T309) is passed over: the image server does not draw it there
        if (device && !imageServer.fitsOn(device, options.modelName)) { io.log(gpuText(device) + ' does not hold ' + options.modelName + ' (' + device.memoryMiB + ' MiB for pictures): no test picture there; the image server draws this model on the other GPUs.'); continue; }
        if (device) io.log('Drawing a test picture on ' + gpuText(device) + ' now: the GPU that works in the Task Manager in the next moments is this one ...');
        else io.log('Drawing a test picture ' + TEST_SIZE + ' with ' + TEST_STEPS + ' steps (the first picture starts sd-server and loads the model, which takes a while) ...');
        try {
            const result = await checkGeneration(local, options.modelName, { fetchImpl: io.fetchImpl, timeoutMs: options.timeout * 1000 + 30000, ...(device ? { device: imageServer.deviceName(device) } : {}) });
            io.log('Works: a ' + result.bytes + '-byte PNG in ' + Math.round(result.ms / 1000) + ' s' + (device ? ' on ' + gpuText(device) : ''));
        } catch (error) {
            io.logError('ERROR: The test picture' + (device ? ' on ' + gpuText(device) : '') + ' failed: ' + error.message);
            io.logError('The server keeps running; its log is ' + files.log + '. Check the program build (GPU backend), the model file and --device.');
            return 1;
        }
    }
    io.log('');
    return null;
}

/** --lan: the firewall opened to the LAN only, and the server answering at its LAN address */
async function openToLan(setup, io, deps) {
    const { options } = setup;
    if (!options.lan) return null;
    const firewall = firewallPlan({ platform: io.platform, port: options.port, networks: setup.networks, ruleName: FIREWALL_RULE, run: io.quiet, programs: [io.node], ...(deps.capture ? { capture: deps.capture } : {}) });
    if (!firewallOpened(firewall, options.port, io)) return 1; // T73 (R13): the one way
    const lanBase = 'http://' + setup.lan[0].address + ':' + options.port;
    io.log('Checking ' + lanBase + ' ...');
    if (!(await health(lanBase, io.fetchImpl))) { io.logError('ERROR: The server does not answer at ' + lanBase + '.'); return 1; }
    io.log('Works: ' + lanBase);
    io.log(require('./local-server-setup.js').checkFromAkaneChat(setup.lan[0].address)); // v0.8.19.207 (was: setup-local-image --check)
    io.log('');
    setup.lanBase = lanBase;
    return null;
}

/**
 * v0.8.19.4: --remove-model (a model out of the image server of this PC, with its files that no other model uses; the server
 * starts again) and --try-device (a small test picture on one GPU of the running server: the report's fix 4).
 */
async function serverAction(options, io) {
    const local = 'http://127.0.0.1:' + options.port;
    return options.tryDevice !== null ? tryDevice(options, io, local) : removeModels([options.removeModel], io);
}
/** The tools of --remove-model and the window's removal (installed.js): the setup's (setupIo) with the reading, removing and stopping of `deps`. */
function removalIo(deps, io = setupIo(deps)) {
    return { ...io, readFile: deps.readFile, imageRead: deps.imageRead || null, stopServer: deps.stopServer || stopServer, deleteFile: deps.deleteFile || ((file) => fs.rmSync(file, { force: true })) };
}
/** v0.8.20.14 (serverAction, 16, in units of meaning): --try-device, a small test picture on one GPU of the running server. */
async function tryDevice(options, io, local) {
    const { log, logError, fetchImpl } = io;
    const state = await health(local, fetchImpl);
    if (!state) { logError('ERROR: The image server does not answer at ' + local + '. Start it (start-all) and try again.'); return 1; }
    const wanted = imageServer.deviceName(options.tryDevice);
    const devices = Array.isArray(state.devices) ? state.devices : [state.device];
    const device = devices.find((item) => item && imageServer.deviceName(item) === wanted);
    if (!device) { logError('ERROR: The image server has no GPU ' + wanted + '; it has ' + devices.filter(Boolean).map(gpuText).join(', ') + '.'); return 1; }
    const model = Array.isArray(state.models) && state.models.length ? state.models[0].name : state.model;
    log('Drawing a test picture with "' + model + '" on ' + gpuText(device) + ' now: the GPU that works in the Task Manager in the next moments is this one ...');
    try {
        const result = await checkGeneration(local, model, { fetchImpl, device: wanted });
        log('Works: a ' + result.bytes + '-byte PNG in ' + Math.round(result.ms / 1000) + ' s on ' + gpuText(device));
        return 0;
    } catch (error) { logError('ERROR: The test picture failed: ' + error.message); return 1; }
}
/**
 * The files of a model of the image server's settings that are Yaori's: those its arguments and its content filter name inside the
 * server's models folder (a file the user gave from elsewhere is theirs and is never removed).
 */
function modelFiles(model, modelsDir) {
    const filter = model.contentFilter ? [model.contentFilter.model, model.contentFilter.mmproj] : [];
    return [...new Set([...model.modelArgs, ...filter].filter((arg) => typeof arg === 'string' && path.isAbsolute(arg) && launch.isInside(arg, modelsDir)))];
}
/** What removing the models `names` takes away: the models kept, and the files only the removed ones use (a file another model uses stays). */
function removalOf(config, names, modelsDir) {
    const kept = config.models.filter((model) => !names.includes(model.name));
    const used = new Set(kept.flatMap((model) => modelFiles(model, modelsDir)));
    const files = [...new Set(config.models.filter((model) => names.includes(model.name)).flatMap((model) => modelFiles(model, modelsDir)))].filter((file) => !used.has(file));
    return { kept, files };
}
/**
 * The one removal of image models (--remove-model, the window's list of what is on this PC): the models `names` out of the image
 * server of this PC and their files that no model kept uses off the disk (Krea 2 Turbo's Qwen3-VL 4B stays while FLUX.3 Image Klein
 * uses it). The server is stopped first (a file in use cannot be removed on Windows) and started again if it ran and keeps a model;
 * with no model left, its settings and its start-all entry go too. Settings that cannot be read are said, and nothing is changed (R10). 0, or 1 with why.
 */
async function removeModels(names, io) {
    const files = serverFiles(io.localDir);
    let config, raw;
    try { ({ config, raw } = io.imageRead || readExisting(files.config, io.readFile)); } // `imageRead`: as the caller read them already (R16)
    catch (error) { io.logError('ERROR: ' + error.message); return 1; }
    if (!config) { io.logError('ERROR: The image server of this PC has no settings to read at ' + files.config + '. Set it up first.'); return 1; }
    const unknown = names.filter((name) => !config.models.some((model) => model.name === name));
    if (unknown.length) { io.logError('ERROR: The image server has no model "' + unknown.join('", "') + '"; it has ' + config.models.map((model) => '"' + model.name + '"').join(', ') + '.'); return 1; }
    const local = 'http://127.0.0.1:' + config.listen.port;
    const ran = Boolean(await health(local, io.fetchImpl));
    const { kept, files: gone } = removalOf(config, names, path.join(files.dir, 'models'));
    await io.stopServer(config.listen.port, io.fetchImpl, io.sleep);
    if (kept.length) writeKept(config, raw, kept, files, io);
    else { io.removeLaunch(); io.deleteFile(files.config); if (io.imageRead) Object.assign(io.imageRead, { config: null, raw: null }); }
    for (const file of gone) io.deleteFile(file);
    io.log('Removed "' + names.join('", "') + '" from the image server' + (gone.length ? ' and ' + gone.map((file) => path.basename(file)).join(', ') + ' from the disk' : '') + '.');
    if (!kept.length) { io.log('The image server has no model left: start-all no longer starts it.'); return 0; }
    io.log('It keeps ' + kept.map((model) => '"' + model.name + '"').join(', ') + '.');
    return ran ? startedAgain(local, files, io) : 0;
}
/** The settings with the models `kept` only, checked as the server reads them, written. */
function writeKept(config, raw, kept, files, io) {
    const next = { listen: config.listen, sdServer: config.sdServer, sdServerPort: config.sdServerPort, models: kept.map(storedModel), devices: Array.isArray(raw.devices) ? raw.devices : [raw.device], timeoutSeconds: config.timeoutSeconds, ...(config.apiKey ? { apiKey: config.apiKey } : {}) };
    const written = imageServer.readConfig(next);
    io.writeFile(files.config, JSON.stringify(next, null, 2) + '\n');
    if (io.imageRead) Object.assign(io.imageRead, { config: written, raw: next }); // the caller goes on with them as written (R16)
}
/** The server started again after a removal, until it answers: 0, or 1 with why. */
async function startedAgain(local, files, io) {
    io.log('Starting the server again ...');
    io.startEntry(launchEntry(Number(new URL(local).port)));
    if (!(await waitUntil(async () => Boolean(await health(local, io.fetchImpl)), { timeoutMs: io.waitMs, intervalMs: 1000, sleep: io.sleep }))) { io.logError('ERROR: The server does not answer at ' + local + '. Its log is ' + files.log + '.'); return 1; }
    io.log('The server answers at ' + local + '.');
    return 0;
}

module.exports = { drawTestPictures /* A80-02 */, removeModels, removalIo, modelFiles, removalOf, checkModelSource, parseDevices, firstDevice, readExisting, chooseDevices, pictureBytes, gpuText, serverAction, cleanPath, probeDevices, sdServerBeside, SD_SERVER_NAMES, DEFAULT_PORT, DEFAULT_SIZE, DEFAULT_STEPS, DEFAULT_TIMEOUT_SECONDS, DEFAULT_MODEL_ID, FIREWALL_RULE, SERVER_FOLDER, LAUNCH_KEY, LOCAL_DIR, TEST_SIZE, TEST_STEPS, MODEL_FILE_EXTENSIONS, PROGRAM_NAMES, parseArgs, parseDevice, serverDir, serverFiles, serverConfig, launchEntry, plan, stopServer, health, checkGeneration, screenSteps, main, civitaiHow, savedCivitaiKey, modelSource /* v0.8.19.116 */ };

if (require.main === module) {
    main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => {
        console.error('ERROR: ' + (error && error.message ? error.message : String(error)));
        process.exitCode = 1;
    });
}
