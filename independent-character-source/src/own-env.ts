import { renameSync } from "node:fs";
import { storedText } from "./stored-file.ts";
import path from "node:path";
import { writeFileDurableSync } from "./durable-file.ts";

/**
 * v0.8.10.20: the Character's own .env decides its API keys and identity.
 *
 * start.cmd loads .env with `node --env-file=.env`, but Node never lets the file replace a variable the process
 * inherited. A Character inherits the environment of whoever starts it: the Launcher, Akane Chat, Crazy Diamond or
 * Heaven's Door ("Wake up"). Heaven's Door runs with its own .env loaded (--env-file); an API-key name present there
 * (e.g. a PASTE_KEY_HERE placeholder, an old key, or an empty value) used to hide the key in the woken Character's
 * own .env. The starters no longer pass their own .env values on (console-windows.ts); this module stays as a
 * second safeguard against anything else in the inherited environment.
 *
 * This module is the first one the Character loads (console-timestamp.ts imports it first, and start.cmd preloads
 * that with --import), so every later read of process.env sees the Character's own values. A real value in .env
 * wins over an inherited one; an empty value or a placeholder in .env never replaces an inherited value (as before).
 */
/**
 * v0.8.15.19 (B12, one rule): whether a value is a real key — not empty and not the .env.example placeholder
 * PASTE_KEY_HERE. The one check the Character uses (api-keys.ts and embedding-client.ts call it).
 */
export function usableApiKeyValue(value: string | undefined): boolean {
    const trimmed = value?.trim() ?? "";
    return Boolean(trimmed && trimmed !== "PASTE_KEY_HERE");
}
function usableValue(value: string): boolean { return usableApiKeyValue(value); }

/** NAME=value lines of a .env file (comments and blank lines skipped; the last definition of a name wins). */
export function parseOwnEnv(text: string): Map<string, string> {
    const values = new Map<string, string>();
    for (const line of (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r?\n/u)) {
        const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/u.exec(line);
        if (!match || line.trimStart().startsWith("#")) continue;
        let value = match[2]!;
        const quote = value[0];
        if ((quote === '"' || quote === "'" || quote === "`") && value.length >= 2 && value.endsWith(quote)) {
            value = value.slice(1, -1);
            // api-keys.ts writes "..." with \\ and \" escaped.
            if (quote === '"') value = value.replace(/\\(["\\])/gu, "$1");
        } else {
            const comment = value.indexOf("#");
            if (comment >= 0) value = value.slice(0, comment).trim();
        }
        values.set(match[1]!, value);
    }
    return values;
}

/** Applies the real values of `file` over `env`; returns the names whose value changed. */
export function applyOwnEnv(file = path.resolve(".env"), env: NodeJS.ProcessEnv = process.env): string[] {
    const text = storedText(file); // v0.8.22.23 (R10): through the one entry; nothing to apply only when there is no .env (one that could not be read was "none")
    if (text === null) return [];
    const changed: string[] = [];
    for (const [name, value] of parseOwnEnv(text)) {
        if (!usableValue(value) || env[name] === value) continue;
        env[name] = value;
        changed.push(name);
    }
    return changed;
}

function envLine(envName: string, value: string): string {
    const escaped = value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
    return `${envName}="${escaped}"`;
}
/**
 * Writes values into the Character's own .env and process.env in one write (atomic: a temporary file renamed). An
 * empty value removes the name. Other lines (comments, other names) are kept as they are.
 * v0.8.15.121: moved here from api-keys.ts (the API keys, and the venue's connection set from Akane Chat's editor, are
 * written by this one function).
 */
export function writeOwnEnvValues(values: Readonly<Record<string, string>>, file = path.resolve(".env")): void {
    checkEnvValues(values);
    // v0.8.22.39 (R10): through the one entry; nothing to keep only when there is no .env yet (a .env that could not be read stopped the write with the system's own error)
    const output = envTextWith(storedText(file) ?? "", values);
    const temp = `${file}.tmp`;
    writeFileDurableSync(temp, output, { encoding: "utf8", mode: 0o600 });
    renameSync(temp, file);
    for (const [name, raw] of Object.entries(values)) {
        if (raw.trim()) process.env[name] = raw.trim();
        else delete process.env[name];
    }
}
/** v0.8.22.39 (out of writeOwnEnvValues, by role): a name that is no .env name, or a value of more than one line, is refused before anything is written. */
function checkEnvValues(values: Readonly<Record<string, string>>): void {
    for (const [envName, value] of Object.entries(values)) {
        if (!/^[A-Z][A-Z0-9_]{1,79}$/u.test(envName)) throw new Error(`Invalid .env name: ${envName}`);
        if (/[\r\n]/u.test(value)) throw new Error(`${envName} must be a single line.`);
    }
}
/** The lines of a .env's text with the lines of `values` taken out (each name's first place is where its new line goes; an empty value leaves none). */
function keptEnvLines(lines: readonly string[], values: Readonly<Record<string, string>>, written: Set<string>): string[] {
    const next: string[] = [];
    for (const line of lines) {
        const name = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/u.exec(line)?.[1];
        if (!name || !(name in values) || line.trimStart().startsWith("#")) { next.push(line); continue; }
        const value = values[name]!.trim();
        if (!written.has(name) && value) next.push(envLine(name, value));
        written.add(name);
    }
    return next;
}
/** v0.8.22.39 (out of writeOwnEnvValues, by role): the text of a .env with `values` written into it; every other line as it is, the file's own line ends kept. */
function envTextWith(text: string, values: Readonly<Record<string, string>>): string {
    const newline = text.includes("\r\n") ? "\r\n" : "\n";
    const written = new Set<string>();
    const next = keptEnvLines(text ? text.split(/\r?\n/u) : [], values, written);
    for (const [name, raw] of Object.entries(values)) {
        const value = raw.trim();
        if (written.has(name) || !value) continue;
        if (next.length > 0 && next.at(-1) !== "") next.push("");
        next.push(envLine(name, value));
    }
    while (next.length > 1 && next.at(-1) === "" && next.at(-2) === "") next.pop();
    return next.join(newline).replace(new RegExp(`${newline}*$`, "u"), "") + newline;
}

// Applied once when this module is loaded (the preload imports it first). v0.8.15.11: the list of changed names was
// kept in an export nobody read; only the effect is needed.
applyOwnEnv();
