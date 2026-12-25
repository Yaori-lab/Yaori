'use strict';
// T73 (R13: the speech AI's setup, speech-llm-server.js, was written as a copy of the picture Embedding's, setup-qwen-vl-embedding.js):
// what the setups that run llama.cpp's llama-server from launch.json do alike, in one place. llama-server's GPU build is downloaded once
// into servers/local/llama-cpp; the server is written into launch.json (start-all starts it, stop-all stops it); an earlier entry of the
// same key is stopped first and, when the new one does not work, written back and started again (T209) with the files the setup
// writes for it (kept aside while the new ones are tried); the server's /health is waited for. Each setup gives its own files, its launch.json entry and its check. Plain JavaScript, English console text only.
const fs = require('node:fs');
const path = require('node:path');
const { answersHealth, launchTools, programTools, waitUntil, writeWithFolder } = require('./local-server-setup.js');
const launch = require('./local-launch.js');
const llamaCpp = require('./llama-cpp-release.js');
const catalog = require('./model-catalog.js');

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
        installLlamaCppProgram: deps.installLlamaCppProgram || llamaCpp.installLlamaCppProgram,
        placeHfFile: deps.placeHfFile || catalog.placeHfFile,
        waitMs: deps.waitMs === undefined ? 10 * 60000 : deps.waitMs, sleep: deps.sleep,
        exists: deps.exists || fs.existsSync,
        writeFile: deps.writeFile || writeWithFolder,
        moveFile: deps.moveFile || fs.renameSync,
        removeFile: deps.removeFile || ((file) => fs.rmSync(file, { force: true })),
        ...launchTools(deps, { localDir, launchKey, logError }),
    };
}
/** llama.cpp's llama-server, its GPU build (downloaded once into servers/local/llama-cpp): its program. */
async function serverProgram(io) {
    const tool = await io.installLlamaCppProgram({ program: 'llama-server', gpu: true, dir: path.join(io.localDir, 'llama-cpp'), platform: io.platform, arch: io.arch, which: io.which, run: io.run, log: io.log, fetchImpl: io.fetchImpl });
    io.log('llama-server of llama.cpp ' + tool.tag + ' (' + (tool.build || 'its build for this PC') + '): ' + tool.program);
    return tool.program;
}
/** A model's file and its vision part ({ model, mmproj }: Hugging Face's files) in `dir`, a file already whole kept: their paths. */
async function placeModel(files, dir, io) {
    const how = { fetchImpl: io.fetchImpl, log: io.log, fsImpl: io.fsImpl, verifyExisting: true, download: {} };
    const placed = {};
    for (const part of Object.keys(files)) placed[part] = (await io.placeHfFile(files[part], dir, how)).dest; // T131: a model alone too (the decision model has no vision part)
    return placed;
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
    if (earlier) {
        await io.stopEntry(earlier);
        for (const [file] of files) {
            const aside = io.exists(file) ? file + ASIDE : null;
            if (aside) io.moveFile(file, aside);
            kept.push([file, aside]);
        }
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
async function restoreEarlier(entry, earlier, rest, io, kept = []) {
    try {
        await io.stopEntry(entry);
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
        const program = await serverProgram(io);
        const placed = await prepare(program);
        entry = placed.entry;
        earlier = earlierEntry(io);
        await startServer(entry, earlier, placed.files, io, kept);
        return { entry, earlier, program, kept };
    } catch (error) {
        io.logError('ERROR: ' + error.message);
        if (entry && earlier) await restoreEarlier(entry, earlier, rest, io, kept);
        return null;
    }
}
/** A started server checked (`works`): the earlier server's files kept aside removed, or, when it does not work, the earlier server and its files put back (restoreEarlier). */
async function settled(started, works, rest, io) {
    if (works) { for (const [, aside] of started.kept) if (aside) io.removeFile(aside); return; }
    if (started.earlier) await restoreEarlier(started.entry, started.earlier, rest, io, started.kept);
}
/** The server at `base` answering /health within the setup's wait (`waiting`: what it waits for, said); false when it does not (said). */
async function serverAnswers(base, waiting, io) {
    io.log('Waiting for llama-server to ' + waiting + ' (up to ' + Math.round(io.waitMs / 60000) + ' minutes) ...');
    if (await waitUntil(() => answersHealth(base, io.fetchImpl), { timeoutMs: io.waitMs, intervalMs: 2000, ...(io.sleep ? { sleep: io.sleep } : {}) })) return true;
    io.logError('ERROR: llama-server does not answer at ' + base + '. Run it by hand to see why: start-all, or the command in ' + path.join(io.localDir, launch.LAUNCH_FILE) + '.');
    return false;
}

module.exports = { ASIDE, underLocal, serverTools, serverProgram, placeModel, earlierEntry, startServer, restoreEarlier, launchedServer, settled, serverAnswers };
