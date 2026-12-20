/**
 * T169 (the memory settling: Heaven's Door's [Settle memories] beside Long-term Memory's [View]): the vectors the night makes
 * after its consolidation, made now for every memory still without one, the earlier ones too: the long-term memories, the
 * episodes (earlier-episodes.ts) and the pictures the Character remembers (picture-vectors.ts), each of every Embedding model in
 * use. What is made is the same as at night (the same indexers and the same requests); only when differs. Nothing is pruned or
 * marked done: a vector that cannot be made is said in the log and stays missing, to be made the next time (R27).
 *
 * The count is taken first (one per memory, episode or picture and model) and the progress told after each stored batch or
 * picture. One kind that fails does not stop the others; its error is in the answer and in the log.
 */
export type SettleProgress = { done: number; total: number };
export type SettleResult = SettleProgress & { failures: string[] };
/** One kind of vectors to make: what is missing, and the making (told of each count stored; `shouldStop` asked between requests). */
export type SettleKind = {
    name: string;
    missing(): number;
    make(onStored: (count: number) => void, shouldStop: () => boolean): Promise<void>;
};

function messageOf(error: unknown): string { return error instanceof Error ? error.message : String(error); }

/** The missing vectors of each kind counted (a kind whose count cannot be taken is a failure, and is not made). */
function countKinds(kinds: readonly SettleKind[], failures: string[]): { kind: SettleKind; missing: number }[] {
    return kinds.flatMap((kind) => {
        try { return [{ kind, missing: kind.missing() }]; }
        catch (error) {
            failures.push(`${kind.name}: ${messageOf(error)}`);
            console.error(`[MemorySettle] the ${kind.name} without a vector could not be counted, so none is made: ${messageOf(error)}`);
            return [];
        }
    });
}

/** Every kind's missing vectors made, in order; `report` is told the progress (first with 0 done). Nothing is thrown. */
export async function settleMemories(kinds: readonly SettleKind[], report: (progress: SettleProgress) => void, shouldStop: () => boolean = () => false): Promise<SettleResult> {
    const failures: string[] = [];
    const counted = countKinds(kinds, failures);
    const total = counted.reduce((sum, one) => sum + one.missing, 0);
    let done = 0;
    report({ done, total });
    for (const { kind, missing } of counted) {
        if (!missing) continue;
        if (shouldStop()) break;
        try {
            // a count may run past the one taken first (a memory added meanwhile): the progress never goes past the total
            await kind.make((count) => { done = Math.min(total, done + count); report({ done, total }); }, shouldStop);
        } catch (error) {
            failures.push(`${kind.name}: ${messageOf(error)}`);
            console.error(`[MemorySettle] the ${kind.name}' vectors were not all made (made the next time): ${messageOf(error)}`);
        }
    }
    console.log(`[MemorySettle] vectors made: ${done} of ${total}${failures.length ? ` / failed: ${failures.join(" | ")}` : ""}`);
    return { done, total, failures };
}
