import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { isMainThread, parentPort } from "node:worker_threads";
import type { SourceShare } from "./prompt-sources.ts"; // T290
import type { ApiKeyProvider } from "./model.ts";
import { noteCallFinished, noteCallStarted } from "./reply-timing.ts";
import { DAY_MS } from "./days.ts";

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
    // T188 (audit 0.8.23.52 MA-01): the screen's words translated into a UI language added by the user (ui-translation-entry.ts), as Akane Chat's.
    "ui_translation",
    // T188 (MA-02): the one text sent by [Check connection] of an Embedding model in the character editor (embedding-check.ts).
    "embedding_check",
] as const;

export type LlmCallPurpose = typeof LLM_CALL_PURPOSES[number];

/**
 * v0.8.15.160 (a priority of high, medium or low / medium unless said, high for the speech's calls only): how urgent a call is. "high": the
 * reply itself (Speech Intent and the speech); every other call is "medium" (not said). "low" is what a balancer gives a
 * request that asks for it (service_tier "flex"); the Characters do not ask for it. A server answering one request at a
 * time takes them in this order (serial-server-gate.ts); a balancer in front of several is told "high" as OpenAI's own
 * service_tier "priority" (model.ts LocalModel).
 */
export type LlmCallPriority = "high" | "medium" | "low";
const HIGH_PURPOSES = new Set<string>(["speech", "speech_intent", "deliberate_recall", "deliberate_look", "deliberate_open", "deliberation_voice"]); // v0.8.19.115: deliberation_voice // v0.8.19.109: deliberate_open // v0.8.19.61: deliberate_look // v0.8.19.7: part of the reply
export function llmCallPriority(purpose: LlmCallPurpose | undefined): LlmCallPriority {
    return purpose && HIGH_PURPOSES.has(purpose) ? "high" : "medium";
}
export type LlmCallStatus = "active" | "completed" | "failed" | "aborted" | "timeout" | "policy_blocked";
export type LlmCallProvider = ApiKeyProvider | "openai-compatible" | "sparse"; // v0.8.15.143: a sparse model's server

export type LlmCallTelemetryContext = {
    characterId: string | null;
    /** Optional fan-out attribution for one shared API call, used only by external telemetry transport. */
    characterIds?: readonly string[];
    purpose: LlmCallPurpose;
    requestId?: string;
    fallbackIndex?: number;
};

export type LlmCallRecord = {
    characterId: string | null;
    characterIds?: string[];
    purpose: LlmCallPurpose;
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
    timeZone: "Asia/Tokyo";
    boundaryHour: 4;
    startedAt: number;
    endsAt: number;
    characters: Record<string, { inputTokens: number; outputTokens: number }>;
    purposes: Record<LlmCallPurpose, { inputTokens: number; outputTokens: number }>;
};

const ACTIVE_CAPACITY = 1024;
const RECENT_CAPACITY = 5000;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAILY_TOKEN_BOUNDARY_MS = 4 * 60 * 60 * 1000;
let fallbackIdSequence = 0;
const active = new Map<string, LlmCallRecord>();
const startedPerf = new Map<string, number>();
const recent: Array<LlmCallRecord | undefined> = new Array(RECENT_CAPACITY);
let recentStart = 0;
let recentLength = 0;
let dailyTokenWindowStart = operationalDayStart(Date.now());
const dailyTokens = new Map<string, { inputTokens: number; outputTokens: number }>();
const dailyPurposeTokens = new Map<LlmCallPurpose, { inputTokens: number; outputTokens: number }>();
const telemetryListeners = new Set<(event: LlmCallTelemetryEvent) => void>();

export function subscribeLlmCallTelemetry(listener: (event: LlmCallTelemetryEvent) => void): () => void {
    telemetryListeners.add(listener);
    return () => telemetryListeners.delete(listener);
}

