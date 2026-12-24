/**
 * The 0.9.56.2 audit's A562-01: whose a kept Active Context is (the row of the interests now, active_context_latest, and each set
 * of interests put away for a view, interest_view_sets: the same database). The same file in the Character (it reads them when its
 * interests are loaded: active-context-persistence.ts) and in Heaven's Door (a fork makes them the fork's when it is made: fork.ts),
 * so that both decide whose a row is in one way (integration-tests: shared-files-v0.8.16.1).
 * - a Character takes up only a row that is its own; a row of any other Character is an owner mismatch (an error: never taken up,
 *   never written over);
 * - a fork makes every row of its source's database its own when it is made (forkActiveContexts): each must be its source's own,
 *   whether its source ever loaded its interests or not (a Character started, or whose interests are on, or neither, holds them as
 *   its own: it made them, or was made a fork with them its own). Only whose it is changes (its ID and its research snapshot's
 *   owner); its activation, clocks, items, identities, view and identity key stay.
 */
import type { DatabaseSync } from "node:sqlite";
import { hasTable } from "./interest-topic-names.ts";
import { StoredDataError, storedJsonOf } from "./stored-file.ts";

/** The row of a Character's interests now (one row) and its sets put away (a row each, by view): their tables' names, written here once. */
export const ACTIVE_CONTEXT_TABLE = "active_context_latest";
export const VIEW_SETS = "interest_view_sets";

/** The parts of a kept Active Context that say whose it is. */
type OwnedRow = { characterId: string; result: { researchSnapshot: { characterId: string } } };
/** A kept row as read through the entry: its key (singleton or view_id) and the parts that say whose it is. */
export type KeptRow = { key: string | number; row: OwnedRow };
/** A row of `owner` read as `id`'s: one of any other Character is an owner mismatch (an error). */
export function ownRow(owner: string, id: string): void {
    if (owner !== id) throw new Error("Persisted Active Context owner mismatch.");
}

/** A kept Active Context as `id`'s: its ID and its research snapshot's owner (a copy; nothing else changes). */
export function rowOwnedBy<T extends OwnedRow>(row: T, id: string): T {
    const owned = structuredClone(row);
    owned.characterId = id;
    owned.result.researchSnapshot.characterId = id;
    return owned;
}

/** For the entry: the parts of a kept Active Context that say whose it is (the rest is read by the Character when it takes it up). */
function ownedRow(value: unknown): OwnedRow {
    const row = value as { characterId?: unknown; result?: { researchSnapshot?: { characterId?: unknown } } } | null;
    const owner = row?.characterId, snapshotOwner = row?.result?.researchSnapshot?.characterId;
    if (typeof owner !== "string" || typeof snapshotOwner !== "string") throw new Error("not an Active Context as it is kept");
    if (snapshotOwner !== owner) throw new Error("its research snapshot is of another Character");
    return value as OwnedRow;
}

/**
 * Each kept row of `table` (its key, of the type `keyType`, and its payload, read through the entry): a row that cannot be read is the
 * error of stored data that names the table and the row (R10).
 */
function keptRows(db: DatabaseSync, file: string, table: string, key: string, keyType: "number" | "string"): KeptRow[] {
    if (!hasTable(db, table)) return [];
    const rows = db.prepare(`SELECT ${key} AS key, payload FROM ${table} ORDER BY ${key}`).all() as Array<{ key: string | number; payload: unknown }>;
    return rows.map(({ key: value, payload }) => {
        const where = `${file} (${table} ${String(value)})`;
        if (typeof value !== keyType) throw new StoredDataError(where, `the ${key} is not a ${keyType}`);
        if (typeof payload !== "string") throw new StoredDataError(where, "the payload is not a text");
        return { key: value, row: storedJsonOf(payload, where, ownedRow) };
    });
}

/** Every kept Active Context of a database (read through the entry, R10): the row of the interests now (none or one) and the sets put away. */
export function keptActiveContexts(db: DatabaseSync, file: string): { latest: KeptRow[]; sets: KeptRow[] } {
    return { latest: keptRows(db, file, ACTIVE_CONTEXT_TABLE, "singleton", "number"), sets: keptRows(db, file, VIEW_SETS, "view_id", "string") };
}

/**
 * A562-01: the fork `forkId` of `sourceId` makes every kept Active Context of the database it copied its own, when it is made: the
 * row of the interests now and every set put away (also with no row now), in one transaction. Each must be the source's own; one of
 * any other Character (also of the one the source was forked from), or one that cannot be read, stops the fork, and nothing is written.
 */
export function forkActiveContexts(db: DatabaseSync, file: string, sourceId: string, forkId: string): void {
    const { latest, sets } = keptActiveContexts(db, file);
    for (const { row } of [...latest, ...sets]) ownRow(row.characterId, sourceId);
    db.exec("BEGIN IMMEDIATE");
    try {
        writeOwned(db, ACTIVE_CONTEXT_TABLE, "singleton", latest, forkId);
        writeOwned(db, VIEW_SETS, "view_id", sets, forkId);
        db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
}

/** The rows of `table` (by `key`) written again as `id`'s. */
function writeOwned(db: DatabaseSync, table: string, key: string, rows: readonly KeptRow[], id: string): void {
    if (!rows.length) return;
    const put = db.prepare(`UPDATE ${table} SET payload=? WHERE ${key}=?`);
    for (const { key: at, row } of rows) put.run(JSON.stringify(rowOwnedBy(row, id)), at);
}
