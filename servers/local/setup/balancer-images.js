'use strict';
// v0.8.19.205 (the image models behind the load balancer, as the speech AI is): the balancer's image entrance.
//
// What a client asks under /yaori-images goes to an image server (image-server.js, on this PC or another): its health and
// its list of models (GET /yaori-images/health, /yaori-images/v1/models), and the drawing (POST /yaori-images/v1/images/generations,
// /yaori-images/v1/images/edits). Nothing else is passed (404): an image server's own stop and status are for its own PC, and
// a request passed on by the balancer comes from this PC. Yaori is given one address for a PC, the balancer's; the image
// model's URL is http://<the PC>:<the balancer's port>/yaori-images/v1.
//
// The image servers are the settings' "images": [{ "url": "http://127.0.0.1:8070", "apiKey"?, "devices"?, "gpus"? }]. Without "images", the
// image server set up on this PC (../image-server/config.json beside the balancer's folder) is the one, read when it is asked
// for, so an image server set up (or set up again) after the balancer is used without starting the balancer again.
//
// A picture goes to the server that answers and draws the fewest now; one that fails before it answers is left out and the
// picture goes to the next (a drawing is asked again without harm).
//
// The GPUs are given out in one place. "devices" names an image server's slots as that server names them (its "devices", in
// their order: "vulkan0", "cuda1", ...), and "gpus" says for each the number the balancer's own servers know that GPU by (their
// "gpu"); without "gpus" it is the number in the device's name. For this PC's image server found by itself, both come from its
// own settings. With them:
//   - a picture for this PC's image server is sent to a slot that is free, whose GPU answers no speech request now, and that
//     needs no change of model (it has the picture's model loaded, or none: the image server's own rule, asked of its /health),
//     and (T309) whose GPU holds the model (its memory, said by /health),
//     the one used longest ago (the request's "device", the slot's name; the image server takes it from this PC only); when
//     there is no such slot, the image server chooses and waits as it does on its own;
//   - the speech requests go to the GPUs no picture is being drawn on first (Balancer.loadOf).
// A client's own "device" is taken out unless the client is on this PC (the image server would take it as this PC's).
//
// The keys: the balancer's own "apiKey" is asked of every client, here too. An image server of "images" with an "apiKey" gets that
// key from the balancer (as a speech server's is). This PC's image server found by itself gets what the client sent, as it came:
// an image server that asks for a key goes on asking the client for it (the balancer never opens it to those without the key).
// Likewise an image server found by itself that listens for this PC only (its "listen.host") is passed requests from this PC
// only: a balancer opened to the LAN does not open it to the LAN.
const path = require('node:path');
const storedFile = require('./stored-file.cjs'); // v0.8.20.14 (R10): the one entry for reading stored data
const imageSettings = require('./image-server.js'); // v0.8.22.15: the image server's settings, through the image server's own check

const IMAGE_PREFIX = '/yaori-images';
const DRAW_PATHS = new Set(['/v1/images/generations', '/v1/images/edits']);
/** What is passed to an image server; an image server's other requests (its stop, its status) are for its own PC. */
const { fitsOn } = require('./image-server.js'); // T309: whether a GPU holds a model, decided in one place
const PASSED = new Set(['GET /health', 'GET /v1/models', 'POST /v1/images/generations', 'POST /v1/images/edits']);
/** A picture takes as long as it takes: the image server has each model's own time limit; the balancer adds none (the longest a timer waits). */
const NO_LIMIT_MS = 2_147_483_647;
/** How long an image server's own state is waited for before a picture's slot is named (this PC's; without it, the image server chooses). */
const SLOT_STATE_MS = 1500;
const THIS_PC = new Set(['127.0.0.1', 'localhost', '[::1]']);
const FROM_THIS_PC = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
/** How much a GPU a picture is being drawn on counts against a speech server there (more than any reading of its use, 0 to 100). */
const DRAWING_LOAD = 1000;

