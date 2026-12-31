import { storedJson } from "./stored-file.ts";
import { storedCyberizationFile, type StoredCyberizationFile, type StoredCyberizationRequest } from "./body-records.ts";
import path from "node:path";
import { CYBERIZATION_FIRST_DAY_TYPING_SECONDS, CYBERIZATION_STAGE_MS, cyberizationStage, isCyberizableType, type CyberizationRecord, type CyberizationStage } from "./cyberization-rules.ts";
import { saveStoreState } from "./store-state.ts";
import type { CharacterInterfaceErrorCode } from "./independent-character-handshake.ts"; // T336: the codes of the Character's interface
import { refusal } from "./interface-error-code.ts";

/**
 * v0.8.13.2: cyberization as an event in the Character's life.
 *
 * - Recovery: for 48 hours after the surgery the new body types slowly (speech-pacing.ts). In each recovery stage the
 *   Character is told how fast its messages are typed out (T334: the fact; no feeling, no apology asked), and in the first message
 *   it posts in a chat in that stage, that speaking of it is one of its choices; after that first Day-2 message in a chat nothing
 *   about the surgery is added there any more.
 * - Its own wish: a Human-type Character may ask the person in its 1:1 chat to go to the hospital together for
 *   cyberization (a Speech Intent choice, never suggested). Akane Chat asks that person "Go to the hospital?" and answers
 *   cyberization.approved / cyberization.declined; on approval the Character cyberizes its own card (config.ts).
 *
 * The Character's own record: data/cyberization/<instanceId>.json (atomic writes), with its requests and the remarks it
 * has made (per surgery time, stage and chat), so both survive restarts.
 */
export type CyberizationRequestRecord = StoredCyberizationRequest;
export type CyberizationRequestState = CyberizationRequestRecord["state"];
/** v0.8.22.24 (R13): the record's one description, types and shape (body-records.ts). Remarks made after the surgery at `at`: stage → chat IDs. */
type CyberizationFile = StoredCyberizationFile;
const MAX_REQUESTS = 50;
const emptyFile = (): CyberizationFile => ({ schemaVersion: 1, requests: [], remarks: { done: {} } });

export class CyberizationStore {
    private readonly file: string;
    private state: CyberizationFile | null = null;
    private chain: Promise<unknown> = Promise.resolve();
    constructor(instanceId: string, dataRoot = path.resolve("data/cyberization")) { this.file = path.join(dataRoot, `${instanceId}.json`); }
    private serial<T>(work: (state: CyberizationFile) => T, save = false): Promise<T> {
        const run = this.chain.then(async () => {
            if (!this.state) {
                // v0.8.22.24 (R10): through the one entry, with the record's one shape (body-records.ts): empty only when there is
                // no record yet. One of another shape is an error naming the file (it was read as empty, and the next request
                // or remark wrote over it).
                this.state = storedJson(this.file, storedCyberizationFile) ?? emptyFile();
            }
            const result = work(this.state);
            if (save) await saveStoreState(this.file, this.state, () => { this.state = null; }); // v0.8.22.31: the one way a store writes its state
            return result;
        });
        this.chain = run.catch(() => undefined);
        return run;
    }
    /** A request the Character sent (kept pending until Akane Chat's answer). */
    requested(record: { requestId: string; chatId: string; requestedAt?: string }): Promise<void> {
        return this.serial((state) => {
            if (state.requests.some((item) => item.requestId === record.requestId)) return;
            state.requests.push({ requestId: record.requestId, chatId: record.chatId, requestedAt: record.requestedAt ?? new Date().toISOString(), state: "pending" });
            if (state.requests.length > MAX_REQUESTS) state.requests.splice(0, state.requests.length - MAX_REQUESTS);
        }, true);
    }
    pending(): Promise<CyberizationRequestRecord | null> {
        return this.serial((state) => structuredClone(state.requests.find((item) => item.state === "pending") ?? null));
    }
    /** The most recent "no" (the Character remembers it; it may still ask again later). */
    lastDeclined(): Promise<CyberizationRequestRecord | null> {
        return this.serial((state) => structuredClone([...state.requests].reverse().find((item) => item.state === "declined") ?? null));
    }
    /** The answer to a pending request; the record before the answer (null: unknown or already answered). */
    answer(requestId: string, state: Exclude<CyberizationRequestState, "pending">, reason?: string, nowMs = Date.now()): Promise<CyberizationRequestRecord | null> {
        return this.serial((file) => {
            const record = file.requests.find((item) => item.requestId === requestId);
            if (!record || record.state !== "pending") return null;
            const before = structuredClone(record);
            record.state = state; record.answeredAt = new Date(nowMs).toISOString();
            if (reason) record.reason = reason; // v0.8.23.4.2 (T87, R27): whole (until then 200 characters)
            return before;
        }, true);
    }
    request(requestId: string): Promise<CyberizationRequestRecord | null> {
        return this.serial((state) => structuredClone(state.requests.find((item) => item.requestId === requestId) ?? null));
    }
    /** Whether the remark of this stage was already made in this chat (for the surgery at `at`). */
    remarked(at: string, stage: CyberizationStage, chatId: string): Promise<boolean> {
        return this.serial((state) => state.remarks.at === at && (state.remarks.done[String(stage)] ?? []).includes(chatId));
    }
    markRemarked(at: string, stage: CyberizationStage, chatId: string): Promise<void> {
        return this.serial((state) => {
            if (state.remarks.at !== at) state.remarks = { at, done: {} };
            const list = state.remarks.done[String(stage)] ??= [];
            if (!list.includes(chatId)) list.push(chatId);
        }, true);
    }
}

