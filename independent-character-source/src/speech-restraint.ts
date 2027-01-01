import { randomUUID } from "node:crypto";
import { characterWords } from "./character-words.ts";
import { ownReason } from "./own-reason.ts"; // v0.8.22.82 (R13: the one rule of its own reasons)
import { appendChatRecord, isChatFileRecord, linesBetween, listStoredChatIds, type ChatFileRecord } from "./storage.ts";
import type { StoredMessage } from "./types.ts";
import { ACTED_DEED_KINDS, UNSPOKEN_DEED_KINDS, lastWordOfOthers, speechIntentAccount, validSpeechIntentDeeds, validSpeechIntentTriggers,
    type SpeechIntentAfter, type SpeechIntentDeed, type SpeechIntentTrigger } from "./speech-intent-account.ts";

/**
 * v0.8.13.56: a decision not to speak is the Character's own experience, as an utterance is.
 * When the Character decides to keep silent (or withdraws a reply it was typing), it remembers "I decided not to
 * speak", with its own short reason. It is not a chat message: nobody else sees it, and it never enters the chat's
 * history, the bulletin board, or any count of utterances. It reaches the Character's memory layers only (Recent
 * Episodic Memory, the nightly LongMemory consolidation and Complete Memory), as SELF_UNSPOKEN records.
 *
 * v0.8.13.57: each decision is a record in the chat's own file, in the order it happened
 * ({"record":"unspoken", ...}; see storage.ts), not a separate file.
 *
 * v0.8.13.61: every decision not to speak is the Character's memory on its own, with its own
 * reason, and all of them reach its memory layers. They are never folded together (a stretch that kept only the latest
 * reason lost why it had stayed silent the first time). The chat's live conversation shows them in their place too.
 *
 * v0.8.15.23 (a regression reported): a wake that is not a message — a schedule reminder, a late recall,
 * its own research finishing or being stopped — usually comes when the Character itself had the last word, and its
 * decision not to speak on it was never remembered (so it could not tell later that it had been notified). Such a
 * decision is remembered too, with what woke it (`triggers`).
 *
 * v0.8.15.24: not speaking in the chat that woke it is not "nothing happened" when its Speech
 * Intent did something: asked Akane Chat for a calendar change (and what became of it), chose to start a new chat (and
 * whom it invited), or chose to speak in another chat. The record keeps that too (`deeds`), and is made for it even when
 * nobody was waiting and nothing else woke it. The account is written by speech-intent-account.ts (one function, for the
 * speaking model and for this memory).
 *
 * v0.8.15.24 (not only the utterance, what was done besides it too): a 1:1 reply has no Speech
 * Intent; its speaking model asks for a calendar change, the hospital or a new chat with action lines that are never
 * shown, and they used to reach no memory at all. What it did with the reply, and the outcome when it was sent, is a
 * record of its own in the chat's file ({"record":"acted", ...}), written by the path that sends the requests (speech.ts),
 * placed right after the reply it belongs to. It is a private record of the Character like a decision not to speak, read
 * and rendered here the same way (the same entries reach the live conversation and every memory layer).
 *
 * v0.8.15.139 (on 451, keep a memory like having held back a remark that did not fit, and stop the LLM calls at restart):
 * when the AI service refuses the Character's speech (HTTP 451, a refusal, a content filter), nothing was said and,
 * before, nothing was remembered either: a gap in its memory, and at the next start the message looked unanswered and
 * the reply was made again. It is now a third kind of decision not to speak, "refused" (held back), recorded the same
 * way, with the reason "I held back a remark that did not fit the moment" in the chat's language (heldBackReason).
 * Like the other two kinds, it means the Character has dealt with the message: it is not answered again at a start.
 */
