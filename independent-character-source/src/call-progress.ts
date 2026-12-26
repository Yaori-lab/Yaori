/**
 * T288 (AI Model Activity draws a running call: its input at the start, its output while it streams): what one call of an AI model
 * tells of itself while it runs, as estimates (token-calibration.ts estimatedRealTokens: the size estimate of the prompt and of the
 * text received, through the model's ratio; no other way of counting). The input once, at the start; the output received, at most
 * one a second and only while text streams: from the second piece of text on (a model that does not stream gives its whole text in
 * one piece at its end, and tells no estimate just before the reported tokens; a model that thinks tells nothing until text comes). For the graph of
 * the last minute only (llm-call-telemetry.ts tellLlmCallProgress): the call's end carries the tokens the model reported, as before.
 * Nothing here throws or waits: the call's text and result never depend on it.
 */
import { tellLlmCallProgress } from "./llm-call-telemetry.ts";
import { estimatedRealTokens } from "./token-calibration.ts";

export const PROGRESS_INTERVAL_MS = 1_000;

export type CallProgress = { input(prompt: string): void; output(text: string): void };
const SILENT: CallProgress = { input() {}, output() {} };

/** The progress of the call `callId` (none: its telemetry was not begun) of the model `modelId`. */
export function callProgress(callId: string | null, modelId: string, now: () => number = Date.now): CallProgress {
    if (!callId) return SILENT;
    let lastAt = now(), received = "", pieces = 0;
    const tell = (kind: "input" | "output", text: string): void => {
        try { tellLlmCallProgress({ callId, kind, estimatedTokens: estimatedRealTokens(modelId, text), at: now() }); } catch { /* best-effort only */ }
    };
    return {
        input(prompt) { tell("input", prompt); },
        output(text) {
            received += text;
            pieces += 1;
            if (pieces < 2 || now() - lastAt < PROGRESS_INTERVAL_MS) return; // one piece is no stream yet
            lastAt = now();
            tell("output", received);
            received = "";
        },
    };
}

/** The text of a request as its input is estimated: the system prompt and the messages. */
export function promptText(system: string, messages: ReadonlyArray<{ content: string }>): string {
    return [system, ...messages.map((message) => message.content)].join("\n\n");
}