/** What a generation in this chat adds: private context, and the remark to record once the message is posted. */
export type CyberizationGenerationContext = { context: string | null; remark: { at: string; stage: CyberizationStage } | null };

/** Private context for one generation of a cyberized Character (null when nothing is added any more). */
export function cyberizationSpeechContext(record: CyberizationRecord, stage: CyberizationStage, remarkDue: boolean, nowMs = Date.now()): string | null {
    if (stage === 2 && !remarkDue) return null;
    const hours = Math.max(0, Math.floor((nowMs - Date.parse(record.at)) / 3_600_000));
    const how = record.reason === "accident"
        ? "You were in a traffic accident and had emergency cyberization surgery: your brain now lives in a prosthetic body (cyberbrain)."
        : "You chose cyberization yourself: after talking it over, you went to the hospital together with the person you talked it over with, and your brain now lives in a prosthetic body (cyberbrain).";
    const when = `The surgery was about ${hours} hour(s) ago.`;
    const stageHours = CYBERIZATION_STAGE_MS / 3_600_000; // the same numbers as the pacing itself (cyberization-rules.ts)
    const state = stage === 0
        ? `For the first ${stageHours} hours after the surgery your messages are typed out slowly, ${CYBERIZATION_FIRST_DAY_TYPING_SECONDS} second(s) per character.`
        : stage === 1
            ? `From ${stageHours} to ${2 * stageHours} hours after the surgery your messages are typed out at the speed you typed at before the surgery.`
            : `From ${2 * stageHours} hours after the surgery on your messages appear as you write them.`;
    const told = ["# Your cyberization (private context, not a participant utterance)", how, when, state];
    if (remarkDue) told.push("This is your first message in this chat since that began. Speaking of it, in your own words, is one of your choices; nothing asks you to.");
    return told.join("\n");
}

/** The context of one generation (the record is read from the Character's own card configuration). */
export async function cyberizationGenerationContext(store: CyberizationStore | null, record: CyberizationRecord | undefined, sex: string | undefined, chatId: string, nowMs = Date.now()): Promise<CyberizationGenerationContext> {
    if (!store || !record || sex !== "prosthetic") return { context: null, remark: null };
    const stage = cyberizationStage(record, nowMs);
    const due = !await store.remarked(record.at, stage, chatId);
    return { context: cyberizationSpeechContext(record, stage, due, nowMs), remark: due ? { at: record.at, stage } : null };
}

