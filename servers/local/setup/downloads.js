'use strict';
// v0.8.15.173 (placing the stable-diffusion.cpp build and a model is scripted): the downloads behind setup-local-image.js.
// Nothing here guesses a URL: sd-release.js asks GitHub's API where the latest release's files are, and model-catalog.js
// asks Hugging Face's API for each file's size and SHA-256. This module only fetches JSON, downloads a file to disk
// (resuming a partial file, checking the size and the SHA-256 when known) and unpacks a ZIP with what the OS has (tar on
// Windows 10+, unzip or python3 on Linux). Plain JavaScript, English console text only.
//
// v0.8.15.175 (a report: the browser downloaded 25% in 4 minutes, the script 5% in 13; curl measured 1.4 MB/s
// by default and 2.9 MB/s over IPv4 alone, Node's fetch 0.45 MB/s): a big file is downloaded with the OS's curl when it is
// there (Windows 10 1803+ and most Linux ship it) — IPv4 first (-4; IPv6 was the slow road), resumed, retried, and a file
// of 256 MB or more in four Range segments at once (one connection was still half the browser's speed). Without curl,
// Node's fetch is used with IPv4 first (dns.setDefaultResultOrder) and a watchdog: no data for 60 s cuts the connection
// and continues from the bytes on disk (until 175 it waited for ever). Progress carries the speed and the time left.
//
// T274 (an update's ZIP was not downloaded on a PC whose browser and plain curl got it; the reason was not kept): when curl fails,
// the download goes on with Node's fetch from the bytes on disk, and both failures are said; the checked file that cannot get its
// name at once (a program such as an antivirus holding the new file: EPERM, EBUSY or EACCES) is tried again after a moment.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const dns = require('node:dns');
const childProcess = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { Readable, Transform } = require('node:stream');

try { dns.setDefaultResultOrder('ipv4first'); } catch { /* an old Node without it keeps its order */ }

const { HELD_CODES } = require('./stored-file.cjs');
const USER_AGENT = 'Yaori-LocalServers-setup';
/** A file of this size or more is taken in SEGMENTS ranges at once (when curl does the download and the size is known). */
const SEGMENT_MIN_BYTES = 256 * 1024 * 1024;
const SEGMENTS = 4;
const DEFAULT_STALL_MS = 60000;
const DEFAULT_RETRIES = 5;
const RENAME_RETRIES = 5;
const RENAME_WAIT_MS = 1000;

