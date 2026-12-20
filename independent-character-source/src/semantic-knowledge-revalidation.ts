import { classifyPageKind, mergedPageKind, PAGE_KIND_PROMPT, parseAiPageKind, readableForCheck, RESEARCH_PAGE_KINDS, sourcePageKind, type AiPageKind, type ResearchPageKind } from "./research-page-kind.ts";
import { afterResearchCallFailure, createResearchModelCall } from "./research-model-call.ts";
import { evidenceSaveRetries, isEvidenceSaveFailure } from "./semantic-knowledge-save-retry.ts";
import { createHash } from "node:crypto";
import { lineageWithOriginals, isBibliographicIndex, readReferenceTrace, type LineageNote } from "./research-source-provenance.ts";
import { characterInternalApiKey, characterModelIdsForPurpose } from "./character-internal-llm.ts";
import { assessResearchSourceSafety, type ResearchSourceRiskLevel } from "./semantic-knowledge-safety.ts";
import { SemanticResearchCadencePauseError, type SemanticResearchCallBudget } from "./semantic-knowledge-research-budget.ts";
import {
    DEFAULT_SEMANTIC_KNOWLEDGE_DIR,
    SemanticKnowledgeDatabase,
    semanticKnowledgeEligible,
    type ClaimVerificationSummary,
    type KnowledgeEvidenceStance,
    type RevalidationVerdict,
    type SemanticKnowledgeCharacter,
} from "./semantic-knowledge-db.ts";
import {
    MAX_RESEARCH_TASK_SOURCES,
    recordPreparedResearchEvidence,
    type PreparedResearchSource,
} from "./semantic-knowledge-ingestion.ts";
import { promptTrustBoundaryForSource, promptTrustContextFromMetadata, externalMaterial } from "./prompt-trust.ts";
import { ownText } from "./own-reason.ts";

const CHUNK_CHARS = 24_000;
const JSON_ATTEMPTS = 2;

export type PreparedRevalidationSource = PreparedResearchSource;

export type RevalidationDecision = {
    verdict: RevalidationVerdict;
    rationale: string;
    /** v0.8.13.38: the Source is itself the original work the Claim describes or quotes. */
    primarySource?: boolean;
    /**
     * v0.8.13.48: the evaluator's own reading of whether this page and the Claim's original come
     * from one lineage, judged from their content (also copying without attribution, or a paraphrase), with the wording
     * that shows it and the page it is written on. Used only when that wording is found in what the evaluator was given.
     */
    lineage?: LlmLineage;
    /** v0.8.13.50: the kind of page, as the evaluator that read it judged. */
    pageKind?: AiPageKind;
};
export type LlmLineage = {
    judgement: "independent" | "from-original" | "original-from-this" | "same-publisher" | "unclear";
    quote: string | null;
    quoteOn: "this" | "original" | null;
    /**
     * v0.8.13.49: whether the Claim's original page itself held the Claim's content, or only pointed
     * to it (a search, bibliographic, listing or notice page): then this page is the first reading of the content.
     */
    originHadContent?: "yes" | "no" | "unclear";
};
/** v0.8.13.48: what the evaluator is shown to judge the lineage: the original's title, address and reference lines, and this page's beginning, end and reference lines. */
export type LineageContext = {
    originals: Array<{ title: string; url: string; references: string[]; pageKind?: string }>;
    pageHead: string; pageTail: string; pageReferences: string[];
};

export type RevalidationTaskInput = {
    character: SemanticKnowledgeCharacter;
    claimId: string;
    sources: PreparedRevalidationSource[];
    callBudget?: SemanticResearchCallBudget;
    autoRetryEvidence?: boolean;
    /**
     * v0.8.13.38: evaluate at most this many chunks of each Source, the ones sharing the most terms with the Claim (a
     * scheduled check, one model call per research interval). Absent: every chunk, as before.
     */
    maxChunksPerSource?: number;
    /**
     * v0.8.13.53: read every chunk that shares terms with the Claim (names, years, words), in
     * document order; the first chunk when none does. A scheduled check read only the single best chunk before, which on a
     * paper is usually the beginning, so a year or a statement further in was never reached.
     */
    relevantChunks?: boolean;
    /** v0.8.13.43: aborted when the Character shuts down (the check stops; nothing of the unanswered call is kept). */
    signal?: AbortSignal;
    /** v0.8.13.45: asked before each further evaluation; the check pauses there and is done again later. */
    shouldYield?: () => boolean;
};

export type RevalidationTaskSourceResult = {
    sourceId: string;
    presentationOrder: number;
    status: "complete" | "failed" | "reused";
    verdict?: RevalidationVerdict;
    independent: boolean;
    /** v0.8.13.38: confirmation in the original work (recorded apart from independent support). */
    primarySource?: boolean;
    /** v0.8.13.36: whether this Source counted as independent of the Claim's original Sources (lineageWithOriginals found no lineage). */
    independenceStatus?: "independent" | "same-origin";
    rationale?: string;
    modelId?: string;
    error?: string;
    sourceRiskLevel: ResearchSourceRiskLevel;
    sourceSafetyFlags: string[];
};

export type RevalidationTaskResult = {
    characterId: string;
    claimId: string;
    runId: string;
    status: "complete" | "partial" | "failed";
    claimStatus: string;
    statusChanged: boolean;
    staleBaseRevision: boolean;
    verification: ClaimVerificationSummary;
    sources: RevalidationTaskSourceResult[];
};

