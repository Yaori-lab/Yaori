import { randomUUID } from "node:crypto";
import { ownReason } from "./own-reason.ts"; // v0.8.22.82 (R13): a reason and a decision as written, never cut (v0.8.22.83: and shown whole)
import { consultEntry, consultParts, type ConsultEntry, type ThinkingPattern } from "./cognition.ts"; // v0.8.19.132
import { getModelConfig, makesOwnVoices, ownVoiceOf } from "./config.ts";
import { llmLanguageContextForChat } from "./llm-language.ts"; // v0.8.19.135
import { speechLanguageName } from "./speech-language.ts"; // v0.8.19.135
import { promptField } from "./prompt-trust.ts";
import { chosenLine } from "./reply-tier.ts"; // R08: what it chose, said as every weight is (one place)
import { appendChatRecord, formatPromptTimestampLocal, isChatFileRecord, linesAfter, listStoredChatIds, loadChatRecords, type ChatFileRecord } from "./storage.ts";
import { storedOneOf, storedOrNull, storedPartProblem, storedTime, type StoredPart } from "./stored-file.ts";

/**
 * v0.8.19.115 (a deliberative path in which the Character talks a reply over in its own
 * mind with several AI models before it decides what to say):
 * - its card names the AI models it consults (cognition.consultModels; several; empty: it never deliberates, T49: unless it makes voices of its own, deliberationVoices);
 * - whether to deliberate is the Character's own judgment, asked within a call that is made anyway: the call that chooses the
 *   weight (T131: the Aux model's, of a 1:1 reply and of a group reply without Speech Intent; Speech Intent's decision), the
 *   speaking model's call of such a reply when the Aux model is the AI model, and the comparison window's speaking call. Not deliberating changes nothing (the same calls as before). It starts its answer with
 *   DELIBERATE_MARKER and a short private reason (Speech Intent: v0.9.10, "tier": "deliberate" with "deliberateReason");
 * - the consulted models write, each as a voice of the Character's own mind, what should be said and why (in parallel); then
 *   each answers the others (agrees, objects, revises) once; the speaking model reads it and either writes the reply or
 *   starts its answer with AGAIN_MARKER to have one more round of answers, at most MAX_ROUNDS rounds of them;
 * - only the reply is said and streamed; its last line DECIDED_MARKER (never shown) says in a line what it decided;
 * - the inner talk is the Character's own: never in the chat's shared message (no other Character reads it); a record of the
 *   Character's chat file tied to the reply's message id (DELIBERATION_RECORD), shown under the reply in Akane Chat only when
 *   Heaven's Door's setting says so (off by default); and what it weighed and decided reaches its memory through the acted
 *   record of the reply (speech-intent-account.ts "deliberated").
 * - a consulted model that fails is left out (the others go on); all of them failing, the reply is written without them and
 *   the Character is told that its inner voices could not be reached.
 * v0.8.19.132 (answer 1: the consultation only reinforced the Character's own view): each consulted AI
 * model comes with a way of thinking (cognition.ts THINKING_PATTERNS). "flat" adds nothing (as before); any other asks the voice,
 * strongly (1A), to think only in that way and not to side with what the Character leans toward (PATTERNS, patternLines). The
 * voices are counted by their place in the list, so one AI model may be two voices with two patterns (7A). The speaking model
 * reads each voice with its way of thinking, and the fold in Akane Chat shows it (6A).
 * v0.8.19.135 (the inner talk was English in a Japanese chat): the voices, the speaking model's decision and its reason
 * are asked for in the chat's language (innerTalkLanguage; Deliberation.language from newDeliberationIn). The reply model's own
 * reasoning is translated by the Aux model (inner-talk-translation.ts).
 */
export const DELIBERATE_MARKER = "[[deliberate]]";
export const AGAIN_MARKER = "[[deliberate-again]]";
export const DECIDED_MARKER = "[[decided]]";
export const DELIBERATION_RECORD = "deliberation";
/**
 * v0.9.2 (T49: the Character makes the partners of its inner meeting itself): after its reply, a line
 * NEW_VOICE_MARKER "<AI model id> | <its way of thinking in the Character's own words>" makes a voice of its own mind for its later
 * inner meetings (never shown; chat.ts adds it to its own card: config.ts changeOwnConsultVoices). One line per voice.
 */
export const NEW_VOICE_MARKER = "[[new-voice]]";
/**
 * v0.9.8 (T49: whether to keep a voice it made, the Character decides, seeing how it was used): after its reply, a line
 * DROP_VOICE_MARKER "<number>" takes the voice of that number among those it made itself (ownVoiceLines) away from its card (never
 * shown; chat.ts: config.ts changeOwnConsultVoices). One line per voice.
 */
export const DROP_VOICE_MARKER = "[[drop-voice]]";
/** one round of answers by default, the speaking model may ask for more, three at most. */
export const MAX_ROUNDS = 3;
/** v0.8.19.122: the reasoning a model's API gave back, kept with the reply up to this many characters. */
export const MAX_REASONING = 20_000;

