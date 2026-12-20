import { logResearchOutcomeDetails } from "./autonomous-research-diagnostics.ts";
import { evidenceSaveRetries, isEvidenceSaveFailure } from "./semantic-knowledge-save-retry.ts";
import { createHash } from "node:crypto";
import {
    claimStateFromStatus, DEFAULT_SEMANTIC_KNOWLEDGE_DIR, SemanticKnowledgeDatabase,
    safetyStateFromSourceSafety, semanticKnowledgeEligible,
    type KnowledgeClaimStatus, type SemanticKnowledgeCharacter,
} from "./semantic-knowledge-db.ts";
import { attachmentEvidenceLocation, loadAttachment } from "./attachments.ts";
import { MAX_RESEARCH_TASK_SOURCES, SemanticKnowledgeResearchIngestion,
    recordPreparedResearchEvidence, type PreparedResearchSource } from "./semantic-knowledge-ingestion.ts";
import {
    parseEvidenceSourceReference,
    type EvidenceAcquisitionBasis, type EvidenceReportRelation, type EvidenceSourceReference,
} from "./semantic-knowledge-evidence.ts";
import { assessResearchSourceSafety } from "./semantic-knowledge-safety.ts";
import { SemanticKnowledgeRevalidation, type PreparedRevalidationSource } from "./semantic-knowledge-revalidation.ts";
import { SemanticKnowledgeAutonomousResearch } from "./semantic-knowledge-autonomous-research.ts";
import { SEMANTIC_INTERPRETATION_MAX_REQUEST_CLAIMS, SemanticKnowledgeInterpretation,
    semanticInterpretationProfileHash } from "./semantic-knowledge-interpretation.ts";

import type { ResearchActiveContextSnapshot } from "./research-active-context.ts";

export type SemanticHttpRequest = {
    researchActiveContexts?: Record<string, ResearchActiveContextSnapshot | null>;
    method: string; url: string; body?: unknown;
    characters: SemanticKnowledgeCharacter[];
    definitions: Record<string, { semanticInterpretationContext: string; interestProfileContext?: string }>;
};
export type SemanticHttpResponse = { status: number; body: unknown };
function response(status: number, body: unknown): SemanticHttpResponse { return { status, body }; }

function evidenceView(record: ReturnType<SemanticKnowledgeDatabase["evidence"]>, sourceSafety?: ReturnType<SemanticKnowledgeDatabase["sourceSafetyOrLegacyDefault"]>) {
    if (!record) return null;
    const sourceReference = parseEvidenceSourceReference(record.sourceReferenceJson);
    if (record.safetyState === "quarantined") {
        const { information: _hiddenInformation, ...auditRecord } = record;
        return { ...auditRecord, information: null, quarantinedContentHidden: true, sourceReference, sourceSafety: sourceSafety ?? null };
    }
    return { ...record, quarantinedContentHidden: false, sourceReference, sourceSafety: sourceSafety ?? null };
}

function referenceAuditSources(db: SemanticKnowledgeDatabase, runId: string) {
    return db.autonomousResearchSources(runId).map((entry) => ({ ...entry,
        referenceTrace: entry.sourceId ? db.source(entry.sourceId)?.referenceTrace ?? null : null,
    }));
}