type RevalidationEvaluator = (
    claimText: string,
    sourceChunk: string,
    sourceLabel: string,
    characterId: string,
    callBudget?: SemanticResearchCallBudget,
    trustBoundary?: string,
    /** v0.8.13.43: aborted when the Character shuts down; the call's answer is then discarded. */
    signal?: AbortSignal,
    /** v0.8.13.48: the original and this page's beginning/end/reference lines, to judge the lineage. */
    lineageContext?: LineageContext,
) => Promise<RevalidationDecision & { modelId: string }>;

function normalizeContent(value: string): string {
    const text = String(value ?? "").replace(/\r\n?/gu, "\n").trim();
    if (!text) throw new Error("Revalidation source content is empty.");
    return text;
}

function hardSplitContent(content: string): string[] {
    if (content.length <= CHUNK_CHARS) return [content];
    const chunks: string[] = [];
    let start = 0;
    while (start < content.length) {
        let end = Math.min(content.length, start + CHUNK_CHARS);
        if (end < content.length) {
            const newline = content.lastIndexOf("\n", end);
            if (newline > start + Math.floor(CHUNK_CHARS * 0.6)) end = newline;
        }
        const chunk = content.slice(start, end).trim();
        if (chunk) chunks.push(chunk);
        start = end;
    }
    return chunks;
}

function splitContent(content: string): string[] {
    if (content.length <= CHUNK_CHARS) return [content];
    const heading = /^(?:#{1,6}\s+\S|(?:chapter|section)\s+\d+[.:\s]|第[0-9一二三四五六七八九十百]+[章節]\b)/iu;
    const lines = content.split("\n");
    const sections: string[] = [];
    let current: string[] = [];
    for (const line of lines) {
        if (heading.test(line.trim()) && current.some((item) => item.trim())) {
            sections.push(current.join("\n").trim()); current = [];
        }
        current.push(line);
    }
    if (current.some((item) => item.trim())) sections.push(current.join("\n").trim());
    if (sections.length <= 1) return hardSplitContent(content);
    return sections.flatMap((section) => hardSplitContent(section));
}

function parseJsonObject(text: string): Record<string, unknown> {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/iu)?.[1]?.trim();
    const raw = fenced || text.trim();
    try { return JSON.parse(raw) as Record<string, unknown>; }
    catch { /* recover an outer object below */ }
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("Revalidation evaluator did not return a JSON object.");
    return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
}

export function parseRevalidationDecision(text: string): RevalidationDecision {
    const parsed = parseJsonObject(text);
    const verdict = String(parsed.verdict ?? "").trim() as RevalidationVerdict;
    if (!["supports", "contradicts", "mentions", "insufficient"].includes(verdict)) {
        throw new Error("Revalidation evaluator returned an unsupported verdict.");
    }
    const rationale = ownText(parsed.rationale); // v0.8.22.85 (T68): whole (until then 2,000 characters)
    const reading = lineageReading(parsed);
    const pageKind = parseAiPageKind(parsed.pageKind);
    return { verdict, rationale, primarySource: parsed.primarySource === true, ...(reading ? { lineage: reading } : {}), ...(pageKind ? { pageKind } : {}) };
}

/** v0.8.13.48: the evaluator's quote counts only when it is really in what the evaluator was shown (no invented grounds). */
export function lineageQuoteFound(lineage: LlmLineage, shown: { thisPage: string; original: string }): boolean {
    if (!lineage.quote || !lineage.quoteOn) return false;
    const norm = (text: string) => text.normalize("NFKC").replaceAll(/\s+/gu, " ").toLowerCase();
    return norm(lineage.quoteOn === "this" ? shown.thisPage : shown.original).includes(norm(lineage.quote));
}
export function lineageContextText(context: LineageContext): { thisPage: string; original: string } {
    return {
        thisPage: [context.pageHead, context.pageTail, ...context.pageReferences].join("\n"),
        original: context.originals.flatMap((original) => [original.title, original.url, ...original.references]).join("\n"),
    };
}

/** v0.8.22.90 (R24: defaultEvaluate, 16, by its parts): the lineage check's material (empty when there is no lineage context). */
function lineageBlockOf(lineageContext: LineageContext | undefined): string {
    return lineageContext ? `\n\nLINEAGE CHECK:\n${externalMaterial("lineage-check", JSON.stringify({
        claimOriginalSources: lineageContext.originals.map((original) => ({ title: original.title.slice(0, 200), url: original.url, pageKind: original.pageKind ?? "unknown", referenceLines: original.references.slice(0, 12).map((line) => line.slice(0, 300)) })),
        thisPage: { beginning: lineageContext.pageHead, end: lineageContext.pageTail, referenceLines: lineageContext.pageReferences.slice(0, 12).map((line) => line.slice(0, 300)) },
    }))}` : "";
}

