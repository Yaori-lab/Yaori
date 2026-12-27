'use strict';
// T307 (a setup of 0.9.71.1 said "An older Ollama may not know this model" after every failed download: a connection to the
// download server that timed out, and a gated model on Hugging Face): the one place that runs `ollama pull` / `ollama create` for the
// setups and says why it failed. Its messages are shown as they come and their end is kept; from that end the failure is one of:
//   gated    Hugging Face asks for sign-in and the maker's approval (Ollama refuses the sign-in of hf.co: Ollama issue 15661)
//   network  the connection to the download server broke or timed out: the pull is run again by itself (Ollama continues the
//            download it keeps), up to PULL_TRIES times
//   newer    Ollama does not know the model or its file: a newer Ollama is needed
//   other    none of these: the messages above say it
// Plain JavaScript, English text only.
const { runShownTail, delay } = require('./local-server-setup.js');

/**
 * How many times a pull that failed on the network is run: Ollama already tries each part again before it gives up ("max retries
 * exceeded"), so a failure is a break of minutes; two more runs, a minute apart, carry a short break, and a longer one is the user's
 * to run again (the download continues then too).
 */
const PULL_TRIES = 3;
const PULL_WAIT_MS = 60000;

const KINDS = Object.freeze([
    // the answers of a sign-in asked for, never a bare number (a progress line prints sizes such as "401 MB" or "412 KB/s")
    ['gated', /does not match original host|\b40[13] (?:unauthorized|forbidden)\b|status(?: code)?:? 40[13]\b|\bgated\b/iu],
    ['network', /dial tcp|i\/o timeout|tls handshake|connection (?:reset|refused|attempt failed)|max retries exceeded|unexpected eof|no such host|context deadline exceeded|timed out|network is unreachable|connectex/iu],
    ['newer', /file does not exist|newer version|unknown model architecture|unsupported model|not supported by this version/iu],
]);

/** The kind of a failed pull from the end of its messages: "gated", "network", "newer" or "other". */
function failureKind(text) {
    const found = KINDS.find(([, pattern]) => pattern.test(String(text || '')));
    return found ? found[0] : 'other';
}

/** What the log says after a failed download of `tag`, by its kind (`updateHint`: the command that updates Ollama on this OS). */
function failureLines(tag, kind, updateHint) {
    const first = 'ERROR: Downloading ' + tag + ' failed. See the messages above.';
    if (kind === 'gated') return [first, 'Hugging Face keeps this model gated (its maker asks for sign-in and approval), which Ollama cannot download. Choose another model.'];
    if (kind === 'network') return [first, 'The connection to the download server broke (' + PULL_TRIES + ' tries). Check the network and run this again: Ollama continues the download where it stopped.'];
    if (kind === 'newer') return [first, 'This Ollama does not know the model: update Ollama (' + updateHint + ') and run this again.'];
    return [first];
}

/**
 * What runs the program for pullShown: `deps.runShownTail`, else a given `deps.runShown` (the setups' other programs run there too;
 * it keeps no messages, so its failures are "other"), else runShownTail.
 */
function pullRunner(deps = {}) {
    if (deps.runShownTail) return deps.runShownTail;
    if (deps.runShown) return async (command, args, options) => ({ ...deps.runShown(command, args, options), tail: '' });
    return runShownTail;
}

/**
 * Runs `ollama <args>` (pull or create) with its messages shown; a pull that failed on the network is run again. Resolves to
 * { ok, kind } (kind: null when it worked).
 */
async function pullShown(ollama, args, { env, log, run = runShownTail, sleep = delay } = {}) {
    const tries = args[0] === 'pull' ? PULL_TRIES : 1;
    let kind = 'other';
    for (let attempt = 1; attempt <= tries; attempt++) {
        const result = await run(ollama, args, { env });
        if (result.ok) return { ok: true, kind: null };
        kind = failureKind(result.tail);
        if (kind !== 'network' || attempt === tries) break;
        log('The connection broke; trying again in ' + Math.round(PULL_WAIT_MS / 1000) + ' s (try ' + (attempt + 1) + ' of ' + tries + ', the download continues) ...');
        await sleep(PULL_WAIT_MS);
    }
    return { ok: false, kind };
}

module.exports = { PULL_TRIES, PULL_WAIT_MS, failureKind, failureLines, pullRunner, pullShown };
