import type { ResearchCausality } from "./research-interest-state.ts";
import { activeContextLlmEnabled, resolveCognitionProfile, resolveResearchThreshold, type CognitionSource } from "./cognition.ts";
import { persistenceFromTrace, type ActiveContextActivationTrace, type ActiveContextLayer } from "./active-context-state.ts";
import { ownText } from "./own-reason.ts";

export const RESEARCH_ACTIVE_CONTEXT_TOP = 3;
export type ResearchActiveContextItem = {
    key: string; text: string; layer: ActiveContextLayer;
    trace: ActiveContextActivationTrace;
    recentAlreadyConsolidated: boolean;
};
export type ResearchActiveContextSnapshot = {
    /** Main-thread monotonic stimulus watermark, never accepted from HTTP body data. */
    causality?: ResearchCausality;
    characterId: string;
    evaluatedAt: string;
    items: ResearchActiveContextItem[];
};
export type ResearchActiveTopic = { key: string; text: string; activation: number; rank: number };
export type ResearchActiveSelection = {
    characterId: string; threshold: number; evaluatedAt: string;
    top: ResearchActiveTopic[]; topics: ResearchActiveTopic[];
    stopReason: "active-context-disabled" | "no-active-context" | "below-research-threshold" | null;
};

/** Changes that make an old attention snapshot inapplicable; a threshold change is immediate. */
export function researchProfileKey(character: CognitionSource): string {
    const c = resolveCognitionProfile(character);
    return JSON.stringify([character.sex ?? "", c.activeChunks, c.episodicMemory, c.longTermMemory, activeContextLlmEnabled(character)]);
}

/** Read-only gate. Never rebuilds attention, refreshes its clock, queries an LLM, or scans Claims. */
export function selectResearchActiveTopics(
    character: CognitionSource & { id: string },
    snapshot: ResearchActiveContextSnapshot | null | undefined,
    now = new Date(),
): ResearchActiveSelection {
    const threshold = resolveResearchThreshold(character);
    const result: ResearchActiveSelection = { characterId: character.id, threshold,
        evaluatedAt: now.toISOString(), top: [], topics: [], stopReason: null };
    if (resolveCognitionProfile(character).activeChunks === 0) return { ...result, stopReason: "active-context-disabled" };
    if (!snapshot || snapshot.characterId !== character.id || !Array.isArray(snapshot.items)
        || !Number.isFinite(Date.parse(snapshot.evaluatedAt))) return { ...result, stopReason: "no-active-context" };
    result.top = rankResearchActiveTopics(character, snapshot, now).slice(0, RESEARCH_ACTIVE_CONTEXT_TOP);
    result.topics = result.top.filter((item) => item.activation > threshold);
    result.stopReason = result.topics.length ? null : result.top.length ? "below-research-threshold" : "no-active-context";
    return result;
}

/** Read all completed attention items using exactly the selection score, without changing traces. */
/** The text a topic is searched with (v0.8.15.139: also the key of its kept query vector). */
/** A topic's text as research keeps and compares it: its spaces folded (v0.8.22.85, T68: whole; until then its first 4,000 characters). */
export function researchTopicText(text: string): string { return ownText(text); }

/** Whether a snapshot belongs to this character and can be ranked at this time. */
function rankableSnapshot(
    character: CognitionSource & { id: string },
    snapshot: ResearchActiveContextSnapshot | null | undefined,
    now: Date,
): snapshot is ResearchActiveContextSnapshot {
    return !(resolveCognitionProfile(character).activeChunks === 0 || !Number.isFinite(now.getTime())
        || !snapshot || snapshot.characterId !== character.id || !Array.isArray(snapshot.items)
        || !Number.isFinite(Date.parse(snapshot.evaluatedAt)));
}

/** Whether an attention item names a topic: a key, a text, and a known layer. */
function rankableItem(item: ResearchActiveContextItem): boolean {
    return !(!item || typeof item.key !== "string" || !item.key.trim() || typeof item.text !== "string"
        || !item.text.trim() || (item.layer !== "recent" && item.layer !== "long"));
}

/** Whether an item's activation trace is complete and matches the item's layer. */
function usableTrace(trace: ActiveContextActivationTrace, layer: ActiveContextLayer): boolean {
    return !(!trace || trace.layer !== layer || !Number.isFinite(trace.activation) || trace.activation < 0
        || trace.activation > 1 || !Number.isFinite(Date.parse(trace.lastActivatedAt)));
}

/** The selection score of one item now, or null when the score is not usable. */
function itemActivation(character: CognitionSource & { id: string }, item: ResearchActiveContextItem, now: Date): number | null {
    const activation = persistenceFromTrace(item.trace, item.layer, now.getTime(), item.recentAlreadyConsolidated === true, resolveResearchThreshold(character));
    if (!Number.isFinite(activation) || activation < 0) return null;
    return activation;
}

export function rankResearchActiveTopics(
    character: CognitionSource & { id: string },
    snapshot: ResearchActiveContextSnapshot | null | undefined,
    now = new Date(),
): ResearchActiveTopic[] {
    if (!rankableSnapshot(character, snapshot, now)) return [];
    const byKey = new Map<string, Omit<ResearchActiveTopic, "rank">>();
    for (const item of snapshot.items.slice(0, 64)) {
        if (!rankableItem(item) || !usableTrace(item.trace, item.layer)) continue;
        const activation = itemActivation(character, item, now);
        if (activation === null) continue;
        const prior = byKey.get(item.key);
        if (!prior || activation > prior.activation) byKey.set(item.key, { key: item.key,
            text: researchTopicText(item.text), activation });
    }
    return [...byKey.values()].sort((a, b) => b.activation - a.activation || a.key.localeCompare(b.key))
        .map((item, index) => ({ ...item, rank: index + 1 }));
    
}
