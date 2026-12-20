'use strict';
// T162 (the pictures pasted in the chats recalled with a local model too): sets up Qwen3-VL-Embedding
// (2B or 8B, Qwen, Apache License 2.0), an Embedding model that puts a picture and a text into one space, on this PC. Ollama makes no
// vectors of pictures, so it runs on llama.cpp's llama-server (MIT License), whose OpenAI-compatible /v1/embeddings takes a picture
// as an object of parts when the model is loaded with its vision part (--mmproj). Local inference does not depend on one maker
// so llama.cpp's Vulkan build runs it on any maker's GPU (llama-cpp-release.js; its CPU build where there is none),
// and the model is a GGUF (Q8_0, and the vision part in f16) converted by mradermacher from Qwen's own (each file checked by the size
// and SHA-256 Hugging Face gives). The files go into servers/local/vl-embedding/models, llama.cpp into servers/local/llama-cpp. Then
// the server is written into launch.json (start-all starts it, stop-all stops it; nothing starts with the PC), started, and POST
// /v1/embeddings is asked with a text and a picture. It changes nothing of Yaori: the window that ran it finds the server at
// http://127.0.0.1:<port>/v1 by the model's name (its --alias) and sets that URL into the list's Qwen3-VL-Embedding row.
// Its arguments (ui-backend.js): [2b | 8b] --yes. Plain JavaScript, English console text only.
const fs = require('node:fs');
const path = require('node:path');
const { embeddingVector, runQuiet, waitUntil } = require('./local-server-setup.js');
const llamaCpp = require('./llama-cpp-release.js');
const catalog = require('./model-catalog.js');
const launch = require('./local-launch.js');

const LOCAL_DIR = path.resolve(__dirname, '..');
/** The server's folder under servers/local (its models, its log, its pids) and its key in launch.json. */
const SERVER_FOLDER = 'vl-embedding';
const LAUNCH_KEY = 'vl-embedding';
const DEFAULT_PORT = 8095;
/**
 * The largest picture, in llama-server's image tokens (--image-max-tokens; one token is a square of 32 pixels): the model's own
 * largest (its maker's max_pixels, 1843200 = 1800 squares of 32 x 32), as models.json's visionLimits of its rows says to Yaori.
 */
const IMAGE_MAX_TOKENS = 1800;
/**
 * The tokens of one input (-c, and -b and -ub: an input for an embedding is computed in one batch): the largest picture and its
 * words, or a text of 6000 characters (the most of one text Yaori sends an Embedding model: EMBEDDING_INPUT_MAX_CHARS).
 */
const CONTEXT_TOKENS = 8192;
const GGUF_REPO = (size) => 'mradermacher/Qwen3-VL-Embedding-' + size + '-GGUF';
const modelFiles = (size) => Object.freeze({
    model: Object.freeze({ repo: GGUF_REPO(size), file: 'Qwen3-VL-Embedding-' + size + '.Q8_0.gguf', saveAs: 'Qwen3-VL-Embedding-' + size + '.Q8_0.gguf' }),
    mmproj: Object.freeze({ repo: GGUF_REPO(size), file: 'Qwen3-VL-Embedding-' + size + '.mmproj-f16.gguf', saveAs: 'Qwen3-VL-Embedding-' + size + '.mmproj-f16.gguf' }),
});
/** The two sizes: `id` is the row of models.json and the name llama-server answers with (--alias); `download`, both files (Hugging Face's sizes, 2026-12). */
const MODELS = Object.freeze({
    '2b': Object.freeze({ id: 'qwen3-vl-embedding-2b', label: 'Qwen3-VL-Embedding 2B', dimensions: 2048, download: '2.7 GB', files: modelFiles('2B'), memory: 'about 4 GB of GPU memory' }),
    '8b': Object.freeze({ id: 'qwen3-vl-embedding-8b', label: 'Qwen3-VL-Embedding 8B', dimensions: 4096, download: '9.2 GB', files: modelFiles('8B'), memory: 'about 12 GB of GPU memory' }),
});
const SIZES = Object.keys(MODELS);
const DEFAULT_SIZE = '2b';
/** What a size installs, under which license (the window asks for them before anything is installed: ui-backend.js vlEmbeddingStep). */
function licensesOf(size) {
    const model = MODELS[size];
    return [
        { name: 'llama.cpp (its llama-server runs ' + model.label + ')', terms: 'MIT License', url: 'https://github.com/ggml-org/llama.cpp/blob/master/LICENSE' },
        { name: model.label + ' (Qwen, Alibaba Cloud; GGUF by mradermacher: ' + catalog.HF + '/' + model.files.model.repo + ')', terms: 'Apache License 2.0', url: catalog.HF + '/Qwen/' + model.label.replace(/ /gu, '-') },
    ];
}
/** A picture of 64 x 64 pixels of one colour (PNG), for the check. */
const CHECK_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR42u3PQQkAAAgEsIttHOMYywi+hcEKLNXzWgQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQELguaqwHDpKr5RgAAAABJRU5ErkJggg==';

