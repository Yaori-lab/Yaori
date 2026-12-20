/** FIFO exclusion only: no model, ranking, participant selection or group-turn limit. */
export class ChatSpeechQueue {
    private readonly tails = new Map<string, Promise<void>>();
    private readonly pending = new Set<Promise<unknown>>();
    private stopped = false;

    enqueue<T>(chatId: string, work: () => Promise<T>): Promise<T | undefined> {
        if (this.stopped) return Promise.resolve(undefined);
        const previous = this.tails.get(chatId) ?? Promise.resolve();
        const result = previous.then(() => this.stopped ? undefined : work());
        const settled = result.then(() => undefined, () => undefined);
        this.tails.set(chatId, settled);
        this.pending.add(settled);
        void settled.then(() => {
            this.pending.delete(settled);
            if (this.tails.get(chatId) === settled) this.tails.delete(chatId);
        });
        return result;
    }
    stop(): void { this.stopped = true; }
    async drain(): Promise<void> {
        while (this.pending.size) await Promise.all([...this.pending]);
    }
    get size(): number { return this.pending.size; }
}
