'use strict';
// v0.8.15.152 (Web search with a local LLM too, by a SearXNG on the user's own PC): sets up
// the SearXNG a local LLM searches the Web with (the searchUrl of its AI model). SearXNG runs in Docker (its official image
// searxng/searxng; Docker Desktop on Windows and macOS, Docker Engine on Linux): its settings.yml is written in the user's
// server's folder (the json format on, which the Characters ask for; the limiter off, as only this PC or the LAN uses it; a
// secret of its own), and start-all starts the container, stop-all stops it. With --lan the other PCs of the
// LAN may use it (the firewall opened to the LAN only). (--check <host>, a check of another PC from a command, until 0.8.19.207.)
// Run by Yaori's window "Add local AI models" (ui-backend.js; until 0.8.19.206 also by the commands of servers/local/command-line). Plain JavaScript, English console text only.
// v0.8.16.1 (the product is portable; no %LOCALAPPDATA%, no autostart): settings.yml is in servers/local/searxng,
// the container no longer restarts by itself (--restart no; until 177.1 unless-stopped), and the Launcher starts and stops it
// (servers/local/launch.json, local-launch.js) with docker start / docker stop. Docker itself must run (Docker Desktop on
// Windows and macOS starts at sign-in by its own setting).
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { lanTarget, firewallPlan, stepError, ruleRefused, launchTools, consoleLines, writeWithFolder, runQuiet, runOutput, runShown, startDetached, delay, waitUntil, ask } = require('./local-server-setup.js');
const launch = require('./local-launch.js'); // v0.8.16.1
const storedFile = require('./stored-file.cjs'); // v0.8.20.14 (R10): the one entry for reading stored data

const DEFAULT_PORT = 8888;
const IMAGE = 'searxng/searxng:latest';
const CONTAINER = 'akanechat-searxng';
const FIREWALL_RULE = 'SearXNGYaori';
/** v0.8.16.1: the server's folder under servers/local, and its entry in launch.json. */
const SERVER_FOLDER = 'searxng';
const LAUNCH_KEY = 'searxng';
const LOCAL_DIR = path.resolve(__dirname, '..');
// v0.8.15.157: Docker Desktop's programs that take the published ports on Windows (the firewall asks about them; local-server-setup.js
// blockedProgramsScript). v0.8.15.160 (SA158-01 / SEC158-01): by their full paths, where Docker Desktop and WSL put them.
function dockerPrograms(env = process.env) {
    const programFiles = env.ProgramFiles || 'C:\\Program Files';
    const docker = path.win32.join(programFiles, 'Docker', 'Docker');
    return [path.win32.join(docker, 'resources', 'com.docker.backend.exe'), path.win32.join(docker, 'resources', 'com.docker.proxy.exe'),
        path.win32.join(docker, 'resources', 'vpnkit.exe'), path.win32.join(docker, 'Docker Desktop.exe'),
        path.win32.join(programFiles, 'WSL', 'wslrelay.exe'), path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'wslrelay.exe')];
}

/** --lan and --yes, as the window gives them (ui-backend.js). v0.8.19.208 (the commands are gone): no --help, --check, --port (its port is DEFAULT_PORT). */
function parseArgs(argv) {
    const options = { yes: false, lan: false, port: DEFAULT_PORT };
    for (const arg of argv) {
        if (arg === '-y' || arg === '--yes' || arg === '/y') options.yes = true;
        else if (arg === '--lan' || arg === '/lan') options.lan = true;
        else if (arg === '--pull') options.pull = true; // T311: the window's update: Docker Hub's newest image first
        else throw new Error('Unknown argument: ' + arg);
    }
    return options;
}

// v0.8.15.154: the exit code when Docker Desktop was just installed and must be started (or this PC restarted) before this
// is run again; the setup window (ui-backend.js) says so instead of "failed". v0.8.15.155: also when Docker Desktop is
// installed but its engine does not answer (its first start's agreement, WSL 2 and the like).
const AGAIN_EXIT = 3;

