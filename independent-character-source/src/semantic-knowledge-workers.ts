import type { ResearchActivityView } from "./cognition-diagnostics.ts";
import type { AutonomousResearchResult } from "./semantic-knowledge-autonomous-research.ts";
import type { ResearchInterestProposal, ResearchInterestApplication } from "./research-interest-state.ts";
import { Worker, SHARE_ENV } from "node:worker_threads";
import { configurationSnapshot } from "./config.ts";
import { modelCallsStopping } from "./model-calls-stop.ts"; // T297
import type { SemanticKnowledgeCharacter, SemanticKnowledgeFoundationStatus } from "./semantic-knowledge-db.ts";
import type { SemanticKnowledgeRecall, SemanticKnowledgeRecallResult } from "./semantic-knowledge-recall.ts";
import type { SemanticHttpRequest, SemanticHttpResponse } from "./semantic-knowledge-http.ts";
import type { ScheduledResearchControl } from "./research-operating-window.ts";
import { ingestLlmCallTelemetryEvent, type LlmCallTelemetryEvent } from "./llm-call-telemetry.ts";
import { releaseThreadTurns } from "./serial-server-gate.ts";

export type SemanticRecallInput = Parameters<SemanticKnowledgeRecall["search"]>[0];
export interface AsyncSemanticRecall {
    search(input: SemanticRecallInput): Promise<SemanticKnowledgeRecallResult>;
}

type Pending = { resolve(value: unknown): void; reject(error: Error): void; cleanup(): void; started?(): void };
type EmbeddingMaintenanceResult = {
    characterId: string;
    enabled: boolean;
    paused: boolean;
    embedded: number;
    batches: number;
    usageTokens: number;
    provider: string;
    model: string;
    remaining: number;
};
type WorkerReply = { id?: number; started?: boolean; value?: unknown; error?: {
    message: string; name: string; stack?: string; operation?: string; code?: string; errcode?: number; errstr?: string; unchanged?: boolean };
    log?: { level: "log" | "info" | "warn" | "error" | "debug"; text: string };
    llmTelemetry?: LlmCallTelemetryEvent };

class SemanticWorkerChannel {
    private worker: Worker | null = null;
    private sequence = 0;
    private accepting = true;
    private readonly pending = new Map<number, Pending>();
    private readonly idleWaiters = new Set<() => void>();
    private readonly kind: "read" | "write";
    private readonly rootDir?: string;
    constructor(kind: "read" | "write", rootDir?: string) {
        this.kind = kind; this.rootDir = rootDir;
        // T297: the worker's own model calls (its Embeddings too) are given up when this program stops
        modelCallsStopping().addEventListener("abort", this.tellStop, { once: true });
    }
    private readonly tellStop = (): void => { this.worker?.postMessage({ stopModelCalls: true }); };

