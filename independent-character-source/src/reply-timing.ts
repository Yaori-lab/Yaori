import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

/**
 * How long one wake of a Character took, step by step: from the message that woke it (or from when the wake was queued)
 * to the end of what it did. Each step is measured where it runs (timedStep); the calls of AI models made inside the wake
 * are added by llm-call-telemetry.ts. It only watches: a step's result and errors pass through unchanged.
 */
export type ReplyTimingStep = {
    name: string;
    /** ms from the start of the timing (the woken message, or the queued wake when there is none). */
    startMs: number;
    durationMs: number;
    failed?: true;
};

export type ReplyTimingCall = {
    purpose: string;
    modelId: string;
    startMs: number;
    durationMs: number;
    status: string;
    inputTokens: number | null;
    outputTokens: number | null;
    /** T73: of inputTokens, the tokens the server did not read again (llama-server's prompt cache); null: not told. */
    reusedInputTokens: number | null;
};

export type ReplyTiming = {
    timingId: string;
    characterId: string;
    /** The chat that woke it; spokeIn is where it spoke (Speech Intent may choose another chat). */
    chatId: string;
    spokeIn: string | null;
    messageId: string | null;
    /** ISO time the timing starts at: the woken message's time, or when the wake was queued. */
    startedAt: string;
    finishedAt: string;
    totalMs: number;
    steps: ReplyTimingStep[];
    calls: ReplyTimingCall[];
};

type ReplyTimingRun = {
    timing: ReplyTiming;
    originMs: number;
    openCalls: Map<string, { purpose: string; modelId: string; startMs: number }>;
    /** Set when the wake ends: work it started but did not wait for is not added to it afterwards. */
    ended: boolean;
    /** T124: what woke it (wakeKind), named in the wait of a wake that waited behind it. */
    what: string;
    /** Its first step is the wait for its turn. */
    waited: boolean;
    /** T126: it let the turn go once its reply was written (a later wake waited behind it until then, not until it ended). */
    letGo: boolean;
};

const WAIT_FOR_TURN = "Waiting for its turn";
/** T124: per Character, the wake that ran last on its lane: a later wake that waited for its turn waited behind it. */
const lastWakes = new Map<string, { what: string; chatId: string; endedMs: number }>();

/** What woke a Character: someone's message, or a wake of its own (a late recall, an action's end, its own continuation). */
function wakeKind(wake: { message?: unknown; reason?: string | null }): string {
    if (wake.message) return "a reply to a message";
    if (wake.reason === "late-recall") return "a late recall";
    if (wake.reason === "action-complete") return "an action's completion";
    return "a wake of its own";
}

/** The wait for its turn, naming the wake it waited behind when that one still ran after the message came. */
function waitStepName(characterId: string, originMs: number): string {
    const last = lastWakes.get(characterId);
    return last && last.endedMs > originMs ? `${WAIT_FOR_TURN} (behind ${last.what} in ${last.chatId})` : WAIT_FOR_TURN;
}

const current = new AsyncLocalStorage<ReplyTimingRun>();
/** The wake each unfinished call of an AI model belongs to, until the call or the wake ends. */
const callOwners = new Map<string, ReplyTimingRun>();
const listeners = new Set<(timing: ReplyTiming) => void>();

