import type { EffectiveCognition } from "./cognition.ts";
import { getModelConfig, type ModelConfig } from "./config.ts";
import { storedSpeakerName, storedMessageContentForModel, isUserMessage, formatPromptTimestampLocal } from "./storage.ts";
import type { StoredMessage } from "./types.ts";
import { promptRecord, recordsBlock, type PromptRecord } from "./prompt-trust.ts";
import { isRestraintRecord } from "./speech-restraint.ts";
import { sinceSleep } from "./sleep-boundary.ts"; // v0.8.22.81 (T32)
import { estimatedBudget, estimateInputTokens } from "./token-calibration.ts";
import { INPUT_MARGIN_TOKENS } from "./models-file.ts";

/** Conservative local estimate, not a provider tokenizer. No filesystem access. */
// v0.8.15.156: the estimate lives in token-calibration.ts (no imports there), so that model-router.ts can use it without
// importing this module (config.ts → model-router.ts would be a cycle).
export { estimateInputTokens };
/** Known catalog models receive documented contextWindowTokens in config; truly unspecified/custom limits use a local 65536-token budgeting ceiling.
 * v0.8.15.156: in estimated tokens; a local LLM that has answered once is counted through its own ratio (token-calibration.ts). */
export function cognitionInputBudget(model: SizedModel): number {
    const routes = modelsSized(model);
    return Math.max(0, Math.min(...routes.map((r) => budgetOfModel(r, model.maxTokens))));
}
/** A model (or route) whose input is sized: v0.8.23.21.3 (T130, R15) the Character's model gives sizedRoute, which has the model chosen to make a refused answer once more. */
type SizedModel = { id: string; maxTokens: number; route?: readonly ModelConfig[]; sizedRoute?: readonly ModelConfig[] };
/** v0.8.23.21.3 (R13: of cognitionInputBudget and inputBudgetLimiter): the models an input is made for. */
function modelsSized(model: SizedModel): readonly (ModelConfig | undefined)[] {
    const route = model.sizedRoute ?? model.route;
    return route?.length ? route : [getModelConfig(model.id)];
}
/** v0.8.22.94 (R13: the one rule, of cognitionInputBudget and inputBudgetLimiter): one model's input budget beside an answer of `maxTokens` at least. */
function budgetOfModel(r: ModelConfig | undefined, maxTokens: number): number {
    const limit = r?.contextWindowTokens ?? 65536;
    const real = Math.floor(Math.min(limit * 0.8, limit - Math.max(maxTokens, r?.maxTokens ?? 0) - INPUT_MARGIN_TOKENS));
    return r?.provider === "local" ? estimatedBudget(r.id, real) : real;
}

/** v0.8.22.86 (R13): the input budget of a route of internal models: the smallest of its models, each with its own answer's room. */
export function routeInputBudget(route: readonly ModelConfig[]): number {
    return route.length ? cognitionInputBudget({ id: route[0]!.id, maxTokens: 0, route }) : 0;
}

/** v0.8.19.63: the model of the route that gives the smallest budget, and what made it (the over-budget log names it). */
export function inputBudgetLimiter(model: SizedModel): { id: string; contextWindowTokens: number; maxTokens: number; budget: number } | null {
    const routes = modelsSized(model);
    let found: { id: string; contextWindowTokens: number; maxTokens: number; budget: number } | null = null;
    for (const r of routes) {
        if (!r) continue;
        const limit = r.contextWindowTokens ?? 65536, maxTokens = Math.max(model.maxTokens, r.maxTokens ?? 0);
        const budget = Math.max(0, budgetOfModel(r, model.maxTokens));
        if (!found || budget < found.budget) found = { id: r.id, contextWindowTokens: limit, maxTokens, budget };
    }
    return found;
}

/**
 * v0.8.22.81 (from buildCognitionConversationContext; R24): the window's messages with the Character's own decisions not to
 * speak taken within it, chronological (a decision comes after the message it was taken on; same instant: the message first).
 */
function liveLines(window: readonly StoredMessage[], ownDecisions: readonly StoredMessage[]): readonly StoredMessage[] {
    const from = Date.parse(window[0]!.timestamp) || 0;
    const decisions = ownDecisions.filter((entry) => isRestraintRecord(entry) && (Date.parse(entry.timestamp) || 0) >= from);
    if (!decisions.length) return window;
    return [...window.map((m, i) => ({ m, t: Date.parse(m.timestamp) || 0, k: 0, i })),
        ...decisions.map((m, i) => ({ m, t: Date.parse(m.timestamp) || 0, k: 1, i }))]
        .sort((a, b) => a.t - b.t || a.k - b.k || a.i - b.i).map((item) => item.m);
}

/** Build the bounded Live Conversation layer from already-loaded current-chat records.
 * Complete Memory / Direct Chat Archive retrieval is a separate cross-chat layer.
 */