/** The size and --yes; an unknown argument is an error. */
function parseArgs(argv) {
    const options = { size: null, yes: false };
    for (const arg of argv) {
        const size = String(arg).toLowerCase();
        if (arg === '-y' || arg === '--yes' || arg === '/y') options.yes = true;
        else if (SIZES.includes(size)) {
            if (options.size && options.size !== size) throw new Error('Give only one size: ' + SIZES.join(', '));
            options.size = size;
        } else throw new Error('Unknown argument: ' + arg + ' (sizes: ' + SIZES.join(', ') + ')');
    }
    return { ...options, size: options.size || DEFAULT_SIZE };
}

/** A path under servers/local written as launch.json keeps it (`${local}/...`: the folder can be moved). */
function underLocal(file, localDir) {
    const relative = path.relative(localDir, file);
    if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(file + ' is not under ' + localDir);
    return '${local}/' + relative.split(path.sep).join('/');
}
/** llama-server's start: the model and its vision part, Embedding only (the last token's vector, as the model is made), every layer on the GPU, this PC only. */
function serverArgs(model, files, port) {
    return ['-m', files.model, '--mmproj', files.mmproj, '--embeddings', '--pooling', 'last', '--alias', model.id, '--host', '127.0.0.1', '--port', String(port),
        '-ngl', '999', '-c', String(CONTEXT_TOKENS), '-b', String(CONTEXT_TOKENS), '-ub', String(CONTEXT_TOKENS), '-np', '1', '--image-max-tokens', String(IMAGE_MAX_TOKENS)];
}
/** The launch.json entry: start-all starts llama-server with these files, asks /health (it answers once the model is loaded), stop-all ends it. */
function launchEntry(model, program, files, port, localDir = LOCAL_DIR) {
    const at = (file) => underLocal(file, localDir);
    return {
        label: 'Picture Embedding server (' + model.label + ', llama-server)', dir: SERVER_FOLDER,
        start: [{ command: at(program), args: serverArgs(model, { model: at(files.model), mmproj: at(files.mmproj) }, port), env: {} }],
        health: 'http://127.0.0.1:' + port + '/health',
        stop: { kind: 'process' },
    };
}

/** POST {base}/v1/embeddings with a text and a picture (one vector each, of one length): { dimensions, ms }, or an Error. */
async function checkServer(base, model, fetchImpl = fetch) {
    const started = Date.now();
    const picture = { content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,' + CHECK_PNG } }] };
    const response = await require('./long-fetch.js').withoutNodeLimits(fetchImpl)(base + '/v1/embeddings', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: model.id, input: ['Yaori picture Embedding check', picture], encoding_format: 'float' }),
        signal: AbortSignal.timeout(300000),
    });
    const text = await response.text();
    if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + text.slice(0, 300));
    let answer;
    try { answer = JSON.parse(text); } catch { throw new Error('the answer is not JSON: ' + text.slice(0, 200)); }
    const vectors = (Array.isArray(answer.data) ? answer.data : []).map((row) => row && row.embedding);
    if (vectors.length !== 2 || !vectors.every((vector) => embeddingVector(vector, model.dimensions))) throw new Error('the answer is not one vector of ' + model.dimensions + ' numbers for the text and for the picture: ' + text.slice(0, 200));
    return { dimensions: model.dimensions, ms: Date.now() - started };
}

