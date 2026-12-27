import type { ResearchInterestApplication } from "./research-interest-state.ts";
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import { formatWithOptions } from "node:util";
import type { ConfigurationSnapshot } from "./config.ts";
import type { SemanticKnowledgeCharacter } from "./semantic-knowledge-db.ts";
import type { SemanticHttpRequest } from "./semantic-knowledge-http.ts";
import type { SemanticRecallInput } from "./semantic-knowledge-workers.ts";
import { scheduledResearchMustYield, type ScheduledResearchControl } from "./research-operating-window.ts";
import { stopModelCalls } from "./model-calls-stop.ts"; // T297

if (isMainThread || !parentPort || workerData?.yaoriSemanticWorker !== true) {
    throw new Error("Semantic Knowledge worker must be started by its RPC host.");
}
const port = parentPort;
// Centralize logging in the parent; workers must not rotate or concurrently own console.txt.
for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    console[level] = (...args: unknown[]) => port.postMessage({ log: { level,
        text: formatWithOptions({ colors: false }, ...args) } });
}
process.on("warning", (warning) => console.warn(`${warning.name}: ${warning.message}`));
const { applyConfigurationSnapshot } = await import("./config.ts");
const { SemanticKnowledgeRecall } = await import("./semantic-knowledge-recall.ts");
const { saveResearchInterestReceipt, initializeSemanticKnowledgeFoundation, SemanticKnowledgeDatabase, semanticKnowledgeWritableOpens } =
    await import("./semantic-knowledge-db.ts");
const { SemanticKnowledgeEmbeddingIndexer } = await import("./semantic-knowledge-embedding.ts");
const { executeSemanticHttpRequest } = await import("./semantic-knowledge-http.ts");
const { processEvidenceSaveRetries } = await import("./semantic-knowledge-save-recovery.ts");
let retriesStopped = false;
const rootDir: string | undefined = workerData.rootDir;
const recall = new SemanticKnowledgeRecall({ rootDir });
let tail: Promise<void> = Promise.resolve();
const controllers = new Map<number, AbortController>();

type Request = { id: number; operation: string; input: unknown; configuration?: ConfigurationSnapshot; abort?: number; stopRetries?: boolean; stopModelCalls?: boolean };
/** Before an http operation runs: the writable opens so far (a refusal before any write changed nothing). */
type OperationState = { opensBefore: number | null };

function requireWorker(kind: "read" | "write", failure: string): void {
    if (workerData.kind !== kind) throw new Error(failure);
}

/** Operations the host watches for a start (scheduled research and the autonomous research request). */
function isObserved(message: Request): boolean {
    if (message.operation === "scheduled-research") return true;
    const input = message.input as SemanticHttpRequest;
    return message.operation === "http" && input?.method === "POST" && input?.url === "/api/semantic-knowledge/autonomous-research";
}

async function indexEmbeddings(input: { characterId: string; maxBatches?: number }, controller: AbortController): Promise<unknown> {
    requireWorker("write", "Embedding indexing requires the writer worker.");
    const db = new SemanticKnowledgeDatabase(input.characterId, rootDir);
    try {
        const indexer = new SemanticKnowledgeEmbeddingIndexer(db);
        const result = await indexer.indexPending(
            () => retriesStopped || controller.signal.aborted,
            input.maxBatches ?? 1,
        );
        return {
            ...result,
            characterId: input.characterId,
            model: indexer.client.model,
            provider: indexer.client.provider,
            remaining: result.enabled ? indexer.pendingCount() : 0, // v0.8.15.131: every model in use
        };
    } finally { db.close(); }
}

async function scheduledResearch(input: { request: SemanticHttpRequest; control: ScheduledResearchControl }, controller: AbortController): Promise<unknown> {
    requireWorker("write", "Scheduled research requires the writer worker.");
    const { request, control } = input;
    const id = (request.body as { characterId?: string })?.characterId;
    const character = request.characters.find((entry) => entry.id === id);
    if (!character) throw new Error("Scheduled research character is unavailable.");
    const shouldYield = () => retriesStopped || controller.signal.aborted || scheduledResearchMustYield(character, control);
    if (shouldYield()) return { status: 200, body: { characterId: id, status: "skipped", run: null,
        stopReason: "scheduled-research-paused", logicalCallsUsed: 0 } };
    // v0.8.13.43: the abort (shutdown) reaches the model calls themselves.
    return await executeSemanticHttpRequest(request, rootDir, controller.signal, shouldYield);
}

