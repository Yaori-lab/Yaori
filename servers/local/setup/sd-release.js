'use strict';
// v0.8.15.173 (placing the stable-diffusion.cpp build is scripted): the stable-diffusion.cpp program from its official
// releases. GitHub's API says what the latest release holds; one of its files is chosen by this PC's OS and the backend the
// user picked (the names are the release workflow's: `sd-<tag>-bin-win-<build>-x64.zip` on Windows, with the CUDA runtime
// in `cudart-sd-bin-win-cu12-x64.zip` beside the CUDA build; `sd-<tag>-bin-Linux-Ubuntu-<ver>-<arch>[-vulkan|-rocm-<ver>].zip`
// on Linux; `sd-<tag>-bin-Darwin-macOS-<ver>-arm64.zip` on macOS (Apple silicon, its Metal build: backend "metal"; T267)).
// When no file fits, that is said (no other build is taken instead). Plain JavaScript, English console text only.
const fs = require('node:fs');
const path = require('node:path');
const { fetchJson, downloadFile, zipExtractor, findFile, formatBytes, progressLogger } = require('./downloads.js');

const REPO = 'leejet/stable-diffusion.cpp';
const RELEASES_API = 'https://api.github.com/repos/' + REPO + '/releases/latest';
const RELEASES_PAGE = 'https://github.com/' + REPO + '/releases';
// v0.8.15.177: sd-server first (the image server runs it; setup-local-image takes sd-server from the folder of what is found anyway)
// T267: macOS names its programs as Linux does (one list for both)
const UNIX_PROGRAM_NAMES = Object.freeze(['sd-server', 'sd-cli', 'sd']);
const PROGRAM_NAMES = Object.freeze({ win32: ['sd-server.exe', 'sd-cli.exe', 'sd.exe'], linux: UNIX_PROGRAM_NAMES, darwin: UNIX_PROGRAM_NAMES });

/** The latest release: { tag, publishedAt, assets: [{ name, size, url }] }. */
async function latestRelease({ fetchImpl = fetch } = {}) {
    const json = await fetchJson(RELEASES_API, { fetchImpl });
    const assets = Array.isArray(json.assets) ? json.assets.filter((a) => a && typeof a.name === 'string' && typeof a.browser_download_url === 'string').map((a) => ({ name: a.name, size: Number(a.size) || null, url: a.browser_download_url })) : [];
    if (!json.tag_name || !assets.length) throw new Error(RELEASES_API + ': the latest release names no files (' + RELEASES_PAGE + ')');
    return { tag: String(json.tag_name), publishedAt: json.published_at ? String(json.published_at) : null, assets };
}

/** The pattern of the file for `platform` + `arch` + `backend`, as the release workflow names them. */
function assetPattern(platform, arch, backend) {
    if (platform === 'win32') {
        if (arch !== 'x64') return null;
        const build = { vulkan: 'vulkan', cuda: 'cuda12', rocm: 'rocm-[0-9.]+', cpu: 'cpu' }[backend];
        return build ? new RegExp('^sd-.+-bin-win-' + build + '-x64\\.zip$', 'u') : null;
    }
    if (platform === 'linux') {
        const cpu = { x64: 'x86_64', arm64: 'aarch64' }[arch];
        if (!cpu) return null;
        const tail = { vulkan: '-vulkan', rocm: '-rocm-[0-9.]+', cpu: '', cuda: null }[backend];
        if (tail === null || tail === undefined) return null;
        return new RegExp('^sd-.+-bin-Linux-Ubuntu-[0-9.]+-' + cpu + tail + '\\.zip$', 'u');
    }
    // T267: macOS publishes one build, for Apple silicon, with Metal
    if (platform === 'darwin') return arch === 'arm64' && backend === 'metal' ? /^sd-.+-bin-Darwin-macOS-[0-9.]+-arm64\.zip$/u : null;
    return null;
}

/**
 * Why no file is chosen. A61-03 (the audit of 0.9.61): on macOS it is Yaori's download that takes the Apple silicon (Metal) build
 * only; whether the releases' macOS build also runs elsewhere (an Intel Mac, the CPU) is not known here, so that is not said.
 */
function noBuildText(platform, arch, backend) {
    if (platform === 'darwin') return 'Yaori downloads stable-diffusion.cpp for a Mac with Apple silicon and the backend metal only (this Mac: ' + arch + ', backend ' + backend + '). Build or get the program yourself and give it with --sd (not tested by Yaori).';
    return 'the releases of stable-diffusion.cpp have no ' + backend + ' build for ' + platform + ' ' + arch + ' (' + RELEASES_PAGE + '). Build it yourself or give the program with --sd.';
}

/**
 * The files to download for this PC and backend: the program's ZIP, and the CUDA runtime's beside it on Windows with CUDA.
 * An Error names the release and the backend when none fits (CUDA on Linux is not published as a ZIP, for example).
 */
