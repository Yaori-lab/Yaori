'use strict';
// v0.8.15.147 (a script for BGE-M3 sparse too, after setup-qwen-embedding): sets up the BGE-M3 sparse server
// of the Embedding model list ("BGE-M3 sparse", provider "sparse", docs SPARSE-EMBEDDING-API) on this PC. Ollama cannot
// make sparse weights, so it is a small Python server (bge-m3-sparse-server.py of this folder) with FlagEmbedding in its own
// Python environment: Python 3.10-3.13 is found (or installed: winget, apt-get / dnf, Homebrew), a venv is made in the
// server's folder, PyTorch (CUDA when an NVIDIA GPU answers nvidia-smi) and FlagEmbedding are installed, the model is
// downloaded, the server is started now, and POST /embed_sparse is checked as a Character sends it.
// v0.8.16.1 (the product is portable; no %LOCALAPPDATA%, no autostart): the venv, the log, the pid and the key file
// are in servers/local/bge-m3-sparse, the server program runs from servers/local/setup, and the Launcher starts and stops it
// (servers/local/launch.json, local-launch.js). Nothing starts at sign-in (the Startup file, the launch agent and the user
// service of 147 to 177.1 are gone; a one-off tool removes the ones an earlier setup wrote).
// --lan opens it to the LAN (listening on every address, the firewall opened to the LAN only). (--check <host>, a check of another
// PC from a command, until 0.8.19.207: Yaori's [Check the connection].) Yaori is not changed: the URL is entered on the screen. Run by Yaori's window
// "Add local AI models" (ui-backend.js; until 0.8.19.206 also by the commands of servers/local/command-line). Plain JavaScript, English console text only.
const fs = require('node:fs');
const path = require('node:path');
const { lanTarget, firewallPlan, stepError, ruleRefused, answersHealth, launchTools, consoleLines, writeWithFolder, runQuiet, runCapture, runShown, downloadFile, signatureValid, delay, waitUntil, ask } = require('./local-server-setup.js');
const launch = require('./local-launch.js'); // v0.8.16.1
const downloads = require('./downloads.js'); // T307: PyTorch's wheels, continued where a download stopped
const storedFile = require('./stored-file.cjs'); // v0.8.20.14 (R10): the one entry for reading stored data

const DEFAULT_PORT = 8090;
const MODEL = 'BAAI/bge-m3';
/** The exit code of the server's --prefetch when the model did not fit in memory (PREFETCH_NO_MEMORY of bge-m3-sparse-server.py). */
const PREFETCH_NO_MEMORY = 3;
/** T309: the GPU memory it takes on an NVIDIA GPU: its weights (about 2.3 GB) as the window counts a model's (llm-catalog.js needMiB). */
const NEED_MIB = require('./llm-catalog.js').needMiB({ sizeGB: 2.3 });
const FLAG_EMBEDDING = 'FlagEmbedding>=1.4.2';
const FIREWALL_RULE = 'BgeM3SparseYaori';
/** v0.8.16.1: the server's folder under servers/local, and its entry in launch.json. */
const SERVER_FOLDER = 'bge-m3-sparse';
const LAUNCH_KEY = 'bgeM3Sparse';
const LOCAL_DIR = path.resolve(__dirname, '..');
const PYTHON_MINOR = [10, 11, 12, 13];
const PYTORCH_INDEX = { cpu: 'https://download.pytorch.org/whl/cpu', cuda: 'https://download.pytorch.org/whl/cu126' };
const KEY_ENV = 'BGE_M3_SPARSE_API_KEY';
const SERVER_FILE = 'bge-m3-sparse-server.py';

/**
 * v0.8.19.200 (the Embedding's GPU could not be chosen): --gpu <number> out of the arguments: the NVIDIA GPU the server uses
 * (nvidia-smi's number; the server sees that GPU alone). { gpu: number | null, rest }.
 */
function takeGpu(argv) {
    const at = argv.findIndex((arg) => arg === '--gpu' || arg === '/gpu');
    if (at < 0) return { gpu: null, rest: argv };
    const gpu = Number(argv[at + 1]);
    if (argv[at + 1] === undefined || !Number.isInteger(gpu) || gpu < 0 || gpu > 99) throw new Error('--gpu needs the number of an NVIDIA GPU as nvidia-smi lists it, for example 1');
    const rest = [...argv.slice(0, at), ...argv.slice(at + 2)];
    if (rest.some((arg) => arg === '--cpu' || arg === '/cpu')) throw new Error('--gpu does not go with --cpu');
    return { gpu, rest };
}
/** v0.8.19.200: the environment that keeps the server to one NVIDIA GPU ({} when none is chosen: PyTorch's first GPU). */
function gpuEnv(gpu) {
    return Number.isInteger(gpu) ? { CUDA_DEVICE_ORDER: 'PCI_BUS_ID', CUDA_VISIBLE_DEVICES: String(gpu) } : {};
}

/** --lan, --cpu | --gpu <number> and --yes, as the window gives them (ui-backend.js). v0.8.19.208 (the commands are gone): no --help, --check, --port (its port is DEFAULT_PORT). */
function parseArgs(all) {
    const { gpu, rest: argv } = takeGpu(all); // v0.8.19.200
    const options = { yes: false, lan: false, cpu: false, port: DEFAULT_PORT, gpu };
    for (const arg of argv) {
        if (arg === '-y' || arg === '--yes' || arg === '/y') options.yes = true;
        else if (arg === '--lan' || arg === '/lan') options.lan = true;
        else if (arg === '--cpu' || arg === '/cpu') options.cpu = true;
        else if (arg === '--upgrade') options.upgrade = true; // T311: the window's update: PyPI's newest FlagEmbedding
        else throw new Error('Unknown argument: ' + arg);
    }
    return options;
}

