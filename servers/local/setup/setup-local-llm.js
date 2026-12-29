'use strict';
// v0.8.15.152 (the speech model on a local LLM too): sets up a local
// LLM a Character can talk with (the AI model "Qwen3.5 35B-A3B (local)" or "Qwen3.5 27B (local)" of models.json, provider
// "local"). The flow is setup-qwen-embedding's (setup-qwen-embedding.js main with this profile): it installs Ollama when it
// is missing, keeps the context length Ollama gives a model (OLLAMA_CONTEXT_LENGTH; Ollama's own default is too short for
// a Character's prompt), downloads the model, checks POST {URL}/v1/chat/completions the way a Character sends it, and with
// --lan lets the other PCs of the LAN use it; --keep-loaded keeps the model in memory. It changes nothing of Yaori:
// the URL is entered on the screen ([Detailed settings] of the AI model). Run by Yaori's window "Add local AI models"
// (ui-backend.js; until 0.8.19.206 also by the commands of servers/local/command-line). Plain JavaScript, English console text only.
// v0.8.15.153 (the speech and Aux models on two GPUs apart, on a PC that may have Ollama's installer at hand): --dual-gpu runs two Ollama servers, each on one GPU of its own
// (CUDA_VISIBLE_DEVICES): the speech model's on port 11434, the Aux model's on 11435; --installer installs Ollama with the
// installer of this PC.
// v0.8.16.1 (the product is portable; no %LOCALAPPDATA%, no autostart): the balancer runs from servers/local/setup,
// its settings and log are in servers/local/llm-balancer, and the Launcher starts and stops the GPUs' servers and the
// balancer (servers/local/launch.json, local-launch.js). Nothing of them starts at sign-in or with the PC.
// T73: on one GPU a shipped model runs on llama.cpp's llama-server, not Ollama (speech-llm-server.js; --keep-loaded and --installer
// are Ollama's and change nothing there: llama-server keeps the model loaded until another one is asked for). --multi-gpu, and the
// candidates of the list (setup-catalog-llm.js with PROFILE), are Ollama's as before.
const fs = require('node:fs');
const path = require('node:path');
const qwen = require('./setup-qwen-embedding.js');
const ollamaPull = require('./ollama-pull.js'); // T307
const { OLLAMA_PORT, lanTarget, firewallPlan, firewallOpened, launchTools, consoleLines, writeWithFolder, stepRun, stepError, runQuiet, runCapture, runShown, delay, waitUntil, ask } = require('./local-server-setup.js');
const gpuDetect = require('./gpu-detect.js');
const llmCatalog = require('./llm-catalog.js'); // v0.8.19.199: the candidates of --candidates // v0.8.19.195: every maker's GPUs
const ollamaGpus = require('./ollama-gpus.js'); // v0.8.19.195: the GPUs Ollama can use, and with which library
const launch = require('./local-launch.js'); // v0.8.16.1
const place = require('./ollama-place.js'); // v0.8.19.168: Ollama's models inside the product
const speechServer = require('./speech-llm-server.js'); // T73: one GPU of this PC: llama.cpp's llama-server

// T73: `gguf`, the files llama-server runs on one GPU (speech-llm-server.js), `download` (theirs: the model and its vision part),
// `license` and `tag` (the name the Characters ask for, models.json's apiModel, on llama-server and Ollama alike) are the shipped
// row's of the candidates' list (R13: llm-catalog.js shippedOf, the one place; the window's list shows the same).
const shipped = (size, own) => {
    const entry = llmCatalog.shippedOf(size);
    return Object.freeze({ tag: entry.install.tag, ...own, download: llmCatalog.downloadOf(entry), license: entry.license, gguf: Object.freeze({ ...entry.install.gguf }) });
};
const MODELS = Object.freeze({
    '35b-a3b': shipped('35b-a3b', { label: 'Qwen3.5 35B-A3B (local)', memory: 'about 24 GB of GPU memory' }),
    '27b': shipped('27b', { label: 'Qwen3.5 27B (local)', memory: 'about 20 GB of GPU memory; slower than 35b-a3b, with more room for the context' }),
    // v0.8.17.6 (Gemma 4 12B is not clever enough; Qwen3.5 on GPUs of 11 GB): Qwen3.5 9B for a GPU of 10-12 GB, the
    // default of --multi-gpu (one copy on every GPU); its Aux entry is "Qwen3.5 9B (local, aux)" of models.json.
    '9b': shipped('9b', { label: 'Qwen3.5 9B (local)', auxLabel: 'Qwen3.5 9B (local, aux)', memory: 'about 9 GB of GPU memory with the context (a GPU of 10-12 GB)' }),
    // v0.8.15.153: for a GPU of 11-12 GB; with --multi-gpu (v0.8.15.160) on every GPU.
    'gemma4-12b': shipped('gemma4-12b', { label: 'Gemma 4 12B (local)', auxLabel: 'Gemma 4 12B (local, aux)', memory: 'about 9 GB of GPU memory with the context (a GPU of 10-12 GB)' }),
});
const SIZES = Object.keys(MODELS);
const DEFAULT_SIZE = '35b-a3b';
const DEFAULT_CONTEXT = 32768;

