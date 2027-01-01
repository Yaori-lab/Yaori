import { ragAlwaysBlock, ragLorebookSources, ragSearchBlock, readRagDocuments, type RagDocument } from "./rag.ts";
import { ragDocumentsOfModel, ragDocumentsSearchedBySome, ragRouteClass, ragWholeLimitTokens } from "./rag-fit.ts";
import { documentsBesideGuide, guideForReply, guideSection, guidesUsers, readAsked, withoutReadMark, withSectionsAsked, type GuideForReply, type ReadAsked } from "./rag-guide.ts"; // T346, T348
import { LOREBOOK_SCAN_MESSAGES, lorebookLayer, lorebookLimitTokens, type LorebookSource } from "./lorebook.ts";
import { readOrNone, WakeLorebooks } from "./chat-lorebook-client.ts"; // T330
import type { LorebookEntry } from "./lorebook-entries.ts";
import { ragVectorIndex, type RagRanking } from "./rag-vectors.ts";
import { emptySpeechSections, orderedSpeechSections, type SpeechSections } from "./speech-sections.ts";
import { researchRemarkContext, type ResearchRemarkStore } from "./research-remark.ts";
import type { ScheduleReminder } from "./schedule-reminders.ts";
import { SCHEDULE_DIRECT_REPLY_RULES, scheduleContext, type ScheduleOutcome, type SchedulePlan, type ScheduleView } from "./chat-schedule-runtime.ts";
import { resolveCognitionProfile, resolveWebSearchLimit, type ConsultEntry } from "./cognition.ts";
import { buildCognitionConversationContext, cognitionInputBudget, estimateInputTokens, inputBudgetLimiter, NEWEST_PART_ROOM } from "./cognition-context.ts";
import { ACTIVE_CONTEXT_POINTER, externalMaterialBeginnings, fitRecordText, fittedByLength, keptRecordIds, promptRoom, pointToRecordsShownElsewhere, splitResearchReferences, type FittedLayer } from "./prompt-fit.ts";
import { DirectChatArchiveRetriever, DIRECT_ARCHIVE_DEFAULT_CURRENT_TAIL_MESSAGES, type DirectArchiveExcerpt, type RecallCueHit } from "./direct-chat-archive.ts";
import type { PromptSource } from "./prompt-sources.ts"; // T290
import { replyPromptSources } from "./reply-prompt-sources.ts"; // T290
import { inChatClock, wallTimeInstant } from "./time-zone.ts"; // T290: a schedule entry's time; T330: a remark on its chat's clock
import { shownClaims, semanticArchiveFooter } from "./semantic-knowledge-context.ts";
import { fitUnifiedRecallResult, withCorrectionHistory, withOriginalsGiven, withoutLongMemories, withPinnedClaims, withPinnedLongMemories, type UnifiedRecallResult } from "./unified-recall.ts";
import type { LongTermMemorySearchResult } from "./long-term-memory-vector-search.ts";
import type { SemanticKnowledgeRecallClaim, SemanticKnowledgeRecallResult } from "./semantic-knowledge-recall.ts";
import { randomUUID } from "node:crypto";
import {
    CHARACTERS,
    characterCognitionCapabilities,
    currentInputParticipant,
    currentUserPersonFrameContext,
    currentUserRecallHint,
    firstMessageGreetingTopic,
    firstMessageLacksName,
    firstMessageWords,
    getCharacterApiKey,
    reloadCharacters, // v0.9.2 (T49): after it made a voice of its own
    expandChatMacros,
    type CardInstructions,
    type CharacterDefinition,
    speakingModelOf, // T131
    personaAfterPerception, personaForChat, personaCalled, personaComesWhenCalled, // 0.9.42.1.2 (T132); T132: called from outside
    recordedPersonaOf, // 0.9.48 audit A48-02
    replyMemoryOf, // 0.9.51.2 audit A512-01
    systemPromptText, type SystemPromptPart, // T290
} from "./character.ts";
import { effectiveModelId } from "./character-internal-llm.ts"; // T333: where the rule is
import { IncompleteResponseError, IncompleteStreamError, type ModelImageInput } from "./model.ts";
import { changeOwnConsultVoices, characterImageChain, OwnVoicesSwitchedOff, characterImageChainWith, characterUsableImageModels, getModelConfig, type ModelConfig } from "./config.ts";
import { availableCharacterModels } from "./usable-character-models.ts"; // v0.9.2 (T49)
import { characterFaceReference } from "./character-face.ts"; // v0.8.19.73
import { characterFaceSize, faceUseSentence, learnFaceUse } from "./face-use.ts"; // v0.8.20.2
import { IMAGE_EDITED_KEY, IMAGE_PROMPT_KEY, imageRequestTexts, MAX_REFERENCE_IMAGES, referenceImage, type ImageRequestOverride, type ReferenceImage } from "./image-generation.ts";
import { stripPngMetadata } from "./character-card.ts"; // T159: an image of the chat goes to the image model without its notes
import { githubPostPromptLines, ISSUE_CLOSE, ISSUE_OPEN, ISSUE_REPORT_FILE, ISSUE_REPORT_MIME, issueReportFileText, issueReportPromptLines, offersGithubPosts, offersIssueReports, postsToPlace, splitIssueReports, utteranceWithReports, type IssueReport } from "./issue-report.ts"; // 0.9.7 (T212), T53
import { noticeFilesOf } from "./notice-files.ts"; // 0.9.7 (T212): whether it was told of Yaori's errors in this chat
import { generateImage } from "./image-call.ts"; // v0.8.22.50: the Character's calls say a refusal (4xx) in the log
import { isApiKeyNotConfiguredError, resolveCharacterApiKey } from "./api-keys.ts";
import { BlockStreamFilter, ImageBlockStreamFilter, imageEditingPromptLines, imageModelNamed /* v0.8.22.66 */, imagesInChatPromptLine, imageWorkText, ownPicturesPromptLines, cardPicturesPromptLine /* T279 */, runImageBlock, splitImageBlocks, stripImageBlocksLoosely } from "./image-edit.ts";
import { DEFAULT_IMAGE_SIZE, defaultImageTimeoutSeconds, promptStyleField, type ImageModelEntry } from "./models-file.ts"; // v0.8.19.116: how the image model reads a prompt; v0.8.22.64: the entry type
import { decodePng, encodePng, pngTexts, type RgbaImage } from "./png-image.ts";
import { isImageAttachmentName, rememberAkaneChatAttachment, rememberedAttachmentText, rememberedSource } from "./attachments.ts";
import { requestTooLarge, serviceBusy, serviceWait, usageLimitOf, waitForLimit } from "./free-limit.ts"; // T346
import { requestLimit } from "./token-calibration.ts"; // T346
import { characterInternalModelRouteForPurpose, ConfiguredFallbackModel, isPolicyError, modelHttpStatus, resolveDeliberationModelId, RouteFailedError } from "./model-router.ts";
import { askDecisionModel, decisionModelOf, judgedState, judgedTier } from "./tier-judge.ts"; // T131 (0.9.10.3)
import { fromTierMark, noteTier, previousTier, replyWriters, tierChoiceSection, tierNote, tierOf, type IntentTier, type TierChoice } from "./reply-tier.ts"; // T131
import { allLookCandidates, deliberateLookNote, nearPictureCandidates, openableLines, openLooks, ownFaceLoaded, ownPictureHere, runDeliberateLook, type LookCandidate, type LookOutcome } from "./deliberate-look.ts"; // v0.8.19.61; v0.8.19.71 LookOutcome; v0.8.19.134 allLookCandidates
import { auxModelDeliberateOpenCallFor, deliberateOpenNote, deliberateOpenRules, linkCandidates, openedImages, OPENED_TEXT_SHARE, runDeliberateOpen, type DeliberateOpenCall } from "./deliberate-open.ts"; // v0.8.19.109
import { beginLlmCallTelemetry, createLlmTelemetryRequestId, finishLlmCallTelemetry } from "./llm-call-telemetry.ts";
import { timedStep } from "./reply-timing.ts";
import { llmLanguageContextForChat } from "./llm-language.ts";
import { CHATS, getChat } from "./chats.ts";
import { keepTrialImage, trialImage } from "./trial-images.ts";
import { ChatSpeechQueue } from "./speech-queue.ts";
import { rankResearchActiveTopics } from "./research-active-context.ts";
import { cyberizationGenerationContext, type CyberizationStore } from "./cyberization.ts";
import type { CyberizationRequestChoice } from "./speech-intent.ts";
import { resolveSpeechPacing, revealSpeech, eraseSpeech, sharedRevealedPrefix, isPacedSpeech, speechFrames, type SpeechFrame, type SpeechPacingPlan } from "./speech-pacing.ts";
import { reconsiderDraft, type DraftReconsideration } from "./speech-intent.ts";
import { reasoningInChatLanguage } from "./inner-talk-translation.ts"; // v0.8.19.135: the reasoning in the chat's language
import { consultTitle, deliberateAsked, deliberatedDeed, deliberationOfferLines, deliberationVoices, makesOwnVoices, innerTalkLanguage, judgeSection, againAsked, MAX_ROUNDS, modelLabel, newDeliberationIn, newVoiceEntry, reasoningField, recordDeliberation, talkOf, splitDecided, voiceInstruction, droppedVoice, NO_OWN_VOICES, ownVoiceEntries, ownVoiceUsage, ownWayOf, type ConsultVoice, type Deliberation, type OwnVoice, type OwnVoices, type VoiceModel } from "./deliberation.ts"; // v0.8.19.115; v0.8.19.132: voices with ways of thinking
import { ACTION_MARKER, asksWithNoSuchMark, choiceWithoutReason, directReplyContext, DirectReplyStreamFilter, ELSEWHERE_MARKER, parseDirectReply, plainMarks, SILENT_MARKER, sleepChoiceOf, sleepLine, type DirectReply } from "./direct-reply.ts";
import { sleepState } from "./sleep-clock.ts"; // T300
import { heldBackReason, recordActed, recordRuleFor, recordUnspoken, restraintEntriesFromLines, SELF_UNSPOKEN_RULE } from "./speech-restraint.ts";
import { setTimeout as sleep } from "node:timers/promises";
import { Speech, type SpeechGenerationOutcome } from "./speech.ts";
import type { KnownPerson, PendingChat, SpeechIntentDecision } from "./speech-intent.ts";
import { speakingAccountWithin, type SpeechIntentDeed } from "./speech-intent-account.ts";
import { appendMessage, detectUserIdentityAmbiguity, recentConversationMessages, recentLines, type UserIdentityAmbiguity } from "./storage.ts";
import { sinceSleep } from "./sleep-boundary.ts"; // v0.8.22.81 (T32)
import { attachmentPromptContext, historicalAttachmentPromptContext, historicalAttachmentsAskedFor, resolveHistoricalAttachments, type AttachmentRef, type HistoricalAttachmentChoice, type LoadedAttachment } from "./attachments.ts";
import { logChatProcessEvent } from "./chat-process-log.ts";
import { acquiredIdentitiesInUse, acquiredIdentityCoreContext, contextualIdentities, type IdentityFront, type IdentityView } from "./acquired-identity.ts";
import { notePerception, perceptionOf, topicKey, topicNamesOf, withTopicFirst, type Perception } from "./perception.ts"; // T47
import { getDetailedLogsEnabled, getUiTimeZone, ownCardPictures } from "./config.ts"; // T279: ownCardPictures, the pictures of its card
import { CognitionLaneCoordinator, mergedNoticed, type CognitionPromptSnapshot, type MemoryRead, type NoticedWhileSpeaking } from "./cognition-lanes.ts"; // T132 (A512-01): MemoryRead
import { auxModelDeliberateRecallCallFor, runDeliberateRecall, deliberateRecallNote, RECALLED_BEFORE_SPEAKING, RECALLED_WHILE_SPEAKING, type DeliberateRecallCall, type DeliberateRecallCueResult } from "./deliberate-recall.ts";
import type { CharacterId, ChatDefinition, ChatId, ModelMessage, StoredMessage, StreamEvent } from "./types.ts";
import { isSelfSpeech, selfSpeechGapLeft } from "./speech-traffic.ts";
import { releaseSpeechTurn } from "./speech-turn.ts";
import { dataBlock, externalMaterial, promptField, promptText } from "./prompt-trust.ts";
import { isVenueChatId } from "./venues/venue-ids.ts";
import { recallTraceOf, recordRecallTrace } from "./recall-firing.ts"; // v0.8.19.230
import { noticingValues } from "./concept-map.ts"; // v0.8.19.234
import { answeredPersonOf, knownPartnerOf, knownSituationsOf, recordExpectation, recordViewMix, seeingSituation, viewMixFor, viewMixNote, type AnsweredPerson } from "./gestalt.ts"; // v0.8.20.3, v0.8.21.1, T27
import type { MixedView, SituationKind, ViewMix } from "./gestalt-db.ts";
import { resolveConversationLanguage } from "./conversation-language.ts"; // T132: a persona its card brings by the chat's language

/**
 * v0.8.15.67: the message whose attachments the Character reads for its reply: in Akane Chat a USER's message (the
 * only rule since v0.8.15.19, B1); in a venue's thread (Misskey) there is no USER, so the latest message of anyone
 * but this Character. v0.8.22.81 (T32): only after the Character's boundary after sleep (the pictures of a message up to it are
 * not given automatically).
 */
function inputMessageWithAttachments(chatId: ChatId, given: readonly StoredMessage[], characterId: CharacterId): StoredMessage | undefined {
    const character = CHARACTERS[characterId];
    const history = character ? sinceSleep(characterId, resolveCognitionProfile(character.config), given) : given;
    if (isVenueChatId(chatId)) return [...history].reverse().find((message) => message.speakerId !== characterId && !CHARACTERS[message.speakerId]);
    return [...history].reverse().find((message) => Boolean(message.userId));
}

/**
 * v0.8.13.56: what others said in this chat after the message a draft was written against (its basis). Its own earlier
 * words do not count. A basis that is no longer in the history cannot be judged and finds nothing; no
 * basis (an empty chat) means every word from someone else is newer.
 * v0.8.13.56: used only while a Human-paced reply is being typed, to notice that the conversation moved on (the
 * Character then reads it and decides once: keep, revise, rewrite or withhold). An unpaced reply is sent as written.
 */
export function draftSupersededBy(history: readonly StoredMessage[], basisMessageId: string | undefined, characterId: CharacterId): StoredMessage[] {
    let start = 0;
    if (basisMessageId !== undefined) {
        const position = history.findIndex((message) => message.id === basisMessageId);
        if (position < 0) return [];
        start = position + 1;
    }
    return history.slice(start).filter((message) => !isSelfSpeech(message, characterId));
}
/** v0.8.13.56: how often a typing Character glances at the chat for something new (a local read of the chat). */
export const DRAFT_WATCH_MS = 1500;

function detailedReconsiderationNote(name: string, error: unknown): void {
    if (getDetailedLogsEnabled()) console.log(`[SpeechIntent] ${name}: the chat could not be read while typing: ${error instanceof Error ? error.message : String(error)}`);
}

/**
 * v0.8.19.108: what makeImages keeps of the pictures and which image models it uses: as always (the Character's image models; each
 * picture remembered, a failure in the chat's log), or for a reply of the comparison of AI models, nothing kept, with the image
 * models of the window's AI model (TRIAL_IMAGE_KEEPING).
 */
type ImageKeeping = {
    chain: (characterId: CharacterId) => ReturnType<typeof characterImageChain>;
    remember: typeof rememberAkaneChatAttachment;
    logFailed: typeof logChatProcessEvent;
};
const KEEP_IMAGES: ImageKeeping = { chain: characterImageChain, remember: rememberAkaneChatAttachment, logFailed: logChatProcessEvent };
const keepNothing = async (): Promise<void> => {};
function trialImageKeeping(modelId: string, imageModelId: string): ImageKeeping {
    return { chain: (characterId) => trialImageChain(characterId, modelId, imageModelId), remember: keepNothing, logFailed: keepNothing };
}
/** v0.8.19.153: the window's image model alone when it has one, else the AI model's image models in their order. */
function trialImageChain(characterId: CharacterId, modelId: string, imageModelId: string) {
    return imageModelId ? characterUsableImageModels(characterId).filter((entry) => entry.id === imageModelId) : characterImageChainWith(characterId, modelId);
}

/**
 * v0.8.15.170: the image blocks of an utterance are run (image-edit.ts) and their results placed in
 * Akane Chat as attachments of the utterance (io.uploadAttachment); the Character remembers each result as its own
 * attachment, so a later block of the same name edits it. The source of an edit is the newest attachment of that name
 * in the chat (the USER's or its own), by its original bytes (remembered, else fetched). A block that cannot be run is
 * logged ([Image]) and recorded in the chat's process log; the utterance is said without its blocks (never with them).
 */
/** v0.8.22.53 (out of makeImages, by role): what the blocks of one utterance are made with, and the pictures made in it so far. */
type ImageRun = { chatId: ChatId; characterId: CharacterId; characterName: string; generationId: string; history: readonly StoredMessage[]; io: CharacterReplyIo; keeping: ImageKeeping;
    /** v0.8.15.171: a picture made in this utterance, for a block editing it (with its tEXt notes: an edit of a generated picture keeps the disclosure). */
    madeHere: Map<string, { image: RgbaImage; texts: Record<string, string>; work: string }> };
