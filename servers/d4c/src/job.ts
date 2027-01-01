import { mkdirSync } from "node:fs";
import { storedJson, storedOneOf, storedOrNull, storedProblem, storedShape, type StoredPart } from "./stored-file.ts";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { Yaori, YaoriError, NeighbourSettingsError, type KeyRefusal } from "./yaori.ts";
import { Ledger } from "./ledger.ts";
import { imageOnlyPng, isCompletePng, type CardText } from "./png-card.ts";
import { chooseProducerUser, groupLedgerKey, type PlanPublic, type ResolvedPlan, type Selections } from "./plan.ts";
import { changedFiles } from "./sillytavern.ts";
import { emptyStats, type ConversationStats, type Fingerprint, type MigrationSource, type Problem, type SourceSnapshot } from "./source.ts";
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";

/**
 * The commit: one job at a time, in the order API keys → USERs → Characters (with their producer) → groups (one per
 * chat file) → chat history (each file into its own group), each item all or nothing through Yaori's own paths. Progress is in data/job.json (the page polls it). There is no global rollback:
 * on a failure the job stops, the ledger keeps what was done, and running it again (resume, or a new plan) continues.
 * Shutting D4C down stops the job after the item it is writing ("stopped"); it can be resumed later.
 * Heaven's Door (v0.8.19.1: it creates the Characters; Gold Experience until v0.8.19.0): when D4C had to start it for a run, D4C shuts it down again once the run ends (done, failed or
 * stopped); one that was already running stays running.
 */
export type JobState = "running" | "done" | "failed" | "stopped" | "interrupted";
export type Count = { done: number; total: number };
/**
 * noUser (v0.8.15.19, B1): USER messages not imported because their persona has no USER known to Akane Chat (not
 * migrated, or the USER no longer exists). They are skipped and the chat is imported without them; Akane Chat would
 * refuse such a message (409 unknown_user), so D4C never sends one.
 */
export type ChatReport = { chatId: string; title: string; kind: "character" | "group"; imported: number; alreadyThere: number; notMembers: number; noUser: number };
export type Job = {
    jobId: string; planId: string; source: string; sourceRoot: string; timeZone: string;
    state: JobState; step: string; current: string | null; startedAt: string; updatedAt: string; finishedAt?: string;
    progress: { apiKeys: Count; users: Count; characters: Count; groups: Count; chats: Count; messages: Count };
    report: {
        created: { users: Array<{ id: string; name: string }>; characters: Array<{ id: string; name: string; started: boolean }>; groups: Array<{ id: string; title: string }>; apiKeys: string[] };
        /** SillyTavern Characters merged into existing Yaori Characters (card: kept "yaori" or replaced "sillytavern"). */
        merged: Array<{ id: string; name: string; card: "yaori" | "sillytavern" }>;
        skipped: { users: number; characters: number; groups: number; apiKeys: number; chats: number };
        chats: ChatReport[];
        notImported: ConversationStats;
        /** B1: the USER messages of all finished chats skipped because their persona has no known USER (ChatReport.noUser). */
        noUser: number;
        /** v0.8.15.8: the chat whose history was being imported when the run ended (resumed from there). */
        chatInProgress?: ChatReport & { notImported: ConversationStats };
        /** Gold Experience was started by D4C for this run and shut down again afterwards. */
        goldExperienceStopped?: boolean;
        /** T99: the USERs that are in Yaori but whose picture could not be migrated (their ledger entry is not done; a later run tries the picture again). */
        userImagesNotMigrated?: Array<{ id: string; name: string }>;
        /** T346: the keys Akane Chat did not save, each as the problem `apiKeyRefused` (never the key); a later run tries them again. */
        apiKeysNotSaved?: Problem[];
    };
    error: (Problem & { message: string }) | null;
    /** For resuming: the choices and the source files as they were when the plan was made (no key values). */
    selections: Selections; resolved: ResolvedPlan; fingerprints: Fingerprint[]; plan: PlanPublic;
};

export class JobError extends Error {
    readonly problem: Problem;
    constructor(code: string, message: string, params: Record<string, string | number> = {}) { super(message); this.problem = { code, params }; }
}
class Stopped extends Error {}

export function jobFile(dataDir: string): string { return path.join(dataDir, "job.json"); }
/**
 * v0.8.22.4 (R10): data/job.json as this version writes it (saveJob), every part the page and a resume read. A job that is
 * not this (unreadable, of an earlier D4C, changed by hand) is an error naming the file and the part; nothing is filled in.
 * Until then only the seven lists of the plan and three parts of the report were looked at, and the rest was trusted.
 */