    private ensureWorker(): Worker {
        if (this.worker) return this.worker;
        // Do not inherit the main-thread console-file preloader or test-runner arguments.
        const execArgv = process.execArgv.filter((arg) =>
            ["--experimental-strip-types", "--experimental-sqlite", "--no-warnings", "--disable-warning=ExperimentalWarning"].includes(arg));
        if (!execArgv.includes("--no-warnings")) execArgv.push("--no-warnings");
        const workerModule = import.meta.url.endsWith(".ts") ? "./semantic-knowledge-worker.ts" : "./semantic-knowledge-worker.js";
        const worker = new Worker(new URL(workerModule, import.meta.url), {
            execArgv, env: SHARE_ENV,
            workerData: { yaoriSemanticWorker: true, kind: this.kind, rootDir: this.rootDir,
                configuration: configurationSnapshot() },
        });
        this.worker = worker;
        if (modelCallsStopping().aborted) worker.postMessage({ stopModelCalls: true }); // T297: begun after the stop
        // v0.8.15.161 (SA160-02 / ML160-01 / E160-01): the turns on a local LLM's server this worker holds are given back
        // when it ends (its thread id is -1 by then).
        const threadId = worker.threadId;
        worker.on("message", (reply: WorkerReply) => {
            if (reply.llmTelemetry) { ingestLlmCallTelemetryEvent(reply.llmTelemetry); return; }
            if (reply.log) { console[reply.log.level](`[SemanticWorker/${this.kind}] ${reply.log.text}`); return; }
            const item = reply.id == null ? undefined : this.pending.get(reply.id);
            if (!item) return;
            if (reply.started) { item.started?.(); return; }
            this.pending.delete(reply.id!); item.cleanup();
            if (reply.error) {
                item.reject(Object.assign(new Error(reply.error.message), reply.error));
            } else item.resolve(reply.value);
            this.notifyIdle();
        });
        const fail = (error: Error): void => {
            if (this.worker !== worker) return;
            this.worker = null;
            for (const item of this.pending.values()) { item.cleanup(); item.reject(error); }
            this.pending.clear(); this.notifyIdle();
            // Writes are never replayed automatically: an interrupted operation may have committed.
        };
        worker.on("error", fail);
        worker.on("exit", (code) => { releaseThreadTurns(threadId); fail(new Error(`Semantic ${this.kind} worker exited (${code}); pending operations were not replayed.`)); });
        return worker;
    }

    request<T>(operation: string, input: unknown, signal?: AbortSignal, started?: () => void): Promise<T> {
        if (!this.accepting) return Promise.reject(new Error("Semantic Knowledge is shutting down."));
        if (signal?.aborted) return Promise.reject(Object.assign(new Error("Semantic operation aborted."), { name: "AbortError" }));
        if (this.pending.size >= 256) return Promise.reject(new Error("Semantic worker queue is full (256)."));
        return new Promise<T>((resolve, reject) => {
            let worker: Worker;
            try { worker = this.ensureWorker(); } catch (error) { reject(error); return; }
            const id = ++this.sequence;
            const abort = (): void => { worker.postMessage({ abort: id }); };
            const cleanup = (): void => { signal?.removeEventListener("abort", abort); };
            this.pending.set(id, { resolve: (value) => resolve(value as T), reject, cleanup, started });
            try {
                // Refresh configuration only at an operation boundary; never migrate it in a worker.
                worker.postMessage({ id, operation, input,
                    configuration: configurationSnapshot() });
                signal?.addEventListener("abort", abort, { once: true });
                if (signal?.aborted) abort();
            } catch (error) {
                this.pending.delete(id); cleanup(); reject(error); this.notifyIdle();
            }
        });
    }
    beginShutdown(): void { this.accepting = false; this.worker?.postMessage({ stopRetries: true }); this.notifyIdle(); }
    waitForIdle(): Promise<void> {
        return this.pending.size === 0 ? Promise.resolve() : new Promise((resolve) => this.idleWaiters.add(resolve));
    }
    private notifyIdle(): void {
        if (this.pending.size) return;
        for (const resolve of this.idleWaiters) resolve();
        this.idleWaiters.clear();
    }
    async close(): Promise<void> {
        this.beginShutdown(); await this.waitForIdle();
        modelCallsStopping().removeEventListener("abort", this.tellStop);
        const worker = this.worker; this.worker = null;
        if (worker) await worker.terminate();
    }
}

/** v0.8.23.4.2 (from applyInterestResults, R24): the research interest a topic's result evaluated for the Character asked about, of that run; else null. */
function evaluatedProposal(result: AutonomousResearchResult, requestedId: string | undefined): ResearchInterestProposal | null {
    const feedback = result.interestFeedback;
    const p = feedback?.proposal;
    return feedback?.status === "evaluated" && p && p.characterId === requestedId && p.runId === result.run?.id ? p : null;
}

