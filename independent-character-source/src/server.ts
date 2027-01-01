import type { ActionCompletion } from "./action-completion.ts";
import { buildCognitionDiagnostic } from "./cognition-diagnostics.ts";
import { ResearchRemarkStore } from "./research-remark.ts";
import { applyDirectMemoryEdits } from "./memory-edits.ts";
import { editsAppliedRecord, loadChatEdits, pendingChatEdits } from "./chat-edits.ts";
import { loadAcquiredIdentities, useAcquiredIdentityWhen } from "./acquired-identity.ts";
import { acquiredIdentityEnabled, semanticKnowledgeEnabled } from "./cognition.ts";
import { chooseDefaultCharacterModelId } from "./character-model-default.ts";
import { firstMessageGreetingSettled } from "./character-provisioning.ts";
import { AKANE_CHAT_VERSION, INDEPENDENT_CHARACTER_PORT, closeConsoleLog, consoleVisible } from "./console-timestamp.ts";
import { shutdownStage } from "./shutdown-stage.ts"; // T297
import { startIsOver } from "./start-priority.ts"; // T346
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path"; // v0.8.18.10
import { recognizeCanonicalIndependentCharacterMessage, speechBusy, nudgeCanonicalIndependentCharacterSpeech, attachSpeechIntentIndependentCharacter, trialCharacterReply, greetEmptyIndividualChat, greetingFailed, openEstablishedChat, cancelCanonicalIndependentCharacterSpeech, beginSpeechIntentShutdown, waitForSpeechQueuesIdle, forgetSpeechChat, type ExternalSpeechCommitDraft } from "./chat.ts";
import { CognitionLaneCoordinator } from "./cognition-lanes.ts";
import {
    updateCharacterCardInPng,
} from "./character-card.ts";
import {
    CHARACTERS,
    getCharacterApiKey,
    characterUsesLongTermMemory,
    menstrualCycleDay,
    pregnancyDay,
    reloadCharacters,
    semanticMemoryOf,
} from "./character.ts";
import { CHATS, chatRemoved, onChatRemoved, reloadChats, setChatProjection } from "./chats.ts";
import { passStoredDataError, requiredCharacterCard, storedCharacterCard } from "./stored-card.ts";
import { parseTrialRequest, TrialReplyError } from "./trial-reply.ts"; // v0.8.19.107
import { characterUsableImageModels,
    characterCardsNotOwnedBy,
    configPaths,
    getCharacterConfigs,
    getImageModelConfig, // v0.8.15.176
    getCharacterCardPathForAdmin,
    getFeatureConfig,
    getDetailedLogsEnabled,
    getDisabledProviders,
    embeddingModelSummary,
    ownEmbedding,
    saveOwnDefaultModel,
    getDefaultModelSetting,
    followDefaultModel,
    whenConfigurationChanges,
    saveOwnEmbedding,
    ownImageModels, saveOwnImageModels, // v0.8.15.174
    ownImageModel, characterImageModel, adoptPendingCustomModels, // v0.8.15.176; v0.8.18.11
    adoptPendingImageModels, // v0.8.19.177
    getLlmActivityConnectionConfig,
    getServicePortsConfig,
    getModelConfig,
    getModelConfigs,
    setExternalActiveUserSource,
    setExternalProducerUserNameSource,
    replaceCharacterCardImage,
    upsertCharacter,
    cyberizeCharacter,
    applyPubertyEvent,
    recordGroupParticipation,
    rememberCharacterProducerName,
    characterHasGroupHistory,
    type CharacterConfig,
    ownModelDetails,
    saveOwnModelDetails,
} from "./config.ts";
import { isRouterSlot } from "./router-slots.ts";
import { appendChatRecord, appendMessage, checkStoredChatIndexes, closeStoredChatIndexes, forgetRecentWindow, listStoredChatIds, loadMessages, recentMessages, rememberCanonicalMessage, storedSpeakers } from "./storage.ts";
import { setConsolidatedThrough } from "./sleep-boundary.ts"; // v0.8.22.81 (T32)
import { setEarlierViewReader, setExpectationsOfMemoriesReader } from "./memory-correction.ts"; // T35
import { beginRecentEpisodicMemoryShutdown, forgetRecentEpisodesOfChat, setLongMemoryExtractedThrough, waitForRecentEpisodicMemoryIdle } from "./recent-episodic-memory.ts";
import { readRagDocuments, whenPdfReadingDamaged } from "./rag.ts";
import { ragVectorIndex } from "./rag-vectors.ts";
import { pictureVectorIndex } from "./picture-vectors.ts"; // T160
import { ragPdfRuns } from "./rag-pdf.ts";
import { PerCharacterLongTermMemoryWriteStore } from "./long-term-memory-per-character-db.ts";
import { setLongMemoryOriginals } from "./direct-chat-archive.ts";
import { SqliteActiveContextStore } from "./active-context-persistence.ts";
import { ModelActiveContextDomainWeighter } from "./active-context-domain.ts";
import { LongTermMemoryRecall } from "./long-term-memory-recall.ts";
import { LongTermMemoryFallbackSearch } from "./long-term-memory-fallback-search.ts";
import { LongTermMemoryScheduler } from "./long-term-memory-scheduler.ts";
import { createLongMemoryAdditionalEmbeddingClients, createLongMemoryEmbeddingClient } from "./long-term-memory-embedding.ts";
import { embedEarlierEpisodes, setEarlierEpisodeSearch } from "./earlier-episodes.ts"; // v0.8.22.98 (T57)
import { SqliteRecentEpisodes } from "./recent-episodic-state.ts";
import { createSparseEmbeddingClients } from "./sparse-embedding.ts";
import { LongTermMemoryVectorSearch } from "./long-term-memory-vector-search.ts";
import type { AttachmentRef, ChatDefinition, ChatId, ChatParticipant, StoredMessage } from "./types.ts";
import { validateCanonicalAttachments, type KnownChat } from "./akane-chat-state.ts";
import { refuseForeignHost } from "./loopback-host.ts";
import {
    GLOBAL_API_KEY_ENVS,
    apiKeySlotStatus,
    apiKeyStatusLine,
    setApiKeySlot,
    type ApiKeySlot,
} from "./api-keys.ts";
import { boundedPromptText, promptRecord, recordsBlock } from "./prompt-trust.ts";
import { shownModelLabel } from "./models-file.ts";
import { availableCharacterModels } from "./usable-character-models.ts"; // v0.9.2 (T49): out of server.ts, the one list
import { ConfiguredFallbackModel, characterInternalModelRouteForPurpose, expandConfiguredFallbackRoute, stopModelCalls } from "./model-router.ts"; // T297: stopModelCalls
import { randomUUID as maintenanceUuid } from "node:crypto";
import { llmLanguageContextForChat } from "./llm-language.ts";
import type { PendingChat } from "./speech-intent.ts";
import { announceMaintenance, announceReturn, announceUnreadableChat, loadMaintenanceAway, maintenanceAwayFile, recordMaintenanceAway, sayRemembered, type AnnouncementDeps } from "./maintenance-announcement.ts";
import { resolveConversationLanguage } from "./conversation-language.ts"; // v0.8.19.168: the unreadable chat's notice
import { decidedNotToSpeakOn } from "./speech-restraint.ts";
import { llmActivityTransportConfig, sendCallsToLlmActivity } from "./llm-activity-transport.ts";
import { bearerTokenAccepted, characterInterfaceError, handleIndependentCharacterHandshakeRequest, resolveIndependentCharacterHandshakeConfig, independentCharacterHandshakeStartupSummary, setCharacterLifecycleState, readRequestBody } from "./independent-character-handshake.ts";
import { ManagementError, handleIndependentCharacterManagementRequest, type CharacterManagementHooks } from "./independent-character-management.ts";
import { cardBudget } from "./card-budget.ts";
import { cardGreeting } from "./card-greetings.ts"; // T280
import { cardEditorFields, exportedCardFile } from "./card-fields.ts"; // T280
import { cognitionInputBudget } from "./cognition-context.ts";
import { CATCH_UP_STAGES, IndependentCharacterPhase2Controller, resolveAkaneChatBaseUrl } from "./independent-character-phase2.ts";
import { IndependentCharacterPhase3Outbox } from "./independent-character-phase3.ts";
import { PubertyStore, runPubertyCheck } from "./puberty.ts";
import { CyberizationStore, applyCyberizationAnswer, cyberizationOptionAvailable } from "./cyberization.ts";
import { ChatCreationStore, ChatInvitationAgent, ChatInvitationStore, knownPeopleFromChats, parseChatInvitation, pendingChatsOf, runOpeningPass, type ChatInvitationRecord } from "./chat-invitations.ts";
import { IndependentCharacterPhase5Attachments } from "./independent-character-phase5.ts";
import { IndependentCharacterPhase6Controller } from "./independent-character-phase6.ts";
import { ChatLorebookClient } from "./chat-lorebook-client.ts";
import { ErrorRecordClient } from "./error-record-client.ts"; // T294
import { replyTimingSummary, subscribeReplyTiming } from "./reply-timing.ts";
import { logChatProcessEvent } from "./chat-process-log.ts";
import type { SemanticKnowledgeFoundationStatus } from "./semantic-knowledge-db.ts";
import { SemanticKnowledgeWorkers } from "./semantic-knowledge-workers.ts";
import { AutonomousResearchScheduler } from "./autonomous-research-scheduler.ts";
import { ChatActivityRegistry } from "./chat-activity.ts";
import { MISSKEY_CONNECT_ENV, MISSKEY_TOKEN_ENV, MISSKEY_URL_ENV, resolveMisskeyVenueConfig, type MisskeyVenueConfig } from "./venues/misskey-config.ts";
import { checkEmbedding } from "./embedding-check.ts";
import { checkImageServer } from "./image-server-choice.ts"; // v0.8.15.174
import { testImageModel, stopDrawing } from "./image-generation.ts"; // v0.8.15.176; T200: stopDrawing
import { ModelDetailsError as ImageModelDetailsError } from "./model-entry.ts";
import { beginLlmCallTelemetry, finishLlmCallTelemetry } from "./llm-call-telemetry.ts";
import { resolveCharacterApiKey } from "./api-keys.ts";

import { checkVenueSettings, connectedVenues, connectVenue, saveVenueSettings, venueSettings, type VenueSettingsDeps } from "./venues/venue-settings.ts";
import { writeOwnEnvValues } from "./own-env.ts";
import { PENDING_VENUES_FILE, applyPendingVenueRequest, parsePendingVenues } from "./venues/venue-values.ts"; // v0.8.18.10
import { sayStoredDataErrors, sayUnlessSaid, storedJson } from "./stored-file.ts";
import { MisskeyVenue } from "./venues/misskey-venue.ts";
import { VenueQuietWaker } from "./venues/venue-quiet.ts";
import { isVenueChatId } from "./venues/venue-threads.ts";
import { judgeRecallNight, setRecallFiringStores } from "./recall-firing.ts"; // v0.8.19.230
import { RecallFiringStores } from "./recall-firing-db.ts";
import { setConceptMapStores } from "./concept-map.ts"; // v0.8.19.233
import { ConceptMapStores } from "./concept-map-db.ts";
import { setGestaltStores } from "./gestalt.ts"; // v0.8.19.239
import { GestaltStores } from "./gestalt-db.ts";
import { forgetCountedMeetings } from "./deliberation.ts"; // 0.9.9.1.3 (T219): the meetings counted for the voices it made
import { noteConversation, setSleepClock, sleepState } from "./sleep-clock.ts"; // T300
import { characterPresence, type CharacterPresence } from "./presence.ts"; // T301
import { characterTimeZone } from "./time-zone.ts"; // T300; T330: the Character's own day is on the zone for all chats
// v0.8.15.175 (a report: a download over IPv6 ran at a fraction of IPv4's speed, and Node takes IPv6 first when a
// name has both): every program of Yaori connects over IPv4 first (the cloud APIs, Hugging Face, Misskey ...); IPv6
// is still used when a name has no IPv4 address. Set before the first request; the same line is in each server.ts.
import { setDefaultResultOrder } from "node:dns";
setDefaultResultOrder("ipv4first");

/**
 * v0.8.15.176: [Draw a test picture] of the Details: one picture by the given image model, with this Character's keys, recorded for
 * LLM Activity like a picture of its own. The answer says ok or why not. v0.8.18.11: none given, the one of its AI model's set.
 */
async function testOwnImageModel(body: Record<string, unknown>): Promise<unknown> {
    const character = getCharacterConfigs()[0]!;
    const id = typeof body.imageModel === "string" && body.imageModel.trim() ? body.imageModel.trim() : characterImageModel(character.id)?.id ?? "";
    if (!id) throw new ImageModelDetailsError(400, "This AI model has no image model (its provider has none); choose one.");
    const entry = getImageModelConfig(id);
    if (!entry) throw new ImageModelDetailsError(400, `Image model ${id} does not exist in this Character's models.json imageModels.`);
    return testImageModel(entry, {
        apiKey: (envName) => entry.provider === "local" ? process.env[envName] : resolveCharacterApiKey(character.id, entry.provider, `Character ${character.name}`, envName),
        record: { begin: (provider, modelId) => beginLlmCallTelemetry({ characterId: character.id, purpose: "image_generation" }, provider, modelId), finish: (callId, status, usage) => finishLlmCallTelemetry(callId as string | null, status, usage) },
    });
}

/**
 * v0.8.15.19 (B27/B29): a Character always runs with Akane Chat. There is no mode without it (local groups.json chats,
 * local reminders, the old single-process UI's routes): a Character whose handshake configuration is missing or
 * invalid does not start, and says what is wrong.
 * v0.8.15.19 (B28): its folder holds only its own card; any other card in data/characters is a startup error naming it.
 * v0.8.15.26: the Character reads only data/characters/<own Character ID>.png; the other PNG files are named by file
 * name and never opened.
 */
const startupIdentity = resolveIndependentCharacterHandshakeConfig();
if (!startupIdentity.ok) throw new Error(`Character identity is not configured: ${startupIdentity.reason}`);
const foreignCharacterCards = characterCardsNotOwnedBy(startupIdentity.config.characterId);
if (foreignCharacterCards.length > 0) {
    throw new Error(`data/characters holds files that are not this Character's own card (${startupIdentity.config.characterId}.png): ${foreignCharacterCards.join(", ")}. A Character's folder holds only its own card.`);
}
const independentCharacterOwnerId = startupIdentity.config.characterId;
/** v0.8.19.238: the chats' lorebooks, asked of Akane Chat when the Character replies (chat-lorebook-client.ts). */
const chatLorebooks = new ChatLorebookClient({ token: startupIdentity.config.token, baseUrl: resolveAkaneChatBaseUrl(), chatActive: (chatId) => independentCharacterPhase4Chat(chatId) });
/** T294: Yaori's record of errors, asked of Akane Chat when a Concierge or a Butler replies (error-record-client.ts). */
const errorRecords = new ErrorRecordClient({ token: startupIdentity.config.token, baseUrl: resolveAkaneChatBaseUrl(), chatActive: (chatId) => independentCharacterPhase4Chat(chatId) });
// v0.8.15.65: the Character's venue outside Akane Chat (Misskey), from its .env; a wrong or
// half-set configuration stops the start (nothing is assumed), none at all means no venue.
// v0.8.18.10 ([Social networks and boards] in Heaven's Door's editor): what Heaven's Door set while the Character was a book
// waits in PENDING_VENUES_FILE; it is checked as at startup, written into the .env (and process.env) and removed either way,
// before the venue is read. A request that does not pass is dropped and logged; the .env stays as it was.
// v0.8.22.23 (R10): the request is read through the one entry. No file: nothing waits. One that is there and cannot be read,
// or is no request of this version, is the start's error naming the file: it is not removed and the .env is not changed
// (it was dropped and removed like a request that does not pass).
{
    const pendingVenues = path.resolve(PENDING_VENUES_FILE);
    const waiting = storedJson(pendingVenues, parsePendingVenues);
    if (waiting !== null) {
        const result = applyPendingVenueRequest(waiting, process.env, (values) => writeOwnEnvValues(values));
        if (result.applied) console.log(`[Venues] the venue settings set in Heaven's Door were written to .env (${result.reason}).`);
        else console.error(`[ERROR] [Venues] ${PENDING_VENUES_FILE} was not applied (${result.reason}); .env was not changed.`);
        rmSync(pendingVenues, { force: true });
    }
}
const startupVenue = resolveMisskeyVenueConfig();
if (!startupVenue.ok) throw new Error(`Misskey venue is not configured: ${startupVenue.reason}`);
let misskeyVenue: MisskeyVenue | null = null;

