import path from "node:path";
import { requiredStoredJson, storedObject } from "./stored-file.ts";

/**
 * v0.8.15.19 (B37, decision (c)): the ports of the neighbouring programs (Akane Chat, LLM Activity, Heaven's Door,
 * Crazy Diamond, D4C) come from their own config/settings.json. A file that is missing or unreadable, or a port that is
 * missing, is an error that names the file and the reason (no default ports). At startup it ends Gold Experience;
 * while running, the request that needs it reports it.
 */
export class NeighbourSettingsError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "NeighbourSettingsError";
    }
}

function neighbourSettings(dir: string): { file: string; value: Record<string, unknown> } {
    const file = path.join(dir, "config", "settings.json");
    // v0.8.22.18 (R10): through the one entry, whose error names the file and the reason; no such file is an error too
    try { return { file, value: requiredStoredJson(file, storedObject) }; }
    catch (error) { throw new NeighbourSettingsError(error instanceof Error ? error.message : String(error)); }
}

/** The port `ports.<key>` of the program in `dir` (its config/settings.json). */
export function neighbourPort(dir: string, key: string): number {
    const { file, value } = neighbourSettings(dir);
    const ports = value.ports;
    const port = ports && typeof ports === "object" && !Array.isArray(ports) ? (ports as Record<string, unknown>)[key] : undefined;
    if (!Number.isInteger(port) || (port as number) < 1 || (port as number) > 65535) {
        throw new NeighbourSettingsError(`${file}: ports.${key} is missing or is not a port number (1-65535).`);
    }
    return port as number;
}
