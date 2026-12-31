/**
 * v0.8.19.159 (choosing the recommended plan of the review of how AI Model Activity is fed: each Character keeps its
 * own record of its calls, and AI Model Activity reads it through an API, never from the Character's folder): every finished call
 * of this Character (completed or failed, as sent to AI Model Activity: llm-activity-transport.ts) is appended here whether
 * AI Model Activity is running or not — since 0.8.19.158 it stops without a screen while a Character set always on keeps working,
 * and a call sent while it was not running was lost. One JSON line per call in data/llm-calls/<YYYY-MM>.jsonl (the month of its
 * end, UTC); the months older than LEDGER_MONTHS_KEPT (this one and the 11 before, by this computer's clock) are removed.
 *
 * GET /api/independent-character/v1/llm-calls?characterId=<id>&after=<ISO time> answers the calls of that Character that ended
 * after that time, oldest first, at most LLM_CALLS_PAGE ({ calls, more }); only with the key this Character gives in its
 * heartbeat to AI Model Activity (header x-yaori-calls-key), so only AI Model Activity can read them.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { appendFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { ReadWhileSame } from "./file-stamp.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { endsInCutOffLine, isTornJsonlLine } from "./durable-file.ts";
import { storedJsonOf, storedOneOf, storedOrNull, storedShape, storedText, storedTime } from "./stored-file.ts";

export const LLM_CALLS_PATH = "/api/independent-character/v1/llm-calls";
export const LLM_CALLS_KEY_HEADER = "x-yaori-calls-key";
export const LEDGER_MONTHS_KEPT = 12;
export const LLM_CALLS_PAGE = 500;
export const DEFAULT_LEDGER_DIR = path.resolve(process.cwd(), "data", "llm-calls");

/** A finished call as AI Model Activity is sent it (its terminal telemetry). */
export type LedgerCall = {
    eventType: "completed" | "failed";
    characterId: string;
    purpose: string;
    provider: string;
    modelId: string;
    requestId: string;
    startedAt: string;
    completedAt: string;
    duration: number;
    status: "completed" | "failed";
    inputTokens: number | null;
    outputTokens: number | null;
    /** T342: of the input, what the AI service read back from what it had kept, and what it kept (null: it told none). */
    reusedInputTokens: number | null;
    cacheWriteTokens: number | null;
    fallbackIndex: number;
};

/**
 * v0.8.22.33 (R10): a line of the ledger as it is written (llm-activity-transport.ts terminalPayload writes every part). A
 * line of another shape is an error of stored data that says the file and the line; it was passed over without a word, and
 * that call never reached AI Model Activity.
 */
const STORED_CALL = storedShape<LedgerCall>({
    eventType: storedOneOf("completed", "failed"), characterId: "string", purpose: "string", provider: "string", modelId: "string", requestId: "string",
    startedAt: storedTime, completedAt: storedTime, duration: "number", status: storedOneOf("completed", "failed"),
    inputTokens: storedOrNull("number"), outputTokens: storedOrNull("number"),
    reusedInputTokens: storedOrNull("number"), cacheWriteTokens: storedOrNull("number"), fallbackIndex: "number",
});

const MONTH_FILE = /^(\d{4}-\d{2})\.jsonl$/u;
const ledgerMonth = (ms: number): string => new Date(ms).toISOString().slice(0, 7);
function shiftLedgerMonth(month: string, delta: number): string {
    const [year, monthNumber] = month.split("-").map(Number) as [number, number];
    const total = year * 12 + (monthNumber - 1) + delta;
    return `${String(Math.floor(total / 12)).padStart(4, "0")}-${String(total % 12 + 1).padStart(2, "0")}`;
}

/**
 * v0.8.22.33: a call's line as it is added to the month's file: after a line that was cut off (a power cut, a forced end;
 * durable-file.ts) it starts its own line. Joined to it, the two would be one line that is not JSON, an error of every read
 * of the month; on its own line, the cut-off line is an unfinished line, which the read passes over.
 */
function onItsOwnLine(file: string, line: string): string {
    return endsInCutOffLine(file) ? `\n${line}\n` : `${line}\n`;
}