/** What a block's picture starts from: the image (none: drawn on nothing), its notes, how it was made before, and the image model that made it now. */
type BlockSource = { source: RgbaImage | null; texts: Record<string, string>; earlierWork: string | null; modelLabel: string | null };
type MadeImages = { text: string; attachments: AttachmentRef[]; failures: ImageFailure[] };
async function makeImages(chatId: ChatId, characterId: CharacterId, characterName: string, generationId: string, content: string,
    history: readonly StoredMessage[], io: CharacterReplyIo, keeping: ImageKeeping): Promise<MadeImages> {
    const run: ImageRun = { chatId, characterId, characterName, generationId, history, io, keeping, madeHere: new Map() };
    const split = await readImageBlocks(content, run);
    if ("failures" in split) return split;
    const attachments: AttachmentRef[] = [];
    const failures: ImageFailure[] = []; // v0.8.17.5
    for (const block of split.blocks) {
        try { attachments.push(await madePicture(block, run)); }
        catch (error) { failures.push(await failedPicture(block, error, run)); }
    }
    return { text: split.text, attachments, failures };
}
type ImageBlock = ReturnType<typeof splitImageBlocks>["blocks"][number];
/** The blocks of the utterance; when they cannot be read, the utterance without them and the failure (logged, and recorded in the chat's process log). */
async function readImageBlocks(content: string, run: ImageRun): Promise<ReturnType<typeof splitImageBlocks> | MadeImages> {
    try { return splitImageBlocks(content); }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`[Image] ${run.characterName}: the image block could not be read; the utterance is said without it: ${message}`);
        await run.keeping.logFailed(run.chatId, { type: "image.failed", occurredAt: new Date().toISOString(), generationId: run.generationId, speakerId: run.characterId, speakerName: run.characterName, data: { error: message } });
        return { text: stripImageBlocksLoosely(content), attachments: [], failures: [{ name: "image", error: message }] };
    }
}
/** One block's picture: made from its source, placed in Akane Chat and remembered; the attachment. */
async function madePicture(block: ImageBlock, run: ImageRun): Promise<AttachmentRef> {
    const from = await blockSource(block, run);
    let texts = from.texts;
    if (!block.generate && texts[IMAGE_PROMPT_KEY] !== undefined) texts = { ...texts, [IMAGE_EDITED_KEY]: "yes" }; // v0.8.19.8: the prompt is of the picture before this edit
    const image = block.generate ? from.source! : runImageBlock(block, from.source);
    const work = imageWorkText(block, image, block.generate ? from.modelLabel : null, from.earlierWork); // v0.8.17.6: the image model is remembered with the description
    run.madeHere.set(block.name.toLowerCase(), { image, texts, work });
    const bytes = encodePng(image, texts);
    const ref = await run.io.uploadAttachment!(run.chatId, block.name, "image/png", bytes);
    await run.keeping.remember(ref, bytes, work, { chatId: run.chatId, etag: `self:${run.generationId}` }) // v0.8.17.6: with how it was made
        .catch((error: unknown) => console.warn(`[Image] ${block.name}: the result could not be remembered: ${error instanceof Error ? error.message : String(error)}`));
    console.log(`[Image] ${run.characterName}: ${block.generate ? "generated" : block.create ? "drew" : "edited"} ${block.name} (${image.width}×${image.height}, ${block.operations.length} operation(s)) -> ${ref.id}`);
    return ref;
}
/** A block that could not be made: logged ([Image]), recorded in the chat's process log; the failure. */
async function failedPicture(block: ImageBlock, error: unknown, run: ImageRun): Promise<ImageFailure> {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[Image] ${run.characterName}: ${block.name} could not be made; it is not attached: ${message}`);
    await run.keeping.logFailed(run.chatId, { type: "image.failed", occurredAt: new Date().toISOString(), generationId: run.generationId, speakerId: run.characterId, speakerName: run.characterName, data: { name: block.name, error: message } });
    return { name: block.name, error: message };
}
/** Where a block's picture comes from: generated now; a picture made earlier in this utterance; nothing (a new drawing); or the newest attachment of that name in the chat. */
async function blockSource(block: ImageBlock, run: ImageRun): Promise<BlockSource> {
    if (block.generate) return await generatedSource(block, block.generate, run);
    if (block.create) return { source: null, texts: {}, earlierWork: null, modelLabel: null };
    const earlier = run.madeHere.get(block.name.toLowerCase());
    if (earlier) return { source: earlier.image, texts: earlier.texts, earlierWork: earlier.work, modelLabel: null }; // v0.8.17.6: how the image edited was made
    return await attachedSource(block, run);
}
type GenerateAsk = NonNullable<ImageBlock["generate"]>;
/**
 * v0.8.15.171: a picture by the Character's image model (models.json imageModels). v0.8.18.11: the image model of its AI
 * model's set. v0.8.19.8: with what was actually asked of the image model, shown with the picture at full size in Akane Chat.
 */
async function generatedSource(block: ImageBlock, ask: GenerateAsk, run: ImageRun): Promise<BlockSource> {
    const { generated, entry, tried } = await drawnByChain(block, ask, run);
    if (!generated) throw new Error(`${block.name}: ${tried.length === 1 ? tried[0]!.reason : tried.map((item) => `${item.label}: ${item.reason}`).join("; ")}`);
    if (tried.length) console.log(`[Image] ${run.characterName}: ${block.name} was made by the image fallback ${entry.label}`);
    const texts = { Software: "AkaneChat", Comment: `AI-generated image (model: ${generated.model}, ${generated.provider})`, ...imageRequestTexts(generated.request) };
    const from = [...(ask.face ? ["its face"] : []), ...(ask.references ?? [])]; // T159: and the images of the chat it named
    console.log(`[Image] ${run.characterName}: ${block.name} generated by ${entry.label} (${generated.width}×${generated.height})${from.length ? `, from ${from.join(", ")}` : ""}`);
    return { source: decodePng(generated.png), texts, earlierWork: null, modelLabel: entry.label };
}
type Tried = Array<{ label: string; reason: string }>;
/**
 * v0.8.18.12 (the image model falls back as the speaking model does): the next one of the chain when one fails (config.ts
 * characterImageChain), each call in LLM Activity. What was drawn (null: by none), the image model that drew it, and the
 * ones that failed with why.
 */
async function drawnByChain(block: ImageBlock, ask: GenerateAsk, run: ImageRun): Promise<{ generated: Awaited<ReturnType<typeof generateImage>> | null; entry: ReturnType<ImageKeeping["chain"]>[number]; tried: Tried }> {
    const chain = chosenFirst(run.keeping.chain(run.characterId), ask.model, run, block.name); // v0.8.22.64: the one the Character chose first
    if (!chain.length) throw new Error(`${block.name}: this Character has no image model it can use (its AI model's image model and image fallbacks have no API key or server)`);
    const given = await givenReferences(block, ask, run); // v0.8.19.73: its face; T159: and the images of the chat it named
    const tried: Tried = [];
    for (const candidate of chain) {
        try {
            const generated = await generateImage(candidate, ask.prompt, {
                apiKey: (envName) => candidate.provider === "local" ? process.env[envName] : resolveCharacterApiKey(run.characterId, candidate.provider, `Character ${run.characterName}`, envName),
                // v0.8.15.175: shown in LLM Activity (v0.8.15.176: the recorder given as functions, image-generation.ts has no telemetry import)
                record: { begin: (provider, modelId) => beginLlmCallTelemetry({ characterId: run.characterId, purpose: "image_generation" }, provider, modelId), finish: (callId, status, usage) => finishLlmCallTelemetry(callId as string | null, status, usage) },
            }, given);
            return { generated, entry: candidate, tried };
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            tried.push({ label: candidate.label, reason });
            console.warn(`[WARN] [Image] ${run.characterName}: ${block.name} could not be made by ${candidate.label} (${reason})${candidate === chain.at(-1) ? "" : "; the next image model is tried"}`);
        }
    }
    return { generated: null, entry: chain[0]!, tried };
}
/**
 * The reference images of a generating block, asked once for all the image models of the chain. v0.8.19.73: `face`, the
 * Character draws itself: its face (the picture Akane Chat shows) first. T159 (a picture generated in the chat can be made
 * from a reference or source image): then the images of this chat the block named, in their order, each as it is
 * now (one made earlier in this utterance, else the newest attachment of that name), without its notes. More than the image
 * model is given (MAX_REFERENCE_IMAGES), or a name that is no image of the chat, is the block's failure, said once.
 */
async function givenReferences(block: ImageBlock, ask: GenerateAsk, run: ImageRun): Promise<ImageRequestOverride> {
    const named = ask.references ?? [];
    if (!ask.face && !named.length) return {};
    if ((ask.face ? 1 : 0) + named.length > MAX_REFERENCE_IMAGES) throw new Error(`${block.name}: at most ${MAX_REFERENCE_IMAGES} images can be given to the image model (${[...(ask.face ? ["your face"] : []), ...named].join(", ")})`);
    const references = ask.face ? [characterFaceReference(run.characterId)] : [];
    for (const name of named) references.push(chatReference(name, await chatImageBytes(name, run, `${block.name}: there is no image named ${name} in this chat to draw from`)));
    return { references };
}
/** T159: an image of the chat as a reference image: its picture only (its notes, such as how it was made, are not sent); an error names it. */
function chatReference(name: string, bytes: Buffer): ReferenceImage {
    let picture: Buffer;
    try { picture = stripPngMetadata(bytes); }
    catch (error) { throw new Error(`${name} could not be given to the image model (${error instanceof Error ? error.message : String(error)})`); }
    return referenceImage(picture, name);
}
/** T159: the PNG bytes of an image of this chat as it is now: one made earlier in this utterance, else the newest attachment of that name. */
async function chatImageBytes(name: string, run: ImageRun, missing: string): Promise<Buffer> {
    const earlier = run.madeHere.get(name.toLowerCase());
    if (earlier) return encodePng(earlier.image);
    const card = chatAttachment(name, run) ? null : cardPictureNamed(name); // T279
    if (card) return card.png;
    return (await editSource(name, newestAttachment(name, run, missing), run)).bytes;
}
/** The newest attachment of that name in the chat (the USER's or the Character's own); none is an error that says `missing`. */
function newestAttachment(name: string, run: ImageRun, missing: string): AttachmentRef {
    const ref = chatAttachment(name, run);
    if (!ref) throw new Error(missing);
    return ref;
}
/** T279 (from newestAttachment): the newest attachment of that name in the chat; none: undefined. */
function chatAttachment(name: string, run: ImageRun): AttachmentRef | undefined {
    return [...run.history].reverse().flatMap((message) => message.attachments ?? []).find((item) => item.name.toLowerCase() === name.toLowerCase());
}
/** T279: the picture of its own card of that name (config.ts ownCardPictures); none: null. */
function cardPictureNamed(name: string): { png: Buffer } | null {
    return ownCardPictures().find((picture) => picture.name.toLowerCase() === name.toLowerCase()) ?? null;
}
/**
 * v0.8.22.64 (a Character chooses among its image models by what the USER wrote of each): the chain with the image model the
 * block chose (`[[image name.png generate ID]]`) first, then the others in their order (one that cannot draw falls back as
 * before). An ID the chain does not have (no such image model, or one the Character cannot call now) is said in the log, and
 * the chain is tried in its order. The ID is matched as written, else without regard to capitals (a model may change them).
 * v0.8.22.66: or by its name, as the Character wrote it (image-edit.ts imageModelNamed).
 */
function chosenFirst<T extends { id: string; label: string }>(chain: readonly T[], model: string | undefined, run: ImageRun, name: string): T[] {
    if (!model) return [...chain];
    const chosen = imageModelNamed(chain, model); // v0.8.22.66: by its ID or its name, as written (image-edit.ts)
    if (!chosen) {
        console.warn(`[WARN] [Image] ${run.characterName}: ${name} chose the image model ${model.slice(0, 80)}, which is not one it can use now (${chain.map((entry) => entry.id).join(", ") || "none"}); they are tried in their order`);
        return [...chain];
    }
    return [chosen, ...chain.filter((entry) => entry !== chosen)];
}
/** The newest attachment of the block's name in the chat (the USER's or the Character's own), as the source of an edit: its image, its notes and how it was made. */
async function attachedSource(block: ImageBlock, run: ImageRun): Promise<BlockSource> {
    const card = chatAttachment(block.name, run) ? null : cardPictureNamed(block.name); // T279: a picture of its card, when the chat has none of that name
    if (card) return { source: decodePng(card.png), texts: {}, earlierWork: null, modelLabel: null };
    const ref = newestAttachment(block.name, run, `${block.name}: there is no image of that name in this chat (to make a new one, write its size: [[image ${block.name} 640x480]])`);
    const { bytes, work } = await editSource(block.name, ref, run);
    // an edit of a picture that carries notes (a generated one) keeps them
    return { source: decodePng(bytes), texts: pngTexts(bytes), earlierWork: work, modelLabel: null };
}
/**
 * v0.8.22.53 (the original of a remembered picture was read and decoded twice for one edit: once for its bytes, once more,
 * with its image, only for the text of how it was made): the original bytes of the attachment and what is remembered of how
 * it was made. Remembered: the original is read once (attachments.ts rememberedSource), and decoded once by the caller.
 * Not remembered, or what is remembered is damaged (R10's exception: a copy that can be fetched again): fetched from where it
 * was read (io.attachmentBytes, which says a damaged file in the log and remembers the attachment anew). Without a way to
 * fetch it, a damaged file is its own error, and one that is not remembered is said so.
 */
async function editSource(name: string, ref: AttachmentRef, run: ImageRun): Promise<{ bytes: Buffer; work: string | null }> {
    const fetched = run.io.attachmentBytes;
    // with a way to fetch it, what is damaged is "not remembered" (the fetching says the damaged file); without one, its own error
    const remembered = fetched ? await rememberedSource(ref).catch(notRemembered) : await rememberedSource(ref);
    if (remembered) return { bytes: remembered.bytes, work: remembered.text };
    if (!fetched) throw new Error(`${name}: the image is not remembered and cannot be fetched`);
    const bytes = await fetched(run.chatId, ref);
    return { bytes, work: await rememberedAttachmentText(ref) };
}
const notRemembered = (): null => null;
/** v0.8.17.6: the newest OWN_PICTURES pictures the Character made in this chat (newest first, one per name), with what it remembers of how. */
export const OWN_PICTURES = 8;
async function ownPicturesInChat(history: readonly StoredMessage[], characterId: CharacterId): Promise<Array<{ name: string; text: string }>> {
    const seen = new Set<string>();
    const pictures: Array<{ name: string; text: string }> = [];
    for (const message of [...history].reverse()) {
        if (!isSelfSpeech(message, characterId)) continue;
        for (const ref of [...(message.attachments ?? [])].reverse()) {
            if (pictures.length >= OWN_PICTURES || !isImageAttachmentName(ref.name) || seen.has(ref.name.toLowerCase())) continue;
            seen.add(ref.name.toLowerCase());
            const text = await rememberedAttachmentText(ref).catch(() => null); // v0.8.22.53: the text alone (the original was read and decoded for it)
            if (text !== null) pictures.push({ name: ref.name, text });
        }
    }
    return pictures;
}
/** v0.8.17.5: a picture of an utterance that could not be made (its block's name and why). */
type ImageFailure = { name: string; error: string };
/**
 * v0.8.17.5: the deeds an utterance's failed pictures leave in the Character's memory (speech-intent-account.ts "image-failed").
 * v0.8.23.4 (T87, R27): every failure, its name and reason whole (were the first 8, cut at 300 and 500 characters).
 */
export function imageFailureDeeds(failures: readonly ImageFailure[]): SpeechIntentDeed[] {
    const oneLine = (text: string) => text.replace(/\s+/gu, " ").trim() || "unknown";
    return failures.map((failure) => ({ kind: "image-failed" as const, name: oneLine(failure.name), error: oneLine(failure.error) }));
}
/** v0.8.23.4 (T87): one failed picture as a line of the prompt, its name and reason whole (were cut at 300 and 500 characters). */
function imageFailureLine(failure: ImageFailure): string {
    return `- ${promptField(failure.name, Number.POSITIVE_INFINITY)}: ${promptField(failure.error, Number.POSITIVE_INFINITY)}`;
}
/**
 * v0.8.17.5 (B; a report: a Character said it had posted a picture that was not posted): the instruction for
 * writing the utterance once more when pictures of it could not be made — what failed and why, and the text without blocks.
 */
export function imageFailureRewriteInstruction(text: string, failures: readonly ImageFailure[]): string {
    const list = failures.map(imageFailureLine).join("\n");
    return `[Not a participant utterance]\nThe picture(s) you wrote into your utterance could not be made, so they will not be attached:\n${list}\n`
        + `Write your utterance once more for the conversation as it is, without saying that these pictures are attached or shown (you may say that they could not be made). Do not write image blocks this time. Output only the utterance.\n\nYour utterance without the pictures:\n${dataBlock("utterance-without-pictures", text)}`;
}

/**
 * v0.8.19.85 (S68-05, the instructions for writing a reply again): the reply's own prompt still offers the choices of a direct
 * reply (not to speak, to speak in another chat, action lines), but writing again is the same reply: the choice to speak was
 * made and its actions are kept (the parse drops action lines in it). Before, a reply written again could come back as
 * "not speaking": after a picture failed, the first utterance (saying the picture was posted) was then said as it was;
 * after the conversation moved on, the reply failed ("could not be written again").
 */
export const REWRITE_CHOICES_MADE = `[Not a participant utterance]\nThis is the same reply written again: your choice to speak here is already made, and the actions you chose with it are kept. Do not output ${SILENT_MARKER} or ${ELSEWHERE_MARKER}…]], and write no ${ACTION_MARKER} lines; output the utterance only.`;

/** v0.8.19.85: the prompt for writing a reply again: the reply's own prompt, the instruction, and (a direct reply) REWRITE_CHOICES_MADE. */
export function rewritePromptContent(replyPrompt: string, instruction: string, directReply: boolean): string {
    return `${replyPrompt}\n\n${instruction}${directReply ? `\n\n${REWRITE_CHOICES_MADE}` : ""}`;
}

function isAbortError(error: unknown): boolean {
    return error instanceof Error && error.name === "AbortError";
}

const STREAM_ATTEMPTS = 3;
const publicationQueue = new ChatSpeechQueue();

export type ExternalSpeechCommitDraft = {
    chatId: string;
    turnId: string;
    generationId: string;
    speakerId: string;
    speakerName: string;
    processingStartedAt: string;
    speechIntentId?: string;
    modelId?: string;
    content: string;
    /** v0.8.15.170: the images the Character drew or edited with this utterance, already placed in Akane Chat (uploadAttachment). */
    attachments?: readonly AttachmentRef[];
    /** v0.8.19.115: talked over in its own mind first (the flag only; the inner talk stays the Character's). */
    deliberated?: true;
};

/**
 * v0.8.15.19: how an utterance reaches Akane Chat (the only way: there is no mode without it). history is the chat as the
 * Character remembers it from Akane Chat (null: a chat Akane Chat has not given it); commit publishes the utterance.
 */
type CharacterReplyIo = {
    history: (chatId: string) => Promise<readonly StoredMessage[] | null>;
    commit: (draft: ExternalSpeechCommitDraft) => Promise<void>;
    schedule?: (chatId: string) => Promise<{ document: ScheduleView; timeZone: string } | null>;
    /** v0.8.19.238: the chat's lorebook, Akane Chat's (absent: a venue's chat). T330: a comparison has its chat's too (trialReplyIo). */
    lorebook?: (chatId: string) => Promise<readonly LorebookEntry[]>;
    /** v0.8.15.170: places a PNG the Character made in Akane Chat for this chat (absent: a venue's chat, or no transport: no image blocks are offered). */
    uploadAttachment?: (chatId: string, name: string, mimeType: string, bytes: Buffer) => Promise<AttachmentRef>;
    /** v0.8.15.170: the original bytes of an attachment the chat's history refers to (fetched from Akane Chat when not remembered). */
    attachmentBytes?: (chatId: string, ref: AttachmentRef) => Promise<Buffer>;
    /** T322: whether Akane Chat's chat window draws a ```mermaid block as a diagram now (its setting; absent: a venue's chat, or a comparison). */
    drawsDiagrams?: () => boolean;
};
/** A chat Akane Chat has not given this Character is not spoken in, and is never read from anywhere else instead. */
/**
 * T132 (from outside): before it replies, the last message someone else wrote in the chat: a persona its card says comes when called
 * by its name comes to the front. Read only for a card with such a persona; the reply is given what was read here (R16: the chat is
 * read once for a reply).
 */
async function calledFromOutside(characterId: CharacterId, chatId: ChatId, io: CharacterReplyIo): Promise<readonly StoredMessage[] | null> {
    if (!personaComesWhenCalled(characterId)) return null;
    const history = await givenChatHistory(io, chatId);
    const last = [...history].reverse().find((message) => message.speakerId !== characterId);
    if (last?.content) personaCalled(characterId, last.content, chatId);
    return history;
}

async function givenChatHistory(io: CharacterReplyIo, chatId: ChatId): Promise<readonly StoredMessage[]> {
    const history = await io.history(chatId);
    if (!history) throw new Error(`Chat ${chatId} is not a chat Akane Chat has given this Character; nothing is said there.`);
    return history;
}

/** Statements in the core "# Acquired Identity" section (its lines starting with "- ", without the two fixed guidance lines). */
function coreIdentityCount(section: string | null): number {
    return section ? Math.max(0, section.split("\n").filter((line) => line.startsWith("- ")).length - 2) : 0;
}

/**
 * v0.8.10.7: with detailed logs on (config/settings.json "detailedLogs": true), the content of every memory layer the
 * Character used for this utterance is written to the console log, layer by layer, exactly as it went into the prompt.
 * The log then contains conversation and memory text; it is off by default.
 */
function logMemoryLayerDetail(name: string, layers: ReadonlyArray<readonly [string, string | null | undefined]>): void {
    if (!getDetailedLogsEnabled()) return;
    for (const [layer, content] of layers) {
        if (!content?.trim()) { console.log(`[MemoryDetail] ${name}: ${layer}: (none)`); continue; }
        console.log(`[MemoryDetail] ${name}: ${layer} BEGIN\n${content}\n[MemoryDetail] ${name}: ${layer} END`);
    }
}

/**
 * v0.8.15.155 (the cause of "Character settings and memory exceed the input budget" with a local LLM of 32,768 tokens): which parts of the prompt are how large (the same estimate as the budget: an ASCII character 1/3
 * token, any other 1.5), always written, so that the user can see what to reduce or whether contextWindowTokens is
 * too small. Only sizes: no text.
 * v0.8.15.156: only when what is always given whole (the Character Card and the like) is over the budget by itself; the
 * Character still speaks (with the newest message); the card editors warn of such a card (card-budget.ts).
 */
function logInputOverBudget(name: string, modelId: string, budget: number, parts: ReadonlyArray<readonly [string, string | null | undefined]>, limiter: ReturnType<typeof inputBudgetLimiter> = null): void {
    const sizes = parts.map(([part, text]) => `${part} ${text ? estimateInputTokens(text) : 0}`);
    console.error(`[ERROR] [InputBudget] ${name}: what is always given is over the input budget of ${modelId} (${budget} tokens, estimated); it speaks with the newest message only. Make the Character Card smaller, or choose an AI model with a longer context: ${sizes.join("; ")}`);
    // v0.8.19.63 (a budget of 0 for claude-opus-5-5): the model of the route that sets it, and why
    if (limiter) console.error(`[ERROR] [InputBudget] ${name}: the budget is set by ${limiter.id} of the AI model's route (contextWindowTokens ${limiter.contextWindowTokens}, maxTokens ${limiter.maxTokens}: at most 80% of the context, and the context less maxTokens less 1024); correct that entry in models.json (the AI model's Details) or take it out of the fallbacks.`); // v0.8.19.64: English only (launcher test v0.8.13.65)
}

/**
 * v0.8.19.1 Keyword Recall (a memory is recalled when its keyword is given, however short the keyword; neither a wrong recall nor a failure to recall is acceptable): the text whose rare words are looked for in the memories — what the others said since this Character last spoke
 * (the message being answered; three messages at most, the newest last).
 */
export function keywordRecallText(history: readonly StoredMessage[], selfId: CharacterId): string {
    const parts: string[] = [];
    for (let index = history.length - 1; index >= 0 && parts.length < 3; index -= 1) {
        const message = history[index]!;
        if (typeof message.userId !== "string" && message.speakerId === selfId) break;
        if (message.content.trim()) parts.push(message.content.trim());
    }
    return parts.reverse().join("\n");
}

/** v0.8.13.60 / v0.8.15.24: a 1:1 reply without Speech Intent (the choices offered, what the speaking model chose, the stored reply). */
// T131: v0.9.10, group: the group chat's title of a group reply without Speech Intent (null: a reply in the 1:1 chat).
// T348: awake, whether it is not spoken to in its sleep; openable, the pictures and files attached earlier that it may ask for, given the chat and the attachments of the turn.
type DirectReplyRequest = { awake: boolean; openable: (history: ChatHistory, given: readonly string[]) => Promise<OpenableFiles>; context: string; parse: (text: string) => DirectReply; group: string | null; result?: DirectReply; readUpTo?: string; uttered?: { id: string; timestamp: string; personaId?: string } }; // T132: and the persona that wrote it
// v0.8.19.115: deliberate (Speech Intent chose it). T124: readUpTo, the chat's last message it read before writing (rereadBeforeSpeech).
// T126: wokenBy, the message its wake decided on (Speech Intent's target, or the message a 1:1 reply answers).
// v0.9.10 (T131): tier, the weight Speech Intent chose for the utterance (reply-tier.ts intentTierOf).
// T348: words, an utterance whose words are there already (sayAsWritten).
type ReplyTrace = { words?: string; turnId: string; selectorRunId?: string; speechIntentId?: string; deliberate?: { reason: string | null }; tier?: IntentTier; readUpTo?: string; wokenBy?: string };
type FittedReplyLayers = { layers: Array<[string, FittedLayer]>; lorebook: string | null; active: string | null; episodes: string | null; unified: string | null; complete: string | null; research: string | null; rag: string | null };
/** T341: an AI service refused a call for its Web search alone, and answered it without (model.ts onWebSearchRefused). */
type SearchRefused = Parameters<NonNullable<Parameters<CharacterDefinition["model"]["streamText"]>[0]["onWebSearchRefused"]>>[0];
type DraftJudgment = Promise<{ decision: DraftReconsideration; newer: StoredMessage[]; latest: readonly StoredMessage[] }>;

/**
 * v0.8.19.75 (the ten most complex functions to a cyclomatic complexity of 20 or less): one utterance, its state
 * shared by the steps of generateCharacterReply (each a function of its own, in the order and with the effects of
 * 0.8.19.74's one function).
 */
class ReplyRun {
    readonly chatId: ChatId;
    readonly chat: ChatDefinition;
    readonly character: CharacterDefinition;
    readonly onEvent: (event: StreamEvent) => void;
    readonly signal: AbortSignal | undefined;
    readonly cognitionLanes: CognitionLaneCoordinator | undefined;
    readonly identityAmbiguity: UserIdentityAmbiguity | null;
    turnAttachmentContext: string | null;
    /** T124: what it looks at among the attachments, still being chosen while the reply's other steps run (takeGivenAttachments). */
    look: AttachmentLook | null;
    /** v0.8.22.99 (T31): set to null once its part is left out (a view of the run made for another model leaves out its own). */
    newestAttachments: NewestAttachments | null;
    readonly archiveRetriever: DirectChatArchiveRetriever | null;
    readonly trace: ReplyTrace | null;
    readonly speechIntentContext: SpeechIntentSection | null;
    /** 0.9.18.1 (T217, R15): where its own decision before it speaks is among the durable sections (none: -1); fitted there (fitLearnedClaims). */
    intentAt = -1;
    /** 0.9.18 (T217, G1): the Claims its own research just added, when that woke the Speech Intent that decided this utterance (else none). */
    readonly learnedClaimIds: readonly string[] | undefined;
    readonly pacing: SpeechPacingPlan;
    readonly io: CharacterReplyIo;
    readonly directReply: DirectReplyRequest | null;
    /** v0.8.19.109: and the pictures of the links it chose to open (openLinksForReply). */
    images: ModelImageInput[];
    readonly processingStartedAt = new Date().toISOString();
    readonly generationId = randomUUID();
    /** T126: its reply before in this chat, still being typed or published when this one began (null: none). */
    earlier: EarlierReply | null = null;
    /** T174: its beginning was sent to the board (announceReply). */
    announced = false;
    /** T126: when it was published (null: not, or not yet). */
    publishedAtMs: number | null = null;
    /** T126: the chat's last message it read while typing, when it then changed or withheld its reply for the newer messages. */
    readWhileTyping: string | undefined;
    /** v0.8.15.139: what a "held back" record says it was about */
    given: readonly StoredMessage[] = [];
    /** T132 (R16): the chat as it was read before the reply began (calledFromOutside), given to it instead of reading it again. */
    readonly readAhead: readonly StoredMessage[] | null;
    history: readonly StoredMessage[] = [];
    triggerMessageId: string | undefined;
    profile!: ReturnType<typeof resolveCognitionProfile>;
    recentHistory: readonly StoredMessage[] = [];
    cognition!: ReturnType<typeof characterCognitionCapabilities>;
    sections: SpeechSections = emptySpeechSections();
    acquiredIdentityContext: string | null = null;
    /** T334: how many contextual identities acquiredIdentityContext holds. */
    contextualIdentityCount = 0;
    /** 0.9.56 (T47): the view its interests were of when the contextual identities were chosen, and the ids chosen (linked once the reply is used: markRecallUsed). */
    identitiesOfView: IdentityView | null = null;
    cardInstructions: CardInstructions = { systemPrompt: null, postHistoryInstructions: null };
    messages: ModelMessage[] = [];
    ragAlways: ReturnType<typeof ragAlwaysBlock> | null = null;
    /** v0.8.19.216: the Character's RAG documents as this reply read them (prepareRag), searched in searchRagForReply. */
    /** v0.8.20.9: as the model this input is made for gets them (an "always" document that does not fit it is searched: rag-fit.ts). */
    ragDocuments: RagDocument[] = [];
    /** v0.8.20.9: the documents as they are stored, and the models of the route this input is made for (the others get their own: replySystemFor). */
    ragStored: RagDocument[] = [];
    /** T348: a Concierge or a Butler (rag-guide.ts guidesUsers): its replies are made with the fewest AI calls. */
    readonly fewestCalls = guidesUsers();
    /** T346, T348: its User Guide with the parts that match the conversation (chooseGuide; null: it has no such guide), and how much of it the input takes (fitRagToModel). */
    guide: GuideForReply | null = null;
    guideLimit = 0;
    /** T348: it may ask, instead of its reply, to read sections of the guide or earlier files first; once (readBeforeWriting). */
    mayRead = false;
    /** T348: the earlier pictures and files it may ask for (listOpenable; null: none are offered). */
    openable: OpenableFiles | null = null;
    /** T348: the attachments given with the turn (takeGivenAttachments). */
    givenRefIds: readonly string[] = [];
    /** T348: the reply's input as made again with what it asked to read (null: it asked for nothing); withSystemAdded goes back to it. */
    inputRead: { system: string; images: ModelImageInput[] } | null = null;
    ragRoute: readonly ModelConfig[] = [];
    /** v0.8.20.9: what the inputs made for the other models share with this one (never replaced, so a view of the run sees the same). */
    readonly ragShared: { rankings: Promise<RagRanking[]> | null; systems: Map<string, Promise<ModelInput>> } = { rankings: null, systems: new Map() };
    /** v0.8.20.9: what a step put after the fitted system prompt for one call (the judge's section of a deliberation); the other models' inputs get it too. */
    // v0.9.8 (T49, R15): counted among what is always given when the input is fitted (fitReplyInput: withSystemAdded, replySystemFor and
    // voiceInput fit it again when it does not fit beside the input); an inner voice's instruction is its view's (voiceInput)
    systemAdded = "";
    /** v0.9.8 (T49, R15): the tokens of what the last fit always gave (without systemAdded): what a step's section is fitted beside (judgeText). */
    alwaysGivenTokens = 0;
    /** v0.9.8 (T49, R15): whether what the last fit always gives (with systemAdded) is over its budget (an inner voice is not called then: oneVoice). */
    inputOver = false;
    characterSystem = "";
    /** T290: the parts of characterSystem, made once for the reply (replySources tells their kinds: never read again). */
    characterParts: readonly SystemPromptPart[] = [];
    baseSystem = "";
    inputBudget = 0;
    /** T330: the chat's lorebook entries chosen for this reply (lorebookForReply), for its private calls; null: none. */
    chatLorebook: string | null = null;
    ragSearchContent: string | null = null;
    archiveContent: string | null = null;
    unifiedContent: string | null = null;
    keywordText = "";
    keywordMemories: LongTermMemorySearchResult[] = [];
    completeMemoryOn = false;
    deliberate!: Awaited<ReturnType<typeof runDeliberateRecall>>;
    /** v0.8.20.3 (stage 5c): what the Character said is going on now (its deliberate recall's answer), and the views mixed into this reply. */
    situationNow: SituationKind | null = null;
    /** T47: the topic it said is in front of its mind now (with the situation), else the one it said last in this chat. */
    topicNow: string | null = null;
    /** T47: its perception of the chat, when it said the topic in front just now (kept once the reply uses it: markRecallUsed). */
    perceivedNow: Perception | null = null;
    /** T27: what it said it expects to come next (with the situation), kept with the reply. */
    expectNow: string | null = null;
    viewMix: ViewMix | null = null;
    /** T27 (0.9.55.6): the one this reply answers, with what they have been before, or the error of reading it; read once (answeredPerson), undefined until then. */
    answered: AnsweredRead | undefined = undefined;
    wordCues: Awaited<ReturnType<typeof runDeliberateRecall>>["results"] = [];
    cueHits: RecallCueHit[] = [];
    deliberateNoteAt = -1;
    /** T125: when it tried to remember what its note tells (deliberateRecallNote). */
    deliberateHeading = RECALLED_BEFORE_SPEAKING;
    /** T125: its deliberate look and recall alongside the speech, and what came to mind before that it says now (none: null). */
    noticing: ReplyNoticing | null = null;
    archiveKeywordText = "";
    archiveFollowsLongMemory = false;
    cognitionSnapshot: CognitionPromptSnapshot | undefined;
    speechKnowledge: SemanticKnowledgeRecallResult | null = null;
    unifiedBeforeRemoval: UnifiedRecallResult | null = null;
    givenAsOriginals = new Set<string>();
    shownByActiveContext = new Set<string>();
    /** v0.8.19.106 (S104-01, S104-02): Complete Memory as given before the input budget, and the message of each of its records. */
    completeGiven: { text: string | null; ids: string[] } = { text: null, ids: [] };
    /** T290: what AI Model Activity's 2030s tells of the reply's prompt by where it comes from (replySources): the excerpts of Complete Memory, the offer to deliberate, the schedule and Active Context as given; A69-02: and the attachments as given (whole, or each from its beginning). */
    archiveExcerpts: readonly DirectArchiveExcerpt[] = [];
    deliberationOffer: string | null = null;
    scheduleSource: PromptSource | null = null;
    activeGiven: string | null = null;
    attachmentGiven: string | null = null;
    /** v0.8.19.106 (S104-01): each memory given as its original conversation: those messages (none in the live conversation). */
    originalIds: Record<string, string[]> = {};
    system = "";
    makesImages = false;
    /** 0.9.7 (T212): it is told it can write reports of Yaori's errors (issue-report.ts), and the files of those it wrote. */
    writesIssues = false;
    /** T53: it is told it can write on Yaori's GitHub (issue-report.ts offersGithubPosts): new Issues and comments, each with the Synthetic's line. */
    writesGithub = false;
    issueFiles: AttachmentRef[] = [];
    issueReports: IssueReport[] = [];
    /** v0.8.19.107: the recall decision's call (the comparison of AI models: another AI model's); unset, the Character's own. */
    recallCall: DeliberateRecallCall | undefined;
    /** v0.8.19.109: the decision of the links to open (the comparison of AI models: another AI model's); unset, the Character's own. */
    openCall: DeliberateOpenCall | undefined;
    /** v0.8.19.108: what the reply's pictures keep, and their image models (the comparison of AI models: nothing, the window's). */
    imageKeeping: ImageKeeping = KEEP_IMAGES;
    /** v0.8.19.115: the AI models it may consult when the choice was offered in this reply's call (null: not offered). */
    // v0.8.19.132: the voices (an AI model and a way of thinking each).
    offeredDeliberation: ConsultVoice[] | null = null;
    /** v0.8.19.115: the comparison window offers the choice too (its speaking call). */
    offersDeliberation = false;
    /** T131: a reply of the comparison window: the window's AI model writes it, also after the inner council (no deliberation model). */
    comparing = false;
    /** v0.8.19.115: the inner deliberation of this reply (null: none). */
    deliberation: Deliberation | null = null;
    /** v0.9.2 (T49): whether its inner meeting may make a voice of its own (the comparison window: no, nothing of it is kept). */
    makesOwnVoices = true;
    /** v0.9.2 (T49): the NEW_VOICE_MARKER lines of its decision after the inner meeting (made once the reply is kept). */
    newVoices: string[] = [];
    /** v0.9.8 (T49): the voices it made itself, as it was told of them after the inner meeting (none: not told). */
    ownVoices: OwnVoices = NO_OWN_VOICES;
    /** v0.9.8 (T49): the DROP_VOICE_MARKER lines of its decision after the inner meeting (taken away once the reply is kept). */
    dropVoices: string[] = [];
    /** v0.8.19.122: the reasoning the reply's AI model gave back as text (kept only when the Character shows its inner talk). */
    reasoning = "";
    assistantText = "";
    /** T131: the model whose call writes now: its AI model, the Aux model choosing the weight of a 1:1 reply, its deliberation model. */
    speakingModel: CharacterDefinition["model"];
    /** T131: the Aux model that chooses the weight of this 1:1 reply (null: none; one call, as before: a group, or the Aux model is its AI model). */
    tierAux: ConfiguredFallbackModel | null = null;
    /** T131: the weight its Aux model chose (null: not chosen so). */
    tier: TierChoice | null = null;
    /** T131: the model whose call wrote the text last (null: none yet). */
    writtenBy: CharacterDefinition["model"] | null = null;
    /** 0.9.24.2 (T230): the model that answered the last rewrite written while typing (its own call told it: onModel). */
    rewrittenBy: string | null = null;
    /** T346: whether the text written now is waited for when a limit of the AI service that is back within a minute, or a busy service, refuses it (writtenByAux). */
    waitsForLimit = true;
    /** T230: the id a rewrite after the pictures was told by its own call (null: the text was not written so; wroteWith). */
    writtenById: string | null = null;
    made: Awaited<ReturnType<typeof makeImages>> | null = null;
    generationModelId = "";
    /**
     * T341: the refusal of the search alone under which the text to be posted was written (null: none). A rewrite after the
     * pictures searches nothing itself and tells the same text again: it keeps the first text's.
     */
    searchRefused: SearchRefused | null = null;
    /** T341: the same of the last rewrite written while typing (rewrittenBy). */
    rewriteSearchRefused: SearchRefused | null = null;
    /**
     * T132 (the 0.9.48 audit's A48-02): the persona unit in front when it began, whose definition (`character`) writes this utterance and
     * whose memory it is recorded in (storeUtterance), though a card's condition or its own choice puts another in front before it is stored.
     */
    readonly persona: { personaId?: string };
    /**
     * T132 (the 0.9.51.2 audit's A512-01): the memory of that persona (character.ts replyMemoryOf): what this reply reads of its Recent
     * Episodic Memory and Active Context (promptSnapshot), and what is held there (recentEpisodicHeldIds), is of it alone.
     */
    readonly memory: MemoryRead;
    constructor(input: {
        chatId: ChatId; chat: ChatDefinition; character: CharacterDefinition; onEvent: (event: StreamEvent) => void; signal: AbortSignal | undefined;
        cognitionLanes: CognitionLaneCoordinator | undefined; identityAmbiguity: UserIdentityAmbiguity | null; turnAttachmentContext: string | null;
        archiveRetriever: DirectChatArchiveRetriever | null; trace: ReplyTrace | null; speechIntentContext: SpeechIntentSection | null; pacing: SpeechPacingPlan;
        io: CharacterReplyIo; directReply: DirectReplyRequest | null; images: readonly ModelImageInput[]; newestAttachments?: NewestAttachments | null;
        look?: AttachmentLook | null; learnedClaimIds?: readonly string[]; readAhead?: readonly StoredMessage[] | null;
    }) {
        this.chatId = input.chatId; this.chat = input.chat; this.character = input.character; this.onEvent = input.onEvent; this.signal = input.signal;
        this.cognitionLanes = input.cognitionLanes; this.identityAmbiguity = input.identityAmbiguity; this.turnAttachmentContext = input.turnAttachmentContext;
        this.archiveRetriever = input.archiveRetriever; this.trace = input.trace; this.speechIntentContext = input.speechIntentContext; this.pacing = input.pacing;
        this.io = input.io; this.directReply = input.directReply; this.images = [...input.images]; this.newestAttachments = input.newestAttachments ?? null;
        this.look = input.look ?? null;
        this.learnedClaimIds = input.learnedClaimIds;
        this.readAhead = input.readAhead ?? null;
        this.speakingModel = input.character.model;
        this.persona = recordedPersonaOf(input.character.id);
        this.memory = { memory: replyMemoryOf(input.character.id, this.persona) };
    }
    /** v0.8.15.8: every section has its named place (speech-sections.ts); these first ones are the durable ones. */
    get contextSections(): string[] { return this.sections.durable; }
    get recentIds(): Set<string> { return new Set(this.recentHistory.map((message) => message.id)); }
}

async function generateCharacterReply(
    chatId: ChatId,
    chat: ChatDefinition,
    characterId: CharacterId,
    onEvent: (event: StreamEvent) => void,
    signal?: AbortSignal,
    // v0.8.15.11: the unused `recall` argument was removed (Long-term Memory reaches speech through the cognition lanes).
    cognitionLanes?: CognitionLaneCoordinator,
    identityAmbiguity: UserIdentityAmbiguity | null = null,
    /**
     * T124: the attachments' section and the pictures it is given (v0.8.15.170: the USER's newest message's PNG images for a
     * model that sees images; v0.8.22.99 (T31): with that message's part of them, `newest`), still being chosen (deliberate look)
     * while the reply's first steps run; taken before the reply is written (takeGivenAttachments), chosen again from the chat as it
     * is then when something was said meanwhile (rereadBeforeSpeech).
     */
    look: AttachmentLook | null = null,
    archiveRetriever: DirectChatArchiveRetriever | null = null,
    trace: ReplyTrace | null = null,
    speechIntentContext: SpeechIntentSection | null = null,
    pacing: SpeechPacingPlan = { mode: "unpaced", intervalMs: 0 },
    independentCharacterIo: CharacterReplyIo | null = null,
    /** v0.8.13.60: a 1:1 reply without Speech Intent (the choices offered, and what the speaking model chose). */
    /** v0.8.15.24: `uttered` is the stored reply, so what it did with the reply is recorded right after it. */
    directReply: DirectReplyRequest | null = null,
    /** T125: its deliberate look and recall alongside the speech, and what came to mind before that it says now. */
    // none given: nothing came to mind before, nothing to look at alongside
    noticing: ReplyNoticing = new ReplyNoticing(null, null, true),
    /** 0.9.18 (T217, G1): the Claims its own research just added, when that woke its Speech Intent. */
    learnedClaimIds?: readonly string[],
): Promise<boolean> {
    personaForChat(characterId, chatId); // 0.9.42.1.2 (T132): a persona it brought itself in another chat goes back, unless it stays
    if (!independentCharacterIo) throw new Error(`Character ${characterId}: an utterance needs the Akane Chat transport (there is no local chat).`);
    // T132: a persona called by its name comes to answer the call, before its definition is taken (R08: the reply is written by it)
    const readAhead = await calledFromOutside(characterId, chatId, independentCharacterIo);
    const character = CHARACTERS[characterId];
    if (!character) throw new Error(`Character ${characterId} is not configured.`);
    const run = new ReplyRun({ chatId, chat, character, onEvent, signal, cognitionLanes, identityAmbiguity, turnAttachmentContext: null, archiveRetriever,
        trace, speechIntentContext, pacing, io: independentCharacterIo, directReply, images: [], look, learnedClaimIds, readAhead });
    run.noticing = noticing;
    const endPlace = takeReplyPlace(run); // T126 (T174: with none before it, it begins on the board at once)
    try { return await speakReply(run); }
    catch (error) { return await replyFailed(run, error); }
    finally { endPlace(replyOut(run)); }
}

/**
 * T126 (Q53-A): a Character's replies in a chat, in the order they began. Its turn is let go once a reply is written
 * (releaseSpeechTurn), so the next one prepares (reads, searches, recalls, looks) while that one is typed and published; it
 * is written after that one is out, so it knows what it said. Per Character and chat: the last reply begun there, settled
 * once it ends with how it ended (ReplyOut).
 */
const repliesInChat = new Map<string, Promise<ReplyOut>>();
/** T126: per Character and chat, the chat's last message an ended reply there had read (answered, or changed or withheld its reply for). */
const readByRepliesInChat = new Map<string, string>();
/** When it was published (null: it said nothing), and the chat's last message it had read (what it answered, or read while typing). */
type ReplyOut = { publishedAtMs: number | null; readUpTo: string | undefined };
type EarlierReply = { ended: Promise<ReplyOut>; done: boolean; publishedAtMs: number | null; readUpTo: string | undefined };

/** How the reply ended, for the reply after it in the chat. */
function replyOut(run: ReplyRun): ReplyOut {
    return { publishedAtMs: run.publishedAtMs, readUpTo: run.readWhileTyping ?? (run.publishedAtMs === null ? undefined : run.triggerMessageId) };
}

/**
 * Takes its place after the reply begun before it in this chat (run.earlier); returns what ends the place, with how it ended.
 * T174: with none before it, it begins on the board now (announceReply); else once that one is out (speakReply).
 */
function takeReplyPlace(run: ReplyRun): (out: ReplyOut) => void {
    const key = `${run.character.id}\u0000${run.chatId}`;
    const before = repliesInChat.get(key);
    let end: (out: ReplyOut) => void = () => undefined;
    const mine = new Promise<ReplyOut>((resolve) => { end = resolve; });
    repliesInChat.set(key, mine);
    if (before) {
        const earlier: EarlierReply = { ended: before, done: false, publishedAtMs: null, readUpTo: undefined };
        void before.then((out) => { earlier.done = true; earlier.publishedAtMs = out.publishedAtMs; earlier.readUpTo = out.readUpTo; });
        run.earlier = earlier;
    } else announceReply(run);
    return (out) => {
        if (out.readUpTo) readByRepliesInChat.set(key, out.readUpTo);
        end(out);
        if (repliesInChat.get(key) === mine) repliesInChat.delete(key);
    };
}

/**
 * The reply begins on the board (its row, still empty). T174: a reply after another of the Character's in the same chat begins
 * there once that one is out: the board shows one reply being made per speaker, and the new one's row took the place of the
 * reply still being typed (its typing seemed to stop).
 */
function announceReply(run: ReplyRun): void {
    if (run.announced) return;
    run.announced = true;
    run.onEvent({ type: "start", speakerId: run.character.id, speakerName: run.character.name, timestamp: run.processingStartedAt, generationId: run.generationId });
}

/** T126: what is left to wait before it writes: its reply before (until it is out), then the gap after its last utterance. */
function earlierReplyPending(run: ReplyRun): boolean {
    const earlier = run.earlier;
    if (!earlier) return false;
    return !earlier.done || (earlier.publishedAtMs !== null && selfSpeechGapLeft(earlier.publishedAtMs) > 0);
}

async function afterEarlierReply(run: ReplyRun): Promise<void> {
    const { publishedAtMs } = await run.earlier!.ended;
    const gap = publishedAtMs === null ? 0 : selfSpeechGapLeft(publishedAtMs);
    if (gap > 0) await sleep(gap, undefined, run.signal ? { signal: run.signal } : undefined);
}

/**
 * v0.8.19.107 (to find the AI model that suits a Character, its replies with several AI models side by side; Akane
 * Chat's [Compare AI models]): one reply of the Character with another AI model, in the chat it has with that USER, to the
 * conversation of the comparison window. It remembers as always (Long-term Memory, Complete Memory, knowledge, what it has in
 * mind for that chat) and its recall decision and the speech use that AI model with its own Aux model; nothing of it is kept:
 * no message, no log of the chat, no image, no mark on its recall, nothing sent to Akane Chat's chat.
 */
export async function trialCharacterReply(input: { characterId: CharacterId; chatId: ChatId; modelId: string; imageModelId: string; session: string; history: readonly StoredMessage[];
    cognitionLanes?: CognitionLaneCoordinator; signal?: AbortSignal }): Promise<{ text: string; modelId: string; images: Array<{ id: string; name: string; png: string }>; deliberation?: unknown }> {
    const base = CHARACTERS[input.characterId];
    if (!base) throw new Error(`Character ${input.characterId} is not configured.`);
    if (!getModelConfig(input.modelId)) throw new Error(`The AI model ${input.modelId} is not in models.json.`);
    const character: CharacterDefinition = { ...base, model: new ConfiguredFallbackModel(input.modelId), config: { ...base.config, model: input.modelId } };
    const io = trialReplyIo(input.session, input.history);
    const run = new ReplyRun({ chatId: input.chatId, chat: getChat(input.chatId), character, onEvent: () => {}, signal: input.signal, cognitionLanes: input.cognitionLanes,
        identityAmbiguity: null, turnAttachmentContext: imagesInChatPromptLine(trialImageNames(input.history)), archiveRetriever: new DirectChatArchiveRetriever(), trace: null, speechIntentContext: null,
        pacing: { mode: "unpaced", intervalMs: 0 }, io, directReply: null, images: [] });
    run.recallCall = auxModelDeliberateRecallCallFor(input.modelId);
    run.openCall = auxModelDeliberateOpenCallFor(input.modelId);
    run.imageKeeping = trialImageKeeping(input.modelId, input.imageModelId); // v0.8.19.153: the window's image model
    run.offersDeliberation = true; // v0.8.19.115: the window's AI model chooses (1A of 0.8.19.107)
    run.comparing = true; // T131: and writes the reply itself
    run.makesOwnVoices = false; // v0.9.2 (T49): nothing of the window is kept, so it makes no voice of its own
    // T330: on the clock of the chat it is compared in (the chat's own time zone when it has one), as a reply there is
    return inChatClock(input.chatId, async () => {
        await trialReplySteps(run);
        return { text: run.assistantText.trim(), modelId: input.modelId, images: trialReplyImages(run, input.session), ...(await trialDeliberationInLanguage(run)) }; // v0.8.19.135
    });
}

/** v0.8.19.108 (pictures in the comparison too): the window's pictures by name, newest first, as in a chat. */
function trialImageNames(history: readonly StoredMessage[]): string[] {
    return [...new Set(history.flatMap((message) => (message.attachments ?? []).map((ref) => ref.name)).filter(isImageAttachmentName).reverse())];
}

/** v0.8.19.108: the pictures this reply made (kept in memory by the page), as PNG in base64 for the page. */
function trialReplyImages(run: ReplyRun, session: string): Array<{ id: string; name: string; png: string }> {
    return (run.made?.attachments ?? []).map((ref) => ({ id: ref.id, name: ref.name, png: trialImage(session, ref.id)!.bytes.toString("base64") }));
}

/** v0.8.19.108: the conversation of the window; its pictures in this process's memory by the page (trial-images.ts), never committed. */
function trialReplyIo(session: string, history: readonly StoredMessage[]): CharacterReplyIo {
    return {
        history: async () => history,
        ...(chatLorebookReader ? { lorebook: chatLorebookReader } : {}), // T330: the lorebook of the chat the comparison is of
        commit: async () => { throw new Error("A trial reply is never kept."); },
        uploadAttachment: async (_chatId, name, mimeType, bytes) => ({ id: keepTrialImage(session, name, bytes), name, mimeType, size: bytes.length }),
        attachmentBytes: async (_chatId, ref) => {
            const kept = trialImage(session, ref.id);
            if (!kept) throw new Error(`${ref.name}: this picture of the comparison is no longer kept (the page was left too long)`);
            return kept.bytes;
        },
    };
}

/** The steps of an utterance that read (beginReply without its log and calendar; no mark on the recall, nothing after the text). */
async function trialReplySteps(run: ReplyRun): Promise<void> {
    run.given = await givenChatHistory(run.io, run.chatId);
    run.profile = resolveCognitionProfile(run.character.config);
    run.history = sinceSleep(run.character.id, run.profile, run.given); // v0.8.22.81 (T32): after the Character's boundary after sleep
    run.recentHistory = recentConversationMessages(run.history, run.profile.liveMessages);
    run.cognition = characterCognitionCapabilities(run.character.config);
    addDurableSections(run);
    prepareCardInstructions(run);
    await learnImageFaceUse(run); // v0.8.20.2
    chooseGuide(run); // T346, T348
    prepareRag(run);
    await searchRagForReply(run);
    await lorebookForReply(run); // v0.8.19.238
    await openLinksForReply(run); // v0.8.19.109
    await recallForReply(run);
    await searchCompleteMemory(run);
    await unifiedRecallForReply(run);
    await fitReplyInput(run);
    await speakThinking(run); // v0.8.19.115: with its inner deliberation when it chooses one
    await makeReplyImages(run); // v0.8.19.108: kept in memory only (trialImageKeeping, trialReplyIo)
}

/** The steps of one utterance, in order; false when it is not said (held back, or rather said elsewhere). */
// T122: each step measured for the wake's timing (reply-timing.ts); the AI models' calls inside them are added by their telemetry.
async function speakReply(run: ReplyRun): Promise<boolean> {
    await timedStep("Reading the chat", () => beginReply(run));
    if (run.trace?.words) return await sayAsWritten(run, run.trace.words); // T348
    prepareCardInstructions(run);
    await timedStep("Faces of its images", () => learnImageFaceUse(run)); // v0.8.20.2
    chooseGuide(run); // T346, T348
    prepareRag(run);
    await timedStep("RAG search", () => searchRagForReply(run));
    await timedStep("Lorebook", () => lorebookForReply(run)); // v0.8.19.238
    await timedStep("Opening links", () => openLinksForReply(run)); // v0.8.19.109
    await timedStep("Keyword recall", () => recallAlongside(run)); // T125: its deliberate recall goes on alongside
    if (earlierReplyPending(run)) await timedStep("Waiting for its reply before to be out", () => afterEarlierReply(run)); // T126
    announceReply(run); // T174: its reply before is out
    if (!(await timedStep("Reading the chat again", () => rereadBeforeSpeech(run)))) return false; // T124
    await timedStep("Waiting for the attachments", () => takeGivenAttachments(run)); // T124
    await timedStep("Listing the earlier files", () => listOpenable(run)); // T348
    await timedStep("What came to mind", () => useNoticed(run)); // T125
    await timedStep("Complete memory search", () => searchCompleteMemory(run));
    await timedStep("Recalled memories", () => unifiedRecallForReply(run));
    markRecallUsed(run);
    await timedStep("Fitting the prompt", () => fitReplyInput(run));
    await timedStep("Speech", () => speakThinking(run)); // v0.8.19.115: with its inner deliberation when it chooses one
    if (!(await timedStep("Settling the reply", () => settleDirectReply(run)))) return false;
    await timedStep("Images of the reply", () => makeReplyImages(run));
    await timedStep("Reports of Yaori's errors", () => placeIssueReports(run)); // 0.9.7 (T212)
    addArchiveFooter(run);
    releaseSpeechTurn(); // T126: written; the next wake prepares while it is typed and published
    return await typeAndPublish(run);
}
async function typeAndPublish(run: ReplyRun): Promise<boolean> {
    if (isPacedSpeech(run.pacing) && !(await timedStep("Typing", () => typeReply(run)))) return false;
    return await timedStep("Publishing", () => publishReply(run));
}
/** T348: an utterance whose words are there already (the greeting of a Concierge or a Butler, as its card has it): no AI model writes it. */
async function sayAsWritten(run: ReplyRun, words: string): Promise<boolean> {
    if (earlierReplyPending(run)) await afterEarlierReply(run);
    announceReply(run);
    run.assistantText = words;
    if (!isPacedSpeech(run.pacing)) run.onEvent({ type: "delta", speakerId: run.character.id, text: words });
    releaseSpeechTurn();
    return await typeAndPublish(run);
}

/**
 * T124: the attachments it chose to look at (deliberate look), chosen while the steps before ran. Its sections come before what
 * the steps added (the links it opened), and its pictures before theirs, as when it was chosen first.
 */
async function takeGivenAttachments(run: ReplyRun): Promise<void> {
    if (!run.look) return;
    const given = await run.look.given;
    run.givenRefIds = run.look.refs.refIds;
    run.look = null;
    run.turnAttachmentContext = given.attachments;
    run.newestAttachments = given.newest;
    run.images = [...given.images, ...run.images];
    run.sections.attachment = [given.attachments, run.sections.attachment].filter(Boolean).join("\n\n") || null;
}

/**
 * T125 (the reply waited for its deliberate look and recall, 4 and 9 seconds with a cloud model, before it began to write): it
 * writes with what is in mind at once, and looks and tries to remember alongside. What comes back before it writes goes into the
 * reply; what comes back after, when something came of it, is kept for the chat and Speech Intent is woken as by a late recall
 * (it decides whether to say more). A reply woken so does not look or recall alongside again: it says what came to mind (`before`).
 * T181 (the pictures a Character chose reached it minutes later, all at once: its recall waited for an Embedding server that did
 * not answer, and the look was taken only with the recall): the look and the recall are each taken when it comes back.
 */
class ReplyNoticing {
    /** What came to mind alongside an earlier reply of the chat and is not said yet: this reply says it. */
    readonly before: NoticedWhileSpeaking | null;
    private readonly look: Promise<LookedAlongside | null> | null;
    /** Whether it tries to remember alongside this reply. */
    readonly recalls: boolean;
    private came: NoticedWhileSpeaking | null = null;
    private writing = false;
    constructor(before: NoticedWhileSpeaking | null, look: Promise<LookedAlongside | null> | null, recalls: boolean) {
        this.before = before; this.look = look; this.recalls = recalls;
    }
    /**
     * Its recall begins (its look began with the reply): what each brings is taken when it comes back, alongside the speech (T181:
     * the look does not wait for the recall, nor the recall for the look).
     */
    begin(run: ReplyRun, recall: Promise<NoticedWhileSpeaking["recalled"]> | null): void {
        this.takeWhenBack(run, this.look, "[DeliberateLook]", "looking", (looked) => ({ note: "", recalled: null, looked }));
        this.takeWhenBack(run, recall, "[DeliberateRecall]", "remembering", (recalled) => ({ note: "", recalled, looked: null }));
    }
    private takeWhenBack<T>(run: ReplyRun, coming: Promise<T> | null, tag: string, what: string, noticedOf: (value: T) => NoticedWhileSpeaking): void {
        if (!coming) return;
        void coming.then((value) => this.arrived(run, noticedOf(value))).catch((error: unknown) => {
            if (!run.signal?.aborted) console.error(`${tag} ${run.character.name}: ${what} alongside the reply failed: ${error instanceof Error ? error.message : String(error)}`);
        });
    }
    private arrived(run: ReplyRun, noticed: NoticedWhileSpeaking): void {
        if (run.signal?.aborted) return; // the reply gave way to a newer message: its own reply looks and recalls again
        if (!this.writing) { this.came = this.came ? mergedNoticed(this.came, noticed) : noticed; return; }
        if (!cameOf(noticed)) return;
        run.cognitionLanes!.holdNoticedWhileSpeaking(run.character.id, run.chatId, run.given, { ...noticed, note: noticedNote(noticed) });
    }
    /** The reply begins to write: what came to mind until now (`before`, then what came alongside it), and when it tried. */
    beforeWriting(): { noticed: NoticedWhileSpeaking | null; heading: string } {
        this.writing = true;
        const noticed = this.before && this.came ? mergedNoticed(this.before, this.came) : this.before ?? this.came;
        return { noticed, heading: this.before ? RECALLED_WHILE_SPEAKING : RECALLED_BEFORE_SPEAKING };
    }
}

/** T125: something came of the look and recall alongside the speech: a memory, words to look for, or what it chose to look at. */
function cameOf({ recalled, looked }: NoticedWhileSpeaking): boolean {
    return Boolean(looked?.names.length) || Boolean(recalled && (recalled.memories.length || recalled.claims.length || recalled.results.some((result) => result.how === "words")));
}

/** T125: what came to mind alongside the speech, as Speech Intent reads it (what it tried to remember and found, what it chose to look at). */
function noticedNote({ recalled, looked }: NoticedWhileSpeaking): string {
    const cues = recalled?.results.map((result) => `"${promptField(result.cue, 200)}"`) ?? [];
    return [
        cues.length ? `You tried to remember: ${cues.join(", ")}.` : null,
        recalled?.memories.length ? ["What came back:", ...recalled.memories.map((memory) => `- ${promptText(memory.memoryText)}`)].join("\n") : null,
        recalled?.claims.length ? `What came back of what you had learned:\n${externalMaterial("learned-claims", recalled.claims.map((claim) => `- ${claim.claimText}`).join("\n"))}` : null, // 0.9.18 (T217, G3); T334: as material from outside
        recalled?.results.some((result) => result.how === "words") ? "Its words are looked for in your complete memory when you speak." : null,
        looked?.names.length ? `You chose to look at: ${looked.names.map((name) => promptField(name, 120)).join(", ")} (you see them when you speak).` : null,
    ].filter(Boolean).join("\n");
}

/** T125: Keyword Recall at once; its deliberate recall alongside the speech (not when it says what came to mind before). */
async function recallAlongside(run: ReplyRun): Promise<void> {
    keywordRecallForReply(run);
    const noticing = run.noticing!;
    noticing.begin(run, noticing.recalls ? timedStep("Deliberate recall (alongside the speech)", () => deliberateRecallFor(run)) : null);
}

/** T125: what came to mind before it writes goes into the reply (its recall, and the pictures and files it chose to look at). */
async function useNoticed(run: ReplyRun): Promise<void> {
    const { noticed, heading } = run.noticing!.beforeWriting();
    await useRecalled(run, noticed?.recalled ?? null, heading);
    if (!noticed?.looked) return;
    const given = new Set(run.images.map((image) => image.filename)); // what the reading before writing gave already is given once
    run.images.push(...noticed.looked.images.filter((image) => !given.has(image.filename)));
    run.sections.attachment = [run.sections.attachment, noticed.looked.section].filter(Boolean).join("\n\n") || null;
    if (noticed.looked.names.length) console.log(`[DeliberateLook] ${run.character.name}: what it chose to look at goes into this reply: ${noticed.looked.names.join(", ")}`);
}

/**
 * T124: what was said in the chat while it prepared its reply (looked, searched, recalled) is read before it writes: it answers
 * the conversation as it is now, once, and the wake those messages started is not run again for them (readUpTo, speech.ts). What
 * it looks at is chosen again from that conversation, so a message said meanwhile is answered with its attachments (a picture
 * sent with "look at this"), as its own wake would have given them.
 */
// T126: false when this wake is over before it writes (ownWakeSuperseded).
async function rereadBeforeSpeech(run: ReplyRun): Promise<boolean> {
    const latest = await givenChatHistory(run.io, run.chatId);
    if (ownWakeSuperseded(run, latest) || answeredBefore(run, latest)) return false;
    const newer = draftSupersededBy(latest, run.triggerMessageId, run.character.id);
    // T126: its reply before this one, published meanwhile, is in the conversation it answers too. T128: and so are the pictures
    // that reply posted (its own pictures of the chat are read again from the chat as it is now)
    if (latest.at(-1)?.id !== run.given.at(-1)?.id) {
        takeChatAsItIs(run, latest);
        if (run.look) run.look = run.look.again(latest);
    }
    if (!newer.length) return true;
    console.log(`[SpeechIntent] ${run.character.name}: ${newer.length} new message(s) came while preparing the reply; it reads them before writing`);
    run.triggerMessageId = latest.at(-1)?.id;
    if (run.trace) run.trace.readUpTo = run.triggerMessageId;
    return true;
}

/** The conversation it replies to, as the chat is now. */
function takeChatAsItIs(run: ReplyRun, latest: ChatHistory): void {
    run.given = latest;
    run.history = sinceSleep(run.character.id, run.profile, latest);
    run.recentHistory = recentConversationMessages(run.history, run.profile.liveMessages);
    run.sections.personFrame = personFrameOf(run);
    chooseGuide(run); // T348
}

/**
 * T126: a reply before it in this chat read what woke this one already (it answered it, or changed or withheld its reply for it
 * while typing, v0.8.13.56): it was considered once, by that reply, and this wake ends without writing (as T124's readUpTo). A
 * reply that kept its draft as it was did not answer it: this one does, knowing that reply.
 */
function answeredBefore(run: ReplyRun, latest: ChatHistory): boolean {
    const read = readByRepliesInChat.get(`${run.character.id}\u0000${run.chatId}`);
    const woken = run.trace?.wokenBy;
    if (!read || !woken) return false;
    const readAt = latest.findIndex((message) => message.id === read);
    const wokenAt = latest.findIndex((message) => message.id === woken);
    if (readAt < 0 || wokenAt < 0 || readAt < wokenAt) return false;
    console.log(`[SpeechIntent] ${run.character.name}: its reply before read what woke it already; this wake ends without writing`);
    if (run.directReply) run.directReply.readUpTo = read; // a 1:1 reply: what it read is considered (speech.ts)
    run.onEvent({ type: "cancel", speakerId: run.character.id, generationId: run.generationId });
    return true;
}

/**
 * T126: woken by its own utterance (whether to go on), it has spoken in the chat since (its reply before, typed meanwhile):
 * what it decided was for a conversation that is no longer there. The wake ends without writing; that newer utterance woke it
 * again.
 */
function ownWakeSuperseded(run: ReplyRun, latest: ChatHistory): boolean {
    const wokenAt = latest.findIndex((message) => message.id === run.trace?.wokenBy);
    const woken = latest[wokenAt];
    if (!woken || !isSelfSpeech(woken, run.character.id)) return false;
    if (!latest.slice(wokenAt + 1).some((message) => isSelfSpeech(message, run.character.id))) return false;
    console.log(`[SpeechIntent] ${run.character.name}: woken by its own utterance, it has spoken there since; this wake ends without writing`);
    run.onEvent({ type: "cancel", speakerId: run.character.id, generationId: run.generationId });
    return true;
}

/**
 * v0.8.19.115 (a deliberative path): the speaking step. Speech Intent chose to deliberate, or the speaking call (offered the
 * choice) answered DELIBERATE_MARKER: the Character talks the reply over in its own mind (deliberate), and the reply is the one written
 * after it. Otherwise the speaking call's text is the reply, as before (the same calls).
 */
async function speakThinking(run: ReplyRun): Promise<void> {
    startIntentDeliberation(run);
    if (!run.deliberation) await speakByWeight(run);
    if (run.deliberation) await deliberate(run);
}

/**
 * T131: the utterance by its weight. A reply without Speech Intent whose Aux model chooses it (chooseTier); v0.9.10: one Speech
 * Intent decided as everyday talk, written by the Aux model (intentChat), or with care, written by the AI model; the model that
 * writes is told what Speech Intent chose (R08: writeAsChosen). Otherwise (no weight chosen, or deliberate with nobody to consult,
 * which was not offered: told of none) the speaking call as before (offered the choice to deliberate when it is).
 */
async function speakByWeight(run: ReplyRun): Promise<void> {
    if (run.tierAux) return chooseTier(run, run.tierAux);
    const tier = run.trace?.tier;
    if (tier === "chat") return intentChat(run);
    if (tier === "serious") {
        console.log(`[ReplyTier] ${run.character.name}: serious (chosen by Speech Intent; written by ${run.character.model.id})`);
        return writeAsChosen(run, { tier, reason: null, problem: null });
    }
    if (tier === "deliberate") console.log(`[ReplyTier] ${run.character.name}: Speech Intent chose to think it over with nobody to consult; the AI model writes`);
    await streamReplyText(run);
    deliberationAsked(run);
}

/**
 * v0.9.10: Speech Intent chose everyday talk: its Aux model writes the utterance, told of that choice (R08); an Aux model that is
 * the AI model, or that cannot write, leaves it to the AI model, told the same (it is what Speech Intent chose).
 */
async function intentChat(run: ReplyRun): Promise<void> {
    const choice: TierChoice = { tier: "chat", reason: null, problem: null };
    const aux = auxModelOf(run);
    console.log(`[ReplyTier] ${run.character.name}: chat (chosen by Speech Intent; written by ${(aux ?? run.character.model).id})`);
    if (!aux) return writeAsChosen(run, choice);
    await chatByAux(run, aux, choice);
}

/** Everyday talk chosen before the call (Speech Intent; 0.9.10.3 the decision model): the Aux model writes, told of it; failing, the AI model. */
async function chatByAux(run: ReplyRun, aux: ConfiguredFallbackModel, choice: TierChoice): Promise<void> {
    try { await writtenByAux(run, aux, () => writeAsChosen(run, choice)); }
    catch (error) {
        if (run.signal?.aborted) throw error;
        console.warn(`[ReplyTier] ${run.character.name}: the Aux model did not write (${error instanceof Error ? error.message : String(error)}); the AI model writes`);
        run.assistantText = "";
        await writeAsChosen(run, choice);
    }
}

/**
 * T131 (reply-tier.ts): the Aux model that chooses the weight of a reply without Speech Intent: the 1:1 chat's, and v0.9.10 a
 * group's (cognition.groupDirectReply). Null: a reply after Speech Intent, a trial, or the Aux model is its AI model.
 */
function tierAuxModel(run: ReplyRun): ConfiguredFallbackModel | null {
    return run.directReply ? auxModelOf(run) : null;
}

/**
 * T131: the Aux model of the Character's AI model (null: it is the AI model: one call as before). Its route is its own fallback
 * (as Speech Intent's, one auxModel hop).
 */
function auxModelOf(run: ReplyRun): ConfiguredFallbackModel | null {
    const mainId = run.character.model.id;
    const route = characterInternalModelRouteForPurpose(mainId, "speech_intent");
    if (route[0]!.id === mainId) return null;
    return new ConfiguredFallbackModel(route[0]!.id, undefined, route.map((entry) => entry.id));
}

/**
 * T131: the Aux model reads the reply's prompt with the choices of weight and answers (silent and chat: its answer is the
 * reply's, read by settleDirectReply); serious: the AI model writes with the same prompt; deliberate: the inner council, then
 * the deliberation model (deliberate). What it chose is kept with its perception of the chat (in memory).
 */
async function chooseTier(run: ReplyRun, aux: ConfiguredFallbackModel): Promise<void> {
    const { character, chatId } = run;
    const consults = offeredVoices(run); // T49
    const perception = run.perceivedNow ?? perceptionOf(character.id, chatId);
    const section = tierChoiceSection(character.name, { voices: consults?.map((voice) => consultTitle(voice, character.name)) ?? null, language: innerTalkLanguage(chatId),
        perception, previous: previousTier(character.id, chatId, perception), group: run.directReply?.group ?? null });
    const judged = await judgedChoice(run, consults !== null); // 0.9.10.3: its provider's decision model first (tier-judge.ts)
    const tier = judged?.choice ?? await auxTierAnswer(run, aux, section, consults !== null);
    run.tier = tier;
    noteTier(character.id, chatId, perception, tier.tier);
    console.log(`[ReplyTier] ${character.name}: ${tier.tier} (chosen by ${judged?.by ?? aux.id})${tier.problem ? `; ${tier.problem}` : ""}`);
    await answerByTier(run, aux, tier, consults, judged !== null);
}

/** T131: what follows the weight chosen: the inner council, the AI model, or (0.9.10.3: chosen by the decision model) the Aux model writes. */
async function answerByTier(run: ReplyRun, aux: ConfiguredFallbackModel, tier: TierChoice, consults: ReturnType<typeof offeredVoices>, judged: boolean): Promise<void> {
    if (tier.tier === "deliberate") run.deliberation = newDeliberationIn(tier.reason, consults!, run.chatId); // offered only with them (tierOf, judgedTier)
    if (tier.tier === "serious") await writeAsChosen(run, tier);
    if (judged && tier.tier === "chat") await chatByAux(run, aux, tier); // the Aux model's own choice of chat is its reply already
}

/**
 * T131 (0.9.10.3): the weight its AI model's provider's decision model chose from the conversation (tier-judge.ts), when it is sure of
 * everyday talk, care or thinking it over; null: no decision model, a key that is not there, silence, unsure, or no answer (the
 * Aux model chooses as before).
 */
async function judgedChoice(run: ReplyRun, canDeliberate: boolean): Promise<{ choice: TierChoice; by: string } | null> {
    const judge = decisionModelOf(run.character.model.id);
    if (!judge) return null;
    let apiKey = ""; // a local decision model takes none
    try { if (judge.provider !== "local") apiKey = getCharacterApiKey(run.character, judge.provider, judge.apiKeyEnv); }
    catch (error) { if (isApiKeyNotConfiguredError(error)) return null; throw error; } // no key for it: the Aux model chooses
    const state = judgedState(run.character.name, run.character.id, run.recentHistory);
    const judged = await askDecisionModel({ judge, apiKey, state, canDeliberate, characterId: run.character.id, signal: run.signal });
    const tier = judgedTier(judged, canDeliberate);
    return tier ? { choice: { tier, reason: null, problem: null }, by: judge.model } : null;
}

/** T131: the speaking model writes after a weight chosen before its call, told of it only when it was chosen (R08: reply-tier.ts tierNote). */
async function writeAsChosen(run: ReplyRun, choice: TierChoice): Promise<void> {
    const note = tierNote(choice);
    await (note ? withSystemAdded(run, `\n\n${note}`, () => streamReplyText(run)) : streamReplyText(run));
}

/** T131: the Aux model's answer and the weight it chose; an Aux model that cannot answer is taken as serious (the AI model writes). */
async function auxTierAnswer(run: ReplyRun, aux: ConfiguredFallbackModel, section: string, canDeliberate: boolean): Promise<TierChoice> {
    try {
        await writtenByAux(run, aux, () => withSystemAdded(run, `\n\n${section}`, () => streamReplyText(run)));
        run.assistantText = fromTierMark(run.assistantText); // T209 (A92-03): a line before the mark is neither the reply nor kept
        return tierOf(run.assistantText, canDeliberate);
    } catch (error) {
        if (run.signal?.aborted) throw error;
        run.assistantText = "";
        return { tier: "serious", reason: null, problem: `the Aux model did not answer: ${error instanceof Error ? error.message : String(error)}` };
    }
}

/** T131: a step written by another model than the Character's AI model (the Aux model, the deliberation model). */
async function withSpeakingModel<T>(run: ReplyRun, model: CharacterDefinition["model"], step: () => Promise<T>): Promise<T> {
    const before = run.speakingModel;
    run.speakingModel = model;
    try { return await step(); } finally { run.speakingModel = before; }
}

/** T346: a step the AI model makes when the Aux model cannot: a limit of the Aux model's, or its service being busy, is not waited for. */
async function writtenByAux(run: ReplyRun, aux: ConfiguredFallbackModel, step: () => Promise<void>): Promise<void> {
    run.waitsForLimit = false;
    try { await withSpeakingModel(run, aux, step); } finally { run.waitsForLimit = true; }
}

/** What a step puts after the fitted system prompt for its call (the other models' inputs get it too: replySystemFor). */
// v0.9.8 (T49, R15: the one way a section is put after the fit: the choice of weight, the serious note, the inner deliberation's
// section): when the input and the section do not fit its budget together, the input is fitted again with the section counted among
// what is always given (the layers give way in their order: fitReplyInput), and the pictures as that input gives them.
async function withSystemAdded<T>(run: ReplyRun, added: string, step: () => Promise<T>): Promise<T> {
    const base = run.system, images = run.images;
    run.systemAdded = added;
    const input = await inputBeside(run, added);
    run.system = `${input.system}${added}`;
    run.images = input.images;
    // T348: an input made again in the step, with what the reply asked to read, is the reply's from then on
    try { return await step(); } finally { run.system = run.inputRead?.system ?? base; run.images = run.inputRead?.images ?? images; run.systemAdded = ""; }
}
/** v0.9.8 (T49, R15): the reply's input as it is when `added` fits beside it in its budget, else fitted again with `added` counted. */
async function inputBeside(run: ReplyRun, added: string): Promise<{ system: string; images: ReplyRun["images"] }> {
    if (promptRoom(run.inputBudget, run.system, added, run.messages[0]!.content) >= 0) return { system: run.system, images: run.images };
    const view = await refittedView(run);
    console.log(`[InputBudget] ${run.character.name}: fitted again beside the section of this step (~${estimateInputTokens(added)} tokens)`);
    return { system: view.system, images: view.images };
}

/**
 * v0.9.8.3 (T49, R13: the one way the reply's input is fitted again for one call: inputBeside, voiceSystem, replySystemMadeFor): a view
 * of the run of its own (its sections copied, so the reply's own input is not changed; its deliberate note not rewritten again),
 * changed first by `prepare` (another input budget, a step's section, the documents judged for another model), then fitted.
 */
async function refittedView(run: ReplyRun, prepare: (view: ReplyRun) => void | Promise<void> = () => {}): Promise<ReplyRun> {
    const view = Object.create(run) as ReplyRun;
    view.sections = { ...run.sections, durable: [...run.sections.durable], cognition: [...run.sections.cognition] };
    view.deliberateNoteAt = -1;
    await prepare(view);
    await fitReplyInput(view);
    return view;
}

/** T131 (Q55-A): the model that writes after the inner council: the AI model's deliberationModel, else the AI model itself. */
function deliberationWriter(run: ReplyRun): CharacterDefinition["model"] {
    if (run.comparing) return run.character.model;
    const mainId = run.character.model.id;
    const writerId = resolveDeliberationModelId(mainId);
    return writerId === mainId ? run.character.model : speakingModelOf(writerId);
}
/** Speech Intent chose it (and the card names models to consult). */
function startIntentDeliberation(run: ReplyRun): void {
    const consults = offeredVoices(run); // v0.8.19.132; T49: or alone
    const asked = run.trace?.deliberate;
    if (asked && consults) run.deliberation = newDeliberationIn(asked.reason, consults, run.chatId); // v0.8.19.135: in the chat's language
}
/** The speaking call, offered the choice, chose it. */
function deliberationAsked(run: ReplyRun): void {
    if (!run.offeredDeliberation) return;
    const asked = deliberateAsked(run.assistantText);
    if (asked) run.deliberation = newDeliberationIn(asked.reason, run.offeredDeliberation, run.chatId); // v0.8.19.135
}
/** The choice offered in the speaking call: a 1:1 reply, a group reply without Speech Intent, the comparison window. */
function addDeliberationOffer(run: ReplyRun): void {
    const consults = offeredVoices(run); // v0.8.19.132; T49: or alone
    // T131: a 1:1 reply whose weight its Aux model chooses has deliberate among those choices (reply-tier.ts)
    const offers = Boolean(run.directReply || run.offersDeliberation) && !run.trace?.deliberate && !run.tierAux && consults !== null;
    if (!offers) return;
    run.offeredDeliberation = consults;
    run.deliberationOffer = deliberationOfferLines(consults, run.character.name, innerTalkLanguage(run.chatId)).join("\n").trim(); // v0.8.19.135: the reason in its language
    run.contextSections.push(run.deliberationOffer);
}
/**
 * T49: whom a reply of this run may be thought over with (deliberation.ts deliberationVoices): alone only where it may make a voice of
 * its own after it (not in the comparison window: nothing of it is kept).
 */
function offeredVoices(run: ReplyRun): ConsultVoice[] | null {
    const voices = deliberationVoices(run.character.config.cognition);
    return voices && (voices.length || run.makesOwnVoices) ? voices : null;
}
/** Control lines are never streamed: a 1:1 reply's, and a deliberation's markers. */
function hidesControlLines(run: ReplyRun): boolean { return Boolean(run.directReply || run.deliberation || run.offeredDeliberation); }
/** What Speech Intent chose with its decision to speak: deliberate, and v0.9.10 the weight (reply-tier.ts intentTierOf). */
function intentTrace(decision: SpeechIntentDecision): Pick<ReplyTrace, "deliberate" | "tier"> {
    // T131 (0.9.52): what it chose is kept with its perception of the chat it speaks in, as a direct reply's choice is (chooseTier)
    if (decision.tier && decision.targetChatId) noteTier(decision.characterId, decision.targetChatId, perceptionOf(decision.characterId, decision.targetChatId), decision.tier);
    if (decision.tierProblem) console.log(`[ReplyTier] ${CHARACTERS[decision.characterId]?.name ?? decision.characterId}: Speech Intent chose no weight (${decision.tierProblem}); the AI model writes`);
    return { ...(decision.words ? { words: decision.words } : {}), ...(decision.deliberate ? { deliberate: decision.deliberate } : {}), ...(decision.tier ? { tier: decision.tier } : {}) };
}

/**
 * The inner deliberation: the consulted models' first thoughts (in parallel), then rounds of their answers to one another; after each
 * round the speaking model reads it all and writes the reply, or asks for one more round (MAX_ROUNDS at most). Only the reply streams.
 */
async function deliberate(run: ReplyRun): Promise<void> {
    const deliberation = run.deliberation!;
    const base = run.system;
    const models = ownVoiceModels(run); // v0.9.2 (T49)
    run.ownVoices = { voices: await ownVoicesOf(run, models), meetingAt: new Date().toISOString(), wayChars: Number.POSITIVE_INFINITY }; // v0.9.8 (T49)
    const heard = await firstThoughts(run, base); // T49: none heard, it thinks it over alone: no rounds
    const writer = deliberationWriter(run); // T131 (Q55-A)
    for (let deciding = true; deciding;) {
        if (heard && !deliberation.allFailed) { deliberation.rounds += 1; await voicesSpeak(run, base, "answer", deliberation.rounds); }
        await withSpeakingModel(run, writer, () => withSystemAdded(run, judgeText(run, models, writer), () => streamReplyText(run)));
        const again = heard && deliberation.rounds < MAX_ROUNDS && !deliberation.allFailed ? againAsked(run.assistantText) : null;
        if (again) deliberation.focus.push(again.focus);
        deciding = Boolean(again);
    }
    const { reply, decided, newVoices, dropVoices } = splitDecided(run.assistantText);
    run.assistantText = reply;
    deliberation.decided = decided;
    run.newVoices = models.length ? newVoices : []; // v0.9.2 (T49): only when it was offered
    run.dropVoices = run.ownVoices.voices.length ? dropVoices : []; // v0.9.8 (T49): the same
    console.log(`[Deliberation] ${run.character.name}: decided after ${deliberation.rounds} round(s)${deliberation.allFailed ? " (its inner voices could not be reached)" : ""}`);
}
/**
 * The voices' first thoughts, in parallel; all of them failing is said (allFailed). T49: with no voice (deliberationVoices: it makes its
 * own and has none yet) nobody is called and nothing failed: false, it thinks it over alone.
 */
async function firstThoughts(run: ReplyRun, base: string): Promise<boolean> {
    const deliberation = run.deliberation!;
    const heard = deliberation.consults.length > 0;
    console.log(`[Deliberation] ${run.character.name}: ${heard ? `talks it over with ${deliberation.consults.map((voice) => consultTitle(voice, run.character.name)).join(", ")}` : "thinks it over alone (no voice of its own mind yet)"}`);
    if (heard) await voicesSpeak(run, base, "proposal", 0);
    deliberation.allFailed = heard && !deliberation.voices.some((voice) => voice.text);
    return heard;
}
/**
 * v0.9.8 (T49, R15): the section it decides by after its meeting, with each way of thinking of the voices it made (of any length) as
 * long as the section fits beside what is always given in the smallest budget of the models that write it (prompt-fit.ts
 * fittedByLength). Not even a character of each fits: it is not told of them this time (nor afterwards in this reply), said in the log.
 */
function judgeText(run: ReplyRun, models: readonly VoiceModel[], writer: CharacterDefinition["model"]): string {
    const make = (wayChars: number): string => `\n\n${judgeSection(run.character.name, run.deliberation!, models, { ...run.ownVoices, wayChars })}`;
    if (!run.ownVoices.voices.length) return make(Number.POSITIVE_INFINITY);
    const budget = Math.min(run.inputBudget, cognitionInputBudget(writer)) - run.alwaysGivenTokens;
    const fitted = fittedByLength(make, (made) => promptRoom(budget, made) >= 0);
    if (fitted !== null) return fitted;
    console.warn(`[InputBudget] ${run.character.name}: the voices it made do not fit in the input budget beside its inner deliberation; it is not told of them this time`);
    run.ownVoices = NO_OWN_VOICES;
    return make(Number.POSITIVE_INFINITY);
}
/** v0.9.2 (T49): the AI models it may make a voice of its own with: those it can use now (none in the comparison window). */
// T49: and only for a Character that makes its own voices (its card's makeOwnVoices; off by default).
function ownVoiceModels(run: ReplyRun): VoiceModel[] {
    if (!ownVoicesMade(run)) return [];
    return availableCharacterModels(run.character.id).filter((model) => model.registered !== false).map((model) => ({ id: model.id, label: model.label }));
}
/**
 * v0.9.8 (T49): the voices on its card it made itself, each with whether it can use its AI model now (`models`: ownVoiceModels) and how
 * it was used in its recorded inner meetings (none in the comparison window: nothing of it is kept, so it changes no voice there).
 */
// T49: the same (off: the voices it made stay, as the user's are, and it is not asked to keep or drop them).
async function ownVoicesOf(run: ReplyRun, models: readonly VoiceModel[]): Promise<OwnVoice[]> {
    if (!ownVoicesMade(run)) return [];
    const entries = ownVoiceEntries(run.character.config.cognition);
    const usage = await ownVoiceUsage(entries);
    return entries.map((entry, at) => ({ ...entry, label: modelLabel(entry.model), usable: models.some((model) => model.id === entry.model), earlier: usage[at]! }));
}
/** T49: whether this reply may make and drop voices of its own: its card says so, and it is not the comparison window's. */
function ownVoicesMade(run: ReplyRun): boolean { return run.makesOwnVoices && makesOwnVoices(run.character.config.cognition); }
/** One stage of the voices, in parallel: each that has spoken so far (all of them at first); a failure is kept with its error. */
// v0.8.19.132: the voices by their place in the list (one AI model may be two voices with two ways of thinking).
async function voicesSpeak(run: ReplyRun, base: string, stage: "proposal" | "answer", round: number): Promise<void> {
    const deliberation = run.deliberation!;
    const speaking = deliberation.consults.map((_voice, slot) => slot).filter((slot) => stage === "proposal" || deliberation.voices.some((voice) => voice.slot === slot && voice.text));
    const instructions = speaking.map((slot) => voiceInstruction(run.character.name, deliberation, slot, stage));
    const results = await Promise.all(speaking.map((slot, at) => voiceResult(run, base, slot, instructions[at])));
    for (const result of results) {
        if (result.error) console.warn(`[Deliberation] ${run.character.name}: ${result.modelId} did not answer: ${result.error}`);
        deliberation.voices.push({ round, stage, slot: result.slot, modelId: result.modelId, pattern: deliberation.consults[result.slot].pattern, label: modelLabel(result.modelId), text: result.text, ...(result.error ? { error: result.error.slice(0, 500) } : {}), ...ownWayOf(deliberation.consults[result.slot]) }); // v0.9.8 (T49): way
    }
}
/** v0.8.19.132: one voice's call and what came of it: its text, or its error. */
function voiceResult(run: ReplyRun, base: string, slot: number, instruction: string): Promise<{ slot: number; modelId: string; text: string | null; error?: string }> {
    const modelId = run.deliberation!.consults[slot].model;
    return oneVoice(run, base, modelId, instruction).then((text) => ({ slot, modelId, text }),
        (error: unknown) => ({ slot, modelId, text: null, error: error instanceof Error ? error.message : String(error) }));
}
/** One consulted model's call: the reply's input fitted to its own input budget, with the voice's instruction. */
async function oneVoice(run: ReplyRun, base: string, modelId: string, instruction: string): Promise<string> {
    const model = new ConfiguredFallbackModel(modelId);
    const input = await voiceInput(run, base, model, `\n\n${instruction}`);
    if (input.over) throw new Error("its way of thinking does not fit in its AI model's input budget beside what is always given"); // v0.9.8 (T49, R15): not sent over it
    const system = input.system;
    const images = run.images.slice(input.leftOut); // v0.8.22.99 (T31): less the pictures its own input left out
    const text = await model.streamText({
        getApiKey: (provider, configuredEnvName) => getCharacterApiKey(run.character, provider, configuredEnvName),
        system, messages: run.messages, ...(images.length ? { images } : {}),
        allowWebSearch: false, signal: run.signal, logLabel: `${run.character.name} (inner voice)`,
        languageContext: llmLanguageContextForChat(run.chatId),
        telemetry: { characterId: run.character.id, purpose: "deliberation_voice", requestId: createLlmTelemetryRequestId() },
        promptSourcesFor: async () => () => replySources(input.view, `\n\n${instruction}`), // A69-02: the parts of the input made for this voice
        conversationKey: run.chatId, onText() {}, onRetry() {},
    });
    if (!text.trim()) throw new Error("it answered nothing");
    return text.trim();
}
/** v0.8.20.9: a consulted model that does not get the same RAG documents whole gets the input made for it (its documents judged again). */
// v0.9.8 (T49, R15): with the voice's instruction after it (`instruction`), counted among what is always given (replySystemFor, voiceSystem)
async function voiceInput(run: ReplyRun, base: string, model: ConfiguredFallbackModel, instruction: string): Promise<ModelInput> {
    const voice = Object.create(run) as ReplyRun; // a view of its own: the voices speak at the same time
    voice.systemAdded = instruction;
    return (await replySystemFor(voice, model.route, model.route[0]!)) ?? await voiceSystem(voice, base, model);
}
/** The reply's input for a model with a smaller input budget: fitted again to it (the reply's own input when it fits). */
// v0.9.8 (T49, R15): and with the voice's instruction (run.systemAdded): fitted again when the two do not fit together
async function voiceSystem(run: ReplyRun, base: string, model: ConfiguredFallbackModel): Promise<ModelInput> {
    const budget = Math.min(cognitionInputBudget(model), run.inputBudget);
    if (budget === run.inputBudget && promptRoom(budget, base, run.systemAdded, run.messages[0]!.content) >= 0) return { system: `${base}${run.systemAdded}`, leftOut: 0, budget, over: false, view: run };
    const view = await refittedView(run, (own) => { own.inputBudget = budget; });
    return { system: `${view.system}${run.systemAdded}`, leftOut: run.images.length - view.images.length, budget, over: view.inputOver, view };
}
/** After the reply is kept: the inner talk in its own chat file, and what it weighed and decided in its memory (acted record). */
// v0.8.19.122: or the reasoning its AI model gave back (the Character shows its inner talk), kept the same way.
async function rememberDeliberation(run: ReplyRun, stored: { id: string; timestamp: string }): Promise<void> {
    if (!hasInnerTalk(run)) return;
    try {
        await recordDeliberation(run.chatId, stored, run.generationId, run.deliberation, run.reasoning);
        await rememberDeliberatedDeed(run, stored);
        await recordTranslatedReasoning(run, stored); // v0.8.19.135
    } catch (error) { console.error(`[Deliberation] ${run.character.name}: the inner talk was not remembered: ${error instanceof Error ? error.message : String(error)}`); }
}
/**
 * v0.8.19.135 (the inner talk in the chat's language): the reasoning its AI model gave back, translated by its Aux model
 * and kept again (the fold shows the newest line of a reply; the line before keeps it as it came). Not kept again when unchanged.
 */
async function recordTranslatedReasoning(run: ReplyRun, stored: { id: string; timestamp: string }): Promise<void> {
    const reasoning = reasoningField(run.reasoning).reasoning;
    if (!reasoning) return;
    const translated = await reasoningInChatLanguage(run.character.id, run.chatId, reasoning);
    if (translated !== reasoning) await recordDeliberation(run.chatId, stored, run.generationId, run.deliberation, translated);
}
/** v0.8.19.135: the comparison window's inner talk, its reasoning in the chat's language. */
async function trialDeliberationInLanguage(run: ReplyRun): Promise<{ deliberation?: unknown }> {
    const reasoning = reasoningField(run.reasoning).reasoning;
    if (reasoning) run.reasoning = await reasoningInChatLanguage(run.character.id, run.chatId, reasoning);
    return trialDeliberation(run);
}
/** v0.8.19.122: what it weighed and decided, in its memory (a deliberation only, not a model's reasoning). */
async function rememberDeliberatedDeed(run: ReplyRun, stored: { id: string; timestamp: string }): Promise<void> {
    if (run.deliberation) await recordActed({ chatId: run.chatId, reply: stored, deeds: [deliberatedDeed(run.deliberation, run.character.name), ...ownVoiceDeeds(run)] }); // v0.8.19.132: who
}
type MadeVoice = { entry: ConsultEntry | null; title: string; way: string; error: string | null };
type DroppedVoice = { voice: OwnVoice | null; error: string | null };
/**
 * v0.9.2 (T49, R01: the Character makes the voices of its inner meeting itself): each voice it wrote after its reply is added to
 * its own card, from its next inner meeting on; what became of each is remembered with the reply.
 * v0.9.8 (T49): and each voice it made that it chose to take away is taken off its card (config.ts changeOwnConsultVoices: the card
 * written once for both); remembered the same way, with its way of thinking whole (R27: the records of its meetings stay).
 */
function ownVoiceDeeds(run: ReplyRun): SpeechIntentDeed[] {
    const models = run.newVoices.length ? ownVoiceModels(run) : [];
    const made = run.newVoices.map((line) => newVoiceEntry(line, models));
    const dropped = droppedVoices(run);
    const errors = changedOwnVoices(run, made, dropped);
    const deeds = [...made.map((voice, at) => madeVoiceDeed(run, voice, errors.made[at] ?? null)),
        ...dropped.map((drop, at) => droppedVoiceDeed(run, drop, errors.dropped[at] ?? null))];
    if (deeds.some((deed) => !(deed as { error: string | null }).error)) reloadCharacters(); // its next replies read its card as it is now
    return deeds;
}
/** v0.9.8 (T49): each DROP_VOICE_MARKER line as the voice it takes away; a number given twice is taken once. */
function droppedVoices(run: ReplyRun): DroppedVoice[] {
    const taken = new Set<OwnVoice>();
    return run.dropVoices.map((line) => {
        const drop = droppedVoice(line, run.ownVoices.voices);
        if (!drop.voice || !taken.has(drop.voice)) { if (drop.voice) taken.add(drop.voice); return drop; }
        return { voice: null, error: "that voice was taken away once already" };
    });
}
function madeVoiceDeed(run: ReplyRun, voice: MadeVoice, error: string | null): SpeechIntentDeed {
    if (error) console.warn(`[Deliberation] ${run.character.name}: a voice of its own was not made: ${error}`);
    else console.log(`[Deliberation] ${run.character.name}: made a voice of its own (${voice.title})`);
    return { kind: "made-voice", model: voice.title, way: voice.way, error };
}
function droppedVoiceDeed(run: ReplyRun, drop: DroppedVoice, error: string | null): SpeechIntentDeed {
    if (error) console.warn(`[Deliberation] ${run.character.name}: a voice of its own was not taken away: ${error}`);
    else console.log(`[Deliberation] ${run.character.name}: took a voice of its own away (${drop.voice!.label})`);
    return { kind: "dropped-voice", model: drop.voice?.label ?? "", way: drop.voice?.way ?? "", error };
}
/**
 * v0.9.2 (T49): per voice, null when it is added to its card, else why not (it could not be made, the same voice is there, or the
 * card could not be written). T209 (A92-05, R16): the voices that could be made are added in one write.
 * v0.9.8 (T49): the same for the voices it takes away (no longer on its card), in the same write.
 */
function changedOwnVoices(run: ReplyRun, made: readonly MadeVoice[], dropped: readonly DroppedVoice[]): { made: Array<string | null>; dropped: Array<string | null> } {
    const adding = made.filter((voice) => !voice.error), taking = dropped.filter((drop) => !drop.error);
    let changed: { added: boolean[]; dropped: boolean[] };
    try { changed = changeOwnConsultVoices(run.character.id, adding.map((voice) => voice.entry!), taking.map((drop) => drop.voice!)); }
    catch (error) {
        const why = error instanceof OwnVoicesSwitchedOff ? error.message : `its card could not be written: ${error instanceof Error ? error.message : String(error)}`;
        return { made: made.map((voice) => voice.error ?? why), dropped: dropped.map((drop) => drop.error ?? why) };
    }
    return { made: outcomes(made, changed.added, "the same voice is already among its voices"), dropped: outcomes(dropped, changed.dropped, "that voice is no longer among its voices") };
}
/** v0.9.8 (T49): per item, its own error, else null when the card took the change (in the order of those without an error), else `why`. */
function outcomes(items: ReadonlyArray<{ error: string | null }>, done: readonly boolean[], why: string): Array<string | null> {
    let at = 0;
    return items.map((item) => item.error ?? (done[at++] ? null : why));
}
/** v0.8.19.122: a deliberation, or the model's reasoning kept: the reply carries `deliberated` (it has an inner talk to show). */
function hasInnerTalk(run: ReplyRun): boolean { return Boolean(run.deliberation) || reasoningField(run.reasoning).reasoning !== undefined; }
/** v0.8.19.122: the reasoning of the reply's call is kept only when the Character shows its inner talk (cognition.showInnerTalk). */
function reasoningListener(run: ReplyRun): { onReasoning?: (text: string) => void } {
    if (run.character.config.cognition?.showInnerTalk !== true) return {};
    return { onReasoning: (text: string) => { run.reasoning = text; } };
}
function deliberatedCommit(run: ReplyRun): { deliberated?: true } { return hasInnerTalk(run) ? { deliberated: true } : {}; }
/** The comparison window: the inner talk with the reply (shown by the page when Heaven's Door's setting says so). */
function trialDeliberation(run: ReplyRun): { deliberation?: unknown } {
    if (!hasInnerTalk(run)) return {};
    return { deliberation: { ...talkOf(run.deliberation), ...reasoningField(run.reasoning) } }; // v0.8.19.122: and the model's reasoning
}

async function beginReply(run: ReplyRun): Promise<void> {
    const { character, chatId, trace } = run;
    const history = run.readAhead ?? await givenChatHistory(run.io, chatId); // T132 (R16): read once
    run.given = history;
    run.profile = resolveCognitionProfile(character.config);
    run.history = sinceSleep(character.id, run.profile, history); // v0.8.22.81 (T32): after the Character's boundary after sleep
    run.triggerMessageId = history.at(-1)?.id;
    await logChatProcessEvent(chatId, {
        type: "generation.started",
        occurredAt: run.processingStartedAt,
        turnId: trace?.turnId,
        selectorRunId: trace?.selectorRunId,
        generationId: run.generationId,
        triggerMessageId: run.triggerMessageId,
        speakerId: character.id,
        speakerName: character.name,
    });
    run.recentHistory = recentConversationMessages(run.history, run.profile.liveMessages);
    run.cognition = characterCognitionCapabilities(character.config);
    addDurableSections(run);
    await addScheduleSection(run);
}

function addDurableSections(run: ReplyRun): void {
    const contextSections = run.contextSections;
    if (run.identityAmbiguity) contextSections.push(run.identityAmbiguity.context);
    // T47: the contextual Acquired Identity is given after the Character said what is in front of it (useRecalled: frontPerception)
    if (run.speechIntentContext) { run.intentAt = contextSections.length; contextSections.push(run.speechIntentContext.within(() => true).text); }
    if (run.directReply) contextSections.push(run.directReply.context);
    run.tierAux = tierAuxModel(run); // T131
    addDeliberationOffer(run); // v0.8.19.115
}

async function addScheduleSection(run: ReplyRun): Promise<void> {
    try {
        const schedule = run.io.schedule ? (await run.io.schedule(run.chatId))?.document ?? null : null;
        if (schedule) run.contextSections.push(scheduleContext(schedule)
            // T349: where the reply's own choices hold the calendar's rules (direct-reply.ts; asleep they do not), these are not said again here
            + (run.directReply?.context.includes(SCHEDULE_DIRECT_REPLY_RULES) ? "\nIn what you say, do not print internal operations JSON."
                : "\nThese are canonical shared calendar records received from Akane Chat, not due notifications. Schedule reminders arrive only as separate system events. A submitted change request is not saved until a later canonical schedule update confirms it; do not print internal operations JSON.")
            // v0.8.15.24: in a chat with Speech Intent, the Character's own decision before it speaks is where a change
            // is requested; the speaking model never saw that and told people it could not change the schedule. What it
            // asked for this time and what became of it is in that decision (speech-intent-account.ts). Only the fact is
            // given, no admonition (extra prompt text takes room from the rest).
            + (run.directReply ? "" : "\nIn this chat, your own decision before you speak is where you ask Akane Chat for a change to this schedule."));
        if (schedule) run.scheduleSource = scheduleSourceOf(run.contextSections.at(-1) ?? "", schedule); // T290
    } catch (error) {
        console.error("[Schedule] " + String(error));
        run.contextSections.push("The shared schedule is unavailable. Do not claim to have read or edited it.");
    }
}

/** T290: the schedule as a part of the prompt, each entry at its time (its next day for a repeating one): time until it, as the 2030s draws it. */
function scheduleSourceOf(section: string, schedule: ScheduleView): PromptSource {
    // scheduledAt as the schedule's reader checked it (chat-schedule.ts validateEntry: the instant of its date, time and zone)
    const at = (entry: ScheduleView["entries"][number]): number | null => entry.nextDate ? wallTimeInstant(entry.nextDate, entry.time, entry.timeZone) : Date.parse(entry.scheduledAt);
    return { kind: "Schedule", text: section, items: schedule.entries.map((entry) => ({ weight: 1, at: at(entry) })) };
}

function prepareCardInstructions(run: ReplyRun): void {
    const { character, chat, history, sections } = run;
    // v0.8.10.14: the card's own instructions (each behind its Heaven's Door switch, off by default) are used only here,
    // for the utterance: system_prompt is added to Yaori's system prompt, post_history_instructions follow the live
    // conversation in the final control message, nearest to generation.
    const cardInstructions = character.cardInstructions?.(chat) ?? { systemPrompt: null, postHistoryInstructions: null };
    run.cardInstructions = cardInstructions;
    const cardFlags = [cardInstructions.systemPrompt ? "systemPrompt=on" : "", cardInstructions.postHistoryInstructions ? "postHistory=on" : ""].filter(Boolean);
    if (cardFlags.length) console.log(`[CardInstructions] ${character.name}: ${cardFlags.join(" ")}`);
    run.messages = [{
        role: "user",
        content: `[Not a participant utterance]\nGenerate only ${character.name}'s next utterance.` +
            (cardInstructions.postHistoryInstructions
                ? `\n\n# Card author's instructions for this reply (post-history)\n${cardInstructions.postHistoryInstructions}` : ""),
    }];
    // Keep durable record context before current-person framing. Completed asynchronous
    // cognition snapshots are inserted immediately before generation below.
    sections.attachment = run.turnAttachmentContext;
    sections.personFrame = personFrameOf(run);
}
/** The current person frame: the latest other speaker of this chat (none yet: no frame). */
function personFrameOf(run: ReplyRun): string | null {
    return currentUserPersonFrameContext(currentInputParticipant(run.history, run.character.id, run.chat)) || null;
}

/**
 * T346, T348: this reply's documents, and the parts of the User Guide among them that match the conversation (rag-guide.ts; no AI call). It may
 * ask to read more before it writes when its answer is read for control lines and it has no choice to think the reply over (whose calls
 * are read for that choice), and it is awake.
 */
function chooseGuide(run: ReplyRun): void {
    const documents = readRagDocuments();
    run.guide = guideForReply(documents, run.history);
    run.ragStored = documentsBesideGuide(documents, run.guide);
    run.mayRead = run.fewestCalls && run.directReply?.awake === true && offeredVoices(run) === null;
}
/** The guide as this input gives it, with what the reply may ask to read (rag-guide.ts). */
function giveGuide(run: ReplyRun): void {
    run.sections.guide = guideSection(run.guide, run.guideLimit, run.mayRead, run.openable?.lines);
}
/** T348: the earlier pictures and files it may ask for, known once the attachments of the turn are. */
async function listOpenable(run: ReplyRun): Promise<void> {
    if (!run.mayRead) return;
    run.openable = await run.directReply!.openable(run.given, run.givenRefIds);
    giveGuide(run);
}
/**
 * T348: it asked to read before it writes: the reply's input is made again with the sections and the files it asked for, and without the offer to
 * ask (streamReplyText writes the reply from it, whichever step it is written in: systemAdded).
 */
async function readBeforeWriting(run: ReplyRun, asked: ReadAsked): Promise<void> {
    run.mayRead = false;
    run.guide = withSectionsAsked(run.guide, asked);
    const opened = asked.files.length ? await run.openable?.open(asked.files) : undefined;
    console.log(`[Guide] ${run.character.name}: reads before it answers: ${[...asked.sections.map((section) => `S${section + 1}`), ...(opened?.names ?? [])].join(", ") || "nothing there is"}`);
    if (opened) {
        run.images = [...run.images, ...opened.images];
        run.sections.attachment = [run.sections.attachment, opened.section].filter(Boolean).join("\n\n") || null;
    }
    run.ragShared.systems.clear(); // the inputs made for the other models of the route: made again from the same
    const route = replyRoute(run.character.model);
    fitRagToModel(run, route, route[0]);
    await fitReplyInput(run);
    run.inputRead = { system: run.system, images: run.images };
    run.system += run.systemAdded;
}

function prepareRag(run: ReplyRun): void {
    const { character, chat, history } = run;
    // v0.8.15.0: RAG. The "always" documents come first in the system prompt, the same text every time, so that the
    // providers' prompt caching reuses them; the "search" passages join the other memory layers (searchRagForReply).
    // v0.8.19.216: a Character of any type that has documents (Heaven's Door gives them to every type).
    run.characterParts = character.systemPromptParts(chat, run.cardInstructions.systemPrompt, history); // T290: its parts kept for replySources
    run.characterSystem = systemPromptText(run.characterParts);
    const route = replyRoute(character.model);
    fitRagToModel(run, route, route[0]);
}
/** The models a model's call may go to, in order (its fallbacks after it; v0.8.23.21.3, R15: then the model chosen to make a refused answer once more). */
function replyRoute(model: CharacterDefinition["model"]): readonly ModelConfig[] {
    if (model instanceof ConfiguredFallbackModel) return model.sizedRoute;
    const config = getModelConfig(model.id);
    return config ? [config] : [];
}
/**
 * v0.8.20.9 (a document set to be read whole that does not fit the AI model is searched instead, by itself; when
 * a fallback takes over, it is judged again): the start of the reply's input as `config` gets it. The documents that fit
 * that model go in whole, the others are searched for it; the input budget is that of the models of the route that get the
 * same documents whole (the input is made for them; another model of the route gets its own, replySystemFor).
 */
function fitRagToModel(run: ReplyRun, route: readonly ModelConfig[], config: ModelConfig | undefined): void {
    const { character } = run;
    run.ragRoute = replyClass(run, route, config);
    run.ragDocuments = ragDocumentsOfModel(run.ragStored, config);
    const ragAlways = run.ragDocuments.length ? ragAlwaysBlock(run.ragDocuments, Number.POSITIVE_INFINITY) : null;
    run.ragAlways = ragAlways;
    const searched = run.ragStored.filter((document, at) => document.mode === "always" && run.ragDocuments[at]!.mode === "search").map((document) => document.name);
    if (searched.length) console.log(`[RAG] ${character.name}: too large to give ${config?.id ?? character.model.id} whole, searched instead: ${searched.join(", ")}`);
    // v0.8.19.105 (S68-06): the explanation of images, the same every turn, follows the base system prompt.
    // v0.8.19.109: and what it can do with links (Deliberate Open), the same every turn.
    run.baseSystem = [ragAlways?.text, run.characterSystem, imageRulesFor(run), linkRulesFor(run)].filter(Boolean).join("\n\n");
    const diagramRules = diagramRulesFor(run); // T322: that the chat window draws diagrams, while it does
    if (diagramRules) run.baseSystem += `\n\n${diagramRules}`;
    const issueRules = issueRulesFor(run); // 0.9.7 (T212): the same text while it holds, after the rest of the base system prompt
    if (issueRules) run.baseSystem += `\n\n${issueRules}`;
    run.inputBudget = cognitionInputBudget(run.ragRoute.length ? { id: character.model.id, maxTokens: character.model.maxTokens, route: run.ragRoute } : character.model);
    // T346: as this model can hold it, and at most half of what the input leaves (the other half: the conversation and the memories)
    const left = promptRoom(run.inputBudget, run.baseSystem, run.sections.durable.join("\n\n"), run.messages[0]!.content);
    run.guideLimit = Math.min(ragWholeLimitTokens(config) - (ragAlways?.tokens ?? 0), Math.floor(left / 2));
    giveGuide(run);
    if (ragAlways?.text) console.log(`[RAG] ${character.name}: every time=${ragAlways.included.length} tokens~${ragAlways.tokens}`);
}
/**
 * v0.8.22.94 (T80: a fallback of a small context made the reply's input for every model of the route, and a model of 1M tokens
 * spoke from the latest message only): the models of the route whose reply input is made as `config`'s: the same documents
 * whole (ragRouteClass) and the same input budget. Another model gets its own input when it answers (replySystemFor).
 */
function replyClass(run: ReplyRun, route: readonly ModelConfig[], config: ModelConfig | undefined): ModelConfig[] {
    const documents = ragRouteClass(route, run.ragStored, config);
    if (!config) return documents;
    const own = replyBudgetOf(run, config);
    return documents.filter((entry) => replyBudgetOf(run, entry) === own);
}
/** The input budget of this reply at one model of a route. */
function replyBudgetOf(run: ReplyRun, entry: ModelConfig): number {
    return cognitionInputBudget({ id: entry.id, maxTokens: run.character.model.maxTokens, route: [entry] });
}
/** T346: whether the reply's input was made before the AI service of `entry` said how much it takes in one request (it is then made again for it). */
function madeTooLarge(run: ReplyRun, entry: ModelConfig | undefined): boolean {
    return entry !== undefined && requestLimit(entry.id) !== null && replyBudgetOf(run, entry) < run.inputBudget;
}
/** v0.8.20.9: the Embedding models' rankings of the passages, asked once for a reply (the same for every model's input). */
function ragRankingsOnce(run: ReplyRun, query: string): Promise<RagRanking[]> {
    run.ragShared.rankings ??= ragVectorIndex.rankings(ragDocumentsSearchedBySome(run.ragStored, replyRoute(run.character.model)), query, run.character.id);
    return run.ragShared.rankings;
}
/**
 * v0.8.20.9: the system prompt of this reply for another model of `route` (undefined: the one already made is for it too).
 * Its documents are judged for that model (whole, or searched), the passages are searched, and the input is fitted to its
 * budget; made once for the models that get the same documents whole.
 */
async function replySystemFor(run: ReplyRun, route: readonly ModelConfig[], config: { id: string; contextWindowTokens?: number }): Promise<ModelInput | undefined> {
    const own = route.find((entry) => entry.id === config.id);
    if (run.ragRoute.some((entry) => entry.id === config.id) && !madeTooLarge(run, own)) return undefined;
    const key = [own && replyBudgetOf(run, own), ...replyClass(run, route, own).map((entry) => entry.id)].join("\n");
    let made = run.ragShared.systems.get(key);
    if (!made) { made = replySystemMadeFor(run, route, config, ""); run.ragShared.systems.set(key, made); }
    const input = await made;
    // v0.9.8 (T49, R15): the section of the step beside it when it fits in that model's budget, else the input made again with the
    // section counted among what is always given (for this call only: the section is the step's)
    if (!run.systemAdded || promptRoom(input.budget, input.system, run.systemAdded, run.messages[0]!.content) >= 0) return { ...input, system: `${input.system}${run.systemAdded}` };
    const again = await replySystemMadeFor(run, route, config, run.systemAdded);
    return { ...again, system: `${again.system}${run.systemAdded}` };
}
/** v0.8.22.99 (T31): the input made for one model: its system prompt, and how many of the reply's first pictures it left out. */
// v0.9.8 (T49, R15): and the input budget it was fitted to, and whether what it always gives is over it (fitReplyInput inputOver)
// A69-02: and the view it was made in (its sections as given to that model: replySources tells its parts from them)
type ModelInput = { system: string; leftOut: number; budget: number; over: boolean; view: ReplyRun };
// v0.9.8 (T49, R15): `added`, the section of a step counted among what is always given ("": none)
async function replySystemMadeFor(run: ReplyRun, route: readonly ModelConfig[], config: { id: string; contextWindowTokens?: number }, added: string): Promise<ModelInput> {
    const view = await refittedView(run, async (own) => {
        own.systemAdded = added;
        own.sections.ragSearch = null;
        own.ragSearchContent = null;
        fitRagToModel(own, route, route.find((entry) => entry.id === config.id));
        await searchRagForReply(own);
    });
    return { system: view.system, leftOut: run.images.length - view.images.length, budget: view.inputBudget, over: view.inputOver, view };
}
/** The reply's calls of the Character's own model: each model of its route gets the input made for it (v0.8.22.99: and its pictures). */
// T131: of `model`'s route (the Aux model's, the deliberation model's), the Character's AI model's when none is named.
// A69-02: and the parts of that input by where they come from (AI Model Activity's 2030s), told from the sections of the input that
// model gets (the reply's own, or the one made for it: its attachments, documents and layers as fitted to it), not the reply's own
// R16: the input made for one model once for this call (its system prompt, its pictures and its parts are of the same input; made again
// only after it could not be made)
function replySystemOfRoute(run: ReplyRun, model: CharacterDefinition["model"] = run.character.model): Pick<Parameters<CharacterDefinition["model"]["streamText"]>[0], "systemFor" | "imagesLeftOutFor" | "promptSourcesFor"> {
    const route = replyRoute(model), made = new Map<string, Promise<ModelInput | undefined>>();
    const inputOf = (config: { id: string; contextWindowTokens?: number }): Promise<ModelInput | undefined> => {
        let input = made.get(config.id);
        if (!input) {
            input = replySystemFor(run, route, config);
            made.set(config.id, input);
            input.catch(() => made.delete(config.id));
        }
        return input;
    };
    return {
        systemFor: async (config) => (await inputOf(config))?.system,
        imagesLeftOutFor: async (config) => (await inputOf(config))?.leftOut,
        promptSourcesFor: async (config) => { const view = (await inputOf(config))?.view ?? run, added = run.systemAdded; return () => replySources(view, added); },
    };
}

/**
 * v0.8.19.216 (from prepareRag): the passages of the documents searched for that match the latest conversation. They are ranked
 * by their characters and by each of the Character's Embedding models that has the passages' vectors (rag-vectors.ts), and the
 * rankings are put together by rank (rag.ts ragSearchBlock).
 */
async function searchRagForReply(run: ReplyRun): Promise<void> {
    const { character, history, sections, ragDocuments } = run;
    if (!ragDocuments.some((document) => document.mode === "search")) return;
    const query = history.slice(-4).map((message) => message.content).join("\n");
    const rankings = await ragRankingsOnce(run, query);
    const found = ragSearchBlock(ragDocuments, query, Math.min(8000, Math.floor(run.inputBudget * 0.12)), undefined, rankings.map((ranking) => ranking.keys));
    if (found.text) { run.ragSearchContent = found.text; sections.ragSearch = found.text; }
    console.log(`[RAG] ${character.name}: search passages=${found.passages} tokens~${found.tokens} by=${["characters", ...rankings.map((ranking) => ranking.source)].join(", ")}`);
}

/**
 * v0.8.19.238: the entries of the chat's lorebook (Akane Chat's) and of the Character's (its RAG documents of mode "keyword") whose
 * words are in the newest messages, or that are given every time (lorebook.ts). They take at most their share of the input budget
 * (T281: the lowest order taken out first, lorebook.ts); what is left is fitted with the other layers (fitReplyLayers).
 */
async function lorebookForReply(run: ReplyRun): Promise<void> {
    const { character, chat, history } = run;
    const chatSource = { label: CHAT_LOREBOOK_LABEL, entries: await chatLorebookEntries(run) };
    const layer = lorebookLayerOf(character, chat, history, [chatSource, ...ragLorebookSources(run.ragDocuments)]);
    const fitted = fitRecordText(layer.text, lorebookLimitTokens(run.inputBudget));
    run.sections.lorebook = fitted.text;
    run.chatLorebook = lorebookLayerOf(character, chat, history, [chatSource]).text; // T330: for its private calls (R16: not asked for again)
    if (layer.entries) console.log(`[Lorebook] ${character.name}: entries=${layer.entries - fitted.dropped}/${layer.entries} tokens~${fitted.tokens}`);
}
const CHAT_LOREBOOK_LABEL = "this chat";
/**
 * T330 (R13): the one rule of which lorebook entries a conversation gets: those whose words are in its newest messages (after the
 * Character's boundary after sleep, as the reply reads it), or that are given every time. The reply, the decision whether to speak
 * and the private calls of a reply (what to recall, which link to open, its unsent draft read again) all choose with it.
 */
function lorebookLayerOf(character: CharacterDefinition, chat: ChatDefinition, history: ChatHistory, sources: readonly LorebookSource[]): ReturnType<typeof lorebookLayer> {
    const scanned = history.slice(-LOREBOOK_SCAN_MESSAGES).map((message) => message.content).join("\n");
    return lorebookLayer(sources, scanned, (text) => expandChatMacros(text, chat, character.id, character.name));
}
/** T330 (R16): the lorebooks the wakes going on have asked Akane Chat for (chat-lorebook-client.ts). */
const wakeLorebooks = new WakeLorebooks();
/** T330: how a chat's lorebook is asked for (Akane Chat's; set when the runtime is attached), for the comparison of AI models too. */
let chatLorebookReader: ((chatId: ChatId) => Promise<readonly LorebookEntry[]>) | undefined;
/**
 * The chat's lorebook; without it (no transport, or Akane Chat did not answer) the reply goes on with none. T330 (R16): the
 * reply takes what the decision whether to speak got in this wake (or asks itself); a comparison, which is no wake, asks itself.
 */
async function chatLorebookEntries(run: ReplyRun): Promise<readonly LorebookEntry[]> {
    if (!run.io.lorebook) return [];
    if (run.comparing) return await readOrNone(run.character.name, run.chatId, run.io.lorebook);
    try { return await wakeLorebooks.once(run.character, run.chatId, run.io.lorebook); }
    finally { wakeLorebooks.taken(run.character.id, run.chatId); }
}
/**
 * T330: the chat's lorebook for the decision whether to speak there: the entries the reply would get for this conversation
 * (lorebookLayerOf), within `maxTokens` by whole entries. Null: none. Asked for once in the wake (the reply takes it).
 */
async function chatLorebookForDecision(read: (chatId: ChatId) => Promise<readonly LorebookEntry[]>, characterId: CharacterId, chat: ChatDefinition, history: ChatHistory, maxTokens: number): Promise<string | null> {
    const character = CHARACTERS[characterId];
    if (!character) return null;
    const entries = await wakeLorebooks.once(character, chat.id, read);
    const scannedHistory = sinceSleep(characterId, resolveCognitionProfile(character.config), history);
    return fitRecordText(lorebookLayerOf(character, chat, scannedHistory, [{ label: CHAT_LOREBOOK_LABEL, entries }]).text, maxTokens).text;
}
/**
 * T330: a private call of the reply (what to recall deliberately, which link to open) is given the chat's lorebook too, as the
 * reply chose it, within the lorebooks' share of what that call's models read. The call is unchanged when the chat has none.
 */
function withChatLorebook<Input extends { system: string }>(run: ReplyRun, purpose: "deliberate_recall" | "deliberate_open", call: (input: Input) => Promise<string>): (input: Input) => Promise<string> {
    return (input) => {
        const text = run.chatLorebook ? fitRecordText(run.chatLorebook, lorebookLimitTokens(Math.min(run.inputBudget, privateCallBudget(run, purpose)))).text : null;
        return call(text ? { ...input, system: `${input.system}\n\n${text}` } : input);
    };
}
/** T330: the input budget of the Aux model route a private call of the reply goes to. */
function privateCallBudget(run: ReplyRun, purpose: "deliberate_recall" | "deliberate_open"): number {
    const route = characterInternalModelRouteForPurpose(run.character.model.id, purpose);
    return cognitionInputBudget(new ConfiguredFallbackModel(route[0]!.id, undefined, route.map((entry) => entry.id)));
}

/**
 * v0.8.19.105 (S68-06): what the Character is told it can do with images, in an Akane Chat chat (a venue's chat has none): the
 * same text every turn, so it follows the base system prompt, where the providers' prompt caching reuses it. Before, it was in
 * the turn's attachment section after the memory layers and was read again every utterance. The images of the chat, which
 * change, stay with the turn (imagesInChatPromptLine).
 */
function imageRulesFor(run: ReplyRun): string | null {
    run.makesImages = Boolean(run.io.uploadAttachment) && !isVenueChatId(run.chatId);
    if (!run.makesImages) return null;
    return imageEditingPromptLines(...imagePromptInputOf(run.imageKeeping.chain(run.character.id), run)).join("\n"); // v0.8.18.12: the first it can use (v0.8.19.108: of the window's AI model in a trial)
}
/**
 * The image model the Character is told of (the first of its chain), and v0.8.22.64 the ones it may choose among (two or more:
 * its AI model's image model and image fallbacks it can call, with what the USER wrote of each; image-edit.ts imageChoiceLines).
 * With a list, how each reads a description is said with its mark in the list, not as the first one's.
 */
function imagePromptInputOf(chain: readonly ImageModelEntry[], run: ReplyRun): Parameters<typeof imageEditingPromptLines> {
    const entry = chain[0];
    if (!entry) return [null, []];
    const choices = chain.length > 1 ? chain.map((item) => ({ id: item.id, label: item.label, size: item.size ?? DEFAULT_IMAGE_SIZE, ...promptStyleField(item.promptStyle), ...(item.comment ? { comment: item.comment } : {}) })) : [];
    const style = choices.length ? {} : promptStyleField(entry.promptStyle); // v0.8.19.116
    return [{ label: entry.label, size: entry.size ?? DEFAULT_IMAGE_SIZE, seconds: entry.timeoutSeconds ?? defaultImageTimeoutSeconds(entry.provider), ...style, face: faceUseSentence(entry, characterFaceSize(run.character.id)) /* v0.8.20.2 */ }, choices];
}
/** v0.8.20.2: before the base prompt, how the Character's image model takes its face (a local server is asked; face-use.ts). */
async function learnImageFaceUse(run: ReplyRun): Promise<void> {
    if (Boolean(run.io.uploadAttachment) && !isVenueChatId(run.chatId)) await learnFaceUse(run.imageKeeping.chain(run.character.id)[0]);
}

/** v0.8.19.109 Deliberate Open: in an Akane Chat chat (not a venue's), when the Character's Web access is on (its setting webSearch). */
function opensLinks(run: ReplyRun): boolean {
    return run.cognition.webSearch && !isVenueChatId(run.chatId);
}

/**
 * 0.9.7 (T212): the reports of Yaori's errors, offered where it was told of them (notice-files.ts) when it speaks with an AI
 * service's model (issue-report.ts offersIssueReports); the same text while that holds, after the image rules.
 */
/**
 * 0.9.7 (T212): the providers of every model that may write the reply: the AI model's route, the Aux model's, the deliberation
 * writer's (reply-tier.ts replyWriters; 0.9.12.8, T224: with the Aux model that writes everyday talk after Speech Intent).
 */
function replyWriterProviders(run: ReplyRun): Array<string | undefined> {
    const writers = replyWriters<CharacterDefinition["model"]>({ main: run.character.model, tierAux: run.tierAux, intentTier: run.trace?.tier, chatAux: () => auxModelOf(run), deliberationWriter: deliberationWriter(run) });
    return writers.flatMap((model) => {
        const route = replyRoute(model);
        return route.length ? route.map((config) => config.provider) : [undefined];
    });
}
function issueRulesFor(run: ReplyRun): string | null {
    const reportsErrors = offersIssueReports({
        placesFiles: Boolean(run.io.uploadAttachment), comparing: run.comparing, venueChat: isVenueChatId(run.chatId),
        noticeFileNames: noticeFilesOf(run.chatId).map((item) => item.ref.name), providers: replyWriterProviders(run),
    });
    // T53: a Character that may write on a service not for Japan (a Synthetic) may write on Yaori's GitHub, in the same block
    run.writesGithub = offersGithubPosts({ placesFiles: Boolean(run.io.uploadAttachment), comparing: run.comparing, venueChat: isVenueChatId(run.chatId), characterType: run.character.config.sex });
    run.writesIssues = reportsErrors || run.writesGithub;
    const lines = [...(reportsErrors ? issueReportPromptLines() : []), ...(run.writesGithub ? githubPostPromptLines() : [])];
    return lines.length ? lines.join("\n") : null;
}
function linkRulesFor(run: ReplyRun): string | null {
    return opensLinks(run) ? deliberateOpenRules() : null;
}
/**
 * T322: in an Akane Chat chat whose window draws diagrams (Mermaid, Akane Chat's setting), one sentence says so: what the window does,
 * not when to draw one (R09). Not in a venue's chat or a comparison, which show the text.
 */
export const DIAGRAM_RULE = "This chat window shows a code block marked ```mermaid as a diagram (Mermaid syntax).";
function diagramRulesFor(run: ReplyRun): string | null {
    return !isVenueChatId(run.chatId) && run.io.drawsDiagrams?.() === true ? DIAGRAM_RULE : null;
}

/** v0.8.19.109: whether a model of the speaking route sees images (models.json vision), as for the pictures of a USER's message. */
function runSeesImages(run: ReplyRun): boolean {
    const model = run.character.model;
    if (model instanceof ConfiguredFallbackModel) return model.seesImages((provider, configuredEnvName) => getCharacterApiKey(run.character, provider, configuredEnvName));
    return getModelConfig(effectiveModelId(run.character.config))?.vision === true;
}

/**
 * v0.8.19.109 Deliberate Open (deliberate-open.ts: Web PDFs and pictures readable in a chat): the links of the conversation
 * the Character chose to open go with this turn: a PDF's notes and a page's text in the attachment section, a picture as an image.
 */
async function openLinksForReply(run: ReplyRun): Promise<void> {
    const candidates = opensLinks(run) ? linkCandidates(run.fewestCalls ? sinceItSpoke(run) : run.history, run.character.id) : [];
    if (!candidates.length) return;
    const outcome = await runDeliberateOpen({ characterId: run.character.id, chatId: run.chatId, name: run.character.name,
        identity: run.character.semanticInterpretationContextForChat(run.chat), history: run.history, candidates, seesImages: runSeesImages(run),
        call: withChatLorebook(run, "deliberate_open", run.openCall ?? auxModelDeliberateOpenCallFor(null)), signal: run.signal }); // T330
    run.images.push(...openedImages(outcome));
    const note = deliberateOpenNote(outcome, candidates, Math.floor(run.inputBudget * OPENED_TEXT_SHARE));
    run.sections.attachment = [run.sections.attachment, note].filter(Boolean).join("\n\n") || null;
}

/** T348: what was said since its own last utterance: only links in it are worth a call to choose which to open, for the fewest calls. */
function sinceItSpoke(run: ReplyRun): readonly StoredMessage[] {
    const back = [...run.history].reverse().findIndex((message) => isSelfSpeech(message, run.character.id));
    return back < 0 ? run.history : run.history.slice(run.history.length - back);
}

/** The recall of a trial reply: what it wants to remember, decided and searched before it speaks. */
async function recallForReply(run: ReplyRun): Promise<void> {
    keywordRecallForReply(run);
    await useRecalled(run, await deliberateRecallFor(run));
}

/**
 * v0.8.19.1 Keyword Recall: what is being answered; its rare words are looked for in Long-term Memory and Complete Memory. The
 * long-term memories holding a rare word of the message being answered are found here, at once (the local index; no Embedding
 * model, no lane), and go first in Unified Recall, also when no recall has completed yet for this message.
 */
function keywordRecallForReply(run: ReplyRun): void {
    const { character, profile, cognitionLanes } = run;
    run.keywordText = keywordRecallText(run.history, character.id);
    run.keywordMemories = profile.longTermMemory && run.keywordText ? cognitionLanes?.keywordMemories(character.id, run.keywordText) ?? [] : [];
    if (run.keywordMemories.length) console.log(`[KeywordRecall] ${character.name}: long-term memories=${run.keywordMemories.length} ids=${run.keywordMemories.map((memory) => memory.id).join(",")}`);
    run.completeMemoryOn = run.profile.jsonlDirectAccess && Boolean(run.archiveRetriever);
}

/**
 * v0.8.19.7 Deliberate Recall (a recall the system alone writes is nonsense): the Character itself writes what it wants to
 * remember, seeing the conversation and what already came to mind; each is searched in Long-term Memory, and its words in
 * Complete Memory (deliberate-recall.ts). Null when neither memory is on. T125: what it said is going on now is part of its
 * answer (the run is not written to: the recall may run alongside the speech).
 */
async function deliberateRecallFor(run: ReplyRun): Promise<NoticedWhileSpeaking["recalled"]> {
    const longMemoryOn = run.profile.longTermMemory && Boolean(run.cognitionLanes);
    if (run.fewestCalls || (!longMemoryOn && !run.completeMemoryOn)) return null; // T348: what its memories are searched for without a call stays
    let situationNow: SituationKind | null = null, topicNow: string | null = null, expectNow: string | null = null;
    const outcome = await runDeliberateRecall(deliberateRecallInput(run, longMemoryOn, (situation, topic, expect) => { situationNow = situation; topicNow = topic; expectNow = expect; }));
    return { ...outcome, situationNow, topicNow, expectNow };
}

/**
 * What came back from its deliberate recall goes into the reply: it goes before Keyword Recall in Unified Recall, its cues by
 * words are looked for in Complete Memory, and its note is given (`heading`: when it tried; T125).
 */
async function useRecalled(run: ReplyRun, recalled: NoticedWhileSpeaking["recalled"], heading = RECALLED_BEFORE_SPEAKING): Promise<void> {
    run.deliberate = recalled ? { results: recalled.results, memories: recalled.memories, claims: recalled.claims } : { results: [], memories: [], claims: [] };
    if (recalled?.situationNow) run.situationNow = recalled.situationNow;
    if (recalled?.topicNow) run.perceivedNow = { topic: recalled.topicNow, situation: recalled.situationNow, seenAt: new Date().toISOString() };
    if (recalled?.expectNow) run.expectNow = recalled.expectNow; // T27
    run.deliberateHeading = heading;
    await findCueHits(run);
    const deliberateNote = deliberateRecallNote(run.deliberate.results, heading);
    run.deliberateNoteAt = deliberateNote ? run.contextSections.length : -1; // v0.8.19.71: written again after the fit (S68-02)
    if (deliberateNote) run.contextSections.push(deliberateNote);
    mixViews(run); // v0.8.20.3
    frontPerception(run); // T47
    // Complete Memory looks for the rare words of what is answered and of what the Character wants to remember.
    // v0.8.19.33: a cue by its words is looked for by itself (cueHits), not as a rare word among the others.
    run.archiveKeywordText = [run.keywordText, ...run.deliberate.results.filter((result) => result.how !== "words").map((result) => result.cue)].filter(Boolean).join("\n");
}

/**
 * v0.8.20.3 (stage 5c of the redesign: 14B, 15A): the Character's views of the situation it is in are mixed into the reply (gestalt.ts):
 * by what it said is going on now, else by the situation last judged in this chat. The largest are given to the speech with their shares.
 */
function mixViews(run: ReplyRun): void {
    run.viewMix = viewMixFor(run.character.id, run.chatId, run.situationNow, () => answeredPerson(run));
    const note = viewMixNote(run.viewMix);
    if (!note) return;
    run.contextSections.push(note);
    console.log(`[Gestalt] ${run.character.name}: views mixed (${run.viewMix!.from}): ${run.viewMix!.views.map((view) => `${Math.round(view.share * 100)}% ${view.id}`).join(", ")}`);
}

/**
 * T47 (Q23-A, the gestalt switch): the topic in front of the Character is the one it said now, else the one it said last in this
 * chat; among the contextual Acquired Identity (read once for the reply), 0.9.56 those it had in front in the view its interests
 * are of now come first (they turn with that view's interests), then those that belong to that topic. Its Active Context gives that topic's interests first (unifiedRecallForReply). What it said becomes its perception of
 * the chat when the reply uses it (markRecallUsed: a trial reply keeps none).
 */
function frontPerception(run: ReplyRun): void {
    const { character, chatId } = run;
    run.topicNow = run.perceivedNow ? run.perceivedNow.topic : perceptionOf(character.id, chatId)?.topic ?? null;
    const records = acquiredIdentitiesInUse(character.id);
    if (!records) return;
    const conversation = run.recentHistory.slice(-8).map((message) => `${message.speakerName ?? message.speakerId}: ${message.content}`).join("\n");
    const view = run.cognitionLanes ? run.cognitionLanes.identityView(character.id, run.memory) : null; // 0.9.56: those of its view first (A56-01: none of a separate memory's)
    const chosen = contextualIdentities(records, conversation, identityFront(run), view);
    run.acquiredIdentityContext = chosen.text;
    run.contextualIdentityCount = chosen.selected.length;
    run.identitiesOfView = view ? { view: view.view, ids: chosen.selected.map((identity) => identity.id) } : null;
    if (run.acquiredIdentityContext) run.contextSections.push(run.acquiredIdentityContext);
}

/** T47: the topic in front of the Character with the texts of its interests under it (null when it named none). */
function identityFront(run: ReplyRun): IdentityFront | null {
    if (!run.topicNow) return null;
    const interests = run.cognitionLanes ? run.cognitionLanes.activeInterests(run.character.id) : [];
    return { topic: run.topicNow, texts: interests.filter((item) => topicKey(item.topic) === topicKey(run.topicNow)).map((item) => item.text) };
}

/** v0.8.21.1: the message a reply answers (the one that set it off), if it is in the conversation read. Also the recall trace's. */
function answeredMessage(run: Pick<ReplyRun, "history" | "triggerMessageId">): StoredMessage | undefined {
    return run.history.find((message) => message.id === run.triggerMessageId);
}

/** T27 (0.9.55.6): what reading the one a reply answers gave: them (null: none), or the error it ended with. */
type AnsweredRead = { person: AnsweredPerson | null } | { error: unknown };

/**
 * T27 (0.9.55.6): the one a reply answers and what they have been before, read once for the reply, a failure too: the deliberate
 * recall and the mix of views use the same person, or the same error (R16; R10: the recall fails with it, the mix is left out), and
 * broken situations are read and logged once, not once for each.
 */
export function answeredPerson(run: Pick<ReplyRun, "character" | "history" | "triggerMessageId" | "answered">): AnsweredPerson | null {
    if (run.answered === undefined) {
        try { run.answered = { person: answeredPersonOf(run.character.id, answeredMessage(run)) }; } catch (error) { run.answered = { error }; }
    }
    if ("error" in run.answered) throw run.answered.error;
    return run.answered.person;
}

function deliberateRecallInput(run: ReplyRun, longMemoryOn: boolean, sawSituation: (situation: SituationKind | null, topic: string | null, expect: string | null) => void): Parameters<typeof runDeliberateRecall>[0] {
    const { character, chatId, cognitionLanes } = run;
    return {
        characterId: character.id, chatId, name: character.name,
        identity: character.semanticInterpretationContextForChat(run.chat),
        history: run.recentHistory.length ? run.recentHistory : run.history,
        inMind: [
            ...run.keywordMemories.map((memory) => memory.memoryText),
            ...(cognitionLanes?.promptSnapshot(character.id, chatId, run.memory).unifiedRecall?.candidates ?? []).map((candidate) => candidate.text),
        ],
        situations: knownSituationsOf(character.id), // v0.8.20.3
        partner: () => knownPartnerOf(answeredPerson(run)), // v0.8.21.1: what the one answered has been before (T27 0.9.55.6: read once for the reply)
        topics: topicNamesOf(cognitionLanes ? cognitionLanes.activeInterests(character.id) : []), // T47: the options for the topic in front
        completeMemory: run.completeMemoryOn,
        // v0.8.19.234: and the value it noticed; v0.8.20.3: and what is going on now
        call: withChatLorebook(run, "deliberate_recall", seeingSituation(noticingValues(character.id, chatId, run.history, run.recallCall), sawSituation)), // T330
        search: longMemoryOn
            ? (cue, order) => order // v0.8.19.42: the first or the last time: in order of time
                ? cognitionLanes!.orderedDeliberateMemories(character.id, chatId, cue, run.recentIds, order)
                : cognitionLanes!.deliberateMemories(character.id, chatId, cue, run.recentIds)
            : null,
        // 0.9.18 (T217, G3): and in its research memory (research results off: speechClaims gives none)
        searchKnowledge: cognitionLanes ? (cue) => cognitionLanes.speechClaims(character.id, chatId, { cue }) : null,
        signal: run.signal,
    };
}

/**
 * v0.8.19.33 (why go through Long-term Memory and not look in Complete Memory itself?): a cue by its words is
 * looked for in Complete Memory directly, every past conversation; where it was said is given first, and the note says
 * where it was found or that it was not (never what was said near it instead).
 */
async function findCueHits(run: ReplyRun): Promise<void> {
    const { character, chatId } = run;
    const wordCues = run.deliberate.results.filter((result) => result.how === "words");
    run.wordCues = wordCues;
    if (!wordCues.length) return;
    if (run.completeMemoryOn) {
        try {
            // v0.8.19.37 (no gap between the layers, a little overlap): what is in the prompt now is not looked at
            // again: the messages shown, and those Recent Episodic Memory gives (except its oldest batch). No time limit.
            const heldByRecent = run.cognitionLanes?.promptSnapshot(character.id, chatId, run.memory).recentEpisodicHeldIds ?? []; // T132 (A512-01): of its memory
            run.cueHits = await run.archiveRetriever!.recallCueHits({ characterId: character.id, currentChatId: chatId, currentHistory: run.history,
                cues: wordCues.map((result) => ({ text: result.cue, ...(result.when ? { when: result.when } : {}), ...(result.which ? { which: result.which } : {}) })), excludeMessageIds: run.recentIds, // v0.8.19.42: which
                heldMessageIds: new Set(heldByRecent) });
        } catch (error) { console.warn(`[DeliberateRecall] ${character.name}: the words could not be looked for in Complete Memory: ${error instanceof Error ? error.message : String(error)}`); }
    }
    for (const result of wordCues) result.found = run.cueHits.filter((hit) => hit.cue === result.cue).map((hit) => ({ messageId: hit.messageId, timestamp: hit.timestamp, rank: hit.rank }));
    console.log(`[DeliberateRecall] ${character.name}: by words: ${wordCues.map((result) => `"${result.cue}"${result.when ? ` (${result.when})` : ""} -> ${result.found?.length ? result.found.map((hit) => `#${hit.rank} ${hit.messageId}@${hit.timestamp}`).join(", ") : run.completeMemoryOn ? "not found" : "no complete memory"}`).join("; ")}`);
}

/** What Complete Memory may take of the input budget now (after what is already in the prompt). */
function archiveBudgetNow(run: ReplyRun): number {
    const { profile, inputBudget } = run;
    const fixedWithoutArchive = [run.baseSystem, ...orderedSpeechSections(run.sections)].join("\n\n");
    const fixedTokens = estimateInputTokens(`${fixedWithoutArchive}\n${run.messages[0]!.content}`);
    const liveReserve = profile.liveMessages > 0
        ? Math.min(6000, Math.max(1000, Math.floor(inputBudget * 0.20)))
        : 256;
    const archiveShare = profile.liveMessages > 0 ? 0.25 : 0.45;
    return Math.max(0, Math.min(
        16000,
        Math.floor(inputBudget * archiveShare),
        inputBudget - fixedTokens - liveReserve,
    ));
}

async function searchCompleteMemory(run: ReplyRun): Promise<void> {
    const { character, chatId, profile, archiveRetriever } = run;
    // v0.8.15.35: with Long-term Memory on as well, Complete Memory gives the original
    // conversation of the recalled long-term memories (below, after Unified Recall). v0.8.15.55:
    // and then searches by itself within the remaining budget (longMemorySources does both), not here.
    run.archiveFollowsLongMemory = profile.jsonlDirectAccess && profile.longTermMemory && Boolean(archiveRetriever);
    if (!profile.jsonlDirectAccess || !archiveRetriever || run.archiveFollowsLongMemory) return;
    const archiveBudget = archiveBudgetNow(run);
    if (archiveBudget <= 128) return;
    try {
        const result = await archiveRetriever.search({
            characterId: character.id,
            currentChatId: chatId,
            currentHistory: run.history,
            keywordText: run.archiveKeywordText, // v0.8.19.1 Keyword Recall; v0.8.19.7 and the Character's own cues
            cueHits: run.cueHits, // v0.8.19.33: where its own words were said, first
            excludeMessageIds: run.recentIds,
            currentTailMessages: profile.liveMessages === 0 ? DIRECT_ARCHIVE_DEFAULT_CURRENT_TAIL_MESSAGES : 0,
            maxTokens: archiveBudget,
        });
        if (result.content) {
            run.archiveContent = result.content;
            run.sections.completeMemory = result.content;
            run.completeGiven = completeGivenOf(result);
            run.archiveExcerpts = result.excerpts; // T290
            console.log(
                `[Archive] ${character.name}: searched=${result.searchedChatCount} matched=${result.matchedChatCount} ` +
                `excerpts=${result.excerptCount} messages=${result.messageCount} tokens~${result.estimatedTokens}`,
            );
        }
    } catch (error) {
        console.warn(`[Archive] ${character.name}: retrieval failed; continuing without Complete Memory: ${error instanceof Error ? error.message : String(error)}`);
    }
}

/** v0.8.19.106 (S104-01, S104-02): Complete Memory's text and the message of each of its records (one record per message, in order). */
function completeGivenOf(result: { content: string | null; excerpts: ReadonlyArray<{ messages: ReadonlyArray<{ id: string }> }> }): { text: string | null; ids: string[] } {
    return { text: result.content, ids: result.excerpts.flatMap((excerpt) => excerpt.messages.map((message) => message.id)) };
}

async function giveLongMemorySources(run: ReplyRun, memories: readonly LongTermMemorySearchResult[]) {
    const { character, chatId, profile } = run;
    const archiveBudget = archiveBudgetNow(run);
    if (archiveBudget <= 128) return null;
    try {
        const result = await run.archiveRetriever!.longMemorySources({
            characterId: character.id,
            currentChatId: chatId,
            currentHistory: run.history,
            memories,
            deliberateMemoryIds: new Set(run.deliberate.memories.map((memory) => memory.id)), // v0.8.22.84 (Q39-A): all their evidence
            keywordText: run.archiveKeywordText, // v0.8.19.1 Keyword Recall; v0.8.19.7 and the Character's own cues
            cueHits: run.cueHits, // v0.8.19.33: where its own words were said, first
            excludeMessageIds: run.recentIds,
            currentTailMessages: profile.liveMessages === 0 ? DIRECT_ARCHIVE_DEFAULT_CURRENT_TAIL_MESSAGES : 0,
            maxTokens: archiveBudget,
        });
        if (result.content) { run.archiveContent = result.content; run.sections.completeMemory = result.content; run.completeGiven = completeGivenOf(result); run.archiveExcerpts = result.excerpts; }
        run.originalIds = result.originalIds;
        console.log(
            `[Archive] ${character.name}: long-term memory originals given=${result.given.length} ` +
            `not found=${result.notFound.length} not fitted=${result.notFitted.length} ` +
            `searched=${result.searchedChatCount} keyword=${result.keywordCount} relevance=${result.relevanceCount} messages=${result.messageCount} tokens~${result.estimatedTokens}`,
        );
        if (result.notFound.length) console.log(`[Archive] ${character.name}: original messages not found for long-term memories ${result.notFound.join(", ")}; their Long-term Memory text is used`);
        return result;
    } catch (error) {
        console.warn(`[Archive] ${character.name}: retrieval failed; continuing without Complete Memory: ${error instanceof Error ? error.message : String(error)}`);
        return null;
    }
}

async function unifiedRecallForReply(run: ReplyRun): Promise<void> {
    const { character } = run;
    const cognitionSnapshot = takeCognition(run);
    // Keyword Recall (above) goes first in Unified Recall, after what the Character itself wanted to remember (v0.8.19.7).
    const pinnedMemories = withPinnedLongMemories(cognitionSnapshot?.unifiedRecall ?? null, character.id, [...run.deliberate.memories, ...run.keywordMemories]);
    // 0.9.18 (T217): before them, the Claims its own research just added (G1) and those it wanted to remember (G3), not given already as research references
    const unifiedSource = withPinnedClaims(pinnedMemories, character.id, notShownAsReferences([...await learnedClaims(run), ...run.deliberate.claims], run.speechKnowledge));
    // What left Unified Recall because it is given elsewhere; put back below when that place lost it to the budget.
    run.shownByActiveContext = new Set<string>(cognitionSnapshot?.activeLongMemoryIds ?? []);
    if (unifiedSource) await fitUnifiedRecall(run, unifiedSource);
    // No recall yet: Complete Memory still gives the current chat tail when there is no live conversation.
    if (run.archiveFollowsLongMemory && !unifiedSource) await giveLongMemorySources(run, []);
}

/** 0.9.18 (T217, G1): the Claims its own research just added, read with their status, sources and its interpretation (none when that did not wake it). */
async function learnedClaims(run: ReplyRun): Promise<SemanticKnowledgeRecallClaim[]> {
    if (!run.learnedClaimIds?.length || !run.cognitionLanes) return [];
    const claims = await run.cognitionLanes.speechClaims(run.character.id, run.chatId, { claimIds: run.learnedClaimIds });
    console.log(`[UnifiedRecall] ${run.character.name}: what its research just added: ${claims.length} of ${run.learnedClaimIds.length} Claim(s) read`);
    return claims;
}

/** 0.9.18 (T217): the Claims not given already among the research references of its Active Context (`references`). */
function notShownAsReferences(claims: readonly SemanticKnowledgeRecallClaim[], references: SemanticKnowledgeRecallResult | null): SemanticKnowledgeRecallClaim[] {
    if (!references) return [...claims];
    const shown = new Set(references.claims.map((claim) => claim.claimId));
    return claims.filter((claim) => !shown.has(claim.claimId));
}

/**
 * The cognition completed by now goes into the reply (T47: from unifiedRecallForReply, by its parts).
 * v0.6.8: cognition does not block speech. Capture only snapshots that have completed
 * by this cutoff. Anything completing later remains available for the next utterance and
 * Late recall remains owner-local; v0.7.3 wakes Speech Intent when the completed memory arrives.
 */
function takeCognition(run: ReplyRun): CognitionPromptSnapshot | undefined {
    const cognitionSnapshot = replySnapshot(run);
    run.cognitionSnapshot = cognitionSnapshot;
    const completedCognition = [
        cognitionSnapshot?.recentEpisodicMemory ?? null,
        cognitionSnapshot?.activeContext ?? null,
    ].filter((value): value is string => Boolean(value));
    if (completedCognition.length > 0) {
        run.sections.cognition.push(...completedCognition);
    }
    // v0.8.2.12: LongMemory and Semantic Knowledge are generation-facing through one ranked stream.
    run.speechKnowledge = cognitionSnapshot?.recentResearchKnowledge ?? null;
    return cognitionSnapshot;
}

/** The cognition this reply takes (T47: its Active Context with the interests of the topic in front of it first, the others after them as they were). */
function replySnapshot(run: ReplyRun): CognitionPromptSnapshot | undefined {
    const taken = run.cognitionLanes?.promptSnapshot(run.character.id, run.chatId, run.memory); // T132 (A512-01): of the memory it began with
    return taken ? { ...taken, activeContext: withTopicFirst(taken.activeContext, run.topicNow) } : taken;
}

/** What was recalled for this chat up to now has been used by an utterance (v0.8.19.107: its own step; a trial reply marks nothing). */
function markRecallUsed(run: ReplyRun): void {
    run.cognitionLanes?.markGenerationCutoff(run.character.id, run.chatId, run.cognitionSnapshot?.sequence ?? 0);
    // 0.9.56 (T47): the contextual identities it gave are those it had in front in its view (they turn with the view's interests)
    if (run.identitiesOfView) run.cognitionLanes?.linkIdentities(run.character.id, run.identitiesOfView.view, run.identitiesOfView.ids, run.memory);
    if (run.perceivedNow) notePerception(run.character.id, run.chatId, run.perceivedNow); // T47: what it said is in front of it here
    // 0.9.42.1.2 (T132): its card's condition, from its next utterance; T132: also the chat's language and the view leading its reply
    personaAfterPerception(run.character.id, { ...(run.perceivedNow ? { topic: run.perceivedNow.topic } : {}),
        language: resolveConversationLanguage(run.chatId), ...leadingView(run.viewMix) });
}

/** T132 (unconsciously): the view of its own (a gestalt it learnt in its nights) that leads the views mixed into its reply (half or more), if one does. */
function leadingView(mix: ViewMix | null): { view?: string } {
    const lead = mix?.views.reduce<MixedView | null>((best, view) => !best || view.share > best.share ? view : best, null);
    return lead && lead.share >= 0.5 && lead.name ? { view: lead.name } : {};
}

async function fitUnifiedRecall(run: ReplyRun, unifiedSource: UnifiedRecallResult): Promise<void> {
    const { character, profile, inputBudget } = run;
    const fixedTokens = estimateInputTokens([run.baseSystem, ...orderedSpeechSections(run.sections), run.messages[0]!.content].join("\n\n"));
    const liveReserve = profile.liveMessages > 0 ? Math.min(6000, Math.max(1000, Math.floor(inputBudget * 0.20))) : 256;
    const unifiedBudget = Math.max(0, Math.min(12000, Math.floor(inputBudget * 0.18), inputBudget - fixedTokens - liveReserve));
    // T35: each long-term memory with what the Character had understood before it (memory-correction.ts), in its cost too
    let unified = fitUnifiedRecallResult(withCorrectionHistory(unifiedSource), unifiedBudget);
    run.unifiedBeforeRemoval = unified;
    if (run.archiveFollowsLongMemory) {
        // The recalled long-term memories whose original messages are found and fit are given as those messages
        // (Complete Memory) and leave Unified Recall; the others stay there as their Long-term Memory text. 0.9.55.7 (A556-02): only
        // their text leaves: one with earlier views stays with them and what was expected on them (withOriginalsGiven).
        const sources = await giveLongMemorySources(run, unified.longMemories);
        if (sources) { run.givenAsOriginals = new Set(sources.given); unified = withOriginalsGiven(unified, run.givenAsOriginals); }
    }
    // v0.8.15.36: a long-term memory Active Context already shows is not given twice.
    unified = withoutLongMemories(unified, run.shownByActiveContext);
    if (unified.content) { run.unifiedContent = unified.content; run.sections.unifiedRecall = unified.content; }
    if (unified.semanticKnowledge.claims.length) {
        run.speechKnowledge = run.speechKnowledge
            ? { ...run.speechKnowledge, claims: [...run.speechKnowledge.claims, ...unified.semanticKnowledge.claims] }
            : unified.semanticKnowledge;
    }
    const semanticIds = unified.semanticKnowledge.claims.map((claim) => claim.claimId).join(",") || "none";
    console.log(`[UnifiedRecall] ${character.name}: snapshot=${run.cognitionSnapshot?.unifiedSequence ?? 0} ` +
        `candidates=${unified.candidateCount} deduped=${unified.deduplicatedCandidateCount} ` +
        `included=${unified.selectedCandidateCount} episodic=${unified.longMemories.length} ` +
        `semantic=${unified.semanticKnowledge.claims.length} tokens~${unified.estimatedTokens} semanticIds=${semanticIds}`);
}

/**
 * v0.8.15.156 (neither an error on exceeding the budget nor cutting what the LLM gets midway lets the conversation go
 * on; the aim is a conversation that keeps working for a long time; the order fixed): one input budget, given in order.
 * First what is always given whole: the system prompt (Character Card, Acquired Identity, USER, rules), the durable sections,
 * the attachments, the person frame and the control message (v0.8.22.101, T86: the attachments have no limit on their size, so
 * they are given whole when they fit beside the rest and the newest message, else each with its beginning: attachmentsThatFit).
 * Then the live conversation, newest first; then Active Context,
 * Recent Episodic Memory, Unified Recall (Long-term Memory), Complete Memory, the research references and the RAG search
 * passages, each fitted into what is left by whole records (prompt-fit.ts). Until 155 each layer took its own share of the
 * whole budget (together over 100%) and an excess was an error. 0.9.18.1 (T217, R15): of its own decision, the Claims its research
 * just added are fitted (fitLearnedClaims).
 */
async function fitReplyInput(run: ReplyRun): Promise<void> {
    const { character, chatId, sections, inputBudget } = run;
    // v0.8.13.61: its own decisions not to speak in this chat are part of the conversation as it remembers it.
    const ownDecisions = restraintEntriesFromLines(await recentLines(chatId), character.id, character.name, chatId);
    leaveOutLearnedClaims(run);
    // v0.9.8 (T49, R15): the section a step puts after it (run.systemAdded: withSystemAdded) is always given too
    const others = [run.baseSystem, sections.guide, ...sections.durable, sections.personFrame, SELF_UNSPOKEN_RULE].filter(Boolean).join("\n\n") + run.systemAdded + "\n" + run.messages[0]!.content;
    const attachments = sections.attachment, attachment = attachmentsThatFit(run, attachments, others);
    fitLearnedClaims(run, others, attachment);
    const mustSystem = [run.baseSystem, sections.guide, ...sections.durable, attachment, sections.personFrame, SELF_UNSPOKEN_RULE].filter(Boolean).join("\n\n"); // T349: room for recordRule
    const mustInput = mustSystem + run.systemAdded + "\n" + run.messages[0]!.content;
    const mustTokens = estimateInputTokens(mustInput);
    run.inputOver = mustTokens > inputBudget;
    // T73: the newest message is given apart, last (speech-sections.ts); the room its part adds is kept beside the fixed input
    const conversation = buildCognitionConversationContext(
        run.history, character.id, run.profile, `${mustInput}\n${NEWEST_PART_ROOM}`,
        inputBudget, ownDecisions,
    );
    leaveOutNewestOutOfConversation(run, conversation.messageIds); // v0.8.22.99 (T31)
    const leftForLayers = inputBudget - mustTokens - [conversation.earlier, conversation.newest].reduce((sum, part) => sum + (part ? estimateInputTokens(part) + 16 : 0), 0);
    // v0.9.8 (T49, R15): what is always given without the step's section: the fixed input and the newest message (cognition-context.ts)
    run.alwaysGivenTokens = estimateInputTokens(mustSystem + "\n" + run.messages[0]!.content) + (conversation.newest ? estimateInputTokens(conversation.newest) + 16 : 0);
    const recent = splitResearchReferences(run.cognitionSnapshot?.recentEpisodicMemory);
    const fitLayers = (unifiedText: string | null): FittedReplyLayers => fitReplyLayers(run, leftForLayers, recent, unifiedText);
    const fittedNow = putBackLostLongMemories(run, fitLayers(sections.unifiedRecall), fitLayers);
    applyFittedLayers(run, fittedNow);
    rewriteDeliberateNoteAfterFit(run);
    logInputBudget(run, fittedNow, mustTokens);
    // T73: the Live Conversation before its newest message right after the base system prompt, the newest message last (speech-sections.ts)
    sections.conversation = conversation.earlier;
    sections.newest = conversation.newest;
    // the attachments as fitted (again only when the newest message's left them: leaveOutNewestOutOfConversation)
    const given = sections.attachment === attachments ? attachment : attachmentsThatFit(run, sections.attachment, others);
    run.attachmentGiven = given; // A69-02
    sections.recordRule = recordRuleFor(orderedSpeechSections({ ...sections, recordRule: null, attachment: null }).join("\n\n")); // T349
    run.system = [run.baseSystem, ...orderedSpeechSections({ ...sections, attachment: given })].join("\n\n");
    logReplyLayers(run, fittedNow, conversation);
}

/** The newest message as the live conversation gives it (always given, cognition-context.ts). */
function newestAsGiven(run: ReplyRun): string {
    const newest = run.history.at(-1);
    return newest ? buildCognitionConversationContext([newest], run.character.id, { ...run.profile, liveMessages: 1 }, "", Number.POSITIVE_INFINITY).content ?? "" : "";
}

/** 0.9.18.1 (T217, R15): its own decision before it speaks without the Claims its research just added, while the attachments are fitted beside it (fitLearnedClaims). */
function leaveOutLearnedClaims(run: ReplyRun): void {
    if (run.intentAt >= 0 && run.speechIntentContext) run.sections.durable[run.intentAt] = run.speechIntentContext.within(() => false).text;
}

/**
 * 0.9.18.1 (T217, R15: the review of 0.9.18; the order of prompt-fit.ts: what is always given whole first): its own decision before it
 * speaks is always given; the Claims its research just added in it (every one, whole: speech-intent-account.ts) are fitted after the
 * attachments: as many of them, whole and from the first, as fit the input budget beside the rest of what is always given (`others`,
 * with the decision as leaveOutLearnedClaims left it), the attachments as fitted and the newest message (none cut; those left out stay
 * in research memory, and Unified Recall gives them as it fits). Until 0.9.18.1 they were given unfitted.
 */
function fitLearnedClaims(run: ReplyRun, others: string, attachment: string | null): void {
    const intent = run.intentAt >= 0 ? run.speechIntentContext : null;
    if (!intent) return;
    const room = promptRoom(run.inputBudget, others, attachment ?? "", newestAsGiven(run)) + estimateInputTokens(run.sections.durable[run.intentAt]!);
    const own = intent.within((section) => estimateInputTokens(section) <= room);
    run.sections.durable[run.intentAt] = own.text;
    if (own.claims < own.of) console.log(`[InputBudget] ${run.character.name}: ${own.claims} of the ${own.of} Claim(s) its research just added fit whole in its own decision before speaking (${run.inputBudget} tokens, estimated); the others stay in research memory`);
}

/**
 * v0.8.22.101 (T86: no limit on an attachment's size; R15: the reply's input stays within its model's budget): the attachments
 * section whole when it fits in the budget beside `others` (what else is always given) and the newest message as the live
 * conversation gives it (always given, cognition-context.ts), with the one margin (prompt-fit.ts promptRoom); else with each attachment's material cut to the most characters that fit, each saying it continues
 * (prompt-fit.ts EXCERPT_NOTE). The attachment itself is kept whole (data/attachments) and reopened whole when it fits. Null: not
 * even a character of each fits (said in the log).
 */
function attachmentsThatFit(run: ReplyRun, section: string | null, others: string): string | null {
    if (!section) return null;
    const room = promptRoom(run.inputBudget, others, newestAsGiven(run));
    const fits = (made: string): boolean => estimateInputTokens(made) <= room;
    const fitted = fittedByLength((chars) => externalMaterialBeginnings(section, chars), fits);
    if (fitted !== section) console.log(`[Attachment] ${run.character.name}: the attachments do not fit whole in the input budget (${run.inputBudget} tokens); ${fitted === null ? "they are left out of this reply" : "each is given from its beginning, saying it continues"}`);
    return fitted;
}

/**
 * v0.8.22.99 (T31: the pictures given by themselves are those of the messages in the short-term memory, the Live Conversation of
 * this reply): the newest USER message left out of it (the number of its messages, or the input budget) takes its pictures and
 * its section of the attachments with it; they are not given again by themselves. A picture the Character opens of its own will
 * (deliberately, or one named) is given as before.
 */
function leaveOutNewestOutOfConversation(run: ReplyRun, given: readonly string[]): void {
    const newest = run.newestAttachments;
    if (!newest || given.includes(newest.messageId)) return;
    // a new list, not the shared one changed: a view of the run (Object.create, for a model with a smaller budget) does its own
    run.newestAttachments = null;
    run.images = run.images.slice(newest.imageCount);
    if (newest.section && run.sections.attachment) run.sections.attachment = run.sections.attachment.replace(newest.section, "").replace(/^\n+|\n+$/gu, "").replace(/\n{3,}/gu, "\n\n") || null;
    console.log(`[Image] ${run.character.name}: the newest USER message is not in the live conversation of this reply, so its attachments (${newest.imageCount} picture(s)) are not given with it`);
}

/** The memory layers fitted, in order, into what the budget leaves (`unifiedText`: Unified Recall as given). */
function fitReplyLayers(run: ReplyRun, leftForLayers: number, recent: ReturnType<typeof splitResearchReferences>, unifiedText: string | null): FittedReplyLayers {
    let left = leftForLayers;
    const layers: Array<[string, FittedLayer]> = [];
    const fit = (name: string, text: string | null | undefined): string | null => {
        const fitted = fitRecordText(text, Math.max(0, left - 16));
        if (text) layers.push([name, fitted]);
        if (fitted.text) left -= fitted.tokens + 16;
        return fitted.text;
    };
    const lorebook = fit("Lorebook", run.sections.lorebook); // v0.8.19.238: within its share already (lorebookForReply)
    const active = fit("Active Context", run.cognitionSnapshot?.activeContext);
    // v0.8.19.83 (S68-04): an episode Active Context gives whole (as fitted) is pointed to there, not given a second time
    const episodes = fit("Recent Episodic Memory", pointToRecordsShownElsewhere(recent.episodes, active, ACTIVE_CONTEXT_POINTER).text);
    const unified = fit("Unified Recall", unifiedText);
    const complete = fit("Complete Memory", run.sections.completeMemory);
    const research = fit("research references", recent.research);
    const rag = fit("RAG search", run.sections.ragSearch);
    return { layers, lorebook, active, episodes, unified, complete, research, rag };
}

/**
 * v0.8.19.1 (memories are not recalled): a long-term memory left Unified Recall above because its original
 * conversation is in Complete Memory (from 0.9.55.7 only its summary's text leaves when it has earlier views: withOriginalsGiven),
 * or because Active Context shows it. When the budget then took records out of that layer
 * (or left it out), the memory would reach the model nowhere: it stays in Unified Recall, and the layers are fitted once more
 * (until v0.8.19.0 nothing put it back).
 */
function putBackLostLongMemories(run: ReplyRun, fittedNow: FittedReplyLayers, fitLayers: (unifiedText: string | null) => FittedReplyLayers): FittedReplyLayers {
    const { unifiedBeforeRemoval, givenAsOriginals, shownByActiveContext } = run;
    if (!unifiedBeforeRemoval) return fittedNow;
    // v0.8.19.106 (S104-01 of the speech prompt review of 0.8.19.104): as Active Context below, only the memories whose original
    // messages Complete Memory lost come back; until then every memory given there came back when it lost any record, and those
    // whose originals were still there were given with their summaries too
    const originalsGone = originalsNotKept(run, fittedNow.complete);
    // v0.8.19.71 (S68-01 of the speech prompt review of 0.8.19.68): only the memories whose records Active Context lost come back;
    // until then every memory it showed came back when it lost any record, and those still shown there were given twice
    const activeShownText = fittedNow.active ?? "";
    const activeTexts = run.cognitionSnapshot?.activeLongMemoryTexts ?? {};
    const activeGone = new Set([...shownByActiveContext].filter((id) => { const text = activeTexts[id]; return !text || !activeShownText.includes(promptText(text)); }));
    if (!originalsGone.size && !activeGone.size) return fittedNow;
    // 0.9.55.7 (A556-02): those whose originals are still there are given as above (with their earlier views when they have any)
    const originalsKept = withOriginalsGiven(unifiedBeforeRemoval, new Set([...givenAsOriginals].filter((id) => !originalsGone.has(id))));
    const kept = withoutLongMemories(originalsKept, new Set([...shownByActiveContext].filter((id) => !activeGone.has(id))));
    console.log(`[UnifiedRecall] ${run.character.name}: ${[originalsGone.size ? "Complete Memory" : "", activeGone.size ? "Active Context" : ""].filter(Boolean).join(" and ")} did not fit whole; the long-term memories given there stay in Unified Recall (episodic=${kept.longMemories.length})`);
    return fitLayers(kept.content);
}

/** v0.8.19.106 (S104-01): the memories given as their original conversation whose messages are not all in Complete Memory as fitted. */
function originalsNotKept(run: ReplyRun, completeFitted: string | null): Set<string> {
    const kept = keptRecordIds(run.completeGiven.text, run.completeGiven.ids, completeFitted);
    const originalsOf = (id: string): string[] => run.originalIds[id] ?? [];
    return new Set([...run.givenAsOriginals].filter((id) => !originalsOf(id).every((messageId) => kept.has(messageId))));
}

function applyFittedLayers(run: ReplyRun, fittedNow: FittedReplyLayers): void {
    const { sections } = run;
    sections.lorebook = fittedNow.lorebook;
    sections.unifiedRecall = fittedNow.unified;
    sections.completeMemory = fittedNow.complete;
    sections.ragSearch = fittedNow.rag;
    sections.cognition = [[fittedNow.episodes, fittedNow.research].filter(Boolean).join("\n\n") || null, fittedNow.active].filter((value): value is string => Boolean(value));
    run.activeGiven = fittedNow.active; // T290
    run.unifiedContent = sections.unifiedRecall; run.archiveContent = sections.completeMemory; run.ragSearchContent = sections.ragSearch;
}

/**
 * v0.8.19.71 (S68-02 of the speech prompt review of 0.8.19.68): a place found by a cue's words is said to be below only when its
 * record is still in Complete Memory after the fit; one the budget left out is said so. v0.8.19.106 (S104-02 of the review of
 * 0.8.19.104): by the message itself (until then by its time: another record of the same minute passed for it), and a memory
 * recalled by meaning is said to be among the recalled memories only when it reached the prompt.
 */
function rewriteDeliberateNoteAfterFit(run: ReplyRun): void {
    if (run.deliberateNoteAt < 0) return;
    const completeKept = keptRecordIds(run.completeGiven.text, run.completeGiven.ids, run.sections.completeMemory);
    const missing = markShownPlaces(run.wordCues, completeKept) + markShownMemories(run, completeKept);
    if (!missing) return;
    run.contextSections[run.deliberateNoteAt] = deliberateRecallNote(run.deliberate.results, run.deliberateHeading)!;
    console.log(`[DeliberateRecall] ${run.character.name}: ${missing} recalled place(s) or cue(s) did not fit in the input budget; the note says so`);
}

/** v0.8.19.106 (S104-02): each place found by words is shown when its own message is in Complete Memory as fitted; how many are not. */
function markShownPlaces(cues: readonly DeliberateRecallCueResult[], completeKept: ReadonlySet<string>): number {
    let missing = 0;
    for (const result of cues) for (const item of result.found ?? []) {
        item.shown = completeKept.has(item.messageId);
        if (!item.shown) missing++;
    }
    return missing;
}

/**
 * v0.8.19.106 (S104-02): the memories each cue brought back from Long-term Memory that reached the prompt (their text in Unified Recall
 * or Active Context as fitted, or their original messages all in Complete Memory); how many cues brought back none that did.
 */
function markShownMemories(run: ReplyRun, completeKept: ReadonlySet<string>): number {
    const layers = [run.sections.unifiedRecall, ...run.sections.cognition].filter((text): text is string => Boolean(text)); // the fitted layers (T247: each apart)
    const shownText = layers.join("\n");
    const textOf = new Map(run.deliberate.memories.map((memory) => [memory.id, promptText(memory.memoryText)]));
    const reached = (id: string): boolean => shownText.includes(textOf.get(id) ?? "\u0000")
        || (run.givenAsOriginals.has(id) && (run.originalIds[id] ?? []).every((messageId) => completeKept.has(messageId)));
    let missing = 0;
    for (const result of run.deliberate.results.filter((item) => item.longMemoryIds.length)) {
        result.shownMemoryIds = result.longMemoryIds.filter(reached);
        if (!result.shownMemoryIds.length) missing++;
    }
    return missing + markShownClaims(run, layers);
}

/**
 * 0.9.18 (T217, G3): the Claims of its research memory each cue brought back that reached the prompt; how many cues brought back none
 * that did. 0.9.28.4 (T232, the GPT audit of 0.9.21.4: A214-01): a Claim reached it when its whole record (its text with its status,
 * the Character's interpretation and its sources, as Unified Recall and the research references give it) is in Unified Recall or
 * Active Context as fitted, as the recall read it or as the research references read it (by its ID). Until then its text alone was
 * looked for: another Claim quoting it, or its beginning without its sources, passed for it.
 */
function markShownClaims(run: ReplyRun, shownTexts: readonly string[]): number {
    // the records of each Claim as they may be given: read by the recall, and as the research references (or Unified Recall) read it
    const records = [...run.deliberate.claims, ...(run.speechKnowledge?.claims ?? [])];
    const shown = shownClaims(records, shownTexts); // T247: each time a text is given goes to one Claim; once for the reply (R16)
    let missing = 0;
    for (const result of run.deliberate.results) {
        if (!result.knowledgeClaimIds) continue;
        result.shownClaimIds = result.knowledgeClaimIds.filter((id) => shown.has(id));
        if (!result.shownClaimIds.length) missing++;
    }
    return missing;
}

function logInputBudget(run: ReplyRun, fittedNow: FittedReplyLayers, mustTokens: number): void {
    const { character, sections, inputBudget } = run;
    const reduced = fittedNow.layers.filter(([, fitted]) => fitted.dropped > 0 || !fitted.text);
    if (reduced.length) {
        console.log(`[InputBudget] ${character.name}: fitted into ${inputBudget} tokens (estimated) of ${character.model.id}: ` +
            reduced.map(([name, fitted]) => `${name} ${fitted.text ? `-${fitted.dropped} records` : "left out"}`).join(", ") +
            " (kept in memory; recalled again when relevant)");
    }
    if (mustTokens > inputBudget) logInputOverBudget(character.name, character.model.id, inputBudget, [
        ["RAG documents put in every time", run.ragAlways?.text],
        ["RAG parts of the guide", sections.guide],
        ["system prompt (Character Card, Acquired Identity core, USER, rules)", run.characterSystem],
        ["identity notes, Acquired Identity (contextual), Speech Intent, reply choices, calendar", sections.durable.join("\n\n")],
        ["attachments", sections.attachment],
        ["current person frame", sections.personFrame],
        ["generation control message", run.messages[0]!.content],
        ["the section of this call (the choice of weight, the serious note, the inner deliberation, an inner voice's instruction)", run.systemAdded], // v0.9.8 (T49, R15)
    ], inputBudgetLimiter(run.ragRoute.length ? { id: character.model.id, maxTokens: character.model.maxTokens, route: run.ragRoute } : character.model)); // v0.8.22.94 (T80): of the models this input is for
}

function logReplyLayers(run: ReplyRun, fittedNow: FittedReplyLayers, conversation: ReturnType<typeof buildCognitionConversationContext>): void {
    const { character, chat, chatId, cardInstructions } = run;
    // v0.8.10.7: Acquired Identity and the live conversation are logged like the other memory layers.
    const acquiredIdentityCore = acquiredIdentityCoreContext(character.id);
    console.log(`[AcquiredIdentity] ${character.name}: core=${coreIdentityCount(acquiredIdentityCore)} contextual=${run.contextualIdentityCount}`);
    console.log(`[LiveConversation] ${character.name}: chat=${chat.title} (${chatId}) source=Akane Chat ` +
        `messages=${conversation.messageCount}/${run.history.length} tokens~${conversation.estimatedTokens}`);
    logMemoryLayerDetail(character.name, [
        // The base system prompt holds the Character Card, the core Acquired Identity, the USER and the fixed rules.
        ["Character Card + Acquired Identity (core) — base system prompt", run.baseSystem],
        ["Acquired Identity (contextual)", run.acquiredIdentityContext],
        // v0.8.19.1: as given to the model (after the budget), like the layers below (until v0.8.19.0 as recalled, before it)
        ["Active Context", fittedNow.active],
        ["Live conversation", conversation.content],
        ["Recent Episodic Memory", [fittedNow.episodes, fittedNow.research].filter(Boolean).join("\n\n") || null],
        ["Long-term Memory + Semantic Knowledge (Unified Recall)", run.unifiedContent],
        ["Complete Memory (Direct Chat Archive)", run.archiveContent],
        ["RAG (every time)", run.ragAlways?.text ?? null],
        ["RAG (parts of the guide)", run.sections.guide],
        ["RAG (search)", run.ragSearchContent],
        ["Lorebook", run.sections.lorebook],
        ["Attachments", run.turnAttachmentContext],
        ...(cardInstructions.systemPrompt ? [["Card system prompt", cardInstructions.systemPrompt] as const] : []),
        ...(cardInstructions.postHistoryInstructions ? [["Card post-history instructions", cardInstructions.postHistoryInstructions] as const] : []),
    ]);
}

/** The filters of the stream: v0.8.13.60 a 1:1 reply's control lines, v0.8.15.170 an image block (work, not speech); never streamed. */
// 0.9.7 (T212): and a report of Yaori's errors (issue-report.ts).
type ReplyStreamFilters = { stream: DirectReplyStreamFilter | null; image: ImageBlockStreamFilter | null; issue: BlockStreamFilter | null };
function freshStreamFilters(run: ReplyRun): ReplyStreamFilters {
    return { stream: hidesControlLines(run) ? new DirectReplyStreamFilter() : null, image: run.makesImages ? new ImageBlockStreamFilter() : null,
        issue: run.writesIssues ? new BlockStreamFilter(ISSUE_OPEN, ISSUE_CLOSE) : null };
}

/**
 * The utterance written by the speaking model. T348: a Concierge or a Butler that asks to read first is given what it asked for, and
 * writes then: the one second call of a reply.
 */
async function streamReplyText(run: ReplyRun): Promise<void> {
    await writeReplyText(run);
    const asked = run.mayRead ? readAsked(run.assistantText) : null;
    if (!asked) return;
    run.onEvent({ type: "retry", speakerId: run.character.id, attempt: 2, maxAttempts: STREAM_ATTEMPTS }); // a word before the line, shown already, goes
    await timedStep("Reading before it answers", () => readBeforeWriting(run, asked));
    await writeReplyText(run);
}
/** What it wrote, read as a reply: T348: where no reading is offered (any more), a line that asks for it is no part of the reply; alone, it is no reply. */
function takenAsReply(run: ReplyRun, text: string): string {
    const plain = plainMarks(text);
    if (asksWithNoSuchMark(plain)) throw new NoSuchMarkError("asked for a tool with a mark there is none of"); // T346
    if (!run.fewestCalls || run.mayRead) return plain;
    const reply = withoutReadMark(plain);
    if (plain.trim() && !reply.trim()) throw new NoSuchMarkError("asked to read again where nothing more is offered");
    return reply;
}

async function writeReplyText(run: ReplyRun): Promise<void> {
    let completed = false;
    const telemetryRequestId = createLlmTelemetryRequestId();
    let filters = freshStreamFilters(run);
    for (let attempt = 1; attempt <= STREAM_ATTEMPTS; attempt++) {
        run.assistantText = "";
        filters = freshStreamFilters(run);
        try {
            let answeredBy: string | null = null;
            run.searchRefused = null; // T341: of the text written now
            const ask = () => run.speakingModel.streamText({ ...replyStreamRequest(run, () => filters, (next) => { filters = next; }, telemetryRequestId), onModel(id) { answeredBy = id; } }); // T131: the model writing now
            run.assistantText = takenAsReply(run, await answerWithinLimit(run, ask));
            requireReasonOfChoice(run);
            // T230: the first text keeps the id its own call told, also when a rewrite after it comes back empty and it is said as written
            wroteWith(run, run.speakingModel, answeredBy);
            completed = true;
            break;
        } catch (error) {
            if (!await waitedForService(run, error, attempt)) retryReply(run, error, attempt);
        }
    }
    if (!completed || !run.assistantText.trim()) throw new Error("Could not obtain a complete response from the model.");
}

/**
 * T346: one answer; when the AI service refused the request for its size and said how much it takes, asked once more at once (`ask` makes the
 * request again: the input is then made within that, replySystemFor). Nothing of a refused request was written.
 */
async function answerWithinLimit(run: ReplyRun, ask: () => Promise<string>): Promise<string> {
    try { return await ask(); }
    catch (error) {
        const learned = requestTooLarge(error) && replyRoute(run.speakingModel).some((entry) => requestLimit(entry.id) !== null);
        if (!learned || run.signal?.aborted) throw error;
        console.warn(`[RequestSize] ${run.character.name}: the reply is asked for once more, with an input the AI service takes.`);
        return await ask();
    }
}
/**
 * T346: a reply refused for a limit of the AI service that is back within a minute, or because the service is busy: waited for, then asked
 * again (STREAM_ATTEMPTS in all). The board is told until when, and when the wait is over. False: it was not waited for.
 */
async function waitedForService(run: ReplyRun, error: unknown, attempt: number): Promise<boolean> {
    const wait = run.waitsForLimit && attempt < STREAM_ATTEMPTS ? serviceWait(error, attempt) : null;
    if (!wait) return false;
    const waitUntil = new Date(wait.until).toISOString(), retry = { type: "retry", speakerId: run.character.id, attempt: attempt + 1, maxAttempts: STREAM_ATTEMPTS } as const;
    console.warn(`[UsageLimit] ${run.character.name}: ${wait.busy ? "the AI service is busy" : "the AI service's limit of a minute is used up"}; the reply goes on after ${waitUntil} (${attempt + 1}/${STREAM_ATTEMPTS}).`);
    run.onEvent({ ...retry, waitUntil, ...(wait.busy ? { busy: true } : {}) });
    await waitForLimit(run.chatId, wait, run.signal);
    run.onEvent(retry);
    return true;
}

function replyStreamRequest(run: ReplyRun, filters: () => ReplyStreamFilters, setFilters: (next: ReplyStreamFilters) => void, telemetryRequestId: string): Parameters<CharacterDefinition["model"]["streamText"]>[0] {
    const { character, chatId, onEvent, pacing } = run;
    return {
        getApiKey: (provider, configuredEnvName) => getCharacterApiKey(character, provider, configuredEnvName),
        system: run.system,
        ...replySystemOfRoute(run, run.speakingModel), // T131
        messages: run.messages,
        ...(run.images.length ? { images: run.images } : {}),
        allowWebSearch: run.cognition.webSearch,
        onWebSearchRefused(refused) { run.searchRefused = refused; }, // T341
        webSearchLimit: resolveWebSearchLimit(character.config), // T210
        signal: run.signal,
        logLabel: character.name,
        languageContext: llmLanguageContextForChat(chatId),
        telemetry: { characterId: character.id, purpose: "speech", requestId: telemetryRequestId },
        conversationKey: chatId,
        ...reasoningListener(run), // v0.8.19.122
        onText(text) {
            run.assistantText += text;
            const { stream, image, issue } = filters();
            const unmasked = stream ? stream.feed(text) : text;
            const pictured = image && unmasked ? image.feed(unmasked) : unmasked;
            const shown = issue && pictured ? issue.feed(pictured) : pictured;
            if (!isPacedSpeech(pacing) && shown) onEvent({ type: "delta", speakerId: character.id, text: shown });
        },
        onRetry(info) {
            run.assistantText = "";
            setFilters(freshStreamFilters(run));
            onEvent({ type: "retry", speakerId: character.id, attempt: info.attempt, maxAttempts: info.maxAttempts });
        },
    };
}

/**
 * T341: said once for an utterance, as an [ERROR], so that the user finds it in Recent errors and is told by the notice of errors:
 * when the text posted comes from a call the AI service answered only without Web search (run.searchRefused; it goes with the
 * text, as the model that wrote it does). The card's Web search is not changed.
 */
function saySearchRefused(run: ReplyRun): void {
    const refused = run.searchRefused;
    if (!refused) return;
    console.error(
        `[ERROR] [WebSearch] ${run.character.name}: ${refused.modelId} refused the call with Web search (HTTP ${refused.status}: ${refused.said}) and answered the same call without it. ` +
        `This utterance was made without Web search. The API key's plan at the AI service decides whether Web search can be used.`,
    );
}

/** T290: the parts of the reply's prompt by where they come from, as it is now (reply-prompt-sources.ts); asked only when AI Model Activity is told of the call. */
// A69-02: of the view `run` an input was made in (replySystemOfRoute), with `added` the step's section given after it
function replySources(run: ReplyRun, added: string): PromptSource[] {
    const { sections } = run;
    const deliberateNote = run.deliberateNoteAt >= 0 ? sections.durable[run.deliberateNoteAt] ?? null : null;
    const tagged: PromptSource[] = [
        ...[run.identityAmbiguity?.context, run.acquiredIdentityContext].flatMap((text) => (text ? [{ kind: "Identity" as const, text }] : [])),
        ...[deliberateNote, run.deliberationOffer, added].flatMap((text) => (text ? [{ kind: "Deliberation" as const, text }] : [])),
        ...(run.scheduleSource ? [run.scheduleSource] : []),
    ];
    return replyPromptSources({
        timeZone: getUiTimeZone(), now: Date.now(), tagged,
        characterParts: run.characterParts, // made once (prepareRag): its Acquired Identity is not read again
        rag: [run.ragAlways?.text ?? null, sections.guide, sections.ragSearch],
        conversation: [sections.conversation, sections.newest],
        attachment: run.attachmentGiven, lorebook: sections.lorebook,
        recentEpisodic: sections.cognition.find((text) => text !== run.activeGiven) ?? null, activeContext: run.activeGiven,
        unified: { text: sections.unifiedRecall, candidates: run.unifiedBeforeRemoval?.candidates ?? [] },
        complete: { text: sections.completeMemory, excerpts: run.archiveExcerpts },
    });
}

/**
 * v0.8.20.8: it chose not to speak here without the reason it is asked for. Asked again at once (STREAM_ATTEMPTS in all);
 * still without one, the turn fails: a decision is remembered with its own reason, never with none or a made-up one.
 */
class ChoiceWithoutReasonError extends Error {}
/** T346: what it wrote asks for a tool with a mark that nobody reads (direct-reply.ts asksWithNoSuchMark). */
class NoSuchMarkError extends Error {}
function requireReasonOfChoice(run: ReplyRun): void {
    // T209 (A92-03): read from the mark of weight, as the answer is read after (a line before "[[silent]]" gives no reason)
    if (run.directReply && choiceWithoutReason(fromTierMark(run.assistantText))) throw new ChoiceWithoutReasonError("chose not to speak without its reason");
}
/** A reply that has to be made again: a choice without its reason, a mark there is none of, or a stream that ended incomplete. Anything else is thrown. */
function retryReply(run: ReplyRun, error: unknown, attempt: number): void {
    if (error instanceof ChoiceWithoutReasonError) retryChoiceWithoutReason(run, attempt);
    else if (error instanceof NoSuchMarkError) retryNoSuchMark(run, error, attempt);
    else retryIncompleteStream(run, error, attempt);
}
function retryChoiceWithoutReason(run: ReplyRun, attempt: number): void {
    if (attempt >= STREAM_ATTEMPTS) throw new Error(`The model chose not to speak without giving its reason (${STREAM_ATTEMPTS} times); nothing was said or remembered.`);
    console.warn(`[DirectReply] ${run.character.name}: chose not to speak without its reason. Asking again (${attempt + 1}/${STREAM_ATTEMPTS}).`);
    run.onEvent({ type: "retry", speakerId: run.character.id, attempt: attempt + 1, maxAttempts: STREAM_ATTEMPTS });
}

function retryNoSuchMark(run: ReplyRun, error: NoSuchMarkError, attempt: number): void {
    if (attempt >= STREAM_ATTEMPTS) throw error;
    console.warn(`[Stream] ${run.character.name}: ${error.message}. Asking again (${attempt + 1}/${STREAM_ATTEMPTS}).`);
    run.onEvent({ type: "retry", speakerId: run.character.id, attempt: attempt + 1, maxAttempts: STREAM_ATTEMPTS });
}

/** A stream that ended incomplete is generated again at once (STREAM_ATTEMPTS in all); anything else is thrown. */
function retryIncompleteStream(run: ReplyRun, error: unknown, attempt: number): void {
    const retryable = error instanceof IncompleteStreamError || error instanceof IncompleteResponseError;
    if (!retryable || attempt >= STREAM_ATTEMPTS) throw error;
    const reason = error instanceof IncompleteStreamError
        ? "stream ended before a completion marker"
        : `response looked incomplete (${error.reason})`;
    console.warn(
        `[Stream] ${run.character.name}: ${error.modelId} ${reason} after ${error.receivedCharacters} chars. ` +
        `Regenerating immediately (${attempt + 1}/${STREAM_ATTEMPTS}).`,
    );
    run.onEvent({ type: "retry", speakerId: run.character.id, attempt: attempt + 1, maxAttempts: STREAM_ATTEMPTS });
}

/** A 1:1 reply: its control lines read; false when it chose not to speak here now. */
async function settleDirectReply(run: ReplyRun): Promise<boolean> {
    const { directReply, character, chatId } = run;
    if (!directReply) return true;
    const reply = directReply.parse(run.assistantText);
    directReply.result = reply;
    if (reply.problems.length) console.warn(`[DirectReply] ${character.name}: ${reply.problems.join("; ")}`);
    if (reply.silent || reply.elsewhere) {
        // Its own choice not to speak now (remembered by Speech with its own reason); nothing is published.
        // v0.8.15.168: or to speak in another of its chats instead (Speech asks it there next).
        console.log(`[DirectReply] ${character.name}: chose not to speak in ${chatId}${reply.elsewhere ? ` (rather in ${reply.elsewhere.chatId})` : ""}`);
        await logChatProcessEvent(chatId, {
            type: "generation.silent", occurredAt: new Date().toISOString(), turnId: run.trace?.turnId,
            generationId: run.generationId, speakerId: character.id, speakerName: character.name, data: { processingStartedAt: run.processingStartedAt },
        });
        run.onEvent({ type: "cancel", speakerId: character.id, generationId: run.generationId, reason: "withheld" });
        return false;
    }
    run.assistantText = reply.utterance;
    return true;
}

/**
 * v0.8.15.170: the images it drew or edited (image-edit.ts) become attachments of the utterance; the blocks leave the text.
 * v0.8.17.5 (B): made here, before the utterance is typed or sent, so that a picture that could not be
 * made is known in time: the Character writes the utterance once more knowing what failed (it does not say a picture is there
 * that is not), and its memory keeps that the picture was not attached (recorded right after the utterance).
 */
async function makeReplyImages(run: ReplyRun): Promise<void> {
    if (!run.makesImages) return;
    const { character } = run;
    if (!CHARACTERS[character.id]) throw new Error("Character disappeared during generation; utterance cannot be recorded.");
    const seen: ModelImageInput[] = []; // v0.8.20.2: the pictures as they are placed, for the Character to look at before posting
    const written = run.assistantText; // v0.8.20.4: with its blocks (ownFaceBesidePictures)
    const made = await makeImages(run.chatId, character.id, character.name, run.generationId, run.assistantText, run.given, seeingIo(run.io, seen), run.imageKeeping);
    run.made = made;
    run.assistantText = await afterImagesMade(run, made, seen, written); // v0.8.20.2
}

/** 0.9.7 (T212): the utterance without its reports (what is typed and said). */
function withoutIssueBlocks(run: ReplyRun, text: string): string { return run.writesIssues ? splitIssueReports(text).text : text; }
/**
 * 0.9.7 (T212): the reports it wrote leave the utterance and are placed in Akane Chat as files of the message (issue-report.ts).
 * A report that could not be placed stays in the utterance as its words (nothing it wrote is lost: R27). T53: which are placed,
 * and as what (a comment only from a Character that writes on Yaori's GitHub; its posts with the Synthetic's line): postsToPlace.
 */
async function placeIssueReports(run: ReplyRun): Promise<void> {
    if (!run.writesIssues) return;
    const { text, reports } = splitIssueReports(run.assistantText);
    if (!reports.length) return;
    const { place, keep } = postsToPlace(reports, run.writesGithub); // T53
    const unplaced = [...keep];
    for (const { report, fileText } of place) {
        try { run.issueFiles.push(await run.io.uploadAttachment!(run.chatId, ISSUE_REPORT_FILE, ISSUE_REPORT_MIME, Buffer.from(fileText, "utf8"))); run.issueReports.push(report); }
        catch (error) {
            console.error(`[Issue report] ${run.character.name}: the report could not be placed; it stays in the utterance: ${error instanceof Error ? error.message : String(error)}`);
            unplaced.push(issueReportFileText(report).trim());
        }
    }
    run.assistantText = (text ? [text, ...unplaced] : unplaced).join("\n\n");
}
/** v0.8.15.170 and 0.9.7 (T212): the files of the utterance: the pictures made, then the reports of Yaori's errors. */
function utteranceFiles(run: ReplyRun): { attachments?: AttachmentRef[] } {
    const files = run.made ? [...run.made.attachments, ...run.issueFiles] : run.issueFiles;
    return files.length ? { attachments: files } : {};
}

/**
 * v0.8.20.4 (a Character had never seen its own face): when a picture it drew of itself (`generate face`) was made, its own face
 * is given beside the pictures it looks at before posting, to see them next to how it looks: the image and the sentence saying so;
 * nothing when no such picture was made, or its face cannot be read.
 */
function ownFaceBesidePictures(run: ReplyRun, text: string, seen: readonly ModelImageInput[]): { images: ModelImageInput[]; sentence: string } {
    const none = { images: [], sentence: "" };
    try {
        const drawn = splitImageBlocks(text).blocks.filter((block) => block.generate?.face).map((block) => block.name);
        if (!seen.some((image) => drawn.includes(image.filename))) return none;
        const face = ownFaceLoaded(run.character.id);
        return { images: [{ mimeType: "image/png", dataBase64: face.image!.dataBase64, filename: face.ref.name, original: face.image!.original, width: face.image!.width, height: face.image!.height }],
            sentence: "The image just before them is your own face, the picture you are shown as in the chat (it was given to your image model for the picture of yourself).\n" };
    } catch { return none; }
}

/** v0.8.20.2: the reply's io, keeping each picture it places (its PNG bytes and size, from the PNG's header) in `seen`. */
function seeingIo(io: CharacterReplyIo, seen: ModelImageInput[]): CharacterReplyIo {
    return { ...io, uploadAttachment: async (chatId, name, mimeType, bytes) => {
        const ref = await io.uploadAttachment!(chatId, name, mimeType, bytes);
        seen.push({ mimeType: "image/png", dataBase64: bytes.toString("base64"), filename: name, original: bytes, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) });
        return ref;
    } };
}

