'use strict';
// v0.8.15.147: what the setups of local servers share (setup-qwen-embedding.js since v0.8.15.145, setup-bge-m3-sparse.js
// since v0.8.15.147): running commands, waiting, asking, this PC's LAN addresses and the firewall steps of --lan.
// Plain JavaScript, English console text only.
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const launch = require('./local-launch.js');
const { startHidden } = launch;

/** The port of this PC's Ollama (T73, R13: its one place): Qwen3-Embedding, the candidates that are not shipped, and with --multi-gpu the
 * balancer in front of every GPU's Ollama (setup-qwen-embedding.js, setup-local-llm.js, speech-llm-server.js serverOf, ui-backend.js). */
const OLLAMA_PORT = 11434;

const PRIVATE_V4 = [[10, 0, 8], [172, 16, 12], [192, 168, 16]];
function v4(address) { return address.split('.').reduce((value, part) => ((value << 8) | Number(part)) >>> 0, 0); }
function dotted(value) { return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join('.'); }

// Adapters of containers, virtual machines and VPNs are not the LAN (Docker, WSL / Hyper-V, VirtualBox, VMware, Tailscale ...).
const VIRTUAL_ADAPTER = /^(?:docker|br-|veth|virbr|vmnet|vboxnet|lxc|lxd|cni|flannel|podman|tailscale|zt|tun|tap|wg|utun)|vEthernet|VirtualBox|VMware|Hyper-V|WSL/iu;

/** This PC's private IPv4 addresses on the LAN and their networks (CIDR), from os.networkInterfaces(); 192.168.x first, then 10.x, then 172.16-31.x. */
/**
 * v0.8.15.156 (the reviews of v0.8.15.155 ran the tests where os.networkInterfaces() throws "uv_interface_addresses …"): the
 * network interfaces, or none when the system will not tell them (no LAN address is found then, as on a PC without one).
 */
function networkInterfaces() {
    try { return os.networkInterfaces(); } catch { return {}; }
}

/** 0.9.1 (R24, T54: lanAddresses, 20, by its roles): the length of an address's network prefix, from its CIDR or else its netmask. */
function prefixBits(item) {
    if (item.cidr && /\/(\d+)$/u.test(item.cidr)) return Number(item.cidr.split('/')[1]);
    return String(item.netmask || '').split('.').reduce((count, part) => count + (Number(part).toString(2).match(/1/gu) || []).length, 0);
}
/** An interface's address as a private IPv4 address on the LAN with its network ({ address, network }), or null when it is not one. */
function privateLanEntry(item) {
    if (!item || item.internal || (item.family !== 'IPv4' && item.family !== 4) || !/^\d+\.\d+\.\d+\.\d+$/u.test(item.address)) return null;
    const address = v4(item.address);
    if (!PRIVATE_V4.some(([a, b, bits]) => (address >>> (32 - bits)) === (v4(a + '.' + b + '.0.0') >>> (32 - bits)))) return null;
    const bits = prefixBits(item);
    if (!(bits >= 8 && bits <= 32)) return null;
    const mask = bits === 32 ? 0xffffffff : ((0xffffffff << (32 - bits)) >>> 0);
    return { address: item.address, network: dotted((address & mask) >>> 0) + '/' + bits };
}
function lanAddresses(interfaces = networkInterfaces()) {
    const found = [];
    for (const [name, list] of Object.entries(interfaces || {})) {
        if (VIRTUAL_ADAPTER.test(name)) continue;
        for (const item of list || []) {
            const entry = privateLanEntry(item);
            if (entry && !found.some((other) => other.address === entry.address)) found.push(entry);
        }
    }
    const rank = (entry) => (entry.address.startsWith('192.168.') ? 0 : entry.address.startsWith('10.') ? 1 : 2);
    return found.sort((a, b) => rank(a) - rank(b));
}
/**
 * T73 (R13: the judge and the words of --lan were in six setups): what a setup listens on. With --lan (`lan` true): this PC's LAN
 * addresses, their networks (the firewall's) and every address; none found is said (--lan cannot open `what` to it) and gives null.
 * Without it: this PC only.
 */
function lanTarget(lan, interfaces, what, logError) {
    if (!lan) return { lan: [], networks: [], bind: '127.0.0.1' };
    const found = lanAddresses(interfaces);
    if (!found.length) { logError('ERROR: This PC has no private IPv4 address on a LAN (10.x, 172.16-31.x, 192.168.x), so --lan cannot open ' + what + ' to it.'); return null; }
    return { lan: found, networks: [...new Set(found.map((entry) => entry.network))], bind: '0.0.0.0' };
}

