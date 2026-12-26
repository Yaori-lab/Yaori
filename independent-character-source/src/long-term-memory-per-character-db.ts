import { clamp01 } from "./active-context-state.ts"; // R13: the one clamp of 0 to 1
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { CHARACTERS, characterUsesLongTermMemory, frontMemoryOf, frontReadsOf, liveMemoriesOf } from "./character.ts"; // T132 (0.9.16.2): frontMemoryOf
import {
    SemanticKnowledgeDatabase,
    semanticKnowledgeDbPath,
    DEFAULT_SEMANTIC_KNOWLEDGE_DIR,
    SEMANTIC_KNOWLEDGE_SCHEMA_VERSION,
} from "./semantic-knowledge-db.ts";
import type {
    ActiveMemoryLookup,
    AcquiredIdentityChange,
    AcquiredIdentityRecord,
    CharacterConsolidationState,
    ConsolidationRun,
    EmbeddedMemoryCandidate,
    LexicalMemoryCandidate,
    LongTermMemoryInsert,
    MemoryEmbeddingSlot,
    MemoryEmbeddingTarget,
    RawEpisodeInterpretationStatus,
    RawMemoryEpisodeInsert,
} from "./long-term-memory-db.ts";
import { identityOfMemorySql, ofMemorySql } from "./long-term-memory-db.ts"; // T132
import type { LongTermMemoryWriteStore } from "./long-term-memory-write-store.ts";
import { requiredColumn, storedAnyJson, storedStrings, storedTimeColumn } from "./stored-column.ts";
import { StoredDataError } from "./stored-file.ts";
import { hasTable } from "./interest-topic-names.ts";
import { VIEW_SETS } from "./active-context-owner.ts";
import { correctionStep, earlierViewChainSql, earlierViewsOfRows, type CorrectionRole, type CorrectionTarget, type EarlierView, type EarlierViewRow } from "./memory-correction.ts";
import type { AttachmentRef, CharacterId, StoredMessage } from "./types.ts";

/**
 * v0.8.15.40: 3. A memory keeps one vector of each kind of embedding (OpenAI, Google Gemini, a
 * local LLM) and the key of the batch it was made from; a batch and its transcript are one record (episodic_batches).
 * A database of another version is not opened (an error): the data migration tool of this version converts it.
 * v0.8.15.138 (the vectors are kept per model and dimensions): 4. The vectors are rows of episodic_memory_embeddings, one
 * per kind, model and dimensions asked for (EMBEDDING_KEY), so another model or number of dimensions keeps its own and
 * the former ones stay (before: one column set per kind, which another model overwrote).
 * v0.8.22.84 (Q39-A: a memory keeps all its evidence): 5. The messages a memory cites are rows of episodic_memory_sources, all of
 * them (before: only the first and the last, and the original conversation was everything between).
 */
export const EPISODIC_MEMORY_SCHEMA_VERSION = 5;

/**
 * T132 (0.9.16.2): the condition that a memory (`alias`, a row of episodic_memories) is of `memory`: of a separate memory, its batch
 * names it in episodic_batch_memories; of the card's own (undefined), its batch names none. The name goes in as an SQL string.
 */
export function heldByMemorySql(alias: string, memory: string | undefined, live: readonly string[] | null): string {
    return ofMemorySql(`SELECT 1 FROM episodic_batch_memories h WHERE h.run_id=${alias}.source_run_id AND h.batch_key=${alias}.batch_key`, "h.memory", memory, live);
}
/** T132 (one way, outside memory): the condition that a memory is of any of `memories` (persona.ts memoriesRead). */
export function heldByMemoriesSql(alias: string, memories: ReadonlyArray<string | undefined>, live: readonly string[] | null): string {
    return memories.length === 1 ? heldByMemorySql(alias, memories[0], live) : `(${memories.map((memory) => heldByMemorySql(alias, memory, live)).join(" OR ")})`;
}
const EPISODIC_LEXICAL_FTS_VERSION = 1;

/**
 * v0.8.15.40: a memory keeps a vector of each kind of embedding (OpenAI, Google Gemini, a local
 * LLM). v0.8.15.138: of each kind, model and dimensions asked for (0: the model's own) — the key of a row of
 * episodic_memory_embeddings. Only the ones in use are made; the vectors they lack are made after the 03:00
 * consolidation (long-term-memory-scheduler.ts processEmbeddings).
 */
const EMBEDDING_PROVIDERS = new Set(["openai", "google", "openai-compatible", "sparse"]);
function embeddingKey(slot: { provider: string; model: string; requestedDimensions?: number }): [string, string, number] {
    if (!EMBEDDING_PROVIDERS.has(slot.provider)) throw new Error(`Long-term memory has no vectors for the embedding provider ${slot.provider}`);
    const requested = Math.trunc(Number(slot.requestedDimensions ?? 0));
    if (!slot.model || !Number.isFinite(requested) || requested < 0) throw new Error("An embedding needs its model and the dimensions asked for (0 or more).");
    return [slot.provider, slot.model, requested];
}
/** The rows of a slot: e.provider, e.model and e.requested_dimensions bound to the three values of embeddingKey. */
const SLOT_MATCH = "e.provider=? AND e.model=? AND e.requested_dimensions=?";
/**
 * v0.8.15.143: a sparse model's weights (sparse-embedding.ts encodeSparse; dimensions = the number of tokens) are kept in
 * their own table, created when the database is opened (no new schema version: nothing to convert).
 */
function embeddingTable(slot: { provider: string }): "episodic_memory_embeddings" | "episodic_memory_sparse" {
    return slot.provider === "sparse" ? "episodic_memory_sparse" : "episodic_memory_embeddings";
}
const EXACT_DUPLICATE_GUARD_MS = 48 * 60 * 60 * 1000;
/** How many memory ids one statement of activeMemoriesByIds reads (the ids beyond are read by the next ones: A45-01). */
const IDS_PER_READ = 128;
/**
 * v0.8.22.92 (T76, R13: the one rule): a batch of episodic_batches every model refused, to be tried again: policy_blocked, or one
 * whose try again stopped before it was kept refused (an error on a completed batch).
 */
const REFUSED_BATCH = "(status='policy_blocked' OR (status='error' AND completed_at IS NOT NULL))";
/** A Complete Memory edit of one chat (invalidateEditedMessages). */
type MessagesEdit = {
    chatId: string;
    editedIds: ReadonlySet<string>;
    deletedIds: ReadonlySet<string>;
    /** v0.8.13.10: messages the USER added (taken in again with the rest). */
    addedIds?: ReadonlySet<string>;
    /** The edited record of the chat: message ID -> text and time. */
    remembered: ReadonlyMap<string, { content: string; timestamp: string }>;
    now: string;
    runId: string;
};
/** A batch of the edited chat as invalidateEditedMessages reads it (`refused`: REFUSED_BATCH, 1 or 0). */
type EditedBatchRow = { run_id: string; batch_key: string; transcript_json: string; refused: number };
const ACQUIRED_IDENTITY_SCHEMA_VERSION = 1;
const ACQUIRED_IDENTITY_ACTIVE_CONFIDENCE = 0.82;
const ACQUIRED_IDENTITY_ACTIVE_CENTRALITY = 0.60;

/**
 * v0.8.15.39: the messages of a transcript (long-term-memory-extractor.ts rawTranscriptJson), checked one by one. A
 * transcript or a message of another shape is an error naming the transcript (no message is skipped or guessed).
 * v0.8.22.34 (R10): the column is read through the one entry (stored-column.ts), and the error is the error of stored
 * data, which says the table, the column and the transcript.
 */
function transcriptMessages(episodeId: string, json: string): StoredMessage[] {
    const where = `episodic_batches.transcript_json of ${episodeId}`;
    const fail = (why: string): never => { throw new StoredDataError(where, why); };
    const parsed = requiredColumn(json, where, storedAnyJson);
    if (!Array.isArray(parsed)) return fail("not a list of messages");
    return parsed.map((entry, index) => transcriptMessage(entry, index, fail));
}

/** Whether a stored field is a string. */
function isStoredText(value: unknown): value is string {
    return typeof value === "string";
}

/** Whether a stored message has every required field (id, chat, speaker, time, content) as a string. */
function hasRequiredMessageFields(m: Record<string, unknown>): boolean {
    return isStoredText(m.id) && isStoredText(m.chatId) && isStoredText(m.speakerId)
        && isStoredText(m.timestamp) && isStoredText(m.content);
}

/** Whether each optional field of a stored message is either absent or of its stored shape. */
function hasStoredOptionalMessageFields(m: Record<string, unknown>): boolean {
    return (m.speakerName === undefined || isStoredText(m.speakerName))
        && (m.userId === undefined || isStoredText(m.userId))
        && (m.userBirthDate === undefined || isStoredText(m.userBirthDate))
        && (m.userSex === undefined || m.userSex === "male" || m.userSex === "female" || m.userSex === "diverse");
}

/** The attachments of a stored message (undefined when it has none); attachments that are not a list, or an attachment of another shape, are an error. */
function storedMessageAttachments(m: Record<string, unknown>, index: number, fail: (why: string) => never): AttachmentRef[] | undefined {
    if (m.attachments === undefined) return undefined;
    if (!Array.isArray(m.attachments)) return fail(`message ${index} has attachments that are not a list`);
    return m.attachments.map((item) => {
        const a = (item ?? {}) as Record<string, unknown>;
        if (!isStoredText(a.id) || !isStoredText(a.name) || !isStoredText(a.mimeType) || typeof a.size !== "number") return fail(`message ${index} has an attachment of another shape`);
        return { id: a.id, name: a.name, mimeType: a.mimeType, size: a.size };
    });
}

/** The message built from the checked fields of a stored message, with only the optional fields it has. */
function storedMessageFromFields(m: Record<string, unknown>, attachments: AttachmentRef[] | undefined): StoredMessage {
    return {
        id: m.id as string, chatId: m.chatId as string, speakerId: m.speakerId as string, timestamp: m.timestamp as string, content: m.content as string,
        ...(m.speakerName !== undefined ? { speakerName: m.speakerName as string } : {}),
        ...(m.userId !== undefined ? { userId: m.userId as string } : {}),
        ...(m.userBirthDate !== undefined ? { userBirthDate: m.userBirthDate as string } : {}),
        ...(m.userSex !== undefined ? { userSex: m.userSex as StoredMessage["userSex"] } : {}),
        ...(attachments ? { attachments } : {}),
    };
}

/** One message of a transcript, checked; a message of another shape is an error naming its index. */
function transcriptMessage(entry: unknown, index: number, fail: (why: string) => never): StoredMessage {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return fail(`message ${index} is not an object`);
    const m = entry as Record<string, unknown>;
    if (!hasRequiredMessageFields(m) || !hasStoredOptionalMessageFields(m)) return fail(`message ${index} has a missing or wrong field`);
    return storedMessageFromFields(m, storedMessageAttachments(m, index, fail));
}

function identityKeyForText(value: string): string {
    const normalized = value.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, "").trim();
    return createHash("sha256").update(normalized || value.trim()).digest("hex");
}

function rowToAcquiredIdentity(characterId: string, row: Record<string, unknown>): AcquiredIdentityRecord {
    return {
        id: String(row.id), characterId, statement: String(row.statement),
        formationMode: String(row.formation_mode) as AcquiredIdentityRecord["formationMode"],
        confidence: clamp01(Number(row.confidence), 0.5), centrality: clamp01(Number(row.centrality), 0.5),
        stability: clamp01(Number(row.stability), 0.5), evidenceCount: Math.max(0, Number(row.evidence_count ?? 0)),
        status: String(row.status) as AcquiredIdentityRecord["status"], createdAt: String(row.created_at),
        updatedAt: String(row.updated_at), lastConfirmedAt: row.last_confirmed_at == null ? null : String(row.last_confirmed_at),
        supersededById: row.superseded_by_id == null ? null : String(row.superseded_by_id),
        retiredReason: row.retired_reason == null ? null : String(row.retired_reason),
    };
}

function rowToRun(row: Record<string, unknown>): ConsolidationRun {
    return {
        id: String(row.id),
        runKind: row.run_kind === "import" ? "import" : "daily",
        importLabel: row.import_label == null ? null : String(row.import_label),
        scheduleDateJst: String(row.schedule_date_jst),
        windowStartedAt: row.window_started_at == null ? null : String(row.window_started_at),
        snapshotCutoffAt: row.snapshot_cutoff_at == null ? null : String(row.snapshot_cutoff_at),
        lastActivityAt: row.last_activity_at == null ? null : String(row.last_activity_at),
        preparedAt: String(row.prepared_at),
        status: String(row.status) as ConsolidationRun["status"],
        completedAt: row.completed_at == null ? null : String(row.completed_at),
        error: row.error == null ? null : String(row.error),
    };
}

function memoryKeyForText(value: string): string {
    const normalized = value.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, "").trim();
    return createHash("sha256").update(normalized || value.trim()).digest("hex");
}

function compactSearchText(value: string): string {
    return Array.from(value.normalize("NFKC").toLowerCase())
        .filter((char) => /[\p{L}\p{N}]/u.test(char))
        .join("");
}

/** v0.8.22.98 (T57): exported for the earlier episodes' search (recent-episodic-state.ts), the same words as the long-term memories'. */
export function recallTrigrams(value: string, maxTerms = 48): string[] {
    const compact = compactSearchText(value).slice(-1200);
    const chars = Array.from(compact);
    if (chars.length < 3) return compact ? [compact] : [];
    const all: string[] = [];
    const seen = new Set<string>();
    for (let i = 0; i <= chars.length - 3; i++) {
        const term = chars.slice(i, i + 3).join("");
        if (seen.has(term)) continue;
        seen.add(term);
        all.push(term);
    }
    if (all.length <= maxTerms) return all;
    const sampled: string[] = [];
    for (let i = 0; i < maxTerms; i++) sampled.push(all[Math.floor((i * (all.length - 1)) / Math.max(1, maxTerms - 1))]!);
    return [...new Set(sampled)];
}

/**
 * v0.8.19.1 (a memory is recalled when its keyword is typed, however short the keyword and however old the memory; neither a wrong recall nor a failure to recall is acceptable): the words of the message being answered, for Keyword Recall (keywordMemoryCandidates). Every
 * trigram of that one message, none left out (recallTrigrams samples 48 of the last six messages and the purpose text, so a short
 * keyword could fall between the samples).
 */
export const KEYWORD_RECALL_MAX_CHARS = 400;
export function keywordTrigrams(value: string): string[] {
    const chars = Array.from(compactSearchText(value)).slice(-KEYWORD_RECALL_MAX_CHARS);
    const all = new Set<string>();
    for (let i = 0; i <= chars.length - 3; i++) all.add(chars.slice(i, i + 3).join(""));
    return [...all];
}
/** A trigram is a keyword's when few memories hold it: at most 3, or 3% of the memories when that is more. */
export function keywordRareLimit(memoryCount: number): number { return Math.max(3, Math.ceil(memoryCount * 0.03)); }

type MemoryRow = Record<string, unknown>;
/** v0.8.23.54 (R24/T54): the rare words of a message (how many memories hold each) and the memories holding them. */
type RareKeywordRows = { counts: Map<string, number>; rows: MemoryRow[] };
type ScoredKeywordRow = { row: MemoryRow; score: number; held: string[] };

