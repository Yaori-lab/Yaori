import { assertKnownFields } from "./stored-file.ts"; // v0.8.22.72: the one check of a stored object's fields
import { existsSync } from "node:fs";
import path from "node:path";
import { isTimeZoneSetting } from "./time-zone.ts";
import { requiredStoredObject } from "./stored-object.ts";
import { checkedBackup, type BackupSettings } from "./backup.ts"; // v0.8.19.112

/**
 * config/settings.json schema. Side-effect free so that start.cmd helpers can validate it
 * without loading the rest of the configuration (USER cards, groups, membership history).
 * Strict: every field is required, unknown fields are rejected, and nothing is defaulted (v0.8.22.10: every field the
 * product ships with — also `ui.showHints`, `ui.settingsMode`, `ui.migrationInSettings`, `ui.autoLocale`, `ui.theme`,
 * `ui.llmActivityMode`, `ui.llmActivityTaste`, `defaultModel` and `backup` with its seven fields; `activeUserId` is a string).
 * `ui.settingsMode` is Settings shown "simple" or "detailed"; `ui.migrationInSettings` is true once [Move Characters from
 * another system] has moved from the menu to Settings (it stays there: v0.8.22.10 ships both, so that an update keeps them).
 * `ui.locale` "auto" follows the browser's language and `ui.autoLocale` is the language "auto" stands for, as the browser
 * last told it ("" until a page told it); `ui.theme` is the mode of every screen ("light", "dark", or "system": the system's, T241); `ui.llmActivityMode` is where LLM Activity
 * is shown ("inline": inside Akane Chat's page); `ui.llmActivityTaste` is AI Model Activity's look (T135: one of its era tastes,
 * which also decide its brightness; it does not follow `ui.theme`); `defaultModel` is the default AI model ("" = none): new Characters start
 * with it, and a Character uses it while its own model cannot be used; `backup` is the backup folder and the schedule
 * (backup.ts). T192: `lanAccess` is [Use from other devices on the LAN] (false: this PC only): read when Akane Chat starts (lan-access.ts).
 * T322: `mermaidDiagrams` is [Show diagrams (Mermaid) in chats] (true as shipped): Mermaid is got the first time a diagram is drawn (mermaid-library.ts).
 */
export type SettingsFile = {
    version: 1;
    activeUserId: string;
    detailedLogs: boolean;
    ui: { locale: string; timeZone: string; showHints: boolean; settingsMode: "simple" | "detailed"; migrationInSettings: boolean; autoLocale: string; theme: UiTheme; llmActivityMode: LlmActivityMode; llmActivityTaste: LlmActivityTaste };
    ports: { akaneChat: number };
    defaultModel: string;
    backup: BackupSettings;
    lanAccess: boolean;
    mermaidDiagrams: boolean;
};

export const SETTINGS_PATH = path.resolve("config/settings.json");
/** v0.8.19.110: the light (the default) or dark mode of every screen. */
/** T241: the choices of ui.theme; "system" follows the system's mode and contrast. */
export const UI_THEMES = ["light", "dark", "system"] as const;
export type UiTheme = (typeof UI_THEMES)[number];
/** v0.8.19.125: where LLM Activity is shown. */
export type LlmActivityMode = "inline" | "tab";
/** T135: AI Model Activity's look, one of its era tastes (70s: the analog meters and the lamps; 80s: the LED meters and the fluorescent
 * dots; 90s: a CD boombox's monochrome LCD; millennium: an early-2000s flip phone's color screen; T288: 2010s, flat and light, a graph in
 * each cell; 2020s, dark glass tiles; 2030s, each Character a shape of light). The one list of them. */
export const LLM_ACTIVITY_TASTES = ["70s", "80s", "90s", "millennium", "2010s", "2020s", "2030s"] as const;
export type LlmActivityTaste = typeof LLM_ACTIVITY_TASTES[number];
/** T135: a taste of LLM_ACTIVITY_TASTES, else the error `where` names. */
export function llmActivityTasteOf(value: unknown, where: string): LlmActivityTaste {
    if (!LLM_ACTIVITY_TASTES.includes(value as LlmActivityTaste)) throw new Error(`${where}: must be one of ${LLM_ACTIVITY_TASTES.join(", ")}.`);
    return value as LlmActivityTaste;
}
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/u;
const SETTINGS_FIELDS = { version: true, activeUserId: true, detailedLogs: true, ui: true, ports: true, defaultModel: true, backup: true, lanAccess: true, mermaidDiagrams: true } satisfies Record<keyof SettingsFile, true>;
const SETTINGS_UI_FIELDS = { locale: true, timeZone: true, showHints: true, settingsMode: true, migrationInSettings: true, autoLocale: true, theme: true, llmActivityMode: true, llmActivityTaste: true } satisfies Record<keyof SettingsFile["ui"], true>;
const SETTINGS_PORT_FIELDS = { akaneChat: true } satisfies Record<keyof SettingsFile["ports"], true>;


