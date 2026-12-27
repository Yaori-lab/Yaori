'use strict';
// v0.8.19.195: the GPUs of this PC, of every maker (AMD, Intel, NVIDIA, Apple), from what the system itself keeps, with
// nothing to install first: Windows' Plug and Play devices and their registry keys (the name, the PCI address and the
// dedicated memory the driver reports), Linux's /sys/class/drm (the PCI vendor, amdgpu's VRAM; NVIDIA's memory from
// nvidia-smi, the tool of its driver, when it is there), macOS's Apple GPU (its memory is the unified memory). Until
// 0.8.19.194 only nvidia-smi was asked, so a PC with AMD or Intel GPUs was said to have none.
// The list is in PCI order and numbered from 0: the window's GPU numbers and setup-local-llm.js --gpus are these numbers.
// Which of them Ollama can use, and through which library, is asked of Ollama itself (ollama-gpus.js).
// Plain JavaScript, English text only.
const fs = require('node:fs');
const path = require('node:path');
const childProcess = require('node:child_process');

const VENDORS = Object.freeze({ '1002': 'amd', '10de': 'nvidia', '8086': 'intel', '106b': 'apple' });
/**
 * T304 (a GPU of a maker not named above was left out, though llama.cpp's Vulkan build runs on it): the display devices of virtual
 * machines and remote displays (Microsoft Hyper-V, VMware, QEMU/Bochs, VirtualBox, virtio, Red Hat QXL), which are no GPU to run a model on.
 */
const VIRTUAL_VENDORS = Object.freeze(['1414', '15ad', '1234', '80ee', '1af4', '1b36']);
/** The PCI vendor id (4 hex digits, any case, with or without 0x) as a maker's name, "other" (T304: another maker's GPU), or null (none, or a virtual display). */
function vendorOf(id) {
    const hex = String(id || '').toLowerCase().replace(/^0x/u, '');
    if (!/^[0-9a-f]{4}$/u.test(hex) || VIRTUAL_VENDORS.includes(hex)) return null;
    return VENDORS[hex] || 'other';
}

/** A PCI address as Ollama and Linux write it: "0000:03:00.0" (nvidia-smi's "00000000:03:00.0" is shortened). */
function pciAddress(domain, bus, device, fn) {
    const hex = (value, width) => Number(value).toString(16).padStart(width, '0');
    return hex(domain, 4) + ':' + hex(bus, 2) + ':' + hex(device, 2) + '.' + Number(fn).toString(16);
}
/** "00000000:03:00.0" (nvidia-smi) or "0000:03:00.0" as "0000:03:00.0"; null when it is not one. */
function normalPci(text) {
    const match = /^([0-9a-f]{4,8}):([0-9a-f]{2}):([0-9a-f]{2})\.([0-7])$/iu.exec(String(text || '').trim());
    return match ? pciAddress(parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16), parseInt(match[4], 16)) : null;
}
/** Windows' location ("PCI bus 3, device 0, function 0") as a PCI address; null when it is not one. */
function windowsPci(location) {
    const match = /PCI bus (\d+), device (\d+), function (\d+)/iu.exec(String(location || ''));
    return match ? pciAddress(0, match[1], match[2], match[3]) : null;
}

/** The list numbered in PCI order (the ones without an address after them, as found). */
function numbered(list) {
    const order = (gpu) => gpu.pci || '~';
    return list.map((gpu, at) => ({ gpu, at })).sort((a, b) => order(a.gpu).localeCompare(order(b.gpu)) || a.at - b.at)
        .map(({ gpu }, index) => ({ index, ...gpu }));
}

/** nvidia-smi's GPUs (when the NVIDIA driver is there): [{ pci, name, memoryMiB }] by their PCI address. */
function nvidiaSmiGpus(capture) {
    const text = capture('nvidia-smi', ['--query-gpu=pci.bus_id,name,memory.total', '--format=csv,noheader,nounits']);
    return String(text || '').split(/\r?\n/u).map((line) => line.split(',').map((part) => part.trim())).filter((parts) => parts.length >= 3 && normalPci(parts[0]))
        .map(([pci, name, memory]) => ({ pci: normalPci(pci), name, memoryMiB: Number.isFinite(Number(memory)) ? Number(memory) : null }));
}

