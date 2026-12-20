'use strict';
// v0.8.19.209 (a local AI model is local, so what its server is doing can be seen as it works: a call acts on that state
// instead of being cut by a clock alone): what the servers of this product (the load balancer llm-balancer.js, the image
// server image-server.js) say of a request while its answer has not begun. A client that asks for it (the header
// x-yaori-status: 1, HTTP/1.1; Akane Chat's Characters: local-server-watch.ts) is sent "102 Processing" with the header
// x-yaori-state at once and every STATUS_NOTICE_MS until the answer begins:
//   waiting; ahead=2                    in the queue, two requests before it
//   running                             given to an AI model's server (the load balancer)
//   loading; model=sdxl-base-1.0        the image model is being loaded on the GPU
//   drawing; picture=1/2; step=5/20     the picture and the sampling step under way (the step when sd-server says it)
// A state passed on from the server behind (another balancer, the image server behind the balancer's entrance) is relayed as it
// is, and this server's own is not sent while the one behind speaks. Other clients get nothing new. Plain JavaScript (Node.js
// only, nothing installed), English text only.
const STATUS_NOTICE_MS = 10000;
/** What a state may be made of (a header's value on one line); anything else becomes "_". */
const NOT_STATE = /[^A-Za-z0-9._:/=; -]/gu;
const MAX_STATE_CHARS = 200;
/** When a state of the server behind was last relayed on each response. */
const relayedAt = new WeakMap();

function stateText(state) { return String(state).replace(NOT_STATE, '_').slice(0, MAX_STATE_CHARS); }
/** Whether the client asked for the states of its request. */
function wantsStatus(req) { return req.headers['x-yaori-status'] === '1' && req.httpVersion === '1.1'; }
/** "102 Processing" with x-yaori-state, while the answer has not begun; false when it has (or the connection is gone). */
function writeState(res, state) {
    if (res.headersSent || res.destroyed || res.writableEnded) return false;
    // http.ServerResponse.writeProcessing() writes the status line alone; the same write with the state's header
    if (typeof res._writeRaw === 'function') res._writeRaw('HTTP/1.1 102 Processing\r\nx-yaori-state: ' + stateText(state) + '\r\n\r\n', 'ascii');
    else res.writeProcessing();
    return true;
}
/**
 * The states of one request: start() sends the state now (stateOf()) and every `every` ms; now() sends it once more (when it
 * changed); stop() ends it (the connection's close does too). Nothing is sent to a client that did not ask, once the answer
 * has begun, or while the server behind speaks (its state was relayed within the last two intervals).
 */
function stateNotices(req, res, stateOf, { every = STATUS_NOTICE_MS, now = () => Date.now() } = {}) {
    const wanted = wantsStatus(req);
    let timer = null;
    const behindSpeaks = () => relayedAt.has(res) && now() - relayedAt.get(res) < every * 2;
    const send = () => { if (wanted && !behindSpeaks()) writeState(res, stateOf()); };
    const stop = () => { if (timer) clearInterval(timer); timer = null; };
    const start = () => {
        if (!wanted || timer) return;
        send();
        timer = setInterval(send, every);
        if (timer.unref) timer.unref();
    };
    res.on('close', stop);
    return { wanted, start, now: send, stop };
}
/** A 1xx of the server behind: its state is passed on to the client as it is (a 1xx without a state is not). */
function relayState(res, info, now = () => Date.now()) {
    const state = info && info.headers ? info.headers['x-yaori-state'] : undefined;
    if (typeof state !== 'string' || !state) return false;
    relayedAt.set(res, now());
    return writeState(res, state);
}

module.exports = { STATUS_NOTICE_MS, MAX_STATE_CHARS, stateText, wantsStatus, writeState, stateNotices, relayState };