/**
 * v0.8.15.157 (once the firewall's question is missed there may be no second chance to allow it): when a program
 * first listens on the network, Windows asks whether it may be reached ("Windows Defender Firewall has blocked some
 * features of this app"). Cancelled or closed, Windows keeps rules that block that program, and it does not ask again;
 * a block rule wins over our rule that allows the port, so the other PCs cannot reach the server although this PC can
 * (its own address does not go through the firewall). The PowerShell that finds those rules: "list" prints their names,
 * "check" exits 0 only when there is none, "narrow" takes the server's port out of them (run as an administrator).
 * v0.8.15.160 (SA158-01 of the static analysis and SEC158-01 of the security review of v0.8.15.157): only the rules Windows
 * made from that question: their name is Windows' own ("TCP Query User{…}…"), their program is one of `programs` by its
 * full path (not another program of the same file name), and they are for private or domain networks only (a rule that
 * is also for public networks stays: the port is opened to private and domain networks only). Until 157 every enabled
 * inbound block rule of a program of that file name was turned off, also one an administrator made on purpose.
 * v0.8.15.161 (SA158-01 / SEC158-01 again, of the reviews of v0.8.15.160): a rule is no longer turned off as a whole, which
 * opened every port of the program and to every address. Only the rules that cover TCP `port` are found (protocol TCP or
 * any, local port any or a list or range with it), and a TCP rule for every port keeps blocking every other port: its
 * local ports become all but `port` (1-<port-1> and <port+1>-65535). On `port` our rule then decides (the local subnet
 * only). A rule for any protocol, or one whose local ports name a keyword (RPC ...), is left as it is: "check" still finds it
 * and the setup says to look at it in "Windows Defender Firewall with Advanced Security". T263: a rule of ports and ranges
 * (one narrowed for another port before) has `port` taken out of the item that covers it (PORTS_LEFT).
 * v0.8.15.164 (SA158-01 / SEC158-01 still open in the reviews of v0.8.15.163.1): taking the port out of a block rule
 * takes it out for every address the rule covered, so an allow rule that lets more than the local subnet reach that port
 * (one an administrator made, for the program or for any program) would then let them in. "wide" lists such allow rules
 * (enabled, inbound, on private or domain networks, TCP or any protocol, covering `port`, for one of `programs` or any
 * program, with a remote address other than LocalSubnet; not our own rule `ownRule`); with any, the block rules are left
 * as they are and the setup stops, naming them ("narrow" checks again and changes nothing then).
 */
/**
 * T263: a block rule's local ports without $port, as "narrow" sets them: each item (Any = 1-65535, a range, a port) is kept when it
 * does not cover $port, else split around it (1-8009 and 8011-65535 for 8010). A rule narrowed for one port of Yaori's LAN is a
 * list of ranges, and the next port is taken out of those ranges too (it was left, so only the first port was ever opened).
 */
const PORTS_LEFT = "foreach ($item in @($filter.LocalPort)) { $text = [string]$item; " +
    "if ($text -eq 'Any') { $low = 1; $high = 65535 } elseif ($text -match '^(\\d+)-(\\d+)$') { $low = [int]$Matches[1]; $high = [int]$Matches[2] } else { $low = [int]$text; $high = $low }; " +
    "if ($port -lt $low -or $port -gt $high) { $text } else { " +
    "if ($low -lt $port) { if ($low -eq $port - 1) { [string]$low } else { [string]$low + '-' + ($port - 1) } }; " +
    "if ($high -gt $port) { if ($high -eq $port + 1) { [string]$high } else { [string]($port + 1) + '-' + $high } } } }";
