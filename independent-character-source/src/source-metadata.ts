import { storedColumn } from "./stored-column.ts";
import { storedObject } from "./stored-file.ts";

/**
 * v0.8.22.34 (R10, R13): what a Source's metadata holds (knowledge_sources.metadata_json): an object, or nothing (the column
 * is NULL). The one reader of that column's JSON: the page kind, the reference trace, the work's identity, the stored text
 * handed on for more reading and the recall's heading all read it here. Metadata that is not JSON or not an object is an
 * error of stored data naming the column and the Source (each reader had a parse of its own, and such metadata was "none"
 * to it, without a word).
 */
export function sourceMetadata(source: { id?: string; metadataJson?: string | null }): Record<string, unknown> | null {
    return readOnce(source, () => storedColumn(source.metadataJson, `knowledge_sources.metadata_json${source.id ? ` of ${source.id}` : ""}`, storedObject));
}
/** What `parse` gives for this record, asked once for the record. */
function readOnce(record: object, parse: () => Record<string, unknown> | null): Record<string, unknown> | null {
    if (read.has(record)) return read.get(record)!;
    const metadata = parse();
    read.set(record, metadata);
    return metadata;
}
/**
 * v0.8.22.38 (R16): what was read of a record's metadata, kept with that record, so that the readers of one record read it
 * once (the row was parsed where it became a record, and each reader parsed it again: two or three times for one look at
 * a Source's page kind). A record is not changed after it is made; whoever makes a changed copy of the metadata copies it
 * first (the kept object is shared by the record's readers).
 */
const read = new WeakMap<object, Record<string, unknown> | null>();
/** A record made from another with more parts (the same metadata): its readers use what was read of the first. */
export function withMetadataOf<T extends { metadataJson?: string | null }>(copy: T, from: { metadataJson?: string | null }): T {
    if (read.has(from) && copy.metadataJson === from.metadataJson) read.set(copy, read.get(from)!);
    return copy;
}