const KEYWORD_MEMORY_SELECT = `SELECT m.id,m.memory_text,m.occurred_at,m.source_chat_id,m.source_message_start_id,m.source_message_end_id,
                   m.importance,m.confidence,
                   EXISTS(
                       SELECT 1 FROM episodic_memory_relations r
                       JOIN episodic_memories other ON other.id=CASE
                           WHEN r.source_memory_id=m.id THEN r.target_memory_id ELSE r.source_memory_id END
                       WHERE r.relation_type='contradicts'
                         AND (r.source_memory_id=m.id OR r.target_memory_id=m.id)
                         AND other.status='active'
                   ) AS has_unresolved_conflict`;

/**
 * v0.8.23.54 (R24/T54): the memories ranked by the sum of ln(1 + N / n) over the rare words they hold (equal scores: the
 * older first), the first `limit`; the oldest memory holding a rare word of the best match in place of the last when it is not among them.
 */
function rankKeywordRows(rows: readonly MemoryRow[], counts: ReadonlyMap<string, number>, total: number, limit: number): ScoredKeywordRow[] {
    const weight = new Map([...counts].map(([term, n]) => [term, Math.log(1 + total / n)] as const));
    const scored = rows.map((row) => {
        const text = compactSearchText(String(row.memory_text));
        let score = 0;
        const held: string[] = [];
        for (const [term, value] of weight) if (text.includes(term)) { score += value; held.push(term); }
        return { row, score, held };
    }).filter((item) => item.score > 0);
    if (scored.length === 0) return [];
    const when = (row: MemoryRow): string => row.occurred_at == null ? "" : String(row.occurred_at);
    scored.sort((a, b) => b.score - a.score || when(a.row).localeCompare(when(b.row)) || String(a.row.id).localeCompare(String(b.row.id)));
    const chosen = scored.slice(0, limit);
    const bestHeld = new Set(scored[0]!.held);
    const oldest = scored.filter((item) => item.held.some((term) => bestHeld.has(term))).sort((a, b) => when(a.row).localeCompare(when(b.row)) || String(a.row.id).localeCompare(String(b.row.id)))[0];
    if (oldest && !chosen.includes(oldest)) chosen[chosen.length - 1] = oldest;
    return chosen;
}

/**
 * 0.9.55.6 (R10, R13): when what a memory holds happened, as its row says (null: not known), read at the one entry of the
 * database (stored-column.ts storedTimeColumn): a value that is not a time is an error naming the database and the row.
 */
function occurredAtOf(row: { id?: unknown; occurred_at?: unknown }, file: string): string | null {
    return storedTimeColumn(row.occurred_at, file, `episodic_memories.occurred_at of ${String(row.id)}`);
}

/** v0.8.23.54 (R24/T54): a keyword candidate as the caller receives it (lexicalScore relative to the best). */
function keywordCandidate(characterId: string, row: MemoryRow, lexicalScore: number, file: string): LexicalMemoryCandidate {
    return {
        id: String(row.id), characterId, memoryText: String(row.memory_text),
        occurredAt: occurredAtOf(row, file),
        sourceChatId: row.source_chat_id == null ? null : String(row.source_chat_id),
        sourceMessageStartId: row.source_message_start_id == null ? null : String(row.source_message_start_id),
        sourceMessageEndId: row.source_message_end_id == null ? null : String(row.source_message_end_id),
        importance: row.importance == null ? null : Number(row.importance), confidence: row.confidence == null ? null : Number(row.confidence),
        hasUnresolvedConflict: Number(row.has_unresolved_conflict ?? 0) === 1, lexicalScore,
    };
}

/** v0.8.22.98 (T57): exported for the earlier episodes' search, the same score as the long-term memories'. */
export function lexicalOverlapScore(terms: readonly string[], memoryText: string): number {
    if (terms.length === 0) return 0;
    const compact = compactSearchText(memoryText);
    let matches = 0;
    for (const term of terms) if (compact.includes(term)) matches++;
    return matches === 0 ? 0 : 1 - Math.exp(-matches / 4);
}

/** v0.8.22.82: what the writing of one batch's changes of acquired identity shares (applyAcquiredIdentityChanges). */
type IdentityWrite = {
    completedAt: string;
    insertIdentity: ReturnType<DatabaseSync["prepare"]>;
    updateIdentity: ReturnType<DatabaseSync["prepare"]>;
    event: (identityId: string, operation: AcquiredIdentityChange["operation"], sourceMessageIds: string[], before: AcquiredIdentityRecord | null, after: AcquiredIdentityRecord | null, reason: string | null | undefined) => void;
};


/** v0.8.22.83 (R24: applyUserIdentityEdit, 15, by its parts): an acquired identity as the USER's edit leaves it (the statement whole; until then 1,200 characters). */
function userEditedIdentity(before: AcquiredIdentityRecord, edit: { action: "edit" | "delete"; statement?: string; confidence?: number; centrality?: number }): { statement: string; confidence: number; centrality: number; status: AcquiredIdentityRecord["status"] } {
    const statement = edit.statement === undefined ? before.statement : edit.statement.trim();
    const confidence = edit.confidence === undefined ? before.confidence : clamp01(edit.confidence, 0.5);
    const centrality = edit.centrality === undefined ? before.centrality : clamp01(edit.centrality, 0.5);
    const active = confidence >= ACQUIRED_IDENTITY_ACTIVE_CONFIDENCE && centrality >= ACQUIRED_IDENTITY_ACTIVE_CENTRALITY;
    const status: AcquiredIdentityRecord["status"] = edit.action === "delete" ? "retired" : active ? "active" : before.status === "active" ? "candidate" : before.status;
    return { statement, confidence, centrality, status };
}
/** v0.8.22.84: the statements that record a batch's memories (prepared once a batch). */
type MemoryInsertStatements = { memory: StatementSync; source: StatementSync; relation: StatementSync; supersede: StatementSync; inheritContradictions: StatementSync };

class CharacterEpisodicMemoryDatabase {
    readonly characterId: string;
    readonly dbPath: string;
    private readonly db: DatabaseSync;
    private lexicalFtsEnabled = false;

    constructor(characterId: string, rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR) {
        this.characterId = characterId;
        // Ensure the target remains a valid per-character Semantic Knowledge DB even for a character
        // created after the one-time v0.8.0 migration tool was run.
        const semantic = new SemanticKnowledgeDatabase(characterId, rootDir);
        semantic.close();
        this.dbPath = semanticKnowledgeDbPath(characterId, rootDir);
        this.db = new DatabaseSync(this.dbPath);
        this.db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;");
        // v0.8.15.40: a database that is not opened (another schema) is closed at once, so its write-ahead log is folded
        // in and the data migration tool finds it closed cleanly.
        try { this.ensureSchema(); } catch (error) { this.db.close(); throw error; }
    }

    private ensureSchema(): void {
        this.assertSemanticVersion();
        this.assertMemoryVersion();
        this.createTables();
        this.assertOwnCharacter();
        this.ensureLexicalRecallIndex();
        this.writeVersions();
    }

    /** The store's Semantic Knowledge is this version's. */
    private assertSemanticVersion(): void {
        const semanticVersion = Number((this.db.prepare("SELECT value FROM semantic_meta WHERE key='schema_version'").get() as { value?: unknown } | undefined)?.value ?? 0);
        const storeKind = String((this.db.prepare("SELECT value FROM semantic_meta WHERE key='store_kind'").get() as { value?: unknown } | undefined)?.value ?? "");
        if (semanticVersion !== SEMANTIC_KNOWLEDGE_SCHEMA_VERSION || storeKind !== "per-character-semantic-knowledge") {
            throw new Error(`Unexpected Semantic Knowledge DB for ${this.characterId}: schema=${semanticVersion}, store=${storeKind || "missing"}`);
        }
    }

    /** Long-term memory already in the store is this version's. */
    private assertMemoryVersion(): void {
        // v0.8.15.40: long-term memory of another version is not converted here (EPISODIC_MEMORY_SCHEMA_VERSION).
        if (hasTable(this.db, "episodic_memories")) {
            const stored = hasTable(this.db, "episodic_meta")
                ? (this.db.prepare("SELECT value FROM episodic_meta WHERE key='schema_version'").get() as { value?: unknown } | undefined)?.value
                : undefined;
            if (String(stored ?? "missing") !== String(EPISODIC_MEMORY_SCHEMA_VERSION)) {
                throw new Error(`The long-term memory of ${this.characterId} has schema ${String(stored ?? "missing")}; this version needs ${EPISODIC_MEMORY_SCHEMA_VERSION}. Run the data migration tool of this version first.`);
            }
        }
    }

