// v0.8.10.20: first of all, the Character's own .env wins over the environment it inherited (see own-env.ts).
import "./own-env.ts";
// The Character's console preload (start.cmd: node --import ./src/console-timestamp.ts). v0.8.13.29: the log itself is
// the shared console-log.ts (the same in every Yaori system: data/log/console.txt, [ERROR] / [WARN] tags, the previous
// runs kept); this file only adds the Character's listen identity and follows its configured time zone.
import { COMPONENT_VERSION, closeConsoleLog, consoleVisible, formatConsoleTimestamp, setConsoleTimeZoneSource } from "./console-log.ts";
import { characterTimeZone } from "./time-zone.ts";

setConsoleTimeZoneSource(characterTimeZone); // T330: one zone for the whole log, also while working for a chat with its own
export const AKANE_CHAT_VERSION = COMPONENT_VERSION;
export const INDEPENDENT_CHARACTER_HOST = "127.0.0.1";
function independentCharacterPort(): number {
    const raw = process.env.YAORI_CHARACTER_PORT?.trim();
    // v0.8.15.19 (B40, no default): every Character's .env names its port (Gold Experience, fork and restore write it).
    if (!raw) throw new Error("YAORI_CHARACTER_PORT is not set in the Character's .env.");
    if (!/^\d{1,5}$/u.test(raw)) throw new Error("YAORI_CHARACTER_PORT must be an integer from 1 to 65535.");
    const port = Number.parseInt(raw, 10);
    if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error("YAORI_CHARACTER_PORT must be an integer from 1 to 65535.");
    return port;
}
export const INDEPENDENT_CHARACTER_PORT = independentCharacterPort();
export const INDEPENDENT_CHARACTER_URL = `http://${INDEPENDENT_CHARACTER_HOST}:${INDEPENDENT_CHARACTER_PORT}/`;
// v0.8.15.19 (B30): the transitional CHAT_HOST / CHAT_PORT / CHAT_URL aliases are gone.
consoleVisible(`Character URL: ${INDEPENDENT_CHARACTER_URL}`);
export { closeConsoleLog, consoleVisible, formatConsoleTimestamp };
