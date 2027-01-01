import { reminderContext, type ScheduleReminder } from "./schedule-reminders.ts";
import { ownReason } from "./own-reason.ts"; // v0.8.22.82 (R13)
import { consultTitle, deliberationVoices } from "./deliberation.ts"; // v0.8.19.115; v0.8.19.132: the voices with their ways of thinking; T49: deliberationVoices
import { intentSeenSection, intentTierLine, intentTierOf, type IntentTier } from "./reply-tier.ts"; // v0.9.10 (T131); 0.9.52: intentSeenSection
import type { ActionCompletion } from "./action-completion.ts";
import { scheduleContext, scheduleNowLine, SCHEDULE_INTENT_RULES, SCHEDULE_ROWS_RULE, parseSchedulePlan, type SchedulePlan, type ScheduleOutcome, type ScheduleView } from "./chat-schedule-runtime.ts";
import { getUiTimeZone } from "./config.ts";
import { randomUUID } from "node:crypto";
import { CHARACTERS, chatParticipantNames, getCharacterApiKey } from "./character.ts";
import { CHATS } from "./chats.ts";
import { characterWasGroupMemberAt } from "./config.ts";
import { resolveCognitionProfile } from "./cognition.ts";
import { buildCognitionConversationContext, cognitionInputBudget, estimateInputTokens } from "./cognition-context.ts";
import { ACTIVE_CONTEXT_POINTER, fitRecordText, namedWhenGiven, pointToRecordsShownElsewhere, promptRoom, wholeItemsThatFit } from "./prompt-fit.ts";
import { lorebookLimitTokens } from "./lorebook.ts"; // T330
import { ConfiguredFallbackModel, characterInternalModelRouteForPurpose, isPolicyError } from "./model-router.ts";
import { recentLines } from "./storage.ts";
import { restraintEntriesFromLines, SELF_UNSPOKEN_RULE, withRecordRule } from "./speech-restraint.ts";
import type { CognitionPromptSnapshot } from "./cognition-lanes.ts";
import type { ChatDefinition, StoredMessage } from "./types.ts";
import { OUTSIDE_RULE, dataBlock, promptTrustBoundary, externalMaterial, promptField, promptJson, withOutsideRule } from "./prompt-trust.ts";
import { llmLanguageContextForChat } from "./llm-language.ts";
import { detailedDiagnostic } from "./detailed-diagnostics.ts";
import { speechIntentSelfContinuationContext, type SelfContinuationContext } from "./speech-self-continuation.ts";
import { acquiredIdentityCoreContext } from "./acquired-identity.ts";
import { cyberizationRequestOption } from "./cyberization.ts";
import type { DirectReplyChoices } from "./direct-reply.ts";
import type { SpeechIntentAccount } from "./speech-intent-account.ts";

export type SpeechIntentDecision = {
    id: string;
    characterId: string;
    action: "speak" | "silent" | "create_chat";
    /** create_chat: a new chat the Character wants, and the people it invites (each a listed known person). */
    createChat?: { title: string; inviteeIds: string[]; message: string };
    targetChatId?: string;
    targetMessageId?: string;
    topic?: string;
    /** T348: what is said, as it is written (speech.ts greet): no AI model writes it. */
    words?: string;
    activeContextKey?: string;
    schedulePlan?: SchedulePlan;
    scheduleOutcome?: ScheduleOutcome;
    scheduleReminders?: { chatId: string; items: ScheduleReminder[] };
    selfContinuation?: SelfContinuationContext;
    /** Set when the decision for this chat was declined and the Character consults someone instead: never spoken in. */
    afterRefusalIn?: string;
    /** v0.8.13.2: the Character asks (in its 1:1 chat) to go to the hospital for its cyberization; spoken like "speak". */
    requestCyberization?: true;
    /**
     * v0.8.13.56: the Character itself decided not to speak (the model answered "silent"), as opposed to a fallback
     * silence (malformed answer, no route, aborted). Only such a decision is remembered, with its own reason.
     */
    decided?: true;
    /** Its own reason, briefly (v0.8.15.24: for every choice, speaking included, not only for silence). */
    reason?: string;
    /** v0.8.13.60: a 1:1 reply without Speech Intent: what the speaking model may choose with its utterance. */
    direct?: DirectReplyChoices;
    /** v0.8.19.115: it chose to talk what it will say over in its own mind first (deliberation.ts), with its reason (v0.9.10: the weight deliberate). */
    deliberate?: { reason: string | null };
    /** v0.9.10 (T131): the weight it chose for what it says (reply-tier.ts intentTierOf), and what was not usable as written. */
    tier?: IntentTier;
    tierProblem?: string;
    /**
     * v0.8.15.24: the whole decision (what woke it, why, and what it did besides speaking, with outcomes), set by Speech
     * after everything it asked for was done; given to the speaking model as its own decision. Absent: no Speech Intent
     * decided this utterance (a greeting, the opening of a chat it created, a 1:1 reply).
     */
    account?: SpeechIntentAccount;
};
/** v0.8.13.2: the cyberization request choice of a Human-type Character (its 1:1 chat; null: not offered). */
export type CyberizationRequestChoice = { chatId: string; lastDeclinedAt?: string };
export function characterMembershipChats(characterId: string): ChatDefinition[] {
    return Object.values(CHATS).filter((chat) => chat.participantIds.includes(characterId));
}
export function characterCanRecognize(characterId: string, chat: ChatDefinition, message: StoredMessage): boolean {
    return chat.participantIds.includes(characterId)
        && (chat.kind === "individual" || characterWasGroupMemberAt(chat.id, characterId, message.timestamp));
}
/** Someone the Character has been in a chat with (any chat, now or before): an ID and a name, nothing about their kind. */
export type KnownPerson = { id: string; name: string };
/**
 * {"action":"create_chat","title":"…","inviteeIds":["…"],"message":"…"}: only listed known people can be invited (others,
 * and the Character itself, are left out); nobody left, or no title: no chat (silent).
 */
