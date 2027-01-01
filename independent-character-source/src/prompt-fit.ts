/**
 * v0.8.15.156 (neither an error on exceeding the budget nor cutting what the LLM gets midway lets the conversation go on;
 * the order of the layers fixed): the memory layers of a prompt fitted into what is left of one input budget,
 * by whole records. A layer is text with one or more DATA blocks of records (prompt-trust.ts recordsBlock); records are
 * taken out one at a time, never cut in the middle, until the layer fits; a layer left without records is left out
 * whole (its heading with it). What is taken out is not forgotten: it stays in the Character's memory and is recalled
 * again when it is relevant. v0.8.22.83 (records are kept whole and fitted when given): the one exception is a record that
 * does not fit even alone; the others are fitted first, and its beginning is given in what is left, with a note that it
 * continues (withExcerpt).
 *
 * Which records go first: by default the last of the last block (the layers list their records best first). The
 * episodic blocks of Recent Episodic Memory list theirs oldest first, so the oldest go first there (T281: and a lorebook's block
 * lists its entries lowest order first, Character Card V3's insertion_order, so the lowest go first); and the blocks named
 * in `firstBlocks` give up all their records before the others (Recent Episodic Memory's research references).
 */
import { DATA_BLOCK_TAG, EXTERNAL_MATERIAL_TAG, promptRecordHeader } from "./prompt-trust.ts";
import { estimateInputTokens } from "./token-calibration.ts"; // T210: not through cognition-context.ts, so that model.ts can fit with it (no cycle)

/** The blocks that give up their records from the start (the others from the end). */
const FROM_START_KINDS = new Set(["completed-recent-episodes", "forming-recent-episodes-not-yet-summarized", "lorebook-entries"]);
const RECORD_START = "【";
/**
 * 0.9.28.4 (T232, the GPT audit of 0.9.21.4: A214-01): a Claim of research memory (unified-recall.ts formatSemanticCandidate) is given
 * whole, with its status, the Character's interpretation and its sources, or left out: never its beginning without its sources.
 */
export const WHOLE_ONLY_RECORD = `${promptRecordHeader(["SEMANTIC"])}\n`;

type Block = { kind: string; open: string; records: string[]; close: string };
type Piece = string | Block;

function parse(text: string): Piece[] {
    const pieces: Piece[] = [];
    const pattern = new RegExp(`<${DATA_BLOCK_TAG} ([^>]*)>\\n\\n([\\s\\S]*?)\\n\\n</${DATA_BLOCK_TAG}>`, "gu");
    let at = 0;
    for (const match of text.matchAll(pattern)) {
        pieces.push(text.slice(at, match.index));
        const kind = /kind="([^"]*)"/u.exec(match[1]!)?.[1] ?? "";
        const records = match[2]!.split(new RegExp(`\\n\\n(?=${RECORD_START})`, "u")).filter((record) => record.length > 0);
        pieces.push({ kind, open: `<${DATA_BLOCK_TAG} ${match[1]}>\n\n`, records, close: `\n\n</${DATA_BLOCK_TAG}>` });
        at = match.index! + match[0].length;
    }
    pieces.push(text.slice(at));
    return pieces;
}

/** The records of a text's DATA blocks as they are in it, in order (what was left out of a fit, below; T290: what AI Model Activity's 2030s draws one by one, prompt-sources.ts). */
export function recordsIn(text: string | null | undefined): string[] {
    return text ? parse(text).flatMap((piece) => (typeof piece === "string" ? [] : piece.records)) : [];
}

function render(pieces: readonly Piece[]): string {
    return pieces.map((piece) => (typeof piece === "string" ? piece : piece.records.length ? `${piece.open}${piece.records.join("\n\n")}${piece.close}` : "")).join("")
        .replace(/\n{3,}/gu, "\n\n").trim();
}

export type FittedLayer = { text: string | null; tokens: number; dropped: number };

/** The estimate of a text before rounding (estimateInputTokens is this rounded up), so that parts can be summed. */
function rawCost(text: string): number {
    let ascii = 0, other = 0;
    for (const c of text) { if (c.codePointAt(0)! < 128) ascii++; else other++; }
    return ascii / 3 + other * 1.5;
}

