'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, spawnSync } = require('node:child_process');
const { serverDir, SERVER_DIRS } = require('./install-layout.js');
const localLaunch = require('./local-launch.js'); // v0.8.16.1
const storedFile = require('./stored-file.cjs'); // v0.8.20.16 (R10): the one entry for reading stored data
const starting = require('./starting-window.js'); // v0.8.19.168

const VERSION = '0.9.104.3';
function parseArgs(argv) {
    const options = {
        configPath: null,
        dryRun: false,
        shutdown: false,
        baseDir: null,
    };

    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--dry-run') {
            options.dryRun = true;
            continue;
        }
        if (arg === '--shutdown') {
            options.shutdown = true;
            continue;
        }
        if (arg === '--config') {
            const value = argv[i + 1];
            if (!value) throw new Error('--config requires a path');
            options.configPath = value;
            i += 1;
            continue;
        }
        // T196: the Launcher folder of the installation to work on, when it is not this one (Deploy stops an installation with the
        // Launcher of the release it updates to: deploy.js launcherCommand).
        if (arg === '--base') {
            const value = argv[i + 1];
            if (!value) throw new Error('--base requires a path');
            options.baseDir = path.resolve(value);
            i += 1;
            continue;
        }
        throw new Error(`Unknown argument: ${arg}`);
    }

    return options;
}

function validPort(value, label) {
    if (!Number.isSafeInteger(value) || value < 1 || value > 65535) {
        throw new Error(`${label} must be an integer from 1 to 65535`);
    }
    return value;
}

function positiveInteger(value, label) {
    if (!Number.isSafeInteger(value) || value <= 0) {
        throw new Error(`${label} must be a positive integer`);
    }
    return value;
}

function assertKnownFields(value, fields, location) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error(`${location}: must be an object.`);
    }
    for (const key of Object.keys(value)) {
        if (!fields.includes(key)) throw new Error(`${location}: unknown field '${key}'.`);
    }
}

const SETTINGS_FIELDS = ['schemaVersion', 'paths', 'entrypoint', 'autoStart', 'consoleWindows', 'shutdown'];
// v0.8.10.5: console windows of the Characters and of the screens (Akane Chat, LLM Activity, Heaven's Door,
// Crazy Diamond, Gold Experience, D4C): "hidden" or "visible". Akane Chat, Heaven's Door and Crazy Diamond read the same setting.
const CONSOLE_WINDOW_FIELDS = ['characters', 'screens'];
const CONSOLE_WINDOW_VALUES = ['hidden', 'visible'];
// v0.8.10.3: Akane Chat and the Characters always start; the other screens start only when wanted
// (from Akane Chat's menu), unless autoStart turns them on here; T287: and after an update when they ran before it.
// v0.8.18.0: Crazy Diamond is gone (taken into Akane Chat): no autoStart and no path of it (the update's merge drops them).
const AUTO_START_FIELDS = ['llmActivity', 'heavensDoor'];
// v0.8.19.1: Gold Experience (v0.8.10.17 to v0.8.19.0; it created the Characters) is a part of Heaven's Door: no path of it (the
// update's merge drops it). A creation in progress finishes or rolls back when Heaven's Door stops.
// D4C (the copy from SillyTavern) is started from Akane Chat's menu, and by the Launcher only after an update when it ran before it (T287); its path is needed to stop it.
const PATH_FIELDS = ['llmActivity', 'akaneChat', 'independentCharacters', 'heavensDoor', 'd4c'];
const SHUTDOWN_FIELDS = ['timeoutMs', 'pollIntervalMs', 'requestTimeoutMs'];

/** v0.8.20.16 (loadConfig, 16, in units of meaning): `paths` names every program's folder. */
function checkPaths(paths, location) {
    assertKnownFields(paths, PATH_FIELDS, `${location} paths`);
    for (const key of PATH_FIELDS) {
        if (typeof paths[key] !== 'string' || !paths[key].trim()) {
            throw new Error(`${location} paths.${key} must be a non-empty string`);
        }
    }
}
/** v0.8.20.16: `autoStart`, true or false for each program started with start-all. */
function checkedAutoStart(autoStart, location) {
    assertKnownFields(autoStart, AUTO_START_FIELDS, `${location} autoStart`);
    for (const key of AUTO_START_FIELDS) {
        if (typeof autoStart[key] !== 'boolean') throw new Error(`${location} autoStart.${key} must be true or false`);
    }
    return Object.fromEntries(AUTO_START_FIELDS.map((key) => [key, autoStart[key]]));
}
/** v0.8.20.16: `consoleWindows`, "hidden" or "visible" for each kind of program. */
function checkedConsoleWindows(consoleWindows, location) {
    assertKnownFields(consoleWindows, CONSOLE_WINDOW_FIELDS, `${location} consoleWindows`);
    for (const key of CONSOLE_WINDOW_FIELDS) {
        if (!CONSOLE_WINDOW_VALUES.includes(consoleWindows[key])) throw new Error(`${location} consoleWindows.${key} must be "hidden" or "visible"`);
    }
    return Object.fromEntries(CONSOLE_WINDOW_FIELDS.map((key) => [key, consoleWindows[key]]));
}
/**
 * config/settings.json is the only Launcher configuration file. Strict schema: unknown fields are
 * rejected, every value is required, and nothing is defaulted. A missing file is an error.
 */
function loadConfig(baseDir, explicitConfigPath = null) {
    const configPath = explicitConfigPath
        ? path.resolve(baseDir, explicitConfigPath)
        : path.join(baseDir, 'config', 'settings.json');
    const location = explicitConfigPath ? configPath : 'config/settings.json';

    const parsed = storedFile.storedJson(configPath, storedFile.storedObject); // v0.8.20.16 (R10): the one entry
    if (parsed === null) throw new Error(`[Config] required settings.json is missing: ${configPath}`);
    assertKnownFields(parsed, SETTINGS_FIELDS, location);
    if (parsed.schemaVersion !== 1) {
        throw new Error(`${location} schemaVersion is not supported: ${String(parsed.schemaVersion)}`); // v0.8.22.1: names the file, as the other errors of the settings do
    }

    checkPaths(parsed.paths, location);

    if (typeof parsed.entrypoint !== 'string' || !parsed.entrypoint.trim()) {
        throw new Error(`${location} entrypoint must be a non-empty string`);
    }
    const entrypoint = parsed.entrypoint.trim();

    const autoStart = checkedAutoStart(parsed.autoStart, location);
    const consoleWindows = checkedConsoleWindows(parsed.consoleWindows, location);

    assertKnownFields(parsed.shutdown, SHUTDOWN_FIELDS, `${location} shutdown`);
    const shutdown = Object.fromEntries(SHUTDOWN_FIELDS.map((key) => [key, positiveInteger(parsed.shutdown[key], `${location} shutdown.${key}`)]));

    return {
        configPath,
        entrypoint,
        autoStart,
        consoleWindows,
        shutdown,
        paths: Object.fromEntries(
            PATH_FIELDS.map((key) => [key, path.resolve(baseDir, parsed.paths[key])]),
        ),
    };
}

function isDirectory(target) {
    try {
        return fs.statSync(target).isDirectory();
    } catch {
        return false;
    }
}

function isFile(target) {
    try {
        return fs.statSync(target).isFile();
    } catch {
        return false;
    }
}

function enumerateIndependentCharacters(characterRoot, entrypoint) {
    if (!isDirectory(characterRoot)) {
        return {
            characters: [],
            warnings: [`Characters folder not found: ${characterRoot}`],
        };
    }

    const characters = [];
    const warnings = [];
    const names = fs.readdirSync(characterRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .map((entry) => entry.name)
        .sort((a, b) => a.localeCompare(b, 'en'));

    for (const name of names) {
        const cwd = path.join(characterRoot, name);
        const startPath = path.join(cwd, entrypoint);
        if (!isFile(startPath)) {
            warnings.push(`Skipped Character folder without ${entrypoint}: ${cwd}`);
            continue;
        }
        characters.push({
            kind: 'independentCharacter',
            name,
            cwd,
            entrypoint,
        });
    }

    return { characters, warnings };
}

/**
 * v0.8.18.0 (a BANned Character is not started; it stays a target of the update): the Characters
 * Akane Chat has BANned (its config/independent-characters.json `banned`). v0.8.20.16 (R10): a registry that cannot be read is
 * an error and nothing is started (it was a warning and BANned nothing: the BANned Characters were started).
 */
/**
 * v0.8.19.158 (a Character checked Always on is never stopped automatically; a server without a screen ends after a while):
 * the Characters set always on in Akane Chat's registry (`instances[].alwaysOn`). v0.8.20.16 (R10): a registry that cannot be read
 * is an error and that stop does nothing (it was a warning and none: the Characters set always on were stopped too).
 */
function alwaysOnCharacterIds(akaneChatDir) {
    const { instances } = storedRegistry(akaneChatDir);
    return new Set(instances.filter((entry) => entry.alwaysOn === true).map((entry) => entry.instanceId));
}
/**
 * v0.8.20.16 (R10): Akane Chat's registration of the Characters (config/independent-characters.json) through the one entry: its
 * `instances` (the list Akane Chat requires) and `banned` (a list, or not there). No file: no Character registered. A file that
 * cannot be read, or whose lists are no lists, is an error naming it. It was a warning and "none": without a screen everything
 * was stopped, the Characters set always on too, and at a start the BANned Characters were started.
 */
function storedRegistry(akaneChatDir) {
    const file = path.join(akaneChatDir, 'config', 'independent-characters.json');
    return storedFile.storedJson(file, registryLists) ?? { instances: [], banned: [] };
}
/** For the entry: the two lists of the registration (the reason is thrown). */
function registryLists(value) {
    const registry = storedFile.storedObject(value);
    if (!Array.isArray(registry.instances)) throw new Error('"instances" is not a list');
    if (registry.banned !== undefined && !Array.isArray(registry.banned)) throw new Error('"banned" is not a list');
    const banned = registry.banned ?? [];
    registry.instances.forEach((entry, index) => registered(entry, `instances[${index}]`));
    banned.forEach((entry, index) => registered(entry, `banned[${index}]`));
    return { instances: registry.instances, banned };
}
/** One Character of the registration has its ID (the reason is thrown: an entry without one is not passed over). */
function registered(entry, where) {
    if (!entry || typeof entry !== 'object' || typeof entry.instanceId !== 'string' || !entry.instanceId) throw new Error(`"${where}.instanceId" is not a Character's ID`);
    if (entry.alwaysOn !== undefined && typeof entry.alwaysOn !== 'boolean') throw new Error(`"${where}.alwaysOn" is not true or false`);
}
/** v0.8.19.158: Akane Chat runs stop-all with YAORI_STOP_SCREENLESS=1 when no screen has been open for ten minutes. */
function screenlessAsked(env = process.env) { return { screenless: env.YAORI_STOP_SCREENLESS === '1' }; }
/**
 * v0.8.19.158: the stop plan; without a screen (options.screenless) the Characters set always on are left out of it (`kept`).
 */
function shutdownPlanFor(config, options) {
    const plan = buildShutdownPlan(config);
    if (!options.screenless) return { ...plan, kept: [] };
    const always = alwaysOnCharacterIds(config.paths.akaneChat);
    const kept = plan.items.filter((item) => item.kind === 'independentCharacter' && always.has(item.name));
    const keep = (items) => items.filter((item) => !kept.includes(item));
    return { ...plan, items: keep(plan.items), stages: plan.stages.map((stage) => ({ ...stage, items: keep(stage.items) })), kept };
}
/** v0.8.19.158: the local servers stop after everything, unless a Character set always on was kept (it may use them). */
async function localServersAfter(plan, options) {
    if (!plan.kept.length) return stopLocalServers(options);
    const lines = [...plan.kept.map((item) => `KEEP independentCharacter ${item.name} (always on)`), 'KEEP localServers (a Character always on may use them)'];
    return { lines, stopped: 0, alreadyStopped: 0, failures: 0 };
}

function bannedCharacterIds(akaneChatDir) {
    const { banned } = storedRegistry(akaneChatDir);
    return new Set(banned.map((entry) => entry.instanceId));
}

function makeModuleItem(kind, label, cwd, entrypoint) {
    return {
        kind,
        name: label,
        cwd,
        entrypoint,
        available: isDirectory(cwd) && isFile(path.join(cwd, entrypoint)),
    };
}

/**
 * v0.8.13.61: Linux is supported. settings.json names the Windows entry ("start.cmd"); on Linux every component ships the
 * same script as start.sh next to it, so the launcher starts that one. Windows is unchanged (the setting as it is).
 */
function launchEntrypoint(entrypoint, platform = process.platform) {
    if (platform === 'win32') return entrypoint;
    return /\.cmd$/iu.test(entrypoint) ? entrypoint.replace(/\.cmd$/iu, '.sh') : entrypoint;
}

/**
 * T313 (a phone on the LAN could not open AI Model Activity after an update: the screens this start starts listened on this PC only,
 * while Akane Chat gave the phone their LAN address): `lanHosts` are the LAN addresses Akane Chat serves (lanHostsServed); a screen
 * served on the LAN that this start starts is given them as Akane Chat gives them to the screens it starts (YAORI_LAN_HOSTS; none:
 * this PC only, also over a value this Launcher inherited).
 */
function lanScreenItem(item, lanHosts) {
    return { ...item, env: { YAORI_LAN_HOSTS: lanHosts.join(',') } };
}
function buildLaunchPlan(config, platform = process.platform, lanHosts = []) {
    const warnings = [];
    const items = [];
    const entrypoint = launchEntrypoint(config.entrypoint, platform);

    if (config.autoStart.llmActivity) items.push(lanScreenItem(makeModuleItem('llmActivity', 'AI Model Activity', config.paths.llmActivity, entrypoint), lanHosts));
    items.push(makeModuleItem('akaneChat', 'Akane Chat', config.paths.akaneChat, entrypoint));

    const independent = enumerateIndependentCharacters(config.paths.independentCharacters, entrypoint);
    warnings.push(...independent.warnings);
    const banned = bannedCharacterIds(config.paths.akaneChat), skipped = [];
    for (const item of independent.characters) {
        if (banned.has(item.name)) { skipped.push(`BANned Character not started: ${item.name}`); continue; }
        items.push({ ...item, available: true });
    }

    if (config.autoStart.heavensDoor) items.push(lanScreenItem(makeModuleItem('heavensDoor', "Heaven's Door", config.paths.heavensDoor, entrypoint), lanHosts));
    if (config.autoStart.d4c) items.push(makeModuleItem('d4c', 'D4C', config.paths.d4c, entrypoint)); // T287: only started again after an update

    for (const item of items) {
        if (item.available === false) {
            warnings.push(`Module start entry not found: ${item.name} (${path.join(item.cwd, item.entrypoint)})`);
        }
    }

    return { items, warnings, skipped };
}

function parseEnvFile(text) {
    const values = new Map();
    for (const rawLine of text.replace(/^\uFEFF/u, '').split(/\r?\n/u)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const index = line.indexOf('=');
        if (index <= 0) continue;
        const key = line.slice(0, index).trim();
        let value = line.slice(index + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1);
        }
        values.set(key, value);
    }
    return values;
}

