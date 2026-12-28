/**
 * T290: the parts of a reply's prompt by where they come from (prompt-sources.ts), from what the reply made of each layer
 * (chat.ts replySources). Each memory record is a part of its own, with its time (the record's header: when it was said or
 * happened) and, where the recall found one, its relevance: a long-term memory's place in the fused order (rankScore), a
 * learned Claim's (rankScore, else its score; its time is when it was learned: its sources' capturedAt, else their createdAt), an
 * excerpt of Complete Memory its BM25 score against the best excerpt's (each as found: prompt-sources.ts holds it to 0 to 1).
 */
import { recordSources, wholeSource, type PromptSource, type PromptSourceKind } from "./prompt-sources.ts";
import type { SystemPromptPart } from "./character.ts";
import { promptRecordHeader } from "./prompt-trust.ts";
import type { UnifiedRecallCandidate } from "./unified-recall.ts";
import type { DirectArchiveExcerpt } from "./direct-chat-archive.ts";

export type ReplySourceInput = {
    timeZone: string;
    /** The Character's base system prompt in its parts (character.ts systemPromptParts). */
    characterParts: readonly SystemPromptPart[];
    /** The documents read whole, and the passages found (RAG). */
    rag: ReadonlyArray<string | null>;
    /** The sections the reply tagged as it made them (its Acquired Identity, what it decided to recall, the schedule, ...). */
    tagged: readonly PromptSource[];
    conversation: ReadonlyArray<string | null>;
    attachment: string | null;
    lorebook: string | null;
    recentEpisodic: string | null;
    activeContext: string | null;
    unified: { text: string | null; candidates: readonly UnifiedRecallCandidate[] };
    complete: { text: string | null; excerpts: readonly DirectArchiveExcerpt[] };
    now: number;
};

/**
 * A recalled record's stored time (null: it has none). One that cannot be read is an error (R10): the input is then told without its
 * parts (call-progress.ts, the error in the log), never with a time guessed.
 */
function timeOf(iso: string | null | undefined, field: string): number | null {
    if (iso === null || iso === undefined || iso === "") return null;
    const at = Date.parse(iso);
    if (!Number.isFinite(at)) throw new Error(`A recalled record's ${field} is not a time`);
    return at;
}
/** A text found in a record by its beginning (a record's text is the stored text, made safe for the prompt only where it must be). */
const holds = (record: string, text: string | null | undefined): boolean => Boolean(text && text.trim() && record.includes(text.trim().slice(0, 60)));

function learnedAt(candidate: Extract<UnifiedRecallCandidate, { source: "semantic-knowledge" }>): number | null {
    const times = candidate.claim.sources.map((source) => timeOf(source.capturedAt, "capturedAt") ?? timeOf(source.createdAt, "createdAt")).filter((at): at is number => at !== null);
    return times.length ? Math.max(...times) : null;
}

/** A69-02: a record of Unified Recall is of the kind its header says (a learned Claim's "SEMANTIC", else a long-term memory's); its detail is of a candidate of that kind only. */
function unifiedDetail(candidates: readonly UnifiedRecallCandidate[]) {
    return (record: string): { kind?: PromptSourceKind; at?: number | null; relevance?: number | null } => {
        const semantic = record.startsWith(promptRecordHeader(["SEMANTIC"]));
        const found = candidates.find((candidate) => (candidate.source === "semantic-knowledge") === semantic && holds(record, candidate.source === "long-memory" ? candidate.memory.memoryText : candidate.claim.claimText));
        if (!found) return { kind: semantic ? "SemanticK" : "LongTerm" };
        if (found.source === "long-memory") return { kind: "LongTerm", at: timeOf(found.memory.occurredAt, "occurredAt"), relevance: found.rankScore };
        return { kind: "SemanticK", at: learnedAt(found), relevance: found.claim.rankScore ?? found.claim.score };
    };
}

function archiveDetail(excerpts: readonly DirectArchiveExcerpt[]) {
    const best = Math.max(0, ...excerpts.map((excerpt) => excerpt.score));
    return (record: string): { relevance?: number | null } => {
        const excerpt = excerpts.find((one) => one.messages.some((message) => holds(record, message.content)));
        return excerpt && best > 0 ? { relevance: excerpt.score / best } : {};
    };
}

/** The parts of a reply's prompt (their texts stay in memory: prompt-sources.ts promptShares tells only their shares). */
export function replyPromptSources(input: ReplySourceInput): PromptSource[] {
    const { timeZone } = input;
    return [
        ...input.characterParts.flatMap((part) => (part.kind ? [{ kind: part.kind, text: part.text }] : [])),
        ...input.rag.flatMap((text) => wholeSource("RAG", text)),
        ...input.tagged,
        ...input.conversation.flatMap((text) => recordSources("Conversation", text, timeZone)),
        ...wholeSource("Attachment", input.attachment, input.now), // the attachments given with this turn
        ...wholeSource("Lorebook", input.lorebook),
        ...recordSources("RecentEpisodic", input.recentEpisodic, timeZone),
        ...wholeSource("ActiveContext", input.activeContext),
        ...recordSources("LongTerm", input.unified.text, timeZone, unifiedDetail(input.unified.candidates)),
        ...recordSources("DirectChatArchive", input.complete.text, timeZone, archiveDetail(input.complete.excerpts)),
    ];
}
