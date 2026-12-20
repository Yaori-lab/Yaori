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
 * answer is not one of them: a mark it cannot read is serious; deliberate without anyone to consult (cognition.consultModels) is
 * serious. The marks are never shown (DirectReplyStreamFilter holds back everything from "[[").
 * When the Aux model is the main model the reply stays one call, as before (chat.ts tieredReply).
 * The perception of the chat (T47 perception.ts: the topic in front and the situation) and the weight it chose with that
 * perception before are given with the choices; what it chose is kept in memory by perception (not a record).
 */
import { SILENT_MARKER } from "./direct-reply.ts";
import { DELIBERATE_MARKER } from "./deliberation.ts";
import { ownReason } from "./own-reason.ts";
import { situationKey } from "./partner-standings.ts";
import { topicKey, type Perception } from "./perception.ts";
import { promptField } from "./prompt-trust.ts";

export const SERIOUS_MARKER = "[[serious]]";
export const REPLY_TIERS = ["silent", "chat", "serious", "deliberate"] as const;
export type ReplyTier = (typeof REPLY_TIERS)[number];

/** What the Aux model's answer chose: its weight, its private reason when it gave one, and what was not usable as written. */
export type TierChoice = { tier: ReplyTier; reason: string | null; problem: string | null };

/** What the choices say beside the four of them: the voices it may consult (none: no deliberate), the chat's language, its perception. */
export type TierOffer = { voices: readonly string[]; language: string; perception: Perception | null; previous: ReplyTier | null };

/** The section the Aux model reads with the reply's prompt (only for that call; the model that writes after it does not get it). */
export function tierChoiceSection(name: string, offer: TierOffer): string {
    const lines = [
        "# How you answer this (your choice)",
        `You are ${name}. Before anything is said, you choose how you answer the person in your 1:1 chat. There are these choices:`,
        "- Answer now as everyday talk: write your utterance as usual (with its action lines, if any). It fits greetings, back-channel replies, impressions, light jokes, reactions to everyday news, and short questions you can answer without looking into your memories.",
        `- Answer with care: output only one line: ${SERIOUS_MARKER}, optionally followed by a brief private reason. Then you write the answer again from the same memories, more carefully. It fits a consultation or a worry, an answer that has to be exact (dates and times, numbers, steps), a person who is emotional, a change of plans or promises, answering by remembering, the contents of attachments, and being asked for your opinion.`,
    ];
    if (offer.voices.length) {
        lines.push(`- Think it over first: output only one line: ${DELIBERATE_MARKER} followed by your private reason, briefly, in ${offer.language}. You talk it over in your own mind with other ways of thinking (${offer.voices.join(", ")}) and then write the answer. It fits heavy decisions about life, relationships, money or health, delicate matters that could hurt someone, questions on which people's answers divide, reasoning or planning in many steps, and what may not fit what you said before or your values.`);
    }
    lines.push(`- Say nothing now: output only one line: ${SILENT_MARKER} followed by your private reason. It fits when no answer is needed.`,
        "When you are unsure between two of them, the more careful one is also a choice.");
    const seen = perceptionLine(offer.perception, offer.previous);
    if (seen) lines.push(seen);
    return lines.join("\n");
}

/** Its perception of the chat now, and the weight it chose with that perception before (null: it named no perception yet). */
function perceptionLine(perception: Perception | null, previous: ReplyTier | null): string | null {
    if (!perception) return null;
    const situation = perception.situation ? [perception.situation.activity, perception.situation.role, perception.situation.partner].filter((part) => typeof part === "string" && part.trim() !== "").map((part) => promptField(part, 120)).join(" / ") : "";
    const seen = `How you see this conversation now: the topic "${promptField(perception.topic, 120)}"${situation ? ` (${situation})` : ""}.`;
    return previous ? `${seen} With this view, the last time you chose: ${TIER_NAMES[previous]}.` : seen;
}
const TIER_NAMES: Record<ReplyTier, string> = { silent: "to say nothing", chat: "everyday talk", serious: "to answer with care", deliberate: "to think it over first" };

/**
 * The weight the Aux model's answer chose. A mark it cannot read (another "[[...]]" first) is serious, and so is deliberate
 * when there is nobody to consult: the main model writes then. Text without a mark first is the reply itself (chat).
 */
export function tierOf(text: string, canDeliberate: boolean): TierChoice {
    const trimmed = text.trim();
    if (trimmed.startsWith(SILENT_MARKER)) return { tier: "silent", reason: ownReason(trimmed.slice(SILENT_MARKER.length)), problem: null };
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
    const at = lines.findIndex((line) => TIER_MARKS.some((mark) => line.trim().startsWith(mark)));
    return at > 0 ? lines.slice(at).join("\n").trim() : text;
}
const TIER_MARKS: readonly string[] = [SILENT_MARKER, SERIOUS_MARKER, DELIBERATE_MARKER];

/** The line the main model reads when it writes after the Aux model chose serious (the same mind: it knows what it chose and why). */
export function seriousNote(reason: string | null): string {
    return `# Your choice before this answer\nYou chose to answer this with care${reason ? ` (${promptField(reason, Number.POSITIVE_INFINITY)})` : ""}. Write your answer now in your own voice, as you always do.`;
}

/** The weight chosen last, by Character, chat and perception (in memory: what it chose, not a record). */
const chosen = new Map<string, ReplyTier>();
function perceptionKey(characterId: string, chatId: string, perception: Perception): string {
    const situation = perception.situation ? [perception.situation.activity, perception.situation.role, perception.situation.partner].map((part) => situationKey(part ?? "")) : [];
    return [characterId, chatId, topicKey(perception.topic), ...situation].join("\u0000");
}
/** It chose a weight with this perception (none: it named no perception, nothing is kept). */
export function noteTier(characterId: string, chatId: string, perception: Perception | null, tier: ReplyTier): void {
    if (perception) chosen.set(perceptionKey(characterId, chatId, perception), tier);
}
/** The weight it chose with this perception before (null: none, or no perception). */
export function previousTier(characterId: string, chatId: string, perception: Perception | null): ReplyTier | null {
    return perception ? chosen.get(perceptionKey(characterId, chatId, perception)) ?? null : null;
}
