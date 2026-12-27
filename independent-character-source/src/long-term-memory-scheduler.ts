import type { ConsolidationRun } from "./long-term-memory-db.ts";
import type { LongTermMemoryWriteStore } from "./long-term-memory-write-store.ts";
import { LongTermMemoryExtractor } from "./long-term-memory-extractor.ts";
import { LongTermMemoryEmbeddingIndexer, embeddingSlot, type EmbeddingClient } from "./long-term-memory-embedding.ts";
import { findLatestStoredMessageTimestamp, onConversationActivity } from "./storage.ts";
import { CHARACTERS, characterUsesLongTermMemory } from "./character.ts";
import { getUiTimeZone } from "./config.ts";
import { modelCallsStopping } from "./model-calls-stop.ts"; // T297

import {
    LONG_MEMORY_IDLE_MINUTES,
    LONG_MEMORY_POLL_MS,
    LONG_MEMORY_START_HOUR_LOCAL,
    dueScheduleDate,
    formatLocalTime,
    idleReadyAt,
    longMemoryStartOffsetMs,
    scheduleStartAt,
} from "./long-term-memory-schedule.ts";

export type LongTermMemorySchedulerState =
    | "starting"
    | "waiting-before-03"
    | "waiting-idle"
    | "up-to-date"
    | "ready"
    | "preparing"
    | "extracting"
    | "embedding"
    | "embedding-paused"
    | "embedding-error"
    | "paused"
    | "long-term-memory-off" // v0.8.22.77: no run is made or processed while it is off
    | "error";

export type LongTermMemoryStatus = {
    enabled: boolean;
    foundationOnly: false;
    extractionEnabled: true;
    extractorModelPolicy: "aux-model";
    extractorFallbackPolicy: "aux-model-fallback";
    embeddingEnabled: boolean;
    embeddingProvider: string;
    embeddingModel: string;
    embeddedMemories: number;
    pendingEmbeddings: number;
    /** v0.8.15.127: the Embedding models used beside the first (longMemory.additionalEmbeddings). */
    additionalEmbeddings: Array<{ provider: string; model: string; enabled: boolean; embeddedMemories: number; pendingEmbeddings: number }>;
    schemaVersion: number;
    databaseFile: string;
    timeZone: string;
    startHourLocal: number;
    startOffsetMinutes: number;
    idleMinutesRequired: number;
    pollSeconds: number;
    state: LongTermMemorySchedulerState;
    now: string;
    nowLocal: string;
    dueScheduleDate: string;
    scheduleStartAt: string;
    lastActivityAt: string | null;
    idleMinutes: number | null;
    idleReadyAt: string | null;
    latestHandledScheduleDate: string | null;
    latestSnapshotCutoff: string | null;
    latestRun: ConsolidationRun | null;
    preparedRuns: number;
    pendingRuns: number;
    activeMemories: number;
    rawEpisodes: number;
    policyBlockedRawEpisodes: number;
    rawEpisodeErrors: number;
    characterMemory: Array<{
        characterId: string;
        characterName: string;
        lastConsolidatedAt: string | null;
        memoryCount: number;
    }>;
    lastError: string | null;
    embeddingLastError: string | null;
    note: string;
};

function compareIso(a: string, b: string): number {
    return new Date(a).getTime() - new Date(b).getTime();
}

type SchedulerExtractor = Pick<LongTermMemoryExtractor, "extractRun"> & Partial<Pick<LongTermMemoryExtractor, "retryBlocked">>; // v0.8.22.90: an extractor that keeps no refused batch has no retryBlocked
type SchedulerEmbeddingIndexer = Pick<LongTermMemoryEmbeddingIndexer, "enabled" | "indexPending" | "client"> & Partial<Pick<LongTermMemoryEmbeddingIndexer, "pendingCount" | "additionalClients">>;

export type LongTermMemorySchedulerDependencies = {
    extractor?: SchedulerExtractor;
    embeddingIndexer?: SchedulerEmbeddingIndexer;
    /** v0.8.15.127: the Embedding models used beside the first (models.json longMemory.additionalEmbeddings). */
    additionalEmbeddingClients?: readonly EmbeddingClient[];
    findLatestStoredMessageTimestamp?: () => Promise<string | null>;
    onConversationActivity?: (listener: (timestamp: string) => void) => () => void;
    getTimeZone?: () => string;
    characters?: () => Array<{ id: string; name: string }>;
    nowMs?: () => number;
    currentDate?: () => Date;
    /** v0.8.13.8.5: how long after 03:00 (and after the idle time) this Character starts; by default from its ID. */
    startOffsetMs?: number;
};