export type SpeechRestraint = {
    id: string;
    chatId: string;
    /**
     * "decided": decided not to speak; "withdrawn": stopped typing a reply and decided not to send it; "acted" (v0.8.15.24):
     * what it did with its 1:1 reply (an acted record: no reason, no `after`, its `deeds` and the reply's `messageId`).
     */
    kind: "decided" | "withdrawn" | "refused" | "acted";
    /** v0.8.15.24, acted only: the reply it belongs to. */
    messageId?: string;
    /** When it happened. */
    at: string;
    reason: string | null;
    /**
     * What was said just before (who, and the beginning of it), so the memory says what it was silent about. Only
     * someone else's message that is the last one in the chat (null when the Character itself had the last word).
     */
    after: SpeechIntentAfter | null;
    /**
     * v0.8.15.23: what woke the Character without a message, so the memory says what it stayed silent about (one or
     * more; a reminder can come with a late recall or finished research). Absent (not in the record): the decision was
     * taken on someone else's message, the meaning every record had before this field (a defined meaning, not a guess).
     */
    triggers?: SpeechIntentTrigger[];
    /**
     * v0.8.15.24: what its Speech Intent did besides speaking (a calendar change asked for and its outcome, a new chat it
     * chose to start, speaking in another chat). Absent (not in the record): it did nothing besides deciding not to speak.
     */
    deeds?: SpeechIntentDeed[];
    /**
     * T132 (memory shared or separate): the persona unit that decided (persona.ts recordedPersona; for an acted record, the reply's
     * writer). Absent: the card's own, the meaning every record had before this field. Its memory is that persona's (separateMemory),
     * as for a message, in every memory layer that reads these records (restraintEntriesFromLines).
     */
    personaId?: string;
};
export const UNSPOKEN_RECORD = "unspoken";
/** v0.8.15.24: what the Character did with its 1:1 reply. */
export const ACTED_RECORD = "acted";
/** The kinds of a decision not to speak ("refused", v0.8.15.139: held back because the AI service refused the speech). */
export type UnspokenKind = "decided" | "withdrawn" | "refused";
const UNSPOKEN_KINDS: readonly string[] = ["decided", "withdrawn", "refused"];
type UnspokenLine = ChatFileRecord & { id: string; chatId: string; at: string;
    decision: UnspokenKind; reason: string | null; after: SpeechRestraint["after"]; triggers?: SpeechIntentTrigger[]; deeds?: SpeechIntentDeed[]; personaId?: string };
type ActedLine = ChatFileRecord & { id: string; chatId: string; at: string; messageId: string; deeds: SpeechIntentDeed[]; personaId?: string };


// v0.8.15.28 (an external review): these were methods of a store kept per Character in a map, but the store held nothing
// and a process serves one Character; they are plain functions now. A record that was just written is returned from the
// line itself, read by the same reader as the file (before, the whole chat file was read again, and `recordUnspoken` took
// the latest record by time, which is not this one when another record has a later time).

/** v0.8.22.82 (from recordUnspoken; R24): what woke it and what it did, copied and checked (anything else: nothing is recorded). */
function unspokenParts(input: { kind: UnspokenKind; triggers?: readonly SpeechIntentTrigger[]; deeds?: readonly SpeechIntentDeed[] }): { triggers: SpeechIntentTrigger[] | null; deeds: SpeechIntentDeed[] | null } {
    const triggers = input.triggers?.length ? input.triggers.map((trigger) => structuredClone(trigger)) : null;
    if (triggers && !validSpeechIntentTriggers(triggers)) throw new Error("Invalid unspoken trigger; nothing was recorded.");
    const deeds = input.deeds?.length ? input.deeds.map((deed) => structuredClone(deed)) : null;
    if ((input.kind as string) === "acted") throw new Error("What a reply did is recorded with recordActed; nothing was recorded.");
    if (deeds && (input.kind !== "decided" || !validSpeechIntentDeeds(deeds, UNSPOKEN_DEED_KINDS))) throw new Error("Invalid unspoken deed; nothing was recorded.");
    return { triggers, deeds };
}
/** Records one decision not to speak in a chat (`history`: that chat as the Character saw it then). */
export async function recordUnspoken(input: { characterId: string; chatId: string; kind: UnspokenKind; reason?: string | null;
    history: readonly StoredMessage[]; at?: string; triggers?: readonly SpeechIntentTrigger[]; deeds?: readonly SpeechIntentDeed[];
    /** T132: the persona unit that decided (character.ts recordedPersonaOf: the one in front; {}: the card's own). */
    persona: { personaId?: string } }): Promise<SpeechRestraint> {
    const { triggers, deeds } = unspokenParts(input);
    const line: UnspokenLine = {
        record: UNSPOKEN_RECORD, id: randomUUID(), chatId: input.chatId, at: input.at ?? new Date().toISOString(),
        // v0.8.15.23: only someone else's message that is the last one; after its own utterance nothing was said to it.
        decision: input.kind, reason: ownReason(input.reason), after: lastWordOfOthers(input.history, input.characterId),
        ...(triggers ? { triggers } : {}),
        ...(deeds ? { deeds } : {}),
        ...(input.persona?.personaId ? { personaId: input.persona.personaId } : {}), // T132: who decided
    };
    const [written] = unspokenDecisions([line], input.chatId);
    await appendChatRecord(input.chatId, line);
    return written;
}
/**
 * v0.8.15.24: records what the Character did with its 1:1 reply (`reply`: the stored utterance), right after it: its
 * time is one millisecond after the reply, so every reader that orders by time puts it there.
 */
