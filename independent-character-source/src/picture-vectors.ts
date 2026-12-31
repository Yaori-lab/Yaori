/**
 * T160 (the pictures pasted in the chats recalled too, with an Embedding model that takes images): the
 * pictures the Character remembers (the PNGs of data/attachments, attachments.ts rememberedPictures) are given a vector by
 * each of its Embedding models that embeds pictures (models.json `vision`; EmbeddingClient.embedPictures: Google's
 * gemini-embedding-2). The vector is in the same space as a text's, so a picture can be found by what it shows.
 *
 * A picture's vector of one model is a copy made again from the picture (R10: a copy that can be made again), kept beside it:
 *   data/attachments/<id>/vectors/<the model's slot>.vec
 *   in the form of the RAG documents' vectors (rag-vectors.ts encodeRagVectors) with one row; the header's `text` is the
 *   SHA-256 of the picture its record (meta.json) says. A file that cannot be read, of another model or of another picture
 *   is said in the log and made again; the files of a model that is no longer the Character's are removed.
 * They are made when the Character starts, after each night's consolidation, by the memory settling while it is a book (T169,
 * memory-settle.ts: all that are missing, at once), and (T161) when a reply finds some missing (in
 * the background; that reply looks without them), one picture a request (a picture that fails is said and tried again after
 * PICTURE_VECTOR_RETRY_MS; the others are made). One run at a time. No table is added (R07, R11, R12).
 *
 * T161: the pictures nearest the conversation (`nearest`): each model's ranking of the pictures, put together by rank (rank-fusion.ts).
 * T295 (a picture asked about by what it shows was not found: the messages joined into one text drowned the one that asked): a
 * model ranks the pictures by the messages of the conversation (the cosine of their vectors; each message's vector
 * made once, query-embedding-cache.ts), and says which message found each.
 * No floor: they are offered to the Character's Deliberate Look, which chooses whether to look (R09; deliberate-look.ts).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { attachmentVectorDir, loadAttachmentOriginal, rememberedPictures, type RememberedPicture, type RememberedPictureCache } from "./attachments.ts";
import { writeFileDurableSync } from "./durable-file.ts";
import { ReadWhileSame } from "./file-stamp.ts";
import type { EmbeddingClient, EmbedPictures } from "./embedding-client.ts";
import { createLongMemoryAdditionalEmbeddingClients, createLongMemoryEmbeddingClient } from "./long-term-memory-embedding.ts";
import { embedQueryTexts } from "./query-embedding-cache.ts";
import { decodeRagVectors, encodeRagVectors, messageOf, RAG_QUERY_MAX_CHARS, RAG_VECTOR_RETRY_MS, sameSlot, slotName, slotOf, sourceOf } from "./rag-vectors.ts";
import { reciprocalRankFusion } from "./rank-fusion.ts";
import { rankByDense, unitDense } from "./sparse-embedding.ts";
import { StoredDataError } from "./stored-file.ts";

/** A picture whose vector could not be made is asked again after this long (as a RAG document's: rag-vectors.ts). */
export const PICTURE_VECTOR_RETRY_MS = RAG_VECTOR_RETRY_MS;

/** T295: a picture found by what it shows, with the message (its place among those asked with) it was found by. */
export type NearPicture = RememberedPicture & { nearMessage: number };

/** An Embedding model that embeds pictures, with what embeds them. */
type PictureClient = { client: EmbeddingClient; embedPictures: EmbedPictures };

export class PictureVectorIndex {
    private readonly clients: () => readonly EmbeddingClient[];
    private readonly now: () => number;
    private making: Promise<void> | null = null;
    private again = false;
    /** When the vector of a picture by a model (`<id> <slot>`) last failed. */
    private readonly failedAt = new Map<string, number>();
    /** T177: the records that could not be read, each said once here (the entry says the error itself). */
    private readonly unreadableSaid = new Set<string>();
    /** T187: the records of the pictures read (read again only when changed: attachments.ts). */
    private readonly records: RememberedPictureCache = new ReadWhileSame();
    /** T187: the vector files read (read again only when changed: file-stamp.ts); a file not of its picture and model keeps null. */
    private readonly vectors = new ReadWhileSame<{ sha256: string; dense: Float32Array | null }>();

    constructor(clients: () => readonly EmbeddingClient[], now: () => number = Date.now) { this.clients = clients; this.now = now; }

