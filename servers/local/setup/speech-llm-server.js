'use strict';
// T73 (the speech AI of this PC sooner: a server that keeps what it has read of a prompt and can keep a Character's state in a slot
// of its own): the shipped speech models of setup-local-llm.js (Qwen3.5 35B-A3B, 27B, 9B and Gemma 4 12B) on one GPU of this PC run
// on llama.cpp's llama-server (MIT License) instead of Ollama. Local inference does not depend on one maker, so llama.cpp's Vulkan
// build runs it on any maker's GPU (llama-cpp-release.js; macOS: its own build, which has Metal; its CPU build where there is none).
// The model is a GGUF (Q4_K_M, and its vision part mmproj-F16: the shipped rows read pictures) of unsloth's from Hugging Face, each
// file checked by the size and SHA-256 Hugging Face gives, in servers/local/speech-llm/models/<size>/. One llama-server serves every
// size installed here (its router: the presets of servers/local/speech-llm/models.ini, one section per model under the name the
// Characters send, models.json's apiModel), at port DEFAULT_PORT; it loads the model a request names (one at a time on the GPU).
// The presets are written from the model files that are here (made again each time: nothing in them is read back). The server is
// written into launch.json (start-all starts it, stop-all stops it; nothing starts with the PC), started, and POST
// /v1/chat/completions is asked as a Character sends it. With --lan it listens on every address and the firewall is opened to the
// LAN only. A setup that does not work puts the server of an earlier setup back. The Embedding models stay on Ollama
// (setup-qwen-embedding.js); the speech AI on several GPUs (--multi-gpu) and the candidates of the list stay on Ollama too.
// Plain JavaScript, English console text only.
const fs = require('node:fs');
const path = require('node:path');
const { OLLAMA_PORT, consoleLines, lanTarget, firewallPlan, firewallOpened, answersHealth, runQuiet, runShown, runCapture, checkFromAkaneChat } = require('./local-server-setup.js');
const llamaCpp = require('./llama-cpp-release.js');
const catalog = require('./model-catalog.js');
const llamaServer = require('./llama-server-setup.js'); // T73 (R13): what the llama-server setups do alike

const LOCAL_DIR = path.resolve(__dirname, '..');
/** The server's folder under servers/local (its models, its presets, its log, its pids) and its key in launch.json. */
const SERVER_FOLDER = 'speech-llm';
const LAUNCH_KEY = 'speech-llm';
const PRESET_FILE = 'models.ini';
const DEFAULT_PORT = 8096;
const FIREWALL_RULE = 'YaoriSpeechLlm';
/** The models the router keeps loaded at once: one GPU holds one shipped speech model (the next one asked replaces it). */
const MODELS_LOADED = 1;
/**
 * T73 (a Character's state kept aside and brought back): llama-server keeps what it has read of the prompts itself. When another
 * Character's speech or a background call takes the slot, the prompt read before is put aside in this PC's memory (CACHE_RAM_MIB),
 * and what no longer fits there in the folder PROMPT_CACHE (CACHE_DISK_MIB, the oldest removed first), which outlasts a restart; a
 * request that begins as one put aside has that part brought back instead of read again. The server does it for every Character
 * process alike, so no process has to know which state the slot holds. The files hold the prompts as they were read; they are a
 * copy made again by reading (R10): the backup never copies the folder (launcher/backup.js takes). Only a llama-server whose
 * --help names CACHE_FLAG is started with them (the option is new in llama.cpp; another release starts as before, said).
 */
const PROMPT_CACHE = 'prompt-cache';
const CACHE_RAM_MIB = 8192;
const CACHE_DISK_MIB = 8192;
const CACHE_FLAG = '--cache-disk';

