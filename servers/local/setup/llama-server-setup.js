'use strict';
// T73 (R13: the speech AI's setup, speech-llm-server.js, was written as a copy of the picture Embedding's, setup-qwen-vl-embedding.js):
// what the setups that run llama.cpp's llama-server from launch.json do alike, in one place. llama-server's GPU build is downloaded once
// into servers/local/llama-cpp; the server is written into launch.json (start-all starts it, stop-all stops it); an earlier entry of the
// same key is stopped first and, when the new one does not work, written back and started again (T209) with the files the setup
// writes for it (kept aside while the new ones are tried); the server's /health is waited for. Each setup gives its own files, its launch.json entry and its check. Plain JavaScript, English console text only.
const placement = require('./gpu-placement.js'); // T309: the GPUs placed (A80-01: recorded in launch.json)
const fs = require('node:fs');
const path = require('node:path');
const { answersHealth, checkFromAkaneChat, firewallOpened, firewallPlan, launchTools, programTools, runOutput, runShown, waitUntil, writeWithFolder } = require('./local-server-setup.js');
const launch = require('./local-launch.js');
const llamaCpp = require('./llama-cpp-release.js');
const catalog = require('./model-catalog.js');
const gpuDetect = require('./gpu-detect.js');

/** A path under servers/local written as launch.json keeps it (`${local}/...`: the folder can be moved). */
function underLocal(file, localDir) {
    const relative = path.relative(localDir, file);
    if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(file + ' is not under ' + localDir);
    return '${local}/' + relative.split(path.sep).join('/');
}
/**
 * The tools of a llama-server setup, this PC's or the tests' (`deps`): the commands (`quiet`; `which` finds a program on the PATH of
 * the PC's system `platform`, `run` unpacks a download, for up to 10 minutes), the network, llama.cpp's download and Hugging Face's files, the wait for the server
 * (10 minutes unless given), the files the setup writes for its server, and launch.json's tools (local-server-setup.js
 * launchTools) under `launchKey`.
 */
function serverTools(deps, { localDir, launchKey, logError, quiet, platform }) {
    return {
        quiet,
        ...programTools(quiet, platform),
        fetchImpl: deps.fetch || fetch, fsImpl: deps.fsImpl || fs,
        installLlamaCppProgram: deps.installLlamaCppProgram || oneRelease(llamaCpp.installLlamaCppProgram), // T304: the builds tried in a run come from one release
        gpus: onceOf(deps.gpus || (() => gpuDetect.systemGpus())), // T304: the automatic build is chosen from them (autoKinds); looked at once a run (R16)
        captureEnv: deps.captureEnv, runOutput: deps.runOutput, // T304: --list-devices of a chosen build (listedDevices); what a failing one says (serverSays)
        placeHfFile: deps.placeHfFile || catalog.placeHfFile,
        waitMs: deps.waitMs === undefined ? 10 * 60000 : deps.waitMs, sleep: deps.sleep,
        exists: deps.exists || fs.existsSync,
        writeFile: deps.writeFile || writeWithFolder,
        moveFile: deps.moveFile || fs.renameSync,
        removeFile: deps.removeFile || ((file) => fs.rmSync(file, { force: true })),
        ...launchTools(deps, { localDir, launchKey, logError }),
    };
}
/**
 * T304 (llama.cpp of every kind it publishes): the window's choice of llama.cpp's build out of a setup's arguments, the same for every
 * llama-server setup: `--llama-build <kind>` (llama-cpp-release.js KINDS, for this PC's system) and `--llama-device <device>` (one of
 * the kind's devices; its first when not given), or `--llama-build auto` (the window chose the automatic build again). { llama: { kind,
 * device } | 'auto' | null (not given: a server already set up stays on its build, workingServer), rest }; an Error when a
 * value is missing or not one of them.
 */