function installDir(localDir = LOCAL_DIR) { return path.join(localDir, SERVER_FOLDER); }

/** The server program runs from servers/local/setup (an update replaces it); the rest is in the server's folder. */
function layout(platform, localDir = LOCAL_DIR) {
    const dir = installDir(localDir);
    const venv = path.join(dir, 'venv');
    return {
        dir, venv,
        python: platform === 'win32' ? path.join(venv, 'Scripts', 'python.exe') : path.join(venv, 'bin', 'python'),
        pythonw: platform === 'win32' ? path.join(venv, 'Scripts', 'pythonw.exe') : path.join(venv, 'bin', 'python'),
        server: path.join(localDir, 'setup', SERVER_FILE), log: path.join(dir, 'server.log'), pid: path.join(dir, 'server.pid'), keyFile: path.join(dir, 'api-key'),
        // v0.8.16.1: the model (Hugging Face's cache, HF_HOME) is in the server's folder too, not in the user's folder
        hfHome: path.join(dir, 'hf-cache'),
        // T307: PyTorch's wheels while they download (kept when a download stops: the next run continues them) and pip's list of them,
        // in the environment's folder, which a backup leaves out with it (launcher/backup.js LOCAL_DOWNLOADS)
        wheels: path.join(venv, 'yaori-wheels'), report: path.join(venv, 'yaori-pip-report.json'),
    };
}