/** v0.8.22.90 (R24: defaultEvaluate, by its parts): the evaluator's instructions (with the lineage judgement when there is a lineage context). */
function revalidationSystem(trustBoundary: string | undefined, withLineage: boolean): string {
    return [
                        "You are the Research Safety Core and claim revalidation evaluator for Akane Chat.",
                        trustBoundary ?? promptTrustBoundaryForSource(3, { rawExternalMaterial: true }, "en"),
                        "Compare the TARGET CLAIM only with what the source chunk actually states. Do not use outside knowledge and do not decide credibility from tone or authority alone.",
                        "Use verdict=supports only when the source materially supports the target claim; contradicts only when it materially conflicts with it; mentions when it addresses the topic without settling the claim; insufficient when it does not provide relevant evidence.",
                        "If the source reports an opinion, allegation, forecast, or attributed position, evaluate whether it supports or contradicts the target claim as worded, preserving attribution rather than converting it into an objective fact.",
                        PAGE_KIND_PROMPT,
                        "Also decide primarySource: true only when this source IS the original work the target claim is about or quotes (the claim states what a specific paper, book, report or statement says, and this source is that work itself or its full text); false for any other source, including catalogue, index, search or citation pages and other works that discuss it. Confirmation in the original work shows only that the work says it, not that it is true of the world.",
                        ...(withLineage ? [
                            "Also judge lineage: whether this page and the claim's original sources are one lineage of information rather than independent. from-original = this page was written from the original (it cites, reprints, copies or closely paraphrases it, with or without attribution); original-from-this = the original was written from this page (the original names or copies it); same-publisher = both come from the same author or publisher; independent = a separate origin; unclear = cannot tell. Judge from the content and the reference lines, not from the domain alone.",
                            "For any judgement other than independent or unclear, give lineageQuote: a short exact quote (copied verbatim) from the material shown that shows it, and lineageQuoteOn: this (the quote is in this page's beginning, end or reference lines) or original (it is in the original's title or reference lines).",
                            "Also judge originHadContent: yes when the claim's original source page itself held the claim's content; no when it was only a search, bibliographic, listing or notice page that pointed to the work (so this page is the first time the content is actually read); unclear when you cannot tell from its title, address, page kind and reference lines.",
                            "Return JSON only: {\"verdict\":\"supports|contradicts|mentions|insufficient\",\"pageKind\":\"full-text|abstract|bibliographic|search|access-check|other\",\"primarySource\":true|false,\"rationale\":\"brief evidence-based reason\",\"lineage\":\"independent|from-original|original-from-this|same-publisher|unclear\",\"lineageQuote\":\"...\",\"lineageQuoteOn\":\"this|original\",\"originHadContent\":\"yes|no|unclear\"}.",
                        ] : ["Return JSON only: {\"verdict\":\"supports|contradicts|mentions|insufficient\",\"pageKind\":\"full-text|abstract|bibliographic|search|access-check|other\",\"primarySource\":true|false,\"rationale\":\"brief evidence-based reason\"}."]),
                    ].join("\n");
}

async function defaultEvaluate(
    claimText: string,
    sourceChunk: string,
    sourceLabel: string,
    characterId: string,
    callBudget?: SemanticResearchCallBudget,
    trustBoundary?: string,
    signal?: AbortSignal,
    lineageContext?: LineageContext,
): Promise<RevalidationDecision & { modelId: string }> {
    const route = characterModelIdsForPurpose(characterId, "semantic_revalidation");
    const lineageBlock = lineageBlockOf(lineageContext);
    const callModel = createResearchModelCall(callBudget, "claim-revalidation", { characterId, purpose: "semantic_revalidation" });
    let lastError: unknown = null;
    for (let routeIndex = 0; routeIndex < route.length; routeIndex++) {
        const modelId = route[routeIndex]!;
        const nextModelId = route[routeIndex + 1];
        let advance = false;
        for (let attempt = 1; attempt <= JSON_ATTEMPTS; attempt++) {
            try {
                signal?.throwIfAborted();
                const result = await callModel(modelId, {
                    signal,
                    getApiKey: (provider, configuredEnvName) =>
                        characterInternalApiKey(characterId, provider, "SemanticKnowledgeRevalidation", configuredEnvName),
                    system: revalidationSystem(trustBoundary, Boolean(lineageContext)),
                    messages: [{
                        role: "user",
                        content: `TARGET CLAIM:\n${externalMaterial("claim", claimText)}\n\nCHARACTER STORE: ${characterId}\n\n${externalMaterial("source", sourceChunk, sourceLabel)}${lineageBlock}`,
                    }],
                    allowWebSearch: false,
                    logLabel: `SemanticRevalidation/${characterId}`,
                    onText() { /* internal evaluation, never streamed to chat */ },
                }, 2048);
                try {
                    return { ...parseRevalidationDecision(result.text), modelId: result.modelId };
                } catch (error) {
                    lastError = error;
                    if (attempt < JSON_ATTEMPTS) continue;
                    if (nextModelId) { advance = true; break; }
                }
            } catch (error) {
                lastError = error;
                // v0.8.22.90 (T74, R13): the one rule of a research call's failures; an unreadable answer here is thrown, as before
                if (afterResearchCallFailure(error, callBudget, "claim-revalidation", modelId, signal?.aborted === true, []) === "again") throw error;
                advance = true; break;
            }
        }
        if (advance) continue;
        if (!nextModelId) break;
    }
    throw lastError instanceof Error ? lastError : new Error("Semantic Knowledge revalidation failed.");
}