export function parseCreateChat(data: Record<string, unknown>, characterId: string, knownPeople: readonly KnownPerson[], selfIds: readonly string[]): SpeechIntentDecision["createChat"] | null {
    const title = typeof data.title === "string" ? data.title.trim() : "";
    if (!title || title.length > 120 || /[\u0000-\u001f\u007f]/u.test(title) || !Array.isArray(data.inviteeIds)) return null;
    const known = new Set(knownPeople.map((person) => person.id));
    const inviteeIds = [...new Set(data.inviteeIds.filter((id): id is string => typeof id === "string" && known.has(id) && id !== characterId && !selfIds.includes(id)))];
    if (!inviteeIds.length) return null;
    const message = typeof data.message === "string" ? data.message.trim() : ""; // v0.8.23.4.1 (T87): whole (until then 1,000 characters)
    return { title, inviteeIds, message };
}
export function parseSpeechIntent(text: string, characterId: string, candidates: readonly ChatDefinition[], activeTopics: readonly { key: string }[] = [], knownPeople: readonly KnownPerson[] = [], selfIds: readonly string[] = [], cyberizationChoice: CyberizationRequestChoice | null = null): SpeechIntentDecision {
    const silent: SpeechIntentDecision = { id: randomUUID(), characterId, action: "silent" };
    const data = decisionData(text, characterId);
    if (!data) return silent;
    // v0.8.15.24: its own reason, for whatever it chose (the speaking model and its memory are told why). v0.8.22.82: never cut.
    const reasonText = ownReason(data.reason);
    const decided: Decided = { silent, reason: reasonText ? { reason: reasonText } : {}, characterId, candidates };
    if (data.action === "create_chat") return createChatDecision(data, decided, knownPeople, selfIds);
    if (data.action === "request_cyberization") return cyberizationDecision(data, decided, cyberizationChoice);
    if (data.action === "silent") return { ...silent, decided: true, ...decided.reason };
    return speakDecision(data, decided, activeTopics);
}
type Decided = { silent: SpeechIntentDecision; reason: { reason?: string }; characterId: string; candidates: readonly ChatDefinition[] };
/** v0.8.22.82 (from parseSpeechIntent; R24): the decision's JSON object (null: not readable; it stays silent). */
function decisionData(text: string, characterId: string): Record<string, unknown> | null {
    const stripped = text.trim().replace(/^```(?:json)?\s*/iu, "").replace(/\s*```$/u, "");
    let value: unknown;
    try { value = JSON.parse(stripped); }
    catch (error) {
        detailedDiagnostic("SpeechIntent", `Malformed decision JSON for ${characterId}; falling back to silent`, error);
        return null;
    }
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
/** v0.8.22.82 (from parseSpeechIntent): a new chat with known people (none usable: silent). */
function createChatDecision(data: Record<string, unknown>, { silent, reason, characterId }: Decided, knownPeople: readonly KnownPerson[], selfIds: readonly string[]): SpeechIntentDecision {
    const createChat = knownPeople.length ? parseCreateChat(data, characterId, knownPeople, selfIds) : null;
    if (!createChat) detailedDiagnostic("SpeechIntent", `Unusable create_chat for ${characterId} (no title or no known invitee); falling back to silent`);
    return createChat ? { ...silent, action: "create_chat", createChat, ...reason } : silent;
}
/** v0.8.22.82 (from parseSpeechIntent): the hospital request, only when offered and only in the Character's own 1:1 chat (anything else: silent). */
function cyberizationDecision(data: Record<string, unknown>, { silent, reason, characterId, candidates }: Decided, choice: CyberizationRequestChoice | null): SpeechIntentDecision {
    const chat = choice && data.chatId === choice.chatId
        ? candidates.find((candidate) => candidate.id === choice.chatId && candidate.participantIds.includes(characterId)) : undefined;
    if (!chat || !usableTopic(data.topic)) {
        detailedDiagnostic("SpeechIntent", `Unusable request_cyberization for ${characterId}; falling back to silent`);
        return silent;
    }
    return { ...silent, action: "speak", targetChatId: chat.id, topic: typeof data.topic === "string" ? data.topic.trim() : "", requestCyberization: true, ...reason };
}
/** v0.8.22.82 (from parseSpeechIntent): speaking in a listed chat it is in (anything else: silent). */
function speakDecision(data: Record<string, unknown>, { silent, reason, characterId, candidates }: Decided, activeTopics: readonly { key: string }[]): SpeechIntentDecision {
    if (data.action !== "speak" || typeof data.chatId !== "string") return silent;
    const chat = candidates.find((candidate) => candidate.id === data.chatId && candidate.participantIds.includes(characterId));
    if (!chat || !usableTopic(data.topic)) return silent;
    return { ...silent, action: "speak", targetChatId: chat.id, topic: typeof data.topic === "string" ? data.topic.trim() : "", ...reason, ...intentTierOf(data),
        ...(typeof data.activeContextKey === "string" && activeTopics.some((item) => item.key === data.activeContextKey)
            ? { activeContextKey: data.activeContextKey } : {}) };
}
/** A topic given or none; one that is not text is not usable (v0.8.23.4.1, T87: of any length; until then over 4,000 characters was not usable). */
const usableTopic = (topic: unknown): boolean => topic === undefined || typeof topic === "string";

/**
 * The third choice: start a new chat with people the Character knows. Everyone is listed the same way (ID and name).
 * Offered only when the Character knows someone. There is no limit; an existing chat with the same people can be used.
 */
/**
 * v0.8.13.10: chats with people the Character knows that are being set up: invitations it sent that are not answered yet,
 * and invitations it received and has not answered. They are not membership chats yet, but may already be what it wants.
 */
export type PendingChat = { title: string; people: string[]; state: "you-invited" | "invited-you" };
function pendingChatsLine(pendingChats: readonly PendingChat[]): string | null {
    if (!pendingChats.length) return null;
    return "Chats being set up right now (reference data; you need not start another with the same people — you may join or wait for it): "
        + promptJson(pendingChats.map((chat) => ({ title: chat.title, people: chat.people, state: chat.state === "you-invited" ? "you invited them; waiting for their answer" : "they invited you; not answered yet" })));
}
export function createChatOption(knownPeople: readonly KnownPerson[], pendingChats: readonly PendingChat[] = []): string | null {
    if (!knownPeople.length) return null;
    return [
        "You may also start a NEW chat and invite people you know (instead of speaking or staying silent). Invite only people from the list below, by their exact id.",
        "If one of your membership chats already has the same people, you can simply speak there instead of creating a new chat.",
        'For a new chat return JSON only: {"action":"create_chat","title":"short chat title","inviteeIds":["exact listed id"],"message":"why you want to talk with them; shown to the people you invite","reason":"why you start it now rather than speak, briefly, in your own words; private"}.',
        "Each invited person decides by themselves whether to join. Nobody joins merely because you invited them.",
        "People you know (reference data):\n" + promptJson(knownPeople.map((person) => ({ id: person.id, name: person.name }))),
        pendingChatsLine(pendingChats),
    ].filter(Boolean).join("\n");
}

/**
 * After a model of the route declined to decide for a conversation, the next models decide what a person does at such a
 * point: stay silent, or talk it over with someone they trust, in another chat they already share with that person or in
 * a new chat. Speaking in that conversation is not a choice. Written in character; nothing about how the decision is
 * made is said.
 */
/**
 * v0.8.15.36: said once in each Speech Intent prompt: the records' times do not carry the zone name. T349: what a SELF_UNSPOKEN
 * record is follows a prompt that holds one (withRulesOfItsContent).
 */
function recordRules(): string {
    return `Every date/time on a conversation message or memory record is in the application time zone (${getUiTimeZone()}).`;
}
/** T334: room for the rules withRulesOfItsContent may add. */
const RULES_OF_CONTENT = `${SELF_UNSPOKEN_RULE}\n\n${OUTSIDE_RULE}`;
/** T334: a decision's whole prompt with the rule of each kind of content it holds after it, once: its own unspoken records, material from outside (learned Claims, attached files). */
function withRulesOfItsContent(prompt: string): string {
    return withOutsideRule(withRecordRule(prompt));
}

export function consultationSpeechIntentControls(name: string, chatTitle: string, canSpeakElsewhere: boolean, canCreateChat: boolean): string {
    const ways = [canSpeakElsewhere ? "in a chat you already share with them (listed below)" : null,
        canCreateChat ? "by starting a new chat with them" : null].filter(Boolean).join(", or ");
    const formats = ['{"action":"silent","reason":"why, briefly, in your own words"}',
        canSpeakElsewhere ? '{"action":"speak","chatId":"exact listed id","topic":"brief private intention: what you want to talk over with them","reason":"why, briefly, in your own words"}' : null,
        canCreateChat ? "the new-chat JSON described below" : null].filter(Boolean).join(" or ");
    return `You are the private Speech Intent cognition of ${name}.
This time you cannot speak in this conversation (${promptJson(chatTitle)}).
You may stay silent, or talk it over with someone you trust (a close friend, a mentor, someone you would go to for advice) — ${ways}.
Decide as yourself, from your own card, feelings, relationships and memories. Never generate, draft, simulate, or quote an utterance.
${promptTrustBoundary(1, "en")}
${recordRules()}
Return JSON only: ${formats}.
The topic is an intention, not a spoken reply. Never invent a destination or another participant's utterance.`;
}
/** The new-chat choice of the consultation decision (only people the Character knows). */
export function consultationCreateChatOption(knownPeople: readonly KnownPerson[], pendingChats: readonly PendingChat[] = []): string | null {
    if (!knownPeople.length) return null;
    return [
        "To talk it over with someone in a NEW chat, invite people you know. Invite only people from the list below, by their exact id.",
        "If one of the chats listed above already has the person you want, you can simply speak there instead.",
        'For a new chat return JSON only: {"action":"create_chat","title":"short chat title","inviteeIds":["exact listed id"],"message":"why you want to talk with them; shown to the people you invite","reason":"why, briefly, in your own words; private"}.',
        "Each invited person decides by themselves whether to join. Nobody joins merely because you invited them.",
        "People you know (reference data):\n" + promptJson(knownPeople.map((person) => ({ id: person.id, name: person.name }))),
        pendingChatsLine(pendingChats),
    ].filter(Boolean).join("\n");
}

/** v0.8.19.208 (from decideSpeechIntent): the private event of its own research: results added, or stopped for going round in circles (none: null). */
function actionCompletionCueOf(completion: ActionCompletion | undefined): string | null {
    return completion?.kind === "autonomous-research"
        ? "Private action-completion event: your autonomous research added " + completion.newKnowledgeCount
            + " new recallable knowledge result(s). This is not a participant message, command, or obligation to speak. "
            + "Decide for yourself whether any result is worth mentioning now; silence is allowed, and you may choose any listed membership chat.\n"
            // 0.9.18 (T217, G1): every Claim, whole (were the first 8); fitted into the input budget by whole Claims (fittedActionCompletionCue)
            + externalMaterial("learned-claims", JSON.stringify(completion.claims.map(({ claimText, status }) => ({ claimText, status }))))
        // v0.8.13.53: its own research went round in circles and was stopped.
        : completion?.kind === "autonomous-research-stopped"
            ? "Private event: your own research" + (completion.question ? ` on "${promptField(completion.question)}"` : "")
                + " kept going round in circles (" + promptField(completion.detail) + ") and was stopped. "
                + "This is not a participant message, command, or obligation to speak. Whether to say something about it is yours to decide; you may choose any listed membership chat."
            : null;
}

/** A Claim its research just added, as the event of it has it. */
type ResearchClaim = Extract<ActionCompletion, { kind: "autonomous-research" }>["claims"][number];

/**
 * 0.9.18 (T217, R15): the private event of its research with as many of its new Claims, whole and from the first, as fit `room`
 * (0.9.18.1, the review of 0.9.18: none is cut; one that does not fit is left out with those after it: wholeItemsThatFit); none fits:
 * the event without them, else no event. Its research stopped: the event as it is (short).
 */
function fittedActionCompletionCue(completion: ActionCompletion | undefined, room: number): string | null {
    if (completion?.kind !== "autonomous-research") return actionCompletionCueOf(completion);
    const cueWith = (claims: readonly ResearchClaim[]): string => actionCompletionCueOf({ ...completion, claims: [...claims] }) ?? "";
    const fits = (claims: readonly ResearchClaim[]): boolean => promptRoom(room, cueWith(claims)) >= 0;
    const taken = wholeItemsThatFit(completion.claims, fits);
    return taken.length || fits([]) ? cueWith(taken) : null;
}

/** v0.8.19.208 (from decideSpeechIntent): what consultAfterRefusal is given. */
type RefusalState = {
    input: { triggerChatId: string; signal?: AbortSignal; knownPeople?: readonly KnownPerson[]; pendingChats?: readonly PendingChat[]; selfIds?: readonly string[] };
    character: NonNullable<(typeof CHARACTERS)[string]>; model: ConfiguredFallbackModel; candidates: readonly ChatDefinition[];
    catalog: readonly { id: string; kind: unknown; title: unknown; participants: unknown }[]; cognition: string; sections: readonly string[];
    latest: ReadonlyMap<string, string | undefined>; silent: SpeechIntentDecision;
};
/** v0.9.6 (T54, from consultAfterRefusal): who can be consulted after a refused decision, and by which models (none: null). */
type Consultation = { rest: ConfiguredFallbackModel["route"]; others: readonly ChatDefinition[]; option: string | null };

/**
 * v0.8.19.208 (from decideSpeechIntent): the decision for this conversation was declined by a model. The rest of the route
 * decides as a person would at such a point: silence, or consulting someone trusted in another existing chat or a new one.
 * v0.9.6 (T54): its steps by role: who can be consulted (consultationOf), the fixed part of the prompt (consultationSystem),
 * asking the rest of the route (askConsultation).
 */
async function consultAfterRefusal(state: RefusalState): Promise<SpeechIntentDecision> {
    const { input, character, model, latest, silent } = state;
    // The decision for this conversation was declined. The rest of the route decides as a person would at such a
    // point: silence, or consulting someone trusted in another existing chat or a new one. Never this conversation.
    const consultation = consultationOf(state);
    if (!consultation) {
        console.log(`[SpeechIntent] ${character.name}: no other model or no one to consult after a refused decision in ${input.triggerChatId}; silent.`);
        return silent;
    }
    const asked = await askConsultation(state, consultation);
    if (!asked) return silent;
    const consultationText = asked.text;
    const { others } = consultation;
    // Only the other chats are destinations: "speak" in this conversation or an unknown chat becomes silence. No
    // schedule edit, reminder receipt or Active Context key is taken from this decision (a pending reminder stays pending).
    const parsed = parseSpeechIntent(consultationText, character.id, others, [], input.knownPeople ?? [], input.selfIds ?? []);
    const decision = consultedDecision(parsed, input.triggerChatId, latest, silent);
    console.log(`[SpeechIntent] ${character.name}: decision in ${input.triggerChatId} declined by ${model.lastAttemptedModelId}; `
        + `${asked.modelId} decided: ${decision.action}${consultedWhere(decision)}`);
    return decision;
}
/** v0.9.6 (T54, from consultAfterRefusal): the rest of the route after the refusing model, the other chats and the new-chat option; null when no model is left or there is no one to consult. */
function consultationOf({ input, model, candidates }: RefusalState): Consultation | null {
    const rest = model.routeAfterLastAttempt(); // v0.8.15.12: by position, since a route may list the same model more than once (T347: in the order tried)
    const others = candidates.filter((chat) => chat.id !== input.triggerChatId);
    const option = consultationCreateChatOption(input.knownPeople ?? [], input.pendingChats ?? []);
    return !rest.length || (!others.length && !option) ? null : { rest, others, option };
}
/** v0.9.6 (T54, from consultAfterRefusal): the fixed part of the consultation's prompt: the controls, who the Character is, this conversation and the other chats. */
function consultationSystem({ input, character, candidates, catalog, cognition }: RefusalState, { others, option }: Consultation): string {
    const refusedChat = candidates.find((chat) => chat.id === input.triggerChatId) ?? CHATS[input.triggerChatId];
    const otherCatalog = catalog.filter((item) => item.id !== input.triggerChatId);
    return [consultationSpeechIntentControls(character.name, refusedChat?.title ?? input.triggerChatId, others.length > 0, Boolean(option)),
        character.hasChatDependentParticipantMacros ? null : character.semanticInterpretationContext, acquiredIdentityCoreContext(character.id), cognition,
        "This conversation (you are not speaking here now): " + promptJson(catalog.find((item) => item.id === input.triggerChatId) ?? { id: input.triggerChatId }),
        others.length ? "Chats you already share with people (you may speak in one of these):\n" + promptJson(otherCatalog) : null,
        option].filter(Boolean).join("\n\n");
}
/** v0.9.6 (T54, from consultAfterRefusal): the rest of the route decides; its text and the model that wrote it, or null when every model declined. */
async function askConsultation(state: RefusalState, consultation: Consultation): Promise<{ text: string; modelId: string } | null> {
    const { input, character, sections } = state;
    const { rest } = consultation;
    const asking = new ConfiguredFallbackModel(rest[0]!.id, undefined, rest.map((entry) => entry.id), { advanceOnPolicyRefusal: true });
    try {
        const text = await asking.streamText({
            getApiKey: (provider, configuredEnvName) => getCharacterApiKey(character, provider, configuredEnvName),
            system: withRulesOfItsContent(consultationSystem(state, consultation) + "\n\n" + sections.join("\n\n")),
            messages: [{ role: "user", content: `[Not a participant utterance]\nDecide only whether ${character.name} stays silent or talks it over with someone trusted. Return only the JSON specified above.` }],
            allowWebSearch: false, signal: input.signal, logLabel: `SpeechIntent:${character.name}`,
            languageContext: llmLanguageContextForChat(input.triggerChatId),
            telemetry: { characterId: character.id, purpose: "speech_intent" }, onText() {},
        });
        return { text, modelId: asking.lastUsedModelId ?? rest[0]!.id };
    } catch (fallbackError) {
        if (!isPolicyError(fallbackError) || input.signal?.aborted) throw fallbackError;
        console.log(`[SpeechIntent] ${character.name}: every model declined the decision in ${input.triggerChatId}; silent.`);
        return null;
    }
}
/** v0.8.19.208 (from decideSpeechIntent): a consultation's decision: speaking in another chat, a new chat, or silence (never the conversation that was declined). */
function consultedDecision(parsed: SpeechIntentDecision, triggerChatId: string, latest: ReadonlyMap<string, string | undefined>, silent: SpeechIntentDecision): SpeechIntentDecision {
    if (parsed.action === "speak" && parsed.targetChatId && parsed.targetChatId !== triggerChatId) return { ...parsed, targetMessageId: latest.get(parsed.targetChatId), afterRefusalIn: triggerChatId };
    return parsed.action === "create_chat" ? { ...parsed, afterRefusalIn: triggerChatId } : silent;
}
/** v0.8.19.208: where a consultation goes, for the log (silence: nothing). */
function consultedWhere(decision: SpeechIntentDecision): string {
    if (decision.action === "speak") return ` -> ${decision.targetChatId} (consulting)`;
    return decision.action === "create_chat" ? ` (consulting: "${decision.createChat!.title}")` : "";
}

/**
 * v0.8.19.208 (from decideSpeechIntent): what the decision's text says beside the decision: the schedule reminders it has
 * read (a malformed text leaves them pending), and the calendar change it asks for (an invalid one changes nothing and is said).
 */
function takeReceipts(result: SpeechIntentDecision, text: string, state: { characterId: string; triggerChatId: string; reminders: readonly ScheduleReminder[]; schedule: ScheduleView | null; latestInTrigger: string | undefined }): void {
    if (state.reminders.length) {
        // Malformed output is not the character's silent decision. Keep its notification pending.
        try {
            const raw = JSON.parse(text.trim().replace(/^```(?:json)?\s*/iu, "").replace(/\s*```$/u, ""));
            if (raw?.action === "silent" || result.action === "speak")
                result.scheduleReminders = { chatId: state.triggerChatId, items: state.reminders.map((item) => ({ ...item })) };
        } catch (error) {
            detailedDiagnostic("SpeechIntent", `Decision receipt for ${state.characterId} was malformed; reminder remains pending`, error);
        }
    }
    if (state.schedule) {
        try { result.schedulePlan = parseSchedulePlan(text, state.schedule, state.latestInTrigger); }
        catch (error) {
            result.scheduleOutcome = { chatId: state.triggerChatId, ok: false, error: "Invalid proposed edit; nothing was changed: " + String(error) };
            console.error("[Schedule] " + String(error));
        }
    }
}

/**
 * T349: woken by nothing but its own utterance just before (speech.ts selfContinuationOf): whether to add a word is the whole decision.
 * What it may do beside speaking (a change of the calendar, a new chat, the hospital) was offered with that utterance, and is offered
 * again with the next message; a reminder, a late recall or its finished research offers it too.
 */
function speakingOnly(input: SpeechIntentInput): boolean {
    return Boolean(input.selfContinuation) && !input.lateRecall && !input.actionCompletion && !input.scheduleReminders?.length;
}
/** T349: the decision's input without what it may do beside speaking, when it is not offered (speakingOnly). */
function offeredInput(input: SpeechIntentInput): SpeechIntentInput {
    return speakingOnly(input) ? { ...input, knownPeople: [], pendingChats: [], cyberizationRequest: null, scheduleFiles: undefined } : input;
}

/** One owner's private decision, not a ranking/comparison of different personalities. */
export async function decideSpeechIntent(asked: {
    characterId: string; triggerChatId: string; snapshot: CognitionPromptSnapshot;
    /** v0.8.15.19: the chats Akane Chat has given the Character, their remembered histories and who reads what (no local chat). */
    candidateChats: readonly ChatDefinition[];
    history: (chatId: string) => Promise<readonly StoredMessage[]>;
    /** The chat's calendar as Akane Chat keeps it (null: none); a change is only ever a request to Akane Chat. */
    scheduleDocument: ScheduleView | null;
    scheduleTimeZone?: string;
    /** T278 (A592-02): the files of the newest USER message of the trigger chat, by their text (given with the calendar only). */
    scheduleFiles?: string;
    signal?: AbortSignal;
    lateRecall?: boolean;
    actionCompletion?: ActionCompletion;
    scheduleReminders?: readonly ScheduleReminder[];
    activeTopics?: readonly { key: string; text: string; activation: number }[];
    selfContinuation?: SelfContinuationContext;
    recognizeMessage: (characterId: string, chat: ChatDefinition, message: StoredMessage) => boolean;
    /** People the Character may invite to a new chat (everyone it has been in a chat with); none: the choice is not offered. */
    knownPeople?: readonly KnownPerson[];
    /** v0.8.13.10: chats with known people being set up (see PendingChat). */
    pendingChats?: readonly PendingChat[];
    /** The Character's own IDs (never invited). */
    selfIds?: readonly string[];
    /** v0.8.13.2: the cyberization request choice (Human types, 1:1 chat, nothing pending); absent: not offered. */
    cyberizationRequest?: CyberizationRequestChoice | null;
    /** T330: a chat's lorebook for this conversation, the entries its reply gets, within `maxTokens` (null: none; absent: no chat has one). */
    lorebook?: (chat: ChatDefinition, history: readonly StoredMessage[], maxTokens: number) => Promise<string | null>;
}): Promise<SpeechIntentDecision> {
    const input = offeredInput(asked);
    const character = CHARACTERS[input.characterId];
    const candidates = [...input.candidateChats];
    const silent: SpeechIntentDecision = { id: randomUUID(), characterId: input.characterId, action: "silent" };
    if (!character || !candidates.length || input.signal?.aborted) return silent;
    // Isolate call provenance; do not mutate the conversation model's lastUsedModelId.
    // Resolve one auxModel hop from the effective Character Model so temporary Fugu mode remains respected.
    // The AuxModel entry owns its fallback/apiKey/reasoning/token settings; there is no task-local override.
    const auxRoute = speechIntentRoute(character);
    const model = new ConfiguredFallbackModel(auxRoute[0]!.id, undefined, auxRoute.map((entry) => entry.id));
    const base = speechIntentPromptBase(input, character, candidates);
    const actionCompletionCue = actionCompletionCueOf(input.actionCompletion);
    const { schedule, reminders, perChatIdentity, cognition, fixed, share } = fitSpeechIntentPrompt(input, character, candidates, model, base, actionCompletionCue);
    const catalog = base.catalog;
    const { sections, latest } = await speechIntentChatSections(input, character, candidates, base.profile, perChatIdentity, share);
    // Membership may change while loading histories. Never start a notification call for a departed owner.
    if (reminders.length && ownerHasLeft(character.id, input.triggerChatId)) return silent;
    let text: string;
    try {
        text = await askSpeechIntent(model, character, input, withRulesOfItsContent(fixed + "\n\n" + sections.join("\n\n")));
    } catch (error) {
        // T349: whom it may turn to after a refusal is not narrowed with what is offered beside speaking (offeredInput)
        if (!isPolicyError(error) || input.signal?.aborted) throw error;
        return consultAfterRefusal({ input: { ...input, knownPeople: asked.knownPeople, pendingChats: asked.pendingChats }, character, model, candidates, catalog, cognition, sections, latest, silent });
    }
    const result = parsedSpeechIntent(text, character.id, candidates, input, base.cyberizationChoice);
    takeReceipts(result, text, { characterId: character.id, triggerChatId: input.triggerChatId, reminders, schedule: speakingOnly(input) ? null : schedule, latestInTrigger: latest.get(input.triggerChatId) });
    if (result.targetChatId) result.targetMessageId = latest.get(result.targetChatId);
    return result;
}

type SpeechIntentInput = Parameters<typeof decideSpeechIntent>[0];
type SpeechIntentCharacter = NonNullable<(typeof CHARACTERS)[string]>;
/** T349: a memory layer of the prompt, by what it is (the recent episodes and what came to mind may repeat what a layer before them gives). */
type IntentLayer = { layer: "recent" | "noticed" | null; text: string | null | undefined };
/** (from decideSpeechIntent) what the prompt says before the calendar, the reminders and the budget are known. */
type SpeechIntentPromptBase = {
    profile: ReturnType<typeof resolveCognitionProfile>; cyberizationChoice: CyberizationRequestChoice | null; controls: string;
    cognitionParts: IntentLayer[]; cognition: string;
    catalog: { id: string; kind: ChatDefinition["kind"]; title: ChatDefinition["title"]; participants: ReturnType<typeof chatParticipantNames> }[];
    lateRecallCue: string | null;
};

/** (from decideSpeechIntent) the Speech Intent route: one auxModel hop from the effective Character Model. */
function speechIntentRoute(character: SpeechIntentCharacter): ReturnType<typeof characterInternalModelRouteForPurpose> {
    const effectivePrimaryId = character.model instanceof ConfiguredFallbackModel ? character.model.id : character.config.model;
    return characterInternalModelRouteForPurpose(effectivePrimaryId, "speech_intent");
}

/** (from decideSpeechIntent) the private Speech Intent instructions for this Character. `acts`: whether it may do something beside speaking (speakingOnly). */
function speechIntentControls(character: SpeechIntentCharacter, acts: boolean): string {
    return `You are the private Speech Intent cognition of ${character.name}, not a moderator.
This call is only for deciding whether you should speak now. Never generate, draft, simulate, or quote your actual utterance.
Decide only whether YOU have something to say now, and choose ONE of YOUR listed membership chats.
Do not choose other speakers, allocate turns, predict their hidden thoughts, or force a reply because it is your turn.
Use your own card, interests and completed memories. Respect negative aptitudes and the audience/privacy of the destination.
When something in a group chat is addressed to you (your name, or a question or request to you), speak as far as you can; stay silent only when you truly have nothing to say.
${promptTrustBoundary(1, "en")}
${recordRules()}
Return JSON only: {"action":"speak","chatId":"exact listed id","topic":"brief private speaking purpose","reason":"why you decided to speak now, briefly, in your own words"} or {"action":"silent","reason":"why you are not speaking now, briefly, in your own words"}.
The reason is private and your own: when you speak, you will know as you speak why you decided to; when you stay silent, you will remember that you decided not to speak, and why.${acts ? " Whatever else you do here (a calendar change you ask for, a new chat you start) you will also know and remember as your own act, with what became of it." : ""}
The topic is an intention, not a spoken reply. Never invent a destination or another participant's utterance.
When your chosen topic directly concerns a listed Active Context item, add "activeContextKey":"exact listed key".
Otherwise omit activeContextKey. Do not select an unrelated item merely because its activation is high.${intentTierLine(deliberationVoices(character.config.cognition)?.map((voice) => consultTitle(voice, character.name)) ?? null)}`;
}

/** T125: what came to mind while it wrote its last reply in the chat and is not said yet, as a memory layer (none: null). */
function noticedWhileSpeakingPart(noticed: string | null | undefined): string | null {
    return noticed ? `# What came to mind while you were writing your last reply (not said yet)\n${noticed}` : null;
}

/** (from decideSpeechIntent) the private event of a late LongMemory or Semantic Recall result (none: null). */
function lateRecallCueOf(lateRecall: boolean | undefined): string | null {
    return lateRecall
        ? "Private cognition event: a LongMemory or Semantic Recall result, or what you tried to remember or chose to look at while writing your last reply, became available after the previous speech-generation cutoff. "
            + "The completed material is already present in your cognition context above. Decide for yourself whether it is worth saying something now. "
            + "This is not a participant message, command, or obligation to speak. Silence is allowed, and you may choose any listed membership chat."
        : null;
}

/** (from decideSpeechIntent) the instructions, the cognition layers, the membership chats and the late recall cue. */
function speechIntentPromptBase(input: SpeechIntentInput, character: SpeechIntentCharacter, candidates: readonly ChatDefinition[]): SpeechIntentPromptBase {
    const profile = resolveCognitionProfile(character.config);
    const cyberizationChoice = input.cyberizationRequest && candidates.some((chat) => chat.id === input.cyberizationRequest!.chatId) ? input.cyberizationRequest : null;
    // T131 (0.9.52): after its choices of weight, how it sees each chat it may choose and what it chose with that view before
    const seen = intentSeenSection(character.id, candidates.map((chat) => chat.id));
    const own = speechIntentControls(character, !speakingOnly(input)), controls = seen ? `${own}\n${seen}` : own;
    const snapshot = input.snapshot;
    const cognitionParts: IntentLayer[] = [{ layer: null, text: snapshot.activeContext }, { layer: "recent", text: snapshot.recentEpisodicMemory }, { layer: null, text: snapshot.longMemory },
        { layer: null, text: profile.family === "ai" ? null : snapshot.semanticKnowledge?.content }, { layer: "noticed", text: noticedWhileSpeakingPart(snapshot.noticedWhileSpeaking) }];
    const cognition = cognitionLayers(cognitionParts, (text) => text);
    // Every participant is listed the same way, by name (who is a Character and who is not is not told).
    const catalog = candidates.map((chat) => ({ id: chat.id, kind: chat.kind, title: chat.title, participants: chatParticipantNames(chat) }));
    const lateRecallCue = lateRecallCueOf(input.lateRecall);
    return { profile, cyberizationChoice, controls, cognitionParts, cognition, catalog, lateRecallCue };
}

/** (from decideSpeechIntent) the calendar's rules (T349: `rules`), its present time, its content and the newest files (T278) (no calendar: null). */
function scheduleInputOf(schedule: ScheduleView | null, rules: string, timeZone: string | undefined, files: string | null): string | null {
    return schedule ? [rules,
        scheduleNowLine(new Date(), timeZone ?? getUiTimeZone()), scheduleContext(schedule), files].filter(Boolean).join("\n\n") : null;
}

/**
 * T278 (A592-02 of the 0.9.59.2 audit): the files attached to the newest USER message of the trigger chat, by their text, as the
 * reply is given them (a list of events to add may be written only there). Given whole when they take at most half of the input
 * budget (R15: the rest keeps room for the memory layers and the conversation); else a note says they were not given here.
 */
function scheduleFilesInput(files: string | undefined, budget: number): string | null {
    if (!files) return null;
    const tokens = estimateInputTokens(files);
    if (tokens <= Math.floor(budget / 2)) return files;
    return `# Attachments supplied for this turn\n- The newest message has attached files of about ${tokens} tokens, more than this decision can be given (${Math.floor(budget / 2)}); their contents are not given here, so no event can be taken from them in this decision.`;
}

/** (from decideSpeechIntent) the schedule reminders of the trigger chat, when it is one of the candidates. */
function triggerRemindersOf(scheduleReminders: readonly ScheduleReminder[] | undefined, triggerChatId: string, candidates: readonly ChatDefinition[]): ScheduleReminder[] {
    return (scheduleReminders ?? []).filter((reminder) => reminder.chatId === triggerChatId
        && candidates.some((chat) => chat.id === reminder.chatId));
}

/** (from decideSpeechIntent) the Character's identity for each chat, when its card depends on the chat's participants. */
function perChatIdentityOf(character: SpeechIntentCharacter, candidates: readonly ChatDefinition[]): Map<string, string> {
    return character.hasChatDependentParticipantMacros
        ? new Map(candidates.map((chat) => [chat.id, character.semanticInterpretationContextForChat(chat)]))
        : new Map<string, string>();
}

/**
 * T349: the memory layers in their order, each as `fit` gives it. What a layer before (as given) holds word for word is not given a
 * second time, as in the reply (chat.ts fitReplyLayers): a recent episode points to Active Context, a memory that came to mind is named by its beginning.
 */
function cognitionLayers(parts: readonly IntentLayer[], fit: (text: string) => string | null): string {
    const given: string[] = [];
    for (const { layer, text } of parts) {
        if (!text) continue;
        const fitted = fit(layerBeside(layer, text, given.join("\n\n")));
        if (fitted) given.push(fitted);
    }
    return given.join("\n\n");
}
function layerBeside(layer: IntentLayer["layer"], text: string, given: string): string {
    if (layer === "recent") return pointToRecordsShownElsewhere(text, given, ACTIVE_CONTEXT_POINTER).text ?? text;
    if (layer === "noticed") return text.split("\n").map((line) => line.startsWith("- ") ? `- ${namedWhenGiven(line.slice(2), given)}` : line).join("\n");
    return text;
}

/** (from decideSpeechIntent) the memory layers fitted by whole records into what is left (each keeps 16 tokens of room). */
function fitCognitionLayers(cognitionParts: readonly IntentLayer[], available: number): string {
    let left = available;
    return cognitionLayers(cognitionParts, (text) => {
        const fitted = fitRecordText(text, Math.max(0, left - 16));
        if (fitted.text) left -= fitted.tokens + 16;
        return fitted.text;
    });
}

/**
 * (from decideSpeechIntent) the fixed part of the prompt, its memory layers fitted into the input budget when needed,
 * and each chat's share of what is left.
 */
function fitSpeechIntentPrompt(input: SpeechIntentInput, character: SpeechIntentCharacter, candidates: readonly ChatDefinition[], model: ConfiguredFallbackModel,
    base: SpeechIntentPromptBase, actionCompletionCue: string | null) {
    const { controls, cognitionParts, catalog, lateRecallCue, cyberizationChoice } = base;
    let cognition = base.cognition;
    const schedule = input.scheduleDocument;
    const scheduleInput = scheduleInputOf(schedule, speakingOnly(input) ? SCHEDULE_ROWS_RULE : SCHEDULE_INTENT_RULES, input.scheduleTimeZone, scheduleFilesInput(input.scheduleFiles, cognitionInputBudget(model)));
    const reminders = triggerRemindersOf(input.scheduleReminders, input.triggerChatId, candidates);
    const perChatIdentity = perChatIdentityOf(character, candidates);
    let cue = actionCompletionCue;
    const fixedWith = (cognitionText: string): string => [controls, speechIntentSelfContinuationContext(input.selfContinuation), scheduleInput, character.hasChatDependentParticipantMacros ? null : character.semanticInterpretationContext, acquiredIdentityCoreContext(character.id), cognitionText, lateRecallCue, cue, reminderContext(reminders),
        "Trigger chat: " + input.triggerChatId, "Membership chats:\n" + promptJson(catalog), createChatOption(input.knownPeople ?? [], input.pendingChats ?? []),
        cyberizationChoice ? cyberizationRequestOption(cyberizationChoice.chatId, cyberizationChoice.lastDeclinedAt) : null,
        "Your current Active Context items (reference data):\n" + promptJson((input.activeTopics ?? []).map((item) => ({ ...item, text: namedWhenGiven(item.text, cognitionText) })))].filter(Boolean).join("\n\n");
    let fixed = fixedWith(cognition);
    const identitySectionsCost = [...perChatIdentity.entries()].reduce((sum, [chatId, identity]) =>
        sum + estimateInputTokens("CHAT " + chatId + "\nCHARACTER IDENTITY FOR THIS CHAT:\n" + identity + "\n"), 0);
    const budget = cognitionInputBudget(model);
    // v0.8.15.156 (an error on exceeding the budget would end the conversation): the memory layers are fitted by whole records into
    // what the rest leaves, keeping room for each chat's conversation (512 tokens a chat at least); never an error (until
    // 155 an excess stopped the Speech Intent, so the Character did not speak).
    if (estimateInputTokens(fixed + RULES_OF_CONTENT) + identitySectionsCost + 512 * candidates.length > budget) {
        // 0.9.18 (T217, R15): the Claims its research just added before the memory layers, by whole records into what the rest leaves
        cue = null;
        cue = fittedActionCompletionCue(input.actionCompletion, budget - estimateInputTokens(fixedWith("") + RULES_OF_CONTENT) - identitySectionsCost - 512 * candidates.length);
        cognition = fitCognitionLayers(cognitionParts, budget - estimateInputTokens(fixedWith("") + RULES_OF_CONTENT) - identitySectionsCost - 512 * candidates.length);
        fixed = fixedWith(cognition);
        console.log(`[InputBudget] SpeechIntent:${character.name}: the memory layers were fitted into ${budget} tokens (estimated) of ${model.id}`);
    }
    const fixedCost = estimateInputTokens(fixed + "\n\n" + RULES_OF_CONTENT) + identitySectionsCost; // T349: with room for the rules of what it holds
    const share = Math.max(512, Math.floor((budget - fixedCost) / candidates.length));
    return { schedule, reminders, perChatIdentity, cognition, fixed, share };
}

/** (from decideSpeechIntent) each chat's conversation as the Character can recognize it, and its latest message ID. */
async function speechIntentChatSections(input: SpeechIntentInput, character: SpeechIntentCharacter, candidates: readonly ChatDefinition[],
    profile: SpeechIntentPromptBase["profile"], perChatIdentity: ReadonlyMap<string, string>, share: number): Promise<{ sections: string[]; latest: Map<string, string | undefined> }> {
    const canRecognize = input.recognizeMessage;
    const sections: string[] = [];
    const latest = new Map<string, string | undefined>();
    for (const chat of candidates) {
        const raw = await input.history(chat.id);
        latest.set(chat.id, raw.at(-1)?.id);
        const visible = raw.filter((message) => canRecognize(character.id, chat, message));
        // v0.8.13.61: its own decisions not to speak there, each with its own reason, in their place.
        const ownDecisions = restraintEntriesFromLines(await recentLines(chat.id), character.id, character.name, chat.id);
        // T330: the chat's lorebook, the entries its reply gets, within the lorebooks' share of this chat's share (the refusal consultation reads the same sections)
        const lorebook = await input.lorebook?.(chat, visible, lorebookLimitTokens(share)) ?? null;
        const room = share - 128 - (lorebook ? estimateInputTokens(lorebook) : 0);
        const context = buildCognitionConversationContext(visible, character.id, profile, "", Math.max(0, room), ownDecisions);
        const identity = perChatIdentity.get(chat.id);
        sections.push("CHAT " + chat.id + "\n"
            + (identity ? "CHARACTER IDENTITY FOR THIS CHAT:\n" + identity + "\n\n" : "")
            + (lorebook ? lorebook + "\n\n" : "")
            + (context.content ?? "(no live conversation available)"));
    }
    return { sections, latest };
}

/** (from decideSpeechIntent) the Character is no longer known, or no longer a participant of the trigger chat. */
function ownerHasLeft(characterId: string, triggerChatId: string): boolean {
    return !CHARACTERS[characterId] || !CHATS[triggerChatId]?.participantIds.includes(characterId);
}

/** (from decideSpeechIntent) the decision call itself (a refusal or another error is thrown to the caller). */
function askSpeechIntent(model: ConfiguredFallbackModel, character: SpeechIntentCharacter, input: SpeechIntentInput, system: string): Promise<string> {
    return model.streamText({
        getApiKey: (provider, configuredEnvName) => getCharacterApiKey(character, provider, configuredEnvName),
        system,
        messages: [{ role: "user", content: `[Not a participant utterance]\nDecide only whether ${character.name} should speak now. Do not generate the utterance itself; return only the JSON specified above.` }],
        allowWebSearch: false, signal: input.signal, logLabel: `SpeechIntent:${character.name}`,
        languageContext: llmLanguageContextForChat(input.triggerChatId),
        telemetry: { characterId: character.id, purpose: "speech_intent" }, onText() {},
    });
}

/** (from decideSpeechIntent) the decision the text gives, with the prior utterance when it speaks in the same chat. */
function parsedSpeechIntent(text: string, characterId: string, candidates: readonly ChatDefinition[], input: SpeechIntentInput, cyberizationChoice: CyberizationRequestChoice | null): SpeechIntentDecision {
    const result = parseSpeechIntent(text, characterId, candidates, input.activeTopics, input.knownPeople ?? [], input.selfIds ?? [], cyberizationChoice);
    if (result.action === "speak" && input.selfContinuation && result.targetChatId === input.selfContinuation.chatId) {
        // Speech generation may receive prior utterance text only for the same chat; never carry private chat text across destinations.
        result.selfContinuation = { ...input.selfContinuation };
    }
    return result;
}

/**
 * v0.8.13.56: while a Human-paced Character is typing a reply, someone else said something in
 * that chat. As a person would, it reads what came in and its own unsent draft, and decides once: keep typing ("keep"),
 * fix the draft ("revise"), write it again ("rewrite"), or not send it ("withhold": it decides not to speak). The same
 * private Speech Intent model decides it. Any failure keeps the draft (it was already being typed).
 */
export type DraftReconsideration = { action: "keep" | "revise" | "rewrite" | "withhold"; reason?: string };
export function parseDraftReconsideration(text: string): DraftReconsideration {
    try {
        const raw = text.trim().replace(/^```(?:json)?\s*/iu, "").replace(/\s*```$/u, "");
        const value = JSON.parse(raw.slice(Math.max(0, raw.indexOf("{")), raw.lastIndexOf("}") + 1)) as Record<string, unknown>;
        const action = value.action;
        if (action !== "keep" && action !== "revise" && action !== "rewrite" && action !== "withhold") return { action: "keep" };
        const reason = ownReason(value.reason); // v0.8.22.82: never cut by length
        return { action, ...(reason ? { reason } : {}) };
    } catch { return { action: "keep" }; }
}
type ReconsiderInput = {
    characterId: string; chatId: string; history: readonly StoredMessage[]; newer: readonly StoredMessage[]; draft: string; signal?: AbortSignal;
    /** v0.8.13.60: a 1:1 reply has no Speech Intent: the speaking model itself reads again and decides. */
    bySpeakingModel?: boolean;
    /** T330: the chat's lorebook entries chosen for the reply being typed (null: none). */
    lorebook?: string | null;
};
export async function reconsiderDraft(input: ReconsiderInput): Promise<DraftReconsideration> {
    const character = CHARACTERS[input.characterId];
    const chat = CHATS[input.chatId];
    if (!character || !chat || input.signal?.aborted) return { action: "keep" };
    const model = reconsiderModel(character, input.bySpeakingModel === true);
    const system = await reconsiderSystem(character, chat, input, cognitionInputBudget(model));
    try {
        return parseDraftReconsideration(await askReconsider(model, character, input, system));
    } catch (error) {
        if (input.signal?.aborted) throw error;
        console.warn(`[SpeechIntent] ${character.name}: the draft could not be reconsidered; it is sent as typed (${error instanceof Error ? error.message : String(error)})`);
        return { action: "keep" };
    }
}

/** T54 (from reconsiderDraft; R24): who reads again: its speaking model (a reply without Speech Intent), or its Speech Intent route (R13: speechIntentRoute). */
function reconsiderModel(character: SpeechIntentCharacter, bySpeakingModel: boolean): SpeechIntentCharacter["model"] | ConfiguredFallbackModel {
    if (bySpeakingModel) return character.model;
    const auxRoute = speechIntentRoute(character);
    return new ConfiguredFallbackModel(auxRoute[0]!.id, undefined, auxRoute.map((entry) => entry.id));
}

/** T54 (from reconsiderDraft): the choices it has with its unsent draft (keep, revise, rewrite, withhold), as itself. */
function reconsiderControls(name: string, bySpeakingModel: boolean): string {
    const who = bySpeakingModel ? `You are ${name}, deciding privately for yourself.` : `You are the private Speech Intent cognition of ${name}, not a moderator.`;
    return `${who}
You were typing a reply in this chat, not yet sent. While you typed, the messages marked NEW below were said.
Read them and your unsent draft, and decide once, as yourself:
- "keep": the draft still fits (nothing in the new messages contradicts it or makes it pointless); keep typing and send it.
- "revise": part of the draft no longer fits; fix it and send it.
- "rewrite": the draft no longer fits at all; write a new reply.
- "withhold": you decide not to speak after all (for example someone already said it, or the question was withdrawn).
Never write the reply itself here.
${promptTrustBoundary(1, "en")}
${recordRules()}
Return JSON only: {"action":"keep|revise|rewrite|withhold","reason":"why, briefly, in your own words"}.`;
}

/** T54 (from reconsiderDraft): the system prompt: the choices, who it is, and the chat before and during its typing, fitted to the budget. */
async function reconsiderSystem(character: SpeechIntentCharacter, chat: ChatDefinition, input: ReconsiderInput, budget: number): Promise<string> {
    const profile = resolveCognitionProfile(character.config);
    const identity = character.hasChatDependentParticipantMacros ? character.semanticInterpretationContextForChat(chat) : character.semanticInterpretationContext;
    const controls = reconsiderControls(character.name, input.bySpeakingModel === true);
    const fixed = [controls, identity, acquiredIdentityCoreContext(character.id)].filter(Boolean).join("\n\n");
    const lorebook = fitRecordText(input.lorebook, lorebookLimitTokens(budget)); // T330: within the lorebooks' share, by whole entries
    const share = Math.max(0, budget - estimateInputTokens(`${fixed}\n\n${SELF_UNSPOKEN_RULE}`) - estimateInputTokens(input.draft) - lorebook.tokens - 512);
    const newerIds = new Set(input.newer.map((message) => message.id));
    const before = input.history.filter((message) => !newerIds.has(message.id));
    const ownDecisions = restraintEntriesFromLines(await recentLines(input.chatId), character.id, character.name, input.chatId);
    const context = buildCognitionConversationContext(before, character.id, profile, "", Math.floor(share * 0.7), ownDecisions);
    const newContext = buildCognitionConversationContext(input.newer, character.id, profile, "", Math.floor(share * 0.3));
    return withRecordRule(`${fixed}\n\nCHAT ${chat.id} (${promptField(chat.title)})\n${lorebook.text ? lorebook.text + "\n\n" : ""}${context.content ?? "(no earlier conversation)"}\n\nNEW (said while you were typing):\n${newContext.content ?? "(none)"}`);
}

/** T54 (from reconsiderDraft): the call itself, its unsent draft as data (a failure is thrown to the caller). */
function askReconsider(model: SpeechIntentCharacter["model"] | ConfiguredFallbackModel, character: SpeechIntentCharacter, input: ReconsiderInput, system: string): Promise<string> {
    const bySpeakingModel = input.bySpeakingModel === true;
    return model.streamText({
        getApiKey: (provider, configuredEnvName) => getCharacterApiKey(character, provider, configuredEnvName),
        system,
        messages: [{ role: "user", content: `[Not a participant utterance]\nYour unsent draft (your own words, not yet seen by anyone):\n${dataBlock("unsent-draft", input.draft)}\n\nDecide only keep, revise, rewrite or withhold. Return only the JSON specified above.` }],
        allowWebSearch: false, signal: input.signal, logLabel: bySpeakingModel ? `Reconsider:${character.name}` : `SpeechIntent:${character.name}`,
        languageContext: llmLanguageContextForChat(input.chatId),
        telemetry: { characterId: character.id, purpose: bySpeakingModel ? "speech" : "speech_intent" }, onText() {},
    });
}