/** v0.8.16.1: the server's own folder, servers/local/searxng (its settings.yml; mounted as /etc/searxng). */
function installDir(localDir = LOCAL_DIR) { return path.join(localDir, SERVER_FOLDER); }
/** The launch.json entry: start-all runs docker start, asks SearXNG's /healthz, and stop-all runs docker stop (Docker as this setup found it). */
function launchEntry(docker, port) {
    return {
        label: 'SearXNG (Docker)', dir: SERVER_FOLDER,
        start: [{ command: docker.command, args: [...docker.prefix, 'start', CONTAINER], env: {} }],
        health: 'http://127.0.0.1:' + port + '/healthz',
        stop: { kind: 'command', command: docker.command, args: [...docker.prefix, 'stop', CONTAINER] },
    };
}

/** The settings.yml written the first time (a file there is kept as it is). */
function settingsYaml(secret) {
    return [
        '# Written by Yaori setup-searxng: the SearXNG the Characters\' local LLM searches the Web with.',
        '# The json format must stay on (the Characters ask GET /search?format=json).',
        'use_default_settings: true',
        'server:',
        '  secret_key: "' + secret + '"',
        '  limiter: false',
        '  image_proxy: false',
        'search:',
        '  formats:',
        '    - html',
        '    - json',
        '',
    ].join('\n');
}

/** Whether a settings.yml turns the json format on (the list under search.formats has json). */
function jsonFormatOn(text) {
    return /^search:[\s\S]*?^\s+formats:\s*\n(?:\s+-\s*\S+\s*\n)*?\s+-\s*json\b/mu.test(String(text)) || /^\s+formats:\s*\[[^\]]*\bjson\b/mu.test(String(text));
}

/**
 * How Docker is run here: { command, prefix } (Linux: with sudo when this user may not use it), or null when there is no
 * Docker that answers.
 */
function dockerCommand({ platform = process.platform, run = runQuiet, env = process.env, exists = fs.existsSync } = {}) {
    if (run('docker', ['info']).ok) return { command: 'docker', prefix: [] };
    // v0.8.15.155: Docker Desktop installed while this was running is not yet on its PATH: its own docker.exe.
    const own = dockerCli(platform, env, exists);
    if (own && run(own, ['info']).ok) return { command: own, prefix: [] };
    if (platform === 'linux' && run('docker', ['--version']).ok) return { command: 'sudo', prefix: ['docker'] };
    return null;
}

/**
 * v0.8.15.163 (a report from a Windows build Docker Desktop does not support: "spawnSync docker ENOENT"): Docker Desktop runs on Windows 10 22H2
 * (build 19045) or later and on Windows 11 23H2 (build 22631) or later (Docker's own requirements). The Windows build of
 * `release` (os.release(): "10.0.<build>") when Docker Desktop does not run on it, else null.
 */
const DOCKER_DESKTOP_WINDOWS_10 = 19045;
const DOCKER_DESKTOP_WINDOWS_11 = 22631;
function dockerDesktopTooOld(platform, release = os.release()) {
    if (platform !== 'win32') return null;
    const match = /^10\.0\.(\d+)/u.exec(String(release || ''));
    if (!match) return null;
    const build = Number(match[1]);
    return build < DOCKER_DESKTOP_WINDOWS_10 || (build >= 22000 && build < DOCKER_DESKTOP_WINDOWS_11) ? build : null;
}

/** v0.8.15.155: Docker Desktop's docker.exe on Windows (where its installer puts it), or null. */
function dockerCli(platform, env = process.env, exists = fs.existsSync) {
    if (platform !== 'win32') return null;
    const file = path.win32.join(env.ProgramFiles || 'C:\\Program Files', 'Docker', 'Docker', 'resources', 'bin', 'docker.exe');
    return exists(file) ? file : null;
}

