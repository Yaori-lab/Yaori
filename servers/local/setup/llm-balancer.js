'use strict';
// v0.8.15.160 (with the same model on several GPUs, each request goes to a free GPU instead of a fixed one, balanced on the LLM's side as it should be; a GPU's load can be read, and the rounds of a search within one answer go to the same GPU as far as possible;
// medium unless said, high for the speech's calls only; OpenAI's own parameter is reused when there is one; an OpenAI-compatible load balancer, so that it serves other uses too): a load balancer for OpenAI-compatible servers (Ollama, llama.cpp, vLLM and the like),
// for example one server per GPU, all with the same model. Its clients see one OpenAI-compatible URL (this one); each
// request is passed, unchanged, to a server that can take it:
//   - each server takes `concurrency` requests at once (1 for an Ollama with OLLAMA_NUM_PARALLEL=1): the requests this
//     balancer has passed to it and that have not finished are its queue. When every server is full, a request waits here;
//   - the waiting requests are taken by their priority, OpenAI's own service_tier: "priority" high, "flex" low, anything
//     else (or nothing) medium; then in the order they came, from every client (one client's background work never holds
//     up another's urgent request);
//   - OpenAI's prompt_cache_key (requests with the same key go where their prompt is cached) keeps a client's requests on
//     the server it used last when that one can take them: the same start of the prompt is not read again. A request that
//     continues an answer (its messages end with a tool's result, the rounds of a search) waits for that server up to
//     SESSION_WAIT_MS before it goes to another, as a load balancer's session persistence;
//   - among the servers that can take a request: the GPU least busy now (nvidia-smi, every second, for the servers whose
//     GPU is given: what the GPU does that does not come through here, another model or another program counts), then the
//     server with the fewest requests, then the one idle longest;
//   - a server that does not answer GET /v1/models is left out until it answers again (checked every 2 seconds); a request
//     whose server fails before answering is passed to another one.
// Other requests (GET: the list of models and the like) go at once to a server that answers. With `apiKey` in its settings
// the balancer asks its clients for it (Authorization: Bearer); a server's own `apiKey` is sent to that server. The
// balancer's own state: GET /yaori-balancer/status. Plain JavaScript (Node.js only, nothing installed), English console
// text only. Settings (--config): { "listen": { "host", "port" }, "apiKey"?, "backends": [{ "url", "gpu"?, "concurrency"?, "apiKey"? }],
// "timeouts"?: { "queueMs"?, "responseMs"?, "idleMs"? }, "preempt"?: boolean }.
//
// v0.8.15.165 (SA164-01 / SA164-02 / SA164-03 of the static analysis of v0.8.15.164):
//   - every request has limits of its own, so that a server that takes a request and never answers, or every server
//     being down, does not keep a client's request (and the server's slot) for ever: a request waits in the queue up to
//     timeouts.queueMs (504 after that), a server has timeouts.responseMs to start its answer (504; the request is not
//     tried elsewhere, the server stays as the health check sees it), and while it streams its answer, timeouts.idleMs
//     without a byte ends the request (the client's connection is closed). Each limit is a positive integer of
//     milliseconds; left out, the defaults below. The limits are the balancer's own and do not replace the clients';
//   - a server's URL is checked when the settings are read (http: or https:, nothing else; https: is passed with
//     node:https), and a slot is given back whatever way the passing of a request ends, an exception at its start included;
//   - the checks start once the balancer listens, and when it cannot listen (the port is taken) it closes what it opened
//     and ends with exit code 1, so that what watches the process sees the failure instead of a process that lives on;
//   - with --log, the file is renamed to <file>.1 (the previous one replaced) when it reaches LOG_MAX_BYTES.
// v0.8.15.168 (when a high request comes, stop a medium or low one and pass the high): with "preempt": true,
//   a high request that finds no free slot stops one medium or low request that is running (low first, then medium;
//   among equals the one on the server the high request's session used last, then the one started last) and takes its
//   slot. The stopped request goes back to the front of its priority in the queue, with its body, and is passed again
//   later; its client sees nothing but the wait. A request whose answer has already begun cannot go back, so it is left
//   alone. A medium request is stopped at most PREEMPT_LIMIT.medium times, a low one PREEMPT_LIMIT.low times,
//   after which the high request waits for the next free slot like any other.
const storedFile = require('./stored-file.cjs'); // v0.8.20.14 (R10): the one entry for reading stored data
const balancerImages = require('./balancer-images.js'); // v0.8.19.205: the image entrance (/yaori-images)
const statusNotice = require('./status-notice.js'); // v0.8.19.209: what is said of a request while its answer has not begun
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const { execFile } = require('node:child_process');

const SESSION_WAIT_MS = 10000;
const KEY_TTL_MS = 60 * 60 * 1000;
const HEALTH_MS = 2000;
const GPU_POLL_MS = 1000;
/**
 * v0.8.19.203: at rest (nothing waits, nothing runs, and nothing came for REST_AFTER_MS) the GPUs' use is read every
 * GPU_REST_POLL_MS only. It was read every second for as long as the balancer ran (a program started each time), also through
 * the hours nobody asked anything. The first request after a rest has the use read at once.
 */
const REST_AFTER_MS = 10_000;
const GPU_REST_POLL_MS = 15_000;
const MAX_QUEUE = 256;
/** v0.8.16.6: requests that are not POST (the list of models and the like) are passed at most this many at a time (503 beyond). */
const MAX_PASSTHROUGH = 8;
/**
 * v0.8.16.6 (an outside review): only a request on one of these paths may be stopped for a high one and passed again later —
 * an inference has no effect the server keeps; a management request (/api/create, /api/pull, /api/delete, ...) might have
 * been carried out before its answer began and must not be sent twice.
 */
