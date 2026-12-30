import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { chatTimeZoneOf, formatZonedTimestampFromIso } from "./time-zone.ts";
import type { ChatId } from "./types.ts";

const LOG_DIR = path.join("data", "log");
const writeChains = new Map<string, Promise<void>>();
const readyDirectories = new Map<string, Promise<void>>();

export type ChatProcessLogEvent = {
    eventId?: string;
    type: string;
    occurredAt?: string;
    turnId?: string;
    selectorRunId?: string;
    generationId?: string;
    messageId?: string;
    triggerMessageId?: string;
    speakerId?: string;
    speakerName?: string;
    data?: Record<string, unknown>;
};

type StoredChatProcessLogEvent = ChatProcessLogEvent & {
    version: 2;
    chatId: ChatId;
    eventId: string;
    type: string;
    occurredAt: string;
    occurredAtLocal: string;
    timeZone: string;
};

function safeChatFileName(chatId: ChatId): string {
    const cleaned = String(chatId)
        .replace(/[<>:"/\\|?*\u0000-\u001f]/gu, "_")
        .replace(/[. ]+$/gu, "")
        .trim();
    return cleaned || "chat";
}

function logFile(chatId: ChatId): string {
    return path.resolve(LOG_DIR, `${safeChatFileName(chatId)}.jsonl`);
}

function ensureLogDirectory(directory: string): Promise<void> {
    let ready = readyDirectories.get(directory);
    if (!ready) {
        ready = mkdir(directory, { recursive: true }).then(() => undefined);
        readyDirectories.set(directory, ready);
        const pending = ready;
        void ready.catch(() => {
            if (readyDirectories.get(directory) === pending) readyDirectories.delete(directory);
        });
    }
    return ready;
}

export async function appendChatProcessLog(
    chatId: ChatId,
    event: ChatProcessLogEvent,
): Promise<void> {
    // Capture occurrence time, settings and payload BEFORE waiting for earlier writes.
    // A queued write must not change the event's timestamp or its observed time zone.
    const occurredAt = event.occurredAt ?? new Date().toISOString();
    const timeZone = chatTimeZoneOf(chatId); // T330: the zone set with the chat's 🌐 (its own, else the one for all chats)
    const record: StoredChatProcessLogEvent = {
        version: 2,
        chatId,
        eventId: event.eventId ?? randomUUID(),
        type: event.type,
        occurredAt,
        occurredAtLocal: formatZonedTimestampFromIso(occurredAt, timeZone),
        timeZone,
        ...(event.turnId ? { turnId: event.turnId } : {}),
        ...(event.selectorRunId ? { selectorRunId: event.selectorRunId } : {}),
        ...(event.generationId ? { generationId: event.generationId } : {}),
        ...(event.messageId ? { messageId: event.messageId } : {}),
        ...(event.triggerMessageId ? { triggerMessageId: event.triggerMessageId } : {}),
        ...(event.speakerId ? { speakerId: event.speakerId } : {}),
        ...(event.speakerName ? { speakerName: event.speakerName } : {}),
        ...(event.data ? { data: event.data } : {}),
    };
    // One compact JSON object per physical line; embedded newlines are escaped.
    const line = `${JSON.stringify(record)}\n`;
    const filePath = logFile(chatId);
    const previous = writeChains.get(filePath) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(async () => {
        await ensureLogDirectory(path.dirname(filePath));
        // O_APPEND: never read, parse, copy, truncate or rewrite previous log records.
        await appendFile(filePath, line, { encoding: "utf8", mode: 0o600 });
    });

    writeChains.set(filePath, current);
    try {
        await current;
    } finally {
        if (writeChains.get(filePath) === current) writeChains.delete(filePath);
    }
}

export async function logChatProcessEvent(chatId: ChatId, event: ChatProcessLogEvent): Promise<void> {
    try {
        await appendChatProcessLog(chatId, event);
    } catch (error) {
        console.warn(`[ChatLog] ${chatId}: ${error instanceof Error ? error.message : String(error)}`);
    }
}
