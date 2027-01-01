import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { storedJson } from "./stored-file.ts";
import { IDENTITY_CORE, USER_IDENTITY_START, identityIsCore, storedMemoryEdits, type IdentityEdit, type KnowledgeEdit, type MemoryEditsFile } from "./memory-edits-file.ts";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";
import { pageOf as page } from "./pages.ts"; // 0.9.55.6 (R13): the one paging of Heaven's Door's lists
import { hasTable } from "./interest-topic-names.ts"; // R13: the one check whether a Character's database has a table

/**
 * v0.8.13.8: viewing a Character's Long-term Memory, and viewing / directly editing its Semantic Knowledge (Semantic knowledge) and
 * Acquired Identity (Acquired Identity), in Heaven's Door while it is a book (the edit session holds its folder).
 *
 * Heaven's Door reads the Character's memory database (data/memory/<id>.sqlite) read-only. Edits are recorded in
 * data/memory-edits.json (the Character's memory-edits.ts) and shown as waiting; the Character applies them itself with
 * its own memory code when it is woken. Long-term memory is made from the Complete Memory and is only viewed here.
 */
export class MemoryRecordsError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
const RECORD_ID = /^[A-Za-z0-9._:-]{1,200}$/u;
/** v0.8.13.10: what the USER adds waits under a placeholder id ("new-...") until the Character adds it (memory-edits.ts). */
const USER_SOURCE_TITLE = "USER (Heaven's Door)";
const USER_ADD_REASON = "USER add (Heaven's Door)";
type EditsFile = MemoryEditsFile; // v0.8.22.25 (R13): the file's one description, types and shape (memory-edits-file.ts, the same file as the Character's)

const dbFile = (directory: string, characterId: string) => path.join(directory, "data", "memory", `${characterId}.sqlite`);
const editsFile = (directory: string) => path.join(directory, "data", "memory-edits.json");

function openDb(directory: string, characterId: string): DatabaseSync | null {
    const file = dbFile(directory, characterId);
    if (!existsSync(file)) return null;
    const db = new DatabaseSync(file, { readOnly: true });
    db.exec("PRAGMA busy_timeout=2000;");
    return db;
}
/**
 * The edits waiting for the Character's next start. No file yet: none. v0.8.19.1 (a static analysis given as a
 * reference; reproduced on 0.8.19.0): a file that is there but cannot be read, is not JSON, is of another schema version or
 * does not hold the two lists is an error that names the file, and nothing is written. Until v0.8.19.0 every such case read
 * as "no edit waiting", and the next edit wrote a new file over the old one: the edits that waited were lost.
 */
function readEdits(directory: string): EditsFile {
    // v0.8.22.22 (R10): through the one entry, with the file's shape; its error, which names the file, is in the answer
    try { return storedJson(editsFile(directory), storedMemoryEdits) ?? { schemaVersion: 1, knowledge: [], identity: [] }; }
    catch (error) { throw new MemoryRecordsError(500, "editsUnreadable", `The edits waiting for the Character's start cannot be used: ${error instanceof Error ? error.message : String(error)}. Nothing was changed.`); }
}
function writeEdits(directory: string, edits: EditsFile): void {
    const file = editsFile(directory);
    mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
    try { writeFileDurableSync(temp, `${JSON.stringify(edits, null, 2)}\n`, "utf8"); placeWrittenSync(temp, file); }
    catch (error) { rmSync(temp, { force: true }); throw error; }
}
const matches = (query: string, ...texts: Array<string | null | undefined>) => !query || texts.some((text) => (text ?? "").toLowerCase().includes(query));

/** Long-term memories (newest first): what the Character remembers, when, and from which chat. Read only. */
export function listLongMemories(directory: string, characterId: string, options: { page?: unknown; query?: string } = {}) {
    const db = openDb(directory, characterId);
    const query = (options.query ?? "").trim().toLowerCase();
    try {
        const rows = db && hasTable(db, "episodic_memories")
            ? db.prepare("SELECT id,memory_text,occurred_at,source_chat_id,importance,created_at FROM episodic_memories WHERE status='active' ORDER BY COALESCE(occurred_at,created_at) DESC, created_at DESC").all() as Array<Record<string, unknown>>
            : [];
        const all = rows.map((row) => ({ id: String(row.id), text: String(row.memory_text), occurredAt: row.occurred_at == null ? null : String(row.occurred_at), chatId: row.source_chat_id == null ? null : String(row.source_chat_id), importance: Number(row.importance ?? 0) }))
            .filter((item) => matches(query, item.text));
        const shown = page(all, options.page);
        return { ...shown, items: withRecallState(db, shown.items) }; // v0.8.19.231
    } finally { db?.close(); }
}

