/**
 * T288 (AI Model Activity draws a running call: its input at the start, its output while it streams): what one call of an AI model
 * tells of itself while it runs, as estimates (token-calibration.ts estimatedRealTokens: the size estimate of the prompt and of the
 * text received, through the model's ratio; no other way of counting). The input once, at the start; the output received only while
 * text streams: from the second piece of text on (a model that does not stream gives its whole text in one piece at its end, and
 * tells no estimate just before the reported tokens; a model that thinks tells nothing until text comes). T290: the first of them at
 * the second piece, at once and at the time of the first (when the output began, as the 2030s draws it), then at most one a second.
 * For the graph of the last minute only (llm-call-telemetry.ts tellLlmCallProgress): the call's end carries the tokens the model
 * reported, as before. Nothing here throws or waits: the call's text and result never depend on it (what could not be told is an
 * error in the log).
 */
import { llmCallProgressHeard, tellLlmCallProgress, type LlmCallProgress } from "./llm-call-telemetry.ts";
import { estimatedRealTokens } from "./token-calibration.ts";
import { promptShares, type PromptShares, type PromptSource } from "./prompt-sources.ts"; // T290

export const PROGRESS_INTERVAL_MS = 1_000;

/**
 * T290: input(prompt, sources) tells the input by where its parts come from too (prompt-sources.ts: their kinds' shares and Other,
 * adding up to the input's estimate; a call that does not say where its parts come from: all Other; parts that could not be counted:
 * an error in the log, and the input told without its parts); search(results) tells a Web search whose results came in while the
 * call runs (its estimate when the results are Yaori's own, a local model's; else only that it searched).
 */
// heard(): whether anything hears the call's progress now (llm-call-telemetry.ts llmCallProgressHeard: what is made only to be told is
// not made when nothing hears it)
export type CallProgress = { input(prompt: string, sources?: () => readonly PromptSource[]): void; output(text: string): void; search(results?: string): void; heard(): boolean };
const SILENT: CallProgress = { input() {}, output() {}, search() {}, heard: () => false };

/** The progress of the call `callId` (none: its telemetry was not begun) of the model `modelId`. */
export function callProgress(callId: string | null, modelId: string, now: () => number = Date.now): CallProgress {
    if (!callId) return SILENT;
    let lastAt = now(), firstAt = lastAt, received = "", pieces = 0;
    const tell = (progress: () => LlmCallProgress): void => {
        try { tellLlmCallProgress(progress()); } catch (error) { console.error(`[CallProgress] ${modelId}: a progress of the call could not be told: ${String(error)}`); }
    };
    const estimate = (text: string): number => estimatedRealTokens(modelId, text);
    return {
        heard: () => llmCallProgressHeard(callId),
        input(prompt, sources) {
            tell(() => { const total = estimate(prompt); return { callId, kind: "input", estimatedTokens: total, at: now(), ...sharesOf(prompt, total, sources, estimate, now(), modelId) }; });
        },
        search(results) {
            tell(() => ({ callId, kind: "search", estimatedTokens: results ? estimate(results) : null, at: now() }));
        },
        output(text) {
            received += text;
            pieces += 1;
            if (pieces === 1) { firstAt = now(); return; } // one piece is no stream yet
            if (pieces > 2 && now() - lastAt < PROGRESS_INTERVAL_MS) return;
            const told = received, at = pieces === 2 ? firstAt : now();
            lastAt = now();
            received = "";
            tell(() => ({ callId, kind: "output", estimatedTokens: estimate(told), at }));
        },
    };
}

/** The input's shares by where its parts come from: all Other when the call does not say; none when they could not be counted (an error in the log). */
function sharesOf(prompt: string, total: number, sources: (() => readonly PromptSource[]) | undefined, estimate: (text: string) => number, at: number, modelId: string): PromptShares | Record<string, never> {
    if (!sources) return { sources: [], otherTokens: total };
    try { return promptShares(prompt, total, sources(), estimate, at); }
    catch (error) { console.error(`[CallProgress] ${modelId}: the input's parts could not be counted: ${String(error)}`); return {}; }
}

/** The text of a request as its input is estimated: the system prompt and the messages. */
export function promptText(system: string, messages: ReadonlyArray<{ content: string }>): string {
    return [system, ...messages.map((message) => message.content)].join("\n\n");
}