/** v0.8.19.132: one consulted voice: its AI model and its way of thinking. */
// v0.8.19.133: a "custom" one's prompt.
// v0.9.2 (T49): `by: "character"`, a voice the Character made itself (the card's entry as it is).
export type ConsultVoice = { model: string; pattern: ThinkingPattern; prompt?: string; by?: "character" };
// v0.8.19.132: slot (the voice's place in consults) and pattern.
// v0.9.8 (T49): `way`, the way of thinking of a voice the Character made itself (absent for every other voice): which of the voices it
// made spoke, in the records of later meetings (ownVoiceUsage), as one AI model may be several voices.
export type DeliberationVoice = { round: number; stage: "proposal" | "answer"; slot: number; modelId: string; pattern?: ThinkingPattern; label: string; text: string | null; error?: string; way?: string };
// v0.8.19.135: language, the English name of the language the inner talk is written in (absent: none asked).
export type Deliberation = { reason: string | null; consultModels: string[]; consults: ConsultVoice[]; voices: DeliberationVoice[]; rounds: number; focus: string[]; decided: string | null; allFailed: boolean; language?: string };

/**
 * v0.8.19.135: the language the inner talk is written in: the chat's conversation language (explicit, or the one Akane
 * Chat detected) without a dialect or a speech style (its private-use part: "ja-x-kyoto" is Japanese), by its English name.
 */
export function innerTalkLanguage(chatId: string): string {
    const tag = llmLanguageContextForChat(chatId).conversationLanguage.split("-x-")[0]!;
    try { return speechLanguageName(tag); } catch { return "the language of this chat"; }
}
/** v0.8.19.135: what a voice and the decision are asked: the chat's language (none when no language was set). */
function languageLine(deliberation: Deliberation): string | null {
    return deliberation.language ? `Write it in ${deliberation.language}, the language of this chat (words of the conversation you quote stay as they were said).` : null;
}
function decidedLanguageLine(deliberation: Deliberation): string | null {
    return deliberation.language ? `Write the line after ${DECIDED_MARKER} in ${deliberation.language}, the language of this chat.` : null;
}

/**
 * v0.8.19.132 (patterns; 2A Likes the Character's likes, Taste interest and beauty; 3A Male / Female a standpoint, not a type of
 * character; 4A Kingly way the upright way by virtue; 5B Hegemon's way with no limit written (the AI model's own judgment); 8A Contrarian added): what each
 * way of thinking asks of a voice. "{who}" is the Character's name.
 */
