import { renameSync, rmSync } from "node:fs";
import path from "node:path";
import { writeFileDurableSync } from "./durable-file.ts";
import { installRootFrom } from "./install-layout.ts";
import { uiLanguageCodes } from "./ui-languages.ts";
import { assertKnownFields, requiredStoredJson, storedJson, storedObject, storedShape } from "./stored-file.ts";

/**
 * Heaven's Door service settings: config/settings.json is the only service configuration file.
 * It is read once at startup and validated strictly; the only value written back is ui.locale (setServiceUiLocale,
 * the language chosen on the screen). A missing file, an unknown
 * field, or a missing/invalid value stops startup; there are no implicit defaults.
 *
 * Heaven's Door does not call LLMs. Model catalogs and features are read from each Independent
 * Character's own config/models.json and config/features.json (character-store.ts).
 */

export type ServicePorts = {
    heavensDoor: number;
};

export type ServiceSettings = {
    version: 1;
    detailedLogs: boolean;
    ui: { locale: string; timeZone: string };
    ports: ServicePorts;
    paths: { independentCharacters: string };
};

const SETTINGS_FIELDS = {
    version: true, detailedLogs: true, ui: true, ports: true, paths: true,
} satisfies Record<keyof ServiceSettings, true>;
const UI_FIELDS = { locale: true, timeZone: true } satisfies Record<keyof ServiceSettings["ui"], true>;
const PORT_FIELDS = { heavensDoor: true } satisfies Record<keyof ServicePorts, true>;
const PATH_FIELDS = { independentCharacters: true } satisfies Record<keyof ServiceSettings["paths"], true>;

const LOCATION = "config/settings.json";


function requireString(value: unknown, location: string): string {
    const text = typeof value === "string" ? value.trim() : "";
    if (!text) throw new Error(`${location}: must be a non-empty string.`);
    return text;
}

function requirePort(value: unknown, location: string): number {
    if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > 65535) {
        throw new Error(`${location}: must be an integer from 1 to 65535.`);
    }
    return Number(value);
}

function validTimeZone(value: string): boolean {
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0);
        return true;
    } catch {
        // Intl rejects unknown IANA names with RangeError; that is the validation result.
        return false;
    }
}

export function validateServiceSettings(input: unknown): ServiceSettings {
    assertKnownFields(input, SETTINGS_FIELDS, LOCATION);
    if (input.version !== 1) throw new Error(`${LOCATION}: version must be 1.`);

    if (typeof input.detailedLogs !== "boolean") throw new Error(`${LOCATION} detailedLogs: must be a boolean.`);

    assertKnownFields(input.ui, UI_FIELDS, `${LOCATION} ui`);
    const locale = requireString(input.ui.locale, `${LOCATION} ui.locale`);
    if (!/^[A-Za-z0-9_-]{2,20}$/u.test(locale)) throw new Error(`${LOCATION} ui.locale: invalid.`);
    const timeZone = requireString(input.ui.timeZone, `${LOCATION} ui.timeZone`);
    if (!validTimeZone(timeZone)) throw new Error(`${LOCATION} ui.timeZone: invalid.`);

    assertKnownFields(input.ports, PORT_FIELDS, `${LOCATION} ports`);
    const ports: ServicePorts = { heavensDoor: requirePort(input.ports.heavensDoor, `${LOCATION} ports.heavensDoor`) };

    assertKnownFields(input.paths, PATH_FIELDS, `${LOCATION} paths`);
    const independentCharacters = requireString(input.paths.independentCharacters, `${LOCATION} paths.independentCharacters`);

    return {
        version: 1,
        detailedLogs: input.detailedLogs,
        ui: { locale, timeZone },
        ports,
        paths: { independentCharacters },
    };
}

/** v0.8.22.18 (R10): the settings as they are stored, through the one entry (its error names the file and the reason); no such file is an error too. */
function storedSettings(filePath: string): Record<string, unknown> { return requiredStoredJson(filePath, storedObject); }
function loadServiceSettings(): ServiceSettings {
    return validateServiceSettings(storedSettings(path.resolve("config", "settings.json")));
}

let settings: ServiceSettings | null = null;

/** Startup-only read. The first call loads and validates; later calls return the same snapshot. */
export function serviceSettings(): ServiceSettings {
    settings ??= loadServiceSettings();
    return settings;
}

/** Locales the screen ships (public/i18n/locales.json). */
const storedLocales = storedShape<{ locales: Array<{ code: string }> }>({ locales: [{ code: "string" }] });
let uiLocales: string[] | null = null;
export function supportedUiLocales(): string[] {
    // v0.8.22.18 (R10): English alone only when the list is not there; a list that cannot be read, or whose entries have no code, is an
    // error naming the file (it was English alone, and an entry without a code was passed over). Read once: server.ts asks at the
    // start (a start error), so no page meets the error of this list later. The languages the user added (T164) are read for each
    // request: one that cannot be read is an error of that request, naming its file.
    uiLocales ??= shippedLocaleCodes();
    return uiLanguageCodes(uiLocales, installRootFrom()); // T164: with the languages the user added (read each time: they are added while running)
}
/** The codes of the list that comes with the screen; English alone when there is no list. */
function shippedLocaleCodes(): string[] {
    const stored = storedJson(path.resolve("public", "i18n", "locales.json"), storedLocales);
    return stored ? stored.locales.map((item) => item.code) : ["en"];
}

/**
 * v0.8.10.0: the language picker beside the power button saves the screen language here. Only ui.locale changes;
 * every other value in config/settings.json is kept as it is.
 */
export function setServiceUiLocale(locale: string, supported: readonly string[] = supportedUiLocales()): string {
    const value = String(locale ?? "").trim();
    if (value !== "auto" && !supported.includes(value)) throw new Error(`Unsupported UI language: ${value || "(empty)"}`); // v0.8.19.15: "Auto" (the browser's language) too
    const filePath = path.resolve("config", "settings.json");
    // v0.8.22.18 (R10): the stored settings through the entry, checked before the language is put in them (settings that are not the
    // settings were written again with the language, or fell on a missing "ui")
    const parsed = storedSettings(filePath);
    validateServiceSettings(parsed);
    (parsed.ui as { locale: string }).locale = value;
    const next = validateServiceSettings(parsed);
    const temp = `${filePath}.${process.pid}.tmp`;
    try { writeFileDurableSync(temp, `${JSON.stringify(parsed, null, 2)}\n`, "utf8"); renameSync(temp, filePath); }
    catch (error) { rmSync(temp, { force: true }); throw error; }
    settings = next;
    return value;
}