/** v0.8.19.79: what a route is given: the request, where the store is, and the services made for this request. */
type SemanticContext = {
    request: SemanticHttpRequest; rootDir: string; signal?: AbortSignal; shouldYield?: () => boolean;
    research: SemanticKnowledgeResearchIngestion; revalidation: SemanticKnowledgeRevalidation;
    interpretation: SemanticKnowledgeInterpretation; autonomousResearch: SemanticKnowledgeAutonomousResearch;
};
type Body = Record<string, unknown>;
const bodyOf = (request: SemanticHttpRequest): Body => request.body as Body;
const trimmed = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const textOrNull = (value: unknown): string | null => (typeof value === "string" ? value : null);
/** A limit from a query or a body: whole, within 1..max, or the fallback when it is not a number. */
function limitOf(raw: unknown, max: number, fallback: number): number {
    const value = Number(raw);
    return Number.isFinite(value) ? Math.max(1, Math.min(max, Math.trunc(value))) : fallback;
}
/** The Character of `characterId` (an error when there is none). */
function knownCharacter(request: SemanticHttpRequest, characterId: string): SemanticKnowledgeCharacter {
    const character = request.characters.find((item) => item.id === characterId);
    if (!character) throw new Error(`Unknown characterId: ${characterId || "(blank)"}`);
    return character;
}
/** The Character of `characterId`, which must keep a persistent Semantic Knowledge. */
function eligibleCharacter(request: SemanticHttpRequest, characterId: string): SemanticKnowledgeCharacter {
    const character = knownCharacter(request, characterId);
    if (!semanticKnowledgeEligible(character)) throw new Error(`Character ${characterId} is not eligible for persistent Semantic Knowledge.`);
    return character;
}
const queryUrl = (request: SemanticHttpRequest): URL => new URL(request.url, "http://127.0.0.1");
const queryCharacterId = (url: URL): string => url.searchParams.get("characterId")?.trim() || "";
/** Runs `use` on the Character's store, closed afterwards. */
function withDb<T>(characterId: string, rootDir: string, options: { readOnly: boolean } | undefined, use: (db: SemanticKnowledgeDatabase) => T): T {
    const db = new SemanticKnowledgeDatabase(characterId, rootDir, options);
    try { return use(db); } finally { db.close(); }
}
const sourcesWithSafety = <T extends { sourceId: string }>(db: SemanticKnowledgeDatabase, items: T[]) => items.map((item) => ({ ...item, source: db.source(item.sourceId), sourceSafety: db.sourceSafetyOrLegacyDefault(item.sourceId) }));

function getEvidence({ request, rootDir }: SemanticContext): SemanticHttpResponse {
    const url = queryUrl(request);
    const characterId = queryCharacterId(url);
    eligibleCharacter(request, characterId);
    const sourceId = url.searchParams.get("sourceId")?.trim() || null;
    const limit = limitOf(url.searchParams.get("limit") ?? "100", 500, 100);
    return withDb(characterId, rootDir, { readOnly: true }, (db) => {
        const evidence = db.listEvidence(limit, sourceId).map((record) => evidenceView(record, db.sourceSafetyOrLegacyDefault(record.sourceId)));
        return response(200, { characterId, evidence });
    });
}

