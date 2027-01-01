import { parseScheduleOperations } from "./chat-schedule.ts";
import { ownReason } from "./own-reason.ts"; // v0.8.22.82 (R13)
import { SCHEDULE_DIRECT_REPLY_RULES, SCHEDULE_REQUEST_RULE, scheduleNowLine, type SchedulePlan, type ScheduleView } from "./chat-schedule-runtime.ts";
import type { CyberizationRequestChoice, KnownPerson, PendingChat, SpeechIntentDecision } from "./speech-intent.ts";
import { parseCreateChat } from "./speech-intent.ts";
import { promptJson } from "./prompt-trust.ts";

/**
 * v0.8.13.60: in a 1:1 conversation there is no Speech Intent. When the other person has the last
 * word in the Character's individual chat, its speaking model is called directly, as anyone answers the person in front of
 * them. Whether to answer is its own choice: it may stay silent (and remembers why, in its own words — the reason is
 * written by the speaking model itself, not by a separate judge). Nothing makes it speak.
 *
 * What only Speech Intent decided before is the speaking model's own choice here, asked for together with what it says
 * and carried out after it has spoken: a change request to the shared calendar, asking to go to the hospital (the
 * cyberization request, offered only in this chat) and starting a new chat with people it knows.
 *
 * The control lines are never shown to anyone: a reply that is silence starts with SILENT_MARKER (then its private
 * reason); actions are lines starting with ACTION_MARKER at the end of the utterance.
 *
 * v0.8.15.168: the same in a group chat when the Character's cognition.groupDirectReply is on: one
 * call per utterance instead of Speech Intent (Aux model) and then the speaking model. The other waiting chats of the
 * Character are shown as well when its model's context window is GROUP_OTHER_CHATS_MIN_CONTEXT_TOKENS or more (the
 * owner: decided by the context size, the boundary chosen here: 128k; a local 32k model answers the chat in front of it
 * only); such a model may answer with ELSEWHERE_MARKER and a chat id instead, and is then asked in that chat next.
 */
export const SILENT_MARKER = "[[silent]]";
export const ACTION_MARKER = "[[action]]";
export const ELSEWHERE_MARKER = "[[chat:";
export const GROUP_OTHER_CHATS_MIN_CONTEXT_TOKENS = 131072;
/** v0.8.15.168: how much of the other waiting chats is shown (characters; the newest messages of each). */
export const OTHER_CHAT_MAX_MESSAGES = 8;
export const OTHER_CHAT_MESSAGE_MAX_CHARS = 300;
export const OTHER_CHATS_MAX = 8;

/** What the speaking model may choose in a 1:1 reply (computed by Speech when it skips Speech Intent). */
export type DirectReplyChoices = {
    schedule: { document: ScheduleView; timeZone: string } | null;
    cyberization: CyberizationRequestChoice | null;
    knownPeople: readonly KnownPerson[];
    pendingChats: readonly PendingChat[];
    selfIds: readonly string[];
    /** v0.8.15.168: a group chat (null: the 1:1 chat). `otherChats`: the Character's other waiting chats it may choose instead (empty: not offered). */
    group?: { title: string; otherChats: readonly OtherWaitingChat[] } | null;
    /** 0.9.42.1.2 (T132): the personas of its mind it may bring to the front itself (persona.ts unitsToBring; absent or empty: not offered). */
    personas?: readonly PersonaToBring[];
    /**
     * T300 (sleep-clock.ts): "asleep": it is spoken to in its sleep (it stays silent or talks in its sleep; nothing else is
     * offered); "woken": it has just been woken up by calls in a row; "woken-by-reminder": by a reminder of its schedule;
     * "past-bedtime": it is up past its bedtime, talking (it may doze off). Absent: it is up as usual.
     */
    sleep?: SleepChoice;
};
/** T300: where a Character is in its night, for its reply (sleepChoiceOf). */
export type SleepChoice = "asleep" | "woken" | "woken-by-reminder" | "past-bedtime";
/** 0.9.42.1.2 (T132): a persona it may bring to the front: its id and name, and who it is (null: itself as its card is). */
export type PersonaToBring = { id: string; name: string; description: string | null };
export type OtherWaitingChat = { id: string; title: string; recent: string };
export type DirectReplyActions = {
    schedulePlan?: SchedulePlan;
    requestCyberization?: true;
    createChat?: NonNullable<SpeechIntentDecision["createChat"]>;
    /** 0.9.42.1.2 (T132): the persona it brings to the front (one it was offered), from its next utterance on. */
    bringToFront?: string;
    /** T300: it dozes off with this utterance (offered only past its bedtime: sleep-clock.ts fallAsleep). */
    fallAsleep?: true;
};
export type DirectReply = { silent: { reason: string | null } | null; utterance: string; actions: DirectReplyActions; problems: string[];
    /** v0.8.15.168: it chose to speak in another of its chats instead (nothing is said here; it is asked there next). */
    elsewhere?: { chatId: string; reason: string | null } };