function independentCharacterPort(cwd) {
    const envPath = path.join(cwd, '.env');
    const envText = storedFile.storedText(envPath); // v0.8.20.16 (R10): the one entry
    if (envText === null) {
        throw new Error(`Character .env not found: ${envPath}`);
    }
    const values = parseEnvFile(envText);
    const raw = (values.get('YAORI_CHARACTER_PORT') ?? '').trim();
    // v0.8.15.19 (B40, no default): every Character's .env names its port.
    if (!raw) throw new Error(`YAORI_CHARACTER_PORT is not set in ${envPath}`);
    if (!/^\d{1,5}$/u.test(raw)) {
        throw new Error(`YAORI_CHARACTER_PORT is invalid in ${envPath}`);
    }
    return validPort(Number.parseInt(raw, 10), `YAORI_CHARACTER_PORT in ${envPath}`);
}

/**
 * Each fixed service owns its port in its own config/settings.json; Launcher only reads it to know
 * where to send the shutdown request and which listening process to wait for. Only the one port key
 * is read here; the service validates the rest of its file strictly at its own startup.
 */
function servicePort(serviceDir, key, label) {
    const file = path.join(serviceDir, 'config', 'settings.json');
    let parsed;
    try { parsed = storedFile.storedJson(file, storedFile.storedObject); } // v0.8.20.16 (R10): the one entry
    catch (error) {
        throw new Error(`${label} settings.json is unreadable: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (parsed === null) throw new Error(`${label} settings.json is missing: ${file}`);
    return validPort(parsed.ports?.[key], `${label} config/settings.json ports.${key}`);
}

function shutdownItem(kind, name, cwd, port) {
    return {
        kind,
        name,
        cwd,
        host: '127.0.0.1',
        port,
        shutdownPath: '/api/admin/shutdown',
    };
}

function buildShutdownPlan(config) {
    const warnings = [];
    const errors = [];

    const requiredModules = [
        ['heavensDoor', "Heaven's Door", config.paths.heavensDoor],
        ['akaneChat', 'Akane Chat', config.paths.akaneChat],
        ['llmActivity', 'AI Model Activity', config.paths.llmActivity],
    ];
    for (const [, label, cwd] of requiredModules) {
        if (!isDirectory(cwd)) errors.push(`Required module directory not found for shutdown: ${label} (${cwd})`);
    }
    if (!isDirectory(config.paths.independentCharacters)) {
        errors.push(`Characters folder not found for shutdown: ${config.paths.independentCharacters}`);
    }

    const independent = enumerateIndependentCharacters(config.paths.independentCharacters, config.entrypoint);
    warnings.push(...independent.warnings);
    const characterItems = [];
    for (const character of independent.characters) {
        try {
            characterItems.push(shutdownItem(
                'independentCharacter',
                character.name,
                character.cwd,
                independentCharacterPort(character.cwd),
            ));
        } catch (error) {
            errors.push(error instanceof Error ? error.message : String(error));
        }
    }

    const fixedPort = (dir, key, label) => {
        try { return servicePort(dir, key, label); }
        catch (error) { errors.push(error instanceof Error ? error.message : String(error)); return null; }
    };
    const heavensDoor = shutdownItem('heavensDoor', "Heaven's Door", config.paths.heavensDoor, fixedPort(config.paths.heavensDoor, 'heavensDoor', "Heaven's Door"));
    const akaneChat = shutdownItem('akaneChat', 'Akane Chat', config.paths.akaneChat, fixedPort(config.paths.akaneChat, 'akaneChat', 'Akane Chat'));
    const llmActivity = shutdownItem('llmActivity', 'AI Model Activity', config.paths.llmActivity, fixedPort(config.paths.llmActivity, 'llmActivity', 'AI Model Activity'));
    // v0.8.19.167: AI Model Activity leaves its standby on its address (its screen's POWER icon then starts everything again)
    llmActivity.shutdownPath = '/api/admin/shutdown?standby=1';

    // v0.8.19.1: Heaven's Door creates the Characters (Gold Experience until v0.8.19.0): it stops before the Characters and Akane
    // Chat, as Gold Experience did (a creation in progress finishes or rolls back).
    // D4C stops first of all (a migration in progress stops after the item it is writing; it resumes later), when installed.
    const d4c = isDirectory(config.paths.d4c)
        ? shutdownItem('d4c', 'D4C', config.paths.d4c, fixedPort(config.paths.d4c, 'd4c', 'D4C'))
        : null;
    const allItems = [...(d4c ? [d4c] : []), heavensDoor, ...characterItems, akaneChat, llmActivity];
    const endpoints = new Map();
    for (const item of allItems) {
        if (item.port === null) continue; // already reported as a settings error
        const endpoint = `${item.host}:${item.port}`;
        const existing = endpoints.get(endpoint);
        if (existing) {
            errors.push(`Shutdown endpoint collision: ${existing.name} and ${item.name} both use ${endpoint}`);
        } else {
            endpoints.set(endpoint, item);
        }
    }

    return {
        warnings,
        errors,
        items: allItems,
        stages: [
            ...(d4c ? [{ name: 'd4c', label: 'D4C', items: [d4c] }] : []),
            { name: 'heavensDoor', label: "Heaven's Door", items: [heavensDoor] },
            { name: 'independentCharacters', label: 'Characters', items: characterItems },
            { name: 'akaneChat', label: 'Akane Chat', items: [akaneChat] },
            { name: 'llmActivity', label: 'AI Model Activity', items: [llmActivity] },
        ],
    };
}

function consoleHiddenFor(item, consoleWindows) {
    if (!consoleWindows) return false;
    return (item.kind === 'independentCharacter' ? consoleWindows.characters : consoleWindows.screens) === 'hidden';
}

/**
 * v0.8.10.5.1: a hidden console. A detached cmd.exe has no console, so Windows would give the node.exe started by
 * start.cmd a new, visible console. PowerShell's Start-Process -WindowStyle Hidden creates cmd.exe with its own
 * hidden console instead; the PowerShell step runs without a window, and the started cmd.exe is not tied to the
 * Launcher. (Same as console-windows.ts in Akane Chat, Heaven's Door and Crazy Diamond.) T180: the PowerShell step is the one
 * the local servers are started by (local-launch.js hiddenStartPowerShell), for cmd.exe and the start.cmd.
 */
function hiddenCmdPowerShell(directory, script) {
    return localLaunch.hiddenStartPowerShell(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', script], directory);
}

/**
 * What one run is asked or told by whoever starts it (the Launcher by update.js, Deploy or start-all; backup.js by Akane Chat), by
 * name or by the beginning of its name: what an update was told to do (update.js starts the Launcher with it still set), the screens
 * to start again, that the start follows an update, that start-all checked the license, that a backup is the scheduled one.
 */
const ONE_START = ['YAORI_UPDATE_*', 'YAORI_START_AGAIN', 'YAORI_AFTER_UPDATE', 'YAORI_LICENSE_CHECKED', 'YAORI_BACKUP_SCHEDULED'];
/** Takes what one run was asked out of an environment. Names compare without case (Windows). */
function forgetOneStart(env = process.env) {
    const asked = (name) => ONE_START.some((one) => one.endsWith('*') ? name.toUpperCase().startsWith(one.slice(0, -1)) : name.toUpperCase() === one);
    for (const name of Object.keys(env)) if (asked(name)) delete env[name];
}
/**
 * The one place where what one run was asked ends: the environment every program is started with (a screen or a Character:
 * launchItem, also backup.js's starts; a local server: startLocalServer) is this process's own once that is taken out of it. Whoever
 * reads it reads before the first start (main: startRefusal, startAgainAsked; backup.js at its beginning). A program that kept one
 * gave it to the next thing it started together with that one's own (Akane Chat started by an update could not start an update of
 * another kind: update.js refuses two orders; the screens of one update would start again after the next).
 */
function startEnv() {
    forgetOneStart();
    return process.env;
}
/**
 * T296 (a stop right after a start found nothing to stop and said so, and what had been started came up after it): a program takes
 * its lock some time after it was started (the start script, Node.js, the program's first lines), and a stop knows a running program
 * by its lock alone. Whoever starts a program writes when into its folder first (data/starting.json, { since }: here, and where
 * Akane Chat, Heaven's Door and AI Model Activity's standby start one: their instance-lock.ts markStarting), and the program removes
 * it once it holds its lock. While the file is there and younger than START_GRACE_MS, the start is on its way: a stop waits for the
 * lock (startsOnTheirWay). START_GRACE_MS is how long a start counts as coming up wherever one is waited for (Akane Chat's
 * START_GRACE_MS, the standby's START_STEP_LIMIT_MS).
 */
const STARTING_FILE = path.join('data', 'starting.json');
const START_GRACE_MS = 60_000;
/**
 * Writes that `item` is being started now; answers what takes it back (for a start that could not be made). A folder that is not
 * there gets none (nothing starts there); a file that cannot be written is said, and the start goes on.
 */
function markStarting(item) {
    const file = path.join(item.cwd, STARTING_FILE);
    if (!isDirectory(item.cwd)) return () => {};
    try { writeJsonWhole(file, { since: new Date().toISOString() }); }
    catch (error) { console.warn(`WARN ${item.kind} ${item.name}: could not write ${STARTING_FILE}: ${error instanceof Error ? error.message : String(error)}`); }
    return () => fs.rmSync(file, { force: true });
}
/**
 * One start of `item`, written into its folder first (T296: a stop right after it waits for the program's lock). The one place
 * every start of a program by the Launcher passes: after the writing and right before the start it is asked whether the start is
 * still wanted (`stillWanted`: a start-all's and a backup's, startWanted; any other start: no stop runs now, stopRuns). A stop that
 * began meanwhile either finds what was written and waits for the program, or is seen here, and nothing is started.
 */
function launchItem(item, options = {}) {
    const notStarted = markStarting(item);
    try {
        if (!(options.stillWanted || (() => !stopRuns(options.baseDir || __dirname)))()) throw new Error(STOPPED_MEANWHILE);
        return launchOf(item, options);
    } catch (error) { notStarted(); throw error; }
}
/** v0.8.22.1 (launchItem, 14, in units of meaning): one start, by the platform and by whether its console is hidden. */
function launchOf(item, options) {
    const platform = options.platform || process.platform;
    // v0.8.10.5: a hidden console tells start.cmd not to wait for a key press on errors (YAORI_HIDDEN_CONSOLE).
    const hidden = consoleHiddenFor(item, options.consoleWindows);
    const env = { ...startEnv(), ...options.itemEnv, ...item.env }; // v0.8.22.1: itemEnv (what this start asks of the program; none: nothing added); T313: the item's own
    if (hidden) env.YAORI_HIDDEN_CONSOLE = '1';
    else delete env.YAORI_HIDDEN_CONSOLE;
    if (platform !== 'win32') return launchOnLinux(item, env, options);
    return hidden ? launchHiddenOnWindows(item, env, options) : launchVisibleOnWindows(item, env, options);
}
/** A start that could not be made is reported instead of ending the Launcher (v0.8.10.5.2). */
function reportStartError(child, item) {
    if (typeof child.once === 'function') child.once('error', (error) => { console.error(`ERROR ${item.kind} ${item.name}: could not be started: ${error.message}`); process.exitCode = 1; });
}
/**
 * v0.8.13.61 (Linux; T267: macOS too): no console windows. The component's start.sh runs under /bin/sh (so a lost executable bit
 * does not matter) in its own session (detached), not tied to the launcher; its output is in its data/log/console.txt.
 */
function launchOnLinux(item, env, options) {
    const child = (options.spawnFn || spawn)(options.shell || '/bin/sh', [item.entrypoint], { cwd: item.cwd, detached: true, stdio: 'ignore', env });
    reportStartError(child, item);
    if (typeof child.unref === 'function') child.unref();
    return child;
}
/** Windows, a hidden console: the Launcher waits for these short PowerShell steps (they are not unref'd) before it exits. */
function launchHiddenOnWindows(item, env, options) {
    const child = (options.spawnFn || spawn)('powershell.exe', hiddenCmdPowerShell(item.cwd, item.entrypoint), { cwd: item.cwd, stdio: 'ignore', windowsHide: true, env });
    reportStartError(child, item);
    return child;
}
/** Windows, a console of its own. */
function launchVisibleOnWindows(item, env, options) {
    const comspec = options.comspec || process.env.ComSpec || 'cmd.exe';
    const child = (options.spawnFn || spawn)(comspec, ['/d', '/s', '/c', item.entrypoint], { cwd: item.cwd, detached: true, stdio: 'ignore', windowsHide: false, env });
    if (typeof child.unref === 'function') child.unref();
    return child;
}

function formatTimestamp(date = new Date()) {
    return date.toISOString();
}

function writeLatestLog(baseDir, lines) {
    // v0.8.13.63: one log folder, data/log, next to console.txt (there was a second, data/logs).
    const logDir = path.join(baseDir, 'data', 'log');
    fs.mkdirSync(logDir, { recursive: true });
    const logPath = path.join(logDir, 'launcher-latest.log');
    fs.writeFileSync(logPath, `${lines.join('\n')}\n`, 'utf8');
    return logPath;
}

/**
 * v0.8.13.32: whether a planned item already runs, asked of the program's own lock, the same one that refuses a second
 * start: a Character's ownership/lock.sqlite, a screen's data/instance/lock.sqlite (instance-lock.ts). It is held from
 * the very start of the program until it ends (the operating system drops it then), so a program still starting counts
 * as running and another program using the same port does not. Taken and let go at once when free; a program starting
 * at that moment waits for it (1 second). null: free (or no lock yet: never started here).
 * Returns { role, pid } of the holder when it is held (each may be undefined when not recorded).
 */
const INSTANCE = path.join('data', 'instance');
const LOCK_LOCATIONS = { independentCharacter: 'ownership', llmActivity: INSTANCE, akaneChat: INSTANCE, heavensDoor: INSTANCE, d4c: INSTANCE };
/** v0.8.13.34: the app name each screen writes into its holder.json (instance-lock.ts). */
// v0.8.19.157: the holders' names in data/instance/holder.json (the program's; AI Model Activity is the name shown)
const EXPECTED_APPS = { llmActivity: 'LLM Activity', akaneChat: 'Akane Chat', heavensDoor: "Heaven's Door", d4c: 'D4C' };
let sqliteModule = null;
function loadSqlite() {
    if (sqliteModule) return sqliteModule;
    // Node.js 22 prints an "experimental" notice for SQLite; it says nothing about the Launcher.
    const emit = process.emitWarning;
    process.emitWarning = (warning, ...rest) => {
        if (/SQLite is an experimental feature/u.test(String(warning?.message ?? warning))) return;
        emit.call(process, warning, ...rest);
    };
    try { sqliteModule = require('node:sqlite'); } finally { process.emitWarning = emit; }
    return sqliteModule;
}

function lockHolder(item, options = {}) {
    if (options.lockHolderFn) return options.lockHolderFn(item);
    const location = LOCK_LOCATIONS[item.kind];
    if (!location) return null;
    const directory = path.join(item.cwd, location);
    return lockHeld(path.join(directory, 'lock.sqlite')) ? describeHolder(item.kind, directory) : null;
}
/** Whether another process holds the lock file `file` (taken and let go at once when it is free; no such file: free). */
function lockHeld(file) {
    if (!isFile(file)) return false;
    const lock = takeLock(file);
    if (!lock) return true;
    try { lock.close(); } catch { /* holds nothing */ }
    return false;
}
/** The exclusive lock on the SQLite file `file` (nothing is written), to close when done; null: another process holds it now. */
function takeLock(file) {
    const { DatabaseSync } = loadSqlite();
    const db = new DatabaseSync(file);
    try {
        db.exec('PRAGMA busy_timeout=0;');
        db.exec('PRAGMA journal_mode=MEMORY;'); // no journal file, which a backup would copy (OFF is refused by the newer Node.js)
        db.exec('BEGIN EXCLUSIVE;');
        return db;
    } catch (error) {
        try { db.close(); } catch { /* holds nothing */ }
        const code = Number(error?.errcode) & 0xff;
        if (code !== 5 && code !== 6) throw error;
        return null;
    }
}

/**
 * Who holds it: { role, pid, app } as the holder recorded it (v0.8.13.34: stop-all uses pid and app to know which
 * process to ask; starting uses it for the log only). Fields it could not read are undefined.
 */
function describeHolder(kind, directory) {
    try {
        if (kind !== 'independentCharacter') {
            const raw = JSON.parse(fs.readFileSync(path.join(directory, 'holder.json'), 'utf8'));
            return { role: 'runtime', pid: Number.isSafeInteger(raw.pid) && raw.pid > 0 ? raw.pid : undefined, app: typeof raw.app === 'string' ? raw.app : undefined };
        }
        const marker = fs.readdirSync(directory).find((entry) => /^[1-9][0-9]*$/u.test(entry));
        if (!marker) return { role: undefined, pid: undefined };
        const raw = JSON.parse(fs.readFileSync(path.join(directory, marker), 'utf8'));
        return { role: typeof raw.role === 'string' ? raw.role : undefined, pid: Number(marker) };
    } catch {
        return { role: undefined, pid: undefined };
    }
}

/** v0.8.13.32: Launcher lines on the screen: ERROR lines through console.error (so they are [ERROR] in console.txt and in "Recent errors"), WARN lines through console.warn. */
function printLogLines(lines, logPath) {
    printLines(lines);
    console.log(`log=${logPath}`);
}
function printLines(lines) {
    for (const line of lines) {
        if (line.startsWith('ERROR ')) console.error(line);
        else if (line.startsWith('WARN ')) console.warn(line);
        else console.log(line);
    }
}

/**
 * v0.8.16.1 (the product is portable, so the local servers have no autostart; start-all starts the local LLM too, through the Launcher): servers/local/launch.json names the local servers set up on this PC (the image
 * server, the Ollama servers and the balancer, the BGE-M3 sparse server, SearXNG; local-launch.js). start-all starts
 * every entry that does not run (its health does not answer and no process of its last start is alive), before the
 * product's programs; stop-all stops every entry after them. No file: nothing was set up on this PC, nothing is done.
 */
function localServersDir(baseDir) { return serverDir(path.resolve(baseDir, '..'), SERVER_DIRS.local); }

/**
 * v0.8.19.163 ("HTTP 502": the balancer of the GPUs ran on, the Ollama servers behind it had ended): a local server found running
 * is not started again, but the parts of it that ended (its commands whose recorded process is gone, local-launch.js endedSteps) are.
 */
async function keptLocalServer(launch, resolved, key, entry, state, deps) {
    const ended = launch.endedSteps ? launch.endedSteps(resolved, deps.isPidAlive) : [];
    if (!ended.length) return { lines: [`RUNNING localServer ${key} ${entry.label}${state.healthy ? '' : ' (starting)'} (not started again)`], failed: false };
    const all = launch.restartSteps(resolved, ended, deps);
    const lines = [`RESTART localServer ${key} ${entry.label}: the parts that had ended (${ended.map((index) => resolved.start[index].command).join(', ')}) pid=${ended.map((index) => all[index]).join(',')}`];
    const parts = await partsOnTheirWay(launch, resolved, key, entry, all, await launch.confirmStart(resolved, all, deps), deps); // v0.8.22.93 (T78)
    return { lines: [...lines, ...parts.lines], failed: parts.failed };
}

/**
 * v0.8.22.93 (T78: after the OS restarted by itself in the night, the local LLM of the LAN answered nothing; start-all had said
 * START): right after a start, the parts of a server that ended at once while the others run (the balancer of the GPUs, its port
 * taken) make it an ERROR, not a START. When Ollama's own app holds the port (an update of Ollama puts its sign-in shortcut back),
 * it is ended as the setup ends it and those parts are started once again (Q46-A). `started`: confirmStart's answer for `pids`.
 * { lines, failed }.
 */
async function partsOnTheirWay(launch, resolved, key, entry, pids, started, deps) {
    let check = started;
    let ended = endedIndexes(pids, check, resolved);
    // v0.8.17.2: a server that ends right after its start (its settings of an earlier version refused, its program missing)
    // is an error here, not a START (it was reported as started while nothing listened); v0.8.22.93: so are its parts started again
    if (!check.healthy && !check.alive.length) return { lines: [`ERROR localServer ${key} ${entry.label}: ended right after it was started (pid=${pids.join(',')}); its log in ${resolved.dir} says why (when its settings are of an earlier version, run its setup again)`], failed: true, pids };
    if (check.healthy || !ended.length) return { lines: [], failed: false, pids };
    const holder = await launch.portHolder(resolved, deps);
    const freed = holder === 'ollama' ? launch.stopOllamaApp(deps) : null;
    if (!freed) return { lines: [partsEndedLine(resolved, key, entry, ended, holder, deps)], failed: true, pids };
    const lines = freed.map((said) => `WARN localServer ${key} ${entry.label}: ${said}`);
    const again = launch.restartSteps(resolved, ended, deps);
    check = await launch.confirmStart(resolved, again, deps);
    ended = endedIndexes(again, check, resolved);
    if (check.healthy || (check.alive.length && !ended.length)) return { lines: [...lines, `RESTART localServer ${key} ${entry.label}: the parts that had ended, after the port was freed, pid=${again.join(',')}`], failed: false, pids: again };
    return { lines: [...lines, partsEndedLine(resolved, key, entry, ended.length ? ended : again.map((_, index) => index), await launch.portHolder(resolved, deps), deps)], failed: true, pids: again };
}
/**
 * v0.8.22.93 (T78): the indexes of the parts whose process has ended (none when every one has: that is the server ending; none when
 * the record does not hold one process per command, as endedSteps: which command a process was cannot be told).
 */
function endedIndexes(pids, check, resolved) {
    if (!check.alive.length || pids.length !== resolved.start.length) return [];
    return pids.map((pid, index) => (check.alive.includes(pid) ? -1 : index)).filter((index) => index >= 0);
}
/** v0.8.22.93 (T78): the ERROR line of parts that ended at once, with who holds the server's port. */
function partsEndedLine(resolved, key, entry, ended, holder, deps) {
    const port = new URL(resolved.health).port;
    const commands = ended.map((index) => resolved.start[index].command).join(', ');
    const linux = (deps.platform || process.platform) !== 'win32';
    const why = holder === 'ollama' ? `port ${port} is held by Ollama's own ${linux ? 'service (turn it off: sudo systemctl disable --now ollama, or run the local LLM\'s setup again)' : 'app or server, not started by start-all (end it, or run the local LLM\'s setup again)'}`
        : holder === 'other' ? `port ${port} is held by another program` : `nothing answers on port ${port}; its log in ${resolved.dir} says why`;
    return `ERROR localServer ${key} ${entry.label}: ${commands} ended right after it was started while the rest runs: ${why}`;
}
/**
 * v0.8.22.93 (R24: startLocalServers, 23, by its parts): one local server of launch.json: kept when it runs (its ended parts
 * started again), else started and confirmed on its way. { outcome: 'started' | 'running' | 'failed', lines }.
 */
async function startLocalServer(launch, resolved, key, entry, given) {
    const deps = { env: startEnv(), ...given }; // every command of it, also a part started again (restartSteps), takes this environment
    try {
        const state = await launch.state(resolved, deps);
        if (state.running) {
            const kept = await keptLocalServer(launch, resolved, key, entry, state, deps);
            return { outcome: kept.failed ? 'failed' : 'running', lines: kept.lines };
        }
        const lines = [];
        const pids = launch.startEntry(resolved, { ...deps, log: (line) => lines.push(line) });
        const check = await launch.confirmStart(resolved, pids, deps);
        const parts = await partsOnTheirWay(launch, resolved, key, entry, pids, check, deps); // v0.8.22.93 (T78)
        if (parts.failed) return { outcome: 'failed', lines: [...lines, ...parts.lines] };
        return { outcome: 'started', lines: [...lines, ...parts.lines, `START localServer ${key} ${entry.label} pid=${parts.pids.join(',')} health=${entry.health}${check.healthy ? '' : ' (starting: its health does not answer yet, a model loading)'}`] }; // v0.8.22.95 (T81)
    } catch (error) {
        return { outcome: 'failed', lines: [`ERROR localServer ${key} ${entry.label}: ${error instanceof Error ? error.message : String(error)}`] };
    }
}
/**
 * T296: the local servers' starter with every start of it (a server, the ended parts of one, the parts started once again) asked
 * first whether the start-all is still wanted (launchItem asks the same for the programs); no start-all (`stillWanted` none): as it is.
 */
function guardedLocalLaunch(launch, stillWanted) {
    if (!stillWanted) return launch;
    const asked = (start) => (...given) => { if (!stillWanted()) throw new Error(STOPPED_MEANWHILE); return start(...given); };
    return { ...launch, startEntry: asked(launch.startEntry), restartSteps: asked(launch.restartSteps) };
}
async function startLocalServers(options = {}) {
    const baseDir = options.baseDir || __dirname;
    const localDir = options.localDir || localServersDir(baseDir);
    const launch = guardedLocalLaunch(options.localLaunch || localLaunch, options.stillWanted);
    const lines = [];
    const count = { started: 0, running: 0, failed: 0 };
    let file;
    try { file = launch.readLaunchFile(localDir); } catch (error) { lines.push(`ERROR local servers: ${error instanceof Error ? error.message : String(error)}`); return { lines, started: 0, running: 0, failures: 1 }; }
    if (!file) return { lines, started: 0, running: 0, failures: 0 };
    for (const [key, entry] of Object.entries(file.servers)) {
        const resolved = launch.resolveEntry(entry, { localDir, node: options.node || process.execPath });
        if (options.dryRun) { lines.push(`PLAN localServer ${key} ${entry.label}: ${resolved.start.map((step) => [step.command, ...step.args].join(' ')).join(' ; ')}`); continue; }
        const one = await startLocalServer(launch, resolved, key, entry, options.localDeps || {});
        lines.push(...one.lines);
        count[one.outcome] += 1;
    }
    lines.push(`localServers started=${count.started} running=${count.running} failures=${count.failed} planned=${Object.keys(file.servers).length}`);
    return { lines, started: count.started, running: count.running, failures: count.failed };
}

/** T196 (T54, stopLocalServers 20 in units of meaning): the stop of one local server: { line, outcome } (stopped, alreadyStopped or failed). */
async function stopLocalServer(launch, resolved, key, entry, deps) {
    try {
        const state = await launch.state(resolved, deps);
        if (!state.running) return { line: `ALREADY_STOPPED localServer ${key} ${entry.label}`, outcome: 'alreadyStopped' };
        const result = await launch.stopEntry(resolved, deps);
        const after = await launch.state(resolved, deps);
        if (after.running) return { line: `ERROR localServer ${key} ${entry.label}: still runs after the stop (asked=${result.asked}, ended=${result.ended.join(',') || 'none'})`, outcome: 'failed' };
        return { line: `STOPPED localServer ${key} ${entry.label} asked=${result.asked}${result.ended.length ? ` ended=${result.ended.join(',')}` : ''}`, outcome: 'stopped' };
    } catch (error) {
        return { line: `ERROR localServer ${key} ${entry.label}: ${error instanceof Error ? error.message : String(error)}`, outcome: 'failed' };
    }
}
async function stopLocalServers(options = {}) {
    const baseDir = options.baseDir || __dirname;
    const localDir = options.localDir || localServersDir(baseDir);
    const launch = options.localLaunch || localLaunch;
    const lines = [];
    const count = { stopped: 0, alreadyStopped: 0, failed: 0 };
    let file;
    try { file = launch.readLaunchFile(localDir); } catch (error) { lines.push(`ERROR local servers: ${error instanceof Error ? error.message : String(error)}`); return { lines, stopped: 0, alreadyStopped: 0, failures: 1 }; }
    if (!file) return { lines, stopped: 0, alreadyStopped: 0, failures: 0 };
    for (const [key, entry] of Object.entries(file.servers)) {
        const resolved = launch.resolveEntry(entry, { localDir, node: options.node || process.execPath });
        if (options.dryRun) { lines.push(`PLAN_STOP localServer ${key} ${entry.label}: ${entry.stop.kind}`); continue; }
        const one = await stopLocalServer(launch, resolved, key, entry, options.localDeps || {});
        lines.push(one.line);
        count[one.outcome] += 1;
    }
    lines.push(`localServers stopped=${count.stopped} alreadyStopped=${count.alreadyStopped} failures=${count.failed}`);
    return { lines, stopped: count.stopped, alreadyStopped: count.alreadyStopped, failures: count.failed };
}

/** v0.8.20.16: what a start will start, from the Launcher's settings and Akane Chat's registration of the Characters (read once). */
function launchPlanFor(options, read) {
    const baseDir = options.baseDir || __dirname;
    const config = read.config = loadConfig(baseDir, options.configPath || null); // read.config: the settings, when it is the registration that stops the plan
    const chat = chatStartSettings(config.paths.akaneChat); // T330: read once for the LAN addresses and the starting window's language (R16)
    const lanHosts = (options.lanHostsFn || lanHostsServed)(config, baseDir, chat);
    return { baseDir, config, uiLanguage: chat ? chat.uiLanguage : null, plan: buildLaunchPlan(withScreensAgain(config, options.startAgain), options.platform || process.platform, lanHosts) };
}
/**
 * T313: the LAN addresses Akane Chat serves when it starts: with its [Use from other devices on the LAN] on (config/settings.json
 * lanAccess), this PC's LAN addresses as the local servers' --lan finds them (servers/local's lanAddresses, which Akane Chat's
 * lan-access.ts asks too); off, or no settings file yet: none.
 */
function lanHostsServed(config, baseDir, settings = chatStartSettings(config.paths.akaneChat)) {
    if (settings === null || !settings.lanAccess) return [];
    const { lanAddresses } = require(path.join(localServersDir(baseDir), 'setup', 'local-server-setup.js'));
    return lanAddresses().map((entry) => entry.address);
}
/**
 * T330: what a start takes from Akane Chat's config/settings.json (`chatDir`: its folder), read through the one entry:
 * { lanAccess, uiLanguage } (uiLanguage: the screen language it keeps, null while none is saved: starting-window.js
 * savedUiLanguage); null when there is no settings file yet. Settings that cannot be read, or without these, are an error (R10).
 */
function chatStartSettings(chatDir) {
    return storedFile.storedJson(path.join(chatDir, 'config', 'settings.json'), chatStartSettingsOf);
}
/** For the entry: Akane Chat's settings, whose lanAccess is true or false and whose ui holds the screen language (the reason is thrown). */
function chatStartSettingsOf(value) {
    const settings = storedFile.storedObject(value);
    if (typeof settings.lanAccess !== 'boolean') throw new Error('"lanAccess" is not true or false');
    return { lanAccess: settings.lanAccess, uiLanguage: starting.savedUiLanguage(settings) };
}
/**
 * T287 (after an update only the chat and the Characters came back: the start after it is start-all, which starts the other screens
 * only when autoStart says so): the one that stopped Yaori for an update (Deploy, update.js when it changes the Node.js) reads the
 * screens that were running from the stop's TARGET lines (stopFoundRunning; every Launcher's stop has written them, so an older
 * Launcher's stop is read the same) and names them to the start after it (YAORI_START_AGAIN=llmActivity,heavensDoor,d4c), which
 * starts them as autoStart starts its own. start-all without it starts what autoStart names, as before.
 */
const SCREENS_STARTED_AGAIN = ['llmActivity', 'heavensDoor', 'd4c'];
const TARGET_LINE_RE = /^TARGET (\S+) .* pid=(\d+)\s*$/gmu; // checkShutdownTargets: a target found running has its pid, else pid=not-listening
/** What a stop's output says was running: whether anything was (Deploy starts Yaori again then), and the screens among it, in SCREENS_STARTED_AGAIN's order. */
function stopFoundRunning(output) {
    const running = new Set([...String(output).matchAll(TARGET_LINE_RE)].map((match) => match[1]));
    return { running: running.size > 0, screens: SCREENS_STARTED_AGAIN.filter((kind) => running.has(kind)) };
}
/**
 * The screens a start is asked to start again (YAORI_START_AGAIN); a name that is not one of them is an error. It is asked of this
 * start only (startEnv).
 */
function startAgainAsked(env = process.env) {
    const screens = env.YAORI_START_AGAIN ? env.YAORI_START_AGAIN.split(',') : []; // unset or empty: none
    const unknown = screens.filter((screen) => !SCREENS_STARTED_AGAIN.includes(screen));
    if (unknown.length) throw new Error(`YAORI_START_AGAIN names what is not a screen started again: ${unknown.join(', ')}`);
    return { startAgain: screens };
}
/** The settings with these screens started as autoStart starts its own. */
function withScreensAgain(config, screens) {
    if (!screens) return config; // a start not given YAORI_START_AGAIN (a dry run, a test)
    const autoStart = { ...config.autoStart };
    for (const screen of screens) autoStart[screen] = true;
    return { ...config, autoStart };
}
/** T287 (R13): a JSON file of the Launcher written whole (its folder made, a temporary file renamed over it); backup.js and update.js write their state with it. */
function writeJsonWhole(file, value) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
    storedFile.placeWrittenSync(`${file}.tmp`, file);
}
/** The program that holds an item's lock, or null; a lock that could not be asked is a warning (started as before: the program itself refuses a second start). */
function holderOrNull(item, options, logLines) {
    try { return lockHolder(item, options); }
    catch (error) {
        logLines.push(`WARN ${item.kind} ${item.name}: could not check whether it runs: ${error instanceof Error ? error.message : String(error)}`);
        return null;
    }
}
/** An item whose lock is held: 'failed' when Heaven's Door's editor has a Character's folder, else 'running' (not started again). */
function heldItem(item, holder, logLines) {
    const pid = holder.pid ? ` pid=${holder.pid}` : '';
    if (item.kind === 'independentCharacter' && holder.role === 'heavens-door') {
        // Heaven's Door's editor has the folder: the Character cannot start until it is closed.
        logLines.push(`ERROR ${item.kind} ${item.name}: its folder is in use by Heaven's Door's editor${pid}; close the editor and start it again`);
        return 'failed';
    }
    logLines.push(`RUNNING ${item.kind} ${item.name}${pid} (not started again)`);
    return 'running';
}
/** One item of the plan, its line in the log: 'failed', 'planned' (a dry run), 'running' or 'launched'. */
function startPlanned(item, config, options, logLines) {
    if (item.available === false) { logLines.push(`SKIP ${item.kind} ${item.name}`); return 'failed'; }
    if (options.dryRun) { logLines.push(`PLAN ${item.kind} ${item.name} cwd=${item.cwd} entry=${item.entrypoint}`); return 'planned'; }
    const holder = holderOrNull(item, options, logLines);
    if (holder) return heldItem(item, holder, logLines);
    try {
        const child = launchItem(item, { ...options, consoleWindows: config.consoleWindows });
        logLines.push(`START ${item.kind} ${item.name} pid=${String(child.pid ?? '')} cwd=${item.cwd}`);
        return 'launched';
    } catch (error) {
        logLines.push(`ERROR ${item.kind} ${item.name}: ${error instanceof Error ? error.message : String(error)}`);
        return 'failed';
    }
}
function run(options = {}) {
    const { baseDir, config, plan } = options.planned || launchPlanFor(options, {});
    // v0.8.13.30: what already runs is not started again (start-all while it runs used to start every Character twice;
    // the second one stopped at once: "Character ownership is already held"). v0.8.13.32: asked of each program's own lock.
    const logLines = [
        `[${formatTimestamp()}] Yaori Launcher v${VERSION}`,
        `config=${config.configPath}`,
        `mode=${options.dryRun ? 'dry-run' : 'launch'}`,
        ...(options.localServers ? options.localServers.lines : []), // v0.8.16.1: the local servers, started first
    ];

    for (const warning of plan.warnings) {
        logLines.push(`WARN ${warning}`);
    }
    for (const line of plan.skipped ?? []) logLines.push(`SKIP ${line}`); // v0.8.18.0: the BANned Characters

    // v0.8.20.16 (run, 24, in units of meaning): each item is started by startPlanned, which says what became of it
    const counts = { launched: 0, running: 0, failed: options.localServers ? options.localServers.failures : 0, planned: 0 };
    for (const item of plan.items) counts[startPlanned(item, config, options, logLines)] += 1;
    const { launched, running: alreadyRunning, failed: failures } = counts;

    logLines.push(`summary launched=${launched} alreadyRunning=${alreadyRunning} failures=${failures} planned=${plan.items.length}`);
    const logPath = writeLatestLog(baseDir, logLines);

    printLogLines(logLines, logPath);

    return {
        exitCode: failures > 0 ? 1 : 0,
        launched,
        alreadyRunning,
        failures,
        planned: plan.items.length,
        logPath,
        plan,
    };
}

/** The PID of `holder` when it is the recorded Character process of `item`, else null (with a note or an error why). */
function characterTargetPid(item, holder, errors, notes) {
    const pid = holder.pid ? ` pid=${holder.pid}` : '';
    // Heaven's Door's editor holds a stopped Character's folder (Heaven's Door stops in the stage before).
    if (holder.role === 'heavens-door') { notes.push(`HELD ${item.kind} ${item.name} by Heaven's Door${pid} (the Character is not running)`); return null; }
    if (holder.role !== 'runtime' || !holder.pid) { errors.push(`${item.name}: its folder is held, but not by a recorded Character process (${holder.role ?? 'unknown'}${pid})`); return null; }
    return holder.pid;
}
/** The PID of `holder` when its record names the app expected for `item` (a screen), else null (with an error why). */
function screenTargetPid(item, holder, errors) {
    if (holder.app === EXPECTED_APPS[item.kind] && holder.pid) return holder.pid;
    errors.push(`${item.name}: its lock is held, but the record does not name it (app=${holder.app ?? 'unknown'}${holder.pid ? ` pid=${holder.pid}` : ''})`);
    return null;
}
/**
 * v0.8.13.34: which process to ask to stop, without netstat. Each program holds its lock from its first moment until it
 * ends and records who it is (a Character: ownership/<PID> with role "runtime"; a screen: data/instance/holder.json with
 * its PID and app name). A target is a process only when its lock is held AND the record names the app expected there;
 * the shutdown request then carries that PID, and a process answering on the port with another PID refuses it. A port
 * used by another application is never asked to stop, and a free lock means nothing to stop.
 */
function captureShutdownTargets(plan, options = {}) {
    const errors = [];
    const notes = [];
    const items = plan.items.map((item) => {
        let holder;
        try {
            holder = lockHolder(item, options);
        } catch (error) {
            errors.push(`${item.name}: could not check whether it runs: ${error instanceof Error ? error.message : String(error)}`);
            return { ...item, pid: null };
        }
        if (!holder) return { ...item, pid: null };
        return { ...item, pid: item.kind === 'independentCharacter' ? characterTargetPid(item, holder, errors, notes) : screenTargetPid(item, holder, errors) };
    });
    const byEndpoint = new Map(items.map((item) => [`${item.host}:${item.port}`, item]));
    const stages = plan.stages.map((stage) => ({
        ...stage,
        items: stage.items.map((item) => byEndpoint.get(`${item.host}:${item.port}`)),
    }));
    return { items, stages, errors, notes };
}

const storedStarting = storedFile.storedShape({ since: storedFile.storedTime });
/** When `item` was started without holding its lock since (ms), or null: no such file. */
function startedAt(item) {
    const mark = storedFile.storedJson(path.join(item.cwd, STARTING_FILE), storedStarting);
    return mark ? Date.parse(mark.since) : null;
}
/**
 * T296: one item whose start is on its way is waited for until it holds its lock (a stop and a backup then stop it as any running
 * program, a start-all does not start it again) or START_GRACE_MS have passed since its start (an error: it may still come up).
 * The file is read before the lock is asked: a program that removed it in between holds its lock by then. Answers whether it failed.
 */
async function startOnItsWay(item, config, options, logLines) {
    const now = options.nowFn || Date.now, sleepFn = options.sleepFn || sleep;
    const since = startedAt(item), age = now() - (since ?? 0);
    // no start on its way: no file, one older than START_GRACE_MS, or one from a clock that was set back since
    if (since === null || age < 0 || age >= START_GRACE_MS) return false;
    // its lock is held: the file was left by a start that ended without the lock (a second start of a running program)
    const arrived = () => { if (!lockHolder(item, options)) return false; fs.rmSync(path.join(item.cwd, STARTING_FILE), { force: true }); return true; };
    if (arrived()) return false;
    logLines.push(`STARTING ${item.kind} ${item.name}: started ${Math.round(age / 1000)}s ago and does not hold its lock yet; waiting for it`);
    while (now() < since + START_GRACE_MS) {
        await sleepFn(config.shutdown.pollIntervalMs);
        if (arrived()) return false;
        if (startedAt(item) !== since) return false; // removed by the program that took the lock (it has ended since), or written anew: nothing of this start runs
    }
    logLines.push(`ERROR ${item.kind} ${item.name}: it was started ${START_GRACE_MS / 1000}s ago and does not hold its lock; it may still come up`);
    return true;
}
/** T296: the items of a plan whose start is on its way, waited for together: how many of them did not come to hold their lock. */
async function startsOnTheirWay(plan, config, options, logLines) {
    const failed = await Promise.all(plan.items.map(async (item) => {
        try { return await startOnItsWay(item, config, options, logLines); }
        catch (error) { logLines.push(`ERROR ${item.kind} ${item.name}: ${error instanceof Error ? error.message : String(error)}`); return true; }
    }));
    return failed.reduce((count, one) => count + (one ? 1 : 0), 0);
}

/**
 * v0.8.19.191 (AI Model Activity's screen said Disconnected while the local servers were still stopping, and a start asked then
 * ran start-all in the middle of stop-all): AI Model Activity stops before the local servers and leaves its standby on its
 * address (servers/llm-activity/src/standby.ts), which says "stopping" until this file, written at the very end of stop-all,
 * is newer than the standby. Written only when AI Model Activity was running (a standby was left).
 */
const STOP_ALL_FINISHED_FILE = path.join('data', 'stop-all-finished.txt');
function markStopAllFinished(items) {
    const item = items.find((one) => one.kind === 'llmActivity' && one.pid);
    if (!item) return false;
    try {
        fs.mkdirSync(path.join(item.cwd, 'data'), { recursive: true });
        fs.writeFileSync(path.join(item.cwd, STOP_ALL_FINISHED_FILE), `${new Date().toISOString()}\n`);
        return true;
    } catch { return false; } // the standby then waits its limit (STOPPING_LIMIT_MS)
}

/**
 * T296 (AI Model Activity's POWER stopped everything, and Heaven's Door came back: the screens and the Characters stop before Akane
 * Chat, and a screen's page that found its server gone asked Akane Chat, still running, to start it again): while a stop runs, this
 * file names its process (data/stop-all-running.json, { pid, since }). Akane Chat refuses a screen's start while it is there and its
 * process runs (whole-shutdown.ts stopAllRunning); the stop removes it when it ends, whatever became of it.
 */
const STOP_ALL_RUNNING_FILE = path.join('data', 'stop-all-running.json');
/** Writes this process into `name` ({ pid, since }); whether it could (said when not, and the work goes on). */
function markRunning(baseDir, name, logLines) {
    try { writeJsonWhole(path.join(baseDir, name), { pid: process.pid, since: new Date().toISOString() }); return true; }
    catch (error) { logLines.push(`WARN could not write ${name}: ${error instanceof Error ? error.message : String(error)}`); return false; }
}
function unmarkRunning(baseDir, name, logLines) {
    try { fs.rmSync(path.join(baseDir, name), { force: true }); }
    catch (error) { logLines.push(`WARN could not remove ${name}: ${error instanceof Error ? error.message : String(error)}`); }
}
/**
 * T296 (start-all run while a stop was still ending the programs found Akane Chat running, did not start it, and it ended: the
 * Characters ran on without it; a stop run while start-all was still confirming the local servers ended with nothing to stop, and
 * that start-all then started Akane Chat): a start-all and a stop never run at the same time. Each holds a lock of its own for as
 * long as it runs (operating-system file locks, as the programs' own: dropped the moment the process ends, so nothing left on disk
 * can make one look running): a stop from before its first look until the local servers are stopped, a start-all from before the
 * first local server until the last program is started. A stop takes its lock and then waits until no start-all holds its own
 * (whileStopAllMarked); a start-all takes its lock, and lets it go again to wait when a stop holds its own (startLock): of the two,
 * the one that came second always sees the first.
 */
const STOP_LOCK_FILE = path.join('data', 'stop-all.lock.sqlite');
const START_LOCK_FILE = path.join('data', 'start-all.lock.sqlite');
/** Whether a stop of everything runs now (it holds its lock). */
function stopRuns(baseDir) { return lockHeld(path.join(baseDir, STOP_LOCK_FILE)); }
function turnLock(baseDir, name) {
    fs.mkdirSync(path.join(baseDir, 'data'), { recursive: true });
    return takeLock(path.join(baseDir, name));
}
/**
 * `free()` asked every `pollMs` until it answers something (answered) or `limitMs` have passed (null; no limit: asked until it does).
 * `waiting` is said once, when it has answered nothing twice in a row (a single look by another process may hold a lock for a moment).
 */
async function waitedFor(free, pollMs, options, waiting, limitMs = Infinity) {
    const sleepFn = options.sleepFn || sleep, nowFn = options.nowFn || Date.now;
    const since = nowFn();
    for (let misses = 0; ; misses += 1) {
        const got = free();
        if (got) return got;
        if (nowFn() - since >= limitMs) return null;
        if (misses === 1) waiting();
        await sleepFn(pollMs);
    }
}
/**
 * T296 (a start-all run while a backup copied wrote and removed the file by which the backup knew that nothing had been stopped: the
 * backup failed and did not start again what it had stopped): every stop leaves when it was asked (data/last-stop.txt, its own time;
 * what it holds is the same, for reading). A start (a start-all, a backup's start of what it stopped) asks before each start it makes
 * whether a stop was asked since the start itself was (`since`): then it starts nothing more, also once that stop has ended. Nobody
 * but a stop writes the file, so no start can take another's word away. A stop asked in the same millisecond counts as one before
 * the start; a time later than now is one from a clock that was set back.
 */
const LAST_STOP_FILE = path.join('data', 'last-stop.txt');
const STOPPED_MEANWHILE = 'everything was stopped while this start was running; it is not started';
/** What a start asked at `since` asks right before each start it makes: whether it is still wanted. */
function startWanted(baseDir, since) {
    return () => {
        const stop = fs.statSync(path.join(baseDir, LAST_STOP_FILE), { throwIfNoEntry: false });
        const asked = stop ? Math.round(stop.mtimeMs) : -Infinity;
        return asked <= since || asked > Date.now();
    };
}
/**
 * What a backup that begins now asks right before each start it makes (startWanted), from its beginning on: a stop that runs already
 * counts too, but not one while an update runs, which the backup waits for (heldForBackup) and which starts again what it stopped. Asked twice: a single
 * look by another process may hold a lock for a moment.
 */
async function wantedFromNow(baseDir, options = {}) {
    const wanted = startWanted(baseDir, Date.now());
    if (!stopRuns(baseDir) || updateRuns(baseDir)) return wanted;
    await (options.sleepFn || sleep)(HELD_POLL_MS);
    return stopRuns(baseDir) ? () => false : wanted;
}
/** A stop asked at `asked`: no start asked before it goes on starting. A stop asked later that has said so already (this one waited for it) stays. */
function cancelStarts(baseDir, asked, logLines) {
    const file = path.join(baseDir, LAST_STOP_FILE), time = new Date(asked);
    try {
        if (!startWanted(baseDir, asked)()) return;
        fs.writeFileSync(file, `${time.toISOString()}\n`);
        fs.utimesSync(file, time, time);
    } catch (error) { logLines.push(`WARN could not write ${LAST_STOP_FILE}: ${error instanceof Error ? error.message : String(error)}`); }
}
/**
 * T296: while a backup copies the installation, or an update changes its programs and data, the installation is held: nothing is
 * started in it. The holder (backup.js; Deploy) has a lock of its own (an operating-system file lock, as a stop's and a start-all's),
 * which a start-all and another holder wait for, and its file (data/installation-held.json, { pid, since }), which every single start
 * of Akane Chat, Heaven's Door and AI Model Activity's standby looks at (instance-lock.ts markStarting) and is refused by. Answers
 * { end } (lets it go: an update before it starts Yaori again, a backup after it has), or null while another holds it.
 */
const HELD_LOCK_FILE = path.join('data', 'installation-held.lock.sqlite');
const HELD_FILE = path.join('data', 'installation-held.json');
const HELD_POLL_MS = 250; // asked before the settings are read (an update may be changing them)
const HELD_WORDS = 'A backup or an update is still running';
function holdInstallation(baseDir) {
    const lock = turnLock(baseDir, HELD_LOCK_FILE);
    if (!lock) return null;
    const notes = [];
    markRunning(baseDir, HELD_FILE, notes);
    printLines(notes.splice(0));
    let held = true;
    const end = () => {
        if (!held) return; // what is there now is another holder's
        held = false;
        unmarkRunning(baseDir, HELD_FILE, notes);
        printLines(notes);
        lock.close();
    };
    return { end };
}
/**
 * An update's own lock (to close; null while another process has it), from before it holds the installation until it has ended. A
 * backup waits for that end, not only for the hold's: between the two Yaori is started again, and the update's journal and the
 * migration's copies are still there. A copy with them in it, put back, would be taken by the next update for one that was cut off,
 * and what was remembered since would be overwritten with what those copies hold.
 */
const UPDATE_LOCK_FILE = path.join('data', 'update-running.lock.sqlite');
function updateTurn(baseDir) { return turnLock(baseDir, UPDATE_LOCK_FILE); }
function updateRuns(baseDir) { return lockHeld(path.join(baseDir, UPDATE_LOCK_FILE)); }
/** Whether this process is what the holder of the installation runs: the stop of an update (Deploy, launcherCommand), which is nobody's wish that nothing runs. */
function runByHolder(baseDir) {
    if (!lockHeld(path.join(baseDir, HELD_LOCK_FILE))) return false;
    return storedFile.storedJson(path.join(baseDir, HELD_FILE), storedHolder)?.pid === process.ppid;
}
const storedHolder = storedFile.storedShape({ pid: storedFile.storedCount, since: storedFile.storedTime });
/** Whether nothing holds the installation; the file of a holder that was ended by force (its PID maybe another program's by now) goes then. */
function nothingHeld(baseDir, notes) {
    const lock = turnLock(baseDir, HELD_LOCK_FILE);
    if (!lock) return false;
    unmarkRunning(baseDir, HELD_FILE, notes);
    lock.close();
    return true;
}
/**
 * A backup's hold, before it stops anything: once no other backup holds the installation, no update runs (looked at with the hold
 * too: an update has its lock before it asks for the hold, so of the two the update goes first), and no start-all runs (one
 * that begins later sees the hold and waits: of the two, the one that came second always sees the first).
 */
async function heldForBackup(baseDir, config, options) {
    const pollMs = config.shutdown.pollIntervalMs;
    const turn = () => {
        if (updateRuns(baseDir)) return null;
        const own = holdInstallation(baseDir);
        if (!own || !updateRuns(baseDir)) return own;
        own.end();
        return null;
    };
    const hold = await waitedFor(turn, pollMs, options, () => console.log(`${HELD_WORDS}: this backup waits until that has ended.`));
    try { await waitedFor(() => !lockHeld(path.join(baseDir, START_LOCK_FILE)), pollMs, options, () => console.log('A start is still running: the backup waits until it has started everything.')); }
    catch (error) { hold.end(); throw error; }
    return hold;
}
/** The Launcher's files, Deploy's lock and the programs' starting.json that are there only while something runs: a backup copies none of them. `relative`: a path from the installation, with "/". */
const RUNS_ONLY_NOW_RE = /^(?:launcher\/data\/(?:(?:stop-all|start-all|installation-held|update-running)\.lock\.sqlite|(?:stop-all-running|installation-held)\.json(?:\.tmp)?|last-stop\.txt)|deploy\/data\/deploy\.lock|(?:servers|independent-characters)\/[^/]+\/data\/starting\.json(?:\.[^/]*)?)$/u;
function runsOnlyNow(relative) { return RUNS_ONLY_NOW_RE.test(relative); }
/** Waits, before anything is read, until no backup and no update holds the installation: whether it had to wait. */
async function heldEnded(baseDir, options) {
    const free = () => !lockHeld(path.join(baseDir, HELD_LOCK_FILE));
    if (free()) return false;
    await waitedFor(free, HELD_POLL_MS, options, () => console.log(`${HELD_WORDS}: the start waits until that has ended.`));
    return true;
}
/**
 * A start-all's lock (to close when it has started everything), once no other start-all, no stop, no backup and no update runs: each
 * is waited for for as long as it runs, and each wait is said once. While it waits for one of the others it does not hold its lock
 * (a stop and a backup wait for a start-all that does). { lock, waited: whether it had to wait }.
 */
async function startLock(baseDir, config, options, notes) {
    const pollMs = config.shutdown.pollIntervalMs, sleepFn = options.sleepFn || sleep;
    const said = new Set();
    let waited = false;
    const turn = () => { const lock = turnLock(baseDir, START_LOCK_FILE); if (!lock) waited = true; return lock; };
    for (;;) {
        const lock = await waitedFor(turn, pollMs, options, () => console.log('Another start is still running: this start waits until that has ended.'));
        const inTheWay = stopRuns(baseDir) ? 'Everything is still being stopped' : nothingHeld(baseDir, notes) ? null : HELD_WORDS;
        if (!inTheWay) return { lock, waited };
        lock.close();
        waited = true;
        if (!said.has(inTheWay)) console.log(`${inTheWay}: the start waits until that has ended.`);
        said.add(inTheWay);
        await sleepFn(pollMs);
    }
}
/** A stop's lock, waited for while another stop holds it (up to the shutdown wait); null when it could not be taken: said, and the stop goes on without it. */
async function stopLock(baseDir, config, options, logLines) {
    try {
        const lock = await waitedFor(() => turnLock(baseDir, STOP_LOCK_FILE), config.shutdown.pollIntervalMs, options, () => console.log('Another stop is still running: this stop waits until that has ended.'), config.shutdown.timeoutMs);
        if (!lock) logLines.push(`WARN could not take ${STOP_LOCK_FILE}: another stop has held it for ${config.shutdown.timeoutMs / 1000}s; the stop goes on`);
        return lock;
    } catch (error) {
        logLines.push(`WARN could not take ${STOP_LOCK_FILE}: ${error instanceof Error ? error.message : String(error)}; the stop goes on`);
        return null;
    }
}
/**
 * What `stop` answers, with the stop's lock held and its file written while it runs (let go and removed when it ends, whatever
 * became of it). A start-all that runs is waited for up to START_GRACE_MS (it starts what it has to, and the stop then stops
 * that too); one that has not ended by then is said, and the stop goes on. Whatever start began before, it starts nothing more
 * from here on (cancelStarts: after the stop's own lock and file, before its first look; an update's stop cancels only a start that
 * did not end in that time: runByHolder). A backup is not waited for: it has stopped,
 * or stops, the same programs, and starts none again after this.
 */
async function whileStopAllMarked(baseDir, config, options, logLines, stop) {
    const asked = Date.now();
    const lock = await stopLock(baseDir, config, options, logLines);
    const marked = markRunning(baseDir, STOP_ALL_RUNNING_FILE, logLines);
    try {
        const startFile = path.join(baseDir, START_LOCK_FILE);
        const ended = await waitedFor(() => !lockHeld(startFile), config.shutdown.pollIntervalMs, options, () => console.log('A start is still running: the stop waits until it has started everything.'), START_GRACE_MS);
        if (!ended) logLines.push(`WARN the start that runs has not ended within ${START_GRACE_MS / 1000}s; the stop goes on, and that start starts nothing more`);
        // the start-alls and the backup that wait for an update still do their work after it
        if (!ended || !runByHolder(baseDir)) cancelStarts(baseDir, asked, logLines);
        return await stop();
    } finally {
        if (marked) unmarkRunning(baseDir, STOP_ALL_RUNNING_FILE, logLines);
        try { lock?.close(); } catch { /* the process's end lets it go */ }
    }
}

function requestShutdown(item, options = {}) {
    const timeoutMs = positiveInteger(options.requestTimeoutMs, 'requestShutdown requestTimeoutMs');
    return new Promise((resolve) => {
        const req = http.request({
            host: item.host,
            port: item.port,
            method: 'POST',
            path: item.shutdownPath,
            agent: false,
            headers: {
                connection: 'close',
                'content-length': '0',
                // v0.8.13.34: the process meant (from its lock); any other process on this port refuses (409 not_target).
                ...(item.pid ? { 'x-yaori-target-pid': String(item.pid) } : {}),
            },
        }, (res) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
            res.on('end', () => resolve({
                reachable: true,
                statusCode: res.statusCode ?? 0,
                body: Buffer.concat(chunks).toString('utf8'),
            }));
        });
        req.setTimeout(timeoutMs, () => {
            const error = new Error(`Shutdown request timed out after ${timeoutMs}ms`);
            error.code = 'ETIMEDOUT';
            req.destroy(error);
        });
        req.on('error', (error) => resolve({
            reachable: false,
            statusCode: 0,
            body: '',
            error,
        }));
        req.end();
    });
}

function isPidAlive(pid) {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        if (error && error.code === 'EPERM') return true;
        if (error && error.code === 'ESRCH') return false;
        return false;
    }
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * v0.8.13.34: a target has ended when its lock is released (the operating system releases it when the process ends; a
 * Character lets it go after its memories are written) or is held by another process.
 */
async function waitForExit(item, options = {}) {
    const timeoutMs = positiveInteger(options.timeoutMs, 'waitForExit timeoutMs');
    const pollIntervalMs = positiveInteger(options.pollIntervalMs, 'waitForExit pollIntervalMs');
    const sleepFn = options.sleepFn || sleep;
    const ended = () => {
        try {
            const holder = lockHolder(item, options);
            return !holder || (holder.pid !== undefined && holder.pid !== item.pid);
        } catch {
            return !isPidAlive(item.pid);
        }
    };
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (ended()) return true;
        await sleepFn(pollIntervalMs);
    }
    return ended();
}