/** The tools of a run: this PC's, or the tests' (`deps`). */
function ioOf(deps) {
    const localDir = deps.localDir || LOCAL_DIR;
    const logError = deps.logError || ((line) => console.error(line));
    const quiet = deps.quiet || runQuiet;
    return {
        localDir, log: deps.log || ((line) => console.log(line)), logError,
        platform: deps.platform || process.platform, arch: deps.arch || process.arch, fetchImpl: deps.fetch || fetch, fsImpl: deps.fsImpl || fs,
        which: (name) => quiet(process.platform === 'win32' ? 'where' : 'which', [name]).ok,
        run: (command, args) => quiet(command, args, { timeout: 600000 }),
        installLlamaCppProgram: deps.installLlamaCppProgram || llamaCpp.installLlamaCppProgram,
        placeHfFile: deps.placeHfFile || catalog.placeHfFile,
        waitMs: deps.waitMs === undefined ? 10 * 60000 : deps.waitMs, sleep: deps.sleep, port: deps.port || DEFAULT_PORT,
        ...launchTools(deps, localDir, logError),
    };
}
/** R24 (out of ioOf): launch.json's tools (an earlier server stopped, the entry written and read, the server started), this PC's or the tests'. */
function launchTools(deps, localDir, logError) {
    return {
        stopEntry: deps.stopEntry || ((entry) => launch.stopEntry(launch.resolveEntry(entry, { localDir }))),
        startEntry: deps.startEntry || ((entry) => launch.startEntry(launch.resolveEntry(entry, { localDir }), { log: logError })),
        writeLaunch: deps.writeLaunchEntry || ((entry) => launch.writeLaunchEntry(localDir, LAUNCH_KEY, entry)),
        readLaunch: deps.readLaunchFile || (() => launch.readLaunchFile(localDir)),
    };
}

/** llama.cpp's llama-server, its GPU build (downloaded once into servers/local/llama-cpp). */
async function serverProgram(io) {
    const tool = await io.installLlamaCppProgram({ program: 'llama-server', gpu: true, dir: path.join(io.localDir, 'llama-cpp'), platform: io.platform, arch: io.arch, which: io.which, run: io.run, log: io.log, fetchImpl: io.fetchImpl });
    io.log('llama-server of llama.cpp ' + tool.tag + ' (' + (tool.build || 'its build for this PC') + '): ' + tool.program);
    return tool.program;
}
/** The model and its vision part in servers/local/vl-embedding/models (a file already whole is kept): their paths. */
async function placedFiles(model, io) {
    const dir = path.join(io.localDir, SERVER_FOLDER, 'models');
    const how = { fetchImpl: io.fetchImpl, log: io.log, fsImpl: io.fsImpl, verifyExisting: true, download: {} };
    const files = {};
    for (const part of ['model', 'mmproj']) files[part] = (await io.placeHfFile(model.files[part], dir, how)).dest;
    return files;
}
/** The entry of an earlier setup in launch.json (null: none), put back if the new one does not work (T209, A92-01: restoreEarlier). */
function earlierEntry(io) {
    const launched = io.readLaunch();
    return (launched && launched.servers[LAUNCH_KEY]) || null;
}
/** The server of an earlier setup stopped (its files may be replaced), the new one written into launch.json and started. */
async function startServer(entry, earlier, io) {
    if (earlier) await io.stopEntry(earlier);
    io.writeLaunch(entry);
    io.startEntry(entry);
}
/**
 * T209 (A92-01: a change of size that failed left the picture recall that worked before stopped, start-all starting the new one):
 * the new server stopped and the earlier entry written back into launch.json and started again (the setting as it was).
 */