/** POST {base}/v1/chat/completions as a Character sends it (thinking off); the time, or an Error. */
async function checkChat(base, model, fetchImpl = fetch) {
    const started = Date.now();
    const response = await require('./long-fetch.js').withoutNodeLimits(fetchImpl)(base + '/v1/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Answer with one word: OK' }], max_tokens: 64, stream: false, reasoning_effort: 'none', chat_template_kwargs: { enable_thinking: false } }),
        // The first answer loads the model into memory (22 GB can take minutes).
        signal: AbortSignal.timeout(900000),
    });
    const text = await response.text();
    if (!response.ok) throw new Error('HTTP ' + response.status + ': ' + text.slice(0, 300));
    let body;
    try { body = JSON.parse(text); } catch { throw new Error('the answer is not JSON: ' + text.slice(0, 300)); }
    const content = body && Array.isArray(body.choices) && body.choices[0] && body.choices[0].message && body.choices[0].message.content;
    const answer = typeof content === 'string' ? content.replace(/<think>[\s\S]*?<\/think>/gu, '').trim() : '';
    if (!answer) throw new Error('the answer has no text: ' + text.slice(0, 300));
    return { ms: Date.now() - started, answer: answer.slice(0, 40) };
}

/** What to do on the screen with the server's URL. */
function screenSteps(model, base) {
    return [
        'To use it in Yaori (Akane Chat or Heaven\'s Door):',
        '  1. Choose the AI model "' + model.label + '" (it shows "URL not set" until step 2): in a Character\'s "Edit",',
        '     or as the default AI model in Akane Chat\'s settings (new Characters and "Set for all Characters" get it).',
        '  2. Open "Details" beside it and enter the server URL ' + base + '/v1.',
        '     For Web search, enter the SearXNG URL too (setup-searxng installs SearXNG and shows its URL),',
        '     or, with nothing to install, a Brave Search API key in the menu\'s API keys ("Brave Search (Web search)").',
        '  3. Save. The Character uses it from its next start.',
    ];
}

const PROFILE = Object.freeze({
    what: 'Qwen3.5',
    title: 'local LLM setup for the Characters\' speech (Ollama, Qwen3.5)',
    models: MODELS,
    sizes: SIZES,
    defaultSize: DEFAULT_SIZE,
    context: true,
    defaultContext: DEFAULT_CONTEXT,
    checkPath: '/v1/chat/completions',
    sizeOf: (arg) => String(arg).toLowerCase().replace(/^qwen3\.5:/u, '').replace(/^gemma4:12b$/u, 'gemma4-12b'),
    choiceText: (model) => model.download + ' download, ' + model.memory,
    check: checkChat,
    describe: (result) => 'answered in ' + result.ms + ' ms',
    resultNotes: () => [],
    screenSteps,
    settings: (options) => ({ OLLAMA_CONTEXT_LENGTH: String(options.context), ...(options.keepLoaded ? { OLLAMA_KEEP_ALIVE: '-1' } : {}) }),
});

// v0.8.15.160 (with the same model on several GPUs, each request goes to a free GPU instead of a fixed one, balanced on the LLM's side;
// it replaces --dual-gpu of v0.8.15.153, which put the speech model on one GPU and the Aux model on the other): --multi-gpu
// runs one Ollama server per GPU (on this PC only, ports 11441 and on; v0.8.19.195: kept to its GPU by the setting of the library Ollama uses it with,
// CUDA, ROCm or Vulkan: ollama-gpus.js deviceEnv; until 0.8.19.194 CUDA_VISIBLE_DEVICES, NVIDIA's only), each with the same model,
// and the balancer llm-balancer.js in front of them on port 11434: the Characters' speech and Aux models both use its one
// URL, and it gives each request to a free GPU (the speech first, the rounds of one answer on one GPU; llm-balancer.js).
const BALANCER_PORT = OLLAMA_PORT; // the balancer takes Ollama's port (local-server-setup.js)
const FIRST_GPU_PORT = 11441;
const MULTI_DEFAULT_SIZE = '9b'; // v0.8.17.6 (was gemma4-12b)
/** v0.8.16.1: the balancer's folder under servers/local, and the entry (the GPUs' servers and the balancer) in launch.json. */
const BALANCER_FOLDER = 'llm-balancer';
const LAUNCH_KEY = 'llm';
const LOCAL_DIR = path.resolve(__dirname, '..');
const MULTI_FIREWALL_RULE = 'OllamaYaori';

/** --multi-gpu and --gpus a,b,… taken out of the command line; the rest goes to the common arguments. */
function splitMultiArgs(argv) {
    const multi = { on: false, gpus: null };
    const rest = [];
    for (let index = 0; index < argv.length; index++) {
        const arg = argv[index];
        if (arg === '--multi-gpu' || arg === '/multi-gpu') multi.on = true;
        else if (arg === '--gpus' || arg === '/gpus') {
            if (index + 1 >= argv.length || /^-/u.test(argv[index + 1])) throw new Error('--gpus needs a value, for example 0,1');
            const gpus = argv[++index].split(',').map((value) => Number(value.trim()));
            if (gpus.length < 2 || !gpus.every((value) => Number.isInteger(value) && value >= 0 && value < 64) || new Set(gpus).size !== gpus.length) throw new Error('--gpus needs two or more different GPU numbers, for example 0,1');
            multi.gpus = gpus;
        } else rest.push(arg);
    }
    return { multi, rest };
}

/**
 * v0.8.19.199 (the balancer could be chosen only for one shipped model): `--candidates a,b` with --multi-gpu: the candidates of
 * the list (llm-catalog.json ids) every GPU's server gets instead of one shipped model of --size.
 */
