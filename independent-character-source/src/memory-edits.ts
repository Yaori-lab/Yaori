import { existsSync, renameSync } from "node:fs";
import path from "node:path";
import { SemanticKnowledgeDatabase, semanticKnowledgeDbPath } from "./semantic-knowledge-db.ts";
import type { PerCharacterLongTermMemoryWriteStore } from "./long-term-memory-per-character-db.ts";
import { writeFileDurableSync } from "./durable-file.ts";
import { storedJson } from "./stored-file.ts";
import { storedMemoryEdits, type IdentityEdit, type KnowledgeEdit, type MemoryEditsFile } from "./memory-edits-file.ts";
export type { IdentityEdit, KnowledgeEdit, MemoryEditsFile } from "./memory-edits-file.ts";

/**
 * v0.8.13.8: the USER's direct edits of the Character's Semantic Knowledge (Semantic knowledge) and Acquired Identity (Acquired Identity),
 * made in Heaven's Door while the Character is a book. Heaven's Door only shows them and records the requested change in
 * data/memory-edits.json; the Character applies each one itself with its own memory code the next time it starts
 * (before it reads its memories) and removes it from the file. A change that fails stays for the next start.
 *
 * - knowledge: "edit" rewrites the claim's text (a new revision of the claim, its sources kept; embeddings and
 *   interpretations are renewed by the Character as for any revision); "delete" retracts the claim.
 * - identity: "edit" changes the statement and/or confidence / centrality; "delete" retires it.
 * v0.8.13.10: "add" adds a claim the USER taught (its source "USER (Heaven's Door)", status unverified) or a new acquired
 * identity (its history says the USER added it). Its id is a placeholder ("new-...") until the Character adds it.
 * The Character is not told; from then on it simply knows / sees itself so.
 */
export const USER_SOURCE_TITLE = "USER (Heaven's Door)";
export const USER_ADD_REASON = "USER add (Heaven's Door)";
const USER_EDIT_REASON = "USER edit (Heaven's Door)";

export const memoryEditsPath = (): string => path.resolve("data/memory-edits.json");

/**
 * The edits that wait. v0.8.22.25 (R10): through the one entry, with the file's one shape (memory-edits-file.ts, the same
 * file as Heaven's Door's, which writes it): none only when there is no file. A file that is there and cannot be read, or
 * is not what Heaven's Door writes, is an error that names it (the start fails), and it is not written over. It was a
 * warning and "no edits", an edit of another shape was left out without a word, and the next save wrote over the file.
 */
export function loadMemoryEdits(file = memoryEditsPath()): MemoryEditsFile {
    return storedJson(file, storedMemoryEdits) ?? { schemaVersion: 1, knowledge: [], identity: [] };
}

/** Keeps only the edits not applied yet (none left: the file is emptied). */
export function saveRemainingMemoryEdits(remaining: MemoryEditsFile, file = memoryEditsPath()): void {
    const temp = `${file}.${process.pid}.tmp`;
    writeFileDurableSync(temp, `${JSON.stringify(remaining, null, 2)}\n`, "utf8");
    renameSync(temp, file);
}

type IdentityEditStore = Pick<PerCharacterLongTermMemoryWriteStore, "applyUserIdentityEdit" | "addUserIdentity">;

/**
 * v0.8.13.8: the USER's direct edits of the Character's Semantic Knowledge and Acquired Identity (memory-edits.ts),
 * applied by the Character itself with its own memory code. Applied ones are removed from the file; a failing one stays.
 */
export function applyDirectMemoryEdits(owner: string, store: IdentityEditStore, rootDir?: string, file = memoryEditsPath()): void {
    const pending = loadMemoryEdits(file);
    if (!pending.knowledge.length && !pending.identity.length) return;
    const now = new Date().toISOString();
    const remaining: MemoryEditsFile = { schemaVersion: 1, knowledge: [], identity: [] };
    const knowledge = pending.knowledge.length ? applyKnowledgeEdits(owner, pending.knowledge, remaining.knowledge, rootDir) : 0;
    const identity = applyIdentityEdits(owner, store, pending.identity, remaining.identity, now);
    saveRemainingMemoryEdits(remaining, file);
    console.log(`[MemoryEdit] direct edits by the USER: knowledge=${knowledge} / acquired identity=${identity} / waiting=${remaining.knowledge.length + remaining.identity.length}`);
}

