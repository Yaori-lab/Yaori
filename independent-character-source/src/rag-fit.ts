import { estimateInputTokens } from "./cognition-context.ts";
import type { ModelConfig } from "./config.ts";
import { RAG_ALWAYS_SHARE, type RagDocument } from "./rag.ts";

/**
 * v0.8.20.9: which of the documents set to "every time, whole" the model that answers really gets whole. A document that
 * does not fit that model is searched for that model instead ("search"), by itself; when a fallback answers, it is judged
 * again for the fallback. Until 0.8.20.8 the limit was that of the smallest model of the whole route, so a model that
 * could read a document whole did not get it when one of its fallbacks could not, and a document over the limit was left
 * out altogether (not even searched).
 *
 * "Fits": the whole documents together take at most RAG_ALWAYS_SHARE of the model's context window (the rest is for the
 * Character Card, its memories and the conversation), in their stored order; one that does not fit is passed over and a
 * later, smaller one may still fit.
 */
const UNSPECIFIED_CONTEXT_TOKENS = 65536; // as cognitionInputBudget counts a model without contextWindowTokens
type ContextOf = Pick<ModelConfig, "contextWindowTokens"> | undefined;

export function ragWholeLimitTokens(config: ContextOf): number {
    return Math.floor(RAG_ALWAYS_SHARE * (config?.contextWindowTokens ?? UNSPECIFIED_CONTEXT_TOKENS));
}

const costs = new WeakMap<RagDocument, number>();
function costOf(document: RagDocument): number {
    let cost = costs.get(document);
    if (cost === undefined) { cost = estimateInputTokens(document.text); costs.set(document, cost); }
    return cost;
}

/** The IDs of the "always" documents given whole within `limitTokens`, in their stored order. */
export function ragWholeIds(documents: readonly RagDocument[], limitTokens: number): string[] {
    const ids: string[] = [];
    let tokens = 0;
    for (const document of documents) {
        if (document.mode !== "always" || tokens + costOf(document) > limitTokens) continue;
        tokens += costOf(document);
        ids.push(document.id);
    }
    return ids;
}

/** The documents with every "always" document that is not among `wholeIds` searched instead. */
function searchedUnless(documents: readonly RagDocument[], wholeIds: readonly string[]): RagDocument[] {
    return documents.map((document) => (document.mode === "always" && !wholeIds.includes(document.id) ? { ...document, mode: "search" as const } : document));
}

/** The documents as this model gets them: an "always" document that does not fit it is a "search" document for it. */
export function ragDocumentsOfModel(documents: readonly RagDocument[], config: ContextOf): RagDocument[] {
    return searchedUnless(documents, ragWholeIds(documents, ragWholeLimitTokens(config)));
}

/** The models of the route that get the same documents whole as `config`: one prompt serves them all. */
export function ragRouteClass<T extends ContextOf>(route: readonly T[], documents: readonly RagDocument[], config: ContextOf): T[] {
    const key = (of: ContextOf): string => ragWholeIds(documents, ragWholeLimitTokens(of)).join("\n");
    const own = key(config);
    return route.filter((entry) => key(entry) === own);
}

/**
 * The documents some model of the route searches (its "search" documents and the "always" documents that do not fit every
 * model): what the Embedding models keep vectors of, the same set whichever model answers.
 */
export function ragDocumentsSearchedBySome(documents: readonly RagDocument[], route: readonly ContextOf[]): RagDocument[] {
    const wholeForAll = documents.filter((document) => route.every((entry) => ragWholeIds(documents, ragWholeLimitTokens(entry)).includes(document.id)));
    return searchedUnless(documents, wholeForAll.map((document) => document.id));
}
