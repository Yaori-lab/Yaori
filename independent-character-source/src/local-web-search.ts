import { promptTrustBoundary } from "./prompt-trust.ts";
import { clientErrorLine, isPolicyStatus } from "./service-said.ts"; // v0.8.22.50; v0.8.23.21 (T130): the one judgment of a refusal's status

/**
 * v0.8.15.152 (Web search with a local LLM too, by a SearXNG on the user's own PC): the
 * Web search of a local LLM. A local LLM has no search of its own, so it is given one tool, web_search; when it calls it,
 * the Character asks the SearXNG at the entry's searchUrl (GET {searchUrl}/search?q=…&format=json) and hands back the
 * results. SearXNG must have the json format on (setup-searxng does that). Nothing else is fetched: the result pages are
 * not opened (their snippets only), as with the providers' own searches.
 *
 * v0.8.15.163 (Docker Desktop does not run on every Windows, so SearXNG is not for everyone): or the
 * Brave Search API with the key of "Brave Search" in the API keys (BRAVE_SEARCH_API_KEY): nothing to install. The entry's
 * searchUrl (SearXNG) comes first; without it the key is used.
 */

/** The tool a local LLM is given (OpenAI Chat Completions "tools"). */
export const LOCAL_WEB_SEARCH_TOOL = Object.freeze({
    type: "function",
    function: Object.freeze({
        name: "web_search",
        description: "Search the Web for current or factual information. Returns the titles, URLs and short snippets of the top results.",
        parameters: Object.freeze({
            type: "object",
            properties: Object.freeze({ query: Object.freeze({ type: "string", description: "The search words." }) }),
            required: Object.freeze(["query"]),
        }),
    }),
});

// T210: how many searches one answer may make is the Character's (cognition.ts resolveWebSearchLimit, 4 by default), as
// Claude's max_uses is: model.ts LocalModel counts them.
/** The results handed to the model per search, and the length of each snippet. */
export const LOCAL_WEB_SEARCH_RESULTS = 5;
const SNIPPET_CHARACTERS = 500;
const SEARCH_TIMEOUT_MS = 20_000;

export type LocalSearchResult = { title: string; url: string; snippet: string };

function cleanText(value: unknown, limit: number): string {
    return (typeof value === "string" ? value : "").replace(/[\u0000-\u001f\u007f]/gu, " ").replace(/\s+/gu, " ").trim().slice(0, limit);
}

/** A result URL that may be shown and cited: http(s), no credentials, no control characters. */
function citableUrl(value: unknown): string | null {
    if (typeof value !== "string" || value.length > 4096 || /[\u0000- \u007f<>]/u.test(value)) return null;
    try {
        const url = new URL(value);
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
        return url.href;
    } catch { return null; }
}

/**
 * One search: the top results of SearXNG for `query`. An error (SearXNG not answering, the json format off, a body that
 * is not its answer) is thrown with the reason; the caller hands it to the model as the tool's result.
 */
export async function searchSearxng(searchUrl: string, query: string, options: { signal?: AbortSignal; language?: string; fetchImpl?: typeof fetch } = {}): Promise<LocalSearchResult[]> {
    const url = new URL(searchUrl.replace(/\/+$/u, "") + "/search");
    url.searchParams.set("q", query);
    url.searchParams.set("format", "json");
    if (options.language) url.searchParams.set("language", options.language);
    const timeout = AbortSignal.timeout(SEARCH_TIMEOUT_MS);
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const response = await (options.fetchImpl ?? fetch)(url, { headers: { accept: "application/json" }, signal });
    const text = await response.text(); // v0.8.23.4 (T87): of any size (was refused past 2 MiB)
    if (response.status === 403) throw new Error("SearXNG refused the json format (HTTP 403): turn on search.formats json in its settings.yml (setup-searxng does)");
    if (!response.ok) throw new Error(`SearXNG HTTP ${response.status}: ${text.slice(0, 200)}`);
    return searxngResults(text);
}

