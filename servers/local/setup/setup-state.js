'use strict';
/**
 * T305 (the box "Used from other PCs on the LAN" had to be checked again each time, and one could not tell the setups
 * that ended from those still to add): what the setup window keeps of its runs, in servers/local/setup-state.json beside
 * launch.json (kept by updates, as the servers' own settings are):
 *   options: the [Detailed settings] chosen at the last run (lan, installer): the window opens with them;
 *   results: each part's last run (ok, its time and its log), by the parts the window lists (llm, text, vision, sparse, judge,
 *            image, search): a part not usable now whose last run failed is shown as failed, with the kind of its failure and
 *            the line that said it (why, detail); a part whose run ended well keeps the choices it was set up with (choices:
 *            the window sets the usable parts up again with them when "Used from other PCs on the LAN" is changed).
 * Read with the one entry (stored-file.cjs, R10): a file that is there and cannot be read is an error, never "nothing kept".
 */
const fs = require('fs');
const path = require('path');
const storedFile = require('./stored-file.cjs');

const STATE_FILE = 'setup-state.json';
/** The parts the window lists, by the ids of the steps that set each up (ui-backend.js planSteps). */
const PART_OF_STEP = Object.freeze({ llm: 'llm', catalog: 'llm', embedding: 'text', vlEmbedding: 'vision', sparse: 'sparse', decision: 'judge', image: 'image', search: 'search' });
const PARTS = Object.freeze(['llm', 'text', 'vision', 'sparse', 'judge', 'image', 'search']);
/** The kinds of failure a failed part's run is kept with (ui-backend.js failureOf); the window says each in words. */
const WHY_KINDS = Object.freeze(['memory', 'disk', 'docker', 'port', 'refused', 'network', 'source' /* T329: another source's file is not Hugging Face's */, 'unknown']);

/** The keys of a run's choices that set each part up (the window's choices, ui-backend.js planSteps); the llama.cpp build is the speech AI's and the judge's. */
const CHOICES_OF_PART = Object.freeze({ llm: ['llm', 'catalog', 'llama'], text: ['embedding'], vision: ['vlEmbedding'], sparse: ['sparse'], judge: ['decision', 'llama'], image: ['image'], search: ['search'] });
/** A part's last run, as keepRun writes it: ended well with the choices that set it up, or failed with the kind of its failure and the line that said it. */
const ENDED_RUN = storedFile.storedShape({ ok: 'boolean', at: storedFile.storedTime, log: 'string', choices: { '*': {} } }); // choices: each key the window's choice of a part (an object; the run that uses them checks them)
const FAILED_RUN = storedFile.storedShape({ ok: 'boolean', at: storedFile.storedTime, log: 'string', why: storedFile.storedOneOf(...WHY_KINDS), detail: 'string', 'choices?': { '*': {} } }); // choices: those of the part's run before it that ended well (A77-01)
function RUN(value, where) {
    try { (value && value.ok === false ? FAILED_RUN : ENDED_RUN)(value); return null; } catch (error) { return `"${where}": ${error.message}`; }
}
/** The choices of a run that set `part` up (the keys of the part that the run had). */
function choicesOfPart(choices, part) {
    return Object.fromEntries(CHOICES_OF_PART[part].filter((key) => choices[key] && typeof choices[key] === 'object').map((key) => [key, choices[key]]));
}
/** The kept state, as keepRun writes it (every key written by every run; a part not of the window is not the stored shape). */
const STATE_PARTS = {
    options: { lan: 'boolean', installer: 'string' },
    results: { ...Object.fromEntries(PARTS.map((part) => [`${part}?`, RUN])), '*': (value, where) => `${where}: not a part of the window` },
};
const stateShape = storedFile.storedShape(STATE_PARTS);
/** The kept state of the local servers' folder; nothing kept yet: no option chosen, no run. */
function readSetupState(localDir) {
    return storedFile.storedJson(path.join(localDir, STATE_FILE), stateShape) ?? { options: { lan: false, installer: '' }, results: {} };
}
/**
 * A part's run as kept: ended well with the choices that set it up, or failed with the kind of its failure and the line that said
 * it, and the choices it was set up with before (`prior`: its kept run before this one; A77-01: a part that fails when set up again
 * with the LAN box is set up again at the next change too).
 */
function partRun(step, choices, part, when, prior) {
    if (step.ok) return { ok: true, ...when, choices: choicesOfPart(choices, part) };
    return { ok: false, ...when, why: step.why ?? 'unknown', detail: step.detail ?? '', ...(prior?.choices ? { choices: prior.choices } : {}) };
}
/**
 * The state after a run: its options, and each part's result of its steps (a part of several steps failed when one failed); the
 * parts it did not set up keep their last result.
 */
function stateAfterRun(state, choices, results, { at, log }) {
    const kept = { ...state.results };
    for (const step of results) {
        const part = PART_OF_STEP[step.id];
        if (!part) continue;
        const before = kept[part]?.at === at ? kept[part] : null; // a step of this run already kept for the part
        if (before && !before.ok) continue; // a part of several steps failed when one did (its first failure said)
        kept[part] = partRun(step, choices, part, { at, log: log ?? '' }, state.results[part]);
    }
    // a setup that has no such field (an image model's or the web search's [Install on this PC]: no installer) keeps the last one
    const options = { lan: typeof choices.lan === 'boolean' ? choices.lan : state.options.lan, installer: typeof choices.installer === 'string' ? choices.installer : state.options.installer };
    return { options, results: kept };
}
/** Writes the state after a run (read as it is now, then written whole: a temporary file, then renamed). */
function keepRun(localDir, choices, results, when) {
    const file = path.join(localDir, STATE_FILE);
    const next = stateAfterRun(readSetupState(localDir), choices, results, when);
    fs.mkdirSync(localDir, { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(next, null, 2) + '\n', 'utf8');
    storedFile.placeWrittenSync(file + '.tmp', file);
    return next;
}

module.exports = { STATE_FILE, PARTS, WHY_KINDS, CHOICES_OF_PART, PART_OF_STEP, readSetupState, stateAfterRun, keepRun };
