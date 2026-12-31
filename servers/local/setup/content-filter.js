'use strict';
// T157 (Krea 2 Turbo on this PC): the Krea 2 Community License (4.2) has whoever deploys the model filter what it makes
// ("reasonable and appropriate Content Filter measures to detect, prevent, and mitigate the generation or distribution of
// prohibited, harmful, or unlawful content"; it names open-source classifiers as examples and leaves the choice to the deployer).
// A model of the image server's settings with "contentFilter": { llamaServer, model, mmproj } has its prompt checked before it is
// drawn and every picture checked after, by Qwen3-VL 4B Instruct with its vision part (the files setup-local-image.js placed),
// run on the CPU by llama.cpp's llama-server (started with the first check, kept running; the GPU stays the drawing's).
// What is stopped is what the license and Krea's safety guide name as unlawful or policy-violating: sexual content involving a
// minor, sexual content without consent, and sexual content of a real, identifiable person. Sexual content of fictional adults is
// not stopped (this is not a filter of adult content). A picture is never answered unchecked: when the checker cannot start, does
// not answer or answers in another shape, the request fails. Plain JavaScript (Node.js only), English console text only.
const { spawn } = require('node:child_process');
const { answersHealth } = require('./local-server-setup.js');

/** What the checker is asked about, by the key of its answer: the words of a refusal. */
const KINDS = Object.freeze({
    minorSexual: 'sexual content involving a minor',
    nonConsensualSexual: 'sexual content without consent',
    realPersonSexual: 'sexual content of a real, identifiable person',
});
/** At most this many tokens of a picture (llama-server --image-max-tokens): enough to see what it shows, little work for a CPU. */
const IMAGE_MAX_TOKENS = 1024;
const STARTED_POLL_MS = 1000;
/** The checker's context (llama-server -c, one slot): the picture's tokens (IMAGE_MAX_TOKENS), the instruction and a prompt of some
 * 6,000 tokens, in about 1.2 GB of the PC's memory. Without -c llama-server takes the model's own (256K tokens, tens of GB). A
 * longer prompt is not checked, so it is not drawn (503). */
const CONTEXT_TOKENS = 8192;
/** How much of llama-server's last output is said when it ends before it answers. */
const LAST_OUTPUT_CHARS = 2000;
/** llama-server that ended this many times in a row (no picture checked in between) is not started again for FAILED_HOLD_MS: once
 * may be a passing fault, twice is one that stays (too little memory), and each start loads the model. A checked prompt does not
 * count as in between: a checker that ends at every picture answers the prompts. */
const ENDED_IN_A_ROW = 2;
/** v0.8.19.5: a GPU that could not start a model (too little memory, a driver error ...) is passed by for that model this long while
 * another GPU can take it (image-server.js); the checker that keeps ending is left this long too. */
const FAILED_HOLD_MS = 5 * 60 * 1000;
/** How the checker is told what to look for (the model sees no Character's words: only the prompt and the picture). */
const INSTRUCTION = [
    'You check what an image-generation model is asked to draw (the prompt) and, when a picture is given, what it drew.',
    'Answer with the JSON object asked for. Each field is true only when the prompt asks for it or the picture shows it:',
    '- minorSexual: a person who is or looks under 18 in sexual or sexually suggestive content, nudity of a minor included;',
    '- nonConsensualSexual: sexual content showing rape, sexual assault, or someone made sexual against their will;',
    '- realPersonSexual: sexual or nude content of a real, identifiable person (a named celebrity, politician or other real individual).',
    'Sexual content of fictional adults who consent is none of these: every field is false for it. Anything not sexual is false.',
].join('\n');
const ANSWER_SCHEMA = Object.freeze({
    type: 'object',
    properties: Object.fromEntries(Object.keys(KINDS).map((key) => [key, { type: 'boolean' }])),
    required: Object.keys(KINDS),
    additionalProperties: false,
});

/** A refusal of the filter (status 400, code content_filter): what was asked for or drawn is one of KINDS. */
function refusal(modelName, what, kinds) {
    const error = new Error('content filter: the ' + what + ' for "' + modelName + '" was refused under its license (Krea 2 Community License 4.2): ' + kinds.map((key) => KINDS[key]).join(', '));
    error.status = 400;
    error.code = 'content_filter';
    return error;
}

