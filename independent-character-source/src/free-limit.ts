import { setTimeout as delay } from "node:timers/promises";
import { getApiCallDiagnostic } from "./model.ts";
import { RouteFailedError } from "./model-router.ts";
import { modelHttpStatus } from "./policy-refusal.ts";
import { saysNoFreeUse } from "./service-said.ts";

/**
 * T346: the limits of use that come back by themselves (so many calls a minute, so many a day), as an AI service's refusal (HTTP 429) tells
 * them. A reply refused for a minute's limit is waited for and made; a longer one is told to the user with the time it comes back. Not
 * one of them: a model the key has no free use of at all (service-said.ts saysNoFreeUse), and a service that is busy.
 * `service`: whose limit it is, for what the user can do about it ("": another router's).
 */
export type UsageLimit = { span: "minute" | "day"; until: number; service: "google" | "openrouter" | "" };

/** How long a limit may still last to be waited for: the services count calls by the minute; a moment more for the clocks. */
const MINUTE_MS = 65_000;
/** After the time the service named: its clock and this one differ, and calls that waited together do not all come at once. */
const AFTER_MS = 1_000;
const DAY_MS = 24 * 60 * 60 * 1000;

type Said = { error?: { code?: unknown; details?: unknown; metadata?: { provider_code?: unknown; headers?: unknown } } };
type Detail = { violations?: unknown; retryDelay?: unknown };

/** The limit that kept a reply from being made; null when it was something else. Of several models' limits, the one that is back first. */
export function usageLimitOf(error: unknown, now = Date.now()): UsageLimit | null {
    const limits = (error instanceof RouteFailedError ? error.failures : [error]).map((failure) => limitOf(failure, now)).filter((limit) => limit !== null);
    return limits.reduce<UsageLimit | null>((first, limit) => (first && first.until <= limit.until ? first : limit), null);
}

function limitOf(error: unknown, now: number): UsageLimit | null {
    const diagnostic = getApiCallDiagnostic(error);
    if (diagnostic?.provider === "router") return routerLimit(diagnostic.endpoint, diagnostic.responseStatus, diagnostic.responseHeaders, saidIn(diagnostic.rawResponse), now);
    // Gemini's adapter throws the whole body as the error's detail (model.ts GeminiHttpError)
    const detail = (error as { detail?: unknown } | null)?.detail;
    return modelHttpStatus(error) === 429 && typeof detail === "string" ? googleLimit(detail, now) : null;
}

/** Google: which quota was used up (QuotaFailure), and when to try again (RetryInfo, for a minute's); a day's is counted anew at midnight, Pacific time. */
function googleLimit(raw: string, now: number): UsageLimit | null {
    if (saysNoFreeUse("google", 429, raw)) return null;
    const said = saidIn(raw)?.error?.details, details: Detail[] = Array.isArray(said) ? said : [];
    const quotas = details.flatMap((detail) => (Array.isArray(detail?.violations) ? detail.violations : [])).map((violation) => String(violation?.quotaId));
    if (quotas.some((id) => id.includes("PerDay"))) return { span: "day", until: nextPacificMidnight(now), service: "google" };
    if (!quotas.some((id) => id.includes("PerMinute"))) return null;
    const seconds = Number(/^(\d+(?:\.\d+)?)s$/u.exec(String(details.find((detail) => detail?.retryDelay)?.retryDelay))?.[1] ?? 60);
    return spanned(now + seconds * 1000, now, "google");
}

/**
 * OpenRouter (and a router that says it the same way): a limit of the account's own carries X-RateLimit-Reset, in milliseconds since 1970;
 * a model's own company being busy carries none, or its code (metadata.provider_code). The refusal may also come inside a stream already begun (status 200).
 */
function routerLimit(endpoint: string, status: number | undefined, headers: Record<string, string> | undefined, said: Said | null, now: number): UsageLimit | null {
    const error = said?.error, metadata = error?.metadata;
    if ((status !== 429 && error?.code !== 429) || metadata?.provider_code) return null;
    const reset = Number(headers?.["x-ratelimit-reset"] ?? namedIn(metadata?.headers, "x-ratelimit-reset"));
    if (!timeNear(reset, now)) return null;
    return spanned(reset, now, new URL(endpoint).hostname === "openrouter.ai" ? "openrouter" : "");
}
/** A number that is no time in milliseconds (seconds or nanoseconds, as some routers send) tells nothing. */
const timeNear = (at: number, now: number): boolean => at > now - DAY_MS && at < now + 366 * DAY_MS;
function namedIn(headers: unknown, name: string): unknown {
    return headers && typeof headers === "object" ? Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1] : undefined;
}
function spanned(until: number, now: number, service: UsageLimit["service"]): UsageLimit {
    return { span: until - now <= MINUTE_MS ? "minute" : "day", until, service };
}

/** What a service answered: a JSON body, or the last event of a stream that carries an error; null when it is neither. */
function saidIn(raw: string): Said | null {
    const events = raw.split("\n").filter((line) => line.startsWith("data:") && line.includes('"error"')).map((line) => line.slice(5));
    for (const text of [raw, ...events.reverse()]) {
        try { const said = JSON.parse(text) as Said | null; if (said?.error) return said; } catch { /* not this one */ }
    }
    return null;
}

const PACIFIC = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "numeric", minute: "numeric", second: "numeric" });
function sincePacificMidnight(at: number): number {
    const part = Object.fromEntries(PACIFIC.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
    return ((part.hour! * 60 + part.minute!) * 60 + part.second!) * 1000;
}
/** The next midnight in Pacific time (a day there has 23 or 25 hours twice a year: looked at again from where a day of 24 would end). */
function nextPacificMidnight(now: number): number {
    const second = Math.floor(now / 1000) * 1000, guess = second + DAY_MS - sincePacificMidnight(second), past = sincePacificMidnight(guess);
    return past < DAY_MS / 2 ? guess - past : guess + DAY_MS - past;
}

/** The replies waiting for a limit, by chat: the user may stop them (stopWaitingIn). */
const waiting = new Map<string, Set<AbortController>>();
/** Waits until the limit is back; the reply's own signal, or the user, ends the wait with an AbortError. */
export async function waitForLimit(chatId: string, limit: UsageLimit, signal: AbortSignal | undefined): Promise<void> {
    const stop = new AbortController(), here = waiting.get(chatId) ?? new Set();
    here.add(stop); waiting.set(chatId, here);
    try { await delay(Math.max(0, limit.until - Date.now()) + AFTER_MS, undefined, { signal: signal ? AbortSignal.any([signal, stop.signal]) : stop.signal }); }
    finally { here.delete(stop); if (!here.size) waiting.delete(chatId); }
}
/** The user stops waiting: the Character's replies that wait in this chat end unsaid. Whether there was one. */
export function stopWaitingIn(chatId: string): boolean {
    const here = waiting.get(chatId);
    if (!here) return false;
    for (const stop of here) stop.abort();
    return true;
}