/** The Pythons to try on this OS, in order: [command, args] (a command left empty where its folder is unknown). */
function pythonCandidates(platform, env) {
    return platform === 'win32'
        ? [...[12, 13, 11, 10].map((minor) => ['py', ['-3.' + minor]]),
            ...[12, 13, 11, 10].map((minor) => [env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs', 'Python', 'Python3' + minor, 'python.exe'), []]),
            ['python', []], ['python3', []]]
        : [...[12, 13, 11, 10].map((minor) => ['python3.' + minor, []]), ['python3', []],
            ...(platform === 'darwin' ? [['/opt/homebrew/bin/python3.12', []], ['/usr/local/bin/python3.12', []]] : [])];
}

/** A Python 3.10-3.13 of this PC: { command, args, version }, or null. */
function findPython({ platform = process.platform, env = process.env, capture = runCapture, exists = fs.existsSync } = {}) {
    for (const [command, args] of pythonCandidates(platform, env)) {
        if (!command) continue;
        if (path.isAbsolute(command) && !exists(command)) continue;
        const version = capture(command, [...args, '-c', 'import sys; print("%d.%d" % sys.version_info[:2])']);
        const match = /^3\.(\d+)$/u.exec(version || '');
        if (match && PYTHON_MINOR.includes(Number(match[1]))) return { command, args, version };
    }
    return null;
}

// v0.8.15.149 (the static analysis of v0.8.15.148: "cannot finish on Windows without Python and without winget"): the official
// installer of python.org, fetched directly when winget / Homebrew is missing or fails, and run only with a valid signature.
const PYTHON_VERSION = '3.12.10';
const PYTHON_DIRECT = Object.freeze({
    win32: (arch) => ({ url: 'https://www.python.org/ftp/python/' + PYTHON_VERSION + '/python-' + PYTHON_VERSION + (arch === 'arm64' ? '-arm64' : '-amd64') + '.exe', name: 'python-' + PYTHON_VERSION + '.exe', signature: 'authenticode' }),
    darwin: () => ({ url: 'https://www.python.org/ftp/python/' + PYTHON_VERSION + '/python-' + PYTHON_VERSION + '-macos11.pkg', name: 'python-' + PYTHON_VERSION + '.pkg', signature: 'pkg' }),
});

/**
 * How Python 3.12 is installed here, in the order they are tried (v0.8.15.149: the next when one fails): winget /
 * apt-get / dnf / Homebrew when there, then on Windows and macOS the installer of python.org (Windows: for this user only,
 * added to PATH, with the py launcher; macOS: the signed package, which asks for the password). Each is
 * { text, command, args, shell?, download? } (with `download`, FILE in the command is the fetched file).
 */
function pythonInstallPlans({ platform = process.platform, run = runQuiet, arch = process.arch } = {}) {
    const plans = [];
    if (platform === 'win32') {
        if (run('winget --version', [], { shell: true }).ok) {
            const text = 'winget install --id Python.Python.3.12 -e --accept-source-agreements --accept-package-agreements';
            plans.push({ command: text, args: [], shell: true, text });
        }
        const download = PYTHON_DIRECT.win32(arch);
        plans.push({ download, command: 'FILE', args: ['/quiet', 'InstallAllUsers=0', 'PrependPath=1', 'Include_launcher=1', 'Include_test=0'], text: 'the installer of Python ' + PYTHON_VERSION + ' from ' + download.url + ' (for this user, without questions)' });
        return plans;
    }
    if (platform === 'darwin') {
        if (run('brew', ['--version']).ok) plans.push({ command: 'brew', args: ['install', 'python@3.12'], text: 'brew install python@3.12' });
        const download = PYTHON_DIRECT.darwin();
        plans.push({ download, command: 'sudo', args: ['installer', '-pkg', 'FILE', '-target', '/'], text: 'the package of Python ' + PYTHON_VERSION + ' from ' + download.url + '   (asks for your password)' });
        return plans;
    }
    if (run('apt-get', ['--version']).ok) plans.push({ command: 'sudo', args: ['apt-get', 'install', '-y', 'python3', 'python3-venv', 'python3-pip'], text: 'sudo apt-get install -y python3 python3-venv python3-pip   (asks for your password)' });
    if (run('dnf', ['--version']).ok) plans.push({ command: 'sudo', args: ['dnf', 'install', '-y', 'python3', 'python3-pip'], text: 'sudo dnf install -y python3 python3-pip   (asks for your password)' });
    return plans;
}

/** The first way, or null with what to do by hand (as until v0.8.15.148; kept for the tests of 147). */
function pythonInstallPlan(options = {}) {
    const plans = pythonInstallPlans(options);
    if (plans.length) return plans[0];
    return { command: null, manual: 'Install Python 3.10 to 3.13 with its venv module from your distribution, then run this again.' };
}

/**
 * v0.8.15.151 (on Windows `import torch` failed with WinError 1114 on c10.dll): PyTorch 2.9 and later
 * are built with MSVC 14.42, and c10.dll fails to start with an older Microsoft Visual C++ runtime (msvcp140.dll before
 * 14.40, or no vcruntime140_threads.dll). The runtime of System32 is read here; when it is older or missing, Microsoft's
 * installer (aka.ms/vc14) is fetched, run only with a valid signature, quietly and with administrator rights (Windows asks).
 */
const VC_RUNTIME_MIN = [14, 40];
const VC_RUNTIME_OK_EXIT = [0, 1638, 3010]; // done; a newer one is there; done, a restart finishes it
function vcRedist(arch = process.arch) {
    const name = arch === 'arm64' ? 'vc_redist.arm64.exe' : 'vc_redist.x64.exe';
    return { url: 'https://aka.ms/vc14/' + name, name, signature: 'authenticode' };
}

/** "<version of msvcp140.dll>" (with " no-threads" when vcruntime140_threads.dll is missing), or null when it cannot be read. */
function vcRuntimeVersion({ capture = runCapture } = {}) {
    return capture('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        "$d = Join-Path $env:SystemRoot 'System32'; $f = Join-Path $d 'msvcp140.dll'; if (-not (Test-Path -LiteralPath $f)) { exit 1 }; "
        + "$v = (Get-Item -LiteralPath $f).VersionInfo; $t = if (Test-Path -LiteralPath (Join-Path $d 'vcruntime140_threads.dll')) { '' } else { ' no-threads' }; "
        + "'{0}.{1}.{2}.{3}{4}' -f $v.FileMajorPart, $v.FileMinorPart, $v.FileBuildPart, $v.FilePrivatePart, $t"]);
}

/** Whether the runtime read by vcRuntimeVersion is new enough for PyTorch. */
function vcRuntimeCurrent(text) {
    const match = /^(\d+)\.(\d+)\.\d+\.\d+$/u.exec(String(text || '').trim());
    if (!match) return false;
    const major = Number(match[1]), minor = Number(match[2]);
    return major > VC_RUNTIME_MIN[0] || (major === VC_RUNTIME_MIN[0] && minor >= VC_RUNTIME_MIN[1]);
}

/** The pip arguments of PyTorch: CUDA wheels on Windows with a GPU, CPU wheels on Linux without one (PyPI's default is CUDA there). */
function torchInstall(platform, gpu) {
    if (platform === 'win32' && gpu) return { args: ['install', 'torch', '--index-url', PYTORCH_INDEX.cuda], text: 'PyTorch for CUDA (about 2.5 GB)' };
    if (platform === 'linux' && !gpu) return { args: ['install', 'torch', '--index-url', PYTORCH_INDEX.cpu], text: 'PyTorch for the CPU (about 200 MB)' };
    if (platform === 'linux') return { args: ['install', 'torch'], text: 'PyTorch for CUDA (about 2.5 GB)' };
    return { args: ['install', 'torch'], text: platform === 'darwin' ? 'PyTorch (about 100 MB)' : 'PyTorch for the CPU (about 200 MB)' };
}

/**
 * The launch.json entry: start-all starts the server with the venv's Python (pythonw on Windows: no window), asks /health
 * (it answers once the model is loaded), and stop-all ends the process. No absolute path of the deployment is in it.
 */
function launchEntry(platform, bind, port, keyFile, gpu) {
    const folder = '${local}/' + SERVER_FOLDER;
    const python = platform === 'win32' ? folder + '/venv/Scripts/pythonw.exe' : folder + '/venv/bin/python';
    return {
        label: 'BGE-M3 sparse server', dir: SERVER_FOLDER,
        start: [{ command: python, args: ['${local}/setup/' + SERVER_FILE, '--host', bind, '--port', String(port), '--log', folder + '/server.log', '--pid', folder + '/server.pid', ...(keyFile ? ['--key-file', folder + '/api-key'] : [])], env: { HF_HOME: folder + '/hf-cache', ...gpuEnv(gpu) } }],
        health: 'http://127.0.0.1:' + port + '/health',
        stop: { kind: 'process' },
    };
}

/**
 * How the server is started now and by start-all (bind = 127.0.0.1, or 0.0.0.0 with --lan): the steps { launch: entry }
 * (launch.json written) and { start: entry } (started as start-all starts it); and notes (the server started before is stopped
 * earlier, by stopOldServer). Nothing of it is run here.
 */
function servicePlan({ platform = process.platform, bind, port, keyFile = false, gpu } = {}) {
    const entry = launchEntry(platform, bind, port, keyFile, gpu); // v0.8.19.200: gpu
    return { steps: [
        { text: 'have start-all start it and stop-all stop it: ' + launch.LAUNCH_FILE + ' "' + LAUNCH_KEY + '"', launch: entry },
        { text: 'start the server', start: entry },
    ], notes: [] };
}

/** POST {base}/embed_sparse as a Character sends it; the number of weighted tokens and the time, or an Error. */
async function checkSparse(base, fetchImpl = fetch, key = '') {
    const started = Date.now();
    const response = await require('./long-fetch.js').withoutNodeLimits(fetchImpl)(base + '/embed_sparse', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) },
        body: JSON.stringify({ model: 'bge-m3', input: ['Yaori sparse check'] }),
        signal: AbortSignal.timeout(300000),
    });
    const text = await response.text();
    if (response.status === 401) throw new Error('HTTP 401: the server needs its key: set ' + KEY_ENV + ' to it and run this again');
    if (!response.ok) throw new Error('HTTP ' + response.status + ': ' + text.slice(0, 300));
    const tokens = Object.keys(sparseWeights(text)).length;
    if (!tokens) throw new Error('the answer weighted no token of the test text');
    return { tokens, ms: Date.now() - started };
}

