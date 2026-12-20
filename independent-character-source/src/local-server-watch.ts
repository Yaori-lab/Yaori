/**
 * v0.8.19.209 (a local AI model is local, so what its server is doing can be seen as it works: a call acts on that state
 * instead of being cut by a clock alone, and the check of the state has a time-out of its own): the watch of a local server
 * while a call to it waits for its answer.
 *
 * Two things are watched.
 * - What the server says of the request. A server of this product (the load balancer llm-balancer.js, the image server
 *   image-server.js) that is asked with the header `x-yaori-status: 1` sends "102 Processing" with `x-yaori-state` every
 *   10 seconds until its answer begins: `waiting; ahead=2` (in its queue), `running` (given to an AI model's server),
 *   `loading; model=…` (the image model is being loaded), `drawing; picture=1/2; step=5/20`. The caller's own limit (an AI
 *   model's idleTimeoutSeconds, an image model's timeoutSeconds: each set in its model's details) counts only the time
 *   without progress: waiting in a queue is not counted, and a picture whose steps go on is not cut.
 * - Whether the server is there at all. When nothing was heard for QUIET_MS (no byte of the answer, no state), the server is
 *   asked (GET {baseUrl}/models, which every OpenAI-compatible server answers: Ollama, the load balancer, the image server),
 *   and the answer is waited for ASK_TIMEOUT_MS: the status check's time-out. GONE_AFTER questions in a row without an answer
 *   and the server is taken as gone (stopped, asleep, off the network): the call ends at once with LocalServerGoneError
 *   instead of waiting out the model's limit, and the next AI model of the route is tried as after any network failure.
 *
 * Nothing is asked while the answer flows or states arrive, so a PC on battery does no extra work for a call that goes well.
 * The same file in the Character's program, Akane Chat and Heaven's Door (image-generation.ts of each uses it).
 */

/** Nothing heard for this long: the server is asked whether it is there. */
export const QUIET_MS = 15_000;
/** How long the answer to that question is waited for (the status check's time-out). */
export const ASK_TIMEOUT_MS = 5_000;
/** After a question without an answer, when the next one is asked. */
export const ASK_AGAIN_MS = 5_000;
/** This many questions in a row without an answer: the server is taken as gone. */
export const GONE_AFTER = 3;

/** The local server did not answer the status check: a network failure (model-router.ts isTransientModelFailure takes a TypeError as one). */
export class LocalServerGoneError extends TypeError {
    readonly url: string;
    constructor(url: string, asked: number, timeoutMs: number) {
        super(`the local server did not answer ${asked} status checks in a row (${url}, ${Math.round(timeoutMs / 1000)} s each): it is taken as stopped or unreachable`);
        this.name = "LocalServerGoneError";
        this.url = url;
    }
}

/** What a server said of the request: its kind, and what tells progress apart (null: nothing does). */
export type ServerState = { kind: string; text: string; progress: string | null };

const STATE_TEXT = /^[\x20-\x7e]{1,200}$/u;
/** `x-yaori-state` as sent (one line of visible ASCII; anything else: null). `waiting…` always counts as progress; `drawing…` by its picture and step. */
export function parseServerState(header: unknown): ServerState | null {
    const text = typeof header === "string" ? header.trim() : "";
    if (!STATE_TEXT.test(text)) return null;
    const kind = /^[a-z]+/u.exec(text)?.[0] ?? "";
    if (!kind) return null;
    return { kind, text, progress: kind === "drawing" || kind === "loading" ? text : null };
}

type Timer = ReturnType<typeof setTimeout>;
export type WatchDeps = {
    /** The fetch the status check uses (the tests'); else the running program's fetch at that moment. */
    askImpl?: typeof fetch;
    quietMs?: number; askTimeoutMs?: number; askAgainMs?: number; goneAfter?: number;
    log?: (line: string) => void;
};
export type LocalWatch = { readonly signal: AbortSignal; heard(): void; stop(): void };

/** The Authorization header of a server that asks for a key (none: no header). */
function keyHeaders(key: string | undefined): Record<string, string> {
    return key ? { authorization: `Bearer ${key}` } : {};
}

/**
 * Watches the server at `liveUrl` until stop(): heard() is called for every sign of the call (a byte, a state); after
 * quietMs without one the server is asked, and after goneAfter questions without an answer `signal` is aborted with
 * LocalServerGoneError. Any HTTP answer counts as "there" (a server that asks for a key answers 401).
 */