/**
 * v0.8.15.155 (the SearXNG setup showed ERROR: Docker does not answer. Start Docker Desktop): why
 * Docker does not answer, from what `docker info` says, as lines to show: its own message, then what to do for the
 * causes known on Windows and macOS (the agreement of Docker Desktop's first start, WSL 2, virtualization, the
 * docker-users group, an engine still starting).
 */
function dockerTrouble(output, platform) {
    const text = String(output || '').trim();
    const lines = text ? ['Docker said: ' + text.split(/\r?\n/u).filter((line) => line.trim()).slice(-6).join(' / ')] : ['Docker said nothing (it may not be installed, or not on the PATH).'];
    const low = text.toLowerCase();
    if (platform === 'win32' || platform === 'darwin') {
        if (/docker-users|access is denied|permission denied/u.test(low)) lines.push('This user may not use Docker yet: sign out of Windows and sign in again (the installer added you to the group docker-users), then run this again.');
        if (/wsl/u.test(low)) lines.push('WSL 2 is needed: run "wsl --update" in a terminal opened as administrator, restart this PC, then run this again.');
        if (/virtuali[sz]ation|hyper-v|vt-x|svm/u.test(low)) lines.push('Virtualization is off: turn it on in the BIOS/UEFI settings of this PC (Intel VT-x or AMD-V/SVM), then run this again.');
        lines.push('Open Docker Desktop and look at its window: on its first start it asks you to accept its agreement (Docker Subscription Service Agreement) and may ask for WSL 2 or a restart. When it shows "Engine running", run this again.');
    } else {
        lines.push('Start the Docker service (sudo systemctl start docker), or let this user use Docker (sudo usermod -aG docker $USER, then sign in again).');
    }
    return lines;
}

/** How Docker is installed when it is missing: { text, command, args, shell? } or null with what to do by hand. */
function dockerInstallPlan({ platform = process.platform, run = runQuiet } = {}) {
    if (platform === 'win32') {
        if (run('winget --version', [], { shell: true }).ok) {
            const text = 'winget install --id Docker.DockerDesktop -e --accept-source-agreements --accept-package-agreements';
            return { command: text, args: [], shell: true, text, restartHint: true };
        }
        return null;
    }
    if (platform === 'darwin') return run('brew', ['--version']).ok ? { command: 'brew', args: ['install', '--cask', 'docker'], text: 'brew install --cask docker', restartHint: true } : null;
    if (run('curl', ['--version']).ok) return { command: 'sh', args: ['-c', 'curl -fsSL https://get.docker.com | sudo sh'], text: 'curl -fsSL https://get.docker.com | sudo sh   (asks for your password)' };
    return null;
}

/** Docker Desktop's app, started when Docker is installed but does not answer (Windows and macOS). */
function dockerDesktopApp(platform, env, exists) {
    if (platform === 'win32') {
        const file = path.win32.join(env.ProgramFiles || 'C:\\Program Files', 'Docker', 'Docker', 'Docker Desktop.exe');
        return exists(file) ? { command: file, args: [] } : null;
    }
    if (platform === 'darwin') return exists('/Applications/Docker.app') ? { command: 'open', args: ['-a', 'Docker'] } : null;
    return null;
}