/** GET a JSON document (GitHub's or Hugging Face's API); an Error names the URL and the HTTP status. */
/** v0.8.19.162: fetch, its failure said with its cause and the address ("fetch failed" alone said nothing). */
async function fetchOrSay(fetchImpl, url, init) {
    try { return await fetchImpl(url, init); }
    catch (error) { throw new Error('GET ' + url + ': ' + require('./local-server-setup.js').fetchFailure(error), { cause: error }); }
}
/** How long a request of a setup waits for its answer (reach.js waits as long before it says a place that is connected to gives no answer). */
const ANSWER_TIMEOUT_MS = 30000;
async function fetchJson(url, { fetchImpl = fetch, headers = {}, timeoutMs = ANSWER_TIMEOUT_MS } = {}) {
    const response = await fetchOrSay(fetchImpl, url, { headers: { accept: 'application/json', 'user-agent': USER_AGENT, ...headers }, signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
    const text = await response.text();
    if (!response.ok) throw Object.assign(new Error('GET ' + url + ': HTTP ' + response.status + (text ? ': ' + text.slice(0, 200) : '')), { status: response.status });
    try { return JSON.parse(text); } catch { throw new Error('GET ' + url + ': the answer is not JSON'); }
}

/** Bytes as "1.2 GB" / "335 MB" for the log. */
function formatBytes(bytes) {
    if (!Number.isFinite(bytes)) return '?';
    if (bytes >= 1e9) return (bytes / 1e9).toFixed(2) + ' GB';
    if (bytes >= 1e6) return Math.round(bytes / 1e6) + ' MB';
    if (bytes >= 1e3) return Math.round(bytes / 1e3) + ' kB';
    return bytes + ' B';
}

/** "4.1 MB/s" / "450 kB/s". */
function formatRate(bytesPerSecond) {
    if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '?';
    if (bytesPerSecond >= 1e6) return (bytesPerSecond / 1e6).toFixed(1) + ' MB/s';
    return Math.round(bytesPerSecond / 1e3) + ' kB/s';
}

/** "about 25 min left" / "about 40 s left" / "" when unknown. */
function formatLeft(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '';
    if (seconds >= 3600) return 'about ' + (seconds / 3600).toFixed(1) + ' h left';
    if (seconds >= 60) return 'about ' + Math.ceil(seconds / 60) + ' min left';
    return 'about ' + Math.max(1, Math.round(seconds)) + ' s left';
}

/**
 * The progress of one download as the setup shows it: a line into the log every 5% of the file and at least every
 * `atLeastMs` (so a slow line is seen moving), and a live line (`live`, ended with CR: the window shows it in the
 * message area, a terminal overwrites it) every second, both with the speed and the time left.
 */
function progressLogger(log, { live = (text) => process.stdout.write(text + '\r'), name = '', every = 0.05, atLeastMs = 60000, now = Date.now } = {}) {
    let lastShown = 0;
    let lastTime = 0;
    let lastLive = 0;
    return (received, total, info = {}) => {
        const text = progressText(received, total, info.bytesPerSecond);
        const time = now();
        if (live && time - lastLive >= 1000) {
            lastLive = time;
            live('  ' + (name ? name + ': ' : '') + text);
        }
        const step = total ? received - lastShown >= total * every : false;
        if (step || (lastTime && time - lastTime >= atLeastMs && received > lastShown)) {
            lastShown = received;
            lastTime = time;
            log('  ' + text);
        } else if (!lastTime) lastTime = time;
    };
}

/** A line of progressLogger: how far ("42% of 1.2 GB", or the bytes when the size is not known), then the speed and the time left. */
function progressText(received, total, rate) {
    const moving = Number.isFinite(rate) && rate > 0;
    const detail = moving ? ' (' + formatRate(rate) + (total ? ', ' + formatLeft((total - received) / rate) : '') + ')' : '';
    return (total ? Math.floor(received / total * 100) + '% of ' + formatBytes(total) : formatBytes(received)) + detail;
}

/** The OS's curl ("curl.exe" on Windows, "curl" elsewhere), or null when there is none. */
function findCurl(platform, { which = null } = {}) {
    const name = platform === 'win32' ? 'curl.exe' : 'curl';
    const found = which ? which(name) : require('./local-server-setup.js').onPath(name, undefined, platform); // T73 (R13): the one way
    return found ? name : null;
}

/** Runs a command; resolves to { code, stderr }. */
function runCommand(command, args, { spawnImpl = childProcess.spawn } = {}) {
    return new Promise((resolve) => {
        let child;
        try { child = spawnImpl(command, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true }); }
        catch (error) { resolve({ code: -1, stderr: error && error.message ? error.message : String(error) }); return; }
        let stderr = '';
        if (child.stderr) child.stderr.on('data', (chunk) => { stderr += String(chunk); if (stderr.length > 4000) stderr = stderr.slice(-4000); });
        child.on('error', (error) => resolve({ code: -1, stderr: error.message }));
        child.on('close', (code) => resolve({ code: code === null ? -1 : code, stderr }));
    });
}

const sizeOf = (file, fsImpl) => { try { return fsImpl.statSync(file).size; } catch { return 0; } };

/** Appends `from` to `to` (streams), then removes `from`. */
async function appendFile(from, to, fsImpl) {
    await pipeline(fsImpl.createReadStream(from), fsImpl.createWriteStream(to, { flags: 'a' }));
    fsImpl.rmSync(from, { force: true });
}

/** SHA-256 of a file on disk. */
async function fileSha256(file, fsImpl = fs) {
    const hash = crypto.createHash('sha256');
    await pipeline(fsImpl.createReadStream(file), new Transform({ transform(chunk, _enc, done) { hash.update(chunk); done(); } }));
    return hash.digest('hex');
}

/** A rate from the last ~10 s of samples. */
class RateMeter {
    constructor(now = Date.now) { this.now = now; this.samples = []; }
    add(bytes) {
        const time = this.now();
        this.samples.push({ time, bytes });
        while (this.samples.length > 2 && time - this.samples[0].time > 10000) this.samples.shift();
    }
    get bytesPerSecond() {
        if (this.samples.length < 2) return NaN;
        const first = this.samples[0], last = this.samples[this.samples.length - 1];
        const seconds = (last.time - first.time) / 1000;
        return seconds > 0 ? (last.bytes - first.bytes) / seconds : NaN;
    }
}

/** T307: seconds curl waits for a server to answer a connection (its own default is 300: a server that never answers held a setup for hours). */
const CONNECT_TIMEOUT_S = 30;
const curlBaseArgs = (headers, retries, stallMs) => ['-L', '-sS', '--fail', '--connect-timeout', String(CONNECT_TIMEOUT_S), '--retry', String(retries), '--retry-all-errors', '--retry-delay', '2', '--speed-time', String(Math.max(1, Math.round(stallMs / 1000))), '--speed-limit', '1024', '-A', USER_AGENT, ...Object.entries(headers).flatMap(([key, value]) => ['-H', key + ': ' + value])];

/**
 * One curl run, IPv4 first: when curl cannot resolve or connect over IPv4 (exit 6 / 7, T307: or 28 while connecting), once more
 * without -4. Resolves to { code, stderr }.
 */
async function runCurl(curl, args, { spawnImpl, ipv4 = true }) {
    const first = await runCommand(curl, ipv4 ? ['-4', ...args] : args, { spawnImpl });
    const noConnection = first.code === 6 || first.code === 7 || (first.code === 28 && /failed to connect|connection timed out/iu.test(first.stderr || ''));
    if (ipv4 && noConnection) return runCommand(curl, args, { spawnImpl }); // a download that stalled (28 too) is not run again here
    return first;
}

/**
 * The download with curl: `segments` ranges at once into `dest.part0..N-1` (each continued from what is on disk), then
 * joined into `dest.part` while the SHA-256 is computed. With one segment (a small file, or a size that is not known) a
 * plain resumed download (-C -) into `dest.part`. Resolves to { received, resumed, hash }.
 */
async function downloadWithCurl(curl, url, dest, { expectedSize, headers, fsImpl, spawnImpl, segments, retries, stallMs, onProgress, progressIntervalMs, now, sleep }) {
    const part = dest + '.part';
    const base = curlBaseArgs(headers, retries, stallMs);
    const meter = new RateMeter(now);
    let resumed = false;
    // A736-02: a .part left (fetch's after curl failed, or a join that stopped) is the start of the file: continued in one stream, and
    // the segment files it does not continue are removed first, so that what is left on the disk is only what is continued
    const continuing = sizeOf(part, fsImpl) > 0;
    if (continuing) dropSegments(dest, fsImpl);
    const count = continuing ? 1 : segmentCount(expectedSize, segments);
    const files = count > 1 ? Array.from({ length: count }, (_, i) => dest + '.part' + i) : [part];
    const total = expectedSize;
    let stop = false;
    const report = () => {
        let received = 0;
        for (const file of files) received += sizeOf(file, fsImpl) + sizeOf(file + '.new', fsImpl);
        meter.add(received);
        onProgress(received, total, { bytesPerSecond: meter.bytesPerSecond });
    };
    const ticker = (async () => { while (!stop) { await sleep(progressIntervalMs); if (!stop) report(); } })();
    try {
        if (count === 1) {
            const have = sizeOf(part, fsImpl);
            if (expectedSize !== null && have > expectedSize) fsImpl.rmSync(part, { force: true });
            resumed = sizeOf(part, fsImpl) > 0;
            const result = await runCurl(curl, [...base, '-C', '-', '-o', part, url], { spawnImpl });
            if (result.code !== 0) throw Object.assign(new Error('curl could not download ' + url + ' (exit ' + result.code + (result.stderr.trim() ? ': ' + result.stderr.trim().split('\n').pop() : '') + ').'), { code: result.code });
        } else {
            let appending = Promise.resolve();
            const jobs = files.map(async (file, i) => {
                const { start, end } = segmentRange(expectedSize, i, count);
                const length = end - start + 1;
                const fresh = file + '.new';
                fsImpl.rmSync(fresh, { force: true });
                let have = sizeOf(file, fsImpl);
                if (have > length) { fsImpl.rmSync(file, { force: true }); have = 0; }
                if (have > 0) resumed = true;
                if (have === length) return;
                const result = await runCurl(curl, [...base, '-r', (start + have) + '-' + end, '-o', fresh, url], { spawnImpl });
                if (result.code !== 0) throw Object.assign(new Error('curl could not download ' + url + ' (segment ' + (i + 1) + ' of ' + count + ', exit ' + result.code + (result.stderr.trim() ? ': ' + result.stderr.trim().split('\n').pop() : '') + ').'), { code: result.code });
                if (have > 0) { // A736-02: one append at a time, so that at most one segment is on the disk twice (disk-space.js peakOf)
                    const turn = appending.then(() => appendFile(fresh, file, fsImpl));
                    appending = turn.catch(() => {});
                    await turn;
                } else await renameWhenFree(fresh, file, { fsImpl, sleep });
                const got = sizeOf(file, fsImpl);
                if (got !== length) { fsImpl.rmSync(file, { force: true }); throw new Error(url + ': segment ' + (i + 1) + ' of ' + count + ' is ' + got + ' bytes; ' + length + ' were expected. It was removed; run the setup again.'); }
            });
            // A736-02: every segment's curl ended before a failure is said, so that nothing writes into the segment files when fetch
            // takes the file in their place (transferBy removes them)
            const failed = (await Promise.allSettled(jobs)).find((job) => job.status === 'rejected');
            if (failed) throw failed.reason;
            for (const file of files) await appendFile(file, part, fsImpl);
        }
    } finally { stop = true; await ticker; }
    report();
    return { received: sizeOf(part, fsImpl), resumed, hash: await fileSha256(part, fsImpl), segments: count }; // A736-02: the segments it took (1 when it continued a .part)
}

/** Where the fetch download continues in `part`: the bytes on disk, or 0 (the part removed) when it is longer than the known size. */
function fetchOffset(part, expectedSize, fsImpl) {
    const offset = sizeOf(part, fsImpl);
    if (expectedSize !== null && offset > expectedSize) { fsImpl.rmSync(part, { force: true }); return 0; }
    return offset;
}

/** The stall watchdog of one attempt: `arm` (again at each chunk) aborts `controller` after `stallMs` without data; `clear` stops it. */
function stallWatchdog(controller, stallMs) {
    let timer = null;
    return {
        arm() { if (timer) clearTimeout(timer); timer = setTimeout(() => controller.abort(new Error('no data for ' + Math.round(stallMs / 1000) + ' s')), stallMs); },
        clear() { clearTimeout(timer); },
    };
}

/**
 * The first answer of one attempt, with what it means for `part`: a Range request answered 206 continues it; 200 (the
 * whole file) or 416 (the range not satisfiable, asked once more without it) starts it over. Resolves to
 * { response, offset, continued }.
 */
async function openTransfer(url, part, offset, request, { fetchImpl, headers, fsImpl }) {
    const response = await fetchImpl(url, request);
    if (offset === 0) return { response, offset, continued: false };
    if (response.status === 206) return { response, offset, continued: true };
    if (response.status === 200) { fsImpl.rmSync(part, { force: true }); return { response, offset: 0, continued: false }; }
    if (response.status === 416) {
        fsImpl.rmSync(part, { force: true });
        return { response: await fetchImpl(url, { ...request, headers: { 'user-agent': USER_AGENT, ...headers } }), offset: 0, continued: false };
    }
    return { response, offset, continued: false };
}

/** An answer that cannot be downloaded (an HTTP error, no body) is an Error marked `final`: another attempt would not help. */
async function checkTransferResponse(url, response) {
    if (!response.ok) { const text = await response.text().catch(() => ''); throw Object.assign(new Error('GET ' + url + ': HTTP ' + response.status + (text ? ': ' + text.slice(0, 200) : '')), { status: response.status, final: true }); }
    if (!response.body) throw Object.assign(new Error('GET ' + url + ': no body'), { final: true });
}

/** The size of the whole file: the known size, else the answer's content-length plus the bytes already on disk, else null. */
function transferTotal(expectedSize, response, offset) {
    if (expectedSize !== null) return expectedSize;
    const length = Number(response.headers.get('content-length'));
    return Number.isFinite(length) && length > 0 ? length + offset : null;
}

/** Writes the answer's body into `part` (appended when continued), re-arming the watchdog and reporting progress at each chunk. Resolves to the bytes in `part`. */
async function writeBody(response, part, { offset, continued, total, watchdog, meter, onProgress, fsImpl }) {
    let received = offset;
    const counter = new Transform({ transform(chunk, _enc, done) { received += chunk.length; watchdog.arm(); meter.add(received); onProgress(received, total, { bytesPerSecond: meter.bytesPerSecond }); done(null, chunk); } });
    await pipeline(Readable.fromWeb(response.body), counter, fsImpl.createWriteStream(part, { flags: continued ? 'a' : 'w' }));
    return received;
}

/** The Error when the last attempt failed: the stall's reason when the watchdog cut it, else the attempt's error. */
function gaveUpError(url, retries, controller, error) {
    const reason = controller.signal.aborted && controller.signal.reason ? controller.signal.reason.message : (error && error.message ? error.message : String(error));
    return new Error('GET ' + url + ': gave up after ' + (retries + 1) + ' attempts (' + reason + '). What was received is kept; run the setup again to continue.');
}

/** The opening of one attempt from the bytes on disk: the request (a Range one when there are some), its checked answer and the size of the whole file. Resolves to { response, offset, continued, total }. */
async function openAttempt(url, part, controller, watchdog, { fetchImpl, expectedSize, headers, fsImpl }) {
    const onDisk = fetchOffset(part, expectedSize, fsImpl);
    const request = { headers: { 'user-agent': USER_AGENT, ...headers, ...(onDisk > 0 ? { range: 'bytes=' + onDisk + '-' } : {}) }, redirect: 'follow', signal: controller.signal };
    watchdog.arm();
    const { response, offset, continued } = await openTransfer(url, part, onDisk, request, { fetchImpl, headers, fsImpl });
    await checkTransferResponse(url, response);
    return { response, offset, continued, total: transferTotal(expectedSize, response, offset) };
}

/**
 * The download with Node's fetch (no curl on this PC): `dest.part` continued with a Range request when the server allows
 * it (HTTP 206), else started over; no data for `stallMs` cuts the connection and the next attempt continues from the
 * bytes on disk (`retries` attempts). Resolves to { received, resumed, hash }.
 */
async function downloadWithFetch(url, dest, settings) {
    const { fsImpl, retries, stallMs, onProgress, now, sleep } = settings;
    const part = dest + '.part';
    const meter = new RateMeter(now);
    let resumed = false;
    for (let attempt = 0; ; attempt++) {
        const controller = new AbortController();
        const watchdog = stallWatchdog(controller, stallMs);
        try {
            const { response, offset, continued, total } = await openAttempt(url, part, controller, watchdog, settings);
            if (continued) resumed = true;
            const received = await writeBody(response, part, { offset, continued, total, watchdog, meter, onProgress, fsImpl });
            watchdog.clear();
            return { received, resumed, hash: await fileSha256(part, fsImpl) };
        } catch (error) {
            watchdog.clear();
            if (error && error.final) throw error;
            if (attempt >= retries) throw gaveUpError(url, retries, controller, error);
            await sleep(2000);
        }
    }
}

/** How many ranges curl takes at once: `segments` for a file of SEGMENT_MIN_BYTES or more whose size is known, else 1. */
function segmentCount(expectedSize, segments) {
    return expectedSize !== null && expectedSize >= SEGMENT_MIN_BYTES ? segments : 1;
}

/** The settings both downloads (curl's and fetch's) use, with their defaults. */
function transferSettings({ expectedSize = null, headers = {}, fsImpl = fs, retries = DEFAULT_RETRIES, stallMs = DEFAULT_STALL_MS, onProgress = () => {}, now = Date.now, sleep = require('./local-server-setup.js').delay }) {
    return { expectedSize, headers, fsImpl, retries, stallMs, onProgress, now, sleep };
}

/**
 * Which download this is: the OS's curl (`curl`: its command, null for none, undefined to look) as `command`, or Node's
 * fetch when `command` is null; with the settings that only one of the two uses.
 */
function downloadMethod({ curl, which = null, platform = process.platform, fetchImpl = fetch, spawnImpl = childProcess.spawn, segments = SEGMENTS, progressIntervalMs = 1000 }) {
    const command = curl === undefined ? findCurl(platform, { which }) : curl;
    return { command, fetchImpl, spawnImpl, segments, progressIntervalMs };
}

/** The downloaded `part` against the known size and SHA-256: a mismatch removes it and is an Error. */
function checkDownloaded(url, part, result, { expectedSize, sha256, fsImpl }) {
    if (expectedSize !== null && result.received !== expectedSize) { fsImpl.rmSync(part, { force: true }); throw new Error(url + ': the file is ' + result.received + ' bytes; ' + expectedSize + ' were expected. It was removed; run the setup again.'); }
    if (sha256 && result.hash !== sha256.toLowerCase()) { fsImpl.rmSync(part, { force: true }); throw new Error(url + ': the file\'s SHA-256 ' + result.hash + ' is not the published ' + sha256 + '. It was removed; run the setup again.'); }
}

/**
 * Downloads `url` to `dest` (through `dest + '.part'`, resuming what an earlier run left). The size (when `expectedSize`
 * is known) and the SHA-256 (when `sha256` is known) are checked before the file gets its name; a mismatch removes it
 * and is an Error. `onProgress(received, total, { bytesPerSecond })` is called as data arrives. With the OS's curl
 * (`curl`: its command, null for none, undefined to look) the download is curl's — see downloadWithCurl — else fetch's;
 * when curl fails, fetch's (transferBy). Resolves to { bytes, sha256, resumed, method, segments, curlFailed, renameRetries }.
 */
async function downloadFile(url, dest, options = {}) {
    const transfer = transferSettings(options);
    transfer.fsImpl.mkdirSync(path.dirname(dest), { recursive: true });
    const part = dest + '.part';
    const method = downloadMethod(options);
    const settings = { ...transfer, ...method };
    const { result, curlFailed } = await transferBy(method, url, dest, settings);
    checkDownloaded(url, part, result, { expectedSize: transfer.expectedSize, sha256: options.sha256, fsImpl: transfer.fsImpl });
    const renameRetries = await renameWhenFree(part, dest, transfer);
    const byCurl = Boolean(method.command) && !curlFailed;
    return { bytes: result.received, sha256: result.hash, resumed: result.resumed, method: byCurl ? 'curl' : 'fetch', segments: byCurl ? result.segments : 1, curlFailed, renameRetries };
}

/** A736-02: the segment files of `dest` (.partN, and .partN.new a curl left) removed: when the file is taken in one stream from its .part, nothing continues them. */
function dropSegments(dest, fsImpl) {
    let names;
    try { names = fsImpl.readdirSync(path.dirname(dest)); } catch { return; } // no folder: none
    for (const name of names) if (['segment', 'new'].includes(leftOf(path.basename(dest), name))) fsImpl.rmSync(path.join(path.dirname(dest), name), { force: true });
}
/**
 * A736-02, the one rule of the names a download of the file named `base` leaves beside it: 'part' (<base>.part, continued), 'segment'
 * (<base>.part0.., continued while it is taken in segments), 'new' (<base>.part0.new..: what a segment's curl wrote, never continued);
 * null for a name of another file. ollama-blobs.js notContinued keeps by it.
 */
function leftOf(base, name) {
    if (!name.startsWith(base + '.part')) return null;
    const rest = name.slice(base.length + 5);
    if (rest === '') return 'part';
    if (/^\d+$/u.test(rest)) return 'segment';
    return /^\d+\.new$/u.test(rest) ? 'new' : null;
}
/** The bytes `start`..`end` of segment `i` of `count` of a file of `size` bytes (the one rule of the split; disk-space.js peakOf counts by it). */
function segmentRange(size, i, count) {
    const start = Math.floor(size * i / count);
    return { start, end: i === count - 1 ? size - 1 : Math.floor(size * (i + 1) / count) - 1 };
}

/**
 * T274: the transfer: curl's when there is curl, and when curl fails (its TLS, its connection, its arguments), Node's fetch from the
 * bytes on disk; without curl, fetch's. Resolves to { result, curlFailed } (curl's error when fetch did it in curl's place); when
 * both fail, the Error says both.
 */
async function transferBy(method, url, dest, settings) {
    if (!method.command) return { result: await downloadWithFetch(url, dest, settings), curlFailed: null };
    try { return { result: await downloadWithCurl(method.command, url, dest, settings), curlFailed: null }; }
    catch (curlError) {
        dropSegments(dest, settings.fsImpl || fs); // A736-02: fetch takes the file in one stream, from the .part: the segment files are not continued
        try { return { result: await downloadWithFetch(url, dest, settings), curlFailed: curlError.message }; }
        catch (fetchError) { throw new Error(curlError.message + ' Then with Node\'s fetch: ' + fetchError.message, { cause: fetchError }); }
    }
}

/**
 * T274: the checked `part` gets its name. A file held by another program for a moment (an antivirus reading the new file: EPERM,
 * EBUSY or EACCES on Windows) is tried again after RENAME_WAIT_MS, up to RENAME_RETRIES times. Resolves to the times it waited.
 */
async function renameWhenFree(part, dest, { fsImpl, sleep = require('./local-server-setup.js').delay }) {
    for (let attempt = 0; ; attempt++) {
        try { fsImpl.renameSync(part, dest); return attempt; }
        catch (error) {
            if (!HELD_CODES.has(error && error.code) || attempt >= RENAME_RETRIES) throw error;
            await sleep(RENAME_WAIT_MS);
        }
    }
}

/**
 * What unpacks a ZIP on this PC: tar (Windows 10 and later ship bsdtar, which reads ZIPs), else unzip, else python3's
 * zipfile. { command, args } for `zip` into `dir`, or null when none is there.
 */
function zipExtractor(platform, zip, dir, { which = (name) => require('./local-server-setup.js').onPath(name, undefined, platform) } = {}) {
    if (platform === 'win32') return which('tar') ? { command: 'tar', args: ['-xf', zip, '-C', dir] } : null;
    if (which('unzip')) return { command: 'unzip', args: ['-o', '-q', zip, '-d', dir] };
    if (which('python3')) return { command: 'python3', args: ['-m', 'zipfile', '-e', zip, dir] };
    if (which('tar')) return { command: 'tar', args: ['-xf', zip, '-C', dir] };
    return null;
}

/** The first file named one of `names` under `dir` (recursively, shallowest first), or null. */
function findFile(dir, names, { fsImpl = fs, maxDepth = 4 } = {}) {
    const queue = [{ dir, depth: 0 }];
    while (queue.length) {
        const { dir: current, depth } = queue.shift();
        let entries;
        try { entries = fsImpl.readdirSync(current, { withFileTypes: true }); } catch { continue; }
        for (const entry of entries) if (entry.isFile() && names.includes(entry.name)) return path.join(current, entry.name);
        if (depth < maxDepth) for (const entry of entries) if (entry.isDirectory()) queue.push({ dir: path.join(current, entry.name), depth: depth + 1 });
    }
    return null;
}

module.exports = { ANSWER_TIMEOUT_MS /* T329 */, USER_AGENT, SEGMENT_MIN_BYTES, SEGMENTS, segmentCount, segmentRange, leftOf, fetchJson, formatBytes, formatRate, formatLeft, progressLogger, findCurl, fileSha256, downloadFile, zipExtractor, findFile, renameWhenFree };
