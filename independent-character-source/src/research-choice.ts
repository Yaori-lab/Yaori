import { afterResearchCallFailure, createResearchModelCall } from "./research-model-call.ts";
import { characterInternalApiKey, characterModelsForPurpose } from "./character-internal-llm.ts";
import { promptTrustBoundary, externalMaterial } from "./prompt-trust.ts";
import { ownReason, ownText } from "./own-reason.ts";
import { beginningOf, fittedByLength, promptRoom } from "./prompt-fit.ts";
import { routeInputBudget } from "./cognition-context.ts";
import type { SemanticResearchCallBudget } from "./semantic-knowledge-research-budget.ts";

/**
 * v0.8.13.39: what a Character does with its quiet research time is its own choice. Each scheduled research time the
 * Character is shown what it could do — check something it learned but has not compared with other sources, look into a
 * current interest, or rest — and decides, from its own Character Card and curiosity. Nothing requires either.
 * The program only offers the options and carries out the choice; it never picks for the Character (when the choice cannot
 * be made, nothing is done this time).
 */
export type ResearchChoiceClaim = {
    claimId: string; text: string; confidence: number; learnedAt: string;
    /** v0.8.13.39: recent lines of the Character's own conversations about it (what it decided there, e.g. to leave it as it is). */
    recentMentions?: string[];
};

/** T330: the words of a text by Unicode's rules for every script (no language's rules: a Claim is in the language of its source). */
const WORDS = new Intl.Segmenter(undefined, { granularity: "word" });
const KATAKANA_RUN = /[\p{sc=Katakana}\u30fc]+/gu;
/** English words too common in Claims to tell one from another (the Claims' sources are mostly indexed in English). */
const COMMON_WORDS = new Set(["that", "this", "with", "from", "were", "have", "their", "about", "paper", "article", "study", "record", "google", "scholar"]);
/**
 * T330: whether a word tells a Claim from another, by how its script writes words: a year (1500-2099); two characters or more of
 * a script whose characters are words or syllables (Han, Hangul); three or more of katakana; never a word of hiragana alone
 * (particles and endings); four or more of any other script (Latin, Cyrillic, Greek, Arabic, Hebrew, Devanagari, Thai...).
 */
function distinctiveWord(word: string): boolean {
    if (/^\p{Nd}+$/u.test(word)) return /^(?:1[5-9]|20)\d{2}$/u.test(word);
    const length = Array.from(word).length;
    if (/[\p{sc=Han}\p{sc=Hangul}]/u.test(word)) return length >= 2;
    if (/^[\p{sc=Hiragana}\u30fc]+$/u.test(word)) return false;
    if (/\p{sc=Katakana}/u.test(word)) return length >= 3;
    return length >= 4 && !COMMON_WORDS.has(word);
}
/**
 * Distinctive terms of a Claim (names and words, years) to find conversations about it, in lower case. T330: of any script (until
 * then only Latin words, years and katakana words, so a Claim written in another script had none and no conversation was found).
 */
export function claimTerms(text: string): string[] {
    const normalized = text.normalize("NFKC");
    // A run of katakana is one word (a name, a loanword), as before T330: the word rules would cut it by a dictionary.
    const katakana = normalized.match(KATAKANA_RUN) ?? [];
    const words = [...WORDS.segment(normalized.replace(KATAKANA_RUN, " "))].filter((segment) => segment.isWordLike).map((segment) => segment.segment.toLowerCase());
    return [...new Set([...words, ...katakana].filter(distinctiveWord))];
}

/**
 * v0.8.13.39: the recent lines (newest last, at most `limit`) of the Character's own conversations that mention a Claim:
 * two of its distinctive terms (or its only one). Read-only; never shown to anyone but the Character's own choice.
 */
export function mentionsOf(claimText: string, messages: ReadonlyArray<{ timestamp: string; speaker: string; text: string }>, limit = 3): string[] {
    const terms = claimTerms(claimText);
    if (!terms.length) return [];
    const need = Math.min(2, terms.length);
    const hits = messages.filter((message) => {
        const lower = message.text.normalize("NFKC").toLowerCase();
        return terms.filter((term) => lower.includes(term.toLowerCase())).length >= need;
    });
    return hits.slice(-limit).map((message) => `${message.timestamp.slice(0, 16)} ${message.speaker}: ${ownText(message.text)}`); // v0.8.22.88 (T71): whole (until then 300); fitted when shown
}
export type ResearchChoiceTopic = { key: string; text: string };
export type ResearchChoiceInput = {
    characterId: string; characterContext: string;
    claims: readonly ResearchChoiceClaim[]; topics: readonly ResearchChoiceTopic[];
};
export type ResearchChoice =
    | { choice: "check"; claimId: string; reason: string }
    | { choice: "explore"; topicKey: string; reason: string }
    | { choice: "rest"; reason: string };
export type ResearchChooser = (input: ResearchChoiceInput, budget: SemanticResearchCallBudget,
    signal?: AbortSignal, shouldYield?: () => boolean) => Promise<ResearchChoice & { modelId: string }>;

export function parseResearchChoice(text: string, input: Pick<ResearchChoiceInput, "claims" | "topics">): ResearchChoice {
    const raw = text.match(/```(?:json)?\s*([\s\S]*?)```/iu)?.[1]?.trim() ?? text.trim();
    const start = raw.indexOf("{"), end = raw.lastIndexOf("}");
    const value = JSON.parse(start >= 0 && end > start ? raw.slice(start, end + 1) : raw) as Record<string, unknown>;
    const reason = ownReason(value.reason) ?? ""; // v0.8.22.85 (T68, R13): its own reason, whole (until then 600 characters)
    if (!reason) throw new Error("Research choice requires a reason.");
    return choiceOf(value, input, reason);
}