/** The path below the image entrance ("/yaori-images/v1/models" gives "/v1/models"), or null for a path that is not under it. */
function imagePath(url) {
    const text = String(url || '');
    if (text !== IMAGE_PREFIX && !text.startsWith(IMAGE_PREFIX + '/') && !text.startsWith(IMAGE_PREFIX + '?')) return null;
    const rest = text.slice(IMAGE_PREFIX.length);
    return rest.startsWith('/') ? rest : '/' + rest;
}
const isNumbers = (value) => Array.isArray(value) && value.every((item) => Number.isInteger(item) && item >= 0);
const isNames = (value) => Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string' && item.trim());
/** The GPU numbers of slots named as an image server names them ("vulkan1" is GPU 1); null when a name has no number (the CPU). */
function gpusOfNames(names) {
    const gpus = names.map((name) => { const found = /(\d+)$/u.exec(name); return found ? Number(found[1]) : null; });
    return gpus.every((gpu) => gpu !== null) ? gpus : null;
}
/** The slots of one image server of the settings: their names and their GPUs (both null when the settings name none). */
function slotsOf(item, index) {
    if (item.devices === undefined && item.gpus === undefined) return { devices: null, gpus: null };
    if (!isNames(item.devices)) throw new Error('"images"[' + index + '].devices must be a list of the image server\'s device names ("vulkan0", ...)');
    if (item.gpus !== undefined && (!isNumbers(item.gpus) || item.gpus.length !== item.devices.length)) throw new Error('"images"[' + index + '].gpus must be a list of GPU numbers, one for each of "devices"');
    const devices = item.devices.map((name) => name.trim());
    return { devices, gpus: item.gpus ? [...item.gpus] : gpusOfNames(devices) };
}

/** One image server of the settings, checked: its URL (without /v1), its key, its slots' names and GPUs. */
function imageServer(item, index) {
    if (!item || typeof item.url !== 'string' || !item.url.trim()) throw new Error('"images"[' + index + '] has no url');
    let parsed;
    try { parsed = new URL(item.url); } catch { throw new Error('"images"[' + index + '].url ' + JSON.stringify(item.url) + ' is not a URL'); }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('"images"[' + index + '].url must start with http:// or https://');
    return { index, url: item.url.trim().replace(/\/+$/u, '').replace(/\/v1$/u, ''), gpu: null, apiKey: typeof item.apiKey === 'string' && item.apiKey ? item.apiKey : null,
        ...slotsOf(item, index), local: THIS_PC.has(parsed.hostname), thisPcOnly: item.thisPcOnly === true, healthy: true, busy: 0, usedAt: 0, slotBusy: [], slotUsedAt: [] };
}

/**
 * This PC's image server as its setup wrote it (config.json): its address on this PC, its devices' names, and whether it listens
 * for this PC only (`thisPcOnly`); null without one. Its key is not read: the client's own Authorization goes on to it.
 */
function installedImageServer(configFile, readFile) {
    // v0.8.20.14 (R10): null only when this PC has no image server (no settings file). v0.8.22.15: the whole file goes through the
    // image server's own check (image-server.js readConfig): settings the image server refuses at its start are an error naming
    // the file here too (only the port was looked at, and a device without a name was passed over).
    const config = storedFile.storedJson(configFile, (value) => imageSettings.readConfig(value), readFile);
    if (config === null) return null;
    const thisPcOnly = THIS_PC.has(config.listen.host) || config.listen.host === '::1';
    return { url: 'http://127.0.0.1:' + config.listen.port, devices: config.devices.map(imageSettings.deviceName), ...(thisPcOnly ? { thisPcOnly } : {}) };
}