/**
 * A layer within `maxTokens` (estimated), by whole records; null when nothing of it fits (or it had nothing).
 * v0.8.15.158 (E156-02 of the efficiency review of v0.8.15.156): nothing fits in no room, so a layer with none is left out at
 * once (until 157 its records were taken out one by one, the text rebuilt and estimated each time). And while records are
 * taken out, what they weighed is subtracted from the estimate; the text is rebuilt and estimated only once the layer is
 * near the room left (the rebuilt text is what decides).
 */
export function fitRecordText(text: string | null | undefined, maxTokens: number, firstBlocks: ReadonlySet<string> = new Set()): FittedLayer {
    if (!text || !text.trim()) return { text: null, tokens: 0, dropped: 0 };
    const full = estimateInputTokens(text);
    if (full <= maxTokens) return { text, tokens: full, dropped: 0 };
    const pieces = parse(text);
    const blocks = pieces.filter((piece): piece is Block => typeof piece !== "string");
    const total = blocks.reduce((sum, block) => sum + block.records.length, 0);
    if (!total) return { text: null, tokens: 0, dropped: 0 }; // no records to take out: a layer too large is left out whole
    if (maxTokens <= 0) return { text: null, tokens: 0, dropped: total };
    // The order the blocks give up their records in: the named ones first, then from the last block to the first.
    const order = [...blocks.filter((block) => firstBlocks.has(block.kind)).reverse(), ...blocks.filter((block) => !firstBlocks.has(block.kind)).reverse()];
    const giant = takeOutGiants(pieces, order, maxTokens);
    if (!giant) return fitByRecords(pieces, order, total, maxTokens);
    // v0.8.22.83: the others fitted first (none is pushed out by a record too large for the room), then its beginning in what is left.
    const rest = total - giant.removed;
    const others = !rest || estimateInputTokens(render(pieces)) <= maxTokens ? { dropped: 0 } : fitByRecords(pieces, order, rest, maxTokens, false);
    return withExcerpt(pieces, giant, maxTokens, giant.removed - 1 + others.dropped);
}

/** A record too large for the room even alone, taken out of its block to be given as its beginning; how many such were taken out. */
type Giant = { block: Block; record: string; before: string[]; removed: number };

/**
 * v0.8.22.83: the records that do not fit the room even alone (the layer with only that record, its headings and its block)
 * taken out of their blocks; the one that would be given up last (the best) is returned with its block's records as they were.
 * The others of them are left out.
 */
function takeOutGiants(pieces: Piece[], order: readonly Block[], maxTokens: number): Giant | null {
    let best: Giant | null = null;
    let removed = 0;
    for (const block of order) {
        const giants = block.records.filter((record) => aloneTokens(pieces, order, block, record) > maxTokens);
        if (!giants.length) continue;
        const before = [...block.records];
        block.records = block.records.filter((record) => !giants.includes(record));
        removed += giants.length;
        // The block gives up its records from the end (oldest first: from the start), so the one kept longest is at the other end.
        best = { block, before, removed: 0, record: FROM_START_KINDS.has(block.kind) ? giants.at(-1)! : giants[0]! };
    }
    return best ? { ...best, removed } : null;
}

/** The estimate of the layer with only `record` in `block` (every record put back as it was). */
function aloneTokens(pieces: Piece[], blocks: readonly Block[], block: Block, record: string): number {
    const records = blocks.map((one) => one.records);
    for (const one of blocks) one.records = one === block ? [record] : [];
    const tokens = estimateInputTokens(render(pieces));
    blocks.forEach((one, index) => { one.records = records[index]!; });
    return tokens;
}

/**
 * v0.8.22.83 (R24: fitRecordText, 14, by its parts): the records taken out, one at a time, until the layer fits; the last one,
 * when it does not fit even alone, given as its beginning (`excerptLast`; not when another record is to have the room left).
 */