function responseCanMeanShutdownStarted(response) {
    if (!response.reachable) return true;
    return response.statusCode === 202 || response.statusCode === 503;
}
/**
 * T296: whether a shutdown request reached nothing that could take it: nothing listens (the program has ended, or it holds its lock
 * and does not listen yet), or a Character that is still starting answered (503, code "starting": it takes no request until it is ready).
 */
function notAskedYet(response) {
    return !response.reachable || (response.statusCode === 503 && /"code"\s*:\s*"starting"/u.test(response.body ?? ''));
}

async function shutdownStage(stage, config, logLines, options = {}) {
    if (stage.items.length === 0) {
        logLines.push(`STAGE ${stage.label}: no targets`);
        return { ok: true, stopped: 0, alreadyStopped: 0, failures: 0 };
    }

    logLines.push(`STAGE ${stage.label}: begin`);
    const { active, alreadyStopped } = runningItems(stage.items, logLines);
    const requestFn = options.postShutdownFn || requestShutdown;
    const requestResults = await Promise.all(active.map(async (item) => ({
        item,
        response: await requestFn(item, {
            requestTimeoutMs: config.shutdown.requestTimeoutMs,
        }),
    })));

    const waitCandidates = [];
    let failures = 0;
    for (const { item, response } of requestResults) {
        const answer = await shutdownAnswer(item, response, logLines, options);
        if (answer === 'wait') waitCandidates.push({ item, answered: !notAskedYet(response) });
        else if (answer === 'failed') failures += 1;
    }

    const waited = await waitForStopped(waitCandidates, config, logLines, options);
    failures += waited.failures;
    const ok = failures === 0;
    logLines.push(`STAGE ${stage.label}: ${ok ? 'complete' : 'failed'} stopped=${waited.stopped} alreadyStopped=${alreadyStopped} failures=${failures}`);
    return { ok, stopped: waited.stopped, alreadyStopped, failures };
}