/** v0.8.19.231: the five degrees of a memory's inconvenience given at 3:00 (each 0-1) and why. */
type Inconvenience = { selfImage: number; values: number; beliefs: number; pain: number; shame: number; reason: string };

/**
 * v0.8.19.231 (stage 3b of the redesign: the inconvenience is not told to the Character, Heaven's Door shows it): each memory with how
 * settled it is (its strength, once it has taken part in a reply) and its inconvenience (once rated).
 */
function withRecallState<T extends { id: string }>(db: DatabaseSync | null, items: readonly T[]): Array<T & { strength: number | null; inconvenience: Inconvenience | null }> {
    const strengthOf = db && hasTable(db, "memory_strength") ? db.prepare("SELECT strength FROM memory_strength WHERE memory_id = ?") : null;
    const ratedOf = db && hasTable(db, "memory_inconvenience") ? db.prepare("SELECT * FROM memory_inconvenience WHERE memory_id = ?") : null;
    return items.map((item) => {
        const strength = strengthOf?.get(item.id) as { strength: number } | undefined;
        const rated = ratedOf?.get(item.id) as Record<string, number | string> | undefined;
        return { ...item, strength: strength ? Number(strength.strength) : null, inconvenience: rated ? { selfImage: Number(rated.self_image), values: Number(rated.against_values),
            beliefs: Number(rated.against_beliefs), pain: Number(rated.pain), shame: Number(rated.shame), reason: String(rated.reason) } : null };
    });
}

