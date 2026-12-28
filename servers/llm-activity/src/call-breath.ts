/**
 * T290 (the 2030s taste: a call's input drawn in from where each part of its prompt comes from, its output breathed out): what a
 * Character tells of a running call for that drawing (POST /api/call-progress, external-telemetry.ts ingestCallProgress): with the
 * estimate of its input, the shares of the prompt's parts by kind (the 14 directions; for each, its estimated tokens and where it
 * has them how many minutes ago it was, minus: until, and how relevant it was found, 0 to 1) and Other, adding up to the input's
 * estimate; when its first output came and how much output it told so far (the sum of its output estimates: A69-03, the call's own,
 * so that two calls of one axis do not count each other's); and the Web searches whose results came in while it ran (their estimate, or null: only
 * that it searched). Nothing of a part's text, name or ID is taken: a source with any other field is refused.
 *
 * Kept in memory only, for /api/state's `breath` (by call ID, the calls the screen shows: telemetry.active and telemetry.recent):
 * nothing else of this server reads it (the call log, today's totals, the usage CSV and call-history.ts's graphs have what they had).
 */
import { HISTORY_KEEP_MS } from "./call-history.ts"; // a breath is kept as long as call-history.ts keeps a call (R13)
import { fail, nonNegativeInteger, nullableNonNegativeInteger } from "./external-telemetry.ts"; // the checks of what the Characters send (R13)

/** The kinds a Character tells (independent-character-source prompt-sources.ts PROMPT_SOURCE_KINDS: the same list, the same order; R13, integration test r13-prompt-source-kinds). */
export const BREATH_SOURCE_KINDS = [
    "Deliberation", "CharaCard", "Identity", "ActiveContext",
    "Conversation", "RecentEpisodic", "LongTerm", "DirectChatArchive",
    "SemanticK", "RAG", "Lorebook", "Attachment", "WebSearch",
    "Schedule",
] as const;
export type BreathSourceKind = typeof BREATH_SOURCE_KINDS[number];
export type BreathSource = { kind: BreathSourceKind; estimatedTokens: number; minutes?: number; relevance?: number };
export type CallBreath = { sources: BreathSource[]; otherTokens: number; firstOutputAt: number | null; streamedTokens: number; searches: Array<{ at: number; estimatedTokens: number | null }> };
/** What one progress adds to a call's breath (parseBreath). */
export type BreathNote =
    | { kind: "input"; sources: BreathSource[]; otherTokens: number }
    | { kind: "output"; at: number; tokens: number }
    | { kind: "search"; at: number; estimatedTokens: number | null };

const SOURCE_FIELDS = new Set(["kind", "estimatedTokens", "minutes", "relevance"]);
const breaths = new Map<string, CallBreath & { touchedAt: number }>();

function sourceOf(raw: unknown, index: number): BreathSource {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail(`sources[${index}] must be an object`);
    const item = raw as Record<string, unknown>;
    const extra = Object.keys(item).find((key) => !SOURCE_FIELDS.has(key));
    if (extra) fail(`sources[${index}] has a field that is not taken: ${extra}`);
    if (!BREATH_SOURCE_KINDS.includes(item.kind as BreathSourceKind)) fail(`sources[${index}].kind is not a kind of prompt source`);
    return { kind: item.kind as BreathSourceKind, estimatedTokens: nonNegativeInteger(item.estimatedTokens, `sources[${index}].estimatedTokens`), ...detailOf(item, index) };
}
/** A source's minutes (a whole number; minus: until) and relevance (0 to 1), where it has them. */
function detailOf(item: Record<string, unknown>, index: number): { minutes?: number; relevance?: number } {
    if (item.minutes !== undefined && !Number.isInteger(item.minutes)) fail(`sources[${index}].minutes must be an integer`);
    if (item.relevance !== undefined && !(typeof item.relevance === "number" && item.relevance >= 0 && item.relevance <= 1)) fail(`sources[${index}].relevance must be from 0 to 1`);
    return { ...(item.minutes !== undefined ? { minutes: Number(item.minutes) } : {}), ...(item.relevance !== undefined ? { relevance: Number(item.relevance) } : {}) };
}

/**
 * What a progress body says for the breath (checked before the call is looked for: a malformed one is refused with 400); null when
 * it says nothing for it (an input told without its parts). The input's shares and Other add up to its estimate.
 */
export function parseBreath(body: Record<string, unknown>, kind: "input" | "output" | "search", at: number): BreathNote | null {
    if (kind === "search") return { kind, at, estimatedTokens: nullableNonNegativeInteger(body.estimatedTokens, "estimatedTokens") };
    if (kind === "output") return { kind, at, tokens: nonNegativeInteger(body.estimatedTokens, "estimatedTokens") };
    if (body.sources === undefined) return null;
    if (!Array.isArray(body.sources)) fail("sources must be an array");
    const sources = body.sources.map(sourceOf), otherTokens = nonNegativeInteger(body.otherTokens, "otherTokens");
    if (sources.reduce((sum, source) => sum + source.estimatedTokens, otherTokens) !== body.estimatedTokens) fail("sources and otherTokens must add up to estimatedTokens");
    return { kind, sources, otherTokens };
}

/** A note of a running call (callId: call-history.ts's and the telemetry's). */
export function noteBreath(callId: string, note: BreathNote, now = Date.now()): void {
    forgetOld(now);
    let breath = breaths.get(callId);
    if (!breath) { breath = { sources: [], otherTokens: 0, firstOutputAt: null, streamedTokens: 0, searches: [], touchedAt: now }; breaths.set(callId, breath); }
    breath.touchedAt = now;
    if (note.kind === "input") { breath.sources = note.sources; breath.otherTokens = note.otherTokens; }
    else if (note.kind === "output") { breath.firstOutputAt ??= note.at; breath.streamedTokens += note.tokens; }
    else breath.searches.push({ at: note.at, estimatedTokens: note.estimatedTokens });
}

/** A breath not told of for longer than call-history.ts keeps a call is forgotten (by its age only: never by what one screen asks for). */
function forgetOld(now: number): void {
    for (const [id, breath] of breaths) if (now - breath.touchedAt > HISTORY_KEEP_MS) breaths.delete(id);
}

/**
 * The breaths of the calls one screen shows, by call ID. What another screen shows is not touched: a screen asking for fewer recent
 * calls (?recent=) leaves the breaths of the calls it does not show to the screens that show them.
 */
export function callBreathSnapshot(callIds: Iterable<string>, now = Date.now()): Record<string, CallBreath> {
    forgetOld(now);
    const snapshot: Record<string, CallBreath> = {};
    for (const id of new Set(callIds)) {
        const breath = breaths.get(id);
        if (breath) { const { touchedAt: _touched, ...told } = breath; snapshot[id] = told; }
    }
    return snapshot;
}

/** Tests only. */
export function resetCallBreath(): void { breaths.clear(); }