const PATTERNS: Record<Exclude<ThinkingPattern, "flat">, { name: string; way: string }> = {
    // v0.8.19.189 (between flat and logic): humour, the aim being a laugh
    humor: { name: "humor", way: "Aim at a remark that makes the people in the conversation laugh. Laughter is what is right here: a remark that gets no laugh is the wrong one. Look for the funny side, the wordplay, the unexpected turn or the gag that fits {who}, and judge every idea by whether it would make them laugh." },
    logic: { name: "logic", way: "Follow the line from premises to conclusion. Point out contradictions, leaps and assumptions without grounds, and say what follows and what does not." },
    rational: { name: "rationality", way: "Ask what the aim is and which way reaches it best. Weigh gains against losses, effort, cost and effect, and choose the most effective path." },
    conservative: { name: "conservatism", way: "Keep what works and what already exists, and prefer proven ways. Think of what could be lost, the risks and the worst case." },
    innovative: { name: "innovation", way: "Question the assumptions and look for new ways, change and possibilities. Count the cost of leaving things as they are." },
    objective: { name: "objectivity", way: "Look as a third person, apart from the feelings of those involved. Separate facts from guesses, and look from the other side too." },
    intuitive: { name: "intuition", way: "Rather than reasoning, say the first impression: what feels wrong, what feels right, whether it sits well. Be brief." },
    preference: { name: "{who}'s own likes and dislikes", way: "Say honestly what {who} likes and dislikes here, as a matter of {who}'s own taste." },
    taste: { name: "taste", way: "Judge by whether it is interesting, beautiful or stylish: playfulness and a sense of beauty." },
    paternal: { name: "the paternal way", way: "Set standards and boundaries, and encourage independence. Say what is good for the person even when it is hard to hear." },
    male: { name: "a man's standpoint", way: "How would a man take this and feel about it, from a man's position and experience? Speak from that standpoint, not from stereotypes of character." },
    maternal: { name: "the maternal way", way: "Accept first, empathize and protect. Put the person's feelings and sense of safety first." },
    female: { name: "a woman's standpoint", way: "How would a woman take this and feel about it, from a woman's position and experience? Speak from that standpoint, not from stereotypes of character." },
    kingly: { name: "the kingly way (王道)", way: "Take the upright, orthodox path: fair and open means, by virtue and goodwill, that nobody need be ashamed of whoever sees it; what is right and holds up." },
    hegemonic: { name: "the hegemon's way (覇道)", way: "Go for the result: strategy, bargaining, leverage and power. Think of how to win rather than of how it looks." },
    contrarian: { name: "the contrarian (devil's advocate)", way: "Argue against what {who} leans toward and against the obvious answer. Find the strongest objection and the overlooked alternative, even one you would not hold yourself." },
    // v0.8.19.133: the angel and the devil on {who}'s shoulders; no limit written for the devil (as 5B for the hegemon)
    angel: { name: "the angel", way: "Speak as the angel on {who}'s shoulder: conscience, kindness and goodwill. Say what would be good, honest and kind to do, the choice {who} could be proud of." },
    devil: { name: "the devil", way: "Speak as the devil on {who}'s shoulder: temptation and self-interest. Say what {who} secretly wants: the selfish, easy or tempting way, and why it tempts." },
    // v0.8.19.133: otaku and fujoshi; custom: the way is the prompt written for it (customLines)
    otaku: { name: "the otaku", way: "See it as a devoted enthusiast: deep knowledge of the details, the lore and the genre, references to and comparisons with the works {who} loves, and a fan's passion." },
    fujoshi: { name: "the fujoshi (腐女子)", way: "See it with a fujoshi's eye: read the relationships between the people involved, their chemistry, tension and bonds, and enjoy imagining how they could develop." },
    custom: { name: "a way of thinking in its own words", way: "" },
};
const withName = (text: string, who: string): string => text.split("{who}").join(who);
/** v0.8.19.132: the name of a way of thinking in the prompts (null: flat). */
export function patternName(pattern: ThinkingPattern | undefined, who: string): string | null {
    return pattern && pattern !== "flat" ? withName(PATTERNS[pattern].name, who) : null;
}
/** v0.8.19.132 (1A: strongly): the lines that ask a voice to think only in its way (none for flat). */
export function patternLines(pattern: ThinkingPattern, who: string): string[] {
    if (pattern === "flat") return [];
    return [`Your way of thinking: ${patternName(pattern, who)}. ${withName(PATTERNS[pattern].way, who)}`, ...commonLines(who)];
}
/** v0.8.19.133: what every way of thinking but flat is asked (1A: strongly). */
function commonLines(who: string): string[] {
    return [`Think only in this way. Do not try to be balanced or fair to every side: the other voices take the other views, and ${who} weighs them all. Do not side with what ${who} already leans toward just because ${who} leans that way.`,
        "When you answer the other voices, keep to your way of thinking; change your view only for a reason that holds in it."];
}
/** v0.8.19.133: a way of thinking written as a prompt, asked as strongly as the others. */
export function customLines(prompt: string, who: string): string[] {
    return [`Your way of thinking, as written for you: ${prompt}`, ...commonLines(who)];
}

/** v0.8.19.132: the consulted voices of a card (an AI model and a way of thinking each), those whose model is in its models.json (unknown ones are left out). */
export function consultVoices(cognition: { consultModels?: readonly unknown[] } | undefined): ConsultVoice[] {
    return cardEntries(cognition).map(consultParts).filter((voice) => Boolean(getModelConfig(voice.model)));
}
/** T49: whether the Character makes and drops voices of its own (R13: one rule, in config.ts beside the card's writer that reads it). */
export { makesOwnVoices };
/**
 * T49 (R13: the one answer to whether, and with whom, a reply may be thought over, for every place that offers it): the voices it
 * consults; none, but it makes voices of its own (makesOwnVoices), an empty list: it thinks it over alone and may then make its first
 * one (newVoiceLines); else null, no inner meeting is offered (as before).
 */
export function deliberationVoices(cognition: { consultModels?: readonly unknown[]; makeOwnVoices?: boolean } | undefined): ConsultVoice[] | null {
    const voices = consultVoices(cognition);
    return voices.length || makesOwnVoices(cognition) ? voices : null;
}
/** T49: how the prompts say whom it thinks a reply over with: the voices' titles (consultTitle), or none: alone, with no voice yet. */
export function deliberationWith(titles: readonly string[]): string {
    return titles.length ? `with other ways of thinking (${titles.join(", ")})` : "alone, as you have no other voices of your own mind yet";
}
/**
 * v0.9.8.3 (T49, R13: the one reading of a card's voices, for consultVoices and ownVoiceEntries): its entries as stored (consultEntry),
 * in the card's order. No list is no voice (the card as validateCharacter made it: an empty list is stored as absent, cognition.ts).
 */
function cardEntries(cognition: { consultModels?: readonly unknown[] } | undefined): ConsultEntry[] {
    return (cognition?.consultModels ?? []).map(consultEntry).filter((entry): entry is ConsultEntry => entry !== null);
}
export function modelLabel(id: string): string { return getModelConfig(id)?.label ?? id; }
/** v0.8.19.132: a voice as the prompts and the memory name it: the AI model, and its way of thinking unless flat. */
export function consultTitle(voice: ConsultVoice, who: string): string {
    const pattern = patternName(voice.pattern, who);
    return pattern ? `${modelLabel(voice.model)} (${pattern})` : modelLabel(voice.model);
}