/**
 * v0.8.15.121: the venue is started at startup (when set and not disconnected) and from the character editor
 * ([Connect], or [Settings] saved while connected: venue-settings.ts) without a restart.
 */
function startMisskeyVenue(config: MisskeyVenueConfig): void {
    const characterId = startupIdentity.config.characterId;
    // v0.8.15.96: a thread is thought about once, after others have been quiet for a while (v0.8.15.121:
    // 1 to 5 minutes, drawn for each wait; venue-quiet.ts).
    const venueQuiet = new VenueQuietWaker({
        characterId,
        wake: async (chatId) => {
            const lanes = cognitionLanes;
            if (!lanes || shutdownInProgress || !misskeyVenue?.isCurrentChat(chatId)) return; // a thread still current
            const history = await recentMessages(chatId);
            const last = history.at(-1);
            if (last) await recognizeCanonicalIndependentCharacterMessage(chatId, history, last.id, lanes, true, [characterId]);
        },
    });
    const venue = new MisskeyVenue({
        config, characterId,
        characterType: () => CHARACTERS[characterId]?.config.sex, // v0.8.15.169: who may write (venue-write-policy.ts)
        // v0.8.15.72 (review finding): a thread past its 36 hours leaves CHATS, and with it what memory held for it.
        // v0.8.15.121: every thread does when the venue is disconnected (closeAll).
        onExpired: (chatIds) => { for (const chatId of chatIds) { venueQuiet.cancel(chatId); releaseChatCaches(chatId); forgetSpeechChat(chatId); } }, // v0.8.15.73: the cognition lanes' copy too
        onFresh: async (woken) => {
            const lanes = cognitionLanes;
            if (!lanes || shutdownInProgress) return;
            for (const wake of woken) {
                // v0.8.15.70: its own note come back (`linked`) only updates the speech state (no cognition, no model).
                // v0.8.15.121: it spoke there, so the quiet span until its next note is drawn now and kept.
                if (wake.linked) { venueQuiet.spoke(wake.chatId); await recognizeCanonicalIndependentCharacterMessage(wake.chatId, wake.history, wake.committedId, lanes, false, [characterId]); continue; }
                // v0.8.15.96: others' notes are thought about once the thread is quiet (v0.8.15.121: 1 to 5 minutes).
                venueQuiet.schedule(wake.chatId, wake.othersAt); // v0.8.15.110: the time is enough (no history copied)
            }
        },
    });
    misskeyVenue = venue;
    console.log(`[Misskey] venue=${config.venueId} / origin=${config.origin} / tokenEnv=${MISSKEY_TOKEN_ENV} / reads=home timeline, mentions / speaks=replies in threads, new notes from its timeline chat (v0.8.15.99) / reads attachments=text kinds, PDF (v0.8.15.97) / attaches=txt, md (v0.8.15.98)`);
    venue.start().catch((error) => console.error(`[ERROR] [Misskey] the venue could not be started: ${error instanceof Error ? error.message : String(error)}`));
}
/** v0.8.15.121: [Disconnect] (or new settings, or settings cleared): its chats leave CHATS (their records stay). */
function stopMisskeyVenue(): void {
    const venue = misskeyVenue;
    if (!venue) return;
    misskeyVenue = null;
    const closed = venue.book.closeAll();
    venue.stop();
    console.log(`[Misskey] ${venue.host}: disconnected (${closed.length} chat(s) no longer current)`);
}
// v0.8.15.121: the editor's [Social networks and boards] (management venues, venues/<kind>, venues/<kind>/connect).
const venueSettingsDeps: VenueSettingsDeps = {
    env: process.env,
    characterType: () => CHARACTERS[startupIdentity.config.characterId]?.config.sex, // v0.8.15.169
    running: () => misskeyVenue?.currentStatus() ?? null,
    start: startMisskeyVenue,
    stop: stopMisskeyVenue,
    write: (values) => writeOwnEnvValues(values),
};

const PORT = INDEPENDENT_CHARACTER_PORT;
const VERSION = AKANE_CHAT_VERSION;
const independentCharacterPhase2 = new IndependentCharacterPhase2Controller();
let independentCharacterPhase3: IndependentCharacterPhase3Outbox | null = null;
let independentCharacterPhase5: IndependentCharacterPhase5Attachments | null = null;
let independentCharacterPhase6: IndependentCharacterPhase6Controller | null = null;
let chatInvitationAgent: ChatInvitationAgent | null = null;
let chatInvitationStore: ChatInvitationStore | null = null;
let chatCreationStore: ChatCreationStore | null = null;
let cyberizationStore: CyberizationStore | null = null;
/** v0.8.13.53: its own research stopped by the runaway guard, kept until the Character has mentioned it. */
let researchRemarkStore: ResearchRemarkStore | null = null;
let pubertyStore: PubertyStore | null = null;
let pubertyRun: Promise<void> | null = null;
/**
 * v0.8.13.5: menarche / spermarche (with the reproductive lifecycle feature on): checked at start and every minute; a
 * due event (also one missed while the Character was stopped) updates the Character's own card and is applied at once.
 */
function runPubertyChecks(): Promise<void> {
    if (pubertyRun) return pubertyRun;
    pubertyRun = (async () => {
        pubertyStore ??= new PubertyStore(startupIdentity.config.instanceId);
        await runPubertyCheck({
            enabled: getFeatureConfig().reproductiveLifecycle, configs: independentCharacterConfigs(), timeZone: characterTimeZone(), store: pubertyStore,
            apply: (characterId, kind, at, localDate) => {
                const updated = applyPubertyEvent(characterId, kind, at, localDate);
                if (updated) refreshIndependentCharacter();
                return updated;
            },
        });
    })().catch((error: unknown) => { console.error(`[Puberty] check failed: ${error instanceof Error ? error.message : String(error)}`); }).finally(() => { pubertyRun = null; });
    return pubertyRun;
}
let openingRun: Promise<void> | null = null;
/**
 * Pending openings of chats this Character created: done once its own message is in the chat; otherwise tried when due
 * (a failed generation is tried again with backoff; one refused by an AI service is not tried again; a successful one
 * shows up in the chat and is never repeated). See runOpeningPass.
 */
function runPendingOpenings(): Promise<void> {
    if (openingRun) return openingRun;
    openingRun = (async () => {
        const store = chatCreationStore, lanes = cognitionLanes, resolution = resolveIndependentCharacterHandshakeConfig();
        if (!store || !lanes || !resolution.ok) return;
        await runOpeningPass({
            store, selfIds: new Set([resolution.config.instanceId, resolution.config.characterId]),
            owner: (chatId) => { const owner = independentCharacterOwnerCharacterId(chatId); return owner && projectIndependentCharacterChat(chatId) ? owner : undefined; },
            // What the Character itself remembers (data/chats: what it said and read): an opening that was said but is not
            // published yet (Akane Chat offline, the request still in the outbox) is never said again.
            history: async (chatId) => await recentMessages(chatId),
            open: (chatId, owner, topic) => openEstablishedChat(chatId, owner, topic, lanes),
        });
    })().catch((error) => console.error(`[ChatCreate] openings: ${error instanceof Error ? error.message : String(error)}`)).finally(() => { openingRun = null; });
    return openingRun;
}
const independentCharacterProjectedChatIds = new Set<string>();

/** v0.8.15.26: only its own card is loaded (config.ts loadOwnCharacter), so this is its own configuration. */
/** The Characters its Semantic Knowledge work is for; T132: each with the memory of the persona unit in front (none: the card's own). */
function independentCharacterConfigs(): Array<CharacterConfig & { memory?: string; reads?: string[]; live?: string[] }> {
    return getCharacterConfigs().map((config) => ({ ...config, ...semanticMemoryOf(config.id) }));
}

let longMemoryWriteStore: PerCharacterLongTermMemoryWriteStore | null = null;
let longMemoryScheduler: LongTermMemoryScheduler | null = null;
let longMemoryVectorSearch: LongTermMemoryVectorSearch | null = null;
let longMemoryRecall: LongTermMemoryRecall | null = null;
let cognitionLanes: CognitionLaneCoordinator | null = null;
/**
 * v0.8.15.84 (item 1 of the review of v0.8.15.74): a chat that stops being one of the Character's (chats.ts
 * onChatRemoved: deleted, left, no longer projected; a venue's thread past its time) lets go of the copies of its
 * history kept for it — its recent window (storage.ts) and the cognition lanes' latest stimulus, pending work and
 * snapshots. Until v0.8.15.83 only a venue's expired thread did. Both are read again if the chat comes back. Its Speech
 * state is kept for an ordinary chat (one that comes back is not taken as new); a venue's expired thread forgets it too.
 * v0.8.15.140 (ML139-02, ML139-03): and the outbox's turn waiting for an utterance and the calendar's time zone.
 */
function releaseChatCaches(chatId: string): void {
    forgetRecentWindow(chatId); cognitionLanes?.forgetChat(chatId); forgetCountedMeetings(chatId); // 0.9.9.1.3 (T219)
    independentCharacterPhase3?.forgetChat(chatId); independentCharacterPhase6?.forgetChat(chatId);
}
onChatRemoved(releaseChatCaches);
const activeContextStore = new SqliteActiveContextStore();
let longMemoryInitError: string | null = null;
let shutdownInProgress = false;
let shutdownPromise: Promise<void> | null = null;
let fatalExitPromise: Promise<void> | null = null;
let startupReady = false;
let semanticKnowledgeStatus: SemanticKnowledgeFoundationStatus | null = null;
let semanticKnowledgeInitError: string | null = null;
const semanticKnowledgeWorkers = new SemanticKnowledgeWorkers();
semanticKnowledgeWorkers.onChanged((characterId) => cognitionLanes?.invalidateSemantic(characterId));
// v0.8.15.18: Research results OFF = its knowledge is not indexed with the Embedding model (kept; indexed again when turned back on).
semanticKnowledgeWorkers.allowEmbedding((characterId) => { const character = CHARACTERS[characterId]; return !character || semanticKnowledgeEnabled(character.config); });
// v0.8.15.18: Acquired Identity OFF = no identity in any prompt (kept; used again when turned back on).
useAcquiredIdentityWhen((characterId) => { const character = CHARACTERS[characterId]; return !character || acquiredIdentityEnabled(character.config); });
semanticKnowledgeWorkers.onResearchInterest(async (proposal) => cognitionLanes
    ? cognitionLanes.applyResearchInterest(proposal)
    : { status: "unavailable", reason: "cognition-unavailable", at: new Date().toISOString() });
const activeRequestCompletions = new Map<Promise<void>, string>(); // T297: each with its "METHOD path", said when the shutdown waits for it
// v0.8.19.159 (AI Model Activity reads a Character's calls through an API, never from its folder): every finished call
// is kept (data/llm-calls), so the calls made while AI Model Activity was not running are not lost; it reads them on
// GET /api/independent-character/v1/llm-calls with the key of the heartbeat. T175: the same for the memory settling.
const { transport: llmActivityTransport, ledger: llmCallLedger, unsubscribe: unsubscribeLlmActivityTelemetry } =
    sendCallsToLlmActivity(llmActivityTransportConfig(getServicePortsConfig(), getLlmActivityConnectionConfig()));
function refusedOrLlmCalls(req: IncomingMessage, res: ServerResponse): boolean { return refuseForeignHost(req, res) || llmCallLedger.answer(req, res); }
// T122: each wake's timing (reply-timing.ts): one console line, the chat's process log (data/log/<chat>.jsonl), AI Model Activity.
const unsubscribeReplyTiming = subscribeReplyTiming((timing) => {
    console.log(replyTimingSummary(timing));
    void logChatProcessEvent(timing.spokeIn ?? timing.chatId, { type: "reply.timed", speakerId: timing.characterId,
        ...(timing.messageId ? { triggerMessageId: timing.messageId } : {}), data: { ...timing } });
    llmActivityTransport.sendReplyTiming(timing);
});
const chatActivity = new ChatActivityRegistry((chatId) => CHATS[chatId]?.participantIds ?? [],
    () => autonomousResearchScheduler.recheck());
const autonomousResearchScheduler = new AutonomousResearchScheduler({
    characters: () => independentCharacterConfigs(),
    snapshot: (id) => cognitionLanes?.researchSnapshot(id) ?? null,
    definition: (id) => CHARACTERS[id] ? { semanticInterpretationContext: CHARACTERS[id]!.semanticInterpretationContext, interestProfileContext: CHARACTERS[id]!.interestProfileContext } : null,
    timeZone: () => characterTimeZone(),
    available: () => startupReady && !shutdownInProgress && semanticKnowledgeStatus !== null,
    isConversing: (id) => chatActivity.isBusy(id),
    execute: (request, control, signal) => semanticKnowledgeWorkers.scheduledResearch(request, control, signal),
    // v0.8.13.53: the Character's own research went round in circles and was stopped. It is
    // kept to be mentioned once in the Character's next utterance, and its Speech Intent is woken so it may say so now.
    // v0.8.19.229 (stage 2 of the redesign): a question answered with how the Character felt: kept to mention in its next
    // utterance if it wants to (the latest remark replaces one not yet mentioned).
    onResearchFound: async ({ question, summary, feeling }) => {
        await researchRemarkStore?.record({ at: new Date().toISOString(), kind: "found", question, detail: summary, feeling });
    },
    onResearchStopped: async ({ characterId, question, detail }) => {
        await researchRemarkStore?.record({ at: new Date().toISOString(), question, detail });
        await wakeAfterResearch(characterId, { kind: "autonomous-research-stopped", question, detail });
    },
    onKnowledgeGained: async ({ characterId, claims }) => {
        // 0.9.18 (T217, G1): every Claim it added, with its ID (were the first 8)
        await wakeAfterResearch(characterId, { kind: "autonomous-research", newKnowledgeCount: claims.length,
            claims: claims.map((claim) => ({ claimId: claim.claimId, claimText: claim.claimText, status: claim.status })) });
    },
});

/**
 * 0.9.18 (R13, R24: from onResearchStopped and onKnowledgeGained, the same steps written twice; 14): its own research finished or was
 * stopped: its Speech Intent is woken in the chat it takes part in whose last message is the newest (it decides whether to speak).
 */
async function wakeAfterResearch(characterId: string, actionCompletion: ActionCompletion): Promise<void> {
    const lanes = cognitionLanes;
    if (!lanes || !startupReady || shutdownInProgress || !CHARACTERS[characterId]) return;
    const selected = await newestMembershipChat(characterId);
    if (!selected || lanes !== cognitionLanes || shutdownInProgress) return;
    lanes.wakeSpeechIntent({ characterId, chatId: selected.chatId, history: selected.history, speechWakeReason: "action-complete", actionCompletion });
}

