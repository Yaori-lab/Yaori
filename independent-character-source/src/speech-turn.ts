import { AsyncLocalStorage } from "node:async_hooks";
import { noteTurnLetGo } from "./reply-timing.ts";

/**
 * T126 (Q53-A: a second message to the same Character waited until its reply to the first was typed and published): a wake of
 * a Character's Speech Intent holds the Character's turn until its reply is written. Then it lets the turn go: the next wake
 * prepares while the reply is typed and published (a reply in the same chat is written after that one is out: chat.ts).
 */
export class SpeechTurn {
    readonly released: Promise<void>;
    private resolve: () => void = () => undefined;
    constructor() { this.released = new Promise((resolve) => { this.resolve = resolve; }); }
    release(): void { this.resolve(); }
}

const turns = new AsyncLocalStorage<SpeechTurn>();

/** Runs one wake holding `turn`. */
export function inSpeechTurn<T>(turn: SpeechTurn, run: () => Promise<T>): Promise<T> {
    return turns.run(turn, run);
}

/** The reply of the current wake is written: the Character's turn is let go (nothing when no wake holds one). */
export function releaseSpeechTurn(): void {
    const turn = turns.getStore();
    if (!turn) return;
    noteTurnLetGo();
    turn.release();
}