type EvidenceInput = { prepared: PreparedResearchSource; sourceReference: EvidenceSourceReference };
async function attachmentEvidence(rawSource: Body, information: string): Promise<EvidenceInput> {
    const attachmentId = trimmed(rawSource.attachmentId);
    if (!attachmentId) throw new Error("Attachment Evidence requires attachmentId.");
    const attachment = await loadAttachment(attachmentId);
    const sourceReference: EvidenceSourceReference = { kind: "attachment", ...await attachmentEvidenceLocation(attachmentId) };
    return { sourceReference, prepared: { sourceType: "attachment", locator: `attachment:${attachmentId}`, title: attachment.ref.name,
        content: information.trim() || attachment.text, metadata: { evidenceReference: sourceReference, untrustedSource: true } } };
}
function webEvidence(rawSource: Body, information: string): EvidenceInput {
    const url = trimmed(rawSource.url);
    let parsedUrl: URL;
    try { parsedUrl = new URL(url); } catch { throw new Error("Web Evidence requires a valid http/https URL."); }
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") throw new Error("Web Evidence requires a valid http/https URL.");
    return { prepared: { sourceType: "web", locator: parsedUrl.toString(), title: textOrNull(rawSource.title),
        capturedAt: typeof rawSource.capturedAt === "string" ? rawSource.capturedAt : new Date().toISOString(), content: information,
        metadata: { archivedUrl: textOrNull(rawSource.archivedUrl), untrustedSource: true } },
        sourceReference: { kind: "other", locator: url } }; // replaced by immutable snapshot below
}
function systemEvidence(rawSource: Body, information: string): EvidenceInput {
    const eventId = typeof rawSource.eventId === "string" ? rawSource.eventId.trim().slice(0, 500) : "";
    const eventType = typeof rawSource.eventType === "string" ? rawSource.eventType.trim().slice(0, 200) : "";
    if (!eventId || !eventType) throw new Error("System Evidence requires eventId and eventType.");
    const sourceReference: EvidenceSourceReference = { kind: "system", eventId, eventType, appVersion: typeof rawSource.appVersion === "string" ? rawSource.appVersion.trim().slice(0, 100) : null };
    return { sourceReference, prepared: { sourceType: "manual" as PreparedResearchSource["sourceType"], locator: `system:${eventId}`, title: eventType, content: information, metadata: { evidenceReference: sourceReference } } };
}
function conversationEvidence(rawSource: Body, information: string): EvidenceInput {
    const chatId = typeof rawSource.chatId === "string" ? rawSource.chatId.trim().slice(0, 500) : "";
    const messageIds = Array.isArray(rawSource.messageIds) ? rawSource.messageIds.map((item) => String(item).trim().slice(0, 500)).filter(Boolean).slice(0, 100) : [];
    if (!chatId || messageIds.length === 0) throw new Error("Conversation Evidence requires chatId and messageIds.");
    const messageHashes = Array.isArray(rawSource.messageHashes)
        ? rawSource.messageHashes.map((item) => String(item).trim()).filter((item) => /^[a-f0-9]{64}$/u.test(item)).slice(0, 100)
        : undefined;
    const sourceReference: EvidenceSourceReference = { kind: "conversation", chatId, messageIds, ...(messageHashes?.length ? { messageHashes } : {}) };
    return { sourceReference, prepared: { sourceType: "manual" as PreparedResearchSource["sourceType"], locator: `conversation:${chatId}:${messageIds.join(",")}`, title: "Conversation Evidence",
        content: information, metadata: { evidenceReference: sourceReference } } };
}
function otherEvidence(rawSource: Body, information: string): EvidenceInput {
    const locator = typeof rawSource.locator === "string" ? rawSource.locator.trim().slice(0, 2000) : "";
    if (!locator) throw new Error("Other Evidence requires locator.");
    const sourceReference: EvidenceSourceReference = { kind: "other", locator };
    return { sourceReference, prepared: { sourceType: "other", locator, title: textOrNull(rawSource.title), content: information, metadata: { evidenceReference: sourceReference, untrustedSource: true } } };
}
const EVIDENCE_KINDS: Record<string, (rawSource: Body, information: string) => EvidenceInput | Promise<EvidenceInput>> = {
    attachment: attachmentEvidence, web: webEvidence, system: systemEvidence, conversation: conversationEvidence, other: otherEvidence,
};
/** How the Evidence was come by and whose report it is (the defaults by its kind), checked. */
function evidenceBasis(body: Body, kind: string): { acquisitionBasis: EvidenceAcquisitionBasis; reportRelation: EvidenceReportRelation } {
    const acquisitionBasis = (typeof body.acquisitionBasis === "string" ? body.acquisitionBasis : (
        kind === "system" ? "system_recorded" : kind === "conversation" ? "co_present" : "external_source"
    )) as EvidenceAcquisitionBasis;
    const reportRelation = (typeof body.reportRelation === "string" ? body.reportRelation : "not_applicable") as EvidenceReportRelation;
    if (!["system_recorded", "co_present", "external_source"].includes(acquisitionBasis)) throw new Error("Evidence acquisitionBasis must be system_recorded, co_present, or external_source.");
    if (!["self_reported", "participant_reported", "not_applicable"].includes(reportRelation)) throw new Error("Evidence reportRelation must be self_reported, participant_reported, or not_applicable.");
    return { acquisitionBasis, reportRelation };
}
async function postEvidence({ request, rootDir }: SemanticContext): Promise<SemanticHttpResponse> {
    const body = bodyOf(request);
    const characterId = trimmed(body.characterId);
    eligibleCharacter(request, characterId);
    if (!body.source || typeof body.source !== "object") throw new Error("Evidence source is required.");
    const rawSource = body.source as Body;
    const kind = trimmed(rawSource.kind);
    const build = Object.hasOwn(EVIDENCE_KINDS, kind) ? EVIDENCE_KINDS[kind]! : null;
    if (!build) throw new Error("Evidence source kind must be attachment, web, system, conversation, or other.");
    let { prepared, sourceReference } = await build(rawSource, typeof body.information === "string" ? body.information : "");
    const information = prepared.content.replace(/\r\n?/gu, "\n").trim();
    if (!information) throw new Error("Evidence information is required.");
    // v0.8.23.4.1 (T87): of any length (until then over 200,000 characters was refused); an Evidence save calls no model: it keeps the text whole and checks its safety
    prepared = { ...prepared, content: information };
    const { acquisitionBasis, reportRelation } = evidenceBasis(body, kind);
    prepared.metadata = kind === "web"
        ? { ...prepared.metadata, acquisitionBasis, reportRelation }
        : { ...prepared.metadata, acquisitionBasis, reportRelation, evidenceReference: sourceReference };
    return withDb(characterId, rootDir, undefined, (db) => savedEvidence(db, { rootDir, characterId, prepared, information }));
}
/** The Evidence kept (its source found or made, its safety assessed); a save that failed is queued for a retry (503). */
function savedEvidence(db: SemanticKnowledgeDatabase, { rootDir, characterId, prepared, information }: { rootDir: string; characterId: string; prepared: PreparedResearchSource; information: string }): SemanticHttpResponse {
    const contentHash = createHash("sha256").update(information, "utf8").digest("hex");
    let source = db.findSource(prepared.sourceType, prepared.locator, contentHash);
    if (!source) {
        source = db.createSource({ sourceType: prepared.sourceType, locator: prepared.locator, title: prepared.title,
            capturedAt: prepared.capturedAt ?? new Date().toISOString(), contentHash, metadataJson: JSON.stringify(prepared.metadata ?? {}) });
    }
    const sourceSafety = assessResearchSourceSafety(information, { title: prepared.title, locator: prepared.locator });
    db.recordSourceSafetyAssessment(source.id, { ...sourceSafety, contentHash });
    let evidence;
    try { evidence = recordPreparedResearchEvidence({ db, rootDir, characterId, sourceId: source.id, source: prepared, sourceSafety }); }
    catch (error) {
        if (!isEvidenceSaveFailure(error)) throw error;
        const retryId = evidenceSaveRetries(rootDir).enqueue({ characterId, sourceId: source.id, source: prepared, operation: "evidence" }, error);
        return response(503, { characterId, sourceId: source.id, status: "failed", retryId, error: error instanceof Error ? error.message : String(error) });
    }
    return response(201, { characterId, source,
        sourceSafety: { ...db.sourceSafetyOrLegacyDefault(source.id), safetyState: safetyStateFromSourceSafety(sourceSafety) },
        evidence: evidenceView(evidence, db.sourceSafetyOrLegacyDefault(source.id)) });
}