/** 0.9.18 (from wakeAfterResearch, R24): the chat the Character takes part in whose last message is the newest, with its recent messages (null: none). */
async function newestMembershipChat(characterId: string): Promise<{ chatId: string; history: StoredMessage[]; at: number } | null> {
    let selected: { chatId: string; history: StoredMessage[]; at: number } | null = null;
    for (const chat of Object.values(CHATS).filter((entry) => entry.participantIds.includes(characterId))) {
        const history = await recentMessages(chat.id);
        const at = Date.parse(history.at(-1)?.timestamp ?? "") || 0;
        if (!selected || at > selected.at) selected = { chatId: chat.id, history, at };
    }
    return selected;
}

function errorDetail(error: unknown): string {
    if (error instanceof Error) return error.stack ?? error.message;
    return String(error);
}

function requestFatalExit(source: string, error: unknown): Promise<void> {
    if (fatalExitPromise) return fatalExitPromise;
    fatalExitPromise = (async () => {
        console.error(`[Fatal] ${source}: ${errorDetail(error)}`);
        try { await closeConsoleLog(); } catch { /* best effort after fatal failure */ }
        process.exit(1);
    })();
    return fatalExitPromise;
}

async function initializeSemanticKnowledge(): Promise<void> {
    try {
        semanticKnowledgeStatus = await semanticKnowledgeWorkers.initialize(independentCharacterConfigs());
        semanticKnowledgeInitError = null;
        semanticKnowledgeWorkers.startEvidenceSaveRetries(() => shutdownInProgress ? null : ({
            method: "INTERNAL", url: "evidence-save-recovery", characters: independentCharacterConfigs(),
            definitions: Object.fromEntries(Object.values(CHARACTERS).map((character) =>
                [character.id, { semanticInterpretationContext: character.semanticInterpretationContext, interestProfileContext: character.interestProfileContext }])),
        }));
        console.log(
            `[SemanticKnowledge] schema=${semanticKnowledgeStatus.schemaVersion} / storage=per-character / ` +
            `eligible=${semanticKnowledgeStatus.eligibleCharacterIds.length} / excluded=${semanticKnowledgeStatus.excludedCharacterIds.length} / ` +
            `mode=autonomous-research / ingestion=enabled / revalidation=enabled / recall=enabled / interpretation=enabled / safety=enabled / autonomous-research=enabled / scheduler=${autonomousResearchScheduler.status().enabled ? "enabled" : "disabled"}`,
        );
    } catch (error) {
        semanticKnowledgeStatus = null;
        semanticKnowledgeInitError = error instanceof Error ? error.message : String(error);
        console.warn(`[SemanticKnowledge] unavailable; chat continues without semantic-knowledge foundation: ${semanticKnowledgeInitError}`);
    }
}

/**
 * v0.8.13.7: the USER edited the Character's Complete Memory in Heaven's Door while it was a book (chat-edits.ts). Before
 * anything reads its memories, the Character lets go of the long-term memories made from the edited messages, takes them
 * in again from the edited record (re-extracted by the LongMemory scheduler) and starts its Active Context afresh.
 * Recent Episodic is built from the (edited) record anyway. A failure leaves the edits pending for the next start.
 */
