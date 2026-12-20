import { promptRecord, recordsBlock } from "./prompt-trust.ts";
import { createHash } from "node:crypto";
import type { ActiveContextActivationTrace } from "./active-context-state.ts";

export type ResearchCausality = { sessionId: string; sequence: number };
export type StoredResearchInterest = {
    runId: string; basisHash: string; profileHash: string; evaluatedAt: string;
    before: number; after: number; delta: number; reason: string; modelId: string;
    causality: ResearchCausality;
};
export type ResearchInterestProposal = StoredResearchInterest & {
    characterId: string; topicKey: string; topicText: string;
    expectedTrace: ActiveContextActivationTrace;
};
export type ResearchInterestApplication = {
    status: "applied" | "stale" | "unavailable" | "failed";
    reason: string; at: string;
};
export type ResearchInterestReport = {
    status: "evaluated" | "skipped" | "failed";
    reason: string;
    proposal?: ResearchInterestProposal;
    application?: ResearchInterestApplication;
    haltFurtherTopics?: boolean;
};

export function interestProfileHash(context: string): string {
    return createHash("sha256").update(context.replace(/\r\n?/gu, "\n").trim().slice(0, 24_000)).digest("hex");
}
/** The unexpanded Character Card body: a stable Active Context / research-interest identity. v0.8.15.19 (B32): every
 * Character has it (character.ts sets it); the fallback to the semantic context, kept only for old test data, is gone. */
export function interestProfileContext(character: { id?: string; interestProfileContext?: string }): string {
    if (typeof character.interestProfileContext !== "string") throw new Error(`Character ${character.id ?? "(unknown)"} has no interestProfileContext.`);
    return character.interestProfileContext;
}
export function validResearchCausality(value: unknown): value is ResearchCausality {
    const v = value as ResearchCausality | undefined;
    return !!v && typeof v.sessionId === "string" && v.sessionId.length > 0 && v.sessionId.length <= 100
        && Number.isSafeInteger(v.sequence) && v.sequence >= 0;
}
export function validStoredResearchInterest(value: unknown): value is StoredResearchInterest {
    const v = value as StoredResearchInterest | undefined;
    return !!v && validInterestSource(v) && validInterestChange(v) && validResearchCausality(v.causality);
}
/** v0.8.22.87 (R24: validStoredResearchInterest, 29, by its parts): which run and model judged, on what, and when. */
function validInterestSource(v: StoredResearchInterest): boolean {
    return typeof v.runId === "string" && v.runId.length > 0 && v.runId.length <= 100
        && /^[a-f0-9]{64}$/u.test(v.basisHash ?? "") && /^[a-f0-9]{64}$/u.test(v.profileHash ?? "")
        && typeof v.evaluatedAt === "string" && Number.isFinite(Date.parse(v.evaluatedAt))
        && typeof v.modelId === "string" && v.modelId.length > 0 && v.modelId.length <= 200;
}
/** What it judged: the interest before and after (0-1), the change (-1 to 1), and its reason (v0.8.22.87, T70: any length, as it is written; until then 1,000). */
function validInterestChange(v: StoredResearchInterest): boolean {
    const within = (n: unknown, low: number): boolean => typeof n === "number" && Number.isFinite(n) && n >= low && n <= 1;
    return within(v.before, 0) && within(v.after, 0) && within(v.delta, -1) && typeof v.reason === "string" && v.reason.length > 0;
}
export function sameActivationTrace(a: ActiveContextActivationTrace | undefined, b: ActiveContextActivationTrace | undefined): boolean {
    if (!a || !b) return a === b;
    return a.activation === b.activation && a.lastActivatedAt === b.lastActivatedAt && a.layer === b.layer
        && a.research?.runId === b.research?.runId && a.retentionFloor === b.retentionFloor;
}
export function interestProposalTrace(p: ResearchInterestProposal): ActiveContextActivationTrace {
    const { runId, basisHash, profileHash, evaluatedAt, before, after, delta, reason, modelId, causality } = p;
    const research: StoredResearchInterest = { runId, basisHash, profileHash, evaluatedAt, before, after, delta, reason, modelId, causality };
    // A neutral judgment records consumption of this evidence but does NOT refresh attention's clock.
    return { activation: delta === 0 ? p.expectedTrace.activation : after,
        lastActivatedAt: delta === 0 ? p.expectedTrace.lastActivatedAt : evaluatedAt,
        layer: p.expectedTrace.layer, research,
        ...(delta === 0 && p.expectedTrace.retentionFloor !== undefined ? { retentionFloor: p.expectedTrace.retentionFloor } : {}) };
}

/** Old history/knowledge refreshes must not undo satisfaction. Only a NEW real stimulus can reactivate. */
export function researchCoversStimulus(trace: ActiveContextActivationTrace | undefined,
    causality: ResearchCausality | undefined, history: readonly { timestamp: string }[]): boolean {
    const r = trace?.research;
    if (!r || !validStoredResearchInterest(r) || r.delta === 0) return false;
    if (causality?.sessionId === r.causality.sessionId) return causality.sequence <= r.causality.sequence;
    // Across restarts, an old transcript is not a new event. Undated input cannot prove freshness.
    return !history.some((m) => Number.isFinite(Date.parse(m.timestamp)) && Date.parse(m.timestamp) > Date.parse(r.evaluatedAt));
}

export function withResearchInterestContext(content: string | null,
    items: readonly { key: string; text: string; trace: ActiveContextActivationTrace }[]): string | null {
    if (!content) return content;
    const marker = "\n\n# Research-derived current interest\n";
    const base = content;
    const updated = items.filter((item) => item.trace.research?.delta !== 0 && validStoredResearchInterest(item.trace.research));
    if (!updated.length) return base;
    // v0.8.22.89 (T72, Q36-A: kept whole, fitted when given): each evaluation a record of the layer, its topic and reason whole
    // (until then the topic 500 characters, and a long reason in a fixed text that took the whole layer out of the prompt), so that
    // the prompt fits it like any record (prompt-fit.ts: its beginning, or out).
    return base + marker + "Current interest evaluations, not new autobiographical events or changes to factual confidence.\n"
        + recordsBlock("research-interest", updated.map((item) => promptRecord([item.trace.research!.evaluatedAt,
            `interest ${item.trace.research!.delta > 0 ? "increased" : "decreased"} to ${item.trace.research!.after}`],
            `topic: ${item.text}\nreason: ${item.trace.research!.reason}`)));
}