/** T54 (R24): the weights of the server's answer to the one test text, in the shape of SPARSE-EMBEDDING-API (anything else throws). */
function sparseWeights(text) {
    let body;
    try { body = JSON.parse(text); } catch { throw new Error('the answer is not JSON: ' + text.slice(0, 300)); }
    const item = body && Array.isArray(body.data) && body.data.length === 1 ? body.data[0] : null;
    const weights = item && item.index === 0 && item.weights && typeof item.weights === 'object' && !Array.isArray(item.weights) ? item.weights : null;
    const valid = weights && Object.entries(weights).every(([token, weight]) => /^(?:0|[1-9]\d{0,9})$/u.test(token) && Number(token) <= 4294967295
        && typeof weight === 'number' && Number.isFinite(weight) && weight > 0 && Math.fround(weight) > 0 && Number.isFinite(Math.fround(weight)));
    if (!valid) throw new Error('the answer is not in the shape of SPARSE-EMBEDDING-API: ' + text.slice(0, 300));
    return weights;
}

/** T73 (R13): its /health within 3 seconds (local-server-setup.js answersHealth). */
function healthy(base, fetchImpl = fetch) { return answersHealth(base, fetchImpl, 3000); }

function screenSteps(base) {
    return [
        'To use it in Yaori (Akane Chat, Heaven\'s Door or Gold Experience):',
        '  1. Open the Character\'s "Edit", then "Details" of its AI model.',
        '  2. At the bottom, under "Embedding model", uncheck "Use the default".',
        '  3. In the row "BGE-M3 sparse", enter the server URL ' + base + ' and check the row.',
        '  4. Press "Check connection", then save. The Character uses it from its next start.',
    ];
}

/**
 * The whole setup. `deps` replaces the outside world in the tests: platform, env, interactive, ask, log, logError, run,
 * capture, runShown, startDetached, fetch, sleep, exists, interfaces, writeFile, copyFile, mkdir, readFile, kill, serverDir,
 * serverWaitMs, uid.
 * v0.8.19.94 (the next ten most complex functions to 20 or less, by meaning; main was 103): its steps are
 * functions of their own, in the order and with the effects of the one function before; each step answers the exit code
 * when the setup ends there (null: go on).
 * @returns {Promise<number>} the exit code
 */
async function main(argv, deps = {}) {
    const io = sparseIo(deps);
    let options;
    try {
        options = parseArgs(argv);
    } catch (error) {
        io.logError('ERROR: ' + error.message);
        return 2;
    }
    const setup = { options, files: layout(io.platform, io.localDir), base: 'http://127.0.0.1:' + options.port, lan: [], networks: [], givenKey: '', key: '', python: null, pythonPlans: [], pythonPlan: null, gpu: false, torch: null, target: null };
    for (const step of [sparseLan, readKey, findPythonOrPlan]) {
        const code = step(setup, io, deps);
        if (code !== null) return code;
    }
    describeSparseSetup(setup, io);
    for (const step of [confirmSparseSetup, installPython, installPackages, installVcRuntime, stopOldServer, prefetchModel, startSparseServer, checkSparseServer]) {
        const code = await step(setup, io, deps);
        if (code !== null) return setup.before ? backToBefore(setup, io, deps, code) : code;
    }
    reportSparseSetup(setup, io);
    return 0;
}

/** The version of FlagEmbedding in BGE-M3 sparse's environment (its dist-info folder), or null. */
function flagEmbeddingHere(venv) {
    const found = (dir, depth) => {
        let names;
        try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
        const own = names.find((one) => one.isDirectory() && /^flagembedding-[\d.]+\.dist-info$/iu.test(one.name));
        if (own) return /-([\d.]+)\.dist-info$/u.exec(own.name)[1];
        return depth ? names.filter((one) => one.isDirectory()).reduce((hit, one) => hit || found(path.join(dir, one.name), depth - 1), null) : null;
    };
    return found(venv, 4);
}

/** v0.8.19.94 (from main): what the setup does to the world, from `deps` (the tests give their own) or the real ones. */
function sparseIo(deps) {
    const own = sparseProcessIo(deps);
    return { ...own, ...sparseWorldIo(deps, own) };
}
/**
 * T311 (--upgrade, the window's update): the newest FlagEmbedding did not work: the version that was there before installed again
 * and the server started with it, so that it works as before; the run's code stays the failure's (not updated).
 */
async function backToBefore(setup, io, deps, code, steps = [stopOldServer, startSparseServer, checkSparseServer]) {
    io.logError('The newest FlagEmbedding does not work: going back to ' + setup.before + '.');
    if (!io.shown(setup.files.python, ['-m', 'pip', 'install', 'FlagEmbedding==' + setup.before, '--disable-pip-version-check']).ok) return code;
    for (const step of steps) if ((await step(setup, io, deps)) !== null) return code;
    io.log('BGE-M3 sparse works again with FlagEmbedding ' + setup.before + '.');
    return code;
}

/** this process: the OS, its folders, its output and the programs it runs */
function sparseProcessIo(deps) {
    return {
        platform: deps.platform || process.platform,
        env: deps.env || process.env,
        ...consoleLines(deps),
        quiet: deps.run || runQuiet,
        capture: deps.capture || runCapture,
        shown: deps.runShown || runShown,
        localDir: deps.localDir || LOCAL_DIR,
    };
}