/**
 * T73 (R13; the review of 0.9.22 found this rule decided in six places): the one place that decides which server a local LLM's
 * setup puts a model on. A shipped model (`size`: its catalogue entry's install.builtin, a size of setup-local-llm.js) is
 * llama-server's (this setup, DEFAULT_PORT), unless the window's speech AI is on every GPU (llm with multiGpu: each GPU's Ollama
 * behind the balancer); every other model (a candidate, or no shipped size) is Ollama's (OLLAMA_PORT). `choices`: the window's.
 * { llamaServer, size (the shipped size llama-server runs, else null), port }. The window's steps, their terms and URLs
 * (ui-backend.js) and the disk check (disk-space.js) ask only this.
 */
function serverOf(size, choices) {
    const c = choices || {};
    const multiGpu = Boolean(c.llm && c.llm.enabled && c.llm.multiGpu);
    return size && !multiGpu ? { llamaServer: true, size: String(size), port: DEFAULT_PORT } : { llamaServer: false, size: null, port: OLLAMA_PORT };
}

/** A model's name without "(local)" (its label in models.json). */
function nameOf(model) { return model.label.replace(/ \(local\)$/u, ''); }
/** The licenses of what a model's setup installs (the window shows them before anything is installed: ui-backend.js speechStep); the model's is its row's of the candidates' list (R13: setup-local-llm.js MODELS from llm-catalog.js shippedOf). */
function licensesOf(model) {
    return [
        llamaCpp.licenseOf('llama-server runs the speech AI'),
        { name: nameOf(model) + ' (' + model.gguf.maker + '; GGUF by unsloth: ' + catalog.HF + '/' + model.gguf.repo + ')', terms: model.license, url: catalog.HF + '/' + model.gguf.original },
    ];
}
/** A model's two files on Hugging Face and where they go (models/<size>/: every size has an mmproj-F16.gguf of its own). */
function filesOf(model) {
    return {
        model: { repo: model.gguf.repo, file: model.gguf.file, saveAs: model.gguf.file },
        mmproj: { repo: model.gguf.repo, file: 'mmproj-F16.gguf', saveAs: 'mmproj-F16.gguf' },
    };
}
/** The folder of a size's files. */
function modelDir(size, localDir = LOCAL_DIR) { return path.join(localDir, SERVER_FOLDER, 'models', size); }
/** Where a size's model file is once set up (the window's check of the disk counts nothing for one already here). */
function modelPath(size, model, localDir = LOCAL_DIR) { return path.join(modelDir(size, localDir), model.gguf.file); }

/**
 * The router's presets: a section per size whose two files are here, named as the Characters ask for it (its tag), with the files
 * relative to the server's folder (the router runs there; the folder can be moved).
 */
