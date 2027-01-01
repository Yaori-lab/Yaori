import "./fetch-limits.ts"; // v0.8.19.64: Node's fetch no longer gives up after 300 s by itself (only the program's own limits)
import { openStartPage } from "./open-start-page.ts"; // v0.8.19.168
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHATS, chatHasUser, isChatId, reloadChats } from "./chats.ts";
import { registeredCharacterProducers } from "./producer-users.ts";
import { llmActivityTasteOf, LLM_ACTIVITY_TASTES, type LlmActivityTaste } from "./settings-file.ts"; // T135: the one check of a taste; T319: and the one list
import {
    answerInvitation, configPaths, deleteGroup, deleteUser, leaveGroupsOnBan, formerGroupsOf, getActiveUserProfile, getChatPort, getGroupConfigs, getUiLocale, getUiLocaleSetting, setUiAutoLocale, uiLocaleKnown, UI_LOCALE_AUTO, getUiTimeZone, getUiTimeZoneSetting,
    getUserProfile, getUsersConfig, replaceUserCardImage, setActiveUser, setUiLocale, setUiTimeZone, getUiShowHints, setUiShowHints, getUiSettingsMode, setUiSettingsMode, getUiTheme, setUiTheme, getUiLlmActivityMode, setUiLlmActivityMode, getUiLlmActivityTaste, setUiLlmActivityTaste, getBackupSettings, setBackupSettings, getLanAccess, setLanAccess, getMermaidDiagrams, setMermaidDiagrams, getUiMigrationInSettings, markUiMigrationInSettings, getDefaultModel, setDefaultModel, upsertGroup, upsertUser, createFollowUpGroup,
    type GroupInput, type UserProfile,
} from "./config.ts";
import { appendImportedHistory, appendIndependentCharacterMessage, appendMessage, chatDigest, CorrectionError, fileSize, findStoredGeneration, forgetChatDigest, HistoryImportError, listStoredChatIds, loadMessages, storedSpeakerName, storedHistory } from "./storage.ts";
import { chatIndexPath, closeAllChatIndexes, createChatIndex } from "./chat-index.ts";
import { createMigrationGuard, MIGRATION_ALLOWED_PATHS } from "./migration-guard.ts";
import { validateHistoryImport } from "./history-import.ts";
import { AttachmentRefError } from "./attachment-ref.ts";
import { AttachmentChatError, AttachmentMissingError, IMAGE_ATTACHMENT_EXTENSIONS, loadAttachmentBinary, loadAttachmentRef, loadAttachmentRefs, storeAttachment, SUPPORTED_ATTACHMENT_EXTENSIONS } from "./attachments.ts";
import { getConversationLanguageState, notifyConversationLanguageFallbackChanged, observeUserConversationLanguage, resolveConversationLanguage, setConversationLanguageChangedListener, setConversationLanguageFallbackSource, setConversationLanguagePreference } from "./conversation-language.ts";
import { chatSchedules, setScheduleChangedListener } from "./chat-schedule-runtime.ts";
import { chatLorebooks } from "./chat-lorebook-runtime.ts";
import { LorebookError } from "./chat-lorebook.ts";
import { ScheduleError } from "./chat-schedule.ts";
import { scheduleReminders, setReminderChangedListener } from "./schedule-reminder-runtime.ts";
import { hostTimeZone, isTimeZoneSetting, supportedTimeZones } from "./time-zone.ts";
import { chatTimeZone, chatTimeZoneState, setChatTimeZone } from "./chat-time-zone.ts"; // v0.8.18.0
import { AKANE_CHAT_VERSION, CHAT_HOST, closeConsoleLog, consoleVisible } from "./console-timestamp.ts";
import { characterManagementPostOnly, chatModelEntries, IndependentCharacterInterfaceManager, independentCharacterFile } from "./independent-character-interface.ts";
import { readBody } from "./request-body.ts"; // v0.8.23.3.1 (T102): the one reader of a request's body
import { detailedDiagnostic } from "./detailed-diagnostics.ts";
import { attachmentContentDisposition, cardDownloadFileName } from "./card-download.ts";
import { llmActivityNamesSettled, llmActivityOnStandby, migrationWriting, selfRestartAllowed, startAllowed, serviceStatuses, startService, startServiceProcess, ServiceStartError, type ServiceDeps } from "./on-demand-services.ts";
import { requestWholeShutdown, runLauncherStopProcess, stopAllRunning, WholeShutdownError } from "./whole-shutdown.ts";
import { STOPPING_ALL_MESSAGE } from "./on-demand-services.ts";
import { alwaysOnOf, setAlwaysOn, banCharacter, bannedCharacters, CharacterLifecycleError, readRegistry, registerNewCharacter, restoredRegistrationComplete, isLoopbackPortOpen, startCharacterProcess, unbanCharacter, type LifecycleDeps } from "./character-lifecycle.ts";
import { existsSync as fileExists, mkdirSync as makeDir, writeFileSync as writeFileText } from "node:fs";
import { StoredDataError, sayStoredDataErrors, sayUnlessSaid, storedJson, storedObject, storedText } from "./stored-file.ts";
import { requiredStoredObject, storedModelsIfThere, storedModelsOf, type StoredModels } from "./stored-object.ts";
import { remoteHostOf } from "./new-character.ts"; // v0.8.18.5
import { FileDialogError, pickFile } from "./file-dialog.ts"; // v0.8.18.7: [Browse...] of the local servers' screen
import { FolderDialogError, pickFolder } from "./folder-dialog.ts"; // v0.8.19.112: [Settings] of the backup folder (D4C's, the same file)
import { BackupError, backupFolderProblem, checkedBackup, installBackupSchedule, readBackupStatus, startBackup, BACKUP_FIELDS } from "./backup.ts"; // v0.8.19.112
import { ISSUE_REPORT_FILE, ISSUE_REPORT_MIME, issueReportLink, issueText, readIssueReport } from "./public-report.ts"; // 0.9.7 (T212)
import { PUBLIC_REPOSITORY, UpdateError, createNodeReleaseCheck, createUpdateCheck, keepNodeChoice, nodeRuntimeState, startUpdate, updateCandidates, updateRun, updateTargetProblem } from "./update.ts"; // v0.8.19.225
import { ModelCatalogError, createModelCatalogCheck, waitingHere } from "./model-catalog.ts"; // T191; A541-01: waitingHere
import { scheduleChangeAllowed, scheduleOperation } from "./schedule-request.ts"; // T191 (R24/T54: scheduleRequest by its parts)
import { acceptLanguageUiLocale, uiLocaleCodes } from "./ui-locale.ts"; // v0.8.19.15: [UI language] "Auto"
import { uiLanguageAnswer } from "./ui-languages.ts"; // T164: the UI languages the user adds
import { UiTranslationError, addUiLanguage, createUiTranslationRunner, languageToTranslate, uiLanguagesWithUntranslated } from "./ui-language-translation.ts"; // T165: [Add language] / [Translate the rest]
import { linkLocalEmbedding } from "./local-set.ts"; // v0.8.18.7: the local LLM's set (its Embedding)
import { SpeechPresentations, speechStreamEvent } from "./chat-stream.ts";
import { checkApiKey, serviceRouterModel, type CheckRecorder, hasNoFreeUse, serviceModelList, serviceModelRefusal, whereStoppedOf, forgetRouterKeyProven, httpAnswerText, type RouterAnswerRefusal, noteRouterKeyProven, refusalText, routerEmbeddingAnswer, routerModelRefusal, saidWithout, takeRouterKeyProven, type ApiKeyRefusal, type KeyModel, type PictureCheck } from "./api-key-check.ts"; // v0.8.22.41
import { noAnswerReason, serviceSaid, sparseServerLoading } from "./service-said.ts"; // v0.8.22.41; v0.8.22.95 sparseServerLoading
import { API_KEY_SLOT_ENVS, apiKeySlotEnv, characterEnvApiKeyStatus, characterEnvPath, envValues, independentCharacterSourceDir, isUsableKey, setCharacterEnvApiKey, setSourceApiKey, sourceApiKeyStatus, SourceApiKeyError } from "./source-api-keys.ts";
import { addedModel, characterDir, firstDefaultModel, firstKeyModel, type FirstLlm, sourceHasLlm, sourceHasLocalModel, sourceModelOptions, sourceModelRoutes, writePendingDefaultModel, writePendingModel, writeSettingsDefaultModel } from "./default-model.ts";
import { cardBudget } from "./card-budget.ts";
import { addCustomModels, changeCustomModels, followCustomModels, createCustomModel, deleteCustomModel, handCustomModels, type CustomModelCharacter } from "./custom-model-files.ts"; // v0.8.18.11; v0.8.19.161: addCustomModels; v0.8.19.219: changeCustomModels
import { customModelUsers, ROUTER_EMBEDDING_PROVIDER, ROUTER_IMAGE_PROVIDER } from "./custom-models.ts"; // v0.8.19.219; v0.8.22.45: the router's Embedding models
import { isRouterModelId, type KeptModel, type ModelUse, ofRouter, ROUTER_PROVIDER, type RouterAt, routerChange, type RouterChange, routerEnvOf, routerEmbeddingChange, routerEmbeddingsOf, routerEmbeddingsUnchanged, routerEntriesUnchanged, routerImageChange, routerImagesOf, routerImagesUnchanged, type RouterImageInfo, routerModelsOf, routerUrlOf, type RouterEmbeddingInfo, type RouterModelInfo } from "./router-models.ts"; // v0.8.19.219; v0.8.19.222 routerEntriesUnchanged
import { openRouterSignIn, SIGN_IN_CALLBACK, SignInError } from "./openrouter-sign-in.ts"; // T346
import { SERVICE_ROUTERS, serviceRouterOf, type ServiceRouter } from "./service-routers.ts"; // T346
import { freeRouterSlot, isRouterSlot, routerKeyOfModel, routerNumber, routerSlotOfEnv } from "./router-slots.ts"; // v0.8.22.61: several routers
import { candidateLanguages, customEntriesOf, newCandidatesOf } from "./local-llm-catalog.ts"; // v0.8.19.161: the local LLM candidates; v0.8.19.177: customEntriesOf
import { handServedLlms } from "./served-llm-hand-over.ts"; // v0.8.19.178
import { testImageModel, unlimitedFetch, stopDrawing, type ImageCallRecorder } from "./image-generation.ts"; // T200: stopDrawing; // v0.8.19.180; v0.8.22.48: the test picture of a router's image model typed by name
import { ModelDetailsError, readModelDetails, readSourceEmbedding, readSourceImageModel, sourceImageModelIfThere, readSourceImageModels, saveModelDetails, saveSourceEmbedding, saveSourceImageModels, sourceEmbeddingChange, sourceImageModelsChange, writePendingEmbedding, writePendingEntry, writePendingImageModels, testSourceImageModel, drawWithSourceImageModel, refreshServedImageModels } from "./model-details.ts";
import { checkImageServer, mergeServedImageModels } from "./image-server-choice.ts";
import { imageServersMoved, servedImageAddress } from "./image-entrance.ts"; // v0.8.19.205
import { localModelLabel, validateImageModels, type ImageModelEntry } from "./models-file.ts"; // v0.8.19.32: the names of the local LLMs found on a server PC
import { isUserIconKind, listUserIcons, removeUserIcon, saveUserIcon, userIconDirOf, userIconFile, UserIconError, userIconKeyOfHex, type UserIconKind } from "./user-icons.ts"; // v0.8.19.121: the user's own pictures
import { chatReferences, createImagePartner, deleteImagePartner, imagePartner, imagePartners, ImagePartnerError, ImagePartnerJobs, setChatReferences, updateImagePartner, type ImagePartner } from "./image-partners.ts"; // v0.8.19.19; v0.8.19.23: the reference images
import { IMAGE_CHAT_ACTIVITY_ID, IMAGE_CHAT_ACTIVITY_NAME, imageChatRecorder, llmActivityPost } from "./image-chat-activity.ts"; // v0.8.19.11 // v0.8.15.174; v0.8.19.4: mergeServedImageModels
import { tellNewErrorsLogged, tellerRecordFile, type ErrorNoticeDeps } from "./error-notices.ts"; // v0.8.22.2 (the recent errors are read by error-notices.ts; the Settings page asks Heaven's Door since v0.8.22.1)
import type { ChatId, StoredMessage } from "./types.ts";
import { cyberizationRequests } from "./cyberization-requests.ts";
import { forkConsents } from "./fork-consents.ts";
import { folderSummary, followUpChatTitle } from "./chat-folders.ts";
import { removeLeftoverTempFiles } from "./durable-file.ts";
import { browserHostName, isOwnOrigin, lanSources, listenHost, refuseForeignHost, servedLanHosts } from "./loopback-host.ts";
import { lanAddressesOfThisPc, lanNetworkCheck, openLanFirewall, openMissingLanRules, startLanAccess } from "./lan-access.ts"; // T192
import { createMermaidLibrary, MERMAID, mermaidFramePolicy } from "./mermaid-library.ts"; // T322
import { createScreenPresence, screenSeenLately } from "./screen-presence.ts"; // v0.8.19.158
import { holdInstanceLockOrEnd } from "./instance-lock.ts";
import { ensureDefaultCharacters, sharedDefaultCharacterIds, defaultCharactersWaitedFor, CONCIERGE_KIND, BUTLER_KIND, type ConciergeDeps, type CreationResult } from "./concierge.ts";
// v0.8.15.175 (a report: a download over IPv6 ran at a fraction of IPv4's speed, and Node takes IPv6 first when a
// name has both): every program of Yaori connects over IPv4 first (the cloud APIs, Hugging Face, Misskey ...); IPv6
// is still used when a name has no IPv4 address. Set before the first request; the same line is in each server.ts.
import { SERVER_DIRS, characterSourceDir, installRootFrom, serverDir, type ServerName } from "./install-layout.ts"; // v0.8.16.0
import { localCurrent } from "./local-current.ts"; // v0.8.19.64
import { shownItems, switchedBeforeRemoval, unheardOf, type InstalledItem, type RemovalDeps } from "./local-removal.ts"; // the list "On this PC", its removal
import { sourceEnvValues, writePendingFields, handNewImageModels, moveImageServerUrl /* v0.8.19.205 */, editableDefaultModel, defaultModelDetailsFailure /* v0.9.62 T54 */ } from "./model-details.ts"; // v0.8.19.64; v0.8.19.177: handNewImageModels
import { createLocalSetupRunner, handleLocalSetupRoute, removalIdsOf } from "./local-setup.ts"; // v0.8.16.3: "Install on this PC" from inside [Detailed settings]
import { setDefaultResultOrder } from "node:dns";
setDefaultResultOrder("ipv4first");

// v0.8.13.32: one running copy (instance-lock.ts); a second start ends here, before anything is opened.
await holdInstanceLockOrEnd("Akane Chat");

// config/settings.json ports.akaneChat (validated strictly at configuration load).
const PORT = getChatPort();
const CHAT_URL = `http://${CHAT_HOST}:${PORT}/`;
// T192: [Use from other devices on the LAN] as it was when Akane Chat started (lan-access.ts); before the headers that name the LAN addresses
const LAN_AT_START = getLanAccess();
const LAN_SERVED_AT_START = startLanAccess(LAN_AT_START, () => lanAddressesOfThisPc(installRootFrom()), consoleVisible);
const VERSION = AKANE_CHAT_VERSION;
/**
 * T189 (audit 0.8.23.52 MA-03, MA-04): Akane Chat's calls in AI Model Activity for one operation (a save of a key or of the router,
 * a test picture): AI Model Activity's settings are read once for it (R16), before any request, out of the checks' catch (R10).
 * `check`: what a check generates (purpose connection_check, api-key-check.ts); `picture`: a picture drawn (image_generation).
 */
function akaneChatCallsOf(): { check: ImageCallRecorder; picture: ImageCallRecorder } {
    const post = llmActivityPost(llmActivityPortIfThere());
    return { check: imageChatRecorder(post, VERSION, Date.now, undefined, undefined, "connection_check"), picture: imageChatRecorder(post, VERSION) };
}
/** T189: the recorder of an operation that draws one test picture and generates nothing else. */
const akaneChatCalls = (): ImageCallRecorder => akaneChatCallsOf().picture;
const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(moduleDir, "../public");
const CONTENT_TYPES: Record<string, string> = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
};
const SECURITY_HEADERS: Record<string, string> = {
    "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer",
    "cross-origin-resource-policy": "same-origin",
    // v0.8.13.17: frame-src: LLM Activity is shown inside the chat screen (pages on this computer only).
    // v0.8.15.117: without http://[::1]:* — an IPv6 address is not a host source in CSP, and the browser dropped it with
    // a console error on every page. T192: and this PC's LAN addresses while they are served (lan-access.ts).
    "content-security-policy": `default-src 'self'; base-uri 'none'; frame-ancestors 'none'; frame-src http://127.0.0.1:* http://localhost:*${lanSources()}; form-action 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'`,
};
let startupReady = false;
let shutdownInProgress = false;
let shutdownPromise: Promise<void> | null = null;
const browserEventClients = new Set<ServerResponse>();
const activeRequests = new Set<Promise<unknown>>();
const speechPresentations = new SpeechPresentations();
/**
 * v0.8.19.19: the image partners' jobs (image-partners.ts). The picture is drawn whether or not a page is
 * open; the "drawing" bubble is a speech presentation of the partner (a reloaded page shows it again).
 */
const imagePartnerJobs = new ImagePartnerJobs({
    draw: (partner, prompt, references) => drawWithSourceImageModel(independentCharacterSourceDir(INSTALL_ROOT), { imageModel: partner.imageModel, prompt, ...(partner.size ? { size: partner.size } : {}), ...(partner.timeoutSeconds !== undefined ? { timeoutSeconds: partner.timeoutSeconds } : {}), ...(partner.referenceStrength !== undefined ? { referenceStrength: partner.referenceStrength } : {}) /* v0.8.19.63 */, ...(references.length ? { references } : {}) }, fetch,
        imageChatRecorder(llmActivityPost(llmActivityPortIfThere()), VERSION, Date.now, { id: partner.id, name: partner.name })) as never,
    pictureOf: async (id) => { const { ref, bytes } = await loadAttachmentBinary(id); return ref.mimeType === "image/png" || /\.png$/iu.test(ref.name) ? bytes : null; },
    storePicture: (chatId, fileName, png) => storeAttachment(fileName, "image/png", png, chatId),
    append: async (chatId, partner, content, generationId, attachments) => {
        reloadChats(true); if (!isChatId(chatId)) return;
        const { message, appended } = await appendIndependentCharacterMessage(chatId as ChatId, content, { instanceId: partner.id, speakerName: partner.name, generationId, attachments });
        speechPresentations.committed(chatId, partner.id, generationId);
        if (appended) publishEvent("chat-updated", { chatId, messageId: message.id, source: "image-partner" });
    },
    drawing: (chatId, partner, generationId, text, startedAt) => {
        const event = { type: text === null ? "cancel" : "presentation", speakerId: partner.id, speakerName: partner.name, generationId, text: text ?? "", revealed: text === null ? 0 : [...text].length, mode: "", timestamp: startedAt } as const;
        speechPresentations.record(chatId, event as never);
        if (activeUserIsMember(chatId)) publishEvent("chat-stream", { chatId, event });
    },
    languageOf: (chatId) => (isChatId(chatId) ? resolveConversationLanguage(chatId as ChatId) : getUiLocale()), // v0.8.19.168: the chat's language
    log: (line) => console.log(line),
});
/** v0.8.19.19: whether an image model of IC-Source can draw now (an image partner is made only with one). */
function imagePartnerOf(id: string): ImagePartner | undefined { return imagePartner(id); } // v0.8.20.13 (R10): an image-partners.json that cannot be read is an error (it was "not an image partner")
/** v0.8.19.23: an image partner's image model as IC-Source names it (its label and provider); the ID when it is gone. */
function imagePartnerModel(partner: ImagePartner): { label: string; provider: string } {
    const found = sourceImageOptions().find((option) => option.id === partner.imageModel);
    return found ? { label: found.label, provider: found.provider } : { label: partner.imageModel, provider: "local" };
}
/**
 * v0.8.20.13 (R10): IC-Source's folder, or null while this installation has none. A folder whose package.json is there and
 * cannot be read is an error (source-api-keys.ts), where five readers here took every failure for "no IC-Source".
 */
function sourceDirIfThere(): string | null {
    try { return independentCharacterSourceDir(INSTALL_ROOT); }
    catch (error) { if (error instanceof SourceApiKeyError) return null; throw error; }
}
/** v0.8.20.13 (R10): IC-Source's image models that can be used now; none while there is no IC-Source or it has no models.json. One that cannot be read is an error (it was "no image models"). */
function sourceImageOptions(): ReturnType<typeof readSourceImageModel>["options"] {
    const sourceDir = sourceDirIfThere();
    return (sourceDir === null ? null : sourceImageModelIfThere(sourceDir))?.options ?? [];
}
/** v0.8.19.26: the provider of an image model of IC-Source that can draw now (an OpenAI one takes only its sizes), else undefined. */
function imageModelUsable(id: string): string | undefined {
    return sourceImageOptions().find((option) => option.id === id)?.provider;
}
function imagePartnerSummary(partner: ImagePartner) { return { id: partner.id, name: partner.name, imageModel: partner.imageModel, ...(partner.size ? { size: partner.size } : {}), ...(partner.timeoutSeconds !== undefined ? { timeoutSeconds: partner.timeoutSeconds } : {}), ...(partner.referenceStrength !== undefined ? { referenceStrength: partner.referenceStrength } : {}) /* v0.8.19.63 */, producerUserId: partner.producerUserId, createdAt: partner.createdAt }; }
const independentCharacterInterface = new IndependentCharacterInterfaceManager({
    tellErrors: () => tellNewErrorsLogged(errorNoticeDeps), // v0.8.22.2
    errorRecord: (instanceId) => tellerRecordFile(errorNoticeDeps, instanceId), // T294
    // v0.8.13.2: a Character asked to go to the hospital: its 1:1 chat shows "Go to the hospital?" to the producer.
    onCyberizationRequested: (chatId, instanceId, requestId) => {
        consoleVisible(`[Cyberization] ${independentCharacterInterface.characterNameFor(instanceId) ?? instanceId} asks to go to the hospital (${requestId}).`);
        publishEvent("cyberization-updated", { chatId });
    },
    onAvatarUpdated: async (instanceId, avatarRevision) => { publishEvent("avatar-updated", { instanceId, avatarRevision }); },
    // v0.8.13.59: a Character declared its owner USER: the talk lists change (its individual chat is the owner's).
    onProducerDeclared: (instanceId) => { publishEvent("chat-updated", { chatId: instanceId, source: "producer-declared" }); },
    // The chat header follows a Character's connection and the model it reports (e.g. after its settings were saved).
    onDisplayStatusChanged: (instanceId) => { publishEvent("character-status-updated", { instanceId }); },
    // v0.8.10.9: live speech is relayed only to chats the Character currently takes part in.
    onSpeechFrame: (instanceId, type, envelope) => {
        const chatId = envelope.chatId ?? "";
        if (!CHATS[chatId]?.participantIds.includes(instanceId)) return;
        const event = speechStreamEvent(instanceId, type, envelope, independentCharacterInterface.characterNameFor(instanceId));
        if (!event) return;
        // Recorded for every chat (a reloaded page asks for it), shown live only to a member USER.
        speechPresentations.record(chatId, event); if (activeUserIsMember(chatId)) publishEvent("chat-stream", { chatId, event });
    },
    onOutboxClosed: (instanceId) => {
        for (const { chatId, generationId } of speechPresentations.dropSpeaker(instanceId)) {
            publishEvent("chat-stream", { chatId, event: { type: "cancel", speakerId: instanceId, speakerName: independentCharacterInterface.characterNameFor(instanceId) ?? instanceId,
                generationId, text: "", revealed: 0, mode: "", timestamp: new Date().toISOString() } });
        }
    },
    // One visible line per answer a Character gave (its own decision; Akane Chat only records it).
    onChatCreated: (chatId, instanceId, title, inviteeIds) => {
        consoleVisible(`[ChatCreate] ${independentCharacterInterface.characterNameFor(instanceId) ?? instanceId} created "${title}" (${chatId}) and invited ${inviteeIds.join(", ")}`);
        publishEvent("chat-updated", { chatId, source: "character-created-chat" });
    },
    onInvitationAnswered: (chatId, instanceId, accept, reason) => {
        consoleVisible(`[Invitation] ${independentCharacterInterface.characterNameFor(instanceId) ?? instanceId} ${accept ? "accepted" : "declined"} the invitation to ${chatId}${reason ? ` (${reason})` : ""}`);
        publishEvent("chat-updated", { chatId, source: "invitation" });
    },
    onMessageCommitted: (message) => { speechPresentations.committed(message.chatId, message.speakerId, message.generationId); publishEvent("chat-updated", { chatId: message.chatId, messageId: message.id, source: "character" }); },
});

function json(res: ServerResponse, status: number, value: unknown): void {
    const body = JSON.stringify(value);
    res.writeHead(status, { ...SECURITY_HEADERS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "content-length": Buffer.byteLength(body) });
    res.end(body);
}
function text(res: ServerResponse, status: number, value: string, type = "text/plain; charset=utf-8"): void {
    res.writeHead(status, { ...SECURITY_HEADERS, "content-type": type, "cache-control": "no-store" }); res.end(value);
}
function isAllowedBrowserOrigin(req: IncomingMessage): boolean { return isOwnOrigin(req.headers.origin, PORT); } // T192: this PC's LAN addresses too, while served
/**
 * v0.8.19.160 (AI Model Activity's POWER icon, lit, does what the burger menu's POWER does): AI Model Activity's own
 * page (its address on this computer) may ask to quit everything or the chat, and read the answer; any other page as
 * mutationAllowed.
 */
function shutdownAllowed(req: IncomingMessage, res: ServerResponse): boolean {
    if (!selfRestartAllowed("llmActivity", req.headers.origin, serviceDeps().portOf)) return mutationAllowed(req, res);
    res.setHeader("access-control-allow-origin", String(req.headers.origin)); res.setHeader("vary", "origin");
    if (shutdownInProgress) { json(res, 503, { error: "Akane Chat is shutting down." }); return false; }
    return true;
}
function mutationAllowed(req: IncomingMessage, res: ServerResponse): boolean {
    if (!isAllowedBrowserOrigin(req)) { json(res, 403, { error: "Cross-origin request denied" }); return false; }
    if (shutdownInProgress) { json(res, 503, { error: "Akane Chat is shutting down." }); return false; }
    return true;
}
async function readJsonBody(req: IncomingMessage): Promise<unknown> { const body = await readBody(req); try { return JSON.parse(body.toString("utf8") || "{}"); } catch { throw new Error("Invalid JSON body."); } }
function decodePathPart(value: string | undefined): string | undefined { if (!value) return undefined; try { return decodeURIComponent(value); } catch { return undefined; } }
function validPngImage(buffer: Buffer): boolean { return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])); }
/** v0.8.19.0: the number of registered Characters (the Concierge and the Butler too) from which the migration's button is in Settings. */
const MIGRATION_IN_SETTINGS_CHARACTERS = 5;
/**
 * v0.8.19.0: whether [Move Characters from another system] is in Settings (not the menu): after a migration that succeeded
 * (D4C says so: POST /api/admin/migration-completed) or with five registered Characters or more. Kept once true.
 */
function migrationInSettings(registered: number): boolean {
    if (getUiMigrationInSettings()) return true;
    if (registered < MIGRATION_IN_SETTINGS_CHARACTERS) return false;
    try { markUiMigrationInSettings(); console.log(`[Settings] ${registered} Characters are registered: the migration from other systems is in Settings from now on.`); }
    catch (error) { console.error(`[Settings] ui.migrationInSettings could not be saved: ${error instanceof Error ? error.message : String(error)}`); }
    return true;
}
function publicInfo() {
    const users = getUsersConfig();
    const characters = independentCharacterInterface.publicSummary();
    return {
        settingsMode: getUiSettingsMode(), migrationInSettings: migrationInSettings(Array.isArray(characters.instances) ? characters.instances.length : 0), // v0.8.19.0
        version: VERSION, port: PORT, mode: "ui-shared-space", activeUserId: users.activeUserId, users: users.users,
        // v0.8.18.0: timeZone is the zone of all chats (the PC's when its setting is "local"); each chat has its own in /api/chats.
        locale: getUiLocale(), timeZone: getUiTimeZone(), timeZoneSetting: getUiTimeZoneSetting(), localTimeZone: hostTimeZone(), timeZones: supportedTimeZones(),
        independentCharacters: characters,
        attachments: { supportedExtensions: SUPPORTED_ATTACHMENT_EXTENSIONS }, configPaths: configPaths(), // v0.8.22.101 (T86): no attachments.maxBytes (no limit)
        issueReportFile: ISSUE_REPORT_FILE, // 0.9.7 (T212): the file of a report of Yaori's errors (issue-report.js)
    };
}
function openBrowserEventStream(req: IncomingMessage, res: ServerResponse): void {
    if (!isAllowedBrowserOrigin(req)) { json(res, 403, { error: "Cross-origin request denied" }); return; }
    res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", connection: "keep-alive" });
    res.write(": connected\n\n"); browserEventClients.add(res); res.once("close", () => browserEventClients.delete(res));
}
/**
 * v0.8.15.86 (item 5 of the review of v0.8.15.74): a page that stops reading its event stream (the connection
 * open, nothing read) made the unsent events pile up in memory without end. Past MAX_SSE_BUFFERED_BYTES unsent, the
 * stream is closed; the page's EventSource connects again and reads the state afresh (app.js "open").
 */
const MAX_SSE_BUFFERED_BYTES = 4 * 1024 * 1024;
/**
 * v0.8.22.108 (T87): what is weighed is what was left unsent before this event, so one event of any size (a long message) is
 * written; until then the event itself counted, and a page was closed whenever one event was larger than 4 MiB.
 */
function sendBrowserEvent(client: ServerResponse, event: string): void {
    if (client.writableLength > MAX_SSE_BUFFERED_BYTES) { client.destroy(); return; }
    if (!client.destroyed) client.write(event);
}
function publishEvent(eventName: "chat-updated" | "chat-stream" | "cyberization-updated" | "fork-consent-updated" | "schedule-updated" | "schedule-reminders-updated" | "avatar-updated" | "character-status-updated" | "api-keys-updated" | "shutdown-all-failed" | "user-icons-updated", payload: unknown): void {
    const event = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of [...browserEventClients]) { try { sendBrowserEvent(client, event); } catch { client.destroy(); } if (client.destroyed) browserEventClients.delete(client); }
}
function broadcastBrowserEvent(eventName: "shutdown-start" | "shutdown-complete", closeAfter = false): void {
    const event = `event: ${eventName}\ndata: {}\n\n`;
    for (const client of [...browserEventClients]) { try { if (!client.destroyed) client.write(event); if (closeAfter && !client.destroyed) client.end(); } catch { client.destroy(); } if (closeAfter || client.destroyed) browserEventClients.delete(client); }
}
// A changed conversation language (explicit selection or a confirmed auto switch) is sent to the chat's Characters.
setConversationLanguageChangedListener((chatId) => { void independentCharacterInterface.broadcastChatSync(chatId); });
// v0.8.15.9: a chat with no chosen and no detected language talks in the UI language (top left of the menu).
setConversationLanguageFallbackSource(() => getUiLocale());
setScheduleChangedListener((chatId, revision) => { publishEvent("schedule-updated", { chatId, revision }); publishEvent("schedule-reminders-updated", { chatId }); });
setReminderChangedListener((chatId) => publishEvent("schedule-reminders-updated", { chatId }));

/** Is the USER active in Akane Chat a member of this chat? (The browser acts as the active USER.) */
function activeUserIsMember(chatId: string): boolean { try { return chatHasUser(chatId, getActiveUserProfile().id); } catch { return false; } }
/** Per-chat USER actions are for the chat's USER members only. Answers 403 and returns false otherwise. */
function memberAllowed(res: ServerResponse, chatId: string): boolean {
    if (activeUserIsMember(chatId)) return true;
    json(res, 403, { error: "The active USER is not a member of this chat.", code: "not_member" }); return false;
}
function messagePreview(message: StoredMessage | undefined): string {
    if (!message) return "";
    const clean = message.content.replace(/\s+/gu, " ").trim();
    return clean.length > 100 ? clean.slice(0, 97) + "..." : clean || (message.attachments?.length ? message.attachments.map((item) => item.name).join(", ") : "");
}
async function chatSummary(chatId: string) {
    // v0.8.15.88 (SA-03 of the review of v0.8.15.74): from the chat's digest (storage.ts chatDigest), not its whole record.
    const chat = CHATS[chatId]!; const digest = await chatDigest(chatId); const last = digest.last ?? undefined;
    let title = chat.title;
    if (chat.kind === "individual") {
        // v0.8.10.5.4: the Character's own current name first; a Character that has not spoken yet is no longer
        // shown by its ID. Without it (not connected since Akane Chat started), the name it last spoke under.
        const named = digest.lastCharacter;
        title = independentCharacterInterface.characterNameFor(chat.id) ?? (named && storedSpeakerName(named).trim() ? storedSpeakerName(named) : title);
        if (chat.id.startsWith("img-")) title = chat.title; // v0.8.19.19: an image partner: its name in image-partners.json
    }
    const lastCharacterMessage = digest.lastCharacter;
    // v0.8.13.4: the talk-list folder ({ key, kind, name, characterId? } or null); a Character's folder shows its current name.
    const folder = folderSummary(chat.folder, (id) => independentCharacterInterface.characterNameFor(id) ?? (id === chat.id ? title : undefined));
    const partner = chat.kind === "individual" ? imagePartnerOf(chat.id) : undefined; // v0.8.19.19
    const partnerModel = partner ? imagePartnerModel(partner) : undefined; // v0.8.19.23: its image model (the header, its icon)
    return { id: chat.id, title, kind: chat.kind, state: chat.state, folder, participantIds: [...chat.participantIds], userIds: [...chat.userIds], characterConnected: partner ? true : independentCharacterInterface.chatConnected(chat), ...(partner && partnerModel ? { imagePartner: { imageModel: partner.imageModel, label: partnerModel.label, provider: partnerModel.provider } } : {}),
        models: partner && partnerModel ? [{ characterId: partner.id, characterName: partner.name, connected: true, model: partnerModel.label, thinking: null }] : chatModelEntries(chat.participantIds, digest.lastNamedBySpeaker, (id) => independentCharacterInterface.participantDisplay(id)),
        lastCharacterMessageId: lastCharacterMessage?.id ?? null,
        timeZone: chatTimeZone(chat.id), // v0.8.18.0: the zone its times are shown in
        lastMessage: last ? { id: last.id, speakerName: storedSpeakerName(last), timestamp: last.timestamp, content: messagePreview(last) } : null };
}

/**
 * v0.8.19.157 (tabs only for the chat, Settings and AI Model Activity): [Compare AI models] (compare.html) is drawn over the page
 * that opens it: this page, or Heaven's Door's Character editor (another port). Only it may be framed, by pages of this computer.
 */
const FRAMED_PAGES: readonly string[] = ["compare.html"];
/**
 * T322: the frame a Mermaid diagram is drawn in (mermaid-diagram.js), framed by the chat's pages in a sandbox without an origin, with a
 * policy of its own (mermaid-library.ts mermaidFramePolicy). The frame being of no origin, its scripts and its style sheet are served
 * to any origin (they hold nothing of the user).
 */
