'use strict';
// T329: whether a place this setup takes files from (or an AI service) is reached now, from this device. Asked each time it is
// needed, by the HTTPS request the setup itself would make; nothing is kept, so a place that could not be reached is tried
// again the next time and used as soon as it answers. Why it is not reached is not judged (a line that does not carry it, a
// fault of the place, no network at all): only where the request stopped is looked for, and only when it did not arrive —
// the name, the connection, TLS, the answer. An answer that refuses (403, 451) arrived: it is told apart from no answer.
// Plain JavaScript, Node.js alone (no command of the OS, whose words differ by language). English codes only; the screen
// puts them into its own language.
const dns = require('node:dns');
const net = require('node:net');
const tls = require('node:tls');

const { USER_AGENT, ANSWER_TIMEOUT_MS } = require('./downloads.js'); // the setups' own (R13; a list of releases answers no request without one)
const ANSWER_MS = 10000;
const STEP_MS = 5000;
const MAX_HOPS = 5;
const REFUSED = [403, 451]; // 401 is how a registry answers anyone before its token: it arrived and refuses nobody
const REDIRECTS = [301, 302, 303, 307, 308];

function within(promise, ms, code) {
    let timer;
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error(code), { code })), ms); });
    return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}
const codeOf = (error) => (error && error.cause && error.cause.code) || (error && error.code) || (error && error.name) || 'ERROR';

/** The addresses of a name (IPv4 and IPv6), as the OS resolves it. */
async function addressesOf(host, io) {
    const lookup = io.lookup || ((name) => dns.promises.lookup(name, { all: true }));
    const found = await within(lookup(host), io.stepMs || STEP_MS, 'ETIMEDOUT');
    return { v4: found.filter((a) => a.family === 4).map((a) => a.address), v6: found.filter((a) => a.family === 6).map((a) => a.address) };
}

/** `socket` opened (its `event`) within `ms`. Closed in every case — opened, failed, or still silent at `ms` — so that a place that never answers leaves no connection behind (the program asking ends as soon as it has its answer). */
function opens(socket, event, ms) {
    const opened = new Promise((resolve, reject) => { socket.once(event, resolve); socket.once('error', reject); });
    return within(opened, ms, 'ETIMEDOUT').finally(() => socket.destroy());
}

/** A TCP connection to the address at the port (443 unless the address asked names another) within `ms`, closed at once. */
function connects(address, io, port, ms) {
    if (io.connect) return within(io.connect(address, port), ms, 'ETIMEDOUT');
    return opens(net.connect({ host: address, port }), 'connect', ms);
}

/** A TLS handshake with the place under its name within `ms` (a certificate another program put in between fails here). */
function handshakes(host, address, io, port, ms) {
    if (io.handshake) return within(io.handshake(host, address, port), ms, 'ETIMEDOUT');
    return opens(tls.connect({ host: address, port, servername: host }), 'secureConnect', ms);
}

/** The first of `addresses` that `step` gets through to, else the code of the last failure. */
async function firstThrough(addresses, step) {
    const tried = await Promise.allSettled(addresses.map((address) => step(address).then(() => address)));
    const through = tried.find((one) => one.status === 'fulfilled');
    return through ? { address: through.value } : { code: codeOf(tried[tried.length - 1].reason) };
}

/** Where the request to `host` stopped: 'name', 'connect', 'tls', or 'answer' (all three went through and no answer came). `secure` false (an http address): no TLS to look at. */
async function stoppedAt(host, io = {}, port = 443, secure = true) {
    const ms = io.stepMs || STEP_MS;
    let addresses;
    try { addresses = await addressesOf(host, io); } catch (error) { return { stoppedAt: 'name', code: codeOf(error), addresses: { v4: [], v6: [] } }; }
    const all = [...addresses.v4, ...addresses.v6];
    if (!all.length) return { stoppedAt: 'name', code: 'ENOTFOUND', addresses };
    const connected = await firstThrough(all, (address) => connects(address, io, port, ms));
    if (!connected.address) return { stoppedAt: 'connect', code: connected.code, addresses };
    if (secure) { try { await handshakes(host, connected.address, io, port, ms); } catch (error) { return { stoppedAt: 'tls', code: codeOf(error), addresses }; } }
    return { stoppedAt: 'answer', code: 'NO_ANSWER', addresses };
}

/** The answer of the request the setup would make, following where the place sends it on (the host that hands out the files). */
async function answerOf(url, io) {
    const fetchImpl = io.fetch || fetch;
    let at = url;
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
        // the first byte asked for, as a download asks (a signed address of a file answers GET, not HEAD); the body is not read
        const response = await fetchImpl(at, { method: 'GET', headers: { range: 'bytes=0-0', 'user-agent': USER_AGENT }, redirect: 'manual', signal: AbortSignal.timeout(io.answerMs || ANSWER_MS) });
        if (response.body && response.body.cancel) response.body.cancel().catch(() => {});
        const next = REDIRECTS.includes(response.status) && response.headers.get('location');
        if (!next) return { status: response.status, at };
        at = new URL(next, at).href;
    }
    return { status: 0, at };
}

/**
 * Whether `url` is reached now: { url, host, reached, status, refused, stoppedAt, code, addresses, tookMs }.
 * reached: an HTTP answer came (from the place or from where it sent the request on; `host` is the last one asked).
 * refused: that answer was 403 or 451. Not reached: stoppedAt and the code of the failure there.
 */
async function reach(url, io = {}) {
    const now = io.now || Date.now, started = now();
    let host = new URL(url).hostname, port = Number(new URL(url).port) || 443;
    const asked = { ...io, fetch: async (at, init) => { host = new URL(at).hostname; port = Number(new URL(at).port) || 443; return (io.fetch || fetch)(at, init); } };
    const answered = (answer) => ({ url, host, reached: true, status: answer.status, refused: REFUSED.includes(answer.status), stoppedAt: null, code: null, addresses: null, tookMs: now() - started });
    try { return answered(await answerOf(url, asked)); }
    catch {
        const found = await stoppedAt(host, io, port);
        // connected, TLS and all, and no answer within the short wait: a slow line is not a place that is not reached. Asked once
        // more with the wait a setup's own request has (downloads.js), so that a setup that would work is not stopped beforehand.
        if (found.stoppedAt === 'answer') { try { return answered(await answerOf(url, { ...asked, answerMs: io.setupMs || ANSWER_TIMEOUT_MS })); } catch { /* no answer in a setup's own wait either */ } }
        return { url, host, reached: false, status: null, refused: false, ...found, tookMs: now() - started };
    }
}

/** Every place of `places` ([{ id, url }]) asked at once: [{ id, ...reach }], in the order given. */
async function reachAll(places, io = {}) {
    return Promise.all(places.map(async (place) => ({ id: place.id, ...await reach(place.url, io) })));
}

/** Where a request to the address `url` stopped: at its own host and port (443 for https, 80 for http), TLS looked at for https only. */
function stoppedAtUrl(url, io = {}) {
    const asked = new URL(url), secure = asked.protocol === 'https:';
    return stoppedAt(asked.hostname, io, Number(asked.port) || (secure ? 443 : 80), secure);
}

module.exports = { STEP_MS, reach, reachAll, stoppedAt, stoppedAtUrl };