function getAutonomousResearch({ request, rootDir }: SemanticContext): SemanticHttpResponse {
    const url = queryUrl(request);
    const characterId = queryCharacterId(url);
    eligibleCharacter(request, characterId);
    const runId = url.searchParams.get("runId")?.trim() || "";
    const limit = limitOf(url.searchParams.get("limit") ?? "50", 200, 50);
    return withDb(characterId, rootDir, { readOnly: true }, (db) => {
        if (runId) {
            const run = db.autonomousResearchRun(runId);
            if (!run) throw new Error(`Unknown Autonomous Research runId: ${runId}`);
            return response(200, { characterId, run, interestFeedback: db.researchInterest(runId), sources: referenceAuditSources(db, runId) });
        }
        const runs = db.listAutonomousResearchRuns(limit).map((run) => ({ ...run, interestFeedback: db.researchInterest(run.id), sources: referenceAuditSources(db, run.id) }));
        return response(200, { characterId, runs });
    });
}
async function postAutonomousResearch({ request, rootDir, signal, shouldYield, autonomousResearch }: SemanticContext): Promise<SemanticHttpResponse> {
    const body = bodyOf(request);
    const characterId = trimmed(body.characterId);
    const character = eligibleCharacter(request, characterId);
    const definition = request.definitions[characterId];
    if (!definition) throw new Error(`Character definition ${characterId} is unavailable.`);
    const result = await autonomousResearch.run({
        character,
        activeContext: request.researchActiveContexts?.[characterId] ?? null,
        shouldYield,
        characterContext: definition.semanticInterpretationContext,
        interestProfileContext: definition.interestProfileContext,
        claimId: typeof body.claimId === "string" ? body.claimId.trim() : null,
        topic: textOrNull(body.topic),
        force: body.force === true,
        maxSources: typeof body.maxSources === "number" ? body.maxSources : undefined,
        providerCallBudget: typeof body.providerCallBudget === "number" ? body.providerCallBudget : undefined,
        signal,
    });
    const status = result.status === "failed" ? 422 : result.status === "partial" ? 207 : result.status === "complete" ? 201 : 200;
    // Read only existing audit rows for failed/partial outcomes. Do not create a DB or start another Worker.
    logResearchOutcomeDetails(result, status, (runId) => withDb(characterId, rootDir, { readOnly: true }, (db) => db.autonomousResearchSources(runId)));
    return response(status, result);
}

