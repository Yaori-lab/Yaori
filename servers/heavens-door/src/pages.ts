/**
 * 0.9.55.6 (R13): the one way Heaven's Door's lists are shown a page at a time: PAGE_SIZE items, page 0 the newest, a page asked
 * past the last is the last, one asked that is no number (or below 0) is the first. The complete memory's 1:1 chat, the long-term
 * memories, the semantic knowledge, and a view's grounds and expectations are paged here (they each had their own copy of the size
 * and of this reckoning). Acquired identities are not paged: that list gives them all at once.
 */
export const PAGE_SIZE = 50;
export type Page<T> = { total: number; page: number; pages: number; items: T[] };

/** Which page of `total` items is shown (`asked` as the request gave it) and how many pages there are. */
export function pageAt(total: number, asked: unknown): { page: number; pages: number } {
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    return { page: Math.min(Math.max(0, Math.floor(Number(asked)) || 0), pages - 1), pages };
}

/** The page asked for of `all` (the newest first). */
export function pageOf<T>(all: readonly T[], asked: unknown): Page<T> {
    const { page, pages } = pageAt(all.length, asked);
    return { total: all.length, page, pages, items: all.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE) };
}
