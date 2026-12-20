/**
 * v0.8.19.11 (the conversation with the image model was not shown in LLM Activity): a picture drawn in Talking with
 * the image model (v0.8.19.8) is recorded in LLM Activity as a call of "Akane Chat" (not a Character; its ID `akane-chat`),
 * purpose image_generation, the image model's provider and id, as a Character's picture is (v0.8.15.175). It is sent as the
 * Characters send theirs (LLM Activity's /api/heartbeat and /api/telemetry, external-telemetry.ts); when LLM Activity is not
 * running, nothing is recorded and the picture is drawn all the same.
 * v0.8.19.46 (with a local image model the bar of LLM Activity rose for the first one or two minutes,
 * then vanished while the GPU drew for about five more, and only flashed at the end): LLM Activity takes a Character whose heartbeat
 * is older than its heartbeatTimeoutMs (90 s) for stopped and hides its running calls (v0.8.15.8). The heartbeat was sent only when
 * the drawing began; it is sent every IMAGE_CHAT_HEARTBEAT_MS while a drawing runs, as a Character sends its own (every 30 s).
 */
import { randomUUID } from "node:crypto";
import type { ImageCallRecorder } from "./image-generation.ts";

export const IMAGE_CHAT_ACTIVITY_ID = "akane-chat";
export const IMAGE_CHAT_ACTIVITY_NAME = "Akane Chat";
export const IMAGE_CHAT_HEARTBEAT_MS = 30_000; // v0.8.19.46: as IC-Source's config/settings.json llmActivity.heartbeatIntervalMs

type Post = (path: string, body: Record<string, unknown>) => Promise<void>;
type Call = { requestId: string; provider: string; modelId: string; startedAt: number };

/**
 * The recorder given to drawImage; `post` sends to LLM Activity (null: LLM Activity has no port). T189 (audit 0.8.23.52 MA-03,
 * MA-04): also of the test pictures (Akane Chat's settings, Heaven's Door's creation and a stopped Character: the same file there)
 * and, `purpose` connection_check, of what a check of a key or of a router's model generates (api-key-check.ts).
 */
export function imageChatRecorder(post: Post | null, version: string, now: () => number = Date.now, who: { id: string; name: string } = { id: IMAGE_CHAT_ACTIVITY_ID, name: IMAGE_CHAT_ACTIVITY_NAME }, heartbeatEveryMs: number = IMAGE_CHAT_HEARTBEAT_MS, purpose = "image_generation"): ImageCallRecorder {
    // v0.8.19.19: an image partner's picture is recorded under the partner's own ID and name (image-partners.ts)
    const IMAGE_CHAT_ACTIVITY_ID = who.id, IMAGE_CHAT_ACTIVITY_NAME = who.name;
    const send = (path: string, body: Record<string, unknown>) => { if (post) void post(path, body).catch(() => undefined); };
    const heartbeat = (at: number) => send("/api/heartbeat", { characterId: IMAGE_CHAT_ACTIVITY_ID, characterName: IMAGE_CHAT_ACTIVITY_NAME, characterPort: null, characterVersion: version, sentAt: new Date(at).toISOString() });
    // v0.8.19.46: the heartbeat goes on while any drawing of this recorder runs; it stops when the last one finishes
    const running = new Set<Call>();
    let beat: NodeJS.Timeout | null = null; // v0.8.19.47: as the other timers (ReturnType<typeof setInterval> was a new tsc error in 0.8.19.46)
    return {
        begin(provider, modelId) {
            const call: Call = { requestId: randomUUID(), provider, modelId, startedAt: now() };
            heartbeat(call.startedAt);
            running.add(call);
            if (post && !beat) { beat = setInterval(() => heartbeat(now()), heartbeatEveryMs); beat.unref?.(); }
            send("/api/telemetry", { eventType: "started", characterId: IMAGE_CHAT_ACTIVITY_ID, purpose, provider, modelId, requestId: call.requestId,
                startedAt: new Date(call.startedAt).toISOString(), completedAt: null, duration: null, status: "in_progress", inputTokens: null, outputTokens: null, fallbackIndex: 0 });
            return call;
        },
        finish(callId, status, usage) {
            const call = callId as Call | null;
            if (!call) return;
            running.delete(call);
            if (!running.size && beat) { clearInterval(beat); beat = null; }
            const completedAt = now(), completed = status === "completed";
            send("/api/telemetry", { eventType: completed ? "completed" : "failed", characterId: IMAGE_CHAT_ACTIVITY_ID, purpose, provider: call.provider, modelId: call.modelId,
                requestId: call.requestId, startedAt: new Date(call.startedAt).toISOString(), completedAt: new Date(completedAt).toISOString(), duration: Math.max(0, completedAt - call.startedAt),
                status: completed ? "completed" : "failed", inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, fallbackIndex: 0 });
        },
    };
}

/** Sending to LLM Activity on this PC (its port from its settings), with a short wait. */
export function llmActivityPost(port: number | null, fetchImpl: typeof fetch = fetch): Post | null {
    if (!port) return null;
    return async (path, body) => {
        await fetchImpl(`http://127.0.0.1:${port}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(3000) });
    };
}
