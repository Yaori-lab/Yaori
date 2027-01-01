/**
 * T346: [Start with OpenRouter] of the first screen: OpenRouter's sign-in (OAuth with PKCE) hands over an API key of the user's own, so
 * nobody copies one. The page is sent to OpenRouter's page of permission; allowed there, the browser comes back to Akane Chat
 * (`/openrouter/callback`) with a code, which is exchanged here for the key. A browser on another device cannot come back to this
 * one: OpenRouter then shows the code, and the user pastes it.
 * A sign-in is kept in memory only, for the ten minutes a code lasts, and serves once. What came back counts only with the `state` of a
 * sign-in begun here. The verifier, the code and the key are in no page, no address of Yaori's and no log; a page knows a sign-in by its id.
 */
import { createHash, randomBytes } from "node:crypto";

const PERMISSION_PAGE = "https://openrouter.ai/auth", KEY_EXCHANGE = "https://openrouter.ai/api/v1/auth/keys";
/** How long OpenRouter keeps a code. */
export const SIGN_IN_MS = 10 * 60_000;
const EXCHANGE_TIMEOUT_MS = 15_000;
/** The address OpenRouter sends the browser back to, on the same device as Yaori (`port`: Akane Chat's). OpenRouter takes localhost at any port. */
export const SIGN_IN_CALLBACK = "/openrouter/callback";

/** Why a sign-in gave no key: "notAllowed" (no sign-in of that id, or OpenRouter does not take the code), "unreachable" (no answer: `cause`). */
export class SignInError extends Error {
    readonly kind: "notAllowed" | "unreachable";
    readonly askedUrl = KEY_EXCHANGE;
    constructor(kind: "notAllowed" | "unreachable", message: string, cause?: unknown) { super(message, { cause }); this.kind = kind; }
}

type SignIn = { verifier: string; until: number; code: string | null };
export type OpenRouterSignIn = {
    /** A sign-in begun: the page of permission, and the sign-in's id. `callback` null: OpenRouter shows the code instead of coming back. */
    begin(callback: string | null): { id: string; url: string };
    /** The browser came back: the id of its sign-in, now with its code; null when it was not allowed, or is of no sign-in here. */
    cameBack(query: URLSearchParams): string | null;
    /** The API key of a sign-in (`typed`: the code pasted, when OpenRouter showed it). It serves once. */
    key(id: string, typed: string): Promise<string>;
};

export function openRouterSignIn(now: () => number = Date.now, ask: typeof fetch = fetch): OpenRouterSignIn {
    const open = new Map<string, SignIn>();
    const live = (id: string): SignIn | undefined => {
        for (const [one, signIn] of open) if (signIn.until <= now()) open.delete(one);
        return open.get(id);
    };
    return {
        begin(callback) {
            const verifier = randomBytes(32).toString("base64url"), id = randomBytes(24).toString("base64url");
            live(id); // those past their time go
            open.set(id, { verifier, until: now() + SIGN_IN_MS, code: null });
            const url = new URL(PERMISSION_PAGE);
            if (callback) { url.searchParams.set("callback_url", callback); url.searchParams.set("state", id); }
            url.searchParams.set("code_challenge", createHash("sha256").update(verifier).digest("base64url"));
            url.searchParams.set("code_challenge_method", "S256");
            return { id, url: url.href };
        },
        cameBack(query) {
            const id = query.get("state") ?? "", code = query.get("code"), signIn = live(id);
            if (!signIn || !code || signIn.code) return null;
            signIn.code = code;
            return id;
        },
        async key(id, typed) {
            const signIn = live(id), code = signIn?.code ?? typed;
            if (!signIn || !code) throw new SignInError("notAllowed", "There is no sign-in waiting for a key.");
            open.delete(id);
            return exchanged(ask, code, signIn.verifier);
        },
    };
}

/** The key OpenRouter gives for a code. */
async function exchanged(ask: typeof fetch, code: string, verifier: string): Promise<string> {
    let status: number, body: string;
    try {
        const response = await ask(KEY_EXCHANGE, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }), signal: AbortSignal.timeout(EXCHANGE_TIMEOUT_MS) });
        status = response.status; body = await response.text();
    } catch (error) { throw new SignInError("unreachable", "OpenRouter gave no answer to the sign-in.", error); }
    const key = status === 200 ? keyOf(body) : null;
    if (!key) throw new SignInError("notAllowed", `OpenRouter gave no key for the sign-in (HTTP ${status}).`);
    return key;
}
function keyOf(body: string): string | null {
    let answer: unknown;
    try { answer = JSON.parse(body); } catch { return null; }
    const key = (answer as { key?: unknown } | null)?.key;
    return typeof key === "string" && /^\S+$/u.test(key) ? key : null;
}