function takeLlamaChoice(argv) {
    const { given, rest } = llamaArguments(argv);
    const gpus = given.gpus === undefined ? null : placement.readGpusArgument(given.gpus, '--llama-gpus'); // T309: the GPUs placed for this server
    if (!given.kind) { if (given.device) throw new Error('--llama-device goes with --llama-build'); return { llama: null, gpus, rest }; }
    if (given.kind === 'auto') { if (given.device) throw new Error('--llama-device goes with a build, not auto'); return { llama: 'auto', gpus, rest }; } // chosen again in the window
    const kind = llamaCpp.kindOf(given.kind);
    if (!kind) throw new Error('--llama-build: ' + given.kind + ' is not one of ' + llamaCpp.KINDS.map((item) => item.id).join(', '));
    const device = llamaCpp.deviceOf(kind, given.device || null);
    if (given.device && !device) throw new Error('--llama-device: ' + given.device + ' is not one of the devices of ' + kind.id);
    return { llama: { kind, device }, gpus, rest };
}
/** takeLlamaChoice's arguments: { given: { kind, device, gpus } (those given), rest: the others in their order }; an Error for a name without its value. */
function llamaArguments(argv) {
    const rest = [], given = {};
    for (let index = 0; index < argv.length; index++) {
        const name = { '--llama-build': 'kind', '--llama-device': 'device', '--llama-gpus': 'gpus' }[argv[index]];
        if (!name) { rest.push(argv[index]); continue; }
        if (index + 1 >= argv.length || /^-/u.test(argv[index + 1])) throw new Error(argv[index] + ' needs a value');
        given[name] = argv[++index];
    }
    return { given, rest };
}
/**
 * T309: the devices of llama-server's list (`listed`: "Vulkan0: <name> (16368 MiB, 16000 MiB free)") for the GPUs placed (`gpus`), each
 * the one not yet taken whose memory is nearest the GPU's (the diagnosis and llama.cpp count GPUs each their own way; their memory
 * tells them apart); null when the list has fewer GPUs than placed, or a GPU's nearest is not within an eighth of its memory.
 */
function placedDevices(listed, gpus) {
    const devices = listed.map((line) => /^([^\s:()]+): .*\((\d+) MiB, \d+ MiB free\)$/u.exec(line)).filter(Boolean).map((match) => ({ name: match[1], memoryMiB: Number(match[2]) })).filter((device) => !/^cpu/iu.test(device.name));
    const taken = [];
    for (const gpu of gpus) {
        const nearest = devices.filter((device) => !taken.includes(device)).sort((a, b) => Math.abs(a.memoryMiB - gpu.memoryMiB) - Math.abs(b.memoryMiB - gpu.memoryMiB))[0];
        if (!nearest || !Number.isFinite(gpu.memoryMiB) || Math.abs(nearest.memoryMiB - gpu.memoryMiB) > gpu.memoryMiB / 8) return null;
        taken.push(nearest);
    }
    return taken.map((device) => device.name);
}
/** T309: `run` ({ args, env }) kept to the GPUs placed (io.llamaGpus) with --device (A80-01: and those GPUs recorded in its environment, PLACED_ENV, for launch.json); said, and left as it is when they are not told apart, or the device chosen names one already (an NPU). */
function keptToPlaced(run, devices, io) {
    if (!io.llamaGpus || run.args.includes('--device')) return run;
    const names = placedDevices(devices, io.llamaGpus);
    const said = io.llamaGpus.map((gpu) => (gpu.name || 'GPU') + (Number.isFinite(gpu.memoryMiB) ? ' (' + gpu.memoryMiB + ' MiB)' : '')).join(', ');
    if (!names) { io.log('The GPUs placed for this server (' + said + ') are not told apart in llama-server\'s list: it uses every GPU it sees.'); return run; }
    io.log('It runs on ' + names.join(', ') + ' (the GPUs placed for it: ' + said + ')');
    return { ...run, args: [...run.args, '--device', names.join(',')], env: { ...run.env, [placement.PLACED_ENV]: placement.gpusArgument(io.llamaGpus) } }; // A80-01: recorded in launch.json, where a later setup counts it
}
/** T304: the devices a llama-server sees with what it is started with (`run`): the lines of its --list-devices (none: []). */
function listedDevices(program, run, io) {
    const lines = String((io.captureEnv || captureWithEnv)(program, ['--list-devices', ...run.args], run.env) || '').split(/\r?\n/u).map((line) => line.trim());
    const listed = lines.slice(lines.indexOf('Available devices:') + 1); // what comes before (load_backend: ... and the like) is not a device
    const devices = lines.includes('Available devices:') ? listed.filter((line) => /^[^\s:()]+: .*\(\d+ MiB, \d+ MiB free\)$/u.test(line)) : [];
    if (!devices.length) for (const line of lines.filter((one) => one !== '').slice(-8)) io.log('  ' + line); // what it said instead (its error, or "(none)")
    return devices;
}
/** T304 (R16): a run's tool that looks at this PC, asked once however often it is called. */
function onceOf(look) {
    let found = null;
    return () => { found = found || Promise.resolve(look()); return found; };
}
/** T304: llama.cpp's installer, the release of the builds (latestRelease) and the ones before it asked once for every build a run tries (not once for each). */
function oneRelease(install) {
    let asked = null, older = null;
    const again = (error) => { asked = null; older = null; throw error; }; // a failed ask is asked again by the next build tried
    return async (how) => {
        llamaCpp.publishedFor(how.platform, how.arch); // an Intel Mac: not even the release asked for
        asked = asked || llamaCpp.latestRelease({ fetchImpl: how.fetchImpl }).catch(again);
        const release = await asked;
        const olderOnce = () => { older = older || llamaCpp.olderReleases(release.tag, { fetchImpl: how.fetchImpl }).catch(again); return older; }; // the releases before it, asked once too
        return install({ ...how, release, older: olderOnce });
    };
}
/** T304: a command's output, standard error too (what it says when it finds no device), with `env` added to this process's (null when it cannot run). */
function captureWithEnv(command, args, env) { const result = runOutput(command, args, { env: { ...process.env, ...env } }); return result.output; }