/** Semantic Knowledge (claims still held, newest first) with their sources and any waiting edit. */
export function listKnowledge(directory: string, characterId: string, options: { page?: unknown; query?: string } = {}) {
    const db = openDb(directory, characterId);
    const query = (options.query ?? "").trim().toLowerCase();
    const waiting = new Map(readEdits(directory).knowledge.map((edit) => [edit.claimId, edit]));
    try {
        if (!db || !hasTable(db, "knowledge_claims")) {
            const added = [...waiting.values()].filter((edit) => edit.action === "add" && matches(query, edit.text)).reverse().map((edit) => ({
                id: edit.claimId, text: edit.text ?? "", status: "unverified", updatedAt: edit.editedAt, sources: [{ type: "manual", title: USER_SOURCE_TITLE, locator: "" }], waiting: edit,
            }));
            return page(added, options.page);
        }
        const rows = db.prepare(`SELECT c.id, c.status, c.updated_at, r.claim_text, r.id AS revision_id FROM knowledge_claims c JOIN knowledge_claim_revisions r ON r.id=c.current_revision_id
            WHERE c.status NOT IN ('retracted','superseded') ORDER BY c.updated_at DESC`).all() as Array<Record<string, unknown>>;
        const sources = db.prepare(`SELECT s.source_type, s.title, s.locator, s.metadata_json FROM knowledge_revision_sources rs JOIN knowledge_sources s ON s.id=rs.source_id WHERE rs.revision_id=? LIMIT 5`);
        // v0.8.13.40 (asked for by Characters): each check of the current text, with the kind of page that was read
        // (full text, abstract, search page, access-check screen ...), so it shows what a confidence was reached from.
        const checks = db.prepare(`SELECT rs.status, rs.verdict, rs.independent, rs.primary_source,
                rs.error, COALESCE(rs.completed_at, rs.created_at) AS at, s.locator, s.title, s.metadata_json
            FROM knowledge_revalidation_sources rs JOIN knowledge_revalidation_runs rr ON rr.id=rs.run_id JOIN knowledge_sources s ON s.id=rs.source_id
            JOIN knowledge_claim_revisions br ON br.id=rr.base_revision_id
            WHERE rr.claim_id=? AND br.claim_text=? ORDER BY at DESC LIMIT 10`);
        // v0.8.13.38: the latest assessment of the current text: objective confidence and its basis (the original work
        // vs other sites, and whether it was checked at all).
        const assessed = db.prepare(`SELECT confidence, primary_confirmed, independent_site_count, checked, primary_page_kinds, screen_display,
                origin_page_kinds, origin_screen, origin_showed_work, first_reading, supports_not_counted
            FROM knowledge_claim_assessments WHERE claim_id=? AND based_on_claim_revision_id=? ORDER BY created_at DESC, id DESC LIMIT 1`);
        const verification = (claimId: string, revisionId: string) => {
            const row = assessed.get(claimId, revisionId) as Record<string, unknown> | undefined;
            if (!row) return null;
            return { confidence: Number(row.confidence), primaryConfirmed: Number(row.primary_confirmed ?? 0) === 1,
                siteCount: Number(row.independent_site_count ?? 0), checked: Number(row.checked ?? 0) === 1,
                primaryPageKinds: pageKindList(row.primary_page_kinds, "primary_page_kinds"), screenDisplay: Number(row.screen_display ?? 0) === 1,
                originPageKinds: pageKindList(row.origin_page_kinds, "origin_page_kinds", true), originScreen: Number(row.origin_screen ?? 0) === 1,
                originShowedWork: ["yes", "no", "unknown"].includes(String(row.origin_showed_work)) ? String(row.origin_showed_work) : null,
                firstReading: Number(row.first_reading ?? 0) === 1, supportsNotCounted: notCountedList(row.supports_not_counted) };
        };
        const added = [...waiting.values()].filter((edit) => edit.action === "add" && matches(query, edit.text)).reverse().map((edit) => ({
            id: edit.claimId, text: edit.text ?? "", status: "unverified", updatedAt: edit.editedAt, sources: [{ type: "manual", title: USER_SOURCE_TITLE, locator: "" }], waiting: edit,
        }));
        const all = [...added, ...rows.filter((row) => matches(query, String(row.claim_text), waiting.get(String(row.id))?.text)).map((row) => ({
            id: String(row.id), text: String(row.claim_text), status: String(row.status), updatedAt: String(row.updated_at),
            verification: verification(String(row.id), String(row.revision_id)),
            sources: (sources.all(String(row.revision_id)) as Array<Record<string, unknown>>).map((source) => ({ type: String(source.source_type), title: source.title == null ? "" : String(source.title), locator: source.locator == null ? "" : String(source.locator),
                pageKind: recordedPageKind(source.metadata_json) ?? (String(source.source_type) === "web" ? "unknown" : null) })),
            checks: (checks.all(String(row.id), String(row.claim_text)) as Array<Record<string, unknown>>).map((check) => ({
                at: String(check.at), status: String(check.status), verdict: check.verdict == null ? null : String(check.verdict),
                primary: Number(check.primary_source ?? 0) === 1, independent: Number(check.independent ?? 0) === 1,
                site: siteOf(check.locator), title: check.title == null ? "" : String(check.title), locator: check.locator == null ? "" : String(check.locator),
                pageKind: recordedPageKind(check.metadata_json), error: check.error == null ? null : String(check.error).slice(0, 300) })),
            ...(waiting.has(String(row.id)) ? { waiting: waiting.get(String(row.id)) } : {}),
        }))];
        return page(all, options.page);
    } finally { db?.close(); }
}

const PAGE_KINDS = new Set(["full-text", "abstract", "bibliographic", "search", "access-check", "other"]);
/** v0.8.13.40: the page kind recorded on a Source (null when it was recorded before page kinds existed). */
/**
 * v0.8.22.22 (R10): a column of the Character's knowledge that holds JSON (null: nothing was recorded, `absent` then). One that
 * is not JSON is an error naming the column (it was "nothing recorded").
 */