function blockedProgramsScript(programs, mode, port, ownRule = '') {
    const tcpPort = Math.floor(Number(port));
    if (!(tcpPort >= 1 && tcpPort <= 65535)) throw new Error('blockedProgramsScript: a TCP port is needed');
    const paths = programs.map((file) => "'" + String(file).toLowerCase().replace(/'/gu, "''") + "'").join(',');
    const find = '$port = ' + tcpPort + '; $paths = @(' + paths + '); ' +
        '$covers = { param($ports) foreach ($item in @($ports)) { $text = [string]$item; if ($text -eq \'Any\' -or $text -eq [string]$port) { return $true }; ' +
        "if ($text -match '^(\\d+)-(\\d+)$' -and [int]$Matches[1] -le $port -and [int]$Matches[2] -ge $port) { return $true } }; return $false }; " +
        '$rules = @(Get-NetFirewallApplicationFilter -ErrorAction SilentlyContinue | Where-Object { ' +
        '$paths -contains ([Environment]::ExpandEnvironmentVariables([string]$_.Program)).Trim().ToLowerInvariant() } | Get-NetFirewallRule -ErrorAction SilentlyContinue | Where-Object { ' +
        "[string]$_.Direction -eq 'Inbound' -and [string]$_.Action -eq 'Block' -and [string]$_.Enabled -eq 'True' -and [string]$_.Name -like '*Query User{*' -and " +
        "[string]$_.Profile -match 'Private|Domain' -and [string]$_.Profile -notmatch 'Public|Any' } | Where-Object { " +
        "$filter = $_ | Get-NetFirewallPortFilter -ErrorAction SilentlyContinue; @('TCP', 'Any') -contains [string]$filter.Protocol -and (& $covers $filter.LocalPort) }); ";
    const wide = "$own = '" + String(ownRule).replace(/'/gu, "''") + "'; " +
        "$wide = @(Get-NetFirewallRule -Direction Inbound -Action Allow -Enabled True -ErrorAction SilentlyContinue | Where-Object { " +
        "[string]$_.Profile -match 'Private|Domain|Any' -and -not ($own -and [string]$_.DisplayName -eq $own) } | Where-Object { " +
        "$filter = $_ | Get-NetFirewallPortFilter -ErrorAction SilentlyContinue; " +
        "$program = [string]($_ | Get-NetFirewallApplicationFilter -ErrorAction SilentlyContinue).Program; " +
        "$remote = @(($_ | Get-NetFirewallAddressFilter -ErrorAction SilentlyContinue).RemoteAddress | ForEach-Object { [string]$_ }); " +
        "@('TCP', 'Any') -contains [string]$filter.Protocol -and (& $covers $filter.LocalPort) -and " +
        "($program -eq 'Any' -or $paths -contains ([Environment]::ExpandEnvironmentVariables($program)).Trim().ToLowerInvariant()) -and " +
        "@($remote | Where-Object { $_ -ne 'LocalSubnet' }).Count -gt 0 }); ";
    if (mode === 'wide') return find + wide + '$wide | ForEach-Object { $_.DisplayName + " (" + [string]$_.Profile + ", " + ((@(($_ | Get-NetFirewallAddressFilter).RemoteAddress) | ForEach-Object { [string]$_ }) -join " ") + ")" }; exit 0';
    if (mode === 'list') return find + '$rules | ForEach-Object { $_.DisplayName + " (" + [string]$_.Profile + ")" }; exit 0';
    if (mode === 'check') return find + 'if ($rules.Count) { exit 1 } else { exit 0 }';
    return find + wide + 'if ($wide.Count) { exit 2 }; ' + "$rules | Where-Object { $filter = $_ | Get-NetFirewallPortFilter; [string]$filter.Protocol -eq 'TCP' -and " +
        "@(@($filter.LocalPort) | Where-Object { [string]$_ -notmatch '^(Any|\\d+|\\d+-\\d+)$' }).Count -eq 0 } | " +
        'ForEach-Object { $filter = $_ | Get-NetFirewallPortFilter; $left = @(' + PORTS_LEFT + '); if ($left.Count) { $filter | Set-NetFirewallPortFilter -LocalPort $left } }';
}
/**
 * T263: the PowerShell that prints the adapters (Ethernet, Wi-Fi ...) whose network Windows calls "Public" among those of `addresses` (this PC's LAN
 * addresses), one a line: the firewall rule of --lan and of [Use from other devices on the LAN] is for private and domain
 * networks only, so nothing on a public one reaches this PC.
 */
function publicNetworksScript(addresses) {
    const listed = addresses.filter((address) => /^\d+\.\d+\.\d+\.\d+$/u.test(address)).map((address) => "'" + address + "'").join(',');
    return '$addresses = @(' + listed + '); @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $addresses -contains [string]$_.IPAddress } | ' +
        'ForEach-Object { Get-NetConnectionProfile -InterfaceIndex $_.InterfaceIndex -ErrorAction SilentlyContinue } | ' +
        "Where-Object { [string]$_.NetworkCategory -eq 'Public' } | ForEach-Object { [string]$_.InterfaceAlias }) | Select-Object -Unique; exit 0";
}
/** A PowerShell command line for a script (as -EncodedCommand: no quoting of names and paths with spaces). */
function encodedPowerShell(script) {
    return ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
}

/**
 * The firewall steps of --lan for TCP `port`, opened to the LAN only: on Windows a rule `ruleName` for the local subnet on
 * private and domain networks (added as an administrator, unless it is there), on Linux ufw or firewalld from each of
 * `networks`. macOS asks by itself when the server first listens. Returns { steps, notes }; nothing is run here.
 * v0.8.15.157: on Windows, first the rules that block the server's `programs` (blockedProgramsScript), when there are any
 * (`capture` lists them; it is runCapture).
 */
function firewallPlan({ platform = process.platform, port, networks = [], ruleName, run = runQuiet, programs = [], capture = runCapture, ifRuleMissing = false } = {}) {
    if (platform === 'win32') return windowsFirewallPlan({ port, ruleName, run, programs, capture, ifRuleMissing });
    if (platform === 'darwin') return { steps: [], notes: [] };
    return linuxFirewallPlan({ port, networks, run });
}

/**
 * The Windows steps of firewallPlan: the step for the rules that block the server's `programs` (blockedProgramsSteps), then
 * the allow rule `ruleName` for the local subnet unless it is there, and the notes on private networks and on the check.
 * T256 (0.9.49): `ifRuleMissing` (Akane Chat at a start serving the LAN): only the steps still needed, without the notes.
 * T263: that is the allow rule when it is not there, and also the block rules' step when Windows made them after the allow rule
 * (its question comes when the server first listens on the LAN, after the rule was added): no step when neither is needed.
 */
function windowsFirewallPlan({ port, ruleName, run, programs, capture, ifRuleMissing }) {
    const ruleThere = run('netsh', ['advfirewall', 'firewall', 'show', 'rule', 'name=' + ruleName]).ok;
    const steps = blockedProgramsSteps({ port, ruleName, programs, capture });
    if (ruleThere && ifRuleMissing) return { steps, notes: [] };
    const notes = [];
    const rule = 'advfirewall firewall add rule name=' + ruleName + ' dir=in action=allow protocol=TCP localport=' + port + ' profile=private,domain remoteip=localsubnet';
    if (!ruleThere) {
        steps.push({ text: 'open TCP ' + port + ' in the Windows firewall to the local subnet only (Windows asks for an administrator)', command: 'powershell.exe',
            args: ['-NoProfile', '-NonInteractive', '-Command', "Start-Process -FilePath netsh -ArgumentList '" + rule + "' -Verb RunAs -Wait -WindowStyle Hidden"],
            verify: { command: 'netsh', args: ['advfirewall', 'firewall', 'show', 'rule', 'name=' + ruleName] } });
    }
    notes.push('The rule is for private networks: if Windows calls this network "Public", set it to "Private" in the network settings.');
    // v0.8.15.157: the check on this PC's LAN address does not go through the firewall (Windows lets a PC reach itself).
    notes.push('The check on the LAN address above is made from this PC, which the firewall does not stop: check it from the PC that runs Yaori too ("Add local AI models" there: "Local server / another PC", this PC\'s address, [Check the connection]).');
    return { steps, notes };
}

/**
 * The step for the Windows firewall rules that block the server's `programs` on TCP `port`: none when none block it, a
 * check that leaves them as they are when other rules allow the port from more than the local subnet, otherwise taking
 * the port out of them. Returns the steps (none or one).
 */
function blockedProgramsSteps({ port, ruleName, programs, capture }) {
    const steps = [];
    const blocked = programs.length ? String(capture('powershell.exe', encodedPowerShell(blockedProgramsScript(programs, 'list', port))) || '').split(/\r?\n/u).map((line) => line.trim()).filter(Boolean) : [];
    // v0.8.15.164: allow rules that would let more than the local subnet in once the port is out of the block rules.
    const wide = blocked.length ? String(capture('powershell.exe', encodedPowerShell(blockedProgramsScript(programs, 'wide', port, ruleName))) || '').split(/\r?\n/u).map((line) => line.trim()).filter(Boolean) : [];
    if (blocked.length && wide.length) {
        const names = [...new Set(programs.map((file) => file.split(/[\\/]/u).pop()))].join(' / '); // v0.8.19.168: each name once (Ollama in two folders)
        const check = encodedPowerShell(blockedProgramsScript(programs, 'check', port));
        steps.push({ text: 'leave the Windows firewall rules that block ' + names + ' as they are (' + [...new Set(blocked)].join(', ') + '): other rules allow TCP ' + port + ' from more than the local subnet (' + [...new Set(wide)].join(', ') + ')',
            command: 'powershell.exe', args: check, verify: { command: 'powershell.exe', args: check },
            failure: 'TCP ' + port + ' is blocked for ' + names + ' by the rules Windows made when its question "allow access?" was cancelled or closed (' + [...new Set(blocked)].join(', ') + '), and other rules allow it from more than the local subnet (' + [...new Set(wide)].join(', ') + '): taking the port out of the block rules would let those addresses in, so nothing was changed. Look at them in "Windows Defender Firewall with Advanced Security": limit those allow rules to the local subnet (or turn them off), then run this again.' });
    } else if (blocked.length) {
        const narrow = encodedPowerShell(blockedProgramsScript(programs, 'narrow', port, ruleName)).map((arg) => "'" + arg + "'").join(',');
        const names = [...new Set(programs.map((file) => file.split(/[\\/]/u).pop()))].join(' / '); // v0.8.19.168: each name once (Ollama in two folders)
        steps.push({ text: 'take TCP ' + port + ' out of the Windows firewall rules that block ' + names + ' (' + [...new Set(blocked)].join(', ') + '): only those Windows made when its question "allow access?" was cancelled or closed, on private and domain networks; they keep blocking every other port, and rules for public networks and rules made otherwise stay (Windows asks for an administrator)',
            command: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath powershell.exe -ArgumentList ' + narrow + ' -Verb RunAs -Wait -WindowStyle Hidden'],
            verify: { command: 'powershell.exe', args: encodedPowerShell(blockedProgramsScript(programs, 'check', port)) },
            failure: 'The Windows firewall rules that block ' + names + ' still block TCP ' + port + ' (the administrator\'s approval may have been refused, or a rule is for any protocol or names a keyword port, which this setup leaves as it is). Run this again, or look at them in "Windows Defender Firewall with Advanced Security" (Inbound Rules: ' + [...new Set(blocked)].join(', ') + ').' });
    }
    return steps;
}

/** The Linux steps of firewallPlan: ufw or firewalld rules for TCP `port` from each of `networks`, or a note when neither is active. */
function linuxFirewallPlan({ port, networks, run }) {
    const steps = [];
    const notes = [];
    if (run('systemctl', ['is-active', '--quiet', 'ufw']).ok) {
        for (const network of networks) steps.push({ text: 'ufw: allow TCP ' + port + ' from ' + network + ' only', command: 'sudo', args: ['ufw', 'allow', 'from', network, 'to', 'any', 'port', String(port), 'proto', 'tcp'] });
    } else if (run('systemctl', ['is-active', '--quiet', 'firewalld']).ok) {
        for (const network of networks) {
            steps.push({ text: 'firewalld: allow TCP ' + port + ' from ' + network + ' only', command: 'sudo',
                args: ['firewall-cmd', '--permanent', '--add-rich-rule=rule family="ipv4" source address="' + network + '" port port="' + port + '" protocol="tcp" accept'] });
        }
        if (networks.length) steps.push({ text: 'firewalld: reload', command: 'sudo', args: ['firewall-cmd', '--reload'] });
    } else {
        notes.push('No active ufw or firewalld was found, so no firewall rule was added. With another firewall, allow TCP ' + port + ' from the LAN only.');
    }
    return { steps, notes };
}

/** T73 (R13: the setups and the downloads each asked it in a copy of their own): whether `name` is a program on this PC's PATH. */
function onPath(name, quiet = runQuiet, platform = process.platform) {
    return Boolean(quiet(platform === 'win32' ? 'where' : 'which', [name]).ok);
}
/**
 * T73 (R13: three setups made them in a copy of their own): the commands a llama.cpp program is downloaded with
 * (llama-cpp-release.js installLlamaCppProgram): `which` finds a program on the PATH, `run` unpacks a download, for up to 10 minutes.
 */
function programTools(quiet = runQuiet, platform = process.platform) {
    return { which: (name) => onPath(name, quiet, platform), run: (command, args) => quiet(command, args, { timeout: 600000 }) };
}
function runQuiet(command, args, options = {}) {
    try {
        const result = childProcess.spawnSync(command, args, { stdio: 'ignore', windowsHide: true, timeout: 30000, ...options });
        return { ok: !result.error && result.status === 0 };
    } catch {
        return { ok: false };
    }
}

/** A command's standard output (trimmed), or null when it fails. */
function runCapture(command, args, options = {}) {
    try {
        const result = childProcess.spawnSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, timeout: 30000, ...options });
        return !result.error && result.status === 0 ? String(result.stdout || '').trim() : null;
    } catch {
        return null;
    }
}

/** v0.8.15.155: a command's exit and its messages (standard output and error, trimmed), to say why it failed. */
function runOutput(command, args, options = {}) {
    try {
        const result = childProcess.spawnSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: 60000, ...options });
        return { ok: !result.error && result.status === 0, output: [result.stdout, result.stderr, result.error && result.error.message].filter(Boolean).join('\n').trim() };
    } catch (error) {
        return { ok: false, output: error && error.message ? error.message : String(error) };
    }
}

