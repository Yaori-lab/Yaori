'use strict';
// v0.8.15.172 (a Character's pictures by an image-generation model on a local GPU too; a minute per picture on a local LLM is fine): an OpenAI-compatible image server in front of stable-diffusion.cpp. Its
// clients (Yaori's models.json imageModels with provider "local", or anything that speaks OpenAI's Images API) send
// POST /v1/images/generations and get the PNG as base64 (b64_json), one picture at a time in the order the requests came
// (a GPU draws one picture at a time; the others wait here), on the GPU the settings name.
// v0.8.15.177: until 176 every picture ran the stable-diffusion.cpp command-line program (sd-cli) once, which read
// and converted the whole model each time (minutes of CPU work for an instant of drawing). Now stable-diffusion.cpp's own server (sd-server, in the same release) is started once
// with the model and kept running with the model loaded; each picture is one POST /sdapi/v1/txt2img to it (the WebUI-
// compatible API of examples/server/api.md: prompt, negative_prompt, width, height, steps, seed; the answer's images[] are
// base64 PNGs). sd-server that took longer than timeoutSeconds, or that ended, is stopped and started again with the next
// request. What sd-server says (its device, "taking N s", errors) goes into the log as "[sd] ...".
// Nothing is downloaded or installed here: the user provides the program and the model file (setup-local-image.js keeps
// this server running). Plain JavaScript (Node.js only, nothing installed), English console text only.
// v0.8.19.4 (the report on the image server of v0.8.19.1, items 1 to 3: the models installed are all used, each
// request with the model it names, on several GPUs at once; a model is changed only on a GPU that is not drawing): the
// settings hold a list of models and a list of GPUs. Each GPU is a "slot": one sd-server of its own (port sdServerPort + the
// slot's number) and the model it has loaded. A request goes to a free slot that has its model, else to a free slot that has
// none, else to a free slot whose model no waiting request wants (that sd-server is stopped and started with the other model);
// with no free slot it waits. A request passed over MAX_PASSED times by later ones (whose model a free slot had) takes the
// next free slot. The port (8070) and the API stay one: the clients see every model in GET /v1/models. The report's fix 2:
// a GPU is kept by its name (and its PCI address when the program lists one) beside its number; before each start the
// program's --list-devices is asked again and the number follows the GPU (resolveDevice), or sd-server is not started.
//
// Settings (--config <file>), v0.8.19.4: {
//   "listen", "sdServer", "sdServerPort" (the first slot's; slot N listens on sdServerPort + N), "timeoutSeconds", "apiKey"? as below,
//   "models": [{ "name": <the model id the clients send>, "modelArgs": [...], "extraArgs": [...], "defaults": { "size", "steps", "cfgScale"? } }, ...] (1 to 8),
//   "devices": [{ "backend", "index", "mode", "gpu"?: <its name as --list-devices showed it>, "pci"?: <its PCI address> }, ...] (1 to 8; one backend)
// }
// What the parts mean (a model's are in `models[]`, a GPU's in `devices[]`; written flat for one model and one GPU, as until v0.8.19.3, they are an error: readModels): {
//   "listen": { "host", "port" },
//   "sdServer": "<path of sd-server (sd-server.exe)>",
//   "sdServerPort": <the port sd-server listens on, on this PC only (127.0.0.1)>,
//   "modelArgs": ["-m", "<model file>"]  (or the arguments a model needs, e.g. "--diffusion-model", "--vae", "--clip_l", "--t5xxl"),
//   "modelName": "<the model id the clients send (models.json "model")>",
//   "device": { "backend": "vulkan" | "cuda" | "rocm" | "metal" | "cpu", "index": <GPU number of that backend>, "mode": "env" | "arg" },
//       T267: "metal" is a Mac's GPU (Apple silicon, one GPU): mode "env" and index 0, the program's Metal build uses it by itself.
//       mode "arg" (v0.8.15.173): the program takes `--backend <backend><index>` (stable-diffusion.cpp builds with --list-devices); "env"
//       (172's way): the backend's environment variable names the GPU.
//   "defaults": { "size": "WxH", "steps": <integer> },
//   "extraArgs": [...],              more arguments for sd-server's start (its default generation options, e.g. "--cfg-scale", "7",
//                                    "--sampling-method", "euler", "--vae-tiling")
//   "timeoutSeconds": <integer>,     one picture at most, and sd-server's start (the model loading) at most (the client's own timeout is its own)
//   "apiKey"?: "<the clients must send it as Bearer>"
// }
// The API: POST /v1/images/generations { model, prompt, n?, size?, response_format?, output_format?, negative_prompt?, steps?, seed? }
//   -> { created, data: [{ b64_json, revised_prompt? }] }; only b64_json / png (a url, or a JPEG, is refused: nothing is guessed);
//   GET /v1/models; GET /health; GET /yaori-image-server/status; POST /yaori-image-server/stop (from this PC only).
//   v0.8.19.4: a request from this PC may name the GPU, "device": "vulkan1" (the setup's test picture on each GPU, --try-device).
// v0.8.19.12 (a reference image can be given to the image model when talking with it): POST /v1/images/edits as JSON in the
//   shape of OpenAI's (the same fields, and `images: [{ image_url: <data URL or base64> }]`, 1 to MAX_REFERENCE_IMAGES PNG or JPEG
//   pictures, each of any size (v0.8.23.3, T102; it was 10 MiB); multipart is not read). Without `size` the picture has the model's own size (its
//   area) in the first picture's shape. How stable-diffusion.cpp takes the pictures depends on the model (referenceMode): a model that edits from
//   reference images (FLUX.2 / FLUX.3 klein, FLUX.1 Kontext, Qwen Image Edit, LongCat, Boogu: stable-diffusion.cpp's docs/edit.md) gets them as its
//   reference images (txt2img with `extra_images`); another (Z-Image Turbo, SD) draws from the first one (img2img: `init_images`,
//   `denoising_strength`, the request's `strength` or DEFAULT_STRENGTH). The settings' model may say which ("reference": "ref" | "init");
//   else it is told from the model's file names.
const statusNotice = require('./status-notice.js'); // v0.8.19.209: what is said of a request while its answer has not begun
const { catalogBestSize, catalogNeedMiB, catalogPromptStyle } = require('./model-catalog.js'); // v0.8.19.77: each catalogue model's best size; v0.8.19.116: its prompt style; T309: the GPU memory it takes
const http = require('node:http');
const storedFile = require('./stored-file.cjs'); // v0.8.20.14 (R10): the one entry for reading stored data
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const net = require('node:net');
const { Readable } = require('node:stream'); // v0.8.19.17: httpFetch
const { ContentFilter } = require('./content-filter.js'); // T157: the checker of a model whose license has its user filter what it makes (Krea 2)

const BACKENDS = Object.freeze(['vulkan', 'cuda', 'rocm', 'metal', 'cpu']);
const MAX_N = 4;
const MAX_QUEUE = 16;
const MIN_SIDE = 64;
/** v0.8.19.77: a side's bound for a model whose best size is not known (one of the catalogue has its own, bestSizeOf). */
const MAX_SIDE = 2048;
/** v0.8.19.77: the longest side any model's best size allows (FLUX 3 Image Klein's native 4K). */
const MAX_BEST_SIDE = 4096;
const MAX_STEPS = 150;
/** v0.8.19.63 (no 30-minute limit): the longest a timer can wait (2^31 - 1 ms, about 24.8 days). */
const MAX_TIMEOUT_SECONDS = 2147483;
const LOG_MAX_BYTES = 50 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** sd-server's lines worth keeping in the log: the devices it found, how long a step took, loading, listening, and anything wrong. */
const SD_LINE_OF_INTEREST = /device|taking|took|load|listen|error|fail|warn|vram|memory|abort|unsupported/iu;
const SD_LINE_MAX_CHARS = 300;
// v0.8.19.3 (the report on the image server of v0.8.19.1, its fix 3): the lines in which sd-server (ggml) names the devices it
// found and uses — Vulkan's "ggml_vulkan: 0 = <name> ...", CUDA's "Device 0: <name> ...", the counts before them. They are kept
// and written once when sd-server is ready, and /health shows them, so the device a picture was drawn on can be told later.
const SD_DEVICE_LINE = /ggml_vulkan: (?:\d+ = |found \d+)|ggml_cuda_init: found|^\s*Device \d+: |found \d+ (?:vulkan|cuda|rocm|hip) devices?|using (?:vulkan|cuda|rocm|hip|cpu) backend/iu;
const MAX_DEVICE_LINES = 16;
const SD_READY_POLL_MS = 1000;
/**
 * v0.8.19.4: the GPUs (slots) one image server holds, and how often a request may be passed over.
 * v0.8.19.166: no limit on the models: the list costs nothing (a GPU loads only the model a request names), so the limit of 8
 * (v0.8.19.4 to v0.8.19.165) had no reason.
 */
const MAX_DEVICES = 8;
const MAX_PASSED = 3;
/**
 * v0.8.19.209 (act on what the server is doing, not on a clock alone): the sampling step sd-server says it is at, in the
 * progress line stable-diffusion.cpp writes for each step ("|=====>      | 5/20 - 1.52s/it", "… - 2.10it/s"). A build that
 * writes none: the picture's limit is its whole time, as before.
 */
const SD_STEP_LINE = /\|\s*(\d{1,5})\/(\d{1,5})\s*-\s*[\d.]+\s*(?:s\/it|it\/s)/u;
/** v0.8.19.12: the reference images of one request (POST /v1/images/edits). */
const MAX_REFERENCE_IMAGES = 3;
/** v0.8.19.12: how much of the starting picture is drawn again in img2img (0: none, 1: all), when the request gives no `strength`. */
const DEFAULT_STRENGTH = 0.7;
/** v0.8.19.12: the models stable-diffusion.cpp edits from reference images (docs/edit.md), told by their files' names. v0.8.19.56: and Qwen-Image 2.1 (docs/qwen_image_2.1.md: -r with its vision part). */
const REFERENCE_MODEL_FILE = /flux[-_.]?[23]|klein|kontext|qwen[-_.]?image[-_.]?edit|qwen[-_.]?image[-_.]?2[-_.]?1|longcat|boogu/iu;
/** v0.8.19.5: a GPU that could not start a model (too little memory, a driver error ...) is passed by for that model this long while another GPU can take it. */
const FAILED_HOLD_MS = 5 * 60 * 1000;
const LIST_DEVICES_TIMEOUT_MS = 60000;
/** v0.8.19.4: a PCI address in a device's description (0000:03:00.0 or 03:00.0), when the program lists one. */
const PCI_ADDRESS = /\b(?:[0-9a-f]{4}:)?[0-9a-f]{2}:[0-9a-f]{2}\.[0-7]\b/iu;

/** "WxH" into [w, h]; each 64..2048 and a multiple of 64 (what the diffusion models take), else an Error. */
function parseSize(text, best = null) {
    const match = /^(\d{2,4})x(\d{2,4})$/u.exec(String(text || '').trim());
    if (!match) throw new Error('size must be WIDTHxHEIGHT, e.g. 768x768');
    const sides = [Number(match[1]), Number(match[2])];
    // v0.8.19.77 (the largest a model draws is the size it is best at): within the model's best size (its area)
    if (best && sides[0] * sides[1] > best[0] * best[1]) throw new Error('size: this model is best at up to ' + best.join('x') + ' (' + best[0] * best[1] + ' pixels); ' + sides.join('x') + ' is larger');
    for (const side of sides) {
        if (side < MIN_SIDE || side > (best ? MAX_BEST_SIDE : MAX_SIDE)) throw new Error('size: each side must be ' + MIN_SIDE + ' to ' + (best ? MAX_BEST_SIDE : MAX_SIDE));
        if (side % 64 !== 0) throw new Error('size: each side must be a multiple of 64 (e.g. 512, 768, 1024)');
    }
    return sides;
}

