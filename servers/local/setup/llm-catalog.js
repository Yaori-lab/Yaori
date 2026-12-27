'use strict';
// v0.8.19.161 (the local LLM candidates of each UI language; what this PC can run is offered from the UI
// language, the chats' languages and the GPU, a switch shows every candidate; v0.8.19.195: as many as are chosen, until
// 0.8.19.194 up to three at once): the
// candidates (llm-catalog.json, made from a list of candidates by language) and what this PC's memory takes.
// Ollama installs a candidate from Hugging Face (hf.co/<repo>:<quantization>) or from its own library. A candidate it cannot
// install says why: "split" (the file is in several parts, or larger than the 50 GB a Hugging Face file can be: Ollama does not
// take a split GGUF), "search" (the list names a search page, not a file), "runtime" (Ollama cannot read the model's
// architecture), T307: "gated" (its maker made the repository gated on Hugging Face: a download asks for sign-in and the maker's
// approval, and Ollama refuses the sign-in of hf.co (Ollama issue 15661); the row and its repository stay: a server that has the
// model is matched to its row by the repository, local-llm-catalog.ts). Nothing here downloads; resolveTag asks Hugging Face which
// file is meant. Plain JavaScript, English text only.
// v0.8.19.162 : a model in several files (`split`) is installed too: its parts are downloaded,
// joined into one GGUF (llama.cpp's llama-gguf-split for a split GGUF, end to end for .partXofY) and given to Ollama as
// "akanechat/<id>" (setup-catalog-llm.js); splitFiles says which parts. A search page of the table has the repository Claude
// chose (build_llm_catalog.py CHOSEN; `searchUrl` keeps the page).
const os = require('node:os');
const path = require('node:path');
const storedFile = require('./stored-file.cjs'); // v0.8.20.14 (R10): the one entry for reading stored data
const { fetchJson } = require('./downloads.js');

const CATALOG_FILE = path.join(__dirname, 'llm-catalog.json');
const HF = 'https://huggingface.co';
/** The memory a model needs beyond its file: the context (KV cache) and the program, as a share of the file and a fixed part. */
const OVERHEAD_SHARE = 0.1;
const OVERHEAD_MIB = 1536;
/** The share of the memory a model may take: a Mac's unified memory (the GPU's default limit), a PC without a GPU (the CPU's RAM). */
const UNIFIED_SHARE = 0.75;
const CPU_SHARE = 0.5;

/** The candidates as the file has them ({ version, source, models }). */
function readCatalog(file = CATALOG_FILE, readFile) {
    const data = storedFile.requiredStoredObject(file, readFile); // v0.8.20.14 (R10): the one entry
    if (data.version !== 1 || !Array.isArray(data.models)) throw new Error(file + ' is not a catalogue of version 1.');
    return data;
}
let cached = null;
function models() { if (!cached) cached = readCatalog().models; return cached; }
function entryOf(id, list = models()) { return list.find((entry) => entry.id === id) || null; }
/**
 * T73 (R13; the review of 0.9.22.1: the shipped rows had Ollama's sizes and pages while llama-server installs Hugging Face's GGUF):
 * a shipped model's row (setup-local-llm.js's size) is the one place of what is installed for it: its GGUF (`install.gguf`: the
 * repository, the file, the maker, the original), its size (`sizeGB`: the model and its vision part), its license, and its page in
 * Ollama's library (`install.library`) for the balancer of several GPUs.
 */
function shippedOf(size, list = models()) {
    const entry = list.find((item) => item.install.builtin === size);
    if (!entry || !entry.install.gguf) throw new Error(CATALOG_FILE + ' has no shipped model ' + size + ' with its GGUF.');
    return entry;
}
/** A candidate's page in the list: a shipped model's GGUF on Hugging Face (llama-server installs it on one GPU: T73), else the page the list names. */
function pageOf(entry) { return entry.install.gguf ? HF + '/' + entry.install.gguf.repo : entry.url; }
/** The page of what Ollama pulls for a candidate: a shipped model's in Ollama's library (`install.library`: every GPU's Ollama behind the balancer), else the list's. */
function ollamaPageOf(entry) { return entry.install.library || entry.url; }
/** What a candidate downloads, as the setups say it ("22.9 GB"). */
function downloadOf(entry) { return (Math.round(entry.sizeGB * 10) / 10) + ' GB'; }

