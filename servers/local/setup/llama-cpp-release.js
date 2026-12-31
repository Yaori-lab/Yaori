'use strict';
// v0.8.19.162 (a candidate in several files is installed too): llama.cpp's llama-gguf-split (an outside
// program, MIT License) from llama.cpp's official releases, to join the parts of a split GGUF into one file that Ollama can take
// (`llama-gguf-split --merge <first part> <file>`). GitHub's API says what the latest release holds; its CPU build for this PC's
// OS and processor is taken (the release workflow's names: llama-<tag>-bin-win-cpu-x64.zip, -bin-ubuntu-x64.zip or .tar.gz,
// -bin-macos-arm64.zip or .tar.gz), checked against the SHA-256 GitHub gives, unpacked into servers/local/llama-cpp/<tag>/ and
// kept there for the next time. When no file fits, that is said. Plain JavaScript, English console text only.
// T162 (Qwen3-VL-Embedding on this PC's GPU: local inference does not depend on one maker): `gpu` takes the
// release's Vulkan build instead (any maker's GPU; macOS: its own build, which has Metal), into a folder of its own beside the CPU
// build's; when the release has no Vulkan build for this PC, its CPU build (the program then runs on the CPU).
const fs = require('node:fs');
const path = require('node:path');
const { fetchJson, downloadFile, zipExtractor, findFile, formatBytes, progressLogger } = require('./downloads.js');

const REPO = 'ggml-org/llama.cpp';
const RELEASES_API = 'https://api.github.com/repos/' + REPO + '/releases/latest';
const RELEASES_PAGE = 'https://github.com/' + REPO + '/releases';
/** T73 (R13: four setups showed llama.cpp's license, each its own copy): its terms and where they are, in one place. */
const LICENSE = Object.freeze({ terms: 'MIT License', url: 'https://github.com/' + REPO + '/blob/master/LICENSE' });
/** llama.cpp's entry of the licenses a setup shows before it installs anything, for what its program `does` there. */
function licenseOf(does) { return { name: 'llama.cpp (its ' + does + ')', terms: LICENSE.terms, url: LICENSE.url, program: true }; } // T305: program
/** The program's file name on each OS (T157: llama-server too, which runs Krea 2's content filter on the CPU). */
const programFile = (program, platform) => program + (platform === 'win32' ? '.exe' : '');
// T304: an Intel Mac has none (the release workflow builds macOS for arm64 only): it is said, not downloaded in vain.
const BUILDS = Object.freeze({ 'win32-x64': 'win-cpu-x64', 'win32-arm64': 'win-cpu-arm64', 'linux-x64': 'ubuntu-x64', 'linux-arm64': 'ubuntu-arm64', 'darwin-arm64': 'macos-arm64' });
/** T162: the build that runs on any maker's GPU (the release workflow's Vulkan builds; macOS's own has Metal). */
const GPU_BUILDS = Object.freeze({ 'win32-x64': 'win-vulkan-x64', 'win32-arm64': 'win-vulkan-arm64', 'linux-x64': 'ubuntu-vulkan-x64', 'linux-arm64': 'ubuntu-vulkan-arm64', 'darwin-arm64': 'macos-arm64' });
/** T304: the terms of what a maker's build carries besides llama.cpp (its runtime libraries), as their publishers state them. */
const RUNTIME_TERMS = Object.freeze({
    cuda: { name: 'NVIDIA CUDA runtime libraries (in llama.cpp\'s CUDA build)', terms: 'NVIDIA CUDA Toolkit End User License Agreement', url: 'https://docs.nvidia.com/cuda/eula/index.html' },
    rocm: { name: 'AMD HIP SDK runtime libraries (in llama.cpp\'s ROCm build)', terms: 'their licenses (AMD)', url: 'https://www.amd.com/en/developer/resources/rocm-hub/eula/licenses.html' },
    sycl: { name: 'Intel oneAPI runtime libraries (in llama.cpp\'s SYCL build)', terms: 'Intel End User License Agreement for Developer Tools', url: 'https://www.intel.com/content/www/us/en/developer/articles/license/end-user-license-agreement.html' },
    openvino: { name: 'OpenVINO runtime (in llama.cpp\'s OpenVINO build)', terms: 'Apache License 2.0', url: 'https://github.com/openvinotoolkit/openvino/blob/master/LICENSE' },
});
/**
 * T304 (llama.cpp of every kind it publishes, not only Vulkan): the makers' builds of the release workflow a user may choose for
 * llama-server instead of the automatic one (GPU_BUILDS), by this PC's system and processor. `builds`: the build's name in the files
 * (a version in it, such as CUDA's 13.5, is matched as any: the release's newest is taken). `runtime`: a second file of the release
 * unpacked beside it (CUDA's libraries). `devices`: the devices of the build the user picks among, each with what llama-server is
 * given for it (OpenVINO takes its device from GGML_OPENVINO_DEVICE, not --device, and stops with an error when it is not there:
 * llama.cpp docs/backend/OPENVINO.md; Snapdragon's NPU is HTP0). What a device can do is not kept here: llama.cpp changes it from
 * release to release, so a build is started as it is and judged by whether its server works (llama-server-setup.js). The zDNN (mainframe), Android and iOS builds are not for a PC. A kind is offered for the systems llama.cpp's release workflow builds it for; a release without it (Linux's ROCm now) is an error when it is downloaded (chooseAsset), and the next build is taken.
 */
