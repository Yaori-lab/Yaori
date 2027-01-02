import { chmodSync, copyFileSync, existsSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";
import { storedJson, storedObject, storedText } from "./stored-file.ts";
import { requiredStoredText } from "./stored-object.ts";
import { characterDirOf, characterSourceDir } from "./install-layout.ts"; // v0.8.16.0
import { routerKeyEnv, routerSlotOfEnv } from "./router-slots.ts";

/**
 * API keys kept in IC-Source's .env (independent-character-source/.env): the keys entered in the menu are saved there
 * so that Characters created later (Gold Experience) get them, even when no Character exists yet. The file is created
 * from IC-Source's .env.example, with mode 0600. Key values are never returned or logged; only whether each slot has a key.
 *
 * A registered Character that is not running gets the key written into its own .env here (the same env names the
 * Character uses when it writes its own .env; all other lines and the file's mode are kept). A running Character
 * writes its own .env when Akane Chat hands it the key.
 *
 * IC-Source is where the layout has it (install-layout.ts; v0.8.19.1: until v0.8.19.0 it was read from Gold Experience's
 * config/settings.json paths.independentCharacterSource, a program that is now a part of Heaven's Door).
 */
export const API_KEY_SLOT_ENVS: Record<string, string> = {
    anthropic: "ANTHROPIC_API_KEY", deepseek: "DEEPSEEK_API_KEY" /* T172 */, google: "GEMINI_API_KEY", meta: "META_API_KEY",
    mistral: "MISTRAL_API_KEY", // T171: Mistral AI
    moonshot: "MOONSHOT_API_KEY", // T173: Moonshot AI (Kimi)
    openai: "OPENAI_API_KEY",
    sakana_payg: "NAMAZU_API_KEY", sakana_subscription: "SAKANA_API_KEY",
    // v0.8.19.53: OpenAI's and Anthropic's subscription credits' slots (v0.8.19.50 to 52) are gone (the key is the same one)
    xai: "XAI_API_KEY",
    // v0.8.15.163: the Brave Search API, a local LLM's Web search without SearXNG.
    brave_search: "BRAVE_SEARCH_API_KEY",
    // v0.8.19.219: an OpenAI-compatible router (its URL is its models' own, router-models.ts).
    router: "ROUTER_API_KEY",
};
const SOURCE_PACKAGE = "yaori-independent-character";
/**
 * v0.8.22.61 (several OpenAI-compatible routers): the name of a slot's key: one of API_KEY_SLOT_ENVS, or a router's
 * ("router_2": ROUTER_2_API_KEY, router-slots.ts); null for a slot there is none of.
 */
export function apiKeySlotEnv(slot: string): string | null {
    return Object.hasOwn(API_KEY_SLOT_ENVS, slot) ? API_KEY_SLOT_ENVS[slot]! : routerKeyEnv(slot);
}

export class SourceApiKeyError extends Error {}

/** IC-Source's folder (install-layout.ts); throws SourceApiKeyError when it is not there or is not IC-Source. */
export function independentCharacterSourceDir(installRoot: string): string {
    const dir = characterSourceDir(installRoot);
    // v0.8.20.13 (R10): "not there" is only that the folder has no package.json; one that cannot be read is an error naming it
    if (storedJson(path.join(dir, "package.json"), storedObject)?.name === SOURCE_PACKAGE) return dir;
    throw new SourceApiKeyError(`The independent-character-source folder could not be found, so API keys cannot be saved for new Characters. Checked: ${dir} (not an independent-character-source folder)`);
}

/** The values of a .env text (v0.8.15.19: the one parser of Akane Chat; default-model.ts and character-lifecycle.ts use it). */
export function envValues(text: string): Map<string, string> {
    const values = new Map<string, string>();
    for (const line of text.split(/\r?\n/u)) {
        const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/u.exec(line);
        if (match && !line.trimStart().startsWith("#")) values.set(match[1]!, match[2]!.replace(/^(['"])(.*)\1$/u, "$2"));
    }
    return values;
}
/** Same rule as the Characters: empty values and the PASTE_KEY_HERE placeholder are not keys. */
export function isUsableKey(value: string | undefined): boolean {
    const trimmed = value?.trim() ?? "";
    // v0.8.15.19 (B12, one rule): exactly the Character's check (own-env.ts usableApiKeyValue).
    return Boolean(trimmed && trimmed !== "PASTE_KEY_HERE");
}

/** Whether the values of a .env have a real key for each slot, and for each router there is a key's name of ("router_2" …). */
function slotStatusOf(values: ReadonlyMap<string, string>): Record<string, boolean> {
    const routers = [...values.keys()].flatMap((name) => { const slot = routerSlotOfEnv(name); return slot ? [[slot, name] as const] : []; });
    return Object.fromEntries([...Object.entries(API_KEY_SLOT_ENVS), ...routers].map(([slot, name]) => [slot, isUsableKey(values.get(name))]));
}
/** Whether IC-Source's .env has a real key for each slot (no .env: none). */
export function sourceApiKeyStatus(sourceDir: string, values: ReadonlyMap<string, string> = envValues(storedText(path.join(sourceDir, ".env")) ?? "")): Record<string, boolean> {
    // v0.8.20.12: no .env yet: no keys; one that cannot be read is an error
    return slotStatusOf(values);
}

/** Replace (or with an empty value, remove) one NAME="value" line of an existing .env text; all other lines are kept. */
function withEnvKey(text: string, envName: string, value: string): string {
    const newline = text.includes("\r\n") ? "\r\n" : "\n";
    const line = `${envName}="${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
    const next = linesWithKey(text ? text.split(/\r?\n/u) : [], new RegExp(`^\\s*${envName}\\s*=`, "u"), value ? line : null);
    while (next.length > 1 && next.at(-1) === "" && next.at(-2) === "") next.pop();
    return next.join(newline).replace(new RegExp(`(?:${newline})*$`, "u"), "") + newline;
}
/** v0.9.24 (T54, R24: withEnvKey in parts): the lines with the key's first line replaced by <line> (null: removed), its other
 *  lines removed, and <line> added after a blank line when the key had none. */
function linesWithKey(lines: string[], pattern: RegExp, line: string | null): string[] {
    const next: string[] = [];
    let replaced = false;
    for (const current of lines) {
        if (!pattern.test(current)) { next.push(current); continue; }
        if (!replaced && line !== null) next.push(line);
        replaced = true;
    }
    if (!replaced && line !== null) { if (next.length && next.at(-1) !== "") next.push(""); next.push(line); }
    return next;
}

/**
 * v0.8.19.153 ([Remove] left the Characters' keys): the names of one slot's key in a .env text — the slot's own
 * (OPENAI_API_KEY) and a Character's own form of it (<ID>_OPENAI_API_KEY, IC-Source api-keys.ts characterModelApiKeyEnvName),
 * which a Character reads first — leaving out the other slots' names.
 */
export function slotKeyNames(text: string, envName: string): string[] {
    const own = new RegExp(`^[A-Z][A-Z0-9_]*_${envName}$`, "u"), slots = new Set(Object.values(API_KEY_SLOT_ENVS));
    return [envName, ...[...envValues(text).keys()].filter((name) => own.test(name) && !slots.has(name))];
}
/** v0.8.19.153: a key saved under the slot's name; an empty one removes every name of that key (slotKeyNames). */
function withSlotKey(text: string, envName: string, value: string): string {
    return value ? withEnvKey(text, envName, value) : slotKeyNames(text, envName).reduce((current, name) => withEnvKey(current, name, ""), text);
}

/** Atomic write (temp file + rename) with the given mode. */
function writeEnvFile(envPath: string, text: string, mode: number): void {
    const temp = `${envPath}.${process.pid}.${Date.now().toString(36)}.tmp`;
    try {
        writeFileDurableSync(temp, text, { encoding: "utf8", mode });
        chmodSync(temp, mode);
        placeWrittenSync(temp, envPath);
    } catch (error) { rmSync(temp, { force: true }); throw error; }
}

function slotEnvName(slot: string, key: string): string {
    const envName = apiKeySlotEnv(slot); // v0.8.22.61: a router's slot too
    if (!envName) throw new SourceApiKeyError(`Unsupported API key slot: ${slot}`);
    if (/[\r\n]/u.test(key) || key.length > 4096) throw new SourceApiKeyError("API key must be a single line of at most 4096 characters.");
    return envName;
}

/** Save (or with an empty key, remove) one slot's key in IC-Source's .env, as the Characters do in their own .env. */
export function setSourceApiKey(sourceDir: string, slot: string, key: string): boolean {
    const envName = slotEnvName(slot, key);
    const envPath = path.join(sourceDir, ".env"), example = path.join(sourceDir, ".env.example");
    const value = key.trim();
    if (!existsSync(envPath)) {
        if (!value) return false;
        if (!existsSync(example)) throw new SourceApiKeyError(`IC-Source's .env.example is missing: ${example}`);
        const temp = `${envPath}.tmp`;
        rmSync(temp, { force: true });
        copyFileSync(example, temp); chmodSync(temp, 0o600); placeWrittenSync(temp, envPath);
    }
    writeEnvFile(envPath, withSlotKey(requiredStoredText(envPath), envName, value), 0o600); // v0.8.19.153: withSlotKey
    return Boolean(value);
}

/** A registered Character's own .env (its folder in the Characters folder); "" for an invalid ID. */
export function characterEnvPath(installRoot: string, instanceId: string): string {
    if (!/^[A-Za-z0-9_-]{1,64}$/u.test(instanceId)) return "";
    return path.join(characterDirOf(installRoot, instanceId), ".env");
}

/** Whether a (stopped) Character's own .env has a real key for each slot; null when it has no .env (v0.8.20.12: one that cannot be read is an error). */
export function characterEnvApiKeyStatus(envPath: string): Record<string, boolean> | null {
    if (!envPath) return null;
    const text = storedText(envPath);
    if (text === null) return null;
    return slotStatusOf(envValues(text));
}

/** Save (or with an empty key, remove) one slot's key in a stopped Character's existing .env, keeping its mode. */
export function setCharacterEnvApiKey(envPath: string, slot: string, key: string): boolean {
    const envName = slotEnvName(slot, key);
    if (!envPath || !existsSync(envPath)) throw new SourceApiKeyError("The Character has no .env.");
    const mode = statSync(envPath).mode & 0o777;
    writeEnvFile(envPath, withSlotKey(requiredStoredText(envPath), envName, key.trim()), mode); // v0.8.19.153: withSlotKey
    return Boolean(key.trim());
}
