/**
 * T131 (Q55-A, Q56-A): in a 1:1 chat the reply is chosen by the weight of the conversation. The
 * Character's Aux model reads the reply's own prompt (the same card, Acquired Identity, memories and its own past utterances as
 * every weight; the card's example dialogue too) with four choices and chooses one in that call (the 1:1 Speech Intent):
 * - silent: it says nothing now (SILENT_MARKER and its private reason, as before);
 * - chat: it writes the reply itself in that one call;
 * - serious: SERIOUS_MARKER first; its main model writes the reply with the same prompt;
 * - deliberate: DELIBERATE_MARKER and its reason; after the inner council its deliberation model writes the reply (models.json
 *   deliberationModel; absent: the main model).
 * The choices are given as facts, each with the scenes it fits (R09: nothing tells it which to take). What the system does when an
 * answer is not one of them: a mark it cannot read is serious; deliberate when it was not offered (nobody to consult and
 * no voices of its own made: deliberation.ts deliberationVoices) is serious; the main model writes then without being told of a choice it did not make (R08: tierNote). The marks are never shown (DirectReplyStreamFilter holds back everything from "[[").
 * When the Aux model is the main model the reply stays one call, as before (chat.ts tieredReply).
 * v0.9.10 (T131): a group chat has the same weights. A Character whose cognition.groupDirectReply is on answers the group
 * as the 1:1 chat (the same section, said of the group; "[[chat:<id>]]", another waiting chat, is read as its choice not to
 * speak here). Through Speech Intent, its JSON carries "tier" (intentTierLine, intentTierOf): chat, its Aux model writes the
 * utterance; serious, its main model; deliberate, the inner council and its deliberation model. The scenes each weight fits are
 * written once (TIER_SCENES) for both.
 * The perception of the chat (T47 perception.ts: the topic in front and the situation) and the weight it chose with that
 * perception before are given with the choices; what it chose is kept in memory by perception (not a record). 0.9.52: Speech
 * Intent too reads them, for each chat it may choose (intentSeenSection), and what it chose is kept for the chat it speaks in.
 */
import { ELSEWHERE_MARKER, SILENT_MARKER } from "./direct-reply.ts";
import { DELIBERATE_MARKER, deliberationWith } from "./deliberation.ts"; // T49: deliberationWith
import { ownReason } from "./own-reason.ts";
import { situationKey } from "./partner-standings.ts";
import { perceptionOf, topicKey, type Perception } from "./perception.ts"; // 0.9.52: perceptionOf
import { promptField, promptJson } from "./prompt-trust.ts";

export const SERIOUS_MARKER = "[[serious]]";
export const REPLY_TIERS = ["silent", "chat", "serious", "deliberate"] as const;
export type ReplyTier = (typeof REPLY_TIERS)[number];

/** What the Aux model's answer chose: its weight, its private reason when it gave one, and what was not usable as written. */
export type TierChoice = { tier: ReplyTier; reason: string | null; problem: string | null };

/**
 * What the choices say beside the four of them: the voices it may consult (null: no deliberate; T49: none, alone, as
 * deliberation.ts deliberationVoices gives them), the chat's language, its perception; v0.9.10: the group chat it answers (null: its 1:1 chat).
 */
export type TierOffer = { voices: readonly string[] | null; language: string; perception: Perception | null; previous: ReplyTier | null; group: string | null };

/** The scenes each weight fits, as facts (R09); the 1:1 and group sections and Speech Intent's JSON say the same (R13). */
const TIER_SCENES = {
    chat: "It fits greetings, back-channel replies, impressions, light jokes, reactions to everyday news, and short questions you can answer without looking into your memories.",
    serious: "It fits a consultation or a worry, an answer that has to be exact (dates and times, numbers, steps), a person who is emotional, a change of plans or promises, answering by remembering, the contents of attachments, and being asked for your opinion.",
    deliberate: "It fits heavy decisions about life, relationships, money or health, delicate matters that could hurt someone, questions on which people's answers divide, reasoning or planning in many steps, and what may not fit what you said before or your values.",
    silent: "It fits when no answer is needed.",
    unsure: "When you are unsure between two of them, the more careful one is also a choice.",
} as const;
/** 0.9.10.3: what each choice is, as the section and a decision model read it (R13). */
const TIER_HEADS = { chat: "Answer now as everyday talk", serious: "Answer with care", deliberate: "Think it over first", silent: "Say nothing now" } as const;

