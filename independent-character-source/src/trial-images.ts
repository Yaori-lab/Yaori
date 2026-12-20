/**
 * v0.8.19.108 (pictures in [Compare AI models] too): the pictures the Character makes in a comparison window are kept
 * here, in this process's memory only, by the window's page (`session`), so that a later reply in that window can edit them by
 * name; never on disk, never in a chat, never in what the Character remembers. A page left alone for TRIAL_IMAGE_IDLE_MS, or
 * pushed out by newer ones (more than TRIAL_IMAGE_SESSIONS pages), loses its pictures; a page keeps its newest TRIAL_IMAGES_PER_SESSION.
 * v0.8.19.137 (CAP136-03): and all the pages together keep at most TRIAL_IMAGE_MAX_BYTES (the oldest pictures go first; the newest
 * is always kept), and a page left alone loses its pictures within TRIAL_IMAGE_SWEEP_MS even when no page asks anything again.
 */
import { randomUUID } from "node:crypto";

export const TRIAL_IMAGE_SESSIONS = 16;
export const TRIAL_IMAGES_PER_SESSION = 64;
export const TRIAL_IMAGE_IDLE_MS = 6 * 60 * 60_000;
export const TRIAL_IMAGE_MAX_BYTES = 256 * 1024 * 1024;
export const TRIAL_IMAGE_SWEEP_MS = 10 * 60_000;

type Images = Map<string, { name: string; bytes: Buffer }>;
type Session = { images: Images; touched: number };

/**
 * v0.8.19.222 (test review of 0.8.19.221, T3): the pictures of the pages as one store with its bound of bytes. The Character has one
 * (below); a test makes its own with a smaller bound and reads what it keeps through trialImage. Before, a module-wide setter of the
 * bound and two readers of the store's counts were there for the tests only.
 */
export class TrialImageStore {
    private readonly sessions = new Map<string, Session>();
    private keptBytes = 0;
    private readonly maxBytes: number;

    constructor(maxBytes = TRIAL_IMAGE_MAX_BYTES) { this.maxBytes = maxBytes; }

    private dropSession(key: string): void {
        for (const image of this.sessions.get(key)?.images.values() ?? []) this.keptBytes -= image.bytes.length;
        this.sessions.delete(key);
    }
    private dropImage(images: Images, id: string): void {
        this.keptBytes -= images.get(id)?.bytes.length ?? 0;
        images.delete(id);
    }
    /** The pages left alone longer than TRIAL_IMAGE_IDLE_MS, gone. */
    sweep(now = Date.now()): void {
        for (const [key, value] of this.sessions) if (now - value.touched > TRIAL_IMAGE_IDLE_MS) this.dropSession(key);
    }
    /** The oldest pictures (of the oldest pages first) go until the kept bytes fit; `keep` (the newest) stays. */
    private fitBytes(keep: string): void {
        for (const found of this.sessions.values()) {
            for (const id of [...found.images.keys()].filter((key) => key !== keep)) if (this.keptBytes > this.maxBytes) this.dropImage(found.images, id);
        }
    }
    private session(id: string, now: number): Session {
        this.sweep(now);
        let found = this.sessions.get(id);
        if (!found) {
            found = { images: new Map(), touched: now };
            this.sessions.set(id, found);
            while (this.sessions.size > TRIAL_IMAGE_SESSIONS) this.dropSession(this.sessions.keys().next().value!);
        }
        found.touched = now;
        return found;
    }
    /** Keeps a picture of a page; its id (the reference the page sends back with the conversation). */
    keep(sessionId: string, name: string, bytes: Buffer, now = Date.now()): string {
        const images = this.session(sessionId, now).images;
        const id = `trial-image-${randomUUID()}`;
        images.set(id, { name, bytes: Buffer.from(bytes) });
        this.keptBytes += bytes.length;
        while (images.size > TRIAL_IMAGES_PER_SESSION) this.dropImage(images, images.keys().next().value!);
        this.fitBytes(id);
        return id;
    }
    /** A picture of a page, or null when it is no longer kept. */
    image(sessionId: string, id: string, now = Date.now()): { name: string; bytes: Buffer } | null {
        return this.session(sessionId, now).images.get(id) ?? null;
    }
}

/** The Character's pictures of the comparison windows. */
const store = new TrialImageStore();
const sweeper = setInterval(() => store.sweep(), TRIAL_IMAGE_SWEEP_MS);
(sweeper as { unref?: () => void }).unref?.(); // the sweep alone does not keep the Character running

/** Keeps a picture of a page; its id (the reference the page sends back with the conversation). */
export function keepTrialImage(sessionId: string, name: string, bytes: Buffer, now = Date.now()): string {
    return store.keep(sessionId, name, bytes, now);
}
/** A picture of a page, or null when it is no longer kept. */
export function trialImage(sessionId: string, id: string, now = Date.now()): { name: string; bytes: Buffer } | null {
    return store.image(sessionId, id, now);
}