function runShown(command, args, options = {}) {
    // v0.8.15.163: `silent` shows nothing of it (taskkill writes in the console's code page, which the log shows garbled).
    const { input, quietOutput, silent, ...rest } = options;
    const stdio = silent ? 'ignore' : input !== undefined ? ['pipe', quietOutput ? 'ignore' : 'inherit', 'inherit'] : 'inherit';
    const result = childProcess.spawnSync(command, args, { stdio, ...(input !== undefined ? { input } : {}), ...rest });
    return { ok: !result.error && result.status === 0, status: result.status, error: result.error };
}

/** T307: how much of a program's last messages runShownTail keeps (the lines that say why it failed; a progress bar's are short). */
const TAIL_CHARS = 4000;
/**
 * T307: a program run with its messages shown as they come (as runShown) and the end of them kept, for a caller that tells its
 * failures apart (ollama-pull.js). Resolves to { ok, status, error, tail }.
 */
function runShownTail(command, args, options = {}) {
    return new Promise((resolve) => {
        let tail = '';
        const keep = (chunk, out) => { out.write(chunk); tail = (tail + chunk.toString('utf8')).slice(-TAIL_CHARS); };
        let child;
        try { child = childProcess.spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options }); }
        catch (error) { resolve({ ok: false, status: null, error, tail: String(error.message) }); return; }
        child.stdout.on('data', (chunk) => keep(chunk, process.stdout));
        child.stderr.on('data', (chunk) => keep(chunk, process.stderr));
        child.on('error', (error) => resolve({ ok: false, status: null, error, tail: (tail + '\n' + error.message).slice(-TAIL_CHARS) }));
        child.on('close', (status) => resolve({ ok: status === 0, status, error: undefined, tail }));
    });
}