function chooseAssets(release, { platform, arch, backend }) {
    const pattern = assetPattern(platform, arch, backend);
    if (!pattern) throw new Error(noBuildText(platform, arch, backend));
    const main = release.assets.filter((a) => pattern.test(a.name));
    if (!main.length) throw new Error('release ' + release.tag + ' has no file for ' + backend + ' on ' + platform + ' ' + arch + ' (' + RELEASES_PAGE + '). Give the program with --sd.');
    if (main.length > 1) throw new Error('release ' + release.tag + ' has several files for ' + backend + ' on ' + platform + ': ' + main.map((a) => a.name).join(', ') + '. Download one yourself and give the program with --sd.');
    const chosen = [main[0]];
    if (platform === 'win32' && backend === 'cuda') {
        const cudart = release.assets.find((a) => /^cudart-sd-bin-win-cu12-x64\.zip$/u.test(a.name));
        if (!cudart) throw new Error('release ' + release.tag + ' has no CUDA runtime (cudart-sd-bin-win-cu12-x64.zip) beside its CUDA build (' + RELEASES_PAGE + ').');
        chosen.push(cudart);
    }
    return chosen;
}

/**
 * Downloads the chosen files into `dir/<tag>/`, unpacks them and finds the program. Resolves to { program, tag, files };
 * when the folder already holds the program of that tag, nothing is downloaded again.
 * T54 (R24): by its parts: the release's files downloaded and unpacked (unpackedAssets, one of them: unpackedAsset) and the
 * program found in them (foundProgram).
 */
async function installProgram({ dir, platform, arch, backend, fetchImpl = fetch, run, log = () => {}, release = null, fsImpl = fs, extractorFor = null, download = {} }) {
    const found = release || await latestRelease({ fetchImpl });
    const assets = chooseAssets(found, { platform, arch, backend });
    const target = path.join(dir, found.tag.replace(/[^A-Za-z0-9._-]/gu, '_'));
    const names = PROGRAM_NAMES[platform] || [];
    const already = findFile(target, names, { fsImpl });
    if (already) { log('The program of release ' + found.tag + ' is already here: ' + already); return { program: already, tag: found.tag, files: [], downloaded: false }; }
    const extract = extractorFor || ((zip, into) => zipExtractor(platform, zip, into));
    const files = await unpackedAssets(assets, target, { extract, fetchImpl, run, log, fsImpl, download });
    return { program: foundProgram(target, names, { platform, fsImpl, log, tag: found.tag }), tag: found.tag, files, downloaded: true };
}
/** T54 (out of installProgram): every chosen file downloaded into `target` and unpacked there; their names. */
async function unpackedAssets(assets, target, how) {
    how.fsImpl.mkdirSync(target, { recursive: true });
    if (!how.extract('probe.zip', target)) throw new Error('nothing on this PC unpacks a ZIP (tar, unzip or python3). Unpack the file from ' + RELEASES_PAGE + ' yourself and give the program with --sd.');
    const files = [];
    for (const asset of assets) files.push(await unpackedAsset(asset, target, how));
    return files;
}
/** T54 (out of installProgram): one file downloaded, unpacked and removed; its name. */
async function unpackedAsset(asset, target, { extract, fetchImpl, run, log, fsImpl, download }) {
    const zip = path.join(target, asset.name);
    log('Downloading ' + asset.name + (asset.size ? ' (' + formatBytes(asset.size) + ')' : '') + ' ...');
    // v0.8.15.175: the download's way (curl, segments) and its live line come from `download` (setup-local-image.js deps)
    const result = await downloadFile(asset.url, zip, { fetchImpl, expectedSize: asset.size, fsImpl, ...download, onProgress: progressLogger(log, { name: asset.name, every: 0.1, live: download.live }) });
    log(asset.name + ': ' + formatBytes(result.bytes) + ' (' + result.method + (result.segments > 1 ? ', ' + result.segments + ' segments' : '') + ')');
    const step = extract(zip, target);
    if (!run(step.command, step.args).ok) throw new Error('could not unpack ' + zip + ' with ' + step.command + '. Unpack it yourself and give the program with --sd.');
    fsImpl.rmSync(zip, { force: true });
    return asset.name;
}
/** T54 (out of installProgram): the program among the unpacked files (executable on Linux and macOS), said in the log. */
function foundProgram(target, names, { platform, fsImpl, log, tag }) {
    const program = findFile(target, names, { fsImpl });
    if (!program) throw new Error('the release\'s ZIP holds none of ' + names.join(', ') + ' (looked under ' + target + ').');
    if (platform !== 'win32') { try { fsImpl.chmodSync(program, 0o755); } catch { /* the archive's mode */ } }
    log('The program: ' + program + ' (release ' + tag + ')');
    return program;
}

module.exports = { REPO, RELEASES_API, RELEASES_PAGE, PROGRAM_NAMES, latestRelease, assetPattern, chooseAssets, installProgram };