const MERMAID_FRAME = "mermaid-frame.html";
const MERMAID_FRAME_FILES: readonly string[] = ["mermaid-frame.js", "mermaid-frame.css"];
/** The headers of a page other pages of this PC (and of the LAN while it is let in) may frame: `policy` gives its Content-Security-Policy from those sources. */
function framedHeaders(policy: (ancestors: string) => string): Record<string, string> {
    const { "x-frame-options": denied, ...others } = SECURITY_HEADERS;
    void denied;
    return { ...others, "content-security-policy": policy(`'self' http://127.0.0.1:* http://localhost:*${lanSources()}`) };
}
/** T322: the headers of what the diagrams' frame loads: a frame of no origin may load them. */
const ANY_ORIGIN_HEADERS: Record<string, string> = { ...SECURITY_HEADERS, "cross-origin-resource-policy": "cross-origin" };
function pageHeaders(relative: string): Record<string, string> {
    if (relative === MERMAID_FRAME) return framedHeaders(mermaidFramePolicy);
    if (MERMAID_FRAME_FILES.includes(relative)) return ANY_ORIGIN_HEADERS;
    if (!FRAMED_PAGES.includes(relative)) return SECURITY_HEADERS;
    return framedHeaders((ancestors) => SECURITY_HEADERS["content-security-policy"]!.replace("frame-ancestors 'none'", `frame-ancestors ${ancestors}`));
}
/** v0.8.19.110 ([Compare AI models] was English while [UI language] was Auto): the pages served in the screen language. */
const PAGES_IN_UI_LANGUAGE: readonly string[] = ["index.html", "compare.html"];
/** The page with the screen language as its <html lang>: the chosen one, or for "Auto" the request's Accept-Language (nothing is saved here). */
function pageInUiLanguage(req: IncomingMessage, body: Buffer): Buffer {
    const shown = getUiLocaleSetting() === UI_LOCALE_AUTO ? (acceptLanguageUiLocale(req.headers["accept-language"], uiLocaleCodes(publicDir, INSTALL_ROOT)) ?? getUiLocale()) : getUiLocale();
    const lang = /^[A-Za-z0-9_-]{2,20}$/u.test(shown) ? shown : "en";
    return Buffer.from(body.toString("utf8").replace(/<html lang="[^"]*">/u, `<html lang="${lang}">`), "utf8");
}
/** T164: the file to send for a path of public/: the user's own for a bundle of a UI language the user added; null when the list of the UI languages (with the user's) was answered here. */
function staticFileOf(res: ServerResponse, relative: string, productFile: string): string | null {
    const own = uiLanguageAnswer(INSTALL_ROOT, publicDir, relative);
    if (own === null) return productFile;
    if ("file" in own) return own.file;
    res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify(own.registry));
    return null;
}
async function serveStatic(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const raw = (req.url ?? "/").split("?", 1)[0] ?? "/";
    let decoded: string; try { decoded = decodeURIComponent(raw); } catch { text(res, 400, "Bad request"); return; }
    const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
    const productFile = path.resolve(publicDir, relative);
    if (!(productFile === publicDir || productFile.startsWith(publicDir + path.sep))) { text(res, 403, "Forbidden"); return; }
    const file = staticFileOf(res, relative, productFile);
    if (file === null) return;
    try { const info = await stat(file); if (!info.isFile()) throw Object.assign(new Error("Not found"), { code: "ENOENT" }); let body = await readFile(file);
        // v0.8.10.3.3: the page is served in the chosen screen language from the start, so the browser does not
        // treat it as English (and offer to translate it) before the script switches the language.
        // v0.8.19.15: for "Auto", the language of the request's Accept-Language (nothing is saved here).
        if (PAGES_IN_UI_LANGUAGE.includes(relative)) body = pageInUiLanguage(req, body);
        res.writeHead(200, { ...pageHeaders(relative), "content-type": CONTENT_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store" }); res.end(body); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") text(res, 404, "Not found"); else throw error; }
}
function adminId(url: string | undefined, resource: "users" | "groups"): string | undefined { const match = new RegExp(`^/api/admin/${resource}/([^/?]+)$`, "u").exec((url ?? "").split("?", 1)[0]!); return decodePathPart(match?.[1]); }
function userImageId(url: string | undefined): string | undefined { const match = /^\/api\/admin\/users\/([^/?]+)\/image$/u.exec((url ?? "").split("?", 1)[0]!); return decodePathPart(match?.[1]); }

/**
 * v0.8.19.158 (a Character lives without a screen; one checked Always on is never stopped automatically; a server without a
 * screen ends after a while): ten minutes after the last page of Akane Chat and of every other screen (asked of each, GET
 * /api/screen) beat, the Launcher's stop-all runs with YAORI_STOP_SCREENLESS=1: it stops everything but the Characters set always
 * on (and the local servers while one is kept). Akane Chat never stops a Character itself (whole-shutdown.ts).
 */
const screens = createScreenPresence({ onScreenless: stopWithoutScreens, screenElsewhere: anotherScreenSeen });
async function anotherScreenSeen(): Promise<boolean> {
    const running = (await serviceStatuses(serviceDeps())).filter((status) => status.running && status.url);
    return (await Promise.all(running.map((status) => screenSeenLately(status.url)))).some(Boolean);
}
function stopWithoutScreens(): void {
    consoleVisible("[Shutdown] no screen for ten minutes: the Launcher stops the servers and the Characters not set always on.");
    try {
        requestWholeShutdown({ installRoot: INSTALL_ROOT, runLauncherStop: (dir, onExit) => runLauncherStopProcess(dir, onExit, process.platform, { YAORI_STOP_SCREENLESS: "1" }),
            onFailed: (logPath) => { console.error(`[ERROR] [Shutdown] the Launcher could not stop the servers without a screen; see ${logPath}`); } });
    } catch (error) { console.error(`[ERROR] [Shutdown] the servers without a screen were not stopped: ${error instanceof Error ? error.message : String(error)}`); }
}
function refusedOrScreen(req: IncomingMessage, res: ServerResponse): boolean { return refuseForeignHost(req, res) || screens.answer(req, res); }
const server = createServer((req, res) => {
    if (refusedOrScreen(req, res)) return;
    const startedAt = Date.now();
    res.once("finish", () => {
        const pathname = (req.url ?? "").split("?", 1)[0] ?? "";
        if (pathname.startsWith("/api/")) detailedDiagnostic("HTTP", `${req.method ?? "?"} ${pathname} -> ${res.statusCode} (${Date.now() - startedAt}ms)`);
    });
    const job = handle(req, res).catch((error) => {
        console.error(`[HTTP] ${req.method} ${req.url}: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
        if (!res.headersSent) json(res, 500, { error: error instanceof Error ? error.message : String(error) }); else if (!res.writableEnded) res.end();
    });
    activeRequests.add(job); void job.finally(() => activeRequests.delete(job));
});

/**
 * v0.8.15.19: an installed screen's port comes only from its own config/settings.json. Missing, unreadable or without
 * the port: an error that names the file and the reason (no default ports).
 */
// v0.8.16.0: the root of the deployment (install-layout.ts: this program runs in servers/akane-chat, two levels below it).
const INSTALL_ROOT = installRootFrom();
/**
 * v0.8.22.2: what error-notices.ts needs of this program: the registered Characters (whose logs are read), the Concierges and
 * Butlers that have an individual chat with the size of its file (the larger is the one the user mainly talks with), and the
 * calendar's way of telling a Character.
 */
const errorNoticeDeps: ErrorNoticeDeps = {
    stateFile: path.resolve("data", "error-notices.json"),
    installRoot: INSTALL_ROOT,
    characters: () => independentCharacterInterface.publicSummary().instances.map((item) => ({ instanceId: item.instanceId, characterName: item.characterName })),
    tellers: () => [...sharedDefaultCharacterIds()].filter((id) => CHATS[id]?.kind === "individual").map((id) => ({ instanceId: id, chatBytes: fileSize(id) })),
    connected: (instanceId) => independentCharacterInterface.independentCharacterStatus().some((item) => item.instanceId === instanceId && item.connected),
    timeZone: (chatId) => chatTimeZone(chatId),
    storeAttachment,
    attachmentText: async (attachment) => (await loadAttachmentBinary(attachment.id)).bytes.toString("utf8"),
    send: (notice, text) => independentCharacterInterface.sendNoticeReminder(notice.instanceId, notice.chatId, notice.reminder, notice.attachment, text),
};
// v0.8.16.3: the setups of servers/local run from the AI model's [Detailed settings] (local-setup.ts); their words follow the UI language at the time of the run.
// T165; T188: its AI calls are Akane Chat's in AI Model Activity
const uiTranslation = createUiTranslationRunner({ root: INSTALL_ROOT, sourceDir: () => independentCharacterSourceDir(INSTALL_ROOT), activity: { id: IMAGE_CHAT_ACTIVITY_ID, name: IMAGE_CHAT_ACTIVITY_NAME, version: VERSION } });
const localSetup = createLocalSetupRunner({ installRoot: INSTALL_ROOT, language: () => getUiLocale() });
function siblingPort(dir: ServerName, key: string): number {
    const file = path.join(serverDir(INSTALL_ROOT, dir), "config", "settings.json");
    return portIn(requiredStoredObject(file), file, key); // v0.8.20.13 (R10): the one entry
}
/** The port `key` of a neighbour's settings read from `file`; one that is not there is the file's error. */
function portIn(settings: Record<string, unknown>, file: string, key: string): number {
    const port = (settings.ports as Record<string, unknown> | undefined)?.[key];
    if (!Number.isInteger(port)) throw new Error(`${file} has no ports.${key}.`);
    return port as number;
}
/**
 * T189: AI Model Activity's port where Akane Chat's own calls are sent (the pictures, the test pictures, what a check generates),
 * or null when AI Model Activity has no settings here (not installed: nothing is recorded, the call is made all the same). A
 * settings file that cannot be read, or has no port, is its error (R10).
 */
function llmActivityPortIfThere(): number | null {
    const file = path.join(serverDir(INSTALL_ROOT, "llm-activity"), "config", "settings.json");
    const settings = storedJson(file, storedObject);
    return settings === null ? null : portIn(settings, file, "llmActivity");
}
/** T192: `req`: the page's request, whose host the screens served on the LAN are given at (loopback-host.ts browserHostName). */
function serviceDeps(req?: IncomingMessage): ServiceDeps {
    return {
        installRoot: INSTALL_ROOT, ...(req ? { browserHost: browserHostName(req) } : {}), portOf: (dir, key) => siblingPort(dir, key), isPortOpen: (port) => isLoopbackPortOpen(port), startProcess: startServiceProcess,
        namesSettled: llmActivityNamesSettled, // v0.8.19.148: [LLM Activity]'s lamp green
        onStandby: llmActivityOnStandby, // v0.8.19.167: AI Model Activity's standby is not AI Model Activity running
        // D4C not installed: nothing is migrating.
        migrationWriting: async () => fileExists(path.join(serverDir(INSTALL_ROOT, SERVER_DIRS.d4c), "start.cmd")) ? migrationWriting(siblingPort("d4c", "d4c")) : false,
    };
}
// v0.8.15.47: while D4C migrates, nothing is changed from a screen (migration-guard.ts).
const migrationGuard = createMigrationGuard(() => fileExists(path.join(serverDir(INSTALL_ROOT, SERVER_DIRS.d4c), "start.cmd")) ? `http://127.0.0.1:${siblingPort("d4c", "d4c")}/api/status` : null, MIGRATION_ALLOWED_PATHS);
/** v0.8.13.6: who a fork of this Character would belong to (the active USER) and whether its producer must agree. */
type ForkPermission = { characterId: string; characterName: string; activeUser: { id: string; name: string }; producer: { id: string; name: string } | null; consent: "notRequired" | "none" | "pending" | "approved" | "declined" };
async function forkPermission(characterId: string): Promise<ForkPermission | null> {
    const producers = registeredCharacterProducers();
    if (!producers.has(characterId)) return null;
    const active = getActiveUserProfile(), producerId = producers.get(characterId), producerProfile = producerId ? getUserProfile(producerId) : undefined;
    // No producer (any more): nobody to ask.
    const consent = !producerProfile || producerProfile.id === active.id ? "notRequired" as const : await forkConsents.stateOf(characterId, active.id);
    return { characterId, characterName: independentCharacterInterface.characterNameFor(characterId) ?? characterId, activeUser: { id: active.id, name: active.name },
        producer: producerProfile ? { id: producerProfile.id, name: producerProfile.name } : null, consent };
}
/**
 * v0.8.14.0: a Concierge is created by Gold Experience, like any new Character ("Add character"). Gold Experience is
 * started for it when it is not running, and shut down again afterwards when it was started here.
 * v0.8.19.1: the creation is Heaven's Door's (its creation API, POST /api/characters; the program
 * Gold Experience until v0.8.19.0). Heaven's Door is started for it in the same way, and stopped again afterwards unless one of
 * its screens was opened meanwhile (`unlessUsed`: Heaven's Door decides).
 * v0.8.19.2: the request says which form asks (POST /api/characters?level=simple|full).
 */
async function createWithHeavensDoor(input: Record<string, unknown>, level: "simple" | "full"): Promise<CreationResult> {
    let startedHere = false, base = "";
    try {
        const port = siblingPort("heavens-door", "heavensDoor");
        base = `http://127.0.0.1:${port}`;
        if (!(await isLoopbackPortOpen(port))) startedHere = (await startService("heavensDoor", serviceDeps())).started;
        const until = Date.now() + 60_000;
        for (;;) {
            // Seen running: its start has come up (serviceStatuses ends the start guard, so the next start is not held back).
            try { if ((await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(2000) })).ok) { await serviceStatuses(serviceDeps()); break; } } catch { /* still starting */ }
            if (Date.now() > until) return { ok: false, status: 503, codes: [], error: "Heaven's Door (which creates the Characters) did not start." };
            await new Promise((resolve) => setTimeout(resolve, 500));
        }
        const response = await unlimitedFetch(`${base}/api/characters?level=${level}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input), signal: AbortSignal.timeout(300_000) });
        if (response.ok) return { ok: true, created: await response.json().catch(() => ({})) as Record<string, unknown> };
        const body = await response.json().catch(() => ({})) as { error?: unknown; problems?: Array<{ code?: unknown; params?: unknown }> };
        const problems = (body.problems ?? []).map((problem) => ({ code: String(problem?.code ?? ""), ...(problem?.params && typeof problem.params === "object" ? { params: problem.params as Record<string, unknown> } : {}) }));
        return { ok: false, status: response.status, codes: problems.map((problem) => problem.code), error: String(body.error ?? `HTTP ${response.status}`), problems };
    } catch (error) {
        return { ok: false, status: 503, codes: [], error: error instanceof Error ? error.message : String(error) };
    } finally {
        if (startedHere && base) await fetch(`${base}/api/admin/shutdown`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ unlessUsed: true }), signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
    }
}
/** v0.8.14.8: the Butlers use the same steps with their own record and cards. */
function conciergeDeps(kind: "concierge" | "butler" = "concierge"): ConciergeDeps {
    return {
        stateFile: path.resolve("data", kind === "butler" ? "butlers.json" : "concierges.json"),
        assetsDir: path.resolve(moduleDir, "..", "assets", kind),
        installRoot: INSTALL_ROOT, // v0.8.23.5: the guide and roadmap are docs/<locale>/ of the installation
        uiLocale: () => getUiLocale(),
        // v0.8.18.0: an API key of an AI model or a local LLM with its URL (the first of them is the default LLM)
        hasLlm: () => { const sourceDir = sourceDirIfThere(); return sourceDir !== null && sourceHasLlm(sourceDir); },
        registeredIds: () => readRegistry(characterLifecycleDeps().paths).instances.map((entry) => entry.instanceId),
        askCreation: (input) => createWithHeavensDoor(input, "full"), // v0.8.19.2: a Concierge or Butler comes with its settings and RAG documents
    };
}
type DefaultModelHanded = { instanceId: string; name: string; applied: boolean; pending?: true; error?: string };
/**
 * The default AI model: kept here, written into IC-Source's config/settings.json (what new Characters start with) and handed
 * to every registered Character. v0.8.18.0: one function for the settings' choice and for the first LLM (adoptFirstDefaultModel).
 * Throws (at once, before anything is handed) when IC-Source's settings cannot be written; what each Character made of it is
 * the promise's answer (it does not reject). v0.8.22.51 (R01): no Character's file is written here (handDefaultModel).
 */
function applyDefaultModel(sourceDir: string, model: string): Promise<DefaultModelHanded[]> {
    setDefaultModel(model);
    // v0.8.15.47: every failure to write the default AI model is an error in the log too.
    try { writeSettingsDefaultModel(path.join(sourceDir, "config", "settings.json"), model); }
    catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        console.error(`[DefaultModel] could not save the default AI model ${model || "(none)"} in IC-Source's config/settings.json: ${detail}`);
        throw error;
    }
    return Promise.all(independentCharacterInterface.publicSummary().instances.map((item) => handDefaultModelInTurn(item, model)));
}
/** v0.8.22.56: the handing of the default AI model to each Character that is under way (the last one asked), by its ID. */
const defaultModelHandings = new Map<string, Promise<DefaultModelHanded>>();
/**
 * v0.8.22.56 (the audit of 0.8.22.54, 54-05): the default AI model is handed to a Character in the order it was chosen, one
 * after the other. Until 0.8.22.54 a choice A whose asking was slow and then refused left its request for the next start after
 * a later choice B had been taken through the IF, and the Character went back to A at its next start. In turn, A is done
 * (taken, or left as a request) before B is asked: B taken through the IF removes A's request (the Character's own
 * saveOwnDefaultModel), and B left as a request is written over A's.
 */
function handDefaultModelInTurn(item: { instanceId: string; characterName?: string; connected?: boolean }, model: string): Promise<DefaultModelHanded> {
    const before = defaultModelHandings.get(item.instanceId) ?? Promise.resolve(null);
    const turn = before.then(() => handDefaultModel(item, model)); // handDefaultModel does not reject
    defaultModelHandings.set(item.instanceId, turn);
    void turn.then(() => { if (defaultModelHandings.get(item.instanceId) === turn) defaultModelHandings.delete(item.instanceId); });
    return turn;
}
/**
 * v0.8.22.51 (R01: a change to a Character that runs is asked through the Character's IF; for one that is stopped it
 * waits): the default AI model handed to one registered Character. Connected: asked through its management IF (PUT
 * default-model; the Character writes its own settings and uses it from then on). Not connected, or the asking was
 * refused or not answered: a request in its folder, which it applies itself at its next start. `applied` is false only
 * when neither could be done (said in the log too).
 */
async function handDefaultModel(item: { instanceId: string; characterName?: string; connected?: boolean }, model: string): Promise<DefaultModelHanded> {
    const base = { instanceId: item.instanceId, name: item.characterName || item.instanceId };
    const refused = item.connected ? await askedDefaultModel(item.instanceId, model) : "";
    if (refused === null) return { ...base, applied: true };
    if (refused) console.warn(`[DefaultModel] ${item.instanceId} did not take the default AI model ${model || "(none)"} through its IF (${refused}); it is left as a request for its next start.`);
    try {
        const dir = characterDir(INSTALL_ROOT, item.instanceId);
        if (!dir || !fileExists(dir)) throw new Error("The Character's folder was not found.");
        writePendingDefaultModel(dir, model);
        return { ...base, applied: true, pending: true };
    } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        console.error(`[DefaultModel] the default AI model ${model || "(none)"} could not be handed to ${item.instanceId}: ${detail}`);
        return { ...base, applied: false, error: detail };
    }
}
/** v0.8.22.51: a connected Character asked to take the default AI model (PUT default-model); null when it did, else why not. */
async function askedDefaultModel(instanceId: string, model: string): Promise<string | null> {
    try {
        const answer = await independentCharacterInterface.manageCharacter(instanceId, { method: "PUT", subpath: "default-model", body: Buffer.from(JSON.stringify({ model })), contentType: "application/json" });
        return answer.status < 400 ? null : `HTTP ${answer.status}`;
    } catch (error) { return error instanceof Error ? error.message : String(error); }
}
/**
 * v0.8.18.0: the provider of the first API key set, or the first local LLM added, is the default LLM;
 * once it is decided, the Concierge and the Butler of the screen language are made in the background. Only when there was no
 * LLM before (`hadLlm`) and no default AI model is chosen: a later key or local LLM changes nothing.
 */
function adoptFirstDefaultModel(sourceDir: string, hadLlm: boolean, first: FirstLlm): string | null {
    if (hadLlm || getDefaultModel()) return null;
    // The key or the URL is already saved: when the default cannot be decided (IC-Source's models.json unreadable), the save
    // still succeeds and the settings' choice is still there to make.
    let model: string | null;
    try { model = firstDefaultModel(sourceDir, first); }
    catch (error) { console.warn(`[DefaultModel] The first LLM could not decide the default AI model: ${error instanceof Error ? error.message : String(error)}`); return null; }
    if (!model) return null;
    // v0.8.22.51: the Characters are asked meanwhile (each failure is said in the log)
    try { void applyDefaultModel(sourceDir, model); }
    catch { return null; } // logged by applyDefaultModel; the settings' choice is still there to make
    console.log(`[DefaultModel] ${model} is the default AI model (the first LLM).`);
    offerConcierges();
    return model;
}
/** v0.8.19.178: a field of a request: the value, or null (removed) when it is empty. */
const valueOrRemoved = (value: string): string | null => value || null;
/**
 * v0.8.18.0: a local LLM's server URL saved in IC-Source's models.json (and its own Aux model's, when that is a local entry of its
 * own), handed to every registered Character as a request it applies on its next start; the first LLM becomes the default.
 * v0.8.18.5: one function for the setup on this PC and for a server PC set by its address (/api/admin/local-remote).
 */
function saveLocalLlmUrl(sourceDir: string, model: string, baseUrl: string, searchUrl = "", auxUrl: AuxUrl = () => baseUrl): { models: string[]; characters: Array<{ instanceId: string; applied: boolean; error?: string }>; defaultModel: string } {
    const modelsPath = path.join(sourceDir, "config", "models.json");
    const hadLlm = sourceHasLlm(sourceDir);
    const details = readModelDetails(modelsPath, model);
    // v0.8.18.7: and the Web search (SearXNG) of the same server when it answered (the Web search is the speech AI's)
    const search = searchUrl ? { searchUrl } : {};
    const saved = [{ entry: saveModelDetails(modelsPath, model, { ...details.fields, baseUrl, ...search }), url: baseUrl }];
    const aux = auxOf(modelsPath, model, details.fields.auxModel);
    const auxBase = aux ? auxUrl(aux) : null; // T249: null, the Aux model is left as it is
    if (aux && auxBase !== null) saved.push({ entry: saveModelDetails(modelsPath, aux.id, { ...aux.fields, baseUrl: auxBase, ...search }), url: auxBase });
    const characters = independentCharacterInterface.publicSummary().instances.map((item) => {
        const dir = characterDir(INSTALL_ROOT, item.instanceId);
        // v0.8.19.178: the URL only (writePendingFields); IC-Source's whole entry replaced the Character's own settings of the
        // model and was refused by a Character that lacks a model IC-Source's entry names
        try { for (const { entry, url } of saved) writePendingFields(dir, entry.model, { baseUrl: valueOrRemoved(url), ...search }); return { instanceId: item.instanceId, applied: true }; }
        catch (error) { return { instanceId: item.instanceId, applied: false, error: error instanceof Error ? error.message : String(error) }; }
    });
    console.log(`[LocalLLM] ${saved.map(({ entry, url }) => `${entry.model}: the server URL ${url || "(none)"}`).join(", ")} was saved in IC-Source's config/models.json.`);
    const adopted = baseUrl ? adoptFirstDefaultModel(sourceDir, hadLlm, { localModel: model }) : null;
    return { models: saved.map(({ entry }) => entry.model), characters, defaultModel: adopted ?? getDefaultModel() };
}
/** T249: the URL a model's own Aux model (a local entry of its own) is saved with; null: it is left as it is. */
type AuxUrl = (aux: LocalAux) => string | null;
type LocalAux = { id: string; apiModel: string; fields: Record<string, unknown> };
/** A model's own Aux model when it is another local entry of IC-Source (one with server URLs), or null. */
function auxOf(modelsPath: string, model: string, auxModel: unknown): LocalAux | null {
    if (typeof auxModel !== "string" || !auxModel || auxModel === model) return null;
    const details = readModelDetails(modelsPath, auxModel);
    return details.capabilities.serverUrls ? { id: auxModel, apiModel: details.apiModel, fields: details.fields } : null;
}
/** v0.8.18.5: the ports servers/local's setup gives the speech AI (Ollama, or the balancer in front of it) and the image server. */
const LOCAL_LLM_PORT = 11434;
const LOCAL_IMAGE_PORT = 8070;
const LOCAL_SPARSE_PORT = 8090; // BGE-M3 sparse (servers/local setup-bge-m3-sparse.js)
const LOCAL_VL_EMBEDDING_PORT = 8095; // T162: Qwen3-VL-Embedding on llama.cpp's llama-server (servers/local setup-qwen-vl-embedding.js)
const LOCAL_SPEECH_LLM_PORT = 8096; // T73: the shipped speech models of one GPU on llama.cpp's llama-server (servers/local speech-llm-server.js)
const LOCAL_SEARCH_PORT = 8888; // v0.8.18.7: SearXNG (servers/local setup-searxng.js)
/** v0.8.18.7: whether a server answers GET `url` (SearXNG's /healthz answers "OK", not JSON). */
async function answersOk(url: string): Promise<boolean> {
    try { return (await fetch(url, { signal: AbortSignal.timeout(8000) })).ok; } catch { return false; }
}
/** v0.8.18.5: whether BGE-M3 sparse answers its health check (GET {baseUrl}/health), or why not. */
async function sparseServerAnswers(baseUrl: string): Promise<{ ok: boolean; message: string }> {
    try {
        const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(8000) });
        // v0.8.22.95 (T81): one loading its model (503, "loading") has started: it is set, and answers once the model is loaded
        const loading = sparseServerLoading(response.status, await response.text().catch(() => ""));
        return response.ok || loading ? { ok: true, message: "" } : { ok: false, message: `${baseUrl}/health answered HTTP ${response.status}.` };
    } catch (error) {
        return { ok: false, message: `No answer from ${baseUrl} (${noAnswerReason(error)}).` };
    }
}
/**
 * v0.8.19.163 ("answered HTTP 502" with nothing changed): a server's refusal with what it said (an OpenAI-style
 * error's message), and for servers/local's balancer with none of its GPUs' Ollama servers answering, what to do on that PC.
 */
async function httpFailure(url: string, response: Response): Promise<string> {
    return httpFailureText(url, response.status, serviceSaid(await response.text().catch(() => "")).slice(0, 300)); // v0.8.22.41: the one reading of what a server said (service-said.ts)
}
/** The sentence of a server's refusal: its status and what it said (`said`, as the caller cut it). */
function httpFailureText(url: string, status: number, said: string): string {
    const hint = /Yaori balancer: no server answered/u.test(said) ? " The balancer of that PC answers, but none of the Ollama servers behind it (one per GPU) does: on that PC run start-all (it starts the servers that ended)." : "";
    return `${url} answered HTTP ${status}${said ? ` (${said})` : ""}.${hint}`;
}
/** v0.8.18.5: the models an OpenAI-compatible server says it has (GET {baseUrl}/models), or why it did not answer. */
async function serverModelIds(baseUrl: string): Promise<{ ok: true; ids: string[] } | { ok: false; message: string }> {
    try {
        const response = await fetch(`${baseUrl}/models`, { signal: AbortSignal.timeout(8000) });
        if (!response.ok) return { ok: false, message: await httpFailure(`${baseUrl}/models`, response) }; // v0.8.19.163: what it said, and what to do
        const body = await response.json() as { data?: Array<{ id?: unknown }> };
        return { ok: true, ids: (body.data ?? []).map((item) => String(item.id ?? "")).filter(Boolean) };
    } catch (error) {
        return { ok: false, message: `No answer from ${baseUrl} (${noAnswerReason(error)}). Is the server PC on, and set up with "use from the Yaori of another PC" (servers/local)?` };
    }
}
/** v0.8.19.15: the answer of /api/ui/locale. */
function uiLocaleState(): { locale: string; resolved: string } { return { locale: getUiLocaleSetting(), resolved: getUiLocale() }; }
/**
 * v0.8.19.15: a change of the UI language (the setting, or the language "Auto" stands for). Chats on the fallback language
 * follow the language in use, so their Characters are told when it changed (v0.8.15.9); the Concierges and the Butlers
 * wait for the first language a page tells (offerConcierges).
 */
function changeUiLocale(change: () => unknown): void {
    const previous = getUiLocale(), known = uiLocaleKnown();
    change();
    if (getUiLocale() !== previous) notifyConversationLanguageFallbackChanged(Object.keys(CHATS));
    if (!known && uiLocaleKnown()) offerConcierges();
}
let conciergeRun: Promise<void> | null = null;
function offerConcierges(): void {
    if (conciergeRun || shutdownInProgress || !startupReady) return;
    // v0.8.19.15: for "Auto", not before a page told the browser's language (else an English one would be made first).
    if (!uiLocaleKnown()) return;
    // One after the other: Gold Experience creates one Character at a time. v0.8.18.0: not while D4C migrates (its key, saved
    // first, may be the first LLM; D4C then creates the migrated Characters through the same Gold Experience); they are
    // offered the next time the talk list is shown.
    conciergeRun = (async () => {
        if (await serviceDeps().migrationWriting?.()) { console.log("[Concierge] D4C is migrating: the Concierge and the Butler are offered later."); return; }
        await ensureDefaultCharacters(conciergeDeps(), conciergeDeps("butler"));
    })()
        .then(() => undefined)
        .catch((error: unknown) => { sayUnlessSaid(error, (message) => console.error(`[Concierge] ${message}`)); })
        .finally(() => { conciergeRun = null; });
}
function characterLifecycleDeps(): LifecycleDeps {
    return {
        paths: {
            installRoot: INSTALL_ROOT,
            registryFile: path.resolve("config", "independent-characters.json"),
            secretsFile: path.resolve("config", "independent-character-secrets.cmd"),
            chatLogDir: path.resolve("data", "chats"),
            publicCharacterDir: path.resolve("public", "characters"),
        },
        reservedIds: () => [...getUsersConfig().users.map((user) => user.id), ...getGroupConfigs().map((group) => group.id)],
        startProcess: (directory) => startCharacterProcess(directory),
        isPortOpen: (port) => isLoopbackPortOpen(port),
    };
}

/**
 * v0.8.19.82 (the complexity report's top ten to a complexity of 20 or less; handle was 694 until
 * 0.8.19.81): handle's requests as routes, in the order handle tried them. A route answers and gives true, or gives false and
 * the next is tried. v0.8.19.83 (split with meaning): one function per endpoint, or per resource whose requests share
 * a matched path, named after what it answers, its comment listing the requests; the larger ones' parts are functions of their
 * own. What each answers is as before.
 */
/** v0.8.19.83: the Independent Characters' own requests (their interface, independent-character-interface.ts). */
async function independentCharacterRequests(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (await independentCharacterInterface.handleRequest(req, res)) return true; // v0.8.19.238: with a chat's lorebook
    return false;
}

/** v0.8.19.83: refuses a change while D4C migrates. */
async function refusedDuringMigration(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (await migrationGuard.refuse(req, res)) return true; // v0.8.15.47: no change from a screen while D4C migrates
    return false;
}

/** v0.8.19.83: answers GET /api/system/events. */
async function getSystemEvents(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/system/events" && req.method === "GET") { openBrowserEventStream(req, res); return true; }
    return false;
}

/** v0.8.19.83: answers GET /api/info. */
async function getInfo(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/info" && req.method === "GET") { json(res, 200, publicInfo()); return true; }
    return false;
}

/** v0.8.19.83: answers GET /api/chats. */
async function getChats(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // The talk list: only the chats the active USER is a member of (a chat without USER members is never listed).
    if (pathname === "/api/chats" && req.method === "GET") { reloadChats(true); json(res, 200, await Promise.all(Object.keys(CHATS).filter(activeUserIsMember).map(chatSummary))); return true; }
    return false;
}

/** v0.8.19.83: answers GET /api/admin/config. */
async function getAdminConfig(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/config" && req.method === "GET") { reloadChats(true); json(res, 200, { users: getUsersConfig(), groups: getGroupConfigs().filter((group) => isChatId(group.id)) /* v0.8.18.0: not a BANned Character's own chats */, independentCharacters: independentCharacterInterface.publicSummary() }); return true; }
    return false;
}

/** v0.8.19.83: answers POST /api/active-user. */
async function postActiveUser(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/active-user" && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true; const body = await readJsonBody(req) as { userId?: unknown }; if (typeof body.userId !== "string") throw new Error("userId is required."); setActiveUser(body.userId.trim()); void independentCharacterInterface.notifyActiveUserChanged(); json(res, 200, publicInfo()); return true;
    }
    return false;
}

/** v0.8.19.83: answers GET, PUT /api/ui/locale. */
async function requestsForUiLocale(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.19.15: { locale: the setting ("auto" or a language), resolved: the language in use }.
    // For "Auto", the GET takes the language from the browser's Accept-Language; a page sends PUT /api/ui/locale/auto only
    // when its own list of languages gives another one.
    if (pathname === "/api/ui/locale") {
        if (req.method === "GET") {
            if (getUiLocaleSetting() === UI_LOCALE_AUTO) {
                const codes = uiLocaleCodes(publicDir, INSTALL_ROOT); // T164 (R16): the UI languages read once for the request
                const fromHeader = acceptLanguageUiLocale(req.headers["accept-language"], codes);
                if (fromHeader) changeUiLocale(() => setUiAutoLocale(fromHeader, codes));
            }
            json(res, 200, uiLocaleState()); return true;
        }
        if (req.method === "PUT") {
            if (!mutationAllowed(req, res)) return true; const body = await readJsonBody(req) as { locale?: unknown };
            changeUiLocale(() => setUiLocale(String(body.locale ?? "")));
            json(res, 200, uiLocaleState()); return true;
        }
    }
    return false;
}

/** v0.8.19.83: answers PUT /api/ui/locale/auto. */
async function putUiLocaleAuto(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/ui/locale/auto" && req.method === "PUT") {
        if (!mutationAllowed(req, res)) return true; const body = await readJsonBody(req) as { locale?: unknown };
        changeUiLocale(() => setUiAutoLocale(String(body.locale ?? ""), uiLocaleCodes(publicDir, INSTALL_ROOT)));
        json(res, 200, uiLocaleState()); return true;
    }
    return false;
}

/** T165: answers GET, POST /api/ui/languages and POST /api/ui/languages/translate */
async function requestsForUiLanguages(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/ui/languages" && req.method === "GET") { json(res, 200, { languages: uiLanguagesWithUntranslated(INSTALL_ROOT), translation: uiTranslation.state() }); return true; }
    if (req.method === "POST" && (pathname === "/api/ui/languages" || pathname === "/api/ui/languages/translate")) { await startUiTranslation(req, res, pathname); return true; }
    return false;
}

/** T165: [Add language] (the language added, then its words translated) or [Translate the rest] ({ code }): 202 and the translation's state. */
async function startUiTranslation(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
    if (!mutationAllowed(req, res)) return;
    const body = await readJsonBody(req) as { code?: unknown; name?: unknown };
    try {
        const language = pathname === "/api/ui/languages" ? addUiLanguage(INSTALL_ROOT, body) : languageToTranslate(INSTALL_ROOT, String(body.code ?? ""));
        json(res, 202, { translation: uiTranslation.start(language) });
    } catch (error) {
        if (!(error instanceof UiTranslationError)) throw error;
        json(res, error.status, { error: error.message });
    }
}

/** v0.8.19.83: answers POST /api/concierges. */
async function postConcierges(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/concierges" && req.method === "POST") { if (!mutationAllowed(req, res)) return true; offerConcierges(); const deps = conciergeDeps(); json(res, 202, { ok: true, ids: defaultCharactersWaitedFor([[CONCIERGE_KIND, deps], [BUTLER_KIND, conciergeDeps("butler")]], deps.registeredIds()) }); return true; }
    return false;
}

/** v0.8.19.83: answers GET, PUT /api/ui/hints. */
async function requestsForUiHints(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.13.24: "Show descriptions" on the Character settings screens, one switch for all of them.
    if (pathname === "/api/ui/hints") {
        if (req.method === "GET") { json(res, 200, { show: getUiShowHints() }); return true; }
        if (req.method === "PUT") { if (!mutationAllowed(req, res)) return true; const body = await readJsonBody(req) as { show?: unknown }; json(res, 200, { show: setUiShowHints(body.show) }); return true; }
    }
    return false;
}

/** v0.8.19.125: answers GET, PUT /api/ui/llm-activity-mode */
async function requestsForLlmActivityMode(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.19.125 (where LLM Activity is shown was reset by an update): kept in config/settings.json, not by the browser alone
    if (pathname === "/api/ui/llm-activity-mode") {
        if (req.method === "GET") { json(res, 200, { mode: getUiLlmActivityMode() }); return true; }
        if (req.method === "PUT") { if (!mutationAllowed(req, res)) return true; const body = await readJsonBody(req) as { mode?: unknown }; json(res, 200, { mode: setUiLlmActivityMode(body.mode) }); return true; }
    }
    return false;
}
/** T135: answers GET, PUT /api/ui/llm-activity-taste: AI Model Activity's look (its server passes it on to its page; Settings changes it; T319: and the page's own pull-down through its server, GET also answering the tastes, LLM_ACTIVITY_TASTES). */
async function requestsForLlmActivityTaste(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname !== "/api/ui/llm-activity-taste") return false;
    if (req.method === "GET") { json(res, 200, { taste: getUiLlmActivityTaste(), tastes: LLM_ACTIVITY_TASTES }); return true; }
    if (req.method === "PUT") { if (!mutationAllowed(req, res)) return true; const body = await readJsonBody(req) as { taste?: unknown }; keptTaste(res, body.taste); return true; }
    return false;
}
/** T135: a taste kept (200 with it), or refused when it is not one of the tastes (400, nothing changed). */
function keptTaste(res: ServerResponse, taste: unknown): void {
    let value: LlmActivityTaste;
    try { value = llmActivityTasteOf(taste, "taste"); } catch (error) { json(res, 400, { error: error instanceof Error ? error.message : String(error) }); return; }
    json(res, 200, { taste: setUiLlmActivityTaste(value) });
}

