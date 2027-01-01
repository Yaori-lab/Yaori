import { CHARACTERS, getCharacterApiKey } from "./character.ts";
import { ConfiguredFallbackModel } from "./model-router.ts";
import { characterModelsOf } from "./character-internal-llm.ts"; // T333: the route of the model the Character talks with now
import type { CharacterId, ChatId } from "./types.ts";
import { dataBlock, externalMaterial, promptJson, promptTrustBoundary, promptTrustBoundaryForSource } from "./prompt-trust.ts";
import { llmLanguageContextForChat } from "./llm-language.ts";
import { detailedDiagnostic } from "./detailed-diagnostics.ts";
import { acquiredIdentityCoreContext } from "./acquired-identity.ts";
import { topicName } from "./perception.ts";

export type ActiveContextProvenance = "recent_episodic_memory" | "long_term_memory" | "attachment";

export type ActiveContextDomainCandidate = {
    key: string;
    source: ActiveContextProvenance;
    text: string;
    activation: number;
    relevance: number;
    importance: number;
    persistence: number;
    /** T47: the topic the Character named this interest by before (none yet: left out). */
    topic?: string;
};

export type ActiveContextDomainWeightedItem = {
    key: string;
    attentionWeight: number;
    /** T47: the short name of the topic the Character puts this interest under (none given: left out). */
    topic?: string;
};

export type ActiveContextExternalWeight = {
    source: "attachment";
    attentionWeight: number;
};

export type ActiveContextDomainWeighting = {
    items: ActiveContextDomainWeightedItem[];
    external?: ActiveContextExternalWeight;
};

export interface ActiveContextDomainWeighterLike {
    weigh(input: {
        characterId: CharacterId;
        chatId?: ChatId;
        currentContext: string;
        candidates: readonly ActiveContextDomainCandidate[];
        targetCount: number;
        /** T47: the fewest the model selects (targetCount when not given): fewer when some candidates are its to take or to leave. */
        fewestCount?: number;
        externalAttentionContext?: string | null;
        semanticKnowledgeContext?: string | null;
        characterContext?: string | null;
        /** T47: the topic the Character last said is in front of its mind in this chat (perception.ts). */
        frontTopic?: string | null;
    }): Promise<ActiveContextDomainWeighting | null>;
}

function positiveRawAttentionScore(value: unknown): number {
    const n = Number(value);
    if (!Number.isFinite(n) || !(n > 0)) return 0;
    return n;
}

function parseJsonObject(text: string): Record<string, unknown> | null {
    const trimmed = text.trim()
        .replace(/^```(?:json)?\s*/iu, "")
        .replace(/\s*```$/u, "")
        .trim();
    try {
        const parsed = JSON.parse(trimmed) as unknown;
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? parsed as Record<string, unknown>
            : null;
    } catch {
        const start = trimmed.indexOf("{");
        const end = trimmed.lastIndexOf("}");
        if (start < 0 || end <= start) {
            detailedDiagnostic("ActiveContext", "Weighting response was not valid JSON; returning null");
            return null;
        }
        try {
            const parsed = JSON.parse(trimmed.slice(start, end + 1)) as unknown;
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
                ? parsed as Record<string, unknown>
                : null;
        } catch (error) {
            detailedDiagnostic("ActiveContext", "Weighting response contained an invalid JSON object; returning null", error);
            return null;
        }
    }
}

// The model's selected candidates, in its order: each known candidate key once, with a positive raw attention score.
function selectedWeightedItems(
    selected: readonly unknown[],
    candidates: readonly ActiveContextDomainCandidate[],
): ActiveContextDomainWeightedItem[] {
    const byKey = new Map(candidates.map((candidate) => [candidate.key, candidate]));
    const seen = new Set<string>();
    const items: ActiveContextDomainWeightedItem[] = [];

    for (const rawItem of selected) {
        if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) continue;
        const item = rawItem as Record<string, unknown>;
        const key = String(item.key ?? "");
        if (!key || seen.has(key) || !byKey.has(key)) continue;
        const attentionWeight = positiveRawAttentionScore(item.attentionWeight);
        if (!(attentionWeight > 0)) continue;
        seen.add(key);
        const topic = topicName(item.topic); // T47: the Character's own name of its topic, when it gave one
        items.push({ key, attentionWeight, ...(topic ? { topic } : {}) });
    }
    return items;
}

// The model's raw attention score for the external (attachment) context; null when the response has no external object.
function externalWeight(rawExternal: unknown): ActiveContextExternalWeight | null {
    if (!rawExternal || typeof rawExternal !== "object" || Array.isArray(rawExternal)) return null;
    const externalRecord = rawExternal as Record<string, unknown>;
    return {
        source: "attachment",
        attentionWeight: positiveRawAttentionScore(externalRecord.attentionWeight),
    };
}

