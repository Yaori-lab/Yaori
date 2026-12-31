/**
 * v0.8.19.159 (choosing the recommended plan of the review of how AI Model Activity is fed: each Character keeps its
 * own record of its calls, and AI Model Activity reads it through an API, never from the Character's folder): since 0.8.19.158
 * AI Model Activity stops without a screen while a Character set always on keeps working, and the calls it was sent meanwhile
 * were lost. Now a Character keeps every finished call (IC-Source llm-call-ledger.ts) and gives, in its heartbeat, the key to
 * read them (callsKey). At the first heartbeat of a Character in this run, AI Model Activity asks it for the calls that ended
 * after the last one in its own call log from before this run (GET /api/independent-character/v1/llm-calls, on 127.0.0.1 at the
 * port of the heartbeat), and logs those it was not sent: in the call log, in the month's usage and in today's tokens, never as
 * recent calls (they are not live). A call it was sent in this run is not taken twice (external-telemetry.ts takeCaughtUpCall).
 *
 * A Character that does not answer (an older version, stopped, an error, its ledger not read) is asked again at its next heartbeat.
 *
 * v0.8.19.165 (SA19163-01 to 03 of the static analysis): no call is lost at a boundary, and an unfinished catch-up is not taken
 * as done. The call log keeps the second: the catch-up asks from the start of the last second logged, and a call of that second
 * that matches a row logged in it (model, purpose, tokens) is the one logged (each row matches one call). A page ends at a call
 * whose millisecond the next page may share: the next page is asked from that millisecond, and the calls seen already are
 * skipped (`seen`, by request ID). After MAX_PAGES pages with more to come, the rest is asked at the next heartbeat.
 */
import { CHARACTER_ID_PATTERN, type CallLog, type CallLogRow } from "./call-log.ts";
import { HEARTBEAT_KEEP_MS, MAX_HEARTBEAT_CHARACTERS, TELEMETRY_FUTURE_TOLERANCE_MS, partsWithinInput, releaseCaughtUpCall, takeCaughtUpCall, type IndependentCharacterHeartbeatPayload } from "./external-telemetry.ts";
import { seedLlmCallTelemetry, type LlmCallProvider, type LlmCallRecord } from "./llm-call-telemetry.ts";

export const LLM_CALLS_PATH = "/api/independent-character/v1/llm-calls";
export const LLM_CALLS_KEY_HEADER = "x-yaori-calls-key";
const CALLS_KEY = /^[0-9a-f]{48}$/u;
const ASK_TIMEOUT_MS = 5_000;
/** At most this many pages of one Character in one catch-up (500 calls a page). */
const MAX_PAGES = 200;

type Fetch = typeof fetch;
type CaughtCall = { characterId: string; purpose: string; provider: string; modelId: string; requestId: string; startedAt: string;
    completedAt: string; duration: number; status: string; inputTokens: number | null; outputTokens: number | null;
    reusedInputTokens?: number | null; cacheWriteTokens?: number | null; fallbackIndex: number };

const text = (value: unknown, max = 200): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= max;
const tokens = (value: unknown): boolean => value === null || (Number.isSafeInteger(value) && Number(value) >= 0);
/** T342: a part of the input (what the AI service read back, what it kept): as the tokens, or not in the answer (the service told none). */
const partOfInput = (value: unknown): boolean => value === undefined || tokens(value);
// T54 (0.9.19.3, validCall 14 in units of meaning): whose call it is and what it was, and how it ended
/** The call's Character, and its purpose, provider, model and request (each a text). */
function namedCall(call: Record<string, unknown>, characterId: string): boolean {
    return call.characterId === characterId && text(call.purpose) && text(call.provider) && text(call.modelId) && text(call.requestId);
}
/** T342: the parts of the input, when the answer has them: counts, together within the input. */
function partsOfInput(call: Record<string, unknown>): boolean {
    return partOfInput(call.reusedInputTokens) && partOfInput(call.cacheWriteTokens)
        && partsWithinInput(call.inputTokens as number | null, call.reusedInputTokens as number | null | undefined, call.cacheWriteTokens as number | null | undefined);
}
/** Ended (completedAt, a time) no later than `latest`, with its tokens and a final status. */
function finishedCall(call: Record<string, unknown>, latest: number): boolean {
    const ended = typeof call.completedAt === "string" ? Date.parse(call.completedAt) : Number.NaN;
    return Number.isFinite(ended) && ended <= latest && tokens(call.inputTokens) && tokens(call.outputTokens)
        && partsOfInput(call) && (call.status === "completed" || call.status === "failed");
}
function validCall(value: unknown, characterId: string, latest: number): value is CaughtCall {
    if (!value || typeof value !== "object") return false;
    const call = value as Record<string, unknown>;
    return namedCall(call, characterId) && finishedCall(call, latest);
}
function recordOf(call: CaughtCall): LlmCallRecord {
    const completedAt = Date.parse(call.completedAt);
    const startedAt = Date.parse(call.startedAt);
    return {
        characterId: call.characterId, purpose: call.purpose, provider: call.provider as LlmCallProvider, modelId: call.modelId,
        requestId: call.requestId, callId: `external:${call.characterId}:${call.requestId}`,
        startedAt: Number.isFinite(startedAt) ? startedAt : completedAt, completedAt,
        duration: Number.isFinite(call.duration) ? Math.max(0, call.duration) : 0, status: call.status === "failed" ? "failed" : "completed",
        inputTokens: call.inputTokens, outputTokens: call.outputTokens, reusedInputTokens: call.reusedInputTokens ?? null, cacheWriteTokens: call.cacheWriteTokens ?? null,
        fallbackIndex: Number.isSafeInteger(call.fallbackIndex) ? call.fallbackIndex : 0,
    };
}

