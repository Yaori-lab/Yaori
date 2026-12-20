import { renameSync, rmSync } from "node:fs";
import { storedJson, storedObject } from "./stored-file.ts";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileDurableSync } from "./durable-file.ts";
import { installRootFrom } from "./install-layout.ts";
import { uiLanguageCodes } from "./ui-languages.ts";

/** T164: the root of the deployment (D4C runs in servers/d4c). */
export const D4C_INSTALL_ROOT = installRootFrom();

/**
 * D4C service settings: config/settings.json is the only configuration file. Strict schema (every key required,
 * unknown keys are errors, no implicit defaults), read once at startup.
 */
export type ServiceSettings = {
    version: 1;
    detailedLogs: boolean;
    ui: { locale: string; timeZone: string };
    ports: { d4c: number };
    paths: { akaneChat: string; independentCharacterSource: string; heavensDoor: string }; // v0.8.18.0: crazyDiamond gone; v0.8.19.1: goldExperience gone (a part of Heaven's Door)
};

const LOCATION = "config/settings.json";
const FIELDS = { version: true, detailedLogs: true, ui: true, ports: true, paths: true } as const;
const UI_FIELDS = { locale: true, timeZone: true } as const;
const PORT_FIELDS = { d4c: true } as const;
const PATH_FIELDS = { akaneChat: true, independentCharacterSource: true, heavensDoor: true } as const;

function assertKnownFields(value: unknown, fields: Readonly<Record<string, true>>, location: string): asserts value is Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${location}: must be an object.`);
    for (const key of Object.keys(value)) if (!Object.hasOwn(fields, key)) throw new Error(`${location}: unknown field '${key}'.`);
    for (const key of Object.keys(fields)) if (!Object.hasOwn(value, key)) throw new Error(`${location}: '${key}' is required.`);
}
function requireString(value: unknown, location: string): string {
    const text = typeof value === "string" ? value.trim() : "";
    if (!text) throw new Error(`${location}: must be a non-empty string.`);
    return text;
}
function validTimeZone(value: string): boolean {
    try { new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0); return true; }
    catch { return false; }
}

export function validateServiceSettings(input: unknown): ServiceSettings {
    assertKnownFields(input, FIELDS, LOCATION);
    if (input.version !== 1) throw new Error(`${LOCATION}: version must be 1.`);
    if (typeof input.detailedLogs !== "boolean") throw new Error(`${LOCATION} detailedLogs: must be a boolean.`);
    assertKnownFields(input.ui, UI_FIELDS, `${LOCATION} ui`);
    const locale = requireString(input.ui.locale, `${LOCATION} ui.locale`);
    if (!/^[A-Za-z0-9_-]{2,20}$/u.test(locale)) throw new Error(`${LOCATION} ui.locale: invalid.`);
    const timeZone = requireString(input.ui.timeZone, `${LOCATION} ui.timeZone`);
    if (!validTimeZone(timeZone)) throw new Error(`${LOCATION} ui.timeZone: invalid.`);
    assertKnownFields(input.ports, PORT_FIELDS, `${LOCATION} ports`);
    const port = input.ports.d4c;
    if (!Number.isInteger(port) || Number(port) < 1 || Number(port) > 65535) throw new Error(`${LOCATION} ports.d4c: must be an integer from 1 to 65535.`);
    assertKnownFields(input.paths, PATH_FIELDS, `${LOCATION} paths`);
    return {
        version: 1,
        detailedLogs: input.detailedLogs,
        ui: { locale, timeZone },
        ports: { d4c: Number(port) },
        paths: Object.fromEntries(Object.keys(PATH_FIELDS).map((key) => [key, requireString((input.paths as Record<string, unknown>)[key], `${LOCATION} paths.${key}`)])) as ServiceSettings["paths"],
    };
}

function readSettingsFile(): unknown {
    const filePath = path.resolve("config", "settings.json");
    const value = storedJson(filePath, storedObject); // v0.8.20.15 (R10): the one entry, whose error names the file and the reason
    if (value === null) throw new Error(`[Config] required settings.json is missing: ${filePath}`);
    return value;
}

let settings: ServiceSettings | null = null;
export function serviceSettings(): ServiceSettings {
    settings ??= validateServiceSettings(readSettingsFile());
    return settings;
}

/** The code of one item of the list of UI languages (the reason is thrown: an item without one is not dropped). */
function localeCodeOf(item: unknown, index: number): string {
    const code = (item as { code?: unknown } | null)?.code;
    if (typeof code !== "string" || !code) throw new Error(`"locales[${index}].code" is not a language's code`);
    return code;
}
/** For the entry: the codes of the list of UI languages (the reason is thrown). */
function storedLocaleCodes(value: unknown): string[] {
    const list = storedObject(value).locales;
    if (!Array.isArray(list)) throw new Error('"locales" is not a list');
    return list.map(localeCodeOf);
}
let uiLocales: string[] | null = null;
export function supportedUiLocales(): string[] {
    // v0.8.20.15 (R10): English alone only when the list is not there; a list that cannot be read or is no list is an error (it was
    // English alone). Read once: server.ts asks at the start (a start error), so no page meets the error of this list later. The languages the user added (T164) are read for each
    // request: one that cannot be read is an error of that request, naming its file.
    uiLocales ??= storedJson(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "i18n", "locales.json"), storedLocaleCodes) ?? ["en"];
    return uiLanguageCodes(uiLocales, D4C_INSTALL_ROOT); // T164: with the languages the user added (read each time: they are added while running)
}

/** The language picker saves the screen language; only ui.locale changes. */
export function setServiceUiLocale(locale: string, supported: readonly string[] = supportedUiLocales()): string {
    const value = String(locale ?? "").trim();
    if (value !== "auto" && !supported.includes(value)) throw new Error(`Unsupported UI language: ${value || "(empty)"}`); // v0.8.19.15: "Auto" (the browser's language) too
    const filePath = path.resolve("config", "settings.json");
    const parsed = readSettingsFile() as { ui: { locale: string } };
    parsed.ui.locale = value;
    const next = validateServiceSettings(parsed);
    const temp = `${filePath}.${process.pid}.tmp`;
    try { writeFileDurableSync(temp, `${JSON.stringify(parsed, null, 2)}\n`, "utf8"); renameSync(temp, filePath); }
    catch (error) { rmSync(temp, { force: true }); throw error; }
    settings = next;
    return value;
}
