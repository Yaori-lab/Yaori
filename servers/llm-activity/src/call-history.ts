/**
 * T288 (the 2010s and 2020s tastes draw the meters as graphs over time; T303: the 2030s Tell Tale reads "recent" too): the tokens
 * of the calls, per time step, as the screen's graphs draw them. Two spans: "recent", the last 60 seconds in steps of 1 second (the graphs of Most recent), and
 * "minutes", the last 60 minutes in steps of 1 minute (the graphs of Tokens today). Each series is one Character's, one axis's
 * (and its Main or Aux half), one model's, its input and output apart.
 *
 * Made from the calls this server was told of (llm-call-telemetry.ts applyEvent) and, after a start, from the call log's calls of
 * the last hour (seedCallHistory: their tokens at their end, as the log has no start). Kept in memory only.
 *
 * The span of 60 seconds also shows a call while it runs: the Character tells, beside its start and end, the estimate of its input
 * at the start and of its output while it streams (external-telemetry.ts ingestCallProgress). Those estimates are for this graph
 * only: nothing else of this server reads them (the call log, today's totals and the usage CSV have the tokens the model reported,
 * as before). The estimates are drawn only while the call runs. At the end, the reported tokens take their place: the input's at
 * the start, and the output's spread over the seconds it streamed (the estimates scaled to it, in whole tokens that sum to it), the
 * rest at the end; a call that did not stream has its whole output at its end. A call whose model reported no tokens draws no input and no output once it ended (as
 * the usage CSV leaves its tokens blank): only its wait stays.
 * While a call waits for its first output (a model thinking, a call that does not stream), its seconds are marked as waiting.
 * A call that has not ended is drawn only while the screen shows it running (the active calls of /api/state: not once its
 * Character's heartbeat stopped, nor once the active calls let it go); one that is not running and started before the hour kept
 * is forgotten, so a call whose end never comes (its Character was stopped during it) does not draw its wait for ever.
 */

/** An axis as the screen has it (llm-monitor-server.ts LLM_MONITOR_AXES): its purposes, and those of its Aux half. */
export type HistoryAxis = { id: string; purposes: readonly string[]; auxPurposes?: readonly string[] };
export type HistoryRole = "main" | "aux" | null;
export type HistorySeries = { characterId: string; axisId: string; role: HistoryRole; modelId: string; input: number[]; output: number[]; wait?: number[] };
export type HistorySpan = { stepMs: number; points: number; endAt: number; series: HistorySeries[] };
export type CallHistorySnapshot = { recent: HistorySpan; minutes: HistorySpan };

type LiveCall = {
    characterId: string;
    purpose: string;
    modelId: string;
    startedAt: number;
    inputEstimate: number | null;
    outputEstimates: Array<{ at: number; tokens: number }>;
    completedAt: number | null;
    inputTokens: number | null;
    outputTokens: number | null;
};
type SeededCall = { characterId: string; purpose: string; modelId: string; at: number; inputTokens: number; outputTokens: number };

export const RECENT_STEP_MS = 1_000;
export const MINUTE_STEP_MS = 60_000;
export const HISTORY_POINTS = 60;
/** How long the calls are kept: the graph's hour and a minute (call-breath.ts forgets a breath by the same time; R13). */
export const HISTORY_KEEP_MS = HISTORY_POINTS * MINUTE_STEP_MS + MINUTE_STEP_MS;
/** As the monitor's own bounds (llm-call-telemetry.ts): the calls of an hour of a busy screen, the oldest first to go. */
const MAX_CALLS = 20_000;
/** The estimates of one running call's output (one a second while it streams: an hour's). */
const MAX_ESTIMATES = 3_600;

const calls = new Map<string, LiveCall>();
let seeded: SeededCall[] = [];

const tokensOrNull = (value: number | null | undefined): number | null => (Number.isFinite(value) ? Math.max(0, Math.trunc(value!)) : null);

/** The calls past the hour kept (the oldest first past MAX_CALLS); with `running`, also those not ended and not running that started before it. */
function forgetOld(now: number, running?: ReadonlySet<string>): void {
    for (const [callId, call] of calls) {
        const since = call.completedAt ?? (running && !running.has(callId) ? call.startedAt : null); // null: running, kept
        if (calls.size <= MAX_CALLS && (since === null || now - since <= HISTORY_KEEP_MS)) continue;
        calls.delete(callId);
    }
    if (seeded.length && now - seeded[0]!.at > HISTORY_KEEP_MS) seeded = seeded.filter((call) => now - call.at <= HISTORY_KEEP_MS);
}

