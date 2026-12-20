/**
 * v0.8.15.66: the notes the Character posted in a venue, by the venue's note ID — its own record of its own doings
 * (like the outbox's durable state), kept so that a posted note coming back through the timeline (now, or after a
 * restart) is linked to the utterance already remembered (storage.ts: the same generation, the same text) instead of
 * being remembered a second time. Misskey does not carry the Character's generation ID, so this record does.
 * `data/venues/<venueId>/published-notes.json`; the newest MAX_PUBLISHED_NOTES are kept.
 */
import { mkdirSync } from "node:fs";
import { storedJson, storedOneOf, storedShape } from "../stored-file.ts";
import path from "node:path";
import { replaceFileDurableSync } from "../durable-file.ts";

export const MAX_PUBLISHED_NOTES = 1000;

export type PublishedNote = {
    noteId: string;
    generationId: string;
    turnId: string;
    processingStartedAt: string;
    /** The utterance as remembered (the server may trim or normalize what it shows; the memory keeps its own text). */
    content: string;
    /** v0.8.15.169: the note's text as posted when it differs from the utterance (a Synthetic's line appended); absent before. */
    text?: string;
    postedAt: string;
};

type PublishedFile = { version: 1; notes: PublishedNote[] };

/** The record as `add` writes it. */
const STORED_NOTES = storedShape<PublishedFile>({ version: storedOneOf(1), notes: [{ noteId: "string", generationId: "string", turnId: "string", processingStartedAt: "string", content: "string", "text?": "string", postedAt: "string" }] });

export class PublishedNotes {
    private readonly file: string;
    private notes = new Map<string, PublishedNote>();
    constructor(venueId: string, dataRoot = path.resolve("data/venues")) {
        this.file = path.join(dataRoot, venueId, "published-notes.json");
    }

    /** Reads the record; a file of another shape is an error (nothing is assumed about it). */
    load(): void {
        this.notes = new Map();
        // v0.8.22.24 (R10): through the one entry, with the record's shape (every field `add` writes); no record yet: no notes
        const stored = storedJson(this.file, STORED_NOTES);
        for (const note of stored === null ? [] : stored.notes) this.notes.set(note.noteId, note);
    }

    get(noteId: string): PublishedNote | undefined { return this.notes.get(noteId); }
    /** The posted note of an utterance (its generation), when it was posted. */
    byGeneration(generationId: string): PublishedNote | undefined { for (const note of this.notes.values()) if (note.generationId === generationId) return note; return undefined; }
    get size(): number { return this.notes.size; }

    add(note: PublishedNote): void {
        this.notes.delete(note.noteId);
        this.notes.set(note.noteId, note);
        while (this.notes.size > MAX_PUBLISHED_NOTES) { const oldest = this.notes.keys().next().value; if (oldest === undefined) break; this.notes.delete(oldest); }
        mkdirSync(path.dirname(this.file), { recursive: true });
        const body: PublishedFile = { version: 1, notes: [...this.notes.values()] };
        replaceFileDurableSync(this.file, `${JSON.stringify(body, null, 2)}\n`);
    }
}
