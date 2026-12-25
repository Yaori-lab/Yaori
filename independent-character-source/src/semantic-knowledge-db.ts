import { pageKindOf, readableForCheck, sourcePageKind, type ResearchPageKind } from "./research-page-kind.ts";
import type { ResearchInterestReport, ResearchInterestApplication } from "./research-interest-state.ts";
import { setTimeout as delay } from "node:timers/promises";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { canonicalReferenceUrl, isBibliographicIndex, readReferenceTrace, referenceTraceOf, sourceOriginGroups, sourceReferenceTrace, sourceSite, type LineageNote, type SourceReferenceTrace } from "./research-source-provenance.ts";
import { detailedDiagnostic } from "./detailed-diagnostics.ts";
import { sourceMetadata, withMetadataOf } from "./source-metadata.ts";
import { ownText } from "./own-reason.ts";
import { requiredColumn, storedAnyJson, storedColumn, storedObjects, storedStrings } from "./stored-column.ts";
import { storedObject, storedOneOf, storedShape } from "./stored-file.ts";
import { claimKey, sameText, textFingerprint, titleKey, urlKey, workAliases, workIdentifiers, type TextFingerprint, type WorkIdentifiers } from "./research-identity.ts";
import {
    parseEvidenceSourceReference, storedSourceReference, type ClaimState, type EvidenceAcquisitionBasis, type EvidencePreservation, type EvidenceReportRelation, type SafetyState,
} from "./semantic-knowledge-evidence.ts";

/**
 * v0.8.15.131 (schema 11: what the AI model's details say applies to every vector search): a claim revision's
 * vectors are in knowledge_claim_embeddings, one per kind of Embedding model (openai, google, openai-compatible), as
 * Long-term Memory has had since v0.8.15.40; with several models every kind is kept and searched. The vector columns
 * of knowledge_claim_revisions (one model only) are no longer read or written; the vectors in them are moved by
 * the migration tool outside the product (yaori-owner-migration-0.8.15.131).
 * v0.8.15.138 (schema 12: the vectors are kept per model and dimensions): one per kind, model and dimensions asked for
 * (requested_dimensions, 0: the model's own), so another model or number of dimensions keeps its own vectors and the
 * former ones stay (before: one per kind, which another model overwrote).
 * v0.8.20.0: a store of another schema is not opened and not converted (an error); the tables are made in their
 * present shape at once.
 */