/**
 * T131 (0.9.10.3): the choices as a decision model reads them (tier-judge.ts), each with the scenes it fits, as the section says them
 * (R13: TIER_SCENES); deliberate only when it is offered.
 */
export function tierCriteria(canDeliberate: boolean): Record<string, string> {
    return {
        chat: `${TIER_HEADS.chat}. ${TIER_SCENES.chat}`,
        serious: `${TIER_HEADS.serious}. ${TIER_SCENES.serious}`,
        ...(canDeliberate ? { deliberate: `${TIER_HEADS.deliberate}, in the character's own mind. ${TIER_SCENES.deliberate}` } : {}),
        silent: `${TIER_HEADS.silent}. ${TIER_SCENES.silent}`,
    };
}

/** The section the Aux model reads with the reply's prompt (only for that call; the model that writes after it does not get it). */
export function tierChoiceSection(name: string, offer: TierOffer): string {
    const lines = [
        "# How you answer this (your choice)",
        `You are ${name}. Before anything is said, you choose how you answer ${offer.group === null ? "the person in your 1:1 chat" : `in the group chat ${promptJson(offer.group)}`}. There are these choices:`,
        `- ${TIER_HEADS.chat}: write your utterance as usual (with its action lines, if any). ${TIER_SCENES.chat}`,
        `- ${TIER_HEADS.serious}: output only one line: ${SERIOUS_MARKER}, optionally followed by a brief private reason. Then you write the answer again from the same memories, more carefully. ${TIER_SCENES.serious}`,
    ];
    if (offer.voices) {
        lines.push(`- ${TIER_HEADS.deliberate}: output only one line: ${DELIBERATE_MARKER} followed by your private reason, briefly, in ${offer.language}. You talk it over in your own mind ${deliberationWith(offer.voices)} and then write the answer. ${TIER_SCENES.deliberate}`);
    }
    lines.push(`- ${TIER_HEADS.silent}: output only one line: ${SILENT_MARKER} followed by your private reason. ${TIER_SCENES.silent}`, TIER_SCENES.unsure);
    const seen = perceptionLine(offer.perception, offer.previous);
    if (seen) lines.push(seen);
    return lines.join("\n");
}

/** Its perception of the chat now, and the weight it chose with that perception before (null: it named no perception yet). */
function perceptionLine(perception: Perception | null, previous: ReplyTier | null): string | null {
    if (!perception) return null;
    return `How you see this conversation now: ${seenText(perception)}.${lastChosen(previous)}`;
}
/** A perception as the choices say it: its topic, and its situation when it named one. */
function seenText(perception: Perception): string {
    const situation = perception.situation ? [perception.situation.activity, perception.situation.role, perception.situation.partner].filter((part) => typeof part === "string" && part.trim() !== "").map((part) => promptField(part, 120)).join(" / ") : "";
    return `the topic "${promptField(perception.topic, 120)}"${situation ? ` (${situation})` : ""}`;
}
const lastChosen = (previous: ReplyTier | null): string => previous ? ` With this view, the last time you chose: ${TIER_NAMES[previous]}.` : "";

/**
 * T131 (0.9.52): what Speech Intent reads after its choices of weight: each of the chats it may choose in which it named its perception
 * (T47), that perception and the weight it chose with it before, said as the 1:1 choices say them (null: none of them has one).
 */