/** A JSON object this program must have (settings, groups, the membership history): read through the one entry (v0.8.20.13, R10; stored-object.ts). */
export const readJsonFile = requiredStoredObject;

const UI_LOCALE = /^[A-Za-z0-9_-]{2,20}$/u;
function activeUserIdOf(value: unknown): string {
    const id = typeof value === "string" ? value.trim() : "";
    if (!SAFE_ID.test(id) || ["__proto__", "constructor", "prototype"].includes(id)) throw new Error("config/settings.json activeUserId: the active USER ID is invalid.");
    return id;
}
function booleanOf(value: unknown, where: string): boolean {
    if (typeof value !== "boolean") throw new Error(`config/settings.json ${where}: must be a boolean.`);
    return value;
}
/** One of the values (T241: ui.theme has three): "must be a or b", "must be a, b or c". */
function oneOf<T extends string>(value: unknown, values: readonly T[], where: string): T {
    const known = values.find((one) => one === value);
    if (known === undefined) throw new Error(`config/settings.json ${where}: must be ${values.slice(0, -1).join(", ")} or ${values.at(-1)}.`);
    return known;
}
function uiOf(ui: unknown): SettingsFile["ui"] {
    assertKnownFields(ui, SETTINGS_UI_FIELDS, "config/settings.json ui");
    const locale = typeof ui.locale === "string" ? ui.locale.trim() : "";
    if (!UI_LOCALE.test(locale)) throw new Error("config/settings.json ui.locale is invalid.");
    const timeZone = typeof ui.timeZone === "string" ? ui.timeZone.trim() : "";
    if (!isTimeZoneSetting(timeZone)) throw new Error("config/settings.json ui.timeZone is invalid."); // v0.8.18.0: "local" (the PC's) too
    const autoLocale = ui.autoLocale;
    if (typeof autoLocale !== "string" || (autoLocale !== "" && !UI_LOCALE.test(autoLocale))) throw new Error("config/settings.json ui.autoLocale is invalid."); // v0.8.19.15
    return { locale, timeZone, showHints: booleanOf(ui.showHints, "ui.showHints"), settingsMode: oneOf(ui.settingsMode, ["simple", "detailed"], "ui.settingsMode"), migrationInSettings: booleanOf(ui.migrationInSettings, "ui.migrationInSettings"), autoLocale, theme: oneOf(ui.theme, UI_THEMES, "ui.theme"), llmActivityMode: oneOf(ui.llmActivityMode, ["inline", "tab"], "ui.llmActivityMode"), llmActivityTaste: llmActivityTasteOf(ui.llmActivityTaste, "config/settings.json ui.llmActivityTaste") };
}
function portsOf(ports: unknown): SettingsFile["ports"] {
    assertKnownFields(ports, SETTINGS_PORT_FIELDS, "config/settings.json ports");
    const akaneChat = ports.akaneChat;
    if (!Number.isInteger(akaneChat) || Number(akaneChat) < 1 || Number(akaneChat) > 65535) throw new Error("config/settings.json ports.akaneChat: must be an integer from 1 to 65535.");
    return { akaneChat: Number(akaneChat) };
}
function defaultModelOf(value: unknown): string {
    if (typeof value !== "string" || value.length > 120) throw new Error("config/settings.json defaultModel: must be a model ID (or empty).");
    return value.trim();
}

export function validateSettings(raw: unknown): SettingsFile {
    assertKnownFields(raw, SETTINGS_FIELDS, "config/settings.json");
    if (raw.version !== 1) throw new Error("config/settings.json: version must be 1.");
    return { version: 1, activeUserId: activeUserIdOf(raw.activeUserId), detailedLogs: booleanOf(raw.detailedLogs, "detailedLogs"), ui: uiOf(raw.ui), ports: portsOf(raw.ports),
        defaultModel: defaultModelOf(raw.defaultModel), backup: checkedBackup(raw.backup, "config/settings.json backup"), lanAccess: booleanOf(raw.lanAccess, "lanAccess"), mermaidDiagrams: booleanOf(raw.mermaidDiagrams, "mermaidDiagrams") };
}

export function readSettingsFile(): SettingsFile {
    if (!existsSync(SETTINGS_PATH)) throw new Error(`[Config] required settings.json is missing: ${SETTINGS_PATH}`);
    return validateSettings(readJsonFile<unknown>(SETTINGS_PATH));
}