export function watchLocalServer(liveUrl: string, key: string | undefined, deps: WatchDeps = {}): LocalWatch {
    const quietMs = deps.quietMs ?? QUIET_MS, askTimeoutMs = deps.askTimeoutMs ?? ASK_TIMEOUT_MS, askAgainMs = deps.askAgainMs ?? ASK_AGAIN_MS, goneAfter = deps.goneAfter ?? GONE_AFTER;
    const log = deps.log ?? ((line: string) => console.log(line));
    const gone = new AbortController();
    let timer: Timer | undefined, asking: AbortController | null = null, failures = 0, stopped = false;
    const arm = (ms: number): void => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => { void ask(); }, ms);
        (timer as { unref?: () => void }).unref?.();
    };
    const answered = (): void => {
        if (failures) log(`[LocalServerWatch] ${liveUrl} answers again`);
        failures = 0;
        arm(quietMs);
    };
    const unanswered = (): void => {
        failures += 1;
        log(`[LocalServerWatch] ${liveUrl} did not answer the status check within ${askTimeoutMs} ms (${failures} of ${goneAfter})`);
        if (failures < goneAfter) { arm(askAgainMs); return; }
        log(`[LocalServerWatch] ${liveUrl} is taken as stopped or unreachable; the call ends`);
        stop();
        gone.abort(new LocalServerGoneError(liveUrl, failures, askTimeoutMs));
    };
    async function ask(): Promise<void> {
        if (stopped) return;
        const mine = asking = new AbortController();
        const limit = setTimeout(() => mine.abort(), askTimeoutMs);
        let there = false;
        try {
            const response = await (deps.askImpl ?? globalThis.fetch)(liveUrl, { method: "GET", headers: keyHeaders(key), signal: mine.signal });
            there = true;
            try { await response.body?.cancel(); } catch { /* read or closed already */ }
        } catch { there = false; }
        finally { clearTimeout(limit); }
        if (stopped || asking !== mine) return;
        asking = null;
        if (there) answered(); else unanswered();
    }
    function stop(): void {
        stopped = true;
        if (timer) clearTimeout(timer);
        timer = undefined;
        asking?.abort();
        asking = null;
    }
    arm(quietMs);
    return {
        signal: gone.signal,
        heard: () => { if (!stopped) { failures = 0; arm(quietMs); } },
        stop,
    };
}

/** A fetch that may be told of each 1xx the server sends before its answer (image-generation.ts nodeHttpFetch): its status and its headers. */
export type InformedInit = RequestInit & { onInformation?: (status: number, headers?: Record<string, unknown>) => void };
export type WatchedCall = {
    /** {baseUrl}/models of the server (its liveness is asked there). */
    liveUrl: string;
    /** The server's key, when it asks for one. */
    key?: string;
    /** Called when the server says the request waits in its queue, and for a 1xx without a state (a load balancer before 0.8.19.209 sends those only while a request waits). */
    onWaiting?: () => void;
    /** Called with each state the server says. */
    onState?: (state: ServerState) => void;
    deps?: WatchDeps;
};

/** What a 1xx tells: the watch has heard the server; a state goes to onState, a wait in the queue (or a 1xx without a state) to onWaiting. */
function informed(watch: LocalWatch, call: WatchedCall, headers: Record<string, unknown> | undefined): void {
    watch.heard();
    const state = parseServerState(headers?.["x-yaori-state"]);
    if (state) call.onState?.(state);
    if (!state || state.kind === "waiting") call.onWaiting?.();
}

/** The answer with its body telling the watch of every chunk, and ending the watch when it ends, fails or is given up. */
function watchedAnswer(response: Response, watch: LocalWatch): Response {
    if (!response.body) { watch.stop(); return response; }
    const reader = response.body.getReader();
    const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
            try {
                const { done, value } = await reader.read();
                if (done) { watch.stop(); controller.close(); return; }
                watch.heard();
                controller.enqueue(value);
            } catch (error) {
                const reason = watch.signal.aborted ? watch.signal.reason : error;
                watch.stop();
                controller.error(reason);
            }
        },
        async cancel(reason) { watch.stop(); try { await reader.cancel(reason); } catch { /* closed already */ } },
    });
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

/**
 * One call to a local server, watched: it asks for the server's states (`x-yaori-status: 1`), ends with
 * LocalServerGoneError when the server stops answering the status check, and otherwise is the call `fetchImpl` makes.
 */
export async function watchedLocalFetch(fetchImpl: typeof fetch, url: string, init: InformedInit, call: WatchedCall): Promise<Response> {
    const watch = watchLocalServer(call.liveUrl, call.key, call.deps);
    const signal = init.signal ? AbortSignal.any([init.signal, watch.signal]) : watch.signal;
    init.signal?.addEventListener("abort", () => watch.stop(), { once: true }); // the caller gave the call up: nothing more is asked
    const headers = { ...(init.headers as Record<string, string> | undefined), "x-yaori-status": "1" };
    try {
        const response = await fetchImpl(url, { ...init, headers, signal, onInformation: (status, heads) => informed(watch, call, heads) } as InformedInit);
        watch.heard();
        return watchedAnswer(response, watch);
    } catch (error) {
        const reason = watch.signal.aborted ? watch.signal.reason : error;
        watch.stop();
        throw reason;
    }
}

/**
 * A limit on the time without progress (an image model's timeoutSeconds for a local image server): `signal` aborts with a
 * TimeoutError after `seconds` without progress(); a state counts as progress when the server says the request waits in its
 * queue, or when what it says of the work changed (another picture, another step, loading then drawing).
 */
export function progressLimit(seconds: number): { readonly signal: AbortSignal; onState(state: ServerState): void; stop(): void } {
    const controller = new AbortController();
    let timer: Timer | undefined, last: string | null = null;
    const arm = (): void => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => controller.abort(new DOMException(`no progress within ${seconds} seconds`, "TimeoutError")), seconds * 1000);
        (timer as { unref?: () => void }).unref?.();
    };
    arm();
    return {
        signal: controller.signal,
        onState(state) {
            if (state.kind !== "waiting" && (state.progress === null || state.progress === last)) return;
            last = state.progress;
            arm();
        },
        stop() { if (timer) clearTimeout(timer); timer = undefined; },
    };
}