function takeCandidates(argv) {
    const at = argv.findIndex((arg) => arg === '--candidates' || arg === '/candidates');
    if (at < 0) return { candidates: null, rest: argv };
    if (!argv.some((arg) => arg === '--multi-gpu' || arg === '/multi-gpu')) throw new Error('--candidates goes with --multi-gpu');
    const value = argv[at + 1];
    if (!value || /^-/u.test(value)) throw new Error('--candidates needs the candidates\' ids, for example builtin-gemma4-12b,kumru-q4-k-m');
    const candidates = [...new Set(value.split(',').map((id) => id.trim().toLowerCase()).filter(Boolean))];
    return { candidates, rest: [...argv.slice(0, at), ...argv.slice(at + 2)] };
}

function parseArgs(argv) {
    const { llama, gpus: llamaGpus, rest: chosen } = require('./llama-server-setup.js').takeLlamaChoice(argv); // T304: the window's llama.cpp build (one GPU's llama-server only); T309: its GPUs placed
    const { candidates, rest: given } = takeCandidates(chosen); // v0.8.19.199
    const { multi, rest } = splitMultiArgs(given);
    const options = qwen.parseArgs(rest, PROFILE);
    if (multi.on) Object.assign(options, { multiGpu: true, gpus: multi.gpus, candidates });
    else if (multi.gpus) throw new Error('--gpus goes with --multi-gpu');
    if (llama && multi.on) throw new Error('--llama-build goes with one GPU\'s llama-server, not --multi-gpu');
    if (llama) options.llama = llama;
    if (llamaGpus) { if (multi.on) throw new Error('--llama-gpus goes with one GPU\'s llama-server, not --multi-gpu'); options.llamaGpus = llamaGpus; }
    return options;
}

/**
 * v0.8.19.195 (gpuList until 0.8.19.194: the NVIDIA GPUs nvidia-smi listed): this PC's GPUs, of every maker: [{ index, vendor,
 * name, memoryMiB, pci }] (gpu-detect.js). `deps` for the tests: `gpus` (the list itself), or platform, arch, readFile, readdir.
 */
function thisPcGpus(capture, deps) {
    return thisPcGpuReport(capture, deps).gpus;
}
/** v0.8.19.196: thisPcGpus with how they were found and why none was ({ gpus, how, problem }; gpu-detect.js detectGpus). */
function thisPcGpuReport(capture, deps) {
    const given = deps && deps.gpus;
    return Array.isArray(given) ? { gpus: given, how: 'given', problem: null } : gpuDetect.detectGpus({ ...deps, capture: capture || runCapture });
}
/** The memory each NVIDIA GPU uses now (MiB), by its nvidia-smi number; {} when nvidia-smi is not there (no NVIDIA driver). */
function gpuMemoryUsed(capture = runCapture) {
    const text = capture('nvidia-smi', ['--query-gpu=index,memory.used', '--format=csv,noheader,nounits']);
    const used = {};
    for (const line of String(text || '').split(/\r?\n/u)) {
        const [index, value] = line.split(',').map((part) => part.trim());
        if (/^\d+$/u.test(index || '') && Number.isFinite(Number(value))) used[Number(index)] = Number(value);
    }
    return used;
}

/**
 * Each GPU's server: its port, and its environment (on this PC only; one request at a time; the settings kept). v0.8.19.195:
 * `gpus` are the window's GPU numbers; the setting that keeps a server to its GPU is added once Ollama has named its GPUs
 * (placeOnDevices).
 */
function gpuServers(gpus, settings) {
    return gpus.map((gpu, index) => {
        const port = FIRST_GPU_PORT + index;
        // v0.8.19.168: OLLAMA_MODELS, the product's servers/local/ollama/models (until 0.8.19.167 the user's folder on the system drive)
        return { gpu, port, url: 'http://127.0.0.1:' + port, env: { ...settings, OLLAMA_HOST: '127.0.0.1:' + port, OLLAMA_NUM_PARALLEL: '1', OLLAMA_MODELS: place.LAUNCH_MODELS } };
    });
}
/**
 * v0.8.19.199: the models every GPU's server gets: the candidates of --candidates (a shipped one as its size's model), else the
 * shipped model of --size. [{ label, download, tag (null: found when it is installed), entry (a candidate of the list, or null) }];
 * null when a candidate is not one Ollama can install from this PC.
 */
