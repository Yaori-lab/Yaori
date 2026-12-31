import { llmActivitySettings } from "./service-settings.ts";
import { CHARACTER_ID_PATTERN } from "./call-log.ts";
import {
    ingestLlmCallTelemetryEvent,
    LLM_ACTIVE_CAPACITY,
    type LlmCallProvider,
    type LlmCallStatus,
} from "./llm-call-telemetry.ts";
import { noteHistoryProgress } from "./call-history.ts"; // T288
import { noteBreath, parseBreath } from "./call-breath.ts"; // T290

const TERMINAL_DEDUP_CAPACITY = 10_000;

export type ExternalTelemetryEventType = "started" | "completed" | "failed";

export type ExternalTelemetryPayload = {
    eventType: ExternalTelemetryEventType;
    characterId: string;
    purpose: string;
    provider: string;
    modelId: string;
    requestId: string;
    startedAt: string;
    completedAt: string | null;
    duration: number | null;
    status: string;
    inputTokens: number | null;
    outputTokens: number | null;
    /**
     * T342: of the input, what the AI service read back from what it had kept (its prompt cache), and what it kept for later
     * calls at its price of keeping; null, or a body without them: the service told none.
     */
    reusedInputTokens: number | null;
    cacheWriteTokens: number | null;
    fallbackIndex: number;
};

export type IndependentCharacterHeartbeatPayload = {
    characterId: string;
    /** Display name of the Character (read-only, informational). Optional; null when not sent. Never used as Identity. */
    characterName: string | null;
    characterPort: number | null;
    characterVersion: string;
    sentAt: string;
};

export type IndependentCharacterHeartbeatRecord = IndependentCharacterHeartbeatPayload & {
    receivedAt: number;
    online: boolean;
};

/**
 * v0.8.15.85 (item 2 of the review of v0.8.15.74): the external requests in progress are bounded like the
 * monitor's active calls (LLM_ACTIVE_CAPACITY, the oldest go first). A request whose end never comes (the Character
 * ended abnormally, the notice was lost) stayed for good before, and kept being taken as a duplicate after the monitor
 * had let it go.
 */
const activeExternalRequests = new Map<string, string>();
function rememberActiveExternal(key: string, callId: string): void {
    while (activeExternalRequests.size >= LLM_ACTIVE_CAPACITY) {
        const oldest = activeExternalRequests.keys().next().value as string | undefined;
        if (oldest === undefined) break;
        activeExternalRequests.delete(oldest);
    }
    activeExternalRequests.set(key, callId);
}
const terminalExternalRequests = new Set<string>();
/** v0.8.19.159: who hears each heartbeat, after it was checked (call-catch-up.ts); its body too, for the key of the calls. */
let heartbeatListener: (payload: IndependentCharacterHeartbeatPayload, body: Record<string, unknown>) => void = () => {};
export function onIndependentCharacterHeartbeat(listener: (payload: IndependentCharacterHeartbeatPayload, body: Record<string, unknown>) => void): void {
    heartbeatListener = listener;
}
const terminalOrder: string[] = [];
const CHARACTER_NAME_MAX_LENGTH = 200;
/** v0.8.15.124 (AC-SEC-08): how far ahead of this computer's clock a call's time may be (the Characters run on it too). */
export const TELEMETRY_FUTURE_TOLERANCE_MS = 5 * 60_000;
const heartbeats = new Map<string, Omit<IndependentCharacterHeartbeatRecord, "online">>();
/**
 * v0.8.15.149 (ML148-02 of the memory leak report of v0.8.15.148): a Character not heard for this long is forgotten, and at
 * most this many are kept (the longest silent first to go): an ID that is gone for good no longer stays for the whole run.
 */
export const HEARTBEAT_KEEP_MS = 30 * 24 * 60 * 60_000;
export const MAX_HEARTBEAT_CHARACTERS = 1_000;

export function fail(message: string): never {
    throw new Error(message);
}

/** The checks of what the Characters send, shared by its doors (/api/telemetry, /api/reply-timing, and /api/heartbeat in part): a field that fails one is refused with 400. */
export function nonEmptyString(value: unknown, field: string): string {
    if (typeof value !== "string" || value.trim().length === 0) fail(`${field} must be a non-empty string`);
    return value.trim();
}

