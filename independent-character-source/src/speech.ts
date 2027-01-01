import { randomUUID } from "node:crypto";
import type { ActionCompletion } from "./action-completion.ts";
import type { ScheduleReminder } from "./schedule-reminders.ts";
import type { ScheduleOutcome, SchedulePlan, ScheduleView } from "./chat-schedule-runtime.ts";
import { rankResearchActiveTopics } from "./research-active-context.ts";
import { effectiveModelId } from "./character-internal-llm.ts";
import { CHARACTERS, personaChosen, personasToBring, recordedPersonaOf } from "./character.ts";
import { CHATS } from "./chats.ts";
import { isVenueChatId } from "./venues/venue-ids.ts";
import { getModelConfig } from "./config.ts";
import { groupDirectReplyEnabled } from "./cognition.ts";
import { ChatSpeechQueue } from "./speech-queue.ts";
import { SpeechTrafficStore, emptySpeechTraffic, recognizeSpeechHistory, selfSpeechGapLeft, isSelfSpeech,
    MAX_CONSECUTIVE_SELF_SPEECH, awaitsReply, type SpeechTraffic } from "./speech-traffic.ts";
import { characterMembershipChats, characterCanRecognize, decideSpeechIntent, type CyberizationRequestChoice, type KnownPerson, type PendingChat, type SpeechIntentDecision } from "./speech-intent.ts";
import type { CognitionLaneCoordinator } from "./cognition-lanes.ts";
import { recordActed, recordUnspoken } from "./speech-restraint.ts";
import { didSomething, directReplyDeeds, speechIntentAccountOf, unspokenDeeds, type SpeechIntentAccount } from "./speech-intent-account.ts";
import type { ChatDefinition, StoredMessage } from "./types.ts";
import type { SelfContinuationContext } from "./speech-self-continuation.ts";
import { noteSpokenChat, noteWaited, timedStep } from "./reply-timing.ts";
import { guidesUsers } from "./rag-guide.ts"; // T348
import { CALLS_TO_WAKE, callsInRow, fallAsleep, sleepState, wakeUp } from "./sleep-clock.ts"; // T300
import { GROUP_OTHER_CHATS_MIN_CONTEXT_TOKENS, OTHER_CHATS_MAX, otherWaitingChat, sleepChoiceOf, type DirectReplyActions, type DirectReplyChoices, type OtherWaitingChat } from "./direct-reply.ts";

/** What became of one public utterance: spoken, or not (refused: an AI service declined to generate it). */
export type SpeechGenerationOutcome = { spoken: boolean; refused?: boolean; error?: string;
    /** T346: it failed because the AI service was busy or its limit used up: when that limit is back (0: not said). */
    backAt?: number;
    /** v0.8.13.60: a 1:1 reply (no Speech Intent): the speaking model chose not to speak, with its own reason. */
    silent?: { reason: string | null };
    /** v0.8.13.60: a 1:1 reply: what the speaking model asked for with its utterance (carried out after it spoke). */
    actions?: DirectReplyActions;
    /** v0.8.15.24: a 1:1 reply: the stored utterance (what it did with it is recorded right after it). */
    reply?: { id: string; timestamp: string; personaId?: string }; // T132: and the persona that wrote it (its memory gets what it did)
    /** The newest message it read and decided about: a 1:1 reply withdrawn after reading newer messages, or (T124) a reply that read the messages said while it prepared. */
    readUpTo?: string;
    /** v0.8.15.168: a group reply without Speech Intent: it chose to speak in another of its chats instead. */
    elsewhere?: { chatId: string; reason: string | null } };
export type SpeechStimulus = { characterId: string; sequence: number; chatId: string; history: readonly StoredMessage[]; speechWakeReason?: "late-recall" | "action-complete" | null; actionCompletion?: ActionCompletion | null };
export type SpeechHooks = {
    /** Generates and publishes the utterance; may report its outcome (an opening refused by policy is not tried again). */
    generate: (decision: SpeechIntentDecision) => Promise<SpeechGenerationOutcome | void>;
    decide?: typeof decideSpeechIntent;
    store?: SpeechTrafficStore;
    /** v0.8.15.19: the chat as remembered from Akane Chat; null: a chat Akane Chat has not given (never read locally). */
    history: (chatId: string) => Promise<readonly StoredMessage[] | null>;
    externalChat?: (chatId: string) => boolean;
    externalOwnerCharacterId?: (chatId: string) => string | undefined;
    externalReminders?: { pending: (characterId: string, chatId: string) => Promise<ScheduleReminder[]>; received: (characterId: string, chatId: string, reminders: readonly ScheduleReminder[]) => Promise<void> };
    externalSchedule?: (chatId: string) => Promise<{ document: ScheduleView; timeZone: string } | null>;
    externalScheduleChange?: (characterId: string, plan: SchedulePlan) => Promise<ScheduleOutcome>;
    /** Akane Chat path: the people the Character may invite to a new chat, its own IDs, and sending the request. */
    knownPeople?: (characterId: string) => KnownPerson[];
    /** v0.8.13.10: chats with known people being set up (offered with the new-chat choice). */
    pendingChats?: (characterId: string) => PendingChat[];
    selfIds?: (characterId: string) => string[];
    createChat?: (characterId: string, request: NonNullable<SpeechIntentDecision["createChat"]>) => Promise<void>;
    /** v0.8.13.2: the cyberization request choice for this decision (null: not offered), and sending the request. */
    cyberizationRequestChoice?: (characterId: string, candidateChatIds: readonly string[]) => Promise<CyberizationRequestChoice | null>;
    requestCyberization?: (characterId: string, chatId: string) => Promise<void>;
    /**
     * T278 (A592-02 of the 0.9.59.2 audit): the files attached to the newest USER message of a chat, by their text, as the reply
     * is given them (null: none). The Speech Intent, which alone changes the calendar when it decides, reads them too.
     */
    newestFiles?: (characterId: string, chatId: string, history: readonly StoredMessage[]) => Promise<string | null>;
    /** T278 (R02): the wake that read them has ended (decided and acted): the files kept for its reply are let go. */
    newestFilesDone?: (characterId: string, chatId: string) => void;
    /**
     * T330: the lorebook of a chat (set in the chat's window of Akane Chat) for the decision whether to speak there: the entries
     * the reply gets for this conversation, within `maxTokens` (null: none). Asked for once in a wake (the reply takes it).
     */
    chatLorebook?: (characterId: string, chat: ChatDefinition, history: readonly StoredMessage[], maxTokens: number) => Promise<string | null>;
    /** T330 (R02): the wake that asked for lorebooks has acted: what no reply took is let go. */
    chatLorebooksDone?: (characterId: string) => void;
};
/** Owns technical exclusion and recognition receipts only. All semantic decisions are character-local. */
/** Chats the Character may speak in on the Akane Chat path: every synced chat it takes part in, trigger chat first. */
export function speechCandidateChats(characterId: string, triggerChatId: string, external: (chatId: string) => boolean): ChatDefinition[] {
    const all = Object.values(CHATS).filter((chat) => chat.participantIds.includes(characterId) && external(chat.id));
    return [...all.filter((chat) => chat.id === triggerChatId), ...all.filter((chat) => chat.id !== triggerChatId)];
}