/** The lines offered to the speaking model (none when it is not offered: deliberationVoices null). */
// v0.8.19.132: the voices with their ways of thinking.
// v0.8.19.135: `language`, the chat's language its reason is written in.
// T49: `consults` as deliberationVoices gives them (null: not offered; none: alone).
export function deliberationOfferLines(consults: readonly ConsultVoice[] | null, who: string, language: string): string[] {
    if (!consults) return [];
    return ["",
        "# Talking it over in your own mind (your choice)",
        `Before you answer you may talk it over in your own mind ${deliberationWith(consults.map((voice) => consultTitle(voice, who)))} and then decide what to say.`
        + " Do so only when you yourself judge that this reply deserves it (something difficult, delicate or important); most replies do not.",
        `To do so, output only one line: ${DELIBERATE_MARKER} followed by your private reason, briefly, in your own words, in ${language}. Nobody sees it; you will answer after you have talked it over.`];
}
// v0.9.10 (T131): Speech Intent offers deliberate as one of its weights (reply-tier.ts intentTierLine, intentTierOf).
/** The speaking model's answer starting with DELIBERATE_MARKER: { reason } (null: it answered). */
export function deliberateAsked(text: string): { reason: string | null } | null {
    const trimmed = text.trim();
    return trimmed.startsWith(DELIBERATE_MARKER) ? { reason: ownReason(trimmed.slice(DELIBERATE_MARKER.length)) } : null;
}
/** The judge's answer starting with AGAIN_MARKER: what to talk over once more (null: it is the reply). */
export function againAsked(text: string): { focus: string } | null {
    const trimmed = text.trim();
    return trimmed.startsWith(AGAIN_MARKER) ? { focus: trimmed.slice(AGAIN_MARKER.length).trim() /* v0.8.22.85 (T68): whole (until then 2,000) */ } : null;
}
/** The reply without its DECIDED_MARKER line (and without any other deliberation marker), and what it decided. */
// v0.9.2 (T49): and the NEW_VOICE_MARKER lines (newVoices: what follows each marker), never part of the reply.
// v0.9.8 (T49): and the DROP_VOICE_MARKER lines (dropVoices), the same way.
export function splitDecided(text: string): { reply: string; decided: string | null; newVoices: string[]; dropVoices: string[] } {
    const kept: string[] = [];
    const marked: Record<string, string[]> = { [NEW_VOICE_MARKER]: [], [DROP_VOICE_MARKER]: [] };
    let decided: string | null = null;
    for (const line of text.split("\n")) {
        const at = line.indexOf(DECIDED_MARKER);
        if (at >= 0 && !line.slice(0, at).trim()) { decided = ownReason(line.slice(at + DECIDED_MARKER.length)) ?? decided; continue; }
        const marker = Object.keys(marked).find((one) => line.trim().startsWith(one));
        if (marker) { marked[marker]!.push(line.trim().slice(marker.length).trim()); continue; }
        kept.push(line.split(DELIBERATE_MARKER).join("").split(AGAIN_MARKER).join(""));
    }
    return { reply: kept.join("\n").trim(), decided, newVoices: marked[NEW_VOICE_MARKER]!, dropVoices: marked[DROP_VOICE_MARKER]! };
}

/** v0.9.2 (T49): an AI model the Character can use now, as it is offered for a voice of its own (usable-character-models.ts). */
export type VoiceModel = { id: string; label: string };
/**
 * v0.9.2 (T49, R09: the facts and the choice, no order): what the speaking model is told after its inner meeting: it may make a new
 * voice of its own mind, and with which AI models (none usable: nothing is said).
 */
export function newVoiceLines(models: readonly VoiceModel[]): string[] {
    if (!models.length) return [];
    return [`You can also make a new voice of your own mind for your later inner meetings: an AI model and a way of thinking you write in your own words. It joins your voices from the next time (the person can see it in Heaven's Door); whether to make one is yours.`,
        `To make one, add after the reply one line per voice: ${NEW_VOICE_MARKER} <AI model id> | <its way of thinking, in your own words>. It is never shown.`,
        `AI models you can use for it: ${models.map((model) => `${model.id} (${model.label})`).join(", ")}.`];
}
/**
 * v0.9.2 (T49): one NEW_VOICE_MARKER line as the voice it makes ({ model, pattern: "custom", prompt, by: "character" }), or why it
 * cannot be made (an AI model it cannot use now, or no way of thinking written). `title` names it in its memory.
 */
