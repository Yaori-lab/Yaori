'use strict';
// T131 (0.9.10.3: the judge of a reply's weight on this PC): sets up NVIDIA Nemotron 3.5 Decision 8B (NVIDIA, OpenMDW License 1.1),
// a decision model that reads a state and gives the probability of each choice of a question in one pass, writing nothing. It runs on
// llama.cpp's llama-server (MIT License), whose /v1/systemone answers such questions for a native decision model (llama.cpp's own
// GGUF conversion, ggml-org, Q4_K_M; the file checked by the size and SHA-256 Hugging Face gives). Local inference does not depend on
// one maker, so llama.cpp's Vulkan build runs it on any maker's GPU (llama-cpp-release.js; macOS: its own build, which has Metal).
// It is for a PC whose GPU holds it beside the speech model (the window offers it then: ui-backend.js recommend); on the CPU alone
// one answer takes seconds, too long before a reply, so a PC without a GPU is refused. The file goes into
// servers/local/decision-judge/models, llama.cpp into servers/local/llama-cpp. The server is written into launch.json (start-all
// starts it, stop-all stops it; nothing starts with the PC), started at DEFAULT_PORT, and POST /v1/systemone is asked one question.
// A Character whose AI model is a local LLM asks it at the host of that model's URL and this port (the Character's tier-judge.ts).
// With --lan it listens on every address, the firewall opened to the LAN only and the server asked at the LAN address, as the speech
// AI's (the 0.9.60 audit's A60-05: llama-server-setup.js openedToLan; before, only 127.0.0.1 was asked). It has no password: said before.
// Its arguments (ui-backend.js): [--lan] --yes. Plain JavaScript, English console text only.
const path = require('node:path');
const { consoleLines, lanTarget, runQuiet, runShown } = require('./local-server-setup.js');
const llamaCpp = require('./llama-cpp-release.js');
const catalog = require('./model-catalog.js');
const launch = require('./local-launch.js');
const llamaServer = require('./llama-server-setup.js'); // T73 (R13): what the llama-server setups do alike
const { underLocal } = llamaServer;

const LOCAL_DIR = path.resolve(__dirname, '..');
/** The server's folder under servers/local (its model, its log, its pids) and its key in launch.json. */
const SERVER_FOLDER = 'decision-judge';
const LAUNCH_KEY = 'decision-judge';
/** Its rule of the Windows firewall with --lan (the LAN only, this port, llama-server). */
const FIREWALL_RULE = 'YaoriDecisionJudge';
/** Its port (the Character's tier-judge.ts LOCAL_JUDGE_PORT says the same; a test compares them). */
const DEFAULT_PORT = 8097;
/** The tokens of one question (-c, -b and -ub: a decision model reads its whole prompt in one batch): the conversation a Character sends (at most 4000) and its question. */
const CONTEXT_TOKENS = 6144;
/** The GPU memory it takes: its file (5.77 GB) as the window counts a speech model's (llm-catalog.js needMiB). */
const NEED_MIB = require('./llm-catalog.js').needMiB({ sizeGB: 5.77 });
const MODEL = Object.freeze({
    id: 'nemotron-3.5-decision', label: 'NVIDIA Nemotron 3.5 Decision 8B', download: '5.8 GB', memory: 'about ' + Math.ceil(NEED_MIB / 1024) + ' GB of GPU memory', needMiB: NEED_MIB,
    file: Object.freeze({ repo: 'ggml-org/NVIDIA-Nemotron-3.5-Decision-8B-GGUF', file: 'NVIDIA-Nemotron-3.5-Decision-8B-Q4_K_M.gguf', saveAs: 'NVIDIA-Nemotron-3.5-Decision-8B-Q4_K_M.gguf' }),
});
/** What it installs, under which license (the window asks for them before anything is installed). */
function licensesOf() {
    return [
        llamaCpp.licenseOf('llama-server runs ' + MODEL.label),
        { name: MODEL.label + ' (NVIDIA; GGUF by ggml-org: ' + catalog.HF + '/' + MODEL.file.repo + ')', terms: 'OpenMDW License 1.1', url: catalog.HF + '/nvidia/NVIDIA-Nemotron-3.5-Decision-8B-BF16' },
    ];
}

