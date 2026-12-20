import { afterResearchCallFailure, createResearchModelCall } from "./research-model-call.ts";
import { resolveResearchThreshold } from "./cognition.ts";
import { createHash } from "node:crypto";
import { getCharacterConfigs } from "./config.ts";
import { characterInternalApiKey, characterModelsForPurpose } from "./character-internal-llm.ts";
import { isPolicyError } from "./policy-refusal.ts"; // v0.8.23.20 (T130): the one judgment of a refusal
import { persistenceFromTrace } from "./active-context-state.ts";
import { researchTopicText, type ResearchActiveContextItem, type ResearchActiveContextSnapshot } from "./research-active-context.ts";
import { ownReason } from "./own-reason.ts";
import { beginningOf, fittedByLength, promptRoom } from "./prompt-fit.ts";
import { routeInputBudget } from "./cognition-context.ts";
import { interestProfileHash, validResearchCausality, type ResearchCausality, type ResearchInterestReport } from "./research-interest-state.ts";
import type { SemanticKnowledgeDatabase } from "./semantic-knowledge-db.ts";
import { SemanticResearchCadencePauseError, type SemanticResearchCallBudget } from "./semantic-knowledge-research-budget.ts";
import { promptTrustBoundary, externalMaterial } from "./prompt-trust.ts";

export type InterestJudgment = { topicKey: string; delta: number; reason: string };
export type InterestReviewInput = {
    characterId: string; characterContext: string; topicKey: string; topicText: string;
    currentInterest: number; findings: readonly Record<string, unknown>[];
};
export type InterestReviewer = (input: InterestReviewInput, budget: SemanticResearchCallBudget,
    signal?: AbortSignal, shouldYield?: () => boolean) => Promise<{ judgment: InterestJudgment; modelId: string }>;

export function parseInterestJudgment(text: string, topicKey: string): InterestJudgment {
    const raw = text.match(/```(?:json)?\s*([\s\S]*?)```/iu)?.[1]?.trim() ?? text.trim();
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (!value || Array.isArray(value) || value.topicKey !== topicKey) throw new Error("Research interest response has the wrong topic key.");
    if (typeof value.delta !== "number" || !Number.isFinite(value.delta) || value.delta < -1 || value.delta > 1) {
        throw new Error("Research interest delta must be a finite number between -1 and 1.");
    }
    const reason = ownReason(value.reason); // v0.8.22.87 (T70): whole (until then one over 1,000 characters refused the judgement)
    if (!reason) throw new Error("Research interest requires a result-grounded reason.");
    return { topicKey, delta: value.delta, reason };
}
const INTEREST_REVIEW_SYSTEM = [
                        "Evaluate a character's current interest in ONE researched topic after seeing actual stored research findings.",
                        "Use the supplied character context to preserve individuality and specialist interests. This is current interest, not factual confidence or personality editing.",
                        promptTrustBoundary(1, "en"),
                        "Preserve the stated uncertainty and attribution of research findings and prior Claim interpretations.",
                        "Interest may decrease when a question is answered, understanding is sufficient, a hypothesis loses relevance, or the character is satisfied.",
                        "Interest may increase when specific findings create a new question or reveal personally compelling depth. Unchanged interest is equally valid.",
                        "Do not reward research merely because it completed, penalize repetition or specialization, or invent mysteries to keep study alive. Technical failure is not boredom.",
                        "Return a delta from -1 to 1 in the same 0-to-1 interest scale. The program applies it to current decayed interest and clamps the result.",
                        "The reason is one concise outward-facing explanation grounded in supplied findings, not hidden reasoning. Do not output a conversation turn.",
                        'Return JSON only: {"topicKey":"the supplied key","delta":0.0,"reason":"..."}.',
                    ].join("\n");

/**
 * v0.8.22.89 (T72: kept whole, fitted when given): what the review is shown: the topic and the findings, each of their texts at most
 * `chars` characters (whole: Infinity).
 */
function reviewPrompt(input: Parameters<InterestReviewer>[0], chars: number): string {
    const cut = (text: unknown): unknown => typeof text === "string" ? beginningOf(text, chars) : text;
    const findings = input.findings.map((finding) => {
        const interpretation = finding.interpretation as Record<string, unknown> | null;
        return { ...finding, text: cut(finding.text), interpretation: interpretation ? { ...interpretation, rationale: cut(interpretation.rationale),
            updateSummary: cut(interpretation.updateSummary), openQuestions: (interpretation.openQuestions as string[]).map(cut) } : null };
    });
    return `CHARACTER CONTEXT:\n${input.characterContext.slice(0, 24_000)}\n\nRESEARCH RESULT DATA:\n${externalMaterial("research-result", JSON.stringify({
        topicKey: input.topicKey, topic: cut(input.topicText), currentInterest: input.currentInterest, findings,
    }))}`;
}