/** v0.8.22.85 (R24: parseRevalidationDecision, 16, by its parts): what the evaluator read of where the page's content came from (undefined: nothing). */
function lineageReading(parsed: Record<string, unknown>): LlmLineage | undefined {
    const judgement = String(parsed.lineage ?? "").trim();
    const lineage: Omit<LlmLineage, "originHadContent"> | undefined = ["independent", "from-original", "original-from-this", "same-publisher", "unclear"].includes(judgement)
        ? { judgement: judgement as LlmLineage["judgement"],
            quote: typeof parsed.lineageQuote === "string" && parsed.lineageQuote.trim() ? ownText(parsed.lineageQuote) /* v0.8.22.85 (T68): whole (until then 300) */ : null,
            quoteOn: parsed.lineageQuoteOn === "this" || parsed.lineageQuoteOn === "original" ? parsed.lineageQuoteOn : null }
        : undefined;
    const originHadContent = ["yes", "no", "unclear"].includes(String(parsed.originHadContent)) ? String(parsed.originHadContent) as "yes" | "no" | "unclear" : undefined;
    return lineage ? { ...lineage, ...(originHadContent ? { originHadContent } : {}) }
        : originHadContent ? { judgement: "unclear", quote: null, quoteOn: null, originHadContent } : undefined;
}

/** v0.8.22.85 (R24: aggregateDecisions, 14, by its parts): the chunks' lineage readings as one (v0.8.13.48, v0.8.13.49). */
function aggregatedLineage(decisions: ReadonlyArray<RevalidationDecision>): LlmLineage | undefined {
    // v0.8.13.48: a lineage reading other than independent/unclear wins (the conservative side); else the first one.
    const picked = decisions.map((decision) => decision.lineage).find((item) => item && item.judgement !== "independent" && item.judgement !== "unclear")
        ?? decisions.map((decision) => decision.lineage).find(Boolean);
    // v0.8.13.49: whether the original held the content: any "no" wins (the conservative side).
    const contents = decisions.map((decision) => decision.lineage?.originHadContent).filter(Boolean);
    return picked ? { ...picked, ...(contents.length ? { originHadContent: contents.includes("no") ? "no" as const : contents.includes("yes") ? "yes" as const : "unclear" as const } : {}) } : undefined;
}

/** The chunks' verdicts as one: a contradiction first, then support, then a mention. */
function aggregatedVerdict(verdicts: ReadonlySet<RevalidationVerdict>): RevalidationVerdict {
    return verdicts.has("contradicts") ? "contradicts" : verdicts.has("supports") ? "supports" : verdicts.has("mentions") ? "mentions" : "insufficient";
}

function aggregateDecisions(decisions: Array<RevalidationDecision & { modelId: string }>): RevalidationDecision & { modelId: string } {
    const verdicts = new Set(decisions.map((decision) => decision.verdict));
    const models = [...new Set(decisions.map((decision) => decision.modelId).filter(Boolean))];
    const rationale = decisions.map((decision) => decision.rationale).filter(Boolean).join(" | "); // v0.8.22.85 (T68): whole (until then 2,000)
    const primarySource = decisions.some((decision) => decision.primarySource === true);
    // v0.8.13.50: the page kind: a check or search screen in any chunk wins; else the first chunk's reading.
    const kinds = decisions.map((decision) => decision.pageKind).filter((kind): kind is AiPageKind => Boolean(kind));
    const pageKind = kinds.find((kind) => kind === "access-check" || kind === "search") ?? kinds[0];
    const lineage = aggregatedLineage(decisions);
    if (verdicts.has("supports") && verdicts.has("contradicts")) {
        return {
            verdict: "mentions",
            rationale: `The same source contains both supporting and contradicting passages; it is preserved as mixed evidence without changing confidence. ${rationale}`, // v0.8.22.85 (T68): whole (until then 2,000)
            modelId: models.join(" -> "),
        };
    }
    const verdict = aggregatedVerdict(verdicts);
    return { verdict, rationale, modelId: models.join(" -> "), primarySource, ...(lineage ? { lineage } : {}), ...(pageKind ? { pageKind } : {}) };
}

function chunkTerms(text: string): Set<string> {
    const lower = text.normalize("NFKC").toLowerCase();
    const words = lower.match(/[a-z\u00c0-\u024f]{3,}|\d{2,}/gu) ?? [];
    const cjk = [...lower.matchAll(/[\u3040-\u30ff\u3400-\u9fff]{2,}/gu)].flatMap((m) => [...m[0]].slice(0, -1).map((c, i) => c + m[0][i + 1]));
    return new Set([...words, ...cjk]);
}
const COMMON_TERMS = new Set(["the", "and", "for", "with", "that", "this", "was", "were", "are", "from", "has", "have", "his", "her", "its", "which", "not", "but", "also"]);
/** v0.8.13.53: every chunk sharing a distinctive term with the Claim, in document order (the first chunk when none). */
export function relevantChunks(chunks: readonly string[], claimText: string): string[] {
    // Pairs of hiragana only (verb endings and the like) are grammar, found in every part of a Japanese page: not a term.
    const wanted = [...chunkTerms(claimText)].filter((term) => !COMMON_TERMS.has(term) && !/^[\u3040-\u309f]+$/u.test(term));
    const hits = chunks.filter((chunk) => { const have = chunkTerms(chunk); return wanted.some((term) => have.has(term)); });
    return hits.length ? hits : chunks.slice(0, 1);
}

