import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import path from "node:path";
import type { PreparedResearchSource } from "./semantic-knowledge-ingestion.ts";
import { EvidenceSnapshotSaveError } from "./semantic-knowledge-evidence.ts";
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";
import { sayUnlessSaid, storedCount, StoredDataError, storedJsonOf, storedOneOf, storedOrNull, storedProblem, storedShape, storedText, storedTime } from "./stored-file.ts";

export type EvidenceSaveRetryInput = {
    characterId: string;
    sourceId: string;
    source: PreparedResearchSource;
    operation: "evidence" | "ingestion" | "revalidation";
    originalTaskId?: string;
    claimId?: string;
    claimTextHash?: string;
    topic?: string | null;
};
export type EvidenceSaveRetryJob = EvidenceSaveRetryInput & {
    id: string; status: "failed" | "complete"; retryable: boolean;
    phase: "save" | "continuation" | "done";
    attempts: number; nextAttemptAt: number; createdAt: string; updatedAt: string;
    error: string; result?: Record<string, unknown>;
};
export class EvidenceRetryStopped extends Error {
    constructor(message: string) { super(message); this.name = "EvidenceRetryStopped"; }
}
export function isEvidenceSaveFailure(error: unknown): boolean {
    if (error instanceof EvidenceSnapshotSaveError) return true;
    const candidate = error as { errcode?: number; code?: string } | null;
    // The N05 boundary includes Evidence SQLite I/O, not arbitrary validation/model failures.
    return typeof candidate?.errcode === "number" && [5, 6, 8, 10, 13, 14].includes(candidate.errcode & 255);
}
/**
 * v0.8.22.27 (R10): a job's record as persist writes it (data/memory/save-retries/<ID>.json). The source is not in the receipt
 * of a job that is complete; the parts with "?" are there for some operations (a task, a claim, a topic) or once it ran.
 */
const STORED_RETRY = storedShape<EvidenceSaveRetryJob>({
    characterId: "string", sourceId: "string", operation: storedOneOf("evidence", "ingestion", "revalidation"),
    "source?": { sourceType: storedOneOf("web", "attachment", "manual", "import", "other"), // every kind of a source (KnowledgeSourceType): evidence given by hand is kept as "manual"
         locator: "string", "title?": storedOrNull("string"), "capturedAt?": storedOrNull("string"), content: "string", "metadata?": storedOrNull({}) },
    "originalTaskId?": "string", "claimId?": "string", "claimTextHash?": "string", "topic?": storedOrNull("string"),
    id: "string", status: storedOneOf("failed", "complete"), retryable: "boolean", phase: storedOneOf("save", "continuation", "done"),
    attempts: storedCount, nextAttemptAt: "number", createdAt: storedTime, updatedAt: storedTime, error: "string", "result?": {},
});
/**
 * The record of the job of this ID (its file's name), through the one entry; null when the file is gone meanwhile. v0.8.23.4.1
 * (T87, R27): of any size, as the evidence it saves (until then a record over 8,000,000 characters was an error).
 */
function storedRetryJob(file: string, id: string): EvidenceSaveRetryJob | null {
    const text = storedText(file);
    if (text === null) return null;
    return storedJsonOf(text, file, (value) => {
        const job = STORED_RETRY(value);
        if (job.id !== id) throw new Error(storedProblem("id", "not the name of its file"));
        if (job.status === "failed" && job.source === undefined) throw new Error(storedProblem("source", "not there"));
        return job;
    });
}
const DELAYS = [60_000, 300_000, 900_000, 1_800_000];
const queues = new Map<string, EvidenceSaveRetryQueue>();
export function evidenceSaveRetries(rootDir: string): EvidenceSaveRetryQueue {
    const root = path.resolve(rootDir);
    let queue = queues.get(root);
    if (!queue) { queue = new EvidenceSaveRetryQueue({ rootDir: root }); queues.set(root, queue); }
    return queue;
}