/** The device's name as stable-diffusion.cpp's --backend / --list-devices spell it: vulkan0, cuda1, rocm0, cpu. */
function deviceName(device) {
    return device.backend === 'cpu' ? 'cpu' : device.backend + String(device.index);
}

/** The arguments that put the program on one device when it takes --backend (mode "arg"); none in mode "env". */
// v0.8.19.5: the name as the program listed it ("Vulkan0") when it was looked up at the start (resolveDevice), else vulkan0 as before
function deviceArgs(device) {
    return device.mode === 'arg' ? ['--backend', device.listed || deviceName(device)] : [];
}

/** The environment variables that put a backend on one GPU (the index as that backend numbers its devices); none in mode "arg". */
// v0.8.19.3 (the report's fix 1): CUDA numbers its devices in PCI bus order, as nvidia-smi and the local LLMs' setup do (CUDA's
// own default is the fastest first), in both modes. Vulkan has no such order: its numbers are the driver's and may differ after a
// restart of the PC (the report's cause); the devices sd-server reports are logged (SD_DEVICE_LINE).
function deviceEnv(device) {
    if (device.mode === 'arg') return device.backend === 'cuda' ? { CUDA_DEVICE_ORDER: 'PCI_BUS_ID' } : {};
    const index = String(device.index);
    switch (device.backend) {
        case 'vulkan': return { GGML_VK_VISIBLE_DEVICES: index };
        case 'cuda': return { CUDA_DEVICE_ORDER: 'PCI_BUS_ID', CUDA_VISIBLE_DEVICES: index };
        case 'rocm': return { HIP_VISIBLE_DEVICES: index, ROCR_VISIBLE_DEVICES: index };
        default: return {};
    }
}

/** The settings, checked; a mistake is an Error that names the field (nothing is filled in silently). */
function readConfig(raw) {
    const c = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
    if (!c) throw new Error('the settings must be an object');
    const { host, port } = readListen(c);
    readSdServer(c, port);
    const models = readModels(c);
    const devices = readDevices(c, port);
    const { timeoutSeconds, apiKey } = readLimits(c);
    checkFilterPort(models, c.sdServerPort, port);
    const first = models[0];
    return {
        listen: { host, port }, sdServer: c.sdServer, sdServerPort: c.sdServerPort, models, devices, timeoutSeconds, apiKey,
        // the first model and the first GPU under the names of v0.8.19.3 and before (what one model on one GPU read as)
        modelArgs: first.modelArgs, modelName: first.name, device: devices[0], defaults: first.defaults, extraArgs: first.extraArgs,
    };
}

/** Where the server listens. */
function readListen(c) {
    const host = c.listen && typeof c.listen.host === 'string' && c.listen.host ? c.listen.host : null;
    const port = c.listen && Number.isInteger(c.listen.port) && c.listen.port > 0 && c.listen.port < 65536 ? c.listen.port : null;
    if (!host || !port) throw new Error('listen.host and listen.port are required');
    return { host, port };
}

/** sd-server: its program and its port (not the server's own). */
function readSdServer(c, port) {
    // v0.8.15.177: the settings of 172-176 named the command-line program as "sd"; they are not read as sd-server's (nothing is guessed)
    if (c.sd !== undefined && c.sdServer === undefined) throw new Error('sd (the command-line program, the settings of v0.8.15.176 and before) is no longer used: v0.8.15.177 runs sd-server (sdServer, sdServerPort); set the image model up again ("Add local AI models" in Yaori\'s settings)');
    if (typeof c.sdServer !== 'string' || !c.sdServer.trim()) throw new Error('sdServer (the path of sd-server) is required');
    if (!(Number.isInteger(c.sdServerPort) && c.sdServerPort > 0 && c.sdServerPort < 65536)) throw new Error('sdServerPort (the port sd-server listens on) is required');
    if (c.sdServerPort === port) throw new Error('sdServerPort must differ from listen.port');
}

/** v0.8.19.4: the models, each named once. */
function readModels(c) {
    // v0.8.19.4: the lists of models and GPUs. v0.8.20.1: the settings of one model on one GPU (modelName, modelArgs, extraArgs,
    // defaults, device) are not read as lists of one: they are an error.
    const flat = ['modelName', 'modelArgs', 'extraArgs', 'defaults', 'device'].filter((key) => c[key] !== undefined);
    if (flat.length) throw new Error('the settings hold ' + flat.join(', ') + ': the models and the GPUs are given as the lists models and devices');
    if (!Array.isArray(c.models) || c.models.length < 1) throw new Error('models must be a list of at least 1 model');
    const models = c.models.map((m, at) => readModel(m, 'models[' + at + ']'));
    const names = models.map((m) => m.name);
    const twice = names.find((name, at) => names.indexOf(name) !== at);
    if (twice) throw new Error('models: "' + twice + '" is given twice');
    return models;
}

/** v0.8.19.4: the GPUs (one backend and mode, each once), and their ports (sdServerPort + 0 .. n − 1). */
function readDevices(c, port) {
    if (!Array.isArray(c.devices) || c.devices.length < 1 || c.devices.length > MAX_DEVICES) throw new Error('devices must be a list of 1 to ' + MAX_DEVICES + ' GPUs');
    const devices = c.devices.map((d, at) => readDevice(d, 'devices[' + at + ']'));
    if (devices.some((d) => d.backend !== devices[0].backend || d.mode !== devices[0].mode)) throw new Error('devices: every GPU must have the same backend and mode (one program runs them all)');
    checkOneDevice(devices);
    const indexes = devices.map((d) => d.index);
    if (indexes.some((index, at) => indexes.indexOf(index) !== at)) throw new Error('devices: a GPU is given twice');
    if (c.sdServerPort + devices.length - 1 > 65535) throw new Error('sdServerPort: the ports of every GPU (sdServerPort + 0 .. ' + (devices.length - 1) + ') must be port numbers');
    if (port > c.sdServerPort && port < c.sdServerPort + devices.length) throw new Error('listen.port must not be one of the GPUs\' ports (sdServerPort + 0 .. ' + (devices.length - 1) + ')');
    return devices;
}

/** The backends of one device: the CPU, and a Mac's GPU (T267: metal is index 0 in mode "env"; the Metal build uses it by itself). */
function checkOneDevice(devices) {
    const first = devices[0];
    if (first.backend === 'cpu' && devices.length > 1) throw new Error('devices: the CPU is one device');
    if (first.backend === 'metal' && (devices.length > 1 || first.index !== 0 || first.mode !== 'env')) throw new Error('devices: a Mac\'s GPU (metal) is one device: index 0, mode "env"');
}

/** T157: the content filter's port (llama-server): the first after the drawing GPUs' ports (sdServerPort + 0 .. MAX_DEVICES − 1). */
function contentFilterPort(sdServerPort) { return sdServerPort + MAX_DEVICES; }

/** T157: when a model has a content filter, its port is a port number and not the server's own. */
function checkFilterPort(models, sdServerPort, port) {
    if (!models.some((model) => model.contentFilter)) return;
    const filterPort = contentFilterPort(sdServerPort);
    if (filterPort > 65535) throw new Error('sdServerPort: the content filter\'s port (sdServerPort + ' + MAX_DEVICES + ') must be a port number');
    if (filterPort === port) throw new Error('listen.port must not be the content filter\'s port (sdServerPort + ' + MAX_DEVICES + ')');
}

/** How long a picture may take, and the server's key. */
function readLimits(c) {
    const timeoutSeconds = c.timeoutSeconds; // v0.8.22.15: the setup writes it always; settings without it are an error (they were read as 1800 s)
    // v0.8.19.65 (0.8.19.64: no lower bound but 1 s)
    if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > MAX_TIMEOUT_SECONDS) throw new Error('timeoutSeconds must be an integer of 1 or more (at most ' + MAX_TIMEOUT_SECONDS + ')');
    if (c.apiKey !== undefined && (typeof c.apiKey !== 'string' || !c.apiKey)) throw new Error('apiKey must be a non-empty string when given');
    return { timeoutSeconds, apiKey: c.apiKey || null };
}

/** v0.8.19.4: one model of the settings; `where` names its fields in a mistake. */
function readModel(raw, where) {
    const m = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const field = (name) => where + '.' + name;
    checkModelIdentity(m, field);
    const defaults = readModelDefaults(m, field);
    const extraArgs = readModelExtraArgs(m, field);
    // v0.8.19.12: how the model takes reference images ("ref" or "init"); absent, told from its files' names (referenceMode)
    if (m.reference !== undefined && m.reference !== 'ref' && m.reference !== 'init') throw new Error(field('reference') + ' must be "ref" (stable-diffusion.cpp\'s reference images) or "init" (the starting picture, img2img)');
    return { name: m.name, modelArgs: [...m.modelArgs], extraArgs: [...extraArgs], defaults, ...(m.reference !== undefined ? { reference: m.reference } : {}), ...readSource(m.source, field('source')), ...readContentFilter(m.contentFilter, field('contentFilter')) };
}

/** T157: a model's content filter (content-filter.js), when given: llama-server and the checker's model and vision files. */
function readContentFilter(filter, name) {
    if (filter === undefined) return {};
    const ok = filter && typeof filter === 'object' && !Array.isArray(filter) && ['llamaServer', 'model', 'mmproj'].every((key) => typeof filter[key] === 'string' && filter[key].trim());
    if (!ok) throw new Error(name + ' must be { llamaServer, model, mmproj }: the paths of llama-server and of the checker\'s model and vision files');
    return { contentFilter: { llamaServer: filter.llamaServer, model: filter.model, mmproj: filter.mmproj } };
}

/** A model has the arguments that name its files, and a name. */
function checkModelIdentity(m, field) {
    if (!Array.isArray(m.modelArgs) || !m.modelArgs.length || !m.modelArgs.every((item) => typeof item === 'string')) throw new Error(field('modelArgs') + ' (the arguments that name the model, e.g. ["-m", "<file>"]) is required');
    if (typeof m.name !== 'string' || !/^[A-Za-z0-9._-]{1,80}$/u.test(m.name)) throw new Error(field('name') + ' must be 1 to 80 letters, digits, ".", "_" or "-"');
}

/** A model's own arguments of sd-server (a list, empty when it has none). */
function readModelExtraArgs(m, field) {
    const extraArgs = m.extraArgs; // v0.8.22.15: the setup writes it always (empty when the model has none); without it: an error
    if (!Array.isArray(extraArgs) || !extraArgs.every((item) => typeof item === 'string')) throw new Error(field('extraArgs') + ' must be an array of strings');
    return extraArgs;
}

/** A model's size, steps and guidance scale of every picture. */
function readModelDefaults(m, field) {
    const defaults = m.defaults && typeof m.defaults === 'object' ? m.defaults : {};
    let size;
    // v0.8.19.77: within the model's best size (a catalogue model's)
    try { size = parseSize(defaults.size, typeof m.name === 'string' ? bestSizeOf(m) : null); } catch (error) { throw new Error(field('defaults.size') + ': ' + error.message); }
    const steps = defaults.steps;
    if (!Number.isInteger(steps) || steps < 1 || steps > MAX_STEPS) throw new Error(field('defaults.steps') + ' must be an integer from 1 to ' + MAX_STEPS);
    const cfgScale = readCfgScale(defaults, field);
    return { size: size.join('x'), steps, ...(cfgScale !== null ? { cfgScale } : {}) };
}