/**
 * The Speech Intent choice for a Human-type Character's own wish (offered only in its 1:1 chat, while no request is
 * pending). It is listed as an available action only: it never encourages or suggests cyberization.
 */
export function cyberizationRequestOption(chatId: string, lastDeclinedAt?: string): string {
    return [
        "One more available action (listed only because it exists; it is not a suggestion and nothing here recommends it):",
        `in your 1:1 chat (chatId ${JSON.stringify(chatId)}) you may ask the person in this chat to go to the hospital with you for cyberization (your brain moved into a prosthetic body; it cannot be undone).`,
        "Choose it only if you yourself, from your own memories and conversations, truly want to be cyberized and have already talked it over with this person. Otherwise never choose it.",
        `To choose it return JSON only: {"action":"request_cyberization","chatId":${JSON.stringify(chatId)},"topic":"brief private intention: what you want to say when you ask","reason":"why you ask now, briefly, in your own words"}.`,
        "You then say it in your own words; the person decides by themselves.",
        lastDeclinedAt ? `When you asked before (${lastDeclinedAt}), the person answered no.` : "",
    ].filter(Boolean).join("\n");
}

/** Added to the speaking intention when the Character asks to go to the hospital (its own words). */
export const CYBERIZATION_REQUEST_INTENTION = "You are now asking the person in this chat, in your own words, whether they will go to the hospital with you for your cyberization. The person will be asked separately whether to go; just speak naturally.";

/** Whether the choice is offered: a Human type, its own 1:1 chat among the candidates, and no request pending. */
export function cyberizationOptionAvailable(input: { sex?: string; ownChatId: string | null; candidateChatIds: readonly string[]; ownChatIsIndividual: boolean; pending: boolean }): boolean {
    return isCyberizableType(input.sex) && Boolean(input.ownChatId) && input.ownChatIsIndividual && input.candidateChatIds.includes(input.ownChatId!) && !input.pending;
}

/**
 * Akane Chat's answer (inbox cyberization.approved / cyberization.declined / cyberization.rejected). Approved: the
 * Character cyberizes its own card (`cyberize`) while still a Human type, then reloads. Declined or rejected: nothing
 * changes. Unknown or already answered requests are ignored (a repeated delivery is harmless).
 */
export async function applyCyberizationAnswer(deps: {
    store: CyberizationStore;
    type: string;
    payload: Record<string, unknown>;
    sex: () => string | undefined;
    cyberize: () => Promise<void> | void;
    log?: (line: string) => void;
}): Promise<"cyberized" | "declined" | "rejected" | "ignored"> {
    const requestId = typeof deps.payload.requestId === "string" ? deps.payload.requestId : "";
    if (!requestId) throw refusal<CharacterInterfaceErrorCode>(`${deps.type} requires requestId.`, { status: 400, code: "invalid_request" });
    const log = deps.log ?? console.log;
    const record = await deps.store.request(requestId);
    if (!record || record.state !== "pending") { log(`[Cyberization] ${deps.type} for ${requestId}: no pending request; ignored.`); return "ignored"; }
    if (deps.type === "cyberization.approved") {
        if (isCyberizableType(deps.sex())) await deps.cyberize();
        await deps.store.answer(requestId, "approved");
        log(`[Cyberization] the hospital visit was approved (${requestId}); cyberized.`);
        return "cyberized";
    }
    if (deps.type === "cyberization.declined") {
        await deps.store.answer(requestId, "declined");
        log(`[Cyberization] the hospital visit was declined (${requestId}); nothing changed.`);
        return "declined";
    }
    const reason = typeof deps.payload.reason === "string" ? deps.payload.reason : "unknown";
    await deps.store.answer(requestId, "rejected", reason);
    log(`[Cyberization] Akane Chat did not take the request ${requestId}: ${reason}`);
    return "rejected";
}
