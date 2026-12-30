'use strict';
// v0.8.19.161 (the local LLM candidates of each language, up to three installed at once): installs one
// model of the candidate list (llm-catalog.js) with Ollama, with the Ollama settings of setup-local-llm.js (its PROFILE, given to
// setup-qwen-embedding.js main; T73: a shipped model is not installed here: on one GPU it runs on llama-server, speech-llm-server.js): Ollama installed when it is missing, the context length kept, the model pulled (hf.co/<repo>:<file>
// or a library name), POST {URL}/v1/chat/completions checked as a Character sends it, --lan and --keep-loaded as there.
// The window runs it once per model chosen. It changes nothing of Yaori: the Yaori screen that ran it adds the model to
// IC-Source's AI models with this PC's URL (Akane Chat's /api/admin/local-remote finds the candidates Ollama has).
// Its arguments (ui-backend.js): <candidate id> [--lan] [--keep-loaded] [--installer <file>] --yes
// v0.8.19.162: a candidate in several files is installed too: its parts are downloaded from Hugging Face
// into servers/local/llm-files/<id>/ (each checked by its size and SHA-256), joined into one GGUF (llama.cpp's llama-gguf-split
// --merge for a split GGUF, end to end for .partXofY), given to Ollama with `ollama create akanechat/<id>` and then removed
// (Ollama keeps its own copy). Before anything is downloaded the disk must have twice the model and 2 GB free.
// Plain JavaScript, English console text only.
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { downloadFile, formatBytes, progressLogger } = require('./downloads.js');
const { consoleLines, programTools, runShown } = require('./local-server-setup.js');
const llamaCpp = require('./llama-cpp-release.js');
const qwen = require('./setup-qwen-embedding.js');
const llm = require('./setup-local-llm.js');
const catalog = require('./llm-catalog.js');

const LOCAL_DIR = path.resolve(__dirname, '..');
const { HF, sourceUrl } = require('./model-catalog.js'); // R13: Hugging Face's address and the path of a file there, one place
const SPARE_BYTES = 2 * 1024 ** 3;
const gb = (value) => String(value) + ' GB';

/** The screen steps after a check: the Yaori screen that ran it has added the model already. */
function screenSteps(model, base) {
    return [
        'In Yaori, the screen that ran this setup adds "' + model.label + '" to the AI models with the server URL ' + base + '/v1.',
        'Run from the command line, add it there: [API keys / local LLM settings] > Local LLM > this PC\'s part > the server PC "127.0.0.1" > [Check connection]',
        '(it finds every model of the candidate list that Ollama has).',
    ];
}

/** The profile of one candidate (its tag as resolved; v0.8.19.162: `modelfile`, a joined file given with ollama create), for setup-qwen-embedding.js main. */
function profileFor(entry, tag, modelfile) { // A736-02: `counted`, the tag the disk check counts its downloads by (the tag pulled may name the file)
    const model = Object.freeze({ tag, counted: catalog.installTag(entry), label: entry.name + ' (local)', download: gb(entry.sizeGB), memory: 'about ' + Math.ceil(catalog.needMiB(entry) / 1024) + ' GB of GPU memory with the context' });
    return Object.freeze({
        ...llm.PROFILE,
        what: entry.name,
        title: 'local LLM setup of a candidate (Ollama, ' + entry.name + ')',
        models: Object.freeze({ [entry.id]: model }),
        sizes: [entry.id],
        defaultSize: entry.id,
        sizeOf: (arg) => String(arg).toLowerCase(),
        screenSteps,
        ...createArgs(modelfile),
    });
}

/** v0.8.19.162: a joined file is given to Ollama with `ollama create <name> -f <Modelfile>` (else the profile pulls). */
function createArgs(modelfile) { return modelfile ? { pullArgs: (model) => ['create', model.tag, '-f', modelfile] } : {}; }
/** v0.8.19.162: where a candidate's parts and joined file are kept while it is installed. */
function filesDir(entry, localDir = LOCAL_DIR) { return path.join(localDir, 'llm-files', entry.id); }
/** v0.8.19.162: the bytes free on the disk of `dir` (null when the system does not say). */
function freeBytes(dir, fsImpl = fs) { try { const stat = fsImpl.statfsSync(dir); return stat.bavail * stat.bsize; } catch { return null; } }
/** v0.8.19.162: whether the disk takes the parts and the joined file (twice the model, and SPARE_BYTES); an Error says what it lacks. */
function checkDisk(dir, total, free) {
    const need = total * 2 + SPARE_BYTES;
    if (free !== null && free < need) throw new Error('the disk of ' + dir + ' has ' + formatBytes(free) + ' free; ' + formatBytes(need) + ' are needed (the parts and the joined file, twice the model).');
}
/** v0.8.19.162: each part downloaded (one already whole is kept), checked by its size and SHA-256; the files on disk, in order. */
async function downloadParts(entry, files, dir, deps, log) {
    const done = [];
    for (const file of files) {
        const dest = path.join(dir, path.basename(file.path));
        const fsImpl = deps.fsImpl || fs;
        if (fsImpl.existsSync(dest) && fsImpl.statSync(dest).size === file.size) { done.push(dest); continue; }
        log('Downloading ' + file.path + ' (' + formatBytes(file.size) + ') ...');
        const url = sourceUrl(HF, entry.install.repo, file.path);
        await (deps.download || downloadFile)(url, dest, { fetchImpl: deps.fetch || fetch, expectedSize: file.size, sha256: file.sha256, fsImpl, onProgress: progressLogger(log, { name: path.basename(file.path), every: 0.05 }) });
        done.push(dest);
    }
    return done;
}
/** v0.8.19.162: .partXofY files are one file cut in pieces: written end to end. */
async function concatParts(parts, out, fsImpl = fs) {
    const temp = out + '.part';
    fsImpl.rmSync(temp, { force: true });
    for (const part of parts) await pipeline(fsImpl.createReadStream(part), fsImpl.createWriteStream(temp, { flags: 'a' }));
    fsImpl.renameSync(temp, out);
}
/** v0.8.19.162: the parts of a split GGUF joined by llama.cpp's llama-gguf-split (its latest release, downloaded once). */
async function mergeGguf(parts, out, deps, log) {
    const tools = programTools(); // T73 (R13): the one way
    const tool = await (deps.installGgufSplit || llamaCpp.installLlamaCppProgram)({ dir: path.join(deps.localDir || LOCAL_DIR, 'llama-cpp'), run: deps.run || tools.run, which: tools.which, log, fetchImpl: deps.fetch || fetch });
    log('Joining ' + parts.length + ' parts with ' + tool.program + ' ...');
    if (!(deps.runShown || runShown)(tool.program, ['--merge', parts[0], out], {}).ok) throw new Error('llama-gguf-split could not join the parts (see the messages above).');
}
/**
 * v0.8.19.162: a candidate in several files made one GGUF and a Modelfile for `ollama create`: { modelfile, joined }, or { tag } when
 * Hugging Face has it in one file after all (Ollama pulls it). A joined file already made by an earlier run is used again.
 */
