/**
 * T297 (a Character asked to stop while it was speaking or thinking did not stop, nor did stop-all): the program
 * waited for every model call of the reply under way, each up to its idle time-out (900 s by default), and the reply went on to
 * ask the next model after the stop. Once the program is stopping (stopModelCalls, called by its shutdown), every call of an AI
 * model under way is given up and none is begun any more: the calls of model-router.ts and the Embeddings of embedding-client.ts
 * (memories being organized too). The error is an abort, so a route does not go on to its next model.
 * A reply already written is not a model call: it is still sent (chat.ts hurrySpeechTyping).
 * Each thread has its own: a worker of Semantic Knowledge is told by its channel (semantic-knowledge-workers.ts).
 */
const stopping = new AbortController();
export class ModelCallsStoppedError extends Error {
    constructor() { super("this program is stopping, so the AI model is not asked."); this.name = "AbortError"; }
}
export function stopModelCalls(): void { stopping.abort(); }
/** Aborted once the program is stopping. */
export function modelCallsStopping(): AbortSignal { return stopping.signal; }
