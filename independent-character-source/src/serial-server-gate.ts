/**
 * v0.8.15.159 (that approach was approved — for a server that answers one request at a time, the speech
 * comes first): a local LLM's server (Ollama and the like) works on one request at a time, so a background call (Active
 * Context, the memories' summaries, research) in front of Speech Intent or the speech made the Character wait for it
 * (tens of seconds a call on a mid-range GPU; with two or three of them, minutes). Here the calls of this
 * Character to one such server take turns: the speech's (Speech Intent, the speech) go first, and a background call that
 * is running when one comes is stopped and run again afterwards (its caller only sees it take longer). The cloud models
 * answer many requests at once, so they do not go through here: stopping a call would only cost its input again.
 *
 * Per Character process: two Characters on one server still share it as the server orders them.
 *
 * v0.8.15.160 (E159-01 of the efficiency review of v0.8.15.159): the turns are kept by the main thread for every thread of
 * the process. Research runs in the Semantic Knowledge worker (a thread of its own, with its own copy of this module): its
 * calls took turns of their own, so a speech never stopped them. A worker now asks the main thread for its turn through a
 * BroadcastChannel (acquire, grant, preempt, release, cancel); without an answer of the main thread (a worker started
 * alone, in a test) it takes its turns by itself as before.
 * v0.8.15.160 (ML159-01 / SA159-01): a call cancelled before it asks leaves nothing behind.
 * v0.8.15.161 (SA160-02 / ML160-01 / E160-01 of the reviews of v0.8.15.160): a worker that ends can no longer release its
 * turns, so they stayed taken and every later call to that server waited for ever: its owner gives them back
 * (`releaseThreadTurns`, from the worker's exit), and what that worker still sends afterwards is ignored. A worker that
 * gives up waiting for the main thread (5 seconds) cancels what it asked, so a late grant is not kept for nobody.
 * v0.8.15.164 (ML1631-01): the ended workers are remembered up to ENDED_THREADS_KEPT.
 * v0.8.15.160 (a priority of high, medium or low): three priorities (llm-call-telemetry.ts llmCallPriority): the waiting calls are
 * taken high, then medium, then low (each in the order they came); a high call stops a running medium or low one, as the
 * speech's calls did a background one.
 */
import { BroadcastChannel, isMainThread, threadId } from "node:worker_threads";
import type { LlmCallPriority } from "./llm-call-telemetry.ts";

export type ServerTurn = { signal: AbortSignal; preempted: () => boolean; release: () => void };

const RANK: Readonly<Record<LlmCallPriority, number>> = { high: 0, medium: 1, low: 2 };
type Waiter = { rank: number; grant: () => void };
type Running = { rank: number; controller: AbortController; preempted: boolean };
type Server = { running: Running | null; waiting: Waiter[] };

const servers = new Map<string, Server>();
const abortError = (signal?: AbortSignal): unknown => signal?.reason ?? new DOMException("The operation was aborted.", "AbortError");

function next(key: string, server: Server): void {
    if (server.running) return;
    const waiter = server.waiting.shift(); // kept in the order of their priority
    if (waiter) waiter.grant();
    else if (servers.get(key) === server) servers.delete(key);
}

/** The turn among this thread's calls (the main thread's, which also holds the workers' turns). */
function localTurn(key: string, priority: LlmCallPriority, signal?: AbortSignal): Promise<ServerTurn> {
    const rank = RANK[priority] ?? RANK.low;
    if (signal?.aborted) return Promise.reject(abortError(signal));
    let server = servers.get(key);
    if (!server) { server = { running: null, waiting: [] }; servers.set(key, server); }
    const target = server;
    return new Promise<ServerTurn>((resolve, reject) => {
        let waiter: Waiter | null = null;
        const onAbort = (): void => {
            if (waiter) target.waiting.splice(target.waiting.indexOf(waiter), 1);
            waiter = null;
            next(key, target);
            reject(abortError(signal));
        };
        const grant = (): void => {
            signal?.removeEventListener("abort", onAbort);
            waiter = null;
            const running: Running = { rank, controller: new AbortController(), preempted: false };
            target.running = running;
            let released = false;
            resolve({
                signal: running.controller.signal,
                preempted: () => running.preempted,
                release: () => {
                    if (released) return;
                    released = true;
                    if (target.running === running) target.running = null;
                    next(key, target);
                },
            });
        };
        if (!target.running && !target.waiting.length) { grant(); return; }
        waiter = { rank, grant };
        // Before every call of a lower priority (after those of its own, in the order they came).
        const lower = target.waiting.findIndex((item) => item.rank > rank);
        target.waiting.splice(lower < 0 ? target.waiting.length : lower, 0, waiter);
        const running = target.running;
        if (rank === RANK.high && running && running.rank > rank && !running.preempted) {
            running.preempted = true;
            running.controller.abort(new DOMException("Stopped for the speech; it is run again afterwards.", "AbortError"));
        }
        signal?.addEventListener("abort", onAbort, { once: true });
    });
}

// ---- the workers' turns, kept by the main thread ----
const CHANNEL = "akane-chat-serial-server-gate";
type BusMessage =
    | { type: "acquire"; id: string; key: string; priority: LlmCallPriority }
    | { type: "queued" | "grant" | "preempt" | "denied"; id: string; reason?: string }
    | { type: "release" | "cancel"; id: string };
/** How long a worker waits for the main thread to say it has its request (then it takes its turns by itself). */
export const MAIN_THREAD_ANSWER_MS = 5000;

