import type { ConversationStats, ImportMessage } from "./source.ts";

/**
 * One SillyTavern chat file is one Yaori chat (files are never merged, branches included). Its messages keep the
 * file's order and their SillyTavern dates. Imported history never goes back in time, so only a message that goes back
 * in time within the file (or has no readable date) gets the time just after the message before it (counted as
 * timestampAdjusted); a message without a readable date at the start takes the file's earliest readable date.
 */
export function orderConversationFile(messages: ImportMessage[], stats: ConversationStats): ImportMessage[] {
    const firstReadable = Math.min(...messages.map((message) => Date.parse(message.timestamp)).filter(Number.isFinite), Number.POSITIVE_INFINITY);
    const fallback = Number.isFinite(firstReadable) ? firstReadable : 0;
    const ids = new Set<string>();
    const result: ImportMessage[] = [];
    let previous = Number.NEGATIVE_INFINITY;
    for (const original of messages) {
        if (ids.has(original.id)) continue;
        ids.add(original.id);
        const message = { ...original };
        let at = Date.parse(message.timestamp);
        if (!Number.isFinite(at) || at < previous) {
            at = Number.isFinite(previous) ? previous + 1 : fallback;
            message.timestamp = new Date(at).toISOString();
            stats.timestampAdjusted += 1;
        }
        previous = at;
        result.push(message);
    }
    stats.messages = result.length;
    return result;
}
