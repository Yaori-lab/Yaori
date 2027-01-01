/**
 * v0.8.22.41 (R13: one rule; the same file in the Character and in Akane Chat): what another server said when a request to
 * it failed, for a line of the log or of an answer.
 */

/**
 * What a service said in the body of an answer that is not a success: a JSON body's `error.message`, or its `error` or
 * `message` when that is a text (nothing when it has none of them); any other body as its text. On one line.
 */
export function serviceSaid(raw: string): string {
    let said = raw;
    try {
        const body = JSON.parse(raw) as { error?: unknown; message?: unknown } | null;
        const error = body?.error && typeof body.error === "object" ? (body.error as { message?: unknown }).message : body?.error;
        said = [error, body?.message].find((value): value is string => typeof value === "string" && value.trim() !== "") ?? "";
    } catch { /* not JSON: the text as it is */ }
    return said.replaceAll(/\s+/gu, " ").trim();
}

/** The shortest head of a key that is taken out at the end of a text (shorter, and it would be an ordinary word's beginning). */
const KEY_HEAD_CHARS = 4;
/**
 * v0.8.22.53 (R13: one place; a text was cut before the key was taken out, so the head of a key that the cut went through
 * stayed): what a service said, without the key it was asked with. Every place the key is in has `***` instead; and when
 * the text ends with the head of the key (its first KEY_HEAD_CHARS characters or more: an answer that repeats the key, cut
 * there by whoever read it), that end too. Without a key, the text as it is.
 */
export function keyTakenOut(text: string, key: string | null | undefined): string {
    if (!key) return text;
    const whole = text.replaceAll(key, "***");
    for (let length = Math.min(key.length - 1, whole.length); length >= KEY_HEAD_CHARS; length -= 1) {
        if (whole.endsWith(key.slice(0, length))) return `${whole.slice(0, whole.length - length)}***`;
    }
    return whole;
}

/** How much of what a service answered is kept in the line of a refused call (the first sentences of its message; v0.8.22.41). */
const REFUSED_CALL_CHARS = 700;
/** v0.8.23.21 (T130): whether an HTTP status is a refusal for the content (451, Unavailable For Legal Reasons); policy-refusal.ts reads it. */
export function isPolicyStatus(status: number | null): boolean {
    return status === 451;
}

/**
 * v0.8.22.50 (R13: the one line; v0.8.22.41 wrote it where an AI model is called, and only there): the line of the log when
 * an AI service answers 4xx to a call made with a saved API key: the provider, the model, the HTTP status and what the
 * service answered (`raw`: the answer's body, or the error's text). The key's value is never in it: an answer that repeats
 * the key has it taken out before the text is cut (`keyOf` is asked only when there is a line to write). null for any other
 * status. v0.8.23.20 (T130): the line looks at the status alone (until then a 451 was left out here); a caller that can tell a
 * refusal for the content (the Character: policy-refusal.ts isPolicyError) does not ask for this line for one.
 */
export function clientErrorLine(provider: string, model: string, status: number | null, raw: string, keyOf: () => string | null | undefined): string | null {
    if (status === null || status < 400 || status >= 500) return null;
    return `[ERROR] [AIService] ${provider} ${model} HTTP ${status}: ${refusalSaid(raw, keyOf())}`;
}

/**
 * T341 (R13: from clientErrorLine, the one reading for every line that says a refused call): what a service answered to a refused
 * call as a line of the log keeps it: its message, the key the call was made with taken out before the text is cut.
 */
export function refusalSaid(raw: string, key: string | null | undefined): string {
    return keyTakenOut(serviceSaid(raw), key).slice(0, REFUSED_CALL_CHARS);
}

/**
 * T347 (R13: the one reading, for the Character's calls and for Akane Chat's check of a key): whether an AI service's refusal says that the
 * key has no free use of the model at all, so that every call of it is refused. Google's 429 to a key of its free tier: a quota whose
 * `quotaId` ends in "-FreeTier" was exceeded, and the message gives the limit of a free-tier quota as 0. A free quota that is only used up
 * gives its own limit (15, ...), and a paid key's quota is not "-FreeTier": neither is this. `raw` is the whole body of the answer.
 */
export function saysNoFreeUse(provider: string, status: number | null, raw: string): boolean {
    return provider === "google" && status === 429 && /"quotaId"\s*:\s*"[^"]*-FreeTier"/u.test(raw) && /_free_tier_\w+, limit: 0(?![.\d])/u.test(serviceSaid(raw));
}

/** Why a request got no answer at all: the system's code when there is one (ENOTFOUND, ECONNREFUSED, ...), else the error's own words. */
export function noAnswerReason(error: unknown): string {
    if (!(error instanceof Error)) return String(error);
    return causeOf(error)?.code ?? error.message;
}

/** v0.8.22.91 (R13: the one reading of a cause): the system's code and words of why a request got no answer (null: none given). */
function causeOf(error: unknown): { code: string | null; words: string } | null {
    const cause = error instanceof Error ? (error as Error & { cause?: unknown }).cause : undefined;
    if (!cause || typeof cause !== "object") return null;
    const { code, message } = cause as { code?: unknown; message?: unknown };
    const words = typeof message === "string" ? message.trim() : "";
    const known = typeof code === "string" && code ? code : null;
    return known || words ? { code: known, words } : null;
}

/**
 * v0.8.22.91 (T75; R13: the one reading of why a request got no answer): `fetch` says only "fetch failed"; the reason is in its
 * cause: the system's code (ECONNRESET, ENOTFOUND, EAI_AGAIN, UND_ERR_CONNECT_TIMEOUT, a certificate code ...) and its words,
 * as "CODE: words" (one of them when there is only one). Null: the error has no such cause.
 */
export function connectionCause(error: unknown): string | null {
    const cause = causeOf(error);
    if (!cause) return null;
    if (!cause.code) return cause.words;
    return cause.words && !cause.words.includes(cause.code) ? `${cause.code}: ${cause.words}` : cause.words || cause.code;
}

/**
 * v0.8.22.95 (T81, R13: the one reading, of the Characters' sparse client and Akane Chat's setting of a server PC): a BGE-M3 sparse
 * server's 503 whose JSON says `loading`: it has started and is loading its model (docs SPARSE-EMBEDDING-API).
 */
export function sparseServerLoading(status: number, text: string): boolean {
    if (status !== 503) return false;
    try { return (JSON.parse(text) as { loading?: unknown } | null)?.loading === true; } catch { return false; }
}