/** v0.8.13.38: the chunks sharing the most terms with the Claim (Latin words, numbers, CJK pairs), in document order. */
export function mostRelevantChunks(chunks: readonly string[], claimText: string, limit: number): string[] {
    if (chunks.length <= limit) return [...chunks];
    const terms = chunkTerms;
    const wanted = terms(claimText);
    const scored = chunks.map((chunk, index) => { const have = terms(chunk); let score = 0; for (const t of wanted) if (have.has(t)) score++; return { index, score }; });
    return scored.sort((a, b) => b.score - a.score || a.index - b.index).slice(0, Math.max(1, limit)).sort((a, b) => a.index - b.index).map((item) => chunks[item.index]!);
}

function stanceForVerdict(verdict: RevalidationVerdict): KnowledgeEvidenceStance | null {
    if (verdict === "supports") return "supports";
    if (verdict === "contradicts") return "contradicts";
    if (verdict === "mentions") return "mentions";
    return null;
}

/** A Source of the task, checked and with its content normalized. */
type PreparedSource = PreparedRevalidationSource & { locator: string; content: string };
type KnowledgeSource = NonNullable<ReturnType<SemanticKnowledgeDatabase["source"]>>;
type SourceSafety = ReturnType<typeof assessResearchSourceSafety>;
/** v0.8.22.85 (R24, T54): one check of a Claim against its Sources, as it goes (evaluatedInRun: the evaluations so far). */
type RevalidationCheck = {
    db: SemanticKnowledgeDatabase;
    input: RevalidationTaskInput;
    runId: string;
    baseRevision: NonNullable<ReturnType<SemanticKnowledgeDatabase["currentRevision"]>>;
    originalSources: KnowledgeSource[];
    evaluatedInRun: number;
};
/** A Source as recorded for the check: where it stands, whether it is independent, how safe it is. */
type SeenSource = { sourceId: string; order: number; independent: boolean; sourceSafety: SourceSafety };

/** v0.8.22.85 (R24, T54: revalidate, 68, by its parts): the task's Sources checked (one to MAX_RESEARCH_TASK_SOURCES, none twice), normalized. */
function preparedRevalidationSources(input: RevalidationTaskInput): PreparedSource[] {
    if (!semanticKnowledgeEligible(input.character)) {
        throw new Error(`Character ${input.character.id} is not eligible for persistent Semantic Knowledge.`);
    }
    if (!Array.isArray(input.sources) || input.sources.length < 1) throw new Error("Revalidation requires at least one source.");
    if (input.sources.length > MAX_RESEARCH_TASK_SOURCES) throw new Error(`Revalidation has too many sources (max ${MAX_RESEARCH_TASK_SOURCES}).`);
    const prepared = input.sources.map((source) => {
        const locator = String(source.locator ?? "").trim();
        if (!locator) throw new Error("Revalidation source locator is required.");
        if (!["attachment", "web", "other"].includes(source.sourceType)) throw new Error("Unsupported revalidation source type.");
        return { ...source, locator, content: normalizeContent(source.content) };
    });
    const sourceKeys = new Set<string>();
    for (const source of prepared) {
        const hash = createHash("sha256").update(source.content, "utf8").digest("hex");
        const key = `${source.sourceType}\n${source.locator}\n${hash}`;
        if (sourceKeys.has(key)) throw new Error("Revalidation contains the same exact source more than once.");
        sourceKeys.add(key);
    }
    return prepared;
}

/** v0.8.13.40: what kind of page this is (recorded by autonomous research, else judged here). */
function pageKindOf(sourceInput: PreparedSource): ResearchPageKind {
    const recordedKind = sourceInput.metadata?.pageKind;
    return RESEARCH_PAGE_KINDS.includes(recordedKind as ResearchPageKind) && recordedKind !== "unknown"
        ? recordedKind as ResearchPageKind
        : classifyPageKind(sourceInput.locator, sourceInput.title, sourceInput.content);
}

/** The Source in the store (found, or made), with its reference trace and its safety assessment recorded. */
function recordedSource(db: SemanticKnowledgeDatabase, sourceInput: PreparedSource, contentHash: string, pageKind: ResearchPageKind): { source: KnowledgeSource; sourceSafety: SourceSafety } {
    let source = db.findSource(sourceInput.sourceType, sourceInput.locator, contentHash);
    if (!source) {
        source = db.createSource({
            sourceType: sourceInput.sourceType,
            locator: sourceInput.locator,
            title: sourceInput.title ?? null,
            capturedAt: sourceInput.capturedAt ?? new Date().toISOString(),
            contentHash,
            metadataJson: JSON.stringify({ ...(sourceInput.metadata ?? {}), pageKind }),
        });
    }
    db.recordSourceReferenceTrace(source.id, sourceInput.metadata);
    source = db.source(source.id)!;
    const sourceSafety = assessResearchSourceSafety(sourceInput.content, { title: sourceInput.title, locator: sourceInput.locator });
    db.recordSourceSafetyAssessment(source.id, { ...sourceSafety, contentHash });
    return { source, sourceSafety };
}