/**
 * v0.8.20.2 (a Character could not see a picture it was posting until it was posted, and said it did not know what it had posted):
 * the pictures made are looked at before they are posted, and the utterance is written once more with them in view (with what
 * could not be made, when some could not); with no picture made, the failures' rewrite as before (v0.8.17.5).
 */
async function afterImagesMade(run: ReplyRun, made: Awaited<ReturnType<typeof makeImages>>, seen: readonly ModelImageInput[], written: string): Promise<string> {
    if (seen.length && runSeesImages(run)) return lookBeforePosting(run, made, seen, ownFaceBesidePictures(run, written, seen)); // a model that sees images (models.json vision)
    if (made.failures.length) return rewriteAfterImageFailures(run, made.text, made.failures);
    return made.text;
}

/**
 * v0.8.20.2: the instruction for writing the utterance once more with the pictures made in view (the last images given with it, in
 * this order), before they are posted; what could not be made is said too. What to say of them is the Character's own choice.
 */
export function lookBeforePostingInstruction(text: string, names: readonly string[], failures: readonly ImageFailure[], faceSentence: string): string {
    const made = names.map((name) => `- ${promptField(name, Number.POSITIVE_INFINITY)}`).join("\n"); // v0.8.23.4: whole (was cut at 300 characters)
    const failed = failures.length ? `These could not be made, so they will not be attached:\n${failures.map(imageFailureLine).join("\n")}\n` : "";
    return `[Not a participant utterance]\nThe picture(s) you wrote into your utterance came out as the last ${names.length} image(s) given with this message, in this order; they are not posted yet:\n${made}\n${faceSentence}${failed}`
        + `Look at them, and write your utterance once more as you post them, for the conversation as it is. Do not write image blocks this time. Output only the utterance.\n\nYour utterance without the pictures:\n${dataBlock("utterance-without-pictures", text)}`;
}