async function saveInterestReceipts(receipts: Array<{ characterId: string; runId: string; application: ResearchInterestApplication }>): Promise<true> {
    requireWorker("write", "Interest receipts require the writer worker.");
    for (const receipt of receipts.slice(0, 3)) {
        await saveResearchInterestReceipt(receipt.characterId, receipt.runId, receipt.application, rootDir);
    }
    return true;
}

async function httpOperation(input: SemanticHttpRequest, controller: AbortController, state: OperationState): Promise<unknown> {
    state.opensBefore = semanticKnowledgeWritableOpens();
    if (workerData.kind === "read" && input.method !== "GET") throw new Error("Writes require the writer worker.");
    return await executeSemanticHttpRequest(input, rootDir, controller.signal);
}

/** The operation the message asks for, on the worker it requires. */
async function runOperation(message: Request, controller: AbortController, state: OperationState): Promise<unknown> {
    switch (message.operation) {
        case "recall":
            requireWorker("read", "Recall requires the reader worker.");
            return await recall.search(message.input as SemanticRecallInput);
        case "index-embeddings":
            return await indexEmbeddings(message.input as { characterId: string; maxBatches?: number }, controller);
        case "initialize":
            requireWorker("write", "Initialization requires the writer worker.");
            return initializeSemanticKnowledgeFoundation((message.input as { characters: SemanticKnowledgeCharacter[] }).characters, rootDir);
        case "retry-evidence-saves":
            requireWorker("write", "Evidence recovery requires the writer worker.");
            return retriesStopped ? [] : await processEvidenceSaveRetries(message.input as SemanticHttpRequest, rootDir);
        case "scheduled-research":
            return await scheduledResearch(message.input as { request: SemanticHttpRequest; control: ScheduledResearchControl }, controller);
        case "interest-feedback-receipts":
            return await saveInterestReceipts(message.input as Array<{ characterId: string; runId: string; application: ResearchInterestApplication }>);
        case "http":
            return await httpOperation(message.input as SemanticHttpRequest, controller, state);
        default: throw new Error(`Unknown semantic operation: ${message.operation}`);
    }
}

/** The error as the host receives it (with SQLite's codes when there are). */
function failureReply(error: unknown, operation: string, opensBefore: number | null) {
    const failure = error instanceof Error ? error : new Error(String(error));
    const sqlite = failure as Error & { code?: unknown; errcode?: unknown; errstr?: unknown };
    return {
        name: failure.name, message: failure.message, stack: failure.stack,
        operation,
        // v0.8.15.149 (E148-01): a request refused before any database was opened for writing changed nothing.
        ...(opensBefore !== null && semanticKnowledgeWritableOpens() === opensBefore ? { unchanged: true } : {}),
        ...(typeof sqlite.code === "string" ? { code: sqlite.code } : {}),
        ...(typeof sqlite.errcode === "number" ? { errcode: sqlite.errcode } : {}),
        ...(typeof sqlite.errstr === "string" ? { errstr: sqlite.errstr } : {}),
    };
}

port.on("message", (message: Request) => {
    if (message.stopRetries) { retriesStopped = true; return; }
    if (message.stopModelCalls) { // T297: the program is stopping (its channel tells this thread)
        stopModelCalls(); console.log(`[SemanticKnowledge] ${workerData.kind} worker: model calls given up because this program is stopping.`); return;
    }
    if (message.abort != null) { controllers.get(message.abort)?.abort(); return; }
    const controller = new AbortController(); controllers.set(message.id, controller);
    const execute = async (): Promise<void> => {
        const state: OperationState = { opensBefore: null };
        try {
            if (controller.signal.aborted) throw Object.assign(new Error("Semantic operation aborted."), { name: "AbortError" });
            // Requests already carry the target Character and current interpretation context.
            // Refresh configuration without rebuilding the conversation Character registry.
            if (message.configuration) applyConfigurationSnapshot(message.configuration);
            if (isObserved(message)) port.postMessage({ id: message.id, started: true });
            const value = await runOperation(message, controller, state);
            port.postMessage({ id: message.id, value });
        } catch (error) {
            port.postMessage({ id: message.id, error: failureReply(error, message.operation, state.opensBefore) });
        } finally { controllers.delete(message.id); }
    };
    // Whole write tasks are ordered; no lost revisions from overlapping await points.
    tail = tail.then(execute, execute);
});