export function nullableNonNegativeInteger(value: unknown, field: string): number | null {
    if (value === null) return null;
    if (!Number.isInteger(value) || Number(value) < 0) fail(`${field} must be a non-negative integer or null`);
    return Number(value);
}

export function nonNegativeInteger(value: unknown, field: string): number {
    if (!Number.isInteger(value) || Number(value) < 0) fail(`${field} must be a non-negative integer`);
    return Number(value);
}

export function nonNegativeNumber(value: unknown, field: string): number {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) fail(`${field} must be a non-negative number`);
    return value;
}

function nullableNonNegativeNumber(value: unknown, field: string): number | null {
    return value === null ? null : nonNegativeNumber(value, field);
}

/** v0.8.15.124 (SA123-01, ML123-01): a Character ID as the Characters allow it; any other is refused here. */
export function characterIdOf(value: unknown): string {
    const characterId = nonEmptyString(value, "characterId");
    if (!CHARACTER_ID_PATTERN.test(characterId)) fail("characterId must match [A-Za-z0-9_-]{1,80}");
    return characterId;
}

/** v0.8.15.124 (AC-SEC-08): a time the Character sent; one from the future (beyond a few minutes of clock difference) is refused. */
export function pastTimestamp(value: unknown, field: string): { text: string; ms: number } {
    const timestamp = isoTimestamp(value, field);
    if (timestamp.ms > Date.now() + TELEMETRY_FUTURE_TOLERANCE_MS) fail(`${field} must not be in the future`);
    return timestamp;
}

function isoTimestamp(value: unknown, field: string): { text: string; ms: number } {
    const text = nonEmptyString(value, field);
    const ms = Date.parse(text);
    if (!Number.isFinite(ms)) fail(`${field} must be an ISO 8601 timestamp`);
    return { text, ms };
}

function terminalKey(characterId: string, requestId: string): string {
    return `${characterId}\u0000${requestId}`;
}

function callIdFor(characterId: string, requestId: string): string {
    return `external:${characterId}:${requestId}`;
}

function rememberTerminal(key: string): void {
    if (terminalExternalRequests.has(key)) return;
    terminalExternalRequests.add(key);
    terminalOrder.push(key);
    while (terminalOrder.length > TERMINAL_DEDUP_CAPACITY) {
        const oldest = terminalOrder.shift();
        if (oldest) terminalExternalRequests.delete(oldest);
    }
}

/** The event of a call a Character sent, checked field by field. */
function externalTelemetryPayloadOf(raw: unknown): ExternalTelemetryPayload {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("body must be a JSON object");
    const body = raw as Record<string, unknown>;
    const eventType = nonEmptyString(body.eventType, "eventType") as ExternalTelemetryEventType;
    if (!(["started", "completed", "failed"] as string[]).includes(eventType)) fail("eventType must be started, completed, or failed");
    const payload: ExternalTelemetryPayload = {
        eventType,
        characterId: characterIdOf(body.characterId),
        purpose: nonEmptyString(body.purpose, "purpose"),
        provider: nonEmptyString(body.provider, "provider"),
        modelId: nonEmptyString(body.modelId, "modelId"),
        requestId: nonEmptyString(body.requestId, "requestId"),
        startedAt: pastTimestamp(body.startedAt, "startedAt").text,
        completedAt: body.completedAt === null ? null : pastTimestamp(body.completedAt, "completedAt").text,
        duration: nullableNonNegativeNumber(body.duration, "duration"),
        status: nonEmptyString(body.status, "status"),
        inputTokens: nullableNonNegativeInteger(body.inputTokens, "inputTokens"),
        outputTokens: nullableNonNegativeInteger(body.outputTokens, "outputTokens"),
        reusedInputTokens: partOfInput(body, "reusedInputTokens"),
        cacheWriteTokens: partOfInput(body, "cacheWriteTokens"),
        fallbackIndex: nonNegativeInteger(body.fallbackIndex, "fallbackIndex"),
    };
    checkEventStatus(payload);
    checkPartsOfInput(payload);
    return payload;
}

/** T342: a count of a part of the input (null when the body has none: the sender's service told none). */
function partOfInput(body: Record<string, unknown>, field: "reusedInputTokens" | "cacheWriteTokens"): number | null {
    return body[field] === undefined ? null : nullableNonNegativeInteger(body[field], field);
}