/** Where the scheduler learns about conversations, the time zone and the Characters (by default this program's own). */
function schedulerSources(dependencies: LongTermMemorySchedulerDependencies) {
    return {
        findLatestStoredMessageTimestamp: dependencies.findLatestStoredMessageTimestamp ?? findLatestStoredMessageTimestamp,
        onConversationActivity: dependencies.onConversationActivity ?? onConversationActivity,
        getTimeZone: dependencies.getTimeZone ?? getUiTimeZone,
        characters: dependencies.characters ?? (() => Object.values(CHARACTERS).map((character) => ({ id: character.id, name: character.name }))),
    };
}

/** The scheduler's clock: the time now, today's date and this Character's start offset (by default the real clock and its ID). */
function schedulerClock(dependencies: LongTermMemorySchedulerDependencies) {
    return {
        nowMs: dependencies.nowMs ?? Date.now,
        currentDate: dependencies.currentDate ?? (() => new Date()),
        startOffsetMs: dependencies.startOffsetMs ?? longMemoryStartOffsetMs(process.env.YAORI_CHARACTER_OWNER_ID?.trim() ?? ""),
    };
}

export class LongTermMemoryScheduler {
    private readonly database: LongTermMemoryWriteStore;
    private readonly extractor: SchedulerExtractor;
    private readonly embeddingIndexer: SchedulerEmbeddingIndexer;
    private readonly findLatestStoredMessageTimestampFn: () => Promise<string | null>;
    private readonly onConversationActivityFn: (listener: (timestamp: string) => void) => () => void;
    private readonly getTimeZoneFn: () => string;
    private readonly charactersFn: () => Array<{ id: string; name: string }>;
    private readonly nowMs: () => number;
    private readonly currentDate: () => Date;
    private readonly startOffsetMs: number;
    private timer: NodeJS.Timeout | null = null;
    private unsubscribeActivity: (() => void) | null = null;
    private lastActivityAt: string | null = null;
    private state: LongTermMemorySchedulerState = "starting";
    private busy = false;
    private shutdownRequested = false;
    private lastError: string | null = null;
    private embeddingLastError: string | null = null;
    private embeddingRetryAfterMs = 0;
    private readonly failedAttemptDueDate = new Map<string, string>();
    /** v0.8.19.230: what runs once Long-term Memory has been consolidated (the judgement of what was recalled; recall-firing.ts). */
    private readonly consolidatedListeners: Array<(run: ConsolidationRun, dueDate: string) => Promise<unknown>> = [];

    constructor(
        database: LongTermMemoryWriteStore,
        embeddingClient?: EmbeddingClient,
        dependencies: LongTermMemorySchedulerDependencies = {},
    ) {
        this.database = database;
        this.extractor = dependencies.extractor ?? new LongTermMemoryExtractor(database);
        this.embeddingIndexer = dependencies.embeddingIndexer ?? new LongTermMemoryEmbeddingIndexer(database, embeddingClient, dependencies.additionalEmbeddingClients ?? []);
        const sources = schedulerSources(dependencies);
        this.findLatestStoredMessageTimestampFn = sources.findLatestStoredMessageTimestamp;
        this.onConversationActivityFn = sources.onConversationActivity;
        this.getTimeZoneFn = sources.getTimeZone;
        this.charactersFn = sources.characters;
        const clock = schedulerClock(dependencies);
        this.nowMs = clock.nowMs;
        this.currentDate = clock.currentDate;
        this.startOffsetMs = clock.startOffsetMs;
    }

    /** 03:00 of the due date plus this Character's offset. */
    private startAtFor(dueDate: string, timeZone: string): Date {
        return new Date(scheduleStartAt(dueDate, timeZone).getTime() + this.startOffsetMs);
    }

    /** The end of the idle time plus this Character's offset (a group chat's members then do not start together). */
    private readyAtFor(): Date | null {
        const readyAt = idleReadyAt(this.lastActivityAt);
        return readyAt ? new Date(readyAt.getTime() + this.startOffsetMs) : null;
    }