/** T54 (out of shutdownStage): the items of a stage still running (a pid), and those already stopped, each of them logged. */
function runningItems(items, logLines) {
    let alreadyStopped = 0;
    const active = [];
    for (const item of items) {
        if (item.pid === null) {
            alreadyStopped += 1;
            logLines.push(`ALREADY_STOPPED ${item.kind} ${item.name} endpoint=${item.host}:${item.port}`);
        } else {
            active.push(item);
        }
    }
    return { active, alreadyStopped };
}

/** T54 (out of shutdownStage): what the answer to an item's shutdown request means, logged: 'wait' (it is stopping), 'stopped' (it ended before acknowledging), 'failed'. */
async function shutdownAnswer(item, response, logLines, options) {
    if (response.reachable) {
        logLines.push(`POST ${item.kind} ${item.name} endpoint=${item.host}:${item.port} pid=${item.pid} status=${response.statusCode}`);
    } else {
        logLines.push(`POST ${item.kind} ${item.name} endpoint=${item.host}:${item.port} pid=${item.pid} network=${response.error?.code ?? 'ERROR'}`);
    }

    if (responseCanMeanShutdownStarted(response)) return 'wait';
    if (response.statusCode === 409 && /"not_target"/u.test(response.body)) {
        // Another process answers on this port: it is not asked to stop.
        logLines.push(`ERROR ${item.kind} ${item.name}: another process answers on ${item.host}:${item.port}, not pid=${item.pid}; nothing was stopped there`);
        return 'failed';
    }

    const endedFn = options.waitForExitFn || waitForExit;
    if (await endedFn(item, { timeoutMs: 1, pollIntervalMs: 1, lockHolderFn: options.lockHolderFn, sleepFn: options.sleepFn })) {
        logLines.push(`STOPPED ${item.kind} ${item.name} pid=${item.pid} before acknowledgement`);
        return 'stopped';
    }
    logLines.push(`ERROR ${item.kind} ${item.name}: shutdown endpoint rejected request with status ${response.statusCode}`);
    return 'failed';
}