/** T342: whether the parts of a call's input are within it, wherever the call comes from (sent here, or asked of its Character: call-catch-up.ts). */
export function partsWithinInput(inputTokens: number | null, reusedInputTokens: number | null | undefined, cacheWriteTokens: number | null | undefined): boolean {
    const parts = (reusedInputTokens ?? 0) + (cacheWriteTokens ?? 0);
    return parts === 0 || (inputTokens !== null && parts <= inputTokens);
}
function checkPartsOfInput({ inputTokens, reusedInputTokens, cacheWriteTokens }: ExternalTelemetryPayload): void {
    if (!partsWithinInput(inputTokens, reusedInputTokens, cacheWriteTokens)) fail("reusedInputTokens and cacheWriteTokens must be within inputTokens");
}

/** A started event has no end yet; a terminal one has its end, and its status is its event's. */
function checkEventStatus({ eventType, status, completedAt, duration }: ExternalTelemetryPayload): void {
    if (eventType === "started") {
        if (status !== "in_progress") fail("started status must be in_progress"); // v0.8.15.19 (B38): no old "active"
        if (completedAt !== null || duration !== null) fail("started completedAt and duration must be null");
        return;
    }
    if (!completedAt) fail("completedAt is required for terminal events");
    if (duration === null) fail("duration is required for terminal events");
    if (eventType === "completed" && status !== "completed") fail("completed status must be completed");
    if (eventType === "failed" && status !== "failed") fail("failed status must be failed");
}

/** The monitor's start of the call (also given when only its end arrives). */
function ingestExternalStart(payload: ExternalTelemetryPayload, callId: string): void {
    ingestLlmCallTelemetryEvent({
        type: "started",
        record: {
            characterId: payload.characterId,
            purpose: payload.purpose,
            provider: payload.provider as LlmCallProvider,
            modelId: payload.modelId,
            requestId: payload.requestId,
            callId,
            startedAt: Date.parse(payload.startedAt),
            completedAt: null,
            duration: null,
            status: "active",
            inputTokens: null,
            outputTokens: null,
            fallbackIndex: payload.fallbackIndex,
        },
    });
}

export function ingestExternalTelemetry(raw: unknown): { duplicate: boolean; payload: ExternalTelemetryPayload } {
    const payload = externalTelemetryPayloadOf(raw);
    const key = terminalKey(payload.characterId, payload.requestId);
    if (terminalExternalRequests.has(key)) return { duplicate: true, payload };
    const callId = callIdFor(payload.characterId, payload.requestId);
    if (payload.eventType === "started") {
        if (activeExternalRequests.has(key)) return { duplicate: true, payload };
        rememberActiveExternal(key, callId);
        ingestExternalStart(payload, callId);
        return { duplicate: false, payload };
    }
    if (!activeExternalRequests.has(key)) ingestExternalStart(payload, callId);
    const terminalStatus: Exclude<LlmCallStatus, "active"> = payload.eventType === "completed" ? "completed" : "failed";
    ingestLlmCallTelemetryEvent({
        type: "finished",
        callId,
        completedAt: Date.parse(payload.completedAt!),
        duration: payload.duration!,
        status: terminalStatus,
        inputTokens: payload.inputTokens,
        outputTokens: payload.outputTokens,
        reusedInputTokens: payload.reusedInputTokens,
        cacheWriteTokens: payload.cacheWriteTokens,
    });
    activeExternalRequests.delete(key);
    rememberTerminal(key);
    return { duplicate: false, payload };
}

/**
 * T288 (POST /api/call-progress): a Character's estimate of one of its calls while it runs, for the graph of the last 60 seconds only
 * (call-history.ts): its input at the start ("input"), or the output received since the last estimate ("output"). T290: and for the
 * 2030s taste (call-breath.ts): the input's shares by where the prompt's parts come from, when its output began, and a Web search
 * whose results came in ("search", not in the graph). Nothing else reads it: the call's start and end (/api/telemetry) and the tokens its model reported are as before. One of a call that is not
 * running (its end came first, or its start never) is passed over: false.
 */
