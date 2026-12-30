import { setTimeout as sleep } from "node:timers/promises";
import { performance } from "node:perf_hooks";
import { cognitionFamily } from "./cognition.ts";
import { DEFAULT_TYPING_SECONDS_PER_CHARACTER, normalizeTypingSecondsPerCharacter } from "./character-card.ts";
import { renderMessageHtml, escapeHtml } from "./message-format.js";
import { CYBERIZATION_FIRST_DAY_TYPING_SECONDS, cyberizationStage, type CyberizationRecord } from "./cyberization-rules.ts";

/**
 * How a finished utterance is shown in the chat. "unpaced": the model's text is passed on as it streams (non-Human
 * types). "thinking" / "flow": a Human-type Character types the finished text at intervalMs per displayed character
 * (its card's typingSecondsPerCharacter; 0 = the whole text at once). Pacing is display only: the text is complete
 * before typing starts, so it never adds model calls.
 */
export type SpeechPacingPlan = { mode: "thinking" | "flow" | "unpaced"; intervalMs: number };
export type SpeechActiveTopic = { key: string; text: string; activation: number };
export type SpeechPacingConfig = { sex?: string; typingSecondsPerCharacter?: number; cyberization?: CyberizationRecord };
/**
 * v0.8.11.3: the typed text is sent to Akane Chat at most once per SPEECH_FRAME_MS, carrying as many characters as the
 * elapsed time allows. A faster typing speed puts more characters in a frame; it never sends more updates.
 */
export const SPEECH_FRAME_MS = 250;
export const isPacedSpeech = (plan: SpeechPacingPlan): boolean => plan.mode !== "unpaced";
/** The configured typing interval in ms (default 200; clamped 0..1000 in 50 ms steps). */
export function typingIntervalMs(config: SpeechPacingConfig | undefined): number {
    let seconds: number | undefined;
    try { seconds = normalizeTypingSecondsPerCharacter(config?.typingSecondsPerCharacter); } catch { seconds = undefined; }
    return Math.round((seconds ?? DEFAULT_TYPING_SECONDS_PER_CHARACTER) * 1000);
}
/**
 * v0.8.13.2: a cyberized Prosthetic body recovers in 24-hour windows from the surgery: Day 0 types one character per
 * second, Day 1 at the former Human typing speed (the card's typingSecondsPerCharacter, 0.1 s when absent since v0.8.19.48), and from
 * Day 2 on its text is shown as it is generated, like any Prosthetic body. null: not in recovery.
 */
export function cyberizationRecoveryPacing(config: SpeechPacingConfig | undefined, nowMs = Date.now()): SpeechPacingPlan | null {
    if (config?.sex !== "prosthetic" || !config.cyberization) return null;
    const stage = cyberizationStage(config.cyberization, nowMs);
    if (stage === 0) return { mode: "thinking", intervalMs: CYBERIZATION_FIRST_DAY_TYPING_SECONDS * 1000 };
    if (stage === 1) return { mode: "thinking", intervalMs: typingIntervalMs(config) };
    return null;
}
/** Only program-owned trigger metadata may set directAlarm; never infer it from message text. */
export function resolveSpeechPacing(config: SpeechPacingConfig, relatedKey?: string,
    activeTopics: readonly SpeechActiveTopic[] = [], directAlarm = false, nowMs = Date.now()): SpeechPacingPlan {
    const recovery = cyberizationRecoveryPacing(config, nowMs);
    if (recovery) return recovery;
    // Other non-Human types (and a Prosthetic body after its recovery) stream the text as generated.
    // v0.8.15.26: a missing type is an error (cognitionFamily), not Human.
    if (cognitionFamily(config.sex) !== "human") return { mode: "unpaced", intervalMs: 0 };
    const related = relatedKey ? activeTopics.find((item) => item.key === relatedKey) : undefined;
    const flow = directAlarm || Boolean(related && Number.isFinite(related.activation)
        && related.activation >= 0.8 && related.activation <= 1);
    // "flow" (speaking about a strongly active topic) is kept as a label; both type at the Character's own speed.
    return { mode: flow ? "flow" : "thinking", intervalMs: typingIntervalMs(config) };
}

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const entities: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
/**
 * edit (v0.8.13.56): how many times the typed text was taken back (erased to fix or rewrite it). A frame with a higher
 * edit replaces what is shown even when it shows fewer characters; within one edit, frames only grow.
 */