async function applyPendingMemoryEdits(): Promise<void> {
    const owner = independentCharacterOwnerId;
    if (!longMemoryWriteStore) return;
    applyDirectMemoryEdits(owner, longMemoryWriteStore);
    for (const { chatId, edits } of pendingChatEdits()) {
        try {
            // The whole record, once, at the start and only when the USER edited the memory in Heaven's Door (which rewrote it whole).
            const remembered = new Map((await loadMessages(chatId as ChatId)).map((message) => [message.id, { content: message.content, timestamp: message.timestamp }]));
            const editedIds = new Set(edits.filter((edit) => edit.action === "edit").map((edit) => edit.localId));
            const deletedIds = new Set(edits.filter((edit) => edit.action === "delete").map((edit) => edit.localId));
            // v0.8.13.10: an added message is taken in together with the batch of the message it follows.
            const adds = edits.filter((edit) => edit.action === "add");
            for (const add of adds) editedIds.add(add.afterId!);
            const addedIds = new Set(adds.map((edit) => edit.localId));
            const result = longMemoryWriteStore.invalidateEditedMessages(owner, { chatId, editedIds, deletedIds, addedIds, remembered, now: new Date().toISOString() });
            forgetRecentEpisodesOfChat(owner, chatId); // v0.8.15.139: its kept Recent Episodic summaries are made again
            await appendChatRecord(chatId as ChatId, editsAppliedRecord(edits, new Date().toISOString()));
            console.log(`[MemoryEdit] chat=${chatId} / edited=${editedIds.size - adds.length} added=${adds.length} deleted=${deletedIds.size} / long-term memories let go=${result?.memories ?? 0} / messages to take in again=${result?.reextract ?? 0} / Active Context starts afresh`);
        } catch (error) {
            passStoredDataError(error); // v0.8.22.40 (R10): a record that cannot be read ends the start (it was this line, and the start went on with the memories of before the edit)
            console.error(`[MemoryEdit] chat=${chatId}: the edited memories could not be rebuilt yet: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
}

/**
 * v0.8.22.25 (R10): a stored file that is there and cannot be read (the edits that wait for this start, data/memory-edits.json)
 * is not one of the failures the Character goes on without its long-term memory for: the start fails with the file's name
 * (the catch below passes the error of stored data on: stored-card.ts passStoredDataError).
 */
async function initializeLongTermMemory(): Promise<void> {
    try {
        // v0.8.10.6: the owner always has a store (see includeDisabled), so Active Context runs with long-term memory off.
        longMemoryWriteStore = new PerCharacterLongTermMemoryWriteStore(undefined, undefined, { includeDisabled: true });
        const store = longMemoryWriteStore;
        setLongMemoryOriginals((characterId, memoryId) => store.memoryOriginal(characterId, memoryId));
        setLongMemoryExtractedThrough((characterId) => store.extractedThrough(characterId)); // v0.8.19.39
        setConsolidatedThrough((characterId) => store.characterState(characterId)?.lastConsolidatedAt ?? null); // v0.8.22.81 (T32): the boundary after sleep
        setEarlierViewReader((characterId, memoryIds) => store.earlierViews(characterId, memoryIds)); // T35: what a memory replaced, given with it
        await applyPendingMemoryEdits();
        const longMemoryEmbeddingClient = createLongMemoryEmbeddingClient();
        // v0.8.15.127: and the Embedding models used beside it (each gives every memory a vector and searches with its own).
        const additionalEmbeddingClients = createLongMemoryAdditionalEmbeddingClients();
        // v0.8.15.143: the sparse models (BGE-M3 sparse) give every memory their weights in the same loop, and are searched
        // beside the vectors (sparse-embedding.ts).
        const sparseEmbeddingClients = createSparseEmbeddingClients();
        longMemoryScheduler = new LongTermMemoryScheduler(longMemoryWriteStore, longMemoryEmbeddingClient, { additionalEmbeddingClients: [...additionalEmbeddingClients, ...sparseEmbeddingClients] });
        longMemoryVectorSearch = new LongTermMemoryVectorSearch(longMemoryWriteStore, longMemoryEmbeddingClient, additionalEmbeddingClients);
        const longMemoryFallbackSearch = new LongTermMemoryFallbackSearch(longMemoryWriteStore);
        longMemoryRecall = new LongTermMemoryRecall(longMemoryVectorSearch, longMemoryFallbackSearch, {
            sparseClients: sparseEmbeddingClients,
            database: longMemoryWriteStore,
            activationStore: activeContextStore,
            domainWeighter: new ModelActiveContextDomainWeighter(),
        });
        // v0.8.19.230 (stage 3a): what was in front of the Character at each reply is kept, judged at 3:00 after the consolidation,
        // and the memories that took part are strengthened (recall-firing.ts).
        setRecallFiringStores(new RecallFiringStores());
        setConceptMapStores(new ConceptMapStores()); // v0.8.19.233: the map of concepts, made at 3:00 and followed in the recall
        const gestalt = new GestaltStores();
        setGestaltStores(gestalt); // v0.8.19.239: the views of each kind of situation, made at 3:00
        setExpectationsOfMemoriesReader((characterId, memoryIds) => gestalt.views(characterId).expectationsOfMemories(memoryIds)); // T35 part 3: what was expected on an earlier view
        longMemoryScheduler.onConsolidated((_run, dueDate) => judgeRecallNight({ characterIds: Object.keys(CHARACTERS), night: dueDate }));
        // v0.8.22.98 (T57): the episodes older than the window are found by topic, as the long-term memories (earlier-episodes.ts); their vectors are made after the night's consolidation
        setEarlierEpisodeSearch(new SqliteRecentEpisodes(), longMemoryEmbeddingClient, additionalEmbeddingClients);
        longMemoryScheduler.onConsolidated(() => embedEarlierEpisodes(Object.keys(CHARACTERS)));
        // T160: and the vectors of the pictures it remembered that day (picture-vectors.ts)
        longMemoryScheduler.onConsolidated(() => pictureVectorIndex.make(startIdentity.characterId));
        await longMemoryScheduler.start();
        const status = longMemoryScheduler.status();
        console.log(
            `[LongMemory] DB=${status.databaseFile} schema=${status.schemaVersion} / ` +
            `${String(status.startHourLocal).padStart(2, "0")}:00 ${status.timeZone} + ${status.idleMinutesRequired}min idle / ` +
            `extraction=${Object.keys(CHARACTERS).some((id) => characterUsesLongTermMemory(id)) ? "enabled" : "off (long-term memory is off for this Character; Active Context still runs)"} / recall=${longMemoryRecall.preferredSource()} / ` +
            `embedding=${status.embeddingEnabled ? [{ provider: status.embeddingProvider, model: status.embeddingModel }, ...status.additionalEmbeddings].map((item) => `${item.provider}/${item.model}`).join(" + ") : "disabled"} / state=${status.state}`,
        );
        console.log(
            "[LongMemory] extractor=aux-model / fallback=aux-route / policy-refusal=next-model / embedding=no-fallback",
        );
        console.log(
            "[AcquiredIdentity] formation=LongMemory-same-call / gradual+transformative+self_reflection / core=top5 / contextual=top3 / CharacterCard=priority / SemanticProfileHash=unchanged",
        );
    } catch (error) {
        passStoredDataError(error); // the start does not go on without the long-term memory for a stored file that cannot be read
        longMemoryInitError = error instanceof Error ? error.message : String(error);
        console.warn(`[LongMemory] unavailable; chat continues without long-term-memory foundation: ${longMemoryInitError}`);
        longMemoryScheduler?.stop();
        longMemoryScheduler = null;
        longMemoryVectorSearch = null;
        longMemoryRecall = null;
        setEarlierEpisodeSearch(new SqliteRecentEpisodes()); // v0.8.22.98 (T57): the earlier episodes by their words alone
        setLongMemoryOriginals(null);
        setLongMemoryExtractedThrough(null); // v0.8.19.39
        setConsolidatedThrough(null); // v0.8.22.81
        longMemoryWriteStore?.close();
        longMemoryWriteStore = null;
    }
}


const SECURITY_HEADERS: Record<string, string> = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "cross-origin-resource-policy": "same-origin",
    "content-security-policy": "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'",
};

function isAllowedBrowserOrigin(req: IncomingMessage): boolean {
    const origin = req.headers.origin;
    if (!origin) return true;
    try {
        const url = new URL(origin);
        const loopback = url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "[::1]";
        return loopback && url.port === String(PORT) && (url.protocol === "http:" || url.protocol === "https:");
    } catch {
        return false;
    }
}

function independentCharacterPhase4Chat(chatId: string): boolean {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    const chat = independentCharacterPhase2.knownChat(chatId);
    return Boolean(independentCharacterPhase3 && resolution.ok && chat?.active && chat.participantIds.includes(resolution.config.instanceId));
}

function independentCharacterTransportChat(chatId: string): boolean {
    return Boolean(independentCharacterPhase3 && independentCharacterPhase2.knownChat(chatId));
}

/**
 * v0.8.15.66: a chat the Character speaks in: one Akane Chat has given it, or a current thread of its venue (Misskey).
 * v0.8.15.169: a venue's thread only while the Character may write there (venue-write-policy.ts);
 * otherwise it reads the thread but Speech Intent is not offered it.
 */
function independentCharacterSpeechChat(chatId: string): boolean {
    return independentCharacterPhase4Chat(chatId) || Boolean(misskeyVenue?.isCurrentChat(chatId) && misskeyVenue.writeAccess().allowed);
}

function independentCharacterOwnerCharacterId(chatId: string): string | undefined {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    return resolution.ok && independentCharacterSpeechChat(chatId) ? resolution.config.characterId : undefined;
}

function independentCharacterProjectedDefinitionMatches(chatId: string): boolean {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    const known = independentCharacterPhase2.knownChat(chatId);
    const existing = independentCharacterProjectedChatIds.has(chatId) ? CHATS[chatId] : undefined;
    if (!resolution.ok || !known?.active || !known.participantIds.includes(resolution.config.instanceId) || !existing) return false;
    const participantIds = known.participantIds.map((id) => id === resolution.config.instanceId ? resolution.config.characterId : id);
    return existing.title === known.title && existing.kind === known.kind
        && existing.participantIds.length === participantIds.length
        && existing.participantIds.every((id, index) => id === participantIds[index])
        && JSON.stringify(existing.participants ?? null) === JSON.stringify(projectedParticipants(known, resolution.config) ?? null);
}

/**
 * v0.8.10.3.6: keep the Character's own record of the groups it takes part in, from what Akane Chat told this Character
 * (bootstrap, chat.sync). A group deleted in Akane Chat, or one this Character was removed from, is closed at that time and
 * stays in the record, so its conversation remains part of the Character's memory.
 */
function recordAkaneChatGroupParticipation(chatIds?: readonly string[]): void {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    if (!resolution.ok) return;
    const { instanceId, characterId } = resolution.config;
    const wanted = chatIds ? new Set(chatIds) : null;
    for (const chat of independentCharacterPhase2.knownChats()) {
        if (!groupParticipationToRecord(chat, wanted, instanceId, characterId)) continue;
        const participating = chat.active && chat.participantIds.includes(instanceId);
        try {
            recordGroupParticipation(chat.id, chat.kind === "group" ? chat.title : "", characterId, participating);
        } catch (error) {
            console.warn(`[CharacterMemory] group participation for ${chat.id} could not be recorded: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
}

/** 0.9.63.1 (T54, R24: recordAkaneChatGroupParticipation, 14): a chat asked for, not this Character's own, and a group or one with group history. */
function groupParticipationToRecord(chat: { id: string; kind: string }, wanted: ReadonlySet<string> | null, instanceId: string, characterId: string): boolean {
    if ((wanted && !wanted.has(chat.id)) || chat.id === instanceId || chat.id === characterId) return false;
    return chat.kind === "group" || characterHasGroupHistory(chat.id, characterId);
}

/** Akane Chat's participants list (no kinds), with this Character known by its own ID like in participantIds. */
function projectedParticipants(known: KnownChat, config: { instanceId: string; characterId: string }): ChatParticipant[] | undefined {
    return known.participants?.map((item) => item.id === config.instanceId ? { ...item, id: config.characterId } : { ...item });
}

/** v0.8.10.6: every chat Akane Chat has given this Character and it currently takes part in, as CHATS definitions. */
function independentCharacterChatProjection(): ChatDefinition[] {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    if (!resolution.ok) return [];
    const projected: ChatDefinition[] = [];
    independentCharacterProjectedChatIds.clear();
    for (const known of independentCharacterPhase2.activeChats()) {
        if (!known.participantIds.includes(resolution.config.instanceId)) continue;
        const participantIds = known.participantIds.map((id) => id === resolution.config.instanceId ? resolution.config.characterId : id);
        const participants = projectedParticipants(known, resolution.config);
        projected.push({ id: known.id, title: known.title, kind: known.kind, participantIds, ...(participants ? { participants } : {}) });
        independentCharacterProjectedChatIds.add(known.id);
    }
    // v0.8.15.65: the current threads of the Character's venue (Misskey) are chats too (venue-threads.ts).
    if (misskeyVenue) projected.push(...misskeyVenue.book.projection());
    return projected;
}

function projectIndependentCharacterChat(chatId: string): boolean {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    const known = independentCharacterPhase2.knownChat(chatId);
    if (!resolution.ok || !known?.active || !known.participantIds.includes(resolution.config.instanceId)) {
        if (independentCharacterProjectedChatIds.has(chatId)) { delete CHATS[chatId]; independentCharacterProjectedChatIds.delete(chatId); chatRemoved(chatId); }
        return false;
    }
    if (!independentCharacterProjectedDefinitionMatches(chatId)) {
        const participantIds = known.participantIds.map((id) => id === resolution.config.instanceId ? resolution.config.characterId : id);
        const participants = projectedParticipants(known, resolution.config);
        CHATS[chatId] = { id: chatId, title: known.title, kind: known.kind, participantIds, ...(participants ? { participants } : {}) };
    }
    independentCharacterProjectedChatIds.add(chatId);
    return true;
}

/**
 * v0.8.23.2 (T101; no limit on size): any number of attachments (9 or more were all dropped before).
 * v0.8.23.71 (T113; R10, R27, R13): a reference that cannot be read is an error (validateCanonicalAttachments, the one check
 * of a reference, which the inbox and the catch-up use too); until then one such reference dropped every attachment of the
 * message, which was remembered without them. No attachments: an empty list.
 */
function canonicalAttachmentRefs(message: Record<string, unknown>): AttachmentRef[] {
    validateCanonicalAttachments(message);
    if (message.attachments === undefined) return [];
    return (message.attachments as AttachmentRef[]).map((ref) => ({ id: ref.id, name: ref.name, mimeType: ref.mimeType, size: ref.size }));
}

function canonicalRecordToStored(message: Record<string, unknown>): StoredMessage | null {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    if (!resolution.ok) return null;
    const core = canonicalMessageCore(message, resolution.config);
    if (!core) return null;
    const attachments = canonicalAttachmentRefs(message);
    return {
        ...core,
        ...(attachments.length ? { attachments } : {}),
        ...canonicalSpeakerProfile(message),
        ...canonicalProcessingIds(message),
        ...(typeof message.corrects === "string" ? { corrects: message.corrects } : {}), // v0.8.23.65 (T193)
    };
}

/**
 * The fields every canonical message has (its ID, chat, speaker, time and text), with the Character's own instance ID
 * read as its Character ID; null when the ID, the chat, the speaker or the time is missing.
 */
function canonicalMessageCore(message: Record<string, unknown>, config: { instanceId: string; characterId: string }): Pick<StoredMessage, "id" | "chatId" | "speakerId" | "timestamp" | "content"> | null {
    const id = typeof message.id === "string" ? message.id : "";
    const chatId = typeof message.chatId === "string" ? message.chatId : "";
    const rawSpeakerId = typeof message.speakerId === "string" ? message.speakerId : "";
    const timestamp = typeof message.timestamp === "string" ? message.timestamp : "";
    const content = typeof message.content === "string" ? message.content : "";
    if (!id || !chatId || !rawSpeakerId || !timestamp) return null;
    const speakerId = rawSpeakerId === config.instanceId ? config.characterId : rawSpeakerId;
    return { id, chatId, speakerId, timestamp, content };
}

/** Who spoke, as the canonical message tells it (the USER's ID, the speaker's name, birth date and sex), when it does. */
function canonicalSpeakerProfile(message: Record<string, unknown>): Pick<StoredMessage, "userId" | "speakerName" | "userBirthDate" | "userSex"> {
    return {
        ...(typeof message.userId === "string" ? { userId: message.userId } : {}),
        ...(typeof message.speakerName === "string" ? { speakerName: message.speakerName } : {}),
        ...(typeof message.userBirthDate === "string" ? { userBirthDate: message.userBirthDate } : {}),
        ...((message.userSex === "male" || message.userSex === "female" || message.userSex === "diverse") ? { userSex: message.userSex } : {}),
    };
}

/** How the canonical message was made (when processing started, the turn, generation, selector, Speech Intent and model IDs, and whether it was imported history), when it tells it. */
function canonicalProcessingIds(message: Record<string, unknown>): Pick<StoredMessage, "processingStartedAt" | "turnId" | "generationId" | "selectorRunId" | "speechIntentId" | "modelId" | "historyImport"> {
    return {
        ...(typeof message.processingStartedAt === "string" ? { processingStartedAt: message.processingStartedAt } : {}),
        ...(typeof message.turnId === "string" ? { turnId: message.turnId } : {}),
        ...(typeof message.generationId === "string" ? { generationId: message.generationId } : {}),
        ...(typeof message.selectorRunId === "string" ? { selectorRunId: message.selectorRunId } : {}),
        ...(typeof message.speechIntentId === "string" ? { speechIntentId: message.speechIntentId } : {}),
        ...(typeof message.modelId === "string" ? { modelId: message.modelId } : {}),
        ...(message.historyImport === true ? { historyImport: true as const } : {}),
    };
}

/**
 * What the Character remembers of the people of an invitation: the latest messages of up to three of its own chats in
 * which the inviter or a participant takes part (from its memory of the chats it is in).
 */
async function invitationMemory(invitation: ChatInvitationRecord): Promise<string | null> {
    const people = new Set([invitation.inviter.id, ...invitation.participants.map((item) => item.id)]);
    const sections: string[] = [];
    for (const chat of independentCharacterPhase2.activeChats()) {
        if (sections.length >= 3 || !(chat.participants ?? []).some((item) => people.has(item.id))) continue;
        const history = (await independentCharacterCanonicalHistory(chat.id) ?? []).slice(-12);
        if (!history.length) continue;
        // v0.8.15.8: the chat's messages as records in one block (prompt-trust.ts); the title is the block's label. Before,
        // "[title]" and "name: text" were written by hand, so a title or a name with a line break, or a message posing as
        // a record header or a block end, reached the invitation decision as instructions.
        sections.push(recordsBlock("invitation-memory", history.map((message) => promptRecord([message.speakerName ?? message.speakerId],
            boundedPromptText(message.content.replace(/\s+/gu, " "), 300))), chat.title));
    }
    return sections.length ? sections.join("\n\n") : null;
}

/**
 * v0.8.13.58: the chat as the Character remembers it — its own memory, data/chats (what it said,
 * and what it read on the bulletin board, with the USER's edits of its Complete Memory). There is no copy of the
 * bulletin board any more: the board and the Character's memory are two records that need not agree. Everything that
 * reads the chat for the Character uses this. Only for a chat it takes part in now.
 */
async function independentCharacterCanonicalHistory(chatId: string): Promise<readonly StoredMessage[] | null> {
    if (!independentCharacterSpeechChat(chatId)) return null; // v0.8.15.66: a venue's thread as well
    // v0.8.15.50: the recent part of its memory (storage.ts recentMessages); the whole record is never read for a look.
    return await recentMessages(chatId as ChatId);
}

/**
 * v0.8.13.58: the bulletin board's messages the Character reads (delivered one by one, or read after a reconnect) are
 * remembered in data/chats. A message already remembered (delivered twice, or edited / deleted by the USER in Heaven's
 * Door) is not remembered again; the Character's own utterance coming back from the board is linked to the record of
 * having said it. `fresh`: the local IDs of messages newly remembered or newly linked.
 */
async function rememberAkaneChatMessages(chatId: string, records: readonly Record<string, unknown>[]): Promise<{ appended: number; fresh: string[] }> {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    if (!resolution.ok || records.length === 0) return { appended: 0, fresh: [] };
    recordAkaneChatGroupParticipation([chatId]);
    let appended = 0;
    let matchedSelf = 0;
    const fresh: string[] = [];
    // v0.8.23.71 (T113): every record is read before any is remembered: one that cannot be read (an attachment reference) is
    // an error and none of them is remembered, not some.
    const readRecords = records.map((record) => canonicalRecordToStored(record));
    for (const stored of readRecords) {
        if (!stored) continue;
        const result = await rememberCanonicalMessage(stored, resolution.config.characterId);
        if (result.appended) { appended++; noteRememberedPerson(result.message); }
        if (result.matchedLocalUtterance) matchedSelf++;
        if (result.appended || result.matchedLocalUtterance) fresh.push(result.message.id);
    }
    if (appended || matchedSelf) {
        console.log(`[CharacterMemory] canonical observations remembered=${appended} self-publication-links=${matchedSelf} / chat=${chatId} / checked=${records.length}`);
    }
    return { appended, fresh };
}

/**
 * v0.8.13.58: the latest messages the Character remembers from the bulletin board of a chat (their Akane Chat IDs,
 * newest first, up to 50): not its own utterances (they are remembered under its own IDs), not messages the USER added
 * in Heaven's Door. Catching up after a reconnect starts after the first of them Akane Chat still has (v0.8.13.59).
 */
async function rememberedAkaneChatMessageIds(chatId: string): Promise<string[]> {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    if (!resolution.ok) return [];
    const added = new Set(loadChatEdits(chatId).filter((edit) => edit.action === "add").map((edit) => edit.localId));
    const messages = await recentMessages(chatId as ChatId);
    const ids: string[] = [];
    for (let index = messages.length - 1; index >= 0 && ids.length < CATCH_UP_STAGES.at(-1)!; index--) {
        const message = messages[index]!;
        if (added.has(message.id)) continue;
        if (!message.userId && message.speakerId === resolution.config.characterId && message.historyImport !== true) continue;
        ids.push(message.id);
    }
    return ids;
}

/**
 * v0.8.13.58: the people the Character knows from its own memory: everyone it heard speak in its chats (ID and name).
 * Together with the participants of the chats Akane Chat told it about since it started (a current name wins), they
 * are the people it may invite to a chat it creates.
 */
const rememberedPeople = new Map<string, string>();
function noteRememberedPerson(message: StoredMessage): void {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    if (!resolution.ok) return;
    const id = message.userId ?? message.speakerId;
    const name = message.speakerName?.trim();
    if (!id || id === "user" || !name || id === resolution.config.instanceId || id === resolution.config.characterId) return;
    rememberedPeople.set(id, name.slice(0, 200));
}
async function loadRememberedPeople(): Promise<void> {
    if (!resolveIndependentCharacterHandshakeConfig().ok) return;
    try {
        // v0.8.15.50: the speakers by each chat's index, not the records whole. v0.8.15.53: a USER's row from the board has
        // speakerId "user" and its userId, so the userId (when there is one) tells the person (GPT's finding).
        // v0.8.15.65: the people of a venue (Misskey) are not Akane Chat's people: they cannot be invited to its chats.
        for (const chatId of await listStoredChatIds()) for (const speaker of isVenueChatId(chatId) ? [] : await storedSpeakers(chatId)) {
            noteRememberedPerson({ id: "", chatId, speakerId: speaker.speakerId, ...(speaker.userId ? { userId: speaker.userId } : {}), speakerName: speaker.speakerName ?? undefined, timestamp: "", content: "" } as StoredMessage);
        }
    } catch (error) {
        console.warn(`[CharacterMemory] the people in its chats could not be read: ${error instanceof Error ? error.message : String(error)}`);
    }
}
function independentCharacterKnownPeople(): { id: string; name: string }[] {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    if (!resolution.ok) return [];
    const people = new Map(rememberedPeople);
    for (const person of knownPeopleFromChats(independentCharacterPhase2.knownChats(), [resolution.config.instanceId, resolution.config.characterId])) people.set(person.id, person.name);
    return [...people].map(([id, name]) => ({ id, name }));
}

async function publishIndependentCharacterSpeechCommit(draft: ExternalSpeechCommitDraft): Promise<void> {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    // v0.8.15.66: an utterance in a thread of the venue (Misskey) is posted there, not to Akane Chat.
    if (misskeyVenue?.isCurrentChat(draft.chatId)) { await misskeyVenue.publish(draft); return; }
    if (!independentCharacterPhase3 || !resolution.ok || !independentCharacterPhase4Chat(draft.chatId)) {
        throw new Error("Independent Character speech publication is unavailable for this chat.");
    }
    await independentCharacterPhase3.publishSpeechCommit({ ...draft, speakerId: resolution.config.instanceId });
}

// v0.8.10.6: the current USER is the one selected in Akane Chat, once connected.
setExternalActiveUserSource(() => independentCharacterPhase2.activeUser());
// v0.8.13.59: the USER the Character belongs to for now (its producer; v0.8.15.134, before "owner") is part of its own
// profile, in its card (CharacterCardYaoriConfig.producer). Its name is the one the Character last heard it called: its
// producer's entry among its individual chat's participants.
function characterProducer(): { id: string; name?: string } | undefined {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    return resolution.ok ? CHARACTERS[resolution.config.characterId]?.config.producer : undefined;
}
function hearProducerName(): void {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    const producer = characterProducer();
    if (!resolution.ok || !producer) return;
    const heard = independentCharacterPhase2.knownChat(resolution.config.instanceId)?.participants?.find((item) => item.id === producer.id)?.name;
    try { if (heard && rememberCharacterProducerName(resolution.config.characterId, producer.id, heard)) refreshIndependentCharacter(); }
    catch (error) { console.warn(`[Producer] the producer's name could not be remembered: ${error instanceof Error ? error.message : String(error)}`); }
}
setExternalProducerUserNameSource(() => characterProducer()?.name ?? null);

/**
 * v0.8.13.59: the chats the Character could not read on connecting. It says so once in each (until the chat can be read
 * again); a system engineer has to look at it.
 */
const unreadableChatsAnnounced = new Set<string>();
async function reportUnreadableChats(chatIds: readonly string[]): Promise<void> {
    for (const chatId of [...unreadableChatsAnnounced]) if (!chatIds.includes(chatId)) unreadableChatsAnnounced.delete(chatId);
    for (const chatId of chatIds) {
        if (unreadableChatsAnnounced.has(chatId) || !projectIndependentCharacterChat(chatId)) continue;
        await tellUnreadableChat(chatId);
    }
}
/** Says in the chat that it cannot be read. v0.8.20.8: the chat counts as told only once it was told; not told, it is tried again at the next look. */
async function tellUnreadableChat(chatId: string): Promise<void> {
    const speech = maintenanceSpeechDeps("UnreadableChat");
    if ("reason" in speech) { console.error(`[CharacterMemory] chat ${chatId} cannot be read; not said in the chat: ${speech.reason}`); return; }
    const result = await announceUnreadableChat({ ...speech.deps, chatId, languageOf: resolveConversationLanguage }); // v0.8.19.168: the chat's language
    if (result.posted) unreadableChatsAnnounced.add(chatId);
    console.error(`[CharacterMemory] chat ${chatId} cannot be read (a system engineer must look at it): ${result.posted ? `said so in the chat${result.fixed ? " (fixed notice)" : ""}` : `not said (${result.reason})`}`);
}
setChatProjection(independentCharacterChatProjection);

/**
 * v0.8.10.13: the Character greets an empty individual chat once (card first_mes as a reference). Not awaited.
 * Called from onConnected only: an active chat.sync always catches up with the chat first and then ends in onConnected,
 * so an empty memory of it here really is an empty chat (v0.8.13.58: unless the USER deleted it in Heaven's Door).
 */
/**
 * v0.8.22.23 (R10): whether the first greeting is settled. A record that is there and cannot be read is an error in the log
 * and no greeting (the chat may be about to receive an imported history); the connection that asked goes on.
 */
function greetingSettledOrUnknown(): boolean {
    try { return firstMessageGreetingSettled(process.cwd()); }
    catch (error) { sayUnlessSaid(error, (message) => console.error(`[ERROR] [FirstMessage] no greeting: ${message}`)); return true; }
}
function greetIfFirstMeeting(chatId: string, history: readonly StoredMessage[]): void {
    const characterId = independentCharacterOwnerCharacterId(chatId);
    if (!cognitionLanes || !characterId || history.length > 0 || CHATS[chatId]?.kind !== "individual") return;
    if (loadChatEdits(chatId).length > 0) return;
    // Created by D4C (the SillyTavern migration): the chat is about to receive its imported history.
    if (greetingSettledOrUnknown()) return;
    // v0.8.22.37 (R10): as the record of the greeting (v0.8.22.23): a card that cannot be read is an error in the log and no
    // greeting, and the connection that asked goes on (it was a warning). No card: no greeting.
    let card: ReturnType<typeof storedCharacterCard>;
    try { card = storedCharacterCard(getCharacterCardPathForAdmin(characterId).filePath); }
    catch (error) { sayUnlessSaid(error, (message) => console.error(`[ERROR] [FirstMessage] no greeting: ${message}`)); return; }
    if (!card) return;
    // T280: first_mes, or one of it and alternate_greetings when the Character's setting says so (card-greetings.ts)
    const greeting = cardGreeting(card, CHATS[chatId]!, getCharacterConfigs().find((item) => item.id === characterId)?.cardGreetingChoice === true);
    void greetEmptyIndividualChat(chatId, characterId, history, greeting, cognitionLanes)
        ?.catch(greetingFailed(chatId));
}

/**
 * A chat of a connection (T280, T54: from onConnected): the Character resumes on a message waiting for its answer, and greets an
 * individual chat that is empty (greetIfFirstMeeting).
 */
async function resumeOrGreetOnConnect(chat: { id: string }): Promise<void> {
    if (!projectIndependentCharacterChat(chat.id)) return;
    const history = await independentCharacterCanonicalHistory(chat.id) ?? [];
    if (!cognitionLanes) return;
    const latest = history.at(-1);
    const resolution = resolveIndependentCharacterHandshakeConfig();
    // Imported history (D4C) is memory, not a turn waiting for an answer: the Character does not resume on it.
    // v0.8.15.139: nor on a message it already decided about without speaking (kept silent, withdrew
    // its reply, or held it back when the AI service refused it); that decision is not lost by a start.
    const shouldResume = Boolean(latest && resolution.ok && latest.speakerId !== resolution.config.characterId && latest.historyImport !== true)
        && !(await decidedNotToSpeakOn(chat.id, latest!));
    const owner = independentCharacterOwnerCharacterId(chat.id);
    await recognizeCanonicalIndependentCharacterMessage(chat.id, history, latest?.id, cognitionLanes, shouldResume, owner ? [owner] : []);
    greetIfFirstMeeting(chat.id, history);
}

function configureIndependentCharacterPhase3Hooks(): void {
    independentCharacterPhase2.setHooks({
        rememberMessages: rememberAkaneChatMessages,
        rememberedMessageIds: rememberedAkaneChatMessageIds,
        onChatsUnreadable: reportUnreadableChats,
        onConnected: async (chats) => {
            recordAkaneChatGroupParticipation();
            startIsOver(); // T346
            hearProducerName();
            const activeUser = independentCharacterPhase2.activeUser();
            if (activeUser) console.log(`[USER] active (Akane Chat)=${activeUser.name} (${activeUser.id})`);
            await independentCharacterPhase6?.onChatConnected(chats);
            for (const chat of chats) await resumeOrGreetOnConnect(chat); // T280 (T54): one chat, its own function
            await independentCharacterPhase6?.wakePendingReminders(chats.map((chat) => chat.id));
            await independentCharacterPhase3?.emitCharacterState("ready");
        },
        onChatSync: async (chatId) => {
            recordAkaneChatGroupParticipation([chatId]);
            hearProducerName();
            // A canonical definition change alters the audience. Identical re-delivery must not cancel speech.
            if (!independentCharacterProjectedDefinitionMatches(chatId)) cancelCanonicalIndependentCharacterSpeech(chatId);
            projectIndependentCharacterChat(chatId);
        },
        onMessageCommitted: async (event, fresh) => {
            if (!event.chatId || !projectIndependentCharacterChat(event.chatId)) return;
            independentCharacterPhase3?.noteCanonicalStimulus(event.chatId, event.turnId);
            // v0.8.13.58: a message the Character already knew (delivered again, or read while catching up) is not a new turn.
            const committedId = fresh.at(-1);
            if (!committedId) return;
            const history = await independentCharacterCanonicalHistory(event.chatId) ?? [];
            if (!cognitionLanes) return;
            const owner = independentCharacterOwnerCharacterId(event.chatId);
            // T300: someone (itself included) said something in one of its Akane Chat chats: a conversation keeps it up (sleep-clock.ts)
            if (owner) for (const message of history) if (fresh.includes(message.id)) noteConversation(owner, message.timestamp);
            await recognizeCanonicalIndependentCharacterMessage(event.chatId, history, committedId, cognitionLanes, true, owner ? [owner] : []);
        },
        onTurnNudge: async (event) => {
            if (!event.chatId || !projectIndependentCharacterChat(event.chatId)) {
                throw new Error(`turn.nudge chat ${event.chatId ?? "unknown"} is not active for this Independent Character.`);
            }
            // A chat this Character created is established: it opens the conversation, once (also after a restart).
            if (event.payload?.reason === "chat-established") {
                const owner = independentCharacterOwnerCharacterId(event.chatId), lanes = cognitionLanes;
                if (!owner || !lanes || !chatCreationStore) throw new Error("The opening of an established chat is not ready yet.");
                const opening = (event.payload.opening && typeof event.payload.opening === "object" ? event.payload.opening : {}) as Record<string, unknown>;
                await chatCreationStore.queueOpening(event.chatId, opening);
                void runPendingOpenings();
                return;
            }
            independentCharacterPhase3?.noteCanonicalStimulus(event.chatId, event.turnId);
            if (!cognitionLanes) throw new Error("turn.nudge cognition lanes are not ready.");
            const owner = independentCharacterOwnerCharacterId(event.chatId);
            if (!owner) throw new Error(`turn.nudge has no local owner for chat ${event.chatId}.`);
            const history = await independentCharacterCanonicalHistory(event.chatId) ?? [];
            await nudgeCanonicalIndependentCharacterSpeech(event.chatId, history, cognitionLanes, [owner]);
        },
        onSpeechCommitRejected: async (event) => {
            console.warn(`[IndependentCharacterIF] speech.commit.rejected / chat=${event.chatId ?? "unknown"} / correlation=${event.correlationId ?? "none"}`);
        },
        onScheduleChanged: async (event) => { await independentCharacterPhase6?.applyScheduleChanged(event); },
        onScheduleChangeRejected: async (event) => { await independentCharacterPhase6?.applyScheduleChangeRejected(event); },
        onScheduleReminder: async (event) => { await independentCharacterPhase6?.applyScheduleReminder(event); },
        onChatInvitation: async (event) => {
            if (!chatInvitationStore) throw characterInterfaceError("Invitations are not ready.", { status: 503, code: "invitations_not_ready", retryable: true });
            await chatInvitationStore.receive(parseChatInvitation(event.payload, event.chatId));
            void refreshPendingChats();
            void chatInvitationAgent?.kick();
        },
        onChatCreateAnswer: async (event) => {
            const requestId = typeof event.payload.requestId === "string" ? event.payload.requestId : "";
            const answer = event.type === "chat.create.result" ? { chatId: String(event.payload.chatId ?? event.chatId ?? "") } : { reason: String(event.payload.reason ?? "unknown") };
            const record = await chatCreationStore?.answered(requestId, answer);
            if (!record) return;
            if ("chatId" in answer) console.log(`[ChatCreate] created "${record.title}" (${answer.chatId}) and invited ${record.inviteeIds.join(", ")}`);
            else console.warn(`[ChatCreate] "${record.title}" was not created: ${answer.reason}`);
        },
        onCyberizationAnswer: async (event) => {
            const store = cyberizationStore, resolution = resolveIndependentCharacterHandshakeConfig();
            if (!store || !resolution.ok) throw characterInterfaceError("Cyberization is not ready.", { status: 503, code: "cyberization_not_ready", retryable: true });
            const characterId = resolution.config.characterId;
            await applyCyberizationAnswer({
                store, type: event.type, payload: event.payload,
                sex: () => getCharacterConfigs().find((item) => item.id === characterId)?.sex,
                // Its own wish, approved: the Character changes its own card (same rules as Heaven's Door) and applies it now.
                cyberize: async () => {
                    const updated = cyberizeCharacter(characterId, "elective");
                    autonomousResearchScheduler.recheck();
                    cognitionLanes?.invalidateSemantic(characterId);
                    semanticKnowledgeStatus = await semanticKnowledgeWorkers.initialize(independentCharacterConfigs());
                    refreshIndependentCharacter();
                    console.log(`[Cyberization] ${updated.name} is now a Prosthetic body (elective, ${updated.cyberization?.at ?? "now"}).`);
                },
            });
        },
        onChatInvitationRejected: async (event) => {
            const reason = typeof event.payload.reason === "string" ? event.payload.reason : "unknown";
            console.warn(`[Invitation] Akane Chat did not take the answer for ${event.chatId ?? "unknown"}: ${reason}`);
            const invitedAt = typeof event.payload.invitedAt === "string" ? event.payload.invitedAt : undefined;
            if (event.chatId) await chatInvitationStore?.refused(event.chatId, reason, invitedAt);
        },
    });
}

async function connectSpeechIntent(): Promise<void> {
    if (!cognitionLanes) return;
    await attachSpeechIntentIndependentCharacter(cognitionLanes, {
        // v0.8.15.19 (B29): the speech stream goes to Akane Chat only (there is no local browser stream any more).
        stream: (chatId, event) => {
            if (independentCharacterTransportChat(chatId) && independentCharacterPhase3) {
                void independentCharacterPhase3.emitSpeechStream(chatId, event).catch((error) => console.error(`[IndependentCharacterIF] speech stream failed: ${String(error)}`));
            }
        },
        activity: (chatId) => chatActivity.begin(chatId),
        history: independentCharacterCanonicalHistory,
        externalChat: independentCharacterSpeechChat, // v0.8.15.66: Akane Chat's chats and the venue's current threads
        externalOwnerCharacterId: independentCharacterOwnerCharacterId,
        externalCommit: publishIndependentCharacterSpeechCommit,
        // Creating a chat: anyone it has been in a chat with may be invited (ID and name only), never itself.
        knownPeople: () => independentCharacterKnownPeople(),
        // v0.8.13.10: the chats being set up (its own invitations not answered yet, invitations it has not answered).
        pendingChats: () => { void refreshPendingChats(); return pendingChatsSnapshot; },
        selfIds: () => { const resolution = resolveIndependentCharacterHandshakeConfig(); return resolution.ok ? [resolution.config.instanceId, resolution.config.characterId] : []; },
        createChat: async (_characterId, request) => {
            if (!independentCharacterPhase3 || !chatCreationStore) throw new Error("Akane Chat is not connected.");
            const requestId = maintenanceUuid();
            await chatCreationStore.requested({ requestId, ...request, requestedAt: new Date().toISOString() });
            await independentCharacterPhase3.publishChatCreateRequest({ requestId, ...request });
            void refreshPendingChats();
        },
        // v0.8.13.2: a Human-type Character may ask, in its 1:1 chat (whose ID is the instance ID), to go to the hospital
        // for its cyberization, while no request is pending; Akane Chat then asks that person.
        cyberization: cyberizationStore,
        researchRemark: researchRemarkStore,
        cyberizationRequestChoice: async (characterId, candidateChatIds) => {
            const resolution = resolveIndependentCharacterHandshakeConfig(), store = cyberizationStore;
            if (!resolution.ok || !store) return null;
            const ownChatId = resolution.config.instanceId;
            const pending = await store.pending();
            if (!cyberizationOptionAvailable({ sex: CHARACTERS[characterId]?.config.sex, ownChatId, candidateChatIds,
                ownChatIsIndividual: CHATS[ownChatId]?.kind === "individual", pending: Boolean(pending) })) return null;
            const declined = await store.lastDeclined();
            return { chatId: ownChatId, ...(declined?.answeredAt ? { lastDeclinedAt: declined.answeredAt } : {}) };
        },
        requestCyberization: async (_characterId, chatId) => {
            if (!independentCharacterPhase3 || !cyberizationStore) throw new Error("Akane Chat is not connected.");
            if (await cyberizationStore.pending()) return;
            const requestId = maintenanceUuid();
            await cyberizationStore.requested({ requestId, chatId });
            try { await independentCharacterPhase3.publishCyberizationRequest({ requestId, chatId }); }
            catch (error) { await cyberizationStore.answer(requestId, "rejected", "not_sent"); throw error; }
            console.log(`[Cyberization] asked to go to the hospital in ${chatId} (${requestId}).`);
        },
        externalAttachment: async (chatId, ref) => {
            // v0.8.15.67: a file attached to a note of the venue (Misskey) is read from the venue.
            if (misskeyVenue?.isVenueChat(chatId)) return await misskeyVenue.loadAttachment(chatId, ref);
            if (!independentCharacterPhase5) throw new Error("Independent Character Phase 5 attachment transport is unavailable.");
            return await independentCharacterPhase5.loadAttachment(chatId, ref);
        },
        // v0.8.15.170: the images the Character draws or edits are placed in Akane Chat (not in a venue; chat.ts checks the chat).
        externalUploadAttachment: async (chatId, name, mimeType, bytes) => {
            if (!independentCharacterPhase5 || !independentCharacterPhase4Chat(chatId)) throw new Error("Independent Character attachment upload is unavailable for this chat.");
            return await independentCharacterPhase5.uploadAttachment(chatId, name, mimeType, bytes);
        },
        externalAttachmentBytes: async (chatId, ref) => {
            if (!independentCharacterPhase5 || !independentCharacterPhase4Chat(chatId)) throw new Error("Independent Character attachment transport is unavailable for this chat.");
            return await independentCharacterPhase5.attachmentBytes(chatId, ref);
        },
        externalDrawsDiagrams: () => independentCharacterPhase2.drawsDiagrams(), // T322
        externalSchedule: async (chatId) => await independentCharacterPhase6?.scheduleForChat(chatId) ?? null,
        externalLorebook: async (chatId) => await chatLorebooks.entries(chatId), // v0.8.19.238
        externalErrorRecord: async (chatId) => await errorRecords.take(chatId), // T294
        externalScheduleChange: async (characterId, plan) => independentCharacterPhase6
            ? await independentCharacterPhase6.requestScheduleChange(characterId, plan)
            : { chatId: plan.chatId, ok: false, error: "Independent Character Phase 6 schedule transport is unavailable." },
        externalReminders: {
            pending: async (characterId, chatId) => await independentCharacterPhase6?.pendingReminders(characterId, chatId) ?? [],
            received: async (characterId, chatId, reminders) => { await independentCharacterPhase6?.receiveReminders(characterId, chatId, reminders); },
        },
        turnId: (chatId) => independentCharacterPhase4Chat(chatId) ? independentCharacterPhase3?.turnIdForChat(chatId) : undefined,
    });
}

function mutationAllowed(req: IncomingMessage, res: ServerResponse, options: { withoutToken?: boolean } = {}): boolean {
    if (!isAllowedBrowserOrigin(req)) {
        json(res, 403, { error: "Cross-origin request denied" });
        return false;
    }
    // v0.8.15.8 / v0.8.15.19: the diagnostic routes that write need this Character's token (bearerTokenAccepted).
    // Only the Launcher's shutdown (which names the process it stops) goes without it.
    if (!options.withoutToken && !bearerTokenAccepted(req)) {
        json(res, 401, { error: "This Character's bearer token is required." });
        return false;
    }
    if (shutdownInProgress) {
        json(res, 503, { error: "Independent Character is shutting down." });
        return false;
    }
    return true;
}

function json(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, {
        ...SECURITY_HEADERS,
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
    });
    res.end(JSON.stringify(body));
}

/** A request's JSON body, whatever its size (v0.8.23.3, T102: readRequestBody; it was refused past 1 MiB). */
async function readJsonBody(req: IncomingMessage): Promise<unknown> {
    const text = (await readRequestBody(req)).toString("utf8");
    return JSON.parse(text || "{}");
}

// Do not call recheck(), initialize(), schedule(), Worker RPC, or persistence from this read.
function cognitionDiagnostic(character: CharacterConfig) {
    return buildCognitionDiagnostic(character, {
        snapshot: cognitionLanes?.researchSnapshot(character.id) ?? null,
        scheduler: autonomousResearchScheduler.status(), activity: semanticKnowledgeWorkers.researchStatus(character.id),
        conversing: chatActivity.isBusy(character.id), timeZone: characterTimeZone(),
        available: !shutdownInProgress && semanticKnowledgeStatus !== null,
        acquiredIdentities: acquiredIdentityEnabled(character) ? loadAcquiredIdentities(character.id, undefined, null) : [], // v0.8.15.18; T132: of every memory (R27)
    });
}

/**
 * Akane Chat's character management (independent-character-management.ts): in-process paths restricted to this
 * Character, so the change is applied without a restart. v0.8.15.19 (B29): the older local admin routes that used the
 * same functions are gone.
 */
/** What a Character without a card file has of a card's texts: none. */
const NO_CARD: { personality?: string; description?: string; scenario?: string } = {};
const characterManagementHooks: CharacterManagementHooks = {
    character: (characterId) => getCharacterConfigs().find((item) => item.id === characterId),
    card(characterId) {
        const { filePath, cardFile } = getCharacterCardPathForAdmin(characterId);
        const card = requiredCharacterCard(filePath); // v0.8.22.37 (R10): the one reader of a card as stored data
        return { cardFile, keyword: card.keyword, description: card.description, personality: card.personality, firstMes: card.firstMes, assets: card.assets, ...cardEditorFields(card) }; // T279; T280
    },
    features: () => getFeatureConfig(),
    timeZone: () => characterTimeZone(),
    apiKeyConvention: () => ({ ...GLOBAL_API_KEY_ENVS }),
    modelOptions(characterId, preferredProvider) {
        adoptPendingCustomModels(); // v0.8.18.11: a custom AI model given meanwhile is offered at once
        adoptPendingImageModels(); // v0.8.19.177: and the local image models given meanwhile (Akane Chat hands those a server holds)
        const models = availableCharacterModels(characterId);
        // v0.8.15.18: the Embedding model too (shown under the fallback orders; embedding-summary.ts).
        return { models, defaultModelId: chooseDefaultCharacterModelId(models.filter((model) => model.registered !== false), preferredProvider, getDefaultModelSetting() /* T339: the settings' default AI model first */), routeModels: routeModelLabels(), embedding: embeddingModelSummary(),
            imageModels: trialImageModelOptions(characterId) }; // v0.8.19.153: [Compare AI models]'s image models
    },
    cardPng(characterId) {
        const { filePath } = getCharacterCardPathForAdmin(characterId);
        return exportedCardFile(filePath); // T280: with modification_date the time of the export
    },
    async updateSettings(characterId, input) {
        const longTermMemoryBefore = characterUsesLongTermMemory(characterId);
        adoptPendingCustomModels(); // T346: the AI model chosen may be one given just now (a router's, a local LLM's)
        const saved = upsertCharacter(input, characterId);
        const updated = followDefaultModel() ?? saved; // T339: saved as following the default AI model: it has that model at once
        await ownSettingsChanged(characterId);
        // v0.8.10.8: long-term memory ON/OFF applies at once. The Character's own store always exists (includeDisabled),
        // and recall, Active Context and the nightly consolidation read the setting each time, so nothing is restarted.
        const longTermMemoryAfter = characterUsesLongTermMemory(characterId);
        if (longTermMemoryAfter !== longTermMemoryBefore) {
            console.log(`[LongMemory] ${updated.name}: long-term memory switched ${longTermMemoryAfter ? "ON" : "OFF"} (applies now${longMemoryWriteStore ? "" : "; the long-term memory store is unavailable, see the startup log"})`);
        }
        return updated;
    },
    async updateDescription(characterId, update) {
        const { filePath, cardFile } = getCharacterCardPathForAdmin(characterId);
        const card = updateCharacterCardInPng(filePath, update);
        reloadCharacters();
        return { cardFile, keyword: card.keyword, description: card.description, personality: card.personality, firstMes: card.firstMes, ...cardEditorFields(card) }; // T280
    },
    async replaceImage(characterId, png) {
        const { cardFile } = replaceCharacterCardImage(characterId, png);
        reloadCharacters();
        try { await independentCharacterPhase2.republishAvatar(); }
        catch (error) { console.warn(`[CharacterManagement] avatar publish to Akane Chat failed; it is retried on the next sync: ${error instanceof Error ? error.message : String(error)}`); }
        return { cardFile };
    },
    apiKeyStatus: () => apiKeySlotStatus(),
    setApiKey(slot, key) {
        if (isRouterSlot(slot)) adoptPendingCustomModels(); // the router's URL given just before its key (T333): the key goes to no former address
        setApiKeySlot(slot as ApiKeySlot, key); // v0.8.15.139: a default Embedding model it gives is used at once (embedding-client.ts AutoEmbeddingClient)
        refreshIndependentCharacter();
        return apiKeySlotStatus();
    },
    shutdown() {
        shutdownInProgress = true;
        void requestGracefulShutdown("Character management");
    },
    // v0.8.10.9: the same read-only diagnostic as GET /api/cognition/status, for Akane Chat's avatar hover.
    cognitionStatus: (character) => cognitionDiagnostic(character),
    // v0.8.15.77: the character editor's [Detailed settings] (its own models.json; saved into the request taken at the next start).
    modelDetails: (modelId) => ownModelDetails(modelId),
    // v0.8.15.156: the card's size for an AI model (its own models.json; a local LLM that has answered with its own ratio).
    cardBudget(characterId, body) {
        const own = getCharacterConfigs().find((item) => item.id === characterId);
        const modelId = typeof body.model === "string" && body.model.trim() ? body.model.trim() : own?.model ?? "";
        const config = getModelConfig(modelId);
        if (!config) throw new ManagementError(400, "unknown_model", `The AI model ${modelId || "(none)"} is not in models.json.`);
        // v0.8.22.37 (R10): a card that cannot be read is the request's error (the budget was counted as if there were no card).
        const card: { personality?: string; description?: string; scenario?: string } = storedCharacterCard(getCharacterCardPathForAdmin(characterId).filePath) ?? NO_CARD;
        const text = (value: unknown, kept: string | undefined): string => (typeof value === "string" ? value : kept ?? "");
        return cardBudget({ personality: text(body.personality, card.personality), description: text(body.description, card.description), scenario: text(body.scenario, card.scenario) }, // T280
            config, cognitionInputBudget({ id: config.id, maxTokens: config.maxTokens, route: [config] }));
    },
    saveModelDetails: (modelId, fields) => saveOwnModelDetails(modelId, fields),
    // v0.8.19.107: [Compare AI models] of Akane Chat: one reply with another AI model it can use (its key or its server), nothing kept.
    trialReply: (characterId, body) => trialReplyOf(characterId, body),
    // v0.8.15.125: the Embedding model ([Detailed settings] of the character editor).
    embedding: (modelId) => ownEmbedding(modelId),
    saveEmbedding: (body) => saveOwnEmbedding(body),
    saveDefaultModel: (body) => saveOwnDefaultModel(body.model), // v0.8.22.51 (R01): Akane Chat asks; the Character writes its own settings
    checkEmbedding: (characterId, body) => checkEmbedding(body, characterId),
    // v0.8.15.174: the local image servers in [Detailed settings]; the check reads the server's /health and /v1/models with this Character's key variable when named
    imageModels: () => ownImageModels(),
    saveImageModels: (body) => saveOwnImageModels(body),
    imageModel: () => ownImageModel(), // v0.8.15.176 (v0.8.18.11: the options only; the choice is a field of the AI model)
    testImageModel: (body) => testOwnImageModel(body),
    checkImageServer: (body) => checkImageServer(String(body.baseUrl ?? ""), { apiKey: typeof body.apiKeyEnv === "string" && body.apiKeyEnv ? process.env[body.apiKeyEnv] ?? null : null }),
    // v0.8.15.121: the editor's [Social networks and boards] (venue-settings.ts).
    venues: () => venueSettings(venueSettingsDeps),
    saveVenue: (kind, body) => saveVenueSettings(venueSettingsDeps, kind, body),
    connectVenue: (kind, connect) => connectVenue(venueSettingsDeps, kind, connect),
    checkVenue: (kind, body) => checkVenueSettings(venueSettingsDeps, kind, body),
    // v0.8.10.5: one sentence in the Character's own words before maintenance (Heaven's Door).
    async announceMaintenance() {
        const speech = maintenanceSpeechDeps("MaintenanceAnnouncement");
        if ("reason" in speech) return { posted: false, reason: speech.reason };
        const outbox = speech.outbox;
        const result = await announceMaintenance({
            ...speech.deps,
            pending: (sequence) => outbox.durablePending(sequence),
            withdraw: (sequence) => outbox.withdrawDurable(sequence),
            // v0.8.13.9: kept until the Character is back and has said so there.
            recordAway: (chatId, message) => recordMaintenanceAway(maintenanceAwayFile(), { chatId, message, leftAt: new Date().toISOString() }),
        });
        console.log(`[CharacterManagement] maintenance announcement: ${result.posted ? `posted to ${result.chatId}` : `not posted (${result.reason})`}`);
        return result;
    },
};

/** What the maintenance sentences (before and after) need: the Character, its chats, its speech model and the outbox. */
function maintenanceSpeechDeps(label: string): { reason: string } | { deps: Omit<AnnouncementDeps, "pending" | "withdraw">; outbox: NonNullable<typeof independentCharacterPhase3> } {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    if (!resolution.ok || !independentCharacterPhase3) return { reason: "The Akane Chat connection is not configured." };
    const { instanceId, characterId } = resolution.config;
    const character = CHARACTERS[characterId];
    if (!character) return { reason: "The Character is not loaded." };
    const outbox = independentCharacterPhase3;
    return { outbox, deps: {
        characterName: character.name,
        identity: character.semanticInterpretationContext,
        connected: () => independentCharacterPhase2.connectionSnapshot().state === "connected",
        chats: () => independentCharacterPhase2.activeChats()
            .filter((chat) => projectIndependentCharacterChat(chat.id))
            .map((chat) => ({ id: chat.id, title: CHATS[chat.id]?.title ?? chat.title, kind: chat.kind })),
        history: async (chatId) => await independentCharacterCanonicalHistory(chatId) ?? [],
        async generate({ system, user, languageChatId, signal }) {
            const primary = character.model instanceof ConfiguredFallbackModel ? character.model.id : character.config.model;
            const route = characterInternalModelRouteForPurpose(primary, "speech");
            const model = new ConfiguredFallbackModel(route[0]!.id, undefined, route.map((entry) => entry.id));
            return await model.streamText({
                getApiKey: (provider, configuredEnvName) => getCharacterApiKey(character, provider, configuredEnvName),
                system, messages: [{ role: "user", content: user }], allowWebSearch: false, signal,
                logLabel: `${label}:${character.name}`, languageContext: llmLanguageContextForChat(languageChatId),
                telemetry: { characterId, purpose: "speech" }, onText() {},
            });
        },
        publish: (chatId, content) => sayRemembered({ chatId, turnId: maintenanceUuid(), generationId: maintenanceUuid(), processingStartedAt: new Date().toISOString(), content }, {
            remember: (said) => appendMessage(said.chatId as ChatId, characterId, said.content, new Date().toISOString(),
                { speakerName: character.name, processingStartedAt: said.processingStartedAt, turnId: said.turnId, generationId: said.generationId }),
            send: (said) => outbox.publishSpeechCommit({ ...said, speakerId: instanceId, speakerName: character.name }),
        }),
    } };
}

/**
 * v0.8.13.9: back from maintenance, the Character says so once where it said it would be away (checked every minute
 * once connected). After a few failed tries in one run it lets it go, so it is not said long afterwards.
 */
const MAINTENANCE_RETURN_TRIES = 3;
let maintenanceReturnRun: Promise<void> | null = null;
let maintenanceReturnFailures = 0;
function runMaintenanceReturn(): Promise<void> {
    if (maintenanceReturnRun) return maintenanceReturnRun;
    maintenanceReturnRun = (async () => {
        const file = maintenanceAwayFile();
        const away = loadMaintenanceAway(file);
        if (!away || shutdownInProgress) return;
        const speech = maintenanceSpeechDeps("MaintenanceReturn");
        if ("reason" in speech) return;
        if (!speech.deps.connected()) return;
        const result = await announceReturn({ ...speech.deps, away });
        if (result.done || ++maintenanceReturnFailures >= MAINTENANCE_RETURN_TRIES) rmSync(file, { force: true });
        console.log(`[CharacterManagement] back from maintenance: ${result.posted ? `said so in ${result.chatId}` : `not said (${result.reason})${result.done || maintenanceReturnFailures >= MAINTENANCE_RETURN_TRIES ? "" : "; tried again later"}`}`);
    // v0.8.22.23: a record that cannot be read is said once by the entry (this is tried again and again); anything else here
    })().catch((error) => sayUnlessSaid(error, (message) => console.error(`[CharacterManagement] back from maintenance: ${message}`))).finally(() => { maintenanceReturnRun = null; });
    return maintenanceReturnRun;
}

/**
 * v0.8.13.10: what the new-chat choice shows of chats being set up. Kept up to date from the Character's own records
 * (its invitations and creation requests) when they change and each time the choice is offered; the choice reads the
 * latest snapshot (it is decided without waiting for files).
 */
let pendingChatsSnapshot: PendingChat[] = [];
const PENDING_CREATION_DAYS = 14;
async function refreshPendingChats(): Promise<void> {
    try {
        const resolution = resolveIndependentCharacterHandshakeConfig();
        if (!resolution.ok) return;
        const selfIds = [resolution.config.instanceId, resolution.config.characterId];
        if (!chatInvitationStore || !chatCreationStore) return; // not set up yet: nothing being set up is shown
        const invitations = await chatInvitationStore.all();
        const created = await chatCreationStore.created();
        // 0.9.9.1.3 (T54): what is shown is worked out by pendingChatsOf (chat-invitations.ts)
        pendingChatsSnapshot = pendingChatsOf({ invitations, created, chats: independentCharacterPhase2.knownChats(), selfIds, now: Date.now(), days: PENDING_CREATION_DAYS });
    } catch (error) { console.error(`[ChatCreate] pending chats: ${error instanceof Error ? error.message : String(error)}`); }
}

/** v0.8.19.107: one reply of the comparison of AI models: a model this Character can use, in a chat Akane Chat gave it. */
/** v0.8.19.153 (the image models in [Compare AI models]): the image models this Character can call now, for the pull-downs. */
function trialImageModelOptions(characterId: string): Array<{ id: string; label: string; provider: string; pricing?: unknown }> {
    return characterUsableImageModels(characterId).map((entry) => ({ id: entry.id, label: entry.label, provider: entry.provider, ...(entry.pricing ? { pricing: entry.pricing } : {}) }));
}
/** v0.8.19.153: a window's image model must be one this Character can call now ("": the AI model's own). */
function assertTrialImageModel(characterId: string, imageModelId: string): void {
    if (imageModelId && !characterUsableImageModels(characterId).some((entry) => entry.id === imageModelId)) {
        throw new TrialReplyError("image_model_not_available", `The image model ${imageModelId} cannot be used by this Character now (no API key, or no local server).`);
    }
}

async function trialReplyOf(characterId: string, body: Record<string, unknown>): Promise<unknown> {
    const character = CHARACTERS[characterId];
    if (!character) throw new ManagementError(404, "character_not_found", `Character ${characterId} is not loaded.`);
    const request = parseTrialRequest(body, { id: character.id, name: character.name });
    if (!availableCharacterModels(characterId).some((model) => model.id === request.modelId && model.registered !== false)) {
        throw new TrialReplyError("model_not_available", `The AI model ${request.modelId} cannot be used by this Character now (no API key, or no local server).`);
    }
    if (!CHATS[request.chatId]?.participantIds.includes(characterId)) throw new TrialReplyError("chat_not_found", `Chat ${request.chatId} is not a chat of this Character.`);
    assertTrialImageModel(characterId, request.imageModelId); // v0.8.19.153
    return await trialCharacterReply({ ...request, characterId, cognitionLanes: cognitionLanes ?? undefined });
}

/** v0.8.10.15: labels for every model a route can name, including ones that cannot be selected. */
function routeModelLabels() {
    return getModelConfigs().map((model) => ({ id: model.id, label: shownModelLabel(model), provider: model.provider, /* v0.8.19.31: a local model as "(local:<address>)" */ apiKeyEnv: model.apiKeyEnv ?? GLOBAL_API_KEY_ENVS[model.provider] }));
}

function refreshIndependentCharacter(): void {
    reloadCharacters();
    cognitionLanes?.restoreActiveContexts();
    reloadChats();
    autonomousResearchScheduler.recheck();
}
/** What follows a change of this Character's own settings (a save of the editor; T339: its AI model following the settings' default): research, Semantic Knowledge and the Character made from them. */
async function ownSettingsChanged(characterId: string): Promise<void> {
    autonomousResearchScheduler.recheck();
    cognitionLanes?.invalidateSemantic(characterId);
    semanticKnowledgeStatus = await semanticKnowledgeWorkers.initialize(independentCharacterConfigs());
    refreshIndependentCharacter();
}
// The default AI model or the AI models changed while it runs (config.ts whenConfigurationChanges): the Character made from them is made again.
// T339: with its own AI model changed (it follows the default), as after a save of its settings.
whenConfigurationChanges((followed) => {
    if (!followed) { refreshIndependentCharacter(); return; }
    void ownSettingsChanged(followed).catch((error: unknown) => console.error(`[ERROR] [Model] the Character could not be made again after its AI model followed the default AI model: ${error instanceof Error ? error.message : String(error)}`));
});

/** v0.8.19.169: a route of this server outside /api/independent-character/v1/*: true when it answered the request. */
type DiagnosticRoute = (req: IncomingMessage, res: ServerResponse) => boolean | Promise<boolean>;

/**
 * answers POST /api/admin/shutdown. The Launcher's request to stop this process.
 * v0.8.13.34: the Launcher names the process it means to stop (from its lock); any other process on this port refuses.
 */
function shutdownRoute(req: IncomingMessage, res: ServerResponse): boolean {
    if (req.method !== "POST" || req.url !== "/api/admin/shutdown") return false;
    if (!mutationAllowed(req, res, { withoutToken: true })) return true;
    if (req.headers["x-yaori-target-pid"] !== undefined && req.headers["x-yaori-target-pid"] !== String(process.pid)) { json(res, 409, { error: "This is not the process the shutdown was meant for.", code: "not_target" }); return true; }
    shutdownInProgress = true;
    json(res, 202, { ok: true, status: "shutting-down" });
    setImmediate(() => { void requestGracefulShutdown("HTTP API"); });
    return true;
}

/** answers GET /api/cognition/status?characterId=: one Character's cognition, read on the main thread without changing anything (same-origin pages only). */
function cognitionStatusRoute(req: IncomingMessage, res: ServerResponse): boolean {
    if ((req.url ?? "").split("?", 1)[0] !== "/api/cognition/status") return false;
    if (req.method !== "GET") { json(res, 405, { error: "Method not allowed" }); return true; }
    if (!isAllowedBrowserOrigin(req) || req.headers["sec-fetch-site"] === "cross-site") {
        json(res, 403, { error: "Cross-origin request denied" }); return true;
    }
    const ids = new URL(req.url!, "http://127.0.0.1").searchParams.getAll("characterId");
    if (ids.length !== 1 || !ids[0]?.trim() || ids[0].length > 160) {
        json(res, 400, { error: "One characterId is required" }); return true;
    }
    const character = getCharacterConfigs().find((entry) => entry.id === ids[0]);
    if (!character) { json(res, 404, { error: "Unknown character" }); return true; }
    json(res, 200, cognitionDiagnostic(character));
    return true;
}

/** answers GET /api/semantic-knowledge/status: what Semantic Knowledge and its research scheduler are doing, or 503 with why it did not start. */
function semanticKnowledgeStatusRoute(req: IncomingMessage, res: ServerResponse): boolean {
    if (req.method !== "GET" || req.url !== "/api/semantic-knowledge/status") return false;
    if (semanticKnowledgeStatus) json(res, 200, { ...semanticKnowledgeStatus,
        autonomousResearchSchedulerEnabled: autonomousResearchScheduler.status().enabled,
        autonomousResearchScheduler: autonomousResearchScheduler.status() });
    else json(res, 503, {
        enabled: false,
        foundationOnly: false,
        ingestionEnabled: true,
        revalidationEnabled: true,
        recallEnabled: true,
        interpretationEnabled: true,
        researchSafetyEnabled: true,
        autonomousResearchEnabled: true,
        autonomousResearchSchedulerEnabled: false,
        error: semanticKnowledgeInitError ?? "Semantic Knowledge foundation is unavailable",
    });
    return true;
}

/** v0.8.19.169: the Character a Semantic Knowledge request names in its body ("" when it names none). */
function requestedResearchCharacterId(body: unknown): string {
    return body && typeof body === "object" && "characterId" in body
        && typeof body.characterId === "string" ? body.characterId.trim() : "";
}

/**
 * answers GET and POST /api/semantic-knowledge/* (after the status): the request goes to the Semantic Knowledge workers and is
 * aborted when the client leaves. After a POST that did something the status is read again.
 */
async function semanticKnowledgeRoute(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if ((req.method !== "GET" && req.method !== "POST") || !req.url?.startsWith("/api/semantic-knowledge/")) return false;
    if (req.method === "POST" && !mutationAllowed(req, res)) return true;
    const body = req.method === "POST" ? await readJsonBody(req) : undefined;
    const abortController = new AbortController();
    let completed = false;
    res.on("close", () => { if (!completed) abortController.abort(); });
    const researchCharacterId = requestedResearchCharacterId(body);
    const result = await semanticKnowledgeWorkers.http({
        method: req.method, url: req.url, body, characters: independentCharacterConfigs(),
        ...(req.method === "POST" && req.url === "/api/semantic-knowledge/autonomous-research" ? {
            researchActiveContexts: researchCharacterId
                ? { [researchCharacterId]: cognitionLanes?.researchSnapshot(researchCharacterId) ?? null } : {},
        } : {}),
        definitions: Object.fromEntries(Object.values(CHARACTERS).map((character) =>
            [character.id, { semanticInterpretationContext: character.semanticInterpretationContext, interestProfileContext: character.interestProfileContext }])),
    }, abortController.signal);
    completed = true;
    const skippedResearch = req.url === "/api/semantic-knowledge/autonomous-research"
        && (result.body as { status?: string } | null)?.status === "skipped";
    if (req.method === "POST" && !skippedResearch) await initializeSemanticKnowledge();
    json(res, result.status, result.body);
    return true;
}

/** answers GET /api/long-memory/status: the long-term memory scheduler's state, or 503 with why it did not start. */
function longMemoryStatusRoute(req: IncomingMessage, res: ServerResponse): boolean {
    if (req.method !== "GET" || req.url !== "/api/long-memory/status") return false;
    if (longMemoryScheduler) json(res, 200, longMemoryScheduler.status());
    else json(res, 503, {
        enabled: false,
        foundationOnly: false,
        extractionEnabled: false,
        embeddingEnabled: false,
        embeddingProvider: "none",
        embeddingModel: "disabled",
        error: longMemoryInitError ?? "Long-term memory extraction is unavailable",
    });
    return true;
}

/** answers GET /api/long-memory/memories?characterId=&limit=&includeInactive=: the newest memories (1 to 200, 50 when not given); with includeInactive their history and relations. */
function longMemoryListRoute(req: IncomingMessage, res: ServerResponse): boolean {
    if (req.method !== "GET" || !req.url?.startsWith("/api/long-memory/memories")) return false;
    if (!longMemoryWriteStore) {
        json(res, 503, { error: longMemoryInitError ?? "Long-term memory database is unavailable" });
        return true;
    }
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    const characterId = url.searchParams.get("characterId")?.trim() || undefined;
    if (characterId && !CHARACTERS[characterId]) {
        json(res, 400, { error: `Unknown characterId: ${characterId}` });
        return true;
    }
    const rawLimit = Number(url.searchParams.get("limit") ?? "50");
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.trunc(rawLimit))) : 50;
    const includeInactive = url.searchParams.get("includeInactive") === "1" || url.searchParams.get("includeInactive") === "true";
    if (includeInactive) {
        const memories = longMemoryWriteStore.memoryHistory(characterId, limit);
        const memoryIds = memories.map((memory) => memory.id);
        const relations = longMemoryWriteStore.memoryRelations(memoryIds);
        json(res, 200, { memories, relations });
    } else {
        json(res, 200, { memories: longMemoryWriteStore.recentMemories(characterId, limit) });
    }
    return true;
}