async function lookBeforePosting(run: ReplyRun, made: Awaited<ReturnType<typeof makeImages>>, seen: readonly ModelImageInput[], face: { images: ModelImageInput[]; sentence: string }): Promise<string> {
    const { character, chatId, directReply } = run;
    const instruction = lookBeforePostingInstruction(made.text, seen.map((image) => image.filename), made.failures, face.sentence);
    let answeredBy: string | null = null;
    const again = await character.model.streamText({
        getApiKey: (provider, configuredEnvName) => getCharacterApiKey(character, provider, configuredEnvName),
        system: run.system, ...replySystemOfRoute(run), messages: [{ role: "user", content: rewritePromptContent(run.messages[0]!.content, instruction, Boolean(directReply)) }],
        allowWebSearch: false, signal: run.signal, logLabel: character.name,
        images: [...run.images, ...face.images, ...seen], // v0.8.20.4: its own face before a picture of itself
        languageContext: llmLanguageContextForChat(chatId),
        telemetry: { characterId: character.id, purpose: "speech", requestId: createLlmTelemetryRequestId() },
        conversationKey: chatId,
        onText() {}, onRetry() {}, onModel(id) { answeredBy = id; }, // T230
    });
    // a 1:1 reply keeps the actions already chosen; control lines and image blocks in the rewrite are left out (as rewriteAfterImageFailures)
    const cleaned = stripImageBlocksLoosely((directReply ? directReply.parse(again).utterance : again) ?? "");
    if (!cleaned.trim()) {
        console.warn(`[Image] ${character.name}: the utterance could not be written again after looking at its picture(s); it is said as first written`);
        return made.text;
    }
    wroteWith(run, character.model, answeredBy);
    console.log(`[Image] ${character.name}: looked at ${seen.length} picture(s) before posting${made.failures.length ? ` (${made.failures.length} could not be made)` : ""}; the utterance was written again`);
    return cleaned;
}