    /** The tables of long-term memory and of acquired identities, in their present shape. */
    private createTables(): void {
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS episodic_meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS episodic_consolidation_runs (
                id TEXT PRIMARY KEY,
                schedule_date_jst TEXT NOT NULL,
                window_started_at TEXT,
                snapshot_cutoff_at TEXT,
                last_activity_at TEXT,
                prepared_at TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('prepared','empty','processing','completed','failed','cancelled')),
                completed_at TEXT,
                error TEXT,
                run_kind TEXT NOT NULL DEFAULT 'daily',
                import_label TEXT
            );
            CREATE UNIQUE INDEX IF NOT EXISTS idx_episodic_runs_schedule
                ON episodic_consolidation_runs(schedule_date_jst);
            CREATE TABLE IF NOT EXISTS episodic_memories (
                id TEXT PRIMARY KEY,
                memory_text TEXT NOT NULL,
                occurred_at TEXT,
                source_chat_id TEXT,
                source_message_start_id TEXT,
                source_message_end_id TEXT,
                importance REAL,
                confidence REAL,
                status TEXT NOT NULL CHECK(status IN ('active','superseded','deleted')),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                source_run_id TEXT,
                -- v0.8.15.40: the batch the memory was made from (with source_run_id, the key of episodic_batches).
                batch_key TEXT NOT NULL,
                extraction_model TEXT,
                memory_key TEXT,
                superseded_by_id TEXT,
                superseded_reason TEXT,
                FOREIGN KEY(source_run_id) REFERENCES episodic_consolidation_runs(id) ON DELETE RESTRICT,
                FOREIGN KEY(source_run_id, batch_key) REFERENCES episodic_batches(run_id, batch_key) ON DELETE RESTRICT,
                FOREIGN KEY(superseded_by_id) REFERENCES episodic_memories(id) ON DELETE RESTRICT
            );
            CREATE INDEX IF NOT EXISTS idx_episodic_memories_status_time ON episodic_memories(status, occurred_at);
            CREATE INDEX IF NOT EXISTS idx_episodic_memories_memory_key ON episodic_memories(status, memory_key);
            CREATE INDEX IF NOT EXISTS idx_episodic_memories_batch ON episodic_memories(source_run_id, batch_key);
            -- v0.8.15.138 (schema 4): a memory's vectors, one per kind, model and dimensions asked for (embeddingKey).
            CREATE TABLE IF NOT EXISTS episodic_memory_embeddings (
                memory_id TEXT NOT NULL,
                provider TEXT NOT NULL CHECK(provider IN ('openai','google','openai-compatible')),
                model TEXT NOT NULL,
                requested_dimensions INTEGER NOT NULL CHECK(requested_dimensions >= 0),
                dimensions INTEGER NOT NULL CHECK(dimensions > 0),
                embedding BLOB NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY(memory_id, provider, model, requested_dimensions),
                FOREIGN KEY(memory_id) REFERENCES episodic_memories(id) ON DELETE CASCADE
            );
            -- v0.8.15.143: a memory's sparse weights, one per sparse model (sparse-embedding.ts; 0 tokens allowed).
            CREATE TABLE IF NOT EXISTS episodic_memory_sparse (
                memory_id TEXT NOT NULL,
                provider TEXT NOT NULL CHECK(provider IN ('sparse')),
                model TEXT NOT NULL,
                requested_dimensions INTEGER NOT NULL CHECK(requested_dimensions >= 0),
                dimensions INTEGER NOT NULL CHECK(dimensions >= 0),
                embedding BLOB NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY(memory_id, provider, model, requested_dimensions),
                FOREIGN KEY(memory_id) REFERENCES episodic_memories(id) ON DELETE CASCADE
            );
            -- v0.8.22.84 (schema 5, Q39-A): every message a memory cites as its evidence, in conversation order (ordinal).
            CREATE TABLE IF NOT EXISTS episodic_memory_sources (
                memory_id TEXT NOT NULL,
                message_id TEXT NOT NULL,
                ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
                PRIMARY KEY(memory_id, message_id),
                FOREIGN KEY(memory_id) REFERENCES episodic_memories(id) ON DELETE RESTRICT
            );
            CREATE TABLE IF NOT EXISTS episodic_memory_relations (
                source_memory_id TEXT NOT NULL,
                target_memory_id TEXT NOT NULL,
                relation_type TEXT NOT NULL CHECK(relation_type IN ('updates','corrects','contradicts')),
                source_run_id TEXT,
                created_at TEXT NOT NULL,
                PRIMARY KEY(source_memory_id, target_memory_id, relation_type),
                FOREIGN KEY(source_memory_id) REFERENCES episodic_memories(id) ON DELETE RESTRICT,
                FOREIGN KEY(target_memory_id) REFERENCES episodic_memories(id) ON DELETE RESTRICT,
                FOREIGN KEY(source_run_id) REFERENCES episodic_consolidation_runs(id) ON DELETE RESTRICT
            );
            -- v0.8.15.40: one record per batch of a run (the batch and its transcript, formerly
            -- episodic_consolidation_batches and episodic_raw_memory_episodes). The transcript is kept from before the
            -- batch is interpreted (status 'pending'); completed_at is set when its memories are committed.
            CREATE TABLE IF NOT EXISTS episodic_batches (
                run_id TEXT NOT NULL,
                batch_key TEXT NOT NULL,
                chat_id TEXT NOT NULL,
                source_message_start_id TEXT NOT NULL,
                source_message_end_id TEXT NOT NULL,
                occurred_at_start TEXT,
                occurred_at_end TEXT,
                message_count INTEGER NOT NULL,
                transcript_json TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('pending','interpreted','policy_blocked','error')),
                interpretation_model TEXT,
                error_summary TEXT,
                memories_created INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                completed_at TEXT,
                PRIMARY KEY(run_id, batch_key),
                FOREIGN KEY(run_id) REFERENCES episodic_consolidation_runs(id) ON DELETE RESTRICT
            );
            -- T132 (0.9.16.2): the separate memory (persona.ts separateMemory) a batch is of, and so every memory made from it; a
            -- batch without a row is of the card's own memory, as every batch before.
            CREATE TABLE IF NOT EXISTS episodic_batch_memories (
                run_id TEXT NOT NULL,
                batch_key TEXT NOT NULL,
                memory TEXT NOT NULL CHECK(length(memory) > 0),
                PRIMARY KEY(run_id, batch_key),
                FOREIGN KEY(run_id, batch_key) REFERENCES episodic_batches(run_id, batch_key) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS episodic_consolidation_run_scope (
                run_id TEXT NOT NULL,
                chat_id TEXT NOT NULL,
                message_id TEXT NOT NULL,
                PRIMARY KEY(run_id, chat_id, message_id),
                FOREIGN KEY(run_id) REFERENCES episodic_consolidation_runs(id) ON DELETE RESTRICT
            );
            CREATE TABLE IF NOT EXISTS episodic_consolidation_state (
                singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
                last_consolidated_at TEXT,
                last_run_id TEXT,
                updated_at TEXT NOT NULL,
                FOREIGN KEY(last_run_id) REFERENCES episodic_consolidation_runs(id) ON DELETE RESTRICT
            );
            CREATE TABLE IF NOT EXISTS acquired_identity_meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS acquired_identities (
                id TEXT PRIMARY KEY,
                identity_key TEXT NOT NULL,
                statement TEXT NOT NULL,
                formation_mode TEXT NOT NULL CHECK(formation_mode IN ('gradual','transformative','self_reflection')),
                confidence REAL NOT NULL,
                centrality REAL NOT NULL,
                stability REAL NOT NULL,
                evidence_count INTEGER NOT NULL DEFAULT 1,
                status TEXT NOT NULL CHECK(status IN ('candidate','active','challenged','retired','superseded')),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                last_confirmed_at TEXT,
                superseded_by_id TEXT,
                retired_reason TEXT,
                FOREIGN KEY(superseded_by_id) REFERENCES acquired_identities(id) ON DELETE RESTRICT
            );
            CREATE INDEX IF NOT EXISTS idx_acquired_identity_status ON acquired_identities(status,centrality DESC,confidence DESC);
            CREATE INDEX IF NOT EXISTS idx_acquired_identity_key ON acquired_identities(identity_key,status);
            CREATE TABLE IF NOT EXISTS acquired_identity_events (
                id TEXT PRIMARY KEY,
                identity_id TEXT NOT NULL,
                operation TEXT NOT NULL CHECK(operation IN ('new','reinforce','revise','challenge','retire')),
                source_run_id TEXT,
                source_chat_id TEXT,
                source_message_ids_json TEXT NOT NULL,
                before_json TEXT,
                after_json TEXT,
                reason TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY(identity_id) REFERENCES acquired_identities(id) ON DELETE RESTRICT,
                FOREIGN KEY(source_run_id) REFERENCES episodic_consolidation_runs(id) ON DELETE RESTRICT
            );
            CREATE INDEX IF NOT EXISTS idx_acquired_identity_events_identity ON acquired_identity_events(identity_id,created_at);
            -- T132: the separate memory (persona.ts separateMemory) an acquired identity was formed in (from a batch of that memory); an
            -- identity without a row is of the card's own memory, as every identity before
            CREATE TABLE IF NOT EXISTS acquired_identity_memories (
                identity_id TEXT PRIMARY KEY,
                memory TEXT NOT NULL CHECK(length(memory) > 0),
                FOREIGN KEY(identity_id) REFERENCES acquired_identities(id) ON DELETE CASCADE
            );
        `);
    }

    /** The long-term memory in the store is this Character's. */
    private assertOwnCharacter(): void {
        const existingCharacter = (this.db.prepare("SELECT value FROM episodic_meta WHERE key='character_id'").get() as { value?: unknown } | undefined)?.value;
        if (existingCharacter != null && String(existingCharacter) !== this.characterId) {
            throw new Error(`episodic_meta character_id mismatch: expected ${this.characterId}, found ${String(existingCharacter)}`);
        }
    }

    private writeVersions(): void {
        this.db.prepare("INSERT INTO episodic_meta(key,value) VALUES('schema_version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
            .run(String(EPISODIC_MEMORY_SCHEMA_VERSION));
        this.db.prepare("INSERT INTO episodic_meta(key,value) VALUES('character_id',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
            .run(this.characterId);
        this.db.prepare("INSERT INTO acquired_identity_meta(key,value) VALUES('schema_version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
            .run(String(ACQUIRED_IDENTITY_SCHEMA_VERSION));
        this.db.prepare("INSERT INTO acquired_identity_meta(key,value) VALUES('character_id',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
            .run(this.characterId);
    }

    private ensureLexicalRecallIndex(): void {
        try {
            this.db.exec(`
                CREATE VIRTUAL TABLE IF NOT EXISTS episodic_memories_fts
                USING fts5(id UNINDEXED, memory_text, tokenize='trigram');

                CREATE TRIGGER IF NOT EXISTS episodic_memories_fts_ai
                AFTER INSERT ON episodic_memories WHEN new.status = 'active'
                BEGIN
                    INSERT INTO episodic_memories_fts(id, memory_text)
                    VALUES(new.id, new.memory_text);
                END;

                CREATE TRIGGER IF NOT EXISTS episodic_memories_fts_ad
                AFTER DELETE ON episodic_memories
                BEGIN
                    DELETE FROM episodic_memories_fts WHERE id = old.id;
                END;

                CREATE TRIGGER IF NOT EXISTS episodic_memories_fts_au
                AFTER UPDATE ON episodic_memories
                BEGIN
                    DELETE FROM episodic_memories_fts WHERE id = old.id;
                    INSERT INTO episodic_memories_fts(id, memory_text)
                    SELECT new.id, new.memory_text WHERE new.status = 'active';
                END;
            `);
            this.db.prepare("INSERT INTO episodic_meta(key,value) VALUES('lexical_fts_version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
                .run(String(EPISODIC_LEXICAL_FTS_VERSION));
            this.lexicalFtsEnabled = true;
        } catch (error) {
            this.lexicalFtsEnabled = false;
            console.warn(`[LongMemory] SQLite trigram FTS unavailable; lexical recall uses bounded scan: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    schemaVersion(): number { return EPISODIC_MEMORY_SCHEMA_VERSION; }

    latestRun(): ConsolidationRun | null {
        const row = this.db.prepare("SELECT * FROM episodic_consolidation_runs ORDER BY schedule_date_jst DESC, prepared_at DESC LIMIT 1").get() as Record<string, unknown> | undefined;
        return row ? rowToRun(row) : null;
    }

    latestHandledScheduleDate(): string | null {
        const row = this.db.prepare("SELECT schedule_date_jst FROM episodic_consolidation_runs WHERE run_kind='daily' ORDER BY schedule_date_jst DESC LIMIT 1").get() as { schedule_date_jst?: unknown } | undefined;
        return row?.schedule_date_jst == null ? null : String(row.schedule_date_jst);
    }

    latestSnapshotCutoff(): string | null {
        const row = this.db.prepare("SELECT snapshot_cutoff_at FROM episodic_consolidation_runs WHERE run_kind='daily' AND snapshot_cutoff_at IS NOT NULL ORDER BY schedule_date_jst DESC, prepared_at DESC LIMIT 1").get() as { snapshot_cutoff_at?: unknown } | undefined;
        return row?.snapshot_cutoff_at == null ? null : String(row.snapshot_cutoff_at);
    }

    /**
     * v0.8.19.39: how far the conversation has been taken into Long-term Memory: the cutoff of the newest daily run that has
     * ended (completed, or empty: nothing new). A run prepared, processing or failed has not taken its window in yet.
     */
    extractedThrough(): string | null {
        const row = this.db.prepare("SELECT snapshot_cutoff_at FROM episodic_consolidation_runs WHERE run_kind='daily' AND status IN ('completed','empty') AND snapshot_cutoff_at IS NOT NULL ORDER BY schedule_date_jst DESC, prepared_at DESC LIMIT 1").get() as { snapshot_cutoff_at?: unknown } | undefined;
        return row?.snapshot_cutoff_at == null ? null : String(row.snapshot_cutoff_at);
    }

    recordRunWithId(id: string, input: Parameters<LongTermMemoryWriteStore["recordRun"]>[0]): ConsolidationRun {
        const existing = this.db.prepare("SELECT * FROM episodic_consolidation_runs WHERE schedule_date_jst=?").get(input.scheduleDateJst) as Record<string, unknown> | undefined;
        if (existing) return rowToRun(existing);
        this.db.prepare(`INSERT INTO episodic_consolidation_runs(
            id,schedule_date_jst,window_started_at,snapshot_cutoff_at,last_activity_at,prepared_at,status,completed_at,error,run_kind,import_label
        ) VALUES(?,?,?,?,?,?,?,NULL,NULL,'daily',NULL)`).run(
            id, input.scheduleDateJst, input.windowStartedAt, input.snapshotCutoffAt, input.lastActivityAt, input.preparedAt, input.status,
        );
        return this.runById(id)!;
    }

    recordImportRunWithId(id: string, input: {
        chatId: string;
        messageIds: string[];
        earliestAt: string;
        latestAt: string;
        importLabel: string;
        preparedAt: string;
        /** v0.8.13.7: makes the run its own (a re-extraction after a memory edit repeats an earlier message set). */
        keySalt?: string;
    }): ConsolidationRun {
        const uniqueIds = [...new Set(input.messageIds.map((value) => String(value).trim()).filter(Boolean))].sort();
        if (uniqueIds.length === 0) throw new Error("Historical import run requires at least one message ID.");
        const importKey = createHash("sha256")
            .update(input.chatId)
            .update("\0")
            .update(uniqueIds.join("\n"))
            .update(input.keySalt ? `\0${input.keySalt}` : "")
            .digest("hex")
            .slice(0, 24);
        const scheduleKey = `import:${importKey}`;
        const existing = this.db.prepare("SELECT * FROM episodic_consolidation_runs WHERE schedule_date_jst=?").get(scheduleKey) as Record<string, unknown> | undefined;
        if (existing) return rowToRun(existing);

        this.db.exec("BEGIN IMMEDIATE");
        try {
            this.db.prepare(`INSERT INTO episodic_consolidation_runs(
                id,schedule_date_jst,window_started_at,snapshot_cutoff_at,last_activity_at,prepared_at,status,completed_at,error,run_kind,import_label
            ) VALUES(?,?,?,?,?,?,'prepared',NULL,NULL,'import',?)`).run(
                id, scheduleKey, input.earliestAt, input.latestAt, input.latestAt, input.preparedAt, input.importLabel,
            );
            const insertScope = this.db.prepare(`INSERT INTO episodic_consolidation_run_scope(run_id,chat_id,message_id) VALUES(?,?,?)`);
            for (const messageId of uniqueIds) insertScope.run(id, input.chatId, messageId);
            this.db.exec("COMMIT");
        } catch (error) {
            try { this.db.exec("ROLLBACK"); } catch { /* ignore rollback failure */ }
            throw error;
        }
        return this.runById(id)!;
    }

    /**
     * v0.8.13.7: the USER edited or deleted messages of the Character's Complete Memory (chat-edits.ts). The memories made
     * from the batches that held them are no longer its memories (status 'deleted'; what they had superseded is the earlier view
     * of the memory that stays, or active again: undoMemoriesOfEdit), the batches' raw transcripts follow the edit, and the batches are extracted again from the edited record
     * (an import run over their remaining messages). Its saved Active Context is dropped (it is rebuilt).
     */
    invalidateEditedMessages(input: MessagesEdit): { memories: number; reextract: number } {
        const reextract = new Set<string>();
        const invalidated = new Set<string>();
        this.db.exec("BEGIN IMMEDIATE");
        try {
            // v0.8.15.40: the batches of the chat; a batch's memories are those with its key (episodic_memories.batch_key).
            const batches = this.db.prepare(`SELECT run_id,batch_key,transcript_json,${REFUSED_BATCH} AS refused FROM episodic_batches WHERE chat_id=?`).all(input.chatId) as EditedBatchRow[];
            for (const batch of batches) {
                const followed = this.followEditInBatch(batch, input);
                for (const id of followed.memories) invalidated.add(id);
                for (const id of followed.reextract) reextract.add(id);
            }
            for (const id of input.addedIds ?? []) if (input.remembered.has(id)) reextract.add(id);
            this.undoMemoriesOfEdit(invalidated, input.now);
            this.db.exec("COMMIT");
        } catch (error) {
            try { this.db.exec("ROLLBACK"); } catch { /* ignore rollback failure */ }
            throw error;
        }
        if (reextract.size) this.recordEditImport(input, reextract);
        return { memories: invalidated.size, reextract: reextract.size };
    }

    /** v0.8.22.92 (R24): the import run (memory-edit) that takes the edited messages in again. */
    private recordEditImport(input: MessagesEdit, reextract: ReadonlySet<string>): void {
        const times = [...reextract].map((id) => input.remembered.get(id)!.timestamp).sort();
        this.recordImportRunWithId(input.runId, {
            chatId: input.chatId, messageIds: [...reextract], earliestAt: times[0]!, latestAt: times.at(-1)!,
            // importLabel = MEMORY_EDIT_IMPORT_LABEL (long-term-memory-extractor.ts).
            importLabel: "memory-edit", preparedAt: input.now, keySalt: input.runId,
        });
    }

    /**
     * v0.8.22.92 (R24: invalidateEditedMessages, 18, by its parts): one batch of the edited chat: nothing when the edit touches none
     * of its messages; else its memories (to be undone), its transcript made to follow the edit, and its messages to be taken in again.
     * v0.8.22.92 (T76; R16, R27): a refused batch is tried again from its edited conversation (its messages are not also taken in
     * again: twice the memories of them); one with no message left has nothing more to do.
     */
    private followEditInBatch(batch: EditedBatchRow, input: MessagesEdit): { memories: string[]; reextract: string[] } {
        const rewritten = (id: string) => input.editedIds.has(id) || Boolean(input.addedIds?.has(id));
        const transcript = transcriptMessages(`${batch.run_id}/${batch.batch_key}`, batch.transcript_json);
        const ids = transcript.map((entry) => entry.id);
        if (!ids.some((id) => rewritten(id) || input.deletedIds.has(id))) return { memories: [], reextract: [] };
        const memories = (this.db.prepare("SELECT id FROM episodic_memories WHERE source_run_id=? AND batch_key=? AND status!='deleted'").all(batch.run_id, batch.batch_key) as Array<{ id: string }>).map((memory) => memory.id);
        const scrubbed = transcript.filter((entry) => !input.deletedIds.has(entry.id)).map((entry) =>
            rewritten(entry.id) && input.remembered.has(entry.id) ? { ...entry, content: input.remembered.get(entry.id)!.content } : entry);
        this.db.prepare("UPDATE episodic_batches SET transcript_json=?,message_count=?,updated_at=? WHERE run_id=? AND batch_key=?").run(JSON.stringify(scrubbed), scrubbed.length, input.now, batch.run_id, batch.batch_key);
        if (batch.refused) {
            if (!scrubbed.length) this.db.prepare("UPDATE episodic_batches SET status='interpreted',updated_at=? WHERE run_id=? AND batch_key=?").run(input.now, batch.run_id, batch.batch_key);
            return { memories, reextract: [] };
        }
        return { memories, reextract: ids.filter((id) => !input.deletedIds.has(id) && input.remembered.has(id)) };
    }

    /**
     * v0.8.22.92 (R24): the memories of the edited batches undone (deleted), and the saved Active Context dropped (0.9.56: with the sets put away by view). What an undone
     * memory had superseded is active again only when no newer view of it stays. 0.9.12.8 (T223, the audit's A112-01): when the
     * undone memory had itself been replaced by a memory that stays, what it had superseded is that memory's earlier view (A -> B -> C
     * with B undone: A stays C's earlier view, never current beside C).
     */
    private undoMemoriesOfEdit(invalidated: ReadonlySet<string>, now: string): void {
        const read = this.db.prepare("SELECT status,superseded_by_id FROM episodic_memories WHERE id=?");
        const heirs = new Map([...invalidated].map((id) => [id, this.viewAfterUndone(id, invalidated, read)]));
        const markDeleted = this.db.prepare("UPDATE episodic_memories SET status='deleted',updated_at=? WHERE id=?");
        for (const id of invalidated) markDeleted.run(now, id);
        const restore = this.db.prepare("UPDATE episodic_memories SET status='active',superseded_by_id=NULL,superseded_reason=NULL,updated_at=? WHERE superseded_by_id=? AND status='superseded'");
        const passOn = this.db.prepare("UPDATE episodic_memories SET superseded_by_id=?,updated_at=? WHERE superseded_by_id=? AND status='superseded'");
        for (const [id, heir] of heirs) if (heir) passOn.run(heir, now, id); else restore.run(now, id);
        if (hasTable(this.db, "active_context_latest")) this.db.exec("DELETE FROM active_context_latest");
        // 0.9.56 (T47): and the sets of interests put away by view (they may hold an undone memory, as the Active Context)
        if (hasTable(this.db, VIEW_SETS)) this.db.exec(`DELETE FROM ${VIEW_SETS}`);
    }

    /**
     * 0.9.12.8 (T223): the memory that replaced this one and stays (the first in its chain of replacements not undone), or null when
     * it was not replaced (it is not superseded) or every memory after it is undone. The chain is followed to the current memory at
     * its end. R10: a chain that names no memory, a memory not there, one deleted before (not undone now), or comes back to itself is
     * an error of stored data (the database and the memory), never a memory to make current again or to hang an earlier view on.
     */
    private viewAfterUndone(id: string, undone: ReadonlySet<string>, read: StatementSync): string | null {
        const seen = new Set<string>([id]);
        let heir: string | null = null;
        for (let at = id; ;) {
            const by = this.replacementInChain(at, undone, read);
            if (!by) return heir;
            if (seen.has(by)) throw new StoredDataError(this.dbPath, `episodic_memories ${at}: its replacements come back to ${by}`);
            seen.add(by);
            if (!undone.has(by)) heir ??= by;
            at = by;
        }
    }

    /** 0.9.12.8 (T223, R10): the memory that replaced this one in a chain (null: it is current), read as viewAfterUndone says. */
    private replacementInChain(at: string, undone: ReadonlySet<string>, read: StatementSync): string | null {
        const row = read.get(at) as { status?: unknown; superseded_by_id?: unknown } | undefined;
        if (!row) throw new StoredDataError(this.dbPath, `episodic_memories ${at} is not there (a memory replaced by it names it)`);
        if (row.status === "deleted" && !undone.has(at)) throw new StoredDataError(this.dbPath, `episodic_memories ${at} replaces a memory but was deleted before`);
        if (row.status !== "superseded") return null;
        const by = row.superseded_by_id;
        if (typeof by !== "string" || !by) throw new StoredDataError(this.dbPath, `episodic_memories ${at} is superseded by no memory`);
        return by;
    }

    runMessageScope(runId: string): Map<string, Set<string>> {
        const rows = this.db.prepare("SELECT chat_id,message_id FROM episodic_consolidation_run_scope WHERE run_id=? ORDER BY chat_id,message_id").all(runId) as Array<{ chat_id?: unknown; message_id?: unknown }>;
        const result = new Map<string, Set<string>>();
        for (const row of rows) {
            const chatId = String(row.chat_id ?? "");
            const messageId = String(row.message_id ?? "");
            if (!chatId || !messageId) continue;
            const ids = result.get(chatId) ?? new Set<string>();
            ids.add(messageId);
            result.set(chatId, ids);
        }
        return result;
    }

    runById(id: string): ConsolidationRun | null {
        const row = this.db.prepare("SELECT * FROM episodic_consolidation_runs WHERE id=?").get(id) as Record<string, unknown> | undefined;
        return row ? rowToRun(row) : null;
    }

    nextPendingRun(): ConsolidationRun | null {
        const row = this.db.prepare(`SELECT * FROM episodic_consolidation_runs WHERE status IN ('prepared','failed')
            ORDER BY CASE WHEN run_kind='import' THEN 0 ELSE 1 END, prepared_at ASC, schedule_date_jst ASC LIMIT 1`).get() as Record<string, unknown> | undefined;
        return row ? rowToRun(row) : null;
    }

    recoverInterruptedRuns(): number {
        const result = this.db.prepare("UPDATE episodic_consolidation_runs SET status='prepared', error='Recovered after application restart during extraction.' WHERE status='processing'").run();
        return Number(result.changes ?? 0);
    }
    markRunProcessing(id: string): void { this.db.prepare("UPDATE episodic_consolidation_runs SET status='processing',completed_at=NULL,error=NULL WHERE id=?").run(id); }
    markRunPrepared(id: string, note: string | null = null): void { this.db.prepare("UPDATE episodic_consolidation_runs SET status='prepared',completed_at=NULL,error=? WHERE id=?").run(note, id); }
    markRunCompleted(id: string, completedAt: string): void { this.db.prepare("UPDATE episodic_consolidation_runs SET status='completed',completed_at=?,error=NULL WHERE id=?").run(completedAt, id); }
    markRunFailed(id: string, error: string): void { this.db.prepare("UPDATE episodic_consolidation_runs SET status='failed',completed_at=NULL,error=? WHERE id=?").run(error, id); } // v0.8.23.4.2 (T87, R27): every failure, whole (until then cut at 4,000 characters)

    /** v0.8.22.81 (R16): the state as read once (the boundary after sleep asks for it at every reply); read again after a new mark. */
    private keptState: CharacterConsolidationState | null | undefined;

    characterState(): CharacterConsolidationState | null {
        if (this.keptState === undefined) this.keptState = this.readCharacterState();
        return this.keptState;
    }

    private readCharacterState(): CharacterConsolidationState | null {
        const row = this.db.prepare("SELECT last_consolidated_at,last_run_id,updated_at FROM episodic_consolidation_state WHERE singleton=1").get() as Record<string, unknown> | undefined;
        if (!row) return null;
        // v0.8.22.81 (R10): the end it was consolidated through bounds the Short-term Memory (sleep-boundary.ts): a value that is
        // not a time is the error of stored data, not "no boundary"
        const at = row.last_consolidated_at;
        return {
            characterId: this.characterId,
            lastConsolidatedAt: storedTimeColumn(at, this.dbPath, `episodic_consolidation_state.last_consolidated_at of ${this.characterId}`),
            lastRunId: row.last_run_id == null ? null : String(row.last_run_id),
            updatedAt: String(row.updated_at),
        };
    }

    markCharacterConsolidated(cutoffAt: string, runId: string, updatedAt: string): void {
        const current = this.characterState();
        if (current?.lastConsolidatedAt) {
            const currentTime = new Date(current.lastConsolidatedAt).getTime();
            const nextTime = new Date(cutoffAt).getTime();
            if (Number.isFinite(currentTime) && Number.isFinite(nextTime) && currentTime >= nextTime) return;
        }
        this.db.prepare(`INSERT INTO episodic_consolidation_state(singleton,last_consolidated_at,last_run_id,updated_at)
            VALUES(1,?,?,?) ON CONFLICT(singleton) DO UPDATE SET
            last_consolidated_at=excluded.last_consolidated_at,last_run_id=excluded.last_run_id,updated_at=excluded.updated_at`)
            .run(cutoffAt, runId, updatedAt);
        this.keptState = undefined; // read again (v0.8.22.81)
    }

    /** v0.8.15.40: the batch's record in episodic_batches (kept once per run and batch key); returns its batch key. */
    ensureRawEpisode(input: RawMemoryEpisodeInsert): string {
        this.insertBatch(input, { status: "pending", model: null, errorSummary: null, updatedAt: input.createdAt, completedAt: null });
        return input.batchKey;
    }

    /** v0.8.22.92 (T76, R13: the one shape of a batch's row): a batch's record, kept once per run and key (false: one was there already). */
    private insertBatch(input: Omit<RawMemoryEpisodeInsert, "characterId">, state: { status: RawEpisodeInterpretationStatus; model: string | null; errorSummary: string | null; updatedAt: string; completedAt: string | null }): boolean {
        const kept = this.insertBatchRow(input, state);
        // T132 (0.9.16.2): with the batch, the separate memory it is of (none: the card's own)
        if (kept && input.memory) this.db.prepare("INSERT INTO episodic_batch_memories(run_id,batch_key,memory) VALUES(?,?,?)").run(input.runId, input.batchKey, input.memory);
        return kept;
    }

    private insertBatchRow(input: Omit<RawMemoryEpisodeInsert, "characterId">, state: { status: RawEpisodeInterpretationStatus; model: string | null; errorSummary: string | null; updatedAt: string; completedAt: string | null }): boolean {
        return Number(this.db.prepare(`INSERT INTO episodic_batches(
            run_id,batch_key,chat_id,source_message_start_id,source_message_end_id,occurred_at_start,occurred_at_end,
            message_count,transcript_json,status,interpretation_model,error_summary,memories_created,created_at,updated_at,completed_at
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?) ON CONFLICT(run_id,batch_key) DO NOTHING`).run(
            input.runId, input.batchKey, input.chatId, input.sourceMessageStartId, input.sourceMessageEndId,
            input.occurredAtStart, input.occurredAtEnd, input.messageCount, input.transcriptJson, state.status, state.model, state.errorSummary,
            input.createdAt, state.updatedAt, state.completedAt,
        ).changes) === 1;
    }

    markRawEpisodeInterpretation(input: { runId: string; batchKey: string; status: RawEpisodeInterpretationStatus; model?: string | null; errorSummary?: string | null; updatedAt: string }): void {
        this.db.prepare(`UPDATE episodic_batches SET status=?,interpretation_model=?,error_summary=?,updated_at=? WHERE run_id=? AND batch_key=?`)
            .run(input.status, input.model ?? null, input.errorSummary ?? null, input.updatedAt, input.runId, input.batchKey);
    }

    rawEpisodeCount(): number {
        const row = this.db.prepare("SELECT COUNT(*) AS count FROM episodic_batches").get() as { count?: unknown } | undefined;
        return Number(row?.count ?? 0);
    }

    /**
     * v0.8.15.39: the original conversation of an active memory, read from the transcript the memory was made from.
     * v0.8.15.40: the transcript is the one of its batch (the key of episodic_batches). Edits made in Heaven's Door are in
     * it: an edited or deleted message is changed in the transcript, and an added message makes the memories around it be
     * made again from a new transcript. v0.8.22.84 (Q39-A): the messages it cites as its evidence, all of them, in the
     * transcript's order (until 0.8.22.83 everything from its first source message to its last). Null when there is no such
     * active memory. A memory without its batch or without evidence, a transcript that is not readable or one that does not
     * hold every message it cites is an error.
     */
    memoryOriginal(memoryId: string): StoredMessage[] | null {
        const memory = this.db.prepare(`SELECT source_run_id AS run, batch_key AS batch FROM episodic_memories WHERE id=? AND status='active'`)
            .get(memoryId) as { run?: unknown; batch?: unknown } | undefined;
        if (!memory) return null;
        if (typeof memory.run !== "string" || typeof memory.batch !== "string") throw new Error(`Memory ${memoryId} has no batch`);
        const label = `${memory.run}/${memory.batch}`;
        const cited = new Set((this.db.prepare("SELECT message_id FROM episodic_memory_sources WHERE memory_id=? ORDER BY ordinal").all(memoryId) as Array<{ message_id: string }>).map((row) => row.message_id));
        if (cited.size === 0) throw new Error(`Memory ${memoryId} of batch ${label} cites no message`);
        const batch = this.db.prepare("SELECT transcript_json FROM episodic_batches WHERE run_id=? AND batch_key=?")
            .get(memory.run, memory.batch) as { transcript_json: string } | undefined;
        if (!batch) throw new Error(`Batch ${label} of memory ${memoryId} is not recorded`);
        const original = transcriptMessages(label, batch.transcript_json).filter((message) => cited.has(message.id));
        if (original.length !== cited.size) throw new Error(`Transcript ${label} does not hold the source messages of memory ${memoryId}`);
        return original;
    }
    /** v0.8.22.92 (T76): the batches refused (REFUSED_BATCH: to be tried again) and those that failed (an error not kept refused). */
    rawEpisodeCounts(): { refused: number; failed: number } {
        const row = this.db.prepare(`SELECT COALESCE(SUM(${REFUSED_BATCH}),0) AS refused, COALESCE(SUM(status='error' AND completed_at IS NULL),0) AS failed FROM episodic_batches`).get() as { refused: number; failed: number };
        return { refused: Number(row.refused), failed: Number(row.failed) };
    }
    /**
     * v0.8.22.90 (T65, Q33-A): the batches every model refused, oldest first, with their messages (as they were kept), to be tried
     * again; with them one whose try again stopped before it was kept refused again (an error on a completed batch: R27).
     * v0.8.22.92 (T76): only those of a completed run (a run not done yet, one stopped by a conversation or one that failed, goes on
     * from where it stopped with its own batches: they are not cut or done under it from here first).
     */
    blockedBatches(): Array<{ runId: string; batchKey: string; chatId: string; messages: StoredMessage[]; memory?: string }> {
        const rows = this.db.prepare(`SELECT b.run_id,b.batch_key,b.chat_id,b.transcript_json,h.memory FROM episodic_batches b
            LEFT JOIN episodic_batch_memories h ON h.run_id=b.run_id AND h.batch_key=b.batch_key
            WHERE ${REFUSED_BATCH} AND b.run_id IN (SELECT id FROM episodic_consolidation_runs WHERE status='completed') ORDER BY b.occurred_at_start, b.run_id, b.batch_key`)
            .all() as Array<{ run_id: string; batch_key: string; chat_id: string; transcript_json: string; memory: string | null }>;
        // T132 (0.9.16.2): a batch tried again is of the memory it was of
        return rows.map((row) => ({ runId: row.run_id, batchKey: row.batch_key, chatId: row.chat_id, messages: transcriptMessages(`${row.run_id}/${row.batch_key}`, row.transcript_json), ...(row.memory ? { memory: row.memory } : {}) }));
    }

    /**
     * v0.8.22.90 (T65, R15; R27): a refused batch too large for the model now, cut in one step into refused parts that fit (each
     * kept with its own messages under the same run, the whole taken out only with its parts in place).
     */
    splitBlockedBatch(runId: string, batchKey: string, parts: ReadonlyArray<{ batchKey: string; messages: readonly StoredMessage[]; transcriptJson: string }>, at: string): void {
        this.db.exec("BEGIN IMMEDIATE");
        try {
            const whole = this.db.prepare(`SELECT b.chat_id,b.error_summary,b.interpretation_model,b.created_at,h.memory FROM episodic_batches b
                LEFT JOIN episodic_batch_memories h ON h.run_id=b.run_id AND h.batch_key=b.batch_key WHERE b.run_id=? AND b.batch_key=?`).get(runId, batchKey) as { chat_id: string; error_summary: string | null; interpretation_model: string | null; created_at: string; memory: string | null } | undefined;
            if (!whole) throw new Error(`Batch ${runId}/${batchKey} has no transcript record`);
            for (const part of parts) {
                const first = part.messages[0]!, last = part.messages.at(-1)!;
                const kept = this.insertBatch({ runId, batchKey: part.batchKey, chatId: whole.chat_id, sourceMessageStartId: first.id, sourceMessageEndId: last.id,
                    occurredAtStart: first.timestamp, occurredAtEnd: last.timestamp, messageCount: part.messages.length, transcriptJson: part.transcriptJson, createdAt: whole.created_at,
                    ...(whole.memory ? { memory: whole.memory } : {}) }, // T132 (0.9.16.2): each part of the memory the whole was of
                { status: "policy_blocked", model: whole.interpretation_model, errorSummary: whole.error_summary, updatedAt: at, completedAt: at });
                if (!kept) throw new Error(`Batch ${runId}/${part.batchKey} is there already; ${batchKey} is not cut`);
            }
            this.db.prepare("DELETE FROM episodic_batches WHERE run_id=? AND batch_key=?").run(runId, batchKey);
            this.db.exec("COMMIT");
        } catch (error) {
            try { this.db.exec("ROLLBACK"); } catch { /* preserve original error */ }
            throw error;
        }
    }

    /** v0.8.22.90 (T65): a batch tried again that the try did not complete (another failure) kept refused, to be tried again the next night. */
    keepBlockedIfNotDone(runId: string, batchKey: string, at: string): void {
        this.db.prepare("UPDATE episodic_batches SET status='policy_blocked',updated_at=? WHERE run_id=? AND batch_key=? AND status NOT IN ('interpreted','policy_blocked')").run(at, runId, batchKey);
    }

    /**
     * v0.8.22.92 (T76): the messages of the run's completed batches (done, or refused and kept to be tried again). A run that goes on
     * from where it stopped leaves them out, however its batches are made again (until 0.8.22.91 the completed batch keys: a run
     * whose batches came out otherwise, its episodes having changed, interpreted the same messages again).
     */
    completedMessageIds(runId: string): Set<string> {
        const rows = this.db.prepare("SELECT batch_key,transcript_json FROM episodic_batches WHERE run_id=? AND completed_at IS NOT NULL").all(runId) as Array<{ batch_key: string; transcript_json: string }>;
        return new Set(rows.flatMap((row) => transcriptMessages(`${runId}/${row.batch_key}`, row.transcript_json).map((message) => message.id)));
    }

    /**
     * T35 (0.9.12): the current view of a memory (memory-correction.ts correctionStep): the memory itself while it is active, or
     * the active memory that replaced it (following superseded_by_id); null when there is none (no such memory, or deleted).
     */
    private currentViewOf(memoryId: string): CorrectionTarget | null {
        const row = this.db.prepare(`WITH RECURSIVE forward(id, status, next, depth) AS (
                SELECT id, status, superseded_by_id, 0 FROM episodic_memories WHERE id=?
                UNION
                SELECT m.id, m.status, m.superseded_by_id, forward.depth + 1 FROM episodic_memories m JOIN forward ON m.id = forward.next WHERE forward.status='superseded'
            )
            SELECT forward.id, forward.depth, m.occurred_at FROM forward JOIN episodic_memories m ON m.id = forward.id WHERE forward.status='active' LIMIT 1`)
            .get(memoryId) as { id: unknown; depth: unknown; occurred_at: unknown } | undefined;
        return row ? { id: String(row.id), occurredAt: occurredAtOf(row, this.dbPath), current: Number(row.depth) === 0 } : null;
    }

    /**
     * The active memories among `memoryIds` (all of them: the GPT audit of 0.9.45, A45-01: they were cut at 128, and the memories of
     * the topic in front after the traced ones were never read). They are read IDS_PER_READ at a time, the size of one statement.
     */
    /**
     * T132 (0.9.16.2): the memory a recall reads: the one `readingMemory` names while it reads, else the memory of the persona unit in
     * front now (character.ts frontMemoryOf; undefined: the card's own, which the card and every shared unit read).
     */
    private reading: { memory: string | undefined } | null = null;
    private heldHere(alias: string): string {
        // a night's batch reads its own memory alone; a recall, the memories the unit in front reads (one way, outside memory: T132)
        const live = liveMemoriesOf(this.characterId as CharacterId); // R27: a memory the card no longer lists is the card's own again
        return this.reading ? heldByMemorySql(alias, this.reading.memory, live) : heldByMemoriesSql(alias, frontReadsOf(this.characterId as CharacterId), live);
    }
    private memoryHere(): string | undefined {
        return this.reading ? this.reading.memory : frontMemoryOf(this.characterId as CharacterId);
    }
    /** T132 (0.9.16.2): `read` done reading the long-term memories of `memory` (a night's batch: the memory it is of). */
    readingMemory<T>(memory: string | undefined, read: () => T): T {
        const before = this.reading;
        this.reading = { memory };
        try { return read(); } finally { this.reading = before; }
    }

    activeMemoriesByIds(memoryIds: readonly string[]): ActiveMemoryLookup[] {
        const ids = [...new Set(memoryIds)]; // an empty id is no memory's: it finds nothing
        const found: ActiveMemoryLookup[] = [];
        for (let start = 0; start < ids.length; start += IDS_PER_READ) found.push(...this.activeMemoriesAmong(ids.slice(start, start + IDS_PER_READ)));
        return found;
    }

    /** The active memories among `ids` (IDS_PER_READ at most), in one statement. */
    private activeMemoriesAmong(ids: readonly string[]): ActiveMemoryLookup[] {
        const placeholders = ids.map(() => "?").join(",");
        const rows = this.db.prepare(`SELECT m.id,m.memory_text,m.occurred_at,m.source_chat_id,m.source_message_start_id,m.source_message_end_id,
            m.importance,m.confidence,EXISTS(SELECT 1 FROM episodic_memory_relations r JOIN episodic_memories other ON other.id=CASE WHEN r.source_memory_id=m.id THEN r.target_memory_id ELSE r.source_memory_id END
            WHERE r.relation_type='contradicts' AND (r.source_memory_id=m.id OR r.target_memory_id=m.id) AND other.status='active') AS has_unresolved_conflict
            FROM episodic_memories m WHERE m.status='active' AND ${this.heldHere("m")} AND m.id IN (${placeholders})`).all(...ids) as Array<Record<string, unknown>>;
        return rows.map((row) => ({
            id: String(row.id), characterId: this.characterId, memoryText: String(row.memory_text),
            occurredAt: occurredAtOf(row, this.dbPath),
            sourceChatId: row.source_chat_id == null ? null : String(row.source_chat_id),
            sourceMessageStartId: row.source_message_start_id == null ? null : String(row.source_message_start_id),
            sourceMessageEndId: row.source_message_end_id == null ? null : String(row.source_message_end_id),
            importance: row.importance == null ? null : Number(row.importance), confidence: row.confidence == null ? null : Number(row.confidence),
            hasUnresolvedConflict: Number(row.has_unresolved_conflict ?? 0) === 1,
        }));
    }

    /** T35: each current memory's earlier views (the memories it replaced, and those they replaced), the newest first (memory-correction.ts). */
    earlierViews(memoryIds: readonly string[]): Map<string, EarlierView[]> {
        const ids = [...new Set(memoryIds)];
        if (ids.length === 0) return new Map();
        return earlierViewsOfRows(this.db.prepare(earlierViewChainSql(ids.length)).all(...ids) as EarlierViewRow[], this.dbPath);
    }

    private activeMemoryByKey(memoryKey: string): { id: string; memoryText: string; occurredAt: string | null } | null {
        const row = this.db.prepare(`SELECT id,memory_text,occurred_at FROM episodic_memories WHERE status='active' AND ${this.heldHere("episodic_memories")} AND memory_key=? ORDER BY created_at ASC,id ASC LIMIT 1`)
            .get(memoryKey) as { id?: unknown; memory_text?: unknown; occurred_at?: unknown } | undefined;
        return row?.id ? { id: String(row.id), memoryText: String(row.memory_text ?? ""), occurredAt: occurredAtOf(row, this.dbPath) } : null;
    }
    private isNearTimeExactDuplicate(existing: { occurredAt: string | null }, incomingOccurredAt: string): boolean {
        if (!existing.occurredAt) return true;
        const a = new Date(existing.occurredAt).getTime();
        const b = new Date(incomingOccurredAt).getTime();
        return !Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) <= EXACT_DUPLICATE_GUARD_MS;
    }

    /** T132: those of the memory read now (memoryHere: a night's batch's, else the persona unit in front's). */
    acquiredIdentities(includeInactive = false): AcquiredIdentityRecord[] {
        const mine = identityOfMemorySql("acquired_identities", this.memoryHere(), liveMemoriesOf(this.characterId as CharacterId));
        const where = includeInactive ? `WHERE ${mine}` : `WHERE status IN ('candidate','active','challenged') AND ${mine}`;
        const rows = this.db.prepare(`SELECT * FROM acquired_identities ${where} ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'candidate' THEN 1 WHEN 'challenged' THEN 2 ELSE 3 END, centrality DESC, confidence DESC, updated_at DESC`).all() as Array<Record<string, unknown>>;
        return rows.map((row) => rowToAcquiredIdentity(this.characterId, row));
    }

    private acquiredIdentityById(id: string): AcquiredIdentityRecord | null {
        const row = this.db.prepare("SELECT * FROM acquired_identities WHERE id=?").get(id) as Record<string, unknown> | undefined;
        return row ? rowToAcquiredIdentity(this.characterId, row) : null;
    }

    private liveAcquiredIdentityByKey(key: string): AcquiredIdentityRecord | null {
        const row = this.db.prepare(`SELECT * FROM acquired_identities WHERE identity_key=? AND status IN ('candidate','active','challenged') AND ${identityOfMemorySql("acquired_identities", this.memoryHere(), liveMemoriesOf(this.characterId as CharacterId))} ORDER BY updated_at DESC LIMIT 1`).get(key) as Record<string, unknown> | undefined;
        return row ? rowToAcquiredIdentity(this.characterId, row) : null;
    }

    private acquiredIdentityEvidenceAlreadySeen(identityId: string, sourceMessageIds: readonly string[]): boolean {
        if (sourceMessageIds.length === 0) return true;
        const rows = this.db.prepare("SELECT id,source_message_ids_json FROM acquired_identity_events WHERE identity_id=? ORDER BY created_at").all(identityId) as Array<{ id: string; source_message_ids_json?: unknown }>;
        // v0.8.22.34 (R10): the list as it is written; one that cannot be read is an error (it was passed over, and the
        // messages it named counted as not seen: the same evidence could be counted twice).
        const seen = new Set(rows.flatMap((row) => requiredColumn(row.source_message_ids_json, `acquired_identity_events.source_message_ids_json of ${row.id}`, storedStrings)));
        return sourceMessageIds.every((id) => seen.has(id));
    }

    /**
     * v0.8.13.8: the USER's direct edit of an Acquired Identity (Heaven's Door, memory-edits.ts): the statement and / or
     * confidence / centrality are changed, or it is retired. Recorded as an event without a source conversation.
     */
    applyUserIdentityEdit(identityId: string, edit: { action: "edit" | "delete"; statement?: string; confidence?: number; centrality?: number }, now: string): boolean {
        const before = this.acquiredIdentityById(identityId);
        if (!before || before.status === "retired" || before.status === "superseded") return false;
        const { statement, confidence, centrality, status } = userEditedIdentity(before, edit);
        const retire = edit.action === "delete";
        this.db.exec("BEGIN IMMEDIATE");
        try {
            this.db.prepare("UPDATE acquired_identities SET statement=?,identity_key=?,confidence=?,centrality=?,status=?,updated_at=?,retired_reason=? WHERE id=?")
                .run(statement, identityKeyForText(statement), confidence, centrality, status, now, retire ? "USER (Heaven's Door)" : null, identityId);
            this.db.prepare("INSERT INTO acquired_identity_events(id,identity_id,operation,source_run_id,source_chat_id,source_message_ids_json,before_json,after_json,reason,created_at) VALUES(?,?,?,NULL,NULL,'[]',?,?,?,?)")
                .run(randomUUID(), identityId, retire ? "retire" : "revise", JSON.stringify(before), JSON.stringify(this.acquiredIdentityById(identityId)), "USER edit (Heaven's Door)", now);
            this.db.exec("COMMIT");
        } catch (error) {
            try { this.db.exec("ROLLBACK"); } catch { /* ignore rollback failure */ }
            throw error;
        }
        return true;
    }

    /**
     * v0.8.13.10: an acquired identity the USER added in Heaven's Door (applied by the Character when woken). It is core
     * when its confidence and centrality reach the thresholds; its history says the USER added it.
     */
    addUserIdentity(input: { statement: string; confidence: number; centrality: number }, now: string): string | null {
        const statement = input.statement.trim(); // v0.8.22.83: whole (until then 1,200 characters)
        if (!statement) return null;
        const confidence = clamp01(input.confidence, 0.5), centrality = clamp01(input.centrality, 0.5);
        const status: AcquiredIdentityRecord["status"] = confidence >= ACQUIRED_IDENTITY_ACTIVE_CONFIDENCE && centrality >= ACQUIRED_IDENTITY_ACTIVE_CENTRALITY ? "active" : "candidate";
        const id = randomUUID();
        this.db.exec("BEGIN IMMEDIATE");
        try {
            this.db.prepare(`INSERT INTO acquired_identities(id,identity_key,statement,formation_mode,confidence,centrality,stability,evidence_count,status,created_at,updated_at,last_confirmed_at,superseded_by_id,retired_reason)
                VALUES(?,?,?,'gradual',?,?,0.5,1,?,?,?,?,NULL,NULL)`).run(id, identityKeyForText(statement), statement, confidence, centrality, status, now, now, now);
            this.db.prepare("INSERT INTO acquired_identity_events(id,identity_id,operation,source_run_id,source_chat_id,source_message_ids_json,before_json,after_json,reason,created_at) VALUES(?,?,'new',NULL,NULL,'[]',NULL,?,?,?)")
                .run(randomUUID(), id, JSON.stringify(this.acquiredIdentityById(id)), "USER add (Heaven's Door)", now);
            this.db.exec("COMMIT");
        } catch (error) {
            try { this.db.exec("ROLLBACK"); } catch { /* ignore rollback failure */ }
            throw error;
        }
        return id;
    }

    private identityStatus(change: AcquiredIdentityChange, evidenceCount: number): AcquiredIdentityRecord["status"] {
        const ready = change.confidence >= ACQUIRED_IDENTITY_ACTIVE_CONFIDENCE && change.centrality >= ACQUIRED_IDENTITY_ACTIVE_CENTRALITY;
        if (!ready) return "candidate";
        if (change.formationMode === "gradual" && evidenceCount < 2) return "candidate";
        return "active";
    }

    private applyAcquiredIdentityChanges(input: { runId: string; chatId: string; completedAt: string; changes: AcquiredIdentityChange[] }): number {
        const insertIdentity = this.db.prepare(`INSERT INTO acquired_identities(
            id,identity_key,statement,formation_mode,confidence,centrality,stability,evidence_count,status,created_at,updated_at,last_confirmed_at,superseded_by_id,retired_reason
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL)`);
        const updateIdentity = this.db.prepare(`UPDATE acquired_identities SET statement=?,identity_key=?,formation_mode=?,confidence=?,centrality=?,stability=?,evidence_count=?,status=?,updated_at=?,last_confirmed_at=?,superseded_by_id=?,retired_reason=? WHERE id=?`);
        const insertEvent = this.db.prepare(`INSERT INTO acquired_identity_events(id,identity_id,operation,source_run_id,source_chat_id,source_message_ids_json,before_json,after_json,reason,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)`);
        const at: IdentityWrite = {
            completedAt: input.completedAt, insertIdentity, updateIdentity,
            event: (identityId, operation, sourceMessageIds, before, after, reason) => {
                insertEvent.run(randomUUID(), identityId, operation, input.runId, input.chatId, JSON.stringify(sourceMessageIds) /* v0.8.22.84 (Q39-A): all (until then 8) */, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null, reason ?? null /* v0.8.22.83: whole (until then 1,000 characters) */, input.completedAt);
            },
        };
        let changed = 0;
        // v0.8.22.82: every change the batch gave (3 before, the rest dropped); R24: each operation in its own method
        for (const raw of input.changes) {
            const change: AcquiredIdentityChange = { ...raw, statement: raw.statement.trim(), /* v0.8.22.83: whole (until then 1,200 characters) */ confidence: clamp01(raw.confidence, 0.5), centrality: clamp01(raw.centrality, 0.5), stability: clamp01(raw.stability, 0.5), sourceMessageIds: [...new Set(raw.sourceMessageIds)] }; // v0.8.22.84 (Q39-A): all (until then 8)
            if (change.statement && this.applyIdentityChange(change, at)) changed++;
        }
        return changed;
    }

    /** v0.8.22.82 (from applyAcquiredIdentityChanges; R24): one change: a new self-understanding, or one done to the identity it names (true: written). */
    private applyIdentityChange(change: AcquiredIdentityChange, at: IdentityWrite): boolean {
        let target = change.targetIdentityId ? this.acquiredIdentityById(change.targetIdentityId) : null;
        if (target && (!['candidate','active','challenged'].includes(target.status) || !this.identityHere(target.id))) target = null; // T132: one of this memory's
        if (change.operation === "new") {
            const exact = this.liveAcquiredIdentityByKey(identityKeyForText(change.statement));
            if (exact) target = exact;
            if (!target) return this.newIdentity(change, at);
            change.operation = "reinforce";
            change.targetIdentityId = target.id;
        }
        if (!target) return false;
        if (change.operation !== "retire" && this.acquiredIdentityEvidenceAlreadySeen(target.id, change.sourceMessageIds)) return false;
        const operations = { retire: this.retireIdentity, revise: this.reviseIdentity, reinforce: this.reinforceIdentity, challenge: this.challengeIdentity } as const;
        const operation = operations[change.operation as keyof typeof operations];
        return operation ? operation.call(this, change, target, at) : false;
    }

    /** T132: the separate memory of a night's batch (undefined: the card's own). */
    private batchMemory(runId: string, batchKey: string): string | undefined {
        const row = this.db.prepare("SELECT memory FROM episodic_batch_memories WHERE run_id=? AND batch_key=?").get(runId, batchKey) as { memory?: unknown } | undefined;
        if (!row) return undefined; // no row: the card's own memory
        // R10: a row that names no memory is not one this version writes: an error naming the row, never read as the card's own
        if (typeof row.memory !== "string" || !row.memory) throw new Error(`episodic_batch_memories row ${runId}/${batchKey} names no memory.`);
        return row.memory;
    }
    /** T132: whether an identity is of the memory read now. */
    private identityHere(id: string): boolean {
        return Boolean(this.db.prepare(`SELECT 1 AS here FROM acquired_identities WHERE id=? AND ${identityOfMemorySql("acquired_identities", this.memoryHere(), liveMemoriesOf(this.characterId as CharacterId))}`).get(id));
    }
    private newIdentity(change: AcquiredIdentityChange, at: IdentityWrite): boolean {
        const id = randomUUID();
        const status = this.identityStatus(change, 1);
        const memory = this.memoryHere();
        at.insertIdentity.run(id, identityKeyForText(change.statement), change.statement, change.formationMode, change.confidence, change.centrality, change.stability, 1, status, at.completedAt, at.completedAt, at.completedAt);
        if (memory !== undefined) this.db.prepare("INSERT INTO acquired_identity_memories(identity_id,memory) VALUES(?,?)").run(id, memory); // T132: formed in that memory
        at.event(id, "new", change.sourceMessageIds, null, this.acquiredIdentityById(id), change.reason);
        return true;
    }

    private retireIdentity(change: AcquiredIdentityChange, target: AcquiredIdentityRecord, at: IdentityWrite): boolean {
        at.updateIdentity.run(target.statement, identityKeyForText(target.statement), target.formationMode, target.confidence, target.centrality, target.stability, target.evidenceCount, "retired", at.completedAt, target.lastConfirmedAt, null, change.reason ?? "self-retired" /* v0.8.22.83: whole (until then 1,000 characters) */, target.id);
        at.event(target.id, "retire", change.sourceMessageIds, target, this.acquiredIdentityById(target.id), change.reason);
        return true;
    }

    private reviseIdentity(change: AcquiredIdentityChange, target: AcquiredIdentityRecord, at: IdentityWrite): boolean {
        const id = randomUUID();
        const evidenceCount = target.evidenceCount + 1;
        const status = this.identityStatus(change, evidenceCount);
        if (status !== "active") return false;
        at.insertIdentity.run(id, identityKeyForText(change.statement), change.statement, change.formationMode, change.confidence, change.centrality, change.stability, evidenceCount, status, at.completedAt, at.completedAt, at.completedAt);
        at.updateIdentity.run(target.statement, identityKeyForText(target.statement), target.formationMode, target.confidence, target.centrality, target.stability, target.evidenceCount, "superseded", at.completedAt, target.lastConfirmedAt, id, "revised", target.id);
        at.event(id, "revise", change.sourceMessageIds, target, this.acquiredIdentityById(id), change.reason);
        return true;
    }

    private reinforceIdentity(change: AcquiredIdentityChange, target: AcquiredIdentityRecord, at: IdentityWrite): boolean {
        const evidenceCount = target.evidenceCount + 1;
        const confidence = Math.max(target.confidence, change.confidence, target.confidence + 0.08 * (1 - target.confidence));
        const centrality = Math.max(target.centrality, change.centrality);
        const stability = Math.max(target.stability, change.stability);
        const merged: AcquiredIdentityChange = { ...change, confidence, centrality, stability, formationMode: target.formationMode };
        const status = this.identityStatus(merged, evidenceCount);
        at.updateIdentity.run(target.statement, identityKeyForText(target.statement), target.formationMode, confidence, centrality, stability, evidenceCount, status, at.completedAt, at.completedAt, null, null, target.id);
        at.event(target.id, "reinforce", change.sourceMessageIds, target, this.acquiredIdentityById(target.id), change.reason);
        return true;
    }

    private challengeIdentity(change: AcquiredIdentityChange, target: AcquiredIdentityRecord, at: IdentityWrite): boolean {
        const weight = change.formationMode === "transformative" ? 0.75 : Math.max(0.15, 1 - target.stability);
        const confidence = clamp01(target.confidence * (1 - weight) + change.confidence * weight, 0.5);
        const centrality = clamp01(target.centrality * (1 - weight * 0.5) + change.centrality * weight * 0.5, 0.5);
        const stability = clamp01(Math.max(0, target.stability - (change.formationMode === "transformative" ? 0.20 : 0.05)), 0.5);
        const status: AcquiredIdentityRecord["status"] = confidence >= ACQUIRED_IDENTITY_ACTIVE_CONFIDENCE && centrality >= ACQUIRED_IDENTITY_ACTIVE_CENTRALITY ? "active" : "challenged";
        at.updateIdentity.run(target.statement, identityKeyForText(target.statement), target.formationMode, confidence, centrality, stability, target.evidenceCount + 1, status, at.completedAt, target.lastConfirmedAt, null, null, target.id);
        at.event(target.id, "challenge", change.sourceMessageIds, target, this.acquiredIdentityById(target.id), change.reason);
        return true;
    }

    commitBatch(input: { runId: string; batchKey: string; chatId: string; sourceMessageStartId: string; sourceMessageEndId: string; completedAt: string; memories: LongTermMemoryInsert[]; acquiredIdentityChanges?: AcquiredIdentityChange[]; batchStatus?: "interpreted" | "policy_blocked"; errorSummary?: string | null; interpretationModel?: string | null }): number {
        this.db.exec("BEGIN IMMEDIATE");
        try {
            // v0.8.15.40: the batch's record (ensureRawEpisode) is completed here; a batch without one is an error.
            const existing = this.db.prepare("SELECT completed_at,status FROM episodic_batches WHERE run_id=? AND batch_key=?").get(input.runId, input.batchKey) as { completed_at?: unknown; status?: unknown } | undefined;
            if (!existing) throw new Error(`Batch ${input.runId}/${input.batchKey} has no transcript record`);
            // v0.8.22.90 (T65): a refused batch (or one whose try again stopped) is kept again when it is tried again
            if (existing.completed_at != null && existing.status !== "policy_blocked" && existing.status !== "error") { this.db.exec("COMMIT"); return 0; }
            const created = this.insertBatchMemories(input);
            if ((input.acquiredIdentityChanges?.length ?? 0) > 0) {
                // T132: in the memory of the batch (its row of episodic_batch_memories; none: the card's own)
                this.readingMemory(this.batchMemory(input.runId, input.batchKey), () => this.applyAcquiredIdentityChanges({ runId: input.runId, chatId: input.chatId, completedAt: input.completedAt, changes: input.acquiredIdentityChanges! }));
            }
            const batchStatus = input.batchStatus ?? "interpreted";
            this.db.prepare("UPDATE episodic_batches SET status=?,interpretation_model=?,error_summary=?,memories_created=?,updated_at=?,completed_at=? WHERE run_id=? AND batch_key=?")
                .run(batchStatus, input.interpretationModel ?? null, input.errorSummary ?? null, created, input.completedAt, input.completedAt, input.runId, input.batchKey);
            this.db.exec("COMMIT");
            return created;
        } catch (error) {
            try { this.db.exec("ROLLBACK"); } catch { /* preserve original error */ }
            throw error;
        }
    }

    /** v0.8.22.84 (R24: commitBatch, 23, by its parts): the batch's memories recorded, with their evidence; how many were made. */
    private insertBatchMemories(input: { runId: string; batchKey: string; completedAt: string; memories: LongTermMemoryInsert[] }): number {
        const statements: MemoryInsertStatements = {
            memory: this.db.prepare(`INSERT INTO episodic_memories(
                id,memory_text,occurred_at,source_chat_id,source_message_start_id,source_message_end_id,importance,confidence,status,created_at,updated_at,
                source_run_id,batch_key,extraction_model,memory_key,superseded_by_id,superseded_reason
            ) VALUES(?,?,?,?,?,?,?,?, 'active',?,?,?,?,?,?,NULL,NULL)`),
            source: this.db.prepare("INSERT INTO episodic_memory_sources(memory_id,message_id,ordinal) VALUES(?,?,?)"),
            relation: this.db.prepare("INSERT OR IGNORE INTO episodic_memory_relations(source_memory_id,target_memory_id,relation_type,source_run_id,created_at) VALUES(?,?,?,?,?)"),
            inheritContradictions: this.db.prepare(`INSERT OR IGNORE INTO episodic_memory_relations(source_memory_id,target_memory_id,relation_type,source_run_id,created_at)
                SELECT ?1, other.id, 'contradicts', ?3, ?4 FROM episodic_memory_relations r
                JOIN episodic_memories other ON other.id=CASE WHEN r.source_memory_id=?2 THEN r.target_memory_id ELSE r.source_memory_id END
                WHERE r.relation_type='contradicts' AND (r.source_memory_id=?2 OR r.target_memory_id=?2) AND other.status='active' AND other.id!=?1`),
            supersede: this.db.prepare("UPDATE episodic_memories SET status='superseded',superseded_by_id=?,superseded_reason=?,updated_at=? WHERE id=? AND status='active'"),
        };
        // T132 (0.9.16.2): a memory is a copy of one of the batch's memory only (the memory it is of, episodic_batch_memories)
        return this.readingMemory(this.batchMemory(input.runId, input.batchKey), () => input.memories.reduce((created, item) => created + this.insertBatchMemory(item, input, statements), 0));
    }

    /** One memory of a batch (0: an exact copy of one made near that time, or a duplicate the model named; 1: recorded). */
    private insertBatchMemory(memory: LongTermMemoryInsert, input: { runId: string; batchKey: string; completedAt: string }, statements: MemoryInsertStatements): number {
        const key = memoryKeyForText(memory.memoryText);
        const exact = this.activeMemoryByKey(key);
        if (exact && this.isNearTimeExactDuplicate(exact, memory.occurredAt)) return 0;
        // T35 (0.9.12): what recording it does, from the one place of the rule of a correction (memory-correction.ts)
        const target = memory.targetMemoryId ? this.currentViewOf(memory.targetMemoryId) : null;
        const step = correctionStep(memory.reconciliationType ?? "new", target, memory.occurredAt, this.dbPath);
        if (!step.recorded) return 0;
        if (memory.sourceMessageIds.length === 0) throw new Error(`A memory of batch ${input.runId}/${input.batchKey} cites no message`);
        const memoryId = randomUUID();
        statements.memory.run(memoryId, memory.memoryText, memory.occurredAt, memory.sourceChatId, memory.sourceMessageStartId, memory.sourceMessageEndId,
            clamp01(memory.importance, 0.5), clamp01(memory.confidence, 0.5), input.completedAt, input.completedAt, input.runId, input.batchKey, memory.extractionModel, key);
        memory.sourceMessageIds.forEach((messageId, ordinal) => statements.source.run(memoryId, messageId, ordinal));
        const idOf = (role: CorrectionRole): string => role === "new" ? memoryId : target!.id;
        if (step.replaced) {
            statements.supersede.run(idOf(step.replaced.by), step.replaced.kind, input.completedAt, idOf(step.replaced.memory));
            // 0.9.12.8 (T223, the audit's A112-03): a contradiction the replaced memory stood in is not settled by its replacement:
            // the memory that is current now stands in it (with every memory it was with that is still current)
            statements.inheritContradictions.run(idOf(step.replaced.by), idOf(step.replaced.memory), input.runId, input.completedAt);
        }
        if (step.relation) statements.relation.run(idOf(step.relation.source), idOf(step.relation.target), step.relation.type, input.runId, input.completedAt);
        return 1;
    }

    memoryCount(): number {
        const row = this.db.prepare("SELECT COUNT(*) AS count FROM episodic_memories WHERE status='active'").get() as { count?: unknown } | undefined;
        return Number(row?.count ?? 0);
    }

    /** `held` (T132): only the memories of the memory read (heldHere); without it every active memory (the editor's list). */
    recentMemories(limit = 50, held = false): ReturnType<LongTermMemoryWriteStore["recentMemories"]> {
        const safeLimit = Math.max(1, Math.min(2000, Math.trunc(limit)));
        const rows = this.db.prepare(`SELECT m.id,m.memory_text,m.occurred_at,m.source_chat_id,m.source_message_start_id,m.source_message_end_id,m.importance,m.confidence,
            EXISTS(SELECT 1 FROM episodic_memory_relations r JOIN episodic_memories other ON other.id=CASE WHEN r.source_memory_id=m.id THEN r.target_memory_id ELSE r.source_memory_id END
            WHERE r.relation_type='contradicts' AND (r.source_memory_id=m.id OR r.target_memory_id=m.id) AND other.status='active') AS has_unresolved_conflict,
            m.extraction_model,m.created_at FROM episodic_memories m WHERE m.status='active'${held ? ` AND ${this.heldHere("m")}` : ""} ORDER BY m.occurred_at DESC,m.created_at DESC LIMIT ?`).all(safeLimit) as Array<Record<string, unknown>>;
        return rows.map((row) => ({
            id: String(row.id), characterId: this.characterId, memoryText: String(row.memory_text), occurredAt: occurredAtOf(row, this.dbPath),
            sourceChatId: row.source_chat_id == null ? null : String(row.source_chat_id), sourceMessageStartId: row.source_message_start_id == null ? null : String(row.source_message_start_id),
            sourceMessageEndId: row.source_message_end_id == null ? null : String(row.source_message_end_id), importance: row.importance == null ? null : Number(row.importance),
            confidence: row.confidence == null ? null : Number(row.confidence), hasUnresolvedConflict: Number(row.has_unresolved_conflict ?? 0) === 1,
            extractionModel: row.extraction_model == null ? null : String(row.extraction_model), createdAt: String(row.created_at),
        }));
    }

    memoryHistory(limit = 50): ReturnType<LongTermMemoryWriteStore["memoryHistory"]> {
        const safeLimit = Math.max(1, Math.min(2000, Math.trunc(limit)));
        const rows = this.db.prepare(`SELECT id,memory_text,occurred_at,importance,confidence,status,superseded_by_id,superseded_reason,extraction_model,created_at,updated_at
            FROM episodic_memories ORDER BY occurred_at DESC,created_at DESC LIMIT ?`).all(safeLimit) as Array<Record<string, unknown>>;
        return rows.map((row) => ({
            id: String(row.id), characterId: this.characterId, memoryText: String(row.memory_text),
            occurredAt: occurredAtOf(row, this.dbPath),
            importance: row.importance == null ? null : Number(row.importance),
            confidence: row.confidence == null ? null : Number(row.confidence), status: String(row.status),
            supersededById: row.superseded_by_id == null ? null : String(row.superseded_by_id),
            supersededReason: row.superseded_reason == null ? null : String(row.superseded_reason),
            extractionModel: row.extraction_model == null ? null : String(row.extraction_model),
            createdAt: String(row.created_at), updatedAt: String(row.updated_at),
        }));
    }

    memoryRelations(memoryIds?: string | readonly string[]): ReturnType<LongTermMemoryWriteStore["memoryRelations"]> {
        const restricted = memoryIds !== undefined;
        const ids = typeof memoryIds === "string" ? [memoryIds] : Array.isArray(memoryIds) ? [...new Set(memoryIds.filter(Boolean))] : [];
        if (restricted && ids.length === 0) return [];
        let rows: Array<Record<string, unknown>>;
        if (ids.length > 0) {
            const placeholders = ids.map(() => "?").join(",");
            rows = this.db.prepare(`SELECT source_memory_id,target_memory_id,relation_type,source_run_id,created_at FROM episodic_memory_relations
                WHERE source_memory_id IN (${placeholders}) OR target_memory_id IN (${placeholders}) ORDER BY created_at DESC`).all(...ids, ...ids) as Array<Record<string, unknown>>;
        } else {
            rows = this.db.prepare("SELECT source_memory_id,target_memory_id,relation_type,source_run_id,created_at FROM episodic_memory_relations ORDER BY created_at DESC").all() as Array<Record<string, unknown>>;
        }
        return rows.map((row) => ({
            sourceMemoryId: String(row.source_memory_id), targetMemoryId: String(row.target_memory_id),
            relationType: String(row.relation_type), sourceRunId: row.source_run_id == null ? null : String(row.source_run_id), createdAt: String(row.created_at),
        }));
    }

    lexicalMemoryCandidates(queryText: string, limit = 30): LexicalMemoryCandidate[] {
        const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
        const terms = recallTrigrams(queryText);
        if (terms.length === 0) return [];

        let rows: Array<Record<string, unknown>> | null = null;
        if (this.lexicalFtsEnabled) {
            const match = terms
                .map((term) => `"${term.replaceAll('"', '""')}"`)
                .join(" OR ");
            try {
                rows = this.db.prepare(`
                    SELECT m.id,m.memory_text,m.occurred_at,m.source_chat_id,m.source_message_start_id,m.source_message_end_id,
                           m.importance,m.confidence,
                           EXISTS(
                               SELECT 1 FROM episodic_memory_relations r
                               JOIN episodic_memories other ON other.id=CASE
                                   WHEN r.source_memory_id=m.id THEN r.target_memory_id ELSE r.source_memory_id END
                               WHERE r.relation_type='contradicts'
                                 AND (r.source_memory_id=m.id OR r.target_memory_id=m.id)
                                 AND other.status='active'
                           ) AS has_unresolved_conflict,
                           bm25(episodic_memories_fts) AS lexical_rank
                    FROM episodic_memories_fts
                    JOIN episodic_memories m ON m.id=episodic_memories_fts.id
                    WHERE episodic_memories_fts MATCH ?
                      AND m.status='active' AND ${this.heldHere("m")}
                    ORDER BY lexical_rank ASC,COALESCE(m.importance,0.5) DESC
                    LIMIT ?
                `).all(match, Math.min(300, safeLimit * 4)) as Array<Record<string, unknown>>;
            } catch {
                rows = null;
            }
        }

        if (rows === null) {
            rows = this.recentMemories(2000, true).map((memory) => ({
                id: memory.id, memory_text: memory.memoryText, occurred_at: memory.occurredAt, source_chat_id: memory.sourceChatId,
                source_message_start_id: memory.sourceMessageStartId, source_message_end_id: memory.sourceMessageEndId,
                importance: memory.importance, confidence: memory.confidence, has_unresolved_conflict: memory.hasUnresolvedConflict ? 1 : 0,
            }));
        }

        return rows.map((row) => ({
            id: String(row.id), characterId: this.characterId, memoryText: String(row.memory_text),
            occurredAt: occurredAtOf(row, this.dbPath),
            sourceChatId: row.source_chat_id == null ? null : String(row.source_chat_id),
            sourceMessageStartId: row.source_message_start_id == null ? null : String(row.source_message_start_id),
            sourceMessageEndId: row.source_message_end_id == null ? null : String(row.source_message_end_id),
            importance: row.importance == null ? null : Number(row.importance), confidence: row.confidence == null ? null : Number(row.confidence),
            hasUnresolvedConflict: Number(row.has_unresolved_conflict ?? 0) === 1, lexicalScore: lexicalOverlapScore(terms, String(row.memory_text)),
        })).filter((candidate) => candidate.lexicalScore > 0).sort((a, b) => {
            const ar = a.lexicalScore * 0.85 + (a.importance ?? 0.5) * 0.15;
            const br = b.lexicalScore * 0.85 + (b.importance ?? 0.5) * 0.15;
            return br - ar;
        }).slice(0, safeLimit);
    }

    /**
     * v0.8.19.1 Keyword Recall: the active memories that hold a rare word of `queryText` (the message being answered), the best
     * first. Local and immediate (SQLite only; no Embedding model, no LLM), so the speech does not wait for it.
     *   - a word is a trigram of the message (keywordTrigrams); it counts when 1 to keywordRareLimit(N) memories hold it (a
     *     grammatical trigram such as a Japanese verb ending or "the" is in many memories and is not a keyword);
     *   - a memory's score is the sum of ln(1 + N / n) over the rare words it holds (N memories, n holding the word), so a
     *     memory holding a longer or rarer keyword comes first; equal scores: the older memory first;
     *   - the oldest memory that holds a rare word of the best match is always among the results (where the keyword was first
     *     remembered: later memories often repeat it with more of the question's words), in place of the last one when it
     *     would not be.
     * lexicalScore is the score relative to the best (1 for the first).
     */
    /**
     * v0.8.19.42 (the first time of an event repeated every day was looked for and nothing came back): the active memories holding any of `words`
     * (as written; a word of one or two characters too, so LIKE, not the trigram index), the oldest first ("first") or the
     * newest first ("last"). For a deliberate recall of the first or the last time of something.
     */
    orderedMemoryCandidates(words: readonly string[], which: "first" | "last", limit = 4): LexicalMemoryCandidate[] {
        const list = [...new Set(words.map((word) => word.trim()).filter(Boolean))].slice(0, 8);
        if (!list.length) return [];
        const safeLimit = Math.max(1, Math.min(16, Math.trunc(limit)));
        const like = (word: string): string => `%${word.replace(/[\\%_]/gu, (c) => `\\${c}`)}%`;
        const rows = this.db.prepare(`SELECT m.id,m.memory_text,m.occurred_at,m.source_chat_id,m.source_message_start_id,m.source_message_end_id,
                   m.importance,m.confidence,
                   EXISTS(
                       SELECT 1 FROM episodic_memory_relations r
                       JOIN episodic_memories other ON other.id=CASE
                           WHEN r.source_memory_id=m.id THEN r.target_memory_id ELSE r.source_memory_id END
                       WHERE r.relation_type='contradicts'
                         AND (r.source_memory_id=m.id OR r.target_memory_id=m.id)
                         AND other.status='active'
                   ) AS has_unresolved_conflict
            FROM episodic_memories m
            WHERE m.status='active' AND ${this.heldHere("m")} AND m.occurred_at IS NOT NULL AND (${list.map(() => "m.memory_text LIKE ? ESCAPE '\\'").join(" OR ")})
            ORDER BY m.occurred_at ${which === "last" ? "DESC" : "ASC"}, m.id
            LIMIT ?`).all(...list.map(like), safeLimit) as Array<Record<string, unknown>>;
        return rows.map((row) => ({
            id: String(row.id), characterId: this.characterId, memoryText: String(row.memory_text),
            occurredAt: occurredAtOf(row, this.dbPath),
            sourceChatId: row.source_chat_id == null ? null : String(row.source_chat_id),
            sourceMessageStartId: row.source_message_start_id == null ? null : String(row.source_message_start_id),
            sourceMessageEndId: row.source_message_end_id == null ? null : String(row.source_message_end_id),
            importance: row.importance == null ? null : Number(row.importance), confidence: row.confidence == null ? null : Number(row.confidence),
            hasUnresolvedConflict: Number(row.has_unresolved_conflict ?? 0) === 1, lexicalScore: 1,
        }));
    }

    /** v0.8.23.54 (R24/T54: keywordMemoryCandidates, 22, by its parts): the rare words and the memories holding them (by the index, else by reading), ranked. */
    keywordMemoryCandidates(queryText: string, limit = 4): LexicalMemoryCandidate[] {
        const safeLimit = Math.max(1, Math.min(16, Math.trunc(limit)));
        const terms = keywordTrigrams(queryText);
        if (terms.length === 0) return [];
        const total = this.memoryCount();
        if (total === 0) return [];
        const rareLimit = keywordRareLimit(total);
        const found = (this.lexicalFtsEnabled ? this.rareKeywordRowsByIndex(terms, rareLimit) : null) ?? this.rareKeywordRowsByReading(terms, rareLimit);
        if (found.counts.size === 0) return [];
        const chosen = rankKeywordRows(found.rows, found.counts, total, safeLimit);
        if (chosen.length === 0) return [];
        const best = chosen[0]!.score;
        return chosen.map(({ row, score }) => keywordCandidate(this.characterId, row, score / best, this.dbPath));
    }

    /** v0.8.23.54 (R24/T54): the rare words by the trigram index and the memories holding the rarest 48 of them; null when the index cannot be read. */
    private rareKeywordRowsByIndex(terms: readonly string[], rareLimit: number): RareKeywordRows | null {
        const quoted = (term: string): string => `"${term.replaceAll('"', '""')}"`;
        const counts = new Map<string, number>();
        try {
            const count = this.db.prepare(`SELECT COUNT(*) AS count FROM episodic_memories_fts JOIN episodic_memories m ON m.id=episodic_memories_fts.id
                    WHERE episodic_memories_fts MATCH ? AND m.status='active' AND ${this.heldHere("m")}`);
            for (const term of terms) {
                const n = Number((count.get(quoted(term)) as { count?: unknown } | undefined)?.count ?? 0);
                if (n >= 1 && n <= rareLimit) counts.set(term, n);
            }
            if (counts.size === 0) return { counts, rows: [] };
            // the rarest words first when there are many (a long message): 48 of them find the candidates
            const rarest = [...counts].sort((a, b) => a[1] - b[1]).slice(0, 48).map(([term]) => term);
            const rows = this.db.prepare(`${KEYWORD_MEMORY_SELECT} FROM episodic_memories_fts JOIN episodic_memories m ON m.id=episodic_memories_fts.id
                    WHERE episodic_memories_fts MATCH ? AND m.status='active' AND ${this.heldHere("m")} LIMIT 500`).all(rarest.map(quoted).join(" OR ")) as MemoryRow[];
            return { counts, rows };
        } catch { return null; }
    }

    /** v0.8.23.54 (R24/T54): without the trigram index: every active memory is read (as many as the index would have searched). */
    private rareKeywordRowsByReading(terms: readonly string[], rareLimit: number): RareKeywordRows {
        const all = this.db.prepare(`${KEYWORD_MEMORY_SELECT} FROM episodic_memories m WHERE m.status='active' AND ${this.heldHere("m")}`).all() as MemoryRow[];
        const texts = all.map((row) => compactSearchText(String(row.memory_text)));
        const counts = new Map<string, number>();
        for (const term of terms) {
            let n = 0;
            for (const text of texts) if (text.includes(term)) n++;
            if (n >= 1 && n <= rareLimit) counts.set(term, n);
        }
        if (counts.size === 0) return { counts, rows: [] };
        return { counts, rows: all.filter((_row, index) => [...counts.keys()].some((term) => texts[index]!.includes(term))) };
    }

    /** The active memories without a vector of the slot (kind, model, dimensions asked for), or with one older than the memory. */
    memoriesNeedingEmbedding(slot: MemoryEmbeddingSlot, limit = 64): MemoryEmbeddingTarget[] {
        const key = embeddingKey(slot);
        const safeLimit = Math.max(1, Math.min(512, Math.trunc(limit)));
        const rows = this.db.prepare(`SELECT m.id,m.memory_text FROM episodic_memories m LEFT JOIN ${embeddingTable(slot)} e ON e.memory_id=m.id AND ${SLOT_MATCH}
            WHERE m.status='active' AND (e.memory_id IS NULL OR e.updated_at < m.updated_at)
            ORDER BY m.created_at ASC,m.id ASC LIMIT ?`).all(...key, safeLimit) as Array<Record<string, unknown>>;
        return rows.map((row) => ({ id: String(row.id), characterId: this.characterId, memoryText: String(row.memory_text) }));
    }

    /** Each vector is stored under its kind, model and dimensions asked for; the vectors of the others are kept. */
    storeEmbeddingBatch(input: Array<{ id: string; provider: MemoryEmbeddingSlot["provider"]; model: string; requestedDimensions?: number; dimensions: number; embedding: Uint8Array; updatedAt: string }>): number {
        if (input.length === 0) return 0;
        const upserts = new Map<string, ReturnType<DatabaseSync["prepare"]>>();
        const upsertOf = (table: string) => upserts.get(table) ?? upserts.set(table, this.db.prepare(`INSERT INTO ${table}(memory_id,provider,model,requested_dimensions,dimensions,embedding,updated_at)
            SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM episodic_memories WHERE id=? AND status='active')
            ON CONFLICT(memory_id,provider,model,requested_dimensions) DO UPDATE SET dimensions=excluded.dimensions,embedding=excluded.embedding,updated_at=excluded.updated_at`)).get(table)!;
        this.db.exec("BEGIN IMMEDIATE");
        try {
            let changed = 0;
            for (const item of input) {
                const key = embeddingKey(item);
                const upsert = upsertOf(embeddingTable(item));
                changed += Number(upsert.run(item.id, ...key, item.dimensions, item.embedding, item.updatedAt, item.id).changes ?? 0);
            }
            this.db.exec("COMMIT");
            return changed;
        } catch (error) {
            try { this.db.exec("ROLLBACK"); } catch { /* preserve original error */ }
            throw error;
        }
    }

    embeddingCount(slot: MemoryEmbeddingSlot): number {
        const row = this.db.prepare(`SELECT COUNT(*) AS count FROM episodic_memories m JOIN ${embeddingTable(slot)} e ON e.memory_id=m.id AND ${SLOT_MATCH}
            WHERE m.status='active'`).get(...embeddingKey(slot)) as { count?: unknown } | undefined;
        return Number(row?.count ?? 0);
    }
    pendingEmbeddingCount(slot: MemoryEmbeddingSlot): number {
        const row = this.db.prepare(`SELECT COUNT(*) AS count FROM episodic_memories m LEFT JOIN ${embeddingTable(slot)} e ON e.memory_id=m.id AND ${SLOT_MATCH}
            WHERE m.status='active' AND (e.memory_id IS NULL OR e.updated_at < m.updated_at)`).get(...embeddingKey(slot)) as { count?: unknown } | undefined;
        return Number(row?.count ?? 0);
    }
    embeddedMemories(slot: MemoryEmbeddingSlot): EmbeddedMemoryCandidate[] {
        const rows = this.db.prepare(`SELECT m.id,m.memory_text,m.occurred_at,m.source_chat_id,m.source_message_start_id,m.source_message_end_id,m.importance,m.confidence,
            EXISTS(SELECT 1 FROM episodic_memory_relations r JOIN episodic_memories other ON other.id=CASE WHEN r.source_memory_id=m.id THEN r.target_memory_id ELSE r.source_memory_id END
            WHERE r.relation_type='contradicts' AND (r.source_memory_id=m.id OR r.target_memory_id=m.id) AND other.status='active') AS has_unresolved_conflict,
            e.model AS embedding_model,e.dimensions AS embedding_dimensions,e.embedding AS embedding FROM episodic_memories m
            JOIN ${embeddingTable(slot)} e ON e.memory_id=m.id AND ${SLOT_MATCH}
            WHERE m.status='active' AND ${this.heldHere("m")}
            ORDER BY m.occurred_at DESC,m.created_at DESC`).all(...embeddingKey(slot)) as Array<Record<string, unknown>>;
        return rows.map((row) => ({
            id: String(row.id), characterId: this.characterId, memoryText: String(row.memory_text),
            occurredAt: occurredAtOf(row, this.dbPath),
            sourceChatId: row.source_chat_id == null ? null : String(row.source_chat_id),
            sourceMessageStartId: row.source_message_start_id == null ? null : String(row.source_message_start_id),
            sourceMessageEndId: row.source_message_end_id == null ? null : String(row.source_message_end_id),
            importance: row.importance == null ? null : Number(row.importance), confidence: row.confidence == null ? null : Number(row.confidence),
            hasUnresolvedConflict: Number(row.has_unresolved_conflict ?? 0) === 1, embeddingModel: String(row.embedding_model),
            embeddingDimensions: Number(row.embedding_dimensions), embedding: row.embedding as Uint8Array,
        }));
    }

    preparedRunCount(): number {
        const row = this.db.prepare("SELECT COUNT(*) AS count FROM episodic_consolidation_runs WHERE status='prepared'").get() as { count?: unknown } | undefined;
        return Number(row?.count ?? 0);
    }
    pendingRunCount(): number {
        const row = this.db.prepare("SELECT COUNT(*) AS count FROM episodic_consolidation_runs WHERE status IN ('prepared','failed','processing')").get() as { count?: unknown } | undefined;
        return Number(row?.count ?? 0);
    }
    close(): void { this.db.close(); }
}