/** v0.8.17.6: the guidance scale sent with every picture, when the model needs its own (Z-Image Turbo: 1); null: sd-server's. */
function readCfgScale(defaults, field) {
    const cfgScale = defaults.cfgScale;
    if (cfgScale === undefined) return null;
    // v0.8.22.15: a null there is not "none" (it was taken as none)
    if (!(typeof cfgScale === 'number' && Number.isFinite(cfgScale) && cfgScale >= 0 && cfgScale <= 30)) throw new Error(field('defaults.cfgScale') + ' must be a number from 0 to 30');
    return cfgScale;
}

/** v0.8.19.116: a model's "source" (where a setup took its file from, when that was not the catalogue's own repository), a line of text when given. */
function readSource(source, name) {
    if (source === undefined) return {};
    if (typeof source !== 'string' || !source.trim() || /[\r\n]/u.test(source)) throw new Error(name + ' must be one line of text (where the model came from)');
    return { source };
}

/**
 * v0.8.20.2 (a Character drawing itself should know how its image model takes its face): how the model takes a reference
 * image, "ref" (its reference images) or "init" (the picture it starts from, img2img, with the share of it drawn again when a
 * request gives no `strength`).
 */
function referenceNotes(item) {
    const mode = referenceMode(item);
    return { referenceMode: mode, ...(mode === 'init' ? { referenceStrength: DEFAULT_STRENGTH } : {}) };
}

/** v0.8.19.116: what /health says of a model beside its defaults: its best size (v0.8.19.77), its prompt style and its source. v0.8.20.2: how it takes a reference image. */
function modelNotes(item) {
    const best = bestSizeOf(item), style = catalogPromptStyle(item.name);
    return { ...(best ? { bestSize: best.join('x') } : {}), ...(style ? { promptStyle: style } : {}), ...(item.source ? { source: item.source } : {}), ...referenceNotes(item) };
}

/** v0.8.19.12: "ref" when stable-diffusion.cpp edits from reference images with this model, else "init" (img2img from the first picture). */
function referenceMode(model) {
    if (model.reference === 'ref' || model.reference === 'init') return model.reference;
    return [...(model.modelArgs || []), ...(model.extraArgs || [])].some((arg) => REFERENCE_MODEL_FILE.test(String(arg).split(/[\\/]/u).pop())) ? 'ref' : 'init';
}

/** v0.8.19.12: the width and height of PNG or JPEG bytes, or null for anything else (or a picture that cannot be read). T54 (R24: at 20, split by role). */
function pictureSize(bytes) { return pngSize(bytes) ?? jpegSize(bytes); }
/** T54: a PNG's size, from its IHDR chunk; null when the bytes are not a PNG. */
function pngSize(bytes) {
    if (bytes.length < 24 || !bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) || bytes.toString('latin1', 12, 16) !== 'IHDR') return null;
    return { type: 'png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}
/** T54: a JPEG's size, from its first frame header; null when the bytes are not a JPEG, or its picture data or its end comes first. */
function jpegSize(bytes) {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    let at = 2;
    while (at + 9 < bytes.length) {
        const found = jpegSegment(bytes, at);
        if ('size' in found) return found.size;
        at = found.next;
    }
    return null;
}
/** T54: what the JPEG bytes at `at` are: { size } (a frame header's size; null at the picture data or the end), else { next }, where to look next. */
function jpegSegment(bytes, at) {
    if (bytes[at] !== 0xff) return { next: at + 1 };
    const marker = bytes[at + 1];
    if (marker === 0xff) return { next: at + 1 }; // a fill byte
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) return { next: at + 2 }; // a marker without a length
    if (marker === 0xd9 || marker === 0xda) return { size: null };
    if (jpegFrameMarker(marker)) return { size: { type: 'jpeg', width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) } };
    return { next: at + 2 + bytes.readUInt16BE(at + 2) };
}
/** T54: whether a JPEG marker starts a frame header (SOF0 to SOF15, not DHT, JPG or DAC). */
function jpegFrameMarker(marker) { return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc; }

/**
 * v0.8.19.12: the size of a picture drawn from a reference picture of `width` x `height`. v0.8.19.77 (pictures are not
 * enlarged or shrunk): the reference's own size (each side to the nearest multiple of 64, as stable-diffusion.cpp draws), when it is within the
 * model's best size; a larger one is drawn at the largest of its shape within the best size (the model cannot draw more).
 * `best`: the model's best size [w, h], or null (a side within MAX_SIDE).
 */
function sizeInShape(best, width, height) {
    const round = (value) => Math.max(MIN_SIDE, Math.round(value / 64) * 64);
    const own = [round(width), round(height)];
    const fits = (size) => (best ? size[0] * size[1] <= best[0] * best[1] && size.every((side) => side <= MAX_BEST_SIDE) : size.every((side) => side <= MAX_SIDE));
    if (fits(own)) return own;
    const area = best ? best[0] * best[1] : MAX_SIDE * MAX_SIDE;
    let scale = Math.min(Math.sqrt(area / (width * height)), (best ? MAX_BEST_SIDE : MAX_SIDE) / Math.max(width, height));
    const floor = (value) => Math.max(MIN_SIDE, Math.floor(value * scale / 64) * 64);
    return [floor(width), floor(height)];
}

/** v0.8.19.77: a model's best size [w, h] (the catalogue's, for the model of that name), or null when not known. */
function bestSizeOf(model) {
    const text = catalogBestSize(model.name);
    return text ? text.split('x').map(Number) : null;
}

/** v0.8.19.12: the request's `images` as base64 PNG or JPEG pictures with their sizes; a mistake is an Error (HTTP 400). */
function readReferenceImages(value) {
    const wrong = (message) => Object.assign(new Error(message), { status: 400 });
    if (!Array.isArray(value) || !value.length) throw wrong('images (1 to ' + MAX_REFERENCE_IMAGES + ' pictures: [{ "image_url": "data:image/png;base64,..." }]) is required');
    if (value.length > MAX_REFERENCE_IMAGES) throw wrong('images: at most ' + MAX_REFERENCE_IMAGES + ' pictures');
    return value.map((item, index) => {
        const url = item && typeof item === 'object' ? item.image_url : item;
        const text = typeof url === 'string' ? url : (url && typeof url === 'object' && typeof url.url === 'string' ? url.url : '');
        if (!text) throw wrong('images[' + index + '].image_url must be a data URL or base64 (a file_id or a web address is not read)');
        if (/^https?:/iu.test(text)) throw wrong('images[' + index + '].image_url: a web address is not fetched; give the picture as a data URL');
        const base64 = text.startsWith('data:') ? text.slice(text.indexOf(',') + 1) : text;
        const bytes = Buffer.from(base64, 'base64');
        const size = pictureSize(bytes);
        if (!size || !size.width || !size.height) throw wrong('images[' + index + '] is neither a PNG nor a JPEG');
        return { base64: bytes.toString('base64'), ...size };
    });
}

/** v0.8.19.4: one GPU of the settings (`where`: "device" or "devices[N]"), with its name and PCI address when the setup wrote them. */
function readDevice(raw, where) {
    const device = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
    if (!device || !BACKENDS.includes(device.backend)) throw new Error(where + '.backend must be one of ' + BACKENDS.join(', '));
    if (device.backend !== 'cpu' && !(Number.isInteger(device.index) && device.index >= 0)) throw new Error(where + '.index must be a GPU number (0, 1, ...)');
    const mode = device.mode; // v0.8.22.15: the setup writes it always; without it: an error (it was read as "env")
    if (mode !== 'env' && mode !== 'arg') throw new Error(where + '.mode must be "env" or "arg"');
    return { backend: device.backend, index: device.backend === 'cpu' ? 0 : device.index, mode, ...readDeviceNotes(device, where) };
}
/** What the program listed of a GPU, kept beside its number: its name (`gpu`) and its PCI address (`pci`), each a short text when given. */
function readDeviceNotes(device, where) {
    for (const key of ['gpu', 'pci']) if (device[key] !== undefined && (typeof device[key] !== 'string' || !device[key].trim() || device[key].length > 200)) throw new Error(where + '.' + key + ' must be a short text when given');
    // T309: the GPU's memory (MiB) when the setup was told it: a model is drawn only on a GPU that holds it (fitsOn)
    if (device.memoryMiB !== undefined && !(Number.isInteger(device.memoryMiB) && device.memoryMiB >= 0)) throw new Error(where + '.memoryMiB must be a whole number of MiB when given'); // T309: 0, no room left for pictures
    return { ...(device.gpu ? { gpu: device.gpu.trim() } : {}), ...(device.pci ? { pci: device.pci.trim().toLowerCase() } : {}), ...(device.memoryMiB !== undefined ? { memoryMiB: device.memoryMiB } : {}) };
}

/**
 * v0.8.19.4 (the report's fix 2): the devices of the program's --list-devices as [{ name, backend, index, description, pci }];
 * the lines that are not devices (ggml_vulkan:, load_backend: ...) are left out. v0.8.19.5 (0.8.19.4 read nothing on a
 * PC): the program writes its names as ggml does, "Vulkan0", "CUDA0", "CPU", and the description after a tab or spaces; the name
 * stays as written (it is what --backend gets), the backend is in small letters (vulkan, cuda, rocm, cpu), the CPU has index -1.
 */
function parseDeviceList(text) {
    return String(text || '').split(/\r?\n/u).map((line) => line.trim()).map((line) => {
        const match = /^(\S+)\s+(\S.*)$/u.exec(line);
        if (!match) return null;
        const gpu = /^([A-Za-z]+)(\d+)$/u.exec(match[1]);
        if (!gpu && match[1].toLowerCase() !== 'cpu') return null;
        const description = match[2].trim();
        const pci = PCI_ADDRESS.exec(description);
        return { name: match[1], backend: gpu ? gpu[1].toLowerCase() : 'cpu', index: gpu ? Number(gpu[2]) : -1, description, pci: pci ? pci[0].toLowerCase().replace(/^(?=[0-9a-f]{2}:)/u, '0000:') : null };
    }).filter(Boolean);
}

/**
 * v0.8.19.5: the Vulkan GPUs that share the PC's memory (integrated GPUs), by the "ggml_vulkan: N = <name> (...) | uma: 1 |" lines
 * the program writes with --list-devices: a Set of their numbers (empty when the lines are not there: CUDA, ROCm, older builds).
 */
function sharedMemoryGpus(text) {
    const found = new Set();
    for (const line of String(text || '').split(/\r?\n/u)) {
        const match = /^ggml_vulkan:\s*(\d+)\s*=.*\|\s*uma:\s*1\b/u.exec(line.trim());
        if (match) found.add(Number(match[1]));
    }
    return found;
}

/**
 * A74-06 (R13: one rule for the setup and the windows): the GPUs "all" draws on, of the GPUs a program lists for one backend
 * (`listed`: parseDeviceList's): without those that share the PC's memory (`shared`: sharedMemoryGpus, integrated GPUs) when there
 * is a GPU of its own memory besides (v0.8.19.5); a PC with integrated GPUs only uses them. At most MAX_DEVICES.
 */
function everyDevice(listed, shared) {
    const own = listed.filter((item) => !shared.has(item.index));
    return (own.length ? own : listed).slice(0, MAX_DEVICES);
}
/** A74-06: everyDevice's GPU numbers for each backend a program's --list-devices output names ({ vulkan: [0, 1] }): the windows narrow the image models of "all" by them. */
function everyDeviceByBackend(output) {
    const listed = parseDeviceList(output).filter((item) => item.index >= 0);
    const shared = sharedMemoryGpus(output);
    return Object.fromEntries([...new Set(listed.map((item) => item.backend))].map((backend) => [backend, everyDevice(listed.filter((item) => item.backend === backend), shared).map((item) => item.index)]));
}