/** v0.8.19.83: answers GET, PUT /api/ui/settings-mode. */
async function requestsForUiSettingsMode(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.19.0: Settings' switch between simple (the default) and detailed.
    if (pathname === "/api/ui/settings-mode") {
        if (req.method === "GET") { json(res, 200, { mode: getUiSettingsMode() }); return true; }
        if (req.method === "PUT") { if (!mutationAllowed(req, res)) return true; const body = await readJsonBody(req) as { mode?: unknown }; json(res, 200, { mode: setUiSettingsMode(body.mode) }); return true; }
    }
    return false;
}

/** v0.8.19.110: answers GET, PUT /api/ui/theme. */
async function requestsForUiTheme(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // T241: light, dark or the system's (the default) for every screen; the other screens pass it on.
    if (pathname === "/api/ui/theme") {
        if (req.method === "GET") { json(res, 200, { theme: getUiTheme() }); return true; }
        if (req.method === "PUT") { if (!mutationAllowed(req, res)) return true; const body = await readJsonBody(req) as { theme?: unknown }; json(res, 200, { theme: setUiTheme(body.theme) }); return true; }
    }
    return false;
}

/**
 * v0.8.19.112 ([Backup] above Recent errors in Settings, through Heaven's Door): the settings with what the last
 * backup did; a change of the schedule; [Settings] (this PC's folder dialog; null when cancelled); [Back up now] (the
 * Launcher's backup.js, which stops this program and starts it again: backup.ts).
 */
function backupState(): Record<string, unknown> { return { ...getBackupSettings(), status: readBackupStatus(INSTALL_ROOT) }; }
function savedBackup(change: Record<string, unknown>): Record<string, unknown> {
    const next = checkedBackup({ ...getBackupSettings(), ...change });
    const problem = next.folder ? backupFolderProblem(next.folder, INSTALL_ROOT) : null;
    if (problem) throw new BackupError(400, problem);
    setBackupSettings(next); return backupState();
}
async function pickedBackupFolder(req: IncomingMessage): Promise<Record<string, unknown>> {
    const body = await readJsonBody(req) as { title?: unknown };
    const chosen = await pickFolder({ title: typeof body.title === "string" ? body.title : "Yaori", initial: getBackupSettings().folder, newFolder: true });
    return chosen ? savedBackup({ folder: chosen }) : { ...backupState(), cancelled: true };
}
async function savedBackupOf(req: IncomingMessage): Promise<Record<string, unknown>> {
    const body = await readJsonBody(req) as Record<string, unknown>;
    return savedBackup(Object.fromEntries(BACKUP_FIELDS.filter((key) => Object.hasOwn(body, key)).map((key) => [key, body[key]]))); // v0.8.19.117: with includeLocalDownloads
}
async function startedBackup(): Promise<Record<string, unknown>> { startBackup(INSTALL_ROOT, getBackupSettings()); return { accepted: true }; }
const BACKUP_ANSWERS: ReadonlyArray<{ method: string; path: string; answer: (req: IncomingMessage) => Promise<Record<string, unknown>> }> = [
    { method: "GET", path: "/api/admin/backup", answer: async () => backupState() },
    { method: "PUT", path: "/api/admin/backup", answer: savedBackupOf },
    { method: "POST", path: "/api/admin/backup/folder", answer: pickedBackupFolder },
    { method: "POST", path: "/api/admin/backup/run", answer: startedBackup },
];
function backupAnswerOf(method: string | undefined, pathname: string): ((req: IncomingMessage) => Promise<Record<string, unknown>>) | undefined {
    return BACKUP_ANSWERS.find((route) => route.method === method && route.path === pathname)?.answer;
}
async function answerBackup(req: IncomingMessage, res: ServerResponse, answer: (req: IncomingMessage) => Promise<Record<string, unknown>>): Promise<void> {
    if (req.method !== "GET" && !mutationAllowed(req, res)) return;
    try { json(res, 200, await answer(req)); }
    catch (error) { json(res, error instanceof BackupError || error instanceof FolderDialogError ? error.status : 400, { error: error instanceof Error ? error.message : String(error) }); }
}
/**
 * T192: [Use from other devices on the LAN] (lan-access.ts): GET { enabled (as saved), enabledAtStart, served (the LAN addresses
 * served since this start: none when off or when this PC has none), port }; PUT { enabled }: saved, used from the next start; turned on, on Windows the firewall is
 * opened to the local subnet for Akane Chat's, Heaven's Door's and AI Model Activity's ports ({ firewall: { opened, failures, ports } }).
 * T263: GET also tells what stops the other devices on this PC's side while the LAN is served (publicNetworks, blocked:
 * lan-access.ts lanNetworkCheck; unchecked when a look failed), and the firewall's failures of this start (firewall) until it is opened.
 */
/** `blockedPorts`: the ports whose block rules are looked at (none: the firewall's steps just looked at them, R16). */
async function lanAccessState(blockedPorts: readonly number[] = lanPorts()): Promise<Record<string, unknown>> {
    return { enabled: getLanAccess(), enabledAtStart: LAN_AT_START, served: servedLanHosts(), port: PORT, ...(await lanNetworkCheck(INSTALL_ROOT, servedLanHosts(), blockedPorts)) };
}
const LAN_SCREENS: ReadonlyArray<[ServerName, string]> = [["heavens-door", "heavensDoor"], ["llm-activity", "llmActivity"]];
/** The ports the LAN is given: Akane Chat's, and Heaven's Door's and AI Model Activity's where they are installed. */
function lanPorts(): number[] {
    return [PORT, ...LAN_SCREENS.filter(([dir]) => fileExists(path.join(serverDir(INSTALL_ROOT, dir), "start.cmd"))).map(([dir, key]) => siblingPort(dir, key))];
}
async function savedLanAccess(req: IncomingMessage): Promise<Record<string, unknown>> {
    const body = await readJsonBody(req) as { enabled?: unknown };
    const enabled = setLanAccess(body.enabled);
    console.log(`[LAN] Use from other devices on the LAN is ${enabled ? "on" : "off"} from the next start.`);
    if (!enabled) return lanAccessState();
    const firewall = await openLanFirewall(INSTALL_ROOT, lanPorts());
    for (const failure of firewall.failures) console.error(`[ERROR] [LAN] ${failure}`);
    return { ...(await lanAccessState([])), firewall }; // T263: the steps just looked at the block rules (R16)
}
/** T256: at a start that serves the LAN, the firewall rules of ports that have none are opened (lan-access.ts openMissingLanRules). */
async function lanRulesAtStart(): Promise<void> {
    try {
        const firewall = await openMissingLanRules(INSTALL_ROOT, lanPorts());
        if (!firewall) return; // not Windows, or every rule there and nothing blocking
        console.log(`[LAN] The Windows firewall needed steps for TCP ${firewall.ports.join(", ")} (a rule missing, or blocked by Windows' rules for this Node): ${firewall.opened ? "opened to the local subnet" : "not opened"}.`);
        for (const failure of firewall.failures) console.error(`[ERROR] [LAN] ${failure}`);
    } catch (error) { console.error(`[ERROR] [LAN] The Windows firewall rules could not be checked: ${error instanceof Error ? error.message : String(error)}`); }
}
/** v0.8.19.112: answers GET, PUT /api/admin/backup, POST /api/admin/backup/folder, POST /api/admin/backup/run. */
async function requestsForBackup(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const answer = backupAnswerOf(req.method, pathname);
    if (answer) { await answerBackup(req, res, answer); return true; }
    return false;
}

/** T192: the answer of requestsForLanAccess (GET: the state; PUT: { enabled }, saved). */
async function answerLanAccess(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method === "GET") { json(res, 200, await lanAccessState()); return; }
    if (!mutationAllowed(req, res)) return;
    try { json(res, 200, await savedLanAccess(req)); }
    catch (error) { json(res, 400, { error: error instanceof Error ? error.message : String(error) }); }
}
/** T192: answers GET, PUT /api/admin/lan-access. */
async function requestsForLanAccess(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/lan-access" && (req.method === "GET" || req.method === "PUT")) { await answerLanAccess(req, res); return true; }
    return false;
}

/**
 * v0.8.19.225 (update.ts): the latest release as last checked (the menu's update icon), a check now, the installations beside this
 * one and this PC's folder dialog (the first-run page's [Update Yaori]), and the start of the Launcher's update (with `target`:
 * that folder from this one; without: the latest release downloaded into this one). `back`: the page to go back to.
 */
const updateCheck = createUpdateCheck({ current: VERSION });
const nodeReleases = createNodeReleaseCheck(); // T323: the newest Node.js that is not LTS yet
/** T191: the model catalog Yaori Lab publishes (model-catalog.ts), checked with the update; [Add] of the update window. */
const modelCatalog = createModelCatalogCheck({ sourceDir: sourceDirIfThere, characters: customModelCharacters,
    retire: (retire, source) => { changeCustomModels({ sourceDir: sourceDirIfThere()!, characters: customModelCharacters(), add: [], remove: [], retire, source }); },
    follow: (source, valuesOf) => followCustomModels({ sourceDir: sourceDirIfThere()!, source, characters: customModelCharacters(), valuesOf }),
    services: { keys: sourceSlotKeys, list: serviceModelList, refusal: async (slot, key, apiModel) => {
        const refused = await serviceModelRefusal(slot, key, apiModel, akaneChatCallsOf().check);
        return refused && (refused.status === null ? refused.message : httpAnswerText(refused.status, refused.message));
    } } });
/** T191: IC-Source's usable API keys by slot, each with its name (none without IC-Source; one whose .env cannot be read is an error). */
function sourceSlotKeys(): Map<string, { key: string; env: string }> {
    const dir = sourceDirIfThere(), values = dir === null ? new Map<string, string>() : sourceEnvValues(dir);
    return new Map(Object.entries(API_KEY_SLOT_ENVS).flatMap(([slot, env]) => (isUsableKey(values.get(env)) ? [[slot, { key: values.get(env)!.trim(), env }] as const] : [])));
}
async function addedCatalogModel(req: IncomingMessage): Promise<Record<string, unknown>> {
    const body = await readJsonBody(req) as { id?: unknown; digest?: unknown };
    const entry = modelCatalog.entryToAdd(body.id, body.digest);
    const refused = await modelCatalog.refusalOf(entry); // T191: one a service lists is asked for a small message first
    if (refused) {
        console.error(`[ERROR] [Model] ${String(entry.label)} (${String(entry.provider)}) was not added: ${refused}`);
        return { refused, catalog: modelCatalog.state() };
    }
    const added = addCustomModels({ sourceDir: sourceDirIfThere()!, characters: customModelCharacters(), entries: [entry], refuse: modelCatalog.refuseIfThere(entry) });
    console.log(`[Model] ${String(entry.label)} (${String(entry.id)}) added.`);
    modelCatalog.handed(entry, added);
    return { ...added, catalog: modelCatalog.state() };
}
/**
 * A51-01: [Hand again]: the added AI model handed to the Characters that have not got it yet, found by their instanceId (A541-01: not
 * by the name); `gone`: those no longer here (named, nothing handed). One that has it already by now is left as it is (`had`).
 */
async function handedCatalogModel(req: IncomingMessage): Promise<Record<string, unknown>> {
    const body = await readJsonBody(req) as { id?: unknown };
    const waiting = modelCatalog.unhandedOf(body.id);
    const { found, gone } = waitingHere(waiting, customModelCharacters());
    const handed = handCustomModels({ sourceDir: sourceDirIfThere()!, characters: found, ids: [waiting.id] });
    modelCatalog.handed({ id: waiting.id, label: waiting.label }, handed);
    return { ...handed, gone, catalog: modelCatalog.state() };
}
async function pickedUpdateFolder(req: IncomingMessage): Promise<Record<string, unknown>> {
    const body = await readJsonBody(req) as { title?: unknown };
    const chosen = await pickFolder({ title: typeof body.title === "string" ? body.title : "Yaori", initial: path.dirname(INSTALL_ROOT), newFolder: false });
    return chosen ? { folder: chosen } : { cancelled: true };
}
async function startedUpdate(req: IncomingMessage): Promise<Record<string, unknown>> {
    const body = await readJsonBody(req) as { target?: unknown; node?: unknown; back?: unknown };
    const back = typeof body.back === "string" && /^https?:\/\//u.test(body.back) ? body.back : `http://127.0.0.1:${PORT}/`;
    if (body.node === true) return { url: await startUpdate(INSTALL_ROOT, { node: true, back }) }; // T323: [Update] with only the Node.js older
    if (body.target === undefined) return { url: await startUpdate(INSTALL_ROOT, { back }) };
    const problem = updateTargetProblem(INSTALL_ROOT, body.target);
    if (problem) throw problem;
    return { url: await startUpdate(INSTALL_ROOT, { target: path.resolve(String(body.target).trim()), back }) };
}
/** T266: the Node.js of the update window. */
const windowNode = () => ({ node: nodeRuntimeState(INSTALL_ROOT, nodeReleases.newer()) });
/** T323: [Do not update Node.js] checked or unchecked in the update window. */
async function keptNodeChoice(req: IncomingMessage): Promise<Record<string, unknown>> {
    keepNodeChoice(INSTALL_ROOT, (await readJsonBody(req) as { skip?: unknown }).skip);
    return windowNode();
}
const UPDATE_ANSWERS: ReadonlyArray<{ method: string; path: string; answer: (req: IncomingMessage) => Promise<Record<string, unknown>> }> = [
    { method: "GET", path: "/api/admin/update", answer: async () => updateCheck.state() },
    { method: "POST", path: "/api/admin/update/check", answer: async () => { nodeReleases.askIfUnknown(); return updateCheck.check(); } }, // T323: the window does not wait for nodejs.org
    { method: "GET", path: "/api/admin/update/candidates", answer: async () => ({ candidates: updateCandidates(INSTALL_ROOT) }) },
    { method: "POST", path: "/api/admin/update/folder", answer: pickedUpdateFolder },
    { method: "POST", path: "/api/admin/update/run", answer: startedUpdate },
    { method: "GET", path: "/api/admin/update/node", answer: async () => windowNode() }, // T266
    { method: "POST", path: "/api/admin/update/node", answer: keptNodeChoice }, // T323
    { method: "GET", path: "/api/admin/update/run", answer: async () => ({ run: updateRun(INSTALL_ROOT) }) }, // T275: followed from a phone or a tablet
    { method: "GET", path: "/api/admin/model-catalog", answer: async () => modelCatalog.state() }, // T191
    { method: "POST", path: "/api/admin/model-catalog/check", answer: async () => modelCatalog.check() },
    { method: "POST", path: "/api/admin/model-catalog/add", answer: addedCatalogModel },
    { method: "POST", path: "/api/admin/model-catalog/hand", answer: handedCatalogModel }, // A51-01
];
async function answerUpdate(req: IncomingMessage, res: ServerResponse, answer: (req: IncomingMessage) => Promise<Record<string, unknown>>): Promise<void> {
    if (req.method !== "GET" && !mutationAllowed(req, res)) return;
    try { json(res, 200, await answer(req)); }
    catch (error) { json(res, error instanceof UpdateError || error instanceof FolderDialogError || error instanceof ModelCatalogError ? error.status : 400, { error: error instanceof Error ? error.message : String(error), ...(error instanceof UpdateError && error.code ? { code: error.code } : {}) }); }
}
/** v0.8.19.225: answers GET /api/admin/update, POST /api/admin/update/check, GET /api/admin/update/candidates, POST /api/admin/update/folder, POST /api/admin/update/run, GET /api/admin/update/run (T275) (T266: GET /api/admin/update/node; T323: POST /api/admin/update/node; T191: and GET /api/admin/model-catalog, POST /api/admin/model-catalog/check, POST /api/admin/model-catalog/add; A51-01: POST /api/admin/model-catalog/hand). */
async function requestsForUpdate(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const answer = UPDATE_ANSWERS.find((route) => route.method === req.method && route.path === pathname)?.answer;
    if (answer) { await answerUpdate(req, res, answer); return true; }
    return false;
}

/** v0.8.19.115: answers GET /api/chats/{id}/deliberation. */
async function requestsForChatDeliberation(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const match = /^\/api\/chats\/([^/?]+)\/deliberation$/u.exec(pathname);
    if (match) { await answerChatDeliberation(req, res, match[1]!); return true; }
    return false;
}
/**
 * v0.8.19.115 (?speakerId=&generationId=): the inner talk of a Character's deliberated reply, asked of that Character (it is only the
 * Character's own record). While the setting is off nothing is asked and 404 is answered.
 * v0.8.19.122: the setting is the Character's own (cognition.showInnerTalk, reported in its /info), no longer Heaven's
 * Door's one switch for all; the inner talk may be the reasoning its AI model gave back.
 */
async function answerChatDeliberation(req: IncomingMessage, res: ServerResponse, rawChatId: string): Promise<void> {
    if (req.method !== "GET") { json(res, 405, { error: "Method not allowed" }); return; }
    reloadChats(true); const chatId = decodePathPart(rawChatId); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found" }); return; }
    if (!memberAllowed(res, chatId)) return;
    const params = new URL(req.url ?? "/", CHAT_URL).searchParams;
    const speakerId = params.get("speakerId") ?? "", generationId = params.get("generationId") ?? "";
    if (!independentCharacterInterface.innerTalkEnabled(speakerId)) { json(res, 404, { error: "This Character's inner talk is not shown (its [Read and write memories] in Heaven's Door).", code: "deliberation_hidden" }); return; }
    const message = speakerId && generationId ? await findStoredGeneration(chatId, speakerId, generationId) : undefined;
    if (!message?.deliberated) { json(res, 404, { error: "No inner talk for this message." }); return; }
    await answerDeliberation(res, speakerId, chatId, generationId);
}
async function answerDeliberation(res: ServerResponse, speakerId: string, chatId: string, generationId: string): Promise<void> {
    let result;
    try { result = await independentCharacterInterface.manageCharacter(speakerId, { method: "GET", subpath: "deliberation", query: new URLSearchParams({ chatId, generationId }).toString() }); }
    catch (error) { json(res, (error as { status?: number }).status ?? 502, { error: error instanceof Error ? error.message : String(error) }); return; }
    let payload: { deliberation?: unknown } | null = null;
    try { payload = JSON.parse(result.body.toString("utf8")) as { deliberation?: unknown }; } catch { /* reported below */ }
    if (result.status >= 400 || !payload) { json(res, result.status >= 400 ? result.status : 502, { error: "The Character did not answer." }); return; }
    json(res, payload.deliberation ? 200 : 404, payload.deliberation ? { deliberation: payload.deliberation } : { error: "No inner talk for this message." });
}

/** T322: Mermaid for the chats' diagrams (mermaid-library.ts), got the first time one is drawn, kept in data/mermaid. */
const mermaid = createMermaidLibrary(path.resolve("data/mermaid"), getMermaidDiagrams);
void mermaid.catchUp(); // an update that changed the pin: the new version now, in the background (T322)
/** T322: answers POST /api/mermaid/prepare (Mermaid got when not there; whether it can be used), GET /mermaid/mermaid.min.js (the diagrams' frame's script), GET, PUT /api/admin/mermaid (Settings). */
async function requestsForMermaid(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/mermaid/prepare" && req.method === "POST") { if (mutationAllowed(req, res)) json(res, 200, await mermaid.ready()); return true; }
    if (pathname === "/mermaid/mermaid.min.js" && req.method === "GET") { serveMermaidScript(req, res); return true; }
    if (pathname === "/api/admin/mermaid" && req.method === "GET") { json(res, 200, mermaid.state()); return true; }
    if (pathname === "/api/admin/mermaid" && req.method === "PUT") { if (mutationAllowed(req, res)) await savedMermaidSetting(req, res); return true; }
    return false;
}
/** T322: the script of the diagrams' frame (any origin may load it: the frame has none), or 404 while there is none or it is off. */
function serveMermaidScript(req: IncomingMessage, res: ServerResponse): void {
    const script = mermaid.script();
    if (!script) { text(res, 404, "Not found"); return; }
    // each diagram's frame asks for it: a browser that has this version is told so (304) instead of being sent its megabytes again
    const headers = { ...ANY_ORIGIN_HEADERS, "content-type": CONTENT_TYPES[".js"]!, "cache-control": "no-cache", etag: `"${MERMAID.files.script.sha256}"` };
    if (req.headers["if-none-match"] === headers.etag) { res.writeHead(304, headers); res.end(); return; }
    res.writeHead(200, headers); res.end(script);
}
/** T322: PUT /api/admin/mermaid { enabled }: saved, used at once; the answer is the state. */
async function savedMermaidSetting(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
        const body = await readJsonBody(req) as { enabled?: unknown };
        console.log(`[Mermaid] Diagrams in chats are ${setMermaidDiagrams(body.enabled) ? "on" : "off"}.`);
        json(res, 200, mermaid.state());
    } catch (error) { json(res, 400, { error: error instanceof Error ? error.message : String(error) }); }
}

/** v0.8.19.83: answers POST /api/admin/migration-completed. */
async function postAdminMigrationCompleted(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.19.0: D4C says that a migration finished without a failure; from then on its button is in Settings.
    if (pathname === "/api/admin/migration-completed" && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        markUiMigrationInSettings(); console.log("[Settings] a migration from another system succeeded: its button is in Settings from now on.");
        json(res, 200, { migrationInSettings: true }); return true;
    }
    return false;
}

/** v0.8.19.83: answers GET, PUT /api/ui/time-zone. */
async function requestsForUiTimeZone(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/ui/time-zone") {
        // v0.8.18.0: the setting of all chats ("local": the PC's) and the zone it stands for (resolved).
        if (req.method === "GET") { json(res, 200, { timeZone: getUiTimeZoneSetting(), resolved: getUiTimeZone(), timeZones: supportedTimeZones() }); return true; }
        if (req.method === "PUT") { if (!mutationAllowed(req, res)) return true; const body = await readJsonBody(req) as { timeZone?: unknown }; const timeZone = setUiTimeZone(String(body.timeZone ?? "")); void independentCharacterInterface.notifyTimeZoneChanged(null).catch((error) => console.error(`[TimeZone] the Characters could not be told: ${String(error)}`)); /* T330 */ json(res, 200, { timeZone, resolved: getUiTimeZone(), timeZones: supportedTimeZones() }); return true; }
    }
    return false;
}

/** T212: answers GET /api/attachments/{id}/issue-report[/open] */
async function getIssueReport(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // 0.9.7: a report of Yaori's errors a Character placed: its title and text as a new Issue gets them, or (open) GitHub's page that [Open as a GitHub Issue]
    // opens in a new tab: the Issue of the same error, or a new Issue with the report written in (public-report.ts issueReportLink)
    const found = /^\/api\/attachments\/([0-9a-f-]{36})\/issue-report(\/open)?$/u.exec(pathname);
    if (found && req.method === "GET") {
        const loaded = await loadAttachmentBinary(found[1]!);
        if (loaded.ref.name !== ISSUE_REPORT_FILE || loaded.ref.mimeType !== ISSUE_REPORT_MIME) { json(res, 404, { error: "Not a report of Yaori's errors.", code: "not_a_report" }); return true; }
        const report = readIssueReport(loaded.bytes); // unreadable: an error (logged, 500)
        if (!found[2]) { json(res, 200, issueText(PUBLIC_REPOSITORY, report, VERSION)); return true; } // shown as a new Issue gets it (A97-01)
        res.writeHead(302, { location: await issueReportLink(PUBLIC_REPOSITORY, report, VERSION), "cache-control": "no-store", "referrer-policy": "no-referrer" });
        res.end(); return true;
    }
    return false;
}
/** v0.8.19.83: answers GET /api/attachments/{id}. */
async function getAttachment(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.15.170: the chat shows a PNG attachment as a picture; the browser fetches it here. T277: any other kind is a download
    // (its name in the chat is a link): bytes the browser does not read as a page or a script, whatever kind its sender named.
    const attachmentGet = /^\/api\/attachments\/([0-9a-f-]{36})$/u.exec(pathname);
    if (attachmentGet && req.method === "GET") {
        const loaded = await loadAttachmentBinary(attachmentGet[1]!);
        const picture = (IMAGE_ATTACHMENT_EXTENSIONS as readonly string[]).includes(path.extname(loaded.ref.name).toLowerCase());
        res.writeHead(200, { "content-type": picture ? "image/png" : "application/octet-stream", "content-length": String(loaded.bytes.length), "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff", "content-disposition": `${picture ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(loaded.ref.name)}` });
        res.end(loaded.bytes); return true;
    }
    return false;
}

/**
 * The file of POST /api/attachments kept for its chat (its name and kind from the headers). v0.8.22.101 (T86): any size above 0.
 * GPT audit 0.8.23.73 (A73-02): one the Characters would refuse is refused here (400, the code of what is wrong), nothing kept.
 */
async function keepUploadedAttachment(req: IncomingMessage, res: ServerResponse, chatId: string): Promise<void> {
    const rawName = String(req.headers["x-file-name"] ?? ""); if (!rawName) throw new Error("x-file-name header is required.");
    let fileName: string; try { fileName = decodeURIComponent(rawName); } catch { throw new Error("Attachment filename is invalid."); }
    const mimeType = String(req.headers["content-type"] ?? "application/octet-stream").split(";", 1)[0]!.trim();
    try { json(res, 201, await storeAttachment(fileName, mimeType, await readBody(req), chatId)); }
    catch (error) { if (error instanceof AttachmentRefError) { json(res, 400, { error: error.message, code: error.code }); return; } throw error; }
}
/** v0.8.19.83: answers POST /api/attachments. */
async function postAttachments(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/attachments" && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        // The browser names the chat the file is for; only its USER members may add one. v0.8.15.33: the chat is required
        // and recorded with the file; a message can attach only files added for its own chat (attachments.ts).
        const forChat = decodePathPart(String(req.headers["x-chat-id"] ?? "") || undefined);
        if (forChat === undefined) { json(res, 400, { error: "x-chat-id header is required.", code: "chat_required" }); return true; }
        reloadChats(true); if (!isChatId(forChat)) { json(res, 404, { error: "Chat not found" }); return true; } if (!memberAllowed(res, forChat)) return true;
        await keepUploadedAttachment(req, res, forChat); return true;
    }
    return false;
}

/** v0.8.19.83: answers PUT /api/admin/users/{id}/image. */
async function putUserImage(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const imageUserId = userImageId(req.url);
    if (imageUserId && req.method === "PUT") {
        if (!mutationAllowed(req, res)) return true; const type = String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase(); if (type !== "image/png") throw new Error("USER image must be image/png.");
        const image = await readBody(req); if (!validPngImage(image)) throw new Error("USER image is not a valid PNG file."); json(res, 200, replaceUserCardImage(imageUserId, image)); return true;
    }
    return false;
}

// v0.8.19.121: the user's own pictures of the API keys' rows, the AI models, the companies and the image
// partners (user-icons.ts); {key}: the key as hexadecimal UTF-8. v0.8.19.123 (where the original is): each kept once,
// beside the original of what it pictures (IC-Source's config/icons, Akane Chat's config/icons); Heaven's Door reaches them here.
/** v0.8.19.121: answers GET /api/admin/user-icons, PUT (image/png) and DELETE /api/admin/user-icons/{kind}/{key} */
async function requestsForUserIcons(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/user-icons" && req.method === "GET") { json(res, 200, { icons: allUserIcons() }); return true; }
    const match = /^\/api\/admin\/user-icons\/([^/?]+)\/([^/?]+)$/u.exec(pathname);
    if (match && ["PUT", "DELETE"].includes(req.method ?? "")) {
        if (!mutationAllowed(req, res)) return true;
        try { json(res, 200, await changeUserIcon(req, match[1]!, userIconKeyOfHex(match[2]!))); }
        catch (error) { if (error instanceof UserIconError) { json(res, error.status, { error: error.message }); return true; } throw error; }
        return true;
    }
    return false;
}
async function changeUserIcon(req: IncomingMessage, kind: string, key: string): Promise<Record<string, unknown>> {
    if (!isUserIconKind(kind)) throw new UserIconError(404, "Unknown kind of picture.");
    if (req.method === "DELETE") {
        const removed = removeUserIcon(kind, key, userIconDir(kind)); publishEvent("user-icons-updated", { kind, key });
        return { ok: true, removed };
    }
    const type = String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase();
    if (type !== "image/png") throw new UserIconError(400, "The picture must be image/png.");
    const saved = saveUserIcon(kind, key, await readBody(req), userIconDir(kind));
    publishEvent("user-icons-updated", { kind, key });
    return { ok: true, ...saved };
}
/** v0.8.19.123: where a kind's pictures are (beside its originals: IC-Source's or Akane Chat's config/icons). */
function userIconDir(kind: UserIconKind): string { return userIconDirOf(kind, characterSourceDir(installRootFrom())); }
/** v0.8.19.123: the place of a picture's file by its name (an image partner's in Akane Chat's, the others in IC-Source's). */
function userIconDirOfFile(name: string): string { return userIconDir(name.startsWith("imagePartner-") ? "imagePartner" : "model"); }
/** v0.8.19.123: every picture, from both places. */
function allUserIcons(): Record<UserIconKind, Record<string, string>> {
    const out = listUserIcons(userIconDir("model"));
    out.imagePartner = listUserIcons(userIconDir("imagePartner")).imagePartner;
    return out;
}
/** v0.8.19.121: a picture is gone with what it was for (an image partner deleted); nothing to say when it had none. */
function forgetUserIcon(kind: UserIconKind, key: string): void {
    try { if (removeUserIcon(kind, key, userIconDir(kind))) publishEvent("user-icons-updated", { kind, key }); }
    catch (error) { console.warn(`[UserIcons] ${kind} ${key}: ${String((error as Error)?.message ?? error)}`); }
}
/** v0.8.19.121: answers GET /user-icons/{file}.png (a kept picture, user-icons.ts) */
async function getUserIconFile(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const match = /^\/user-icons\/([^/?]+\.png)$/u.exec(pathname);
    if (match && req.method === "GET") {
        const file = userIconFile(match[1]!, userIconDirOfFile(match[1]!));
        if (!file) { text(res, 404, "Not found"); return true; }
        res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "image/png", "cache-control": "no-store" }); res.end(await readFile(file));
        return true;
    }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/users. */
async function postAdminUsers(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/users" && req.method === "POST") { if (!mutationAllowed(req, res)) return true; json(res, 201, upsertUser(await readJsonBody(req) as UserProfile)); return true; }
    return false;
}