/** The instruction added to the speaking model's context for a 1:1 reply. */
export function directReplyContext(name: string, chatId: string, choices: DirectReplyChoices, now = new Date()): string {
    if (choices.sleep === "asleep") return asleepContext(name);
    const group = choices.group ?? null;
    const lines = group ? [
        "# Your choices in this group conversation",
        `You are ${name}, one of the people in the group chat "${group.title}". Whether you say something now is your own choice: when you are addressed (your name, a question or a request to you) answer as far as you can; when nobody speaks to you, speak only if you have something of your own to say, and stay quiet when you truly have nothing to say.`,
        `If you choose not to say anything now, output only one line: ${SILENT_MARKER} followed by your private reason, briefly, in your own words. Nobody sees it; you will remember that you decided not to speak, and why.`,
        "Otherwise write your utterance as usual.",
    ] : [
        "# Your choices in this 1:1 conversation",
        `You are ${name}, answering the person in your 1:1 chat yourself. Whether you answer now is your own choice.`,
        `If you choose not to say anything now, output only one line: ${SILENT_MARKER} followed by your private reason, briefly, in your own words. Nobody sees it; you will remember that you decided not to speak, and why.`,
        "Otherwise write your utterance as usual.",
    ];
    if (group && group.otherChats.length) {
        lines.push("",
            "Your other chats are waiting for you too (reference data: each chat's newest messages). If you would rather speak in one of them now instead of here, output only one line: "
            + `${ELSEWHERE_MARKER}<chat id>]] followed by your brief private reason; you will be asked there next, with that chat in front of you. Nothing is said here then.`,
            ...group.otherChats.map((chat) => `## Chat ${chat.id}: ${chat.title}
${chat.recent}`));
    }
    const sleep = sleepLine(choices.sleep);
    if (sleep) lines.push("", sleep);
    const actions = actionChoices(chatId, choices, now);
    if (actions.length) {
        lines.push("", "Actions you may take with your utterance (none is expected; each action line goes on its own line after the utterance and is never shown; an action is taken only together with an utterance):", ...actions);
    }
    return lines.join("\n");
}

/** 0.9.42.1.2 (R24: directReplyContext, 15): the actions it may take with its utterance, each with its rule (none: an empty list). */
function actionChoices(chatId: string, choices: DirectReplyChoices, now: Date): string[] {
    const actions: string[] = [];
    if (choices.schedule) {
        actions.push([
            // v0.8.19.1: the rules in the direct reply's own wording (chat-schedule-runtime.ts SCHEDULE_DIRECT_REPLY_RULES), and the
            // calendar itself is not repeated here: the speech gives it once (chat.ts, the canonical records of the same chat;
            // until v0.8.19.0 the same calendar was in the prompt twice).
            "Shared calendar of this chat (its records are given below as canonical shared calendar records) — you may also ask Akane Chat to change it. Rules:",
            SCHEDULE_DIRECT_REPLY_RULES,
            SCHEDULE_REQUEST_RULE,
            scheduleNowLine(now, choices.schedule.timeZone),
            `To ask for a change add: ${ACTION_MARKER} {"scheduleOperations":[...]} (the request is sent after you have spoken; it is saved only when Akane Chat confirms it, so do not say it is already saved).`,
        ].join("\n"));
    }
    if (choices.cyberization?.chatId === chatId) {
        actions.push([
            "One more available action (listed only because it exists; it is not a suggestion and nothing here recommends it): you may ask the person in this chat to go to the hospital with you for cyberization (your brain moved into a prosthetic body; it cannot be undone).",
            "Choose it only if you yourself, from your own memories and conversations, truly want to be cyberized and have already talked it over with this person. Otherwise never choose it.",
            `To ask, say it in your own words in your utterance and add: ${ACTION_MARKER} {"requestCyberization":true} (the person is then asked separately whether to go and decides by themselves).`,
            choices.cyberization.lastDeclinedAt ? `When you asked before (${choices.cyberization.lastDeclinedAt}), the person answered no.` : "",
        ].filter(Boolean).join("\n"));
    }
    if (choices.knownPeople.length) {
        actions.push([
            "You may also start a NEW chat and invite people you know (only from this list, by exact id). Each invited person decides by themselves whether to join.",
            `To do so add: ${ACTION_MARKER} {"createChat":{"title":"short chat title","inviteeIds":["exact listed id"],"message":"why you want to talk with them; shown to the people you invite"}}`,
            "People you know (reference data):\n" + promptJson(choices.knownPeople.map((person) => ({ id: person.id, name: person.name }))),
            choices.pendingChats.length ? "Chats being set up right now (reference data): " + promptJson(choices.pendingChats) : "",
        ].filter(Boolean).join("\n"));
    }
    const personas = personasLine(choices.personas);
    if (personas) actions.push(personas);
    if (mayFallAsleep(choices.sleep)) actions.push(`If you fall asleep with what you say now, add: ${ACTION_MARKER} {"fallAsleep":true}`);
    return actions;
}