/**
 * v0.8.19.4 (the report's fix 2: Vulkan's numbers follow the driver and may name the other GPU after a restart of the PC):
 * the number the GPU of the settings has now among `listed` (parseDeviceList). By its PCI address when both have one; else
 * the number of the settings when the GPU there has the same name; else the one GPU of that name. Returns { index, moved,
 * twins } (twins: the numbers of the other GPUs of the same name, which nothing tells apart); an Error (status 503) when the
 * GPU is not there or cannot be told apart. A GPU of the settings without a name (set up before v0.8.19.4, or by a program
 * without --list-devices) keeps its number.
 */
function resolveDevice(device, listed) {
    if (device.backend === 'cpu' || !device.gpu) return { index: device.index, moved: false, twins: [] };
    const ofBackend = (Array.isArray(listed) ? listed : []).filter((item) => item.backend === device.backend && item.index >= 0);
    const seen = ofBackend.map((item) => item.name + (item.description ? ' (' + item.description + ')' : '')).join(', ') || 'none';
    const missing = (why) => Object.assign(new Error('the GPU "' + device.gpu + '" (set up as ' + deviceName(device) + ') ' + why + '; the program sees: ' + seen + '. sd-server was not started (no picture is drawn on another GPU); run the image server\'s setup again to choose the GPUs'), { status: 503 });
    // v0.8.19.5: `listed`, the name the program gave it ("Vulkan0"), for --backend
    if (device.pci && ofBackend.some((item) => item.pci)) {
        const hit = ofBackend.find((item) => item.pci === device.pci);
        if (!hit) throw missing('at ' + device.pci + ' is not there');
        return { index: hit.index, moved: hit.index !== device.index, twins: [], listed: hit.name };
    }
    const same = ofBackend.filter((item) => item.description === device.gpu);
    const twinsOf = (index) => same.filter((item) => item.index !== index).map((item) => item.index);
    const at = ofBackend.find((item) => item.index === device.index);
    if (at && at.description === device.gpu) return { index: device.index, moved: false, twins: twinsOf(device.index), listed: at.name };
    if (same.length === 1) return { index: same[0].index, moved: true, twins: [], listed: same[0].name };
    throw missing(same.length ? 'is not at its number, and ' + same.length + ' GPUs have that name' : 'is not there');
}

/** v0.8.22.88 (R24, T54: parseRequest, 64, by its parts): a mistake in a request (HTTP 400). */
function badRequest(message) {
    return Object.assign(new Error(message), { status: 400 });
}

/** v0.8.19.4: any model of the settings (each with its own defaults); a wrong one is 404. */
function requestModel(b, config) {
    const model = (config.models || []).find((item) => item.name === b.model);
    if (!model) throw Object.assign(new Error('model must be ' + (config.models || []).map((item) => '"' + item.name + '"').join(' or ') + ' (the models this server runs; GET /v1/models lists them)'), { status: 404, code: 'model_not_found' });
    return model;
}

/** v0.8.19.4: the GPU, named by a request of this PC only (createServer checks where it came from): the setup's test picture on each GPU. Null: not named. */
function requestSlot(b, config) {
    if (b.device === undefined) return null;
    const slot = (config.devices || []).findIndex((device) => deviceName(device) === b.device);
    if (slot < 0) throw badRequest('device must be one of ' + (config.devices || []).map(deviceName).join(', '));
    return slot;
}

/** The prompt (required; v0.8.23.4: of any length, was at most 4000 characters) and how many pictures (1 to MAX_N). */
function requestPromptAndCount(b) {
    const prompt = typeof b.prompt === 'string' ? b.prompt.trim() : '';
    if (!prompt) throw badRequest('prompt is required');
    const n = b.n === undefined ? 1 : b.n;
    if (!Number.isInteger(n) || n < 1 || n > MAX_N) throw badRequest('n must be an integer from 1 to ' + MAX_N);
    return { prompt, n };
}

/** v0.8.19.12: the size; with reference images and without a size, the model's own size in the first one's shape (v0.8.19.77: its best size). */
function requestSize(b, model, references) {
    const best = bestSizeOf(model);
    try { return references && (b.size === undefined || b.size === 'auto') ? sizeInShape(best, references[0].width, references[0].height) : parseSize(b.size === undefined ? model.defaults.size : b.size, best); }
    catch (error) { throw Object.assign(error, { status: 400 }); }
}

/** How strongly the reference images are changed (checked only when there are any). */
function requestStrength(b, references) {
    const strength = b.strength === undefined ? DEFAULT_STRENGTH : b.strength;
    if (references && !(typeof strength === 'number' && Number.isFinite(strength) && strength > 0 && strength <= 1)) throw badRequest('strength must be a number above 0, at most 1');
    return strength;
}

/** The answer's forms this server gives (base64 PNG only), and the negative prompt (a string of any length; v0.8.23.4: was at most 4000 characters). */
function requestFormatsAndNegative(b) {
    if (b.response_format !== undefined && b.response_format !== 'b64_json') throw badRequest('response_format: only "b64_json" (this server returns no URLs)');
    if (b.output_format !== undefined && b.output_format !== 'png') throw badRequest('output_format: only "png"');
    const negative = b.negative_prompt === undefined ? '' : b.negative_prompt;
    if (typeof negative !== 'string') throw badRequest('negative_prompt must be a string');
    return negative;
}

/** The steps (the model's default unless given) and how long the client waits (v0.8.19.63; null: not given). */
function requestStepsAndWait(b, model) {
    const steps = b.steps === undefined ? model.defaults.steps : b.steps;
    if (!Number.isInteger(steps) || steps < 1 || steps > MAX_STEPS) throw badRequest('steps must be an integer from 1 to ' + MAX_STEPS);
    // v0.8.19.63: how long the client waits for this picture (Akane Chat's image model's timeoutSeconds); the server waits as long, when longer than its own
    const waits = b.timeout_seconds === undefined ? null : b.timeout_seconds;
    // v0.8.19.64 (no bound but 1 s): Akane Chat sends at most a timer's longest
    if (waits !== null && !(Number.isInteger(waits) && waits >= 1 && waits <= MAX_TIMEOUT_SECONDS)) throw badRequest('timeout_seconds must be an integer of 1 or more (at most ' + MAX_TIMEOUT_SECONDS + ')');
    return { steps, waits };
}

/** v0.8.19.70 (the CFG scale set in Akane Chat): a request's cfg_scale instead of the model's default (0 to 30), and the seed (null: none). */
function requestCfgAndSeed(b, model) {
    const cfgScale = b.cfg_scale === undefined ? model.defaults.cfgScale : b.cfg_scale;
    if (cfgScale !== undefined && !(typeof cfgScale === 'number' && Number.isFinite(cfgScale) && cfgScale >= 0 && cfgScale <= 30)) throw badRequest('cfg_scale must be a number from 0 to 30');
    const seed = b.seed === undefined ? null : b.seed;
    if (seed !== null && !(Number.isInteger(seed) && seed >= 0)) throw badRequest('seed must be a non-negative integer');
    return { cfgScale, seed };
}

/** The reference images as data URLs, how the model uses them, and the strength when it starts from them. */
function referredPart(references, model, strength) {
    if (!references) return {};
    const mode = referenceMode(model);
    return { references: references.map((item) => 'data:image/' + item.type + ';base64,' + item.base64), referenceMode: mode, ...(mode === 'init' ? { strength } : {}) };
}

/** The request's body as what one picture needs; a mistake is an Error (HTTP 400 / 404 for a wrong model). v0.8.19.12: `edit` for POST /v1/images/edits (the reference images). v0.8.22.88: by its parts, checked in the same order. */
function parseRequest(body, config, { edit = false } = {}) {
    const b = body && typeof body === 'object' && !Array.isArray(body) ? body : null;
    if (!b) throw badRequest('the body must be a JSON object');
    const model = requestModel(b, config);
    const slot = requestSlot(b, config);
    const { prompt, n } = requestPromptAndCount(b);
    const references = edit ? readReferenceImages(b.images) : null;
    const size = requestSize(b, model, references);
    const strength = requestStrength(b, references);
    const negative = requestFormatsAndNegative(b);
    const { steps, waits } = requestStepsAndWait(b, model);
    const { cfgScale, seed } = requestCfgAndSeed(b, model);
    return { model: model.name, prompt, negative, n, width: size[0], height: size[1], steps, seed, ...(waits !== null ? { timeoutSeconds: waits } : {}), ...(cfgScale !== undefined ? { cfgScale } : {}), ...(slot !== null ? { slot } : {}), ...referredPart(references, model, strength) };
}

/**
 * v0.8.18.9 (Z-Image Turbo drew the 512x512 test picture, but a Character's 1024x1024 picture failed with Vulkan's "requested buffer exceeds the device's size limit" and the image server answered 502): Vulkan caps the size of one
 * buffer on the device (maxMemoryAllocationSize / maxBufferSize, often 4 GiB; OpenCL's CL_DEVICE_MAX_MEM_ALLOC_SIZE is the same
 * kind of cap), whatever the GPU's memory. Decoding a large picture with the VAE in one piece needs a buffer above it, so on
 * Vulkan the VAE decodes in tiles (stable-diffusion.cpp's --vae-tiling): several small buffers instead of one large one. The other backends
 * decode in one piece as before; a --vae-tiling of the settings is not repeated.
 */
const VULKAN_ARGS = Object.freeze(['--vae-tiling']);
/** sd-server's command line: the model, its own port on this PC only, the device (mode "arg"), the default generation options. */
// v0.8.19.4: for one model on one GPU (a slot's port); without them, the first model on the first GPU (as before)
function sdServerArgs(config, model = config.models ? config.models[0] : config, device = config.devices ? config.devices[0] : config.device, port = config.sdServerPort) {
    const extraArgs = model.extraArgs || [];
    const backendArgs = device.backend === 'vulkan' ? VULKAN_ARGS.filter((arg) => !extraArgs.includes(arg)) : [];
    return [...model.modelArgs, '--listen-ip', '127.0.0.1', '--listen-port', String(port), ...deviceArgs(device), ...extraArgs, ...backendArgs];
}

/** The body of one picture for sd-server's POST /sdapi/v1/txt2img (seed -1 = sd-server picks a random one). */
/**
 * v0.8.19.8: the parameters a picture was drawn with, in the answer (`parameters`): the model, the size, the steps, the negative
 * prompt, the seed ("random" when none was asked: the server picks one) and the CFG scale when the model's defaults give one.
 */
function answerParameters(job) {
    return { model: job.model, size: job.width + 'x' + job.height, steps: job.steps, negative_prompt: job.negative, seed: job.seed === null ? 'random' : job.seed, ...(job.cfgScale !== undefined ? { cfg_scale: job.cfgScale } : {}),
        // v0.8.19.12: how the reference images were used
        ...(job.references ? { reference_images: job.references.length, reference_mode: job.referenceMode === 'ref' ? 'reference images' : 'starting picture (img2img)' + (job.references.length > 1 ? ', the first of ' + job.references.length : ''), ...(job.strength !== undefined ? { denoising_strength: job.strength } : {}) } : {}) };
}

function txt2imgBody(job, seed) {
    return { prompt: job.prompt, negative_prompt: job.negative, width: job.width, height: job.height, steps: job.steps, seed: seed === null ? -1 : seed, batch_size: 1, ...(job.cfgScale !== undefined ? { cfg_scale: job.cfgScale } : {}) };
}
/**
 * v0.8.19.12: sd-server's path and body for one picture: txt2img, with the reference images as `extra_images` for a model that
 * edits from them ("ref"), or img2img from the first picture (`init_images`, `denoising_strength`) for another ("init").
 */