/**
 * llama.cpp's llama-server, its GPU build (downloaded once into servers/local/llama-cpp): { program, args, env, devices }.
 * T304: with a build to try (`io.llama`: the window's choice or one of autoKinds), that maker's build, started with its device's
 * arguments and environment; null (said) when the release has no such build for this PC, or its llama-server sees no device (no
 * driver, no runtime, not this maker's hardware): workingServer goes on to the next build.
 */
async function serverProgram(io) {
    if (io.llama) return chosenProgram(io); // null: not usable here (workingServer goes on to the next build)
    const tool = await io.installLlamaCppProgram({ program: 'llama-server', gpu: true, dir: path.join(io.localDir, 'llama-cpp'), platform: io.platform, arch: io.arch, which: io.which, run: io.run, log: io.log, fetchImpl: io.fetchImpl });
    io.log('llama-server of llama.cpp ' + tool.tag + ' (' + (tool.build || 'its build for this PC') + '): ' + tool.program);
    const devices = listedDevices(tool.program, { args: [], env: {} }, io); // T304: the devices it sees said for this build too (none: the CPU)
    for (const line of devices) io.log('It sees: ' + line); // A71-03: what it may use; what it runs on is said once it answers (workingServer)
    return { program: tool.program, ...keptToPlaced({ args: [], env: {} }, devices, io), devices };
}
/** T304 (out of serverProgram): the chosen maker's build when it can be used here, else null (why said). */
async function chosenProgram(io) {
    const { kind, device } = io.llama;
    let tool;
    try {
        tool = await io.installLlamaCppProgram({ program: 'llama-server', kind, dir: path.join(io.localDir, 'llama-cpp'), platform: io.platform, arch: io.arch, which: io.which, run: io.run, log: io.log, fetchImpl: io.fetchImpl });
    } catch (error) {
        io.log(error.message + ' The next llama.cpp build is taken.');
        return null;
    }
    const run = { args: device && device.args ? [...device.args] : [], env: device && device.env ? { ...device.env } : {} };
    const devices = listedDevices(tool.program, run, io);
    if (!devices.length) { io.log('llama-server of llama.cpp ' + tool.tag + ' (' + tool.build + ') sees no device on this PC (its driver or hardware is not here): the next llama.cpp build is taken.'); return null; }
    io.log('llama-server of llama.cpp ' + tool.tag + ' (' + tool.build + '): ' + tool.program);
    for (const line of devices) io.log('It sees: ' + line); // A71-03: what it may use, apart from the device asked for and the one it runs on
    if (device) io.log('The device asked for: ' + device.id.toUpperCase() + ' (' + [...run.args, ...Object.entries(run.env).map(([name, value]) => name + '=' + value)].join(' ') + ')');
    return { program: tool.program, ...keptToPlaced(run, devices, io), devices };
}
/**
 * T304: the build a launch.json entry of a llama-server setup runs (what withBuild wrote, read back for the window): { kind (an id,
 * or "auto"), device (an id, or null) } of `system` ("win32-x64" ...). Its program's folder under llama-cpp names the
 * build (<tag>-<build>, the program anywhere in it); the device is the one of the kind whose arguments and environment the entry starts with.
 */