class ImageServers {
    /** `settings`: the balancer's "images" (may be absent); `installed`: () => this PC's image server's settings or null; `now` (tests). */
    constructor(settings, { installed = () => null, now = () => Date.now() } = {}) {
        if (settings !== undefined && !Array.isArray(settings)) throw new Error('"images" must be a list of image servers');
        this.fixed = Array.isArray(settings);
        this.servers = (settings || []).map(imageServer);
        this.installed = installed;
        this.now = now;
        this.passed = 0;
    }
    /**
     * Without "images" in the settings: this PC's image server as its settings say now. They are read at every request (a small
     * file, next to a picture's work): its setup may have run since, with other GPUs, another port, or opened to the LAN.
     */
    find() {
        if (this.fixed) return;
        const found = this.installed();
        if (!found) return;
        const fresh = imageServer(found, 0), old = this.servers[0];
        if (!old || old.url !== fresh.url) { this.servers = [fresh]; return; }
        old.thisPcOnly = fresh.thisPcOnly;
        if (JSON.stringify([old.devices, old.gpus]) === JSON.stringify([fresh.devices, fresh.gpus])) return;
        old.devices = fresh.devices; old.gpus = fresh.gpus; old.slotBusy = []; old.slotUsedAt = [];
    }
    /** The server for a request now: one that answers, drawing the fewest, used longest ago; null when none is left. */
    choose(avoid = []) {
        const usable = this.servers.filter((server) => server.healthy && !avoid.includes(server.index));
        const left = usable.length ? usable : this.servers.filter((server) => !avoid.includes(server.index) && !avoid.length);
        return left.slice().sort((a, b) => a.busy - b.busy || a.usedAt - b.usedAt || a.index - b.index)[0] || null;
    }
    /** Whether a picture's slot can be named on `server`: this PC's image server with two slots or more whose GPUs are known. */
    namesSlots(server) { return server.local && Boolean(server.gpus) && server.gpus.length >= 2; }
    /**
     * The slot a picture of `model` is sent to on `server`, or undefined (the image server chooses). `states`: what the image
     * server says of its slots now (its /health). A slot is named when it is free there and here, its GPU answers no speech
     * request (`speechBusy`), and it needs no change of model (it has `model` loaded, or nothing: the image server's own
     * rule); of those, the one used longest ago. A picture is not moved to a GPU where another model would have to give way.
     */
    slotFor(server, speechBusy, states, model) {
        if (!this.namesSlots(server) || !Array.isArray(states) || !model) return undefined;
        const stateOf = (slot) => states.find((item) => item && item.device === server.devices[slot]);
        // T309: only a slot whose GPU holds the model (image-server.js fitsOn, by the memory its /health says)
        const fits = (state) => Boolean(state) && !state.busy && !state.startFailed && (!state.model || state.model === model) && fitsOn(state, model);
        const free = server.gpus.map((gpu, slot) => ({ gpu, slot })).filter(({ gpu, slot }) => !server.slotBusy[slot] && !speechBusy.has(gpu) && fits(stateOf(slot)));
        if (!free.length) return undefined;
        return free.sort((a, b) => (server.slotUsedAt[a.slot] || 0) - (server.slotUsedAt[b.slot] || 0) || a.slot - b.slot)[0].slot;
    }
    begin(server, slot) {
        server.busy += 1; server.usedAt = this.now(); this.passed += 1;
        if (slot !== undefined) { server.slotBusy[slot] = (server.slotBusy[slot] || 0) + 1; server.slotUsedAt[slot] = this.now(); }
    }
    end(server, slot) {
        server.busy = Math.max(0, server.busy - 1);
        if (slot !== undefined) server.slotBusy[slot] = Math.max(0, (server.slotBusy[slot] || 0) - 1);
    }
    /** This PC's GPUs (the balancer's numbers) a picture is being drawn on now: a named slot's GPU; every GPU of a server that chose its slot itself. */
    drawingGpus() {
        const gpus = new Set();
        for (const server of this.servers) {
            if (!server.local || !server.gpus || !server.busy) continue; // another PC's GPUs are not this balancer's
            const named = server.slotBusy.reduce((sum, count) => sum + (count || 0), 0);
            server.gpus.forEach((gpu, slot) => { if (server.slotBusy[slot] || server.busy > named) gpus.add(gpu); });
        }
        return gpus;
    }
    status() {
        return this.servers.map((server) => ({ url: server.url, healthy: server.healthy, drawing: server.busy, slots: server.gpus ? server.gpus.map((gpu, slot) => ({ device: server.devices[slot], gpu, drawing: server.slotBusy[slot] || 0 })) : null }));
    }
}

/** A body's JSON object, or null when it is none. */
function bodyObject(body) {
    try { const json = JSON.parse(body.toString('utf8')); return json && typeof json === 'object' && !Array.isArray(json) ? json : null; }
    catch { return null; }
}
/** The body of a drawing as it is sent on (`json`: its object): the device named for it, and a client's own "device" taken out unless the client is on this PC. */
function drawingBody(body, json, device, fromThisPc) {
    if (!json) return body;
    if (device === undefined && (fromThisPc || json.device === undefined)) return body;
    const sent = { ...json };
    if (device !== undefined) sent.device = device; else delete sent.device;
    return Buffer.from(JSON.stringify(sent), 'utf8');
}

/** What an image server says of its slots now (its /health: [{ device, model, busy, ... }]); null when it does not say. */
async function slotStates(server, fetchImpl) {
    try {
        const response = await fetchImpl(server.url + '/health', { signal: AbortSignal.timeout(SLOT_STATE_MS) });
        const body = response.ok ? await response.json() : null;
        return body && Array.isArray(body.slots) ? body.slots : null;
    } catch { return null; }
}
/** The slot a drawing is sent to (ImageServers.slotFor), with the image server's own state now; undefined: the image server chooses. */
async function namedSlot(images, server, json, deps) {
    if (!json || typeof json.model !== 'string' || !images.namesSlots(server)) return undefined;
    const states = await slotStates(server, deps.fetchImpl);
    return images.slotFor(server, deps.speechBusy(), states, json.model);
}

