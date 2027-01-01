'use strict';
// T307 (a setup of 0.9.71.1 said "An older Ollama may not know this model" after every failed download: a connection to the
// download server that timed out, and a gated model on Hugging Face): the one place that runs `ollama pull` / `ollama create` for the
// setups and says why it failed. Its messages are shown as they come and their end is kept; from that end the failure is one of:
//   gated    Ollama refused the sign-in Hugging Face asked for ("realm host ... does not match original host"; Ollama issue 15661):
//            Hugging Face asks for it only for a gated model (a gated one is refused before, from Hugging Face's own answer:
//            llm-catalog.js refuseGated)
//   refused  a server answered 401 or 403: the download server or the storage behind it, or a proxy or the Ollama on this device;
//            the messages do not tell which, so no model and no update is named
//   missing  the download server has no such model or file ("file does not exist"): removed, renamed, or a wrong name
//   network  the connection broke or timed out: a pull is run again by itself (the download continues), up to PULL_TRIES times
//            (Yaori's download of a file, DOWNLOAD_TRIES); a create (from files on this device) is not
// A setup's pull goes through Yaori's downloads (ollama-blobs.js: Ollama itself dials only the first address of the server of a
// model's files, which fails where IPv6 does not reach it); a model whose same GGUF is on Hugging Face (Qwen3-Embedding) is made
// from that one when its own server does not give its files.
//   newer    Ollama says itself that it is too old for the model: a newer Ollama is needed
//   other    none of these: the cause is not known, the messages above are the user's to read
// (v0.9.72.2's audit A722-01: a bare 401/403 was told as gated, and "file does not exist" as an old Ollama.)
// Plain JavaScript, English text only.
const fs = require('node:fs');
const path = require('node:path');
const { runShownTail, delay } = require('./local-server-setup.js');
const ollamaBlobs = require('./ollama-blobs.js'); // T307: a model's files taken by Yaori
const storedFile = require('./stored-file.cjs');

/**
 * The record of the Ollama models Yaori put there (servers/local/ollama-pulled.json: { version: 1, tags: [...] }): a pull or a
 * create of a setup that ended well adds its tag; the window's list of what is on this PC (installed.js) tells by it a model
 * Yaori put there from one that was there before (another program's, or the user's own: asked twice before it is removed), and a
 * removal takes the tag out. There was no record before it: a model pulled earlier has none.
 */
