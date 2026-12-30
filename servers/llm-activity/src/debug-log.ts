import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { llmActivitySettings } from "./service-settings.ts";
import { zonedDateTime } from "./chat-clock.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// v0.8.13.63: the one log folder, data/log (next to console.txt).
const LOG_DIR = path.join(ROOT, "data", "log");

function debugLogEnabled(): boolean {
    // config/settings.json llmActivity.debugLog, validated strictly at startup.
    return llmActivitySettings().llmActivity.debugLog;
}

export async function appendLlmActivityDebugLog(
    type: "telemetry" | "heartbeat",
    payload: unknown,
    metadata: Record<string, unknown> = {},
): Promise<void> {
    if (!debugLogEnabled()) return;

    try {
        const now = new Date();
        await mkdir(LOG_DIR, { recursive: true });
        // T330: the date in this program's time zone (chat-clock.ts)
        const filePath = path.join(LOG_DIR, `llm-activity-${zonedDateTime(now.getTime()).slice(0, 10)}.jsonl`);
        const record = {
            receivedAt: now.toISOString(),
            type,
            ...metadata,
            payload,
        };
        await appendFile(filePath, `${JSON.stringify(record)}\n`, "utf8");
    } catch (error) {
        console.error(`[AI Model Activity] debug log write failed: ${error instanceof Error ? error.message : String(error)}`);
    }
}