/** v0.8.15.24: a chat's title as Akane Chat gave it (a chat Speech Intent woke on or chose is a given chat; missing is an error). */
function chatTitle(chatId: string): string {
    const chat = CHATS[chatId];
    if (!chat) throw new Error(`Chat ${chatId} is not a chat Akane Chat has given this Character.`);
    return chat.title;
}

/** v0.8.19.96 (from Speech.handle): what woke the Character besides a message: a late recall, or its research finished or stopped */
interface SpeechWake { lateRecall: boolean; actionCompletion: boolean }
function speechWakeOf(stimulus: SpeechStimulus): SpeechWake {
    const lateRecall = stimulus.speechWakeReason === "late-recall";
    const actionCompletion = stimulus.speechWakeReason === "action-complete"
        && (stimulus.actionCompletion?.kind === "autonomous-research" || stimulus.actionCompletion?.kind === "autonomous-research-stopped");
    return { lateRecall, actionCompletion };
}
/** v0.8.19.96 (from Speech.handle): everything a wake gives the Speech Intent */
interface SpeechIntentGiven {
    reminders: ScheduleReminder[]; wake: SpeechWake; externalSchedule: { document: ScheduleView; timeZone: string } | null;
    knownPeople: KnownPerson[] | null; cyberizationRequest: CyberizationRequestChoice | null; selfContinuation: SelfContinuationContext | undefined;
    /** T278 (A592-02): the files of the newest USER message of the trigger chat, by their text, when the chat has a calendar (null: none). */
    scheduleFiles?: string | null;
}
/** T54 (from Speech.handle): a wake taken up: what woke the Character, and whether something of its own (a reminder, a late recall, a finished action) did */
interface FreshWake extends Pick<SpeechIntentGiven, "reminders" | "wake" | "externalSchedule"> { ownStimulus: boolean }
/**
 * T300 (sleep-clock.ts): how a wake meets the Character's night. Asleep: a reminder wakes it up (an alarm clock); its own late
 * recall or finished research is not taken up ("unheard"), nor is a message that is not a call (a Character speaking in a
 * group), nor its own sleep-talk as the last word; the CALLS_TO_WAKE-th call in a row wakes it up; a call before that is answered in its sleep ("asleep"). Up: "woken",
 * "woken-by-reminder" or "past-bedtime" go to its reply as facts (sleepChoiceOf); undefined: up as usual.
 */
function sleepOfWake(stimulus: SpeechStimulus, fresh: FreshWake): DirectReplyChoices["sleep"] | "unheard" {
    const { characterId, chatId } = stimulus;
    const night = sleepState(characterId);
    if (night.asleep) {
        // no call last (its own sleep-talk, another Character in a group): 0, not taken up; whether to go on is not asked in its sleep
        const calls = fresh.reminders.length ? CALLS_TO_WAKE : fresh.ownStimulus ? 0 : callsInRow(characterId, stimulus.history, CHATS[chatId]?.kind === "individual");
        if (calls === 0) return "unheard";
        if (calls < CALLS_TO_WAKE) return "asleep";
        const by = fresh.reminders.length ? "reminder" : "calls";
        wakeUp(characterId, by);
        return sleepChoiceOf({ ...night, asleep: false, woken: by });
    }
    return sleepChoiceOf(night);
}
/** T300: a reply in its sleep: nothing but silence or sleep-talk is offered (no calendar, chats, personas or other chats). */
function asleepDecision(stimulus: SpeechStimulus): SpeechIntentDecision {
    const { characterId, chatId } = stimulus;
    return { id: randomUUID(), characterId, action: "speak", targetChatId: chatId, targetMessageId: stimulus.history.at(-1)?.id, topic: "",
        direct: { schedule: null, cyberization: null, knownPeople: [], pendingChats: [], selfIds: [], sleep: "asleep",
            group: CHATS[chatId]?.kind !== "individual" ? { title: chatTitle(chatId), otherChats: [] } : null } };
}
/** v0.8.19.96 (from Speech.handle): right after its one utterance as the last word, the Character may go on (what it said) */
function selfContinuationOf(stimulus: SpeechStimulus, state: SpeechTraffic): SelfContinuationContext | undefined {
    const latest = stimulus.history.at(-1);
    if (state.consecutiveSelfSpeechCount !== 1 || !latest || latest.userId || latest.speakerId !== stimulus.characterId) return undefined;
    return { chatId: stimulus.chatId, previousMessageId: latest.id, previousContent: latest.content, consecutiveSelfSpeechCount: state.consecutiveSelfSpeechCount };
}
/**
 * v0.8.19.96 (from Speech.handle). v0.8.13.60: a 1:1 conversation has no Speech Intent. When the
 * other person has the last word in the Character's individual chat, its speaking model answers directly and may itself
 * choose silence (see direct-reply.ts). Reminders, late recall and finished research still go through Speech Intent: nobody
 * spoke to it then, and it decides whether and where to say something (the caller checks that).
 * v0.8.15.168: the same in a group chat when the Character's cognition.groupDirectReply is on
 * (one LLM call per utterance; see groupDirectReplyEnabled and direct-reply.ts for what a large-context model sees).
 */
/**
 * Someone else spoke in the chat after the message the decision was made on (or it is gone): the scene changed. T126: its own
 * utterance after it does not (its reply before, typed while this one was decided; the reply reads it before it writes: chat.ts).
 */
function movedOnSince(history: readonly StoredMessage[], targetMessageId: string | undefined, characterId: string): boolean {
    if (history.at(-1)?.id === targetMessageId) return false;
    const at = history.findIndex((message) => message.id === targetMessageId);
    return at < 0 || history.slice(at + 1).some((message) => !isSelfSpeech(message, characterId));
}
function answersDirectly(stimulus: SpeechStimulus): boolean {
    if (!awaitsReply(stimulus.history, stimulus.characterId)) return false;
    const chat = CHATS[stimulus.chatId];
    return chat?.kind === "individual" || Boolean(chat && groupDirectReplyEnabled(CHARACTERS[stimulus.characterId]?.config));
}
/** Whether something of the Character's own woke it. T348: a late recall alone does not wake a Concierge or a Butler (what it recalls is there for its next reply). */
function wokenByItsOwn(reminders: readonly ScheduleReminder[], wake: SpeechWake): boolean {
    return reminders.length > 0 || (wake.lateRecall && !guidesUsers()) || wake.actionCompletion;
}
/**
 * T348: a user's new message to a Concierge or a Butler is answered first, with its one call; a reminder that waits meanwhile stays waiting
 * and wakes it after the reply (decided on together, a refusal for the usage limit left the message without an answer).
 */
