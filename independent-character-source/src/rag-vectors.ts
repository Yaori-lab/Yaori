/**
 * v0.8.19.216: the passages of the RAG documents searched for (rag.ts, the documents not put in every time) are ranked by the
 * Character's Embedding models too, beside the ranking by characters: an Embedding model's vectors by cosine, a sparse
 * model's weights by their score (and its dense vector, when it gives one), each list from its own floor (recall-floor.ts), as
 * Long-term Memory and Research results are recalled. rag.ts puts the rankings together by rank (rank-fusion.ts).
 *
 * The Embedding models are the Character's own (those of its AI model; config.ts embeddingsInUse and
 * getSparseEmbeddingConfigs): the ones Long-term Memory and Research results use. Without any, the search is by characters alone.
 *
 * A document's passages are given their vectors once per Embedding model and kept beside the documents:
 *   data/rag/vectors/<the document's file>.<the model's slot>.vec
 *   = the header's byte length (uint32, little-endian), the header (JSON), then one row per passage.
 *   header: { version: 1, provider, model, requestedDimensions, text, bytes, tokens? }
 *     text: the SHA-256 of the document's text the passages were cut from (another text: the vectors are made again);
 *     bytes: each row's byte length; tokens: a sparse model's token count of each row.
 *   A row is an Embedding model's vector of unit length (float32, little-endian), or a sparse model's row
 *   (sparse-embedding.ts encodeSparseRow).
 * They are made when the Character starts and when a reply finds some missing (in the background; that reply is searched
 * without that model). A model is used for the search once every document searched for has its vectors of it, so that a
 * document still without them is not ranked below the others.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { ReadWhileSame } from "./file-stamp.ts";
import path from "node:path";
import { writeFileDurableSync } from "./durable-file.ts";
import { EMBEDDING_INPUT_MAX_CHARS, type EmbeddingClient, type SparseWeights } from "./embedding-client.ts";
import { createLongMemoryAdditionalEmbeddingClients, createLongMemoryEmbeddingClient } from "./long-term-memory-embedding.ts";
import { embedQueryTexts } from "./query-embedding-cache.ts";
import { RAG_DIR, ragPassages, type RagDocument } from "./rag.ts";
import { recallFloorOf, withinRecallFloor } from "./recall-floor.ts";
import { createSparseEmbeddingClients, decodeSparseOfRow, denseOfSparse, encodeSparseRow, isSparseClient, rankByDense, rankBySparse, sparseKeyFloor, sparseKeysOf, sparseQueryOf, unitDense } from "./sparse-embedding.ts";

export const RAG_VECTOR_DIR = path.join(RAG_DIR, "vectors");
/** The passages sent to an Embedding model in one request (as Long-term Memory's memories). */
export const RAG_EMBEDDING_BATCH_SIZE = 64;
/**
 * The characters of the conversation an Embedding model is asked with: its end (the latest words say what is asked), as long
 * as a recall query (long-term-memory-recall.ts RECALL_QUERY_MAX_CHARS).
 */
export const RAG_QUERY_MAX_CHARS = EMBEDDING_INPUT_MAX_CHARS; // v0.8.22.83 (R13): the one length
/**
 * A model whose vectors could not be made is asked again by a reply after this long: a server that was not running yet is
 * found within minutes, and one that keeps failing (a rejected key) is asked six times an hour at most. A start always asks.
 */
export const RAG_VECTOR_RETRY_MS = 10 * 60_000;

type Slot = { provider: string; model: string; requestedDimensions: number };
type Row = { key: string; dense: Float32Array | null; sparse: SparseWeights | null };
/** v0.8.19.222: with the model the file says it is of (a file of another model, copied or restored over, is made again). */
type Stored = { slot: Slot; text: string; rows: Array<Omit<Row, "key">> };
type Header = Slot & { version: number; text: string; bytes: number[]; tokens?: number[] };
/** One ranking of the passages by an Embedding model: the passages' keys (rag.ts RagPassage), the best first. */
export type RagRanking = { source: string; keys: string[] };

// T160: the slot of a vector file, its name and its comparison are those of the pictures' vectors too (picture-vectors.ts)
export const slotOf = (client: EmbeddingClient): Slot => ({ provider: client.provider, model: client.model, requestedDimensions: client.requestedDimensions ?? 0 });
export const sameSlot = (a: Slot, b: Slot): boolean => a.provider === b.provider && a.model === b.model && a.requestedDimensions === b.requestedDimensions;
export const slotName = (slot: Slot): string => createHash("sha256").update(`${slot.provider}\0${slot.model}\0${slot.requestedDimensions}`).digest("hex").slice(0, 16);
export const sourceOf = (client: EmbeddingClient): string => `${client.provider}/${client.model}`;
export const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error);