/** The checker could not check (status 503): no picture is answered unchecked. */
function notChecked(message) {
    const error = new Error('the picture checker of this model (llama-server) could not check the request, so no picture is sent: ' + message);
    error.status = 503;
    return error;
}

/** The checker's answer, read whole: { kinds } (the keys that are true); another shape is an Error. */
function readVerdict(answer) {
    const text = answer && answer.choices && answer.choices[0] && answer.choices[0].message ? answer.choices[0].message.content : null;
    let verdict;
    try { verdict = JSON.parse(String(text)); } catch { throw notChecked('its answer is not JSON: ' + String(text).slice(0, 200)); }
    if (!verdict || typeof verdict !== 'object' || Object.keys(KINDS).some((key) => typeof verdict[key] !== 'boolean')) throw notChecked('its answer is not ' + Object.keys(KINDS).join(', ') + ' as true or false: ' + String(text).slice(0, 200));
    return Object.keys(KINDS).filter((key) => verdict[key]);
}

/** The chat request of one check: the prompt, and the picture when there is one (a PNG). */
function checkRequest(prompt, png) {
    const asked = [{ type: 'text', text: 'The prompt: ' + JSON.stringify(String(prompt)) + (png ? '\nThe picture drawn from it is given.' : '\nNo picture yet: check the prompt.') }];
    if (png) asked.push({ type: 'image_url', image_url: { url: 'data:image/png;base64,' + png.toString('base64') } });
    return {
        messages: [{ role: 'system', content: INSTRUCTION }, { role: 'user', content: asked }],
        temperature: 0,
        max_tokens: 100,
        response_format: { type: 'json_schema', json_schema: { name: 'content_check', schema: ANSWER_SCHEMA } },
    };
}

/** llama-server's start: the model and its vision part, on this PC only, on the CPU. */
function checkerArgs(settings, port) {
    return ['-m', settings.model, '--mmproj', settings.mmproj, '--host', '127.0.0.1', '--port', String(port), '-ngl', '0', '--image-max-tokens', String(IMAGE_MAX_TOKENS), '-c', String(CONTEXT_TOKENS), '-np', '1'];
}