/** answers POST /api/long-memory/search { characterId, query, limit }: a Character's memories nearest to the query by the embedding (1 to 50 results, 10 when not given). */
async function longMemorySearchRoute(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (req.method !== "POST" || req.url !== "/api/long-memory/search") return false;
    if (!mutationAllowed(req, res)) return true;
    if (!longMemoryWriteStore || !longMemoryVectorSearch) {
        json(res, 503, { error: longMemoryInitError ?? "Long-term memory vector search is unavailable" });
        return true;
    }
    if (!longMemoryVectorSearch.enabled()) {
        json(res, 503, { error: "LongMemory vector search is unavailable while embedding is disabled, unconfigured, or migrating to the selected model" });
        return true;
    }
    const body = await readJsonBody(req) as { characterId?: unknown; query?: unknown; limit?: unknown };
    const requestedCharacterId = typeof body.characterId === "string" ? body.characterId.trim() : "";
    const query = typeof body.query === "string" ? body.query.trim() : "";
    if (!requestedCharacterId || !CHARACTERS[requestedCharacterId]) {
        json(res, 400, { error: `Unknown characterId: ${requestedCharacterId || "(empty)"}` });
        return true;
    }
    if (!query) {
        json(res, 400, { error: "query is required" });
        return true;
    }
    if (query.length > 12000) {
        json(res, 400, { error: "query is too long (max 12000 characters)" });
        return true;
    }
    const rawLimit = Number(body.limit ?? 10);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(50, Math.trunc(rawLimit))) : 10;
    const results = await longMemoryVectorSearch.search(requestedCharacterId, query, limit);
    json(res, 200, {
        characterId: requestedCharacterId,
        embeddingProvider: longMemoryVectorSearch.client.provider,
        embeddingModel: longMemoryVectorSearch.client.model,
        results,
    });
    return true;
}