const COUNT: StoredPart = { done: "whole", total: "whole" };
const NAMED: StoredPart = { id: "string", name: "string" };
const STATS: StoredPart = { files: "whole", messages: "whole", hidden: "whole", empty: "whole", swipesDropped: "whole", reasoning: "whole", attachments: "whole", chatMetadata: "whole", unresolvedSpeakers: "whole", timestampGuesses: "whole", timestampAdjusted: "whole", invalidLines: "whole" };
const CHAT_REPORT = { chatId: "string", title: "string", kind: storedOneOf("character", "group"), imported: "whole", alreadyThere: "whole", notMembers: "whole", noUser: "whole" } as const;
const PROBLEM = { "code": "string", "params?": { "*": (value: unknown, where: string) => (typeof value === "string" || typeof value === "number" ? null : storedProblem(where, "not a string or a number")) } } as const;
const FILES: StoredPart = storedOrNull({ files: "whole", messages: "whole" });
const CARD = storedOneOf("yaori", "sillytavern");
const INCLUDED: StoredPart = { "*": { "include?": "boolean" } };
const PLAN: StoredPart = {
    planId: "string", source: "string", sourceRoot: "string", createdAt: "string", timeZone: "string",
    characters: [{
        key: "string", name: "string", fileName: "string", scope: "string", excerpt: "string", id: "string", birthDate: storedOrNull("string"), birthDateSource: "string",
        sex: storedOrNull("string"), preCyberizationSex: storedOrNull("string"), nameCollision: ["string"], migrated: storedOrNull("string"), chat: FILES,
        personaActivity: [{ personaKey: "string", messages: "whole", firstAt: "string" }], existingMatch: storedOrNull("string"), pendingMerge: storedOrNull({ id: "string", card: storedOneOf("sillytavern") }),
    }],
    users: [{ key: "string", name: "string", scope: "string", hasAvatar: "boolean", hasProfile: "boolean", id: "string", existingMatch: storedOrNull("string"), migrated: storedOrNull("string") }],
    existingUsers: [NAMED], existingCharacters: [{ id: "string", name: "string", connected: "boolean" }],
    groups: [{ key: "string", title: "string", scope: "string", memberKeys: ["string"], unresolvedMembers: ["string"], chat: FILES }],
    chats: [{ key: "string", kind: storedOneOf("character", "group"), title: "string", file: "string", "characterKey?": "string", "groupKey?": "string", memberKeys: ["string"], characterKeys: ["string"], personaKeys: ["string"], messages: "whole", groupId: storedOrNull("string"), migrated: "boolean" }],
    apiKeys: [{ secretId: "string", label: "string", sourceSlot: "string", slot: storedOrNull("string"), probe: storedOrNull(storedOneOf("payg", "subscription", "invalid", "unknown")), currentConfigured: "boolean", imported: "boolean", action: storedOneOf("import", "skip") }],
    totals: { ...(STATS as object), conversations: "whole" }, warnings: [PROBLEM],
};
const JOB: StoredPart = {
    jobId: "string", planId: "string", source: "string", sourceRoot: "string", timeZone: "string",
    state: storedOneOf("running", "done", "failed", "stopped", "interrupted"), step: "string", current: storedOrNull("string"), startedAt: "string", updatedAt: "string", "finishedAt?": "string",
    progress: { apiKeys: COUNT, users: COUNT, characters: COUNT, groups: COUNT, chats: COUNT, messages: COUNT },
    report: {
        created: { users: [NAMED], characters: [{ id: "string", name: "string", started: "boolean" }], groups: [{ id: "string", title: "string" }], apiKeys: ["string"] },
        merged: [{ id: "string", name: "string", card: CARD }],
        skipped: { users: "whole", characters: "whole", groups: "whole", apiKeys: "whole", chats: "whole" },
        chats: [CHAT_REPORT], notImported: STATS, noUser: "whole", "chatInProgress?": { ...CHAT_REPORT, notImported: STATS }, "goldExperienceStopped?": "boolean",
        "userImagesNotMigrated?": [NAMED], "apiKeysNotSaved?": [PROBLEM],
    },
    error: storedOrNull({ ...PROBLEM, message: "string" }),
    selections: {
        "characters?": { "*": { "include?": "boolean", "mode?": storedOneOf("new", "merge"), "existingId?": "string", "card?": CARD, "id?": "string", "birthDate?": "string", "sex?": "string", "preCyberizationSex?": "string" } },
        "groups?": INCLUDED, "chats?": INCLUDED,
        "users?": { "*": { "include?": "boolean", "mode?": storedOneOf("new", "existing"), "id?": "string", "existingId?": "string", "birthDate?": "string", "sex?": "string" } },
        "apiKeys?": { "*": { "action?": storedOneOf("import", "skip"), "slot?": "string" } },
    },
    resolved: {
        characters: [{ key: "string", id: "string", name: "string", birthDate: "string", sex: "string", "preCyberizationSex?": "string", "producerUserId?": "string", "merge?": CARD, migrated: storedOrNull("string") }],
        users: [{ key: "string", mode: storedOneOf("new", "existing"), id: "string", name: "string", "birthDate?": "string", "sex?": "string", migrated: storedOrNull("string") }],
        chats: [{ key: "string", kind: storedOneOf("character", "group"), id: "string", title: "string", "characterKey?": "string", memberKeys: ["string"], personaKeys: ["string"], fallbackUserId: storedOrNull("string"), groupCreated: "boolean", "folderName?": "string" }],
        apiKeys: [{ secretId: "string", slot: "string" }],
    },
    fingerprints: [{ path: "string", size: "whole", sha256: "string" }], plan: PLAN,
};
const storedJob = storedShape<Job>(JOB);
/** The stored job; null only when there is none. */
export function loadJob(dataDir: string): Job | null { return storedJson(jobFile(dataDir), storedJob); }
export function saveJob(dataDir: string, job: Job): void {
    job.updatedAt = new Date().toISOString();
    mkdirSync(dataDir, { recursive: true });
    const file = jobFile(dataDir), temp = `${file}.${process.pid}.tmp`;
    writeFileDurableSync(temp, `${JSON.stringify(job, null, 2)}\n`, "utf8");
    placeWrittenSync(temp, file);
}
const zero = (): Count => ({ done: 0, total: 0 });
/**
 * T340: what a copied Character starts with: Recent Episodic and Long-term Memory off, Complete Memory on (it takes the copied
 * chats in without a call of an AI model); the AI model and the rest are a new Character's. Many Characters are copied at once,
 * and each with the two memories on would call its AI model every night, so the user turns them on for the ones wanted.
 */
const COPIED_CHARACTER_SETTINGS = Object.freeze({ cognition: Object.freeze({ episodicMemory: false, longTermMemory: false, jsonlDirectAccess: true }) });
export function newJob(jobId: string, plan: PlanPublic, selections: Selections, resolved: ResolvedPlan, fingerprints: Fingerprint[]): Job {
    const now = new Date().toISOString();
    return {
        jobId, planId: plan.planId, source: plan.source, sourceRoot: plan.sourceRoot, timeZone: plan.timeZone, state: "running", step: "preconditions", current: null, startedAt: now, updatedAt: now,
        progress: { apiKeys: zero(), users: zero(), characters: zero(), groups: zero(), chats: zero(), messages: zero() },
        report: { created: { users: [], characters: [], groups: [], apiKeys: [] }, merged: [], skipped: { users: 0, characters: 0, groups: 0, apiKeys: 0, chats: 0 }, chats: [], notImported: emptyStats(), noUser: 0 },
        error: null, selections, resolved, fingerprints, plan,
    };
}

