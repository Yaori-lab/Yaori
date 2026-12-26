import type { StoredResearchInterest } from "./research-interest-state.ts";
import type { CharacterId } from "./types.ts";

export type ActiveContextLayer = "recent" | "long";

export type ActiveContextActivationTrace = {
    activation: number;
    lastActivatedAt: string;
    layer: ActiveContextLayer;
    research?: StoredResearchInterest;
    /** Floor established only for an accepted, sufficiently active topic. Not a stimulus. */
    retentionFloor?: number;
};

export interface ActiveContextActivationStoreLike {
    loadCharacter(characterId: CharacterId): Promise<Map<string, ActiveContextActivationTrace>>;
    updateCharacter(
        characterId: CharacterId,
        updates: ReadonlyMap<string, ActiveContextActivationTrace>,
        now?: Date,
        expected?: ReadonlyMap<string, ActiveContextActivationTrace>,
    ): Promise<void>;
    applyResearchFeedback?(characterId: CharacterId, key: string, expected: ActiveContextActivationTrace,
        replacement: ActiveContextActivationTrace, isCurrent: () => boolean): Promise<boolean>;
}

export function validTrace(value: unknown): value is ActiveContextActivationTrace {
    if (!value || typeof value !== "object") return false;
    const item = value as Partial<ActiveContextActivationTrace>;
    return Number.isFinite(item.activation) && Number(item.activation) >= 0 && Number(item.activation) <= 1 &&
        typeof item.lastActivatedAt === "string" && Number.isFinite(new Date(item.lastActivatedAt).getTime()) &&
        (item.layer === "recent" || item.layer === "long");
}

/**
 * A strength, score or share kept from 0 to 1 (activation, relevance, importance, confidence, centrality, stability…): the one
 * clamp of the Character source (R13); a value that is missing or not a finite number is the fallback (0 unless said).
 */
export function clamp01(value: number | null | undefined, fallback = 0): number {
    if (value == null || !Number.isFinite(value)) return fallback;
    return Math.max(0, Math.min(1, value));
}

export const ACTIVE_CONTEXT_HALF_LIFE_MS = 60 * 60 * 1000;
export const ACTIVE_CONTEXT_NORMAL_DECAY_MS = 3 * ACTIVE_CONTEXT_HALF_LIFE_MS;
export const ACTIVE_CONTEXT_RECENT_FLOOR = 0.125;

export function persistenceFromTrace(
    trace: ActiveContextActivationTrace,
    layer: ActiveContextLayer,
    nowMs: number,
    recentAlreadyConsolidated: boolean,
    researchThreshold?: number,
): number {
    const time = Date.parse(trace.lastActivatedAt);
    const elapsed = Number.isFinite(time) ? Math.max(0, nowMs - time) : Number.POSITIVE_INFINITY;
    if (!Number.isFinite(elapsed)) return 0;
    const decayed = elapsed <= ACTIVE_CONTEXT_NORMAL_DECAY_MS
        ? clamp01(trace.activation) * Math.pow(0.5, elapsed / ACTIVE_CONTEXT_HALF_LIFE_MS)
        : layer === "recent" && !recentAlreadyConsolidated
            ? clamp01(trace.activation) * ACTIVE_CONTEXT_RECENT_FLOOR : 0;
    // Only adopted persistent topics have a floor. Traces that were not adopted keep their
    // original decay. A configuration change cannot raise already weak attention.
    if (!Number.isFinite(trace.retentionFloor)) return decayed;
    const configured = Number.isFinite(researchThreshold) ? clamp01(researchThreshold!) : clamp01(trace.retentionFloor!);
    const priorFloor = Math.min(clamp01(trace.retentionFloor!), clamp01(trace.activation));
    const priorCurrent = Math.max(decayed, priorFloor);
    const floor = priorCurrent >= configured ? configured : Math.min(priorFloor, configured);
    return Math.max(decayed, floor);
}

