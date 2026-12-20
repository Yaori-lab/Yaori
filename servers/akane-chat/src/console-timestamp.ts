// Akane Chat's console preload (start.cmd: node --import ./src/console-timestamp.ts). v0.8.13.29: the log itself is the
// shared console-log.ts (the same in every Yaori system: data/log/console.txt, [ERROR] / [WARN] tags, the previous runs
// kept); this file only adds Akane Chat's names and follows its configured time zone.
import { COMPONENT_VERSION, closeConsoleLog, consoleVisible, formatConsoleTimestamp, setConsoleTimeZoneSource } from "./console-log.ts";
import { getConfiguredTimeZone } from "./time-zone.ts";

setConsoleTimeZoneSource(getConfiguredTimeZone);
export const AKANE_CHAT_VERSION = COMPONENT_VERSION;
export const CHAT_HOST = "127.0.0.1";
export { closeConsoleLog, consoleVisible, formatConsoleTimestamp };