/** Independent reader and serialized writer: a long research run cannot occupy the Recall queue. */
export class SemanticKnowledgeWorkers implements AsyncSemanticRecall {
    private readonly reader: SemanticWorkerChannel;
    private readonly writer: SemanticWorkerChannel;
    private interestListener: ((proposal: ResearchInterestProposal) => Promise<ResearchInterestApplication>) | null = null;
    private changeListener: ((characterId: string) => void) | null = null;
    private saveRetryTimer: ReturnType<typeof setInterval> | null = null;
    private saveRetryBusy = false;
    private embeddingTimer: ReturnType<typeof setTimeout> | null = null;
    private embeddingBusy = false;
    private readonly embeddingQueue = new Set<string>();
    private readonly embeddingRetryAfter = new Map<string, number>();
    private stopping = false;
    private readonly researchActivity = new Map<symbol, ResearchActivityView & { characterId: string; control?: ScheduledResearchControl }>();
    /** Current host-side RPC state. Reading this never starts a worker or queries the DB. */
    researchStatus(characterId: string): ResearchActivityView | null {
        const entries = [...this.researchActivity.values()].filter((entry) => entry.characterId === characterId);
        const item = entries.find((entry) => entry.state !== "queued") ?? entries[0];
        return item ? { mode: item.mode, state: item.state,
            ...(item.control ? { pauseRequested: Atomics.load(new Int32Array(item.control.stopFlag), 0) !== 0 } : {}) } : null;
    }
    private observeResearch(request: SemanticHttpRequest, mode: ResearchActivityView["mode"], control?: ScheduledResearchControl) {
        const id = (request.body as { characterId?: unknown } | null)?.characterId;
        if (request.method !== "POST" || request.url !== "/api/semantic-knowledge/autonomous-research"
            || typeof id !== "string" || !id.trim()) return null;
        const token = Symbol(id);
        const item: ResearchActivityView & { characterId: string; control?: ScheduledResearchControl } = { characterId: id.trim(), mode, state: "queued", control };
        this.researchActivity.set(token, item);
        return { started: () => { item.state = "running"; }, finishing: () => { item.state = "finishing"; },
            close: () => { this.researchActivity.delete(token); } };
    }
    constructor(options: { rootDir?: string } = {}) {
        this.reader = new SemanticWorkerChannel("read", options.rootDir);
        this.writer = new SemanticWorkerChannel("write", options.rootDir);
    }
    private scheduleEmbeddingPump(delayMs = 0): void {
        if (this.stopping || this.embeddingBusy || this.embeddingTimer || this.embeddingQueue.size === 0) return;
        this.embeddingTimer = setTimeout(() => {
            this.embeddingTimer = null;
            void this.pumpEmbeddings();
        }, Math.max(0, delayMs));
        this.embeddingTimer.unref?.();
    }
    /** v0.8.15.18: whether a Character's knowledge is indexed (Research results ON); set by the server. Turned back on, initialize() queues it. */
    private embeddingAllowed: (characterId: string) => boolean = () => true;
    allowEmbedding(allowed: (characterId: string) => boolean): void { this.embeddingAllowed = allowed; }
    private queueEmbedding(characterId: string, delayMs = 0): void {
        const id = characterId.trim();
        if (!id || this.stopping || !this.embeddingAllowed(id)) return;
        this.embeddingQueue.add(id);
        this.scheduleEmbeddingPump(delayMs);
    }
    private async pumpEmbeddings(): Promise<void> {
        if (this.stopping || this.embeddingBusy || this.embeddingQueue.size === 0) return;
        const now = Date.now();
        const ready = [...this.embeddingQueue].find((id) => (this.embeddingRetryAfter.get(id) ?? 0) <= now);
        if (!ready) {
            const next = Math.min(...[...this.embeddingQueue].map((id) => this.embeddingRetryAfter.get(id) ?? now));
            this.scheduleEmbeddingPump(Math.max(1000, next - now));
            return;
        }
        this.embeddingQueue.delete(ready);
        this.embeddingBusy = true;
        try {
            const result = await this.writer.request<EmbeddingMaintenanceResult>("index-embeddings", { characterId: ready, maxBatches: 1 });
            this.embeddingRetryAfter.delete(ready);
            if (result.enabled && result.remaining > 0 && !result.paused) this.embeddingQueue.add(ready);
        } catch (error) {
            if (modelCallsStopping().aborted) { // T297: given up by the stop; the claims left are embedded at the next start
                console.log(`[SemanticKnowledge] embedding for ${ready} given up because this program is stopping.`);
                return;
            }
            const retryAt = Date.now() + 15 * 60_000;
            this.embeddingRetryAfter.set(ready, retryAt);
            this.embeddingQueue.add(ready);
            console.warn(`[SemanticKnowledge] embedding failed for ${ready}; retry after 15min: ${String(error)}`);
        } finally {
            this.embeddingBusy = false;
            if (!this.stopping && this.embeddingQueue.size > 0) {
                const current = Date.now();
                const next = Math.min(...[...this.embeddingQueue].map((id) => this.embeddingRetryAfter.get(id) ?? current));
                this.scheduleEmbeddingPump(Math.max(0, next - current));
            }
        }
    }
    onChanged(listener: (characterId: string) => void): void { this.changeListener = listener; }
    onResearchInterest(listener: (proposal: ResearchInterestProposal) => Promise<ResearchInterestApplication>): void {
        this.interestListener = listener;
    }
    private async applyInterestResults(request: SemanticHttpRequest, response: SemanticHttpResponse,
        control?: ScheduledResearchControl): Promise<void> {
        if (request.url !== "/api/semantic-knowledge/autonomous-research" || request.method !== "POST") return;
        const body = response.body as AutonomousResearchResult;
        const requestedId = (request.body as { characterId?: string })?.characterId?.trim();
        const receipts: Array<{ characterId: string; runId: string; application: ResearchInterestApplication }> = [];
        for (const result of body.topicResults ?? [body]) {
            const p = evaluatedProposal(result, requestedId);
            if (!p) continue;
            const application = await this.interestApplication(p, control);
            result.interestFeedback!.application = application;
            receipts.push({ characterId: p.characterId, runId: p.runId, application });
        }
        if (receipts.length) {
            try { await this.writer.request("interest-feedback-receipts", receipts); }
            catch (error) { console.error("[ResearchInterest] receipt save failed:", error); }
        }
    }
    /** v0.8.23.4.2 (from applyInterestResults, R24): what became of applying one evaluated research interest; a failure kept whole. */
    private async interestApplication(p: ResearchInterestProposal, control?: ScheduledResearchControl): Promise<ResearchInterestApplication> {
        try {
            if (control && Atomics.load(new Int32Array(control.stopFlag), 0)) {
                return { status: "stale", reason: "scheduled-pause-before-interest-apply", at: new Date().toISOString() };
            }
            return this.interestListener ? await this.interestListener(p)
                : { status: "unavailable", reason: "no-attention-listener", at: new Date().toISOString() };
        } catch (error) {
            console.error(`[ResearchInterest] ${p.characterId}: application failed ${String(error)}`);
            return { status: "failed", reason: String(error), at: new Date().toISOString() }; // v0.8.23.4.2 (T87, R27): whole (until then 1,000 characters)
        }
    }
    startEvidenceSaveRetries(context: () => SemanticHttpRequest | null, intervalMs = 60_000): void {
        if (this.saveRetryTimer || this.stopping) return;
        this.saveRetryTimer = setInterval(() => {
            if (this.stopping || this.saveRetryBusy) return;
            const request = context();
            if (!request) return;
            this.saveRetryBusy = true;
            void this.writer.request<string[]>("retry-evidence-saves", request).then((changed) => {
                for (const characterId of changed) { this.changeListener?.(characterId); this.queueEmbedding(characterId); }
            }).catch((error) => console.error(`[EvidenceSave] failed recovery worker: ${String(error)}`))
                .finally(() => { this.saveRetryBusy = false; });
        }, intervalMs);
        this.saveRetryTimer.unref();
    }
    search(input: SemanticRecallInput): Promise<SemanticKnowledgeRecallResult> {
        return this.reader.request("recall", input);
    }
    async initialize(characters: readonly SemanticKnowledgeCharacter[]): Promise<SemanticKnowledgeFoundationStatus> {
        const status = await this.writer.request<SemanticKnowledgeFoundationStatus>("initialize", { characters });
        for (const characterId of status.eligibleCharacterIds) this.queueEmbedding(characterId);
        return status;
    }
    async http(request: SemanticHttpRequest, signal?: AbortSignal): Promise<SemanticHttpResponse> {
        const write = request.method !== "GET";
        let skippedResearch = false;
        let unchanged = false;
        const observation = this.observeResearch(request, "requested");
        try {
            const result = await (write ? this.writer : this.reader).request<SemanticHttpResponse>("http", request, signal, observation?.started);
            observation?.finishing();
            await this.applyInterestResults(request, result);
            skippedResearch = skippedRun(request, result);
            return result;
        } catch (error) {
            // v0.8.15.149 (E148-01): refused before anything was opened for writing: nothing to announce or re-embed.
            unchanged = (error as { unchanged?: unknown }).unchanged === true;
            throw error;
        } finally {
            observation?.close();
            // A read-only R10 gate must not schedule a fresh cognition stimulus through invalidation.
            if (write && !skippedResearch && !unchanged) this.announceWrite(request);
        }
    }
    /** T54 (R24, from http): a write's Character told of the change and its Embeddings queued (a request naming no Character: none). */
    private announceWrite(request: SemanticHttpRequest): void {
        const body = request.body as { characterId?: unknown } | null;
        if (typeof body?.characterId !== "string") return;
        const characterId = body.characterId.trim();
        this.changeListener?.(characterId);
        this.queueEmbedding(characterId);
    }
    async scheduledResearch(request: SemanticHttpRequest, control: ScheduledResearchControl, signal?: AbortSignal): Promise<SemanticHttpResponse> {
        const observation = this.observeResearch(request, "scheduled", control);
        try {
            const result = await this.writer.request<SemanticHttpResponse>("scheduled-research", { request, control }, signal, observation?.started);
            observation?.finishing();
            await this.applyInterestResults(request, result, control);
            const body = request.body as { characterId?: unknown } | undefined;
            if ((result.body as { status?: string } | null)?.status !== "skipped" && typeof body?.characterId === "string") {
                const characterId = body.characterId.trim();
                this.changeListener?.(characterId);
                this.queueEmbedding(characterId);
            }
            return result;
        } finally { observation?.close(); }
    }
    beginShutdown(): void {
        this.stopping = true;
        if (this.saveRetryTimer) clearInterval(this.saveRetryTimer);
        this.saveRetryTimer = null;
        if (this.embeddingTimer) clearTimeout(this.embeddingTimer);
        this.embeddingTimer = null;
        this.embeddingQueue.clear();
        this.reader.beginShutdown(); this.writer.beginShutdown();
    }
    async waitForIdle(): Promise<void> { await Promise.all([this.reader.waitForIdle(), this.writer.waitForIdle()]); }
    async close(): Promise<void> { this.beginShutdown(); await Promise.all([this.reader.close(), this.writer.close()]); }
}

/** T54 (R24, from SemanticKnowledgeWorkers.http): an autonomous research request the worker skipped (nothing was written). */
function skippedRun(request: SemanticHttpRequest, result: SemanticHttpResponse): boolean {
    return request.url === "/api/semantic-knowledge/autonomous-research" && (result.body as { status?: string } | null)?.status === "skipped";
}
