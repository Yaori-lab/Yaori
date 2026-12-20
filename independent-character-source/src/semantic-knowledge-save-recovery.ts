import { createHash } from "node:crypto";
import { DEFAULT_SEMANTIC_KNOWLEDGE_DIR, SemanticKnowledgeDatabase, semanticKnowledgeEligible } from "./semantic-knowledge-db.ts";
import { recordPreparedResearchEvidence, SemanticKnowledgeResearchIngestion } from "./semantic-knowledge-ingestion.ts";
import { SemanticKnowledgeRevalidation } from "./semantic-knowledge-revalidation.ts";
import { SemanticKnowledgeInterpretation } from "./semantic-knowledge-interpretation.ts";
import { assessResearchSourceSafety } from "./semantic-knowledge-safety.ts";
import { evidenceSaveRetries, EvidenceRetryStopped, isEvidenceSaveFailure, type EvidenceSaveRetryJob, type EvidenceSaveRetryQueue } from "./semantic-knowledge-save-retry.ts";
import type { SemanticHttpRequest } from "./semantic-knowledge-http.ts";

type RecoveryServices = {
    queue?: EvidenceSaveRetryQueue;
    ingestion?: Pick<SemanticKnowledgeResearchIngestion, "ingestTask">;
    revalidation?: Pick<SemanticKnowledgeRevalidation, "revalidate">;
    interpretation?: Pick<SemanticKnowledgeInterpretation, "refreshClaims">;
};
type RecoveryCharacter = SemanticHttpRequest["characters"][number];

/** Resume only already-fetched failed material. No discovery, URL fetch or new research seed. */
export async function processEvidenceSaveRetries(
    request: SemanticHttpRequest,
    rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR,
    services: RecoveryServices = {},
): Promise<string[]> {
    const queue = services.queue ?? evidenceSaveRetries(rootDir);
    return queue.runDue(async (job, owner) => {
        if (job.phase === "done") return job.result ?? {}; // Receipt-only retry after completed work.
        const character = eligibleRetryCharacter(request, job);
        prepareSavedEvidence(job, owner, character, rootDir);
        if (job.operation === "evidence") return job.result ?? {};
        try {
            const claimIds = await continueRecoveredWork(job, character, rootDir, services);
            await refreshRecoveredInterpretation(request, character, claimIds, rootDir, services);
            return { ...job.result, claimIds };
        } catch (error) {
            // In particular, provider refusal is not repeatedly replayed by a save-retry loop.
            stopRetryOn(error);
        }
    });
}

/** Rethrow save failures and retry stops as-is; turn any other error into a retry stop.
 *  v0.8.23.3.1 (T54): split from the runDue callback (34). */
function stopRetryOn(error: unknown): never {
    if (isEvidenceSaveFailure(error) || error instanceof EvidenceRetryStopped) throw error;
    throw new EvidenceRetryStopped(error instanceof Error ? error.message : String(error));
}

/** Find the job's character and stop when it is missing or no longer eligible.
 *  v0.8.23.3.1 (T54): split from the runDue callback (34). */
function eligibleRetryCharacter(request: SemanticHttpRequest, job: EvidenceSaveRetryJob): RecoveryCharacter {
    const character = request.characters.find((item) => item.id === job.characterId);
    if (!character || !semanticKnowledgeEligible(character))
        throw new EvidenceRetryStopped("Character is missing or no longer eligible; source retained, no model call made.");
    return character;
}

/** Check the stored Source (and a revalidation target) still matches the job, then save
 *  the evidence when the job is in its save phase. The database is always closed.
 *  v0.8.23.3.1 (T54): split from the runDue callback (34). */
function prepareSavedEvidence(job: EvidenceSaveRetryJob, owner: EvidenceSaveRetryQueue, character: RecoveryCharacter, rootDir: string): void {
    const db = new SemanticKnowledgeDatabase(character.id, rootDir);
    try {
        const hash = verifyRecordedSource(db, job);
        if (job.operation === "revalidation") verifyRevalidationTarget(db, job);
        if (job.phase === "save") saveRetriedEvidence(db, job, owner, character, rootDir, hash);
    } catch (error) {
        stopRetryOn(error);
    } finally { db.close(); }
}