const MAX_CHUNK_MESSAGES = 500;
const MAX_CHUNK_BYTES = 4 * 1024 * 1024;

export type JobContext = {
    yaori: Yaori; ledger: Ledger; source: MigrationSource; snapshot: SourceSnapshot; dataDir: string;
    stopRequested(): boolean;
    /** Waits for Gold Experience after asking Akane Chat to start it (ms). */
    geWaitMs?: number;
    /** Set by checkPreconditions when D4C started Gold Experience for this run (it is shut down again afterwards). */
    geStartedForRun?: boolean;
};

/** Everything that must hold before (and while) writing: Akane Chat and Gold Experience run, versions match, no maintenance screen runs. */
export async function checkPreconditions(ctx: JobContext, { startGe }: { startGe: boolean }): Promise<void> {
    const { yaori } = ctx;
    if (!(await yaori.chatRunning())) throw new JobError("chatNotRunning", "Akane Chat is not running.");
    let ge = await yaori.creationHealth();
    if (!ge && startGe) {
        try { await yaori.startCreation(); } catch { /* reported below */ }
        // Remembered even if it does not come up in time: it may still start, and then it is not D4C's to keep.
        ctx.geStartedForRun = true;
        const until = Date.now() + (ctx.geWaitMs ?? 60_000);
        while (!ge && Date.now() < until) { await new Promise((r) => setTimeout(r, Math.min(1000, ctx.geWaitMs ?? 1000))); ge = await yaori.creationHealth(); }
    }
    if (!ge) throw new JobError("geNotRunning", "Heaven's Door (which creates the Characters) is not running. Open it from Akane Chat, then try again.");
    const sourceVersion = yaori.sourceVersion();
    if (ge.version !== sourceVersion) throw new JobError("versionMismatch", `Heaven's Door is ${ge.version} but IC-Source is ${sourceVersion ?? "(not found)"}. Update the installation with Deploy first.`, { ge: ge.version, source: sourceVersion ?? "-" });
    await checkNoMaintenance(ctx);
}
async function checkNoMaintenance(ctx: JobContext): Promise<void> {
    // v0.8.18.0: Crazy Diamond is gone; Akane Chat's revival is refused while D4C writes (Akane Chat's migration guard).
    // v0.8.19.1 (Heaven's Door, which creates the Characters, may start during a migration; only its maintenance is refused): Heaven's Door runs during the migration; what its screens would change is refused by its own migration
    // guard while D4C writes (until v0.8.19.0 a running Heaven's Door stopped the migration here: maintenanceRunning).
    void ctx;
}

/**
 * After a run (or a commit that did not start one): shut Gold Experience down again if D4C started it for this run.
 * Uses Gold Experience's own shutdown (POST /api/admin/shutdown, the same one the Launcher's stop-all uses) and waits
 * until it is gone. Never throws; returns whether it was stopped.
 */
export async function releaseGoldExperience(ctx: JobContext): Promise<boolean> {
    if (!ctx.geStartedForRun) return false;
    ctx.geStartedForRun = false;
    try { return await ctx.yaori.stopCreation(ctx.geWaitMs ?? 60_000); }
    catch { return false; }
}

/** runJob, then Gold Experience shut down again if D4C started it (recorded in the job's report). */
export async function runMigration(ctx: JobContext, job: Job): Promise<Job> {
    try { await runJob(ctx, job); }
    finally {
        if (await releaseGoldExperience(ctx)) { job.report.goldExperienceStopped = true; saveJob(ctx.dataDir, job); }
    }
    return job;
}

/**
 * The migration of a job, step by step (a resumed job goes through every step again; what is done is skipped).
 * v0.8.19.92 (the next ten most complex functions to 20 or less, by meaning; runJob was 121): the steps are the
 * methods of MigrationRun, in the order and with the effects of the one function before.
 */
export async function runJob(ctx: JobContext, job: Job): Promise<Job> {
    const run = new MigrationRun(ctx, job);
    try {
        await run.prepare();
        await run.importApiKeys();
        await run.importUsers();
        await run.importCharacters();
        await run.createGroups();
        await run.importChats();
        await run.finish();
    } catch (error) {
        if (error instanceof Stopped) { job.state = "stopped"; job.finishedAt = new Date().toISOString(); saveJob(ctx.dataDir, job); return job; }
        job.state = "failed"; job.finishedAt = new Date().toISOString();
        job.error = jobFailure(job, error);
        saveJob(ctx.dataDir, job);
    }
    return job;
}

/**
 * v0.8.22.75: an API key Akane Chat did not save, as the values of a problem (strings and numbers only: data/job.json):
 * the item, the kind, the service's status ("" without an answer) and words, and Akane Chat's own words by name (`said`,
 * "" when none) with their values as `said.<name>`. The page makes them a sentence in its language (app.js keyRefusalParams).
 */
function keyRefusalParams(refused: KeyRefusal, item: string): Record<string, string | number> {
    const said = refused.said?.params ? Object.fromEntries(Object.entries(refused.said.params).map(([name, value]) => [`said.${name}`, String(value)])) : {};
    return { item, kind: refused.kind, status: refused.status ?? "", message: refused.message, said: refused.said?.code ?? "", ...said };
}