const KINDS = Object.freeze([
    // the build for any maker's GPU, as a choice of its own: a server set up with it stays on it when set up again (R25)
    { id: 'vulkan', builds: Object.fromEntries(Object.entries(GPU_BUILDS).filter(([system]) => !system.startsWith('darwin'))) }, // GPU_BUILDS (R13), not macOS's Metal
    { id: 'cuda-13', builds: { 'win32-x64': 'win-cuda-13(?:\\.\\d+)*-x64', 'win32-arm64': 'win-cuda-13(?:\\.\\d+)*-arm64', 'linux-x64': 'ubuntu-cuda-13(?:\\.\\d+)*-x64', 'linux-arm64': 'ubuntu-cuda-13(?:\\.\\d+)*-arm64' }, runtime: 'cudart-', terms: RUNTIME_TERMS.cuda },
    { id: 'cuda-12', builds: { 'win32-x64': 'win-cuda-12(?:\\.\\d+)*-x64', 'linux-x64': 'ubuntu-cuda-12(?:\\.\\d+)*-x64' }, runtime: 'cudart-', terms: RUNTIME_TERMS.cuda },
    { id: 'rocm', builds: { 'win32-x64': 'win-rocm-[\\d.]+-x64', 'linux-x64': 'ubuntu-rocm-[\\d.]+-x64' }, terms: RUNTIME_TERMS.rocm },
    { id: 'sycl', builds: { 'win32-x64': 'win-sycl-x64', 'linux-x64': 'ubuntu-sycl-fp16-x64' }, terms: RUNTIME_TERMS.sycl },
    { id: 'sycl-fp32', builds: { 'linux-x64': 'ubuntu-sycl-fp32-x64' }, terms: RUNTIME_TERMS.sycl },
    { id: 'openvino', builds: { 'win32-x64': 'win-openvino-[\\d.]+-x64', 'linux-x64': 'ubuntu-openvino-[\\d.]+-x64' }, terms: RUNTIME_TERMS.openvino,
        devices: [{ id: 'npu', env: { GGML_OPENVINO_DEVICE: 'NPU' } }, { id: 'gpu', env: { GGML_OPENVINO_DEVICE: 'GPU' } }, { id: 'cpu', env: { GGML_OPENVINO_DEVICE: 'CPU' } }] },
    { id: 'opencl', builds: { 'win32-arm64': 'win-opencl-adreno-arm64' } },
    { id: 'snapdragon', builds: { 'linux-arm64': 'linux-arm64-snapdragon' }, devices: [{ id: 'npu', args: ['--device', 'HTP0'] }, { id: 'gpu', args: [] }] },
].map((kind) => Object.freeze(kind)));
/** T304: the kinds a PC of this system and processor may choose (KINDS with a build for it), in KINDS' order. */
function kindsFor(platform, arch) { return KINDS.filter((kind) => kind.builds[platform + '-' + arch]); }
/** T304: the kind of a build's name ("win-cuda-13.5-x64" ...: the folder <tag>-<build> installLlamaCppProgram unpacks it in), or null (the automatic build, or none of KINDS). */
function kindOfBuild(build, system) {
    return KINDS.find((kind) => kind.builds[system] && new RegExp('^(' + kind.builds[system] + ')$', 'u').test(String(build || ''))) || null;
}
/**
 * T304 (the automatic build chosen from the hardware found): the makers' builds tried first when nothing is chosen, for this
 * PC's GPUs (gpu-detect.js), before the build for any maker's GPU. Only where a maker's build is known to be faster than Vulkan:
 * NVIDIA's CUDA (llama.cpp issue 17273: CUDA about 20-30 % ahead on the same GPU, "not unexpected" by a llama.cpp developer). GPUs
 * of several makers: none (Vulkan uses them all). [{ kind, device: null }], newest CUDA first.
 */