/** v0.8.23.4 (out of searchSearxng, by role): the top results of SearXNG's answer (http(s) URLs, each once); an answer not its own throws. */
function searxngResults(text: string): LocalSearchResult[] {
    let body: { results?: unknown };
    try { body = JSON.parse(text) as { results?: unknown }; } catch { throw new Error("SearXNG did not answer JSON (is the json format on?)"); }
    if (!body || !Array.isArray(body.results)) throw new Error("SearXNG's answer has no results list");
    const seen = new Set<string>();
    const results: LocalSearchResult[] = [];
    for (const item of body.results as Array<Record<string, unknown>>) {
        const href = citableUrl(item?.url);
        if (!href || seen.has(href)) continue;
        seen.add(href);
        results.push({ title: cleanText(item.title, 240) || new URL(href).hostname, url: href, snippet: cleanText(item.content, SNIPPET_CHARACTERS) });
        if (results.length >= LOCAL_WEB_SEARCH_RESULTS) break;
    }
    return results;
}

/** v0.8.15.163: the Brave Search API's Web search. */
export const BRAVE_SEARCH_ENDPOINT = "https://api.search.brave.com/res/v1/web/search";

/** Text with its HTML tags taken out (Brave marks the matched words with <strong>) and its entities read. */
function plainText(value: unknown): string {
    if (typeof value !== "string") return "";
    return value.replace(/<[^>]*>/gu, "")
        .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/giu, (whole, dec: string | undefined, hex: string | undefined, name: string | undefined) => {
            if (dec || hex) { const code = Number.parseInt(dec ?? hex!, dec ? 10 : 16); return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " "; }
            return ({ amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" } as Record<string, string>)[name!.toLowerCase()] ?? whole;
        });
}

/**
 * v0.8.15.163: one search with the Brave Search API (GET …/res/v1/web/search?q=…&count=…, the key in X-Subscription-Token):
 * the top web results. An error (a wrong key, the plan's limit, a body that is not its answer) is thrown with the reason;
 * the caller hands it to the model as the tool's result. The key is never put in the error or the log.
 */
export async function searchBrave(apiKey: string, query: string, options: BraveOptions = {}): Promise<LocalSearchResult[]> {
    const { response, text } = await braveAnswer(apiKey, query, options);
    // v0.8.23.21 (T130): a refusal for the content (451) is no fault of the key: a warning, and the search found nothing
    if (isPolicyStatus(response.status)) {
        console.warn(`[WARN] [WebSearch] Brave Search HTTP ${response.status}: refused for its content; taken as no results.`);
        return [];
    }
    if (!response.ok) throw braveRefusal(response.status, text, apiKey);
    return braveResults(braveList(text));
}
/** T330: Brave's own codes for search_lang (its API reference's table); a code it does not list is refused, so a language outside it is not sent. */
const BRAVE_LANGUAGES = new Set(["ar", "eu", "bn", "bg", "ca", "zh-hans", "zh-hant", "hr", "cs", "da", "nl", "en", "en-gb", "et", "fi", "fr", "gl", "de", "gu", "he", "hi", "hu", "is", "it", "jp", "kn", "ko", "lv", "lt", "ms", "ml", "mr", "nb", "pl", "pt-br", "pt-pt", "pa", "ro", "ru", "sr", "sk", "sl", "es", "sv", "ta", "te", "th", "tr", "uk", "vi"]);
/**
 * The codes Brave names differently from the language tag. Only a tag's own script or region decides between two of Brave's codes: a
 * language alone that Brave lists only by its variants (zh, pt) is not sent (no variant is guessed from a language: R28).
 */
const BRAVE_NAMES: Record<string, string> = { ja: "jp", "zh-cn": "zh-hans", "zh-sg": "zh-hans", "zh-tw": "zh-hant", "zh-hk": "zh-hant", "zh-mo": "zh-hant" };
/** Brave's code for a conversation language (a BCP 47 tag): the whole tag when Brave has it, else its language alone; none when Brave lists neither. */
function braveLanguage(tag: string | undefined): string | null {
    const whole = (tag ?? "").toLowerCase(), first = whole.split("-")[0] ?? "";
    return [whole, first].map((name) => BRAVE_NAMES[name] ?? name).find((name) => BRAVE_LANGUAGES.has(name)) ?? null;
}
type BraveOptions = { signal?: AbortSignal; language?: string; fetchImpl?: typeof fetch };
/** v0.8.22.50 (out of searchBrave, by role): the request, and the answer's status and text. */
async function braveAnswer(apiKey: string, query: string, options: BraveOptions): Promise<{ response: Response; text: string }> {
    const url = new URL(BRAVE_SEARCH_ENDPOINT);
    url.searchParams.set("q", query);
    url.searchParams.set("count", String(LOCAL_WEB_SEARCH_RESULTS * 2));
    const language = braveLanguage(options.language);
    if (language) url.searchParams.set("search_lang", language);
    const timeout = AbortSignal.timeout(SEARCH_TIMEOUT_MS);
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const response = await (options.fetchImpl ?? fetch)(url, { headers: { accept: "application/json", "x-subscription-token": apiKey }, redirect: "manual", signal });
    return { response, text: await response.text() };
}
/**
 * v0.8.22.50 (out of searchBrave, by role): the failure of an answer that is no success, as it was (what the model is told);
 * and a 4xx is said in the log as every refused call of an AI service is (service-said.ts clientErrorLine: the service, the
 * HTTP status, what it answered, never the key): the search is always asked with this Character's saved key.
 */
function braveRefusal(status: number, text: string, apiKey: string): Error {
    const line = clientErrorLine("brave_search", "Brave Search", status, text, () => apiKey);
    if (line) console.error(line);
    if (status === 401 || status === 403) return new Error(`Brave Search refused the API key (HTTP ${status}): check "Brave Search" in the API keys`);
    if (status === 429) return new Error("Brave Search: the plan's limit was reached (HTTP 429)");
    return new Error(`Brave Search HTTP ${status}: ${cleanText(text, 200)}`);
}
/** v0.8.22.50 (out of searchBrave, by role): the list of results of an answer's text (none: nothing was found, no web section). */
function braveList(text: string): unknown[] {
    let body: { web?: { results?: unknown } };
    try { body = JSON.parse(text) as { web?: { results?: unknown } }; } catch { throw new Error("Brave Search did not answer JSON"); }
    const list = body?.web?.results;
    if (list === undefined) return [];
    if (!Array.isArray(list)) throw new Error("Brave Search's answer has no results list");
    return list;
}
/** v0.8.22.50 (out of searchBrave, by role): the results that can be cited, each URL once, as many as a search gives. */
function braveResults(list: unknown[]): LocalSearchResult[] {
    const seen = new Set<string>();
    const results: LocalSearchResult[] = [];
    for (const item of list as Array<Record<string, unknown>>) {
        const href = citableUrl(item?.url);
        if (!href || seen.has(href)) continue;
        seen.add(href);
        results.push({ title: cleanText(plainText(item.title), 240) || new URL(href).hostname, url: href, snippet: cleanText(plainText(item.description), SNIPPET_CHARACTERS) });
        if (results.length >= LOCAL_WEB_SEARCH_RESULTS) break;
    }
    return results;
}

/**
 * The tool result the model reads: the trust boundary (search results are outside data, L3) and the results as JSON, or
 * the error when the search failed (the model then answers without it).
 */
export function searchToolContent(query: string, outcome: { results: readonly LocalSearchResult[]; note?: string } | { error: string }): string {
    const body = "error" in outcome
        ? { query, error: outcome.error }
        : { query, results: outcome.results.map((result, index) => ({ n: index + 1, title: result.title, url: result.url, snippet: result.snippet })), ...(outcome.note ? { note: outcome.note } : {}) }; // T210: note, why fewer results fit
    return `${promptTrustBoundary(3)}\n${JSON.stringify(body)}`;
}

/** The query of a web_search call's arguments (a JSON object with "query"), or null when there is none. */
/** T216 (the reader of searchToolContent, R13): the results a tool answer of this model gives (none: an answer without results). */
export function searchToolResults(content: string): Array<{ title: string; url: string }> {
    const body = JSON.parse(content.slice(content.lastIndexOf("\n") + 1)) as { results: Array<{ title: string; url: string }> } | { error: string };
    return "error" in body ? [] : body.results; // an error's answer (searchToolContent) holds no results
}

export function searchQueryOf(argumentsText: string): string | null {
    try {
        const value = JSON.parse(argumentsText || "{}") as { query?: unknown };
        const query = typeof value?.query === "string" ? value.query.trim().slice(0, 400) : "";
        return query || null;
    } catch { return null; }
}
