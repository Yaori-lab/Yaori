import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { PUBLIC_REPOSITORY } from "./yaori-github.ts";
import { placeWrittenSync } from "./durable-file.ts";

/**
 * T322: Mermaid, which draws the diagrams of the chat (mermaid-diagram.js, mermaid-frame.html), is not in the product: Akane Chat gets
 * it once, the first time a diagram is to be drawn, and keeps it in data/mermaid/<version>/ for every screen (this PC's and the LAN's).
 * The version and the files' SHA-256 are fixed here; what is got is used only when both files match. It comes from npm (the package's
 * tarball, checked against npm's own integrity first), else from the copy Yaori Lab keeps beside the public releases (the same two files,
 * attached to the release mermaid-<version> of the public repository). A newer Mermaid comes with a Yaori version that changes this
 * entry; what is kept goes on working when neither place serves it any more. Nothing of the chats is sent: only the files are asked for.
 */
export const MERMAID = {
    name: "Mermaid",
    version: "13.0.0",
    /** Its license (SPDX), as the README says and the SBOM of each release lists it. */
    license: "MIT",
    /** The one script of the browser build (dist/mermaid.min.js), and Mermaid's license (MIT), kept beside it. */
    files: { script: { name: "mermaid.min.js", sha256: "bf855332d909c8a5ec994c173e012110dea009ff1fc5d562cd736a76d4971bc5", inPackage: "package/dist/mermaid.min.js" },
        license: { name: "LICENSE", sha256: "15df3015b013b1cf80d70fcc108c59d5acb281dac7571379dc45c4e4e5be4aaf", inPackage: "package/LICENSE" } },
    npm: { tarball: "https://registry.npmjs.org/mermaid/-/mermaid-13.0.0.tgz", integrity: "sha512-0Uk8PJOpT+swi1Pl+tuja0rpeBFNpC8KXNQwFqyBvggxR3ywmM6fA4JJDSJCTjFvPHSjlly7dsuedjHZR4GGIQ==" },
    copy: `https://github.com/${PUBLIC_REPOSITORY}/releases/download/mermaid-13.0.0/`,
} as const satisfies MermaidPin;

/** The Mermaid that is got: its version, its two files (each with its SHA-256 and its place in the package) and the two places. */
export type MermaidPin = { name: string; version: string; license: string; files: Record<"script" | "license", MermaidFile>; npm: { tarball: string; integrity: string }; copy: string };
type MermaidFile = { name: string; sha256: string; inPackage: string };

/**
 * The Content-Security-Policy of the frame a diagram is drawn in (mermaid-frame.html), framed by the pages `ancestors` names: this
 * program's scripts only, the styles Mermaid writes into the diagram, pictures and fonts only as data, nothing fetched or sent.
 */
export function mermaidFramePolicy(ancestors: string): string {
    return `default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${ancestors}; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; font-src data:`;
}
type Fetch = typeof fetch;
export type MermaidState = { enabled: boolean; ready: boolean; version: string; error?: string };

/** The two files when both are what MERMAID names; else the error that says which is not. */
function checkedFiles(pin: MermaidPin, files: Map<string, Buffer>, where: string): Map<string, Buffer> {
    for (const file of Object.values(pin.files)) {
        const bytes = files.get(file.name);
        if (!bytes) throw new Error(`${where} has no ${file.name}`);
        const digest = createHash("sha256").update(bytes).digest("hex");
        if (digest !== file.sha256) throw new Error(`${file.name} from ${where} is not Mermaid ${pin.version} (SHA-256 ${digest})`);
    }
    return files;
}

