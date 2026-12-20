/**
 * v0.8.22.82 (R13; R04 and R27): a reason the Character gave in its own words, as it is kept: its spaces collapsed, never cut
 * by length (300 characters before). The one rule for every reason of its own (not speaking, a Speech Intent decision, a
 * reconsidered draft, a 1-to-1 silence, a deliberation and what it decided, an invitation). Null: none written.
 */
export function ownReason(value: unknown): string | null {
    if (typeof value !== "string") return null;
    return ownText(value) || null;
}

/**
 * v0.8.22.85 (T68, R13): anything the Character wrote in its own words (a reason, a note, a summary, a question, what it
 * looked at, a topic, a verdict's rationale, an interpretation; v0.8.22.87: and a message of the live conversation it attends to)
 * as it is kept: its spaces collapsed, never cut by length. The one rule; ownReason
 * is this rule for a reason that may be missing. Empty: nothing written.
 */
export function ownText(value: unknown): string {
    return String(value ?? "").replace(/\s+/gu, " ").trim();
}