const CLAIM_STATUSES = new Set<KnowledgeClaimStatus>(["unverified", "supported", "contradicted", "retracted", "superseded", "held"]);
function getClaims({ request, rootDir }: SemanticContext): SemanticHttpResponse {
    const url = queryUrl(request);
    const characterId = queryCharacterId(url);
    eligibleCharacter(request, characterId);
    const claimId = url.searchParams.get("claimId")?.trim() || "";
    const limit = limitOf(url.searchParams.get("limit") ?? "100", 500, 100);
    const statusValue = url.searchParams.get("status")?.trim() || "";
    const status = CLAIM_STATUSES.has(statusValue as KnowledgeClaimStatus) ? statusValue as KnowledgeClaimStatus : undefined;
    return withDb(characterId, rootDir, { readOnly: true }, (db) => (claimId ? claimDetail(db, characterId, claimId) : claimList(db, characterId, limit, status)));
}
function claimDetail(db: SemanticKnowledgeDatabase, characterId: string, claimId: string): SemanticHttpResponse {
    const claim = db.claim(claimId);
    const currentRevision = db.currentRevision(claimId);
    if (!claim || !currentRevision) throw new Error(`Unknown claimId: ${claimId}`);
    const history = db.claimHistory(claimId).map((revision) => ({ ...revision, claimState: claimStateFromStatus(revision.status), sources: sourcesWithSafety(db, db.revisionSources(revision.id)) }));
    return response(200, {
        characterId, claim, claimState: claimStateFromStatus(claim.status), currentRevision,
        verification: db.verificationSummary(claimId),
        assessment: db.currentClaimAssessment(claimId),
        assessmentHistory: db.claimAssessmentHistory(claimId),
        relationsFrom: db.claimRelationsFrom(claimId),
        relationsTo: db.claimRelationsTo(claimId),
        history,
        revalidationHistory: db.revalidationHistory(claimId).map((entry) => ({ run: entry.run, sources: sourcesWithSafety(db, entry.sources) })),
        interpretation: db.currentInterpretationRevision(claimId),
        interpretationHistory: db.interpretationHistory(claimId),
    });
}
function claimList(db: SemanticKnowledgeDatabase, characterId: string, limit: number, status: KnowledgeClaimStatus | undefined): SemanticHttpResponse {
    const claims = db.listClaims(limit, status).map((entry) => ({
        ...entry,
        claimState: claimStateFromStatus(entry.claim.status),
        verification: db.verificationSummary(entry.claim.id),
        assessment: db.currentClaimAssessment(entry.claim.id),
        relationsFrom: db.claimRelationsFrom(entry.claim.id),
        relationsTo: db.claimRelationsTo(entry.claim.id),
        interpretation: db.currentInterpretationRevision(entry.claim.id),
        sources: sourcesWithSafety(db, db.revisionSources(entry.currentRevision.id)),
    }));
    return response(200, { characterId, claims });
}

