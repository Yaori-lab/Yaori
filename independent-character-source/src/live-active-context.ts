import type { ActiveContextResult } from "./long-term-memory-recall.ts";
import type { RecentActiveContextCandidate } from "./recent-episodic-memory.ts";
import { promptRecordHeader } from "./prompt-trust.ts";
import { storedMessageContentForModel, storedSpeakerName } from "./storage.ts";
import type { ChatId, StoredMessage } from "./types.ts";
import { ownText } from "./own-reason.ts";

export const LIVE_ACTIVE_CONTEXT_CARRY_TOP = 3;

function clamp01(value: number): number {
    return Math.max(0, Math.min(1, value));
}

function liveId(chatId: ChatId, messageId: string): string {
    return `live:${chatId}:${messageId}`;
}

/**
 * Build Active Context candidates from Live Conversation without an LLM, embedding,
 * Recent Episodic Memory or LongMemory call. Previously accepted top-3 Live-derived
 * attention is pinned as carry-over; carry-over never refreshes its activation clock.
 */
export function liveConversationActiveContext(input: {
    chatId: ChatId;
    chatTitle: string;
    liveHistory: readonly StoredMessage[];
    previous: ActiveContextResult | null | undefined;
}): { candidates: RecentActiveContextCandidate[]; pinnedKeys: Set<string> } {
    const usable = input.liveHistory.map((message) => {
        const content = ownText(storedMessageContentForModel(message)); // v0.8.22.87 (T70): whole (until then 4,000 characters)
        return content ? { message, content } : null;
    }).filter((item): item is { message: StoredMessage; content: string } => Boolean(item));

    const candidates: RecentActiveContextCandidate[] = [];
    const currentIds = new Set<string>();
    const count = Math.max(1, usable.length);
    usable.forEach(({ message, content }, index) => {
        const position = count <= 1 ? 1 : index / (count - 1);
        const lengthSignal = Math.min(1, Array.from(content).length / 800);
        const id = liveId(input.chatId, message.id);
        currentIds.add(id);
        candidates.push({
            id,
            summary: ownText(`${promptRecordHeader([storedSpeakerName(message)])} ${content}`),
            occurredAt: message.timestamp,
            chatTitle: input.chatTitle,
            sourceMessageIds: [message.id],
            // First exposure only. Existing traces are never re-fired merely because the
            // same message remains inside the Live window on the next stimulus.
            importance: clamp01(0.55 + 0.15 * position + 0.15 * lengthSignal),
            relevance: clamp01(0.45 + 0.5 * position),
            origin: "live-conversation",
        });
    });

    const pinnedKeys = new Set<string>();
    const previousItems = new Map(input.previous?.researchSnapshot?.items.map((item) => [item.key, item]) ?? []);
    const previousTop = [...(input.previous?.selections ?? [])]
        .filter((item) => item.layer === "recent" && item.key.startsWith("recent:live:"))
        .sort((a, b) => b.activation - a.activation || a.key.localeCompare(b.key))
        .slice(0, LIVE_ACTIVE_CONTEXT_CARRY_TOP);

    for (const selection of previousTop) {
        pinnedKeys.add(selection.key);
        const id = selection.key.slice("recent:".length);
        const item = previousItems.get(selection.key);
        const trace = item?.trace;
        if (!trace || !Number.isFinite(trace.activation) || !Number.isFinite(Date.parse(trace.lastActivatedAt))) continue;
        if (currentIds.has(id)) {
            const current = candidates.find((candidate) => candidate.id === id);
            if (current) {
                current.carriedActivation = trace.activation;
                current.carriedActivatedAt = trace.lastActivatedAt;
            }
            continue;
        }
        candidates.push({
            id,
            summary: ownText(selection.text),
            occurredAt: trace.lastActivatedAt,
            chatTitle: "Active Context carry-over",
            sourceMessageIds: [],
            importance: 0,
            relevance: 0,
            origin: "live-conversation",
            carriedActivation: trace.activation,
            carriedActivatedAt: trace.lastActivatedAt,
        });
    }

    return { candidates, pinnedKeys };
}