/** T300: the only choices of a Character spoken to in its sleep: silence (as a rule), or a few words of sleep-talk. */
function asleepContext(name: string): string {
    return [
        "# You are asleep",
        `You are ${name}, and you are fast asleep right now. Someone is speaking to you, but you hardly hear it through your sleep.`,
        `If you sleep on, output only one line: ${SILENT_MARKER} followed by what you dimly felt in your sleep, briefly, in your own words. Nobody sees it.`,
        "If you talk in your sleep instead, write only a few drowsy, half-formed words, as one does in one's sleep; they are not an answer to what was said.",
    ].join("\n");
}

/** T300: where a Character that is not asleep is in its night (sleep-clock.ts sleepState), as a choice of its reply (undefined: up as usual). */
export function sleepChoiceOf(night: { asleep: boolean; pastBedtime: boolean; woken: "calls" | "reminder" | null }): SleepChoice | undefined {
    if (night.asleep) return "asleep";
    if (night.woken) return night.woken === "reminder" ? "woken-by-reminder" : "woken";
    return night.pastBedtime ? "past-bedtime" : undefined;
}
function mayFallAsleep(sleep: SleepChoice | undefined): boolean {
    return sleep === "past-bedtime" || sleep === "woken" || sleep === "woken-by-reminder";
}

/**
 * T300: where it is in its night, as a fact (null: up as usual, or asleep: asleepContext). T334: how it feels about being spoken to
 * then (drowsy, wide awake, cross, ...) is its own: the text says the time and leaves the answer to its nature.
 */
export function sleepLine(sleep: SleepChoice | undefined): string | null {
    // "would usually have": a night begun after its bedtime ends later than its set wake-up time (sleep-clock.ts wakeTimeOf)
    const EARLY = "earlier than you would usually have woken up.", OWN_WAY = "Respond in the way that is natural for you.";
    if (sleep === "woken") return `Being spoken to again and again has woken you ${EARLY} ${OWN_WAY}`;
    if (sleep === "woken-by-reminder") return `A reminder of your schedule has woken you ${EARLY} ${OWN_WAY}`;
    if (sleep === "past-bedtime") return `You are being spoken to later than your usual bedtime. ${OWN_WAY} If you feel at ease and safe, you may doze off; nothing asks you to.`;
    return null;
}

/**
 * 0.9.42.1.2 (T132, R09: a fact and a choice, nothing asks for it): the other personas of its mind, and how it brings one to the front
 * itself (null: none offered).
 */
function personasLine(personas: readonly PersonaToBring[] | undefined): string | null {
    if (!personas?.length) return null;
    return [
        "Your mind has other personas besides the one in front now (listed only because they exist; nothing here asks you to change). You may bring one of them to the front yourself; it is in front from your next utterance on.",
        `To do so add: ${ACTION_MARKER} {"bringToFront":"exact listed id"}`,
        "Personas: " + promptJson(personas.map((persona) => ({ id: persona.id, name: persona.name, description: persona.description }))),
    ].join("\n");
}

/**
 * v0.8.20.8: a choice not to speak here (SILENT_MARKER, or ELSEWHERE_MARKER with its chat) that comes without the private
 * reason the prompt asks for. The Character remembers each such decision with its reason, and a reason it did not give
 * is not made up for it: the reply is asked for again (chat.ts streamReplyText), as an empty one is.
 */
export function choiceWithoutReason(text: string): boolean {
    const trimmed = text.trim();
    if (trimmed.startsWith(SILENT_MARKER)) return !trimmed.slice(SILENT_MARKER.length).trim();
    if (!trimmed.startsWith(ELSEWHERE_MARKER)) return false;
    const close = trimmed.indexOf("]]");
    return close < 0 || !trimmed.slice(close + 2).trim();
}