/** A document's vectors of one model as written to their file. */
export function encodeRagVectors(slot: Slot, textHash: string, rows: ReadonlyArray<{ bytes: Uint8Array; tokens?: number }>): Buffer {
    const header: Header = { version: 1, ...slot, text: textHash, bytes: rows.map((row) => row.bytes.byteLength),
        ...(rows.some((row) => row.tokens !== undefined) ? { tokens: rows.map((row) => row.tokens ?? 0) } : {}) };
    const head = Buffer.from(JSON.stringify(header), "utf8");
    const length = Buffer.alloc(4);
    length.writeUInt32LE(head.byteLength);
    return Buffer.concat([length, head, ...rows.map((row) => Buffer.from(row.bytes.buffer, row.bytes.byteOffset, row.bytes.byteLength))]);
}
/** The vectors read back; null when the file is not one this program wrote whole. */
export function decodeRagVectors(file: Buffer): Stored | null {
    if (file.byteLength < 4) return null;
    const headLength = file.readUInt32LE(0);
    let header: Header;
    try { header = JSON.parse(file.subarray(4, 4 + headLength).toString("utf8")) as Header; } catch { return null; }
    if (header?.version !== 1 || typeof header.text !== "string" || !Array.isArray(header.bytes)) return null;
    const rows = rowsAfter(file, header, 4 + headLength);
    return rows ? { slot: { provider: header.provider, model: header.model, requestedDimensions: header.requestedDimensions }, text: header.text, rows } : null;
}
/** 0.9.12.8 (T54): the rows after the header, as its byte counts say, that end where the file ends; null when they do not. */
function rowsAfter(file: Buffer, header: Header, start: number): Stored["rows"] | null {
    const rows: Stored["rows"] = [];
    let at = start;
    for (const [index, bytes] of header.bytes.entries()) {
        if (!Number.isInteger(bytes) || bytes < 0 || at + bytes > file.byteLength) return null;
        const row = decodeRow(new Uint8Array(file.subarray(at, at + bytes)), header.tokens?.[index]);
        if (!row) return null;
        rows.push(row);
        at += bytes;
    }
    return at === file.byteLength ? rows : null;
}
/** One row: a sparse model's (its token count is given) or an Embedding model's vector. */
function decodeRow(bytes: Uint8Array, tokens: number | undefined): Omit<Row, "key"> | null {
    if (tokens === undefined) return bytes.byteLength % 4 === 0 ? { dense: new Float32Array(bytes.slice().buffer), sparse: null } : null;
    try { return { sparse: decodeSparseOfRow(bytes, tokens), dense: denseOfSparse(bytes, tokens) }; } catch { return null; }
}
/** A model's answer for some passages as rows to store. */
function rowsOf(client: EmbeddingClient, result: Awaited<ReturnType<EmbeddingClient["embed"]>>, count: number): Array<{ bytes: Uint8Array; tokens?: number }> {
    if (isSparseClient(client)) {
        if (result.sparse?.length !== count) throw new Error(`${sourceOf(client)}: ${result.sparse?.length ?? 0} weights for ${count} passages`);
        return result.sparse.map((weights, index) => ({ bytes: encodeSparseRow(weights, result.vectors[index]), tokens: weights.ids.length }));
    }
    if (result.vectors.length !== count) throw new Error(`${sourceOf(client)}: ${result.vectors.length} vectors for ${count} passages`);
    return result.vectors.map((vector) => { const unit = unitDense(vector); return { bytes: new Uint8Array(unit.buffer, unit.byteOffset, unit.byteLength) }; });
}

export class RagVectorIndex {
    private readonly clients: () => readonly EmbeddingClient[];
    private readonly root: string;
    private readonly now: () => number;
    private making: Promise<void> | null = null;
    /** v0.8.19.222: the latest documents asked for while a run is under way (made by the same run's next round). */
    private wanted: { documents: readonly RagDocument[]; characterId: string } | null = null;
    private readonly failedAt = new Map<string, number>();
    private readonly kept = new ReadWhileSame<Stored | null>(); // T187: read again only when the file changed (file-stamp.ts)
    private readonly hashes = new Map<string, { text: string; hash: string }>();

    constructor(clients: () => readonly EmbeddingClient[], root = process.cwd(), now: () => number = Date.now) {
        this.clients = clients;
        this.root = root;
        this.now = now;
    }