/** What Ollama pulls for a candidate ("hf.co/<repo>:<quantization>", or a library name), or null when it cannot install it. */
// v0.8.19.162: the kinds of tag, in the order they are told apart (a split one has a repo too): joined from its parts, shipped
// (setup-local-llm.js's model, its Ollama tag), one file of Hugging Face, Ollama's library.
const TAGS = Object.freeze([
    [(install) => install.reason, () => null], // T307: a candidate with a reason (gated, runtime, search) is not installed
    [(install) => install.split, (entry) => splitModelName(entry)],
    [(install) => install.builtin, (entry, install) => install.tag],
    [(install) => install.repo, (entry, install) => 'hf.co/' + install.repo + ':' + install.quant],
    [(install) => install.ollama, (entry, install) => install.ollama],
]);
function installTag(entry) {
    const install = entry && entry.install ? entry.install : {};
    const found = TAGS.find(([has]) => has(install));
    return found ? found[1](entry, install) : null;
}
const installable = (entry) => installTag(entry) !== null;
/** v0.8.19.162: the Ollama name of a model joined from its parts (Ollama cannot pull it): "akanechat/<id>". */
function splitModelName(entry) { return 'akanechat/' + entry.id; }
/** T307: a repository Hugging Face keeps gated (sign-in and its maker's approval): Ollama and the setups cannot download it. */
class GatedRepoError extends Error {
    constructor(repo) {
        super(repo + ' is gated on Hugging Face (its maker asks for sign-in and approval), so Ollama cannot download it. Choose another candidate.');
        this.repo = repo;
    }
}
/** T307: an Error (GatedRepoError) when Hugging Face says the repository is gated; when it does not answer, nothing (the download says what is wrong). */
async function refuseGated(repo, fetchImpl) {
    let info;
    try { info = await fetchJson(HF + '/api/models/' + repo, { fetchImpl, timeoutMs: 30000 }); } catch { return; }
    if (info && info.gated) throw new GatedRepoError(repo);
}
/** v0.8.19.162: Hugging Face's list of a repository's files, folders included ([{ path, size, sha256 }]); T307: refused when it is gated. */
async function repoFiles(repo, fetchImpl) {
    await refuseGated(repo, fetchImpl);
    const list = await fetchJson(HF + '/api/models/' + repo + '/tree/main?recursive=true', { fetchImpl, timeoutMs: 30000 });
    return (Array.isArray(list) ? list : []).filter((item) => item && item.type !== 'directory').map(fileOf);
}
/** v0.8.19.162: one file of Hugging Face's list: its path, size and SHA-256 (an LFS file's own). */
function fileOf(item) { return { path: String(item.path || ''), size: Number(item.lfs && item.lfs.size || item.size) || null, sha256: item.lfs && item.lfs.oid ? String(item.lfs.oid) : null }; }
/** v0.8.19.162: the GGUF files of a quantization (not a vision projector; Q4_K is not Q4_K_M). */
function quantFiles(files, quant) {
    const wanted = quant.toLowerCase();
    return files.filter((file) => /\.gguf(?:\.part\d+of\d+)?$/iu.test(file.path) && !/mmproj/iu.test(file.path))
        .filter((file) => file.path.toLowerCase().includes(wanted) && !(wanted === 'q4_k' && /q4_k_[msl]/iu.test(file.path)));
}
const GGUF_SPLIT = /-(\d{5})-of-(\d{5})\.gguf$/iu;
const PART_SPLIT = /\.part(\d+)of(\d+)$/iu;
/**
 * v0.8.19.162: the parts of a model in several files, in order: { kind: "gguf-split" (llama-gguf-split --merge) | "parts" (end to end)
 * | "single" (one file after all: Ollama pulls it), files }. All the parts of one set must be there; else an Error.
 */
async function splitFiles(entry, { fetchImpl = fetch } = {}) {
    const install = entry.install || {};
    const files = quantFiles(await repoFiles(install.repo, fetchImpl), install.quant);
    if (!files.length) throw new Error(install.repo + ' has no GGUF file of ' + install.quant + '.');
    if (files.length === 1) return { kind: 'single', files };
    const kind = files.every((file) => GGUF_SPLIT.test(file.path)) ? 'gguf-split' : files.every((file) => PART_SPLIT.test(file.path)) ? 'parts' : null;
    if (!kind) throw new Error(install.repo + ' has several files of ' + install.quant + ' that are not the parts of one file: ' + files.map((file) => file.path).join(', ') + '.');
    const pattern = kind === 'gguf-split' ? GGUF_SPLIT : PART_SPLIT;
    const numbered = files.map((file) => { const match = pattern.exec(file.path); return { ...file, no: Number(match[1]), of: Number(match[2]) }; }).sort((a, b) => a.no - b.no);
    const of = numbered[0].of;
    if (numbered.length !== of || numbered.some((file, index) => file.of !== of || file.no !== index + 1)) throw new Error(install.repo + ': the parts of ' + install.quant + ' are not all there (' + numbered.map((file) => file.path).join(', ') + ').');
    return { kind, files: numbered.map(({ no: _no, of: _of, ...file }) => file) };
}

/**
 * The memory a model may take on this PC (MiB): the GPUs' own memory together (Ollama spreads a model over them; v0.8.19.195:
 * every maker's, until 0.8.19.194 NVIDIA's only), else a Mac's unified memory (Apple silicon), else the CPU's RAM.
 * { kind: "gpu" | "unified" | "gpuUnknown" | "cpu", budgetMiB, systemMiB, gpuMiB }: "gpuUnknown", GPUs whose memory the system
 * does not say (the RAM's share is the guide then).
 */