/**
 * T296 (a program that holds its lock and does not listen yet, or a Character that answers that it is starting, was taken for one
 * that is ending: its end was waited for, it came up, and nothing had asked it to stop): the wait for an item whose shutdown request
 * reached nothing that could take it (notAskedYet). Until it has ended, it is asked again at every poll; once it takes the request,
 * the answer is read as a first one (shutdownAnswer) and its end is waited for in what is left of the shutdown wait. Answers true (it ended), false (not within the shutdown wait), or what the
 * later answer came to, said in the log by then: 'stopped' or 'failed'.
 */
async function endedOrAskedAgain(item, config, logLines, options) {
    const waitFn = options.waitForExitFn || waitForExit, requestFn = options.postShutdownFn || requestShutdown, now = options.nowFn || Date.now;
    const ended = (timeoutMs) => waitFn(item, { timeoutMs, pollIntervalMs: config.shutdown.pollIntervalMs, lockHolderFn: options.lockHolderFn, sleepFn: options.sleepFn });
    const until = now() + config.shutdown.timeoutMs;
    while (now() < until) {
        if (await ended(config.shutdown.pollIntervalMs)) return true;
        const response = await requestFn(item, { requestTimeoutMs: config.shutdown.requestTimeoutMs });
        if (notAskedYet(response)) continue;
        const answer = await shutdownAnswer(item, response, logLines, options);
        return answer === 'wait' ? ended(Math.max(1, until - now())) : answer;
    }
    return false;
}

