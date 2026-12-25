import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_SEMANTIC_KNOWLEDGE_DIR, semanticKnowledgeDbPath } from "./semantic-knowledge-db.ts";
import type { AcquiredIdentityRecord } from "./long-term-memory-db.ts";
import { identityOfMemorySql } from "./long-term-memory-db.ts"; // T132
import { promptField } from "./prompt-trust.ts";

export const ACQUIRED_IDENTITY_CORE_LIMIT = 5;
export const ACQUIRED_IDENTITY_CONTEXT_LIMIT = 3;
export const ACQUIRED_IDENTITY_CORE_CONFIDENCE = 0.82;
export const ACQUIRED_IDENTITY_CORE_CENTRALITY = 0.60;

function clamp01(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(1, value));
}

function rowToIdentity(characterId: string, row: Record<string, unknown>): AcquiredIdentityRecord {
    return {
        id: String(row.id), characterId, statement: String(row.statement ?? ""),
        formationMode: String(row.formation_mode) as AcquiredIdentityRecord["formationMode"],
        confidence: clamp01(Number(row.confidence)), centrality: clamp01(Number(row.centrality)),
        stability: clamp01(Number(row.stability)), evidenceCount: Math.max(0, Number(row.evidence_count ?? 0)),
        status: String(row.status) as AcquiredIdentityRecord["status"], createdAt: String(row.created_at ?? ""),
        updatedAt: String(row.updated_at ?? ""), lastConfirmedAt: row.last_confirmed_at == null ? null : String(row.last_confirmed_at),
        supersededById: row.superseded_by_id == null ? null : String(row.superseded_by_id),
        retiredReason: row.retired_reason == null ? null : String(row.retired_reason),
    };
}

/**
 * T132: the memory whose identities a Character's prompts read (the persona unit in front's: character.ts frontMemoryOf, set by it;
 * undefined: the card's own). A list of every identity (Heaven's Door's) passes `null`.
 */
let identityMemory: (characterId: string) => string | undefined = () => undefined;
let liveMemory: (characterId: string) => readonly string[] | null = () => null;
export function readIdentitiesOf(memoryOf: (characterId: string) => string | undefined, liveOf: (characterId: string) => readonly string[] | null): void {
    identityMemory = memoryOf; liveMemory = liveOf;
}

export function loadAcquiredIdentities(characterId: string, rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR, memory: string | undefined | null = identityMemory(characterId)): AcquiredIdentityRecord[] {
    const dbPath = semanticKnowledgeDbPath(characterId, rootDir);
    if (!existsSync(dbPath)) return [];
    let db: DatabaseSync | null = null;
    try {
        db = new DatabaseSync(dbPath, { readOnly: true });
        const found = db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name='acquired_identities'").get() as { found?: unknown } | undefined;
        if (!found?.found) return [];
        const rows = db.prepare(`SELECT * FROM acquired_identities WHERE status IN ('candidate','active','challenged') AND ${ofMemory(memory, liveMemory(characterId))} ORDER BY centrality DESC,confidence DESC,updated_at DESC`).all() as Array<Record<string, unknown>>;
        return rows.map((row) => rowToIdentity(characterId, row));
    } catch (error) {
        // v0.8.15.19 (no silent empty): a database that cannot be read is reported; the prompt goes on without identities.
        // (No table yet is the normal state before the first one is formed: checked above, not an error.)
        console.error(`[AcquiredIdentity] ${dbPath} cannot be read: ${error instanceof Error ? error.message : String(error)}`);
        return [];
    } finally {
        db?.close();
    }
}

/**
 * T132: the identities of `memory` (null: all). acquired_identity_memories is made with acquired_identities (ensureSchema): a database
 * that has the one without the other is not this version's shape and is an error (R10), reported as one that cannot be read.
 */
function ofMemory(memory: string | undefined | null, live: readonly string[] | null): string {
    return memory === null ? "1" : identityOfMemorySql("acquired_identities", memory, live);
}

function coreScore(identity: AcquiredIdentityRecord): number {
    return identity.centrality * 0.60 + identity.confidence * 0.30 + identity.stability * 0.10;
}