async function rewriteAfterImageFailures(run: ReplyRun, text: string, failures: readonly ImageFailure[]): Promise<string> {
    const { character, chatId, directReply } = run;
    let answeredBy: string | null = null;
    const again = await character.model.streamText({
        getApiKey: (provider, configuredEnvName) => getCharacterApiKey(character, provider, configuredEnvName),
        system: run.system, ...replySystemOfRoute(run), messages: [{ role: "user", content: rewritePromptContent(run.messages[0]!.content, imageFailureRewriteInstruction(text, failures), Boolean(directReply)) }],
        allowWebSearch: false, signal: run.signal, logLabel: character.name,
        ...(run.images.length ? { images: run.images } : {}), // v0.8.19.59 (the utterance after a rewrite had not seen the picture)
        languageContext: llmLanguageContextForChat(chatId),
        telemetry: { characterId: character.id, purpose: "speech", requestId: createLlmTelemetryRequestId() },
        conversationKey: chatId,
        onText() {}, onRetry() {}, onModel(id) { answeredBy = id; }, // T230
    });
    // a 1:1 reply keeps the actions already chosen; control lines in the rewrite are left out; image blocks too (one attempt only)
    const utterance = directReply ? directReply.parse(again).utterance : again;
    const cleaned = stripImageBlocksLoosely(utterance ?? "");
    if (!cleaned.trim()) {
        console.warn(`[Image] ${character.name}: the utterance could not be written again after a picture failed; it is said without the picture`);
        return text;
    }
    wroteWith(run, character.model, answeredBy);
    console.log(`[Image] ${character.name}: ${failures.length} picture(s) could not be made; the utterance was written again knowing it`);
    return cleaned;
}