function runningBuild(entry, system) {
    const step = entry && entry.start && entry.start[0];
    const parts = step ? String(step.command).split(/[\\/]/u) : [];
    const folder = parts[parts.lastIndexOf('llama-cpp') + 1] || ''; // the folder under servers/local/llama-cpp (the program may be deeper in it)
    const kind = llamaCpp.kindOfBuild(folder.replace(/^b\d+-/u, ''), system);
    if (!kind) return { kind: 'auto', device: null };
    const has = (device) => Object.entries(device.env || {}).every(([name, value]) => step.env[name] === value) && (device.args || []).every((arg) => step.args.includes(arg));
    const plain = (item) => !item.env && !(item.args || []).length; // a device started as the build starts (Snapdragon's GPU)
    const device = (kind.devices || []).find((item) => !plain(item) && has(item)) || (kind.devices || []).find(plain) || null;
    return { kind: kind.id, device: device ? device.id : null };
}
/**
 * T304 (the 0.9.71 audit's A71-01: each setup falls back on its own, so they may run different builds): the build of each setup of
 * `roles` ({ role: its launch.json key }) that launch.json (`launched`: read, or null) holds, in their order: [{ role, kind, device }].
 */
function runningBuilds(launched, roles, system) {
    if (launched === null) return [];
    return Object.entries(roles).filter(([, key]) => launched.servers[key] !== undefined).map(([role, key]) => ({ role, ...runningBuild(launched.servers[key], system) }));
}
/** T304: a setup's launch.json entry with what its build is started with (`started`: serverProgram's): the device's arguments and environment. */
function withBuild(entry, started) {
    if (!started.args.length && !Object.keys(started.env).length) return entry;
    return { ...entry, start: entry.start.map((step) => ({ ...step, args: [...step.args, ...started.args], env: { ...step.env, ...started.env } })) };
}
/** A model's file and its vision part ({ model, mmproj }: Hugging Face's files) in `dir`, a file already whole kept: their paths. */
async function placeModel(files, dir, io) {
    const how = { fetchImpl: io.fetchImpl, log: io.log, fsImpl: io.fsImpl, verifyExisting: true, download: {} };
    const placed = {};
    for (const part of Object.keys(files)) placed[part] = (await io.placeHfFile(files[part], dir, how)).dest; // T131: a model alone too (the decision model has no vision part)
    return placed;
}
/**
 * The 0.9.80 audit's A80-01: the GPUs a llama-server setup's launch.json entry (`key`) recorded when it was kept to them (PLACED_ENV,
 * keptToPlaced: [{ memoryMiB, name, pci }]); null when it recorded none (set up before, or the GPUs not told apart: it runs on every
 * GPU it sees), undefined without the entry. R10: a record that cannot be read is an error.
 */
function recordedGpus(launched, key) {
    const entry = launched && launched.servers[key];
    if (!entry) return undefined;
    const text = entry.start[0] && entry.start[0].env[placement.PLACED_ENV];
    return text === undefined ? null : placement.readGpusArgument(text, 'launch.json ' + key + ' ' + placement.PLACED_ENV);
}
/** The entry of an earlier setup in launch.json under the setup's key (null: none), put back if the new one does not work (T209). */
function earlierEntry(io) {
    const launched = io.readLaunch();
    return (launched && launched.servers[io.launchKey]) || null;
}
/** Where a setup's file of an earlier server waits while the new one is tried (put back with it, or removed once the new one works). */
const ASIDE = '.earlier';
/**
 * The server of an earlier setup stopped (its files may be replaced) and its files kept aside (`kept`: [file, the file aside, or
 * null when there was none], for restoreEarlier and keepNew), the setup's `files` ([file, content]) written, the new entry written
 * into launch.json and started.
 */