export function selectCoreAcquiredIdentities(records: readonly AcquiredIdentityRecord[]): AcquiredIdentityRecord[] {
    return records
        .filter((identity) => identity.status === "active"
            && identity.confidence >= ACQUIRED_IDENTITY_CORE_CONFIDENCE
            && identity.centrality >= ACQUIRED_IDENTITY_CORE_CENTRALITY)
        .sort((a, b) => coreScore(b) - coreScore(a) || b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, ACQUIRED_IDENTITY_CORE_LIMIT);
}

function compact(value: string): string {
    return Array.from(value.normalize("NFKC").toLowerCase())
        .filter((char) => /[\p{L}\p{N}]/u.test(char))
        .join("");
}

function trigrams(value: string): Set<string> {
    const chars = Array.from(compact(value));
    if (chars.length < 3) return new Set(chars.length ? [chars.join("")] : []);
    const out = new Set<string>();
    for (let i = 0; i <= chars.length - 3; i++) out.add(chars.slice(i, i + 3).join(""));
    return out;
}

function lexicalOverlap(a: string, b: string): number {
    const left = trigrams(a);
    const right = trigrams(b);
    if (left.size === 0 || right.size === 0) return 0;
    let common = 0;
    for (const token of left) if (right.has(token)) common++;
    return common / Math.max(1, Math.min(left.size, right.size));
}

/** T47: the topic in front of the Character now (perception.ts) and the texts of its interests under it. */
export type IdentityFront = { topic: string; texts: readonly string[] };
/**
 * 0.9.56 (T47, the gestalt switch): the view the Character's interests are of now and the contextual identities it had in front
 * while it was in that view (their ids, in their order; active-context-persistence.ts keeps them with that view's set of interests).
 */
export type IdentityView = { view: string; ids: readonly string[] };

/**
 * The contextual identities (at most 3, not the core ones): 0.9.56 (T47, Q23-A) first those the Character had in front while it
 * was in the view it is in now (so they come to the front together with that view's interests, and come back when it comes back to
 * that view); then, filling the places left (all of them in a view it has none of yet: the first time), T47 those that belong to the
 * topic in front of it now (related to its name and its interests' texts), then those related to the conversation. None is changed
 * (only which are given).
 */
export function selectContextualAcquiredIdentities(
    records: readonly AcquiredIdentityRecord[],
    queryText: string,
    excludeIds: ReadonlySet<string> = new Set(),
    front?: IdentityFront | null,
    view?: IdentityView | null,
): AcquiredIdentityRecord[] {
    const ofView = view ? identitiesOfView(records, view.ids, excludeIds) : [];
    const notView = new Set([...excludeIds, ...ofView.map((identity) => identity.id)]);
    const ofFront = front ? relatedIdentities(records, [front.topic, ...front.texts].join("\n"), notView) : [];
    const taken = new Set([...notView, ...ofFront.map((identity) => identity.id)]);
    return [...ofView, ...ofFront, ...relatedIdentities(records, queryText, taken)].slice(0, ACQUIRED_IDENTITY_CONTEXT_LIMIT);
}

/** Whether an identity can be given as a contextual one (by its status, confidence and centrality as they are now). */
function contextualCandidate(identity: AcquiredIdentityRecord, excludeIds: ReadonlySet<string>): boolean {
    return !excludeIds.has(identity.id) && identity.status !== "retired" && identity.status !== "superseded"
        && identity.confidence >= 0.45 && identity.centrality >= 0.30;
}

/**
 * 0.9.56 (T47): the identities the Character had in front in its view now, in their order, that can still be given (one retired,
 * superseded, become core or no longer confident and central enough is left out, as by the overlap of words).
 */
function identitiesOfView(records: readonly AcquiredIdentityRecord[], ids: readonly string[], excludeIds: ReadonlySet<string>): AcquiredIdentityRecord[] {
    const byId = new Map(records.map((identity) => [identity.id, identity]));
    return ids.map((id) => byId.get(id)).filter((identity): identity is AcquiredIdentityRecord => Boolean(identity) && contextualCandidate(identity!, excludeIds));
}

