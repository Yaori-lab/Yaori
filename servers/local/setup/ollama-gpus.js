'use strict';
// v0.8.19.195: which GPUs Ollama itself can use on this PC, and through which of its libraries (CUDA for NVIDIA, ROCm for AMD,
// Vulkan for AMD, Intel and others, Metal for Apple): a short `ollama serve` on a spare port of this PC only writes one
// "inference compute" line per GPU when it starts (its id, filter_id, library, description, pci_id, total); the server is then
// ended. Nothing is downloaded and no model is loaded. This is the second step of the GPUs' detection: the first
// (gpu-detect.js) needs nothing installed and lists every GPU; once Ollama is there, this says which of them it runs a model on.
// One Ollama server per GPU (setup-local-llm.js --multi-gpu) is kept to its GPU with that library's own setting (deviceEnv).
// Plain JavaScript, English text only.
const childProcess = require('node:child_process');

const PROBE_PORT = 11440; // beside the GPUs' servers (11441 and on); this PC only
const PROBE_TIMEOUT_MS = 45000;
const QUIET_MS = 1500; // after the last "inference compute" line
const PAIR = /([A-Za-z_]+)=("(?:[^"\\]|\\.)*"|\S*)/gu;

/** One log line's key=value pairs (the quotes taken off). */
function fieldsOf(line) {
    const fields = {};
    for (const match of String(line).matchAll(PAIR)) fields[match[1]] = match[2].startsWith('"') ? match[2].slice(1, -1).replace(/\\(.)/gu, '$1') : match[2];
    return fields;
}
/** "24.0 GiB", "512.0 MiB", "1.5 TiB" in MiB; null when it is not a size. */
function sizeMiB(text) {
    const match = /^([\d.]+)\s*([KMGT])i?B$/iu.exec(String(text || '').trim());
    if (!match) return null;
    const scale = { K: 1 / 1024, M: 1, G: 1024, T: 1048576 }[match[2].toUpperCase()];
    return Math.round(Number(match[1]) * scale);
}
/** The library's maker when it says one (CUDA: NVIDIA, ROCm: AMD, Metal: Apple); Vulkan's GPUs are told by their name. */
function vendorOfDevice(library, description) {
    const byLibrary = { cuda: 'nvidia', rocm: 'amd', metal: 'apple' }[library];
    if (byLibrary) return byLibrary;
    const name = String(description || '');
    if (/\b(?:AMD|Radeon)\b/iu.test(name)) return 'amd';
    if (/\bIntel\b|\bArc\b/iu.test(name)) return 'intel';
    if (/\bNVIDIA\b|\bGeForce\b|\bRTX\b|\bQuadro\b|\bTesla\b/iu.test(name)) return 'nvidia';
    return 'other';
}
/** One "inference compute" line as a device ({ library, id, filterId, name, vendor, pci, memoryMiB, type }), or null (the CPU, another line). */
function deviceOf(line) {
    if (!/msg="?inference compute/u.test(line)) return null;
    const fields = fieldsOf(line);
    const library = String(fields.library || '').toLowerCase();
    if (!library || library === 'cpu' || fields.id === 'cpu') return null;
    const name = fields.description || fields.name || '';
    return { library, id: String(fields.id || ''), filterId: String(fields.filter_id || fields.filtered_id || ''), name, vendor: vendorOfDevice(library, name), pci: pciOf(fields.pci_id), memoryMiB: sizeMiB(fields.total), type: fields.type || '' };
}
/** T54 (R24, 0.9.32.2: out of deviceOf): a PCI address as written ("0000:01:00.0", in small letters), else null. */
function pciOf(value) {
    return /^[0-9a-f]{4}:[0-9a-f]{2}:[0-9a-f]{2}\.[0-7]$/iu.test(value || '') ? value.toLowerCase() : null;
}
/** Every GPU Ollama wrote in its log (in its order), each with `ordinal`, its place among the GPUs of its library. */
function parseInferenceCompute(text) {
    const devices = String(text || '').split(/\r?\n/u).map(deviceOf).filter(Boolean);
    return devices.map((device) => ({ ...device, ordinal: devices.filter((item) => item.library === device.library).indexOf(device) }));
}

/**
 * The GPUs Ollama finds: `ollama serve` on 127.0.0.1:PROBE_PORT until its "inference compute" lines are written (QUIET_MS
 * after the last), or PROBE_TIMEOUT_MS; then it is ended. { devices, lines, error }: lines are its "inference compute" lines
 * (for the log), error says why none came (null when it answered).
 */
function ollamaGpus(ollama, { spawn = childProcess.spawn, env = process.env, port = PROBE_PORT, timeoutMs = PROBE_TIMEOUT_MS, quietMs = QUIET_MS } = {}) {
    return new Promise((resolve) => {
        let text = '', done = false, quiet = null;
        // v0.8.19.196: OLLAMA_VULKAN=1 unless this PC sets it (an Ollama whose Vulkan is turned on only when asked lists those GPUs
        // too: an AMD GPU that its ROCm does not take, as on Windows, is used through Vulkan)
        const child = spawn(ollama, ['serve'], { env: { OLLAMA_VULKAN: '1', ...env, OLLAMA_HOST: '127.0.0.1:' + port }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
        const finish = (error) => {
            if (done) return;
            done = true;
            clearTimeout(timer); clearTimeout(quiet);
            try { child.kill(); } catch { /* it has ended */ }
            const lines = text.split(/\r?\n/u).filter((line) => /inference compute/u.test(line));
            resolve({ devices: parseInferenceCompute(text), lines, error: lines.length ? null : error });
        };
        const timer = setTimeout(() => finish('Ollama wrote no "inference compute" line in ' + Math.round(timeoutMs / 1000) + ' s.'), timeoutMs);
        const take = (chunk) => {
            text += String(chunk);
            if (!/inference compute/u.test(text)) return;
            clearTimeout(quiet);
            quiet = setTimeout(() => finish(null), quietMs);
        };
        child.stdout?.on('data', take);
        child.stderr?.on('data', take);
        child.on('error', (error) => finish('Ollama could not be started: ' + error.message));
        child.on('exit', (code) => finish('Ollama ended (exit code ' + code + ') before it named its GPUs: ' + text.trim().split(/\r?\n/u).slice(-3).join(' / ')));
    });
}

/** The Ollama device of one GPU of gpu-detect.js: the same PCI address, else the same maker in the same order. */
function deviceFor(gpu, gpus, devices) {
    if (gpu.pci) {
        const same = devices.find((device) => device.pci === gpu.pci);
        if (same || devices.some((device) => device.pci)) return same || null;
    }
    const nth = gpus.filter((item) => item.vendor === gpu.vendor).indexOf(gpu);
    return devices.filter((device) => device.vendor === gpu.vendor)[nth] || null;
}

/**
 * The environment that keeps one Ollama server to one GPU, by the library Ollama uses it with: CUDA_VISIBLE_DEVICES (CUDA),
 * HIP_VISIBLE_DEVICES on Windows and ROCR_VISIBLE_DEVICES on Linux (ROCm), GGML_VK_VISIBLE_DEVICES (Vulkan); the other
 * libraries are given no GPU ("-1"). ROCm also takes CUDA_VISIBLE_DEVICES as its own, so a ROCm server leaves it alone.
 */
/** The id to give: Ollama's filter_id, else its id; a setting that takes numbers only (HIP on Windows, Vulkan) gets its place when the id is not one. */
function idFor(device, numbersOnly) {
    const id = device.filterId || device.id;
    return numbersOnly && !/^\d+$/u.test(id) ? String(device.ordinal) : id;
}
function deviceEnv(device, platform = process.platform) {
    const none = '-1';
    switch (device.library) {
        case 'cuda': return { CUDA_DEVICE_ORDER: 'PCI_BUS_ID', CUDA_VISIBLE_DEVICES: idFor(device, false), HIP_VISIBLE_DEVICES: none, ROCR_VISIBLE_DEVICES: none, GGML_VK_VISIBLE_DEVICES: none };
        case 'rocm': return platform === 'win32' ? { HIP_VISIBLE_DEVICES: idFor(device, true), GGML_VK_VISIBLE_DEVICES: none } : { ROCR_VISIBLE_DEVICES: idFor(device, false), GGML_VK_VISIBLE_DEVICES: none };
        case 'vulkan': return { OLLAMA_VULKAN: '1', GGML_VK_VISIBLE_DEVICES: idFor(device, true), CUDA_VISIBLE_DEVICES: none, HIP_VISIBLE_DEVICES: none, ROCR_VISIBLE_DEVICES: none };
        default: return {};
    }
}
/** The library's name as Ollama's documents write it. */
function libraryName(library) { return { cuda: 'CUDA', rocm: 'ROCm', vulkan: 'Vulkan', metal: 'Metal' }[library] || library; }

module.exports = { PROBE_PORT, PROBE_TIMEOUT_MS, QUIET_MS, fieldsOf, sizeMiB, vendorOfDevice, deviceOf, parseInferenceCompute, ollamaGpus, deviceFor, idFor, deviceEnv, libraryName };
