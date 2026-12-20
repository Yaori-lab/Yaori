export function parseJsonWithSource<T>(text: string, source: string): T {
    try {
        return JSON.parse(text) as T;
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`[JSON parse error] ${source}: ${message}`);
    }
}
// v0.8.15.19 (B5): JSONL is one JSON value per line. The reader of two records joined on one line (`}{`, left by an old
// append bug) was removed: such a line is a JSON parse error like any other (old data is fixed by a tool).
