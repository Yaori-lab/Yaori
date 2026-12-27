import { sleepState } from "./sleep-clock.ts"; // T300
import { researchOutcomeSummary, researchLogText } from "./autonomous-research-diagnostics.ts";
import { resolveResearchIntervalMs, resolveResearchOperatingSettings, resolveResearchThreshold } from "./cognition.ts";
import { researchProfileKey, selectResearchActiveTopics, type ResearchActiveContextSnapshot } from "./research-active-context.ts";
import { researchWindowOpen, type ScheduledResearchControl } from "./research-operating-window.ts";
import { SCHEDULED_RESEARCH_MODEL_CADENCE_MS } from "./semantic-knowledge-research-budget.ts";
import type { SemanticKnowledgeCharacter } from "./semantic-knowledge-db.ts";
import type { SemanticHttpRequest, SemanticHttpResponse } from "./semantic-knowledge-http.ts";

export const AUTONOMOUS_RESEARCH_POLL_MS = 60_000;
export const AUTONOMOUS_RESEARCH_GATE_CHECK_MS = 1_000;
type SchedulerOptions = {
    characters(): readonly SemanticKnowledgeCharacter[];
    snapshot(characterId: string): ResearchActiveContextSnapshot | null;
    definition(characterId: string): { semanticInterpretationContext: string; interestProfileContext?: string } | null;
    timeZone(): string;
    available(): boolean;
    isConversing(characterId: string): boolean;
    /** v0.8.13.43: `signal` is aborted when the scheduler stops (shutdown): the research does not wait for a thinking model. */
    execute(request: SemanticHttpRequest, control: ScheduledResearchControl, signal?: AbortSignal): Promise<SemanticHttpResponse>;
    onKnowledgeGained?(input: { characterId: string; claims: Array<{ claimId: string; claimText: string; status: string }> }): Promise<void> | void;
    /** v0.8.13.53: the Character's own research was stopped by the runaway guard (it says so in its own words). */
    onResearchStopped?(input: { characterId: string; question: string | null; reason: string; detail: string }): Promise<void> | void;
    /** v0.8.19.229 (stage 2 of the redesign): the Character answered a question and felt something about it. */
    onResearchFound?(input: { characterId: string; question: string; summary: string; feeling: string }): Promise<void> | void;
    now?(): Date;
    pollMs?: number;
};
type Running = { characterId: string; configurationKey: string; control: ScheduledResearchControl; promise: Promise<void>; abort: AbortController };