/**
 * v0.8.18.8 (Yaori's update stopped with EBUSY on servers/local/setup): the folder a program the setups
 * start keeps as its current folder. On Windows that folder cannot be renamed or removed while the program runs, and Ollama,
 * its app and Docker Desktop run on after the setup (they are not Yaori's to stop): until 0.8.18.7 they kept the setups'
 * own folder (servers/local/setup), which the update replaces. The user's home folder (else the system's temporary folder)
 * is never replaced by Yaori.
 */
function neutralFolder() {
    for (const dir of [os.homedir(), os.tmpdir()]) { try { if (dir && fs.statSync(dir).isDirectory()) return dir; } catch { /* next */ } }
    return undefined;
}
/** T180: started as start-all starts the local servers (local-launch.js startHidden: on Windows with a hidden console of its own). A start that fails is reported by the wait that follows. */
function startDetached(command, args, env) {
    startHidden(command, args, { cwd: neutralFolder(), env: { ...process.env, ...(env || {}) } });
}

/**
 * v0.8.15.148: downloads `url` into a new folder of the system's temporary folder as `name` (an installer that winget,
 * curl or Homebrew would have fetched); returns the file's path, or throws with the HTTP status.
 */
async function downloadFile(url, name, fetchImpl = fetch) {
    const response = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(1800000) });
    if (!response.ok || !response.body) throw new Error('HTTP ' + response.status + ' from ' + url);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'akanechat-setup-'));
    const file = path.join(dir, name);
    await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(file));
    return file;
}