/** v0.8.22.85 (R24: parseResearchChoice, 15, by its parts): what it chose, which must be one it was offered. */
function choiceOf(value: Record<string, unknown>, input: Pick<ResearchChoiceInput, "claims" | "topics">, reason: string): ResearchChoice {
    if (value.choice === "check") {
        const claimId = String(value.claimId ?? "");
        if (!input.claims.some((claim) => claim.claimId === claimId)) throw new Error("Research choice named a Claim that was not offered.");
        return { choice: "check", claimId, reason };
    }
    if (value.choice === "explore") {
        const topicKey = String(value.topicKey ?? "");
        if (!input.topics.some((topic) => topic.key === topicKey)) throw new Error("Research choice named a topic that was not offered.");
        return { choice: "explore", topicKey, reason };
    }
    if (value.choice === "rest") return { choice: "rest", reason };
    throw new Error("Research choice must be check, explore or rest.");
}

const defaultChooser: ResearchChooser = async (input, budget, signal, shouldYield) => {
    const callModel = createResearchModelCall(budget, "research-choice", { characterId: input.characterId, purpose: "research_interest" });
    let lastError: unknown = new Error("No usable research choice model route.");
    const route = characterModelsForPurpose(input.characterId, "research_interest");
    const prompt = researchChoicePrompt(input, routeInputBudget(route));
    if (prompt === null) throw new Error("Research choice does not fit the choosing models even with each of its texts cut.");
    for (const config of route) {
        for (let attempt = 0; attempt < 2; attempt++) {
            signal?.throwIfAborted();
            if (shouldYield?.()) throw new Error("Research choice yielded before model invocation.");
            try {
                const result = await callModel(config.id, {
                    getApiKey: (provider, configuredEnvName) => characterInternalApiKey(input.characterId, provider, "ResearchChoice", configuredEnvName),
                    signal, allowWebSearch: false,
                    logLabel: `ResearchChoice/${input.characterId}`, onText() { /* never character speech */ },
                    system: RESEARCH_CHOICE_SYSTEM,
                    messages: [{ role: "user", content: prompt }],
                }, 512);
                return { ...parseResearchChoice(result.text, input), modelId: result.modelId };
            } catch (error) {
                lastError = error;
                if (afterResearchCallFailure(error, budget, "research-choice", config.id, signal?.aborted === true || shouldYield?.() === true, ["Research choice"]) === "next") break;
            }
        }
    }
    throw lastError;
};

export function defaultResearchChooser(): ResearchChooser { return defaultChooser; }


const RESEARCH_CHOICE_SYSTEM = [
                        "You are this Character deciding, by your own will, what to do with a stretch of quiet research time. Nobody requires any option.",
                        "Use the supplied character context: your personality, values, curiosity and specialist interests decide, not a rule.",
                        promptTrustBoundary(1, "en"),
                        "Options: check = compare one thing you learned (but have not compared with other sources) against other sources; explore = look further into one of your current interests; rest = do nothing this time.",
                        "About the knowledge offered: confidence 0.30 means a single source and not yet compared.",
                        "Choose what you genuinely want now. Checking, exploring and resting are all legitimate; do not pick something just because it is first or because it is pending.",
                        "recentConversation shows what was recently said about an item in your own conversations. Honour decisions you made there (for example, if you decided to leave an item untouched as a comparison, do not choose it unless you have since changed your mind).",
                        "The reason is one short sentence in your own voice explaining the choice. Do not output a conversation turn.",
                        'Return JSON only: {"choice":"check|explore|rest","claimId":"(only for check: one offered id)","topicKey":"(only for explore: one offered key)","reason":"..."}.',
                    ].join("\n");

/**
 * v0.8.22.88 (T71: kept whole, fitted when given): the choice's prompt within the choosing models' input `budget`: whole when it
 * fits, else each of its texts cut to the most characters that fit. Null: not even that fits; nothing beyond the model is sent (R15).
 */
export function researchChoicePrompt(input: ResearchChoiceInput, budget: number): string | null {
    return fittedByLength((chars) => choicePrompt(input, chars), (made) => promptRoom(budget, RESEARCH_CHOICE_SYSTEM, made) >= 0);
}

/**
 * v0.8.22.88 (T71: kept whole, fitted when given): the options as the Character is shown them, its knowledge, what was said about it
 * and its interests at most `chars` characters each (until then 400, and 300 each line said); fittedByLength finds them.
 */
function choicePrompt(input: ResearchChoiceInput, chars: number): string {
    return `CHARACTER CONTEXT:\n${input.characterContext.slice(0, 24_000)}\n\nOPTIONS:\n${externalMaterial("options", JSON.stringify({
        knowledgeToCheck: input.claims.map((claim) => ({ claimId: claim.claimId, text: beginningOf(claim.text, chars), confidence: claim.confidence, learnedAt: claim.learnedAt,
            ...(claim.recentMentions?.length ? { recentConversation: claim.recentMentions.map((mention) => beginningOf(mention, chars)) } : {}) })),
        currentInterests: input.topics.map((topic) => ({ topicKey: topic.key, topic: beginningOf(topic.text, chars) })),
    }))}`;
}