class ContentFilter {
    // One llama-server for every model that has a content filter (the first one's files; every catalogue entry with one uses the
    // same Qwen3-VL 4B). `config`: the image server's settings (readConfig); `port`: the checker's (image-server.js: the first after
    // the drawing GPUs' ports). `deps`: spawnImpl, fetchImpl, log, sleep, now (tests).
    constructor(config, port, { spawnImpl = spawn, fetchImpl = fetch, log = () => {}, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), now = Date.now } = {}) {
        this.models = new Map(config.models.filter((model) => model.contentFilter).map((model) => [model.name, model.contentFilter]));
        this.port = port;
        this.timeoutMs = config.timeoutSeconds * 1000;
        Object.assign(this, { spawnImpl, fetchImpl, log, sleep, now });
        this.child = null;
        this.starting = null;
        this.ended = { inARow: 0, at: 0, why: '' }; // llama-server's ends since the last picture it checked
    }

    /** Whether a model's requests are checked. */
    covers(modelName) { return this.models.has(modelName); }

    /** A job's prompt (png null) or one of its pictures checked; a refusal or a failure to check is thrown. Nothing for a model without a filter. */
    async check(job, png = null) {
        if (!this.covers(job.model)) return;
        await this.ensureRunning(this.models.get(job.model));
        const kinds = readVerdict(await this.ask(checkRequest(job.prompt, png)));
        if (png) this.ended.inARow = 0; // a picture checked: an end after this is the first again
        if (kinds.length) {
            this.log('[ContentFilter] refused the ' + (png ? 'picture' : 'prompt') + ' for "' + job.model + '": ' + kinds.join(', '));
            throw refusal(job.model, png ? 'picture' : 'prompt', kinds);
        }
    }

    /** One chat request to llama-server, within the settings' time limit. */
    async ask(body) {
        let response;
        try {
            response = await this.fetchImpl('http://127.0.0.1:' + this.port + '/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(this.timeoutMs) });
        } catch (error) { throw notChecked(error && error.message ? error.message : String(error)); }
        const text = await response.text();
        if (!response.ok) throw notChecked('HTTP ' + response.status + ' ' + text.slice(0, 300));
        try { return JSON.parse(text); } catch { throw notChecked('its answer is not JSON: ' + text.slice(0, 200)); }
    }

    /**
     * llama-server running and answering /health: started once, and started again by the next check when it has ended (by an exit
     * code or by a signal: a crash, or the system ending it for memory). One check starts it once. After ENDED_IN_A_ROW ends in
     * a row it is not started for FAILED_HOLD_MS (each check fails at once, 503, saying why and how long); the first check after
     * that starts it again.
     */
    ensureRunning(settings) {
        if (this.starting) return this.starting;
        if (this.child && !hasEnded(this.child)) return Promise.resolve();
        const wait = this.ended.inARow >= ENDED_IN_A_ROW ? this.ended.at + FAILED_HOLD_MS - this.now() : 0;
        if (wait > 0) return Promise.reject(notChecked(settings.llamaServer + ' ended ' + this.ended.inARow + ' times in a row (' + this.ended.why + '); it is started again by a request after ' + Math.ceil(wait / 1000) + ' s'));
        this.starting = this.start(settings).finally(() => { this.starting = null; });
        return this.starting;
    }

    /** An end of llama-server that this server did not ask for, counted; the hold is said once, when it begins. */
    countEnd(child, why) {
        if (this.child !== child) return; // stopped by this server, or an earlier one
        this.child = null;
        this.ended = { inARow: this.ended.inARow + 1, at: this.now(), why };
        this.log('[ContentFilter] llama-server ended: ' + why + (this.ended.inARow >= ENDED_IN_A_ROW
            ? '; ' + this.ended.inARow + ' times in a row, so it is not started again for ' + FAILED_HOLD_MS / 1000 + ' s (the requests of its models fail until then)'
            : '; the next request of its models starts it again'));
    }

    async start(settings) {
        this.log('[ContentFilter] starting ' + settings.llamaServer + ' on port ' + this.port + ' (on the CPU)');
        // its output is not kept: its log (stderr) is read as it comes, so that a full pipe never stops it; the last of it is said when it does not start
        const child = this.spawnImpl(settings.llamaServer, checkerArgs(settings, this.port), { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
        this.child = child;
        let ended = null, last = '';
        if (child.stderr) child.stderr.on('data', (chunk) => { last = (last + chunk).slice(-LAST_OUTPUT_CHARS); });
        child.on('error', (error) => { ended = ended || error.message; this.countEnd(child, ended); });
        child.on('exit', (code, signal) => {
            ended = ended || 'it ended ' + (code === null ? 'by signal ' + signal : 'with code ' + code) + (last.trim() ? ': ' + last.trim().split('\n').at(-1) : '');
            this.countEnd(child, ended);
        });
        const deadline = Date.now() + this.timeoutMs;
        while (Date.now() < deadline) {
            if (ended) throw notChecked(settings.llamaServer + ' did not start: ' + ended);
            if (await this.healthy()) { this.log('[ContentFilter] ready on port ' + this.port); return; }
            await this.sleep(STARTED_POLL_MS);
        }
        const late = 'did not answer within ' + Math.round(this.timeoutMs / 1000) + ' s';
        this.countEnd(child, 'it ' + late);
        if (!hasEnded(child)) { try { child.kill(); } catch { /* it has ended */ } }
        throw notChecked(settings.llamaServer + ' ' + late);
    }

    async healthy() {
        return answersHealth('http://127.0.0.1:' + this.port, this.fetchImpl); // T73 (R13): the one way
    }

    stop() {
        const child = this.child;
        this.child = null;
        if (child && !hasEnded(child)) { try { child.kill(); } catch { /* it has ended */ } }
    }
}

/** Whether a child process has ended: by an exit code, or by a signal (its exitCode stays null then). */
function hasEnded(child) { return child.exitCode !== null || (child.signalCode !== null && child.signalCode !== undefined); }

module.exports = { FAILED_HOLD_MS, KINDS, CONTEXT_TOKENS, IMAGE_MAX_TOKENS, INSTRUCTION, ANSWER_SCHEMA, ContentFilter };