function messageBeforeReminders(stimulus: SpeechStimulus, wake: SpeechWake): boolean {
    return !wake.actionCompletion && guidesUsers() && answersDirectly(stimulus);
}
const nudgeKey = (characterId: string, chatId: string): string => `${characterId}\n${chatId}`;
/** v0.8.19.96 (from Speech.handle): the account of a decision (what woke it, why, what it did); a person it invited must be one it knows */
function accountOfDecision(stimulus: SpeechStimulus, decision: SpeechIntentDecision, wake: SpeechWake,
    externalSchedule: { document: ScheduleView; timeZone: string } | null, knownPeople: KnownPerson[] | null): SpeechIntentAccount {
    return speechIntentAccountOf(decision, {
        characterId: stimulus.characterId, triggerChat: { id: stimulus.chatId, title: chatTitle(stimulus.chatId) }, history: stimulus.history,
        lateRecall: wake.lateRecall, actionCompletion: wake.actionCompletion ? stimulus.actionCompletion ?? null : null,
        schedule: externalSchedule?.document ?? null, chatTitle,
        personName: (id) => {
            const person = knownPeople?.find((item) => item.id === id);
            if (!person) throw new Error(`Speech Intent invited ${id}, who is not among the people ${stimulus.characterId} knows.`);
            return person.name;
        },
    });
}
type RecoveredMessage = { chatId: string; index: number; message: StoredMessage; visible: boolean };
/** T54 (from Speech.state): where a chat's unseen messages start; null when the saved message is gone (the cursor moves to the end) */
export function cursorStart(state: SpeechTraffic, chatId: string, history: readonly StoredMessage[]): number | null {
    const cursor = state.cursors[chatId];
    if (!cursor) return 0;
    const position = history.findIndex((message) => message.id === cursor.messageId);
    if (position >= 0) return position + 1;
    const last = history.at(-1);
    if (last) state.cursors[chatId] = { index: history.length - 1, messageId: last.id };
    else delete state.cursors[chatId];
    return null;
}
/** T54 (from Speech.state, R24): every chat's messages after its saved cursor, and each chat's end (a lost cursor moves to the end) */
export async function unseenSince(characterId: string, state: SpeechTraffic, history: (chatId: string) => Promise<readonly StoredMessage[] | null>,
    chats = characterMembershipChats(characterId)): Promise<{ endCursors: SpeechTraffic["cursors"]; pending: RecoveredMessage[] }> {
    const endCursors: SpeechTraffic["cursors"] = Object.create(null);
    const pending: RecoveredMessage[] = [];
    for (const chat of chats) {
        const messages = await history(chat.id);
        if (!messages) continue;
        if (messages.length) endCursors[chat.id] = { index: messages.length - 1, messageId: messages.at(-1)!.id };
        const start = cursorStart(state, chat.id, messages);
        if (start === null) continue;
        for (let index = start; index < messages.length; index++) pending.push({ chatId: chat.id, index,
            message: messages[index]!, visible: characterCanRecognize(characterId, chat, messages[index]!) });
    }
    return { endCursors, pending };
}
/** T54 (from Speech.state): the cursors and the run of its own utterances, from the unseen messages in time order */
export function countRecoveredSpeech(characterId: string, state: SpeechTraffic, pending: RecoveredMessage[]): void {
    pending.sort((a, b) => (Date.parse(a.message.timestamp) || 0) - (Date.parse(b.message.timestamp) || 0));
    for (const item of pending) {
        state.cursors[item.chatId] = { index: item.index, messageId: item.message.id };
        if (!item.visible) continue;
        if (!item.message.userId && item.message.speakerId === characterId) {
            state.consecutiveSelfSpeechCount = Math.min(MAX_CONSECUTIVE_SELF_SPEECH, state.consecutiveSelfSpeechCount + 1);
            state.lastSpeechCompletedAtMs = Math.max(state.lastSpeechCompletedAtMs, Date.parse(item.message.timestamp) || 0);
        } else state.consecutiveSelfSpeechCount = 0;
    }
}

