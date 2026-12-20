/** Server-owned admitted conversation requests, not browser tab focus or recent-message timestamps. */
export class ChatActivityRegistry {
    private readonly requests = new Map<symbol, { chatId: string; participants: Set<string> }>();
    private readonly currentParticipants: (chatId: string) => readonly string[];
    private readonly changed: () => void;
    constructor(currentParticipants: (chatId: string) => readonly string[], changed: () => void = () => {}) {
        this.currentParticipants = currentParticipants; this.changed = changed;
    }
    begin(chatId: string): () => void {
        const token = Symbol(chatId);
        this.requests.set(token, { chatId, participants: new Set(this.currentParticipants(chatId)) });
        this.changed();
        let released = false;
        return () => { if (!released) { released = true; this.requests.delete(token); this.changed(); } };
    }
    isBusy(characterId: string): boolean {
        for (const request of this.requests.values()) {
            // Preserve admitted participants, and include members added during the request.
            if (request.participants.has(characterId) || this.currentParticipants(request.chatId).includes(characterId)) return true;
        }
        return false;
    }
    get size(): number { return this.requests.size; }
}
