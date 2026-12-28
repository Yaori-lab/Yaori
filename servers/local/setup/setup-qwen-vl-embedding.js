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
// T316 (set up on another PC, Yaori's [Check the connection] there found the Embedding of words and BGE-M3 but not this one: it
// listened on 127.0.0.1 only): with --lan it listens on every address, the firewall opened to the LAN only and the server asked at
// the LAN address, as the decision model's (llama-server-setup.js openedToLan). It has no password: said before.
// Its arguments (ui-backend.js): [2b | 8b] [--lan] --yes. Plain JavaScript, English console text only.
const path = require('node:path');
const { consoleLines, embeddingVector, lanTarget, runQuiet } = require('./local-server-setup.js');
const llamaCpp = require('./llama-cpp-release.js');
const catalog = require('./model-catalog.js');
const launch = require('./local-launch.js');
const llamaServer = require('./llama-server-setup.js'); // T73 (R13): what the llama-server setups do alike
const { underLocal } = llamaServer;

const LOCAL_DIR = path.resolve(__dirname, '..');
/** The server's folder under servers/local (its models, its log, its pids) and its key in launch.json. */
const SERVER_FOLDER = 'vl-embedding';
const LAUNCH_KEY = 'vl-embedding';
/** Its rule of the Windows firewall with --lan (the LAN only, this port, llama-server). */
const FIREWALL_RULE = 'YaoriVlEmbedding';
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
/** T309: the GPU memory a size takes, as the setup says it and as the placement counts it (gpu-placement.js). */
function memoryOf(gb) { return { memory: 'about ' + gb + ' GB of GPU memory', needMiB: gb * 1024 }; }
const MODELS = Object.freeze({
    '2b': Object.freeze({ id: 'qwen3-vl-embedding-2b', label: 'Qwen3-VL-Embedding 2B', dimensions: 2048, download: '2.7 GB', files: modelFiles('2B'), ...memoryOf(4) }),
    '8b': Object.freeze({ id: 'qwen3-vl-embedding-8b', label: 'Qwen3-VL-Embedding 8B', dimensions: 4096, download: '9.2 GB', files: modelFiles('8B'), ...memoryOf(12) }),
});
const SIZES = Object.keys(MODELS);
const DEFAULT_SIZE = '2b';
/** What the setup says with an earlier server put back (llama-server-setup.js restoreEarlier): its files are the earlier size's. */
const NOTHING_ELSE = '; nothing else was changed';
/** What a size installs, under which license (the window asks for them before anything is installed: ui-backend.js vlEmbeddingStep). */
function licensesOf(size) {
    const model = MODELS[size];
    return [
        llamaCpp.licenseOf('llama-server runs ' + model.label),
        { name: model.label + ' (Qwen, Alibaba Cloud; GGUF by mradermacher: ' + catalog.HF + '/' + model.files.model.repo + ')', terms: 'Apache License 2.0', url: catalog.HF + '/Qwen/' + model.label.replace(/ /gu, '-') },
    ];
}
/** A picture of 64 x 64 pixels of one colour (PNG), for the check. */
const CHECK_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR42u3PQQkAAAgEsIttHOMYywi+hcEKLNXzWgQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQELguaqwHDpKr5RgAAAABJRU5ErkJggg==';

/** The size, --lan and --yes (T304: and the window's llama.cpp build, llama-server-setup.js takeLlamaChoice); an unknown argument is an error. */
function parseArgs(argv) {
    const { llama, gpus, rest } = llamaServer.takeLlamaChoice(argv);
    const options = { size: null, lan: false, yes: false, llama, llamaGpus: gpus /* T309 */ };
    for (const arg of rest) {
        const size = String(arg).toLowerCase();
        if (arg === '-y' || arg === '--yes' || arg === '/y') options.yes = true;
        else if (arg === '--lan') options.lan = true;
        else if (SIZES.includes(size)) {
            if (options.size && options.size !== size) throw new Error('Give only one size: ' + SIZES.join(', '));
            options.size = size;
        } else throw new Error('Unknown argument: ' + arg + ' (sizes: ' + SIZES.join(', ') + ')');
    }
    return { ...options, size: options.size || DEFAULT_SIZE };
}