/** T54 (out of shutdownStage): the items asked to stop ({ item, answered }), waited for together, each end logged: { stopped, failures }. */
async function waitForStopped(items, config, logLines, options) {
    const waitFn = options.waitForExitFn || waitForExit;
    const waitResults = await Promise.all(items.map(async ({ item, answered }) => ({
        item,
        exited: answered ? await waitFn(item, {
            timeoutMs: config.shutdown.timeoutMs,
            pollIntervalMs: config.shutdown.pollIntervalMs,
            lockHolderFn: options.lockHolderFn,
            sleepFn: options.sleepFn,
        }) : await endedOrAskedAgain(item, config, logLines, options), // T296
    })));

    let stopped = 0;
    let failures = 0;
    for (const { item, exited } of waitResults) {
        if (exited === 'stopped') {
            stopped += 1;
        } else if (exited === 'failed') {
            failures += 1;
        } else if (exited) {
            stopped += 1;
            logLines.push(`STOPPED ${item.kind} ${item.name} pid=${item.pid}`);
        } else if (await endedByForce(item, config, logLines, options)) {
            stopped += 1;
        } else {
            failures += 1;
            logLines.push(`ERROR ${item.kind} ${item.name}: pid=${item.pid} did not exit within ${config.shutdown.timeoutMs}ms, nor when it was ended forcibly`);
        }
    }
    return { stopped, failures };
}

