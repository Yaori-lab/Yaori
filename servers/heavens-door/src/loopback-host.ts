import type { IncomingMessage, ServerResponse } from "node:http";

/**
 * v0.8.13.12: every server here listens on 127.0.0.1 only, yet a web page can still reach one by pointing a name of its
 * own at 127.0.0.1 (DNS rebinding). The browser then treats that page and the server as one site and lets the page read
 * the answers (chats, settings). Such a request carries the page's name in its Host header, so only loopback names are
 * served.
 * T192 (0.9.2, [Use from other devices on the LAN]): with that setting on, Akane Chat and the screens it starts also listen
 * on the LAN and serve this PC's own private IPv4 addresses on the LAN as names (serveLanHosts). Still no other name: a
 * page that points a name of its own at this PC is refused as before.
 */
const LOOPBACK_NAMES = new Set(["127.0.0.1", "localhost", "[::1]"]);
/** T192: the environment variable by which Akane Chat tells a screen it starts the LAN addresses to serve ("" or none: none). */
export const LAN_HOSTS_ENV = "YAORI_LAN_HOSTS";
const PRIVATE_IPV4 = /^(?:10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|192\.168)\.\d{1,3}\.\d{1,3}$/u;
const lanNames = new Set<string>();

/** T192: serve these private IPv4 addresses of this PC as names too (none: loopback only). An address that is not one is an error. */
export function serveLanHosts(addresses: readonly string[]): void {
    for (const address of addresses) if (!PRIVATE_IPV4.test(address) || address.split(".").some((part) => Number(part) > 255)) throw new Error(`Not a private IPv4 address on the LAN: ${address}`);
    lanNames.clear();
    for (const address of addresses) lanNames.add(address);
}
/** T192: the LAN addresses served (none while the setting is off). */
export function servedLanHosts(): string[] { return [...lanNames]; }
/** T192: serves the LAN addresses given in LAN_HOSTS_ENV (comma separated), checked as serveLanHosts checks them. */
export function serveLanHostsOfEnv(env: NodeJS.ProcessEnv = process.env): string[] {
    const given = (env[LAN_HOSTS_ENV] ?? "").split(",").map((item) => item.trim()).filter((item) => item !== "");
    serveLanHosts(given);
    return given;
}
/** T192: the address to listen on: every address while LAN addresses are served, else `loopback` (127.0.0.1). */
export function listenHost(loopback = "127.0.0.1"): string { return lanNames.size ? "0.0.0.0" : loopback; }
/** T192: CSP sources of the LAN addresses served, each on `port` ("*": any): " http://192.168.0.20:*", or "" when none. */
export function lanSources(port: number | "*" = "*"): string { return [...lanNames].map((address) => ` http://${address}:${port}`).join(""); }

/** T311 (A83-03): whether a host name (no port) is a loopback name of this computer. */
export function isLoopbackName(hostname: string): boolean { return LOOPBACK_NAMES.has(hostname.trim().toLowerCase()); }
/** Whether a host name (no port) names this computer: a loopback name, or a LAN address served (T192). */
export function isThisComputerName(hostname: string): boolean {
    const name = hostname.trim().toLowerCase();
    return LOOPBACK_NAMES.has(name) || lanNames.has(name);
}
/** Whether a Host header names this computer by a loopback name. A request without one is not from a browser (browsers always send it). */
export function isLoopbackHost(host: string | undefined): boolean {
    if (host === undefined) return true;
    return LOOPBACK_NAMES.has(host.trim().toLowerCase().replace(/:\d{1,5}$/u, ""));
}
/** T192: whether a Host header names this computer (isThisComputerName, with its port); none: not a browser. */
export function isThisComputerHost(host: string | undefined): boolean {
    if (host === undefined) return true;
    return isThisComputerName(host.trim().replace(/:\d{1,5}$/u, ""));
}
/**
 * Whether a page's Origin is this computer's page on `port` (http or https); a request without one is not from a browser.
 * T192: the one check of an Origin of every server (each had its own list of loopback names).
 */
export function isOwnOrigin(origin: string | undefined, port: number): boolean {
    if (!origin) return true;
    try {
        const value = new URL(origin);
        return isThisComputerName(value.hostname) && value.port === String(port) && ["http:", "https:"].includes(value.protocol);
    } catch { return false; }
}
/** T192: the host name the browser reached this server by when it is a LAN address served (another device), else 127.0.0.1: the host of the other screens' addresses it is given. */
export function browserHostName(req: IncomingMessage): string {
    const name = (req.headers.host ?? "").trim().toLowerCase().replace(/:\d{1,5}$/u, "");
    return lanNames.has(name) ? name : "127.0.0.1";
}

/** Answers 403 to a request for another name; true when it did (the request is not handled further). */
export function refuseForeignHost(req: IncomingMessage, res: ServerResponse): boolean {
    if (isThisComputerHost(req.headers.host)) return false;
    res.writeHead(403, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", connection: "close" });
    res.end(JSON.stringify({ error: "Host not allowed" }));
    return true;
}