/** Stop when the recorded Source differs from the job's source; return the content hash.
 *  v0.8.23.3.1 (T54): split from the runDue callback (34). */
function verifyRecordedSource(db: SemanticKnowledgeDatabase, job: EvidenceSaveRetryJob): string {
    const source = db.source(job.sourceId);
    const hash = createHash("sha256").update(job.source.content.replace(/\r\n?/gu, "\n").trim()).digest("hex");
    if (!source || source.contentHash !== hash || source.locator !== job.source.locator)
        throw new EvidenceRetryStopped("Retry source does not match its recorded Source; no replacement source was invented.");
    return hash;
}

/** Stop when the claim to revalidate changed or became inactive.
 *  v0.8.23.3.1 (T54): split from the runDue callback (34). */
function verifyRevalidationTarget(db: SemanticKnowledgeDatabase, job: EvidenceSaveRetryJob): void {
    const claim = db.claim(job.claimId ?? "");
    const revision = db.currentRevision(job.claimId ?? "");
    if (!claim || !revision || ["retracted", "superseded"].includes(claim.status)
        || createHash("sha256").update(revision.claimText).digest("hex") !== job.claimTextHash)
        throw new EvidenceRetryStopped("Revalidation target changed or became inactive; stale work was not applied.");
}

/** Record the source safety and the prepared evidence, then checkpoint the job for continuation.
 *  v0.8.23.3.1 (T54): split from the runDue callback (34). */
function saveRetriedEvidence(db: SemanticKnowledgeDatabase, job: EvidenceSaveRetryJob, owner: EvidenceSaveRetryQueue,
    character: RecoveryCharacter, rootDir: string, hash: string): void {
    const sourceSafety = assessResearchSourceSafety(job.source.content, { title: job.source.title, locator: job.source.locator });
    db.recordSourceSafetyAssessment(job.sourceId, { ...sourceSafety, contentHash: hash });
    const evidence = recordPreparedResearchEvidence({ db, rootDir, characterId: character.id,
        sourceId: job.sourceId, source: job.source, sourceSafety });
    job.result = { evidenceId: evidence.id };
    owner.checkpoint(job, "continuation");
}

/** Continue the saved source as ingestion or revalidation; return the claims it touched.
 *  v0.8.23.3.1 (T54): split from the runDue callback (34). */
async function continueRecoveredWork(job: EvidenceSaveRetryJob, character: RecoveryCharacter, rootDir: string,
    services: RecoveryServices): Promise<string[]> {
    if (job.operation === "ingestion") {
        const ingestion = services.ingestion ?? new SemanticKnowledgeResearchIngestion({ rootDir });
        const result = await ingestion.ingestTask({ character, topic: job.topic, sources: [job.source], autoRetryEvidence: false });
        job.result = { ...job.result, taskId: result.taskId, status: result.status, originalTaskId: job.originalTaskId };
        if (result.status !== "complete") throw new EvidenceRetryStopped("Saved source recovery reached a non-save processing failure; inspect the linked task. Automatic provider retries are not expanded by N05.");
        return result.claimIds;
    }
    const revalidation = services.revalidation ?? new SemanticKnowledgeRevalidation({ rootDir });
    const result = await revalidation.revalidate({ character, claimId: job.claimId!, sources: [job.source], autoRetryEvidence: false });
    job.result = { ...job.result, runId: result.runId, status: result.status, originalTaskId: job.originalTaskId };
    if (result.status !== "complete") throw new EvidenceRetryStopped("Saved source recovery reached a non-save validation failure; inspect the linked run.");
    return [job.claimId!];
}

/** Refresh the interpretation of the touched claims when the character has a definition.
 *  v0.8.23.3.1 (T54): split from the runDue callback (34). */
async function refreshRecoveredInterpretation(request: SemanticHttpRequest, character: RecoveryCharacter, claimIds: string[],
    rootDir: string, services: RecoveryServices): Promise<void> {
    const definition = request.definitions[character.id];
    if (definition && claimIds.length) {
        const interpretation = services.interpretation ?? new SemanticKnowledgeInterpretation({ rootDir });
        await interpretation.refreshClaims({ character, characterContext: definition.semanticInterpretationContext,
            claimIds, reason: "evidence-save-recovery-v0.6.9.5" });
    }
}