/** The files of a tar archive (ustar: the name and its prefix; a pax header's path is used for the entry after it). */
export function tarEntries(tar: Buffer, wanted: ReadonlySet<string>): Map<string, Buffer> {
    const found = new Map<string, Buffer>();
    let paxPath: string | null = null;
    for (let at = 0; at + 512 <= tar.length;) {
        const header = tar.subarray(at, at + 512);
        if (header.every((byte) => byte === 0)) break;
        const text = (start: number, length: number) => header.subarray(start, start + length).toString("utf8").replace(/\0.*$/su, "");
        const size = Number.parseInt(text(124, 12).trim() || "0", 8);
        const type = text(156, 1);
        const body = tar.subarray(at + 512, at + 512 + size);
        const prefix = text(345, 155);
        const name = paxPath ?? (prefix ? `${prefix}/${text(0, 100)}` : text(0, 100));
        paxPath = null;
        if (type === "x") paxPath = /(?:^|\n)\d+ path=([^\n]*)\n/u.exec(body.toString("utf8"))?.[1] ?? null;
        else if ((type === "0" || type === "") && wanted.has(name)) found.set(name, Buffer.from(body));
        at += 512 + Math.ceil(size / 512) * 512;
    }
    return found;
}

/** How long a download may stand still before it is given up (the next diagram tries again); while it moves it is never cut. */
const STALL_MS = 5 * 60_000;
export async function fetched(url: string, fetchImpl: Fetch, stallMs = STALL_MS): Promise<Buffer> {
    const stop = new AbortController();
    const cut = (): NodeJS.Timeout => setTimeout(() => stop.abort(new Error(`${url} stood still for ${Math.round(stallMs / 1000)} s`)), stallMs);
    let timer = cut();
    try {
        const response = await fetchImpl(url, { headers: { "User-Agent": "Yaori-mermaid" }, signal: stop.signal });
        if (!response.ok) throw new Error(`${url} answered ${response.status}`);
        const parts: Uint8Array[] = [];
        if (!response.body) throw new Error(`${url} answered nothing`);
        for await (const part of response.body) { clearTimeout(timer); timer = cut(); parts.push(part as Uint8Array); }
        return Buffer.concat(parts);
    } finally { clearTimeout(timer); }
}
/** The two files from npm's tarball, the tarball checked against npm's integrity first. */
async function fromNpm(pin: MermaidPin, fetchImpl: Fetch): Promise<Map<string, Buffer>> {
    const tarball = await fetched(pin.npm.tarball, fetchImpl);
    const integrity = `sha512-${createHash("sha512").update(tarball).digest("base64")}`;
    if (integrity !== pin.npm.integrity) throw new Error(`${pin.npm.tarball} is not the published package (${integrity})`);
    const files = Object.values(pin.files);
    const entries = tarEntries(gunzipSync(tarball), new Set(files.map((file) => file.inPackage)));
    return checkedFiles(pin, new Map(files.flatMap((file) => (entries.has(file.inPackage) ? [[file.name, entries.get(file.inPackage)!]] : []))), "npm's package");
}
/** The two files from Yaori Lab's copy. */
async function fromCopy(pin: MermaidPin, fetchImpl: Fetch): Promise<Map<string, Buffer>> {
    const files = Object.values(pin.files);
    return checkedFiles(pin, new Map(await Promise.all(files.map(async (file) => [file.name, await fetched(pin.copy + file.name, fetchImpl)] as [string, Buffer]))), "Yaori Lab's copy");
}

/** A failed try is not repeated for five minutes (a chat drawn again would otherwise ask for the 5 MB package at every drawing). */
const RETRY_AFTER_MS = 5 * 60_000;

/**
 * The Mermaid of one Akane Chat: `dir` is data/mermaid. `enabled` reads the setting each time. `ready()` gets it when it is not there
 * (one download however many screens ask at once) and says whether it can be used; `script()` is the script to serve, or null.
 * `pin` is the Mermaid got (MERMAID).
 */
