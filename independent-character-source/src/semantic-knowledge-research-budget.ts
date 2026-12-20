import { DEFAULT_RESEARCH_INTERVAL_MINUTES } from "./cognition.ts";

// Model attempts are diagnostic records, not extra budget units.
/** The default gap between scheduled research model calls; each Character can change it (cognition.researchIntervalMinutes). */
export const SCHEDULED_RESEARCH_MODEL_CADENCE_MS = DEFAULT_RESEARCH_INTERVAL_MINUTES * 60 * 1000;
export type ResearchModelAttemptRecord = {
    stage: string; modelId: string; provider: string | null;
    status: "completed" | "failed"; elapsedMs: number;
    httpStatus: number | null; errorType: string | null;
};
export type ResearchFallbackRecord = {
    stage: string; fromModelId: string; reason: "policy-refusal";
};

export class SemanticResearchCadencePauseError extends Error {
    readonly nextAllowedAt: string;
    readonly operation: string;

    constructor(nextAllowedAt: string, operation: string) {
        super(`Autonomous Research is waiting for the next scheduled model slot (${nextAllowedAt}) before ${operation}.`);
        this.name = "SemanticResearchCadencePauseError";
        this.nextAllowedAt = nextAllowedAt;
        this.operation = operation;
    }
}

export class SemanticResearchBudgetExceededError extends Error {
    readonly limit: number;
    readonly used: number;
    readonly operation: string;

    constructor(limit: number, used: number, operation: string) {
        super(`Autonomous Research provider-call budget exceeded (${used}/${limit}) before ${operation}.`);
        this.name = "SemanticResearchBudgetExceededError";
        this.limit = limit;
        this.used = used;
        this.operation = operation;
    }
}

export class SemanticResearchCallBudget {
    readonly limit: number;
    private count = 0;
    private readonly operationCounts = new Map<string, number>();
    private readonly blockedCounts = new Map<string, number>();
    private readonly callRecords: ResearchModelAttemptRecord[] = [];
    private readonly fallbackRecords: ResearchFallbackRecord[] = [];
    private readonly beforeConsume?: (operation: string) => void;

    constructor(limit: number, options: { beforeConsume?: (operation: string) => void; unlimited?: boolean } = {}) {
        // v0.8.13.53: the Character's own research is not limited by a count of model calls; it
        // ends when the Character decides, when it must yield, or when the runaway guard stops it (research-loop.ts).
        if (options.unlimited) { this.limit = Number.MAX_SAFE_INTEGER; this.beforeConsume = options.beforeConsume; return; }
        const normalized = Math.trunc(Number(limit));
        if (!Number.isFinite(normalized) || normalized < 1 || normalized > 64) {
            throw new Error("Semantic Research provider-call budget must be between 1 and 64.");
        }
        this.limit = normalized;
        this.beforeConsume = options.beforeConsume;
    }

    get used(): number {
        return this.count;
    }

    get remaining(): number {
        return Math.max(0, this.limit - this.count);
    }

    consume(operation: string): void {
        if (this.count >= this.limit) {
            this.blockedCounts.set(operation, (this.blockedCounts.get(operation) ?? 0) + 1);
            throw new SemanticResearchBudgetExceededError(this.limit, this.count, operation);
        }
        this.beforeConsume?.(operation);
        this.count += 1;
        this.operationCounts.set(operation, (this.operationCounts.get(operation) ?? 0) + 1);
    }

    // Attempts are bounded by finite configured routes, not by the operation budget.
    recordCall(record: ResearchModelAttemptRecord): void {
        this.callRecords.push({ ...record });
    }

    recordFallback(record: ResearchFallbackRecord): void {
        this.fallbackRecords.push({ ...record });
    }

    statistics() {
        return {
            logicalCallLimit: this.limit, logicalCallsUsed: this.used,
            remaining: this.remaining,
            callsByStage: Object.fromEntries(this.operationCounts),
            budgetDeniedByStage: Object.fromEntries(this.blockedCounts),
            modelAttempts: this.callRecords.length,
            calls: this.callRecords.map((item) => ({ ...item })),
            fallbacks: this.fallbackRecords.map((item) => ({ ...item })),
        };
    }

}
