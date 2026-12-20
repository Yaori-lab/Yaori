import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { startedProcessEnv } from "./console-windows.ts";
import { ERROR_TAG, WARN_TAG } from "./console-log-format.ts";

/**
 * T169 (the memory settling: [Settle memories] beside Long-term Memory's [View] in the editor of a Character that is a book):
 * the Character's own program (its src/memory-settle-entry.ts, run in its folder with its .env; this program's own .env values
 * never reach it: startedProcessEnv, as for every process started here) makes the vectors still missing of its long-term
 * memories, episodes and pictures. What the program writes (its console) goes to this program's log, a line each, under
 * [MemorySettle <Character ID>]: the Character's own console log is not begun again by it. This program holds the folder (the edit session) while it
 * runs and keeps what it tells (the IPC channel) for the editor to show: done of total, then the end. One run per Character.
 * When the edit session ends (the editor closed: `stop`, waited for before the folder is let go; or fallen silent: `held` is asked at
 * each message), the run is asked to stop between its requests (a message on the channel: the same on every OS).
 */
export class MemorySettleError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
export type MemorySettleState =
    | { state: "idle" }
    | { state: "running"; done: number; total: number | null }
    | { state: "finished"; done: number; total: number; failures: string[] }
    | { state: "failed"; error: string };
type Run = { child: ChildProcess; state: MemorySettleState; ended: Promise<void> };

/** What the entry tells; anything else is left out. */
type Told = { done?: unknown; total?: unknown; finished?: { done?: unknown; total?: unknown; failures?: unknown }; error?: unknown };
const countOf = (value: unknown): number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;

export const MEMORY_SETTLE_ENTRY = path.join("src", "memory-settle-entry.ts");

/** What a started program writes, given on a line each (the last one too, when it ends without a line end). */
/**
 * T178: a line the settling wrote on its standard error, in this log at its own level: the program tags each line (WARN_TAG /
 * ERROR_TAG, memory-settle-entry.ts); a line without a tag (one Node.js wrote itself) is an error, as before.
 */
function sayErrorLine(characterId: string, line: string): void {
    if (line.startsWith(WARN_TAG)) console.warn(`[MemorySettle ${characterId}] ${line.slice(WARN_TAG.length)}`);
    else console.error(`[MemorySettle ${characterId}] ${line.startsWith(ERROR_TAG) ? line.slice(ERROR_TAG.length) : line}`);
}
function logLines(stream: NodeJS.ReadableStream | null, write: (line: string) => void): void {
    if (!stream) return;
    let rest = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk: string) => {
        const lines = (rest + chunk).split(/\r?\n/u);
        rest = lines.pop()!;
        for (const line of lines) if (line.trim()) write(line);
    });
    stream.on("end", () => { if (rest.trim()) write(rest); });
}

export function createMemorySettle({ held, node = process.execPath, spawnImpl = spawn }: { held: (characterId: string) => boolean; node?: string; spawnImpl?: typeof spawn }) {
    const runs = new Map<string, Run>();

    /** The next state from one message of the run. */
    function stateAfter(told: Told, before: MemorySettleState): MemorySettleState {
        if (told.finished) return { state: "finished", done: countOf(told.finished.done), total: countOf(told.finished.total), failures: Array.isArray(told.finished.failures) ? told.finished.failures.map(String) : [] };
        if (told.error !== undefined) return { state: "failed", error: String(told.error) };
        if (before.state !== "running") return before;
        return { state: "running", done: countOf(told.done), total: countOf(told.total) };
    }
    /** The state when the run's process has ended (one that ended without saying how is an error with its exit code). */
    function stateAtEnd(before: MemorySettleState, code: number | null, signal: string | null): MemorySettleState {
        if (before.state !== "running") return before;
        return { state: "failed", error: `The Character's program ended (${signal ?? `exit code ${code}`}) before the memories were settled.` };
    }

    /** Starts the run in the Character's folder; refused while one runs, or when the folder has no such program. */
    /** T175: the Character's version (from its record) is given to the program, for its heartbeat to AI Model Activity. */
    function start(characterId: string, { directory, characterVersion }: { directory: string; characterVersion: string }): MemorySettleState {
        if (runs.get(characterId)?.state.state === "running") throw new MemorySettleError(409, "settling", "The memories are being settled.");
        if (!existsSync(path.join(directory, MEMORY_SETTLE_ENTRY))) throw new MemorySettleError(409, "noProgram", `This Character's program has no ${MEMORY_SETTLE_ENTRY}; update it first.`);
        const child = spawnImpl(node, ["--env-file=.env", MEMORY_SETTLE_ENTRY, characterVersion], { cwd: directory, env: startedProcessEnv(), stdio: ["ignore", "pipe", "pipe", "ipc"], windowsHide: true });
        logLines(child.stdout, (line) => console.log(`[MemorySettle ${characterId}] ${line}`));
        logLines(child.stderr, (line) => sayErrorLine(characterId, line));
        const run: Run = { child, state: { state: "running", done: 0, total: null }, ended: Promise.resolve() };
        run.ended = new Promise((resolve) => {
            child.on("message", (told) => {
                if (told && typeof told === "object") run.state = stateAfter(told as Told, run.state);
                if (!held(characterId)) askToStop(run);
            });
            child.on("error", (error) => { run.state = { state: "failed", error: `The Character's program could not be started: ${error.message}` }; resolve(); });
            child.on("exit", (code, signal) => { run.state = stateAtEnd(run.state, code, signal); resolve(); });
        });
        runs.set(characterId, run);
        return run.state;
    }
    function askToStop(run: Run): void {
        if (run.state.state === "running" && run.child.connected) run.child.send({ stop: true });
    }
    /** What the editor shows: the run under way, or how the last one ended. */
    function status(characterId: string): MemorySettleState {
        return runs.get(characterId)?.state ?? { state: "idle" };
    }
    /** The run asked to stop between its requests and waited for; nothing when none runs. The last state is forgotten. */
    async function stop(characterId: string): Promise<void> {
        const run = runs.get(characterId);
        if (!run) return;
        askToStop(run);
        await run.ended;
        runs.delete(characterId);
    }
    async function stopAll(): Promise<void> {
        await Promise.all([...runs.keys()].map((characterId) => stop(characterId)));
    }
    return { start, status, stop, stopAll };
}