export function intentSeenSection(characterId: string, chatIds: readonly string[]): string | null {
    const lines = chatIds.flatMap((chatId) => {
        const perception = perceptionOf(characterId, chatId);
        return perception ? [`- chat ${promptJson(chatId)}: ${seenText(perception)}.${lastChosen(previousTier(characterId, chatId, perception))}`] : [];
    });
    return lines.length ? ["How you see these chats now:", ...lines].join("\n") : null;
}
const TIER_NAMES: Record<ReplyTier, string> = { silent: "to say nothing", chat: "everyday talk", serious: "to answer with care", deliberate: "to think it over first" };

/**
 * The weight the Aux model's answer chose. A mark it cannot read (another "[[...]]" first) is serious, and so is deliberate
 * when there is nobody to consult: the main model writes then. Text without a mark first is the reply itself (chat).
 * v0.9.10: "[[chat:<id>]]" (a group reply's other waiting chat) says nothing here: silent, its answer read as the reply's
 * (direct-reply.ts parseDirectReply: that chat, or a silence when it was not offered).
 */
export function tierOf(text: string, canDeliberate: boolean): TierChoice {
    const trimmed = text.trim();
    if (trimmed.startsWith(SILENT_MARKER)) return { tier: "silent", reason: ownReason(trimmed.slice(SILENT_MARKER.length)), problem: null };
    if (trimmed.startsWith(ELSEWHERE_MARKER)) return { tier: "silent", reason: null, problem: null };
    if (trimmed.startsWith(SERIOUS_MARKER)) return { tier: "serious", reason: ownReason(firstLine(trimmed.slice(SERIOUS_MARKER.length))), problem: null };
    if (trimmed.startsWith(DELIBERATE_MARKER)) {
        const reason = ownReason(trimmed.slice(DELIBERATE_MARKER.length));
        return canDeliberate ? { tier: "deliberate", reason, problem: null } : { tier: "serious", reason, problem: "chose to think it over with nobody to consult" };
    }
    if (trimmed.startsWith("[[")) return { tier: "serious", reason: null, problem: `unreadable mark: ${Array.from(firstLine(trimmed)).slice(0, 40).join("")}` };
    return { tier: "chat", reason: null, problem: null };
}
const firstLine = (text: string): string => text.split("\n", 1)[0] ?? "";

/**
 * T209 (A92-03: an Aux answer with a short line before its mark was taken for the reply, and the mark and its private reason were
 * posted and kept in the chat's record): the answer from its first line that starts with a mark of weight, the lines before it
 * dropped (they are not the reply). An answer with no such line is as it was.
 */
export function fromTierMark(text: string): string {
    const lines = text.split("\n");
    // v0.9.10: the marks are read here, not at the module's start (speech-intent.ts, direct-reply.ts and this module import one another)
    const marks = [SILENT_MARKER, SERIOUS_MARKER, DELIBERATE_MARKER, ELSEWHERE_MARKER];
    const at = lines.findIndex((line) => marks.some((mark) => line.trim().startsWith(mark)));
    return at > 0 ? lines.slice(at).join("\n").trim() : text;
}

/**
 * R08 (one mind: the model that writes knows every weight chosen before its call, and nothing that was not chosen): the one place
 * that says what it is told, for a weight Speech Intent chose (chat: the Aux model writes in a call of its own; serious) and for
 * the serious the Aux model chose in the reply's call. Null: a weight it did not choose (an Aux model that did not answer, a mark
 * it cannot read, deliberate when it was not offered: problem), silent (nobody writes), and deliberate, whose writer reads the
 * same line (chosenLine) at the head of the inner council's section (deliberation.ts judgeSection).
 */
export function tierNote(choice: TierChoice): string | null {
    if (choice.problem !== null || (choice.tier !== "chat" && choice.tier !== "serious")) return null;
    return `# Your choice before this answer\n${chosenLine(choice.tier, choice.reason)}. Write your answer now in your own voice, as you always do.`;
}