/**
 * Answers a request under /yaori-images (false: the request is not one). `deps`: the balancer's own readBody, pass and sendError,
 * `held` (the bodies' budget), `speechBusy` (() => the GPUs answering a speech request now), `timeouts`, `log`, `fetchImpl`.
 */
async function answerImageRequest(images, req, res, deps) {
    const below = imagePath(req.url);
    if (below === null) return false;
    if (!PASSED.has(req.method + ' ' + below.split('?')[0])) { deps.sendError(res, 404, 'not found: GET ' + IMAGE_PREFIX + '/health, GET ' + IMAGE_PREFIX + '/v1/models, POST ' + IMAGE_PREFIX + '/v1/images/generations, POST ' + IMAGE_PREFIX + '/v1/images/edits'); return true; }
    images.find();
    if (!images.servers.length) { deps.sendError(res, 503, 'no image server is set up behind this balancer'); return true; }
    if (closedToOthers(images, req)) { deps.sendError(res, 403, 'the image server behind this balancer listens for its own PC only (set it up opened to the LAN to use it from another PC)'); return true; }
    const draws = req.method === 'POST' && DRAW_PATHS.has(below.split('?')[0]);
    const body = req.method === 'GET' ? null : await heldBody(req, res, deps);
    await passToImageServer(images, { req, res, below, body, json: draws && body ? bodyObject(body) : null, draws }, deps, []);
    return true;
}
/** Whether the request comes from another PC and every image server here is for this PC only. */
function closedToOthers(images, req) {
    return !FROM_THIS_PC.has(req.socket && req.socket.remoteAddress || '') && images.servers.every((server) => server.thisPcOnly);
}
/** The request's body, counted against the balancer's budget until the connection closes (as a speech request's is). */
async function heldBody(req, res, deps) {
    const body = await deps.readBody(req, { held: deps.held }); // whatever its size (v0.8.23.3, T102; it was 64 MiB)
    let released = false;
    const release = () => { if (!released) { released = true; deps.held.bytes -= body.length; } };
    res.on('close', release);
    if (res.writableEnded || res.destroyed) release();
    return body;
}
/** One try on one image server; a server that fails before it answers is left out and the next is tried. */
async function passToImageServer(images, request, deps, avoid) {
    const { req, res, below, body, json, draws } = request;
    const server = images.choose(avoid);
    if (!server) { deps.sendError(res, avoid.length ? 502 : 503, avoid.length ? 'no image server answered' : 'no image server answers'); return; }
    const slot = draws ? await namedSlot(images, server, json, deps) : undefined;
    const sent = draws && body ? drawingBody(body, json, slot === undefined ? undefined : server.devices[slot], FROM_THIS_PC.has(req.socket && req.socket.remoteAddress || '')) : body;
    if (draws) images.begin(server, slot);
    const timeouts = draws ? { ...deps.timeouts, responseMs: NO_LIMIT_MS } : deps.timeouts;
    deps.pass(server, { method: req.method, url: below, headers: req.headers }, res, sent, (failedBeforeAnswer) => {
        if (draws) images.end(server, slot);
        if (!failedBeforeAnswer) { server.healthy = true; return; }
        server.healthy = false;
        deps.log('[Balancer] the image server ' + server.url + ' did not answer; the request goes to another image server');
        passToImageServer(images, request, deps, [...avoid, server.index]).catch((error) => deps.sendError(res, 500, error && error.message ? error.message : String(error)));
    }, { timeouts, log: deps.log });
}

/** Every image server asked whether it answers (GET /health; one that asks for a key answers too), as the speech servers are; what changed is said in the log. */
async function checkImageServers(images, { fetchImpl = fetch, log = () => {} } = {}) {
    await Promise.all(images.servers.map(async (server) => {
        let ok = false;
        try { ok = answers(await fetchImpl(server.url + '/health', { headers: server.apiKey ? { authorization: 'Bearer ' + server.apiKey } : {}, signal: AbortSignal.timeout(1500) })); } catch { ok = false; }
        if (ok !== server.healthy) log('[Balancer] the image server ' + server.url + (ok ? ' answers again' : ' does not answer'));
        server.healthy = ok;
    }));
}

const answers = (response) => response.ok || response.status === 401;

/** Where this PC's image server keeps its settings, seen from the balancer's own settings file (servers/local/llm-balancer/config.json). */
function installedConfigFile(balancerConfigFile) { return path.join(path.dirname(path.dirname(path.resolve(balancerConfigFile))), 'image-server', 'config.json'); }

module.exports = { IMAGE_PREFIX, DRAWING_LOAD, ImageServers, imagePath, imageServer, installedImageServer, installedConfigFile, drawingBody, answerImageRequest, checkImageServers };
