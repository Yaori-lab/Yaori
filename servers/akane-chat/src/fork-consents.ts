import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { placeWritten, writeFileDurable } from "./durable-file.ts";
import { storedJson, storedObject } from "./stored-file.ts";

/**
 * v0.8.13.6: the producer's consent to a fork.
 *
 * Heaven's Door forks a Character; the fork belongs to the USER active in Akane Chat. When that USER is not the producer
 * USER of the source Character (the owner of its 1:1 chat), the owner must agree first: Heaven's Door asks for it, and
 * the producer sees "{user} wants to fork (copy) {name}. Do you agree?" with YES / NO in the source's 1:1 chat (a USER
 * element, not a chat message). An approval allows one fork by that USER and is used up by the fork's registration.
 *
 * Kept in data/fork-consents.json (atomic writes): one entry per (source Character, requesting USER).
 */
export type ForkConsentState = "pending" | "approved" | "declined";
export type ForkConsentEntry = {
    characterId: string;
    requesterUserId: string;
    requestedAt: string;
    /** v0.8.15.150: "reserved" while a fork (`reservedFor`) is being registered with the approval. */
    state: ForkConsentState | "reserved";
    answeredAt?: string;
    reservedFor?: string;
};
type ForkConsentFile = { version: 1; consents: ForkConsentEntry[] };
export const FORK_CONSENTS_FILE = path.resolve("data/fork-consents.json");
const STATES = new Set<unknown>(["pending", "approved", "declined", "reserved"]);

/**
 * v0.8.15.149 (SA148-02 of the static analysis of v0.8.15.148): the file as read, or an error naming it. A file of another
 * version or shape, or with an entry that is not a consent, is refused and left as it is (until 148.1 it was read as
 * empty, and the next save overwrote it).
 */
function parseConsentFile(raw: unknown, file: string): ForkConsentFile {
    const value = raw as Partial<ForkConsentFile> | null;
    if (!value || value.version !== 1 || !Array.isArray(value.consents)) throw new Error(`${file} is not a fork consent file of version 1; it was not changed.`);
    if (!value.consents.every(isConsentEntry)) throw new Error(`${file} has an entry that is not a fork consent; it was not changed.`);
    return { version: 1, consents: value.consents };
}
/** 0.9.7 (T54, R24: parseConsentFile, 17, by its parts): an entry of the file is a consent (who, by whom, when, its state). */
function isConsentEntry(item: unknown): boolean {
    const entry = item as Partial<ForkConsentEntry> | null;
    return Boolean(entry) && typeof entry === "object" && nonEmpty(entry!.characterId) && nonEmpty(entry!.requesterUserId)
        && typeof entry!.requestedAt === "string" && STATES.has(entry!.state) && optionalText(entry!.answeredAt) && optionalText(entry!.reservedFor);
}
const nonEmpty = (value: unknown): boolean => typeof value === "string" && value !== "";
const optionalText = (value: unknown): boolean => value === undefined || typeof value === "string";