/** The identities related to a text (by the overlap of their words), the most related first (at most 3). */
function relatedIdentities(records: readonly AcquiredIdentityRecord[], text: string, excludeIds: ReadonlySet<string>): AcquiredIdentityRecord[] {
    const query = text.trim();
    if (!query) return [];
    return records
        .filter((identity) => contextualCandidate(identity, excludeIds))
        .map((identity) => {
            const related = lexicalOverlap(query, identity.statement);
            const score = related * 0.62 + identity.confidence * 0.20 + identity.centrality * 0.18;
            return { identity, related, score };
        })
        .filter(({ related }) => related >= 0.12)
        .sort((a, b) => b.score - a.score || b.identity.updatedAt.localeCompare(a.identity.updatedAt))
        .slice(0, ACQUIRED_IDENTITY_CONTEXT_LIMIT)
        .map(({ identity }) => identity);
}

/**
 * v0.8.15.18: whether a Character uses its Acquired Identity (Acquired Identity ON). The server sets it from the card; with it
 * OFF no identity goes into any prompt (what was formed is kept). The one place every prompt reads identities from.
 */
let identityInUse: (characterId: string) => boolean = () => true;
export function useAcquiredIdentityWhen(inUse: (characterId: string) => boolean): void { identityInUse = inUse; }

export function acquiredIdentityCoreContext(characterId: string, rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR): string | null {
    if (!identityInUse(characterId)) return null;
    const selected = selectCoreAcquiredIdentities(loadAcquiredIdentities(characterId, rootDir));
    if (selected.length === 0) return null;
    return `# Acquired Identity\n` +
        `- These are durable self-understandings this character formed through lived experience or self-reflection.\n` +
        `- Character Card / Core Personality is always higher priority. Treat Acquired Identity as growth within that boundary, never as permission to rewrite the Character Card.\n` +
        selected.map((identity) => `- ${promptField(identity.statement, Number.POSITIVE_INFINITY)}`).join("\n"); // v0.8.22.83: whole (until then 1,200 characters)
}

export function acquiredIdentityContextualContext(
    characterId: string,
    queryText: string,
    rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR,
): string | null {
    const records = acquiredIdentitiesInUse(characterId, rootDir);
    return records ? contextualIdentityText(records, queryText) : null;
}

/** T47: the identities a Character can be given now (read once for a reply); null with its Acquired Identity OFF. */
export function acquiredIdentitiesInUse(characterId: string, rootDir = DEFAULT_SEMANTIC_KNOWLEDGE_DIR): AcquiredIdentityRecord[] | null {
    return identityInUse(characterId) ? loadAcquiredIdentities(characterId, rootDir) : null;
}

/** The contextual identities as the prompt gives them (T47: those of the topic in front first); null when none is related. */
export function contextualIdentityText(records: readonly AcquiredIdentityRecord[], queryText: string, front?: IdentityFront | null): string | null {
    return contextualIdentities(records, queryText, front).text;
}

/**
 * The contextual identities chosen for a reply (0.9.56, T47: those of the view it is in now first) and the prompt's section of
 * them (null when none is chosen).
 */
export function contextualIdentities(records: readonly AcquiredIdentityRecord[], queryText: string, front?: IdentityFront | null, view?: IdentityView | null): { selected: AcquiredIdentityRecord[]; text: string | null } {
    const core = selectCoreAcquiredIdentities(records);
    const selected = selectContextualAcquiredIdentities(records, queryText, new Set(core.map((identity) => identity.id)), front, view);
    const ofView = view ? selected.filter((identity) => view.ids.includes(identity.id)).length : 0;
    return { selected, text: selected.length ? contextualSection(selected, front, ofView) : null };
}

/** The prompt's section of the contextual identities chosen, `ofView` of them (the first ones) those of the view it is in now. */
function contextualSection(selected: readonly AcquiredIdentityRecord[], front: IdentityFront | null | undefined, ofView: number): string {
    return `# Acquired Identity: contextually relevant\n` +
        `- These are experience-derived self-understandings relevant to the current context but not part of the always-injected core set.\n` +
        (ofView ? `- The first ${ofView} of them are those you held in front when you last saw a scene the way you see this one.\n` : "") +
        (front ? `- The topic in front of your mind now: ${promptField(front.topic, 60)}. Those that belong to it come ${ofView ? "next" : "first"}.\n` : "") +
        `- Character Card / Core Personality remains higher priority. Candidate or challenged items are not absolute truths; use them with appropriate uncertainty.\n` +
        selected.map((identity) => `- ${promptField(identity.statement, Number.POSITIVE_INFINITY)}`).join("\n"); // v0.8.22.83: whole (until then 1,200 characters)
}
