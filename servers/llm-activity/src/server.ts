import { createCallCatchUp } from "./call-catch-up.ts"; // v0.8.19.159
import { openStartPage } from "./open-start-page.ts"; // v0.8.19.168
import { onIndependentCharacterHeartbeat } from "./external-telemetry.ts"; // v0.8.19.159
import { llmActivitySettings } from "./service-settings.ts";
import { closeLlmMonitorServer, startLlmMonitorServer, type LlmMonitorShutdownSource } from "./llm-monitor-server.ts";
import { holdInstanceLockOrEnd } from "./instance-lock.ts";
import { endStandby, leaveStandby } from "./standby-handoff.ts"; // v0.8.19.167
import { CallLog } from "./call-log.ts";
import { askChatTimeZone, chatTimeZone } from "./chat-clock.ts"; // T330
import { seedLlmCallTelemetry, setLlmCallFinishedSink } from "./llm-call-telemetry.ts";
// v0.8.15.175 (a report: a download over IPv6 ran at a fraction of IPv4's speed, and Node takes IPv6 first when a
// name has both): every program of Yaori connects over IPv4 first (the cloud APIs, Hugging Face, Misskey ...); IPv6
// is still used when a name has no IPv4 address. Set before the first request; the same line is in each server.ts.
import { setDefaultResultOrder } from "node:dns";
setDefaultResultOrder("ipv4first");

// v0.8.13.32: one running copy (instance-lock.ts); a second start ends here, before anything is opened.
await holdInstanceLockOrEnd("LLM Activity"); // v0.8.19.157: the lock's holder name stays (the launcher checks it); the name shown is AI Model Activity

type ShutdownSource = LlmMonitorShutdownSource | "SIGINT" | "SIGTERM";

let shutdownPromise: Promise<void> | null = null;
async function shutdown(source: ShutdownSource): Promise<void> {
    if (shutdownPromise) return shutdownPromise;
    shutdownPromise = (async () => {
        console.log(`[AI Model Activity] shutdown requested by ${source}.`);
        await closeLlmMonitorServer();
        console.log("[AI Model Activity] shutdown complete.");
    })();
    return shutdownPromise;
}

/** v0.8.19.167: after the Launcher's stop of everything, the standby takes this address (standby.ts). */
function ended(standby: boolean | undefined): void {
    if (standby) leaveStandby();
    process.exit(0);
}

function requestShutdown(source: ShutdownSource, standby?: boolean): void {
    void shutdown(source).then(
        () => ended(standby),
        (error) => {
            console.error(`[AI Model Activity] shutdown failed: ${error instanceof Error ? error.message : String(error)}`);
            process.exit(1);
        },
    );
}

// Startup integrity check: config/settings.json must be present and valid before anything listens.
llmActivitySettings();
// v0.8.15.123 (the records survive a restart): every finished call goes to the call log (data/log/llm-calls, one CSV
// per Character and month, 12 months kept); at start, this month's and last month's rows give back today's totals and
// each Character's last activity.
// T330: the months and "today" are those of the time zone the chat window's globe sets for all chats: Akane Chat is asked once
// before anything is counted (it not answering: this device's time zone, chat-clock.ts).
await askChatTimeZone();
// and the log's times are in that time zone, when the start script loaded the log before the server (--import ./src/console-log.ts)
if (process.execArgv.some((argument) => argument.endsWith("console-log.ts"))) (await import("./console-log.ts")).setConsoleTimeZoneSource(chatTimeZone);
const callLog = new CallLog();
const removed = callLog.prune();
if (removed.length) console.log(`[AI Model Activity] removed ${removed.length} call log(s) older than 12 months`);
seedLlmCallTelemetry(callLog.rowsAroundToday());
setLlmCallFinishedSink((record) => callLog.append(record));
// v0.8.19.159 (AI Model Activity reads a Character's calls through an API, never from its folder): at a Character's
// first heartbeat, the calls it made while AI Model Activity was not running are asked of it and logged.
const catchUp = createCallCatchUp({ callLog });
onIndependentCharacterHeartbeat((payload, body) => catchUp.heard(payload, body));
const freeAddress = () => endStandby(llmActivitySettings().ports.llmActivity);
await freeAddress(); // v0.8.19.167: a standby on the address ends first (T275: and one that was not up yet, or answered late, when the address is found in use)
const started = await startLlmMonitorServer({ onShutdownRequest: requestShutdown, callLog, freeAddress });
if (!started) process.exitCode = 1;
else openStartPage(); // v0.8.19.168: the start script's page, now that it has started

process.once("SIGINT", () => requestShutdown("SIGINT"));
process.once("SIGTERM", () => requestShutdown("SIGTERM"));