function addArchiveFooter(run: ReplyRun): void {
    const { character } = run;
    const archiveFooter = semanticArchiveFooter(run.speechKnowledge, run.assistantText);
    if (archiveFooter) {
        run.assistantText += archiveFooter;
        if (!isPacedSpeech(run.pacing)) run.onEvent({ type: "delta", speakerId: character.id, text: archiveFooter });
    }
    // T131: the model that wrote the reply (the Aux model, the AI model, the deliberation model); T230: a rewrite after the pictures
    // keeps the id its own call told (writtenById), not the model's last used id read again after the upload of the issue reports
    wroteWith(run, run.writtenBy ?? character.model, run.writtenById);
}

/**
 * The model that wrote the text to be posted, and its id as the reply records it (the one that answered, when it fell back).
 * 0.9.12.8 (T224, the audit's A1071-01): a rewrite (after its pictures, or as the conversation moved on while it was typed) is
 * written by the AI model: the reply records that model once its text is the one posted (not when the first text stays).
 */
function wroteWith(run: ReplyRun, model: CharacterDefinition["model"], answeredBy?: string | null): void {
    run.writtenBy = model;
    run.writtenById = answeredBy ?? null;
    // 0.9.24.2 (T230, the audit's A128-02): a rewrite gives the id its own call told (onModel); lastUsedModelId is the last call's
    // of the model, and another chat of the same Character may have called it since
    run.generationModelId = answeredBy ?? (model instanceof ConfiguredFallbackModel ? (model.lastUsedModelId ?? model.id) : model.id);
}