const REPLAYABLE_PATHS = new Set(['/v1/chat/completions', '/v1/completions', '/v1/embeddings', '/v1/responses', '/api/chat', '/api/generate', '/api/embed', '/api/embeddings']);
/** The defaults of the settings' "timeouts" (a local LLM may load its model and read a long prompt before the first byte). */
const DEFAULT_TIMEOUTS = Object.freeze({ queueMs: 10 * 60 * 1000, responseMs: 10 * 60 * 1000, idleMs: 5 * 60 * 1000 });
/** v0.8.19.209: no limit of the balancer's own (the longest a timer waits): a client that watches its request's states has its own. */
const NO_LIMIT_MS = 2147483647;
/** v0.8.19.209: a server that has not answered the health check for this long is gone: its watched requests are taken off it. */
const GONE_MS = 15000;
const LOG_MAX_BYTES = 250 * 1024 * 1024;
/** v0.8.15.168: how many times a running request of each priority may be stopped for a high one (medium 2, low 5). */
const PREEMPT_LIMIT = Object.freeze({ medium: 2, low: 5 });
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'host', 'content-length']);

const RANK = Object.freeze({ high: 0, medium: 1, low: 2 });
/** A request's priority: OpenAI's service_tier "priority" is high, "flex" low, anything else medium. */
function priorityOf(body) {
    const tier = body && typeof body.service_tier === 'string' ? body.service_tier : '';
    return tier === 'priority' ? 'high' : tier === 'flex' ? 'low' : 'medium';
}
/** Whether the request continues an answer: its last message is a tool's result (a round after a tool call). */
function continuesAnswer(body) {
    const messages = body && Array.isArray(body.messages) ? body.messages : [];
    const last = messages[messages.length - 1];
    return Boolean(last && last.role === 'tool');
}

/** v0.8.15.165 (SA164-02): a server's URL as the balancer can pass requests to it (http: or https:), or an Error naming what is wrong. */
function backendUrl(value) {
    if (typeof value !== 'string' || !value.trim()) throw new Error('a backend has no url');
    let url;
    try { url = new URL(value); } catch { throw new Error('the backend url ' + JSON.stringify(value) + ' is not a URL'); }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('the backend url ' + JSON.stringify(value) + ' must start with http:// or https://');
    return value.replace(/\/+$/u, '');
}
/** v0.8.15.165 (SA164-01): the settings' "timeouts" with the defaults filled in; a value that is there must be a positive integer. */
function timeoutsOf(given) {
    const out = { ...DEFAULT_TIMEOUTS };
    if (given === undefined || given === null) return out;
    if (typeof given !== 'object' || Array.isArray(given)) throw new Error('"timeouts" must be an object');
    for (const name of Object.keys(given)) {
        if (!(name in DEFAULT_TIMEOUTS)) throw new Error('"timeouts" has an unknown setting ' + JSON.stringify(name) + ' (queueMs, responseMs, idleMs)');
        if (!Number.isInteger(given[name]) || given[name] <= 0) throw new Error('"timeouts"."' + name + '" must be a positive integer of milliseconds');
        out[name] = given[name];
    }
    return out;
}