/**
 * T297 (stop-all did not end while a Character could not stop): a program asked to stop that has not ended within
 * the shutdown wait is ended forcibly (its process tree), so that stop-all always ends. Its stored data are written so that an
 * end at any moment leaves them whole (SQLite with its journal, files written beside and renamed); what it was still doing is
 * not finished. Said in the log. Answers whether it has ended.
 */
async function endedByForce(item, config, logLines, options) {
    logLines.push(`FORCED ${item.kind} ${item.name}: pid=${item.pid} did not exit within ${config.shutdown.timeoutMs}ms; it is ended forcibly`);
    (options.endProcessFn || ((pid) => localLaunch.endProcess(pid, process.platform, undefined, 'SIGKILL')))(item.pid);
    const waitFn = options.waitForExitFn || waitForExit;
    const ended = await waitFn(item, { timeoutMs: config.shutdown.requestTimeoutMs, pollIntervalMs: config.shutdown.pollIntervalMs, lockHolderFn: options.lockHolderFn, sleepFn: options.sleepFn });
    if (ended) logLines.push(`STOPPED ${item.kind} ${item.name} pid=${item.pid} (ended forcibly)`);
    return ended;
}

/** Writes and prints the shutdown log of a run that stopped before asking anything to stop. */
function abortShutdown(baseDir, logLines, plan, failures, aborted) {
    logLines.push(`summary stopped=0 alreadyStopped=0 failures=${failures} aborted=${aborted}`);
    const logPath = writeLatestLog(baseDir, logLines);
    printLogLines(logLines, logPath);
    return { exitCode: 1, stopped: 0, alreadyStopped: 0, failures, logPath, plan };
}

/** The dry run: lists what would stop, in order, and stops nothing. */
async function dryRunShutdown(baseDir, logLines, plan, options) {
    for (const stage of plan.stages) {
        for (const item of stage.items) {
            logLines.push(`PLAN_STOP stage=${stage.label} ${item.kind} ${item.name} endpoint=${item.host}:${item.port}`);
        }
    }
    logLines.push(...(await localServersAfter(plan, options)).lines); // v0.8.16.1 (v0.8.19.158: localServersAfter)
    logLines.push(`summary planned=${plan.items.length} failures=0`);
    const logPath = writeLatestLog(baseDir, logLines);
    printLogLines(logLines, logPath);
    return { exitCode: 0, stopped: 0, alreadyStopped: 0, failures: 0, planned: plan.items.length, logPath, plan };
}

/** Finds the processes to stop; the failures are counted, and none means the targets are logged and returned. */
function checkShutdownTargets(plan, options, logLines) {
    let captured;
    try {
        captured = captureShutdownTargets(plan, options);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logLines.push(`ERROR shutdown target check failed: ${message}`);
        return { captured: null, failures: 1 };
    }

    for (const note of captured.notes) logLines.push(note);
    for (const error of captured.errors) logLines.push(`ERROR ${error}`);
    if (captured.errors.length > 0) return { captured: null, failures: captured.errors.length };

    for (const item of captured.items) {
        logLines.push(`TARGET ${item.kind} ${item.name} endpoint=${item.host}:${item.port} pid=${item.pid ?? 'not-listening'}`);
    }
    return { captured, failures: 0 };
}

/** Stops the captured programs phase by phase and adds up the results; abortedAt is the first stage that failed. */
async function stopShutdownPhases(captured, config, logLines, options) {
    const totals = { stopped: 0, alreadyStopped: 0, failures: 0, abortedAt: null };

    // v0.8.13.43: the screens and the Characters are asked to stop at once and waited for in
    // parallel. Before, the groups stopped one after another and one Character still thinking (a long model call) stopped
    // everything after it. v0.8.13.44: Akane Chat, then LLM Activity, stop after them, so a
    // Character finishing its last message or log still reaches them; they stop even when something before did not.
    const LATE = ['akaneChat', 'llmActivity'];
    const phases = [captured.stages.filter((stage) => !LATE.includes(stage.name)),
        ...LATE.map((name) => captured.stages.filter((stage) => stage.name === name))].filter((phase) => phase.length);
    for (const phase of phases) {
        const results = await Promise.all(phase.map((stage) => shutdownStage(stage, config, logLines, options)));
        for (const [index, result] of results.entries()) {
            totals.stopped += result.stopped;
            totals.alreadyStopped += result.alreadyStopped;
            totals.failures += result.failures;
            if (!result.ok && totals.abortedAt === null) totals.abortedAt = phase[index].label;
        }
    }
    return totals;
}

async function runShutdown(options = {}) {
    const baseDir = options.baseDir || __dirname;
    const config = loadConfig(baseDir, options.configPath || null);
    const plan = shutdownPlanFor(config, options); // v0.8.19.158: without a screen, the Characters set always on stay
    const logLines = [
        `[${formatTimestamp()}] Yaori Launcher v${VERSION}`,
        `config=${config.configPath}`,
        `mode=${options.dryRun ? 'shutdown-dry-run' : 'shutdown'}`,
        'shutdownOrder=screens and Characters at once -> Akane Chat -> AI Model Activity',
    ];

    for (const warning of plan.warnings) logLines.push(`WARN ${warning}`);
    for (const error of plan.errors) logLines.push(`ERROR ${error}`);

    if (plan.errors.length > 0) return abortShutdown(baseDir, logLines, plan, plan.errors.length, 'preflight');
    if (options.dryRun) return dryRunShutdown(baseDir, logLines, plan, options);

    // T296: the screens' pages do not start their servers again meanwhile
    const done = await whileStopAllMarked(baseDir, config, options, logLines, async () => {
        const notUp = await startsOnTheirWay(plan, config, options, logLines); // T296: what was just started holds its lock before it is looked for
        const { captured, failures: targetFailures } = checkShutdownTargets(plan, options, logLines);
        if (!captured) return { targetFailures: targetFailures + notUp };
        const totals = await stopShutdownPhases(captured, config, logLines, options);
        // v0.8.16.1: the local servers (servers/local/launch.json) stop after everything that uses them.
        const local = await localServersAfter(plan, options); // v0.8.19.158
        return { ...totals, failures: totals.failures + notUp, local, captured };
    });
    if (!done.captured) return abortShutdown(baseDir, logLines, plan, done.targetFailures, 'pid-preflight');
    let { stopped, alreadyStopped, failures } = done;
    const { abortedAt, local, captured } = done;
    logLines.push(...local.lines);
    stopped += local.stopped;
    alreadyStopped += local.alreadyStopped;
    failures += local.failures;
    markStopAllFinished(captured.items); // v0.8.19.191: everything has stopped

    logLines.push(`summary stopped=${stopped} alreadyStopped=${alreadyStopped} failures=${failures}${abortedAt ? ` abortedAt=${abortedAt}` : ''}`);
    const logPath = writeLatestLog(baseDir, logLines);
    printLogLines(logLines, logPath);

    return {
        exitCode: failures > 0 ? 1 : 0,
        stopped,
        alreadyStopped,
        failures,
        abortedAt,
        logPath,
        plan,
    };
}

/** v0.8.16.1: start-all: the local servers first, then the product's programs (one log). */
async function launchAll(options = {}) {
    const baseDir = options.baseDir || __dirname, since = Date.now();
    // T296: nothing is read while an update may be changing it
    const held = !options.dryRun && await heldEnded(baseDir, options);
    // v0.8.19.168: the starting window (Windows) until a screen has started and opened its page; nothing started: closed at once
    // v0.8.20.16 (R10): planned before anything is started: settings or a registration that cannot be read stop start-all here,
    // with nothing started and no starting window left open (the local servers were started first, then the error came)
    const planned = planOrShowErrors(options);
    if (options.dryRun) return startPlannedAll(options, planned);
    // T296: a start-all never runs together with a stop, another start-all, a backup or an update: it waits for the one that runs, and
    // what it starts is asked right before each start whether it is still wanted
    const notes = [];
    const { lock, waited } = await startLock(baseDir, planned.config, options, notes);
    try {
        unmarkRunning(baseDir, STOP_ALL_RUNNING_FILE, notes); // the file a stop ended by force left behind (its PID maybe another program's by now) goes
        // what the one waited for has just started does not hold its lock yet, and is not started a second time
        if (held || waited) await startsOnTheirWay(planned.plan, planned.config, options, notes);
        printLines(notes);
        // what it waited for may have been an update, or a stop with a change after it: planned from what is there now
        return await startPlannedAll({ ...options, stillWanted: startWanted(baseDir, since) }, waited ? planOrShowErrors(options) : planned);
    } finally {
        try { lock.close(); } catch { /* the process's end lets it go */ }
    }
}
/** start-all's starts, in its turn: the starting window, the local servers, then the product's programs. */
async function startPlannedAll(options, planned) {
    const startingWindow = showStartingWindowFor(options, planned.uiLanguage);
    const localServers = await startLocalServers(options);
    const result = run({ ...options, localServers, planned });
    closeUnlessStarted(result, startingWindow);
    return result;
}
/**
 * v0.8.22.1 (start-all that starts nothing left no way to see why): when the plan cannot be made (the Launcher's settings are
 * not what they must be, or Akane Chat's registration of the Characters cannot be read), Heaven's Door alone is started and
 * opens its Settings page with "Recent errors" shown (YAORI_OPEN_ERRORS: print-heavens-door-url.ts). Heaven's Door reads the
 * logs itself, and the error the caller throws on is written into the Launcher's log (main). Nothing else is started. Its
 * folder and start entry are the settings' when they could be read, else the installation's own (install-layout.js).
 */