function fitByRecords(pieces: Piece[], order: readonly Block[], total: number, maxTokens: number, excerptLast = true): FittedLayer {
    let dropped = 0;
    let left = total;
    // An estimate from above of the layer as it is now (whitespace that collapses when a block goes makes it a little less).
    let estimate = rawCost(render(pieces));
    let emptied = 0;
    for (const block of order) {
        while (block.records.length) {
            const record = FROM_START_KINDS.has(block.kind) ? block.records.shift()! : block.records.pop()!;
            if (left === 1 && excerptLast) return withExcerpt(pieces, { block, record, before: [record], removed: 1 }, maxTokens, dropped);
            dropped++;
            left--;
            if (!left) return { text: null, tokens: 0, dropped };
            estimate -= rawCost(record) + rawCost("\n\n");
            if (!block.records.length) { estimate -= rawCost(block.open) + rawCost(block.close); emptied++; }
            if (estimate > maxTokens + 4 + 2 * emptied) continue;
            const fitted = render(pieces);
            const tokens = estimateInputTokens(fitted);
            if (tokens <= maxTokens) return { text: fitted, tokens, dropped };
        }
    }
    return { text: null, tokens: 0, dropped };
}

/**
 * v0.8.22.83 (kept whole, fitted when given): what follows the beginning of a record that does not fit even alone. The record
 * stays whole where it is kept (a memory, a document); only this prompt shows its beginning. A fact for every layer.
 */
export const EXCERPT_NOTE = "[This record continues; the rest of it does not fit in this prompt.]";

/**
 * v0.8.22.83: the layer with `giant.record` put back in its place among the records its block still has: whole when it fits
 * after all (the estimates above are from above), else the beginning of its text that fits and EXCERPT_NOTE (never for a
 * research-knowledge record, WHOLE_ONLY_RECORD: it is whole or out), else left out
 * (`dropped`: the records already out besides it). Null when the layer then has no records.
 */
function withExcerpt(pieces: Piece[], giant: Giant, maxTokens: number, dropped: number): FittedLayer {
    const { block, record } = giant;
    const kept = [...block.records];
    const placed = (text: string | null): string[] => inPlace(giant.before, kept, record, text);
    const tokensWith = (text: string | null): { text: string | null; tokens: number } => {
        block.records = placed(text);
        const rendered = pieces.some((piece) => typeof piece !== "string" && piece.records.length) ? render(pieces) : null;
        return { text: rendered, tokens: rendered === null ? 0 : estimateInputTokens(rendered) };
    };
    const whole = tokensWith(record);
    if (whole.tokens <= maxTokens) return { ...whole, dropped };
    const excerpt = record.startsWith(WHOLE_ONLY_RECORD) ? null : excerptOf(record, maxTokens, (text) => tokensWith(text).tokens);
    const result = tokensWith(excerpt);
    return { ...result, dropped: excerpt === null ? dropped + 1 : dropped };
}

/** The records of a block in their first order: those still kept, and `record` as `text` (null: left out). */
function inPlace(before: readonly string[], kept: readonly string[], record: string, text: string | null): string[] {
    const still = new Map<string, number>();
    for (const one of kept) still.set(one, (still.get(one) ?? 0) + 1);
    const result: string[] = [];
    for (const one of before) {
        if (one === record) { if (text !== null) result.push(text); continue; }
        const count = still.get(one) ?? 0;
        if (count) { result.push(one); still.set(one, count - 1); }
    }
    return result;
}

/** The beginning of a record's text that fits, with EXCERPT_NOTE (null: not even its header and the note fit). */
function excerptOf(record: string, maxTokens: number, tokensWith: (text: string) => number): string | null {
    const at = record.indexOf("\n");
    const header = at < 0 ? record : record.slice(0, at);
    return beginningThatFits(at < 0 ? "" : record.slice(at + 1), (body) => `${header}\n${body}`, (text) => tokensWith(text) <= maxTokens);
}

/**
 * v0.8.22.86 (R13: the one way of giving a beginning): `make` of the longest beginning of `text` (all of it does not fit) and
 * EXCERPT_NOTE for which `fits` holds; null when not even the note alone does.
 */
function beginningThatFits(text: string, make: (beginning: string) => string, fits: (made: string) => boolean): string | null {
    const chars = Array.from(text);
    const cut = (count: number): string => make(`${chars.slice(0, count).join("")}${count ? "\n" : ""}${EXCERPT_NOTE}`);
    const count = mostThatFits(0, chars.length - 1, (at) => fits(cut(at))); // all of them do not fit
    return count === null ? null : cut(count);
}