function presetText(sizes, models, { localDir = LOCAL_DIR, exists = fs.existsSync } = {}) {
    const lines = ['version = 1', ''];
    for (const size of sizes) {
        const files = filesOf(models[size]);
        if (!exists(path.join(modelDir(size, localDir), files.model.saveAs)) || !exists(path.join(modelDir(size, localDir), files.mmproj.saveAs))) continue;
        lines.push('[' + models[size].tag + ']', 'model = models/' + size + '/' + files.model.saveAs, 'mmproj = models/' + size + '/' + files.mmproj.saveAs, '');
    }
    return lines.join('\n');
}
/** llama-server's start as a router: the presets, the context of a Character's prompt, every layer on the GPU, one request at a time (`cached`: with the prompt cache, cacheArgs). */
function serverArgs(context, bind, port, cached = false) {
    return ['--models-preset', '${local}/' + SERVER_FOLDER + '/' + PRESET_FILE, '--models-max', String(MODELS_LOADED), '--host', bind, '--port', String(port),
        '-c', String(context), '-ngl', '999', '-np', '1', ...(cached ? cacheArgs() : [])];
}
/** T73: the prompt cache in this PC's memory and in the folder PROMPT_CACHE (the models of the router share it). */
function cacheArgs() {
    return ['--cache-ram', String(CACHE_RAM_MIB), CACHE_FLAG, '${local}/' + SERVER_FOLDER + '/' + PROMPT_CACHE, '--cache-disk-max-size', String(CACHE_DISK_MIB)];
}
/** T73: whether the llama-server `program` has the prompt cache on the disk (its --help names CACHE_FLAG); said either way. */
function hasPromptCache(program, io) {
    const help = (io.capture || runCapture)(program, ['--help']);
    const has = typeof help === 'string' && help.includes(CACHE_FLAG);
    io.log(has ? 'llama-server keeps the prompts it has read in memory and in ' + path.join(io.localDir, SERVER_FOLDER, PROMPT_CACHE) + ' (up to ' + CACHE_DISK_MIB + ' MiB), also after a restart'
        : 'This llama-server has no ' + CACHE_FLAG + ': it starts without the prompt cache on the disk');
    return has;
}
/** The launch.json entry: start-all starts llama-server in its folder, asks /health, stop-all ends it. */
function launchEntry(program, context, bind, port, localDir = LOCAL_DIR, cached = false) {
    return {
        label: 'Speech AI (llama-server)', dir: SERVER_FOLDER,
        start: [{ command: llamaServer.underLocal(program, localDir), args: serverArgs(context, bind, port, cached), env: {} }],
        health: 'http://127.0.0.1:' + port + '/health',
        stop: { kind: 'process' },
    };
}

/** The tools of a run: this PC's, or the tests' (`deps`): the console and the commands, the downloads and files, launch.json. */
function ioOf(deps) {
    const localDir = deps.localDir || LOCAL_DIR;
    const commands = commandsIo(deps);
    return { localDir, ...commands, ...llamaServer.serverTools(deps, { localDir, launchKey: LAUNCH_KEY, logError: commands.logError, quiet: commands.quiet, platform: commands.platform }), port: deps.port || DEFAULT_PORT };
}
/** R24 (out of ioOf): the console, the commands and this PC (its system, its LAN). */
function commandsIo(deps) {
    return {
        ...consoleLines(deps), quiet: deps.run || runQuiet, shown: deps.runShown || runShown, capture: deps.capture,
        platform: deps.platform || process.platform, arch: deps.arch || process.arch, interfaces: deps.interfaces,
    };
}
/** The size's files placed: the launch.json entry and the presets written with it (of every size whose files are here), for llama-server-setup.js launchedServer. */
async function placedServer(program, size, kit, target, io) {
    await llamaServer.placeModel(filesOf(kit.models[size]), modelDir(size, io.localDir), io); // its two files in its folder
    const cached = hasPromptCache(program, io); // its folder is made at every start (launcher/local-launch.js madeFolders)
    return {
        entry: launchEntry(program, kit.context, target.bind, io.port, io.localDir, cached),
        files: [[path.join(io.localDir, SERVER_FOLDER, PRESET_FILE), presetText(kit.sizes, kit.models, { localDir: io.localDir, exists: io.exists })]],
    };
}
/** The firewall opened to the LAN only, for llama-server (null when it went through, else 1, said: firewallOpened). */
function openFirewall(target, program, io) {
    const firewall = firewallPlan({ platform: io.platform, port: io.port, networks: target.networks, ruleName: FIREWALL_RULE, run: io.quiet, programs: [program], capture: io.capture });
    return firewallOpened(firewall, io.port, io) ? null : 1;
}
/** The server answering, and a chat answer from the model (its first answer loads it); 0, or 1 with why. */
async function checkStarted(model, base, kit, io) {
    if (!(await llamaServer.serverAnswers(base, 'answer', io))) return 1;
    io.log('Checking ' + base + '/v1/chat/completions with ' + model.tag + ' (the first answer loads the model) ...');
    try {
        const result = await kit.check(base, model.tag, io.fetchImpl);
        io.log('Works: ' + model.tag + ' (answered in ' + result.ms + ' ms)');
        return 0;
    } catch (error) {
        io.logError('ERROR: The check of ' + base + '/v1/chat/completions failed: ' + error.message);
        return 1;
    }
}
/** The server's answer from the LAN address too (with --lan); 0, or 1 with why. */
async function checkOnLan(target, io) {
    if (!target.lan.length) return 0;
    const lanBase = 'http://' + target.lan[0].address + ':' + io.port;
    if (!(await answersHealth(lanBase, io.fetchImpl))) { io.logError('ERROR: llama-server does not answer on ' + lanBase + '.'); return 1; }
    io.log('Works on the LAN: ' + lanBase);
    io.log('On the PC that runs Yaori:');
    io.log(checkFromAkaneChat(target.lan[0].address));
    return 0;
}
/** What the setup will do, told before anything is changed. */
function tellPlan(model, options, target, licenses, io) {
    io.log('Yaori: local LLM setup for the Characters\' speech (llama.cpp\'s llama-server, ' + nameOf(model) + ')' + (options.lan ? ', for the LAN' : ''));
    io.log('This will:');
    io.log('  - download llama.cpp\'s llama-server (its GPU build: Vulkan, or Metal on macOS) unless it is here');
    io.log('  - download ' + nameOf(model) + ' (GGUF Q4_K_M with its vision part, ' + model.download + ', ' + model.memory + ') unless it is here');
    io.log('  - run one llama-server for every speech model set up here, at port ' + io.port + (options.lan ? ' on every address' : ' on this PC only') + '; start-all starts it and stop-all stops it (nothing starts with the PC)');
    if (options.lan) io.log('  - open the firewall to the LAN only (' + target.lan.map((entry) => entry.network).join(', ') + '). It has no password: every PC of the LAN can use it.');
    for (const license of licenses) io.log('  - ' + license.name + ': ' + license.terms + '  ' + license.url);
}
/** The steps on the screen once it works. */
function doneLines(model, base) {
    return ['To use it in Yaori: the window that ran this setup sets the URL ' + base + '/v1 for "' + model.label + '"' + (model.auxLabel ? ' and its Aux model "' + model.auxLabel + '"' : '') + '.'];
}

