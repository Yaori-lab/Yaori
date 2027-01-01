import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { storedCount, storedJson, storedOneOf, storedPartProblem, storedProblem, storedShape } from "./stored-file.ts";
import path from "node:path";
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";

/**
 * The migration ledger (data/ledger.json): which source item became which Yaori item. A re-run skips everything
 * recorded here that still exists in Yaori, so migrating again only adds what is missing. Items are recorded one by
 * one, right after Yaori accepted them. Never holds a key value or chat content.
 */
export type LedgerEntry = {
    kind: "apiKey" | "user" | "character" | "group" | "chat";
    yaoriId: string;
    at: string;
    /** Every kind but apiKey: complete only when true (chat: the whole conversation was imported; messages = how many so far). */
    done?: boolean;
    messages?: number;
    /** character: merged into this existing Yaori Character, keeping its card ("yaori") or with the SillyTavern card ("sillytavern"; done once the card is written). */
    merged?: "yaori" | "sillytavern";
};
type LedgerFile = { version: 1; entries: Record<string, LedgerEntry> };
const KINDS = ["apiKey", "user", "character", "group", "chat"] as const;

/**
 * v0.8.15.19 (B35): the shape every entry is written in. A user, character, group or chat entry is complete only with
 * done: true, so it must have done (true or false); a chat entry always has messages (how many are imported). An entry
 * of another shape is an error naming the file and the entry (it is never taken as complete or as 0 messages).
 * v0.8.22.4 (R10): said as a description for the entry (stored-file), every part looked at (when it was recorded and the
 * card of a merge too); the reason says the entry and the part.
 */
function entryProblem(value: unknown, where: string): string | null {
    const common = storedPartProblem(value, { kind: storedOneOf(...KINDS), yaoriId: "string", at: "string", "merged?": storedOneOf("yaori", "sillytavern") }, where);
    if (common) return common;
    const entry = value as LedgerEntry;
    if (!entry.yaoriId) return storedProblem(`${where}.yaoriId`, "empty");
    if (entry.kind === "apiKey") return null;
    return storedPartProblem(value, entry.kind === "chat" ? { done: "boolean", messages: storedCount } : { done: "boolean", "messages?": storedCount }, where);
}
const storedLedger = storedShape<LedgerFile>({ version: storedOneOf(1), entries: { "*": entryProblem } });

export class Ledger {
    private readonly file: string;
    private data: LedgerFile;
    constructor(dataDir: string) {
        this.file = path.join(dataDir, "ledger.json");
        this.data = { version: 1, entries: {} };
        const parsed = storedJson(this.file, storedLedger); // v0.8.20.15 (R10): the one entry; null only when there is no ledger yet
        if (parsed !== null) this.data = parsed;
    }
    /** Ledger keys are per source installation: the same item key from another SillyTavern folder is another item. */
    static key(source: string, root: string, itemKey: string): string {
        return `${source}|${createHash("sha256").update(path.resolve(root).toLowerCase()).digest("hex").slice(0, 12)}|${itemKey}`;
    }
    get(key: string): LedgerEntry | undefined { const entry = this.data.entries[key]; return entry ? { ...entry } : undefined; }
    set(key: string, entry: Omit<LedgerEntry, "at">): void {
        this.data.entries[key] = { ...entry, at: new Date().toISOString() };
        mkdirSync(path.dirname(this.file), { recursive: true });
        const temp = `${this.file}.${process.pid}.tmp`;
        writeFileDurableSync(temp, `${JSON.stringify(this.data, null, 2)}\n`, "utf8");
        placeWrittenSync(temp, this.file);
    }
}