/** v0.8.19.92 (from runJob): what a failed job reports: a job's or a neighbour's problem as it is, Akane Chat's refusal with the item, else unexpected. */
function jobFailure(job: Job, error: unknown): Job["error"] {
    if (error instanceof JobError || error instanceof NeighbourSettingsError) return { ...error.problem, message: error.message };
    if (error instanceof YaoriError) return { code: "yaoriRefused", params: { message: error.message, item: job.current ?? "" }, message: error.message };
    const message = error instanceof Error ? error.message : String(error);
    return { code: "unexpected", params: { message }, message };
}

/** T348: the name of the USER Akane Chat starts with (its config.ts DEFAULT_USER). */
const UNNAMED_USER = "USER";
type ChatConfig = Awaited<ReturnType<Yaori["chatConfig"]>>;
type ChatTarget = { key: string; chatId: string; title: string; kind: "character" | "group"; members: Map<string, string> };
type ResolvedCharacter = ResolvedPlan["characters"][number];
type ResolvedChat = ResolvedPlan["chats"][number];

/** v0.8.19.92: one run of a job: what its steps share (the ledger's keys, Akane Chat's state, the ids made so far). */
class MigrationRun {
    private readonly ctx: JobContext;
    private readonly job: Job;
    /** what this job itself created, merged or imported in an earlier run (done, not "skipped") */
    private readonly ours: { apiKeys: Set<string>; users: Set<string>; characters: Set<string>; groups: Set<string>; chats: Set<string> };
    /** v0.8.15.135: a file's size and time when it was last found unchanged (not hashed again while they are the same) */
    private readonly unchangedAt = new Map<string, string>();
    private config: ChatConfig = { users: [], activeUserId: null, groups: [], characters: [] };
    private existing = { character: new Set<string>(), user: new Set<string>(), group: new Set<string>() };
    private readonly userIds = new Map<string, string>();
    private readonly characterIds = new Map<string, string>();
    private readonly groupMembers = new Map<string, string[]>();

    // (fields, not parameter properties: Node runs this TypeScript by stripping types only)
    constructor(ctx: JobContext, job: Job) {
        this.ctx = ctx; this.job = job;
        this.ours = {
            apiKeys: new Set(job.report.created.apiKeys), users: new Set(job.report.created.users.map((u) => u.id)),
            characters: new Set([...job.report.created.characters.map((c) => c.id), ...job.report.merged.map((m) => m.id)]),
            groups: new Set(job.report.created.groups.map((g) => g.id)), chats: new Set(job.report.chats.map((c) => c.chatId)),
        };
    }
    private save(): void { saveJob(this.ctx.dataDir, this.job); }
    private lkey(itemKey: string): string { return Ledger.key(this.ctx.snapshot.source, this.ctx.snapshot.root, itemKey); }
    private async checkpoint(): Promise<void> { if (this.ctx.stopRequested()) throw new Stopped(); this.save(); }
    /** an item of this kind the ledger says was made, and Akane Chat still has: its Yaori id */
    private already(kind: "character" | "user" | "group", itemKey: string): string | null {
        const entry = this.ctx.ledger.get(this.lkey(itemKey));
        return entry?.kind === kind && this.existing[kind].has(entry.yaoriId) ? entry.yaoriId : null;
    }

    /**
     * v0.8.15.135 (E1341-01 of the efficiency review of v0.8.15.134.1): a file found unchanged (size and SHA-256) is not
     * hashed again before each chat while its size and modification time are still those taken before that check
     * (RisuAI keeps every chat in one save file, which was read whole once per chat).
     */
    private async checkFiles(items: Fingerprint[]): Promise<string[]> {
        const statOf = async (file: string): Promise<string | null> => { try { const info = await stat(file); return `${info.size}:${info.mtimeMs}`; } catch { return null; } };
        const before = new Map<string, string | null>();
        for (const item of items) before.set(item.path, await statOf(item.path));
        const toHash = items.filter((item) => before.get(item.path) === null || before.get(item.path) !== this.unchangedAt.get(item.path));
        const changed = await changedFiles(toHash);
        for (const item of toHash) { const seen = before.get(item.path); if (!changed.includes(item.path) && seen) this.unchangedAt.set(item.path, seen); }
        return changed;
    }

    /** the job running; its counts from zero; Gold Experience; the source's files as scanned; Akane Chat's state; the merge targets running */
    async prepare(): Promise<void> {
        const { job } = this;
        job.state = "running"; job.error = null; job.step = "preconditions";
        // v0.8.15.8: a resumed job counts every step again from zero. Items this job itself created, merged or imported in
        // an earlier run are done, not "skipped" (only what was there before this job is); before, both were counted twice.
        for (const count of Object.values(job.progress)) { count.done = 0; count.total = 0; }
        job.report.skipped = { users: 0, characters: 0, groups: 0, apiKeys: 0, chats: 0 };
        this.save();
        await checkPreconditions(this.ctx, { startGe: true });
        const changed = await this.checkFiles(job.fingerprints);
        if (changed.length) throw new JobError("sourceChanged", `SillyTavern's files changed after the scan: ${changed[0]}. Scan again.`, { file: changed[0]! });
        this.config = await this.ctx.yaori.chatConfig();
        this.existing = { character: new Set(this.config.characters.map((c) => c.instanceId)), user: new Set(this.config.users.map((u) => u.id)), group: new Set(this.config.groups.map((g) => g.id)) };
        this.checkMergeTargets();
    }

    /** A SillyTavern card goes into a merged Yaori Character through the Character itself: it must be running. */
    private checkMergeTargets(): void {
        for (const character of this.job.resolved.characters) {
            if (character.merge !== "sillytavern") continue;
            const entry = this.ctx.ledger.get(this.lkey(character.key));
            if (entry?.kind === "character" && entry.done === true) continue;
            const target = this.config.characters.find((c) => c.instanceId === character.id);
            if (!target) throw new JobError("mergeTargetRequired", `${character.name}: the Yaori Character ${character.id} no longer exists. Scan again.`, { name: character.name });
            if (target.connected !== true) throw new JobError("mergeNeedsRunning", `${character.name}: start ${target.characterName ?? character.id} first (its card is written by the Character itself).`, { name: character.name, target: target.characterName ?? character.id });
        }
    }