    /** The Character's Embedding models in use that embed pictures. */
    private pictureClients(): PictureClient[] {
        return this.clients().flatMap((client) => {
            const embedPictures = client.enabled() ? client.embedPictures : undefined;
            return embedPictures ? [{ client, embedPictures }] : [];
        });
    }
    /**
     * T177: the pictures the Character remembers (attachments.ts rememberedPictures). A record that cannot be read leaves only its
     * own picture out, said in the log once (R10); the others are given vectors and looked for as before.
     */
    pictures(): RememberedPicture[] {
        const pictures = rememberedPictures((error) => {
            if (this.unreadableSaid.has(error.file)) return;
            this.unreadableSaid.add(error.file);
            console.error(`[PictureVectors] a picture's record cannot be read, so that picture is given no vector and is not looked for by what it shows: ${error.file}`);
        }, this.records);
        this.forgetGone(pictures);
        return pictures;
    }
    /** T187 (audit 0.8.23.52, viewpoint 2): the failures and the vectors kept of pictures no longer remembered are let go. */
    private forgetGone(pictures: readonly RememberedPicture[]): void {
        const ids = new Set(pictures.map((picture) => picture.ref.id));
        for (const key of this.failedAt.keys()) if (!ids.has(key.slice(0, key.indexOf(" ")))) this.failedAt.delete(key);
        const dirs = new Set(pictures.map((picture) => attachmentVectorDir(picture.ref.id)));
        this.vectors.keepOnly((file) => dirs.has(path.dirname(file)));
    }
    /** Where a picture's vector of a model is kept. */
    fileOf(picture: RememberedPicture, client: EmbeddingClient): string {
        return path.join(attachmentVectorDir(picture.ref.id), `${slotName(slotOf(client))}.vec`);
    }
    /** The picture's vector of the model as kept (unit length); null when there is none, or (said in the log) it is not of this picture and model. */
    vectorOf(picture: RememberedPicture, client: EmbeddingClient): Float32Array | null {
        const file = this.fileOf(picture, client);
        // T187: a vector already read is read again only when its file changed (or its picture's record says another picture)
        const read = () => ({ sha256: picture.sha256, dense: this.readVector(picture, client, file) });
        let kept = this.vectors.get(file, read);
        if (kept && kept.sha256 !== picture.sha256) { this.vectors.forget(file); kept = this.vectors.get(file, read); }
        return kept?.dense ?? null;
    }
    /** The vector file read: the vector when it is of this picture and model; null (said in the log) otherwise. */
    private readVector(picture: RememberedPicture, client: EmbeddingClient, file: string): Float32Array | null {
        let bytes: Buffer;
        try { bytes = readFileSync(file); }
        catch (error) {
            if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
            console.warn(`[PictureVectors] ${picture.ref.name}: its vector of ${sourceOf(client)} cannot be read; it is made again: ${messageOf(error)}`);
            return null;
        }
        const stored = decodeRagVectors(bytes);
        const dense = stored?.rows.length === 1 ? stored.rows[0]!.dense : null;
        if (stored && dense?.length && stored.text === picture.sha256 && sameSlot(stored.slot, slotOf(client))) return dense;
        console.warn(`[PictureVectors] ${picture.ref.name}: its vector file of ${sourceOf(client)} is not of this picture and model; it is made again`);
        return null;
    }

