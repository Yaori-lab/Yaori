import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { isMainThread, parentPort } from "node:worker_threads";
import { noteHistoryEnd, noteHistoryStart, seedCallHistory } from "./call-history.ts"; // T288: the graphs over time
import { DAY_BOUNDARY_HOUR, chatTimeZone, operationalDay, type OperationalDay } from "./chat-clock.ts"; // T330: the day and its time zone

export const LLM_CALL_PURPOSES = [
    "speech",
    // T189 (audit 0.8.23.52 MA-04): what a check of an API key or of a router's model typed by name generates (Akane Chat's api-key-check.ts):
    // a small message, a short text embedded. No axis of its own (Other).
    "connection_check",
    "speech_intent",
    // v0.8.19.7 Deliberate Recall: the Character writes what it wants to remember before it speaks (on the auxModel).
    "deliberate_recall",
    // v0.8.19.61 Deliberate Look: the Character chooses which pictures attached earlier it looks at (on the auxModel).
    "deliberate_look",
    // v0.8.19.109 Deliberate Open: the Character chooses which links of the conversation it opens (on the auxModel).
    "deliberate_open",
    // v0.8.19.115 the inner voices: the AI models a Character consults in its own mind before it replies (deliberation.ts).
    "deliberation_voice",
    // v0.8.19.135: the reasoning of a reply's AI model translated into the chat's language (inner-talk-translation.ts, on the auxModel).
    "inner_talk_translation",
    "recent_episodic",
    "active_context",
    "long_memory_extract",
    // v0.8.19.230: at 3:00, how the memories given to each reply took part in it (recall-firing.ts, on the auxModel).
    "recall_firing",
    "semantic_extract",
    "semantic_interpretation",
    "semantic_revalidation",
    "autonomous_research",
    // v0.8.13.50: source discovery (web search) of autonomous research, on the auxModel.
    "research_discovery",
    "research_interest",
    "long_memory_document_embedding",
    "long_memory_query_embedding",
    "long_memory_recall_query_embedding",
    "semantic_knowledge_document_embedding",
    "semantic_recall_query_embedding",
    // v0.8.19.216: the passages of the RAG documents searched for, and the conversation they are searched with (rag-vectors.ts).
    "rag_document_embedding",
    "rag_query_embedding",
    // T160: a picture the Character remembers, by an Embedding model that embeds pictures (picture-vectors.ts).
    "picture_document_embedding",
    // T161: the conversation as the query for the pictures nearest it (picture-vectors.ts nearest).
    "picture_query_embedding",
    // v0.8.15.175 (LLM Activity showed no image calls until 175): a picture by the image model.
    "image_generation",
    "semantic_knowledge_recall_query_embedding",
    // T188 (audit 0.8.23.52 MA-01, MA-02): the screen's words translated (Akane Chat's), and an Embedding model's [Check connection].
    "ui_translation",
    "embedding_check",
] as const;

export type LlmCallPurpose = typeof LLM_CALL_PURPOSES[number];
export type LlmCallStatus = "active" | "completed" | "failed" | "aborted" | "timeout" | "policy_blocked";
export type LlmCallProvider = "anthropic" | "google" | "sakana" | "openai" | "meta" | "xai" | "mistral" | "deepseek" | "moonshot" | "local" | "openai-compatible" | "sparse"; // v0.8.15.143; v0.8.15.152: "local", a local LLM

export type LlmCallTelemetryContext = {
    characterId: string | null;
    purpose: LlmCallPurpose;
    requestId?: string;
    fallbackIndex?: number;
};

export type LlmCallRecord = {
    characterId: string | null;
    purpose: string;
    provider: LlmCallProvider;
    modelId: string;
    requestId: string;
    callId: string;
    startedAt: number;
    completedAt: number | null;
    duration: number | null;
    status: LlmCallStatus;
    inputTokens: number | null;
    outputTokens: number | null;
    fallbackIndex: number;
};

export type LlmCallTelemetryEvent =
    | { type: "started"; record: LlmCallRecord }
    | { type: "finished"; callId: string; completedAt: number; duration: number; status: Exclude<LlmCallStatus, "active">;
        inputTokens: number | null; outputTokens: number | null };

export type LlmCallTelemetrySnapshot = {
    generatedAt: number;
    capacity: { active: number; recent: number };
    active: LlmCallRecord[];
    recent: LlmCallRecord[];
};