async function startServer(entry, earlier, files, io, kept = []) {
    kept.written = true; // the 0.9.60 audit's A60-04: from here a first setup that fails has something to take back (withdrawFirst)
    if (earlier) {
        await io.stopEntry(earlier);
        for (const [file] of files) {
            const aside = io.exists(file) ? file + ASIDE : null;
            if (aside) io.moveFile(file, aside);
            kept.push([file, aside]);
        }
    } else {
        for (const [file] of files) if (!io.exists(file)) kept.push([file, null]); // a first setup's new files (withdrawFirst)
    }
    for (const [file, content] of files) io.writeFile(file, content);
    io.writeLaunch(entry);
    io.startEntry(entry);
}
/**
 * T209 (A92-01: a change of size that failed left the server that worked before stopped, start-all starting the new one): the new
 * server stopped, the files it was written with put back as they were for the earlier one (`kept`: startServer's; a file the
 * earlier one did not have is removed), and the earlier entry written back into launch.json and started again (the setting as it
 * was; `rest`: what else the setup says of it).
 */
async function restoreEarlier(entry, earlier, rest, io, kept = [], stopped = () => {}) {
    try {
        await io.stopEntry(entry);
        stopped(); // T304: what its llama-server says alone, before the earlier one starts again
        for (const [file, aside] of kept) { if (aside) io.moveFile(aside, file); else io.removeFile(file); }
        io.writeLaunch(earlier);
        io.startEntry(earlier);
        io.logError('The earlier server (' + earlier.label + ') is written back into ' + launch.LAUNCH_FILE + ' and started again' + rest + '.');
    } catch (error) {
        io.logError('ERROR: the earlier server could not be put back: ' + error.message);
    }
}
/**
 * The setup's server in launch.json and started: llama-server, then what `prepare(program)` places ({ entry, files }: its launch.json
 * entry and the files written with it), the earlier entry stopped. { entry, earlier, program, kept }, or null when a step failed
 * (said; the earlier entry and its files put back, `rest` said with it). Once it works or not: settled.
 */
async function launchedServer(prepare, rest, io) {
    let entry, earlier = null;
    const kept = [];
    try {
        const started = await serverProgram(io);
        if (!started) return null; // T304: the build is not usable here (said)
        const program = started.program;
        const placed = await prepare(program);
        entry = withBuild(placed.entry, started);
        earlier = 'readEarlier' in io ? io.readEarlier : earlierEntry(io); // T304: keptBuild's read, nothing written since
        delete io.readEarlier;
        await startServer(entry, earlier, placed.files, io, kept);
        return { entry, earlier, program, kept };
    } catch (error) {
        io.logError('ERROR: ' + error.message);
        if (entry && earlier) await restoreEarlier(entry, earlier, rest, io, kept);
        else if (entry && kept.written) await withdrawFirst(entry, io, kept);
        return null;
    }
}
/**
 * The 0.9.60 audit's A60-04: a first setup (no earlier entry) whose server did not work: the server it started stopped, the files it
 * wrote removed and its entry taken out of launch.json, so start-all does not start a server that did not work (before, they were left,
 * and the next start-all started it again). The model it downloaded stays (a next setup does not download it again).
 */
async function withdrawFirst(entry, io, kept = [], stopped = () => {}) {
    try {
        await io.stopEntry(entry);
        stopped();
        for (const [file, aside] of kept) if (!aside) io.removeFile(file);
        io.removeLaunch();
        io.logError('The server that did not work (' + entry.label + ') is stopped and taken out of ' + launch.LAUNCH_FILE + ' (start-all does not start it); its downloaded model stays.');
    } catch (error) {
        io.logError('ERROR: the server that did not work could not be taken back: ' + error.message);
    }
}
/**
 * T304: the setup's server launched (launchedServer) and checked (`check(started)`: 0 when it works); { started, code }. The builds
 * tried: the one the window chose (`io.llama`), then the makers' builds for this PC's GPUs (autoKinds), then the build for any GPU
 * (not for a setup the CPU alone is too slow for, `io.noCpu`: anyGpuBuild).
 * One that is not usable here (serverProgram), does not start or does not pass the check is taken back (settled: the earlier server put back) and what its
 * llama-server says when run by hand is shown. Nothing is decided beforehand of what a device can do (llama.cpp changes that from
 * release to release).
 */
