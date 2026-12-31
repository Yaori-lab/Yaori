/**
 * T342 (a fault: Claude kept each whole request once and never read one back, so every call paid the price of keeping and none
 * the price of reading): where a prompt stops being the same as the prompt of the call before it.
 *
 * An AI service that keeps what it has read (Claude's prompt cache) keeps a prompt up to a mark of the request and reads it back
 * only when a later request has the very same text up to a place where it ends a part. A Character's prompt begins with what
 * stays (its card, the conversation so far) and ends with what each call changes (what it recalled, the newest message), so a
 * mark at the request's end keeps a text no later request begins with.
 *
 * This remembers, per kind of request (`key`: the model and what the request asks beside its prompt), the prompts last sent, and
 * cuts a new prompt into parts at the places where earlier prompts stopped being the same as their successors (`marks`), the last
 * of them where this prompt stops being the same as the one before it. The parts put together are the prompt, character for
 * character: nothing of its content or order changes. A prompt that begins like none remembered is one part with no mark: the
 * service keeps nothing of it, and nothing is paid for keeping it.
 */

/** A part of a prompt; `kept`: the service is asked to keep the prompt up to this part's end. */
export type PromptPart = { text: string; kept: boolean };

/**
 * A beginning shorter than this is not treated as shared (two prompts that only start with the same words are of different
 * kinds). Claude keeps no beginning under 512 tokens.
 */
export const SHARED_BEGINNING_MIN_CHARS = 512;
/**
 * The prompts remembered per kind of request: the calls one Character's model takes turns in for one reply (its speech and the
 * judgments beside it, four as measured), twice, so that each finds the one of its own task before it.
 */
const PROMPTS_KEPT = 8;

type Remembered = { text: string; marks: number[] };

/** How many characters two texts begin the same with. */
function sharedLength(a: string, b: string): number {
    const limit = Math.min(a.length, b.length);
    let index = 0;
    while (index < limit && a.charCodeAt(index) === b.charCodeAt(index)) index++;
    return index;
}

/**
 * The end of the shared beginning as a place that stays the same from call to call: the start of the line the texts part in
 * (two lines that differ may begin with the same characters by chance, a date for one, and that count changes with each call).
 * A text that is the whole beginning of the other ends where it ends.
 */
function sharedPlace(text: string, shared: number, other: string): number {
    if (shared === text.length || shared === other.length) return shared;
    return text.lastIndexOf("\n", shared - 1) + 1;
}

/** Whether a text is only spaces and line ends: the Messages API refuses such a block ("must contain non-whitespace text"). */
const blank = (text: string): boolean => text.trim() === "";

/** A remembered prompt beside a new one: how many characters the two begin the same with. */
type Beside = { prompt: Remembered; shared: number };

/**
 * The marks of `text`: those of the remembered prompt that the service was asked to keep the most of (a mark of a request is
 * read back where a later one has a part end), then `place`. No part is only spaces and line ends: a place that would end such
 * a part is left out, and such a rest of the text goes with the part before it. No mark is dropped for their number: the parts of
 * a beginning stay cut as the request before cut them, and the last place kept is one part back (Claude looks back 20).
 */
function marksUpTo(besides: readonly Beside[], text: string, place: number): number[] {
    let marks: number[] = [];
    for (const { prompt, shared } of besides) {
        const held = prompt.marks.filter((mark) => mark <= shared && mark <= place);
        if ((held.at(-1) ?? 0) >= (marks.at(-1) ?? 0)) marks = held;
    }
    if (!blank(text.slice(marks.at(-1) ?? 0, place))) marks.push(place);
    if (marks.length && blank(text.slice(marks.at(-1)))) marks[marks.length - 1] = text.length;
    return marks;
}

export class SharedBeginnings {
    private readonly prompts = new Map<string, Remembered[]>();

    /** The parts of `text` for a request of the kind `key`, and `text` remembered for the next one. */
    parts(key: string, text: string): PromptPart[] {
        const remembered = this.prompts.get(key) ?? [];
        this.prompts.set(key, remembered);
        const marks = this.marksOf(remembered, text);
        while (remembered.length > PROMPTS_KEPT) remembered.shift();
        return partsAt(text, marks);
    }

    /** The marks of `text` among the prompts remembered, which then remember it. */
    private marksOf(remembered: Remembered[], text: string): number[] {
        const besides = remembered.map((prompt) => ({ prompt, shared: sharedLength(prompt.text, text) }));
        let nearest: Remembered | undefined, place = 0;
        for (const { prompt, shared } of besides) {
            const at = sharedPlace(text, shared, prompt.text);
            if (at >= place) { nearest = prompt; place = at; }
        }
        const marks = place < SHARED_BEGINNING_MIN_CHARS ? [] : marksUpTo(besides, text, place);
        if (nearest && takesPlaceOf(nearest, text, place)) remembered.splice(remembered.indexOf(nearest), 1);
        remembered.push({ text, marks });
        return marks;
    }
}

/**
 * Whether `text` takes the place of the remembered prompt it is nearest to: the same prompt again, or one that goes on past its last
 * mark (the same conversation, a reply later). One that shares no more than that (the same card, another task) is remembered
 * beside it; so is one near a prompt with no mark yet, of which nothing tells whether they share a conversation or only a card.
 */
function takesPlaceOf(nearest: Remembered, text: string, place: number): boolean {
    const lastMark = nearest.marks.at(-1);
    return nearest.text === text || (lastMark !== undefined && place > lastMark);
}

/** `text` cut at `marks` (ascending, within the text); the part that ends at the last mark is the one kept. */
function partsAt(text: string, marks: readonly number[]): PromptPart[] {
    const parts: PromptPart[] = [];
    let from = 0;
    for (const mark of marks) {
        parts.push({ text: text.slice(from, mark), kept: false });
        from = mark;
    }
    if (parts.length) parts.at(-1)!.kept = true;
    if (from < text.length) parts.push({ text: text.slice(from), kept: false });
    return parts;
}