    /** 1. API keys (before the Characters, so Gold Experience gives the new Characters the keys). */
    async importApiKeys(): Promise<void> {
        const { job, ctx } = this;
        const resolved = job.resolved;
        delete job.report.apiKeysNotSaved; // a resumed job tries again the keys that were not saved
        job.step = "apiKeys"; job.progress.apiKeys.total = resolved.apiKeys.length; await this.checkpoint();
        for (const item of resolved.apiKeys) {
            const label = job.plan.apiKeys.find((k) => k.secretId === item.secretId)?.label ?? item.slot;
            job.current = label; await this.checkpoint();
            if (ctx.ledger.get(this.lkey(`apiKey:${item.secretId}`))) { if (!this.ours.apiKeys.has(item.slot)) job.report.skipped.apiKeys += 1; job.progress.apiKeys.done += 1; continue; }
            const value = await ctx.source.secretValue(ctx.snapshot, item.secretId);
            if (!value) throw new JobError("apiKeyMissing", `The API key ${label} is no longer in SillyTavern's secrets.json. Scan again.`, { name: label });
            if (await this.keySaved(item.slot, value, label)) {
                ctx.ledger.set(this.lkey(`apiKey:${item.secretId}`), { kind: "apiKey", yaoriId: item.slot });
                job.report.created.apiKeys.push(item.slot);
            }
            job.progress.apiKeys.done += 1;
        }
    }
    /** T346: a key handed to Akane Chat. One it does not save (its service refuses it, or cannot be asked) is said in the report, and the copy goes on with the others. */
    private async keySaved(slot: string, value: string, label: string): Promise<boolean> {
        try { await this.ctx.yaori.putApiKey(slot, value); return true; }
        catch (error) {
            if (!(error instanceof YaoriError && error.refused)) throw error;
            (this.job.report.apiKeysNotSaved ??= []).push({ code: "apiKeyRefused", params: keyRefusalParams(error.refused, label) });
            return false;
        }
    }

    /**
     * 2. USERs. T99: a USER made by an earlier run whose picture could not be migrated (its ledger entry not done) is not made
     *    again; only its picture is sent again.
     */
    async importUsers(): Promise<void> {
        const { job } = this;
        job.step = "users"; job.progress.users.total = job.resolved.users.length; await this.checkpoint();
        for (const user of job.resolved.users) {
            job.current = user.name; await this.checkpoint();
            const id = user.mode === "existing" ? user.id : this.already("user", user.key);
            if (id === null) { await this.createUser(user); continue; }
            this.userIds.set(user.key, id);
            if (user.mode === "existing" ? user.migrated : !this.ours.users.has(id)) job.report.skipped.users += 1;
            await this.finishUserImage(user.key, id, user.name);
            job.progress.users.done += 1;
        }
        await this.selectCopiedUser();
    }

    /**
     * T348: who begins Yaori with this copy (no Character there yet, and the USER selected is the one Yaori starts with, whose name nobody
     * has chosen) is the copied USER from here on: the one who spoke most in the source's chats with its Characters (as a producer is
     * chosen), else the first. The Concierge and the Butler, added after the copy, then call the person by that name.
     */
    private async selectCopiedUser(): Promise<void> {
        const { config, job } = this;
        const selected = config.users.find((user) => user.id === config.activeUserId);
        if (config.characters.length || selected?.name !== UNNAMED_USER) return;
        const copied = chooseProducerUser(job.plan.characters.flatMap((character) => character.personaActivity), (key) => this.userIds.get(key)) ?? [...this.userIds.values()][0];
        if (!copied || copied === selected.id) return;
        await this.ctx.yaori.selectUser(copied);
        config.activeUserId = copied;
    }

    private async createUser(user: ResolvedPlan["users"][number]): Promise<void> {
        const { job, ctx } = this;
        const persona = ctx.snapshot.personas.find((p) => p.key === user.key);
        await checkNoMaintenance(ctx);
        ctx.ledger.set(this.lkey(user.key), { kind: "user", yaoriId: user.id, done: false });
        const profile = persona?.profile || undefined; // v0.8.23.4.1 (T87): whole (until then 4,000 characters, as Akane Chat took then)
        await ctx.yaori.createUser({ id: user.id, name: user.name, ...(user.birthDate ? { birthDate: user.birthDate } : {}), ...(user.sex ? { sex: user.sex } : {}), ...(profile ? { profile } : {}) });
        this.existing.user.add(user.id);
        const pictureDone = !persona?.avatarPath || await this.migrateUserImage(user.id, user.name, persona.avatarPath);
        ctx.ledger.set(this.lkey(user.key), { kind: "user", yaoriId: user.id, done: pictureDone });
        this.userIds.set(user.key, user.id); job.report.created.users.push({ id: user.id, name: user.name }); job.progress.users.done += 1;
    }

    /** T99: the picture of a USER an earlier run made without it (its ledger entry is this USER's and not done), sent again. */
    private async finishUserImage(itemKey: string, id: string, name: string): Promise<void> {
        const { ctx } = this;
        const entry = ctx.ledger.get(this.lkey(itemKey));
        if (entry?.kind !== "user" || entry.yaoriId !== id || entry.done !== false) return;
        const avatarPath = ctx.snapshot.personas.find((p) => p.key === itemKey)?.avatarPath;
        if (avatarPath && !(await this.migrateUserImage(id, name, avatarPath))) return;
        ctx.ledger.set(this.lkey(itemKey), { kind: "user", yaoriId: id, done: true });
    }