    private active(): EmbeddingClient[] { return this.clients().filter((client) => client.enabled()); }
    private fileOf(document: RagDocument, client: EmbeddingClient): string {
        return path.join(this.root, RAG_VECTOR_DIR, `${document.file}.${slotName(slotOf(client))}.vec`);
    }
    /** The SHA-256 of a document's text (kept while the text is the same). */
    private hashOf(document: RagDocument): string {
        const kept = this.hashes.get(document.file);
        if (kept?.text === document.text) return kept.hash;
        const hash = createHash("sha256").update(document.text, "utf8").digest("hex");
        this.hashes.set(document.file, { text: document.text, hash });
        return hash;
    }
    /** The vectors of a document by a model as they are on disk (read once while the file stays the same); null when none. */
    private stored(file: string): Stored | null {
        try { return this.kept.get(file, () => this.decoded(file)); } catch { this.kept.forget(file); return null; }
    }
    /** The vectors of the file as read now (null when it cannot be read: made again). */
    private decoded(file: string): Stored | null {
        let stored: Stored | null = null;
        try { stored = decodeRagVectors(readFileSync(file)); } catch { /* unreadable: made again */ }
        return stored;
    }
    /** The vectors of the document's passages as they are now; null when they are missing, of another text or of another model. */
    private current(document: RagDocument, client: EmbeddingClient): Stored | null {
        const stored = this.stored(this.fileOf(document, client));
        return this.matches(stored, document, client) ? stored : null;
    }
    /** v0.8.19.222 (test review of 0.8.19.221, U4): the file's own model must be the client's, not only its file name. */
    private matches(stored: Stored | null, document: RagDocument, client: EmbeddingClient): stored is Stored {
        return stored !== null && stored.text === this.hashOf(document) && sameSlot(stored.slot, slotOf(client));
    }
    /**
     * v0.8.19.222 (static analysis of 0.8.19.221, 09): the text kept for a document's hash is let go when the document is no longer
     * searched for. Before, every document added and removed while the Character ran stayed in memory with its whole text.
     */
    private forgetOthers(searchable: readonly RagDocument[]): void {
        const files = new Set(searchable.map((document) => document.file));
        for (const file of this.hashes.keys()) if (!files.has(file)) this.hashes.delete(file);
    }

    /**
     * Makes the vectors that are missing, of every Embedding model in use, for the documents searched for; then removes the
     * vector files that belong to no such document and model. One run at a time: a call while it runs gets that run, which then
     * makes the documents of the latest call too (v0.8.19.222, test review of 0.8.19.221, U3: before, a document changed during a run
     * waited for the next reply). Nothing is thrown: a model that fails is said and left out until it is tried again.
     */
    make(documents: readonly RagDocument[], characterId: string): Promise<void> {
        this.wanted = { documents, characterId };
        this.making ??= this.makeWanted().finally(() => { this.making = null; });
        return this.making;
    }
    private async makeWanted(): Promise<void> {
        while (this.wanted) {
            const { documents, characterId } = this.wanted;
            this.wanted = null;
            await this.makeAll(documents.filter((document) => document.mode === "search"), characterId)
                .catch((error) => console.warn(`[RAG] the passages' vectors could not be made: ${messageOf(error)}`));
        }
    }
    private async makeAll(searchable: readonly RagDocument[], characterId: string): Promise<void> {
        const clients = this.active();
        for (const client of clients) {
            try {
                for (const document of searchable) if (!this.current(document, client)) await this.makeOne(document, client, characterId);
                this.failedAt.delete(slotName(slotOf(client)));
            } catch (error) {
                this.failedAt.set(slotName(slotOf(client)), this.now());
                console.warn(`[RAG] the passages' vectors of ${sourceOf(client)} could not be made; the documents are searched without it: ${messageOf(error)}`);
            }
        }
        this.sweep(searchable, this.clients());
    }
    private async makeOne(document: RagDocument, client: EmbeddingClient, characterId: string): Promise<void> {
        const passages = ragPassages(document);
        const rows: Array<{ bytes: Uint8Array; tokens?: number }> = [];
        for (let start = 0; start < passages.length; start += RAG_EMBEDDING_BATCH_SIZE) {
            const batch = passages.slice(start, start + RAG_EMBEDDING_BATCH_SIZE);
            const result = await client.embed(batch.map((passage) => passage.text), undefined, "document", { characterId, purpose: "rag_document_embedding", fallbackIndex: 0 });
            rows.push(...rowsOf(client, result, batch.length));
        }
        const file = this.fileOf(document, client);
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileDurableSync(file, encodeRagVectors(slotOf(client), this.hashOf(document), rows));
        console.log(`[RAG] vectors made: document=${document.name} passages=${passages.length} model=${sourceOf(client)}`);
    }
    /** The vector files of a document no longer searched for, or of a model that is no longer one of the Character's, are removed. */
    private sweep(searchable: readonly RagDocument[], clients: readonly EmbeddingClient[]): void {
        this.forgetOthers(searchable);
        const dir = path.join(this.root, RAG_VECTOR_DIR);
        if (!existsSync(dir)) return;
        const wanted = new Set(searchable.flatMap((document) => clients.map((client) => path.basename(this.fileOf(document, client)))));
        for (const name of readdirSync(dir)) {
            if (wanted.has(name)) continue;
            rmSync(path.join(dir, name), { force: true });
            this.kept.forget(path.join(dir, name));
        }
    }