// Windows: the display devices that are present (Get-PnpDevice), each with its driver key's name and dedicated memory
// (HardwareInformation.qwMemorySize, 64 bits; older drivers HardwareInformation.MemorySize, 32 bits, a number or bytes) and
// its location. A display adapter that is not a PCI device of a GPU maker (the basic display, a remote display) is left out.
// v0.8.19.196 (0.8.19.195 found none on a Windows PC with AMD GPUs): three ways, the next when one finds
// nothing: Get-PnpDevice, Win32_VideoController (its AdapterRAM is 32 bits: 4 GB at most, so memory over it is not known), the
// display class's registry keys (0000, 0001 ...: they keep the keys of a GPU taken out too, so they come last). The script is
// given as -EncodedCommand (UTF-16LE, base64: no quoting of its lines) and writes UTF-8 JSON { how, list }.
const WINDOWS_SCRIPT = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    'try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }',
    "$class = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}'",
    // a list without a PCI display device (only the basic display, a remote display, a virtual machine's): the next way is tried. T304: any maker's
    "function Has-Gpu($items) { return @($items | Where-Object { [string]$_.id -match '^PCI\\\\VEN_' -and [string]$_.id -notmatch '^PCI\\\\VEN_(" + VIRTUAL_VENDORS.join('|').toUpperCase() + ")' }).Count -gt 0 }",
    "$list = @(); $how = 'Get-PnpDevice'",
    'foreach ($device in @(Get-PnpDevice -Class Display -PresentOnly)) {',
    "    $key = (Get-PnpDeviceProperty -InstanceId $device.InstanceId -KeyName 'DEVPKEY_Device_Driver').Data",
    "    $location = (Get-PnpDeviceProperty -InstanceId $device.InstanceId -KeyName 'DEVPKEY_Device_LocationInfo').Data",
    "    $props = if ($key) { Get-ItemProperty -LiteralPath ('HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\' + $key) } else { $null }",
    "    $list += [pscustomobject]@{ id = $device.InstanceId; name = $device.FriendlyName; location = $location; qw = $props.'HardwareInformation.qwMemorySize'; dw = $props.'HardwareInformation.MemorySize' }",
    '}',
    'if (-not (Has-Gpu $list)) {',
    "    $list = @(); $how = 'Win32_VideoController'",
    '    foreach ($video in @(Get-CimInstance Win32_VideoController)) {',
    "        $list += [pscustomobject]@{ id = $video.PNPDeviceID; name = $video.Name; location = $null; qw = $null; dw = $(if ($video.AdapterRAM -and $video.AdapterRAM -lt 4294967295) { $video.AdapterRAM } else { $null }) }",
    '    }',
    '}',
    'if (-not (Has-Gpu $list)) {',
    "    $list = @(); $how = 'registry'",
    "    foreach ($props in @(Get-ItemProperty -Path ($class + '\\0*') | Where-Object { $_.DriverDesc })) {",
    "        $list += [pscustomobject]@{ id = $props.MatchingDeviceId; name = $props.DriverDesc; location = $props.LocationInformation; qw = $props.'HardwareInformation.qwMemorySize'; dw = $props.'HardwareInformation.MemorySize' }",
    '    }',
    '}',
    'ConvertTo-Json -Compress -Depth 4 -InputObject @{ how = $how; list = @($list) }',
].join('\n');
/** v0.8.19.196: a script as powershell.exe -EncodedCommand takes it (UTF-16LE in base64). */
function encodedCommand(script) { return Buffer.from(script, 'utf16le').toString('base64'); }

