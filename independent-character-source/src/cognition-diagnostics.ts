import { resolveCognitionProfile, resolveResearchOperatingSettings, resolveResearchThreshold, type CognitionSource, type EffectiveCognition } from "./cognition.ts";
import { rankResearchActiveTopics, RESEARCH_ACTIVE_CONTEXT_TOP, type ResearchActiveContextSnapshot } from "./research-active-context.ts";
import { researchWindowOpen } from "./research-operating-window.ts";
import { selectCoreAcquiredIdentities } from "./acquired-identity.ts";
import type { AcquiredIdentityRecord } from "./long-term-memory-db.ts";

export type ResearchActivityView = {
    mode: "scheduled" | "requested";
    state: "queued" | "running" | "finishing";
    pauseRequested?: boolean;
};
export type CognitionDiagnosticInput = {
    snapshot: ResearchActiveContextSnapshot | null;
    scheduler: { enabled: boolean; state: string; characterId: string | null; pollIntervalMs: number };
    activity: ResearchActivityView | null;
    conversing: boolean;
    available: boolean;
    timeZone: string;
    now?: Date;
    acquiredIdentities?: readonly AcquiredIdentityRecord[];
};

/** v0.8.23.3 (T54): the display cap of a diagnostic text (an attention topic, an identity statement): 600 characters, then "...". */
function shownText(text: string): string {
    return text.length > 600 ? `${text.slice(0, 600)}...` : text;
}

/** v0.8.23.3 (T54): the attention list: the character's ranked active-context topics, each marked as a research candidate or not. */
function attentionItems(
    character: CognitionSource & { id: string }, snapshot: ResearchActiveContextSnapshot | null, now: Date, threshold: number,
) {
    return rankResearchActiveTopics(character, snapshot, now).map((item) => ({
        rank: item.rank, text: shownText(item.text), activation: item.activation,
        researchCandidate: item.rank <= RESEARCH_ACTIVE_CONTEXT_TOP && item.activation > threshold,
    }));
}

/**
 * v0.8.23.3 (T54): the acquired-identity list: active identities only, core ones first, then by centrality, confidence, stability and recency, at most 64.
 * T335: with it, how many the Character holds that are not active (notCore: the hover says so when the list is empty).
 */
function acquiredIdentityItems(input: CognitionDiagnosticInput) {
    const held = input.acquiredIdentities ?? [];
    const coreIdentityIds = new Set(selectCoreAcquiredIdentities(held).map((identity) => identity.id));
    const items = held
        .filter((identity) => identity.status === "active")
        .sort((a, b) => Number(coreIdentityIds.has(b.id)) - Number(coreIdentityIds.has(a.id))
            || b.centrality - a.centrality || b.confidence - a.confidence || b.stability - a.stability || b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 64)
        .map((identity) => ({
            statement: shownText(identity.statement),
            formationMode: identity.formationMode, confidence: identity.confidence, centrality: identity.centrality,
            stability: identity.stability, evidenceCount: identity.evidenceCount,
            core: coreIdentityIds.has(identity.id),
        }));
    return { items, notCore: held.filter((identity) => identity.status !== "active").length };
}

/**
 * v0.8.23.3 (T54): why research is not dispatched for this character, the first that holds in a fixed order (settings, then
 * the host and the scheduler, the hours, a conversation, the topics, another character's reservation); "awaiting-dispatch" when none holds.
 */
function researchReason(
    character: CognitionSource & { id: string }, input: CognitionDiagnosticInput, now: Date,
    profile: EffectiveCognition, operatingEnabled: boolean, webSearch: boolean, items: readonly { researchCandidate: boolean }[],
) {
    return profile.family === "ai" ? "ai-excluded"
        : !operatingEnabled ? "disabled"
        : !webSearch ? "web-search-off"
        : !input.available ? "unavailable"
        : !input.scheduler.enabled ? "scheduler-stopped"
        : !researchWindowOpen(character, now, input.timeZone) ? "outside-hours"
        : input.conversing ? "conversation-active"
        : profile.activeChunks === 0 ? "active-context-disabled"
        : !items.length ? "no-active-context"
        : !items.some((item) => item.researchCandidate) ? "below-threshold"
        : input.scheduler.characterId && input.scheduler.characterId !== character.id ? "scheduler-busy"
        : "awaiting-dispatch";
}

/** v0.8.23.3 (T54): the research state shown: the activity's own state (or pausing), else the scheduler's reservation, else what the reason means. */
function researchState(input: CognitionDiagnosticInput, activity: ResearchActivityView | null, ownsScheduled: boolean, reason: string) {
    // A scheduler reservation alone may still be queued. Never infer execution from an eligible topic.
    return activity ? (activity.mode === "scheduled" && (activity.pauseRequested || (ownsScheduled && input.scheduler.state === "pausing"))
        ? "pausing" : activity.state)
        : ownsScheduled ? (input.scheduler.state === "pausing" ? "pausing" : "queued")
        : reason === "ai-excluded" ? "ineligible" : reason === "disabled" ? "off" : "idle";
}

/** Observation only. Caller supplies owned completed state; no work is scheduled by a read. */
export function buildCognitionDiagnostic(
    character: CognitionSource & { id: string; name: string }, input: CognitionDiagnosticInput,
) {
    const now = input.now ?? new Date();
    const profile = resolveCognitionProfile(character);
    const operating = resolveResearchOperatingSettings(character);
    const threshold = resolveResearchThreshold(character);
    const snapshot = input.snapshot?.characterId === character.id ? input.snapshot : null;
    const items = attentionItems(character, snapshot, now, threshold);
    const acquiredIdentity = acquiredIdentityItems(input);
    const webSearch = character.webSearch ?? true;
    const reason = researchReason(character, input, now, profile, operating.enabled, webSearch, items);
    const ownsScheduled = input.scheduler.characterId === character.id;
    const activity = input.activity;
    const state = researchState(input, activity, ownsScheduled, reason);
    return {
        characterId: character.id, characterName: character.name, asOf: now.toISOString(),
        acquiredIdentity,
        attention: { enabled: profile.activeChunks > 0, capacity: profile.activeChunks,
            snapshotAt: snapshot?.evaluatedAt ?? null, threshold, items },
        research: { state, mode: activity?.mode ?? (ownsScheduled ? "scheduled" : null),
            executing: !!activity && activity.state !== "queued", reason,
            enabled: operating.enabled, webSearch, allDay: operating.allDay,
            startTime: operating.startTime, endTime: operating.endTime, timeZone: input.timeZone,
            intervalMinutes: operating.intervalMinutes,
            pollIntervalMs: input.scheduler.pollIntervalMs },
    };
}