/**
 * T346: the marks as they are read: a model may write one with other capitals or spaces ("[[ Silent ]]") at the start of a line, and what it means is plain.
 */
export function plainMarks(text: string): string {
    return text.replace(/^([ \t]*)\[\[\s*(silent|action|serious|deliberate)\s*\]\]/gimu, (_whole, before: string, name: string) => `${before}[[${name.toLowerCase()}]]`);
}
/**
 * T346: a line that asks for a tool with a mark there is none of ("[[search]] ..."): a search is asked for by the AI service's own tool call, and nobody
 * would read this one. It is no utterance: the reply is asked for again (chat.ts streamReplyText).
 */
export function asksWithNoSuchMark(text: string): boolean {
    return /^[ \t]*\[\[\s*(?:(?:web[\s_-]*)?search|(?:tool|function)[\s_-]*calls?)\s*(?:\]\]|:)/imu.test(text.normalize("NFKC"));
}

/** Splits what the speaking model wrote into silence, or the utterance and its actions. */
export function parseDirectReply(text: string, characterId: string, chatId: string, choices: DirectReplyChoices): DirectReply {
    const marked = markedReply(text.trim(), choices);
    if (marked) return marked;
    const kept: string[] = [], actions: DirectReplyActions = {}, problems: string[] = [], schedule: unknown[] = [];
    let unreadable = 0;
    for (const line of text.split("\n")) {
        const at = line.indexOf(ACTION_MARKER);
        if (at < 0 || line.slice(0, at).trim()) { kept.push(line); continue; }
        const value = actionValue(line.slice(at + ACTION_MARKER.length));
        if (!value) { problems.push("unreadable action line"); unreadable++; continue; }
        takeAction(value, { characterId, chatId, choices, actions, problems, schedule });
    }
    const at = { characterId, chatId, choices, actions, problems, schedule };
    if (unreadable && choices.schedule) refuseSchedule(at); // A60-07
    else if (schedule.length) scheduleAction(schedule, at);
    const utterance = kept.join("\n").trim();
    // Saying nothing at all is not speaking: it is a silence without a stated reason (nothing is done either).
    if (!utterance) return { silent: { reason: null }, utterance: "", actions: {}, problems };
    return { silent: null, utterance, actions, problems };
}

/**
 * v0.8.22.82 (from parseDirectReply; R24): an answer that starts with a marker: silence with its reason, or "[[chat:<id>]] reason"
 * (v0.8.15.168: speak in another waiting chat instead; only one it was offered). The reason is the Character's as written, its
 * spaces collapsed, never cut by length (R04; 300 characters before). Null: no marker.
 */
function markedReply(trimmed: string, choices: DirectReplyChoices): DirectReply | null {
    if (trimmed.startsWith(SILENT_MARKER)) return { silent: { reason: ownReason(trimmed.slice(SILENT_MARKER.length)) }, utterance: "", actions: {}, problems: [] };
    if (!trimmed.startsWith(ELSEWHERE_MARKER)) return null;
    const close = trimmed.indexOf("]]");
    const id = close > 0 ? trimmed.slice(ELSEWHERE_MARKER.length, close).trim() : "";
    const reason = close > 0 ? ownReason(trimmed.slice(close + 2)) : null;
    const offered = choices.group?.otherChats.some((chat) => chat.id === id) ?? false;
    if (offered) return { silent: null, utterance: "", actions: {}, problems: [], elsewhere: { chatId: id, reason } };
    return { silent: { reason }, utterance: "", actions: {}, problems: [`chose a chat it was not offered: ${id || "(none)"}`] };
}

/** v0.8.22.82 (from parseDirectReply): the JSON object of an action line (null: not readable as one). */
function actionValue(written: string): Record<string, unknown> | null {
    try {
        const raw = JSON.parse(written.trim()) as unknown;
        return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    } catch { return null; }
}

/** `schedule`: what each action line asked of the calendar, taken together after the last line (T278, A592-03). */
type ActionAt = { characterId: string; chatId: string; choices: DirectReplyChoices; actions: DirectReplyActions; problems: string[]; schedule: unknown[] };