function columnJson(value: unknown, absent: string, column: string): unknown {
    try { return JSON.parse(String(value ?? absent)); }
    catch (error) { throw new MemoryRecordsError(500, "memoryUnreadable", `The Character's knowledge cannot be read: the column ${column} holds what is not JSON (${error instanceof Error ? error.message : String(error)}).`); }
}
/** A column that holds an object, or nothing; anything else is an error naming the column. */
function columnObject(value: unknown, column: string): Record<string, unknown> | null {
    const held = columnJson(value, "null", column);
    if (held !== null && (typeof held !== "object" || Array.isArray(held))) throw new MemoryRecordsError(500, "memoryUnreadable", `The Character's knowledge cannot be read: the column ${column} does not hold an object.`);
    return held as Record<string, unknown> | null;
}
function recordedPageKind(metadataJson: unknown): string | null {
    const kind = columnObject(metadataJson, "metadata_json")?.pageKind;
    return typeof kind === "string" && PAGE_KINDS.has(kind) ? kind : null;
}
/** A column that holds a list; what is no list is an error naming the column, as what is not JSON is. */
function columnList(value: unknown, column: string): unknown[] {
    const list = columnJson(value, "[]", column);
    if (!Array.isArray(list)) throw new MemoryRecordsError(500, "memoryUnreadable", `The Character's knowledge cannot be read: the column ${column} does not hold a list.`);
    return list;
}
function pageKindList(value: unknown, column: string, withUnknown = false): string[] {
    return columnList(value, column).filter((kind): kind is string => typeof kind === "string" && (PAGE_KINDS.has(kind) || (withUnknown && kind === "unknown")));
}
const NOT_COUNTED_WHY = new Set(["bibliographic-index", "is-original", "same-site", "cites-original", "original-cites-it", "reprint-group",
    "not-independent", "same-site-as-checked", "reprint-of-checked", "same-lineage-as-original", "first-reading",
    "ai-from-original", "ai-original-from-this", "ai-same-publisher",
    // v0.8.13.53: another page of the same work (DOI, PubMed, PMC, publisher, another edition).
    "same-work", "same-work-as-checked"]);
/** v0.8.13.47: supports that were not counted, and why (which page, joined with which, by what wording, written where). */
function notCountedList(value: unknown): Array<{ locator: string; why: string; with: string | null; evidence: string | null; writtenOn: string | null }> {
    const list = columnList(value, "supports_not_counted") as Array<Record<string, any> | null>;
    return list.filter((item): item is Record<string, any> => Boolean(item) && NOT_COUNTED_WHY.has(item!.why)).map((item) => ({
        locator: String(item.locator ?? ""), why: String(item.why), with: item.with == null ? null : String(item.with),
        evidence: item.evidence == null ? null : String(item.evidence).slice(0, 300),
        writtenOn: ["this", "original", "other"].includes(item.writtenOn) ? String(item.writtenOn) : null }));
}
function siteOf(locator: unknown): string {
    try { return new URL(String(locator ?? "")).hostname.replace(/^www\./u, ""); } catch { return ""; }
}

/** T335: the numbers the window says beside its inputs: from where an identity is a core one, and what a new one starts with. */
const IDENTITY_NUMBERS = { core: IDENTITY_CORE, added: { confidence: USER_IDENTITY_START.confidence, centrality: USER_IDENTITY_START.centrality } };
/** Acquired Identity (still held, most central first) with its recent history and any waiting edit. */
export function listIdentities(directory: string, characterId: string, options: { query?: string } = {}) {
    const db = openDb(directory, characterId);
    const query = (options.query ?? "").trim().toLowerCase();
    const waiting = new Map(readEdits(directory).identity.map((edit) => [edit.identityId, edit]));
    try {
        const added = [...waiting.values()].filter((edit) => edit.action === "add" && matches(query, edit.statement)).reverse().map((edit) => ({
            // T335: the status it will have when the Character has added it (a core one from the core numbers up)
            id: edit.identityId, statement: edit.statement ?? "", formationMode: "user", status: identityIsCore(edit.confidence ?? 0, edit.centrality ?? 0) ? "active" : "candidate", confidence: edit.confidence ?? 0, centrality: edit.centrality ?? 0,
            stability: USER_IDENTITY_START.stability, evidenceCount: 1, createdAt: edit.editedAt, updatedAt: edit.editedAt, history: [] as Array<{ operation: string; chatId: string | null; reason: string; at: string }>, waiting: edit,
        }));
        if (!db || !hasTable(db, "acquired_identities")) return { ...IDENTITY_NUMBERS, total: added.length, items: added };
        const rows = db.prepare(`SELECT id,statement,formation_mode,confidence,centrality,stability,evidence_count,status,created_at,updated_at FROM acquired_identities
            WHERE status IN ('candidate','active','challenged') ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, centrality DESC, confidence DESC`).all() as Array<Record<string, unknown>>;
        const events = db.prepare("SELECT operation,source_chat_id,reason,created_at FROM acquired_identity_events WHERE identity_id=? ORDER BY created_at DESC LIMIT 10");
        const items = [...added, ...rows.filter((row) => matches(query, String(row.statement), waiting.get(String(row.id))?.statement)).map((row) => {
            const history = (events.all(String(row.id)) as Array<Record<string, unknown>>).map((event) => ({ operation: String(event.operation), chatId: event.source_chat_id == null ? null : String(event.source_chat_id), reason: event.reason == null ? "" : String(event.reason), at: String(event.created_at) }));
            return {
            // v0.8.13.10: one the USER added shows so instead of how it formed.
            id: String(row.id), statement: String(row.statement), formationMode: firstReason(db, String(row.id)) === USER_ADD_REASON ? "user" : String(row.formation_mode), status: String(row.status),
            confidence: Number(row.confidence), centrality: Number(row.centrality), stability: Number(row.stability), evidenceCount: Number(row.evidence_count),
            createdAt: String(row.created_at), updatedAt: String(row.updated_at),
            history,
            ...(waiting.has(String(row.id)) ? { waiting: waiting.get(String(row.id)) } : {}),
            };
        })];
        return { ...IDENTITY_NUMBERS, total: items.length, items };
    } finally { db?.close(); }
}