/** Why the Source is not independent of the Claim's original Sources (null: it is): the same work, or a lineage observed. */
function lineageNoteOf(db: SemanticKnowledgeDatabase, source: KnowledgeSource, originalSources: readonly KnowledgeSource[]): LineageNote | null {
    const sameWorkOriginal = originalSources.find((original) => original.id !== source.id && db.workIdOf(original.id) !== null
        && db.workIdOf(original.id) === db.workIdOf(source.id));
    return sameWorkOriginal ? { reason: "same-work", with: sameWorkOriginal.locator ?? null }
        : lineageWithOriginals(source, originalSources);
}

/** The Source's failure recorded (`stored`: the error as kept in the store) and its result. */
// v0.8.23.4.2 (T87, R27): the failure is recorded whole, as it is told (until then the record of a failed check was cut at 2,000 characters)
function failedSource(check: RevalidationCheck, seen: SeenSource, message: string): RevalidationTaskSourceResult {
    check.db.completeRevalidationSource(check.runId, seen.sourceId, "failed", null, message);
    return { sourceId: seen.sourceId, presentationOrder: seen.order, status: "failed", independent: seen.independent, error: message,
        sourceRiskLevel: seen.sourceSafety.riskLevel, sourceSafetyFlags: seen.sourceSafety.flags };
}

/** The verdict of an earlier check of the same Claim text against the same Source, recorded again and its result. */
function reusedSource(check: RevalidationCheck, seen: SeenSource, reusable: NonNullable<ReturnType<SemanticKnowledgeDatabase["findReusableRevalidation"]>>, locator: string | null | undefined): RevalidationTaskSourceResult {
    check.db.completeRevalidationSource(check.runId, seen.sourceId, "reused", {
        verdict: reusable.verdict!,
        rationale: reusable.rationale,
        modelId: reusable.modelId,
        primarySource: reusable.primarySource === true && !isBibliographicIndex(locator),
    });
    return {
        sourceId: seen.sourceId,
        presentationOrder: seen.order,
        status: "reused",
        verdict: reusable.verdict!,
        independent: seen.independent,
        rationale: reusable.rationale ?? undefined,
        modelId: reusable.modelId ?? undefined,
        sourceRiskLevel: seen.sourceSafety.riskLevel,
        sourceSafetyFlags: seen.sourceSafety.flags,
    };
}

/** The chunks of the Source the evaluator reads: those sharing terms with the Claim, the most relevant few, or all. */
function chunksToRead(input: RevalidationTaskInput, content: string, claimText: string): string[] {
    const allChunks = splitContent(content);
    return input.relevantChunks ? relevantChunks(allChunks, claimText)
        : input.maxChunksPerSource ? mostRelevantChunks(allChunks, claimText, input.maxChunksPerSource) : allChunks;
}

/**
 * v0.8.13.48: the evaluator also judges the lineage, from the original's title, address and reference lines and this page's
 * beginning, end and reference lines (attribution lines are usually there, outside the chunk read for the check).
 */
function lineageContextFor(originalSources: readonly KnowledgeSource[], sourceInput: PreparedSource, source: KnowledgeSource): LineageContext {
    const referenceLines = (metadataJson: string | null | undefined) => (readReferenceTrace(metadataJson)?.references ?? [])
        .map((link) => `${link.evidence} <${link.resolvedUrl ?? link.url}>`.slice(0, 400));
    return {
        originals: originalSources.map((original) => ({ title: original.title ?? "", url: original.locator ?? "", references: referenceLines(original.metadataJson), pageKind: sourcePageKind(original) })),
        pageHead: sourceInput.content.slice(0, 1_500),
        pageTail: sourceInput.content.length > 3_000 ? sourceInput.content.slice(-1_500) : "",
        pageReferences: referenceLines(source.metadataJson),
    };
}

/** The page kind the evaluator read kept; a page not to be read for the check is the Source's failure (else null). */
function judgedPageKindFailure(check: RevalidationCheck, seen: SeenSource, pageKind: ResearchPageKind, aggregated: RevalidationDecision & { modelId: string }): RevalidationTaskSourceResult | null {
    const kept = mergedPageKind(pageKind, aggregated.pageKind!);
    if (kept !== pageKind) check.db.setSourcePageKind(seen.sourceId, kept, aggregated.modelId);
    return readableForCheck(kept) ? null : failedSource(check, seen, `not read for the check: page kind ${kept} (judged by ${aggregated.modelId})`);
}

/**
 * v0.8.13.48: the evaluator's lineage reading, on the conservative side: one lineage (with its quote found in what it was
 * shown) makes the page not independent; "independent" never overrides what the program observed. Both readings are kept.
 */
function recordAiLineage(check: RevalidationCheck, seen: SeenSource, lineageNote: LineageNote | null, shownText: { thisPage: string; original: string }, aggregated: RevalidationDecision & { modelId: string }): void {
    const ai = { ...aggregated.lineage!, verified: lineageQuoteFound(aggregated.lineage!, shownText), modelId: aggregated.modelId };
    const oneLineage = ai.judgement !== "independent" && ai.judgement !== "unclear";
    if (seen.independent && oneLineage && ai.verified) {
        check.db.setRevalidationSourceLineage(check.runId, seen.sourceId, false, { reason: `ai-${ai.judgement}` as LineageNote["reason"],
            with: check.originalSources[0]?.locator ?? null, ...(ai.quote ? { evidence: ai.quote } : {}),
            ...(ai.quoteOn ? { writtenOn: ai.quoteOn } : {}), ai });
    } else {
        check.db.setRevalidationSourceLineage(check.runId, seen.sourceId, seen.independent, lineageNote ? { ...lineageNote, ai } : { reason: "independent", with: null, ai });
    }
}