/** One admitted background job at a time, rotating characters; no backlog and no catch-up after downtime. */
export class AutonomousResearchScheduler {
    private readonly options: SchedulerOptions;
    private readonly clock: () => Date;
    private readonly pollMs: number;
    private timer: ReturnType<typeof setInterval> | null = null;
    private running: Running | null = null;
    private started = false;
    private stopped = false;
    private nextPollAt = 0;
    private lastCharacterId: string | null = null;
    private readonly continuationCharacters = new Set<string>();
    /** v0.8.11.4: the last model call is kept so the Character's current interval applies at once when it changes. */
    private readonly lastModelCallAt = new Map<string, number>();
    private readonly nextModelCallAt = new Map<string, number>();
    /** v0.8.13.43: when the Character has no current interest, the next time its learned knowledge is offered to it. */
    private readonly knowledgeOfferAt = new Map<string, number>();
    constructor(options: SchedulerOptions) {
        this.options = options; this.clock = options.now ?? (() => new Date());
        this.pollMs = Math.max(1, options.pollMs ?? AUTONOMOUS_RESEARCH_POLL_MS);
    }
    private key(character: SemanticKnowledgeCharacter): string {
        return JSON.stringify([researchProfileKey(character), resolveResearchOperatingSettings(character),
            resolveResearchThreshold(character), character.webSearch, this.options.timeZone()]);
    }
    /** Next allowed model call: last call + the Character's current interval, or a reported instant when no last call is known. */
    private nextAllowedAt(character: SemanticKnowledgeCharacter): number | undefined {
        const last = this.lastModelCallAt.get(character.id);
        return last !== undefined ? last + resolveResearchIntervalMs(character) : this.nextModelCallAt.get(character.id);
    }
    private eligible(character: SemanticKnowledgeCharacter, now: Date): boolean {
        return researchWindowOpen(character, now, this.options.timeZone())
            && (character.webSearch ?? true)
            && !this.options.isConversing(character.id)
            && !sleepState(character.id, now).asleep; // T300: asleep, it does not research
    }
    start(): void {
        if (this.started || this.stopped) return;
        this.started = true; this.nextPollAt = this.clock().getTime() + this.pollMs;
        this.timer = setInterval(() => {
            try { this.recheck(); void this.tick().catch((error) => console.error(`[AutonomousResearch] scheduler failed: ${String(error)}`)); }
            catch (error) { console.error(`[AutonomousResearch] scheduler gate failed: ${String(error)}`); }
        }, AUTONOMOUS_RESEARCH_GATE_CHECK_MS);
        this.timer.unref();
    }
    /** Called synchronously on conversation admission and configuration changes, also by the clock monitor. */
    recheck(): void {
        if (!this.running) return;
        const character = this.options.characters().find((entry) => entry.id === this.running!.characterId);
        if (this.stopped || !this.options.available() || !character || !this.eligible(character, this.clock())
            || this.key(character) !== this.running.configurationKey) {
            Atomics.store(new Int32Array(this.running.control.stopFlag), 0, 1);
        }
    }
    /** v0.8.19.229 (from the run's callback, rule B): a research time paused is continued next time. */
    private rememberContinuation(characterId: string, body: RunBody | null): void {
        const paused = body?.stopReason === "scheduled-research-paused"
            || body?.topicResults?.some((topic) => topic?.stopReason === "scheduled-research-paused") === true;
        if (paused) this.continuationCharacters.add(characterId);
        else this.continuationCharacters.delete(characterId);
    }
    /** v0.8.19.229 (from the run's callback, rule B): its last model call, else when the next may be made. */
    private rememberCalls(characterId: string, body: RunBody | null): void {
        const lastAt = typeof body?.lastModelCallAt === "string" ? Date.parse(body.lastModelCallAt) : Number.NaN;
        const nextAt = typeof body?.nextModelCallAt === "string" ? Date.parse(body.nextModelCallAt) : Number.NaN;
        const callsUsed = Number(body?.logicalCallsUsed ?? 0);
        this.lastModelCallAt.delete(characterId); this.nextModelCallAt.delete(characterId);
        if (Number.isFinite(lastAt)) this.lastModelCallAt.set(characterId, lastAt);
        else if (Number.isFinite(nextAt)) this.nextModelCallAt.set(characterId, nextAt);
        else if (callsUsed > 0) this.lastModelCallAt.set(characterId, this.clock().getTime());
    }
    /** v0.8.19.229 (from the run's callback, rule B): research stopped going round in circles, passed to the Character to mention. */
    private async passStop(characterId: string, body: RunBody | null): Promise<void> {
        const runaway = body?.researchLoop?.runaway;
        if (!runaway || typeof runaway.detail !== "string") return;
        try { await this.options.onResearchStopped?.({ characterId, reason: String(runaway.reason ?? ""), detail: runaway.detail,
            question: typeof runaway.question === "string" ? runaway.question : null }); }
        catch (error) { console.error(`[ResearchLoop] ${characterId}: the stopped research could not be passed to the Character: ${String(error)}`); }
    }
    /** v0.8.19.229 (stage 2 of the redesign): a question answered, with how the Character felt, passed on to tell if it wants to. */
    private async passFound(characterId: string, body: RunBody | null): Promise<void> {
        const found = body?.researchLoop?.found;
        if (!found || typeof found.question !== "string" || typeof found.summary !== "string" || typeof found.feeling !== "string") return;
        try { await this.options.onResearchFound?.({ characterId, question: found.question, summary: found.summary, feeling: found.feeling }); }
        catch (error) { console.error(`[ResearchLoop] ${characterId}: the find could not be passed to the Character: ${String(error)}`); }
    }
    /** v0.8.19.229 (from the run's callback, rule B): the knowledge gained, each once, waking Speech Intent. */
    private async passKnowledge(characterId: string, body: RunBody | null): Promise<void> {
        const claims = gainedClaims(body);
        if (!claims.length) return;
        console.log(`[ActionCompleted] ${characterId}: autonomous-research newKnowledge=${claims.length}`);
        try { await this.options.onKnowledgeGained?.({ characterId, claims }); }
        catch (error) { console.error(`[ActionCompleted] ${characterId}: Speech Intent wake failed: ${String(error)}`); }
    }