    /**
     * T99: a USER's picture sent to Akane Chat; false when it could not be (the USER stays, with the picture it had). The
     * report names each USER whose picture is not migrated, once; one whose picture is sent at last leaves it.
     */
    private async migrateUserImage(id: string, name: string, avatarPath: string): Promise<boolean> {
        const report = this.job.report;
        let failure: string | null = null;
        try {
            const png = await readFile(avatarPath);
            if (!isCompletePng(png)) throw new Error(`${avatarPath} is not a complete PNG.`);
            await this.ctx.yaori.putUserImage(id, imageOnlyPng(png));
        } catch (error) { failure = error instanceof Error ? error.message : String(error); }
        const others = report.userImagesNotMigrated ? report.userImagesNotMigrated.filter((item) => item.id !== id) : [];
        if (failure !== null) console.error(`[D4C] USER ${id} is in Yaori, but its picture could not be migrated: ${failure}`);
        if (failure !== null || others.length) report.userImagesNotMigrated = [...others, ...(failure !== null ? [{ id, name }] : [])];
        else delete report.userImagesNotMigrated;
        return failure === null;
    }

    /**
     * 3. Characters, through Gold Experience (the card file as it is; the history-import flag: no greeting; the producer
     *    chosen by the plan, else Akane Chat makes the USER active now the producer). Their 1:1 chats stay empty.
     */
    async importCharacters(): Promise<void> {
        const { job } = this;
        job.step = "characters"; job.progress.characters.total = job.resolved.characters.length; await this.checkpoint();
        for (const character of job.resolved.characters) {
            job.current = character.name; await this.checkpoint();
            if (character.merge) { await this.mergeCharacter(character); continue; }
            const done = character.migrated ?? this.already("character", character.key);
            if (done) { this.characterIds.set(character.key, done); if (!this.ours.characters.has(done)) job.report.skipped.characters += 1; job.progress.characters.done += 1; continue; }
            await this.createCharacter(character);
        }
    }

    /** Merged into an existing Yaori Character: nothing is created; its producer and settings stay. */
    private async mergeCharacter(character: ResolvedCharacter): Promise<void> {
        const { job, ctx } = this;
        const entry = ctx.ledger.get(this.lkey(character.key));
        const finished = entry?.kind === "character" && entry.yaoriId === character.id && entry.done === true;
        if (!finished) {
            await checkNoMaintenance(ctx);
            ctx.ledger.set(this.lkey(character.key), { kind: "character", yaoriId: character.id, merged: character.merge!, done: character.merge === "yaori" });
            if (character.merge === "sillytavern") {
                const sourceCharacter = this.sourceCharacter(character);
                await replaceCard(ctx, character.id, sourceCharacter.card, await readFile(sourceCharacter.cardPath));
                ctx.ledger.set(this.lkey(character.key), { kind: "character", yaoriId: character.id, merged: "sillytavern", done: true });
            }
            job.report.merged.push({ id: character.id, name: character.name, card: character.merge! });
        } else if (!this.ours.characters.has(character.id)) job.report.skipped.characters += 1;
        this.characterIds.set(character.key, character.id); job.progress.characters.done += 1;
    }

    private sourceCharacter(character: ResolvedCharacter): SourceSnapshot["characters"][number] {
        const sourceCharacter = this.ctx.snapshot.characters.find((c) => c.key === character.key);
        if (!sourceCharacter) throw new JobError("sourceChanged", `${character.name} is no longer in SillyTavern. Scan again.`, { file: character.name });
        return sourceCharacter;
    }

    private async createCharacter(character: ResolvedCharacter): Promise<void> {
        const { job, ctx } = this;
        const card = await readFile(this.sourceCharacter(character).cardPath);
        await checkNoMaintenance(ctx);
        ctx.ledger.set(this.lkey(character.key), { kind: "character", yaoriId: character.id, done: false });
        const created = await ctx.yaori.createCharacter({
            id: character.id, name: character.name, birthDate: character.birthDate, sex: character.sex,
            ...(character.preCyberizationSex ? { preCyberizationSex: character.preCyberizationSex } : {}),
            card: card.toString("base64"), settings: COPIED_CHARACTER_SETTINGS, historyImport: true, ...(character.producerUserId ? { producerUserId: character.producerUserId } : {}),
        });
        ctx.ledger.set(this.lkey(character.key), { kind: "character", yaoriId: character.id, done: true });
        this.characterIds.set(character.key, character.id);
        job.report.created.characters.push({ id: character.id, name: character.name, started: created.started }); job.progress.characters.done += 1;
    }

    /** Each Character's producer by its key: an existing Yaori Character's (migrated or merged into), else the one chosen for it. */
    private characterProducers(): Map<string, string> {
        const producerOf = new Map<string, string>();
        for (const character of this.job.resolved.characters) {
            const existingId = character.migrated ?? (character.merge ? character.id : null);
            const producer = existingId ? this.config.characters.find((c) => c.instanceId === existingId)?.producerUserId : character.producerUserId;
            if (producer) producerOf.set(character.key, producer);
        }
        return producerOf;
    }

    /** 4. Groups: one Yaori group per chat file (a past fact: its people are members at once, nobody is invited). */
    async createGroups(): Promise<void> {
        const { job } = this;
        const producerOf = this.characterProducers();
        const groupsNow = new Map(this.config.groups.map((g) => [g.id, g.members]));
        job.step = "groups"; job.progress.groups.total = job.resolved.chats.length; await this.checkpoint();
        for (const chat of job.resolved.chats) {
            job.current = chat.title; await this.checkpoint();
            const entry = this.ctx.ledger.get(this.lkey(groupLedgerKey(chat.key)));
            const done = entry?.kind === "group" && this.existing.group.has(entry.yaoriId) ? entry.yaoriId : null;
            if (done) { this.groupMembers.set(chat.key, groupsNow.get(done) ?? []); if (!this.ours.groups.has(done)) job.report.skipped.groups += 1; job.progress.groups.done += 1; continue; }
            const members = [...new Set(chat.memberKeys.map((key) => this.characterIds.get(key)).filter((id): id is string => Boolean(id)))];
            if (!members.length) { job.progress.groups.done += 1; continue; }
            await this.createGroup(chat, members, producerOf);
        }
    }