function firstReason(db: DatabaseSync, identityId: string): string {
    const row = db.prepare("SELECT reason FROM acquired_identity_events WHERE identity_id=? ORDER BY created_at ASC LIMIT 1").get(identityId) as { reason?: unknown } | undefined;
    return row?.reason == null ? "" : String(row.reason);
}

function existsIn(directory: string, characterId: string, sql: string, id: string): boolean {
    const db = openDb(directory, characterId);
    try { return Boolean(db?.prepare(sql).get(id)); } finally { db?.close(); }
}

/** Records the USER's edit of a claim (applied by the Character when woken). action "cancel" withdraws a waiting edit. */
export function editKnowledge(directory: string, characterId: string, claimId: string, input: { action?: unknown; text?: unknown }): { waiting: KnowledgeEdit | null } {
    if (!RECORD_ID.test(claimId)) throw new MemoryRecordsError(400, "invalidRecord", "Invalid knowledge ID.");
    const edits = readEdits(directory);
    const pendingAdd = edits.knowledge.find((edit) => edit.claimId === claimId && edit.action === "add");
    edits.knowledge = edits.knowledge.filter((edit) => edit.claimId !== claimId);
    if (input.action === "cancel" || (pendingAdd && input.action === "delete")) { writeEdits(directory, edits); return { waiting: null }; }
    // v0.8.13.10: a waiting addition is rewritten in place.
    if (pendingAdd) {
        if (typeof input.text !== "string" || !input.text.trim()) throw new MemoryRecordsError(400, "textInvalid", "The text must not be empty."); // v0.8.22.87 (T70): any length (until then 4000 characters)
        const edit: KnowledgeEdit = { ...pendingAdd, text: input.text.trim(), editedAt: new Date().toISOString() };
        edits.knowledge.push(edit); writeEdits(directory, edits); return { waiting: edit };
    }
    if (!existsIn(directory, characterId, "SELECT id FROM knowledge_claims WHERE id=? AND status NOT IN ('retracted','superseded')", claimId)) throw new MemoryRecordsError(404, "recordMissing", "The knowledge was not found.");
    let edit: KnowledgeEdit;
    if (input.action === "delete") edit = { claimId, action: "delete", editedAt: new Date().toISOString() };
    else if (input.action === "edit" && typeof input.text === "string" && input.text.trim()) edit = { claimId, action: "edit", text: input.text.trim(), editedAt: new Date().toISOString() };
    else throw new MemoryRecordsError(400, "textInvalid", "The text must not be empty.");
    edits.knowledge.push(edit);
    writeEdits(directory, edits);
    return { waiting: edit };
}

/** Records the USER's edit of an acquired identity (applied by the Character when woken). action "cancel" withdraws it. */
export function editIdentity(directory: string, characterId: string, identityId: string, input: { action?: unknown; statement?: unknown; confidence?: unknown; centrality?: unknown }): { waiting: IdentityEdit | null } {
    if (!RECORD_ID.test(identityId)) throw new MemoryRecordsError(400, "invalidRecord", "Invalid identity ID.");
    const edits = readEdits(directory);
    const pendingAdd = edits.identity.find((edit) => edit.identityId === identityId && edit.action === "add");
    edits.identity = edits.identity.filter((edit) => edit.identityId !== identityId);
    if (input.action === "cancel" || (pendingAdd && input.action === "delete")) { writeEdits(directory, edits); return { waiting: null }; }
    // v0.8.13.10: a waiting addition is rewritten in place.
    if (pendingAdd) {
        const edit: IdentityEdit = { ...identityValues(input, pendingAdd), identityId, action: "add", editedAt: new Date().toISOString() };
        edits.identity.push(edit); writeEdits(directory, edits); return { waiting: edit };
    }
    if (!existsIn(directory, characterId, "SELECT id FROM acquired_identities WHERE id=? AND status IN ('candidate','active','challenged')", identityId)) throw new MemoryRecordsError(404, "recordMissing", "The acquired identity was not found.");
    const edit = identityEditOf(identityId, input);
    edits.identity.push(edit);
    writeEdits(directory, edits);
    return { waiting: edit };
}