/** Persistent failed-source work, not a research scheduler. No external call is made here. */
export class EvidenceSaveRetryQueue {
    private readonly directory: string;
    private readonly now: () => number;
    private readonly delays: readonly number[];
    private readonly jobs = new Map<string, EvidenceSaveRetryJob>();
    /** v0.8.22.27 (R10): the records that are there and cannot be read, each with its error: not retried, and never written over. */
    private readonly unreadable = new Map<string, unknown>();
    /** v0.8.22.39 (R10): the error of a folder of records that is there and could not be listed. */
    private unlisted: StoredDataError | null = null;
    private running = false;
    constructor(options: { rootDir: string; now?: () => number; delays?: readonly number[] }) {
        this.directory = path.join(options.rootDir, "save-retries");
        this.now = options.now ?? Date.now;
        this.delays = options.delays?.length ? options.delays : DELAYS;
        this.load();
    }
    /**
     * v0.8.22.27 (R10): each record through the one entry. A record that cannot be read, or is not what persist writes, is said
     * in the log here (the queue is read in a worker, where nobody else says it) and kept in `unreadable`: retrying fails until
     * it is put right, and its file is not written over. It was one line and "no such job"; the rest was retried, and the same
     * failure met again wrote over the record.
     */
    private load(say = true): StoredDataError | null {
        for (const name of this.recordNames(say)) {
            if (!/^[a-f0-9]{64}\.json$/u.test(name)) continue;
            const id = name.slice(0, -5);
            try {
                const job = storedRetryJob(path.join(this.directory, name), id);
                if (job?.status === "failed" && job.retryable) this.jobs.set(id, job);
            } catch (error) {
                this.unreadable.set(id, error);
                sayUnlessSaid(error, (message) => console.error(`[ERROR] [EvidenceSave] ${message}`));
            }
        }
        return this.unlisted;
    }
    /**
     * v0.8.22.39 (R10): the names in the folder of the records; none only when there is no folder. A folder that is there and
     * cannot be listed is said as an error and kept in `unlisted`: which records it holds is not known, so nothing is
     * retried and no record is written while it is so (it was one line, and the queue went on as an empty one: the
     * same failure met again was written over the record that was there).
     */
    private recordNames(say: boolean): string[] {
        this.unlisted = null;
        if (!existsSync(this.directory)) return [];
        try { return readdirSync(this.directory); }
        catch (error) {
            this.unlisted = new StoredDataError(this.directory, error instanceof Error ? error.message : String(error));
            if (say) sayUnlessSaid(this.unlisted, (message) => console.error(`[ERROR] [EvidenceSave] ${message}`));
            return [];
        }
    }
    /**
     * v0.8.22.39: nothing is retried, and no record written (one may be there), while the folder cannot be listed. It is
     * listed again each time (said in the log the first time only): once it is put right its records are read, and the
     * failures kept in memory meanwhile are retried and written in the same run (N05).
     */
    private refuseWhileUnlisted(): void {
        if (this.unlisted === null) return;
        const still = this.load(false);
        if (still) throw still;
    }
    /** Nothing is retried while a record cannot be read (which of the jobs it holds is not known). */
    private refuseWhileUnreadable(): void {
        for (const error of this.unreadable.values()) throw error;
    }
    /** A record that could not be read is not written over. */
    private refuseToWriteOver(id: string): void {
        if (this.unreadable.has(id)) throw this.unreadable.get(id);
    }
    private persist(job: EvidenceSaveRetryJob): void {
        this.refuseWhileUnlisted();
        this.refuseToWriteOver(job.id);
        const target = path.join(this.directory, `${job.id}.json`);
        const temp = `${target}.tmp`;
        // Successful recovery receipts contain IDs only, not a second saved source body.
        const value = job.status === "complete" ? { ...job, source: undefined } : job;
        try {
            mkdirSync(this.directory, { recursive: true });
            writeFileDurableSync(temp, JSON.stringify(value), { encoding: "utf8", mode: 0o600 });
            placeWrittenSync(temp, target);
        } catch (error) {
            try { unlinkSync(temp); } catch { /* The volume may be unavailable. */ }
            throw new EvidenceSnapshotSaveError(error);
        }
    }
    enqueue(input: EvidenceSaveRetryInput, error: unknown): string {
        const key = JSON.stringify([input.characterId, input.sourceId, input.operation, input.originalTaskId ?? null, input.claimId ?? null]);
        const id = createHash("sha256").update(key).digest("hex");
        const now = this.now();
        const existing = this.jobs.get(id);
        const job: EvidenceSaveRetryJob = existing ?? {
            ...structuredClone(input), id, status: "failed", retryable: true, phase: "save", attempts: 0,
            nextAttemptAt: now + this.delays[0]!, createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(), error: "",
        };
        job.error = error instanceof Error ? error.message : String(error);
        job.updatedAt = new Date(now).toISOString();
        this.jobs.set(id, job);
        console.error(`[EvidenceSave] failed character=${input.characterId} source=${input.sourceId} operation=${input.operation} retry=${id}: ${job.error}`);
        try { this.persist(job); }
        catch (journalError) {
            console.error(`[EvidenceSave] failed to persist retry=${id}; retained in memory only. Restart recovery cannot be guaranteed: ${String(journalError)}`);
        }
        return id;
    }
    checkpoint(job: EvidenceSaveRetryJob, phase: "continuation"): void {
        const next = { ...job, phase, updatedAt: new Date(this.now()).toISOString() };
        // Do not start paid continuation until the save-success checkpoint is durable.
        this.persist(next);
        Object.assign(job, next);
    }
    /**
     * v0.8.19.185 (a memory review: the source's text of a job whose automatic retries ended stayed in memory for good); v0.8.19.222
     * (memory-leak review of 0.8.19.221, item 6: the summaries of stopped jobs still stayed, one per stopped source until the end of the
     * run): a job that is no longer retried leaves the queue once its stop is recorded. Its journal holds it; a stopped job is never
     * taken up again here, nor read back by load().
     */
    private forgetStopped(job: EvidenceSaveRetryJob): void {
        if (!job.retryable) this.jobs.delete(job.id);
    }
    summaries(): Array<Omit<EvidenceSaveRetryJob, "source">> {
        return [...this.jobs.values()].map(({ source: _source, ...job }) => structuredClone(job));
    }
    async runDue(execute: (job: EvidenceSaveRetryJob, queue: EvidenceSaveRetryQueue) => Promise<Record<string, unknown>>): Promise<string[]> {
        this.refuseWhileUnlisted();
        this.refuseWhileUnreadable();
        if (this.running) return [];
        // At most one failed source per tick. Ordinary writer jobs remain separately queued.
        const job = [...this.jobs.values()].filter((item) => item.retryable && item.status === "failed" && item.nextAttemptAt <= this.now())
            .sort((a, b) => a.nextAttemptAt - b.nextAttemptAt || a.createdAt.localeCompare(b.createdAt))[0];
        if (!job) return [];
        this.running = true;
        job.attempts++;
        try {
            console.log(`[EvidenceSave] retry=${job.id} attempt=${job.attempts} phase=${job.phase}`);
            job.result = await execute(job, this);
            job.status = "complete"; job.retryable = false; job.phase = "done";
            job.updatedAt = new Date(this.now()).toISOString(); job.error = "";
            this.persist(job);
            console.log(`[EvidenceSave] recovered character=${job.characterId} source=${job.sourceId} retry=${job.id}`);
            this.jobs.delete(job.id);
        } catch (error) {
            job.status = "failed";
            // A failed completion-receipt write retries only the receipt, never the model call.
            job.retryable = !(error instanceof EvidenceRetryStopped);
            job.error = error instanceof Error ? error.message : String(error);
            job.updatedAt = new Date(this.now()).toISOString();
            job.nextAttemptAt = this.now() + this.delays[Math.min(job.attempts, this.delays.length - 1)]!;
            console.error(`[EvidenceSave] failed retry=${job.id} phase=${job.phase} automaticRetry=${job.retryable}: ${job.error}`);
            try { this.persist(job); } catch (journalError) { console.error(`[EvidenceSave] failed retry journal=${job.id}; memory-only: ${String(journalError)}`); }
            this.forgetStopped(job);
        } finally { this.running = false; }
        return [job.characterId];
    }
}
