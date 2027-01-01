/**
 * v0.8.15.8: the sections of the speaking model's system prompt (after the base system prompt), by name. Their order
 * is decided here, once. Before, chat.ts inserted them at remembered numeric positions: the RAG search passages put at
 * the front moved Complete Memory and Unified Recall one section earlier (before the shared calendar), and without a
 * current person frame the memory layers and the live conversation were placed before the attachments.
 *
 * T73 (a local LLM speaks sooner when the beginning of its prompt is the same as last time: the server keeps what it has read
 * and reads only what follows): the parts that change least come first. Order: the base system prompt (chat.ts: the RAG
 * documents given every time, the Character Card, the core Acquired Identity, the fixed rules), then the Live Conversation
 * before its newest message (`conversation`; the next reply's only adds to its end), then what changes with each reply: the
 * lorebook entries (v0.8.19.238, lorebook.ts), the parts of the guide (T346, T348, rag-guide.ts), RAG search passages, the durable sections (identity ambiguity, contextual
 * Acquired Identity, Speech Intent, the 1:1 reply choices, the shared calendar; before the memory layers, which some of them
 * say are below), Unified Recall, Complete Memory, the completed cognition snapshots (Recent Episodic Memory, Active Context),
 * what a record of its own decision not to speak is (T349, when there is one: here, so that the beginning stays the same), the attachments of this turn, the current person frame, and last the newest message of the Live Conversation (`newest`,
 * nearest to generation). Only the place changes: what is left out when the input does not fit is decided as before
 * (chat.ts fitReplyInput, prompt-fit.ts).
 */
export type SpeechSections = {
    lorebook: string | null;
    /** T346, T348: the parts of the User Guide for this reply (rag-guide.ts): always given, as a document given whole is. */
    guide: string | null;
    ragSearch: string | null;
    durable: string[];
    unifiedRecall: string | null;
    completeMemory: string | null;
    cognition: string[];
    /** T349: what a SELF_UNSPOKEN record is (speech-restraint.ts), when one is in this reply's conversation or memories. */
    recordRule: string | null;
    attachment: string | null;
    conversation: string | null;
    personFrame: string | null;
    newest: string | null;
};

export function emptySpeechSections(): SpeechSections {
    return { lorebook: null, guide: null, ragSearch: null, durable: [], unifiedRecall: null, completeMemory: null, cognition: [], recordRule: null, attachment: null, conversation: null, personFrame: null, newest: null };
}

export function orderedSpeechSections(sections: SpeechSections): string[] {
    return [
        sections.conversation,
        sections.lorebook, sections.guide, sections.ragSearch, ...sections.durable, sections.unifiedRecall, sections.completeMemory, ...sections.cognition,
        sections.recordRule, sections.attachment, sections.personFrame, sections.newest,
    ].filter((section): section is string => typeof section === "string" && section.length > 0);
}