export class PerCharacterLongTermMemoryWriteStore implements LongTermMemoryWriteStore {
    readonly dbPath: string;
    private readonly stores = new Map<string, CharacterEpisodicMemoryDatabase>();
    private readonly canonical: CharacterEpisodicMemoryDatabase;

    /**
     * v0.8.10.6: `includeDisabled` keeps a Character whose long-term memory is switched off. An Independent Character
     * process holds only its own Character; without a store, the recall foundation was missing and Active Context
     * (Active Context) stopped, and with it autonomous research and new Semantic Knowledge. The extractor still skips a
     * Character with long-term memory off, so nothing is written for it.
     */
    constructor(rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR, characterIds?: readonly string[], options: { includeDisabled?: boolean } = {}) {
        const ids = (characterIds ?? Object.values(CHARACTERS).map((character) => character.id))
            .filter((id) => options.includeDisabled || characterUsesLongTermMemory(id as keyof typeof CHARACTERS))
            .sort();
        if (ids.length === 0) throw new Error("No LongMemory-enabled characters are available for per-character episodic storage.");
        for (const id of ids) this.stores.set(id, new CharacterEpisodicMemoryDatabase(id, rootDir));
        this.canonical = this.stores.values().next().value as CharacterEpisodicMemoryDatabase;
        this.dbPath = path.join(path.resolve(rootDir), "<characterId>.sqlite");
    }

