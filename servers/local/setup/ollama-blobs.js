'use strict';
// T307: a model's files taken by Yaori and given to Ollama, so that `ollama pull` finds them all and only writes the model's name.
// Why: Ollama (from 0.34.2, transfer/redirect.go checkedDialer) dials only the first address of the server that keeps a model's
// files (Cloudflare R2, Hugging Face's CDN), so a PC whose IPv6 address does not reach that server fails every such file, while its
// manifest (dialled the usual way) and curl, browsers and Yaori's downloads (IPv4 when IPv6 does not answer) work. The manifest is
// the one `ollama pull` reads; each file it names that Ollama lacks is downloaded by downloads.js (curl, continued, its SHA-256
// checked) and handed to Ollama's own API (POST /api/blobs/<digest>), which keeps it where `ollama pull` looks. Ollama skips a file
// it has (server/download.go downloadBlob), so the pull then reads nothing more than the manifest.
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { downloadFile, progressLogger } = require('./downloads.js');

/** The servers a tag's manifest and files are read from (Hugging Face's: model-catalog.js HF, asked for when used). */
const servers = () => ({ 'registry.ollama.ai': 'https://registry.ollama.ai', 'hf.co': require('./model-catalog.js').HF });
const MODEL_LAYER = 'application/vnd.ollama.image.model'; // the GGUF among a manifest's files
const ACCEPT = 'application/vnd.docker.distribution.manifest.v2+json, application/vnd.oci.image.manifest.v1+json';

/** Where the files of `tag` are on its server: { url (of the name, before /manifests or /blobs), version }; null for another server. */
function sourceOf(tag) {
    const { where, version } = require('./disk-space.js').registryOf(tag); // R13: the one rule of a tag (asked for when used)
    const server = servers()[where[0]];
    return server ? { url: server + '/v2/' + where.slice(1).join('/'), version } : null;
}

/** The files `ollama pull <tag>` takes (its manifest's layers and config): [{ digest, size, url, model (the GGUF) }]; an Error when the server refuses. */
async function filesOf(tag, fetchImpl) {
    const source = sourceOf(tag);
    if (!source) throw new Error('the server of ' + tag + ' is not one Yaori reads');
    const response = await fetchImpl(source.url + '/manifests/' + source.version, { headers: { Accept: ACCEPT } });
    if (!response.ok) throw new Error('the manifest of ' + tag + ' was not given (HTTP ' + response.status + ')');
    const manifest = await response.json();
    if (!Array.isArray(manifest.layers)) throw new Error('the manifest of ' + tag + ' names no files');
    return [...manifest.layers, ...(manifest.config ? [manifest.config] : [])]
        .filter((file) => /^sha256:[0-9a-f]{64}$/u.test(file.digest))
        .map((file) => ({ digest: file.digest, size: file.size, url: source.url + '/blobs/' + file.digest, model: file.mediaType === MODEL_LAYER }));
}

/** Whether Ollama at `base` has the model `tag` (POST /api/show answers with the model's details). */
async function ollamaHasModel(base, tag, fetchImpl) {
    try {
        const response = await fetchImpl(base + '/api/show', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: tag }) });
        return response.ok && Boolean((await response.json()).details);
    } catch { return false; }
}

/** Whether Ollama at `base` keeps the file `digest` (HEAD /api/blobs/<digest> answers 200). */
async function ollamaHasFile(base, digest, fetchImpl) {
    const response = await fetchImpl(base + '/api/blobs/' + digest, { method: 'HEAD' }).catch(() => null);
    return Boolean(response && response.ok);
}

/** `file` handed to Ollama as the file `digest` (POST /api/blobs/<digest>; Ollama checks its SHA-256); an Error when refused. */
async function giveOllama(base, digest, file, fetchImpl) {
    const body = Readable.toWeb(fs.createReadStream(file));
    const response = await fetchImpl(base + '/api/blobs/' + digest, { method: 'POST', body, duplex: 'half', headers: { 'Content-Type': 'application/octet-stream' } });
    if (!response.ok) throw new Error('Ollama did not take ' + digest.slice(0, 19) + ' (HTTP ' + response.status + ')');
}

/**
 * Each of `files` ({ digest, size, url }) that Ollama lacks: downloaded into `workDir` (a .part continued by the next try or run),
 * up to `tries` times `wait` ms apart (`retries`: those of each download, downloads.js's when not given), handed to Ollama, then
 * removed. Resolves to the number handed; an Error (its `tries`: the downloads run for that file; `byOllama` when Ollama refused it) once tries end or Ollama refuses it.
 */
async function placeFiles(files, { base, workDir, fetchImpl, download = downloadFile, log, sleep, tries, wait, retries }) {
    let handed = 0;
    for (const file of files) {
        if (await ollamaHasFile(base, file.digest, fetchImpl)) continue;
        const dest = path.join(workDir, file.digest.replace(':', '-'));
        for (let attempt = 1; ; attempt++) {
            try {
                await download(file.url, dest, { expectedSize: file.size, sha256: file.digest.slice(7), onProgress: progressLogger(log), ...(retries === undefined ? {} : { retries }) });
                break;
            } catch (error) {
                if (attempt >= tries) throw Object.assign(error, { tries: attempt });
                log('The download broke (' + error.message + '); trying again in ' + Math.round(wait / 1000) + ' s (try ' + (attempt + 1) + ' of ' + tries + ', it continues) ...');
                await sleep(wait);
            }
        }
        await giveOllama(base, file.digest, dest, fetchImpl).catch((error) => { fs.rmSync(dest, { force: true }); throw Object.assign(error, { tries: 1, byOllama: true }); }); // not left behind
        fs.rmSync(dest, { force: true });
        handed++;
    }
    try { fs.rmdirSync(workDir); } catch { /* not there, or a file of another run left: kept */ }
    return handed;
}

/** The model `tag` made in Ollama from one GGUF it keeps (`digest`, named `name`): POST /api/create; an Error when refused. */
async function createFrom(base, tag, name, digest, fetchImpl) {
    const response = await fetchImpl(base + '/api/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: tag, files: { [name]: digest }, stream: false }) });
    const text = await response.text();
    if (!response.ok || /"error"/u.test(text)) throw new Error('Ollama could not make ' + tag + ': ' + text.slice(0, 300));
}

module.exports = { sourceOf, filesOf, ollamaHasModel, ollamaHasFile, giveOllama, placeFiles, createFrom };