/** A call started (a Character's, or this computer's own). A call without a Character is not on the screen's rows. */
export function noteHistoryStart(callId: string, record: { characterId: string | null; purpose: string; modelId: string; startedAt: number }): void {
    if (!record.characterId || calls.has(callId)) return;
    calls.set(callId, { characterId: record.characterId, purpose: record.purpose, modelId: record.modelId, startedAt: record.startedAt,
        inputEstimate: null, outputEstimates: [], completedAt: null, inputTokens: null, outputTokens: null });
    forgetOld(record.startedAt);
}

/** A call ended: the tokens its model reported (null: none reported). */
export function noteHistoryEnd(callId: string, end: { completedAt: number; inputTokens: number | null; outputTokens: number | null }): void {
    const call = calls.get(callId);
    if (!call || call.completedAt !== null) return;
    call.completedAt = end.completedAt;
    call.inputTokens = tokensOrNull(end.inputTokens);
    call.outputTokens = tokensOrNull(end.outputTokens);
}

/** The Character's estimate of a running call: its input (at the start) or the output received since the last one. */
export function noteHistoryProgress(callId: string, progress: { kind: "input" | "output"; tokens: number; at: number }): boolean {
    const call = calls.get(callId);
    if (!call || call.completedAt !== null) return false;
    const tokens = Math.max(0, Math.trunc(progress.tokens));
    if (progress.kind === "input") call.inputEstimate = tokens;
    else if (call.outputEstimates.length < MAX_ESTIMATES) call.outputEstimates.push({ at: Math.max(call.startedAt, progress.at), tokens });
    return true;
}

/** After a start: the call log's calls of the last hour, their tokens at their end (the log keeps no start). */
export function seedCallHistory(rows: Iterable<{ characterId: string; purpose: string; model?: string; completedAt: number; inputTokens: number | null; outputTokens: number | null }>, now = Date.now()): void {
    for (const row of rows) {
        if (now - row.completedAt > HISTORY_KEEP_MS || row.completedAt > now) continue;
        seeded.push({ characterId: row.characterId, purpose: row.purpose, modelId: row.model ?? "", at: row.completedAt, inputTokens: tokensOrNull(row.inputTokens) ?? 0, outputTokens: tokensOrNull(row.outputTokens) ?? 0 });
    }
    seeded.sort((a, b) => a.at - b.at);
}

/** Tests only. */
export function resetCallHistory(): void { calls.clear(); seeded = []; }

/** The axis and half a purpose is drawn in; null for a purpose on no axis (the CSV's Other). */
function placeOf(axes: readonly HistoryAxis[], purpose: string): { axisId: string; role: HistoryRole } | null {
    const axis = axes.find((item) => item.purposes.includes(purpose));
    if (!axis) return null;
    return { axisId: axis.id, role: axis.auxPurposes?.length ? (axis.auxPurposes.includes(purpose) ? "aux" : "main") : null };
}

/** One span being made: its steps, and its series by key. */
class SpanMaker {
    readonly endAt: number;
    private readonly startAt: number;
    private readonly stepMs: number;
    private readonly withWait: boolean;
    private readonly series = new Map<string, HistorySeries>();
    constructor(stepMs: number, now: number, withWait: boolean) {
        this.stepMs = stepMs;
        this.withWait = withWait;
        this.endAt = (Math.floor(now / stepMs) + 1) * stepMs;
        this.startAt = this.endAt - HISTORY_POINTS * stepMs;
    }
    index(at: number): number {
        const index = Math.floor((at - this.startAt) / this.stepMs);
        return index >= 0 && index < HISTORY_POINTS ? index : -1;
    }
    private of(characterId: string, place: { axisId: string; role: HistoryRole }, modelId: string): HistorySeries {
        const key = [characterId, place.axisId, place.role ?? "", modelId].join("\u0000");
        let series = this.series.get(key);
        if (!series) {
            const zeros = () => new Array<number>(HISTORY_POINTS).fill(0);
            series = { characterId, axisId: place.axisId, role: place.role, modelId, input: zeros(), output: zeros(), ...(this.withWait ? { wait: zeros() } : {}) };
            this.series.set(key, series);
        }
        return series;
    }
    add(call: { characterId: string; modelId: string }, place: { axisId: string; role: HistoryRole }, part: "input" | "output", at: number, tokens: number): void {
        const index = this.index(at);
        if (index < 0 || !(tokens > 0)) return;
        this.of(call.characterId, place, call.modelId)[part][index] += tokens;
    }
    /** The steps after the one of `from` and before the one of `to` (through it when `through`) marked as waiting. */
    waiting(call: { characterId: string; modelId: string }, place: { axisId: string; role: HistoryRole }, from: number, to: number, through: boolean): void {
        const first = Math.max(0, Math.floor((from - this.startAt) / this.stepMs) + 1);
        const last = Math.min(HISTORY_POINTS - 1, Math.floor((to - this.startAt) / this.stepMs) - (through ? 0 : 1));
        if (last < first) return;
        const wait = this.of(call.characterId, place, call.modelId).wait!;
        for (let index = first; index <= last; index++) wait[index] = 1;
    }
    span(): HistorySpan {
        const series = [...this.series.values()] // whole tokens already (outputSteps)
            .filter((item) => item.input.some((v) => v > 0) || item.output.some((v) => v > 0) || item.wait?.some((v) => v > 0))
            .sort((a, b) => a.characterId.localeCompare(b.characterId) || a.axisId.localeCompare(b.axisId) || String(a.role).localeCompare(String(b.role)) || a.modelId.localeCompare(b.modelId));
        return { stepMs: this.stepMs, points: HISTORY_POINTS, endAt: this.endAt, series };
    }
}