/** --lan and --yes (T304: and the window's llama.cpp build, llama-server-setup.js takeLlamaChoice); an unknown argument is an error. */
function parseArgs(argv) {
    const { llama, rest } = llamaServer.takeLlamaChoice(argv);
    const options = { lan: false, yes: false, llama };
    for (const arg of rest) {
        if (arg === '-y' || arg === '--yes' || arg === '/y') options.yes = true;
        else if (arg === '--lan') options.lan = true;
        else throw new Error('Unknown argument: ' + arg);
    }
    return options;
}

/** llama-server's start: the model, every layer on the GPU, one question at a time, at `bind` (this PC only, or the LAN: lanTarget). */
function serverArgs(file, port, bind) {
    return ['-m', file, '--alias', MODEL.id, '--host', bind, '--port', String(port),
        '-ngl', '999', '-c', String(CONTEXT_TOKENS), '-b', String(CONTEXT_TOKENS), '-ub', String(CONTEXT_TOKENS), '-np', '1'];
}
/** The launch.json entry: start-all starts llama-server with the model, asks /health (it answers once the model is loaded), stop-all ends it. */
function launchEntry(program, file, port, bind, localDir = LOCAL_DIR) {
    const at = (name) => underLocal(name, localDir);
    return {
        label: 'Decision model server (' + MODEL.label + ', llama-server)', dir: SERVER_FOLDER,
        start: [{ command: at(program), args: serverArgs(at(file), port, bind), env: {} }],
        health: 'http://127.0.0.1:' + port + '/health',
        stop: { kind: 'process' },
    };
}

/** POST {base}/v1/systemone with one question of two choices: { choice, ms }, or an Error (an older llama.cpp has no such answer). */
async function checkServer(base, fetchImpl = fetch) {
    const started = Date.now();
    const response = await require('./long-fetch.js').withoutNodeLimits(fetchImpl)(base + '/v1/systemone', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ state: 'Person: Good morning! It is cold today.', questions: { check: { type: 'choice', instructions: 'How should the character answer?', criteria: { chat: 'Everyday talk.', serious: 'With care.' } } } }),
        signal: AbortSignal.timeout(300000),
    });
    const text = await response.text();
    if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + text.slice(0, 300));
    let answer;
    try { answer = JSON.parse(text); } catch { throw new Error('the answer is not JSON: ' + text.slice(0, 200)); }
    const check = answer && answer.answers && answer.answers.check;
    const choice = check && check.choice;
    if (choice !== 'chat' && choice !== 'serious') throw new Error('the answer has no choice of the question: ' + text.slice(0, 200));
    // A60-04: works only as the Character reads it (tier-judge.ts judgedAnswer: the chosen one's probability, a number from 0 to 1)
    const share = check.probabilities && check.probabilities[choice];
    if (typeof share !== 'number' || !(share >= 0 && share <= 1)) throw new Error('the answer has no probability of its choice: ' + text.slice(0, 200));
    return { choice, ms: Date.now() - started };
}