/** The balancer's state and its choice of a server (no I/O: the server and the tests use it). */
class Balancer {
    constructor(backends, { now = () => Date.now(), sessionWaitMs = SESSION_WAIT_MS, timeouts = null, preempt = false } = {}) {
        if (typeof preempt !== 'boolean') throw new Error('"preempt" must be true or false');
        this.backends = backends.map((item, index) => ({ index, url: backendUrl(item.url), gpu: item.gpu === undefined || item.gpu === null ? null : Number(item.gpu), meter: meterOf(item),
            concurrency: Math.max(1, Math.floor(Number(item.concurrency) || 1)), apiKey: typeof item.apiKey === 'string' && item.apiKey ? item.apiKey : null,
            healthy: true, busy: 0, idleSince: 0 }));
        this.queue = [];
        this.keys = new Map();
        this.gpuUtilization = new Map();
        this.now = now;
        this.sessionWaitMs = sessionWaitMs;
        this.timeouts = timeoutsOf(timeouts);
        this.preempt = preempt;
        /** v0.8.15.168: the requests being passed now, by the entry the queue held: { entry, backend, startedAt }. */
        this.active = new Map();
        this.preempted = 0;
        this.sequence = 0;
        this.pumping = false;
        this.pumpAgain = false;
        /** v0.8.19.205: the image servers behind this balancer (balancer-images.js ImageServers), or null. */
        this.images = null;
        /** v0.8.19.203: when a request last came or ended, and what is told when one comes after a rest (startChecks reads the GPUs). */
        this.lastWorkAt = 0;
        this.onWake = null;
    }
    /** v0.8.19.203: nothing waits, nothing runs, and nothing came or ended for REST_AFTER_MS. */
    resting() { return this.queue.length === 0 && this.active.size === 0 && this.now() - this.lastWorkAt >= REST_AFTER_MS; }
    /** A request came: the rest (if any) is over. */
    noteWork() {
        const rested = this.resting();
        this.lastWorkAt = this.now();
        if (rested && this.onWake) this.onWake();
    }
    /** Queue a request: { id, priority, key, continues, avoid?, dispatch(backend), fail(error) }; passed on as soon as a server can take it. */
    enqueue(request) {
        if (this.queue.length >= MAX_QUEUE) { request.fail(Object.assign(new Error('too many requests are waiting'), { status: 503 })); return; }
        this.noteWork();
        this.queue.push({ ...request, at: this.now(), order: ++this.sequence, avoid: new Set(request.avoid || []), preemptions: 0, preemptable: null });
        this.pump();
    }
    /** A request left before its turn (its client went away). */
    withdraw(id) {
        const index = this.queue.findIndex((item) => item.id === id);
        if (index >= 0) this.queue.splice(index, 1);
    }
    free(backend) { return backend.healthy && backend.busy < backend.concurrency; }
    /** The server a prompt_cache_key used last (null when none, or long ago). */
    keyed(key) {
        if (!key) return null;
        const entry = this.keys.get(key);
        if (!entry) return null;
        if (this.now() - entry.at > KEY_TTL_MS) { this.keys.delete(key); return null; }
        return this.backends[entry.index] || null;
    }
    /** The order the waiting requests are considered in: by priority, then by when they came. */
    ordered() {
        return [...this.queue].sort((a, b) => RANK[a.priority] - RANK[b.priority] || a.order - b.order);
    }
    /** The server for a request now, or null (it waits). */
    choose(request) {
        const candidates = this.backends.filter((backend) => this.free(backend) && !request.avoid.has(backend.index));
        const last = this.keyed(request.key);
        if (last && last.healthy && !request.avoid.has(last.index)) {
            if (this.free(last)) return last;
            // A round of an answer waits a little for the server that holds its prompt.
            if (request.continues && this.now() - request.at < this.sessionWaitMs) return null;
        }
        if (!candidates.length) return null;
        const drawing = this.drawingGpus();
        const load = (backend) => this.loadOf(backend, drawing);
        return [...candidates].sort((a, b) => load(a) - load(b) || a.busy / a.concurrency - b.busy / b.concurrency || a.idleSince - b.idleSince || a.index - b.index)[0];
    }
    /**
     * v0.8.19.205: how loaded a server's GPU is for the choice: the reading of its use (0 without one), and far more while a
     * picture is being drawn on it, so a speech request goes to a GPU that draws nothing when there is one.
     */
    loadOf(backend, drawing) {
        const measured = backend.meter === null ? 0 : this.gpuUtilization.get(backend.meter) ?? 0;
        return measured + (backend.gpu !== null && drawing.has(backend.gpu) ? balancerImages.DRAWING_LOAD : 0);
    }
    /** v0.8.19.205: the GPUs a picture is being drawn on through this balancer (none without image servers). */
    drawingGpus() { return this.images ? this.images.drawingGpus() : new Set(); }
    /** v0.8.19.205: the GPUs answering a speech request now (the image entrance sends a picture to another when it can). */
    speechBusyGpus() { return new Set(this.backends.filter((backend) => backend.busy > 0 && backend.gpu !== null).map((backend) => backend.gpu)); }
    /** v0.8.19.205: the image servers for the status ([] without any). */
    imageStatus() { return this.images ? this.images.status() : []; }
    /**
     * Passes every waiting request a server can take now. v0.8.15.165 (SA164-02): the queue is read again after each
     * dispatch (a dispatch may call done() and so pump() again, which the earlier copy of the queue did not know), and a
     * dispatch that throws gives its slot back and fails its request instead of leaving the slot taken.
     */
    pump() {
        if (this.pumping) { this.pumpAgain = true; return; }
        this.pumping = true;
        try {
            do {
                this.pumpAgain = false;
                for (;;) {
                    let picked = null, backend = null;
                    for (const request of this.ordered()) {
                        backend = this.choose(request);
                        if (backend) { picked = request; break; }
                    }
                    if (!picked) {
                        if (this.preemptForHigh()) continue;
                        break;
                    }
                    this.queue.splice(this.queue.indexOf(picked), 1);
                    backend.busy++;
                    if (picked.key) this.keys.set(picked.key, { index: backend.index, at: this.now() });
                    this.active.set(picked, { entry: picked, backend, startedAt: this.now() });
                    try { picked.dispatch(backend, picked); }
                    catch (error) {
                        this.active.delete(picked);
                        this.release(backend);
                        picked.fail(Object.assign(error instanceof Error ? error : new Error(String(error)), { status: 500 }));
                    }
                }
            } while (this.pumpAgain);
        } finally { this.pumping = false; }
    }
    /** The slot of `backend` is free again (without passing the next request on: pump() does that). */
    release(backend, failedBeforeAnswer = false) {
        backend.busy = Math.max(0, backend.busy - 1);
        backend.idleSince = this.now();
        if (failedBeforeAnswer) backend.healthy = false;
    }
    /** A request of `backend` finished; `failedBeforeAnswer`: the server did not answer (it is left out until it does). */
    done(backend, failedBeforeAnswer = false, entry = null) {
        if (entry) this.active.delete(entry);
        this.lastWorkAt = this.now();
        this.release(backend, failedBeforeAnswer);
        this.pump();
    }
    /**
     * v0.8.15.168: a high request waits and no slot is free: stop one medium or low request that is running and can go
     * back to the queue (its answer has not begun: `entry.preemptable()` says so and `entry.abort()` stops it), unless it
     * was stopped PREEMPT_LIMIT times already. Low before medium; among equals the one on the server the high request's
     * session used last, then the one started last. Returns whether a slot was freed.
     */
    preemptForHigh() {
        if (!this.preempt) return false;
        const high = this.ordered().find((item) => item.priority === 'high');
        if (!high) return false;
        const last = this.keyed(high.key);
        // v0.8.16.6 (an outside review): a slot is freed only where the high request would start at once — while a round of its
        // answer still waits for the server that holds its prompt (choose()), only that server's requests are candidates; before,
        // requests on the other servers were stopped and queued again without the high request moving.
        const waitsForLast = Boolean(last && last.healthy && !high.avoid.has(last.index) && high.continues && this.now() - high.at < this.sessionWaitMs);
        const candidates = [...this.active.values()].filter(({ entry, backend }) => entry.priority !== 'high' && !high.avoid.has(backend.index)
            && entry.preemptions < PREEMPT_LIMIT[entry.priority] && typeof entry.preemptable === 'function' && entry.preemptable() && backend.healthy
            && (!waitsForLast || backend.index === last.index));
        if (!candidates.length) return false;
        const victim = candidates.sort((a, b) => RANK[b.entry.priority] - RANK[a.entry.priority]
            || Number(last && b.backend.index === last.index) - Number(last && a.backend.index === last.index)
            || b.startedAt - a.startedAt)[0];
        this.active.delete(victim.entry);
        victim.entry.abort();
        this.release(victim.backend);
        victim.entry.preemptions++;
        victim.entry.preemptable = null;
        victim.entry.at = this.now();
        this.queue.push(victim.entry);
        this.preempted++;
        return true;
    }
    /**
     * v0.8.19.209: whether a waiting request is cut by the queue's own clock: one of a client that watches the states of its
     * request (`watched`: it asked with x-yaori-status) is not; it is told that it waits, and leaves the queue when its client
     * goes away or when no server answers any more (loseGone).
     */
    late(item, now) { return !item.watched && now - item.at >= this.timeouts.queueMs; }
    /** v0.8.19.209: the health check's answer for a server: since when it has not answered (null: it answers). */
    noteCheck(backend, answers) { backend.unansweredSince = answers ? null : (backend.unansweredSince ?? this.now()); }
    /** v0.8.19.209: a server that has not answered the health check for GONE_MS is gone (stopped, asleep, off the network). */
    gone(backend, now) { return typeof backend.unansweredSince === 'number' && now - backend.unansweredSince >= GONE_MS; }
    /**
     * v0.8.19.209 (act on a server's state, not on a clock): the watched requests whose server is gone. One being worked on is
     * taken off that server (`entry.lost`: before its answer began it goes to another server, as after any server that did not
     * answer; in the middle of its answer the client's connection is closed); one that waits fails with 503 when every server is
     * gone. Returns how many.
     */
    lostOn({ entry, backend }, now) { return Boolean(entry.watched) && typeof entry.lost === 'function' && this.gone(backend, now); }
    loseGone() {
        const now = this.now();
        const lost = [...this.active.values()].filter((active) => this.lostOn(active, now));
        for (const { entry } of lost) entry.lost();
        const stranded = this.backends.every((backend) => this.gone(backend, now)) ? this.queue.filter((item) => item.watched) : [];
        for (const item of stranded) {
            this.queue.splice(this.queue.indexOf(item), 1);
            item.fail(Object.assign(new Error('no server answers (none has answered the health check for ' + GONE_MS + ' ms)'), { status: 503 }));
        }
        return lost.length + stranded.length;
    }
    /** How many waiting requests are considered before the request `id` (0: it is next); one about to join the queue: all that wait now. */
    aheadOf(id) {
        const at = this.ordered().findIndex((item) => item.id === id);
        return at < 0 ? this.queue.length : at;
    }
    /** v0.8.15.165 (SA164-01): the requests that waited longer than timeouts.queueMs leave the queue with 504. */
    expire() {
        const now = this.now();
        const late = this.queue.filter((item) => this.late(item, now));
        for (const item of late) {
            this.queue.splice(this.queue.indexOf(item), 1);
            item.fail(Object.assign(new Error('no server could take the request within ' + this.timeouts.queueMs + ' ms'), { status: 504 }));
        }
        return late.length;
    }
    setHealth(backend, healthy) {
        const was = backend.healthy;
        backend.healthy = healthy;
        if (healthy && !was) this.pump();
    }
    setGpuUtilization(map) { this.gpuUtilization = map; }
    /**
     * Every second: the keys used long ago are forgotten (they are only hints), the requests that waited too long fail
     * (v0.8.15.165), and the rounds that waited long enough go on.
     */
    tick() {
        const now = this.now();
        for (const [key, entry] of this.keys) if (now - entry.at > KEY_TTL_MS) this.keys.delete(key);
        this.expire();
        this.loseGone(); // v0.8.19.209
        this.pump();
    }
    status() {
        return {
            backends: this.backends.map((backend) => ({ url: backend.url, gpu: backend.gpu, concurrency: backend.concurrency, healthy: backend.healthy, busy: backend.busy,
                gpuUtilization: backend.meter === null ? null : this.gpuUtilization.get(backend.meter) ?? null })),
            images: this.imageStatus(), // v0.8.19.205
            waiting: this.queue.length,
            waitingHigh: this.queue.filter((item) => item.priority === 'high').length,
            timeouts: { ...this.timeouts },
            preempt: this.preempt,
            preempted: this.preempted,
            held: this.held ? { bodyBytes: this.held.bytes, passthrough: this.held.passthrough } : null,
        };
    }
}

