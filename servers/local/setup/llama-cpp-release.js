'use strict';
// v0.8.19.162 (a candidate in several files is installed too): llama.cpp's llama-gguf-split (an outside
// program, MIT License) from llama.cpp's official releases, to join the parts of a split GGUF into one file that Ollama can take
// (`llama-gguf-split --merge <first part> <file>`). GitHub's API says what the latest release holds; its CPU build for this PC's
// OS and processor is taken (the release workflow's names: llama-<tag>-bin-win-cpu-x64.zip, -bin-ubuntu-x64.zip or .tar.gz,
// -bin-macos-arm64.zip or .tar.gz), checked against the SHA-256 GitHub gives, unpacked into servers/local/llama-cpp/<tag>/ and
// kept there for the next time. When no file fits, that is said. Plain JavaScript, English console text only.
const fs = require('node:fs');
const path = require('node:path');
const { fetchJson, downloadFile, zipExtractor, findFile, formatBytes, progressLogger } = require('./downloads.js');

const REPO = 'ggml-org/llama.cpp';
const RELEASES_API = 'https://api.github.com/repos/' + REPO + '/releases/latest';
const RELEASES_PAGE = 'https://github.com/' + REPO + '/releases';
/** The program's file name on each OS (T157: llama-server too, which runs Krea 2's content filter on the CPU). */
const programFile = (program, platform) => program + (platform === 'win32' ? '.exe' : '');
const BUILDS = Object.freeze({ 'win32-x64': 'win-cpu-x64', 'win32-arm64': 'win-cpu-arm64', 'linux-x64': 'ubuntu-x64', 'linux-arm64': 'ubuntu-arm64', 'darwin-arm64': 'macos-arm64', 'darwin-x64': 'macos-x64' });

/** The latest release: { tag, assets: [{ name, size, url, sha256 }] }. */
async function latestRelease({ fetchImpl = fetch } = {}) {
    const json = await fetchJson(RELEASES_API, { fetchImpl });
    const assets = (Array.isArray(json.assets) ? json.assets : []).filter((a) => a && typeof a.name === 'string' && typeof a.browser_download_url === 'string')
        .map((a) => ({ name: a.name, size: Number(a.size) || null, url: a.browser_download_url, sha256: /^sha256:[0-9a-f]{64}$/u.test(String(a.digest || '')) ? String(a.digest).slice(7) : null }));
    if (!json.tag_name || !assets.length) throw new Error(RELEASES_API + ': the latest release names no files (' + RELEASES_PAGE + ')');
    return { tag: String(json.tag_name), assets };
}

/** The release's CPU build for this PC (a .zip first, else a .tar.gz); an Error when there is none. */
function chooseAsset(release, { platform, arch }) {
    const build = BUILDS[platform + '-' + arch];
    if (!build) throw new Error('llama.cpp publishes no build for ' + platform + ' ' + arch + ' (' + RELEASES_PAGE + ').');
    const named = (ext) => release.assets.find((a) => new RegExp('^llama-.+-bin-' + build + ext + '$', 'u').test(a.name));
    const asset = named('\\.zip') || named('\\.tar\\.gz');
    if (!asset) throw new Error('llama.cpp release ' + release.tag + ' has no file for ' + build + ' (' + RELEASES_PAGE + ').');
    return asset;
}

/** How to unpack the file: a .tar.gz with tar, a .zip as downloads.js unpacks ZIPs; null when nothing here can. */
function unpackStep(platform, file, dir, which) {
    if (file.endsWith('.tar.gz')) return which('tar') ? { command: 'tar', args: ['-xzf', file, '-C', dir] } : null;
    return zipExtractor(platform, file, dir, which ? { which } : {});
}

/** A program of the latest release's CPU build (`program`: llama-gguf-split, or llama-server: T157), downloaded and unpacked unless it is here already: { program, tag, downloaded }. */
async function installLlamaCppProgram({ program: wanted = 'llama-gguf-split', dir, platform = process.platform, arch = process.arch, fetchImpl = fetch, run, which, log = () => {}, release = null, fsImpl = fs, download = {} }) {
    const found = release || await latestRelease({ fetchImpl });
    const asset = chooseAsset(found, { platform, arch });
    const target = path.join(dir, found.tag.replace(/[^A-Za-z0-9._-]/gu, '_'));
    const name = programFile(wanted, platform);
    const already = findFile(target, [name], { fsImpl });
    if (already) { log(wanted + ' of llama.cpp ' + found.tag + ' is here: ' + already); return { program: already, tag: found.tag, downloaded: false }; }
    const program = await unpackedProgram(found, asset, target, { wanted, name, platform, fetchImpl, run, which, log, fsImpl, download });
    return { program, tag: found.tag, downloaded: true };
}

/** The release's archive downloaded into `target` and unpacked; the path of the program `name` in it (executable). */
async function unpackedProgram(found, asset, target, { wanted, name, platform, fetchImpl, run, which, log, fsImpl, download }) {
    fsImpl.mkdirSync(target, { recursive: true });
    const file = path.join(target, asset.name);
    log('Downloading llama.cpp ' + found.tag + ' (' + asset.name + (asset.size ? ', ' + formatBytes(asset.size) : '') + ') for ' + wanted + ' ...');
    await downloadFile(asset.url, file, { fetchImpl, expectedSize: asset.size, sha256: asset.sha256, fsImpl, ...download, onProgress: progressLogger(log, { name: asset.name, every: 0.1, live: download.live }) });
    const step = unpackStep(platform, file, target, which);
    if (!step || !run(step.command, step.args).ok) throw new Error('could not unpack ' + file + ' (tar, unzip or python3 is needed).');
    fsImpl.rmSync(file, { force: true });
    const program = findFile(target, [name], { fsImpl });
    if (!program) throw new Error('llama.cpp ' + found.tag + ' (' + asset.name + ') holds no ' + name + '.');
    if (platform !== 'win32') { try { fsImpl.chmodSync(program, 0o755); } catch { /* the archive's mode */ } }
    return program;
}

module.exports = { REPO, RELEASES_API, RELEASES_PAGE, programFile, BUILDS, latestRelease, chooseAsset, unpackStep, installLlamaCppProgram };