export type LlmCallDailyTokenSnapshot = {
    operationalDate: string;
    /** T330: the time zone the day is counted in (chat-clock.ts: the globe's of all chats, else this device's). */
    timeZone: string;
    boundaryHour: number;
    startedAt: number;
    endsAt: number;
    characters: Record<string, { inputTokens: number; outputTokens: number }>;
    purposes: Record<LlmCallPurpose, { inputTokens: number; outputTokens: number }>;
    /**
     * v0.8.15.125: today's tokens of each Character by purpose and model (the equalizer of "Tokens today"). v0.8.19.15: and the
     * number of calls, since an Embedding or image call often reports no tokens (a local server, Gemini).
     */
    cells: Record<string, Array<{ purpose: string; modelId: string; inputTokens: number; outputTokens: number; calls: number }>>;
    /** v0.8.19.28 (Token/day of the header was 0 except Conversation though much was used): today's calls of each purpose. */
    purposeCalls: Record<string, number>;
};

const ACTIVE_CAPACITY = 1024;
/** v0.8.15.85: the same bound for the external requests in progress (external-telemetry.ts). */
export const LLM_ACTIVE_CAPACITY = ACTIVE_CAPACITY;
const RECENT_CAPACITY = 5000;
let fallbackIdSequence = 0;
const active = new Map<string, LlmCallRecord>();
const startedPerf = new Map<string, number>();
const recent: Array<LlmCallRecord | undefined> = new Array(RECENT_CAPACITY);
let recentStart = 0;
let recentLength = 0;
/** T330: the day the totals below are of (chat-clock.ts operationalDay: its length follows the time zone's summer time). */
let dailyTokenWindow = operationalDay(Date.now());
const dailyTokens = new Map<string, { inputTokens: number; outputTokens: number }>();
const dailyPurposeTokens = new Map<LlmCallPurpose, { inputTokens: number; outputTokens: number }>();
/** v0.8.19.28: today's calls per purpose (a call whose server reports no tokens counts here too). */
const dailyPurposeCalls = new Map<string, number>();
/** v0.8.15.125: today's tokens per Character, then per purpose and model ("<purpose>\u0000<modelId>"). */
const dailyCellTokens = new Map<string, Map<string, { inputTokens: number; outputTokens: number; calls: number }>>();
/** v0.8.11.3: when each Character last had LLM activity (a call started or finished), for the "most recent" order. */
const lastActivityAt = new Map<string, number>();
/** v0.8.15.123: where a finished call goes besides the monitor (LLM Activity's call log, call-log.ts); none in tests. */
let finishedSink: ((record: LlmCallRecord) => void) | null = null;
export function setLlmCallFinishedSink(sink: ((record: LlmCallRecord) => void) | null): void { finishedSink = sink; }

/** Today's totals begin again for a day. */
function beginDailyTokenWindow(day: OperationalDay): void {
    dailyTokenWindow = day;
    dailyTokens.clear();
    dailyPurposeTokens.clear();
    dailyPurposeCalls.clear();
    dailyCellTokens.clear();
}

function ensureDailyTokenWindow(nowMs: number): void {
    const day = operationalDay(nowMs);
    // T330: the end too: the same beginning in another time zone is another day
    if (day.startedAt !== dailyTokenWindow.startedAt || day.endsAt !== dailyTokenWindow.endsAt) beginDailyTokenWindow(day);
}

function addDailyTokenUsage(
    current: { inputTokens: number; outputTokens: number },
    event: Extract<LlmCallTelemetryEvent, { type: "finished" }>,
): void {
    if (Number.isFinite(event.inputTokens)) current.inputTokens += Math.max(0, Math.trunc(event.inputTokens!));
    if (Number.isFinite(event.outputTokens)) current.outputTokens += Math.max(0, Math.trunc(event.outputTokens!));
}

function isKnownPurpose(purpose: string): purpose is LlmCallPurpose {
    return (LLM_CALL_PURPOSES as readonly string[]).includes(purpose);
}

function recordDailyTokens(record: LlmCallRecord, event: Extract<LlmCallTelemetryEvent, { type: "finished" }>): void {
    // Delayed terminal events must not rewind and erase the current operational day's totals.
    // A restarted monitor intentionally accounts only for telemetry it has received today.
    ensureDailyTokenWindow(Date.now());
    // v0.8.15.8: a call counts on the day it finished (when its tokens are known). Before, a call started before the
    // 04:00 boundary and finished after it was counted on neither day.
    if (event.completedAt < dailyTokenWindow.startedAt || event.completedAt >= dailyTokenWindow.endsAt) return;

    if (isKnownPurpose(record.purpose)) {
        const purposeCurrent = dailyPurposeTokens.get(record.purpose) ?? { inputTokens: 0, outputTokens: 0 };
        addDailyTokenUsage(purposeCurrent, event);
        dailyPurposeTokens.set(record.purpose, purposeCurrent);
    }
    dailyPurposeCalls.set(record.purpose, (dailyPurposeCalls.get(record.purpose) ?? 0) + 1); // v0.8.19.28

    if (!record.characterId) return;
    const characterCurrent = dailyTokens.get(record.characterId) ?? { inputTokens: 0, outputTokens: 0 };
    addDailyTokenUsage(characterCurrent, event);
    dailyTokens.set(record.characterId, characterCurrent);
    const cells = dailyCellTokens.get(record.characterId) ?? new Map<string, { inputTokens: number; outputTokens: number; calls: number }>();
    const key = `${record.purpose}\u0000${record.modelId}`;
    const cell = cells.get(key) ?? { inputTokens: 0, outputTokens: 0, calls: 0 };
    addDailyTokenUsage(cell, event);
    cell.calls += 1; // v0.8.19.15: also a call without tokens is shown in "Tokens today"
    cells.set(key, cell);
    dailyCellTokens.set(record.characterId, cells);
}