/** v0.8.22.83 (R24: editIdentity, by its parts): the USER's deletion or edit of an existing acquired identity, as recorded. */
function identityEditOf(identityId: string, input: { action?: unknown; statement?: unknown; confidence?: unknown; centrality?: unknown }): IdentityEdit {
    if (input.action === "delete") return { identityId, action: "delete", editedAt: new Date().toISOString() };
    if (input.action === "edit") {
        const unit = (value: unknown) => value === undefined ? undefined : typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? Math.round(value * 100) / 100 : NaN;
        const confidence = unit(input.confidence), centrality = unit(input.centrality);
        if (Number.isNaN(confidence) || Number.isNaN(centrality)) throw new MemoryRecordsError(400, "valueInvalid", "Confidence and centrality are 0 to 1.");
        if (input.statement !== undefined && (typeof input.statement !== "string" || !input.statement.trim())) throw new MemoryRecordsError(400, "textInvalid", "The statement must not be empty."); // v0.8.22.83: no length limit (until then 1,200 characters)
        return { identityId, action: "edit", ...(typeof input.statement === "string" ? { statement: input.statement.trim() } : {}), ...(confidence !== undefined ? { confidence } : {}), ...(centrality !== undefined ? { centrality } : {}), editedAt: new Date().toISOString() };
    }
    throw new MemoryRecordsError(400, "actionInvalid", "action must be edit, delete or cancel.");
}

/** v0.8.13.10: a statement (v0.8.22.83: of any length; until then 1-1200 characters); confidence and centrality 0 to 1 (an addition starts from the given or earlier ones). */
function identityValues(input: { statement?: unknown; confidence?: unknown; centrality?: unknown }, base: { statement?: string; confidence?: number; centrality?: number } = {}) {
    const unit = (value: unknown, fallback: number | undefined) => value === undefined ? fallback : typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? Math.round(value * 100) / 100 : NaN;
    const confidence = unit(input.confidence, base.confidence), centrality = unit(input.centrality, base.centrality);
    if (confidence === undefined || centrality === undefined || Number.isNaN(confidence) || Number.isNaN(centrality)) throw new MemoryRecordsError(400, "valueInvalid", "Confidence and centrality are 0 to 1.");
    const statement = input.statement === undefined ? base.statement : input.statement;
    if (typeof statement !== "string" || !statement.trim()) throw new MemoryRecordsError(400, "textInvalid", "The statement must not be empty.");
    return { statement: statement.trim(), confidence, centrality };
}

/** v0.8.13.10: the USER teaches the Character something (added by the Character itself when woken). */
export function addKnowledge(directory: string, input: { text?: unknown }): { waiting: KnowledgeEdit } {
    if (typeof input.text !== "string" || !input.text.trim()) throw new MemoryRecordsError(400, "textInvalid", "The text must not be empty."); // v0.8.22.87 (T70): any length (until then 4000 characters)
    const edits = readEdits(directory);
    const edit: KnowledgeEdit = { claimId: `new-${randomUUID()}`, action: "add", text: input.text.trim(), editedAt: new Date().toISOString() };
    edits.knowledge.push(edit); writeEdits(directory, edits);
    return { waiting: edit };
}

/** v0.8.13.10: the USER adds an acquired identity (added by the Character itself when woken). */
export function addIdentity(directory: string, input: { statement?: unknown; confidence?: unknown; centrality?: unknown }): { waiting: IdentityEdit } {
    const edits = readEdits(directory);
    const edit: IdentityEdit = { identityId: `new-${randomUUID()}`, action: "add", ...identityValues(input), editedAt: new Date().toISOString() };
    edits.identity.push(edit); writeEdits(directory, edits);
    return { waiting: edit };
}