export class Speech {
    private readonly lanes: CognitionLaneCoordinator;
    private readonly hooks: SpeechHooks;
    private readonly store: SpeechTrafficStore;
    private readonly states = new Map<string, Promise<SpeechTraffic>>();
    private readonly stateWrites = new Map<string, Promise<void>>();
    private readonly handled = new Map<string, Map<string, string | undefined>>();
    /** T348: the chats (nudgeKey) where a user asked for an utterance with nothing written, until their wake is answered. */
    private readonly nudged = new Set<string>();
    private readonly queue = new ChatSpeechQueue();
    private readonly decisionsAbort = new AbortController();
    private stopping = false;
    private readonly inFlight = new Set<Promise<unknown>>();
    private answering = 0; // T301: the wakes being answered now (handle)
    constructor(lanes: CognitionLaneCoordinator, hooks: SpeechHooks) {
        this.lanes = lanes; this.hooks = hooks; this.store = hooks.store ?? new SpeechTrafficStore();
    }
    async initialize(): Promise<void> {
        await Promise.all(Object.keys(CHARACTERS).map((id) => this.state(id)));
        this.lanes.setSpeechIntentHandler((stimulus) => this.handle(stimulus));
    }
    /** A chat Akane Chat has given this Character, as remembered; null when it has not given it (nothing is said there). */
    private history(chatId: string): Promise<readonly StoredMessage[] | null> {
        return this.hooks.history(chatId);
    }
    /** A candidate chat is one Akane Chat has given: its history missing is an error, never an empty or local chat. */
    private async givenHistory(chatId: string): Promise<readonly StoredMessage[]> {
        const history = await this.history(chatId);
        if (!history) throw new Error(`Chat ${chatId} is not a chat Akane Chat has given this Character.`);
        return history;
    }
    private state(characterId: string): Promise<SpeechTraffic> {
        const existing = this.states.get(characterId);
        if (existing) return existing;
        const created = (async () => {
            const saved = await this.store.load(characterId);
            const state = saved ?? emptySpeechTraffic(characterId);
            // Restart recovery is metadata reconstruction, not a cognitive stimulus or a history rewrite.
            const { endCursors, pending } = await unseenSince(characterId, state, (chatId) => this.history(chatId));
            countRecoveredSpeech(characterId, state, pending);
            Object.assign(state.cursors, endCursors);
            await this.store.save(state);
            return state;
        })();
        this.states.set(characterId, created);
        return created;
    }
    private mutate(characterId: string, update: (state: SpeechTraffic) => boolean): Promise<void> {
        const previous = this.stateWrites.get(characterId) ?? Promise.resolve();
        const current = previous.then(async () => {
            const state = await this.state(characterId);
            if (update(state)) await this.store.save(state);
        });
        this.stateWrites.set(characterId, current);
        // Attach rejection handling immediately; callers still receive the error.
        void current.catch((error) => console.error(`[SpeechIntent] traffic persistence failed for ${characterId}: ${String(error)}`));
        return current;
    }
    /** Called at actual committed-message ingress, before coalescing Speech Intent work. */
    async observe(chatId: string, history: readonly StoredMessage[], committedId?: string): Promise<void> {
        const chat = CHATS[chatId];
        if (!chat) return;
        // v0.8.15.19: only a chat Akane Chat has given this Character is observed (there is no local chat).
        if (!(this.hooks.externalChat?.(chatId) ?? false)) return;
        const owner = this.hooks.externalOwnerCharacterId?.(chatId);
        const owners = owner && chat.participantIds.includes(owner) && CHARACTERS[owner] ? [owner] : [];
        await Promise.all(owners.map((characterId) => this.mutate(characterId, (state) => {
            const changed = recognizeSpeechHistory(state, chatId, history, () => chat.participantIds.includes(characterId));
            const committed = committedId ? history.find((message) => message.id === committedId) : undefined;
            if (changed && committed && !committed.userId && committed.speakerId === characterId) {
                // The next generation may start only after durable utterance completion plus three seconds.
                state.lastSpeechCompletedAtMs = Math.max(state.lastSpeechCompletedAtMs, Date.now());
            }
            return changed;
        })));
    }
    /**
     * One wake of the Character in a chat: whether it answers directly, or its Speech Intent decides whether and where to
     * speak, and what follows from that decision. v0.8.19.96 (the next ten most complex functions to 20 or
     * less, by meaning; this was 106): its parts are methods and functions of their own, called in the order of before.
     * T54 (0.9.5.1; this was 20): whether the wake is taken up (freshWake), then the answer (answerWake, decideAndAct).
     */
    async handle(stimulus: SpeechStimulus): Promise<void> {
        if (this.outOfChat(stimulus)) return;
        this.answering += 1;
        try {
            // Recognition was already recorded at the committed-message boundary. A coalesced
            // or stale lane snapshot must never rewind that cursor or reset the counter twice.
            const revisions = this.revisionsOf(stimulus.characterId);
            const fresh = await this.freshWake(stimulus, revisions);
            if (fresh) await this.answerWake(stimulus, fresh, revisions);
        } finally { this.answering -= 1; }
    }
    /** T301: a wake is being answered (whether and what to say is being decided) or an utterance is being made, now. */
    busy(): boolean { return this.answering > 0 || this.inFlight.size > 0; }
    /**
     * T54 (from handle, by role): what woke the Character in this chat, or undefined when the wake is not taken up: the chat
     * is not one Akane Chat has given it, it left the chat meanwhile, or this revision of the chat was already handled and
     * nothing of its own (a reminder, a late recall, a finished action) woke it. Marks the revision as handled.
     */
    private async freshWake(stimulus: SpeechStimulus, revisions: Map<string, string | undefined>): Promise<FreshWake | undefined> {
        const externalChat = this.hooks.externalChat?.(stimulus.chatId) ?? false;
        // A Character always runs with Akane Chat: a chat Akane Chat has not given it (one no longer synced) is not
        // spoken in, because what is said there would be seen by nobody.
        if (!externalChat) return;
        const reminders = await this.pendingReminders(stimulus);
        const externalSchedule = await this.canonicalSchedule(stimulus);
        // A damaged receipt file must not disable ordinary conversation.
        if (this.outOfChat(stimulus)) return;
        const revision = stimulus.history.at(-1)?.id;
        const wake = speechWakeOf(stimulus);
        const ownStimulus = wokenByItsOwn(reminders, wake);
        const taken = revisions.has(stimulus.chatId) && revisions.get(stimulus.chatId) === revision;
        if (!ownStimulus && taken) return;
        revisions.set(stimulus.chatId, revision);
        return { reminders, wake, externalSchedule, ownStimulus: ownStimulus && (taken || !messageBeforeReminders(stimulus, wake)) };
    }
    /**
     * T54 (from handle, by role): the Character answers a wake taken up: within its character-wide allowance, it replies
     * directly, or its Speech Intent decides.
     */
    private async answerWake(stimulus: SpeechStimulus, fresh: FreshWake, revisions: Map<string, string | undefined>): Promise<void> {
        const { reminders, wake, externalSchedule, ownStimulus } = fresh;
        const sleep = sleepOfWake(stimulus, fresh);
        if (sleep === "unheard") return;
        const state = await this.state(stimulus.characterId);
        if (ownStimulus) await this.mutate(stimulus.characterId, (traffic) => {
            if (traffic.consecutiveSelfSpeechCount === 0) return false;
            traffic.consecutiveSelfSpeechCount = 0; return true;
        });
        // v0.8.13.55: the allowance is character-wide and stops monologue. A chat where someone else has the last word
        // (e.g. a question asked there while the Character was answering two other chats) is still considered.
        if (state.consecutiveSelfSpeechCount >= MAX_CONSECUTIVE_SELF_SPEECH && !awaitsReply(stimulus.history, stimulus.characterId)) return;
        const nudged = this.nudged.delete(nudgeKey(stimulus.characterId, stimulus.chatId));
        // T348: a Concierge or a Butler with the last word is not asked whether it goes on (a user who presses send with nothing written asks it to)
        if (!ownStimulus && !nudged && guidesUsers() && !awaitsReply(stimulus.history, stimulus.characterId)) return;
        const selfContinuation = selfContinuationOf(stimulus, state);
        const cyberizationRequest = await this.cyberizationRequestOf(stimulus);
        if (sleep === "asleep" || (!ownStimulus && answersDirectly(stimulus))) {
            await this.replyDirectly(stimulus, state, externalSchedule, cyberizationRequest, revisions, sleep);
            return;
        }
        await this.decideAndAct(stimulus, state, { reminders, wake, externalSchedule, cyberizationRequest, selfContinuation }, revisions);
    }
    /** T54 (from handle, by role): the Speech Intent decides; its reminders and schedule plan are applied, the decision is accounted for, and acted on */
    private async decideAndAct(stimulus: SpeechStimulus, state: SpeechTraffic, given: Omit<SpeechIntentGiven, "knownPeople">,
        revisions: Map<string, string | undefined>): Promise<void> {
        const knownPeople = this.hooks.createChat && this.hooks.knownPeople ? this.hooks.knownPeople(stimulus.characterId) : null;
        // T278 (R02): the files fetched for this decision are kept only until it has acted (its reply takes them: R16). The 0.9.60
        // audit's A60-06: let go whenever they were asked for, also when none could be read (before, a fetch that failed once was kept,
        // and the next decision was given nothing again without asking Akane Chat)
        const asked = Boolean(given.externalSchedule && this.hooks.newestFiles);
        try {
            const scheduleFiles = await this.scheduleFilesOf(stimulus, given.externalSchedule);
            await this.decideWithFiles(stimulus, state, { ...given, knownPeople, scheduleFiles }, revisions);
        } finally {
            if (asked) this.hooks.newestFilesDone?.(stimulus.characterId, stimulus.chatId);
            this.hooks.chatLorebooksDone?.(stimulus.characterId); // T330
        }
    }
    /** T278 (from decideAndAct): the decision, given the files when there are some, and what it does */
    private async decideWithFiles(stimulus: SpeechStimulus, state: SpeechTraffic, given: SpeechIntentGiven, revisions: Map<string, string | undefined>): Promise<void> {
        const { reminders, wake, externalSchedule, knownPeople } = given;
        const decision = await this.decideIntent(stimulus, given);
        await this.receiveReminders(stimulus, reminders, decision);
        await this.applySchedulePlan(stimulus, decision);
        console.log(`[SpeechIntent] ${stimulus.characterId}: ${decision.action}${decision.targetChatId ? " -> " + decision.targetChatId : ""}`);
        // v0.8.15.24: the whole decision — what woke it, why, and what it did besides speaking,
        // with outcomes — written once, after the calendar request above was sent (its outcome is part of it). The
        // speaking model receives it as its own decision (chat.ts); the memory keeps it when nothing is said here.
        const account = accountOfDecision(stimulus, decision, wake, externalSchedule, knownPeople);
        decision.account = account;
        await this.rememberUnspoken(stimulus, decision, account);
        await this.act(stimulus, state, decision, revisions);
    }
    /** v0.8.19.96 (from handle): the Speech stops, or the Character is not (or no longer) in the chat */
    private outOfChat(stimulus: SpeechStimulus): boolean {
        return this.stopping || !CHATS[stimulus.chatId]?.participantIds.includes(stimulus.characterId);
    }
    /** v0.8.19.96 (from handle): the chats' last handled message per Character (made on its first wake) */
    private revisionsOf(characterId: string): Map<string, string | undefined> {
        let revisions = this.handled.get(characterId);
        if (!revisions) { revisions = new Map(); this.handled.set(characterId, revisions); }
        return revisions;
    }
    /** v0.8.19.96 (from handle): the schedule reminders waiting for this Character in this chat (none when they cannot be read) */
    private async pendingReminders(stimulus: SpeechStimulus): Promise<ScheduleReminder[]> {
        try { // T122: measured as a step of the wake (reply-timing.ts)
            return await timedStep("Reading the reminders", async () => await this.hooks.externalReminders?.pending(stimulus.characterId, stimulus.chatId) ?? []);
        } catch (error) { console.error(`[ScheduleReminder] ${stimulus.characterId}: read failed: ${String(error)}`); return []; }
    }
    /** v0.8.19.96 (from handle): the chat's canonical schedule from Akane Chat (none when it cannot be read) */
    private async canonicalSchedule(stimulus: SpeechStimulus): Promise<{ document: ScheduleView; timeZone: string } | null> {
        try { return await timedStep("Reading the schedule", async () => await this.hooks.externalSchedule?.(stimulus.chatId) ?? null); }
        catch (error) { console.error(`[Schedule] ${stimulus.characterId}: canonical schedule read failed: ${String(error)}`); return null; }
    }
    /** v0.8.19.96 (from handle): whether a cyberization request waits for this Character's answer (none when it cannot be read) */
    private async cyberizationRequestOf(stimulus: SpeechStimulus): Promise<CyberizationRequestChoice | null> {
        if (!this.hooks.cyberizationRequestChoice) return null;
        try { return await this.hooks.cyberizationRequestChoice(stimulus.characterId, speechCandidateChats(stimulus.characterId, stimulus.chatId, (chatId) => this.hooks.externalChat?.(chatId) ?? false).map((chat) => chat.id)); }
        catch (error) { console.error(`[Cyberization] ${stimulus.characterId}: the request state could not be read: ${String(error)}`); return null; }
    }
    /**
     * T278 (A592-02): the files of the newest USER message, given to the Speech Intent only when the chat has a calendar (a list of
     * events may be written in them); none when they cannot be read (logged).
     */
    private async scheduleFilesOf(stimulus: SpeechStimulus, schedule: SpeechIntentGiven["externalSchedule"]): Promise<string | null> {
        if (!schedule || !this.hooks.newestFiles) return null;
        try { return await this.hooks.newestFiles(stimulus.characterId, stimulus.chatId, stimulus.history); }
        catch (error) { console.error(`[Schedule] ${stimulus.characterId}: the attached files could not be read for the calendar: ${String(error)}`); return null; }
    }
    /** v0.8.19.96 (from handle): the Speech Intent's decision, given everything the wake carries */
    private decideIntent(stimulus: SpeechStimulus, given: SpeechIntentGiven): Promise<SpeechIntentDecision> {
        const { reminders, wake, externalSchedule, selfContinuation } = given;
        // T122: measured as a step of the wake (reply-timing.ts)
        return timedStep("Speech Intent", () => (this.hooks.decide ?? decideSpeechIntent)({
            characterId: stimulus.characterId, triggerChatId: stimulus.chatId, scheduleReminders: reminders,
            // v0.8.10.6: as before the split, the Character itself chooses where to speak among every Akane Chat
            // chat it takes part in now (the chat that woke it comes first), not only that chat.
            candidateChats: speechCandidateChats(stimulus.characterId, stimulus.chatId, (chatId) => this.hooks.externalChat?.(chatId) ?? false),
            history: (chatId: string) => this.givenHistory(chatId),
            // A participant reads the whole chat, including what was said before it joined (see characterWasGroupMemberAt).
            recognizeMessage: (characterId, chat) => chat.participantIds.includes(characterId),
            scheduleDocument: externalSchedule?.document ?? null,
            scheduleTimeZone: externalSchedule?.timeZone,
            ...this.optionalIntentInput(stimulus, given),
            selfContinuation,
            lateRecall: wake.lateRecall, actionCompletion: wake.actionCompletion ? stimulus.actionCompletion ?? undefined : undefined,
            snapshot: this.lanes.promptSnapshot(stimulus.characterId, stimulus.chatId), signal: this.decisionsAbort.signal,
            activeTopics: rankResearchActiveTopics(CHARACTERS[stimulus.characterId]!.config, this.lanes.researchSnapshot(stimulus.characterId)),
        }));
    }
    /** T278 (from decideIntent, R24): the inputs of the Speech Intent that only some wakes carry */
    private optionalIntentInput(stimulus: SpeechStimulus, given: SpeechIntentGiven) {
        const { knownPeople, cyberizationRequest, scheduleFiles } = given;
        const chatLorebook = this.hooks.chatLorebook;
        return {
            // T330: each chat's lorebook, as its reply gets it
            ...(chatLorebook ? { lorebook: (chat: ChatDefinition, history: readonly StoredMessage[], maxTokens: number) => chatLorebook(stimulus.characterId, chat, history, maxTokens) } : {}),
            ...(scheduleFiles ? { scheduleFiles } : {}),
            ...(knownPeople ? { knownPeople, pendingChats: this.hooks.pendingChats?.(stimulus.characterId) ?? [], selfIds: this.hooks.selfIds?.(stimulus.characterId) ?? [] } : {}),
            ...(cyberizationRequest ? { cyberizationRequest } : {}),
        };
    }
    /** v0.8.19.96 (from handle): the reminders the decision took in this chat are received (reception, not public speech, completes one) */
    private async receiveReminders(stimulus: SpeechStimulus, reminders: ScheduleReminder[], decision: SpeechIntentDecision): Promise<void> {
        if (this.stopping || !reminders.length || decision.characterId !== stimulus.characterId
            || decision.scheduleReminders?.chatId !== stimulus.chatId
            || !CHATS[stimulus.chatId]?.participantIds.includes(stimulus.characterId)) return;
        // Errors/aborts before this leave it pending.
        const accepted = reminders.filter((item) => decision.scheduleReminders!.items.some((receipt) => receipt.id === item.id));
        try {
            await this.hooks.externalReminders?.received(stimulus.characterId, stimulus.chatId, accepted);
        } catch (error) { console.error(`[ScheduleReminder] ${stimulus.characterId}: receipt save failed: ${String(error)}`); }
    }
    /** v0.8.19.96 (from handle): a calendar change the decision asked for is sent (in this chat only); its outcome is kept on the decision */
    private async applySchedulePlan(stimulus: SpeechStimulus, decision: SpeechIntentDecision): Promise<void> {
        if (this.stopping || !decision.schedulePlan) return;
        if (decision.schedulePlan.chatId === stimulus.chatId && decision.characterId === stimulus.characterId) {
            decision.scheduleOutcome = await this.hooks.externalScheduleChange?.(stimulus.characterId, decision.schedulePlan)
                ?? { chatId: stimulus.chatId, ok: false, error: "Canonical schedule request transport is unavailable." };
        } else {
            decision.scheduleOutcome = { chatId: stimulus.chatId, ok: false, error: "Cross-chat schedule edits are not allowed." };
        }
    }
    /**
     * v0.8.13.56: the Character decided not to speak here; it remembers that decision, and
     * why, as its own experience (not as a chat message). A fallback silence (no usable answer) is not a decision.
     * v0.8.15.23 (a regression reported): also a wake that carried its own stimulus (the reminders its
     * Speech Intent was given, a late recall, its own research finishing or stopped), remembered with what it was.
     * v0.8.15.24: also starting a new chat or speaking in another chat (nothing is said here either), and with what
     * it did (deeds); doing something — asking for a calendar change, starting a chat — is not "nothing happened".
     */
    private async rememberUnspoken(stimulus: SpeechStimulus, decision: SpeechIntentDecision, account: SpeechIntentAccount): Promise<void> {
        const spokeHere = decision.action === "speak" && decision.targetChatId === stimulus.chatId;
        const notSpokenHere = decision.action === "silent" ? decision.decided === true : !spokeHere;
        const deeds = unspokenDeeds(account);
        if (this.stopping || !notSpokenHere || decision.characterId !== stimulus.characterId) return;
        // Someone else has the last word there, the wake carried a stimulus of its own, or it did something: right
        // after its own utterance with nothing new and nothing done, staying quiet is not a decision.
        if (!(awaitsReply(stimulus.history, stimulus.characterId) || account.triggers.length || didSomething(deeds))) return;
        await recordUnspoken({ characterId: stimulus.characterId, persona: recordedPersonaOf(stimulus.characterId), chatId: stimulus.chatId,
            kind: "decided", reason: account.reason, history: stimulus.history, triggers: account.triggers, deeds })
            .catch((error: unknown) => console.error(`[SpeechRestraint] ${stimulus.characterId}: could not be remembered: ${String(error)}`));
    }
    /** v0.8.19.96 (from handle): what the decision does: a new chat, or speaking (then a cyberization request it proposed) */
    private async act(stimulus: SpeechStimulus, state: SpeechTraffic, decision: SpeechIntentDecision, revisions: Map<string, string | undefined>): Promise<void> {
        if (this.stopping) return;
        if (decision.action === "create_chat" && decision.createChat) { await this.askForChat(stimulus.characterId, decision.createChat); return; }
        if (decision.action !== "speak" || !decision.targetChatId) return;
        // A consultation after a declined decision is never spoken in the conversation it was declined for.
        if (decision.afterRefusalIn && decision.targetChatId === decision.afterRefusalIn) return;
        await this.speakAndRequest(stimulus.characterId, state, decision, revisions);
    }
    /** T279 (T54, from act): asks Akane Chat for the new chat the decision wants; a failure is logged. */
    private async askForChat(characterId: string, request: NonNullable<SpeechIntentDecision["createChat"]>): Promise<void> {
        try { await this.hooks.createChat?.(characterId, request); }
        catch (error) { console.error(`[ChatCreate] ${characterId}: the request could not be sent: ${error instanceof Error ? error.message : String(error)}`); }
    }
    /** T279 (T54, from act): speaks, then sends the cyberization request it proposed when the utterance was said. */
    private async speakAndRequest(characterId: string, state: SpeechTraffic, decision: SpeechIntentDecision, revisions: Map<string, string | undefined>): Promise<void> {
        const outcome = await this.speak(characterId, state, decision, revisions);
        // v0.8.13.2: the proposal was said in the Character's own words; now Akane Chat asks the person "Go to the hospital?".
        if (!decision.requestCyberization || !outcome || !outcome.spoken) return;
        try { await this.hooks.requestCyberization?.(characterId, decision.targetChatId!); }
        catch (error) { console.error(`[Cyberization] ${characterId}: the request could not be sent: ${error instanceof Error ? error.message : String(error)}`); }
    }
    /** Waits for the gap after its last utterance, then generates in the destination's turn (shared by both paths). */
    private async speak(characterId: string, state: SpeechTraffic, decision: SpeechIntentDecision, revisions: Map<string, string | undefined>): Promise<SpeechGenerationOutcome | void> {
        noteSpokenChat(decision.targetChatId!); // T122
        const delay = selfSpeechGapLeft(state.lastSpeechCompletedAtMs);
        if (delay > 0 && !await timedStep("Gap after its last utterance", () => this.wait(delay))) return;
        let generation: Promise<SpeechGenerationOutcome | void> | undefined;
        const queued = Date.now();
        await this.queue.enqueue(decision.targetChatId!, async () => {
            noteWaited("Waiting for the chat's turn", queued); // T122
            const targetId = decision.targetChatId!;
            if (this.stopping || !CHATS[targetId]?.participantIds.includes(characterId)
                || !CHARACTERS[characterId]) return;
            const history = await this.history(targetId);
            if (!history) { console.error(`[SpeechIntent] ${characterId}: ${targetId} is not a chat Akane Chat has given; nothing is said there`); return; }
            // The exception holds for the destination itself: answering someone there, never a third monologue elsewhere.
            if (state.consecutiveSelfSpeechCount >= MAX_CONSECUTIVE_SELF_SPEECH && !awaitsReply(history, characterId)) return;
            if (movedOnSince(history, decision.targetMessageId, characterId)) {
                // No speaker substitution: the same owner independently reconsiders this newer scene.
                revisions.delete(targetId);
                this.lanes.wakeSpeechIntent({ characterId, chatId: targetId, history });
                return;
            }
            // Start inside admission, but never occupy the chat FIFO while an owner types.
            generation = this.start(decision);
        });
        const outcome = await generation;
        // T124: the messages its reply read before it wrote are answered: the wake they started does not run for them again.
        if (outcome && outcome.spoken && outcome.readUpTo) revisions.set(decision.targetChatId!, outcome.readUpTo);
        return outcome;
    }
    /**
     * v0.8.13.60: the 1:1 reply without Speech Intent. The speaking model answers, or chooses
     * silence itself (remembered with its own reason); what it asked for with its utterance is done after it spoke.
     */
    private async replyDirectly(stimulus: SpeechStimulus, state: SpeechTraffic, schedule: { document: ScheduleView; timeZone: string } | null,
        cyberization: CyberizationRequestChoice | null, revisions: Map<string, string | undefined>, sleep?: DirectReplyChoices["sleep"]): Promise<void> {
        const { characterId, chatId } = stimulus;
        const decision = await this.replyDecision(stimulus, schedule, cyberization, sleep);
        const isGroup = Boolean(decision.direct!.group);
        console.log(`[SpeechIntent] ${characterId}: ${isGroup ? `group reply without Speech Intent (${decision.direct!.group!.otherChats.length} other chats shown)` : "1:1 reply without Speech Intent"} -> ${chatId}`);
        const outcome = await this.speak(characterId, state, decision, revisions);
        if (!outcome || this.stopping) return;
        // It read what came in while typing and decided not to send its reply: those messages are considered already.
        if (!outcome.spoken && outcome.readUpTo) revisions.set(chatId, outcome.readUpTo);
        if (outcome.elsewhere) { await this.speakElsewhereInstead(characterId, chatId, outcome.elsewhere, revisions); return; }
        // Its own decision not to speak, in its own words (written by the speaking model itself).
        if (outcome.silent) { await this.rememberDecided(characterId, chatId, outcome.silent.reason); return; }
        if (!outcome.spoken || !outcome.actions) return;
        if (outcome.actions.fallAsleep) fallAsleep(characterId); // T300: it dozed off with what it said
        await this.doWhatTheReplyAsked(characterId, chatId, decision, outcome);
    }
    /** T300 (from replyDirectly, R24): the decision of a reply in its sleep, or of a reply with what it may do and where it is in its night. */
    private async replyDecision(stimulus: SpeechStimulus, schedule: { document: ScheduleView; timeZone: string } | null,
        cyberization: CyberizationRequestChoice | null, sleep: DirectReplyChoices["sleep"]): Promise<SpeechIntentDecision> {
        if (sleep === "asleep") return asleepDecision(stimulus);
        const decision = await this.directDecision(stimulus, schedule, cyberization);
        if (sleep) decision.direct!.sleep = sleep;
        return decision;
    }
    /** v0.8.22.94 (T54, R24: replyDirectly, 48, by its parts): the decision of a reply without Speech Intent, with what the reply may do. */
    private async directDecision(stimulus: SpeechStimulus, schedule: { document: ScheduleView; timeZone: string } | null, cyberization: CyberizationRequestChoice | null): Promise<SpeechIntentDecision> {
        const { characterId, chatId } = stimulus;
        const isGroup = CHATS[chatId]?.kind !== "individual";
        return { id: randomUUID(), characterId, action: "speak", targetChatId: chatId,
            targetMessageId: stimulus.history.at(-1)?.id, topic: "",
            direct: { schedule, cyberization: cyberization?.chatId === chatId ? cyberization : null, ...this.chatsOffered(characterId), personas: personasToBring(characterId, chatId), // 0.9.42.1.2 (T132)
                group: isGroup ? { title: chatTitle(chatId), otherChats: await this.otherWaitingChats(characterId, chatId) } : null } };
    }
    /** v0.8.22.94 (T54): the people and chats a reply may start a chat with (none when starting a chat is not offered). */
    private chatsOffered(characterId: string): Pick<NonNullable<SpeechIntentDecision["direct"]>, "knownPeople" | "pendingChats" | "selfIds"> {
        const offersChat = Boolean(this.hooks.createChat && this.hooks.knownPeople);
        return {
            knownPeople: offersChat ? this.hooks.knownPeople!(characterId) : [],
            pendingChats: offersChat ? this.hooks.pendingChats?.(characterId) ?? [] : [],
            selfIds: offersChat ? this.hooks.selfIds?.(characterId) ?? [] : [],
        };
    }
    /** v0.8.22.94 (T54): its decision not to speak in `chatId`, with its own reason, remembered while a reply is awaited there. */
    private async rememberDecided(characterId: string, chatId: string, reason: string | null): Promise<void> {
        const history = await this.history(chatId);
        if (history && awaitsReply(history, characterId)) {
            await recordUnspoken({ characterId, chatId, kind: "decided", reason, history, persona: recordedPersonaOf(characterId) })
                .catch((error: unknown) => console.error(`[SpeechRestraint] ${characterId}: could not be remembered: ${String(error)}`));
        }
    }
    /**
     * v0.8.15.168: it would rather speak in another of its chats: remembered here as its decision, then asked
     * there with that chat in front of it (the same wake a Speech Intent "speak elsewhere" gets, see speak()).
     * v0.8.22.94 (T54): out of replyDirectly.
     */
    private async speakElsewhereInstead(characterId: string, chatId: string, elsewhere: NonNullable<SpeechGenerationOutcome["elsewhere"]>, revisions: Map<string, string | undefined>): Promise<void> {
        const other = elsewhere.chatId;
        console.log(`[SpeechIntent] ${characterId}: group reply: rather speaks in ${other} than ${chatId}`);
        await this.rememberDecided(characterId, chatId, elsewhere.reason);
        const otherHistory = CHATS[other]?.participantIds.includes(characterId) ? await this.history(other) : null;
        if (!otherHistory) { console.error(`[SpeechIntent] ${characterId}: ${other} is not a chat Akane Chat has given; nothing is said there`); return; }
        revisions.delete(other);
        this.lanes.wakeSpeechIntent({ characterId, chatId: other, history: otherHistory });
    }
    /** v0.8.22.94 (T54): what the 1:1 reply asked for with its utterance, done after it spoke, and remembered right after the reply. */
    private async doWhatTheReplyAsked(characterId: string, chatId: string, decision: SpeechIntentDecision, outcome: SpeechGenerationOutcome): Promise<void> {
        const actions = outcome.actions!;
        const scheduleOutcome = await this.sendScheduleChange(characterId, chatId, actions.schedulePlan);
        await this.othersTheReplyAsked(characterId, chatId, actions);
        // v0.8.15.24 (not only the utterance, what was done besides it too): what it did with the
        // reply, and the outcome of the calendar request when it was sent, is remembered right after the reply.
        const deeds = directReplyDeeds({ schedulePlan: actions.schedulePlan, scheduleOutcome, schedule: decision.direct!.schedule?.document ?? null,
            chatTitle: chatTitle(chatId), requestCyberization: actions.requestCyberization === true, createChat: actions.createChat,
            personName: (id) => {
                const person = decision.direct!.knownPeople.find((item) => item.id === id);
                if (!person) throw new Error(`The 1:1 reply invited ${id}, who is not among the people ${characterId} knows.`);
                return person.name;
            } });
        if (!deeds.length) return;
        if (!outcome.reply) { console.error(`[SpeechRestraint] ${characterId}: what its 1:1 reply did could not be remembered: the reply was not reported as stored`); return; }
        await recordActed({ chatId, reply: outcome.reply, deeds })
            .catch((error: unknown) => console.error(`[SpeechRestraint] ${characterId}: what its 1:1 reply did could not be remembered: ${String(error)}`));
    }
    /**
     * 0.9.42.1.2 (R24: doWhatTheReplyAsked, 14): after the calendar change, in its order: the persona it brings to the front (T132,
     * from its next utterance on), the hospital request, the new chat.
     */
    private async othersTheReplyAsked(characterId: string, chatId: string, actions: DirectReplyActions): Promise<void> {
        if (actions.bringToFront) personaChosen(characterId, actions.bringToFront, chatId);
        if (actions.requestCyberization) {
            try { await this.hooks.requestCyberization?.(characterId, chatId); }
            catch (error) { console.error(`[Cyberization] ${characterId}: the request could not be sent: ${error instanceof Error ? error.message : String(error)}`); }
        }
        if (actions.createChat) {
            try { await this.hooks.createChat?.(characterId, actions.createChat); }
            catch (error) { console.error(`[ChatCreate] ${characterId}: the request could not be sent: ${error instanceof Error ? error.message : String(error)}`); }
        }
    }
    /** v0.8.22.94 (T54): the calendar change its reply asked for, sent (undefined: none asked). */
    private async sendScheduleChange(characterId: string, chatId: string, plan: NonNullable<SpeechGenerationOutcome["actions"]>["schedulePlan"]): Promise<ScheduleOutcome | undefined> {
        if (!plan) return undefined;
        const scheduleOutcome = await this.hooks.externalScheduleChange?.(characterId, plan)
            ?? { chatId, ok: false, error: "Canonical schedule request transport is unavailable." };
        console.log(`[Schedule] ${characterId}: change requested after its 1:1 reply: ${scheduleOutcome.ok || scheduleOutcome.pending ? "sent" : `not sent (${scheduleOutcome.error ?? "unknown"})`}`);
        return scheduleOutcome;
    }
    /**
     * v0.8.15.168: the Character's other waiting chats for a group reply without Speech Intent: only when its model's
     * context window is GROUP_OTHER_CHATS_MIN_CONTEXT_TOKENS or more (decided by the context size); a chat
     * waits when someone else has the last word there. Newest activity first, at most OTHER_CHATS_MAX.
     */
    private async otherWaitingChats(characterId: string, chatId: string): Promise<OtherWaitingChat[]> {
        const config = CHARACTERS[characterId]?.config;
        if (!config) return [];
        const model = getModelConfig(effectiveModelId(config));
        if ((model?.contextWindowTokens ?? 0) < GROUP_OTHER_CHATS_MIN_CONTEXT_TOKENS) return [];
        const candidates = speechCandidateChats(characterId, chatId, (id) => this.hooks.externalChat?.(id) ?? false).filter((chat) => chat.id !== chatId);
        const waiting: { chat: ChatDefinition; history: readonly StoredMessage[]; at: string }[] = [];
        for (const chat of candidates) {
            const history = await this.givenHistory(chat.id);
            if (!awaitsReply(history, characterId)) continue;
            waiting.push({ chat, history, at: history.at(-1)?.timestamp ?? "" });
        }
        waiting.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
        return waiting.slice(0, OTHER_CHATS_MAX).map(({ chat, history }) => otherWaitingChat({ id: chat.id, title: chat.title }, history, characterId));
    }
    /**
     * v0.8.10.13: the Character opens an empty chat once (Character Card first_mes as a reference in the topic).
     * Same queue, stop handling and generation as a "speak" decision; nothing happens once the chat has a message.
     * Returns the generation's outcome (null: nothing was generated).
     */
    // T348: `words`: what it says, as it is written (the greeting of a Concierge or a Butler); none: it says it in its own words.
    async greet(characterId: string, chatId: string, topic: string, onlyIfEmpty = true, words?: string): Promise<SpeechGenerationOutcome | null> {
        if (this.stopping || !CHATS[chatId]?.participantIds.includes(characterId)) return null;
        if (sleepState(characterId).asleep) return null; // T300: asleep, it greets nobody and opens no chat it created (A74-05)
        const decision: SpeechIntentDecision = { id: randomUUID(), characterId, action: "speak", targetChatId: chatId, topic, ...(words ? { words } : {}) };
        let generation: Promise<SpeechGenerationOutcome | void> | undefined;
        await this.queue.enqueue(chatId, async () => {
            if (this.stopping || !CHATS[chatId]?.participantIds.includes(characterId) || !CHARACTERS[characterId]) return;
            const history = await this.history(chatId);
            if (!history) { console.error(`[SpeechIntent] ${characterId}: ${chatId} is not a chat Akane Chat has given; nothing is said there`); return; }
            if (onlyIfEmpty && history.length > 0) return;
            generation = this.start(decision);
        });
        return generation ? (await generation) ?? null : null;
    }
    private start(decision: SpeechIntentDecision): Promise<SpeechGenerationOutcome | void> {
        const generation = this.hooks.generate(decision);
        this.inFlight.add(generation);
        void generation.then(() => this.inFlight.delete(generation), () => this.inFlight.delete(generation));
        return generation;
    }
    /** v0.8.15.72 (review finding): a chat that is no longer one of the Character's (a venue's thread past its 36 hours) is forgotten by every Character's handled map. */
    forgetChat(chatId: string): void {
        for (const revisions of this.handled.values()) revisions.delete(chatId);
        // v0.8.19.1 (a memory review given as a reference; reproduced on 0.8.19.0: after 10,000 threads had been
        // forgotten, 10,000 cursors were still held, saved and loaded again): the thread's cursor in the saved speech state
        // goes too, and with it the cursor of every other venue thread that is no longer a chat (those left by the versions
        // until v0.8.19.0). In the Character's one line of state updates, so a recognition under way is not crossed. The
        // cursors of the ordinary chats stay (a chat joined again is not recognized twice).
        for (const characterId of [...this.states.keys()]) { // the states loaded; one not loaded yet is cleared the next time
            void this.mutate(characterId, (state) => {
                let changed = false;
                for (const id of Object.keys(state.cursors)) {
                    if (id === chatId || (isVenueChatId(id) && !CHATS[id])) { delete state.cursors[id]; changed = true; }
                }
                return changed;
            }).catch(() => undefined); // logged by mutate
        }
    }
    /** Empty-send asks for consideration again but never fabricates another person's message. */
    nudge(chatId: string): void {
        for (const characterId of CHATS[chatId]?.participantIds ?? []) { this.handled.get(characterId)?.delete(chatId); this.nudged.add(nudgeKey(characterId, chatId)); }
    }
    private wait(milliseconds: number): Promise<boolean> {
        if (this.stopping) return Promise.resolve(false);
        return new Promise((resolve) => {
            const finish = (result: boolean) => { clearTimeout(timer); this.decisionsAbort.signal.removeEventListener("abort", abort); resolve(result); };
            const abort = () => finish(false);
            const timer = setTimeout(() => finish(true), milliseconds);
            this.decisionsAbort.signal.addEventListener("abort", abort, { once: true });
        });
    }
    beginShutdown(): void {
        this.stopping = true;
        this.decisionsAbort.abort();
        this.queue.stop();
    }
    async drain(): Promise<void> {
        await this.queue.drain();
        while (this.inFlight.size) await Promise.allSettled([...this.inFlight]);
        await Promise.all([...this.stateWrites.values()]);
    }
}
