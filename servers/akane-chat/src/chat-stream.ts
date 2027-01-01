// v0.8.10.9: live speech from a Character (speech.* frames, in memory only) shown in the browser as it is typed.
// Frames come from another process and are untrusted: only plain text is relayed (never the Character's HTML),
// the speaker is always the sending instance, and every field is type-checked (the short ones bounded; the text is whole:
// v0.8.22.108, T87 — until then it was cut at 256 Ki characters while it was typed).

export type ChatStreamEvent = {
    type: "start" | "delta" | "presentation" | "retry" | "error" | "cancel";
    speakerId: string; speakerName: string; generationId: string;
    /** Speech text so far (presentation), the added text (delta), or the error message (error). */
    text: string; revealed: number; mode: string; timestamp: string;
    /** v0.8.13.56: how many times the typed text was taken back (erased to fix it); a higher edit may show less. */
    edit?: number;
    /** v0.8.23.18 (T130), error only: the AI service refused the remark for its content (the screen says so, not the service's message). */
    refused?: true;
    /** T346, retry only: it waits until then (ISO) for a limit of the AI service, and goes on by itself. */
    waitUntil?: string;
    /** T346: a retry waits for, or an error comes from, an AI service that cannot answer for the moment (not a limit of use). */
    busy?: true;
    /** T346: an error because the AI service takes less in one request than the reply needs. */
    tooLarge?: true;
    /** T346, error only: the AI service's limit of use that failed it, and when it is back. */
    limit?: StreamLimit;
};
export type StreamLimit = { span: "minute" | "day"; until: string; service: "google" | "openrouter" | "" };

const MAX_PRESENTATIONS = 64;
const FRAME_TYPES: Record<string, ChatStreamEvent["type"]> = {
    "speech.start": "start", "speech.delta": "delta", "speech.presentation": "presentation",
    "speech.retry": "retry", "speech.error": "error", "speech.cancel": "cancel",
};
const shortText = (value: unknown, max: number): string => typeof value === "string" ? value.slice(0, max) : "";
const wholeText = (value: unknown): string => typeof value === "string" ? value : "";

/** Maps a speech.* frame to the browser's chat-stream event, or null when the frame is not usable. */
export function speechStreamEvent(instanceId: string, frameType: string, envelope: { occurredAt?: unknown; payload?: unknown }, registeredName?: string): ChatStreamEvent | null {
    const type = FRAME_TYPES[frameType];
    const payload = envelope.payload && typeof envelope.payload === "object" ? envelope.payload as Record<string, unknown> : {};
    const generationId = shortText(payload.generationId, 200);
    if (!type || !generationId) return null;
    const timestamp = shortText(type === "start" ? payload.processingStartedAt : envelope.occurredAt, 64) || new Date().toISOString();
    return {
        type, speakerId: instanceId, generationId, timestamp,
        speakerName: shortText(payload.speakerName, 200).trim() || registeredName || instanceId,
        text: wholeText(type === "error" ? payload.message : payload.text),
        revealed: frameRevealed(payload),
        mode: shortText(payload.mode, 20),
        ...frameEdit(type, payload),
        ...(type === "error" ? frameRefusal(payload) : {}),
        ...frameLimit(type, payload),
        ...frameBusy(type, payload),
    };
}
/** How much of the text is revealed (a whole number of 0 or more; 0 otherwise). */
function frameRevealed(payload: Record<string, unknown>): number {
    return Number.isSafeInteger(payload.revealed) && Number(payload.revealed) >= 0 ? Number(payload.revealed) : 0;
}
/** What an error says of why, as true or not at all: the service refused the content (v0.8.23.18), or the size of the request (T346). */
function frameRefusal(payload: Record<string, unknown>): { refused?: true; tooLarge?: true } {
    return { ...(payload.refused === true ? { refused: true as const } : {}), ...(payload.tooLarge === true ? { tooLarge: true as const } : {}) };
}
/** T346: a retry or an error because the AI service is busy. */
function frameBusy(type: ChatStreamEvent["type"], payload: Record<string, unknown>): { busy?: true } {
    return (type === "retry" || type === "error") && payload.busy === true ? { busy: true } : {};
}
/** T346: until when a retry waits, and the limit that failed a speech; a frame that does not say a time says neither. */
function frameLimit(type: ChatStreamEvent["type"], payload: Record<string, unknown>): { waitUntil?: string; limit?: StreamLimit } {
    if (type === "retry") { const waitUntil = frameTime(payload.waitUntil); return waitUntil ? { waitUntil } : {}; }
    const limit = type === "error" && payload.limit && typeof payload.limit === "object" ? payload.limit as Record<string, unknown> : {};
    const until = frameTime(limit.until), { span, service } = limit;
    if (!until || (span !== "minute" && span !== "day")) return {};
    return { limit: { span, until, service: service === "google" || service === "openrouter" ? service : "" } };
}
function frameTime(value: unknown): string | null {
    const at = typeof value === "string" ? Date.parse(value) : NaN;
    return Number.isNaN(at) ? null : new Date(at).toISOString();
}
/** v0.8.13.56: a presentation's edit count (1 to 1000), when it has one. */
function frameEdit(type: ChatStreamEvent["type"], payload: Record<string, unknown>): { edit?: number } {
    return type === "presentation" && Number.isSafeInteger(payload.edit) && Number(payload.edit) > 0 && Number(payload.edit) <= 1000 ? { edit: Number(payload.edit) } : {};
}