export class ForkConsents {
    private readonly file: string;
    private state: ForkConsentFile | null = null;
    private chain: Promise<unknown> = Promise.resolve();
    constructor(file = FORK_CONSENTS_FILE) { this.file = file; }
    private serial<T>(work: (state: ForkConsentFile) => T, save = false): Promise<T> {
        const run = this.chain.then(async () => {
            if (!this.state) {
                const stored = storedJson(this.file, storedObject); // v0.8.20.13 (R10): the one entry; null only when there is no file
                this.state = stored === null ? { version: 1, consents: [] } : parseConsentFile(stored, this.file);
            }
            if (!save) return work(this.state);
            // v0.8.15.149 (SA148-01): a change is made on a copy, which becomes the state only once it is saved (until 148.1
            // a failed save left the change in memory: an approval that was never written was used).
            const draft = structuredClone(this.state);
            const result = work(draft);
            await mkdir(path.dirname(this.file), { recursive: true });
            const temp = `${this.file}.${randomUUID()}.tmp`;
            await writeFileDurable(temp, `${JSON.stringify(draft, null, 2)}\n`, "utf8");
            await placeWritten(temp, this.file);
            this.state = draft;
            return result;
        });
        this.chain = run.catch(() => undefined);
        return run;
    }
    /** The consent state of this USER for forking this Character ("none": never asked, or used up). */
    stateOf(characterId: string, requesterUserId: string): Promise<ForkConsentState | "none"> {
        return this.serial((state) => {
            const found = state.consents.find((item) => item.characterId === characterId && item.requesterUserId === requesterUserId)?.state ?? "none";
            return found === "reserved" ? "none" : found; // a fork is being registered with it: not usable for another
        });
    }
    /** Ask the owner (again, after a NO). An approval already given stays. */
    request(characterId: string, requesterUserId: string, nowMs = Date.now()): Promise<ForkConsentState> {
        return this.serial((state) => {
            const existing = state.consents.find((item) => item.characterId === characterId && item.requesterUserId === requesterUserId);
            if (existing && existing.state !== "declined") return existing.state === "reserved" ? "approved" : existing.state;
            state.consents = state.consents.filter((item) => item !== existing);
            state.consents.push({ characterId, requesterUserId, requestedAt: new Date(nowMs).toISOString(), state: "pending" });
            return "pending" as const;
        }, true);
    }
    /** The pending requests for this Character, oldest first (shown one at a time in its 1:1 chat). */
    pendingFor(characterId: string): Promise<ForkConsentEntry[]> {
        return this.serial((state) => structuredClone(state.consents.filter((item) => item.characterId === characterId && item.state === "pending")));
    }
    /** The owner's answer. null when there is no such pending request. */
    answer(characterId: string, requesterUserId: string, approve: boolean, nowMs = Date.now()): Promise<ForkConsentEntry | null> {
        return this.serial((state) => {
            const entry = state.consents.find((item) => item.characterId === characterId && item.requesterUserId === requesterUserId && item.state === "pending");
            if (!entry) return null;
            entry.state = approve ? "approved" : "declined"; entry.answeredAt = new Date(nowMs).toISOString();
            return structuredClone(entry);
        }, true);
    }
    /**
     * v0.8.15.149 (SA148-03): takes this USER's approval for one fork in a single step: the approval is removed and returned
     * (null when there is none), so two forks at once cannot both use it. `restore` gives it back when the fork is not
     * registered after all.
     */
    take(characterId: string, requesterUserId: string, forkId = ""): Promise<ForkConsentEntry | null> {
        return this.serial((state) => {
            const entry = state.consents.find((item) => item.characterId === characterId && item.requesterUserId === requesterUserId && item.state === "approved");
            if (!entry) return null;
            const taken = structuredClone(entry);
            // v0.8.15.150 (SA1491-03 of the static analysis of v0.8.15.149.1): kept as "reserved" for the fork until the
            // registration is settled (consume / restore), so a stop in between loses nothing: reconcile() settles it at the
            // next start. Until 149.1 the approval was removed at once, and a stop before the registration lost it.
            entry.state = "reserved";
            entry.reservedFor = forkId;
            return taken;
        }, true);
    }
    /** An approval taken for a fork that was not registered: it is approved again (unless the pair has a newer entry). */
    restore(entry: ForkConsentEntry): Promise<void> {
        return this.serial((state) => {
            const reserved = state.consents.find((item) => item.characterId === entry.characterId && item.requesterUserId === entry.requesterUserId);
            if (reserved?.state === "reserved") { reserved.state = "approved"; delete reserved.reservedFor; return; }
            if (reserved) return;
            state.consents.push({ ...structuredClone(entry), state: "approved" });
        }, true);
    }
    /**
     * v0.8.15.150 (SA1491-03): at a start, the approvals left reserved by a stop during a fork's registration are settled:
     * used up when that fork is registered, approved again when it is not.
     */
    reconcile(isRegistered: (forkId: string) => boolean): Promise<number> {
        return this.serial((state) => {
            let settled = 0;
            state.consents = state.consents.filter((item) => {
                if (item.state !== "reserved") return true;
                settled += 1;
                if (item.reservedFor && isRegistered(item.reservedFor)) return false;
                item.state = "approved"; delete item.reservedFor;
                return true;
            });
            return settled;
        }, true);
    }
    /** A fork was registered with this approval: it is used up. */
    consume(characterId: string, requesterUserId: string): Promise<void> {
        return this.serial((state) => { state.consents = state.consents.filter((item) => !(item.characterId === characterId && item.requesterUserId === requesterUserId)); }, true);
    }
    /** A Character that is no longer registered, or a USER that was deleted: its entries are dropped. */
    forget(id: string): Promise<void> {
        return this.serial((state) => { state.consents = state.consents.filter((item) => item.characterId !== id && item.requesterUserId !== id); }, true);
    }
}

export const forkConsents = new ForkConsents();