/** v0.8.22.89 (T72): the review's prompt within the reviewing models' input `budget`: whole, or each text cut to the most that fit; null: not even that. */
export function interestReviewPrompt(input: Parameters<InterestReviewer>[0], budget: number): string | null {
    return fittedByLength((chars) => reviewPrompt(input, chars), (made) => promptRoom(budget, INTEREST_REVIEW_SYSTEM, made) >= 0);
}

const defaultReviewer: InterestReviewer = async (input, budget, signal, shouldYield) => {
    const callModel = createResearchModelCall(budget, "research-interest-review", { characterId: input.characterId, purpose: "research_interest" });
    let lastError: unknown = new Error("No usable research interest model route.");
    const route = characterModelsForPurpose(input.characterId, "research_interest");
    const prompt = interestReviewPrompt(input, routeInputBudget(route));
    if (prompt === null) throw new Error("Research interest review does not fit the reviewing models even with each of its texts cut."); // R15: nothing beyond the model
    for (const config of route) {
        const id = config.id;
        for (let attempt = 0; attempt < 2; attempt++) {
            signal?.throwIfAborted();
            if (shouldYield?.()) throw new Error("Research interest review yielded before model invocation.");
            try {
                const result = await callModel(id, {
                    getApiKey: (provider, configuredEnvName) =>
                        characterInternalApiKey(input.characterId, provider, "ResearchInterest", configuredEnvName),
                    signal, allowWebSearch: false,
                    logLabel: `ResearchInterest/${input.characterId}`, onText() { /* never character speech */ },
                    system: INTEREST_REVIEW_SYSTEM,
                    messages: [{ role: "user", content: prompt }],
                }, 1024);
                return { judgment: parseInterestJudgment(result.text, input.topicKey), modelId: result.modelId };
            } catch (error) {
                lastError = error;
                if (afterResearchCallFailure(error, budget, "research-interest-review", id, signal?.aborted === true || shouldYield?.() === true, ["Research interest"]) === "next") break; // v0.8.22.89 (R13)
            }
        }
    }
    throw lastError;
};

/** v0.8.22.85 (R24: from evaluate): the topic as the Character's attention holds it (its text as research keeps it: R13), or why there is none. */
function ownedInterest(input: InterestInput): { item: ResearchActiveContextItem; causality: ResearchCausality } | string {
    const item = input.snapshot.items.find((entry) => entry.key === input.topicKey && researchTopicText(entry.text) === input.topicText);
    const causality = input.snapshot.causality;
    if (!item || input.snapshot.characterId !== input.characterId || !validResearchCausality(causality)) return "no-owned-interest-context";
    return input.characterContext.trim() ? { item, causality } : "no-character-context";
}

/** v0.8.22.85 (R24: from evaluate): why the findings are not reviewed now (null: they are). */
function notReviewedNow(input: InterestInput, item: ResearchActiveContextItem, basisHash: string, profileHash: string): string | null {
    // This prevents automatic same-evidence self-amplification, NOT another study of the same specialist topic.
    if (item.trace.research?.basisHash === basisHash && item.trace.research.profileHash === profileHash) return "same-findings-already-evaluated";
    if (input.shouldYield?.() || input.signal?.aborted) return "research-paused-before-interest-review";
    return input.budget.remaining < 1 ? "logical-call-budget-exhausted" : null;
}

type InterestInput = {
    db: SemanticKnowledgeDatabase; runId: string; characterId: string; characterContext: string; interestProfileContext?: string;
    topicKey: string; topicText: string; snapshot: ResearchActiveContextSnapshot;
    claimIds: readonly string[]; budget: SemanticResearchCallBudget;
    now?: Date; signal?: AbortSignal; shouldYield?: () => boolean;
};

/** v0.8.22.85 (R24: from evaluate): the stored findings of the research that may be reviewed (at most 8 of the first 48 Claims, by ID). */
function storedFindings(db: SemanticKnowledgeDatabase, claimIds: readonly string[], profileHash: string): Record<string, unknown>[] {
    const findings: Record<string, unknown>[] = [];
    for (const id of [...new Set(claimIds)].sort().slice(0, 48)) {
        const finding = storedFinding(db, id, profileHash);
        if (finding) findings.push(finding);
        if (findings.length === 8) break;
    }
    return findings;
}

