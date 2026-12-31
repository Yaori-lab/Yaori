import type { LlmActivityConnectionConfig, ServicePortsConfig } from "./config.ts";
import { subscribeLlmCallProgress, subscribeLlmCallTelemetry, type LlmCallProgress, type LlmCallRecord, type LlmCallTelemetryEvent, type LlmCallPurpose } from "./llm-call-telemetry.ts";
import { LlmCallLedger, type LedgerCall } from "./llm-call-ledger.ts"; // v0.8.19.159
import type { ReplyTiming } from "./reply-timing.ts";

const REQUEST_TIMEOUT_MS = 1_500;

export type LlmActivityTransportConfig = {
    host: string;
    port: number;
    heartbeatIntervalMs: number;
    requestTimeoutMs: number;
};

type HeartbeatSource = {
    characterIds: () => readonly string[];
    /** Read-only display name for a Character ID (informational; LLM Activity falls back to the ID). */
    characterName?: (characterId: string) => string | null | undefined;
    characterPort: number | null;
    characterVersion: string;
};

type ActiveExternalCall = {
    record: LlmCallRecord;
    characterIds: string[];
    /** T288: the sending of its start (an estimate is sent after it: AI Model Activity takes one of a call it knows only). */
    started?: Promise<void>;
};

type FetchLike = typeof fetch;

/** Builds the transport destination from config/settings.json (already validated strictly by config.ts). */
export function llmActivityTransportConfig(
    ports: Pick<ServicePortsConfig, "llmActivity">,
    llmActivity: Pick<LlmActivityConnectionConfig, "host" | "heartbeatIntervalMs">,
): LlmActivityTransportConfig {
    return {
        host: llmActivity.host,
        port: ports.llmActivity,
        heartbeatIntervalMs: llmActivity.heartbeatIntervalMs,
        requestTimeoutMs: REQUEST_TIMEOUT_MS,
    };
}

function externalPurpose(purpose: LlmCallPurpose): string {
    if (purpose === "long_memory_query_embedding") return "long_memory_recall_query_embedding";
    if (purpose === "semantic_recall_query_embedding") return "semantic_knowledge_recall_query_embedding";
    return purpose;
}

function characterIdsFor(record: LlmCallRecord): string[] {
    const candidates = [record.characterId, ...(record.characterIds ?? [])];
    return [...new Set(candidates
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter(Boolean))];
}

/**
 * T288: what is sent of a running call's estimate. T290: with its input's shares by where the prompt's parts come from (kind, tokens,
 * minutes, relevance: nothing of their texts) and Other, and a Web search's estimate (null: only that it searched). Field by field:
 * nothing else of the progress is sent.
 */
function progressBody(progress: LlmCallProgress): Record<string, unknown> {
    const at = new Date(progress.at).toISOString();
    if (progress.kind === "search") return { kind: "search", estimatedTokens: progress.estimatedTokens, at };
    const shares = progress.sources ? {
        sources: progress.sources.map(({ kind, estimatedTokens, minutes, relevance }) => ({ kind, estimatedTokens, ...(minutes !== undefined ? { minutes } : {}), ...(relevance !== undefined ? { relevance } : {}) })),
        otherTokens: progress.otherTokens ?? 0,
    } : {};
    return { kind: progress.kind, estimatedTokens: progress.estimatedTokens, at, ...shares };
}

function startedPayload(record: LlmCallRecord, characterId: string): Record<string, unknown> {
    return {
        eventType: "started",
        characterId,
        purpose: externalPurpose(record.purpose),
        provider: record.provider,
        modelId: record.modelId,
        // External I/F requestId identifies one concrete provider/embedding attempt.
        // Internal requestId intentionally groups fallback attempts, so callId is the safe external identity.
        requestId: record.callId,
        startedAt: new Date(record.startedAt).toISOString(),
        completedAt: null,
        duration: null,
        status: "in_progress",
        inputTokens: null,
        outputTokens: null,
        fallbackIndex: record.fallbackIndex,
    };
}

function terminalPayload(
    record: LlmCallRecord,
    characterId: string,
    event: Extract<LlmCallTelemetryEvent, { type: "finished" }>,
): Record<string, unknown> {
    const completed = event.status === "completed";
    return {
        eventType: completed ? "completed" : "failed",
        characterId,
        purpose: externalPurpose(record.purpose),
        provider: record.provider,
        modelId: record.modelId,
        requestId: record.callId,
        startedAt: new Date(record.startedAt).toISOString(),
        completedAt: new Date(event.completedAt).toISOString(),
        duration: Math.max(0, event.duration),
        status: completed ? "completed" : "failed",
        inputTokens: event.inputTokens,
        outputTokens: event.outputTokens,
        // T342: of the input, what the AI service read back and what it kept (null: it told none)
        reusedInputTokens: event.reusedInputTokens ?? null,
        cacheWriteTokens: event.cacheWriteTokens ?? null,
        fallbackIndex: record.fallbackIndex,
    };
}

