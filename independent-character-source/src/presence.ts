/**
 * T301: what the Character is doing now, as Akane Chat shows it with the coloured dot on its icon. One state at a time: asleep
 * comes first (answering in its sleep is not a conversation; woken, it is no longer asleep: sleep-clock.ts), then a conversation
 * (spoken to during its own research), then its own research, then free to talk. Being a book or in maintenance is not reported
 * here: the Character's process has stopped then, and Akane Chat sees it from the connection.
 */
export type CharacterPresence = "asleep" | "talking" | "research" | "free";
export function characterPresence(now: { asleep: boolean; conversing: boolean; researching: boolean }): CharacterPresence {
    if (now.asleep) return "asleep";
    if (now.conversing) return "talking";
    if (now.researching) return "research";
    return "free";
}