export type SpeechFrame = { html: string; text: string; revealed: number; edit?: number };
/** Render the existing safe Markdown subset ONCE. Syntax has no typing cost;
 * only displayed grapheme clusters (not UTF-16 units or model tokens) consume time.
 * Each prefix is independently balanced and contains no unpublished suffix text.
 */
// v0.8.15.120 (SA117-01 of the static analysis): the plain text of a frame (shown while the speech is typed) keeps
// the breaks the HTML makes by its blocks — a line break between a heading, list items, quotes, code, rules and table
// rows, a space between table cells — so "# Heading\nbody" in Japanese is not shown as "Headingbody" nor two list items as one word. A break is
// layout, not a keystroke: it is added before the next character and is not counted in `revealed`.
const BLOCK_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "ul", "ol", "li", "blockquote", "pre", "hr", "table", "thead", "tbody", "tr", "div"]);
const CELL_TAGS = new Set(["td", "th"]);
export function* speechFrames(raw: string): Generator<SpeechFrame> {
    const html = renderMessageHtml(raw);
    const stack: string[] = [];
    let prefix = "", text = "", revealed = 0, pending = "";
    for (const token of html.match(/<[^>]*>|[^<]+/gu) ?? []) {
        if (token.startsWith("<")) {
            prefix += token;
            pending = followTag(token, stack, pending);
            continue;
        }
        const decoded = token.replace(/&(?:amp|lt|gt|quot|#39);/gu, (entity) => entities[entity]!);
        text = withBreak(text, decoded, pending);
        pending = "";
        for (const { segment } of segmenter.segment(decoded)) {
            prefix += escapeHtml(segment); text += segment;
            if (/^[\r\n]+$/u.test(segment)) continue; // layout, not a keystroke
            revealed++;
            yield { html: prefix + [...stack].reverse().map((tag) => `</${tag}>`).join(""), text, revealed };
        }
    }
}
/** Tags that hold nothing, so they are not left open. */
const EMPTY_TAGS: readonly string[] = ["br", "hr", "img", "input"];
/**
 * One tag of the rendered HTML: the open tags (`stack`, closed at the end of every frame) follow it, and the break it makes
 * before the next character comes back — a line break after a block's tag, a space after a cell's opening tag (unless a line
 * break is already waiting), else what was waiting.
 */
function followTag(token: string, stack: string[], pending: string): string {
    const close = /^<\/(\w+)>$/u.exec(token);
    const open = /^<(\w+)(?:\s[^>]*)?>$/u.exec(token);
    if (close) stack.pop();
    else if (open && !EMPTY_TAGS.includes(open[1]!)) stack.push(open[1]!);
    const tag = (close ?? open)?.[1];
    if (tag && BLOCK_TAGS.has(tag)) return "\n";
    if (open && tag && CELL_TAGS.has(tag) && pending !== "\n") return " ";
    return pending;
}
/**
 * The plain text with the waiting break put before the next text.
 * v0.8.15.121 (SA120-01): a line break is left out only next to a line break; a space or a tab around it does not
 * stand for it ("# Heading\n  body" keeps its break). A cell's space is left out next to any blank.
 */
function withBreak(text: string, next: string, pending: string): string {
    const [endsBlank, startsBlank] = pending === "\n" ? [/[\r\n]$/u, /^[\r\n]/u] : [/\s$/u, /^\s/u];
    return pending && text && !endsBlank.test(text) && !startsBlank.test(next) ? text + pending : text;
}
/**
 * Types the finished text: a frame every max(intervalMs, SPEECH_FRAME_MS), each showing every character whose time
 * has come (elapsed / intervalMs), and nothing when no new character is due. intervalMs 0 shows the whole text in one
 * frame. `wait` / `now` are injectable for tests.
 */
export async function revealSpeech(raw: string, plan: SpeechPacingPlan, onFrame: (frame: SpeechFrame) => void,
    options: { signal?: AbortSignal; wait?: (ms: number) => Promise<void>; assertActive?: () => void; now?: () => number;
        /** v0.8.13.56: this many characters are already on the screen (kept after an erase); typing goes on from there. */
        startAt?: number } = {}): Promise<void> {
    const check = () => { options.signal?.throwIfAborted(); options.assertActive?.(); };
    const frames = speechFrames(raw);
    const startAt = Math.max(0, Math.trunc(options.startAt ?? 0));
    for (let skipped = 0; skipped < startAt; skipped++) if (frames.next().done) break;
    if (!(plan.intervalMs > 0)) {
        let last: SpeechFrame | undefined;
        for (const frame of frames) last = frame;
        check();
        if (last) onFrame(last);
        return;
    }
    const wait = options.wait ?? ((ms: number) => sleep(ms, undefined, { signal: options.signal }));
    const now = options.now ?? (() => performance.now());
    const frameMs = Math.max(plan.intervalMs, SPEECH_FRAME_MS);
    const started = now();
    let latest: SpeechFrame | undefined, available = startAt, shown = startAt, done = false;
    for (let tick = 1; !done; tick++) {
        check();
        await wait(Math.max(0, started + tick * frameMs - now()));
        check();
        // A timer that fires early never stalls the typing: at least the frame's own share is due.
        const elapsed = Math.max(now() - started, tick * frameMs);
        const due = startAt + Math.floor(elapsed / plan.intervalMs + 1e-9);
        while (available < due) {
            const next = frames.next();
            if (next.done) { done = true; break; }
            latest = next.value; available++;
        }
        if (latest && available > shown) { onFrame(latest); shown = available; }
    }
}

/** v0.8.13.56: how many leading characters two texts show alike (what need not be erased to type the other). */
export function sharedRevealedPrefix(shownRaw: string, shownCount: number, nextRaw: string): number {
    const next = [...speechFrames(nextRaw)];
    let index = 0;
    for (const frame of speechFrames(shownRaw)) {
        if (index >= shownCount || index >= next.length || next[index]!.text !== frame.text) break;
        index++;
    }
    return index;
}
/**
 * v0.8.13.56: takes typed characters back, as Backspace would: from `fromCount` shown characters of `raw` down to
 * `toCount`, a little faster than typing (two characters per typing interval). intervalMs 0: in one frame.
 */
export async function eraseSpeech(raw: string, fromCount: number, toCount: number, plan: SpeechPacingPlan,
    onFrame: (frame: SpeechFrame) => void, options: { signal?: AbortSignal; wait?: (ms: number) => Promise<void> } = {}): Promise<void> {
    const frames = [...speechFrames(raw)].slice(0, Math.max(0, fromCount));
    const empty: SpeechFrame = { html: "", text: "", revealed: 0 };
    const at = (count: number): SpeechFrame => count <= 0 ? empty : frames[Math.min(count, frames.length) - 1]!;
    let count = Math.min(fromCount, frames.length);
    const target = Math.max(0, Math.min(toCount, count));
    if (!(plan.intervalMs > 0)) { options.signal?.throwIfAborted(); onFrame(at(target)); return; }
    const wait = options.wait ?? ((ms: number) => sleep(ms, undefined, { signal: options.signal }));
    const perCharMs = plan.intervalMs / 2;
    const frameMs = Math.max(perCharMs, SPEECH_FRAME_MS);
    const step = Math.max(1, Math.round(frameMs / perCharMs));
    while (count > target) {
        options.signal?.throwIfAborted();
        await wait(frameMs);
        count = Math.max(target, count - step);
        onFrame(at(count));
    }
}