export async function recordActed(input: { chatId: string; reply: { id: string; timestamp: string; personaId?: string }; deeds: readonly SpeechIntentDeed[] }): Promise<SpeechRestraint> {
    const deeds = input.deeds.map((deed) => structuredClone(deed));
    const replyMs = Date.parse(input.reply.timestamp);
    if (!Number.isFinite(replyMs)) throw new Error(`Chat ${input.chatId}: the reply ${input.reply.id} has no readable time; nothing was recorded.`);
    if (!validSpeechIntentDeeds(deeds, ACTED_DEED_KINDS)) throw new Error("Invalid acted deed; nothing was recorded.");
    const line: ActedLine = { record: ACTED_RECORD, id: randomUUID(), chatId: input.chatId,
        at: new Date(replyMs + 1).toISOString(), messageId: input.reply.id, deeds, ...(input.reply.personaId ? { personaId: input.reply.personaId } : {}) }; // T132: the reply's writer
    const [written] = unspokenDecisions([line], input.chatId);
    await appendChatRecord(input.chatId, line);
    return written;
}
/** Every decision not to speak (and, v0.8.15.24, what a 1:1 reply did) of one chat, or of every chat (oldest first). */
export async function speechRestraints(chatId?: string, fromMs = 0, toMs = Number.POSITIVE_INFINITY): Promise<SpeechRestraint[]> {
    const chatIds = chatId ? [chatId] : await listStoredChatIds();
    const all: SpeechRestraint[] = [];
    // v0.8.15.50: only the decision lines of the range, by the index (the record is not read whole).
    for (const id of chatIds) all.push(...unspokenDecisions(await linesBetween(id, isoFrom(fromMs), isoTo(toMs), [UNSPOKEN_RECORD, ACTED_RECORD]), id));
    return all.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
const isoFrom = (ms: number): string => (ms > 0 && Number.isFinite(ms) ? new Date(ms).toISOString() : "");
const isoTo = (ms: number): string => (Number.isFinite(ms) ? new Date(ms).toISOString() : "9999-12-31T23:59:59.999Z");

function hasExactKeys(value: object, keys: readonly string[]): boolean {
    const own = Object.keys(value);
    return own.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
/** Whether `after` is null or exactly { messageId, speakerName, excerpt } with string values. */
function isUnspokenAfter(after: unknown): after is SpeechIntentAfter | null {
    if (after === null) return true;
    if (!after || typeof after !== "object" || Array.isArray(after)) return false;
    const fields = after as Record<string, unknown>;
    return hasExactKeys(after, ["messageId", "speakerName", "excerpt"])
        && typeof fields.messageId === "string" && typeof fields.speakerName === "string" && typeof fields.excerpt === "string";
}
/** The keys an unspoken record must have exactly: the fixed ones, plus `triggers` and `deeds` when present. */
function unspokenKeys(line: object): string[] {
    return ["record", "id", "chatId", "at", "decision", "reason", "after", ...(Object.hasOwn(line, "triggers") ? ["triggers"] : []),
        ...(Object.hasOwn(line, "deeds") ? ["deeds"] : []), ...personaKey(line)];
}
/** T132: `personaId` when the record names one (a non-empty string; another value is an error: the record's shape is not its own). */
function personaKey(line: object): string[] {
    if (!Object.hasOwn(line, "personaId")) return [];
    const value = (line as { personaId?: unknown }).personaId;
    return typeof value === "string" && value.length > 0 ? ["personaId"] : ["personaId", "(not a persona's name)"];
}
/** Whether the record's id, chat, time, kind and reason have their defined types (and the chat is this one). */
function hasUnspokenFields(line: UnspokenLine, chatId: string): boolean {
    return typeof line.id === "string" && line.chatId === chatId
        && typeof line.at === "string" && Number.isFinite(Date.parse(line.at))
        && UNSPOKEN_KINDS.includes(line.decision)
        && (line.reason === null || typeof line.reason === "string");
}
/** Whether `triggers` and `deeds`, when present, are valid (deeds only on a decision Speech Intent made). */
function hasValidUnspokenParts(line: UnspokenLine): boolean {
    return (!Object.hasOwn(line, "triggers") || validSpeechIntentTriggers(line.triggers))
        // v0.8.15.24: only a decision Speech Intent made has deeds (a withdrawn reply never does).
        && (!Object.hasOwn(line, "deeds") || (line.decision === "decided" && validSpeechIntentDeeds(line.deeds, UNSPOKEN_DEED_KINDS)));
}
/**
 * One unspoken record of the chat file, or null when the line is not one. A record that is not of the defined form is
 * not read as a decision (the rule this reader has had since v0.8.13.57); v0.8.15.23: that includes a `triggers` field
 * that is present but malformed (the record is skipped whole, never read as a silence after someone else's message).
 */
/**
 * v0.8.15.24 (an error, no exception): an unspoken record of another shape is an error that names the
 * chat and the record, like any other line of the chat file that cannot be read (storage.ts). It is never skipped.
 */
function unspokenLine(value: unknown, chatId: string): UnspokenLine | null {
    if (!isChatFileRecord(value) || value.record !== UNSPOKEN_RECORD) return null;
    const line = value as UnspokenLine;
    const validAfter = isUnspokenAfter(line.after);
    const keys = unspokenKeys(line);
    const valid = hasExactKeys(line, keys) && hasUnspokenFields(line, chatId) && validAfter && hasValidUnspokenParts(line);
    if (!valid) throw new Error(`Chat ${chatId}: an unspoken record of another shape (id=${String(line.id)}); it is not read.`);
    return line;
}
/** v0.8.15.24: one acted record of the chat file, or null when the line is not one; another shape is an error, never skipped. */
function actedLine(value: unknown, chatId: string): ActedLine | null {
    if (!isChatFileRecord(value) || value.record !== ACTED_RECORD) return null;
    const line = value as ActedLine;
    const valid = hasExactKeys(line, ["record", "id", "chatId", "at", "messageId", "deeds", ...personaKey(line)]) && typeof line.id === "string"
        && line.chatId === chatId && typeof line.at === "string" && Number.isFinite(Date.parse(line.at))
        && typeof line.messageId === "string" && line.messageId.length > 0 && validSpeechIntentDeeds(line.deeds, ACTED_DEED_KINDS);
    if (!valid) throw new Error(`Chat ${chatId}: an acted record of another shape (id=${String(line.id)}); it is not read.`);
    return line;
}
/** Every decision not to speak in a chat file's lines, each with its own reason (v0.8.15.24: and what each 1:1 reply did), in file order. */
export function unspokenDecisions(lines: ReadonlyArray<StoredMessage | ChatFileRecord>, chatId: string): SpeechRestraint[] {
    const decisions: SpeechRestraint[] = [];
    for (const item of lines) {
        const acted = actedLine(item, chatId);
        if (acted) {
            decisions.push({ id: acted.id, chatId, kind: "acted", at: acted.at, messageId: acted.messageId, reason: null, after: null,
                deeds: structuredClone(acted.deeds), ...(acted.personaId ? { personaId: acted.personaId } : {}) });
            continue;
        }
        const line = unspokenLine(item, chatId);
        if (!line) continue;
        decisions.push({ id: line.id, chatId, kind: line.decision, at: line.at,
            reason: line.reason ?? null, after: line.after ? { ...line.after } : null,
            ...(line.triggers ? { triggers: structuredClone(line.triggers) } : {}),
            ...(line.deeds ? { deeds: structuredClone(line.deeds) } : {}),
            ...(line.personaId ? { personaId: line.personaId } : {}) });
    }
    return decisions;
}

/** A memory record (not a chat message): the id marks it, so no history consumer can mistake it for an utterance. */
export const RESTRAINT_ID_PREFIX = "unspoken:";
export function isRestraintRecord(message: { id: string }): boolean { return message.id.startsWith(RESTRAINT_ID_PREFIX); }

/**
 * How the Character remembers it: in its own name, as its own decision (never as a system choice). v0.8.15.24: written by
 * the one account function (speech-intent-account.ts), with what woke it and what it did; text written by others (a
 * calendar summary, names, titles, research claims) is one bounded line through prompt-trust.ts, quoted.
 */
export function restraintMemoryText(record: SpeechRestraint, characterName: string): string {
    return speechIntentAccount({ after: record.after, triggers: record.triggers ?? [], reason: record.reason, deeds: record.deeds ?? [] },
        { kind: "memory", name: characterName, record: record.kind });
}

/**
 * Each decision not to speak of one chat within [from, to] as a memory entry shaped like a stored message, for the
 * memory layers that read a chat's messages (live conversation, Recent Episodic Memory, LongMemory consolidation,
 * Complete Memory). The speaker is the Character itself; the id is the decision's own. v0.8.15.24: also what each 1:1
 * reply did (acted records), right after the reply.
 */
export async function restraintMemoryEntries(characterId: string, characterName: string, chatId: string,
    fromMs = 0, toMs = Number.POSITIVE_INFINITY): Promise<StoredMessage[]> {
    return restraintEntriesFromLines(await linesBetween(chatId, isoFrom(fromMs), isoTo(toMs), [UNSPOKEN_RECORD, ACTED_RECORD]), characterId, characterName, chatId, fromMs, toMs);
}
/** The same, from a chat file already read (messages and records together). */
export function restraintEntriesFromLines(lines: ReadonlyArray<StoredMessage | ChatFileRecord>, characterId: string, characterName: string,
    chatId: string, fromMs = 0, toMs = Number.POSITIVE_INFINITY): StoredMessage[] {
    return unspokenDecisions(lines, chatId).filter((record) => { const t = Date.parse(record.at); return t >= fromMs && t <= toMs; })
        .map((record) => ({
            id: `${RESTRAINT_ID_PREFIX}${record.id}`, chatId, speakerId: characterId, speakerName: characterName,
            timestamp: record.at, content: restraintMemoryText(record, characterName),
            ...(record.personaId ? { personaId: record.personaId } : {}), // T132: its memory, as a message's
        }) as StoredMessage);
}

/**
 * v0.8.15.139: whether the Character decided not to speak on this message (any kind of decision). A start does not answer
 * again a message it decided about. v0.8.15.140 (SA139-02 of the static analysis of v0.8.15.139): the decision must name
 * this message (`after.messageId`); a later decision about an earlier message (written after this one arrived) or one
 * taken on something else (a reminder, its own research) does not count, so this message is still answered.
 */
export async function decidedNotToSpeakOn(chatId: string, message: { id: string; timestamp: string }): Promise<boolean> {
    const sinceMs = Date.parse(message.timestamp);
    if (!Number.isFinite(sinceMs)) return false;
    return unspokenDecisions(await linesBetween(chatId, isoFrom(sinceMs), isoTo(Number.POSITIVE_INFINITY), [UNSPOKEN_RECORD]), chatId)
        .some((record) => record.kind !== "acted" && record.after?.messageId === message.id);
}

/**
 * v0.8.15.139: the reason of a "refused" record in the chat's language. v0.8.22.102 (T84): in the Character's words
 * (i18n/<language>.json heldBackReason; the language as everywhere, product-languages.ts). Until 0.8.22.101 it was
 * assets/held-back-reason.json, chosen its own way (a Cantonese chat got English there).
 */
export function heldBackReason(language: string): string {
    return characterWords(language).heldBackReason;
}

/** What a SELF_UNSPOKEN record is, for a prompt that holds one (withRecordRule). */
export const SELF_UNSPOKEN_RULE = "A SELF_UNSPOKEN record is the target character's own private decision not to speak, with its own reason when given: an experience, never something said, and nobody else heard it. What it names as its occasion (a schedule reminder, a late recall, its own research) did reach the character, privately. What it names as done instead, or together with the SELF utterance just before it (a calendar change, a new chat, speaking in another chat, asking to go to the hospital), the character itself did, with the outcome stated there, without saying so aloud.";
/** T349: that rule when `text` holds a SELF_UNSPOKEN record (its header: prompt-trust.ts promptRecordHeader), else null: a prompt without one is not told of them. */
export function recordRuleFor(text: string): string | null {
    return text.includes("| SELF_UNSPOKEN |") ? SELF_UNSPOKEN_RULE : null;
}
/** T349: a whole prompt with that rule after it, when it holds such a record. */
export function withRecordRule(prompt: string): string {
    const rule = recordRuleFor(prompt);
    return rule ? `${prompt}\n\n${rule}` : prompt;
}