export function subscribeReplyTiming(listener: (timing: ReplyTiming) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** The message that woke the Character: the chat's last one when someone else said it (none when it is its own). */
export function wokenBy<M extends { speakerId: string }>(history: readonly M[], characterId: string): M | null {
    const last = history.at(-1);
    return last && last.speakerId !== characterId ? last : null;
}

/** The woken message's time when it is someone else's last word that is valid, else the time the wake was queued. */
function originOf(wake: { queuedAtMs: number; message?: { timestamp?: string } | null }): number {
    const messageMs = wake.message?.timestamp ? Date.parse(wake.message.timestamp) : NaN;
    return Number.isFinite(messageMs) && messageMs <= wake.queuedAtMs ? messageMs : wake.queuedAtMs;
}

/**
 * Runs one wake of a Character with its timing. The time between the woken message and the start is the first step
 * ("Waiting for its turn"); the timing is given to the listeners once the wake ends, when it measured a step.
 */
export async function timeWake<T>(wake: { characterId: string; chatId: string; queuedAtMs: number; message?: { id?: string; timestamp?: string; speakerId?: string } | null;
    reason?: string | null }, run: () => Promise<T>): Promise<T> {
    const originMs = originOf(wake);
    const started = Date.now();
    const timing: ReplyTiming = {
        timingId: randomUUID(), characterId: wake.characterId, chatId: wake.chatId, spokeIn: null,
        messageId: wake.message?.id ?? null, startedAt: new Date(originMs).toISOString(), finishedAt: "", totalMs: 0,
        steps: started > originMs ? [{ name: waitStepName(wake.characterId, originMs), startMs: 0, durationMs: started - originMs }] : [], calls: [],
    };
    const state: ReplyTimingRun = { timing, originMs, openCalls: new Map(), ended: false, what: wakeKind(wake), waited: started > originMs, letGo: false };
    try {
        return await current.run(state, run);
    } finally {
        finish(state);
    }
}

/** The timing of the current wake while the wake runs (none after it ended, though its async context goes on). */
function running(): ReplyTimingRun | undefined {
    const state = current.getStore();
    return state && !state.ended ? state : undefined;
}

function finish(state: ReplyTimingRun): void {
    state.ended = true;
    for (const callId of state.openCalls.keys()) callOwners.delete(callId);
    state.openCalls.clear();
    const { timing } = state;
    const ended = Date.now();
    if (!state.letGo) lastWakes.set(timing.characterId, { what: state.what, chatId: timing.spokeIn ?? timing.chatId, endedMs: ended });
    const measured = timing.steps.length > (state.waited ? 1 : 0) || timing.calls.length > 0;
    if (!measured) return;
    timing.finishedAt = new Date(ended).toISOString();
    timing.totalMs = ended - state.originMs;
    for (const listener of listeners) {
        try { listener(timing); } catch { /* Observers never change the wake. */ }
    }
}

/** T126: the current wake let the Character's turn go (its reply written): a later wake's wait for its turn ended here. */
export function noteTurnLetGo(): void {
    const state = running();
    if (!state || state.letGo) return;
    state.letGo = true;
    lastWakes.set(state.timing.characterId, { what: state.what, chatId: state.timing.spokeIn ?? state.timing.chatId, endedMs: Date.now() });
}

/** Measures one step of the current wake (as it is when no wake is timed). */
export async function timedStep<T>(name: string, step: () => Promise<T>): Promise<T> {
    const state = running();
    if (!state) return step();
    const started = Date.now();
    let failed = false;
    try {
        return await step();
    } catch (error) {
        failed = true;
        throw error;
    } finally {
        if (!state.ended) state.timing.steps.push({ name, startMs: started - state.originMs, durationMs: Date.now() - started, ...(failed ? { failed: true as const } : {}) });
    }
}

/** A wait that began at sinceMs and ends now (a queue's turn), as a step of the current wake when it lasted. */
export function noteWaited(name: string, sinceMs: number): void {
    const state = running();
    const waited = Date.now() - sinceMs;
    if (state && waited > 0) state.timing.steps.push({ name, startMs: sinceMs - state.originMs, durationMs: waited });
}

/** The chat the current wake speaks in (the timing names it). */
export function noteSpokenChat(chatId: string): void {
    const state = running();
    if (state) state.timing.spokeIn = chatId;
}

/** A call of an AI model began inside the current wake: kept until it ends (llm-call-telemetry.ts). */
export function noteCallStarted(callId: string, purpose: string, modelId: string): void {
    const state = running();
    if (!state) return;
    state.openCalls.set(callId, { purpose, modelId, startMs: Date.now() - state.originMs });
    callOwners.set(callId, state);
}


/** The call ended (it may end outside the wake's async context, so it is found by its ID; none once the wake ended). */
export function noteCallFinished(callId: string, result: { durationMs: number; status: string; inputTokens: number | null; outputTokens: number | null; reusedInputTokens: number | null }): void {
    const state = callOwners.get(callId);
    if (!state) return;
    callOwners.delete(callId);
    const open = state.openCalls.get(callId);
    if (!open || state.ended) return;
    state.openCalls.delete(callId);
    state.timing.calls.push({ ...open, durationMs: Math.round(result.durationMs), status: result.status, inputTokens: result.inputTokens, outputTokens: result.outputTokens, reusedInputTokens: result.reusedInputTokens });
}

/** One line for the console: the total and the longest steps and calls. */
export function replyTimingSummary(timing: ReplyTiming): string {
    const seconds = (ms: number): string => (ms / 1000).toFixed(1);
    const parts = [
        ...timing.steps.map((step) => ({ label: step.name, ms: step.durationMs })),
        ...timing.calls.map((call) => ({ label: `${call.purpose} (${call.modelId})`, ms: call.durationMs })),
    ].sort((a, b) => b.ms - a.ms).slice(0, 5).map((part) => `${part.label} ${seconds(part.ms)} s`);
    return `[ReplyTiming] ${timing.characterId} -> ${timing.spokeIn ?? timing.chatId}: total ${seconds(timing.totalMs)} s (${parts.join(", ")})`;
}