/**
 * v0.8.19.195: the number a server's GPU use is read by (nvidia-smi's number of a NVIDIA GPU), or null (another GPU: the
 * balancer goes by its own count of requests; so does a server whose settings name no GPU). v0.8.20.1: a server with its GPU's
 * number and no `utilization` is an error (the GPU's number is not taken for the number its use is read by).
 */
function meterOf(item) {
    if (!Object.hasOwn(item, 'utilization') && item.gpu != null) throw new Error('backends: ' + item.url + ' has gpu ' + item.gpu + ' and no utilization (the number its GPU use is read by, or null)');
    return item.utilization == null ? null : Number(item.utilization);
}

const isPercent = (text) => /^\d+(?:\.\d+)?$/u.test(String(text));
/** nvidia-smi's utilization of each NVIDIA GPU (by its number), or an empty map without it (no NVIDIA driver). */
function readGpuUtilization(run = execFile) {
    return new Promise((resolve) => {
        try {
            run('nvidia-smi', ['--query-gpu=index,utilization.gpu', '--format=csv,noheader,nounits'], { timeout: 3000, windowsHide: true }, (error, stdout) => {
                const map = new Map();
                if (!error) {
                    for (const line of String(stdout).split(/\r?\n/u)) {
                        const [index, value] = line.split(',').map((part) => part.trim());
                        // v0.8.19.203: a value that is not a number ("N/A", nothing) is not read as 0%
                        if (/^\d+$/u.test(index || '') && isPercent(value)) map.set(Number(index), Number(value));
                    }
                }
                resolve(map);
            });
        } catch { resolve(new Map()); }
    });
}

/**
 * The request's body, whatever its size (v0.8.23.3, T102; CLAUDE.md "no limit on sizes": a speech request's was refused past
 * 32 MiB, a picture's past 64 MiB, and from v0.8.16.6 every body held at once past 512 MiB together). With `held`, its bytes are
 * counted as they arrive (the status shows them): a body not read to its end gives its bytes back here; one read to its end is
 * the caller's to give back when its request is over.
 */
function readBody(req, options = {}) {
    const held = options.held || null;
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        let settled = false;
        req.on('data', (chunk) => {
            if (settled) return;
            size += chunk.length;
            if (held) held.bytes += chunk.length;
            chunks.push(chunk);
        });
        req.on('end', () => { if (!settled) { settled = true; resolve(Buffer.concat(chunks)); } });
        req.on('error', (error) => { if (!settled) { settled = true; if (held) held.bytes -= size; reject(error); } });
    });
}

