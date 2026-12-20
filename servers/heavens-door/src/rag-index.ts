import { storedOneOf, storedShape } from "./stored-file.ts";

/**
 * v0.8.22.23 (R10, R13): the list of a Character's RAG documents (data/rag/index.json) as a shape for the one entry
 * (stored-file.ts), in one place for every program that reads it whole: Heaven's Door (rag-store.ts) and the Character
 * (the same file in both). What every writer writes is { version: 1, documents: [{ id, name, mode, file, addedAt }] }: each
 * field is looked at, and the ID and the file name must be safe to use in a path.
 */
export type RagMode = "always" | "search" | "keyword";
export type RagIndexEntry = { id: string; name: string; mode: RagMode; file: string; addedAt: string };
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/u;
const SAFE_FILE = /^[A-Za-z0-9_-]{1,64}\.(?:md|txt|pdf|json)$/u;
const STORED_RAG_INDEX = storedShape<{ version: 1; documents: RagIndexEntry[] }>({ version: storedOneOf(1), documents: [{ id: "string", name: "string", mode: storedOneOf("always", "search", "keyword"), file: "string", addedAt: "string" }] });

/** The documents of an index, as stored; the reason is thrown when it is not what a writer writes. */
export function storedRagDocuments(value: unknown): RagIndexEntry[] {
    const items = STORED_RAG_INDEX(value).documents;
    const bad = items.findIndex((item) => !SAFE_ID.test(item.id) || !SAFE_FILE.test(item.file));
    if (bad >= 0) throw new Error(`document ${bad + 1} has no valid id or file name`);
    return items;
}