/** v0.8.22.86 (R13: the one search of a beginning): the largest count in low..high for which `fitsAt` holds (it holds up to some count, then not); null when not even `low` does. */
function mostThatFits(low: number, high: number, fitsAt: (count: number) => boolean): number | null {
    if (!fitsAt(low)) return null;
    while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (fitsAt(mid)) low = mid; else high = mid - 1;
    }
    return low;
}

/**
 * v0.8.22.86 (T69): a text as given when only its first `chars` characters can be: they and EXCERPT_NOTE, or whole when that is no
 * longer (v0.8.22.88: so that a text given is never longer for fewer characters, and the most that fit is found: mostThatFits).
 */
export function beginningOf(text: string, chars: number): string {
    const all = Array.from(text);
    return all.length <= chars + 1 + EXCERPT_NOTE.length ? text : `${all.slice(0, chars).join("")}\n${EXCERPT_NOTE}`;
}

/**
 * v0.8.22.101 (T86: an attachment has no limit on its size; kept whole, fitted when given): `text` with the material of each of its
 * EXTERNAL_MATERIAL blocks (prompt-trust.ts externalMaterial) as beginningOf gives it at `chars` characters. The material inside a
 * block cannot write the block's end (promptText), so the blocks are found by their tags.
 */
const EXTERNAL_MATERIAL_BLOCK = new RegExp(`(<${EXTERNAL_MATERIAL_TAG} [^>]*>\\n)([\\s\\S]*?)(\\n</${EXTERNAL_MATERIAL_TAG}>)`, "gu");
export function externalMaterialBeginnings(text: string, chars: number): string {
    return text.replace(EXTERNAL_MATERIAL_BLOCK, (_whole, open: string, material: string, close: string) => `${open}${beginningOf(material, chars)}${close}`);
}

/** v0.8.22.86 (T69, R13: the one margin): what a model's input `budget` leaves for a prompt's `parts` (each estimated as it is sent). */
const PROMPT_MARGIN_TOKENS = 64;
export function promptRoom(budget: number, ...parts: string[]): number {
    return budget - parts.reduce((sum, part) => sum + estimateInputTokens(part), 0) - PROMPT_MARGIN_TOKENS;
}

/**
 * v0.8.22.88 (T71: kept whole, fitted when given; R13): a prompt `make` builds with each of its own texts at most `chars` characters
 * (beginningOf): whole when that fits, else with the most characters each that fit (the longer cut, the shorter whole). Null: not
 * even one character each fits.
 */
export function fittedByLength(make: (chars: number) => string, fits: (made: string) => boolean): string | null {
    const whole = make(Number.POSITIVE_INFINITY);
    if (fits(whole)) return whole;
    const chars = mostThatFits(1, whole.length, (at) => fits(make(at)));
    return chars === null ? null : make(chars);
}

/** What one call is to be given: its model's input budget (null: it names none), its system prompt, its input made of the items taken, and how many it takes at most. */
export type CallOfItems<T> = {
    budget: number | null;
    system: string;
    input: (taken: readonly T[]) => string;
    most: number;
    /** The item with each of its texts as beginningOf (chars) gives it. */
    beginning: (item: T, chars: number) => T;
};

/**
 * v0.8.22.86 (T69: kept whole, fitted when given; R13 and R15: the one way a call of the night is filled): the items one call is
 * given, whole: as many from the first as fit its model's input budget, the input measured as it is sent (at most `most`); a first
 * item that does not fit alone is given by itself with each of its texts cut to the most characters that fit (beginningOf: the
 * longer texts are cut, the shorter stay whole). Null: not even a character of each text of the first fits; it is not given empty.
 */
export function itemsForCall<T>(items: readonly T[], call: CallOfItems<T>): T[] | null {
    const first = items.slice(0, call.most);
    if (call.budget === null) return first;
    const fits = (taken: readonly T[]): boolean => promptRoom(call.budget!, call.system, call.input(taken)) >= 0;
    const whole = wholeItemsThatFit(first, fits);
    if (whole.length || !first.length) return whole;
    const longest = call.input(first.slice(0, 1)).length; // no text of the item is longer than its input
    const chars = mostThatFits(1, longest, (at) => fits([call.beginning(first[0]!, at)]));
    return chars === null ? null : [call.beginning(first[0]!, chars)];
}

