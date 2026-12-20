/**
 * T73 part 1 (a local LLM speaks sooner when it does not read the same beginning of the prompt again): a llama.cpp server
 * (llama-server) keeps what it has read of a prompt in its slots, one per request it serves at once, and reads only what
 * follows the part that is the same as last time (cache_prompt). A Character's speech is sent to the same slot each time
 * (id_slot), so another Character's or a background call's prompt does not take its place there as often.
 *
 * How many slots a server has is learnt from the server itself, beside the calls and never in their way: an answer that says it
 * comes from llama.cpp (its `Server` header) has the server's /props (total_slots) asked for afterwards; the next speech calls
 * name a slot of that many. A server that does not say so (Ollama, vLLM, a server behind the load balancer), a /props that does
 * not answer with a number of slots, and a call that failed (the server may have been started again with other settings)
 * leave the server with no slots known: its calls name none, and it chooses as it does by itself. Kept in memory only.
 */

const known = new Map<string, number>();
const asking = new Set<string>();

/** The server's own address for its /props: its /v1 URL (Chat Completions) without /v1. */
export function serverRootOf(baseUrl: string): string {
    return baseUrl.replace(/\/+$/u, "").replace(/\/v1$/u, "");
}

/** The slots a server at `baseUrl` is known to have (null: none known). */
export function knownSlots(baseUrl: string): number | null {
    return known.get(baseUrl) ?? null;
}

/** A call to the server at `baseUrl` was answered with `headers`: from llama.cpp, its slots are asked for (once at a time); else none are known. */
export function noteServerAnswer(fetchImpl: typeof fetch, baseUrl: string, key: string, headers: Headers): void {
    if (!/llama\.cpp/iu.test(headers.get("server") ?? "")) { known.delete(baseUrl); return; }
    if (asking.has(baseUrl)) return;
    asking.add(baseUrl);
    void askSlots(fetchImpl, baseUrl, key).finally(() => asking.delete(baseUrl));
}

/** A call to the server failed: its slots are asked for again after its next answer. */
export function forgetSlots(baseUrl: string): void {
    known.delete(baseUrl);
}

async function askSlots(fetchImpl: typeof fetch, baseUrl: string, key: string): Promise<void> {
    let slots: number | null = null;
    try {
        const response = await fetchImpl(`${serverRootOf(baseUrl)}/props`, { headers: { accept: "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) } });
        if (response.ok) slots = slotCountOf(await response.json());
    } catch (error) {
        console.log(`[Local LLM] ${baseUrl}: its slots could not be read (/props): ${error instanceof Error ? error.message : String(error)}`);
    }
    if (slots === null) known.delete(baseUrl); else known.set(baseUrl, slots);
    logSlotsOnce(baseUrl, slots);
}

function slotCountOf(body: unknown): number | null {
    const total = body && typeof body === "object" ? (body as { total_slots?: unknown }).total_slots : null;
    return typeof total === "number" && Number.isInteger(total) && total > 0 ? total : null;
}

/** The slot of a Character on a server with `slots` slots: the same for the same Character each time (FNV-1a of its ID). */
export function characterSlot(characterId: string, slots: number): number {
    let hash = 0x811c9dc5;
    for (const unit of Buffer.from(characterId, "utf8")) hash = Math.imul(hash ^ unit, 0x01000193) >>> 0;
    return hash % slots;
}

const told = new Map<string, number | null>();
/** One line when what a server says of its slots is new (the first time, a server started again with another count). */
function logSlotsOnce(baseUrl: string, slots: number | null): void {
    if (told.has(baseUrl) && told.get(baseUrl) === slots) return;
    told.set(baseUrl, slots);
    console.log(slots === null
        ? `[Local LLM] ${baseUrl}: llama.cpp names no slots (/props); the speech is sent without a slot`
        : `[Local LLM] ${baseUrl}: llama.cpp with ${slots} slot(s); each Character's speech is sent to its own slot`);
}
