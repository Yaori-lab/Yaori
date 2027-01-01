import { setTimeout as delay } from "node:timers/promises";
import { getApiCallDiagnostic } from "./model.ts";
import { RouteFailedError } from "./model-router.ts";
import { BUSY_STATUSES } from "./openrouter-companies.ts";
import { modelHttpStatus } from "./policy-refusal.ts";
import { refusedForSize } from "./request-size.ts";
import { saysNoFreeUse } from "./service-said.ts";

/**
 * T346: the limits of use that come back by themselves (so many calls a minute, so many a day), as an AI service's refusal (HTTP 429) tells
 * them. A reply refused for a minute's limit is waited for and made; a longer one is told to the user with the time it comes back. Not
 * one of them: a model the key has no free use of at all (service-said.ts saysNoFreeUse), and a service that is busy (serviceBusy: waited for too, and asked again).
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
    if (!timeNear(reset, now)) return longWait(headers, now);
    return spanned(reset, now, new URL(endpoint).hostname === "openrouter.ai" ? "openrouter" : "");
}
/** A router that names no such time but asks for a longer wait than a minute (Retry-After): a quota that is back then. */
function longWait(headers: Record<string, string> | undefined, now: number): UsageLimit | null {
    const wait = retryAfter(headers, now);
    return wait !== null && wait > MINUTE_MS ? spanned(now + wait, now, "") : null;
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

/** The wait before a busy service is asked again when it does not say how long: this, then BUSY_WAIT_GROWTH times as long, and up to a quarter more, so that not all who were refused come back at once. */
const BUSY_WAIT_MS = 8_000;
const BUSY_WAIT_GROWTH = 4;

/** An AI service that could not answer for the moment: how long it asks to be left alone (null: it does not say). */
type Busy = { retryAfterMs: number | null };

/** Whether a reply failed because an AI service was busy for the moment (any model of the route: that one may answer a little later). */
export function serviceBusy(error: unknown, now = Date.now()): boolean { return busyOf(error, now) !== null; }
function busyOf(error: unknown, now: number): Busy | null {
    const all = (error instanceof RouteFailedError ? error.failures : [error]).map((failure) => busyModel(failure, now)).filter((busy) => busy !== null);
    return all.reduce<Busy | null>((first, busy) => (first && (first.retryAfterMs ?? 0) <= (busy.retryAfterMs ?? 0) ? first : busy), null);
}
/**
 * A busy status, or a router's 429 that is not the account's own limit (the company that runs the model is refusing everyone for now). A 429 that
 * asks for a longer wait than a minute is a quota, not a busy service. A local server is no AI service: it has its own words (local-server-watch.ts).
 */
function busyModel(error: unknown, now: number): Busy | null {
    const diagnostic = getApiCallDiagnostic(error);
    if (diagnostic?.provider === "local") return null;
    const status = refusedStatus(error), retryAfterMs = retryAfter(diagnostic?.responseHeaders, now);
    if (status !== null && BUSY_STATUSES.has(status)) return { retryAfterMs };
    if (diagnostic?.provider !== "router" || status !== 429 || limitOf(error, now) || tooLarge(error)) return null;
    return (retryAfterMs ?? 0) <= MINUTE_MS ? { retryAfterMs } : null;
}
/** The HTTP status of a refusal; a router's may come inside a stream already begun (status 200), as the error's code. */
function refusedStatus(error: unknown): number | null {
    const diagnostic = getApiCallDiagnostic(error);
    const inStream = diagnostic?.provider === "router" && diagnostic.responseStatus === 200 ? saidIn(diagnostic.rawResponse)?.error?.code : undefined;
    return typeof inStream === "number" ? inStream : modelHttpStatus(error);
}
/** Whether a reply failed because the service takes less in one request than it was sent (any model of the route; request-size.ts). */
export function requestTooLarge(error: unknown): boolean {
    return (error instanceof RouteFailedError ? error.failures : [error]).some(tooLarge);
}
function tooLarge(error: unknown): boolean {
    const detail = (error as { detail?: unknown } | null)?.detail;
    return refusedForSize(refusedStatus(error), getApiCallDiagnostic(error)?.rawResponse || (typeof detail === "string" ? detail : ""));
}
/** The Retry-After header: seconds, or a date; null when there is none. */
function retryAfter(headers: Record<string, string> | undefined, now: number): number | null {
    const given = headers?.["retry-after"]?.trim();
    if (!given) return null;
    const wait = /^\d+(?:\.\d+)?$/u.test(given) ? Number(given) * 1000 : Date.parse(given) - now;
    return Number.isNaN(wait) ? null : Math.max(0, wait);
}

/**
 * Until when a refused reply is waited for, before it is asked again: a minute's limit until it is back; a busy service (`busy`) for as long
 * as it asks, else longer after each of the `attempt`s. Null: waiting a minute would not help.
 */
export function serviceWait(error: unknown, attempt: number, now = Date.now()): { until: number; busy: boolean } | null {
    const limit = usageLimitOf(error, now);
    if (limit?.span === "minute") return { until: limit.until, busy: false };
    const busy = busyOf(error, now);
    if (!busy) return null;
    const wait = busy.retryAfterMs ?? BUSY_WAIT_MS * BUSY_WAIT_GROWTH ** (attempt - 1) * (1 + Math.random() / 4);
    return wait <= MINUTE_MS ? { until: now + wait, busy: true } : null;
}

/** The replies waiting for a limit or a busy service, by chat: the user may stop them (stopWaitingIn). */
const waiting = new Map<string, Set<AbortController>>();
/** Waits until then; the reply's own signal, or the user, ends the wait with an AbortError. */
export async function waitForLimit(chatId: string, { until }: { until: number }, signal: AbortSignal | undefined): Promise<void> {
    const stop = new AbortController(), here = waiting.get(chatId) ?? new Set();
    here.add(stop); waiting.set(chatId, here);
    try { await delay(Math.max(0, until - Date.now()) + AFTER_MS, undefined, { signal: signal ? AbortSignal.any([signal, stop.signal]) : stop.signal }); }
    finally { here.delete(stop); if (!here.size) waiting.delete(chatId); }
}
/** The user stops waiting: the Character's replies that wait in this chat end unsaid. Whether there was one. */
export function stopWaitingIn(chatId: string): boolean {
    const here = waiting.get(chatId);
    if (!here) return false;
    for (const stop of here) stop.abort();
    return true;
}