/**
 * v0.8.15.149 (4.1 of the security review of v0.8.15.148): a downloaded installer is run only when its publisher's
 * signature checks out: Authenticode on Windows (Get-AuthenticodeSignature: Valid), a signed package on macOS
 * (pkgutil --check-signature) or a signed app (codesign --verify). The file's path goes in an environment variable, not in
 * the command line. Returns true when it is valid.
 */
function signatureValid(kind, file, run = runQuiet) {
    if (kind === 'authenticode') {
        return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "if ((Get-AuthenticodeSignature -LiteralPath $env:YAORI_VERIFY_FILE).Status -eq 'Valid') { exit 0 } else { exit 1 }"],
            { env: { ...process.env, YAORI_VERIFY_FILE: file } }).ok;
    }
    if (kind === 'pkg') return run('pkgutil', ['--check-signature', file]).ok;
    if (kind === 'app') return run('codesign', ['--verify', '--deep', '--strict', file]).ok;
    return false;
}

function delay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

/** Waits until `check()` is true (checked at once, then every `intervalMs`) or `timeoutMs` has passed. */
async function waitUntil(check, { timeoutMs = 30000, intervalMs = 500, sleep = delay } = {}) {
    const until = Date.now() + timeoutMs;
    for (;;) {
        if (await check()) return true;
        if (Date.now() >= until) return false;
        await sleep(intervalMs);
    }
}