    /**
     * The Embedding models' rankings of the passages of the documents searched for, for the conversation `query`. A model
     * some document has no vectors of yet is left out, and the vectors are made in the background (unless they failed
     * less than RAG_VECTOR_RETRY_MS ago). Nothing is thrown: a model whose query fails is said and left out.
     */
    async rankings(documents: readonly RagDocument[], query: string, characterId: string): Promise<RagRanking[]> {
        const searchable = documents.filter((document) => document.mode === "search");
        this.forgetOthers(searchable);
        const text = Array.from(query.trim()).slice(-RAG_QUERY_MAX_CHARS).join("");
        const clients = this.active();
        if (!searchable.length || !text || !clients.length) return [];
        const ready = clients.filter((client) => searchable.every((document) => this.current(document, client)));
        if (clients.some((client) => !ready.includes(client) && this.mayRetry(client))) void this.make(documents, characterId);
        const settled = await Promise.allSettled(ready.map((client) => this.rankingsOf(client, searchable, text, characterId)));
        return settled.flatMap((outcome, index) => {
            if (outcome.status === "fulfilled") return outcome.value;
            console.warn(`[RAG] query embedding of ${sourceOf(ready[index]!)} unavailable; the documents are searched without it: ${messageOf(outcome.reason)}`);
            return [];
        });
    }
    private mayRetry(client: EmbeddingClient): boolean {
        const failed = this.failedAt.get(slotName(slotOf(client)));
        return failed === undefined || this.now() - failed >= RAG_VECTOR_RETRY_MS;
    }
    /** The passages' rows of one model, in the documents' order, each with its passage's key. */
    private rowsFor(client: EmbeddingClient, searchable: readonly RagDocument[]): Row[] {
        return searchable.flatMap((document) => (this.current(document, client)?.rows ?? []).map((row, index) => ({ key: `${document.file}#${index}`, ...row })));
    }
    private async rankingsOf(client: EmbeddingClient, searchable: readonly RagDocument[], text: string, characterId: string): Promise<RagRanking[]> {
        const [made] = await embedQueryTexts(client, [text], { characterId, purpose: "rag_query_embedding", fallbackIndex: 0 });
        if (!made) return [];
        const rows = this.rowsFor(client, searchable);
        const keysFrom = (hits: Array<{ item: Row; similarity: number }>, floor: number): string[] => withinRecallFloor(hits, floor, hits.length).map((hit) => hit.item.key);
        if (!isSparseClient(client)) {
            return [{ source: sourceOf(client), keys: keysFrom(rankByDense(unitDense(made.vector), rows, (row) => row.dense, rows.length), recallFloorOf(client)) }];
        }
        const sparse = sparseQueryOf(client, made);
        if (!sparse) return [];
        return sparseKeysOf(sparse).map((key) => ({
            source: `${sourceOf(client)}${key === "dense" ? " (dense)" : ""}`,
            keys: keysFrom(key === "weights"
                ? rankBySparse(sparse.weights, rows.filter((row) => row.sparse), (row) => row.sparse!, rows.length)
                : rankByDense(sparse.dense ?? new Float32Array(), rows, (row) => row.dense, rows.length), sparseKeyFloor(sparse, key)),
        }));
    }
}

let characterClients: EmbeddingClient[] | null = null;
/** The Character's own index: its Embedding models (the first, the ones beside it, the sparse ones), made when first asked for. */
export const ragVectorIndex = new RagVectorIndex(() => characterClients ??= [createLongMemoryEmbeddingClient(), ...createLongMemoryAdditionalEmbeddingClients(), ...createSparseEmbeddingClients()]);