function multiModels(options) {
    if (!options.candidates) { const model = MODELS[options.size || MULTI_DEFAULT_SIZE]; return [{ label: model.tag, download: model.download, tag: model.tag, entry: null, screen: model }]; }
    const entries = options.candidates.map((id) => llmCatalog.entryOf(id));
    if (!entries.length || !entries.every((entry) => entry && llmCatalog.installable(entry))) return null;
    return entries.map((entry) => (entry.install.builtin ? multiModels({ size: entry.install.builtin })[0] : { label: entry.name, download: llmCatalog.downloadOf(entry), tag: null, entry, screen: null }));
}
/** v0.8.19.199: one model into the servers' shared folder through the first GPU's server: pulled, or a candidate in several files joined and created. Its tag, or null (said). */
async function installModel(model, server, { ollama, env, deps, log, logError, sleep, platform }) {
    let ready = { tag: model.tag };
    if (model.entry) {
        try { ready = await require('./setup-catalog-llm.js').readyOf(model.entry, deps, log); } catch (error) { logError('ERROR: ' + error.message + ' Its page: ' + llmCatalog.ollamaPageOf(model.entry)); return null; }
    }
    const tag = ready.tag || llmCatalog.installTag(model.entry);
    log('Downloading ' + model.label + ' (' + tag + ') ...');
    const args = ready.modelfile ? ['create', tag, '-f', ready.modelfile] : ['pull', tag];
    const pulled = await ollamaPull.pullShown(ollama, args, { env: { ...env, OLLAMA_HOST: server.env.OLLAMA_HOST }, log, run: ollamaPull.pullRunner(deps), sleep, blobs: qwen.blobsOf({ fetchImpl: deps.fetch, downloadModel: deps.downloadModel }, model), pulledIn: ollamaPull.recordFolder(deps, LOCAL_DIR) }); // A736-02: its folder named by the tag the disk check counts (blobsOf) // T307: through Yaori's downloads
    if (!pulled.ok) {
        for (const line of ollamaPull.failureLines(tag, pulled, qwen.updateHint(platform))) logError(line);
        return null;
    }
    if (ready.joined) require('./setup-catalog-llm.js').removeJoined(ready, deps.fsImpl || fs, log);
    return tag;
}
/** v0.8.19.199: every model installed once and checked on every GPU's server; their tags, or null (said). */
async function installOnServers(models, servers, context) {
    const tags = [];
    for (const model of models) {
        const tag = await installModel(model, servers[0], context);
        if (!tag) return null;
        tags.push(tag);
    }
    context.log('');
    for (const tag of tags) for (const server of servers) {
        context.log('Checking the server of GPU ' + server.gpu + ' ' + server.url + '/v1/chat/completions with ' + tag + ' (the first answer loads the model on its GPU) ...');
        try {
            const result = await checkChat(server.url, tag, context.fetchImpl);
            context.log('Works: ' + tag + ' on GPU ' + server.gpu + ' (answered in ' + result.ms + ' ms)');
        } catch (error) {
            context.logError('ERROR: The check of the server of GPU ' + server.gpu + ' with ' + tag + ' failed: ' + error.message);
            return null;
        }
    }
    return tags;
}
/** v0.8.19.195: the GPUs chosen that Ollama does not use, as "GPU n (name)". */
function unusedGpus(chosen, devices) { return chosen.filter((gpu, index) => !devices[index]).map((gpu) => 'GPU ' + gpu.index + ' (' + gpu.name + ')'); }
/** v0.8.19.195: a NVIDIA GPU's number for nvidia-smi (its place among this PC's NVIDIA GPUs, in PCI order), else null: the balancer reads its use. */
function meterOf(gpu, gpus, device) {
    return device.library === 'cuda' ? gpus.filter((item) => item.vendor === 'nvidia').indexOf(gpu) : null;
}
/**
 * v0.8.19.195 (the second step of the GPUs' detection): Ollama is asked which GPUs it uses (ollama-gpus.js); each server
 * chosen is kept to its GPU with that library's setting. All of them must be GPUs Ollama uses, with one library (a ROCm
 * server takes CUDA_VISIBLE_DEVICES as its own, so CUDA and ROCm cannot be kept apart on one PC). False when it cannot be done
 * (said in the log).
 */
async function placeOnDevices(servers, chosen, gpus, { ollama, platform, env, log, logError, spawn }) {
    log('Asking Ollama which GPUs it uses ...');
    const found = await ollamaGpus.ollamaGpus(ollama, { env, ...(spawn ? { spawn } : {}) });
    for (const line of found.lines) log('  ' + line.replace(/^.*?msg="?inference compute"?\s*/u, ''));
    const devices = chosen.map((gpu) => ollamaGpus.deviceFor(gpu, gpus, found.devices));
    const unused = unusedGpus(chosen, devices);
    if (found.error || unused.length) {
        logError('ERROR: Ollama does not use ' + (unused.join(', ') || 'these GPUs') + (found.error ? ': ' + found.error : '') + '. Ollama uses NVIDIA GPUs with CUDA, AMD GPUs with ROCm or Vulkan, and Intel and other GPUs with Vulkan: install the GPU\'s current driver, or choose other GPUs.');
        return false;
    }
    const libraries = [...new Set(devices.map((device) => device.library))];
    if (libraries.length > 1) { logError('ERROR: Ollama uses these GPUs with different libraries (' + libraries.map(ollamaGpus.libraryName).join(', ') + '): choose GPUs it uses with one of them.'); return false; }
    servers.forEach((server, index) => {
        Object.assign(server.env, ollamaGpus.deviceEnv(devices[index], platform));
        server.utilization = meterOf(chosen[index], gpus, devices[index]);
        log('  GPU ' + server.gpu + ' (' + chosen[index].name + '): ' + ollamaGpus.libraryName(devices[index].library) + ' ' + ollamaGpus.idFor(devices[index], false));
    });
    return true;
}
/** v0.8.19.195: each NVIDIA GPU's memory in use after the check (nvidia-smi; other GPUs are not read), with a note when a server seems not to be on it. */
function logGpuMemory(chosen, servers, capture, log) {
    const used = gpuMemoryUsed(capture);
    servers.forEach((server, index) => {
        const gpu = chosen[index];
        const value = server.utilization === null || server.utilization === undefined ? undefined : used[server.utilization];
        if (value === undefined) return;
        log('GPU ' + gpu.index + ' (' + gpu.name + '): ' + value + ' MiB of ' + gpu.memoryMiB + ' MiB in use');
        if (value < 1024) log('Note: GPU ' + gpu.index + ' uses almost no memory: its server may not be on it.');
    });
}