    private store(characterId: string): CharacterEpisodicMemoryDatabase | null { return this.stores.get(characterId) ?? null; }
    /** v0.8.15.131: the file of a Character's store (search-result-cache.ts tells from it whether anything changed). */
    storePath(characterId: string): string | null { return this.store(characterId)?.dbPath ?? null; }
    schemaVersion(): number { return EPISODIC_MEMORY_SCHEMA_VERSION; }
    latestRun(): ConsolidationRun | null { return this.canonical.latestRun(); }
    latestHandledScheduleDate(): string | null { return this.canonical.latestHandledScheduleDate(); }
    latestSnapshotCutoff(): string | null { return this.canonical.latestSnapshotCutoff(); }
    /** v0.8.19.39: the Character's own (Recent Episodic Memory keeps what is not yet in it). */
    extractedThrough(characterId: string): string | null { return this.store(characterId)?.extractedThrough() ?? null; }
    recordRun(input: Parameters<LongTermMemoryWriteStore["recordRun"]>[0]): ConsolidationRun {
        const id = randomUUID();
        let result: ConsolidationRun | null = null;
        for (const store of this.stores.values()) {
            const current = store.recordRunWithId(id, input);
            if (!result) result = current;
        }
        return result!;
    }
    runMessageScope(runId: string): Map<string, Set<string>> { return this.canonical.runMessageScope(runId); }
    /** v0.8.13.10: see CharacterEpisodicMemoryDatabase.addUserIdentity. */
    addUserIdentity(characterId: string, input: Parameters<CharacterEpisodicMemoryDatabase["addUserIdentity"]>[0], now: string): string | null {
        return this.store(characterId)?.addUserIdentity(input, now) ?? null;
    }
    /** v0.8.13.8: see CharacterEpisodicMemoryDatabase.applyUserIdentityEdit. */
    applyUserIdentityEdit(characterId: string, identityId: string, edit: Parameters<CharacterEpisodicMemoryDatabase["applyUserIdentityEdit"]>[1], now: string): boolean {
        return this.store(characterId)?.applyUserIdentityEdit(identityId, edit, now) ?? false;
    }
    /** v0.8.13.7: see CharacterEpisodicMemoryDatabase.invalidateEditedMessages. */
    invalidateEditedMessages(characterId: string, input: Omit<Parameters<CharacterEpisodicMemoryDatabase["invalidateEditedMessages"]>[0], "runId">): { memories: number; reextract: number } | null {
        return this.store(characterId)?.invalidateEditedMessages({ ...input, runId: randomUUID() }) ?? null;
    }
    runById(id: string): ConsolidationRun | null { return this.canonical.runById(id); }
    nextPendingRun(): ConsolidationRun | null { return this.canonical.nextPendingRun(); }
    recoverInterruptedRuns(): number {
        let recovered = 0;
        for (const store of this.stores.values()) recovered = Math.max(recovered, store.recoverInterruptedRuns());
        return recovered;
    }
    markRunProcessing(id: string): void { for (const store of this.stores.values()) store.markRunProcessing(id); }
    markRunPrepared(id: string, note: string | null = null): void { for (const store of this.stores.values()) store.markRunPrepared(id, note); }
    markRunCompleted(id: string, completedAt: string): void { for (const store of this.stores.values()) store.markRunCompleted(id, completedAt); }
    markRunFailed(id: string, error: string): void { for (const store of this.stores.values()) store.markRunFailed(id, error); }
    characterState(characterId: string): CharacterConsolidationState | null { return this.store(characterId)?.characterState() ?? null; }
    markCharacterConsolidated(characterId: string, cutoffAt: string, runId: string, updatedAt: string): void { this.store(characterId)?.markCharacterConsolidated(cutoffAt, runId, updatedAt); }
    ensureRawEpisode(input: RawMemoryEpisodeInsert): string { const store = this.store(input.characterId); if (!store) throw new Error(`LongMemory write store unavailable for ${input.characterId}`); return store.ensureRawEpisode(input); }
    markRawEpisodeInterpretation(input: Parameters<LongTermMemoryWriteStore["markRawEpisodeInterpretation"]>[0]): void {
        const store = this.store(input.characterId); if (!store) throw new Error(`LongMemory write store unavailable for ${input.characterId}`);
        store.markRawEpisodeInterpretation(input);
    }
    /** v0.8.15.39: see CharacterEpisodicMemoryDatabase.memoryOriginal (null when the Character's store is not here). */
    memoryOriginal(characterId: string, memoryId: string): StoredMessage[] | null { return this.store(characterId)?.memoryOriginal(memoryId) ?? null; }
    rawEpisodeCount(characterId?: string): number { return characterId ? this.store(characterId)?.rawEpisodeCount() ?? 0 : [...this.stores.values()].reduce((sum, store) => sum + store.rawEpisodeCount(), 0); }
    rawEpisodeCounts(): { refused: number; failed: number } {
        return [...this.stores.values()].map((store) => store.rawEpisodeCounts()).reduce((sum, one) => ({ refused: sum.refused + one.refused, failed: sum.failed + one.failed }), { refused: 0, failed: 0 });
    }
    completedMessageIds(runId: string, characterId: string): Set<string> { return this.store(characterId)?.completedMessageIds(runId) ?? new Set<string>(); }
    blockedBatches(characterId: string): ReturnType<LongTermMemoryWriteStore["blockedBatches"]> { return this.store(characterId)?.blockedBatches() ?? []; }
    keepBlockedIfNotDone(characterId: string, runId: string, batchKey: string, at: string): void { this.store(characterId)?.keepBlockedIfNotDone(runId, batchKey, at); }
    splitBlockedBatch(characterId: string, runId: string, batchKey: string, parts: Parameters<LongTermMemoryWriteStore["splitBlockedBatch"]>[3], at: string): void {
        const store = this.store(characterId); if (!store) throw new Error(`LongMemory write store unavailable for ${characterId}`);
        store.splitBlockedBatch(runId, batchKey, parts, at);
    }
    activeMemoriesByIds(characterId: string, memoryIds: readonly string[]): ActiveMemoryLookup[] { return this.store(characterId)?.activeMemoriesByIds(memoryIds) ?? []; }
    /** T35: see CharacterEpisodicMemoryDatabase.earlierViews (null when the Character's store is not here). */
    earlierViews(characterId: string, memoryIds: readonly string[]): Map<string, EarlierView[]> | null { return this.store(characterId)?.earlierViews(memoryIds) ?? null; }
    commitBatch(input: Parameters<LongTermMemoryWriteStore["commitBatch"]>[0]): number {
        const store = this.store(input.characterId); if (!store) throw new Error(`LongMemory write store unavailable for ${input.characterId}`);
        const { characterId: _characterId, ...scoped } = input;
        return store.commitBatch(scoped);
    }
    acquiredIdentities(characterId: string, includeInactive = false): AcquiredIdentityRecord[] { return this.store(characterId)?.acquiredIdentities(includeInactive) ?? []; }
    memoryCount(characterId?: string): number { return characterId ? this.store(characterId)?.memoryCount() ?? 0 : [...this.stores.values()].reduce((sum, store) => sum + store.memoryCount(), 0); }
    recentMemories(characterId?: string, limit = 50, held = false): ReturnType<LongTermMemoryWriteStore["recentMemories"]> {
        if (characterId) return this.store(characterId)?.recentMemories(limit, held) ?? [];
        return [...this.stores.values()].flatMap((store) => store.recentMemories(limit)).sort((a, b) => String(b.occurredAt ?? b.createdAt).localeCompare(String(a.occurredAt ?? a.createdAt))).slice(0, limit);
    }
    memoryHistory(characterId?: string, limit = 50): ReturnType<LongTermMemoryWriteStore["memoryHistory"]> {
        if (characterId) return this.store(characterId)?.memoryHistory(limit) ?? [];
        return [...this.stores.values()].flatMap((store) => store.memoryHistory(limit))
            .sort((a, b) => String(b.occurredAt ?? b.createdAt).localeCompare(String(a.occurredAt ?? a.createdAt))).slice(0, limit);
    }
    memoryRelations(memoryIds?: string | readonly string[]): ReturnType<LongTermMemoryWriteStore["memoryRelations"]> {
        return [...this.stores.values()].flatMap((store) => store.memoryRelations(memoryIds))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    lexicalMemoryCandidates(characterId: string, queryText: string, limit = 30): LexicalMemoryCandidate[] { return this.store(characterId)?.lexicalMemoryCandidates(queryText, limit) ?? []; }
    /** T132 (0.9.16.2): `read` done reading the Character's long-term memories of `memory` (a night's batch: the memory it is of). */
    readingMemory<T>(characterId: string, memory: string | undefined, read: () => T): T {
        const store = this.store(characterId);
        return store ? store.readingMemory(memory, read) : read();
    }
    keywordMemoryCandidates(characterId: string, queryText: string, limit = 4): LexicalMemoryCandidate[] { return this.store(characterId)?.keywordMemoryCandidates(queryText, limit) ?? []; }
    /** v0.8.19.42: the Character's memories holding any of the words, in order of time. */
    orderedMemoryCandidates(characterId: string, words: readonly string[], which: "first" | "last", limit = 4): LexicalMemoryCandidate[] { return this.store(characterId)?.orderedMemoryCandidates(words, which, limit) ?? []; }
    memoriesNeedingEmbedding(slot: MemoryEmbeddingSlot, limit = 64): MemoryEmbeddingTarget[] {
        const result: MemoryEmbeddingTarget[] = [];
        for (const store of this.stores.values()) {
            if (result.length >= limit) break;
            result.push(...store.memoriesNeedingEmbedding(slot, limit - result.length));
        }
        return result;
    }
    storeEmbeddingBatch(input: Parameters<LongTermMemoryWriteStore["storeEmbeddingBatch"]>[0]): number { return [...this.stores.values()].reduce((sum, store) => sum + store.storeEmbeddingBatch(input), 0); }
    embeddingCount(slot: MemoryEmbeddingSlot, characterId?: string): number { return characterId ? this.store(characterId)?.embeddingCount(slot) ?? 0 : [...this.stores.values()].reduce((sum, store) => sum + store.embeddingCount(slot), 0); }
    pendingEmbeddingCount(slot: MemoryEmbeddingSlot): number { return [...this.stores.values()].reduce((sum, store) => sum + store.pendingEmbeddingCount(slot), 0); }
    embeddedMemories(characterId: string, slot: MemoryEmbeddingSlot): EmbeddedMemoryCandidate[] { return this.store(characterId)?.embeddedMemories(slot) ?? []; }
    preparedRunCount(): number { return this.canonical.preparedRunCount(); }
    pendingRunCount(): number { return this.canonical.pendingRunCount(); }
    close(): void { for (const store of this.stores.values()) store.close(); }
}