async function workingServer(prepare, check, rest, io) {
    io.llama = io.llama === 'auto' ? null : io.llama || keptBuild(io);
    const auto = llamaCpp.autoKinds(await io.gpus(), io.platform, io.arch);
    const tries = io.llama ? [io.llama, ...auto.filter((one) => one.kind.id !== io.llama.kind.id)] : auto;
    let anyGpuFailed = false; // the build for any GPU (Vulkan) started and did not work: not tried twice
    for (const chosen of tries) {
        io.llama = chosen;
        const started = await launchedServer(prepare, rest, io);
        const code = started ? await check(started) : 1;
        if (code === 0) { saidRunning(chosen, io); return { started, code }; }
        anyGpuFailed = anyGpuFailed || (Boolean(started) && chosen.kind.id === 'vulkan');
        if (started) await settled(started, false, rest, io, () => { // run by hand once its server is stopped (what it says alone), before the earlier one is put back
            io.logError('The llama.cpp build ' + chosen.kind.id + ' did not work:');
            for (const line of serverSays(started.entry, io)) io.logError('  ' + line);
        });
    }
    if (anyGpuFailed) return { started: null, code: 1 }; // one that saw no device (no GPU) goes on: the build for any GPU runs on the CPU too
    return anyGpuBuild(prepare, check, rest, io, tries.length > 0);
}
/** T304 (out of workingServer): the setup with the build for any GPU, the last one tried (`after`: builds were tried before it). */
async function anyGpuBuild(prepare, check, rest, io, after) {
    if (io.noCpu) { io.logError('ERROR: ' + io.noCpu); return { started: null, code: 1 }; } // A71-02: a setup the CPU alone is too slow for (the judge on an NPU, no GPU)
    if (after) io.log('Setting it up with the llama.cpp build for any GPU ...');
    io.llama = null;
    const started = await launchedServer(prepare, rest, io);
    const code = started ? await check(started) : 1;
    if (code === 0) saidRunning(null, io);
    return { started, code };
}
/**
 * T304 (the 0.9.71 audit's A71-03): what a server that started and answers runs on (`chosen`: a maker's build and its device; null:
 * the build for any GPU, on the devices it sees). OpenVINO stops with an error when the device asked for is not there, so an
 * answer is that device's.
 */
function saidRunning(chosen, io) {
    const on = chosen ? 'the llama.cpp build ' + chosen.kind.id + (chosen.device ? ' on its ' + chosen.device.id.toUpperCase() : '') : 'the llama.cpp build for any GPU, on the devices it sees';
    io.log('It runs on ' + on + ': its llama-server started with it and answers.');
}
/**
 * T304 (R25): with no build given (a setup from elsewhere than the window's row, such as the AI model's "set it up on this PC"), the
 * build the setup's server runs now when it is a maker's (Vulkan too): an update or a setup again does not change it. Null: none.
 */
/** 0.9.73.5: the build a server is kept on, from the kind it runs now (launch.json); null: "auto" (the automatic order). keptBuild and the room of [Auto setup] (ui-backend.js buildsTaken) both take it. */
function keptKind(kind) {
    return kind === 'auto' ? null : llamaCpp.kindOf(kind);
}
function keptBuild(io) {
    if (!('readEarlier' in io)) io.readEarlier = earlierEntry(io); // launchedServer takes it (R16: launch.json read once; onNpu may have read it)
    const now = runningBuild(io.readEarlier, io.platform + '-' + io.arch);
    const kind = keptKind(now.kind);
    if (!kind) return null;
    io.log('It stays on the llama.cpp build it runs now (' + kind.id + ').');
    return { kind, device: llamaCpp.deviceOf(kind, now.device) };
}
/**
 * T304 (the 0.9.71.1 audit's A711-01): whether the setup is to run on an NPU: the device chosen (`io.llama`), or, with none given
 * (each setup kept on its build: the window's "Keep each one's build"), the one its server runs now. "auto": not an NPU.
 */