/** v0.8.16.1: the balancer's own folder, servers/local/llm-balancer (its settings and log); the program runs from servers/local/setup. */
function balancerDir(localDir = LOCAL_DIR) { return path.join(localDir, BALANCER_FOLDER); }
function balancerFiles(localDir = LOCAL_DIR) {
    const dir = balancerDir(localDir);
    return { dir, script: path.join(localDir, 'setup', 'llm-balancer.js'), config: path.join(dir, 'config.json'), log: path.join(dir, 'balancer.log') };
}
// v0.8.15.168: the Characters' speech (high) must not wait for background work: a high request stops a medium
// or low one that has not begun to answer and takes its GPU ("preempt"; llm-balancer.js).
// v0.8.19.195: `utilization`, a NVIDIA GPU's nvidia-smi number (null: its use is not read; the balancer counts its own requests)
function balancerConfig(servers, bind) {
    return JSON.stringify({ listen: { host: bind, port: BALANCER_PORT }, preempt: true, backends: servers.map((server) => ({ url: server.url, gpu: server.gpu, utilization: server.utilization })) }, null, 2) + '\n';
}

/**
 * The launch.json entry: start-all starts one Ollama server per GPU (the installed Ollama, its path is this PC's) and the
 * balancer, asks the balancer whether they run, and stop-all stops the balancer and ends the servers it started.
 */
function launchEntry(ollama, servers) {
    return {
        label: 'Local LLM (Ollama on GPUs ' + servers.map((server) => server.gpu).join(', ') + ' and the balancer)', dir: BALANCER_FOLDER,
        start: [
            ...servers.map((server) => ({ command: ollama, args: ['serve'], env: { ...server.env } })),
            { command: '${node}', args: ['${local}/setup/llm-balancer.js', '--config', '${local}/' + BALANCER_FOLDER + '/config.json', '--log', '${local}/' + BALANCER_FOLDER + '/balancer.log'], env: {} },
        ],
        health: 'http://127.0.0.1:' + BALANCER_PORT + '/yaori-balancer/status',
        stop: { kind: 'http', url: 'http://127.0.0.1:' + BALANCER_PORT + '/yaori-balancer/stop' },
    };
}

/**
 * What --multi-gpu does here (nothing of it is run here): the balancer's settings are written in its folder; the balancer of
 * an earlier setup is asked to stop (it holds port 11434); Windows stops Ollama and keeps its app from starting at sign-in
 * (its shortcut in the Startup folder is renamed to .disabled: it would take port 11434); Linux turns Ollama's own service
 * off; then the launch.json entry is written and the servers and the
 * balancer are started as start-all starts them. Each step is { text, command, args, mayFail?, quiet? }, { rename: { from, to } },
 * { write: { path, content } }, { stopBalancer }, { launch: entry } or { start: entry }.
 */
function multiPlan({ platform, env = process.env, ollama, servers, files, bind, exists = fs.existsSync, localDir }) {
    const steps = [];
    steps.push({ text: 'write the balancer\'s settings ' + files.config + ' (port ' + BALANCER_PORT + ' on ' + bind + '; GPUs ' + servers.map((server) => server.gpu).join(', ') + ')', write: { path: files.config, content: balancerConfig(servers, bind) } });
    const entry = launchEntry(ollama, servers);
    if (platform === 'win32') {
        steps.push({ text: 'stop Ollama', command: 'taskkill', args: ['/F', '/IM', 'ollama app.exe', '/IM', 'ollama.exe'], mayFail: true, quiet: true });
        steps.push({ text: 'stop an earlier balancer', stopBalancer: true });
        const link = launch.ollamaStartupLink(env); // v0.8.22.93 (R13: start-all renames it too, when an update of Ollama put it back)
        if (exists(link)) steps.push({ text: 'keep the Ollama app from starting at sign-in: rename ' + link + ' to ' + launch.OLLAMA_STARTUP_LINK + '.disabled', rename: { from: link, to: link + '.disabled' } });
    } else {
        steps.push({ text: 'turn off Ollama\'s own service (it would take port ' + BALANCER_PORT + ')', command: 'sudo', args: ['systemctl', 'disable', '--now', 'ollama'], mayFail: true });
        steps.push({ text: 'stop an earlier balancer', stopBalancer: true });
    }
    steps.push(...moveModelsSteps(env, platform, exists, localDir));
    steps.push({ text: 'have start-all start them and stop-all stop them: ' + launch.LAUNCH_FILE + ' "' + LAUNCH_KEY + '"', launch: entry });
    steps.push({ text: 'start the servers (' + servers.map((server) => server.env.OLLAMA_HOST).join(', ') + ') and the balancer (' + bind + ':' + BALANCER_PORT + ')', start: entry });
    return steps;
}

/** v0.8.19.199: what to do in Yaori for each model installed: a shipped model's steps, a candidate's one line. */
function multiDoneLines(models, tags, base) {
    return models.flatMap((model, index) => (model.screen ? multiScreenSteps(model.screen, base) : [
        'To use ' + model.label + ' in Yaori: press the check of this PC in the window (or add the AI model "' + tags[index] + '" with the server URL ' + base + '/v1).',
    ]));
}
function multiScreenSteps(model, base) {
    // T208 (the review of 0.9.86.3): the window's setup registers the balancer's URL for the AI model and its Aux model when it ends
    // (local-servers.js setHere, Akane Chat's remoteLocalLlm), and the steps say so.
    return [
        'To use them in Yaori (Akane Chat or Heaven\'s Door):',
        '  1. Set up from Yaori\'s window, the server URL ' + base + '/v1 is registered for the AI model "' + model.label + '" and its Aux model "' + model.auxLabel + '" when the setup ends.',
        '     From another PC: choose "Local server / other PC" in the window, enter this PC\'s address and press "Check connection".',
        '  2. Choose the AI model "' + model.label + '" (in a Character\'s "Edit", or as the default AI model in Akane Chat\'s settings) and save.',
        '     For Web search, SearXNG set up together with it is registered in its "Details" too (setup-searxng installs SearXNG),',
        '     or, with nothing to install, a Brave Search API key in the menu\'s API keys ("Brave Search (Web search)").',
        '  3. The Character uses it from its next start; the balancer gives each request to a free GPU.',
    ];
}