export function llmCallTelemetryDailyTokens(nowMs = Date.now()): LlmCallDailyTokenSnapshot {
    ensureDailyTokenWindow(nowMs);
    return {
        operationalDate: dailyTokenWindow.operationalDate,
        timeZone: chatTimeZone(),
        boundaryHour: DAY_BOUNDARY_HOUR,
        startedAt: dailyTokenWindow.startedAt,
        endsAt: dailyTokenWindow.endsAt,
        characters: Object.fromEntries(
            [...dailyTokens.entries()].map(([characterId, value]) => [characterId, { ...value }]),
        ),
        purposes: Object.fromEntries(
            LLM_CALL_PURPOSES.map((purpose) => [purpose, { ...(dailyPurposeTokens.get(purpose) ?? { inputTokens: 0, outputTokens: 0 }) }]),
        ) as Record<LlmCallPurpose, { inputTokens: number; outputTokens: number }>,
        cells: Object.fromEntries([...dailyCellTokens.entries()].map(([characterId, cells]) => [characterId,
            [...cells.entries()].map(([key, value]) => { const [purpose, modelId] = key.split("\u0000") as [string, string]; return { purpose, modelId, ...value }; })])),
        purposeCalls: Object.fromEntries(dailyPurposeCalls.entries()),
    };
}

function safeId(prefix: string): string {
    try { return randomUUID(); }
    catch { return `${prefix}-${Date.now()}-${++fallbackIdSequence}`; }
}

export function createLlmTelemetryRequestId(): string {
    return safeId("request");
}

function pushRecent(record: LlmCallRecord): void {
    if (recentLength < RECENT_CAPACITY) {
        recent[(recentStart + recentLength) % RECENT_CAPACITY] = record;
        recentLength++;
        return;
    }
    recent[recentStart] = record;
    recentStart = (recentStart + 1) % RECENT_CAPACITY;
}

/** v0.8.15.149 (ML148-02): as the heartbeats (external-telemetry.ts): 30 days, at most 1,000 Characters. */
const ACTIVITY_KEEP_MS = 30 * 24 * 60 * 60_000;
const MAX_ACTIVITY_CHARACTERS = 1_000;
function noteActivity(characterId: string | null, at: number): void {
    if (!characterId || !Number.isFinite(at)) return;
    if (at > (lastActivityAt.get(characterId) ?? -Infinity)) {
        lastActivityAt.delete(characterId); // the Map's order is the order of the last activity
        lastActivityAt.set(characterId, at);
        while (lastActivityAt.size > MAX_ACTIVITY_CHARACTERS) lastActivityAt.delete(lastActivityAt.keys().next().value!);
    }
}

function applyEvent(event: LlmCallTelemetryEvent): void {
    if (event.type === "started") {
        noteActivity(event.record.characterId, event.record.startedAt);
        if (active.size >= ACTIVE_CAPACITY) {
            const oldest = active.keys().next().value as string | undefined;
            if (oldest) { active.delete(oldest); startedPerf.delete(oldest); }
        }
        active.set(event.record.callId, { ...event.record });
        noteHistoryStart(event.record.callId, event.record); // T288
        return;
    }
    const current = active.get(event.callId);
    if (!current) return;
    active.delete(event.callId);
    noteActivity(current.characterId, event.completedAt);
    recordDailyTokens(current, event);
    noteHistoryEnd(event.callId, event); // T288
    const finished: LlmCallRecord = {
        ...current,
        completedAt: event.completedAt,
        duration: event.duration,
        status: event.status,
        inputTokens: event.inputTokens,
        outputTokens: event.outputTokens,
    };
    pushRecent(finished);
    try { finishedSink?.(finished); } catch { /* the log says why itself; the monitor goes on */ }
}

/**
 * v0.8.15.123 (the records survive a restart; Tokens today shows today's totals): at start, the calls logged before
 * (call-log.ts) give back today's totals (per Character and purpose) and each Character's last activity. They are not
 * logged again and not shown as recent calls.
 */