    async tick(): Promise<void> {
        this.recheck();
        if (!this.started || this.stopped || this.running || !this.options.available()) return;
        const now = this.clock();
        if (now.getTime() < this.nextPollAt) return;
        this.nextPollAt = now.getTime() + this.pollMs;
        const characters = [...this.options.characters()];
        if (!characters.length) return;
        const chosen = this.nextToResearch(characters, now);
        if (!chosen) return;
        await this.research(chosen.character, chosen.snapshot, chosen.definition);
    }

    /** v0.8.19.229 (from tick, complexity rule B): the next Character in turn that may research now, with its interests and definition. */
    private nextToResearch(characters: readonly SemanticKnowledgeCharacter[], now: Date): { character: SemanticKnowledgeCharacter; snapshot: ResearchActiveContextSnapshot | null; definition: ResearchDefinition } | null {
        const last = this.lastCharacterId === null ? -1 : characters.findIndex((c) => c.id === this.lastCharacterId);
        for (let offset = 1; offset <= characters.length; offset++) {
            const character = characters[(last + offset) % characters.length]!;
            if (!this.eligible(character, now)) continue;
            const nextModelCallAt = this.nextAllowedAt(character);
            if (nextModelCallAt !== undefined && now.getTime() < nextModelCallAt) continue;
            const snapshot = this.options.snapshot(character.id);
            if (!this.continuationCharacters.has(character.id)
                && !selectResearchActiveTopics(character, snapshot, now).topics.length) {
                // v0.8.13.43: without a current interest the Character is still offered, once per research interval, what it
                // learned but has not compared (it chooses to check one or to rest). Before, nothing was offered then, so
                // a Character without a strong current interest never checked anything.
                const offerAt = this.knowledgeOfferAt.get(character.id) ?? 0;
                if (now.getTime() < offerAt) continue;
                this.knowledgeOfferAt.set(character.id, now.getTime() + resolveResearchIntervalMs(character));
            }
            const definition = this.options.definition(character.id);
            if (!definition) continue;
            return { character, snapshot, definition };
        }
        return null;
    }