/** The weight it chose, as the model that writes reads it (R08), with its private reason when it gave one. */
export function chosenLine(tier: IntentTier, reason: string | null): string {
    return `${CHOSEN_LINES[tier]}${reason ? ` (${promptField(reason, Number.POSITIVE_INFINITY)})` : ""}`;
}
const CHOSEN_LINES: Record<IntentTier, string> = {
    chat: "You chose to answer this at once, as everyday talk",
    serious: "You chose to answer this with care",
    deliberate: "You chose to talk this reply over in your own mind",
};

/** v0.9.10: the weights of an utterance Speech Intent decided (silence is its "action"). */
export type IntentTier = Exclude<ReplyTier, "silent">;
const INTENT_TIERS: readonly IntentTier[] = ["chat", "serious", "deliberate"];

/**
 * v0.9.10: the weight in Speech Intent's JSON, offered with the same scenes (R09); deliberate only with someone to consult, its
 * reason in the chat's language (it is shown with the inner talk).
 */
// T49: `voices` as deliberationVoices gives them (null: no deliberate; none: alone).
export function intentTierLine(voices: readonly string[] | null): string {
    return ["", 'When you decide to speak, you also choose how you will say it, with "tier" (your choice):',
        `- "chat": you say it at once, as everyday talk. ${TIER_SCENES.chat}`,
        `- "serious": you say it with care. ${TIER_SCENES.serious}`,
        ...(voices ? [`- "deliberate": you talk it over in your own mind ${deliberationWith(voices)} before you speak; add "deliberateReason":"why, briefly, in the language of the chat you choose". ${TIER_SCENES.deliberate}`] : []),
        TIER_SCENES.unsure].join("\n");
}

/**
 * v0.9.10: the weight Speech Intent's decision chose, and its reason to deliberate. No "tier", or one it cannot read, is no weight
 * (its main model writes as the speaking call always does, told of no choice: R08), the problem told; whether anyone is there to
 * consult is seen where it deliberates (chat.ts).
 */
export function intentTierOf(data: Record<string, unknown>): { tier?: IntentTier; deliberate?: { reason: string | null }; tierProblem?: string } {
    const tier = INTENT_TIERS.find((name) => name === data.tier);
    if (!tier) return { tierProblem: data.tier === undefined ? "no tier" : `unreadable tier: ${promptField(String(data.tier), 40)}` };
    return tier === "deliberate" ? { tier, deliberate: { reason: ownReason(data.deliberateReason) } } : { tier };
}

/** The weight chosen last, by Character, chat and perception (in memory: what it chose, not a record). */
const chosen = new Map<string, ReplyTier>();
function perceptionKey(characterId: string, chatId: string, perception: Perception): string {
    const situation = perception.situation ? [perception.situation.activity, perception.situation.role, perception.situation.partner].map((part) => situationKey(part ?? "")) : [];
    return [characterId, chatId, topicKey(perception.topic), ...situation].join("\u0000");
}
/**
 * 0.9.12.8 (T224, the audit's A1071-02): every model that may write a reply, in one place: the AI model, the Aux model that may
 * write (the one that chooses the weight; else, when Speech Intent chose everyday talk, the one that writes it: `chatAux`, asked
 * only then) and the deliberation writer.
 */
export function replyWriters<M>(input: { main: M; tierAux: M | null; intentTier: IntentTier | undefined; chatAux: () => M | null; deliberationWriter: M }): M[] {
    const aux = input.tierAux ?? (input.intentTier === "chat" ? input.chatAux() : null);
    return [input.main, ...(aux ? [aux] : []), input.deliberationWriter];
}

/** It chose a weight with this perception (none: it named no perception, nothing is kept). */
export function noteTier(characterId: string, chatId: string, perception: Perception | null, tier: ReplyTier): void {
    if (perception) chosen.set(perceptionKey(characterId, chatId, perception), tier);
}
/** The weight it chose with this perception before (null: none, or no perception). */
export function previousTier(characterId: string, chatId: string, perception: Perception | null): ReplyTier | null {
    return perception ? chosen.get(perceptionKey(characterId, chatId, perception)) ?? null : null;
}
