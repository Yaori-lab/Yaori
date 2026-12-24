import { characterIdOf, nonEmptyString, nonNegativeNumber, nullableNonNegativeInteger, pastTimestamp } from "./external-telemetry.ts";

/**
 * T122: the timings of the Characters' wakes (POST /api/reply-timing, from reply-timing.ts of a Character): where each
 * reply spent its time, step by step, and the calls of AI models in it. Shown on the screen ("Reply timing"); each one is
 * also kept in the chat's process log of its Character (data/log/<chat>.jsonl), so this server keeps only the latest
 * ones in memory, as many as the screen lists.
 */
export const REPLY_TIMINGS_SHOWN = 30;

export type ReplyTimingStep = { name: string; startMs: number; durationMs: number; failed?: true };
/** T73: `reusedInputTokens`, of the input, the tokens the server did not read again (llama-server's prompt cache); null: not told. */
export type ReplyTimingCall = { purpose: string; modelId: string; startMs: number; durationMs: number; status: string; inputTokens: number | null; outputTokens: number | null; reusedInputTokens: number | null };
export type ReplyTiming = {
    timingId: string; characterId: string; chatId: string; spokeIn: string | null; messageId: string | null;
    startedAt: string; finishedAt: string; totalMs: number; steps: ReplyTimingStep[]; calls: ReplyTimingCall[];
};

const kept: ReplyTiming[] = [];

function textOrNull(value: unknown, name: string): string | null {
    return value === null ? null : nonEmptyString(value, name);
}
function list(value: unknown, name: string): Record<string, unknown>[] {
    if (!Array.isArray(value) || value.some((item) => !item || typeof item !== "object" || Array.isArray(item))) throw new Error(`${name} must be a list of objects`);
    return value as Record<string, unknown>[];
}
function stepOf(item: Record<string, unknown>): ReplyTimingStep {
    return { name: nonEmptyString(item.name, "steps[].name"), startMs: nonNegativeNumber(item.startMs, "steps[].startMs"), durationMs: nonNegativeNumber(item.durationMs, "steps[].durationMs"),
        ...(item.failed === true ? { failed: true as const } : {}) };
}
function callOf(item: Record<string, unknown>): ReplyTimingCall {
    const call = callFieldsOf(item);
    // audit A553-01: the reused part of the input is never more than the input (nor told without it)
    if (call.reusedInputTokens !== null && (call.inputTokens === null || call.reusedInputTokens > call.inputTokens)) throw new Error("calls[].reusedInputTokens must not be more than calls[].inputTokens");
    return call;
}
function callFieldsOf(item: Record<string, unknown>): ReplyTimingCall {
    return { purpose: nonEmptyString(item.purpose, "calls[].purpose"), modelId: nonEmptyString(item.modelId, "calls[].modelId"), startMs: nonNegativeNumber(item.startMs, "calls[].startMs"),
        durationMs: nonNegativeNumber(item.durationMs, "calls[].durationMs"), status: nonEmptyString(item.status, "calls[].status"),
        inputTokens: nullableNonNegativeInteger(item.inputTokens, "calls[].inputTokens"), outputTokens: nullableNonNegativeInteger(item.outputTokens, "calls[].outputTokens"),
        reusedInputTokens: nullableNonNegativeInteger(item.reusedInputTokens, "calls[].reusedInputTokens") };
}

/** The timing a Character sent, checked field by field with the checks of /api/telemetry (a request that is not one is refused with 400). */
export function replyTimingOf(body: unknown): ReplyTiming {
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("body must be a JSON object");
    const value = body as Record<string, unknown>;
    const startedAt = pastTimestamp(value.startedAt, "startedAt");
    const finishedAt = pastTimestamp(value.finishedAt, "finishedAt");
    return {
        timingId: nonEmptyString(value.timingId, "timingId"), characterId: characterIdOf(value.characterId), chatId: nonEmptyString(value.chatId, "chatId"),
        spokeIn: textOrNull(value.spokeIn, "spokeIn"), messageId: textOrNull(value.messageId, "messageId"),
        startedAt: startedAt.text, finishedAt: finishedAt.text, totalMs: nonNegativeNumber(value.totalMs, "totalMs"),
        steps: list(value.steps, "steps").map(stepOf), calls: list(value.calls, "calls").map(callOf),
    };
}

export function ingestReplyTiming(body: unknown): ReplyTiming {
    const timing = replyTimingOf(body);
    kept.push(timing);
    if (kept.length > REPLY_TIMINGS_SHOWN) kept.splice(0, kept.length - REPLY_TIMINGS_SHOWN);
    return timing;
}

/** The latest first. */
export function replyTimingsSnapshot(): ReplyTiming[] {
    return kept.map((timing) => structuredClone(timing)).reverse();
}
