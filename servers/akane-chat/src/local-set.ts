import { storedModelsOf } from "./stored-object.ts";
import { saveSourceEmbedding } from "./model-details.ts";

/**
 * v0.8.18.7 (one AI model is made from the speech, Embedding and image models installed or chosen as servers; until 0.8.18.8 makes the AI model the whole set, the default AI model of the local LLM is that set): every local LLM with its server that still uses
 * the default Embedding (it names none of its own) gets the local Embedding models with their servers (Qwen3-Embedding and
 * BGE-M3 sparse together), so the speech AI, its Aux model, its Web search and its Embedding are one. A choice made in
 * [Detailed settings] is kept. Returns the labels of the AI models changed.
 */
export function linkLocalEmbedding(sourceDir: string): string[] {
    // v0.8.20.13 (R10): through the one entry; v0.8.22.14: the file as its check returns it (both lists are there, each entry with its texts)
    const { checked } = storedModelsOf(sourceDir);
    const local = checked.embeddingModels.filter((entry) => (entry.provider === "openai-compatible" || entry.provider === "sparse") && entry.baseUrl?.trim()).map((entry) => entry.id);
    if (!local.length) return [];
    const linked: string[] = [];
    for (const model of checked.models) {
        if (model.provider !== "local" || model.embedding !== undefined || !model.baseUrl?.trim()) continue;
        saveSourceEmbedding(sourceDir, { model: model.id, embedding: local });
        linked.push(model.label);
    }
    if (linked.length) console.log(`[LocalEmbedding] ${linked.join(", ")} now use the local Embedding models ${local.join(", ")}.`);
    return linked;
}