let bus: BroadcastChannel | null = null;
let busUsers = 0;
const busHandlers = new Map<string, (message: BusMessage) => void>();
function channel(): BroadcastChannel {
    if (!bus) {
        bus = new BroadcastChannel(CHANNEL);
        bus.unref();
        bus.onmessage = (event: unknown) => {
            const message = (event as { data: BusMessage }).data;
            if (!message || typeof message.id !== "string") return;
            if (isMainThread) onMainMessage(message);
            else busHandlers.get(message.id)?.(message);
        };
    }
    return bus;
}
/** The channel keeps the thread alive only while a turn is asked for or held through it. */
function useBus(on: boolean): void {
    busUsers += on ? 1 : -1;
    if (busUsers > 0) channel().ref(); else channel().unref();
}

// Main thread: the turns of the workers' calls (by their id), each a turn of this thread's queue.
const remote = new Map<string, { cancel: AbortController; turn: ServerTurn | null }>();
/**
 * The workers that have ended (by their thread id): a request of theirs that comes late is not taken.
 * v0.8.15.164 (ML1631-01 of the memory review of v0.8.15.163.1): the most recent ENDED_THREADS_KEPT only, the oldest
 * forgotten first (the set grew with every worker that ever ended). A late request is one the worker posted before it
 * ended, already on its way: it comes right after the exit, never after a thousand other workers have ended. Thread ids
 * are never used again within a process, so a forgotten id cannot be taken for a new worker's.
 */
export const ENDED_THREADS_KEPT = 1024;
const endedThreads = new Set<number>();
const threadOf = (id: string): number => Number(id.slice(0, id.indexOf(":")));
function post(message: BusMessage): void { channel().postMessage(message); }
function forget(id: string): void {
    const entry = remote.get(id);
    if (!entry) return;
    remote.delete(id);
    useBus(false);
    if (entry.turn) entry.turn.release(); else entry.cancel.abort();
}
function onMainMessage(message: BusMessage): void {
    if (message.type === "acquire") {
        if (remote.has(message.id) || endedThreads.has(threadOf(message.id))) return;
        const entry = { cancel: new AbortController(), turn: null as ServerTurn | null };
        remote.set(message.id, entry);
        useBus(true);
        post({ type: "queued", id: message.id });
        localTurn(message.key, message.priority, entry.cancel.signal).then((turn) => {
            if (!remote.has(message.id)) { turn.release(); return; }
            entry.turn = turn;
            turn.signal.addEventListener("abort", () => post({ type: "preempt", id: message.id }), { once: true });
            post({ type: "grant", id: message.id });
        }, () => { if (remote.delete(message.id)) useBus(false); });
        return;
    }
    if (message.type === "release" || message.type === "cancel") forget(message.id);
}
if (isMainThread) channel();

/**
 * Main thread: the turns of a worker that has ended (its `threadId`, kept from when it started: an ended Worker's own
 * says -1), taken or asked for, are given back. Call it from the worker's "exit". Returns how many there were.
 */
export function releaseThreadTurns(thread: number): number {
    if (!isMainThread || !Number.isInteger(thread) || thread <= 0) return 0;
    endedThreads.delete(thread);
    endedThreads.add(thread);
    while (endedThreads.size > ENDED_THREADS_KEPT) endedThreads.delete(endedThreads.values().next().value!);
    const ids = [...remote.keys()].filter((id) => threadOf(id) === thread);
    for (const id of ids) forget(id);
    return ids.length;
}

let nextId = 0;
/** Worker thread: the turn asked of the main thread; null when the main thread does not answer (then a turn of its own). */
function remoteTurn(key: string, priority: LlmCallPriority, signal?: AbortSignal): Promise<ServerTurn | null> {
    if (signal?.aborted) return Promise.reject(abortError(signal));
    const id = `${threadId}:${++nextId}`;
    useBus(true);
    return new Promise<ServerTurn | null>((resolve, reject) => {
        const controller = new AbortController();
        let preempted = false, granted = false, done = false;
        const finish = (): void => { if (done) return; done = true; busHandlers.delete(id); signal?.removeEventListener("abort", onAbort); useBus(false); };
        // No answer: what was asked is cancelled (the main thread may take it late), and the turn is taken here.
        const silence = setTimeout(() => { post({ type: "cancel", id }); finish(); resolve(null); }, MAIN_THREAD_ANSWER_MS);
        const onAbort = (): void => { clearTimeout(silence); post({ type: "cancel", id }); finish(); reject(abortError(signal)); };
        busHandlers.set(id, (message) => {
            if (message.type === "queued") { clearTimeout(silence); return; }
            if (message.type === "preempt") {
                preempted = true;
                controller.abort(new DOMException("Stopped for the speech; it is run again afterwards.", "AbortError"));
                return;
            }
            if (message.type !== "grant" || granted) return;
            granted = true;
            clearTimeout(silence);
            signal?.removeEventListener("abort", onAbort);
            let released = false;
            resolve({
                signal: controller.signal,
                preempted: () => preempted,
                release: () => { if (released) return; released = true; post({ type: "release", id }); finish(); },
            });
        });
        signal?.addEventListener("abort", onAbort, { once: true });
        post({ type: "acquire", id, key, priority });
    });
}

/** The turn of one call to the server `key`; a high call stops a running medium or low one (of any thread). */
export async function serverTurn(key: string, priority: LlmCallPriority, signal?: AbortSignal): Promise<ServerTurn> {
    if (isMainThread) return localTurn(key, priority, signal);
    return (await remoteTurn(key, priority, signal)) ?? localTurn(key, priority, signal);
}

/** Tests only: how many ended workers are remembered. */
export function endedThreadCount(): number { return endedThreads.size; }

/** Tests only: the servers with a call running or waiting (this thread). */
export function busyServers(): string[] { return [...servers.keys()]; }