    private async createGroup(chat: ResolvedChat, members: string[], producerOf: Map<string, string>): Promise<void> {
        const { job, ctx } = this;
        await checkNoMaintenance(ctx);
        ctx.ledger.set(this.lkey(groupLedgerKey(chat.key)), { kind: "group", yaoriId: chat.id, done: false });
        // USER members: the USERs of every persona speaking in the file; none: the Character's producer (a
        // Character's file) or the USER active in Akane Chat.
        const speaking = [...new Set(chat.personaKeys.map((key) => this.userIds.get(key)).filter((id): id is string => Boolean(id) && this.existing.user.has(id!)))];
        const fallback = (chat.characterKey ? producerOf.get(chat.characterKey) : undefined) ?? chat.fallbackUserId ?? this.config.activeUserId;
        const users = speaking.length ? speaking : fallback ? [fallback] : undefined; // undefined: Akane Chat gives the active USER
        // Its talk-list folder: the Character's (its 1:1 chat is there too) or the SillyTavern group's name.
        const characterId = chat.characterKey ? this.characterIds.get(chat.characterKey) : undefined;
        const folder = characterId ? { kind: "character" as const, id: characterId } : chat.folderName ? { kind: "named" as const, name: chat.folderName } : undefined;
        await ctx.yaori.createGroup({ id: chat.id, title: chat.title, members, ...(users ? { userIds: users } : {}), historyImport: true, ...(folder ? { folder } : {}) });
        ctx.ledger.set(this.lkey(groupLedgerKey(chat.key)), { kind: "group", yaoriId: chat.id, done: true });
        this.groupMembers.set(chat.key, members);
        job.report.created.groups.push({ id: chat.id, title: chat.title }); job.progress.groups.done += 1;
    }

    /** 5. Chat history: each chat file into its own group, in chunks after the chat's last message. */
    async importChats(): Promise<void> {
        const { job } = this;
        const targets = this.chatTargets();
        job.step = "chats"; job.progress.chats.total = targets.length; await this.checkpoint();
        for (const target of targets) {
            job.current = target.title; await this.checkpoint();
            const entry = this.ctx.ledger.get(this.lkey(target.key));
            if (entry?.kind === "chat" && entry.done === true && entry.yaoriId === target.chatId) {
                if (!this.ours.chats.has(target.chatId)) job.report.skipped.chats += 1;
                const count = entry.messages!; // B35: a chat entry always has messages (ledger.ts checkEntry)
                job.progress.messages.total += count; job.progress.messages.done += count; job.progress.chats.done += 1; continue;
            }
            await this.importChat(target);
        }
    }

    /** the chats whose group is made, with their Characters (SillyTavern's key -> Yaori id) */
    private chatTargets(): ChatTarget[] {
        const targets: ChatTarget[] = [];
        for (const chat of this.job.resolved.chats) {
            const entry = this.ctx.ledger.get(this.lkey(groupLedgerKey(chat.key)));
            if (entry?.kind !== "group" || !entry.done || !this.groupMembers.has(chat.key)) continue;
            const members = new Map<string, string>();
            for (const [key, yaoriId] of this.characterIds) if (this.groupMembers.get(chat.key)!.includes(yaoriId)) members.set(key, yaoriId);
            targets.push({ key: chat.key, chatId: entry.yaoriId, title: chat.title, kind: chat.kind, members });
        }
        return targets;
    }

    private async importChat(target: ChatTarget): Promise<void> {
        const { job, ctx } = this;
        const read = await this.readSourceChat(target);
        const report: ChatReport = { chatId: target.chatId, title: target.title, kind: target.kind, imported: 0, alreadyThere: 0, notMembers: 0, noUser: 0 };
        // v0.8.15.8: what was not imported is added to the job's report once, when the chat is finished (a resumed
        // chat added it twice before).
        const notImported = emptyStats();
        for (const [name, value] of Object.entries(read.stats)) if (name !== "messages" && name !== "files") (notImported as Record<string, number>)[name] = value;
        const earlier = job.report.chatInProgress?.chatId === target.chatId ? job.report.chatInProgress.imported : 0;
        const messages = this.messagesToImport(read.messages, target, report);
        const { start, lastId } = await this.importedBefore(target, messages, earlier, report);
        job.progress.messages.total += messages.length; job.progress.messages.done += start;
        job.report.chatInProgress = { ...report, notImported };
        ctx.ledger.set(this.lkey(target.key), { kind: "chat", yaoriId: target.chatId, done: false, messages: start });
        await this.sendChunks(target, messages, start, lastId, report, notImported);
        ctx.ledger.set(this.lkey(target.key), { kind: "chat", yaoriId: target.chatId, done: true, messages: messages.length });
        for (const [name, value] of Object.entries(notImported)) (job.report.notImported as Record<string, number>)[name] += value;
        job.report.noUser += report.noUser;
        delete job.report.chatInProgress;
        job.report.chats.push(report); job.progress.chats.done += 1;
    }

    /** the source chat of a target, read after making sure its file is the one scanned */
    private async readSourceChat(target: ChatTarget) { // the conversation as the source reads it
        const { job, ctx } = this;
        const conversation = ctx.snapshot.conversations.find((c) => c.key === target.key);
        if (!conversation) throw new JobError("sourceChanged", `SillyTavern's files changed after the scan: ${target.title}. Scan again.`, { file: target.title });
        const changedNow = await this.checkFiles(job.fingerprints.filter((f) => f.path === conversation.file.path));
        if (changedNow.length) throw new JobError("sourceChanged", `SillyTavern's files changed after the scan: ${changedNow[0]}. Scan again.`, { file: changedNow[0]! });
        return ctx.source.readConversation(ctx.snapshot, target.key, job.timeZone);
    }