function autoKinds(gpus, platform, arch) {
    const vendors = new Set(gpus.map((gpu) => gpu.vendor));
    if (vendors.size !== 1 || !vendors.has('nvidia')) return [];
    return kindsFor(platform, arch).filter((kind) => /^cuda-/u.test(kind.id)).map((kind) => ({ kind, device: null }));
}
/** T304: a kind by its id, or null. */
function kindOf(id) { return KINDS.find((kind) => kind.id === id) || null; }
/** T304: one device of a kind (its first when none is named), or null when the kind has none or not that one. */
function deviceOf(kind, id) {
    if (!kind || !kind.devices) return null;
    return id ? kind.devices.find((device) => device.id === id) || null : kind.devices[0];
}

/** A release's answer as { tag, assets: [{ name, size, url, sha256 }] } (assets without a name or a download address left out). */
function releaseOf(json) {
    const assets = (Array.isArray(json && json.assets) ? json.assets : []).filter((a) => a && typeof a.name === 'string' && typeof a.browser_download_url === 'string')
        .map((a) => ({ name: a.name, size: Number(a.size) || null, url: a.browser_download_url, sha256: /^sha256:[0-9a-f]{64}$/u.test(String(a.digest || '')) ? String(a.digest).slice(7) : null }));
    return { tag: String((json && json.tag_name) || ''), assets };
}
/** Whether a release holds llama.cpp's builds (llama-<tag>-bin-<build> archives). */
function hasBuilds(release) { return release.assets.some((asset) => asset.name.startsWith('llama-' + release.tag + '-bin-')); }
/** A build release's tag (b<number>). */
const BUILD_TAG = /^b\d+$/u;
/** Where a release of the official repository is asked by its tag; where its files are downloaded from (nothing else is followed). */
const TAG_API = (tag) => 'https://api.github.com/repos/' + REPO + '/releases/tags/' + tag;
const DOWNLOADS = 'https://github.com/' + REPO + '/releases/download/';
/** The recent releases, newest first (looked back through when the newest has not the build: older releases keep their files). */
const RECENT_API = 'https://api.github.com/repos/' + REPO + '/releases?per_page=30';

/**
 * The release whose builds are taken: { tag, assets }. T304 (the 0.9.71 audit's A702-02: llama.cpp's latest release became a
 * marker, tag v1.2.0 with only nightly-tag.txt naming the build release, b13368, and nothing could be set up): the latest release
 * when it holds the builds; else the build release its one nightly-tag.txt names (a b<number> tag), asked by that tag in the same
 * repository. An Error saying which when neither: no builds and no marker, more than one marker, a marker that is empty, not a tag,
 * or downloaded from outside the repository, a tag the repository does not answer for, or a release without builds.
 */