const PULLED_FILE = 'ollama-pulled.json';
const pulledShape = storedFile.storedShape({ version: storedFile.storedOneOf(1), tags: ['string'] });
/** The tags Yaori put into Ollama (none when nothing was recorded yet). */
function pulledTags(localDir) {
    const kept = storedFile.storedJson(path.join(localDir, PULLED_FILE), pulledShape);
    return kept ? kept.tags : [];
}
/** The record written whole (a temporary file, then renamed) with `change` applied to its tags (`current`: as read already; R16). */
function changePulled(localDir, change, current = null) {
    const file = path.join(localDir, PULLED_FILE);
    const tags = [...new Set(change(current || pulledTags(localDir)))].sort();
    fs.mkdirSync(localDir, { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify({ version: 1, tags }, null, 2) + '\n', 'utf8');
    storedFile.placeWrittenSync(file + '.tmp', file);
}
function keepPulled(localDir, tag) { changePulled(localDir, (tags) => [...tags, String(tag)]); }
function forgetPulled(localDir, tag, current = null) { const gone = [].concat(tag); changePulled(localDir, (tags) => tags.filter((item) => !gone.includes(item)), current); } // T311: one tag or several, in one write

/**
 * How many times a pull that failed on the network is run: Ollama already tries each part again before it gives up ("max retries
 * exceeded"), so a failure is a break of minutes; two more runs, a minute apart, carry a short break, and a longer one is the user's
 * to run again (the download continues then too).
 */
const PULL_TRIES = 3;
const PULL_WAIT_MS = 60000;
/** T307: how many times Yaori's download of a model's file is run (each continues the bytes on disk), a minute apart. */
const DOWNLOAD_TRIES = 3;

const KINDS = Object.freeze([
    ['gated', /does not match original host/iu],
    // an answer of 401/403, never a bare number (a progress line prints sizes such as "401 MB" or "412 KB/s")
    // T307: and Yaori's downloads (downloads.js): curl's "returned error: 403", a proxy's "CONNECT tunnel failed, response 403", fetch's "HTTP 403"
    ['refused', /\b40[13] (?:unauthorized|forbidden)\b|\b40[13]: \{|status(?: code)?:? 40[13]\b|returned error: 40[13]\b|response 40[13]\b|: HTTP 40[13]\b/iu],
    ['newer', /newer version of ollama|requires a newer version/iu],
    ['missing', /file does not exist|manifest unknown|returned error: 404\b|: HTTP 404\b/iu],
    ['network', /dial tcp|i\/o timeout|tls handshake|connection (?:reset|refused|attempt failed)|max retries exceeded|unexpected eof|no such host|context deadline exceeded|timed out|network is unreachable|connectex|could not resolve host|failed to connect|ETIMEDOUT|ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|no data for \d+ s/iu],
]);

/** The kind of a failed pull or create from the end of its messages: one of the kinds above, or "other". */
function failureKind(text) {
    const found = KINDS.find(([, pattern]) => pattern.test(String(text || '')));
    return found ? found[0] : 'other';
}

/** The line after the first, by kind: (pull: whether it was a pull, updateHint) => the line. */
const ADVICE = Object.freeze({
    gated: () => 'Hugging Face asked for a sign-in, which Ollama does not give it: the maker keeps this model gated. Choose another model.',
    refused: (pull) => (pull ? 'A server refused access (401/403): the download server, or a proxy or the Ollama on this device. The messages do not tell which. Check a proxy or firewall, and run this again.' : 'Ollama on this device, or a proxy before it, refused access (401/403). Check a proxy or firewall, and run this again.'),
    missing: (pull) => (pull ? 'The download server does not have this model or file (removed, renamed, or not this name). Run this again later; when it keeps failing, choose another model.' : 'Ollama did not find a file it was given. Run this again.'),
    network: (pull) => (pull ? 'The connection to the download server broke. Check the network and run this again: the download continues where it stopped.' : 'The connection to Ollama on this device broke. Run this again.'),
    newer: (pull, updateHint) => 'This Ollama says it is too old for the model: update Ollama (' + updateHint + ') and run this again.',
    other: () => 'The cause is not known: the messages above say what failed.',
});

/**
 * What the log says after a failed `ollama pull` or `ollama create` of `tag`: the second argument is pullShown's answer ({ kind, tries,
 * action }), `updateHint` the command that updates Ollama on this OS.
 */
function failureLines(tag, { kind, tries = 1, action = 'pull' } = {}, updateHint = '') {
    const pull = action === 'pull';
    const first = 'ERROR: ' + (pull ? 'Downloading ' : 'Making ') + tag + ' failed' + (tries > 1 ? ' (' + tries + ' tries)' : '') + '. See the messages above.';
    return [first, (ADVICE[kind] || ADVICE.other)(pull, updateHint)];
}

/**
 * What runs the program for pullShown: `deps.runShownTail`, else a given `deps.runShown` (the setups' other programs run there too;
 * it keeps no messages, so its failures are "other"), else runShownTail.
 */
/**
 * T311: the folder of the record of a setup's pulls (pullShown's `pulledIn`): the folder it names (`deps.localDir`), else `localDir`
 * (servers/local); none when a run is given in place of Ollama's (`runShownTail`, `runShown`: nothing was put into Ollama) and no
 * folder is named.
 */
function recordFolder(deps, localDir) {
    if (deps.localDir) return deps.localDir;
    return deps.runShownTail || deps.runShown ? null : localDir;
}
function pullRunner(deps = {}) {
    if (deps.runShownTail) return deps.runShownTail;
    if (deps.runShown) return async (command, args, options) => ({ ...deps.runShown(command, args, options), tail: '' });
    return runShownTail;
}

/** Runs `ollama <args>` up to `tries` times while it fails on the network, a minute apart: { ok, kind, tries, action }. */
async function runTries(ollama, args, tries, { env, log, run, sleep }) {
    let kind = 'other';
    let attempt = 1;
    for (; attempt <= tries; attempt++) {
        const result = await run(ollama, args, { env });
        if (result.ok) return { ok: true, kind: null, tries: attempt, action: args[0] };
        kind = failureKind(result.tail);
        if (kind !== 'network' || attempt === tries) break;
        log('The connection broke; trying again in ' + Math.round(PULL_WAIT_MS / 1000) + ' s (try ' + (attempt + 1) + ' of ' + tries + ', the download continues) ...');
        await sleep(PULL_WAIT_MS);
    }
    return { ok: false, kind, tries: Math.min(attempt, tries), action: args[0] };
}

/**
 * T307: a pull through Yaori's downloads (ollama-blobs.js): nothing when Ollama has the model (T311: unless an update fetches it
 * again, UPDATE_ENV: the files of the manifest published now that Ollama lacks, then the pull); else the files of its manifest that
 * Ollama lacks downloaded by Yaori and handed to Ollama, then `ollama pull` (it finds them all: it reads the manifest only). A model
 * with `alternative` (the hf.co tag of the same GGUF: Qwen3-Embedding) is made from that one when its own server did not give its
 * files. When Yaori cannot read the manifest, Ollama downloads as before.
 */
async function pullThroughYaori(ollama, tag, alternative, how) {
    try { return await pullFromFiles(ollama, tag, alternative, how); }
    finally { try { require('node:fs').rmdirSync(how.workDir); } catch { /* not there, or another model's files left: kept */ } } // A736-02: the folder of the models' folders, once empty
}
/** T311: the Ollama models an update fetches again (their tags, space-separated; updates.js updatedRun sets it for the setups it runs). */
const UPDATE_ENV = 'YAORI_OLLAMA_UPDATE';
/** Whether `tag` is one an update fetches again (UPDATE_ENV in the setup's environment). */
function updatedNow(tag, env = {}) {
    return String(env[UPDATE_ENV] ?? process.env[UPDATE_ENV] ?? '').split(/\s+/u).includes(tag);
}
async function pullFromFiles(ollama, tag, alternative, how) {
    // A736-02: each model's files in a folder of its own (disk-space.js pullDirOf), so that the disk check knows whose an interrupted run's are
    const placing = { ...how, workDir: require('./disk-space.js').pullDirOf(how.workDir, how.key || tag), // `key`: the tag the disk check counts it by (a candidate's pulled tag may name its file)
        tries: DOWNLOAD_TRIES, wait: PULL_WAIT_MS };
    if (!updatedNow(tag, how.env) && await ollamaBlobs.ollamaHasModel(how.base, tag, how.fetchImpl)) { // T311: an update takes its manifest as published now
        how.log(tag + ' is in Ollama already: nothing is downloaded.');
        require('node:fs').rmSync(placing.workDir, { recursive: true, force: true }); // A736-02: what an earlier run left of it is not needed
        return { ok: true, kind: null, tries: 0, action: 'pull' };
    }
    let files;
    try { files = await ollamaBlobs.filesOf(tag, how.fetchImpl); }
    catch (error) {
        how.log('Note: ' + error.message + '; Ollama downloads it itself.');
        return runTries(ollama, ['pull', tag], PULL_TRIES, how);
    }
    // with another source, the first one is not waited for long (one try, one retry): it is the one that may not answer
    try { await ollamaBlobs.placeFiles(files, alternative ? { ...placing, tries: 1, retries: 1 } : placing); }
    catch (error) {
        how.log(error.message);
        if (!alternative || error.byOllama) return { ok: false, kind: failureKind(error.message), tries: error.tries || 1, action: 'pull' }; // Ollama would refuse the other one too
        return madeFromAlternative(tag, alternative, placing);
    }
    return runTries(ollama, ['pull', tag], PULL_TRIES, how);
}

/** T307: `tag` made in Ollama from the GGUF of `alternative` (its manifest's model file, downloaded by Yaori): { ok, kind, tries, action }. */
async function madeFromAlternative(tag, alternative, placing) {
    placing.log('Note: the server of ' + tag + ' did not give its files; taking the same file from ' + alternative + ' ...');
    let gguf;
    try {
        gguf = (await ollamaBlobs.filesOf(alternative, placing.fetchImpl)).find((file) => file.model);
        if (!gguf) throw new Error('the manifest of ' + alternative + ' has no model file');
        await ollamaBlobs.placeFiles([gguf], placing);
    } catch (error) {
        placing.log(error.message);
        return { ok: false, kind: failureKind(error.message), tries: error.tries || 1, action: 'pull' };
    }
    try { await ollamaBlobs.createFrom(placing.base, tag, alternative.split(/[/:]/u).slice(-2)[0] + '.gguf', gguf.digest, placing.fetchImpl); }
    catch (error) {
        placing.log(error.message);
        return { ok: false, kind: failureKind(error.message), tries: 1, action: 'create' }; // made from files on this device: not run again
    }
    return { ok: true, kind: null, tries: 1, action: 'pull' };
}

/**
 * Runs `ollama <args>` (pull or create) with its messages shown; a pull that failed on the network is run again. T307: with `blobs`
 * ({ fetchImpl, workDir, download }), a pull goes through Yaori's downloads (pullThroughYaori). Resolves to
 * { ok, kind, tries, action } (kind: null when it worked; tries: the runs made).
 */
async function pullShown(ollama, args, { env = {}, log, run = runShownTail, sleep = delay, blobs = null, alternative = null, pulledIn = null } = {}) {
    const result = await pulledOnce(ollama, args, { env, log, run, sleep }, blobs, alternative);
    if (result.ok && pulledIn) keepPulled(pulledIn, args[1]); // `pulledIn`: the folder of the record (servers/local)
    return result;
}
function pulledOnce(ollama, args, how, blobs, alternative) {
    if (args[0] !== 'pull') return runTries(ollama, args, 1, how);
    if (!blobs) return runTries(ollama, args, PULL_TRIES, how);
    return pullThroughYaori(ollama, args[1], alternative, { ...how, ...blobs, base: require('./setup-qwen-embedding.js').serverUrl(how.env) }); // R13: the one rule of OLLAMA_HOST (asked for when used)
}

module.exports = { UPDATE_ENV, PULLED_FILE, pulledTags, keepPulled, forgetPulled, recordFolder, PULL_TRIES, PULL_WAIT_MS, DOWNLOAD_TRIES, failureKind, failureLines, pullRunner, pullShown };