/** A reply typed at a person's pace: what it shows, what it has typed, and what it decided on reading the chat meanwhile. */
type ReplyTyping = {
    edit: number;
    shownCount: number;
    judgment: DraftJudgment | null;
    /** T174: the fixed or new text, asked for as soon as it decided to revise or rewrite (typing goes on meanwhile). */
    rewrite: DraftRewrite | null;
    watching: boolean;
    readonly reconsiderable: boolean;
    readonly typingStop: AbortController;
    readonly typingSignal: AbortSignal;
    readonly draft: string;
    readonly show: (frame: SpeechFrame) => void;
    readonly assertActive: () => void;
    readonly typed: (text: string) => string;
};

function startTyping(run: ReplyRun): ReplyTyping {
    const { character, chatId, pacing, signal } = run;
    const typingStop = new AbortController();
    const typing: ReplyTyping = {
        edit: 0, shownCount: 0, judgment: null, rewrite: null,
        // v0.8.13.56: a person typing a reply glances at the chat. When someone says something
        // meanwhile, it reads that and its draft, and decides once (keeps typing while it reads): keep, revise,
        // rewrite or withhold. A direct local reply (no Speech Intent) is typed as before.
        // T348: nor are words that are there already (run.trace.words): what is said meanwhile gets its own reply.
        reconsiderable: Boolean(run.trace?.speechIntentId) && !run.trace?.words,
        watching: Boolean(run.trace?.speechIntentId) && !run.trace?.words,
        typingStop,
        typingSignal: AbortSignal.any([...(signal ? [signal] : []), typingStop.signal, typingHurry.signal]),
        draft: run.assistantText,
        show: (frame: SpeechFrame) => {
            const shown = { ...frame, edit: typing.edit };
            typing.shownCount = frame.revealed;
            run.onEvent({ type: "presentation", speakerId: character.id, speakerName: character.name,
                generationId: run.generationId, timestamp: run.processingStartedAt, mode: pacing.mode, ...shown });
        },
        // v0.8.15.8: the Character still exists and is still in the chat. A reloaded definition (its settings or card
        // saved from Akane Chat while it types, its producer's new name) is the same Character: the reply is finished.
        // Before, any reload during typing dropped the reply with an error.
        assertActive: () => {
            if (!CHATS[chatId]?.participantIds.includes(character.id) || !CHARACTERS[character.id]) {
                throw new Error("Speech destination or character changed during typing; draft was not committed.");
            }
        },
        // v0.8.17.4 (a Human-paced Character typed its image block, [[image …]] … [[/image]], and the picture appeared only
        // when it finished; that gimmick is odd): what is typed is the utterance without its image blocks, as the unpaced stream shows
        // it (ImageBlockStreamFilter). The blocks are work, run when the utterance is sent; the picture comes with the message.
        typed: (text: string): string => withoutIssueBlocks(run, run.makesImages ? stripImageBlocksLoosely(text) : text), // 0.9.7 (T212)
    };
    return typing;
}

/** One look at the chat while typing: newer messages start the one reconsideration; true when there were any. */
async function glanceWhileTyping(run: ReplyRun, typing: ReplyTyping): Promise<boolean> {
    const { character, chatId, signal } = run;
    const latest = await givenChatHistory(run.io, chatId);
    const newer = draftSupersededBy(latest, run.triggerMessageId, character.id);
    if (newer.length) {
        typing.judgment ??= reconsiderDraft({ characterId: character.id, chatId, history: latest, newer, draft: typing.draft, signal, bySpeakingModel: Boolean(run.directReply), lorebook: run.chatLorebook })
            .then((decision) => { actOnJudgment(run, typing, decision.action, newer); return { decision, newer, latest }; });
    }
    return newer.length > 0;
}

/**
 * T174 (a Human-type Character's typing stopped and stood still while its reply was rewritten: from the decision until the AI model
 * had written past what was on the screen): withheld, the typing stops at once. Fixed or written anew, the new text is asked for
 * now and the draft is typed on; the typing stops for the new text only when it no longer shows what is on the screen, or goes
 * past it (retypeAsWritten goes on from there).
 */
function actOnJudgment(run: ReplyRun, typing: ReplyTyping, action: DraftReconsideration["action"], newer: readonly StoredMessage[]): void {
    if (action === "withhold") { typing.typingStop.abort(); return; }
    if (action !== "revise" && action !== "rewrite") return;
    const stream = new RewriteStream();
    run.rewriteSearchRefused = null; // T341: of the rewrite begun now
    const written = rewriteDraft(run, action, newer, typing.draft, stream).finally(() => stream.end());
    written.catch(() => undefined); // its failure is the reply's (awaited in retypeAsWritten)
    typing.rewrite = { stream, written };
    void typeDraftUntilRewriteDeparts(typing, stream);
}

async function typeDraftUntilRewriteDeparts(typing: ReplyTyping, stream: RewriteStream): Promise<void> {
    const shownRaw = typing.typed(typing.draft);
    while (!typing.typingStop.signal.aborted) {
        const next = typing.typed(stream.text);
        if (stream.ended || (next && next !== shownRaw && diverged(shownRaw, typing.shownCount, next))) { typing.typingStop.abort(); return; }
        await stream.more();
    }
}

async function watchWhileTyping(run: ReplyRun, typing: ReplyTyping): Promise<void> {
    while (typing.watching && !typing.judgment && !run.signal?.aborted) {
        try { if (await glanceWhileTyping(run, typing)) break; } catch (error) { detailedReconsiderationNote(run.character.name, error); }
        await sleep(DRAFT_WATCH_MS);
    }
}

/** false when it withheld the reply after reading the chat. */
async function typeReply(run: ReplyRun): Promise<boolean> {
    const { character, pacing } = run;
    console.log(`[SpeechPacing] ${character.name}: ${pacing.mode} ${pacing.intervalMs}ms/grapheme`);
    const typing = startTyping(run);
    const watcher = typing.reconsiderable ? watchWhileTyping(run, typing) : null;
    const hurried = await typeDraft(run, typing);
    typing.watching = false;
    await watcher;
    // Before sending: one last look, if nothing has been read yet (not when it is being stopped: it sends as typed).
    if (!hurried && typing.reconsiderable && !typing.judgment) await glanceWhileTyping(run, typing).catch((error: unknown) => detailedReconsiderationNote(character.name, error));
    const reconsidered = hurried ? null : typing.judgment;
    return reconsidered ? await applyReconsideration(run, typing, await reconsidered) : true;
}

/**
 * Types the draft until it is typed whole, or stopped (withheld, or a rewrite that departs from it: actOnJudgment); true when it
 * was asked to stop meanwhile (T174: out of typeReply, R24).
 */
async function typeDraft(run: ReplyRun, typing: ReplyTyping): Promise<boolean> {
    const { character, pacing, signal } = run;
    try { await revealSpeech(typing.typed(typing.draft), pacing, typing.show, { signal: typing.typingSignal, assertActive: typing.assertActive }); }
    catch (error) {
        const hurriedNow = typingHurry.signal.aborted && !typing.typingStop.signal.aborted && !signal?.aborted;
        if (!hurriedNow && (!typing.typingStop.signal.aborted || signal?.aborted)) throw error;
    }
    typing.typingStop.abort(); // T174: the draft is typed no further (a rewrite asked for meanwhile is waited for after it)
    // v0.8.13.61: asked to stop while typing, the Character puts the rest of its finished
    // reply on the screen at once and sends it, instead of making the stop wait until it has typed it all.
    const hurried = typingHurry.signal.aborted && !signal?.aborted;
    if (hurried) {
        console.log(`[SpeechPacing] ${character.name}: stopping; the rest of the reply is shown at once and sent`);
        await revealSpeech(typing.typed(typing.draft), { mode: pacing.mode, intervalMs: 0 }, typing.show, { assertActive: typing.assertActive });
    }
    return hurried;
}

async function applyReconsideration(run: ReplyRun, typing: ReplyTyping, { decision, newer, latest }: Awaited<DraftJudgment>): Promise<boolean> {
    const { character, chatId, pacing, signal, directReply } = run;
    console.log(`[SpeechIntent] ${character.name}: reconsidered the reply being typed after ${newer.length} new message(s): ${decision.action}`);
    if (decision.action !== "keep") run.readWhileTyping = latest.at(-1)?.id; // T126: those messages are answered by this reply
    await logChatProcessEvent(chatId, {
        type: "generation.reconsidered", occurredAt: new Date().toISOString(), turnId: run.trace?.turnId,
        generationId: run.generationId, speakerId: character.id, speakerName: character.name,
        data: { processingStartedAt: run.processingStartedAt, action: decision.action, newerMessageIds: newer.map((message) => message.id) },
    });
    if (decision.action === "withhold") {
        // A 1:1 reply: what it read before deciding is considered (not answered again by itself).
        if (directReply) directReply.readUpTo = latest.at(-1)?.id;
        typing.edit++;
        await eraseSpeech(typing.typed(typing.draft), typing.shownCount, 0, pacing, typing.show, { signal });
        // T132: recorded as the reply's writer (the unit in front when it began: run.persona)
        await recordUnspoken({ characterId: character.id, persona: run.persona, chatId, kind: "withdrawn",
            reason: decision.reason ?? null, history: latest })
            .catch((error: unknown) => console.error(`[SpeechRestraint] ${character.name}: could not be remembered: ${String(error)}`));
        run.onEvent({ type: "cancel", speakerId: character.id, generationId: run.generationId, reason: "withheld" });
        return false;
    }
    if (decision.action === "revise" || decision.action === "rewrite") {
        run.assistantText = await retypeAsWritten(run, typing); // T124: typed as it is written
        await placeIssueReports(run); // 0.9.7 (T212): a report written in the rewrite is placed too (the draft's already are: R27)
        wroteWith(run, run.character.model, run.rewrittenBy); // 0.9.12.8 (T224): the rewrite is what is posted (not when the draft is sent at once, hurried)
        run.searchRefused = run.rewriteSearchRefused; // T341
    }
    return true;
}

/** From what is shown (shownRaw, typing.shownCount of it) to `next`: what differs taken back, the rest typed. */
async function retypeFrom(run: ReplyRun, typing: ReplyTyping, shownRaw: string, next: string): Promise<void> {
    const keep = sharedRevealedPrefix(shownRaw, typing.shownCount, next);
    await eraseSpeech(shownRaw, typing.shownCount, keep, run.pacing, typing.show, { signal: run.signal });
    await revealSpeech(next, run.pacing, typing.show, { signal: run.signal, assertActive: typing.assertActive, startAt: keep });
}

/** T124: the text of a rewrite as the AI model writes it (its deltas; a retry of the call starts it again). */
class RewriteStream {
    text = "";
    ended = false;
    /** T174: everyone waiting (the typing of the draft and the retyping can both wait for it). */
    private wakes: Array<() => void> = [];
    add(delta: string): void { this.text += delta; this.notify(); }
    restart(): void { this.text = ""; this.notify(); }
    end(): void { this.ended = true; this.notify(); }
    /** Resolves when more text came, or the rewrite ended. */
    more(): Promise<void> { return this.ended ? Promise.resolve() : new Promise((resolve) => { this.wakes.push(resolve); }); }
    private notify(): void { const wakes = this.wakes; this.wakes = []; for (const wake of wakes) wake(); }
}
/** T174: a rewrite asked for while the draft is typed: its text as it comes, and the whole of it. */
type DraftRewrite = { readonly stream: RewriteStream; readonly written: Promise<string> };

/**
 * T124 (typing stopped for tens of seconds while the reply was rewritten after newer messages): the rewrite is typed as it is
 * written. What it keeps of the draft stays on the screen; from where they differ, the draft is taken back and the new text typed
 * as it comes. When it is written whole, what was typed from a part (Markdown not yet closed, a retried call) is set right.
 */
async function retypeAsWritten(run: ReplyRun, typing: ReplyTyping): Promise<string> {
    const { stream, written } = typing.rewrite!; // T174: asked for when it decided (actOnJudgment)
    typing.edit++;
    let shownRaw = typing.typed(typing.draft);
    for (;;) {
        const next = typing.typed(stream.text);
        if (next && next !== shownRaw && diverged(shownRaw, typing.shownCount, next)) {
            await retypeFrom(run, typing, shownRaw, next);
            shownRaw = next;
            continue;
        }
        if (stream.ended) break;
        await stream.more();
    }
    const rewritten = await written;
    await retypeFrom(run, typing, shownRaw, typing.typed(rewritten));
    return rewritten;
}

/** The new text no longer shows what is on the screen, or goes past it: typing goes on from the new text (else the draft stays shown). */
function diverged(shownRaw: string, shownCount: number, next: string): boolean {
    const length = [...speechFrames(next)].length;
    return length > shownCount || sharedRevealedPrefix(shownRaw, shownCount, next) < length;
}

async function rewriteDraft(run: ReplyRun, kind: "revise" | "rewrite", newer: readonly StoredMessage[], draft: string, stream?: RewriteStream): Promise<string> {
    const { character, chatId, directReply } = run;
    const said = buildCognitionConversationContext(newer, character.id, run.profile, "", 4000).content ?? "";
    let filter = directReply ? new DirectReplyStreamFilter() : null;
    const instruction = kind === "revise"
        ? `[Not a participant utterance]\nWhile you were typing the reply below, the conversation moved on (the new messages follow). Part of it no longer fits. Fix your draft only as much as needed, keeping what still fits, and output only the fixed utterance.\n\nNew messages:\n${said}\n\nYour unsent draft:\n${dataBlock("unsent-draft", draft)}`
        : `[Not a participant utterance]\nWhile you were typing a reply, the conversation moved on (the new messages follow) and your draft no longer fits. Write your utterance anew for the conversation as it is now, and output only the utterance.\n\nNew messages:\n${said}`;
    run.rewrittenBy = null;
    const text = await character.model.streamText({
        getApiKey: (provider, configuredEnvName) => getCharacterApiKey(character, provider, configuredEnvName),
        system: run.system, ...replySystemOfRoute(run), messages: [{ role: "user", content: rewritePromptContent(run.messages[0]!.content, instruction, Boolean(directReply)) }],
        allowWebSearch: run.cognition.webSearch, signal: run.signal, logLabel: character.name,
        ...(run.images.length ? { images: run.images } : {}), // v0.8.19.59 (a draft rewritten after another's utterance had not seen the picture)
        webSearchLimit: resolveWebSearchLimit(character.config), // T210
        languageContext: llmLanguageContextForChat(chatId),
        telemetry: { characterId: character.id, purpose: "speech", requestId: createLlmTelemetryRequestId() },
        conversationKey: chatId,
        // T124: typed as it is written (a 1:1 reply's control lines never: DirectReplyStreamFilter, as its first writing)
        onText(delta) { stream?.add(filter ? filter.feed(delta) : delta); },
        onRetry() { filter = directReply ? new DirectReplyStreamFilter() : null; stream?.restart(); },
        onModel(id) { run.rewrittenBy = id; }, // T230: recorded when the rewrite is the text posted (applyReconsideration)
        onWebSearchRefused(refused) { run.rewriteSearchRefused = refused; }, // T341: the same
    });
    if (!text.trim()) throw new Error("The reply could not be written again after the conversation moved on.");
    // A rewritten 1:1 reply keeps the actions already chosen; control lines in it are left out.
    if (directReply) {
        const again = directReply.parse(text);
        if (!again.utterance) throw new Error("The reply could not be written again after the conversation moved on.");
        const footer = semanticArchiveFooter(run.speechKnowledge, again.utterance);
        return footer ? again.utterance + footer : again.utterance;
    }
    const footer = semanticArchiveFooter(run.speechKnowledge, text);
    return footer ? text + footer : text;
}

/**
 * A completed utterance is first a Character fact. Akane Chat publication is a separate external fact: data/chats remembers "I
 * said this" even when the bulletin board is offline, rejects the post, or has not confirmed it yet. What the bulletin board
 * shows is the bulletin board's own record (v0.8.13.58: the Character keeps no copy of it).
 */
async function publishReply(run: ReplyRun): Promise<boolean> {
    return await publicationQueue.enqueue(run.chatId, async () => {
        const { stored, utteredAt } = await storeUtterance(run);
        const turnId = run.trace?.turnId ?? randomUUID();
        await logChatProcessEvent(run.chatId, {
            type: "message.uttered", occurredAt: utteredAt, turnId,
            generationId: run.generationId, messageId: stored.id, triggerMessageId: run.triggerMessageId, speakerId: run.character.id, speakerName: run.character.name,
            data: { processingStartedAt: run.processingStartedAt, utteredAt, modelId: run.generationModelId },
        });
        await requestPublication(run, stored, utteredAt, turnId);
        run.onEvent({ type: "end", speakerId: run.character.id, timestamp: utteredAt, generationId: run.generationId,
            ...(isPacedSpeech(run.pacing) ? { content: run.assistantText } : {}) });
        run.publishedAtMs = Date.now(); // T126
        return true;
    }) ?? false;
}

async function storeUtterance(run: ReplyRun): Promise<{ stored: Awaited<ReturnType<typeof appendMessage>>; utteredAt: string }> {
    const { character, made, trace } = run;
    if (!CHARACTERS[character.id]) throw new Error("Character disappeared during generation; utterance cannot be recorded.");
    // v0.8.17.5: the pictures were made before the utterance was typed (above); a block left in a rewritten draft is not run.
    if (made) run.assistantText = stripImageBlocksLoosely(run.assistantText);
    const utteredAt = new Date().toISOString();
    // 0.9.7 (T212): its own record keeps the reports it placed as it wrote them (utteranceWithReports); Akane Chat gets the utterance
    const stored = await appendMessage(run.chatId, character.id, utteranceWithReports(run.assistantText, run.issueReports), utteredAt, {
        speakerName: character.name,
        processingStartedAt: run.processingStartedAt,
        turnId: trace?.turnId,
        generationId: run.generationId,
        selectorRunId: trace?.selectorRunId,
        modelId: run.generationModelId,
        speechIntentId: trace?.speechIntentId,
        personaId: run.persona.personaId, // T132 (A48-02): the persona that wrote it (undefined: the card's own), not the one in front now
        ...utteranceFiles(run), // 0.9.7 (T212): with its reports
    });
    if (run.directReply) run.directReply.uttered = { id: stored.id, timestamp: stored.timestamp, ...run.persona }; // T132: what it did goes to its writer's memory
    // v0.8.17.5: the pictures that could not be made, remembered right after the utterance (what it did, not only what it said)
    if (made?.failures.length) await recordActed({ chatId: run.chatId, reply: { id: stored.id, timestamp: stored.timestamp, personaId: stored.personaId }, deeds: imageFailureDeeds(made.failures) })
        .catch((error: unknown) => console.error(`[Image] ${character.name}: that a picture could not be made was not remembered: ${error instanceof Error ? error.message : String(error)}`));
    await rememberDeliberation(run, stored); // v0.8.19.115
    rememberRecalled(run, stored); // v0.8.19.230
    saySearchRefused(run); // T341
    return { stored, utteredAt };
}

/**
 * v0.8.19.230 (stage 3a: what was recalled is recorded): what was in front of the Character when it replied (the long-term memories
 * of Unified Recall and Active Context, the Claims given, what it tried to remember itself and found), with the reply and the
 * message it answered, kept for the 3:00 judgement (recall-firing.ts).
 */
function rememberRecalled(run: ReplyRun, stored: { id: string; timestamp: string }): void {
    recordRecallTrace(run.character.id, recallTraceOf({
        replyId: stored.id, chatId: run.chatId, utteredAt: stored.timestamp, reply: run.assistantText,
        answered: answeredMessage(run),
        longMemories: run.unifiedBeforeRemoval?.longMemories ?? [],
        activeIds: run.shownByActiveContext, activeTexts: run.cognitionSnapshot?.activeLongMemoryTexts ?? {},
        claims: run.speechKnowledge?.claims ?? [],
        deliberate: run.deliberate?.results ?? [],
        recent: run.history.slice(-12), characterId: run.character.id, // v0.8.19.236: who was there
    }));
    recordViewMix(run.character.id, { replyId: stored.id, chatId: run.chatId, utteredAt: stored.timestamp }, run.viewMix); // v0.8.20.3
    recordExpectation(run.character.id, { replyId: stored.id, chatId: run.chatId, utteredAt: stored.timestamp }, run.expectNow, run.situationNow); // T27
}

async function requestPublication(run: ReplyRun, stored: { id: string }, utteredAt: string, turnId: string): Promise<void> {
    const { character, chatId, trace } = run;
    const event = { turnId, generationId: run.generationId, messageId: stored.id, triggerMessageId: run.triggerMessageId, speakerId: character.id, speakerName: character.name };
    try {
        await run.io.commit({
            chatId, turnId, generationId: run.generationId, speakerId: character.id, speakerName: character.name,
            processingStartedAt: run.processingStartedAt, ...(trace?.speechIntentId ? { speechIntentId: trace.speechIntentId } : {}),
            modelId: run.generationModelId, content: run.assistantText,
            ...utteranceFiles(run), // v0.8.15.170; 0.9.7 (T212): with its reports
            ...deliberatedCommit(run), // v0.8.19.115
        });
        await logChatProcessEvent(chatId, {
            type: "speech.commit.requested", occurredAt: new Date().toISOString(), ...event,
            data: { processingStartedAt: run.processingStartedAt, utteredAt, modelId: run.generationModelId },
        });
    } catch (error) {
        const publicationError = error instanceof Error ? error.message : String(error);
        console.warn(`[IndependentCharacterIF] Character utterance remembered locally; publication request unavailable: ${publicationError}`);
        await logChatProcessEvent(chatId, {
            type: "speech.commit.unavailable", occurredAt: new Date().toISOString(), ...event,
            data: { processingStartedAt: run.processingStartedAt, utteredAt, modelId: run.generationModelId, error: publicationError },
        });
    }
}

/** T346: the limit of use, or the busy AI service, that failed the reply, for the board's own words. */
function failureTold(error: unknown): { limit?: { span: "minute" | "day"; until: string; service: string }; busy?: true; tooLarge?: true } {
    const limit = usageLimitOf(error);
    if (limit) return { limit: { ...limit, until: new Date(limit.until).toISOString() } };
    if (serviceBusy(error)) return { busy: true };
    return requestTooLarge(error) ? { tooLarge: true } : {};
}

async function replyFailed(run: ReplyRun, error: unknown): Promise<boolean> {
    const { character, chatId, generationId } = run;
    if (isAbortError(error) || run.signal?.aborted) {
        run.onEvent({ type: "cancel", speakerId: character.id, generationId });
        return false;
    }
    const message = error instanceof Error ? error.message : String(error);
    await logChatProcessEvent(chatId, {
        type: "generation.error",
        occurredAt: new Date().toISOString(),
        turnId: run.trace?.turnId,
        selectorRunId: run.trace?.selectorRunId,
        generationId,
        speakerId: character.id,
        speakerName: character.name,
        data: { processingStartedAt: run.processingStartedAt, error: message },
    });
    const refused = isPolicyError(error);
    if (refused) {
        // v0.8.15.139: not a gap in its memory; it held back what it was about to say (speech-restraint.ts).
        // T132: recorded as the reply's writer (the unit in front when it began: run.persona)
        await recordUnspoken({ characterId: character.id, persona: run.persona, chatId, kind: "refused",
            reason: heldBackReason(llmLanguageContextForChat(chatId).conversationLanguage), history: run.given })
            .catch((recordError: unknown) => console.error(`[SpeechRestraint] ${character.name}: could not be remembered: ${String(recordError)}`));
    }
    // the chat does not show `message`: it says the reason is in Recent errors, so it is there (a route's failure and a refusal are written where they happen)
    else if (!(error instanceof RouteFailedError)) console.error(`[Reply] ${character.name}: ${message}`);
    run.onEvent({ type: "error", speakerId: character.id, speakerName: character.name, message, generationId,
        ...(refused ? { refused: true } : {}), ...failureTold(error) });
    return false;
}

const speeches = new WeakMap<CognitionLaneCoordinator, Speech>();
let activeSpeech: Speech | null = null;
/** T301: the Character is answering a wake or speaking now (presence.ts replying). */
export function speechBusy(): boolean { return activeSpeech?.busy() ?? false; }
let typingHurry = new AbortController();
let independentCharacterEventNotifier: ((chatId: ChatId, event: StreamEvent) => void) | undefined;
let canonicalAttachmentLoader: ((chatId: ChatId, ref: AttachmentRef) => Promise<LoadedAttachment>) | undefined;

/**
 * v0.8.10.6: what recognition (recall and Active Context) needs to know about a turn on the Akane Chat path, as it
 * always did on the old local path: who the current USER is, and the files attached to the latest USER message.
 * A file that cannot be fetched only leaves that context out; recognition still runs.
 */
async function canonicalLaneContext(chatId: ChatId, history: readonly StoredMessage[]): Promise<{ recallPurpose: string | null; externalAttentionContext: string | null }> {
    const ambiguity = detectUserIdentityAmbiguity(history);
    const recallPurpose = [currentUserRecallHint(chatId, currentInputParticipant(history, undefined, CHATS[chatId])), ambiguity?.recallHint].filter(Boolean).join("\n") || null;
    // Only for the USER message itself (as on the old path), so the same files are not fetched again for every reply.
    const latest = history.at(-1);
    // v0.8.15.67: in a venue's thread the latest message of anyone else (there is no USER there).
    const refs = latest && (latest.userId || (isVenueChatId(chatId) && !CHARACTERS[latest.speakerId])) ? latest.attachments ?? [] : [];
    let externalAttentionContext: string | null = null;
    if (refs.length && canonicalAttachmentLoader) {
        // v0.8.15.68 (GPT's finding): each file on its own — one that cannot be read (an unsupported kind, say) is left
        // out and logged, the others still reach recognition (before, one failure dropped them all).
        const loaded = (await Promise.all(refs.map((ref) => canonicalAttachmentLoader!(chatId, ref).catch((error: unknown) => {
            console.warn(`[Attachment] ${ref.name}: recognition continues without it: ${error instanceof Error ? error.message : String(error)}`);
            return null;
        })))).filter((item): item is LoadedAttachment => item !== null);
        externalAttentionContext = attachmentPromptContext(loaded) || null;
    }
    return { recallPurpose, externalAttentionContext };
}
/**
 * The utterances under way in each chat, stopped together when asked (cancelCanonicalIndependentCharacterSpeech). T126: a
 * newer one does not stop one before it (that one is being typed while the newer one prepares).
 */
const independentCharacterGenerationControllers = new Map<ChatId, Set<AbortController>>();

function beginGenerationIn(chatId: ChatId): AbortController {
    const controller = new AbortController();
    const under = independentCharacterGenerationControllers.get(chatId) ?? new Set<AbortController>();
    under.add(controller);
    independentCharacterGenerationControllers.set(chatId, under);
    return controller;
}

function endGenerationIn(chatId: ChatId, controller: AbortController): void {
    const under = independentCharacterGenerationControllers.get(chatId);
    under?.delete(controller);
    if (under?.size === 0) independentCharacterGenerationControllers.delete(chatId);
}

export function cancelCanonicalIndependentCharacterSpeech(chatId: ChatId): boolean {
    const under = independentCharacterGenerationControllers.get(chatId);
    if (!under) return false;
    const running = [...under].filter((controller) => !controller.signal.aborted);
    for (const controller of running) controller.abort();
    return running.length > 0;
}

/** Re-evaluate Speech Intent for the same canonical scene without inventing a USER message. */
export async function nudgeCanonicalIndependentCharacterSpeech(
    chatId: ChatId,
    history: readonly StoredMessage[],
    lanes: CognitionLaneCoordinator,
    ownerCharacterIds?: readonly CharacterId[],
): Promise<void> {
    const chat = CHATS[chatId];
    if (!chat) return;
    const runtime = speeches.get(lanes);
    await runtime?.observe(chatId, history, undefined);
    runtime?.nudge(chatId);
    const owners = ownerCharacterIds ?? chat.participantIds;
    const context = await canonicalLaneContext(chatId, history);
    for (const characterId of owners) {
        if (!chat.participantIds.includes(characterId) || !CHARACTERS[characterId]) continue;
        lanes.schedule({ characterId, chatId, history, ...context });
    }
}

/** v0.8.19.134: the chat a looked-at attachment is loaded from: its own (another chat), else this one. */
const lookedChat = (from: string | undefined, here: string): string => from ?? here;
/** v0.8.22.83 (R24, T54: the Speech Intent utterance's generate, 69, by its parts): the hooks given to the Speech Intent runtime. */
type SpeechIntentHooks = Parameters<typeof attachSpeechIntentIndependentCharacter>[1];
type ChatHistory = Awaited<ReturnType<typeof givenChatHistory>>;
/**
 * v0.8.22.99 (T31): what is given of the newest USER message's attachments (its pictures, the first `imageCount` of the turn's
 * images, and their section of the turn's attachments): only while that message is in the live conversation the reply gets.
 */
type NewestAttachments = { messageId: string; imageCount: number; section: string | null };
type GivenAttachments = { attachments: string | null; images: ModelImageInput[]; newest: NewestAttachments | null };
/**
 * T126 (T125's look waited until the attachments were fetched from Akane Chat): the attachments given with the turn, chosen from
 * the chat alone (nothing is fetched): the USER's newest message (with its attachments while it is in the live conversation) and
 * the earlier files it asks for. `refIds`: the look alongside the speech does not choose among them.
 */
type GivenRefs = { message: StoredMessage | undefined; latest: AttachmentRef[]; historical: HistoricalAttachmentChoice; refIds: string[] };
/**
 * T124: the attachments it is given, read from a reading of the chat (`given`), and the same read from a later reading (`again`).
 * T126: `refs`, which they are, known before they are read.
 */
type AttachmentLook = { refs: GivenRefs; given: Promise<GivenAttachments>; again: (history: ChatHistory) => AttachmentLook };

/**
 * T124: starts reading the attachments from this reading of the chat; its failure is the reply's, where it is taken
 * (takeGivenAttachments). T125: no AI model is asked here (what it chooses to look at is chosen alongside the speech, once).
 */
function attachmentLook(chatId: ChatId, characterId: CharacterId, lookAt: (history: ChatHistory, refs: GivenRefs) => Promise<GivenAttachments>, history: ChatHistory): AttachmentLook {
    const refs = givenRefsOf(chatId, history, characterId);
    const given = timedStep("Reading the attachments", () => lookAt(history, refs));
    given.catch(() => undefined);
    return { refs, given, again: (later) => attachmentLook(chatId, characterId, lookAt, later) };
}
/** T125: what it chose to look at, alongside its speech (NoticedWhileSpeaking). */
type LookedAlongside = NonNullable<NoticedWhileSpeaking["looked"]>;
/**
 * 0.9.18.1 (T217, R15: the review of 0.9.18): its own decision before it speaks, with as many of the Claims its research just added,
 * whole and from the first, as `fits` holds for (speech-intent-account.ts speakingAccountWithin); `claims` of the `of` Claims in it.
 */
type SpeechIntentSection = { within: (fits: (section: string) => boolean) => { text: string; claims: number; of: number } };
type IntentContext = { context: SpeechIntentSection | null; recovery: Awaited<ReturnType<typeof cyberizationGenerationContext>>;
    researchRemark: Awaited<ReturnType<NonNullable<SpeechIntentHooks["researchRemark"]>["pending"]>> };

/** A loaded picture as the speaking model takes it (v0.8.19.52: each model scales the original to its own limits). */
function modelImagesOf(items: readonly LoadedAttachment[]): ModelImageInput[] {
    return items.filter((item) => item.image).map((item) => ({ mimeType: item.image!.mimeType, dataBase64: item.image!.dataBase64, filename: item.ref.name, original: item.image!.original }));
}

/** The USER's newest attachments, fetched from Akane Chat (v0.8.10.6: one it cannot hand over is left out and logged). */
async function latestAttachmentsFrom(hooks: SpeechIntentHooks, chatId: ChatId, latestRefs: readonly AttachmentRef[]): Promise<LoadedAttachment[]> {
    if (latestRefs.length > 0 && !hooks.externalAttachment) {
        throw new Error("Independent Character canonical attachment transport is unavailable.");
    }
    const latestAttachments = (await Promise.all(latestRefs.map((ref) => hooks.externalAttachment!(chatId, ref).catch((error: unknown) => {
        console.warn(`[Attachment] ${ref.name}: could not be fetched from Akane Chat; replying without it: ${error instanceof Error ? error.message : String(error)}`);
        return null;
    })))).filter((item): item is LoadedAttachment => item !== null);
    if (latestAttachments.length) console.log(`[Attachment] Received ${latestAttachments.length} attachment(s) from Akane Chat: ${latestAttachments.map((item) => item.ref.name).join(", ")}`);
    return latestAttachments;
}

/**
 * v0.8.15.170: whether the speaking model sees images (models.json vision).
 * v0.8.19.60: or a model of its route that sees images (the route then starts there; model-router.ts).
 */
function speakerSeesImages(characterId: CharacterId): boolean {
    const speakerModel = CHARACTERS[characterId]!.model;
    const seesImages = speakerModel instanceof ConfiguredFallbackModel
        ? speakerModel.seesImages((provider, configuredEnvName) => getCharacterApiKey(CHARACTERS[characterId]!, provider, configuredEnvName))
        : getModelConfig(effectiveModelId(CHARACTERS[characterId]!.config))?.vision === true;
    return seesImages;
}