/** v0.8.19.83: answers PUT, DELETE /api/admin/users/{id}. */
async function requestsForUser(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const userId = adminId(req.url, "users");
    if (userId && req.method === "PUT") { if (!mutationAllowed(req, res)) return true; const saved = upsertUser(await readJsonBody(req) as UserProfile, userId); void independentCharacterInterface.broadcastUserChats(saved.id); json(res, 200, saved); return true; }
    if (userId && req.method === "DELETE") {
        if (!mutationAllowed(req, res)) return true;
        // Refused (409) while the USER owns a Character's individual chat; otherwise the USER also leaves its groups.
        let left: string[];
        try { left = deleteUser(userId, (instanceId) => independentCharacterInterface.characterNameFor(instanceId)); void forkConsents.forget(userId); }
        catch (error) { if ((error as { status?: number }).status === 409) { json(res, 409, { error: (error as Error).message, code: "user_produces_characters" }); return true; } throw error; }
        reloadChats(false); for (const groupId of left) void independentCharacterInterface.broadcastChatSync(groupId);
        json(res, 200, { ok: true, groupsUpdated: left }); return true;
    }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/groups. */
async function postAdminGroups(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // Creating or editing a group from Settings: the active USER is the inviter (and, for a new group, its creator).
    // New people are invited (Characters get chat.invitation; USERs see it in their talk list), not added.
    if (pathname === "/api/admin/groups" && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true; const { invited, ...group } = upsertGroup(await readJsonBody(req) as GroupInput); reloadChats(false);
        void independentCharacterInterface.broadcastChatSync(group.id, group.members); void independentCharacterInterface.enqueueInvitationDelivery();
        publishEvent("chat-updated", { chatId: group.id, source: "group" }); json(res, 201, { ...group, invited }); return true;
    }
    return false;
}

/** v0.8.19.83: answers PUT, DELETE /api/admin/groups/{id}. */
async function requestsForGroup(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const groupId = adminId(req.url, "groups");
    if (groupId && req.method === "PUT") {
        if (!mutationAllowed(req, res)) return true; const before = getGroupConfigs().find((item) => item.id === groupId); const { invited, ...group } = upsertGroup(await readJsonBody(req) as GroupInput, groupId); reloadChats(false);
        void independentCharacterInterface.broadcastChatSync(group.id, [...new Set([...(before?.members ?? []), ...group.members])]); void independentCharacterInterface.enqueueInvitationDelivery();
        publishEvent("chat-updated", { chatId: group.id, source: "group" }); json(res, 200, { ...group, invited }); return true;
    }
    if (groupId && req.method === "DELETE") {
        if (!mutationAllowed(req, res)) return true; const before = getGroupConfigs().find((item) => item.id === groupId); deleteGroup(groupId); forgetChatDigest(groupId); reloadChats(false); // v0.8.15.106: its digest goes too
        void independentCharacterInterface.broadcastChatSync(groupId, before?.members ?? []); json(res, 200, { ok: true }); return true;
    }
    return false;
}

/**
 * Whether a registration asks again for a Character already registered from its folder. v0.8.20.13 (R10): only a request refused
 * as such (an ID that is none; it is checked again by the registration) is "not repeated"; a registry, a token store or a .env
 * that cannot be read is an error (every failure was passed over, and the fork was then judged without it).
 */
function registrationRepeated(instanceId: unknown): boolean {
    try { return restoredRegistrationComplete(String(instanceId ?? ""), characterLifecycleDeps()).complete; }
    catch (error) { if (error instanceof CharacterLifecycleError) return false; throw error; }
}
/** v0.8.19.83: the fork asked for in a registration (null: none, or a repeated request for one registered), or "answered" when refused. */
async function forkForRegistration(res: ServerResponse, body: { instanceId?: unknown; forkOf?: unknown }): Promise<ForkPermission | null | "answered"> {
    // A repeated request (its answer was lost) for a fork already registered is answered as before.
    if (body.forkOf === undefined || registrationRepeated(body.instanceId)) return null;
    const fork = await forkPermission(String(body.forkOf));
    if (!fork) { json(res, 404, { error: "The fork source Character is not registered.", code: "fork_source_missing" }); return "answered"; }
    if (fork.consent !== "notRequired" && fork.consent !== "approved") { json(res, 409, { error: `The producer ${fork.producer?.name ?? ""} has not agreed to this fork.`, code: "fork_consent_required" }); return "answered"; }
    return fork;
}

/** v0.8.19.83: the new Character registered (a fork's approval taken first, given back or used up). */
async function registerCharacterWithFork(res: ServerResponse, body: { instanceId?: unknown }, fork: ForkPermission | null): Promise<void> {
    // v0.8.15.149 (SA148-03): the approval is taken in one step before the registration (two forks at once cannot both
    // use it) and given back when no new Character was registered.
    // v0.8.15.150 (SA1491-03): reserved for this fork's ID, and used up once it is registered (consume below).
    const taken = fork && fork.consent === "approved" ? await forkConsents.take(fork.characterId, fork.activeUser.id, String(body.instanceId ?? "")) : null;
    if (fork && fork.consent === "approved" && !taken) { json(res, 409, { error: `The producer ${fork.producer?.name ?? ""} has not agreed to this fork.`, code: "fork_consent_required" }); return; }
    let registered;
    try { registered = registerNewCharacter(String(body.instanceId ?? ""), characterLifecycleDeps()); }
    catch (error) {
        if (taken) await forkConsents.restore(taken);
        if (error instanceof CharacterLifecycleError) { json(res, error.status, { error: error.message }); return; }
        throw error;
    }
    if (taken && registered.alreadyRegistered) await forkConsents.restore(taken);
    else if (taken) await forkConsents.consume(taken.characterId, taken.requesterUserId);
    if (!registered.alreadyRegistered) { await independentCharacterInterface.reloadRegistry(); reloadChats(true); publishEvent("chat-updated", { chatId: registered.instanceId, source: "character-created" }); }
    json(res, 201, registered); return;
}

/** v0.8.19.83: answers POST /api/admin/characters/register-new. */
async function postAdminCharactersRegisterNew(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.10.17: Gold Experience (a separate subsystem) creates a new Character's folder, then asks Akane Chat to
    // register and start it. Akane Chat itself no longer creates Characters.
    if (pathname === "/api/admin/characters/register-new" && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        // v0.8.13.59: no producer here: the producer is the Character's own (written into its folder by its creator, declared
        // by the Character in its info). forkOf (v0.8.13.6, Heaven's Door's fork): the source Character; the fork belongs to the USER active now, who
        // needs the source's producer's consent unless it is that USER (the consent is used up here).
        const body = await readJsonBody(req) as { instanceId?: unknown; producerUserId?: unknown; forkOf?: unknown };
        if (body.producerUserId !== undefined) { json(res, 400, { error: "The producer is part of the Character's own profile (its card); Akane Chat does not set it." }); return true; }
        const fork = await forkForRegistration(res, body); // v0.8.19.83
        if (fork === "answered") return true;
        await registerCharacterWithFork(res, body, fork);
        return true;
    }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/fork/prepare, /api/admin/fork/consent. */
async function postForkPrepareOrConsent(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.13.6: Heaven's Door's fork asks who the fork will belong to, whether the source's producer must agree, and
    // which IDs are taken here (USERs, groups, registered Characters); it may ask the producer for the consent.
    if ((pathname === "/api/admin/fork/prepare" || pathname === "/api/admin/fork/consent") && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        const body = await readJsonBody(req) as { characterId?: unknown };
        const characterId = String(body.characterId ?? "");
        let fork = await forkPermission(characterId);
        if (!fork) { json(res, 404, { error: "The Character is not registered.", code: "fork_source_missing" }); return true; }
        if (pathname === "/api/admin/fork/consent" && fork.consent !== "notRequired") {
            await forkConsents.request(characterId, fork.activeUser.id);
            publishEvent("fork-consent-updated", { chatId: characterId });
            fork = (await forkPermission(characterId))!;
        }
        const registry = readRegistry(characterLifecycleDeps().paths), registered = [...registry.instances, ...registry.banned]; // v0.8.18.0: a BANned Character keeps its ID and port
        const takenPorts = registered.flatMap((entry) => { try { return [Number(new URL(entry.baseUrl).port)]; } catch { return []; } });
        json(res, 200, { ...fork, takenIds: [...characterLifecycleDeps().reservedIds(), ...registered.map((entry) => entry.instanceId)], takenPorts }); return true;
    }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/characters/restore/status. */
async function postAdminCharactersRestoreStatus(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.10.1: whether a Character is completely registered from its folder (v0.8.18.0: Heaven's Door's fork asks it when an
    // answer was lost; Crazy Diamond, which asked it first, was taken into Akane Chat).
    if (pathname === "/api/admin/characters/restore/status" && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        const body = await readJsonBody(req) as { instanceId?: unknown };
        try { json(res, 200, restoredRegistrationComplete(String(body.instanceId ?? ""), characterLifecycleDeps())); }
        catch (error) { if (error instanceof CharacterLifecycleError) { json(res, error.status, { error: error.message }); return true; } throw error; }
        return true;
    }
    return false;
}

/** v0.8.19.83: answers GET /api/admin/local-llms. */
async function getAdminLocalLlms(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    /**
     * v0.8.18.0 (the menu's [API keys / local LLM settings] lists the local LLMs; set up from there, its AI model's details get their default values automatically): the local LLMs of IC-Source's models.json (those
     * the default AI model offers), and the server URL a finished setup answered, written into the model's entry and its Aux
     * model's (if that is a local entry of its own) in IC-Source's models.json, and handed to every registered Character as a
     * request it applies on its next start (as the settings' "set for all"). The first LLM becomes the default AI model.
     */
    if (pathname === "/api/admin/local-llms" && req.method === "GET") {
        try { json(res, 200, { models: sourceModelOptions(independentCharacterSourceDir(INSTALL_ROOT)).filter((model) => model.provider === "local").map((model) => ({ ...model, apiModel: readModelDetails(path.join(independentCharacterSourceDir(INSTALL_ROOT), "config", "models.json"), model.id).apiModel })) }); }
        catch (error) { json(res, 500, { error: error instanceof Error ? error.message : String(error) }); }
        return true;
    }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/local-file-pick. */
async function postAdminLocalFilePick(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    /**
     * v0.8.18.5 (for a local LLM on another PC only the server's address is set for each LLM and image model; the rest follows and the connection is checked): only the address of the PC the servers run on (set up there by
     * servers/local with "use from the Yaori of another PC"). The rest is the setup's own: the speech AI behind
     * http://<address>:8096/v1 (llama-server: the shipped models on one GPU, T73) and http://<address>:11434/v1 (Ollama or the
     * balancer); every local LLM of IC-Source's whose name one of them has gets that server's URL, as a setup on this PC gives
     * it), the image server behind http://<address>:8070/v1 (added to IC-Source's local
     * image servers with the model it runs, or the entry of that URL updated). Each is checked first; nothing is written when
     * it does not answer, and the answer says why.
     */
    // v0.8.18.7 (a file at hand is chosen with the mouse or touch only): [Browse...] of "Local LLM settings": this PC's file
    // dialog (file-dialog.ts) with the setup window's filter and words; { path } or { path: null } when cancelled.
    if (pathname === "/api/admin/local-file-pick" && req.method === "POST") { await pickLocalFileRoute(req, res); return true; }
    return false;
}

/** T54 (R24): [Browse...] of "Local LLM settings": the kind asked (program, model, installer), this PC's file dialog, { path } or { path: null }. */
async function pickLocalFileRoute(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!mutationAllowed(req, res)) return;
    const body = await readJsonBody(req) as { kind?: unknown; initial?: unknown };
    const filters: Record<string, string> = { program: "imageProgramFilter", model: "imageModelFilter", installer: "installerFilter" };
    const kind = typeof body.kind === "string" && Object.hasOwn(filters, body.kind) ? body.kind : "";
    if (!kind) { json(res, 400, { error: "kind must be program, model or installer." }); return; }
    const words = localSetup.strings();
    const initial = typeof body.initial === "string" && body.initial.trim() ? path.dirname(body.initial.trim()) : "";
    try { json(res, 200, { path: await pickFile({ title: words.windowTitle ?? "Yaori", filter: words[filters[kind]!] ?? "", initial }) }); }
    catch (error) { json(res, error instanceof FileDialogError ? error.status : 500, { error: error instanceof Error ? error.message : String(error) }); }
}

/** v0.8.19.161: the Characters a custom AI model is handed to (their folders; the AI model a running one reports, Akane Chat reads no card). */
function customModelCharacters(): CustomModelCharacter[] {
    return independentCharacterInterface.publicSummary().instances
        .map((item) => ({ name: item.characterName || item.instanceId, dir: characterDir(INSTALL_ROOT, item.instanceId), model: independentCharacterInterface.participantDisplay(item.instanceId).model?.id, instanceId: item.instanceId }))
        .filter((item) => item.dir && fileExists(item.dir));
}
/**
 * v0.8.19.161 (the local LLM candidates installed from the window): the candidates of servers/local's list that a server
 * has and IC-Source does not, made AI models of their own (local-llm-catalog.ts); the names of those not made (a name taken).
 */
function adoptServedCandidates(sourceDir: string, servedIds: readonly string[]): string[] {
    const found = newCandidatesOf(sourceDir, serverDir(INSTALL_ROOT, SERVER_DIRS.local), servedIds);
    // v0.8.19.178: into IC-Source only; the Characters get them once the URL is saved (handServedCustomModels)
    if (found.add.length) addCustomModels({ sourceDir, characters: [], entries: found.add });
    return found.skipped;
}
/**
 * v0.8.19.177 (local LLMs installed from the window were added, and a Character went on offering only the four that ship):
 * the custom AI models of a server handed to every Character again once their server URL is saved, as IC-Source has them now.
 * A candidate was handed when it was made (adoptServedCandidates), before its URL was saved; a Character that runs took it at
 * once, without a URL, and a local LLM without a URL is not offered.
 * v0.8.19.178 (they looked usable after [Check connection] and were not; a Character's models.json is to stay as it was set up,
 * with only the added local AI models added): IC-Source's entry was handed as it is, and a Character whose models.json
 * could not take it whole (IC-Source's fallback order names models that Character does not have) got nothing. Each
 * Character gets a request of its own: an AI model it lacks, naming only what it has; a server URL an entry of its own
 * lacks. Its other settings stay.
 */
function handServedCustomModels(sourceDir: string, ids: readonly string[]): void {
    // v0.8.19.178: a request made for each Character (served-llm-hand-over.ts): what it lacks is added, what it has stays
    handServedLlms(customModelCharacters(), customEntriesOf(sourceDir, ids));
}
/**
 * v0.8.19.177 (local image models added afterwards could not be used by a Character): IC-Source's local image models handed to
 * every Character that lacks one of them (handNewImageModels: a request that adds them). A Character that could not be given
 * them is said in the log; the others get theirs.
 */
function handImageModelsToCharacters(sourceDir: string): void {
    try {
        const change = sourceImageModelsChange(path.join(sourceDir, "config", "models.json"));
        for (const item of customModelCharacters()) {
            try { if (handNewImageModels(item.dir, change) === "pending") console.log(`[LocalImage] the local image models of IC-Source were handed to ${item.name}.`); }
            catch (error) { console.error(`[ERROR] [LocalImage] the local image models could not be handed to ${item.name}: ${String(error)}`); }
        }
    } catch (error) { console.error(`[ERROR] [LocalImage] the local image models could not be handed to the Characters: ${String(error)}`); }
}
/** v0.8.19.83: a server PC's local LLMs (and its Web search) saved in IC-Source. */
async function remoteLocalLlm(res: ServerResponse, host: string, sourceDir: string): Promise<void> {
    // T73: the shipped models of one GPU on llama-server's port, the others (several GPUs' balancer, the candidates) on Ollama's
    const speechUrl = `http://${host}:${LOCAL_SPEECH_LLM_PORT}/v1`, ollamaUrl = `http://${host}:${LOCAL_LLM_PORT}/v1`;
    const [speech, ollama] = await Promise.all([serverModelIds(speechUrl), serverModelIds(ollamaUrl)]);
    if (!speech.ok && !ollama.ok) { json(res, 200, { ok: false, baseUrl: speechUrl, message: `${speech.message} ${ollama.message}` }); return; }
    const notAdded = adoptServedCandidates(sourceDir, ollama.ok ? ollama.ids : []); // v0.8.19.161: the candidates it has become AI models first
    const modelsPath = path.join(sourceDir, "config", "models.json");
    const servers = [[speech, speechUrl], [ollama, ollamaUrl]] as const;
    const found = sourceModelOptions(sourceDir).filter((model) => model.provider === "local")
        .map((model) => { const details = readModelDetails(modelsPath, model.id); return { ...model, url: servingUrl(details.apiModel, servers, details.fields.baseUrl) }; })
        .filter((model): model is typeof model & { url: string } => model.url !== null);
    const served = [...(speech.ok ? speech.ids : []), ...(ollama.ok ? ollama.ids : [])];
    if (!found.length) { json(res, 200, { ok: false, baseUrl: speech.ok ? speechUrl : ollamaUrl, served, message: `The server answers, but has none of IC-Source's local LLMs (it has: ${served.join(", ") || "nothing"}).` }); return; }
    // v0.8.18.7: the Web search of the same server (SearXNG), and the local Embedding already set, with it
    const searchUrl = await answersOk(`http://${host}:${LOCAL_SEARCH_PORT}/healthz`) ? `http://${host}:${LOCAL_SEARCH_PORT}` : "";
    let defaultModel = getDefaultModel();
    // T249 (A322-02): a model's own Aux model is saved with the URL of the server that has it (as the models found are), and left
    // as it is when neither server has it (also after the setup on this PC, which checks 127.0.0.1 here); PUT /api/admin/local-llms
    // still gives both the one URL it saves
    const auxUrl: AuxUrl = (aux) => servingUrl(aux.apiModel, servers, aux.fields.baseUrl);
    for (const model of found) defaultModel = saveLocalLlmUrl(sourceDir, model.id, model.url, searchUrl, auxUrl).defaultModel;
    handServedCustomModels(sourceDir, found.map((model) => model.id)); // v0.8.19.177: with their URL, to the Characters
    const linked = linkLocalEmbedding(sourceDir);
    res.once("finish", () => publishEvent("api-keys-updated", { slot: "local" }));
    // v0.8.19.32 (0.8.19.31: the names were made before the URL was saved): each as "(local:<this server's address>)"
    json(res, 200, { ok: true, baseUrl: found[0]!.url, models: found.map((model) => localModelLabel(model.label, model.url)), defaultModel, searchUrl, linked, notAdded }); return;
}

/**
 * v0.8.19.205 (the image models behind the load balancer): every Character's image models of a PC asked at the address that PC
 * answers at now (image-entrance.ts), from its next start. One that could not be changed is said in the log; the others are.
 */
function moveCharactersImageServer(from: string, to: string): void {
    for (const item of customModelCharacters()) {
        try { if (moveImageServerUrl(item.dir, from, to) === "pending") console.log(`[LocalImage] ${item.name}: its image models of ${from} are asked at ${to} from its next start.`); }
        catch (error) { console.error(`[ERROR] [LocalImage] the image server's address could not be changed for ${item.name}: ${String(error)}`); }
    }
}
/** v0.8.19.83: a server PC's image server saved in IC-Source. */
async function remoteImageServer(res: ServerResponse, host: string, sourceDir: string): Promise<void> {
    // v0.8.19.205: at its balancer's image entrance when the PC has one (servedImageAddress); the image models saved for the PC's
    // other address follow, in IC-Source and in every Character
    const { baseUrl, other, check } = await servedImageAddress(host, { llm: LOCAL_LLM_PORT, image: LOCAL_IMAGE_PORT });
    if (!check.ok || !check.model) { json(res, 200, { ok: false, baseUrl, message: check.message }); return; }
    const current = imageServersMoved(readSourceImageModels(sourceDir).current.local, other, baseUrl);
    // v0.8.19.4 (the report on the image server of v0.8.19.1, item 1): an entry for each model the server holds
    const served = [check.model, ...check.models.filter((id) => id !== check.model)];
    saveSourceImageModels(sourceDir, { local: mergeServedImageModels(current, baseUrl, host, check) });
    console.log(`[LocalImage] the image server of ${host} (${served.join(", ")}) was saved in IC-Source's config/models.json.`);
    moveCharactersImageServer(other, baseUrl); // v0.8.19.205: before what they lack is handed (the same server is not handed twice)
    handImageModelsToCharacters(sourceDir); // v0.8.19.177
    json(res, 200, { ok: true, baseUrl, model: check.model, models: served, message: check.message }); return;
}

/** v0.8.19.199: the window's choice for BGE-M3 (`dense`: its dense vector used too, or sparse only); undefined: as it is. */
function denseAsked(body: Record<string, unknown>): boolean | undefined { return typeof body.dense === "boolean" ? body.dense : undefined; }
/** v0.8.19.199: the BGE-M3 entry's `dense` as the window chose it (nothing when it did not choose). */
function denseOf(dense: boolean | undefined): { dense?: boolean } { return dense === undefined ? {} : { dense }; }

/** v0.8.19.83: a server PC's Embedding servers saved in IC-Source; v0.8.19.199: with `dense`, BGE-M3's dense vector used too (true) or not (false). */
async function remoteEmbedding(res: ServerResponse, host: string, sourceDir: string, dense?: boolean): Promise<void> {
    // v0.8.18.5 (the Embedding too can be on a server of one's own): Qwen3-Embedding behind
    // http://<address>:11434/v1 (Ollama, the models that server has) and BGE-M3 sparse behind http://<address>:8090; the
    // local Embedding models of IC-Source's list get those URLs (new Characters and "Set for all Characters" take them,
    // as the settings' [Detailed settings] of the Embedding model). Which Embedding model an AI model uses is not changed here.
    // T162: and Qwen3-VL-Embedding behind http://<address>:8095/v1 (llama-server, which answers with the model's name)
    const ollamaUrl = `http://${host}:${LOCAL_LLM_PORT}/v1`, sparseUrl = `http://${host}:${LOCAL_SPARSE_PORT}`, vlUrl = `http://${host}:${LOCAL_VL_EMBEDDING_PORT}/v1`;
    const [served, sparse, vl] = await Promise.all([serverModelIds(ollamaUrl), sparseServerAnswers(sparseUrl), serverModelIds(vlUrl)]);
    const choiceModel = getDefaultModel() || sourceModelOptions(sourceDir)[0]?.id || "";
    if (!choiceModel) { json(res, 200, { ok: false, baseUrl: ollamaUrl, message: "IC-Source has no AI model to keep the Embedding models' list with." }); return; }
    const current = readSourceEmbedding(sourceDir, choiceModel).current as { ids: string[]; defaulted: boolean; entries: Array<Record<string, unknown> & { id: string; provider: string; model: string }> };
    const found: string[] = [];
    const localModels = current.entries.filter((entry) => entry.provider === "openai-compatible" || entry.provider === "sparse").map((entry) => {
        const { available: _a, own: _o, shownDimensions: _s, ...kept } = entry;
        if (entry.provider === "sparse" && sparse.ok) { found.push(String(entry.label)); return { ...kept, baseUrl: sparseUrl, ...denseOf(dense) }; }
        const url = entry.provider === "openai-compatible" ? servingUrl(entry.model, [[served, ollamaUrl], [vl, vlUrl]]) : null; // T162: Ollama's or llama-server's
        if (url) { found.push(String(entry.label)); return { ...kept, baseUrl: url }; }
        return kept;
    });
    if (!found.length) { json(res, 200, { ok: false, baseUrl: ollamaUrl, message: [served.ok ? `${ollamaUrl} has none of IC-Source's Embedding models (it has: ${served.ids.join(", ") || "nothing"}).` : served.message, sparse.ok ? "" : sparse.message].filter(Boolean).join(" ") }); return; }
    saveSourceEmbedding(sourceDir, { model: choiceModel, embedding: current.defaulted ? null : current.ids, localModels });
    console.log(`[LocalEmbedding] the Embedding servers of ${host} (${found.join(", ")}) were saved in IC-Source's config/models.json.`);
    json(res, 200, { ok: true, baseUrl: ollamaUrl, models: found, linked: linkLocalEmbedding(sourceDir) }); return; // v0.8.18.7: with the local LLMs set
}

/**
 * T162: the URL of the first server that has the model (by its name, or Ollama's "<name>:latest"), or null.
 * T245 (A28-01): the server it is set to now (`current`, its saved URL) when that one has it, though one before it has it too: checking
 * the connection does not move a model to another server (one left unset, or set to a server that does not answer or lacks it: the first).
 */
function servingUrl(model: string, servers: ReadonlyArray<readonly [Awaited<ReturnType<typeof serverModelIds>>, string]>, current?: unknown): string | null {
    const has = (answer: Awaited<ReturnType<typeof serverModelIds>>) => answer.ok && answer.ids.some((id) => id === model || id === `${model}:latest`);
    const serving = servers.filter(([answer]) => has(answer)).map(([, url]) => url);
    return serving.find((url) => url === current) ?? serving[0] ?? null;
}
/** v0.8.19.83: answers POST /api/admin/local-remote. */
async function postAdminLocalRemote(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/local-remote" && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        const body = await readJsonBody(req) as { kind?: unknown; host?: unknown };
        const host = remoteHostOf(body.host);
        if (!host) { json(res, 400, { error: "Enter the server PC's address only (an IP address or a host name, no http:// and no port)." }); return true; }
        try {
            const sourceDir = independentCharacterSourceDir(INSTALL_ROOT);
            if (body.kind === "llm") { await remoteLocalLlm(res, host, sourceDir); return true; }
            if (body.kind === "image") { await remoteImageServer(res, host, sourceDir); return true; }
            if (body.kind === "embedding") { await remoteEmbedding(res, host, sourceDir, denseAsked(body)); return true; } // v0.8.19.199: and BGE-M3's dense
            json(res, 400, { error: "kind must be llm, embedding or image." });
        } catch (error) {
            answerModelError(res, error);
        }
        return true;
    }
    return false;
}

/**
 * v0.8.19.219 (the row "OpenAI-compatible router" of [API keys / local LLM settings]; router-models.ts): the router's key saved in
 * IC-Source's .env ("" without one; the key is never answered, only whether there is one).
 */
function sourceRouterKey(sourceDir: string, env: string): string { // v0.8.22.61: the key of one router (`env`: ROUTER_API_KEY, ROUTER_2_API_KEY …)
    return routerKeyIn(sourceEnvValues(sourceDir), env);
}
/** v0.8.22.61: a router's key (`env`) among the values of a .env ("" without one). */
function routerKeyIn(values: ReadonlyMap<string, string>, env: string): string {
    const value = values.get(env) ?? "";
    return isUsableKey(value) ? value.trim() : "";
}
/** v0.8.19.219: one page of a router's GET /models: its body (a refusal or no answer: a ModelDetailsError that says why). */
async function routerPage(url: string, key: string): Promise<unknown> {
    let response: Response;
    try { response = await fetch(url, { headers: { accept: "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, signal: AbortSignal.timeout(30000) }); }
    catch (error) { const why = saidWithout(noAnswerReason(error), key); throw new ModelDetailsError(502, `No answer from ${url} (${why}).`, { code: "noAnswer", params: { url, why } }); } // v0.8.22.45: never with the key
    // v0.8.22.46: nor do the router's words of a refusal have the key (taken out before the words are cut, so that no part of it stays)
    if (!response.ok) {
        const message = saidWithout(serviceSaid(await response.text().catch(() => "")), key);
        throw new ModelDetailsError(502, httpFailureText(url, response.status, message), { code: "http", params: { url, status: response.status, message } });
    }
    try { return await response.json(); } catch { throw new ModelDetailsError(502, `${url} did not answer JSON.`, { code: "notJson", params: { url } }); }
}
/**
 * v0.8.19.219: a router's models (GET {url}/models with its key), every page of the list (OpenRouter's `links.next`, on the
 * router's own site; a page asked once).
 */
async function routerList(url: string, key: string): Promise<RouterLists> {
    const items: unknown[] = [], asked = new Set<string>();
    let next: string | null = `${url}/models`;
    while (next && !asked.has(next)) {
        asked.add(next);
        const body = await routerPage(next, key) as { data?: unknown; links?: { next?: unknown } } | null;
        const page = Array.isArray(body) ? body : body?.data;
        if (!Array.isArray(page)) throw new ModelDetailsError(502, `The answer of ${next} has no list of models (data).`, { code: "noList", params: { url: next } });
        items.push(...page);
        // v0.8.19.222 (static analysis of 0.8.19.221, 07): a relative link is read from the page it is on (`?page=2` of /v1/models is
        // /v1/models?page=2; before, it was read from the router's URL, /v1?page=2, and the list failed)
        const link: URL | null = typeof body?.links?.next === "string" ? new URL(body.links.next, next) : null;
        next = link && link.origin === new URL(url).origin ? link.href : null;
    }
    return { models: routerModelsOf(items), embeddings: routerEmbeddingsOf(items), images: routerImagesOf(items) }; // v0.8.22.45: with the Embedding models of the same list; v0.8.22.48: and the image models
}
/** v0.8.19.222: a key typed in the router's window (a single line of at most 4096 characters), or "" when none was typed (the list is asked with it). */
function routerKeyOf(value: unknown): string {
    const key = typeof value === "string" ? value.trim() : "";
    if (/[\r\n]/u.test(key) || key.length > 4096) throw new ModelDetailsError(400, "API key must be a single line of at most 4096 characters.");
    return key;
}
/**
 * v0.8.19.219: why a router's AI model is kept when it is no longer checked (deleteCustomModel's reasons), or null.
 * v0.8.22.46: asked with IC-Source's models.json as the save read it (`file`); it was read again for every model unchecked.
 */
function routerModelInUse(file: Record<string, unknown>, id: string, characters: readonly CustomModelCharacter[]): ModelUse | null {
    const references = customModelUsers(file, id);
    if (references.length) return { use: "auxOrFallback", names: references }; // v0.8.22.75: each model by itself
    if (getDefaultModel() === id) return { use: "default", names: [] };
    const users = characters.filter((character) => character.model === id).map((character) => character.name);
    return users.length ? { use: "character", names: users } : null;
}
type RouterShown = { slot: string; url: string; keySet: boolean; models: Array<{ id: string; label: string }>; embeddings: Array<{ id: string; label: string }>; images: Array<{ id: string; label: string }> };
/**
 * v0.8.19.219: IC-Source's router models as the window shows them. v0.8.22.61 (several routers): every router, in the order of its
 * number: its slot, its URL (its first entry's), whether its key is saved, and the ids at the router checked of each kind.
 */
function routerState(sourceDir: string, stored: StoredModels = storedModelsOf(sourceDir)): { routers: RouterShown[] } {
    const keys = sourceEnvValues(sourceDir); // each read once, for every router
    return { routers: routerSlots(stored).map((slot) => routerShown(keys, stored, slot)) };
}
function routerShown(keys: ReadonlyMap<string, string>, stored: StoredModels, slot: string): RouterShown {
    const env = routerEnvOf({ slot }), own = routerEntries(stored, env);
    return { slot, url: savedRouterUrl(stored, env), keySet: Boolean(routerKeyIn(keys, env)), models: own.models.map((entry) => ({ id: String(entry.apiModel), label: String(entry.label ?? entry.id) })),
        embeddings: own.embeddings.map(routerEmbeddingShown) /* v0.8.22.45 */, images: own.images.map(routerEmbeddingShown) /* v0.8.22.48 */ };
}
/** v0.8.22.61: the entries of the router whose key is `env`: its AI models, its Embedding models and its image models. */
function routerEntries(stored: StoredModels, env: string): { models: Array<Record<string, unknown>>; embeddings: Array<Record<string, unknown>>; images: Array<Record<string, unknown>> } {
    return { models: stored.models.filter((entry) => ofRouter(entry, ROUTER_PROVIDER, env)),
        embeddings: storedEmbeddingEntries(stored).filter((entry) => ofRouter(entry, ROUTER_EMBEDDING_PROVIDER, env)),
        images: storedImageEntries(stored).filter((entry) => ofRouter(entry, ROUTER_IMAGE_PROVIDER, env)) };
}
/**
 * v0.8.22.61: the slots of the routers IC-Source's models.json has entries of, in the order of their numbers. An entry of a
 * router whose apiKeyEnv is no router's key (router-slots.ts) is an error naming it (R10: it is of no router; nothing guesses which); one that names none is the first router's, as models.json reads it.
 */
function routerSlots(stored: StoredModels): string[] {
    const entries = [...stored.models.filter((entry) => entry.provider === ROUTER_PROVIDER), ...storedEmbeddingEntries(stored).filter((entry) => entry.provider === ROUTER_EMBEDDING_PROVIDER), ...storedImageEntries(stored).filter((entry) => entry.provider === ROUTER_IMAGE_PROVIDER)];
    const slots = new Set<string>();
    for (const entry of entries) {
        const slot = routerSlotOfEnv(routerKeyOfModel(entry.apiKeyEnv));
        if (!slot) throw new ModelDetailsError(500, `IC-Source's models.json: the router's model ${String(entry.id)} has an apiKeyEnv that is no router's key (${String(entry.apiKeyEnv)}).`);
        slots.add(slot);
    }
    return [...slots].sort((a, b) => routerNumber(a)! - routerNumber(b)!);
}
/**
 * The URL of a router that is saved: the `baseUrl` of the first of its entries in IC-Source's models.json (the AI models, then
 * the Embedding models: v0.8.22.45, then the image models: v0.8.22.48); "" when there is none. v0.8.22.61: of the router whose key is `env`.
 */
function savedRouterUrl(stored: StoredModels, env: string): string {
    const own = routerEntries(stored, env);
    return String([...own.models, ...own.embeddings, ...own.images][0]?.baseUrl ?? "");
}
/** A router's Embedding model as the window shows it: its name at the router, and its name in the lists. */
function routerEmbeddingShown(entry: Record<string, unknown>): { id: string; label: string } {
    return { id: String(entry.model), label: String(entry.label ?? entry.id) };
}
/**
 * v0.8.19.219: the router's models checked, written (router-models.ts routerChange; custom-model-files.ts changeCustomModels).
 * v0.8.19.222 (static analysis of 0.8.19.221, 05): the list is asked with the key typed in the window (else the one saved), and the
 * window saves that key (PUT /api/admin/api-keys, which hands it to every Character) only after the models were saved. Before, the
 * key was saved first, and a failure of the models left the router's AI models with a key that may not be theirs.
 */
async function saveRouterModels(sourceDir: string, slot: string, url: string, save: RouterSave, typedKey: string): Promise<Record<string, unknown>> {
    forgetRouterKeyProven(); // v0.8.22.55: what an earlier save proved of a key is of that save only
    const before = storedModelsOf(sourceDir); // v0.8.20.13 (R10): the one entry
    const at = routerOfSave(before, slot, url, save), env = routerEnvOf(at); // v0.8.22.61: the router of the save ("": a new one, its slot the smallest free)
    const saved = savedRouterKeyAt(sourceDir, env, savedRouterUrl(before, env), url); // v0.8.22.47: read once for the save
    const asked = routerKeyFor(typedKey, () => saved);
    const answers = await routerAnswersFor(before, at, asked, save);
    const written = await answeredSaveWritten(sourceDir, { at, save, answers, asked, saved });
    noteKeyProvenBySave(url, typedKey, answers);
    return written;
}
/** T346 (out of saveRouterModels, by role): a save the router answered (`answers`) is written, and what was written is answered. `saved`: the key of the router before the save. */
async function answeredSaveWritten(sourceDir: string, { at, save, answers, asked, saved }: { at: RouterAt; save: RouterSave; answers: RouterAnswers; asked: RouterKey; saved: SavedRouterKey }): Promise<Record<string, unknown>> {
    const { url } = at, env = routerEnvOf(at);
    const hadLlm = sourceHasLlm(sourceDir);
    const refused = routerRefusals(answers, asked); // v0.8.22.63: the names refused, as the answer and a refusal say them
    const { plan, handed } = writeRouterSave(sourceDir, at, save, answers, refused);
    const { change, embedding, image } = plan;
    // v0.8.22.47: the router's entries are at another address now: the key that is saved is the former router's, and is taken away
    const unkeyed = await formerRouterKeyRemoved(sourceDir, at.slot, saved.elsewhere, change.add.length + embedding.add.length + image.add.length);
    const defaultModel = adoptFirstDefaultModel(sourceDir, hadLlm, { apiKeyEnv: env }) ?? getDefaultModel();
    console.log(`[Router] ${at.slot} ${url}: ${plan.chosen.length} models checked; ${change.add.length} written, ${change.remove.length} removed, ${change.kept.length} kept in use, ${change.skipped.length} names taken, ${change.unlisted.length} not listed; Embedding models: ${embedding.add.length} written, ${embedding.remove.length} removed, ${embedding.kept.length} kept in use; image models: ${image.add.length} written, ${image.remove.length} removed, ${image.kept.length} kept in use.`);
    return { ...routerState(sourceDir), slot: at.slot, kept: [...change.kept, ...embedding.kept, ...image.kept], taken: [...change.skipped, ...embedding.skipped, ...image.skipped], unlisted: change.unlisted, refused, defaultModel, ...handed,
        keyRemoved: unkeyed.removed, skipped: [...handed.skipped, ...unkeyed.failed] };
}
/**
 * v0.8.22.61 (several routers): the router a save is of. `slot` "" is a new router: the smallest number no router has
 * (router-slots.ts), and it needs a model (checked, or typed by name): a router without one is none (its key could not be checked,
 * and nothing would say that it is there). Another `slot` is a router there is (none there: 404). A URL another router has is
 * refused (409): each router is one address with its own key.
 */
function routerOfSave(stored: StoredModels, slot: string, url: string, save: RouterSave): RouterAt {
    const slots = routerSlots(stored);
    if (slot && !slots.includes(slot)) throw new ModelDetailsError(404, `There is no router ${slot}.`);
    if (!slot && !Object.values(save).some((names) => names.length > 0)) throw new ModelDetailsError(400, "Check a model of the new router (or type its name) before saving it.", { code: "nothingChecked" });
    for (const one of slots) if (one !== slot && savedRouterUrl(stored, routerEnvOf({ slot: one })) === url) throw new ModelDetailsError(409, `Another router has this URL already (${url}). Nothing was saved.`, { code: "urlTaken", params: { url } });
    return { url, slot: slot || freeRouterSlot(slots) };
}
/**
 * v0.8.22.63: a save (PUT) that would leave the router no model of any kind (all unchecked, and the names typed refused or none)
 * is refused (400) before anything is written: a router is its models, and one without any is none (as a new router with none,
 * routerOfSave). Saved, the router would leave the pull-down while its key stayed in its slot, and the next new router would take
 * that slot with another address's key shown as saved. A router is taken away with [Remove] (DELETE: its key and picture too).
 * Until v0.8.22.62 such a save removed the models and left the key. It says why the models were not saved: the names refused, as
 * the answer of a save says them (routerRefusals: with the note of a saved key not sent), and the names another model has.
 */
function refuseRouterLeftEmpty(stored: StoredModels, at: RouterAt, plan: RouterSavePlan, refusals: NamedRouterRefusal[]): void {
    const own = routerEntries(stored, routerEnvOf(at));
    const left = (entries: Array<Record<string, unknown>>, change: RouterChange): boolean => change.add.length > 0 || entries.some((entry) => !change.remove.includes(String(entry.id)));
    if (left(own.models, plan.change) || left(own.embeddings, plan.embedding) || left(own.images, plan.image)) return;
    const skipped = [...plan.change.skipped, ...plan.embedding.skipped, ...plan.image.skipped];
    const why: Array<[string, string[]]> = [["the models typed by name did not answer", refusals.map((refusal) => `${refusal.id} (${refusal.reason})`)],
        ["the names are taken by other models", skipped]]; // the English sentence (the log); `said` below for the page
    const said = why.filter(([, names]) => names.length > 0).map(([what, names]) => `${what}: ${names.join(", ")}`);
    throw new ModelDetailsError(400, `The router would have no model left${said.length ? `: ${said.join("; ")}` : ""}. To remove the router, use [Remove]. Nothing was saved.`, { code: "leftEmpty", params: { refused: refusals, skipped } });
}
/** v0.8.22.61: nothing checked or typed, of every kind (a router removed is saved so). */
const NOTHING_CHECKED: RouterSave = { models: [], named: [], embeddings: [], namedEmbeddings: [], images: [], namedImages: [] };
const NOTHING_ANSWERED = (): RouterAnswers => ({ list: { models: [], embeddings: [], images: [] }, byName: { models: [], refused: [] }, embedded: { models: [], refused: [] }, drawn: { models: [], refused: [] } });
/**
 * v0.8.22.61 ([Remove] of the router's window): the router of `slot` is removed: every entry of it (its AI models, Embedding
 * models and image models: a save with nothing checked), its API key (IC-Source's .env and every Character's) and its picture.
 * A model of it in use (the default AI model, a Character's, an Aux model, a deliberation model or a fallback, an Embedding or image model an AI model
 * names, an image partner's) refuses the removal (409) with what uses it, and nothing is removed. The router is not asked anything.
 */
async function removeRouter(sourceDir: string, slot: string): Promise<Record<string, unknown>> {
    if (!slot) throw new ModelDetailsError(400, "slot must name the router to remove.");
    const stored = storedModelsOf(sourceDir);
    if (!routerSlots(stored).includes(slot)) throw new ModelDetailsError(404, `There is no router ${slot}.`);
    const at = { slot, url: savedRouterUrl(stored, routerEnvOf({ slot })) }, characters = customModelCharacters();
    // one reading, one plan: nothing is waited for between it and the writing (the router is not asked)
    const plan = routerSavePlan(stored, at, NOTHING_CHECKED, NOTHING_ANSWERED(), characters);
    refuseRouterRemoval([...plan.change.kept, ...plan.embedding.kept, ...plan.image.kept]);
    const handed = writePlannedSave(sourceDir, stored, characters, plan, at);
    const unkeyed = await routerKeyRemoved(sourceDir, slot, "the router was removed");
    forgetUserIcon("provider", slot); // its picture: a router added later in this slot is not shown with it
    const removed = plan.change.remove.length + plan.embedding.remove.length + plan.image.remove.length;
    console.log(`[Router] ${slot} ${at.url}: removed (${removed} models).`);
    return { ...routerState(sourceDir), slot, url: at.url, removed, ...handed, skipped: [...handed.skipped, ...unkeyed.failed] };
}
/** v0.8.22.75: the models kept because they are in use, each with what it is used as (the English sentence of a refusal). */
const keptModelsText = (kept: readonly KeptModel[]): string => kept.map((item) => `${item.label} (${item.reason})`).join(", ");
/** A router is not removed while a model of it is in use (`kept`: which, and why): nothing is removed. */
function refuseRouterRemoval(kept: readonly KeptModel[]): void {
    if (kept.length) throw new ModelDetailsError(409, `The router cannot be removed while these models are in use: ${keptModelsText(kept)}. Nothing was removed.`, { code: "inUse", params: { kept } });
}
/** What the router answered for a save: its list, and the models typed by name that answered (and the ones refused, with why). */
type RouterAnswers = { list: RouterLists; byName: Awaited<ReturnType<typeof namedRouterModels>>; embedded: Awaited<ReturnType<typeof namedRouterEmbeddings>>; drawn: Awaited<ReturnType<typeof namedRouterImages>> };
/**
 * v0.8.22.55 (out of saveRouterModels, by role): the router is asked everything a save needs of it, before anything is
 * written. `before`: IC-Source's models.json as it is read before the asking; it says how the router is asked (whether its
 * list is needed), and refuses, before a picture is paid for, a save that would be refused without the pictures (v0.8.22.48:
 * the image models typed by name draw theirs last; a save that is refused then has cost no picture). Nothing of `before` is
 * written: while the router is waited for, the settings may be changed elsewhere (writeRouterSave reads them again).
 */
async function routerAnswersFor(before: StoredModels, at: RouterAt, asked: RouterKey, save: RouterSave): Promise<RouterAnswers> {
    const { key } = asked, { url } = at, calls = akaneChatCallsOf(); // T189: one reading for the save (R16)
    const byName = await namedRouterModels(url, key, save.named, calls.check);
    const embedded = await namedRouterEmbeddings(url, key, save.namedEmbeddings, calls.check); // v0.8.22.45
    const list = await withKeyNote(asked, () => routerListFor(url, key, routerSaveNeedsList(before, at, save, byName.models.length + embedded.models.length)));
    const allDrawn = { models: save.namedImages.map((id) => ({ id, name: id })), refused: [] };
    routerSavePlan(before, at, save, { list, byName, embedded, drawn: allDrawn }, customModelCharacters()); // refuses what would be refused with every picture drawn
    return { list, byName, embedded, drawn: await namedRouterImages(url, key, save.namedImages, calls.picture) };
}
/** What a save of the router changes: the AI models, the Embedding models and the image models, and the models checked (`chosen`: with the ones typed by name that answered). */
type RouterSavePlan = { change: ReturnType<typeof routerChange>; embedding: ReturnType<typeof routerEmbeddingChange>; image: ReturnType<typeof routerImageChange>; chosen: string[]; embeddings: string[]; images: string[] };
/**
 * v0.8.22.55 (out of saveRouterModels, by role): what a save changes in `stored` (IC-Source's models.json as it is read),
 * with what the router answered. Nothing is written here. The save is refused when it would leave the router's entries at
 * two addresses (refuseRouterAtTwoAddresses).
 * v0.8.19.219: the router's models checked (router-models.ts routerChange). v0.8.22.44: a model that is there keeps its own
 * settings when it is typed by name again (it is not one of a list). v0.8.22.45: the router's Embedding models checked (and
 * the ones typed by name that embedded), as entries of embeddingModels. v0.8.22.48: the router's image models checked (and
 * the ones typed by name that drew a picture), as entries of imageModels.
 */
function routerSavePlan(stored: StoredModels, at: RouterAt, save: RouterSave, answers: RouterAnswers, characters: readonly CustomModelCharacter[]): RouterSavePlan {
    const { models } = stored;
    const there = new Set(routerEntries(stored, routerEnvOf(at)).models.map((entry) => String(entry.apiModel))); // v0.8.22.61: this router's
    const listed = [...answers.list.models, ...answers.byName.models.filter((model) => !there.has(model.id))];
    const chosen = [...save.models, ...answers.byName.models.map((model) => model.id)];
    const change = routerChange(models, listed, chosen, at, (id) => routerModelInUse(stored.file, id, characters));
    const embeddings = [...save.embeddings, ...answers.embedded.models.map((model) => model.id)];
    const embedding = routerEmbeddingChange(storedEmbeddingEntries(stored), [...answers.list.embeddings, ...answers.embedded.models], embeddings, at, (id) => routerEmbeddingInUse(models, id));
    const partners = imagePartners(); // the image partners: read once for the plan
    const images = [...save.images, ...answers.drawn.models.map((model) => model.id)];
    const image = routerImageChange(storedImageEntries(stored), [...answers.list.images, ...answers.drawn.models], images, at, (id) => routerImageInUse(models, partners, id));
    refuseRouterAtTwoAddresses(routerAway(stored, at), [...change.kept, ...embedding.kept, ...image.kept]);
    return { change, embedding, image, chosen, embeddings, images };
}
/**
 * v0.8.22.55 (out of saveRouterModels, by role): the save is written. IC-Source's models.json is read again here, after the
 * router was waited for, and the change is made of that reading and written at once (nothing is waited for in between): a
 * setting of a model that was changed elsewhere while the router answered (its details saved from another window) stays as
 * it was changed, and a model that came into use meanwhile is kept. Until v0.8.22.54 the change was made of the reading
 * before the waiting, and the models checked that the save leaves as they are were written back as they had been read then.
 * The ones left as they are go to the Characters again with the change, as the AI models do (v0.8.19.222).
 */
function writeRouterSave(sourceDir: string, at: RouterAt, save: RouterSave, answers: RouterAnswers, refused: NamedRouterRefusal[]): { plan: RouterSavePlan; handed: ReturnType<typeof changeCustomModels> } {
    const stored = storedModelsOf(sourceDir), characters = customModelCharacters();
    const plan = routerSavePlan(stored, at, save, answers, characters);
    refuseRouterLeftEmpty(stored, at, plan, refused); // v0.8.22.63: before anything is written
    return { plan, handed: writePlannedSave(sourceDir, stored, characters, plan, at) };
}
/** v0.8.22.61 (out of writeRouterSave: [Remove] writes its plan too): a plan written, of the reading it was made of (`stored`). */
function writePlannedSave(sourceDir: string, stored: StoredModels, characters: readonly CustomModelCharacter[], plan: RouterSavePlan, at: RouterAt): ReturnType<typeof changeCustomModels> {
    const { change, embedding, image } = plan;
    return changeCustomModels({ sourceDir, characters, add: [...change.add, ...routerEntriesUnchanged(stored.models, plan.chosen, change, at)], remove: change.remove,
        embedding: { add: [...embedding.add, ...routerEmbeddingsUnchanged(storedEmbeddingEntries(stored), plan.embeddings, embedding, at)], remove: embedding.remove },
        image: { add: [...image.add, ...routerImagesUnchanged(storedImageEntries(stored), plan.images, image, at)], remove: image.remove } });
}
/**
 * v0.8.22.55: a model typed by name answered in this save, asked with the key typed in the window: that key is proven at
 * this URL (api-key-check.ts noteRouterKeyProven; the window saves the key next, and it is not asked of the router again).
 */
function noteKeyProvenBySave(url: string, typedKey: string, answers: RouterAnswers): void {
    if (typedKey && answers.byName.models.length + answers.embedded.models.length + answers.drawn.models.length > 0) noteRouterKeyProven(url, typedKey);
}
/** What the router's window saves: the ids at the router checked and the names typed, of the models to talk with and (v0.8.22.45) of the Embedding models. */
type RouterSave = { models: string[]; named: string[]; embeddings: string[]; namedEmbeddings: string[]; images: string[]; namedImages: string[] }; // v0.8.22.48: the image models
type RouterLists = { models: RouterModelInfo[]; embeddings: RouterEmbeddingInfo[]; images: RouterImageInfo[] };
/** v0.8.22.48: IC-Source's imageModels as they are written (a file may be without the list: none). */
function storedImageEntries(stored: StoredModels): Array<Record<string, unknown>> {
    // the file passed its check (stored-models.ts): a list of entries, or no list at all (imageModels may be absent)
    return stored.checked.imageModels ? stored.file.imageModels as Array<Record<string, unknown>> : [];
}
/**
 * v0.8.22.48: why a router's image model is kept when it is no longer checked: an AI model of IC-Source names it (its image
 * model, or one it falls back to), or an image partner draws with it (`partners`: as the save read them, once); else null.
 */
function routerImageInUse(models: ReadonlyArray<Record<string, unknown>>, partners: ReadonlyArray<ImagePartner>, id: string): ModelUse | null {
    const users = models.filter((entry) => namesImage(entry, id)).map(modelShownName);
    if (users.length) return { use: "imageOf", names: users };
    const drawing = partners.filter((partner) => partner.imageModel === id).map((partner) => partner.name);
    return drawing.length ? { use: "imagePartner", names: drawing } : null;
}
const namesImage = (entry: Record<string, unknown>, id: string): boolean => entry.imageModel === id || (Array.isArray(entry.imageFallback) && entry.imageFallback.includes(id));
/** v0.8.22.45: IC-Source's embeddingModels as they are written (the entries the router's change is made of). */
function storedEmbeddingEntries(stored: StoredModels): Array<Record<string, unknown>> {
    return stored.file.embeddingModels as Array<Record<string, unknown>>; // a list of entries: the file passed its check (stored-models.ts)
}
/** v0.8.22.45: why a router's Embedding model is kept when it is no longer checked (an AI model of IC-Source names it), or null. */
function routerEmbeddingInUse(models: ReadonlyArray<Record<string, unknown>>, id: string): ModelUse | null {
    const users = models.filter((entry) => namesEmbedding(entry, id)).map(modelShownName);
    return users.length ? { use: "embedding", names: users } : null;
}
const namesEmbedding = (entry: Record<string, unknown>, id: string): boolean => Array.isArray(entry.embedding) && entry.embedding.includes(id);
const modelShownName = (entry: Record<string, unknown>): string => String(entry.label ?? entry.id);
/**
 * v0.8.22.44, v0.8.22.45: whether a save needs the router's list. To make an entry of a model checked that is not there yet
 * (an AI model, an Embedding model); and when the URL is another than the one of the router's entries there (AI models and
 * Embedding models: both hold it) and no model typed by name answered at it (`answered`): nothing else says that the URL is a
 * router's (a URL typed wrong would be written into every entry of the router, here and in the Characters).
 */
function routerSaveNeedsList(stored: StoredModels, at: RouterAt, save: RouterSave, answered: number): boolean {
    const { url } = at, { models: own, embeddings, images } = routerEntries(stored, routerEnvOf(at)); // v0.8.22.61: this router's
    const toMake = someNotThere(own, "apiModel", save.models) || someNotThere(embeddings, "model", save.embeddings) || someNotThere(images, "model", save.images); // v0.8.22.48: an image model too
    // v0.8.22.55: only the entries that stay checked are written with the URL; with every entry there unchecked, a save
    // is as the first one of a router (an image model typed by name goes on to draw its picture)
    const staying = [...entriesChecked(own, "apiModel", save.models), ...entriesChecked(embeddings, "model", save.embeddings), ...entriesChecked(images, "model", save.images)];
    return toMake || routerUrlUnproven(staying, url, answered);
}
/** The entries there whose model is checked (`field`: where an entry names its model at the router). */
const entriesChecked = (entries: ReadonlyArray<Record<string, unknown>>, field: string, checked: readonly string[]): Array<Record<string, unknown>> => entries.filter((entry) => checked.includes(String(entry[field])));
/** The URL is not known to be the router's: it is another than the one of an entry that stays (`entries`), and no model typed by name answered at it. */
const routerUrlUnproven = (entries: ReadonlyArray<Record<string, unknown>>, url: string, answered: number): boolean => answered === 0 && entries.some((entry) => entry.baseUrl !== url);
/** Whether one of the models checked has no entry yet (`field`: where an entry names its model at the router). */
function someNotThere(entries: ReadonlyArray<Record<string, unknown>>, field: string, checked: readonly string[]): boolean {
    const there = new Set(entries.map((entry) => String(entry[field])));
    return checked.some((id) => !there.has(id));
}
/**
 * v0.8.22.43 (a router that gives no list), v0.8.22.44: the router's list for a save. When it is `needed` (routerSaveNeedsList), a
 * list the router does not give fails the save, as before. With only models that are there checked at their own URL (a key
 * changed, a model unchecked), and with models typed by name that generate, a list the router does not give is no list.
 */
async function routerListFor(url: string, key: string, needed: boolean): Promise<RouterLists> {
    try { return await routerList(url, key); }
    catch (error) {
        if (needed || !(error instanceof ModelDetailsError)) throw error;
        return { models: [], embeddings: [], images: [] };
    }
}
/** A model typed by name that is not saved (`kind`, v0.8.22.45: one to talk with, or an Embedding model): the router's status and words (`status` null: no answer, `message` why), and `reason`, both in a sentence (English). */
type NamedRouterRefusal = { id: string; kind: "chat" | "embedding" | "image"; reason: string; keyWithheld?: true } & RouterAnswerRefusal; // v0.8.22.75: with `said` and `keyWithheld` (the page words them)
/**
 * v0.8.22.43 (a router that gives no list): the models typed by name. Each is asked to generate a small message at the
 * router's URL (the request an API key is checked with, api-key-check.ts); one that generates becomes a model as the
 * list would have named it (its name its id, nothing else known), one that does not is refused with why.
 */
async function namedRouterModels(url: string, key: string, named: readonly string[], record: ImageCallRecorder): Promise<{ models: RouterModelInfo[]; refused: NamedRouterRefusal[] }> {
    const models: RouterModelInfo[] = [], refused: NamedRouterRefusal[] = [];
    for (const id of named) {
        const refusal = await namedRouterRefusal(url, key, id, record);
        if (refusal) refused.push(refusal); else models.push({ id, name: id, images: false });
    }
    return { models, refused };
}
/** Why a model typed by name is not saved (said in the log, never with the key); null when it generated the small message. */
async function namedRouterRefusal(url: string, key: string, id: string, record: ImageCallRecorder): Promise<NamedRouterRefusal | null> {
    const answer = await routerModelRefusal({ apiModel: id, baseUrl: url }, key, record);
    return answer && namedRefusal(url, { id, kind: "chat" }, answer, "generate a small message");
}
/** A model typed by name that did not answer (`did`: what it was asked to do): its refusal, said in the log (never with the key). */
function namedRefusal(url: string, model: Pick<NamedRouterRefusal, "id" | "kind">, answer: RouterAnswerRefusal, did: string): NamedRouterRefusal {
    const { id } = model, refusal = { ...model, ...answer, reason: answer.status === null ? `no answer (${answer.message})` : httpAnswerText(answer.status, answer.message) };
    console.error(`[ERROR] [Router] ${url}: the model ${id} did not ${did} (${refusal.reason}); it is not saved.`);
    return refusal;
}
/**
 * v0.8.22.45 (a router that gives no list): the Embedding models typed by name. Each embeds one short text at the router's URL
 * (api-key-check.ts routerEmbeddingAnswer); one that does is known with the number of dimensions of its vector, one that does
 * not is refused with why.
 */
async function namedRouterEmbeddings(url: string, key: string, named: readonly string[], record: ImageCallRecorder): Promise<{ models: RouterEmbeddingInfo[]; refused: NamedRouterRefusal[] }> {
    const models: RouterEmbeddingInfo[] = [], refused: NamedRouterRefusal[] = [];
    for (const id of named) {
        const answer = await routerEmbeddingAnswer({ apiModel: id, baseUrl: url }, key, record);
        if ("size" in answer) models.push({ id, name: id, size: answer.size }); else refused.push(namedRefusal(url, { id, kind: "embedding" }, answer, "embed a short text"));
    }
    return { models, refused };
}
/**
 * v0.8.22.48 (a router that gives no list): the image models typed by name. Each draws one picture at the router's URL (the
 * test picture of an image model, image-generation.ts testImageModel: POST {url}/images/generations); one whose answer holds
 * the picture becomes an image model, one that does not is refused with why. A picture is paid for; an image model typed by
 * name is no word on whether the URL is the router's (the list, or a model to talk with or an Embedding model that answers, is).
 */
async function namedRouterImages(url: string, key: string, named: readonly string[], record: ImageCallRecorder): Promise<{ models: RouterImageInfo[]; refused: NamedRouterRefusal[] }> {
    const models: RouterImageInfo[] = [], refused: NamedRouterRefusal[] = [];
    for (const id of named) {
        const refusal = await namedImageRefusal(url, key, id, record);
        if (refusal) refused.push(refusal); else models.push({ id, name: id });
    }
    return { models, refused };
}
/** Why an image model typed by name is not saved (said in the log, never with the key); null when it drew the test picture. */
async function namedImageRefusal(url: string, key: string, id: string, record: ImageCallRecorder): Promise<NamedRouterRefusal | null> {
    // asked as the entry that would be saved is; a router that takes no key is asked without one
    const entry = validateImageModels([{ id: "router-named", label: id, provider: ROUTER_IMAGE_PROVIDER, model: id, baseUrl: url }])[0]!;
    const test = await testImageModel(key ? entry : { ...entry, apiKeyEnv: undefined }, { apiKey: () => key || undefined, record }); // T189
    if (test.ok) return null;
    const reason = saidWithout(test.message, key);
    console.error(`[ERROR] [Router] ${url}: the model ${id} did not draw a picture (${reason}); it is not saved.`);
    return { id, kind: "image", status: null, message: reason, reason, said: { code: "pictureNotDrawn", params: { why: reason } } }; // v0.8.22.75: not the key's check (that is pictureNotMade)
}
/** v0.8.22.43: the names typed in the router's window: each a name models.json takes (one line, 160 characters at most), once. */
function routerNamesOf(value: unknown): string[] {
    if (value === undefined) return [];
    if (!Array.isArray(value) || !value.every(isTypedModelName)) throw new ModelDetailsError(400, "named must be a list of model names (one line each, 160 characters at most).");
    return [...new Set(value.map((name) => name.trim()))];
}
/** A name typed for a router's model: a text that is, trimmed, a router's name of a model (router-models.ts isRouterModelId). */
function isTypedModelName(name: unknown): name is string {
    return typeof name === "string" && isRouterModelId(name.trim());
}
/** The ids of the router's models checked in the window. */
function routerIdsOf(value: unknown): string[] {
    if (!Array.isArray(value) || !value.every((id) => typeof id === "string")) throw new ModelDetailsError(400, "models must be a list of the router's model ids.");
    return value as string[];
}

/** The key of the router that is saved ("" when none), and whether `url` is not at its address (`elsewhere`). */
type SavedRouterKey = { key: string; elsewhere: boolean };
/**
 * v0.8.22.47: the saved key of the router, for a request to `url`. It is another address's (`elsewhere`) when a key is saved
 * and `url` is not at the origin (scheme, host, port) of the router that is saved (`savedUrl`; with no entry of the router
 * saved, the key's address is not known: it is not this one). Read once for a request: which key is sent, and whether a
 * save moves the router away from its key, are both told by it.
 */
function savedRouterKeyAt(sourceDir: string, env: string, savedUrl: string, url: string): SavedRouterKey {
    const key = sourceRouterKey(sourceDir, env); // v0.8.22.61: the key of the router whose key is `env`
    return { key, elsewhere: Boolean(key) && !sameOrigin(savedUrl, url) };
}
/**
 * v0.8.22.55: whether `url` is at another address (origin) than the router's entries that are saved. Told by the entries
 * alone, whether or not a key is saved: until v0.8.22.54 a save was "moved" only with a key saved (savedRouterKeyAt
 * `elsewhere`), so a model in use of a former router that takes no key stayed at its address beside the new router's
 * entries, and the key saved next was the key of both.
 */
function routerAway(stored: StoredModels, at: RouterAt): boolean {
    const savedUrl = savedRouterUrl(stored, routerEnvOf(at)); // v0.8.22.61: of this router
    return savedUrl !== "" && !sameOrigin(savedUrl, at.url);
}
/**
 * v0.8.22.47: a save that moves the router to another address while a model unchecked is kept (it is in use) is refused: the
 * entry kept stays at the former address, the router's entries would be at two addresses, and the one key of the router
 * would go to both. At the address that is saved, a model in use is kept as before.
 */
function refuseRouterAtTwoAddresses(away: boolean, kept: readonly KeptModel[]): void {
    if (!away || !kept.length) return;
    throw new ModelDetailsError(409, `The router cannot be changed to another address while these models are in use: ${keptModelsText(kept)}. Nothing was saved.`, { code: "inUseAddress", params: { kept } });
}
/**
 * v0.8.22.47: after a save that moved the router's entries to another address (only when it wrote an entry there: else no
 * entry is there for the key to go to): the key that is saved is the former router's. It is taken away with the save, as an
 * API key emptied is (IC-Source's .env; every Character: one that runs through its interface, one that is stopped in its
 * .env), so that no Character sends it to the new address, whatever becomes of the key typed for the new router (it is saved
 * after this, by the window, when its router takes it). A Character the key could not be taken from is said in the log and in
 * `failed` (the answer's Characters not reached). v0.8.22.61: the key of one router (`slot`), and also when the router is
 * removed (`why`: what the log says).
 */
async function formerRouterKeyRemoved(sourceDir: string, slot: string, moved: boolean, written: number): Promise<{ removed: boolean; failed: Array<{ name: string; reason: string }> }> {
    if (!moved || written === 0) return { removed: false, failed: [] }; // nothing was written at the new address: no entry is there for the key to go to
    return routerKeyRemoved(sourceDir, slot, "the router's entries are at another address now");
}
async function routerKeyRemoved(sourceDir: string, slot: string, why: string): Promise<{ removed: boolean; failed: Array<{ name: string; reason: string }> }> {
    const request = { slot, key: "" };
    try { setSourceApiKey(sourceDir, request.slot, request.key); }
    catch (error) { throw new ModelDetailsError(500, `The models were changed, but the router's API key could not be removed from IC-Source's .env: ${error instanceof Error ? error.message : String(error)}`); }
    const statuses = await Promise.all(independentCharacterInterface.publicSummary().instances.map((item) => characterKeyStatus(item, request)));
    const failed = statuses.filter((status) => typeof status.error === "string").map((status) => ({ name: String(status.name), reason: `the router's former API key could not be removed: ${String(status.error)}` }));
    for (const item of failed) console.error(`[ERROR] [Router] ${item.name}: ${item.reason}`);
    console.log(`[Router] ${slot}: ${why}: its API key was removed.`);
    return { removed: true, failed };
}
/** The key a router is asked with, and whether the saved key was held back from this address (`withheld`). */
type RouterKey = { key: string; withheld: boolean };
/**
 * The key a router is asked with: the one typed in the window; else the one saved (`saved`, asked for only then), unless it
 * is another address's (savedRouterKeyAt); else none.
 * v0.8.22.46: until then the saved key went to whatever URL was typed (another router's, a URL typed wrong) with the first
 * request, before anything said that the address is the key's.
 */
function routerKeyFor(typedKey: string, saved: () => SavedRouterKey): RouterKey {
    if (typedKey) return { key: typedKey, withheld: false };
    const { key, elsewhere } = saved();
    return { key: elsewhere ? "" : key, withheld: elsewhere };
}
/** Whether two URLs are at one origin (a text that is no URL is at none). */
const sameOrigin = (one: string, other: string): boolean => URL.canParse(one) && URL.canParse(other) && new URL(one).origin === new URL(other).origin;
const SAVED_KEY_NOT_SENT = "The saved API key was not sent: it is the key of another address. Type the API key of this router.";
/** What a router was asked for; when it failed with the saved key held back, the failure says that the key was not sent. */
async function withKeyNote<T>(asked: RouterKey, ask: () => Promise<T>): Promise<T> {
    try { return await ask(); }
    catch (error) {
        if (!asked.withheld || !(error instanceof ModelDetailsError)) throw error;
        throw new ModelDetailsError(error.status, `${error.message} ${SAVED_KEY_NOT_SENT}`, error.said && { ...error.said, params: { ...error.said.params, keyWithheld: true } }); // v0.8.22.75: the page says it too
    }
}
/** The models typed by name that were refused; with the saved key held back, each reason says that the key was not sent. */
/** v0.8.22.63: the names typed of a save that were refused (every kind), noted as notedRefusals says. */
function routerRefusals(answers: RouterAnswers, asked: RouterKey): NamedRouterRefusal[] {
    return notedRefusals([...answers.byName.refused, ...answers.embedded.refused, ...answers.drawn.refused], asked);
}
function notedRefusals(refused: NamedRouterRefusal[], asked: RouterKey): NamedRouterRefusal[] {
    return asked.withheld ? refused.map((refusal) => ({ ...refusal, reason: `${refusal.reason}. ${SAVED_KEY_NOT_SENT}`, keyWithheld: true })) : refused;
}
/**
 * POST /api/admin/router/models: the router's list for the window, asked with the key typed (else the saved one, at its own
 * address). v0.8.22.61: the saved key of the router of `slot` ("" a new router: it has none).
 */
async function routerListForWindow(sourceDir: string, slot: string, url: string, typedKey: string): Promise<RouterLists> {
    const saved = (): SavedRouterKey => {
        if (!slot) return { key: "", elsewhere: false };
        const env = routerEnvOf({ slot });
        return savedRouterKeyAt(sourceDir, env, savedRouterUrl(storedModelsOf(sourceDir), env), url);
    };
    const asked = routerKeyFor(typedKey, saved);
    return withKeyNote(asked, () => routerList(url, asked.key));
}

/** v0.8.19.83: answers GET /api/admin/local-current. */
async function getAdminLocalCurrent(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    /**
     * v0.8.19.64 ([Key set] of "Local LLM" showed nothing of what was set up): the local servers as
     * IC-Source's models.json has them now (local-current.ts); the window shows them and puts the server PC's address in.
     */
    if (pathname === "/api/admin/local-current" && req.method === "GET") {
        // v0.8.19.161: and the languages the window's candidates are recommended for (the UI language, the chats' languages)
        try { json(res, 200, { ...localCurrent(independentCharacterSourceDir(INSTALL_ROOT), getDefaultModel(), serverDir(INSTALL_ROOT, SERVER_DIRS.local)), languages: candidateLanguages(getUiLocale(), Object.keys(CHATS).map(resolveConversationLanguage)) }); }
        catch (error) { json(res, 500, { error: error instanceof Error ? error.message : String(error) }); }
        return true;
    }
    return false;
}

/** v0.8.19.83: answers PUT /api/admin/local-llms. */
async function putAdminLocalLlms(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/local-llms" && req.method === "PUT") {
        if (!mutationAllowed(req, res)) return true;
        const body = await readJsonBody(req) as { model?: unknown; baseUrl?: unknown };
        const model = typeof body.model === "string" ? body.model.trim() : "", baseUrl = typeof body.baseUrl === "string" ? body.baseUrl.trim() : "";
        try {
            const sourceDir = independentCharacterSourceDir(INSTALL_ROOT);
            if (!sourceModelOptions(sourceDir).some((item) => item.id === model && item.provider === "local")) { json(res, 400, { error: "Not a local LLM of IC-Source's models.json." }); return true; }
            const answer = saveLocalLlmUrl(sourceDir, model, baseUrl);
            res.once("finish", () => publishEvent("api-keys-updated", { slot: "local" })); // an open page refreshes the menu and the default AI model
            json(res, 200, answer);
        } catch (error) {
            answerModelError(res, error);
        }
        return true;
    }
    return false;
}

/** v0.8.19.83: answers GET /api/admin/banned-characters. */
async function getAdminBannedCharacters(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    /**
     * v0.8.18.0 (a BAN does not delete the Character: it only can no longer take part in the chats; a BANned Character is not started either, and it stays a target of the update): BAN (character-lifecycle.ts banCharacter)
     * and the revival from the settings' "+ Revive" (unbanCharacter). Akane Chat never touches the Character's folder.
     */
    if (pathname === "/api/admin/banned-characters" && req.method === "GET") {
        try { json(res, 200, { characters: bannedCharacters(characterLifecycleDeps().paths) }); }
        catch (error) { json(res, 500, { error: error instanceof Error ? error.message : String(error) }); }
        return true;
    }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/banned-characters/{id}/revive. */
async function postReviveBannedCharacter(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const reviveMatch = /^\/api\/admin\/banned-characters\/([^/?]+)\/revive$/u.exec(pathname);
    if (reviveMatch && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        const instanceId = decodePathPart(reviveMatch[1]);
        if (!instanceId) { json(res, 404, { error: "Character not found" }); return true; }
        let revived;
        try { revived = unbanCharacter(instanceId, characterLifecycleDeps()); }
        catch (error) { if (error instanceof CharacterLifecycleError) { json(res, error.status, { error: error.message }); return true; } throw error; }
        console.log(`[Characters] ${instanceId} was revived (${revived.started ? "started" : `not started: ${revived.startError ?? ""}`}).`);
        await independentCharacterInterface.reloadRegistry(); reloadChats(true);
        publishEvent("chat-updated", { chatId: instanceId, source: "character-revived" });
        // The groups it left when it was BANned (it is not put back in them).
        json(res, 200, { ...revived, formerGroups: formerGroupsOf(instanceId) }); return true;
    }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/characters/{id}/ban. */
async function postBanCharacter(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const banMatch = /^\/api\/admin\/characters\/([^/?]+)\/ban$/u.exec(pathname);
    if (banMatch && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        const instanceId = decodePathPart(banMatch[1]);
        if (!instanceId) { json(res, 404, { error: "Character not found" }); return true; }
        const name = independentCharacterInterface.publicSummary().instances.find((item) => item.instanceId === instanceId)?.characterName || instanceId;
        try { await banCharacter(instanceId, name, { ...characterLifecycleDeps(), stop: async () => { await independentCharacterInterface.requestCharacterShutdown(instanceId); } }); }
        catch (error) { if (error instanceof CharacterLifecycleError) { json(res, error.status, { error: error.message }); return true; } throw error; }
        console.log(`[Characters] ${instanceId} was BANned.`);
        // It leaves its groups and its invitations are withdrawn; its individual chat and its own chats are kept (hidden).
        const groupsUpdated = leaveGroupsOnBan(instanceId); void forkConsents.forget(instanceId);
        await independentCharacterInterface.reloadRegistry(); reloadChats(false);
        for (const groupId of groupsUpdated) void independentCharacterInterface.broadcastChatSync(groupId);
        publishEvent("chat-updated", { chatId: instanceId, source: "character-banned" });
        json(res, 200, { ok: true, groupsUpdated }); return true;
    }
    return false;
}

/**
 * v0.8.19.158 (Always on in the Character editor): { alwaysOn }, kept with the Character's registration (character-lifecycle.ts);
 * Heaven's Door's editor reaches it through its /api/chat.
 */
/** v0.8.19.158: answers GET, PUT /api/admin/characters/{id}/always-on. */
async function requestsForCharacterAlwaysOn(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const match = /^\/api\/admin\/characters\/([^/?]+)\/always-on$/u.exec(pathname);
    if (match && (req.method === "GET" || req.method === "PUT")) { await answerAlwaysOn(req, res, decodePathPart(match[1]) ?? ""); return true; }
    return false;
}
/** v0.8.19.158: the answer of requestsForCharacterAlwaysOn (GET: the setting; PUT: { alwaysOn: true | false }). */
async function answerAlwaysOn(req: IncomingMessage, res: ServerResponse, instanceId: string): Promise<void> {
    const paths = characterLifecycleDeps().paths;
    if (req.method === "GET") { const on = alwaysOnOf(paths, instanceId); json(res, on === null ? 404 : 200, on === null ? { error: "Character not found" } : { alwaysOn: on }); return; }
    if (!mutationAllowed(req, res)) return;
    const body = await readJsonBody(req) as { alwaysOn?: unknown };
    if (typeof body.alwaysOn !== "boolean") { json(res, 400, { error: "alwaysOn must be true or false." }); return; }
    try { setAlwaysOn(paths, instanceId, body.alwaysOn); }
    catch (error) { if (error instanceof CharacterLifecycleError) { json(res, error.status, { error: error.message }); return; } throw error; }
    console.log(`[Characters] ${instanceId} is ${body.alwaysOn ? "" : "not "}always on.`);
    json(res, 200, { alwaysOn: body.alwaysOn });
}

/** v0.8.19.83: answers GET /api/admin/services. */
async function getAdminServices(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.10.3: LLM Activity and Heaven's Door are started from the menu when wanted (v0.8.18.0: Crazy Diamond is gone).
    if (pathname === "/api/admin/services" && req.method === "GET") { json(res, 200, { services: await serviceStatuses(serviceDeps(req)) }); return true; }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/services/{id}/start. */
async function postServiceStart(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const serviceMatch = /^\/api\/admin\/services\/([A-Za-z0-9]+)\/start$/u.exec(pathname); // ids may contain digits (d4c)
    if (serviceMatch && req.method === "POST") {
        // v0.8.13.51: the screen's own page (its server went down) may ask for its own start; the answer is readable there.
        const selfRestart = startAllowed(serviceMatch[1]!, req.headers.origin, serviceDeps().portOf); // v0.8.19.160: AI Model Activity's POWER
        if (selfRestart) { res.setHeader("access-control-allow-origin", String(req.headers.origin)); res.setHeader("vary", "origin"); }
        if (!selfRestart && !mutationAllowed(req, res)) return true;
        // T296: while everything is being stopped, a screen's page that found its server gone does not start it again (nor does anything
        // else); asked first, so that the page reads it also while Akane Chat itself is stopping in that stop
        if (stopAllRunning(INSTALL_ROOT)) { json(res, 503, { error: STOPPING_ALL_MESSAGE, code: "stopping_all" }); return true; }
        if (selfRestart && shutdownInProgress) { json(res, 503, { error: "Akane Chat is shutting down." }); return true; }
        try { json(res, 200, await startService(serviceMatch[1]!, serviceDeps(req))); }
        catch (error) { if (error instanceof ServiceStartError) { json(res, error.status, { error: error.message, ...(error.code ? { code: error.code } : {}) }); return true; } throw error; }
        return true;
    }
    return false;
}

/** v0.8.19.83: answers GET, PUT /api/admin/api-keys. */
async function requestsForAdminApiKeys(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // API keys: entered once in the menu, saved in IC-Source's .env (Characters created later get them), handed to
    // every running Character (which writes the key into its own .env) and written into the own .env of every
    // registered Character that is not running. Akane Chat does not log or return key values; `apiKeyStatus` only
    // says which slots have a key (a stopped Character's from its .env).
    if (pathname === "/api/admin/api-keys" && (req.method === "GET" || req.method === "PUT")) {
        const source = keySource();
        const request = req.method === "PUT" ? await acceptedApiKey(req, res, source) : null;
        if (request === "answered") return true;
        // v0.8.15.152: localModels — IC-Source has a local LLM with its server URL (then no API key is needed to start).
        const ofSource = source.error ? { apiKeyStatus: null, error: source.error } : { ...sourceKeysNow(source.dir), ...(request ? { saved: true } : {}) };
        const instances = independentCharacterInterface.publicSummary().instances;
        json(res, 200, { source: ofSource, characters: await Promise.all(instances.map((item) => characterKeyStatus(item, request))) }); return true;
    }
    return false;
}
/** v0.8.22.41 (out of requestsForAdminApiKeys, by role): IC-Source's folder, or why it is not known. */
function keySource(): { dir: string; error: string } {
    try { return { dir: independentCharacterSourceDir(INSTALL_ROOT), error: "" }; }
    catch (error) { return { dir: "", error: error instanceof Error ? error.message : String(error) }; }
}
type ApiKeyRequest = { slot: string; key: string };
/** T346: the router there is at the address of a service of service-routers.ts, or null. */
function routerOfService(sourceDir: string, service: ServiceRouter, stored?: StoredModels): RouterShown | null {
    return routerState(sourceDir, stored).routers.find((router) => router.url === service.url) ?? null;
}
/** Of IC-Source: which keys there are, the services' used as routers too (T346), and whether it has a local LLM (one reading of models.json for them). */
function sourceKeysNow(sourceDir: string): { apiKeyStatus: Record<string, boolean>; localModels: boolean } {
    const stored = storedModelsIfThere(sourceDir), keys = sourceEnvValues(sourceDir);
    return { apiKeyStatus: { ...sourceApiKeyStatus(sourceDir, keys), ...serviceRouterStatus(stored, keys) }, localModels: sourceHasLocalModel(sourceDir, stored) };
}
/** T346: whether the key of each service of service-routers.ts is saved (the key of the router at its address); none without a models.json (there is no router then). */
function serviceRouterStatus(stored: StoredModels | null, keys: ReadonlyMap<string, string>): Record<string, boolean> {
    const routers = stored ? routerSlots(stored).map((slot) => routerShown(keys, stored, slot)) : [];
    return Object.fromEntries(Object.entries(SERVICE_ROUTERS).map(([slot, service]) => [slot, routers.some((router) => router.url === service.url && router.keySet)]));
}
/**
 * T346: the key of a service used as a router, checked; taken, the service's model is saved beside the models the router has
 * already (the router at the service's address, else a new one). Answers the router's slot, in which the caller saves the key.
 * Refused: nothing was written.
 */
async function serviceRouterSlot(sourceDir: string, slot: string, service: ServiceRouter, key: string, calls: KeyCalls): Promise<{ slot: string } | ApiKeyRefusal> {
    const checked = await serviceRouterModel(slot, service, key, calls.check, whereStopped);
    if ("kind" in checked) return checked;
    const { model } = checked;
    const list = await routerListFor(service.url, key, false); // it tells the model's sizes; the model is saved without them when it is not in the list
    const stored = storedModelsOf(sourceDir), there = routerOfService(sourceDir, service, stored);
    const save: RouterSave = { ...NOTHING_CHECKED, models: idsOf(there?.models).filter((id) => id !== model), named: [model], embeddings: idsOf(there?.embeddings), images: idsOf(there?.images) };
    const at = routerOfSave(stored, there?.slot ?? "", service.url, save);
    const answers: RouterAnswers = { ...NOTHING_ANSWERED(), list, byName: { models: [{ id: model, name: model, images: false }], refused: [] } };
    await answeredSaveWritten(sourceDir, { at, save, answers, asked: { key, withheld: false }, saved: savedRouterKeyAt(sourceDir, routerEnvOf(at), service.url, service.url) });
    return { slot: at.slot };
}
const idsOf = (shown: ReadonlyArray<{ id: string }> | undefined): string[] => (shown ?? []).map((item) => item.id);
/** T346 (out of acceptedApiKey, by role): a key checked with its service; the slot it is saved in (a service used as a router: its router's), or why it is not taken. `calls` null: a key taken out, which is not checked. */
async function checkedSlot(sourceDir: string, slot: string, key: string, calls: KeyCalls | null): Promise<{ slot: string } | ApiKeyRefusal> {
    if (!calls) return { slot };
    const service = serviceRouterOf(slot);
    if (service) return serviceRouterSlot(sourceDir, slot, service, key, calls);
    return await apiKeyRefusal(sourceDir, slot, key, calls) ?? { slot };
}
/** T346 (out of acceptedApiKey, by role): a key that was taken, saved in IC-Source's .env; the first key chooses the default AI model. */
async function checkedKeySaved(sourceDir: string, { slot, key }: ApiKeyRequest, calls: KeyCalls): Promise<void> {
    const hadLlm = sourceHasLlm(sourceDir); // v0.8.18.0: the first LLM decides the default AI model
    // T347: asked before the key is saved, so that nothing starts on a default that is not decided yet
    const first = hadLlm ? null : await modelOfFirstKey(sourceDir, slot, key.trim(), calls);
    setSourceApiKey(sourceDir, slot, key);
    adoptFirstDefaultModel(sourceDir, hadLlm, { apiKeyEnv: apiKeySlotEnv(slot)!, ...(first ? { model: first } : {}) });
}
/** T346: the key of a service of service-routers.ts that came by another way than a PUT (a sign-in): checked, saved with the service's model and handed to every Character, as a PUT's is. null when it was saved; else why not (nothing was written). */
async function acceptServiceRouterKey(slot: string, key: string): Promise<ApiKeyRefusal | null> {
    const sourceDir = independentCharacterSourceDir(INSTALL_ROOT), calls = keyCalls(), taken = await checkedSlot(sourceDir, slot, key, calls);
    if ("kind" in taken) return taken;
    const request = { slot: taken.slot, key };
    await checkedKeySaved(sourceDir, request, calls);
    await Promise.all(independentCharacterInterface.publicSummary().instances.map((item) => characterKeyStatus(item, request)));
    publishEvent("api-keys-updated", { slot: request.slot });
    return null;
}
/**
 * v0.8.22.41 (out of requestsForAdminApiKeys, by role): the key a PUT brings, taken when it may be: asked from this page, of
 * a slot there is, one line, checked with its AI service (api-key-check.ts: a key the service refuses, whose service
 * gives no answer, or that could not be checked, is saved nowhere; the answer is 422 with why) and saved in IC-Source's .env. "answered" when the
 * request was answered here (it is not taken).
 */
async function acceptedApiKey(req: IncomingMessage, res: ServerResponse, source: { dir: string; error: string }): Promise<ApiKeyRequest | "answered"> {
    if (!mutationAllowed(req, res)) return "answered";
    const asked = apiKeyOfBody(res, await readJsonBody(req) as { slot?: unknown; key?: unknown });
    if (!asked) return "answered";
    const { slot } = asked, key = asked.key.trim();
    if (source.error) { json(res, 500, { error: source.error }); return "answered"; }
    // T189, T347: one reading of AI Model Activity's settings for the save (R16), before any request; taking a key out asks no service and reads none
    const calls = key ? keyCalls() : null;
    const taken = await checkedSlot(source.dir, slot, key, calls);
    if ("kind" in taken) { json(res, 422, { error: refusalText(taken), refused: taken }); return "answered"; }
    const request = { slot: taken.slot, key: asked.key };
    try { if (calls) await checkedKeySaved(source.dir, request, calls); else setSourceApiKey(source.dir, slot, asked.key); }
    catch (error) { json(res, 500, { error: `Could not save the API key in IC-Source's .env: ${error instanceof Error ? error.message : String(error)}` }); return "answered"; }
    // An open page refreshes the key status (and leaves the first-run setup), also when D4C saved the key.
    res.once("finish", () => publishEvent("api-keys-updated", { slot: request.slot }));
    return request;
}
/** T347: the AI model the first key is to make the default (default-model.ts firstKeyModel), its service asked with the key; null when there is a default already. */
async function modelOfFirstKey(sourceDir: string, slot: string, key: string, calls: KeyCalls): Promise<string | null> {
    if (getDefaultModel()) return null;
    return firstKeyModel(sourceDir, apiKeySlotEnv(slot)!, async (apiModel) => calls.noFreeUse.get(apiModel) ?? await hasNoFreeUse(slot, key, apiModel, calls.check));
}
/** T347: the recorders of one key's save, and what the services said of each model asked with the key (a model is not asked twice: R16). */
type KeyCalls = { check: CheckRecorder; picture: ImageCallRecorder; noFreeUse: Map<string, boolean> };
function keyCalls(): KeyCalls {
    const { check, picture } = akaneChatCallsOf(), noFreeUse = new Map<string, boolean>();
    return { check: { ...check, answered: (modelId, none) => { noFreeUse.set(modelId, none); } }, picture, noFreeUse };
}
/**
 * v0.8.22.42: the AI models of a slot's key in IC-Source's models.json (what a small message is generated with when the
 * requests that cost nothing cannot tell whether the key is taken); none when IC-Source has no models.json.
 */
function keyModels(stored: StoredModels | null, slot: string): KeyModel[] {
    if (stored === null) return [];
    return [...stored.models.filter((entry) => entry.apiKeyEnv === apiKeySlotEnv(slot))
        .map((entry) => ({ apiModel: String(entry.apiModel), ...(typeof entry.baseUrl === "string" ? { baseUrl: entry.baseUrl } : {}) })), ...routerEmbeddingKeyModels(stored, slot)];
}
/**
 * v0.8.22.50 (a router that has no model to talk with could not have its key checked, so the key of a router used for its
 * Embedding or image models only was never saved): after the router's models to talk with, its Embedding models (a short
 * text is embedded: the answer holds a vector).
 */
function routerEmbeddingKeyModels(stored: StoredModels, slot: string): KeyModel[] {
    if (!isRouterSlot(slot)) return [];
    return routerEntries(stored, routerEnvOf({ slot })).embeddings // v0.8.22.61: of that router
        .map((entry) => ({ apiModel: String(entry.model), baseUrl: String(entry.baseUrl), embedding: true as const }));
}
/** v0.8.22.50: the first of the router's image models of IC-Source's models.json (the picture a router's key is checked by), or null. v0.8.22.61: of the router of `slot`. */
function routerPictureModel(stored: StoredModels | null, slot: string): ImageModelEntry | null {
    if (!isRouterSlot(slot) || !stored?.checked.imageModels) return null;
    const env = routerEnvOf({ slot });
    return stored.checked.imageModels.find((entry) => ofRouter(entry, ROUTER_IMAGE_PROVIDER, env)) ?? null;
}
/**
 * v0.8.22.50 (out of acceptedApiKey): the key checked with its service (api-key-check.ts); null only when the service took
 * it. IC-Source's models.json is read when the check first asks for it (`stored`: apiKeyRefusal's one reading). The order of what is asked of a
 * router, by what it costs: a small message (a model to talk with), a short text embedded (an Embedding model), and, only
 * when the router has neither, one picture (an image model: image-generation.ts testImageModel, as the test picture of an
 * image model typed by name). A picture that was not made says nothing certain of the key: the key is not saved.
 */
async function checkedKey(stored: () => StoredModels | null, slot: string, key: string, calls: KeyCalls): Promise<ApiKeyRefusal | null> {
    return checkApiKey(slot, key, () => keyModels(stored(), slot), () => routerPicture(stored(), slot, key, calls.picture), calls.check, whereStopped);
}
/** T329: where a request that got no answer stopped, looked for at that time by the one place that does (servers/local/setup/reach.js). */
const whereStopped = whereStoppedOf(INSTALL_ROOT);
/**
 * v0.8.22.55: why the key of a PUT is not saved; null when it is taken. The router's key that the router's save just before
 * proved (api-key-check.ts takeRouterKeyProven: a model typed by name answered with it at the saved router's URL) is not
 * asked of the router a second time; every other key is checked with its service (checkedKey). IC-Source's models.json is
 * read when first asked for, and once (R16).
 */
async function apiKeyRefusal(sourceDir: string, slot: string, key: string, calls: KeyCalls): Promise<ApiKeyRefusal | null> {
    let read: { stored: StoredModels | null } | null = null;
    const stored = (): StoredModels | null => (read ??= { stored: storedModelsIfThere(sourceDir) }).stored;
    if (routerKeyProvenBySave(stored, slot, key)) return null;
    return checkedKey(stored, slot, key, calls);
}
/** Whether `key` is the router's key the save just before proved, at the URL of the router that is saved now. */
function routerKeyProvenBySave(stored: () => StoredModels | null, slot: string, key: string): boolean {
    if (!isRouterSlot(slot)) return false; // models.json is read for a router's key only
    const now = stored();
    return now !== null && takeRouterKeyProven(savedRouterUrl(now, routerEnvOf({ slot })), key); // v0.8.22.61: that router's URL // it says so in the log (api-key-check.ts, as of every key's check)
}
/** v0.8.22.50: one picture asked of the router's first image model with the key; null when the router has no image model. */
async function routerPicture(stored: StoredModels | null, slot: string, key: string, record: ImageCallRecorder): Promise<PictureCheck | null> {
    const entry = routerPictureModel(stored, slot);
    if (!entry) return null;
    const test = await testImageModel(entry, { apiKey: () => key, record }); // T189
    return { model: entry.model, why: test.ok ? null : saidWithout(test.message, key) };
}
/** The slot and the key of a PUT's body; null (answered 400) when the slot is none there is, or the key is not one line. */
function apiKeyOfBody(res: ServerResponse, body: { slot?: unknown; key?: unknown }): ApiKeyRequest | null {
    const slot = typeof body.slot === "string" ? body.slot.trim() : "";
    // the slots of source-api-keys.ts (v0.8.19.219: router; v0.8.15.163: brave_search; v0.8.19.53: one key per maker again);
    // v0.8.22.61: and every router's (router_2 …)
    const service = serviceRouterOf(slot) !== null; // T346: or a service used as a router, by its name; its key is taken away as a router's is
    if (apiKeySlotEnv(slot) === null && !service) { json(res, 400, { error: "Unsupported API key slot." }); return null; }
    if (service && !String(body.key ?? "").trim()) { json(res, 400, { error: "API key must not be empty." }); return null; }
    if (typeof body.key !== "string" || /[\r\n]/u.test(body.key) || body.key.length > 4096) { json(res, 400, { error: "API key must be a single line of at most 4096 characters." }); return null; }
    return { slot, key: body.key };
}
/** v0.8.22.41 (out of requestsForAdminApiKeys, by role): which keys a Character has; with a key that was taken, the key is handed to it first (a running one) or written into its .env (a stopped one). */
async function characterKeyStatus(item: { instanceId: string; characterName?: string | null; connected?: unknown }, request: ApiKeyRequest | null): Promise<Record<string, unknown>> {
    const base = { instanceId: item.instanceId, name: item.characterName || item.instanceId, running: Boolean(item.connected) };
    if (!item.connected) return { ...base, ...stoppedCharacterKeys(characterEnvPath(INSTALL_ROOT, item.instanceId), request) };
    try {
        const result = await independentCharacterInterface.manageCharacter(item.instanceId, request
            ? { method: "PUT", subpath: "api-key", body: Buffer.from(JSON.stringify(request)), contentType: "application/json" }
            : { method: "GET", subpath: "api-keys" });
        const payload = JSON.parse(result.body.toString("utf8") || "{}") as { apiKeyStatus?: Record<string, boolean>; error?: { message?: string } };
        if (result.status >= 400) return { ...base, apiKeyStatus: null, applied: false, error: String(payload.error?.message ?? `HTTP ${result.status}`) };
        return { ...base, apiKeyStatus: payload.apiKeyStatus ?? null, applied: Boolean(request) };
    } catch (error) {
        return { ...base, apiKeyStatus: null, applied: false, error: error instanceof Error ? error.message : String(error) };
    }
}
/** The keys of a Character that is not running, from its own .env (with a key that was taken: written there first). */
function stoppedCharacterKeys(envPath: string, request: ApiKeyRequest | null): Record<string, unknown> {
    if (!characterEnvApiKeyStatus(envPath)) return { apiKeyStatus: null, applied: false, noEnv: true };
    if (!request) return { apiKeyStatus: characterEnvApiKeyStatus(envPath), applied: false };
    try { setCharacterEnvApiKey(envPath, request.slot, request.key); }
    catch (error) { return { apiKeyStatus: characterEnvApiKeyStatus(envPath), applied: false, error: error instanceof Error ? error.message : String(error) }; }
    return { apiKeyStatus: characterEnvApiKeyStatus(envPath), applied: true };
}

/**
 * The answer of a request that failed: a ModelDetailsError's status, else 500, with the English sentence (`error`) and, when it
 * has one, the name and values of what it says (v0.8.22.75 `said`: the page words it in its reader's language). The one way of
 * the admin requests (it was written out at each).
 */
function answerModelError(res: ServerResponse, error: unknown): void {
    const said = error instanceof ModelDetailsError && error.said ? { said: error.said } : {};
    json(res, error instanceof ModelDetailsError ? error.status : 500, { error: error instanceof Error ? error.message : String(error), ...said });
}
/** v0.8.19.219: answers GET, PUT /api/admin/router and POST /api/admin/router/models (v0.8.22.61: and DELETE /api/admin/router). */
async function requestsForAdminRouter(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/router" || pathname === "/api/admin/router/models") {
        try { await answerRouterRequest(req, res, pathname, independentCharacterSourceDir(INSTALL_ROOT)); }
        catch (error) { answerModelError(res, error); }
        return true;
    }
    return false;
}
/**
 * v0.8.22.43 (out of requestsForAdminRouter, by role): the answer to one of the router's requests. GET /api/admin/router: what
 * is set (v0.8.22.61: every router); POST /api/admin/router/models ({ slot, url, key? }): the router's list (the key typed, else the
 * one saved of that router); PUT /api/admin/router ({ slot, url, models, named?, key? }: the ids at the router checked, the models
 * typed by name (v0.8.22.43), and the key typed, for the list and the small messages only; v0.8.19.222): saveRouterModels; DELETE
 * /api/admin/router ({ slot }, v0.8.22.61): removeRouter. `slot` "" is a new router. The key itself is saved as every API key is
 * (PUT /api/admin/api-keys, the router's slot), after it.
 */
async function answerRouterRequest(req: IncomingMessage, res: ServerResponse, pathname: string, sourceDir: string): Promise<void> {
    if (req.method === "GET" && pathname === "/api/admin/router") { json(res, 200, routerState(sourceDir)); return; }
    if (!ROUTER_METHODS[pathname]!.includes(req.method ?? "")) { json(res, 405, { error: "Method not allowed." }); return; }
    if (!mutationAllowed(req, res)) return;
    const answer = await routerAnswer(req.method!, sourceDir, await readJsonBody(req) as RouterBody);
    json(res, 200, answer);
    if (req.method !== "POST") res.once("finish", () => publishEvent("api-keys-updated", { slot: answer.slot })); // an open page refreshes the pull-downs
}
/** v0.8.22.61: what each of the router's paths takes besides GET (the list is asked with POST, a router saved with PUT and removed with DELETE). */
const ROUTER_METHODS: Readonly<Record<string, readonly string[]>> = { "/api/admin/router": ["PUT", "DELETE"], "/api/admin/router/models": ["POST"] };
type RouterBody = { slot?: unknown; url?: unknown; key?: unknown; models?: unknown; named?: unknown; embeddings?: unknown; namedEmbeddings?: unknown; images?: unknown; namedImages?: unknown };
/** v0.8.22.61 (out of answerRouterRequest, by role): what a POST, PUT or DELETE of the router answers. */
async function routerAnswer(method: string, sourceDir: string, body: RouterBody): Promise<Record<string, unknown>> {
    const slot = routerSlotOfBody(body.slot);
    if (method === "DELETE") return removeRouter(sourceDir, slot);
    const url = routerUrlOf(body.url);
    if (method === "POST") return routerListForWindow(sourceDir, slot, url, typeof body.key === "string" ? body.key.trim() : "");
    const save = { models: routerIdsOf(body.models), named: routerNamesOf(body.named), embeddings: routerNamesOf(body.embeddings), namedEmbeddings: routerNamesOf(body.namedEmbeddings),
        images: routerNamesOf(body.images), namedImages: routerNamesOf(body.namedImages) }; // v0.8.22.45: the Embedding models; v0.8.22.48: the image models
    return saveRouterModels(sourceDir, slot, url, save, routerKeyOf(body.key));
}
/**
 * [Start with OpenRouter] of the first screen (openrouter-sign-in.ts). POST /api/admin/first-start/openrouter ({ sameDevice }):
 * a sign-in begun, its page of permission; on the same device the browser comes back to GET /openrouter/callback, which
 * sends it on to the first screen with the sign-in's id. POST /api/admin/first-start/openrouter/key ({ id, code? }): its key checked and
 * saved as every API key is; not saved: 422 with why, as PUT /api/admin/api-keys.
 */
const openRouter = openRouterSignIn();
/** T346: answers the requests of the sign-in to OpenRouter: POST /api/admin/first-start/openrouter[/key], GET /openrouter/callback. */
async function requestsForOpenRouterSignIn(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === SIGN_IN_CALLBACK && req.method === "GET") { backFromOpenRouter(req, res); return true; }
    if (pathname === OPENROUTER_START || pathname === OPENROUTER_KEY) { await openRouterSignInStep(req, res, pathname); return true; }
    return false;
}
/** The sign-in begun, or its key fetched and saved. */
async function openRouterSignInStep(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
    if (req.method !== "POST") { json(res, 405, { error: "Method not allowed." }); return; }
    if (!mutationAllowed(req, res)) return;
    const body = await readJsonBody(req) as { sameDevice?: unknown; id?: unknown; code?: unknown };
    if (pathname === OPENROUTER_START) { json(res, 200, openRouter.begin(body.sameDevice === true ? `http://localhost:${PORT}${SIGN_IN_CALLBACK}` : null)); return; }
    const refused = await openRouterKeyRefusal(String(body.id ?? ""), String(body.code ?? "").trim());
    if (refused) json(res, 422, { error: `No key from OpenRouter was saved (${refused.kind}).`, refused });
    else json(res, 200, { saved: true });
}
const OPENROUTER_START = "/api/admin/first-start/openrouter";
const OPENROUTER_KEY = "/api/admin/first-start/openrouter/key";
/** The browser back from OpenRouter: on to the first screen (Heaven's Door's, at this device) with the sign-in's id, or saying that it was not allowed. */
function backFromOpenRouter(req: IncomingMessage, res: ServerResponse): void {
    const id = openRouter.cameBack(new URL(req.url!, CHAT_URL).searchParams);
    const page = new URL(`http://localhost:${siblingPort(SERVER_DIRS.heavensDoor, "heavensDoor")}/settings/?level=detailed&setup=1`);
    page.searchParams.set("signIn", id ?? "notAllowed");
    res.writeHead(303, { location: page.href, "cache-control": "no-store", "referrer-policy": "no-referrer" }); res.end();
}
/** Why a sign-in's key was not saved; null when it is. */
async function openRouterKeyRefusal(id: string, code: string): Promise<(Omit<ApiKeyRefusal, "kind"> & { kind: ApiKeyRefusal["kind"] | "notAllowed" }) | null> {
    let key: string;
    try { key = await openRouter.key(id, code); }
    catch (error) {
        if (!(error instanceof SignInError)) throw error;
        console.error(`[ERROR] [OpenRouter] ${error.message} No key is saved.`);
        const at = { slot: "openrouter", status: null, message: error.kind === "unreachable" ? noAnswerReason(error.cause) : error.message };
        return error.kind === "unreachable" ? { ...at, kind: error.kind, stoppedAt: (await whereStopped(error.askedUrl)).stoppedAt } : { ...at, kind: error.kind };
    }
    return acceptServiceRouterKey("openrouter", key);
}
/** v0.8.22.61: the router a request is of: a router's slot (router-slots.ts), or "" for a new one. */
function routerSlotOfBody(value: unknown): string {
    if (value === "") return "";
    if (typeof value !== "string" || !isRouterSlot(value)) throw new ModelDetailsError(400, "slot must be a router's slot (router, router_2 …), or \"\" for a new router.");
    return value;
}

/** v0.8.19.83: answers GET, PUT /api/admin/default-model. */
async function requestsForAdminDefaultModel(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/default-model" && (req.method === "GET" || req.method === "PUT")) {
        const source = defaultModelSource(), { models, sourceError } = source;
        let characters: Awaited<ReturnType<typeof saveDefaultModel>> | undefined;
        if (req.method === "PUT") { characters = await saveDefaultModel(req, res, source); if (characters === null) return true; }
        // v0.8.18.5: with each model's fallback order and its Aux model's (as a Character reports them), for "+ Add"'s AI model.
        // v0.8.20.13 (R10): a models.json that cannot be read is an error here too (it was "the list without the orders").
        let routes: ReturnType<typeof sourceModelRoutes> = { models, routeModels: [] };
        if (!sourceError) routes = sourceModelRoutes(source.sourceDir, models);
        json(res, 200, { model: getDefaultModel(), models: routes.models, routeModels: routes.routeModels, ...(sourceError ? { error: sourceError } : {}), ...(characters ? { characters } : {}) }); return true;
    }
    return false;
}

type DefaultModelSource = { sourceDir: string; sourceError: string; models: Array<{ id: string; label: string; provider: string; apiKeyEnv: string }> };
/**
 * v0.8.20.13 (requestsForAdminDefaultModel, 18, in units of meaning): IC-Source's AI models that can be chosen now; why they
 * cannot be read is kept for the answer (`sourceError`).
 */
function defaultModelSource(): DefaultModelSource & { stored?: StoredModels } {
    // v0.8.18.5 (only the AI models set up in [API keys / local LLM settings] in the AI model lists): a local LLM once
    // its server URL is set (a default AI model chosen before that is not offered is shown as unavailable, as before).
    try {
        const sourceDir = independentCharacterSourceDir(INSTALL_ROOT), stored = storedModelsOf(sourceDir);
        return { stored, sourceDir, sourceError: "", models: sourceModelOptions(sourceDir, stored).filter((model) => model.provider !== "local" || (model as { registered?: boolean }).registered === true) };
    } catch (error) { return { sourceDir: "", sourceError: error instanceof Error ? error.message : String(error), models: [] }; }
}
/** v0.8.20.13: PUT saves the default AI model and hands it to the Characters (what each made of it); null when the request was answered here (refused). */
async function saveDefaultModel(req: IncomingMessage, res: ServerResponse, source: DefaultModelSource): Promise<DefaultModelHanded[] | null> {
    if (!mutationAllowed(req, res)) return null;
    const body = await readJsonBody(req) as { model?: unknown };
    const model = typeof body.model === "string" ? body.model.trim() : "";
    if (model && !source.models.some((item) => item.id === model)) { json(res, 400, { error: "This AI model cannot be used now (no API key for its provider, or IC-Source does not list it)." }); return null; }
    if (source.sourceError) { json(res, 500, { error: source.sourceError }); return null; }
    try { return await applyDefaultModel(source.sourceDir, model); }
    catch (error) { json(res, 500, { error: `Could not save the default AI model in IC-Source's settings: ${error instanceof Error ? error.message : String(error)}` }); return null; }
}

/** v0.8.19.83: answers POST /api/admin/card-budget. */
async function postAdminCardBudget(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.15.75: [Detailed settings] of the default AI model — the settings of its entry in IC-Source's
    // config/models.json, only what the model allows, written only when the whole file passes the startup check.
    // v0.8.15.78: ?model= may name the default AI model's Aux model ([Detailed settings] of the Aux model);
    // no other model (what "Set for all Characters" hands out is these two).
    // v0.8.15.156 (a card that does not fit the AI model is warned of in the editors and in D4C's migration): a
    // card's size against an AI model of IC-Source's models.json (the default AI model when none is named; what a new
    // Character gets). Nothing is written. A registered Character's own answer is its management card-budget.
    if (pathname === "/api/admin/card-budget" && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        try {
            const body = await readJsonBody(req) as { model?: unknown; personality?: unknown; description?: unknown };
            const model = typeof body.model === "string" && body.model.trim() ? body.model.trim() : getDefaultModel();
            if (!model) { json(res, 400, { error: "Choose the default AI model first." }); return true; }
            const details = readModelDetails(path.join(independentCharacterSourceDir(INSTALL_ROOT), "config", "models.json"), model);
            json(res, 200, cardBudget({ personality: typeof body.personality === "string" ? body.personality : "", description: typeof body.description === "string" ? body.description : "" },
                { id: details.model, label: details.label, contextWindowTokens: details.fields.contextWindowTokens as number | undefined, maxTokens: details.fields.maxTokens as number | undefined }));
        } catch (error) {
            answerModelError(res, error);
        }
        return true;
    }
    return false;
}

/**
 * v0.9.62 T54 (R24, requestsForAdminDefaultModelDetails was 18): GET reads, PUT saves the settings of the default AI model or
 * of its Aux model (?model=; model-details.ts editableDefaultModel), as before; a failure as defaultModelDetailsFailure says.
 */
async function answerDefaultModelDetails(req: IncomingMessage, res: ServerResponse, defaultModel: string): Promise<void> {
    const requested = new URL(req.url ?? "/", CHAT_URL).searchParams.get("model")?.trim() || defaultModel;
    let model = defaultModel;
    try {
        const modelsPath = path.join(independentCharacterSourceDir(INSTALL_ROOT), "config", "models.json");
        const editable = editableDefaultModel(defaultModel, requested, () => readModelDetails(modelsPath, defaultModel).fields.auxModel);
        if (editable === null) { json(res, 400, { error: `Only the default AI model ${defaultModel} and its Aux model can be edited here.` }); return; }
        model = editable;
        if (req.method === "GET") { json(res, 200, readModelDetails(modelsPath, model)); return; }
        const body = await readJsonBody(req) as { fields?: unknown };
        const saved = saveModelDetails(modelsPath, model, body.fields as Record<string, unknown>);
        console.log(`[DefaultModel] the settings of ${model} were saved in IC-Source's config/models.json.`);
        json(res, 200, saved);
    } catch (error) {
        const failure = defaultModelDetailsFailure(error, model, req.method);
        if (failure.log) console.error(failure.log);
        json(res, failure.status, failure.body);
    }
}
/** v0.8.19.83: answers GET, PUT /api/admin/default-model/details (v0.9.62 T54: the checks here, the answer in answerDefaultModelDetails). */
async function requestsForAdminDefaultModelDetails(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/default-model/details" && (req.method === "GET" || req.method === "PUT")) {
        const defaultModel = getDefaultModel();
        if (!defaultModel) { json(res, 400, { error: "Choose the default AI model first." }); return true; }
        if (req.method === "PUT" && !mutationAllowed(req, res)) return true;
        await answerDefaultModelDetails(req, res, defaultModel);
        return true;
    }
    return false;
}

/** v0.8.20.13 (requestsForAdminDefaultModelCustom, 19, in units of meaning): DELETE ?model= deletes a custom AI model that is not in use. */
function answerCustomModelDelete(req: IncomingMessage, res: ServerResponse, sourceDir: string, characters: readonly CustomModelCharacter[]): void {
    const model = new URL(req.url ?? "/", CHAT_URL).searchParams.get("model")?.trim() ?? "";
    if (!model) { json(res, 400, { error: "model is required." }); return; }
    json(res, 200, deleteCustomModel({ sourceDir, characters, id: model }));
}
/** v0.8.20.13: POST makes a custom AI model from the default AI model or its Aux model (IC-Source's models.json through the one entry, R10). */
async function answerCustomModelCreate(req: IncomingMessage, res: ServerResponse, sourceDir: string, characters: readonly CustomModelCharacter[]): Promise<void> {
    const defaultModel = getDefaultModel();
    const body = await readJsonBody(req) as { base?: unknown; label?: unknown; fields?: unknown; embedding?: unknown };
    const modelsPath = path.join(sourceDir, "config", "models.json");
    const base = typeof body.base === "string" ? body.base.trim() : "";
    if (!defaultModel || (base !== defaultModel && base !== readModelDetails(modelsPath, defaultModel).fields.auxModel)) { json(res, 400, { error: "A custom AI model is made here from the default AI model or its Aux model." }); return; }
    json(res, 200, createCustomModel({ sourceDir, characters, baseRaw: requiredStoredObject(modelsPath), baseId: base, label: body.label, fields: body.fields, embedding: body.embedding }));
}
/** v0.8.19.83: answers POST, DELETE /api/admin/default-model/custom. */
async function requestsForAdminDefaultModelCustom(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.18.11 (saved under a new name, a custom model beside the default; given to every Character; a custom one has a [Remove]): the
    // settings' [Detailed settings] saved under another name makes a custom AI model from the default AI model or its Aux model —
    // into IC-Source's models.json and, by request, to every registered Character (custom-model-files.ts); DELETE ?model=
    // deletes a custom one that is not in use.
    if (pathname === "/api/admin/default-model/custom" && (req.method === "POST" || req.method === "DELETE")) {
        if (!mutationAllowed(req, res)) return true;
        const characters = customModelCharacters(); // v0.8.19.161: the same list as the candidates' (the AI model a running one reports; Akane Chat reads no card)
        try {
            const sourceDir = independentCharacterSourceDir(INSTALL_ROOT);
            if (req.method === "DELETE") answerCustomModelDelete(req, res, sourceDir, characters);
            else await answerCustomModelCreate(req, res, sourceDir, characters);
            return true;
        } catch (error) {
            const status = error instanceof ModelDetailsError ? error.status : 500;
            const detail = error instanceof Error ? error.message : String(error);
            if (status >= 500) console.error(`[ERROR] [DefaultModel] the custom AI model could not be ${req.method === "DELETE" ? "deleted" : "made"}: ${detail}`);
            json(res, status, { error: detail }); return true;
        }
    }
    return false;
}

/** v0.8.19.83: answers GET, PUT /api/admin/default-model/embedding. */
async function requestsForAdminDefaultModelEmbedding(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.15.135 (the same layout in the settings screen and in each Character's screen, with the Embedding model in both): the Embedding model in the settings' [Detailed settings] — IC-Source's config/models.json (model-details.ts, with the
    // Characters' own embedding-choice.ts). [Check connection] (check) is made through a running Character (IC-Source runs
    // nothing; nothing is written), the first one connected; with none running the answer says so.
    if (pathname === "/api/admin/default-model/embedding" && (req.method === "GET" || req.method === "PUT")) {
        if (req.method === "PUT" && !mutationAllowed(req, res)) return true;
        try {
            const sourceDir = independentCharacterSourceDir(INSTALL_ROOT);
            if (req.method === "GET") {
                // v0.8.15.139: of an AI model (?model=); the Embedding models are its attribute.
                const modelId = new URL(req.url ?? "/", "http://127.0.0.1").searchParams.get("model")?.trim() ?? "";
                if (!modelId) { json(res, 400, { error: "model is required." }); return true; }
                json(res, 200, readSourceEmbedding(sourceDir, modelId)); return true;
            }
            const saved = saveSourceEmbedding(sourceDir, await readJsonBody(req) as Record<string, unknown>);
            console.log("[DefaultModel] the Embedding model was saved in IC-Source's config/models.json.");
            json(res, 200, saved); return true;
        } catch (error) {
            const status = error instanceof ModelDetailsError ? error.status : 500;
            const detail = error instanceof Error ? error.message : String(error);
            if (status >= 500) console.error(`[ERROR] [DefaultModel] the Embedding model could not be ${req.method === "GET" ? "read" : "saved"}: ${detail}`);
            json(res, status, { error: detail }); return true;
        }
    }
    return false;
}

/** v0.8.19.83: answers GET, PUT /api/admin/default-model/image-models. */
async function requestsForAdminDefaultModelImageModels(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.15.174 (a local image server set up and checked in the AI model's details, as the other local LLMs
    // are): the local image servers in the settings' [Detailed settings] — IC-Source's config/models.json, written at once. The check
    // asks the server itself from here (image-server-choice.ts checkImageServer; nothing is written).
    if (pathname === "/api/admin/default-model/image-models" && (req.method === "GET" || req.method === "PUT")) {
        if (req.method === "PUT" && !mutationAllowed(req, res)) return true;
        try {
            const sourceDir = independentCharacterSourceDir(INSTALL_ROOT);
            if (req.method === "GET") { json(res, 200, readSourceImageModels(sourceDir)); return true; }
            const saved = saveSourceImageModels(sourceDir, await readJsonBody(req) as Record<string, unknown>);
            console.log("[DefaultModel] the local image servers were saved in IC-Source's config/models.json.");
            json(res, 200, saved); return true;
        } catch (error) {
            const status = error instanceof ModelDetailsError ? error.status : 500;
            const detail = error instanceof Error ? error.message : String(error);
            if (status >= 500) console.error(`[ERROR] [DefaultModel] the local image servers could not be ${req.method === "GET" ? "read" : "saved"}: ${detail}`);
            json(res, status, { error: detail }); return true;
        }
    }
    return false;
}

/** v0.8.19.83: answers GET /api/admin/default-model/image-model. */
async function getAdminDefaultModelImageModel(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.15.176: the image models of the settings' [Detailed settings] and [Draw a test picture] with IC-Source's keys (model-details.ts;
    // T189: each picture is Akane Chat's call in AI Model Activity). v0.8.18.11: the choice is the AI model's field imageModel (saved with /details); no PUT here.
    if (pathname === "/api/admin/default-model/image-model" && req.method === "GET") {
        try { json(res, 200, readSourceImageModel(independentCharacterSourceDir(INSTALL_ROOT))); return true; }
        catch (error) {
            const status = error instanceof ModelDetailsError ? error.status : 500;
            const detail = error instanceof Error ? error.message : String(error);
            if (status >= 500) console.error(`[ERROR] [DefaultModel] the image models could not be read: ${detail}`);
            json(res, status, { error: detail }); return true;
        }
    }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/default-model/image-model/test. */
async function postAdminDefaultModelImageModelTest(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/default-model/image-model/test" && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        try {
            const test = await testSourceImageModel(independentCharacterSourceDir(INSTALL_ROOT), await readJsonBody(req) as Record<string, unknown>, fetch, akaneChatCalls()); // T189
            console.log(`[DefaultModel] a test picture by ${test.model} (${test.provider}): ${test.ok ? `${test.width}x${test.height} in ${test.seconds} s` : `failed: ${test.message}`}`);
            json(res, 200, { test }); return true;
        } catch (error) {
            answerModelError(res, error); return true;
        }
    }
    return false;
}

/** v0.8.19.83: answers GET /api/admin/image-partners. */
async function getAdminImagePartners(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.19.9 (of four image models installed, only the first two could be chosen in Talking with the image model; the ones added afterwards could not): the window's list. IC-Source's image models had the local image server's models
    // only as they were when the server was registered; a model installed into that server afterwards was not there. Each local
    // image server of the list is asked what it holds now, and what it holds is added (mergeServedImageModels, as registering
    // does); a server that does not answer is left as it is.
    // v0.8.19.19: the image partners (image-partners.ts), made and removed from Heaven's Door's Settings page.
    if (pathname === "/api/admin/image-partners" && req.method === "GET") {
        let options: Array<{ id: string; label: string; provider: string; size: string }> = [];
        // v0.8.19.23: with the models the local image servers hold now (as the window's list did, v0.8.19.9)
        try { const added = await refreshServedImageModels(independentCharacterSourceDir(INSTALL_ROOT)); if (added.length) console.log(`[ImagePartner] the local image servers' models added to IC-Source's config/models.json: ${added.join(", ")}`); handImageModelsToCharacters(independentCharacterSourceDir(INSTALL_ROOT)); /* v0.8.19.177: and to a Character that lacks one */ } catch (error) { console.error(`[ImagePartner] the local image servers' models could not be added to IC-Source's config/models.json: ${String(error)}`); /* v0.8.19.176: said in the log; a server that does not answer is left as it is (no error) */ }
        options = sourceImageOptions() as typeof options;
        json(res, 200, { partners: imagePartners().map(imagePartnerSummary), imageModels: options }); return true;
    }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/image-partners. */
async function postAdminImagePartners(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/image-partners" && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        try {
            const partner = createImagePartner(await readJsonBody(req) as Record<string, unknown>, getActiveUserProfile().id, imageModelUsable);
            // v0.8.19.21 (0.8.19.20: the first message failed, "The chat index ... does not exist"): the chat's record and its index
            // are made with the partner, as a Character's are when it is registered (character-lifecycle.ts)
            const record = path.resolve("data/chats", `${partner.id}.jsonl`);
            makeDir(path.dirname(record), { recursive: true });
            if (!fileExists(record)) { writeFileText(record, ""); createChatIndex(partner.id as ChatId); }
            reloadChats(true); publishEvent("chat-updated", { chatId: partner.id, source: "image-partner" });
            console.log(`[ImagePartner] made: ${partner.name} (${partner.id}, ${partner.imageModel})`);
            json(res, 201, { partner: imagePartnerSummary(partner) }); return true;
        } catch (error) { if (error instanceof ImagePartnerError) { json(res, error.status, { error: error.message }); return true; } throw error; }
    }
    return false;
}

/** v0.8.19.83: answers PUT, DELETE /api/admin/image-partners/{id}. */
async function requestsForImagePartner(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.19.22: any last part (the API table's {id}); a wrong one is 404 from deleteImagePartner
    const imagePartnerMatch = /^\/api\/admin\/image-partners\/([^/?]+)$/u.exec(pathname);
    // v0.8.19.26 ([Edit] next to the pull-down): the name, the image model and the size changed (the popup of Settings)
    if (imagePartnerMatch && req.method === "PUT") {
        if (!mutationAllowed(req, res)) return true;
        try {
            const partner = updateImagePartner(decodePathPart(imagePartnerMatch[1]!) ?? "", await readJsonBody(req) as Record<string, unknown>, imageModelUsable);
            reloadChats(true); publishEvent("chat-updated", { chatId: partner.id, source: "image-partner" });
            console.log(`[ImagePartner] edited: ${partner.name} (${partner.id}, ${partner.imageModel}${partner.size ? `, ${partner.size}` : ""})`);
            json(res, 200, { partner: imagePartnerSummary(partner) }); return true;
        } catch (error) { if (error instanceof ImagePartnerError) { json(res, error.status, { error: error.message }); return true; } throw error; }
    }
    if (imagePartnerMatch && req.method === "DELETE") {
        if (!mutationAllowed(req, res)) return true;
        try {
            const partner = deleteImagePartner(decodePathPart(imagePartnerMatch[1]!) ?? "");
            setChatReferences(partner.id, []); // v0.8.19.23: its reference images go with it (the pictures stay in the chat's record)
            forgetUserIcon("imagePartner", partner.id); // v0.8.19.121: and its own picture
            reloadChats(true); publishEvent("chat-updated", { chatId: partner.id, source: "image-partner" });
            console.log(`[ImagePartner] deleted: ${partner.name} (${partner.id})`);
            json(res, 200, { ok: true }); return true;
        } catch (error) { if (error instanceof ImagePartnerError) { json(res, error.status, { error: error.message }); return true; } throw error; }
    }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/default-model/image-models/check. */
async function postAdminDefaultModelImageModelsCheck(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.19.23: Talking with the image model (the menu's window, /api/image-chat/models and /draw) is gone;
    // an image partner (image-partners.ts) takes its place.
    if (pathname === "/api/admin/default-model/image-models/check" && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        const body = await readJsonBody(req) as Record<string, unknown>;
        json(res, 200, { check: await checkImageServer(String(body.baseUrl ?? "")) }); return true;
    }
    return false;
}

/** v0.8.19.83: answers the requests under /api/admin/local-setup/ (local-setup.ts). */
async function localSetupRequests(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.16.3: "Install on this PC" (the setups of servers/local, run and watched from [Detailed settings]; the same routes in Heaven's Door and Gold Experience)
    if (await handleLocalSetupRoute(req, res, pathname, localSetup, { mutationAllowed: mutationAllowed as never, readJsonBody: readJsonBody as never, json: json as never, shownList })) return true;
    return false;
}

// The list "On this PC" of the window "Add local AI models": GET /api/admin/local-installed (what the setups put on this PC,
// servers/local/setup/installed.js, with who uses each item and its replacements), POST /api/admin/local-installed/remove
// { ids, replace } (the users switched first, local-removal.ts switchedBeforeRemoval; then the items removed: { ok, removed, failed,
// lines, switched, list }), T311: GET /api/admin/local-installed/updates (each thing's version now and the latest; an update is a
// run of the window's setups, POST /api/admin/local-setup/run with choices.update) and POST /api/admin/local-installed/rollback { id }.
/** T311: answers GET /api/admin/local-installed, POST /api/admin/local-installed/remove, GET /api/admin/local-installed/updates, POST /api/admin/local-installed/rollback and POST /api/admin/local-installed/shown. */
async function localInstalledRequests(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const asked = INSTALLED_ROUTES.get(`${req.method} ${pathname}`);
    if (asked) {
        if (!mutationAllowed(req, res)) return true; // this PC's browser only, GET too: what this PC has (as GET detect of the setup)
        try { json(res, 200, await installedAnswer(asked, req)); }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            console.error(`[ERROR] [LocalModels] ${INSTALLED_FAILURES[asked]}: ${message}`);
            json(res, (error as { status?: number }).status ?? 500, { error: message });
        }
        return true;
    }
    return false;
}
/** The answer to one request of the list "On this PC" (INSTALLED_ROUTES). */
async function installedAnswer(asked: string, req: IncomingMessage): Promise<Record<string, unknown>> {
    if (asked === "list") return shownList(await localSetup.installed());
    if (asked === "updates") return localSetup.updates();
    if (asked === "shown") return shownLocal(req);
    return asked === "remove" ? removedLocal(req) : rolledBackLocal(req);
}
/** v0.8.19.83: answers POST /api/admin/default-model/embedding/check. */
async function postAdminDefaultModelEmbeddingCheck(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/default-model/embedding/check" && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        // v0.8.15.138 (SA137-02 of the static analysis of v0.8.15.137): `prefer` names the Character being edited (Heaven's
        // Door): it checks when it runs; otherwise the first one running does. The answer says which (`via`), as that
        // Character's API keys and settings are what was tried.
        const { prefer, ...body } = await readJsonBody(req) as Record<string, unknown>;
        const instances = independentCharacterInterface.publicSummary().instances.filter((item) => item.connected);
        const running = instances.find((item) => typeof prefer === "string" && item.instanceId === prefer) ?? instances[0];
        if (!running) { json(res, 200, { check: { ok: false, reason: "no_running_character", provider: "", model: "", message: "No Character is running." } }); return true; }
        try {
            const answer = await independentCharacterInterface.manageCharacter(running.instanceId, { method: "POST", subpath: "embedding/check", body: Buffer.from(JSON.stringify(body)), contentType: "application/json" });
            let payload: unknown = {};
            try { payload = JSON.parse(answer.body.toString("utf8") || "{}"); } catch { payload = { error: answer.body.toString("utf8").slice(0, 500) }; }
            const refused = (payload as { error?: unknown }).error;
            if (refused && typeof refused === "object") payload = { error: String((refused as { message?: unknown }).message ?? "The check failed.") };
            else if (answer.status < 400) payload = { ...(payload as object), via: { instanceId: running.instanceId, name: running.characterName || running.instanceId } };
            json(res, answer.status, payload); return true;
        } catch (error) {
            console.error(`[DefaultModel] the Embedding model could not be checked through ${running.instanceId}: ${error instanceof Error ? error.message : String(error)}`);
            json(res, (error as { status?: number }).status ?? 502, { error: error instanceof Error ? error.message : String(error) }); return true;
        }
    }
    return false;
}

/** A Character's line of the answer to "Set for all Characters", and how a failure is told (logged, with its reason). */
type ModelResultBase = { instanceId: string; name: string };
type ModelResult = ModelResultBase & { result: string; error?: string };
/**
 * 0.9 (T54, R24: the map callback of postAdminDefaultModelApplyAll, 19, by its two ways): a Character not connected gets the model as a
 * request it applies itself on its next start (in its folder).
 */
function pendingModelResult(base: ModelResultBase, model: string, failed: (base: ModelResultBase, error: string) => ModelResult): ModelResult {
    const dir = characterDir(INSTALL_ROOT, base.instanceId);
    if (!dir || !fileExists(dir)) return failed(base, "The Character's folder was not found.");
    try { writePendingModel(dir, model); return { ...base, result: "pending" }; }
    catch (error) { return failed(base, error instanceof Error ? error.message : String(error)); }
}
/** 0.9 (T54): a running Character changes its own model now, through its own settings path (as the editor does). */
async function savedModelResult(base: ModelResultBase, model: string, failed: (base: ModelResultBase, error: string) => ModelResult): Promise<ModelResult> {
    try {
        const current = await independentCharacterInterface.manageCharacter(base.instanceId, { method: "GET", subpath: "character" });
        const loaded = JSON.parse(current.body.toString("utf8") || "{}") as { character?: Record<string, unknown>; error?: { message?: string } };
        if (current.status >= 400 || !loaded.character) return failed(base, String(loaded.error?.message ?? `HTTP ${current.status}`));
        if (loaded.character.model === model) return { ...base, result: "unchanged" };
        const { lineage: _lineage, ...character } = loaded.character;
        const saved = await independentCharacterInterface.manageCharacter(base.instanceId, { method: "PUT", subpath: "character", body: Buffer.from(JSON.stringify({ ...character, model })), contentType: "application/json" });
        if (saved.status >= 400) { const payload = JSON.parse(saved.body.toString("utf8") || "{}") as { error?: { message?: string } }; return failed(base, String(payload.error?.message ?? `HTTP ${saved.status}`)); }
        return { ...base, result: "now" };
    } catch (error) {
        return failed(base, error instanceof Error ? error.message : String(error));
    }
}
/** v0.8.19.83: answers POST /api/admin/default-model/apply-all. */
async function postAdminDefaultModelApplyAll(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.13.27: "Set for all Characters": a running Character changes its own model now (its own settings path, as the
    // editor does); a stopped one gets a request it applies itself on its next start. v0.8.15.75: and every Character,
    // running or not, gets the settings of that model's entry ([Detailed settings]) as a request it applies on its next start.
    if (pathname === "/api/admin/default-model/apply-all" && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        const model = getDefaultModel();
        if (!model) { json(res, 400, { error: "Choose the default AI model first." }); return true; }
        // v0.8.15.47: every failure to set the default AI model is an error in the log too.
        const failed = (base: { instanceId: string; name: string }, error: string) => {
            console.error(`[DefaultModel] "set for all Characters" failed for ${base.instanceId} (model ${model}): ${error}`);
            return { ...base, result: "failed", error };
        };
        let sourceModelsPath = "";
        const sourceDir = sourceDirIfThere(); // v0.8.20.13 (R10): none is reported per Character below; a folder that cannot be read is an error
        if (sourceDir !== null) sourceModelsPath = path.join(sourceDir, "config", "models.json");
        // v0.8.15.136 (E135-01): IC-Source's Embedding models are read and checked once, not once per Character.
        // v0.8.15.139: those of the AI model set for all (its attribute), with IC-Source's local LLMs.
        let embedding: ReturnType<typeof sourceEmbeddingChange> | null = null, embeddingError = "";
        try { if (sourceModelsPath) embedding = sourceEmbeddingChange(sourceModelsPath, model); } catch (error) { embeddingError = error instanceof Error ? error.message : String(error); }
        // v0.8.15.174: and IC-Source's local image servers, once for all.
        let imageModels: ReturnType<typeof sourceImageModelsChange> | null = null, imageModelsError = "";
        try { if (sourceModelsPath) imageModels = sourceImageModelsChange(sourceModelsPath); } catch (error) { imageModelsError = error instanceof Error ? error.message : String(error); }
        // v0.8.18.11: the image model is the AI model's field, handed with the entry's settings (writePendingEntry); no image model of the settings.
        const settingsFor = (instanceId: string): { settings: "pending" } | { settings: "failed"; settingsError: string } => {
            const dir = characterDir(INSTALL_ROOT, instanceId);
            try {
                if (!dir || !fileExists(dir)) throw new Error("The Character's folder was not found.");
                if (!sourceModelsPath) throw new Error("IC-Source was not found.");
                // v0.8.15.174: the local image servers (a request of its own; nothing when it already has them).
                // v0.8.19.84: first, as the Character applies them first at its start: the AI model's settings may name an
                // image server this request brings (writePendingEntry checks with it); written after them, they were never reached.
                if (!imageModels) throw new Error(imageModelsError || "IC-Source's local image servers could not be read.");
                writePendingImageModels(dir, imageModels);
                writePendingEntry(dir, sourceModelsPath, model);
                // v0.8.15.78: and the settings of its Aux model ([Detailed settings] of the Aux model), in the same request.
                const aux = readModelDetails(sourceModelsPath, model).fields.auxModel;
                if (typeof aux === "string" && aux !== model) writePendingEntry(dir, sourceModelsPath, aux);
                // v0.8.15.135: and the Embedding model of [Detailed settings] (a request of its own; nothing when it already has it).
                if (!embedding) throw new Error(embeddingError || "IC-Source's Embedding model could not be read.");
                writePendingEmbedding(dir, embedding);
                return { settings: "pending" };
            } catch (error) {
                const detail = error instanceof Error ? error.message : String(error);
                console.error(`[ERROR] [DefaultModel] the settings of ${model} could not be handed to ${instanceId}: ${detail}`);
                return { settings: "failed", settingsError: detail };
            }
        };
        const modelResults = await Promise.all(independentCharacterInterface.publicSummary().instances.map(async (item) => {
            const base = { instanceId: item.instanceId, name: item.characterName || item.instanceId };
            return item.connected ? await savedModelResult(base, model, failed) : pendingModelResult(base, model, failed);
        }));
        const results = modelResults.map((item) => ({ ...item, ...settingsFor(item.instanceId) }));
        json(res, 200, { model, characters: results }); return true;
    }
    return false;
}

/**
 * POST /api/admin/default-model/go-on { character, known }: the Character's AI service has reached its limit, and the user added
 * another AI (of the AI models that can be chosen, one that is not in `known`). The Characters that use the same AI model as it, and the
 * default AI model when it is that one, go over to the added one ({ model, characters }); model null: no AI was added, nothing changes.
 * A Character that runs goes over now (a model handed to it meanwhile, a router's or a local LLM's, it takes with the change); one that is stopped, or cannot take it now, at its next start.
 */
/** T346: answers POST /api/admin/default-model/go-on. */
async function postAdminDefaultModelGoOn(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/default-model/go-on" && req.method === "POST") { if (mutationAllowed(req, res)) await goOnWithAddedModel(req, res); return true; }
    return false;
}
/** The added AI model, and the Characters that go over to it. */
async function goOnWithAddedModel(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = await readJsonBody(req) as { character?: unknown; known?: unknown }, source = defaultModelSource();
    if (!source.stored) { json(res, 500, { error: source.sourceError }); return; }
    const instances = independentCharacterInterface.publicSummary().instances;
    const used = instances.find((item) => item.instanceId === body.character)?.model?.id;
    if (!used || !Array.isArray(body.known)) { json(res, 400, { error: "character (a connected Character) and known (the AI models there were) are required." }); return; }
    const to = addedModel(source.stored, source.models, new Set(body.known.map(String)));
    if (to === null) { json(res, 200, { model: null, characters: [] }); return; }
    if (getDefaultModel() === used) await applyDefaultModel(source.sourceDir, to);
    const characters = await Promise.all(instances.filter((item) => item.model?.id === used).map((item) => goneOverTo(item, to)));
    json(res, 200, { model: to, label: source.models.find((model) => model.id === to)!.label, characters });
}
/** T346: a Character over to an AI model: now when it has it, else at its next start (a request in its folder). */
async function goneOverTo(item: { instanceId: string; characterName?: string; connected?: boolean }, model: string): Promise<ModelResult> {
    const base = { instanceId: item.instanceId, name: item.characterName || item.instanceId };
    const failed = (_: ModelResultBase, error: string): ModelResult => { console.error(`[ERROR] [DefaultModel] ${item.instanceId} could not go over to ${model}: ${error}`); return { ...base, result: "failed", error }; };
    const now = item.connected ? await savedModelResult(base, model, (_, error) => { console.warn(`[DefaultModel] ${item.instanceId} does not take ${model} now (${error}); it is left as a request for its next start.`); return { ...base, result: "failed" }; }) : null;
    return now && now.result !== "failed" ? now : pendingModelResult(base, model, failed);
}

/** v0.8.19.83: answers GET /api/admin/characters. */
async function getAdminCharacters(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // Character management (v0.8.9.3.0): the admin screen talks to each Character through Akane Chat.
    if (pathname === "/api/admin/characters" && req.method === "GET") { json(res, 200, { characters: independentCharacterInterface.publicSummary().instances }); return true; }
    return false;
}

/** What the list "On this PC" needs to name and switch the users of a local AI model (local-removal.ts): IC-Source, the Characters (each AI model as it reported it), the settings. */
function localRemovalDeps(): RemovalDeps {
    const failed = (base: ModelResultBase, error: string): ModelResult => { console.error(`[ERROR] [LocalModels] the AI model of ${base.instanceId} could not be switched: ${error}`); return { ...base, result: "failed", error }; };
    const characters = independentCharacterInterface.publicSummary().instances.map((item) => ({ instanceId: item.instanceId, name: item.characterName || item.instanceId, dir: characterDir(INSTALL_ROOT, item.instanceId), model: item.model?.id ?? null, connected: item.connected }));
    return {
        sourceDir: independentCharacterSourceDir(INSTALL_ROOT), characters, defaultModel: getDefaultModel(), here: lanAddressesOfThisPc(INSTALL_ROOT), // A83-03
        setDefaultModel: (model) => { setDefaultModel(model); },
        switchModel: (character, model) => { const base = { instanceId: character.instanceId, name: character.name }; return character.connected ? savedModelResult(base, model, failed) : Promise.resolve(pendingModelResult(base, model, failed)); },
        manage: (instanceId, request) => independentCharacterInterface.manageCharacter(instanceId, request),
    };
}
/** The list of the setups' answer with each item's users and replacements. */
function shownList(list: Record<string, unknown>): Record<string, unknown> {
    const deps = localRemovalDeps();
    const { settings: _settings, ...shown } = list; // the settings read for a removal stay here (installed.js installedList)
    return { ...shown, items: shownItems(list.items as InstalledItem[], deps), unheard: unheardOf(deps.characters) };
}
const INSTALLED_ROUTES = new Map<string, string>([["GET /api/admin/local-installed", "list"], ["POST /api/admin/local-installed/remove", "remove"], ["GET /api/admin/local-installed/updates", "updates"], ["POST /api/admin/local-installed/rollback", "rollback"], ["POST /api/admin/local-installed/shown", "shown"]]);
const INSTALLED_FAILURES: Record<string, string> = { list: "the list of what is on this PC could not be made", remove: "the removal failed", updates: "the updates could not be checked", rollback: "going back to the previous version failed", shown: "the list after an update could not be shown" };
/** POST .../shown { list }: a list made already (Heaven's Door's run of an update brings it) as the window is shown it: nothing measured or read again (R16). */
async function shownLocal(req: IncomingMessage): Promise<Record<string, unknown>> {
    const { list } = await readJsonBody(req) as { list?: { items?: unknown; disks?: unknown } };
    if (!list || !Array.isArray(list.items) || !Array.isArray(list.disks)) throw Object.assign(new Error("list must be a list of what is on this PC ({ items, disks })."), { status: 400 });
    return shownList(list as Record<string, unknown>);
}
/** POST .../remove { ids, replace }: the users switched first (local-removal.ts switchedBeforeRemoval), then the items removed. */
async function removedLocal(req: IncomingMessage): Promise<Record<string, unknown>> {
    const body = await readJsonBody(req) as { ids?: unknown; replace?: unknown };
    const ids = removalIdsOf(body.ids);
    const replace = body.replace && typeof body.replace === "object" && !Array.isArray(body.replace) ? body.replace as Record<string, unknown> : {};
    localSetup.notWhileRunning(); // refused before anyone is switched
    const list = await localSetup.installed();
    const switched = await switchedBeforeRemoval(list.items as InstalledItem[], ids, replace, localRemovalDeps());
    for (const one of switched) console.log(`[LocalModels] ${one.name}: ${one.to === null ? `${one.item} taken out of its Embedding models` : `switched${one.aux ? " its Aux" : ""} from ${one.item} to ${one.to}`} before the removal.`);
    const answer = await localSetup.remove(ids, list);
    console.log(`[LocalModels] removed from this PC: ${(answer.removed as string[]).join(", ") || "nothing"}${(answer.failed as unknown[]).length ? `; not removed: ${JSON.stringify(answer.failed)}` : ""}.`);
    return { ...answer, switched, list: shownList(answer.list as Record<string, unknown>) };
}
/** POST .../rollback { id }: a program back to its previous version (T311), the list as it is after. */
async function rolledBackLocal(req: IncomingMessage): Promise<Record<string, unknown>> {
    const body = await readJsonBody(req) as { id?: unknown };
    const answer = await localSetup.rollBack(body.id);
    console.log(`[LocalModels] ${answer.ok ? `went back from ${String(answer.from)} to ${String(answer.to)}` : `could not go back (${String(answer.key)})`}.`);
    return { ...answer, list: shownList(answer.list as Record<string, unknown>) };
}
/** v0.8.19.83: a checked request for a Character's settings passed on to it through Akane Chat, and its answer given back. */
async function manageCharacterRequest(req: IncomingMessage, res: ServerResponse, instanceId: string, subpath: string): Promise<void> {
    const contentType = String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase();
    const body = req.method !== "GET" ? await readBody(req) : undefined;
    let result;
    try {
        result = await independentCharacterInterface.manageCharacter(instanceId, { method: req.method, subpath, query: new URL(req.url, CHAT_URL).searchParams.toString(), ...(body ? { body, contentType } : {}) });
    } catch (error) {
        // v0.8.15.112: a refusal before the Character is reached is a fault (the screens never ask for it), so it is logged
        // as an error too, not only returned to the screen.
        console.error(`[CharacterManagement] ${req.method} ${subpath} of ${instanceId} failed: ${error instanceof Error ? error.message : String(error)}`);
        json(res, (error as { status?: number }).status ?? 502, { error: error instanceof Error ? error.message : String(error) }); return;
    }
    if (subpath === "character/card.png" && result.status < 400) { sendCardPng(res, instanceId, result); return; }
    if (result.status < 400 && req.method === "PUT") void independentCharacterInterface.refreshCharacterStatus(instanceId);
    json(res, result.status, managementPayload(result.body));
}

/** v0.8.19.83: the card PNG a Character gave, sent as a download (502 when it is not a PNG). */
function sendCardPng(res: ServerResponse, instanceId: string, result: { contentType: string; body: Buffer }): void {
    if (!result.contentType.toLowerCase().startsWith("image/png")) { json(res, 502, { error: "The Character did not return a PNG card." }); return; }
    const status = independentCharacterInterface.independentCharacterStatusFor(instanceId);
    const fileName = cardDownloadFileName(independentCharacterInterface.characterNameFor(instanceId) ?? "", status?.characterId ?? instanceId);
    res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "image/png", "content-length": result.body.length, "cache-control": "no-store", "content-disposition": attachmentContentDisposition(fileName) });
    res.end(result.body);
}

/** v0.8.19.83: a Character's JSON answer for the screen ({ error: message } for its { error: { code, message } }). */
function managementPayload(raw: Buffer): unknown {
    let payload: unknown = {};
    try { payload = JSON.parse(raw.toString("utf8") || "{}"); } catch { payload = { error: raw.toString("utf8").slice(0, 500) }; }
    // The Character reports errors as { error: { code, message } }; the admin screen expects { error: message }.
    const error = (payload as { error?: unknown }).error;
    if (error && typeof error === "object") payload = { ...(payload as object), error: String((error as { message?: unknown }).message ?? "Character management failed."), code: (error as { code?: unknown }).code };
    return payload;
}

/** v0.8.19.83: answers the requests for a Character's settings, /api/admin/characters/{id}/{part} (passed on to the Character). */
async function requestsForCharacterSettings(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.15.121: venues (the editor's [Social networks and boards]): venues GET, venues/misskey PUT, venues/misskey/connect and
    // venues/misskey/check POST.
    const manageMatch = /^\/api\/admin\/characters\/([^/?]+)\/(character|character\/description|character\/image|character\/card\.png|models|model-details|venues|venues\/misskey|venues\/misskey\/connect|venues\/misskey\/check|embedding|embedding\/check|image-models|image-models\/check|image-model|image-model\/test|card-budget|trial-reply)$/u.exec(pathname); // v0.8.15.176: image-model, image-model/test; v0.8.19.107: trial-reply
    if (manageMatch) {
        const instanceId = decodePathPart(manageMatch[1]); const subpath = manageMatch[2]!;
        if (!instanceId) { json(res, 404, { error: "Character not found" }); return true; }
        if (characterManagementPostOnly(subpath) ? req.method !== "POST" : req.method !== "GET" && req.method !== "PUT") { json(res, 405, { error: "Method not allowed" }); return true; }
        // v0.8.10.15: export — the card PNG as the Character stores it, read only.
        if (subpath === "character/card.png" && req.method !== "GET") { json(res, 405, { error: "Only GET is allowed." }); return true; }
        if (req.method !== "GET" && !mutationAllowed(req, res)) return true;
        await manageCharacterRequest(req, res, instanceId, subpath); return true; // v0.8.19.83
    }
    return false;
}

/** v0.8.19.83: answers GET, POST /api/chats/{id}/draw. */
async function requestsForChatDraw(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    /**
     * v0.8.19.62 (a USER can attach a picture but could not have an image model draw one in a Character's chat):
     * GET the image models that can draw now; POST {imageModel, prompt} draws one picture as an image partner does
     * (drawWithSourceImageModel, IC-Source's keys; recorded in LLM Activity as Akane Chat's) and answers it (base64 PNG) for
     * the dialog's preview; [Attach] then adds it as an ordinary attachment (POST /api/attachments). Members of the chat only.
     */
    const drawMatch = /^\/api\/chats\/([^/?]+)\/draw$/u.exec(pathname);
    if (drawMatch) {
        reloadChats(true); const chatId = decodePathPart(drawMatch[1]); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found" }); return true; }
        if (!memberAllowed(res, chatId)) return true;
        if (req.method === "GET") { json(res, 200, { imageModels: sourceImageOptions() }); return true; }
        if (req.method === "POST") { await answerChatDrawing(req, res, chatId); return true; }
        json(res, 405, { error: "Method not allowed" }); return true;
    }
    return false;
}

/** v0.8.20.13 (requestsForChatDraw, 17, in units of meaning): POST {imageModel, prompt} draws one picture and answers it (base64 PNG) for the dialog's preview. */
async function answerChatDrawing(req: IncomingMessage, res: ServerResponse, chatId: string): Promise<void> {
    if (!mutationAllowed(req, res)) return;
    const body = await readJsonBody(req) as { imageModel?: unknown; prompt?: unknown; size?: unknown; drawing?: unknown };
    // v0.8.19.70: the size and (an image server's model) steps, CFG scale, seed and negative prompt of the 🎨 dialog
    const options = { ...(typeof body.size === "string" && body.size.trim() ? { size: body.size.trim() } : {}), ...(body.drawing !== undefined ? { drawing: body.drawing } : {}) };
    try {
        const drawing = await drawWithSourceImageModel(independentCharacterSourceDir(INSTALL_ROOT), { imageModel: body.imageModel, prompt: body.prompt, ...options }, fetch,
            akaneChatCalls());
        console.log(`[Draw] a picture for chat ${chatId} by ${drawing.label}: ${drawing.ok ? `${drawing.width}x${drawing.height} in ${drawing.seconds} s` : `failed: ${drawing.message}`}`);
        json(res, 200, drawing.ok ? { ok: true, png: drawing.png, width: drawing.width, height: drawing.height, label: drawing.label, seconds: drawing.seconds } : { ok: false, message: drawing.message, label: drawing.label });
    } catch (error) {
        answerModelError(res, error);
    }
}
/** v0.8.19.83: answers GET, PUT /api/chats/{id}/language. */
async function requestsForChatLanguage(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const languageMatch = /^\/api\/chats\/([^/?]+)\/language$/u.exec(pathname);
    if (languageMatch) {
        reloadChats(true); const chatId = decodePathPart(languageMatch[1]); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found" }); return true; }
        if (!memberAllowed(res, chatId)) return true;
        if (req.method === "GET") { json(res, 200, getConversationLanguageState(chatId)); return true; }
        if (req.method === "PUT") { if (!mutationAllowed(req, res)) return true; const body = await readJsonBody(req) as { mode?: unknown; language?: unknown }; json(res, 200, setConversationLanguagePreference(chatId, { mode: body.mode === "explicit" ? "explicit" : body.mode === "auto" ? "auto" : body.mode as never, language: body.language })); return true; }
    }
    return false;
}

/** v0.8.19.83: answers GET, PUT /api/chats/{id}/time-zone. */
async function requestsForChatTimeZone(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    /**
     * v0.8.18.0 (the time zone is in the chat's 🌐, for all chats or for each chat, all chats by default): the chat's time zone (chat-time-zone.ts). PUT { scope: "chat", timeZone } gives the chat its own;
     * { scope: "all", timeZone } sets the zone of all chats and the chat follows it again.
     */
    const timeZoneMatch = /^\/api\/chats\/([^/?]+)\/time-zone$/u.exec(pathname);
    if (timeZoneMatch) {
        reloadChats(true); const chatId = decodePathPart(timeZoneMatch[1]); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found" }); return true; }
        if (!memberAllowed(res, chatId)) return true;
        if (req.method === "GET") { json(res, 200, { ...chatTimeZoneState(chatId), timeZones: supportedTimeZones() }); return true; }
        if (req.method === "PUT") { if (mutationAllowed(req, res)) await savedChatTimeZone(req, res, chatId); return true; }
        json(res, 405, { error: "Method not allowed" }); return true;
    }
    return false;
}
/** PUT /api/chats/{id}/time-zone (requestsForChatTimeZone; R24, T54: split from it by its role): { scope, timeZone } checked and saved. */
async function savedChatTimeZone(req: IncomingMessage, res: ServerResponse, chatId: string): Promise<void> {
    const body = await readJsonBody(req) as { scope?: unknown; timeZone?: unknown };
    const timeZone = typeof body.timeZone === "string" ? body.timeZone.trim() : "";
    if ((body.scope !== "all" && body.scope !== "chat") || !isTimeZoneSetting(timeZone)) { json(res, 400, { error: "scope must be \"all\" or \"chat\", with a time zone (\"local\" or an IANA zone)." }); return; }
    if (body.scope === "all") setUiTimeZone(timeZone);
    const state = setChatTimeZone(chatId, body.scope, timeZone);
    console.log(`[TimeZone] ${body.scope === "all" ? "all chats" : `chat ${chatId}`}: ${timeZone}`);
    void independentCharacterInterface.notifyTimeZoneChanged(body.scope === "all" ? null : chatId).catch((error) => console.error(`[TimeZone] the Characters could not be told: ${String(error)}`)); // T330
    json(res, 200, { ...state, timeZones: supportedTimeZones() });
}

/** v0.8.19.83: answers GET, POST /api/chats/{id}/schedule-reminders[/received]. */
async function requestsForScheduleReminders(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const reminderMatch = /^\/api\/chats\/([^/?]+)\/schedule-reminders(?:\/(received))?$/u.exec(pathname);
    if (reminderMatch) {
        reloadChats(true); const chatId = decodePathPart(reminderMatch[1]); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found" }); return true; }
        if (!memberAllowed(res, chatId)) return true;
        // v0.8.15.33: reminders are received per USER: the USER whose membership was just checked.
        const reminderUserId = getActiveUserProfile().id;
        if (req.method === "GET" && !reminderMatch[2]) { json(res, 200, { reminders: await scheduleReminders.pendingUser(chatId, reminderUserId) }); return true; }
        if (req.method === "POST" && reminderMatch[2] === "received") { if (!mutationAllowed(req, res)) return true; const body = await readJsonBody(req) as { ids?: unknown }; if (!Array.isArray(body.ids) || body.ids.some((id) => typeof id !== "string")) { json(res, 400, { error: "Invalid reminder IDs" }); return true; } await scheduleReminders.receivedUser(chatId, reminderUserId, body.ids as string[]); json(res, 200, { ok: true }); return true; }
        json(res, 405, { error: "Method not allowed" }); return true;
    }
    return false;
}

/** v0.8.19.83: a chat's schedule read or changed (a member's request; a ScheduleError is the caller's to answer). */
async function scheduleRequest(req: IncomingMessage, res: ServerResponse, chatId: string, entryId: string | null | undefined): Promise<void> {
    if (req.method === "GET" && !entryId) { json(res, 200, { ...(await chatSchedules.list(chatId)), timeZone: chatTimeZone(chatId) }); return; } // v0.8.18.0: the chat's
    if (!mutationAllowed(req, res)) return;
    if (!scheduleChangeAllowed(req.method, entryId)) { json(res, 405, { error: "Method not allowed" }); return; } // T191 (T54): schedule-request.ts
    const raw = await readJsonBody(req); if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ScheduleError("Expected an object.");
    const { expectedRevision, ...fields } = raw as Record<string, unknown>; const user = getActiveUserProfile();
    const operation = scheduleOperation(req.method, fields, entryId);
    const doc = await chatSchedules.change(chatId, expectedRevision, [operation], { kind: "user", id: user.id, name: user.name });
    void independentCharacterInterface.broadcastScheduleChanged(chatId);
    json(res, req.method === "POST" ? 201 : 200, { ...doc, timeZone: chatTimeZone(chatId) });
}

/** v0.8.19.83: answers any method of /api/chats/{id}/schedule[/{id}]. */
async function requestsForChatSchedule(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const scheduleMatch = /^\/api\/chats\/([^/?]+)\/schedule(?:\/([^/?]+))?$/u.exec(pathname);
    if (scheduleMatch) {
        reloadChats(true); const chatId = decodePathPart(scheduleMatch[1]), entryId = decodePathPart(scheduleMatch[2]); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found" }); return true; }
        if (!memberAllowed(res, chatId)) return true;
        try { await scheduleRequest(req, res, chatId, entryId); return true; } // v0.8.19.83
        catch (error) { if (error instanceof ScheduleError) { json(res, error.status, { error: error.message }); return true; } throw error; }
    }
    return false;
}

/** v0.8.19.238: answers GET, PUT /api/chats/{id}/lorebook. */
async function requestsForChatLorebook(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // The chat's lorebook (chat-lorebook.ts), read and replaced whole by a member (PUT { expectedRevision, entries }). The
    // Characters ask for it when they reply (independent-character-interface.ts handleLorebookRequest); no event is sent to them.
    const match = /^\/api\/chats\/([^/?]+)\/lorebook$/u.exec(pathname);
    if (match) {
        reloadChats(true); const chatId = decodePathPart(match[1]); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found" }); return true; }
        if (!memberAllowed(res, chatId)) return true;
        try { await chatLorebookRequest(req, res, chatId); return true; }
        catch (error) { if (error instanceof LorebookError) { json(res, error.status, { error: error.message }); return true; } throw error; }
    }
    return false;
}
/** v0.8.19.238: a member's GET or PUT of a chat's lorebook (a LorebookError is the caller's to answer). */
async function chatLorebookRequest(req: IncomingMessage, res: ServerResponse, chatId: string): Promise<void> {
    if (req.method === "GET") { json(res, 200, await chatLorebooks.get(chatId)); return; }
    if (req.method !== "PUT") { json(res, 405, { error: "Method not allowed" }); return; }
    if (!mutationAllowed(req, res)) return;
    const body = await readJsonBody(req) as { expectedRevision?: unknown; entries?: unknown };
    json(res, 200, await chatLorebooks.replace(chatId, body.expectedRevision, body.entries));
}

/** v0.8.19.83: answers GET /api/chats/{id}/presentations. */
async function getChatPresentations(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.10.9: speech still being typed, so a reloaded page shows it again.
    const presentationMatch = /^\/api\/chats\/([^/?]+)\/presentations$/u.exec(pathname);
    if (presentationMatch && req.method === "GET") {
        reloadChats(true); const chatId = decodePathPart(presentationMatch[1]); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found" }); return true; }
        if (!memberAllowed(res, chatId)) return true;
        json(res, 200, speechPresentations.list(chatId, CHATS[chatId]!.participantIds)); return true;
    }
    return false;
}

/** T346: answers POST /api/chats/{id}/stop-wait. { speakerId }: a Character's reply that waits there for a limit of its AI service ends unsaid. */
async function postChatStopWait(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const match = /^\/api\/chats\/([^/?]+)\/stop-wait$/u.exec(pathname);
    if (match && req.method === "POST") { if (mutationAllowed(req, res)) await stopWaitingReply(req, res, decodePathPart(match[1])); return true; }
    return false;
}
/** The Character asked to end its waiting reply in the chat. */
async function stopWaitingReply(req: IncomingMessage, res: ServerResponse, chatId: string | undefined): Promise<void> {
    reloadChats(true); const speakerId = String((await readJsonBody(req) as { speakerId?: unknown }).speakerId ?? "");
    if (!chatId || !isChatId(chatId) || !CHATS[chatId]!.participantIds.includes(speakerId)) { json(res, 404, { error: "Chat not found" }); return; }
    if (!memberAllowed(res, chatId)) return;
    const answer = await independentCharacterInterface.manageCharacter(speakerId, { method: "POST", subpath: "speech/stop-wait", body: Buffer.from(JSON.stringify({ chatId })), contentType: "application/json" });
    json(res, answer.status, JSON.parse(answer.body.toString("utf8") || "{}"));
}

/** v0.8.19.83: answers GET, POST /api/chats/{id}/cyberization-request[/{id}/{yes|no}]. */
async function requestsForCyberizationRequest(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.13.2: a Character's own wish to be cyberized. Only the chat's USER member (the owner of the Character's 1:1
    // chat) sees the question "Go to the hospital?" and answers it (YES / NO); the answer is delivered to the Character.
    const cyberizationMatch = /^\/api\/chats\/([^/?]+)\/cyberization-request(?:\/([^/?]+)\/(yes|no))?$/u.exec(pathname);
    if (cyberizationMatch && (req.method === "GET" && !cyberizationMatch[2] || req.method === "POST" && cyberizationMatch[2])) {
        if (req.method === "POST" && !mutationAllowed(req, res)) return true;
        reloadChats(true); const chatId = decodePathPart(cyberizationMatch[1]); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found" }); return true; }
        if (!memberAllowed(res, chatId)) return true;
        if (req.method === "GET") {
            const pending = CHATS[chatId]!.kind === "individual" ? await cyberizationRequests.pendingFor(chatId) : null;
            json(res, 200, { request: pending ? { requestId: pending.requestId, characterId: pending.instanceId, characterName: independentCharacterInterface.characterNameFor(pending.instanceId) ?? pending.instanceId, requestedAt: pending.requestedAt } : null });
            return true;
        }
        const requestId = decodePathPart(cyberizationMatch[2]) ?? "";
        const answered = await cyberizationRequests.answer(chatId, requestId, cyberizationMatch[3] === "yes", getActiveUserProfile().id);
        if (!answered) { json(res, 409, { error: "There is no such pending request in this chat.", code: "no_pending_request" }); return true; }
        void independentCharacterInterface.enqueueInvitationDelivery();
        publishEvent("cyberization-updated", { chatId }); json(res, 200, { ok: true, chatId, requestId, approved: answered.state === "approved" }); return true;
    }
    return false;
}

/** v0.8.19.83: answers GET, POST /api/chats/{id}/fork-consent[/{id}/{yes|no}]. */
async function requestsForForkConsent(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.13.6: a USER asked to fork a Character they do not own: in its 1:1 chat its producer is asked whether they
    // agree (YES / NO); an approval lets that USER fork it once in Heaven's Door.
    const forkConsentMatch = /^\/api\/chats\/([^/?]+)\/fork-consent(?:\/([^/?]+)\/(yes|no))?$/u.exec(pathname);
    if (forkConsentMatch && (req.method === "GET" && !forkConsentMatch[2] || req.method === "POST" && forkConsentMatch[2])) {
        if (req.method === "POST" && !mutationAllowed(req, res)) return true;
        const asked = forkConsentChat(res, forkConsentMatch[1]!);
        if (!asked) return true;
        if (req.method === "GET") await answerPendingForkConsent(res, asked.chatId, asked.isProducer);
        else await answerForkConsent(res, asked.chatId, asked.isProducer, decodePathPart(forkConsentMatch[2]) ?? "", forkConsentMatch[3] === "yes");
        return true;
    }
    return false;
}
/**
 * v0.8.23.65 (R24/T54: requestsForForkConsent, 18, by its parts): the chat of a fork consent the active USER is a member of, and
 * whether that USER is the producer of its Character (a 1:1 chat's); null when the answer was given (404, or not a member).
 */
function forkConsentChat(res: ServerResponse, encodedChatId: string): { chatId: ChatId; isProducer: boolean } | null {
    reloadChats(true); const chatId = decodePathPart(encodedChatId); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found" }); return null; }
    if (!memberAllowed(res, chatId)) return null;
    return { chatId, isProducer: CHATS[chatId]!.kind === "individual" && registeredCharacterProducers().get(chatId) === getActiveUserProfile().id };
}
/** v0.8.23.65 (R24/T54): the first request waiting for the producer's answer (none for anyone else, or for a USER no longer there). */
async function answerPendingForkConsent(res: ServerResponse, chatId: ChatId, isProducer: boolean): Promise<void> {
    const pending = isProducer ? (await forkConsents.pendingFor(chatId)).filter((item) => getUserProfile(item.requesterUserId)) : [];
    const first = pending[0];
    json(res, 200, { request: first ? { requesterUserId: first.requesterUserId, requesterName: getUserProfile(first.requesterUserId)!.name, requestedAt: first.requestedAt } : null });
}
/** v0.8.23.65 (R24/T54): the producer's YES or NO to a request (409 when there is no such request, or the USER is not the producer). */
async function answerForkConsent(res: ServerResponse, chatId: ChatId, isProducer: boolean, requesterUserId: string, yes: boolean): Promise<void> {
    const answered = isProducer ? await forkConsents.answer(chatId, requesterUserId, yes) : null;
    if (!answered) { json(res, 409, { error: "There is no such pending request in this chat.", code: "no_pending_request" }); return; }
    publishEvent("fork-consent-updated", { chatId }); json(res, 200, { ok: true, chatId, requesterUserId, approved: answered.state === "approved" });
}

/** v0.8.19.83: answers any method of /api/cognition/status. */
async function requestsForCognitionStatus(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.10.9: read-only Active Context / research status for the avatar hover, asked of the Character itself.
    if (pathname === "/api/cognition/status") {
        if (req.method !== "GET") { json(res, 405, { error: "Method not allowed" }); return true; }
        if (!isAllowedBrowserOrigin(req) || req.headers["sec-fetch-site"] === "cross-site") { json(res, 403, { error: "Cross-origin request denied" }); return true; }
        const ids = new URL(req.url, CHAT_URL).searchParams.getAll("characterId");
        if (ids.length !== 1 || !ids[0]) { json(res, 400, { error: "One characterId is required" }); return true; }
        // v0.8.11.3: only for a Character that reports the hover as ON (its own card setting; default OFF). An unknown ID
        // is still answered 404 by the management proxy below.
        if (independentCharacterInterface.independentCharacterStatusFor(ids[0]) && !independentCharacterInterface.activeContextHoverEnabled(ids[0])) { json(res, 403, { error: "This Character has not turned on the Active Context hover.", code: "active_context_hover_off" }); return true; }
        let result;
        try { result = await independentCharacterInterface.manageCharacter(ids[0], { method: "GET", subpath: "cognition" }); }
        catch (error) { json(res, (error as { status?: number }).status ?? 502, { error: error instanceof Error ? error.message : String(error) }); return true; }
        let payload: unknown = null;
        try { payload = JSON.parse(result.body.toString("utf8")); } catch { /* reported below */ }
        if (result.status >= 400 || !payload || typeof payload !== "object") { json(res, result.status >= 400 ? result.status : 502, { error: "The Character did not report its status." }); return true; }
        // The Character knows itself by its own ID; the browser asked by the Akane Chat instance ID.
        json(res, 200, { ...payload, characterId: ids[0] }); return true;
    }
    return false;
}

/** v0.8.19.83: answers GET /api/invitations. */
async function getInvitations(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // Invitations of the active USER (shown at the top of the talk list) and the USER's answer. Other USERs'
    // invitations are neither listed nor answerable here.
    if (pathname === "/api/invitations" && req.method === "GET") {
        reloadChats(true); const userId = getActiveUserProfile().id;
        const rows = [];
        for (const group of getGroupConfigs()) {
            const invitation = group.invitations.find((item) => item.inviteeId === userId && item.state === "pending"); const chat = CHATS[group.id];
            if (!invitation || !chat) continue;
            const inviter = getUserProfile(invitation.inviterId)?.name ?? independentCharacterInterface.characterNameFor(invitation.inviterId) ?? invitation.inviterId;
            rows.push({ chatId: group.id, title: group.title, inviter: { id: invitation.inviterId, name: inviter }, participants: (await independentCharacterInterface.participantsOf(chat)).map((item) => ({ id: item.id, name: item.name })),
                invitedAt: invitation.invitedAt, ...(invitation.message ? { message: invitation.message } : {}) });
        }
        json(res, 200, { invitations: rows }); return true;
    }
    return false;
}

/** v0.8.19.83: answers POST /api/invitations/{id}/{accept|decline}. */
async function postInvitationAnswer(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const answerMatch = /^\/api\/invitations\/([^/?]+)\/(accept|decline)$/u.exec(pathname);
    if (answerMatch && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        const chatId = decodePathPart(answerMatch[1]); if (!chatId) { json(res, 404, { error: "Chat not found" }); return true; }
        const accept = answerMatch[2] === "accept";
        try { answerInvitation(chatId, getActiveUserProfile().id, accept); }
        catch (error) { if ((error as { code?: string }).code === "no_pending_invitation") { json(res, 409, { error: (error as Error).message, code: "no_pending_invitation" }); return true; } throw error; }
        reloadChats(false); if (accept) { void independentCharacterInterface.broadcastChatSync(chatId); void independentCharacterInterface.enqueueInvitationDelivery(); }
        publishEvent("chat-updated", { chatId, source: "invitation" }); json(res, 200, { ok: true, chatId, accepted: accept }); return true;
    }
    return false;
}

/** v0.8.19.83: answers GET /api/admin/chats/{id}/messages. */
async function getAdminChatMessages(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // D4C reads what a chat already holds (whichever USER is active) before it imports history into it.
    const adminMessagesMatch = /^\/api\/admin\/chats\/([^/?]+)\/messages$/u.exec(pathname);
    if (adminMessagesMatch && req.method === "GET") {
        reloadChats(true); const chatId = decodePathPart(adminMessagesMatch[1]); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found", code: "chat_not_found" }); return true; }
        json(res, 200, await loadMessages(chatId)); return true;
    }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/chats/{id}/history-import. */
async function postAdminChatHistoryImport(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // D4C (the SillyTavern migration) adds imported history to a chat nobody has written in yet, in chunks.
    const importMatch = /^\/api\/admin\/chats\/([^/?]+)\/history-import$/u.exec(pathname);
    if (importMatch && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        reloadChats(true); const chatId = decodePathPart(importMatch[1]); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found", code: "chat_not_found" }); return true; }
        let body: unknown;
        try { body = await readJsonBody(req); }
        catch (error) { json(res, 400, { error: error instanceof Error ? error.message : String(error), code: "invalid_request" }); return true; }
        let result;
        try { const chunk = validateHistoryImport(body, CHATS[chatId]!, getUserProfile); result = await appendImportedHistory(chatId, chunk.expectedLastId, chunk.messages); }
        catch (error) { if (error instanceof HistoryImportError) { json(res, error.status, { error: error.message, code: error.code }); return true; } throw error; }
        if (result.appended) { publishEvent("chat-updated", { chatId, messageId: result.lastId, source: "history-import" }); void independentCharacterInterface.broadcastChatSync(chatId); }
        json(res, 200, { ok: true, chatId, ...result }); return true;
    }
    return false;
}

/** v0.8.19.83: answers POST /api/chats/{id}/new-chat. */
async function postNewChat(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.13.4: "+ New chat" in a talk-list folder: a new group with the same Characters and USER members as this chat,
    // in the same folder, members at once (the same people are already together). Only a USER member can do it.
    const newChatMatch = /^\/api\/chats\/([^/?]+)\/new-chat$/u.exec(pathname);
    if (newChatMatch && req.method === "POST") {
        if (!mutationAllowed(req, res)) return true;
        reloadChats(true); const chatId = decodePathPart(newChatMatch[1]); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found", code: "chat_not_found" }); return true; }
        if (!memberAllowed(res, chatId)) return true;
        const source = CHATS[chatId]!;
        if (source.state !== "established") { json(res, 409, { error: "Nobody has accepted the invitation to this group yet.", code: "not_established" }); return true; }
        const summary = await chatSummary(chatId);
        // v0.8.19.50 (a Character can have several individual chats; everyone should not share them): a Concierge's
        // or a Butler's individual chat is every USER's (v0.8.19.48), and its "+" makes a chat of the USER who pressed it only
        const activeUserId = getUsersConfig().activeUserId;
        const userIds = sharedDefaultCharacterIds().has(chatId) && source.userIds.includes(activeUserId) ? [activeUserId] : [...source.userIds];
        const group = createFollowUpGroup({ title: followUpChatTitle(summary.folder?.name ?? summary.title, new Date(), chatTimeZone(chatId)), members: [...source.participantIds], userIds, ...(source.folder ? { folder: source.folder } : {}) });
        reloadChats(false); void independentCharacterInterface.broadcastChatSync(group.id, group.members);
        publishEvent("chat-updated", { chatId: group.id, source: "new-chat" }); json(res, 201, { chat: await chatSummary(group.id) }); return true;
    }
    return false;
}

/** v0.8.19.83: a PNG of the chat added to an image partner chat's reference images. */
async function addReference(req: IncomingMessage, res: ServerResponse, chatId: string, view: () => Promise<unknown>): Promise<void> {
    if (!mutationAllowed(req, res)) return;
    const body = await readJsonBody(req) as { attachmentId?: unknown };
    const id = typeof body.attachmentId === "string" ? body.attachmentId : "";
    let refs: Awaited<ReturnType<typeof loadAttachmentRefs>>;
    try { refs = await loadAttachmentRefs([id], chatId); } catch (error) { if (error instanceof AttachmentChatError) { json(res, error.status, { error: error.message, code: error.code }); return; } json(res, 400, { error: error instanceof Error ? error.message : String(error) }); return; }
    if (!refs.every((item) => /\.png$/iu.test(item.name) || item.mimeType === "image/png")) { json(res, 400, { error: "A reference image must be a PNG picture." }); return; }
    setChatReferences(chatId, [...chatReferences(chatId), id]);
    publishEvent("chat-updated", { chatId, source: "image-references" });
    json(res, 200, await view());
}

/** v0.8.20.13 (R10): a reference image as it is stored, or null when its file is gone; a record that cannot be read is an error (every failure was "gone"). */
async function referenceIfStored(id: string): Promise<Awaited<ReturnType<typeof loadAttachmentRef>> | null> {
    try { return await loadAttachmentRef(id); }
    catch (error) { if (error instanceof AttachmentMissingError) return null; throw error; }
}
/** A chat's reference images, those whose files are there. */
async function imageReferencesView(chatId: string): Promise<{ references: Array<Awaited<ReturnType<typeof loadAttachmentRef>>> }> {
    return { references: (await Promise.all(chatReferences(chatId).map(referenceIfStored))).filter((item) => item !== null) };
}
/** v0.8.20.13 (requestsForImageReferences, 17, in units of meaning): the three requests of a chat's reference images; false when it is none of them. */
async function answerImageReferences(req: IncomingMessage, res: ServerResponse, chatId: string, one: string | undefined): Promise<boolean> {
    const view = () => imageReferencesView(chatId);
    if (one === undefined && req.method === "GET") { json(res, 200, await view()); return true; }
    if (one === undefined && req.method === "POST") { await addReference(req, res, chatId, view); return true; } // v0.8.19.83
    if (one !== undefined && req.method === "DELETE") {
        if (!mutationAllowed(req, res)) return true;
        setChatReferences(chatId, chatReferences(chatId).filter((id) => id !== one));
        publishEvent("chat-updated", { chatId, source: "image-references" });
        json(res, 200, await view()); return true;
    }
    return false;
}
/** v0.8.19.83: answers GET, POST, DELETE /api/chats/{id}/image-references[/{id}]. */
async function requestsForImageReferences(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.19.23 (a reference image stays until [×]): an image partner chat's reference images.
    const referencesMatch = /^\/api\/chats\/([^/?]+)\/image-references(?:\/([^/?]+))?$/u.exec(pathname);
    if (referencesMatch) {
        reloadChats(true); const chatId = decodePathPart(referencesMatch[1]);
        if (!chatId || !isChatId(chatId) || !imagePartnerOf(chatId)) { json(res, 404, { error: "Chat not found" }); return true; }
        if (!memberAllowed(res, chatId)) return true;
        const one = referencesMatch[2] === undefined ? undefined : decodePathPart(referencesMatch[2]) ?? "";
        try { if (await answerImageReferences(req, res, chatId, one)) return true; }
        catch (error) { if (error instanceof ImagePartnerError) { json(res, error.status, { error: error.message }); return true; } throw error; }
    }
    return false;
}

/** v0.8.19.83: a chat's messages read (only what follows those the screen has drawn, when it can). */
async function readMessages(req: IncomingMessage, res: ServerResponse, chatId: string): Promise<void> {
    // v0.8.15.114 (E110-02 of the review of v0.8.15.110): the screen says how many messages it has drawn and
    // the last one's ID (known, lastId); when they are still the record's first ones, only what follows is sent
    // (from the record's index). Otherwise (or without them) the whole chat, and the screen draws it again.
    // 0.9 (T265): with last=N, the newest N instead of the whole chat; with before=I&limit=N, the N before the record's index I (the
    // screen draws the newest page and reads the earlier ones when scrolled up).
    const params = new URL(req.url, CHAT_URL).searchParams; const known = params.get("known"), last = pageSize(params.get("last")), before = params.get("before");
    if (before !== null) { readEarlierMessages(res, chatId, Number(before), pageSize(params.get("limit"))); return; }
    if (params.get("last") !== null && last === null) { json(res, 400, { error: "last must be a whole number from 1 to 200." }); return; }
    if (known === null && last === null) { json(res, 200, await loadMessages(chatId)); return; }
    const count = Number(known), lastId = params.get("lastId") ?? "", history = storedHistory(chatId);
    if (known !== null && Number.isSafeInteger(count) && count > 0 && count <= history.total && history.idAt(count - 1) === lastId) { json(res, 200, { from: count, total: history.total, messages: history.page(count, history.total) }); return; }
    if (last !== null) { const from = Math.max(0, history.total - last); json(res, 200, { from, total: history.total, newest: true, messages: history.page(from, history.total) }); return; }
    const messages = await loadMessages(chatId); json(res, 200, { from: 0, total: messages.length, messages }); return;
}
/** 0.9 (T265): a page's size asked for (last, limit): a whole number from 1 to MAX_PAGE_MESSAGES, else none (null). */
const MAX_PAGE_MESSAGES = 200;
function pageSize(value: string | null): number | null {
    const size = Number(value);
    return value !== null && Number.isSafeInteger(size) && size >= 1 && size <= MAX_PAGE_MESSAGES ? size : null;
}
/** 0.9 (T265): the messages before the record's index `before` (at most `limit`); 400 when either is not a page that can be read. */
function readEarlierMessages(res: ServerResponse, chatId: string, before: number, limit: number | null): void {
    const history = storedHistory(chatId);
    if (!Number.isSafeInteger(before) || before < 0 || before > history.total || limit === null) { json(res, 400, { error: "before and limit must name a page of the chat." }); return; }
    const from = Math.max(0, before - limit);
    json(res, 200, { from, total: history.total, messages: history.page(from, before) });
}

/** An empty message: a "Speak" prompt to every participating Character (503 when there are some and none accepted it). */
async function sendTurnNudge(res: ServerResponse, chatId: string): Promise<void> {
    const nudgeDispatch = await independentCharacterInterface.broadcastTurnNudge(chatId, "manual");
    const accepted = [...nudgeDispatch.values()].filter(Boolean).length;
    if (nudgeDispatch.size > 0 && accepted === 0) { json(res, 503, { error: "No Character accepted the manual turn nudge.", characterDispatch: independentCharacterInterface.dispatchSummary(chatId), nudgeDispatch: Object.fromEntries(nudgeDispatch) }); return; }
    json(res, 202, { ok: true, nudge: true, characterDispatch: independentCharacterInterface.dispatchSummary(chatId), nudgeDispatch: Object.fromEntries(nudgeDispatch), message: null });
}
/** v0.8.19.19: to an image partner, the message is its prompt (a job of Akane Chat; no Character is told). */
function sendToImagePartner(res: ServerResponse, chatId: string, partner: NonNullable<ReturnType<typeof imagePartnerOf>>, stored: StoredMessage, attachments: Awaited<ReturnType<typeof loadAttachmentRefs>>): void {
    publishEvent("chat-updated", { chatId, messageId: stored.id, source: "user" });
    // v0.8.19.23: a PNG sent becomes a reference image of the chat and stays until [×]; every
    // prompt is drawn from the chat's reference images
    const pictures = attachments.filter((item) => /\.png$/iu.test(item.name) || item.mimeType === "image/png").map((item) => item.id);
    const references = pictures.length ? setChatReferences(chatId, [...chatReferences(chatId), ...pictures]) : chatReferences(chatId);
    const jobId = imagePartnerJobs.submit(chatId, partner, stored, references);
    json(res, 202, { ok: true, imagePartnerJob: jobId, message: stored });
}
type SentMessageRequest = { message: string; attachments: Awaited<ReturnType<typeof loadAttachmentRefs>>; corrects?: string };
/**
 * v0.8.23.65 (R24/T54: sendMessage, 18, by its parts): what a send asks for, its text, the attachments it names and the message it
 * corrects (T193); null when the answer was given (an attachment of another chat, or corrects that is not an ID).
 */
async function sentMessageRequest(req: IncomingMessage, res: ServerResponse, chatId: string): Promise<SentMessageRequest | null> {
    const body = await readJsonBody(req) as { message?: unknown; attachmentIds?: unknown; corrects?: unknown };
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const ids = body.attachmentIds === undefined ? [] : body.attachmentIds;
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) throw new Error("attachmentIds must be a string array.");
    // v0.8.23.65 (T193): the USER's newest message corrected (appendMessage refuses any other)
    if (body.corrects !== undefined && typeof body.corrects !== "string") { json(res, 400, { error: "corrects must be a message ID." }); return null; }
    try { return { message, attachments: await loadAttachmentRefs(ids as string[], chatId), ...(body.corrects !== undefined ? { corrects: body.corrects } : {}) }; }
    catch (error) { if (error instanceof AttachmentChatError) { json(res, error.status, { error: error.message, code: error.code }); return null; } throw error; }
}
/** v0.8.23.65 (R24/T54): the USER's message written to the chat's record; null when a correction was refused (409, nothing written). */
async function storedUserMessage(res: ServerResponse, chatId: string, sent: SentMessageRequest, speaker: ReturnType<typeof getActiveUserProfile>): Promise<StoredMessage | null> {
    try { return await appendMessage(chatId as ChatId, sent.message, speaker, { attachments: sent.attachments, ...(sent.corrects !== undefined ? { corrects: sent.corrects } : {}) }); }
    catch (error) { if (error instanceof CorrectionError) { json(res, error.status, { error: error.message, code: error.code }); return null; } throw error; }
}
/** v0.8.19.83: a message sent to a chat (or a turn nudge when it is empty; to an image partner, its prompt). */
async function sendMessage(req: IncomingMessage, res: ServerResponse, chatId: string): Promise<void> {
    if (!mutationAllowed(req, res)) return;
    // v0.8.15.33: the USER whose membership was just checked speaks, even if another USER is made active meanwhile.
    const speaker = getActiveUserProfile();
    const sent = await sentMessageRequest(req, res, chatId);
    if (!sent) return;
    const { message, attachments } = sent;
    if (!message && attachments.length === 0) {
        if (sent.corrects !== undefined) { json(res, 400, { error: "A correction has text or an attachment." }); return; }
        await sendTurnNudge(res, chatId); return;
    }
    const stored = await storedUserMessage(res, chatId, sent, speaker);
    if (!stored) return;
    // v0.8.19.222 (multilingual review of 0.8.19.221, CL-01): noted before the image partner's job reads the chat's language
    if (message) noteUserLanguage(chatId, message);
    // v0.8.19.19: to an image partner, the message is its prompt (a job of Akane Chat; no Character is told)
    const partner = imagePartnerOf(chatId);
    if (partner) { sendToImagePartner(res, chatId, partner, stored, attachments); return; }
    publishEvent("chat-updated", { chatId, messageId: stored.id, source: "user" });
    await independentCharacterInterface.broadcastCanonicalMessage(stored);
    json(res, 202, { ok: true, characterDispatch: independentCharacterInterface.dispatchSummary(chatId), message: stored }); return;
}

/**
 * v0.8.19.202: the language of a USER's message is noted for the chat's automatic language. A record of the languages that cannot
 * be read is said in the log and the message goes on to the screen and the Characters: it is already in the chat's record, and it
 * used to stop here (the screen was told of an error while the message was kept and no Character heard it).
 */
function noteUserLanguage(chatId: ChatId, message: string): void {
    try { observeUserConversationLanguage(chatId, message); }
    catch (error) { console.error(`[ERROR] [ConversationLanguage] the language of a message in ${chatId} was not noted: ${error instanceof Error ? error.message : String(error)}`); }
}

/** v0.8.19.83: answers GET, POST /api/chats/{id}/messages. */
async function requestsForChatMessages(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const messageMatch = /^\/api\/chats\/([^/?]+)\/messages$/u.exec(pathname);
    if (messageMatch) {
        reloadChats(true); const chatId = decodePathPart(messageMatch[1]); if (!chatId || !isChatId(chatId)) { json(res, 404, { error: "Chat not found" }); return true; }
        if ((req.method === "GET" || req.method === "POST") && !memberAllowed(res, chatId)) return true;
        // A group nobody has accepted yet has only its creator: there is nobody to talk with.
        if (req.method === "POST" && CHATS[chatId]!.state !== "established") { json(res, 409, { error: "Nobody has accepted the invitation to this group yet.", code: "not_established" }); return true; }
        if (req.method === "GET") { await readMessages(req, res, chatId); return true; } // v0.8.19.83
        if (req.method === "POST") { await sendMessage(req, res, chatId); return true; }
    }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/shutdown-all. */
async function postAdminShutdownAll(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    // v0.8.10.3.6: "Shut down everything" runs the Launcher's stop procedure; Akane Chat does not stop Characters.
    if (pathname === "/api/admin/shutdown-all" && req.method === "POST") {
        if (!shutdownAllowed(req, res)) return true; // v0.8.19.160: AI Model Activity's POWER too
        try {
            const result = requestWholeShutdown({
                installRoot: INSTALL_ROOT, runLauncherStop: runLauncherStopProcess,
                onFailed: (logPath) => { consoleVisible(`[Shutdown] the Launcher could not stop everything; see ${logPath}`); publishEvent("shutdown-all-failed", { logPath }); },
            });
            consoleVisible(`[Shutdown] everything: ${result.accepted ? "the Launcher's stop procedure was started" : "already in progress"}.`);
            json(res, 202, { ok: true, ...result });
        } catch (error) { if (error instanceof WholeShutdownError) { json(res, error.status, { error: error.message }); return true; } throw error; }
        return true;
    }
    return false;
}

/** v0.8.19.83: answers POST /api/admin/shutdown. */
async function postAdminShutdown(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/api/admin/shutdown" && req.method === "POST") {
        // v0.8.13.34: the Launcher names the process it means to stop (from its lock); any other process on this port refuses.
        if (req.headers["x-yaori-target-pid"] !== undefined && req.headers["x-yaori-target-pid"] !== String(process.pid)) { json(res, 409, { error: "This is not the process the shutdown was meant for.", code: "not_target" }); return true; }
        if (!shutdownAllowed(req, res)) return true; json(res, 202, { ok: true }); setImmediate(() => { void gracefulShutdown("Web UI"); }); return true; // v0.8.19.160: shutdownAllowed
    }
    return false;
}

/** v0.8.19.82: the routes of handle, in the order handle tried them. v0.8.19.83: one per endpoint (or resource), under the API's areas. */
const CHAT_ROUTES: ReadonlyArray<(req: IncomingMessage, res: ServerResponse, pathname: string) => Promise<boolean>> = [
    independentCharacterRequests,
    refusedDuringMigration,
    // the screens' events and settings
    getSystemEvents,
    getInfo,
    // chats and invitations
    getChats,
    // the screens' events and settings
    getAdminConfig,
    postActiveUser,
    requestsForUiLocale,
    putUiLocaleAuto,
    requestsForUiLanguages,
    // Characters, services and this PC's local servers
    // v0.8.19.148: the three routes of the old "+ Add" dialog (creating, the new Character's places and its default picture) are gone
    // (the menu's [+ Add] is Heaven's Door's /create/ since v0.8.19.130, its dialog gone in v0.8.19.136)
    postConcierges,
    // the screens' events and settings
    requestsForUiHints,
    requestsForLlmActivityMode,
    requestsForLlmActivityTaste,
    requestsForUiSettingsMode,
    requestsForUiTheme,
    requestsForBackup,
    requestsForLanAccess,
    requestsForUpdate,
    requestsForChatDeliberation,
    requestsForMermaid,
    // Characters, services and this PC's local servers
    postAdminMigrationCompleted,
    // the screens' events and settings
    requestsForUiTimeZone,
    // attachments
    getIssueReport,
    getAttachment,
    postAttachments,
    // USERs and groups
    putUserImage,
    requestsForUserIcons,
    getUserIconFile,
    postAdminUsers,
    requestsForUser,
    postAdminGroups,
    requestsForGroup,
    // Characters, services and this PC's local servers
    postAdminCharactersRegisterNew,
    postForkPrepareOrConsent,
    postAdminCharactersRestoreStatus,
    getAdminLocalLlms,
    postAdminLocalFilePick,
    postAdminLocalRemote,
    getAdminLocalCurrent,
    putAdminLocalLlms,
    getAdminBannedCharacters,
    postReviveBannedCharacter,
    postBanCharacter,
    requestsForCharacterAlwaysOn,
    getAdminServices,
    postServiceStart,
    // API keys, the default AI model and image partners
    requestsForAdminApiKeys,
    requestsForAdminRouter,
    requestsForOpenRouterSignIn,
    requestsForAdminDefaultModel,
    postAdminCardBudget,
    requestsForAdminDefaultModelDetails,
    requestsForAdminDefaultModelCustom,
    requestsForAdminDefaultModelEmbedding,
    requestsForAdminDefaultModelImageModels,
    getAdminDefaultModelImageModel,
    postAdminDefaultModelImageModelTest,
    getAdminImagePartners,
    postAdminImagePartners,
    requestsForImagePartner,
    postAdminDefaultModelImageModelsCheck,
    // Characters, services and this PC's local servers
    localSetupRequests,
    localInstalledRequests,
    // API keys, the default AI model and image partners
    postAdminDefaultModelEmbeddingCheck,
    postAdminDefaultModelApplyAll,
    postAdminDefaultModelGoOn,
    // Characters, services and this PC's local servers
    getAdminCharacters,
    requestsForCharacterSettings,
    // chats and invitations
    requestsForChatDraw,
    requestsForChatLanguage,
    requestsForChatTimeZone,
    requestsForScheduleReminders,
    requestsForChatSchedule,
    requestsForChatLorebook,
    getChatPresentations,
    postChatStopWait,
    requestsForCyberizationRequest,
    requestsForForkConsent,
    requestsForCognitionStatus,
    getInvitations,
    postInvitationAnswer,
    getAdminChatMessages,
    postAdminChatHistoryImport,
    postNewChat,
    requestsForImageReferences,
    requestsForChatMessages,
    // shutdown
    postAdminShutdownAll,
    postAdminShutdown,
];



async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!req.url) { json(res, 400, { error: "Missing URL" }); return; }
    const pathname = new URL(req.url, CHAT_URL).pathname;
    for (const route of CHAT_ROUTES) if (await route(req, res, pathname)) return;
    if (pathname.startsWith("/api/")) { json(res, 404, { error: "API route not found in Akane Chat UI process." }); return; }
    if (!startupReady && pathname === "/") { text(res, 503, "<!doctype html><meta charset=utf-8><title>Akane Chat</title><p>Akane Chat UI is starting...</p>", "text/html; charset=utf-8"); return; }
    await serveStatic(req, res);
}

async function gracefulShutdown(source: string): Promise<void> {
    if (shutdownPromise) return shutdownPromise;
    shutdownPromise = (async () => {
        shutdownInProgress = true; stopDrawing(); /* T200 (Q71-A): a picture a local image server is drawing is given up */ consoleVisible(`[Shutdown] requested by ${source}.`); broadcastBrowserEvent("shutdown-start"); await independentCharacterInterface.stop();
        await Promise.allSettled([...activeRequests]); await chatSchedules.drain(); await scheduleReminders.drain();
        const serverClosePromise = new Promise<void>((resolve) => server.close(() => resolve()));
        broadcastBrowserEvent("shutdown-complete", true);
        await serverClosePromise; closeAllChatIndexes(); consoleVisible("[Shutdown] Akane Chat UI shutdown complete."); await closeConsoleLog();
        // v0.8.13.63: the process ends here, so its lock is let go and the next start-all starts Akane Chat again. Nothing
        // still open (a started helper, a timer) may keep it alive after its shutdown is complete.
        process.exit(process.exitCode ?? 0);
    })();
    return shutdownPromise;
}
server.on("error", async (error: NodeJS.ErrnoException) => { console.error(`[Server] ${error.code ?? "ERR"}: ${error.message}`); await closeConsoleLog(); process.exitCode = 1; });
process.once("SIGINT", () => { void gracefulShutdown("SIGINT"); }); process.once("SIGTERM", () => { void gracefulShutdown("SIGTERM"); });

// Startup: the registry's integrity is checked (it must be present and valid) before the port is bound.
// v0.8.13.59: the producer of a Character is the Character's own (it declares it); Akane Chat never assigns one.
/** v0.8.19.19: at the start, the image partners' jobs a stop cut are answered "send it again". v0.8.20.13 (R10): a file of jobs that cannot be read stops the start (it was logged, and then written over). */
async function answerCutImageJobs(): Promise<void> {
    try { const answered = await imagePartnerJobs.recover((id) => imagePartnerOf(id)); if (answered) console.log(`[ImagePartner] ${answered} picture(s) cut by a stop answered "send it again"`); }
    catch (error) {
        if (error instanceof StoredDataError) throw error;
        console.error(`[ERROR] [ImagePartner] the cut jobs could not be answered: ${String(error)}`);
    }
}
independentCharacterFile();
server.listen(PORT, listenHost(CHAT_HOST), async () => { // T192: every address while the LAN addresses are served
    independentCharacterInterface.loadRegistered(); // v0.8.18.8: before the first request (no await before it)
    // v0.8.13.8.4: temporary files left by writes cut off by a power cut or a forced end.
    for (const file of removeLeftoverTempFiles([path.resolve(moduleDir, "..")])) console.log(`[Startup] removed a leftover temporary file: ${file}`);
    reloadChats(true); startupReady = true;
    // v0.8.22.17 (R10): from here requests are answered. A stored file that cannot be read is an error in the log when the error is made,
    // whoever catches it (a request that only answered with it, as the backup's state did, said nothing in the log).
    sayStoredDataErrors((message) => console.error(`[Stored] ${message}`));
    // v0.8.19.19: the image partners' jobs a stop cut are answered "send it again"
    await answerCutImageJobs();
    // v0.8.15.47: every chat's record has its index (made with the chat); one without is the data of an earlier version
    // (the migration tool gives it its index) and cannot be written to until then.
    for (const chatId of await listStoredChatIds()) if (!fileExists(chatIndexPath(chatId))) console.error(`[Startup] chat ${chatId} has no index (${chatIndexPath(chatId)}); messages cannot be written to it until the migration tool has made it.`);
    // v0.8.15.150 (SA1491-03): approvals left reserved by a stop during a fork's registration are settled first.
    try { const settled = await forkConsents.reconcile((forkId) => registeredCharacterProducers().has(forkId)); if (settled) console.log(`[ForkConsent] ${settled} reserved approval(s) settled at start`); }
    catch (error) { console.error(`[ERROR] [ForkConsent] the reserved approvals could not be settled: ${String(error)}`); }
    await independentCharacterInterface.start();
    // v0.8.19.112: the backup at the time set in Settings (backup.ts; the minute started is kept in data/backup-slot.txt)
    updateCheck.schedule(); // v0.8.19.225: the latest release asked for now and every day at 5:00 (the update icon's mark)
    nodeReleases.schedule(); // T323: nodejs.org's list of releases, at the same times
    modelCatalog.schedule(); // T191: the model catalog, at the same times (the update icon's mark, the update window's new AI models)
    installBackupSchedule({ slotFile: path.resolve(moduleDir, "..", "data", "backup-slot.txt"), settings: getBackupSettings, timeZone: getUiTimeZone, start: () => startBackup(INSTALL_ROOT, getBackupSettings(), undefined, undefined, true) }); // v0.8.19.114: marked as scheduled
    consoleVisible(`[UI] Akane Chat ${VERSION} listening on ${CHAT_URL}`);
    openStartPage(); // v0.8.19.168: the start script's page, now that everything above has started
    if (LAN_SERVED_AT_START.length) void lanRulesAtStart(); // T256
    consoleVisible(`[UI] mode=shared-space / Independent Character protocol=yaori-independent-character/1 / configured=${independentCharacterInterface.independentCharacterStatus().length}`);
    detailedDiagnostic("Config", "detailed logs enabled");
    consoleVisible(`[Config] settings=${configPaths().settings}`); consoleVisible(`[Config] users=${configPaths().users}`); consoleVisible(`[Config] groups=${configPaths().groups}`); consoleVisible(`[Config] independentCharacters=${configPaths().independentCharacters}`);
});
