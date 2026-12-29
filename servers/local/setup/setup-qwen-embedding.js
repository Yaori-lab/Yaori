'use strict';
// v0.8.15.145 (a local LLM with Qwen, installed by a script by itself): sets up a local
// Qwen3-Embedding server for the Embedding model list of models.json (qwen3-embedding:0.6b / 4b / 8b, provider
// "openai-compatible"). It installs Ollama when it is missing (winget on Windows, Ollama's install.sh on Linux, Homebrew on
// macOS), starts it when it is not answering, downloads the model and checks POST {URL}/v1/embeddings the way a Character
// sends it. It changes nothing of Yaori: the URL is entered on the screen (the Qwen row of the Embedding model list).
// v0.8.15.146 (the local LLM is on another PC of the LAN, and the script does the setup): --lan, on the PC that
// runs Ollama, also lets the other PCs of the LAN use it (OLLAMA_HOST=0.0.0.0:<port> kept, Ollama restarted, the firewall
// opened to the LAN only). (--check <host>, a check of another PC from a command, until 0.8.19.207: Yaori's [Check the connection].)
// Run by Yaori's window "Add local AI models" (ui-backend.js; until 0.8.19.206 also by the commands of servers/local/command-line). Plain JavaScript, English console text only.
// v0.8.15.147: the helpers it shares with setup-bge-m3-sparse.js moved to local-server-setup.js (the same behaviour).
// v0.8.15.152 (an option that keeps the models in memory all the time and the speech model on a local LLM too):
// --keep-loaded keeps the models in memory (OLLAMA_KEEP_ALIVE=-1, kept for the next starts, Ollama restarted); the flow is
// one for a profile (EMBEDDING_PROFILE here; setup-local-llm.js gives the profile of the speech models).
const fs = require('node:fs');
const path = require('node:path');
const { OLLAMA_PORT, consoleLines, embeddingVector, fetchFailure, lanAddresses, lanTarget, firewallPlan, stepRun, stepError, ruleRefused, runQuiet, runShown, startDetached, downloadFile, signatureValid, delay, waitUntil, ask } = require('./local-server-setup.js');
const ollamaPull = require('./ollama-pull.js'); // T307
const launch = require('./local-launch.js'); // T73 (R13): its question whether a server answers
const place = require('./ollama-place.js'); // v0.8.19.168: Ollama's program and models inside the product
const LOCAL_DIR = path.resolve(__dirname, '..');

