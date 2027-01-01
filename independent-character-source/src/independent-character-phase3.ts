import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import {
    YAORI_INDEPENDENT_CHARACTER_PROTOCOL,
    authenticateIndependentCharacterRequest,
    resolveIndependentCharacterHandshakeConfig,
    characterInterfaceCodeOf,
    characterInterfaceError,
    independentCharacterErrorBody,
    independentCharacterJson,
    readIndependentCharacterJson,
} from "./independent-character-handshake.ts";
import type { StreamEvent } from "./types.ts";
import { placeWritten, writeFileDurable } from "./durable-file.ts";
import { storedCount, storedJson, storedOneOf, storedProblem, storedShape, storedTime } from "./stored-file.ts";

/** v0.8.15.86: the unsent bytes a stream reader may leave before its stream is closed (broadcast). */
const MAX_SSE_BUFFERED_BYTES = 4 * 1024 * 1024;

const STREAM_PATH = "/api/independent-character/v1/outbox/stream";
const ACK_PATH = "/api/independent-character/v1/outbox/ack";

type IndependentCharacterEventEnvelope = {
    protocol: typeof YAORI_INDEPENDENT_CHARACTER_PROTOCOL;
    eventId: string;
    type: string;
    occurredAt: string;
    instanceId: string;
    chatId?: string;
    turnId?: string;
    correlationId?: string;
    payload: Record<string, unknown>;
};

type DurableOutboxEvent = {
    sequence: number;
    envelope: IndependentCharacterEventEnvelope;
};

type OutboxState = {
    schemaVersion: 1;
    protocol: typeof YAORI_INDEPENDENT_CHARACTER_PROTOCOL;
    instanceId: string;
    lastSequence: number;
    durable: DurableOutboxEvent[];
};

/** v0.8.19.115: { deliberated: true } for a reply talked over first, else nothing. */
function deliberatedFlag(draft: { deliberated?: true }): { deliberated?: true } { return draft.deliberated === true ? { deliberated: true } : {}; }
export type IndependentCharacterSpeechCommitDraft = {
    chatId: string;
    turnId: string;
    generationId: string;
    speakerId: string;
    speakerName: string;
    processingStartedAt: string;
    speechIntentId?: string;
    modelId?: string;
    content: string;
    /** v0.8.15.170: the images the Character made with this utterance (placed in Akane Chat first; at most 8). */
    attachments?: readonly { id: string; name: string; mimeType: string; size: number }[];
    /** v0.8.19.115: the reply was talked over in the Character's mind first (only the flag: what was said inside stays the Character's). */
    deliberated?: true;
};

type SseClient = { response: ServerResponse };

/**
 * v0.8.22.26 (R10): the outbox's state as saveState writes it: the events not acknowledged yet, each with its number and its
 * envelope as it was sent (what a payload holds is the event's own, kept as it is), and the last number given.
 */
const STORED_OUTBOX = storedShape<OutboxState>({
    schemaVersion: storedOneOf(1), protocol: storedOneOf(YAORI_INDEPENDENT_CHARACTER_PROTOCOL), instanceId: "string", lastSequence: storedCount,
    durable: [{ sequence: storedCount, envelope: {
        protocol: storedOneOf(YAORI_INDEPENDENT_CHARACTER_PROTOCOL), eventId: "string", type: "string", occurredAt: storedTime, instanceId: "string",
        "chatId?": "string", "turnId?": "string", "correlationId?": "string", payload: {},
    } }],
});
/** The state of this instance's outbox (a state of another instance is not this one's to send). */
function storedOutbox(value: unknown, instanceId: string): OutboxState {
    const state = STORED_OUTBOX(value);
    if (state.instanceId !== instanceId) throw new Error(storedProblem("instanceId", "not this instance"));
    return state;
}

function initialState(instanceId: string): OutboxState {
    return { schemaVersion: 1, protocol: YAORI_INDEPENDENT_CHARACTER_PROTOCOL, instanceId, lastSequence: 0, durable: [] };
}