    /** Makes the vectors that are missing; a call while a run is under way has that run go round once more. Nothing is thrown. */
    make(characterId: string): Promise<void> {
        this.again = this.making !== null;
        this.making ??= this.run(characterId).finally(() => { this.making = null; });
        return this.making;
    }
    private async run(characterId: string): Promise<void> {
        do {
            this.again = false;
            try { await this.makeMissing(characterId); }
            catch (error) { console.error(`[PictureVectors] the pictures' vectors could not be made: ${messageOf(error)}`); }
        } while (this.again);
    }
    /** T169: the vectors still missing, one per picture and model (the memory settling's count, memory-settle.ts); T177: a picture whose record cannot be read is not counted (said: pictures). */
    missingCount(): number {
        const pictures = this.pictures();
        return this.pictureClients().reduce((sum, { client }) => sum + pictures.filter((picture) => !this.vectorOf(picture, client) && this.mayTry(picture, client)).length, 0);
    }
    /** The vectors that are missing made, one picture a request; `onMade` is told of each made and `shouldStop` asked before each (T169: the memory settling, memory-settle.ts). T177: a picture whose record cannot be read is left out (said: pictures). */
    async makeMissing(characterId: string, onMade: () => void = () => {}, shouldStop: () => boolean = () => false): Promise<void> {
        const pictures = this.pictures();
        const clients = this.pictureClients();
        for (const one of clients) {
            let made = 0;
            for (const picture of pictures) {
                if (shouldStop()) return;
                if (this.vectorOf(picture, one.client) || !this.mayTry(picture, one.client)) continue;
                if (await this.makeOne(picture, one, characterId)) { made += 1; onMade(); }
            }
            if (made) console.log(`[PictureVectors] vectors made: ${made} picture${made === 1 ? "" : "s"} / model=${sourceOf(one.client)}`);
        }
        // the files of the models the Character no longer has go, only while every model it has is in use: one not in use now (a
        // key taken away for a while) may not say what it is, and its files are kept
        if (clients.length && this.clients().every((client) => client.enabled())) this.sweep(pictures, clients.map((one) => one.client));
    }
    /** One picture's vector of one model made and kept; false (said in the log) when it could not be. */
    private async makeOne(picture: RememberedPicture, { client, embedPictures }: PictureClient, characterId: string): Promise<boolean> {
        try {
            const { bytes } = await loadAttachmentOriginal(picture.ref.id);
            const result = await embedPictures([bytes], undefined, { characterId, purpose: "picture_document_embedding", fallbackIndex: 0 });
            if (result.vectors.length !== 1) throw new Error(`${result.vectors.length} vectors for 1 picture`);
            const unit = unitDense(result.vectors[0]!);
            const file = this.fileOf(picture, client);
            mkdirSync(path.dirname(file), { recursive: true });
            writeFileDurableSync(file, encodeRagVectors(slotOf(client), picture.sha256, [{ bytes: new Uint8Array(unit.buffer, unit.byteOffset, unit.byteLength) }]));
            this.failedAt.delete(this.failureKey(picture, client));
            return true;
        } catch (error) {
            this.failedAt.set(this.failureKey(picture, client), this.now());
            // the picture remembered cannot be read (its original missing, or not what its record says): an error (R10), and no
            // vector is made from it; a model that could not answer is said and asked again
            if (error instanceof StoredDataError) console.error(`[PictureVectors] ${picture.ref.name}: the picture remembered cannot be read, so no vector of ${sourceOf(client)} is made: ${messageOf(error)}`);
            else console.warn(`[PictureVectors] ${picture.ref.name}: its vector of ${sourceOf(client)} could not be made (tried again the next time): ${messageOf(error)}`);
            return false;
        }
    }
    private failureKey(picture: RememberedPicture, client: EmbeddingClient): string { return `${picture.ref.id} ${slotName(slotOf(client))}`; }
    /** Whether a picture's vector is asked for now: never failed, or failed PICTURE_VECTOR_RETRY_MS ago or more. */
    private mayTry(picture: RememberedPicture, client: EmbeddingClient): boolean {
        const failed = this.failedAt.get(this.failureKey(picture, client));
        return failed === undefined || this.now() - failed >= PICTURE_VECTOR_RETRY_MS;
    }