    /** v0.8.19.229 (from tick, complexity rule B): the Character's research time, run and its result passed on. */
    private async research(character: SemanticKnowledgeCharacter, snapshot: ResearchActiveContextSnapshot | null, definition: ResearchDefinition): Promise<void> {
        const control: ScheduledResearchControl = { stopFlag: new SharedArrayBuffer(4), timeZone: this.options.timeZone() };
        const request: SemanticHttpRequest = { method: "POST", url: "/api/semantic-knowledge/autonomous-research",
            body: { characterId: character.id }, characters: [character], definitions: { [character.id]: definition },
            researchActiveContexts: { [character.id]: snapshot } };
        const job: Running = { characterId: character.id, configurationKey: this.key(character), control, promise: Promise.resolve(), abort: new AbortController() };
        this.running = job; this.lastCharacterId = character.id;
        // Start in a microtask so the in-progress reservation exists even for synchronous test adapters.
        job.promise = Promise.resolve().then(async () => {
            this.recheck();
            if (Atomics.load(new Int32Array(control.stopFlag), 0)) return;
            const result = await this.options.execute(request, control, job.abort.signal);
            const body = result.body as RunBody | null;
            this.rememberContinuation(character.id, body);
            this.rememberCalls(character.id, body);
            const summary = `[AutonomousResearch] ${character.id}: ${researchOutcomeSummary(result.status, result.body)}`;
            if (result.status >= 400) console.error(summary);
            else console.log(summary);
            await this.passStop(character.id, body);
            await this.passFound(character.id, body); // v0.8.19.229
            await this.passKnowledge(character.id, body);
        }).catch((error) => console.error(`[AutonomousResearch] ${character.id}: failed exception=${researchLogText(error instanceof Error ? error.message : String(error))}`))
            .finally(() => { if (this.running === job) this.running = null; });
        await job.promise;
    }
    status() {
        const runningCharacter = this.running ? this.options.characters().find((entry) => entry.id === this.running!.characterId) : undefined;
        const runningNext = runningCharacter ? this.nextAllowedAt(runningCharacter) : undefined;
        // v0.8.11.4: the cadence is per Character; this is the running Character's interval (the default when idle).
        return { enabled: this.started && !this.stopped, pollIntervalMs: this.pollMs,
            modelCadenceMs: runningCharacter ? resolveResearchIntervalMs(runningCharacter) : SCHEDULED_RESEARCH_MODEL_CADENCE_MS,
            state: this.stopped ? "stopped" : !this.started ? "not-started" : !this.options.available() ? "paused"
                : this.running ? (Atomics.load(new Int32Array(this.running.control.stopFlag), 0) ? "pausing" : "running") : "idle",
            characterId: this.running?.characterId ?? null,
            nextModelCallAt: runningNext !== undefined ? new Date(runningNext).toISOString() : null };
    }
    stop(): void {
        this.stopped = true;
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        if (this.running) {
            Atomics.store(new Int32Array(this.running.control.stopFlag), 0, 1);
            // v0.8.13.43: stopping is a shutdown: a model call still thinking is abandoned (its answer is discarded and the
            // research continues where it stopped at the next start).
            this.running.abort.abort();
        }
    }
    async waitForIdle(): Promise<void> { await this.running?.promise; }
}

/** v0.8.19.229: what the scheduler reads of a research time's result. */
type RunBody = { stopReason?: unknown; logicalCallsUsed?: unknown; nextModelCallAt?: unknown; lastModelCallAt?: unknown;
    newEffectiveClaims?: Array<{ claimId?: unknown; claimText?: unknown; status?: unknown }>;
    topicResults?: Array<{ stopReason?: unknown; newEffectiveClaims?: Array<{ claimId?: unknown; claimText?: unknown; status?: unknown }> }>;
    researchLoop?: { runaway?: { reason?: unknown; detail?: unknown; question?: unknown }; found?: { question?: unknown; summary?: unknown; feeling?: unknown } } };

/** v0.8.19.229 (from the run's callback, rule B): the knowledge gained (from its topics, or the research time), each once. */
function gainedClaims(body: RunBody | null): Array<{ claimId: string; claimText: string; status: string }> {
    const rawClaims = (body?.topicResults?.length ? body.topicResults.flatMap((topic) => topic.newEffectiveClaims ?? [])
        : body?.newEffectiveClaims ?? []);
    return [...new Map(rawClaims.filter((claim) => typeof claim.claimId === "string" && typeof claim.claimText === "string")
        .map((claim) => [String(claim.claimId), { claimId: String(claim.claimId), claimText: String(claim.claimText),
            status: typeof claim.status === "string" ? claim.status : "unverified" }])).values()];
}

/** v0.8.19.229: what a Character's research is interpreted with (its card's contexts). */
type ResearchDefinition = { semanticInterpretationContext: string; interestProfileContext?: string };