function forwardHeaders(headers) {
    const out = {};
    for (const [name, value] of Object.entries(headers)) if (!HOP_BY_HOP.has(name)) out[name] = value;
    return out;
}

function sendJson(res, status, value) {
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(value));
}
/** An error in OpenAI's shape. */
function sendError(res, status, message, type = 'server_error') {
    sendJson(res, status, { error: { message: 'Yaori balancer: ' + message, type, code: null, param: null } });
}

/**
 * v0.8.15.161 (SA160-01 / SEC160-01 of the reviews of v0.8.15.160): whether a request's target is a plain path. One that
 * starts with "//" (or holds a backslash or a control character) could name another host, and the request, with the
 * server's own key, went there.
 */
function plainPath(url) {
    return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') && !/[\\\u0000-\u0020\u007f]/u.test(url);
}
/** The server's URL for a request's path: only its path and query change, never its scheme, host or port (null otherwise). */
function targetOf(backend, url) {
    if (!plainPath(url)) return null;
    const base = new URL(backend.url + '/');
    const basePath = base.pathname.replace(/\/+$/u, '');
    // The request's path below the server's URL (a server given as …/v1 takes /v1/… once).
    const pathPart = basePath.endsWith('/v1') && url.startsWith('/v1/') ? url.slice(3) : url;
    const query = pathPart.indexOf('?');
    const target = new URL(base.href);
    target.pathname = basePath + (query < 0 ? pathPart : pathPart.slice(0, query));
    target.search = query < 0 ? '' : pathPart.slice(query);
    return target.origin === base.origin ? target : null;
}

/**
 * Passes one request to `backend`; calls back with whether the server failed before it answered. `finished` is called
 * exactly once, whatever way the passing ends (v0.8.15.165, SA164-02: an exception at the start included, so the caller's
 * slot is always given back). `timeouts` (v0.8.15.165, SA164-01): responseMs until the server's first byte (504, logged),
 * idleMs between bytes of its answer (the client's connection is closed, logged).
 */
function pass(backend, req, res, body, finished, { timeouts = DEFAULT_TIMEOUTS, log = () => {} } = {}) {
    let answered = false, over = false;
    const end = (failedBeforeAnswer) => { if (over) return; over = true; finished(failedBeforeAnswer); };
    // v0.8.15.168: what the balancer needs to stop this passing for a high request (only before the answer began).
    // v0.8.19.209: `lose`: the server is gone (Balancer.loseGone): before its answer began as a server that did not answer, in its middle the client's connection is closed.
    const handle = { answered: () => answered, abort: () => { if (over || answered) return false; over = true; if (upstream) upstream.destroy(); return true; },
        lose: () => { const before = !answered; upstream.destroy(); if (!before) res.destroy(); end(before); } };
    const relay = (info) => statusNotice.relayState(res, info); // v0.8.19.209: a state of the server behind goes on to the client
    const where = backend.url + (backend.gpu === null ? '' : ' (GPU ' + backend.gpu + ')');
    let upstream = null;
    try {
        const target = targetOf(backend, req.url);
        if (!target) { sendError(res, 400, 'the request\'s path is not a plain path', 'invalid_request_error'); end(false); return handle; }
        const headers = { ...forwardHeaders(req.headers), ...(body ? { 'content-length': body.length } : {}) };
        if (backend.apiKey) headers.authorization = 'Bearer ' + backend.apiKey;
        const client = target.protocol === 'https:' ? https : http;
        upstream = client.request(target, { method: req.method, headers }, (response) => {
            answered = true;
            // From the first byte on, the limit is the silence between bytes of the answer.
            upstream.setTimeout(timeouts.idleMs, () => {
                log('[Balancer] ' + where + ' sent nothing for ' + timeouts.idleMs + ' ms in the middle of its answer; the request is dropped');
                upstream.destroy(); res.destroy(); end(false);
            });
            res.writeHead(response.statusCode || 502, forwardHeaders(response.headers));
            response.pipe(res);
            response.on('end', () => end(false));
            response.on('error', () => { res.destroy(); end(false); });
        });
        // Until the first byte: the server took the request but has not started its answer. v0.8.16.6 (an outside review): the
        // limit is the time elapsed, not the silence on the socket — a server that trickles an unfinished header is cut off too.
        const notAnswering = () => {
            if (answered || over) return;
            log('[Balancer] ' + where + ' did not start its answer within ' + timeouts.responseMs + ' ms; the request ends with 504');
            upstream.destroy();
            sendError(res, 504, 'the server did not answer within ' + timeouts.responseMs + ' ms');
            end(false);
        };
        upstream.setTimeout(timeouts.responseMs, notAnswering);
        const responseTimer = setTimeout(notAnswering, timeouts.responseMs);
        upstream.on('response', () => clearTimeout(responseTimer));
        upstream.on('close', () => clearTimeout(responseTimer));
        upstream.on('information', relay);
        upstream.on('error', () => {
            if (over) return;
            if (answered) { res.destroy(); end(false); return; }
            end(true);
        });
        // The client went away: the server is told (it stops the generation) and can take the next request.
        res.on('close', () => { if (!res.writableFinished) { upstream.destroy(); end(false); } });
        upstream.end(body || undefined);
    } catch (error) {
        if (upstream) upstream.destroy();
        sendError(res, 500, error && error.message ? error.message : String(error));
        end(false);
    }
    return handle;
}

/**
 * v0.8.19.183 (a local LLM's time-out per AI model should not count the wait in the queue, only the time from the request's start):
 * a client that asks for it (header x-yaori-queue-notice: 1, HTTP/1.1) is sent "102 Processing" every QUEUE_NOTICE_MS while its
 * request waits here, and once more when it is passed to a server. Akane Chat's Characters take each 1xx for activity and start
 * their idle time-out again (model.ts LocalModel), so it counts from the moment the request starts. Other clients get nothing new.
 */