export function newVoiceEntry(text: string, models: readonly VoiceModel[]): { entry: ConsultEntry | null; title: string; way: string; error: string | null } {
    const bar = text.indexOf("|");
    const id = (bar >= 0 ? text.slice(0, bar) : text).trim();
    const way = bar >= 0 ? text.slice(bar + 1).trim() : "";
    const model = models.find((item) => item.id === id);
    const error = !model ? `${id || "no AI model"} is not an AI model it can use now` : !way ? "no way of thinking was written" : null;
    const entry: ConsultEntry | null = error ? null : { model: id, pattern: "custom", prompt: way, by: "character" };
    return { entry, title: model ? model.label : id, way, error };
}

/** v0.9.8 (T49): how a voice it made was used: the inner meetings it was called to, those it answered in, those it could not be reached in, the last one. */
export type VoiceUsage = { meetings: number; answered: number; unreached: number; last: string | null };
/**
 * v0.9.8 (T49): a voice the Character made itself, as its card keeps it ({ model, pattern: "custom", prompt, by: "character" }), with
 * its AI model's name, whether it can use that AI model now (the same list it makes voices with: VoiceModel), and how it was used in
 * the inner meetings recorded before this one (ownVoiceUsage).
 */
export type OwnVoice = { model: string; way: string; label: string; usable: boolean; earlier: VoiceUsage };
/**
 * v0.9.8 (T49): what it is told of the voices it made after its meeting: the voices, the time this meeting began (its usage counts this
 * one too) and (R15) the most characters of each way of thinking given (the section fitted to its input budget: chat.ts judgeText).
 */
export type OwnVoices = { voices: readonly OwnVoice[]; meetingAt: string; wayChars: number };
export const NO_OWN_VOICES: OwnVoices = { voices: [], meetingAt: "", wayChars: Number.POSITIVE_INFINITY };
/** v0.9.8 (T49): the voices of a card the Character made itself ({ model, way }), in the card's order (R13: config.ts ownVoiceOf). */
export function ownVoiceEntries(cognition: { consultModels?: readonly unknown[] } | undefined): Array<{ model: string; way: string }> {
    return cardEntries(cognition).flatMap((entry) => { const made = ownVoiceOf(entry); return made ? [made] : []; });
}
/** v0.9.8 (T49): the way of thinking a voice keeps in the record of its meeting: of one the Character made itself only (config.ts ownVoiceOf). */
export function ownWayOf(voice: ConsultVoice | undefined): { way?: string } {
    const made = ownVoiceOf(voice);
    return made ? { way: made.way } : {};
}
type HeardVoice = Pick<DeliberationVoice, "stage" | "modelId" | "text" | "way">;
/**
 * v0.9.8 (T49): how one voice it made was used in these meetings (each: its time and its voices as recorded), added to `before` (the
 * usage counted so far: none, or that of the meetings before this one, to which this one is added: ownVoiceLine).
 */
export function voiceUsageIn(meetings: ReadonlyArray<{ at: string; voices: readonly HeardVoice[] }>, voice: { model: string; way: string }, before?: VoiceUsage): VoiceUsage {
    const usage: VoiceUsage = before ? { ...before } : { meetings: 0, answered: 0, unreached: 0, last: null };
    for (const meeting of meetings) {
        const heard = meeting.voices.filter((one) => one.modelId === voice.model && one.way === voice.way);
        if (!heard.length) continue;
        usage.meetings += 1;
        if (heard.some((one) => one.text)) usage.answered += 1; else usage.unreached += 1;
        if (!usage.last || Date.parse(meeting.at) > Date.parse(usage.last)) usage.last = meeting.at;
    }
    return usage;
}
type HeardMeeting = { at: string; generationId: string; voices: HeardVoice[] };
const HEARD_SHAPE: StoredPart = { at: storedTime, generationId: "string", voices: [{ stage: storedOneOf("proposal", "answer"), modelId: "string", text: storedOrNull("string"), "way?": "string" }] };
/** v0.9.8 (T49, R10): a deliberation record as the usage reads it; one of another shape is an error naming its chat and record. */
function heardMeeting(line: unknown, chatId: string): HeardMeeting {
    const problem = storedPartProblem(line, HEARD_SHAPE, "");
    if (problem) throw new Error(`Chat ${chatId}: the deliberation record ${String((line as { id?: unknown })?.id)} cannot be read: ${problem}`);
    return line as HeardMeeting;
}
/**
 * 0.9.9.1.3 (T219, the audit's A983-01, A983-02): the meetings of each chat counted so far, one for each reply (its generation id):
 * a reply's inner talk recorded again with its reasoning translated (chat.ts) is the same meeting, and the screen shows its last
 * record (deliberationOf). Each count reads only the records added after the last one counted (by its place in the chat's record,
 * so a reply recorded after a later one is not missed), not every meeting again. Kept while the Character runs; a chat that stops
 * being one of its chats is forgotten (server.ts releaseChatCaches) and read again whole if it comes back.
 */