/** v0.8.22.82 (from parseDirectReply): what one action line asks (a calendar change, the hospital, a new chat), or why it cannot be done. */
function takeAction(value: Record<string, unknown>, at: ActionAt): void {
    if (value.scheduleOperations !== undefined) at.schedule.push(value.scheduleOperations);
    if (value.requestCyberization === true) {
        if (at.choices.cyberization?.chatId === at.chatId) at.actions.requestCyberization = true;
        else at.problems.push("the hospital request is not available");
    }
    if (value.createChat !== undefined) createChatAction(value.createChat, at);
    if (value.bringToFront !== undefined) bringAction(value.bringToFront, at);
    if (value.fallAsleep === true) { // T300
        if (mayFallAsleep(at.choices.sleep)) at.actions.fallAsleep = true;
        else at.problems.push("falling asleep is not offered");
    }
}

/** 0.9.42.1.2 (T132): a persona brought to the front in an action line: only one it was offered. */
function bringAction(written: unknown, { choices, actions, problems }: ActionAt): void {
    if (typeof written === "string" && choices.personas?.some((persona) => persona.id === written)) actions.bringToFront = written;
    else problems.push(`no such persona to bring to the front: ${typeof written === "string" ? written.slice(0, 64) : "(not an id)"}`);
}

/**
 * The change of the shared calendar asked in the action lines. T278 (A592-03 of the 0.9.59.2 audit): the operations of every
 * line are one change, checked together: all of them are asked for, or none (one line that cannot be used refuses them all;
 * before, each line replaced the plan of the line above it, and the earlier operations were dropped without a word).
 */
function scheduleAction(written: readonly unknown[], { chatId, choices, actions, problems }: ActionAt): void {
    if (!choices.schedule) { problems.push("no shared calendar to change"); return; }
    try {
        const each = written.map((value) => { if (!Array.isArray(value) || !value.length) throw new Error("scheduleOperations must be a list of operations"); return value as unknown[]; });
        actions.schedulePlan = { chatId, expectedRevision: choices.schedule.document.revision, operations: parseScheduleOperations(each.flat()) };
    } catch (error) { problems.push(`calendar change not usable: ${error instanceof Error ? error.message : String(error)}`); }
}

/**
 * The 0.9.60 audit's A60-07: an action line that cannot be read may have been a part of the calendar change, so with a shared calendar
 * offered no part of the change is asked for (all or none, as scheduleAction; before, the readable lines were kept and the change was
 * made in part without a word). The other actions of the readable lines (a new chat, the hospital, a persona to the front) are each
 * whole in their own line and stay as written.
 */
function refuseSchedule({ problems }: ActionAt): void {
    problems.push("calendar change not usable: an action line could not be read, so no part of the change is made");
}

/** A new chat asked in an action line. */
function createChatAction(written: unknown, { characterId, choices, actions, problems }: ActionAt): void {
    const request = written && typeof written === "object" && !Array.isArray(written) && choices.knownPeople.length
        ? parseCreateChat(written as Record<string, unknown>, characterId, choices.knownPeople, choices.selfIds) : null;
    if (request) actions.createChat = request;
    else problems.push("new chat not usable (no title or no known invitee)");
}

/**
 * Streaming shows the utterance as it is written; the control lines must never appear. Text is passed on only up to the
 * first "[[" (and a trailing "[" is held back until the next piece): silence starts with the marker and actions follow the
 * utterance, so what is held back is only what may be a control line. The committed utterance is the parsed one.
 */
export class DirectReplyStreamFilter {
    private text = "";
    private emitted = 0;
    private closed = false;
    feed(delta: string): string {
        this.text += delta;
        if (this.closed) return "";
        const marker = this.text.indexOf("[[", this.emitted > 0 ? this.emitted - 1 : 0);
        let end = marker >= 0 ? marker : this.text.length;
        if (marker >= 0) this.closed = true;
        else if (this.text.endsWith("[")) end -= 1;
        const out = this.text.slice(this.emitted, end);
        this.emitted = Math.max(this.emitted, end);
        return out;
    }
}

/** v0.8.15.168: one waiting chat as the speaking model sees it: its newest messages, each bounded, newest last. */
export function otherWaitingChat(chat: { id: string; title: string }, history: readonly { speakerName?: string; userId?: string | null; speakerId?: string; content: string }[], selfId: string): OtherWaitingChat {
    const recent = history.slice(-OTHER_CHAT_MAX_MESSAGES).map((message) => {
        const who = message.speakerId === selfId && !message.userId ? "you" : (message.speakerName || message.speakerId || "someone");
        const text = message.content.replace(/\s+/gu, " ").trim();
        return `${who}: ${text.length > OTHER_CHAT_MESSAGE_MAX_CHARS ? text.slice(0, OTHER_CHAT_MESSAGE_MAX_CHARS) + "…" : text}`;
    });
    return { id: chat.id, title: chat.title, recent: recent.length ? recent.join("\n") : "(no messages yet)" };
}