// T307: `huggingface` is Qwen's own GGUF of the same model on Hugging Face, the same file as Ollama's byte for byte (their SHA-256
// are one): the model is made from that one when Ollama's server does not give its files (ollama-pull.js madeFromAlternative).
/** T309: the GPU memory a size takes, as the window counts a model's (llm-catalog.js needMiB of its file). */
const { needMiB } = require('./llm-catalog.js');
const MODELS = Object.freeze({
    '0.6b': Object.freeze({ tag: 'qwen3-embedding:0.6b', label: 'Qwen3-Embedding 0.6B', dimensions: 1024, download: '639 MB', needMiB: needMiB({ sizeGB: 0.639 }) /* T309 */, huggingface: Object.freeze({ repo: 'Qwen/Qwen3-Embedding-0.6B-GGUF', quant: 'Q8_0' }) }),
    '4b': Object.freeze({ tag: 'qwen3-embedding:4b', label: 'Qwen3-Embedding 4B', dimensions: 2560, download: '2.5 GB', needMiB: needMiB({ sizeGB: 2.5 }) /* T309 */, huggingface: Object.freeze({ repo: 'Qwen/Qwen3-Embedding-4B-GGUF', quant: 'Q4_K_M' }) }),
    '8b': Object.freeze({ tag: 'qwen3-embedding:8b', label: 'Qwen3-Embedding 8B', dimensions: 4096, download: '4.7 GB', needMiB: needMiB({ sizeGB: 4.7 }) /* T309 */, huggingface: Object.freeze({ repo: 'Qwen/Qwen3-Embedding-8B-GGUF', quant: 'Q4_K_M' }) }),
});
const SIZES = Object.keys(MODELS);
const DEFAULT_SIZE = '0.6b';
const DEFAULT_HOST = 'http://127.0.0.1:' + OLLAMA_PORT;
const LINUX_INSTALL = 'curl -fsSL https://ollama.com/install.sh | sh';
const WINGET_ARGS = ['install', '--id', 'Ollama.Ollama', '-e', '--accept-source-agreements', '--accept-package-agreements'];
const DOWNLOAD_PAGE = 'https://ollama.com/download';
// v0.8.15.148: the official installers, fetched directly when winget, curl or Homebrew is missing or fails.
const DIRECT = Object.freeze({
    // v0.8.15.149: the Windows installer is run only with a valid Authenticode signature (security review 4.1).
    win32: Object.freeze({ url: 'https://ollama.com/download/OllamaSetup.exe', name: 'OllamaSetup.exe', args: ['/VERYSILENT', '/NORESTART', '/SUPPRESSMSGBOXES'], signature: 'authenticode' }),
    linux: Object.freeze({ url: 'https://ollama.com/install.sh', name: 'install.sh' }),
    darwin: Object.freeze({ url: 'https://ollama.com/download/Ollama-darwin.zip', name: 'Ollama-darwin.zip' }),
});
const FIREWALL_RULE = 'OllamaYaori';
// v0.8.15.157: Ollama's programs on Windows (the firewall asks about them; local-server-setup.js blockedProgramsScript).
// v0.8.15.160 (SA158-01 / SEC158-01): by their full paths: where Ollama's installer puts them, and the ollama found here.
function ollamaPrograms(env = process.env, ollama = null) {
    const dirs = [place.ollamaProgramDir(LOCAL_DIR), env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs', 'Ollama'), env.ProgramFiles && path.win32.join(env.ProgramFiles, 'Ollama')].filter(Boolean);
    const found = ollama && /[\\/]/u.test(ollama) ? [ollama, path.win32.join(path.win32.dirname(ollama), 'ollama app.exe')] : [];
    return [...new Set([...dirs.flatMap((dir) => [path.win32.join(dir, 'ollama.exe'), path.win32.join(dir, 'ollama app.exe')]), ...found])];
}
const SYSTEMD_DROP_IN = '/etc/systemd/system/ollama.service.d/akanechat-lan.conf';
// v0.8.15.152: the other settings of Ollama this setup keeps (--keep-loaded; setup-local-llm's context length).
const SETTINGS_DROP_IN = '/etc/systemd/system/ollama.service.d/akanechat-settings.conf';

/** --yes, --lan and --keep-loaded (also /y, /lan, /keep-loaded): set in `options`; false for any other argument. */
function takeSwitch(options, arg) {
    if (arg === '-y' || arg === '--yes' || arg === '/y') options.yes = true;
    else if (arg === '--lan' || arg === '/lan') options.lan = true;
    else if (arg === '--keep-loaded' || arg === '/keep-loaded') options.keepLoaded = true;
    else return false;
    return true;
}

/**
 * The size, --lan, --keep-loaded, --installer and --yes the window gives (ui-backend.js); an unknown argument is an error.
 * v0.8.19.208 (the commands are gone): no --help, --check, --host, --context (the context length is the profile's).
 */
function parseArgs(argv, profile = EMBEDDING_PROFILE) {
    const SIZES = profile.sizes;
    // v0.8.15.152: keepLoaded is there only when given, context only for a profile with it (the speech models).
    const options = { size: null, yes: false, lan: false, ...(profile.context ? { context: profile.defaultContext } : {}) };
    const value = (index, name, example) => {
        if (index + 1 >= argv.length || /^-/u.test(argv[index + 1])) throw new Error(name + ' needs a value, for example ' + example);
        return argv[index + 1];
    };
    for (let index = 0; index < argv.length; index++) {
        const arg = argv[index];
        const size = profile.sizeOf(arg);
        if (takeSwitch(options, arg)) continue;
        if (arg === '--installer' || arg === '/installer') { options.installer = value(index, '--installer', 'C:\\Users\\YourName\\Downloads\\OllamaSetup.exe'); index++; } // v0.8.15.153
        else if (SIZES.includes(size)) {
            if (options.size && options.size !== size) throw new Error('Give only one size: ' + SIZES.join(', '));
            options.size = size;
        } else throw new Error('Unknown argument: ' + arg + ' (sizes: ' + SIZES.join(', ') + ')');
    }
    return options;
}

/** This PC's Ollama, its base URL without a trailing slash: OLLAMA_HOST (as Ollama reads it), else 127.0.0.1:11434. (v0.8.19.208: no --host.) */
function serverUrl(env = process.env) {
    let value = String(env.OLLAMA_HOST || DEFAULT_HOST).trim();
    const scheme = /^https?:\/\//iu.test(value);
    if (!scheme) value = 'http://' + value;
    const url = new URL(value);
    // A server listening on every address is reached on this computer; "host" alone is Ollama's port 11434.
    if (url.hostname === '0.0.0.0' || url.hostname === '[::]') url.hostname = '127.0.0.1';
    if (!url.port && !scheme) url.port = String(OLLAMA_PORT);
    // An URL copied from the screen ends with /v1: the server is the part before it.
    return url.origin + url.pathname.replace(/\/+$/u, '').replace(/\/v1$/u, '');
}

function portOf(base) {
    const url = new URL(base);
    return Number(url.port || (url.protocol === 'https:' ? 443 : 80));
}

/** v0.8.19.168: the Windows installer's arguments: silent, into the product (Inno Setup's /DIR). */
function windowsInstallerArgs() { return [...DIRECT.win32.args, '/DIR=' + place.ollamaProgramDir(LOCAL_DIR)]; }
/** v0.8.19.168: the Ollama app on Windows: the product's, else where an earlier installer put it; null when neither is there. */
function ollamaApp(env, exists) {
    const apps = [path.win32.join(place.ollamaProgramDir(LOCAL_DIR), 'ollama app.exe'), env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama app.exe')];
    return apps.find((app) => app && exists(app)) || null;
}
/**
 * v0.8.19.168: the setting of where Ollama keeps its models: the product's servers/local/ollama/models (Windows and macOS; on
 * Linux Ollama's service runs as its own user, which may not write into the product: the GPUs' servers of start-all have it).
 */
function modelsSetting(platform) { return platform === 'linux' ? {} : { OLLAMA_MODELS: place.ollamaModelsDir(LOCAL_DIR) }; }
/** v0.8.19.168: with Ollama stopped, the models it kept in the user's folder move into the product. */
function moveModelsSteps(env, platform) {
    const home = place.homeModelsDir(env, platform);
    const to = place.ollamaModelsDir(LOCAL_DIR);
    return home && fs.existsSync(home) && platform !== 'linux' ? [{ text: 'move the models Ollama kept in ' + home + ' into ' + to + ' (an unfinished download is deleted)', moveModels: { from: home, to } }] : [];
}

/** ollama on PATH, else where the Windows installer and the macOS app put it. */
function findOllama({ platform = process.platform, env = process.env, run = runQuiet, exists = fs.existsSync } = {}) {
    if (run('ollama', ['--version']).ok) return 'ollama';
    for (const candidate of ollamaPlaces(platform, env)) {
        if (candidate && exists(candidate) && run(candidate, ['--version']).ok) return candidate;
    }
    return null;
}
/** T54 (R24, out of findOllama): where the Windows installer, the macOS app and Homebrew, or a Linux install put ollama. */
function ollamaPlaces(platform, env) {
    return platform === 'win32'
        ? [path.win32.join(place.ollamaProgramDir(LOCAL_DIR), 'ollama.exe'), // v0.8.19.168: the product's own first
            env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama.exe'),
            env.ProgramFiles && path.win32.join(env.ProgramFiles, 'Ollama', 'ollama.exe')]
        : platform === 'darwin'
            ? ['/usr/local/bin/ollama', '/opt/homebrew/bin/ollama', '/Applications/Ollama.app/Contents/Resources/ollama']
            : ['/usr/local/bin/ollama', '/usr/bin/ollama'];
}

/**
 * How Ollama is installed here, in the order they are tried (v0.8.15.148: each one failing, the next is tried): winget /
 * curl and Ollama's install.sh / Homebrew when they are there, then the official installer fetched directly from
 * ollama.com (OllamaSetup.exe run silently, install.sh run by sh, the macOS app unpacked into /Applications). Each is
 * { text, command, args, shell?, download?: { url, name } } (with `download`, the fetched file is the command's FILE).
 */
function installPlans({ platform = process.platform, run = runQuiet, installer = null } = {}) {
    const plans = [];
    // v0.8.15.153 (Ollama's installer at hand on this PC): an installer on this PC (--installer) is the only way
    // tried; it is run only with a valid signature as a downloaded one (Windows OllamaSetup.exe, macOS the app's zip; on
    // Linux Ollama's install.sh is run by sh).
    if (installer) {
        if (platform === 'win32') return [{ file: installer, signature: 'authenticode', command: 'FILE', args: windowsInstallerArgs(), text: 'the installer ' + installer + ' (given with --installer, run without questions) into ' + place.ollamaProgramDir(LOCAL_DIR) }];
        if (platform === 'darwin') return [{ file: installer, command: 'ditto', args: ['-xk', 'FILE', '/Applications'], verifyAfter: { kind: 'app', file: '/Applications/Ollama.app' }, then: { command: 'open', args: ['-a', 'Ollama'] }, text: 'the app ' + installer + ' (given with --installer) into /Applications' }];
        return [{ file: installer, command: 'sh', args: ['FILE'], text: 'Ollama\'s install.sh ' + installer + ' (given with --installer), run by sh   (asks for your password: it installs a system service)' }];
    }
    if (platform === 'win32') {
        // winget is an app alias, run through the shell; the command line is fixed text (no argument of the user).
        // v0.8.19.168: into the product (servers/local/ollama/program), not the system drive's %LOCALAPPDATA%
        const winget = [...WINGET_ARGS, '--location', '"' + place.ollamaProgramDir(LOCAL_DIR) + '"'].join(' ');
        if (run('winget --version', [], { shell: true }).ok) plans.push({ command: 'winget ' + winget, args: [], shell: true, text: 'winget ' + winget });
        plans.push({ download: DIRECT.win32, command: 'FILE', args: windowsInstallerArgs(), text: 'the installer from ' + DIRECT.win32.url + ' (run without questions) into ' + place.ollamaProgramDir(LOCAL_DIR) });
        return plans;
    }
    if (platform === 'darwin') {
        if (run('brew', ['--version']).ok) plans.push({ command: 'brew', args: ['install', 'ollama'], text: 'brew install ollama' });
        // v0.8.15.149: the unpacked app is opened only with a valid code signature.
        plans.push({ download: DIRECT.darwin, command: 'ditto', args: ['-xk', 'FILE', '/Applications'], verifyAfter: { kind: 'app', file: '/Applications/Ollama.app' }, then: { command: 'open', args: ['-a', 'Ollama'] }, text: 'the app from ' + DIRECT.darwin.url + ' into /Applications' });
        return plans;
    }
    if (run('curl', ['--version']).ok) plans.push({ command: 'sh', args: ['-c', LINUX_INSTALL], text: LINUX_INSTALL + '   (asks for your password: it installs a system service)' });
    else plans.push({ download: DIRECT.linux, command: 'sh', args: ['FILE'], text: 'Ollama\'s install.sh from ' + DIRECT.linux.url + ', run by sh   (asks for your password: it installs a system service)' });
    return plans;
}

/** The first plan, as until v0.8.15.147 (kept for the tests of 145 and 146). */
function installPlan(options = {}) { return installPlans(options)[0]; }

/**
 * v0.8.15.153: installs Ollama the ways of `plans` in turn (installPlans; the next when one fails) and returns where it is,
 * or null (said). Shared by setup-qwen-embedding and setup-local-llm (also --multi-gpu).
 */
async function installOllama(plans, io) {
    let ollama = null;
    for (const item of plans) {
        ollama = await installOllamaWay(item, io);
        if (ollama) break;
    }
    if (!ollama) io.logError('ERROR: Ollama could not be installed (' + plans.length + ' way' + (plans.length > 1 ? 's' : '') + ' tried). Install it from ' + DOWNLOAD_PAGE + ', then run this again.');
    return ollama;
}

/** T54 (R24): one way of installing Ollama (installPlans' item): its download, the publisher's signature, its run; where Ollama is then, or null (said). */
async function installOllamaWay(item, io) {
    const { platform, env, log, logError, quiet, shown, fetchImpl, sleep, exists } = io;
    log('Installing Ollama: ' + item.text);
    const file = await installerFile(item, io);
    if (file === undefined) return null;
    const verify = io.signatureValid || ((kind, target) => signatureValid(kind, target, quiet));
    if (!installerSigned(item, file, verify, logError)) return null;
    const command = item.command === 'FILE' ? file : item.command;
    const args = item.args.map((arg) => (arg === 'FILE' ? file : arg));
    if (!shown(command, args, item.shell ? { shell: true } : {}).ok) {
        logError('This way of installing Ollama failed (see the messages above).');
        return null;
    }
    if (item.verifyAfter && !verify(item.verifyAfter.kind, item.verifyAfter.file)) {
        logError('The unpacked app has no valid signature of its publisher, so it was not opened: ' + item.verifyAfter.file);
        return null;
    }
    if (item.then) shown(item.then.command, item.then.args, {});
    const ollama = await waitForOllama({ platform, env, run: quiet, exists, sleep });
    if (!ollama) logError('Ollama was installed this way but was not found.');
    return ollama;
}

/** T54 (R24): whether the installer of a way carries its publisher's valid signature, when the way names one (false: said). */
function installerSigned(item, file, verify, logError) {
    const signature = (item.download && item.download.signature) || item.signature;
    if (!signature || verify(signature, file)) return true;
    logError('The ' + (item.download ? 'downloaded ' : '') + 'installer has no valid signature of its publisher, so it was not run: ' + file);
    return false;
}

/** T54 (R24): the installer file of a way: downloaded when the way downloads (undefined when that failed: said), else its own file or null. */
async function installerFile(item, io) {
    if (!item.download) return item.file || null;
    const download = io.download || ((url, name) => downloadFile(url, name, io.fetchImpl));
    try {
        io.log('Downloading ' + item.download.url + ' ...');
        return await download(item.download.url, item.download.name);
    } catch (error) {
        io.logError('Could not download it: ' + error.message);
        return undefined;
    }
}

/** Ollama on PATH or where its installers put it, looked for again for up to `timeoutMs` (an installer may still be finishing). */
async function waitForOllama({ platform, env, run, exists, sleep, timeoutMs = 60000 }) {
    let found = null;
    await waitUntil(() => Boolean(found = findOllama({ platform, env, run, exists })), { timeoutMs, intervalMs: 2000, sleep });
    return found;
}

/** What OLLAMA_HOST listens on: every address (--lan), or this PC only (lanPlan's thisPcOnly). */
const LAN_BIND = Object.freeze({ false: '0.0.0.0:', true: '127.0.0.1:' });
/**
 * What --lan does on this platform (v0.8.15.146): the steps, each { text, command, args, input?, shell? } run in turn
 * (`detached` ones are started and not waited for), and notes. Nothing of it is run here. T305 (a change of the window's LAN
 * box sets the usable parts up again): with `thisPcOnly`, the same steps with OLLAMA_HOST=127.0.0.1:<port> and no firewall step
 * set an Ollama opened to the LAN before back to this PC only (closedToLan).
 */
function lanPlan({ platform = process.platform, port = OLLAMA_PORT, networks = [], run = runQuiet, exists = fs.existsSync, env = process.env, ollama = 'ollama', extraEnv = {}, capture, thisPcOnly = false } = {}) {
    const c = { platform, port, networks, run, exists, env, ollama, extraEnv, capture, bind: LAN_BIND[thisPcOnly] + port, firewall: !thisPcOnly, steps: [], notes: [] };
    if (platform === 'win32') return lanPlanWindows(c);
    if (platform === 'darwin') return lanPlanMac(c);
    return lanPlanLinux(c);
}

/** T54 (R24): lanPlan on Windows: OLLAMA_HOST kept, Ollama restarted, the firewall opened for the local subnet. */
function lanPlanWindows({ platform, port, networks, run, exists, env, ollama, extraEnv, capture, bind, firewall: open, steps, notes }) {
    steps.push({ text: 'keep OLLAMA_HOST=' + bind + ' for Ollama (setx)', command: 'setx', args: ['OLLAMA_HOST', bind] });
    steps.push({ text: 'stop Ollama to restart it', command: 'taskkill', args: ['/F', '/IM', 'ollama app.exe', '/IM', 'ollama.exe'], mayFail: true, quiet: true });
    const app = ollamaApp(env, exists);
    // v0.8.15.152: the settings this run keeps (--keep-loaded …) are given to the restarted Ollama too.
    if (app) steps.push({ text: 'start the Ollama app again (' + APP_NOTE + ')', command: app, args: [], detached: true, env: { ...extraEnv, OLLAMA_HOST: bind } });
    else steps.push({ text: 'start the Ollama server again', command: ollama, args: ['serve'], detached: true, env: { ...extraEnv, OLLAMA_HOST: bind } });
    // Allowed from the local subnet only, on private and domain networks (an administrator's approval is asked).
    // v0.8.15.157: and the rules that block Ollama changed first, when Windows has them (v0.8.15.161: the port taken out of them).
    if (!open) return { steps, notes };
    const firewall = firewallPlan({ platform, port, networks, ruleName: FIREWALL_RULE, run, programs: ollamaPrograms(env, ollama), ...(capture ? { capture } : {}) });
    return { steps: [...steps, ...firewall.steps], notes: [...notes, ...firewall.notes] };
}

/** T54 (R24): lanPlan on macOS: launchctl setenv and the app (or the Homebrew service, or a server) started again. */
function lanPlanMac({ run, exists, ollama, extraEnv, bind, firewall: open, steps, notes }) {
    steps.push({ text: 'set OLLAMA_HOST=' + bind + ' for apps started from now on (launchctl)', command: 'launchctl', args: ['setenv', 'OLLAMA_HOST', bind] });
    if (exists('/Applications/Ollama.app')) {
        steps.push({ text: 'quit the Ollama app', command: 'osascript', args: ['-e', 'quit app "Ollama"'], mayFail: true });
        steps.push({ text: 'open the Ollama app again', command: 'open', args: ['-a', 'Ollama'], delayMs: 2000 });
    } else if (run('brew', ['--version']).ok) {
        steps.push({ text: 'restart the Homebrew service of Ollama', command: 'brew', args: ['services', 'restart', 'ollama'] });
    } else {
        steps.push({ text: 'start the Ollama server', command: ollama, args: ['serve'], detached: true, env: { ...extraEnv, OLLAMA_HOST: bind } });
    }
    if (!open) return { steps, notes }; // back to this PC only: after a restart OLLAMA_HOST is not set (this PC only) either
    notes.push('launchctl setenv lasts until the Mac restarts: run this with --lan again after a restart.');
    notes.push('If macOS asks whether Ollama may accept incoming connections, allow it.');
    return { steps, notes };
}

/** T54 (R24): lanPlan on Linux: the systemd service of Ollama's install.sh gets a drop-in; without it, the server is started here. */
function lanPlanLinux({ platform, port, networks, run, ollama, extraEnv, bind, firewall: open, steps, notes }) {
    const who = open ? 'the other PCs of the LAN may use this Ollama' : 'this Ollama is used from this PC only';
    if (run('systemctl', ['cat', 'ollama.service']).ok) {
        steps.push({ text: 'make the folder of the service settings', command: 'sudo', args: ['mkdir', '-p', path.posix.dirname(SYSTEMD_DROP_IN)] });
        steps.push({ text: 'write ' + SYSTEMD_DROP_IN + ' (OLLAMA_HOST=' + bind + ')', command: 'sudo', args: ['tee', SYSTEMD_DROP_IN],
            input: '# Written by Yaori setup-qwen-embedding: ' + who + '.\n[Service]\nEnvironment="OLLAMA_HOST=' + bind + '"\n', quietOutput: true });
        steps.push({ text: 'reload the service settings', command: 'sudo', args: ['systemctl', 'daemon-reload'] });
        steps.push({ text: 'restart Ollama', command: 'sudo', args: ['systemctl', 'restart', 'ollama'] });
    } else {
        // T305: the server of this user running is stopped first (it was asked of the user before; another user's is not touched), then started with OLLAMA_HOST
        steps.push({ text: 'stop the Ollama server to restart it', command: 'pkill', args: ['-x', '-u', String(process.getuid()), 'ollama'], mayFail: true, quiet: true });
        steps.push({ text: 'start the Ollama server (OLLAMA_HOST=' + bind + ')', command: ollama, args: ['serve'], detached: true, env: { ...extraEnv, OLLAMA_HOST: bind }, delayMs: 1000 });
        if (open) notes.push('Without the systemd service the server runs until the PC restarts: start it with OLLAMA_HOST=' + bind + ' ollama serve, or run this with --lan again.');
    }
    if (!open) return { steps, notes };
    const firewall = firewallPlan({ platform, port, networks, ruleName: FIREWALL_RULE, run });
    return { steps: [...steps, ...firewall.steps], notes: [...notes, ...firewall.notes] };
}

/**
 * v0.8.15.152: how the other settings of this run (`settings`: OLLAMA_KEEP_ALIVE, OLLAMA_CONTEXT_LENGTH) are kept for the
 * next starts and given to Ollama now (it is restarted): Windows the user's environment (PowerShell's
 * SetEnvironmentVariable with the name and value in environment variables: setx might read the value -1 as an option)
 * and the app started again, macOS launchctl setenv
 * and the app opened again (until the Mac restarts), Linux a drop-in of the systemd service. `startEnv` is given to the
 * Ollama started here as well (OLLAMA_HOST with --lan, so that one restart does both). Nothing of it is run here.
 */
function settingsPlan({ platform = process.platform, settings = {}, run = runQuiet, exists = fs.existsSync, env = process.env, ollama = 'ollama', startEnv = {} } = {}) {
    // v0.8.19.168: only the settings that are new are written (all of them are given to the Ollama started again)
    const names = Object.keys(settings).filter((name) => env[name] !== settings[name]);
    const shown = names.map((name) => name + '=' + settings[name]).join(', ');
    const steps = [];
    const notes = [];
    if (!names.length) return { steps, notes };
    const c = { settings, names, shown, run, exists, env, ollama, startEnv, steps, notes };
    if (platform === 'win32') return settingsPlanWindows(c);
    if (platform === 'darwin') return settingsPlanMac(c);
    return settingsPlanLinux(c);
}

/** T54 (R24): settingsPlan on Windows: the user's environment variables, Ollama restarted with them. */
function settingsPlanWindows({ settings, names, exists, env, ollama, startEnv, steps, notes }) {
    for (const name of names) {
        steps.push({ text: 'keep ' + name + '=' + settings[name] + ' for Ollama (the user\'s environment variables)', command: 'powershell.exe',
            args: ['-NoProfile', '-NonInteractive', '-Command', "[Environment]::SetEnvironmentVariable($env:YAORI_SETTING_NAME, $env:YAORI_SETTING_VALUE, 'User')"],
            env: { YAORI_SETTING_NAME: name, YAORI_SETTING_VALUE: settings[name] } });
    }
    steps.push({ text: 'stop Ollama to restart it', command: 'taskkill', args: ['/F', '/IM', 'ollama app.exe', '/IM', 'ollama.exe'], mayFail: true, quiet: true });
    steps.push(...moveModelsSteps(env, 'win32'));
    const app = ollamaApp(env, exists);
    if (app) steps.push({ text: 'start the Ollama app again (' + APP_NOTE + ')', command: app, args: [], detached: true, env: { ...settings, ...startEnv } });
    else steps.push({ text: 'start the Ollama server again', command: ollama, args: ['serve'], detached: true, env: { ...settings, ...startEnv } });
    return { steps, notes };
}

/** T54 (R24): settingsPlan on macOS: launchctl setenv (until the Mac restarts) and the app or the Homebrew service again. */
function settingsPlanMac({ settings, names, shown, run, exists, steps, notes }) {
    for (const name of names) steps.push({ text: 'set ' + name + '=' + settings[name] + ' for apps started from now on (launchctl)', command: 'launchctl', args: ['setenv', name, settings[name]] });
    if (exists('/Applications/Ollama.app')) {
        steps.push({ text: 'quit the Ollama app', command: 'osascript', args: ['-e', 'quit app "Ollama"'], mayFail: true });
        steps.push({ text: 'open the Ollama app again', command: 'open', args: ['-a', 'Ollama'], delayMs: 2000 });
    } else if (run('brew', ['--version']).ok) {
        steps.push({ text: 'restart the Homebrew service of Ollama', command: 'brew', args: ['services', 'restart', 'ollama'] });
    }
    notes.push('launchctl setenv lasts until the Mac restarts: run this again after a restart (' + shown + ').');
    return { steps, notes };
}

/** T54 (R24): settingsPlan on Linux: a drop-in of the systemd service; without the service the settings cannot be kept. */
function settingsPlanLinux({ settings, names, shown, run, steps, notes }) {
    if (run('systemctl', ['cat', 'ollama.service']).ok) {
        steps.push({ text: 'make the folder of the service settings', command: 'sudo', args: ['mkdir', '-p', path.posix.dirname(SETTINGS_DROP_IN)] });
        steps.push({ text: 'write ' + SETTINGS_DROP_IN + ' (' + shown + ')', command: 'sudo', args: ['tee', SETTINGS_DROP_IN],
            input: '# Written by Yaori setup: settings this Ollama keeps.\n[Service]\n' + names.map((name) => 'Environment="' + name + '=' + settings[name] + '"\n').join(''), quietOutput: true });
        steps.push({ text: 'reload the service settings', command: 'sudo', args: ['systemctl', 'daemon-reload'] });
        steps.push({ text: 'restart Ollama', command: 'sudo', args: ['systemctl', 'restart', 'ollama'] });
        return { steps, notes };
    }
    notes.push('Without the systemd service of Ollama this setup cannot keep its settings: start the server with ' + names.map((name) => name + '=' + settings[name]).join(' ') + ' ollama serve.');
    return { steps, notes };
}

/** Runs the steps of lanPlan / settingsPlan; null when they all went through, else the exit code (the error is said). */
async function runSteps(steps, io) {
    for (const step of steps) {
        const failed = await runStep(step, io);
        if (failed !== null) return failed;
    }
    return null;
}
/** v0.8.19.168: one step of runSteps (until 0.8.19.167 in it); null when it went through, else the exit code (said). */
async function runStep(step, io) {
    const { log, logError, shown, detached, env, sleep } = io;
    log('  - ' + step.text);
    if (step.delayMs) await sleep(step.delayMs);
    if (step.detached) { detached(step.command, step.args, step.env); return null; }
    if (step.moveModels) {
        try { (io.moveModels || place.moveHomeModels)(step.moveModels.from, step.moveModels.to, { log }); return null; } catch (error) { logError('ERROR: Could not move the models: ' + error.message + ' (they stay where they are; nothing is lost)'); return 1; }
    }
    const error = stepError(step, stepRun(step, shown, env || {}), io.quiet); // T73 (R13): the one way
    if (error) logError(error);
    return error ? 1 : null;
}

/** Whether Ollama answers at `base` (GET /api/version: it has no /health) within 3 seconds; T73 (R13): local-launch.js isHealthy, the one way. */
function answering(base, fetchImpl = fetch) {
    return launch.isHealthy({ health: base + '/api/version' }, { fetchImpl, timeoutMs: 3000 });
}

/**
 * v0.8.19.163 ("HTTP 502"): an HTTP error with what the server said; servers/local's balancer with none of its GPUs' Ollama
 * servers answering (Ollama is not stopped then: those servers ended) says what to do.
 */
function answeredWith(status, text) {
    const said = 'HTTP ' + status + (text ? ': ' + text.slice(0, 200) : '');
    return /Yaori balancer: no server answered/u.test(text) ? said + '; the balancer of the GPUs runs, but none of the Ollama servers behind it answers: start-all starts them' : said;
}
/** v0.8.19.162: why GET {base}/api/version got no answer (fetch's cause, or the HTTP status), for the error the setup prints. */
async function whyNotAnswering(base, fetchImpl = fetch) {
    try { const response = await fetchImpl(base + '/api/version', { signal: AbortSignal.timeout(3000) }); return answeredWith(response.status, await response.text()); }
    catch (error) { return fetchFailure(error); }
}
async function waitForServer(base, { fetchImpl = fetch, timeoutMs = 30000, intervalMs = 500, sleep = delay } = {}) {
    return waitUntil(() => answering(base, fetchImpl), { timeoutMs, intervalMs, sleep });
}

/** POST {base}/v1/embeddings as a Character sends it; the number of dimensions and the time, or an Error. */
async function checkEmbedding(base, model, fetchImpl = fetch) {
    const started = Date.now();
    const response = await require('./long-fetch.js').withoutNodeLimits(fetchImpl)(base + '/v1/embeddings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, input: ['Yaori embedding check'] }),
        signal: AbortSignal.timeout(300000),
    });
    const text = await response.text();
    if (!response.ok) throw new Error('HTTP ' + response.status + ': ' + text.slice(0, 300));
    let body;
    try { body = JSON.parse(text); } catch { throw new Error('the answer is not JSON: ' + text.slice(0, 300)); }
    const vector = body && Array.isArray(body.data) && body.data[0] && body.data[0].embedding;
    if (!embeddingVector(vector)) { // T209 (R13): the setups' one check of a vector (an all-zero one is no vector either)
        throw new Error('the answer has no embedding: ' + text.slice(0, 300));
    }
    return { dimensions: vector.length, ms: Date.now() - started };
}

/** What to do on the screen with the server's URL. */
function screenSteps(model, base) {
    return [
        'To use it in Yaori (Akane Chat, Heaven\'s Door or Gold Experience):',
        '  1. Open the Character\'s "Edit", then "Details" of its AI model.',
        '  2. At the bottom, under "Embedding model", uncheck "Use the default".',
        '  3. In the row "' + model.label + '", enter the server URL ' + base + '/v1 and check the row.',
        '  4. Press "Check connection", then save. The Character uses it from its next start.',
    ];
}

function startHint(platform) {
    if (platform === 'win32') return 'The Ollama app starts the server when you sign in to Windows.';
    if (platform === 'darwin') return 'To start the server with the Mac: open the Ollama app once, or run: brew services start ollama';
    return 'To start the server with the computer: sudo systemctl enable --now ollama';
}

function updateHint(platform) {
    return platform === 'win32' ? 'winget upgrade --id Ollama.Ollama -e' : platform === 'darwin' ? 'brew upgrade ollama' : LINUX_INSTALL;
}

/** v0.8.22.89 (R24, T54: main, 61, by its parts): the outside world of the setup (`deps` replaces it in the tests). */
function setupIo(deps) {
    return {
        ...setupConsole(deps),
        platform: deps.platform || process.platform,
        env: deps.env || process.env,
        quiet: deps.run || runQuiet,
        shown: deps.runShown || runShown,
        pull: ollamaPull.pullRunner(deps), // T307: ollama pull, its failure told apart
        pulledIn: ollamaPull.recordFolder(deps, LOCAL_DIR), // T311: the record of what Yaori put into Ollama
        downloadModel: deps.downloadModel || null, // T307: Yaori's download of a model file (downloads.js when null)
        detached: deps.startDetached || startDetached,
        fetchImpl: deps.fetch || fetch,
        sleep: deps.sleep || delay,
        exists: deps.exists || fs.existsSync,
        waitMs: deps.serverWaitMs || 30000,
    };
}

/** v0.8.22.89 (R24: setupIo, by its parts): what the setup says and asks. */
function setupConsole(deps) {
    return {
        ...consoleLines(deps),
        interactive: deps.interactive !== undefined ? deps.interactive : Boolean(process.stdin.isTTY),
        askUser: deps.ask || ask,
    };
}

/** v0.8.22.89 (R24: from main): the options, the server's URL and port, and the LAN's addresses; or the exit code (the error said). */
function setupTarget(argv, deps, profile, io) {
    let options;
    try {
        options = parseArgs(argv, profile);
    } catch (error) {
        io.logError('ERROR: ' + error.message);
        return 2;
    }
    let base;
    try {
        base = serverUrl(io.env);
    } catch {
        io.logError('ERROR: Not a server URL: ' + io.env.OLLAMA_HOST);
        return 2;
    }
    const target = lanTarget(options.lan, deps.interfaces, 'Ollama', io.logError); // R13: local-server-setup.js
    if (!target) return 1;
    return { options, base, port: portOf(base), lan: target.lan, networks: target.networks };
}

/** v0.8.22.89 (R24: from main): what the setup will do, told before it asks. */
function tellPlan(run, io) {
    const { options, base, port, plans, ollama, model, profile, settings, networks } = run;
    const { log, platform } = io;
    log('This will:');
    if (plans.length) log('  - install Ollama: ' + plans.map((item) => item.text).join('; if that fails, ') + '');
    else log('  - use the installed Ollama (' + ollama + ')');
    log('  - download ' + model.tag + ' (' + model.download + ') unless it is already there');
    log('  - check ' + base + profile.checkPath);
    const settingNames = Object.keys(settings);
    if (settingNames.length) log('  - keep ' + settingNames.map((name) => name + '=' + settings[name]).join(', ') + ' for Ollama (it is restarted when they are new)' + (options.keepLoaded ? ': the models stay in memory' : ''));
    if (options.lan) {
        log('  - let the other PCs of the LAN (' + (platform === 'win32' ? 'the local subnet' : networks.join(', ')) + ') use Ollama on port ' + port + ':');
        log('    OLLAMA_HOST=0.0.0.0:' + port + ' is kept, Ollama is restarted, and the firewall is opened to the LAN only.');
        log('    Ollama has no password: every PC of the LAN can use it (and download or delete its models).');
    }
}

/** v0.8.22.89 (R24: from main): null when the setup may go on (--yes, or the user said yes); else the exit code. */
async function agreed(options, io) {
    if (options.yes) return null;
    if (!io.interactive) {
        io.logError('Nothing was changed: run it again with --yes to go on without being asked.');
        return 1;
    }
    const answer = String(await io.askUser('Go on? [y/N]: ')).trim().toLowerCase();
    if (answer !== 'y' && answer !== 'yes') { io.log('Cancelled. Nothing was changed.'); return 1; }
    return null;
}

/** v0.8.22.89 (R24: from main): Ollama installed by the plans; its path, or null (the error said). */
async function installedOllama(plans, deps, io) {
    const { platform, env, log, logError, quiet, shown, fetchImpl, sleep, exists } = io;
    const ollama = await installOllama(plans, { platform, env, log, logError, quiet, shown, fetchImpl, sleep, exists, download: deps.download, signatureValid: deps.signatureValid });
    if (!ollama) return null;
    log('Ollama: ' + ollama);
    log('Note: the Ollama app may open its window: ' + APP_NOTE + '.'); // v0.8.19.166
    log('');
    return ollama;
}

/** v0.8.22.89 (R24: from main): the Ollama server answering (started here when it does not); whether it was started here, or the exit code. */
async function serverRunning(run, io) {
    const { base, port, ollama, options, settings, justInstalled } = run;
    const { fetchImpl, sleep } = io;
    if (await answering(base, fetchImpl)) return { startedHere: false };
    // Right after an install the service or the app is often still starting.
    if (await waitForServer(base, { fetchImpl, timeoutMs: justInstalled ? 10000 : 2000, sleep })) return { startedHere: false };
    io.log('Starting the Ollama server (' + ollama + ' serve) ...');
    io.detached(ollama, ['serve'], options.lan || Object.keys(settings).length ? { ...settings, ...(options.lan ? { OLLAMA_HOST: '0.0.0.0:' + port } : {}) } : undefined);
    if (!(await waitForServer(base, { fetchImpl, timeoutMs: io.waitMs, sleep }))) {
        io.logError('ERROR: The Ollama server does not answer at ' + base + ' (' + await whyNotAnswering(base, fetchImpl) + '). Start Ollama (the app, or: ollama serve) and run this again.'); // v0.8.19.162: why
        return 1;
    }
    return { startedHere: true };
}

/**
 * v0.8.22.89 (R24: from main; v0.8.15.152): the settings kept and Ollama restarted with them, unless it was started here with them
 * or the environment of this run already has them (set before). Null when done (or nothing to do), else the exit code.
 */
async function keptSettings(run, startedHere, io) {
    const { base, port, ollama, options, settings } = run;
    const { platform, env, log, logError, quiet, shown, detached, fetchImpl, sleep, exists } = io;
    const settingNames = Object.keys(settings);
    if (!settingNames.length || startedHere || !settingNames.some((name) => env[name] !== settings[name])) return null;
    log('Keeping the settings of Ollama ...');
    const { steps, notes } = settingsPlan({ platform, settings, run: quiet, exists, env, ollama, startEnv: options.lan ? { OLLAMA_HOST: '0.0.0.0:' + port } : {} });
    for (const note of notes) log('Note: ' + note);
    const failed = await runSteps(steps, { log, logError, shown, detached, env, sleep, quiet });
    if (failed !== null) return failed;
    if (steps.length && !(await waitForServer(base, { fetchImpl, timeoutMs: io.waitMs, sleep }))) {
        logError('ERROR: Ollama does not answer at ' + base + ' after the restart (' + await whyNotAnswering(base, fetchImpl) + '). Start Ollama (the app, or: ollama serve) and run this again.');
        return 1;
    }
    log('');
    return null;
}

/** v0.8.22.89 (R24: from main): the model downloaded and checked as a Character uses it; null when it works, else the exit code. */
async function pulledAndChecked(run, io) {
    const { base, ollama, model, profile } = run;
    const { log, logError, env } = io;
    log('Downloading ' + model.tag + ' ...');
    // v0.8.19.162: or a profile's own (ollama create); T307: a network failure pulled again, the failure said by its kind
    const pulled = await ollamaPull.pullShown(ollama, pullArgsOf(profile, model), { env: { ...env, OLLAMA_HOST: base }, log, run: io.pull, sleep: io.sleep, blobs: blobsOf(io, model), alternative: alternativeOf(model), pulledIn: io.pulledIn }); // the record of what Yaori put into Ollama
    if (!pulled.ok) {
        for (const line of ollamaPull.failureLines(model.tag, pulled, updateHint(io.platform))) logError(line);
        return 1;
    }
    log('');
    log('Checking ' + base + '/v1/embeddings with ' + model.tag + ' ...');
    let result;
    try {
        result = await profile.check(base, model.tag, io.fetchImpl);
    } catch (error) {
        logError('ERROR: The check failed: ' + error.message);
        return 1;
    }
    log('Works: ' + model.tag + ' (' + profile.describe(result) + ')');
    for (const note of profile.resultNotes(result, model)) log('Note: ' + note);
    log('');
    return null;
}

/** v0.8.22.89 (R24: from main): without --lan, what to do on the screen (and that the server started here runs until a restart). */
function toldScreenSteps(run, startedHere, io) {
    for (const line of run.profile.screenSteps(run.model, run.base)) io.log(line);
    if (startedHere) {
        io.log('');
        io.log('The Ollama server was started by this setup and runs until the computer restarts.');
        io.log(startHint(io.platform));
    }
    return 0;
}

/**
 * The whole setup. `deps` replaces the outside world in the tests: platform, env, interactive, ask, log, run (quiet),
 * runShown, startDetached, fetch, sleep, exists, interfaces, serverWaitMs.
 * @returns {Promise<number>} the exit code
 */
async function main(argv, deps = {}, profile = EMBEDDING_PROFILE) {
    const io = setupIo(deps);
    const target = setupTarget(argv, deps, profile, io);
    if (typeof target === 'number') return target;
    const { options, base } = target;
    io.log('Yaori: ' + profile.title + (options.lan ? ', for the LAN' : ''));
    io.log('');
    const size = await chosenSize(options, profile, io);
    if (!size) return 2;
    const model = profile.models[size];
    const found = findOllama({ platform: io.platform, env: io.env, run: io.quiet, exists: io.exists });
    // v0.8.19.166: on a PC whose GPUs share the work (setup-local-llm.js's balancer on this port), the model goes to the Ollama
    // servers of the GPUs and nothing of Ollama is stopped, set or started (it stopped the GPUs' servers before)
    const balancer = await balancerAt(base, io.fetchImpl);
    if (balancer) return installThroughBalancer({ base, model, ollama: found, profile, options, env: io.env, balancer }, io);
    if (options.installer && !io.exists(options.installer)) { io.logError('ERROR: The installer ' + options.installer + ' was not found.'); return 1; }
    const run = setupRun(target, model, profile, found, io);
    const { plans } = run;
    tellPlan(run, io);
    const refused = await agreed(options, io);
    if (refused !== null) return refused;
    io.log('');
    if (plans.length) {
        run.ollama = await installedOllama(plans, deps, io);
        if (!run.ollama) return 1;
    }
    return setupWithServer(run, deps, io);
}

/** v0.8.22.89 (R24: from main): what this run is to do: the install plans (none when Ollama is there), the settings to keep (the LAN's networks are the target's: lanTarget). */
function setupRun(target, model, profile, found, io) {
    const plans = found ? [] : installPlans({ platform: io.platform, run: io.quiet, installer: target.options.installer || null });
    // v0.8.15.152: the settings kept for Ollama (--keep-loaded; the speech models' context length); v0.8.19.168: OLLAMA_MODELS too
    const settings = { ...profile.settings(target.options), ...modelsSetting(io.platform) };
    return { ...target, model, profile, settings, plans, ollama: found, justInstalled: plans.length > 0 };
}

/** v0.8.22.89 (R24: from main): with Ollama there, the server running, its settings kept, the model downloaded and checked, then the screen or the LAN. */
async function setupWithServer(run, deps, io) {
    const server = await serverRunning(run, io);
    if (typeof server === 'number') return server;
    const notKept = await keptSettings(run, server.startedHere, io);
    if (notKept !== null) return notKept;
    const notWorking = await pulledAndChecked(run, io);
    if (notWorking !== null) return notWorking;
    if (!run.options.lan) {
        const notClosed = await closedToLan(run, deps, io); // T305: opened to the LAN before: back to this PC only
        return notClosed ?? toldScreenSteps(run, server.startedHere, io);
    }
    const { port, lan, networks, model, ollama, base, profile, settings } = run;
    const { platform, env, log, logError, quiet, shown, detached, fetchImpl, sleep, exists, waitMs } = io;
    return openToLan({ platform, env, port, lan, networks, model, ollama, base, profile, settings }, { log, logError, quiet, shown, detached, fetchImpl, sleep, exists, waitMs, capture: deps.capture });
}

/** The size asked for, asked when not given (interactive), or the default; null (an error said) when the answer is none of them. */
async function chosenSize(options, profile, io) {
    const { models: MODELS, sizes: SIZES, defaultSize: DEFAULT_SIZE } = profile;
    if (options.size || !io.interactive || options.yes) return options.size || DEFAULT_SIZE;
    io.log('Which size?');
    SIZES.forEach((key, index) => io.log('  ' + (index + 1) + ') ' + MODELS[key].label + '  (' + profile.choiceText(MODELS[key]) + ')' + (key === DEFAULT_SIZE ? '  [default]' : '')));
    const answer = String(await io.askUser('Number or size [1]: ')).trim().toLowerCase();
    const size = answer === '' ? DEFAULT_SIZE : (SIZES[Number(answer) - 1] || (SIZES.includes(answer) ? answer : null));
    if (!size) io.logError('ERROR: Not one of the sizes: ' + answer);
    return size;
}

/** v0.8.19.166: what the setup tells of the Ollama app's window (nothing to do there; quitting it stops the server). */
const APP_NOTE = 'its window needs nothing from you (Yaori uses only the Ollama server; the window may be closed), but do not quit Ollama from the tray: that stops the server';

/** v0.8.19.166: the status of the balancer of the GPUs (setup-local-llm.js) when it is what answers at `base`; null: it is not. */
async function balancerAt(base, fetchImpl = fetch) {
    try {
        const response = await fetchImpl(base + '/yaori-balancer/status', { signal: AbortSignal.timeout(3000) });
        const status = response.ok ? await response.json() : null;
        return status && Array.isArray(status.backends) ? status : null;
    } catch {
        return null;
    }
}

/**
 * v0.8.19.166: a model installed on a PC whose GPUs share the work: the balancer answers on the port, and an Ollama server per GPU
 * behind it (all with the same model folder), started by start-all. The model is given to one of those servers (the others see
 * it) and checked through the balancer. Ollama is not stopped, set or started (its app would want the balancer's port), and
 * the LAN is the balancer's already. Until 0.8.19.165 this setup stopped Ollama to keep its settings, which ended the GPUs'
 * servers, and the balancer answered 502 to everything.
 */
async function installThroughBalancer(state, io) {
    const { base, model, ollama, profile, options, env, balancer } = state;
    const { log, logError, fetchImpl } = io;
    const servers = balancer.backends.map((backend) => backend.url).join(', ');
    log('This will (the balancer of the GPUs answers at ' + base + '):');
    log('  - download ' + model.tag + ' (' + model.download + ') into the Ollama servers of the GPUs (' + servers + ') unless it is already there');
    log('  - check ' + base + profile.checkPath + ' through the balancer');
    log('  - leave Ollama as it is: start-all starts the servers of the GPUs and the balancer, with their settings; the other PCs of the LAN use the balancer as before');
    const go = await confirmed(options, io);
    if (go !== null) return go;
    const server = balancer.backends.find((backend) => backend.healthy);
    if (!ollama || !server) {
        logError('ERROR: ' + (ollama ? 'None of the Ollama servers of the GPUs (' + servers + ') answers: run start-all (it starts them), then this again.' : 'Ollama is not installed on this PC.'));
        return 1;
    }
    log('Downloading ' + model.tag + ' (through ' + server.url + ') ...');
    // T307 (audit A722-01): through ollama-pull.js like the setup without a balancer: its cause, its tries and pull or create said
    const pulled = await ollamaPull.pullShown(ollama, pullArgsOf(profile, model), { env: { ...env, OLLAMA_HOST: server.url.replace(/^https?:\/\//u, '') }, log, run: io.pull, sleep: io.sleep, blobs: blobsOf(io, model), alternative: alternativeOf(model), pulledIn: io.pulledIn }); // the record of what Yaori put into Ollama
    if (!pulled.ok) {
        for (const line of ollamaPull.failureLines(model.tag, pulled, updateHint(io.platform))) logError(line);
        return 1;
    }
    log('');
    log('Checking ' + base + profile.checkPath + ' with ' + model.tag + ' ...');
    try { log('Works: ' + model.tag + ' (' + profile.describe(await profile.check(base, model.tag, fetchImpl)) + ')'); }
    catch (error) { logError('ERROR: The check failed: ' + error.message); return 1; }
    log('');
    for (const line of profile.screenSteps(model, base)) log(line);
    return 0;
}

/** Go on (null), or the exit code: --yes goes on; asked when interactive; otherwise nothing is changed. */
async function confirmed(options, io) {
    if (options.yes) { io.log(''); return null; }
    if (!io.interactive) { io.logError('Nothing was changed: run it again with --yes to go on without being asked.'); return 1; }
    const answer = String(await io.askUser('Go on? [y/N]: ')).trim().toLowerCase();
    if (answer !== 'y' && answer !== 'yes') { io.log('Cancelled. Nothing was changed.'); return 1; }
    io.log('');
    return null;
}

/** T307: how the setup's pulls go through Yaori's downloads (ollama-pull.js pullShown `blobs`), in servers/local/llm-files/pull; A736-02: `key`, the tag of `model` the disk check counts its folder by. */
function blobsOf(io, model = {}) {
    return { fetchImpl: io.fetchImpl || fetch, download: io.downloadModel || undefined, key: model.counted || (model.entry ? require('./llm-catalog.js').installTag(model.entry) : model.tag), workDir: require('./disk-space.js').pullRootOf(require('./disk-space.js').foldersOf(LOCAL_DIR)) }; // R13: the one place, also counted by the disk check
}
/** T307: the hf.co tag of a model's same GGUF (null for a model without one). */
function alternativeOf(model) {
    return model && model.huggingface ? require('./llm-catalog.js').installTag({ install: model.huggingface }) : null; // R13: the one rule of an hf.co tag
}
/** v0.8.19.162: what gives Ollama the model: `ollama pull <tag>`, or the profile's own arguments (setup-catalog-llm.js: `ollama create` of a joined file). */
function pullArgsOf(profile, model) { return profile.pullArgs ? profile.pullArgs(model) : ['pull', model.tag]; }

/** --lan after the local check: OLLAMA_HOST for every address, Ollama restarted, the firewall opened to the LAN, checked on the LAN address.
 * T54 (CLAUDE.md R24; it was 24): a step, the check on the LAN address and what to do on the other PC are of their own. */
async function openToLan(state, io) {
    const { platform, env, port, lan, networks, model, ollama, base, profile = EMBEDDING_PROFILE, settings = {} } = state;
    const { log, quiet, fetchImpl, exists, capture } = io;
    const lanBase = 'http://' + lan[0].address + ':' + port;
    log('Opening Ollama to the LAN ...');
    const { steps, notes } = lanPlan({ platform, port, networks, run: quiet, exists, env, ollama, extraEnv: settings, capture });
    // Already listening on every address (OLLAMA_HOST set before, or started so above): it is not restarted.
    const alreadyOpen = await answering(lanBase, fetchImpl);
    if (alreadyOpen) log('Ollama already answers on ' + lanBase + ': it is not restarted.');
    for (const step of steps) {
        const restart = /^(?:stop|quit|start|open the Ollama|restart)/u.test(step.text);
        if (alreadyOpen && restart) continue; // nothing to restart: it already listens on the LAN
        if (await runLanStep(step, { port, base, env }, io)) return 1;
    }
    const checked = await checkOnLan(lanBase, model, profile, io);
    if (!checked) return 1;
    log('Works on the LAN: ' + model.tag + ' at ' + lanBase + ' (' + profile.describe(checked.result) + ')');
    explainLan({ lan, lanBase, model, profile, notes }, log);
    return 0;
}
/**
 * T305 (the window's LAN box unchecked sets the usable parts up again without --lan, and Ollama kept listening on the LAN): an
 * Ollama that answers on this PC's LAN address is set back to this PC only (OLLAMA_HOST=127.0.0.1:<port> kept, Ollama restarted:
 * lanPlan with that bind and no firewall step), then checked: answering here, not on the LAN. Null when done or nothing to do,
 * else the exit code (the error said).
 */
async function closedToLan(run, deps, io) {
    const { port, base, ollama, settings } = run;
    const { platform, env, log, logError, quiet, fetchImpl, sleep, exists, waitMs } = io;
    const lan = lanAddresses(deps.interfaces);
    const lanBase = lan.length ? 'http://' + lan[0].address + ':' + port : null;
    if (!lanBase || !(await answering(lanBase, fetchImpl))) return null; // it listens on this PC only
    log('Ollama answers on ' + lanBase + ': it is set back to this PC only (OLLAMA_HOST=127.0.0.1:' + port + ') and restarted ...');
    const { steps } = lanPlan({ platform, port, run: quiet, exists, env, ollama, extraEnv: settings, thisPcOnly: true });
    for (const step of steps) if (await runLanStep(step, { port, base, env }, io)) return 1;
    if (!(await waitForServer(base, { fetchImpl, timeoutMs: waitMs, sleep }))) {
        logError('ERROR: Ollama does not answer at ' + base + ' after the restart (' + await whyNotAnswering(base, fetchImpl) + '). Start Ollama (the app, or: ollama serve) and run this again.');
        return 1;
    }
    if (await answering(lanBase, fetchImpl)) {
        logError('ERROR: Ollama still answers on ' + lanBase + ' after the restart (OLLAMA_HOST may be set elsewhere). Remove OLLAMA_HOST from its settings, restart Ollama and run this again.');
        return 1;
    }
    log('Ollama is used from this PC only now.');
    log('');
    return null;
}
/** One step of the LAN plan: true when it failed (the error said). */
async function runLanStep(step, { port, base, env }, io) {
    const { log, logError, quiet, shown, detached, sleep } = io;
    log('  - ' + step.text);
    if (step.delayMs) await sleep(step.delayMs);
    if (step.detached) { detached(step.command, step.args, step.env); return false; }
    const error = stepError(step, stepRun(step, shown, env || {}), quiet, ruleRefused(port)); // T73 (R13): the one judge
    if (error) logError(error);
    return Boolean(error);
}
/** After the restart: Ollama answering on the LAN address and the model checked there ({ result }), or null (the error said). */
async function checkOnLan(lanBase, model, profile, io) {
    const { logError, fetchImpl, sleep, waitMs } = io;
    if (!(await waitForServer(lanBase, { fetchImpl, timeoutMs: waitMs, sleep }))) {
        logError('ERROR: Ollama does not answer on ' + lanBase + ' after the restart. Restart Ollama (or this PC) and run this with --lan again.');
        return null;
    }
    try {
        return { result: await profile.check(lanBase, model.tag, fetchImpl) };
    } catch (error) {
        logError('ERROR: The check on the LAN address failed: ' + error.message);
        return null;
    }
}
/** What to do next: the plan's notes, and how Yaori on the other PC reaches this one. */
function explainLan({ lan, lanBase, model, profile, notes }, log) {
    for (const note of notes) log('Note: ' + note);
    log('');
    log('On the PC that runs Yaori:');
    log(require('./local-server-setup.js').checkFromAkaneChat(lan[0].address)); // v0.8.19.207 (was: <the command> --check)
    if (lan.length > 1) log('    (this PC has more than one LAN address: ' + lan.map((entry) => entry.address).join(', ') + '; use the one that PC reaches)');
    for (const line of profile.screenSteps(model, lanBase)) log(line);
    log('');
    log('Give this PC a fixed address (for example a DHCP reservation in the router): if it changes, Yaori cannot reach Ollama.');
}

/**
 * v0.8.15.152: what the flow does for Qwen3-Embedding (setup-local-llm.js has the speech models' profile): the models and
 * their sizes, the check, the text of a result, the screen's steps and the settings kept for Ollama.
 */
const EMBEDDING_PROFILE = Object.freeze({
    what: 'Qwen3-Embedding',
    title: 'local Qwen3-Embedding setup (Ollama)',
    models: MODELS,
    sizes: SIZES,
    defaultSize: DEFAULT_SIZE,
    context: false,
    defaultContext: null,
    checkPath: '/v1/embeddings',
    sizeOf: (arg) => String(arg).toLowerCase().replace(/^qwen3-embedding:/u, ''),
    choiceText: (model) => model.download + ' download, ' + model.dimensions + ' dimensions',
    check: checkEmbedding,
    describe: (result) => result.dimensions + ' dimensions, ' + result.ms + ' ms',
    resultNotes: (result, model) => (result.dimensions !== model.dimensions ? [model.label + ' usually has ' + model.dimensions + ' dimensions; this server gave ' + result.dimensions + '.'] : []),
    screenSteps,
    settings: (options) => (options.keepLoaded ? { OLLAMA_KEEP_ALIVE: '-1' } : {}),
});

module.exports = {
    blobsOf, alternativeOf, // T307
    updateHint, MODELS, SIZES, DEFAULT_SIZE, LINUX_INSTALL, WINGET_ARGS, FIREWALL_RULE, SYSTEMD_DROP_IN, SETTINGS_DROP_IN, EMBEDDING_PROFILE,
    ollamaPrograms, modelsSetting, ollamaApp, windowsInstallerArgs, parseArgs, serverUrl, lanAddresses, findOllama, installPlan, installPlans, installOllama, lanPlan, settingsPlan, runSteps, answering, waitForServer, checkEmbedding, screenSteps, main,
    whyNotAnswering, answeredWith, // v0.8.19.162, v0.8.19.163
    balancerAt, installThroughBalancer, chosenSize, // v0.8.19.166
};

if (require.main === module) {
    main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => {
        console.error('ERROR: ' + (error && error.message ? error.message : String(error)));
        process.exitCode = 1;
    });
}