/** the network, the files, the processes, the user's answer and the server started and written down */
function sparseWorldIo(deps, own) {
    const { localDir, logError } = own;
    return {
        fetchImpl: deps.fetch || fetch,
        sleep: deps.sleep || delay,
        exists: deps.exists || fs.existsSync,
        writeFile: deps.writeFile || ((file, content, mode) => { writeWithFolder(file, content, mode ? { mode } : undefined); if (mode) fs.chmodSync(file, mode); }),
        readFile: deps.readFile || ((file) => fs.readFileSync(file, 'utf8')),
        interactive: deps.interactive !== undefined ? deps.interactive : Boolean(process.stdin.isTTY),
        askUser: deps.ask || ask,
        waitMs: deps.serverWaitMs || 600000,
        ...launchTools(deps, { localDir, launchKey: LAUNCH_KEY, logError, node: process.execPath }), // T73 (R13): the one way
    };
}

/** --lan: this PC's LAN addresses (one is needed) and networks */
function sparseLan(setup, io, deps) {
    const target = lanTarget(setup.options.lan, deps.interfaces, 'the server', io.logError); // R13: local-server-setup.js
    if (!target) return 1;
    setup.lan = target.lan;
    setup.networks = target.networks;
    return null;
}

/**
 * v0.8.15.149 (4.3): a key given now (BGE_M3_SPARSE_API_KEY) is kept in the key file, readable by this user only; a key
 * file from before stays in use (deleting it, and running this again, drops the key). v0.8.15.150 (SEC149-01): a key file
 * that is there but gives no key is an error, not "no key". v0.8.15.156 (E151-03 of the efficiency review of v0.8.15.151):
 * it is read here, before anything is installed or downloaded; the key file is written after "Go on?".
 */
function readKey(setup, io) {
    const { files } = setup;
    setup.givenKey = String(io.env[KEY_ENV] || '').trim();
    setup.key = setup.givenKey;
    if (!setup.key && io.exists(files.keyFile)) {
        try { setup.key = storedFile.requiredStoredText(files.keyFile, io.readFile).split(/\r?\n/u)[0].trim(); }
        catch (error) { io.logError('ERROR: ' + error.message + '. Correct the key file, or delete it to run without a key, then run this again.'); return 1; }
        if (!setup.key) { io.logError('ERROR: The key file ' + files.keyFile + ' has no key on its first line. Write the key in it, or delete it to run without a key, then run this again.'); return 1; }
    }
    return null;
}

/** Python 3.10 to 3.13 (or how to install it); an NVIDIA GPU, and the PyTorch for it */
function findPythonOrPlan(setup, io, deps) {
    const { platform, env, capture, exists, quiet } = io;
    setup.python = findPython({ platform, env, capture, exists });
    setup.pythonPlans = setup.python ? [] : pythonInstallPlans({ platform, run: quiet, arch: deps.arch });
    setup.pythonPlan = setup.pythonPlans[0] || null;
    if (!setup.python && !setup.pythonPlan) { io.logError('ERROR: Python 3.10 to 3.13 was not found. Install Python 3.10 to 3.13 with its venv module from your distribution, then run this again.'); return 1; }
    setup.gpu = !setup.options.cpu && quiet('nvidia-smi', ['-L']).ok;
    setup.torch = torchInstall(platform, setup.gpu);
    return null;
}

/** what the setup will do, said before it is asked */
function describeSparseSetup(setup, io) {
    const { options, files, python, pythonPlan, pythonPlans, torch, gpu } = setup;
    const log = io.log;
    log('Yaori: BGE-M3 sparse server setup' + (options.lan ? ', for the LAN' : ''));
    log('');
    log('This will:');
    if (pythonPlan) log('  - install Python: ' + pythonPlans.map((item) => item.text).join('; if that fails, '));
    else log('  - use Python ' + python.version + ' (' + [python.command, ...python.args].join(' ') + ')');
    log('  - make its own Python environment in ' + files.venv);
    log('  - install ' + torch.text + ' and ' + FLAG_EMBEDDING + (gpu ? ' (an NVIDIA GPU was found)' : ''));
    if (io.platform === 'win32') log('  - install the Microsoft Visual C++ runtime when it is older than ' + VC_RUNTIME_MIN.join('.') + ' (PyTorch needs it; Windows asks for administrator rights)');
    log('  - download the model ' + MODEL + ' (about 2.3 GB, from Hugging Face)');
    log('  - start the server on port ' + options.port + ' now and at each sign-in, and check ' + setup.base + '/embed_sparse');
    if (options.lan) {
        log('  - let the other PCs of the LAN (' + (io.platform === 'win32' ? 'the local subnet' : setup.networks.join(', ')) + ') use it: it listens on every address,');
        log('    and the firewall is opened to the LAN only. Without ' + KEY_ENV + ' it has no key: every PC of the LAN can use it.');
    }
}

/** --yes, or the user's "y" (nothing is changed without one) */
async function confirmSparseSetup(setup, io) {
    if (!setup.options.yes) {
        if (!io.interactive) {
            io.logError('Nothing was changed: run it again with --yes to go on without being asked.');
            return 1;
        }
        const answer = String(await io.askUser('Go on? [y/N]: ')).trim().toLowerCase();
        if (answer !== 'y' && answer !== 'yes') { io.log('Cancelled. Nothing was changed.'); return 1; }
    }
    io.log('');
    return null;
}