function sdRequest(job, seed) {
    const body = txt2imgBody(job, seed);
    if (!job.references) return { path: '/sdapi/v1/txt2img', body };
    if (job.referenceMode === 'ref') return { path: '/sdapi/v1/txt2img', body: { ...body, extra_images: job.references } };
    return { path: '/sdapi/v1/img2img', body: { ...body, init_images: [job.references[0]], denoising_strength: job.strength } };
}

/**
 * sd-server, started once and kept running with the model loaded. `ensureRunning` starts it when it is not running and
 * waits until its GET /v1/models answers (at most timeoutSeconds: the model is loaded at the start); `draw` asks it for one
 * picture; a picture that takes longer than timeoutSeconds stops sd-server (the next request starts it again).
 */
/** v0.8.19.3 (the report's fix 5): whether nothing listens on `port` of this PC (it can be taken). */
function portFree(port, host = '127.0.0.1') {
    return new Promise((resolve) => {
        const probe = net.createServer();
        probe.once('error', () => resolve(false));
        probe.listen(port, host, () => probe.close(() => resolve(true)));
    });
}

class SdServer {
    // v0.8.19.4: one per GPU (slot): `slot` is its place in config.devices and its port is sdServerPort + slot; the model it
    // runs is chosen by ensureRunning(name) (none: the one loaded, else the first of the settings). `listDevicesImpl` asks the
    // program for its devices (--list-devices) before each start when the GPU has a name in the settings (the report's fix 2).
    constructor(config, { spawnImpl = spawn, fetchImpl = httpFetch /* v0.8.19.17: no 5-minute limit of its own */, log = () => {}, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), portFreeImpl = portFree, slot = 0, listDevicesImpl = listDevices } = {}) {
        this.config = config;
        this.portFree = portFreeImpl;
        this.devices = []; // v0.8.19.3: the device lines of the last start
        this.spawnImpl = spawnImpl;
        this.fetchImpl = fetchImpl;
        this.log = log;
        this.sleep = sleep;
        this.slot = slot;
        this.listDevices = listDevicesImpl;
        this.child = null;
        this.ready = false;
        this.starting = null;
        this.tail = '';
        this.startedAt = null;
        this.loadSeconds = null;
        this.starts = 0;
        this.modelName = null; // v0.8.19.4: the model of the sd-server running or starting
        this.index = null; // v0.8.19.4: the number the GPU had at the last start (resolveDevice)
        this.twinsWarned = false;
        this.progress = null; // v0.8.19.209: { step, steps } of the picture being drawn, when sd-server says it
        this.onProgress = null;
    }
    /** v0.8.19.4: this slot's GPU as the settings have it, and its port. */
    get device() { return (this.config.devices || [this.config.device])[this.slot]; }
    get port() { return this.config.sdServerPort + this.slot; }
    get base() { return 'http://127.0.0.1:' + this.port; }
    /** v0.8.19.4: the model loaded and answering (null while none is, or while one is still loading). */
    get loadedModel() { return this.child && this.ready ? this.modelName : null; }
    /** The device as it was started (the number resolveDevice found) or, before a start, as the settings have it. */
    startedDevice() { return this.index === null ? this.device : { ...this.device, index: this.index }; }
    status() {
        const device = this.device;
        return { program: path.basename(this.config.sdServer), running: Boolean(this.child), ready: this.ready, pid: this.child ? this.child.pid : null, startedAt: this.startedAt, loadSeconds: this.loadSeconds, starts: this.starts,
            device: deviceName(this.startedDevice()), devicesReported: [...this.devices], // v0.8.19.3
            slot: this.slot, model: this.child ? this.modelName : null, ...(device.gpu ? { gpu: device.gpu } : {}), ...(this.index !== null && this.index !== device.index ? { setUpAs: deviceName(device) } : {}) }; // v0.8.19.4
    }
    /** The last lines sd-server wrote (for an error's reason). */
    lastLines(count = 6) { return this.tail.split(/\r?\n/u).filter((line) => line.trim()).slice(-count).join('\n'); }
    /**
     * v0.8.19.209: the step sd-server says it is at (the last progress line of what it just wrote); a step that changed is
     * progress: the picture's limit starts again (noProgressLimit).
     */
    noteProgress(text) {
        const found = text.split(/[\r\n]/u).map((line) => SD_STEP_LINE.exec(line)).filter(Boolean).at(-1);
        if (!found) return;
        const step = Number(found[1]), steps = Number(found[2]);
        const changed = !this.progress || this.progress.step !== step || this.progress.steps !== steps;
        this.progress = { step, steps };
        if (changed && this.onProgress) this.onProgress();
    }
    /**
     * v0.8.19.209: one picture's limit: `seconds` without progress (a step that changed starts it again). sd-server that says
     * no step: `seconds` for the whole picture, as before. `what()`: how the limit is said when it is passed.
     */
    noProgressLimit(seconds) {
        const controller = new AbortController();
        let timer = null, stepped = false;
        const arm = () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => controller.abort(Object.assign(new Error('no progress'), { name: 'TimeoutError' })), seconds * 1000);
            if (timer.unref) timer.unref();
        };
        this.progress = null;
        this.onProgress = () => { stepped = true; arm(); };
        arm();
        return { signal: controller.signal, stop: () => { if (timer) clearTimeout(timer); timer = null; this.onProgress = null; },
            what: () => (stepped ? 'the picture made no progress for ' + seconds + ' seconds' : 'the picture took longer than ' + seconds + ' seconds') };
    }
    keepOutput(chunk) {
        const text = String(chunk);
        this.noteProgress(text); // v0.8.19.209
        this.tail = (this.tail + text).slice(-4000);
        for (const line of text.split(/\r?\n/u)) {
            const trimmed = line.trim();
            if (trimmed && SD_LINE_OF_INTEREST.test(trimmed)) this.log('[sd] ' + (this.slot ? '(' + deviceName(this.startedDevice()) + ') ' : '') + trimmed.slice(0, SD_LINE_MAX_CHARS));
            if (trimmed && SD_DEVICE_LINE.test(trimmed) && this.devices.length < MAX_DEVICE_LINES) this.devices.push(trimmed.slice(0, SD_LINE_MAX_CHARS));
        }
    }
    /**
     * Resolves when sd-server answers with the model `name` (v0.8.19.4: one running another model is stopped and started with
     * this one); rejects (status 503) when it does not start, ends, or is not ready within timeoutSeconds.
     */
    ensureRunning(name = null) {
        const models = this.config.models || [{ name: this.config.modelName }];
        const wanted = name || this.modelName || models[0].name;
        if (this.starting) return this.starting.then(() => this.ensureRunning(wanted), () => this.ensureRunning(wanted));
        if (this.child && this.ready && this.modelName === wanted) return Promise.resolve();
        this.starting = this.start(wanted).finally(() => { this.starting = null; });
        return this.starting;
    }
    async start(name = null) {
        const config = this.config;
        const model = this.modelToStart(config, name);
        const modelName = model.name || model.modelName;
        const started = Date.now();
        this.leaveRunning(modelName);
        await this.awaitFreePort();
        // v0.8.19.4 (the report's fix 2): the GPU's number now, by its name (a program with --list-devices; a GPU set up with a name)
        const device = await this.resolve();
        this.devices = [];
        this.tail = '';
        this.ready = false;
        this.loadSeconds = null;
        this.modelName = modelName;
        const run = this.spawnSdServer(config, model, device, started);
        await this.awaitAnswer(config, run, started);
        this.ready = true;
        this.loadSeconds = Math.round((Date.now() - started) / 1000);
        this.logLoaded(device);
    }
    /** The model of the settings named `name`, or the first one (a setting with one model is that model). */
    modelToStart(config, name) {
        const models = config.models || [config];
        return models.find((item) => (item.name || item.modelName) === name) || models[0];
    }
    /** Stops the sd-server this one runs before another is started. */
    leaveRunning(modelName) {
        if (!this.child) return;
        // one that stopped answering (it would hold the port), or v0.8.19.4: another model to be loaded on this GPU
        if (this.modelName && this.modelName !== modelName && this.ready) this.log('[ImageServer] ' + deviceName(this.startedDevice()) + ': unloading "' + this.modelName + '" for "' + modelName + '"');
        this.stop();
    }
    /**
     * v0.8.19.3 (the report's fix 5): an sd-server this one did not start (left from before, its image server ended without
     * stopping it) must not answer in its place with another model on another GPU: the port has to be free (a few tries, for
     * one just stopped to let it go).
     */
    async awaitFreePort() {
        let free = false;
        for (let attempt = 0; attempt < 6 && !(free = await this.portFree(this.port)); attempt += 1) await this.sleep(500);
        if (free) return;
        this.log('[ImageServer] port ' + this.port + ' is in use by another program (an sd-server left from before?); sd-server was not started');
        throw Object.assign(new Error('port ' + this.port + ' (sdServerPort' + (this.slot ? ' + ' + this.slot : '') + ') is in use by another program, perhaps an sd-server left from before; stop it (or restart the PC) and try again'), { status: 503 });
    }
    /** Starts sd-server with the model on the device; the run it returns notes (`ended`) why the program ended. */
    spawnSdServer(config, model, device, started) {
        const run = { child: null, ended: null };
        let child;
        try { child = this.spawnImpl(config.sdServer, sdServerArgs(config, model.name ? model : (config.models || [config])[0], device, this.port), { env: { ...process.env, ...deviceEnv(device) }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); }
        catch (error) { this.modelName = null; throw Object.assign(new Error('could not start ' + config.sdServer + ': ' + error.message), { status: 503 }); }
        run.child = child;
        this.child = child;
        this.startedAt = new Date(started).toISOString();
        this.starts += 1;
        this.log('[ImageServer] starting ' + config.sdServer + ((config.models || []).length > 1 ? ' with "' + this.modelName + '"' : '') + ' on ' + deviceName(device) + ' (port ' + this.port + ', pid ' + child.pid + '); loading the model ...');
        child.stdout.on('data', (chunk) => this.keepOutput(chunk));
        child.stderr.on('data', (chunk) => this.keepOutput(chunk));
        child.on('error', (error) => { run.ended = 'could not run ' + config.sdServer + ': ' + error.message; });
        child.on('close', (code, signal) => {
            run.ended = run.ended || ('sd-server ended' + (code === null ? ' by signal ' + signal : ' with exit code ' + code));
            if (this.child === child) { this.child = null; this.ready = false; this.log('[ImageServer] ' + run.ended + (this.lastLines(2) ? ': ' + this.lastLines(2).split('\n').at(-1) : '')); }
        });
        return run;
    }
    /** Resolves when the started sd-server answers; rejects (503) when it ends first or does not answer within timeoutSeconds (it is stopped). */
    async awaitAnswer(config, run, started) {
        const deadline = started + config.timeoutSeconds * 1000;
        while (true) {
            if (run.ended) throw Object.assign(new Error(run.ended + ' while starting'), { status: 503, stderr: this.lastLines() });
            try {
                const response = await this.fetchImpl(this.base + '/v1/models', { signal: AbortSignal.timeout(SD_READY_POLL_MS * 5) });
                if (response.ok) break;
            } catch { /* not listening yet */ }
            if (Date.now() >= deadline) {
                this.stop();
                throw Object.assign(new Error('sd-server did not answer within ' + config.timeoutSeconds + ' seconds of its start and was stopped'), { status: 503, stderr: this.lastLines() });
            }
            await this.sleep(SD_READY_POLL_MS);
        }
        if (run.ended || this.child !== run.child) throw Object.assign(new Error((run.ended || 'sd-server ended') + ' while starting'), { status: 503, stderr: this.lastLines() });
    }
    /** Logs the load time, and (v0.8.19.3, the report's fix 3) the device it was asked for and the devices it reported, in one line. */
    logLoaded(device) {
        this.log('[ImageServer] sd-server answers after ' + this.loadSeconds + ' s (the model is loaded)');
        this.log('[ImageServer] device ' + deviceName(device) + (device.gpu ? ' "' + device.gpu + '"' : '') + (device.mode === 'arg' ? ' (--backend)' : ' (environment variable)') + '; sd-server reported: ' + (this.devices.length ? this.devices.join(' | ') : 'no device lines'));
    }
    /**
     * v0.8.19.4 (the report's fix 2): this slot's GPU with the number it has now. Asked of the program (--list-devices) only when
     * the settings name the GPU and the program takes --backend (mode "arg"); a GPU that moved is logged, one that is gone (or
     * cannot be told apart) is an Error (503) and nothing is started.
     */
    async resolve() {
        const device = this.device;
        if (!device.gpu || device.mode !== 'arg' || device.backend === 'cpu') { this.index = device.index; return device; }
        let listed;
        try { listed = parseDeviceList(await this.listDevices(this.config.sdServer)); }
        catch (error) { throw Object.assign(new Error('the GPUs could not be listed (' + this.config.sdServer + ' --list-devices): ' + (error && error.message ? error.message : String(error))), { status: 503 }); }
        let found;
        try { found = resolveDevice(device, listed); }
        catch (error) { this.log('[ImageServer] ' + error.message); throw error; }
        if (found.moved) this.log('[ImageServer] the GPU "' + device.gpu + '" set up as ' + deviceName(device) + ' is ' + device.backend + found.index + ' now (the numbers changed, e.g. after a restart of the PC); it is used there');
        const others = new Set((this.config.devices || []).map((item) => item.index));
        const unused = found.twins.filter((index) => !others.has(index));
        if (unused.length && !this.twinsWarned) {
            this.twinsWarned = true;
            this.log('[ImageServer] ' + [found.index, ...unused].map((index) => device.backend + index).join(' and ') + ' are all named "' + device.gpu + '" and the program tells them apart by nothing else: after a restart of the PC the number may name the other one. Use all of them for pictures, or check with setup-local-image --try-device');
        }
        this.index = found.index;
        return { ...device, index: found.index, ...(found.listed ? { listed: found.listed } : {}) };
    }
    /** One picture as PNG bytes; an Error with `stderr` (sd-server's last lines) when it fails or takes longer than timeoutSeconds (then sd-server is stopped).
     * v0.8.23.0 (CLAUDE.md R24): asking sd-server (askSdServer), reading the picture of its answer (pictureOfAnswer) and saying what was drawn (logDrawn) are of their own. */
    async draw(job, seed) {
        const started = Date.now();
        const { response, text } = await this.askSdServer(job, seed);
        const bytes = this.pictureOfAnswer(response, text);
        this.logDrawn(job, bytes, started);
        return bytes;
    }
    /** sd-server asked for one picture: its answer and the answer's text. v0.8.16.5 (an outside review): the body is read inside
     * the same timeout handling as the headers — a body that stops half-way also stops sd-server (the next request starts it
     * again). v0.8.23.0: read whole, however large (CLAUDE.md 4: no limit on size; the answer was read no further than 64 MiB
     * and the picture was refused beyond 32 MiB from v0.8.16.5). */
    async askSdServer(job, seed) {
        const seconds = Math.max(this.config.timeoutSeconds, job.timeoutSeconds ?? 0); // v0.8.19.63: or as long as the request asks
        const limit = this.noProgressLimit(seconds); // v0.8.19.209: the time without progress when sd-server says its steps (the whole picture's when it says none)
        const signal = limit.signal;
        try {
            const asked = sdRequest(job, seed); // v0.8.19.12: txt2img, or img2img from a starting picture
            const response = await this.fetchImpl(this.base + asked.path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(asked.body), signal });
            const text = await readAnswer(response, signal);
            limit.stop();
            return { response, text };
        } catch (error) {
            limit.stop();
            if ((error && error.name === 'TimeoutError') || signal.aborted) {
                this.stop();
                throw Object.assign(new Error(limit.what() + '; sd-server was stopped (the next request starts it again)'), { status: 504, stderr: this.lastLines() });
            }
            if (error && error.status === 502) throw Object.assign(error, { stderr: this.lastLines() });
            this.ready = false;
            throw Object.assign(new Error('sd-server did not answer: ' + (error && error.message ? error.message : String(error))), { status: 502, stderr: this.lastLines() });
        }
    }
    /** The PNG of sd-server's answer (images[0], base64 or a data: URL); an Error (502, with sd-server's last lines) for anything else. */
    pictureOfAnswer(response, text) {
        const failed = (message) => Object.assign(new Error(message), { status: 502, stderr: this.lastLines() });
        if (!response.ok) throw failed('sd-server answered HTTP ' + response.status + ': ' + text.slice(0, 300));
        let body;
        try { body = JSON.parse(text); } catch { throw failed('sd-server\'s answer is not JSON: ' + text.slice(0, 200)); }
        const first = body && Array.isArray(body.images) ? body.images[0] : null;
        if (typeof first !== 'string' || !first) throw failed('sd-server\'s answer has no image (images[0])');
        const bytes = Buffer.from(first.startsWith('data:') ? first.slice(first.indexOf(',') + 1) : first, 'base64');
        if (bytes.length < PNG_SIGNATURE.length || !bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) throw failed('sd-server answered something that is not a PNG');
        return bytes;
    }
    /** The log of a picture drawn. v0.8.19.15 (the pictures did not come out at the size set): sd-server's picture is measured;
     * another size than the one asked is said in the log (sd-server's own choice, e.g. an img2img that keeps the starting picture's size). */
    logDrawn(job, bytes, started) {
        const config = this.config;
        let drawn = null;
        try { drawn = pictureSize(bytes); } catch { /* the PNG header is not readable: as asked */ }
        if (drawn && (drawn.width !== job.width || drawn.height !== job.height)) this.log('[ImageServer] sd-server drew ' + drawn.width + 'x' + drawn.height + ', not the ' + job.width + 'x' + job.height + ' asked' + (job.references ? ' (' + (job.referenceMode === 'ref' ? 'reference images' : 'img2img') + ')' : ''));
        this.log('[ImageServer] drew ' + job.width + 'x' + job.height + ' in ' + Math.round((Date.now() - started) / 1000) + ' s (' + job.steps + ' steps)' + ((config.devices || []).length > 1 || (config.models || []).length > 1 ? ' with "' + this.modelName + '" on ' + deviceName(this.startedDevice()) : ''));
    }
    /** Stops sd-server (nothing happens when it is not running). */
    stop() {
        const child = this.child;
        this.child = null;
        this.ready = false;
        if (child) { try { child.kill('SIGKILL'); } catch { /* already gone */ } }
    }
}