/** v0.8.19.168: with Ollama stopped, the models it kept in the user's folder move into the product (its servers use them there). */
function moveModelsSteps(env, platform, exists, localDir) {
    const home = place.homeModelsDir(env, platform);
    const to = place.ollamaModelsDir(localDir || LOCAL_DIR);
    return home && exists(home) ? [{ text: 'move the models Ollama kept in ' + home + ' into ' + to + ' (an unfinished download is deleted)', moveModels: { from: home, to } }] : [];
}
/** v0.8.19.168: one step of multiPlan done (until 0.8.19.167 in multiMain); null when it went through, else the exit code (said). */
async function multiStep(step, io) {
    io.log('  - ' + step.text);
    if (step.launch) { io.writeLaunch(step.launch); return null; }
    if (step.start) { io.startEntry(step.start); return null; }
    if (step.stopBalancer) { await io.stopBalancer(); return null; }
    if (step.rename) { try { io.rename(step.rename.from, step.rename.to); } catch (error) { io.logError('ERROR: Could not rename ' + step.rename.from + ': ' + error.message); return 1; } return null; }
    if (step.write) { io.writeFile(step.write.path, step.write.content); return null; }
    if (step.moveModels) { try { io.moveModels(step.moveModels.from, step.moveModels.to, { log: io.log }); } catch (error) { io.logError('ERROR: Could not move the models: ' + error.message + ' (they stay where they are; nothing is lost)'); return 1; } return null; }
    const error = stepError(step, stepRun(step, io.shown), io.quiet); // T73 (R13): the one way
    if (error) io.logError(error);
    return error ? 1 : null;
}

/** GET {base}/yaori-balancer/status: the balancer's servers, or null. */
async function balancerStatus(base, fetchImpl = fetch) {
    try {
        const response = await fetchImpl(base + '/yaori-balancer/status', { signal: AbortSignal.timeout(5000) });
        return response.ok ? await response.json() : null;
    } catch { return null; }
}
/** An earlier balancer (it holds the port) is asked to stop; it answers only from this PC. */
async function stopBalancer(fetchImpl = fetch, sleep = delay) {
    try { await fetchImpl('http://127.0.0.1:' + BALANCER_PORT + '/yaori-balancer/stop', { method: 'POST', signal: AbortSignal.timeout(3000) }); } catch { return; }
    await sleep(1000);
}