    /**
     * Where the import goes on in the Yaori chat: after the last message it already has (all of them imported from this
     * source chat); the ones this job imported before it was stopped (`earlier`) are counted "imported", the rest "already there".
     */
    private async importedBefore(target: ChatTarget, messages: ReadonlyArray<Record<string, unknown>>, earlier: number, report: ChatReport): Promise<{ start: number; lastId: string | null }> {
        const existingMessages = await this.ctx.yaori.chatMessages(target.chatId);
        if (existingMessages.some((m) => m.historyImport !== true)) {
            throw new JobError("chatInUse", `The Yaori chat ${target.title} already has messages that were not imported; its history is not imported.`, { name: target.title });
        }
        let start = 0;
        const lastId: string | null = existingMessages.at(-1)?.id ?? null;
        if (lastId) {
            const index = messages.findIndex((m) => m.id === lastId);
            if (index < 0) throw new JobError("historyMismatch", `The Yaori chat ${target.title} has imported messages that are not from this SillyTavern chat.`, { name: target.title });
            start = index + 1;
            // Messages this job imported before it was stopped are "imported", not "already there".
            report.imported = Math.min(earlier, start); report.alreadyThere = start - report.imported;
        }
        return { start, lastId };
    }

    /**
     * the messages as Akane Chat takes them, each text whole; a USER message without a USER or a message of a non-member
     * counted and left out. v0.8.22.108 (T87, R27): until then a text was cut to its first 200,000 characters (counted,
     * never shown), and what came after was lost.
     */
    private messagesToImport(read: Awaited<ReturnType<MigrationSource["readConversation"]>>["messages"], target: ChatTarget, report: ChatReport): Array<Record<string, unknown>> {
        const messages: Array<Record<string, unknown>> = [];
        for (const message of read) {
            const content = message.content;
            if (message.role === "user") {
                // B1: a persona without a USER known to Akane Chat: the message is skipped and counted (never sent).
                const userId = message.personaKey ? this.userIds.get(message.personaKey) : undefined;
                if (!userId || !this.existing.user.has(userId)) { report.noUser += 1; continue; }
                messages.push({ id: message.id, speakerId: "user", userId, speakerName: message.speakerName.slice(0, 200), timestamp: message.timestamp, content });
            } else {
                const speakerId = message.characterKey ? target.members.get(message.characterKey) : undefined;
                if (!speakerId) { report.notMembers += 1; continue; }
                messages.push({ id: message.id, speakerId, speakerName: message.speakerName.slice(0, 200), timestamp: message.timestamp, content });
            }
        }
        return messages;
    }

    /** the messages from `start` on, in chunks of at most MAX_CHUNK_MESSAGES and MAX_CHUNK_BYTES, each after the last one sent */
    private async sendChunks(target: ChatTarget, messages: Array<Record<string, unknown>>, from: number, after: string | null, report: ChatReport, notImported: ConversationStats): Promise<void> {
        const { job, ctx } = this;
        let start = from, lastId = after;
        while (start < messages.length) {
            const chunk: Array<Record<string, unknown>> = [];
            let bytes = 0;
            while (start + chunk.length < messages.length && chunk.length < MAX_CHUNK_MESSAGES) {
                const next = messages[start + chunk.length]!, size = Buffer.byteLength(JSON.stringify(next));
                if (chunk.length && bytes + size > MAX_CHUNK_BYTES) break;
                chunk.push(next); bytes += size;
            }
            await checkNoMaintenance(ctx);
            await ctx.yaori.importHistory(target.chatId, lastId, chunk);
            start += chunk.length; lastId = String(chunk.at(-1)!.id); report.imported += chunk.length; job.progress.messages.done += chunk.length;
            ctx.ledger.set(this.lkey(target.key), { kind: "chat", yaoriId: target.chatId, done: false, messages: start });
            job.report.chatInProgress = { ...report, notImported };
            await this.checkpoint();
        }
    }

    /** the job done; v0.8.19.0 (after a migration that succeeded once, its button is in Akane Chat's Settings): Akane Chat told once (the result does not depend on its answer) */
    async finish(): Promise<void> {
        const { job } = this;
        job.step = "done"; job.current = null; job.state = "done"; job.finishedAt = new Date().toISOString(); this.save();
        try { await this.ctx.yaori.migrationCompleted?.(); } catch (error) { console.error(`[Job] Akane Chat was not told that the migration is done: ${error instanceof Error ? error.message : String(error)}`); }
    }
}

/**
 * A merged Yaori Character takes the SillyTavern card's texts and picture. v0.8.19.2: the texts and the name go through
 * Heaven's Door's one request for a Character (level=simple), which lets the running Character write them itself; the
 * picture through Akane Chat's character management as before: the texts (description kept when the SillyTavern card has
 * none, since a card needs one), then the name through its settings (everything else in them unchanged), then the
 * picture. Its ID, birth date, type, AI model, memory settings, producer, lineage and cyberization stay as they are.
 */
async function replaceCard(ctx: JobContext, id: string, card: CardText, png: Buffer): Promise<void> {
    const current = await ctx.yaori.characterManagement(id);
    const description = card.description.trim() ? card.description : String(current.card.description ?? "");
    await ctx.yaori.putCharacterTexts(id, {
        description, personality: card.personality, firstMes: card.firstMes, scenario: card.scenario, mesExample: card.mesExample,
        systemPrompt: card.systemPrompt, postHistoryInstructions: card.postHistoryInstructions,
        ...(current.card.cardFile ? { expectedCardFile: current.card.cardFile } : {}),
    });
    const name = card.name.trim().slice(0, 80);
    if (name && name !== current.character.name) await ctx.yaori.putCharacterSettings(id, { ...current.character, name });
    if (isCompletePng(png)) await ctx.yaori.putCharacterImage(id, imageOnlyPng(png));
}