export class LlmCallLedger {
    readonly dir: string;
    /** Given to AI Model Activity with the heartbeat; asked of every read. New at every start. */
    readonly key: string;
    private readonly now: () => number;
    private readonly parsed = new ReadWhileSame<Map<string, Item[]>>(); // T187: the stamp of file-stamp.ts
    private forgetTimer: ReturnType<typeof setTimeout> | null = null;
    private prunedFor = "";
    /** v0.8.22.33: the unfinished lines already said in the log (a power cut leaves one; it is said once in a run, not at every read). */
    private readonly unfinished = new Set<string>();
    constructor(dir = DEFAULT_LEDGER_DIR, options: { now?: () => number; key?: string } = {}) {
        this.dir = dir;
        this.now = options.now ?? Date.now;
        this.key = options.key ?? randomBytes(24).toString("hex");
    }

    /** Keeps one finished call. Never throws (the call's result never depends on it). */
    append(call: LedgerCall): void {
        try {
            const now = this.now();
            if (ledgerMonth(now) !== this.prunedFor) this.prune(now);
            mkdirSync(this.dir, { recursive: true });
            const file = path.join(this.dir, `${ledgerMonth(Date.parse(call.completedAt))}.jsonl`);
            appendFileSync(file, onItsOwnLine(file, JSON.stringify(call)), "utf8");
        } catch (error) {
            console.error(`[ERROR] [LLMCalls] a call could not be kept: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    /** Removes the months older than those kept; the removed file names. */
    prune(nowMs = this.now()): string[] {
        this.prunedFor = ledgerMonth(nowMs);
        const oldestKept = shiftLedgerMonth(this.prunedFor, -(LEDGER_MONTHS_KEPT - 1));
        const removed: string[] = [];
        for (const name of this.files()) {
            if (MONTH_FILE.exec(name)![1]! >= oldestKept) continue;
            try { rmSync(path.join(this.dir, name), { force: true }); removed.push(name); } catch { /* tried again next month */ }
        }
        return removed;
    }

    /** The month files, oldest first; none when there is no folder yet (any other failure is thrown: v0.8.19.165). */
    private files(): string[] {
        return namesIn(this.dir).filter((name) => MONTH_FILE.test(name)).sort();
    }

    /**
     * The calls of `characterId` that ended after `afterMs`, oldest first, at most `limit`; `more` when there are others.
     * v0.8.19.165 (E19163-01 of the efficiency review of v0.8.19.164): each month's calls of a Character are kept in time order,
     * so a page starts where `afterMs` falls (a binary search) and takes no more than it needs. A file that cannot be read throws
     * (SA19163-02 of the static analysis: it was taken as empty, and AI Model Activity took the catch-up as done).
     */
    after(characterId: string, afterMs: number, limit = LLM_CALLS_PAGE): { calls: LedgerCall[]; more: boolean } {
        const calls: Item[] = [];
        let left = 0;
        const fromMonth = Number.isFinite(afterMs) && afterMs > 0 ? ledgerMonth(afterMs) : "";
        for (const name of this.files().filter((file) => MONTH_FILE.exec(file)![1]! >= fromMonth)) {
            const month = this.monthCalls(path.join(this.dir, name)).get(characterId) ?? [];
            const first = firstAfter(month, afterMs);
            calls.push(...month.slice(first, first + limit + 1));
            left += month.length - first;
        }
        calls.sort((a, b) => a.at - b.at);
        return { calls: calls.slice(0, limit).map((item) => item.call), more: left > limit };
    }

    /**
     * v0.8.19.164 (E19163-01 of the efficiency review): a month's calls, read and parsed once while the file stays as it is (its size
     * and time): the pages of a catch-up and the other Characters' catch-ups read them again. Forgotten a minute after the last use.
     */
    private monthCalls(file: string): Map<string, Item[]> {
        const read = () => parsedCalls(file, (source) => this.sayUnfinished(source));
        const calls = this.parsed.get(file, read) ?? read(); // a failure is not kept; no file: no calls (not kept)
        this.forgetParsedLater();
        return calls;
    }
    private sayUnfinished(source: string): void {
        if (this.unfinished.has(source)) return;
        this.unfinished.add(source);
        console.warn(`[LLMCalls] skipped an unfinished line (power cut or forced end): ${source}`);
    }
    private forgetParsedLater(): void {
        if (this.forgetTimer) clearTimeout(this.forgetTimer);
        this.forgetTimer = setTimeout(() => { this.parsed.clear(); this.forgetTimer = null; }, PARSED_KEEP_MS);
        (this.forgetTimer as { unref?: () => void }).unref?.();
    }

    /** v0.8.19.165: a ledger that cannot be read answers 500 (AI Model Activity asks again at the next heartbeat). */
    private answerCalls(res: ServerResponse, characterId: string, afterMs: number): void {
        try { reply(res, 200, this.after(characterId, afterMs)); } catch (error) {
            reply(res, 500, { error: `The calls could not be read: ${error instanceof Error ? error.message : String(error)}` });
        }
    }

    /** Answers GET LLM_CALLS_PATH (true), or leaves the request to the Character (false). Synchronous: the files are small. */
    answer(req: IncomingMessage, res: ServerResponse): boolean {
        const url = new URL(req.url ?? "/", "http://127.0.0.1");
        if (url.pathname !== LLM_CALLS_PATH) return false;
        if (req.method !== "GET") { reply(res, 405, { error: "Method not allowed" }); return true; }
        if (!sameKey(req.headers[LLM_CALLS_KEY_HEADER], this.key)) { reply(res, 403, { error: "The calls are read by AI Model Activity only." }); return true; }
        const characterId = url.searchParams.get("characterId") ?? "";
        const after = Date.parse(url.searchParams.get("after") ?? "");
        if (!/^[A-Za-z0-9_-]{1,80}$/u.test(characterId)) { reply(res, 400, { error: "characterId is required" }); return true; }
        this.answerCalls(res, characterId, Number.isFinite(after) ? after : 0);
        return true;
    }
}

type Item = { call: LedgerCall; at: number };
const PARSED_KEEP_MS = 60_000;
/** The names in a folder; none when it does not exist. */
function namesIn(dir: string): string[] {
    try { return readdirSync(dir); } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
}
/** The first index whose call ended after `afterMs` (`items` in time order). */
function firstAfter(items: Item[], afterMs: number): number {
    let low = 0, high = items.length;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (items[middle]!.at > afterMs) high = middle; else low = middle + 1;
    }
    return low;
}
/**
 * A month's calls by Character, each in time order (calls of the same time in the file's order). v0.8.22.33 (R10): the file
 * and each of its lines through the one entry: no calls only when there is no file (removed with the old months); an
 * unfinished line (a power cut: durable-file.ts isTornJsonlLine) is passed over and told to `unfinished`; any other line that
 * is not a call as it is written is an error that says the file and the line.
 */
function parsedCalls(file: string, unfinished: (source: string) => void): Map<string, Item[]> {
    const calls = new Map<string, Item[]>();
    const text = storedText(file);
    (text === null ? "" : text).split("\n").forEach((line, index) => {
        if (!line.trim()) return;
        const source = `${file}:${index + 1}`;
        if (isTornJsonlLine(line)) { unfinished(source); return; }
        const call = storedJsonOf(line, source, STORED_CALL);
        itemsOf(calls, call.characterId).push({ call, at: Date.parse(call.completedAt) });
    });
    return inTimeOrder(calls);
}
function inTimeOrder(calls: Map<string, Item[]>): Map<string, Item[]> {
    for (const items of calls.values()) items.sort((a, b) => a.at - b.at);
    return calls;
}
function itemsOf(calls: Map<string, Item[]>, characterId: string): Item[] {
    if (!calls.has(characterId)) calls.set(characterId, []);
    return calls.get(characterId)!;
}
function sameKey(given: string | string[] | undefined, key: string): boolean {
    if (typeof given !== "string" || given.length !== key.length) return false;
    return timingSafeEqual(Buffer.from(given), Buffer.from(key));
}
function reply(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
    res.end(JSON.stringify(body));
}