/** The tools of a run: this PC's, or the tests' (`deps`). */
function ioOf(deps) {
    const localDir = deps.localDir || LOCAL_DIR;
    const { log, logError } = consoleLines(deps);
    const platform = deps.platform || process.platform;
    return {
        localDir, log, logError, platform, arch: deps.arch || process.arch,
        port: deps.port || DEFAULT_PORT, shown: deps.runShown || runShown, capture: deps.capture, interfaces: deps.interfaces,
        ...llamaServer.serverTools(deps, { localDir, launchKey: LAUNCH_KEY, logError, quiet: deps.quiet || runQuiet, platform }),
    };
}
/** The model in servers/local/decision-judge/models (a file already whole is kept): its path. */
async function placedFile(io) {
    return (await llamaServer.placeModel({ model: MODEL.file }, path.join(io.localDir, SERVER_FOLDER, 'models'), io)).model;
}
/** The server answering after loading the model, and one question answered; 0, or 1 with why. */
async function checkStarted(base, io) {
    if (!(await llamaServer.serverAnswers(base, 'load the model', io))) return 1;
    try {
        const result = await checkServer(base, io.fetchImpl);
        io.log('Works: ' + MODEL.label + ' at ' + base + '/v1/systemone (it chose "' + result.choice + '", ' + result.ms + ' ms).');
        return 0;
    } catch (error) {
        io.logError('ERROR: The check of ' + base + '/v1/systemone failed: ' + error.message);
        return 1;
    }
}

async function main(argv, deps = {}) {
    const io = ioOf(deps);
    let options;
    try { options = parseArgs(argv); } catch (error) { io.logError('ERROR: ' + error.message); return 2; }
    io.llama = options.llama; // T304
    const npu = Boolean(io.llama && io.llama.device && io.llama.device.id === 'npu'); // A71-02: an NPU chosen is tried (its llama-server says whether it sees it)
    const cpuAlone = 'No GPU was found on this PC. ' + MODEL.label + ' on the CPU alone takes seconds for each answer, too long before a reply; the Characters\' Aux models choose how they answer instead.';
    if (!(await io.gpus()).length) {
        if (!npu) { io.logError('ERROR: ' + cpuAlone); return 1; }
        io.noCpu = 'The NPU chosen did not work, and ' + cpuAlone.charAt(0).toLowerCase() + cpuAlone.slice(1); // not the build for any GPU on the CPU instead
    }
    const target = lanTarget(options.lan, io.interfaces, 'the decision model server', io.logError); // --lan (R13: local-server-setup.js)
    if (!target) return 1;
    io.log('Setting up ' + MODEL.label + ' (the judge of how a Character answers; a download of ' + MODEL.download + ', ' + MODEL.memory + ') on llama.cpp\'s llama-server.');
    if (target.lan.length) io.log('  - for the LAN: the firewall opened to the LAN only (' + target.networks.join(', ') + '). It has no password: every PC of the LAN can use it.');
    for (const license of licensesOf()) io.log('  - ' + license.name + ': ' + license.terms + '  ' + license.url);
    const rest = '; nothing else was changed';
    const prepare = async (program) => ({ entry: launchEntry(program, await placedFile(io), io.port, target.bind, io.localDir), files: [] });
    const check = async (started) => (await checkStarted('http://127.0.0.1:' + io.port, io)) || (await llamaServer.openedToLan(target, started.program, FIREWALL_RULE, io));
    const { started, code } = await llamaServer.workingServer(prepare, check, rest, io); // T304: the chosen build, else the automatic one
    if (!started) return 1;
    await llamaServer.settled(started, code === 0, rest, io);
    if (code === 0) io.log('start-all starts it from now on, stop-all stops it (' + launch.LAUNCH_FILE + ' "' + LAUNCH_KEY + '").');
    return code;
}

/** Where its model file is once set up (the window's check of the disk counts nothing for one already here). */
function modelPath(localDir = LOCAL_DIR) { return path.join(localDir, SERVER_FOLDER, 'models', MODEL.file.saveAs); }

module.exports = { LOCAL_DIR, SERVER_FOLDER, LAUNCH_KEY, FIREWALL_RULE, DEFAULT_PORT, CONTEXT_TOKENS, MODEL, licensesOf, parseArgs, serverArgs, launchEntry, checkServer, modelPath, main };

if (require.main === module) {
    main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => {
        console.error('ERROR: ' + (error && error.message ? error.message : String(error)));
        process.exitCode = 1;
    });
}