    async start(): Promise<void> {
        const recovered = this.database.recoverInterruptedRuns();
        if (recovered > 0) console.log(`[LongMemory] recovered ${recovered} interrupted extraction run(s).`);
        this.lastActivityAt = await this.findLatestStoredMessageTimestampFn();
        this.unsubscribeActivity = this.onConversationActivityFn((timestamp) => {
            if (!this.lastActivityAt || compareIso(timestamp, this.lastActivityAt) > 0) this.lastActivityAt = timestamp;
            if (["waiting-idle", "ready", "extracting", "embedding", "embedding-paused", "paused"].includes(this.state)) this.state = "waiting-idle";
        });

        const runCheck = (): void => {
            void this.check().catch((error) => {
                this.lastError = error instanceof Error ? error.message : String(error);
                this.state = "error";
                console.error(`[LongMemory] scheduler check failed: ${this.lastError}`);
            });
        };
        runCheck();
        this.timer = setInterval(runCheck, LONG_MEMORY_POLL_MS);
        this.timer.unref?.();
    }

    stop(): void {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        this.unsubscribeActivity?.();
        this.unsubscribeActivity = null;
    }

    async stopAndDrain(onProgress?: (message: string) => void): Promise<void> {
        this.shutdownRequested = true;
        const wasBusy = this.busy;
        const wasExtracting = this.state === "extracting";
        this.stop();
        if (wasBusy) {
            onProgress?.(wasExtracting
                ? "[LongMemory] shutdown requested; finishing current batch..."
                : "[LongMemory] shutdown requested; finishing current operation...");
        }
        while (this.busy) {
            await new Promise<void>((resolve) => setTimeout(resolve, 25));
        }
        if (wasBusy) onProgress?.("[LongMemory] paused safely.");
    }

    noteActivity(timestamp: string): void {
        if (!this.lastActivityAt || compareIso(timestamp, this.lastActivityAt) > 0) this.lastActivityAt = timestamp;
    }

    private newConversationAfter(baselineActivityAt: string | null): boolean {
        if (!this.lastActivityAt) return false;
        if (!baselineActivityAt) return true;
        return compareIso(this.lastActivityAt, baselineActivityAt) > 0;
    }

    /** Memories without a vector of a model in use (v0.8.15.127: of each model in use). */
    private pendingEmbeddings(): number {
        if (this.embeddingIndexer.pendingCount) return this.embeddingIndexer.pendingCount();
        return this.database.pendingEmbeddingCount(embeddingSlot(this.embeddingIndexer.client));
    }

    private async processEmbeddings(activityBaseline: string | null): Promise<void> {
        if (!this.embeddingIndexer.enabled()) return;
        if (this.shutdownRequested) {
            this.state = "embedding-paused";
            return;
        }
        if (this.pendingEmbeddings() === 0) {
            this.embeddingLastError = null;
            return;
        }
        if (this.nowMs() < this.embeddingRetryAfterMs) return;
        if (this.newConversationAfter(activityBaseline)) {
            this.state = "embedding-paused";
            return;
        }

        this.state = "embedding";
        try {
            const result = await this.embeddingIndexer.indexPending(() => this.shutdownRequested || this.newConversationAfter(activityBaseline));
            this.embeddingLastError = null;
            this.embeddingRetryAfterMs = 0;
            if (result.paused) {
                this.state = "embedding-paused";
                console.log(`[LongMemory] embedding paused after ${result.embedded} memories because conversation resumed.`);
            } else if (result.embedded > 0) {
                console.log(
                    `[LongMemory] embedding completed: ${result.embedded} memories / ` +
                    `${result.batches} batches / usage=${result.usageTokens}`,
                );
            }
        } catch (error) {
            if (modelCallsStopping().aborted) { // T297: given up by the stop; the memories left are embedded at the next start
                this.state = "embedding-paused";
                console.log("[LongMemory] embedding given up because this program is stopping.");
                return;
            }
            this.embeddingLastError = error instanceof Error ? error.message : String(error);
            this.embeddingRetryAfterMs = this.nowMs() + 15 * 60_000;
            this.state = "embedding-error";
            console.warn(`[LongMemory] embedding failed; retry after 15min idle window: ${this.embeddingLastError}`);
        }
    }