/** A registry memory value (a number, or the bytes of a little-endian number) in MiB; null when there is none. */
function registryMiB(value) {
    const bytes = Array.isArray(value) ? value.reduceRight((sum, byte) => sum * 256 + (Number(byte) & 255), 0) : Number(value);
    return Number.isFinite(bytes) && bytes > 0 ? Math.round(bytes / 1048576) : null;
}
/** One device of WINDOWS_SCRIPT's answer as a GPU, or null (not a PCI device, or a virtual display: vendorOf). */
function windowsGpu(item) {
    const match = /^PCI\\VEN_([0-9A-F]{4})/iu.exec(String(item && item.id || ''));
    const vendor = match ? vendorOf(match[1]) : null;
    if (!vendor) return null;
    return { vendor, name: String(item.name || '').trim() || vendor.toUpperCase() + ' GPU', memoryMiB: registryMiB(item.qw) || registryMiB(item.dw), pci: windowsPci(item.location) };
}
/** v0.8.19.196: the first line of a text, at most 160 letters. */
function firstLine(text) { return String(text || '').trim().split(/\r?\n/u)[0].slice(0, 160); }
/** v0.8.19.196: WINDOWS_SCRIPT's answer as { how, list }, or { problem } (why there is none). */
function windowsAnswer(result) {
    if (result.error) return { problem: 'PowerShell could not be started (' + (result.error.code || result.error.message) + ')' };
    if (result.status !== 0) return { problem: 'PowerShell ended with code ' + result.status + (firstLine(result.stderr) ? ': ' + firstLine(result.stderr) : '') };
    try {
        const answer = JSON.parse(String(result.stdout || '').replace(/^\uFEFF/u, ''));
        return { how: String(answer.how || ''), list: Array.isArray(answer.list) ? answer.list : [answer.list].filter(Boolean) };
    } catch { return { problem: 'PowerShell did not answer with the list (' + (firstLine(result.stdout) || firstLine(result.stderr) || 'nothing') + ')' }; }
}
/** v0.8.19.196: why a list of display devices has no GPU (null when it has one). */
function noGpuReason(list, gpus) {
    if (gpus.length) return null;
    if (!list.length) return 'no display device was found (Get-PnpDevice, Win32_VideoController, the registry)';
    return 'no display device but a virtual or basic one: ' + list.map((item) => String(item.name || item.id)).join(', ');
}
/** v0.8.19.196: Windows PowerShell by its full path when the system's folder is known (not by the PATH of whoever started this). */
function windowsPowerShell(env) {
    const root = env.SystemRoot || env.windir;
    return root ? path.win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : 'powershell.exe';
}
/** Windows: { gpus, how (the way that found them), problem (why there is none, or null) }. */
function windowsGpus(spawnSync, shell) {
    const result = spawnSync(shell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encodedCommand(WINDOWS_SCRIPT)], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
    const answer = windowsAnswer(result);
    if (answer.problem) return { gpus: [], how: '', problem: answer.problem };
    const gpus = answer.list.map(windowsGpu).filter(Boolean);
    return { gpus, how: answer.how, problem: noGpuReason(answer.list, gpus) };
}

/** A file's text, trimmed; null when it cannot be read. */
function readText(file, readFile) {
    try { return String(readFile(file)).trim(); } catch { return null; }
}
/** Linux: one card of /sys/class/drm (card0, card1, ...; not its connectors) as a GPU, or null. */
function linuxCard(card, sys, readFile) {
    const device = path.posix.join(sys, card, 'device');
    const vendor = vendorOf(readText(path.posix.join(device, 'vendor'), readFile));
    if (!vendor) return null;
    const uevent = readText(path.posix.join(device, 'uevent'), readFile) || '';
    const slot = /^PCI_SLOT_NAME=(.+)$/mu.exec(uevent);
    const vram = Number(readText(path.posix.join(device, 'mem_info_vram_total'), readFile)); // amdgpu
    const product = readText(path.posix.join(device, 'product_name'), readFile);
    const id = (readText(path.posix.join(device, 'device'), readFile) || '').replace(/^0x/u, '');
    return { vendor, name: product || vendor.toUpperCase() + ' GPU (' + id + ')', named: Boolean(product), memoryMiB: vram > 0 ? Math.round(vram / 1048576) : null, pci: slot ? normalPci(slot[1]) : null };
}
/** v0.8.19.195: lspci's names of the PCI devices by their address ({} without lspci: the list then names a GPU by its ids). */
function lspciNames(capture) {
    const names = {};
    for (const line of String(capture('lspci', ['-D', '-mm']) || '').split(/\r?\n/u)) {
        const parts = [...line.matchAll(/"([^"]*)"/gu)].map((match) => match[1]);
        const pci = normalPci(line.split(' ')[0]);
        if (pci && parts.length >= 3) names[pci] = (parts[1] + ' ' + parts[2]).replace(/\s+/gu, ' ').trim();
    }
    return names;
}
/** A GPU of the Linux list with lspci's name, and nvidia-smi's name and memory when it lists the same PCI address. */
function withNvidiaSmi(gpu, smi) {
    const same = gpu.vendor === 'nvidia' ? smi.find((item) => item.pci === gpu.pci) : null;
    return same ? { ...gpu, name: same.name, memoryMiB: same.memoryMiB } : gpu;
}
function withLspci(gpu, names) { return gpu.pci && names[gpu.pci] && !gpu.named ? { ...gpu, name: names[gpu.pci] } : gpu; }
function linuxGpus({ capture, readFile, readdir, sys = '/sys/class/drm' }) {
    let cards = [];
    try { cards = readdir(sys).filter((name) => /^card\d+$/u.test(name)); } catch { cards = []; }
    const smi = nvidiaSmiGpus(capture);
    const names = lspciNames(capture);
    return cards.map((card) => linuxCard(card, sys, readFile)).filter(Boolean).map((gpu) => withNvidiaSmi(withLspci(gpu, names), smi)).map(({ named: _named, ...gpu }) => gpu);
}