const QUEUE_NOTICE_MS = 10000;
/**
 * v0.8.19.209 (a local AI model's state can be seen as it works: act on it, not on a clock alone): what a request's client is
 * told while it has no answer. A client that watches the states (x-yaori-status: 1; status-notice.js) is told "waiting; ahead=N"
 * and "running" for as long as that takes, and the balancer's own clocks do not cut its request (`timeouts`: no limit until the
 * first byte nor between bytes; in the queue, Balancer.late): its own limit, each AI model's, is the one that counts, and a
 * server that is gone is acted on (Balancer.loseGone). Any other client: the queue's notice of 0.8.19.183 and the clocks.
 */
function requestNotice(balancer, req, res, id) {
    if (!statusNotice.wantsStatus(req)) return { ...queueNotice(req, res, { every: balancer.queueNoticeMs }), watched: false, timeouts: balancer.timeouts };
    let running = false;
    const notices = statusNotice.stateNotices(req, res, () => (running ? 'running' : 'waiting; ahead=' + balancer.aheadOf(id)), { every: balancer.queueNoticeMs });
    const tell = (now) => { running = now; notices.start(); notices.now(); };
    return { watched: true, timeouts: { ...balancer.timeouts, responseMs: NO_LIMIT_MS, idleMs: NO_LIMIT_MS }, waiting: () => tell(false), started: () => tell(true), stop: notices.stop };
}
function queueNotice(req, res, { every = QUEUE_NOTICE_MS } = {}) {
    const wanted = req.headers['x-yaori-queue-notice'] === '1' && req.httpVersion === '1.1';
    let timer = null;
    const send = () => { if (wanted && !res.headersSent && !res.destroyed) res.writeProcessing(); };
    const stop = () => { if (timer) clearInterval(timer); timer = null; };
    const waiting = () => {
        if (!wanted || timer) return;
        timer = setInterval(send, every);
        if (timer.unref) timer.unref();
    };
    const started = () => { stop(); send(); };
    res.on('close', stop);
    return { waiting, started, stop };
}

function authorized(req, apiKey) {
    if (!apiKey) return true;
    const given = String(req.headers.authorization || '').replace(/^Bearer\s+/iu, '');
    const a = Buffer.from(given), b = Buffer.from(apiKey);
    return a.length === b.length && require('node:crypto').timingSafeEqual(a, b);
}

/** The balancer's own two requests, answered without a key: its status, and its stop (the setup's, from this PC only). */
function answeredControl(balancer, req, res) {
    if (req.method === 'GET' && req.url === '/yaori-balancer/status') { sendJson(res, 200, balancer.status()); return true; }
    // The setup stops an earlier balancer before it starts a new one; only from this PC.
    if (req.method !== 'POST' || req.url !== '/yaori-balancer/stop') return false;
    const from = req.socket.remoteAddress || '';
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(from)) { sendError(res, 403, 'only from this PC', 'invalid_request_error'); return true; }
    sendJson(res, 202, { stopping: true });
    setTimeout(() => process.exit(0), 100);
    return true;
}
/** v0.8.19.205: a request under /yaori-images goes to an image server (balancer-images.js); false for any other request. */
async function answeredImage(balancer, req, res, held, log) {
    if (!balancer.images) return false;
    return balancerImages.answerImageRequest(balancer.images, req, res, { readBody, pass, sendError, held, log, timeouts: balancer.timeouts, speechBusy: () => balancer.speechBusyGpus(), fetchImpl: globalThis.fetch });
}
async function passThrough(balancer, req, res, held, log) {
    // The list of models and the like: any server that answers, at once. v0.8.15.161 (SA160-03): a server that
    // fails before it answers is left out and a GET (or HEAD) goes to another one; with none left, 502.
    // v0.8.16.6: at most MAX_PASSTHROUGH of them at a time (they bypass the servers' slots).
    if (held.passthrough >= MAX_PASSTHROUGH) { sendError(res, 503, 'too many requests are being passed'); return; }
    held.passthrough++;
    let returned = false;
    res.on('close', () => { if (!returned) { returned = true; held.passthrough--; } });
    const body = req.method === 'GET' || req.method === 'HEAD' ? null : await readBody(req, { held });
    if (body) { let given = false; res.on('close', () => { if (!given) { given = true; held.bytes -= body.length; } }); }
    const retries = !body;
    const tryOne = (avoid) => {
        const backend = balancer.backends.find((item) => item.healthy && !avoid.includes(item.index)) || (avoid.length ? null : balancer.backends[0]);
        if (!backend) { sendError(res, avoid.length ? 502 : 503, avoid.length ? 'no server answered' : 'no server'); return; }
        pass(backend, req, res, body, (failedBeforeAnswer) => {
            if (!failedBeforeAnswer) return;
            balancer.setHealth(backend, false);
            log('[Balancer] ' + backend.url + (backend.gpu === null ? '' : ' (GPU ' + backend.gpu + ')') + ' did not answer' + (retries ? '; the request goes to another server' : ''));
            if (retries) tryOne([...avoid, backend.index]); else sendError(res, 502, 'the server did not answer');
        }, { timeouts: balancer.timeouts, log });
    };
    tryOne([]);
}
/** A POST: its body read, then queued for a server by its priority (and passed to another server only when replayable). */
async function queueRequest(balancer, req, res, held, log, nextRequestId) {
    const body = await readBody(req, { held });
    // v0.8.16.6: the body counts against the budget until this request's connection closes
    let released = false;
    const releaseBody = () => { if (!released) { released = true; held.bytes -= body.length; } };
    res.on('close', releaseBody);
    if (res.writableEnded || res.destroyed) releaseBody();
    let json = null;
    if (String(req.headers['content-type'] || '').includes('json')) { try { json = JSON.parse(body.toString('utf8')); } catch { json = null; } }
    const replayable = REPLAYABLE_PATHS.has(String(req.url).split('?')[0]);
    const id = nextRequestId();
    const request = {
        id,
        priority: priorityOf(json),
        key: json && typeof json.prompt_cache_key === 'string' && json.prompt_cache_key ? json.prompt_cache_key.slice(0, 256) : null,
        continues: continuesAnswer(json),
    };
    let gone = false;
    /**
     * v0.8.19.137 (SEC19136-06): after a server failed before answering, a POST goes to another server only when sending it
     * twice is harmless (an inference, REPLAYABLE_PATHS); a server may have done a request that changes it (POST /api/create,
     * /api/pull...) before its connection broke: 502, not sent again. (A GET or HEAD goes to another server as before; a
     * DELETE never did.)
     */
    const passOn = (backend, avoid) => {
        log('[Balancer] ' + backend.url + (backend.gpu === null ? '' : ' (GPU ' + backend.gpu + ')') + ' did not answer' + (replayable ? '; the request goes to another server' : '; a request that changes the server is not sent again'));
        const tried = [...avoid, backend.index];
        if (!replayable) sendError(res, 502, 'the server did not answer; a request that changes the server is not sent again');
        else if (tried.length >= balancer.backends.length) sendError(res, 502, 'no server answered');
        else attempt(tried);
    };
    // The client went away while it waited: its request leaves the queue.
    res.on('close', () => { if (!res.headersSent) { gone = true; balancer.withdraw(id); } });
    const notice = requestNotice(balancer, req, res, id); // v0.8.19.183: the wait in the queue told to a client that asks; v0.8.19.209: the request's states to one that watches them
    const attempt = (avoid) => { notice.waiting(); balancer.enqueue({
        ...request, avoid, watched: notice.watched,
        // v0.8.15.165: 503 (the queue is full), 504 (it waited too long) or 500 (the passing could not start).
        fail: (error) => sendError(res, error.status || 503, error.message),
        dispatch: (backend, entry) => {
            if (gone) { balancer.done(backend, false, entry); return; }
            notice.started(); // v0.8.19.183: the request starts now
            const handle = pass(backend, req, res, body, (failedBeforeAnswer) => {
                balancer.done(backend, failedBeforeAnswer, entry);
                if (failedBeforeAnswer) passOn(backend, avoid);
            }, { timeouts: notice.timeouts, log });
            entry.lost = handle.lose; // v0.8.19.209: its server gone (Balancer.loseGone)
            // v0.8.15.168: the balancer may stop this passing for a high request and pass it again later.
            // v0.8.16.6: only an inference (REPLAYABLE_PATHS); a management request is never sent twice.
            entry.preemptable = () => replayable && !handle.answered();
            entry.abort = () => {
                if (!handle.abort()) return;
                notice.waiting(); // v0.8.19.183: back in the queue
                log('[Balancer] ' + backend.url + (backend.gpu === null ? '' : ' (GPU ' + backend.gpu + ')') + ': a ' + entry.priority + ' request was stopped for a high one and waits again (' + (entry.preemptions + 1) + ')');
            };
        },
    }); };
    attempt([]);
}
function createServer(balancer, { log = (line) => console.log(line), apiKey = null } = {}) {
    let nextId = 0;
    // v0.8.16.6: the bodies held now (being read, waiting, passed) and the non-POST requests being passed now
    const held = { bytes: 0, passthrough: 0 };
    balancer.held = held;
    return http.createServer(async (req, res) => {
        try {
            if (answeredControl(balancer, req, res)) return;
            if (!authorized(req, apiKey)) { sendError(res, 401, 'a wrong or missing API key', 'invalid_request_error'); return; }
            if (!plainPath(req.url)) { sendError(res, 400, 'the request\'s path is not a plain path', 'invalid_request_error'); return; }
            if (await answeredImage(balancer, req, res, held, log)) return; // v0.8.19.205: /yaori-images, the image servers
            if (req.method !== 'POST') { await passThrough(balancer, req, res, held, log); return; }
            await queueRequest(balancer, req, res, held, log, () => ++nextId);
        } catch (error) {
            sendError(res, error.status || 500, error.message || String(error));
        }
    });
}

