/**
 * T47 (Q23-A): the Character's interests by topic, and the switch of what is in front when its perception of the scene changes
 * (the gestalt switch). The Character itself names the topic of each of its interests (Active Context, active-context-domain.ts:
 * the same call that weighs them) and, when it says what is going on now (deliberate-recall.ts, gestalt.ts seeingSituation),
 * which topic is in front of its mind there. The interests of that topic come first in its Active Context, and the acquired
 * self-recognitions (Acquired Identity, contextual) that belong to them first among the contextual ones; the others stay where
 * they were, after them. Nothing is deleted, lowered or rewritten: only the order of what is in front changes.
 * The perception (the topic in front and the situation it was named in) is the handle later work keeps things by (T131: the
 * weight of a reply chosen with a perception).
 * 0.9.56 (T47, the third part): when its way of seeing the scene itself changes (one view clearly has the mix of its last reply:
 * clearlyWonView), its whole set of interests is put away on the side of the view before and the set of the new view comes to the
 * front (cognition-lanes.ts turnToPerceivedView, active-context-persistence.ts turnTo).
 */
import { topicKey } from "./interest-topic-names.ts";
import { DATA_BLOCK_TAG, recordsBlock, type PromptRecord } from "./prompt-trust.ts";
import type { SituationKind, ViewMix } from "./gestalt-db.ts";

// 0.9.45: a topic name and its key are in interest-topic-names.ts (the same file in Heaven's Door, which shows them)
export { TOPIC_NAME_CHARS, topicKey, topicName } from "./interest-topic-names.ts";

/** The Character's perception of a chat: the topic in front of its mind and the situation it named it in, and when. */
export type Perception = { topic: string; situation: SituationKind | null; seenAt: string };

/** The perceptions now, by Character and chat (in memory: what is in front, not a record). */
const perceptions = new Map<string, Perception>();
const perceptionId = (characterId: string, chatId: string): string => `${characterId}\u0000${chatId}`;

/** The Character named the topic in front of it in a chat (its perception there is this one from now on). */
export function notePerception(characterId: string, chatId: string, perception: Perception): void {
    perceptions.set(perceptionId(characterId, chatId), perception);
}

/** The Character's perception of a chat, as it last named it (null before it named one). */
export function perceptionOf(characterId: string, chatId: string): Perception | null {
    return perceptions.get(perceptionId(characterId, chatId)) ?? null;
}

/** The topic names of interests, each once, in their order (those without a topic are left out). */
export function topicNamesOf(items: ReadonlyArray<{ topic?: string }>): string[] {
    const seen = new Set<string>(), names: string[] = [];
    for (const item of items) {
        const key = topicKey(item.topic);
        if (key && !seen.has(key)) { seen.add(key); names.push(item.topic!); }
    }
    return names;
}

/** The label of a topic's block of interests in the Active Context (only characters a block's label keeps). */
function topicLabel(topic: string): string {
    return `topic: ${topic.replace(/["<>\r\n]+/gu, " ").replace(/\s+/gu, " ").trim()}`;
}

/**
 * The Active Context's records, one block for each topic (the topic in front first, then in the order of their first record),
 * those without a topic last in a block of their own.
 */
export function topicBlocks(kind: string, records: ReadonlyArray<{ topic?: string; record: PromptRecord }>, front: string | null | undefined): string {
    const groups = new Map<string, { topic: string | null; records: PromptRecord[] }>();
    for (const { topic, record } of records) {
        const key = topicKey(topic);
        if (!groups.has(key)) groups.set(key, { topic: key ? topic! : null, records: [] });
        groups.get(key)!.records.push(record);
    }
    const ordered = [...groups.entries()].sort(([a], [b]) => groupRank(a, front) - groupRank(b, front)).map(([, group]) => group);
    return ordered.map((group) => recordsBlock(kind, group.records, group.topic ? topicLabel(group.topic) : null)).join("\n\n");
}

/** A group's place: the topic in front first, those without a topic last, the others as they came (a stable sort keeps them). */
function groupRank(key: string, front: string | null | undefined): number {
    if (!key) return 2;
    return key === topicKey(front) ? 0 : 1;
}

/**
 * The Active Context with the block of a topic first among its blocks (when it has one; else as it is). The blocks are found by
 * their delimiters, which no record inside can write (prompt-trust.ts neutralises look-alikes).
 */
export function withTopicFirst(content: string | null, topic: string | null | undefined, kind = "active-context"): string | null {
    if (!content || !topicKey(topic)) return content;
    const block = new RegExp(`<${DATA_BLOCK_TAG} kind="${kind}"(?: label="([^"]*)")?>\\n[\\s\\S]*?\\n</${DATA_BLOCK_TAG}>`, "gu");
    const found = [...content.matchAll(block)];
    const label = topicLabel(topic!);
    const at = found.findIndex((match) => match[1] !== undefined && topicKey(match[1]) === topicKey(label));
    if (at <= 0) return content;
    const start = found[0]!.index!, last = found.at(-1)!, end = last.index! + last[0].length;
    const blocks = found.map((match) => match[0]);
    const reordered = [blocks[at]!, ...blocks.filter((_, index) => index !== at)];
    return content.slice(0, start) + reordered.join("\n\n") + content.slice(end);
}

/**
 * 0.9.56 (T47, the gestalt switch): the view that clearly has the Character's way of seeing in a mix (the views mixed into a
 * reply, gestalt.ts mixOf): one with more than half of it, so that no other view, the one it was in included, has as much; null
 * when no view has (a mix between views does not switch, and a view at the border does not go back and forth).
 */
export function clearlyWonView(mix: ViewMix | null): string | null {
    return mix?.views.find((view) => view.share > 0.5)?.id ?? null;
}