/** macOS: system_profiler's name of the GPU (sppci_model), or null. */
function macGpuName(capture) {
    try { return JSON.parse(capture('system_profiler', ['SPDisplaysDataType', '-json']) || '{}').SPDisplaysDataType[0].sppci_model || null; } catch { return null; }
}
/** macOS: Apple silicon's GPU (its memory is the unified memory: llm-catalog.js memoryOf); an Intel Mac's GPUs are not used by Ollama. */
function macGpus({ arch, capture }) {
    if (arch !== 'arm64') return [];
    const name = macGpuName(capture) || String(capture('sysctl', ['-n', 'machdep.cpu.brand_string']) || 'Apple silicon').trim();
    return [{ vendor: 'apple', name: name + ' GPU', memoryMiB: null, pci: null }];
}

/**
 * v0.8.19.196: the GPUs of this PC and how they were found: { gpus: [{ index, vendor: "amd" | "intel" | "nvidia" | "apple", name,
 * memoryMiB (null: not known), pci (null: not known) }] in PCI order, how, problem (why there is none, or null) }. `deps` for
 * the tests: platform, arch, capture (a command's output or null), spawnSync (Windows' PowerShell), readFile, readdir.
 */
function detectGpus(deps = {}) {
    const platform = deps.platform || process.platform;
    const capture = deps.capture || (() => null);
    const readFile = deps.readFile || ((file) => fs.readFileSync(file, 'utf8'));
    const readdir = deps.readdir || ((dir) => fs.readdirSync(dir));
    const spawnSync = deps.spawnSync || childProcess.spawnSync;
    const shell = windowsPowerShell(deps.env || process.env);
    const listed = (gpus, how, empty) => ({ gpus, how, problem: gpus.length ? null : empty });
    const finders = {
        win32: () => windowsGpus(spawnSync, shell),
        linux: () => listed(linuxGpus({ capture, readFile, readdir }), '/sys/class/drm', 'no GPU in /sys/class/drm'),
        darwin: () => listed(macGpus({ arch: deps.arch || process.arch, capture }), 'system_profiler', null),
    };
    const found = finders[platform] ? finders[platform]() : listed([], '', null);
    return { ...found, gpus: numbered(found.gpus) };
}
/** The GPUs of this PC (detectGpus without how and why). */
function systemGpus(deps = {}) { return detectGpus(deps).gpus; }

module.exports = { VENDORS, VIRTUAL_VENDORS, vendorOf, pciAddress, normalPci, windowsPci, numbered, nvidiaSmiGpus, WINDOWS_SCRIPT, encodedCommand, registryMiB, windowsGpu, firstLine, windowsAnswer, noGpuReason, windowsPowerShell, windowsGpus, linuxCard, lspciNames, withLspci, linuxGpus, macGpuName, macGpus, detectGpus, systemGpus };