const IMAGE_HEALTH_MS = 10_000;
const severalImageServers = (balancer) => Boolean(balancer.images) && balancer.images.servers.length > 1;
/** How often the GPU check has its turn: GPU_POLL_MS, or what a test gives. */
const turnMs = (given) => given ?? GPU_POLL_MS;
/** The health and GPU checks (every HEALTH_MS / GPU_POLL_MS) and the turn of the waiting rounds (every second). */
function startChecks(balancer, { fetchImpl = fetch, gpu = readGpuUtilization, log = (line) => console.log(line), gpuPollMs } = {}) {
    const timers = [];
    // v0.8.15.161 (E160-02): a check still running is not started again (a slow nvidia-smi took longer than its interval).
    const once = (work) => { let running = false; return async () => { if (running) return; running = true; try { await work(); } finally { running = false; } }; };
    const health = once(async () => {
        await Promise.all(balancer.backends.map(async (backend) => {
            let ok = false;
            const models = backend.url.replace(/\/v1$/u, '') + '/v1/models';
            try { ok = (await fetchImpl(models, { headers: backend.apiKey ? { authorization: 'Bearer ' + backend.apiKey } : {}, signal: AbortSignal.timeout(1500) })).ok; } catch { ok = false; }
            if (ok !== backend.healthy) log('[Balancer] ' + backend.url + (backend.gpu === null ? '' : ' (GPU ' + backend.gpu + ')') + (ok ? ' answers again' : ' does not answer'));
            balancer.setHealth(backend, ok);
            balancer.noteCheck(backend, ok); // v0.8.19.209
        }));
    });
    let gpuReadAt = -Infinity;
    const gpuCheck = once(async () => { gpuReadAt = balancer.now(); balancer.setGpuUtilization(await gpu()); });
    // v0.8.19.203: at rest, every GPU_REST_POLL_MS; a request after a rest reads at once (Balancer.onWake)
    const gpuDue = () => !balancer.resting() || balancer.now() - gpuReadAt >= GPU_REST_POLL_MS;
    const gpuTurn = () => { if (gpuDue()) void gpuCheck(); };
    timers.push(setInterval(() => { void health(); }, HEALTH_MS));
    if (balancer.backends.some((backend) => backend.meter !== null)) {
        timers.push(setInterval(gpuTurn, turnMs(gpuPollMs)));
        balancer.onWake = () => { void gpuCheck(); };
    }
    timers.push(setInterval(() => balancer.tick(), 1000));
    // v0.8.19.205: the image servers are asked whether they answer only when there is a choice between them (two or more)
    const imageHealth = once(async () => { await balancerImages.checkImageServers(balancer.images, { fetchImpl, log }); });
    timers.push(setInterval(() => { if (severalImageServers(balancer)) void imageHealth(); }, IMAGE_HEALTH_MS));
    void health();
    return () => { for (const timer of timers) clearInterval(timer); };
}