export function ingestCallProgress(raw: unknown): boolean {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("body must be a JSON object");
    const body = raw as Record<string, unknown>;
    const characterId = characterIdOf(body.characterId);
    const requestId = nonEmptyString(body.requestId, "requestId");
    const kind = nonEmptyString(body.kind, "kind");
    if (kind !== "input" && kind !== "output" && kind !== "search") fail("kind must be input, output or search");
    const at = pastTimestamp(body.at, "at").ms;
    const breath = parseBreath(body, kind, at); // T290: the 2030s taste's (call-breath.ts)
    const tokens = kind === "search" ? 0 : nonNegativeInteger(body.estimatedTokens, "estimatedTokens");
    if (!activeExternalRequests.has(terminalKey(characterId, requestId))) return false;
    const callId = callIdFor(characterId, requestId);
    if (breath) noteBreath(callId, breath);
    return kind === "search" || noteHistoryProgress(callId, { kind, tokens, at });
}

/**
 * v0.8.19.159: a call that ended while AI Model Activity was not running, read from its Character (call-catch-up.ts): true when
 * it is to be logged — it was neither sent in this run nor is it in progress (its end will be sent) — and from now on it is
 * taken as sent.
 */
export function takeCaughtUpCall(characterId: string, requestId: string): boolean {
    const key = terminalKey(characterId, requestId);
    if (terminalExternalRequests.has(key) || activeExternalRequests.has(key)) return false;
    rememberTerminal(key);
    return true;
}

/** v0.8.19.167: a caught-up call that could not be written to the call log is to be logged again (takeCaughtUpCall then says so). */
export function releaseCaughtUpCall(characterId: string, requestId: string): void {
    const key = terminalKey(characterId, requestId);
    if (!terminalExternalRequests.delete(key)) return;
    const index = terminalOrder.indexOf(key);
    if (index >= 0) terminalOrder.splice(index, 1);
}

/** A heartbeat's characterName: a text of at most CHARACTER_NAME_MAX_LENGTH characters (trimmed; empty is none), or none. */
function heartbeatName(raw: unknown): string | null {
    if (raw === undefined || raw === null) return null;
    if (typeof raw !== "string") fail("characterName must be a string or null");
    const trimmed = raw.trim();
    if (trimmed.length > CHARACTER_NAME_MAX_LENGTH) fail(`characterName must be at most ${CHARACTER_NAME_MAX_LENGTH} characters`);
    return trimmed.length > 0 ? trimmed : null;
}
/** A heartbeat's characterPort: an integer from 1 to 65535, or null. */
function heartbeatPort(raw: unknown): number | null {
    if (raw === null) return null;
    if (!Number.isInteger(raw) || Number(raw) < 1 || Number(raw) > 65_535) fail("characterPort must be an integer from 1 to 65535 or null");
    return Number(raw);
}

export function ingestIndependentCharacterHeartbeat(raw: unknown, receivedAt = Date.now()): IndependentCharacterHeartbeatPayload {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("body must be a JSON object");
    const body = raw as Record<string, unknown>;
    const characterId = nonEmptyString(body.characterId, "characterId");
    const characterVersion = nonEmptyString(body.characterVersion, "characterVersion");
    const characterName = heartbeatName(body.characterName);
    const sentAt = isoTimestamp(body.sentAt, "sentAt");
    const characterPort = heartbeatPort(body.characterPort);
    const payload: IndependentCharacterHeartbeatPayload = { characterId, characterName, characterPort, characterVersion, sentAt: sentAt.text };
    heartbeats.delete(characterId); // the Map's order is the order heard: the most recent last
    heartbeats.set(characterId, { ...payload, receivedAt });
    while (heartbeats.size > MAX_HEARTBEAT_CHARACTERS) heartbeats.delete(heartbeats.keys().next().value!);
    heartbeatListener(payload, body); // v0.8.19.159 (call-catch-up.ts; the key is not kept here, nor shown)
    return payload;
}

export function independentCharacterHeartbeatSnapshot(now = Date.now()): IndependentCharacterHeartbeatRecord[] {
    for (const [characterId, record] of heartbeats) if (now - record.receivedAt > HEARTBEAT_KEEP_MS) heartbeats.delete(characterId);
    return [...heartbeats.values()]
        .map((record) => ({
            ...record,
            online: now - record.receivedAt <= llmActivitySettings().llmActivity.heartbeatTimeoutMs,
        }))
        .sort((a, b) => a.characterId.localeCompare(b.characterId));
}