/**
 * 0.9.18.1 (T217, R13 and R15: the review of 0.9.18): the one count of whole items that fit: as many of `items`, from the first, as
 * `fits` holds for, taken together; none cut. itemsForCall counts with it, and so do the Claims its research just added (kept whole,
 * never cut: speech-intent.ts, speech-intent-account.ts).
 */
export function wholeItemsThatFit<T>(items: readonly T[], fits: (taken: readonly T[]) => boolean): T[] {
    let count = 0;
    while (count < items.length && fits(items.slice(0, count + 1))) count++;
    return items.slice(0, count);
}

/** The text of a record (what follows its header line). */
function recordBody(record: string): string {
    const at = record.indexOf("\n");
    return at < 0 ? "" : record.slice(at + 1);
}

/** v0.8.19.83 (S68-04): the text of a Recent Episodic record whose summary Active Context gives word for word. */
export const ACTIVE_CONTEXT_POINTER = "(This summary is given in Active Context, with its attention.)";

/** T349: a text that `given` (what the prompt gives before it) holds whole is named by its beginning, not given a second time. */
export function namedWhenGiven(text: string, given: string): string {
    const beginning = Array.from(text).slice(0, 60).join("");
    return text.length > 120 && given.includes(text) ? `${beginning}… (given whole above)` : text;
}

/**
 * v0.8.19.83 (S68-04 of the speech prompt review of 0.8.19.68): the records of `text` whose text is word for word that of a record
 * in `shown` (another layer, as it is given) keep their header (where they stand in time) and give `pointer` for their text, so
 * the same text is not given twice. Only exact copies: a summary and its original conversation, or a memory told in other words,
 * stay as they are (the one is the evidence of the other).
 */
export function pointToRecordsShownElsewhere(text: string | null, shown: string | null | undefined, pointer: string): { text: string | null; pointed: number } {
    if (!text || !shown) return { text, pointed: 0 };
    const shownBodies = new Set(parse(shown).flatMap((piece) => (typeof piece === "string" ? [] : piece.records.map(recordBody))).filter((body) => body.trim()));
    if (!shownBodies.size) return { text, pointed: 0 };
    const pieces = parse(text);
    let pointed = 0;
    for (const piece of pieces) {
        if (typeof piece === "string") continue;
        piece.records = piece.records.map((record) => {
            if (!shownBodies.has(recordBody(record))) return record;
            pointed++;
            return `${record.slice(0, record.indexOf("\n"))}\n${pointer}`;
        });
    }
    return pointed ? { text: render(pieces), pointed } : { text, pointed: 0 };
}

/**
 * v0.8.19.106 (S104-01, S104-02 of the speech prompt review of 0.8.19.104): of the records of `before` (`ids[i]` is what the i-th
 * record is: a message's ID), those still in `after` (the same layer as fitted; records are taken out whole, never changed).
 */
export function keptRecordIds(before: string | null | undefined, ids: readonly string[], after: string | null | undefined): Set<string> {
    const left = new Map<string, number>();
    for (const record of recordsIn(after)) left.set(record, (left.get(record) ?? 0) + 1);
    const kept = new Set<string>();
    recordsIn(before).forEach((record, index) => {
        const count = left.get(record) ?? 0;
        if (count < 1 || !ids[index]) return;
        kept.add(ids[index]!);
        left.set(record, count - 1);
    });
    return kept;
}
/** Recent Episodic Memory and its research references (one text from the cognition lanes) as the two layers they are. */
export function splitResearchReferences(text: string | null | undefined): { episodes: string | null; research: string | null } {
    if (!text) return { episodes: null, research: null };
    const at = text.indexOf("# Active Context: attention-linked research references\n");
    if (at < 0) return { episodes: text, research: null };
    const episodes = text.slice(0, at).trim();
    return { episodes: episodes || null, research: text.slice(at).trim() || null };
}