/**
 * v0.8.15.110 (SA109-02 of the static analysis of v0.8.15.109): the first durable event after a sequence, by
 * binary search (the list is in sequence order: appended with rising sequences, filtered by acknowledgement). The
 * replay looked from the front for each event, N(N+1)/2 comparisons for N events.
 */
export function firstAfter<T extends { sequence: number }>(list: readonly T[], after: number): T | undefined {
    let low = 0, high = list.length;
    while (low < high) { const middle = (low + high) >>> 1; if (list[middle]!.sequence > after) high = middle; else low = middle + 1; }
    return list[low];
}

export class IndependentCharacterPhase3Outbox {
    private readonly instanceId: string;
    private readonly rootDir: string;
    private readonly stateFile: string;
    private state: OutboxState;
    private loaded = false;
    private operationChain: Promise<void> = Promise.resolve();
    private readonly clients = new Set<SseClient>();
    /** v0.8.15.107: connections still being sent their replay (ended by stop() as well). */
    private readonly replaying = new Set<SseClient>();
    /** T297: set by stop() (the program is stopping). */
    private stopped = false;
    private readonly activeGenerationByChat = new Map<string, { generationId: string; turnId: string }>();
    private readonly pendingTurnByChat = new Map<string, string>();

    constructor(instanceId: string, dataRoot = path.resolve("data/runtime-outbox")) {
        this.instanceId = instanceId;
        this.rootDir = path.join(dataRoot, instanceId);
        this.stateFile = path.join(this.rootDir, "state.json");
        this.state = initialState(instanceId);
    }

    private enqueue<T>(operation: () => Promise<T>): Promise<T> {
        const result = this.operationChain.then(operation, operation);
        this.operationChain = result.then(() => undefined, () => undefined);
        return result;
    }

    private async ensureLoaded(): Promise<void> {
        if (this.loaded) return;
        await mkdir(this.rootDir, { recursive: true });
        // v0.8.22.26 (R10): through the one entry. Nothing sent yet only when there is no file; a state that is there and
        // cannot be read, is not what is written or is another instance's is an error naming the file, and it is not written
        // over (it was taken for "nothing sent yet", and the next save replaced it: the events that waited were lost).
        const stored = storedJson(this.stateFile, (value) => storedOutbox(value, this.instanceId));
        if (stored) this.state = stored;
        this.loaded = true;
    }

    async load(): Promise<void> {
        await this.enqueue(async () => this.ensureLoaded());
    }