/** The check finished: the run closed, the Claim's status revised to what its verification now says (unless its text changed meanwhile). */
function finishedRevalidation(check: RevalidationCheck, results: readonly RevalidationTaskSourceResult[]): RevalidationTaskResult {
    const { db, input, runId, baseRevision } = check;
    const finalized = db.finalizeRevalidationRun(runId);
    let current = db.claim(input.claimId)!;
    const staleBaseRevision = db.currentRevision(input.claimId)!.claimText !== baseRevision.claimText;
    let verification = db.verificationSummary(input.claimId);
    const statusChanged = !staleBaseRevision && current.status !== "retracted" && current.status !== "superseded" && current.status !== verification.derivedStatus;
    if (statusChanged) {
        revisedClaimStatus(check, results, current.currentRevisionId, verification);
        current = db.claim(input.claimId)!;
        verification = db.verificationSummary(input.claimId);
    }
    db.recordClaimAssessment(input.claimId, `revalidation-v0.6.5 run=${runId}`);
    return {
        characterId: input.character.id,
        claimId: input.claimId,
        runId,
        status: finalized.status,
        claimStatus: current.status,
        statusChanged,
        staleBaseRevision,
        verification,
        sources: results.map((result) => ({ ...result, independenceStatus: result.independent ? "independent" as const : "same-origin" as const })),
    };
}

/** The Claim revised to the status its verification derives, with the evidence of the earlier revision and of this check. */
function revisedClaimStatus(check: RevalidationCheck, results: readonly RevalidationTaskSourceResult[], previousRevisionId: string, verification: ClaimVerificationSummary): void {
    const { db, input, runId } = check;
    const next = db.reviseClaim(input.claimId, {
        status: verification.derivedStatus,
        reason: `revalidation-v0.6.2 run=${runId}; independent-support=${verification.independentSupportingSources.length}; contradiction=${verification.contradictingSources.length}`,
    });
    db.copyRevisionSources(previousRevisionId, next.currentRevisionId);
    for (const result of results) {
        if (!result.verdict || result.status === "failed") continue;
        const stance = stanceForVerdict(result.verdict);
        if (stance) db.attachRevisionSource(next.currentRevisionId, result.sourceId, stance);
    }
}

export class SemanticKnowledgeRevalidation {
    private readonly rootDir: string;
    private readonly evaluator: RevalidationEvaluator;

    constructor(options: { rootDir?: string; evaluator?: RevalidationEvaluator } = {}) {
        this.rootDir = options.rootDir ?? DEFAULT_SEMANTIC_KNOWLEDGE_DIR;
        this.evaluator = options.evaluator ?? defaultEvaluate;
    }

    async revalidate(input: RevalidationTaskInput): Promise<RevalidationTaskResult> {
        const prepared = preparedRevalidationSources(input);
        const db = new SemanticKnowledgeDatabase(input.character.id, this.rootDir);
        try {
            const claim = db.claim(input.claimId);
            const baseRevision = db.currentRevision(input.claimId);
            if (!claim || !baseRevision) throw new Error(`Unknown claimId: ${input.claimId}`);
            const run = db.createRevalidationRun(input.claimId);
            // Source independence is anchored to the Claim's original provenance, not to
            // later revisions that may already contain prior revalidation evidence.
            // This keeps one genuinely independent origin independent across recaptures,
            // while verificationSummary still counts that origin only once.
            const originalRevision = db.claimHistory(input.claimId)[0] ?? baseRevision;
            const originalSources = db.revisionSources(originalRevision.id)
                .map((evidence) => db.source(evidence.sourceId))
                .filter((source): source is NonNullable<typeof source> => Boolean(source));
            const check: RevalidationCheck = { db, input, runId: run.id, baseRevision, originalSources, evaluatedInRun: 0 };
            const results: RevalidationTaskSourceResult[] = [];
            for (let order = 0; order < prepared.length; order++) results.push(await this.checkSource(check, prepared[order]!, order));
            return finishedRevalidation(check, results);
        } finally {
            db.close();
        }
    }

    /** v0.8.22.85 (R24, T54: revalidate, 68, by its parts): one Source of the check, recorded and judged; its result. */
    private async checkSource(check: RevalidationCheck, sourceInput: PreparedSource, order: number): Promise<RevalidationTaskSourceResult> {
        const { db, input, baseRevision } = check;
        const contentHash = createHash("sha256").update(sourceInput.content, "utf8").digest("hex");
        const pageKind = pageKindOf(sourceInput);
        const { source, sourceSafety } = recordedSource(db, sourceInput, contentHash, pageKind);
        const reusable = db.findReusableRevalidation(input.claimId, baseRevision.claimText, source.id);
        // v0.8.13.36: independence is decided by what can be observed (lineageWithOriginals): another site
        // that neither cites nor reprints the Claim's original Sources. Before, every traced Source (all that
        // autonomous research fetches) was never independent. Decided afresh each time (not reused).
        // v0.8.13.47: why it is not independent is kept with the check (which page, which wording, which direction).
        // v0.8.13.53: another page of the very work the Claim was learned from (its DOI, PubMed, PMC or publisher
        // page, another edition) is that work, never an independent origin.
        // The work this page is, from its text too (a DOI or PMID printed on it), before anything is judged.
        db.recordSourceIdentity(source.id, { text: sourceInput.content });
        const lineageNote = lineageNoteOf(db, source, check.originalSources);
        const seen: SeenSource = { sourceId: source.id, order, independent: lineageNote === null, sourceSafety };
        db.attachRevalidationSource(check.runId, source.id, order, seen.independent, lineageNote);
        // v0.8.13.40: an access-check screen or a search page neither confirms nor supports anything: not read.
        if (!readableForCheck(pageKind)) return failedSource(check, seen, `not read for the check: page kind ${pageKind}`);
        const unsaved = this.unsavedEvidence(check, seen, sourceInput);
        if (unsaved) return unsaved;
        if (reusable?.verdict) return reusedSource(check, seen, reusable, source.locator);
        return this.judgedSource(check, seen, source, sourceInput, pageKind, lineageNote);
    }