/** The text of a speech after a frame: `same` is the speech so far when the frame is of the same speech. */
function textAfter(event: ChatStreamEvent, same: ChatStreamEvent | undefined): string {
    if (event.type === "presentation") return event.text;
    if (event.type === "delta") return (same ? same.text : "") + event.text;
    return event.type === "retry" || !same ? "" : same.text;
}

/** The latest in-progress speech per chat and Character, and how the latest one failed (T346), so a page opened later can show it too. */
export class SpeechPresentations {
    private readonly items = new Map<string, ChatStreamEvent & { chatId: string }>();
    /** The failures, each until its speaker's next speech begins or is committed; `at`: when it came, by this program's clock (the messages' too). */
    private readonly failed = new Map<string, { chatId: string; at: number; event: ChatStreamEvent }>();
    record(chatId: string, event: ChatStreamEvent): void {
        const key = `${chatId}\u0000${event.speakerId}`;
        const current = this.items.get(key);
        const same = current?.generationId === event.generationId ? current : undefined;
        if (event.type === "error" && (same || !current)) this.failed.set(key, { chatId, at: Date.now(), event });
        if (event.type === "error" || event.type === "cancel") { if (same) this.items.delete(key); return; }
        this.failed.delete(key);
        this.items.delete(key);
        // The name and start time come from speech.start; later frames of the same speech do not carry them.
        this.items.set(key, { ...event, chatId, type: "presentation", text: textAfter(event, same), ...(same ? { speakerName: same.speakerName, timestamp: same.timestamp } : {}),
            revealed: event.type === "presentation" ? event.revealed : same ? same.revealed : 0 });
        while (this.items.size > MAX_PRESENTATIONS) this.items.delete(this.items.keys().next().value!);
    }
    /** The committed message replaces the in-progress one. */
    committed(chatId: string, speakerId: string, generationId: string | undefined): void {
        const key = `${chatId}\u0000${speakerId}`;
        this.failed.delete(key);
        if (generationId && this.items.get(key)?.generationId === generationId) this.items.delete(key);
    }
    /**
     * v0.8.10.9.1: the Character's connection ended (it was stopped, e.g. turned into a book, or it crashed) in the
     * middle of a speech, so no commit / cancel will come. Its unfinished speeches are dropped and returned.
     */
    dropSpeaker(speakerId: string): Array<{ chatId: string; generationId: string }> {
        const dropped: Array<{ chatId: string; generationId: string }> = [];
        for (const [key, item] of this.items) if (item.speakerId === speakerId) { dropped.push({ chatId: item.chatId, generationId: item.generationId }); this.items.delete(key); }
        return dropped;
    }
    list(chatId: string, participantIds: readonly string[]): ChatStreamEvent[] {
        return [...this.items.values()].filter((item) => item.chatId === chatId && participantIds.includes(item.speakerId))
            .map(({ chatId: _chatId, ...event }) => event);
    }
    /**
     * T346: the failures of a chat that left its user without an answer: nothing was said after the user's last message (or in the whole chat).
     * With a Character's words last there is nothing the user waits for: a page opened later is not told of a failure to add to them (it stays in Recent errors).
     */
    failures(chatId: string, participantIds: readonly string[], last: { timestamp: string; byUser: boolean } | null): ChatStreamEvent[] {
        if (last && !last.byUser) return [];
        return [...this.failed.values()].filter((item) => item.chatId === chatId && participantIds.includes(item.event.speakerId) && (!last || item.at >= Date.parse(last.timestamp)))
            .map((item) => item.event);
    }
}
