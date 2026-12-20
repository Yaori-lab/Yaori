/**
 * v0.8.15.82 (AC-SEC-01 of the security review of v0.8.15.74): whether an address is a public one — not
 * loopback, private, link-local, shared, documentation, multicast or reserved, nor an IPv6 form that reaches IPv4 or a
 * local network (mapped, NAT64, Teredo, 6to4 …). Moved here unchanged from semantic-knowledge-autonomous-research.ts
 * (which re-exports it as isPublicResearchAddress) so the Misskey file fetch (venues/misskey-file-fetch.ts) uses the same
 * check without loading Autonomous Research.
 */
import { BlockList, isIP } from "node:net";

const IPV6_BLOCKLIST = new BlockList();
for (const [network, prefix] of [
    ["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
    ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001::", 32],
    ["2001:2::", 48], ["2001:10::", 28], ["2001:20::", 28], ["2001:db8::", 32], ["2002::", 16],
] as const) IPV6_BLOCKLIST.addSubnet(network, prefix, "ipv6");

function ipv4Number(address: string): number | null {
    const parts = address.split(".").map(Number);
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
    return (((parts[0]! << 24) >>> 0) + (parts[1]! << 16) + (parts[2]! << 8) + parts[3]!) >>> 0;
}

function ipv4In(address: string, base: string, prefix: number): boolean {
    const value = ipv4Number(address);
    const baseValue = ipv4Number(base);
    if (value == null || baseValue == null) return false;
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (value & mask) === (baseValue & mask);
}

export function isPublicAddress(address: string): boolean {
    const version = isIP(address);
    if (version === 4) {
        const blocked: Array<[string, number]> = [
            ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
            ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
            ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
            ["224.0.0.0", 4], ["240.0.0.0", 4],
        ];
        return !blocked.some(([base, prefix]) => ipv4In(address, base, prefix));
    }
    if (version === 6) {
        const lower = address.toLowerCase();
        // Reject every IPv4-mapped/embedded IPv6 spelling. Allowing a hexadecimal
        // mapped form such as ::ffff:7f00:1 would otherwise bypass IPv4 range checks.
        if (lower.startsWith("::ffff:") || /^::(?:\d+\.){3}\d+$/u.test(lower)) return false;
        // Also reject IPv6 translation/tunnelling/documentation/local ranges that can
        // indirectly reach IPv4/local destinations (NAT64, Teredo, 6to4, etc.).
        return !IPV6_BLOCKLIST.check(address, "ipv6");
    }
    return false;
}
