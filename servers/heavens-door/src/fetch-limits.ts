/**
 * v0.8.19.64 (an answer cut by a time-out arrived a few seconds later, so money and power were spent for nothing; a fix that must be made): Node's own fetch (undici) gives up on an answer whose headers have not come within 300 s
 * (headersTimeout) and on an answer that sends nothing for 300 s (bodyTimeout), whatever the AI model's idleTimeoutSeconds or the
 * image model's timeoutSeconds say. So an AI model set to wait 600 or 900 s was cut at 300 s ("fetch failed" / "terminated").
 * From here on only this program's own limits end a call (each AI call's idle timer, each image call's timeoutSeconds, each
 * other request's AbortSignal.timeout): the process-wide dispatcher is replaced, once, by one of the same kind without those two.
 * Imported for its effect; the same file in IC-Source, Akane Chat and Heaven's Door.
 */
const DISPATCHER = Symbol.for("undici.globalDispatcher.1");
/**
 * v0.8.19.197 (Node 26.3 wrote at every start that the limits could not be lifted): undici 8, which Node 26 ships, keeps its
 * dispatcher under "undici.globalDispatcher.2" and only a wrapper of it (Dispatcher1Wrapper) under ".1" for older code. Node's
 * fetch reads ".2" there, so that one is replaced, and ".1" wraps the new one. Until 0.8.19.196 only ".1" was looked at, so on
 * Node 26 the 300 s limits stayed. An undici that keeps one dispatcher under both names (Node 24): liftDispatcher2.
 */
const DISPATCHER_2 = Symbol.for("undici.globalDispatcher.2");

type DispatcherClass = new (options: { headersTimeout: number; bodyTimeout: number }) => unknown;
type WrapperClass = new (dispatcher: unknown) => unknown;
type Holder = Record<symbol, unknown>;
type Replaceable = { constructor?: DispatcherClass; yaoriUnlimited?: boolean } | undefined;

/**
 * v0.8.19.179 (answers that took more than five minutes were cut after exactly 300 s with "fetch failed" on a PC with Node 26,
 * though this file was imported): Node makes its dispatcher when it is first needed, and when none had been made at this
 * import there was nothing to replace and nothing was replaced (on Node 22 loading node:http makes it; a program that loads
 * only this file has none). One fetch that reaches no network ("data:,") makes Node make it. Not checked on Node 26.
 */
function dispatcherOf(holder: Holder): unknown {
    if (holder[DISPATCHER] === undefined && holder === (globalThis as unknown as Holder)) void globalThis.fetch?.("data:,")?.catch(() => undefined);
    return holder[DISPATCHER];
}

/** v0.8.19.197: a dispatcher of the same kind as `current` without the two limits, marked; null when it cannot be made. */
function unlimitedLike(current: Replaceable): { yaoriUnlimited?: boolean } | null {
    if (!current || typeof current.constructor !== "function") return null;
    try {
        const next = new current.constructor({ headersTimeout: 0, bodyTimeout: 0 }) as { yaoriUnlimited?: boolean };
        next.yaoriUnlimited = true;
        return next;
    } catch {
        return null;
    }
}

/** v0.8.19.197: undici 8 (Node 26): ".2" replaced, ".1" (when there) a wrapper of the new one as undici makes it. */
function liftDispatcher2(holder: Holder): boolean {
    const current = holder[DISPATCHER_2] as Replaceable;
    if (current?.yaoriUnlimited === true) return true;
    const next = unlimitedLike(current);
    if (!next) return false;
    holder[DISPATCHER_2] = next;
    const legacy = holder[DISPATCHER] as { constructor?: WrapperClass } | undefined;
    // Node 24 (undici 7 with both names): ".1" is the dispatcher itself, the same one as ".2", and Node's fetch reads ".1" there.
    // The new one goes under both names (made as a wrapper, a dispatcher took the new one for its options and no fetch went out)
    if (legacy === current) { holder[DISPATCHER] = next; return true; }
    try {
        if (legacy && typeof legacy.constructor === "function") holder[DISPATCHER] = Object.assign(new legacy.constructor(next) as object, { yaoriUnlimited: true });
    } catch { /* ".1" is for older code only: Node's fetch reads ".2" */ }
    return true;
}

/** Whether Node's fetch now waits as long as the caller's own limit; false when this Node has no dispatcher to replace. */
export function liftFetchLimits(holder: Holder = globalThis as unknown as Holder): boolean {
    const current = dispatcherOf(holder) as Replaceable;
    if (holder[DISPATCHER_2] !== undefined) return liftDispatcher2(holder); // v0.8.19.197: Node 26
    if (current?.yaoriUnlimited === true) return true;
    const next = unlimitedLike(current);
    if (!next) return false;
    holder[DISPATCHER] = next;
    return true;
}

export const FETCH_LIMITS_LIFTED = liftFetchLimits();
// v0.8.19.179: said in the log, so that a cut after 300 s can be told from the program's own time-outs
if (!FETCH_LIMITS_LIFTED) console.error("[ERROR] [Fetch] Node's own 300 s limits on a fetch could not be lifted in this Node; an answer that takes longer may be cut (\"fetch failed\").");