async function ask(question, input = process.stdin, output = process.stdout) {
    const rl = readline.createInterface({ input, output });
    try {
        return await new Promise((resolve) => {
            rl.question(question, resolve);
            rl.on('close', () => resolve(''));
        });
    } finally {
        rl.close();
    }
}

/**
 * v0.8.19.162 (two logs: "The Ollama server does not answer" with Ollama running, "The program could not be downloaded: fetch
 * failed"): what Node's fetch says beneath "fetch failed" (its cause: a refused connection, a name not found, a time-out, a certificate
 * a security program put in between, a proxy), so the log says why.
 */
function fetchFailure(error) {
    const cause = error && error.cause ? error.cause : null;
    const parts = [error && error.message ? error.message : String(error), cause && cause.code ? cause.code : '', cause && cause.message ? cause.message : ''];
    return [...new Set(parts.filter(Boolean))].join(': ');
}
/** v0.8.19.162: the proxy settings Node may read (the names only, never their values), for the log: "none" when there are none. */
function proxySettings(env = process.env) {
    const names = ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_USE_ENV_PROXY', 'NODE_OPTIONS'].filter((name) => env[name] || env[name.toLowerCase()]);
    return names.length ? names.join(', ') : 'none';
}

/**
 * T73 (R13: SearXNG's, Qwen3-Embedding's and BGE-M3 sparse's setups judged a step of their plan each in a copy of their own): the
 * error to say once a step's command ran (`done`: runShown's answer), or null when it went through. A step with `verify` (a Windows
 * firewall rule) is judged by that check, its own `failure` said, else `refused`; any other by its command (`mayFail`: it may fail),
 * `failed` said.
 */
function stepError(step, done, quiet, refused, failed = 'Could not ' + step.text + '. See the messages above.') {
    if (step.verify) return quiet(step.verify.command, step.verify.args).ok ? null : 'ERROR: ' + (step.failure || refused);
    return done.ok || step.mayFail ? null : 'ERROR: ' + failed;
}
/**
 * T73 (R13: the step runners of Qwen3-Embedding's and the multi-GPU setups each ran it in a copy of their own): a plan step's command
 * run (`shown`: runShown or the tests'), its `input` given; a step that says quiet (v0.8.15.163: taskkill's lines are in the console's
 * code page, garbled in the log) without its output; with `env` and the step's own when given. runShown's answer.
 */
function stepRun(step, shown, env = null) {
    return shown(step.command, step.args, { ...(step.input !== undefined ? { input: step.input, quietOutput: step.quietOutput } : {}), ...(step.quiet ? { silent: true } : {}), ...(env ? { env: { ...env, ...(step.env || {}) } } : {}) });
}
/** What the setups run with --lan say when the firewall rule for `port` was not added (stepError's `refused`). */
function ruleRefused(port) {
    return 'The firewall rule was not added (the administrator\'s approval may have been refused). Run this with --lan again, or allow TCP ' + port + ' from the local subnet yourself.';
}
/**
 * T73 (R13: the image server, the balancer and llama-server did it each in a copy of their own): the steps of firewallPlan run
 * one after another and its notes said; true when every rule went through (stepError), else false with what to do said.
 */