/** v0.8.19.4: the program's --list-devices output (the report's fix 2), or an Error. */
function listDevices(program, { spawnImpl = spawn, timeoutMs = LIST_DEVICES_TIMEOUT_MS } = {}) {
    return new Promise((resolve, reject) => {
        let text = '', child;
        try { child = spawnImpl(program, ['--list-devices'], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); } catch (error) { reject(error); return; }
        const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } reject(new Error('no answer within ' + Math.round(timeoutMs / 1000) + ' s')); }, timeoutMs);
        child.stdout.on('data', (chunk) => { text += chunk; });
        child.stderr.on('data', (chunk) => { text += chunk; });
        child.on('error', (error) => { clearTimeout(timer); reject(error); });
        child.on('close', () => { clearTimeout(timer); resolve(text); });
    });
}

/** v0.8.16.5: the response's text, read chunk by chunk and refused (502) once it passes `max` bytes; a mock without a body stream is read whole and measured. */
/**
 * v0.8.19.17 ("Could not draw: fetch failed"; the log: sd-server took more than five minutes for a picture and the image server gave up after exactly 5 minutes): Node's fetch gives up on an answer that has not begun within 5 minutes (its own headersTimeout, whatever the
 * signal says). A request to sd-server goes by node:http, which has no such limit: only timeoutSeconds (the signal) ends it. Answers
 * a Response like fetch (status, headers, a body stream).
 */
function httpFetch(url, init = {}) {
    return new Promise((resolve, reject) => {
        const target = new URL(url);
        const body = init.body === undefined ? null : Buffer.from(String(init.body));
        const headers = { ...(init.headers || {}), ...(body ? { 'content-length': String(body.length) } : {}) };
        const request = http.request(target, { method: init.method || 'GET', headers, signal: init.signal }, (answer) => {
            const answerHeaders = new Headers();
            for (const [name, value] of Object.entries(answer.headers)) if (value !== undefined) answerHeaders.set(name, Array.isArray(value) ? value.join(', ') : String(value));
            const status = answer.statusCode || 502;
            const stream = status === 204 || status === 304 ? null : Readable.toWeb(answer);
            if (!stream) answer.resume();
            resolve(new Response(stream, { status, statusText: answer.statusMessage || '', headers: answerHeaders }));
        });
        request.on('error', (error) => reject(error && error.name === 'AbortError' && init.signal && init.signal.reason ? init.signal.reason : error));
        if (body) request.write(body);
        request.end();
    });
}

/** v0.8.23.0 (was readBounded, with a limit on the size): sd-server's answer read whole, chunk by chunk, so that the time limit
 * (`signal`) stops a body that stops half-way. */
async function readAnswer(response, signal) {
    if (!response.body || typeof response.body.getReader !== 'function') return response.text();
    const reader = response.body.getReader();
    const chunks = [];
    for (;;) {
        if (signal && signal.aborted) { try { await reader.cancel(); } catch { /* gone */ } throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); }
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
    }
    return Buffer.concat(chunks).toString('utf8');
}

/**
 * T309 (GPUs of different memory): whether `device` holds the model `name`: the catalogue's memory for it (minVramMiB) is no more
 * than the GPU's (memoryMiB). A model not of the catalogue (a URL, a file of the user's) or a GPU whose memory the setup was not
 * told is drawn anywhere, as before.
 */
function fitsOn(device, name) {
    const need = name ? catalogNeedMiB(name) : null;
    return !(need !== null && device && Number.isFinite(device.memoryMiB) && need > device.memoryMiB);
}

/**
 * The queue: the requests in the order they came, each drawn on one GPU (slot) at a time. v0.8.19.4 (items 2 and
 * 3): one slot per GPU of the settings, each with its own sd-server; a request goes to a free slot that has its model loaded,
 * else to a free slot with none, else to a free slot whose model no waiting request wants (it is loaded anew there); with no
 * free slot it waits. A slot drawing is never given another model. A request passed over MAX_PASSED times (later requests
 * whose model a free slot had went first) takes the next free slot. `deps.sd` (one) or `deps.sds` (one per slot) replace the
 * slots' sd-servers (tests).
 * v0.8.19.16 (with two GPUs for the drawing models, one of them could do all the drawing and run hot alone; they are used in
 * turn): among the free slots that need no other model for a request (its model loaded, or none loaded yet), the one used longest
 * ago draws it (warmSlot), so pictures that come one by one go to the GPUs in turn. A slot with another model is still changed
 * only as before (a model is not loaded anew just to take turns).
 */