export class LlmActivityTransport {
    readonly destination: string;
    private readonly fetchImpl: FetchLike;
    private readonly config: LlmActivityTransportConfig;
    private readonly active = new Map<string, ActiveExternalCall>();
    private readonly pending = new Set<Promise<void>>();
    private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    private heartbeatSource: HeartbeatSource | null = null;
    private deliveryAvailable: boolean | null = null;
    /** v0.8.19.159: where every finished call is kept, sent or not (llm-call-ledger.ts); its key goes with the heartbeat. */
    private ledger: Pick<LlmCallLedger, "append" | "key"> | null = null;

    constructor(config: LlmActivityTransportConfig, fetchImpl: FetchLike = fetch) {
        this.config = config;
        this.fetchImpl = fetchImpl;
        this.destination = `http://${config.host}:${config.port}`;
    }

    private noteDeliveryFailure(error: unknown): void {
        if (this.deliveryAvailable === false) return;
        this.deliveryAvailable = false;
        console.warn(`[LLMActivity] delivery unavailable; Character processing continues: ${error instanceof Error ? error.message : String(error)}`);
    }

    private noteDeliverySuccess(): void {
        if (this.deliveryAvailable === false) console.log("[LLMActivity] delivery recovered.");
        this.deliveryAvailable = true;
    }

    private enqueue(pathname: string, body: Record<string, unknown>, after?: Promise<void>): Promise<void> {
        let task!: Promise<void>;
        task = (after ? after.then(() => this.post(pathname, body)) : this.post(pathname, body)).finally(() => this.pending.delete(task));
        this.pending.add(task);
        return task;
    }

    private async post(pathname: string, body: Record<string, unknown>): Promise<void> {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.config.requestTimeoutMs);
        timer.unref?.();
        try {
            const response = await this.fetchImpl(`${this.destination}${pathname}`, {
                method: "POST",
                headers: { "content-type": "application/json; charset=utf-8" },
                body: JSON.stringify(body),
                signal: controller.signal,
            });
            if (response.status !== 202) throw new Error(`HTTP ${response.status} ${pathname}`);
            this.noteDeliverySuccess();
        } catch (error) {
            this.noteDeliveryFailure(error);
        } finally {
            clearTimeout(timer);
        }
    }

    /** v0.8.19.159 (AI Model Activity reads a Character's calls through an API): keep every finished call in `ledger`. */
    keepCallsIn(ledger: Pick<LlmCallLedger, "append" | "key">): void {
        this.ledger = ledger;
    }

    private finished(payload: Record<string, unknown>): void {
        this.ledger?.append(payload as LedgerCall);
        this.enqueue("/api/telemetry", payload);
    }

    /** v0.8.19.159: the key AI Model Activity reads the kept calls with (none when they are not kept). */
    private callsKey(): { callsKey?: string } {
        return this.ledger ? { callsKey: this.ledger.key } : {};
    }

    handleTelemetryEvent(event: LlmCallTelemetryEvent): void {
        try {
            if (event.type === "started") {
                const characterIds = characterIdsFor(event.record);
                if (characterIds.length === 0) return;
                const started = Promise.all(characterIds.map((characterId) => this.enqueue("/api/telemetry", startedPayload(event.record, characterId)))).then(() => undefined);
                this.active.set(event.record.callId, { record: { ...event.record }, characterIds, started });
                return;
            }
            const current = this.active.get(event.callId);
            if (!current) return;
            this.active.delete(event.callId);
            for (const characterId of current.characterIds) {
                this.finished(terminalPayload(current.record, characterId, event));
            }
        } catch (error) {
            // External observability must never alter the LLM/Embedding result.
            this.noteDeliveryFailure(error);
        }
    }

    /**
     * T288: a running call's estimate (call-progress.ts), for AI Model Activity's graph of the last minute only (POST /api/call-progress).
     * Not kept in the ledger; not sent while AI Model Activity is known not to answer (the next start, end or heartbeat finds it again).
     */
    handleProgress(progress: LlmCallProgress): void {
        try {
            const current = this.active.get(progress.callId);
            if (!current || !this.hears(progress.callId)) return;
            for (const characterId of current.characterIds) {
                this.enqueue("/api/call-progress", { characterId, requestId: progress.callId, ...progressBody(progress) }, current.started);
            }
        } catch (error) {
            this.noteDeliveryFailure(error);
        }
    }

    /** T290 (R16): whether a progress of the call `callId` would be sent now (a call it sends, while AI Model Activity is not known not to answer). */
    hears(callId: string): boolean {
        return this.active.has(callId) && this.deliveryAvailable !== false;
    }

    /** T122: one wake's timing, shown by AI Model Activity (it is also in the chat's process log). */
    sendReplyTiming(timing: ReplyTiming): void {
        this.enqueue("/api/reply-timing", { ...timing });
    }

    private heartbeat(): void {
        const source = this.heartbeatSource;
        if (!source) return;
        const ids = [...new Set(source.characterIds().map((value) => value.trim()).filter(Boolean))];
        const sentAt = new Date().toISOString();
        for (const characterId of ids) {
            let characterName: string | null = null;
            try {
                const name = source.characterName?.(characterId);
                characterName = typeof name === "string" && name.trim() ? name.trim().slice(0, 200) : null;
            } catch {
                characterName = null;
            }
            this.enqueue("/api/heartbeat", {
                characterId,
                characterName,
                characterPort: source.characterPort,
                characterVersion: source.characterVersion,
                sentAt,
                ...this.callsKey(),
            });
        }
    }

    startHeartbeat(source: HeartbeatSource): void {
        this.stopHeartbeat();
        this.heartbeatSource = source;
        this.heartbeat();
        this.heartbeatTimer = setInterval(() => this.heartbeat(), this.config.heartbeatIntervalMs);
        this.heartbeatTimer.unref?.();
    }

    stopHeartbeat(): void {
        if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
        this.heartbeatSource = null;
    }

    async flush(maxWaitMs = this.config.requestTimeoutMs + 100): Promise<void> {
        if (this.pending.size === 0) return;
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            await Promise.race([
                Promise.allSettled([...this.pending]),
                new Promise<void>((resolve) => { timer = setTimeout(resolve, Math.max(0, maxWaitMs)); timer.unref?.(); }),
            ]);
        } finally {
            if (timer) clearTimeout(timer);
        }
    }
}

