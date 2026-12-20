/**
 * Which Yaori slot a Sakana key belongs to, decided by asking Sakana's API with the key itself:
 * pay-as-you-go (Namazu, NAMAZU_API_KEY / slot sakana_payg) or subscription (Fugu, SAKANA_API_KEY / slot
 * sakana_subscription). The API is the one the Characters use (IC-Source model.ts: https://api.sakana.ai/v1).
 *
 * 1. GET {base}/models with the key (a listing; nothing is generated, nothing is charged).
 *    - 2xx: pay-as-you-go, unless the listing names models but not Sakana Namazu ("sakana-namazu"): subscription.
 *    - 401 / 403: not a pay-as-you-go key; step 2.
 * 2. POST {base}/responses with the key and a deliberately incomplete request (model "fugu", no input), which the
 *    API rejects after authenticating the key and before generating anything.
 *    - 400 / 404 / 422 / 2xx: the key is accepted: subscription.  - 401 / 403: the key is not valid ("invalid").
 * Anything else (network failure, timeout, 429, 5xx) is "unknown": the preview asks the user.
 * The key is only sent to Sakana in the Authorization header; it is never logged, stored or returned.
 */
export type SakanaKeyKind = "payg" | "subscription" | "invalid" | "unknown";
export const SAKANA_API_BASE = "https://api.sakana.ai/v1";
export const NAMAZU_MODEL = "sakana-namazu";

type ProbeOptions = { baseUrl?: string; fetchImpl?: typeof fetch; timeoutMs?: number };
/** Where and how both steps ask Sakana's API. */
type ProbeRequest = { base: string; doFetch: typeof fetch; timeoutMs: number; headers: { authorization: string; accept: string } };

export async function probeSakanaKey(key: string, options: ProbeOptions = {}): Promise<SakanaKeyKind> {
    const request = probeRequest(key, options);
    const listed = await askListing(request);
    return listed === "rejected" ? askSubscriptionCheck(request) : listed;
}

function probeRequest(key: string, options: ProbeOptions): ProbeRequest {
    const base = (options.baseUrl ?? process.env.D4C_SAKANA_API_BASE ?? SAKANA_API_BASE).replace(/\/+$/u, "");
    const doFetch = options.fetchImpl ?? fetch;
    const timeoutMs = options.timeoutMs ?? 10_000;
    const headers = { authorization: `Bearer ${key}`, accept: "application/json" };
    return { base, doFetch, timeoutMs, headers };
}

/** Step 1: the listing. "rejected" (401 / 403) sends the key on to step 2. */
async function askListing({ base, doFetch, timeoutMs, headers }: ProbeRequest): Promise<SakanaKeyKind | "rejected"> {
    let listing: Response;
    try { listing = await doFetch(`${base}/models`, { headers, signal: AbortSignal.timeout(timeoutMs) }); }
    catch { return "unknown"; }
    if (listing.ok) return listedKind(await listing.json().catch(() => null) as { data?: Array<{ id?: unknown }> } | null);
    return listing.status !== 401 && listing.status !== 403 ? "unknown" : "rejected";
}

/** A listing that names models but not Sakana Namazu is a subscription; any other is pay-as-you-go. */
function listedKind(body: { data?: Array<{ id?: unknown }> } | null): SakanaKeyKind {
    const ids = Array.isArray(body?.data) ? body!.data.map((item) => String(item?.id ?? "")) : [];
    return ids.length && !ids.includes(NAMAZU_MODEL) ? "subscription" : "payg";
}

/** Step 2: the incomplete request, rejected after the key is authenticated and before anything is generated. */
async function askSubscriptionCheck({ base, doFetch, timeoutMs, headers }: ProbeRequest): Promise<SakanaKeyKind> {
    let check: Response;
    try {
        check = await doFetch(`${base}/responses`, {
            method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ model: "fugu", max_output_tokens: 1 }), signal: AbortSignal.timeout(timeoutMs),
        });
    } catch { return "unknown"; }
    await check.arrayBuffer().catch(() => undefined);
    if (check.ok || [400, 404, 422].includes(check.status)) return "subscription";
    if (check.status === 401 || check.status === 403) return "invalid";
    return "unknown";
}