/** Python installed the ways planned, one after another until it is found (a downloaded installer only with its publisher's signature) */
async function installPython(setup, io, deps) {
    const { pythonPlans } = setup;
    if (!setup.pythonPlan) return null;
    const { platform, env, capture, exists, quiet, shown, log, logError } = io;
    const download = deps.download || ((url, name) => downloadFile(url, name, io.fetchImpl));
    const verify = deps.signatureValid || ((kind, target) => signatureValid(kind, target, quiet));
    for (const item of pythonPlans) {
        log('Installing Python: ' + item.text);
        let file = null;
        if (item.download) {
            try {
                log('Downloading ' + item.download.url + ' ...');
                file = await download(item.download.url, item.download.name);
            } catch (error) {
                logError('Could not download it: ' + error.message);
                continue;
            }
            if (!verify(item.download.signature, file)) { logError('The downloaded installer has no valid signature of its publisher, so it was not run: ' + file); continue; }
        }
        const command = item.command === 'FILE' ? file : item.command;
        const args = item.args.map((arg) => (arg === 'FILE' ? file : arg));
        if (!shown(command, args, item.shell ? { shell: true } : {}).ok) { logError('This way of installing Python failed (see the messages above).'); continue; }
        await waitUntil(() => Boolean(setup.python = findPython({ platform, env, capture, exists })), { timeoutMs: 60000, intervalMs: 2000, sleep: io.sleep });
        if (setup.python) break;
        logError('Python was installed this way but was not found.');
    }
    if (!setup.python) { logError('ERROR: Python could not be installed (' + pythonPlans.length + ' way' + (pythonPlans.length > 1 ? 's' : '') + ' tried). Install Python 3.12 from https://www.python.org/downloads/ and run this again.'); return 1; }
    log('Python: ' + setup.python.version + ' (' + [setup.python.command, ...setup.python.args].join(' ') + ')');
    log('');
    return null;
}

/**
 * T307 (pip continues a broken download of a wheel only within the same run, and a download from the index that breaks near its end
 * stays broken: pip keeps nothing of it for the next run): the wheels pip would install (its --dry-run --report, which reads only their metadata),
 * downloaded by downloads.js (continued from what an earlier run left, the SHA-256 the index publishes checked), then installed from
 * that folder; the folder is removed once they are in. null when pip cannot say which wheels (an older pip, a package that is no
 * wheel): pip downloads them itself then. Resolves to true (installed), false (failed: said) or null.
 */
async function torchFromWheels(setup, io, deps) {
    const { files, torch } = setup;
    const [verb, ...rest] = torch.args;
    fs.rmSync(files.report, { force: true });
    if (!io.shown(files.python, ['-m', 'pip', verb, ...rest, '--dry-run', '--quiet', '--report', files.report, '--disable-pip-version-check']).ok || !io.exists(files.report)) return null;
    let wheels;
    try { wheels = reportWheels(storedFile.requiredStoredObject(files.report, io.readFile)); } // R10: the one entry
    catch (error) { io.log('Note: pip\'s list of the wheels could not be read (' + error.message + '); pip downloads them itself.'); return null; }
    finally { fs.rmSync(files.report, { force: true }); }
    if (wheels && !wheels.length) return true; // pip has nothing to install: PyTorch is in the environment
    if (!wheels) { io.log('Note: pip\'s list names a file that is no wheel with its SHA-256; pip downloads them itself.'); return null; }
    fs.mkdirSync(files.wheels, { recursive: true });
    const download = deps.downloadWheel || downloads.downloadFile;
    for (const wheel of wheels) {
        const file = path.join(files.wheels, wheel.name);
        if (io.exists(file)) continue; // whole and checked by an earlier run
        io.log('Downloading ' + wheel.name + ' ...');
        const error = await wheelFromSources(wheel, file, io, download);
        if (error) {
            io.logError('ERROR: ' + error.message);
            io.logError('Run this again: the download continues where it stopped (' + files.wheels + ').');
            return false;
        }
    }
    io.log('Installing ' + torch.text + ' from the downloaded files ...');
    if (!io.shown(files.python, ['-m', 'pip', verb, '--no-index', '--find-links', files.wheels, ...requirementsOf(rest), '--disable-pip-version-check']).ok) return false;
    fs.rmSync(files.wheels, { recursive: true, force: true });
    return true;
}
/**
 * T307 (a PC that could not reach PyTorch's Cloudflare R2 storage, download-r2.pytorch.org, which its index links to, three times
 * over): the places a wheel is at: its own, then the same path on download.pytorch.org (PyTorch's other storage, the same file:
 * its SHA-256 is checked either way).
 */
