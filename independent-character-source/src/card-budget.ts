/**
 * v0.8.15.156 (a Character Card that alone does not fit the LLM gets a warning with the recommended size when it is edited or migrated by D4C, based on the chosen AI model's limit rather than a fixed value, worded as the limit for this AI model):
 * how large a Character Card may be for an AI model. The card (its personality and description, as the system prompt has
 * them) is always given whole; what it leaves of the model's input budget is for the rules, the conversation and the
 * memories (the speaking path fits those, prompt-fit.ts). The limit: the budget less the rules and the newest messages;
 * over it the card does not fit at all. The recommendation: a quarter of the budget, which leaves room for a long
 * conversation and the memories. Sizes are shown in characters of this card (its own mix of scripts).
 * Plain and the same in every program that edits a card (the Character, Akane Chat, Heaven's Door, Gold Experience; a test
 * compares them). The size estimate is the Character's (cognition-context.ts estimateInputTokens).
 */
/** The rest of the system prompt (the rules are about 1,700 estimated tokens) and the control message. */
export const CARD_RULES_TOKENS = 2500;
/** At least the newest messages of the conversation. */
export const CARD_CONVERSATION_TOKENS = 2000;
/** The share of the budget a card should stay within. */
export const CARD_RECOMMENDED_SHARE = 0.25;

/** The Character's estimate: an ASCII character 1/3 token, any other 1.5. */
export function estimateCardTokens(text: string): number {
    let ascii = 0, other = 0;
    for (const c of text) { if (c.codePointAt(0)! < 128) ascii++; else other++; }
    return Math.ceil(ascii / 3 + other * 1.5);
}
/** The input budget of a model (the speaking path's: 80% of the context, and room for the answer and 1,024 more). */
export function modelInputBudget(model: { contextWindowTokens?: number; maxTokens?: number }): number {
    const limit = model.contextWindowTokens ?? 65536;
    return Math.max(0, Math.floor(Math.min(limit * 0.8, limit - (model.maxTokens ?? 0) - 1024)));
}
/**
 * The card's text as the system prompt has it (personality first; v0.8.19.227: then the card's values, then the description;
 * T280: then the scenario).
 */
export function cardPromptText(card: CardTexts): string {
    const personality = String(card.personality ?? "").trim();
    const scenario = String(card.scenario ?? "").trim();
    return [personality ? `Personality: ${personality}` : "", cardValuesText(card.values), String(card.description ?? "").trim(), scenario ? `Scenario: ${scenario}` : ""].filter(Boolean).join("\n\n");
}
/** v0.8.19.227: the values a request sends for the size check (only texts count). */
export function budgetValues(values: unknown): string[] {
    return Array.isArray(values) ? values.filter((value): value is string => typeof value === "string") : [];
}
/** v0.8.19.227: the texts of a card that the system prompt has. */
export type CardTexts = { personality?: string | null; description?: string | null; values?: readonly string[] | null; scenario?: string | null };
/** v0.8.19.227: the values written in the card (extensions.yaori.values), one a line; none: nothing. */
export function cardValuesText(values: readonly string[] | null | undefined): string {
    const lines = (values ?? []).map((value) => String(value).trim()).filter(Boolean);
    return lines.length ? `Values:\n${lines.map((value) => `- ${value}`).join("\n")}` : "";
}

export type CardBudget = {
    model: string;
    /** The card's characters (personality and description). */
    cardChars: number;
    /** Over this the card does not fit this model at all. */
    limitChars: number;
    /** A card within this leaves room for the conversation and the memories. */
    recommendedChars: number;
    /** "over": over the limit; "large": over the recommendation; null: fine. */
    level: "over" | "large" | null;
};

const round = (chars: number): number => (chars >= 1000 ? Math.floor(chars / 100) * 100 : Math.floor(chars / 10) * 10);

/** The card against a model (its label for the message; `budget` when the caller knows a better one, e.g. calibrated). */
export function cardBudget(card: CardTexts, model: { label?: string; id: string; contextWindowTokens?: number; maxTokens?: number }, budget: number = modelInputBudget(model)): CardBudget {
    const text = cardPromptText(card);
    const chars = Array.from(text).length;
    const tokens = estimateCardTokens(text);
    // Characters per token of this card; an empty card is taken as Japanese (1.5 tokens a character).
    const perToken = tokens > 0 && chars > 0 ? chars / tokens : 1 / 1.5;
    const limitTokens = Math.max(0, budget - CARD_RULES_TOKENS - CARD_CONVERSATION_TOKENS);
    const recommendedTokens = Math.min(limitTokens, Math.floor(budget * CARD_RECOMMENDED_SHARE));
    return {
        model: model.label || model.id,
        cardChars: chars,
        limitChars: round(limitTokens * perToken),
        recommendedChars: round(recommendedTokens * perToken),
        level: tokens > limitTokens ? "over" : tokens > recommendedTokens ? "large" : null,
    };
}