    private async processRun(run: ConsolidationRun, dueDate: string): Promise<ConsolidationRun> {
        if (!run.snapshotCutoffAt) return run;
        this.database.markRunProcessing(run.id);
        this.state = "extracting";
        console.log(
            `[LongMemory] extracting ${run.runKind === "import" ? `historical import ${run.importLabel ?? run.id}` : run.scheduleDateJst}: ` +
            `${run.windowStartedAt ?? "beginning"} -> ${run.snapshotCutoffAt}`,
        );

        // Conversations that happened after this snapshot but before extraction starts belong to
        // the next daily run and must not block catch-up. Pause only for activity that begins
        // after the extraction itself has started.
        const activityAtExtractionStart = this.lastActivityAt;
        const result = await this.extractor.extractRun(
            run,
            () => this.shutdownRequested || this.newConversationAfter(activityAtExtractionStart),
        );
        if (result.deferred) {
            this.database.markRunPrepared(run.id, "Waiting until long-term memory is on again.");
            this.state = "long-term-memory-off";
            this.lastError = null;
            console.log(`[LongMemory] ${run.importLabel ?? run.scheduleDateJst}: waits until long-term memory is on again (it was turned off while the run was due).`);
            return this.database.runById(run.id)!;
        }
        if (result.paused) {
            const shutdownPause = this.shutdownRequested;
            const note = shutdownPause
                ? "Shutdown requested; paused after the current completed batch."
                : "Conversation resumed during extraction; paused after the current completed batch.";
            this.database.markRunPrepared(run.id, note);
            this.state = "paused";
            this.lastError = null;
            console.log(shutdownPause
                ? `[LongMemory] ${run.scheduleDateJst}: paused safely for shutdown after the current completed batch.`
                : `[LongMemory] ${run.scheduleDateJst}: paused because conversation resumed.`);
            return this.database.runById(run.id)!;
        }

        if (result.failures.length > 0) {
            const detail = result.failures.join(" | "); // v0.8.23.4.1 (T87, R27): every failure, whole (until then cut at 4,000 characters)
            this.database.markRunFailed(run.id, detail);
            this.failedAttemptDueDate.set(run.id, dueDate);
            this.state = "error";
            this.lastError = detail;
            console.warn(
                `[LongMemory] ${run.scheduleDateJst}: extraction incomplete; ` +
                `${result.charactersCompleted} characters completed, ${result.memoriesCreated} memories created.`,
            );
            return this.database.runById(run.id)!;
        }

        this.database.markRunCompleted(run.id, new Date().toISOString());
        this.failedAttemptDueDate.delete(run.id);
        this.state = "up-to-date";
        this.lastError = null;
        console.log(
            `[LongMemory] ${run.scheduleDateJst}: completed / ` +
            `${result.charactersCompleted} characters, ${result.batchesCompleted} batches, ` +
            `${result.memoriesCreated} new memories.`,
        );
        await this.processEmbeddings(activityAtExtractionStart);
        if ((this.state as LongTermMemorySchedulerState) === "embedding") this.state = "up-to-date";
        await this.afterConsolidation(run, dueDate); // v0.8.19.230
        return this.database.runById(run.id)!;
    }

    /**
     * v0.8.22.77 (Q24-A, R27): while long-term memory is off, the night makes no run: neither a run's record nor the consolidated
     * mark is made, so the window of the first run after it is on again starts at the last real run's cutoff and what was said
     * while it was off becomes memories too. (Until 0.8.22.76 each night's run was completed as consolidated without anything
     * done, and those conversations were never consolidated.) The memories' embeddings still go on; the night's judgement
     * (onConsolidated) follows a consolidation and so waits too, its traces kept for the night it runs.
     */
    private async waitWhileOff(): Promise<null> {
        await this.embedThenRest("long-term-memory-off");
        return null;
    }

    /** v0.8.19.230: `listener` runs after each completed consolidation, with the 3:00 date it was for. */
    onConsolidated(listener: (run: ConsolidationRun, dueDate: string) => Promise<unknown>): void { this.consolidatedListeners.push(listener); }

    /** v0.8.19.230: each listener in turn; one that fails is logged and the others still run. */
    private async afterConsolidation(run: ConsolidationRun, dueDate: string): Promise<void> {
        for (const listener of this.consolidatedListeners) {
            try { await listener(run, dueDate); }
            catch (error) { console.warn(`[LongMemory] ${dueDate}: a step after the consolidation failed: ${error instanceof Error ? error.message : String(error)}`); }
        }
    }