class Queue {
    constructor(config, deps = {}) {
        this.config = config;
        const sds = deps.sds || (deps.sd ? [deps.sd] : (config.devices || [config.device]).map((device, slot) => new SdServer(config, { ...deps, slot })));
        this.slots = sds.map((sd, index) => ({ index, sd, item: null, model: null }));
        this.waiting = [];
        this.done = 0;
        this.failed = 0;
        this.cancelled = 0;
        this.swaps = 0;
        this.now = deps.now || Date.now; // v0.8.19.5 (tests)
        // T157: the prompt of a model with a content filter is checked before it is drawn, and every picture after
        this.filter = deps.contentFilter || new ContentFilter(config, contentFilterPort(config.sdServerPort), { log: deps.log || (() => {}) });
    }
    /** The first slot's sd-server (one GPU: the only one), as before v0.8.19.4. */
    get sd() { return this.slots[0].sd; }
    /** A request being drawn (the first slot's that draws), or null. */
    get running() { const slot = this.slots.find((item) => item.item); return slot ? slot.item : null; }
    /** The model a slot has loaded: its sd-server's when it says, else the last one drawn there (a test's stand-in). */
    loadedOn(slot) { return slot.sd.loadedModel !== undefined ? slot.sd.loadedModel : slot.model; }
    /** v0.8.19.209: a request's own entry, wherever it is now (waiting, or on a slot), by its job; null once it is over. */
    itemOf(job) {
        const held = this.slots.find((slot) => slot.item && slot.item.job === job);
        return this.waiting.find((item) => item.job === job) || (held ? held.item : null);
    }
    /**
     * v0.8.19.209: what is said of a request while its answer has not begun (status-notice.js): "waiting; ahead=N" in the queue,
     * "loading; model=…" while its slot starts sd-server with its model, "drawing; picture=i/n" with "; step=s/S" when sd-server
     * says its step.
     */
    stateOf(job) {
        const item = this.itemOf(job);
        const at = item ? this.waiting.indexOf(item) : -1;
        if (!item || at >= 0) return 'waiting; ahead=' + Math.max(0, at);
        if (item.phase !== 'drawing') return 'loading; model=' + (job.model || 'default');
        const slot = this.slots.find((one) => one.item === item);
        const progress = slot && slot.sd.progress ? '; step=' + slot.sd.progress.step + '/' + slot.sd.progress.steps : '';
        return 'drawing; picture=' + item.picture + '/' + job.n + progress;
    }
    status() {
        const first = this.config.models ? this.config.models[0] : { name: this.config.modelName, defaults: this.config.defaults };
        return { model: first.name, device: (this.config.devices || [this.config.device])[0], busy: Boolean(this.running), queued: this.waiting.length, done: this.done, failed: this.failed, cancelled: this.cancelled, defaults: first.defaults, engine: this.sd.status(),
            // v0.8.19.4: every model, every GPU and what each slot does now
            models: (this.config.models || [first]).map((item) => ({ name: item.name, defaults: item.defaults, ...modelNotes(item) })), /* v0.8.19.77: bestSize; v0.8.19.116: promptStyle, source */ devices: (this.config.devices || [this.config.device]).map((device) => ({ ...device })),
            swaps: this.swaps, slots: this.slots.map((slot) => ({ slot: slot.index, device: deviceName((this.config.devices || [this.config.device])[slot.index] || this.config.device), ...(Number.isFinite(this.deviceOf(slot)?.memoryMiB) ? { memoryMiB: this.deviceOf(slot).memoryMiB } : {}) /* T309 */, model: this.loadedOn(slot), busy: Boolean(slot.item), drawing: slot.item ? slot.item.job.model || null : null, startFailed: slot.failed ? { model: slot.failed.model, at: new Date(slot.failed.at).toISOString() } : null /* v0.8.19.5 */, engine: slot.sd.status() })) };
    }
    /**
     * Resolves to the pictures (Buffers), or rejects; 429 at once when the queue is full. v0.8.16.5 (an outside review): `signal`
     * (the client's connection) cancels the request — one still waiting leaves the queue at once and nothing of it is drawn;
     * one being drawn draws no further picture after the one under way (sd-server itself is not interrupted). A cancelled request
     * is counted as `cancelled`, not as done or failed.
     */
    submit(job, { signal = null } = {}) {
        if (job.slot === undefined && !this.slots.some((slot) => fitsOn(this.deviceOf(slot), job.model))) {
            const memory = (this.config.devices || []).map((device) => deviceName(device) + ' ' + device.memoryMiB + ' MiB').join(', ');
            return Promise.reject(Object.assign(new Error('no GPU of this image server holds the model ' + job.model + ' (it takes ' + catalogNeedMiB(job.model) + ' MiB; the GPUs: ' + memory + ')'), { status: 400 }));
        }
        if (this.waiting.length >= MAX_QUEUE) return Promise.reject(Object.assign(new Error('the queue is full (' + MAX_QUEUE + ' requests are waiting)'), { status: 429 }));
        return new Promise((resolve, reject) => {
            const item = { job, resolve, reject, cancelled: false, passed: 0 };
            if (signal) {
                const cancel = () => {
                    item.cancelled = true;
                    const at = this.waiting.indexOf(item);
                    if (at >= 0) { this.waiting.splice(at, 1); this.cancelled += 1; reject(Object.assign(new Error('the client went away before its picture was drawn'), { status: 499 })); }
                };
                if (signal.aborted) { cancel(); return; }
                signal.addEventListener('abort', cancel, { once: true });
            }
            this.waiting.push(item);
            this.next();
        });
    }
    /**
     * The free slots a request may use (one that names its GPU: that slot only). v0.8.19.5 (PCs differ: one GPU may lack the memory
     * for a model another has): a slot that failed to start this model within FAILED_HOLD_MS is left out while another slot the
     * request may use has not failed it; when every one has, they are used again (the request then fails with the reason).
     */
    freeFor(item) {
        // T309: a request that names no GPU goes only to the GPUs that hold its model (submit refuses one no GPU holds)
        const mine = this.slots.filter((slot) => (item.job.slot === undefined ? fitsOn(this.deviceOf(slot), item.job.model) : item.job.slot === slot.index));
        const held = (slot) => slot.failed && slot.failed.model === item.job.model && this.now() - slot.failed.at < FAILED_HOLD_MS;
        const usable = mine.some((slot) => !held(slot)) ? mine.filter((slot) => !held(slot)) : mine;
        return usable.filter((slot) => !slot.item);
    }
    /** T309: a slot's GPU as the settings give it. */
    deviceOf(slot) { return (this.config.devices || [this.config.device])[slot.index]; }
    /** v0.8.19.16: of `slots`, the one used longest ago (one never used first; then the settings' order). */
    longestAgo(slots) { return slots.slice().sort((a, b) => (a.usedAt || 0) - (b.usedAt || 0) || a.index - b.index)[0] || null; }
    /**
     * v0.8.19.16 (use the GPUs in turn): the free slot that needs no other model for a request — its model loaded, or none
     * loaded yet — used longest ago; null when there is none.
     */
    warmSlot(item) {
        return this.longestAgo(this.freeFor(item).filter((slot) => !this.loadedOn(slot) || (item.job.model && this.loadedOn(slot) === item.job.model)));
    }
    /** v0.8.19.4: the slot for a request among the free ones: its model loaded or none loaded (v0.8.19.16: in turn), else the one used longest ago. */
    bestSlot(item) {
        return this.warmSlot(item) || this.longestAgo(this.freeFor(item));
    }
    /** v0.8.19.4: the next request and its slot, or null (nothing waits, or no slot is free for what waits). */
    pick() {
        if (!this.waiting.length || !this.slots.some((slot) => !slot.item)) return null;
        // a request passed over often enough goes first, on the best free slot for it
        for (const item of this.waiting) if (item.passed >= MAX_PASSED) { const slot = this.bestSlot(item); if (slot) return { item, slot }; }
        // in order: a request whose model a free slot has loaded
        // (v0.8.19.16: of those, or of the free slots with none loaded, the one used longest ago: the GPUs in turn)
        for (const item of this.waiting) { if (!this.freeFor(item).some((free) => item.job.model && this.loadedOn(free) === item.job.model)) continue; const slot = this.warmSlot(item); if (slot) return { item, slot }; }
        // in order: a request that can take a free slot (none loaded, or a model no waiting request wants: the loop above took those)
        for (const item of this.waiting) { const slot = this.bestSlot(item); if (slot) return { item, slot }; }
        return null;
    }
    next() {
        for (let chosen = this.pick(); chosen; chosen = this.pick()) {
            const { item, slot } = chosen;
            const at = this.waiting.indexOf(item);
            for (const ahead of this.waiting.slice(0, at)) ahead.passed += 1;
            this.waiting.splice(at, 1);
            this.run(item, slot);
        }
    }
    run(item, slot) {
        slot.item = item;
        this.turns = (this.turns || 0) + 1; slot.usedAt = this.turns; // v0.8.19.16: the order of use (two in one millisecond still differ)
        const before = this.loadedOn(slot);
        (async () => {
            item.phase = 'loading'; // v0.8.19.209: what is said of the request (stateOf)
            // T157: a refused prompt is not drawn (nothing is loaded for it); checked once, also when the request goes on to another GPU
            if (!item.promptChecked) { await this.filter.check(item.job); item.promptChecked = true; }
            await this.load(item, slot, before);
            return await this.drawAll(item, slot);
        })().then((pictures) => {
            if (item.cancelled) { this.cancelled += 1; item.reject(Object.assign(new Error('the client went away while its picture was drawn'), { status: 499 })); return; }
            this.done += 1; item.resolve(pictures);
        }, (error) => {
            if (slot.sd.loadedModel === undefined) slot.model = null;
            if (error && error.retryElsewhere && !item.cancelled) { // v0.8.19.17: drawn on another GPU
                if (typeof slot.sd.log === 'function') slot.sd.log('[ImageServer] ' + deviceName((this.config.devices || [this.config.device])[slot.index] || this.config.device) + ' could not start "' + (item.job.model || '') + '" (' + (error.message || String(error)) + '); the picture goes to another GPU');
                this.waiting.unshift(item); return;
            }
            if (item.cancelled) this.cancelled += 1; else this.failed += 1; item.reject(error);
        })
            .finally(() => { slot.item = null; this.next(); });
    }
    /** A request's model started on its slot (`before`: the model the slot had). A failure is thrown, marked to be tried elsewhere when another slot may. */
    async load(item, slot, before) {
        try { await slot.sd.ensureRunning(item.job.model || null); }
        catch (error) {
            slot.failed = { model: item.job.model || null, at: this.now() }; // v0.8.19.5: passed by for a while
            // v0.8.19.17 (pictures could no longer be drawn after 0.8.19.16, which loads the model on the other GPU too): a
            // GPU that cannot start the model hands the request to another GPU it may use and has not tried (the request waits first
            // in line); only when every one failed does the request fail.
            (item.tried = item.tried || new Set()).add(slot.index);
            if (item.job.slot === undefined && this.slots.some((other) => !item.tried.has(other.index))) throw Object.assign(error, { retryElsewhere: true });
            throw error;
        }
        slot.failed = null;
        if (before && item.job.model && before !== item.job.model) this.swaps += 1;
        slot.model = item.job.model || null;
    }
    /** A request's pictures drawn one by one on its slot (none more once it is cancelled), each checked by the content filter (T157). */
    async drawAll(item, slot) {
        const pictures = [];
        for (let i = 0; i < item.job.n && !item.cancelled; i++) {
            const seed = item.job.seed === null ? null : item.job.seed + i;
            item.phase = 'drawing'; item.picture = i + 1; // v0.8.19.209
            const png = await slot.sd.draw(item.job, seed);
            await this.filter.check(item.job, png); // T157: a refused picture is not sent
            pictures.push(png);
        }
        return pictures;
    }
    /** Stops every slot's sd-server. */
    stopAll() { for (const slot of this.slots) slot.sd.stop(); this.filter.stop(); }
}