export function buildCognitionConversationContext(
    given: readonly StoredMessage[], targetSpeakerId: string, profile: EffectiveCognition,
    fixedInput: string, inputBudget: number,
    /**
     * v0.8.13.61: the Character's own decisions not to speak in this chat (restraint entries,
     * one per decision with its own reason). Those within the live window are shown in their place, as SELF_UNSPOKEN.
     */
    ownDecisions: readonly StoredMessage[] = [],
): LiveConversation {
    const fixedTokens = estimateInputTokens(fixedInput);
    const history = sinceSleep(targetSpeakerId, profile, given); // v0.8.22.81 (T32): after the Character's boundary after sleep
    // v0.8.15.156 (an error on exceeding the budget would end the conversation): never an error. The fixed part is what must be
    // given (the speaking path fits its memory layers to the budget first, prompt-fit.ts); when it alone is over, the
    // newest message is still given, so the conversation goes on (until 155 this was an error and the Character did not speak).
    if (!history.length || profile.liveMessages === 0) {
        return { content: null, earlier: null, newest: null, messageCount: 0, estimatedTokens: fixedTokens, messageIds: [] };
    }
    const lines = liveLines(history.slice(Math.max(0, history.length - profile.liveMessages)), ownDecisions);
    // v0.8.15.36: the trust rules and the SELF_UNSPOKEN rule are said once in each prompt that uses this.
    const header = "# Live Conversation\n- SELF is this character; PARTICIPANT is a separate named person. Read in chronological order.\n";
    // v0.8.15.8: the records and their block are written by prompt-trust.ts (a message cannot pose as another record or end the block).
    let tokens = fixedTokens + estimateInputTokens(header + recordsBlock("live-conversation", [])) + 16;
    const blocks: PromptRecord[] = [];
    const ownAt: boolean[] = []; // T73: which of the blocks are its own decisions not to speak (the newest message is told apart by it)
    let messageCount = 0;
    const messageIds: string[] = []; // v0.8.22.99 (T31): the messages given, as the boundary of what else of them is given (their pictures)
    for (let i = lines.length - 1; i >= 0; i--) {
        const m = lines[i]!;
        const own = isRestraintRecord(m);
        const role = own ? "SELF_UNSPOKEN" : !isUserMessage(m) && m.speakerId === targetSpeakerId ? "SELF" : "PARTICIPANT";
        const block = promptRecord([formatPromptTimestampLocal(m.timestamp), role, storedSpeakerName(m)], own ? m.content : storedMessageContentForModel(m));
        const cost = estimateInputTokens(block) + 2;
        if (tokens + cost > inputBudget) {
            if (blocks.length) break;
            // v0.8.15.156: the newest message is always given, whole (the one the Character answers), even over the budget.
        }
        blocks.push(block); ownAt.push(own); tokens += cost;
        if (!own) { messageCount++; messageIds.push(m.id); }
    }
    const content = `${header}${recordsBlock("live-conversation", blocks.reverse())}`;
    return { content, ...liveConversationParts(header, blocks, ownAt.reverse()), messageCount, estimatedTokens: estimateInputTokens(fixedInput + "\n\n" + content), messageIds };
}

/**
 * T73 (the speaking prompt from its unchanging parts first, so that a local server's cache of the prompt's beginning is used
 * again): the Live Conversation as two parts, the same records as `content`. `earlier`: the records before the newest message,
 * under the same header; the next reply's `earlier` begins with the same text and only adds to its end (as long as the window's
 * first message stays). `newest`: the newest message and the Character's own decisions not to speak taken after it, given last
 * in the speaking prompt (speech-sections.ts). The speaking path reserves NEWEST_PART_ROOM beside its fixed input, so that the two
 * parts fit the budget as `content` does.
 */
export type LiveConversation = { content: string | null; earlier: string | null; newest: string | null; messageCount: number; estimatedTokens: number; messageIds: string[] };
const NEWEST_HEADER = "# Live Conversation: newest\n- The newest records of the Live Conversation, in the same form (SELF is this character; PARTICIPANT is a separate named person). The records before them, if any, are under # Live Conversation.\n";
const NEWEST_KIND = "live-conversation-newest";
/** T73: the text the newest part adds beside the records themselves (its header and its block), for the budget. */
export const NEWEST_PART_ROOM = `${NEWEST_HEADER}${recordsBlock(NEWEST_KIND, [])}`;
function liveConversationParts(header: string, records: readonly PromptRecord[], ownAt: readonly boolean[]): { earlier: string | null; newest: string | null } {
    const at = ownAt.lastIndexOf(false);
    if (at < 0) return { earlier: `${header}${recordsBlock("live-conversation", records)}`, newest: null };
    const earlier = records.slice(0, at), newest = records.slice(at);
    return {
        earlier: earlier.length ? `${header}${recordsBlock("live-conversation", earlier)}` : null,
        newest: `${NEWEST_HEADER}${recordsBlock(NEWEST_KIND, newest)}`,
    };
}