export const SEMANTIC_KNOWLEDGE_SCHEMA_VERSION = 12;
/** v0.8.13.53: whether a Claim names its subject (a capitalised name inside the sentence, a year, a katakana or kanji term). */
function namesItsSubject(text: string): boolean {
    const value = text.normalize("NFKC");
    return /(?:^|[^\d])(?:1[5-9]|20)\d{2}(?!\d)/u.test(value) || /(?:\S\s+|[(（「『"'])\p{Lu}[\p{Ll}\p{Lu}]+/u.test(value)
        || /[\u30a1-\u30fa\u30fc]{3,}/u.test(value) || /[\u4e00-\u9fff]{2,}[\u30a1-\u30fa\u4e00-\u9fff]*(?:氏|教授|博士|大学|病院|学会|論文|書|誌)/u.test(value);
}
export type ResearchNotebookRecord = { id: string; question: string; originKind: string; originRef: string | null;
    status: "open" | "answered" | "set-aside"; createdAt: string; updatedAt: string; lastWorkedAt: string | null };
function notebookRow(row: Record<string, unknown>): ResearchNotebookRecord {
    return { id: String(row.id), question: String(row.question), originKind: String(row.origin_kind), originRef: row.origin_ref == null ? null : String(row.origin_ref),
        status: String(row.status) as ResearchNotebookRecord["status"], createdAt: String(row.created_at), updatedAt: String(row.updated_at),
        lastWorkedAt: row.last_worked_at == null ? null : String(row.last_worked_at) };
}
const SEMANTIC_LEXICAL_FTS_VERSION = 1;
export const DEFAULT_SEMANTIC_KNOWLEDGE_DIR = path.resolve("data/memory");

import type { CognitionOverrides } from "./cognition.ts";

export type SemanticKnowledgeCharacter = {
    cognition?: CognitionOverrides;
    id: string;
    sex?: string;
    webSearch?: boolean;
    lineage?: { forkedFrom: string; forkedAt: string; sharedExperience?: boolean } | null;
    /**
     * T132: the memory of the persona unit in front of its mind (character.ts frontMemoryOf; none: the card's own). Its research adds
     * Claims to that memory and its recall reads that memory's Claims (knowledge_claim_memories).
     */
    memory?: string;
    /** T132: the memories its recall reads ('': the card's own; character.ts semanticMemoryOf). Absent: `memory` alone (none: the card's own). */
    reads?: string[];
    /** T132 (R27): the memories of their own its card lists now (persona.ts liveMemories); a Claim known only in others is the card's own. */
    live?: string[];
};

export type KnowledgeSourceType = "web" | "attachment" | "manual" | "import" | "other";
export type KnowledgeClaimStatus = "unverified" | "supported" | "contradicted" | "retracted" | "superseded" | "held";
export type KnowledgeEvidenceStance = "supports" | "contradicts" | "mentions";

export type KnowledgeEvidenceInsert = {
    sourceId: string;
    information: string;
    acquisitionBasis: EvidenceAcquisitionBasis;
    reportRelation: EvidenceReportRelation;
    preservation: EvidencePreservation;
    sourceReferenceJson: string;
    safetyState: SafetyState;
};

export type KnowledgeEvidenceRecord = KnowledgeEvidenceInsert & {
    id: string;
    contentHash: string;
    createdAt: string;
};

export type KnowledgeSourceInsert = {
    sourceType: KnowledgeSourceType;
    locator?: string | null;
    title?: string | null;
    capturedAt?: string | null;
    contentHash?: string | null;
    metadataJson?: string | null;
};

export type KnowledgeSourceRecord = KnowledgeSourceInsert & {
    id: string;
    createdAt: string;
    updatedAt: string;
    referenceTrace?: SourceReferenceTrace;
    archivedUrls?: string[]; // Resolved reference metadata, not a knowledge_sources column.
};

export type KnowledgeClaimInsert = {
    claimText: string;
    status?: KnowledgeClaimStatus;
    sourceId?: string | null;
    evidenceStance?: KnowledgeEvidenceStance;
    reason?: string | null;
    /** T132: the separate memory that learnt it (SemanticKnowledgeCharacter.memory; none: the card's own). */
    memory?: string;
};

export type KnowledgeClaimRevisionInput = {
    claimText?: string;
    status?: KnowledgeClaimStatus;
    sourceId?: string | null;
    evidenceStance?: KnowledgeEvidenceStance;
    reason?: string | null;
};

export type KnowledgeClaimRecord = {
    id: string;
    status: KnowledgeClaimStatus;
    currentRevisionId: string;
    createdAt: string;
    updatedAt: string;
};

export type KnowledgeClaimRevisionRecord = {
    id: string;
    claimId: string;
    revisionNo: number;
    claimText: string;
    status: KnowledgeClaimStatus;
    reason: string | null;
    supersedesRevisionId: string | null;
    createdAt: string;
};

export type SemanticClaimEmbeddingTarget = {
    claimId: string;
    revisionId: string;
    claimText: string;
};

/** v0.8.15.131: the kind and model of a vector (the key it is stored and looked for under; as Long-term Memory's). */
/** v0.8.15.138: and the dimensions asked for (0, or absent: the model's own). */
export type SemanticEmbeddingSlot = { provider: "openai" | "google" | "openai-compatible" | "sparse"; model: string; requestedDimensions?: number };
const SEMANTIC_EMBEDDING_PROVIDERS = new Set(["openai", "google", "openai-compatible", "sparse"]);
/** v0.8.15.143: a sparse model's weights are kept in their own table (created on opening; nothing to convert). */
/**
 * v0.8.15.143: a sparse model's weights are 8 bytes a token (0 tokens allowed); a vector 4 bytes a dimension.
 * v0.8.19.191: a sparse model with its dense vector stores it after the weights (float32 values; sparse-embedding.ts).
 */
function claimEmbeddingFits(sparse: boolean, dimensions: number, byteLength: number): boolean {
    if (!sparse) return dimensions > 0 && byteLength === dimensions * 4;
    return dimensions >= 0 && byteLength >= dimensions * 8 && (byteLength - dimensions * 8) % 4 === 0;
}
function claimEmbeddingTable(slot: { provider: string }): "knowledge_claim_embeddings" | "knowledge_claim_sparse" {
    return slot.provider === "sparse" ? "knowledge_claim_sparse" : "knowledge_claim_embeddings";
}
/** The key of a slot's vectors: kind, model, dimensions asked for. */
function slotKey(slot: SemanticEmbeddingSlot): [SemanticEmbeddingSlot["provider"], string, number] {
    const model = String(slot?.model ?? "").trim();
    const requested = Math.trunc(Number(slot?.requestedDimensions ?? 0));
    if (!SEMANTIC_EMBEDDING_PROVIDERS.has(String(slot?.provider)) || !model || !Number.isFinite(requested) || requested < 0) throw new Error("Embedding kind and model are required.");
    return [slot.provider, model, requested];
}

export type SemanticEmbeddedClaim = SemanticClaimEmbeddingTarget & {
    status: KnowledgeClaimStatus;
    embeddingModel: string;
    embeddingDimensions: number;
    embedding: Uint8Array;
};

export type SemanticClaimEmbeddingWrite = {
    revisionId: string;
    provider: SemanticEmbeddingSlot["provider"];
    model: string;
    /** v0.8.15.138: the dimensions asked for (0, or absent: the model's own). */
    requestedDimensions?: number;
    dimensions: number;
    embedding: Uint8Array;
    updatedAt: string;
};

export type SemanticKnowledgeStats = {
    schemaVersion: number;
    sourceCount: number;
    claimCount: number;
    revisionCount: number;
    evidenceCount: number;
    researchTaskCount: number;
    revalidationRunCount: number;
    revalidationEvidenceCount: number;
    interpretationCount: number;
    interpretationRevisionCount: number;
    sourceSafetyAssessmentCount: number;
    claimAssessmentCount: number;
    claimRelationCount: number;
    autonomousResearchRunCount: number;
    autonomousResearchSourceCount: number;
    sourceEvidenceCount: number;
};


export type ResearchSourceRiskLevel = "unknown" | "low" | "medium" | "high";

export type KnowledgeSourceSafetyRecord = {
    id: string;
    sourceId: string;
    contentHash: string | null;
    riskLevel: ResearchSourceRiskLevel;
    flags: string[];
    validationEligible: boolean;
    soleRecallEligible: boolean;
    assessorVersion: string;
    createdAt: string;
};

export type KnowledgeSourceSafetyInput = {
    contentHash?: string | null;
    riskLevel: Exclude<ResearchSourceRiskLevel, "unknown">;
    flags?: readonly string[];
    validationEligible: boolean;
    soleRecallEligible: boolean;
    assessorVersion: string;
};

export type ClaimConfidenceBand = "low" | "moderate" | "high";

export type KnowledgeClaimAssessmentRecord = {
    id: string;
    claimId: string;
    basedOnClaimRevisionId: string;
    status: KnowledgeClaimStatus;
    confidence: number;
    confidenceBand: ClaimConfidenceBand;
    independentSupportingOriginCount: number;
    contradictingOriginCount: number;
    highRiskSourceCount: number;
    lastVerifiedAt: string | null;
    reason: string | null;
    createdAt: string;
};

export type KnowledgeClaimRelationRecord = {
    fromClaimId: string;
    toClaimId: string;
    relationType: "superseded_by";
    reason: string | null;
    createdAt: string;
};

export type KnowledgeInterpretationAgreement = "agree" | "disagree" | "mixed" | "uncertain" | "neutral";

export type KnowledgeInterpretationRecord = {
    claimId: string;
    currentRevisionId: string;
    createdAt: string;
    updatedAt: string;
};

export type KnowledgeInterpretationRevisionRecord = {
    id: string;
    claimId: string;
    revisionNo: number;
    basedOnClaimRevisionId: string;
    agreement: KnowledgeInterpretationAgreement;
    confidence: number;
    rationale: string;
    priorHypothesis: string | null;
    updateSummary: string | null;
    openQuestions: string[];
    characterProfileHash: string;
    modelId: string | null;
    reason: string | null;
    supersedesRevisionId: string | null;
    createdAt: string;
};

export type KnowledgeInterpretationRevisionInput = {
    basedOnClaimRevisionId: string;
    agreement: KnowledgeInterpretationAgreement;
    confidence: number;
    rationale: string;
    priorHypothesis?: string | null;
    updateSummary?: string | null;
    openQuestions?: readonly string[];
    characterProfileHash: string;
    modelId?: string | null;
    reason?: string | null;
};

export type AutonomousResearchRunStatus = "pending" | "complete" | "partial" | "failed" | "skipped";
export type AutonomousResearchSeedKind = "claim" | "open-question" | "topic";
export type AutonomousResearchSourceStatus = "planned" | "fetched" | "ingested" | "skipped" | "failed";

export type AutonomousResearchRunRecord = {
    id: string;
    seedKey: string;
    seedKind: AutonomousResearchSeedKind;
    seedClaimId: string | null;
    seedText: string;
    startReason: string;
    searchQuery: string | null;
    searchModelId: string | null;
    status: AutonomousResearchRunStatus;
    providerCallBudget: number;
    providerCallsUsed: number;
    maxSources: number;
    fetchedSourceCount: number;
    researchTaskId: string | null;
    revalidationRunId: string | null;
    resultClaimCount: number;
    depth: number;
    stopReason: string | null;
    error: string | null;
    createdAt: string;
    updatedAt: string;
    completedAt: string | null;
};

export type AutonomousResearchSourceRecord = {
    runId: string;
    presentationOrder: number;
    url: string;
    title: string | null;
    status: AutonomousResearchSourceStatus;
    sourceId: string | null;
    fetchedChars: number;
    riskLevel: ResearchSourceRiskLevel | null;
    error: string | null;
    createdAt: string;
    completedAt: string | null;
};

export type ResearchTaskStatus = "pending" | "complete" | "partial" | "failed";
export type ResearchTaskSourceStatus = "pending" | "complete" | "failed" | "reused";

/**
 * v0.8.11.5: per-Source chunk progress of claim extraction. It survives a cadence pause/restart so the
 * next attempt continues after the last finished chunk (offset into the stored, normalized text) instead
 * of restarting at chunk 1. Removed when the Source completes.
 */
export type ResearchSourceProgressRecord = {
    sourceId: string;
    contentHash: string;
    processedChars: number;
    chunksDone: number;
    /** Attempts at the current chunk that ended without progress (a cadence pause is not counted). */
    attempts: number;
    status: "in-progress" | "failed";
    modelIds: string[];
    error: string | null;
    updatedAt: string;
};

export type ResearchTaskRecord = {
    id: string;
    topic: string | null;
    status: ResearchTaskStatus;
    sourceCount: number;
    claimCount: number;
    createdAt: string;
    updatedAt: string;
    completedAt: string | null;
};

export type ResearchTaskSourceRecord = {
    taskId: string;
    sourceId: string;
    presentationOrder: number;
    status: ResearchTaskSourceStatus;
    modelIdsJson: string | null;
    error: string | null;
    createdAt: string;
    completedAt: string | null;
};

export type RevalidationRunStatus = "pending" | "complete" | "partial" | "failed";
export type RevalidationSourceStatus = "pending" | "complete" | "failed" | "reused";
export type RevalidationVerdict = "supports" | "contradicts" | "mentions" | "insufficient";

export type RevalidationRunRecord = {
    id: string;
    claimId: string;
    baseRevisionId: string;
    status: RevalidationRunStatus;
    sourceCount: number;
    resultCount: number;
    createdAt: string;
    updatedAt: string;
    completedAt: string | null;
};

export type RevalidationSourceRecord = {
    runId: string;
    sourceId: string;
    presentationOrder: number;
    status: RevalidationSourceStatus;
    verdict: RevalidationVerdict | null;
    independent: boolean;
    /** v0.8.13.38: the Source is the original work the Claim describes or quotes (confirmation in the original, not corroboration). */
    primarySource?: boolean;
    rationale: string | null;
    modelId: string | null;
    error: string | null;
    createdAt: string;
    completedAt: string | null;
};

export type ClaimVerificationSummary = {
    claimId: string;
    claimText: string;
    supportingSources: string[];
    independentSupportingSources: string[];
    contradictingSources: string[];
    independentContradictingSources: string[];
    mentionSources: string[];
    insufficientSources: string[];
    derivedStatus: "unverified" | "supported" | "contradicted" | "held";
    confidence: number;
    confidenceBand: ClaimConfidenceBand;
    lastVerifiedAt: string | null;
    eligibleSupportingOriginCount: number;
    eligibleContradictingOriginCount: number;
    highRiskSourceCount: number;
    recallEligible: boolean;
    interpretationEligible: boolean;
    unknownIndependenceSources?: string[];
    /**
     * v0.8.13.38: how the support is made up. eligibleSupportingOriginCount (what confidence is computed from) is the sum of
     * the two: confirmation in the original work the Claim describes (counted once) and other sites that support it.
     */
    primarySourceConfirmed: boolean;
    primarySupportingSources: string[];
    independentSupportingSiteCount: number;
    /** v0.8.13.38: the Claim was checked against at least one usable Source (an unverified Claim then stands at 0.40, not 0.30). */
    checked: boolean;
    /** v0.8.13.40: the kinds of page the original work was confirmed on (full-text, abstract, ...). */
    primaryPageKinds: ResearchPageKind[];
    /** v0.8.13.40: the Claim is about a screen's own display (search or access-check screen); nothing confirms or supports it. */
    screenDisplay: boolean;
    /** v0.8.13.41: the kinds of page the Claim was learned from ("unknown": recorded before page kinds existed). */
    originPageKinds: ResearchPageKind[];
    /** v0.8.13.41: the page it was learned from also gave a Claim about a screen's own display (an error or notice). */
    originAlsoShowedScreen: boolean;
    /** v0.8.13.41: whether the page it was learned from showed the work's content (no: search/bibliographic/check screen). */
    originShowedWork: "yes" | "no" | "unknown";
    /** v0.8.13.42: the first supporting site was the first reading of the content (origin without content): not counted. */
    firstReading: boolean;
    firstReadingSourceId: string | null;
    /** v0.8.13.47: supports that were not counted, and why. */
    supportsNotCounted: SupportNotCounted[];
};

/**
 * v0.8.13.47 (asked for by a Character): a support not counted toward confidence. why: the checked page was not independent
 * of the original (LineageNote reasons), the same site or a reprint of another counted page ("same-site-as-checked",
 * "reprint-of-checked"), of the same lineage as the original work confirmed, or the first reading of the content.
 */
export type SupportNotCounted = {
    sourceId: string; locator: string | null;
    why: Exclude<LineageNote["reason"], "independent"> | "not-independent" | "same-site-as-checked" | "reprint-of-checked" | "same-work-as-checked" | "same-lineage-as-original" | "first-reading";
    with: string | null; evidence?: string; writtenOn?: "this" | "original" | "other";
    /** v0.8.13.49: the first reading was recognised by the evaluator (the original's page kind did not show it). */
    judgedByAi?: boolean;
};
type SourceIdentityExtra = { identifiers?: WorkIdentifiers; pdfSha256?: string | null; text?: string | null };
type SourceIdentityFacts = { aliases: string[]; pdfSha: string | null; titleKey: string | null; fingerprint: TextFingerprint | null };
/** A title joins works only when it is long enough to name one work and the page is about one work. */
function titleKeys(ownPage: boolean, title: string | null | undefined): { key: string | null; long: string | null } {
    const key = ownPage ? titleKey(title) : null;
    const long = key && (key.length >= 20 || (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(key) && key.length >= 8)) ? key : null;
    return { key, long };
}
/**
 * What a Source is known by (recordSourceIdentity): the aliases of the work it is (identifiers from its address, the
 * beginning of its text, its metadata and a bibliographic lookup; a long enough title), the hash of its original PDF, its
 * title's key and the fingerprint of its text. v0.8.22.34 (R10): its metadata by the one reader (metadata that could not
 * be read was "none" here, and the work's identifiers kept in it were not used).
 */
function sourceIdentityFacts(source: KnowledgeSourceRecord, fullText: string | null, extra: SourceIdentityExtra): SourceIdentityFacts {
    const metadata = sourceMetadata(source) ?? {};
    const kind = sourcePageKind(source);
    // An identifier printed in the text names the page's own work only on the work's own page (its full text, abstract
    // or bibliographic record). A news item, a blog or a review quoting a DOI is not that work.
    const ownPage = ["full-text", "abstract", "bibliographic"].includes(kind);
    const recorded = metadata.workIdentifiers && typeof metadata.workIdentifiers === "object" ? metadata.workIdentifiers as WorkIdentifiers : {};
    const ids: WorkIdentifiers = { ...workIdentifiers(source.locator, ownPage ? fullText : null), ...recorded, ...(extra.identifiers ?? {}) };
    const title = titleKeys(ownPage, source.title);
    const aliases = workAliases(ids);
    if (title.long) aliases.push(`title:${title.long}`);
    return { aliases, titleKey: title.key,
        pdfSha: extra.pdfSha256 ?? (typeof metadata.originalPdfSha256 === "string" ? metadata.originalPdfSha256 : null),
        // v0.8.13.54: the same text (a typo fixed, another printing, a mirror) at another address is the same work.
        fingerprint: readableForCheck(kind) ? textFingerprint(fullText) : null };
}
/** What an Evidence says of how it was acquired, reported, preserved and held, as it is given to createEvidence: one of the known kinds each. */
function checkEvidenceKinds(input: KnowledgeEvidenceInsert): void {
    if (!["system_recorded", "co_present", "external_source"].includes(input.acquisitionBasis)) throw new Error("Unsupported Evidence acquisitionBasis.");
    if (!["self_reported", "participant_reported", "not_applicable"].includes(input.reportRelation)) throw new Error("Unsupported Evidence reportRelation.");
    if (!["record_only", "local_snapshot", "local_original"].includes(input.preservation)) throw new Error("Unsupported Evidence preservation.");
    if (!["normal", "quarantined"].includes(input.safetyState)) throw new Error("Unsupported Evidence safetyState.");
}
/**
 * An Evidence's reference as it is given to createEvidence: the JSON of an object that says its kind, which is what its
 * reader reads back (semantic-knowledge-evidence.ts parseEvidenceSourceReference). v0.8.22.34: an object without a kind
 * was taken, and the reader refused it.
 */
function referenceInput(value: unknown): string {
    const given: unknown = JSON.parse(String(value ?? ""));
    try { return JSON.stringify(storedSourceReference(given)); } // the one shape of a reference (semantic-knowledge-evidence.ts)
    catch (error) { throw new Error(`Evidence sourceReferenceJson must be an object that says its kind (${error instanceof Error ? error.message : String(error)}).`); }
}
/** For the entry: the record of a run's interest as recordResearchInterest writes it (research-interest-state.ts ResearchInterestReport). */
const STORED_INTEREST_REPORT = storedShape<ResearchInterestReport>({ status: storedOneOf("evaluated", "skipped", "failed"), reason: "string", "proposal?": {}, "application?": {}, "haltFurtherTopics?": "boolean" });
/** A reference fetched again keeps the Source and the text it was found to point at before. */
function carryKnownTargets(trace: SourceReferenceTrace, old: SourceReferenceTrace): void {
    for (const link of trace.references) {
        const prior = old.references.find((r) => r.url === link.url && r.kind === link.kind && r.resolvedUrl === link.resolvedUrl);
        if (prior && link.status === "fetched") {
            link.targetSourceId ??= prior.targetSourceId;
            link.targetContentHash ??= prior.targetContentHash;
        }
    }
}
/** Whether two traces say the same but for when they were observed. */
function sameObservation(old: SourceReferenceTrace, trace: SourceReferenceTrace): boolean {
    const { observedAt: _oldTime, ...oldContent } = old;
    const { observedAt: _newTime, ...newContent } = trace;
    return JSON.stringify(oldContent) === JSON.stringify(newContent);
}
/** For the entry: a lineage note as it is written (attachRevalidationSource, setRevalidationSourceLineage): an object that says its reason. */
function storedLineageNote(value: unknown): LineageNote {
    const note = storedObject(value);
    if (typeof note.reason !== "string") throw new Error("\"reason\" is not a string");
    return note as unknown as LineageNote;
}
/** v0.8.22.34 (R10): knowledge_revalidation_sources.lineage_note; no note only when the column is NULL (it was "no note" for anything that could not be read). */
function parseLineageNote(value: unknown, runId: string, sourceId: string): LineageNote | null {
    return storedColumn(value, `knowledge_revalidation_sources.lineage_note of the run ${runId}, the Source ${sourceId}`, storedLineageNote);
}
/** How two checked pages were joined into one lineage: the same site, or a reprint (with the reprint line, where written). */
function joinedHow(a: KnowledgeSourceRecord | null, b: KnowledgeSourceRecord | null, sameWork = false): { why: "same-site-as-checked" | "reprint-of-checked" | "same-work-as-checked"; evidence?: string; writtenOn?: "this" | "other" } {
    // v0.8.13.53: two pages of one work (its DOI, PubMed, PMC or publisher page, another edition).
    if (sameWork) return { why: "same-work-as-checked" };
    if (a?.sourceType === "web" && b?.sourceType === "web" && sourceSite(a.locator) && sourceSite(a.locator) === sourceSite(b.locator)) return { why: "same-site-as-checked" };
    const urlOf = (s: KnowledgeSourceRecord | null) => canonicalReferenceUrl(String(s?.locator ?? ""));
    for (const [page, target, writtenOn] of [[a, b, "this"], [b, a, "other"]] as const) {
        for (const link of readReferenceTrace(page?.metadataJson)?.references ?? []) {
            if (link.kind !== "reprint") continue;
            if ([link.url, link.resolvedUrl].some((url) => url && url === urlOf(target))) return { why: "reprint-of-checked", evidence: link.evidence.slice(0, 300), writtenOn };
        }
    }
    return { why: "reprint-of-checked" };
}

/**
 * v0.8.13.38: a Claim about a search page's own display (hit or citation counts, "no articles matched") rather than about
 * the work or the world. Such displays change over time, so checking them is least worthwhile.
 * v0.8.13.41: also a site's own notices (enable cookies and reload, "saved to My Library", sign in, "AI answers may contain
 * mistakes"), found by a Character. New Claims of this kind are not extracted at all (by meaning, ingestion's extractor).
 * v0.8.13.40 (asked for by Characters): also what an access-check or error screen said (a Japanese notice that the system cannot process the request now
 * , a connection check). Such a Claim is a screen display: it is not offered for checking, and no check counts
 * as confirming or supporting it.
 */
/** v0.8.13.41: "1"; v0.8.13.41: "2" (site notices count as screen displays; where a Claim was learned from). */
// v0.8.13.42: "3" (the first reading is not counted); v0.8.13.47: "4" (supports not counted are recorded).

const ACCESS_SCREEN_CLAIM = /現在システムで処理を実行できません|処理を実行できません|接続(?:を|の)?(?:確認|検証)|アクセス(?:を|の)?(?:確認|拒否|制限)|ロボットでは(?:ない|ありません)|ボットでは(?:ない|ありません)|確認画面|reCAPTCHA|CAPTCHA|verify (?:that )?you are (?:a )?human|not a (?:ro)?bot|checking (?:your|the) (?:browser|connection)|connection (?:is being|was) (?:verified|checked)|unusual traffic|automated queries|access denied|enable javascript|can(?:no|')t process your request|unable to process your request|Cookie\s*(?:を|が)?(?:有効|許可|オン)|(?:enable|allow) cookies|cookies? (?:are|is|must be) (?:disabled|enabled|required)|再読み込み|reload (?:the|this) page|マイライブラリ|ライブラリに保存|保存されました|saved (?:to|in) (?:your |my )?library|サインイン(?:して|が必要|してください)|ログイン(?:して|が必要|してください)|sign in to (?:continue|access|view)|log in to (?:continue|access|view)|AI\s*(?:による|の)?(?:回答|要約|概要|生成)[^。]{0,30}(?:間違い|誤り)|(?:間違い|誤り)が含まれ(?:る|ている)?(?:こと|場合|可能性)|AI[- ](?:generated|overview|answers?|responses?)[^.]{0,40}(?:mistakes|errors|inaccura)|may (?:contain|include|make) (?:mistakes|errors)/iu;
const SEARCH_DISPLAY_CLAIM = /被引用|引用数|引用件数|検索結果|件の(?:記事|結果|論文)|見つかりません|該当(?:する)?(?:記事|論文|結果)?(?:は|が)?(?:ありません|なし)|ヒット(?:数|件)|cited by \d|citations?\s*[:：]?\s*\d|\d+\s+citations?|search results?|did not match any|no (?:articles|results|documents) (?:were )?found|results? (?:found|returned)/iu;
export function isSearchDisplayClaim(text: string): boolean {
    const value = String(text ?? "");
    return SEARCH_DISPLAY_CLAIM.test(value) || ACCESS_SCREEN_CLAIM.test(value);
}

function validateCharacterId(characterId: string): string {
    const id = String(characterId ?? "").trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/u.test(id) || id === "user") {
        throw new Error("Semantic Knowledge characterId is invalid.");
    }
    return id;
}

function normalizedOptional(value: string | null | undefined): string | null {
    if (value == null) return null;
    const result = String(value).trim();
    return result || null;
}

function validateIsoOrNull(value: string | null | undefined, label: string): string | null {
    const normalized = normalizedOptional(value);
    if (!normalized) return null;
    const millis = new Date(normalized).getTime();
    if (!Number.isFinite(millis)) throw new Error(`${label} must be a valid date/time.`);
    return new Date(millis).toISOString();
}

/**
 * A Source's metadata as it is given to createSource: nothing, or the JSON of an object, which is what its readers read
 * back (source-metadata.ts). v0.8.22.34: any JSON was taken, and metadata that was no object was "none" to every reader.
 */
function metadataInput(value: string | null | undefined): Record<string, unknown> | null {
    const normalized = normalizedOptional(value);
    const given: unknown = normalized ? JSON.parse(normalized) : null;
    if (given === null) return null;
    if (typeof given !== "object" || Array.isArray(given)) throw new Error("Source metadataJson must be an object.");
    return given as Record<string, unknown>;
}
/** v0.8.13.41: a web Source whose address alone tells its kind (a search page, a bibliographic page) records it, unless a kind is recorded. */
function withAddressPageKind(locator: string | null, metadata: Record<string, unknown> | null): Record<string, unknown> | null {
    const kind = pageKindOf("web", locator, metadata);
    return kind === "unknown" || metadata?.pageKind ? metadata : { ...metadata, pageKind: kind };
}

function validateClaimText(value: string): string {
    const text = String(value ?? "").trim();
    if (!text) throw new Error("claimText is required.");
    return text;
}

function nowIso(): string {
    return new Date().toISOString();
}

/**
 * A row of knowledge_sources as a record. v0.8.22.34 (R10): its metadata is looked at here, where the row is known, so that
 * metadata that cannot be read is an error naming the Source for whoever reads the row; the readers of a record's metadata
 * (source-metadata.ts) are given what was read here.
 */
function sourceRow(row: Record<string, unknown>): KnowledgeSourceRecord {
    const record = sourceRecord(row);
    sourceMetadata(record);
    return record;
}
function sourceRecord(row: Record<string, unknown>): KnowledgeSourceRecord {
    return {
        id: String(row.id),
        sourceType: String(row.source_type) as KnowledgeSourceType,
        locator: row.locator == null ? null : String(row.locator),
        title: row.title == null ? null : String(row.title),
        capturedAt: row.captured_at == null ? null : String(row.captured_at),
        contentHash: row.content_hash == null ? null : String(row.content_hash),
        metadataJson: row.metadata_json == null ? null : String(row.metadata_json),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
    };
}

/** A row of knowledge_evidence as a record. v0.8.22.34 (R10): its reference is looked at here, where the row is known (an error naming the Evidence). */
function evidenceRow(row: Record<string, unknown>): KnowledgeEvidenceRecord {
    const record = evidenceRecord(row);
    parseEvidenceSourceReference(record.sourceReferenceJson, record.id);
    return record;
}
function evidenceRecord(row: Record<string, unknown>): KnowledgeEvidenceRecord {
    return {
        id: String(row.id),
        sourceId: String(row.source_id),
        information: String(row.information),
        acquisitionBasis: String(row.acquisition_basis) as EvidenceAcquisitionBasis,
        reportRelation: String(row.report_relation) as EvidenceReportRelation,
        preservation: String(row.preservation) as EvidencePreservation,
        sourceReferenceJson: String(row.source_reference_json),
        contentHash: String(row.content_hash),
        safetyState: String(row.safety_state) as SafetyState,
        createdAt: String(row.created_at),
    };
}

export function claimStateFromStatus(status: KnowledgeClaimStatus): ClaimState {
    if (status === "supported") return "corroborated";
    if (status === "contradicted" || status === "held") return "disputed";
    if (status === "retracted" || status === "superseded") return "retracted";
    return "unverified";
}

export function safetyStateFromSourceSafety(safety: Pick<KnowledgeSourceSafetyRecord, "riskLevel" | "validationEligible" | "soleRecallEligible">): SafetyState {
    return safety.riskLevel === "low" && safety.validationEligible && safety.soleRecallEligible ? "normal" : "quarantined";
}

function claimRow(row: Record<string, unknown>): KnowledgeClaimRecord {
    return {
        id: String(row.id),
        status: String(row.status) as KnowledgeClaimStatus,
        currentRevisionId: String(row.current_revision_id),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
    };
}

function revisionRow(row: Record<string, unknown>): KnowledgeClaimRevisionRecord {
    return {
        id: String(row.id),
        claimId: String(row.claim_id),
        revisionNo: Number(row.revision_no),
        claimText: String(row.claim_text),
        status: String(row.status) as KnowledgeClaimStatus,
        reason: row.reason == null ? null : String(row.reason),
        supersedesRevisionId: row.supersedes_revision_id == null ? null : String(row.supersedes_revision_id),
        createdAt: String(row.created_at),
    };
}

function interpretationRevisionRow(row: Record<string, unknown>): KnowledgeInterpretationRevisionRecord {
    return {
        id: String(row.id),
        claimId: String(row.claim_id),
        revisionNo: Number(row.revision_no),
        basedOnClaimRevisionId: String(row.based_on_claim_revision_id),
        agreement: String(row.agreement) as KnowledgeInterpretationAgreement,
        confidence: Number(row.confidence),
        rationale: String(row.rationale),
        priorHypothesis: row.prior_hypothesis == null ? null : String(row.prior_hypothesis),
        updateSummary: row.update_summary == null ? null : String(row.update_summary),
        // v0.8.22.34 (R10): the list as it is written; one that cannot be read is an error (it was "no open questions", with a line of the detailed log).
        openQuestions: requiredColumn(row.open_questions_json, `knowledge_claim_interpretation_revisions.open_questions_json of ${String(row.id)}`, storedStrings),
        characterProfileHash: String(row.character_profile_hash),
        modelId: row.model_id == null ? null : String(row.model_id),
        reason: row.reason == null ? null : String(row.reason),
        supersedesRevisionId: row.supersedes_revision_id == null ? null : String(row.supersedes_revision_id),
        createdAt: String(row.created_at),
    };
}

function sourceSafetyRow(row: Record<string, unknown>): KnowledgeSourceSafetyRecord {
    return {
        id: String(row.id),
        sourceId: String(row.source_id),
        contentHash: row.content_hash == null ? null : String(row.content_hash),
        riskLevel: String(row.risk_level) as ResearchSourceRiskLevel,
        // v0.8.22.34 (R10): the list as it is written; one that cannot be read is an error (it was "no flags": a Source judged risky read as one without a flag).
        flags: requiredColumn(row.flags_json, `knowledge_source_safety_assessments.flags_json of ${String(row.id)}`, storedStrings),
        validationEligible: Number(row.validation_eligible ?? 0) === 1,
        soleRecallEligible: Number(row.sole_recall_eligible ?? 0) === 1,
        assessorVersion: String(row.assessor_version),
        createdAt: String(row.created_at),
    };
}

function claimAssessmentRow(row: Record<string, unknown>): KnowledgeClaimAssessmentRecord {
    return {
        id: String(row.id),
        claimId: String(row.claim_id),
        basedOnClaimRevisionId: String(row.based_on_claim_revision_id),
        status: String(row.status) as KnowledgeClaimStatus,
        confidence: Number(row.confidence),
        confidenceBand: String(row.confidence_band) as ClaimConfidenceBand,
        independentSupportingOriginCount: Number(row.independent_supporting_origin_count ?? 0),
        contradictingOriginCount: Number(row.contradicting_origin_count ?? 0),
        highRiskSourceCount: Number(row.high_risk_source_count ?? 0),
        lastVerifiedAt: row.last_verified_at == null ? null : String(row.last_verified_at),
        reason: row.reason == null ? null : String(row.reason),
        createdAt: String(row.created_at),
    };
}

function claimRelationRow(row: Record<string, unknown>): KnowledgeClaimRelationRecord {
    return {
        fromClaimId: String(row.from_claim_id),
        toClaimId: String(row.to_claim_id),
        relationType: "superseded_by",
        reason: row.reason == null ? null : String(row.reason),
        createdAt: String(row.created_at),
    };
}

/** A column that may be NULL, as text (null when NULL). T54 (R24): autonomousRunRow's columns read through it. */
function textOrNull(value: unknown): string | null {
    return value == null ? null : String(value);
}

function autonomousRunRow(row: Record<string, unknown>): AutonomousResearchRunRecord {
    return {
        id: String(row.id),
        seedKey: String(row.seed_key),
        seedKind: String(row.seed_kind) as AutonomousResearchSeedKind,
        seedClaimId: textOrNull(row.seed_claim_id),
        seedText: String(row.seed_text),
        startReason: String(row.start_reason),
        searchQuery: textOrNull(row.search_query),
        searchModelId: textOrNull(row.search_model_id),
        status: String(row.status) as AutonomousResearchRunStatus,
        providerCallBudget: Number(row.provider_call_budget ?? 0),
        providerCallsUsed: Number(row.provider_calls_used ?? 0),
        maxSources: Number(row.max_sources ?? 0),
        fetchedSourceCount: Number(row.fetched_source_count ?? 0),
        researchTaskId: textOrNull(row.research_task_id),
        revalidationRunId: textOrNull(row.revalidation_run_id),
        resultClaimCount: Number(row.result_claim_count ?? 0),
        depth: Number(row.depth ?? 1),
        stopReason: textOrNull(row.stop_reason),
        error: textOrNull(row.error),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
        completedAt: textOrNull(row.completed_at),
    };
}

function autonomousSourceRow(row: Record<string, unknown>): AutonomousResearchSourceRecord {
    return {
        runId: String(row.run_id),
        presentationOrder: Number(row.presentation_order),
        url: String(row.url),
        title: row.title == null ? null : String(row.title),
        status: String(row.status) as AutonomousResearchSourceStatus,
        sourceId: row.source_id == null ? null : String(row.source_id),
        fetchedChars: Number(row.fetched_chars ?? 0),
        riskLevel: row.risk_level == null ? null : String(row.risk_level) as ResearchSourceRiskLevel,
        error: row.error == null ? null : String(row.error),
        createdAt: String(row.created_at),
        completedAt: row.completed_at == null ? null : String(row.completed_at),
    };
}

function validateInterpretationText(value: string | null | undefined, label: string, required = false): string | null {
    const normalized = normalizedOptional(value);
    if (required && !normalized) throw new Error(`${label} is required.`);
    return normalized;
}

/** v0.8.22.87 (T70, Q36-A): an interpretation's open questions, each once, every one whole (until then 12 of 1,000 characters at most). */
export function interpretationQuestions(questions: readonly unknown[]): string[] {
    return [...new Set(questions.map(ownText).filter(Boolean))];
}

/** v0.8.22.87 (R24: writeInterpretationRevision, 19, by its parts): an interpretation's values as they are kept, each checked (its texts whole: T70). */
function interpretationRevisionValues(input: KnowledgeInterpretationRevisionInput) {
    if (!["agree", "disagree", "mixed", "uncertain", "neutral"].includes(input.agreement)) throw new Error("Unsupported interpretation agreement.");
    const confidence = Number(input.confidence);
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) throw new Error("Interpretation confidence must be between 0 and 1.");
    const profileHash = String(input.characterProfileHash ?? "").trim();
    if (!/^[a-f0-9]{64}$/u.test(profileHash)) throw new Error("characterProfileHash must be a SHA-256 hex string.");
    return {
        confidence, profileHash,
        rationale: validateInterpretationText(input.rationale, "interpretation rationale", true)!,
        priorHypothesis: validateInterpretationText(input.priorHypothesis, "priorHypothesis"),
        updateSummary: validateInterpretationText(input.updateSummary, "updateSummary"),
        openQuestions: interpretationQuestions(input.openQuestions ?? []),
        modelId: normalizedOptional(input.modelId),
        reason: validateInterpretationText(input.reason, "interpretation reason"),
    };
}

export function semanticKnowledgeEligible(character: Pick<SemanticKnowledgeCharacter, "sex"> | null | undefined): boolean {
    // Legacy/unspecified Character sex is human-like. AI alone is intentionally excluded.
    return character?.sex !== "ai";
}

export function semanticKnowledgeDbPath(characterId: string, rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR): string {
    return path.join(path.resolve(rootDir), `${validateCharacterId(characterId)}.sqlite`);
}

/** Only inter-connection SQLITE_BUSY contention is eligible for a receipt retry. */
function isReceiptDatabaseBusy(error: unknown): boolean {
    if (!error || typeof error !== "object") return false;
    const e = error as { errcode?: unknown; code?: unknown; message?: unknown };
    if (typeof e.errcode === "number" && Number.isInteger(e.errcode)) return (e.errcode & 255) === 5;
    if (typeof e.code === "string" && e.code.startsWith("SQLITE_")) return /^SQLITE_BUSY(?:_|$)/u.test(e.code);
    return (e.code === undefined || e.code === "ERR_SQLITE_ERROR") && e.message === "database is locked";
}

/** Persist an already-applied result; never re-run research or mutate attention here. */
export async function saveResearchInterestReceipt(characterId: string, runId: string,
    application: ResearchInterestApplication, rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR): Promise<void> {
    for (let attempt = 0; ; attempt++) {
        try {
            const db = new SemanticKnowledgeDatabase(characterId, rootDir);
            try {
                const prior = db.researchInterest(runId);
                if (prior?.proposal?.characterId === characterId && prior.proposal.runId === runId) {
                    // Same per-run UPSERT, including the original application timestamp.
                    db.recordResearchInterest(runId, { ...prior, application });
                }
            } finally { db.close(); }
            return;
        } catch (error) {
            if (attempt >= 2 || !isReceiptDatabaseBusy(error)) throw error;
            // The failed connection is closed before waiting/reopening. Not a recurring job.
            console.warn(`[ResearchInterest] ${characterId}/${runId}: receipt busy; retry ${attempt + 1}/2`);
            await delay(attempt === 0 ? 100 : 250);
        }
    }
}

/**
 * v0.8.15.149 (E148-01 of the efficiency review of v0.8.15.148): how many times a database was opened for writing in this
 * thread. The writer worker compares it around a request: one that failed before opening any (a refused request) changed
 * nothing, so no change is announced for it.
 */
let writableOpens = 0;
export function semanticKnowledgeWritableOpens(): number { return writableOpens; }

/** v0.8.19.88: the latest verdict of one origin on a Claim (SemanticKnowledgeDatabase.latestVerdictsByOrigin). */
type LatestVerdict = { sourceId: string; verdict: RevalidationVerdict; independent: boolean; primary: boolean; eventTime: string; lineageNote: LineageNote | null };
type VerdictLists = Record<RevalidationVerdict, string[]>;
const emptyVerdictLists = (): VerdictLists => ({ supports: [], contradicts: [], mentions: [], insufficient: [] });

/**
 * v0.8.19.88 (from verificationSummary): the tally of the latest verdicts on a Claim, one origin at a time (add): the
 * Sources by verdict, those counted as independent (one per lineage and verdict), the original work confirmed, the
 * supports not counted and why, the contradicting lineages, whether it was checked at all, and when it was last verified.
 */
class VerificationTally {
    readonly all = emptyVerdictLists();
    readonly independent = emptyVerdictLists();
    readonly primarySupports: string[] = [];
    readonly primaryPageKinds = new Set<ResearchPageKind>();
    // v0.8.13.47 (asked for by a Character): every support that was not counted, and why (which pages were joined into one
    // lineage, by what wording, written on which page), so "no support" and "support of the same lineage" are told apart.
    readonly supportsNotCounted: SupportNotCounted[] = [];
    readonly seenSourceIds = new Set<string>();
    contradictionOriginCount = 0;
    highRiskSourceCount = 0;
    lastVerifiedAt: string | null = null;
    checked = false;
    private readonly countedIndependent = new Map<string, string>();
    private readonly countedContradictions = new Set<string>();
    /** the lineages of the original work confirmed: a lineage that includes it counts as that confirmation only */
    private readonly primaryLineages: Set<string>;

    private readonly db: SemanticKnowledgeDatabase;
    private readonly latest: Map<string, LatestVerdict>;
    private readonly lineageOf: (sourceId: string) => string;
    private readonly screenDisplay: boolean;

    // (fields, not parameter properties: Node runs this TypeScript by stripping types only)
    constructor(db: SemanticKnowledgeDatabase, latest: Map<string, LatestVerdict>, lineageOf: (sourceId: string) => string, screenDisplay: boolean) {
        this.db = db; this.latest = latest; this.lineageOf = lineageOf; this.screenDisplay = screenDisplay;
        this.primaryLineages = new Set([...latest.values()]
            .filter((result) => result.verdict === "supports" && result.primary).map((result) => lineageOf(result.sourceId)));
    }

    add(result: LatestVerdict): void {
        this.all[result.verdict].push(result.sourceId);
        this.seenSourceIds.add(result.sourceId);
        const safety = this.db.sourceSafetyOrLegacyDefault(result.sourceId);
        if (safety.riskLevel === "high") this.highRiskSourceCount++;
        const source = this.db.source(result.sourceId);
        // v0.8.13.36: pages of one site are one origin (a site agreeing with itself is not corroboration); reprint groups as
        // before for the rest. The independence decided at revalidation (lineageWithOriginals) is used as stored.
        const group = this.lineageOf(result.sourceId);
        // v0.8.13.38: a bibliographic index page is neither support nor confirmation; the original work confirming what the
        // Claim says it says is recorded apart from other sites supporting it (both still count toward confidence).
        const bibliographicIndex = source?.sourceType === "web" && isBibliographicIndex(source.locator);
        // v0.8.13.40: an access-check screen or a search page is not a check at all; a Claim about a screen's own display
        // can be checked, but nothing confirms or supports it.
        const pageKind = sourcePageKind(source);
        if (!readableForCheck(pageKind)) return;
        if (safety.validationEligible && !bibliographicIndex) this.checked = true;
        if (bibliographicIndex || this.screenDisplay || !safety.validationEligible) return;
        if (result.verdict === "supports" && result.primary) {
            this.primarySupports.push(result.sourceId);
            this.primaryPageKinds.add(pageKind);
            this.verifiedAt(result.eventTime);
            return;
        }
        this.countIndependent(result, source, group);
        if (result.verdict === "contradicts" && !this.countedContradictions.has(group)) {
            this.countedContradictions.add(group); this.contradictionOriginCount++;
        }
        if (result.verdict === "supports" || result.verdict === "contradicts") this.verifiedAt(result.eventTime);
    }

    private verifiedAt(eventTime: string): void {
        if (!this.lastVerifiedAt || eventTime > this.lastVerifiedAt) this.lastVerifiedAt = eventTime;
    }

    /** an eligible verdict (not of the original work): counted as the first independent one of its lineage, or, a support, not counted and why */
    private countIndependent(result: LatestVerdict, source: KnowledgeSourceRecord | null, group: string): void {
        const independentKey = `${result.verdict}\n${group}`;
        const counted = this.countedIndependent.get(independentKey);
        if (result.independent && counted === undefined && !(result.verdict === "supports" && this.primaryLineages.has(group))) {
            this.independent[result.verdict].push(result.sourceId); this.countedIndependent.set(independentKey, result.sourceId);
        } else if (result.verdict === "supports") {
            this.supportsNotCounted.push(result.independent ? this.joinedSupport(result, source, group, counted) : notIndependentSupport(result, source));
        }
    }

    /** an independent support of a lineage already counted (or of the original work's lineage): which page it joined, and how */
    private joinedSupport(result: LatestVerdict, source: KnowledgeSourceRecord | null, group: string, counted: string | undefined): SupportNotCounted {
        const other = counted ?? this.primarySupports.find((id) => this.lineageOf(id) === group)
            ?? [...this.latest.values()].find((item) => item.primary && item.verdict === "supports" && this.lineageOf(item.sourceId) === group)?.sourceId;
        const otherSource = other ? this.db.source(other) : null;
        const how = joinedHow(source, otherSource, sameWorkOtherSite(this.db, result.sourceId, source, otherSource));
        return { sourceId: result.sourceId, locator: source?.locator ?? null, why: counted !== undefined ? how.why : "same-lineage-as-original",
            with: otherSource?.locator ?? null, ...(how.evidence ? { evidence: how.evidence, writtenOn: how.writtenOn } : {}) };
    }
}

/** v0.8.19.88: a support that was not independent of the original, with the lineage note's reason, page and wording */
function notIndependentSupport(result: LatestVerdict, source: KnowledgeSourceRecord | null): SupportNotCounted {
    const note = result.lineageNote;
    return { sourceId: result.sourceId, locator: source?.locator ?? null, why: note?.reason && note.reason !== "independent" ? note.reason : "not-independent",
        with: note?.with ?? null, ...(note?.evidence ? { evidence: note.evidence } : {}), ...(note?.writtenOn ? { writtenOn: note.writtenOn } : {}) };
}

/** v0.8.13.53: two pages of one work, unless they are pages of one site (then they are "the same site") */
function sameWorkOtherSite(db: SemanticKnowledgeDatabase, sourceId: string, source: KnowledgeSourceRecord | null, otherSource: KnowledgeSourceRecord | null): boolean {
    if (!otherSource) return false;
    const work = db.workIdOf(sourceId);
    if (!work || work !== db.workIdOf(otherSource.id)) return false;
    return !(source?.sourceType === "web" && otherSource.sourceType === "web" && sourceSite(source.locator) === sourceSite(otherSource.locator));
}

/**
 * v0.8.13.42 (asked for by a Character): when the page the Claim was learned from had no content
 * (only a search, bibliographic or check screen) and the original was not confirmed, the first other site that supports it
 * is the first time the content was read, not corroboration: it is recorded as the first reading and not counted (the
 * Claim stays at 0.40, checked). Pages of unknown kind (fetched before page kinds) are not affected. v0.8.13.49 (asked for
 *): the evaluator that read a supporting page also judges whether the original page held the content at all;
 * its "no" counts like the page kind (the conservative side). (v0.8.19.88: from verificationSummary.)
 */
function firstReadingOf(latest: Map<string, LatestVerdict>, originShowedWork: "yes" | "no" | "unknown", primarySourceConfirmed: boolean,
    independentSupports: readonly string[]): { firstReading: boolean; sourceId: string | null; judgedByAi: boolean } {
    const evaluatorSaysNoContent = [...latest.values()].some((result) => result.verdict === "supports" && result.lineageNote?.ai?.originHadContent === "no");
    const firstReading = (originShowedWork === "no" || evaluatorSaysNoContent) && !primarySourceConfirmed && independentSupports.length > 0;
    const sourceId = firstReading ? independentSupports[0] ?? null : null;
    return { firstReading, sourceId, judgedByAi: originShowedWork !== "no" && evaluatorSaysNoContent };
}

/** v0.8.19.88 (from verificationSummary): supported and contradicted both: held. */
function derivedVerificationStatus(supporting: number, contradicting: number): ClaimVerificationSummary["derivedStatus"] {
    if (supporting > 0 && contradicting > 0) return "held";
    if (contradicting > 0) return "contradicted";
    return supporting > 0 ? "supported" : "unverified";
}

/**
 * v0.8.19.88 (from verificationSummary): the confidence of a Claim. Retracted or superseded 0; contradicted 0.12; held 0.40;
 * supported 0.55 by one origin, 0.72 by two, then 0.82 and up to 0.90; v0.8.13.38: checked against other Sources, neither
 * supported nor contradicted, 0.40; a Source that may be recalled on its own 0.30; else 0.10. Never over 0.40 while
 * something contradicts it.
 */
function claimConfidence(status: string, derived: ClaimVerificationSummary["derivedStatus"], supporting: number, contradicting: number,
    checked: boolean, safeSoleRecallSource: boolean): number {
    const confidence = baseClaimConfidence(status, derived, supporting, checked, safeSoleRecallSource);
    return contradicting > 0 && confidence > 0.40 ? 0.40 : confidence;
}
function baseClaimConfidence(status: string, derived: ClaimVerificationSummary["derivedStatus"], supporting: number, checked: boolean, safeSoleRecallSource: boolean): number {
    if (status === "retracted" || status === "superseded") return 0;
    if (status === "contradicted" || derived === "contradicted") return 0.12;
    if (status === "held" || derived === "held") return 0.40;
    if (status === "supported" || derived === "supported") {
        if (supporting <= 1) return 0.55;
        return supporting === 2 ? 0.72 : Math.min(0.90, 0.82 + Math.max(0, supporting - 3) * 0.03);
    }
    if (checked) return 0.40;
    return safeSoleRecallSource ? 0.30 : 0.10;
}

/**
 * v0.8.20.1: the tables of this schema, made in a database: a new store's, and an empty one in memory that tells which tables and
 * columns a store of this schema has (semanticShape). The research library's tables (the identity of Sources / works / Claims,
 * the research notebooks) are the last ones.
 */
function createSemanticTables(db: DatabaseSync): void {
    db.exec(`
        CREATE TABLE IF NOT EXISTS semantic_meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS knowledge_sources (
            id TEXT PRIMARY KEY,
            source_type TEXT NOT NULL CHECK(source_type IN ('web','attachment','manual','import','other')),
            locator TEXT,
            title TEXT,
            captured_at TEXT,
            content_hash TEXT,
            metadata_json TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_knowledge_sources_type_time
            ON knowledge_sources(source_type, captured_at, created_at);

        CREATE TABLE IF NOT EXISTS knowledge_evidence (
            id TEXT PRIMARY KEY,
            source_id TEXT NOT NULL,
            information TEXT NOT NULL,
            acquisition_basis TEXT NOT NULL CHECK(acquisition_basis IN ('system_recorded','co_present','external_source')),
            report_relation TEXT NOT NULL CHECK(report_relation IN ('self_reported','participant_reported','not_applicable')),
            preservation TEXT NOT NULL CHECK(preservation IN ('record_only','local_snapshot','local_original')),
            source_reference_json TEXT NOT NULL,
            content_hash TEXT NOT NULL,
            safety_state TEXT NOT NULL CHECK(safety_state IN ('normal','quarantined')),
            created_at TEXT NOT NULL,
            UNIQUE(source_id, content_hash, acquisition_basis, report_relation, source_reference_json),
            FOREIGN KEY(source_id) REFERENCES knowledge_sources(id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_knowledge_evidence_source_time
            ON knowledge_evidence(source_id, created_at);

        CREATE INDEX IF NOT EXISTS idx_knowledge_evidence_safety
            ON knowledge_evidence(safety_state, created_at);

        CREATE TABLE IF NOT EXISTS knowledge_claims (
            id TEXT PRIMARY KEY,
            status TEXT NOT NULL CHECK(status IN ('unverified','supported','contradicted','retracted','superseded','held')),
            current_revision_id TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY(current_revision_id) REFERENCES knowledge_claim_revisions(id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_knowledge_claims_status
            ON knowledge_claims(status, updated_at);

        -- v0.8.19.97 (E190-06): a source's claims (sourceClaimTexts and the others joined on the current revision)
        -- were found by reading every claim; now through this index (the same rows).
        CREATE INDEX IF NOT EXISTS idx_knowledge_claims_current_revision
            ON knowledge_claims(current_revision_id);

        -- T132: the memories a Claim is known in (a persona unit whose memory is separate learnt it). A Claim with no row is the
        -- card's own, as every Claim before; '' names the card's own once another memory knows the Claim too.
        CREATE TABLE IF NOT EXISTS knowledge_claim_memories (
            claim_id TEXT NOT NULL,
            memory TEXT NOT NULL,
            PRIMARY KEY(claim_id, memory),
            FOREIGN KEY(claim_id) REFERENCES knowledge_claims(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS knowledge_claim_revisions (
            id TEXT PRIMARY KEY,
            claim_id TEXT NOT NULL,
            revision_no INTEGER NOT NULL CHECK(revision_no >= 1),
            claim_text TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('unverified','supported','contradicted','retracted','superseded','held')),
            reason TEXT,
            supersedes_revision_id TEXT,
            created_at TEXT NOT NULL,
            UNIQUE(claim_id, revision_no),
            FOREIGN KEY(claim_id) REFERENCES knowledge_claims(id) ON DELETE RESTRICT,
            FOREIGN KEY(supersedes_revision_id) REFERENCES knowledge_claim_revisions(id) ON DELETE RESTRICT
        );

        -- v0.8.15.131 (schema 11): a revision's vector per kind of Embedding model. v0.8.15.138 (schema 12): per
        -- kind, model and dimensions asked for.
        CREATE TABLE IF NOT EXISTS knowledge_claim_embeddings (
            revision_id TEXT NOT NULL,
            provider TEXT NOT NULL CHECK(provider IN ('openai','google','openai-compatible')),
            model TEXT NOT NULL,
            requested_dimensions INTEGER NOT NULL CHECK(requested_dimensions >= 0),
            dimensions INTEGER NOT NULL CHECK(dimensions > 0),
            embedding BLOB NOT NULL,
            updated_at TEXT NOT NULL,
            PRIMARY KEY(revision_id, provider, model, requested_dimensions),
            FOREIGN KEY(revision_id) REFERENCES knowledge_claim_revisions(id) ON DELETE CASCADE
        );

        -- v0.8.15.143: a revision's sparse weights, one per sparse model (sparse-embedding.ts; 0 tokens allowed).
        CREATE TABLE IF NOT EXISTS knowledge_claim_sparse (
            revision_id TEXT NOT NULL,
            provider TEXT NOT NULL CHECK(provider IN ('sparse')),
            model TEXT NOT NULL,
            requested_dimensions INTEGER NOT NULL CHECK(requested_dimensions >= 0),
            dimensions INTEGER NOT NULL CHECK(dimensions >= 0),
            embedding BLOB NOT NULL,
            updated_at TEXT NOT NULL,
            PRIMARY KEY(revision_id, provider, model, requested_dimensions),
            FOREIGN KEY(revision_id) REFERENCES knowledge_claim_revisions(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_knowledge_claim_revisions_claim
            ON knowledge_claim_revisions(claim_id, revision_no);

        CREATE TABLE IF NOT EXISTS knowledge_revision_sources (
            revision_id TEXT NOT NULL,
            source_id TEXT NOT NULL,
            stance TEXT NOT NULL CHECK(stance IN ('supports','contradicts','mentions')),
            created_at TEXT NOT NULL,
            PRIMARY KEY(revision_id, source_id, stance),
            FOREIGN KEY(revision_id) REFERENCES knowledge_claim_revisions(id) ON DELETE RESTRICT,
            FOREIGN KEY(source_id) REFERENCES knowledge_sources(id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_knowledge_revision_sources_source
            ON knowledge_revision_sources(source_id, revision_id);

        CREATE TABLE IF NOT EXISTS research_tasks (
            id TEXT PRIMARY KEY,
            topic TEXT,
            status TEXT NOT NULL CHECK(status IN ('pending','complete','partial','failed')),
            source_count INTEGER NOT NULL DEFAULT 0,
            claim_count INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            completed_at TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_research_tasks_status_time
            ON research_tasks(status, created_at);

        CREATE TABLE IF NOT EXISTS research_task_sources (
            task_id TEXT NOT NULL,
            source_id TEXT NOT NULL,
            presentation_order INTEGER NOT NULL CHECK(presentation_order >= 0),
            status TEXT NOT NULL CHECK(status IN ('pending','complete','failed','reused')),
            model_ids_json TEXT,
            error TEXT,
            created_at TEXT NOT NULL,
            completed_at TEXT,
            PRIMARY KEY(task_id, source_id),
            UNIQUE(task_id, presentation_order),
            FOREIGN KEY(task_id) REFERENCES research_tasks(id) ON DELETE RESTRICT,
            FOREIGN KEY(source_id) REFERENCES knowledge_sources(id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_research_task_sources_order
            ON research_task_sources(task_id, presentation_order);

        -- v0.8.11.5 (schema 10): additive, forward-only. Older stores simply have no progress rows.
        CREATE TABLE IF NOT EXISTS research_source_progress (
            source_id TEXT PRIMARY KEY,
            content_hash TEXT NOT NULL,
            processed_chars INTEGER NOT NULL DEFAULT 0 CHECK(processed_chars >= 0),
            chunks_done INTEGER NOT NULL DEFAULT 0 CHECK(chunks_done >= 0),
            attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0),
            status TEXT NOT NULL CHECK(status IN ('in-progress','failed')),
            model_ids_json TEXT NOT NULL DEFAULT '[]',
            error TEXT,
            updated_at TEXT NOT NULL,
            FOREIGN KEY(source_id) REFERENCES knowledge_sources(id) ON DELETE RESTRICT
        );

        CREATE TABLE IF NOT EXISTS knowledge_revalidation_runs (
            id TEXT PRIMARY KEY,
            claim_id TEXT NOT NULL,
            base_revision_id TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('pending','complete','partial','failed')),
            source_count INTEGER NOT NULL DEFAULT 0,
            result_count INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            completed_at TEXT,
            FOREIGN KEY(claim_id) REFERENCES knowledge_claims(id) ON DELETE RESTRICT,
            FOREIGN KEY(base_revision_id) REFERENCES knowledge_claim_revisions(id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_knowledge_revalidation_runs_claim
            ON knowledge_revalidation_runs(claim_id, created_at);

        CREATE TABLE IF NOT EXISTS knowledge_revalidation_sources (
            run_id TEXT NOT NULL,
            source_id TEXT NOT NULL,
            presentation_order INTEGER NOT NULL CHECK(presentation_order >= 0),
            status TEXT NOT NULL CHECK(status IN ('pending','complete','failed','reused')),
            verdict TEXT CHECK(verdict IN ('supports','contradicts','mentions','insufficient')),
            independent INTEGER NOT NULL DEFAULT 0 CHECK(independent IN (0,1)),
            rationale TEXT,
            model_id TEXT,
            error TEXT,
            created_at TEXT NOT NULL,
            completed_at TEXT,
            primary_source INTEGER NOT NULL DEFAULT 0 CHECK(primary_source IN (0,1)),
            lineage_note TEXT,
            PRIMARY KEY(run_id, source_id),
            UNIQUE(run_id, presentation_order),
            FOREIGN KEY(run_id) REFERENCES knowledge_revalidation_runs(id) ON DELETE RESTRICT,
            FOREIGN KEY(source_id) REFERENCES knowledge_sources(id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_knowledge_revalidation_sources_result
            ON knowledge_revalidation_sources(source_id, verdict, completed_at);

        CREATE TABLE IF NOT EXISTS knowledge_claim_interpretations (
            claim_id TEXT PRIMARY KEY,
            current_revision_id TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY(claim_id) REFERENCES knowledge_claims(id) ON DELETE RESTRICT,
            FOREIGN KEY(current_revision_id) REFERENCES knowledge_claim_interpretation_revisions(id) ON DELETE RESTRICT
        );

        CREATE TABLE IF NOT EXISTS knowledge_claim_interpretation_revisions (
            id TEXT PRIMARY KEY,
            claim_id TEXT NOT NULL,
            revision_no INTEGER NOT NULL CHECK(revision_no >= 1),
            based_on_claim_revision_id TEXT NOT NULL,
            agreement TEXT NOT NULL CHECK(agreement IN ('agree','disagree','mixed','uncertain','neutral')),
            confidence REAL NOT NULL CHECK(confidence >= 0.0 AND confidence <= 1.0),
            rationale TEXT NOT NULL,
            prior_hypothesis TEXT,
            update_summary TEXT,
            open_questions_json TEXT NOT NULL DEFAULT '[]',
            character_profile_hash TEXT NOT NULL,
            model_id TEXT,
            reason TEXT,
            supersedes_revision_id TEXT,
            created_at TEXT NOT NULL,
            UNIQUE(claim_id, revision_no),
            FOREIGN KEY(claim_id) REFERENCES knowledge_claims(id) ON DELETE RESTRICT,
            FOREIGN KEY(based_on_claim_revision_id) REFERENCES knowledge_claim_revisions(id) ON DELETE RESTRICT,
            FOREIGN KEY(supersedes_revision_id) REFERENCES knowledge_claim_interpretation_revisions(id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_knowledge_claim_interpretation_revisions_claim
            ON knowledge_claim_interpretation_revisions(claim_id, revision_no);

        CREATE TABLE IF NOT EXISTS knowledge_source_safety_assessments (
            id TEXT PRIMARY KEY,
            source_id TEXT NOT NULL,
            content_hash TEXT,
            risk_level TEXT NOT NULL CHECK(risk_level IN ('low','medium','high')),
            flags_json TEXT NOT NULL DEFAULT '[]',
            validation_eligible INTEGER NOT NULL CHECK(validation_eligible IN (0,1)),
            sole_recall_eligible INTEGER NOT NULL CHECK(sole_recall_eligible IN (0,1)),
            assessor_version TEXT NOT NULL,
            created_at TEXT NOT NULL,
            UNIQUE(source_id, content_hash, assessor_version),
            FOREIGN KEY(source_id) REFERENCES knowledge_sources(id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_knowledge_source_safety_source
            ON knowledge_source_safety_assessments(source_id, created_at);

        CREATE TABLE IF NOT EXISTS knowledge_claim_assessments (
            id TEXT PRIMARY KEY,
            claim_id TEXT NOT NULL,
            based_on_claim_revision_id TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('unverified','supported','contradicted','retracted','superseded','held')),
            confidence REAL NOT NULL CHECK(confidence >= 0.0 AND confidence <= 1.0),
            confidence_band TEXT NOT NULL CHECK(confidence_band IN ('low','moderate','high')),
            independent_supporting_origin_count INTEGER NOT NULL DEFAULT 0,
            contradicting_origin_count INTEGER NOT NULL DEFAULT 0,
            high_risk_source_count INTEGER NOT NULL DEFAULT 0,
            last_verified_at TEXT,
            reason TEXT,
            created_at TEXT NOT NULL,
            primary_confirmed INTEGER NOT NULL DEFAULT 0 CHECK(primary_confirmed IN (0,1)),
            independent_site_count INTEGER NOT NULL DEFAULT 0,
            checked INTEGER NOT NULL DEFAULT 0 CHECK(checked IN (0,1)),
            primary_page_kinds TEXT,
            screen_display INTEGER NOT NULL DEFAULT 0 CHECK(screen_display IN (0,1)),
            origin_page_kinds TEXT,
            origin_screen INTEGER NOT NULL DEFAULT 0 CHECK(origin_screen IN (0,1)),
            origin_showed_work TEXT,
            first_reading INTEGER NOT NULL DEFAULT 0 CHECK(first_reading IN (0,1)),
            supports_not_counted TEXT,
            FOREIGN KEY(claim_id) REFERENCES knowledge_claims(id) ON DELETE RESTRICT,
            FOREIGN KEY(based_on_claim_revision_id) REFERENCES knowledge_claim_revisions(id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_knowledge_claim_assessments_claim
            ON knowledge_claim_assessments(claim_id, created_at);

        CREATE TABLE IF NOT EXISTS knowledge_claim_relations (
            from_claim_id TEXT NOT NULL,
            to_claim_id TEXT NOT NULL,
            relation_type TEXT NOT NULL CHECK(relation_type IN ('superseded_by')),
            reason TEXT,
            created_at TEXT NOT NULL,
            PRIMARY KEY(from_claim_id, to_claim_id, relation_type),
            FOREIGN KEY(from_claim_id) REFERENCES knowledge_claims(id) ON DELETE RESTRICT,
            FOREIGN KEY(to_claim_id) REFERENCES knowledge_claims(id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_knowledge_claim_relations_to
            ON knowledge_claim_relations(to_claim_id, relation_type);

        CREATE TABLE IF NOT EXISTS knowledge_autonomous_research_runs (
            id TEXT PRIMARY KEY,
            seed_key TEXT NOT NULL,
            seed_kind TEXT NOT NULL CHECK(seed_kind IN ('claim','open-question','topic')),
            seed_claim_id TEXT,
            seed_text TEXT NOT NULL,
            start_reason TEXT NOT NULL,
            search_query TEXT,
            search_model_id TEXT,
            status TEXT NOT NULL CHECK(status IN ('pending','complete','partial','failed','skipped')),
            provider_call_budget INTEGER NOT NULL CHECK(provider_call_budget >= 1),
            provider_calls_used INTEGER NOT NULL DEFAULT 0 CHECK(provider_calls_used >= 0),
            max_sources INTEGER NOT NULL CHECK(max_sources >= 1),
            fetched_source_count INTEGER NOT NULL DEFAULT 0 CHECK(fetched_source_count >= 0),
            research_task_id TEXT,
            revalidation_run_id TEXT,
            result_claim_count INTEGER NOT NULL DEFAULT 0 CHECK(result_claim_count >= 0),
            depth INTEGER NOT NULL DEFAULT 1 CHECK(depth >= 1),
            stop_reason TEXT,
            error TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            completed_at TEXT,
            FOREIGN KEY(seed_claim_id) REFERENCES knowledge_claims(id) ON DELETE RESTRICT,
            FOREIGN KEY(research_task_id) REFERENCES research_tasks(id) ON DELETE RESTRICT,
            FOREIGN KEY(revalidation_run_id) REFERENCES knowledge_revalidation_runs(id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_autonomous_research_seed_time
            ON knowledge_autonomous_research_runs(seed_key, created_at);
        CREATE INDEX IF NOT EXISTS idx_autonomous_research_status_time
            ON knowledge_autonomous_research_runs(status, created_at);

        CREATE TABLE IF NOT EXISTS knowledge_autonomous_research_sources (
            run_id TEXT NOT NULL,
            presentation_order INTEGER NOT NULL CHECK(presentation_order >= 0),
            url TEXT NOT NULL,
            title TEXT,
            status TEXT NOT NULL CHECK(status IN ('planned','fetched','ingested','skipped','failed')),
            source_id TEXT,
            fetched_chars INTEGER NOT NULL DEFAULT 0 CHECK(fetched_chars >= 0),
            risk_level TEXT CHECK(risk_level IN ('unknown','low','medium','high')),
            error TEXT,
            created_at TEXT NOT NULL,
            completed_at TEXT,
            PRIMARY KEY(run_id, presentation_order),
            FOREIGN KEY(run_id) REFERENCES knowledge_autonomous_research_runs(id) ON DELETE RESTRICT,
            FOREIGN KEY(source_id) REFERENCES knowledge_sources(id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_autonomous_research_sources_run
            ON knowledge_autonomous_research_sources(run_id, presentation_order);
        CREATE TABLE IF NOT EXISTS knowledge_source_identity (
            source_id TEXT PRIMARY KEY REFERENCES knowledge_sources(id) ON DELETE CASCADE,
            url_key TEXT, work_id TEXT, title_key TEXT, pdf_sha256 TEXT, updated_at TEXT NOT NULL,
            text_fingerprint TEXT, text_length INTEGER
        );
        CREATE INDEX IF NOT EXISTS idx_source_identity_url ON knowledge_source_identity(url_key);
        CREATE INDEX IF NOT EXISTS idx_source_identity_work ON knowledge_source_identity(work_id);
        CREATE INDEX IF NOT EXISTS idx_source_identity_pdf ON knowledge_source_identity(pdf_sha256);
        CREATE INDEX IF NOT EXISTS idx_source_identity_title ON knowledge_source_identity(title_key);
        CREATE TABLE IF NOT EXISTS knowledge_work_aliases (
            alias TEXT PRIMARY KEY, work_id TEXT NOT NULL, created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_work_aliases_work ON knowledge_work_aliases(work_id);
        CREATE TABLE IF NOT EXISTS knowledge_claim_keys (
            claim_id TEXT PRIMARY KEY REFERENCES knowledge_claims(id) ON DELETE CASCADE, claim_key TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_claim_keys_key ON knowledge_claim_keys(claim_key);
        CREATE TABLE IF NOT EXISTS knowledge_claim_also_seen (
            claim_id TEXT NOT NULL REFERENCES knowledge_claims(id) ON DELETE CASCADE,
            source_id TEXT NOT NULL REFERENCES knowledge_sources(id) ON DELETE CASCADE,
            wording TEXT, created_at TEXT NOT NULL, PRIMARY KEY(claim_id, source_id)
        );
        CREATE TABLE IF NOT EXISTS research_notebooks (
            id TEXT PRIMARY KEY, question TEXT NOT NULL, origin_kind TEXT NOT NULL, origin_ref TEXT,
            status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','answered','set-aside')),
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_worked_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_research_notebooks_origin ON research_notebooks(origin_kind, origin_ref);
        CREATE TABLE IF NOT EXISTS research_notebook_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            notebook_id TEXT NOT NULL REFERENCES research_notebooks(id) ON DELETE CASCADE,
            kind TEXT NOT NULL, text TEXT NOT NULL, data_json TEXT, created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_research_notebook_entries ON research_notebook_entries(notebook_id, id);
        CREATE TABLE IF NOT EXISTS research_lookups (
            lookup_key TEXT PRIMARY KEY, tool TEXT NOT NULL, query TEXT NOT NULL, result_json TEXT NOT NULL,
            notebook_id TEXT, created_at TEXT NOT NULL
        );
    `);
}

let shape: { tables: string[]; probe: string } | null = null;
/** The stores whose columns were found whole, each with SQLite's count of the changes to its tables at that time. */
const shapeSeen = new Map<string, number>();
/**
 * v0.8.20.1: what a store of this schema holds: its tables, and one statement that names every column of every table (preparing it
 * fails on a store that lacks one). Read once from the tables as this version makes them, so it cannot differ from them.
 */
function semanticShape(): { tables: string[]; probe: string } {
    if (shape) return shape;
    const empty = new DatabaseSync(":memory:");
    try {
        createSemanticTables(empty);
        const tables = (empty.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as Array<{ name: string }>).map((row) => row.name);
        const columns = (table: string): string => empty.prepare(`SELECT * FROM ${table}`).columns().map((column) => column.name).join(", ");
        shape = { tables, probe: `SELECT ${tables.map((table) => `(SELECT 1 FROM (SELECT ${columns(table)} FROM ${table} LIMIT 0))`).join(", ")}` };
    } finally { empty.close(); }
    return shape;
}

/** v0.8.19.97: the prepared statements a store keeps (SemanticKnowledgeDatabase.statement) */
const MAX_KEPT_STATEMENTS = 512;

/**
 * v0.8.22.85 (R24: createAutonomousResearchRun, 14, by its parts): a research run's seed as it is recorded (its key, its text and
 * why it started, the texts whole: until then 8,000 and 2,000 characters); an error when one is missing or not of a known kind.
 */
function autonomousRunSeed(input: { seedKey: string; seedKind: AutonomousResearchSeedKind; seedText: string; startReason: string }): { seedKey: string; seedText: string; startReason: string } {
    const seedKey = String(input.seedKey ?? "").trim();
    const seedText = ownText(input.seedText);
    const startReason = ownText(input.startReason);
    if (!seedKey || seedKey.length > 256) throw new Error("Autonomous Research seedKey is invalid.");
    if (!seedText) throw new Error("Autonomous Research seedText is required.");
    if (!startReason) throw new Error("Autonomous Research startReason is required.");
    if (!["claim", "open-question", "topic"].includes(input.seedKind)) throw new Error("Autonomous Research seedKind is invalid.");
    return { seedKey, seedText, startReason };
}

export class SemanticKnowledgeDatabase {
    readonly characterId: string;
    readonly dbPath: string;
    private readonly db: DatabaseSync;
    private observedOriginCache: Map<string, string> | null = null;
    private observedOriginDataVersion: number | null = null;
    private lexicalFtsEnabled = false;
    /**
     * v0.8.19.97 (E190-06 of the efficiency review, measured first: one recall of the knowledge read some 500 claims'
     * verifications and sources, and most of its time was SQLite preparing the same statements again): each statement is
     * prepared once per open store and kept (the same SQL text, so the same results). A store keeps at most
     * MAX_KEPT_STATEMENTS (the SQL texts are fixed but for a few made with a table's name).
     */
    private readonly statements = new Map<string, StatementSync>();

    constructor(characterId: string, rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR, options: { readOnly?: boolean } = {}) {
        this.characterId = validateCharacterId(characterId);
        this.dbPath = semanticKnowledgeDbPath(this.characterId, rootDir);
        if (options.readOnly) {
            this.db = new DatabaseSync(this.dbPath, { readOnly: true });
            this.db.exec("PRAGMA query_only = ON; PRAGMA busy_timeout = 50;");
            this.orClosed(() => this.readerReady()); // v0.8.20.1: a reader opens a store of this schema and shape only, as the writer does
            return;
        }
        writableOpens += 1;
        mkdirSync(path.dirname(this.dbPath), { recursive: true });
        this.db = new DatabaseSync(this.dbPath);
        this.orClosed(() => {
            // The lock wait must already apply to journal/schema initialization.
            this.db.exec("PRAGMA busy_timeout = 5000;");
            this.db.exec("PRAGMA journal_mode = WAL;");
            this.db.exec("PRAGMA synchronous = NORMAL;");
            this.db.exec("PRAGMA foreign_keys = ON;");
            this.ensureSchema();
        });
    }

    /** A step of opening the store; when it fails the database is closed (a failed constructor has no caller-owned instance to close). */
    private orClosed(step: () => void): void {
        try { step(); }
        catch (error) {
            try { this.db.close(); } catch { /* Preserve the initialization error. */ }
            throw error;
        }
    }

    /** A reader's store: there, of this schema and shape; whether its full-text index is there. */
    private readerReady(): void {
        if (!this.checkStore()) throw new Error(`The Semantic Knowledge of ${this.characterId} has no tables yet.`);
        this.lexicalFtsEnabled = this.hasLexicalRecallIndex();
    }

    private statement(sql: string): StatementSync {
        let kept = this.statements.get(sql);
        if (!kept) {
            if (this.statements.size >= MAX_KEPT_STATEMENTS) this.statements.clear();
            kept = this.db.prepare(sql);
            this.statements.set(sql, kept);
        }
        return kept;
    }

    async readSnapshotAsync<T>(read: () => Promise<T>): Promise<T> {
        this.observedOriginCache = null;
        this.db.exec("BEGIN DEFERRED;");
        try {
            const result = await read();
            this.db.exec("COMMIT;");
            return result;
        } catch (error) {
            this.db.exec("ROLLBACK;");
            throw error;
        }
    }

    private ensureSchema(): void {
        if (!this.checkStore()) this.createStore();
        this.ensureLexicalRecallIndex();
    }

    /** A new store: its tables and its schema are written together, or not at all. */
    private createStore(): void {
        this.db.exec("BEGIN IMMEDIATE");
        try {
            createSemanticTables(this.db);
            this.statement("INSERT INTO semantic_meta(key, value) VALUES('schema_version', ?), ('store_kind', 'per-character-semantic-knowledge') ON CONFLICT(key) DO NOTHING")
                .run(String(SEMANTIC_KNOWLEDGE_SCHEMA_VERSION));
            this.db.exec("COMMIT");
        } catch (error) {
            try { this.db.exec("ROLLBACK"); } catch { /* preserve the original error */ }
            throw error;
        }
    }

    /**
     * v0.8.20.1: whether the store is already there. One that is has this schema and every table and column of it, or it is not
     * opened (an error; nothing is converted, in either mode). false: none of its tables exists yet (a store to be made).
     */
    private checkStore(): boolean {
        const { tables, probe } = semanticShape();
        const found = this.statement(`SELECT COUNT(*) AS found FROM sqlite_master WHERE type='table' AND name IN (${tables.map(() => "?").join(",")})`).get(...tables) as { found: number };
        if (Number(found.found) === 0) return false;
        let stored: string | null = null;
        try { stored = String((this.statement("SELECT value FROM semantic_meta WHERE key='schema_version'").get() as { value?: unknown } | undefined)?.value ?? "") || null; }
        catch { /* no semantic_meta: a store without a schema */ }
        if (stored !== String(SEMANTIC_KNOWLEDGE_SCHEMA_VERSION)) {
            throw new Error(`The Semantic Knowledge of ${this.characterId} has ${stored === null ? "no schema" : `schema ${stored}`}; this version needs ${SEMANTIC_KNOWLEDGE_SCHEMA_VERSION}.`);
        }
        // The columns are looked at once per state of the file's tables (SQLite counts their changes), not at every open.
        const changes = Number((this.statement("PRAGMA schema_version").get() as { schema_version: number }).schema_version);
        if (shapeSeen.get(this.dbPath) === changes) return true;
        try { this.statement(probe); }
        catch (error) { throw new Error(`The Semantic Knowledge of ${this.characterId} is not of the shape of schema ${SEMANTIC_KNOWLEDGE_SCHEMA_VERSION}: ${error instanceof Error ? error.message : String(error)}`); }
        shapeSeen.set(this.dbPath, changes);
        return true;
    }

    private hasLexicalRecallIndex(): boolean {
        try {
            const row = this.statement("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name='knowledge_claims_fts'").get() as { found?: unknown } | undefined;
            return Boolean(row?.found);
        } catch (error) {
            detailedDiagnostic("SemanticKnowledgeDB", `FTS index probe failed for ${this.characterId}; treating lexical recall as unavailable`, error);
            return false;
        }
    }

    private ensureLexicalRecallIndex(): void {
        try {
            this.db.exec(`
                CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_claims_fts
                USING fts5(claim_id UNINDEXED, claim_text, tokenize='trigram');

                CREATE TRIGGER IF NOT EXISTS knowledge_claims_fts_ai
                AFTER INSERT ON knowledge_claims
                WHEN new.current_revision_id IS NOT NULL
                  AND new.status NOT IN ('retracted','superseded')
                BEGIN
                    INSERT INTO knowledge_claims_fts(claim_id, claim_text)
                    SELECT new.id, r.claim_text
                    FROM knowledge_claim_revisions r
                    WHERE r.id = new.current_revision_id;
                END;

                CREATE TRIGGER IF NOT EXISTS knowledge_claims_fts_ad
                AFTER DELETE ON knowledge_claims
                BEGIN
                    DELETE FROM knowledge_claims_fts WHERE claim_id = old.id;
                END;

                CREATE TRIGGER IF NOT EXISTS knowledge_claims_fts_au
                AFTER UPDATE ON knowledge_claims
                BEGIN
                    DELETE FROM knowledge_claims_fts WHERE claim_id = old.id;
                    INSERT INTO knowledge_claims_fts(claim_id, claim_text)
                    SELECT new.id, r.claim_text
                    FROM knowledge_claim_revisions r
                    WHERE r.id = new.current_revision_id
                      AND new.status NOT IN ('retracted','superseded');
                END;
            `);
            this.statement("INSERT INTO semantic_meta(key,value) VALUES('lexical_fts_version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
                .run(String(SEMANTIC_LEXICAL_FTS_VERSION));
            this.lexicalFtsEnabled = true;
        } catch (error) {
            this.lexicalFtsEnabled = false;
            console.warn(`[SemanticKnowledge] SQLite trigram FTS unavailable; Semantic Recall uses bounded scan: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    schemaVersion(): number {
        const row = this.statement("SELECT value FROM semantic_meta WHERE key='schema_version'").get() as { value?: unknown } | undefined;
        return Number(row?.value ?? 0);
    }

    createSource(input: KnowledgeSourceInsert): KnowledgeSourceRecord {
        this.observedOriginCache = null;
        const id = randomUUID();
        const timestamp = nowIso();
        const sourceType = input.sourceType;
        if (!["web", "attachment", "manual", "import", "other"].includes(sourceType)) throw new Error("Unsupported sourceType.");
        const locator = normalizedOptional(input.locator);
        const title = normalizedOptional(input.title);
        const capturedAt = validateIsoOrNull(input.capturedAt, "capturedAt");
        const contentHash = normalizedOptional(input.contentHash);
        const given = metadataInput(input.metadataJson);
        const metadata = sourceType === "web" ? withAddressPageKind(locator, given) : given;
        const metadataJson = metadata ? JSON.stringify(metadata) : null;
        this.statement(`
            INSERT INTO knowledge_sources(id, source_type, locator, title, captured_at, content_hash, metadata_json, created_at, updated_at)
            VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(id, sourceType, locator, title, capturedAt, contentHash, metadataJson, timestamp, timestamp);
        // v0.8.13.53: its URL key and the work its address names.
        try { this.recordSourceIdentity(id); } catch (error) { detailedDiagnostic("SemanticKnowledgeDB", `source identity not recorded for ${id}`, error); }
        return this.source(id)!;
    }

    source(sourceId: string): KnowledgeSourceRecord | null {
        const row = this.statement("SELECT * FROM knowledge_sources WHERE id=?").get(sourceId) as Record<string, unknown> | undefined;
        if (!row) return null;
        const source = sourceRow(row);
        const trace = sourceReferenceTrace(source);
        return trace ? withMetadataOf({ ...source, referenceTrace: trace }, source) : source;
    }

    /** Update only reference metadata for the SAME immutable source body. Never duplicate the body. */
    recordSourceReferenceTrace(sourceId: string, metadata: Record<string, unknown> | null | undefined): void {
        const trace = referenceTraceOf(metadata?.referenceTrace);
        if (!trace) return;
        const source = this.source(sourceId);
        if (!source) throw new Error(`Unknown sourceId: ${sourceId}`);
        // v0.8.22.34 (R10): the Source's metadata by its one reader; metadata that cannot be read is an error, and nothing is
        // written over it (it was read as empty here, and the trace was written in its place).
        const existing = { ...sourceMetadata(source) }; // a copy: what was read is shared by the record's readers (source-metadata.ts)
        this.observedOriginCache = null;
        const old = referenceTraceOf(existing.referenceTrace);
        // Capture historical observations without retaining duplicate full-text Evidence records.
        const history = Array.isArray(existing.referenceTraceHistory) ? [...existing.referenceTraceHistory] : []; // a copy too: the list is the kept record's
        if (old) {
            carryKnownTargets(trace, old);
            if (sameObservation(old, trace)) return;
            history.push(old);
        }
        existing.referenceTrace = trace;
        if (history.length) existing.referenceTraceHistory = history;
        this.statement("UPDATE knowledge_sources SET metadata_json=?, updated_at=? WHERE id=?")
            .run(JSON.stringify(existing), nowIso(), sourceId);
    }

    observedSourceOrigins(): Map<string, string> {
        const dataVersion = Number((this.statement("PRAGMA data_version").get() as { data_version: number }).data_version);
        if (this.observedOriginCache && this.observedOriginDataVersion === dataVersion) return this.observedOriginCache;
        const rows = this.statement("SELECT * FROM knowledge_sources").all() as Array<Record<string, unknown>>;
        // v0.8.22.38: the version and the groups are kept together, once the groups are made. The version was kept first:
        // when a row could not be read, the next call found the version the same and gave the groups made before the change.
        const groups = sourceOriginGroups(rows.map(sourceRow));
        this.observedOriginDataVersion = dataVersion;
        this.observedOriginCache = groups;
        return groups;
    }

    /** A later continuation can resolve a prior frontier without rewriting the immutable task history. */
    resolveKnownReferenceTargets(): void {
        const rows = this.statement("SELECT * FROM knowledge_sources WHERE source_type='web'").all() as Array<Record<string, unknown>>;
        const sources = rows.map(sourceRow);
        const known = new Map<string, KnowledgeSourceRecord>();
        for (const source of sources) {
            if (source.locator && this.statement("SELECT 1 FROM knowledge_evidence WHERE source_id=? LIMIT 1").get(source.id)) {
                const previous = known.get(source.locator);
                if (!previous || source.createdAt > previous.createdAt) known.set(source.locator, source);
            }
        }
        for (const source of sources) {
            const trace = readReferenceTrace(source.metadataJson);
            if (!trace) continue;
            let changed = false;
            for (const reference of trace.references) {
                if (reference.status === "failed" || reference.status === "cycle") continue;
                const target = known.get(reference.resolvedUrl ?? reference.url);
                if (!target) continue;
                if (reference.targetSourceId !== target.id || reference.status !== "fetched") {
                    reference.targetSourceId = target.id;
                    if (target.contentHash) reference.targetContentHash = target.contentHash;
                    reference.status = "fetched";
                    reference.resolvedUrl = target.locator!;
                    changed = true;
                }
            }
            if (changed) this.recordSourceReferenceTrace(source.id, { referenceTrace: trace });
        }
    }

    /** Latest finished (non-pending) run of the same seed, i.e. the run a continuation builds on. */
    previousAutonomousResearchRun(seedKey: string, excludingRunId: string): AutonomousResearchRunRecord | null {
        const row = this.statement(`SELECT * FROM knowledge_autonomous_research_runs WHERE seed_key=? AND id<>?
            AND status<>'pending' ORDER BY created_at DESC, rowid DESC LIMIT 1`).get(seedKey, excludingRunId) as Record<string, unknown> | undefined;
        return row ? autonomousRunRow(row) : null;
    }

    setAutonomousResearchDepth(runId: string, depth: number): void {
        this.statement("UPDATE knowledge_autonomous_research_runs SET depth=? WHERE id=?")
            .run(Math.max(1, Math.trunc(depth)), runId);
    }

    createEvidence(input: KnowledgeEvidenceInsert): KnowledgeEvidenceRecord {
        const sourceId = String(input.sourceId ?? "").trim();
        if (!this.source(sourceId)) throw new Error(`Unknown sourceId: ${sourceId || "(blank)"}`);
        const information = String(input.information ?? "").replace(/\r\n?/gu, "\n").trim();
        if (!information) throw new Error("Evidence information is required.");
        checkEvidenceKinds(input);
        const sourceReferenceJson = referenceInput(input.sourceReferenceJson);
        const contentHash = createHash("sha256").update(information, "utf8").digest("hex");
        const existing = this.statement(`
            SELECT * FROM knowledge_evidence
            WHERE source_id=? AND content_hash=? AND acquisition_basis=? AND report_relation=? AND source_reference_json=?
            LIMIT 1
        `).get(sourceId, contentHash, input.acquisitionBasis, input.reportRelation, sourceReferenceJson) as Record<string, unknown> | undefined;
        if (existing) return evidenceRow(existing);
        const id = randomUUID();
        const createdAt = nowIso();
        this.statement(`
            INSERT INTO knowledge_evidence(
                id, source_id, information, acquisition_basis, report_relation, preservation,
                source_reference_json, content_hash, safety_state, created_at
            ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            id, sourceId, information, input.acquisitionBasis, input.reportRelation, input.preservation,
            sourceReferenceJson, contentHash, input.safetyState, createdAt,
        );
        // v0.8.13.53: the text can name the work (a DOI or PMID printed on the page).
        try { this.recordSourceIdentity(sourceId); } catch (error) { detailedDiagnostic("SemanticKnowledgeDB", `source identity not recorded for ${sourceId}`, error); }
        return this.evidence(id)!;
    }

    evidence(evidenceId: string): KnowledgeEvidenceRecord | null {
        const row = this.statement("SELECT * FROM knowledge_evidence WHERE id=?").get(evidenceId) as Record<string, unknown> | undefined;
        return row ? evidenceRow(row) : null;
    }

    findWebEvidence(sourceId: string, contentHash: string, acquisitionBasis: string, reportRelation: string): KnowledgeEvidenceRecord | null {
        const rows = this.statement(`SELECT * FROM knowledge_evidence
            WHERE source_id=? AND content_hash=? AND acquisition_basis=? AND report_relation=? ORDER BY created_at, id`)
            .all(sourceId, contentHash, acquisitionBasis, reportRelation) as Record<string, unknown>[];
        // v0.8.22.34 (R10): a reference that cannot be read is an error naming the Evidence (it was passed over as "not a snapshot to use again").
        return rows.map(evidenceRow).find((evidence) => parseEvidenceSourceReference(evidence.sourceReferenceJson, evidence.id).kind === "web") ?? null;
    }

    updateWebEvidenceReference(evidenceId: string, reference: string): KnowledgeEvidenceRecord {
        const parsed = JSON.parse(reference);
        if (parsed?.kind !== "web") throw new Error("Web Evidence reference required.");
        // Update only reference metadata. Never rewrite the existing information body.
        this.statement("UPDATE knowledge_evidence SET source_reference_json=? WHERE id=?")
            .run(JSON.stringify(parsed), evidenceId);
        return this.evidence(evidenceId)!;
    }

    evidenceReferencesForSource(sourceId: string): string[] {
        // Recall must not load full Evidence bodies just to show an archive link.
        // v0.8.22.34 (R10): each reference is looked at here, where its row is known (an error naming the Evidence).
        return (this.statement("SELECT id, source_reference_json FROM knowledge_evidence WHERE source_id=? ORDER BY created_at DESC, id DESC")
            .all(sourceId) as Array<{ id: string; source_reference_json: string }>).map((row) => {
            parseEvidenceSourceReference(row.source_reference_json, row.id);
            return row.source_reference_json;
        });
    }

    listEvidence(limit = 100, sourceId?: string | null): KnowledgeEvidenceRecord[] {
        const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
        const normalizedSourceId = normalizedOptional(sourceId);
        const rows = normalizedSourceId
            ? this.statement("SELECT * FROM knowledge_evidence WHERE source_id=? ORDER BY created_at DESC, id DESC LIMIT ?").all(normalizedSourceId, safeLimit)
            : this.statement("SELECT * FROM knowledge_evidence ORDER BY created_at DESC, id DESC LIMIT ?").all(safeLimit);
        return (rows as Record<string, unknown>[]).map(evidenceRow);
    }

    private updateEvidenceSafetyState(sourceId: string, safetyState: SafetyState): void {
        this.statement("UPDATE knowledge_evidence SET safety_state=? WHERE source_id=?").run(safetyState, sourceId);
    }

    recordSourceSafetyAssessment(sourceId: string, input: KnowledgeSourceSafetyInput): KnowledgeSourceSafetyRecord {
        const source = this.source(sourceId);
        if (!source) throw new Error(`Unknown sourceId: ${sourceId}`);
        if (!['low', 'medium', 'high'].includes(input.riskLevel)) throw new Error('Unsupported source safety risk level.');
        const assessorVersion = String(input.assessorVersion ?? '').trim();
        if (!assessorVersion) throw new Error('Source safety assessorVersion is required.');
        const contentHash = normalizedOptional(input.contentHash ?? source.contentHash);
        const flags = [...new Set((input.flags ?? []).map((item) => String(item).trim()).filter(Boolean))].sort();
        const existing = this.statement(`
            SELECT * FROM knowledge_source_safety_assessments
            WHERE source_id=? AND COALESCE(content_hash,'')=COALESCE(?, '') AND assessor_version=?
            ORDER BY created_at DESC LIMIT 1
        `).get(sourceId, contentHash, assessorVersion) as Record<string, unknown> | undefined;
        if (existing) return sourceSafetyRow(existing);
        const id = randomUUID();
        const timestamp = nowIso();
        this.statement(`
            INSERT INTO knowledge_source_safety_assessments(
                id, source_id, content_hash, risk_level, flags_json, validation_eligible, sole_recall_eligible, assessor_version, created_at
            ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            id, sourceId, contentHash, input.riskLevel, JSON.stringify(flags),
            input.validationEligible ? 1 : 0, input.soleRecallEligible ? 1 : 0, assessorVersion, timestamp,
        );
        this.updateEvidenceSafetyState(sourceId, safetyStateFromSourceSafety(input));
        return this.sourceSafety(sourceId)!;
    }

    sourceSafety(sourceId: string): KnowledgeSourceSafetyRecord | null {
        const row = this.statement(`
            SELECT * FROM knowledge_source_safety_assessments
            WHERE source_id=?
            ORDER BY created_at DESC, id DESC LIMIT 1
        `).get(sourceId) as Record<string, unknown> | undefined;
        return row ? sourceSafetyRow(row) : null;
    }

    sourceSafetyOrLegacyDefault(sourceId: string): KnowledgeSourceSafetyRecord {
        const stored = this.sourceSafety(sourceId);
        if (stored) return stored;
        return {
            id: `legacy:${sourceId}`,
            sourceId,
            contentHash: this.source(sourceId)?.contentHash ?? null,
            riskLevel: 'unknown',
            flags: [],
            validationEligible: true,
            soleRecallEligible: true,
            assessorVersion: 'legacy-unassessed',
            createdAt: this.source(sourceId)?.createdAt ?? nowIso(),
        };
    }

    findSource(sourceType: KnowledgeSourceType, locator: string | null, contentHash: string): KnowledgeSourceRecord | null {
        const normalizedLocator = normalizedOptional(locator);
        const row = this.statement(`
            SELECT * FROM knowledge_sources
            WHERE source_type=? AND content_hash=? AND COALESCE(locator,'')=COALESCE(?, '')
            ORDER BY created_at DESC LIMIT 1
        `).get(sourceType, contentHash, normalizedLocator) as Record<string, unknown> | undefined;
        return row ? sourceRow(row) : null;
    }

    sourceClaimTexts(sourceId: string): string[] {
        const rows = this.statement(`
            SELECT r.claim_text
            FROM knowledge_revision_sources e
            JOIN knowledge_claims c ON c.current_revision_id=e.revision_id
            JOIN knowledge_claim_revisions r ON r.id=c.current_revision_id
            WHERE e.source_id=?
            GROUP BY r.claim_text
            ORDER BY r.claim_text
        `).all(sourceId) as Array<{ claim_text?: unknown }>;
        return rows.map((row) => String(row.claim_text ?? "")).filter(Boolean);
    }

    sourceClaimIds(sourceId: string): string[] {
        const rows = this.statement(`
            SELECT c.id
            FROM knowledge_revision_sources e
            JOIN knowledge_claims c ON c.current_revision_id=e.revision_id
            WHERE e.source_id=?
            GROUP BY c.id
            ORDER BY c.id
        `).all(sourceId) as Array<{ id?: unknown }>;
        return rows.map((row) => String(row.id ?? "")).filter(Boolean);
    }

    sourceHasCompletedResearch(sourceId: string): boolean {
        const row = this.statement(`
            SELECT 1 AS found FROM research_task_sources
            WHERE source_id=? AND status IN ('complete','reused')
            LIMIT 1
        `).get(sourceId) as { found?: unknown } | undefined;
        return Boolean(row?.found);
    }

    /** The stored full text (Evidence body) of a Source, matching the Source's content hash. */
    sourceStoredText(sourceId: string): string | null {
        const source = this.source(sourceId);
        if (!source?.contentHash) return null;
        const row = this.statement(`SELECT information FROM knowledge_evidence WHERE source_id=? AND content_hash=?
            ORDER BY created_at, id LIMIT 1`).get(sourceId, source.contentHash) as { information?: unknown } | undefined;
        return typeof row?.information === "string" && row.information ? row.information : null;
    }

    researchSourceProgress(sourceId: string): ResearchSourceProgressRecord | null {
        const row = this.statement("SELECT * FROM research_source_progress WHERE source_id=?").get(sourceId) as Record<string, unknown> | undefined;
        if (!row) return null;
        // v0.8.22.34 (R10): the list as it is written; one that cannot be read is an error (it was "no models").
        const modelIds = requiredColumn(row.model_ids_json, `research_source_progress.model_ids_json of the Source ${sourceId}`, storedStrings);
        return {
            sourceId: String(row.source_id), contentHash: String(row.content_hash),
            processedChars: Number(row.processed_chars ?? 0), chunksDone: Number(row.chunks_done ?? 0),
            attempts: Number(row.attempts ?? 0), status: String(row.status) as ResearchSourceProgressRecord["status"],
            modelIds, error: row.error == null ? null : String(row.error), updatedAt: String(row.updated_at),
        };
    }

    /** Count one attempt at the current chunk before the model call (survives a crash/kill mid-call). */
    beginResearchChunkAttempt(sourceId: string, contentHash: string): ResearchSourceProgressRecord {
        const timestamp = nowIso();
        const existing = this.researchSourceProgress(sourceId);
        if (existing && existing.contentHash !== contentHash) this.clearResearchSourceProgress(sourceId);
        this.statement(`
            INSERT INTO research_source_progress(source_id, content_hash, processed_chars, chunks_done, attempts, status, model_ids_json, error, updated_at)
            VALUES(?, ?, 0, 0, 1, 'in-progress', '[]', NULL, ?)
            ON CONFLICT(source_id) DO UPDATE SET attempts=attempts+1, updated_at=excluded.updated_at
        `).run(sourceId, contentHash, timestamp);
        return this.researchSourceProgress(sourceId)!;
    }

    /** A cadence pause happens before any provider request, so it is not an attempt. */
    revertResearchChunkAttempt(sourceId: string): void {
        this.statement("UPDATE research_source_progress SET attempts=MAX(0, attempts-1), updated_at=? WHERE source_id=?")
            .run(nowIso(), sourceId);
    }

    recordResearchChunkProgress(sourceId: string, processedChars: number, chunksDone: number, modelIds: readonly string[]): void {
        this.statement(`UPDATE research_source_progress SET processed_chars=?, chunks_done=?, attempts=0, model_ids_json=?, error=NULL, updated_at=?
            WHERE source_id=?`).run(Math.max(0, Math.trunc(processedChars)), Math.max(0, Math.trunc(chunksDone)),
            JSON.stringify([...new Set(modelIds)]), nowIso(), sourceId);
    }

    failResearchSourceProgress(sourceId: string, error: string): void {
        this.statement("UPDATE research_source_progress SET status='failed', error=?, updated_at=? WHERE source_id=?")
            .run(String(error), nowIso(), sourceId); // v0.8.23.4.2 (T87, R27): whole (until then cut at 2,000 characters)
    }

    clearResearchSourceProgress(sourceId: string): void {
        this.statement("DELETE FROM research_source_progress WHERE source_id=?").run(sourceId);
    }

    createResearchTask(topic?: string | null): ResearchTaskRecord {
        const id = randomUUID();
        const timestamp = nowIso();
        const normalizedTopic = normalizedOptional(topic);
        // v0.8.23.4.1 (T87): a topic of any length (until then over 2,000 characters was refused)
        this.statement(`
            INSERT INTO research_tasks(id, topic, status, source_count, claim_count, created_at, updated_at, completed_at)
            VALUES(?, ?, 'pending', 0, 0, ?, ?, NULL)
        `).run(id, normalizedTopic, timestamp, timestamp);
        return this.researchTask(id)!;
    }

    researchTask(taskId: string): ResearchTaskRecord | null {
        const row = this.statement("SELECT * FROM research_tasks WHERE id=?").get(taskId) as Record<string, unknown> | undefined;
        if (!row) return null;
        return {
            id: String(row.id),
            topic: row.topic == null ? null : String(row.topic),
            status: String(row.status) as ResearchTaskStatus,
            sourceCount: Number(row.source_count ?? 0),
            claimCount: Number(row.claim_count ?? 0),
            createdAt: String(row.created_at),
            updatedAt: String(row.updated_at),
            completedAt: row.completed_at == null ? null : String(row.completed_at),
        };
    }

    attachResearchTaskSource(taskId: string, sourceId: string, presentationOrder: number): ResearchTaskSourceRecord {
        if (!this.researchTask(taskId)) throw new Error(`Unknown research task: ${taskId}`);
        if (!this.source(sourceId)) throw new Error(`Unknown sourceId: ${sourceId}`);
        if (!Number.isInteger(presentationOrder) || presentationOrder < 0) throw new Error("presentationOrder must be a non-negative integer.");
        const timestamp = nowIso();
        this.statement(`
            INSERT INTO research_task_sources(task_id, source_id, presentation_order, status, model_ids_json, error, created_at, completed_at)
            VALUES(?, ?, ?, 'pending', NULL, NULL, ?, NULL)
        `).run(taskId, sourceId, presentationOrder, timestamp);
        this.statement(`UPDATE research_tasks SET source_count=source_count+1, updated_at=? WHERE id=?`).run(timestamp, taskId);
        return this.researchTaskSource(taskId, sourceId)!;
    }

    researchTaskSource(taskId: string, sourceId: string): ResearchTaskSourceRecord | null {
        const row = this.statement("SELECT * FROM research_task_sources WHERE task_id=? AND source_id=?").get(taskId, sourceId) as Record<string, unknown> | undefined;
        if (!row) return null;
        return {
            taskId: String(row.task_id),
            sourceId: String(row.source_id),
            presentationOrder: Number(row.presentation_order),
            status: String(row.status) as ResearchTaskSourceStatus,
            modelIdsJson: row.model_ids_json == null ? null : String(row.model_ids_json),
            error: row.error == null ? null : String(row.error),
            createdAt: String(row.created_at),
            completedAt: row.completed_at == null ? null : String(row.completed_at),
        };
    }

    completeResearchTaskSource(taskId: string, sourceId: string, status: Exclude<ResearchTaskSourceStatus, "pending">, modelIds: readonly string[], error?: string | null): void {
        const timestamp = nowIso();
        this.statement(`
            UPDATE research_task_sources SET status=?, model_ids_json=?, error=?, completed_at=?
            WHERE task_id=? AND source_id=?
        `).run(status, JSON.stringify([...modelIds]), normalizedOptional(error), timestamp, taskId, sourceId);
    }

    /**
     * Cadence pause is not a source failure. An untouched pending row is removed (as before); a row whose
     * Source made chunk progress in this task stays 'pending' with a note. Either way this audit task closes
     * as partial. Resumable progress itself lives in research_source_progress, never in this row.
     */
    pauseResearchTaskBeforeSource(taskId: string, sourceId: string, progressNote?: string | null): void {
        const timestamp = nowIso();
        if (progressNote) {
            const result = this.statement("UPDATE research_task_sources SET error=? WHERE task_id=? AND source_id=? AND status='pending'")
                .run(String(progressNote), taskId, sourceId); // v0.8.23.4.2 (T87, R27): whole (until then cut at 2,000 characters)
            if (Number(result.changes ?? 0) > 0) this.statement(`UPDATE research_tasks SET status='partial', updated_at=?, completed_at=? WHERE id=?`)
                .run(timestamp, timestamp, taskId);
            return;
        }
        const result = this.statement("DELETE FROM research_task_sources WHERE task_id=? AND source_id=? AND status='pending'").run(taskId, sourceId);
        if (Number(result.changes ?? 0) > 0) {
            this.statement(`UPDATE research_tasks SET status='partial', source_count=MAX(0,source_count-1), updated_at=?, completed_at=? WHERE id=?`)
                .run(timestamp, timestamp, taskId);
        }
    }

    finalizeResearchTask(taskId: string): ResearchTaskRecord {
        const sourceRows = this.statement(`SELECT status, source_id FROM research_task_sources WHERE task_id=?`).all(taskId) as Array<Record<string, unknown>>;
        const completed = sourceRows.filter((row) => row.status === "complete" || row.status === "reused").length;
        const failed = sourceRows.filter((row) => row.status === "failed").length;
        const status: ResearchTaskStatus = failed === 0 ? "complete" : completed === 0 ? "failed" : "partial";
        const claimCount = sourceRows.reduce((sum, row) => sum + this.sourceClaimTexts(String(row.source_id)).length, 0);
        const timestamp = nowIso();
        this.statement(`UPDATE research_tasks SET status=?, claim_count=?, updated_at=?, completed_at=? WHERE id=?`)
            .run(status, claimCount, timestamp, timestamp, taskId);
        return this.researchTask(taskId)!;
    }

    currentRevision(claimId: string): KnowledgeClaimRevisionRecord | null {
        const claim = this.claim(claimId);
        if (!claim) return null;
        const row = this.statement(`SELECT * FROM knowledge_claim_revisions WHERE id=?`).get(claim.currentRevisionId) as Record<string, unknown> | undefined;
        return row ? revisionRow(row) : null;
    }

    attachRevisionSource(revisionId: string, sourceId: string, stance: KnowledgeEvidenceStance): void {
        const revision = this.statement(`SELECT 1 AS found FROM knowledge_claim_revisions WHERE id=?`).get(revisionId) as { found?: unknown } | undefined;
        if (!revision?.found) throw new Error(`Unknown revisionId: ${revisionId}`);
        if (!this.source(sourceId)) throw new Error(`Unknown sourceId: ${sourceId}`);
        if (!["supports", "contradicts", "mentions"].includes(stance)) throw new Error("Unsupported evidence stance.");
        this.statement(`INSERT OR IGNORE INTO knowledge_revision_sources(revision_id, source_id, stance, created_at) VALUES(?, ?, ?, ?)`)
            .run(revisionId, sourceId, stance, nowIso());
    }

    copyRevisionSources(fromRevisionId: string, toRevisionId: string): void {
        const rows = this.revisionSources(fromRevisionId);
        for (const row of rows) this.attachRevisionSource(toRevisionId, row.sourceId, row.stance);
    }

    createRevalidationRun(claimId: string): RevalidationRunRecord {
        const claim = this.claim(claimId);
        if (!claim) throw new Error(`Unknown claimId: ${claimId}`);
        if (claim.status === "retracted" || claim.status === "superseded") {
            throw new Error(`Claim ${claimId} is inactive (${claim.status}) and cannot be revalidated.`);
        }
        const id = randomUUID();
        const timestamp = nowIso();
        this.statement(`
            INSERT INTO knowledge_revalidation_runs(id, claim_id, base_revision_id, status, source_count, result_count, created_at, updated_at, completed_at)
            VALUES(?, ?, ?, 'pending', 0, 0, ?, ?, NULL)
        `).run(id, claimId, claim.currentRevisionId, timestamp, timestamp);
        return this.revalidationRun(id)!;
    }

    revalidationRun(runId: string): RevalidationRunRecord | null {
        const row = this.statement(`SELECT * FROM knowledge_revalidation_runs WHERE id=?`).get(runId) as Record<string, unknown> | undefined;
        if (!row) return null;
        return {
            id: String(row.id),
            claimId: String(row.claim_id),
            baseRevisionId: String(row.base_revision_id),
            status: String(row.status) as RevalidationRunStatus,
            sourceCount: Number(row.source_count ?? 0),
            resultCount: Number(row.result_count ?? 0),
            createdAt: String(row.created_at),
            updatedAt: String(row.updated_at),
            completedAt: row.completed_at == null ? null : String(row.completed_at),
        };
    }

    /** v0.8.13.50: the page kind judged by the model that read the page (and which model), on the Source's metadata. */
    setSourcePageKind(sourceId: string, kind: ResearchPageKind, judgedBy: string): void {
        const record = this.source(sourceId);
        if (!record) return;
        // v0.8.22.34 (R10): metadata that cannot be read is an error, and nothing is written over it (it was replaced by the kind alone).
        const metadata = sourceMetadata(record) ?? {};
        if (metadata.pageKind === kind) return;
        this.statement("UPDATE knowledge_sources SET metadata_json=?, updated_at=? WHERE id=?")
            .run(JSON.stringify({ ...metadata, pageKind: kind, pageKindBy: judgedBy }), nowIso(), sourceId);
        this.observedOriginCache = null;
    }
    /** v0.8.13.48: the lineage after the evaluator's reading (independence may become false, never true). */
    setRevalidationSourceLineage(runId: string, sourceId: string, independent: boolean, lineageNote: LineageNote): void {
        this.statement(`UPDATE knowledge_revalidation_sources SET independent=CASE WHEN ? = 0 THEN 0 ELSE independent END, lineage_note=? WHERE run_id=? AND source_id=?`)
            .run(independent ? 1 : 0, JSON.stringify(lineageNote), runId, sourceId);
    }
    attachRevalidationSource(runId: string, sourceId: string, presentationOrder: number, independent: boolean, lineageNote: LineageNote | null = null): RevalidationSourceRecord {
        if (!this.revalidationRun(runId)) throw new Error(`Unknown revalidation run: ${runId}`);
        if (!this.source(sourceId)) throw new Error(`Unknown sourceId: ${sourceId}`);
        if (!Number.isInteger(presentationOrder) || presentationOrder < 0) throw new Error("presentationOrder must be a non-negative integer.");
        const timestamp = nowIso();
        this.statement(`
            INSERT INTO knowledge_revalidation_sources(run_id, source_id, presentation_order, status, verdict, independent, rationale, model_id, error, created_at, completed_at, lineage_note)
            VALUES(?, ?, ?, 'pending', NULL, ?, NULL, NULL, NULL, ?, NULL, ?)
        `).run(runId, sourceId, presentationOrder, independent ? 1 : 0, timestamp, lineageNote ? JSON.stringify(lineageNote) : null);
        this.statement(`UPDATE knowledge_revalidation_runs SET source_count=source_count+1, updated_at=? WHERE id=?`).run(timestamp, runId);
        return this.revalidationSource(runId, sourceId)!;
    }

    revalidationSource(runId: string, sourceId: string): RevalidationSourceRecord | null {
        const row = this.statement(`SELECT * FROM knowledge_revalidation_sources WHERE run_id=? AND source_id=?`).get(runId, sourceId) as Record<string, unknown> | undefined;
        if (!row) return null;
        return {
            runId: String(row.run_id),
            sourceId: String(row.source_id),
            presentationOrder: Number(row.presentation_order),
            status: String(row.status) as RevalidationSourceStatus,
            verdict: row.verdict == null ? null : String(row.verdict) as RevalidationVerdict,
            independent: Number(row.independent ?? 0) === 1,
            rationale: row.rationale == null ? null : String(row.rationale),
            modelId: row.model_id == null ? null : String(row.model_id),
            error: row.error == null ? null : String(row.error),
            createdAt: String(row.created_at),
            completedAt: row.completed_at == null ? null : String(row.completed_at),
        };
    }

    completeRevalidationSource(
        runId: string,
        sourceId: string,
        status: Exclude<RevalidationSourceStatus, "pending">,
        result?: { verdict: RevalidationVerdict; rationale?: string | null; modelId?: string | null; primarySource?: boolean } | null,
        error?: string | null,
    ): void {
        const timestamp = nowIso();
        this.statement(`
            UPDATE knowledge_revalidation_sources
            SET status=?, verdict=?, rationale=?, model_id=?, error=?, completed_at=?
            WHERE run_id=? AND source_id=?
        `).run(
            status,
            result?.verdict ?? null,
            normalizedOptional(result?.rationale),
            normalizedOptional(result?.modelId),
            normalizedOptional(error),
            timestamp,
            runId,
            sourceId,
        );
        if (result?.primarySource) {
            this.statement(`UPDATE knowledge_revalidation_sources SET primary_source=1 WHERE run_id=? AND source_id=?`).run(runId, sourceId);
        }
    }

    findReusableRevalidation(claimId: string, claimText: string, sourceId: string): RevalidationSourceRecord | null {
        const row = this.statement(`
            SELECT rs.*
            FROM knowledge_revalidation_sources rs
            JOIN knowledge_revalidation_runs rr ON rr.id=rs.run_id
            JOIN knowledge_claim_revisions br ON br.id=rr.base_revision_id
            WHERE rr.claim_id=? AND br.claim_text=? AND rs.source_id=?
              AND rs.status IN ('complete','reused') AND rs.verdict IS NOT NULL
            ORDER BY COALESCE(rs.completed_at, rs.created_at) DESC
            LIMIT 1
        `).get(claimId, claimText, sourceId) as Record<string, unknown> | undefined;
        if (!row) return null;
        return {
            runId: String(row.run_id),
            sourceId: String(row.source_id),
            presentationOrder: Number(row.presentation_order),
            status: String(row.status) as RevalidationSourceStatus,
            verdict: String(row.verdict) as RevalidationVerdict,
            independent: Number(row.independent ?? 0) === 1,
            primarySource: Number(row.primary_source ?? 0) === 1,
            rationale: row.rationale == null ? null : String(row.rationale),
            modelId: row.model_id == null ? null : String(row.model_id),
            error: row.error == null ? null : String(row.error),
            createdAt: String(row.created_at),
            completedAt: row.completed_at == null ? null : String(row.completed_at),
        };
    }

    finalizeRevalidationRun(runId: string): RevalidationRunRecord {
        const rows = this.statement(`SELECT status FROM knowledge_revalidation_sources WHERE run_id=?`).all(runId) as Array<Record<string, unknown>>;
        const complete = rows.filter((row) => row.status === "complete" || row.status === "reused").length;
        const failed = rows.filter((row) => row.status === "failed").length;
        const status: RevalidationRunStatus = failed === 0 ? "complete" : complete === 0 ? "failed" : "partial";
        const timestamp = nowIso();
        this.statement(`UPDATE knowledge_revalidation_runs SET status=?, result_count=?, updated_at=?, completed_at=? WHERE id=?`)
            .run(status, complete, timestamp, timestamp, runId);
        return this.revalidationRun(runId)!;
    }

    /**
     * v0.8.19.88 (the next ten most complex functions to 20 or less, by meaning; this was 115): what checking a
     * Claim against other Sources has shown, in parts: the latest verdict of each origin (latestVerdictsByOrigin), what
     * the page it was learned from showed (claimOriginReading), the lineages of the Sources (sourceLineages), the tally of
     * the verdicts (VerificationTally), the first reading, and the confidence (claimConfidence). The same results as before.
     */
    verificationSummary(claimId: string): ClaimVerificationSummary {
        const claim = this.claim(claimId);
        const current = this.currentRevision(claimId);
        if (!claim || !current) throw new Error(`Unknown claimId: ${claimId}`);
        const latestByOrigin = this.latestVerdictsByOrigin(claimId, current.claimText);
        const screenDisplay = isSearchDisplayClaim(current.claimText);
        const { originPageKinds, originAlsoShowedScreen, originShowedWork } = this.claimOriginReading(claimId, current, screenDisplay);
        const lineageOf = this.sourceLineages(latestByOrigin);
        const tally = new VerificationTally(this, latestByOrigin, lineageOf, screenDisplay);
        for (const result of latestByOrigin.values()) tally.add(result);
        const { highRiskSourceCount, safeSoleRecallSource } = this.currentSourcesSafety(current.id, tally);
        const { all, independent, primarySupports, supportsNotCounted, checked, lastVerifiedAt, seenSourceIds } = tally;
        for (const values of [...Object.values(all), ...Object.values(independent), primarySupports]) values.sort();
        const primarySourceConfirmed = primarySupports.length > 0;
        const first = firstReadingOf(latestByOrigin, originShowedWork, primarySourceConfirmed, independent.supports);
        if (first.sourceId) supportsNotCounted.push({ sourceId: first.sourceId, locator: this.source(first.sourceId)?.locator ?? null,
            why: "first-reading", with: null, ...(first.judgedByAi ? { judgedByAi: true } : {}) });
        const independentSupportingSiteCount = independent.supports.length - (first.firstReading ? 1 : 0);
        const eligibleSupportingOriginCount = independentSupportingSiteCount + (primarySourceConfirmed ? 1 : 0);
        const eligibleContradictingOriginCount = tally.contradictionOriginCount;
        const derivedStatus = derivedVerificationStatus(eligibleSupportingOriginCount, eligibleContradictingOriginCount);
        const confidence = claimConfidence(claim.status, derivedStatus, eligibleSupportingOriginCount, eligibleContradictingOriginCount, checked, safeSoleRecallSource);
        const confidenceBand: ClaimConfidenceBand = confidence >= 0.75 ? "high" : confidence >= 0.50 ? "moderate" : "low";
        const recallEligible = claim.status !== "retracted" && claim.status !== "superseded"
            && (safeSoleRecallSource || eligibleSupportingOriginCount > 0 || eligibleContradictingOriginCount > 0);
        return {
            claimId,
            claimText: current.claimText,
            supportingSources: all.supports,
            independentSupportingSources: independent.supports,
            contradictingSources: all.contradicts,
            independentContradictingSources: independent.contradicts,
            mentionSources: all.mentions,
            insufficientSources: all.insufficient,
            derivedStatus,
            confidence,
            confidenceBand,
            lastVerifiedAt,
            eligibleSupportingOriginCount,
            eligibleContradictingOriginCount,
            highRiskSourceCount,
            recallEligible,
            interpretationEligible: recallEligible,
            unknownIndependenceSources: [...seenSourceIds].filter((id) => Boolean(readReferenceTrace(this.source(id)?.metadataJson))).sort(),
            primarySourceConfirmed,
            primarySupportingSources: primarySupports,
            independentSupportingSiteCount,
            checked,
            primaryPageKinds: [...tally.primaryPageKinds].sort(),
            screenDisplay,
            originPageKinds,
            originAlsoShowedScreen,
            originShowedWork,
            firstReading: first.firstReading,
            firstReadingSourceId: first.sourceId,
            supportsNotCounted,
        };
    }

    /**
     * v0.8.19.88 (from verificationSummary): the latest verdict on the Claim's current text from each origin (a Source's
     * type and locator; a Source without a locator is its own origin), the newest first.
     */
    private latestVerdictsByOrigin(claimId: string, claimText: string): Map<string, LatestVerdict> {
        const rows = this.statement(`
            SELECT rs.run_id, rs.source_id, rs.verdict, rs.independent, rs.primary_source,
                   rs.lineage_note,
                   s.source_type, COALESCE(s.locator,'') AS locator,
                   COALESCE(rs.completed_at, rs.created_at) AS event_time
            FROM knowledge_revalidation_sources rs
            JOIN knowledge_revalidation_runs rr ON rr.id=rs.run_id
            JOIN knowledge_claim_revisions br ON br.id=rr.base_revision_id
            JOIN knowledge_sources s ON s.id=rs.source_id
            WHERE rr.claim_id=? AND br.claim_text=?
              AND rs.status IN ('complete','reused') AND rs.verdict IS NOT NULL
            ORDER BY event_time DESC, rs.run_id DESC
        `).all(claimId, claimText) as Array<Record<string, unknown>>;
        const latestByOrigin = new Map<string, LatestVerdict>();
        for (const row of rows) {
            const sourceId = String(row.source_id);
            const locator = String(row.locator ?? "");
            const originKey = locator ? `${String(row.source_type)}\n${locator}` : `id\n${sourceId}`;
            if (latestByOrigin.has(originKey)) continue;
            latestByOrigin.set(originKey, {
                sourceId,
                verdict: String(row.verdict) as RevalidationVerdict,
                independent: Number(row.independent ?? 0) === 1,
                primary: Number(row.primary_source ?? 0) === 1,
                eventTime: String(row.event_time),
                lineageNote: parseLineageNote(row.lineage_note, String(row.run_id), sourceId),
            });
        }
        return latestByOrigin;
    }

    /**
     * v0.8.13.41 (asked for by a Character): what kind of page the Claim was learned from, and whether that same page also
     * gave a Claim about a screen's own display (an error or notice may have been on it); whether it showed the work's
     * content at all. Information only: the confidence is not changed by it. (v0.8.19.88: from verificationSummary.)
     */
    private claimOriginReading(claimId: string, current: KnowledgeClaimRevisionRecord, screenDisplay: boolean): Pick<ClaimVerificationSummary, "originPageKinds" | "originAlsoShowedScreen" | "originShowedWork"> {
        const originRevision = this.claimHistory(claimId)[0] ?? current;
        const originSourceIds = [...new Set(this.revisionSources(originRevision.id).map((evidence) => evidence.sourceId))];
        const originPageKinds = [...new Set(originSourceIds.map((id) => sourcePageKind(this.source(id))))].sort();
        const originAlsoShowedScreen = !screenDisplay && originSourceIds.some((id) => this.sourceClaimTexts(id)
            .some((text) => text !== current.claimText && isSearchDisplayClaim(text)));
        const contentKinds = new Set<ResearchPageKind>(["full-text", "abstract", "other"]);
        const originShowedWork: "yes" | "no" | "unknown" = originAlsoShowedScreen ? "no"
            : originPageKinds.some((kind) => contentKinds.has(kind)) ? "yes"
                : originPageKinds.includes("unknown") || !originPageKinds.length ? "unknown" : "no";
        return { originPageKinds, originAlsoShowedScreen, originShowedWork };
    }

    /**
     * v0.8.13.45 (found in review): one lineage of information counts once. Pages of one site are one lineage, and so are a
     * page and its reprints on other sites (sourceOriginGroups); v0.8.13.53: and the pages of one work (its DOI, PubMed,
     * PMC, publisher and arXiv pages, its editions). The lineage of a Source, as a key (v0.8.19.88: from verificationSummary).
     */
    private sourceLineages(latestByOrigin: Map<string, LatestVerdict>): (sourceId: string) => string {
        const originGroups = this.observedSourceOrigins();
        const lineageParent = new Map<string, string>();
        const findLineage = (key: string): string => {
            let root = key;
            while (lineageParent.has(root) && lineageParent.get(root) !== root) root = lineageParent.get(root)!;
            lineageParent.set(key, root);
            return root;
        };
        const joinLineage = (a: string, b: string): void => { const ra = findLineage(a), rb = findLineage(b); if (ra !== rb) lineageParent.set(rb, ra); };
        const lineageKeys = (sourceId: string): string[] => {
            const record = this.source(sourceId);
            const keys = [`id\n${sourceId}`];
            const site = record?.sourceType === "web" ? sourceSite(record.locator) : null;
            if (site) keys.push(`site\n${site}`);
            const origin = originGroups.get(sourceId);
            if (origin) keys.push(`origin\n${origin}`);
            const work = this.workIdOf(sourceId);
            if (work) keys.push(`work\n${work}`);
            return keys;
        };
        for (const result of latestByOrigin.values()) {
            const keys = lineageKeys(result.sourceId);
            for (const key of keys.slice(1)) joinLineage(keys[0]!, key);
        }
        return (sourceId: string): string => findLineage(`id\n${sourceId}`);
    }

    /**
     * v0.8.19.88 (from verificationSummary): the high-risk Sources the checks did not see among the current revision's
     * (added to the tally's count), and whether any of the current Sources may be recalled on its own.
     */
    private currentSourcesSafety(revisionId: string, tally: VerificationTally): { highRiskSourceCount: number; safeSoleRecallSource: boolean } {
        const currentSourceIds = [...new Set(this.revisionSources(revisionId).map((evidence) => evidence.sourceId))];
        let highRiskSourceCount = tally.highRiskSourceCount;
        let safeSoleRecallSource = currentSourceIds.length === 0;
        for (const sourceId of currentSourceIds) {
            if (!tally.seenSourceIds.has(sourceId) && this.sourceSafetyOrLegacyDefault(sourceId).riskLevel === "high") highRiskSourceCount++;
            if (this.sourceSafetyOrLegacyDefault(sourceId).soleRecallEligible) safeSoleRecallSource = true;
        }
        return { highRiskSourceCount, safeSoleRecallSource };
    }

    /**
     * Unverified Claims scheduled research should check (revalidate against other Sources).
     * v0.8.13.36: only revalidation can raise a Claim above 0.30, and scheduled research never started from a Claim.
     * v0.8.13.38: checking is the Character's routine work and comes before exploring new topics; a Claim is not left at
     * 0.30 (once checked it stands at 0.40 or, supported, 0.55 and up). Candidates are still unverified and recall-eligible,
     * not checked since `checkedBefore` (a completed check) and not attempted since `attemptedBefore` (an attempt that found
     * nothing to check against is tried again sooner). Order: never checked first, then the longest unchecked; within that,
     * Claims about a search page's own display (hit counts, citation counts, "no articles found") last, newest first.
     */
    verificationCandidateClaimIds(checkedBefore: string, limit = 20, attemptedBefore = checkedBefore): string[] {
        const rows = this.statement(`
            SELECT c.id AS id, r.claim_text AS text,
                   COALESCE((SELECT MAX(rr.created_at) FROM knowledge_revalidation_runs rr
                             WHERE rr.claim_id=c.id AND rr.status IN ('complete','partial')), '') AS checked,
                   COALESCE((SELECT MAX(created_at) FROM knowledge_autonomous_research_runs WHERE seed_claim_id=c.id), '') AS attempted
            FROM knowledge_claims c JOIN knowledge_claim_revisions r ON r.id=c.current_revision_id
            WHERE c.status='unverified'
              AND (checked='' OR checked < ?) AND (attempted='' OR attempted < ?)
            ORDER BY checked='' DESC, checked ASC, c.created_at DESC, c.id
            LIMIT ?
        `).all(checkedBefore, attemptedBefore, Math.max(1, Math.trunc(limit) * 20)) as Array<{ id: string; text: string; checked: string }>;
        // v0.8.13.40: Claims about a screen's own display (search or access-check screens) are not offered at all.
        const ordered = rows.filter((row) => !isSearchDisplayClaim(row.text))
            .sort((a, b) => Number(a.checked !== "") - Number(b.checked !== ""));
        const result: string[] = [];
        for (const row of ordered) {
            if (result.length >= limit) break;
            const summary = this.verificationSummary(String(row.id));
            if (summary.derivedStatus === "unverified" && summary.recallEligible) result.push(String(row.id));
        }
        return result;
    }

    recordClaimAssessment(claimId: string, reason?: string | null): KnowledgeClaimAssessmentRecord {
        const claim = this.claim(claimId);
        const revision = this.currentRevision(claimId);
        if (!claim || !revision) throw new Error(`Unknown claimId: ${claimId}`);
        const summary = this.verificationSummary(claimId);
        const timestamp = nowIso();
        const id = randomUUID();
        this.statement(`
            INSERT INTO knowledge_claim_assessments(
                id, claim_id, based_on_claim_revision_id, status, confidence, confidence_band,
                independent_supporting_origin_count, contradicting_origin_count, high_risk_source_count,
                last_verified_at, reason, created_at,
                primary_confirmed, independent_site_count, checked, primary_page_kinds, screen_display,
                origin_page_kinds, origin_screen, origin_showed_work, first_reading, supports_not_counted
            ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            id, claimId, revision.id, claim.status, summary.confidence, summary.confidenceBand,
            summary.eligibleSupportingOriginCount, summary.eligibleContradictingOriginCount, summary.highRiskSourceCount,
            summary.lastVerifiedAt, normalizedOptional(reason), timestamp,
            summary.primarySourceConfirmed ? 1 : 0, summary.independentSupportingSiteCount, summary.checked ? 1 : 0,
            JSON.stringify(summary.primaryPageKinds), summary.screenDisplay ? 1 : 0,
            JSON.stringify(summary.originPageKinds), summary.originAlsoShowedScreen ? 1 : 0, summary.originShowedWork, summary.firstReading ? 1 : 0, JSON.stringify(summary.supportsNotCounted),
        );
        const row = this.statement(`SELECT * FROM knowledge_claim_assessments WHERE id=?`).get(id) as Record<string, unknown> | undefined;
        if (!row) throw new Error("Claim assessment insert failed.");
        return claimAssessmentRow(row);
    }

    currentClaimAssessment(claimId: string): KnowledgeClaimAssessmentRecord | null {
        const revision = this.currentRevision(claimId);
        if (!revision) return null;
        const row = this.statement(`
            SELECT * FROM knowledge_claim_assessments
            WHERE claim_id=? AND based_on_claim_revision_id=?
            ORDER BY created_at DESC, rowid DESC LIMIT 1
        `).get(claimId, revision.id) as Record<string, unknown> | undefined;
        return row ? claimAssessmentRow(row) : null;
    }

    claimAssessmentHistory(claimId: string): KnowledgeClaimAssessmentRecord[] {
        // v0.8.19.124: two in the same millisecond keep the order they were made in (rowid), not their random IDs' (a flaky choice)
        const rows = this.statement(`SELECT * FROM knowledge_claim_assessments WHERE claim_id=? ORDER BY created_at, rowid`).all(claimId) as Record<string, unknown>[];
        return rows.map(claimAssessmentRow);
    }

    addClaimRelation(fromClaimId: string, toClaimId: string, relationType: "superseded_by", reason?: string | null): KnowledgeClaimRelationRecord {
        if (fromClaimId === toClaimId) throw new Error("A Claim cannot supersede itself.");
        if (!this.claim(fromClaimId) || !this.claim(toClaimId)) throw new Error("Claim relation refers to an unknown Claim.");
        const timestamp = nowIso();
        this.statement(`
            INSERT INTO knowledge_claim_relations(from_claim_id, to_claim_id, relation_type, reason, created_at)
            VALUES(?, ?, ?, ?, ?)
            ON CONFLICT(from_claim_id, to_claim_id, relation_type) DO UPDATE SET reason=excluded.reason
        `).run(fromClaimId, toClaimId, relationType, normalizedOptional(reason), timestamp);
        const row = this.statement(`SELECT * FROM knowledge_claim_relations WHERE from_claim_id=? AND to_claim_id=? AND relation_type=?`)
            .get(fromClaimId, toClaimId, relationType) as Record<string, unknown>;
        return claimRelationRow(row);
    }

    claimRelationsFrom(claimId: string): KnowledgeClaimRelationRecord[] {
        return (this.statement(`SELECT * FROM knowledge_claim_relations WHERE from_claim_id=? ORDER BY created_at, to_claim_id`).all(claimId) as Record<string, unknown>[]).map(claimRelationRow);
    }

    claimRelationsTo(claimId: string): KnowledgeClaimRelationRecord[] {
        return (this.statement(`SELECT * FROM knowledge_claim_relations WHERE to_claim_id=? ORDER BY created_at, from_claim_id`).all(claimId) as Record<string, unknown>[]).map(claimRelationRow);
    }

    revalidationHistory(claimId: string): Array<{ run: RevalidationRunRecord; sources: RevalidationSourceRecord[] }> {
        const runs = this.statement(`SELECT id FROM knowledge_revalidation_runs WHERE claim_id=? ORDER BY created_at, id`).all(claimId) as Array<{ id?: unknown }>;
        return runs.map((row) => {
            const run = this.revalidationRun(String(row.id))!;
            const sourceRows = this.statement(`SELECT source_id FROM knowledge_revalidation_sources WHERE run_id=? ORDER BY presentation_order`).all(run.id) as Array<{ source_id?: unknown }>;
            return { run, sources: sourceRows.map((item) => this.revalidationSource(run.id, String(item.source_id))!).filter(Boolean) };
        });
    }

    createAutonomousResearchRun(input: {
        seedKey: string;
        seedKind: AutonomousResearchSeedKind;
        seedClaimId?: string | null;
        seedText: string;
        startReason: string;
        providerCallBudget: number;
        maxSources: number;
        depth?: number;
    }): AutonomousResearchRunRecord {
        const { seedKey, seedText, startReason } = autonomousRunSeed(input);
        const seedClaimId = normalizedOptional(input.seedClaimId);
        if (seedClaimId && !this.claim(seedClaimId)) throw new Error(`Unknown seed claimId: ${seedClaimId}`);
        const budget = Math.max(1, Math.min(64, Math.trunc(Number(input.providerCallBudget) || 1)));
        const maxSources = Math.max(1, Math.min(12, Math.trunc(Number(input.maxSources) || 1)));
        const depth = Math.max(1, Math.min(4, Math.trunc(Number(input.depth) || 1)));
        const id = randomUUID();
        const timestamp = nowIso();
        this.statement(`
            INSERT INTO knowledge_autonomous_research_runs(
                id, seed_key, seed_kind, seed_claim_id, seed_text, start_reason, status,
                provider_call_budget, provider_calls_used, max_sources, fetched_source_count, result_claim_count, depth, created_at, updated_at
            ) VALUES(?, ?, ?, ?, ?, ?, 'pending', ?, 0, ?, 0, 0, ?, ?, ?)
        `).run(id, seedKey, input.seedKind, seedClaimId, seedText, startReason, budget, maxSources, depth, timestamp, timestamp);
        return this.autonomousResearchRun(id)!;
    }

    autonomousResearchRun(runId: string): AutonomousResearchRunRecord | null {
        const row = this.statement(`SELECT * FROM knowledge_autonomous_research_runs WHERE id=?`).get(runId) as Record<string, unknown> | undefined;
        return row ? autonomousRunRow(row) : null;
    }

    /** Scheduled Autonomous Research cadence uses existing per-character metadata; no schema migration. */
    autonomousResearchLastModelCallAt(): string | null {
        const row = this.statement("SELECT value FROM semantic_meta WHERE key='autonomous_research_last_model_call_at'").get() as { value?: string } | undefined;
        const value = row?.value ? String(row.value) : "";
        return Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
    }

    recordAutonomousResearchModelCallAt(at: Date): string {
        if (!Number.isFinite(at.getTime())) throw new Error("Autonomous Research model-call timestamp is invalid.");
        const value = at.toISOString();
        this.statement("INSERT INTO semantic_meta(key,value) VALUES('autonomous_research_last_model_call_at',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
            .run(value);
        return value;
    }

    /** Optional per-run evaluation/receipt in existing per-character metadata; no schema migration. */
    recordResearchInterest(runId: string, report: ResearchInterestReport): void {
        if (!this.autonomousResearchRun(runId)) throw new Error(`Unknown autonomous research run: ${runId}`);
        const value = JSON.stringify(report); // v0.8.22.87 (T70): any size, its reason and topic whole (until then 32,000 characters refused)
        this.statement("INSERT INTO semantic_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
            .run(`research_interest:${runId}`, value);
    }

    researchInterest(runId: string): ResearchInterestReport | null {
        const row = this.statement("SELECT value FROM semantic_meta WHERE key=?").get(`research_interest:${runId}`) as { value?: string } | undefined;
        return storedColumn(row?.value, `semantic_meta.value of research_interest:${runId}`, STORED_INTEREST_REPORT); // v0.8.22.34 (R10): through the one entry, in the shape it is written
    }

    listAutonomousResearchRuns(limit = 50): AutonomousResearchRunRecord[] {
        const normalizedLimit = Math.max(1, Math.min(200, Math.trunc(Number(limit) || 50)));
        return (this.statement(`SELECT * FROM knowledge_autonomous_research_runs ORDER BY created_at DESC, id DESC LIMIT ?`).all(normalizedLimit) as Record<string, unknown>[])
            .map(autonomousRunRow);
    }

    setAutonomousResearchPlan(runId: string, query: string, modelId: string, providerCallsUsed: number): AutonomousResearchRunRecord {
        const timestamp = nowIso();
        this.statement(`UPDATE knowledge_autonomous_research_runs SET search_query=?, search_model_id=?, provider_calls_used=?, updated_at=? WHERE id=?`)
            .run(String(query ?? "").trim() /* v0.8.23.4.1 (T87): whole (until then 4,000 characters) */, normalizedOptional(modelId), Math.max(0, Math.trunc(providerCallsUsed)), timestamp, runId);
        const run = this.autonomousResearchRun(runId);
        if (!run) throw new Error(`Unknown autonomous research run: ${runId}`);
        return run;
    }

    addAutonomousResearchSource(runId: string, presentationOrder: number, url: string, title?: string | null): AutonomousResearchSourceRecord {
        if (!this.autonomousResearchRun(runId)) throw new Error(`Unknown autonomous research run: ${runId}`);
        const timestamp = nowIso();
        this.statement(`
            INSERT INTO knowledge_autonomous_research_sources(run_id, presentation_order, url, title, status, fetched_chars, created_at)
            VALUES(?, ?, ?, ?, 'planned', 0, ?)
        `).run(runId, Math.max(0, Math.trunc(presentationOrder)), String(url).trim(), normalizedOptional(title), timestamp);
        return this.autonomousResearchSource(runId, presentationOrder)!;
    }

    autonomousResearchSource(runId: string, presentationOrder: number): AutonomousResearchSourceRecord | null {
        const row = this.statement(`SELECT * FROM knowledge_autonomous_research_sources WHERE run_id=? AND presentation_order=?`)
            .get(runId, Math.max(0, Math.trunc(presentationOrder))) as Record<string, unknown> | undefined;
        return row ? autonomousSourceRow(row) : null;
    }

    updateAutonomousResearchSource(runId: string, presentationOrder: number, input: {
        status: AutonomousResearchSourceStatus;
        title?: string | null;
        sourceId?: string | null;
        fetchedChars?: number;
        riskLevel?: ResearchSourceRiskLevel | null;
        error?: string | null;
    }): AutonomousResearchSourceRecord {
        if (!["planned", "fetched", "ingested", "skipped", "failed"].includes(input.status)) throw new Error("Autonomous Research source status is invalid.");
        const timestamp = nowIso();
        // v0.8.11.5: an omitted fetchedChars/riskLevel keeps the stored value (a status change must not drop it).
        const current = this.autonomousResearchSource(runId, presentationOrder);
        const fetchedChars = input.fetchedChars === undefined ? current?.fetchedChars ?? 0 : input.fetchedChars;
        const riskLevel = input.riskLevel === undefined ? current?.riskLevel ?? null : input.riskLevel;
        this.statement(`
            UPDATE knowledge_autonomous_research_sources
            SET status=?, title=COALESCE(?, title), source_id=COALESCE(?, source_id), fetched_chars=?, risk_level=?, error=?, completed_at=?
            WHERE run_id=? AND presentation_order=?
        `).run(
            input.status, normalizedOptional(input.title), normalizedOptional(input.sourceId), Math.max(0, Math.trunc(Number(fetchedChars) || 0)),
            riskLevel ?? null, normalizedOptional(input.error), input.status === "planned" ? null : timestamp, runId, Math.max(0, Math.trunc(presentationOrder)),
        );
        const row = this.autonomousResearchSource(runId, presentationOrder);
        if (!row) throw new Error(`Unknown autonomous research source: ${runId}/${presentationOrder}`);
        return row;
    }

    autonomousResearchSources(runId: string): AutonomousResearchSourceRecord[] {
        return (this.statement(`SELECT * FROM knowledge_autonomous_research_sources WHERE run_id=? ORDER BY presentation_order`).all(runId) as Record<string, unknown>[])
            .map(autonomousSourceRow);
    }

    finalizeAutonomousResearchRun(runId: string, input: {
        status: Exclude<AutonomousResearchRunStatus, "pending">;
        providerCallsUsed: number;
        fetchedSourceCount: number;
        researchTaskId?: string | null;
        revalidationRunId?: string | null;
        resultClaimCount?: number;
        stopReason?: string | null;
        error?: string | null;
    }): AutonomousResearchRunRecord {
        const timestamp = nowIso();
        this.statement(`
            UPDATE knowledge_autonomous_research_runs
            SET status=?, provider_calls_used=?, fetched_source_count=?, research_task_id=?, revalidation_run_id=?, result_claim_count=?,
                stop_reason=?, error=?, updated_at=?, completed_at=?
            WHERE id=?
        `).run(
            input.status, Math.max(0, Math.trunc(input.providerCallsUsed)), Math.max(0, Math.trunc(input.fetchedSourceCount)),
            normalizedOptional(input.researchTaskId), normalizedOptional(input.revalidationRunId), Math.max(0, Math.trunc(Number(input.resultClaimCount) || 0)),
            normalizedOptional(input.stopReason), normalizedOptional(input.error), timestamp, timestamp, runId,
        );
        const run = this.autonomousResearchRun(runId);
        if (!run) throw new Error(`Unknown autonomous research run: ${runId}`);
        return run;
    }

    listClaims(limit = 100, status?: KnowledgeClaimStatus): Array<{ claim: KnowledgeClaimRecord; currentRevision: KnowledgeClaimRevisionRecord }> {
        const normalizedLimit = Math.max(1, Math.min(500, Math.trunc(Number(limit) || 100)));
        const rows = status
            ? this.statement(`SELECT id FROM knowledge_claims WHERE status=? ORDER BY updated_at DESC LIMIT ?`).all(status, normalizedLimit)
            : this.statement(`SELECT id FROM knowledge_claims ORDER BY updated_at DESC LIMIT ?`).all(normalizedLimit);
        return (rows as Array<{ id?: unknown }>).map((row) => {
            const claim = this.claim(String(row.id))!;
            return { claim, currentRevision: this.currentRevision(claim.id)! };
        });
    }

    listRecallableClaims(limit = 5000): Array<{ claim: KnowledgeClaimRecord; currentRevision: KnowledgeClaimRevisionRecord }> {
        const normalizedLimit = Math.max(1, Math.min(10_000, Math.trunc(Number(limit) || 5000)));
        const rows = this.statement(`
            SELECT id FROM knowledge_claims
            WHERE status NOT IN ('retracted','superseded')
            ORDER BY updated_at DESC, id
            LIMIT ?
        `).all(normalizedLimit) as Array<{ id?: unknown }>;
        return rows.map((row) => {
            const claim = this.claim(String(row.id))!;
            return { claim, currentRevision: this.currentRevision(claim.id)! };
        });
    }

    /** v0.8.15.131: current revisions of live claims without a vector of this kind and model. */
    claimRevisionsNeedingEmbedding(slot: SemanticEmbeddingSlot, limit = 64): SemanticClaimEmbeddingTarget[] {
        const key = slotKey(slot);
        const safeLimit = Math.max(1, Math.min(512, Math.trunc(Number(limit) || 64)));
        const rows = this.statement(`
            SELECT c.id AS claim_id, r.id AS revision_id, r.claim_text
            FROM knowledge_claims c
            JOIN knowledge_claim_revisions r ON r.id=c.current_revision_id
            LEFT JOIN ${claimEmbeddingTable(slot)} e ON e.revision_id=r.id AND e.provider=? AND e.model=? AND e.requested_dimensions=?
            WHERE c.status NOT IN ('retracted','superseded')
              AND e.revision_id IS NULL
            ORDER BY c.updated_at ASC, c.id ASC
            LIMIT ?
        `).all(...key, safeLimit) as Array<Record<string, unknown>>;
        return rows.map((row) => ({
            claimId: String(row.claim_id),
            revisionId: String(row.revision_id),
            claimText: String(row.claim_text),
        }));
    }

    pendingClaimEmbeddingCount(slot: SemanticEmbeddingSlot): number {
        const row = this.statement(`
            SELECT COUNT(*) AS value
            FROM knowledge_claims c
            JOIN knowledge_claim_revisions r ON r.id=c.current_revision_id
            LEFT JOIN ${claimEmbeddingTable(slot)} e ON e.revision_id=r.id AND e.provider=? AND e.model=? AND e.requested_dimensions=?
            WHERE c.status NOT IN ('retracted','superseded')
              AND e.revision_id IS NULL
        `).get(...slotKey(slot)) as { value?: unknown } | undefined;
        return Number(row?.value ?? 0);
    }

    /** Live claims with a vector of this kind and model (without a slot: with any vector). */
    claimEmbeddingCount(slot?: SemanticEmbeddingSlot): number {
        // v0.8.15.144: a reader without the sparse table yet (the writer has not opened the database since 143) has no weights.
        const row = slot
            ? this.statement(`
                SELECT COUNT(*) AS value
                FROM knowledge_claims c
                JOIN knowledge_claim_revisions r ON r.id=c.current_revision_id
                JOIN ${claimEmbeddingTable(slot)} e ON e.revision_id=r.id
                WHERE c.status NOT IN ('retracted','superseded') AND e.provider=? AND e.model=? AND e.requested_dimensions=?
            `).get(...slotKey(slot))
            : this.statement(`
                SELECT COUNT(DISTINCT c.id) AS value
                FROM knowledge_claims c
                JOIN knowledge_claim_revisions r ON r.id=c.current_revision_id
                JOIN knowledge_claim_embeddings e ON e.revision_id=r.id
                WHERE c.status NOT IN ('retracted','superseded')
            `).get();
        return Number((row as { value?: unknown } | undefined)?.value ?? 0);
    }

    /** Stores each vector under its kind (one per revision and kind; the other kinds' vectors are kept). */
    storeClaimEmbeddingBatch(items: readonly SemanticClaimEmbeddingWrite[]): number {
        if (items.length === 0) return 0;
        const upserts = new Map<string, ReturnType<DatabaseSync["prepare"]>>();
        const upsertOf = (table: string) => upserts.get(table) ?? upserts.set(table, this.statement(`
            INSERT INTO ${table}(revision_id, provider, model, requested_dimensions, dimensions, embedding, updated_at)
            SELECT ?, ?, ?, ?, ?, ?, ?
            WHERE EXISTS (
                SELECT 1 FROM knowledge_claims c
                WHERE c.current_revision_id=? AND c.status NOT IN ('retracted','superseded')
            )
            ON CONFLICT(revision_id, provider, model, requested_dimensions) DO UPDATE SET dimensions=excluded.dimensions,
                embedding=excluded.embedding, updated_at=excluded.updated_at
        `)).get(table)!;
        let changed = 0;
        this.db.exec("BEGIN IMMEDIATE");
        try {
            for (const item of items) {
                const key = slotKey({ provider: item.provider, model: item.model, requestedDimensions: item.requestedDimensions });
                const dimensions = Math.trunc(Number(item.dimensions));
                if (!claimEmbeddingFits(key[0] === "sparse", dimensions, item.embedding.byteLength)) throw new Error("Invalid Semantic Knowledge embedding write.");
                const upsert = upsertOf(claimEmbeddingTable({ provider: key[0] }));
                changed += Number(upsert.run(item.revisionId, ...key, dimensions, item.embedding, item.updatedAt, item.revisionId).changes ?? 0);
            }
            this.db.exec("COMMIT");
        } catch (error) {
            try { this.db.exec("ROLLBACK"); } catch { /* preserve original error */ }
            throw error;
        }
        return changed;
    }

    embeddedRecallableClaims(slot: SemanticEmbeddingSlot): SemanticEmbeddedClaim[] {
        const key = slotKey(slot);
        // v0.8.15.143: a database the writer has not opened since 143 has no sparse table yet (the reader opens it read-only):
        // no claim has sparse weights yet.
        const rows = this.statement(`
            SELECT c.id AS claim_id, c.status, r.id AS revision_id, r.claim_text,
                   e.model AS embedding_model, e.dimensions AS embedding_dimensions, e.embedding
            FROM knowledge_claims c
            JOIN knowledge_claim_revisions r ON r.id=c.current_revision_id
            JOIN ${claimEmbeddingTable(slot)} e ON e.revision_id=r.id AND e.provider=? AND e.model=? AND e.requested_dimensions=?
            WHERE c.status NOT IN ('retracted','superseded')
            ORDER BY c.id
        `).all(...key) as Array<Record<string, unknown>>;
        return rows.flatMap((row) => {
            const blob = row.embedding;
            if (!(blob instanceof Uint8Array)) return [];
            return [{
                claimId: String(row.claim_id),
                revisionId: String(row.revision_id),
                claimText: String(row.claim_text),
                status: String(row.status) as KnowledgeClaimStatus,
                embeddingModel: String(row.embedding_model),
                embeddingDimensions: Number(row.embedding_dimensions),
                embedding: blob,
            }];
        });
    }

    /** Full-history indexed candidates. null means FTS is unavailable and the caller may use a bounded fallback scan. */
    recallableClaimCandidatesByTerms(terms: readonly string[], limit = 512): Array<{ claim: KnowledgeClaimRecord; currentRevision: KnowledgeClaimRevisionRecord }> | null {
        const normalizedTerms = [...new Set(terms.map((term) => term.trim()).filter(Boolean))];
        if (normalizedTerms.length === 0) return [];
        if (normalizedTerms.some((term) => Array.from(term).length < 3)) return null;
        if (!this.lexicalFtsEnabled) return null;
        const normalizedLimit = Math.max(1, Math.min(2_000, Math.trunc(Number(limit) || 512)));
        const match = normalizedTerms.map((term) => `"${term.replaceAll('"', '""')}"`).join(" OR ");
        try {
            const rows = this.statement(`
                SELECT c.id, bm25(knowledge_claims_fts) AS lexical_rank
                FROM knowledge_claims_fts
                JOIN knowledge_claims c ON c.id = knowledge_claims_fts.claim_id
                WHERE knowledge_claims_fts MATCH ?
                  AND c.status NOT IN ('retracted','superseded')
                  AND c.current_revision_id IS NOT NULL
                ORDER BY lexical_rank ASC, c.updated_at DESC, c.id
                LIMIT ?
            `).all(match, normalizedLimit) as Array<{ id?: unknown }>;
            return rows.map((row) => {
                const claim = this.claim(String(row.id))!;
                return { claim, currentRevision: this.currentRevision(claim.id)! };
            });
        } catch (error) {
            detailedDiagnostic("SemanticKnowledgeDB", `FTS recall query failed for ${this.characterId}; using bounded fallback scan`, error);
            return null;
        }
    }

    /**
     * T132: a Claim already known is learnt again in `memory` (none: the card's own): that memory knows it too. A Claim of the card's
     * own alone (no row) keeps the card's own ('') beside the other memory.
     */
    claimKnownIn(claimId: string, memory: string | undefined): void {
        const known = this.statement("SELECT COUNT(*) AS n FROM knowledge_claim_memories WHERE claim_id=?").get(claimId) as { n: number };
        if (!memory && Number(known.n) === 0) return;
        const add = this.statement("INSERT INTO knowledge_claim_memories(claim_id, memory) VALUES(?, ?) ON CONFLICT DO NOTHING");
        if (Number(known.n) === 0) add.run(claimId, "");
        add.run(claimId, memory ?? "");
    }

    /**
     * T132: of these Claims, those known in any of `memories` ('' or undefined: the card's own: a Claim with no row, or with a row that
     * names no memory of `live`, the memories of their own the card lists now: R27, a memory it no longer lists is the card's again;
     * absent, its card is not known: a Claim with no row, or with '').
     */
    claimIdsOfMemory(claimIds: readonly string[], memories: ReadonlyArray<string | undefined> | string | undefined, live?: readonly string[]): Set<string> {
        if (!claimIds.length) return new Set();
        const keys = (Array.isArray(memories) ? memories : [memories]).map((memory) => memory ?? "");
        const liveJson = live === undefined ? null : JSON.stringify(live); // null: its card is not known
        const rows = this.statement(`
            SELECT ids.value AS id FROM json_each(?) ids
            WHERE EXISTS (SELECT 1 FROM knowledge_claim_memories m, json_each(?) k WHERE m.claim_id = ids.value AND m.memory = k.value)
               OR (EXISTS (SELECT 1 FROM json_each(?) k WHERE k.value = '')
                   AND (NOT EXISTS (SELECT 1 FROM knowledge_claim_memories m WHERE m.claim_id = ids.value)
                        OR EXISTS (SELECT 1 FROM knowledge_claim_memories m WHERE m.claim_id = ids.value
                                   AND (? IS NOT NULL AND m.memory NOT IN (SELECT value FROM json_each(?))))))
        `).all(JSON.stringify(claimIds), JSON.stringify(keys), JSON.stringify(keys), liveJson, liveJson) as Array<{ id: unknown }>;
        return new Set(rows.map((row) => String(row.id)));
    }

        createClaim(input: KnowledgeClaimInsert): KnowledgeClaimRecord {
        const claimId = randomUUID();
        const revisionId = randomUUID();
        const timestamp = nowIso();
        const claimText = validateClaimText(input.claimText);
        const status = input.status ?? "unverified";
        const sourceId = normalizedOptional(input.sourceId);
        if (sourceId && !this.source(sourceId)) throw new Error(`Unknown sourceId: ${sourceId}`);
        this.db.exec("BEGIN IMMEDIATE");
        try {
            this.statement(`INSERT INTO knowledge_claims(id, status, current_revision_id, created_at, updated_at) VALUES(?, ?, NULL, ?, ?)`)
                .run(claimId, status, timestamp, timestamp);
            this.statement(`
                INSERT INTO knowledge_claim_revisions(id, claim_id, revision_no, claim_text, status, reason, supersedes_revision_id, created_at)
                VALUES(?, ?, 1, ?, ?, ?, NULL, ?)
            `).run(revisionId, claimId, claimText, status, normalizedOptional(input.reason), timestamp);
            if (sourceId) {
                this.statement(`INSERT INTO knowledge_revision_sources(revision_id, source_id, stance, created_at) VALUES(?, ?, ?, ?)`)
                    .run(revisionId, sourceId, input.evidenceStance ?? "supports", timestamp);
            }
            if (input.memory) this.statement("INSERT INTO knowledge_claim_memories(claim_id, memory) VALUES(?, ?)").run(claimId, input.memory);
            this.statement(`UPDATE knowledge_claims SET current_revision_id=? WHERE id=?`).run(revisionId, claimId);
            this.db.exec("COMMIT");
        } catch (error) {
            this.db.exec("ROLLBACK");
            throw error;
        }
        this.recordClaimKey(claimId, claimText);
        return this.claim(claimId)!;
    }

    claim(claimId: string): KnowledgeClaimRecord | null {
        const row = this.statement("SELECT * FROM knowledge_claims WHERE id=?").get(claimId) as Record<string, unknown> | undefined;
        return row ? claimRow(row) : null;
    }

    reviseClaim(claimId: string, input: KnowledgeClaimRevisionInput): KnowledgeClaimRecord {
        const current = this.claim(claimId);
        if (!current) throw new Error(`Unknown claimId: ${claimId}`);
        const previous = this.statement(`SELECT * FROM knowledge_claim_revisions WHERE id=?`).get(current.currentRevisionId) as Record<string, unknown> | undefined;
        if (!previous) throw new Error(`Current revision is missing for claim ${claimId}.`);
        const previousRevision = revisionRow(previous);
        const nextText = input.claimText === undefined ? previousRevision.claimText : validateClaimText(input.claimText);
        const nextStatus = input.status ?? previousRevision.status;
        const sourceId = normalizedOptional(input.sourceId);
        if (sourceId && !this.source(sourceId)) throw new Error(`Unknown sourceId: ${sourceId}`);
        const revisionId = randomUUID();
        const timestamp = nowIso();
        const nextRevisionNo = previousRevision.revisionNo + 1;
        this.db.exec("BEGIN IMMEDIATE");
        try {
            this.statement(`
                INSERT INTO knowledge_claim_revisions(id, claim_id, revision_no, claim_text, status, reason, supersedes_revision_id, created_at)
                VALUES(?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
                revisionId,
                claimId,
                nextRevisionNo,
                nextText,
                nextStatus,
                normalizedOptional(input.reason),
                previousRevision.id,
                timestamp,
            );
            if (nextText === previousRevision.claimText) {
                // The same text keeps its vectors (every kind; v0.8.15.131) and its sparse weights (v0.8.15.143).
                for (const table of ["knowledge_claim_embeddings", "knowledge_claim_sparse"]) {
                    this.statement(`
                        INSERT INTO ${table}(revision_id, provider, model, requested_dimensions, dimensions, embedding, updated_at)
                        SELECT ?, provider, model, requested_dimensions, dimensions, embedding, updated_at FROM ${table} WHERE revision_id=?
                    `).run(revisionId, previousRevision.id);
                }
            }
            if (sourceId) {
                this.statement(`INSERT INTO knowledge_revision_sources(revision_id, source_id, stance, created_at) VALUES(?, ?, ?, ?)`)
                    .run(revisionId, sourceId, input.evidenceStance ?? "supports", timestamp);
            }
            this.statement(`UPDATE knowledge_claims SET status=?, current_revision_id=?, updated_at=? WHERE id=?`)
                .run(nextStatus, revisionId, timestamp, claimId);
            this.db.exec("COMMIT");
        } catch (error) {
            this.db.exec("ROLLBACK");
            throw error;
        }
        this.recordClaimKey(claimId, nextText);
        return this.claim(claimId)!;
    }

    claimHistory(claimId: string): KnowledgeClaimRevisionRecord[] {
        const rows = this.statement(`SELECT * FROM knowledge_claim_revisions WHERE claim_id=? ORDER BY revision_no ASC`).all(claimId) as Record<string, unknown>[];
        return rows.map(revisionRow);
    }

    revisionSources(revisionId: string): Array<{ sourceId: string; stance: KnowledgeEvidenceStance; createdAt: string }> {
        const rows = this.statement(`SELECT source_id, stance, created_at FROM knowledge_revision_sources WHERE revision_id=? ORDER BY created_at, source_id`).all(revisionId) as Array<Record<string, unknown>>;
        return rows.map((row) => ({ sourceId: String(row.source_id), stance: String(row.stance) as KnowledgeEvidenceStance, createdAt: String(row.created_at) }));
    }

    interpretation(claimId: string): KnowledgeInterpretationRecord | null {
        const row = this.statement(`SELECT * FROM knowledge_claim_interpretations WHERE claim_id=?`).get(claimId) as Record<string, unknown> | undefined;
        if (!row) return null;
        return {
            claimId: String(row.claim_id),
            currentRevisionId: String(row.current_revision_id),
            createdAt: String(row.created_at),
            updatedAt: String(row.updated_at),
        };
    }

    currentInterpretationRevision(claimId: string): KnowledgeInterpretationRevisionRecord | null {
        const interpretation = this.interpretation(claimId);
        if (!interpretation) return null;
        const row = this.statement(`SELECT * FROM knowledge_claim_interpretation_revisions WHERE id=?`).get(interpretation.currentRevisionId) as Record<string, unknown> | undefined;
        return row ? interpretationRevisionRow(row) : null;
    }

    interpretationHistory(claimId: string): KnowledgeInterpretationRevisionRecord[] {
        const rows = this.statement(`SELECT * FROM knowledge_claim_interpretation_revisions WHERE claim_id=? ORDER BY revision_no ASC`).all(claimId) as Record<string, unknown>[];
        return rows.map(interpretationRevisionRow);
    }

    writeInterpretationRevision(claimId: string, input: KnowledgeInterpretationRevisionInput): KnowledgeInterpretationRevisionRecord {
        const claim = this.claim(claimId);
        if (!claim) throw new Error(`Unknown claimId: ${claimId}`);
        const basedOn = this.statement(`SELECT claim_id FROM knowledge_claim_revisions WHERE id=?`).get(input.basedOnClaimRevisionId) as { claim_id?: unknown } | undefined;
        if (String(basedOn?.claim_id ?? "") !== claimId) throw new Error("Interpretation basedOnClaimRevisionId must belong to the same Claim.");
        const { confidence, rationale, priorHypothesis, updateSummary, openQuestions, profileHash, modelId, reason } = interpretationRevisionValues(input);
        const previous = this.currentInterpretationRevision(claimId);
        const revisionNo = (previous?.revisionNo ?? 0) + 1;
        const revisionId = randomUUID();
        const timestamp = nowIso();
        this.db.exec("BEGIN IMMEDIATE");
        try {
            this.statement(`
                INSERT INTO knowledge_claim_interpretation_revisions(
                    id, claim_id, revision_no, based_on_claim_revision_id, agreement, confidence, rationale,
                    prior_hypothesis, update_summary, open_questions_json, character_profile_hash, model_id, reason, supersedes_revision_id, created_at
                ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
                revisionId, claimId, revisionNo, input.basedOnClaimRevisionId, input.agreement, confidence, rationale,
                priorHypothesis, updateSummary, JSON.stringify(openQuestions), profileHash, modelId, reason, previous?.id ?? null, timestamp,
            );
            if (previous) {
                this.statement(`UPDATE knowledge_claim_interpretations SET current_revision_id=?, updated_at=? WHERE claim_id=?`)
                    .run(revisionId, timestamp, claimId);
            } else {
                this.statement(`INSERT INTO knowledge_claim_interpretations(claim_id, current_revision_id, created_at, updated_at) VALUES(?, ?, ?, ?)`)
                    .run(claimId, revisionId, timestamp, timestamp);
            }
            this.db.exec("COMMIT");
        } catch (error) {
            this.db.exec("ROLLBACK");
            throw error;
        }
        return this.currentInterpretationRevision(claimId)!;
    }

    stats(): SemanticKnowledgeStats {
        const count = (table: string): number => {
            const row = this.statement(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count?: unknown } | undefined;
            return Number(row?.count ?? 0);
        };
        return {
            schemaVersion: this.schemaVersion(),
            sourceCount: count("knowledge_sources"),
            claimCount: count("knowledge_claims"),
            revisionCount: count("knowledge_claim_revisions"),
            evidenceCount: count("knowledge_revision_sources"),
            researchTaskCount: count("research_tasks"),
            revalidationRunCount: count("knowledge_revalidation_runs"),
            revalidationEvidenceCount: count("knowledge_revalidation_sources"),
            interpretationCount: count("knowledge_claim_interpretations"),
            interpretationRevisionCount: count("knowledge_claim_interpretation_revisions"),
            sourceSafetyAssessmentCount: count("knowledge_source_safety_assessments"),
            claimAssessmentCount: count("knowledge_claim_assessments"),
            claimRelationCount: count("knowledge_claim_relations"),
            autonomousResearchRunCount: count("knowledge_autonomous_research_runs"),
            autonomousResearchSourceCount: count("knowledge_autonomous_research_sources"),
            sourceEvidenceCount: count("knowledge_evidence"),
        };
    }

    // ---- v0.8.13.53: the research library, the identity of Sources / works / Claims, and the research notebooks ----

    /**
     * The identity of a Source: its URL key, the work it is (by DOI / PMID / PMCID / arXiv id / ISBN from its address and
     * the beginning of its text, by a long enough title, or by identifiers a bibliographic lookup gave), and the hash of
     * the original PDF. Works found to be one are joined (never split).
     */
    recordSourceIdentity(sourceId: string, extra: SourceIdentityExtra = {}): void {
        const source = this.source(sourceId);
        if (!source) return;
        const facts = sourceIdentityFacts(source, extra.text ?? this.sourceStoredText(sourceId), extra);
        const sameTextIds = facts.fingerprint ? this.sameTextSourceIds(sourceId, facts.fingerprint) : [];
        const own = this.workIdOf(sourceId);
        const found = this.worksKnownFor(own, facts, sameTextIds);
        const at = nowIso();
        let workId = own;
        if (facts.aliases.length || found.size || sameTextIds.length) {
            workId = [...found].sort()[0] ?? randomUUID();
            this.joinWorks(workId, found, facts.aliases, sameTextIds, at);
        }
        this.saveSourceIdentity(source, workId, facts, at);
        this.observedOriginCache = null;
    }

    /** The row of what a Source is known by; what is not known now keeps what was recorded before. */
    private saveSourceIdentity(source: KnowledgeSourceRecord, workId: string | null, facts: SourceIdentityFacts, at: string): void {
        this.statement(`INSERT INTO knowledge_source_identity(source_id, url_key, work_id, title_key, pdf_sha256, text_fingerprint, text_length, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(source_id) DO UPDATE SET url_key=excluded.url_key, work_id=COALESCE(excluded.work_id, knowledge_source_identity.work_id),
            title_key=COALESCE(excluded.title_key, knowledge_source_identity.title_key), pdf_sha256=COALESCE(excluded.pdf_sha256, knowledge_source_identity.pdf_sha256),
            text_fingerprint=COALESCE(excluded.text_fingerprint, knowledge_source_identity.text_fingerprint), text_length=COALESCE(excluded.text_length, knowledge_source_identity.text_length), updated_at=excluded.updated_at`)
            .run(source.id, source.sourceType === "web" ? urlKey(source.locator) : null, workId, facts.titleKey, facts.pdfSha, facts.fingerprint?.hash ?? null, facts.fingerprint?.length ?? null, at);
    }

    /** The works already known under what this Source is known by: its own, its aliases, its PDF, the pages of the same text. */
    private worksKnownFor(own: string | null, facts: SourceIdentityFacts, sameTextIds: readonly string[]): Set<string> {
        const found = new Set<string>(own ? [own] : []);
        for (const alias of facts.aliases) {
            const row = this.statement("SELECT work_id FROM knowledge_work_aliases WHERE alias=?").get(alias) as { work_id?: unknown } | undefined;
            if (row?.work_id) found.add(String(row.work_id));
        }
        if (facts.pdfSha) for (const row of this.statement("SELECT work_id FROM knowledge_source_identity WHERE pdf_sha256=? AND work_id IS NOT NULL").all(facts.pdfSha) as Array<{ work_id: unknown }>) found.add(String(row.work_id));
        for (const other of sameTextIds) { const otherWork = this.workIdOf(other); if (otherWork) found.add(otherWork); }
        return found;
    }

    /** The works found to be one are joined under `workId` (never split), which takes the aliases and the pages of the same text. */
    private joinWorks(workId: string, found: ReadonlySet<string>, aliases: readonly string[], sameTextIds: readonly string[], at: string): void {
        for (const other of found) if (other !== workId) {
            // One work found under two ids: joined.
            this.statement("UPDATE knowledge_work_aliases SET work_id=? WHERE work_id=?").run(workId, other);
            this.statement("UPDATE knowledge_source_identity SET work_id=? WHERE work_id=?").run(workId, other);
        }
        for (const alias of aliases) this.statement("INSERT INTO knowledge_work_aliases(alias, work_id, created_at) VALUES(?, ?, ?) ON CONFLICT(alias) DO UPDATE SET work_id=excluded.work_id").run(alias, workId, at);
        // Pages of the same text that had no work yet join this one.
        for (const other of sameTextIds) this.statement("UPDATE knowledge_source_identity SET work_id=? WHERE source_id=? AND work_id IS NULL").run(workId, other);
    }

    /** v0.8.13.53: identifiers found to name one work (a bibliographic record's DOI, PMID and PMCID) are joined. */
    joinWorkAliases(aliases: string[]): string | null {
        if (!aliases.length) return null;
        const found = new Set<string>();
        for (const alias of aliases) {
            const row = this.statement("SELECT work_id FROM knowledge_work_aliases WHERE alias=?").get(alias) as { work_id?: unknown } | undefined;
            if (row?.work_id) found.add(String(row.work_id));
        }
        const workId = [...found].sort()[0] ?? randomUUID();
        for (const other of found) if (other !== workId) {
            this.statement("UPDATE knowledge_work_aliases SET work_id=? WHERE work_id=?").run(workId, other);
            this.statement("UPDATE knowledge_source_identity SET work_id=? WHERE work_id=?").run(workId, other);
        }
        const at = nowIso();
        for (const alias of aliases) this.statement("INSERT INTO knowledge_work_aliases(alias, work_id, created_at) VALUES(?, ?, ?) ON CONFLICT(alias) DO UPDATE SET work_id=excluded.work_id").run(alias, workId, at);
        this.observedOriginCache = null;
        return workId;
    }

    /** v0.8.13.54: other Sources whose text is the same as this fingerprint (a few characters changed at most). */
    private sameTextSourceIds(sourceId: string, fingerprint: TextFingerprint): string[] {
        const rows = this.statement(`SELECT source_id, text_fingerprint, text_length FROM knowledge_source_identity
            WHERE source_id<>? AND text_fingerprint IS NOT NULL AND text_length BETWEEN ? AND ?`).all(sourceId, Math.floor(fingerprint.length * 0.9), Math.ceil(fingerprint.length / 0.9)) as Array<Record<string, unknown>>;
        return rows.filter((row) => sameText(fingerprint, { hash: String(row.text_fingerprint), length: Number(row.text_length) })).map((row) => String(row.source_id));
    }
    /** v0.8.13.54: a Source of the same text (another address) whose reading was completed; null when none. */
    completedSourceWithSameText(sourceId: string): KnowledgeSourceRecord | null {
        const row = this.statement("SELECT text_fingerprint, text_length FROM knowledge_source_identity WHERE source_id=?").get(sourceId) as Record<string, unknown> | undefined;
        if (!row?.text_fingerprint) return null;
        for (const other of this.sameTextSourceIds(sourceId, { hash: String(row.text_fingerprint), length: Number(row.text_length) })) {
            if (this.sourceHasCompletedResearch(other)) return this.source(other);
        }
        return null;
    }

    /** The work a Source is (null: not known to be any work). */
    workIdOf(sourceId: string): string | null {
        // A store opened read-only before it was upgraded has no identity table yet: no work known.
        try {
            const row = this.statement("SELECT work_id FROM knowledge_source_identity WHERE source_id=?").get(sourceId) as { work_id?: unknown } | undefined;
            return row?.work_id ? String(row.work_id) : null;
        } catch { return null; }
    }
    /** The identifiers known for a work ("doi:…", "pmid:…", …). */
    workAliasesOf(workId: string): string[] {
        return (this.statement("SELECT alias FROM knowledge_work_aliases WHERE work_id=? ORDER BY alias").all(workId) as Array<{ alias: unknown }>).map((row) => String(row.alias));
    }

    /**
     * The library: a page already read, found before anything is fetched again. First the same page (URL key), then the
     * same work at another address (its full text preferred), then the same PDF. Only Sources whose text is kept count.
     */
    libraryLookup(locator: string, options: { pdfSha256?: string | null } = {}): { source: KnowledgeSourceRecord; text: string; how: "same-page" | "same-work" | "same-pdf" } | null {
        const pick = (ids: string[], how: "same-page" | "same-work" | "same-pdf") => {
            const ranked = ids.map((id) => this.source(id)).filter((source): source is KnowledgeSourceRecord => source !== null)
                .map((source) => ({ source, kind: sourcePageKind(source), done: this.sourceHasCompletedResearch(source.id) }))
                .sort((a, b) => (["full-text", "abstract", "bibliographic", "other", "unknown"].indexOf(a.kind) - ["full-text", "abstract", "bibliographic", "other", "unknown"].indexOf(b.kind))
                    || Number(b.done) - Number(a.done) || b.source.createdAt.localeCompare(a.source.createdAt));
            for (const item of ranked) {
                if (!readableForCheck(item.kind)) continue;
                const text = this.sourceStoredText(item.source.id);
                if (text) return { source: item.source, text, how };
            }
            return null;
        };
        const key = urlKey(locator);
        if (key) {
            const ids = (this.statement("SELECT source_id FROM knowledge_source_identity WHERE url_key=?").all(key) as Array<{ source_id: unknown }>).map((row) => String(row.source_id));
            const hit = pick(ids, "same-page");
            if (hit) return hit;
        }
        // Another address of the same work is answered from the library only with its full text: an abstract or a record
        // kept does not stand for the full text asked for (that is fetched).
        const aliases = workAliases(workIdentifiers(locator));
        for (const alias of aliases) {
            const row = this.statement("SELECT work_id FROM knowledge_work_aliases WHERE alias=?").get(alias) as { work_id?: unknown } | undefined;
            if (!row?.work_id) continue;
            const ids = (this.statement("SELECT source_id FROM knowledge_source_identity WHERE work_id=?").all(String(row.work_id)) as Array<{ source_id: unknown }>).map((r) => String(r.source_id))
                .filter((id) => sourcePageKind(this.source(id)) === "full-text");
            const hit = pick(ids, "same-work");
            if (hit) return hit;
        }
        if (options.pdfSha256) {
            const ids = (this.statement("SELECT source_id FROM knowledge_source_identity WHERE pdf_sha256=?").all(options.pdfSha256) as Array<{ source_id: unknown }>).map((row) => String(row.source_id));
            const hit = pick(ids, "same-pdf");
            if (hit) return hit;
        }
        return null;
    }

    /** v0.8.13.53: a Source of the same page (URL key) whose reading was completed, newest first; null when none. */
    completedSourceForPage(locator: string | null | undefined): KnowledgeSourceRecord | null {
        const key = urlKey(locator);
        if (!key) return null;
        for (const row of this.statement(`SELECT i.source_id FROM knowledge_source_identity i JOIN knowledge_sources s ON s.id=i.source_id
            WHERE i.url_key=? ORDER BY s.created_at DESC`).all(key) as Array<{ source_id: unknown }>) {
            if (this.sourceHasCompletedResearch(String(row.source_id))) return this.source(String(row.source_id));
        }
        return null;
    }

    /** Pages in the library whose title or text has the words of a query (most matching words first). Offline. */
    librarySearch(query: string, limit = 10): Array<{ source: KnowledgeSourceRecord; matched: number; excerpt: string }> {
        const words = [...new Set(String(query).normalize("NFKC").toLowerCase().split(/[\s,.;:!?()「」『』、。]+/u).filter((word) => word.length >= 2))].slice(0, 12);
        if (!words.length) return [];
        // Matched in SQLite, so the texts are not all loaded into memory.
        const hit = words.map(() => "(instr(lower(COALESCE(s.title,'') || ' ' || e.information), ?) > 0)").join(" + ");
        const first = words.map(() => "NULLIF(instr(lower(e.information), ?), 0)").join(", ");
        const rows = this.statement(`SELECT s.id, (${hit}) AS matched, substr(e.information, max(1, COALESCE(${first}, 1) - 120), 400) AS excerpt
            FROM knowledge_sources s JOIN knowledge_evidence e ON e.source_id=s.id AND e.content_hash=s.content_hash
            WHERE s.source_type IN ('web','attachment','other') GROUP BY s.id HAVING matched > 0 ORDER BY matched DESC, s.created_at DESC LIMIT ?`)
            .all(...words, ...words, limit) as Array<Record<string, unknown>>;
        return rows.map((row) => ({ source: this.source(String(row.id))!, matched: Number(row.matched), excerpt: String(row.excerpt ?? "").replace(/\s+/gu, " ") }));
    }

    /** The Claim already known with this wording (letter case, width, spacing and punctuation aside), if any. */
    claimIdByWording(text: string): string | null {
        // Only a Claim that names its subject (a name, a year, a katakana or kanji term) is the same fact wherever it is read:
        // "The study included 120 participants." from two papers are two facts.
        if (!namesItsSubject(text)) return null;
        const key = claimKey(text);
        if (!key) return null;
        const rows = this.statement(`SELECT k.claim_id FROM knowledge_claim_keys k JOIN knowledge_claims c ON c.id=k.claim_id
            WHERE k.claim_key=? AND c.status NOT IN ('retracted','superseded') ORDER BY c.created_at`).all(key) as Array<{ claim_id?: unknown }>;
        for (const row of rows) {
            // Learned from a page or a file (not from a conversation).
            const learnedFromPage = this.statement(`SELECT 1 AS found FROM knowledge_revision_sources e JOIN knowledge_claims c ON c.current_revision_id=e.revision_id
                JOIN knowledge_sources s ON s.id=e.source_id WHERE c.id=? AND s.source_type IN ('web','attachment','other') LIMIT 1`).get(String(row.claim_id));
            if (learnedFromPage) return String(row.claim_id);
        }
        return null;
    }
    /** The Claims a page gave that were already known from another page (recorded beside them). */
    sourceAlsoSeenClaimIds(sourceId: string): string[] {
        return (this.statement("SELECT claim_id FROM knowledge_claim_also_seen WHERE source_id=? ORDER BY claim_id").all(sourceId) as Array<{ claim_id: unknown }>).map((row) => String(row.claim_id));
    }
    private recordClaimKey(claimId: string, text: string): void {
        this.statement("INSERT INTO knowledge_claim_keys(claim_id, claim_key) VALUES(?, ?) ON CONFLICT(claim_id) DO UPDATE SET claim_key=excluded.claim_key").run(claimId, claimKey(text));
    }
    /** The same Claim read again on another page: recorded beside it (information; a check is what counts). */
    recordClaimAlsoSeen(claimId: string, sourceId: string, wording: string): void {
        this.statement("INSERT INTO knowledge_claim_also_seen(claim_id, source_id, wording, created_at) VALUES(?, ?, ?, ?) ON CONFLICT DO NOTHING").run(claimId, sourceId, wording, nowIso()); // v0.8.23.4.2 (T87, R27): whole (until then cut at 2,000 characters)
    }

    // Research notebooks: what a Character is finding out, kept across research times.
    // v0.8.19.229: "notebook": a question branched from another (originRef: that question)
    createNotebook(input: { question: string; originKind: "interest" | "claim" | "own" | "notebook"; originRef?: string | null }): ResearchNotebookRecord {
        const id = randomUUID(); const at = nowIso();
        this.statement("INSERT INTO research_notebooks(id, question, origin_kind, origin_ref, status, created_at, updated_at) VALUES(?, ?, ?, ?, 'open', ?, ?)")
            .run(id, input.question.trim() /* v0.8.22.85 (T68): whole (until then 2,000 characters) */, input.originKind, input.originRef ?? null, at, at);
        return this.notebook(id)!;
    }
    notebook(id: string): ResearchNotebookRecord | null {
        const row = this.statement("SELECT * FROM research_notebooks WHERE id=?").get(id) as Record<string, unknown> | undefined;
        return row ? notebookRow(row) : null;
    }
    notebooks(status?: ResearchNotebookRecord["status"]): ResearchNotebookRecord[] {
        const rows = (status ? this.statement("SELECT * FROM research_notebooks WHERE status=? ORDER BY COALESCE(last_worked_at, created_at) DESC").all(status)
            : this.statement("SELECT * FROM research_notebooks ORDER BY COALESCE(last_worked_at, created_at) DESC").all()) as Array<Record<string, unknown>>;
        return rows.map(notebookRow);
    }
    notebookByOrigin(originKind: string, originRef: string): ResearchNotebookRecord | null {
        const row = this.statement("SELECT * FROM research_notebooks WHERE origin_kind=? AND origin_ref=? ORDER BY created_at DESC LIMIT 1").get(originKind, originRef) as Record<string, unknown> | undefined;
        return row ? notebookRow(row) : null;
    }
    addNotebookEntry(notebookId: string, kind: string, text: string, data?: unknown): void {
        const at = nowIso();
        this.statement("INSERT INTO research_notebook_entries(notebook_id, kind, text, data_json, created_at) VALUES(?, ?, ?, ?, ?)")
            .run(notebookId, kind, text /* v0.8.22.85 (T68): whole (until then 8,000) */, data === undefined ? null : JSON.stringify(data), at);
        this.statement("UPDATE research_notebooks SET updated_at=?, last_worked_at=? WHERE id=?").run(at, at, notebookId);
    }
    notebookEntries(notebookId: string, limit = 200): Array<{ id: number; kind: string; text: string; data: unknown; createdAt: string }> {
        const rows = this.statement("SELECT * FROM (SELECT * FROM research_notebook_entries WHERE notebook_id=? ORDER BY id DESC LIMIT ?) ORDER BY id").all(notebookId, limit) as Array<Record<string, unknown>>;
        // v0.8.22.34 (R10): no data only when the column is NULL; data that cannot be read is an error (it was "no data").
        return rows.map((row) => ({ id: Number(row.id), kind: String(row.kind), text: String(row.text),
            data: storedColumn(row.data_json, `research_notebook_entries.data_json of ${String(row.id)}`, storedAnyJson), createdAt: String(row.created_at) }));
    }
    setNotebookStatus(notebookId: string, status: ResearchNotebookRecord["status"]): void {
        this.statement("UPDATE research_notebooks SET status=?, updated_at=? WHERE id=?").run(status, nowIso(), notebookId);
    }

    /** A search or lookup already made (by its key: case, spacing and word order aside), with what it returned. */
    lookupCached(lookupKey: string): { tool: string; query: string; result: unknown; notebookId: string | null; createdAt: string } | null {
        const row = this.statement("SELECT * FROM research_lookups WHERE lookup_key=?").get(lookupKey) as Record<string, unknown> | undefined;
        if (!row) return null;
        // v0.8.22.34 (R10): what the lookup returned, as it was kept; a result that cannot be read is an error (it was "it returned nothing").
        const result = requiredColumn(row.result_json, `research_lookups.result_json of ${lookupKey}`, storedObjects); // the list its writers keep (search results, bibliographic records)
        return { tool: String(row.tool), query: String(row.query), result, notebookId: row.notebook_id == null ? null : String(row.notebook_id), createdAt: String(row.created_at) };
    }
    recordLookup(lookupKey: string, tool: string, query: string, result: unknown, notebookId: string | null): void {
        this.statement(`INSERT INTO research_lookups(lookup_key, tool, query, result_json, notebook_id, created_at) VALUES(?, ?, ?, ?, ?, ?)
            ON CONFLICT(lookup_key) DO UPDATE SET result_json=excluded.result_json, created_at=excluded.created_at`)
            .run(lookupKey, tool, query, JSON.stringify(result), notebookId, nowIso()); // v0.8.23.4.2 (T87, R27): whole (until then cut at 2,000 characters)
    }

    close(): void {
        this.db.close();
    }
}

export function ensureSemanticKnowledgeDatabase(characterId: string, rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR): SemanticKnowledgeStats {
    const database = new SemanticKnowledgeDatabase(characterId, rootDir);
    try { return database.stats(); }
    finally { database.close(); }
}

export type SemanticKnowledgeFoundationStatus = {
    schemaVersion: number;
    foundationOnly: false;
    ingestionEnabled: true;
    revalidationEnabled: true;
    recallEnabled: true;
    interpretationEnabled: true;
    researchSafetyEnabled: true;
    autonomousResearchEnabled: true;
    autonomousResearchSchedulerEnabled: false;
    storage: "per-character";
    eligibleCharacterIds: string[];
    excludedCharacterIds: string[];
    databases: Array<{ characterId: string; file: string } & SemanticKnowledgeStats>;
};

export function initializeSemanticKnowledgeFoundation(
    characters: readonly SemanticKnowledgeCharacter[],
    rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR,
): SemanticKnowledgeFoundationStatus {
    const eligible = characters.filter(semanticKnowledgeEligible);
    const excluded = characters.filter((character) => !semanticKnowledgeEligible(character));
    const databases = eligible.map((character) => ({
        characterId: character.id,
        file: path.basename(semanticKnowledgeDbPath(character.id, rootDir)),
        ...ensureSemanticKnowledgeDatabase(character.id, rootDir),
    }));
    return {
        schemaVersion: SEMANTIC_KNOWLEDGE_SCHEMA_VERSION,
        foundationOnly: false,
        ingestionEnabled: true,
        revalidationEnabled: true,
        recallEnabled: true,
        interpretationEnabled: true,
        researchSafetyEnabled: true,
        autonomousResearchEnabled: true,
        autonomousResearchSchedulerEnabled: false,
        storage: "per-character",
        eligibleCharacterIds: eligible.map((character) => character.id),
        excludedCharacterIds: excluded.map((character) => character.id),
        databases,
    };
}