    /** The Source's evidence saved; a failure to save it is the Source's failure (its save asked again later), else null. */
    private unsavedEvidence(check: RevalidationCheck, seen: SeenSource, sourceInput: PreparedSource): RevalidationTaskSourceResult | null {
        const { input, baseRevision } = check;
        try {
            recordPreparedResearchEvidence({ db: check.db, rootDir: this.rootDir, characterId: input.character.id,
                sourceId: seen.sourceId, source: sourceInput, sourceSafety: seen.sourceSafety });
            return null;
        } catch (error) {
            if (!isEvidenceSaveFailure(error)) throw error;
            const retryId = input.autoRetryEvidence === false ? null : evidenceSaveRetries(this.rootDir).enqueue({
                characterId: input.character.id, sourceId: seen.sourceId, source: sourceInput, operation: "revalidation",
                originalTaskId: check.runId, claimId: input.claimId,
                claimTextHash: createHash("sha256").update(baseRevision.claimText).digest("hex"),
            }, error);
            const message = `${error instanceof Error ? error.message : String(error)}${retryId ? `; retry=${retryId}` : ""}`;
            return failedSource(check, seen, message);
        }
    }

    /** The Source read by the evaluator, chunk by chunk, and its verdict recorded (a failure of the reading is the Source's failure). */
    private async judgedSource(check: RevalidationCheck, seen: SeenSource, source: KnowledgeSource, sourceInput: PreparedSource, pageKind: ResearchPageKind, lineageNote: LineageNote | null): Promise<RevalidationTaskSourceResult> {
        const { db } = check;
        try {
            const lineageContext = lineageContextFor(check.originalSources, sourceInput, source);
            const aggregated = aggregateDecisions(await this.evaluatedChunks(check, sourceInput, pageKind, lineageContext));
            // v0.8.13.50: the evaluator's reading of the page kind. A check or search screen
            // is not a check (nothing is recorded as its verdict); a page the program left as other/unknown is named.
            const unread = aggregated.pageKind ? judgedPageKindFailure(check, seen, pageKind, aggregated) : null;
            if (unread) return unread;
            const decision = { ...aggregated, primarySource: aggregated.primarySource === true && aggregated.verdict === "supports" && !isBibliographicIndex(source.locator) };
            if (aggregated.lineage) recordAiLineage(check, seen, lineageNote, lineageContextText(lineageContext), aggregated);
            db.completeRevalidationSource(check.runId, seen.sourceId, "complete", decision);
            return {
                sourceId: seen.sourceId,
                presentationOrder: seen.order,
                status: "complete",
                verdict: decision.verdict,
                independent: seen.independent,
                primarySource: decision.primarySource,
                rationale: decision.rationale,
                modelId: decision.modelId,
                sourceRiskLevel: seen.sourceSafety.riskLevel,
                sourceSafetyFlags: seen.sourceSafety.flags,
            };
        } catch (error) {
            if (error instanceof SemanticResearchCadencePauseError) throw error;
            if (check.input.signal?.aborted) throw error; // shutting down: the check of this Source is not recorded as failed
            const message = error instanceof Error ? error.message : String(error);
            return failedSource(check, seen, message);
        }
    }

    /** The evaluator's decision on each chunk of the Source to read (the check pauses between evaluations when asked to yield). */
    private async evaluatedChunks(check: RevalidationCheck, sourceInput: PreparedSource, pageKind: ResearchPageKind, lineageContext: LineageContext): Promise<Array<RevalidationDecision & { modelId: string }>> {
        const { input, baseRevision } = check;
        const decisions: Array<RevalidationDecision & { modelId: string }> = [];
        const trustBoundary = promptTrustBoundaryForSource(
            3, promptTrustContextFromMetadata(sourceInput.metadata, true), "en",
        );
        for (const chunk of chunksToRead(input, sourceInput.content, baseRevision.claimText)) {
            if (check.evaluatedInRun > 0 && input.shouldYield?.()) throw new SemanticResearchCadencePauseError(new Date().toISOString(), "claim-revalidation (yielded)");
            check.evaluatedInRun++;
            decisions.push(await this.evaluator(
                baseRevision.claimText,
                chunk,
                `${sourceInput.title?.trim() || sourceInput.locator} (page kind: ${pageKind})`,
                input.character.id,
                input.callBudget,
                trustBoundary,
                input.signal,
                lineageContext,
            ));
        }
        return decisions;
    }

}