async function restoreEarlier(entry, earlier, io) {
    try {
        await io.stopEntry(entry);
        io.writeLaunch(earlier);
        io.startEntry(earlier);
        io.logError('The earlier server (' + earlier.label + ') is written back into ' + launch.LAUNCH_FILE + ' and started again; nothing else was changed.');
    } catch (error) {
        io.logError('ERROR: the earlier server could not be put back: ' + error.message);
    }
}
/** The server answering after loading the model, and a vector of a text and of a picture from it; 0, or 1 with why. */
async function checkStarted(model, base, io) {
    io.log('Waiting for llama-server to load the model (up to ' + Math.round(io.waitMs / 60000) + ' minutes) ...');
    const healthy = async () => { try { return (await io.fetchImpl(base + '/health', { signal: AbortSignal.timeout(5000) })).ok; } catch { return false; } };
    if (!(await waitUntil(healthy, { timeoutMs: io.waitMs, intervalMs: 2000, ...(io.sleep ? { sleep: io.sleep } : {}) }))) {
        io.logError('ERROR: llama-server does not answer at ' + base + '. Run it by hand to see why: start-all, or the command in ' + path.join(io.localDir, launch.LAUNCH_FILE) + '.');
        return 1;
    }
    try {
        const result = await checkServer(base, model, io.fetchImpl);
        io.log('Works: ' + model.label + ' at ' + base + '/v1 (' + result.dimensions + ' dimensions for a text and a picture, ' + result.ms + ' ms).');
        return 0;
    } catch (error) {
        io.logError('ERROR: The check of ' + base + '/v1/embeddings failed: ' + error.message);
        return 1;
    }
}

async function main(argv, deps = {}) {
    const io = ioOf(deps);
    let options;
    try { options = parseArgs(argv); } catch (error) { io.logError('ERROR: ' + error.message); return 2; }
    const model = MODELS[options.size];
    io.log('Setting up ' + model.label + ' (Embedding of pictures and words; a download of ' + model.download + ', ' + model.memory + ') on llama.cpp\'s llama-server.');
    for (const license of licensesOf(options.size)) io.log('  - ' + license.name + ': ' + license.terms + '  ' + license.url);
    let entry, earlier = null;
    try {
        const program = await serverProgram(io);
        const files = await placedFiles(model, io);
        entry = launchEntry(model, program, files, io.port, io.localDir);
        earlier = earlierEntry(io);
        await startServer(entry, earlier, io);
    } catch (error) {
        io.logError('ERROR: ' + error.message);
        if (entry && earlier) await restoreEarlier(entry, earlier, io);
        return 1;
    }
    const code = await checkStarted(model, 'http://127.0.0.1:' + io.port, io);
    if (code === 0) io.log('start-all starts it from now on, stop-all stops it (' + launch.LAUNCH_FILE + ' "' + LAUNCH_KEY + '").');
    else if (earlier) await restoreEarlier(entry, earlier, io);
    return code;
}

/** The bytes the model's files take (both), for the window's check of the disk (disk-space.js). */
function modelBytes(size) { return Math.round(Number(String(MODELS[size].download).replace(/ GB$/u, '')) * 1e9); }
/** Where a size's model file is once set up (the window's check of the disk counts nothing for one already here). */
function modelPath(size, localDir = LOCAL_DIR) { return path.join(localDir, SERVER_FOLDER, 'models', MODELS[size].files.model.saveAs); }

module.exports = { LOCAL_DIR, SERVER_FOLDER, LAUNCH_KEY, DEFAULT_PORT, IMAGE_MAX_TOKENS, CONTEXT_TOKENS, MODELS, SIZES, DEFAULT_SIZE, licensesOf, parseArgs, underLocal, serverArgs, launchEntry, checkServer, modelBytes, modelPath, main };

if (require.main === module) {
    main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => {
        console.error('ERROR: ' + (error && error.message ? error.message : String(error)));
        process.exitCode = 1;
    });
}