/** v0.8.22.86 (R24, T54: multiMain, 68, by its parts): what --multi-gpu writes to and reads from (the console, the commands, the network). */
function multiIo(deps) {
    return {
        platform: deps.platform || process.platform,
        env: deps.env || process.env,
        ...consoleLines(deps),
        quiet: deps.run || runQuiet,
        capture: deps.capture || runCapture,
        shown: deps.runShown || runShown,
        fetchImpl: deps.fetch || fetch,
        sleep: deps.sleep || delay,
        exists: deps.exists || fs.existsSync,
        rename: deps.rename || ((from, to) => fs.renameSync(from, to)),
    };
}
/** v0.8.22.86 (R24, T54): how --multi-gpu asks, waits, and writes and starts what the Launcher starts. */
function multiPlaces(deps, c) {
    const node = deps.node || process.execPath;
    const localDir = deps.localDir || LOCAL_DIR;
    return {
        writeFile: deps.writeFile || writeWithFolder,
        interactive: deps.interactive !== undefined ? deps.interactive : Boolean(process.stdin.isTTY),
        askUser: deps.ask || ask,
        waitMs: deps.serverWaitMs || 60000,
        node, localDir,
        ...launchTools(deps, { localDir, launchKey: LAUNCH_KEY, logError: c.logError, node }), // T73 (R13): the one way
    };
}
/** v0.8.22.86 (R24, T54): the platform, the models and the LAN asked for (an exit code when one cannot be used, else null). */
function multiTargetRefused(options, deps, c) {
    if (c.platform !== 'win32' && c.platform !== 'linux') { c.logError('ERROR: --multi-gpu runs on Windows and Linux (one Ollama server per GPU).'); return 1; }
    c.models = multiModels(options); // v0.8.19.199: the candidates chosen, else one shipped model
    if (!c.models) { c.logError('ERROR: --candidates names a candidate that is not in the list or that Ollama cannot install from this PC.'); return 1; }
    const target = lanTarget(options.lan, deps.interfaces, 'the balancer', c.logError); // R13: local-server-setup.js
    if (!target) return 1;
    Object.assign(c, target);
    return null;
}
/** v0.8.22.86 (R24, T54): the GPUs used (an exit code when fewer than two of this PC's are given, or the installer is missing, else null). */
function multiGpusRefused(options, deps, c) {
    c.gpus = thisPcGpus(c.capture, deps);
    c.wanted = options.gpus || c.gpus.map((gpu) => gpu.index);
    c.chosen = c.wanted.map((index) => c.gpus.find((gpu) => gpu.index === index));
    if (c.wanted.length < 2 || c.chosen.some((gpu) => !gpu)) {
        c.logError('ERROR: --multi-gpu needs two or more GPUs' + (options.gpus ? ' (' + options.gpus.join(', ') + ')' : '') + ', and this PC has ' + (c.gpus.length ? c.gpus.map((gpu) => gpu.index + ' (' + gpu.name + ')').join(', ') : 'none') + '.');
        c.logError('Give GPUs of this list with --gpus (the window of the local servers lists them).');
        return 1;
    }
    if (options.installer && !c.exists(options.installer)) { c.logError('ERROR: The installer ' + options.installer + ' was not found.'); return 1; }
    return null;
}
/** v0.8.22.86 (R24, T54): Ollama (installed, or how it would be), the servers and the balancer's files and address. */
function multiSetting(options, c) {
    c.ollama = qwen.findOllama({ platform: c.platform, env: c.env, run: c.quiet, exists: c.exists });
    c.plans = c.ollama ? [] : qwen.installPlans({ platform: c.platform, run: c.quiet, installer: options.installer || null });
    c.settings = PROFILE.settings(options);
    c.servers = gpuServers(c.wanted, c.settings);
    c.files = balancerFiles(c.localDir);
}
/** v0.8.22.86 (R24, T54): what --multi-gpu will do, told before anything is changed. */
function logMultiPlan(options, c) {
    const { log, platform, settings, models, servers, chosen } = c;
    log('Yaori: local LLM setup on ' + c.wanted.length + ' GPUs (Ollama, ' + models.map((item) => item.label).join(', ') + ', shared by a balancer)' + (options.lan ? ', for the LAN' : ''));
    log('');
    log('This will:');
    if (c.plans.length) log('  - install Ollama: ' + c.plans.map((item) => item.text).join('; if that fails, '));
    else log('  - use the installed Ollama (' + c.ollama + ')');
    log('  - run one Ollama server per GPU, on this PC only: ' + servers.map((server, index) => 'GPU ' + server.gpu + ' (' + chosen[index].name + ', port ' + server.port + ')').join(', '));
    log('  - ask Ollama which of these GPUs it uses (CUDA, ROCm or Vulkan), and keep each server to its GPU with that library\'s setting');
    log('  - run the balancer on port ' + BALANCER_PORT + ': the Characters use its one URL, and it gives each request to a free GPU');
    log('    (the speech first; the rounds of one answer on one GPU; a Character on the GPU it used last); start-all starts them all and stop-all stops them (nothing starts with the PC)');
    log('  - ' + (platform === 'win32' ? 'stop the Ollama app and keep it from starting at sign-in' : 'turn off Ollama\'s own service') + ' (it would take port ' + BALANCER_PORT + ')');
    log('  - keep ' + Object.entries(settings).map(([name, value]) => name + '=' + value).join(', ') + ' and OLLAMA_NUM_PARALLEL=1 for each' + (options.keepLoaded ? ': the models stay in memory' : ''));
    log('  - download ' + models.map((item) => item.label + ' (' + item.download + ')').join(', ') + ' once unless it is there (the servers share them), and check each server and the balancer');
    if (options.lan) {
        log('  - let the other PCs of the LAN (' + (platform === 'win32' ? 'the local subnet' : c.networks.join(', ')) + ') use the balancer: it listens on every address,');
        log('    and the firewall is opened to the LAN only. It has no password: every PC of the LAN can use it.');
    }
}
/** v0.8.22.86 (R24, T54): whether to go on (an exit code when not, else null). */
async function multiDeclined(options, c) {
    if (options.yes) return null;
    if (!c.interactive) { c.logError('Nothing was changed: run it again with --yes to go on without being asked.'); return 1; }
    const answer = String(await c.askUser('Go on? [y/N]: ')).trim().toLowerCase();
    if (answer !== 'y' && answer !== 'yes') { c.log('Cancelled. Nothing was changed.'); return 1; }
    return null;
}
/** v0.8.22.86 (R24, T54): Ollama installed when it is not, each server placed on its GPU, all started and answering (an exit code on failure, else null). */
async function multiStarted(deps, c) {
    const { log, logError } = c;
    if (c.plans.length) {
        c.ollama = await qwen.installOllama(c.plans, { platform: c.platform, env: c.env, log, logError, quiet: c.quiet, shown: c.shown, fetchImpl: c.fetchImpl, sleep: c.sleep, exists: c.exists, download: deps.download, signatureValid: deps.signatureValid });
        if (!c.ollama) return 1;
        log('Ollama: ' + c.ollama);
        log('');
    }
    if (!(await placeOnDevices(c.servers, c.chosen, c.gpus, { ollama: c.ollama, platform: c.platform, env: c.env, log, logError, spawn: deps.spawn }))) return 1;
    log('');
    log('Starting the servers and the balancer ...');
    const io = { log, logError, shown: c.shown, writeLaunch: c.writeLaunch, startEntry: c.startEntry, rename: c.rename, writeFile: c.writeFile, stopBalancer: () => (deps.stopBalancer || stopBalancer)(c.fetchImpl, c.sleep), moveModels: deps.moveModels || place.moveHomeModels };
    for (const step of multiPlan({ platform: c.platform, env: c.env, ollama: c.ollama, servers: c.servers, files: c.files, bind: c.bind, exists: c.exists, listUnits: deps.listUnits, localDir: c.localDir })) {
        const failed = await multiStep(step, io);
        if (failed !== null) return failed;
    }
    for (const server of c.servers) {
        if (!(await qwen.waitForServer(server.url, { fetchImpl: c.fetchImpl, timeoutMs: c.waitMs, sleep: c.sleep }))) {
            logError('ERROR: The server of GPU ' + server.gpu + ' does not answer at ' + server.url + '. Is the port used by another program? Its messages are in the Launcher\'s log.');
            return 1;
        }
    }
    log('');
    return null;
}
/** v0.8.22.86 (R24, T54): the models installed on each server and the balancer checked with a chat answer (the models' tags, else null). */
async function multiChecked(deps, c) {
    const { log, logError } = c;
    const tags = await installOnServers(c.models, c.servers, { ollama: c.ollama, env: c.env, deps, log, logError, fetchImpl: c.fetchImpl, sleep: c.sleep, platform: c.platform }); // v0.8.19.199: each model chosen
    if (!tags) return null;
    logGpuMemory(c.chosen, c.servers, c.capture, log);
    const local = 'http://127.0.0.1:' + BALANCER_PORT;
    if (!(await waitUntil(async () => Boolean(await balancerStatus(local, c.fetchImpl)), { timeoutMs: c.waitMs, intervalMs: 1000, sleep: c.sleep }))) {
        logError('ERROR: The balancer does not answer at ' + local + '. Its log is ' + c.files.log + '.');
        return null;
    }
    try {
        const result = await checkChat(local, tags[0], c.fetchImpl);
        log('Works: the balancer ' + local + ' (answered in ' + result.ms + ' ms)');
    } catch (error) {
        logError('ERROR: The check through the balancer failed: ' + error.message);
        return null;
    }
    log('');
    return tags;
}
/** v0.8.22.86 (R24, T54): --lan: the firewall opened to the LAN and the balancer checked on its LAN address (its URL, else null). */
async function multiOnLan(deps, c) {
    const { log, logError, quiet, shown, lan, platform, networks, node } = c;
    const firewall = firewallPlan({ platform, port: BALANCER_PORT, networks, ruleName: MULTI_FIREWALL_RULE, run: quiet, programs: [node], ...(deps.capture ? { capture: deps.capture } : {}) });
    if (!firewallOpened(firewall, BALANCER_PORT, { log, logError, shown, quiet })) return null; // T73 (R13): the one way
    const shownBase = 'http://' + lan[0].address + ':' + BALANCER_PORT;
    if (!(await qwen.answering(shownBase, c.fetchImpl))) { logError('ERROR: The balancer does not answer on ' + shownBase + '.'); return null; }
    log('Works on the LAN: the balancer at ' + shownBase);
    log('');
    log('On the PC that runs Yaori:');
    log(require('./local-server-setup.js').checkFromAkaneChat(lan[0].address)); // v0.8.19.207 (was: setup-local-llm --check)
    return shownBase;
}