const countedMeetings = new Map<string, { after: number; meetings: Map<string, HeardMeeting> }>();
export function forgetCountedMeetings(chatId: string): void { countedMeetings.delete(chatId); }
async function meetingsOf(chatId: string): Promise<Iterable<HeardMeeting>> {
    const counted = countedMeetings.get(chatId) ?? { after: -1, meetings: new Map<string, HeardMeeting>() };
    const added = await linesAfter(chatId, counted.after, [DELIBERATION_RECORD]);
    for (const line of added.lines) {
        const meeting = heardMeeting(line, chatId);
        // only what the count reads: the voices it made (a voice with its way of thinking), not the others' words
        counted.meetings.set(meeting.generationId, { at: meeting.at, generationId: meeting.generationId, voices: meeting.voices.filter((voice) => voice.way !== undefined) });
    }
    counted.after = added.offset;
    countedMeetings.set(chatId, counted);
    return counted.meetings.values();
}
/**
 * v0.9.8 (T49): how each voice it made was used in the inner meetings recorded in its chats (the deliberation records, by the index).
 * A record that cannot be read is an error (R10): it is thrown to the reply, which fails then (chat.ts deliberate).
 */
export async function ownVoiceUsage(voices: ReadonlyArray<{ model: string; way: string }>): Promise<VoiceUsage[]> {
    if (!voices.length) return [];
    const meetings: HeardMeeting[] = [];
    for (const chatId of await listStoredChatIds()) meetings.push(...await meetingsOf(chatId));
    return voices.map((voice) => voiceUsageIn(meetings, voice));
}
/**
 * v0.9.8 (T49): the facts of one voice it made, as the speaking model reads them after its meeting: how it was used in the meetings
 * recorded with its way of thinking, this one included (whether it answered now is counted, and the last one is this one).
 */
function ownVoiceLine(voice: OwnVoice, number: number, deliberation: Deliberation, own: OwnVoices): string {
    const usage = voiceUsageIn([{ at: own.meetingAt, voices: deliberation.voices }], voice, voice.earlier);
    const used = usage.meetings
        ? `called to ${usage.meetings} inner meeting(s) recorded with its way of thinking, this one included: it answered in ${usage.answered} and could not be reached in ${usage.unreached}; the last one ${formatPromptTimestampLocal(usage.last!)}`
        : "not called to any inner meeting recorded with its way of thinking, this one included";
    const slot = deliberation.consults.findIndex((one) => one.model === voice.model && ownWayOf(one).way === voice.way);
    const now = slot >= 0 ? `this time it is ${voiceName(slot)}` : "it was not among the voices this time";
    return `${number}. ${voice.label} (${voice.model}), thinking: "${promptField(voice.way, own.wayChars)}"; ${used}; ${now}${voice.usable ? "" : "; you cannot use its AI model now"}.`;
}
/**
 * v0.9.8 (T49, R09: the facts and the choice, no order): after its meeting, the voices it made itself, each with how it was used, and
 * that keeping each or taking it away from its later meetings is its own choice (none made: nothing is said).
 */
export function ownVoiceLines(own: OwnVoices, deliberation: Deliberation): string[] {
    if (!own.voices.length) return [];
    return ["These are the voices of your own mind that you made yourself (the person can see them in Heaven's Door):",
        ...own.voices.map((voice, at) => ownVoiceLine(voice, at + 1, deliberation, own)),
        `You can keep each of them for your later inner meetings or take it away; that is yours. To take one away, add after the reply a line: ${DROP_VOICE_MARKER} <its number>. It is never shown; you will remember it.`];
}
/** v0.9.8 (T49): one DROP_VOICE_MARKER line as the voice it takes away, or why it cannot be (no voice it made has that number). */
export function droppedVoice(text: string, voices: readonly OwnVoice[]): { voice: OwnVoice | null; error: string | null } {
    const number = /^\d+$/u.test(text.trim()) ? Number(text.trim()) : 0;
    const voice = voices[number - 1] ?? null;
    return { voice, error: voice ? null : `${text.trim() || "no number"} is not the number of a voice it made` };
}

export function newDeliberation(reason: string | null, consults: readonly ConsultVoice[]): Deliberation {
    return { reason, consultModels: consults.map((voice) => voice.model), consults: consults.map((voice) => ({ ...voice })), voices: [], rounds: 0, focus: [], decided: null, allFailed: false };
}

/** v0.8.19.135: a deliberation whose inner talk is written in the chat's language. */
export function newDeliberationIn(reason: string | null, consults: readonly ConsultVoice[], chatId: string): Deliberation {
    return { ...newDeliberation(reason, consults), language: innerTalkLanguage(chatId) };
}