const START_ENTRY = 'start.cmd';
/** start-all's plan; when it cannot be made, Heaven's Door is started to show why, and the error is thrown on. */
function planOrShowErrors(options) {
    const read = {};
    try { return launchPlanFor(options, read); }
    catch (error) { showErrorsPage(options, read.config); throw error; }
}
function showErrorsPage(options, config = null) {
    if (options.dryRun) return 'dry-run';
    const baseDir = options.baseDir || __dirname, platform = options.platform || process.platform;
    const cwd = config ? config.paths.heavensDoor : serverDir(path.resolve(baseDir, '..'), SERVER_DIRS.heavensDoor);
    const item = makeModuleItem('heavensDoor', "Heaven's Door", cwd, launchEntrypoint(config ? config.entrypoint : START_ENTRY, platform));
    const lines = [];
    const outcome = startPlanned(item, config || {}, { ...options, itemEnv: { YAORI_OPEN_ERRORS: '1' } }, lines);
    if (outcome === 'launched') lines.push("Heaven's Door was started alone to show this error: its Settings page opens with \"Recent errors\".");
    else if (outcome === 'running') lines.push("Heaven's Door is running: open its Settings page and press [Show errors].");
    else lines.push("WARN Heaven's Door could not be started to show this error; it is in launcher/data/log/console.txt.");
    printLines(lines);
    return outcome;
}
/** v0.8.19.168: with nothing started, no screen will close the starting window: it is closed here. */
function closeUnlessStarted(result, startingWindow) {
    if (!result.launched) starting.closeStartingWindow(startingWindow);
}
/** v0.8.19.168: start-all's starting window (none for a dry run). T330: in the screen language Akane Chat keeps (`saved`; null: none yet). */
function showStartingWindowFor(options, saved) {
    if (options.dryRun) return null;
    return (options.showStartingWindow || starting.showStartingWindow)({ saved, root: path.resolve(options.baseDir || __dirname, '..') });
}

const SUPPORTED_PLATFORMS = ['win32', 'linux', 'darwin'];

/**
 * T305: whether this device's user agreed to Yaori's LICENSE as it is now (license.sh / license.ps1 check: the one place that reads
 * the records). start-all asks first; a start that did not pass it starts nothing without it. An update's start is asked otherwise
 * (startRefusal, askAfterUpdate).
 */
function licenseAgreed({ platform = process.platform, run = spawnSync, dir = __dirname } = {}) {
    const [command, args] = platform === 'win32'
        ? ['powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(dir, 'license.ps1'), 'check']]
        : ['sh', [path.join(dir, 'license.sh'), 'check']];
    const result = run(command, args, { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
    return result.status === 0;
}

/**
 * T305: whether this start needs no check of the consent: start-all checked it just before (YAORI_LICENSE_CHECKED: one check a
 * start; startEnv).
 */
function checkedBefore(env = process.env) {
    const checked = env.YAORI_LICENSE_CHECKED === '1';
    return checked;
}

/**
 * T305 (an update from the screen did not start Yaori again: the update is run by the Launcher of the version before, whose start
 * named no update): the mark of an update's start, which this release's Deploy leaves when it updated a Yaori it did not start
 * itself (deploy.js AFTER_UPDATE_FILE; the Launcher that starts it is the older version's own). Taken once; one older than an hour is
 * not an update's start (a Deploy whose starter never came).
 */
const AFTER_UPDATE_FILE = path.join('data', 'after-update.txt');
const AFTER_UPDATE_HOURS = 1;
/**
 * T305: the answer of an update's start, for the next start of the same update (the update window of the version before starts the
 * Launcher again after the Deploy that started it itself; a Node.js update starts it again on the Node.js before when the new one
 * failed): that start neither asks again nor starts what was refused. Ten minutes: that next start comes as soon as the first ends.
 */
const UPDATE_ANSWER_FILES = { start: path.join('data', 'after-update-started.txt'), refused: path.join('data', 'after-update-refused.txt') };
const UPDATE_ANSWER_MINUTES = 10;
/** T305: whether a mark is there and left less than `minutes` before; taken either way. Its content is not read: its time is the file's own. */
function freshMarkTaken(file, minutes, now) {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat) return false;
    fs.rmSync(file, { force: true });
    const age = now - stat.mtimeMs; // a file's time may be a little after the clock's (its rounding): a minute is allowed
    return age > -60 * 1000 && age < minutes * 60 * 1000;
}
/**
 * T305: an update's start, and how it was named: 'deploy' (Deploy's own start of what it stopped: YAORI_AFTER_UPDATE=deploy), 'named'
 * (update.js of this release and later: YAORI_AFTER_UPDATE=1) or 'marked' (Deploy's mark, for update.js of a version before, which
 * names none); its answer when an earlier start of the same update asked ('start' or 'refused'); null: not an update's start. The
 * marks are taken; the name is this start's only (startEnv).
 */
function updateStart(baseDir, env = process.env, now = Date.now()) {
    const name = env.YAORI_AFTER_UPDATE;
    const marked = freshMarkTaken(path.join(baseDir, AFTER_UPDATE_FILE), AFTER_UPDATE_HOURS * 60, now);
    const answered = Object.keys(UPDATE_ANSWER_FILES).filter((answer) => freshMarkTaken(path.join(baseDir, UPDATE_ANSWER_FILES[answer]), UPDATE_ANSWER_MINUTES, now));
    const how = name === 'deploy' ? 'deploy' : name === '1' ? 'named' : marked || answered.length ? 'marked' : null;
    return how && { how, answered: answered.includes('refused') ? 'refused' : answered[0] || null };
}
/** T305: the answer kept for the next start of the same update (updateStart). */
function keepUpdateAnswer(baseDir, answer) {
    const file = path.join(baseDir, UPDATE_ANSWER_FILES[answer]);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${new Date().toISOString()}\n`);
}
/** T305: how long the consent window of an update's start waits for its answer: then Yaori starts and the next start-all asks. */
const UPDATE_ASK_MS = 10 * 60 * 1000;
/**
 * T305: an update's start with no record of the consent: on Windows the window asks (license.ps1 update: the screen may be on a
 * phone, so it waits UPDATE_ASK_MS); agreed, Yaori starts; refused, it does not. Not answered, or no window to show (and on Linux and
 * macOS, which have no terminal under an update), it starts as the Yaori that ran before the update did, and the next start-all asks.
 * The window's script checks the record first (no second check here). 'start', 'refused', or 'failed' (the record could not be read
 * or written: the script said why; nothing starts, R10).
 */
function askAfterUpdate({ platform = process.platform, run = spawnSync, dir = __dirname } = {}) {
    if (platform !== 'win32') return 'start';
    const result = run('powershell.exe', ['-NoLogo', '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(dir, 'license.ps1'), 'update'],
        { stdio: ['ignore', 'inherit', 'inherit'], timeout: UPDATE_ASK_MS });
    if (result.status === 1) return 'refused';
    return result.status === 2 ? 'failed' : 'start'; // 0 agreed before, 3 now; 5 no window; null not answered in time
}
/**
 * T305: whether a start goes on: a dry run, a start start-all checked, a record of the consent, or an update's start that was not
 * refused (askAfterUpdate, once an update: an earlier start's answer is followed). null: it goes on; else { words, code }: why not, in
 * the words of the screen language (launcher/i18n license; T330: licenseWords), and the exit code: 1, but 0 for Deploy's own start
 * refused (the update is done and is not undone for it; the update window's next start says why).
 */
function startRefusal(options, deps = {}) {
    if (options.dryRun) return null;
    const env = deps.env || process.env;
    const baseDir = deps.baseDir || __dirname;
    const checked = checkedBefore(env);
    const update = updateStart(baseDir, env, deps.now); // taken even when checked: one mark, one start
    if (checked) return null;
    if (!update) return (deps.agreed || licenseAgreed)(deps) ? null : { words: refusalWords(baseDir, deps).notRecorded, code: 1 };
    return updateRefusal(update, baseDir, deps);
}
/** T305: startRefusal of an update's start: asked once an update (an earlier start's answer followed); the asker checks (R16). */
function updateRefusal(update, baseDir, deps) {
    const answer = update.answered || (deps.ask || askAfterUpdate)(deps);
    if (answer === 'failed') return { words: refusalWords(baseDir, deps).notRecorded, code: 1 };
    if (!update.answered && update.how !== 'marked') keepUpdateAnswer(baseDir, answer); // for the next start of the same update (after Deploy's, or a Node.js update's start back); the older update.js's start is its last
    if (answer !== 'refused') return null;
    return { words: refusalWords(baseDir, deps).refused, code: update.how === 'deploy' ? 0 : 1 };
}
/**
 * T305: the words of the license's answers (launcher/i18n/<language>.json license). T330 (they were in this PC's language also
 * when a screen language was saved): by the one rule of the Launcher's windows (starting-window.js windowWords): the screen
 * language Akane Chat keeps (`saved`), this device's (`locale`) only while none is saved; English when the product has neither.
 */
function licenseWords(locale = starting.deviceLocale(), saved = null, root = undefined) {
    return starting.windowWords('license', { saved, device: locale, root });
}
/** T330: licenseWords of a start that is refused (`baseDir`: the Launcher's folder): the saved screen language is read only then. */
function refusalWords(baseDir, deps) {
    const root = path.resolve(baseDir, '..');
    const chat = chatStartSettings(serverDir(root, SERVER_DIRS.akaneChat));
    return licenseWords(deps.locale, chat ? chat.uiLanguage : null, root);
}

async function main() {
    let options;
    try {
        options = parseArgs(process.argv.slice(2));
    } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 2;
        return;
    }

    // v0.8.13.61: Windows and Linux; T267: macOS too (started as on Linux).
    if (!options.dryRun && !SUPPORTED_PLATFORMS.includes(process.platform)) {
        console.error('Yaori Launcher live launch/shutdown mode supports Windows, Linux and macOS only. Use --dry-run for validation.');
        process.exitCode = 2;
        return;
    }

    try {
        if (options.shutdown) {
            const result = await runShutdown({ ...options, ...screenlessAsked(), baseDir: options.baseDir || __dirname }); // v0.8.19.158: screenlessAsked
            process.exitCode = result.exitCode;
            return;
        }

        const refusal = startRefusal(options);
        if (refusal) {
            console.error(refusal.words);
            process.exitCode = refusal.code;
            return;
        }
        const result = await launchAll({ ...options, ...startAgainAsked(), baseDir: options.baseDir || __dirname }); // T287: startAgainAsked
        process.exitCode = result.exitCode;
    } catch (error) {
        console.error(error instanceof Error ? error.stack || error.message : String(error));
        process.exitCode = 2;
    }
}

if (require.main === module) {
    void main();
}

module.exports = {
    VERSION,
    localServersDir, startLocalServers, stopLocalServers, launchAll, // v0.8.16.1
    licenseAgreed, checkedBefore, updateStart, askAfterUpdate, startRefusal, licenseWords, AFTER_UPDATE_FILE, // T305
    keptLocalServer, // v0.8.19.163
    markStopAllFinished, // v0.8.19.191
    parseArgs,
    loadConfig,
    enumerateIndependentCharacters,
    bannedCharacterIds,
    alwaysOnCharacterIds, screenlessAsked, shutdownPlanFor, // v0.8.19.158
    startAgainAsked, stopFoundRunning, writeJsonWhole, // T287
    holdInstallation, updateTurn, heldForBackup, wantedFromNow, startsOnTheirWay, runsOnlyNow, // T296: a backup's and an update's turn among the starts and stops
    lanHostsServed, lanScreenItem, // T313
    buildLaunchPlan,
    launchEntrypoint,
    servicePort, // v0.8.19.114: the backup's screen links back to Heaven's Door's Settings page
    buildShutdownPlan,
    launchItem,
    hiddenCmdPowerShell,
    run,
    lockHolder,
    printLogLines,
    captureShutdownTargets,
    requestShutdown,
    isPidAlive,
    waitForExit,
    shutdownStage,
    runShutdown,
};