/** --multi-gpu: one Ollama server per GPU with one model downloaded once (the models are shared), and the balancer. */
async function multiMain(options, deps) {
    const io = multiIo(deps);
    const c = { ...io, ...multiPlaces(deps, io) };
    const refused = multiTargetRefused(options, deps, c) ?? multiGpusRefused(options, deps, c);
    if (refused !== null) return refused;
    multiSetting(options, c);
    logMultiPlan(options, c);
    const declined = await multiDeclined(options, c);
    if (declined !== null) return declined;
    c.log('');
    const failed = await multiStarted(deps, c);
    if (failed !== null) return failed;
    const tags = await multiChecked(deps, c);
    if (!tags) return 1;
    const shownBase = options.lan ? await multiOnLan(deps, c) : 'http://127.0.0.1:' + BALANCER_PORT;
    if (!shownBase) return 1;
    for (const line of multiDoneLines(c.models, tags, shownBase)) c.log(line); // v0.8.19.199: each model chosen
    c.log('');
    if (c.platform === 'win32') c.log('After an update of Ollama, run this again (its installer may make the app start at sign-in again).');
    if (options.lan) c.log('Give this PC a fixed address (for example a DHCP reservation in the router): if it changes, Yaori cannot reach it.');
    return 0;
}

async function main(argv, deps = {}) {
    let options;
    try { options = parseArgs(argv); }
    catch (error) {
        consoleLines(deps).logError('ERROR: ' + error.message);
        return 2;
    }
    // T73: one GPU, llama.cpp's llama-server (speech-llm-server.js); every GPU, Ollama's servers and the balancer (R13: serverOf decides)
    const server = speechServer.serverOf(options.size || DEFAULT_SIZE, { llm: { enabled: true, multiGpu: options.multiGpu } });
    if (server.llamaServer) return speechServer.main({ ...options, size: server.size }, deps, { models: MODELS, sizes: SIZES, context: options.context, check: checkChat });
    return multiMain(options, deps);
}

module.exports = { SERVER_FOLDER: speechServer.SERVER_FOLDER /* T73: one GPU's folder */, MODELS, SIZES, DEFAULT_SIZE, DEFAULT_CONTEXT, BALANCER_PORT, FIRST_GPU_PORT, MULTI_DEFAULT_SIZE, BALANCER_FOLDER, LAUNCH_KEY, LOCAL_DIR, PROFILE, checkChat, screenSteps, multiScreenSteps, multiDoneLines,
    takeCandidates, multiModels, installModel, installOnServers, parseArgs, splitMultiArgs, thisPcGpus, thisPcGpuReport, gpuMemoryUsed, gpuServers, unusedGpus, meterOf, placeOnDevices, logGpuMemory, balancerDir, balancerFiles, balancerConfig, launchEntry, multiPlan, balancerStatus, main };

if (require.main === module) {
    main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => {
        console.error('ERROR: ' + (error && error.message ? error.message : String(error)));
        process.exitCode = 1;
    });
}