/** GET {base}/search?q=…&format=json as a Character sends it; the number of results and the time, or an Error. */
async function checkSearch(base, fetchImpl = fetch) {
    const started = Date.now();
    const response = await fetchImpl(base + '/search?q=' + encodeURIComponent('Yaori') + '&format=json', { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
    const text = await response.text();
    if (response.status === 403) throw new Error('HTTP 403: the json format is off (search.formats in settings.yml)');
    if (!response.ok) throw new Error('HTTP ' + response.status + ': ' + text.slice(0, 300));
    let body;
    try { body = JSON.parse(text); } catch { throw new Error('the answer is not JSON (is the json format on?): ' + text.slice(0, 200)); }
    if (!body || !Array.isArray(body.results)) throw new Error('the answer has no results: ' + text.slice(0, 200));
    return { results: body.results.length, ms: Date.now() - started };
}

async function answering(base, fetchImpl) {
    try { await checkSearch(base, fetchImpl); return true; } catch { return false; }
}

function screenSteps(base) {
    return [
        'To use it in Yaori (Akane Chat or Heaven\'s Door):',
        '  1. Open "Details" of the local LLM ("Qwen3.5 35B-A3B (local)" or the like) beside the AI model.',
        '  2. Enter the SearXNG URL ' + base + ' and save. The Character searches with it from its next start',
        '     (when its Web search is on).',
    ];
}

/**
 * The whole setup. `deps` replaces the outside world in the tests: platform, env, interactive, ask, log, logError, run
 * (quiet), runShown, startDetached, fetch, sleep, exists, readFile, writeFile, interfaces, waitMs, secret.
 * @returns {Promise<number>} the exit code
 */
/** What the setup works with: the given ones (the tests) or this PC's. */
function toolsOf(deps) {
    return {
        platform: deps.platform || process.platform,
        env: deps.env || process.env,
        ...consoleLines(deps),
        quiet: deps.run || runQuiet,
        shown: deps.runShown || runShown,
        detached: deps.startDetached || startDetached,
        fetchImpl: deps.fetch || fetch,
        sleep: deps.sleep || delay,
        exists: deps.exists || fs.existsSync,
        output: deps.runOutput || runOutput,
        waitMs: deps.waitMs || 300000, // v0.8.15.155: 5 minutes (Docker Desktop's first start with WSL 2 is slow)
    };
}
/** The files and the person: reading and writing the settings, whether someone can be asked, and how. */
function filesOf(deps) {
    return {
        readFile: deps.readFile || ((file) => fs.readFileSync(file, 'utf8')),
        writeFile: deps.writeFile || ((file, content) => writeWithFolder(file, content, { mode: 0o600 })),
        interactive: deps.interactive !== undefined ? deps.interactive : Boolean(process.stdin.isTTY),
        askUser: deps.ask || ask,
    };
}
/** Where SearXNG's files are and where it answers, and how its start is recorded for start-all. */
function placesOf(options, deps) {
    const localDir = deps.localDir || LOCAL_DIR;
    const dir = installDir(localDir);
    return { dir, settingsFile: path.join(dir, 'settings.yml'), base: 'http://127.0.0.1:' + options.port,
        writeLaunch: launchTools(deps, { localDir, launchKey: LAUNCH_KEY }).writeLaunch }; // T73 (R13): the one way
}
/** Docker as it is on this PC: answering (docker), installed, or how it would be installed (installPlan). */
function dockerHere(t) {
    const docker = dockerCommand({ platform: t.platform, run: t.quiet, env: t.env, exists: t.exists });
    const installed = Boolean(docker) || t.quiet('docker', ['--version']).ok || Boolean(dockerCli(t.platform, t.env, t.exists));
    return { docker, installed, installPlan: installed ? null : dockerInstallPlan({ platform: t.platform, run: t.quiet }) };
}
/** How Docker would be installed here, in the words of "is not here". */
function missingInstaller(platform) {
    if (platform === 'win32') return ', and winget, which would install it, is not here';
    return platform === 'darwin' ? ', and Homebrew, which would install it, is not here' : ', and curl, which would install it, is not here';
}
/**
 * v0.8.15.163: said before anything is changed. A Windows Docker Desktop does not run on (until 162 it was installed,
 * or said "does not answer"), and no Docker with no way here to install it (until 162 "does not answer" too). True: said.
 */
function dockerUnavailable(state, t, deps) {
    const oldBuild = state.docker ? null : dockerDesktopTooOld(t.platform, deps.osRelease);
    if (oldBuild !== null) {
        t.logError('ERROR: SearXNG runs in Docker, and Docker Desktop needs Windows 10 22H2 (build ' + DOCKER_DESKTOP_WINDOWS_10 + ') or Windows 11 23H2 (build ' + DOCKER_DESKTOP_WINDOWS_11 + ') or later: this PC is Windows build ' + oldBuild + '. Nothing was changed.');
        t.logError('Set it up on another PC instead (the PC that runs Yaori, for example; Windows 10 22H2 or later, Windows 11, Linux or macOS), with --lan if Yaori runs on a different PC, and enter its URL in Yaori.');
        t.logError('Or search without installing anything: enter a Brave Search API key in Yaori (the menu\'s API keys, "Brave Search (Web search)") and leave the SearXNG URL in the AI model\'s [Details] empty.');
        return true;
    }
    if (state.installed || state.installPlan) return false;
    t.logError('ERROR: Docker is not installed on this PC' + missingInstaller(t.platform) + '. Nothing was changed.');
    t.logError(t.platform === 'linux' ? 'Install Docker Engine (https://docs.docker.com/engine/install/), then run this again.'
        : 'Install Docker Desktop (https://docs.docker.com/desktop/), start it once (it asks you to accept its agreement), then run this again.');
    t.logError('Or search without installing anything: enter a Brave Search API key in Yaori (the menu\'s API keys, "Brave Search (Web search)") and leave the SearXNG URL in the AI model\'s [Details] empty.');
    return true;
}
/** How Docker is had, as a line of "This will:" ("" when it only runs). */
function dockerLine(state) {
    if (state.docker) return '  - use Docker (' + [state.docker.command, ...state.docker.prefix].join(' ') + ')';
    if (state.installPlan) return '  - install Docker: ' + state.installPlan.text;
    return state.installed ? '  - start Docker (it is installed but does not answer)' : '';
}
/** What opening it to the LAN does, as lines of "This will:". */
function lanLines(net, platform) {
    if (!net.options.lan) return [];
    const { lan } = net;
    if (platform === 'linux') return [
        '  - let the other PCs of the LAN use it: it listens on this PC\'s LAN address' + (lan.length > 1 ? 'es' : '') + ' (' + lan.map((entry) => entry.address).join(', ') + ') and 127.0.0.1 only.',
        '    Docker\'s published ports are not filtered by ufw or firewalld, so no firewall rule is added: any device that can reach',
        '    ' + (lan.length > 1 ? 'those addresses' : 'that address') + ' can search with it (SearXNG has no password). Keep this PC behind the router (not reachable from the Internet).',
    ];
    return [
        '  - let the other PCs of the LAN (' + (platform === 'win32' ? 'the local subnet' : net.networks.join(', ')) + ') use it: it listens on every address,',
        '    and the firewall is opened to the LAN only. SearXNG has no password: every PC of the LAN can search with it.',
    ];
}
/** What the setup will do, said before it is asked. */
function announce(state, net, places, t) {
    const { options } = net;
    t.log('Yaori: SearXNG setup (the Web search of a local LLM)' + (options.lan ? ', for the LAN' : ''));
    t.log('');
    t.log('This will:');
    const docker = dockerLine(state);
    if (docker) t.log(docker);
    t.log('  - write ' + places.settingsFile + ' unless it is there (the json format on, the limiter off, a secret of its own)');
    t.log('  - download ' + IMAGE + ' and run it as ' + CONTAINER + ' on port ' + options.port + '; start-all starts it and stop-all stops it (it does not start by itself)');
    t.log('  - check ' + places.base + '/search?format=json');
    for (const line of lanLines(net, t.platform)) t.log(line);
}
/** --yes, or the person's "y"; false: nothing was changed (said). */
async function confirmed(options, files, t) {
    if (options.yes) return true;
    if (!files.interactive) { t.logError('Nothing was changed: run it again with --yes to go on without being asked.'); return false; }
    const answer = String(await files.askUser('Go on? [y/N]: ')).trim().toLowerCase();
    if (answer === 'y' || answer === 'yes') return true;
    t.log('Cancelled. Nothing was changed.');
    return false;
}
/** Docker installed when it is not here (state.docker when it answers at once). An exit code when the setup ends here, else null. */
function installDocker(state, t) {
    const { installPlan } = state;
    if (state.docker || !installPlan) return null;
    t.log('Installing Docker: ' + installPlan.text);
    if (!t.shown(installPlan.command, installPlan.args, installPlan.shell ? { shell: true } : {}).ok) {
        t.logError('ERROR: Docker could not be installed (see the messages above). Install Docker Desktop (Windows, macOS) or Docker Engine (Linux), then run this again.');
        return 1;
    }
    state.docker = dockerCommand({ platform: t.platform, run: t.quiet, env: t.env, exists: t.exists });
    if (state.docker || !installPlan.restartHint) return null;
    t.log('');
    t.log('Docker Desktop was installed. Start it once (it may ask to restart this PC and to turn on WSL 2 on Windows),');
    t.log('let it start when you sign in (its setting "Start Docker Desktop when you sign in"), then run this again.');
    return AGAIN_EXIT;
}
/** Docker Desktop started and waited for when Docker does not answer. An exit code when it still does not, else null. */
async function startDocker(state, t) {
    if (state.docker) return null;
    const app = dockerDesktopApp(t.platform, t.env, t.exists);
    if (app) {
        t.log('Starting Docker Desktop ...');
        t.detached(app.command, app.args);
        await waitUntil(() => Boolean(state.docker = dockerCommand({ platform: t.platform, run: t.quiet, env: t.env, exists: t.exists })), { timeoutMs: t.waitMs, intervalMs: 3000, sleep: t.sleep });
    }
    if (state.docker) return null;
    t.logError('ERROR: Docker does not answer' + (app ? ' (waited ' + Math.round(t.waitMs / 60000) + ' minutes after starting Docker Desktop)' : '') + '.');
    const cli = dockerCli(t.platform, t.env, t.exists) || 'docker';
    for (const line of dockerTrouble(t.output(cli, ['info']).output, t.platform)) t.logError(line);
    // v0.8.15.155: on Windows and macOS, Docker Desktop is there but not ready: what to do is in Docker Desktop,
    // then this is run again (the setup window says so).
    return app ? AGAIN_EXIT : 1;
}
/** The settings file: kept when it is there and turns the json format on, written when it is not. False: said why not. */
function settingsReady(settingsFile, files, t, deps) {
    if (!t.exists(settingsFile)) {
        files.writeFile(settingsFile, settingsYaml(deps.secret || crypto.randomBytes(32).toString('hex')));
        t.log('Wrote ' + settingsFile + '.');
        return true;
    }
    let text = '';
    try { text = storedFile.requiredStoredText(settingsFile, files.readFile); } catch (error) { t.logError('ERROR: ' + settingsFile + ' could not be read (' + error.message + ').'); return false; }
    if (!jsonFormatOn(text)) {
        t.logError('ERROR: ' + settingsFile + ' does not turn on the json format, which the Characters ask for.');
        t.logError('Add "json" under search: formats: there (or delete the file to have it written again), then run this again.');
        return false;
    }
    t.log('Keeping ' + settingsFile + ' (it is there).');
    return true;
}
/**
 * v0.8.15.156 (SEC155-01 of the security review of v0.8.15.155): on Linux, Docker's published ports go past ufw and
 * firewalld (Docker forwards them before those rules), so with --lan it no longer listens on every address with a ufw
 * rule that does not hold: it listens on this PC's LAN addresses and 127.0.0.1 only, and says that the firewall does
 * not limit it. Windows and macOS (Docker Desktop) keep every address and the firewall rule.
 */
function bindsOf(net, platform) {
    if (!net.options.lan) return ['127.0.0.1'];
    return platform === 'linux' ? ['127.0.0.1', ...net.lan.map((entry) => entry.address)] : ['0.0.0.0'];
}
/** The container started and waited for, its search checked, its start recorded for start-all. False: said why not. */
async function runContainer(docker, net, places, t) {
    const { options } = net, { base } = places;
    const dockerArgs = (...args) => [...docker.prefix, ...args];
    t.log('Starting SearXNG in Docker (the first time downloads ' + IMAGE + ') ...');
    t.shown(docker.command, dockerArgs('rm', '-f', CONTAINER), {}); // the one started before, if any (Docker 23 and later: no error without one)
    const started = t.shown(docker.command, dockerArgs('run', '-d', '--name', CONTAINER, '--restart', 'no',
        ...bindsOf(net, t.platform).flatMap((bind) => ['-p', bind + ':' + options.port + ':8080']), '-v', places.dir + ':/etc/searxng', IMAGE), {});
    if (!started.ok) {
        t.logError('ERROR: SearXNG could not be started in Docker. See the messages above (is port ' + options.port + ' used by another program? then stop that program and set it up again).');
        return false;
    }
    t.log('Waiting for SearXNG (up to ' + Math.round(t.waitMs / 60000) + ' minutes) ...');
    if (!(await waitUntil(() => answering(base, t.fetchImpl), { timeoutMs: t.waitMs, intervalMs: 2000, sleep: t.sleep }))) {
        try { await checkSearch(base, t.fetchImpl); } catch (error) { t.logError('ERROR: SearXNG does not work at ' + base + ': ' + error.message); }
        t.logError('Its messages: ' + [docker.command, ...dockerArgs('logs', CONTAINER)].join(' '));
        return false;
    }
    const local = await checkSearch(base, t.fetchImpl);
    t.log('Works: SearXNG at ' + base + ' (' + local.results + ' results, ' + local.ms + ' ms)');
    t.log('  - have start-all start it and stop-all stop it: ' + launch.LAUNCH_FILE + ' "' + LAUNCH_KEY + '"');
    places.writeLaunch(launchEntry(docker, options.port));
    if (!local.results) t.log('Note: no results now: its search engines may be refusing it for a while; the Characters then answer without search.');
    t.log('');
    return true;
}
/** The id of the image here (none: ''). */
function imageId(docker, t) {
    const said = t.output(docker.command, [...docker.prefix, 'image', 'inspect', IMAGE, '--format', '{{.Id}}']);
    return said.ok ? said.output.trim() : '';
}
/**
 * T311 (--pull, the window's update): Docker Hub's newest image pulled, then started as runContainer does; when it does not work,
 * the image that was here before is named again and started, so that the search works as before (the run still fails: not updated).
 */
async function updatedContainer(docker, net, places, t) {
    const before = imageId(docker, t);
    t.log('Pulling the newest ' + IMAGE + ' ...');
    if (!t.shown(docker.command, [...docker.prefix, 'pull', IMAGE], {}).ok) { t.logError('ERROR: ' + IMAGE + ' could not be pulled. See the messages above; SearXNG stays as it was.'); return false; }
    if (await runContainer(docker, net, places, t)) return true;
    if (!before || before === imageId(docker, t)) return false;
    t.logError('The newest image does not work: going back to the one before (' + before.slice(0, 19) + ').');
    if (t.shown(docker.command, [...docker.prefix, 'tag', before, IMAGE], {}).ok) await runContainer(docker, net, places, t);
    return false;
}
/** One step of the firewall done and, when it has a check, checked. False: said why not. */
function firewallStep(step, port, t) {
    t.log('  - ' + step.text);
    const error = stepError(step, t.shown(step.command, step.args, {}), t.quiet, ruleRefused(port)); // T73 (R13): the one judge
    if (error) t.logError(error);
    return !error;
}
/** --lan: the firewall opened to the LAN (not on Linux), the LAN address checked, and what the other PC does. Its URL, or null (said). */
async function lanReady(net, t, deps) {
    const { options, lan } = net;
    const firewall = t.platform === 'linux' ? { steps: [], notes: [] } : firewallPlan({ platform: t.platform, port: options.port, networks: net.networks, ruleName: FIREWALL_RULE, run: t.quiet, programs: dockerPrograms(t.env), ...(deps.capture ? { capture: deps.capture } : {}) });
    for (const step of firewall.steps) if (!firewallStep(step, options.port, t)) return null;
    const shownBase = 'http://' + lan[0].address + ':' + options.port;
    try {
        const result = await checkSearch(shownBase, t.fetchImpl);
        t.log('Works on the LAN: SearXNG at ' + shownBase + ' (' + result.results + ' results, ' + result.ms + ' ms)');
    } catch (error) {
        t.logError('ERROR: The check on the LAN address failed: ' + error.message);
        return null;
    }
    for (const note of firewall.notes) t.log('Note: ' + note);
    t.log('');
    t.log('On the PC that runs Yaori:');
    t.log(require('./local-server-setup.js').checkFromAkaneChat(lan[0].address)); // v0.8.19.207 (was: setup-searxng --check)
    if (lan.length > 1) t.log('    (this PC has more than one LAN address: ' + lan.map((entry) => entry.address).join(', ') + '; use the one that PC reaches)');
    return shownBase;
}
/** The last lines: what to do in Yaori, and what keeps SearXNG running. */
function closing(shownBase, options, t) {
    for (const line of screenSteps(shownBase)) t.log(line);
    t.log('');
    t.log('start-all starts SearXNG and stop-all stops it; Docker itself must run then' + (t.platform === 'linux' ? ' (the Docker service starts with the PC).' : ': let Docker Desktop start when you sign in.'));
    if (options.lan) t.log('Give this PC a fixed address (for example a DHCP reservation in the router): if it changes, Yaori cannot reach SearXNG.');
}
/** The LAN this PC is on when --lan is given (its addresses and networks); null: it has none (said). */
function lanOf(options, t, deps) {
    const target = lanTarget(options.lan, deps.interfaces, 'SearXNG', t.logError); // R13: local-server-setup.js
    return target && { options, lan: target.lan, networks: target.networks };
}

async function main(argv, deps = {}) {
    const t = toolsOf(deps), files = filesOf(deps);
    let options;
    try { options = parseArgs(argv); } catch (error) { t.logError('ERROR: ' + error.message); return 2; }

    const net = lanOf(options, t, deps);
    if (!net) return 1;
    const places = placesOf(options, deps);
    const state = dockerHere(t);
    if (dockerUnavailable(state, t, deps)) return 1;

    announce(state, net, places, t);
    if (!(await confirmed(options, files, t))) return 1;
    t.log('');

    const ended = installDocker(state, t) ?? await startDocker(state, t);
    if (ended !== null) return ended;
    if (!settingsReady(places.settingsFile, files, t, deps)) return 1;
    if (!(await (options.pull ? updatedContainer : runContainer)(state.docker, net, places, t))) return 1;

    const shownBase = options.lan ? await lanReady(net, t, deps) : places.base;
    if (shownBase === null) return 1;
    closing(shownBase, options, t);
    return 0;
}

module.exports = { DOCKER_DESKTOP_WINDOWS_10, DOCKER_DESKTOP_WINDOWS_11, dockerDesktopTooOld, AGAIN_EXIT, DEFAULT_PORT, IMAGE, CONTAINER, FIREWALL_RULE, SERVER_FOLDER, LAUNCH_KEY, LOCAL_DIR, dockerPrograms, parseArgs, updatedContainer, installDir, launchEntry, settingsYaml, jsonFormatOn, dockerCommand, dockerCli, dockerTrouble, dockerInstallPlan, checkSearch, screenSteps, main };

if (require.main === module) {
    main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => {
        console.error('ERROR: ' + (error && error.message ? error.message : String(error)));
        process.exitCode = 1;
    });
}