/** `total` whole tokens over the estimates, in proportion to them (largest remainder: each its whole part, then one more to those
 * with the largest fractions, the earlier first on a tie), so that they sum to `total` exactly. `estimated` is their sum (> total). */
function wholeShares(estimates: ReadonlyArray<{ at: number; tokens: number }>, estimated: number, total: number): Array<{ at: number; tokens: number }> {
    const shares = estimates.map((item, order) => {
        const exact = item.tokens * total;
        return { at: item.at, tokens: Math.floor(exact / estimated), fraction: exact % estimated, order };
    });
    let left = total - shares.reduce((sum, item) => sum + item.tokens, 0);
    for (const item of [...shares].sort((a, b) => b.fraction - a.fraction || a.order - b.order)) {
        if (left <= 0) break;
        item.tokens += 1;
        left -= 1;
    }
    return shares.map(({ at, tokens }) => ({ at, tokens }));
}

/** A call's output over its seconds, in whole tokens: while it runs, the estimates as they came; once it ended, the reported output
 * (none: nothing) spread as the estimates came (scaled down to it when they were more), the rest at the end. The one place that
 * spreads it: the steps sum to the reported output exactly (A64-01), so a call inside the 60 seconds draws the tokens reported. */
function outputSteps(call: LiveCall): Array<{ at: number; tokens: number }> {
    if (call.completedAt === null) return call.outputEstimates;
    if (call.outputTokens === null) return [];
    const estimated = call.outputEstimates.reduce((sum, item) => sum + item.tokens, 0);
    if (estimated > call.outputTokens) return wholeShares(call.outputEstimates, estimated, call.outputTokens);
    const rest = call.outputTokens - estimated;
    return rest > 0 ? [...call.outputEstimates, { at: call.completedAt, tokens: rest }] : call.outputEstimates;
}

/** The span of the last 60 seconds: the reported tokens of the calls that ended, the estimates of those that run, their waits. */
function addRecent(maker: SpanMaker, call: LiveCall, place: { axisId: string; role: HistoryRole }, now: number): void {
    const input = call.completedAt === null ? call.inputEstimate : call.inputTokens;
    maker.add(call, place, "input", call.startedAt, input ?? 0);
    for (const item of outputSteps(call)) maker.add(call, place, "output", item.at, item.tokens);
    // waiting: from the start until the first output came (a running call that has none yet: until now)
    const firstOutput = call.outputEstimates[0]?.at ?? call.completedAt;
    maker.waiting(call, place, call.startedAt, firstOutput ?? now, firstOutput === null);
}

/** The span of the last 60 minutes: the reported tokens only (a call counts once it ended), the input at its start, the output at its end. */
function addMinutes(maker: SpanMaker, call: LiveCall, place: { axisId: string; role: HistoryRole }): void {
    if (call.completedAt === null) return;
    maker.add(call, place, "input", call.startedAt, call.inputTokens ?? 0);
    maker.add(call, place, "output", call.completedAt, call.outputTokens ?? 0);
}

/** The two spans as the screen draws them (/api/state's history); `running`: the IDs of the calls the screen shows running. */
export function callHistorySnapshot(axes: readonly HistoryAxis[], running: ReadonlySet<string>, now = Date.now()): CallHistorySnapshot {
    forgetOld(now, running);
    const recent = new SpanMaker(RECENT_STEP_MS, now, true), minutes = new SpanMaker(MINUTE_STEP_MS, now, false);
    for (const [callId, call] of calls) {
        const place = placeOf(axes, call.purpose);
        if (!place || (call.completedAt === null && !running.has(callId))) continue;
        if (call.completedAt === null || now - call.completedAt <= (HISTORY_POINTS + 1) * RECENT_STEP_MS) addRecent(recent, call, place, now);
        addMinutes(minutes, call, place);
    }
    for (const call of seeded) {
        const place = placeOf(axes, call.purpose);
        if (!place) continue;
        minutes.add(call, place, "input", call.at, call.inputTokens);
        minutes.add(call, place, "output", call.at, call.outputTokens);
    }
    return { recent: recent.span(), minutes: minutes.span() };
}