/**
 * The sources of a research task or a revalidation, checked (attachment, web or document). `word` names them in the messages
 * ("research" / "revalidation"); `purpose` is added to a revalidation's metadata.
 */
async function explicitSources(raw: unknown, word: "research" | "revalidation", purpose: Record<string, unknown>): Promise<PreparedResearchSource[]> {
    if (!Array.isArray(raw) || raw.length < 1) throw new Error(`sources must contain at least one ${word} source.`);
    if (raw.length > MAX_RESEARCH_TASK_SOURCES) throw new Error(`Too many ${word} sources (max ${MAX_RESEARCH_TASK_SOURCES}).`);
    const sources: PreparedResearchSource[] = [];
    for (const item of raw) {
        if (!item || typeof item !== "object") throw new Error(`Each ${word} source must be an object.`);
        sources.push(await explicitSource(item as Body, word, purpose));
    }
    return sources;
}
/** v0.8.23.4.1 (R24: explicitSource, 14, by kind): a web page given with its content. */
function explicitWebSource(item: Body, word: "research" | "revalidation", purpose: Record<string, unknown>): PreparedResearchSource {
    let url: URL;
    try { url = new URL(trimmed(item.url)); } catch { throw new Error(`web ${word} source requires a valid http/https url.`); }
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`web ${word} source requires a valid http/https url.`);
    const content = typeof item.content === "string" ? item.content : "";
    return { sourceType: "web", locator: url.toString(), title: textOrNull(item.title), capturedAt: textOrNull(item.capturedAt), content,
        metadata: { retrieval: "explicit-web-source", untrustedSource: true, ...purpose, archivedUrl: textOrNull(item.archivedUrl) } };
}
async function explicitSource(item: Body, word: "research" | "revalidation", purpose: Record<string, unknown>): Promise<PreparedResearchSource> {
    const kind = trimmed(item.kind);
    // v0.8.23.4.1 (T87): content of any length; research and revalidation read it in chunks (until then over 200,000 characters was refused)
    if (kind === "attachment") {
        const attachmentId = trimmed(item.attachmentId);
        if (!attachmentId) throw new Error(`attachment ${word} source requires attachmentId.`);
        const attachment = await loadAttachment(attachmentId);
        const evidenceReference = { kind: "attachment" as const, ...await attachmentEvidenceLocation(attachmentId) };
        return { sourceType: "attachment", locator: `attachment:${attachment.ref.id}`, title: attachment.ref.name, content: attachment.text,
            metadata: { attachmentId: attachment.ref.id, mimeType: attachment.ref.mimeType, size: attachment.ref.size, untrustedSource: true, ...purpose, evidenceReference } };
    }
    if (kind === "web") return explicitWebSource(item, word, purpose);
    if (kind === "document") {
        const title = trimmed(item.title);
        const content = typeof item.content === "string" ? item.content : "";
        const locator = typeof item.locator === "string" && item.locator.trim() ? item.locator.trim() : `document:${title || "untitled"}`;
        if (!title) throw new Error(`document ${word} source requires title.`);
        return { sourceType: "other", locator, title, capturedAt: textOrNull(item.capturedAt), content, metadata: { document: true, untrustedSource: true, ...purpose } };
    }
    throw new Error(`${word} source kind must be attachment, web, or document.`);
}
async function postResearchTasks({ request, research, interpretation }: SemanticContext): Promise<SemanticHttpResponse> {
    const body = bodyOf(request);
    const characterId = trimmed(body.characterId);
    const character = knownCharacter(request, characterId);
    const sources = await explicitSources(body.sources, "research", {});
    const result = await research.ingestTask({ character, topic: textOrNull(body.topic), sources });
    const definition = request.definitions[characterId];
    let interpretations = null;
    if (definition && result.claimIds.length > 0) {
        interpretations = await interpretation.refreshClaims({ character, characterContext: definition.semanticInterpretationContext, claimIds: result.claimIds, reason: "research-ingestion-v0.6.4" });
    }
    return response(result.status === "failed" ? 422 : 201, { ...result, interpretations });
}
async function postRevalidations({ request, revalidation, interpretation }: SemanticContext): Promise<SemanticHttpResponse> {
    const body = bodyOf(request);
    const characterId = trimmed(body.characterId);
    const claimId = trimmed(body.claimId);
    const character = knownCharacter(request, characterId);
    if (!claimId) throw new Error("claimId is required.");
    const sources: PreparedRevalidationSource[] = await explicitSources(body.sources, "revalidation", { purpose: "revalidation" });
    const result = await revalidation.revalidate({ character, claimId, sources });
    const definition = request.definitions[characterId];
    const interpretations = definition && result.status !== "failed"
        ? await interpretation.refreshClaims({ character, characterContext: definition.semanticInterpretationContext, claimIds: [claimId], reason: "revalidation-v0.6.4" })
        : null;
    return response(result.status === "failed" ? 422 : 201, { ...result, interpretations });
}