const voiceName = (index: number): string => `Voice ${String.fromCharCode(65 + (index % 26))}${index >= 26 ? Math.floor(index / 26) : ""}`;
/** v0.8.19.132: a voice's place among the consults. v0.8.20.1: a voice without one is an error (one model may be two voices: its place is not guessed from its model). */
function slotOf(voice: DeliberationVoice): number {
    if (!Number.isInteger(voice.slot)) throw new Error(`A voice of ${voice.modelId} has no slot.`);
    return voice.slot;
}
/** v0.8.19.132: the voice's name in the transcript, with its way of thinking unless flat ("Voice A — logic"). */
function voiceHeading(deliberation: Deliberation, slot: number, who: string): string {
    const pattern = patternName(deliberation.consults[slot]?.pattern, who);
    return pattern ? `${voiceName(slot)} — ${pattern}` : voiceName(slot);
}
/** What the voices said so far (each named Voice A, B, ... by its place among the consulted models). */
// v0.8.19.132: by its place in the list (one model may be two voices), with its way of thinking; `who` is the Character's name.
export function transcriptText(deliberation: Deliberation, who: string): string {
    const blocks = deliberation.voices.filter((voice) => voice.text).map((voice) => {
        const what = voice.stage === "proposal" ? "first thoughts" : `answer, round ${voice.round}`;
        return `## ${voiceHeading(deliberation, slotOf(voice), who)} (${what})\n${voice.text}`;
    });
    return blocks.join("\n\n");
}

/** The instruction of a consulted model: first thoughts, or an answer to the others. */
// v0.8.19.132: of the voice at `slot`, with the lines of its way of thinking.
export function voiceInstruction(name: string, deliberation: Deliberation, slot: number, stage: "proposal" | "answer"): string {
    const self = voiceName(slot);
    const lines = [
        "# Inner deliberation (private; not a participant utterance)",
        `You are one of the inner voices of ${name}: a part of ${name}'s own mind that thinks in its own way. ${name} is about to reply in this conversation and is talking it over in its mind first.`,
        ...voiceLinesOf(deliberation, slot, name),
        deliberation.reason ? `Why ${name} wants to think it over: ${promptField(deliberation.reason, Number.POSITIVE_INFINITY)}` : null,
        stage === "proposal"
            ? `As ${self}, write briefly what ${name} should convey in the reply, and why. Do not write the reply itself, and do not address the people of the conversation.`
            : `As ${self}, read what the voices said below. Say briefly where you agree, where you object and what you would change, and what ${name} should convey now. Do not write the reply itself.`,
        ...deliberation.focus.slice(-1).map((focus) => `${name} asks the voices to think once more about: ${promptField(focus, Number.POSITIVE_INFINITY)}`), // v0.8.22.85 (T68): whole
        languageLine(deliberation), // v0.8.19.135
        stage === "answer" ? `\n# What the voices said\n${transcriptText(deliberation, name)}` : null,
    ];
    return lines.filter((line): line is string => line !== null).join("\n");
}

/** v0.8.19.133: the lines of the voice at `slot`: its prompt for "custom", else its pattern's. */
function voiceLinesOf(deliberation: Deliberation, slot: number, who: string): string[] {
    const voice = deliberation.consults[slot];
    return voice?.pattern === "custom" ? customLines(voice.prompt ?? "", who) : patternLines(patternOf(deliberation, slot), who);
}
/** v0.8.19.132: the way of thinking of the voice at `slot` (flat when there is none). */
function patternOf(deliberation: Deliberation, slot: number): ThinkingPattern {
    return deliberation.consults[slot]?.pattern ?? "flat";
}
/** v0.8.19.132: for the speaking model, when a voice has a way of thinking: weighing them is its own (null: none has, or none spoke). */
function patternNote(deliberation: Deliberation): string | null {
    const named = !deliberation.allFailed && deliberation.consults.some((voice) => voice.pattern !== "flat");
    return named ? "A voice named with a way of thinking was asked to think only in that way and not to weigh everything; weighing them is yours." : null;
}
/** The section the speaking model reads before it decides (and the rule of AGAIN_MARKER while rounds are left). */
// T49: with no voice (deliberating alone: deliberationVoices gave none), it says so in place of the voices' transcript, and there are no
// rounds (no AGAIN_MARKER); it may make its first voice then (`models`), as after any deliberation of a Character that makes its own.
// v0.9.2 (T49): `models`, the AI models it may make a new voice of its own with (newVoiceLines; none: not offered).
// v0.9.8 (T49): `own`, the voices it made itself, whether to keep each (ownVoiceLines; none: not offered).
export function judgeSection(name: string, deliberation: Deliberation, models: readonly VoiceModel[] = [], own: OwnVoices = NO_OWN_VOICES): string {
    const alone = !deliberation.consults.length; // T49: no voice yet (deliberationVoices): no rounds of voices
    const more = deliberation.rounds < MAX_ROUNDS && !alone;
    const lines = [
        "# Your inner deliberation (private; nobody else sees it)",
        ...(alone ? [`${chosenLine("deliberate", deliberation.reason)}. You have no other voices of your own mind yet, so you think it over alone.`] : [
            `${chosenLine("deliberate", deliberation.reason)}. These are the voices of your own mind (other ways of thinking), not participants of the conversation:`,
            deliberation.allFailed ? "Your inner voices could not be reached this time (the AI models did not answer): decide by yourself." : transcriptText(deliberation, name)]),
        patternNote(deliberation), // v0.8.19.132
        "Now decide what to convey and write your reply in your own voice, as you always do (what you say is yours; you need not follow any voice).",
        `After the reply, add one last line: ${DECIDED_MARKER} followed by what you decided to convey and why, in a sentence. It is never shown; you will remember it.`,
        decidedLanguageLine(deliberation), // v0.8.19.135
        ...newVoiceLines(models), // v0.9.2 (T49)
        ...ownVoiceLines(own, deliberation), // v0.9.8 (T49)
        more && !deliberation.allFailed ? `If you are not ready to decide, output instead only one line: ${AGAIN_MARKER} followed by what the voices should think over once more (${MAX_ROUNDS - deliberation.rounds} more round(s) at most).` : null,
        `Do not output ${DELIBERATE_MARKER} again.`,
    ];
    return lines.filter((line): line is string => line !== null).join("\n");
}

