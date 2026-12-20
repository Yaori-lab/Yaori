/**
 * v0.8.15.18: the lines under the AI model in the character editors, always in this order:
 * the AI model's fallback order, the Aux model's fallback order, the Embedding model (fixed; always shown), the API key.
 * The same file in Akane Chat, Heaven's Door and Gold Experience (a test checks it). `t` is the screen's translator.
 */
/**
 * v0.8.15.139 (DEVELOPMENT-HANDOVER "Embedding model"): the Embedding models of the Character's AI
 * model (embedding-summary.ts): the ones it names (fixed), the default it uses now, none yet (no key, no local LLM), or
 * none on purpose (off). Each with its number of dimensions when known.
 */
function embeddingName(t, item) {
    return item.dimensions ? `${item.model} (${t("embedding.dims", { n: item.dimensions })})` : item.model ?? "";
}

/** The Embedding model line(s) from the server's `embedding` (embedding-summary.ts); never empty. */
export function embeddingLines(t, embedding) {
    const items = Array.isArray(embedding) && embedding.length ? embedding : [{ state: "none" }];
    return items.map((item) => item.state === "off" ? t("character.embeddingOff")
        : item.state === "fixed" && item.model ? t("character.embeddingFixed", { model: embeddingName(t, item) })
        : item.state === "default" && item.model ? t("character.embeddingDefault", { model: embeddingName(t, item) })
        : t("character.embeddingNone"));
}