/** llama-server's start: the model and its vision part, Embedding only (the last token's vector, as the model is made), every layer on the GPU, at `bind` (this PC only, or the LAN: lanTarget). */
function serverArgs(model, files, port, bind) {
    return ['-m', files.model, '--mmproj', files.mmproj, '--embeddings', '--pooling', 'last', '--alias', model.id, '--host', bind, '--port', String(port),
        '-ngl', '999', '-c', String(CONTEXT_TOKENS), '-b', String(CONTEXT_TOKENS), '-ub', String(CONTEXT_TOKENS), '-np', '1', '--image-max-tokens', String(IMAGE_MAX_TOKENS)];
}
/** The launch.json entry: start-all starts llama-server with these files, asks /health (it answers once the model is loaded), stop-all ends it. */
function launchEntry(model, program, files, port, bind, localDir = LOCAL_DIR) {
    const at = (file) => underLocal(file, localDir);
    return {
        label: 'Picture Embedding server (' + model.label + ', llama-server)', dir: SERVER_FOLDER,
        start: [{ command: at(program), args: serverArgs(model, { model: at(files.model), mmproj: at(files.mmproj) }, port, bind), env: {} }],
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
    const { log, logError } = consoleLines(deps);
    const platform = deps.platform || process.platform;
    return {
        localDir, log, logError,
        platform, arch: deps.arch || process.arch,
        port: deps.port || DEFAULT_PORT, ...llamaServer.lanTools(deps),
        ...llamaServer.serverTools(deps, { localDir, launchKey: LAUNCH_KEY, logError, quiet: deps.quiet || runQuiet, platform }),
    };
}
/** The model and its vision part in servers/local/vl-embedding/models (a file already whole is kept): their paths. */
async function placedFiles(model, io) {
    return llamaServer.placeModel(model.files, path.join(io.localDir, SERVER_FOLDER, 'models'), io);
}
/** The server answering after loading the model, and a vector of a text and of a picture from it; 0, or 1 with why. */
async function checkStarted(model, base, io) {
    if (!(await llamaServer.serverAnswers(base, 'load the model', io))) return 1;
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
    io.llama = options.llama; // T304
    io.llamaGpus = options.llamaGpus; // T309: the GPUs placed for it
    const model = MODELS[options.size];
    const target = lanTarget(options.lan, io.interfaces, 'the picture Embedding server', io.logError); // --lan (R13: local-server-setup.js)
    if (!target) return 1;
    io.log('Setting up ' + model.label + ' (Embedding of pictures and words; a download of ' + model.download + ', ' + model.memory + ') on llama.cpp\'s llama-server.');
    llamaServer.lanSaid(target, io);
    for (const license of licensesOf(options.size)) io.log('  - ' + license.name + ': ' + license.terms + '  ' + license.url);
    const prepare = async (program) => ({ entry: launchEntry(model, program, await placedFiles(model, io), io.port, target.bind, io.localDir), files: [] });
    const check = llamaServer.checkedOnLan(() => checkStarted(model, 'http://127.0.0.1:' + io.port, io), target, FIREWALL_RULE, io);
    const { started, code } = await llamaServer.workingServer(prepare, check, NOTHING_ELSE, io); // T304
    if (!started) return 1;
    await llamaServer.settled(started, code === 0, NOTHING_ELSE, io);
    if (code === 0) io.log('start-all starts it from now on, stop-all stops it (' + launch.LAUNCH_FILE + ' "' + LAUNCH_KEY + '").');
    return code;
}

/** Where a size's model file is once set up (the window's check of the disk counts nothing for one already here). */
function modelPath(size, localDir = LOCAL_DIR) { return path.join(localDir, SERVER_FOLDER, 'models', MODELS[size].files.model.saveAs); }

module.exports = { LOCAL_DIR, SERVER_FOLDER, LAUNCH_KEY, FIREWALL_RULE, DEFAULT_PORT, IMAGE_MAX_TOKENS, CONTEXT_TOKENS, MODELS, SIZES, DEFAULT_SIZE, licensesOf, parseArgs, underLocal, serverArgs, launchEntry, checkServer, modelPath, main };

if (require.main === module) {
    main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => {
        console.error('ERROR: ' + (error && error.message ? error.message : String(error)));
        process.exitCode = 1;
    });
}