export function createMermaidLibrary(dir: string, enabled: () => boolean, deps: { fetchImpl?: Fetch; now?: () => number; log?: (line: string) => void; pin?: MermaidPin } = {}) {
    const fetchImpl = deps.fetchImpl ?? fetch, now = deps.now ?? Date.now, log = deps.log ?? ((line: string) => console.log(line));
    const pin = deps.pin ?? MERMAID;
    const home = path.join(dir, pin.version);
    let checked: Buffer | null = null, getting: Promise<void> | null = null, failedAt = -Infinity, lastError = "";
    let broken = false; // the kept files were read and are not the right ones: not read again until Mermaid is got again

    /** The kept script when both kept files are the right ones (read and checked once); a kept file that is not is an error (R10). */
    function kept(): Buffer | null {
        if (checked) return checked;
        if (broken) return null;
        const files = Object.values(pin.files);
        const missing = files.filter((file) => !existsSync(path.join(home, file.name)));
        if (missing.length === files.length) return null;
        if (missing.length) { log(`[Mermaid] ${missing.map((file) => file.name).join(", ")} is missing in ${home}: Mermaid is got again.`); return null; }
        checked = checkedFiles(pin, new Map(files.map((file) => [file.name, readFileSync(path.join(home, file.name))])), home).get(pin.files.script.name)!;
        return checked;
    }
    /** Gets the files, keeps them, and gives the script (checked already: not read again). */
    async function get(): Promise<Buffer> {
        let files: Map<string, Buffer>;
        try { files = await fromNpm(pin, fetchImpl); }
        catch (npmError) {
            const npmText = npmError instanceof Error ? npmError.message : String(npmError);
            log(`[Mermaid] npm: ${npmText}; trying Yaori Lab's copy`);
            try { files = await fromCopy(pin, fetchImpl); }
            catch (copyError) { throw new Error(`npm: ${npmText}; Yaori Lab's copy: ${copyError instanceof Error ? copyError.message : String(copyError)}`, { cause: copyError }); }
        }
        const part = `${home}.part`;
        rmSync(part, { recursive: true, force: true });
        mkdirSync(part, { recursive: true });
        for (const [name, bytes] of files) writeFileSync(path.join(part, name), bytes);
        rmSync(home, { recursive: true, force: true });
        placeWrittenSync(part, home);
        log(`[Mermaid] Mermaid ${pin.version} is kept in ${home} (for the diagrams of the chats).`);
        for (const other of others()) rmSync(path.join(dir, other), { recursive: true, force: true });
        return files.get(pin.files.script.name)!;
    }
    /** The folders of the versions an earlier Yaori pinned (left by an update). */
    function others(): string[] {
        return existsSync(dir) ? readdirSync(dir).filter((name) => name !== pin.version && !name.endsWith(".part")) : [];
    }
    function usable(): boolean {
        try { return kept() !== null; }
        catch (error) { broken = true; lastError = error instanceof Error ? error.message : String(error); console.error(`[ERROR] [Mermaid] ${lastError}`); return false; }
    }
    function state(): MermaidState {
        const ready = enabled() && usable();
        return { enabled: enabled(), ready, version: pin.version, ...(!ready && lastError ? { error: lastError } : {}) };
    }
    async function ready(): Promise<MermaidState> {
        if (!enabled() || usable()) return state();
        if (!getting && now() - failedAt >= RETRY_AFTER_MS) {
            getting = get().then((script) => { lastError = ""; broken = false; checked = script; }, (error: unknown) => {
                failedAt = now(); lastError = error instanceof Error ? error.message : String(error);
                console.error(`[ERROR] [Mermaid] Mermaid ${pin.version} could not be got: ${lastError}`);
            }).finally(() => { getting = null; });
        }
        if (getting) await getting;
        return state();
    }
    /** At start: one who had an earlier version's files (an update changed the pin) gets this version now, without being asked;
     *  one who never drew a diagram gets nothing until the first one. */
    function catchUp(): Promise<MermaidState> | null {
        return enabled() && others().length > 0 && !usable() ? ready() : null;
    }
    return { state, ready, catchUp, script: (): Buffer | null => (enabled() && usable() ? kept() : null) };
}