/**
 * T175: how a process of this Character sends its calls to AI Model Activity: every call it makes (llm-call-telemetry.ts) goes to
 * the transport, and every finished one is kept (llm-call-ledger.ts). The Character's start (server.ts) and the memory settling
 * Heaven's Door starts while the Character is a book (memory-settle-entry.ts) both use it: the settling's Embedding calls were
 * heard by nothing, and AI Model Activity stayed still while its progress counted up.
 */
export function sendCallsToLlmActivity(config: LlmActivityTransportConfig): { transport: LlmActivityTransport; ledger: LlmCallLedger; unsubscribe: () => void } {
    const ledger = new LlmCallLedger();
    ledger.prune();
    const sending = sendCalls(config);
    sending.transport.keepCallsIn(ledger);
    return { ...sending, ledger };
}
/**
 * T188 (audit 0.8.23.52 MA-01): the calls of this process sent to AI Model Activity, not kept: the translation of the screen's
 * words (ui-translation-entry.ts) runs in IC-Source's folder for Akane Chat, which keeps no calls (as its picture's calls,
 * image-chat-activity.ts). sendCallsToLlmActivity adds the keeping.
 */
export function sendCalls(config: LlmActivityTransportConfig): { transport: LlmActivityTransport; unsubscribe: () => void } {
    const transport = new LlmActivityTransport(config);
    const unsubscribeCalls = subscribeLlmCallTelemetry((event) => transport.handleTelemetryEvent(event));
    const unsubscribeProgress = subscribeLlmCallProgress((progress) => transport.handleProgress(progress), (callId) => transport.hears(callId)); // T288
    return { transport, unsubscribe: () => { unsubscribeCalls(); unsubscribeProgress(); } };
}
/**
 * T175 / T188: a process that is not a running Character (the memory settling, the translation of the screen's words) sends the
 * heartbeat of the one whose calls they are while it runs (AI Model Activity does not show the calls of one whose heartbeat
 * stopped), with no port (no server reads its kept calls). The answer ends it: the heartbeat stopped, the calls no longer heard,
 * and what is left sent (at most a second).
 */
export function sendingWithHeartbeat(sending: { transport: LlmActivityTransport; unsubscribe: () => void }, who: { id: string; name: string; version: string }): () => Promise<void> {
    sending.transport.startHeartbeat({ characterIds: () => [who.id], characterName: () => who.name, characterPort: null, characterVersion: who.version });
    return async () => {
        sending.transport.stopHeartbeat();
        sending.unsubscribe();
        await sending.transport.flush(1_000);
    };
}
