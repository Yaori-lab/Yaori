/**
 * v0.8.15.96: in a venue's thread the Character does not think about every note as it comes
 * (no need to read and answer every time; speaking once after the other side has settled and been silent for 3 minutes or more is enough).
 * Each new note of others (re)starts the thread's wait; once nobody else has written for the quiet span (3 minutes until v0.8.15.120), the
 * thread is thought about once, with everything that came meanwhile. A note addressed to the Character waits the same.
 * The wait counts from the newest note of others by its own time, so a thread read late (catching up) whose notes are
 * already quiet is thought about at once. Local and public servers alike.
 * v0.8.15.121 (the 3-minute wait becomes a random 1 to 5 minutes, as 3 minutes every time looks mechanical):
 * the quiet span is drawn evenly between VENUE_QUIET_MIN_MS (1 minute) and VENUE_QUIET_MAX_MS (5 minutes). Decided:
 * the random value is drawn once per utterance, as the seconds until the next one, not on every turn of the loop —
 * so a thread's span is drawn once and kept: drawn when the Character speaks there (its own note comes back: spoke()),
 * or at the thread's first wait, and used for every wait until it speaks there again (a new note of others restarts
 * the wait with the same span). An expired or disconnected thread forgets its span with its wait (cancel()).
 */
import type { ChatId } from "../types.ts";

export const VENUE_QUIET_MIN_MS = 60 * 1000;
export const VENUE_QUIET_MAX_MS = 5 * 60 * 1000;
/** A quiet span between the two, evenly (`random`: 0 ≤ r < 1). */
export function venueQuietSpan(random: () => number = Math.random): number {
    const r = random();
    const unit = Number.isFinite(r) ? Math.min(Math.max(r, 0), 1 - Number.EPSILON) : 0.5; // never outside the range
    return VENUE_QUIET_MIN_MS + Math.floor(unit * (VENUE_QUIET_MAX_MS - VENUE_QUIET_MIN_MS));
}

export type QuietWakerOptions = {
    characterId: string;
    /** Thinks about the chat once (the caller reads its history then). */
    wake: (chatId: ChatId) => Promise<void>;
    /** A fixed quiet span (tests); otherwise venueQuietSpan(random) for each wait. */
    quietMs?: number;
    random?: () => number;
    now?: () => number;
    setTimer?: (callback: () => void, ms: number) => { unref?: () => void } | unknown;
    clearTimer?: (timer: unknown) => void;
};

export class VenueQuietWaker {
    private readonly timers = new Map<ChatId, unknown>();
    /** v0.8.15.121: each thread's quiet span, fixed until the Character speaks there again. */
    private readonly spans = new Map<ChatId, number>();
    private readonly options: QuietWakerOptions;
    constructor(options: QuietWakerOptions) { this.options = options; }

    /**
     * The ms to wait from now: the quiet span after the newest note of others (0 when that is already past).
     * v0.8.15.110: given that note's time (ms; NaN when it cannot be read: the full wait) instead of the history.
     * v0.8.15.121: `quietMs` is the thread's span (spanFor); without it, one drawn now (or the fixed one of the options).
     */
    delayFor(othersAt: number, quietMs = this.drawSpan()): number {
        if (!Number.isFinite(othersAt)) return quietMs;
        const now = (this.options.now ?? Date.now)();
        return Math.min(quietMs, Math.max(0, othersAt + quietMs - now));
    }

    private drawSpan(): number { return this.options.quietMs ?? venueQuietSpan(this.options.random); }
    /** v0.8.15.121: the thread's span — the one drawn when it last spoke there (or at its first wait), kept until it speaks again. */
    spanFor(chatId: ChatId): number {
        let span = this.spans.get(chatId);
        if (span === undefined) { span = this.drawSpan(); this.spans.set(chatId, span); }
        return span;
    }
    /** v0.8.15.121: the Character spoke in the thread (its own note came back): the span until its next note is drawn now. */
    spoke(chatId: ChatId): void { this.spans.set(chatId, this.drawSpan()); }

    /** A thread got notes of others: its wait starts again (`othersAt`: the newest of them, venue-threads.ts VenueThreadWake). */
    schedule(chatId: ChatId, othersAt: number | null): void {
        this.clearTimer(chatId);
        // v0.8.15.99: nothing new of others (its own new note come back from the timeline): nothing to think about.
        if (othersAt === null) return;
        const timer = (this.options.setTimer ?? setTimeout)(() => {
            this.timers.delete(chatId);
            this.options.wake(chatId).catch((error: unknown) => console.error(`[ERROR] [Venue] thinking about ${chatId} after it went quiet failed: ${error instanceof Error ? error.message : String(error)}`));
        }, this.delayFor(othersAt, this.spanFor(chatId)));
        (timer as { unref?: () => void } | null)?.unref?.();
        this.timers.set(chatId, timer);
    }

    /** The thread is no longer current (expired, disconnected): its wait and its span are forgotten. */
    cancel(chatId: ChatId): void {
        this.clearTimer(chatId);
        this.spans.delete(chatId);
    }
    private clearTimer(chatId: ChatId): void {
        const timer = this.timers.get(chatId);
        if (timer === undefined) return;
        (this.options.clearTimer ?? ((value: unknown) => clearTimeout(value as ReturnType<typeof setTimeout>)))(timer);
        this.timers.delete(chatId);
    }

    get waiting(): number { return this.timers.size; }
}