/** What the memory keeps of it (the acted record's deed: what it weighed, with which models, over how many rounds, what it decided). */
// v0.8.19.132: `who` names the Character in a way of thinking that says whose (preference).
export function deliberatedDeed(deliberation: Deliberation, who: string): { kind: "deliberated"; models: string[]; reason: string | null; rounds: number; decided: string | null; failed: boolean } {
    return { kind: "deliberated", models: deliberation.consults.slice(0, 16).map((voice) => consultTitle(voice, who).slice(0, 120)), reason: deliberation.reason, // v0.8.19.132: with the way of thinking
        rounds: deliberation.rounds, decided: deliberation.decided, failed: deliberation.allFailed };
}

type DeliberationLine = ChatFileRecord & { id: string; chatId: string; at: string; messageId: string; generationId: string; reason: string | null; rounds: number; decided: string | null; voices: DeliberationVoice[]; reasoning?: string };
/** v0.8.19.122: the inner talk as kept and shown; a reply with the model's reasoning only has no reason, rounds or voices. */
export function talkOf(deliberation: Deliberation | null): { reason: string | null; rounds: number; decided: string | null; voices: DeliberationVoice[] } {
    if (!deliberation) return { reason: null, rounds: 0, decided: null, voices: [] };
    return { reason: deliberation.reason, rounds: deliberation.rounds, decided: deliberation.decided, voices: deliberation.voices.map((voice) => ({ ...voice })) };
}
/** v0.8.19.122: { reasoning } when there is some (at most MAX_REASONING characters), else nothing. */
export function reasoningField(reasoning: unknown): { reasoning?: string } {
    return typeof reasoning === "string" && reasoning.trim() ? { reasoning: reasoning.trim().slice(0, MAX_REASONING) } : {};
}
/**
 * The inner talk in the Character's own chat file, tied to the reply (one millisecond after it, as an acted record): by its message id
 * here and by its generation id, the one Akane Chat's copy of the reply carries too (the screen asks by it).
 */
// v0.8.19.122: with the reasoning the reply's AI model gave back (the Character's showInnerTalk on), or that alone.
export async function recordDeliberation(chatId: string, reply: { id: string; timestamp: string }, generationId: string, deliberation: Deliberation | null, reasoning: string): Promise<void> {
    const replyMs = Date.parse(reply.timestamp);
    const line: DeliberationLine = { record: DELIBERATION_RECORD, id: randomUUID(), chatId, at: new Date((Number.isFinite(replyMs) ? replyMs : Date.now()) + 1).toISOString(),
        messageId: reply.id, generationId, ...talkOf(deliberation), ...reasoningField(reasoning) };
    await appendChatRecord(chatId, line);
}
/** v0.8.19.132: a kept voice as the screen gets it (its way of thinking unless flat). */
function shownVoice(voice: DeliberationVoice): { round: number; stage: string; label: string; pattern?: string; text: string | null; error?: string } {
    return { round: voice.round, stage: voice.stage, label: voice.label, ...(voice.pattern && voice.pattern !== "flat" ? { pattern: voice.pattern } : {}), text: voice.text ?? null, ...(voice.error ? { error: voice.error } : {}) };
}
/** The inner talk of one reply (by its generation id), as the screen shows it (null: none). */
// v0.8.19.132: each voice with its way of thinking (pattern, absent when flat) for the fold.
export async function deliberationOf(chatId: string, generationId: string): Promise<{ reason: string | null; rounds: number; decided: string | null; voices: Array<{ round: number; stage: string; label: string; pattern?: string; text: string | null; error?: string }>; reasoning?: string } | null> {
    const found = (await loadChatRecords(chatId, DELIBERATION_RECORD)).filter((item) => isChatFileRecord(item) && item.generationId === generationId).at(-1) as DeliberationLine | undefined;
    if (!found) return null;
    return { reason: found.reason ?? null, rounds: Number(found.rounds) || 0, decided: found.decided ?? null,
        voices: (Array.isArray(found.voices) ? found.voices : []).map(shownVoice),
        ...reasoningField(found.reasoning) }; // v0.8.19.122
}