const PYTORCH_MIRRORS = Object.freeze({ 'download-r2.pytorch.org': 'download.pytorch.org' });
function wheelSources(url) {
    const parsed = new URL(url);
    const other = PYTORCH_MIRRORS[parsed.hostname];
    return other ? [url, url.replace('//' + parsed.hostname + '/', '//' + other + '/')] : [url];
}
/** T307: a wheel downloaded from its places in turn (a part already here is continued from the next one); the last error, or null. */
async function wheelFromSources(wheel, file, io, download) {
    let last = null;
    for (const [index, url] of wheelSources(wheel.url).entries()) {
        if (index > 0) io.log('Note: ' + new URL(wheel.url).hostname + ' did not give it (' + last.message + '); trying ' + new URL(url).hostname + ' ...');
        try { await download(url, file, { sha256: wheel.sha256, onProgress: downloads.progressLogger(io.log) }); return null; }
        catch (error) { last = error; }
    }
    return last;
}
/** T307: the packages named in pip's arguments (not an option, not an option's value): ['torch'] of ['torch', '--index-url', <url>]. */
function requirementsOf(args) { return args.filter((arg, i) => !arg.startsWith('--') && !(args[i - 1] || '').startsWith('--')); }
/** T307: the wheels of pip's report ({ name, url, sha256 } each; none when pip has nothing to install), or null when one is not a wheel with its SHA-256. */
function reportWheels(report) {
    if (!Array.isArray(report.install)) return null; // not pip's report of what it installs
    const items = report.install;
    const wheels = items.map((item) => {
        const info = item && item.download_info ? item.download_info : {};
        const url = String(info.url || '').split('#')[0];
        const sha256 = info.archive_info && info.archive_info.hashes ? info.archive_info.hashes.sha256 : null;
        return { name: decodeURIComponent(url.split('/').pop() || ''), url, sha256 };
    });
    return wheels.every((wheel) => /^https:\/\//u.test(wheel.url) && /\.whl$/u.test(wheel.name) && wheel.sha256) ? wheels : null;
}

/** its own Python environment, then pip, PyTorch and FlagEmbedding in it */
async function installPackages(setup, io, deps = {}) {
    const { files, python, torch } = setup;
    if (!io.exists(files.python)) {
        io.log('Making the Python environment ' + files.venv + ' ...');
        if (!io.shown(python.command, [...python.args, '-m', 'venv', files.venv]).ok || !io.exists(files.python)) {
            io.logError('ERROR: Could not make the Python environment.' + (io.platform === 'linux' ? ' Install the venv module of Python (for example: sudo apt-get install python3-venv) and run this again.' : ' See the messages above.'));
            return 1;
        }
    }
    const pip = (args, text) => {
        io.log(text);
        return io.shown(files.python, ['-m', 'pip', ...args, '--disable-pip-version-check']).ok;
    };
    const torchInstalled = async () => {
        io.log('Installing ' + torch.text + ' ...');
        const fromWheels = await torchFromWheels(setup, io, deps); // T307
        return fromWheels === null ? pip(torch.args, 'pip downloads it itself ...') : fromWheels;
    };
    const upgrade = Boolean(setup.options?.upgrade); // T311: an update's run (--upgrade)
    setup.before = upgrade ? flagEmbeddingHere(files.venv) : null; // the version to go back to
    const flag = upgrade ? ['install', '--upgrade', FLAG_EMBEDDING] : ['install', FLAG_EMBEDDING];
    if (!pip(['install', '--upgrade', 'pip'], 'Updating pip ...') || !(await torchInstalled()) || !pip(flag, 'Installing ' + FLAG_EMBEDDING + ' ...')) {
        io.logError('ERROR: Installing the Python packages failed. See the messages above.');
        return 1;
    }
    return null;
}

/** Windows: the Microsoft Visual C++ runtime PyTorch needs, installed when older (its installer only with Microsoft's signature) */
async function installVcRuntime(setup, io, deps) {
    if (io.platform !== 'win32') return null;
    const { log, logError, shown, quiet } = io;
    const readRuntime = deps.vcRuntime || (() => vcRuntimeVersion({ capture: io.capture }));
    const runtime = readRuntime();
    if (vcRuntimeCurrent(runtime)) return null;
    const redist = vcRedist(deps.arch);
    const manual = ' Install it from ' + redist.url + ' (Microsoft Visual C++ Redistributable), then run this again.';
    log('');
    log('The Microsoft Visual C++ runtime of this PC is ' + (runtime ? runtime.trim() : 'not there') + '; PyTorch needs ' + VC_RUNTIME_MIN.join('.') + ' or later.');
    log('Installing it (Windows asks for administrator rights) ...');
    const download = deps.download || ((url, name) => downloadFile(url, name, io.fetchImpl));
    const verify = deps.signatureValid || ((kind, target) => signatureValid(kind, target, quiet));
    let file;
    try {
        log('Downloading ' + redist.url + ' ...');
        file = await download(redist.url, redist.name);
    } catch (error) {
        logError('ERROR: Could not download it: ' + error.message + '.' + manual);
        return 1;
    }
    if (!verify(redist.signature, file)) { logError('ERROR: The downloaded installer has no valid signature of its publisher, so it was not run: ' + file + '.' + manual); return 1; }
    const done = shown('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        "$p = Start-Process -FilePath $env:YAORI_INSTALLER -ArgumentList '/install','/quiet','/norestart' -Verb RunAs -Wait -PassThru; exit $p.ExitCode"],
    { env: { ...process.env, YAORI_INSTALLER: file } });
    const after = readRuntime();
    if (!VC_RUNTIME_OK_EXIT.includes(done.status) || !vcRuntimeCurrent(after)) {
        logError('ERROR: The Microsoft Visual C++ runtime could not be installed (exit code ' + done.status + ', now ' + (after ? after.trim() : 'not there') + ').' + manual);
        return 1;
    }
    log('The Microsoft Visual C++ runtime: ' + after.trim() + (done.status === 3010 ? ' (Windows wants a restart to finish it; the server may work only after it)' : ''));
    return null;
}

/**
 * The server this setup started before stopped before the model is loaded here (a run again, for example to open it to the LAN):
 * with it running, the model was in memory twice and the load ran out of memory.
 */
async function stopOldServer(setup, io) {
    const earlier = require('./llama-server-setup.js').earlierEntry(io); // T73 (R13): the one read of the earlier entry
    if (!earlier) return null;
    io.log('  - stop the server started before, if it runs');
    await io.stopEntry(earlier); // the one stop (local-launch.js): its recorded processes, numbers from before this PC started left out
    setup.stopped = earlier; // started again if the model then cannot be loaded (prefetchModel)
    return null;
}
/** A failed load ends the setup: the server stopped for it (stopOldServer) is started again as it was, as llama-server's setups put the earlier one back. */
function failedLoad(setup, io) {
    if (!setup.stopped) return 1;
    io.startEntry(setup.stopped);
    io.logError('The server started before was started again as it was.');
    return 1;
}

/** the model downloaded (the first time only) and loaded once, to see that it loads */
function prefetchModel(setup, io) {
    const { files } = setup;
    io.log('');
    io.log('Downloading the model ' + MODEL + ' into ' + files.hfHome + ' (the first time only; about 2.3 GB) ...');
    // v0.8.19.202: on the GPU chosen for the server (gpuEnv). The model is loaded and used once here, and without it PyTorch
    // took its first GPU: a setup for a GPU with room failed when that first GPU was full.
    const loaded = io.shown(files.python, [files.server, '--prefetch'], { env: { ...io.env, HF_HOME: files.hfHome, ...gpuEnv(setup.options.gpu) } });
    if (loaded.status === PREFETCH_NO_MEMORY) {
        io.logError('ERROR: This PC did not have the memory free to load the model. Quit programs that use much memory, or let Ollama free the models it keeps loaded, then run this again.');
        return failedLoad(setup, io);
    }
    if (!loaded.ok) {
        io.logError('ERROR: The model could not be downloaded or loaded. See the messages above (Hugging Face must be reachable).');
        return failedLoad(setup, io);
    }
    io.log('');
    return null;
}

/** the key file written (the key was read and checked before the setup began, v0.8.15.156), then the service's and the firewall's steps */
async function startSparseServer(setup, io) {
    const { options, files } = setup;
    const bind = options.lan ? '0.0.0.0' : '127.0.0.1';
    if (setup.givenKey) io.writeFile(files.keyFile, setup.givenKey + '\n', 0o600);
    if (setup.key) io.log('  - the server needs the key of ' + KEY_ENV + ' (kept in ' + files.keyFile + ', readable by this user only)');
    setup.service = servicePlan({ platform: io.platform, bind, port: options.port, keyFile: Boolean(setup.key), gpu: options.gpu });
    setup.firewall = options.lan ? firewallPlan({ platform: io.platform, port: options.port, networks: setup.networks, ruleName: FIREWALL_RULE, run: io.quiet }) : { steps: [], notes: [] };
    for (const step of [...setup.service.steps, ...setup.firewall.steps]) {
        const code = await runServiceStep(step, setup, io);
        if (code !== null) return code;
    }
    return null;
}

/** one step of the service or the firewall (launch.json, started, or a command; a firewall rule verified) */
async function runServiceStep(step, setup, io) {
    const { files, base, options } = setup;
    io.log('  - ' + step.text);
    if (step.launch) { io.writeLaunch(step.launch); return null; }
    if (step.start) { io.startEntry(step.start); return null; }
    const error = stepError(step, io.shown(step.command, step.args, {}), io.quiet, ruleRefused(options.port)); // T73 (R13): the one judge
    if (error) io.logError(error);
    return error ? 1 : null;
}

/** the server answering (on the LAN with --lan) after loading the model, and a sparse embedding from it */
async function checkSparseServer(setup, io) {
    const { options, files } = setup;
    io.log('');
    io.log('Waiting for the server to load the model (up to ' + Math.round(io.waitMs / 60000) + ' minutes) ...');
    const target = options.lan ? 'http://' + setup.lan[0].address + ':' + options.port : setup.base;
    setup.target = target;
    if (!(await waitUntil(() => healthy(target, io.fetchImpl), { timeoutMs: io.waitMs, intervalMs: 2000, sleep: io.sleep }))) {
        io.logError('ERROR: The server does not answer at ' + target + '. Its log is ' + files.log);
        return 1;
    }
    let result;
    try {
        result = await checkSparse(target, io.fetchImpl, setup.key);
    } catch (error) {
        io.logError('ERROR: The check failed: ' + error.message + ' (the server\'s log: ' + files.log + ')');
        return 1;
    }
    io.log('Works' + (options.lan ? ' on the LAN' : '') + ': BGE-M3 sparse at ' + target + ' (' + result.tokens + ' tokens weighted, ' + result.ms + ' ms)');
    return null;
}

/** the notes, where its files are, and what to do on the Yaori PC */
function reportSparseSetup(setup, io) {
    const { options, files, lan, target } = setup;
    const log = io.log;
    for (const note of [...setup.service.notes, ...setup.firewall.notes]) log('Note: ' + note);
    log('The server\'s files: ' + files.dir + ' (its log: ' + files.log + ')');
    log('');
    if (options.lan) {
        log('On the PC that runs Yaori:');
        log(require('./local-server-setup.js').checkFromAkaneChat(lan[0].address)); // v0.8.19.207 (was: setup-bge-m3-sparse --check)
        if (lan.length > 1) log('    (this PC has more than one LAN address: ' + lan.map((entry) => entry.address).join(', ') + '; use the one that PC reaches)');
    }
    for (const line of screenSteps(target)) log(line);
    if (options.lan) {
        log('');
        log('Give this PC a fixed address (for example a DHCP reservation in the router): if it changes, Yaori cannot reach the server.');
    }
}

module.exports = { NEED_MIB /* T309 */, flagEmbeddingHere, backToBefore, wheelSources, PREFETCH_NO_MEMORY, stopOldServer, prefetchModel,
    DEFAULT_PORT, MODEL, FLAG_EMBEDDING, FIREWALL_RULE, SERVER_FOLDER, LAUNCH_KEY, LOCAL_DIR, SERVER_FILE, PYTORCH_INDEX, KEY_ENV,
    parseArgs, takeGpu, gpuEnv, installDir, layout, findPython, pythonInstallPlan, pythonInstallPlans, PYTHON_VERSION, torchInstall, installPackages, launchEntry, servicePlan, checkSparse, screenSteps, main,
    VC_RUNTIME_MIN, vcRedist, vcRuntimeVersion, vcRuntimeCurrent,
};

if (require.main === module) {
    main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => {
        console.error('ERROR: ' + (error && error.message ? error.message : String(error)));
        process.exitCode = 1;
    });
}