    private async saveState(): Promise<void> {
        await mkdir(this.rootDir, { recursive: true });
        const temp = `${this.stateFile}.${process.pid}.${randomUUID()}.tmp`;
        await writeFileDurable(temp, `${JSON.stringify(this.state, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
        await placeWritten(temp, this.stateFile);
    }

    /**
     * v0.8.22.31: an event that waits is saved before it is sent. When it cannot be saved it does not wait in memory either:
     * the one who asked is told that it failed, and an event that failed is not sent later.
     */
    private async saveDurable(item: DurableOutboxEvent): Promise<void> {
        this.state.durable.push(item);
        try { await this.saveState(); }
        catch (error) {
            this.state.durable = this.state.durable.filter((waiting) => waiting !== item);
            throw error;
        }
    }

    private nextSequence(): number {
        const clock = Date.now() * 1000;
        const next = Math.max(this.state.lastSequence + 1, clock);
        if (!Number.isSafeInteger(next)) throw new Error("Independent Character outbox sequence exceeded Number safe integer range.");
        this.state.lastSequence = next;
        return next;
    }

    private sse(sequence: number, envelope: IndependentCharacterEventEnvelope): string {
        return `id: ${sequence}\nevent: independent-character-event\ndata: ${JSON.stringify(envelope)}\n\n`;
    }

    /**
     * v0.8.15.86 (item 5 of the review of v0.8.15.74): a reader that stops reading (the connection open, nothing
     * read) made unsent frames pile up without end. Past MAX_SSE_BUFFERED_BYTES unsent, the stream is closed; Akane Chat
     * connects again, and every durable event not acknowledged is sent again then (ACK governs replay, not delivery).
     */
    private broadcast(sequence: number, envelope: IndependentCharacterEventEnvelope): void {
        const frame = this.sse(sequence, envelope);
        for (const client of [...this.clients]) {
            try {
                // v0.8.22.108 (T87): what was left unsent before this frame is weighed, so one frame of any size is written
                // (until then a frame larger than 4 MiB closed the stream by itself, every time it was sent).
                if (client.response.writableLength > MAX_SSE_BUFFERED_BYTES) client.response.destroy();
                else if (!client.response.destroyed) client.response.write(frame);
            } catch {
                try { client.response.destroy(); } catch { /* disconnected */ }
            }
            if (client.response.destroyed) this.clients.delete(client);
        }
    }

    /**
     * v0.8.15.107 (of the review of v0.8.15.95: the replay on connection wrote every unacknowledged event at once,
     * with no regard to what the reader took; with a stalled reader 100 events left about 6.25 MiB unsent): the replay
     * writes one event after another and waits for the connection to drain when it is full, so what waits unsent stays
     * about one event. Events made meanwhile are durable and reached by their sequence; the connection joins the live
     * broadcast when the replay has sent everything (in the same turn, so nothing falls between). A connection that
     * closes stops the replay; the events stay until acknowledged (sent again at the next connection).
     */
    private async replay(client: SseClient): Promise<void> {
        const res = client.response;
        let after = -Infinity;
        this.replaying.add(client);
        try {
            for (;;) {
                if (res.destroyed || res.writableEnded) return;
                const next = firstAfter(this.state.durable, after); // v0.8.15.110: binary search, not from the front each time
                if (!next) break;
                after = next.sequence;
                if (!res.write(this.sse(next.sequence, next.envelope))) {
                    await new Promise<void>((resolve) => { const done = () => { res.off("drain", done); res.off("close", done); resolve(); }; res.once("drain", done); res.once("close", done); });
                }
            }
            if (!res.destroyed && !res.writableEnded) this.clients.add(client);
        } finally { this.replaying.delete(client); }
    }

    private envelope(type: string, payload: Record<string, unknown>, options: { chatId?: string; turnId?: string; correlationId?: string } = {}): IndependentCharacterEventEnvelope {
        return {
            protocol: YAORI_INDEPENDENT_CHARACTER_PROTOCOL,
            eventId: randomUUID(),
            type,
            occurredAt: new Date().toISOString(),
            instanceId: this.instanceId,
            ...(options.chatId ? { chatId: options.chatId } : {}),
            ...(options.turnId ? { turnId: options.turnId } : {}),
            ...(options.correlationId ? { correlationId: options.correlationId } : {}),
            payload,
        };
    }

    private async emit(type: string, payload: Record<string, unknown>, options: { chatId?: string; turnId?: string; correlationId?: string; durable?: boolean } = {}): Promise<{ sequence: number; envelope: IndependentCharacterEventEnvelope }> {
        return this.enqueue(async () => {
            await this.ensureLoaded();
            const sequence = this.nextSequence();
            const envelope = this.envelope(type, payload, options); // v0.8.22.108 (T87): of any size (was refused past 512 KiB)
            if (options.durable) await this.saveDurable({ sequence, envelope });
            // Ephemeral speech frames stay RAM/SSE-only; never add per-token disk I/O to generation.
            // Sequence ids are wall-clock seeded and monotonic within the Independent Character process.
            this.broadcast(sequence, envelope);
            return { sequence, envelope };
        });
    }

    noteCanonicalStimulus(chatId: string, turnId?: string): void {
        if (turnId) this.pendingTurnByChat.set(chatId, turnId);
    }

    turnIdForChat(chatId: string): string {
        const existing = this.activeGenerationByChat.get(chatId)?.turnId ?? this.pendingTurnByChat.get(chatId);
        if (existing) return existing;
        const created = randomUUID();
        this.pendingTurnByChat.set(chatId, created);
        return created;
    }

    async emitCharacterState(state: string): Promise<void> {
        await this.emit("character.state", { state });
    }

    async emitSpeechStream(chatId: string, event: StreamEvent): Promise<void> {
        if (event.type === "done" || event.type === "end") return;
        if (event.type === "start") return await this.emitSpeechStart(chatId, event);
        const { generationId, turnId } = this.generationOf(chatId, event);
        if (!generationId) return;
        const frame = speechFrame(event, generationId);
        if (frame) await this.emit(frame.type, frame.payload, { chatId, turnId });
        if (event.type === "error" || event.type === "cancel") this.endGeneration(chatId, generationId);
    }

    /**
     * T174: a speech ended; the chat's speech under way is forgotten only when it is that one (a reply that failed or ended
     * before it began on the board did not take the place of the Character's reply still being typed there).
     */
    private endGeneration(chatId: string, generationId: string): void {
        if (this.activeGenerationByChat.get(chatId)?.generationId === generationId) this.activeGenerationByChat.delete(chatId);
    }

    /** v0.8.23.18 (out of emitSpeechStream, R24): the generation a piece belongs to (its own when it names one) and its turn. */
    private generationOf(chatId: string, event: StreamEvent): { generationId: string | undefined; turnId: string } {
        const active = this.activeGenerationByChat.get(chatId);
        const named = event.type === "presentation" || event.type === "cancel" || event.type === "error" ? event.generationId : undefined;
        return { generationId: named ?? active?.generationId, turnId: active?.turnId ?? this.pendingTurnByChat.get(chatId) ?? randomUUID() };
    }

    /** v0.8.23.18 (out of emitSpeechStream, R24): a speech begins: its generation and turn are remembered for the frames that follow. */
    private async emitSpeechStart(chatId: string, event: Extract<StreamEvent, { type: "start" }>): Promise<void> {
        const turnId = this.pendingTurnByChat.get(chatId) ?? randomUUID();
        const generationId = event.generationId ?? randomUUID();
        this.activeGenerationByChat.set(chatId, { generationId, turnId });
        await this.emit("speech.start", {
            generationId,
            speakerId: event.speakerId,
            speakerName: event.speakerName,
            processingStartedAt: event.timestamp,
        }, { chatId, turnId });
    }

    /** A speech of any length (v0.8.22.108, T87: it was refused past 256 KiB, after the Character had recorded it). */
    async publishSpeechCommit(draft: IndependentCharacterSpeechCommitDraft): Promise<{ sequence: number; eventId: string }> {
        const result = await this.emit("speech.commit.request", {
            generationId: draft.generationId,
            speakerId: draft.speakerId,
            speakerName: draft.speakerName,
            processingStartedAt: draft.processingStartedAt,
            ...(draft.speechIntentId ? { speechIntentId: draft.speechIntentId } : {}),
            ...(draft.modelId ? { modelId: draft.modelId } : {}),
            content: draft.content,
            ...(draft.attachments?.length ? { attachments: draft.attachments.map((ref) => ({ id: ref.id, name: ref.name, mimeType: ref.mimeType, size: ref.size })) } : {}), // v0.8.15.170
            ...deliberatedFlag(draft), // v0.8.19.115
        }, { chatId: draft.chatId, turnId: draft.turnId, durable: true });
        this.endGeneration(draft.chatId, draft.generationId);
        this.pendingTurnByChat.delete(draft.chatId);
        return { sequence: result.sequence, eventId: result.envelope.eventId };
    }


    /** T278: the operations of one change (Akane Chat applies them together, all or none). */
    async publishScheduleChangeRequest(chatId: string, expectedRevision: number, operations: ReadonlyArray<Record<string, unknown>>): Promise<{ sequence: number; eventId: string }> {
        if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error("schedule.change.request expectedRevision must be a non-negative safe integer.");
        if (!Array.isArray(operations) || !operations.length || operations.some((op) => !op || typeof op !== "object" || Array.isArray(op))) throw new Error("schedule.change.request operations must be a non-empty list of objects.");
        const result = await this.emit("schedule.change.request", { expectedRevision, operations: structuredClone(operations) }, { chatId, durable: true });
        return { sequence: result.sequence, eventId: result.envelope.eventId };
    }

    /** The Character's own answer to an invitation (durable: delivered after a restart too). */
    async publishChatInvitationResponse(chatId: string, accept: boolean, reason?: string, invitedAt?: string): Promise<{ sequence: number; eventId: string }> {
        const result = await this.emit("chat.invitation.respond", { chatId, accept, ...(invitedAt ? { invitedAt } : {}), ...(reason ? { reason: reason.slice(0, 500) } : {}) }, { chatId, durable: true });
        return { sequence: result.sequence, eventId: result.envelope.eventId };
    }

    /** The Character creates a chat and invites people it knows (durable; requestId makes a repeat harmless). */
    async publishChatCreateRequest(request: { requestId: string; title: string; inviteeIds: readonly string[]; message: string }): Promise<{ sequence: number; eventId: string }> {
        const result = await this.emit("chat.create.request", { requestId: request.requestId, title: request.title, inviteeIds: [...request.inviteeIds], message: request.message }, { durable: true });
        return { sequence: result.sequence, eventId: result.envelope.eventId };
    }

    /**
     * v0.8.13.2: the Character asks the person in its 1:1 chat to go to the hospital for its cyberization (durable;
     * requestId makes a repeat harmless). Akane Chat shows "Go to the hospital?" YES / NO to that person.
     */
    async publishCyberizationRequest(request: { requestId: string; chatId: string }): Promise<{ sequence: number; eventId: string }> {
        const result = await this.emit("cyberization.request", { requestId: request.requestId, chatId: request.chatId }, { chatId: request.chatId, durable: true });
        return { sequence: result.sequence, eventId: result.envelope.eventId };
    }

    /** v0.8.10.5: whether a durable event is still waiting for Akane Chat (not yet acknowledged). */
    async durablePending(sequence: number): Promise<boolean> {
        return this.enqueue(async () => {
            await this.ensureLoaded();
            return this.state.durable.some((item) => item.sequence === sequence);
        });
    }

    /** v0.8.10.5: take back a durable event Akane Chat has not acknowledged (it must not arrive after a restart). */
    async withdrawDurable(sequence: number): Promise<boolean> {
        return this.enqueue(async () => {
            await this.ensureLoaded();
            const before = this.state.durable.length;
            this.state.durable = this.state.durable.filter((item) => item.sequence !== sequence);
            if (this.state.durable.length === before) return false;
            await this.saveState();
            return true;
        });
    }

    async acknowledge(throughSequence: number): Promise<number> {
        return this.enqueue(async () => {
            await this.ensureLoaded();
            const before = this.state.durable.length;
            this.state.durable = this.state.durable.filter((item) => item.sequence > throughSequence);
            if (this.state.durable.length !== before) await this.saveState();
            return before - this.state.durable.length;
        });
    }

    async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
        const pathname = (req.url ?? "").split("?", 1)[0] ?? "";
        if (pathname !== STREAM_PATH && pathname !== ACK_PATH) return false;
        const resolution = resolveIndependentCharacterHandshakeConfig();
        const config = authenticateIndependentCharacterRequest(req, res, resolution);
        if (!config) return true;
        if (config.instanceId !== this.instanceId) {
            independentCharacterJson(res, 403, independentCharacterErrorBody("instance_id_mismatch", "Authenticated Independent Character does not match this Outbox.", false));
            return true;
        }
        await this.load();

        if (pathname === STREAM_PATH) this.openStream(req, res);
        else await this.acknowledgeRequest(req, res);
        return true;
    }

    /** GET …/outbox/stream: the event stream; every durable event not acknowledged is sent again first. */
    private openStream(req: IncomingMessage, res: ServerResponse): void {
        if (req.method !== "GET") {
            independentCharacterJson(res, 405, independentCharacterErrorBody("method_not_allowed", "Only GET is allowed for this endpoint.", false));
            return;
        }
        if (this.stopped) { // T297: once stopping, no stream is opened again (it would be held open, and the program with it)
            independentCharacterJson(res, 503, independentCharacterErrorBody("shutting_down", "This Character is stopping.", true));
            return;
        }
        res.writeHead(200, {
            "content-type": "text/event-stream; charset=utf-8",
            "cache-control": "no-store",
            connection: "keep-alive",
            "x-content-type-options": "nosniff",
        });
        res.write(": connected\n\n");
        // ACK, not transport receipt, governs durable replay. Every unacked durable event is replayed.
        const client = { response: res };
        res.once("close", () => this.clients.delete(client));
        void this.replay(client);
    }

    /** POST …/outbox/ack: the durable events through a sequence are acknowledged (removed). */
    private async acknowledgeRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
        if (req.method !== "POST") {
            independentCharacterJson(res, 405, independentCharacterErrorBody("method_not_allowed", "Only POST is allowed for this endpoint.", false));
            return;
        }
        try {
            const body = await readIndependentCharacterJson(req) as { throughSequence?: unknown };
            if (!Number.isSafeInteger(body?.throughSequence) || Number(body.throughSequence) < 0) {
                throw characterInterfaceError("throughSequence must be a non-negative safe integer.", { status: 400, code: "invalid_sequence" });
            }
            const removed = await this.acknowledge(Number(body.throughSequence));
            independentCharacterJson(res, 200, { ok: true, throughSequence: body.throughSequence, removed });
        } catch (error) {
            const typed = error as Error & { status?: number; code?: string };
            independentCharacterJson(res, typed.status ?? 400, independentCharacterErrorBody(characterInterfaceCodeOf(error), typed.message, false));
        }
    }

    /**
     * v0.8.15.140 (ML139-02 of the memory review of v0.8.15.139): a chat that is no longer the Character's (deleted, left)
     * lets go of its turn waiting for an utterance and of its generation (server.ts releaseChatCaches).
     */
    forgetChat(chatId: string): void {
        this.pendingTurnByChat.delete(chatId);
        this.activeGenerationByChat.delete(chatId);
    }
    stop(): void {
        this.stopped = true;
        for (const client of [...this.clients, ...this.replaying]) {
            try { if (!client.response.destroyed) client.response.end(); } catch { /* disconnected */ }
        }
        this.clients.clear();
        this.replaying.clear();
    }

}

/** v0.8.23.18 (out of IndependentCharacterPhase3Outbox.emitSpeechStream, R24): the speech.* frame of a piece of a speech under way. */
function speechFrame(event: StreamEvent, generationId: string): { type: string; payload: Record<string, unknown> } | null {
    switch (event.type) {
        case "delta": return { type: "speech.delta", payload: { generationId, text: event.text } };
        case "presentation": return { type: "speech.presentation", payload: {
            generationId, html: event.html, text: event.text, revealed: event.revealed, mode: event.mode, ...(event.edit ? { edit: event.edit } : {}),
        } };
        case "retry": return { type: "speech.retry", payload: { generationId, attempt: event.attempt, maxAttempts: event.maxAttempts, ...(event.waitUntil ? { waitUntil: event.waitUntil } : {}), ...(event.busy ? { busy: true } : {}) } }; // T346
        // v0.8.23.18 (T130): `refused`: the AI service refused the remark for its content (the board says so in its own words)
        case "error": return { type: "speech.error", payload: { generationId, message: event.message, ...(event.refused ? { refused: true } : {}), ...(event.limit ? { limit: event.limit } : {}), ...(event.busy ? { busy: true } : {}) } };
        case "cancel": return { type: "speech.cancel", payload: { generationId } };
        default: return null;
    }
}