/**
 * v0.8.19.61 Deliberate Look (as Deliberate Recall, the Character decides): the pictures attached earlier that the Character
 * chooses to look at go with the turn, after the newest ones (deliberate-look.ts).
 * v0.8.19.134: the files too, and those of its other chats (its records); pictures only when it sees images.
 */
// T125: `lookFrom`, which of the candidates (its own pictures of this chat, at once; the rest, alongside the speech).
async function deliberatelyLooked(hooks: SpeechIntentHooks, decision: SpeechIntentDecision, chatId: ChatId, chat: ChatDefinition, history: ChatHistory,
    lookFrom: readonly LookCandidate[]): Promise<{ looked: LoadedAttachment[]; lookFrom: readonly LookCandidate[]; lookOutcome: LookOutcome }> {
    const speaker = CHARACTERS[decision.characterId]!;
    const lookOutcome: LookOutcome = { failed: false, unreadable: [] }; // v0.8.19.71 (S68-03)
    const looked = lookFrom.length ? await runDeliberateLook({ outcome: lookOutcome, characterId: decision.characterId, chatId, name: speaker.name,
        identity: speaker.semanticInterpretationContextForChat(chat), history, candidates: lookFrom, load: (ref, from) => hooks.externalAttachment!(lookedChat(from, chatId), ref) }) : [];
    return { looked, lookFrom, lookOutcome };
}

/** T294: Yaori's record of errors, when Akane Chat offers it; without it (Akane Chat did not answer) the reply goes on, and says so in the log. */
async function takeErrorRecord(hooks: SpeechIntentHooks, characterId: CharacterId, chatId: ChatId): Promise<void> {
    try { await hooks.externalErrorRecord?.(chatId); }
    catch (error) { console.warn(`[ErrorRecord] ${CHARACTERS[characterId]?.name ?? characterId}: Yaori's record of errors could not be read; this reply goes without it: ${error instanceof Error ? error.message : String(error)}`); }
}

/** T161 (out of deliberatelyLooked): Deliberate Look's candidates of a turn; none without a way to read the attachments. */
function lookCandidates(hooks: SpeechIntentHooks, decision: SpeechIntentDecision, chatId: ChatId, history: ChatHistory, seesImages: boolean, exclude: readonly string[]): LookCandidate[] {
    return hooks.externalAttachment ? allLookCandidates({ history, chatId, selfId: decision.characterId, seesImages,
        exclude: [...exclude], titleOf: (id) => CHATS[id]?.title }) : [];
}

/** v0.8.19.59 (whether a picture reached the model could not be told from the log): the images given, and when none is given. */
function logImagesGiven(characterId: CharacterId, images: readonly ModelImageInput[], seesImages: boolean, attached: readonly LoadedAttachment[]): void {
    if (images.length) console.log(`[Image] ${images.length} image(s) given to the speaking model: ${images.map((image) => image.filename).join(", ")}`);
    const unseen = seesImages ? [] : attached.filter((item) => item.image).map((item) => item.ref.name);
    if (unseen.length) console.log(`[Image] ${CHARACTERS[characterId]!.name}: no model of the route of ${effectiveModelId(CHARACTERS[characterId]!.config)} sees images (models.json vision) with an API key, so ${unseen.join(", ")} ${unseen.length === 1 ? "is" : "are"} named only`);
}

/**
 * v0.8.15.170: in an Akane Chat chat the Character may draw and edit PNG images (image-edit.ts); a venue's chat has no such block.
 * v0.8.19.105 (S68-06): what it can do with images (and its image model) follows the base system prompt (imageRulesFor).
 * v0.8.17.6: how it made its own pictures in this chat (the description or the operations), from its memory of them.
 */
async function imagesInChatLines(io: CharacterReplyIo, chatId: ChatId, history: ChatHistory, characterId: CharacterId): Promise<(string | null)[]> {
    const imageNames = io.uploadAttachment && !isVenueChatId(chatId) ? [...new Set(history.flatMap((message) => (message.attachments ?? []).map((ref) => ref.name)).filter(isImageAttachmentName).reverse())] : null;
    const ownPictures = imageNames ? await ownPicturesInChat(history, characterId) : [];
    const cardPictures = imageNames ? ownCardPictures() : []; // T279: the pictures of its card, when it has any
    return [imageNames ? imagesInChatPromptLine(imageNames) : null, ownPictures.length ? ownPicturesPromptLines(ownPictures).join("\n") : null,
        cardPictures.length ? cardPicturesPromptLine(cardPictures) : null];
}

/**
 * v0.8.22.99 (T31): the newest USER message, and its attachments when it is within the number of messages of the Live Conversation
 * (`liveMessages`, after the boundary after sleep, as buildCognitionConversationContext takes them). One further back is not
 * given by itself (its pictures may be opened deliberately, as any earlier one); the input budget is looked at when the reply's
 * input is fitted (leaveOutNewestOutOfConversation).
 */
function newestWithinLiveWindow(chatId: ChatId, history: ChatHistory, characterId: CharacterId): { message: StoredMessage | undefined; refs: AttachmentRef[] } {
    const message = inputMessageWithAttachments(chatId, history, characterId);
    const profile = resolveCognitionProfile(CHARACTERS[characterId]!.config);
    const window = profile.liveMessages > 0 ? sinceSleep(characterId, profile, history).slice(-profile.liveMessages) : [];
    if (!message?.attachments?.length) return { message, refs: [] };
    if (!window.some((one) => one.id === message.id)) {
        console.log(`[Image] ${CHARACTERS[characterId]!.name}: the newest USER message is not among the last ${profile.liveMessages} messages, so its attachments are not given with it`);
        return { message, refs: [] };
    }
    return { message, refs: message.attachments };
}

/**
 * T278 (A592-02 of the 0.9.59.2 audit): the files of the newest USER message, by their text, as the reply is given them (the same
 * message, the same window, the same reading: newestWithinLiveWindow, latestAttachmentsFrom, attachmentPromptContext). Null: none.
 */
async function newestFilesText(hooks: SpeechIntentHooks, characterId: CharacterId, chatId: ChatId, history: ChatHistory): Promise<string | null> {
    const { refs } = newestWithinLiveWindow(chatId, history, characterId);
    return refs.length ? attachmentPromptContext(await newestAttachmentsOnce(hooks, characterId, chatId, refs)) : null;
}

/** T278 (R16): the newest message's files fetched for the Speech Intent, kept for its reply (R02: let go when that wake has acted). */
const newestFetched = new Map<string, { key: string; files: Promise<LoadedAttachment[]> }>();
/** T278 (R16): the files of the newest message, fetched once for the decision and the reply that follows it. */
export function newestAttachmentsOnce(hooks: SpeechIntentHooks, characterId: CharacterId, chatId: ChatId, refs: readonly AttachmentRef[]): Promise<LoadedAttachment[]> {
    const at = `${characterId}\n${chatId}`, key = refs.map((ref) => ref.id).join("\n");
    const kept = newestFetched.get(at);
    if (kept?.key === key) return kept.files;
    const files = latestAttachmentsFrom(hooks, chatId, refs);
    newestFetched.set(at, { key, files });
    files.catch(() => { if (newestFetched.get(at)?.files === files) newestFetched.delete(at); });
    return files;
}
/** T278 (R02): the wake that fetched them has acted: the kept files are let go (silence, or speech in another chat). */
export function letGoNewestFiles(characterId: CharacterId, chatId: ChatId): void { newestFetched.delete(`${characterId}\n${chatId}`); }
/** T278 (R16): the reply takes the files the decision fetched (or fetches them), and the entry ends with it. */
export async function takeNewestAttachments(hooks: SpeechIntentHooks, characterId: CharacterId, chatId: ChatId, refs: readonly AttachmentRef[]): Promise<LoadedAttachment[]> {
    if (!refs.length) return latestAttachmentsFrom(hooks, chatId, refs);
    try { return await newestAttachmentsOnce(hooks, characterId, chatId, refs); }
    finally { newestFetched.delete(`${characterId}\n${chatId}`); }
}

/** T126: which attachments are given with the turn (GivenRefs), from this reading of the chat. */
function givenRefsOf(chatId: ChatId, history: ChatHistory, characterId: CharacterId): GivenRefs {
    const { message, refs } = newestWithinLiveWindow(chatId, history, characterId);
    const historical = historicalAttachmentsAskedFor(message?.content ?? "", history, refs.map((item) => item.id), message?.userId);
    return { message, latest: refs, historical, refIds: [...refs, ...historical.refs].map((item) => item.id) };
}

/**
 * The attachments of the turn: the USER's newest, those it named from earlier, its own pictures of this chat, and its pictures in
 * the chat. T125: what it chooses to look at among the rest is chosen alongside its speech (lookAlongside).
 */
async function givenAttachments(hooks: SpeechIntentHooks, io: CharacterReplyIo, decision: SpeechIntentDecision, chatId: ChatId, chat: ChatDefinition, history: ChatHistory,
    refs: GivenRefs): Promise<GivenAttachments> {
    const lastUser = refs.message;
    const latestAttachments = await takeNewestAttachments(hooks, decision.characterId, chatId, refs.latest);
    const seesImages = speakerSeesImages(decision.characterId);
    const images: ModelImageInput[] = seesImages ? modelImagesOf(latestAttachments) : [];
    const newestImageCount = images.length; // v0.8.22.99 (T31): the newest USER message's pictures come first
    const resolution = await resolveHistoricalAttachments(lastUser?.content ?? "", history, refs.latest.map((item) => item.id), lastUser?.userId,
        (ref) => hooks.externalAttachment!(chatId, ref), refs.historical);
    // v0.8.20.7: its own pictures of this chat are before its eyes, not chosen (T125: so they are not left for the look alongside)
    const own = lookCandidates(hooks, decision, chatId, history, seesImages, refs.refIds).filter(ownPictureHere);
    const { looked, lookFrom, lookOutcome } = await deliberatelyLooked(hooks, decision, chatId, chat, history, own);
    images.push(...modelImagesOf(looked));
    logImagesGiven(decision.characterId, images, seesImages, [...latestAttachments, ...resolution.attachments]);
    const newestSection = attachmentPromptContext(latestAttachments, seesImages);
    const newest = lastUser && latestAttachments.length ? { messageId: lastUser.id, imageCount: newestImageCount, section: newestSection } : null;
    const attachments = [newestSection, historicalAttachmentPromptContext(resolution.attachments, seesImages), deliberateLookNote(looked, lookFrom, lookOutcome),
        ...(await imagesInChatLines(io, chatId, history, decision.characterId))].filter(Boolean).join("\n\n") || null;
    return { attachments, images, newest };
}

/** The earlier files looked at, as the reply is given them: their texts, the note about them, and the pictures. */
function lookedWith(looked: readonly LoadedAttachment[], note: string | null, seesImages: boolean): LookedAlongside {
    const section = [historicalAttachmentPromptContext(looked.filter((item) => !item.image), seesImages), note].filter(Boolean).join("\n\n") || null;
    return { section, images: modelImagesOf(looked), names: looked.map((item) => item.ref.name) };
}

/**
 * T125 (v0.8.19.61 Deliberate Look, chosen alongside the speech): the pictures and files attached earlier that it chooses to look
 * at (v0.8.19.134: the files it chose, by their text), with its note (also when it chose none). Null when there was nothing to choose.
 */
// T126: it starts from which attachments are given (`given`, known from the chat), not after they are read.
async function lookAlongside(hooks: SpeechIntentHooks, decision: SpeechIntentDecision, chatId: ChatId, chat: ChatDefinition, history: ChatHistory,
    given: readonly string[]): Promise<LookedAlongside | null> {
    const seesImages = speakerSeesImages(decision.characterId);
    await takeErrorRecord(hooks, decision.characterId, chatId); // T294: before the candidates, which offer it
    const listed = lookCandidates(hooks, decision, chatId, history, seesImages, given);
    // T161: and the pictures it remembers whose content is near the conversation (deliberate-look.ts nearPictureCandidates)
    const near = hooks.externalAttachment ? await nearPictureCandidates({ history, chatId, selfId: decision.characterId, seesImages,
        exclude: given, titleOf: (id) => CHATS[id]?.title, listed }) : [];
    const { looked, lookFrom, lookOutcome } = await deliberatelyLooked(hooks, decision, chatId, chat, history, [...listed.filter((item) => !ownPictureHere(item)), ...near]);
    if (!lookFrom.length) return null;
    return lookedWith(looked, deliberateLookNote(looked, lookFrom, lookOutcome), seesImages);
}

/** T348: the pictures and files attached earlier that a reply may ask to open itself (no AI call chooses them): their lines, and the opening of those it named. */
type OpenableFiles = { lines: readonly string[]; open: (numbers: readonly number[]) => Promise<LookedAlongside> };
async function openableFiles(hooks: SpeechIntentHooks, decision: SpeechIntentDecision, chatId: ChatId, chat: ChatDefinition, history: ChatHistory, given: readonly string[]): Promise<OpenableFiles> {
    const speaker = CHARACTERS[decision.characterId]!, seesImages = speakerSeesImages(decision.characterId);
    await takeErrorRecord(hooks, decision.characterId, chatId); // T294: before the candidates, which offer it
    const candidates = lookCandidates(hooks, decision, chatId, history, seesImages, given).filter((item) => !ownPictureHere(item));
    return { lines: openableLines(candidates), open: async (numbers) => {
        const chosen = numbers.flatMap((number) => candidates[number] ?? []);
        const { looked, note } = await openLooks({ characterId: decision.characterId, chatId, name: speaker.name, identity: speaker.semanticInterpretationContextForChat(chat),
            history, candidates, load: (ref, from) => hooks.externalAttachment!(lookedChat(from, chatId), ref) }, chosen);
        return lookedWith(looked, note, seesImages);
    } };
}

/**
 * v0.8.15.24: a Speech Intent decision reaches the speaking model whole, as its own decision — what woke it, why, and what it
 * did besides speaking with the outcomes (the reminders, the calendar change it asked for, the hospital request, the chat it
 * chose, self-continuation): one section, written by speech-intent-account.ts. An utterance no Speech Intent decided (a
 * greeting, the opening of a chat it created) has only its private intention; a 1:1 reply has neither (direct-reply.ts).
 * v0.8.13.2: the recovery after a cyberization. v0.8.13.53: its own research went round in circles and was stopped: said once.
 */
async function speechIntentContextFor(hooks: SpeechIntentHooks, decision: SpeechIntentDecision, chatId: ChatId, generationStartedMs: number): Promise<IntentContext> {
    const speakerConfig = CHARACTERS[decision.characterId]?.config;
    const recovery = await cyberizationGenerationContext(hooks.cyberization ?? null, speakerConfig?.cyberization, speakerConfig?.sex, chatId, generationStartedMs)
        .catch((error: unknown) => { console.error(`[Cyberization] the remark record could not be read: ${String(error)}`); return { context: null, remark: null }; });
    // 0.9.18.1 (T217, R15): what follows its own decision (it is fitted with it: SpeechIntentSection)
    let intentContext: string | null = null;
    if (recovery.context) intentContext = [intentContext, recovery.context].filter(Boolean).join("\n\n");
    const researchRemark = await (hooks.researchRemark?.pending() ?? Promise.resolve(null))
        .catch((error: unknown) => { console.error(`[ResearchLoop] the pending remark could not be read: ${String(error)}`); return null; });
    if (researchRemark) intentContext = [intentContext, researchRemarkContext(researchRemark)].filter(Boolean).join("\n\n");
    const night = decision.direct ? null : wokenLine(decision.characterId);
    if (night) intentContext = intentContext ? `${intentContext}\n\n${night}` : night;
    return { context: speechIntentSection(decision, intentContext), recovery, researchRemark };
}

/**
 * T300 (from speechIntentContextFor, R24): that it has been woken up (by calls, or by a reminder), as a 1:1 reply has it
 * (direct-reply.ts). Up past its bedtime is not said here: that line offers dozing off, which only a reply's own action can do.
 */
function wokenLine(characterId: CharacterId): string | null {
    const choice = sleepChoiceOf(sleepState(characterId));
    return choice === "woken" || choice === "woken-by-reminder" ? sleepLine(choice) : null;
}

/**
 * 0.9.18.1 (T217, R15: from speechIntentContextFor): its own decision before it speaks (or, for an utterance no Speech Intent decided,
 * its private intention) and `after` (the recovery and research remarks), as a section whose Claims its research just added are
 * fitted (SpeechIntentSection). Null: nothing of these.
 */
function speechIntentSection(decision: SpeechIntentDecision, after: string | null): SpeechIntentSection | null {
    const joined = (own: string | null): string => own && after ? `${own}\n\n${after}` : own || after || "";
    const account = decision.account;
    const topic = account ? null : decision.topic ? "# Private speaking intention\n" + decision.topic
        + "\nThis is not a participant utterance. Speak to the destination audience naturally; do not reveal private material merely because it was considered." : null;
    if (!account && !topic && !after) return null;
    return { within: (fits) => {
        if (!account) return { text: joined(topic), claims: 0, of: 0 };
        const own = speakingAccountWithin(account, (text) => fits(joined(text)));
        return { ...own, text: joined(own.text) };
    } };
}

/**
 * T125: what came to mind alongside an earlier reply of the chat and is not said yet, taken by this reply; and, unless Speech
 * Intent woke it for that (a late recall), what it chooses to look at, chosen alongside its speech.
 */
function replyNoticing(hooks: SpeechIntentHooks, lanes: CognitionLaneCoordinator, decision: SpeechIntentDecision, chatId: ChatId, chat: ChatDefinition,
    history: ChatHistory, given: readonly string[]): ReplyNoticing {
    const before = lanes.takeNoticedWhileSpeaking(decision.characterId, chatId);
    // T348: nor a Concierge or a Butler: it names itself what it wants to open (openableFiles), but for one the user lets think a reply
    // over, whose answer is read for that choice (chooseGuide)
    const opensItself = guidesUsers() && deliberationVoices(CHARACTERS[decision.characterId]?.config.cognition) === null;
    if (opensItself || decision.account?.triggers.some((trigger) => trigger.kind === "late-recall")) return new ReplyNoticing(before, null, false);
    const look = timedStep("Deliberate look (alongside the speech)", () => lookAlongside(hooks, decision, chatId, chat, history, given));
    look.catch(() => undefined); // its failure is logged where it is taken (ReplyNoticing.begin)
    return new ReplyNoticing(before, look, true);
}

/** A 1:1 reply's context and how its answer is read (null: not a 1:1 reply). */
function directReplyRequest(hooks: SpeechIntentHooks, decision: SpeechIntentDecision, chatId: ChatId, chat: ChatDefinition): DirectReplyRequest | null {
    return decision.direct ? {
        awake: decision.direct.sleep !== "asleep",
        openable: (history, given) => openableFiles(hooks, decision, chatId, chat, history, given),
        context: directReplyContext(CHARACTERS[decision.characterId]?.name ?? decision.characterId, chatId, decision.direct),
        parse: (text: string) => parseDirectReply(text, decision.characterId, chatId, decision.direct!),
        group: decision.direct.group?.title ?? null, // T131
    } : null;
}

/** Once it has spoken: the research remark and the cyberization remark are recorded as said. */
async function markRemarksSaid(hooks: SpeechIntentHooks, spoken: boolean, { recovery, researchRemark }: IntentContext, chatId: ChatId): Promise<void> {
    if (spoken && researchRemark) {
        await hooks.researchRemark?.markSaid(researchRemark.at)
            .catch((error: unknown) => console.error(`[ResearchLoop] the remark could not be recorded as said: ${String(error)}`));
    }
    if (spoken && recovery.remark) {
        await hooks.cyberization?.markRemarked(recovery.remark.at, recovery.remark.stage, chatId)
            .catch((error: unknown) => console.error(`[Cyberization] the remark could not be recorded: ${String(error)}`));
    }
}

/** Why an utterance failed. T346: `backAt`, when the AI service was only busy or its limit used up: when that limit is back (0: not said). */
type GenerationFailure = { message: string; refused: boolean; backAt?: number };
function generationFailure(event: Extract<StreamEvent, { type: "error" }>): GenerationFailure {
    return { message: event.message, refused: event.refused === true, ...(event.limit ? { backAt: Date.parse(event.limit.until) } : event.busy ? { backAt: 0 } : {}) };
}
/** What the utterance came to: spoken (with a 1:1 reply's actions), or not, and why. */
// T124: readUpTo, what the reply read after its wake (the wake those messages started is not run again for them).
function speechGenerationOutcome(spoken: boolean, direct: DirectReplyRequest | null, failed: GenerationFailure | null, readUpTo?: string): SpeechGenerationOutcome {
    if (spoken) return { spoken: true, ...(direct?.result ? { actions: direct.result.actions } : {}), ...(direct?.uttered ? { reply: direct.uttered } : {}), ...(readUpTo ? { readUpTo } : {}) };
    return unspokenOutcome(direct, failed);
}

/** Why it did not speak: a 1:1 reply's choice (silent, elsewhere, read up to), or the failure, if any. */
function unspokenOutcome(direct: DirectReplyRequest | null, failed: GenerationFailure | null): SpeechGenerationOutcome {
    if (direct?.result?.silent) return { spoken: false, silent: direct.result.silent };
    if (direct?.result?.elsewhere) return { spoken: false, elsewhere: direct.result.elsewhere }; // v0.8.15.168
    return direct?.readUpTo ? { spoken: false, readUpTo: direct.readUpTo }
        : { spoken: false, ...(failed ? { error: failed.message, ...(failed.refused ? { refused: true } : {}), ...(failed.backAt === undefined ? {} : { backAt: failed.backAt }) } : {}) };
}

export async function attachSpeechIntentIndependentCharacter(
    lanes: CognitionLaneCoordinator,
    hooks: { stream?: (chatId: ChatId, event: StreamEvent) => void;
        activity?: (chatId: ChatId) => () => void;
        /** v0.8.15.19: the chat as remembered from Akane Chat (null: not a chat Akane Chat has given), and publishing an utterance. */
        history: (chatId: ChatId) => Promise<readonly StoredMessage[] | null>;
        externalChat?: (chatId: ChatId) => boolean;
        externalOwnerCharacterId?: (chatId: ChatId) => string | undefined;
        externalCommit: (draft: ExternalSpeechCommitDraft) => Promise<void>;
        externalAttachment?: (chatId: ChatId, ref: AttachmentRef) => Promise<LoadedAttachment>;
        /** v0.8.15.170: places a PNG the Character made in Akane Chat (image-edit.ts); absent: no image blocks are offered. */
        externalUploadAttachment?: (chatId: ChatId, name: string, mimeType: string, bytes: Buffer) => Promise<AttachmentRef>;
        /** v0.8.15.170: the original bytes of an attachment of the chat (the source of an edit) when it is not remembered. */
        externalAttachmentBytes?: (chatId: ChatId, ref: AttachmentRef) => Promise<Buffer>;
        /** T322: whether Akane Chat draws ```mermaid blocks as diagrams (its setting, as it last said). */
        externalDrawsDiagrams?: () => boolean;
        externalSchedule?: (chatId: ChatId) => Promise<{ document: ScheduleView; timeZone: string } | null>;
        externalScheduleChange?: (characterId: CharacterId, plan: SchedulePlan) => Promise<ScheduleOutcome>;
        /** v0.8.19.238: the chat's lorebook (Akane Chat's). */
        externalLorebook?: (chatId: ChatId) => Promise<readonly LorebookEntry[]>;
        /** T294: takes Yaori's record of errors when Akane Chat offers it in this chat (a Concierge's or a Butler's), as a file of a notice (error-record-client.ts). */
        externalErrorRecord?: (chatId: ChatId) => Promise<void>;
        externalReminders?: { pending: (characterId: CharacterId, chatId: ChatId) => Promise<ScheduleReminder[]>; received: (characterId: CharacterId, chatId: ChatId, reminders: readonly ScheduleReminder[]) => Promise<void> };
        turnId?: (chatId: ChatId) => string | undefined;
        knownPeople?: (characterId: CharacterId) => KnownPerson[];
        pendingChats?: (characterId: CharacterId) => PendingChat[];
        selfIds?: (characterId: CharacterId) => string[];
        createChat?: (characterId: CharacterId, request: NonNullable<SpeechIntentDecision["createChat"]>) => Promise<void>;
        /** v0.8.13.2: the Character's cyberization record (remarks after the surgery) and its own request. */
        cyberization?: CyberizationStore | null;
        /** v0.8.13.53: its own research stopped by the runaway guard, to be mentioned once. */
        researchRemark?: ResearchRemarkStore | null;
        cyberizationRequestChoice?: (characterId: CharacterId, candidateChatIds: readonly ChatId[]) => Promise<CyberizationRequestChoice | null>;
        requestCyberization?: (characterId: CharacterId, chatId: ChatId) => Promise<void> },
): Promise<void> {
    if (activeSpeech) { activeSpeech.beginShutdown(); await activeSpeech.drain(); }
    repliesInChat.clear(); readByRepliesInChat.clear(); // T126: what the replies of the runtime before read is not this runtime's
    independentCharacterEventNotifier = hooks.stream; canonicalAttachmentLoader = hooks.externalAttachment;
    chatLorebookReader = hooks.externalLorebook; // T330
    // v0.8.15.19: the only transport (there is no local chat).
    const io: CharacterReplyIo = { history: hooks.history, commit: hooks.externalCommit, schedule: hooks.externalSchedule, lorebook: hooks.externalLorebook,
        ...(hooks.externalUploadAttachment ? { uploadAttachment: hooks.externalUploadAttachment } : {}), ...(hooks.externalAttachmentBytes ? { attachmentBytes: hooks.externalAttachmentBytes } : {}), // v0.8.15.170
        ...(hooks.externalDrawsDiagrams ? { drawsDiagrams: hooks.externalDrawsDiagrams } : {}) }; // T322
    const runtime = new Speech(lanes, {
        history: hooks.history,
        externalChat: hooks.externalChat,
        externalOwnerCharacterId: hooks.externalOwnerCharacterId,
        externalSchedule: hooks.externalSchedule,
        externalScheduleChange: hooks.externalScheduleChange,
        externalReminders: hooks.externalReminders,
        knownPeople: hooks.knownPeople, pendingChats: hooks.pendingChats, selfIds: hooks.selfIds, createChat: hooks.createChat,
        cyberizationRequestChoice: hooks.cyberizationRequestChoice, requestCyberization: hooks.requestCyberization,
        newestFiles: (characterId, chatId, history) => newestFilesText(hooks, characterId, chatId, history), // T278 (A592-02)
        newestFilesDone: letGoNewestFiles, // T278 (R02)
        // T330: the decision whether to speak has each chat's lorebook, asked for once in the wake
        ...(hooks.externalLorebook ? { chatLorebook: (characterId: CharacterId, chat: ChatDefinition, history: ChatHistory, maxTokens: number) => chatLorebookForDecision(hooks.externalLorebook!, characterId, chat, history, maxTokens) } : {}),
        chatLorebooksDone: (characterId: CharacterId) => wakeLorebooks.letGo(characterId),
        // T330: a remark is made on the clock of the chat it is made in (the one that woke the Character may be another, or none)
        generate: (decision: SpeechIntentDecision): Promise<SpeechGenerationOutcome> => inChatClock(decision.targetChatId!, async () => {
            const chatId = decision.targetChatId!;
            const chat = CHATS[chatId];
            if (!chat || !chat.participantIds.includes(decision.characterId)) return { spoken: false };
            // The utterance's outcome (a refusal by an AI service is reported by the error event).
            let failure: GenerationFailure | null = null;
            const release = hooks.activity?.(chatId);
            try {
                const history = await timedStep("Reading the chat", () => givenChatHistory(io, chatId));
                // T124: the attachments are read while the reply's first steps (RAG, links, recall) run; taken before it writes.
                const attachments = attachmentLook(chatId, decision.characterId, (read, refs) => givenAttachments(hooks, io, decision, chatId, chat, read, refs), history);
                const noticing = replyNoticing(hooks, lanes, decision, chatId, chat, history, attachments.refs.refIds); // T125
                const ambiguity = detectUserIdentityAmbiguity(history);
                const generationStartedMs = Date.now();
                const intent = await timedStep("Speech Intent context", () => speechIntentContextFor(hooks, decision, chatId, generationStartedMs));
                const independentCharacterController = beginGenerationIn(chatId);
                const direct = directReplyRequest(hooks, decision, chatId, chat);
                const trace: ReplyTrace = { turnId: hooks.turnId?.(chatId) ?? randomUUID(), speechIntentId: decision.id, wokenBy: decision.targetMessageId, ...intentTrace(decision) };
                try {
                    const spoken = await generateCharacterReply(chatId, chat, decision.characterId,
                        (event) => {
                            if (event.type === "error") failure = generationFailure(event);
                            independentCharacterEventNotifier?.(chatId, event);
                        }, independentCharacterController.signal, lanes,
                        // v0.8.10.5.6: Complete Memory (Direct Chat Archive) also for Characters connected to Akane Chat.
                        // It was left out here, so it never ran after the split even when switched on.
                        ambiguity, attachments, new DirectChatArchiveRetriever(),
                        trace, intent.context,
                        resolveSpeechPacing(CHARACTERS[decision.characterId]!.config, decision.activeContextKey,
                            rankResearchActiveTopics(CHARACTERS[decision.characterId]!.config, lanes.researchSnapshot(decision.characterId)), false, generationStartedMs),
                        io, direct, noticing, decision.account?.learnedClaimIds);
                    const failed = failure as GenerationFailure | null;
                    await markRemarksSaid(hooks, spoken, intent, chatId);
                    return speechGenerationOutcome(spoken, direct, failed, trace.readUpTo);
                } finally { endGenerationIn(chatId, independentCharacterController); }
            } finally { release?.(); }
        }),
    });
    await runtime.initialize();
    speeches.set(lanes, runtime); activeSpeech = runtime; typingHurry = new AbortController();
}

export async function recognizeCanonicalIndependentCharacterMessage(
    chatId: ChatId,
    history: readonly StoredMessage[],
    committedId: string | undefined,
    lanes: CognitionLaneCoordinator,
    scheduleSpeech = true,
    ownerCharacterIds?: readonly CharacterId[],
): Promise<void> {
    const chat = CHATS[chatId];
    if (!chat) return;
    await speeches.get(lanes)?.observe(chatId, history, committedId);
    if (!scheduleSpeech) return;
    const owners = ownerCharacterIds ?? chat.participantIds;
    const context = await canonicalLaneContext(chatId, history);
    for (const characterId of owners) {
        if (!chat.participantIds.includes(characterId) || !CHARACTERS[characterId]) continue;
        lanes.schedule({ characterId, chatId, history, ...context });
    }
}

/** Each chat's greeting so far: true once it was said. */
const firstMessageGreetings = new Map<ChatId, Promise<boolean>>();
/** T346: how long after a greeting the AI service did not give it is tried again: a minute's limit is back after the first. */
const GREETING_AGAIN_MS: readonly number[] = [60_000, 4 * 60_000, 15 * 60_000];
const greetingsAgain = new Map<ChatId, ReturnType<typeof setTimeout>>();

/**
 * v0.8.10.13: an individual chat (only this Character) with no message at all — the Character speaks first, once per
 * process, in its own words. The card's first_mes is only a reference in the private speaking intention; only the
 * actual utterance becomes conversation and memory. T348: a Concierge or a Butler says its card's greeting as it is written (no AI call). Group chats and an empty first_mes: no greeting.
 *
 * v0.8.15.29: the greeting is done only when it was said. A new Character's first connection starts it, then Akane Chat
 * learns the Character's producer from it and its USER joins the individual chat: that change cancels the speech in
 * progress and the Character connects again. Before, the cancelled greeting counted as given, and it came only after a
 * restart (often after the first conversation). Now the next connection gives it; one already said is not given again.
 *
 * T346: a greeting the AI service was too busy for, or a used-up limit stopped, is tried again by itself after each of `againMs` (later, when the
 * limit is back later), while the chat is empty (speech.ts greet looks). One timer a chat.
 */
export function greetEmptyIndividualChat(
    chatId: ChatId,
    characterId: CharacterId,
    history: readonly StoredMessage[],
    firstMes: string,
    lanes: CognitionLaneCoordinator,
    againMs: readonly number[] = GREETING_AGAIN_MS,
): Promise<SpeechGenerationOutcome | null> | null {
    const chat = CHATS[chatId];
    const character = CHARACTERS[characterId];
    const runtime = speeches.get(lanes);
    if (!chat || !character || !runtime || chat.kind !== "individual" || chat.participantIds.length !== 1 || chat.participantIds[0] !== characterId) return null;
    if (history.length > 0 || !firstMes.trim()) return null;
    const earlier = firstMessageGreetings.get(chatId) ?? Promise.resolve(false);
    const attempt = earlier.then((said) => {
        if (said) return null;
        console.log(`[FirstMessage] ${character.name}: greeting in ${chatId}`);
        if (!guidesUsers()) return runtime.greet(characterId, chatId, firstMessageGreetingTopic(chat, characterId, character.name, firstMes));
        // T348: words said as written never show the mark of a name; before the USER's name is heard, the next connection greets.
        if (firstMessageLacksName(firstMes)) { console.log(`[FirstMessage] ${character.name}: the USER's name is not known yet; no greeting in ${chatId} for now`); return null; }
        return runtime.greet(characterId, chatId, "", true, firstMessageWords(chat, characterId, character.name, firstMes));
    });
    firstMessageGreetings.set(chatId, attempt.then((outcome) => outcome?.spoken === true, () => false));
    attempt.then((outcome) => {
        const [wait, ...after] = againMs;
        if (outcome?.backAt === undefined || wait === undefined) return;
        clearTimeout(greetingsAgain.get(chatId));
        const timer = setTimeout(() => { greetEmptyIndividualChat(chatId, characterId, history, firstMes, lanes, after)?.catch(greetingFailed(chatId)); },
            Math.max(wait, outcome.backAt - Date.now()));
        (timer as { unref?: () => void }).unref?.();
        greetingsAgain.set(chatId, timer);
    }, () => undefined); // said by the caller
    return attempt;
}
/** What a greeting that could not be given is said with in the log. */
export const greetingFailed = (chatId: ChatId) => (error: unknown): void => console.error(`[FirstMessage] greeting in ${chatId} failed: ${error instanceof Error ? error.message : String(error)}`);

/**
 * A chat this Character created was established: it opens the conversation once, in its own words (a "speak" decision
 * with the opening as its private speaking intention; not subject to Speech Intent's silence). The caller makes sure
 * it happens only once.
 */
export function openEstablishedChat(chatId: ChatId, characterId: CharacterId, topic: string, lanes: CognitionLaneCoordinator): Promise<SpeechGenerationOutcome | null> | null {
    const runtime = speeches.get(lanes);
    if (!runtime || !CHATS[chatId]?.participantIds.includes(characterId) || !CHARACTERS[characterId]) return null;
    console.log(`[ChatCreate] ${CHARACTERS[characterId]!.name}: opening the conversation in ${chatId}`);
    return runtime.greet(characterId, chatId, topic, false);
}

export function beginSpeechIntentShutdown(): void { hurrySpeechTyping(); activeSpeech?.beginShutdown(); }
/**
 * v0.8.13.61: when the Character is asked to stop, a reply it is typing is not typed on to the
 * end: the rest is shown at once and sent. A reply still being written is typed at once when it is finished.
 */
export function hurrySpeechTyping(): void { typingHurry.abort(); }
/** v0.8.15.72: a chat that stopped being one of the Character's (a venue's thread) is forgotten by the speech decisions' bookkeeping. */
export function forgetSpeechChat(chatId: ChatId): void { activeSpeech?.forgetChat(chatId); }
export async function waitForSpeechQueuesIdle(): Promise<void> { await activeSpeech?.drain(); }