function postLifecycle({ request, rootDir }: SemanticContext): SemanticHttpResponse {
    const body = bodyOf(request);
    const characterId = trimmed(body.characterId);
    const claimId = trimmed(body.claimId);
    const action = trimmed(body.action);
    const replacementClaimId = trimmed(body.replacementClaimId);
    const reason = typeof body.reason === "string" ? body.reason.trim() : ""; // v0.8.23.4.1 (T87, R27): whole (until then cut at 2,000 characters)
    eligibleCharacter(request, characterId);
    if (!claimId) throw new Error("claimId is required.");
    if (action !== "retract" && action !== "supersede") throw new Error("action must be retract or supersede.");
    if (!reason) throw new Error("reason is required for Claim lifecycle changes.");
    return withDb(characterId, rootDir, { readOnly: false }, (db) => {
        const claim = db.claim(claimId);
        const currentRevision = db.currentRevision(claimId);
        if (!claim || !currentRevision) throw new Error(`Unknown claimId: ${claimId}`);
        if (claim.status === "retracted" || claim.status === "superseded") throw new Error(`Claim ${claimId} is already ${claim.status}.`);
        if (action === "supersede") checkReplacement(db, claimId, replacementClaimId);
        const previousRevisionId = currentRevision.id;
        const revised = db.reviseClaim(claimId, { status: action === "retract" ? "retracted" : "superseded", reason: `research-safety-v0.6.5 ${action}: ${reason}` });
        db.copyRevisionSources(previousRevisionId, revised.currentRevisionId);
        if (action === "supersede") db.addClaimRelation(claimId, replacementClaimId, "superseded_by", reason);
        const assessment = db.recordClaimAssessment(claimId, `research-safety-v0.6.5 ${action}`);
        return response(200, { characterId, claim: db.claim(claimId), currentRevision: db.currentRevision(claimId), assessment,
            relationsFrom: db.claimRelationsFrom(claimId), relationsTo: db.claimRelationsTo(claimId) });
    });
}
function checkReplacement(db: SemanticKnowledgeDatabase, claimId: string, replacementClaimId: string): void {
    if (!replacementClaimId) throw new Error("replacementClaimId is required when action=supersede.");
    if (replacementClaimId === claimId) throw new Error("A Claim cannot supersede itself.");
    if (!db.claim(replacementClaimId)) throw new Error(`Unknown replacementClaimId: ${replacementClaimId}`);
}

