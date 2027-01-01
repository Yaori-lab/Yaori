/**
 * T346 (the free models of OpenRouter, openrouter/free): each request is given to a free model chosen at random, which one of several
 * companies runs, and goes on to other free models by itself. When all it tried refuse for the moment, the same companies may be chosen again:
 * asked once more at once, without the companies that refused (provider.ignore takes their names as the refusal gives them). Only fewer of the same
 * free models are left: no other model or price comes in. A request with pictures is given only to the few free models that see them: the second one
 * goes without them, and the model is told so in their place.
 */
export const OPENROUTER_FREE = "openrouter/free";

/** HTTP statuses of a service that cannot answer now (overloaded, stopped for a moment): the same call may be answered a little later. */
export const BUSY_STATUSES: ReadonlySet<number> = new Set([502, 503, 504, 529]);

type Refusal = { error?: { metadata?: { provider_name?: unknown; previous_errors?: unknown } } } | null;

/** OpenRouter's refusal names the account (user_id): not kept in an error or a log, which the user may hand to others. */
export function withoutAccountId(raw: string): string { return raw.replace(/("user_id"\s*:\s*)"[^"]*"/gu, '$1"[redacted]"'); }

/** The companies a refused request was tried at, by the names OpenRouter gives them; empty: not a refusal for the moment, or none is named. */
function companiesThatRefused(status: number, raw: string): string[] {
    if (status !== 429 && !BUSY_STATUSES.has(status)) return [];
    let said: Refusal;
    try { said = JSON.parse(raw) as Refusal; } catch { return []; }
    const last = said?.error?.metadata, before = Array.isArray(last?.previous_errors) ? last.previous_errors as { provider_name?: unknown }[] : [];
    const names = [last, ...before].map((one) => one?.provider_name);
    return [...new Set(names.filter((name) => typeof name === "string" && name !== ""))] as string[];
}

/** What the model is told in the place of the pictures of a request (only this call's fact: it may know them from before, as its own face or a picture it made). */
const PICTURES_LEFT_OUT = "[System] The pictures attached here could not be shown to you this time.";

type Part = { type?: unknown };
/** The request without its pictures (each message's told once); the same request when it has none. */
function withoutPictures(request: { messages?: { content?: unknown }[] }): object {
    return { ...request, messages: request.messages?.map((message) => {
        const parts = Array.isArray(message.content) ? message.content as Part[] : [], kept = parts.filter((part) => part.type !== "image_url");
        return kept.length === parts.length ? message : { ...message, content: [...kept, { type: "text", text: PICTURES_LEFT_OUT }] };
    }) };
}

/** The request sent, and when companies refused it for the moment, sent once more without them and without its pictures: that answer, else the first refusal. */
export async function askedAwayFrom(send: (body: string) => Promise<Response>, body: string): Promise<Response> {
    const first = await send(body);
    if (first.ok) return first;
    const refused = companiesThatRefused(first.status, await first.clone().text());
    if (!refused.length) return first;
    console.warn(`[OpenRouter] ${refused.join(", ")} refused for the moment (HTTP ${first.status}); asked once more without them.`);
    const second = await send(JSON.stringify({ ...withoutPictures(JSON.parse(body) as object), provider: { ignore: refused } }));
    if (second.ok) return second;
    await second.body?.cancel();
    return first;
}