/** One Claim as a finding to review (null: gone, or not one to interpret), with its current interpretation for this profile. */
function storedFinding(db: SemanticKnowledgeDatabase, id: string, profileHash: string): Record<string, unknown> | null {
    const claim = db.claim(id), revision = db.currentRevision(id);
    if (!claim || !revision || claim.status === "retracted" || claim.status === "superseded") return null;
    const summary = db.verificationSummary(id);
    if (!summary.interpretationEligible) return null;
    const interpretation = db.currentInterpretationRevision(id);
    const current = interpretation?.basedOnClaimRevisionId === revision.id && interpretation.characterProfileHash === profileHash ? interpretation : null;
    const sources = db.revisionSources(revision.id).map((entry) => {
        const source = db.source(entry.sourceId);
        return { sourceId: entry.sourceId, contentHash: source?.contentHash ?? null };
    }).sort((a, b) => a.sourceId.localeCompare(b.sourceId));
    // v0.8.22.89 (T72, Q36-A): whole (until then the text 2,000, the rationale and summary 1,000, six questions); fitted when given
    return { claimId: id, revisionId: revision.id, text: revision.claimText, status: claim.status,
        confidence: summary.confidence, sources, interpretation: current ? {
            id: current.id, agreement: current.agreement, rationale: current.rationale,
            updateSummary: current.updateSummary, openQuestions: current.openQuestions,
        } : null };
}

export class ResearchInterestFeedback {
    private readonly reviewer: InterestReviewer;
    constructor(options: { reviewer?: InterestReviewer } = {}) { this.reviewer = options.reviewer ?? defaultReviewer; }
    /** Evaluate only usable, stored results; no heuristic up/down on success/failure counters. */
    async evaluate(input: InterestInput): Promise<ResearchInterestReport> {
        const skip = (reason: string): ResearchInterestReport => ({ status: "skipped", reason });
        const owned = ownedInterest(input);
        if (typeof owned === "string") return skip(owned);
        const { item } = owned;
        const profileHash = interestProfileHash(input.interestProfileContext ?? input.characterContext);
        const findings = storedFindings(input.db, input.claimIds, profileHash);
        if (!findings.length) return skip("no-usable-stored-findings");
        const basisHash = createHash("sha256").update(JSON.stringify({ topic: input.topicText, profileHash, findings })).digest("hex");
        const notNow = notReviewedNow(input, item, basisHash, profileHash);
        if (notNow) return skip(notNow);
        try {
            return await this.reviewed(input, owned, findings, basisHash, profileHash);
        } catch (error) {
            if (error instanceof SemanticResearchCadencePauseError) throw error;
            const message = error instanceof Error ? error.message : String(error);
            console.error(`[ResearchInterest] ${input.characterId}: failed ${message.slice(0, 600)}`);
            return { status: "failed", reason: message, // v0.8.23.4.2 (T87, R27): whole (until then 1,000 characters)
                haltFurtherTopics: isPolicyError(error) || input.signal?.aborted === true };
        }
    }

    /** v0.8.22.85 (R24: evaluate, 41, by its parts): the Character's own review of the findings, as a proposal to its attention. */
    private async reviewed(input: InterestInput, owned: { item: ResearchActiveContextItem; causality: ResearchCausality }, findings: Record<string, unknown>[], basisHash: string, profileHash: string): Promise<ResearchInterestReport> {
        const { item, causality } = owned;
        const threshold = resolveResearchThreshold(getCharacterConfigs().find((c) => c.id === input.characterId));
        const atStart = input.now ?? new Date();
        const reviewed = await this.reviewer({ characterId: input.characterId, characterContext: input.characterContext,
            topicKey: input.topicKey, topicText: input.topicText, findings,
            currentInterest: persistenceFromTrace(item.trace, item.layer, atStart.getTime(), item.recentAlreadyConsolidated, threshold),
        }, input.budget, input.signal, input.shouldYield);
        // Validate injected reviewers too. A malformed evaluation never changes attention.
        const judgment = parseInterestJudgment(JSON.stringify(reviewed.judgment), input.topicKey);
        if (typeof reviewed.modelId !== "string" || !reviewed.modelId || reviewed.modelId.length > 200) throw new Error("Research interest model identity is invalid.");
        if (input.shouldYield?.() || input.signal?.aborted) return { status: "skipped", reason: "research-paused-after-interest-review" };
        const evaluatedAt = input.now ?? new Date();
        const before = persistenceFromTrace(item.trace, item.layer, evaluatedAt.getTime(), item.recentAlreadyConsolidated,
            resolveResearchThreshold(getCharacterConfigs().find((c) => c.id === input.characterId)));
        const after = Math.max(0, Math.min(1, before + judgment.delta));
        return { status: "evaluated", reason: judgment.reason, proposal: {
            characterId: input.characterId, runId: input.runId, topicKey: input.topicKey, topicText: input.topicText,
            expectedTrace: structuredClone(item.trace), causality: { ...causality },
            basisHash, profileHash, evaluatedAt: evaluatedAt.toISOString(), before, after,
            delta: judgment.delta, reason: judgment.reason, modelId: reviewed.modelId,
        } };
    }
}