// Scales the raw scores so that the items and the external context share one attention total of 1.
function normalizedWeighting(
    items: ActiveContextDomainWeightedItem[],
    external: ActiveContextExternalWeight | undefined,
): ActiveContextDomainWeighting | null {
    const attentionTotal = items.reduce((sum, item) => sum + item.attentionWeight, 0) + (external?.attentionWeight ?? 0);
    if (!(attentionTotal > 0)) return null;
    for (const item of items) item.attentionWeight /= attentionTotal;
    if (external) external.attentionWeight /= attentionTotal;

    return { items, ...(external ? { external } : {}) };
}

export function parseActiveContextDomainWeighting(
    raw: string,
    candidates: readonly ActiveContextDomainCandidate[],
    targetCount: number,
    hasExternalContext = false,
    fewestCount = targetCount,
): ActiveContextDomainWeighting | null {
    const parsed = parseJsonObject(raw);
    if (!parsed || !Array.isArray(parsed.selected)) return null;
    const items = selectedWeightedItems(parsed.selected, candidates);
    const most = Math.min(targetCount, candidates.length);
    if (items.length > most || items.length < Math.min(fewestCount, most)) return null;

    let external: ActiveContextExternalWeight | undefined;
    if (hasExternalContext) {
        const weight = externalWeight(parsed.external);
        if (!weight) return null;
        external = weight;
    }
    return normalizedWeighting(items, external);
}

function bounded(text: string, maxChars: number): string {
    const chars = Array.from(text.trim());
    if (chars.length <= maxChars) return chars.join("");
    const marker = "\n... omitted ...\n";
    const remaining = Math.max(2, maxChars - Array.from(marker).length);
    const head = Math.floor(remaining * 0.45);
    return chars.slice(0, head).join("") + marker + chars.slice(-(remaining - head)).join("");
}

/**
 * T47 (Q23-A): the topics of the interests, named by the Character in the same call (facts and options, R09). A candidate's
 * "topic" is the name it gave before.
 */
const TOPIC_LINES = [
    "Each selected item may also carry \"topic\": a short name (a few words, in the character's own words and in the language of the items) for the topic this item belongs to for this character. Items that belong together can share one name.",
    "A candidate's \"topic\" is the name this character gave it before: it can be kept while it still fits, or another name can be given. A selected item without \"topic\" keeps the name it had.",
    'Item schema with a topic: {"key":"candidate-key","attentionWeight":0.2,"topic":"short topic name"}',
];

/** The candidates as the model is given them (T47: with the topic named before; from weigh, by its parts). */
function candidatePayloadOf(candidates: readonly ActiveContextDomainCandidate[]): Array<Record<string, unknown>> {
    return candidates.map((candidate) => ({
        key: candidate.key,
        source: candidate.source,
        text: bounded(candidate.text, 1200),
        activation: Number(candidate.activation.toFixed(4)),
        relevance: Number(candidate.relevance.toFixed(4)),
        importance: Number(candidate.importance.toFixed(4)),
        persistence: Number(candidate.persistence.toFixed(4)),
        ...(candidate.topic ? { topic: candidate.topic } : {}),
    }));
}

/**
 * The attachment context and the learned reference as the model is given them (from weigh, by its parts).
 * v0.8.15.8: they arrive as finished sections (attachments.ts attachmentPromptContext, semantic-knowledge-context.ts), each
 * already holding its blocks of external material. One that fits is used as it is; one that must be cut is never cut as a
 * section (that would lose a block's end): its text is cut and put into one new block of external material. Both carry raw
 * external material, so either one gives the L2 trust rule. Before, they were cut as sections and only the attachment raised
 * the trust level.
 */
function weighingSources(input: { externalAttentionContext?: string | null; semanticKnowledgeContext?: string | null }): { external: string; knowledge: string } {
    const fitSection = (section: string, maxChars: number, kind: string): string => {
        const whole = section.trim(), cut = bounded(whole, maxChars);
        return cut === whole ? whole : externalMaterial(kind, cut);
    };
    const external = input.externalAttentionContext?.trim()
        ? `\n\nCURRENT EXTERNAL MATERIAL / source=attachment_or_reopened_reference:\n${fitSection(input.externalAttentionContext, 6000, "attachment-or-reopened-reference")}`
        : "";
    const knowledge = input.semanticKnowledgeContext?.trim()
        ? `\n\nCOMPLETED LEARNED REFERENCE / not autobiographical evidence:\n${fitSection(input.semanticKnowledgeContext, 12000, "completed-learned-reference")}`
        : "";
    return { external, knowledge };
}

/**
 * T47: the topic the Character last said is in front of it, as the model is given it (nothing when it named none), and how the
 * candidates it put under that topic come among the candidates (long-term-memory-recall.ts shortlistWithFrontTopic: after the most
 * active ones, in the places they leave, even when their activation is low; none when the most active fill them. The GPT audit of
 * 0.9.45, A45-02): a fact, not what to choose (R09).
 */
function frontTopicLine(frontTopic: string | null | undefined): string {
    const front = topicName(frontTopic);
    return front ? `\n\nTOPIC IN FRONT NOW (what this character last said is in front of its mind in this situation; after the most active candidates, the candidates it put under this topic before take the places left, even when their activation is low):\n${promptJson(front)}` : "";
}