function onNpu(io) {
    if (io.llama === 'auto') return false;
    if (io.llama) return Boolean(io.llama.device && io.llama.device.id === 'npu');
    io.readEarlier = earlierEntry(io); // keptBuild and launchedServer take it (R16)
    return runningBuild(io.readEarlier, io.platform + '-' + io.arch).device === 'npu';
}
/** T304: the last lines llama-server writes when its entry is run by hand for up to a minute (what made it fail), or why it said nothing. */
function serverSays(entry, io) {
    const resolved = launch.resolveEntry(entry, { localDir: io.localDir });
    const step = resolved.start[0];
    const result = (io.runOutput || runOutput)(step.command, step.args, { cwd: resolved.dir, env: { ...process.env, ...step.env }, timeout: 60000 });
    const lines = String(result.output).split(/\r?\n/u).map((line) => line.trim()).filter((line) => line !== '');
    return lines.length ? lines.slice(-8) : ['(llama-server wrote nothing)'];
}
/** A started server checked (`works`): the earlier server's files kept aside removed, or, when it does not work, the earlier server and its files put back (restoreEarlier). */
async function settled(started, works, rest, io, stopped = () => {}) {
    if (works) { for (const [, aside] of started.kept) if (aside) io.removeFile(aside); return; }
    if (started.earlier) await restoreEarlier(started.entry, started.earlier, rest, io, started.kept, stopped);
    else await withdrawFirst(started.entry, io, started.kept, stopped);
}
/** The server at `base` answering /health within the setup's wait (`waiting`: what it waits for, said); false when it does not (said). */
async function serverAnswers(base, waiting, io) {
    io.log('Waiting for llama-server to ' + waiting + ' (up to ' + Math.round(io.waitMs / 60000) + ' minutes) ...');
    if (await waitUntil(() => answersHealth(base, io.fetchImpl), { timeoutMs: io.waitMs, intervalMs: 2000, ...(io.sleep ? { sleep: io.sleep } : {}) })) return true;
    io.logError('ERROR: llama-server does not answer at ' + base + '. Run it by hand to see why: start-all, or the command in ' + path.join(io.localDir, launch.LAUNCH_FILE) + '.');
    return false;
}

/**
 * A server set up with --lan (`target`: local-server-setup.js lanTarget) opened to the LAN and reached there: the firewall opened to
 * the LAN only for llama-server (`ruleName`), then its /health asked at the LAN address. 0, or 1 with why. Without --lan, 0.
 * The 0.9.60 audit's A60-05: the speech AI's steps (speech-llm-server.js), now every llama-server setup's (the decision model's too).
 */
/** T316 (R13): the tools of --lan a llama-server setup's run takes (this PC's, or the tests' `deps`): the firewall's shown step, its capture, the network interfaces. */
function lanTools(deps) { return { shown: deps.runShown || runShown, capture: deps.capture, interfaces: deps.interfaces }; }
/** T316 (R13): said before a setup with --lan (`target`) begins: the firewall opened to the LAN only, and that it has no password. */
function lanSaid(target, io) {
    if (target.lan.length) io.log('  - for the LAN: the firewall opened to the LAN only (' + target.networks.join(', ') + '). It has no password: every PC of the LAN can use it.');
}
/** T316 (R13): a setup's check of a started server (`check`, on this PC) followed by openedToLan: what workingServer is given. */
function checkedOnLan(check, target, ruleName, io) {
    return async (started) => (await check(started)) || (await openedToLan(target, started.program, ruleName, io));
}
async function openedToLan(target, program, ruleName, io) {
    if (!target.lan.length) return 0;
    const firewall = firewallPlan({ platform: io.platform, port: io.port, networks: target.networks, ruleName, run: io.quiet, programs: [program], capture: io.capture });
    if (!firewallOpened(firewall, io.port, io)) return 1;
    const lanBase = 'http://' + target.lan[0].address + ':' + io.port;
    if (!(await answersHealth(lanBase, io.fetchImpl))) { io.logError('ERROR: llama-server does not answer on ' + lanBase + '.'); return 1; }
    io.log('Works on the LAN: ' + lanBase);
    io.log('On the PC that runs Yaori:');
    io.log(checkFromAkaneChat(target.lan[0].address));
    return 0;
}

module.exports = { oneRelease /* T311 */, recordedGpus /* A80-01 */, keptKind, ASIDE, underLocal, serverTools, takeLlamaChoice, placedDevices /* T309 */, keptToPlaced /* T309 */, listedDevices, serverProgram, withBuild, runningBuild, runningBuilds, placeModel, earlierEntry, startServer, restoreEarlier, launchedServer, workingServer, onNpu, settled, serverAnswers, openedToLan, lanTools, lanSaid, checkedOnLan };