    async check(now = this.currentDate()): Promise<ConsolidationRun | null> {
        if (this.shutdownRequested || this.busy) return null;
        const dueDate = dueScheduleDate(now, this.getTimeZoneFn());
        // v0.8.22.77 (Q24-A, R27): while long-term memory is off no run is processed (they wait, prepared; v0.8.13.8.2 to
        // 0.8.22.76 only a memory-edit re-extraction did) and none is made (waitWhileOff).
        const longTermMemoryOn = this.longTermMemoryOn();
        const pending = longTermMemoryOn ? this.database.nextPendingRun() : null;
        const waiting = this.waitingState(now, dueDate, pending);
        if (waiting) {
            this.state = waiting;
            return null;
        }
        this.busy = true;
        try {
            if (!longTermMemoryOn) return await this.waitWhileOff();
            if (pending) {
                this.state = "ready";
                return await this.processRun(pending, dueDate);
            }
            return await this.nightRun(dueDate, now);
        } catch (error) {
            this.lastError = error instanceof Error ? error.message : String(error);
            this.state = "error";
            throw error;
        } finally {
            this.busy = false;
        }
    }

    /** v0.8.22.77 (R24: check, 28, by its parts): whether the process's Character uses long-term memory (no Character: nothing is off). */
    private longTermMemoryOn(): boolean {
        const characterIds = Object.keys(CHARACTERS);
        return characterIds.length === 0 || characterIds.some((id) => characterUsesLongTermMemory(id));
    }

    /** What the scheduler waits for before it does anything now (null: nothing). */
    private waitingState(now: Date, dueDate: string, pending: ConsolidationRun | null): LongTermMemorySchedulerState | null {
        // Before the relevant 03:00 boundary, there is nothing new to prepare. An older pending
        // run still has a past start boundary and is handled by dueScheduleDate's previous-day date.
        if (pending?.runKind !== "import" && now.getTime() < this.startAtFor(dueDate, this.getTimeZoneFn()).getTime()) return "waiting-before-03";
        const readyAt = this.readyAtFor();
        if (readyAt && now.getTime() < readyAt.getTime()) return "waiting-idle";
        // A failed run is retried at most once for each due-date in the same process. Restarting
        // the application also permits one immediate retry after the idle condition is satisfied.
        if (pending?.status === "failed" && this.failedAttemptDueDate.get(pending.id) === dueDate) return "error";
        return null;
    }

    /** The night's run: none when the night was handled; else made from the last run's cutoff to the last conversation, and done. */
    private async nightRun(dueDate: string, now: Date): Promise<ConsolidationRun | null> {
        const latestHandled = this.database.latestHandledScheduleDate();
        if (latestHandled && latestHandled >= dueDate) {
            await this.embedThenRest();
            return null;
        }
        this.state = "preparing";
        const run = this.recordNightRun(dueDate, now);
        if (run.status === "empty") {
            this.lastError = null;
            console.log(`[LongMemory] ${run.scheduleDateJst}: no new conversation since previous snapshot.`);
            const activityAtRetryStart = this.lastActivityAt;
            await this.extractor.retryBlocked?.(run, () => this.shutdownRequested || this.newConversationAfter(activityAtRetryStart)); // v0.8.22.90 (T65): the refused batches are tried again all the same
            await this.embedThenRest();
            return run;
        }
        console.log(
            `[LongMemory] prepared ${run.scheduleDateJst}: ` +
            `${run.windowStartedAt ?? "beginning"} -> ${run.snapshotCutoffAt}`,
        );
        return await this.processRun(run, dueDate);
    }

    /** The night's run's record: its window from the last run's cutoff; "empty" when nothing was said since. */
    private recordNightRun(dueDate: string, now: Date): ConsolidationRun {
        const previousCutoff = this.database.latestSnapshotCutoff();
        const hasNewConversation = Boolean(
            this.lastActivityAt && (!previousCutoff || compareIso(this.lastActivityAt, previousCutoff) > 0),
        );
        return this.database.recordRun({
            scheduleDateJst: dueDate,
            windowStartedAt: previousCutoff,
            snapshotCutoffAt: hasNewConversation ? this.lastActivityAt : previousCutoff,
            lastActivityAt: this.lastActivityAt,
            preparedAt: now.toISOString(),
            status: hasNewConversation ? "prepared" : "empty",
        });
    }

    /** The memories' embeddings, then `rest` (unless the embeddings paused or failed). */
    private async embedThenRest(rest: LongTermMemorySchedulerState = "up-to-date"): Promise<void> {
        await this.processEmbeddings(this.lastActivityAt);
        if (!["embedding-paused", "embedding-error"].includes(this.state)) this.state = rest;
    }

