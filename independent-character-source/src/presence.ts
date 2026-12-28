/**
 * T301: what the Character is doing now, as Akane Chat shows it with the coloured dot on its icon. One state at a time: asleep
 * comes first (answering in its sleep is not a conversation; woken, it is no longer asleep: sleep-clock.ts), then a conversation
 * (it is making a reply: from reading the chat to the end of its utterance, also when spoken to during its own research), then
 * its own research, then free to talk. A reply over, it is free again: the ten minutes after the last message that keep it awake
 * at night (sleep-clock.ts conversing) are not a conversation for the dot. Being a book or in maintenance is not reported here:
 * the Character's process has stopped then, and Akane Chat sees it from the connection.
 */
export type CharacterPresence = "asleep" | "talking" | "research" | "free";
export function characterPresence(now: { asleep: boolean; replying: boolean; researching: boolean }): CharacterPresence {
    if (now.asleep) return "asleep";
    if (now.replying) return "talking";
    if (now.researching) return "research";
    return "free";
}