/**
 * How many candidates the model selects. T47: a range when some candidates (those of the topic in front below the activation
 * floor, long-term-memory-recall.ts selectionCounts) are the character's to take or to leave: a fact and its options (R09).
 */
function selectionCountLine(fewest: number, most: number): string {
    return fewest < most
        ? `Select from ${fewest} to ${most} candidate items that should occupy this character's Active Context now: up to ${most - fewest} of the places can hold candidates whose activation is low, or stay empty.`
        : `Select exactly ${most} candidate items that should occupy this character's Active Context now.`;
}

export class ModelActiveContextDomainWeighter implements ActiveContextDomainWeighterLike {
    async weigh(input: {
        characterId: CharacterId;
        chatId?: ChatId;
        currentContext: string;
        candidates: readonly ActiveContextDomainCandidate[];
        targetCount: number;
        fewestCount?: number;
        externalAttentionContext?: string | null;
        semanticKnowledgeContext?: string | null;
        characterContext?: string | null;
        frontTopic?: string | null;
    }): Promise<ActiveContextDomainWeighting | null> {
        const character = CHARACTERS[input.characterId];
        const hasExternalContext = Boolean(input.externalAttentionContext?.trim());
        if (!character || input.targetCount < 0 || (input.candidates.length === 0 && !hasExternalContext)) return null;
        const targetCount = Math.min(input.targetCount, input.candidates.length);
        const fewestCount = Math.min(input.fewestCount ?? targetCount, targetCount);
        // Active Context Domain is auxiliary internal cognition. Resolve the Character Model's
        // one-level auxModel and then use that AuxModel entry's own fallback chain. This internal path
        // never becomes speech, so any provider policy refusal advances to the next model; public speech stays terminal.
        const auxRoute = characterModelsOf(character.config, "active_context");
        const model = new ConfiguredFallbackModel(
            auxRoute[0]!.id,
            undefined,
            auxRoute.map((entry) => entry.id),
            { advanceOnPolicyRefusal: true },
        );
        // Use the concrete-chat expanded card when the caller has one; otherwise the shared
        // chat-independent identity keeps only genuinely chat-dependent participant macros deferred.
        const profileBase = input.characterContext?.trim() || character.semanticInterpretationContext;
        const acquiredIdentity = acquiredIdentityCoreContext(character.id);
        const profile = acquiredIdentity ? `${profileBase}\n\n${acquiredIdentity}` : profileBase;
        const { external, knowledge } = weighingSources(input);
        const system = [
            "You are Akane Chat's internal Active Context attention balancer. You do not write dialogue.",
            external || knowledge ? promptTrustBoundaryForSource(2, { rawExternalMaterial: true }, "en") : promptTrustBoundary(1, "en"),
            "Completed learned reference may explain relevance of existing candidate memories. It is not a new experience, not a candidate key, and not current attachment material. Preserve tentative/held/contradicted status; never invent memory evidence from knowledge.",
            selectionCountLine(fewestCount, targetCount),
            "Activation is strong evidence but not the only factor. Preserve psychologically plausible concentration and source provenance.",
            "attentionWeight is a raw psychological occupancy score. Use any positive finite scale; relative magnitude matters, not the absolute scale. Akane Chat will normalize all returned scores by their total.",
            "Do not pre-normalize or cap attentionWeight to 0..1. For example, scores 2 and 1 intentionally mean a 2:1 occupancy ratio and will become about 0.667 and 0.333 after normalization.",
            "Internally judge signed psychological pull using the supplied CHARACTER context. If this character has a bright/positive disposition, discard negative-score pull before returning. If this character has a dark/negative disposition, convert negative-score pull to its absolute magnitude before returning. Return only positive finite attentionWeight values.",
            "If CURRENT EXTERNAL MATERIAL is present, return one external object for that attachment/reference material. It does NOT consume a candidate slot. Its attentionWeight uses the same raw-score scale as selected candidates.",
            "Return JSON only and use only provided candidate keys.",
            'Schema without external material: {"selected":[{"key":"candidate-key","attentionWeight":0.2}]}',
            'Schema with external material: {"selected":[...],"external":{"attentionWeight":0.2}}',
            ...TOPIC_LINES,
        ].join("\n");
        const user = `CHARACTER:\n${profile}\n\nCURRENT CONTEXT:\n${dataBlock("current-context", bounded(input.currentContext, 6000))}${external}${knowledge}${frontTopicLine(input.frontTopic)}\n\nCANDIDATES:\n${promptJson(candidatePayloadOf(input.candidates))}`;
        const result = await model.streamText({
            system,
            messages: [{ role: "user", content: user }],
            allowWebSearch: false,
            logLabel: `ActiveContext Domain ${character.name}`,
            languageContext: llmLanguageContextForChat(input.chatId),
            telemetry: { characterId: character.id, purpose: "active_context" },
            getApiKey: (provider, configuredEnvName) =>
                getCharacterApiKey(character, provider, configuredEnvName),
            onText: () => {},
        });
        return parseActiveContextDomainWeighting(
            result,
            input.candidates,
            targetCount,
            hasExternalContext,
            fewestCount,
        );
    }
}