export function seedLlmCallTelemetry(rows: Iterable<LoggedCall>): void {
    const logged = [...rows];
    seedCallHistory(logged); // T288: the last hour's, for the graphs of Tokens today
    for (const row of logged) {
        noteActivity(row.characterId, row.completedAt);
        recordLoggedTokens(row);
    }
}
type LoggedCall = { characterId: string; purpose: string; model?: string; completedAt: number; inputTokens: number | null; outputTokens: number | null };
/** A call of the call log, counted in today's totals when it ended today. */
function recordLoggedTokens(row: LoggedCall): void {
    recordDailyTokens({ characterId: row.characterId, purpose: row.purpose, modelId: row.model ?? "" } as LlmCallRecord,
        { type: "finished", callId: "", completedAt: row.completedAt, duration: 0, status: "completed", inputTokens: row.inputTokens, outputTokens: row.outputTokens });
}
/**
 * T330: the time zone changed (the globe of the chat window), so "today" is another span of time: today's totals are counted
 * again from the calls logged (as at start; the graphs over time and the last activity do not depend on the day and stay).
 */
export function recountLlmCallDailyTokens(rows: Iterable<LoggedCall>): void {
    beginDailyTokenWindow(operationalDay(Date.now()));
    for (const row of rows) recordLoggedTokens(row);
}

function publish(event: LlmCallTelemetryEvent): void {
    try {
        if (!isMainThread && parentPort) {
            parentPort.postMessage({ llmTelemetry: event });
            return;
        }
        applyEvent(event);
    } catch {
        // Telemetry is best-effort and must never change an LLM route or result.
    }
}

export function beginLlmCallTelemetry(
    context: LlmCallTelemetryContext,
    provider: LlmCallProvider,
    modelId: string,
): string | null {
    try {
        const callId = safeId("call");
        const requestId = context.requestId?.trim() || createLlmTelemetryRequestId();
        const startedAt = Date.now();
        startedPerf.set(callId, performance.now());
        publish({
            type: "started",
            record: {
                characterId: context.characterId,
                purpose: context.purpose,
                provider,
                modelId,
                requestId,
                callId,
                startedAt,
                completedAt: null,
                duration: null,
                status: "active",
                inputTokens: null,
                outputTokens: null,
                fallbackIndex: Math.max(0, Math.trunc(context.fallbackIndex ?? 0)),
            },
        });
        return callId;
    } catch {
        return null;
    }
}

export function finishLlmCallTelemetry(
    callId: string | null,
    status: Exclude<LlmCallStatus, "active">,
    usage: { inputTokens: number | null; outputTokens: number | null },
): void {
    if (!callId) return;
    try {
        const started = startedPerf.get(callId);
        startedPerf.delete(callId);
        publish({
            type: "finished",
            callId,
            completedAt: Date.now(),
            duration: started === undefined ? 0 : Math.max(0, performance.now() - started),
            status,
            inputTokens: Number.isFinite(usage.inputTokens) ? Math.max(0, Math.trunc(usage.inputTokens!)) : null,
            outputTokens: Number.isFinite(usage.outputTokens) ? Math.max(0, Math.trunc(usage.outputTokens!)) : null,
        });
    } catch {
        // Best-effort only.
    }
}

/** Parent-side entrypoint for Semantic Knowledge worker telemetry. */
export function ingestLlmCallTelemetryEvent(event: LlmCallTelemetryEvent): void {
    try { applyEvent(event); } catch { /* Best-effort only. */ }
}

export function llmCallTelemetrySnapshot(recentLimit = RECENT_CAPACITY): LlmCallTelemetrySnapshot {
    const limit = Math.max(0, Math.min(RECENT_CAPACITY, Math.trunc(recentLimit)));
    const recentRecords: LlmCallRecord[] = [];
    const first = Math.max(0, recentLength - limit);
    for (let index = first; index < recentLength; index++) {
        const item = recent[(recentStart + index) % RECENT_CAPACITY];
        if (item) recentRecords.push({ ...item });
    }
    return {
        generatedAt: Date.now(),
        capacity: { active: ACTIVE_CAPACITY, recent: RECENT_CAPACITY },
        active: [...active.values()].map((item) => ({ ...item })).sort((a, b) => a.startedAt - b.startedAt),
        recent: recentRecords,
    };
}

/** v0.8.11.3: epoch ms of each Character's most recent LLM call start or finish seen by this monitor. */
export function llmCallTelemetryLastActivity(now = Date.now()): Record<string, number> {
    for (const [characterId, at] of lastActivityAt) if (now - at > ACTIVITY_KEEP_MS) lastActivityAt.delete(characterId);
    return Object.fromEntries(lastActivityAt);
}