async function prepareSplit(entry, deps, log) {
    const fsImpl = deps.fsImpl || fs;
    const plan = await (deps.splitFiles || catalog.splitFiles)(entry, { fetchImpl: deps.fetch || fetch });
    if (plan.kind === 'single') return { tag: 'hf.co/' + entry.install.repo + ':' + entry.install.quant };
    const dir = filesDir(entry, deps.localDir);
    fsImpl.mkdirSync(dir, { recursive: true });
    const joined = path.join(dir, entry.id + '.gguf');
    const modelfile = path.join(dir, 'Modelfile');
    if (!fsImpl.existsSync(joined)) {
        const total = plan.files.reduce((sum, file) => sum + (file.size || 0), 0);
        checkDisk(dir, total, (deps.freeBytes || freeBytes)(dir, fsImpl));
        log(entry.name + ' is in ' + plan.files.length + ' parts (' + formatBytes(total) + '): they are downloaded, joined into one file and given to Ollama.');
        const parts = await downloadParts(entry, plan.files, dir, deps, log);
        if (plan.kind === 'parts') await concatParts(parts, joined, fsImpl); else await mergeGguf(parts, joined, deps, log);
        for (const part of parts) fsImpl.rmSync(part, { force: true });
    }
    fsImpl.writeFileSync(modelfile, 'FROM ' + JSON.stringify(joined) + '\n');
    return { modelfile, joined };
}

/** The candidate named on the command line (the first argument that is not an option or an option's value), or null. */
function candidateOf(argv) {
    const valued = new Set(['--installer', '/installer']);
    for (let index = 0; index < argv.length; index++) {
        if (valued.has(argv[index])) { index++; continue; }
        if (!/^[-/]/u.test(argv[index])) return String(argv[index]).toLowerCase();
    }
    return null;
}

async function main(argv, deps = {}) {
    const { log, logError } = consoleLines(deps);
    const list = deps.models || catalog.models();
    const id = candidateOf(argv);
    const entry = id ? catalog.entryOf(id, list) : null;
    if (!entry) {
        logError('ERROR: ' + (id ? id + ' is not a candidate of the list.' : 'No candidate to install was named.'));
        return 2;
    }
    if (!catalog.installable(entry)) { logError('ERROR: Ollama cannot install ' + entry.name + ' from this PC (' + entry.install.reason + '). Its page: ' + catalog.ollamaPageOf(entry)); return 1; }
    return installCandidate(entry, argv, deps, { log, logError }); // v0.8.19.162: a joined one too
}
/** v0.8.19.162: what Ollama is given: a file to pull (its tag), or a joined file and its Modelfile (a candidate in several files). */
async function readyOf(entry, deps, log) {
    if (entry.install.split) return prepareSplit(entry, deps, log);
    return { tag: await (deps.resolveTag || catalog.resolveTag)(entry, { fetchImpl: deps.fetch || fetch, log }) };
}
/** One candidate installed (setup-qwen-embedding.js main with its profile); v0.8.19.162: a joined file removed once Ollama keeps its own copy. */
async function installCandidate(entry, argv, deps, { log, logError }) {
    let ready;
    try { ready = await readyOf(entry, deps, log); }
    catch (error) { logError('ERROR: ' + error.message + ' Its page: ' + catalog.ollamaPageOf(entry)); return 1; }
    const code = await qwen.main(argv, deps, profileFor(entry, ready.tag || catalog.installTag(entry), ready.modelfile || null));
    if (code === 0 && ready.joined) removeJoined(ready, deps.fsImpl || fs, log);
    return code;
}
/** v0.8.19.162: the joined file and its Modelfile removed once Ollama has the model (its folder too when empty). */
function removeJoined(ready, fsImpl, log) {
    for (const file of [ready.joined, ready.modelfile]) fsImpl.rmSync(file, { force: true });
    try { fsImpl.rmdirSync(path.dirname(ready.joined)); } catch { /* not empty: left */ }
    log('Removed ' + ready.joined + ' (Ollama has the model).');
}

module.exports = { readyOf, LOCAL_DIR, SPARE_BYTES, filesDir, freeBytes, checkDisk, downloadParts, concatParts, mergeGguf, prepareSplit, removeJoined, profileFor, candidateOf, screenSteps, main };

if (require.main === module) {
    main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => {
        console.error('ERROR: ' + (error && error.message ? error.message : String(error)));
        process.exitCode = 1;
    });
}
