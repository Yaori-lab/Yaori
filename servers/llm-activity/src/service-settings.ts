import { assertKnownFields, storedJson, storedObject } from "./stored-file.ts";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * LLM Activity service settings: config/settings.json is the only configuration file.
 * Read once, validated strictly (unknown fields rejected, every value required, no defaults), never rewritten.
 * LLM Activity trusts loopback callers without a bearer token, so it only ever listens on a loopback address.
 */
export type LlmActivitySettings = {
    version: 1;
    ports: { llmActivity: number };
    llmActivity: { host: string; heartbeatTimeoutMs: number; debugLog: boolean };
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SETTINGS_PATH = path.join(ROOT, "config", "settings.json");
const LOCATION = "config/settings.json";
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);

const FIELDS = { version: true, ports: true, llmActivity: true } satisfies Record<keyof LlmActivitySettings, true>;
const PORT_FIELDS = { llmActivity: true } satisfies Record<keyof LlmActivitySettings["ports"], true>;
const ACTIVITY_FIELDS = { host: true, heartbeatTimeoutMs: true, debugLog: true } satisfies Record<keyof LlmActivitySettings["llmActivity"], true>;


/** The one rule of a port in a settings file: an integer from 1 to 65535 (this program's own, and Akane Chat's in page-language.ts). */
export function isPort(value: unknown): boolean { return Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 65535; }

export function validateLlmActivitySettings(input: unknown): LlmActivitySettings {
    assertKnownFields(input, FIELDS, LOCATION);
    if (input.version !== 1) throw new Error(`${LOCATION}: version must be 1.`);
    assertKnownFields(input.ports, PORT_FIELDS, `${LOCATION} ports`);
    const port = input.ports.llmActivity;
    if (!isPort(port)) {
        throw new Error(`${LOCATION} ports.llmActivity: must be an integer from 1 to 65535.`);
    }
    assertKnownFields(input.llmActivity, ACTIVITY_FIELDS, `${LOCATION} llmActivity`);
    const host = typeof input.llmActivity.host === "string" ? input.llmActivity.host.trim() : "";
    if (!LOOPBACK_HOSTS.has(host)) throw new Error(`${LOCATION} llmActivity.host: must be a loopback address (127.0.0.1 / ::1 / localhost).`);
    const timeout = input.llmActivity.heartbeatTimeoutMs;
    if (!Number.isInteger(timeout) || Number(timeout) < 1) throw new Error(`${LOCATION} llmActivity.heartbeatTimeoutMs: must be a positive integer.`);
    if (typeof input.llmActivity.debugLog !== "boolean") throw new Error(`${LOCATION} llmActivity.debugLog: must be a boolean.`);
    return {
        version: 1,
        ports: { llmActivity: Number(port) },
        llmActivity: { host, heartbeatTimeoutMs: Number(timeout), debugLog: input.llmActivity.debugLog },
    };
}

function load(): LlmActivitySettings {
    const parsed = storedJson(SETTINGS_PATH, storedObject); // v0.8.20.17 (R10): the one entry, whose error names the file and the reason
    if (parsed === null) throw new Error(`[Config] required settings.json is missing: ${SETTINGS_PATH}`);
    return validateLlmActivitySettings(parsed);
}

let cached: LlmActivitySettings | null = null;

/** Startup-only read; later calls return the same validated snapshot. */
export function llmActivitySettings(): LlmActivitySettings {
    cached ??= load();
    return cached;
}

export function monitorOrigin(): string {
    const { ports, llmActivity } = llmActivitySettings();
    const host = llmActivity.host.includes(":") ? `[${llmActivity.host}]` : llmActivity.host;
    return `http://${host}:${ports.llmActivity}`;
}