/** A request's body, whatever its size (v0.8.23.3, T102; CLAUDE.md "no limit on sizes": it was 1 MiB, an edit's about 41 MiB). */
function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        req.on('data', (chunk) => { chunks.push(chunk); });
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
    });
}
function sendJson(res, status, value) {
    const text = JSON.stringify(value);
    res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) });
    res.end(text);
}
function sendError(res, status, message, code) {
    sendJson(res, status, { error: { message, type: status >= 500 ? 'server_error' : 'invalid_request_error', ...(code ? { code } : {}) } });
}
function authorized(req, apiKey) {
    if (!apiKey) return true;
    const header = String(req.headers.authorization || '');
    const given = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const a = Buffer.from(given), b = Buffer.from(apiKey);
    return a.length === b.length && require('node:crypto').timingSafeEqual(a, b);
}

const FROM_THIS_PC = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
/** Whether a request comes from this PC (the stop, and a GPU named in a request). */
const fromThisPc = (req) => FROM_THIS_PC.includes(req.socket.remoteAddress || '');

/** v0.8.22.97 (T54: createServer's handler, 44, by its parts): POST /yaori-image-server/stop, from this PC only: every slot's sd-server (v0.8.19.4), then the process. */
function stopServer(req, res, queue, exit) {
    if (!fromThisPc(req)) { sendError(res, 403, 'only from this PC'); return; }
    sendJson(res, 202, { stopping: true });
    queue.stopAll();
    setTimeout(exit, 100);
}

/** GET /v1/models: every model (v0.8.19.4). */
function modelList(config) {
    return { object: 'list', data: (config.models || [{ name: config.modelName }]).map((model) => ({ id: model.name, object: 'model', owned_by: 'local' })) };
}

/** v0.8.22.97 (T54): a drawing request's body as JSON (an edit's with its reference images: v0.8.19.12); `refused` when the answer is sent. */
async function drawingBody(req, res, edit) {
    if (edit && !String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) { sendError(res, 415, 'POST /v1/images/edits: send JSON ({ model, prompt, images: [{ image_url: "data:image/png;base64,..." }] }); multipart is not read'); return { refused: true }; }
    try { return { body: JSON.parse(await readBody(req)) }; }
    catch (error) { sendError(res, error.status || 400, error.status ? error.message : 'the body is not JSON'); return { refused: true }; }
}

/**
 * v0.8.22.97 (T54): a drawing request's job, read from its body; null when it was refused (the answer is sent). A GPU named in
 * the request only from this PC (v0.8.19.4: the setup's test picture on each GPU).
 */
async function drawingJob(req, res, config, edit) {
    const { body, refused } = await drawingBody(req, res, edit);
    if (refused) return null;
    if (body && typeof body === 'object' && body.device !== undefined && !fromThisPc(req)) { sendError(res, 403, 'device: only from this PC'); return null; }
    try { return parseRequest(body, config, { edit }); }
    catch (error) { sendError(res, error.status || 400, error.message, error.code); return null; }
}

/** v0.8.22.97 (T54): the log's line of a drawing request: its model (when there are several), its GPU, its size and steps, its reference images. */
function requestLine(job, config, queue) {
    const references = job.references
        ? ', ' + job.references.length + ' reference image(s) as ' + (job.referenceMode === 'ref' ? 'reference images' : 'the starting picture (strength ' + job.strength + ')')
        : '';
    return '[ImageServer] request: ' + ((config.models || []).length > 1 ? '"' + job.model + '", ' : '') + (job.slot !== undefined ? 'on ' + deviceName(config.devices[job.slot]) + ', ' : '')
        + job.width + 'x' + job.height + ', ' + job.steps + ' steps, n=' + job.n + ', ' + [...job.prompt].length + ' characters' + references + ' (' + queue.waiting.length + ' waiting)';
}

/**
 * v0.8.22.97 (T54): a job drawn and answered. v0.8.16.5: the client's connection closing before the answer cancels its request
 * (nothing more is drawn for it); v0.8.19.209: a client that watches its request's states is told them until the answer begins
 * (status-notice.js); v0.8.19.8: the answer says what was drawn with.
 */
async function drawAndAnswer(req, res, job, queue, { log, noticeMs }) {
    const gone = new AbortController();
    res.on('close', () => { if (!res.writableFinished) gone.abort(); });
    const notices = statusNotice.stateNotices(req, res, () => queue.stateOf(job), { every: noticeMs });
    try {
        const submitted = queue.submit(job, { signal: gone.signal });
        notices.start();
        const pictures = await submitted;
        sendJson(res, 200, { created: Math.floor(Date.now() / 1000), data: pictures.map((png) => ({ b64_json: png.toString('base64') })), parameters: answerParameters(job) });
    } catch (error) {
        if (error.status === 499) { log('[ImageServer] cancelled: ' + error.message + ' (' + queue.waiting.length + ' waiting)'); return; }
        log('[ImageServer] failed: ' + error.message + (error.stderr ? '\n' + error.stderr : ''));
        sendError(res, error.status || 500, error.message + (error.stderr ? ' — ' + error.stderr.split('\n').at(-1) : ''), error.code); // T157: content_filter
    }
}

/** v0.8.22.97 (T54): a drawing request (a picture, or an edit of reference images): its job, said in the log, drawn and answered. */
async function serveDrawing(req, res, config, queue, { log, noticeMs, edit }) {
    const job = await drawingJob(req, res, config, edit);
    if (!job) return;
    log(requestLine(job, config, queue));
    await drawAndAnswer(req, res, job, queue, { log, noticeMs });
}

/** v0.8.22.97 (T54): one request: the status and the stop before the API key, then the models and the drawing requests. */
async function serveRequest(req, res, config, queue, { log, exit, noticeMs }) {
    const url = String(req.url || '').split('?')[0];
    if (req.method === 'GET' && (url === '/health' || url === '/yaori-image-server/status')) { sendJson(res, 200, { ok: true, ...queue.status() }); return; }
    if (req.method === 'POST' && url === '/yaori-image-server/stop') { stopServer(req, res, queue, exit); return; }
    if (!authorized(req, config.apiKey)) { sendError(res, 401, 'a wrong or missing API key'); return; }
    if (req.method === 'GET' && url === '/v1/models') { sendJson(res, 200, modelList(config)); return; }
    const edit = url === '/v1/images/edits'; // v0.8.19.12: the reference images
    if (req.method === 'POST' && (url === '/v1/images/generations' || edit)) { await serveDrawing(req, res, config, queue, { log, noticeMs, edit }); return; }
    sendError(res, 404, 'not found: POST /v1/images/generations, POST /v1/images/edits, GET /v1/models, GET /health');
}

function createServer(config, queue, { log = (line) => console.log(line), exit = () => process.exit(0), noticeMs /* v0.8.19.209: how often a request's state is said (status-notice.js STATUS_NOTICE_MS unless given) */ } = {}) {
    return http.createServer(async (req, res) => {
        try { await serveRequest(req, res, config, queue, { log, exit, noticeMs }); }
        catch (error) {
            try { sendError(res, 500, error && error.message ? error.message : String(error)); } catch { /* the response is gone */ }
        }
    });
}

/** The --log file's writer (as the balancer's): appended to; renamed to <file>.1 when it reaches maxBytes. */
function fileLog(file, { maxBytes = LOG_MAX_BYTES, fsImpl = fs, stderr = (line) => process.stderr.write(line + '\n') } = {}) {
    let size = 0, said = false;
    try { size = fsImpl.statSync(file).size; } catch { size = 0; }
    return (line) => {
        const text = '[' + new Date().toISOString() + '] ' + line + '\n';
        try {
            if (size > 0 && size + Buffer.byteLength(text) > maxBytes) { fsImpl.renameSync(file, file + '.1'); size = 0; }
            fsImpl.appendFileSync(file, text);
            size += Buffer.byteLength(text);
        } catch (error) {
            if (!said) { said = true; stderr('[ImageServer] the log ' + file + ' could not be written: ' + (error && error.message ? error.message : String(error))); }
        }
    };
}

function main(argv = process.argv.slice(2)) {
    const index = argv.indexOf('--config');
    if (index < 0 || !argv[index + 1]) { console.error('Usage: node image-server.js --config <config.json> [--log <file>]'); return 2; }
    const logAt = argv.indexOf('--log');
    if (logAt >= 0 && argv[logAt + 1]) {
        const write = fileLog(argv[logAt + 1]);
        console.log = (...parts) => write(parts.join(' '));
        console.error = (...parts) => write(parts.join(' '));
    }
    let config;
    try { config = readConfig(storedFile.requiredStoredObject(argv[index + 1])); }
    catch (error) { console.error('ERROR: the settings ' + argv[index + 1] + ': ' + error.message); return 2; }
    if (!fs.existsSync(config.sdServer)) { console.error('ERROR: the image program ' + config.sdServer + ' was not found'); return 2; }
    // T157: a model's content filter that cannot run is said at the start (its requests would all fail)
    const missing = config.models.filter((model) => model.contentFilter).flatMap((model) => Object.values(model.contentFilter)).filter((file) => !fs.existsSync(file));
    if (missing.length) { console.error('ERROR: the content filter\'s files were not found: ' + [...new Set(missing)].join(', ') + ' (set the model up again: "Add local AI model")'); return 2; }
    const queue = new Queue(config, { log: (line) => console.log(line) });
    const server = createServer(config, queue);
    server.on('error', (error) => { console.error('ERROR: ' + error.message); process.exitCode = 1; queue.stopAll(); server.close(); });
    // sd-server goes with this server (the stop request, a signal, the end of the process); v0.8.19.4: every slot's
    process.on('exit', () => queue.stopAll());
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { queue.stopAll(); process.exit(0); });
    server.listen(config.listen.port, config.listen.host, () => {
        const one = config.models.length === 1 && config.devices.length === 1;
        const gpus = config.devices.map((device) => deviceName(device) + (device.gpu ? ' "' + device.gpu + '"' : '')).join(', ');
        console.log('[ImageServer] listening on ' + config.listen.host + ':' + config.listen.port + ': ' + (one ? 'model "' + config.modelName + '"' : 'models ' + config.models.map((model) => '"' + model.name + '"').join(', ')) + ' with ' + config.sdServer + ' (port ' + config.sdServerPort + (config.devices.length > 1 ? ' to ' + (config.sdServerPort + config.devices.length - 1) : '') + ') on ' + gpus + (config.device.mode === 'arg' ? ' (--backend)' : ' (environment variable)')
            + (one ? '; default ' + config.defaults.size + ', ' + config.defaults.steps + ' steps' : '; one sd-server per GPU, a model loaded where a request needs it') + '; at most ' + config.timeoutSeconds + ' s per picture; sd-server starts with the first request and keeps the model loaded');
    });
    return 0;
}

module.exports = { everyDevice, everyDeviceByBackend /* A74-06 */, fitsOn /* T309 */, contentFilterPort, readContentFilter, SD_STEP_LINE, bestSizeOf, MAX_BEST_SIDE, httpFetch, FAILED_HOLD_MS, sharedMemoryGpus, MAX_DEVICES, MAX_PASSED, PCI_ADDRESS, readModel, readDevice, parseDeviceList, resolveDevice, listDevices, SD_DEVICE_LINE, portFree, BACKENDS, VULKAN_ARGS, MAX_N, MAX_QUEUE, readAnswer, MAX_SIDE, MAX_STEPS, SD_LINE_OF_INTEREST, parseSize, deviceName, deviceArgs, deviceEnv, readConfig, parseRequest, sdServerArgs, txt2imgBody, answerParameters, sdRequest, referenceMode, pictureSize, sizeInShape, readReferenceImages, MAX_REFERENCE_IMAGES, DEFAULT_STRENGTH, SdServer, Queue, createServer, fileLog, main };

if (require.main === module) {
    const code = main();
    if (code) process.exitCode = code;
}