function firewallOpened(firewall, port, { log, logError, shown, quiet }) {
    const refused = 'The firewall rule for port ' + port + ' was not added (the administrator\'s approval may have been refused). Run this again, or allow TCP ' + port + ' from the LAN yourself.';
    for (const step of firewall.steps) {
        log('  - ' + step.text);
        const error = stepError(step, shown(step.command, step.args, {}), quiet, refused, refused);
        if (error) { logError(error); return false; }
    }
    for (const note of firewall.notes) log('Note: ' + note);
    return true;
}
/**
 * T73 (R13: the setups' servers and the content filter each asked it in a copy of their own): whether GET {base}/health answers
 * with 2xx within `timeoutMs` (the question start-all asks a launch.json entry: local-launch.js isHealthy).
 */
function answersHealth(base, fetchImpl = fetch, timeoutMs = 5000) {
    return launch.isHealthy({ health: base + '/health' }, { fetchImpl, timeoutMs });
}
/**
 * T73 (R13; the review of 0.9.24.8: each setup gave its own default of these in a copy): a setup's console, this PC's or the
 * tests' (`deps.log`, `deps.logError`).
 */
function consoleLines(deps) {
    return { log: deps.log || ((line) => console.log(line)), logError: deps.logError || ((line) => console.error(line)) };
}
/** T73 (R13; the review of 0.9.24.8): a file written whole, its folder made first when it is not there (`options`: fs.writeFileSync's). */
function writeWithFolder(file, content, options) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content, options);
}
/**
 * T73 (R13: every setup that writes a server into launch.json made these tools in a copy of its own): launch.json's tools of a
 * setup, this PC's or the tests' (`deps`): an earlier server stopped, the entry (`launchKey`) written and read, a server started
 * (`node`: the Node.js that runs the product's own servers; local-launch.js resolveEntry's own when not given).
 */
function launchTools(deps, { localDir, launchKey, logError, node }) {
    return {
        launchKey,
        stopEntry: deps.stopEntry || ((entry) => launch.stopEntry(launch.resolveEntry(entry, { localDir, node }))),
        startEntry: deps.startEntry || ((entry) => launch.startEntry(launch.resolveEntry(entry, { localDir, node }), { log: logError })),
        writeLaunch: deps.writeLaunchEntry || ((entry) => launch.writeLaunchEntry(localDir, launchKey, entry)),
        writeLaunchAll: deps.writeLaunchEntries || ((entries, options) => launch.writeLaunchEntries(localDir, entries, options)), // T311: several set (and some out) in one write
        readLaunch: deps.readLaunchFile || (() => launch.readLaunchFile(localDir)),
        removeLaunch: deps.removeLaunchEntry || (() => launch.removeLaunchEntry(localDir, launchKey)), // A60-04: a first setup that failed
    };
}

/**
 * v0.8.19.207 (the single commands are gone; a server PC is checked from Yaori's own window): the line a setup opened to
 * the LAN ends with: how the PC that runs Yaori checks this server.
 */
function checkFromAkaneChat(address) {
    return '  - check it from the PC that runs Yaori (installs nothing): in "Add local AI models" choose "Local server / another PC", enter ' + address + ' and press [Check the connection]';
}

/** An Embedding server's vector, as the setups check it: an array of `length` (any, when not given) finite numbers, not all zero. */
function embeddingVector(vector, length = null) {
    return Array.isArray(vector) && vector.length > 0 && (length === null || vector.length === length)
        && vector.every((value) => typeof value === 'number' && Number.isFinite(value)) && vector.some((value) => value !== 0);
}

module.exports = { OLLAMA_PORT, embeddingVector, checkFromAkaneChat, stepRun, stepError, ruleRefused, firewallOpened, answersHealth, launchTools, consoleLines, writeWithFolder, onPath, programTools, fetchFailure, proxySettings, VIRTUAL_ADAPTER, networkInterfaces, lanAddresses, lanTarget, blockedProgramsScript, publicNetworksScript, encodedPowerShell, firewallPlan, runQuiet, runCapture, runOutput, runShown, runShownTail, startDetached, neutralFolder, downloadFile, signatureValid, delay, waitUntil, ask };