async function latestRelease({ fetchImpl = fetch } = {}) {
    const latest = releaseOf(await fetchJson(RELEASES_API, { fetchImpl }));
    if (hasBuilds(latest)) return latest;
    const markers = latest.assets.filter((asset) => asset.name === 'nightly-tag.txt');
    if (markers.length !== 1) throw new Error(RELEASES_API + ': the latest release (' + (latest.tag || 'no tag') + ') holds no builds and ' + (markers.length ? 'more than one' : 'no') + ' nightly-tag.txt naming the release that does (' + RELEASES_PAGE + ')');
    const tag = await markedTag(markers[0], fetchImpl);
    const marked = releaseOf(await fetchJson(TAG_API(tag), { fetchImpl }));
    if (marked.tag !== tag || !hasBuilds(marked)) throw new Error(TAG_API(tag) + ': the release nightly-tag.txt names holds no builds (' + RELEASES_PAGE + ')');
    return marked;
}
/** T304 (out of latestRelease): the tag a nightly-tag.txt of the official repository names; an Error when it is not one. */
async function markedTag(marker, fetchImpl) {
    if (!marker.url.startsWith(DOWNLOADS)) throw new Error('nightly-tag.txt is downloaded from outside ' + REPO + ': ' + marker.url);
    const response = await fetchImpl(marker.url, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('GET ' + marker.url + ': HTTP ' + response.status);
    const tag = String(await response.text()).trim();
    if (!BUILD_TAG.test(tag)) throw new Error(marker.url + ' names no build release (b<number>): ' + JSON.stringify(tag.slice(0, 40)));
    return tag;
}
/** T304: the recent build releases older than `tag` ('': every one), newest first (only those with builds). */
async function olderReleases(tag, { fetchImpl = fetch, timeoutMs } = {}) {
    const list = await fetchJson(RECENT_API, { fetchImpl, timeoutMs });
    const number = (one) => Number(one.tag.slice(1));
    return (Array.isArray(list) ? list : []).map(releaseOf).filter((one) => BUILD_TAG.test(one.tag) && hasBuilds(one) && (!BUILD_TAG.test(tag) || number(one) < Number(tag.slice(1))))
        .sort((a, b) => number(b) - number(a));
}
/**
 * T304: the release and its asset for this PC (chooseAsset): in `found`, else in the nearest older release that has it (a build
 * not published in the newest release, as Linux's ROCm now, or a newest release whose files are not all there yet). `older`: the
 * older releases (asked once a run, olderReleases); an Error naming what was looked through when none has it.
 */
async function releaseAsset(release, how, older) {
    const found = release || await latestRelease(how); // none given: the latest one asked
    try { return { found, asset: chooseAsset(found, how) }; } catch (newest) {
        const earlier = await (older || (() => olderReleases(found.tag, how)))();
        for (const one of earlier) { try { return { found: one, asset: chooseAsset(one, how) }; } catch { /* the next older one */ } }
        throw new Error(newest.message + ' Nor have the ' + earlier.length + ' build releases before it.', { cause: newest });
    }
}

/** T344: how long the window waits for llama.cpp's releases when it opens. */
const LISTED_TIMEOUT_MS = 5000;
/**
 * T344: `kinds` (the window's choices: [{ id }]) without those none of the recent releases has a build of for this PC, which a setup
 * could not get (releaseAsset looks through the same releases). One a server runs now (`running`: ids) stays, and all stay when the
 * releases cannot be read.
 */
async function obtainableKinds(kinds, running, { platform = process.platform, arch = process.arch, fetchImpl = fetch } = {}) {
    if (!kinds.length) return kinds;
    let releases;
    try { releases = await olderReleases('', { fetchImpl, timeoutMs: LISTED_TIMEOUT_MS }); } catch { return kinds; }
    if (!releases.length) return kinds;
    const has = (release, kind) => { try { return Boolean(kindAsset(release, kind, platform + '-' + arch)); } catch { return false; } };
    return kinds.filter(({ id }) => running.includes(id) || releases.some((release) => has(release, kindOf(id))));
}

/**
 * The release's CPU build for this PC (a .zip first, else a .tar.gz); an Error when there is none. T162: with `gpu`, its GPU build
 * (GPU_BUILDS), else the CPU build. T304: with `kind` (KINDS), that maker's build, an Error when the release has none for this PC
 * (the caller then takes the automatic one). The asset is returned with `build`, the build it is, and `runtime`, the file unpacked
 * beside it (or null).
 */
function chooseAsset(release, { platform, arch, gpu = false, kind = null }) {
    const cpu = BUILDS[platform + '-' + arch];
    if (!cpu) throw new Error('llama.cpp publishes no build for ' + platform + ' ' + arch + ' (' + RELEASES_PAGE + ').');
    if (kind) return kindAsset(release, kind, platform + '-' + arch);
    const build = gpu && buildAsset(release, GPU_BUILDS[platform + '-' + arch]) ? GPU_BUILDS[platform + '-' + arch] : cpu;
    const asset = buildAsset(release, build);
    if (!asset) throw new Error('llama.cpp release ' + release.tag + ' has no file for ' + build + ' (' + RELEASES_PAGE + ').');
    return { ...asset, build, runtime: null };
}
/** T304 (out of chooseAsset): a kind's file of the release for this PC (`system`: "win32-x64" ...), the newest of its versions, with its runtime file. */
function kindAsset(release, kind, system) {
    const pattern = kind.builds[system];
    const pick = (prefix) => release.assets.filter((a) => new RegExp('^' + prefix + '-bin-(' + pattern + ')\\.(zip|tar\\.gz)$', 'u').test(a.name))
        .sort((a, b) => b.name.localeCompare(a.name, 'en', { numeric: true }))[0];
    const asset = pattern ? pick('llama-[^-]+') : null;
    if (!asset) throw new Error('llama.cpp release ' + release.tag + ' has no ' + kind.id + ' build for ' + system + ' (' + RELEASES_PAGE + ').');
    const build = new RegExp('-bin-(' + pattern + ')\\.', 'u').exec(asset.name)[1];
    const runtime = kind.runtime ? release.assets.find((a) => a.name.startsWith(kind.runtime) && new RegExp('-bin-' + build.replace(/\./gu, '\\.') + '\\.(zip|tar\\.gz)$', 'u').test(a.name)) || null : null;
    return { ...asset, build, runtime };
}
/**
 * T305 (the table of [Auto setup] names each download with its size; the 0.9.73 audit's A73-03: as installLlamaCppProgram gets it):
 * the build of `kind` (null: the build for any GPU) of the release installLlamaCppProgram takes (an older one when the newest lacks
 * it: A702-02), in the same folder under `dir` (the llama-cpp folder): { build, here: true, bytes: 0 } when its llama-server is there
 * already (nothing is downloaded), else { build, here: false, bytes: its file and its runtime file } (what they unpack to is not
 * known before: not in bytes); { error } when it cannot be told (the release cannot be read, or has no such build).
 */
async function buildDownload(kind, { platform = process.platform, arch = process.arch, fetchImpl = fetch, dir = null, fsImpl = fs } = {}) {
    try {
        const { found, asset } = await releaseAsset(null, { fetchImpl, platform, arch, gpu: true, kind });
        if (dir && programHere(found, asset, { dir, platform, arch, wanted: 'llama-server', fsImpl }).already) return { build: asset.build, here: true, bytes: 0 };
        return { build: asset.build, here: false, bytes: assetBytes(asset) };
    } catch (error) { return { error: error.message }; }
}
/** The bytes a build downloads: its file and its runtime file (null: not told). */
function assetBytes(asset) {
    const runtime = asset.runtime ? asset.runtime.size || 0 : 0;
    return (asset.size || 0) + runtime || null;
}
/**
 * T305: the kind of GPU_BUILDS' build for this system, the build for any GPU ([Auto setup] names it): Vulkan's, or on a Mac the
 * macOS build, which carries Metal and no maker's KINDS names ('metal'); null when llama.cpp publishes no GPU build for it.
 */
function gpuBuildKind(platform, arch) {
    const system = platform + '-' + arch, build = GPU_BUILDS[system];
    return build ? (kindOfBuild(build, system)?.id ?? 'metal') : null;
}
/** T162 (out of chooseAsset): the release's file of one build (a .zip first, else a .tar.gz), or undefined. */
function buildAsset(release, build) {
    const named = (ext) => release.assets.find((a) => new RegExp('^llama-.+-bin-' + build + ext + '$', 'u').test(a.name));
    return named('\\.zip') || named('\\.tar\\.gz');
}

/** How to unpack the file: a .tar.gz with tar, a .zip as downloads.js unpacks ZIPs; null when nothing here can. */
function unpackStep(platform, file, dir, which) {
    if (file.endsWith('.tar.gz')) return which('tar') ? { command: 'tar', args: ['-xzf', file, '-C', dir] } : null;
    return zipExtractor(platform, file, dir, which ? { which } : {});
}

/**
 * A program of the latest release's CPU build (`program`: llama-gguf-split, or llama-server: T157), downloaded and unpacked unless
 * it is here already: { program, tag, downloaded, build }. T162: `gpu`, its GPU build (chooseAsset), in <tag>-<build>. T304: `kind`
 * (KINDS), that maker's build and its runtime file, unpacked together in <tag>-<build>.
 */
async function installLlamaCppProgram({ program: wanted = 'llama-gguf-split', dir, platform = process.platform, arch = process.arch, gpu = false, kind = null, fetchImpl = fetch, run, which, log = () => {}, release, older, fsImpl = fs, download = {} }) {
    publishedFor(platform, arch); // T304: an Intel Mac, before asking for the release
    const { found, asset } = await releaseAsset(release, { platform, arch, gpu, kind, fetchImpl }, older);
    const { target, name, already } = programHere(found, asset, { dir, platform, arch, wanted, fsImpl });
    if (already) { log(wanted + ' of llama.cpp ' + found.tag + ' is here: ' + already); return { program: already, tag: found.tag, downloaded: false, build: asset.build }; }
    const program = await downloadedBuild(found, asset, target, { wanted, name, platform, fetchImpl, run, which, log, fsImpl, download });
    return { program, tag: found.tag, downloaded: true, build: asset.build };
}
/** The 0.9.73 audit's A73-03 (out of installLlamaCppProgram, buildDownload asks it too): the build's folder, the program's file name, and its path when it is there already (null: not). */
function programHere(found, asset, { dir, platform, arch, wanted, fsImpl }) {
    const target = path.join(dir, buildFolder(found, asset, BUILDS[platform + '-' + arch]));
    const name = programFile(wanted, platform);
    return { target, name, already: findFile(target, [name], { fsImpl }) };
}
/** T304 (out of installLlamaCppProgram): an Error when llama.cpp publishes no build for this system (an Intel Mac), so nothing is downloaded. */
function publishedFor(platform, arch) {
    if (!BUILDS[platform + '-' + arch]) throw new Error('llama.cpp publishes no build for ' + platform + ' ' + arch + ' (' + RELEASES_PAGE + '): nothing is downloaded.');
}
/** T304 (out of installLlamaCppProgram): the folder of a release's build under the llama-cpp folder: <tag> for the CPU build (`cpu`), else <tag>-<build>. */
function buildFolder(found, asset, cpu) {
    return (found.tag + (asset.build === cpu ? '' : '-' + asset.build)).replace(/[^A-Za-z0-9._-]/gu, '_');
}
/** T304 (out of installLlamaCppProgram): the build's runtime file (CUDA's libraries) and then its archive unpacked into `target`; the program's path. */
async function downloadedBuild(found, asset, target, how) {
    if (asset.runtime) await unpacked(found, asset.runtime, target, how);
    return unpackedProgram(found, asset, target, how);
}

/** T304 (out of unpackedProgram): one file of the release downloaded into `target`, checked and unpacked there (the archive then removed). */
async function unpacked(found, asset, target, { wanted, platform, fetchImpl, run, which, log, fsImpl, download }) {
    fsImpl.mkdirSync(target, { recursive: true });
    const file = path.join(target, asset.name);
    log('Downloading llama.cpp ' + found.tag + ' (' + asset.name + (asset.size ? ', ' + formatBytes(asset.size) : '') + ') for ' + wanted + ' ...');
    await downloadFile(asset.url, file, { fetchImpl, expectedSize: asset.size, sha256: asset.sha256, fsImpl, ...download, onProgress: progressLogger(log, { name: asset.name, every: 0.1, live: download.live }) });
    const step = unpackStep(platform, file, target, which);
    if (!step || !run(step.command, step.args).ok) throw new Error('could not unpack ' + file + ' (tar, unzip or python3 is needed).');
    fsImpl.rmSync(file, { force: true });
}
/** The release's archive downloaded into `target` and unpacked; the path of the program `name` in it (executable). */
async function unpackedProgram(found, asset, target, how) {
    await unpacked(found, asset, target, how);
    const program = findFile(target, [how.name], { fsImpl: how.fsImpl });
    if (!program) throw new Error('llama.cpp ' + found.tag + ' (' + asset.name + ') holds no ' + how.name + '.');
    if (how.platform !== 'win32') { try { how.fsImpl.chmodSync(program, 0o755); } catch { /* the archive's mode */ } }
    return program;
}

module.exports = { REPO, RELEASES_API, RELEASES_PAGE, LICENSE, licenseOf, BUILDS, GPU_BUILDS, RUNTIME_TERMS, KINDS, kindsFor, autoKinds, kindOf, kindOfBuild, gpuBuildKind, deviceOf, latestRelease, olderReleases, releaseAsset, obtainableKinds, publishedFor, chooseAsset, buildDownload, unpackStep, installLlamaCppProgram };