/** Semantic Knowledge, opened for the edits: created only when one adds a claim; none when there is none to change. */
function openKnowledgeForEdits(owner: string, edits: KnowledgeEdit[], rootDir?: string): SemanticKnowledgeDatabase | null {
    const adding = edits.some((edit) => edit.action === "add");
    return adding || existsSync(semanticKnowledgeDbPath(owner, rootDir)) ? new SemanticKnowledgeDatabase(owner, rootDir, { readOnly: false }) : null;
}

/** Applies the knowledge edits one by one; a failing one waits in `waiting`, and all wait when the store cannot be opened. Returns how many were applied. */
function applyKnowledgeEdits(owner: string, edits: KnowledgeEdit[], waiting: KnowledgeEdit[], rootDir?: string): number {
    let db: SemanticKnowledgeDatabase | null = null, applied = 0;
    try {
        db = openKnowledgeForEdits(owner, edits, rootDir);
        const userSource: { id: string | null } = { id: null };
        for (const edit of edits) {
            try {
                if (applyKnowledgeEdit(db, edit, userSource)) applied++;
            } catch (error) {
                waiting.push(edit);
                console.error(`[MemoryEdit] knowledge ${edit.claimId} not changed yet: ${error instanceof Error ? error.message : String(error)}`);
            }
        }
    } catch (error) {
        waiting.push(...edits);
        console.error(`[MemoryEdit] Semantic Knowledge could not be opened: ${error instanceof Error ? error.message : String(error)}`);
    } finally { db?.close(); }
    return applied;
}

/** One knowledge edit: true when it changed the knowledge, false when its claim is gone or already retracted. */
function applyKnowledgeEdit(db: SemanticKnowledgeDatabase | null, edit: KnowledgeEdit, userSource: { id: string | null }): boolean {
    if (edit.action === "add") {
        addUserClaim(db!, edit, userSource);
        return true;
    }
    return reviseClaimByUser(db, edit);
}

/** v0.8.13.10: something the USER taught: its source says so (one source for all of them); it starts unverified, like any new claim. */
function addUserClaim(db: SemanticKnowledgeDatabase, edit: KnowledgeEdit, userSource: { id: string | null }): void {
    userSource.id ??= db.createSource({ sourceType: "manual", title: USER_SOURCE_TITLE }).id;
    const claim = db.createClaim({ claimText: edit.text!.trim(), status: "unverified", sourceId: userSource.id, evidenceStance: "supports", reason: USER_ADD_REASON });
    db.recordClaimAssessment(claim.id, USER_ADD_REASON);
}

/** A new revision of the claim (its text, or retracted), its sources kept. A claim that is gone or already retracted is simply dropped from the list (false). */
function reviseClaimByUser(db: SemanticKnowledgeDatabase | null, edit: KnowledgeEdit): boolean {
    const reason = USER_EDIT_REASON;
    const claim = db?.claim(edit.claimId), current = db?.currentRevision(edit.claimId);
    if (!db || !claim || !current || claim.status === "retracted" || claim.status === "superseded") return false;
    const revised = edit.action === "delete"
        ? db.reviseClaim(edit.claimId, { status: "retracted", reason })
        : db.reviseClaim(edit.claimId, { claimText: edit.text!, reason });
    db.copyRevisionSources(current.id, revised.currentRevisionId);
    db.recordClaimAssessment(edit.claimId, reason);
    return true;
}

/** Applies the identity edits one by one through the Character's long-term memory; a failing one waits in `waiting`. Returns how many were applied. */
function applyIdentityEdits(owner: string, store: IdentityEditStore, edits: IdentityEdit[], waiting: IdentityEdit[], now: string): number {
    let applied = 0;
    for (const edit of edits) {
        try {
            if (applyIdentityEdit(owner, store, edit, now)) applied++;
        } catch (error) {
            waiting.push(edit);
            console.error(`[MemoryEdit] acquired identity ${edit.identityId} not changed yet: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    return applied;
}

/** One identity edit: a new acquired identity the USER added, or a change / retirement of one. */
function applyIdentityEdit(owner: string, store: IdentityEditStore, edit: IdentityEdit, now: string): boolean {
    if (edit.action === "add") return Boolean(store.addUserIdentity(owner, { statement: edit.statement!, confidence: edit.confidence!, centrality: edit.centrality! }, now));
    return Boolean(store.applyUserIdentityEdit(owner, edit.identityId, edit as IdentityEdit & { action: "edit" | "delete" }, now));
}