function notifyTelemetryListeners(event: LlmCallTelemetryEvent): void {
    for (const listener of telemetryListeners) {
        try { listener(event); } catch { /* External observers are best-effort only. */ }
    }
}

export function llmTelemetryOperationalDayWindow(nowMs = Date.now()): {
    operationalDate: string;
    startedAt: number;
    endsAt: number;
} {
    const startedAt = operationalDayStart(nowMs);
    return {
        operationalDate: new Date(startedAt + JST_OFFSET_MS).toISOString().slice(0, 10),
        startedAt,
        endsAt: startedAt + DAY_MS,
    };
}

function operationalDayStart(timestampMs: number): number {
    const shifted = timestampMs + JST_OFFSET_MS - DAILY_TOKEN_BOUNDARY_MS;
    return Math.floor(shifted / DAY_MS) * DAY_MS - JST_OFFSET_MS + DAILY_TOKEN_BOUNDARY_MS;
}

function ensureDailyTokenWindow(nowMs: number): void {
    const windowStart = operationalDayStart(nowMs);
    if (windowStart === dailyTokenWindowStart) return;
    dailyTokenWindowStart = windowStart;
    dailyTokens.clear();
    dailyPurposeTokens.clear();
}

function addDailyTokenUsage(
    current: { inputTokens: number; outputTokens: number },
    event: Extract<LlmCallTelemetryEvent, { type: "finished" }>,
): void {
    if (Number.isFinite(event.inputTokens)) current.inputTokens += Math.max(0, Math.trunc(event.inputTokens!));
    if (Number.isFinite(event.outputTokens)) current.outputTokens += Math.max(0, Math.trunc(event.outputTokens!));
}

function recordDailyTokens(record: LlmCallRecord, event: Extract<LlmCallTelemetryEvent, { type: "finished" }>): void {
    ensureDailyTokenWindow(event.completedAt);
    if (operationalDayStart(record.startedAt) !== dailyTokenWindowStart) return;

    const purposeCurrent = dailyPurposeTokens.get(record.purpose) ?? { inputTokens: 0, outputTokens: 0 };
    addDailyTokenUsage(purposeCurrent, event);
    dailyPurposeTokens.set(record.purpose, purposeCurrent);

    if (!record.characterId) return;
    const characterCurrent = dailyTokens.get(record.characterId) ?? { inputTokens: 0, outputTokens: 0 };
    addDailyTokenUsage(characterCurrent, event);
    dailyTokens.set(record.characterId, characterCurrent);
}