function memoryOf({ platform = process.platform, arch = process.arch, gpus = [], totalBytes = os.totalmem() } = {}) {
    const systemMiB = Math.round(totalBytes / 1048576);
    const list = Array.isArray(gpus) ? gpus : [];
    const gpuMiB = list.reduce((sum, gpu) => sum + (Number.isFinite(gpu && gpu.memoryMiB) ? gpu.memoryMiB : 0), 0);
    return memoryKind({ platform, arch, gpuMiB, systemMiB, anyGpu: list.length > 0 });
}
/** v0.8.19.195: memoryOf's answer by what is known: the GPUs' memory, Apple's unified memory, GPUs of unknown memory, the CPU. */
function memoryKind({ platform, arch, gpuMiB, systemMiB, anyGpu }) {
    if (gpuMiB > 0) return { kind: 'gpu', budgetMiB: gpuMiB, systemMiB, gpuMiB };
    if (platform === 'darwin' && arch === 'arm64') return { kind: 'unified', budgetMiB: Math.round(systemMiB * UNIFIED_SHARE), systemMiB, gpuMiB: 0 };
    return { kind: anyGpu ? 'gpuUnknown' : 'cpu', budgetMiB: Math.round(systemMiB * CPU_SHARE), systemMiB, gpuMiB: 0 };
}
/** The memory a candidate needs (MiB): its file (GB as Hugging Face counts them) and the overhead. */
function needMiB(entry) { return Math.ceil((entry.sizeGB * 1e9 / 1048576) * (1 + OVERHEAD_SHARE) + OVERHEAD_MIB); }
function fits(entry, memory) { return Boolean(memory) && needMiB(entry) <= memory.budgetMiB; }

/** The candidates for a screen: each with its tag (or why it cannot be installed here) and whether this PC's memory takes it. */
function forWindow(memory, list = models()) {
    return list.map((entry) => {
        const tag = installTag(entry);
        return { id: entry.id, builtin: entry.install.builtin /* v0.8.19.162: setup-local-llm.js's size */, name: entry.name, sizeGB: entry.sizeGB, tier: entry.tier, languages: entry.languages, url: pageOf(entry), license: entry.license,
            culture: entry.culture, refusal: entry.refusal, notes: entry.notes,
            // v0.8.19.195: "prc", a model as released by a Chinese company (trained under the Chinese state's censorship): never recommended, last of all
            censorship: entry.censorship,
            // v0.8.19.167: the keys of those texts in the setup's dictionaries (i18n/<lang>.json catalogText_*): the page shows them in its language
            licenseKey: entry.licenseKey, cultureKey: entry.cultureKey, refusalKey: entry.refusalKey, notesKey: entry.notesKey, ...(tag ? { tag } : { reason: entry.install.reason }), needMiB: needMiB(entry), fits: fits(entry, memory) };
    });
}

/**
 * The file Ollama is to pull: Hugging Face's list of the repository's files, the GGUF files of the quantization (not a vision
 * projector). One file: its tag; none: an Error; a file in parts: an Error (Ollama does not take them). When Hugging Face does
 * not answer, the tag of the list (Ollama asks Hugging Face itself and says what is wrong).
 */
async function resolveTag(entry, { fetchImpl = fetch, log = () => {} } = {}) {
    const install = entry.install || {};
    if (!install.repo || install.split) return installTag(entry); // v0.8.19.162: a split one is joined, not pulled
    let files;
    try { files = await repoFiles(install.repo, fetchImpl); } // v0.8.19.162: with the folders' files
    catch (error) { if (error instanceof GatedRepoError) throw error; log('Note: Hugging Face did not list the files of ' + install.repo + ' (' + error.message + '); Ollama is asked for ' + install.quant + '.'); return installTag(entry); }
    const ggufs = files.map((file) => file.path).filter((name) => /\.gguf(?:\.part\d+of\d+)?$/iu.test(name) && !/mmproj/iu.test(name));
    const matching = quantFiles(files, install.quant).map((file) => file.path);
    if (matching.some((name) => /-\d{5}-of-\d{5}\.gguf$|\.part\d+of\d+$/iu.test(name))) throw new Error(install.repo + ' has ' + install.quant + ' in several files, which Ollama does not take.');
    if (!matching.length) throw new Error(install.repo + ' has no GGUF file of ' + install.quant + ' (it has: ' + (ggufs.join(', ') || 'none') + ').');
    if (matching.length === 1) return 'hf.co/' + install.repo + ':' + install.quant;
    return 'hf.co/' + install.repo + ':' + matching.sort((a, b) => a.length - b.length)[0];
}

module.exports = { GatedRepoError, refuseGated, splitModelName, repoFiles, quantFiles, splitFiles, CATALOG_FILE, OVERHEAD_SHARE, OVERHEAD_MIB, UNIFIED_SHARE, CPU_SHARE, readCatalog, models, entryOf, shippedOf, pageOf, ollamaPageOf, downloadOf, installTag, installable, memoryOf, needMiB, fits, forWindow, resolveTag };