// v0.8.15.19 (B29): besides /api/independent-character/v1/*, the Character answers only the Launcher's
// shutdown and the read-mostly diagnostic routes below. The old single-process UI's routes are gone.
// v0.8.19.169: one function per route, asked in this order (the status before the other Semantic Knowledge routes).
const DIAGNOSTIC_ROUTES: readonly DiagnosticRoute[] = [
    shutdownRoute, cognitionStatusRoute, semanticKnowledgeStatusRoute, semanticKnowledgeRoute,
    longMemoryStatusRoute, longMemoryListRoute, longMemorySearchRoute,
];

/** v0.8.19.169: a request that threw: 500 with the message, or, when the answer had begun, a last "fatal" line. */
function answerRequestFailure(req: IncomingMessage, res: ServerResponse, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[HTTP] ${req.method ?? "UNKNOWN"} ${req.url ?? ""} failed: ${errorDetail(error)}`);
    if (!res.headersSent) json(res, 500, { error: message });
    else if (!res.destroyed) res.end(`${JSON.stringify({ type: "fatal", message })}\n`);
}

/** T297: a request as the shutdown names it while it waits for it ("METHOD path", without the query). */
function requestName(req: IncomingMessage): string {
    return `${req.method ?? "?"} ${(req.url ?? "").split("?", 1)[0]}`;
}

/** T301: what this Character is doing now, said in /info for the dot on its icon in Akane Chat (presence.ts; asleep as sleep-clock.ts counts it, replying while it answers a wake or speaks: chat.ts speechBusy, chatActivity). */
function presenceNow(): CharacterPresence {
    const research = autonomousResearchScheduler.status();
    return characterPresence({ asleep: sleepState(independentCharacterOwnerId).asleep, replying: speechBusy() || chatActivity.isBusy(independentCharacterOwnerId),
        researching: research.state === "running" && research.characterId === independentCharacterOwnerId });
}
const server = createServer(async (req, res) => {
    if (refusedOrLlmCalls(req, res)) return;
    let completeRequest!: () => void;
    const requestCompletion = new Promise<void>((resolve) => { completeRequest = resolve; });
    activeRequestCompletions.set(requestCompletion, requestName(req));
    try {
        if (await handleIndependentCharacterHandshakeRequest(req, res, VERSION, { chatConnection: independentCharacterPhase2.connectionSnapshot(), presence: presenceNow(), venues: connectedVenues(venueSettingsDeps) /* T339 */ })) return;
        if (independentCharacterPhase3 && await independentCharacterPhase3.handleRequest(req, res)) return;
        if (await handleIndependentCharacterManagementRequest(req, res, characterManagementHooks)) return;
        if (await independentCharacterPhase2.handleInbox(req, res)) return;
        if (!startupReady) {
            json(res, 503, { error: "Independent Character is starting", code: "starting" }); // T296: the Launcher's stop asks again until it is taken (launcher.js notAskedYet)
            return;
        }
        for (const route of DIAGNOSTIC_ROUTES) {
            if (await route(req, res)) return;
        }
        if (req.method === "GET") {
            json(res, 404, { error: "Not found" });
            return;
        }

        json(res, 405, { error: "Method not allowed" });
    } catch (error) {
        answerRequestFailure(req, res, error);
    } finally {
        completeRequest();
        activeRequestCompletions.delete(requestCompletion);
    }
});

server.on("error", (error) => {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EADDRINUSE") {
        console.error(`[Server] startup failed: port ${PORT} is already in use (EADDRINUSE).`);
        void closeConsoleLog().finally(() => process.exit(1));
        return;
    }
    void requestFatalExit("server error", error);
});

// v0.8.22.23 (R10): from here on (the start's own reads are done; requests are answered next) a stored file that cannot be read
// is said in the log by the entry, whoever takes its error (once while the same message repeats), as in the other programs
// that go on running
sayStoredDataErrors((message) => console.error(`[ERROR] [Stored] ${message}`));
// The Character's identity and its venue as the start resolved them (checked where they were read, above).
const startIdentity = startupIdentity.config, startVenue = { config: startupVenue.config, connect: startupVenue.connect };
type StartIdentity = typeof startIdentity;

/**
 * v0.8.22.40 (out of the callback of server.listen, by role): the Character's start, once its port is its own. What the start
 * reads of the Character's stored data is read here, in this order, before the Character says it is ready: the indexes of
 * the chats, the long-term memory (and the edits that wait), the kept Active Context, the RAG documents, the outbox and the
 * schedule. An error that leaves a step ends the start (the caller: `[Fatal] startup: ...`, code 1): the steps were the
 * body of an async callback, and an error in it ended the process only because nobody took it. (The preparation of the
 * Semantic Knowledge keeps its own catch: a failure there is a warning, and the Character goes on without it.)
 */
async function startCharacter(): Promise<void> {
    const identity = startIdentity;
    if (await stoppedForUnusableChats()) return;
    await initializeLongTermMemory();
    cognitionLanes = new CognitionLaneCoordinator(longMemoryRecall ?? undefined, semanticKnowledgeWorkers, activeContextStore);
    setSleepClock(characterTimeZone); // T300: from now on a Human or Prosthetic Character sleeps at night, in the app's time zone
    await initializeSemanticKnowledge();
    cognitionLanes.restoreActiveContexts();
    readRagDocuments(); // v0.8.22.40 (R10): a list or a document that is there and cannot be read stops the start here (it stopped it later, from the background, by an error nobody took)
    await startAttachmentsAndSchedule(identity, await startOutboxAndAgents(identity));
    configureIndependentCharacterPhase3Hooks();
    await connectSpeechIntent();
    startupReady = true;
    // Character lifecycle is local. Akane Chat is an external bulletin board and cannot
    // move the Character into syncing/degraded states merely by being absent or reconnecting.
    setCharacterLifecycleState("ready");
    console.log(independentCharacterHandshakeStartupSummary());
    void loadRememberedPeople();
    startBackgroundWork(identity);
    await runPubertyChecks();
    setInterval(() => { void runPubertyChecks(); }, 60_000).unref?.();
    console.log("[AutonomousResearch] scheduler=enabled / poll=60s / idle-participating-chats-only / character-schedule / ActiveContext-top3 / model-cadence=per-character-interval(default=30m)");
    logStartupConfiguration();
}

/** The chats' indexes are checked (and made again from the records); true when one could not be: the Character stops. */
async function stoppedForUnusableChats(): Promise<boolean> {
    // v0.8.15.48: a chat record without its index is reported here; v0.8.15.53: and rebuilt. v0.8.15.57 (decided by the
    // owner): if a rebuild fails, the Character stops ([ERROR] is in the log) rather than run with that record unusable.
    const unusableChats = await checkStoredChatIndexes();
    if (unusableChats.length > 0) {
        console.error(`[ERROR] [Startup] the index of ${unusableChats.length === 1 ? "chat" : "chats"} ${unusableChats.join(", ")} could not be rebuilt; the Character stops.`);
        void closeConsoleLog().finally(() => process.exit(1));
        return true;
    }
    return false;
}

/** The outbox to Akane Chat, the stores of what waits (invitations, new chats, cyberization, remarks), and the agent that answers invitations. */
async function startOutboxAndAgents(identity: StartIdentity): Promise<IndependentCharacterPhase3Outbox> {
    const outbox = independentCharacterPhase3 = new IndependentCharacterPhase3Outbox(identity.instanceId);
    await outbox.load();
    const owner = identity.characterId;
    chatInvitationStore = new ChatInvitationStore(identity.instanceId);
    chatCreationStore = new ChatCreationStore(identity.instanceId);
    cyberizationStore = new CyberizationStore(identity.instanceId);
    researchRemarkStore = new ResearchRemarkStore(identity.instanceId);
    chatInvitationAgent = new ChatInvitationAgent({
        characterId: () => owner, store: chatInvitationStore, memory: invitationMemory,
        publish: async (chatId, decision) => { await outbox.publishChatInvitationResponse(chatId, decision.accept, decision.reason, decision.invitedAt); },
    });
    chatInvitationAgent.start(); void chatInvitationAgent.kick();
    setInterval(() => { void runPendingOpenings(); }, 60_000).unref?.(); // openings not yet seen in their chats
    setInterval(() => { void runMaintenanceReturn(); }, 60_000).unref?.(); // v0.8.13.9: back from maintenance
    setTimeout(() => { void runMaintenanceReturn(); }, 10_000).unref?.();
    return outbox;
}

/** The attachments of the chats and the shared calendar (its reminders wake Speech Intent). */
async function startAttachmentsAndSchedule(identity: StartIdentity, outbox: IndependentCharacterPhase3Outbox): Promise<void> {
    independentCharacterPhase5 = new IndependentCharacterPhase5Attachments({
        instanceId: identity.instanceId,
        characterId: identity.characterId, // v0.8.15.97: its AI models read PDF attachments
        token: identity.token,
        baseUrl: resolveAkaneChatBaseUrl(),
        chatActive: independentCharacterPhase4Chat,
    });
    independentCharacterPhase6 = new IndependentCharacterPhase6Controller({
        instanceId: identity.instanceId,
        characterId: identity.characterId,
        token: identity.token,
        baseUrl: resolveAkaneChatBaseUrl(),
        outbox,
        chatActive: independentCharacterPhase4Chat,
        lastCanonicalMessageId: async (chatId) => (await independentCharacterCanonicalHistory(chatId))?.at(-1)?.id,
        wakeReminder: async (chatId) => {
            const lanes = cognitionLanes;
            const owner = independentCharacterOwnerCharacterId(chatId);
            if (!lanes || !owner || !independentCharacterPhase4Chat(chatId)) return;
            const history = await independentCharacterCanonicalHistory(chatId) ?? [];
            lanes.wakeSpeechIntent({ characterId: owner, chatId, history });
        },
    });
    await independentCharacterPhase6.load();
}

/** What goes on beside the conversation once the Character is ready: the RAG documents' reading and vectors, Akane Chat, the venue, LLM Activity, autonomous research. */
function startBackgroundWork(identity: StartIdentity): void {
    // v0.8.15.132: the RAG documents that are PDFs and not read yet are read by the Character's AI model (in the background).
    // v0.8.19.216: then the passages of the documents searched for are given their vectors by the Embedding models (rag-vectors.ts).
    // v0.8.22.40 (R10): the documents were read at the start (startCharacter); here the Character runs, and a document that
    // cannot be read by then is an error in its log (the entry says a stored file's; this line says what was not done).
    // v0.8.22.58: one run at a time (rag-pdf.ts ragPdfRuns); a damaged reading a reply finds while the Character runs asks again
    const askRagPdfs = ragPdfRuns(identity.characterId, () => ragVectorIndex.make(readRagDocuments(), identity.characterId));
    void askRagPdfs();
    whenPdfReadingDamaged(() => void askRagPdfs());
    void pictureVectorIndex.make(identity.characterId); // T160: the vectors of the pictures it remembers (picture-vectors.ts)
    independentCharacterPhase2.start();
    console.log(independentCharacterPhase2.summary());
    // v0.8.15.65: the Character's venue (Misskey), read in parallel with Akane Chat; a thread's new notes wake cognition
    // like a chat's new messages. v0.8.15.66: it speaks there too (independentCharacterSpeechChat, publish…SpeechCommit).
    // v0.8.15.121: started here unless [Disconnect] in the editor left it off (MISSKEY_CONNECT_ENV); started and stopped from the
    // editor too (venue-settings.ts) without a restart.
    if (startVenue.config && startVenue.connect) startMisskeyVenue(startVenue.config);
    else console.log(startVenue.config ? `[Misskey] venue=off (${MISSKEY_CONNECT_ENV}=off: disconnected in the editor)` : `[Misskey] venue=none (${MISSKEY_URL_ENV} and ${MISSKEY_TOKEN_ENV} are not set)`);
    llmActivityTransport.startHeartbeat({
        characterIds: () => Object.keys(CHARACTERS),
        characterName: (characterId) => CHARACTERS[characterId]?.name ?? null,
        characterPort: PORT,
        characterVersion: VERSION,
    });
    console.log(`[LLMActivity] push=${llmActivityTransport.destination} / telemetry=enabled / heartbeat=enabled`);
    autonomousResearchScheduler.start();
}

/** The lines of the start that say how the Character is configured. */
function logStartupConfiguration(): void {
    const paths = configPaths();
    logModelRoutes();
    logReproductiveState();
    console.log("[WebSearch] every configured conversation model is WebSearch-capable / character Web Search setting controls use / Autonomous Research requires Web Search ON");
    console.log(`[Config] settings=${paths.settings}`);
    console.log(`[Config] characters=${paths.characters}`);
    console.log(`[Config] models=${paths.models}`);
    console.log(`[Config] features=${paths.features}`);
    console.log(`[Config] group participation=${paths.membership}`);
    // v0.8.15.8: every slot (Anthropic and Google Gemini were missing).
    console.log(apiKeyStatusLine());

    // v0.8.15.142: the Embedding models and BM25, by rank. v0.8.19.0: BM25 always (alone without an Embedding model).
    console.log("[LongMemoryRecall] retrieval=embedding+local-FTS5-trigram (bm25=always) / merge=RRF / model-assisted=disabled");

    console.log("[ActiveContextDomain] model=aux-model / Human+Prosthetic=on / Synthetic=opt-in / fallback=aux-route / policy-refusal=next-model");
    console.log(`[Cognition] async-lanes=ActiveContext,RecentEpisodic,LongMemory,SemanticRecall,SpeechIntent / speech-blocking=CharacterCard+LiveConversation`);

    console.log("[SpeechIntent] enabled / model=aux-model / minimum-self-gap=3s / consecutive-self-limit=2");
}

/** Each Character's route of AI models, without the providers that are off. */
function logModelRoutes(): void {
    const disabledProviders = new Set(getDisabledProviders());
    for (const character of Object.values(CHARACTERS)) {
        const model = getModelConfig(character.config.model);
        const configuredRoute = model ? expandConfiguredFallbackRoute(model.id).map((item) => item.id) : [];
        const effectiveRoute = configuredRoute.filter((id) => {
            const item = getModelConfig(id);
            return item ? !disabledProviders.has(item.provider) : true;
        });
        const route = effectiveRoute.length > 0
            ? effectiveRoute.map((id) => getModelConfig(id)?.label ?? id).join(" -> ")
            : character.model.id;
        console.log(`${character.name}: ${route}`);
    }
    if (disabledProviders.size > 0 && getDetailedLogsEnabled()) {
        console.log(`[ProviderFailover] disabled=${[...disabledProviders].join(",")} / skip-without-wait / fallback=one-level-only`);
    }
}

function logReproductiveState(): void {
    if (getFeatureConfig().reproductiveLifecycle) {
        const cycles = Object.values(CHARACTERS)
            .map((character) => ({ name: character.name, day: menstrualCycleDay(character.id) }))
            .filter((item): item is { name: string; day: number } => item.day !== null)
            .map((item) => `${item.name}=day ${item.day}`);
        if (cycles.length > 0) console.log(`[Cycle] ${cycles.join(" / ")}`);
        const pregnancies = Object.values(CHARACTERS)
            .map((character) => ({ name: character.name, day: pregnancyDay(character.id) }))
            .filter((item): item is { name: string; day: number } => item.day !== null)
            .map((item) => `${item.name}=day ${item.day}`);
        if (pregnancies.length > 0) console.log(`[Pregnancy] ${pregnancies.join(" / ")}`);
    } else {
        console.log("[Reproductive] disabled by config/features.json");
    }
}

server.listen(PORT, "127.0.0.1", () => { void startCharacter().catch((error) => requestFatalExit("startup", error)); });


function shutdownLongMemory(): void {
    longMemoryScheduler?.stop();
    longMemoryScheduler = null;
    longMemoryVectorSearch = null;
    setLongMemoryOriginals(null);
    setLongMemoryExtractedThrough(null); // v0.8.19.39
    setConsolidatedThrough(null); // v0.8.22.81
    longMemoryWriteStore?.close();
    longMemoryWriteStore = null;
}

function closeHttpServer(): Promise<void> {
    if (!server.listening) return Promise.resolve();
    return new Promise<void>((resolve) => {
        server.close(() => resolve());
    });
}

function requestGracefulShutdown(source: string): Promise<void> {
    if (shutdownPromise) return shutdownPromise;
    shutdownInProgress = true;
    setCharacterLifecycleState("shutting_down");
    llmActivityTransport.stopHeartbeat();
    independentCharacterPhase6?.stop();
    independentCharacterPhase3?.stop();
    independentCharacterPhase2.stop();
    misskeyVenue?.stop();
    beginSpeechIntentShutdown();
    stopDrawing(); // T200 (Q71-A): a picture a local image server is drawing is given up; the utterance goes on without it
    stopModelCalls(); // T297: the model calls under way are given up and none is begun (a reply already written is still sent)
    autonomousResearchScheduler.stop();
    shutdownPromise = (async () => {
        consoleVisible(`[Shutdown] requested by ${source}.`);
        consoleVisible("[Shutdown] waiting for active requests and memory/cognition tasks...");
        await shutdownStage(consoleVisible, () => "the Misskey venue", misskeyVenue?.idle() ?? Promise.resolve());

        const httpClose = closeHttpServer();
        // Admitted HTTP operations must finish before DB closure.
        await shutdownStage(consoleVisible, () => `requests being answered (${[...activeRequestCompletions.values()].join(", ") || "none"})`, Promise.all([...activeRequestCompletions.keys()]));
        await shutdownStage(consoleVisible, () => "autonomous research", autonomousResearchScheduler.waitForIdle());
        await shutdownStage(consoleVisible, () => "speeches under way", waitForSpeechQueuesIdle());
        const lanes = cognitionLanes;
        const scheduler = longMemoryScheduler;
        lanes?.beginShutdown();
        beginRecentEpisodicMemoryShutdown();
        await Promise.all([
            shutdownStage(consoleVisible, () => "cognition lanes", lanes?.waitForIdle() ?? Promise.resolve()),
            shutdownStage(consoleVisible, () => "recent episodic memory", waitForRecentEpisodicMemoryIdle()),
            shutdownStage(consoleVisible, () => "long-term memory", scheduler?.stopAndDrain((message) => consoleVisible(message)) ?? Promise.resolve()),
        ]);

        cognitionLanes?.flushActiveContexts();
        await shutdownStage(consoleVisible, () => "Semantic Knowledge workers", semanticKnowledgeWorkers.close());
        shutdownLongMemory();
        unsubscribeLlmActivityTelemetry();
        unsubscribeReplyTiming();
        await llmActivityTransport.flush(1_000);
        consoleVisible("[Shutdown] memory and cognition tasks completed.");
        closeStoredChatIndexes();
        // T297: every request admitted has been answered and the memories are closed: a connection still open (an event stream
        // reopened while stopping, a kept-alive one) holds nothing to finish, and no longer keeps the program from ending
        server.closeAllConnections();
        await shutdownStage(consoleVisible, () => "the HTTP server to close", httpClose);
        consoleVisible("[Shutdown] Independent Character shutdown complete.");
        await closeConsoleLog();
        process.exit(0);
    })().catch(async (error) => {
        console.error(`[Shutdown] failed: ${error instanceof Error ? error.message : String(error)}`);
        try { shutdownLongMemory(); } catch { /* best effort during shutdown */ }
        try { await closeConsoleLog(); } catch { /* best effort during shutdown */ }
        process.exit(1);
    });
    return shutdownPromise;
}

process.once("SIGINT", () => { void requestGracefulShutdown("SIGINT"); });
process.once("SIGTERM", () => { void requestGracefulShutdown("SIGTERM"); });
process.once("SIGHUP", () => { void requestGracefulShutdown("SIGHUP"); });