/** The last second the call log has for a Character before this run, and its rows not yet matched to a call. */
type LoggedSecond = { at: number; rows: CallLogRow[] };
function loggedSecond(callLog: CallLog, characterId: string, beforeMs: number): LoggedSecond {
    const { at, rows } = callLog.lastLogged(characterId, beforeMs);
    return { at, rows: [...rows] };
}
/** A call of the last logged second that matches a row logged in it is that row's call (the row is used up). */
function loggedAlready(logged: LoggedSecond, call: CaughtCall): boolean {
    if (Math.floor(Date.parse(call.completedAt) / 1000) * 1000 !== logged.at) return false;
    const index = logged.rows.findIndex((row) => row.model === call.modelId && row.purpose === call.purpose
        && row.inputTokens === call.inputTokens && row.outputTokens === call.outputTokens);
    if (index < 0) return false;
    logged.rows.splice(index, 1);
    return true;
}

/** v0.8.19.167: the calls the call log wrote, in their order up to the first it could not write, and the rest. */
function writtenOf(callLog: CallLog, taken: LlmCallRecord[]): { written: LlmCallRecord[]; rest: LlmCallRecord[] } {
    const failed = taken.findIndex((record) => !callLog.append(record));
    return failed < 0 ? { written: taken, rest: [] } : { written: taken.slice(0, failed), rest: taken.slice(failed) };
}
/** v0.8.19.167: calls not written are to be logged again (released), and the catch-up ends with this error. None: nothing. */
function refuseUnwritten(characterId: string, written: number, rest: LlmCallRecord[]): void {
    if (!rest.length) return;
    for (const record of rest) releaseCaughtUpCall(characterId, record.requestId);
    throw new Error(`the call log could not be written (${written} of ${written + rest.length} call(s) of this page logged)`);
}

/** Not the call of a row logged before, and not sent in this run (external-telemetry.ts takeCaughtUpCall). */
function newToLog(characterId: string, call: CaughtCall, logged: LoggedSecond): boolean {
    return !loggedAlready(logged, call) && takeCaughtUpCall(characterId, call.requestId);
}

export type CallCatchUp = {
    /** A heartbeat was heard (its checked payload and its body as sent). Never throws; the catch-up runs on its own. */
    heard(payload: IndependentCharacterHeartbeatPayload, body: Record<string, unknown>): void;
    /** The catch-ups running (tests, the end of the run). */
    settled(): Promise<void>;
};