/**
 * The setup of one shipped size (`options` as setup-local-llm.js parseArgs gives them; `kit`: its MODELS, the context and the chat
 * check). 0 when it works, 1 when it does not (said; an earlier server put back).
 */
async function main(options, deps, kit) {
    const io = ioOf(deps);
    const model = kit.models[options.size];
    const target = lanTarget(options.lan, io.interfaces, 'the server', io.logError); // --lan (R13: local-server-setup.js)
    if (!target) return 1;
    tellPlan(model, options, target, licensesOf(model), io);
    if (!options.yes) { io.logError('Nothing was changed: run it again with --yes to go on.'); return 1; }
    const started = await llamaServer.launchedServer((program) => placedServer(program, options.size, kit, target, io), '', io);
    if (!started) return 1;
    const code = (await checkStarted(model, 'http://127.0.0.1:' + io.port, kit, io)) || (target.lan.length ? (openFirewall(target, started.program, io) ?? (await checkOnLan(target, io))) : 0);
    await llamaServer.settled(started, code === 0, '', io);
    if (code !== 0) return code;
    for (const line of doneLines(model, 'http://' + (target.lan.length ? target.lan[0].address : '127.0.0.1') + ':' + io.port)) io.log(line);
    return 0;
}

module.exports = { LOCAL_DIR, SERVER_FOLDER, LAUNCH_KEY, PRESET_FILE, DEFAULT_PORT, OLLAMA_PORT, FIREWALL_RULE, MODELS_LOADED, PROMPT_CACHE, CACHE_RAM_MIB, CACHE_DISK_MIB, serverOf, licensesOf, filesOf, modelDir, modelPath, presetText, serverArgs, cacheArgs, launchEntry, main };