async function postInterpretations({ request, rootDir, interpretation }: SemanticContext): Promise<SemanticHttpResponse> {
    const body = bodyOf(request);
    const characterId = trimmed(body.characterId);
    const character = eligibleCharacter(request, characterId);
    const definition = request.definitions[characterId];
    if (!definition) throw new Error(`Character ${characterId} is not loaded.`);
    const claimId = trimmed(body.claimId);
    const limit = limitOf(body.limit ?? 24, SEMANTIC_INTERPRETATION_MAX_REQUEST_CLAIMS, 24);
    const claimIds = withDb(characterId, rootDir, { readOnly: false }, (db) => {
        if (claimId) {
            if (!db.claim(claimId)) throw new Error(`Unknown claimId: ${claimId}`);
            return [claimId];
        }
        const expectedProfileHash = semanticInterpretationProfileHash(definition.semanticInterpretationContext);
        return db.listRecallableClaims(5000)
            .filter((entry) => {
                const current = db.currentInterpretationRevision(entry.claim.id);
                return body.force === true || !current || current.basedOnClaimRevisionId !== entry.currentRevision.id || current.characterProfileHash !== expectedProfileHash;
            })
            .slice(0, limit)
            .map((entry) => entry.claim.id);
    });
    const result = await interpretation.refreshClaims({ character, characterContext: definition.semanticInterpretationContext, claimIds,
        force: body.force === true, reason: claimId ? "explicit-refresh-v0.6.4" : "backfill-v0.6.4" });
    return response(result.status === "failed" ? 422 : 201, result);
}

/** v0.8.19.79: the endpoints, tried in this order (a GET by the start of its URL, a POST by the whole URL). */
const SEMANTIC_ROUTES: ReadonlyArray<{ method: "GET" | "POST"; url: string; handle: (context: SemanticContext) => SemanticHttpResponse | Promise<SemanticHttpResponse> }> = [
    { method: "GET", url: "/api/semantic-knowledge/evidence", handle: getEvidence },
    { method: "POST", url: "/api/semantic-knowledge/evidence", handle: postEvidence },
    { method: "GET", url: "/api/semantic-knowledge/autonomous-research", handle: getAutonomousResearch },
    { method: "POST", url: "/api/semantic-knowledge/autonomous-research", handle: postAutonomousResearch },
    { method: "GET", url: "/api/semantic-knowledge/claims", handle: getClaims },
    { method: "POST", url: "/api/semantic-knowledge/research-tasks", handle: postResearchTasks },
    { method: "POST", url: "/api/semantic-knowledge/revalidations", handle: postRevalidations },
    { method: "POST", url: "/api/semantic-knowledge/claims/lifecycle", handle: postLifecycle },
    { method: "POST", url: "/api/semantic-knowledge/interpretations", handle: postInterpretations },
];

/**
 * Invoked inside a Worker only; the HTTP thread validates mutation authorization first. v0.8.19.79 (the complexity
 * report's top ten to a complexity of 20 or less; 232 until 0.8.19.78): each endpoint a function of its own
 * (SEMANTIC_ROUTES); what each checks, does and answers is as before.
 */
export async function executeSemanticHttpRequest(
    request: SemanticHttpRequest, rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR, signal?: AbortSignal,
    shouldYield?: () => boolean,
): Promise<SemanticHttpResponse> {
    const context: SemanticContext = { request, rootDir, signal, shouldYield,
        research: new SemanticKnowledgeResearchIngestion({ rootDir }),
        revalidation: new SemanticKnowledgeRevalidation({ rootDir }),
        interpretation: new SemanticKnowledgeInterpretation({ rootDir }),
        // v0.8.13.53: scheduled research is the Character's own research loop (research-loop.ts).
        autonomousResearch: new SemanticKnowledgeAutonomousResearch({ rootDir, researchLoop: true }) };
    const route = SEMANTIC_ROUTES.find((item) => request.method === item.method && (item.method === "GET" ? request.url?.startsWith(item.url) : request.url === item.url));
    if (route) return route.handle(context);
    return response(404, { error: "Unknown Semantic Knowledge endpoint" });
}