    /**
     * T161: the pictures the Character remembers whose vectors are nearest the conversation, the best first, at most `count`
     * (none without a model that embeds pictures). T295: the conversation is its messages, each asked alone (its last
     * RAG_QUERY_MAX_CHARS characters); each message's nearest picture first (rankingOf). Those of `skip` (listed or given already)
     * are not ranked, so they take no message's place. A picture still without a vector is not
     * ranked, and its vector is made in the background. Nothing is thrown: a model whose query cannot be embedded is said and left out; T177: a picture whose record cannot be read is an error in the log (R10) and only it is not offered.
     */
    async nearest(messages: readonly string[], characterId: string, count: number, skip: ReadonlySet<string> = new Set()): Promise<NearPicture[]> {
        const texts = messages.map((message) => Array.from(message.trim()).slice(-RAG_QUERY_MAX_CHARS).join(""));
        const clients = this.pictureClients();
        if (!texts.some(Boolean) || !clients.length || count <= 0) return [];
        let pictures: RememberedPicture[];
        try { pictures = this.pictures(); }
        catch (error) { console.error(`[PictureVectors] the pictures are not looked for by what they show: ${messageOf(error)}`); return []; }
        if (!pictures.length) return [];
        const rankings: NearPicture[][] = [];
        let missing = false;
        for (const { client } of clients) {
            const vectors = pictures.map((picture) => ({ picture, vector: this.vectorOf(picture, client) }));
            missing ||= vectors.some((one) => !one.vector && this.mayTry(one.picture, client));
            const ranking = vectors.filter((one) => !skip.has(one.picture.ref.id)); // T295: those listed or given are not ranked
            const ranked = ranking.some((one) => one.vector) ? await this.rankingOf(client, ranking, texts, characterId, count) : [];
            if (ranked.length) rankings.push(ranked);
        }
        if (missing) void this.make(characterId);
        return reciprocalRankFusion(rankings, (picture) => picture.ref.id).slice(0, count).map((fused) => fused.item);
    }
    /**
     * One model's ranking of the pictures with a vector, each with the message it was found by (T295); none (said) when its queries
     * cannot be embedded. T295 (the audit of 0.9.74, A74-03: the other messages, each a little nearer many pictures, took every
     * place): first each message's nearest picture, the newest message first, then the rest by their nearest message.
     */
    private async rankingOf(client: EmbeddingClient, vectors: ReadonlyArray<{ picture: RememberedPicture; vector: Float32Array | null }>, texts: readonly string[], characterId: string, count: number): Promise<NearPicture[]> {
        let made: Awaited<ReturnType<typeof embedQueryTexts>>;
        try { made = await embedQueryTexts(client, texts, { characterId, purpose: "picture_query_embedding", fallbackIndex: 0 }); }
        catch (error) { console.warn(`[PictureVectors] query embedding of ${sourceOf(client)} unavailable; the pictures are looked for without it: ${messageOf(error)}`); return []; }
        const byMessage = made.map((query) => (query?.vector.length ? rankByDense(unitDense(query.vector), vectors, (one) => one.vector, vectors.length) : []));
        // T295 (A75-01): the place a message takes is one thing, the message a picture is near another: a picture is always told
        // with its nearest message (it was the message that took its place, which may be another talk). The same words said again take no second place.
        const order = nearestMessageOrder(byMessage), nearOf = new Map(order.map((one) => [one.picture, one.nearMessage]));
        const ranked = new Set<RememberedPicture>(), said = new Set<string>();
        for (let message = byMessage.length - 1; message >= 0; message--) {
            if (said.has(texts[message]!)) continue;
            said.add(texts[message]!);
            const first = byMessage[message]!.find((hit) => !ranked.has(hit.item.picture));
            if (first) ranked.add(first.item.picture);
        }
        for (const { picture } of order) ranked.add(picture);
        return [...ranked].slice(0, count).map((picture) => ({ ...picture, nearMessage: nearOf.get(picture)! }));
    }

    /** The vector files of a model that no longer embeds the Character's pictures are removed. */
    private sweep(pictures: readonly RememberedPicture[], clients: readonly EmbeddingClient[]): void {
        for (const picture of pictures) {
            const dir = attachmentVectorDir(picture.ref.id);
            if (!existsSync(dir)) continue;
            const wanted = new Set(clients.map((client) => path.basename(this.fileOf(picture, client))));
            for (const name of readdirSync(dir)) if (!wanted.has(name)) rmSync(path.join(dir, name), { force: true });
        }
    }
}

/** T295: every picture ranked by any message, by its nearest message (the cosine of their vectors; the newer of two as near), the nearest first. */
function nearestMessageOrder(byMessage: ReadonlyArray<ReadonlyArray<{ item: { picture: RememberedPicture }; similarity: number }>>): Array<{ picture: RememberedPicture; nearMessage: number }> {
    const nearest = new Map<RememberedPicture, { similarity: number; nearMessage: number }>();
    byMessage.forEach((hits, nearMessage) => {
        for (const hit of hits) {
            const kept = nearest.get(hit.item.picture);
            if (!kept || hit.similarity >= kept.similarity) nearest.set(hit.item.picture, { similarity: hit.similarity, nearMessage });
        }
    });
    return [...nearest].sort((a, b) => b[1].similarity - a[1].similarity).map(([picture, { nearMessage }]) => ({ picture, nearMessage }));
}

let characterClients: EmbeddingClient[] | null = null;
/** The Character's own index: its Embedding models of Long-term Memory (the first and those beside it), made when first asked for. */
export const pictureVectorIndex = new PictureVectorIndex(() => characterClients ??= [createLongMemoryEmbeddingClient(), ...createLongMemoryAdditionalEmbeddingClients()]);