    status(now = this.currentDate()): LongTermMemoryStatus {
        const timeZone = this.getTimeZoneFn();
        const dueDate = dueScheduleDate(now, timeZone);
        const startAt = this.startAtFor(dueDate, timeZone);
        const readyAt = this.readyAtFor();
        const activityMillis = this.lastActivityAt ? new Date(this.lastActivityAt).getTime() : Number.NaN;
        const idleMinutes = Number.isFinite(activityMillis)
            ? Math.max(0, Math.floor((now.getTime() - activityMillis) / 60_000))
            : null;

        return {
            enabled: true,
            foundationOnly: false,
            extractionEnabled: true,
            extractorModelPolicy: "aux-model",
            extractorFallbackPolicy: "aux-model-fallback",
            embeddingEnabled: this.embeddingIndexer.enabled(),
            embeddingProvider: this.embeddingIndexer.client.provider,
            embeddingModel: this.embeddingIndexer.client.model,
            // (v0.8.15.127: the first model may be off while another is on; a model that is off has no vectors to count.)
            embeddedMemories: this.embeddingIndexer.enabled() && this.embeddingIndexer.client.provider !== "none" ? this.database.embeddingCount(embeddingSlot(this.embeddingIndexer.client)) : 0,
            pendingEmbeddings: this.embeddingIndexer.enabled() && this.embeddingIndexer.client.provider !== "none" ? this.database.pendingEmbeddingCount(embeddingSlot(this.embeddingIndexer.client)) : 0,
            // v0.8.15.127: the Embedding models used beside the first, each with its own counts.
            additionalEmbeddings: (this.embeddingIndexer.additionalClients ?? []).map((client) => ({
                provider: client.provider, model: client.model, enabled: client.enabled(),
                embeddedMemories: client.enabled() ? this.database.embeddingCount(embeddingSlot(client)) : 0,
                pendingEmbeddings: client.enabled() ? this.database.pendingEmbeddingCount(embeddingSlot(client)) : 0,
            })),
            schemaVersion: this.database.schemaVersion(),
            databaseFile: pathBasename(this.database.dbPath),
            timeZone,
            startHourLocal: LONG_MEMORY_START_HOUR_LOCAL,
            startOffsetMinutes: this.startOffsetMs / 60_000,
            idleMinutesRequired: LONG_MEMORY_IDLE_MINUTES,
            pollSeconds: LONG_MEMORY_POLL_MS / 1000,
            state: this.state,
            now: now.toISOString(),
            nowLocal: formatLocalTime(now, timeZone),
            dueScheduleDate: dueDate,
            scheduleStartAt: startAt.toISOString(),
            lastActivityAt: this.lastActivityAt,
            idleMinutes,
            idleReadyAt: readyAt?.toISOString() ?? null,
            latestHandledScheduleDate: this.database.latestHandledScheduleDate(),
            latestSnapshotCutoff: this.database.latestSnapshotCutoff(),
            latestRun: this.database.latestRun(),
            preparedRuns: this.database.preparedRunCount(),
            pendingRuns: this.database.pendingRunCount(),
            activeMemories: this.database.memoryCount(),
            rawEpisodes: this.database.rawEpisodeCount(),
            ...this.rawEpisodeTally(),
            characterMemory: this.charactersFn().map((character) => ({
                characterId: character.id,
                characterName: character.name,
                lastConsolidatedAt: this.database.characterState(character.id)?.lastConsolidatedAt ?? null,
                memoryCount: this.database.memoryCount(character.id),
            })),
            lastError: this.lastError,
            embeddingLastError: this.embeddingLastError,
            note: "LongMemory extraction uses the Character AuxModel route; a provider policy refusal advances to the next model of that route, and a batch is policy-blocked only when every model refuses. Embeddings never switch models.",
        };
    }

    /** v0.8.22.92 (T76): the refused batches (with those whose try again stopped: tried again) and the failed ones, counted once. */
    private rawEpisodeTally(): { policyBlockedRawEpisodes: number; rawEpisodeErrors: number } {
        const counts = this.database.rawEpisodeCounts();
        return { policyBlockedRawEpisodes: counts.refused, rawEpisodeErrors: counts.failed };
    }
}

function pathBasename(filePath: string): string {
    return filePath.replaceAll("\\", "/").split("/").pop() ?? filePath;
}