export function llmCallTelemetryDailyTokens(nowMs = Date.now()): LlmCallDailyTokenSnapshot {
    ensureDailyTokenWindow(nowMs);
    const window = llmTelemetryOperationalDayWindow(nowMs);
    return {
        operationalDate: window.operationalDate,
        timeZone: "Asia/Tokyo",
        boundaryHour: 4,
        startedAt: window.startedAt,
        endsAt: window.endsAt,
        characters: Object.fromEntries(
            [...dailyTokens.entries()].map(([characterId, value]) => [characterId, { ...value }]),
        ),
        purposes: Object.fromEntries(
            LLM_CALL_PURPOSES.map((purpose) => [purpose, { ...(dailyPurposeTokens.get(purpose) ?? { inputTokens: 0, outputTokens: 0 }) }]),
        ) as Record<LlmCallPurpose, { inputTokens: number; outputTokens: number }>,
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

function applyEvent(event: LlmCallTelemetryEvent): void {
    try {
        if (event.type === "started") {
            if (active.size >= ACTIVE_CAPACITY) {
                const oldest = active.keys().next().value as string | undefined;
                if (oldest) { active.delete(oldest); startedPerf.delete(oldest); }
            }
            active.set(event.record.callId, { ...event.record });
            return;
        }
        const current = active.get(event.callId);
        if (!current) return;
        active.delete(event.callId);
        recordDailyTokens(current, event);
        pushRecent({
            ...current,
            completedAt: event.completedAt,
            duration: event.duration,
            status: event.status,
            inputTokens: event.inputTokens,
            outputTokens: event.outputTokens,
        });
    } finally {
        notifyTelemetryListeners(event);
    }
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
        noteCallStarted(callId, context.purpose, modelId); // T122: the wake's timing (reply-timing.ts)
        publish({
            type: "started",
            record: {
                characterId: context.characterId,
                ...(context.characterIds?.length ? { characterIds: [...new Set(context.characterIds.map((value) => value.trim()).filter(Boolean))] } : {}),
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

/** A count of tokens a provider reported, as a whole number from 0 (null: none reported). model.ts reports the counts with it too. */
export function tokenCountOrNull(value: number | null | undefined): number | null {
    return Number.isFinite(value) ? Math.max(0, Math.trunc(value!)) : null;
}

export function finishLlmCallTelemetry(
    callId: string | null,
    status: Exclude<LlmCallStatus, "active">,
    usage: { inputTokens: number | null; outputTokens: number | null; reusedInputTokens?: number | null },
): void {
    if (!callId) return;
    try {
        const started = startedPerf.get(callId);
        startedPerf.delete(callId);
        const event = {
            type: "finished" as const,
            callId,
            completedAt: Date.now(),
            duration: started === undefined ? 0 : Math.max(0, performance.now() - started),
            status,
            inputTokens: tokenCountOrNull(usage.inputTokens),
            outputTokens: tokenCountOrNull(usage.outputTokens),
        };
        // T73: of the input, what the server did not read again, for the wake's timing only (reply-timing.ts)
        const reusedInputTokens = tokenCountOrNull(usage.reusedInputTokens);
        noteCallFinished(callId, { durationMs: event.duration, status, inputTokens: event.inputTokens, outputTokens: event.outputTokens, reusedInputTokens });
        publish(event);
    } catch {
        // Best-effort only.
    }
}

/**
 * T288 (AI Model Activity draws a call while it runs): an estimate of a running call, for AI Model Activity's graph of the last minute
 * only: its input at the start ("input"), or the output received since the last one ("output"), in the model's tokens as estimated
 * (model-router.ts callProgress). Apart from the call's events: nothing that keeps or counts the calls (the ledger, the reply's timing,
 * today's totals) hears it. Heard in the main thread only (a worker's calls do not stream).
 */
export type LlmCallProgress = { callId: string; kind: "input" | "output"; estimatedTokens: number; at: number; sources?: SourceShare[]; otherTokens?: number }
    // T290: a Web search's results came in (estimatedTokens null: a provider's own search, only that it searched)
    | { callId: string; kind: "search"; estimatedTokens: number | null; at: number };
// T290 (R16): each listener with whether it hears a call's progress now (AI Model Activity's transport: not while it is known not to answer)
const progressListeners = new Map<(progress: LlmCallProgress) => void, (callId: string) => boolean>();
export function subscribeLlmCallProgress(listener: (progress: LlmCallProgress) => void, hears: (callId: string) => boolean = () => true): () => void {
    progressListeners.set(listener, hears);
    return () => progressListeners.delete(listener);
}
/**
 * T290 (R16): whether a progress of the running call `callId` is heard by something now; what is told only for it (the input's parts by
 * where they come from) is not made when nothing hears it. Never throws.
 */
export function llmCallProgressHeard(callId: string): boolean {
    if (!isMainThread || !active.has(callId)) return false;
    for (const hears of progressListeners.values()) {
        try { if (hears(callId)) return true; } catch { /* best-effort only */ }
    }
    return false;
}
/** Never throws: a call's result never depends on it. */
export function tellLlmCallProgress(progress: LlmCallProgress): void {
    if (!isMainThread || !active.has(progress.callId)) return;
    for (const listener of progressListeners.keys()) {
        try { listener(progress); } catch { /* best-effort only */ }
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
