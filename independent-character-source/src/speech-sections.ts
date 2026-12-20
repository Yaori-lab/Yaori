/**
 * v0.8.15.8: the sections of the speaking model's system prompt (after the base system prompt), by name. Their order
 * is decided here, once. Before, chat.ts inserted them at remembered numeric positions: the RAG search passages put at
 * the front moved Complete Memory and Unified Recall one section earlier (before the shared calendar), and without a
 * current person frame the memory layers and the live conversation were placed before the attachments.
 *
 * Order: v0.8.19.238 the lorebook entries (lorebook.ts), RAG search passages, the durable sections (identity ambiguity, contextual Acquired Identity, Speech Intent,
 * the 1:1 reply choices, the shared calendar), Unified Recall, Complete Memory, the completed cognition snapshots
 * (Recent Episodic Memory, Active Context), the attachments of this turn, the live conversation, and last the current
 * person frame (nearest to generation).
 */
export type SpeechSections = {
    lorebook: string | null;
    ragSearch: string | null;
    durable: string[];
    unifiedRecall: string | null;
    completeMemory: string | null;
    cognition: string[];
    attachment: string | null;
    conversation: string | null;
    personFrame: string | null;
};

export function emptySpeechSections(): SpeechSections {
    return { lorebook: null, ragSearch: null, durable: [], unifiedRecall: null, completeMemory: null, cognition: [], attachment: null, conversation: null, personFrame: null };
}

export function orderedSpeechSections(sections: SpeechSections): string[] {
    return [
        sections.lorebook, sections.ragSearch, ...sections.durable, sections.unifiedRecall, sections.completeMemory, ...sections.cognition,
        sections.attachment, sections.conversation, sections.personFrame,
    ].filter((section): section is string => typeof section === "string" && section.length > 0);
}