/**
 * v0.8.15.165 (SA164-04): the --log file's writer. The file is appended to; when it reaches `maxBytes` it is renamed to
 * <file>.1 (the earlier <file>.1 is replaced) and a new file starts, so the log never grows without end. A line that
 * cannot be written is said once on the standard error (the log itself is what failed).
 */
function fileLog(file, { maxBytes = LOG_MAX_BYTES, fsImpl = fs, stderr = (line) => process.stderr.write(line + '\n') } = {}) {
    let size = 0, said = false;
    try { size = fsImpl.statSync(file).size; } catch { size = 0; }
    return (line) => {
        const text = '[' + new Date().toISOString() + '] ' + line + '\n';
        try {
            if (size > 0 && size + Buffer.byteLength(text) > maxBytes) { fsImpl.renameSync(file, file + '.1'); size = 0; }
            fsImpl.appendFileSync(file, text);
            size += Buffer.byteLength(text);
        } catch (error) {
            if (!said) { said = true; stderr('[Balancer] the log ' + file + ' could not be written: ' + (error && error.message ? error.message : String(error))); }
        }
    };
}

/** With --log <file> (Windows, where it runs without a window) the program's lines go to that file. v0.8.22.17: before anything is read. */
function logToFile(argv) {
    const logAt = argv.indexOf('--log');
    if (logAt < 0 || !argv[logAt + 1]) return;
    const write = fileLog(argv[logAt + 1]);
    console.log = (...parts) => write(parts.join(' '));
    console.error = (...parts) => write(parts.join(' '));
}
function main(argv = process.argv.slice(2)) {
    const index = argv.indexOf('--config');
    if (index < 0 || !argv[index + 1]) { console.error('Usage: node llm-balancer.js --config <config.json>'); return 2; }
    logToFile(argv);
    // v0.8.22.17 (R10): settings that cannot be read end the start with the error in one line, in the log when there is one, and
    // exit code 2, as the image server's do (they were read before the log was set and not caught: the process fell with a
    // stack, and without a window nothing was written anywhere)
    let config;
    try { config = storedFile.requiredStoredObject(argv[index + 1]); }
    catch (error) { console.error('ERROR: the settings ' + argv[index + 1] + ': ' + error.message); return 2; }
    if (!Array.isArray(config.backends) || config.backends.length < 1) { console.error('ERROR: the config has no backends'); return 2; }
    let balancer;
    // v0.8.15.165 (SA164-01 / SA164-02): a backend URL the balancer cannot pass requests to, or a wrong timeout, stops it here.
    try { balancer = balancerOf(config, argv[index + 1]); }
    catch (error) { console.error('ERROR: ' + error.message); return 2; }
    listenBalancer(balancer, config);
    return 0;
}
/** v0.8.20.14 (main, 16, in units of meaning): the balancer of the settings, with its image entrance. */
function balancerOf(config, configFile) {
    const balancer = new Balancer(config.backends, { timeouts: config.timeouts, preempt: config.preempt === undefined ? false : config.preempt });
    // v0.8.19.205: the settings' "images", or this PC's image server (found when it is first asked for)
    balancer.images = new balancerImages.ImageServers(config.images, { installed: () => balancerImages.installedImageServer(balancerImages.installedConfigFile(configFile)) });
    return balancer;
}
/** v0.8.20.14: the balancer's server, listening where the settings say; the checks start once it listens. */
function listenBalancer(balancer, config) {
    const server = createServer(balancer, { apiKey: typeof config.apiKey === 'string' && config.apiKey ? config.apiKey : null });
    const host = config.listen && config.listen.host || '127.0.0.1';
    const port = Number(config.listen && config.listen.port || 11434);
    // v0.8.15.165 (SA164-03): the checks start once the balancer listens; when it cannot (the port is taken), nothing is
    // left that keeps the process alive, and it ends with exit code 1.
    let stopChecks = null;
    server.on('error', (error) => {
        console.error('ERROR: ' + error.message);
        process.exitCode = 1;
        if (stopChecks) { stopChecks(); stopChecks = null; }
        server.close();
    });
    server.listen(port, host, () => {
        stopChecks = startChecks(balancer);
        storedFile.sayStoredDataErrors((message) => console.error('[Balancer] ' + message)); // v0.8.22.17 (R10): this PC's image server's settings are read at each request; one that cannot be read is said in the log
        console.log('[Balancer] listening on ' + host + ':' + port + ' for ' + balancer.backends.map((b) => b.url + ' (GPU ' + b.gpu + ')').join(', ')
            + '; timeouts queue ' + balancer.timeouts.queueMs + ' ms, response ' + balancer.timeouts.responseMs + ' ms, idle ' + balancer.timeouts.idleMs + ' ms'
            + (balancer.preempt ? '; a high request stops a medium or low one (medium ' + PREEMPT_LIMIT.medium + ' times, low ' + PREEMPT_LIMIT.low + ' times at most)' : ''));
    });
}

module.exports = {
    queueNotice, requestNotice, NO_LIMIT_MS, GONE_MS, QUEUE_NOTICE_MS, Balancer, priorityOf, continuesAnswer, createServer, startChecks, readGpuUtilization, forwardHeaders, plainPath, targetOf, backendUrl, timeoutsOf, fileLog, pass, readBody, SESSION_WAIT_MS, DEFAULT_TIMEOUTS, LOG_MAX_BYTES, PREEMPT_LIMIT, MAX_PASSTHROUGH, REPLAYABLE_PATHS, main };

if (require.main === module) {
    const code = main();
    if (code) process.exitCode = code;
}
