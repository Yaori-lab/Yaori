import type { AutonomousResearchResult } from "./semantic-knowledge-autonomous-research.ts";
import type { AutonomousResearchSourceRecord } from "./semantic-knowledge-db.ts";

/** Diagnostics are projections of recorded outcomes, never another model call or a new failure policy. */
const MAX_ROWS = 128;
const MAX_ERROR_CHARS = 1000;
type Row = Record<string, unknown>;
const object = (value: unknown): Row => value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Row : {};
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const number = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;

/** No payload dumps. Redact common credential forms and escape log-line/control injection (logClean), then cut to maxChars. */
export function researchLogText(value: unknown, maxChars = MAX_ERROR_CHARS): string | null {
    const text = logClean(value);
    if (text === null) return null;
    return text.length > maxChars ? `${text.slice(0, maxChars)}...[truncated]` : text;
}

/**
 * R13 (the one rule of what outside text may carry into a log or a status): credential forms (Bearer, key=value of the
 * common credential names), URL credentials and query values (http, https, ws, wss) are redacted, and control and
 * bidirectional characters are escaped. Nothing is cut: a caller that bounds its log (researchLogText) cuts after this.
 */
export function logClean(value: unknown): string | null {
    if (typeof value !== "string") return null;
    return value
        .replace(/\bBearer\s+[^\s"',;}]+/giu, "Bearer [redacted]")
        .replace(/((?:["']?)(?:api[_-]?key|access[_-]?token|refresh[_-]?token|authorization|password|secret|token)(?:["']?)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&}]+)/giu, "$1[redacted]")
        .replace(/(?:https?|wss?):\/\/[^\s<>"']+/giu, (raw) => urlWithoutSecrets(raw, ["http:", "https:", "ws:", "wss:"]))
        .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu,
            (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/** A source's public path is useful for diagnosis; credentials, fragments and query values are not. */
export function researchLogUrl(value: unknown): string | null {
    if (typeof value !== "string") return null;
    return urlWithoutSecrets(value, ["http:", "https:"]);
}

/** The URL without its user, password, query values and fragment; a protocol not in `protocols` is not shown. */
function urlWithoutSecrets(value: string, protocols: readonly string[]): string {
    try {
        const url = new URL(value);
        if (!protocols.includes(url.protocol)) return "[non-http-url]";
        const query = url.search ? "?[query-omitted]" : "";
        url.username = ""; url.password = ""; url.search = ""; url.hash = "";
        return `${url.toString()}${query}`;
    } catch { return "[invalid-url]"; }
}

function outcomes(body: Row): Row[] {
    const topics = array(body.topicResults);
    return topics.length ? topics.slice(0, 3).map(object) : [body];
}

/** The numeric status belongs to Akane Chat, not necessarily to any upstream HTTP response. */
export function researchOutcomeSummary(appStatus: number, value: unknown): string {
    const body = object(value);
    const state = researchLogText(body.status, 40) ?? (appStatus >= 400 ? "failed" : "unknown");
    const stop = researchLogText(body.stopReason, 120) ?? "reason-not-recorded";
    const parts = [`${state} (appStatus=${appStatus})`, `stopReason=${stop}`];
    if (body.error) parts.push(`error=${researchLogText(body.error, 240) ?? "unavailable"}`);
    // v0.8.11.4: the model-call cadence is the Character's research interval.
    const interval = number(body.researchIntervalMinutes);
    if (interval !== null) parts.push(`interval=${interval}m`);
    const next = researchLogText(body.nextModelCallAt, 40);
    if (next) parts.push(`nextModelCallAt=${next}`);
    if (state === "failed" || state === "partial" || appStatus >= 400) {
        if ("run" in body || "topicResults" in body) parts.push("details=AutonomousResearchDetail");
        const topics = outcomes(body).map((item, index) => {
            const run = object(item.run);
            const reason = researchLogText(item.stopReason ?? run.stopReason, 120) ?? "reason-not-recorded";
            const runId = researchLogText(run.id, 100) ?? "none";
            return `topic${index + 1}{runId=${runId},status=${researchLogText(item.status, 40) ?? "unknown"},stopReason=${reason}}`;
        });
        parts.push(...topics);
    }
    return parts.join(" / ");
}

function issueRows(value: unknown, kind: "source" | "claim") {
    const rows = array(value).map(object);
    const issues = rows.filter((entry) => entry.error || entry.status === "failed" || entry.status === "skipped");
    return {
        count: rows.length, issueCount: issues.length, omitted: Math.max(0, issues.length - MAX_ROWS),
        issues: issues.slice(0, MAX_ROWS).map((entry) => ({
            ...(kind === "claim" ? { claimId: researchLogText(entry.claimId, 100) }
                : { sourceId: researchLogText(entry.sourceId, 100), order: number(entry.presentationOrder) }),
            status: researchLogText(entry.status, 40), error: researchLogText(entry.error),
            modelIds: array(entry.modelIds).slice(0, 16).map((id) => researchLogText(id, 200)),
            modelId: researchLogText(entry.modelId, 200),
        })),
    };
}

function stage(value: unknown, kind: "ingestion" | "revalidation" | "interpretation") {
    if (value === null || value === undefined) return null;
    const item = object(value);
    return {
        status: researchLogText(item.status, 40),
        taskId: researchLogText(item.taskId ?? item.runId, 100),
        ...issueRows(kind === "interpretation" ? item.results : item.sources, kind === "interpretation" ? "claim" : "source"),
    };
}

export type ResearchSourceAuditReader = (runId: string) => readonly AutonomousResearchSourceRecord[];

/** Bounded, allow-listed details. Missing information stays unknown rather than being guessed. */
export function researchOutcomeDiagnostics(appStatus: number, value: unknown, readSources?: ResearchSourceAuditReader) {
    const body = object(value);
    return {
        version: 1, characterId: researchLogText(body.characterId, 100),
        appStatus, statusOrigin: "akane-chat", status: researchLogText(body.status, 40),
        stopReason: researchLogText(body.stopReason, 200), error: researchLogText(body.error),
        logicalCallsUsed: number(body.logicalCallsUsed),
        topics: outcomes(body).map((item, index) => {
            const run = object(item.run), seed = object(item.seed), interest = object(item.interestFeedback);
            const runId = typeof run.id === "string" ? run.id : null;
            let auditError: string | null = null;
            let sources: readonly AutonomousResearchSourceRecord[] = [];
            if (runId && readSources) {
                try { sources = readSources(runId); }
                catch (error) { auditError = researchLogText(error instanceof Error ? error.message : String(error)); }
            }
            const issues = sources.filter((entry) => entry.error || entry.status === "failed" || entry.status === "skipped");
            const counts: Record<string, number> = {};
            for (const source of sources) counts[source.status] = (counts[source.status] ?? 0) + 1;
            return {
                topicIndex: index + 1, seedKey: researchLogText(seed.seedKey ?? run.seedKey, 250),
                runId: researchLogText(runId, 100), status: researchLogText(item.status, 40),
                stopReason: researchLogText(item.stopReason ?? run.stopReason, 200),
                runError: researchLogText(run.error),
                searchModelId: researchLogText(run.searchModelId, 200),
                logicalCallsUsed: number(run.providerCallsUsed), logicalCallLimit: number(run.providerCallBudget),
                fetchedSourceCount: number(run.fetchedSourceCount), resultClaimCount: number(run.resultClaimCount),
                sources: {
                    observed: Boolean(runId && readSources && auditError === null), count: sources.length, statusCounts: counts,
                    auditError, issueCount: issues.length, omitted: Math.max(0, issues.length - MAX_ROWS),
                    issues: issues.slice(0, MAX_ROWS).map((entry) => ({ order: entry.presentationOrder,
                        sourceId: researchLogText(entry.sourceId, 100), url: researchLogText(researchLogUrl(entry.url), 600),
                        status: entry.status, error: researchLogText(entry.error) })),
                },
                ingestion: stage(item.research, "ingestion"),
                revalidation: stage(item.revalidation, "revalidation"),
                interpretation: stage(item.interpretations, "interpretation"),
                interestFeedback: item.interestFeedback ? {
                    status: researchLogText(interest.status, 40), reason: researchLogText(interest.reason),
                    modelId: researchLogText(object(interest.proposal).modelId, 200),
                } : null,
            };
        }),
    };
}

/** Called in the already active research Worker, never in the speech/hover path. Logging cannot change a result. */
export function logResearchOutcomeDetails(result: AutonomousResearchResult, appStatus: number,
    readSources?: ResearchSourceAuditReader): void {
    if (result.status !== "failed" && result.status !== "partial") return;
    try {
        console.log(`[AutonomousResearchDetail] ${JSON.stringify(researchOutcomeDiagnostics(appStatus, result, readSources))}`);
    } catch (error) {
        // Remain observational even when a filesystem/audit reader or a log sink is unavailable.
        try { console.warn(`[AutonomousResearchDetail] unavailable: ${researchLogText(error instanceof Error ? error.message : String(error))}`); }
        catch { /* A failed logging sink must not alter research state or the HTTP result. */ }
    }
}