export function createCallCatchUp(options: { callLog: CallLog; runStartedAt?: number; fetchImpl?: Fetch; now?: () => number;
    log?: Pick<Console, "log" | "error"> }): CallCatchUp {
    const runStartedAt = options.runStartedAt ?? Date.now();
    const fetchImpl = options.fetchImpl ?? fetch;
    const now = options.now ?? Date.now;
    const log = options.log ?? console;
    /** Characters caught up in this run, with when each was last heard (the oldest first). */
    const done = new Map<string, number>();
    const running = new Map<string, Promise<void>>();

    /**
     * v0.8.19.222 (memory-leak review of 0.8.19.221, item 5): the marks follow the heartbeat list's own bounds
     * (external-telemetry.ts): a Character heard again is moved last; one not heard for HEARTBEAT_KEEP_MS, or past
     * MAX_HEARTBEAT_CHARACTERS, is forgotten (its calls are asked again if it comes back; those logged are not written twice).
     * Before, every Character ever caught up kept its mark until the end of the run.
     */
    function keepDone(characterId: string): void {
        const at = now();
        for (const [id, heardAt] of done) {
            if (at - heardAt <= HEARTBEAT_KEEP_MS && done.size <= MAX_HEARTBEAT_CHARACTERS) break;
            done.delete(id);
        }
        if (done.delete(characterId)) done.set(characterId, at);
    }

    async function ask(port: number, key: string, characterId: string, after: number): Promise<{ calls: unknown[]; more: boolean }> {
        const url = `http://127.0.0.1:${port}${LLM_CALLS_PATH}?characterId=${encodeURIComponent(characterId)}&after=${encodeURIComponent(new Date(after).toISOString())}`;
        const response = await fetchImpl(url, { headers: { [LLM_CALLS_KEY_HEADER]: key }, signal: AbortSignal.timeout(ASK_TIMEOUT_MS) });
        if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
        const body = await response.json() as { calls?: unknown; more?: unknown };
        if (!Array.isArray(body.calls)) throw new Error("no calls in the answer");
        return { calls: body.calls, more: body.more === true };
    }

    /** A page's calls: those to log, when the last valid one ended, and how many were not seen on an earlier page. */
    function take(calls: unknown[], characterId: string, seen: Set<string>, logged: LoggedSecond): { taken: LlmCallRecord[]; last: number; fresh: number } {
        const latest = now() + TELEMETRY_FUTURE_TOLERANCE_MS;
        const taken: LlmCallRecord[] = [];
        let last = Number.NaN, fresh = 0;
        for (const call of calls.filter((item): item is CaughtCall => validCall(item, characterId, latest))) {
            last = Date.parse(call.completedAt);
            if (seen.has(call.requestId)) continue;
            seen.add(call.requestId);
            fresh++;
            if (newToLog(characterId, call, logged)) taken.push(recordOf(call));
        }
        return { taken, last, fresh };
    }

    /**
     * v0.8.19.167: the calls are written in their order and stop at the first that cannot be (a full disk, a folder in the file's
     * place): what was written is counted, and the error makes the catch-up end without being done, so its next heartbeat goes on
     * from the last call in the file (that second's calls already there are not written twice; those not written are released).
     */
    function logTaken(characterId: string, taken: LlmCallRecord[]): void {
        const { written, rest } = writtenOf(options.callLog, taken);
        seedLlmCallTelemetry(written.map((record) => ({ characterId, purpose: record.purpose, model: record.modelId, completedAt: record.completedAt!,
            inputTokens: record.inputTokens, outputTokens: record.outputTokens })));
        refuseUnwritten(characterId, written.length, rest);
    }

    async function catchUp(characterId: string, port: number, key: string): Promise<void> {
        const logged = loggedSecond(options.callLog, characterId, runStartedAt);
        const seen = new Set<string>();
        let after = Number.isFinite(logged.at) ? logged.at - 1 : 0;
        let count = 0;
        for (let page = 0; page < MAX_PAGES; page++) {
            const answer = await ask(port, key, characterId, after);
            const { taken, last, fresh } = take(answer.calls, characterId, seen, logged);
            logTaken(characterId, taken);
            count += taken.length;
            if (!answer.more || !Number.isFinite(last)) { finished(characterId, count); return; }
            // the next page may hold more calls of the last one's millisecond (those seen are skipped); a page of nothing new
            // (more calls of one millisecond than a page) goes past it
            after = fresh ? last - 1 : last;
        }
        if (count) log.log(`[AI Model Activity] ${count} call(s) of ${characterId} made while it was not running were logged; the rest at its next heartbeat.`);
    }

    function finished(characterId: string, count: number): void {
        done.set(characterId, now());
        if (count) log.log(`[AI Model Activity] ${count} call(s) of ${characterId} made while it was not running were logged.`);
    }

    function heard(payload: IndependentCharacterHeartbeatPayload, body: Record<string, unknown>): void {
        const { characterId, characterPort } = payload;
        const key = body.callsKey;
        keepDone(characterId);
        if (done.has(characterId) || running.has(characterId) || characterPort === null) return;
        if (typeof key !== "string" || !CALLS_KEY.test(key) || !CHARACTER_ID_PATTERN.test(characterId)) return;
        const task = catchUp(characterId, characterPort, key)
            .catch((error) => log.error(`[AI Model Activity] the calls of ${characterId} could not be asked (asked again at its next heartbeat): ${error instanceof Error ? error.message : String(error)}`))
            .finally(() => running.delete(characterId));
        running.set(characterId, task);
    }

    return { heard, settled: async () => { await Promise.allSettled([...running.values()]); } };
}
